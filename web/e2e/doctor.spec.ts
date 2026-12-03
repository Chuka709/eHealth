import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { type APIRequestContext, expect, type Page, request, test } from "@playwright/test";
import jsQR from "jsqr";

import { shot } from "./shots";

/**
 * A doctor's web sign-in (W1, docs/DOCTOR_WEB_PLAN.md) on the seeded demo accounts
 * (`just seed-demo`): password on the computer, approval from the phone app - played here by
 * the API with the doctor's own phone session. The QR is decoded from the page's image, as a
 * phone would; nothing secret is printed.
 */

const root = path.join(process.cwd(), "..");
const demoFile = path.join(root, ".env.demo");

function demoPassword(): string | null {
  if (!existsSync(demoFile)) return null;
  for (const line of readFileSync(demoFile, "utf8").split(/\r?\n/)) {
    if (line.startsWith("DEMO_PASSWORD=")) return line.slice("DEMO_PASSWORD=".length);
  }
  return null;
}

const password = demoPassword() ?? "";
let api: APIRequestContext;
let phone: Record<string, string>;
let phoneRefresh = "";

test.beforeAll(async ({ baseURL }) => {
  test.skip(!password, "needs the demo accounts (just seed-demo)");
  api = await request.newContext({ baseURL });
  const login = await api.post("/api/v1/auth/login", {
    data: { username: "demo_doctor", password, platform: "android" },
  });
  expect(login.ok()).toBe(true);
  const session = (await login.json()) as { access_token: string; refresh_token: string };
  phone = { Authorization: `Bearer ${session.access_token}` };
  phoneRefresh = session.refresh_token;
  // the doctor's own phone, signed in for days (0051: a phone signed in just now cannot approve)
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      "infra/docker-compose.yml",
      "--env-file",
      ".env",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      "postgres",
      "-d",
      "labtrack",
      "-tAc",
      "update sessions set family_expires_at = family_expires_at - interval '2 days'" +
        " where user_id = (select id from users where username = 'demo_doctor')" +
        " and platform = 'android' and revoked_at is null",
    ],
    { cwd: root, encoding: "utf8" },
  );
});

test.afterAll(async () => {
  if (!api) return;
  await api.post("/api/v1/auth/logout", { data: { refresh_token: phoneRefresh } });
  await api.dispose();
});

/** The doctor's privacy consent, given or withdrawn on their phone, for the current text. */
async function privacyConsent(granted: boolean) {
  const states = (await (await api.get("/api/v1/me/consents", { headers: phone })).json()) as {
    kind: string;
    current_version: string;
  }[];
  const version = states.find((c) => c.kind === "privacy")?.current_version ?? "";
  const res = await api.post("/api/v1/me/consents", {
    headers: phone,
    data: { items: [{ kind: "privacy", granted, version }] },
  });
  expect(res.ok()).toBe(true);
}

async function signInWithPassword(page: Page, username: string, secret: string) {
  await page.goto("/doctor/login");
  await page.getByLabel("Хэрэглэгчийн нэр").fill(username);
  await page.getByLabel("Нууц үг").fill(secret);
  await page.getByRole("button", { name: "Үргэлжлүүлэх" }).click();
}

/** The QR as the phone would scan it: the page's image drawn and decoded (jsQR) in the page. */
async function scanQr(page: Page): Promise<string> {
  const image = page.getByRole("img", { name: /нэвтрэх код/ });
  await expect(image).toBeVisible();
  // pixels from the page (no script of the test's runs there: the CSP stays strict), decoded here
  const pixels = await image.evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 480, 480);
    ctx.drawImage(img, 0, 0, 480, 480);
    return Array.from(ctx.getImageData(0, 0, 480, 480).data);
  });
  const text = jsQR(Uint8ClampedArray.from(pixels), 480, 480)?.data ?? null;
  expect(text).toMatch(/^labtrack-web-login:[A-Za-z0-9_-]{43}$/);
  return (text ?? "").slice("labtrack-web-login:".length);
}

test("password, then the phone's approval, opens the dashboard; sign-out ends it", async ({
  page,
}) => {
  await signInWithPassword(page, "demo_doctor", password);
  const qr = await scanQr(page);
  // 24-hour like the rest of the app, never "08:41 AM" (real check 2026.12.03)
  await expect(page.getByText(/Код \d{2}:\d{2} хүртэл хүчинтэй\./)).toBeVisible();
  const peek = await api.post("/api/v1/auth/web/peek", { headers: phone, data: { qr } });
  expect(peek.ok()).toBe(true);
  expect(((await peek.json()) as { browser: string | null }).browser).toContain("Chrome");
  const ok = await api.post("/api/v1/auth/web/approve", { headers: phone, data: { qr } });
  expect(ok.status()).toBe(204);

  await expect(page).toHaveURL(/\/doctor$/, { timeout: 15_000 });
  // a changed text not yet accepted: told to accept it on the phone, never "no patients" (Q15)
  await privacyConsent(false);
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "Шинэчлэгдсэн нөхцөлийг зөвшөөрнө үү" }),
  ).toBeVisible();
  await privacyConsent(true);
  await page.getByRole("link", { name: "Зөвшөөрсөн, дахин ачаалах" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Өвчтөнүүд" })).toBeVisible();
  await shot(page, "doctor-roster");
  // a minute later the access cookie is gone: the proxy refreshes and the page still opens
  await page.context().clearCookies({ name: "__Host-labtrack_doc_at" });
  await page.goto("/doctor");
  await expect(page.getByRole("heading", { level: 1, name: "Өвчтөнүүд" })).toBeVisible();

  // W2: the invited patient, then their overview - allergies, transplant, key results, meds
  await page
    .getByRole("link", { name: /Батболд/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/doctor\/patients\//);
  await expect(page.getByRole("heading", { level: 1, name: /Батболд/ })).toBeVisible();
  await shot(page, "doctor-overview");
  for (const section of ["Харшил", "Шилжүүлэн суулгалт", "Гол үзүүлэлтүүд", "Одоо уудаг эм"]) {
    await expect(page.getByRole("heading", { level: 2, name: section })).toBeVisible();
  }
  await expect(page.getByText("Пенициллин")).toBeVisible();
  await expect(page.getByText(/үнэлгээ биш/)).toBeVisible();
  // W3: trends draw the chosen test with every value in a table; the timeline and the
  // results open; a report shows its rows as printed
  await page.getByRole("link", { name: "Хандлага" }).click();
  await expect(page.getByRole("img", { name: /хандлагын график/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Утгууд хүснэгтээр" })).toBeVisible();
  await shot(page, "doctor-trends");
  await page.getByRole("link", { name: "Цагийн хэлхээс" }).click();
  await expect(page.getByText(/Шилжүүлэн суулгалт: Бөөр/)).toBeVisible();
  await shot(page, "doctor-timeline");
  await page.getByRole("link", { name: "Шинжилгээний хариу", exact: true }).click();
  await shot(page, "doctor-results");
  await page.locator('a[href*="/results/"]').first().click();
  await expect(page.getByRole("link", { name: "Бүх хариу" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Утга (хэвлэснээр)" })).toBeVisible();
  await shot(page, "doctor-report");
  // W4: the summary PDF downloads; a note, a target and the steroid card - each undone after
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Хураангуй PDF" }).click();
  expect((await download).suggestedFilename()).toBe("labtrack-summary.pdf");
  await page.getByRole("link", { name: "Эмчийн хэсэг" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Эмчийн тэмдэглэл" })).toBeVisible();
  await shot(page, "doctor-clinical");
  const note = `E2E тэмдэглэл ${Date.now()}`;
  await page.getByLabel("Шинэ тэмдэглэл").fill(note);
  await page.getByRole("button", { name: "Тэмдэглэл нэмэх" }).click();
  const item = page.getByRole("listitem").filter({ hasText: note });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Тэмдэглэлийг устгах" }).click();
  await item.getByRole("button", { name: "Тэмдэглэлийг устгах" }).click();
  await expect(page.getByText(note)).toHaveCount(0);

  // a target is read back before it is saved (the save itself: backend test_clinicians)
  await page.getByLabel(/Доод хязгаар/).fill("5");
  await page.getByLabel(/Дээд хязгаар/).fill("8");
  await page.getByRole("button", { name: "Шалгах" }).click();
  await expect(page.getByText("Зорилтоо шалгана уу")).toBeVisible();
  await expect(page.getByText(/доод 5, дээд 8/)).toBeVisible();
  await page.getByRole("button", { name: "Засах" }).click();
  await expect(page.getByText("Зорилтоо шалгана уу")).toHaveCount(0);

  // H39: the NHS 2020 threshold is in view before a doctor marks the card
  await expect(page.getByText(/NHS England/)).toBeVisible();
  await page.getByRole("button", { name: "Яаралтай картад тэмдэглэх" }).click();
  await page.getByRole("button", { name: "Тэмдэглэх", exact: true }).click();
  await expect(page.getByText(/Ганбат \(эмч\) тэмдэглэсэн|Эмч .* тэмдэглэсэн/)).toBeVisible();
  await page.getByRole("button", { name: "Тэмдэглэгээг арилгах" }).click();
  await page.getByRole("button", { name: "Тэмдэглэгээг арилгах" }).last().click();
  await expect(page.getByText("Тэмдэглээгүй.")).toBeVisible();
  await expect(page.getByText(/Такролимусын түвшин/)).toBeVisible();
  // H15: numbers only - the "no threshold, no verdict" line stands with them
  await expect(page.getByText(/Зөвхөн тоо/)).toBeVisible();

  // a profile this doctor was not invited to is not found
  await page.goto("/doctor/patients/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { level: 1, name: "Өвчтөн олдсонгүй" })).toBeVisible();
  await page.goto("/doctor");

  await page.getByRole("button", { name: "Гарах" }).click();
  await expect(page).toHaveURL(/\/doctor\/login$/);
  await page.goto("/doctor");
  await expect(page).toHaveURL(/\/doctor\/login/);
});

test("a password alone does not sign a doctor in", async ({ page }) => {
  await signInWithPassword(page, "demo_doctor", password);
  await scanQr(page);
  await expect(page.getByText("Утаснаас батлахыг хүлээж байна…")).toBeVisible();
  // without the phone nothing opens
  await page.goto("/doctor");
  await expect(page).toHaveURL(/\/doctor\/login/);
});

test("a patient account is told the web is for doctors", async ({ page }) => {
  await signInWithPassword(page, "demo_kidney", password);
  await expect(page.getByText(/зөвхөн эмчийн аккаунтаар/)).toBeVisible();
});

test("a wrong password says only that it is wrong", async ({ page }) => {
  await signInWithPassword(page, "demo_doctor", "definitely not it");
  await expect(page.getByText("Хэрэглэгчийн нэр эсвэл нууц үг буруу байна.")).toBeVisible();
});
