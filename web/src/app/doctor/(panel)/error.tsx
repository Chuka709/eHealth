"use client";

import { useTranslations } from "next-intl";

/** A page that could not be built (the API unreachable): what happened and one way forward. */
export default function DoctorError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("web.doctor");
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-8">
      <section
        role="alert"
        className="flex max-w-2xl flex-col gap-4 border-l-4 border-specimen bg-white px-6 py-8"
      >
        <h1 className="text-[28px] font-semibold tracking-tight text-ink">{t("errorTitle")}</h1>
        <p className="text-[17px] leading-relaxed text-ink-soft">{t("errorBody")}</p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 w-fit items-center rounded-md bg-ink px-5 text-[15px] font-medium text-white hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
        >
          {t("retry")}
        </button>
      </section>
    </div>
  );
}
