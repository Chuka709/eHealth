"""Consents of a purged account are kept anonymised for three years (Q15, lawyer 2026-12-03).

To show that past processing was lawful, the purge no longer lets an account's consents vanish
with it: before the account is erased, each of its consent rows is copied to `consent_archive`
without the user, the profile or anything else that names a person - only which consent, its
version, given or withdrawn, whether it was for a profile, and on which day (UTC dates, not
times, and a random key rather than a sequence, so nothing lines up with the audit log). The
rows of one account share a random number made at the purge (not the user id, which the audit
log keeps), so they can be read together but lead to no one. The daily maintenance worker
(`labtrack_maint`) deletes them three years after the purge; it may see nothing newer, and no
other role but the owner (the purge function) reads or writes the table.

Revision ID: 0053
Revises: 0052
Create Date: 2026-12-03
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from types import ModuleType

from alembic import op

revision: str = "0053"
down_revision: str | None = "0052"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DEFINER = "security definer set search_path = pg_catalog, public, pg_temp"

_PURGE = f"""
create or replace function maint_purge_deleted_users(p_limit int) returns setof uuid
language plpgsql volatile {_DEFINER} as $$
declare
  uid uuid;
  ref uuid;
begin
  for uid in
    select id from public.users
    where deleted_at is not null and deleted_at <= now() - interval '30 days'
      and role in ('user','doctor')
    order by deleted_at limit least(greatest(p_limit, 1), 500)
    for update skip locked
  loop
    begin  -- a subtransaction per account: one failure is reported, the rest go on
    -- the consents, anonymised, before the profiles they may point to go (Q15)
    -- dates only: an exact time would match the account's audit rows (security review M1)
    -- one random number per account, drawn once (a volatile call in the query could be drawn
    -- again for each row)
    ref := gen_random_uuid();
    insert into public.consent_archive
        (subject_ref, kind, version, granted, for_profile, given_on, archived_on)
      select ref, c.kind, c.version, c.granted, c.patient_id is not null,
             (c.created_at at time zone 'UTC')::date, (now() at time zone 'UTC')::date
      from public.consents c
      where c.user_id = uid;
    -- the profiles this user owns, with everything recorded on them (cascades)
    delete from public.patients p
      where exists (select 1 from public.patient_access a
                    where a.patient_id = p.id and a.user_id = uid and a.level = 'owner');
    update public.patients set created_by = null where created_by = uid;
    update public.patient_access set granted_by = null where granted_by = uid;
    delete from public.user_keys where user_id = uid;
    -- a freed username must not inherit this account's failed-login history
    delete from public.auth_attempts
      where username = (select username from public.users where id = uid);
    -- sessions, tokens, consents, notifications, access, devices cascade with the row
    delete from public.users where id = uid;
    insert into public.audit_logs (actor_role, action, target_user_id, entity, entity_id)
      values ('maint', 'account.purged', uid, 'user', uid::text);
    return next uid;
    exception when others then
      insert into public.audit_logs (actor_role, action, target_user_id, entity, entity_id)
        values ('maint', 'security.purge_failed', uid, 'user', uid::text);
    end;
  end loop;
end $$
"""


def _revision(filename: str) -> ModuleType:
    path = Path(__file__).with_name(filename)
    spec = importlib.util.spec_from_file_location(path.stem, path)
    if spec is None or spec.loader is None:
        raise RuntimeError(filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def upgrade() -> None:
    op.execute(
        """
        create table consent_archive (
          id uuid primary key default gen_random_uuid(),  -- no sequence: it would order purges
          subject_ref uuid not null,
          kind text not null check (length(kind) between 1 and 40),
          version text not null check (length(version) between 1 and 20),
          granted boolean not null,
          for_profile boolean not null,
          given_on date not null,
          archived_on date not null
        )
        """
    )
    op.execute("create index on consent_archive (archived_on)")
    op.execute("alter table consent_archive enable row level security")
    op.execute("alter table consent_archive force row level security")
    # FORCE applies to the owner too; the purge (security definer) runs as the owner
    op.execute(
        "create policy consent_archive_owner on consent_archive for all to labtrack_owner"
        " using (true) with check (true)"
    )
    op.execute("grant select (archived_on), delete on consent_archive to labtrack_maint")
    op.execute(
        "create policy consent_archive_maint_select on consent_archive for select"
        " to labtrack_maint using (archived_on < current_date - interval '3 years')"
    )
    op.execute(
        "create policy consent_archive_maint_delete on consent_archive for delete"
        " to labtrack_maint using (archived_on < current_date - interval '3 years')"
    )
    op.execute("revoke truncate on consent_archive from public")
    op.execute(_PURGE)


def downgrade() -> None:
    # the purge as 0008 made it, then the table
    m8 = _revision("0008_account_deletion.py")
    purge = next(s for s in m8._UP if "function maint_purge_deleted_users" in s)
    op.execute(purge.replace("create function", "create or replace function", 1))
    op.execute("drop table consent_archive")
