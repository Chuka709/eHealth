// Writes docs/CLINICAL_TEXTS_REVIEW.md: the app's clinical wording in Mongolian and English,
// for the transplant physician and the laboratory physician to review in one sitting (Q12,
// physician decision 2026-11-18). Run again after any change to these texts:
//   node packages/shared/scripts/clinical-texts.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (lang) =>
  JSON.parse(readFileSync(join(here, "..", "messages", `${lang}.json`), "utf8"));
const mn = read("mn");
const en = read("en");

// [section title, sheet name, namespace, reviewers] - shared with backend/scripts/review_workbooks.py;
// the lawyer-only sections (consents, account deletion) are in the lawyer's workbook only
const SECTIONS = JSON.parse(readFileSync(join(here, "clinical-sections.json"), "utf8"))
  .sections.filter(([, , , who]) => who.some((w) => w !== "хуульч"))
  .map(([title, , ns, who]) => [title, ns, who.join(", ")]);

const at = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
const flat = (obj, prefix, out = []) => {
  for (const [k, v] of Object.entries(obj ?? {})) {
    const key = `${prefix}.${k}`;
    if (v && typeof v === "object") flat(v, key, out);
    else out.push(key);
  }
  return out;
};
const cell = (s) => (s == null ? "—" : String(s).replaceAll("|", "\\|").replaceAll("\n", " "));

const lines = [
  "# Эмнэлзүйн текстийн хяналт (Q12)",
  "",
  "**Зорилго:** шилжүүлэн суулгалтын эмч + лабораторийн эмч апп-ын эмнэлзүйн текстийг нэг дор хянана (эмчийн шийдвэр 2026.11.18, ★). Одоогоор зөвхөн такролимусын CV%-ийн карт хянуулах хүртэл өвчтөнд нуугдсан; бусад текст апп-д харагдаж байгаа тул бетаг нээхээс өмнө хянагдсан байх ёстой (BETA B5).",
  "",
  "**Яаж:** мөр бүрийн «Санал» баганад «OK» эсвэл засварласан монгол текстийг бичнэ. `{n}`, `{date}` зэрэг нь апп-ын орлуулах утга — хэвээр үлдээнэ. Англи текст — лавлагаа.",
  "",
  "**Хянагчдад:** Excel хувилбар — `uv run backend/scripts/review_workbooks.py export` (`docs/review/`); бөглөсөн файлыг `... import`-оор буцааж оруулна.",
  "",
  "**Анхаар:** энэ файлыг `node packages/shared/scripts/clinical-texts.mjs` үүсгэдэг; хянуулж дууссаны дараа засварыг `packages/shared/messages/mn.json`-д оруулна. PDF хураангуйн текст (`backend/src/labtrack/summary_codes.py`) мөн эдгээр текстээс авдаг.",
  "",
];
let total = 0;
for (const [title, ns, who] of SECTIONS) {
  const keys = flat(at(mn, ns), ns);
  if (keys.length === 0) continue;
  total += keys.length;
  lines.push(`## ${title}`, "", `Хянагч: ${who}. Түлхүүр: \`${ns}\` (${keys.length}).`, "");
  lines.push("| Түлхүүр | Монгол | English | Санал |", "|---|---|---|---|");
  for (const key of keys) {
    lines.push(
      `| \`${key.slice(ns.length + 1)}\` | ${cell(at(mn, key))} | ${cell(at(en, key))} | |`,
    );
  }
  lines.push("");
}
lines.splice(1, 0, "", `_Нийт ${total} текст._`);
writeFileSync(
  join(here, "..", "..", "..", "docs", "CLINICAL_TEXTS_REVIEW.md"),
  `${lines.join("\n")}\n`,
);
console.log(`docs/CLINICAL_TEXTS_REVIEW.md: ${total} texts`);
