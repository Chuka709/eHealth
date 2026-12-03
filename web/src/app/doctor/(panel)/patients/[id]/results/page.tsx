import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Chip, Empty, Failed } from "@/components/doctor";
import { formatDate } from "@/lib/dates";
import { doctorApi } from "@/lib/server/doctor";

/**
 * Every confirmed lab report (W3), newest first: when the sample was taken, the lab, how many
 * values and how many carry a flag (counts - never "all fine", H34). Each opens as printed.
 */
export default async function PatientResults({
  params,
  searchParams,
}: PageProps<"/doctor/patients/[id]/results">) {
  const { id } = await params;
  const query = await searchParams;
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const t = await getTranslations("web.doctor");
  const tt = await getTranslations("app.timeline");
  const api = await doctorApi();
  const page = await api.GET("/api/v1/patients/{patient_id}/timeline", {
    params: { path: { patient_id: id }, query: { kinds: ["report"], cursor, limit: 50 } },
  });
  const reports = page.data?.items ?? [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <div className="flex max-w-4xl flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-[22px] font-semibold tracking-tight text-ink">{t("resultsTitle")}</h2>
          <p className="text-[15px] text-ink-soft">{t("resultsHint")}</p>
        </div>
        {!page.data ? (
          <Failed>{t("sectionFailed")}</Failed>
        ) : reports.length === 0 ? (
          <Empty>{t("noResults")}</Empty>
        ) : (
          <ul className="overflow-hidden rounded-lg border border-ink-line bg-white">
            {reports.map((r) => (
              <li key={r.id} className="group relative border-b border-ink-line last:border-b-0">
                <div className="grid gap-x-6 gap-y-2 px-5 py-4 hover:bg-graft-wash/30 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-center">
                  <span className="text-[15px] text-ink-soft">
                    {r.at && r.precision === "minute" ? formatDate(r.at, true) : formatDate(r.day)}
                  </span>
                  <Link
                    href={`/doctor/patients/${id}/results/${r.id}`}
                    className="text-[17px] font-semibold text-ink after:absolute after:inset-0 after:content-[''] group-hover:text-graft focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-graft"
                  >
                    {r.title ?? tt("report")}
                  </Link>
                  <span className="flex flex-wrap items-center gap-2 text-[13px] text-ink-soft sm:justify-end">
                    {r.results !== null ? <span>{tt("results", { count: r.results })}</span> : null}
                    {r.flagged ? (
                      <Chip tone="specimen" glyph="⚠">
                        {tt("flagged", { flagged: r.flagged, count: r.results ?? 0 })}
                      </Chip>
                    ) : null}
                    {r.unflagged ? <span>{tt("unflagged", { count: r.unflagged })}</span> : null}
                    {r.detail === "typed" ? <Chip>{tt("typed")}</Chip> : null}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {page.data?.next ? (
          <Link
            href={`/doctor/patients/${id}/results?cursor=${encodeURIComponent(page.data.next)}`}
            className="inline-flex min-h-11 w-fit items-center rounded-md border border-ink-line bg-white px-5 text-[15px] font-medium text-ink hover:border-graft"
          >
            {t("more")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
