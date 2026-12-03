"""Web sign-in hardening after the W1 security review (0050).

- Approval only from a phone that has been signed in for at least 24 hours: a phone session
  needs only the password, so someone who learns a doctor's password could otherwise sign in on
  their own phone and approve their own web attempt - the QR would add nothing. A session
  family starts with `family_expires_at = start + 180 days` (session_create, 0005/0006) and
  keeps it through every rotation, so its start is read from there without any older row.
- peek also returns the network the attempt came from (the address Caddy saw, as the web server
  forwarded it), so the doctor can tell their own computer from someone else's.

Revision ID: 0051
Revises: 0050
Create Date: 2026-12-02
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0051"
down_revision: str | None = "0050"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DEFINER = "security definer set search_path = pg_catalog, public, pg_temp"


_APPROVE_OLD = f"""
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
    """

# 'ok', 'young' (this phone signed in less than 24 hours ago) or 'invalid'
_APPROVE_NEW = f"""
    create function web_login_approve(p_qr_hash text, p_session_id uuid)
    returns text language plpgsql volatile {_DEFINER} as $$
    declare
      uid uuid := public.app_user_id();
      s public.sessions%rowtype;
      done int;
    begin
      select * into s from public.sessions
        where id = p_session_id and user_id = uid and platform in ('ios', 'android')
          and revoked_at is null and expires_at > now();
      if uid is null or not found then
        return 'invalid';
      end if;
      if s.family_expires_at > now() + interval '180 days' - interval '24 hours' then
        return 'young';
      end if;
      update public.web_logins set approved_at = now(), approved_session = p_session_id
        where qr_hash = p_qr_hash and user_id = uid and approved_at is null
          and consumed_at is null and expires_at > now();
      get diagnostics done = row_count;
      if done = 0 then
        return 'invalid';
      end if;
      insert into public.audit_logs (actor_id, actor_role, action, target_user_id)
        select uid, role::text, 'auth.web_login_approve', uid from public.users where id = uid;
      return 'ok';
    end $$
    """


def _swap_approve(sql: str) -> None:
    op.execute("drop function web_login_approve(text, uuid)")
    op.execute(sql)
    op.execute("revoke execute on function web_login_approve(text, uuid) from public")
    op.execute("grant execute on function web_login_approve(text, uuid) to labtrack_app")


def _peek(network: bool) -> str:
    col = ", network text" if network else ""
    val = ", host(w.ip)" if network else ""
    return f"""
    create function web_login_peek(p_qr_hash text)
    returns table (browser text, created_at timestamptz, expires_at timestamptz{col})
    language sql stable {_DEFINER} as $$
      select w.browser, w.created_at, w.expires_at{val} from public.web_logins w
      where w.qr_hash = p_qr_hash and w.user_id = public.app_user_id()
        and w.approved_at is null and w.consumed_at is null and w.expires_at > now()
    $$
    """


def _swap_peek(network: bool) -> None:
    op.execute("drop function web_login_peek(text)")
    op.execute(_peek(network))
    op.execute("revoke execute on function web_login_peek(text) from public")
    op.execute("grant execute on function web_login_peek(text) to labtrack_app")


def upgrade() -> None:
    _swap_approve(_APPROVE_NEW)
    _swap_peek(network=True)


def downgrade() -> None:
    _swap_peek(network=False)
    _swap_approve(_APPROVE_OLD)
