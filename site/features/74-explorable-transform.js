// The Dead Sea transform (figure fig-a18-05) as a solid model: two blocks of ground seen from the south-west, with one
// step in the fault between them. The east block slides north. The blocks never part, except at the step, where a hole
// opens: the Dead Sea basin. A copper field across the fault is torn into Timna and Feinan.
// Ground coordinates: e (east), n (km north along the fault), z (up). The control value is the slip in km.
explorableKit.kinds.transform = (() => {
const { number, ramp, shape } = explorableKit;

const W = 480, H = 456, SLIP = 105;
const SOUTH = 0, NORTH = 300, STEP_N = 148, STEP_E = -58; // The fault runs at e = 0, and at e = STEP_E north of the step.
const WEST = -138, EAST = 116, THICK = 62, DEEP = 42;
const K = 1.2; // Drawing units per km.
const COPPER_N = 48; // Timna, km north of the south face. The Dead Sea basin starts 100 km north of it, as in nature.
// Oblique view: east goes right, north goes up and to the right, height goes up.
const P = (e, n, z = 0) => [178 + K * (e + 0.3 * n), 372 - K * (0.72 * n + z)];
const face = (...points) => shape(points.map((p) => P(...p)));
const valueParts = (km, spec) => ({ num: number(km), unit: spec.control.unit, note: "" });

function create(spec) {
  const L = spec.labels, t = spec.texts;
  const fault = [[0, SOUTH], [0, STEP_N], [STEP_E, STEP_N], [STEP_E, NORTH]];
  const westTop = [[WEST, SOUTH], ...fault, [WEST, NORTH]], eastTop = [[EAST, SOUTH], ...fault, [EAST, NORTH]];
  const BEDS = [0, 14, 29, 43, THICK];
  // Folds of the surface: soft ridges, the same on both sides of the fault, so the slip shows in them.
  const ridge = (n0, e0, e1) => { const pts = []; for (let e = e0; e <= e1; e += 6) pts.push(P(e, n0 + 7 * Math.sin(e * 0.045 + n0) + 3 * Math.sin(e * 0.13))); return pts; };
  const RIDGES = [-90, -62, -34, 14, 78, 106, 132, 172, 196, 222, 250, 278, 306];
  const oval = (rx, rn) => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return P(Math.cos(a) * rx, COPPER_N + Math.sin(a) * rn); });

  function top(c, env, outline, light, deep) {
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
    c.fillStyle = env.color("--xp-copper"); c.fill(shape(oval(40, 21)));
    c.strokeStyle = env.color("--xp-copper-edge"); c.lineWidth = 2.2; c.stroke(shape(oval(40, 21)));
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
  const eastBox = [-10, -60, W + 120, H + 120];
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
    ctx.fill(face([WEST - 5, SOUTH - 7, -THICK], [8, SOUTH - 7, -THICK], [8, NORTH, -THICK], [WEST - 5, NORTH, -THICK]));
    ctx.fill(face([8, SOUTH - 7 + km, -THICK], [EAST + 12, SOUTH - 7 + km, -THICK], [EAST + 12, NORTH + km, -THICK], [8, NORTH + km, -THICK]));

    ctx.drawImage(env.layer("east", eastBox, (c) => {
      wall(c, env, [STEP_E, NORTH + 1], [STEP_E, STEP_N], THICK, 0.34); // Its west side: shows north of the west block and in the hole.
      wall(c, env, [0, STEP_N], [0, SOUTH], THICK, 0.34);
      wall(c, env, [STEP_E, STEP_N], [0, STEP_N], DEEP + 20, 0.16); // The face at the step: the north wall of the hole.
      wall(c, env, [0, SOUTH], [EAST, SOUTH], THICK, 0.06);
      top(c, env, eastTop, "--xp-plate-b", "--xp-plate-b-deep");
    }), eastBox[0] + at[0], eastBox[1] + at[1], eastBox[2], eastBox[3]);

    // The hole at the step: floor, walls, and the water that gathers in it.
    if (km > 0.5) {
      const n0 = STEP_N, n1 = STEP_N + km, hole = face([STEP_E, n0], [0, n0], [0, n1], [STEP_E, n1]);
      ctx.save();
      ctx.clip(hole);
      ctx.fillStyle = env.color("--xp-silt");
      ctx.fillRect(0, 0, W, H);
      wall(ctx, env, [0, n1], [0, n0], DEEP, 0.42);
      wall(ctx, env, [STEP_E, n1], [0, n1], DEEP, 0.18);
      const full = ramp(km, 38, 88), level = -DEEP + (DEEP - 11) * full;
      if (full > 0) {
        ctx.globalAlpha = 0.93;
        ctx.fillStyle = env.gradient("sea", 150, 60, 260, 260, [[0, "--xp-basin"], [1, "--xp-basin-light"]]);
        ctx.fill(face([STEP_E - 40, n0 - 80, level], [0, n0 - 80, level], [0, n1, level], [STEP_E - 40, n1, level]));
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgb(255 255 255 / 0.4)"; ctx.lineWidth = 1.6; ctx.lineCap = "round";
        for (let k = 0; k < 9; k++) {
          const n = n0 - 4 + k * 13, e = STEP_E + 10 + ((k * 17) % 32) + Math.sin(env.time * 0.7 + k) * 2.5;
          if (n < n1 - 4) ctx.stroke(shape([P(e, n, level), P(e + 11, n, level)], false));
        }
        ctx.strokeStyle = "rgb(255 255 255 / 0.75)"; ctx.lineWidth = 2;
        ctx.stroke(shape([P(STEP_E, n1, level), P(0, n1, level), P(0, n0 - 60, level)], false));
      }
      ctx.restore();
      ctx.strokeStyle = env.color("--xp-plate-edge"); ctx.lineWidth = 1.6; ctx.stroke(hole);
    }

    ctx.drawImage(env.layer("west", view, (c) => {
      wall(c, env, [WEST, NORTH], [WEST, SOUTH], THICK, 0.3);
      wall(c, env, [WEST, SOUTH], [0, SOUTH], THICK, 0.06);
      top(c, env, westTop, "--xp-plate-a", "--xp-plate-a-deep");
    }), ...view);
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
      const [ax, ay] = P(26, 4, -THICK), [bx, by] = P(26, km - 5, -THICK);
      ctx.globalAlpha = told;
      ctx.lineWidth = 3;
      ctx.stroke(shape([[ax, ay], [bx, by]], false));
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(my, mx) + Math.PI / 2);
      ctx.fill(shape([[0, -7], [-8, 7], [8, 7]])); ctx.restore();
      env.label(ctx, `${number(Math.round(km))} ${spec.control.unit}`, (ax + bx) / 2 + 14, (ay + by) / 2 + 8, { align: "left", size: 20, weight: 800, halo: null });
      ctx.globalAlpha = 1;
    }
    const [tx, ty] = P(-40, COPPER_N), [fx, fy] = P(40, COPPER_N + km);
    env.label(ctx, L.timna, tx - 8, ty + 5, { ...ink, align: "right", size: 15 });
    env.label(ctx, L.feinan, fx + 8, fy + 5, { ...ink, align: "left", size: 15 });
    const [wx, wy] = P(-74, 112), [ex, ey] = P(30, 262 + km);
    env.label(ctx, L.west, wx, wy, { ...ink, size: 14 });
    env.label(ctx, L.east, ex, ey, { ...ink, size: 15 });
    const named = ramp(km, 66, 84);
    if (named > 0) { ctx.globalAlpha = named; const [sx, sy] = P(STEP_E / 2, STEP_N + km / 2, -11); env.label(ctx, L.sea, sx, sy + 5, { color: "--xp-on-basin", halo: null, size: 14, weight: 800 }); ctx.globalAlpha = 1; }
    env.label(ctx, `↗ ${L.north}`, 14, 24, { align: "left", size: 13, weight: 600, color: "--soft", halo: null });

    return t[km < 2 ? "whole" : km < 28 ? "torn" : km < 58 ? "open" : km < SLIP - 3 ? "filled" : "today"];
  }

  return {
    draw,
    // The handle sits on the south edge of the east block and slides with it.
    handle: (km) => P(64, 150 + km),
    drag: (point, start) => start.value + ((point.x - start.point.x) * mx + (point.y - start.point.y) * my) / (mx * mx + my * my),
  };
}
return { view: [0, 0, W, H], animated: true, valueParts, create };
})();
