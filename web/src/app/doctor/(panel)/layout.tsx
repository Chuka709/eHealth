import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Mark } from "@/components/doctor";
import { doctorApi } from "@/lib/server/doctor";

import { signOut } from "../actions";

/**
 * The doctor's signed-in shell (docs/DESIGN_DOCTOR_WEB.md): a white bar with the mark and the
 * area on the left, the doctor and "Sign out" on the right, over the sky ground. Patient pages
 * add their own ink identity band below it. Printing drops the bar.
 */
export default async function DoctorPanelLayout({ children }: LayoutProps<"/doctor">) {
  const t = await getTranslations("web.doctor");
  const api = await doctorApi();
  const [{ data: me }, { data: consents }] = await Promise.all([
    api.GET("/api/v1/me"),
    api.GET("/api/v1/me/consents"),
  ]);
  if (!me) redirect("/doctor/login?ended=1");
  // a changed text (e.g. the privacy policy) closes the API until it is accepted - on the phone,
  // where the texts are read; never shown as "no patients" (Q15 re-consent)
  const toAccept = (consents ?? []).some((c) => c.required && !c.granted);
  const name = me.display_name || me.username;
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-30 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-ink focus:ring-2 focus:ring-graft"
      >
        {t("skip")}
      </a>
      <header className="border-b border-ink-line bg-white print:hidden">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-8">
          <Link
            href="/doctor"
            className="flex min-h-11 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
          >
            <Mark />
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-semibold tracking-tight text-ink">
                {t("brand")}
              </span>
              <span className="text-[13px] text-ink-soft">{t("area")}</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-4">
            <span className="hidden text-[15px] text-ink-soft sm:inline">{name}</span>
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-md px-3 text-[15px] font-medium text-ink underline decoration-ink-line underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
              >
                {t("signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex w-full flex-1 flex-col focus:outline-none">
        {toAccept ? (
          <div className="mx-auto flex w-full max-w-6xl flex-col px-4 py-8 sm:px-8 sm:py-12">
            <section className="flex max-w-2xl flex-col gap-4 border-l-4 border-specimen bg-white px-6 py-8">
              <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-ink">
                {t("consentTitle")}
              </h1>
              <p className="text-[17px] leading-relaxed text-ink-soft">{t("consentBody")}</p>
              <a
                href="/doctor"
                className="inline-flex min-h-11 items-center self-start rounded-md bg-ink px-5 text-[15px] font-medium text-white hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
              >
                {t("consentReload")}
              </a>
            </section>
          </div>
        ) : (
          children
        )}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 pt-2 pb-10 text-[13px] text-ink-soft sm:px-8 print:hidden">
        {t("idle")} {t("sharedComputer")}
      </footer>
    </>
  );
}
