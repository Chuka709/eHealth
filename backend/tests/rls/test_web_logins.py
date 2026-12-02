"""web_logins (0050): nobody reads or writes it but its definer functions - not even the
account it belongs to; another account's attempt is invisible to peek and approve."""

import hashlib
import os
import secrets

import pytest
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from labtrack.db.sql import bound_text
from labtrack.worker.maintenance import run_daily

from .conftest import as_user, make_user

pytestmark = pytest.mark.db


def _hash() -> str:
    return hashlib.sha256(secrets.token_bytes(16)).hexdigest()


async def test_the_app_cannot_read_or_write_web_logins(
    app_engine: AsyncEngine, owner_engine: AsyncEngine
) -> None:
    doctor = await make_user(owner_engine, role="doctor")
    params = {"u": doctor, "q": _hash(), "p": _hash()}
    for sql in (
        bound_text("select 1 from web_logins"),
        bound_text(
            "insert into web_logins (user_id, qr_hash, poll_hash, expires_at)"
            " values (:u, :q, :p, now())"
        ),
        bound_text("delete from web_logins"),
    ):
        with pytest.raises(DBAPIError, match="permission denied"):
            async with as_user(app_engine, doctor) as conn:
                await conn.execute(sql, params)


async def test_another_account_never_sees_or_approves_an_attempt(
    app_engine: AsyncEngine, owner_engine: AsyncEngine
) -> None:
    doctor = await make_user(owner_engine, role="doctor")
    other = await make_user(owner_engine, role="doctor")
    qr = _hash()
    async with as_user(app_engine, None) as conn:
        await conn.execute(
            bound_text("select web_login_start(:u, :q, :p, 'Chrome', null)"),
            {"u": doctor, "q": qr, "p": _hash()},
        )
    async with as_user(app_engine, other) as conn:
        assert (
            await conn.execute(bound_text("select * from web_login_peek(:q)"), {"q": qr})
        ).all() == []
        # no phone session of theirs either: refused before anything is looked up
        approved = await conn.execute(
            bound_text("select web_login_approve(:q, gen_random_uuid())"), {"q": qr}
        )
        assert approved.scalar_one() == "invalid"


async def test_only_a_doctor_can_start_one(
    app_engine: AsyncEngine, owner_engine: AsyncEngine
) -> None:
    patient = await make_user(owner_engine)
    with pytest.raises(DBAPIError, match="for doctors"):
        async with as_user(app_engine, None) as conn:
            await conn.execute(
                bound_text("select web_login_start(:u, :q, :p, null, null)"),
                {"u": patient, "q": _hash(), "p": _hash()},
            )


async def test_the_worker_deletes_only_attempts_older_than_a_day(
    owner_engine: AsyncEngine, maint_engine: AsyncEngine
) -> None:
    """W5 (0052): the daily worker removes a day-old attempt (browser label, address) and can
    neither see nor touch a newer one, nor read its other columns."""
    doctor = await make_user(owner_engine, role="doctor")
    old, new = _hash(), _hash()
    async with owner_engine.connect() as conn, conn.begin():
        for q, hours in ((old, 48), (new, 1)):
            await conn.execute(
                bound_text(
                    "insert into web_logins (user_id, qr_hash, poll_hash, browser, ip,"
                    " created_at, expires_at) values (:u, :q, :p, 'Firefox', '10.0.0.1',"
                    " now() - make_interval(hours => :h), now())"
                ),
                {"u": doctor, "q": q, "p": _hash(), "h": hours},
            )
    with pytest.raises(DBAPIError, match="permission denied"):
        async with maint_engine.connect() as conn, conn.begin():
            await conn.execute(bound_text("select browser, ip from web_logins"))
    async with maint_engine.connect() as conn, conn.begin():
        gone = await conn.execute(
            bound_text("delete from web_logins where created_at > now() - interval '2 hours'")
        )
        assert gone.rowcount == 0
    result = await run_daily(os.environ["TEST_MAINT_DATABASE_URL"])
    assert result.web_logins_removed >= 1
    async with owner_engine.connect() as conn:
        left = (
            (
                await conn.execute(
                    bound_text("select qr_hash from web_logins where user_id = :u"), {"u": doctor}
                )
            )
            .scalars()
            .all()
        )
    assert left == [new]
