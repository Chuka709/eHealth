import { type NextRequest, NextResponse } from "next/server";

const ADMIN_COOKIE = "__Host-labtrack_admin";
// the doctor's web session (lib/server/doctor.ts; W1)
const DOCTOR_ACCESS = "__Host-labtrack_doc_at";
const DOCTOR_REFRESH = "__Host-labtrack_doc_rt";
const DOCTOR_POLL = "__Host-labtrack_doc_poll";
const ACCESS_KEEP_SECONDS = 60;
const REFRESH_KEEP_SECONDS = 8 * 3600;
const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:8000";
const CLIENT_IP_HEADER = "x-labtrack-client-ip";
const cookieBase = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;

type Tokens = { access_token: string; refresh_token: string; expires_in: number };

/**
 * A doctor page with no live access token: the refresh token is rotated first, so the
 * session's 15-minute idle window (0050) runs from this request. Ended or idle: sign in again.
 */
/**
 * One rotation per refresh token: the page, its data requests and a prefetch arriving together
 * share it (each sending the same old token would look like reuse and end the session -
 * security review W1 M1). Kept 15 s, so a late sibling gets the same new tokens.
 */
const rotations = new Map<string, Promise<Tokens | "ended" | "unavailable">>();

async function refreshDoctor(
  request: NextRequest,
): Promise<Tokens | "ended" | "unavailable" | null> {
  const refresh = request.cookies.get(DOCTOR_REFRESH)?.value;
  if (!refresh) return "ended";
  if (request.cookies.has(DOCTOR_ACCESS)) return null;
  const ip = request.headers.get(CLIENT_IP_HEADER)?.trim();
  // shared only with the same browser (address and user agent): someone presenting a copied
  // token from elsewhere is sent to the API, whose reuse detection ends the session
  const key = `${refresh}|${ip ?? ""}|${request.headers.get("user-agent") ?? ""}`;
  let rotation = rotations.get(key);
  if (!rotation) {
    rotation = rotate(refresh, ip);
    rotations.set(key, rotation);
    setTimeout(() => rotations.delete(key), 15_000);
  }
  return rotation;
}

async function rotate(
  refresh: string,
  ip: string | undefined,
): Promise<Tokens | "ended" | "unavailable"> {
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(ip && /^[0-9a-fA-F:.]+$/.test(ip) ? { "x-forwarded-for": ip } : {}),
      },
      body: JSON.stringify({ refresh_token: refresh }),
      cache: "no-store",
    });
    if (response.ok) return (await response.json()) as Tokens;
    // the API said no (idle, expired, revoked): signed out; it could not answer: not yet
    return response.status === 401 ? "ended" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/**
 * /admin, /doctor (a doctor's web session, W1: refreshed here), /s (a share link's viewer, 7.3; no session check there - the API decides) and the
 * legal pages (8.1):
 * a strict, per-request nonce CSP (no inline script without the nonce, nothing from
 * other origins) and a redirect to sign-in without a session cookie. Whether the session is
 * still valid is decided by the API on every call; this only avoids rendering an empty shell.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const admin = pathname.startsWith("/admin");
  if (admin && pathname !== "/admin/login" && !request.cookies.has(ADMIN_COOKIE)) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  const doctor =
    (pathname === "/doctor" || pathname.startsWith("/doctor/")) && pathname !== "/doctor/login";
  const refreshed = doctor ? await refreshDoctor(request) : null;
  if (refreshed === "unavailable") {
    return new NextResponse(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const tokens = refreshed;
  if (tokens === "ended") {
    const ended = NextResponse.redirect(new URL("/doctor/login?ended=1", request.url));
    for (const name of [DOCTOR_ACCESS, DOCTOR_REFRESH, DOCTOR_POLL]) {
      ended.cookies.set(name, "", { ...cookieBase, maxAge: 0 });
    }
    return ended;
  }
  if (tokens) {
    // this request's page and actions already use the new access token
    request.cookies.set(DOCTOR_ACCESS, tokens.access_token);
    request.cookies.set(DOCTOR_REFRESH, tokens.refresh_token);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  if (tokens) requestHeaders.set("cookie", request.cookies.toString());
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Cache-Control", "no-store");
  if (tokens) {
    response.cookies.set(DOCTOR_ACCESS, tokens.access_token, {
      ...cookieBase,
      maxAge: Math.min(ACCESS_KEEP_SECONDS, tokens.expires_in),
    });
    response.cookies.set(DOCTOR_REFRESH, tokens.refresh_token, {
      ...cookieBase,
      maxAge: REFRESH_KEEP_SECONDS,
    });
  }
  return response;
}

export const config = {
  // no prefetch exemption: every /admin and /s response carries the CSP (and /admin the
  // session check)
  matcher: [
    "/admin/:path*",
    "/doctor",
    "/doctor/:path*",
    "/s",
    "/s/:path*",
    "/privacy",
    "/terms",
    "/account-deletion",
  ],
};
