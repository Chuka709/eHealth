import { getTranslations } from "next-intl/server";

/** While a page is read: the page's shape in quiet sky blocks, announced once. */
export default async function DoctorLoading() {
  const t = await getTranslations("web.doctor");
  return (
    <div
      aria-busy="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
      <div className="h-10 w-64 animate-pulse rounded-md bg-ink-line/60 motion-reduce:animate-none" />
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-20 animate-pulse rounded-lg border border-ink-line bg-white motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
