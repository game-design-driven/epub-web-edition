# /// script
# requires-python = ">=3.15"
# dependencies = ["matplotlib==3.11.2", "numpy==2.5.4", "Pillow==13.0.0"]
# ///
"""Elevation maps for the two shoreline explorables: the shrinking Dead Sea (fig-a14-24) and Lake Lisan (fig-a34-07).

Each map is a relief image plus a grid of flood levels. The flood level of a cell is the lowest lake level at which water
from the lake reaches that cell (a priority flood from a seed in the lake). The page fills every cell whose flood level
is at or below the chosen lake level, so closed hollows above the lake stay dry.

The Dead Sea map is seen from straight above, north up. The Lisan map is a view from the south, high over the Arava, to
the north: each pixel is a ray through the elevation model, heights stretched EXAGGERATION times. Its flood grid is in
the same view: per pixel, the lowest lake level at which the ray meets the lake before (or at) the ground.

Data:
- Heights: Copernicus DEM GLO-30 (Dead Sea) and GLO-90 (Lisan), free licence; notices in map_common.DEM_NOTICE.
  Acquired 2011-2015. The DEM shows the Dead Sea as one flat surface at -427 m, so it has no shore below that level.
- Evaporation ponds (Dead Sea map only): OpenStreetMap ways and relations tagged landuse=salt_pond, via Overpass, ODbL
  (way 62324950, relation 6475754 on 2026-11-25). Inside the ponds the DEM shows dikes and pond surfaces, not the old
  lake bed. The flood grid gives these cells (and the dikes between them) the level of the sill of the Lynch Strait,
  -399.6 m (Gertman and Hecht 2002): above it the southern basin was part of the lake, below it was cut off.
- Kinneret (Lisan map only): the flat DEM surface around Wikidata Q126982 (32.818906, 35.590033), drawn as water.

Limits:
- Cells are block means of the DEM (about 120 m for the Dead Sea, 360 m for the rift). Narrow channels (the pumping
  canal) and single dikes vanish. Revisit if a map needs features under the cell size.
- Today's heights stand in for the past. Revisit if a source gives a past surface (for example the Lisan rift floor).

Usage: uv run scripts/shoreline_maps.py [dead-sea|lisan]
Writes site/data/shoreline-dead-sea.json and site/data/shoreline-lisan.json ({"source", "points": {map}}).
"""

import base64
import heapq
import io
import json
import math
import sys
import zlib
from pathlib import Path

import numpy as np
from matplotlib.path import Path as PolyPath
from PIL import Image, ImageFilter

from map_common import DEM_NOTICE, DEM_PIXELS_PER_DEGREE, ROOT, dem, hillshade, overpass, osm_rings, relief

DEM_SOURCE = {"label": "Copernicus DEM GLO-30", "url": "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM"}
# Desert tints, darker than the salt and lighter than the water that the page draws on them.
STOPS = [(-430, "#e6d2a8"), (-250, "#dfc391"), (0, "#d3b07a"), (500, "#c19866"), (1000, "#a87f52"), (1700, "#8c6843")]
LAKE = "#62b0b4"  # Kinneret and Mediterranean; still blue under the night tone of dark mode.
DEM_LAKE = -427.0  # The flat Dead Sea surface of the DEM (checked in main()).


def block_mean(z: np.ndarray, f: int) -> np.ndarray:
    rows, cols = z.shape[0] // f, z.shape[1] // f
    return z[: rows * f, : cols * f].reshape(rows, f, cols, f).mean(axis=(1, 3))


def flood_levels(z: np.ndarray, seed: tuple[int, int]) -> np.ndarray:
    """Lowest water level at which a lake that starts at `seed` reaches each cell (4-neighbour priority flood)."""
    rows, cols = z.shape
    level = np.full(z.shape, np.inf, dtype=np.float64)
    level[seed] = z[seed]
    heap = [(float(z[seed]), *seed)]
    while heap:
        h, r, c = heapq.heappop(heap)
        if h > level[r, c]:
            continue
        for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
            if 0 <= rr < rows and 0 <= cc < cols:
                nh = max(h, float(z[rr, cc]))
                if nh < level[rr, cc]:
                    level[rr, cc] = nh
                    heapq.heappush(heap, (nh, rr, cc))
    return level


def cell(lat: float, lon: float, box: dict, f: int) -> tuple[int, int]:
    ppd = DEM_PIXELS_PER_DEGREE[30] / f
    return round((box["north"] - lat) * ppd), round((lon - box["west"]) * ppd)


def packed(level: np.ndarray, base: float, step: float) -> dict:
    """Flood levels as bytes: code = (level - base) / step, 0..255, rows north first; zlib, then base64."""
    codes = np.clip(np.rint((level - base) / step), 0, 255).astype(np.uint8)
    return {"base": base, "step": step, "data": base64.b64encode(zlib.compress(codes.tobytes(), 9)).decode()}


def rgb_of(color: str) -> np.ndarray:
    return np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def tinted(z: np.ndarray, south: float, north: float, step: float, water: np.ndarray | None = None,
           exaggeration: float = 2.0, strength: float = 0.75) -> np.ndarray:
    """Relief colours (0..1) of a height grid with cells of `step` degrees."""
    rgb = relief(z, hillshade(z, south, north, step, exaggeration=exaggeration), STOPS, strength=strength)
    if water is not None:
        rgb[water] = rgb_of(LAKE)
    return rgb


def webp(rgb: np.ndarray, size: tuple[int, int], quality: int) -> str:
    image = Image.fromarray(np.rint(rgb * 255).astype(np.uint8), "RGB").resize(size, Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.save(out, "WEBP", quality=quality, method=6)
    print(f"  relief {size[0]}x{size[1]} {out.tell()} bytes")
    return "data:image/webp;base64," + base64.b64encode(out.getvalue()).decode()


def ponds() -> list[list[list[float]]]:
    """Outer rings of the evaporation ponds of the southern basin as [lon, lat] lists, rounded to about 10 m."""
    box = "30.95,35.33,31.25,35.62"  # South, west, north, east: the southern basin only.
    query = f'[out:json][timeout:120];(way["landuse"="salt_pond"]({box});relation["landuse"="salt_pond"]({box}););out geom;'
    rings = []
    for element in overpass("dead-sea-salt-ponds", query):
        for ring in osm_rings(element):
            rings.append([[round(lon, 4), round(lat, 4)] for lon, lat in ring])
    if not rings:
        raise SystemExit("no salt ponds in the Overpass answer")
    return rings


def pond_cells(rings: list[list[list[float]]], box: dict, shape: tuple[int, int]) -> np.ndarray:
    """True for the cells whose centre lies inside a pond ring."""
    rows, cols = shape
    lon = box["west"] + (np.arange(cols) + 0.5) * (box["east"] - box["west"]) / cols
    lat = box["north"] - (np.arange(rows) + 0.5) * (box["north"] - box["south"]) / rows
    centres = np.column_stack([g.ravel() for g in np.meshgrid(lon, lat)])
    inside = np.zeros(rows * cols, dtype=bool)
    for ring in rings:
        inside |= PolyPath(ring).contains_points(centres)
    return inside.reshape(shape)


def write(name: str, resolution: int, map_: dict) -> None:
    path = ROOT / "site" / "data" / f"shoreline-{name}.json"
    path.write_text(json.dumps({
        "source": {**DEM_SOURCE, "label": f"Copernicus DEM GLO-{resolution}", "notice": DEM_NOTICE[resolution]},
        "method": __doc__.split("\n\n")[1].replace("\n", " "),
        "points": map_,
    }, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"  wrote {path.relative_to(ROOT)} {path.stat().st_size} bytes")


def check_lake(name: str, level: float) -> None:
    if abs(level - DEM_LAKE) > 0.5:
        raise SystemExit(f"{name}: the DEM lake surface is {level}, expected {DEM_LAKE}; check the seed and DEM_LAKE")


SEED = (31.55, 35.47)  # A point in the lake.
SILL = -399.6


def dead_sea() -> None:
    """The relief covers the whole drawing; the flood grid only the box of the lake inside it."""
    print("dead-sea")
    view = {"south": 31.03, "north": 31.79, "west": 35.12, "east": 35.79}
    box = {"south": 31.03, "north": 31.79, "west": 35.33, "east": 35.62}
    f = 4
    z = block_mean(dem(box["west"], box["east"], box["south"], box["north"], 30), f)
    rings = ponds()
    inside = pond_cells(rings, box, z.shape)
    # Close gaps up to about 1 km: the dikes and channels between the ponds.
    closed = Image.fromarray(np.pad(inside, 12, mode="edge").astype(np.uint8) * 255)
    closed = np.asarray(closed.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9)))[12:-12, 12:-12] > 0
    level = flood_levels(np.where(closed, SILL, z), cell(*SEED, box, f))
    level = np.where(closed, SILL, level)
    # South of the ponds, drop dikes under 600 m wide: they would show as dashes in the water of 1930.
    south = slice(round((box["north"] - 31.13) * DEM_PIXELS_PER_DEGREE[30] / f), None)
    opened = level[south]
    for pick in (np.min, np.max):
        padded = np.pad(opened, 2, mode="edge")
        opened = pick(np.lib.stride_tricks.sliding_window_view(padded, (5, 5)), axis=(2, 3))
    level[south] = opened
    check_lake("dead-sea", float(level[cell(*SEED, box, f)]))
    wide = block_mean(dem(view["west"], view["east"], view["south"], view["north"], 30), 3)
    rgb = tinted(wide, view["south"], view["north"], 3 / DEM_PIXELS_PER_DEGREE[30])
    km = 111.32 * math.cos(math.radians(31.41))
    ratio = ((view["north"] - view["south"]) * 110.57) / ((view["east"] - view["west"]) * km)
    write("dead-sea", 30, {
        "view": [view[k] for k in ("south", "west", "north", "east")],
        "bounds": [box[k] for k in ("south", "west", "north", "east")],
        "cols": z.shape[1], "rows": z.shape[0], "dem_lake": DEM_LAKE,
        "flood": packed(level, -428.0, 0.2),
        "relief": webp(rgb, (720, round(720 * ratio)), 66),
        "ponds": rings,
    })


# The Lisan view. Kilometres: x east and y north of ORIGIN, z up (stretched).
ORIGIN = (31.7, 35.5)
EXAGGERATION = 4.0
CAMERA = (0.0, -245.0, 235.0)  # Over the Arava, looking north and down.
LOOK_AT = (0.0, 4.0, 0.0)
SCREEN = (400, 540)  # Drawing units; the page draws the map in this box.
FOCAL = 930.0  # In drawing units.
SEA_TILE = (33, 34)  # Only Mediterranean: Copernicus has no file for it.


WIDE = {"south": 30.0, "north": 34.0, "west": 34.0, "east": 37.0}


def wide_heights() -> np.ndarray:
    """GLO-90 heights of the box WIDE; the Mediterranean is 0."""
    return np.vstack([np.hstack([np.zeros((1200, 1200), np.float32) if (lat, lon) == SEA_TILE else dem(lon, lon + 1, lat, lat + 1, 90)
                                 for lon in (34, 35, 36)]) for lat in (33, 32, 31, 30)])


def camera_axes() -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    eye, at = np.array(CAMERA), np.array(LOOK_AT)
    forward = (at - eye) / np.linalg.norm(at - eye)
    right = np.cross(forward, [0, 0, 1])
    right /= np.linalg.norm(right)
    return eye, forward, right, np.cross(right, forward)


def lisan_xyz(lat: float, lon: float, metres: float) -> np.ndarray:
    return np.array([(lon - ORIGIN[1]) * 111.32 * math.cos(math.radians(ORIGIN[0])), (lat - ORIGIN[0]) * 110.57,
                     metres / 1000 * EXAGGERATION])


def lisan_point(lat: float, lon: float, metres: float) -> list[float]:
    """A place in drawing units."""
    eye, forward, right, up = camera_axes()
    d = lisan_xyz(lat, lon, metres) - eye
    k = FOCAL / (d @ forward)
    return [round(SCREEN[0] / 2 + k * (d @ right), 1), round(SCREEN[1] / 2 - k * (d @ up), 1)]


def lisan() -> None:
    print("lisan")
    area = WIDE
    # Cells of 180 m: about one pixel of the picture. Flood levels at 360 m, in the rift only.
    ground = block_mean(wide_heights(), 2)
    ppd = DEM_PIXELS_PER_DEGREE[90] // 2
    f, rift = 2, {"south": 30.6, "north": 33.0, "west": 35.15, "east": 35.75}
    r0, r1 = round((area["north"] - rift["north"]) * ppd), round((area["north"] - rift["south"]) * ppd)
    c0, c1 = round((rift["west"] - area["west"]) * ppd), round((rift["east"] - area["west"]) * ppd)
    z = block_mean(ground[r0:r1, c0:c1], f)
    at = lambda lat, lon: (round((rift["north"] - lat) * ppd / f), round((lon - rift["west"]) * ppd / f))
    level = flood_levels(z, at(*SEED))
    check_lake("lisan", float(level[at(*SEED)]))
    kinneret = flood_levels(z, at(32.818906, 35.590033)) <= z[at(32.818906, 35.590033)] + 0.5
    print(f"  water reaches the Kinneret at {level[at(32.818906, 35.590033)]:.0f} m, "
          f"the valley east of Beit She'an at {level[at(32.496111, 35.56)]:.0f} m")
    up2 = lambda a: np.repeat(np.repeat(a, f, axis=0), f, axis=1)
    flood = np.full(ground.shape, np.inf, np.float32)
    flood[r0:r1, c0:c1] = up2(level)
    water = np.abs(ground) < 0.01  # The Mediterranean.
    water[r0:r1, c0:c1] |= up2(kinneret)
    colours = tinted(ground, area["south"], area["north"], 1 / ppd, water, exaggeration=4.0, strength=0.7).astype(np.float32)

    # One ray per pixel, 1.8 pixels per drawing unit, marched down in steps of 4 m. A first pass with few rays over the
    # highest ground of each block finds where the rays of each 8 x 8 tile can start.
    scale, tile, block = 1.8, 8, 8
    w, h = round(SCREEN[0] * scale), round(SCREEN[1] * scale)
    eye, forward, right, up = (a.astype(np.float32) for a in camera_axes())
    px, py = np.meshgrid((np.arange(w) + 0.5) / scale - SCREEN[0] / 2, SCREEN[1] / 2 - (np.arange(h) + 0.5) / scale)
    ray = (forward * FOCAL + px[..., None].astype(np.float32) * right + py[..., None].astype(np.float32) * up)
    if ray[..., 2].max() >= -1:
        raise SystemExit("a ray does not reach the ground: tilt the camera down")
    ray /= -ray[..., 2:3]  # One step of 1 goes down 1 km (stretched).
    kx = 111.32 * math.cos(math.radians(ORIGIN[0]))

    def cells_at(rays: np.ndarray, metres: np.ndarray, grid: np.ndarray, size: int) -> tuple[np.ndarray, np.ndarray]:
        p = eye[:2] + rays[:, :2] * (eye[2] - metres * (EXAGGERATION / 1000))[:, None]
        col = ((p[:, 0] / kx + ORIGIN[1] - area["west"]) * ppd / size).astype(np.int32)
        row = ((area["north"] - ORIGIN[0] - p[:, 1] / 110.57) * ppd / size).astype(np.int32)
        return np.clip(row, 0, grid.shape[0] - 1), np.clip(col, 0, grid.shape[1] - 1)

    highest = ground.reshape(ground.shape[0] // block, block, ground.shape[1] // block, block).max(axis=(1, 3))
    padded = np.pad(highest, 1, mode="edge")
    highest = np.max([np.roll(padded, (a, b), (0, 1)) for a in (-1, 0, 1) for b in (-1, 0, 1)], axis=0)[1:-1, 1:-1]
    few = ray[tile // 2::tile, tile // 2::tile]
    start = np.full(few.shape[:2], 1800.0, np.float32).ravel()
    flat = few.reshape(-1, 3)
    live = np.arange(len(flat))
    while len(live):
        rows_, cols_ = cells_at(flat[live], start[live], highest, block)
        live = live[(highest[rows_, cols_] < start[live]) & (start[live] > -440)]
        start[live] -= 8
    start = np.maximum(start + 60, -100.0)  # Never below the highest lake level: the ray must cross its surface.
    start = np.repeat(np.repeat(start.reshape(few.shape[:2]), tile, 0), tile, 1)
    start = np.pad(start, ((0, max(0, h - start.shape[0])), (0, max(0, w - start.shape[1]))), mode="edge")[:h, :w].ravel()

    ray = ray.reshape(-1, 3)
    metres = start.copy()
    code = np.full(len(ray), np.inf, np.float32)
    rgb = np.zeros((len(ray), 3), np.float32)
    live = np.arange(len(ray))
    while len(live):
        m = metres[live]
        row, col = cells_at(ray[live], m, ground, 1)
        fl = flood[row, col]
        wet = fl <= m
        code[live[wet]] = m[wet]  # Later samples are lower: the last one is the lowest lake level seen by the ray.
        ends = (ground[row, col] >= m) | (m <= -440)
        done = live[ends]
        code[done] = np.minimum(code[done], fl[ends])
        rgb[done] = colours[row[ends], col[ends]]
        live = live[~ends]
        metres[live] -= 4
    # Haze: far ground pales, so the eye reads depth.
    far = np.clip((np.arange(h)[::-1] / h - 0.45) / 0.55, 0, 1)[:, None, None] ** 1.5 * 0.55
    rgb = rgb.reshape(h, w, 3) * (1 - far) + rgb_of("#efe4cf") * far
    small = np.asarray(Image.fromarray(code.reshape(h, w)).resize((SCREEN[0], SCREEN[1]), Image.Resampling.NEAREST))
    points = {name: lisan_point(*where) for name, where in {
        "kinneret": (32.818906, 35.590033, -212), "beit_shean": (32.496111, 35.498889, -120),
        "masada": (31.3156, 35.3539, 50), "hatzeva": (30.7677, 35.2802, -135), "lake": (31.55, 35.48, -300)}.items()}
    write("lisan", 90, {
        "screen": list(SCREEN), "cols": SCREEN[0], "rows": SCREEN[1], "dem_lake": DEM_LAKE,
        "exaggeration": EXAGGERATION, "flood": packed(small, -430.0, 1.2),
        "relief": webp(np.clip(rgb, 0, 1), (w, h), 66), "points": points,
    })


if __name__ == "__main__":
    for job in sys.argv[1:] or ["dead-sea", "lisan"]:
        {"dead-sea": dead_sea, "lisan": lisan}[job]()
