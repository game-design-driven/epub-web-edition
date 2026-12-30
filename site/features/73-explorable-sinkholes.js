// Sinkholes as the Dead Sea drops (figure fig-a14-07). A schematic west-east section of the shore. The lake holds
// back the fresh groundwater: the border between the two runs from the shoreline down to the west. When the lake
// falls, the border falls with it, fresh water reaches the salt layer and dissolves holes in it. Each hole grows
// unseen, up into the loose ground, until its roof falls in: a sinkhole.
// The control value is the lake level in metres below sea level. Everything on the canvas follows from the value
// (nothing runs on its own clock but the flow marks), so a frame is a few fills over fixed bitmaps.
explorableKit.kinds.sinkholes = (() => {
const { interpolate, number, iso, MINUS, clamp, ramp, polyline, shape } = explorableKit;

const W = 400, H = 410;
// Schematic geometry in drawing units, fitted to the two states of the printed figure: at -395 the salt lies fully in
// the salt water; at -414 its western part lies in the fresh water. TOP_LEVEL at y = LAKE_Y, SCALE units per metre.
const TOP_LEVEL = 395, LAKE_Y = 112, SCALE = 2.688;
const GROUND = [[0, 54], [30, 62], [60, 73], [95, 90], [130, 112], [170, 138], [215, 171], [260, 205], [300, 237], [350, 279], [400, 323]];
const SHORE = GROUND.map(([x, y]) => [y, x]); // The shoreline x for a lake surface y.
const SALT_TOP = [[30, 160], [60, 161], [100, 176], [150, 203], [215, 240], [300, 290], [400, 346]];
const SALT_THICK = 46;
const WATER_TABLE = 101; // Groundwater table at the west edge.
const LAKE_HANDLE_X = 370;

// The holes, west to east. grow and fall: levels between which the hole grows and its roof falls in (schematic, inside
// the printed figure's order: intact in 1960, broken salt and sinkholes by 2000). half: half width; rise: how far the
// roof climbs above the salt; pit: half width of the sinkhole at the surface.
const HOLES = [
  { x: 92, grow: [401.5, 411.5], fall: [411.5, 414], half: 34, rise: 27, pit: 25, seed: 0 },
  { x: 164, grow: [415.5, 427.5], fall: [427.5, 430.5], half: 28, rise: 20, pit: 21, seed: 3 },
  { x: 228, grow: [430, 443], fall: null, half: 29, rise: 14, pit: 20, seed: 6 },
];
// Outline of a hole: fixed bumps, so it looks dissolved and not drawn with a compass.
const BUMPS = [1, 0.9, 1.06, 0.93, 1.04, 0.95, 1.07, 0.9, 1.03, 0.94, 1.05, 0.96, 1.02, 0.91, 1.06, 0.95];
// The roof falls as three blocks: x from and to (share of the pit's half width), extra drop, final turn.
const BLOCKS = [[-0.9, -0.32, 0, -0.1], [-0.31, 0.32, 8, 0.05], [0.33, 0.9, -5, 0.14]];
// Bites out of the salt that stands in fresh water: x, side (0 top, 1 bottom), largest radius.
const BITES = [[36, 0, 9], [50, 1, 8], [58, 0, 6], [126, 0, 7], [131, 1, 9], [142, 0, 5], [196, 1, 7], [198, 0, 6]];

const ground = (x) => interpolate(GROUND, x);
const saltTop = (x) => interpolate(SALT_TOP, x);
const lakeY = (depth) => LAKE_Y + (depth - TOP_LEVEL) * SCALE;
// The border between fresh and salt water gets steeper as the lake falls away from the groundwater behind it.
const borderSlope = (depth) => 0.35 + 0.012 * (depth - TOP_LEVEL);

// First measured date at or below the level, or null above the first measurement (1976).
function dateOf(level, spec) {
  const first = spec.data.level.points.find(([, value]) => value <= level);
  return first ? new Date(first[0]) : null;
}
// One formatter: toLocaleDateString with options builds a new one on every call, and this runs on every frame.
const monthYear = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" });
function dateNote(depth, spec) {
  const mark = spec.marks.find((m) => m.value === depth && m.year);
  if (mark) return mark.year;
  const date = depth >= -spec.data.level.points[0][1] ? dateOf(-depth, spec) : null;
  return date ? monthYear.format(date) : "בין 1960 ל־1976";
}
// Each step of the control once: a drag asks for the same few values again and again.
const parts = new Map();
function valueParts(depth, spec) {
  if (!parts.has(depth)) parts.set(depth, { num: number(depth, 1), unit: spec.control.unit, note: dateNote(depth, spec) });
  return parts.get(depth);
}

function create(spec) {
  const L = spec.labels, t = spec.texts;
  const landPath = shape([...GROUND, [W, H], [0, H]]);
  const saltPath = shape([...SALT_TOP, [W, 346 + SALT_THICK], ...SALT_TOP.slice(2, -1).reverse().map(([x, y]) => [x, y + SALT_THICK]), [62, 200], [44, 184]]);
  const saltAngle = Math.atan2(56, 100);

  // The sum of the year at each half metre: texts are built once per step.
  const said = new Map();
  function tell(depth) {
    const key = Math.round(depth * 2) / 2;
    if (!said.has(key)) {
      const state = t.states.filter((s) => key >= s.from).at(-1);
      let count = "";
      if (state.count) {
        const series = spec.data.sinkholes.points, [lastYear, lastCount] = series.at(-1);
        const year = Math.min(lastYear, dateOf(-key, spec)?.getFullYear() ?? 0);
        const value = year === lastYear ? lastCount : Math.round(interpolate(series, year) / 10) * 10;
        if (year >= series[0][0]) count = ` ${t.count.replace("{year}", iso(year)).replace("{count}", iso(number(value)))}`;
      }
      said.set(key, `${state.headline}\n${state.text}${count}`);
    }
    return said.get(key);
  }

  function sky(c, env) {
    const air = c.createLinearGradient(0, 0, 0, 240);
    air.addColorStop(0, env.color("--xp-sink-sky-top"));
    air.addColorStop(1, env.color("--xp-sink-sky"));
    c.fillStyle = air;
    c.fillRect(0, 0, W, H);
    palm(c, env, 19, ground(19) + 1);
  }
  function dry(c, env) {
    sky(c, env);
    const land = c.createLinearGradient(0, 50, 0, H);
    land.addColorStop(0, env.color("--xp-sink-land"));
    land.addColorStop(1, env.color("--xp-sink-land-deep"));
    c.fillStyle = land;
    c.fill(landPath);
    beds(c, env, 0, W);
    grains(c, env);
    c.strokeStyle = env.color("--xp-sink-edge");
    c.lineWidth = 2.5;
    c.lineJoin = "round";
    c.stroke(polyline(new Path2D(), GROUND));
  }
  function wet(c, env, token) {
    c.fillStyle = env.color(token);
    c.fill(landPath);
    grains(c, env);
    salt(c, env);
  }
  // Layers of loose ground, down to the salt.
  function beds(c, env, from, to) {
    c.strokeStyle = env.color("--xp-sink-bed");
    c.lineWidth = 1.6;
    for (const f of [0.22, 0.45, 0.7]) {
      c.beginPath();
      for (let x = from; x <= to; x += 10) c.lineTo(x, ground(x) + f * (saltTop(x) - ground(x)) + Math.sin(x * 0.07 + f * 9) * 1.5);
      c.stroke();
    }
  }
  function palm(c, env, x, y) {
    c.lineCap = "round";
    c.strokeStyle = env.color("--xp-sink-edge");
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - 1, y - 16, x + 3, y - 32); c.stroke();
    c.strokeStyle = env.color("--xp-sink-palm");
    c.lineWidth = 2.6;
    for (const [dx, dy, bend] of [[-15, 3, -9], [-11, -8, -9], [0, -12, -5], [11, -8, -9], [15, 3, -9]]) {
      c.beginPath(); c.moveTo(x + 3, y - 32); c.quadraticCurveTo(x + 3 + dx * 0.55, y - 32 + dy + bend * 0.7, x + 3 + dx, y - 32 + dy + 4); c.stroke();
    }
  }
  function parasol(c, env) { // At the origin: the foot of the pole. After the parasol in the printed fig-a14-06.
    c.lineCap = "round";
    c.strokeStyle = env.color("--xp-sink-edge");
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, 2); c.lineTo(0, -30); c.stroke();
    c.fillStyle = env.color("--xp-sink-parasol");
    c.beginPath(); c.moveTo(-19, -23); c.quadraticCurveTo(-14, -39, 0, -40); c.quadraticCurveTo(14, -39, 19, -23);
    c.quadraticCurveTo(12.5, -27, 6.5, -23); c.quadraticCurveTo(0, -27, -6.5, -23); c.quadraticCurveTo(-12.5, -27, -19, -23); c.fill();
    c.fillStyle = env.color("--xp-sink-parasol-dark");
    c.beginPath(); c.moveTo(-6.5, -23); c.quadraticCurveTo(-5, -36, 0, -40); c.quadraticCurveTo(5, -36, 6.5, -23); c.quadraticCurveTo(0, -27, -6.5, -23); c.fill();
  }
  function grains(c, env) { // Water stands in the pores of the ground: it stays ground, and only the lake is open water.
    c.save();
    c.clip(landPath);
    c.fillStyle = env.color("--xp-sink-grain");
    c.beginPath();
    for (let y = 56, row = 0; y < H; y += 8, row++) for (let x = (row % 2) * 6 + 2; x < W; x += 12) {
      const dx = Math.sin(x * 12.9 + y * 7.3) * 2.5, dy = Math.sin(x * 4.1 + y * 9.7) * 2;
      c.moveTo(x + dx + 1.1, y + dy); c.arc(x + dx, y + dy, 1.1, 0, Math.PI * 2);
    }
    c.fill();
    c.restore();
  }
  function salt(c, env) {
    const fill = c.createLinearGradient(170, 200, 145, 255);
    fill.addColorStop(0, env.color("--xp-sink-salt"));
    fill.addColorStop(1, env.color("--xp-sink-salt-shade"));
    c.fillStyle = fill;
    c.fill(saltPath);
    c.save();
    c.clip(saltPath);
    c.strokeStyle = env.color("--xp-sink-salt-line"); // Crystal faces.
    c.lineWidth = 1.2;
    for (let x = 48; x < W; x += 27) {
      const y = saltTop(x), s = (x * 7) % 13;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 9 + s, y + 20); c.lineTo(x - 3 + s, y + 50); c.moveTo(x + 9 + s, y + 20); c.lineTo(x + 30, y + 26); c.stroke();
    }
    c.restore();
  }

  // One hole at growth g (0 to 1): its roof, its floor and its half width.
  function sizeOf(hole, depth, border) {
    const g = clamp((depth - hole.grow[0]) / (hole.grow[1] - hole.grow[0]), 0, 1);
    const top = saltTop(hole.x);
    const floor = Math.min(top + SALT_THICK - 3, border(hole.x)); // Only fresh water dissolves salt.
    const roof = top - hole.rise * ramp(g, 0.4, 1) + 3 * (1 - g);
    return { g, roof, floor: Math.max(floor, roof + 6), half: hole.half * (0.22 + 0.78 * g ** 0.7) * Math.min(1, g * 8) };
  }
  function outline(hole, { roof, floor, half }) {
    const mid = roof + (floor - roof) * 0.58, n = BUMPS.length, pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a), b = BUMPS[(i + hole.seed) % n];
      pts.push([hole.x + Math.sign(cos) * Math.abs(cos) ** 0.75 * half * b, mid + sin * b * (sin < 0 ? mid - roof : floor - mid) + cos * half * 0.2]);
    }
    const path = new Path2D(), half2 = (i) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
    path.moveTo(...half2(0));
    for (let i = 1; i <= n; i++) path.quadraticCurveTo(...pts[i % n], ...half2(i));
    path.closePath();
    return path;
  }
  function pit(ctx, env, hole, size, p) {
    const { x, pit: w } = hole, y0 = ground(x), deep = size.floor - 22;
    // Behind the fallen roof: the far wall of the shaft, from daylight down to the dark.
    ctx.fillStyle = env.gradient(`pit${x}`, 0, y0, 0, deep, [[0, "--xp-sink-wall"], [0.75, "--xp-sink-void"], [1, "--xp-sink-void"]]);
    ctx.fill(shape([[x - w, ground(x - w) - 1.5], [x + w, ground(x + w) - 1.5], [x + w - 2, y0 + 22], [x + w + 2, size.roof], [x + w + 1, deep], [x - w - 1, deep], [x - w - 2, size.roof], [x - w + 2, y0 + 18]]));
    const drop = size.floor - size.roof - 6;
    BLOCKS.forEach(([a, b, more, turn], i) => {
      const from = x + a * w, to = x + b * w, cx = (from + to) / 2, cy = (ground(cx) + size.roof) / 2;
      const q = ramp(p, 0.08 * i, 0.84 + 0.08 * i) ** 1.4;
      ctx.save();
      // The loose ground crumbles as it falls: each block loses height, and its foot still lands on the floor.
      const squash = 1 - 0.58 * ramp(p, 0.3, 0.95);
      ctx.translate(cx, cy + (drop + more) * q + ((1 - squash) * (size.roof - ground(cx))) / 2);
      ctx.rotate(turn * q);
      ctx.scale(1, squash);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = env.color("--xp-sink-land");
      ctx.fill(shape([[from, ground(from)], [to, ground(to)], [to - 1, cy + 4], [to, size.roof - 4], [cx + 2, size.roof], [from, size.roof - 3], [from + 1, cy - 3]]));
      ctx.strokeStyle = env.color("--xp-sink-bed");
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const f of [0.3, 0.62]) { ctx.moveTo(from + 1, ground(from) + f * (size.roof - ground(from))); ctx.lineTo(to - 1, ground(to) + f * (size.roof - ground(to))); }
      ctx.stroke();
      ctx.strokeStyle = env.color("--xp-sink-edge");
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(from, ground(from)); ctx.lineTo(to, ground(to)); ctx.stroke();
      if (hole === HOLES[0] && i === 1) { ctx.translate(cx, ground(cx)); ctx.scale(1, 1 / squash); ctx.rotate(0.3 * q); parasol(ctx, env); }
      ctx.restore();
    });
    // Loose ground heaps up around the feet of the blocks.
    const heap = ramp(p, 0.45, 1), foot = size.floor - 2, wide = size.half * 0.74;
    if (heap > 0) {
      ctx.fillStyle = env.color("--xp-sink-land-deep");
      ctx.beginPath();
      ctx.moveTo(x - wide, foot - 9);
      ctx.bezierCurveTo(x - wide * 0.55, foot - 22 * heap - 6, x - wide * 0.35, foot - 40 * heap, x + 2, foot - 38 * heap);
      ctx.bezierCurveTo(x + wide * 0.4, foot - 36 * heap, x + wide * 0.6, foot - 14 * heap, x + wide, foot - 2);
      ctx.quadraticCurveTo(x + wide * 0.4, foot + 3, x, foot + 1);
      ctx.quadraticCurveTo(x - wide * 0.6, foot + 1, x - wide, foot - 9);
      ctx.fill();
    }
    ctx.strokeStyle = env.color("--xp-sink-edge"); // The broken edges.
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - w, ground(x - w)); ctx.lineTo(x - w + 2, y0 + 18); ctx.lineTo(x - w - 2, size.roof);
    ctx.moveTo(x + w, ground(x + w)); ctx.lineTo(x + w - 2, y0 + 22); ctx.lineTo(x + w + 2, size.roof);
    ctx.stroke();
  }

  function draw(ctx, depth, env) {
    const yL = lakeY(depth), xs = interpolate(SHORE, yL), slope = borderSlope(depth);
    const border = (x) => yL + slope * (xs - x);
    const table = (x) => WATER_TABLE + ((yL - WATER_TABLE) * x) / xs;
    // Three fixed pictures of the ground: dry, full of fresh water, full of salt water. Their edges are the water table
    // and the border. The salt-water one is the full frame; the other two are copied through their zones.
    const copy = (key, paint) => { // Pixel for pixel: a copy at a broken size would be resampled on every frame.
      const bitmap = env.layer(key, [0, 0, W, H], paint);
      ctx.drawImage(bitmap, 0, 0, bitmap.width / env.pixel, bitmap.height / env.pixel);
    };
    const zone = (points, key, paint) => { ctx.save(); ctx.clip(shape(points)); copy(key, paint); ctx.restore(); };
    copy("salty", (c) => { sky(c, env); wet(c, env, "--xp-sink-brine"); });
    const shore = GROUND.filter(([x]) => x < xs);
    zone([[0, WATER_TABLE], [xs, yL], [0, border(0)]], "fresh", (c) => wet(c, env, "--xp-sink-fresh"));
    zone([...shore.map(([x, y]) => [x, y - 3]), [xs, yL - 1], [xs, yL], [0, WATER_TABLE]], "dry", (c) => dry(c, env));
    ctx.fillStyle = env.color("--xp-sink-fresh");
    ctx.beginPath();
    for (const [x, side, most] of BITES) {
      const y = saltTop(x) + side * SALT_THICK, r = most * clamp((border(x) - y) / 45, 0, 1);
      if (r > 0.5) { ctx.moveTo(x + r * 1.5, y); ctx.ellipse(x, y, r * 1.5, r, 0.45, 0, Math.PI * 2); }
    }
    ctx.fill();

    // The fresh water runs east to the lake, over, through and under the salt.
    ctx.strokeStyle = env.color("--xp-sink-flow");
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.setLineDash([9, 15]);
    ctx.lineDashOffset = reduceMotion.matches ? 0 : -((env.time * 16) % 24);
    ctx.beginPath();
    for (const f of [0.28, 0.6, 0.88]) {
      const end = xs - 12;
      ctx.moveTo(0, WATER_TABLE + f * (border(0) - WATER_TABLE));
      ctx.lineTo(end, table(end) + f * (border(end) - table(end)));
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
    ctx.globalAlpha = 1;

    let hidden = null, open = null; // The hole to name: the newest one still under its roof, and the first sinkhole.
    for (const hole of HOLES) {
      const p = hole.fall ? clamp((depth - hole.fall[0]) / (hole.fall[1] - hole.fall[0]), 0, 1) : 0;
      if (hole === HOLES[0] && p === 0) {
        ctx.save(); ctx.translate(hole.x, ground(hole.x)); parasol(ctx, env); ctx.restore();
      }
      if (depth <= hole.grow[0]) continue;
      const size = sizeOf(hole, depth, border), path = outline(hole, size);
      ctx.fillStyle = env.color("--xp-sink-void");
      ctx.fill(path);
      ctx.strokeStyle = env.color("--xp-sink-void-rim");
      ctx.lineWidth = 2;
      ctx.stroke(path);
      if (p > 0) { pit(ctx, env, hole, size, p); open ??= { hole, p }; }
      if (p < 1) hidden = { hole, size, p };
    }

    // The lake, over the ground east of the shoreline.
    ctx.fillStyle = env.gradient("lake", 0, LAKE_Y, 0, 330, [[0, "--xp-sink-lake"], [1, "--xp-sink-lake-deep"]]);
    ctx.fill(shape([[xs, yL], [W, yL], ...GROUND.filter(([x]) => x > xs).reverse()]));
    ctx.strokeStyle = env.color("--xp-sink-shine");
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(xs, yL); ctx.lineTo(W, yL); ctx.stroke();
    ctx.lineCap = "butt";

    const plain = { halo: null, weight: 700 };
    const fall = (depth - TOP_LEVEL) / (spec.control.max - TOP_LEVEL);
    env.label(ctx, L.lake, 280 + 78 * fall, yL + 34, { ...plain, size: 14, color: "--xp-sink-on-dark" });
    env.label(ctx, L.salt, 330, 336, { ...plain, size: 14, color: "--xp-sink-salt-ink", rotate: saltAngle });
    const faded = (alpha, paint) => { if (alpha <= 0.01) return; ctx.globalAlpha = alpha; paint(); ctx.globalAlpha = 1; };
    faded(1 - ramp(depth, 421, 424), () => env.label(ctx, L.brine, 150, 330, { ...plain, color: "--xp-sink-on-dark" }));
    // Fresh water: west of the salt first; under the salt once the first hole has taken that place.
    faded(1 - ramp(depth, 411, 412.5), () => env.label(ctx, L.fresh, 48, 127 + 6 * ramp(depth, 399, 405), { ...plain, color: "--xp-sink-fresh-ink", halo: "--xp-sink-fresh" }));
    faded(ramp(depth, 416, 418), () => env.label(ctx, L.fresh, 56, 240, { ...plain, color: "--xp-sink-fresh-ink", halo: "--xp-sink-fresh" }));
    if (hidden) faded(ramp(hidden.size.g, 0.48, 0.58) * (1 - ramp(hidden.p, 0, 0.2)), () =>
      env.label(ctx, L.hole, hidden.hole.x, (hidden.size.roof + hidden.size.floor) / 2 + 6, { ...plain, size: 15, color: "--xp-sink-on-dark" }));
    if (open) faded(ramp(open.p, 0.6, 1), () => env.label(ctx, L.sinkhole, open.hole.x + 6, ground(open.hole.x) - 18, { weight: 800, size: 16, halo: null }));
    env.figures(ctx, `${MINUS}${number(Math.round(depth))}`, LAKE_HANDLE_X + 20, yL - 22, { size: 14 });
    return tell(depth);
  }

  return {
    draw,
    handle: (depth) => [LAKE_HANDLE_X, lakeY(depth)],
    drag: (point) => TOP_LEVEL + (point.y - LAKE_Y) / SCALE,
  };
}
return { view: [0, 0, W, H], animated: true, valueParts, create };
})();
