import mn from "@labtrack/shared/messages/mn.json";
import type { Metadata } from "next";
import { Golos_Text } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { Suspense } from "react";

// Golos Text: drawn for Cyrillic first, calm and legible at chart sizes (DESIGN_DOCTOR_WEB.md).
const golos = Golos_Text({ variable: "--font-golos", subsets: ["latin", "cyrillic"] });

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
          className={`${golos.variable} flex min-h-dvh flex-1 flex-col bg-sky font-chart text-ink [font-feature-settings:'tnum']`}
        >
          {children}
        </div>
      </NextIntlClientProvider>
    </Suspense>
  );
}
