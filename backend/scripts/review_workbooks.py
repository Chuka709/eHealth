# /// script
# requires-python = ">=3.13"
# dependencies = ["openpyxl>=3.1"]
# ///
"""Q12 review workbooks: the app's wording for the physician, the lab physician and the lawyer.

    uv run backend/scripts/review_workbooks.py export            # -> docs/review/*.xlsx
    uv run backend/scripts/review_workbooks.py import FILE...    # -> docs/review/Q12_ANSWERS.md
    uv run backend/scripts/review_workbooks.py import --apply FILE...   # also writes mn.json

Each workbook: an instructions sheet, then one sheet per section (key, Mongolian, English,
decision, corrected text, comment); only the reviewer's three columns can be edited. The
lawyer's also has the privacy policy, terms and deletion page paragraph by paragraph, and the
open legal questions. On import a correction is taken only when the text has not changed in
the app since the export, its {placeholders} are kept, and no other reviewer changed the same
text differently; everything else is listed in the report for us to settle by hand. Legal page
corrections are listed only (web/src/legal/content.ts is edited by hand).
"""

# ruff: noqa: T201, S603, S607 - a command-line tool; node runs with a fixed argument list
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, cast

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill, Protection
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.worksheet import Worksheet

ROOT = Path(__file__).resolve().parents[2]
MESSAGES = ROOT / "packages" / "shared" / "messages"
SECTIONS_FILE = ROOT / "packages" / "shared" / "scripts" / "clinical-sections.json"
OUT = ROOT / "docs" / "review"

REVIEWERS = {
    "эмч": "Q12_1_шилжүүлэн_суулгалтын_эмч.xlsx",
    "лабын эмч": "Q12_2_лабораторийн_эмч.xlsx",
    "хуульч": "Q12_3_хуульч.xlsx",
}
OK, EDIT, ASK = "OK", "Засах", "Асуулт"
HEADERS = [
    "№",
    "Түлхүүр",
    "Апп дахь текст (монгол)",
    "English",
    "Шийдвэр",
    "Засварласан текст",
    "Тайлбар / асуулт",
]
WIDTHS = [5, 22, 60, 45, 11, 60, 40]
EDITABLE = {5, 6, 7}  # 1-based columns the reviewer fills in
HEAD_FILL = PatternFill("solid", fgColor="1F3A5F")
KEY_FONT = Font(color="808080", size=8)
EDIT_FILL = PatternFill("solid", fgColor="FFF8E1")
Json = dict[str, Any]
PLACEHOLDER = re.compile(r"\{(\w+)")

LEGAL_QUESTIONS = [
    (
        "Зөвшөөрлийн текст ба бодлого",
        "Нууцлалын бодлого, үйлчилгээний нөхцөл, аккаунт устгах хуудас, апп-ын эхэнд авдаг "
        "зөвшөөрлүүд Хүний хувийн мэдээлэл хамгаалах тухай хууль (2021)-ийн эмзэг мэдээллийн "
        "шаардлагыг хангаж байна уу? Дөрвөлжин хаалттай [ ] хэсгийг компани бөглөнө.",
    ),
    (
        "Q15. Устгасан аккаунтын зөвшөөрлийн бичлэг",
        "Одоо аккаунт бүрмөсөн устахад зөвшөөрлийн бичлэг хамт устаж, аудитад зөвхөн дугаар "
        "үлддэг. Өнгөрсөн боловсруулалт хууль ёсны байсныг нотлохын тулд нэргүйжүүлсэн "
        "хувилбарыг хадгалах шаардлагатай юу? Мөн шифрлэгдээгүй нөөц хуулбарт эрүүл мэндийн "
        "мэдээлэл 35 хоног хүртэл үлдэхийг бодлогод тусгасан нь хангалттай юу?",
    ),
    (
        "Q11. Серверийн байршил",
        "Өгөгдлийг Монгол дахь дата төвд хадгална (одоогийн сонголт). Хэрэв гадаадад "
        "байршуулбал ямар зөвшөөрөл, гэрээ шаардлагатай вэ?",
    ),
    (
        "Эмнэлгийн хэрэгслийн ангилал (Q68)",
        "Апп оношлохгүй, эмчилгээ/тун санал болгохгүй; зөвхөн хариуг цэгцэлж, хандлагыг "
        "харуулна. Эмчид такролимусын CV% (тоо л, үнэлгээгүй) харуулдаг. Энэ нь Монголд "
        "эмнэлгийн хэрэгсэлд тооцогдох уу? Өвчтөнд тооцоолсон үзүүлэлт (CV%, eGFR) харуулбал "
        "өөрчлөгдөх үү?",
    ),
    (
        "Өгөгдлийн хариуцагч",
        "Өгөгдлийн хариуцагч нь компани. Эмч өвчтөний зөвшөөрлөөр мэдээлэл харах, PDF татах "
        "(аудиттай) нь эмчийг тусдаа хариуцагч болгох уу, гэрээ хэрэгтэй юу?",
    ),
]


@dataclass
class Row:
    key: str  # "msg:<dotted key>" or "legal:<page>.<section>.<block>[.<item>]"
    mn: str
    en: str


@dataclass
class Sheet:
    title: str
    name: str
    reviewers: list[str]
    rows: list[Row] = field(default_factory=list)


def _messages(lang: str) -> Json:
    return cast(Json, json.loads((MESSAGES / f"{lang}.json").read_text(encoding="utf-8")))


def _at(obj: object, dotted: str) -> object:
    for part in dotted.split("."):
        obj = obj.get(part) if isinstance(obj, dict) else None
    return obj


def _flat(obj: object, prefix: str) -> list[str]:
    if not isinstance(obj, dict):
        return [prefix]
    return [k for name, v in obj.items() for k in _flat(v, f"{prefix}.{name}")]


def _message_sheets() -> list[Sheet]:
    mn, en = _messages("mn"), _messages("en")
    sheets = []
    for title, name, ns, who in json.loads(SECTIONS_FILE.read_text(encoding="utf-8"))["sections"]:
        sheet = Sheet(title, name, who)
        for key in _flat(_at(mn, ns), ns):
            en_text = _at(en, key)
            sheet.rows.append(
                Row(f"msg:{key}", str(_at(mn, key)), "" if en_text is None else str(en_text))
            )
        sheets.append(sheet)
    return sheets


def _legal() -> Json:
    """LEGAL from web/src/legal/content.ts (Node strips the types)."""
    script = "import(process.argv[1]).then((m) => process.stdout.write(JSON.stringify(m.LEGAL)))"
    out = subprocess.run(
        [
            "node",
            "--experimental-strip-types",
            "--no-warnings",
            "-e",
            script,
            (ROOT / "web" / "src" / "legal" / "content.ts").as_uri(),
        ],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    return cast(Json, json.loads(out.stdout))


def _legal_sheets() -> list[Sheet]:
    legal = _legal()
    names = {
        "privacy": "Нууцлалын бодлого",
        "terms": "Үйлчилгээний нөхцөл",
        "deletion": "Аккаунт устгах хуудас",
    }
    sheets = []
    for page, name in names.items():
        mn, en = legal[page]["mn"], legal[page]["en"]
        sheet = Sheet(mn["title"], name, ["хуульч"])
        sheet.rows.append(Row(f"legal:{page}.description", mn["description"], en["description"]))
        for s, (ms, es) in enumerate(zip(mn["sections"], en["sections"], strict=True)):
            sheet.rows.append(Row(f"legal:{page}.{s}.heading", ms["heading"], es["heading"]))
            for b, (mb, eb) in enumerate(zip(ms["blocks"], es["blocks"], strict=True)):
                if isinstance(mb, list):
                    for i, (mi, ei) in enumerate(zip(mb, eb, strict=True)):
                        sheet.rows.append(Row(f"legal:{page}.{s}.{b}.{i}", f"• {mi}", f"• {ei}"))
                else:
                    sheet.rows.append(Row(f"legal:{page}.{s}.{b}", mb, eb))
        sheets.append(sheet)
    return sheets


def _instructions(ws: Worksheet, reviewer: str, sheets: list[Sheet]) -> None:
    ws.title = "Заавар"
    total = sum(len(s.rows) for s in sheets)
    lines = [
        (f"LabTrack MN — текстийн хяналт ({reviewer})", Font(bold=True, size=14)),
        ("", None),
        ("Апп-д өвчтөн ба эмчид харагдах текстүүд.", None),
        ("Мөр бүрийг уншаад «Шийдвэр» баганаас сонгоно уу:", None),
        (f"   {OK} — текст зөв, өөрчлөхгүй.", None),
        (f"   {EDIT} — «Засварласан текст» баганад зөв хувилбарыг бүтнээр нь бичнэ.", None),
        (f"   {ASK} — эргэлзээтэй бол «Тайлбар / асуулт» баганад бичнэ; бид хариулна.", None),
        ("", None),
        ("Анхаарах:", Font(bold=True)),
        ("   • {n}, {date}, {name} гэх мэт буржгар хаалттай үгийг хэвээр үлдээнэ —", None),
        ("     апп тэнд тоо, огноо, нэр орлуулдаг.", None),
        ("   • «{n, plural, one {...} other {...}}» — тооноос хамаарах хувилбар;", None),
        ("     зөвхөн хаалт доторх монгол үгийг засна.", None),
        ("   • Англи текст — зөвхөн лавлагаа; засах шаардлагагүй.", None),
        (
            "   • Апп оношлохгүй, эмчилгээ/тун санал болгохгүй, эмийн харилцан үйлчлэл шалгахгүй.",
            None,
        ),
        ("     Ийм утгатай текст байвал заавал тэмдэглэнэ үү.", None),
        ("   • Хоосон үлдээсэн мөрийг «хянаагүй» гэж үзнэ.", None),
        ("", None),
        (f"Нийт {total} мөр, {len(sheets)} хуудас:", Font(bold=True)),
        *[(f"   • {s.name} — {len(s.rows)}  ({s.title})", None) for s in sheets],
    ]
    if reviewer == "хуульч":
        lines += [
            ("", None),
            ("«Хуулийн асуулт» хуудсанд таны дүгнэлт шаардлагатай асуултууд бий.", Font(bold=True)),
        ]
    for r, (text, font) in enumerate(lines, start=1):
        cell = ws.cell(row=r, column=1, value=text)
        if font:
            cell.font = font
    ws.column_dimensions["A"].width = 120


def _section(wb: Workbook, sheet: Sheet) -> None:
    ws = wb.create_sheet(sheet.name)
    ws.append(HEADERS)
    for c, width in enumerate(WIDTHS, start=1):
        ws.column_dimensions[ws.cell(row=1, column=c).column_letter].width = width
        head = ws.cell(row=1, column=c)
        head.font = Font(bold=True, color="FFFFFF")
        head.fill = HEAD_FILL
        head.alignment = Alignment(vertical="center", wrap_text=True)
    for n, row in enumerate(sheet.rows, start=1):
        ws.append([n, row.key, row.mn, row.en, None, None, None])
        for c in range(1, len(HEADERS) + 1):
            cell = ws.cell(row=n + 1, column=c)
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            if c in EDITABLE:
                cell.protection = Protection(locked=False)
                cell.fill = EDIT_FILL
        ws.cell(row=n + 1, column=2).font = KEY_FONT
    choice = DataValidation(type="list", formula1=f'"{OK},{EDIT},{ASK}"', allow_blank=True)
    choice.error = f"{OK}, {EDIT} эсвэл {ASK}"
    ws.add_data_validation(choice)
    choice.add(f"E2:E{len(sheet.rows) + 1}")
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:G{len(sheet.rows) + 1}"
    # no password: it only keeps the app's text from being typed over by accident
    ws.protection.sheet = True
    ws.protection.autoFilter = False
    ws.protection.sort = False
    ws.protection.formatColumns = False
    ws.protection.formatRows = False


def _questions(wb: Workbook) -> None:
    ws = wb.create_sheet("Хуулийн асуулт")
    ws.append(["№", "Сэдэв", "Асуулт", "Дүгнэлт"])
    for c, width in zip(range(1, 5), [5, 30, 80, 80], strict=True):
        ws.column_dimensions[ws.cell(row=1, column=c).column_letter].width = width
        ws.cell(row=1, column=c).font = Font(bold=True, color="FFFFFF")
        ws.cell(row=1, column=c).fill = HEAD_FILL
    for n, (topic, question) in enumerate(LEGAL_QUESTIONS, start=1):
        ws.append([n, topic, question, None])
        for c in range(1, 5):
            ws.cell(row=n + 1, column=c).alignment = Alignment(vertical="top", wrap_text=True)
        ws.cell(row=n + 1, column=4).fill = EDIT_FILL
    ws.freeze_panes = "A2"


def export() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    messages = _message_sheets()
    for reviewer, filename in REVIEWERS.items():
        sheets = [s for s in messages if reviewer in s.reviewers]
        if reviewer == "хуульч":
            sheets = _legal_sheets() + sheets
        wb = Workbook()
        _instructions(cast(Worksheet, wb.active), reviewer, sheets)
        for sheet in sheets:
            _section(wb, sheet)
        if reviewer == "хуульч":
            _questions(wb)
        wb.save(OUT / filename)
        print(
            f"docs/review/{filename}: {sum(len(s.rows) for s in sheets)} rows, {len(sheets)} sheets"
        )


@dataclass
class Answer:
    file: str
    sheet: str
    key: str
    original: str
    decision: str
    text: str
    comment: str


def _read(path: Path) -> tuple[list[Answer], list[tuple[str, str, str]]]:
    wb = load_workbook(path, read_only=True, data_only=True)
    answers, legal = [], []
    for ws in wb.worksheets:
        rows = ws.iter_rows(values_only=True)
        head = next(rows, None)
        if head and list(head[:4]) == ["№", "Сэдэв", "Асуулт", "Дүгнэлт"]:
            legal += [(str(r[1]), str(r[2]), str(r[3] or "").strip()) for r in rows if r[1]]
            continue
        if not head or list(head[: len(HEADERS)]) != HEADERS:
            continue
        for r in rows:
            if not r[1]:
                continue
            answers.append(
                Answer(
                    path.name,
                    ws.title,
                    str(r[1]),
                    str(r[2] or ""),
                    str(r[4] or "").strip(),
                    str(r[5] or "").strip(),
                    str(r[6] or "").strip(),
                )
            )
    return answers, legal


def _set(obj: Json, dotted: str, value: str) -> None:
    *parents, last = dotted.split(".")
    for part in parents:
        obj = obj[part]
    obj[last] = value


@dataclass
class Tally:
    """The reviewers' answers sorted: corrections to take, those to settle by hand, questions."""

    mn: Json
    taken: dict[str, Answer] = field(default_factory=dict)
    conflicted: set[str] = field(default_factory=set)
    problems: list[str] = field(default_factory=list)
    asks: list[Answer] = field(default_factory=list)
    legal_edits: list[Answer] = field(default_factory=list)
    seen: int = 0
    reviewed: int = 0

    def add(self, a: Answer) -> None:
        self.seen += 1
        self.reviewed += bool(a.decision)
        if a.comment or a.decision == ASK:
            self.asks.append(a)
        if a.decision != EDIT:
            return
        where = f"{a.file} › {a.sheet} › `{a.key}`"
        if not a.text:
            self.problems.append(f"{where}: «{EDIT}» гэсэн ч засварласан текст хоосон")
        elif a.key.startswith("legal:"):
            self.legal_edits.append(a)
        else:
            problem = self._message(a)
            if problem:
                self.problems.append(f"{where}: {problem} — гараар шийднэ")

    def _message(self, a: Answer) -> str | None:
        key = a.key.removeprefix("msg:")
        now = _at(self.mn, key)
        if now is None:
            return "апп-д энэ түлхүүр байхгүй болсон"
        if now != a.original:
            return "export-оос хойш апп-ын текст өөрчлөгдсөн"
        if sorted(PLACEHOLDER.findall(a.text)) != sorted(PLACEHOLDER.findall(a.original)):
            return "{…} орлуулах утга өөрчлөгдсөн"
        if key in self.conflicted:
            return "өөр хянагчтай зөрсөн засвар"
        if key in self.taken and self.taken[key].text != a.text:
            self.conflicted.add(key)
            return f"{self.taken.pop(key).file}-тэй зөрсөн засвар"
        self.taken[key] = a
        return None


def _bullets(items: list[str]) -> list[str]:
    return [f"- {item}" for item in items] or ["Алга."]


def _report(
    t: Tally, paths: list[Path], legal_answers: list[tuple[str, str, str]], apply: bool
) -> str:
    by_hand = len(t.problems) + len(t.legal_edits)
    written = " — mn.json-д бичигдсэн" if apply else " — `--apply`-аар бичнэ"
    lines = [
        "# Q12 хянагчдын хариу",
        "",
        f"_Файл: {', '.join(p.name for p in paths)}. Мөр: {t.seen}, шийдвэртэй: {t.reviewed}, "
        f"автоматаар авах засвар: {len(t.taken)}, гараар: {by_hand}, асуулт: {len(t.asks)}._",
        "",
        f"## Авах засвар ({len(t.taken)}){written}",
        "",
        *_bullets(
            [f"`{k}` ({a.file}): «{a.original}» → «{a.text}»" for k, a in sorted(t.taken.items())]
        ),
        "",
        f"## Гараар шийдэх ({len(t.problems)})",
        "",
        *_bullets(t.problems),
        "",
        f"## Хуулийн хуудасны засвар — `web/src/legal/content.ts` ({len(t.legal_edits)})",
        "",
        *_bullets(
            [
                f"`{a.key}` ({a.sheet}): «{a.original}» → «{a.text}»"
                + (f" — {a.comment}" if a.comment else "")
                for a in t.legal_edits
            ]
        ),
        "",
        f"## Асуулт, тайлбар ({len(t.asks)})",
        "",
        *_bullets(
            [
                f"{a.file} › {a.sheet} › `{a.key}` [{a.decision or '—'}]: "
                f"{a.comment or '(тайлбаргүй)'}"
                for a in t.asks
            ]
        ),
    ]
    if legal_answers:
        lines += ["", "## Хуулийн асуултын дүгнэлт", ""]
        lines += [
            f"- **{topic}** ({f}): {answer or '_хариугүй_'}" for f, topic, answer in legal_answers
        ]
    return "\n".join(lines) + "\n"


def import_(paths: list[Path], apply: bool) -> int:
    tally = Tally(_messages("mn"))
    legal_answers: list[tuple[str, str, str]] = []
    for path in paths:
        answers, legal = _read(path)
        legal_answers += [(path.name, topic, answer) for topic, _, answer in legal]
        for a in answers:
            tally.add(a)
    OUT.mkdir(parents=True, exist_ok=True)
    report = _report(tally, paths, legal_answers, apply)
    (OUT / "Q12_ANSWERS.md").write_text(report, encoding="utf-8", newline="\n")
    print(
        f"docs/review/Q12_ANSWERS.md: {len(tally.taken)} to take, {len(tally.problems)} by hand, "
        f"{len(tally.legal_edits)} legal, {len(tally.asks)} questions"
    )
    if apply and tally.taken:
        for key, a in tally.taken.items():
            _set(tally.mn, key.removeprefix("msg:"), a.text)
        (MESSAGES / "mn.json").write_text(
            json.dumps(tally.mn, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        print(f"packages/shared/messages/mn.json: {len(tally.taken)} texts changed")
    return 0


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # Windows console
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("export")
    imp = sub.add_parser("import")
    imp.add_argument("files", nargs="+", type=Path)
    imp.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.cmd == "export":
        export()
        return 0
    return import_(args.files, args.apply)


if __name__ == "__main__":
    sys.exit(main())
