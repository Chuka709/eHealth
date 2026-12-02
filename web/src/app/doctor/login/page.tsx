import { getTranslations } from "next-intl/server";

import { Alert } from "@/components/ui";

import { SignInForm } from "./sign-in-form";

export default async function DoctorSignInPage({ searchParams }: PageProps<"/doctor/login">) {
  const t = await getTranslations("web.doctor");
  const ended = (await searchParams).ended === "1";
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold">{t("loginTitle")}</h1>
      {ended ? <Alert tone="warn">{t("ended")}</Alert> : null}
      <SignInForm />
      <p className="text-sm text-slate-700">{t("sharedComputer")}</p>
    </main>
  );
}
