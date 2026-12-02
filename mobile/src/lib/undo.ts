import { useSyncExternalStore } from "react";
import { AccessibilityInfo, AppState } from "react-native";

import { queryClient } from "@/lib/query-client";
import { isNetworkError } from "@/lib/use-error-text";

/**
 * Deletes that can be taken back (UX audit #13): the row leaves its list at once and
 * «Устгагдлаа · Буцаах» is offered; the server is asked only when the time is up, the app goes
 * to the background, another delete starts, or the user signs out. If the server delete fails
 * (offline, refused) the row comes back and the snackbar says so - nothing is lost silently.
 *
 * One delete waits at a time. Nothing here holds PHI beyond the closures of the screen that
 * started it (no names in state, logs or storage).
 */

export const UNDO_MS = 5_000;
/** A screen reader needs time to hear the message and reach the button (WCAG 2.2.1). */
export const UNDO_MS_SCREEN_READER = 10_000;

export type UndoState =
  | { kind: "idle" }
  | { kind: "pending"; id: number }
  | { kind: "failed"; id: number; offline: boolean };

type Pending = {
  id: number;
  restore: () => void;
  commit: () => Promise<void>;
  timer: ReturnType<typeof setTimeout> | null;
};

let state: UndoState = { kind: "idle" };
let pending: Pending | null = null;
let nextId = 1;
/** Bumped when the session ends: a delete already on its way never restores into the next one. */
let generation = 0;
const listeners = new Set<() => void>();

function set(next: UndoState) {
  state = next;
  for (const l of listeners) l();
}

/** Puts the row back into its cached list and asks the server for the truth. */
export function hideFromCache<T>(queryKey: readonly unknown[], hide: (old: T) => T): () => void {
  const before = queryClient.getQueryData<T>(queryKey);
  if (before !== undefined) queryClient.setQueryData<T>(queryKey, hide(before));
  return () => {
    if (before !== undefined) queryClient.setQueryData<T>(queryKey, before);
    void queryClient.invalidateQueries({ queryKey });
  };
}

/** An earlier delete failed while a later one was still offered: said once that one settles. */
let failedLater: boolean | null = null; // offline?
const FAILED_MS = 10_000;
let failedTimer: ReturnType<typeof setTimeout> | null = null;

function settle() {
  if (failedLater !== null) {
    fail(nextId++, failedLater);
    failedLater = null;
  } else set({ kind: "idle" });
}

function fail(id: number, offline: boolean) {
  set({ kind: "failed", id, offline });
  if (failedTimer) clearTimeout(failedTimer);
  // it never stays over the screen's own buttons
  failedTimer = setTimeout(() => dismissUndo(), FAILED_MS);
}

async function run(p: Pending): Promise<void> {
  if (p.timer) clearTimeout(p.timer);
  if (pending === p) pending = null;
  // on its way: «Буцаах» could no longer stop it, so it is not offered (ui review M1)
  if (state.kind === "pending" && state.id === p.id) settle();
  const gen = generation;
  try {
    await p.commit();
  } catch (exc) {
    if (gen !== generation) return;
    p.restore();
    // only a lost connection is blamed on the connection (medical review L1)
    const offline = isNetworkError(exc);
    // a later delete's «Буцаах» stays on screen; the failure is said after it (ui review M2)
    if (pending) failedLater = offline;
    else fail(p.id, offline);
  }
}

/**
 * Hides the row now and deletes it on the server later. `hide` returns how to put it back
 * (usually `hideFromCache`); `commit` is the server delete, a plain function - the screen that
 * started it may be gone by then.
 */
export async function deleteWithUndo(hide: () => () => void, commit: () => Promise<void>) {
  const previous = pending;
  if (previous) void run(previous);
  const p: Pending = { id: nextId++, restore: hide(), commit, timer: null };
  pending = p;
  set({ kind: "pending", id: p.id });
  const reader = await AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
  if (pending === p)
    p.timer = setTimeout(() => void run(p), reader ? UNDO_MS_SCREEN_READER : UNDO_MS);
}

/** «Буцаах»: the row is back and nothing was sent. */
export function undo() {
  const p = pending;
  if (!p) return;
  if (p.timer) clearTimeout(p.timer);
  pending = null;
  p.restore();
  settle();
}

/** Sends the waiting delete now (background, sign-out). */
export async function commitPending(): Promise<void> {
  if (pending) await run(pending);
}

/** Forgets the waiting delete without sending it (the session is gone: nothing can be sent). */
export function discardPending() {
  generation += 1;
  failedLater = null;
  if (pending?.timer) clearTimeout(pending.timer);
  pending = null;
  set({ kind: "idle" });
}

export function dismissUndo() {
  if (state.kind === "failed") set({ kind: "idle" });
}

export function useUndoState(): UndoState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

// the app may be closed from the background: what the user saw as deleted is deleted
AppState.addEventListener("change", (s) => {
  if (s === "background") void commitPending();
});
