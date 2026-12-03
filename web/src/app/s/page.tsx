import { getTranslations } from "next-intl/server";

import { Sheet } from "@/components/site";

import { PinForm } from "./pin-form";

/** A share link's landing page: the PIN, then the record (Phase 7.3). */
export default async function SharePage() {
  const t = await getTranslations("web.share");
  return (
    <main className="mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:py-16">
      <Sheet className="flex flex-col gap-5">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">{t("pinTitle")}</h1>
        <p className="text-[17px] leading-relaxed text-ink-soft">{t("intro")}</p>
        <PinForm />
      </Sheet>
    </main>
  );
}
