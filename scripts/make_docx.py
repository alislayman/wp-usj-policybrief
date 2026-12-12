#!/usr/bin/env python3
"""يولّد ملفَّي Word من صفحتَي الموقع: المقترح (proposal.html) ودليل المقابلتين (interviews.html).

الاستخدام (من جذر المستودع):
    python3 scripts/make_docx.py

المخرجات:
    assets/files/proposal-v2.docx
    assets/files/interview-guide.docx

المتطلبات: python-docx و beautifulsoup4 و PyYAML
    pip install python-docx beautifulsoup4 pyyaml

ملاحظة: نص ورقة السياسات غير محفوظ في المستودع بصيغة مقروءة (هو مشفَّر بكلمة مرور خاصة)،
ويُنزَّل ملف Word الخاص به من صفحة الورقة نفسها بعد فتحها. الدالة build_brief تعمل فقط إذا
وُضعت نسخة مقروءة باسم brief.md في جذر المستودع على جهازك، ولا يجوز رفع هذا الملف.
"""
import re
import sys
from pathlib import Path

import yaml
from bs4 import BeautifulSoup, NavigableString
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
FONT = "Arial"
ACCENT = RGBColor(0x7A, 0x2A, 0x0D)


def front_matter(path):
    text = path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    return yaml.safe_load(m.group(1)), m.group(2)


def set_rtl(par, align="both"):
    ppr = par._p.get_or_add_pPr()
    bidi = OxmlElement("w:bidi")
    ppr.append(bidi)
    jc = OxmlElement("w:jc")
    jc.set(qn("w:val"), align)
    ppr.append(jc)


def add_run(par, text, size, bold=False, color=None, italic=False):
    run = par.add_run(text)
    run.bold = bold
    run.italic = italic
    run.font.size = Pt(size)
    run.font.name = FONT
    if color is not None:
        run.font.color.rgb = color
    rpr = run._r.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.append(fonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs"):
        fonts.set(qn(attr), FONT)
    szcs = OxmlElement("w:szCs")
    szcs.set(qn("w:val"), str(int(size * 2)))
    rpr.append(szcs)
    if bold:
        rpr.append(OxmlElement("w:bCs"))
    rpr.append(OxmlElement("w:rtl"))
    return run


def para(doc, size, align="both", after=4, before=0, line=1.08, indent=None, keep=False):
    p = doc.add_paragraph()
    set_rtl(p, align)
    fmt = p.paragraph_format
    fmt.space_after = Pt(after)
    fmt.space_before = Pt(before)
    fmt.line_spacing = line
    if indent:
        fmt.right_indent = Cm(0)
        ppr = p._p.get_or_add_pPr()
        ind = OxmlElement("w:ind")
        ind.set(qn("w:start"), str(int(indent * 567)))
        ind.set(qn("w:hanging"), str(int(indent * 567)))
        ppr.append(ind)
    if keep:
        fmt.keep_with_next = True
    return p


def inline(par, node, size, bold=False):
    """يكتب محتوى عنصر HTML داخل فقرة مع الحفاظ على الخط العريض."""
    for child in node.children:
        if isinstance(child, NavigableString):
            text = re.sub(r"\s+", " ", str(child))
            if text:
                add_run(par, text, size, bold=bold)
        elif child.name in ("strong", "b"):
            inline(par, child, size, bold=True)
        elif child.name == "br":
            par.add_run().add_break()
        elif child.name == "sup":
            continue
        else:
            inline(par, child, size, bold=bold)


def new_doc(margin_cm):
    doc = Document()
    doc.core_properties.author = "فريق ورقة السياسات"
    doc.core_properties.title = "أما آن أوان تحريم الفوسفور الأبيض؟"
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(margin_cm)
    sec.top_margin = sec.bottom_margin = Cm(margin_cm)
    sectpr = sec._sectPr
    sectpr.append(OxmlElement("w:bidi"))
    style = doc.styles["Normal"]
    style.font.name = FONT
    style.font.size = Pt(10)
    return doc


def build_proposal():
    fm, body = front_matter(ROOT / "proposal.html")
    soup = BeautifulSoup(body, "html.parser")
    size = 11
    doc = new_doc(1.8)

    p = para(doc, 9, "center", after=0)
    add_run(p, "نموذج مقترح ورقة سياسات · سلسلة «الحرب على المناخ»", 9, color=RGBColor(0x55, 0x55, 0x55))
    p = para(doc, 9, "center", after=3)
    add_run(p, fm["genre"], 9, color=RGBColor(0x55, 0x55, 0x55))
    p = para(doc, 13, "center", after=5)
    add_run(p, fm["doc_title"], 14, bold=True)

    for field in soup.select("div.field"):
        label = field.select_one(".field__label").get_text(strip=True)
        first = True
        for el in field.find_all(["p", "ol"], recursive=False):
            if el.name == "p":
                p = para(doc, size, after=3)
                if first:
                    add_run(p, label + ": ", size, bold=True, color=ACCENT)
                inline(p, el, size)
            else:
                if first:
                    p = para(doc, size, "left", after=1, keep=True)
                    add_run(p, label, size, bold=True, color=ACCENT)
                items = el.find_all("li", recursive=False)
                for i, li in enumerate(items, 1):
                    p = para(doc, size, after=3 if i == len(items) else 1, indent=0.5)
                    add_run(p, f"{i}. ", size, bold=True)
                    inline(p, li, size)
            first = False

    out = ROOT / "assets" / "files" / "proposal-v2.docx"
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out)
    return out


def build_guide():
    """دليل المقابلتين: عناوين وفقرات وقوائم. الأسئلة مرقّمة كما في الصفحة (الخاصية start)."""
    fm, body = front_matter(ROOT / "interviews.html")
    soup = BeautifulSoup(body, "html.parser")
    size = 11
    doc = new_doc(2)
    grey = RGBColor(0x55, 0x55, 0x55)

    p = para(doc, 9.5, "center", after=0)
    add_run(p, fm["series"], 9.5, color=grey)
    p = para(doc, 15, "center", after=2, line=1.2)
    add_run(p, fm["doc_title"], 15, bold=True)
    p = para(doc, 10.5, "center", after=0)
    add_run(p, fm["subtitle"], 10.5)
    p = para(doc, 9.5, "center", after=8)
    status = {"draft": "مسودة", "review": "قيد المراجعة", "final": "نسخة نهائية"}.get(fm.get("status"), "")
    add_run(p, f"{status} · الإصدار {fm['version']} · {fm['updated']}", 9.5, color=grey)

    for el in soup.children:
        if isinstance(el, NavigableString):
            continue
        if el.name == "h2":
            p = para(doc, 13, "left", after=3, before=10, keep=True)
            add_run(p, el.get_text(strip=True), 13, bold=True, color=ACCENT)
        elif el.name == "h3":
            p = para(doc, 11.5, "left", after=2, before=6, keep=True)
            add_run(p, el.get_text(strip=True), 11.5, bold=True)
        elif el.name == "p":
            p = para(doc, size, after=4, line=1.2)
            inline(p, el, size)
        elif el.name in ("ol", "ul"):
            start = int(el.get("start", 1))
            for i, li in enumerate(el.find_all("li", recursive=False)):
                p = para(doc, size, after=4, line=1.2, indent=0.7)
                add_run(p, f"{start + i}. " if el.name == "ol" else "• ", size, bold=True)
                key = li.find("span", class_="lvl")
                if key is not None and el.name == "ol":
                    key.extract()
                    add_run(p, "أساسي: ", size, bold=True, color=ACCENT)
                inline(p, li, size)

    out = ROOT / "assets" / "files" / "interview-guide.docx"
    doc.save(out)
    return out


def build_brief():
    import markdown

    fm, body = front_matter(ROOT / "brief.md")
    body = re.sub(r"\{%.*?%\}", "", body, flags=re.S)
    body = re.sub(r"\{\{\s*'([^']*)'\s*\|\s*relative_url\s*\}\}", r"https://alislayman.github.io/wp-usj-policybrief\1", body)
    body = re.sub(r"\{:[^}]*\}", "", body)
    html = markdown.markdown(body, extensions=["tables", "md_in_html"])
    soup = BeautifulSoup(html, "html.parser")
    for el in soup.select(".no-print, .doc-note"):
        el.decompose()
    size = 11
    doc = new_doc(2.2)

    grey = RGBColor(0x55, 0x55, 0x55)
    p = para(doc, 10, "center", after=0)
    add_run(p, fm["series"], 10, color=grey)
    p = para(doc, 10, "center", after=4)
    add_run(p, fm["genre"], 10, bold=True, color=ACCENT)
    p = para(doc, 16, "center", after=4, line=1.2)
    add_run(p, fm["doc_title"], 16, bold=True)
    p = para(doc, 10.5, "center", after=0)
    add_run(p, "إعداد: " + fm["authors"], 10.5)
    p = para(doc, 10, "center", after=10)
    status = {"draft": "مسودة", "review": "قيد المراجعة", "final": "نسخة نهائية"}.get(fm.get("status"), "")
    add_run(p, f"{fm['year']} · {status} · الإصدار {fm['version']}", 10, color=grey)

    def walk(container):
        for el in container.children:
            if isinstance(el, NavigableString):
                continue
            if el.name in ("div", "section", "figure"):
                walk(el)
            elif el.name == "h2":
                p = para(doc, 12.5, "left", after=3, before=9, keep=True)
                add_run(p, el.get_text(strip=True), 12.5, bold=True, color=ACCENT)
            elif el.name == "h3":
                p = para(doc, 11.5, "left", after=2, before=6, keep=True)
                add_run(p, el.get_text(strip=True), 11.5, bold=True)
            elif el.name in ("p", "figcaption"):
                if not el.get_text(strip=True):
                    continue
                small = "fig__source" in (el.get("class") or [])
                p = para(doc, 9 if small else size, after=6, line=1.3)
                inline(p, el, 9 if small else size, bold=(el.name == "figcaption"))
            elif el.name in ("ol", "ul"):
                refs = "refs" in (el.get("class") or [])
                items = el.find_all("li", recursive=False)
                for i, li in enumerate(items, 1):
                    fs = 9.5 if refs else size
                    p = para(doc, fs, "left" if refs else "both", after=4, line=1.25, indent=0.6)
                    if not refs:
                        add_run(p, f"{i}. " if el.name == "ol" else "• ", fs, bold=True)
                    for sub in li.children:
                        if isinstance(sub, NavigableString):
                            t = re.sub(r"\s+", " ", str(sub))
                            if t.strip():
                                add_run(p, t, fs)
                        elif sub.name == "p":
                            inline(p, sub, fs)
                            add_run(p, " ", fs)
                        else:
                            inline(p, BeautifulSoup(str(sub), "html.parser"), fs)
            elif el.name == "table":
                rows = el.find_all("tr")
                ncols = max(len(r.find_all(["th", "td"])) for r in rows)
                table = doc.add_table(rows=len(rows), cols=ncols)
                table.style = "Table Grid"
                tblpr = table._tbl.tblPr
                tblpr.append(OxmlElement("w:bidiVisual"))
                for ri, r in enumerate(rows):
                    for ci, c in enumerate(r.find_all(["th", "td"])):
                        cell = table.cell(ri, ci)
                        cp = cell.paragraphs[0]
                        set_rtl(cp, "left")
                        cp.paragraph_format.space_after = Pt(1)
                        add_run(cp, c.get_text(" ", strip=True), 9, bold=(c.name == "th"))
                doc.add_paragraph().paragraph_format.space_after = Pt(2)

    walk(soup)
    out = ROOT / "assets" / "files" / "policy-brief-draft.docx"
    doc.save(out)
    return out


if __name__ == "__main__":
    print("written:", build_proposal())
    print("written:", build_guide())
    if (ROOT / "brief.md").exists():
        try:
            print("written:", build_brief())
        except ModuleNotFoundError as err:
            sys.exit(f"missing module: {err}")
