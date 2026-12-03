import Link from "next/link";
import type { ReactNode } from "react";

import { Mark } from "@/components/doctor";
import { cn } from "@/components/ui";

/**
 * The web's shared frame (docs/DESIGN_DOCTOR_WEB.md, now for every page): a white bar with the
 * mark and the area, white sheets with a 1-px ink line on the sky ground. No shadows, one radius.
 */

/** A quiet text link: ink, its underline in the line colour until hovered; 44 px tall. */
export const quietLink =
  "inline-flex min-h-11 items-center text-[15px] text-ink underline decoration-ink-line underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft aria-[current=page]:font-semibold aria-[current=page]:no-underline";

/** The mark with "LabTrack MN" and, under it, the part of the site (admin, shared data...). */
export function Brand({ area, href = "/" }: { area?: string; href?: string | null }) {
  const body = (
    <>
      <Mark />
      <span className="flex flex-col leading-tight">
        <span className="text-[15px] font-semibold tracking-tight text-ink">LabTrack MN</span>
        {area ? <span className="text-[13px] text-ink-soft">{area}</span> : null}
      </span>
    </>
  );
  if (href === null) return <span className="flex min-h-11 items-center gap-3">{body}</span>;
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
    >
      {body}
    </Link>
  );
}

/** The top bar: the brand on the left, whatever the page needs on the right. */
export function SiteBar({
  area,
  href,
  width = "max-w-3xl",
  children,
}: {
  area?: string;
  href?: string | null;
  width?: string;
  children?: ReactNode;
}) {
  return (
    <header className="border-b border-ink-line bg-white print:hidden">
      <div
        className={cn(
          "mx-auto flex min-h-16 w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-8",
          width,
        )}
      >
        <Brand area={area} href={href} />
        {children ? <div className="ml-auto flex items-center gap-4">{children}</div> : null}
      </div>
    </header>
  );
}

/** A white sheet on the sky ground. */
export function Sheet({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-lg border border-ink-line bg-white px-5 py-6 sm:px-8 sm:py-8",
        className,
      )}
    >
      {children}
    </section>
  );
}
