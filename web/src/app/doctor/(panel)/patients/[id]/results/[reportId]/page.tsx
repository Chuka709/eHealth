import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Chip, FlagChip, Sheet } from "@/components/doctor";
import { formatDate } from "@/lib/dates";
import { doctorApi } from "@/lib/server/doctor";

/**
 * One confirmed lab report as printed (W3): every row with its printed name, value and unit,
 * the lab's range and the server's flag (rules 5-6); the sample time, marked when the patient
 * entered it (Q65); and for a drug level, the last recorded dose before the sample - a fact,
 * no interpretation (rule 10b).
 */
export default async function PatientReport({
  params,
}: PageProps<"/doctor/patients/[id]/results/[reportId]">) {
  const { id, reportId } = await params;
  const t = await getTranslations("web.doctor");
  const tr = await getTranslations("app.upload.review");
  const tf = await getTranslations("app.upload.review.flags");
  const api = await doctorApi();
  const { data: report } = await api.GET("/api/v1/patients/{patient_id}/reports/{report_id}", {
    params: { path: { patient_id: id, report_id: reportId } },
  });
  if (report?.status !== "confirmed") notFound();
  const minute = report.collected_precision === "minute";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <div className="flex max-w-4xl flex-col gap-6">
        <Link
          href={`/doctor/patients/${id}/results`}
          className="inline-flex min-h-11 w-fit items-center text-[15px] font-medium text-graft underline underline-offset-4"
        >
          {t("reportBackToResults")}
        </Link>
        <div className="flex flex-col gap-2">
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
            {report.lab_name ?? t("reportTitle")}
          </h2>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[17px] text-ink-soft">
            {report.collected_at ? (
              <span>{t("reportCollected", { date: formatDate(report.collected_at, minute) })}</span>
            ) : null}
            {report.collected_by_user ? (
              <Chip tone="specimen">{t("reportCollectedByUser")}</Chip>
            ) : null}
            {report.panel_name ? <span>{report.panel_name}</span> : null}
            {report.specimen ? <span>{report.specimen}</span> : null}
          </p>
        </div>

        <Sheet id="rows" title={t("reportTitle")}>
          <section
            aria-labelledby="rows"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must take focus
            tabIndex={0}
            className="overflow-x-auto rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
          >
            <table className="w-full min-w-[38rem] border-collapse text-left text-[15px]">
              <thead>
                <tr className="text-[13px] text-ink-soft">
                  <th scope="col" className="pb-2 pr-4 font-medium">
                    {t("colTest")}
                  </th>
                  <th scope="col" className="pb-2 pr-4 font-medium">
                    {t("colValue")}
                  </th>
                  <th scope="col" className="pb-2 pr-4 font-medium">
                    {t("colRange")}
                  </th>
                  <th scope="col" className="pb-2 font-medium">
                    {t("colFlag")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.results.map((r) => {
                  const doses = report.last_doses.filter((d) => d.test_code === r.test_code);
                  return (
                    <tr key={r.id} className="border-t border-ink-line align-top">
                      <td className="py-3 pr-4">
                        <span className="font-medium text-ink">{r.test_name_mn ?? r.raw_name}</span>
                        {r.test_name_mn && r.test_name_mn !== r.raw_name ? (
                          <span className="block text-[13px] text-ink-soft">{r.raw_name}</span>
                        ) : null}
                        {doses.map((d) => (
                          <span
                            key={d.medication_id}
                            className="mt-1 block text-[13px] text-ink-soft"
                          >
                            {d.time_unknown || d.taken_at === null || d.minutes_before === null
                              ? tr("lastDoseUnknown", { medicine: d.medication_name })
                              : tr("lastDose", {
                                  medicine: d.medication_name,
                                  time: formatDate(d.taken_at, true),
                                  hours: Math.floor(d.minutes_before / 60),
                                  minutes: d.minutes_before % 60,
                                })}
                            {d.other_records > 0
                              ? ` ${tr("lastDoseExtra", { count: d.other_records })}`
                              : null}
                          </span>
                        ))}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-ink">
                        {[r.raw_value, r.raw_unit].filter(Boolean).join(" ")}
                      </td>
                      <td className="py-3 pr-4 text-ink-soft">
                        {r.ref_text ?? "—"}
                        {r.critical_text ? (
                          <span className="block text-[13px] text-allergy">
                            {tr("critical", { range: r.critical_text })}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3">
                        <span className="flex flex-wrap gap-1.5">
                          <FlagChip flag={r.flag} label={(k) => tf(k)} />
                          {r.issues.includes("possible_critical") ? (
                            <Chip tone="allergy" glyph="?">
                              {t("possiblyCritical")}
                            </Chip>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </Sheet>
      </div>
    </div>
  );
}
