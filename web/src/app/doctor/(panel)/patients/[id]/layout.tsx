import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Chip } from "@/components/doctor";
import { formatDate, formatPartial } from "@/lib/dates";
import { doctorApi } from "@/lib/server/doctor";

import { ChartTabs } from "./chart-tabs";

/**
 * Every page of one patient's chart (W2-W3) under the same ink identity band: name and birth
 * date always in view on a screen (H42), the transplants, the steroid card, the latest result
 * and how long the doctor may look - and the chart's tabs along its foot.
 */
export default async function PatientChartLayout({
  params,
  children,
}: LayoutProps<"/doctor/patients/[id]">) {
  const { id } = await params;
  const t = await getTranslations("web.doctor");
  const tl = await getTranslations();
  const label = (key: string, fallback: string) => (tl.has(key) ? tl(key) : fallback);
  const api = await doctorApi();
  const path = { params: { path: { patient_id: id } } };
  const { data: patient } = await api.GET("/api/v1/patients/{patient_id}", path);
  if (patient?.access_level !== "doctor") notFound();
  const [transplants, steroid, dashboard] = await Promise.all([
    api.GET("/api/v1/patients/{patient_id}/transplants", path),
    api.GET("/api/v1/patients/{patient_id}/steroid-card", path),
    api.GET("/api/v1/patients/{patient_id}/dashboard", path),
  ]);
  const lastResult = (dashboard.data?.cards ?? [])
    .flatMap((c) => (c.latest ? [c.latest.collected_at] : []))
    .sort()
    .at(-1);

  return (
    <>
      <header className="bg-ink text-white [@media(min-width:1024px)_and_(min-height:820px)]:sticky [@media(min-width:1024px)_and_(min-height:820px)]:top-0 [@media(min-width:1024px)_and_(min-height:820px)]:z-10 print:static print:bg-white print:text-ink">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-4 sm:px-8 md:flex-row md:items-end md:gap-8">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Link
              href="/doctor"
              className="inline-flex min-h-11 w-fit items-center text-[15px] text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white print:hidden"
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
          <div className="flex flex-col gap-3 md:items-end">
            <a
              href={`/doctor/patients/${id}/summary.pdf`}
              download
              className="inline-flex min-h-11 w-fit items-center gap-2 rounded-md bg-white px-4 text-[15px] font-medium text-ink hover:bg-graft-wash focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white print:hidden"
            >
              <span aria-hidden="true">⤓</span>
              {t("pdf")}
            </a>
            <dl className="flex flex-col gap-1 text-[15px] text-white/80 md:text-right">
              <div>
                <dt className="sr-only">{t("lastResultLabel")}</dt>
                <dd>
                  {lastResult
                    ? t("lastResult", { date: formatDate(lastResult) })
                    : t("noResultYet")}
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
        </div>
        <div className="mx-auto max-w-6xl px-4 sm:px-8 print:hidden">
          <ChartTabs patientId={id} />
        </div>
      </header>
      {children}
    </>
  );
}
