import { getTranslations } from "next-intl/server";

import { Mark } from "@/components/doctor";
import { Alert } from "@/components/ui";

import { SignInForm } from "./sign-in-form";

/**
 * The doctor's sign-in (W1) in the chart's look: the mark and the area on the sky ground, one
 * white sheet with the form, the shared-computer reminder beneath it.
 */
export default async function DoctorSignInPage({ searchParams }: PageProps<"/doctor/login">) {
  const t = await getTranslations("web.doctor");
  const ended = (await searchParams).ended === "1";
  return (
    <main className="flex flex-1 flex-col items-center px-4 py-12 sm:py-20">
      <div className="flex w-full max-w-md flex-col gap-8 has-[[data-wide]]:max-w-2xl">
        <div className="flex items-center gap-3">
          <Mark className="h-10 w-10" />
          <span className="flex flex-col leading-tight">
            <span className="text-[17px] font-semibold tracking-tight text-ink">{t("brand")}</span>
            <span className="text-[15px] text-ink-soft">{t("area")}</span>
          </span>
        </div>
        <section className="flex flex-col gap-5 rounded-lg border border-ink-line bg-white px-6 py-8 sm:px-8">
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
            {t("loginTitle")}
          </h1>
          {ended ? <Alert tone="warn">{t("ended")}</Alert> : null}
          <SignInForm />
        </section>
        <p className="text-[15px] leading-relaxed text-ink-soft">{t("sharedComputer")}</p>
      </div>
    </main>
  );
}
