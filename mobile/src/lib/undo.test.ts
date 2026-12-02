import { AccessibilityInfo } from "react-native";

import { queryClient } from "@/lib/query-client";
import {
  commitPending,
  deleteWithUndo,
  discardPending,
  hideFromCache,
  UNDO_MS,
  UNDO_MS_SCREEN_READER,
  undo,
  useUndoState,
} from "./undo";

jest.mock("@/lib/query-client", () => {
  const { QueryClient } = jest.requireActual("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

const KEY = ["rows", "p1"] as const;
const rows = () => queryClient.getQueryData<{ id: string }[]>(KEY);
const hide = (id: string) => () =>
  hideFromCache<{ id: string }[]>(KEY, (r) => r.filter((x) => x.id !== id));
// the store's current state, read the way the snackbar does
let current: ReturnType<typeof useUndoState>;
jest.mock("react", () => {
  const real = jest.requireActual("react");
  return {
    ...real,
    useSyncExternalStore: (_s: unknown, get: () => unknown) => get(),
  };
});
const state = () => {
  current = useUndoState();
  return current;
};

beforeEach(() => {
  jest.useFakeTimers();
  discardPending();
  queryClient.setQueryData(KEY, [{ id: "a" }, { id: "b" }]);
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
});
afterEach(() => jest.useRealTimers());

test("the row leaves the list at once; the server is asked only when the time is up", async () => {
  const commit = jest.fn(async () => undefined);
  await deleteWithUndo(hide("a"), commit);
  expect(rows()).toEqual([{ id: "b" }]);
  expect(state().kind).toBe("pending");
  jest.advanceTimersByTime(UNDO_MS - 1);
  expect(commit).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(state().kind).toBe("idle");
});

test("«Буцаах» puts the row back and sends nothing", async () => {
  const commit = jest.fn(async () => undefined);
  await deleteWithUndo(hide("a"), commit);
  undo();
  expect(rows()).toEqual([{ id: "a" }, { id: "b" }]);
  await jest.advanceTimersByTimeAsync(UNDO_MS * 3);
  expect(commit).not.toHaveBeenCalled();
  expect(state().kind).toBe("idle");
});

test("a failed delete (offline) brings the row back and says so", async () => {
  await deleteWithUndo(hide("a"), async () => {
    throw new TypeError("Network request failed");
  });
  await jest.advanceTimersByTimeAsync(UNDO_MS);
  expect(rows()).toEqual([{ id: "a" }, { id: "b" }]);
  expect(state().kind).toBe("failed");
});

test("a second delete sends the first at once; only the second can be undone", async () => {
  const first = jest.fn(async () => undefined);
  const second = jest.fn(async () => undefined);
  await deleteWithUndo(hide("a"), first);
  await deleteWithUndo(hide("b"), second);
  expect(first).toHaveBeenCalledTimes(1);
  undo();
  expect(second).not.toHaveBeenCalled();
  expect(rows()).toEqual([{ id: "b" }]); // "a" stays deleted
});

test("with a screen reader on, the offer lasts 10 seconds", async () => {
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  const commit = jest.fn(async () => undefined);
  await deleteWithUndo(hide("a"), commit);
  await jest.advanceTimersByTimeAsync(UNDO_MS);
  expect(commit).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(UNDO_MS_SCREEN_READER - UNDO_MS);
  expect(commit).toHaveBeenCalledTimes(1);
});

test("sign-out sends the waiting delete now", async () => {
  const commit = jest.fn(async () => undefined);
  await deleteWithUndo(hide("a"), commit);
  await commitPending();
  expect(commit).toHaveBeenCalledTimes(1);
});

test("after the session is wiped, a delete on its way never restores the old row", async () => {
  let fail: (e: Error) => void = () => undefined;
  await deleteWithUndo(hide("a"), () => new Promise<void>((_, reject) => (fail = reject)));
  const sending = commitPending();
  discardPending();
  queryClient.clear(); // the wipe
  fail(new Error("401"));
  await sending;
  expect(rows()).toBeUndefined();
  expect(state().kind).toBe("idle");
});

test("once the delete is on its way, «Буцаах» is no longer offered", async () => {
  let done: () => void = () => undefined;
  await deleteWithUndo(hide("a"), () => new Promise<void>((r) => (done = r)));
  await jest.advanceTimersByTimeAsync(UNDO_MS);
  expect(state().kind).toBe("idle"); // sending: nothing to press that would not work
  done();
});

test("an earlier delete that fails is said after the later one's «Буцаах», not over it", async () => {
  await deleteWithUndo(hide("a"), async () => {
    throw new TypeError("Network request failed");
  });
  await deleteWithUndo(hide("b"), async () => undefined);
  await Promise.resolve();
  expect(state().kind).toBe("pending"); // the second can still be undone
  undo();
  expect(state().kind).toBe("failed");
  await jest.advanceTimersByTimeAsync(10_000);
  expect(state().kind).toBe("idle"); // the failure closes itself
});
