import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { type APIRequestContext, expect, type Page, request, test } from "@playwright/test";

import { shot } from "./shots";

/**
 * The share-link viewer (Phase 7.3) end to end, on the seeded demo account (`just seed-demo`):
 * the owner makes a link through the API, a doctor opens it with the PIN in the browser.
 * Added 2026.12.02 after a stale dev database made every link open as "ended" while the unit
 * and RLS tests stayed green. The token and PIN stay in this process; nothing is printed.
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

type Link = { id: string; token: string; pin: string };
type Scope = "summary" | "labs" | "meds" | "transplant" | "events" | "vitals";
const ALL: Scope[] = ["summary", "transplant", "meds", "labs", "events", "vitals"];
const TITLES: Record<Scope, string> = {
  summary: "Тойм",
  labs: "Шинжилгээний хариу",
  meds: "Эм",
  transplant: "Шилжүүлэн суулгалт",
  events: "Үйл явдал",
  vitals: "Амин үзүүлэлт",
};

let api: APIRequestContext;
let auth: Record<string, string>;
let refreshToken = "";
let patientId: string;
const made: string[] = [];

test.beforeAll(async ({ baseURL }) => {
  const password = demoPassword();
  test.skip(password === null, "needs the demo accounts (just seed-demo)");
  api = await request.newContext({ baseURL });
  const login = await api.post("/api/v1/auth/login", {
    data: { username: "demo_kidney", password, platform: "android" },
  });
  expect(login.ok()).toBe(true);
  const session = (await login.json()) as { access_token: string; refresh_token: string };
  auth = { Authorization: `Bearer ${session.access_token}` };
  refreshToken = session.refresh_token;
  // a text changed since the demo accounts accepted it (e.g. privacy, Q15): accepted as in the app
  const states = (await (await api.get("/api/v1/me/consents", { headers: auth })).json()) as {
    kind: string;
    current_version: string;
    required: boolean;
    granted: boolean;
  }[];
  const items = states
    .filter((c) => c.required && !c.granted)
    .map((c) => ({ kind: c.kind, granted: true, version: c.current_version }));
  if (items.length > 0) {
    expect((await api.post("/api/v1/me/consents", { headers: auth, data: { items } })).ok()).toBe(
      true,
    );
  }
  const patients = (await (await api.get("/api/v1/patients", { headers: auth })).json()) as {
    id: string;
    relation: string;
  }[];
  const own = patients.find((p) => p.relation === "self");
  expect(own).toBeDefined();
  patientId = own?.id ?? "";
});

test.afterAll(async () => {
  if (!api) return;
  // every link this run made ends now (none stays open for its day - security review L4)
  for (const id of made) {
    const r = await api.delete(`/api/v1/patients/${patientId}/share-links/${id}`, {
      headers: auth,
    });
    expect([204, 404]).toContain(r.status());
  }
  // and the demo account's session too (L5)
  await api.post("/api/v1/auth/logout", { data: { refresh_token: refreshToken } });
  await api.dispose();
});

async function makeLink(scopes: Scope[]): Promise<Link> {
  const r = await api.post(`/api/v1/patients/${patientId}/share-links`, {
    headers: auth,
    data: { scopes, days: 1, max_views: 3 },
  });
  expect(r.status()).toBe(201);
  const link = (await r.json()) as Link;
  made.push(link.id);
  return link;
}

async function open(page: Page, link: Link, pin = link.pin) {
  await page.goto(`/s#${link.token}`);
  // the token leaves the address bar (and history) as soon as the page has it; checked on the
  // fragment alone so a failure never prints the token (security review L2)
  await expect
    .poll(() => new URL(page.url()).hash === "", { message: "the token left the address bar" })
    .toBe(true);
  await shot(page, "share-pin");
  await page.getByLabel("PIN код").fill(pin);
  await page.getByRole("button", { name: "Нээх" }).click();
}

test("a doctor opens every shared part with the PIN, then ends the view", async ({ page }) => {
  const link = await makeLink(ALL);

  await open(page, link, link.pin === "000000" ? "111111" : "000000");
  await expect(page.getByText(/Линк эсвэл PIN код буруу/)).toBeVisible();

  await open(page, link);
  await expect(page).toHaveURL(/\/s\/view$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("хуваалцсан мэдээлэл");
  await expect(page.getByText(/үнэлгээ биш/)).toBeVisible();
  for (const scope of ALL) {
    await expect(page.getByRole("heading", { level: 2, name: TITLES[scope] })).toBeVisible();
  }
  await expect(page.getByText(/хуваалцаагүй хэсэг/)).toHaveCount(0);
  await shot(page, "share-view");

  await page.getByRole("button", { name: "Харахаа дуусгах" }).click();
  await expect(page).toHaveURL(/\/s\/ended$/);
  await shot(page, "share-ended");
  await page.goto("/s/view");
  await expect(page.getByText(/Үзэх хугацаа дууссан эсвэл линк хаагдсан/)).toBeVisible();
});

test("a link shows only its parts and names the others as not shared", async ({ page }) => {
  await open(page, await makeLink(["labs"]));
  await expect(page.getByRole("heading", { level: 2, name: TITLES.labs })).toBeVisible();
  for (const scope of ALL.filter((s) => s !== "labs")) {
    await expect(page.getByRole("heading", { level: 2, name: TITLES[scope] })).toHaveCount(0);
  }
  await expect(page.getByText(/хуваалцаагүй хэсэг/)).toBeVisible();
});

test("a revoked link no longer opens", async ({ page }) => {
  const link = await makeLink(["summary"]);
  const r = await api.delete(`/api/v1/patients/${patientId}/share-links/${link.id}`, {
    headers: auth,
  });
  expect(r.status()).toBe(204);
  await open(page, link);
  await expect(page.getByText(/Линк эсвэл PIN код буруу/)).toBeVisible();
});

test("dark mode keeps the light page (no black band under a short page)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/s");
  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(ground).toBe("rgb(242, 245, 248)"); // sky
});
