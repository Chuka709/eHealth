"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";

import { cn } from "@/components/ui";
import type { ActionResult } from "@/lib/server/api";

import { addNote, endTarget, markSteroidCard, removeNote, setTarget } from "./actions";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft";
const primary = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 text-[15px] font-medium text-white hover:bg-ink-soft disabled:opacity-60",
  focus,
);
const quiet = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border border-ink-line bg-white px-4 text-[15px] font-medium text-ink hover:border-ink-soft disabled:opacity-60",
  focus,
);
const textLink = cn(
  "inline-flex min-h-11 items-center self-start px-1 text-[13px] text-ink-soft underline underline-offset-4 hover:text-ink",
  focus,
);
const field = cn(
  "min-h-11 w-full rounded-md border border-ink-soft/40 bg-white px-3 text-[17px] text-ink",
  focus,
);
const labelCls = "text-[13px] font-medium text-ink";

function Problem({ state }: { state: ActionResult | null }) {
  const t = useTranslations();
  if (!state || state.ok) return null;
  const key = `error.${state.code}`;
  return (
    <p role="alert" className="text-[15px] text-allergy">
      {t.has(key) ? t(key) : t("error.internal")}
    </p>
  );
}

/** One polite announcement after a write ("Saved."), for screen readers and the eye alike. */
function Saved({ show }: { show: boolean }) {
  const tc = useTranslations("app.common");
  return (
    <p aria-live="polite" className="min-h-5 text-[13px] text-graft">
      {show ? tc("saved") : ""}
    </p>
  );
}

/** A write from a button: refresh on success, any thrown failure becomes a message. */
function useWrite() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [state, setState] = useState<ActionResult | null>(null);
  const run = (write: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      try {
        const result = await write();
        setState(result);
        if (result.ok) {
          router.refresh();
          after?.();
        }
      } catch {
        setState({ ok: false, code: "internal" });
      }
    });
  return { pending, state, run };
}

/**
 * The second question in place: the safe answer ("Cancel") takes focus when it opens; the
 * action itself comes last and names what it acts on.
 */
function Confirm({
  title,
  body,
  tone = "quiet",
  children,
  onCancel,
}: {
  title: string;
  body?: string;
  tone?: "quiet" | "specimen";
  children: ReactNode;
  onCancel: () => void;
}) {
  const tc = useTranslations("app.common");
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <fieldset
      aria-labelledby={id}
      className={cn(
        "flex flex-col gap-3 rounded-md border-l-4 px-4 py-3",
        tone === "specimen" ? "border-specimen bg-specimen-wash" : "border-ink-line bg-sky",
      )}
    >
      <p id={id} className="text-[15px] font-semibold text-ink">
        {title}
      </p>
      {body ? <p className="text-[15px] text-ink">{body}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button ref={cancel} type="button" onClick={onCancel} className={quiet}>
          {tc("cancel")}
        </button>
        {children}
      </div>
    </fieldset>
  );
}

/** A trigger that opens a Confirm and gets focus back when it closes. */
function useAsk() {
  const [asking, setAsking] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  useEffect(() => {
    if (wasAsking.current && !asking) trigger.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  return { asking, setAsking, trigger };
}

export function NoteForm({ patientId }: { patientId: string }) {
  const t = useTranslations("app.clinician.notes");
  const id = useId();
  const router = useRouter();
  const [state, action, pending] = useActionState(addNote, null);
  const [body, setBody] = useState("");
  const handled = useRef<ActionResult | null>(null);
  useEffect(() => {
    if (state?.ok && handled.current !== state) {
      handled.current = state;
      setBody("");
      router.refresh();
    }
  }, [state, router]);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="patient_id" value={patientId} />
      <label htmlFor={id} className={labelCls}>
        {t("new")}
      </label>
      <textarea
        id={id}
        name="body"
        required
        maxLength={2000}
        rows={3}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        aria-describedby={`${id}-hint`}
        className={cn(field, "py-2 leading-relaxed")}
      />
      <p id={`${id}-hint`} className="text-[13px] text-ink-soft">
        {t("newHint")}
      </p>
      <Problem state={state} />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || !body.trim()} className={primary}>
          {t("add")}
        </button>
        <Saved show={Boolean(state?.ok) && body === ""} />
      </div>
    </form>
  );
}

export function RemoveNote({ noteId, when }: { noteId: string; when: string }) {
  const t = useTranslations("app.clinician.notes");
  const { asking, setAsking, trigger } = useAsk();
  const { pending, state, run } = useWrite();
  if (!asking)
    return (
      <button ref={trigger} type="button" onClick={() => setAsking(true)} className={textLink}>
        {t("remove")}
      </button>
    );
  return (
    <Confirm title={t("removeTitle")} onCancel={() => setAsking(false)}>
      <button
        type="button"
        disabled={pending}
        aria-label={`${t("remove")} (${when})`}
        onClick={() => run(() => removeNote(noteId))}
        className={cn(quiet, "border-allergy/40 text-allergy")}
      >
        {t("remove")}
      </button>
      <Problem state={state} />
    </Confirm>
  );
}

export type TargetTest = { code: string; name: string; unit: string };

/**
 * A new target in two steps, as in the app: fill it in, "Check" reads it back ("Creatinine:
 * low 62, high 106 µmol/L, from 2026.12.02. Save?") with its note, then "Save". The server
 * checks numbers and order (rule 7); the unit is the catalog's.
 */
export function TargetForm({
  patientId,
  tests,
  today,
}: {
  patientId: string;
  tests: TargetTest[];
  today: string;
}) {
  const t = useTranslations("app.clinician.targets");
  const tw = useTranslations("web.doctor");
  const id = useId();
  const router = useRouter();
  const [state, action, pending] = useActionState(setTarget, null);
  const [code, setCode] = useState(tests[0]?.code ?? "");
  const [low, setLow] = useState("");
  const [high, setHigh] = useState("");
  const [from, setFrom] = useState(today);
  const [note, setNote] = useState("");
  const [checking, setChecking] = useState(false);
  const checkTitle = useRef<HTMLParagraphElement>(null);
  const handled = useRef<ActionResult | null>(null);
  useEffect(() => {
    if (state?.ok && handled.current !== state) {
      handled.current = state;
      setLow("");
      setHigh("");
      setNote("");
      setChecking(false);
      router.refresh();
    }
  }, [state, router]);
  useEffect(() => {
    if (checking) checkTitle.current?.focus();
  }, [checking]);
  const test = tests.find((x) => x.code === code);
  if (!test) return null;
  const numberOk = (v: string) => v === "" || /^[0-9]{1,6}([.,][0-9]{1,4})?$/.test(v.trim());
  const numbersOk = numberOk(low) && numberOk(high);
  const ready = (low || high) && numbersOk;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="patient_id" value={patientId} />
      <input type="hidden" name="test_code" value={code} />
      <input type="hidden" name="low" value={low} />
      <input type="hidden" name="high" value={high} />
      <input type="hidden" name="valid_from" value={from} />
      <input type="hidden" name="note" value={note} />
      <fieldset disabled={checking} className="flex flex-col gap-3">
        <legend className="mb-1 text-[15px] font-semibold text-ink">{t("form.title")}</legend>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>{t("form.test")}</span>
          <select value={code} onChange={(e) => setCode(e.target.value)} className={field}>
            {tests.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>{t("form.low", { unit: test.unit })}</span>
            <input
              inputMode="decimal"
              value={low}
              onChange={(e) => setLow(e.target.value)}
              aria-invalid={!numberOk(low)}
              aria-describedby={!numberOk(low) ? `${id}-number` : undefined}
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>{t("form.high", { unit: test.unit })}</span>
            <input
              inputMode="decimal"
              value={high}
              onChange={(e) => setHigh(e.target.value)}
              aria-invalid={!numberOk(high)}
              aria-describedby={!numberOk(high) ? `${id}-number` : undefined}
              className={field}
            />
          </label>
        </div>
        {!numbersOk ? (
          <p id={`${id}-number`} aria-live="polite" className="text-[13px] text-allergy">
            {t("form.number")}
          </p>
        ) : null}
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>{t("form.from")}</span>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>{t("form.note")}</span>
          <input
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={field}
          />
        </label>
      </fieldset>
      {checking ? (
        <fieldset
          aria-labelledby={`${id}-check`}
          className="flex flex-col gap-3 rounded-md border-l-4 border-graft bg-graft-wash/40 px-4 py-3"
        >
          <p
            id={`${id}-check`}
            ref={checkTitle}
            tabIndex={-1}
            className="text-[15px] font-semibold text-ink focus:outline-none"
          >
            {t("form.checkTitle")}
          </p>
          <p className="text-[15px] text-ink">
            {t("form.checkBody", {
              name: test.name,
              low: low || "—",
              high: high || "—",
              unit: test.unit,
              from: from.replaceAll("-", "."),
            })}
          </p>
          {note ? <p className="text-[15px] text-ink-soft">{note}</p> : null}
          <Problem state={state} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setChecking(false)} className={quiet}>
              {tw("edit")}
            </button>
            <button type="submit" disabled={pending} className={primary}>
              {t("form.save")}
            </button>
          </div>
        </fieldset>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            disabled={!ready}
            onClick={() => setChecking(true)}
            className={primary}
          >
            {tw("check")}
          </button>
          <Saved show={Boolean(state?.ok)} />
        </div>
      )}
    </form>
  );
}

export function EndTarget({ targetId, name, on }: { targetId: string; name: string; on: string }) {
  const t = useTranslations("app.clinician.targets");
  const { asking, setAsking, trigger } = useAsk();
  const { pending, state, run } = useWrite();
  if (!asking)
    return (
      <button
        ref={trigger}
        type="button"
        onClick={() => setAsking(true)}
        aria-label={t("endLabel", { name })}
        className={textLink}
      >
        {t("end")}
      </button>
    );
  return (
    <Confirm title={t("endLabel", { name })} body={t("endBody")} onCancel={() => setAsking(false)}>
      <button
        type="button"
        disabled={pending}
        aria-label={t("endLabel", { name })}
        onClick={() => run(() => endTarget(targetId, on))}
        className={primary}
      >
        {t("end")}
      </button>
      <Problem state={state} />
    </Confirm>
  );
}

/** Mark or clear the steroid emergency card - asked once more with what it changes. */
export function SteroidControl({ patientId, marked }: { patientId: string; marked: boolean }) {
  const t = useTranslations("app.clinician.steroid");
  const { asking, setAsking, trigger } = useAsk();
  const { pending, state, run } = useWrite();
  if (!asking)
    return (
      <div className="flex flex-col gap-2">
        <button
          ref={trigger}
          type="button"
          onClick={() => setAsking(true)}
          className={cn(marked ? quiet : primary, "w-fit")}
        >
          {marked ? t("clear") : t("mark")}
        </button>
        <Saved show={Boolean(state?.ok)} />
      </div>
    );
  return (
    <Confirm
      title={marked ? t("clearTitle") : t("markTitle")}
      body={marked ? t("clearBody") : t("markBody")}
      tone="specimen"
      onCancel={() => setAsking(false)}
    >
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(
            () => markSteroidCard(patientId, !marked),
            () => setAsking(false),
          )
        }
        className={primary}
      >
        {marked ? t("clear") : t("markAction")}
      </button>
      <Problem state={state} />
    </Confirm>
  );
}
