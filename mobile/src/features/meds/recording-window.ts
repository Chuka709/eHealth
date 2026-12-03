import window from "@labtrack/shared/fixtures/recording-window.json";

/**
 * How far ahead of its time a dose may be recorded taken: the server refuses more (422), so the
 * app does not offer it - otherwise an offline "Уусан" waits in the queue and comes back as an
 * unsaved record (real phone 2026.11.30, DEVICE_TEST 38). The same file is checked against the
 * server's rule (backend/tests/unit/test_recording_window.py).
 */
export const TAKEN_EARLY_MS = window.taken_early_minutes * 60_000;

export function canRecordTaken(scheduledAt: number, now: number): boolean {
  return scheduledAt <= now + TAKEN_EARLY_MS;
}

/** When "Уусан" appears for a dose (said on the row while it is hidden). */
export function recordableFrom(scheduledAt: number): number {
  return scheduledAt - TAKEN_EARLY_MS;
}
