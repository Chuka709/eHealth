"""Web sign-in attempts are kept one day (W5, privacy policy).

A row of `web_logins` holds a browser label and the address an attempt came from; it is needed
only for the two minutes of the attempt (and a little after, to look into a problem). The
sign-in itself stays in the audit log (`auth.web_login`, ids only). The daily maintenance worker
(`labtrack_maint`) deletes rows older than a day; it may see nothing else of the table.

Revision ID: 0052
Revises: 0051
Create Date: 2026-12-03
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0052"
down_revision: str | None = "0051"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("grant select (created_at), delete on web_logins to labtrack_maint")
    op.execute(
        "create policy web_logins_maint on web_logins for all to labtrack_maint"
        " using (created_at < now() - interval '1 day')"
    )


def downgrade() -> None:
    op.execute("drop policy web_logins_maint on web_logins")
    op.execute("revoke all on web_logins from labtrack_maint")
