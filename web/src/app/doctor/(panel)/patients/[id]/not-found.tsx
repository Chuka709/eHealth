import Link from "next/link";
import { getTranslations } from "next-intl/server";

/** A profile this doctor cannot see (never invited, ended, or no such id): one calm answer. */
export default async function PatientNotFound() {
  const t = await getTranslations("web.doctor");
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-8">
      <section className="flex max-w-2xl flex-col gap-4 border-l-4 border-ink bg-white px-6 py-8">
        <h1 className="text-[28px] font-semibold tracking-tight text-ink">{t("notFoundTitle")}</h1>
        <p className="text-[17px] leading-relaxed text-ink-soft">{t("notFoundBody")}</p>
        <Link
          href="/doctor"
          className="inline-flex min-h-11 w-fit items-center text-[15px] font-medium text-graft underline underline-offset-4"
        >
          {t("backToList")}
        </Link>
      </section>
    </div>
  );
}
