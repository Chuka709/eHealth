import type { components } from "@labtrack/shared";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Chip, type ChipTone, Empty, Failed, Sheet, SpecimenStrip } from "@/components/doctor";
import { formatDate, formatPartial } from "@/lib/dates";
import { doseText } from "@/lib/dose";
import { FLAGS, flagTone } from "@/lib/flags";
import { doctorApi } from "@/lib/server/doctor";

type Value = components["schemas"]["ValueOut"];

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

/**
 * The patient's chart (W2, docs/DESIGN_DOCTOR_WEB.md). An ink identity band - name and birth
 * date always in view on a screen (H42) - then what needs a look, the key values as specimen
 * strips, and beside them allergies (first on a phone), the transplant and the medicines.
 * Only confirmed results (rule 4); a section that could not be read says so instead of
 * looking empty (H17, H34).
 */
export default async function PatientChart({ params }: PageProps<"/doctor/patients/[id]">) {
  const { id } = await params;
  const t = await getTranslations("web.doctor");
  const tf = await getTranslations("app.upload.review.flags");
  const tm = await getTranslations("app.meds");
  const ts = await getTranslations("web.share");
  const tl = await getTranslations();
  const label = (key: string, fallback: string) => (tl.has(key) ? tl(key) : fallback);

  const api = await doctorApi();
  const path = { params: { path: { patient_id: id } } };
  const { data: patient } = await api.GET("/api/v1/patients/{patient_id}", path);
  if (patient?.access_level !== "doctor") notFound();
  const [dashboard, allergies, nka, transplants, medications, steroid] = await Promise.all([
    api.GET("/api/v1/patients/{patient_id}/dashboard", path),
    api.GET("/api/v1/patients/{patient_id}/allergies", path),
    api.GET("/api/v1/patients/{patient_id}/no-known-allergies", path),
    api.GET("/api/v1/patients/{patient_id}/transplants", path),
    api.GET("/api/v1/patients/{patient_id}/medications", path),
    api.GET("/api/v1/patients/{patient_id}/steroid-card", path),
  ]);
  // a missing steroid card is `null` with 200; anything else that is not ok is a failure
  const steroidFailed = !steroid.response.ok;
  const current = (medications.data ?? []).filter((m) => m.is_current);
  const latestDates = (dashboard.data?.cards ?? []).flatMap((c) =>
    c.latest ? [c.latest.collected_at] : [],
  );
  const lastResult = latestDates.sort().at(-1);

  const flag = (v: Value) => {
    const key = FLAGS.has(v.flag) ? v.flag : "no_reference";
    return (
      <Chip tone={FLAG_CHIP[key] ?? "quiet"} glyph={flagTone(key).glyph}>
        {tf(key)}
      </Chip>
    );
  };
  const printed = (v: Value) => [v.raw_value, v.raw_unit].filter(Boolean).join(" ");
  const check = (v: Value) =>
    v.possibly_critical ? (
      <Chip tone="allergy" glyph="?">
        {t("possiblyCritical")}
      </Chip>
    ) : null;

  return (
    <>
      <header className="bg-ink text-white md:sticky md:top-0 md:z-10 print:static print:bg-white print:text-ink">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:px-8 md:flex-row md:items-end md:gap-8">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Link
              href="/doctor"
              className="inline-flex min-h-9 w-fit items-center text-[15px] text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white print:hidden"
            >
              {t("backToList")}
            </Link>
            <h1 className="break-words text-[28px] font-semibold leading-tight tracking-tight sm:text-[34px]">
              {patient.full_name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-[17px] text-white/85">
                <span>
                  {patient.birth_date
                    ? t("born", { date: formatDate(patient.birth_date) })
                    : t("bornUnknown")}
                </span>
                {patient.sex === "unknown" ? null : <span>{t(`sex.${patient.sex}`)}</span>}
                {patient.is_minor ? <span>{t("minor")}</span> : null}
              </p>
              <div className="flex flex-wrap gap-2">
                {(transplants.data ?? []).map((x) => (
                  <Chip key={x.id} tone="inverse">
                    {label(`app.transplant.organ.${x.organ}`, x.organ)}
                    {x.transplant_date
                      ? ` ${formatPartial(x.transplant_date, x.date_precision)}`
                      : ""}
                  </Chip>
                ))}
                {steroid.data ? (
                  <Chip tone="specimen" glyph="!">
                    {t("steroidCard")}
                  </Chip>
                ) : null}
              </div>
            </div>
          </div>
          <dl className="flex flex-col gap-1 text-[15px] text-white/80 md:text-right">
            <div>
              <dt className="sr-only">{t("lastResult", { date: "" })}</dt>
              <dd>
                {lastResult ? t("lastResult", { date: formatDate(lastResult) }) : t("noResultYet")}
              </dd>
            </div>
            <div>
              <dt className="sr-only">{t("colAccess")}</dt>
              <dd>
                {patient.access_expires_at
                  ? t("accessUntil", { date: formatDate(patient.access_expires_at) })
                  : t("accessOpen")}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          <p className="max-w-3xl text-[15px] leading-relaxed text-ink-soft">{ts("disclaimer")}</p>

          {!dashboard.data ? (
            <Sheet id="key" title={t("keyTitle")}>
              <Failed>{t("sectionFailed")}</Failed>
            </Sheet>
          ) : (
            <>
              {dashboard.data.attention.length > 0 ? (
                <Sheet
                  id="attention"
                  title={t("attentionTitle")}
                  hint={t("attentionHint")}
                  tone="specimen"
                >
                  <ul className="divide-y divide-ink-line">
                    {dashboard.data.attention.map((a) => (
                      <li
                        key={a.test_code}
                        className="grid gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(10rem,1fr)_auto]"
                      >
                        <div className="flex flex-col">
                          <span className="text-[17px] font-medium text-ink">{a.name_mn}</span>
                          <span className="flex flex-wrap gap-x-3 text-[13px] text-ink-soft">
                            <span>{formatDate(a.latest.collected_at)}</span>
                            <span>
                              {a.latest.ref_text
                                ? t("reference", { range: a.latest.ref_text })
                                : t("noReference")}
                            </span>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          <span className="text-[19px] font-semibold text-ink">
                            {printed(a.latest)}
                          </span>
                          {flag(a.latest)}
                          {check(a.latest)}
                        </div>
                      </li>
                    ))}
                  </ul>
                </Sheet>
              ) : null}

              <Sheet id="key" title={t("keyTitle")} hint={t("keyHint")}>
                {dashboard.data.cards.some((c) => c.latest) ? (
                  <ul className="divide-y divide-ink-line">
                    {dashboard.data.cards.map((c) =>
                      c.latest ? (
                        <li
                          key={c.test_code}
                          className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                            <span className="text-[17px] font-medium text-ink">{c.name_mn}</span>
                            <span className="text-[28px] font-semibold leading-none tracking-tight text-ink">
                              {printed(c.latest)}
                            </span>
                          </div>
                          <SpecimenStrip
                            value={c.latest.value}
                            low={c.latest.ref_low}
                            high={c.latest.ref_high}
                            comparator={c.latest.comparator}
                            marker={c.latest.flag === "normal" ? "in" : "out"}
                          />
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-ink-soft">
                            {flag(c.latest)}
                            {check(c.latest)}
                            <span>
                              {c.latest.ref_text
                                ? t("reference", { range: c.latest.ref_text })
                                : t("noReference")}
                            </span>
                            <span>{formatDate(c.latest.collected_at)}</span>
                            {c.change?.previous_raw_value ? (
                              <span>
                                {t("previous", {
                                  value: [c.change.previous_raw_value, c.change.previous_raw_unit]
                                    .filter(Boolean)
                                    .join(" "),
                                  date: formatDate(c.change.previous_collected_at),
                                })}
                              </span>
                            ) : null}
                          </div>
                        </li>
                      ) : null,
                    )}
                  </ul>
                ) : (
                  <Empty>{t("noResults")}</Empty>
                )}
              </Sheet>
            </>
          )}
        </div>

        {/* first on a phone: allergies before any result (safety), beside them on a screen */}
        <aside className="order-first flex flex-col gap-6 lg:order-none">
          <Sheet id="allergies" title={t("allergiesTitle")} tone="allergy">
            {!allergies.data ? (
              <Failed>{t("sectionFailed")}</Failed>
            ) : allergies.data.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {allergies.data.map((a) => (
                  <li key={a.id} className="flex flex-col">
                    <span className="text-[17px] font-semibold text-allergy">{a.substance}</span>
                    {a.reaction || a.severity ? (
                      <span className="flex flex-wrap gap-x-3 text-[15px] text-ink-soft">
                        {a.reaction ? <span>{a.reaction}</span> : null}
                        {a.severity ? (
                          <span>
                            {label(`app.health.allergy.severities.${a.severity}`, a.severity)}
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : nka.data?.confirmed_on ? (
              <Empty>{t("nka", { date: formatDate(nka.data.confirmed_on) })}</Empty>
            ) : nka.data ? (
              <Empty>{t("noAllergiesRecorded")}</Empty>
            ) : (
              <Failed>{t("sectionFailed")}</Failed>
            )}
            {steroidFailed ? (
              <div className="mt-3">
                <Failed>{t("sectionFailed")}</Failed>
              </div>
            ) : steroid.data ? (
              <p className="mt-4 border-t border-ink-line pt-3 text-[15px] text-ink">
                <span className="font-semibold">{t("steroidCard")}</span>{" "}
                <span className="text-ink-soft">
                  {steroid.data.by_doctor
                    ? steroid.data.doctor_name
                      ? t("steroidBy", { name: steroid.data.doctor_name })
                      : t("steroidByDoctor")
                    : t("steroidSelf")}
                </span>
              </p>
            ) : null}
          </Sheet>

          <Sheet id="transplant" title={t("transplantTitle")}>
            {!transplants.data ? (
              <Failed>{t("sectionFailed")}</Failed>
            ) : transplants.data.length > 0 ? (
              <div className="flex flex-col gap-5">
                {transplants.data.map((x) => (
                  <dl key={x.id} className="flex flex-col gap-3">
                    {[
                      [ts("organ"), label(`app.transplant.organ.${x.organ}`, x.organ)],
                      [
                        ts("date"),
                        x.transplant_date
                          ? formatPartial(x.transplant_date, x.date_precision)
                          : "—",
                      ],
                      [ts("transplantField.hospital"), x.hospital],
                      [
                        ts("transplantField.donor"),
                        x.donor_type
                          ? label(`app.transplant.donor.${x.donor_type}`, x.donor_type)
                          : null,
                      ],
                      [
                        ts("transplantField.graft"),
                        x.graft_status
                          ? label(`app.emergency.graft.${x.graft_status}`, x.graft_status)
                          : null,
                      ],
                    ]
                      .filter(([, value]) => value)
                      .map(([term, value]) => (
                        <div key={term} className="flex flex-col">
                          <dt className="text-[13px] text-ink-soft">{term}</dt>
                          <dd className="text-[15px] text-ink">{value}</dd>
                        </div>
                      ))}
                  </dl>
                ))}
              </div>
            ) : (
              <Empty>{t("noTransplant")}</Empty>
            )}
          </Sheet>

          <Sheet id="meds" title={t("medsTitle")} hint={t("medsHint")}>
            {!medications.data ? (
              <Failed>{t("sectionFailed")}</Failed>
            ) : current.length > 0 ? (
              <ul className="divide-y divide-ink-line">
                {current.map((m) => (
                  <li key={m.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
                    <span className="text-[15px] font-semibold text-ink">
                      {m.name}
                      {m.strength ? (
                        <span className="ml-2 font-normal text-ink-soft">{m.strength}</span>
                      ) : null}
                    </span>
                    <span className="text-[15px] text-ink">
                      {m.current_regimen ? doseText((k) => tm(k), m.current_regimen) : t("noDose")}
                    </span>
                    {m.started_on ? (
                      <span className="text-[13px] text-ink-soft">
                        {t("medSince", { date: formatDate(m.started_on) })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{t("noMeds")}</Empty>
            )}
          </Sheet>
        </aside>

        <p className="text-[13px] text-ink-soft lg:col-span-2">{t("viewNoted")}</p>
      </div>
    </>
  );
}
