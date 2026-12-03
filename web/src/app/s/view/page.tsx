import type { components } from "@labtrack/shared";
import { getTranslations } from "next-intl/server";

import { Sheet } from "@/components/site";
import { Badge, Button, Card } from "@/components/ui";
import { formatDate, formatPartial } from "@/lib/dates";
import { doseText } from "@/lib/dose";
import { FLAGS, flagTone } from "@/lib/flags";
import { shareApi, shareSession } from "@/lib/server/share";

import { endShare } from "../actions";

type Lab = components["schemas"]["SharedLabOut"];

/** Read-only view of what the link shares (Phase 7.3). Nothing here computes or judges. */
export default async function ShareViewPage() {
  const t = await getTranslations("web.share");
  const tf = await getTranslations("app.upload.review.flags");
  const tr = await getTranslations("app.upload.review");
  const tl = await getTranslations();
  const tm = await getTranslations("app.meds");
  if (!(await shareSession())) return <Ended text={t("noSession")} title={t("endedTitle")} />;
  const api = await shareApi();
  const { data } = await api.GET("/api/v1/share/record");
  if (!data) return <Ended text={t("noSession")} title={t("endedTitle")} />;
  const label = (key: string, fallback: string) => (tl.has(key) ? tl(key) : fallback);
  const day = (iso: string | null | undefined) => (iso ? formatDate(iso) : "—");
  const SECTIONS = ["summary", "transplant", "meds", "labs", "events", "vitals"] as const;
  const notShared = SECTIONS.filter((k) => !data.scopes.includes(k));

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8 sm:py-10">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">
            {t("recordOf", { name: data.full_name })}
          </h1>
          <form action={endShare}>
            <Button type="submit" variant="secondary">
              {t("end")}
            </Button>
          </form>
        </div>
        <p className="text-[17px] text-ink-soft">
          {t("until", { time: formatDate(data.expires_at, true) })}
          {data.date_from || data.date_to
            ? ` · ${
                data.date_from && data.date_to
                  ? t("range", { from: day(data.date_from), to: day(data.date_to) })
                  : data.date_from
                    ? t("rangeFrom", { from: day(data.date_from) })
                    : t("rangeTo", { to: day(data.date_to) })
              }`
            : ""}
        </p>
        <p
          role="note"
          className="border-l-4 border-graft bg-white px-4 py-3 text-[15px] leading-relaxed"
        >
          {t("disclaimer")}
        </p>
      </header>

      {data.summary ? (
        <Card title={t("sections.summary")}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-ink-soft">{t("birthDate")}</dt>
            <dd>{day(data.summary.birth_date)}</dd>
          </dl>
          <h3 className="text-[17px] font-semibold">{t("allergies")}</h3>
          {data.summary.allergies.length === 0 ? (
            <p className="text-ink-soft">
              {/* a dated statement (Q39); none recorded is never "no allergies" (H17) */}
              {data.summary.no_known_allergies_on
                ? t("noKnownAllergies", { date: day(data.summary.no_known_allergies_on) })
                : t("noAllergies")}
            </p>
          ) : (
            // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of an unstyled list
            <ul role="list" className="flex flex-col gap-2">
              {data.summary.allergies.map((a) => (
                <li
                  key={a.substance}
                  className="border-l-4 border-allergy bg-allergy-wash px-3 py-2 font-medium text-allergy"
                >
                  <span aria-hidden="true">⚠ </span>
                  {[
                    a.substance,
                    a.reaction,
                    a.severity
                      ? label(`app.health.allergy.severities.${a.severity}`, a.severity)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" — ")}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {data.transplants ? (
        <Card title={t("sections.transplant")}>
          {data.transplants.length === 0 ? <p>{t("none")}</p> : null}
          {data.transplants.map((x) => (
            <dl
              key={`${x.organ}-${x.transplant_date}`}
              className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1"
            >
              <dt className="text-ink-soft">{t("organ")}</dt>
              <dd>{label(`app.transplant.organ.${x.organ}`, x.organ)}</dd>
              <dt className="text-ink-soft">{t("date")}</dt>
              <dd>
                {x.transplant_date ? formatPartial(x.transplant_date, x.date_precision) : "—"}
              </dd>
              {(
                [
                  ["hospital", x.hospital],
                  [
                    "donor",
                    x.donor_type
                      ? label(`app.transplant.donor.${x.donor_type}`, x.donor_type)
                      : null,
                  ],
                  ["bloodTypes", pair(x.recipient_blood_type, x.donor_blood_type)],
                  ["cmv", pair(x.cmv_recipient, x.cmv_donor)],
                  ["ebv", pair(x.ebv_recipient, x.ebv_donor)],
                  ["primaryDisease", x.primary_disease],
                  ["induction", x.induction_therapy],
                  [
                    "graft",
                    x.graft_status
                      ? label(`app.emergency.graft.${x.graft_status}`, x.graft_status)
                      : null,
                  ],
                  ["followUp", [x.follow_up_center, x.follow_up_doctor].filter(Boolean).join(", ")],
                ] as const
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <Row key={k} name={t(`transplantField.${k}`)} value={String(v)} />
                ))}
            </dl>
          ))}
        </Card>
      ) : null}

      {data.medications ? (
        <Card title={t("sections.meds")}>
          {data.medications.length === 0 ? <p>{t("none")}</p> : null}
          <ul className="flex flex-col gap-3">
            {data.medications.map((m) => (
              <li key={`${m.name}-${m.started_on}`} className="border-b border-ink-line pb-2">
                <p className="text-[17px] font-semibold">
                  {[m.name, m.strength, m.form].filter(Boolean).join(" · ")}
                </p>
                <p className="text-sm text-ink-soft">
                  {m.stopped_on
                    ? t("medDates", { from: day(m.started_on), to: day(m.stopped_on) })
                    : t("medSince", { from: day(m.started_on) })}
                </p>
                {m.regimens.map((g) => (
                  <p key={g.effective_from} className="text-sm">
                    {t("doseFrom", {
                      date: day(g.effective_from),
                      dose: doseText((k) => tm(k), g),
                    })}
                    {g.instructions ? ` — ${g.instructions}` : ""}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {data.labs ? (
        <Card title={t("sections.labs")}>
          {data.labs.length === 0 ? (
            <p>{t("none")}</p>
          ) : (
            <LabTable labs={data.labs} t={t} tf={tf} tr={tr} />
          )}
        </Card>
      ) : null}

      {data.events ? (
        <Card title={t("sections.events")}>
          {data.events.length === 0 ? <p>{t("none")}</p> : null}
          <ul className="flex flex-col gap-2">
            {data.events.map((e) => (
              <li key={`${e.kind}-${e.started_on}-${e.title}`}>
                <span className="font-semibold">
                  {label(`app.health.event.kinds.${e.kind}`, e.kind)}
                </span>
                {e.title ? ` — ${e.title}` : ""} · {day(e.started_on)}
                {e.ended_on ? ` – ${day(e.ended_on)}` : ""}
                {e.place ? ` · ${e.place}` : ""}
                {e.outcome ? ` · ${e.outcome}` : ""}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {notShared.length > 0 ? (
        <p className="text-sm text-ink-soft">
          {t("notShared", { sections: notShared.map((k) => t(`sections.${k}`)).join(", ") })}
        </p>
      ) : null}

      {data.vitals ? (
        <Card title={t("sections.vitals")}>
          {data.vitals.length === 0 ? (
            <p>{t("none")}</p>
          ) : (
            <table className="w-full text-left text-sm tabular-nums">
              <caption className="sr-only">{t("sections.vitals")}</caption>
              <thead>
                <tr>
                  <th scope="col" className="py-1">
                    {t("when")}
                  </th>
                  <th scope="col" className="py-1">
                    {t("measure")}
                  </th>
                  <th scope="col" className="py-1">
                    {t("value")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.vitals.map((v) => (
                  <tr key={`${v.kind}-${v.measured_at}`} className="border-t border-ink-line">
                    <td className="py-1">{formatDate(v.measured_at, true)}</td>
                    <td className="py-1">{label(`app.health.vital.kinds.${v.kind}`, v.kind)}</td>
                    <td className="py-1">{[v.value, v.unit].filter(Boolean).join(" ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      ) : null}
    </main>
  );
}

/** "recipient / donor", or nothing when neither is known (never a bare "/"). */
function pair(
  recipient: string | null | undefined,
  donor: string | null | undefined,
): string | null {
  if (!recipient && !donor) return null;
  return `${recipient ?? "—"} / ${donor ?? "—"}`;
}

function Row({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt className="text-ink-soft">{name}</dt>
      <dd>{value}</dd>
    </>
  );
}

/** Rows from one sample: same time, lab and "time entered by the person" note. */
function bySample(labs: Lab[]): Lab[][] {
  const groups: Lab[][] = [];
  const key = (r: Lab) =>
    [r.collected_at, r.collected_precision, r.lab_name ?? "", r.collected_by_user].join("|");
  for (const r of labs) {
    const last = groups.at(-1);
    if (last && key(last[0]) === key(r)) last.push(r);
    else groups.push([r]);
  }
  return groups;
}

/**
 * The results by sample: the time, the lab and the "entered by the person" note once, then a
 * row per test. Three columns on a phone (the range moves under the value), four from 640 px -
 * nothing scrolls sideways.
 */
function LabTable({
  labs,
  t,
  tf,
  tr,
}: {
  labs: Lab[];
  t: Awaited<ReturnType<typeof getTranslations<"web.share">>>;
  tf: Awaited<ReturnType<typeof getTranslations<"app.upload.review.flags">>>;
  tr: Awaited<ReturnType<typeof getTranslations<"app.upload.review">>>;
}) {
  return (
    <div className="flex flex-col gap-6">
      {bySample(labs).map((rows, g) => {
        const first = rows[0];
        const when =
          first.collected_precision === "day"
            ? formatDate(first.collected_at)
            : formatDate(first.collected_at, true);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: samples have no id here (none is shared)
          <section key={g} className="flex flex-col gap-2">
            <h3 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-ink pb-2">
              <span className="text-[17px] font-semibold tabular-nums">{when}</span>
              {first.lab_name ? (
                <span className="text-[15px] text-ink-soft">{first.lab_name}</span>
              ) : null}
            </h3>
            {first.collected_by_user ? (
              <p className="text-[14px] text-specimen">{tr("collectedByUser")}</p>
            ) : null}
            <table className="w-full table-fixed text-left text-[15px] tabular-nums">
              <caption className="sr-only">
                {t("sections.labs")}: {when}
                {first.lab_name ? `, ${first.lab_name}` : ""}
              </caption>
              <thead className="text-[13px] text-ink-soft">
                <tr>
                  <th scope="col" className="w-[38%] py-1 pr-3 font-medium sm:w-[30%]">
                    {t("test")}
                  </th>
                  <th scope="col" className="py-1 pr-3 font-medium">
                    {t("value")}
                  </th>
                  <th scope="col" className="hidden py-1 pr-3 font-medium sm:table-cell">
                    {t("reference")}
                  </th>
                  <th scope="col" className="w-[34%] py-1 font-medium sm:w-[26%]">
                    {t("flag")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const f = flagTone(r.flag);
                  const flag = r.flag && FLAGS.has(r.flag) ? r.flag : "unknown";
                  const reference = (
                    <>
                      {r.ref_text ?? "—"}
                      {r.critical_text ? (
                        <span className="block text-ink-soft">
                          {t("critical", { text: r.critical_text })}
                        </span>
                      ) : null}
                    </>
                  );
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id here
                    <tr key={i} className="border-t border-ink-line align-top">
                      <th scope="row" className="py-2 pr-3 font-normal break-words">
                        {r.test_name_mn ?? r.raw_name}
                      </th>
                      <td className="py-2 pr-3 break-words">
                        <span className="font-semibold">
                          {[r.raw_value, r.raw_unit].filter(Boolean).join(" ")}
                        </span>
                        {/* on a phone the range sits under the value (its column is hidden) */}
                        <span className="block text-[13px] text-ink-soft sm:hidden">
                          <span className="sr-only">{t("reference")}: </span>
                          {reference}
                        </span>
                      </td>
                      <td className="hidden py-2 pr-3 text-ink-soft sm:table-cell">{reference}</td>
                      <td className="py-2">
                        <Badge tone={f.tone} glyph={f.glyph}>
                          {tf(flag)}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

function Ended({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:py-16">
      <Sheet className="flex flex-col gap-3">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>
        <p className="text-[17px] leading-relaxed text-ink-soft">{text}</p>
      </Sheet>
    </main>
  );
}
