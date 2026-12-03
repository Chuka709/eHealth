/**
 * shadcn/ui-style primitives (copied pattern: cva + tailwind-merge). Touch targets are at least
 * 44 px; focus is always visible; colour never carries meaning alone (Badge takes a glyph).
 */
import { cva, type VariantProps } from "class-variance-authority";
import { type ClassValue, clsx } from "clsx";
import type { ComponentProps, ReactNode } from "react";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft";

const buttonVariants = cva(
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-[15px] font-medium disabled:opacity-60 ${focus}`,
  {
    variants: {
      variant: {
        primary: "bg-ink text-white hover:bg-ink-soft",
        secondary: "border border-ink-field bg-white text-ink hover:bg-sky",
        danger: "bg-allergy text-white hover:bg-allergy/90",
        link: "min-h-0 px-0 text-graft underline underline-offset-4 hover:text-ink",
      },
    },
    defaultVariants: { variant: "primary" },
  },
);

export function Button({
  className,
  variant,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant }), className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        `min-h-11 w-full rounded-md border border-ink-field bg-white px-3 text-base text-ink ${focus}`,
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        `min-h-11 w-full rounded-md border border-ink-field bg-white px-3 text-base text-ink ${focus}`,
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  // biome-ignore lint/a11y/noLabelWithoutControl: callers pass htmlFor or wrap the control
  return <label className={cn("text-[15px] font-medium text-ink", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function Card({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("rounded-lg border border-ink-line bg-white px-5 py-6 sm:px-6", className)}
    >
      {title ? (
        <h2 className="mb-4 text-[22px] font-semibold tracking-tight text-ink">{title}</h2>
      ) : null}
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

const tones = {
  ok: "bg-graft-wash text-graft",
  info: "bg-ink-wash text-ink",
  warn: "bg-specimen-wash text-specimen",
  danger: "bg-allergy-wash text-allergy",
  neutral: "bg-sky text-ink ring-1 ring-ink-line ring-inset",
} as const;
export type Tone = keyof typeof tones;

export function Badge({
  tone,
  glyph,
  children,
}: {
  tone: Tone;
  glyph: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded px-2 py-0.5 text-[14px]", tones[tone])}
    >
      <span aria-hidden="true">{glyph}</span>
      {children}
    </span>
  );
}

export function Alert({ tone, children }: { tone: Tone; children: ReactNode }) {
  const glyph = tone === "ok" ? "✓" : tone === "danger" ? "⚠" : tone === "warn" ? "⚠" : "ℹ";
  return (
    <p
      role={tone === "danger" || tone === "warn" ? "alert" : "status"}
      className={cn("flex gap-2 rounded-md p-3", tones[tone])}
    >
      <span aria-hidden="true">{glyph}</span>
      <span>{children}</span>
    </p>
  );
}
