import type { LabResult } from "@/features/upload/use-reports";

import { needsDeleteWarning } from "./report-review";

const row = (flag: string, issues: string[] = [], acknowledged: string[] = []) =>
  ({ flag, issues, acknowledged }) as unknown as LabResult;

test("a critical row, or one read or edited as critical, keeps its warning (H5, H41)", () => {
  expect(needsDeleteWarning(row("critical_high"))).toBe(true);
  expect(needsDeleteWarning(row("normal", ["possible_critical"]))).toBe(true);
  // accepted or not: the server still asks for the acknowledgement
  expect(needsDeleteWarning(row("high", ["critical_edited"], ["critical_edited"]))).toBe(true);
});

test("any other row goes with «Буцаах»", () => {
  expect(needsDeleteWarning(row("high"))).toBe(false);
  expect(needsDeleteWarning(row("no_reference", ["unit_unknown"]))).toBe(false);
});
