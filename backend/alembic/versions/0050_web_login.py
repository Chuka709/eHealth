"""Doctors sign in on the web with their password and a QR approved in their phone app (W1,
docs/DOCTOR_WEB_PLAN.md).

- web_logins: one sign-in attempt. Two secrets, stored only as hashes: the QR code (shown on
  the computer's screen, so anyone in the room may see it - it only lets the account's own
  phone app approve) and the poll token (kept in the browser's httpOnly cookie by the web
  server - only it turns an approved attempt into a session). Lives 2 minutes, used once. No
  PHI: a browser label, an address network, times.
- Only a registered doctor (`role = doctor`, active) can start one; only a phone (ios/android)
  session of the same account can approve it.
- A web session idles out: its refresh window is 15 minutes at most and its family ends 8 hours
  after sign-in (session_rotate below; the phone's sessions are unchanged).
- /auth/login no longer makes web sessions with a password alone (API, not here).

Revision ID: 0050
Revises: 0049
Create Date: 2026-12-02
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0050"
down_revision: str | None = "0049"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DEFINER = "security definer set search_path = pg_catalog, public, pg_temp"


_ROTATE = "session_rotate(text, text, interval)"
_OLD_EXPIRY = "least(now() + p_ttl, s.family_expires_at)"
# a web session idles out after 15 minutes without a refresh (the web server refreshes on use);
# the phone's sessions keep the window the API asks for
_NEW_EXPIRY = (
    "least(now() + case when s.platform = 'web' then least(p_ttl, interval '15 minutes')"
    " else p_ttl end, s.family_expires_at)"
)


def _patch_rotate(old: str, new: str) -> None:
    """Rewrites the live session_rotate (0005, as 0006 changed it) in one place."""
    live = (
        op.get_bind()
        .exec_driver_sql(f"select pg_get_functiondef('{_ROTATE}'::regprocedure)")
        .scalar_one()
    )
    if live.count(old) != 1:
        raise RuntimeError("session_rotate changed")
    op.execute(live.replace(old, new))


_UP = [
    """
    create table web_logins (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users on delete cascade,
      qr_hash text not null unique check (qr_hash ~ '^[0-9a-f]{64}$'),
      poll_hash text not null unique check (poll_hash ~ '^[0-9a-f]{64}$'),
      browser text check (length(browser) <= 100),
      ip inet,
      created_at timestamptz not null default now(),
      expires_at timestamptz not null,
      approved_at timestamptz,
      approved_session uuid references sessions on delete set null,
      consumed_at timestamptz
    )
    """,
    "create index on web_logins (user_id)",
    "alter table web_logins enable row level security",
    "alter table web_logins force row level security",
    # only the functions below (definer, the owner) read or write it; the app has no grant
    "create policy web_logins_owner on web_logins to labtrack_owner using (true) with check (true)",
    "revoke all on web_logins from public",
    # after the password: a new attempt for a doctor (the one before it ends)
    f"""
    create function web_login_start(p_user_id uuid, p_qr_hash text, p_poll_hash text,
                                    p_browser text, p_ip inet)
    returns timestamptz language plpgsql volatile {_DEFINER} as $$
    declare
      expires timestamptz := now() + interval '2 minutes';
    begin
      if not exists (select 1 from public.users where id = p_user_id and role = 'doctor'
                     and account_status = 'active' and deleted_at is null) then
        raise exception 'web sign-in is for doctors' using errcode = '42501';
      end if;
      delete from public.web_logins
        where user_id = p_user_id and consumed_at is null;
      delete from public.web_logins where expires_at < now() - interval '1 day';
      insert into public.web_logins (user_id, qr_hash, poll_hash, browser, ip, expires_at)
        values (p_user_id, p_qr_hash, p_poll_hash, left(p_browser, 100), p_ip, expires);
      return expires;
    end $$
    """,
    # the phone app, before asking "sign in on this computer?": only its own account's attempt
    f"""
    create function web_login_peek(p_qr_hash text)
    returns table (browser text, created_at timestamptz, expires_at timestamptz)
    language sql stable {_DEFINER} as $$
      select w.browser, w.created_at, w.expires_at from public.web_logins w
      where w.qr_hash = p_qr_hash and w.user_id = public.app_user_id()
        and w.approved_at is null and w.consumed_at is null and w.expires_at > now()
    $$
    """,
    # the phone app approves: its own live phone session, its own account's attempt
    f"""
    create function web_login_approve(p_qr_hash text, p_session_id uuid)
    returns boolean language plpgsql volatile {_DEFINER} as $$
    declare
      uid uuid := public.app_user_id();
      done int;
    begin
      if uid is null or not exists (
          select 1 from public.sessions s where s.id = p_session_id and s.user_id = uid
            and s.platform in ('ios', 'android') and s.revoked_at is null
            and s.expires_at > now()) then
        return false;
      end if;
      update public.web_logins set approved_at = now(), approved_session = p_session_id
        where qr_hash = p_qr_hash and user_id = uid and approved_at is null
          and consumed_at is null and expires_at > now();
      get diagnostics done = row_count;
      if done = 1 then
        insert into public.audit_logs (actor_id, actor_role, action, target_user_id)
          select uid, role::text, 'auth.web_login_approve', uid from public.users where id = uid;
      end if;
      return done = 1;
    end $$
    """,
    # the web server polls with its own secret: an approved attempt becomes a web session once
    f"""
    create function web_login_finish(p_poll_hash text, p_refresh_hash text, p_ip inet)
    returns table (status text, session_id uuid, user_id uuid, token_version int,
                   role user_role)
    language plpgsql volatile {_DEFINER} as $$
    declare
      w public.web_logins%rowtype;
      u public.users%rowtype;
      sid uuid;
    begin
      if p_refresh_hash !~ '^[0-9a-f]{{64}}$' then
        raise exception 'invalid session parameters' using errcode = '22023';
      end if;
      select * into w from public.web_logins where poll_hash = p_poll_hash for update;
      if not found or w.consumed_at is not null or w.expires_at <= now() then
        return query select 'invalid', null::uuid, null::uuid, null::int, null::public.user_role;
        return;
      end if;
      if w.approved_at is null then
        return query select 'pending', null::uuid, null::uuid, null::int, null::public.user_role;
        return;
      end if;
      update public.web_logins set consumed_at = now() where id = w.id;
      select * into u from public.users where id = w.user_id;
      if u.role <> 'doctor' or u.account_status <> 'active' or u.deleted_at is not null
         or w.approved_session is null or not exists (
           select 1 from public.sessions s where s.id = w.approved_session
             and s.revoked_at is null) then
        return query select 'invalid', null::uuid, null::uuid, null::int, null::public.user_role;
        return;
      end if;
      insert into public.sessions (user_id, family_id, token_hash, device_name, platform,
                                   expires_at, device_trusted, last_used_at,
                                   issued_token_version, family_expires_at)
        values (u.id, gen_random_uuid(), p_refresh_hash, w.browser, 'web',
                now() + interval '15 minutes', false, now(), u.token_version,
                now() + interval '8 hours')
        returning id into sid;
      insert into public.auth_attempts (kind, username, ip, success)
        values ('login', u.username, p_ip, true);
      insert into public.audit_logs (actor_id, actor_role, action, target_user_id)
        values (u.id, u.role::text, 'auth.web_login', u.id);
      return query select 'ok', sid, u.id, u.token_version, u.role;
    end $$
    """,
    "revoke execute on function web_login_start(uuid, text, text, text, inet),"
    " web_login_peek(text), web_login_approve(text, uuid),"
    " web_login_finish(text, text, inet) from public",
    "grant execute on function web_login_start(uuid, text, text, text, inet),"
    " web_login_peek(text), web_login_approve(text, uuid),"
    " web_login_finish(text, text, inet) to labtrack_app",
]


def upgrade() -> None:
    for sql in _UP:
        op.execute(sql)
    # a web session made with a password alone (before this) ends now (security review W1 M2)
    op.execute(
        "update sessions set revoked_at = now(), revoked_reason = 'expired'"
        " where platform = 'web' and revoked_at is null"
    )
    _patch_rotate(_OLD_EXPIRY, _NEW_EXPIRY)


def downgrade() -> None:
    _patch_rotate(_NEW_EXPIRY, _OLD_EXPIRY)
    for fn in (
        "web_login_finish(text, text, inet)",
        "web_login_approve(text, uuid)",
        "web_login_peek(text)",
        "web_login_start(uuid, text, text, text, inet)",
    ):
        op.execute(f"drop function {fn}")
    op.execute("drop table web_logins")
