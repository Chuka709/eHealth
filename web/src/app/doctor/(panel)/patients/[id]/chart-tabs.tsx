"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { cn } from "@/components/ui";

const TABS = [
  { slug: "", key: "tabOverview" },
  { slug: "/trends", key: "tabTrends" },
  { slug: "/timeline", key: "tabTimeline" },
  { slug: "/results", key: "tabResults" },
  { slug: "/clinical", key: "tabClinical" },
] as const;

/** The chart's sections along the foot of the identity band; the current one underlined. */
export function ChartTabs({ patientId }: { patientId: string }) {
  const t = useTranslations("web.doctor");
  const pathname = usePathname();
  const base = `/doctor/patients/${patientId}`;
  return (
    <nav aria-label={t("tabsLabel")} className="-mb-px mt-3 overflow-x-auto">
      <ul className="flex gap-1">
        {TABS.map((tab) => {
          const href = `${base}${tab.slug}`;
          const current =
            tab.slug === ""
              ? pathname === base
              : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={tab.key}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap border-b-[3px] px-3 text-[15px] font-medium focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white",
                  current
                    ? "border-graft-wash text-white"
                    : "border-transparent text-white/70 hover:text-white",
                )}
              >
                {t(tab.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
