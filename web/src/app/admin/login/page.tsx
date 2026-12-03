import { getTranslations } from "next-intl/server";

import { Brand, Sheet } from "@/components/site";
import { Alert } from "@/components/ui";

import { SignInForm } from "./sign-in-form";

export default async function SignInPage({ searchParams }: PageProps<"/admin/login">) {
  const t = await getTranslations("admin");
  const expired = (await searchParams).expired === "1";
  return (
    // as the doctor's sign-in: the mark and the area above one white sheet
    <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-4 py-12 sm:py-20">
      <Brand area={t("title")} href={null} />
      <Sheet className="flex flex-col gap-5">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">
          {t("login.title")}
        </h1>
        {expired ? <Alert tone="warn">{t("login.expired")}</Alert> : null}
        <SignInForm />
      </Sheet>
    </main>
  );
}
