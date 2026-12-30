// Shorelines on a real elevation map: the shrinking Dead Sea (kind "dead-sea", fig-a14-24, seen from above) and Lake
// Lisan (kind "lisan", fig-a34-07, seen from the south at a slant). Both share one drawing: the map fills the picture,
// and a slim strip under it shows the water level over time, with the drag handle on its surface.
// The map data (books/eli-raz/scripts/shoreline_maps.py) holds the "flood level" of each cell: the lowest lake level at
// which the lake reaches it. A cell is water when its flood level is at or below the lake level. Ground that the lake
// has left is pale: salt at the Dead Sea, marl at Lake Lisan.
// The control value is a year (Dead Sea) or minus thousands of years ago (Lisan, so the oldest is on the left).
(() => {
const { interpolate, number, iso, clamp, ramp, polyline } = explorableKit;

const W = 400, STRIP = 62;

// Bytes of a packed grid: base64 of zlib data (DecompressionStream "deflate" reads the zlib format).
async function unpack(b64, length) {
  const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  const codes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (codes.length !== length) throw new Error(`shoreline: grid has ${codes.length} cells, expected ${length}`);
  return codes;
}

function hexRgb(color) {
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  if (color.length !== 7 || !color.startsWith("#") || rgb.some(Number.isNaN)) throw new Error(`shoreline: expected a #rrggbb colour, got ${color}`);
  return rgb;
}

// Distance of each wet cell from the shore of the widest lake, in cells (two passes), 0..1 up to `reach` cells.
function depthTone(codes, cols, rows, widest, reach) {
  const d = new Float32Array(codes.length);
  const at = (r, c) => (r < 0 || c < 0 || r >= rows || c >= cols ? reach : d[r * cols + c]);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    d[i] = codes[i] > widest ? 0 : Math.min(at(r - 1, c) + 1, at(r, c - 1) + 1, at(r - 1, c - 1) + 1.4, at(r - 1, c + 1) + 1.4);
  }
  for (let r = rows - 1; r >= 0; r--) for (let c = cols - 1; c >= 0; c--) {
    const i = r * cols + c;
    d[i] = Math.min(d[i], at(r + 1, c) + 1, at(r, c + 1) + 1, at(r + 1, c + 1) + 1.4, at(r + 1, c - 1) + 1.4);
  }
  return d.map((v) => Math.min(1, v / reach));
}

// The map. config: box [x, y, w, h] of the flood grid in drawing units, height of the map, widest: the highest level
// the story reaches, bed: the colour tokens of ground the lake has left (new, old), reach: cells from shore to deep.
function makeMap(map, env, { box, height, widest, bed, reach }) {
  const [x0, y0, w, h] = box;
  const { cols, rows } = map;
  const { base, step } = map.flood;
  // The same rounding as the packing script, so a cell floods at its own level.
  const code = (level) => clamp(Math.round((level - base) / step), 0, 255);
  const lakeCode = code(map.dem_lake), widestCode = code(widest);
  const state = { codes: null, relief: null, failed: null, wet: null, tone: null, quads: null };
  Promise.all([
    unpack(map.flood.data, cols * rows),
    new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = map.relief; }),
  ]).then(([codes, img]) => {
    // Lists of the cells that the story floods and of the 2 x 2 blocks its shore can cross: a frame visits only these.
    const wet = [], quads = [];
    for (let i = 0; i < codes.length; i++) if (codes[i] <= widestCode) wet.push(i);
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c, a = codes[i], b = codes[i + 1], d = codes[i + cols + 1], e = codes[i + cols];
      const lo = Math.min(a, b, d, e);
      if (lo <= widestCode && Math.max(a, b, d, e) > Math.max(lo, lakeCode)) quads.push(i);
    }
    Object.assign(state, { wet: Uint32Array.from(wet), quads: Uint32Array.from(quads), tone: depthTone(codes, cols, rows, widestCode, reach), codes, relief: img });
  }).catch((err) => { state.failed = err; console.error(err); });

  // Marching squares over cell centres: the line between cells inside (flood code <= t) and outside.
  const SEGMENTS = [[], [3, 2], [2, 1], [3, 1], [0, 1], [3, 0, 2, 1], [0, 2], [3, 0], [3, 0], [0, 2], [0, 1, 3, 2], [0, 1], [3, 1], [2, 1], [3, 2], []];
  const EDGE = [[1, 0.5], [1.5, 1], [1, 1.5], [0.5, 1]]; // Top, right, bottom, left of a block, in cells.
  const paths = new Map();
  function shore(t) {
    if (!paths.has(t)) {
      if (paths.size > 60) paths.clear();
      const p = new Path2D(), sx = w / cols, sy = h / rows, { codes } = state;
      for (const i of state.quads) {
        const k = (codes[i] <= t) * 8 + (codes[i + 1] <= t) * 4 + (codes[i + cols + 1] <= t) * 2 + (codes[i + cols] <= t);
        const s = SEGMENTS[k];
        if (!s.length) continue;
        const c = i % cols, r = (i - c) / cols;
        for (let j = 0; j < s.length; j += 2) {
          const [ax, ay] = EDGE[s[j]], [bx, by] = EDGE[s[j + 1]];
          p.moveTo(x0 + (c + ax) * sx, y0 + (r + ay) * sy);
          p.lineTo(x0 + (c + bx) * sx, y0 + (r + by) * sy);
        }
      }
      paths.set(t, p);
    }
    return paths.get(t);
  }

  const mask = document.createElement("canvas");
  mask.width = cols;
  mask.height = rows;
  const maskCtx = mask.getContext("2d");
  const pixels = maskCtx.createImageData(cols, rows);
  let drawn = "";
  function paint(t, left) {
    const colors = ["--xp-shallow", "--xp-deep", ...bed].map((token) => env.color(token));
    const key = `${t}|${left}|${colors}`;
    if (key === drawn) return;
    drawn = key;
    const [shallow, deep, fresh, old] = colors.map(hexRgb);
    const d = pixels.data, { codes, wet, tone } = state, span = Math.max(1, left - t);
    for (const i of wet) {
      const v = codes[i], j = i * 4;
      if (v <= t) {
        const k = tone[i];
        d[j] = shallow[0] + (deep[0] - shallow[0]) * k; d[j + 1] = shallow[1] + (deep[1] - shallow[1]) * k; d[j + 2] = shallow[2] + (deep[2] - shallow[2]) * k;
        d[j + 3] = 255;
      } else if (v <= left) {
        const k = Math.min(1, (v - t) / span);
        d[j] = fresh[0] + (old[0] - fresh[0]) * k; d[j + 1] = fresh[1] + (old[1] - fresh[1]) * k; d[j + 2] = fresh[2] + (old[2] - fresh[2]) * k;
        d[j + 3] = 235;
      } else d[j + 3] = 0;
    }
    maskCtx.putImageData(pixels, 0, 0);
  }

  return {
    ready: () => state.codes !== null,
    // Flood code for a lake level. Below the flat DEM lake surface the map has no shore: it stays at the surface.
    code: (level) => Math.max(code(level), lakeCode),
    lakeCode,
    shore,
    relief(ctx) {
      if (state.failed) throw state.failed;
      ctx.drawImage(env.layer(`relief-${state.relief ? 1 : 0}`, [0, 0, W, height], (c) => {
        c.fillStyle = env.color("--xp-land");
        c.fillRect(0, 0, W, height);
        if (!state.relief) return;
        c.imageSmoothingQuality = "high";
        c.drawImage(state.relief, 0, 0, W, height);
        c.globalCompositeOperation = "multiply"; // Dark mode: the light relief at night, with its contrast.
        c.fillStyle = env.color("--xp-map-tone");
        c.fillRect(0, 0, W, height);
      }), 0, 0, W, height);
      if (!state.codes) env.wantsFrame = true;
      return state.codes !== null;
    },
    // Water at code t; ground up to code `left` that the lake has left.
    water(ctx, t, left) {
      paint(t, left);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(mask, x0, y0, w, h);
    },
  };
}

// The strip under the map: the water level over time as a body of water, darker up to the value of the moment.
function makeStrip(spec, env, { top, curve, low, high, token }) {
  const { min, max } = spec.control, pad = 24;
  const x = (v) => pad + ((v - min) / (max - min)) * (W - 2 * pad);
  const y = (level) => top + 12 + ((high - level) / (high - low)) * (STRIP - 22);
  const bottom = top + STRIP;
  const line = curve.map(([v, level]) => [x(v), y(level)]);
  const area = polyline(new Path2D(), [[0, bottom], [0, line[0][1]], ...line, [W, line[line.length - 1][1]], [W, bottom]], true);
  const surface = polyline(new Path2D(), [[0, line[0][1]], ...line, [W, line[line.length - 1][1]]]);
  const part = (name, alpha) => env.layer(`strip-${name}`, [0, top, W, STRIP], (c) => {
    c.fillStyle = env.color("--paper");
    c.fillRect(0, top, W, STRIP);
    c.globalAlpha = alpha;
    c.fillStyle = env.color(token);
    c.fill(area);
    c.globalAlpha = Math.min(1, alpha * 2);
    c.strokeStyle = env.color("--xp-shallow");
    c.lineWidth = 1.5;
    c.stroke(surface);
  });
  return {
    draw(ctx, value) {
      ctx.drawImage(part("rest", 0.28), 0, top, W, STRIP);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, top, x(value), STRIP); ctx.clip();
      ctx.drawImage(part("past", 1), 0, top, W, STRIP);
      ctx.restore();
      const [px, py] = [x(value), y(interpolate(curve, value))];
      ctx.strokeStyle = env.color("--ink");
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, bottom); ctx.stroke();
      env.label(ctx, spec.texts.strip, 10, bottom - 8, { align: "left", size: 12, weight: 700, color: "--xp-on-water", halo: null });
    },
    handle: (value) => [x(value), y(interpolate(curve, value))],
    // The handle rides the curve: sideways it follows the pointer, and pulling it down also moves on in time.
    drag: ({ x: px, y: py }, start) => clamp(start.value + ((px - start.point.x + (py - start.point.y) * 0.35) / (W - 2 * pad)) * (max - min), min, max),
  };
}

// The moment of the story: the last entry of spec.story at or before the value.
const moment = (spec, value) => { const s = spec.story.findLast((m) => m.from <= value) ?? spec.story[0]; return `${s.title}\n${s.text}`; };

const metres = (level, digits = 0) => `${number(-level, digits)} מ' מתחת לפני הים`;
const dot = (c, env, x, y) => {
  c.fillStyle = env.color("--paper"); c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = env.color("--ink"); c.beginPath(); c.arc(x, y, 2.8, 0, Math.PI * 2); c.fill();
};
const faded = (ctx, alpha, draw) => { if (alpha <= 0) return; ctx.save(); ctx.globalAlpha = alpha; draw(); ctx.restore(); };

const DS_H = 528;
explorableKit.kinds["dead-sea"] = {
  view: [0, 0, W, DS_H + STRIP],
  valueParts(year, spec) {
    return { num: String(Math.round(year)), unit: "", note: metres(deadSeaLevel(Math.round(year), spec), 1) };
  },
  create(spec, env) {
    const map = spec.data.map.points, t = spec.texts;
    const [south, west, north, east] = map.view;
    const at = (lon, lat) => [((lon - west) / (east - west)) * W, ((north - lat) / (north - south)) * DS_H];
    const [s, w, n, e] = map.bounds, [x0, y0] = at(w, n), [x1, y1] = at(e, s);
    const start = deadSeaLevel(spec.control.min, spec);
    const lake = makeMap(map, env, { box: [x0, y0, x1 - x0, y1 - y0], height: DS_H, widest: start, bed: ["--xp-bed", "--xp-bed-old"], reach: 34 });
    const curve = [];
    for (let year = spec.control.min; year <= spec.control.max; year += 0.5) curve.push([year, deadSeaLevel(year, spec)]);
    const strip = makeStrip(spec, env, { top: DS_H, curve, low: -446, high: start, token: "--xp-deep" });
    const ponds = new Path2D();
    for (const ring of map.ponds) polyline(ponds, ring.map(([lon, lat]) => at(lon, lat)), true);
    const sinkholes = spec.data.sinkholes.points;
    const lastCount = sinkholes[sinkholes.length - 1][0];
    const place = Object.fromEntries(spec.places.map((p) => [p.key, at(p.lon, p.lat)]));
    const first = lake.code(start);
    // The ponds were part of the lake until it fell below the sill of the Lynch Strait (spec.sill).
    const pondsAt = (year) => ramp(year, spec.sill.year - 8, spec.sill.year + 1);
    return {
      draw(ctx, year) {
        if (lake.relief(ctx)) {
          const level = deadSeaLevel(year, spec), code = lake.code(level);
          ctx.save();
          ctx.beginPath(); ctx.rect(0, 0, W, DS_H); ctx.clip();
          const dry = pondsAt(year);
          ctx.lineJoin = "round";
          if (dry < 1) { // Under the flood grid: lake water where the ponds are today.
            ctx.fillStyle = ctx.strokeStyle = env.color("--xp-shallow");
            ctx.lineWidth = 2.5; ctx.fill(ponds); ctx.stroke(ponds);
          }
          lake.water(ctx, code, first);
          if (dry > 0) faded(ctx, dry, () => {
            ctx.fillStyle = env.color("--xp-pond"); ctx.fill(ponds);
            ctx.strokeStyle = env.color("--xp-pond-edge"); ctx.lineWidth = 0.8; ctx.stroke(ponds);
          });
          ctx.strokeStyle = env.color("--xp-then"); ctx.lineWidth = 1.4;
          faded(ctx, ramp(year, spec.control.min + 4, 1955), () => ctx.stroke(lake.shore(first)));
          // Below the level of the elevation model the drawn shore stops: it turns to dots, and a label says why.
          const beyond = ramp(level, map.dem_lake, map.dem_lake - 3);
          ctx.strokeStyle = env.color("--xp-foam"); ctx.lineWidth = 1.6; ctx.lineCap = "round";
          faded(ctx, 1 - beyond, () => ctx.stroke(lake.shore(code)));
          const n = interpolate(sinkholes, Math.min(year, lastCount));
          const shown = ramp(year, 1984, 1992);
          ctx.drawImage(env.layer("ds-labels", [0, 0, W, DS_H], (c) => {
            env.label(c, t.lake, ...place.lake, { size: 17, weight: 800, color: "--xp-on-water", halo: null });
            dot(c, env, ...place.ein_gedi);
            env.label(c, t.ein_gedi, place.ein_gedi[0] - 8, place.ein_gedi[1] + 4, { align: "right", size: 13, weight: 700 });
          }), 0, 0, W, DS_H);
          faded(ctx, 1 - dry, () => env.label(ctx, t.south, ...place.south, { size: 13, weight: 700, color: "--xp-on-water", halo: null }));
          faded(ctx, dry, () => env.label(ctx, t.ponds, ...place.south, { size: 13, weight: 700 }));
          faded(ctx, beyond, () => env.label(ctx, t.beyond, ...place.beyond, { size: 13, weight: 700, color: "--xp-on-water", halo: null }));
          faded(ctx, shown, () => {
            const [x, y] = place.count, size = 24 + 16 * ramp(n, 0, 6000);
            env.label(ctx, number(Math.round(n / 10) * 10), x, y, { size, weight: 800, color: "--accent" });
            env.label(ctx, year > lastCount ? t.count_end : t.count, x, y + 18, { size: 13, weight: 700 });
          });
          ctx.restore();
        }
        strip.draw(ctx, year);
        return moment(spec, year);
      },
      handle: strip.handle,
      drag: strip.drag,
    };
  },
};

// Measured monthly levels from late 1976; before that a few historic values (spec.historic, each with its source).
const levelSeries = new WeakMap();
function deadSeaLevel(year, spec) {
  if (!levelSeries.has(spec)) {
    const measured = spec.data.level.points.map(([date, value]) => {
      const [y, m, d] = date.split("-").map(Number);
      return [y + (m - 1) / 12 + (d - 1) / 365, value];
    });
    const first = measured[0][0];
    const historic = spec.historic.map((p) => [p.year, p.level]);
    if (historic.some(([y]) => y >= first)) throw new Error("dead-sea: a historic value overlaps the measured series");
    levelSeries.set(spec, { points: [...historic, ...measured], last: measured[measured.length - 1] });
  }
  const { points, last } = levelSeries.get(spec);
  // A year stands for its middle; the last year shows the latest measurement.
  return year >= spec.control.max ? last[1] : interpolate(points, Math.min(year + 0.5, last[0]));
}

explorableKit.kinds.lisan = {
  view: [0, 0, W, 540 + STRIP],
  valueParts(value, spec) {
    return { num: number(-value, 1), unit: spec.control.unit, note: metres(lisanLevel(value, spec)) };
  },
  create(spec, env) {
    const map = spec.data.map.points, t = spec.texts, H = map.screen[1];
    const curve = [];
    for (let v = spec.control.min; v <= spec.control.max + 1e-6; v += 0.1) curve.push([v, lisanLevel(v, spec)]);
    const [peakAt, peak] = curve.reduce((a, b) => (b[1] > a[1] ? b : a));
    const lake = makeMap(map, env, { box: [0, 0, ...map.screen], height: H, widest: peak, bed: ["--xp-bed", "--xp-bed-old"], reach: 22 });
    const strip = makeStrip(spec, env, { top: H, curve, low: -400, high: peak, token: "--xp-deep" });
    const p = map.points;
    return {
      draw(ctx, value) {
        if (lake.relief(ctx)) {
          const code = lake.code(lisanLevel(value, spec));
          const after = value > peakAt;
          ctx.save();
          ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
          lake.water(ctx, code, after ? lake.code(peak) : 0); // After the peak the lake leaves pale marl behind.
          ctx.strokeStyle = env.color("--xp-foam"); ctx.lineWidth = 1.3; ctx.lineCap = "round";
          ctx.stroke(lake.shore(code));
          ctx.drawImage(env.layer("lisan-labels", [0, 0, W, H], (c) => {
            c.strokeStyle = env.color("--xp-on-water"); c.lineWidth = 1.5; c.setLineDash([1, 4]); c.lineCap = "round";
            c.stroke(lake.shore(lake.lakeCode));
            c.setLineDash([]);
            env.label(c, t.today, 300, p.lake[1] + 4, { size: 13, weight: 700 });
            c.strokeStyle = env.color("--ink"); c.lineWidth = 1;
            c.beginPath(); c.moveTo(258, p.lake[1]); c.lineTo(p.lake[0] + 14, p.lake[1]); c.stroke();
            for (const [key, side, dy] of [["kinneret", 1, 0], ["beit_shean", -1, 0], ["masada", -1, 0], ["hatzeva", -1, 0]]) {
              const [x, y] = p[key];
              if (key !== "kinneret") dot(c, env, x, y);
              env.label(c, t[key], x + side * (key === "kinneret" ? 20 : 8), y + 4 + dy, { align: side > 0 ? "left" : "right", size: 13, weight: 700 });
            }
          }), 0, 0, W, H);
          ctx.restore();
        }
        strip.draw(ctx, value);
        return moment(spec, value);
      },
      handle: strip.handle,
      drag: strip.drag,
    };
  },
};

// Bartov's level curve (digitized, fig-a34-05) at an age, smoothed: the running median over 0.9 thousand years, then a
// soft mean. The jagged raw line would make the lake flicker; the high stand and the big falls stay.
const lisanSeries = new WeakMap();
function lisanLevel(value, spec) {
  if (!lisanSeries.has(spec)) {
    const raw = spec.data.level.points, last = raw[raw.length - 1][0];
    const ages = [];
    for (let i = Math.round(-spec.control.max * 10) - 12; i <= Math.round(-spec.control.min * 10) + 12; i++) ages.push(i / 10);
    const near = (list, i, n) => Array.from({ length: 2 * n + 1 }, (_, k) => list[clamp(i + k - n, 0, list.length - 1)]);
    const levels = ages.map((a) => interpolate(raw, Math.min(a, last)));
    const median = levels.map((_, i) => near(levels, i, 4).sort((a, b) => a - b)[4]);
    const weights = Array.from({ length: 15 }, (_, k) => Math.exp(-((k - 7) ** 2) / 18));
    const total = weights.reduce((a, b) => a + b);
    lisanSeries.set(spec, ages.map((a, i) => [a, near(median, i, 7).reduce((sum, v, k) => sum + v * weights[k], 0) / total]));
  }
  return interpolate(lisanSeries.get(spec), -value);
}
})();
