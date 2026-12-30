// The Dead Sea's water (chapter a36). Two kinds:
// - layers (figure fig-a36-01): a section of the lake. Light water with life floats on heavy, airless water; the light
//   water grows saltier and its border sinks; in winter 1978/9 the whole lake turns over.
// - inflow (figure fig-a36-08): the shore in 2070 for a yearly inflow. The yearly level change is read from the
//   digitized chart fig-a36-11 (brine and sea water) and runs on from today's measured level.
explorableKit.kinds.layers = (() => {
const { ramp, shape } = explorableKit;

const W = 400, H = 400, SURFACE = 104, FLOOR = 372;
const TURN = 58; // The control value at which the lake starts to turn over.
const DEPTH = 330; // Metres from the surface to the deepest point of the printed profile.
// The basin in its own coordinates: a runs from the left wall to the right wall, b from the surface to the floor.
const left = (b) => 34 + 62 * b ** 1.7, right = (b) => 392 - 58 * b ** 2;
const yOf = (b) => SURFACE + b * (FLOOR - SURFACE);
const xOf = (a, b) => left(b) + a * (right(b) - left(b));
const smooth = (t) => t * t * (3 - 2 * t);

// The overturn: two closed cells, dark water up the middle and light water down both walls. The flow has no
// divergence, so the border between the waters folds into spirals and never crosses itself.
const STEPS = 44, SPEED = 0.43;
function flow(a, b) {
  const p = 2 * Math.PI * a, q = Math.PI * b;
  return [-Math.PI * Math.sin(p) * Math.cos(q), 2 * Math.PI * Math.cos(p) * Math.sin(q)];
}
function path(a, b) {
  const out = new Float32Array((STEPS + 1) * 2), h = SPEED / STEPS;
  out[0] = a; out[1] = b;
  for (let i = 1; i <= STEPS; i++) {
    const [u, w] = flow(a, b), [u2, w2] = flow(a + (u * h) / 2, b + (w * h) / 2);
    a += u2 * h; b += w2 * h;
    out[2 * i] = a; out[2 * i + 1] = b;
  }
  return out;
}
// The border as particles; more of them where the flow pulls them apart.
function borderPaths(b) {
  let line = Array.from({ length: 121 }, (_, i) => ({ a: i / 120, path: path(i / 120, b) }));
  for (let round = 0; round < 5; round++) {
    const next = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1].path, q = line[i].path, e = STEPS * 2;
      if (line.length < 700 && Math.hypot(p[e] - q[e], p[e + 1] - q[e + 1]) > 0.025) {
        const a = (line[i - 1].a + line[i].a) / 2;
        next.push({ a, path: path(a, b) });
      }
      next.push(line[i]);
    }
    line = next;
  }
  return line.map((p) => p.path);
}

function rgb(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`layers: colour ${hex} is not #rrggbb`);
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(" ")})`;
// Even scatter without a random source: the drawing is the same on every visit.
const scatter = (n, seed) => Array.from({ length: n }, (_, i) => [(seed + (i + 1) * 0.754878) % 1, (seed + (i + 1) * 0.569840) % 1]);

// Few, large marks: one in each column, so none touch.
const rows = (n) => Array.from({ length: n }, (_, i) => [(i + 0.5) / n, (0.3 + i * 0.618034) % 1]);

function create(spec, env) {
  const L = spec.labels, t = spec.texts;
  const from = spec.boundary_m / DEPTH, to = 0.46;
  const depthAt = (v) => from + (to - from) * Math.min(1, v / TURN);
  const border = borderPaths(to);
  // The middle of each layer stays free of particles: its name stands there.
  const track = (points, lower) => points.filter(([a, f]) => a < 0.2 || a > 0.8 || f < (lower ? 0.32 : 0.2) || f > (lower ? 0.68 : 0.8)).map(([a, f]) => {
    const u = 0.04 + 0.92 * a, g = 0.1 + 0.8 * f;
    return { u, g, path: path(u, lower ? to + g * (1 - to) : g * to), lower };
  }).filter((p) => { const a = p.path[2 * STEPS], b = p.path[2 * STEPS + 1]; return a < 0.08 || a > 0.92 || b < 0.36 || b > 0.59; }); // Nor where the last name stands.
  // Out of column order, so the cells that die first are spread over the lake.
  const life = track(rows(62), false).map((p, i) => [(i * 0.618034) % 1, p]).sort((p, q) => p[0] - q[0]).map(([, p]) => p);
  const topSalt = track(scatter(84, 0.41), false), deepSalt = track(scatter(120, 0.77), true);
  const air = track(rows(57), false);
  // A particle's place: with its layer before the overturn, along its path during it.
  function place(p, v, turn) {
    if (turn > 0) {
      const s = turn * STEPS, i = Math.min(STEPS - 1, Math.floor(s)), k = s - i;
      const a = p.path[2 * i] + (p.path[2 * i + 2] - p.path[2 * i]) * k, b = p.path[2 * i + 1] + (p.path[2 * i + 3] - p.path[2 * i + 1]) * k;
      return [xOf(a, b), yOf(b)];
    }
    const d = depthAt(v), b = p.lower ? d + p.g * (1 - d) : p.g * d;
    return [xOf(p.u, b), yOf(b)];
  }
  const rim = Array.from({ length: 31 }, (_, i) => i / 30);
  const basin = shape([...rim.map((b) => [left(b), yOf(b)]), ...rim.toReversed().map((b) => [right(b), yOf(b)])]);

  function ground(c) {
    c.fillStyle = env.gradient("sky", 0, 0, 0, SURFACE, [[0, "--xw-sky"], [1, "--xw-sky-low"]]);
    c.fillRect(0, 0, W, H);
    c.fillStyle = env.color("--xw-hills");
    c.fill(shape([[90, 110], [150, 84], [196, 90], [248, 68], [290, 78], [336, 62], [400, 76], [400, 110]]));
    c.fillStyle = env.gradient("ground", 0, 40, 0, H, [[0, "--xw-ground"], [1, "--xw-ground-deep"]]);
    // The western cliff, where the flood falls, and the low far shore.
    c.fill(shape([[0, 34], [30, 30], [47, 34], [50, 62], [58, 70], [60, 116], [80, 130], [380, 130], [384, 100], [400, 96], [400, H], [0, H]]));
    c.strokeStyle = env.color("--xw-ground-line");
    c.lineWidth = 1.5;
    for (const line of [[[0, 52], [48, 50]], [[0, 76], [58, 74]], [[0, 150], [34, 148]], [[0, 210], [44, 206]], [[0, 280], [62, 276]], [[0, 345], [84, 340]], [[376, 210], [400, 208]], [[362, 280], [400, 276]], [[346, 345], [400, 340]]])
      c.stroke(shape(line, false));
  }

  function dots(ctx, list, v, turn, color, alpha, draw) {
    if (alpha < 0.01) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = env.color(color);
    ctx.strokeStyle = env.color(color);
    ctx.beginPath();
    list.forEach((p, i) => draw(...place(p, v, turn), i));
  }

  function draw(ctx, v) {
    const view = [0, 0, W, H];
    ctx.drawImage(env.layer("ground", view, ground), ...view);
    const salted = Math.min(1, v / TURN), turning = ramp(v, TURN, 96), turn = turning ** 1.35;
    const blend = smooth(ramp(v, 80, 98)); // The two waters become one.
    const one = rgb(env.color("--xw-mixed"));
    const topNow = mix(rgb(env.color("--xw-light")), rgb(env.color("--xw-salted")), salted);
    const topRgb = topNow.match(/\d+/g).map(Number);

    ctx.save();
    ctx.clip(basin);
    ctx.fillStyle = mix(rgb(env.color("--xw-deep")), one, blend);
    ctx.fillRect(0, SURFACE, W, H - SURFACE);
    ctx.fillStyle = mix(topRgb, one, blend);
    ctx.beginPath();
    ctx.moveTo(W, SURFACE - 2);
    ctx.lineTo(0, SURFACE - 2);
    if (turn > 0) {
      const s = turn * STEPS, i = 2 * Math.min(STEPS - 1, Math.floor(s)), k = s - i / 2;
      for (const p of border) {
        const a = p[i] + (p[i + 2] - p[i]) * k, b = p[i + 1] + (p[i + 3] - p[i + 1]) * k;
        ctx.lineTo(xOf(a, b), yOf(b));
      }
    } else {
      const y = yOf(depthAt(v));
      ctx.lineTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.closePath();
    ctx.fill();
    if (blend < 0.98) { // A bright edge on the border between the waters.
      ctx.globalAlpha = 0.55 * (1 - blend);
      ctx.strokeStyle = env.color("--xw-foam");
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    const square = (r) => (x, y) => ctx.rect(x - r, y - r, 2 * r, 2 * r);
    dots(ctx, deepSalt, v, turn, "--xw-foam", 0.5 - 0.1 * blend, square(1.15));
    ctx.fill();
    // Salt fills the upper water grain by grain.
    const grains = topSalt.slice(0, Math.round(topSalt.length * salted));
    dots(ctx, grains, v, turn, "--xw-foam", 0.6 - 0.2 * blend, square(1.15));
    ctx.fill();
    const alive = 1 - ramp(v, 14, 54);
    const living = life.slice(0, Math.ceil(life.length * alive));
    const cell = (kind) => (x, y, i) => { if ((i % 3 === 0) === kind) { ctx.moveTo(x + 3.4, y); ctx.ellipse(x, y, 3.4, 2.4, 0.5, 0, Math.PI * 2); } };
    dots(ctx, living, v, turn, "--xw-algae", Math.min(1, alive * 3), cell(false));
    ctx.fill();
    dots(ctx, living, v, turn, "--xw-archaea", Math.min(1, alive * 3), cell(true));
    ctx.fill();
    dots(ctx, air, v, turn, "--xw-foam", 0.95 * ramp(v, TURN - 4, TURN + 6), (x, y) => { ctx.moveTo(x + 3, y); ctx.arc(x, y, 3, 0, Math.PI * 2); });
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Gypsum grows on the floor once the lake has mixed.
    const crystals = ramp(v, 84, 100);
    if (crystals > 0) {
      ctx.fillStyle = env.color("--xw-salt");
      ctx.beginPath();
      for (let i = 0, x = left(1) + 4; x < right(1); i++, x += 11) {
        const h = crystals * (9 + 7 * ((i * 0.618) % 1));
        ctx.moveTo(x - 7, FLOOR + 1); ctx.lineTo(x - 1, FLOOR - h); ctx.lineTo(x + 3, FLOOR - h * 0.8); ctx.lineTo(x + 7, FLOOR + 1);
      }
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = env.color("--xw-foam");
    ctx.lineWidth = 2;
    ctx.stroke(shape([[left(0) + 26, SURFACE], [right(0), SURFACE]], false));

    // The flood over the cliff thins out as less runoff reaches the lake.
    const flood = 13 - 10.5 * salted;
    ctx.strokeStyle = env.color("--xw-flood");
    ctx.lineJoin = "round";
    ctx.lineWidth = flood;
    const x = 46 + flood / 2;
    ctx.beginPath();
    ctx.moveTo(0, 33 - flood / 2); ctx.lineTo(x - 8, 33 - flood / 2);
    ctx.quadraticCurveTo(x + 6, 34, x + 9, 60); ctx.lineTo(x + 11, SURFACE + 2);
    ctx.stroke();
    ctx.fillStyle = env.color("--xw-foam");
    ctx.beginPath();
    for (const [dx, r] of [[-7, 0.35], [0, 0.5], [8, 0.4]]) { ctx.moveTo(x + 11 + dx + flood * r, SURFACE); ctx.arc(x + 11 + dx, SURFACE, flood * r, 0, Math.PI * 2); }
    ctx.fill();

    const say = (text, lx, ly, alpha, look) => {
      if (alpha < 0.01) return;
      ctx.globalAlpha = Math.min(1, alpha);
      env.label(ctx, text, lx, ly, { halo: null, ...look });
      ctx.globalAlpha = 1;
    };
    const big = { size: 17, weight: 800 }, calm = 1 - ramp(v, TURN - 3, TURN + 3);
    say(L.runoff, 84, 62, 1 - ramp(v, 40, 54), { align: "left", size: 14, weight: 700, color: "--xw-flood-ink" });
    const middle = SURFACE + (yOf(depthAt(v)) - SURFACE) / 2 + 6;
    say(L.light, 214, middle, 1 - ramp(v, 13, 16), { ...big, color: "--xw-on-light" });
    say(L.saltier, 214, middle, ramp(v, 16, 19) * calm, { ...big, color: "--xw-on-deep", halo: "--xw-salted" });
    const low = (yOf(depthAt(v)) + FLOOR) / 2;
    say(L.heavy, 214, low, calm, { ...big, color: "--xw-on-deep" });
    say(L.airless, 214, low + 21, calm, { size: 14, color: "--xw-on-deep" });
    // The overturn: which water goes down, which comes up.
    const flip = ramp(v, 73, 76) * (1 - ramp(v, 82, 86)); // While both waters fill the places of the arrows.
    if (flip > 0.01) {
      ctx.globalAlpha = flip;
      ctx.fillStyle = env.color("--xw-on-deep");
      for (const [ax, ay, way] of [[116, 262, 1], [303, 292, 1], [213, 262, -1]]) {
        ctx.save(); ctx.translate(ax, ay); ctx.scale(1, way);
        ctx.fill(shape([[0, 32], [-17, 8], [-7, 8], [-7, -30], [7, -30], [7, 8], [17, 8]]));
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      say(L.down, 117, 315, flip, { size: 15, weight: 800, color: "--xw-on-deep" });
      say(L.up, 213, 316, flip, { size: 15, weight: 800, color: "--xw-on-deep" });
    }
    say(L.winter, 226, 50, ramp(v, TURN, TURN + 5), { size: 22, weight: 800 });
    const done = ramp(v, 94, 99);
    say(L.mixed, 214, 230, done, { ...big, color: "--xw-on-deep", halo: "--xw-mixed" });
    say(L.oxygen, 214, 253, done, { size: 14, color: "--xw-on-deep", halo: "--xw-mixed" });
    say(L.gypsum, 214, FLOOR + 19, ramp(v, 90, 96), { size: 14, color: "--xw-on-ground" });

    return v < 14 ? t.start : v < 38 ? t.saltier : v < TURN ? t.sinks : v < 92 ? t.turns : t.mixed;
  }

  // The grip rides the border, then the light water that goes down the right wall.
  const gripDepth = (v) => (v <= TURN ? depthAt(v) : to + (0.93 - to) * ((v - TURN) / (100 - TURN)));
  const valueAt = (b) => (b <= to ? ((b - from) / (to - from)) * TURN : TURN + ((b - to) / (0.93 - to)) * (100 - TURN));
  return {
    draw,
    handle: (v) => [xOf(0.91, gripDepth(v)), yOf(gripDepth(v))],
    drag: (point, start) => valueAt(gripDepth(start.value) + (point.y - start.point.y) / (FLOOR - SURFACE)),
  };
}
const state = (v, s) => (v < TURN ? s.labels.state_layered : v < 92 ? s.labels.state_turning : s.labels.state_mixed);
return { view: [0, 0, W, H], valueParts: (v, spec) => ({ num: "", unit: state(v, spec), note: "" }), create };
})();

explorableKit.kinds.inflow = (() => {
const { interpolate, number, iso, ramp, polyline, shape } = explorableKit;

const W = 400, H = 436;
const yOf = (level) => 64 + (-396 - level) * 3.2; // Drawing units per metre: 3.2.
const PER_M = 3.2, FALL = 196, PIPE = 26; // FALL: x of the falling water; PIPE: y of the pipe.
function decimalYear(date) {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`inflow: bad date ${date}`);
  return y + (m - 1) / 12 + (d - 1) / 365;
}

function create(spec, env) {
  const L = spec.labels, t = spec.texts;
  const history = spec.data.level.points;
  if (!history.length) throw new Error("inflow: no level data");
  const [lastDate, today] = history.at(-1);
  const years = spec.end_year - decimalYear(lastDate);
  if (years <= 0) throw new Error(`inflow: the last level date ${lastDate} is after ${spec.end_year}`);
  // Metres above (+) or below today's level at the end year, for brine and for sea water.
  const change = (inflow) => ({ brine: interpolate(spec.data.rb.points, inflow) * years, sea: interpolate(spec.data.sw.points, inflow) * years });
  const middle = (inflow) => { const c = change(inflow); return (c.brine + c.sea) / 2; };
  const { min, max } = spec.control;
  const unitsPerInflow = ((middle(max) - middle(min)) * PER_M) / (max - min);

  // The shore: a terrace at the measured level of each date (first, then each ten years, then today), and below
  // today's level a plain slope.
  const first = history[0][0], year0 = Number(first.slice(0, 4));
  const terraces = [history[0][1]];
  for (let y = year0 + 10; y < decimalYear(lastDate) - 4; y += 10) terraces.push(history.find(([d]) => d >= `${y}${first.slice(4)}`)[1]);
  terraces.push(today);
  const shore = [[W, yOf(terraces[0]) - 22], [388, yOf(terraces[0]) - 20]];
  let x = 382;
  terraces.forEach((lvl, i) => {
    const flat = i === terraces.length - 1 ? 50 : 14;
    shore.push([x, yOf(lvl)], [x - flat, yOf(lvl) + 1]);
    x -= flat + 7;
  });
  const beach = x + 7; // The outer edge of today's beach.
  shore.push([beach - 6, yOf(today) + 22], [beach - 13, yOf(-464)], [beach - 17, yOf(-486)], [beach - 32, H]);
  const land = shape([...shore, [W, H]]);

  function ground(c) {
    c.fillStyle = env.gradient("sky2", 0, 0, 0, 300, [[0, "--xw-sky"], [1, "--xw-sky-low"]]);
    c.fillRect(0, 0, W, H);
    c.fillStyle = env.gradient("land2", 0, 40, 0, H, [[0, "--xw-ground"], [1, "--xw-ground-deep"]]);
    c.fill(land);
    // Old shorelines: a salt rim on each terrace.
    c.strokeStyle = env.color("--xw-salt");
    c.lineWidth = 3;
    c.lineJoin = "round";
    c.stroke(polyline(new Path2D(), shore.slice(2, 2 + terraces.length * 2)));
    c.strokeStyle = env.color("--ink");
    c.lineWidth = 1.5;
    c.globalAlpha = 0.55;
    c.setLineDash([3, 4]);
    c.stroke(shape([[0, yOf(terraces[0])], [366, yOf(terraces[0])]], false));
    c.setLineDash([]);
    c.globalAlpha = 1;
    env.label(c, L.first.replace("{year}", String(year0)), 12, yOf(terraces[0]) - 8, { align: "left", size: 14, weight: 700, halo: null });
    env.label(c, L.today, W - 12, yOf(today) + 5, { align: "right", size: 13, weight: 700, halo: null, color: "--xw-on-ground" });
    // A sunshade and a chair on today's beach.
    const y = yOf(today), s = beach + 15;
    c.strokeStyle = env.color("--ink");
    c.lineWidth = 2;
    c.stroke(shape([[s, y], [s, y - 34]], false));
    c.stroke(shape([[s + 8, y - 12], [s + 12, y - 4], [s + 21, y - 4], [s + 21, y]], false));
    c.stroke(shape([[s + 12, y - 4], [s + 11, y]], false));
    c.fillStyle = env.color("--accent");
    c.beginPath();
    c.arc(s, y - 26, 19, Math.PI * 1.08, Math.PI * 1.92);
    c.closePath();
    c.fill();
  }
  const pier = shore[2 + 2 * (terraces.length - 2)][0] - 7; // On the terrace above today's beach.
  function pipe(c) {
    const y = PIPE;
    c.fillStyle = env.color("--xw-pipe-dark");
    for (const [px, bottom] of [[pier, yOf(terraces.at(-2)) + 2]]) c.fillRect(px - 3, y, 6, bottom - y);
    c.fillStyle = env.gradient("pipe", 0, y - 17, 0, y + 17, [[0, "--xw-pipe"], [1, "--xw-pipe-dark"]]);
    c.fillRect(FALL + 12, y - 14, W - FALL - 12, 28);
    c.fillRect(FALL + 12, y - 18, 9, 36);
    c.fillRect(330, y - 17, 7, 34);
  }

  function draw(ctx, inflow) {
    const view = [0, 0, W, H];
    ctx.drawImage(env.layer("ground2", view, (c) => { ground(c); pipe(c); }), ...view);
    const { brine, sea } = change(inflow);
    const yBrine = yOf(today + brine), ySea = yOf(today + sea), yToday = yOf(today);
    // The falling water: as thick as the inflow.
    const thick = 32 * (inflow / max);
    if (thick > 0.2) {
      ctx.fillStyle = env.color("--xw-flood");
      ctx.beginPath();
      ctx.moveTo(FALL + 14, PIPE - thick * 0.38);
      ctx.quadraticCurveTo(FALL - thick / 2, PIPE - thick * 0.38, FALL - thick / 2, PIPE + 42);
      ctx.lineTo(FALL - thick / 2 - 2, ySea + 6);
      ctx.lineTo(FALL + thick / 2 + 2, ySea + 6);
      ctx.lineTo(FALL + thick / 2, PIPE + 42);
      ctx.quadraticCurveTo(FALL + thick / 2, PIPE + thick * 0.38, FALL + 14, PIPE + thick * 0.38);
      ctx.fill();
    }
    // The lake: certain water up to the sea-water line, and the strip that only brine would add.
    const water = (top) => { ctx.beginPath(); ctx.rect(0, top, W, H - top); };
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (const p of shore.toReversed()) ctx.lineTo(...p);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = env.color("--xw-maybe");
    ctx.fillRect(0, yBrine, W, ySea - yBrine);
    ctx.globalAlpha = 0.93;
    ctx.fillStyle = env.gradient("lake2", 0, 190, 0, H, [[0, "--xw-salted"], [1, "--xw-deep"]]);
    water(ySea);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = env.color("--xw-foam");
    ctx.lineWidth = 2;
    ctx.stroke(shape([[0, ySea], [W, ySea]], false));
    ctx.strokeStyle = env.color("--xw-mixed");
    ctx.setLineDash([6, 4]);
    ctx.stroke(shape([[0, yBrine], [W, yBrine]], false));
    ctx.setLineDash([]);
    if (thick > 0.2) {
      ctx.fillStyle = env.color("--xw-foam");
      ctx.beginPath();
      for (const [dx, r] of [[-0.75, 0.3], [-0.2, 0.42], [0.35, 0.36], [0.85, 0.26]]) {
        ctx.moveTo(FALL + dx * thick + r * thick, ySea);
        ctx.arc(FALL + dx * thick, ySea, r * thick, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();

    // Today's level.
    ctx.strokeStyle = env.color("--ink");
    ctx.lineWidth = 1.8;
    ctx.setLineDash([3, 4]);
    ctx.stroke(shape([[0, yToday], [277, yToday]], false));
    ctx.setLineDash([]);
    if (ySea - yBrine > 11) {
      ctx.globalAlpha = ramp(ySea - yBrine, 11, 16);
      env.label(ctx, L.brine, 172, yBrine + (ySea - yBrine) / 2 + 5, { align: "right", size: 12, halo: "--xw-strip" });
      ctx.globalAlpha = 1;
    }
    const metres = (a, b) => { const p = Math.round(Math.abs(a)), q = Math.round(Math.abs(b)); return p === q ? iso(number(p)) : iso(`${number(Math.min(p, q))}–${number(Math.max(p, q))}`); };
    // Both ends of the range on one side of today, or one end close to today, or about the same.
    const [line, m] = brine < -3 ? [L.lower, metres(brine, sea)] : sea > 1 ? [L.higher, metres(brine, sea)]
      : sea < -7 ? [L.lower_to, metres(sea, sea)] : brine > 7 ? [L.higher_to, metres(brine, brine)] : [L.same, ""];
    env.label(ctx, L.year, 104, ySea + 32, { size: 14, halo: null, color: "--xw-on-deep" });
    env.label(ctx, line.replace("{m}", m), 104, ySea + 54, { size: 17, weight: 800, halo: null, color: "--xw-on-deep" });

    return inflow < 60 ? t.none : inflow < 340 ? t.slower : inflow < 470 ? t.stage_a : inflow < 690 ? t.closer : inflow < 890 ? t.steady : t.rises;
  }

  return {
    draw,
    handle: (inflow) => [26, yOf(today + middle(inflow))],
    drag: (point, start) => start.value + (start.point.y - point.y) / unitsPerInflow,
  };
}
return { view: [0, 0, W, H], valueParts: (v, spec) => ({ num: number(v), unit: spec.control.unit, note: "" }), create };
})();
