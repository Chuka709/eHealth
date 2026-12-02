import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Button, Card } from "@/components/ui";
import { doctorApi } from "@/lib/server/doctor";

import { signOut } from "./actions";

/** The doctor's start page (W1): who is signed in and how to leave. W2 lists the patients. */
export default async function DoctorHome() {
  const t = await getTranslations("web.doctor");
  const api = await doctorApi();
  const { data: me } = await api.GET("/api/v1/me");
  if (!me) redirect("/doctor/login?ended=1");
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <form action={signOut}>
          <Button type="submit">{t("signOut")}</Button>
        </form>
      </header>
      <p className="text-slate-700">
        {t("signedInAs", { name: me.display_name ?? me.username })} · {t("idle")}
      </p>
      <Card>
        <p>{t("patientsSoon")}</p>
      </Card>
    </main>
  );
}
