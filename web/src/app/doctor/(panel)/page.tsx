import { getTranslations } from "next-intl/server";

import { Failed } from "@/components/doctor";
import { formatDate, formatPartial } from "@/lib/dates";
import { doctorApi } from "@/lib/server/doctor";

import { type PatientRow, Roster } from "./patient-list";

/** The server's "needs attention" list stops at five (core/dashboard.py MAX_ATTENTION). */
const MAX_ATTENTION = 5;

/**
 * The patients who invited this doctor (W2), as a roster: who (name, birth date), the
 * transplant, how many values to review (the server's list; "5+" at its cap; unknown when it
 * could not be read - never shown as none, H34) and until when the doctor may look.
 */
export default async function DoctorPatients() {
  const t = await getTranslations("web.doctor");
  const tl = await getTranslations();
  const api = await doctorApi();
  const [{ data: patients }, { data: me }] = await Promise.all([
    api.GET("/api/v1/patients"),
    api.GET("/api/v1/me"),
  ]);
  const mine = (patients ?? []).filter((p) => p.access_level === "doctor");

  const rows: PatientRow[] = await Promise.all(
    mine.map(async (p) => {
      const path = { params: { path: { patient_id: p.id } } };
      const [transplants, dashboard, steroid] = await Promise.all([
        api.GET("/api/v1/patients/{patient_id}/transplants", path),
        api.GET("/api/v1/patients/{patient_id}/dashboard", path),
        api.GET("/api/v1/patients/{patient_id}/steroid-card", path),
      ]);
      // the most recent transplant first; a second one is counted, not hidden
      const all = [...(transplants.data ?? [])].sort((a, b) =>
        (b.transplant_date ?? "").localeCompare(a.transplant_date ?? ""),
      );
      const latest = all[0];
      const attention = dashboard.data ? dashboard.data.attention.length : null;
      return {
        id: p.id,
        name: p.full_name,
        born: p.birth_date ? t("born", { date: formatDate(p.birth_date) }) : t("bornUnknown"),
        sex: p.sex === "unknown" ? null : t(`sex.${p.sex}`),
        minor: p.is_minor ? t("minor") : null,
        organ: latest
          ? tl.has(`app.transplant.organ.${latest.organ}`)
            ? tl(`app.transplant.organ.${latest.organ}`)
            : latest.organ
          : null,
        transplantDate: latest?.transplant_date
          ? formatPartial(latest.transplant_date, latest.date_precision)
          : null,
        moreTransplants: Math.max(0, all.length - 1),
        steroid: Boolean(steroid.data),
        attention:
          attention === null
            ? null
            : attention >= MAX_ATTENTION
              ? `${MAX_ATTENTION}+`
              : String(attention),
        access: p.access_expires_at
          ? t("accessUntil", { date: formatDate(p.access_expires_at) })
          : t("accessOpen"),
      };
    }),
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-[32px] font-semibold leading-none tracking-tight text-ink sm:text-[44px]">
          {t("patients")}
        </h1>
        {rows.length > 0 ? (
          <p className="text-[17px] text-ink-soft">{t("patientsCount", { n: rows.length })}</p>
        ) : null}
      </div>
      {!patients ? (
        <Failed>{t("listFailed")}</Failed>
      ) : rows.length === 0 ? (
        <section className="flex max-w-2xl flex-col gap-4 border-l-4 border-graft bg-white px-6 py-8">
          <h2 className="text-[22px] font-semibold tracking-tight text-ink">{t("emptyTitle")}</h2>
          <p className="text-[17px] leading-relaxed text-ink-soft">{t("emptyBody")}</p>
          {me ? (
            <p className="text-[15px] text-ink">{t("yourUsername", { username: me.username })}</p>
          ) : null}
        </section>
      ) : (
        <Roster rows={rows} />
      )}
    </div>
  );
}
