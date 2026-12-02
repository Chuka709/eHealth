"""Authentication use cases (docs/04 §1, §6). Database work goes through the 0005 functions."""

import functools
import hmac
import ipaddress
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

import anyio
import anyio.to_thread
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from labtrack.api.errors import AppError
from labtrack.auth.tokens import AccessClaims, issue_access_token
from labtrack.config import get_settings
from labtrack.core.security import (
    UNTRUSTED_WINDOW,
    hash_password,
    lockout_decision,
    new_opaque_token,
    password_problems,
    sha256_hex,
    verify_password,
)
from labtrack.db.sql import bound_text

# argon2 is CPU-bound (~50-100 ms): run it off the event loop, at most 4 at a time per
# process, so a burst of logins cannot stall every other request.
_hashing = anyio.CapacityLimiter(4)


async def run_hashing[**P, T](fn: Callable[P, T], *args: P.args, **kwargs: P.kwargs) -> T:
    return await anyio.to_thread.run_sync(functools.partial(fn, *args, **kwargs), limiter=_hashing)


Platform = Literal["ios", "android", "web"]

INVALID_CREDENTIALS = "auth.invalid_credentials"


@dataclass(frozen=True)
class TokenPair:
    access_token: str
    expires_in: int
    refresh_token: str
    device_token: str | None = None  # returned once, when a device becomes trusted


def client_network(ip: str | None) -> str | None:
    """Lockout key for an address: IPv4 as is, IPv6 by /64 (one subscriber's prefix)."""
    if not ip:
        return None
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return None
    if addr.version == 6:  # noqa: PLR2004 - IP version number
        return str(ipaddress.ip_network(f"{addr}/64", strict=False).network_address)
    return str(addr)


def _refresh_ttl() -> timedelta:
    return timedelta(days=get_settings().refresh_token_ttl_days)


def _access(user_id: UUID, session_id: UUID, token_version: int, role: str) -> tuple[str, int]:
    return issue_access_token(
        AccessClaims(user_id=user_id, session_id=session_id, token_version=token_version, role=role)
    )


async def _password_ok(
    db: AsyncSession, username: str, password: str, net: str | None, device_hash: str | None
) -> Any:
    """The account's lookup row when the password is right; a failure is recorded (and kept)
    and answered the same for every reason."""
    row = (
        await db.execute(bound_text("select * from auth_login_lookup(:u)"), {"u": username})
    ).one_or_none()
    # Always run one argon2 verification so timing does not reveal whether the user exists.
    ok = await run_hashing(verify_password, password, row.password_hash if row else None)
    ok = ok and row is not None and row.account_status == "active"
    if not ok or row is None:
        await db.execute(
            bound_text("select auth_record_failure('login', :u, cast(:ip as inet), :d, :t)"),
            {"u": username, "ip": net, "d": device_hash, "t": device_hash is not None},
        )
        await db.commit()  # keep the failed attempt even though we raise
        raise AppError(401, INVALID_CREDENTIALS)
    return row


async def login(
    db: AsyncSession,
    *,
    username: str,
    password: str,
    device_name: str | None,
    platform: Platform,
    device_token: str | None,
    ip: str | None,
) -> TokenPair:
    net = client_network(ip)
    # Serialise attempts per username so parallel requests cannot all pass the lockout check
    # before any failure is recorded (released at commit/rollback).
    await db.execute(
        bound_text("select pg_advisory_xact_lock(hashtext(lower(:u)))"), {"u": username}
    )
    device_hash = sha256_hex(device_token) if device_token else None
    trusted = bool(
        device_hash
        and (
            await db.execute(
                bound_text("select device_is_trusted(:u, :d)"), {"u": username, "d": device_hash}
            )
        ).scalar_one()
    )
    counts = (
        await db.execute(
            bound_text("select * from auth_failure_counts('login', :u, cast(:ip as inet), :d, :w)"),
            {"u": username, "ip": net, "d": device_hash, "w": UNTRUSTED_WINDOW},
        )
    ).one()
    decision = lockout_decision(
        # A trusted device is counted on its own, so others behind the same address
        # (CGNAT) cannot lock the owner's phone.
        failures_username_ip=counts.by_username_device if trusted else counts.by_username_ip,
        failures_username_untrusted=counts.by_username_untrusted,
        last_failure=counts.last_failure,
        device_trusted=trusted,
        now=datetime.now(UTC),
    )
    if not decision.allowed:
        # Same for existing and unknown usernames (counts are keyed by the submitted name).
        raise AppError(429, "auth.locked", retry_after=decision.retry_after)
    row = await _password_ok(db, username, password, net, device_hash if trusted else None)

    refresh_raw, refresh_hash = new_opaque_token()
    # After a successful login this device becomes (or stays) trusted.
    new_device: str | None = None
    if trusted and device_hash:
        trust_hash = device_hash
    else:
        new_device, trust_hash = new_opaque_token()
    session = (
        await db.execute(
            bound_text(
                "select * from session_create(:u, :h, :n, :p, :d, :t, cast(:ip as inet), :ttl)"
            ),
            {
                "u": row.user_id,
                "h": refresh_hash,
                "n": device_name,
                "p": platform,
                "d": trust_hash,
                "t": trusted,
                "ip": net,
                "ttl": _refresh_ttl(),
            },
        )
    ).one()
    access, expires_in = _access(row.user_id, session.session_id, session.token_version, row.role)
    return TokenPair(access, expires_in, refresh_raw, new_device)


async def refresh(db: AsyncSession, *, refresh_token: str) -> TokenPair:
    new_raw, new_hash = new_opaque_token()
    result = (
        await db.execute(
            bound_text("select * from session_rotate(:old, :new, :ttl)"),
            {"old": sha256_hex(refresh_token), "new": new_hash, "ttl": _refresh_ttl()},
        )
    ).one()
    if result.status != "ok":
        await db.commit()  # persist family revocation on reuse
        # The old device learns that an admin reset its account (docs/04 §1 step 5).
        # Literal codes so error_codes.py lists them (and clients must translate them).
        if result.status == "revoked:admin_reset":
            raise AppError(401, "auth.admin_reset")
        # The user's own report / deletion request (0011): if that response was lost, the
        # device still learns why it was signed out.
        if result.status == "revoked:user_report":
            raise AppError(401, "auth.account_reported")
        if result.status == "revoked:account_deletion":
            raise AppError(401, "auth.deletion_pending")
        raise AppError(401, "auth.session_invalid")
    access, expires_in = _access(
        result.user_id, result.session_id, result.token_version, str(result.role)
    )
    return TokenPair(access, expires_in, new_raw)


async def logout(db: AsyncSession, *, refresh_token: str) -> None:
    await db.execute(
        bound_text("select session_revoke_by_token(:h)"), {"h": sha256_hex(refresh_token)}
    )


async def activate(
    db: AsyncSession,
    *,
    token: str,
    username: str,
    new_password: str,
    ip: str | None,
    presented: list[str],
) -> None:
    token_hash = sha256_hex(token)
    owner = (
        await db.execute(bound_text("select * from activation_token_user(:h)"), {"h": token_hash})
    ).one_or_none()
    # The token alone is not enough (an SMS link may be caught by another app): the username
    # must match too. An unknown token and a wrong username take the same path (same SQL, same
    # error), checked before the password policy so no answer reveals that the token is live.
    # The failure is counted per address (token guessing shows up; the rate limit is the
    # barrier) and, for a live token, against the token: the third wrong username revokes it.
    if owner is None or not hmac.compare_digest(
        owner.username.casefold().encode(), username.casefold().encode()
    ):
        await db.execute(
            bound_text("select activation_username_mismatch(:h, cast(:ip as inet))"),
            {"h": token_hash, "ip": ip},
        )
        await db.commit()
        raise AppError(400, "auth.activation_invalid")
    problems = password_problems(new_password, owner.username, owner.display_name)
    if problems:
        raise AppError(422, problems[0])
    password_hash = await run_hashing(hash_password, new_password)
    admin_present = False
    for credential in presented:
        admin_present = admin_present or bool(
            (
                await db.execute(
                    bound_text("select admin_token_is_live(:h)"), {"h": sha256_hex(credential)}
                )
            ).scalar_one()
        )
    try:
        result = (
            await db.execute(
                bound_text("select * from activation_consume(:h, :pw, cast(:ip as inet), :adm)"),
                {"h": token_hash, "pw": password_hash, "ip": ip, "adm": admin_present},
            )
        ).one()
    except DBAPIError as exc:
        raise AppError(400, "auth.activation_invalid") from exc
    if result.status != "ok":
        # invalid/expired/used token, inactive account, or the issuing admin using it
        # (docs/04 §6.1: the token is revoked and reported - keep that before raising).
        await db.commit()
        raise AppError(400, "auth.activation_invalid")


async def reverify_password(db: AsyncSession, *, username: str, password: str) -> None:
    """The signed-in user's current password, for sensitive changes (password, deletion).

    Re-verifying is a password oracle too: the same lockout as login applies.
    """
    await db.execute(
        bound_text("select pg_advisory_xact_lock(hashtext(lower(:u)))"), {"u": username}
    )
    counts = (
        await db.execute(
            bound_text("select * from auth_failure_counts('change_password', :u, null, null, :w)"),
            {"u": username, "w": UNTRUSTED_WINDOW},
        )
    ).one()
    decision = lockout_decision(
        failures_username_ip=counts.by_username_untrusted,  # per account, any address
        failures_username_untrusted=0,
        last_failure=counts.last_failure,
        device_trusted=True,
        now=datetime.now(UTC),
    )
    if not decision.allowed:
        raise AppError(429, "auth.locked", retry_after=decision.retry_after)
    stored = (await db.execute(bound_text("select auth_own_password_hash()"))).scalar_one()
    ok = await run_hashing(verify_password, password, stored)
    if not ok:
        await db.execute(
            bound_text("select auth_record_failure('change_password', :u, null, null, false)"),
            {"u": username},
        )
        await db.commit()  # keep the failure even though we raise
        raise AppError(401, INVALID_CREDENTIALS)


async def change_password(
    db: AsyncSession,
    *,
    username: str,
    display_name: str,
    current_password: str,
    new_password: str,
    current_session: UUID,
    sign_out_other_devices: bool,
    device_token: str | None = None,
) -> None:
    await reverify_password(db, username=username, password=current_password)
    problems = password_problems(new_password, username, display_name)
    if problems:
        raise AppError(422, problems[0])
    await db.execute(
        bound_text("select auth_change_password(:pw, :keep, :others, :device)"),
        {
            "pw": await run_hashing(hash_password, new_password),
            "keep": current_session,
            "others": sign_out_other_devices,
            "device": sha256_hex(device_token) if device_token else None,
        },
    )


# --- the doctor's web sign-in: password, then a QR approved in the phone app (0050) --------


@dataclass(frozen=True)
class WebStart:
    qr: str  # shown on the computer as a QR code
    poll: str  # kept by the web server: only it finishes the sign-in
    expires_at: datetime


async def web_login_start(
    db: AsyncSession, *, username: str, password: str, browser: str | None, ip: str | None
) -> WebStart:
    """A doctor's password, checked and counted like the phone's (an untrusted device), then a
    two-minute attempt waiting for the phone app."""
    net = client_network(ip)
    await db.execute(
        bound_text("select pg_advisory_xact_lock(hashtext(lower(:u)))"), {"u": username}
    )
    counts = (
        await db.execute(
            bound_text("select * from auth_failure_counts('login', :u, cast(:ip as inet), :d, :w)"),
            {"u": username, "ip": net, "d": None, "w": UNTRUSTED_WINDOW},
        )
    ).one()
    decision = lockout_decision(
        failures_username_ip=counts.by_username_ip,
        failures_username_untrusted=counts.by_username_untrusted,
        last_failure=counts.last_failure,
        device_trusted=False,
        now=datetime.now(UTC),
    )
    if not decision.allowed:
        raise AppError(429, "auth.locked", retry_after=decision.retry_after)
    row = await _password_ok(db, username, password, net, None)
    if row.role != "doctor":
        raise AppError(403, "auth.web_doctors_only")
    qr, qr_hash = new_opaque_token()
    poll, poll_hash = new_opaque_token()
    expires_at = (
        await db.execute(
            bound_text("select web_login_start(:u, :q, :p, :b, cast(:ip as inet))"),
            {"u": row.user_id, "q": qr_hash, "p": poll_hash, "b": browser, "ip": net},
        )
    ).scalar_one()
    return WebStart(qr, poll, expires_at)


@dataclass(frozen=True)
class WebAttempt:
    browser: str | None
    created_at: datetime
    expires_at: datetime
    network: str | None


async def web_login_peek(db: AsyncSession, *, qr: str) -> WebAttempt:
    """What the phone shows before approving: only its own account's live attempt."""
    row = (
        await db.execute(bound_text("select * from web_login_peek(:q)"), {"q": sha256_hex(qr)})
    ).one_or_none()
    if row is None:
        raise AppError(404, "auth.web_login_invalid")
    return WebAttempt(row.browser, row.created_at, row.expires_at, row.network)


async def web_login_approve(db: AsyncSession, *, qr: str, session_id: UUID) -> None:
    result = (
        await db.execute(
            bound_text("select web_login_approve(:q, :s)"),
            {"q": sha256_hex(qr), "s": session_id},
        )
    ).scalar_one()
    if result == "young":
        # a phone signed in with the password only just now does not count as the doctor's own
        # (otherwise a known password would be enough - 0051)
        raise AppError(403, "auth.web_phone_too_new")
    if result != "ok":
        raise AppError(404, "auth.web_login_invalid")


async def web_login_finish(db: AsyncSession, *, poll: str, ip: str | None) -> TokenPair | None:
    """None while the phone has not approved; the web session's tokens once it has."""
    refresh_raw, refresh_hash = new_opaque_token()
    result = (
        await db.execute(
            bound_text("select * from web_login_finish(:p, :h, cast(:ip as inet))"),
            {"p": sha256_hex(poll), "h": refresh_hash, "ip": client_network(ip)},
        )
    ).one()
    if result.status == "pending":
        return None
    if result.status != "ok":
        raise AppError(401, "auth.web_login_invalid")
    access, expires_in = _access(
        result.user_id, result.session_id, result.token_version, str(result.role)
    )
    return TokenPair(access, expires_in, refresh_raw)
