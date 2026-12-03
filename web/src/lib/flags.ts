import { flagGlyph } from "@labtrack/shared";

import type { Tone } from "@/components/ui";

/** The server's flag only (rule 6): colour + glyph + text, never colour alone. */
export function flagTone(flag: string | null | undefined): { tone: Tone; glyph: string } {
  if (flag === "critical_low" || flag === "critical_high") {
    return { tone: "danger", glyph: flagGlyph.critical };
  }
  if (flag === "low") return { tone: "info", glyph: flagGlyph.low };
  if (flag === "high") return { tone: "warn", glyph: flagGlyph.high };
  if (flag === "abnormal") return { tone: "warn", glyph: flagGlyph.abnormal };
  if (flag === "normal") return { tone: "ok", glyph: flagGlyph.normal };
  return { tone: "neutral", glyph: flagGlyph.no_reference };
}

/** Flags the review screens translate (app.upload.review.flags); anything else reads as none. */
export const FLAGS = new Set([
  "normal",
  "low",
  "high",
  "critical_low",
  "critical_high",
  "abnormal",
  "no_reference",
]);
