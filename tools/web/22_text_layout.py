"""Text layout: parts that belong together in print and come out apart in the EPUB, put together on the web page.

text-layout.json next to the enhancements file (optional):
{
  "join": [{"first", "rest", "note"}]: paragraph `rest` continues paragraph `first`; its text moves to the end of `first`
          and keeps its ID, and what stood between them follows the whole paragraph,
  "keys": [{"figure", "title", "text", "items": [[label, colour]], "note"}]: the paragraphs `title` and `text` are the
          printed colour key of a map; they become a key with colour swatches under the figure's caption, and keep their IDs.
}
Every ID must exist, and the labels of a key must be exactly its printed text. Captions of figures that hold no Hebrew get
dir="auto", so an English caption reads from the left.
"""

import json
import re
import xml.etree.ElementTree as ET

from build_web import BookError, Site


SPEC: dict[str, list[dict]] = {}


def load(site: Site) -> None:
    path = site.data_dir / "text-layout.json" if site.data_dir else None
    SPEC.clear()
    if path is None or not path.is_file():
        return
    SPEC.update(json.loads(path.read_text(encoding="utf-8")))
    for spec in SPEC.get("join", []):
        for key in ("first", "rest"):
            if site.conv.tags.get(spec[key]) != "p":
                raise BookError(f"text-layout.json: join: {spec[key]!r} is not a paragraph in the EPUB")
    for spec in SPEC.get("keys", []):
        for key, tag in (("figure", "figure"), ("title", "p"), ("text", "p")):
            if site.conv.tags.get(spec[key]) != tag:
                raise BookError(f"text-layout.json: keys: {spec[key]!r} is not a {tag} in the EPUB")


def take(parents: dict[ET.Element, ET.Element], el: ET.Element) -> None:
    """Remove an element from the page; its tail is only the white space between blocks."""
    parents[el].remove(el)


def join(first: ET.Element, rest: ET.Element) -> None:
    span = ET.Element("span", {"id": rest.get("id")})
    span.text = rest.text
    span.extend(list(rest))
    if len(first):
        first[-1].tail = (first[-1].tail or "").rstrip() + " "
    else:
        first.text = (first.text or "").rstrip() + " "
    first.append(span)


def color_key(spec: dict, figure: ET.Element, title: ET.Element, text: ET.Element) -> None:
    printed = " ".join("".join(text.itertext()).split())
    if printed != " ".join(label for label, _ in spec["items"]):
        raise BookError(f"text-layout.json: the labels of {spec['figure']} differ from the printed key {printed!r}")
    box = ET.Element("div", {"class": "color-key", "role": "group", "aria-labelledby": spec["title"]})
    ET.SubElement(box, "p", {"id": spec["title"]}).text = "".join(title.itertext())
    items = ET.SubElement(box, "ul", {"id": spec["text"]})
    for label, color in spec["items"]:
        item = ET.SubElement(items, "li")
        ET.SubElement(item, "i", {"aria-hidden": "true", "style": f"background: {color}"}).tail = label
    caption = figure.find("figcaption")
    if caption is None:
        raise BookError(f"text-layout.json: {spec['figure']} has no caption to hold its key")
    caption.append(box)


def transform(site: Site, body: ET.Element, top: ET.Element | None, kind: str) -> None:
    by_id = {el.get("id"): el for el in body.iter() if el.get("id")}
    parents = {child: parent for parent in body.iter() for child in parent}
    for spec in SPEC.get("join", []):
        if spec["first"] in by_id:
            rest = by_id[spec["rest"]]
            take(parents, rest)
            join(by_id[spec["first"]], rest)
    for spec in SPEC.get("keys", []):
        if spec["figure"] in by_id:
            title, text = by_id[spec["title"]], by_id[spec["text"]]
            take(parents, title)
            take(parents, text)
            color_key(spec, by_id[spec["figure"]], title, text)
    for caption in body.iter("figcaption"):
        words = "".join(caption.itertext())
        if re.search("[A-Za-z]", words) and not re.search("[\u05d0-\u05ea]", words):
            caption.set("dir", "auto")
