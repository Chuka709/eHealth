import mn from "@labtrack/shared/messages/mn.json";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "LabTrack MN — Эмч",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Everything under /doctor depends on the request (session cookies, CSP nonce): rendered per
// request inside this boundary, as /admin.
export default function DoctorLayout({ children }: LayoutProps<"/doctor">) {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6">
          {mn.app.common.loading}
        </p>
      }
    >
      <NextIntlClientProvider>
        <div
          className={`flex min-h-dvh flex-1 flex-col bg-sky font-chart text-ink [font-feature-settings:'tnum']`}
        >
          {children}
        </div>
      </NextIntlClientProvider>
    </Suspense>
  );
}
