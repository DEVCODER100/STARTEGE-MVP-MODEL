#!/usr/bin/env python3
"""Build the requested Stratège architecture artifacts without third-party packages.

Outputs:
  docs/stratege-all-in-one-guide.pdf
  docs/stratege-architecture.svg
  docs/stratege-mind-map.svg

The Mermaid files are the editable diagram source; the SVGs are standalone renders
for viewers that do not have Mermaid installed. The PDF is intentionally generated
with vector text/shapes so it stays small and portable in the repository.
"""
from __future__ import annotations

import html
import re
import textwrap
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
REPORT = DOCS / "stratege-system-dossier.md"
PDF_OUT = DOCS / "stratege-all-in-one-guide.pdf"
ARCH_SVG = DOCS / "stratege-architecture.svg"
MIND_SVG = DOCS / "stratege-mind-map.svg"

INK = (0.09, 0.09, 0.075)
PAPER = (0.985, 0.98, 0.965)
CANVAS = (0.965, 0.96, 0.93)
GREEN = (0.025, 0.294, 0.224)
GREEN_LIGHT = (0.90, 0.96, 0.93)
ORANGE = (0.91, 0.475, 0.23)
ORANGE_LIGHT = (1.0, 0.94, 0.90)
MUTED = (0.42, 0.40, 0.36)
RULE = (0.84, 0.82, 0.77)
BLUE_LIGHT = (0.93, 0.945, 0.97)


def ascii_clean(value: str) -> str:
    replacements = {
        "→": "->", "←": "<-", "↔": "<->", "—": "-", "–": "-",
        "“": '"', "”": '"', "‘": "'", "’": "'", "…": "...",
        "✓": "[x]", "✅": "[x]", "✕": "x", "×": "x", "·": "-",
        "≥": ">=", "≤": "<=", "→": "->", "₹": "INR ", "é": "e",
    }
    for old, new in replacements.items():
        value = value.replace(old, new)
    value = unicodedata.normalize("NFKD", value).encode("ascii", "replace").decode("ascii")
    return value


def esc_pdf(value: str) -> str:
    return ascii_clean(value).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def rgb(c: tuple[float, float, float]) -> str:
    return " ".join(f"{v:.3f}" for v in c)


class Page:
    def __init__(self, width: float, height: float, page_number: int, section: str = ""):
        self.w = width
        self.h = height
        self.number = page_number
        self.section = section
        self.ops: list[str] = []
        self.draw_background()

    def draw_background(self) -> None:
        self.ops.append(f"q {rgb(PAPER)} rg 0 0 {self.w:.1f} {self.h:.1f} re f Q")
        self.ops.append(f"q {rgb(GREEN)} RG 46 {self.h-42:.1f} m {self.w-46:.1f} {self.h-42:.1f} l S Q")
        self.text(46, self.h - 29, "STRATEGE  /  SYSTEM DOSSIER", 7.5, "F2", GREEN)
        self.text(self.w - 82, self.h - 29, f"{self.number:02d}", 7.5, "F4", MUTED)
        self.ops.append(f"q {rgb(RULE)} RG 46 34 m {self.w-46:.1f} 34 l S Q")
        self.text(46, 21, "Code-verified 2026-09-09  |  DEVCODER100/STARTEGE-MVP-MODEL", 6.5, "F1", MUTED)
        self.text(self.w - 82, 21, f"{self.number:02d}", 6.5, "F4", MUTED)

    def rect(self, x: float, y: float, w: float, h: float, fill=PAPER, stroke=None, line=1.0):
        op = "q "
        if fill is not None:
            op += f"{rgb(fill)} rg "
        if stroke is not None:
            op += f"{rgb(stroke)} RG {line:.2f} w "
        op += f"{x:.1f} {y:.1f} {w:.1f} {h:.1f} re "
        op += "B" if fill is not None and stroke is not None else ("f" if fill is not None else "S")
        op += " Q"
        self.ops.append(op)

    def line(self, x1: float, y1: float, x2: float, y2: float, color=RULE, width=1.0):
        self.ops.append(f"q {rgb(color)} RG {width:.2f} w {x1:.1f} {y1:.1f} m {x2:.1f} {y2:.1f} l S Q")

    def text(self, x: float, y: float, value: str, size: float = 10, font: str = "F1", color=INK):
        value = esc_pdf(value)
        self.ops.append(f"q {rgb(color)} rg BT /{font} {size:.1f} Tf {x:.1f} {y:.1f} Td ({value}) Tj ET Q")

    def text_lines(self, x: float, y: float, lines: list[str], size: float = 10, leading: float | None = None, font: str = "F1", color=INK):
        leading = leading or size * 1.35
        for i, line in enumerate(lines):
            self.text(x, y - i * leading, line, size, font, color)

    def node(self, x: float, y: float, w: float, h: float, label: str, fill=GREEN_LIGHT, stroke=GREEN, size=8.5, text_color=INK):
        self.rect(x, y, w, h, fill, stroke, 1.1)
        lines = wrap(label, size, w - 14)
        total = len(lines) * size * 1.25
        self.text_lines(x + 7, y + (h + total) / 2 - size, lines, size, size * 1.25, "F2", text_color)


class PDF:
    def __init__(self):
        self.pages: list[Page] = []

    def page(self, width=595.0, height=842.0, section="") -> Page:
        p = Page(width, height, len(self.pages) + 1, section)
        self.pages.append(p)
        return p

    def write(self, path: Path) -> None:
        objects: list[bytes] = []

        def obj(data: str | bytes) -> int:
            b = data if isinstance(data, bytes) else data.encode("latin-1", "replace")
            objects.append(b)
            return len(objects)

        f1 = obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
        f2 = obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
        f3 = obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>")
        f4 = obj("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")
        page_ids: list[int] = []
        for p in self.pages:
            stream = "\n".join(p.ops).encode("latin-1", "replace")
            content_id = obj(f"<< /Length {len(stream)} >>\nstream\n".encode("latin-1") + stream + b"\nendstream")
            page_ids.append(obj(
                f"<< /Type /Page /Parent PAGES /MediaBox [0 0 {p.w:.1f} {p.h:.1f}] "
                f"/Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R /F3 {f3} 0 R /F4 {f4} 0 R >> >> "
                f"/Contents {content_id} 0 R >>"
            ))
        kids = " ".join(f"{i} 0 R" for i in page_ids)
        pages_id = obj(f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>")
        # Replace the placeholder parent token in page objects.
        for pid in page_ids:
            objects[pid - 1] = objects[pid - 1].replace(b"PAGES", f"{pages_id} 0 R".encode("ascii"))
        catalog_id = obj(f"<< /Type /Catalog /Pages {pages_id} 0 R >>")

        with path.open("wb") as fh:
            fh.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
            offsets = [0]
            for i, data in enumerate(objects, start=1):
                offsets.append(fh.tell())
                fh.write(f"{i} 0 obj\n".encode("ascii"))
                fh.write(data)
                fh.write(b"\nendobj\n")
            xref = fh.tell()
            fh.write(f"xref\n0 {len(objects)+1}\n".encode("ascii"))
            fh.write(b"0000000000 65535 f \n")
            for off in offsets[1:]:
                fh.write(f"{off:010d} 00000 n \n".encode("ascii"))
            fh.write(f"trailer\n<< /Size {len(objects)+1} /Root {catalog_id} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("ascii"))


def wrap(value: str, size: float, width: float) -> list[str]:
    value = ascii_clean(value).strip()
    if not value:
        return [""]
    chars = max(8, int(width / (size * 0.50)))
    return textwrap.wrap(value, width=chars, break_long_words=True, break_on_hyphens=False) or [""]


def add_wrapped(p: Page, x: float, y: float, value: str, width: float, size=9.5, font="F1", color=INK, leading=None) -> float:
    lines = wrap(value, size, width)
    leading = leading or size * 1.38
    p.text_lines(x, y, lines, size, leading, font, color)
    return y - len(lines) * leading


def add_bullet(p: Page, x: float, y: float, value: str, width: float, level=0, size=9.3) -> float:
    indent = level * 13
    p.text(x + indent, y, "-", size, "F2", GREEN)
    return add_wrapped(p, x + indent + 11, y, value, width - indent - 11, size, "F1", INK) - 3


def cover(pdf: PDF) -> None:
    p = pdf.page(595, 842, "Cover")
    # Strong cover field.
    p.rect(0, 0, 595, 842, PAPER, None)
    p.rect(0, 560, 595, 282, GREEN, None)
    p.rect(46, 720, 92, 5, ORANGE, None)
    p.text(46, 685, "STRATEGE", 12, "F2", (1, 1, 1))
    p.text(46, 618, "Everything in", 30, "F2", (1, 1, 1))
    p.text(46, 578, "one guide", 30, "F3", (1, 1, 1))
    p.text(46, 520, "Architecture, memory, image models, plan output,", 12, "F1", GREEN)
    p.text(46, 501, "data, security, current status, and next steps.", 12, "F1", GREEN)

    cards = [
        ("NO VECTOR RAG", "Brand profile + chat history + brain.md"),
        ("IMAGE ENGINE", "Ideogram background/remix + Sharp/canvas"),
        ("PLAN OUTPUT", "ResolvedBrief shown before generation"),
    ]
    y = 422
    for title, body in cards:
        p.rect(46, y, 503, 66, (1, 1, 1), RULE, 0.8)
        p.text(62, y + 44, title, 8, "F2", ORANGE)
        add_wrapped(p, 62, y + 27, body, 455, 10, "F1", INK)
        y -= 82
    p.text(46, 132, "Code-verified date", 8, "F2", MUTED)
    p.text(46, 113, "2026-09-09 UTC", 15, "F2", INK)
    p.text(46, 78, "Repository: DEVCODER100/STARTEGE-MVP-MODEL", 8, "F4", MUTED)
    p.text(46, 56, "Prepared from the checked-out source tree; runtime secrets and production DB were not inspected.", 7.4, "F1", MUTED)


def overview(pdf: PDF) -> None:
    p = pdf.page(595, 842, "Overview")
    y = 780
    p.text(46, y, "At a glance", 24, "F2", INK)
    y -= 28
    y = add_wrapped(p, 46, y, "Stratège is a founder marketing workspace. It turns brand context and everyday business moments into strategy, content, campaigns, and finished visual work.", 500, 11, "F1", MUTED) - 18
    stats = [
        ("2", "Claude tiers", "Sonnet + Haiku via OpenRouter"),
        ("5", "layout archetypes", "Deterministic canvas geometry"),
        ("9", "image palettes", "Brand + eight curated pairs"),
        ("10/day", "text cap", "Images are unlimited in MVP code"),
    ]
    x = 46
    for value, label, body in stats:
        p.rect(x, y - 76, 116, 76, GREEN_LIGHT, GREEN, 0.8)
        p.text(x + 10, y - 25, value, 18, "F2", GREEN)
        p.text(x + 10, y - 43, label, 7.5, "F2", INK)
        add_wrapped(p, x + 10, y - 57, body, 96, 6.7, "F1", MUTED, 8.3)
        x += 124
    y -= 108
    p.text(46, y, "Contents", 15, "F2", INK)
    y -= 23
    contents = [
        "1. Executive answer and product surface",
        "2. System architecture and API inventory",
        "3. Memory / RAG truth",
        "4. Image Studio plan and image engine",
        "5. Chat, editing, outputs, and data model",
        "6. Security, limits, current status, and next plan",
        "Separate diagram files: architecture.mmd/.svg and mind-map.mmd/.svg",
    ]
    for item in contents:
        y = add_bullet(p, 54, y, item, 470, 0, 9.5)
    y -= 14
    p.rect(46, y - 104, 503, 104, ORANGE_LIGHT, ORANGE, 0.9)
    p.text(62, y - 25, "Direct answer to the RAG question", 10, "F2", ORANGE)
    add_wrapped(p, 62, y - 44, "There is no vector RAG pipeline today. The app uses a cached static handbook (brain.md), structured brand data from Neon, and conversation/artifact state from Neon/client replay.", 468, 10.5, "F1", INK, 14)


def architecture_page(pdf: PDF) -> None:
    p = pdf.page(842, 595, "Architecture graph")
    p.text(36, 548, "Architecture graph - active request path", 20, "F2", INK)
    p.text(36, 528, "Browser -> Next.js routes -> memory + models -> deterministic render -> storage + JSON", 9, "F1", MUTED)
    # lanes
    p.text(36, 495, "BROWSER / APP", 7.5, "F2", MUTED)
    p.text(235, 495, "MEMORY / ROUTES", 7.5, "F2", MUTED)
    p.text(440, 495, "AI PROVIDERS", 7.5, "F2", MUTED)
    p.text(654, 495, "RENDER / OUTPUT", 7.5, "F2", MUTED)
    p.node(36, 405, 145, 52, "Founder browser", PAPER, GREEN, 9)
    p.node(36, 320, 145, 52, "Next.js pages + React UI", GREEN_LIGHT, GREEN, 8.2)
    p.node(36, 235, 145, 52, "API routes: auth, Zod, limits", GREEN_LIGHT, GREEN, 8.0)
    p.node(235, 405, 165, 52, "Neon: brand_profiles\nchat history + artifacts", (1, .98, .93), ORANGE, 8.0)
    p.node(235, 320, 165, 52, "brain.md\nstatic product handbook", (1, .98, .93), ORANGE, 8.2)
    p.node(235, 235, 165, 52, "Brief plan + renderState\npending brief + usage", (1, .98, .93), ORANGE, 7.8)
    p.node(440, 405, 165, 52, "Claude Sonnet / Haiku\nOpenRouter", BLUE_LIGHT, (0.34, .38, .48), 8.2)
    p.node(440, 320, 165, 52, "Ideogram 4.0 Turbo\ngenerate / remix", BLUE_LIGHT, (0.34, .38, .48), 8.2)
    p.node(440, 235, 165, 52, "Copy, vision, parser,\ninterpreter, classifier", BLUE_LIGHT, (0.34, .38, .48), 7.8)
    p.node(654, 405, 150, 52, "Sharp + napi canvas\ntext / logo / screenshot", ORANGE_LIGHT, ORANGE, 7.8)
    p.node(654, 320, 150, 52, "Vercel Blob or\nlocal generated/", ORANGE_LIGHT, ORANGE, 8.0)
    p.node(654, 235, 150, 52, "JSON response +\nLibrary / chat image", GREEN_LIGHT, GREEN, 8.0)
    # arrows / connectors
    for a, b in [((108,405),(108,372)), ((108,320),(108,287)), ((181,261),(235,431)), ((400,431),(440,431)), ((400,346),(440,346)), ((400,261),(440,261)), ((605,346),(654,431)), ((605,346),(654,346)), ((729,405),(729,372)), ((729,320),(729,287))]:
        p.line(a[0], a[1], b[0], b[1], GREEN, 1.4)
    p.text(36, 170, "Key distinction", 9, "F2", ORANGE)
    add_wrapped(p, 36, 154, "The active ad engine generally asks Ideogram for a text-free background. Sharp/canvas owns final copy placement. Screenshot ads use a flat Sharp brand field and skip Ideogram in the current path.", 765, 9.2, "F1", INK, 12)
    p.text(36, 91, "Memory is not vector RAG", 9, "F2", ORANGE)
    add_wrapped(p, 36, 75, "brain.md is static prompt context; brand_profiles and chat/artifact tables are relational memory; there is no embedding or similarity-search node.", 765, 9.2, "F1", INK, 12)


def mind_map_page(pdf: PDF) -> None:
    p = pdf.page(842, 595, "Mind map")
    p.text(36, 548, "Mind map - what Stratège contains", 20, "F2", INK)
    p.text(36, 528, "Product surface, memory, AI, image flow, operations, and the next plan", 9, "F1", MUTED)
    cx, cy = 421, 296
    p.node(cx - 78, cy - 27, 156, 54, "STRATEGE\nfounder strategy desk", GREEN, GREEN, 10, (1, 1, 1))
    branches = [
        ("Product", 60, 452, 148, 44, GREEN_LIGHT, GREEN),
        ("Memory / RAG truth", 60, 365, 148, 44, (1, .98, .93), ORANGE),
        ("AI system", 60, 278, 148, 44, BLUE_LIGHT, (0.34, .38, .48)),
        ("Image flow", 634, 452, 148, 44, ORANGE_LIGHT, ORANGE),
        ("Data + operations", 634, 365, 148, 44, (1, .98, .93), ORANGE),
        ("Next plan", 634, 278, 148, 44, GREEN_LIGHT, GREEN),
    ]
    for label, x, y, w, h, fill, stroke in branches:
        p.node(x, y, w, h, label, fill, stroke, 8.3)
        if x < cx:
            p.line(x + w, y + h / 2, cx - 78, cy, stroke, 1.2)
        else:
            p.line(cx + 78, cy, x, y + h / 2, stroke, 1.2)
    # child detail strips
    details = [
        ("Chat | Studio | Brand | Library | Campaigns", 42, 405, 184, 30),
        ("brand_profiles | chats | voice | brain.md\nNo embeddings / vector DB", 42, 318, 184, 34),
        ("Claude Sonnet/Haiku\nIdeogram + Sharp/canvas", 42, 231, 184, 34),
        ("Plan -> parse/merge -> prompt\nbackground -> deterministic text", 616, 405, 184, 34),
        ("Neon | Blob | auth | usage\nsecurity | events | PostHog", 616, 318, 184, 34),
        ("Unify legacy paths\ntransparent editable memory\nbilling + global limits", 616, 231, 184, 42),
    ]
    for label, x, y, w, h in details:
        p.node(x, y, w, h, label, PAPER, RULE, 7.0)
    p.text(266, 91, "Separate editable Mermaid source: docs/stratege-mind-map.mmd", 8.5, "F4", MUTED)


def rag_page(pdf: PDF) -> None:
    p = pdf.page(595, 842, "Memory / RAG")
    y = 780
    p.text(46, y, "Memory: the exact answer", 23, "F2", INK)
    y -= 30
    p.rect(46, y - 116, 503, 116, ORANGE_LIGHT, ORANGE, 1.0)
    p.text(64, y - 27, "NOT CONVENTIONAL VECTOR RAG", 10, "F2", ORANGE)
    add_wrapped(p, 64, y - 49, "There is no embedding model, vector index, similarity search, chunk retrieval, or citation layer in the checked-out code.", 468, 12, "F2", INK, 16)
    y -= 150
    p.text(46, y, "What the app actually uses", 14, "F2", INK)
    y -= 25
    rows = [
        ("brain.md", "Static product knowledge. Read once per server instance, capped at 60k chars, appended to ordinary chat system prompt."),
        ("brand_profiles", "User-owned structured brand memory. Loaded from Neon per request and passed into chat, brief, copy, and image decisions."),
        ("chats / messages", "Conversation replay. Stored in Neon; the browser reloads history and sends it back on the next chat request."),
        ("pending_brief / renderState", "Structured workflow state: unanswered mode/color, image background URL, copy, mood, archetype, logo and pending edits."),
        ("voice_profiles", "Founder voice samples used by the build-in-public post generator; not vector retrieval."),
    ]
    for title, body in rows:
        p.rect(46, y - 57, 503, 57, PAPER, RULE, .6)
        p.text(60, y - 18, title, 8.7, "F2", GREEN)
        add_wrapped(p, 172, y - 17, body, 360, 8.4, "F1", INK, 10.5)
        y -= 64
    y -= 11
    p.text(46, y, "If you want true RAG later", 14, "F2", INK)
    y -= 24
    for b in [
        "Keep brain.md as static product documentation, separate from private user memory.",
        "Add user-editable memory_items with source, timestamp, confidence, and visibility.",
        "Add embeddings/pgvector only for a scoped retrieval use case and retrieve a small top-k set.",
        "Show the user why a memory was used instead of silently injecting unrelated history.",
    ]:
        y = add_bullet(p, 54, y, b, 470, 0, 9.2)


def render_markdown(pdf: PDF) -> None:
    lines = REPORT.read_text(encoding="utf-8").splitlines()
    # Start after the title/metadata block; the cover and overview already carry it.
    try:
        start = next(i for i, line in enumerate(lines) if line.startswith("## 1."))
    except StopIteration:
        start = 0
    lines = lines[start:]
    p = pdf.page(595, 842, "Dossier")
    y = 780
    current_section = "Dossier"
    in_code = False
    code_lines: list[str] = []

    def new_page(section: str):
        nonlocal p, y, current_section
        p = pdf.page(595, 842, section)
        y = 780
        current_section = section

    def need(amount: float, section: str = "Dossier"):
        nonlocal p, y
        if y - amount < 55:
            new_page(section)

    def flush_code():
        nonlocal y, code_lines
        if not code_lines:
            return
        need(min(80, len(code_lines) * 8 + 18), current_section)
        p.rect(46, y - min(74, len(code_lines) * 8 + 12), 503, min(74, len(code_lines) * 8 + 12), CANVAS, RULE, .4)
        yy = y - 10
        for line in code_lines[:9]:
            for wrapped in wrap(line, 6.7, 488):
                p.text(53, yy, wrapped, 6.7, "F4", INK)
                yy -= 8
        y -= min(74, len(code_lines) * 8 + 18)
        code_lines = []

    for raw in lines:
        line = raw.rstrip()
        if line.strip().startswith("```"):
            if in_code:
                in_code = False
                flush_code()
            else:
                in_code = True
            continue
        if in_code:
            code_lines.append(line)
            continue
        if not line.strip():
            y -= 7
            need(1, current_section)
            continue
        if line.startswith("## "):
            title = line[3:].strip()
            new_page(title)
            p.text(46, y, title, 21, "F2", INK)
            y -= 32
            continue
        if line.startswith("### "):
            title = line[4:].strip()
            need(42, current_section)
            p.text(46, y, title, 13.5, "F2", GREEN)
            y -= 20
            continue
        if line.startswith("#### "):
            title = line[5:].strip()
            need(32, current_section)
            p.text(46, y, title, 11.5, "F2", ORANGE)
            y -= 17
            continue
        if line.startswith("---"):
            need(14, current_section)
            p.line(46, y, 549, y, RULE, .6)
            y -= 12
            continue
        if line.startswith(">"):
            need(36, current_section)
            y = add_wrapped(p, 58, y, line.lstrip("> "), 465, 8.8, "F3", MUTED, 12) - 6
            continue
        if re.match(r"^\s*\|", line):
            if re.match(r"^\s*\|?\s*:?-{2,}", line):
                continue
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            value = " | ".join(cells)
            need(20, current_section)
            y = add_wrapped(p, 52, y, value, 490, 7.6, "F1", INK, 9.5) - 2
            continue
        bullet = re.match(r"^(\s*)[-*]\s+(.*)$", line)
        numbered = re.match(r"^\s*(\d+\.)\s+(.*)$", line)
        if bullet:
            level = min(2, len(bullet.group(1)) // 2)
            need(28, current_section)
            y = add_bullet(p, 52, y, bullet.group(2), 490, level, 8.9)
            continue
        if numbered:
            need(28, current_section)
            p.text(52, y, numbered.group(1), 8.9, "F2", GREEN)
            y = add_wrapped(p, 70, y, numbered.group(2), 472, 8.9, "F1", INK, 12) - 3
            continue
        # Paragraph, including bold markers rendered as plain text in PDF.
        value = re.sub(r"\*\*(.*?)\*\*", r"\1", line)
        value = re.sub(r"`([^`]+)`", r"\1", value)
        need(30, current_section)
        y = add_wrapped(p, 46, y, value, 503, 9.0, "F1", INK, 12.2) - 3
    if in_code:
        flush_code()


def esc_xml(value: str) -> str:
    return html.escape(value, quote=True)


def svg_text(x: float, y: float, lines: list[str], size=14, fill="#171713", weight="400", anchor="start") -> str:
    out = []
    for i, line in enumerate(lines):
        out.append(f'<text x="{x}" y="{y + i * size * 1.28}" font-family="Inter,Arial,sans-serif" font-size="{size}px" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}">{esc_xml(line)}</text>')
    return "\n".join(out)


def svg_node(x, y, w, h, lines, fill="#e7f4ee", stroke="#064b39", fs=16, rx=12, text_fill="#171713"):
    if isinstance(lines, str):
        lines = lines.split("\n")
    total = len(lines) * fs * 1.28
    ty = y + (h - total) / 2 + fs
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>\n'
            + svg_text(x + w / 2, ty, lines, fs, text_fill, "600", "middle"))


def svg_arrow(x1, y1, x2, y2, color="#064b39", dashed=False):
    dash = ' stroke-dasharray="8 6"' if dashed else ""
    return f'<path d="M{x1},{y1} L{x2},{y2}" fill="none" stroke="{color}" stroke-width="2.5"{dash} marker-end="url(#arrow)"/>'


def write_architecture_svg():
    s = ['<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">',
         '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#064b39"/></marker></defs>',
         '<rect width="1600" height="1000" fill="#fbfaf6"/>',
         '<rect x="0" y="0" width="1600" height="115" fill="#064b39"/>',
         svg_text(64, 58, ["STRATEGE / ACTIVE ARCHITECTURE"], 20, "#ffffff", "700"),
         svg_text(64, 90, ["Code-verified 2026-09-09 - text-free image background + deterministic render"], 15, "#d9eee5", "400"),
         svg_text(64, 154, ["BROWSER + APP"], 13, "#706d65", "700"),
         svg_text(410, 154, ["MEMORY + ROUTES"], 13, "#706d65", "700"),
         svg_text(820, 154, ["AI PROVIDERS"], 13, "#706d65", "700"),
         svg_text(1210, 154, ["RENDER + OUTPUT"], 13, "#706d65", "700"),
    ]
    nodes = [
        (64, 210, 260, 86, ["Founder browser"], "#f5f1e8", "#064b39", 18),
        (64, 360, 260, 86, ["Next.js pages + React UI"], "#e7f4ee", "#064b39", 17),
        (64, 510, 260, 86, ["API routes", "auth + Zod + limits"], "#e7f4ee", "#064b39", 16),
        (410, 205, 320, 98, ["Neon Postgres", "brand, chats, assets, outputs"], "#fffaf1", "#c58a4d", 16),
        (410, 355, 320, 98, ["brain.md", "static product handbook"], "#fffaf1", "#c58a4d", 16),
        (410, 505, 320, 98, ["Brief + render state", "pending brief + usage"], "#fffaf1", "#c58a4d", 16),
        (820, 205, 320, 98, ["Claude via OpenRouter", "Sonnet 4.5 + Haiku 4.5"], "#eef1f7", "#556070", 16),
        (820, 355, 320, 98, ["Ideogram 4.0 Turbo", "generate / remix"], "#eef1f7", "#556070", 16),
        (820, 505, 320, 98, ["Copy, vision, parser,", "interpreter, classifier"], "#eef1f7", "#556070", 16),
        (1210, 205, 320, 98, ["Sharp + napi canvas", "text / logo / screenshot"], "#fff0e8", "#e8793b", 16),
        (1210, 355, 320, 98, ["Vercel Blob", "or local generated/"], "#fff0e8", "#e8793b", 16),
        (1210, 505, 320, 98, ["JSON response", "Library + chat image"], "#e7f4ee", "#064b39", 16),
    ]
    for n in nodes: s.append(svg_node(*n))
    s += [svg_arrow(194, 296, 194, 360), svg_arrow(194, 446, 194, 510),
          svg_arrow(324, 553, 410, 254), svg_arrow(730, 254, 820, 254),
          svg_arrow(730, 404, 820, 404), svg_arrow(730, 554, 820, 554),
          svg_arrow(1140, 404, 1210, 254), svg_arrow(1140, 404, 1210, 404),
          svg_arrow(1370, 303, 1370, 355), svg_arrow(1370, 453, 1370, 505),
          svg_arrow(730, 404, 820, 254, "#c58a4d", True),
          svg_text(64, 730, ["Important distinction"], 16, "#e8793b", "700"),
          svg_text(64, 760, ["The active ad engine normally asks Ideogram for a text-free background."], 15, "#171713", "400"),
          svg_text(64, 787, ["Sharp/canvas owns copy placement; screenshot ads currently use a flat Sharp field and skip Ideogram."], 15, "#171713", "400"),
          svg_text(64, 850, ["Memory is relational + prompt-injected, not vector RAG: no embeddings, vector DB, or similarity search."], 15, "#064b39", "600"),
          '</svg>']
    ARCH_SVG.write_text("\n".join(s), encoding="utf-8")


def write_mind_svg():
    s = ['<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">',
         '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#064b39"/></marker></defs>',
         '<rect width="1600" height="1000" fill="#fbfaf6"/>',
         '<rect x="0" y="0" width="1600" height="115" fill="#064b39"/>',
         svg_text(64, 58, ["STRATEGE / MIND MAP"], 20, "#ffffff", "700"),
         svg_text(64, 90, ["Product, memory, AI, image flow, operations, and next plan"], 15, "#d9eee5", "400"),
    ]
    cx, cy = 800, 500
    s.append(svg_node(650, 455, 300, 90, ["STRATEGE", "founder strategy desk"], "#064b39", "#064b39", 22, 12, "#ffffff"))
    branches = [
        ("Product", 90, 210, "#e7f4ee", "#064b39", ["Chat | Studio | Brand | Library", "Campaigns | Posts"]),
        ("Memory / RAG truth", 90, 430, "#fffaf1", "#c58a4d", ["brand_profiles | chats | voice", "brain.md | no vector RAG"]),
        ("AI system", 90, 650, "#eef1f7", "#556070", ["Claude Sonnet/Haiku", "Ideogram + Sharp/canvas"]),
        ("Image flow", 1160, 210, "#fff0e8", "#e8793b", ["Plan -> parse/merge -> prompt", "background -> final text"]),
        ("Data + operations", 1160, 430, "#fffaf1", "#c58a4d", ["Neon | Blob | auth | usage", "security | events | PostHog"]),
        ("Next plan", 1160, 650, "#e7f4ee", "#064b39", ["Unify legacy paths", "transparent memory | billing"]),
    ]
    for title, x, y, fill, stroke, details in branches:
        s.append(svg_node(x, y, 350, 120, [title] + details, fill, stroke, 17))
        if x < cx:
            s.append(svg_arrow(x + 350, y + 60, 650, cy, stroke))
        else:
            s.append(svg_arrow(950, cy, x, y + 60, stroke))
    s += [svg_text(64, 875, ["Editable source: docs/stratege-mind-map.mmd"], 14, "#706d65", "400"), '</svg>']
    MIND_SVG.write_text("\n".join(s), encoding="utf-8")


def build_pdf():
    pdf = PDF()
    cover(pdf)
    overview(pdf)
    architecture_page(pdf)
    mind_map_page(pdf)
    rag_page(pdf)
    render_markdown(pdf)
    pdf.write(PDF_OUT)


if __name__ == "__main__":
    DOCS.mkdir(parents=True, exist_ok=True)
    write_architecture_svg()
    write_mind_svg()
    build_pdf()
    print(f"wrote {PDF_OUT}")
    print(f"wrote {ARCH_SVG}")
    print(f"wrote {MIND_SVG}")
