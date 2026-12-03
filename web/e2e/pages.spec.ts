import { test } from "@playwright/test";

import { shot } from "./shots";

/** The public pages, for design review screenshots only (`E2E_SHOTS=<dir>`). */
test("public pages", async ({ page }) => {
  test.skip(!process.env.E2E_SHOTS, "design review screenshots only");
  for (const [name, url] of [
    ["home", "/"],
    ["privacy", "/privacy"],
    ["terms", "/terms"],
    ["account-deletion", "/account-deletion"],
    ["doctor-login", "/doctor/login"],
    ["share-start", "/s"],
  ]) {
    await page.goto(url);
    await shot(page, name);
  }
});
