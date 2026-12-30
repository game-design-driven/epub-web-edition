// Road 90 over a hidden hole (figure fig-a14-21). The same road twice, cut open along its length, with the same hole
// growing under both. Above, without the sheets: the roof gets thin and the road falls in, and the car has to stop.
// Below, with the layers of the printed figure: the sheets stretch over the hole and carry the road and the car.
// The control value is the size of the hole in percent of the largest one drawn: schematic.
explorableKit.kinds.road = (() => {
const { interpolate, number, clamp, ramp, shape } = explorableKit;

const W = 400, PANEL = 200, GAP = 6, H = 2 * PANEL + GAP;
const MID = 215, SKY = 58, FLOOR = PANEL - 16;
// Heights in a panel. The road is seen a little from above (its white line shows), then its cut face.
const ROAD_BACK = SKY, ROAD_FRONT = SKY + 17, ASPHALT = ROAD_FRONT + 7, BOTTOM = ASPHALT + 25; // BOTTOM: base, or sheets.
const FALL = [28, 36]; // Without the sheets, the thin roof fails over this part of the control.
const MORE_FALLS = [[52, 59], [76, 83]]; // The broken edges keep falling in as the hole grows: left, then right.
// The hole: half width and roof height for a value; the roof reaches the road layers at 28 and stays there.
const HALF = [[0, 0], [5, 22], [28, 66], [100, 124]];
const ROOF = [[0, FLOOR - 2], [5, FLOOR - 18], [28, BOTTOM + 5], [36, BOTTOM], [100, BOTTOM]];
const HOLE_EDGE = [[-1, 0.02], [-1.03, 0.3], [-0.93, 0.56], [-0.84, 0.72], [-0.66, 0.88], [-0.4, 0.97], [-0.12, 1], [0.16, 0.98], [0.42, 1], [0.63, 0.9], [0.83, 0.75], [0.95, 0.52], [1.02, 0.28], [1, 0.02]];
const GONE = 47; // Half width of the road part that falls first.
const EDGE_PIECE = 24; // Width of each later piece.
const STRIPS = 24; // The dipping road is drawn in this many strips.
const SAG = 15; // Dip of the sheets at the widest hole.

const half = (v) => interpolate(HALF, v), roof = (v) => interpolate(ROOF, v);
const open = (v) => ramp(v, 22, 90); // How far the sheets are stretched.
const stateOf = (v) => (v < 3 ? "none" : v < 17 ? "growing" : v < 29 ? "thin" : v < 55 ? "collapse" : v < 90 ? "holds" : "case");
const valueParts = (v, spec) => ({ num: number(v), unit: spec.control.unit, note: "" });

function create(spec, env) {
  const L = spec.labels, t = spec.texts;
  const BEYOND = PANEL + GAP;

  // Fixed parts of a panel: sky, hills, road, ground. The holes and the dip are drawn over them.
  function still(c, layers) {
    const sky = c.createLinearGradient(0, 0, 0, SKY);
    sky.addColorStop(0, env.color("--xp-road-sky-top"));
    sky.addColorStop(1, env.color("--xp-road-sky"));
    c.fillStyle = sky;
    c.fillRect(0, 0, W, SKY + 2);
    c.fillStyle = env.color("--xp-road-hill");
    c.fill(shape([[0, SKY], [0, 42], [38, 36], [80, 45], [130, 38], [190, 47], [250, 40], [300, 46], [352, 35], [400, 41], [W, SKY]]));
    const land = c.createLinearGradient(0, BOTTOM, 0, PANEL);
    land.addColorStop(0, env.color("--xp-road-land"));
    land.addColorStop(1, env.color("--xp-road-land-deep"));
    c.fillStyle = land;
    c.fillRect(0, SKY + 2, W, PANEL - SKY - 2);
    c.fillStyle = env.color("--xp-road-stone-dark");
    for (let i = 0; i < 46; i++) { // Pebbles.
      const x = (i * 83.7) % W, y = BOTTOM + 12 + ((i * 37.3) % (PANEL - BOTTOM - 16));
      c.beginPath(); c.ellipse(x, y, 1.6 + (i % 3), 1.1 + (i % 3) * 0.6, i, 0, Math.PI * 2); c.fill();
    }
    road(c, layers, 0, W);
  }
  // A stretch of road from x0 to x1: surface with its line, cut asphalt, and the layers under it.
  function road(c, layers, x0, x1) {
    const band = (top, bottom, token) => { c.fillStyle = env.color(token); c.fillRect(x0, top, x1 - x0, bottom - top); };
    const line = (y, token, width, dash) => { c.strokeStyle = env.color(token); c.lineWidth = width; c.setLineDash(dash); c.lineDashOffset = x0; c.stroke(shape([[x0, y], [x1, y]], false)); c.setLineDash([]); };
    const stones = (top, bottom, r) => {
      c.fillStyle = env.color("--xp-road-stone");
      c.strokeStyle = env.color("--xp-road-stone-dark");
      c.lineWidth = 0.9;
      c.beginPath();
      for (let y = top + r, row = 0; y <= bottom - r + 0.6; y += r * 1.9, row++) for (let x = Math.ceil(x0 / (r * 2.5)) * r * 2.5 + (row % 2) * r * 1.2; x < x1 - 1; x += r * 2.5) {
        if (x - r < x0) continue;
        const s = 0.84 + 0.22 * Math.abs(Math.sin(x * 5.3 + y * 2.9)); // Stones of different sizes.
        c.moveTo(x + r * 1.15 * s, y); c.ellipse(x, y, r * 1.15 * s, r * 0.9 * s, 0, 0, Math.PI * 2);
      }
      c.fill();
      c.stroke();
    };
    band(ROAD_BACK, ROAD_FRONT, "--xp-road-asphalt");
    line(ROAD_BACK + 2.2, "--xp-road-line", 1, []);
    line((ROAD_BACK + ROAD_FRONT) / 2 + 0.5, "--xp-road-line", 2.2, [18, 14]);
    line(ROAD_FRONT - 2, "--xp-road-line", 1.4, []);
    band(ROAD_FRONT, ASPHALT, "--xp-road-asphalt-cut");
    band(ASPHALT, BOTTOM, "--xp-road-base");
    if (layers) {
      stones(ASPHALT + 0.5, ASPHALT + 9.5, 2.9);
      stones(ASPHALT + 11.5, BOTTOM - 4, 2.5);
      line(ASPHALT + 10.5, "--xp-road-grid", 1.8, [4, 1.5]);
      line(BOTTOM - 1, "--xp-road-sheet", 6, []);
      line(BOTTOM - 3.6, "--xp-road-sheet-light", 1.6, []);
    } else stones(ASPHALT + 0.5, BOTTOM - 0.5, 2.8);
  }

  function holePath(v) {
    const w = half(v), y = roof(v), pts = HOLE_EDGE.map(([x, h]) => [MID + x * w, FLOOR - (FLOOR - y) * h]);
    const path = new Path2D();
    path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) path.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    path.lineTo(...pts.at(-1));
    path.quadraticCurveTo(MID + w * 0.5, FLOOR + 7, MID, FLOOR + 5);
    path.quadraticCurveTo(MID - w * 0.5, FLOOR + 7, ...pts[0]);
    path.closePath();
    return path;
  }
  function hole(ctx, v) {
    if (v <= 0) return;
    const w = half(v), path = holePath(v);
    ctx.fillStyle = env.gradient("hole", 0, BOTTOM, 0, FLOOR, [[0, "--xp-road-void"], [0.6, "--xp-road-void"], [1, "--xp-road-void-glow"]]);
    ctx.fill(path);
    ctx.strokeStyle = env.color("--xp-road-crack");
    ctx.lineWidth = 2.5;
    ctx.stroke(path);
    // Groundwater on the floor of the hole.
    const s = w * 0.86;
    ctx.fillStyle = env.color("--xp-road-water");
    ctx.beginPath(); ctx.ellipse(MID, FLOOR + 0.5, s, Math.min(5.5, w * 0.12), 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = env.color("--xp-road-shine");
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(MID - s * 0.55, FLOOR - 1); ctx.lineTo(MID - s * 0.1, FLOOR - 1); ctx.moveTo(MID + s * 0.2, FLOOR + 1.5); ctx.lineTo(MID + s * 0.5, FLOOR + 1.5); ctx.stroke();
  }

  function car(ctx, x, y, turn, braking) { // A small car seen from the side, driving right. (x, y): the ground under its middle.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.drawImage(env.layer("car", [-28, -28, 56, 30], (c) => {
      c.fillStyle = env.color("--xp-road-car");
      c.beginPath();
      c.moveTo(-25, -6); c.lineTo(-25, -13); c.quadraticCurveTo(-24, -16, -18, -16.5); c.lineTo(-12, -24); c.quadraticCurveTo(-11, -25.5, -8, -25.5); c.lineTo(4, -25.5);
      c.quadraticCurveTo(7, -25.5, 9, -23); c.lineTo(14, -16.5); c.quadraticCurveTo(25, -15, 25, -10); c.lineTo(25, -6); c.closePath(); c.fill();
      c.fillStyle = env.color("--xp-road-glass");
      c.fill(shape([[-13.5, -16.5], [-8.8, -22.8], [-3, -22.8], [-3, -16.5]]));
      c.fill(shape([[-0.5, -16.5], [-0.5, -22.8], [4.6, -22.8], [9.6, -16.5]]));
      for (const wx of [-14, 14]) {
        c.fillStyle = env.color("--xp-road-tyre");
        c.beginPath(); c.arc(wx, -5.5, 5.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = env.color("--xp-road-rail");
        c.beginPath(); c.arc(wx, -5.5, 2.2, 0, Math.PI * 2); c.fill();
      }
    }), -28, -28, 56, 30);
    if (braking > 0) {
      ctx.globalAlpha = braking;
      ctx.fillStyle = env.color("--xp-road-brake");
      ctx.beginPath(); ctx.ellipse(-25, -12, 2.6, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function plain(ctx, v) {
    const whole = env.layer("plain", [0, 0, W, PANEL], (c) => still(c, false)); // Copied pixel for pixel: not resampled.
    ctx.drawImage(whole, 0, 0, whole.width / env.pixel, whole.height / env.pixel);
    hole(ctx, v);
    const p = clamp((v - FALL[0]) / (FALL[1] - FALL[0]), 0, 1);
    const crack = ramp(v, 17, 24);
    if (crack > 0 && p < 1) { // The base breaks from below; the surface still looks whole.
      ctx.strokeStyle = env.color("--xp-road-crack");
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = crack;
      ctx.beginPath();
      for (const [x, lean] of [[MID - GONE, 4], [MID - 14, -3], [MID + 18, 4], [MID + GONE, -4]]) {
        const tip = ASPHALT + 1;
        ctx.moveTo(x, Math.max(BOTTOM + 3, Math.min(BOTTOM + 14, roof(v) + 1))); ctx.lineTo(x - lean, BOTTOM); ctx.lineTo(x + lean, (BOTTOM + tip) / 2 + 2); ctx.lineTo(x - lean * 0.3, (BOTTOM + tip) / 2 - 3); ctx.lineTo(x + lean * 0.5, tip);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (p > 0) {
      const later = MORE_FALLS.map(([a, b]) => clamp((v - a) / (b - a), 0, 1));
      const x0 = MID - GONE - (later[0] > 0 ? EDGE_PIECE : 0), x1 = MID + GONE + (later[1] > 0 ? EDGE_PIECE : 0);
      // The shaft: daylight on the far wall, then the dark.
      ctx.fillStyle = env.color("--xp-road-hill");
      ctx.fillRect(x0, ROAD_BACK - 0.5, x1 - x0, 8);
      ctx.fillStyle = env.gradient("shaft", 0, ROAD_BACK, 0, BOTTOM + 26, [[0, "--xp-road-land-deep"], [1, "--xp-road-void"]]);
      ctx.fill(shape([[x0, ROAD_BACK + 7], [x1, ROAD_BACK + 7], [x1 - 3, ASPHALT + 8], [x1 + 1, BOTTOM + 27], [x0 - 1, BOTTOM + 27], [x0 + 3, ASPHALT + 9]]));
      // Loose ground heaps up on the floor under the pieces.
      const heap = ramp(p, 0.4, 1);
      ctx.fillStyle = env.color("--xp-road-land");
      ctx.beginPath(); ctx.moveTo(MID - 72, FLOOR + 3); ctx.quadraticCurveTo(MID - 34, FLOOR - 24 * heap, MID, FLOOR - 13 * heap); ctx.quadraticCurveTo(MID + 34, FLOOR - 26 * heap, MID + 70, FLOOR + 3); ctx.closePath(); ctx.fill();
      const piece = (from, to, q, rest, turn, slide) => {
        const cx = (from + to) / 2, cy = (ROAD_BACK + BOTTOM) / 2, e = q ** 1.6;
        ctx.save();
        ctx.translate(cx + slide * e, cy + (rest - cy) * e);
        ctx.rotate(turn * e);
        ctx.drawImage(env.layer(`piece${from}`, [from, ROAD_BACK, to - from, BOTTOM - ROAD_BACK + 1], (c) => road(c, false, from, to)), -(to - from) / 2, ROAD_BACK - cy, to - from, BOTTOM - ROAD_BACK + 1);
        ctx.restore();
      };
      if (later[0] > 0) piece(MID - GONE - EDGE_PIECE, MID - GONE, later[0], FLOOR - 21, -0.95, -6);
      if (later[1] > 0) piece(MID + GONE, MID + GONE + EDGE_PIECE, later[1], FLOOR - 21, 0.95, 8);
      piece(MID - GONE, MID - 14, p, FLOOR - 26, 0.42, 2);
      piece(MID + 18, MID + GONE, clamp(p * 1.15 - 0.15, 0, 1), FLOOR - 26, -0.5, -1);
      piece(MID - 14, MID + 18, clamp(p * 1.25 - 0.25, 0, 1), FLOOR - 30, 0.1, 0);
    }
    // The car drives up and stops before the hole, and backs away from the breaking edge.
    const x = 40 + 52 * ramp(v, 0, 32) - 22 * ramp(v, 46, 56);
    car(ctx, x, ROAD_FRONT - 5, 0, ramp(v, 26, 32));
  }

  function carried(ctx, v) {
    const sinks = open(v), w = half(v), whole = env.layer("sheets", [0, 0, W, PANEL], (c) => still(c, true));
    ctx.drawImage(whole, 0, 0, whole.width / env.pixel, whole.height / env.pixel);
    hole(ctx, v);
    const x = 40 + 52 * ramp(v, 0, 32) + 268 * clamp((v - 32) / 68, 0, 1);
    const sag = SAG * sinks, dip = (at) => { const u = (at - MID) / w; return Math.abs(u) < 1 ? sag * (1 - u * u) ** 1.5 : 0; };
    if (sinks > 0) {
      // The road over the hole: upright strips of the fixed bitmap, each moved down and slanted along the dip.
      ctx.fillStyle = env.color("--xp-road-hill");
      ctx.fillRect(MID - w, ROAD_BACK - 0.5, 2 * w, sag + 1.5);
      const k = env.pixel, tall = BOTTOM + 3 - ROAD_BACK;
      for (let i = 0; i < STRIPS; i++) {
        const a = MID - w + (2 * w * i) / STRIPS, wide = (2 * w) / STRIPS, y = dip(a), lean = (dip(a + wide) - y) / wide;
        ctx.save();
        ctx.transform(1, lean, 0, 1, a, y);
        ctx.drawImage(whole, a * k, ROAD_BACK * k, (wide + 0.6) * k, tall * k, 0, ROAD_BACK, wide + 0.6, tall);
        ctx.restore();
      }
    }
    car(ctx, x, ROAD_FRONT - 5 + dip(x), Math.atan((dip(x + 14) - dip(x - 14)) / 28), 0);
  }

  function draw(ctx, value) {
    const v = clamp(value, 0, 100);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, PANEL); ctx.clip();
    plain(ctx, v);
    ctx.restore();
    ctx.save();
    ctx.translate(0, BEYOND);
    carried(ctx, v);
    ctx.restore();
    ctx.fillStyle = env.color("--paper");
    ctx.fillRect(0, PANEL, W, GAP);
    const title = { align: "right", size: 15, weight: 800, halo: null };
    env.label(ctx, L.plain, W - 12, 22, title);
    env.label(ctx, L.protected, W - 12, BEYOND + 22, title);
    env.label(ctx, L.sheets, 10, BEYOND + BOTTOM + 19, { ...title, align: "left", size: 14 });
    const named = ramp(v, 10, 14), look = { size: 14, weight: 700, halo: null, color: "--xp-road-on-dark" };
    if (named > 0) {
      ctx.globalAlpha = named;
      env.label(ctx, L.hole, MID, BEYOND + (roof(v) + FLOOR) / 2 + 6 + 9 * open(v), look);
      ctx.globalAlpha = named * (1 - ramp(v, 26, 29));
      if (ctx.globalAlpha > 0.01) env.label(ctx, L.hole, MID, (roof(v) + FLOOR) / 2 + 6, look);
      ctx.globalAlpha = 1;
    }
    return t[stateOf(v)];
  }

  // The handle sits on the shoulder of the hole, which moves up and out; a drag takes the nearest point of that way.
  // It starts beside the middle and first moves only up: the first-view hint must not carry it away from under a finger.
  const way = Array.from({ length: 101 }, (_, v) => [MID + Math.max(half(v), 24) * 0.86, BEYOND + FLOOR - (FLOOR - roof(v)) * 0.6 * (v < 28 ? 1 : 1 - 0.35 * (v - 28) / 72)]);
  const handle = (value) => { // Clamped: the first frame of an ease can ask for a value just outside the range.
    const v = clamp(value, 0, 100), i = Math.min(99, Math.floor(v)), f = v - i;
    return [0, 1].map((k) => way[i][k] + (way[i + 1][k] - way[i][k]) * f); };
  return {
    draw,
    handle,
    drag(point, start) {
      const [hx, hy] = handle(start.value), x = point.x - start.point.x + hx, y = point.y - start.point.y + hy;
      let best = 0, least = Infinity;
      way.forEach(([wx, wy], v) => { const d = (wx - x) ** 2 + (wy - y) ** 2; if (d < least) { least = d; best = v; } });
      return best;
    },
  };
}
return { view: [0, 0, W, H], valueParts, create };
})();
