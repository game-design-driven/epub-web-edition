// An old map laid over today's (chapter a07; data: books/eli-raz/scripts/old_maps.py). The frame is a relief map of
// today, north up. The story of the control, 0 to 100:
//   TURN   the scan, first upright as printed, turns and shrinks to its place on today's map (one turn, one scale);
//   SHORE  today's shore appears as one line over the old map;
//   MOVE   the old paper fades, and each place slides from where it was drawn (a ring) to where it is (a dot).
// The outline of the drawn sea stays to the end, so the two seas can be compared.
// Drawing units: spec.view is [0, 0, width, height] of today's map.
explorableKit.kinds["old-map"] = (() => {
const { number, clamp, ramp, polyline } = explorableKit;
const TURN = [2, 30], SHORE = [28, 40], MOVE = [48, 90];
const PAPER = [48, 78], INK = [58, 90]; // The paper goes first: for a while the old ink lies on today's ground.

const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`old-map: ${url} did not load`));
  img.src = url;
});
const canvasOf = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const faded = (ctx, alpha, draw) => { if (alpha <= 0) return; ctx.save(); ctx.globalAlpha = alpha; draw(); ctx.restore(); };

function valueParts(value) {
  return { num: number(value), unit: "%", note: "" };
}

function create(spec, env) {
  const [, , W, H] = spec.view;
  const [sw, sh] = spec.sheet.size;
  const state = { img: null, relief: null, ink: null, failed: null };
  Promise.all([loadImage(spec.image), loadImage(spec.data.map.points.relief)]).then(([img, relief]) => {
    if (Math.abs(img.naturalWidth / img.naturalHeight - sw / sh) > 0.01) throw new Error(`old-map ${spec.figure}: ${spec.image} has another shape than the spec`);
    // The ink alone: how much darker each pixel is than the paper, as the opacity of one colour (set in theme()).
    const k = Math.min(1, 1100 / Math.max(sw, sh)), w = Math.round(sw * k), h = Math.round(sh * k);
    const c = canvasOf(w, h), x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, w, h);
    const data = x.getImageData(0, 0, w, h), d = data.data, light = [];
    for (let i = 0; i < d.length; i += 4 * 97) light.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11);
    const paper = light.sort((a, b) => a - b)[Math.floor(light.length * 0.7)];
    for (let i = 0; i < d.length; i += 4) d[i + 3] = 255 * clamp((paper - 14 - (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11)) / (paper * 0.6), 0, 1);
    x.putImageData(data, 0, 0);
    Object.assign(state, { img, relief, ink: c });
  }).catch((err) => { state.failed = err; console.error(err); });

  // The scan in the colours of the theme: the sheet (paper, the drawn sea, ink) and the ink alone.
  let sheets = null;
  function theme() {
    const key = ["--xp-sheet", "--xp-ink", "--xp-old-sea"].map((t) => env.color(t)).join();
    if (sheets?.key === key) return sheets;
    const { width: w, height: h } = state.ink;
    const ink = canvasOf(w, h), a = ink.getContext("2d");
    a.drawImage(state.ink, 0, 0);
    a.globalCompositeOperation = "source-in";
    a.fillStyle = env.color("--xp-ink");
    a.fillRect(0, 0, w, h);
    const sheet = canvasOf(w, h), b = sheet.getContext("2d");
    b.fillStyle = env.color("--xp-sheet");
    b.fillRect(0, 0, w, h);
    b.save();
    b.scale(w / sw, h / sh);
    b.fillStyle = env.color("--xp-old-sea");
    b.fill(lake);
    b.restore();
    b.drawImage(ink, 0, 0);
    return (sheets = { key, ink, sheet });
  }

  const lake = polyline(new Path2D(), spec.lake, true), lakeShore = polyline(new Path2D(), spec.lake, !spec.lake_open); // In scan pixels.
  const [sea, ponds] = [spec.sea, spec.ponds].map((rings) => { const p = new Path2D(); for (const r of rings) polyline(p, r, true); return p; });
  const rivers = new Path2D();
  for (const r of spec.rivers) polyline(rivers, r);

  // Placement of the scan at a value: turn, scale and the drawing position of its middle.
  const { angle, scale, origin } = spec.sheet;
  const middle = [origin[0] + scale * (Math.cos(angle) * sw / 2 - Math.sin(angle) * sh / 2), origin[1] + scale * (Math.sin(angle) * sw / 2 + Math.cos(angle) * sh / 2)];
  const upright = Math.min((W - 12) / sw, (H - 12) / sh);
  function placement(value) {
    const t = ramp(value, ...TURN);
    return { a: angle * t, k: upright * (scale / upright) ** t, x: W / 2 + (middle[0] - W / 2) * t, y: H / 2 + (middle[1] - H / 2) * t };
  }
  const onSheet = ([px, py], { a, k, x, y }) => {
    const dx = (px - sw / 2) * k, dy = (py - sh / 2) * k;
    return [x + Math.cos(a) * dx - Math.sin(a) * dy, y + Math.sin(a) * dx + Math.cos(a) * dy];
  };
  const shown = spec.places.filter((p) => p.side);
  const mover = shown.find((p) => p.key === spec.mover);
  if (!mover) throw new Error(`old-map ${spec.figure}: mover ${spec.mover} is not a shown place`);
  const position = (place, value) => {
    const [x, y] = onSheet(place.px, placement(value)), t = ramp(value, ...MOVE);
    return [x + (place.true[0] - x) * t, y + (place.true[1] - y) * t];
  };
  const path = Array.from({ length: 201 }, (_, i) => [i / 2, ...position(mover, i / 2)]); // For the drag.

  function drawToday(c) {
    c.imageSmoothingQuality = "high";
    c.drawImage(state.relief, 0, 0, W, H);
    c.globalCompositeOperation = "multiply";
    c.fillStyle = env.color("--xp-map-tone");
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = "source-over";
    c.lineJoin = c.lineCap = "round";
    c.strokeStyle = env.color("--xp-shallow"); c.lineWidth = 2; c.stroke(rivers);
    c.fillStyle = env.color("--xp-pond"); c.fill(ponds);
    c.strokeStyle = env.color("--xp-pond-edge"); c.lineWidth = 0.7; c.stroke(ponds);
    c.fillStyle = env.color("--xp-deep"); c.fill(sea);
    c.save(); // A lighter rim inside the shore.
    c.clip(sea);
    c.strokeStyle = env.color("--xp-shallow");
    for (const [width, alpha] of [[14, 0.25], [8, 0.35], [4, 0.5]]) { c.globalAlpha = alpha; c.lineWidth = width; c.stroke(sea); }
    c.restore();
  }
  function drawShore(c) {
    c.lineJoin = "round";
    for (const [token, width] of [["--xp-sheet", 5], ["--accent", 2.4]]) {
      c.strokeStyle = env.color(token); c.lineWidth = width; c.stroke(sea);
    }
    c.lineWidth = 1.2; c.stroke(ponds);
  }

  let last = spec.control.start;
  function draw(ctx, value) {
    last = value;
    const moment = spec.story.findLast((m) => m.from <= value) ?? spec.story[0];
    const text = `${moment.title}\n${moment.text}`;
    if (state.failed) throw state.failed;
    if (!state.ink) {
      env.wantsFrame = true; // Draw again next frame, until the images are in.
      ctx.fillStyle = env.color("--xp-land");
      ctx.fillRect(0, 0, W, H);
      return text;
    }
    const at = placement(value), { ink, sheet } = theme(), view = [0, 0, W, H];
    const paper = 1 - ramp(value, ...PAPER), inked = 1 - ramp(value, ...INK), moved = ramp(value, ...MOVE);
    ctx.drawImage(env.layer("today", view, drawToday), 0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    const quiet = 1 - ramp(value, TURN[0], TURN[1]); // Before the turn the ground stays back.
    if (quiet > 0) faded(ctx, 0.75 * quiet, () => { ctx.fillStyle = env.color("--paper"); ctx.fillRect(0, 0, W, H); });
    // Once the sheet lies in its place it no longer moves: the frame copies ready layers.
    const lay = (c, paint) => { c.save(); c.translate(at.x, at.y); c.rotate(at.a); c.scale(at.k, at.k); c.translate(-sw / 2, -sh / 2); paint(c); c.restore(); };
    const paintSheet = (c) => {
      const o = 3 / at.k;
      c.fillStyle = "rgb(0 0 0 / 0.25)"; c.fillRect(-o, -o, sw + 2 * o, sh + 2 * o);
      c.drawImage(sheet, 0, 0, sw, sh);
    };
    // The layers of the sheet in its final place. The first draws build them one per frame, before a drag needs them.
    const settledAt = placement(spec.control.max);
    const settled = (paint) => (c) => {
      c.imageSmoothingQuality = "high";
      c.save(); c.translate(settledAt.x, settledAt.y); c.rotate(settledAt.a); c.scale(settledAt.k, settledAt.k); c.translate(-sw / 2, -sh / 2); paint(c); c.restore();
    };
    const layers = {
      "laid-sheet": settled(paintSheet),
      "laid-ink": settled((c) => c.drawImage(ink, 0, 0, sw, sh)),
      "laid-sea": settled((c) => {
        c.globalAlpha = 0.45; c.fillStyle = env.color("--xp-old-sea"); c.fill(lake);
        c.globalAlpha = 1; c.strokeStyle = env.color("--xp-trace"); c.lineWidth = 2 / settledAt.k; c.lineJoin = "round"; c.setLineDash([7 / settledAt.k, 5 / settledAt.k]); c.stroke(lakeShore);
      }),
      shore: drawShore,
    };
    for (const [key, paint] of Object.entries(layers)) {
      let built = false;
      env.layer(key, view, (c) => { built = true; paint(c); });
      if (built) { env.wantsFrame = true; break; }
    }
    const still = (key, alpha) => faded(ctx, alpha, () => ctx.drawImage(env.layer(key, view, layers[key]), 0, 0, W, H));
    if (value < TURN[1]) lay(ctx, paintSheet);
    else {
      still("laid-sheet", paper);
      still("laid-ink", (1 - paper) * inked);
      still("laid-sea", 1 - paper);
    }
    still("shore", ramp(value, ...SHORE));

    // Places: a ring where the old map has them, a line, and a dot that slides to the real place.
    const named = ramp(value, 22, 34);
    for (const place of shown) {
      const [x, y] = position(place, value), [rx, ry] = onSheet(place.px, at);
      faded(ctx, named, () => {
        ctx.lineCap = "round";
        for (const [token, line] of [["--paper", 5], ["--accent", 2.2]]) {
          ctx.strokeStyle = env.color(token); ctx.lineWidth = line;
          if (moved > 0) { ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(x, y); ctx.stroke(); }
          ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.stroke();
        }
        if (place === mover) return; // The drag handle is its dot.
        ctx.fillStyle = env.color("--paper"); ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = env.color("--accent"); ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill();
      });
      faded(ctx, named, () => {
        const look = { size: 13.5, weight: 700 }, gap = place === mover ? 19 : 11, w = env.textWidth(ctx, place.name, look);
        const at = { left: x - gap - w, right: x + gap, below: x - w / 2 }[place.side]; // Kept inside the frame.
        env.label(ctx, place.name, clamp(at, 5, W - 5 - w), y + (place.side === "below" ? gap + 14 : 5), { ...look, align: "left" });
      });
    }
    const end = ramp(value, 74, 88);
    faded(ctx, end, () => env.label(ctx, spec.texts.now, ...spec.now_at, { size: 13, weight: 800, color: "--xp-on-water", halo: "--xp-deep" }));
    if (spec.old_label) faded(ctx, end, () => env.label(ctx, spec.texts.old, ...onSheet(spec.old_label, at), { size: 14, weight: 700 }));
    ctx.restore();
    return text;
  }

  return {
    draw,
    handle: (value) => position(mover, value),
    // The nearest point of the handle's own path, with a pull towards the last value where the path comes back.
    drag({ x, y }) {
      let best = last, least = Infinity;
      for (const [v, px, py] of path) {
        const d = Math.hypot(x - px, y - py) + Math.abs(v - last) * 0.15;
        if (d < least) { least = d; best = v; }
      }
      return best;
    },
  };
}

return { grip: "free", valueParts, create };
})();
