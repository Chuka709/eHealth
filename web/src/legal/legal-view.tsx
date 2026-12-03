import type { Metadata } from "next";
import Link from "next/link";

import { quietLink, Sheet, SiteBar } from "@/components/site";

import { type Block, LEGAL, type LegalLocale, type LegalPage } from "./content";

export const PATHS: Record<LegalPage, string> = {
  privacy: "/privacy",
  terms: "/terms",
  deletion: "/account-deletion",
};

export const NAV: Record<LegalLocale, Record<LegalPage, string>> = {
  mn: { privacy: "Нууцлалын бодлого", terms: "Үйлчилгээний нөхцөл", deletion: "Аккаунт устгах" },
  en: { privacy: "Privacy policy", terms: "Terms of use", deletion: "Delete account" },
};

const UI = {
  mn: { switchTo: "English", updated: "Шинэчилсэн", nav: "Хуулийн баримтууд" },
  en: { switchTo: "Монгол", updated: "Updated", nav: "Legal documents" },
} as const;

// a 44 px touch target (as components/ui.tsx); the current page reads bold, not underlined
export const link =
  "inline-flex min-h-11 items-center text-graft underline hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft aria-[current=page]:font-bold aria-[current=page]:text-ink aria-[current=page]:no-underline";

export const href = (page: LegalPage, locale: LegalLocale) =>
  locale === "en" ? `${PATHS[page]}?lang=en` : PATHS[page];

/** Store reviewers and users must find these: indexed, unlike the rest of the site. */
export function legalMetadata(page: LegalPage, locale: LegalLocale): Metadata {
  const doc = LEGAL[page][locale];
  return {
    title: `LabTrack MN — ${doc.title}`,
    description: doc.description,
    robots: { index: true, follow: true },
    alternates: {
      canonical: href(page, locale),
      languages: { mn: href(page, "mn"), en: href(page, "en") },
    },
  };
}

function BlockView({ block }: { block: Block }) {
  if (typeof block === "string") return <p>{block}</p>;
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of an unstyled list
    <ul role="list" className="flex flex-col gap-2">
      {block.map((item) => (
        <li key={item} className="flex gap-3">
          <span
            aria-hidden="true"
            className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-graft"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** One legal page: server-rendered text (the only script is Next's, under the nonce CSP). */
export function LegalView({ page, locale }: { page: LegalPage; locale: LegalLocale }) {
  const doc = LEGAL[page][locale];
  const ui = UI[locale];
  const other: LegalLocale = locale === "mn" ? "en" : "mn";
  return (
    <div lang={locale} className="flex min-h-full flex-col bg-sky text-ink [color-scheme:light]">
      <SiteBar href={locale === "en" ? "/?lang=en" : "/"}>
        <Link href={href(page, other)} hrefLang={other} lang={other} className={quietLink}>
          {ui.switchTo}
        </Link>
      </SiteBar>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 break-words px-4 py-8 sm:px-8 sm:py-12">
        <Sheet className="flex flex-col gap-6 text-[17px] leading-relaxed">
          <div className="flex flex-col gap-2">
            <h1 className="text-[32px] font-semibold leading-tight tracking-tight">{doc.title}</h1>
            <p className="text-[15px] text-ink-soft">
              {ui.updated}: {doc.updated}
            </p>
          </div>
          {doc.draft && (
            <p role="note" className="border-l-4 border-specimen bg-specimen-wash px-4 py-3">
              <span aria-hidden="true" className="text-specimen">
                ⚠{" "}
              </span>
              {doc.draft}
            </p>
          )}
          {doc.sections.map((s) => (
            <section key={s.heading} className="flex flex-col gap-3 border-t border-ink-line pt-6">
              <h2 className="text-[22px] font-semibold tracking-tight">{s.heading}</h2>
              {s.blocks.map((b) => (
                <BlockView key={typeof b === "string" ? b : b.join("|")} block={b} />
              ))}
            </section>
          ))}
        </Sheet>
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 pb-10 sm:px-8">
        <nav aria-label={ui.nav} className="flex flex-wrap gap-x-6 gap-y-1">
          {(Object.keys(PATHS) as LegalPage[]).map((p) => (
            <Link
              key={p}
              href={href(p, locale)}
              aria-current={p === page ? "page" : undefined}
              className={quietLink}
            >
              {NAV[locale][p]}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
