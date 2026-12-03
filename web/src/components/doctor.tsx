import type { ReactNode } from "react";

import { cn } from "@/components/ui";
import { FLAGS, flagTone } from "@/lib/flags";

/**
 * The doctor's dashboard design system (docs/DESIGN_DOCTOR_WEB.md - "the doctor's chart").
 * Flat white sheets on a sky ground with 1-px ink lines; ink for text and identity, graft for
 * the brand and the lab's range, specimen amber for what needs a look, allergy red for
 * allergies. One bold element - the specimen strip; everything else stays quiet.
 */

/** Initials for an avatar: the first letters of up to two words of the name. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w))
    .slice(0, 2)
    .map((w) => w.match(/\p{L}/u)?.[0]?.toUpperCase() ?? "")
    .join("");
}

/** The product's mark: two rings joined - a graft taking. Decorative. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("h-8 w-8", className)}>
      <rect width="32" height="32" rx="9" className="fill-ink" />
      <circle cx="13" cy="16" r="6.5" fill="none" strokeWidth="2.4" className="stroke-white" />
      <circle cx="19" cy="16" r="6.5" fill="none" strokeWidth="2.4" className="stroke-graft-wash" />
    </svg>
  );
}

const chipTones = {
  quiet: "bg-white text-ink ring-ink-line",
  graft: "bg-graft-wash text-graft ring-graft/20",
  specimen: "bg-specimen-wash text-specimen ring-specimen/25",
  allergy: "bg-allergy-wash text-allergy ring-allergy/25",
  inverse: "bg-white/10 text-white ring-white/25",
} as const;
export type ChipTone = keyof typeof chipTones;

/** A small label; `glyph` (decorative) keeps meaning out of colour alone. */
export function Chip({
  tone = "quiet",
  glyph,
  children,
}: {
  tone?: ChipTone;
  glyph?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[13px] font-medium ring-1 ring-inset",
        chipTones[tone],
      )}
    >
      {glyph ? <span aria-hidden="true">{glyph}</span> : null}
      {children}
    </span>
  );
}

/**
 * A sheet of the chart: a titled white panel. `tone` marks the two that matter for safety - a
 * specimen-amber or allergy-red title rule, with the title itself saying what it is.
 */
export function Sheet({
  id,
  title,
  hint,
  tone,
  children,
  className,
}: {
  id: string;
  title: string;
  hint?: string;
  tone?: "specimen" | "allergy";
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("rounded-lg border border-ink-line bg-white", className)}
    >
      <div
        className={cn(
          "flex flex-col gap-1 border-b border-ink-line px-5 pt-4 pb-3",
          tone === "specimen" && "border-l-4 border-l-specimen",
          tone === "allergy" && "border-l-4 border-l-allergy",
        )}
      >
        <h2 id={id} className="text-[17px] font-semibold tracking-tight text-ink">
          {title}
        </h2>
        {hint ? <p className="text-sm leading-snug text-ink-soft">{hint}</p> : null}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

/** A quiet sentence where a list would be: nothing recorded. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-[15px] text-ink-soft">{children}</p>;
}

/** A section that could not be read: said as such, never shown as "nothing recorded" (H17). */
export function Failed({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex gap-2 text-[15px] text-specimen">
      <span aria-hidden="true">!</span>
      {children}
    </p>
  );
}

function num(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * The specimen strip: the lab's range as a graft band on a track, the value as a dot. A
 * picture of three numbers the server sent (value and range in the same catalog unit) - not a
 * judgement; the flag beside it is the server's. Drawn only for a plain number with both ends
 * of its range; anything else (a comparator, one-sided or no range, text) gets no strip.
 */
export function SpecimenStrip({
  value,
  low,
  high,
  comparator,
  marker,
}: {
  value: string | null;
  low: string | null;
  high: string | null;
  comparator: string | null;
  marker: "in" | "out";
}) {
  const v = num(value);
  const lo = num(low);
  const hi = num(high);
  if (v === null || lo === null || hi === null || comparator || hi <= lo) return null;
  const pad = (hi - lo) * 0.6;
  const min = Math.min(lo - pad, v - pad * 0.25);
  const max = Math.max(hi + pad, v + pad * 0.25);
  const at = (x: number) => `${((x - min) / (max - min)) * 100}%`;
  return (
    <div aria-hidden="true" className="relative mt-1 h-3">
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-sky" />
      <div
        className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-graft/70"
        style={{ left: at(lo), right: `calc(100% - ${at(hi)})` }}
      />
      <div
        className={cn(
          "absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white",
          marker === "out" ? "bg-specimen" : "bg-ink",
        )}
        style={{ left: at(v) }}
      />
    </div>
  );
}

/** The server's flag as a chip: tone + glyph + text (rules 5-6: never computed here). */
const FLAG_CHIP: Record<string, ChipTone> = {
  normal: "graft",
  low: "specimen",
  high: "specimen",
  abnormal: "specimen",
  critical_low: "allergy",
  critical_high: "allergy",
  no_reference: "quiet",
};

/** `flag` as the server sent it; `label` is its translated text for the same key. */
export function FlagChip({ flag, label }: { flag: string; label: (key: string) => string }) {
  const key = FLAGS.has(flag) ? flag : "no_reference";
  return (
    <Chip tone={FLAG_CHIP[key] ?? "quiet"} glyph={flagTone(key).glyph}>
      {label(key)}
    </Chip>
  );
}
