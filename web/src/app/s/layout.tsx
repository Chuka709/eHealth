import mn from "@labtrack/shared/messages/mn.json";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SiteBar } from "@/components/site";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web.share");
  return {
    title: `LabTrack MN — ${t("title")}`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

// A share link's viewer (7.3): per request (the viewing cookie, the CSP nonce), never indexed.
export default async function ShareLayout({ children }: LayoutProps<"/s">) {
  const t = await getTranslations("web.share");
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6">
          {mn.app.common.loading}
        </p>
      }
    >
      <NextIntlClientProvider>
        <div className="flex min-h-full flex-col bg-sky text-ink [color-scheme:light]">
          {/* no link away: the viewer stays on what was shared */}
          <SiteBar area={t("title")} href={null} width="max-w-4xl" />
          {children}
        </div>
      </NextIntlClientProvider>
    </Suspense>
  );
}
