import { getTranslations } from "next-intl/server";

import { Sheet } from "@/components/site";

export default async function ShareEndedPage() {
  const t = await getTranslations("web.share");
  return (
    <main className="mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:py-16">
      <Sheet className="flex flex-col gap-3">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">
          {t("endedTitle")}
        </h1>
        <p className="text-[17px] leading-relaxed text-ink-soft">{t("ended")}</p>
      </Sheet>
    </main>
  );
}
