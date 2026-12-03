import en from "@labtrack/shared/messages/en.json";
import mn from "@labtrack/shared/messages/mn.json";
import type { Metadata } from "next";
import Link from "next/link";
import { quietLink, Sheet, SiteBar } from "@/components/site";
import { type LegalLocale, type LegalPage, legalLocale } from "@/legal/content";
import { href, NAV, PATHS } from "@/legal/legal-view";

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
    <section className="flex flex-col gap-3 border-t border-ink-line pt-6 text-[17px] leading-relaxed">
      <h2 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const locale = legalLocale((await searchParams).lang);
  const t = TEXT[locale];
  const other: LegalLocale = locale === "mn" ? "en" : "mn";
  return (
    <div lang={locale} className="flex min-h-full flex-col bg-sky text-ink">
      <SiteBar href={null}>
        <Link
          href={other === "en" ? "/?lang=en" : "/"}
          hrefLang={other}
          lang={other}
          className={quietLink}
        >
          {t.switchTo}
        </Link>
      </SiteBar>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 break-words px-4 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-col gap-4">
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[44px]">
            {t.title}
          </h1>
          <p className="max-w-2xl text-[19px] leading-relaxed text-ink-soft">{t.lead}</p>
        </div>
        <Sheet className="flex flex-col gap-6">
          <section className="flex flex-col gap-3 text-[17px] leading-relaxed">
            <h2 className="text-[22px] font-semibold tracking-tight">{t.whatTitle}</h2>
            {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of an unstyled list */}
            <ul role="list" className="flex flex-col gap-2">
              {t.what.map((item) => (
                <li key={item} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-graft"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
          <Section title={t.limitsTitle}>
            <p
              role="note"
              className="border-l-4 border-specimen bg-specimen-wash px-4 py-3 text-ink"
            >
              <span aria-hidden="true" className="text-specimen">
                ⓘ{" "}
              </span>
              {t.limits}
            </p>
          </Section>
          <Section title={t.accessTitle}>
            <p>{t.access}</p>
          </Section>
          <Section title={t.doctorTitle}>
            <p>{t.doctor}</p>
          </Section>
        </Sheet>
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 pb-10 sm:px-8">
        <nav aria-label={t.nav} className="flex flex-wrap gap-x-6 gap-y-1">
          {(Object.keys(PATHS) as LegalPage[]).map((p) => (
            <Link key={p} href={href(p, locale)} className={quietLink}>
              {NAV[locale][p]}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
