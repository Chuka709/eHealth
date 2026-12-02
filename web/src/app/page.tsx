import en from "@labtrack/shared/messages/en.json";
import mn from "@labtrack/shared/messages/mn.json";
import type { Metadata } from "next";
import Link from "next/link";

import { type LegalLocale, type LegalPage, legalLocale } from "@/legal/content";
import { href, link, NAV, PATHS } from "@/legal/legal-view";

/**
 * What someone opening the domain sees: what the app is, its limits (rule 10b), that accounts
 * are made by staff only, where a doctor's link goes, and the legal pages. It shows no server
 * state (that was the Phase 0 placeholder; /healthz is for monitoring) and reads no data.
 */
const TEXT: Record<LegalLocale, typeof mn.web.home> = { mn: mn.web.home, en: en.web.home };

export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  const locale = legalLocale((await searchParams).lang);
  return {
    title: TEXT[locale].title,
    description: TEXT[locale].lead,
    robots: { index: true, follow: true },
    alternates: {
      canonical: locale === "en" ? "/?lang=en" : "/",
      languages: { mn: "/", en: "/?lang=en" },
    },
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 leading-relaxed">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const locale = legalLocale((await searchParams).lang);
  const t = TEXT[locale];
  const other: LegalLocale = locale === "mn" ? "en" : "mn";
  return (
    <div lang={locale} className="flex min-h-full flex-col bg-white text-slate-900">
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-end gap-3 px-4 pt-4 sm:px-8">
        <Link
          href={other === "en" ? "/?lang=en" : "/"}
          hrefLang={other}
          lang={other}
          className={link}
        >
          {t.switchTo}
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 break-words px-4 py-4 sm:px-8">
        <h1 className="text-3xl font-bold">{t.title}</h1>
        <p className="text-lg leading-relaxed">{t.lead}</p>
        <Section title={t.whatTitle}>
          <ul className="list-disc space-y-1 pl-6">
            {t.what.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Section>
        <Section title={t.limitsTitle}>
          <p
            role="note"
            className="rounded-md border border-amber-700 bg-amber-50 p-3 text-amber-950"
          >
            <span aria-hidden="true">ⓘ </span>
            {t.limits}
          </p>
        </Section>
        <Section title={t.accessTitle}>
          <p>{t.access}</p>
        </Section>
        <Section title={t.doctorTitle}>
          <p>{t.doctor}</p>
        </Section>
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 pb-6 sm:px-8">
        <nav
          aria-label={t.nav}
          className="flex flex-wrap gap-x-6 gap-y-1 border-t border-slate-300 pt-2"
        >
          {(Object.keys(PATHS) as LegalPage[]).map((p) => (
            <Link key={p} href={href(p, locale)} className={link}>
              {NAV[locale][p]}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
