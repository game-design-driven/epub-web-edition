# /// script
# requires-python = ">=3.15"
# dependencies = ["playwright==1.64.1", "Pillow==13.0.0"]
# ///
"""Redraw Bourcart's plan (fig-a36-02) so that it can be read: replacements/p292-x1134-redrawn.jpg.

The printed scan is 709 px wide and blurred; no better public copy was found (2026-12-30; the original is in the
Central Zionist Archives). Every line is traced by hand on the scan, at twice its size: coordinates below are pixels of
that enlargement. Names and levels are his, in German, with a Hebrew name under each. Nothing is added or moved.
Read from the handwriting: levels +2, -202, -210, -290, -360, -394 m; three power stations with falls of 204, 210 and
150 m (these fit the levels); three pumping stations and reservoirs for fresh water; the raised Dead Sea (dotted).
Usage: uv run scripts/bourcart_redraw.py
"""
import io
import math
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
    [(260, 1128), (300, 1120), (366, 1118)], [(264, 1140), (310, 1132)], [(310, 1090), (356, 1114)], [(394, 1118), (400, 1190), (426, 1242)],
    [(410, 1100), (450, 1150), (481, 1190)], [(417, 1070), (476, 1120)]]
KINNERET = [(398, 594), (420, 588), (440, 598), (437, 616), (424, 637), (408, 616)]
DEAD_SEA = [(412, 925), (440, 920), (439, 960), (426, 1000), (418, 1050), (408, 1075), (411, 1100), (395, 1116), (372, 1106), (368, 1080), (380, 1040), (382, 1000), (388, 960), (396, 936)]
RAISED = [(376, 902), (371, 960), (362, 1000), (358, 1060), (351, 1110), (358, 1146), (376, 1161), (405, 1156), (421, 1130), (426, 1090), (434, 1050), (443, 1000), (452, 950), (447, 912), (426, 896)]
CANAL = [(390, 668), (387, 760), (379, 840), (364, 894)]
STATIONS = [((328, 661), (390, 668)), ((320, 775), (387, 773)), ((308, 899), (364, 894))]  # Pumping station and reservoir, and its joint with the canal.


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
    for (x, y), joint in STATIONS:
        spokes += f'<path class="pipe" d="M{x} {y}L{joint[0]} {joint[1]}"/>'
        for a in (118, 142, 167, 193, 218, 242):  # Fresh water spreads out to the west.
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            spokes += f'<path class="spread" d="M{x + 16 * c:.0f} {y + 16 * s:.0f}L{x + 52 * c:.0f} {y + 52 * s:.0f}"/>'
        spokes += f'<circle class="station" cx="{x}" cy="{y}" r="8"/>'
    power = "".join(f'<circle class="power" cx="{x}" cy="{y}" r="13"/><text class="n" x="{x}" y="{y + 7}">{n}</text>' for x, y, n in ((431, 566, 1), (399, 660, 2), (377, 884, 3)))
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{X0} {Y0} {W} {H}" width="{W * 2}" height="{H * 2}">
<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(48)"><path d="M0 0V7" stroke="#17616b" stroke-width="2.6"/></pattern></defs>
<rect x="{X0}" y="{Y0}" width="{W}" height="{H}" fill="#fbf8f1"/>
<path d="{path(COAST)}L0 1050V{Y0}Z" style="fill:#dcebec"/><path class="coast" d="{path(COAST)}"/>
{"".join(f'<path class="river" d="{path(r)}"/>' for r in RIVERS)}
<path class="lake" d="{path(KINNERET, True)}"/><circle class="lake" cx="441" cy="534" r="12"/>
<path class="lake" d="{path(DEAD_SEA, True)}"/><path d="{path(DEAD_SEA, True)}" style="fill:url(#hatch)"/>
<path class="raised" d="{path(RAISED, True)}"/>
<path class="canal" d="{path(CANAL)}"/><path class="canal-in" d="{path(CANAL)}"/>
<path class="tunnel" d="M280 598L392 655"/>
{spokes}{power}
<circle cx="190" cy="822" r="6" fill="#1b1a17"/>
{name(40, 420, "Mittelländisches", "", "start", 27)}{name(40, 450, "Meer", "הים התיכון", "start", 27)}
{name(266, 566, "Haipha", "חיפה", "end")}{name(176, 816, "Jafa", "יפו", "end")}
{name(300, 962, "Jerusalem", "ירושלים", "end")}{name(352, 846, "Jericho", "יריחו", "end", 23)}
<text x="318" y="604" transform="rotate(27 318 604)" class="de" font-size="22">Tunnel</text>
{name(462, 574, "Tiberias See", "הכנרת")}{name(470, 1052, "Todtes Meer", "ים המלח", "start", 29)}
{level(500, 528, (456, 532), "+2")}
<text x="536" y="600" class="level">−202 m</text>
{level(446, 692, (412, 666), "−210")}{name(446, 720, "Kerak", "")}
{level(470, 842, (412, 836), "−290")}{level(470, 890, (412, 880), "−360")}{level(470, 1014, (430, 1000), "−394")}
<g transform="translate(520 1110)"><path class="raised" d="M0 0H46"/><text x="58" y="7" class="key">ים המלח המוגדל</text>
<circle class="power" cx="23" cy="38" r="13"/><text class="n" x="23" y="45">1</text><text x="58" y="45" class="key">תחנת כוח</text>
<circle class="station" cx="23" cy="76" r="8"/><text x="58" y="83" class="key">משאבה ומאגר מים מתוקים</text>
<path class="tunnel" d="M0 114H46"/><text x="58" y="121" class="key">מנהרה מחיפה</text></g>
</svg>"""


def main() -> None:
    font = next((ROOT / "fonts").glob("*ebrew*Regular*"), None) or next((ROOT / "fonts").rglob("*.ttf"), None) or next((ROOT / "fonts").rglob("*.woff2"))
    html = f"""<style>@font-face{{font-family:B;src:url('{font.as_uri()}');font-weight:100 900}}
body{{margin:0}} text{{font-family:B,'Liberation Sans',Arimo,Arial,sans-serif;fill:#1b1a17;paint-order:stroke;stroke:#fbf8f1;stroke-width:5px;stroke-linejoin:round}} .he{{fill:#8f3f22;font-weight:600}} .de{{font-weight:600}}
.level{{font-size:26px;font-weight:700;fill:#17616b}} .key{{font-size:21px}} .n{{font-size:20px;font-weight:700;fill:#fff;text-anchor:middle;stroke:none}}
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
