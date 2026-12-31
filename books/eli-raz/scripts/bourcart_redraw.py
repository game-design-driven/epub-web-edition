# /// script
# requires-python = ">=3.15"
# dependencies = ["playwright==1.64.1", "Pillow==13.0.0"]
# ///
"""Redraw Bourcart's plan (fig-a36-02) in Hebrew, so that it can be read. The original sketch stays one tab away.

The printed scan is 709 px wide and blurred. Every line is traced by hand on the scan, at twice its size: coordinates below
are pixels of that enlargement. Names, levels and notes are his, translated from German. The readings and the two channels
were checked on 2026-12-31 against a colour scan of the same sheet (Central Zionist Archives, H1\\1050-20, shown at 620 px
in https://baabel.ro/2019/04/max-bourcart-o-figura-aproape-uitata-din-istoria-sionismului/): he underlines "Meerwasser" (sea
water) in blue and "Suesswasser" (fresh water) in red, and draws the channels, lakes and pipes in these colours. Levels +2,
-202, -210, -290, -360, -394 m; falls 204, 210 and 150 m (a corrected digit; -210 to -360 is 150); the horse powers are blank.
Writes: replacements/p292-x1134-redrawn.jpg (the map and the notes, for the EPUB), site/media/old-maps/fig-a36-02-he.webp
(the map alone) and site/map-views/fig-a36-02.json (the notes as text, for the web edition).
Usage: uv run scripts/bourcart_redraw.py
"""
import io
import json
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "replacements" / "p292-x1134-redrawn.jpg"
X0, Y0, W, H = 0, 268, 860, 1000  # The part of the enlargement with the map.

COAST = [(390, 270), (396, 308), (376, 345), (346, 400), (326, 450), (318, 490), (300, 522), (286, 560), (277, 594), (262, 580), (250, 588),
         (244, 606), (240, 640), (226, 690), (212, 750), (190, 820), (166, 875), (150, 910), (125, 946), (95, 980), (58, 1010)]
RIVERS = [
    [(440, 372), (438, 430), (431, 480), (439, 522)], [(468, 395), (452, 430), (445, 522)], [(370, 508), (394, 525), (428, 531)], [(480, 483), (452, 522)],
    [(434, 547), (424, 588)], [(424, 636), (412, 655)],
    [(410, 665), (416, 700), (410, 730), (415, 762), (408, 800), (412, 830), (402, 862), (406, 890), (412, 924)],  # The Jordan.
    [(414, 652), (460, 638), (524, 652), (550, 680), (575, 708), (620, 756), (725, 778)],  # The Yarmouk.
    [(524, 652), (540, 620), (535, 585)], [(550, 680), (605, 668), (636, 630), (668, 592), (735, 580)], [(636, 630), (638, 572), (622, 532)],
    [(634, 638), (810, 668)], [(690, 648), (690, 625)], [(605, 668), (660, 674), (775, 738)], [(575, 708), (570, 748), (541, 800)], [(620, 756), (614, 795)],
    [(260, 1127), (300, 1118), (364, 1110)], [(264, 1137), (292, 1140), (320, 1132)], [(312, 1090), (346, 1115)], [(394, 1122), (400, 1180), (428, 1244)],
    [(410, 1114), (440, 1150), (482, 1190)], [(408, 1086), (440, 1098), (480, 1122)], [(430, 1108), (452, 1120)]]
KINNERET = [(398, 594), (420, 588), (440, 598), (437, 616), (424, 637), (408, 616)]
DEAD_SEA = [(392, 924), (412, 920), (440, 924), (440, 952), (424, 980), (422, 1024), (417, 1060), (406, 1056), (402, 1034), (392, 1048), (392, 1076),
            (408, 1088), (408, 1112), (388, 1120), (370, 1108), (364, 1086), (376, 1056), (380, 1024), (378, 976), (388, 948)]
RAISED = [(392, 903), (436, 900), (450, 928), (445, 972), (437, 1008), (430, 1052), (424, 1090), (416, 1124), (392, 1160), (364, 1160), (350, 1132),
          (348, 1076), (360, 1016), (364, 980), (372, 950), (376, 914)]
SEA_CANAL = [(402, 655), (390, 682), (385, 724), (387, 772), (388, 811), (380, 849), (374, 903)]  # From the tunnel to power station 3.
OUTLET = [(374, 903), (419, 903)]  # From power station 3 to the end of the Jordan.
FRESH_CANAL = [(424, 636), (414, 656), (404, 678), (400, 724), (402, 772), (402, 811), (394, 852), (388, 893)]
# Pumping station with its reservoir, its joint with the canal, and the lines that spread from it, as he drew them.
STATIONS = [
    ((326, 660), (404, 672), [(276, 644, 308, 650), (266, 684, 306, 667), (290, 728, 311, 686), (314, 704, 320, 748), (336, 676, 350, 716)]),
    ((320, 774), (402, 773), [(264, 716, 311, 760), (272, 765, 302, 769), (252, 802, 306, 783), (292, 836, 313, 792), (312, 850, 317, 812), (330, 790, 342, 824), (334, 760, 350, 750)]),
    ((306, 898), (388, 892), [(236, 858, 290, 888), (220, 903, 288, 901), (238, 984, 292, 914), (294, 1010, 292, 976)])]
NOTES = [  # Mark, note. The marks 1-3, pump, tunnel and raised are signs on the map.
    ("1", "תחנת כוח בין שני האגמים שמעל טבריה, מפל של 204 מ'"), ("2", "תחנת כוח ליד כרכ (בית ירח), דרך המנהרה מחיפה, מפל של 210 מ'"), ("3", "תחנת כוח ליד יריחו, במי ים, מפל של 150 מ'"),
    ("sea", "כחול: מי ים"), ("fresh", "אדום: מים מתוקים"), ("tunnel", "מנהרה מחיפה, 50 קילומטר"),
    ("pump", "שלוש תחנות שאיבה ושלושה מאגרים למים מתוקים"),
    ("raised", "ים המלח המוגדל: המפלס יעלה ב־20 עד 50 מ', ושטח האידוי יגדל מ־75 על 11 ק\"מ ל־100 על 13 ק\"מ"),
    ("", "בירדן יזרמו רק מי ים, שרובם יתאדו."), ("", "הנהר שליד גדר (הירמוך) יוטה אל נהר טבריה, והכנרת תיסכר."),
    ("", "הספק התחנות בכוחות סוס נשאר ריק בסקיצה."), ("", "על החתום: מ' בורקארט־טרון (Bourcart-Térond), מהנדס, רחוב בלכן 2, קולמר.")]


def path(points: list[tuple[float, float]], close: bool = False) -> str:
    """A smooth line through the points (Catmull-Rom as cubic curves)."""
    p = [points[-1], *points, points[0], points[1]] if close else [points[0], *points, points[-1]]
    d = f"M{p[1][0]} {p[1][1]}"
    for i in range(1, len(p) - 2):
        (ax, ay), (bx, by), (cx, cy), (dx, dy) = p[i - 1:i + 3]
        d += f"C{bx + (cx - ax) / 6:.1f} {by + (cy - ay) / 6:.1f} {cx - (dx - bx) / 6:.1f} {cy - (dy - by) / 6:.1f} {cx} {cy}"
    return d + ("Z" if close else "")


def name(x: float, y: float, text: str, anchor: str = "middle", size: int = 32) -> str:
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}" class="he" font-size="{size}">{text}</text>'


def level(x: float, y: float, at: tuple[float, float], value: str) -> str:
    return f'<path class="tick" d="M{at[0]} {at[1]}L{x - 6} {y - 8}"/><text x="{x}" y="{y}" class="level">{value}</text>'


def drawing() -> str:
    spokes = ""
    for (x, y), joint, lines in STATIONS:
        spokes += f'<path class="pipe" d="M{x} {y}L{joint[0]} {joint[1]}"/>'
        for xa, ya, xb, yb in lines:  # Fresh water spreads out over the land.
            spokes += f'<path class="spread" d="M{xa} {ya}L{xb} {yb}"/>'
        spokes += f'<circle class="station" cx="{x}" cy="{y}" r="8"/>'
    power = "".join(f'<circle class="power" cx="{x}" cy="{y}" r="13"/><text class="n" x="{x}" y="{y + 7}">{n}</text>' for x, y, n in ((430, 568, 1), (398, 653, 2), (374, 905, 3)))
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{X0} {Y0} {W} {H}" width="{W * 2}" height="{H * 2}">
<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(48)"><path d="M0 0V7" stroke="#17616b" stroke-width="2.6"/></pattern></defs>
<rect x="{X0}" y="{Y0}" width="{W}" height="{H}" fill="#fbf8f1"/>
<path d="{path(COAST)}L0 1050V270Z" style="fill:#dcebec"/>
{"".join(f'<path class="river" d="{path(r)}"/>' for r in RIVERS)}
<path class="lake sweet" d="{path(KINNERET, True)}"/><circle class="lake sweet" cx="441" cy="534" r="12"/>
<path class="lake" d="{path(DEAD_SEA, True)}"/><path d="{path(DEAD_SEA, True)}" style="fill:url(#hatch)"/>
<path class="raised" d="{path(RAISED, True)}"/>
<path class="tunnel" d="M280 598L396 652"/>
<path class="sea" d="{path(SEA_CANAL)}"/><path class="sea" d="{path(OUTLET)}"/>
<path class="fresh" d="{path(FRESH_CANAL)}"/><path class="fresh" d="M434 547L426 588"/>
{spokes}{power}
<circle cx="190" cy="822" r="6" fill="#1b1a17"/>
{name(170, 440, "הים התיכון", size=36)}{name(214, 566, "חיפה")}{name(128, 822, "יפו")}{name(262, 958, "ירושלים")}{name(326, 868, "יריחו", size=26)}
{name(500, 578, "הכנרת")}{name(446, 724, "כרכ (בית ירח)", "end", 26)}{name(560, 1062, "ים המלח", size=40)}
{level(500, 528, (456, 532), "+2")}<text x="456" y="612" class="level">−202</text>
{level(446, 692, (412, 666), "−210")}{level(470, 842, (412, 836), "−290")}{level(470, 890, (412, 880), "−360")}{level(470, 1014, (430, 1000), "−394")}
</svg>"""


STYLE = """@font-face{font-family:B;src:url('%s');font-weight:100 500}@font-face{font-family:B;src:url('%s');font-weight:600 900}
body{margin:0;background:#fbf8f1} text,dl{font-family:B,'Liberation Sans',Arial,sans-serif} text{paint-order:stroke;stroke:#fbf8f1;stroke-width:6px;stroke-linejoin:round}
.he{fill:#1b1a17;font-weight:700;direction:rtl} .level{font-size:27px;font-weight:700;fill:#17616b;direction:ltr} .n{font-size:20px;font-weight:700;fill:#fff;text-anchor:middle;stroke:none}
path{fill:none;stroke-linecap:round;stroke-linejoin:round} .coast{stroke:#1b1a17;stroke-width:5} .river{stroke:#17616b;stroke-width:3.2} .link{stroke:#8f3f22;stroke-width:4}
.lake{fill:#bfe0e1;stroke:#17616b;stroke-width:3} .raised{stroke:#17616b;stroke-width:3.4;stroke-dasharray:1 8}
.sea{stroke:#2f6f9f;stroke-width:8} .fresh{stroke:#b5402c;stroke-width:6} .sweet{fill:#f0c4b8;stroke:#b5402c} .tunnel{stroke:#2f6f9f;stroke-width:6;stroke-dasharray:11 8}
.pipe{stroke:#b5402c;stroke-width:4} .spread{stroke:#d08573;stroke-width:2.6} .station{fill:#fbf8f1;stroke:#b5402c;stroke-width:4} .power{fill:#1b1a17} .tick{stroke:#17616b;stroke-width:1.8}
dl{display:grid;grid-template-columns:70px 1fr;gap:20px 24px;margin:0;padding:50px 90px 80px;direction:rtl;font-size:40px;line-height:1.4;color:#1b1a17} dd{margin:0}
dt{display:grid;place-items:center;height:56px} dt b{display:grid;place-items:center;width:52px;height:52px;border-radius:50%%;background:#1b1a17;color:#fff;font-size:30px}
dt i{width:60px} .tunnel-i{border-top:7px dashed #2f6f9f} .sea-i{border-top:9px solid #2f6f9f} .fresh-i{border-top:9px solid #b5402c} .raised-i{border-top:7px dotted #17616b} .pump-i{box-sizing:border-box;width:36px!important;height:36px;border:7px solid #b5402c;border-radius:50%%}"""


def main() -> None:
    style = STYLE % tuple((ROOT / "fonts" / f"NotoSansHebrew-{w}.ttf").as_uri() for w in ("Regular", "Bold"))
    marks = lambda m: f"<b>{m}</b>" if m.isdigit() else f'<i class="{m}-i"></i>' if m else ""
    notes = "".join(f"<dt>{marks(m)}</dt><dd>{text}</dd>" for m, text in NOTES)
    page_file = ROOT / "work" / "bourcart.html"
    page_file.parent.mkdir(exist_ok=True)
    page_file.write_text(f"<meta charset=utf-8><style>{style}</style><div id=map>{drawing()}</div><dl>{notes}</dl>", encoding="utf-8")
    with sync_playwright() as p:
        exe = sorted(Path.home().glob(".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell"))
        page = p.chromium.launch(executable_path=str(exe[-1]) if exe else None).new_page(viewport={"width": W * 2, "height": H * 2})
        page.goto(page_file.as_uri())
        page.wait_for_timeout(500)
        Image.open(io.BytesIO(page.screenshot(full_page=True))).convert("RGB").save(OUT, quality=85, optimize=True)
        media = ROOT / "site" / "media" / "old-maps"
        media.mkdir(parents=True, exist_ok=True)
        Image.open(io.BytesIO(page.locator("#map svg").screenshot())).convert("RGB").save(media / "fig-a36-02-he.webp", quality=88, method=6)
    views = []
    for tab, file, more in (("השרטוט בעברית", "fig-a36-02-he.webp", {"notes": NOTES, "note": "צויר מחדש במהדורה זו לפי הסקיצה, עם תרגום כל ההערות מגרמנית. הצבעים הם של בורקארט. הגבהים במטרים ביחס לפני הים."}),
                            ("הסקיצה המקורית", "fig-a36-02-sketch.webp", {"note": "מקס בורקארט, 1899, מכתבים לת' הרצל, הארכיון הציוני המרכזי, H1\\1050-20. הסריקה כפי שנדפסה בספר."})):
        with Image.open(media / file) as im:
            views.append({"tab": tab, "image": f"site/media/old-maps/{file}", "width": im.width, "height": im.height, **more})
    (ROOT / "site" / "map-views" / "fig-a36-02.json").write_text(json.dumps({"figure": "fig-a36-02", "title": "תכניתו של בורקארט, 1899", "views": views}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} {OUT.stat().st_size // 1000} kB")


if __name__ == "__main__":
    main()
