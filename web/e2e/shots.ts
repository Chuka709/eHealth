import path from "node:path";

import type { Page } from "@playwright/test";

/**
 * Design review screenshots along the e2e flows: with `E2E_SHOTS=<dir>` each call saves the
 * whole page at the test's width and at a phone's (390 px); without it, nothing happens. Only
 * the seeded demo data and throwaway test users are on these pages.
 */
export async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  const size = page.viewportSize();
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(dir, `${name}-phone.png`), fullPage: true });
  if (size) await page.setViewportSize(size);
}
