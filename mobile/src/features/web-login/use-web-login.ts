import type { components } from "@labtrack/shared";
import { useMutation } from "@tanstack/react-query";

import { readUnlockGate } from "@/features/auth/secure-tokens";
import { useBiometricState } from "@/features/lock/biometric";
import { api } from "@/lib/api";
import { apiError } from "@/lib/use-error-text";

export type WebAttempt = components["schemas"]["WebAttemptOut"];

/** What the web's QR carries (web/src/app/doctor/actions.ts): never a link another app claims. */
const PREFIX = "labtrack-web-login:";

/** The code from a scanned QR, or null when it is not a LabTrack computer sign-in. */
export function parseWebLoginQr(data: string): string | null {
  if (!data.startsWith(PREFIX)) return null;
  const code = data.slice(PREFIX.length);
  return /^[A-Za-z0-9_-]{43}$/.test(code) ? code : null;
}

/** Which computer asks to sign in as me (W1): only my own account's live attempt. */
export function usePeekWebLogin() {
  return useMutation({
    mutationFn: async (qr: string): Promise<WebAttempt> => {
      const { data, error } = await api.POST("/api/v1/auth/web/peek", { body: { qr } });
      if (!data) throw apiError(error);
      return data;
    },
  });
}

/** The approval was not confirmed with the phone's biometrics. */
export class NotConfirmedError extends Error {}

/**
 * "Yes, sign in on this computer": approved with this phone's own session. With the app's
 * biometric lock on, the finger or face is asked first - someone holding the unlocked phone
 * for a moment cannot approve (security review W1 L3).
 */
export function useApproveWebLogin(prompt: string) {
  const biometric = useBiometricState();
  return useMutation({
    mutationFn: async (qr: string): Promise<void> => {
      if (biometric.data?.choice === "on" && (await readUnlockGate(prompt)) !== "ok") {
        throw new NotConfirmedError();
      }
      const { error, response } = await api.POST("/api/v1/auth/web/approve", { body: { qr } });
      if (!response.ok) throw apiError(error);
    },
  });
}
