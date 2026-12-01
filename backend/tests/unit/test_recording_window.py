"""The app hides what the server would refuse (real phone 2026.11.30, DEVICE_TEST 38): both read
how far ahead a dose may be recorded from packages/shared/fixtures/recording-window.json."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from labtrack.api import records
from labtrack.api.records import IntakeIn

_CANDIDATES = (
    Path("/fixtures"),  # the test container (infra/docker-compose.yml)
    Path(__file__).resolve().parents[3] / "packages" / "shared" / "fixtures",
)


def _window() -> dict[str, Any]:
    for base in _CANDIDATES:
        path = base / "recording-window.json"
        if path.is_file():
            data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
            return data
    raise FileNotFoundError("recording-window.json")


def _intake(status: str, ahead: timedelta) -> IntakeIn:
    at = datetime.now(UTC) + ahead
    return IntakeIn.model_validate(
        {
            "client_id": "00000000-0000-4000-8000-000000000001",
            "medication_id": "00000000-0000-4000-8000-000000000002",
            "status": status,
            "scheduled_at": at.isoformat(),
            "taken_at": datetime.now(UTC).isoformat() if status == "taken" else None,
        }
    )


def test_the_app_and_the_server_share_the_window() -> None:
    window = _window()
    assert timedelta(minutes=window["taken_early_minutes"]) == records._EARLY


def test_taken_is_refused_past_the_window_and_accepted_inside_it() -> None:
    early = timedelta(minutes=_window()["taken_early_minutes"])
    assert _intake("taken", early - timedelta(minutes=5)).status == "taken"
    with pytest.raises(ValidationError):
        _intake("taken", early + timedelta(minutes=5))


def test_skipped_ahead_goes_as_far_as_the_shared_file_says() -> None:
    ahead = timedelta(minutes=_window()["skipped_early_minutes"])
    assert _intake("skipped", ahead - timedelta(minutes=5)).status == "skipped"
    with pytest.raises(ValidationError):
        _intake("skipped", ahead + timedelta(minutes=5))
