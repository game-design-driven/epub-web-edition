// Views of a printed map (build: tools/web/73_map_views.py): names in the language of the book, the original, today's map.
// One view shows at a time, all in the same frame, so a change of tab compares them in place. A press opens the figure viewer.
{
const NS = "http://www.w3.org/2000/svg";
const node = (tag, attrs, parent, text) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, v);
  if (text) e.textContent = text;
  parent?.append(e);
  return e;
};
function drawView(view, title) {
  const { width: w, height: h } = view;
  const svg = node("svg", { viewBox: `0 0 ${w} ${h}`, class: "mv-map", role: "img", "aria-label": `${title}: ${view.tab}` });
  node("image", { href: view.image, width: w, height: h }, svg);
  for (const { class: name, d } of view.paths ?? []) node("path", { class: `mv-${name}`, d }, svg);
  const names = view.names ?? [];
  for (const { text, at: [x, y], size, turn, paper, side, dot, on } of names) {
    if (dot) node("circle", { class: "mv-dot", cx: x, cy: y, r: size * 0.24 }, svg);
    const gap = side === "left" ? -size * 0.5 : side === "right" ? size * 0.5 : 0;
    // The text runs right to left, so its start is its right edge.
    node("text", { class: `mv-name${paper ? " paper" : ""}${dot ? " place" : ""}${on ? ` on-${on}` : ""}`, x: x + gap, y, "font-size": size, "text-anchor": side === "left" ? "start" : side === "right" ? "end" : "middle",
      transform: turn ? `rotate(${turn} ${x} ${y})` : undefined }, svg, text);
  }
  if (view.north !== undefined) {
    const s = w / 400, g = node("g", { class: "mv-north", transform: `translate(${26 * s} ${26 * s}) scale(${s})` }, svg);
    node("circle", { r: 15 }, g);
    node("path", { d: "M0 -11 L6 8 L0 4 L-6 8Z", transform: `rotate(${view.north})` }, g);
  }
  return svg;
}
for (const figure of document.querySelectorAll("figure.has-views")) {
  const box = figure.querySelector(":scope > .map-views"), img = figure.querySelector(":scope > img");
  onNear(figure, async () => {
    try {
      const response = await fetch(box.dataset.views);
      if (!response.ok) throw new Error(`${box.dataset.views}: HTTP ${response.status}`);
      const spec = await response.json();
      const tabs = document.createElement("div"), stage = document.createElement("div"), drawn = new Map(), buttons = [];
      tabs.className = "view-toggle";
      tabs.setAttribute("role", "group");
      tabs.setAttribute("aria-label", "תצוגת המפה");
      stage.className = "mv-stage";
      const note = document.createElement("p");
      note.className = "mv-note";
      const show = (view) => {
        if (!drawn.has(view)) {
          const part = document.createElement("div");
          part.append(drawView(view, spec.title));
          if ((view.names?.length ?? 0) > 30) { part.classList.add("mv-dense"); part.tabIndex = 0; part.setAttribute("role", "region"); part.setAttribute("aria-label", spec.title); }
          if (view.notes) {
            const list = document.createElement("dl");
            list.className = "mv-notes";
            for (const [mark, text] of view.notes) {
              const dt = document.createElement("dt"), dd = document.createElement("dd");
              dt.className = `mv-mark ${mark ? `mv-mark-${mark}` : ""}`;
              dt.textContent = /^\d$/.test(mark) ? mark : "";
              dd.textContent = text;
              list.append(dt, dd);
            }
            part.append(list);
            part.classList.add("mv-with-notes");
          }
          stage.append(part);
          drawn.set(view, part);
        }
        for (const [v, part] of drawn) part.hidden = v !== view;
        note.textContent = view.note ?? "";
        buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(spec.views[i] === view)));
      };
      for (const view of spec.views) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = view.tab;
        b.addEventListener("click", () => keepFigureTop(figure, () => show(view)));
        buttons.push(b);
        tabs.append(b);
      }
      stage.addEventListener("click", (e) => { if (e.target.closest("svg")) img.click(); });
      figure.style.setProperty("--fit", (spec.views[0].width / spec.views[0].height).toFixed(4));
      figure.classList.toggle("with-notes", spec.views.some((v) => v.notes));
      keepFigureTop(figure, () => { show(spec.views[0]); box.replaceChildren(stage, note); figure.prepend(tabs); box.hidden = false; img.hidden = true; });
    } catch (err) { box.hidden = true; img.hidden = false; console.error(err); }
  });
}
}
