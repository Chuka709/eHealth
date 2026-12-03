import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Empty, Failed, Sheet } from "@/components/doctor";
import { cn } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { doctorApi } from "@/lib/server/doctor";

import { EndTarget, NoteForm, RemoveNote, SteroidControl, TargetForm } from "./forms";

const LEVEL_TEST = "TAC"; // core/level_stats.py LEVEL_STATS_TESTS (Q63): tacrolimus only
const MONTHS = [6, 12, 24] as const;

/** Today in Ulaanbaatar as YYYY-MM-DD (the targets' "from" and "end" days). */
function todayUb(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(new Date());
}

/**
 * The doctor's own part of the chart (W4, 7.4): notes and lab targets the doctor writes (the
 * patient and those they share with see them under the doctor's name), the steroid emergency
 * card (shown with the NHS 2020 threshold; never inferred from the medicines - rule 10), and
 * the tacrolimus level numbers - mean, SD, CV%, time in target - with no threshold, colour or
 * verdict (H15, rule 10b). Texts are the app's, reviewed by a physician (Q12).
 */
export default async function PatientClinical({
  params,
  searchParams,
}: PageProps<"/doctor/patients/[id]/clinical">) {
  const { id } = await params;
  const query = await searchParams;
  const months = MONTHS.find((m) => String(m) === query.months) ?? 12;
  const t = await getTranslations("app.clinician");
  const td = await getTranslations("web.doctor");
  const api = await doctorApi();
  const path = { params: { path: { patient_id: id } } };
  const [notes, targets, steroid, tested, catalog, level] = await Promise.all([
    api.GET("/api/v1/patients/{patient_id}/doctor-notes", path),
    api.GET("/api/v1/patients/{patient_id}/targets", path),
    api.GET("/api/v1/patients/{patient_id}/steroid-card", path),
    api.GET("/api/v1/patients/{patient_id}/trends", path),
    api.GET("/api/v1/lab-tests"),
    api.GET("/api/v1/patients/{patient_id}/level-stats/{test_code}", {
      params: { path: { patient_id: id, test_code: LEVEL_TEST }, query: { months } },
    }),
  ]);
  const today = todayUb();
  const units = new Map((catalog.data ?? []).map((x) => [x.code, x.canonical_unit]));
  const names = new Map((catalog.data ?? []).map((x) => [x.code, x.name_mn]));
  // the tests with results, and tacrolimus always - a target may come before its first level
  const codes = [...new Set([LEVEL_TEST, ...(tested.data ?? []).map((x) => x.test_code)])].filter(
    (c) => units.get(c),
  );
  const testsForTargets = codes.map((c) => ({
    code: c,
    name: names.get(c) ?? c,
    unit: units.get(c) ?? "",
  }));
  const live = (targets.data ?? []).filter((x) => !x.valid_to || x.valid_to >= today);
  const range = (x: { low: string | null; high: string | null; unit: string }) =>
    x.low && x.high
      ? t("targets.between", { low: x.low, high: x.high, unit: x.unit })
      : x.low
        ? t("targets.atLeast", { low: x.low, unit: x.unit })
        : t("targets.atMost", { high: x.high ?? "", unit: x.unit });
  const s = level.data;

  return (
    <div className="mx-auto grid w-full max-w-6xl items-start gap-6 px-4 py-8 sm:px-8 lg:grid-cols-2 lg:gap-8">
      <p className="max-w-3xl text-[15px] leading-relaxed text-ink-soft lg:col-span-2">
        {t("introDoctor")}
      </p>

      <Sheet id="notes" title={t("notes.title")}>
        <div className="flex flex-col gap-5">
          <NoteForm patientId={id} />
          {!notes.data ? (
            <Failed>{td("sectionFailed")}</Failed>
          ) : notes.data.length === 0 ? (
            <Empty>{t("notes.none")}</Empty>
          ) : (
            <ul className="flex flex-col divide-y divide-ink-line border-t border-ink-line">
              {notes.data.map((n) => (
                <li key={n.id} className="flex flex-col gap-1 py-3">
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink">
                    {n.body}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] text-ink-soft">
                      {t("notes.meta", {
                        name: n.author_name ?? t("notes.formerDoctor"),
                        date: formatDate(n.created_at, true),
                      })}
                    </span>
                    {n.mine ? (
                      <RemoveNote noteId={n.id} when={formatDate(n.created_at, true)} />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Sheet>

      <div className="flex flex-col gap-6">
        <Sheet id="steroid" title={t("steroid.title")} tone="specimen">
          <div className="flex flex-col gap-3">
            <p className="text-[15px] leading-relaxed text-ink">{t("steroid.what")}</p>
            <p className="text-[13px] leading-relaxed text-ink-soft">{t("steroid.threshold")}</p>
            {!steroid.response.ok ? (
              <Failed>{td("sectionFailed")}</Failed>
            ) : (
              <>
                <p className="text-[15px] font-medium text-ink">
                  {steroid.data
                    ? steroid.data.by_doctor
                      ? steroid.data.doctor_name
                        ? t("steroid.markedByDoctor", {
                            name: steroid.data.doctor_name,
                            date: formatDate(steroid.data.marked_on),
                          })
                        : t("steroid.markedByFormerDoctor", {
                            date: formatDate(steroid.data.marked_on),
                          })
                      : t("steroid.markedBySelf", { date: formatDate(steroid.data.marked_on) })
                    : t("steroid.none")}
                </p>
                <SteroidControl patientId={id} marked={Boolean(steroid.data)} />
              </>
            )}
          </div>
        </Sheet>

        <Sheet id="targets" title={t("targets.title")} hint={t("targets.hint")}>
          <div className="flex flex-col gap-5">
            {!targets.data ? (
              <Failed>{td("sectionFailed")}</Failed>
            ) : live.length === 0 ? (
              <Empty>{t("targets.none")}</Empty>
            ) : (
              <ul className="flex flex-col divide-y divide-ink-line">
                {live.map((x) => (
                  <li key={x.id} className="flex flex-col gap-1 py-3 first:pt-0">
                    <span className="text-[15px] font-semibold text-ink">
                      {names.get(x.test_code) ?? x.test_code}
                    </span>
                    <span className="text-[15px] text-ink">{range(x)}</span>
                    <span className="flex flex-wrap gap-x-3 text-[13px] text-ink-soft">
                      <span>
                        {x.valid_to
                          ? t("targets.period", {
                              from: formatDate(x.valid_from),
                              to: formatDate(x.valid_to),
                            })
                          : t("targets.since", { from: formatDate(x.valid_from) })}
                      </span>
                      {x.note ? <span>{x.note}</span> : null}
                    </span>
                    <span className="text-[13px] text-ink-soft">
                      {t("targets.by", { name: x.set_by_name ?? t("targets.formerDoctor") })}
                    </span>
                    {/* only a target still open ends here; one with an end day already has it */}
                    {x.valid_to === null ? (
                      <EndTarget
                        targetId={x.id}
                        name={names.get(x.test_code) ?? x.test_code}
                        // ISO dates compare as text: the later of its start and today
                        // biome-ignore lint/complexity/useMathMinMax: strings, not numbers
                        on={x.valid_from > today ? x.valid_from : today}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {testsForTargets.length > 0 ? (
              <div className="border-t border-ink-line pt-4">
                <TargetForm patientId={id} tests={testsForTargets} today={today} />
              </div>
            ) : null}
          </div>
        </Sheet>
      </div>

      <Sheet
        id="level"
        title={t("level.title")}
        hint={t("level.notAVerdict")}
        className="lg:col-span-2"
      >
        {!s ? (
          <Failed>{td("sectionFailed")}</Failed>
        ) : (
          <div className="flex flex-col gap-5">
            <nav aria-label={t("level.period")}>
              <ul className="flex w-fit rounded-md border border-ink-line bg-white p-0.5">
                {MONTHS.map((m) => (
                  <li key={m}>
                    <Link
                      scroll={false}
                      href={`/doctor/patients/${id}/clinical?months=${m}`}
                      aria-current={m === months ? "page" : undefined}
                      className={cn(
                        "inline-flex min-h-11 items-center rounded px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-graft",
                        m === months ? "bg-ink text-white" : "text-ink-soft hover:text-ink",
                      )}
                    >
                      {t("level.months", { n: m })}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            {s.reason ? (
              <Empty>{t(`level.reason.${s.reason}` as "level.reason.too_few")}</Empty>
            ) : (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                {[
                  [t("level.n"), String(s.n)],
                  [t("level.mean"), s.mean ? `${s.mean} ${s.unit ?? ""}` : "—"],
                  [t("level.sd"), s.sd ? `${s.sd} ${s.unit ?? ""}` : "—"],
                  [t("level.cv"), s.cv_percent ? `${s.cv_percent}%` : "—"],
                ].map(([term, value]) => (
                  <div key={term} className="flex flex-col gap-0.5">
                    <dt className="text-[13px] text-ink-soft">{term}</dt>
                    <dd className="text-[28px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
                {s.with_target > 0 ? (
                  <div className="col-span-2 flex flex-col gap-0.5 sm:col-span-4">
                    <dt className="text-[13px] text-ink-soft">{t("level.inTarget")}</dt>
                    <dd className="text-[17px] font-medium text-ink">
                      {t("level.inTargetValue", {
                        n: s.in_target,
                        of: s.with_target,
                        pct: s.in_target_percent ?? "—",
                      })}
                    </dd>
                  </div>
                ) : null}
              </dl>
            )}
            <div className="flex flex-col gap-1 text-[13px] text-ink-soft">
              <p>{t("level.what", { months: s.settle_months })}</p>
              {s.counted_from ? (
                <p>{t("level.countedFrom", { date: formatDate(s.counted_from) })}</p>
              ) : null}
              {(
                [
                  "bounds_left_out",
                  "not_numeric_left_out",
                  "other_unit_left_out",
                  "no_date_left_out",
                  "early_left_out",
                  "duplicates_left_out",
                  "same_day_left_out",
                ] as const
              )
                .filter((k) => s[k] > 0)
                .map((k) => (
                  <p key={k}>{t(`level.leftOut.${k}`, { n: s[k], months: s.settle_months })}</p>
                ))}
              {s.labs.length > 1 ? (
                <p className="text-specimen">{t("level.labsMixed", { labs: s.labs.join(", ") })}</p>
              ) : null}
              {s.lab_unknown > 0 ? (
                <p className="text-specimen">{t("level.labUnknown", { n: s.lab_unknown })}</p>
              ) : null}
            </div>
            {s.values.length > 0 ? (
              <details className="group rounded-md border border-ink-line">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-3 text-[15px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-graft">
                  <span
                    aria-hidden="true"
                    className="transition-transform group-open:rotate-90 motion-reduce:transition-none"
                  >
                    ▸
                  </span>
                  {t("level.showValues", { n: s.values.length })}
                </summary>
                <ul className="divide-y divide-ink-line border-t border-ink-line">
                  {s.values.map((v) => (
                    <li
                      key={`${v.collected_on}-${v.value}`}
                      className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-2 text-[15px]"
                    >
                      <span className="text-ink-soft">{formatDate(v.collected_on)}</span>
                      <span className="font-semibold text-ink">
                        {v.value} {s.unit ?? ""}
                      </span>
                      <span className="text-ink-soft">{v.lab ?? "—"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        )}
      </Sheet>
    </div>
  );
}
