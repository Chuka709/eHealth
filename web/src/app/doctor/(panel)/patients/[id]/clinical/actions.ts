"use server";

import { redirect } from "next/navigation";

import { type ActionResult, failure } from "@/lib/server/api";
import { doctorApi } from "@/lib/server/doctor";

// Server Actions (W4): Next checks the Origin of every call; the session cookies are
// SameSite=Strict. The API checks the doctor's live access in the database for every write.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The API's answer as a result; a session that has ended (401) goes back to sign-in. */
async function answer(error: unknown, response: Response): Promise<ActionResult> {
  if (response.ok) return { ok: true, data: null };
  if (response.status === 401) redirect("/doctor/login?ended=1");
  return failure(error, response.status);
}

function bad(...ids: string[]): ActionResult | null {
  return ids.every((x) => UUID.test(x)) ? null : { ok: false, code: "validation" };
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export async function addNote(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const invalid = bad(text(form, "patient_id"));
  if (invalid) return invalid;
  const api = await doctorApi();
  const { error, response } = await api.POST("/api/v1/me/doctor/notes", {
    body: { patient_id: text(form, "patient_id"), body: text(form, "body") },
  });
  return answer(error, response);
}

export async function removeNote(noteId: string): Promise<ActionResult> {
  const invalid = bad(noteId);
  if (invalid) return invalid;
  const api = await doctorApi();
  const { error, response } = await api.POST("/api/v1/me/doctor/notes/remove", {
    body: { note_id: noteId },
  });
  return answer(error, response);
}

export async function setTarget(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const invalid = bad(text(form, "patient_id"));
  if (invalid) return invalid;
  const api = await doctorApi();
  const low = text(form, "low").trim();
  const high = text(form, "high").trim();
  const note = text(form, "note").trim();
  const { error, response } = await api.POST("/api/v1/me/doctor/targets", {
    body: {
      patient_id: text(form, "patient_id"),
      test_code: text(form, "test_code"),
      low: low || null,
      high: high || null,
      valid_from: text(form, "valid_from"),
      note: note || null,
    },
  });
  return answer(error, response);
}

export async function endTarget(targetId: string, on: string): Promise<ActionResult> {
  const invalid = bad(targetId);
  if (invalid) return invalid;
  const api = await doctorApi();
  const { error, response } = await api.POST("/api/v1/me/doctor/targets/end", {
    body: { target_id: targetId, on },
  });
  return answer(error, response);
}

export async function markSteroidCard(patientId: string, on: boolean): Promise<ActionResult> {
  const invalid = bad(patientId);
  if (invalid) return invalid;
  const api = await doctorApi();
  const { error, response } = await api.POST("/api/v1/me/doctor/steroid-card", {
    body: { patient_id: patientId, on },
  });
  return answer(error, response);
}
