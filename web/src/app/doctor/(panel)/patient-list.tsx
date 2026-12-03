"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip } from "@/components/doctor";

export type PatientRow = {
  id: string;
  name: string;
  born: string;
  sex: string | null;
  minor: string | null;
  organ: string | null;
  transplantDate: string | null;
  moreTransplants: number;
  steroid: boolean;
  attention: string | null; // "0".."4", "5+", or null when it could not be read
  access: string;
};

/**
 * The roster: one row per patient, read left to right - who, the transplant, what to review,
 * how long. A table on a screen; on a phone each row stacks. The name is the link and its hit
 * area stretches over the row. A name filter once the list is long enough to need one.
 */
export function Roster({ rows }: { rows: PatientRow[] }) {
  const t = useTranslations("web.doctor");
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase("mn");
  const shown = q ? rows.filter((r) => r.name.toLocaleLowerCase("mn").includes(q)) : rows;
  return (
    <div className="flex flex-col gap-5">
      {rows.length > 6 ? (
        <label className="flex max-w-sm flex-col gap-1.5">
          <span className="text-[15px] font-medium text-ink">{t("search")}</span>
          <input
            type="search"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-11 rounded-md border border-ink-line bg-white px-3 text-[17px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-graft"
          />
        </label>
      ) : null}
      {shown.length === 0 ? (
        <p aria-live="polite" className="text-[15px] text-ink-soft">
          {t("noMatch", { q: query.trim() })}
        </p>
      ) : (
        <table className="w-full border-separate border-spacing-0 text-left">
          <thead className="hidden md:table-header-group">
            <tr className="text-[13px] text-ink-soft">
              <th scope="col" className="pb-2 pl-5 font-medium">
                {t("colPatient")}
              </th>
              <th scope="col" className="pb-2 font-medium">
                {t("colTransplant")}
              </th>
              <th scope="col" className="pb-2 font-medium">
                {t("colAttention")}
              </th>
              <th scope="col" className="pb-2 pr-5 font-medium">
                {t("colAccess")}
              </th>
            </tr>
          </thead>
          <tbody className="flex flex-col gap-3 md:table-row-group">
            {shown.map((r) => (
              <tr
                key={r.id}
                className="group relative flex flex-col gap-3 rounded-lg border border-ink-line bg-white p-5 hover:bg-graft-wash/40 md:table-row md:rounded-none md:border-0 md:p-0 md:[&:last-child>td]:border-b md:[&:last-child>td]:border-ink-line"
              >
                <td className="md:border-t md:border-ink-line md:py-5 md:pl-5 md:align-top">
                  <Link
                    href={`/doctor/patients/${r.id}`}
                    className="break-words text-[19px] font-semibold leading-snug tracking-tight text-ink after:absolute after:inset-0 after:content-[''] group-hover:text-graft focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-graft"
                  >
                    {r.name}
                  </Link>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-[15px] text-ink-soft">
                    <span>{r.born}</span>
                    {r.sex ? <span>{r.sex}</span> : null}
                    {r.minor ? <span>{r.minor}</span> : null}
                  </p>
                </td>
                <td className="md:border-t md:border-ink-line md:py-5 md:align-top">
                  {r.organ ? (
                    <p className="text-[15px] text-ink">
                      <span className="font-medium">{r.organ}</span>
                      {r.transplantDate ? (
                        <span className="ml-2 text-ink-soft">{r.transplantDate}</span>
                      ) : null}
                      {r.moreTransplants > 0 ? (
                        <span className="ml-2 text-ink-soft">+{r.moreTransplants}</span>
                      ) : null}
                    </p>
                  ) : (
                    <p className="text-[15px] text-ink-soft">—</p>
                  )}
                  {r.steroid ? (
                    <p className="mt-2">
                      <Chip tone="specimen" glyph="!">
                        {t("steroidCard")}
                      </Chip>
                    </p>
                  ) : null}
                </td>
                <td className="md:border-t md:border-ink-line md:py-5 md:align-top">
                  {r.attention === null ? (
                    <Chip glyph="?">{t("attentionUnknown")}</Chip>
                  ) : r.attention !== "0" ? (
                    <Chip tone="specimen" glyph="⚠">
                      {t("attentionCount", { n: r.attention })}
                    </Chip>
                  ) : (
                    <span className="text-[15px] text-ink-soft">—</span>
                  )}
                </td>
                <td className="text-[15px] text-ink-soft md:border-t md:border-ink-line md:py-5 md:pr-5 md:align-top">
                  {r.access}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
