"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";

import { type ActionResult, failure } from "@/lib/server/api";
import {
  browserLabel,
  doctorApi,
  forgetDoctor,
  keepPoll,
  keepTokens,
  pollSecret,
  refreshSecret,
} from "@/lib/server/doctor";

// Server Actions: Next checks the Origin of every call; the cookies are SameSite=Strict.

/** What the phone app recognises in a scanned code (never a link another app could claim). */
const QR_PREFIX = "labtrack-web-login:";

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Step 1: the password. The QR comes back as an SVG image; the poll secret stays a cookie. */
export async function startSignIn(
  _: ActionResult<{ qr: string; expiresAt: string }> | null,
  form: FormData,
): Promise<ActionResult<{ qr: string; expiresAt: string }>> {
  await forgetDoctor(); // a new sign-in ends whatever this browser still held
  const api = await doctorApi();
  const { data, error, response } = await api.POST("/api/v1/auth/web/start", {
    body: {
      username: text(form, "username").trim().toLowerCase(),
      password: text(form, "password"),
      browser: browserLabel((await headers()).get("user-agent")),
    },
  });
  if (!data) return failure(error, response.status);
  await keepPoll(data.poll);
  const svg = await QRCode.toString(`${QR_PREFIX}${data.qr}`, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
  });
  return {
    ok: true,
    data: {
      qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
      expiresAt: data.expires_at,
    },
  };
}

export type PollState = "pending" | "ok" | "ended";

/** Step 2, every 2 s: has the phone approved? On approval the session cookies are set. */
export async function pollSignIn(): Promise<PollState> {
  const poll = await pollSecret();
  if (!poll) return "ended";
  const api = await doctorApi();
  const { data } = await api.POST("/api/v1/auth/web/poll", { body: { poll } });
  if (!data) {
    await forgetDoctor();
    return "ended";
  }
  if (data.status === "pending" || !data.tokens) return "pending";
  await forgetDoctor(); // drops the poll secret
  await keepTokens(data.tokens);
  return "ok";
}

export async function signOut(): Promise<void> {
  const refresh = await refreshSecret();
  try {
    if (refresh) {
      const api = await doctorApi();
      await api.POST("/api/v1/auth/logout", { body: { refresh_token: refresh } });
    }
  } finally {
    await forgetDoctor();
  }
  redirect("/doctor/login");
}
