# /// script
# requires-python = ">=3.15"
# dependencies = ["matplotlib==3.11.2", "numpy==2.5.4", "Pillow==13.0.0"]
# ///
"""Build the "old map and today" view of two maps of chapter a07 (the input of map_views.py).

The old map is the picture: upright and still, as printed. A map of today, made in its frame, fades in on the same ground:
1. Places named on the old map are read by eye on the release image (pixel of the symbol, or the middle of the name when
   the map has no symbol). Their real positions come from Wikidata (P625) or OpenStreetMap nodes.
2. A similarity transform (turn, one scale, shift; no shear, no warp) is fitted by least squares from image pixels to
   kilometres east and north of 31.5 N 35.5 E. Its inverse takes today's relief, shore, ponds and places to the sheet.
Only maps with a scale have this view. The Peutinger map and the map of 1584 have none: the page shows them large, alone.

Sources:
- Relief: Copernicus DEM GLO-90, free licence, notice in map_common.DEM_NOTICE[90].
- Today's Dead Sea (relation 9351124), the salt ponds of its southern basin (landuse=salt_pond), the lower Jordan:
  OpenStreetMap via Overpass (© OpenStreetMap contributors, ODbL); element IDs in QUERY and PLACES.
- Wikidata, P625 of each item in PLACES (CC0): https://www.wikidata.org/wiki/<id>
- Release images: books/eli-raz/epub-src-release/OEBPS/images (built by tools/ingest_pdf.py --release); their rights
  are in book.toml and NOTICE.md. The web build serves them as book/OEBPS/images/<name>.

Usage: uv run scripts/old_maps.py   (needs the release EPUB tree; run scripts/check.py once first)
Writes work/oldmaps/<figure>.json and work/oldmaps/old-map-<figure>.json (the relief). Then run scripts/map_views.py.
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
OUT = DATA = ROOT / "work" / "oldmaps"  # map_views.py reads them.
WIKIDATA = ROOT / "work" / "wikidata"
LAT0, LON0 = 31.5, 35.5
KM_PER_DEG_LAT = 110.574
WIDTH = 400  # Drawing units across the sheet.
RELIEF = 1500  # Pixels across the relief: a large screen shows the map about 1100 px wide.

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

COMMON = ("המפה הישנה מוצגת כפי שנדפסה. המפה של היום סובבה והוקטנה כולה יחד אל המסגרת שלה, בלי מתיחה ובלי עיוות. "
          "ההתאמה חושבה לפי {n} מקומות ששמם מופיע במפה הישנה; הסטייה הממוצעת היא כ־\u2068{rms:.0f}\u2069 ק\"מ. {extra}קו החוף של היום הוא מ־OpenStreetMap.")
INSTRUCTION = "הזיזו את המחוון כדי לעבור בין המפה הישנה למפה של היום, באותו שטח."

# Figure -> its view. "points": (place key, name as printed, (x, y) in the image, fitted, side of the label on today's map or None).
# "read_at": the image width at which the pixels were read.
MAPS = {
    "fig-a07-05": {
        "image": "p043-x181-replacement.jpg", "read_at": 1600, "year": "1650", "title": "מפת פולר, 1650",
        "points": [
            ("jerusalem", "Ierusalem", (757, 30), True, "right"),  # Middle of the city drawing.
            ("bethlehem", "Bethlehem", (680, 168), True, "left"),
            ("hebron", "Kirjath-Arba Hebron", (638, 462), True, "left"),
            ("ein_gedi", "Engedi", (1058, 562), True, "left"),
            ("arad", "Arad", (847, 1165), True, "left"),
            ("gaza", "Gaza", (27, 925), True, "right"),
            ("ashkelon", "Askelon", (50, 767), True, "right"),
            ("ashdod", "Ashdod Azotus", (58, 465), True, "right"),
        ],
        "extra": "", "sea_at": (0, 10),
        "sources": [("כיתוב האיור", "fig-a07-05")],
    },
    "fig-a07-07": {
        "image": "p045-x189-replacement.jpg", "read_at": 711, "year": "1806", "title": "מפת זאטצן, 1806",
        "points": [
            ("masada", "Masada aliis", (181, 92), True, "left"),  # Start of the name, at the drawn shore.
            ("sodom", "Dschibbel Usdumm od. Sodom", (232, 540), True, "left"),  # Middle of the name of the ridge.
            ("mazraa", "Gôr el Mesraa", (570, 358), True, "right"),  # Middle of the name of the district.
            ("safi", "Gôr el Szâphia", (580, 540), True, "right"),  # Middle of the name of the district.
        ],
        "extra": "חלק מהציונים שבמפה, כמו מצדה, נוספו אולי רק במהדורה של 1859. ", "sea_at": None,
        "sources": [("כיתוב האיור: הסיור בשטח, חצי האי הלשון, התוספות של 1859", "fig-a07-07")],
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


def relief_of(fit: Similarity, size: tuple[int, int], ground: np.ndarray) -> str:
    """Today's relief in the frame of the sheet, RELIEF pixels wide."""
    ppd = DEM_PIXELS_PER_DEGREE[90]
    column = lambda e: (LON0 + e / km_per_degree_lon(LAT0) - WIDE["west"]) * ppd
    row = lambda n: (WIDE["north"] - LAT0 - n / KM_PER_DEG_LAT) * ppd
    corners = [fit.to_km(x, y) for x in (0, size[0]) for y in (0, size[1])]
    c0, c1 = math.floor(min(column(e) for e, _ in corners)) - 2, math.ceil(max(column(e) for e, _ in corners)) + 2
    r0, r1 = math.floor(min(row(n) for _, n in corners)) - 2, math.ceil(max(row(n) for _, n in corners)) + 2
    if min(r0, c0) < 0 or r1 > ground.shape[0] or c1 > ground.shape[1]:
        raise SystemExit(f"the sheet leaves the elevation model: rows {r0}..{r1}, columns {c0}..{c1}")
    z = ground[r0:r1, c0:c1]
    rgb = tinted(z, WIDE["north"] - r1 / ppd, WIDE["north"] - r0 / ppd, 1 / ppd, np.abs(z) < 0.01, exaggeration=3.0)
    image = Image.fromarray(np.rint(rgb * 255).astype(np.uint8), "RGB")
    width, height = RELIEF, round(RELIEF * size[1] / size[0])
    k = size[0] / width
    at = lambda x, y: (column(fit.to_km(x * k, y * k)[0]) - c0, row(fit.to_km(x * k, y * k)[1]) - r0)
    (ox, oy), (ax, ay), (bx, by) = at(0, 0), at(1, 0), at(0, 1)
    sheet = image.transform((width, height), Image.Transform.AFFINE, (ax - ox, bx - ox, ox, ay - oy, by - oy, oy), Image.Resampling.BICUBIC)
    return webp(np.asarray(sheet) / 255, (width, height), 72)


def build(figure: str, spec: dict, osm: list[dict], water: dict, ground: np.ndarray, osm_date: str) -> dict:
    with Image.open(IMAGES / spec["image"]) as im:
        size = im.size
    grown = size[0] / spec["read_at"]
    points = [(key, printed, (x * grown, y * grown), fitted, side) for key, printed, (x, y), fitted, side in spec["points"]]
    real = {key: place_point(PLACES[key][1], osm) for key, *_ in points}
    fit = Similarity.fit([p[2] for p in points if p[3]], [km(*real[p[0]][0]) for p in points if p[3]])
    unit, height = WIDTH / size[0], round(WIDTH * size[1] / size[0])
    at = lambda e, n: tuple(v * unit for v in fit.to_pixel(e, n))  # Km to drawing units: today's map in the frame of the sheet.
    lonlat = lambda line: [at(*km(lat, lon)) for lon, lat in line]
    places, off = [], []
    for key, printed, (x, y), fitted, side in points:
        (lat, lon), url = real[key]
        e, n = km(lat, lon)
        fe, fn = fit.to_km(x, y)
        off += [math.hypot(fe - e, fn - n)] if fitted else []
        print(f"{figure} {printed:<28} {math.hypot(fe - e, fn - n):6.2f} km")
        if side:
            places.append({"name": spec.get("names", {}).get(key, PLACES[key][0]), "at": [round(v, 1) for v in at(e, n)], "side": side, "source": url})
    rms = math.sqrt(sum(d * d for d in off) / len(off))
    print(f"{figure}: RMS {rms:.2f} km, north {fit.north_deg():.0f} deg, view {WIDTH}x{height}")
    DATA.mkdir(exist_ok=True)
    (DATA / f"old-map-{figure}.json").write_text(json.dumps({
        "source": {**DEM_SOURCE, "label": "Copernicus DEM GLO-90", "notice": DEM_NOTICE[90]},
        "points": {"relief": relief_of(fit, size, ground)}}, ensure_ascii=False) + "\n", encoding="utf-8")
    sources = [{"label": label, "element": element} for label, element in spec["sources"]]
    sources += [
        {"label": f"תבליט: {DEM_NOTICE[90]}", "url": DEM_SOURCE["url"]},
        {"label": "קו החוף, הירדן ובריכות האידוי של היום: © OpenStreetMap contributors (ODbL)", "url": "https://www.openstreetmap.org/copyright"},
        {"label": "מיקום המקומות: Wikidata ו־OpenStreetMap", "url": "https://www.wikidata.org/wiki/Wikidata:Licensing"},
    ]
    return {
        "figure": figure, "kind": "old-map", "title": spec["title"], "instruction": INSTRUCTION,
        "schematic": COMMON.format(n=len(off), rms=rms, extra=spec["extra"]),
        "control": {"label": "המפה הישנה והיום", "min": 0, "max": 100, "step": 1, "start": 0, "unit": "", "play_ms": 7000},
        "marks": [{"value": 0, "label": spec["year"]}, {"value": 100, "label": "היום"}],
        "view": [0, 0, WIDTH, height],
        "image": f"book/OEBPS/images/{spec['image']}",
        "data": {"map": {"file": f"data/old-map-{figure}.json"}},
        "fit": {"kind": "similarity", "rms_km": round(rms, 2), "north_deg": round(fit.north_deg(), 1), "osm_date": osm_date},
        "north_deg": round(fit.north_deg(), 1),
        "sea": [thin(lonlat(ring), 0.5) for ring in osm_rings(osm_element(osm, "relation", DEAD_SEA))],
        "ponds": [thin(lonlat(ring), 0.5) for e in water["ponds"] for ring in osm_rings(e)],
        "rivers": [thin(lonlat(osm_line(e)), 0.5) for e in water["jordan"]],
        "places": places,
        "sea_at": spec["sea_at"] and [round(v, 1) for v in at(*spec["sea_at"])],
        "texts": {"sea": "ים המלח", "north": "צפון"},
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
