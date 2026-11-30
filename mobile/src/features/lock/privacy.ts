import * as ScreenCapture from "expo-screen-capture";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { deleteSecure, readSecure, secureKeys, writeSecure } from "@/features/auth/secure-tokens";
import { getStatus } from "@/features/auth/session-store";

/**
 * No screenshots or recordings of health data by default, and nothing readable in the app
 * switcher (1.11 plan). Android: FLAG_SECURE, which also blanks the recents preview. iOS:
 * screenshot/recording block plus a blur over the app switcher snapshot.
 *
 * The signed-in user may allow screenshots on this phone (Settings, 2026.11.30 user decision):
 * kept in the secure store until sign-out, and only after a warning. expo-screen-capture counts
 * keys - capture is allowed only when none is held - so the app-wide key follows the choice
 * while the screens that show a secret (sign-in, activation, the app lock, a password change, a
 * new share link and its PIN) hold their own key whatever the choice (`useAlwaysProtected`).
 * iOS keeps its app-switcher blur either way. Best effort: a platform without support must not
 * stop the app.
 */
const APP_KEY = "app";
// the choice names the account that made it: one left behind by a sign-out race is never
// another account's (security review M2)
const onFor = (account: string) => `on:${account}`;
const OFF = "off";

let allowed = false;
const listeners = new Set<() => void>();

function publish(next: boolean): void {
  allowed = next;
  for (const listener of listeners) listener();
}

async function quietly(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch {
    // Unsupported here; nothing else to do.
  }
}

/** At start, before anything is shown: protected until a signed-in user's choice says not. */
export async function enablePrivacyProtection(): Promise<void> {
  // Design review on the emulator (2.12): a development bundle may allow screenshots when Metro
  // runs with EXPO_PUBLIC_ALLOW_SCREENSHOTS=1. Release bundles never (__DEV__ is false there,
  // and app.config refuses the flag outside development).
  if (devScreenshotsAllowed()) return;
  await quietly(() => ScreenCapture.preventScreenCaptureAsync(APP_KEY));
  if (Platform.OS === "ios") await quietly(() => ScreenCapture.enableAppSwitcherProtectionAsync());
}

/** Once a session is restored or a user signs in: that user's choice on this phone. */
export async function applyScreenshotChoice(): Promise<void> {
  let on = false;
  try {
    const [choice, account] = await Promise.all([
      readSecure(secureKeys.screenshots),
      readSecure(secureKeys.account),
    ]);
    on = account !== null && choice === onFor(account);
  } catch {
    on = false; // unreadable: protected
  }
  // signed out while reading (a refresh refused at start): stay protected
  if (getStatus() !== "signedIn") on = false;
  publish(on);
  // either way, so a key released earlier can never stay released (security review M1)
  await quietly(() =>
    on
      ? ScreenCapture.allowScreenCaptureAsync(APP_KEY)
      : ScreenCapture.preventScreenCaptureAsync(APP_KEY),
  );
}

/** The Settings switch (the warning is shown before `true` is passed). */
export async function setScreenshotsAllowed(on: boolean): Promise<void> {
  if (on) {
    const account = await readSecure(secureKeys.account);
    if (account === null || getStatus() !== "signedIn") throw new Error("not signed in");
    await writeSecure(secureKeys.screenshots, onFor(account));
    // a sign-out while writing: the choice goes with it
    if (getStatus() !== "signedIn") {
      await deleteSecure(secureKeys.screenshots);
      throw new Error("signed out");
    }
    publish(true);
    await quietly(() => ScreenCapture.allowScreenCaptureAsync(APP_KEY));
    return;
  }
  // protection first: even if the store fails, nothing more is captured
  publish(false);
  await quietly(() => ScreenCapture.preventScreenCaptureAsync(APP_KEY));
  // "off" first, then gone: a failed delete never brings "on" back at the next start (L2)
  await writeSecure(secureKeys.screenshots, OFF);
  await deleteSecure(secureKeys.screenshots);
}

/** Sign-out (features/auth/session.ts wipeLocal): the next person starts protected. */
export function protectAfterSignOut(): void {
  if (devScreenshotsAllowed()) return;
  publish(false);
  void quietly(() => ScreenCapture.preventScreenCaptureAsync(APP_KEY));
}

export function useScreenshotsAllowed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => allowed,
  );
}

/**
 * A screen that shows a secret: protected for as long as it is mounted, whatever the user chose
 * (its own key; the app-wide one may be released).
 */
export function useAlwaysProtected(key: string): void {
  ScreenCapture.usePreventScreenCapture(`always-${key}`);
}

function devScreenshotsAllowed(): boolean {
  return __DEV__ && process.env.EXPO_PUBLIC_ALLOW_SCREENSHOTS === "1";
}
