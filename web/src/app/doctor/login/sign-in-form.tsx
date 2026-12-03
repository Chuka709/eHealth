"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";

import { Alert, Button, Field, Input } from "@/components/ui";

import { pollSignIn, startSignIn } from "../actions";

/**
 * Step 1: username and password. Step 2: a QR code the doctor scans with their own phone app;
 * the page asks every 2 s whether the phone approved. The secret that finishes the sign-in
 * never reaches the browser's JS (an httpOnly cookie).
 */
export function SignInForm() {
  const t = useTranslations();
  const [state, action, pending] = useActionState(startSignIn, null);
  const [phase, setPhase] = useState<"form" | "waiting" | "ended">("form");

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

  if (phase !== "form" && state?.ok) {
    const until = new Date(state.data.expiresAt).toLocaleTimeString("mn-MN", {
      hour: "2-digit",
      minute: "2-digit",
      // 24-hour, as everywhere in the app: Chromium's mn-MN data gives "08:41 AM" (real check)
      hourCycle: "h23",
      timeZone: "Asia/Ulaanbaatar",
    });
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("web.doctor.scanTitle")}</h2>
        <p>{t("web.doctor.scanSteps")}</p>
        {phase === "waiting" ? (
          <>
            {/* biome-ignore lint/performance/noImgElement: a data-URI SVG made on the server */}
            <img
              src={state.data.qr}
              alt={t("web.doctor.qrAlt")}
              width={240}
              height={240}
              className="self-center rounded-lg border border-slate-300 bg-white"
            />
            <p role="status">{t("web.doctor.waiting")}</p>
            <p className="text-sm text-slate-700">{t("web.doctor.until", { time: until })}</p>
          </>
        ) : (
          <>
            <Alert tone="warn">{t("web.doctor.codeEnded")}</Alert>
            <Button
              type="button"
              onClick={() => window.location.reload()}
              className="bg-ink text-[15px] hover:bg-ink-soft focus-visible:outline-graft"
            >
              {t("web.doctor.restart")}
            </Button>
          </>
        )}
      </section>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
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
      {state && !state.ok ? <Alert tone="danger">{t(`error.${state.code}`)}</Alert> : null}
      <Button
        type="submit"
        disabled={pending}
        className="bg-ink text-[15px] hover:bg-ink-soft focus-visible:outline-graft"
      >
        {pending ? t("admin.common.saving") : t("web.doctor.continue")}
      </Button>
    </form>
  );
}
