import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { doctorApi } from "@/lib/server/doctor";

/**
 * The patient's summary PDF for the doctor (W4; 7.5, H38): fetched by the web server with the
 * doctor's session (the token never reaches the browser) and handed over as a download, never
 * cached. The API notes every download in the audit log, which the patient sees as a view.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  // only the doctor's own navigation downloads it (each download is audited as a view): not a
  // link from another site, nor an image or a frame inside a page
  const h = request.headers;
  const site = h.get("sec-fetch-site");
  const dest = h.get("sec-fetch-dest");
  const mode = h.get("sec-fetch-mode");
  if (
    (site && site !== "same-origin" && site !== "none") ||
    (dest && dest !== "document" && dest !== "empty") ||
    (mode && mode !== "navigate")
  ) {
    redirect(`/doctor/patients/${id}`);
  }
  const months = Number(request.nextUrl.searchParams.get("months") ?? "6");
  const api = await doctorApi();
  const { data, response } = await api.GET("/api/v1/patients/{patient_id}/summary.pdf", {
    params: {
      path: { patient_id: id },
      query: { months: Number.isInteger(months) && months >= 1 && months <= 24 ? months : 6 },
    },
    parseAs: "arrayBuffer",
  });
  if (!response.ok || !data) redirect(`/doctor/patients/${id}?pdf=failed`);
  return new Response(data as ArrayBuffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="labtrack-summary.pdf"',
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
