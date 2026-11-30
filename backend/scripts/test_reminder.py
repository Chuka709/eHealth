"""Real-phone reminder checks (docs/DEVICE_TEST.md): adds a made-up medicine "Туршилтын эм"
with reminders a few minutes from now to demo_kidney (dev stack only, `just seed-demo` first).

    cd backend && uv run python scripts/test_reminder.py 4 8 12      # minutes from now
    cd backend && uv run python scripts/test_reminder.py --clean     # remove them all again
Prints only the times (no credentials). Then bring the app to the foreground (or restart it)
so it reads the new medicine and schedules the reminders.
"""

import sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))

import httpx
from seed_demo import BASE, User, _load

UB = ZoneInfo("Asia/Ulaanbaatar")


NAME = "Туршилтын эм"


def main() -> int:
    creds = _load()
    with httpx.Client(base_url=BASE, timeout=30) as c:
        u = User(c, "demo_kidney", creds["DEMO_PASSWORD"])
        pid = u.profile("Батболд Дорж")
        if sys.argv[1:] == ["--clean"]:
            # every test medicine this script made, with its doses (the owner may erase them)
            gone = 0
            for med in u.get(f"/patients/{pid}/medications"):
                if med["name"] == NAME:
                    c.delete(
                        f"/api/v1/patients/{pid}/medications/{med['id']}", headers=u.h
                    ).raise_for_status()
                    gone += 1
            sys.stdout.write(f"removed {gone} test medicine(s)\n")
            return 0
        minutes = [int(m) for m in sys.argv[1:]] or [4, 8, 12]
        now = datetime.now(UB)
        times = {(now + timedelta(minutes=m)).strftime("%H:%M"): "1" for m in minutes}
        u.medicine(pid, NAME, times, unit="mg")
    sys.stdout.write("reminders at " + ", ".join(times) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
