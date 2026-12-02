"""A doctor's web sign-in: password, then a QR approved in the phone app (W1, 0050)."""

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine

from labtrack.db.sql import bound_text

from .conftest import PASSWORD, ClientFactory, login_body, make_active_user

pytestmark = pytest.mark.db


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _phone(c: AsyncClient, username: str, owner_engine: AsyncEngine | None = None) -> str:
    """A phone session; with `owner_engine`, one signed in two days ago (0051: only a phone
    signed in for at least 24 hours approves)."""
    r = await c.post("/api/v1/auth/login", json=login_body(username))
    assert r.status_code == 200
    if owner_engine is not None:
        async with owner_engine.connect() as conn, conn.begin():
            await conn.execute(
                bound_text(
                    "update sessions set family_expires_at = family_expires_at - interval '2 days'"
                    " where user_id = (select id from users where username = :u)"
                ),
                {"u": username},
            )
    return str(r.json()["access_token"])


async def _start(c: AsyncClient, username: str, password: str = PASSWORD) -> dict[str, str]:
    r = await c.post(
        "/api/v1/auth/web/start",
        json={"username": username, "password": password, "browser": "Chrome, Windows"},
    )
    assert r.status_code == 200, r.text
    return dict(r.json())


async def test_password_then_phone_approval_makes_a_web_session(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    _, doctor = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        phone = await _phone(c, doctor, owner_engine)
        started = await _start(c, doctor)
        pending = await c.post("/api/v1/auth/web/poll", json={"poll": started["poll"]})
        assert pending.json() == {"status": "pending", "tokens": None}

        peek = await c.post(
            "/api/v1/auth/web/peek", json={"qr": started["qr"]}, headers=_auth(phone)
        )
        assert peek.status_code == 200
        assert peek.json()["browser"] == "Chrome, Windows"
        ok = await c.post(
            "/api/v1/auth/web/approve", json={"qr": started["qr"]}, headers=_auth(phone)
        )
        assert ok.status_code == 204

        done = await c.post("/api/v1/auth/web/poll", json={"poll": started["poll"]})
        assert done.json()["status"] == "ok"
        web = done.json()["tokens"]
        me = await c.get("/api/v1/me", headers=_auth(web["access_token"]))
        assert me.status_code == 200
        # used once
        again = await c.post("/api/v1/auth/web/poll", json={"poll": started["poll"]})
        assert again.status_code == 401
        assert again.json()["code"] == "auth.web_login_invalid"

        # the web session idles out: its refresh window is 15 minutes, its life 8 hours
        rotated = await c.post("/api/v1/auth/refresh", json={"refresh_token": web["refresh_token"]})
        assert rotated.status_code == 200
    async with owner_engine.connect() as conn:
        row = (
            await conn.execute(
                bound_text(
                    "select s.expires_at - now() as idle, s.family_expires_at - now()"
                    " as life from sessions s join users u on u.id = s.user_id"
                    " where u.username = :u and s.platform = 'web' and s.revoked_at is null"
                ),
                {"u": doctor},
            )
        ).one()
    assert row.idle.total_seconds() <= 15 * 60
    assert row.life.total_seconds() <= 8 * 3600


async def test_the_qr_alone_finishes_nothing_and_another_account_cannot_approve(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    _, doctor = await make_active_user(owner_engine, role="doctor")
    _, other = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        started = await _start(c, doctor)
        # someone who saw the screen has the QR, not the poll token
        stolen = await c.post("/api/v1/auth/web/poll", json={"poll": started["qr"]})
        assert stolen.status_code == 401
        stranger = await _phone(c, other, owner_engine)
        for path in ("peek", "approve"):
            r = await c.post(
                f"/api/v1/auth/web/{path}", json={"qr": started["qr"]}, headers=_auth(stranger)
            )
            assert r.status_code == 404
        still = await c.post("/api/v1/auth/web/poll", json={"poll": started["poll"]})
        assert still.json()["status"] == "pending"


async def test_only_doctors_and_only_with_the_right_password(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    _, patient = await make_active_user(owner_engine)
    _, doctor = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        r = await c.post("/api/v1/auth/web/start", json={"username": patient, "password": PASSWORD})
        assert r.status_code == 403
        assert r.json()["code"] == "auth.web_doctors_only"
        wrong = await c.post(
            "/api/v1/auth/web/start", json={"username": doctor, "password": "not it at all"}
        )
        unknown = await c.post(
            "/api/v1/auth/web/start", json={"username": "nobody.here", "password": "x"}
        )
        assert wrong.status_code == unknown.status_code == 401
        assert wrong.json() == unknown.json()


async def test_a_password_alone_never_makes_a_web_session(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    _, doctor = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        r = await c.post(
            "/api/v1/auth/login",
            json={"username": doctor, "password": PASSWORD, "platform": "web"},
        )
    assert r.status_code == 422


async def test_a_web_session_cannot_approve_and_an_old_attempt_has_ended(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    _, doctor = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        phone = await _phone(c, doctor, owner_engine)
        first = await _start(c, doctor)
        await c.post("/api/v1/auth/web/approve", json={"qr": first["qr"]}, headers=_auth(phone))
        web = (await c.post("/api/v1/auth/web/poll", json={"poll": first["poll"]})).json()
        second = await _start(c, doctor)
        by_web = await c.post(
            "/api/v1/auth/web/approve",
            json={"qr": second["qr"]},
            headers=_auth(web["tokens"]["access_token"]),
        )
        assert by_web.status_code == 404  # only a phone approves

        # a new attempt ends the one before it; an attempt past its 2 minutes is gone
        third = await _start(c, doctor)
        old = await c.post("/api/v1/auth/web/peek", json={"qr": second["qr"]}, headers=_auth(phone))
        assert old.status_code == 404
        async with owner_engine.connect() as conn, conn.begin():
            await conn.execute(
                bound_text(
                    "update web_logins set expires_at = now() - interval '1 second'"
                    " where user_id = (select id from users where username = :u)"
                ),
                {"u": doctor},
            )
        late = await c.post(
            "/api/v1/auth/web/approve", json={"qr": third["qr"]}, headers=_auth(phone)
        )
        assert late.status_code == 404
        gone = await c.post("/api/v1/auth/web/poll", json={"poll": third["poll"]})
        assert gone.status_code == 401


async def test_an_admin_account_is_not_known_here(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    """Admins sign in only at /admin (TOTP): the user path answers as for an unknown name."""
    _, admin = await make_active_user(owner_engine, role="super_admin")
    async with client_from() as c:
        r = await c.post("/api/v1/auth/web/start", json={"username": admin, "password": PASSWORD})
    assert r.status_code == 401
    assert r.json()["code"] == "auth.invalid_credentials"


async def test_a_phone_signed_in_just_now_cannot_approve(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    """Someone who learned the password and signs in on their own phone gets no web session
    with it: only a phone signed in for at least 24 hours approves (0051)."""
    _, doctor = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        fresh = await _phone(c, doctor)
        started = await _start(c, doctor)
        r = await c.post(
            "/api/v1/auth/web/approve", json={"qr": started["qr"]}, headers=_auth(fresh)
        )
        assert r.status_code == 403
        assert r.json()["code"] == "auth.web_phone_too_new"
        still = await c.post("/api/v1/auth/web/poll", json={"poll": started["poll"]})
        assert still.json()["status"] == "pending"


async def test_the_phone_is_shown_a_fixed_browser_name_and_the_network(
    owner_engine: AsyncEngine, client_from: ClientFactory
) -> None:
    _, doctor = await make_active_user(owner_engine, role="doctor")
    async with client_from() as c:
        spoof = await c.post(
            "/api/v1/auth/web/start",
            json={"username": doctor, "password": PASSWORD, "browser": "Таны эмнэлгийн компьютер"},
        )
        assert spoof.status_code == 422  # never a caller-chosen text
        phone = await _phone(c, doctor, owner_engine)
        started = await _start(c, doctor)
        peek = await c.post(
            "/api/v1/auth/web/peek", json={"qr": started["qr"]}, headers=_auth(phone)
        )
    assert peek.json()["browser"] == "Chrome, Windows"
    assert "network" in peek.json()
