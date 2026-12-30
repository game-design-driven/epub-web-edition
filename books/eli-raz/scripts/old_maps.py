# /// script
# requires-python = ">=3.15"
# dependencies = ["matplotlib==3.11.2", "numpy==2.5.4", "Pillow==13.0.0"]
# ///
"""Build the "old map and today" explainers of chapter a07 (site/explorables/fig-a07-0{2,4,5,7}.json, kind old-map).

The frame is a map of today, north up. The scan of the old map is laid over it:
1. Places named on the old map are read by eye on the release image (pixel of the symbol, or the middle of the name
   when the map has no symbol). Their real positions come from Wikidata (P625) or OpenStreetMap nodes.
2. A similarity transform (turn, one scale, shift; no shear, no warp) is fitted by least squares from image pixels to
   kilometres east and north of 31.5 N 35.5 E. A similarity keeps the shape of the old map, so what the reader sees is
   the map's own distortion. The fit uses every place with fitted = True; the page shows the ones with a label side.
3. Check places are not fitted: their offset shows a known error of the map (the Arnon, the Yarmouk).
4. The Peutinger map is not to scale and has no fit: it is turned north up and laid with its lake on today's lake.
5. The shore of the drawn lake ("lake") is traced by hand on the release image.

Sources:
- Relief: Copernicus DEM GLO-90, free licence, notice in map_common.DEM_NOTICE[90].
- Today's Dead Sea (relation 9351124), the salt ponds of its southern basin (landuse=salt_pond), the lower Jordan and
  the Yarmouk: OpenStreetMap via Overpass (© OpenStreetMap contributors, ODbL); element IDs in QUERY and PLACES.
- Wikidata, P625 of each item in PLACES (CC0): https://www.wikidata.org/wiki/<id>
- Release images: books/eli-raz/epub-src-release/OEBPS/images (built by tools/ingest_pdf.py --release); their rights
  are in book.toml and NOTICE.md. The web build serves them as book/OEBPS/images/<name>.

Usage: uv run scripts/old_maps.py   (needs the release EPUB tree; run scripts/check.py once first)
Writes site/explorables/<figure>.json and site/data/old-map-<figure>.json (the relief).
Known limit: kilometres come from a flat projection around 31.5 N (equirectangular). Over these frames (up to 200 km)
the error is under 1%, far below the residuals. Revisit if a fitted map covers more than about 300 km.
"""

import json
import math
import time

import numpy as np
from PIL import Image

from map_common import (DEM_NOTICE, DEM_PIXELS_PER_DEGREE, ROOT, download, km_per_degree_lon, osm_element, osm_line, osm_rings,
                        overpass)
from shoreline_maps import DEM_SOURCE, WIDE, tinted, webp, wide_heights

IMAGES = ROOT / "epub-src-release" / "OEBPS" / "images"
DATA = ROOT / "site" / "data"
OUT = ROOT / "site" / "explorables"
WIKIDATA = ROOT / "work" / "wikidata"
LAT0, LON0 = 31.5, 35.5
KM_PER_DEG_LAT = 110.574
WIDTH = 400  # Drawing units across the frame.

DEAD_SEA = 9351124  # OSM relation, Wikidata Q23883 (also used by scripts/jordan_maps.py).
JORDAN = "Q40059"  # The Jordan river relation in OSM carries this Wikidata id.
YARMOUK_END = 969126995  # OSM way "Nahal Yarmukh": its last node (downstream) is the mouth at the Jordan.
QUERY = f"""[out:json][timeout:180];
(relation({DEAD_SEA}); wr["landuse"="salt_pond"](30.85,35.3,31.3,35.65););
out geom;
node(id:802887063,802901842);
out body;
way({YARMOUK_END});
out geom;
relation["waterway"="river"]["wikidata"="{JORDAN}"];
way(r)(31.75,35.45,32.7,35.7);
out geom;"""

# Place key -> (Hebrew name, reference). A reference is ("wikidata", id) or ("osm", node id).
YARMOUK_QUERY = '[out:json][timeout:60];way["waterway"="river"](32.5,35.5,33.0,36.4)["name:en"~"Yarm",i];out geom;'

PLACES = {
    "jericho": ("יריחו", ("wikidata", "Q5687")),
    "olives": ("הר הזיתים", ("wikidata", "Q205976")),
    "amman": ("עמאן (פילדלפיה)", ("wikidata", "Q3805")),
    "yarmouk": ("שפך הירמוך לירדן", ("osm-way-end", YARMOUK_END)),
    "jordan_mouth": ("שפך הירדן", ("wikidata", "Q40059")),
    "ein_gedi": ("עין גדי", ("wikidata", "Q1011544")),
    "masada": ("מצדה", ("wikidata", "Q186312")),
    "mar_saba": ("מנזר מר סבא", ("wikidata", "Q1059946")),
    "herodium": ("הרודיון", ("wikidata", "Q913099")),
    "nebo": ("הר נבו", ("wikidata", "Q680161")),
    "callirrhoe": ("חמי קלירוהי", ("wikidata", "Q11910919")),
    "machaerus": ("מכוור", ("wikidata", "Q1549278")),
    "arnon": ("שפך הארנון (ואדי מוג'יב)", ("wikidata", "Q2120208")),
    "jerusalem": ("ירושלים", ("wikidata", "Q1218")),
    "bethlehem": ("בית לחם", ("wikidata", "Q5776")),
    "hebron": ("חברון", ("wikidata", "Q168225")),
    "arad": ("תל ערד", ("wikidata", "Q2063578")),
    "gaza": ("עזה", ("wikidata", "Q47492")),
    "ashkelon": ("אשקלון", ("wikidata", "Q60956")),
    "ashdod": ("אשדוד העתיקה", ("wikidata", "Q122059851")),
    "sodom": ("הר סדום", ("wikidata", "Q2670801")),
    "mazraa": ("גור אל־מזרעה", ("osm", 802887063)),
    "safi": ("גור א־צאפי", ("osm", 802901842)),
}
# Wikidata items with more than one P625: the value to use, as (lat, lon) rounded to 4 places.
P625_PICK = {
    "Q60956": (31.67, 34.5456),  # Ashkelon: the ancient city on the coast (national park), not the modern centre.
    "Q205976": (31.7779, 35.2457),  # Mount of Olives: two points 0.3 km apart; the first one.
    "Q1218": (31.7767, 35.2342),  # Jerusalem: the Old City, not the second point 0.9 km west.
    "Q40059": (31.7614, 35.5583),  # Jordan: the mouth at the Dead Sea, not the source.
    "Q3805": (31.95, 35.9333),  # Amman: the old centre (Philadelphia, by the citadel), not the second point 2 km south.
}

COMMON = ("המפה הישנה סובבה והוקטנה כולה יחד, בלי מתיחה ובלי עיוות, והונחה על תבליט של ימינו שבו הצפון למעלה. {fit} "
          "מיקום המקומות וקו החוף של הים המצויר נקראו מהסריקה בעין, בדיוק של כמה פיקסלים. {extra}"
          "גוון הנייר והצבע של הים המצויר הם תוספת להמחשה, ובתצוגה כהה הדיו בהיר והנייר כהה. קו החוף של היום הוא מ־OpenStreetMap.")
INSTRUCTION = "גררו את הנקודה, או הזיזו את המחוון: המפה הישנה מסתובבת אל הצפון ונמוגה אל המפה של היום."

# Figure -> what the explainer shows. "frame": km (west, east, south, north) of today's map.
# "points": (place key, name as printed, (x, y) in the release image, fitted, label side or None: not shown).
# "mover": the place that carries the handle. "story": (from value, headline, sentence).
MAPS = {
    "fig-a07-02": {
        "image": "p040-x169.jpeg", "year": "המאה ה־4", "title": "מפת פויטינגר, המאה הרביעית",
        "frame": (-66, 66, -36, 140),
        "lay": {"turn": 1j, "lake_px": ((133, 175), (440, 185))},  # South and north end of the drawn lake.
        "mover": "yarmouk",
        "points": [
            ("jericho", "Herichonte", (583, 70), False, "left"),  # Two towers.
            ("olives", "Mons Olivet", (300, 62), False, "left"),  # Middle of the drawn ridge.
            ("yarmouk", "Fl. Heromicas", (420, 212), False, "right"),  # Where the drawn river meets the lake.
        ],
        "names": {"yarmouk": "שפך הירמוך"},
        "lake": [(133, 178), (138, 150), (160, 128), (200, 118), (250, 110), (310, 110), (360, 122), (400, 142), (455, 162),
                 (430, 205), (410, 212), (370, 228), (330, 215), (295, 236), (243, 235), (229, 211),
                 (189, 214), (171, 194), (140, 188)],
        "old_label": None, "now_label": "ים המלח", "now_at": (0, 4),
        "extra": "פילדלפיה (עמאן) מצוירת במפה הישנה אבל לא סומנה כאן. ",
        "story": [
            (0, "מפת דרכים רומית: המערב למעלה", "במפה הזו הצפון בצד ימין. היא מראה סדר של מקומות לאורך הדרכים, לא מרחקים."),
            (12, "מסובבים אותה: הצפון למעלה", "עכשיו הר הזיתים ויריחו נמצאים ממערב ומצפון לים, כמו במציאות."),
            (42, "הסדר נכון, אבל נהר אחד זז", "הירמוך (Heromicas) מצויר כאילו הוא נשפך אל ים המלח עצמו."),
            (86, "הירמוך נשפך לירדן, הרחק בצפון", "השפך האמיתי נמצא \u2068{yarmouk_km:.0f}\u2069 ק\"מ צפונה לים המלח. שאר המקומות מסודרים היטב סביב הים."),
        ],
        "sources": [("כיתוב האיור: כיוון המפה, הירמוך, יריחו והר הזיתים", "fig-a07-02")],
    },
    "fig-a07-04": {
        "image": "p042-x177.png", "year": "1584", "title": "מפה לטינית משנת 1584",
        "frame": (-72, 60, -93, 52), "mover": "masada",
        "points": [
            ("jericho", "Iericho", (35, 372), True, "left"),
            ("ein_gedi", "Engadi mons", (205, 300), True, None),  # Middle of the name: the map has no symbol.
            ("masada", "Massada", (265, 325), True, "left"),
            ("mar_saba", "S. Saba", (233, 365), True, None),
            ("herodium", "Herodium", (166, 357), True, None),
            ("nebo", "M. Nebo", (50, 232), True, None),  # Middle of the name.
            ("callirrhoe", "Callirrhoe B.", (55, 220), True, None),
            ("machaerus", "Macherunta", (62, 266), True, None),
            ("arnon", "Arnon", (95, 115), False, "right"),  # Where the drawn river meets the lake.
        ],
        "names": {"arnon": "שפך הארנון"},
        "lake": [(98, 115), (125, 80), (165, 50), (205, 38), (255, 33), (300, 45), (340, 49), (355, 41), (373, 44),
                 (391, 62), (412, 67), (431, 67), (447, 76), (475, 74), (509, 78), (531, 92), (566, 92), (588, 94), (609, 103),
                 (630, 118), (650, 138), (658, 175), (655, 220), (640, 250), (630, 275), (605, 300),
                 (565, 308), (520, 312), (470, 325), (420, 335), (385, 340), (365, 365), (346, 372), (330, 345), (310, 325),
                 (303, 300), (290, 275), (265, 268), (240, 262), (225, 245), (205, 222), (190, 215), (170, 235), (140, 240),
                 (125, 262), (112, 250), (108, 235), (100, 210), (75, 205), (62, 185), (80, 165), (75, 150), (95, 135)],
        "old_label": (470, 200), "now_label": "ים המלח", "now_at": (0, 8),
        "extra": "",
        "story": [
            (0, "כך ציירו את הים ב־1584", "ים ענק ומעוגל, וארבע ערים בתוכו: סדום, עמורה, אדמה וצבויים."),
            (12, "הופכים את המפה: הצפון למעלה", "המפה צוירה כשהצפון למטה ומשמאל. אחרי הסיבוב אפשר להשוות אותה למפה של היום."),
            (32, "החוף של היום, מעל המפה הישנה", "הים האמיתי צר, והוא תופס רק פינה קטנה מהים המצויר."),
            (52, "המקומות זזים למקומם האמיתי", "המקומות שעל החוף קרובים למקומם הרבה יותר מצורת הים. הטבעת מסמנת היכן צוירו."),
            (88, "ציירו שמות וסיפורים, לא חוף", "צורת הים במפות האלה כמעט ללא קשר למציאות. החשוב היה לציין את השמות מהמקורות."),
        ],
        "sources": [("פסקת המפות המאוחרות: צורת האגם, השמות, ערי הכיכר", "a07-p005"), ("כיתוב האיור", "fig-a07-04")],
    },
    "fig-a07-05": {
        "image": "p043-x181-replacement.jpg", "year": "1650", "title": "מפת פולר, 1650",
        "frame": (-104, 32, -70, 66), "mover": "arnon",
        "points": [
            ("jerusalem", "Ierusalem", (757, 30), True, "left"),  # Middle of the city drawing.
            ("bethlehem", "Bethlehem", (680, 168), True, None),
            ("hebron", "Kirjath-Arba Hebron", (638, 462), True, None),
            ("ein_gedi", "Engedi", (1058, 562), True, None),
            ("arad", "Arad", (847, 1165), True, None),
            ("gaza", "Gaza", (27, 925), True, "right"),
            ("ashkelon", "Askelon", (50, 767), True, None),
            ("ashdod", "Ashdod Azotus", (58, 465), True, None),
            ("arnon", "Arnon flu.", (1470, 105), False, "below"),  # Where the drawn river meets the lake.
        ],
        "names": {"arnon": "שפך הארנון"},
        "lake": [(1085, 110), (1100, 85), (1180, 85), (1230, 95), (1290, 90), (1330, 70), (1400, 100), (1450, 95), (1490, 130),
                 (1505, 180), (1490, 240), (1520, 320), (1535, 380), (1520, 440), (1545, 500), (1540, 560), (1550, 640),
                 (1545, 720), (1590, 790), (1590, 860), (1565, 950), (1555, 1040), (1560, 1110), (1520, 1150), (1400, 1165),
                 (1310, 1180), (1250, 1215), (1180, 1235), (1110, 1240), (1010, 1270), (1000, 1250), (1060, 1215),
                 (1085, 1150), (1105, 1080), (1125, 1030), (1115, 960), (1080, 880), (1050, 800), (1060, 740), (1090, 680),
                 (1075, 640), (1100, 590), (1085, 530), (1050, 480), (1030, 420), (1015, 350), (1030, 270), (1040, 190)],
        "old_label": (1330, 960), "now_label": "ים המלח", "now_at": (0, 13),
        "extra": "",
        "story": [
            (0, "1650: ערים בוערות בתוך הים", "פולר צייר את יהודה בפירוט רב, ובתוך ים המלח את סדום, עמורה, אדמה וצבויים כשהן בוערות."),
            (12, "מיישרים את המפה אל הצפון", "לפי המקומות שבה, צריך לסובב את המפה מעט כדי שהצפון יהיה למעלה."),
            (32, "החוף של היום, מעל המפה הישנה", "הים המצויר רחב וארוך הרבה יותר מהים האמיתי."),
            (52, "הארנון יורד דרומה למקומו", "פולר צייר את שפך הארנון בקצה הצפוני. במציאות הוא באמצע החוף המזרחי."),
            (88, "היבשה מדויקת יותר מהים", "ירושלים ועזה קרובות למקומן, אבל הים צויר גדול מדי והארנון צפוני מדי."),
        ],
        "sources": [("כיתוב האיור: הארנון בצפון הימה", "fig-a07-05"),
                    ("פסקת המפות המאוחרות: ערי הכיכר הבוערות", "a07-p005")],
    },
    "fig-a07-07": {
        "image": "p045-x189.png", "year": "1806", "title": "מפת זאטצן, 1806",
        "frame": (-29, 15, -56, -7), "mover": "mazraa",
        "points": [
            ("masada", "Masada aliis", (181, 92), True, "left"),  # Start of the name, at the drawn shore.
            ("sodom", "Dschibbel Usdumm od. Sodom", (232, 540), True, None),  # Middle of the name of the ridge.
            ("mazraa", "Gôr el Mesraa", (570, 358), True, "right"),  # Middle of the name of the district.
            ("safi", "Gôr el Szâphia", (580, 540), True, "right"),  # Middle of the name of the district.
        ],
        "names": {"mazraa": "אל־מזרעה", "safi": "א־צאפי"},
        "lake": [(160, 15), (162, 60), (168, 90), (180, 125), (188, 165), (200, 210), (205, 235), (228, 250), (240, 290),
                 (255, 340), (290, 348), (300, 365), (310, 430), (318, 480), (330, 530), (345, 580), (360, 598), (410, 603),
                 (455, 600), (468, 560), (478, 515), (490, 508), (515, 480), (545, 470), (565, 440), (550, 415), (515, 408),
                 (495, 380), (480, 330), (470, 290), (475, 240), (500, 240), (497, 200), (500, 165), (515, 157), (530, 180),
                 (535, 220), (560, 252), (590, 240), (598, 200), (600, 15)],
        "lake_open": True,  # The sheet cuts the lake at its north edge: the outline stays open there.
        "old_label": None, "now_label": "בריכות אידוי", "now_at": (-7, -39),
        "extra": "ב־1806 היה האגן הדרומי מלא מים, ולכן קו החוף שונה גם בגלל נסיגת הים ולא רק בגלל השרטוט. ",
        "story": [
            (0, "לראשונה מציירים את הלשון", "זאטצן סייר בשטח ב־1806. במפה שלו מופיעים חצי האי הלשון והאגן הדרומי, עם שמות ערביים."),
            (12, "מניחים את המפה על השטח", "המפה כמעט פונה לצפון: מספיק סיבוב קטן."),
            (32, "המים של היום, מעל המפה הישנה", "במקום האגן הדרומי שצייר זאטצן יש היום בריכות אידוי."),
            (52, "המקומות זזים למקומם האמיתי", "מצדה כמעט במקומה. אל־מזרעה וא־צאפי צוירו קרובות מדי זו לזו."),
            (88, "מפה של מי שהיה שם", "צורת הים כבר דומה למציאות. חלק מהציונים, כמו מצדה, נוספו אולי רק ב־1859."),
        ],
        "sources": [("כיתוב האיור: הלשון, האגן הדרומי, המעברה והתוספות של 1859", "fig-a07-07"),
                    ("זאטצן, השמות הערביים והמעברה על מיצר לינטש", "a07-p013"),
                    ("בריכות האידוי של מפעלי ים המלח באגן הדרומי", "a34-p038")],
    },
}


def km(lat: float, lon: float) -> tuple[float, float]:
    """Kilometres east and north of (LAT0, LON0)."""
    return (lon - LON0) * km_per_degree_lon(LAT0), (lat - LAT0) * KM_PER_DEG_LAT


def wikidata_point(item: str) -> tuple[float, float]:
    path = WIKIDATA / f"{item}.json"
    if not path.exists():
        time.sleep(1)  # Wikidata limits bursts from one address.
    data = json.loads(download(f"https://www.wikidata.org/wiki/Special:EntityData/{item}.json", path))
    values = [c["mainsnak"]["datavalue"]["value"] for c in data["entities"][item]["claims"]["P625"]]
    points = [(v["latitude"], v["longitude"]) for v in values]
    if len(points) == 1:
        return points[0]
    pick = [p for p in points if (round(p[0], 4), round(p[1], 4)) == P625_PICK.get(item)]
    if len(pick) != 1:
        raise SystemExit(f"{item}: {len(points)} P625 values {points}; name one in P625_PICK")
    return pick[0]


def place_point(ref: tuple, osm: list[dict]) -> tuple[tuple[float, float], str]:
    """(lat, lon) and a source URL."""
    match ref:
        case ("wikidata", item):
            return wikidata_point(item), f"https://www.wikidata.org/wiki/{item}"
        case ("osm", node):
            e = osm_element(osm, "node", node)
            return (e["lat"], e["lon"]), f"https://www.openstreetmap.org/node/{node}"
        case ("osm-way-end", way):
            lon, lat = osm_line(osm_element(osm, "way", way))[-1]
            return (lat, lon), f"https://www.openstreetmap.org/way/{way}"
    raise SystemExit(f"unknown place reference {ref}")


class Similarity:
    """Pixel (x, y down) -> km (east, north) as one complex number: z_km = s * (x - iy) + t."""

    def __init__(self, s: complex, t: complex):
        self.s, self.t = s, t

    @classmethod
    def fit(cls, pixels: list[tuple[float, float]], kms: list[tuple[float, float]]) -> "Similarity":
        """Least squares on the places."""
        if len(pixels) < 3:
            raise SystemExit("a similarity fit with residuals needs at least 3 places")
        rows, rhs = [], []
        for (x, y), (e, n) in zip(pixels, kms):
            rows += [[x, y, 1, 0], [-y, x, 0, 1]]
            rhs += [e, n]
        a, b, c, d = np.linalg.lstsq(np.array(rows, float), np.array(rhs, float), rcond=None)[0]
        return cls(complex(a, b), complex(c, d))

    @classmethod
    def lay(cls, turn: complex, south_px: tuple[float, float], north_px: tuple[float, float],
            south: tuple[float, float], north: tuple[float, float]) -> "Similarity":
        """For a map that is not to scale: turned by `turn`, its lake as long as today's and centred on it."""
        a, b = complex(south_px[0], -south_px[1]), complex(north_px[0], -north_px[1])
        c, d = complex(*south), complex(*north)
        s = abs(d - c) / abs(b - a) * turn
        return cls(s, (c + d) / 2 - s * (a + b) / 2)

    def to_km(self, x: float, y: float) -> tuple[float, float]:
        z = self.s * complex(x, -y) + self.t
        return z.real, z.imag

    def to_pixel(self, e: float, n: float) -> tuple[float, float]:
        z = (complex(e, n) - self.t) / self.s
        return z.real, -z.imag

    def north_deg(self) -> float:
        """Direction of north on the image, clockwise from up."""
        z = 1j / self.s
        return math.degrees(math.atan2(z.real, z.imag)) % 360


def thin(points: list[tuple[float, float]], step: float) -> list[list[float]]:
    out = [points[0]]
    for p in points[1:]:
        if math.dist(p, out[-1]) >= step:
            out.append(p)
    return [[round(x, 1), round(y, 1)] for x, y in out]


def fit_text(places: list[dict], loose: bool) -> str:
    if loose:  # No error numbers for a map that is not to scale.
        return ("מפת פויטינגר אינה בקנה מידה, ולכן אין לה התאמה אמיתית: היא הונחה כך שהים המצויר יושב על הים של היום, "
                "והקווים מראים סדר וכיוון, לא מרחק.")
    fitted = [p for p in places if p["fitted"]]
    rms = math.sqrt(sum(p["km"] ** 2 for p in fitted) / len(fitted))
    worst = max(fitted, key=lambda p: p["km"])
    text = (f"ההנחה חושבה לפי {len(fitted)} מקומות. הסטייה הממוצעת (RMS) היא \u2068{rms:.1f}\u2069 ק\"מ, והגדולה ביותר "
            f"\u2068{worst['km']:.1f}\u2069 ק\"מ ({worst['name']}).")
    for p in places:
        if not p["fitted"]:
            text += f" {p['name']} לא נכלל בחישוב, והוא רחוק \u2068{p['km']:.0f}\u2069 ק\"מ ממקומו."
    return text


def relief_of(frame: tuple[float, float, float, float], ground: np.ndarray, height: int) -> str:
    """Today's relief of the frame, 1.8 pixels per drawing unit."""
    west, east, south, north = frame
    lon = lambda e: LON0 + e / km_per_degree_lon(LAT0)
    lat = lambda n: LAT0 + n / KM_PER_DEG_LAT
    ppd = DEM_PIXELS_PER_DEGREE[90]
    r0, r1 = round((WIDE["north"] - lat(north)) * ppd), round((WIDE["north"] - lat(south)) * ppd)
    c0, c1 = round((lon(west) - WIDE["west"]) * ppd), round((lon(east) - WIDE["west"]) * ppd)
    if min(r0, c0) < 0 or r1 > ground.shape[0] or c1 > ground.shape[1]:
        raise SystemExit(f"frame {frame} leaves the elevation model")
    z = ground[r0:r1, c0:c1]
    rgb = tinted(z, lat(south), lat(north), 1 / ppd, np.abs(z) < 0.01, exaggeration=3.0)
    return webp(rgb, (round(WIDTH * 1.8), round(height * 1.8)), 66)


def build(figure: str, spec: dict, osm: list[dict], water: dict, ground: np.ndarray, osm_date: str) -> dict:
    image = IMAGES / spec["image"]
    with Image.open(image) as im:
        size = im.size
    west, east, south, north = spec["frame"]
    unit = WIDTH / (east - west)
    height = round((north - south) * unit)
    at = lambda e, n: ((e - west) * unit, (north - n) * unit)
    lonlat = lambda points: [at(*km(lat, lon)) for lon, lat in points]
    sea = osm_rings(osm_element(osm, "relation", DEAD_SEA))

    real = {key: place_point(PLACES[key][1], osm) for key, *_ in spec["points"]}
    loose = "lay" in spec
    if loose:
        kms = [km(lat, lon) for ring in sea for lon, lat in ring]
        fit = Similarity.lay(spec["lay"]["turn"], *spec["lay"]["lake_px"], min(kms, key=lambda p: p[1]), max(kms, key=lambda p: p[1]))
    else:
        fitted = [p for p in spec["points"] if p[3]]
        fit = Similarity.fit([p[2] for p in fitted], [km(*real[p[0]][0]) for p in fitted])
    places = []
    for key, printed, (x, y), is_fitted, side in spec["points"]:
        (lat, lon), url = real[key]
        e, n = km(lat, lon)
        fe, fn = fit.to_km(x, y)
        places.append({"key": key, "name": spec.get("names", {}).get(key, PLACES[key][0]), "printed": printed, "side": side,
                       "px": [x, y], "true": [round(v, 1) for v in at(e, n)], "km": None if loose else round(math.hypot(fe - e, fn - n), 2),
                       "fitted": is_fitted, "source": url})
        print(f"{figure} {printed:<28} {'fit' if is_fitted else 'check'} {math.hypot(fe - e, fn - n):6.2f} km")
    turn = fit.north_deg()
    rms = None if loose else math.sqrt(sum(p["km"] ** 2 for p in places if p["fitted"]) / sum(p["fitted"] for p in places))
    print(f"{figure}: RMS {rms}, north {turn:.0f} deg, {abs(fit.s):.4f} km/px, view {WIDTH}x{height}")
    yarmouk, mouth = (km(*place_point(PLACES[k][1], osm)[0]) for k in ("yarmouk", "jordan_mouth"))
    apart = math.dist(yarmouk, mouth)
    origin = (fit.t - complex(west, north)).conjugate() * unit
    DATA.mkdir(exist_ok=True)
    (DATA / f"old-map-{figure}.json").write_text(json.dumps({
        "source": {**DEM_SOURCE, "label": "Copernicus DEM GLO-90", "notice": DEM_NOTICE[90]},
        "points": {"relief": relief_of(spec["frame"], ground, height)}}, ensure_ascii=False) + "\n", encoding="utf-8")
    sources = [{"label": label, "element": element} for label, element in spec["sources"]]
    sources += [
        {"label": f"תבליט: {DEM_NOTICE[90]}", "url": DEM_SOURCE["url"]},
        {"label": "קו החוף, הנהרות ובריכות האידוי של היום: © OpenStreetMap contributors (ODbL)", "url": "https://www.openstreetmap.org/copyright"},
        {"label": "מיקום המקומות: Wikidata ו־OpenStreetMap", "url": "https://www.wikidata.org/wiki/Wikidata:Licensing"},
    ]
    return {
        "figure": figure,
        "kind": "old-map",
        "title": spec["title"],
        "instruction": INSTRUCTION,
        "schematic": COMMON.format(fit=fit_text(places, loose), extra=spec["extra"]),
        "control": {"label": "מהמפה הישנה אל היום", "min": 0, "max": 100, "step": 1, "start": 0, "unit": "%", "hint": 25},
        "marks": [{"value": 0, "label": spec["year"]}, {"value": 45, "label": "זו על זו"}, {"value": 100, "label": "היום"}],
        "view": [0, 0, WIDTH, height],
        "image": f"book/OEBPS/images/{spec['image']}",
        "data": {"map": {"file": f"data/old-map-{figure}.json"}},
        "fit": {"kind": "not to scale: turned, lake on lake" if loose else "similarity", "rms_km": rms and round(rms, 2),
                "north_deg": round(turn, 1), "km_per_px": round(abs(fit.s), 5), "osm_date": osm_date},
        # Scan pixel p (y down) -> drawing units: turn by `angle`, scale, then move to `origin`.
        "sheet": {"size": list(size), "angle": round(-math.atan2(fit.s.imag, fit.s.real), 5), "scale": round(abs(fit.s) * unit, 5),
                  "origin": [round(origin.real, 2), round(origin.imag, 2)]},
        "lake": [list(p) for p in spec["lake"]],
        "lake_open": spec.get("lake_open", False),
        "old_label": spec["old_label"] and list(spec["old_label"]),
        "now_at": [round(v, 1) for v in at(*spec["now_at"])],
        "mover": spec["mover"],
        "places": places,
        "sea": [thin(lonlat(ring), 0.6) for ring in sea],
        "ponds": [thin(lonlat(ring), 0.6) for e in water["ponds"] for ring in osm_rings(e)],
        "rivers": [thin(lonlat(osm_line(e)), 0.6) for e in water["jordan"] + (water["yarmouk"] if loose else [])],
        "texts": {"old": "הים שציירו", "now": spec["now_label"]},
        "story": [{"from": v, "title": title, "text": text.format(yarmouk_km=apart)} for v, title, text in spec["story"]],
        "sources": sources,
    }


def main() -> None:
    if not IMAGES.is_dir():
        raise SystemExit(f"{IMAGES} is missing: build the release tree first (uv run scripts/check.py)")
    raw = overpass("old-maps", QUERY)
    osm_date = json.loads((ROOT / "work" / "maps" / "osm" / "old-maps.json").read_text())["osm3s"]["timestamp_osm_base"]
    water = {"ponds": [e for e in raw if e.get("tags", {}).get("landuse") == "salt_pond"],
             "jordan": [e for e in raw if e["type"] == "way" and e["id"] != YARMOUK_END
                        and e.get("tags", {}).get("waterway") == "river"],
             "yarmouk": overpass("yarmouk", YARMOUK_QUERY)}
    if not all(water.values()):
        raise SystemExit("an Overpass answer has no salt ponds, no Jordan or no Yarmouk")
    ground = wide_heights()
    OUT.mkdir(parents=True, exist_ok=True)
    for figure, spec in MAPS.items():
        data = build(figure, spec, raw, water, ground, osm_date)
        path = OUT / f"{figure}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {path.relative_to(ROOT)} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
