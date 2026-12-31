// The Dead Sea transform (figure fig-a18-05) as a solid model of the three plates, seen from the south-west, with three
// steps in the fault between Sinai–Israel and Arabia–Jordan. Africa parts from Sinai at the Gulf of Suez. The east block slides north. The blocks never part, except at the steps, where holes
// open: the Gulf of Eilat, the Dead Sea and the Kinneret. A copper field across the fault is torn into Timna and Feinan.
// Ground coordinates: e (east), n (km north of Eilat along the fault), z (up). The control value is the slip in km.
explorableKit.kinds.transform = (() => {
const { number, ramp, shape } = explorableKit;

const W = 520, H = 478, SLIP = 105;
const SOUTH = -140, NORTH = 440;
const WEST = -290, EAST = 90, THICK = 62, DEEP = 42;
const K = 0.77; // Drawing units per km.
// The steps, south to north: where the hole starts, and today's water in it (km north of Eilat; the gulf goes on south).
const STEPS = [{ n: -105, water: [-105, 0], key: "gulf" }, { n: 150, water: [163, 253], key: "sea" }, { n: 320, water: [357, 377], key: "kinneret" }];
const STEP_W = 40; // Each step takes the fault this far west (schematic).
const faultE = (i) => -STEP_W * i; // The fault south of step i.
const COPPER_N = 25; // Timna.
// The line between Africa and Sinai, and how far Africa moves away from it (schematic). The Mediterranean shore (schematic).
const SUEZ = [[-110, SOUTH], [WEST, 116]], PART = [-23, -16];
const MED = [[WEST, 150], [-240, 165], [-180, 215], [-150, 285], [-160, 340], [-173, 358], [-158, 372], [-160, NORTH], [WEST, NORTH]];
// Oblique view: east goes right, north goes up and to the right, height goes up.
const P = (e, n, z = 0) => [262 + K * (e + 0.3 * (n - SOUTH)), 408 - K * (0.72 * (n - SOUTH) + z)];
const face = (...points) => shape(points.map((p) => P(...p)));
const valueParts = (km, spec) => ({ num: number(km), unit: spec.control.unit, note: "" });

function create(spec) {
  const L = spec.labels, t = spec.texts;
  const fault = [[0, SOUTH], ...STEPS.flatMap(({ n }, i) => [[faultE(i), n], [faultE(i + 1), n]]), [faultE(STEPS.length), NORTH]];
  const westTop = [SUEZ[0], ...fault, [WEST, NORTH], SUEZ[1]], africaTop = [[WEST, SOUTH], ...SUEZ], eastTop = [[EAST, SOUTH], ...fault, [EAST, NORTH]];
  const BEDS = [0, 14, 29, 43, THICK];
  // Folds of the surface: soft ridges, the same on both sides of the fault, so the slip shows in them.
  const ridge = (n0, e0, e1) => { const pts = []; for (let e = e0; e <= e1; e += 6) pts.push(P(e, n0 + 7 * Math.sin(e * 0.045 + n0) + 3 * Math.sin(e * 0.13))); return pts; };
  const RIDGES = Array.from({ length: 24 }, (_, i) => SOUTH - 10 + i * 27).filter((n) => Math.abs(n - COPPER_N) > 20);
  const oval = (rx, rn) => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return P(faultE(1) + Math.cos(a) * rx, COPPER_N + Math.sin(a) * rn); });

  function top(c, env, outline, light, deep, more) {
    const path = shape(outline.map(([e, n]) => P(e, n)));
    c.save();
    c.clip(path);
    c.fillStyle = env.gradient(light, 60, 120, 380, 380, [[0, deep], [1, light]]);
    c.fillRect(-200, -200, 1000, 1000);
    c.lineCap = "round";
    for (const n of RIDGES) {
      const pts = ridge(n, WEST - 10, EAST + 10);
      c.strokeStyle = env.color("--xp-plate-line"); c.lineWidth = 5; c.stroke(shape(pts, false));
      c.strokeStyle = env.color("--xp-plate-glow"); c.lineWidth = 1.6; c.stroke(shape(pts.map(([x, y]) => [x - 1, y - 3.4]), false));
    }
    c.fillStyle = env.color("--xp-copper"); c.fill(shape(oval(34, 19)));
    c.strokeStyle = env.color("--xp-copper-edge"); c.lineWidth = 2.2; c.stroke(shape(oval(34, 19)));
    more?.(c);
    c.restore();
    c.strokeStyle = env.color("--xp-plate-edge"); c.lineWidth = 1.6; c.lineJoin = "round"; c.stroke(path);
  }
  // A wall of the block: its beds from the surface down. a and b are its two upper corners.
  function wall(c, env, [ea, na], [eb, nb], depth, shade) {
    for (let i = 0; i < BEDS.length - 1; i++) {
      if (BEDS[i] >= depth) break;
      const z0 = -BEDS[i], z1 = -Math.min(BEDS[i + 1], depth);
      c.fillStyle = env.color(`--xp-wall-${i % 4}`);
      c.fill(face([ea, na, z0], [eb, nb, z0], [eb, nb, z1], [ea, na, z1]));
    }
    c.fillStyle = `rgb(20 10 0 / ${shade})`;
    c.fill(face([ea, na, 0], [eb, nb, 0], [eb, nb, -depth], [ea, na, -depth]));
  }

  // The east block, drawn once at slip 0, with room for its move: a frame copies it at its place.
  const [mx, my] = [0.3 * K, -0.72 * K];
  const eastBox = [-10, -20, W + 60, H + 60];
  function draw(ctx, km, env) {
    const view = [0, 0, W, H], at = [km * mx, km * my], open = km / SLIP;
    ctx.drawImage(env.layer("back", view, (c) => {
      c.fillStyle = env.gradient("table", 0, 0, 0, H, [[0, "--xp-table"], [1, "--xp-table-deep"]]);
      c.fillRect(0, 0, W, H);
    }), ...view);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    // Shadow of both blocks on the table.
    ctx.fillStyle = env.color("--xp-shadow");
    ctx.fill(face([WEST - 8, SOUTH - 9, -THICK], [8, SOUTH - 9, -THICK], [8, NORTH, -THICK], [WEST - 8, NORTH, -THICK]));
    ctx.fill(face([8, SOUTH - 7 + km, -THICK], [EAST + 12, SOUTH - 7 + km, -THICK], [EAST + 12, NORTH + km, -THICK], [8, NORTH + km, -THICK]));

    ctx.drawImage(env.layer("east", eastBox, (c) => {
      // Its west side and its faces at the steps, from north to south: they show in the holes and past the west block.
      for (let i = STEPS.length; i >= 0; i--) {
        const south = i ? STEPS[i - 1].n : SOUTH, north = i < STEPS.length ? STEPS[i].n : NORTH + 1;
        wall(c, env, [faultE(i), north], [faultE(i), south], THICK, 0.34);
        if (i) wall(c, env, [faultE(i), south], [faultE(i - 1), south], THICK, 0.16);
      }
      wall(c, env, [0, SOUTH], [EAST, SOUTH], THICK, 0.06);
      top(c, env, eastTop, "--xp-plate-b", "--xp-plate-b-deep");
    }), eastBox[0] + at[0], eastBox[1] + at[1], eastBox[2], eastBox[3]);

    // The holes at the steps: walls, then the ground that fills them, and the water of today on it.
    if (km > 0.5) for (const [i, { n: n0, water }] of STEPS.entries()) {
      const n1 = n0 + km, e0 = faultE(i + 1), e1 = faultE(i), hole = face([e0, n0], [e1, n0], [e1, n1], [e0, n1]);
      ctx.save();
      ctx.clip(hole);
      ctx.fillStyle = env.color("--xp-silt");
      ctx.fillRect(0, 0, W, H);
      wall(ctx, env, [e1, n1], [e1, n0], DEEP, 0.42);
      wall(ctx, env, [e0, n1], [e1, n1], DEEP, 0.18);
      const full = ramp(km, 38, 88), level = -DEEP + (DEEP - 9) * full;
      const sheet = (from, to) => face([e0 - 40, from, level], [e1, from, level], [e1, to, level], [e0 - 40, to, level]);
      if (full > 0) {
        ctx.fillStyle = env.color("--xp-fill");
        ctx.fill(sheet(n0 - 80, n1));
        const south = water[0] === n0 ? n0 - 80 : n0 + (water[0] - n0) * open, north = water[1] >= n0 + SLIP ? n1 : n0 + (water[1] - n0) * open;
        ctx.globalAlpha = full;
        ctx.fillStyle = env.color("--xp-basin-light");
        ctx.fill(sheet(south, north));
        ctx.strokeStyle = "rgb(255 255 255 / 0.5)"; ctx.lineWidth = 1.5; ctx.lineCap = "round";
        for (let k = 0; k < 8; k++) {
          const n = south + 86 * (water[0] === n0 ? 1 : 0) + k * 13, e = e0 + 8 + ((k * 11) % 16) + Math.sin(env.time * 0.7 + k) * 2;
          if (n < north - 5) ctx.stroke(shape([P(e, n, level), P(e + 9, n, level)], false));
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      ctx.strokeStyle = env.color("--xp-plate-edge"); ctx.lineWidth = 1.4; ctx.stroke(hole);
    }

    ctx.drawImage(env.layer("west", view, (c) => {
      wall(c, env, [WEST, NORTH], SUEZ[1], THICK, 0.3);
      wall(c, env, SUEZ[1], SUEZ[0], THICK, 0.24);
      wall(c, env, SUEZ[0], [0, SOUTH], THICK, 0.06);
      top(c, env, westTop, "--xp-plate-a", "--xp-plate-a-deep", () => {
        const sea = shape(MED.map(([e, n]) => P(e, n)));
        c.fillStyle = env.color("--xp-basin-light"); c.fill(sea);
        c.strokeStyle = env.color("--xp-plate-edge"); c.lineWidth = 1.2; c.stroke(sea);
      });
    }), ...view);

    // The Gulf of Suez, then Africa in front of it.
    const [ae, an] = PART.map((v) => v * ramp(km, 6, SLIP)), away = ([e, n], z) => [e + ae, n + an, z];
    if (km > 7) {
      ctx.fillStyle = env.color("--xp-basin");
      ctx.fill(face([...SUEZ[0], -10], away(SUEZ[0], -10), away(SUEZ[0], -THICK), [...SUEZ[0], -THICK]));
      ctx.fillStyle = env.color("--xp-basin-light");
      ctx.fill(face([...SUEZ[0], -10], [...SUEZ[1], -10], away(SUEZ[1], -10), away(SUEZ[0], -10)));
    }
    const [ax0, ay0] = P(0, SOUTH), [ax1, ay1] = P(ae, SOUTH + an);
    ctx.drawImage(env.layer("africa", [-40, 0, W, H], (c) => {
      wall(c, env, [WEST, SOUTH], SUEZ[0], THICK, 0.06);
      top(c, env, africaTop, "--xp-plate-c", "--xp-plate-c-deep");
    }), -40 + ax1 - ax0, ay1 - ay0, W, H);
    ctx.restore();

    // The slip, on the table: from where the south face of the east block stood to where it stands now.
    const ink = { color: "--xp-plate-ink", halo: null, weight: 800 };
    ctx.strokeStyle = ctx.fillStyle = env.color("--ink");
    if (km > 3) {
      ctx.lineWidth = 1.6; ctx.lineCap = "round";
      ctx.setLineDash([3, 6]);
      ctx.stroke(shape([P(4, SOUTH, -THICK), P(EAST, SOUTH, -THICK), P(EAST, SOUTH + km, -THICK)], false));
      ctx.setLineDash([]);
    }
    const told = ramp(km, 40, 54);
    if (told > 0) {
      const [ax, ay] = P(22, SOUTH + 4, -THICK), [bx, by] = P(22, SOUTH + km - 6, -THICK);
      ctx.globalAlpha = told;
      ctx.lineWidth = 3;
      ctx.stroke(shape([[ax, ay], [bx, by]], false));
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(my, mx) + Math.PI / 2);
      ctx.fill(shape([[0, -7], [-8, 7], [8, 7]])); ctx.restore();
      env.label(ctx, `${number(Math.round(km))} ${spec.control.unit}`, (ax + bx) / 2 + 14, (ay + by) / 2 + 8, { align: "left", size: 20, weight: 800, halo: null });
      ctx.globalAlpha = 1;
    }
    const [tx, ty] = P(faultE(1) - 34, COPPER_N), [fx, fy] = P(faultE(1) + 34, COPPER_N + km);
    env.label(ctx, L.timna, tx - 8, ty + 5, { ...ink, align: "right", size: 15 });
    env.label(ctx, L.feinan, fx + 8, fy + 5, { ...ink, align: "left", size: 15 });
    const [wx, wy] = P(-134, 88), [ex, ey] = P(28, 322 + km);
    env.label(ctx, L.west, wx, wy, { ...ink, size: 14 });
    env.label(ctx, L.east, ex, ey, { ...ink, size: 15 });
    const [px, py] = P(-226 + ae, -104 + an), [mx0, my0] = P(-226, 268);
    env.label(ctx, L.africa, px, py, { ...ink, size: 14 });
    env.label(ctx, L.med, mx0, my0, { color: "--xp-on-basin", halo: null, size: 13, weight: 700 });
    const suez = ramp(km, 48, 66);
    if (suez > 0) {
      const [sx, sy] = P(SUEZ[0][0] + (SUEZ[1][0] - SUEZ[0][0]) * 0.72, SUEZ[0][1] + (SUEZ[1][1] - SUEZ[0][1]) * 0.72);
      ctx.globalAlpha = suez;
      env.label(ctx, L.suez, sx + 13 * env.unit, sy - 3 * env.unit, { ...ink, size: 12, weight: 700, rotate: 1.06 });
      ctx.globalAlpha = 1;
    }
    // Each hole has its name on the west block, beside it, once it is open.
    const named = ramp(km, 48, 66);
    if (named > 0) {
      ctx.globalAlpha = named;
      for (const [i, { n, water, key }] of STEPS.entries()) {
        const [x, y] = P(faultE(i + 1), n + ((water[0] + water[1]) / 2 - n) * open);
        if (key === "kinneret") { // The shore of the Mediterranean is close there: its name stands east of it.
          const [kx, ky] = P(faultE(i), n + ((water[0] + water[1]) / 2 - n) * open);
          env.label(ctx, L[key], kx + 8, ky + 5, { ...ink, align: "left", size: 14 });
        } else env.label(ctx, L[key], x - 9, y + 5, { ...ink, align: "right", size: key === "sea" ? 16 : 14 });
      }
      ctx.globalAlpha = 1;
    }
    env.label(ctx, `↗ ${L.north}`, W - 14, H - 16, { align: "right", size: 13, weight: 600, color: "--soft", halo: null });

    return t[km < 2 ? "whole" : km < 28 ? "torn" : km < 58 ? "open" : km < SLIP - 3 ? "filled" : "today"];
  }

  return {
    draw,
    // The handle sits on the south edge of the east block and slides with it.
    handle: (km) => P(48, 130 + km),
    drag: (point, start) => start.value + ((point.x - start.point.x) * mx + (point.y - start.point.y) * my) / (mx * mx + my * my),
  };
}
return { view: [0, 0, W, H], animated: true, valueParts, create };
})();
