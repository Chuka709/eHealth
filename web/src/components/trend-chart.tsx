import { cn } from "@/components/ui";

export type ChartPoint = {
  id: string; // the result
  at: string; // ISO date-time
  value: string | null; // in the catalog unit; null when it could not be converted
  comparator: string | null;
  refLow: string | null;
  refHigh: string | null;
  flag: string;
  title: string; // what the point says to a pointer or a screen reader: date, value, flag
};

const W = 720;
const H = 300;
const PAD = { left: 60, right: 24, top: 20, bottom: 40 };
// the plot stops short of the right edge, so the newest result's own range stays visible
const RIGHT_ROOM = 0.9;

function num(v: string | null): number | null {
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** "2026.10" - the month a point falls in, for the axis only. */
function monthLabel(t: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ulaanbaatar",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date(t))
    .replace("-", ".");
}

/** A round step for the value axis, never finer than the test's printed precision. */
function niceStep(range: number, decimals: number): number {
  const raw = range / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
  return Math.max(step, 10 ** -decimals);
}

export type Mark = "normal" | "high" | "low" | "critical" | "none";

/** The server's flag as a mark: a shape and a colour (never colour alone). */
export function markOf(flag: string): Mark {
  if (flag === "critical_low" || flag === "critical_high") return "critical";
  if (flag === "high" || flag === "abnormal") return "high";
  if (flag === "low") return "low";
  if (flag === "normal") return "normal";
  return "none";
}

const MARK_CLASS: Record<Mark, string> = {
  normal: "fill-ink stroke-white",
  high: "fill-specimen stroke-white",
  low: "fill-specimen stroke-white",
  critical: "fill-allergy stroke-white",
  none: "fill-white stroke-ink-soft",
};

/** One mark at (cx, cy): circle (in range), triangles (above / below), diamond (critical). */
export function MarkShape({
  mark,
  cx,
  cy,
  hollow = false,
  title,
}: {
  mark: Mark;
  cx: number;
  cy: number;
  hollow?: boolean;
  title?: string;
}) {
  const cls = cn(
    hollow ? "fill-white" : MARK_CLASS[mark],
    hollow && (mark === "none" ? "stroke-ink-soft" : "stroke-ink"),
  );
  const t = title ? <title>{title}</title> : null;
  if (mark === "high")
    return (
      <path
        d={`M${cx},${cy - 7} L${cx + 7},${cy + 5} L${cx - 7},${cy + 5} Z`}
        strokeWidth={2}
        className={cls}
      >
        {t}
      </path>
    );
  if (mark === "low")
    return (
      <path
        d={`M${cx},${cy + 7} L${cx + 7},${cy - 5} L${cx - 7},${cy - 5} Z`}
        strokeWidth={2}
        className={cls}
      >
        {t}
      </path>
    );
  if (mark === "critical")
    return (
      <path
        d={`M${cx},${cy - 8} L${cx + 8},${cy} L${cx},${cy + 8} L${cx - 8},${cy} Z`}
        strokeWidth={2}
        className={cls}
      >
        {t}
      </path>
    );
  return (
    <circle cx={cx} cy={cy} r={5.5} strokeWidth={2.5} className={cls}>
      {t}
    </circle>
  );
}

/**
 * A test's trend, drawn on the server as SVG (docs/DESIGN_DOCTOR_WEB.md - the specimen strip
 * over time): each result's own printed range as a graft band until the next result (labs
 * change, so does the range; the newest one runs to the edge), the values joined by a quiet
 * line, each value a mark by the server's flag - circle in range, triangle above or below,
 * diamond critical, hollow when printed with "<"/">" or without a range. A picture of what the
 * server sent; the table under it holds every value as printed. No script: the CSP stays strict.
 */
export function TrendChart({
  points,
  decimals,
  label,
  describedBy,
}: {
  points: ChartPoint[];
  decimals: number;
  label: string;
  describedBy: string;
}) {
  const drawn = points
    .map((p) => ({ ...p, t: Date.parse(p.at), v: num(p.value) }))
    .filter((p): p is typeof p & { v: number } => p.v !== null && Number.isFinite(p.t))
    .sort((a, b) => a.t - b.t);
  if (drawn.length === 0) return null;

  const ys = drawn
    .flatMap((p) => [p.v, num(p.refLow), num(p.refHigh)])
    .filter((n): n is number => n !== null);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (hi === lo) {
    lo -= Math.abs(lo) * 0.1 || 1;
    hi += Math.abs(hi) * 0.1 || 1;
  }
  const step = niceStep((hi - lo) * 1.2, decimals);
  lo = Math.floor((lo - (hi - lo) * 0.1) / step) * step;
  hi = Math.ceil((hi + (hi - lo) * 0.1) / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);

  const t0 = drawn[0].t;
  const t1 = drawn[drawn.length - 1].t;
  const span = t1 - t0 || 1;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (t: number) =>
    drawn.length === 1
      ? PAD.left + (innerW * RIGHT_ROOM) / 2
      : PAD.left + ((t - t0) / span) * innerW * RIGHT_ROOM;
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * innerH;

  const months: { label: string; at: number }[] = [];
  for (const p of drawn) {
    const m = monthLabel(p.t);
    const at = x(p.t);
    // one label per month, and never closer than 64 px to the previous one
    if (months.every((k) => k.label !== m) && (months.at(-1)?.at ?? -1e9) + 64 <= at) {
      months.push({ label: m, at });
    }
  }

  return (
    <figure className="m-0 flex flex-col gap-2">
      <section
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must take focus
        tabIndex={0}
        className="overflow-x-auto rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={label}
          aria-describedby={describedBy}
          className="block h-auto w-full min-w-[45rem] font-chart"
        >
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(v)}
                y2={y(v)}
                className="stroke-ink-line"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 12}
                y={y(v)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-ink-soft text-[13px]"
              >
                {v.toFixed(decimals)}
              </text>
            </g>
          ))}
          {drawn.map((p, i) => {
            const rl = num(p.refLow);
            const rh = num(p.refHigh);
            if (rl === null || rh === null || rh <= rl) return null;
            const from = drawn.length === 1 ? PAD.left : x(p.t);
            const to = i + 1 < drawn.length ? x(drawn[i + 1].t) : W - PAD.right;
            return (
              <rect
                key={`band-${p.id}`}
                x={from}
                width={Math.max(to - from, 2)}
                y={y(rh)}
                height={Math.max(y(rl) - y(rh), 1)}
                className="fill-graft-wash"
              />
            );
          })}
          <polyline
            points={drawn.map((p) => `${x(p.t)},${y(p.v)}`).join(" ")}
            fill="none"
            strokeWidth={1.5}
            strokeLinejoin="round"
            className="stroke-ink-soft"
          />
          {drawn.map((p) => (
            <MarkShape
              key={`mark-${p.id}`}
              mark={markOf(p.flag)}
              cx={x(p.t)}
              cy={y(p.v)}
              hollow={Boolean(p.comparator) || markOf(p.flag) === "none"}
              title={p.title}
            />
          ))}
          {months.map((m) => (
            <text
              key={m.label}
              x={m.at}
              y={H - 12}
              textAnchor={m.at < PAD.left + 30 ? "start" : "middle"}
              className="fill-ink-soft text-[13px]"
            >
              {m.label}
            </text>
          ))}
        </svg>
      </section>
    </figure>
  );
}

/** The chart's key: band, line and each mark, each with its words (colour + shape + text). */
export function TrendKey({
  labels,
}: {
  labels: {
    band: string;
    normal: string;
    high: string;
    low: string;
    critical: string;
    hollow: string;
  };
}) {
  const item = (icon: React.ReactNode, text: string) => (
    <li className="flex items-center gap-2">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0">
        {icon}
      </svg>
      <span>{text}</span>
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-soft">
      {item(<rect x="2" y="7" width="20" height="10" className="fill-graft-wash" />, labels.band)}
      {item(<MarkShape mark="normal" cx={12} cy={12} />, labels.normal)}
      {item(<MarkShape mark="high" cx={12} cy={13} />, labels.high)}
      {item(<MarkShape mark="low" cx={12} cy={11} />, labels.low)}
      {item(<MarkShape mark="critical" cx={12} cy={12} />, labels.critical)}
      {item(<MarkShape mark="none" cx={12} cy={12} hollow />, labels.hollow)}
    </ul>
  );
}
