// An old map and today's map of the same ground (chapter a07; scripts/old_maps.py makes the data). The old map is the
// picture: it stays still, upright as printed. The control fades today's map in, already turned and scaled to lie under it.
// Today's shore shows first, as one line on the old map. A press on the map opens the old map in the figure viewer.
explorableKit.kinds["old-map"] = (() => {
const { polyline, ramp } = explorableKit;

const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`old-map: ${url} did not load`));
  img.src = url;
});
const valueParts = (v) => ({ num: String(Math.round(v)), unit: "% מהמפה של היום", note: "" });

function create(spec, env) {
  const [, , W, H] = spec.view, view = [0, 0, W, H], t = spec.texts;
  const state = { old: null, relief: null, failed: null };
  Promise.all([loadImage(spec.image), loadImage(spec.data.map.points.relief)])
    .then(([old, relief]) => Object.assign(state, { old, relief }))
    .catch((err) => { state.failed = err; console.error(err); });
  const rings = (list) => { const p = new Path2D(); for (const ring of list) polyline(p, ring, true); return p; };
  const sea = rings(spec.sea), ponds = rings(spec.ponds), rivers = new Path2D();
  for (const line of spec.rivers) polyline(rivers, line);

  const layers = {
    old(c) {
      c.fillStyle = env.color("--xp-sheet");
      c.fillRect(0, 0, W, H);
      c.imageSmoothingQuality = "high";
      c.globalCompositeOperation = "multiply";
      c.drawImage(state.old, 0, 0, W, H);
    },
    today(c) {
      c.imageSmoothingQuality = "high";
      c.drawImage(state.relief, 0, 0, W, H);
      c.globalCompositeOperation = "multiply";
      c.fillStyle = env.color("--xp-map-tone");
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = "source-over";
      c.lineJoin = c.lineCap = "round";
      c.strokeStyle = env.color("--xp-shallow"); c.lineWidth = 1.6; c.stroke(rivers);
      c.fillStyle = env.color("--xp-pond"); c.fill(ponds);
      c.strokeStyle = env.color("--xp-pond-edge"); c.lineWidth = 0.6; c.stroke(ponds);
      c.fillStyle = env.color("--xp-deep"); c.fill(sea);
    },
    shore(c) {
      c.lineJoin = "round";
      for (const [token, width] of [["--xp-sheet", 3.6], ["--accent", 1.8]]) { c.strokeStyle = env.color(token); c.lineWidth = width; c.stroke(sea); }
    },
    names(c) {
      for (const { name, at: [x, y], side } of spec.places) {
        if (x < 0 || y < 0 || x > W || y > H) continue;
        c.fillStyle = env.color("--paper"); c.beginPath(); c.arc(x, y, 3.4 * env.unit + 1, 0, Math.PI * 2); c.fill();
        c.fillStyle = env.color("--ink"); c.beginPath(); c.arc(x, y, 2.6 * env.unit + 0.4, 0, Math.PI * 2); c.fill();
        env.label(c, name, x + (side === "right" ? 8 : -8) * env.unit, y + 4.5 * env.unit, { align: side === "right" ? "left" : "right", size: 14, weight: 700 });
      }
      if (spec.sea_at) env.label(c, t.sea, ...spec.sea_at, { size: 15, weight: 800, color: "--xp-on-water", halo: "--xp-deep" });
      const x = 26 * env.unit, y = 34 * env.unit; // Today's map is turned with the sheet, so it needs a north arrow.
      c.save(); c.translate(x, y); c.rotate((spec.north_deg * Math.PI) / 180); c.scale(env.unit, env.unit);
      c.fillStyle = env.color("--paper"); c.beginPath(); c.arc(0, 0, 17, 0, Math.PI * 2); c.fill();
      c.fillStyle = env.color("--ink"); c.beginPath(); c.moveTo(0, -13); c.lineTo(7, 9); c.lineTo(0, 4); c.lineTo(-7, 9); c.closePath(); c.fill();
      c.restore();
      env.label(c, t.north, x, y + 32 * env.unit, { size: 12, weight: 700 });
    },
  };

  function draw(ctx, v, env) {
    if (state.failed) throw state.failed;
    if (!state.old) {
      env.wantsFrame = true; // Draw again next frame, until the images are in.
      ctx.fillStyle = env.color("--xp-sheet");
      ctx.fillRect(...view);
      return "";
    }
    // The first draws build the layers one per frame, before a drag needs them.
    for (const [key, paint] of Object.entries(layers)) {
      let built = false;
      env.layer(key, view, (c) => { built = true; paint(c); });
      if (built) { env.wantsFrame = true; break; }
    }
    const show = (key, alpha) => { if (alpha <= 0) return; ctx.globalAlpha = alpha; ctx.drawImage(env.layer(key, view, layers[key]), ...view); ctx.globalAlpha = 1; };
    show("old", 1);
    show("today", v / 100);
    show("shore", ramp(v, 2, 22));
    show("names", ramp(v, 55, 85));
    return "";
  }
  return { draw };
}
return { layout: "map", zoom: true, valueParts, create };
})();
