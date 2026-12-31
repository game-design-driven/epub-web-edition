"""Views of a printed map (map-views/<figure ID>.json, for example from books/eli-raz/scripts/map_views.py): the map with its
names in the language of the book, the untouched original, today's map of the same ground. site/features/77-map-views.js
shows one view at a time, with a tab for each. Without JavaScript the printed figure stays.

{"figure", "title", "views": [{
  "tab", "note"?: a line under the map, with its credits, "image": a path in the site ("book/…") or a file of the book folder ("site/media/…"), "width", "height",
  "names"?: [{"text", "at": [x, y], "size", "turn"?, "paper"?, "side"?, "dot"?, "on"?}],
  "paths"?: [{"class", "d"}], "north"?: degrees, "notes"?: [[mark, text]]}]}
"""

import json
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

from build_web import BookError, Site

SPECS: dict[str, dict] = {}
FILES: list[tuple[Path, str]] = []
PLACED: set[str] = set()


def load(site: Site) -> None:
    folder = site.data_dir / "map-views" if site.data_dir else None
    if folder is None or not folder.is_dir():
        return
    for path in sorted(folder.glob("*.json")):
        spec = json.loads(path.read_text(encoding="utf-8"))
        where = f"map-views/{path.name}"
        if spec["figure"] != path.stem or site.conv.tags.get(spec["figure"]) != "figure":
            raise BookError(f"{where}: {spec['figure']!r} is not a figure of the EPUB with the name of the file")
        for view in spec["views"]:
            if view["image"].startswith("site/"):
                file = site.data_dir.parent / view["image"]
                if not file.is_file():
                    raise BookError(f"{where}: {file} does not exist")
                view["image"] = f"media/maps/{file.name}"
                FILES.append((file, view["image"]))
            for name in view.get("names", []):
                x, y = name["at"]
                if not (0 <= x <= view["width"] and 0 <= y <= view["height"]):
                    raise BookError(f"{where}: {name['text']!r} lies outside the image")
        SPECS[spec["figure"]] = spec


def transform(site: Site, body: ET.Element, top: ET.Element | None, kind: str) -> None:
    for fig in body.iter("figure"):
        if (spec := SPECS.get(fig.get("id", ""))) is None:
            continue
        classes = fig.get("class", "").split()
        if fig.find("img") is None or {"has-chart", "has-explorable", "has-map"} & set(classes):
            raise BookError(f"{fig.get('id')}: map views need a figure with an image and nothing else in it")
        box = ET.Element("div", {"class": "map-views", "data-views": f"data/map-views/{spec['figure']}.json", "hidden": "hidden"})
        caption = fig.find("figcaption")
        fig.insert(list(fig).index(caption) if caption is not None else len(fig), box)
        fig.set("class", " ".join([*classes, "has-views"]))
        PLACED.add(spec["figure"])


def write(site: Site) -> None:
    if missing := SPECS.keys() - PLACED:
        raise BookError(f"map views for figures that the book does not show: {sorted(missing)}")
    for figure, spec in SPECS.items():
        target = site.out / "data" / "map-views" / f"{figure}.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(spec, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for file, url in FILES:
        (site.out / url).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, site.out / url)
