import { useState } from "react";

import { readSecure, readUnlockGate, secureKeys } from "@/features/auth/secure-tokens";

import { setScreenshotsAllowed, useScreenshotsAllowed } from "./privacy";

/**
 * The Settings switch for "allow screenshots on this phone" (the warning is the screen's).
 * Allowing weakens a protection: with the biometric lock on it needs the biometric too, as
 * switching the lock off does (security review L1). Protecting again needs nothing.
 */
export function useScreenshotToggle(prompt: string) {
  const on = useScreenshotsAllowed();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const setOn = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (next && (await readSecure(secureKeys.biometric)) === "on") {
        if ((await readUnlockGate(prompt)) !== "ok") {
          setFailed(true);
          return;
        }
      }
      await setScreenshotsAllowed(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return { on, busy, failed, setOn };
}
