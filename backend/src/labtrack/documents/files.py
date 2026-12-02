"""What an uploaded file is, checked from its content and made safe to keep (Phase 3.2; docs/04
"Файл: python-magic, хэмжээ, хуудас, PDF JS/embedded хаах").

- The type comes from the bytes (libmagic), never from the name or the client's header.
- PDF: opened with PDFium; refused when encrypted, scripted (document JavaScript), carrying
  attachments, or longer than MAX_PAGES. Kept as uploaded (the original is the record).
- Images (JPEG, PNG, WebP, HEIC): decoded with a pixel cap (decompression bombs), turned
  upright from EXIF, and re-encoded without any metadata (EXIF carries GPS and the phone).
  HEIC becomes JPEG so every later step reads one of a few formats.
- The pages of one scan (UX audit #15, real phone 2026.11.27): images only, each checked as
  above, made into one PDF here - one result, one document. Encoded once (JPEG 90, as a single
  image), the long side at most A4 at 300 dpi, at most MAX_SCAN_PAGES (memory: every page is
  decoded before the PDF is written).
Errors carry a code only - never a value from the file (CLAUDE.md rule 3).
"""

import hashlib
import io
import re
import threading
import zlib
from dataclasses import dataclass
from typing import Final

import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_c
from PIL import Image, ImageFile, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()

MAX_BYTES: Final = 20 * 1024 * 1024
MAX_PAGES: Final = 20
MAX_PIXELS: Final = 30_000_000  # a 12 MP phone photo is ~12M; a bomb is far beyond
MAX_SCAN_PAGES: Final = 10
_PAGE_LONG_SIDE: Final = 3508  # A4 at 300 dpi: small print stays legible
_SCAN_PIXELS: Final = 3 * MAX_PIXELS  # all of a scan's pages: ten 9 MP phone pages fit
TEXT_CHARS: Final = 20  # a few characters on a page: a text layer, not a scan
_IMAGE_FORMATS: Final = {
    "image/jpeg": "JPEG",
    "image/png": "PNG",
    "image/webp": "WEBP",
    "image/heic": "HEIF",
    "image/heif": "HEIF",
}
# PDF names that run or fetch something; looked for in the file and in every stream it packs
# (object streams hide dictionaries). Links (/URI) are allowed: lab PDFs carry them.
_UNSAFE_PDF: Final = re.compile(
    rb"/(JavaScript|JS|Launch|XFA|RichMedia|EmbeddedFiles?|SubmitForm|ImportData|GoToE|GoToR"
    rb"|Movie|Sound|Rendition)\b"
)
# a stream's data runs to the first "endstream" (with or without the end-of-line before it)
_STREAM: Final = re.compile(rb"stream\r?\n(.*?)endstream", re.DOTALL)
_HEX_NAME: Final = re.compile(rb"#([0-9A-Fa-f]{2})")
_INFLATED_MAX: Final = 64 * 1024 * 1024  # a packed stream bigger than this is refused
# PDFium is not thread-safe: one file at a time in this process (security review 3.2)
_PDFIUM: Final = threading.Lock()
# set once for the process: Pillow refuses (DecompressionBombError) at twice this
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


class FileRejectedError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class CheckedFile:
    data: bytes  # what is stored: the PDF as uploaded, an image re-encoded without metadata
    mime_type: str
    sha256: str  # of the uploaded bytes: the same file twice is one document
    page_count: int
    has_text_layer: bool | None


def check(data: bytes) -> CheckedFile:
    if not data:
        raise FileRejectedError("document.empty")
    if len(data) > MAX_BYTES:
        raise FileRejectedError("document.too_large")
    # imported here: libmagic exists in the containers; Windows dev tools (openapi, mypy) that
    # import the app must not load it (python-magic crashed there on a stray DLL)
    import magic  # noqa: PLC0415

    sniffed = magic.from_buffer(data[:8192], mime=True)
    digest = hashlib.sha256(data).hexdigest()
    if sniffed == "application/pdf":
        pages, text = _check_pdf(data)
        return CheckedFile(data, "application/pdf", digest, pages, text)
    if sniffed in _IMAGE_FORMATS:
        cleaned, mime = _clean_image(data, _IMAGE_FORMATS[sniffed])
        return CheckedFile(cleaned, mime, digest, 1, None)
    raise FileRejectedError("document.unsupported_type")


def combine_pages(pages: list[bytes]) -> CheckedFile:
    """The pages of one scan as one PDF. The same pages again (a retry) give the same hash:
    it is taken over the pages, not the PDF (which carries its creation time)."""
    if not pages or any(not page for page in pages):
        raise FileRejectedError("document.empty")
    if len(pages) > MAX_SCAN_PAGES:
        raise FileRejectedError("document.too_many_pages")
    if sum(len(page) for page in pages) > MAX_BYTES:
        raise FileRejectedError("document.too_large")
    import magic  # noqa: PLC0415 - see check()

    digest = hashlib.sha256(b"pages:")
    # one page decoded at a time: each becomes its JPEG bytes before the next is read
    encoded: list[tuple[bytes, int, int]] = []
    size = 0
    pixels = _SCAN_PIXELS  # all pages together (CPU per request - security review L2)
    for page in pages:
        fmt = _IMAGE_FORMATS.get(magic.from_buffer(page[:8192], mime=True))
        if fmt is None:  # a scan is pictures: a PDF among them is not one of its pages
            raise FileRejectedError("document.unsupported_type")
        image, used = _page(page, fmt, pixels)
        pixels -= used
        out = io.BytesIO()
        _bare(image).save(out, format="JPEG", quality=90, optimize=True)
        image.close()
        jpeg = out.getvalue()
        size += len(jpeg)
        if size > MAX_BYTES:  # stop as soon as the PDF could not be kept (review L1)
            raise FileRejectedError("document.too_large")
        encoded.append((jpeg, *_size(jpeg)))
        digest.update(hashlib.sha256(page).digest())
    data = _jpeg_pdf(encoded)
    if len(data) > MAX_BYTES:
        raise FileRejectedError("document.too_large")
    count, text = _check_pdf(data)  # made here, still checked as any PDF
    return CheckedFile(data, "application/pdf", digest.hexdigest(), count, text)


def _jpeg_pdf(pages: list[tuple[bytes, int, int]]) -> bytes:
    """A plain PDF of JPEG pages, embedded as they are (DCTDecode: no second encoding), each
    page sized to its image at 300 dpi. Nothing else in it: no metadata, scripts or links."""
    objects: list[bytes] = [b"", b""]  # 1: catalog, 2: page tree (filled in below)
    kids: list[int] = []
    for jpeg, width, height in pages:
        w_pt, h_pt = width * 72 / 300, height * 72 / 300
        image_no = len(objects) + 1
        objects.append(
            b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB"
            b" /BitsPerComponent 8 /Filter /DCTDecode /Length %d >>\nstream\n%s\nendstream"
            % (width, height, len(jpeg), jpeg)
        )
        draw = b"q %.2f 0 0 %.2f 0 0 cm /Im0 Do Q" % (w_pt, h_pt)
        content_no = len(objects) + 1
        objects.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(draw), draw))
        kids.append(len(objects) + 1)
        objects.append(
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2f %.2f] /Contents %d 0 R"
            b" /Resources << /XObject << /Im0 %d 0 R >> >> >>" % (w_pt, h_pt, content_no, image_no)
        )
    objects[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objects[1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (
        b" ".join(b"%d 0 R" % k for k in kids),
        len(kids),
    )
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (
        len(objects) + 1,
        xref,
    )
    return bytes(out)


def _bare(image: Image.Image) -> Image.Image:
    """Nothing but the pixels: Pillow writes a JPEG's comment (COM) and other `info` back out
    from the decoded image - a scanning app's name, any text (security review M1)."""
    image.info.clear()
    return image


def _size(jpeg: bytes) -> tuple[int, int]:
    with Image.open(io.BytesIO(jpeg), formats=["JPEG"]) as written:
        return written.size


def _page(data: bytes, fmt: str, budget: int) -> tuple[Image.Image, int]:
    """One scanned page: decoded under the pixel caps (its own, and what is left of the
    scan's), upright, RGB, no metadata kept. Returns the pixels it used."""
    try:
        opened = Image.open(io.BytesIO(data), formats=[fmt])
    except Image.DecompressionBombError as exc:
        raise FileRejectedError("document.too_large") from exc
    except (OSError, ValueError, SyntaxError) as exc:
        raise FileRejectedError("document.unreadable") from exc
    with opened:
        ImageFile.LOAD_TRUNCATED_IMAGES = False
        width, height = opened.size
        if width * height > min(MAX_PIXELS, budget):  # before any pixel is decoded
            raise FileRejectedError("document.too_large")
        page = _decode(opened).convert("RGB")
    if max(page.size) > _PAGE_LONG_SIDE:
        page.thumbnail((_PAGE_LONG_SIDE, _PAGE_LONG_SIDE), Image.Resampling.LANCZOS)
    return page, width * height


_ACTION_TYPES: Final = frozenset(
    {
        "/JavaScript",
        "/Launch",
        "/SubmitForm",
        "/ImportData",
        "/GoToE",
        "/GoToR",
        "/RichMediaExecute",
        "/Rendition",
        "/Movie",
        "/Sound",
    }
)
_ACTIVE_KEYS: Final = frozenset(
    {"/JS", "/JavaScript", "/XFA", "/RichMedia", "/EmbeddedFile", "/EmbeddedFiles", "/Collection"}
)
_ACTIVE_SUBTYPES: Final = frozenset(
    {"/FileAttachment", "/RichMedia", "/Movie", "/Sound", "/Screen", "/3D", "/PS"}
)
_ACTIVE_TYPES: Final = frozenset({"/EmbeddedFile", "/RichMedia", "/Filespec"})


def _active_content(data: bytes) -> bool:
    """Every object qpdf finds - in object streams too, names already decoded - walked down to
    its nested dictionaries and arrays, looking for actions that run or fetch something,
    scripts, forms (XFA), media and attached files. Links are allowed to http(s) only. qpdf does
    not repair the file: one it cannot read as written is refused (security review 3.3)."""
    import pikepdf  # noqa: PLC0415

    try:
        pdf = pikepdf.open(io.BytesIO(data), attempt_recovery=False)
    except pikepdf.PasswordError as exc:
        raise FileRejectedError("document.pdf_encrypted") from exc
    except pikepdf.PdfError as exc:
        raise FileRejectedError("document.unreadable") from exc
    with pdf:
        if pdf.is_encrypted:
            raise FileRejectedError("document.pdf_encrypted")
        try:
            seen: set[tuple[int, int]] = set()
            return any(_active(obj, seen, 0) for obj in pdf.objects)
        except pikepdf.PdfError as exc:
            raise FileRejectedError("document.unreadable") from exc


_MAX_DEPTH: Final = 32


def _active(obj: object, seen: set[tuple[int, int]], depth: int) -> bool:  # noqa: PLR0911
    import pikepdf  # noqa: PLC0415

    if depth > _MAX_DEPTH:
        return True  # nesting no real report has
    if isinstance(obj, pikepdf.Object) and obj.is_indirect:
        if obj.objgen in seen:
            return False
        seen.add(obj.objgen)
    if isinstance(obj, pikepdf.Stream):
        obj = obj.stream_dict
    if isinstance(obj, pikepdf.Array):
        return any(_active(item, seen, depth + 1) for item in obj)
    if not isinstance(obj, pikepdf.Dictionary):
        return False
    keys = set(obj.keys())
    if keys & _ACTIVE_KEYS:
        return True
    if str(obj.get("/S", "")) in _ACTION_TYPES:
        return True
    if (
        str(obj.get("/Type", "")) in _ACTIVE_TYPES
        or str(obj.get("/Subtype", "")) in _ACTIVE_SUBTYPES
    ):
        return True
    uri = obj.get("/URI")
    if uri is not None and not str(uri).lower().startswith(("http://", "https://")):
        return True  # file://, smb:// and the like reach the reader's computer
    # values are walked too; /Parent and page-tree links are reached as objects anyway
    return any(
        _active(value, seen, depth + 1)
        for key, value in obj.items()
        if key not in {"/Parent", "/P"}
    )


def _names(raw: bytes) -> bytes:
    """PDF names may spell a character as #xx (/Java#53cript is /JavaScript): decoded first."""
    return _HEX_NAME.sub(lambda m: bytes([int(m.group(1), 16)]), raw)


def _unsafe_pdf(data: bytes) -> bool:
    """Unsafe names in the PDF's structure: the file outside its streams, and the inside of
    object streams (/ObjStm), which pack dictionaries. Other streams (page content, images,
    fonts) are data - a name there means nothing and would refuse real lab PDFs."""
    if _UNSAFE_PDF.search(_names(_STREAM.sub(b"stream endstream", data))):
        return True
    budget = _INFLATED_MAX
    for match in _STREAM.finditer(data):
        # this stream's own dictionary: from its "obj" keyword, however long it is
        header = _names(data[data.rfind(b"obj", 0, match.start()) : match.start()])
        if b"/ObjStm" not in header:
            continue
        inflater = zlib.decompressobj()
        try:
            chunk = inflater.decompress(match.group(1), budget + 1)
        except zlib.error:
            return True  # an object stream that cannot be read is not accepted
        budget -= len(chunk)
        if budget < 0:
            return True  # a zip bomb of a PDF
        if _UNSAFE_PDF.search(_names(chunk)):
            return True
    return False


def _check_pdf(data: bytes) -> tuple[int, bool]:
    # two independent looks: a real parser over every object, then the raw-byte scan
    # the bounded byte scan first: its inflate budget stops a zip bomb before qpdf opens it
    if _unsafe_pdf(data) or _active_content(data):
        raise FileRejectedError("document.pdf_unsafe")
    with _PDFIUM:
        return _read_pdf(data)


def _read_pdf(data: bytes) -> tuple[int, bool]:
    try:
        pdf = pdfium.PdfDocument(data)
    except pdfium.PdfiumError as exc:
        # a password-protected file cannot be read without it
        raise FileRejectedError(
            "document.pdf_encrypted" if "password" in str(exc).lower() else "document.unreadable"
        ) from exc
    try:
        # a count PDFium cannot give (-1) is refused too
        if pdfium_c.FPDFDoc_GetJavaScriptActionCount(pdf.raw) != 0:
            raise FileRejectedError("document.pdf_unsafe")
        if pdfium_c.FPDFDoc_GetAttachmentCount(pdf.raw) != 0:
            raise FileRejectedError("document.pdf_unsafe")
        pages = len(pdf)
        if pages < 1:
            raise FileRejectedError("document.unreadable")
        if pages > MAX_PAGES:
            raise FileRejectedError("document.too_many_pages")
        text = False
        for index in range(min(pages, 3)):
            page = pdf[index]
            textpage = page.get_textpage()
            try:
                if textpage.count_chars() > TEXT_CHARS:
                    text = True
                    break
            finally:
                textpage.close()
                page.close()
        return pages, text
    finally:
        pdf.close()


def _clean_image(data: bytes, fmt: str) -> tuple[bytes, str]:
    try:
        # only the format libmagic saw: no other Pillow plugin parses the bytes
        opened = Image.open(io.BytesIO(data), formats=[fmt])
    except Image.DecompressionBombError as exc:  # a header far beyond the pixel cap
        raise FileRejectedError("document.too_large") from exc
    except (OSError, ValueError, SyntaxError) as exc:
        raise FileRejectedError("document.unreadable") from exc
    with opened:
        # never decode a cut-off image, whatever another library set globally (WeasyPrint does)
        ImageFile.LOAD_TRUNCATED_IMAGES = False
        width, height = opened.size
        if width * height > MAX_PIXELS:  # before any pixel is decoded
            raise FileRejectedError("document.too_large")
        upright = _decode(opened)
    out = io.BytesIO()
    if fmt == "PNG":
        # a fresh image (a palette turned into colours first): no text chunks, no EXIF
        source = upright.convert(
            "RGBA" if "A" in upright.getbands() or "transparency" in upright.info else "RGB"
        )
        clean = Image.new(source.mode, source.size)
        clean.paste(source)
        clean.save(out, format="PNG", optimize=True)
        return out.getvalue(), "image/png"
    _bare(upright.convert("RGB")).save(out, format="JPEG", quality=90, optimize=True)
    return out.getvalue(), "image/jpeg"


def _decode(opened: Image.Image) -> Image.Image:
    try:
        opened.load()
        return ImageOps.exif_transpose(opened)
    except Image.DecompressionBombError as exc:
        raise FileRejectedError("document.too_large") from exc
    except (OSError, ValueError, SyntaxError) as exc:
        raise FileRejectedError("document.unreadable") from exc
