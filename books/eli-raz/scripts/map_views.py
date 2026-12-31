# /// script
# requires-python = ">=3.15"
# dependencies = ["Pillow==13.0.0", "numpy==2.5.4", "scipy"]
# ///
"""Hebrew names on the old maps of chapter a07: site/map-views/fig-a07-0{2,4,5,7}.json (tools/web/73_map_views.py).

Each map has the view "names in Hebrew", the untouched original and, where the map has a scale, today's map of the same ground.
On the three line maps a Hebrew name stands in place of the printed one: "erase" holds the boxes of the printed letters, and
only strokes that lie inside a box go (without_names), so shores, rivers and hills stay whole. The map of
Fuller is a dense engraving: its labels stand beside the names of the main places.

The names: read letter by letter on the enlarged print, and written as this book writes them (a07: יריחו, גילגל, בית חוגלה,
קלירוהי, קוסטיגאן, מולינה, הר הזיתים, הירמוך, פילדלפיה (רבת עמון); a16: מזרעה; a27: סאפי; a34: סדום). Biblical names that the book
does not mention keep their form in the Bible (Zeboim צבויים, Aroer ערוער, vallis benedictionis עמק ברכה, 2 Chr 20:26; vallis
Salinarum גיא המלח, 2 Sam 8:13; Middin מדין, Josh 15:61). Five names on the map of Seetzen stay as printed, because the reading
is not certain: Ziplis, Zib, Wady el Jehien, Dauar, Moetan.

Usage: uv run scripts/map_views.py   (needs the data of scripts/old_maps.py)
"""
import base64
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import label

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
MEDIA = SITE / "media" / "old-maps"
IMAGES = ROOT / "epub-src-release" / "OEBPS" / "images"

# name, boxes to erase (x, y, width, height, turn in degrees), then options: at (text centre), size, turn.
# Pixels of an enlargement of the map: x = x0 + px / k.
Name = tuple


def names(items: list[tuple], x0: float = 0, y0: float = 0, k: float = 1, grow: float = 1) -> list[dict]:
    out = []
    for text, erase, *rest in items:
        opt = rest[0] if rest else {}
        boxes = [[round(x0 + x / k, 1), round(y0 + y / k, 1), round(w / k, 1), round(h / k, 1), (r or [0])[0]] for x, y, w, h, *r in erase]
        x, y, w, h, turn = boxes[0]
        at = [round(x0 + opt["at"][0] / k, 1), round(y0 + opt["at"][1] / k, 1)] if "at" in opt else [round(x + w / 2, 1), round(y + h / 2, 1)]
        turn = opt.get("turn", turn)
        room = (h if abs(turn) in (90, 270) and w < h else w)
        size = opt["size"] * grow / k if "size" in opt else min(max(min(w, h) * 0.95, 20), room / (max(len(text), 3) * 0.47))
        # "wipe": letters that touch another line. Their small box goes white, line and all.
        wipe = [[round(x0 + a / k, 1), round(y0 + b / k, 1), round(c / k, 1), round(d / k, 1), (r or [0])[0]] for a, b, c, d, *r in opt.get("wipe", [])]
        out.append({"text": text, "wipe": wipe, "at": at, "size": round(size, 1), **({"turn": turn} if turn else {}), "erase": boxes})
    return out


PEUTINGER = names([
    ("הר הזיתים", [(200, 70, 222, 36)], {"size": 34}), ("יריחו", [(532, 8, 165, 34)], {"size": 34}),
    ("נהר הירדן", [(490, 112, 200, 34, -5)], {"size": 30}), ("אגם האספלט", [(160, 150, 246, 40, 5)], {"size": 32}),
    ("נהר הירמוך", [(446, 236, 262, 40, 20)], {"size": 30, "at": (606, 240)}), ("פילדלפיה (רבת עמון)", [(14, 208, 166, 32, -4)], {"size": 19}),
], k=0.4)

Z1 = 1.5
MAP_1584 = names([
    ("נחל דיבון", [(142, 42, 38, 128), (150, 178, 36, 60, -20), (176, 226, 40, 74, -32)], {"at": (160, 118), "turn": 78, "size": 31}),
    ("ערוער", [(324, 102, 62, 44), (225, 104, 66, 44)], {"size": 30, "at": (368, 122)}), ("הרי העברים", [(90, 404, 150, 70)], {"size": 32}),
    ("נבו", [(124, 646, 98, 42)], {"size": 34}), ("קלירוהי", [(148, 764, 166, 40)], {"size": 33}), ("הר נבו", [(158, 861, 134, 34)], {"size": 32}),
    ("מכוור", [(196, 932, 210, 44)], {"size": 34}), ("בית עברה", [(58, 1062, 184, 40)], {"size": 33}),
    ("בית חוגלה", [(440, 1140, 82, 38), (362, 1140, 46, 38)], {"at": (508, 1172), "size": 24}),
    ("מנזר יוחנן הקדוש", [(246, 1178, 160, 36), (434, 1180, 50, 34)], {"size": 22, "at": (322, 1200)}), ("צוער", [(510, 1108, 100, 40)], {"size": 30, "at": (552, 1120)}),
    ("הר עין גדי", [(638, 1104, 272, 62)], {"size": 40}), ("מצדה", [(880, 1152, 150, 48)], {"size": 34}), ("גילגל", [(108, 1210, 150, 44)], {"size": 34}),
    ("עמק ברכה", [(494, 1196, 406, 56), (688, 1254, 72, 38)], {"size": 44}),
    ("הר קרנטל", [(356, 1270, 176, 36, 14), (426, 1306, 80, 34, 14)], {"size": 30}), ("מעיין אלישע", [(150, 1296, 176, 38)], {"size": 28, "at": (256, 1318), "wipe": [(164, 1298, 48, 34)]}),
    ("בית עברה", [(658, 1300, 176, 40)], {"size": 32}), ("הרודיון", [(442, 1348, 156, 38)], {"size": 32}), ("מר סבא", [(802, 1380, 162, 44)], {"size": 32, "at": (884, 1414)}),
    ("אדומים", [(348, 1390, 148, 38)], {"size": 32}), ("יריחו", [(102, 1420, 122, 38), (240, 1424, 14, 30)], {"size": 32}),
    ("יהודה", [(286, 1434, 372, 62)], {"size": 58}), ("מדין", [(948, 1452, 114, 42)], {"size": 32}),
    ("אדמה", [(832, 310, 160, 48)], {"size": 36}), ("סדום", [(716, 680, 172, 50)], {"size": 36}),
], k=Z1, grow=1.28) + names([
    ("צבויים", [(942, 408, 162, 52)], {"size": 32}), ("עמורה", [(682, 768, 172, 42)], {"size": 32}),
    ("מדבר מעון", [(492, 1146, 402, 54)], {"size": 40}), ("הר הכרמל", [(448, 1222, 284, 58, 13)], {"size": 32}),
], x0=600, k=1.3023, grow=1.25) + names([
    ("ים המוות, הים המלוח", [(370, 288, 886, 56)], {"size": 50}), ("או ים המלח, אגם האספלט", [(334, 354, 984, 58), (336, 404, 50, 22)], {"size": 46}),
    ("לפנים גיא המלח, מפורסם בפוריותו ובנועמו.", [(678, 416, 846, 44)], {"size": 32}),
    ("לאחר שנהפכה סדום, היה לשממה הנראית היום.", [(678, 460, 846, 44)], {"size": 32}),
    ("עקבות מופלאים של נקמת האל.", [(678, 504, 846, 46)], {"size": 32}),
])

Z4 = 1000 / 840
# Seetzen: the book prints a copy of the south end of plate II of the Kruse edition, vol. 4, Berlin 1859. The plate itself:
# https://digi.ub.uni-heidelberg.de/diglit/seetzen1859bd4/0566 (Public Domain Mark). It reads "Ziph s. Zib" (Ziph or Zib),
# "(Moctaa)", "Wady el Jemen", "Salzsaeule?" where the copy has "Ziplis Zib", "(Moetan)", "Wady el Jehien", "Salzsaeule".
# Seetzen's text: el Moktaa is the ford (vol. 1), Wady el Jemen the valley at Ockbet el Treije (vol. 3, p. 12-13), a Dauar a
# camp of Bedouin tents (vol. 1 and 3), el Karahhy the stream into the south end of the sea (vol. 4).
SEETZEN = names([
    ("(מצדה, לפי אחרים)", [(512, 234, 380, 52)], {"size": 36}), ("סבה", [(232, 262, 178, 46)], {"size": 38}),
    # Four names that the book's copy garbles, read from the plate of 1859 and Seetzen's text (see the note at SEETZEN).
    ("זיף", [(468, 296, 112, 56)], {"size": 36}), ("או זיב", [(240, 300, 190, 54)], {"size": 34}), ("ואדי אל־ימן", [(128, 1560, 364, 104, -30)], {"size": 34, "turn": -30}),
    ("(אל־מקטע)", [(960, 980, 230, 60, -15)], {"size": 34, "turn": -14, "at": (1100, 1042)}), ("(מאהל)", [(1730, 86, 240, 58)], {"size": 34}), ("דיר", [(330, 604, 88, 50)], {"size": 40}),
    ("מעיין", [(258, 722, 306, 60, -2)], {"size": 38}), ("כרמים", [(114, 1274, 248, 52, -20)], {"size": 38}), ("נחל אכזב", [(156, 1318, 240, 56, -17)], {"size": 36}),
    ("עקבת אל־טרייה", [(30, 1510, 190, 60, -18), (262, 1410, 134, 60, -14)], {"at": (180, 1522), "turn": -19, "size": 36}),
    ("תל אל־מסגל", [(836, 850, 210, 74, -36), (696, 1000, 146, 56, -30)], {"at": (888, 926), "turn": -37, "size": 34, "wipe": [(842, 920, 54, 60, -30)]}),
    ("(גל האבנים אל־חראבה)", [(752, 1092, 500, 42)], {"size": 34}), ("נציב המלח?", [(772, 1137, 210, 44)], {"size": 36}),
    ("הר המלח", [(794, 1446, 50, 218)], {"turn": -86, "size": 34, "wipe": [(792, 1606, 46, 60)]}),
    ("ג'בל אוסדום או סדום", [(660, 1190, 58, 480, 4), (636, 1650, 52, 275, 3)], {"at": (674, 1560), "turn": -86, "size": 36, "wipe": [(638, 1872, 46, 42)]}),
    ("ג'בל אל־מלח", [(690, 1622, 36, 300)], {"at": (707, 1790), "turn": -88, "size": 30}),
    ("עמק המלח של העברים", [(822, 1284, 42, 104, -12), (860, 1408, 60, 210, -14), (926, 1650, 64, 236, -10)], {"at": (902, 1580), "turn": 75, "size": 34}),
], k=1.25, grow=1.3) + names([
    ("(כף קוסטיגאן)", [(280, 358, 292, 48)], {"size": 34, "wipe": [(546, 360, 26, 40)]}), ("גל אבנים", [(214, 756, 276, 50)], {"size": 36}),
    ("(כף מולינה)", [(280, 1144, 312, 52)], {"size": 36}), ("המעברה", [(80, 892, 138, 66, -14), (-14, 940, 60, 62, -14)], {"size": 36, "at": (130, 936)}),
    ("גופרית", [(444, 470, 60, 262, -4)], {"at": (476, 590), "turn": 82, "size": 34}), ("טבעית", [(496, 792, 60, 236, -4)], {"at": (520, 850), "turn": 82, "size": 32}),
    ("מלח ליד מי הים", [(598, 690, 58, 482, -3)], {"at": (628, 812), "turn": 86, "size": 32}),
    ("ע'ור אל־מזרעה", [(390, 930, 484, 58)], {"size": 42}), ("ע'ור א־סאפי", [(388, 1414, 552, 62)], {"size": 44}),
    ("(מי נמירה)", [(452, 1258, 446, 54, -10)], {"size": 38}), ("אל־קראחי", [(438, 1640, 170, 50, 62), (456, 1524, 44, 64)], {"at": (532, 1650), "turn": 64, "size": 34, "wipe": [(534, 1726, 56, 56)]}),
], x0=760, k=Z4, grow=1.3) + names([("לשון", [(772, 1012, 300, 62)], {"size": 58}), ("הים", [(818, 1112, 204, 58)], {"size": 58})])

# Fuller, 1650: a label beside each name, on paper. Pixels of the 1600 px image.
FULLER = [("ירושלים", 757, 78), ("בית לחם", 680, 205), ("חברון", 638, 500), ("עין גדי", 1010, 600), ("ערד", 847, 1205), ("עזה", 62, 965), ("אשקלון", 78, 805),
          ("אשדוד", 78, 505), ("צבויים", 1216, 268), ("סדום", 1414, 458), ("עמורה", 1338, 862), ("אדמה", 1266, 1118), ("ים המוות, ים המלח, אגם האספלט", 1318, 648), ("הארנון", 1498, 62)]


def media(name: str, source: Path) -> dict:
    MEDIA.mkdir(parents=True, exist_ok=True)
    target = MEDIA / name
    if source != target:
        target.write_bytes(source.read_bytes())
    with Image.open(target) as im:
        return {"image": f"site/media/old-maps/{name}", "width": im.width, "height": im.height}


def without_names(figure: str, source: str, items: list[dict]) -> dict:
    """The map without the printed letters: every connected stroke with most of its ink inside one name's boxes goes."""
    grey = np.asarray(Image.open(IMAGES / source).convert("L")).copy()
    strokes, count = label(grey < 205, structure=np.ones((3, 3)))
    ink = np.bincount(strokes.ravel(), minlength=count + 1)
    ys, xs = np.mgrid[0:grey.shape[0], 0:grey.shape[1]]
    gone = np.zeros(count + 1, bool)
    wiped = np.zeros(grey.shape, bool)
    def box(x, y, w, h, turn, spare):
        a, dx, dy = math.radians(turn), xs - (x + w / 2), ys - (y + h / 2)
        return (abs(dx * math.cos(a) + dy * math.sin(a)) <= w / 2 + spare) & (abs(-dx * math.sin(a) + dy * math.cos(a)) <= h / 2 + spare)
    for item in items:
        inside = np.zeros(grey.shape, bool)
        for x, y, w, h, turn in item.pop("erase"):
            inside |= box(x, y, w, h, turn, 3)
        for x, y, w, h, turn in item.pop("wipe"):
            wiped |= box(x, y, w, h, turn, 0)
        within = np.bincount(strokes[inside], minlength=count + 1)
        gone |= within > 0.72 * np.maximum(ink, 1)
    gone[0] = False
    mask = gone[strokes]
    for _ in range(3):  # The soft edge of each letter goes with it.
        mask = mask | np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1)
    keep = (strokes > 0) & ~gone[strokes]
    grey[(mask & ~keep) | wiped] = 255
    MEDIA.mkdir(parents=True, exist_ok=True)
    target = MEDIA / f"{figure}-he.webp"
    Image.fromarray(grey).save(target, "WEBP", quality=80, method=6)
    return {"image": f"site/media/old-maps/{target.name}", "width": grey.shape[1], "height": grey.shape[0], "names": items}


def printed(figure: str, source: str, name: str = "printed", quality: int = 94) -> dict:
    """The map as the book prints it, not enlarged and not sharpened."""
    MEDIA.mkdir(parents=True, exist_ok=True)
    target = MEDIA / f"{figure}-{name}.webp"
    Image.open(ORIGINALS / source).convert("RGB").save(target, "WEBP", quality=quality, method=6)
    return media(target.name, target)


def book(name: str) -> dict:
    with Image.open(IMAGES / name) as im:
        return {"image": f"book/OEBPS/images/{name}", "width": im.width, "height": im.height}


SHORT = {"גור אל־מזרעה": "ע'ור אל־מזרעה", "גור א־צאפי": "ע'ור א־סאפי", "אשדוד העתיקה": "אשדוד"}  # As on the old map.


def today(figure: str) -> dict:
    """Today's map in the frame of the sheet, from the data of old_maps.py (drawing units: 400 across)."""
    folder = ROOT / "work" / "oldmaps"
    spec = json.loads((folder / f"{figure}.json").read_text())
    file = folder / f"relief-{figure}.webp"
    file.write_bytes(base64.b64decode(json.loads((folder / f"old-map-{figure}.json").read_text())["points"]["relief"].split(",", 1)[1]))
    view = media(f"{figure}-today.webp", file)
    k = view["width"] / 400
    line = lambda points, close: "M" + "L".join(f"{x * k:.0f} {y * k:.0f}" for x, y in points) + ("Z" if close else "")
    view["paths"] = [
        {"class": "river", "d": "".join(line(r, False) for r in spec["rivers"])}, {"class": "pond", "d": "".join(line(r, True) for r in spec["ponds"])},
        {"class": "sea", "d": "".join(line(r, True) for r in spec["sea"])}]
    view["names"] = [{"text": SHORT.get(p["name"], p["name"]), "at": [round(p["at"][0] * k, 1), round(p["at"][1] * k, 1)], "size": 32, "side": p["side"], "dot": True}
                     for p in spec["places"] if 0 <= p["at"][0] <= 400 and 0 <= p["at"][1] <= view["height"] / k]
    if spec["sea_at"]:
        view["names"].append({"text": "ים המלח", "at": [round(v * k, 1) for v in spec["sea_at"]], "size": 36, "on": "water"})
    view["north"] = spec["north_deg"]
    return view


def write(figure: str, title: str, views: list[tuple[str, dict]]) -> None:
    (SITE / "map-views").mkdir(exist_ok=True)
    (SITE / "map-views" / f"{figure}.json").write_text(json.dumps(
        {"figure": figure, "title": title, "views": [{"tab": tab, **view} for tab, view in views]}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(figure, [tab for tab, _ in views])


ORIGINALS = ROOT / "work" / "printed-maps"  # The printed images, before any replacement.
TODAY = ("תבליט: \u2066produced using Copernicus WorldDEM™-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS "
         "by the European Union and ESA; all rights reserved\u2069. קו החוף, הירדן ובריכות האידוי: \u2066© OpenStreetMap contributors (ODbL)\u2069. מקומות: Wikidata.")
HE, OLD, NOW = "שמות בעברית", "המפה המקורית", "המקום היום"
if __name__ == "__main__":
    he = lambda view, more="": (HE, {**view, "note": "השמות בעברית נוספו במהדורה זו." + more})
    now = lambda figure: (NOW, {**today(figure), "note": "אותו שטח ובאותו קנה מידה, בקירוב. " + TODAY})
    write("fig-a07-02", "מפת פויטינגר, המאה הרביעית", [he(without_names("fig-a07-02", "p040-x169-replacement.jpg", PEUTINGER)), (OLD, printed("fig-a07-02", "p040-x169.jpeg"))])
    write("fig-a07-04", "מפה לטינית, 1584", [he(without_names("fig-a07-04", "p042-x177-replacement.jpg", MAP_1584)), (OLD, printed("fig-a07-04", "p042-x177.png")),
                                            # Same coast, names and Latin text (compared 2026-12-31). Commons: File:Abraham_Ortelius,_Terra_Sancta_(FL199985668_2368835).jpg
                                            ("מפת אורטליוס", {**printed("fig-a07-04", "ortelius-terra-sancta-dead-sea.jpg", "ortelius", 55), "note": "המפה שבספר נעשתה, ככל הנראה, לפי מפת ארץ הקודש של לאיקסטיין וסחרוטן, שפרסם אברהם אורטליוס. כאן קטע ממנה בהדפסה מ־1598. סריקה: אוסף המפות ע\"ש ערן לאור, הספרייה הלאומית, דרך ויקישיתוף, נחלת הכלל."})])
    write("fig-a07-05", "מפת פולר, 1650", [he({**book("p043-x181-replacement.jpg"), "names": [{"text": s, "at": [x, y], "size": 34, "paper": True} for s, x, y in FULLER]}, " סומנו המקומות העיקריים."),
                                           (OLD, book("p043-x181-replacement.jpg")), now("fig-a07-05")])
    write("fig-a07-07", "מפת זאטצן, 1806", [he(without_names("fig-a07-07", "p045-x189-replacement.jpg", SEETZEN), " שמות שהשתבשו בהעתקה תורגמו לפי הלוח המקורי מ־1859."),
                                            (OLD, printed("fig-a07-07", "p045-x189.png")),
                                            ("הלוח מ־1859", {**printed("fig-a07-07", "seetzen-1859-plate-2-south.jpg", "plate", 80), "note": "קטע מלוח 2 בכרך הרביעי של ספר מסעותיו של זאטצן, ברלין 1859. סריקה: ספריית אוניברסיטת היידלברג, נחלת הכלל."}),
                                            now("fig-a07-07")])
