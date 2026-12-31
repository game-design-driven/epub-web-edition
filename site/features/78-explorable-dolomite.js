// The cracked dolomite layer (figure fig-a34-16). A stiff dolomite layer between two salt layers that shear in
// opposite directions, upright as in the printed figure: the salt on the left moves up, the salt on the right down.
// The dolomite cracks into five blocks; the plastic salt turns the blocks clockwise and flows into the gaps.
// Not a mechanical model: the number of blocks, the turn and the stretch are schematic. The control value is the
// amount of shear in percent of the state in the printed figure.
explorableKit.kinds.dolomite = (() => {
const { number, ramp, shape } = explorableKit;

const W = 360, H = 440;
const AXIS = 180, HALF = 34, MIDY = 220;
const N = 5, BLOCK = 62; // Five blocks, as in the print.
const CRACK = [22, 36], TURN = [34, 100]; // Cracks show over CRACK; blocks turn and move apart over TURN.
const TILT = 0.24, SPIN = 0.5, STRETCH = 0.34; // At full shear: column tilt and block turn (radians), stretch.
const SHIFT = 1.9; // Salt movement far from the layer, drawing units per percent.
const BAND = 30; // Height of one salt band; every second one is darker.
const ARROW_X = 50;

// Fixed wobble, so the cracks and edges look broken and not ruled.
const wobble = (i, k) => Math.sin(i * 12.9898 + k * 78.233) * 3.4 + Math.sin(i * 4.1 + k * 1.7) * 1.6;
const valueParts = (v, spec) => ({ num: number(v), unit: spec.control.unit, note: "" });

function create(spec) {
  const L = spec.labels, t = spec.texts;
  const across = [-HALF, -HALF / 2, 0, HALF / 2, HALF];
  const cracks = [...Array(N + 1).keys()].map((j) => across.map((x, k) => [x, (j - N / 2) * BLOCK + x * 0.2 + wobble(j, k)]));
  const side = (x, from, to, seed) => [1, 2, 3].map((k) => [x + wobble(seed, k) * 0.5, from + ((to - from) * k) / 4]);
  const blocks = [...Array(N).keys()].map((i) => {
    const cy = (i + 0.5 - N / 2) * BLOCK, top = cracks[i], bottom = [...cracks[i + 1]].reverse();
    const outline = [...top, ...side(HALF, top.at(-1)[1], bottom[0][1], i + 20), ...bottom, ...side(-HALF, bottom.at(-1)[1], top[0][1], i + 40)];
    return { cy, path: shape(outline.map(([x, y]) => [x, y - cy])) };
  });
  // Pits in the face of the rock: x, y and radius, the same in every block.
  const pits = Array.from({ length: 26 }, (_, k) => [((k * 37) % 61) - 30, ((k * 23) % 53) - 26, 0.8 + (k % 4) * 0.55]);
  const arrow = shape([[0, -62], [-26, -26], [-11, -26], [-11, 50], [11, 50], [11, -26], [26, -26]]);

  // The salt: light and dark bands. Far from the layer they ride with the salt; near it they bend, so they show the shear.
  function bands(ctx, env, u) {
    const shift = (x) => -u * Math.tanh((AXIS - x) / 60);
    const xs = [];
    for (let x = 0; x <= W; x += 12) xs.push([x, shift(x)]);
    const path = new Path2D(), reach = Math.ceil(u / BAND / 2) + 1;
    for (let k = -reach; k <= H / BAND / 2 + reach; k++) {
      const y = 2 * k * BAND;
      xs.forEach(([x, d], i) => (i ? path.lineTo(x, y + d) : path.moveTo(x, y + d)));
      for (let i = xs.length - 1; i >= 0; i--) path.lineTo(xs[i][0], y + BAND + xs[i][1]);
      path.closePath();
    }
    ctx.fillStyle = env.color("--xp-halite");
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = env.color("--xp-halite-band");
    ctx.fill(path);
  }

  function draw(ctx, v, env) {
    const u = v * SHIFT, turn = ramp(v, ...TURN), cracked = ramp(v, ...CRACK);
    bands(ctx, env, u);
    const tilt = TILT * turn, spin = SPIN * turn, stretch = 1 + STRETCH * turn;
    const strain = 0.05 * ramp(v, 4, 30) * (1 - turn); // The whole layer leans a little before it breaks.
    // Seen a little from the side: a dark lower edge gives each block thickness.
    const place = ({ cy }) => {
      const a = tilt + strain;
      return [AXIS - cy * stretch * Math.sin(a), MIDY + cy * stretch * Math.cos(a)];
    };
    for (const pass of ["edge", "face"]) {
      if (pass === "face" && turn === 0) { // One layer still: a fill under the blocks hides the seams between them.
        ctx.save();
        ctx.translate(AXIS, MIDY); ctx.rotate(strain);
        ctx.fillStyle = env.color("--xp-dolomite");
        ctx.fillRect(-HALF + 6, (-N / 2) * BLOCK + 14, 2 * HALF - 12, N * BLOCK - 28);
        ctx.restore();
      }
      blocks.forEach((block) => {
        const [x, y] = place(block);
        ctx.save();
        ctx.translate(x + (pass === "edge" ? 6 : 0), y + (pass === "edge" ? 7 : 0));
        ctx.rotate(spin + strain);
        ctx.lineJoin = "round";
        ctx.fillStyle = env.color(pass === "edge" ? "--xp-dolomite-deep" : "--xp-dolomite");
        ctx.fill(block.path);
        if (pass === "edge") {
          ctx.strokeStyle = env.color("--xp-dolomite-deep");
          ctx.lineWidth = 2.4;
          ctx.stroke(block.path);
        } else {
          ctx.save();
          ctx.clip(block.path);
          ctx.strokeStyle = env.color("--xp-dolomite-streak");
          ctx.lineWidth = 1.6;
          for (const bx of [-17, 9]) ctx.stroke(shape([[bx, -BLOCK], [bx, BLOCK]], false)); // Bedding.
          ctx.fillStyle = env.color("--xp-dolomite-pit");
          for (const [px, py, r] of pits) { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); }
          ctx.restore();
          ctx.strokeStyle = env.color("--xp-dolomite-deep");
          ctx.globalAlpha = cracked;
          ctx.lineWidth = 2.4;
          if (cracked > 0.02) ctx.stroke(block.path);
        }
        ctx.restore();
      });
    }
    // The two arrows ride with the salt: up on the left, down on the right.
    ctx.fillStyle = env.color("--accent");
    ctx.save(); ctx.translate(ARROW_X, MIDY + 95 - u); ctx.fill(arrow); ctx.restore();
    ctx.save(); ctx.translate(W - ARROW_X, MIDY - 95 + u); ctx.rotate(Math.PI); ctx.fill(arrow); ctx.restore();

    const quiet = { halo: null, size: 15, weight: 700, color: "--xp-halite-ink" };
    env.label(ctx, L.salt, 92, H - 14, quiet);
    env.label(ctx, L.salt, W - 92, 26, quiet);
    const [bx, by] = place(blocks[N - 1]);
    env.label(ctx, L.dolomite, bx + HALF + 18, by + 14, { ...quiet, align: "left", weight: 800 });

    return t[v < 3 ? "start" : v < CRACK[0] ? "shear" : v < 48 ? "cracked" : v < 95 ? "turning" : "print"];
  }
  return {
    draw,
    handle: (v) => [ARROW_X, MIDY + 95 - v * SHIFT],
    drag: (point, start) => start.value + (start.point.y - point.y) / SHIFT,
  };
}
return { view: [0, 0, W, H], valueParts, create };
})();
