"""Rebuild the A4 cards and the self-contained on-screen QR viewer.

    python -m pip install -r tools/requirements.txt
    python tools/markers.py

Uses installed Windows fonts or the DejaVu font family on Linux. The PDF embeds
the necessary font subsets. Scanning a printed marker does not require fonts.
"""

import json
import os
from itertools import groupby
from pathlib import Path

import arabic_reshaper
import qrcode
from bidi.algorithm import get_display
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "web" / "public"
OUT = PUBLIC / "markers.pdf"
PAGE_W, PAGE_H = A4
NAVY = "#10243D"
AMBER = "#936316"
GOLD = "#D3A34F"
SLATE = "#435568"
GUIDE = "#9CABB9"
MARGIN, TOP, BOTTOM = 25, 112, 56
CARD_W = (PAGE_W - 2 * MARGIN) / 2
CARD_H = (PAGE_H - TOP - BOTTOM) / 4


def register_fonts():
    windows = Path(os.getenv("WINDIR", "C:/Windows")) / "Fonts"
    dejavu = Path("/usr/share/fonts/truetype/dejavu")
    for alias, win, linux in (
        ("Heading", "georgia.ttf", "DejaVuSerif.ttf"),
        ("Text", "arial.ttf", "DejaVuSans.ttf"),
        ("Strong", "arialbd.ttf", "DejaVuSans-Bold.ttf"),
        ("Arabic", "tahoma.ttf", "DejaVuSans.ttf"),
        ("ArabicStrong", "tahomabd.ttf", "DejaVuSans-Bold.ttf"),
    ):
        file = windows / win
        if not file.is_file():
            file = dejavu / linux
        if not file.is_file():
            raise FileNotFoundError(f"Install {win} or the DejaVu fonts to build the sheet.")
        pdfmetrics.registerFont(TTFont(alias, str(file)))


def label(doc, text, x, y, font, size, color=NAVY, width=None, align="left"):
    if font.startswith("Arabic"):
        text = get_display(arabic_reshaper.reshape(text))
    if width is not None:
        size = min(size, size * width / pdfmetrics.stringWidth(text, font, size))
    doc.setFont(font, size)
    doc.setFillColor(HexColor(color))
    draw = {"left": doc.drawString, "center": doc.drawCentredString, "right": doc.drawRightString}
    draw[align](x, y, text)


def matrix_for(key):
    code = qrcode.QRCode(version=2, error_correction=qrcode.constants.ERROR_CORRECT_M, border=4)
    code.add_data(f"GEMQUEST:1:{key}")
    code.make(fit=True)
    return code.get_matrix()


def svg_path(matrix):
    """Make horizontal runs of black modules. Keep the same quiet zone as the PDF."""
    runs = []
    for y, row in enumerate(matrix):
        x = 0
        for black, group in groupby(row):
            length = len(list(group))
            if black:
                runs.append(f"M{x} {y}h{length}v1h-{length}z")
            x += length
    return "".join(runs)


def qr(doc, x, y, side, matrix):
    pitch = side / len(matrix)
    doc.setFillColorRGB(0, 0, 0)
    path = doc.beginPath()
    for row, modules in enumerate(reversed(matrix)):
        for col, black in enumerate(modules):
            if black:
                path.rect(x + col * pitch, y + row * pitch, pitch, pitch)
    doc.drawPath(path, fill=1, stroke=0)


def card(doc, item, index, number, matrix, accent):
    doc.saveState()
    doc.translate(MARGIN + (index % 2) * CARD_W, PAGE_H - TOP - (1 + index // 2) * CARD_H)
    mid_y = CARD_H / 2
    qr(doc, 3, mid_y - 59, 118, matrix)
    mid_x = (CARD_W + 108) / 2
    label(doc, f"G E M   Q U E S T    /    {number:02d}", mid_x, mid_y + 50,
          "Strong", 8.5, accent, align="center")
    for key, lang, offset, font, size, color in (
        ("name", "en", 23, "Heading", 14.0, NAVY),
        ("name", "ar", 2, "ArabicStrong", 12.5, NAVY),
        ("location", "en", -35, "Text", 9.7, SLATE),
        ("location", "ar", -51, "Arabic", 10.0, SLATE),
    ):
        label(doc, item[key][lang], mid_x, mid_y + offset, font, size, color, 144, "center")
    doc.setStrokeColor(HexColor(GOLD))
    doc.setLineWidth(0.75)
    doc.line(mid_x - 24, mid_y - 16, mid_x + 24, mid_y - 16)
    doc.restoreState()


def draw_page(doc, sheet, page, total, accent):
    right = PAGE_W - MARGIN
    doc.bookmarkPage(f"sheet-{page}")
    doc.addOutlineEntry(sheet["title"]["en"], f"sheet-{page}")
    doc.drawImage(str(PUBLIC / "icon-192.png"), MARGIN, PAGE_H - 68, 43, 43, mask="auto")
    label(doc, "G E M    Q U E S T", MARGIN + 55, PAGE_H - 35, "Strong", 9, accent)
    label(doc, "Demo markers", MARGIN + 54, PAGE_H - 63, "Heading", 23)
    label(doc, "رموز التجربة", right, PAGE_H - 61, "ArabicStrong", 20, align="right")
    label(doc, sheet["title"]["ar"], right, PAGE_H - 35, "ArabicStrong", 10, accent, 180, "right")
    doc.setFillColor(HexColor(accent))
    doc.roundRect(PAGE_W/2-25, PAGE_H-63, 50, 21, 10, stroke=0, fill=1)
    label(doc, f"{page:02d} / {total:02d}", PAGE_W/2, PAGE_H-56, "Strong", 9, "#FFFFFF", align="center")
    doc.setLineWidth(1)
    doc.setStrokeColor(HexColor(GOLD))
    doc.line(MARGIN, PAGE_H - 78, right, PAGE_H - 78)
    label(doc, sheet["title"]["en"], MARGIN, PAGE_H - 98, "Strong", 11, accent, CARD_W - 7)
    label(doc, "افتح الماسح في التطبيق وامسح رمز المحطة.",
          right, PAGE_H - 98, "Arabic", 10, NAVY, CARD_W - 7, "right")
    doc.setStrokeColor(HexColor(GUIDE))
    doc.setLineWidth(0.55)
    doc.setDash(2.5, 2.5)
    for row in range(5):
        y = PAGE_H - TOP - row * CARD_H
        doc.line(MARGIN, y, right, y)
    for col in range(3):
        x = MARGIN + col * CARD_W
        doc.line(x, BOTTOM, x, PAGE_H - TOP)
    doc.setDash()
    label(doc, "Cut on the dotted lines. Scan one card at a time.",
          MARGIN, 30, "Text", 9.5, SLATE, CARD_W - 7)
    label(doc, "قصّ البطاقات على الخطوط المتقطعة وامسح كل رمز على حدة.",
          right, 30, "Arabic", 9.5, SLATE, CARD_W - 7, "right")


def build():
    register_fonts()
    entries = json.loads((ROOT / "server" / "content.json").read_text(encoding="utf-8"))
    sheets = json.loads((ROOT / "server" / "marker_sheets.json").read_text(encoding="utf-8"))
    items = {item["id"]: item for item in entries}
    if (not sheets or len(items) != len(entries)
            or any(not 1 <= len(sheet["ids"]) <= 8 for sheet in sheets)
            or [key for sheet in sheets for key in sheet["ids"]] != list(items)):
        raise ValueError("Every exhibit needs one matching card, in catalogue order.")
    doc = Canvas(str(OUT), pagesize=A4, invariant=1, pageCompression=1)
    doc.setTitle("GEM Quest | Demo markers")
    doc.setAuthor("GEM Quest")
    deck = []
    colors = [AMBER, "#915129", "#23566F", "#12685F"]
    for page, sheet in enumerate(sheets, 1):
        accent = colors[(page-1) % len(colors)]
        draw_page(doc, sheet, page, len(sheets), accent)
        for slot, key in enumerate(sheet["ids"]):
            item = items[key]
            matrix = matrix_for(key)
            card(doc, item, slot, len(deck)+1, matrix, accent)
            deck.append(dict(id=key, page=page, name=item["name"], location=item["location"],
                             size=len(matrix), path=svg_path(matrix)))
        doc.showPage()
    doc.save()
    template = Path(__file__).with_name("viewer.html").read_text(encoding="utf-8")
    data = json.dumps({"sheets": sheets, "cards": deck}, ensure_ascii=False, separators=(",", ":"))
    (PUBLIC / "markers.html").write_text(template.replace("/*DATA*/null", data.replace("<", "\\u003c")),
                                          encoding="utf-8")
    print(OUT)


if __name__ == "__main__":
    build()
