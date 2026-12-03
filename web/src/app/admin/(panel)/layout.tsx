import { getTranslations } from "next-intl/server";

import { Brand } from "@/components/site";
import { Button } from "@/components/ui";
import { adminApi, failure } from "@/lib/server/api";

import { signOut } from "../actions";
import { NavLinks } from "./nav-links";

export default async function PanelLayout({ children }: LayoutProps<"/admin">) {
  const t = await getTranslations("admin");
  const api = await adminApi();
  const { data: me, error, response } = await api.GET("/api/v1/admin/auth/me");
  if (!me) await failure(error, response.status);
  const isSuper = me?.role === "super_admin";
  const nav = [
    { href: "/admin/users", label: t("nav.users"), show: true },
    { href: "/admin/users/new", label: t("nav.new_user"), show: isSuper },
    { href: "/admin/import", label: t("nav.import"), show: isSuper },
    { href: "/admin/security", label: t("nav.security"), show: isSuper },
  ] as const;
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded focus:bg-white focus:p-2"
      >
        {t("nav.skip")}
      </a>
      <header className="border-b border-ink-line bg-white print:hidden">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-8">
          <Brand area={t("title")} href="/admin/users" />
          <NavLinks
            label={t("nav.main")}
            items={nav.filter((item) => item.show).map(({ href, label }) => ({ href, label }))}
          />
          <span className="ml-auto text-[13px] text-ink-soft">
            {t("nav.signed_in_as", { role: t(`role.${me?.role ?? "support"}`) })}
          </span>
          <form action={signOut}>
            <Button type="submit" variant="secondary">
              {t("nav.sign_out")}
            </Button>
          </form>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8 print:p-0"
      >
        {children}
      </main>
    </>
  );
}
