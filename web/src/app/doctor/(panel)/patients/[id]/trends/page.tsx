import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Chip, Empty, Failed, FlagChip, Sheet } from "@/components/doctor";
import { TrendChart, TrendKey } from "@/components/trend-chart";
import { cn } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { FLAGS } from "@/lib/flags";
import { doctorApi } from "@/lib/server/doctor";

const PERIODS = { "3m": 3, "6m": 6, "1y": 12, "5y": 60, all: null } as const;
type Period = keyof typeof PERIODS;

/** The first moment of the period: `months` back from now (a filter only - nothing clinical). */
function since(months: number | null): string | undefined {
  if (months === null) return undefined;
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d.toISOString();
}

/**
 * Trends (W3): the tests with confirmed results on the left, the chosen one's chart and every
 * value as printed on the right (docs/DESIGN_DOCTOR_WEB.md). Values, ranges and flags are the
 * server's (rules 4-6); the chart only draws them.
 */
export default async function PatientTrends({
  params,
  searchParams,
}: PageProps<"/doctor/patients/[id]/trends">) {
  const { id } = await params;
  const query = await searchParams;
  const test = typeof query.test === "string" ? query.test : undefined;
  const period: Period =
    typeof query.period === "string" && query.period in PERIODS ? (query.period as Period) : "1y";
  const t = await getTranslations("web.doctor");
  const tt = await getTranslations("app.trends");
  const tf = await getTranslations("app.upload.review.flags");
  const api = await doctorApi();
  const path = { params: { path: { patient_id: id } } };
  const tested = await api.GET("/api/v1/patients/{patient_id}/trends", path);
  const chosen = test ?? tested.data?.[0]?.test_code;
  const trend =
    chosen && /^[A-Z0-9_]{1,32}$/.test(chosen)
      ? await api.GET("/api/v1/patients/{patient_id}/trends/{test_code}", {
          params: {
            path: { patient_id: id, test_code: chosen },
            query: { since: since(PERIODS[period]) },
          },
        })
      : null;
  const base = `/doctor/patients/${id}/trends`;
  const href = (next: { test?: string; period?: Period }) => {
    const p = new URLSearchParams();
    p.set("test", next.test ?? chosen ?? "");
    p.set("period", next.period ?? period);
    return `${base}?${p.toString()}`;
  };
  const points = [...(trend?.data?.points ?? [])].sort((a, b) =>
    b.collected_at.localeCompare(a.collected_at),
  );

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 sm:px-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
      <nav aria-labelledby="tests" className="flex flex-col gap-2">
        <h2 id="tests" className="text-[13px] font-medium text-ink-soft">
          {t("trendsTests")}
        </h2>
        {!tested.data ? (
          <Failed>{t("sectionFailed")}</Failed>
        ) : tested.data.length === 0 ? (
          <Empty>{tt("empty")}</Empty>
        ) : (
          <ul className="flex flex-col overflow-hidden rounded-lg border border-ink-line bg-white">
            {tested.data.map((x) => {
              const current = x.test_code === chosen;
              return (
                <li key={x.test_code} className="border-b border-ink-line last:border-b-0">
                  <Link
                    href={href({ test: x.test_code })}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 flex-col border-l-4 px-4 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-graft",
                      current
                        ? "border-l-graft bg-graft-wash/50"
                        : "border-l-transparent hover:bg-sky",
                    )}
                  >
                    <span className="text-[15px] font-medium text-ink">{x.name_mn}</span>
                    <span className="flex flex-wrap gap-x-3 text-[13px] text-ink-soft">
                      <span>{t("trendsResults", { count: x.results })}</span>
                      <span>{formatDate(x.latest)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div className="flex min-w-0 flex-col gap-6">
        {!chosen ? (
          <Sheet id="trend" title={t("trendsPick")}>
            <Empty>{t("trendsPickHint")}</Empty>
          </Sheet>
        ) : !trend?.data ? (
          <Sheet id="trend" title={t("tabTrends")}>
            <Failed>{t("sectionFailed")}</Failed>
          </Sheet>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
                {trend.data.test.name_mn}
                {trend.data.test.unit ? (
                  <span className="ml-3 text-[17px] font-normal text-ink-soft">
                    {trend.data.test.unit}
                  </span>
                ) : null}
              </h2>
              <nav aria-label={tt("period")}>
                <ul className="flex rounded-md border border-ink-line bg-white p-0.5">
                  {(Object.keys(PERIODS) as Period[]).map((p) => (
                    <li key={p}>
                      <Link
                        href={href({ period: p })}
                        aria-current={p === period ? "page" : undefined}
                        className={cn(
                          "inline-flex min-h-11 items-center rounded px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-graft",
                          p === period ? "bg-ink text-white" : "text-ink-soft hover:text-ink",
                        )}
                      >
                        {tt(`periods.${p}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>

            <section
              aria-labelledby="chart-legend"
              className="flex flex-col gap-4 rounded-lg border border-ink-line bg-white p-5"
            >
              {points.length === 0 ? (
                <Empty>{tt("noValues")}</Empty>
              ) : (
                <TrendChart
                  points={points.map((p) => ({
                    id: p.result_id,
                    at: p.collected_at,
                    value: p.value,
                    comparator: p.comparator,
                    refLow: p.ref_low,
                    refHigh: p.ref_high,
                    flag: p.flag,
                    title: [
                      formatDate(p.collected_at, p.collected_precision === "minute"),
                      [p.raw_value, p.raw_unit].filter(Boolean).join(" "),
                      tf(FLAGS.has(p.flag) ? p.flag : "no_reference"),
                    ].join(", "),
                  }))}
                  decimals={trend.data.test.decimals}
                  label={tt("chartLabel", { name: trend.data.test.name_mn, count: points.length })}
                  describedBy="values-table"
                />
              )}
              <div id="chart-legend" className="flex flex-col gap-2">
                <TrendKey
                  labels={{
                    band: t("keyBand"),
                    normal: t("keyNormal"),
                    high: t("keyHigh"),
                    low: t("keyLow"),
                    critical: t("keyCritical"),
                    hollow: t("keyHollow"),
                  }}
                />
                <p className="text-[13px] leading-relaxed text-ink-soft">{t("chartLegend")}</p>
              </div>
              {trend.data.truncated ? (
                <p className="text-[13px] text-specimen">
                  {tt("truncated", { limit: points.length })}
                </p>
              ) : null}
            </section>

            {points.length > 0 ? (
              <Sheet id="values" title={t("chartTable")}>
                <section
                  aria-labelledby="values"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must take focus
                  tabIndex={0}
                  className="overflow-x-auto rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
                >
                  <table
                    id="values-table"
                    className="w-full min-w-[40rem] border-collapse text-left text-[15px]"
                  >
                    <thead>
                      <tr className="text-[13px] text-ink-soft">
                        <th scope="col" className="pb-2 pr-4 font-medium">
                          {t("colDate")}
                        </th>
                        <th scope="col" className="pb-2 pr-4 font-medium">
                          {t("colValue")}
                        </th>
                        <th scope="col" className="pb-2 pr-4 font-medium">
                          {t("colRange")}
                        </th>
                        <th scope="col" className="pb-2 pr-4 font-medium">
                          {t("colFlag")}
                        </th>
                        <th scope="col" className="pb-2 font-medium">
                          {t("colLab")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {points.map((p) => (
                        <tr key={p.result_id} className="border-t border-ink-line align-top">
                          <td className="py-2.5 pr-4 text-ink-soft">
                            {formatDate(p.collected_at, p.collected_precision === "minute")}
                            {p.collected_by_user ? (
                              <span className="mt-1 block">
                                <Chip tone="specimen">{t("reportCollectedByUser")}</Chip>
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 pr-4 font-semibold text-ink">
                            {[p.raw_value, p.raw_unit].filter(Boolean).join(" ")}
                            {p.value === null ? (
                              <span className="ml-2 text-[13px] font-normal text-ink-soft">
                                {t("notDrawnPoint")}
                              </span>
                            ) : null}
                            {p.raw_name && p.raw_name !== trend.data.test.name_mn ? (
                              <span className="block text-[13px] font-normal text-ink-soft">
                                {tt("printedName", { name: p.raw_name })}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 pr-4 text-ink-soft">{p.ref_text ?? "—"}</td>
                          <td className="py-2.5 pr-4">
                            <span className="flex flex-wrap gap-1.5">
                              <FlagChip flag={p.flag} label={(k) => tf(k)} />
                              {p.possibly_critical ? (
                                <Chip tone="allergy" glyph="?">
                                  {t("possiblyCritical")}
                                </Chip>
                              ) : null}
                            </span>
                          </td>
                          <td className="py-2.5 text-ink-soft">{p.lab_name ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              </Sheet>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
