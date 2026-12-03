"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";

import { Alert, Button, Field, Input } from "@/components/ui";

import { pollSignIn, startSignIn } from "../actions";

const primary = "bg-ink text-[15px] hover:bg-ink-soft focus-visible:outline-graft";

/** "4:07" - minutes and seconds left, never below zero. */
function left(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The two steps of a doctor's sign-in; the current one is said to screen readers too. */
function Steps({ at }: { at: 1 | 2 }) {
  const t = useTranslations("web.doctor");
  const steps = [t("stepPassword"), t("stepPhone")];
  return (
    <ol aria-label={t("steps")} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px]">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < at;
        const now = n === at;
        return (
          <li
            key={label}
            aria-current={now ? "step" : undefined}
            className="flex items-center gap-3"
          >
            {i > 0 ? <span aria-hidden="true" className="h-px w-6 bg-ink-line sm:w-10" /> : null}
            <span
              className={`flex items-center gap-2 ${now ? "font-semibold text-ink" : "text-ink-soft"}`}
            >
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-semibold ${
                  done
                    ? "bg-graft text-white"
                    : now
                      ? "bg-ink text-white"
                      : "border border-ink-line text-ink-soft"
                }`}
              >
                {done ? "✓" : n}
              </span>
              <span aria-hidden="true">{label}</span>
              <span className="sr-only">
                {done ? t("stepDone", { n, label }) : t("stepLabel", { n, label })}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Step 1: username and password. Step 2: a QR code the doctor scans with their own phone app;
 * the page asks every 2 s whether the phone approved. The secret that finishes the sign-in
 * never reaches the browser's JS (an httpOnly cookie).
 */
export function SignInForm() {
  const t = useTranslations();
  const [state, action, pending] = useActionState(startSignIn, null);
  const [phase, setPhase] = useState<"form" | "waiting" | "ended">("form");
  const [now, setNow] = useState(() => Date.now());
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state?.ok) setPhase("waiting");
  }, [state]);

  useEffect(() => {
    if (phase !== "waiting") return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      const result = await pollSignIn().catch(() => "ended" as const);
      if (stopped || result === "pending") return;
      stopped = true;
      window.clearInterval(timer);
      if (result === "ok") window.location.assign("/doctor");
      else setPhase("ended");
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [phase]);

  // the time left, by the second; the poll above still decides when the code has ended
  // the form is gone: keyboard and screen-reader users land on the new step (ui review M1-M2)
  useEffect(() => {
    if (phase !== "form") heading.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (phase !== "waiting") return;
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [phase]);

  if (phase !== "form" && state?.ok) {
    const expires = new Date(state.data.expiresAt);
    const until = expires.toLocaleTimeString("mn-MN", {
      hour: "2-digit",
      minute: "2-digit",
      // 24-hour, as everywhere in the app: Chromium's mn-MN data gives "08:41 AM" (real check)
      hourCycle: "h23",
      timeZone: "Asia/Ulaanbaatar",
    });
    const waiting = phase === "waiting";
    return (
      <section data-wide className="flex flex-col gap-6">
        <Steps at={2} />
        <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-8">
          <div
            className={`relative mx-auto rounded-xl border border-ink-line bg-white p-3 ${
              waiting ? "" : "opacity-30"
            }`}
          >
            {/* biome-ignore lint/performance/noImgElement: a data-URI SVG made on the server */}
            <img
              src={state.data.qr}
              alt={waiting ? t("web.doctor.qrAlt") : ""}
              width={232}
              height={232}
              className="block h-[232px] w-[232px]"
            />
          </div>
          <div className="flex flex-col gap-4">
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-[19px] font-semibold tracking-tight text-ink outline-none"
            >
              {t("web.doctor.scanTitle")}
            </h2>
            {waiting ? (
              <ol className="flex flex-col gap-3 text-[15px] leading-snug text-ink">
                {(["scan1", "scan2", "scan3"] as const).map((key, i) => (
                  <li key={key} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-graft-wash text-[13px] font-semibold text-graft"
                    >
                      {i + 1}
                    </span>
                    <span>{t(`web.doctor.${key}`)}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        </div>
        {waiting ? (
          <div className="flex flex-col gap-1 rounded-md bg-sky px-4 py-3">
            <div className="flex items-center justify-between gap-4">
              <p role="status" className="flex items-center gap-3 text-[15px] text-ink">
                <span aria-hidden="true" className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-graft opacity-60 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-graft" />
                </span>
                {t("web.doctor.waiting")}
              </p>
              <span
                aria-hidden="true"
                className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-ink"
              >
                {t("web.doctor.remaining", { time: left(expires.getTime() - now) })}
              </span>
            </div>
            <p className="pl-[22px] text-[14px] text-ink-soft">
              {t("web.doctor.until", { time: until })}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Alert tone="warn">{t("web.doctor.codeEnded")}</Alert>
            <Button type="button" onClick={() => window.location.reload()} className={primary}>
              {t("web.doctor.restart")}
            </Button>
          </div>
        )}
        {waiting ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center gap-2 self-start rounded text-[15px] font-medium text-graft underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
          >
            <span aria-hidden="true">←</span>
            {t("web.doctor.back")}
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <Steps at={1} />
      <div className="flex flex-col gap-4">
        <Field label={t("web.doctor.username")} htmlFor="username">
          <Input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            required
          />
        </Field>
        <Field label={t("web.doctor.password")} htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
      </div>
      {state && !state.ok ? <Alert tone="danger">{t(`error.${state.code}`)}</Alert> : null}
      <Button type="submit" disabled={pending} className={primary}>
        {pending ? t("admin.common.saving") : t("web.doctor.continue")}
      </Button>
    </form>
  );
}
