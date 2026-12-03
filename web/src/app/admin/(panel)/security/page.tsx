import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Alert } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { adminApi, failure } from "@/lib/server/api";

const KNOWN = new Set([
  "security.admin_token_self_use",
  "security.admin_network_activation",
  "security.user_report",
  "security.purge_failed",
  "security.activation_username_mismatch",
]);

export default async function SecurityEventsPage() {
  const t = await getTranslations("admin");
  const tRoot = await getTranslations();
  const api = await adminApi();
  const { data, error, response } = await api.GET("/api/v1/admin/security-events", {
    params: { query: { limit: 100 } },
  });
  if (!data) {
    const problem = await failure(error, response.status);
    return <Alert tone="danger">{tRoot(`error.${problem.code}`)}</Alert>;
  }
  return (
    <>
      <h1 className="text-[32px] font-semibold leading-tight tracking-tight">
        {t("security.title")}
      </h1>
      {data.length === 0 ? (
        <p>{t("security.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-ink-line bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-sky">
              <tr>
                <th scope="col" className="p-2">
                  {t("security.col.at")}
                </th>
                <th scope="col" className="p-2">
                  {t("security.col.event")}
                </th>
                <th scope="col" className="p-2">
                  {t("security.col.user")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((e) => (
                <tr key={e.id} className="border-t border-ink-line">
                  <td className="p-2 whitespace-nowrap">{formatDate(e.at, true)}</td>
                  <td className="p-2">
                    <span aria-hidden="true">⚠ </span>
                    {KNOWN.has(e.action)
                      ? t(`event.${e.action}`)
                      : t("event.unknown", { action: e.action })}
                  </td>
                  <td className="p-2">
                    {e.target_user_id ? (
                      <Link
                        href={`/admin/users/${e.target_user_id}`}
                        className="inline-flex min-h-11 items-center text-graft underline"
                      >
                        {e.target_user_id.slice(0, 8)}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
