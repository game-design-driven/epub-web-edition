// The Dead Sea transform (figure fig-a18-05). A map of two rigid blocks, north up, straightened along the fault: the
// west block (Sinai–Israel) stays still, the east block (Arabia–Jordan) slides north. Places lie at their distance
// from Eilat along the fault. One copper field lies across the fault and is torn in two; the measure between its
// halves is the slip. The fault steps left (west) three times; at each step the blocks part and a trough opens.
// The trough fills with sediment, and today's lake covers only a part of it. The control value is the slip in km.
explorableKit.kinds.transform = (() => {
const { number, iso, ramp, shape } = explorableKit;

const W = 360, H = 470, SLIP = 105;
const NORTH_KM = 428, S = 0.88; // Km at the top edge, and drawing units per km.
const Y = (km) => (NORTH_KM - km) * S;
const STEP = 7; // Length of each oblique step, km.
// Fault segments from south to north: x, and the km where the next step starts.
const SEGMENTS = [[262, -105], [214, 150], [160, 320], [122, Infinity]];
// Today's water in each trough, km north of Eilat along the fault (spec.sources): the gulf runs on south of the frame.
const WATER = [[-105, 0], [163, 253], [357, 377]];
const TIMNA_KM = 25;
const MEASURE_X = 292;

function trace(north, south) {
  const pts = [[SEGMENTS[0][0], south]];
  SEGMENTS.slice(0, -1).forEach(([x, stepKm], i) => pts.push([x, Y(stepKm)], [SEGMENTS[i + 1][0], Y(stepKm + STEP)]));
  pts.push([SEGMENTS.at(-1)[0], north]);
  return pts.reverse();
}
const valueParts = (km, spec) => ({ num: number(km), unit: spec.control.unit, note: "" });

function create(spec) {
  const L = spec.labels, t = spec.texts;
  const extra = SLIP * S + 30; // The east block reaches below the frame, so moving it north leaves no hole.
  const fault = trace(-30, H + extra);
  const west = shape([[-10, -30], ...fault, [-10, H + extra]]);
  const east = shape([[W + 10, -30], ...fault, [W + 10, H + extra]]);
  const faultLine = shape(fault, false);
  const copper = new Path2D();
  copper.ellipse(224, Y(TIMNA_KM), 34, 17, 0, 0, Math.PI * 2);
  // Straight lines over both blocks: whole before the slip, broken at the fault after it.
  const rows = [];
  for (let km = -226; km < NORTH_KM + 40; km += 70) rows.push(Y(km));
  const bigArrow = shape([[0, -46], [-20, -18], [-9, -18], [-9, 40], [9, 40], [9, -18], [20, -18]]);
  const basins = SEGMENTS.slice(0, -1).map(([x, km], i) => ({ x0: SEGMENTS[i + 1][0], x1: x, km, water: WATER[i], name: L.basins[i] }));

  function block(c, env, path, light, deep) {
    c.save();
    c.clip(path);
    c.fillStyle = env.gradient(light, 0, 0, W, H, [[0, light], [1, deep]]);
    c.fillRect(-10, -30, W + 20, H + extra + 30);
    c.strokeStyle = env.color("--xp-plate-line");
    c.lineWidth = 3;
    c.setLineDash([10, 7]);
    for (const y of rows) c.stroke(shape([[-10, y], [W + 10, y]], false));
    c.setLineDash([]);
    c.fillStyle = env.color("--xp-copper");
    c.fill(copper);
    c.strokeStyle = env.color("--xp-copper-edge");
    c.lineWidth = 2;
    c.stroke(copper);
    c.restore();
  }

  function draw(ctx, km, env) {
    const dy = -km * S;
    const eastBox = [100, -30, W - 100, H + extra + 30];
    // The troughs, under both blocks: sediment, then the water of today, which fills in as the trough opens.
    ctx.fillStyle = env.color("--xp-silt");
    ctx.fillRect(0, 0, W, H);
    const open = km / SLIP;
    for (const { x0, x1, km: from, water: [w0, w1] } of basins) {
      const south = from + (w0 - from) * open, north = from + (w1 - from) * open;
      if (north - south < 1) continue;
      const top = Y(north), height = (north - south) * S;
      ctx.fillStyle = env.gradient(`water${x0}`, x0, 0, x1, 0, [[0, "--xp-basin"], [0.6, "--xp-basin-light"], [1, "--xp-basin"]]);
      ctx.beginPath();
      if (w0 === from) ctx.rect(x0, top, x1 - x0, height + 20); // The gulf: open to the south.
      else ctx.roundRect(x0 + 5, top, x1 - x0 - 10, height, Math.min(15, height / 2));
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = "rgb(255 255 255 / 0.28)";
      ctx.lineWidth = 1.4;
      ctx.lineCap = "round";
      for (let y = top + 12, k = 0; y < top + height; y += 17, k++) {
        const x = x0 + 13 + ((k * 13) % 14) + Math.sin(env.time * 0.7 + k) * 2.5;
        ctx.stroke(shape([[x, y], [x + 9, y]], false));
      }
      ctx.restore();
    }
    // The west block, then the east block with its shadow on the troughs.
    ctx.drawImage(env.layer("west", [0, 0, W, H], (c) => {
      c.save();
      c.shadowColor = env.color("--xp-shadow"); c.shadowBlur = 14 * env.pixel; c.shadowOffsetX = 5 * env.pixel;
      c.fillStyle = env.color("--xp-plate-a-deep");
      c.fill(west);
      c.restore();
      block(c, env, west, "--xp-plate-a", "--xp-plate-a-deep");
    }), 0, 0, W, H);
    ctx.drawImage(env.layer("east", eastBox, (c) => {
      c.save();
      c.shadowColor = env.color("--xp-shadow"); c.shadowBlur = 14 * env.pixel; c.shadowOffsetX = -4 * env.pixel;
      c.fillStyle = env.color("--xp-plate-b-deep");
      c.fill(east);
      c.restore();
      block(c, env, east, "--xp-plate-b", "--xp-plate-b-deep");
      c.strokeStyle = env.color("--xp-plate-line");
      c.lineWidth = 1;
      c.stroke(faultLine);
      c.save();
      c.translate(318, Y(255));
      c.globalAlpha = 0.9;
      c.fillStyle = env.color("--xp-plate-ink");
      c.fill(bigArrow);
      c.restore();
    }), eastBox[0], eastBox[1] + dy, eastBox[2], eastBox[3]);

    const plain = { halo: null, color: "--xp-plate-ink" };
    env.label(ctx, L.west_plate, 14, Y(298) + 5, { ...plain, align: "left", size: 15, weight: 700 });
    env.label(ctx, `↑ ${L.north}`, 14, 50, { ...plain, align: "left", size: 13, weight: 600 });
    env.label(ctx, L.east_plate, 338, Y(159) + 5 + dy, { ...plain, align: "right", size: 15, weight: 700 });

    // The measure: from the west half of the copper field to the east half.
    const yT = Y(TIMNA_KM), yF = yT + dy;
    env.label(ctx, L.timna, 182, yT + 5, { ...plain, align: "right", size: 15, weight: 800 });
    env.label(ctx, L.feinan, MEASURE_X + 20, yF + 5, { ...plain, align: "left", size: 15, weight: 800 });
    ctx.strokeStyle = env.color("--xp-plate-ink");
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    if (km > 1) {
      ctx.stroke(shape([[MEASURE_X, yT], [MEASURE_X, yF]], false));
      ctx.stroke(shape([[MEASURE_X - 8, yT], [MEASURE_X + 8, yT]], false));
      ctx.setLineDash([2, 6]);
      ctx.stroke(shape([[222, yT], [MEASURE_X - 12, yT]], false));
      ctx.setLineDash([]);
    }
    ctx.lineCap = "butt";
    const big = ramp(km, 52, 66); // Once the measure has room for its number.
    if (big > 0) {
      ctx.globalAlpha = big;
      const mid = (yT + yF) / 2 + 10;
      env.label(ctx, number(Math.round(km)), MEASURE_X + 34, mid, { ...plain, size: 24, weight: 800 });
      env.label(ctx, spec.control.unit, MEASURE_X + 34, mid + 16, { ...plain, size: 13, weight: 700 });
      ctx.globalAlpha = 1;
    }
    // Each trough gets its name on the west block, once it is open.
    for (const { x0, km: from, water: [w0, w1], name } of basins) {
      const mid = (Math.max(w0, -60) + w1) / 2;
      const alpha = ramp(km, 26, 40);
      if (!alpha) continue;
      ctx.globalAlpha = alpha;
      env.label(ctx, name, x0 - 9, Y(from + (mid - from) * open) + 5, { ...plain, align: "right", size: 15, weight: 700 });
      ctx.globalAlpha = 1;
    }

    const step = km < 1 ? "whole" : km < 35 ? "torn" : km < 75 ? "open" : km < SLIP - 0.5 ? "filled" : "today";
    return t[step].replace("{km}", iso(number(Math.round(km))));
  }

  return {
    draw,
    handle: (km) => [MEASURE_X, Y(TIMNA_KM) - km * S],
    drag: (point, start) => start.value + (start.point.y - point.y) / S,
  };
}
return { view: [0, 0, W, H], animated: true, valueParts, create };
})();
