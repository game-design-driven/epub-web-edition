// Mount Sodom rises (figure fig-a34-17): a schematic west-east section. The control is time, from 300,000 years ago to
// today, in five even stretches: the milestones of Weinberger et al. 2006 (GSA Special Paper 401, pp. 48-49, Table 2),
// with Lake Lisan after Bartov et al. 2002 and the book (a34-p038 to a34-p053). Salt pushes up from a deep layer. While
// a lake covers it, the water dissolves what comes up, so its top stays flat and only the grains that do not dissolve
// pile up as cap rock. Since Lake Lisan fell the salt stands above the plain: the mountain.
explorableKit.kinds.diapir = (() => {
const { number, iso, ramp, interpolate, shape } = explorableKit;

const W = 480, H = 440;
const M = 1.5; // Drawing units per metre, for the ground, the lakes and the mountain (all heights to one scale).
const Y = (elev) => 62 + (-160 - elev) * M;
const PLAIN = -254; // The ground beside the mountain (schematic: no source gives its height).
const X = 240, NECK = 50, TOPW = 84; // The salt column: centre, half width at depth and at the ground.
const DEEP = 392; // The top of the deep salt layer (schematic).
const STAGES = [300000, 150000, 70000, 40000, 14000, 0];
const LAST = STAGES.length - 2;
const yearsAt = (pos) => { const i = Math.min(LAST, Math.floor(pos)); return STAGES[i] + (STAGES[i + 1] - STAGES[i]) * (pos - i); };
const along = (points, years) => interpolate(points.map(([y, m]) => [-y, m]), -years); // Points of [years ago, value].

const valueParts = (pos, spec) => {
  const years = yearsAt(pos);
  return { num: number(years >= 1000 ? Math.round(years / 1000) * 1000 : Math.round(years / 100) * 100), unit: spec.control.unit, note: "" };
};
// Half width of the column at a height: narrow at depth, wide near the ground, narrower again where it stands free.
const half = (y) => {
  const ground = Y(PLAIN);
  if (y < ground) return TOPW - Math.min(34, (ground - y) * 0.36);
  return NECK + (TOPW - NECK) * (1 - ramp(y, ground, DEEP - 20));
};

function create(spec) {
  const L = spec.labels, data = spec.timeline, ground = Y(PLAIN);
  const lisanEnd = data.lisan_level.at(-1)[0];
  const lakeAt = (years) => {
    if (years >= data.old_lake_years[1]) return data.old_lake_m - 60 * ramp(-years, -165000, -150000); // The old lake drains at the end of its stage.
    if (years <= data.lisan_level[0][0] && years >= lisanEnd) return along(data.lisan_level, years);
    return null;
  };
  // The salt body: from the deep layer up both flanks to a top at y. The free part has rough, eroded sides.
  function body(top) {
    const left = [], right = [];
    for (let y = DEEP - 14; y > top; y -= 7) {
      const rough = y < ground ? Math.sin(y * 0.9) * 2 + Math.sin(y * 0.37) * 2 : 0;
      left.push([X - half(y) - rough, y]);
      right.push([X + half(y) + rough * 0.8, y]);
    }
    left.push([X - half(top), top]);
    right.push([X + half(top), top]);
    const p = new Path2D();
    p.moveTo(-10, H + 10); p.lineTo(-10, DEEP + 6);
    p.quadraticCurveTo(X - NECK - 70, DEEP + 4, ...left[0]);
    for (const q of left) p.lineTo(...q);
    for (const q of right.reverse()) p.lineTo(...q);
    p.quadraticCurveTo(X + NECK + 70, DEEP + 4, W + 10, DEEP + 6);
    p.lineTo(W + 10, H + 10); p.closePath();
    return p;
  }
  // Beds of the ground: flat far away, dragged up along the salt.
  const lift = (x, depth) => 34 * Math.exp(-Math.max(0, Math.abs(x - X) - TOPW) / 42) * Math.min(1, depth / 60);
  const bed = (depth) => { const pts = []; for (let x = -10; x <= W + 10; x += 10) pts.push([x, ground + depth - lift(x, depth)]); return pts; };
  const BEDS = [0, 24, 44, 74, 96, 128, 150, 200];
  const grains = Array.from({ length: 60 }, (_, k) => [(((k * 37) % 89) / 89) * 2 - 1, (((k * 53) % 97) / 97) * 330]);
  const hills = (base, height, seed) => { const pts = [[-10, ground]]; for (let x = -10; x <= W + 10; x += 14) pts.push([x, base - height * (0.6 + 0.4 * Math.sin(x * 0.021 + seed) + 0.12 * Math.sin(x * 0.09 + seed))]); pts.push([W + 10, ground]); return shape(pts); };

  function draw(ctx, pos, env) {
    const flowing = !reduceMotion.matches, view = [0, 0, W, H];
    const years = yearsAt(pos), stage = Math.min(LAST, Math.floor(pos));
    const lake = lakeAt(years), top = Y(along(data.salt_top, years)), capH = along(data.cap_m, years) * M, capTop = top - capH;

    ctx.drawImage(env.layer("back", view, (c) => {
      c.fillStyle = env.gradient("sky", 0, 0, 0, ground, [[0, "--xp-dusk"], [1, "--xp-dawn"]]);
      c.fillRect(0, 0, W, H);
      c.fillStyle = env.color("--xp-far"); c.fill(hills(ground - 30, 62, 1));
      c.fillStyle = env.color("--xp-near"); c.fill(hills(ground - 4, 34, 4));
    }), ...view);

    // The ground beside the salt.
    ctx.drawImage(env.layer("ground", view, (c) => {
      BEDS.forEach((depth, i) => {
        c.fillStyle = env.color(`--xp-bed-${i % 4}`);
        c.fill(shape([...bed(depth), [W + 10, H + 10], [-10, H + 10]]));
      });
    }), ...view);

    // Where the salt top lies under the plain, the shaft over it is open to the lake.
    if (capTop > ground) {
      ctx.fillStyle = env.color("--xp-near");
      ctx.beginPath(); ctx.rect(X - TOPW, ground - 1, TOPW * 2, capTop - ground + 2); ctx.fill();
    }

    // The salt: one body from the deep layer to the top, with upright bands, and grains that ride up in it.
    const salt = body(top);
    ctx.fillStyle = env.gradient("salt", X - 90, 0, X + 90, 0, [[0, "--xp-salt-shade"], [0.45, "--xp-salt"], [1, "--xp-salt-shade"]]);
    ctx.fill(salt);
    ctx.save();
    ctx.clip(salt);
    ctx.strokeStyle = env.color("--xp-salt-band");
    ctx.lineWidth = 3;
    for (const k of [-0.68, -0.34, 0, 0.34, 0.68]) {
      ctx.beginPath();
      const turn = k < 0 ? -1 : 1;
      ctx.moveTo(X + turn * W, DEEP + 40 - Math.abs(k) * 34);
      ctx.quadraticCurveTo(X + k * NECK, DEEP + 40 - Math.abs(k) * 34, X + k * NECK, DEEP - 24);
      ctx.lineTo(X + k * TOPW, ground); ctx.lineTo(X + k * TOPW * 0.8, capTop - 10);
      ctx.stroke();
    }
    ctx.fillStyle = env.color("--xp-cap");
    const risen = pos * 70 + (flowing ? env.time * 3 : 0);
    for (const [fx, y0] of grains) {
      const y = H - ((y0 + risen) % 330);
      if (y > top + 3) { ctx.beginPath(); ctx.arc(X + fx * (half(y) - 6), y, 2.2, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
    ctx.strokeStyle = env.color("--xp-salt-edge");
    ctx.lineWidth = 1.2;
    ctx.stroke(salt);
    // Arrows of the push from below.
    ctx.fillStyle = env.color("--accent");
    for (const side of [-1, 1]) {
      const y = 338 - (flowing ? (env.time * 7) % 12 : 0);
      ctx.save(); ctx.translate(X + side * 25, y);
      ctx.fill(shape([[0, -18], [-11, -3], [-4.5, -3], [-4.5, 16], [4.5, 16], [4.5, -3], [11, -3]]));
      ctx.restore();
    }

    // Beds that cover the cap rock after the old lake, are pushed up, and wear away once the salt breaks through.
    const cover = years > 150000 ? 0 : years > 70000 ? ramp(-years, -150000, -128000) : 1 - ramp(-years, -68000, -44000);
    if (cover > 0.01) {
      const crest = capTop - 5 - 13 * cover;
      ctx.globalAlpha = Math.min(1, cover * 1.6);
      ctx.fillStyle = env.color("--xp-bed-0");
      const p = new Path2D();
      p.moveTo(X - 150, ground + 2); p.bezierCurveTo(X - 95, ground, X - 85, crest, X - 40, crest); p.lineTo(X + 40, crest);
      p.bezierCurveTo(X + 85, crest, X + 95, ground, X + 150, ground + 2);
      p.closePath();
      ctx.fill(p);
      ctx.globalAlpha = 1;
    }

    // The cap rock: the grains left on the flat top.
    if (capH > 1) {
      const w0 = half(top), w1 = half(capTop) - 3, pts = [[X - w0, top]];
      for (let i = 0; i <= 30; i++) { const f = i / 30, dome = Math.min(9, capH / 4) * (1 - Math.sin(f * Math.PI) ** 0.5); pts.push([X - w1 + 2 * w1 * f, capTop + dome + Math.sin(i * 0.9) * 1.3 + Math.sin(i * 2.1) * 0.8]); }
      pts.push([X + w0, top]);
      const cap = shape(pts);
      ctx.fillStyle = env.color("--xp-cap");
      ctx.fill(cap);
      ctx.strokeStyle = env.color("--xp-cap-deep");
      ctx.lineWidth = 1.4;
      ctx.stroke(cap);
    }

    // The lake over everything it covers, and the salt that dissolves into it.
    if (lake !== null && Y(lake) < Math.max(ground, capTop)) {
      const surface = Y(lake), floor = Math.max(ground, capTop);
      const water = shape([[0, surface], [W, surface], [W, ground], [X + TOPW, ground], [X + TOPW, floor], [X - TOPW, floor], [X - TOPW, ground], [0, ground]]);
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = env.gradient("lake", 0, 70, 0, ground + 60, [[0, "--xp-water"], [1, "--xp-water-deep"]]);
      ctx.fill(water);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = env.color("--xp-water-line");
      ctx.lineWidth = 2.5;
      ctx.stroke(shape([[0, surface], [W, surface]], false));
      ctx.fillStyle = env.color("--xp-salt");
      for (let k = 0; k < 16; k++) {
        const phase = ((flowing ? env.time * 0.28 : 0) + k * 0.413) % 1, rise = Math.min(60, capTop - surface - 8);
        if (rise < 6) break;
        ctx.globalAlpha = 0.9 * (1 - phase);
        ctx.beginPath(); ctx.arc(X - 54 + ((k * 47) % 108) + Math.sin(phase * 6 + k) * 4, capTop - 3 - phase * rise, 2.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (floor - surface > 34) env.label(ctx, stage === 0 ? L.old_lake : L.lisan, 76, (surface + ground) / 2 + 6, { halo: null, color: "--xp-water-ink", size: 16, weight: 800 });
    }

    // Since Lake Lisan fell: the height gained, and the caves that rain water dissolves.
    const free = years < lisanEnd ? lisanEnd - years : 0;
    const rise = free ? along(data.salt_top, years) - along(data.salt_top, lisanEnd) : 0;
    const cave = ramp(free, 6000, 13000);
    if (cave > 0.01) {
      ctx.fillStyle = env.color("--xp-void");
      // A chamber just over the plain, open on the east flank, and the shaft that the rain opened from above.
      const y = ground - 1, reach = 62 * cave;
      const p = new Path2D();
      p.moveTo(X + TOPW + 4, y); p.lineTo(X + TOPW + 4, y - 11);
      p.bezierCurveTo(X + TOPW - 22, y - 12, X + TOPW - 24, y - 25 * cave, X + TOPW - 44 * cave, y - 25 * cave);
      p.bezierCurveTo(X + TOPW - reach, y - 24 * cave, X + TOPW - reach - 10, y - 4, X + TOPW - reach, y); p.closePath();
      ctx.save(); ctx.clip(salt); ctx.fill(p); ctx.restore();
      ctx.globalAlpha = cave;
      env.label(ctx, L.cave, X + TOPW + 12, y - 10, { align: "left", size: 15, weight: 700 });
      ctx.globalAlpha = 1;
    }
    if (rise > 4) {
      const x = X - TOPW - 22, y0 = Y(along(data.salt_top, lisanEnd)) - capH;
      ctx.globalAlpha = ramp(rise, 4, 14);
      ctx.strokeStyle = env.color("--ink"); ctx.lineWidth = 2.2;
      ctx.stroke(shape([[x, y0], [x, capTop]], false));
      ctx.stroke(shape([[x - 7, capTop], [x + 7, capTop]], false));
      ctx.stroke(shape([[x - 7, y0], [x + 7, y0]], false));
      env.label(ctx, `+${number(Math.round(rise))} ${L.m}`, x - 12, Math.min((capTop + y0) / 2 + 6, ground - 8), { align: "right", size: 18, weight: 800 });
      env.label(ctx, L.sodom, X, capTop - 12, { size: 17, weight: 800 });
      ctx.globalAlpha = 1;
    }
    env.label(ctx, L.salt, 64, DEEP + 36, { halo: null, color: "--xp-salt-ink", size: 17, weight: 800 });
    if (capH > 26) env.label(ctx, L.cap, X, (top + capTop) / 2 + 6, { halo: null, color: "--xp-cap-ink", size: 14, weight: 700 });

    if (years < 200) return spec.stages[LAST].text_today;
    return spec.stages[stage].text;
  }
  return {
    draw,
    // The handle sits in the salt; dragging up moves time on.
    handle: (pos) => [X, Y(along(data.salt_top, yearsAt(pos))) + 40],
    drag: (point, start) => start.value + (start.point.y - point.y) / 40,
  };
}
return { view: [0, 0, W, H], animated: true, valueParts, create };
})();
