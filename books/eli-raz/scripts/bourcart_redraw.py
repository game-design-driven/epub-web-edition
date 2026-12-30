# /// script
# requires-python = ">=3.15"
# dependencies = ["playwright==1.64.1", "Pillow==13.0.0"]
# ///
"""Redraw Bourcart's plan (fig-a36-02) so that it can be read: replacements/p292-x1134-redrawn.jpg.

The printed scan is 709 px wide and blurred; no better public copy was found (2026-12-30; the original is in the
Central Zionist Archives). Every line is traced by hand on the scan, at twice its size: coordinates below are pixels of
that enlargement. Names, levels, notes and the address are his, in German, with a Hebrew name under each place. Added: the Hebrew, the
colours and the key. A "?" marks what the scan does not show for certain: the word at Jericho, the words along the tunnel
and the second part of his name. The horse powers are blank in his table.
Read from the handwriting: levels +2, -202, -210, -290, -360, -394 m; three power stations with falls of 204, 210 and
150 m (these fit the levels); three pumping stations and reservoirs for fresh water; the raised Dead Sea (dotted).
Usage: uv run scripts/bourcart_redraw.py
"""
import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "replacements" / "p292-x1134-redrawn.jpg"
X0, Y0, W, H = 0, -96, 860, 1370  # The enlargement, with more room at the top: typed notes need more height than his.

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
    [(410, 1114), (440, 1150), (482, 1190)], [(408, 1086), (440, 1098), (480, 1122)], [(430, 1108), (452, 1120)], [(530, 596), (554, 596)]]
LINK = [(386, 788), (414, 792)]  # From the canal to the Jordan.
KINNERET = [(398, 594), (420, 588), (440, 598), (437, 616), (424, 637), (408, 616)]
DEAD_SEA = [(392, 924), (412, 920), (440, 924), (440, 952), (424, 980), (422, 1024), (417, 1060), (406, 1056), (402, 1034), (392, 1048), (392, 1076),
            (408, 1088), (408, 1112), (388, 1120), (370, 1108), (364, 1086), (376, 1056), (380, 1024), (378, 976), (388, 948)]
RAISED = [(392, 903), (436, 900), (450, 928), (445, 972), (437, 1008), (430, 1052), (424, 1090), (416, 1124), (392, 1160), (364, 1160), (350, 1132),
          (348, 1076), (360, 1016), (364, 980), (372, 950), (376, 914)]
CANAL = [(390, 668), (387, 760), (379, 840), (364, 894)]
# Pumping station with its reservoir, its joint with the canal, and the lines that spread from it, as he drew them.
STATIONS = [
    ((326, 660), (390, 668), [(276, 644, 308, 650), (266, 684, 306, 667), (290, 728, 311, 686), (314, 704, 320, 748), (336, 676, 350, 716)]),
    ((320, 774), (387, 773), [(264, 716, 311, 760), (272, 765, 302, 769), (252, 802, 306, 783), (292, 836, 313, 792), (312, 850, 317, 812), (330, 790, 342, 824), (334, 760, 350, 750)]),
    ((306, 898), (364, 894), [(236, 858, 290, 888), (220, 903, 288, 901), (238, 984, 292, 914), (294, 1010, 292, 976)])]
NOTES = [  # His notes, line by line: x, y, text.
    (84, -52, "1°"), (118, -52, "Zwischen den 2 Seen oberhalb Tiberias, Fallhöhe"), (84, -22, "2°"), (118, -22, "bei Kerak durch den Tunnel Haipha"),
    (84, 8, "3°"), (118, 8, "″  Jericho (Meerwasser)"), (72, 38, "PW"), (118, 38, "3 Pumpwerke für <tspan text-decoration='underline'>Süsswasser</tspan>"),
    (84, 68, "R"), (118, 68, "3 Reservoirs"),
    (560, -22, "″"), (560, 8, "″"), (612, -52, "204 m · ca"), (612, -22, "210 m · ″"), (612, 8, "150 m · ″"), (585, 40, "zusammen ca"),
    (806, -52, "HP"), (812, -22, "″"), (812, 8, "″"), (806, 40, "HP"),
    (118, 104, "Vergrösserung des Todten Meeres durch Erhöhung des Niveau's um 20–50 m."),
    (452, 144, "Im Jordan wird nur noch Meerwasser"), (452, 172, "herunterfliessen, das zum grossen"), (452, 200, "Theil verdünsten wird."),
    (452, 236, "Verdünstungsfläche des gegenwärtigen"), (452, 264, "T. Meeres = 75 × 11 km; des"), (452, 292, "vergrösserten T. M. = 100 × 13 km."),
    (560, 340, "Zuleitung des <tspan text-decoration='underline'>Flusses</tspan> (bei"), (560, 368, "Gadara) in den Tiberiasfluss."), (704, 540, "Absperrung des"), (704, 566, "Tiberiassees")]


def path(points: list[tuple[float, float]], close: bool = False) -> str:
    """A smooth line through the points (Catmull-Rom as cubic curves)."""
    p = [points[-1], *points, points[0], points[1]] if close else [points[0], *points, points[-1]]
    d = f"M{p[1][0]} {p[1][1]}"
    for i in range(1, len(p) - 2):
        (ax, ay), (bx, by), (cx, cy), (dx, dy) = p[i - 1:i + 3]
        d += f"C{bx + (cx - ax) / 6:.1f} {by + (cy - ay) / 6:.1f} {cx - (dx - bx) / 6:.1f} {cy - (dy - by) / 6:.1f} {cx} {cy}"
    return d + ("Z" if close else "")


def name(x: float, y: float, german: str, hebrew: str, anchor: str = "start", size: int = 25) -> str:
    return (f'<text x="{x}" y="{y}" text-anchor="{anchor}" class="de" font-size="{size}">{german}</text>'
            + (f'<text x="{x}" y="{y + size * 0.98:.0f}" text-anchor="{anchor}" class="he" font-size="{size - 3}">{hebrew}</text>' if hebrew else ""))


def level(x: float, y: float, at: tuple[float, float], value: str) -> str:
    return f'<path class="tick" d="M{at[0]} {at[1]}L{x - 6} {y - 8}"/><text x="{x}" y="{y}" class="level">{value} m</text>'


def drawing() -> str:
    spokes = ""
    for (x, y), joint, lines in STATIONS:
        spokes += f'<path class="pipe" d="M{x} {y}L{joint[0]} {joint[1]}"/>'
        for xa, ya, xb, yb in lines:  # Fresh water spreads out over the land.
            spokes += f'<path class="spread" d="M{xa} {ya}L{xb} {yb}"/>'
        spokes += f'<circle class="station" cx="{x}" cy="{y}" r="8"/>'
    power = "".join(f'<circle class="power" cx="{x}" cy="{y}" r="13"/><text class="n" x="{x}" y="{y + 7}">{n}</text>' for x, y, n in ((431, 566, 1), (399, 660, 2), (377, 884, 3)))
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{X0} {Y0} {W} {H}" width="{W * 2}" height="{H * 2}">
<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(48)"><path d="M0 0V7" stroke="#17616b" stroke-width="2.6"/></pattern></defs>
<rect x="{X0}" y="{Y0}" width="{W}" height="{H}" fill="#fbf8f1"/>
<path d="{path(COAST)}L0 1050V270Z" style="fill:#dcebec"/>
{"".join(f'<text x="{x}" y="{y}" class="note">{s}</text>' for x, y, s in NOTES)}
<path class="rule" d="M700 18H840"/><path class="coast" d="{path(COAST)}"/>
{"".join(f'<path class="river" d="{path(r)}"/>' for r in RIVERS)}
<path class="lake" d="{path(KINNERET, True)}"/><circle class="lake" cx="441" cy="534" r="12"/>
<path class="lake" d="{path(DEAD_SEA, True)}"/><path d="{path(DEAD_SEA, True)}" style="fill:url(#hatch)"/>
<path class="raised" d="{path(RAISED, True)}"/>
<path class="link" d="M{LINK[0][0]} {LINK[0][1]}L{LINK[1][0]} {LINK[1][1]}"/>
<path class="canal" d="{path(CANAL)}"/><path class="canal-in" d="{path(CANAL)}"/>
<path class="tunnel" d="M280 598L392 655"/>
{spokes}{power}
<circle cx="190" cy="822" r="6" fill="#1b1a17"/>
{name(40, 420, "Mittelländisches", "", "start", 27)}{name(40, 450, "Meer", "הים התיכון", "start", 27)}
{name(266, 566, "Haipha", "חיפה", "end")}{name(176, 816, "Jafa", "יפו", "end")}
<circle cx="310" cy="918" r="6" fill="#1b1a17"/>{name(352, 950, "Jerusalem", "ירושלים", "end")}{name(352, 846, "Jericho (?)", "יריחו", "end", 21)}
<text x="298" y="592" transform="rotate(27 298 592)" class="de" font-size="19">Tunnel [?]</text>
{name(462, 574, "Tiberias See", "הכנרת")}{name(470, 1052, "Todtes Meer", "ים המלח", "start", 29)}
{level(500, 528, (456, 532), "+2")}
<text x="566" y="602" class="level">−202 m</text>
{level(446, 692, (412, 666), "−210")}{name(446, 720, "Kerak", "")}
{level(470, 842, (412, 836), "−290")}{level(470, 890, (412, 880), "−360")}{level(470, 1014, (430, 1000), "−394")}
<text x="850" y="880" text-anchor="end" class="de" font-size="24">M. Bourcart-[?], Ingr.</text><text x="850" y="908" text-anchor="end" class="note">2 Belchenstrasse, Colmar</text>
<g transform="translate(520 1120)"><path class="raised" d="M0 0H46"/><text x="58" y="7" class="key">ים המלח המוגדל</text>
<circle class="power" cx="23" cy="38" r="13"/><text class="n" x="23" y="45">1</text><text x="58" y="45" class="key">תחנת כוח</text>
<circle class="station" cx="23" cy="76" r="8"/><text x="58" y="83" class="key">משאבה ומאגר מים מתוקים</text>
<path class="tunnel" d="M0 114H46"/><text x="58" y="121" class="key">מנהרה מחיפה</text></g>
</svg>"""


def main() -> None:
    font = next((ROOT / "fonts").glob("*ebrew*Regular*"), None) or next((ROOT / "fonts").rglob("*.ttf"), None) or next((ROOT / "fonts").rglob("*.woff2"))
    html = f"""<style>@font-face{{font-family:B;src:url('{font.as_uri()}');font-weight:100 900}}
body{{margin:0}} text{{font-family:B,'Liberation Sans',Arimo,Arial,sans-serif;fill:#1b1a17;paint-order:stroke;stroke:#fbf8f1;stroke-width:5px;stroke-linejoin:round}} .he{{fill:#8f3f22;font-weight:600}} .de{{font-weight:600}}
.level{{font-size:26px;font-weight:700;fill:#17616b}} .key{{font-size:21px}} .note{{font-size:21px;font-weight:500}} .rule{{stroke:#1b1a17;stroke-width:2}} .link{{stroke:#8f3f22;stroke-width:4}} .n{{font-size:20px;font-weight:700;fill:#fff;text-anchor:middle;stroke:none}}
path{{fill:none;stroke-linecap:round;stroke-linejoin:round}} .coast{{stroke:#1b1a17;stroke-width:5}} .river{{stroke:#17616b;stroke-width:3.2}}
.lake{{fill:#bfe0e1;stroke:#17616b;stroke-width:3}} .raised{{stroke:#17616b;stroke-width:3.4;stroke-dasharray:1 8}}
.canal{{stroke:#8f3f22;stroke-width:9}} .canal-in{{stroke:#fbf8f1;stroke-width:3.6}} .tunnel{{stroke:#8f3f22;stroke-width:5;stroke-dasharray:11 8}}
.pipe{{stroke:#8f3f22;stroke-width:4}} .spread{{stroke:#1b1a17;stroke-width:2.6}} .station{{fill:#fbf8f1;stroke:#8f3f22;stroke-width:4}}
.power{{fill:#8f3f22}} .tick{{stroke:#17616b;stroke-width:1.8}}</style>{drawing()}"""
    page_file = ROOT / "work" / "bourcart.html"
    page_file.parent.mkdir(exist_ok=True)
    page_file.write_text(html, encoding="utf-8")
    with sync_playwright() as p:
        exe = sorted(Path.home().glob(".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell"))
        page = p.chromium.launch(executable_path=str(exe[-1]) if exe else None).new_page(viewport={"width": W * 2, "height": H * 2})
        page.goto(page_file.as_uri())
        page.wait_for_timeout(500)
        Image.open(io.BytesIO(page.screenshot())).convert("RGB").save(OUT, quality=85, optimize=True)
    print(f"wrote {OUT.relative_to(ROOT)} {OUT.stat().st_size // 1000} kB")


if __name__ == "__main__":
    main()
