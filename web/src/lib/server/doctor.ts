import "server-only";

import { type ApiClient, createApiClient } from "@labtrack/shared";
import { cookies, headers } from "next/headers";

import { CLIENT_IP_HEADER, forwardedClientIp } from "@/lib/forwarded";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:8000";

/**
 * A doctor's web session (W1, docs/DOCTOR_WEB_PLAN.md) lives only in httpOnly cookies (BFF):
 * the browser's JS never holds a token. `__Host-`, Secure, SameSite=Strict, path `/`.
 * - access: the API's access token, kept 60 s - after that the proxy refreshes on the next
 *   request, so the session's 15-minute idle window (0050) runs from the last use;
 * - refresh: the rotating refresh token, at most the session's 8 hours;
 * - poll: while the phone approves a sign-in, the secret that finishes it (2 minutes).
 */
export const DOCTOR_ACCESS = "__Host-labtrack_doc_at";
export const DOCTOR_REFRESH = "__Host-labtrack_doc_rt";
export const DOCTOR_POLL = "__Host-labtrack_doc_poll";
export const ACCESS_KEEP_SECONDS = 60;
export const REFRESH_KEEP_SECONDS = 8 * 3600;

const base = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;

export type Tokens = { access_token: string; refresh_token: string; expires_in: number };

/** Only in a server action or route handler (a page render cannot change cookies). */
export async function keepTokens(tokens: Tokens): Promise<void> {
  const jar = await cookies();
  jar.set(DOCTOR_ACCESS, tokens.access_token, {
    ...base,
    maxAge: Math.min(ACCESS_KEEP_SECONDS, tokens.expires_in),
  });
  jar.set(DOCTOR_REFRESH, tokens.refresh_token, { ...base, maxAge: REFRESH_KEEP_SECONDS });
}

export async function keepPoll(poll: string): Promise<void> {
  (await cookies()).set(DOCTOR_POLL, poll, { ...base, maxAge: 130 });
}

export async function pollSecret(): Promise<string | null> {
  return (await cookies()).get(DOCTOR_POLL)?.value ?? null;
}

export async function refreshSecret(): Promise<string | null> {
  return (await cookies()).get(DOCTOR_REFRESH)?.value ?? null;
}

/** Ends this browser's doctor session cookies (a __Host- cookie is only replaced in kind). */
export async function forgetDoctor(): Promise<void> {
  const jar = await cookies();
  for (const name of [DOCTOR_ACCESS, DOCTOR_REFRESH, DOCTOR_POLL]) {
    jar.set(name, "", { ...base, maxAge: 0 });
  }
}

/** A typed API client for this request: the doctor's access token and their own address. */
export async function doctorApi(): Promise<ApiClient> {
  const token = (await cookies()).get(DOCTOR_ACCESS)?.value ?? null;
  const ip = forwardedClientIp((await headers()).get(CLIENT_IP_HEADER));
  return createApiClient(API_INTERNAL_URL, (input, init) => {
    const request = new Request(input, init);
    if (token) request.headers.set("Authorization", `Bearer ${token}`);
    if (ip) request.headers.set("X-Forwarded-For", ip);
    return fetch(request, { cache: "no-store" });
  });
}

/** "Chrome, Windows" for the phone to show; nothing else of the user agent is sent. */
export function browserLabel(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : null;
  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Mac OS X/.test(userAgent) && !/Mobile/.test(userAgent)
      ? "macOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /iPhone|iPad/.test(userAgent)
          ? "iOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;
  const label = [browser, os].filter(Boolean).join(", ");
  return label || null;
}
