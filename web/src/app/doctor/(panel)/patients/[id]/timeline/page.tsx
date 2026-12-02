import type { components } from "@labtrack/shared";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Chip, Empty, Failed } from "@/components/doctor";
import { cn } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { doctorApi } from "@/lib/server/doctor";

type Item = components["schemas"]["TimelineItem"];

// one mark per kind on the rail (decorative: the text says what each entry is)
const MARK: Record<Item["kind"], string> = {
  transplant: "bg-graft",
  medication_started: "bg-ink",
  medication_stopped: "bg-white ring-2 ring-inset ring-ink",
  regimen_changed: "bg-ink-soft",
  event: "bg-sky ring-2 ring-inset ring-ink-soft",
  report: "bg-specimen",
};

/**
 * The timeline (W3): transplants, medicines started/stopped/changed, events and confirmed
 * reports in one stream, newest first, by month (docs/06 §5). Dates as recorded - a month- or
 * year-only transplant stays so (H24); entries ahead of today are marked planned (H34). Report
 * counts are counts, never "all fine".
 */
export default async function PatientTimeline({
  params,
  searchParams,
}: PageProps<"/doctor/patients/[id]/timeline">) {
  const { id } = await params;
  const query = await searchParams;
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const t = await getTranslations("web.doctor");
  const tt = await getTranslations("app.timeline");
  const tl = await getTranslations();
  const label = (key: string, fallback: string) => (tl.has(key) ? tl(key) : fallback);
  const api = await doctorApi();
  const page = await api.GET("/api/v1/patients/{patient_id}/timeline", {
    params: { path: { patient_id: id }, query: { cursor, limit: 50 } },
  });

  const day = (x: Item) => {
    const [y, m, d] = x.day.split("-");
    if (x.precision === "year") return tt("dayYear", { year: y });
    if (x.precision === "month") return tt("dayMonth", { year: y, month: m });
    return x.at && x.precision === "minute" ? formatDate(x.at, true) : `${y}.${m}.${d}`;
  };
  const name = (x: Item) => x.title ?? "";
  const text = (x: Item) => {
    switch (x.kind) {
      case "transplant":
        return tt("transplant", {
          organ: label(`app.transplant.organ.${x.title}`, x.title ?? ""),
        });
      case "medication_started":
        return tt(x.planned ? "startsAhead" : "started", { name: name(x) });
      case "medication_stopped":
        return tt(x.planned ? "stopsAhead" : "stopped", { name: name(x) });
      case "regimen_changed":
        return tt(x.planned ? "changesAhead" : "changed", { name: name(x) });
      case "event":
        return name(x);
      default:
        return x.title ? `${tt("report")} ${x.title}` : tt("report");
    }
  };

  const months: { key: string; label: string; items: Item[] }[] = [];
  for (const x of page.data?.items ?? []) {
    const [y, m] = x.day.split("-");
    // a transplant known only to the year sits under its year, never under January (H24)
    const yearOnly = x.precision === "year";
    const key = yearOnly ? y : `${y}-${m}`;
    const last = months.at(-1);
    if (last?.key === key) last.items.push(x);
    else
      months.push({
        key,
        label: yearOnly ? tt("year", { year: y }) : tt("month", { year: y, month: Number(m) }),
        items: [x],
      });
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <div className="flex max-w-4xl flex-col gap-8">
        {!page.data ? (
          <Failed>{t("sectionFailed")}</Failed>
        ) : months.length === 0 ? (
          <Empty>{tt("empty")}</Empty>
        ) : (
          months.map((month) => (
            <section key={month.key} aria-labelledby={`m-${month.key}`} className="flex flex-col">
              <h2
                id={`m-${month.key}`}
                className="pb-3 text-[17px] font-semibold tracking-tight text-ink"
              >
                {month.label}
              </h2>
              <ol className="relative flex flex-col border-l-2 border-ink-line pl-6">
                {month.items.map((x) => (
                  <li key={`${x.kind}-${x.id}`} className="relative pb-5 last:pb-0">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -left-[33px] top-1.5 h-3.5 w-3.5 rounded-full ring-4 ring-sky",
                        MARK[x.kind],
                      )}
                    />
                    <div className="relative flex flex-col gap-1 rounded-lg border border-ink-line bg-white px-4 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        {x.kind === "report" ? (
                          <Link
                            href={`/doctor/patients/${id}/results/${x.id}`}
                            className="text-[15px] font-semibold text-ink underline decoration-ink-line underline-offset-4 after:absolute after:inset-0 after:rounded-lg after:content-[''] hover:decoration-graft focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-graft"
                          >
                            {text(x)}
                          </Link>
                        ) : (
                          <span className="text-[15px] font-semibold text-ink">{text(x)}</span>
                        )}
                        <span className="text-[13px] text-ink-soft">{day(x)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-ink-soft">
                        {x.planned ? <Chip tone="graft">{tt("planned")}</Chip> : null}
                        {x.kind === "transplant" && x.detail ? (
                          <span>
                            {tt("graft", {
                              status: label(`app.emergency.graft.${x.detail}`, x.detail),
                            })}
                          </span>
                        ) : null}
                        {x.kind === "event" && x.detail ? (
                          <span>{label(`app.health.event.kinds.${x.detail}`, x.detail)}</span>
                        ) : null}
                        {x.until ? (
                          <span>
                            {tt(x.planned ? "untilAhead" : "until", { date: formatDate(x.until) })}
                          </span>
                        ) : null}
                        {x.kind === "report" && x.results !== null ? (
                          <>
                            <span>{tt("results", { count: x.results })}</span>
                            {x.flagged ? (
                              <Chip tone="specimen" glyph="⚠">
                                {tt("flagged", { flagged: x.flagged, count: x.results })}
                              </Chip>
                            ) : null}
                            {x.unflagged ? (
                              <span>{tt("unflagged", { count: x.unflagged })}</span>
                            ) : null}
                            {x.detail === "typed" ? <span>{tt("typed")}</span> : null}
                          </>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))
        )}
        {page.data?.next ? (
          <Link
            href={`/doctor/patients/${id}/timeline?cursor=${encodeURIComponent(page.data.next)}`}
            className="inline-flex min-h-11 w-fit items-center rounded-md border border-ink-line bg-white px-5 text-[15px] font-medium text-ink hover:border-graft"
          >
            {t("more")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
