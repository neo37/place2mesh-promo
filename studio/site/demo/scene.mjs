// Generates the detailed demo scene for the landing page as studio objects:
// [{ key, name, description, code }]. Numbers are computed here and baked into
// plain Sculta-Pipe, the same shape of code the studio's queue produces.
//
//   node site/demo/scene.mjs > /tmp/scene.sculta          # whole scene for the CLI
//   node site/demo/scene.mjs --json > /tmp/scene.json     # objects for set_object_code
//
// Coordinates: Z up, meters. Room x ∈ [-2.5, 2.5], y ∈ [-2, 2]; back wall at y = 2, left wall at x = -2.5.

const f = (n) => (Math.round(n * 1000) / 1000).toString();
const P = (x, y, z) => `(${f(x)}, ${f(y)}, ${f(z)})`;
const L = (pts) => `[${pts.map((p) => P(...p)).join(', ')}]`;
const C = (r, g, b) => `(${f(r)}, ${f(g)}, ${f(b)})`;

// Deterministic randomness so the demo is reproducible.
let seed = 20261213;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];

const objects = [];
const add = (key, name, description, lines) => objects.push({ key, name, description, code: lines.join('\n') });

// ── outside light ──
add('sky', 'Sky', 'Bright panel behind the window, lights the room through the glass', [
  `sky = box(1.8, 0.05, 1.8, at=${P(0.6, 2.25, 1.6)}) | mat("daylight", color=${C(0.8, 0.88, 1)}, emissive=${C(0.62, 0.74, 0.95)})`,
]);

// ── floor: oak boards with seams and staggered end joints ──
{
  const long = [], ends = [];
  for (let i = 1; i < 20; i++) long.push([0, -2 + 0.2 * i, 0]);
  for (let r = 0; r < 20; r++) {
    const off = ((r * 0.537) % 1) * 1.4;
    for (let x = -2.5 + off; x < 2.45; x += 1.4) if (x > -2.45) ends.push([x, -1.9 + 0.2 * r, 0]);
  }
  add('floor', 'Floor', 'Oak boards 20 cm wide with 5 mm seams and staggered end joints', [
    `floor = box(5, 4, 0.08, z0=-0.08)`,
    `  | cut(box(5.2, 0.005, 0.006), at=${L(long)})`,
    `  | cut(box(0.005, 0.196, 0.006), at=${L(ends)})`,
    `  | mat("oak_floor", color=${C(0.66, 0.48, 0.31)}, roughness=0.55)`,
  ]);
}

// ── walls ──
add('wall_back', 'Back wall', 'Warm white wall with a 1.4 × 1.4 m window opening', [
  `wall_back = box(5.12, 0.12, 2.8, at=${P(-0.06, 2.06, 1.4)}) | cut(box(1.4, 0.3, 1.4, at=${P(0.6, 2.06, 1.6)}))`,
  `  | mat("paint_warm", color=${C(0.89, 0.86, 0.8)}, roughness=0.9)`,
]);
add('wall_left', 'Left wall', 'Sage green accent wall', [
  `wall_left = box(0.12, 4, 2.8, at=${P(-2.56, 0, 1.4)}) | mat("paint_sage", color=${C(0.58, 0.65, 0.57)}, roughness=0.9)`,
]);
add('skirting', 'Skirting', 'White skirting boards along both walls', [
  `skirting = box(5, 0.018, 0.09, at=${P(0, 1.991, 0.045)}) | add(box(0.018, 2.7, 0.09, at=${P(-2.491, 0.65, 0.045)}))`,
  `  | mat("white_satin", color=${C(0.95, 0.95, 0.93)}, roughness=0.35)`,
  `skirting_corner = box(0.018, 0.3, 0.09, at=${P(-2.491, -1.85, 0.045)}) | mat("white_satin", color=${C(0.95, 0.95, 0.93)}, roughness=0.35)`,  // stops at the bookshelf
]);

// ── window ──
add('window', 'Window', 'White frame with a cross mullion, glass and a deep sill', [
  `window = box(1.4, 0.1, 1.4, at=${P(0.6, 2.06, 1.6)}) | cut(box(1.3, 0.3, 1.3, at=${P(0.6, 2.06, 1.6)}))`,
  `  | add(box(0.04, 0.08, 1.32, at=${P(0.6, 2.06, 1.6)})) | add(box(1.32, 0.08, 0.04, at=${P(0.6, 2.06, 1.6)}))`,
  `  | mat("frame_white", color=${C(0.96, 0.96, 0.95)}, roughness=0.3)`,
  `window_glass = box(1.3, 0.008, 1.3, at=${P(0.6, 2.104, 1.6)}) | mat("glass", color=${C(0.82, 0.9, 1)}, alpha=0.22, transmission=0.9, roughness=0.05)`,
  `window_sill = box(1.5, 0.18, 0.04, at=${P(0.6, 1.91, 0.88)}) | bevel(sharp, 0.006) | mat("sill", color=${C(0.97, 0.97, 0.96)}, roughness=0.25)`,
]);

// ── curtains: folds are overlapping vertical cylinders ──
{
  const folds = (x0) => {
    const pts = [];
    for (let i = 0; i < 8; i++) pts.push([x0 + 0.058 * i, 1.855 + 0.014 * Math.sin(i * 2.1), 1.305]);
    return pts;
  };
  const left = folds(-0.68), right = folds(1.47);
  add('curtains', 'Curtains', 'Floor-length linen curtains with soft folds on a brass rod', [
    `curtains_left = cyl(0.045, 2.59, segs=20, at=${P(...left[0])}) | add(cyl(0.045, 2.59, segs=20), at=${L(left.slice(1))})`,
    `  | mat("linen", color=${C(0.87, 0.81, 0.71)}, roughness=1)`,
    `curtains_right = cyl(0.045, 2.59, segs=20, at=${P(...right[0])}) | add(cyl(0.045, 2.59, segs=20), at=${L(right.slice(1))})`,
    `  | mat("linen", color=${C(0.87, 0.81, 0.71)}, roughness=1)`,
    `curtains_rod = cyl(0.014, 2.9, axis=x, at=${P(0.6, 1.86, 2.62)}) | add(sphere(0.032), at=${L([[-0.85, 1.86, 2.62], [2.05, 1.86, 2.62]])})`,
    `  | add(box(0.02, 0.15, 0.02), at=${L([[-0.55, 1.925, 2.62], [1.75, 1.925, 2.62]])})`,
    `  | mat("brass", color=${C(0.8, 0.62, 0.33)}, metallic=1, roughness=0.3)`,
  ]);
}

// ── radiator under the window ──
{
  const fins = [];
  for (let i = 1; i < 20; i++) fins.push([0.1 + 0.055 * i, 1.95, 0.42]);
  add('radiator', 'Radiator', 'White column radiator, 19 fins, under the window', [
    `radiator = box(0.035, 0.07, 0.5, at=${P(0.1, 1.95, 0.42)}) | add(box(0.035, 0.07, 0.5), at=${L(fins)})`,
    `  | add(cyl(0.022, 1.12, axis=x, at=${P(0.6, 1.95, 0.2)})) | add(cyl(0.022, 1.12, axis=x, at=${P(0.6, 1.95, 0.64)}))`,
    `  | add(box(0.03, 0.03, 0.2), at=${L([[0.16, 1.95, 0.1], [1.04, 1.95, 0.1]])})`,
    `  | add(cyl(0.018, 0.06, axis=x, at=${P(1.19, 1.95, 0.2)}))`,
    `  | mat("radiator_white", color=${C(0.93, 0.93, 0.92)}, metallic=0.2, roughness=0.35)`,
  ]);
}

// ── rug ──
add('rug', 'Rug', 'Terracotta wool rug 2.6 × 1.8 m with a cream border and a diamond medallion', [
  `rug = box(2.6, 1.8, 0.016, at=${P(-0.55, 0.35, 0.008)}) | bevel(vertical, 0.12) | mat("wool_terracotta", color=${C(0.69, 0.4, 0.29)}, roughness=1)`,
  `rug_border = box(2.36, 1.56, 0.005, at=${P(-0.55, 0.35, 0.018)}) | cut(box(2.24, 1.44, 0.02, at=${P(-0.55, 0.35, 0.018)}))`,
  `  | mat("wool_cream", color=${C(0.93, 0.86, 0.72)}, roughness=1)`,
  `rug_medallion = box(0.72, 0.72, 0.005) | cut(box(0.6, 0.6, 0.02)) | rot(0, 0, 45) | move(-0.55, 0.35, 0.018) | mat("wool_cream", color=${C(0.93, 0.86, 0.72)}, roughness=1)`,
  `rug_medallion_center = box(0.2, 0.2, 0.005) | rot(0, 0, 45) | move(-0.55, 0.35, 0.018) | mat("wool_cream", color=${C(0.93, 0.86, 0.72)}, roughness=1)`,
]);

// ── armchair: built at the origin facing -Y, then turned and placed ──
{
  const T = ` | rot(0, 0, -28) | move(-1.45, 1.0, 0.0205)`;  // stands on the rug border
  const legs = [[-0.37, -0.33], [0.37, -0.33], [-0.37, 0.33], [0.37, 0.33]];
  add('armchair', 'Armchair', 'Deep teal armchair with rolled arms, loose cushions, a mustard pillow and walnut legs', [
    `armchair = box(0.86, 0.78, 0.22, at=(0, 0, 0.29)) | bevel(all, 0.03)`,
    `  | add(box(0.86, 0.18, 0.62, at=(0, 0.32, 0.67)) | bevel(all, 0.04))`,
    `  | add(box(0.14, 0.78, 0.3, at=(-0.36, 0, 0.52)) | bevel(all, 0.03)) | add(box(0.14, 0.78, 0.3, at=(0.36, 0, 0.52)) | bevel(all, 0.03))`,
    `  | add(cyl(0.075, 0.78, axis=y, at=(-0.36, 0, 0.66))) | add(cyl(0.075, 0.78, axis=y, at=(0.36, 0, 0.66)))`,
    `  ${T} | mat("velvet_teal", color=${C(0.13, 0.34, 0.38)}, roughness=0.95)`,
    `armchair_seat = box(0.58, 0.62, 0.13, at=(0, -0.05, 0.46)) | bevel(all, 0.045)${T} | mat("velvet_teal_light", color=${C(0.17, 0.41, 0.45)}, roughness=0.95)`,
    `armchair_back = box(0.56, 0.14, 0.42, at=(0, 0.18, 0.76)) | bevel(all, 0.05)${T} | mat("velvet_teal_light", color=${C(0.17, 0.41, 0.45)}, roughness=0.95)`,
    `armchair_pillow = box(0.36, 0.11, 0.34) | subsurf(2) | rot(-14, 0, 10) | move(0.13, 0.06, 0.72)${T} | mat("mustard", color=${C(0.86, 0.63, 0.2)}, roughness=0.9)`,
    ...legs.map(([x, y], i) => `armchair_leg${i + 1} = cone(0.028, 0.016, 0.19, at=${P(x, y, 0.095)})${T} | mat("walnut", color=${C(0.36, 0.22, 0.12)}, roughness=0.45)`),
  ]);
}

// ── coffee table with things on it ──
{
  const cx = -0.45, cy = 0.3, lift = 0.021;  // stands on the rug
  const legs = [[-0.42, -0.22], [0.42, -0.22], [-0.42, 0.22], [0.42, 0.22]];
  add('table', 'Coffee table', 'Oval walnut coffee table with a lower shelf, two books and a mug of coffee', [
    `table = cyl(0.5, 0.035, segs=64) | bevel(outer_rim, 0.012) | scale(1.3, 0.85, 1) | move(${f(cx)}, ${f(cy)}, ${f(0.4175 + lift)}) | mat("walnut", color=${C(0.36, 0.22, 0.12)}, roughness=0.4)`,
    `table_shelf = cyl(0.42, 0.018, segs=64) | scale(1.3, 0.85, 1) | move(${f(cx)}, ${f(cy)}, ${f(0.14 + lift)}) | mat("walnut", color=${C(0.36, 0.22, 0.12)}, roughness=0.4)`,
    ...legs.map(([x, y], i) => `table_leg${i + 1} = cone(0.024, 0.014, 0.4, at=${P(cx + x, cy + y, 0.2 + lift)}) | mat("walnut_dark", color=${C(0.25, 0.15, 0.08)}, roughness=0.45)`),
    `table_book1 = box(0.3, 0.21, 0.03) | bevel(sharp, 0.004) | rot(0, 0, 14) | move(${f(cx - 0.18)}, ${f(cy + 0.04)}, ${f(0.45 + lift)}) | mat("cover_navy", color=${C(0.12, 0.2, 0.38)}, roughness=0.7)`,
    `table_book2 = box(0.25, 0.18, 0.025) | bevel(sharp, 0.004) | rot(0, 0, -6) | move(${f(cx - 0.16)}, ${f(cy + 0.03)}, ${f(0.4775 + lift)}) | mat("cover_ochre", color=${C(0.78, 0.55, 0.22)}, roughness=0.7)`,
    `table_mug = pipe(0.04, 0.034, 0.09, segs=32) | add(cyl(0.04, 0.01, segs=32, at=(0, 0, -0.04))) | add(torus(0.026, 0.007) | rot(90, 0, 0) | move(0.05, 0, 0))`,
    `  | move(${f(cx + 0.25)}, ${f(cy - 0.08)}, ${f(0.48 + lift)}) | mat("ceramic_cream", color=${C(0.95, 0.94, 0.9)}, roughness=0.3)`,
    `table_coffee = cyl(0.034, 0.006, segs=32, at=${P(cx + 0.25, cy - 0.08, 0.51 + lift)}) | mat("coffee", color=${C(0.23, 0.13, 0.07)}, roughness=0.2)`,
  ]);
}

// ── bookshelf with books in color runs ──
{
  const x0 = -2.48;                    // back panel inner face
  const yMin = -1.68, yMax = -0.72;    // inner width
  const rows = [0.45, 0.85, 1.25, 1.6]; // shelf tops (the bottom row holds baskets)
  const lines = [
    `bookshelf = box(0.34, 1, 1.95, at=${P(-2.33, -1.2, 0.975)}) | cut(box(0.36, 0.96, 1.87, at=${P(-2.3, -1.2, 0.995)}))`,
    `  | add(box(0.32, 0.97, 0.02), at=${L(rows.map((z) => [-2.32, -1.2, z - 0.01]))})`,
    `  | mat("oak_light", color=${C(0.8, 0.66, 0.48)}, roughness=0.5)`,
    `bookshelf_basket1 = box(0.28, 0.42, 0.3, at=${P(-2.33, -1.44, 0.21)}) | bevel(all, 0.02) | mat("rattan", color=${C(0.72, 0.55, 0.33)}, roughness=0.9)`,
    `bookshelf_basket2 = box(0.28, 0.42, 0.3, at=${P(-2.33, -0.96, 0.21)}) | bevel(all, 0.02) | mat("rattan", color=${C(0.72, 0.55, 0.33)}, roughness=0.9)`,
  ];
  const palette = [
    ['cover_red', [0.62, 0.17, 0.15]], ['cover_navy', [0.12, 0.2, 0.38]], ['cover_cream', [0.9, 0.85, 0.74]],
    ['cover_green', [0.2, 0.36, 0.27]], ['cover_ochre', [0.78, 0.55, 0.22]], ['cover_black', [0.1, 0.1, 0.11]],
    ['cover_teal', [0.15, 0.42, 0.45]], ['cover_rose', [0.76, 0.5, 0.48]],
  ];
  let run = 0;
  rows.forEach((z, r) => {
    const clear = (r < rows.length - 1 ? rows[r + 1] - 0.02 : 1.93) - z;
    let y = yMin + 0.005;
    // the top row leaves room for a vase, the second row for a lying stack
    const stop = r === 3 ? yMax - 0.38 : r === 1 ? yMax - 0.3 : yMax - 0.02;
    while (y < stop - 0.12) {
      const [mname, col] = pick(palette);
      const n = 3 + Math.floor(rnd() * 4);
      const books = [];
      for (let i = 0; i < n && y < stop; i++) {
        const w = 0.022 + rnd() * 0.022, h = Math.min(clear - 0.03, 0.2 + rnd() * 0.11), d = 0.17 + rnd() * 0.06;
        books.push(`box(${f(d)}, ${f(w + 0.001)}, ${f(h)}, at=${P(x0 + d / 2, y + w / 2, z + h / 2)})`);
        y += w;
      }
      const shade = col.map((c) => Math.min(1, Math.max(0, c * (0.85 + rnd() * 0.3))));
      run++;
      lines.push(`bookshelf_books${run} = ${books[0]}${books.slice(1).map((b) => ` | add(${b})`).join('')} | mat("${mname}", color=${C(...shade)}, roughness=0.75)`);
    }
    if (r === 1) {
      // a stack of three books lying flat
      const s = [];
      for (let i = 0; i < 3; i++) s.push(`box(${f(0.22 - i * 0.015)}, ${f(0.2 - i * 0.02)}, 0.035, at=${P(x0 + 0.12, yMax - 0.14, z + 0.0175 + 0.034 * i)})`);
      lines.push(`bookshelf_stack = ${s[0]} | add(${s[1]}) | add(${s[2]}) | mat("cover_mixed", color=${C(0.45, 0.32, 0.5)}, roughness=0.75)`);
    }
    if (r === 3) {
      lines.push(`bookshelf_vase = revolve([(0, 0), (0.06, 0), (0.085, 0.08), (0.07, 0.17), (0.035, 0.21), (0.04, 0.24), (0.032, 0.24), (0.026, 0.21), (0.06, 0.17), (0.075, 0.08), (0.05, 0.01), (0, 0.01)], segs=40) | move(-2.32, ${f(yMax - 0.18)}, ${f(z)})`);
      lines.push(`  | mat("ceramic_blue", color=${C(0.33, 0.47, 0.62)}, roughness=0.25)`);
    }
  });
  lines.push(`bookshelf_plant = revolve([(0, 0), (0.07, 0), (0.08, 0.1), (0.072, 0.1), (0.064, 0.008), (0, 0.008)], segs=32) | move(-2.32, -1.2, 1.93) | mat("terracotta", color=${C(0.75, 0.4, 0.26)}, roughness=0.8)`);
  lines.push(`bookshelf_plant_leaves = sphere(0.1, segs=24) | scale(1.2, 1.2, 0.8) | move(-2.32, -1.2, 2.06) | mat("leaf_dark", color=${C(0.18, 0.38, 0.2)}, roughness=0.7)`);
  add('bookshelf', 'Bookshelf', 'Light oak bookshelf 1 × 0.34 × 1.95 m against the left wall: runs of books, a lying stack, a blue vase, rattan baskets, a small plant on top', lines);
}

// ── arc floor lamp over the armchair ──
add('lamp', 'Arc floor lamp', 'Marble base, black arc arm, brass dome shade with a warm bulb above the armchair', [
  `lamp = cyl(0.16, 0.04, segs=48, at=${P(-2.15, 1.7, 0.02)}) | bevel(top_rim, 0.008) | mat("marble", color=${C(0.92, 0.91, 0.88)}, roughness=0.2)`,
  `lamp_arm = tube(bezier(${L([[-2.15, 1.7, 0.03], [-2.22, 1.62, 1.7], [-1.9, 1.3, 2.12], [-1.35, 1.0, 1.85]])}, segs=40), r=0.012) | mat("black_steel", color=${C(0.08, 0.08, 0.09)}, metallic=0.8, roughness=0.35)`,
  `lamp_shade = revolve([(0, 0.2), (0.08, 0.19), (0.15, 0.13), (0.2, 0), (0.19, 0), (0.14, 0.125), (0.075, 0.18), (0, 0.19)], segs=48) | move(-1.35, 1.0, 1.65)`,
  `  | mat("brass", color=${C(0.8, 0.62, 0.33)}, metallic=1, roughness=0.3)`,
  `lamp_bulb = sphere(0.045) | move(-1.35, 1.0, 1.7) | mat("bulb", color=${C(1, 0.93, 0.8)}, emissive=${C(1, 0.82, 0.55)})`,
]);

// ── fiddle-leaf fig in the corner ──
{
  const cx = 1.95, cy = 1.45;
  const leaves = [];
  for (let i = 0; i < 28; i++) {
    const h = 0.78 + (0.95 * i) / 27, th = i * 137.5, pitch = 18 + rnd() * 22;
    const r = 0.1, rad = (th * Math.PI) / 180;
    leaves.push(`sphere(0.13, segs=16) | scale(1, 0.55, 0.07) | rot(0, ${f(-pitch)}, 0) | rot(0, 0, ${f(th % 360)}) | move(${f(cx + r * Math.cos(rad))}, ${f(cy + r * Math.sin(rad))}, ${f(h)})`);
  }
  add('plant', 'Fiddle-leaf fig', 'Fiddle-leaf fig in a white ceramic pot in the corner right of the window, 1.85 m tall', [
    `plant = revolve([(0, 0), (0.17, 0), (0.2, 0.4), (0.185, 0.4), (0.155, 0.02), (0, 0.02)], segs=48) | move(${f(cx)}, ${f(cy)}, 0)`,
    `  | mat("ceramic_white", color=${C(0.93, 0.92, 0.89)}, roughness=0.5)`,
    `plant_soil = cyl(0.175, 0.02, segs=48, at=${P(cx, cy, 0.37)}) | mat("soil", color=${C(0.22, 0.15, 0.1)}, roughness=1)`,
    `plant_trunk = tube(bezier(${L([[cx, cy, 0.36], [cx + 0.02, cy - 0.01, 0.8], [cx - 0.03, cy + 0.02, 1.2], [cx, cy, 1.72]])}, segs=24), r=0.018) | mat("bark", color=${C(0.38, 0.27, 0.18)}, roughness=0.9)`,
    ...leaves.map((l, i) => `plant_leaf${i + 1} = ${l} | mat("leaf", color=${C(0.2, 0.42, 0.18)}, roughness=0.55)`),
  ]);
}

// ── painting on the sage wall ──
add('art', 'Painting', 'Abstract painting 0.9 × 0.65 m in a black frame on the left wall', [
  `art = box(0.03, 0.9, 0.65, at=${P(-2.485, 0.55, 1.6)}) | cut(box(0.1, 0.8, 0.55, at=${P(-2.485, 0.55, 1.6)})) | mat("frame_black", color=${C(0.08, 0.08, 0.08)}, roughness=0.4)`,
  `art_canvas = box(0.01, 0.8, 0.55, at=${P(-2.493, 0.55, 1.6)}) | mat("canvas", color=${C(0.94, 0.91, 0.84)}, roughness=0.9)`,
  `art_sun = cyl(0.13, 0.004, axis=x, segs=48, at=${P(-2.486, 0.38, 1.68)}) | mat("paint_terracotta", color=${C(0.8, 0.42, 0.28)}, roughness=0.8)`,
  `art_block = box(0.004, 0.22, 0.32, at=${P(-2.486, 0.7, 1.55)}) | mat("paint_navy", color=${C(0.14, 0.22, 0.4)}, roughness=0.8)`,
  `art_line = box(0.004, 0.56, 0.018, at=${P(-2.486, 0.55, 1.42)}) | mat("paint_mustard", color=${C(0.86, 0.63, 0.2)}, roughness=0.8)`,
]);

// ── wall clock ──
add('clock', 'Wall clock', 'Round black wall clock with a cream face showing ten past ten', [
  `clock = cyl(0.15, 0.03, axis=y, segs=64, at=${P(-0.95, 1.985, 2.1)}) | bevel(outer_rim, 0.006) | mat("frame_black", color=${C(0.08, 0.08, 0.08)}, roughness=0.4)`,
  `clock_face = cyl(0.135, 0.004, axis=y, segs=64, at=${P(-0.95, 1.968, 2.1)}) | mat("clock_face", color=${C(0.96, 0.94, 0.88)}, roughness=0.6)`,
  `clock_hands = box(0.008, 0.004, 0.075, at=(0, 0, 0.03)) | rot(0, -60, 0) | add(box(0.006, 0.004, 0.11, at=(0, 0, 0.05)) | rot(0, 60, 0)) | add(cyl(0.01, 0.006, axis=y))`,
  `  | move(-0.95, 1.963, 2.1) | mat("frame_black", color=${C(0.08, 0.08, 0.08)}, roughness=0.4)`,
]);

// ── basket with rolled blankets ──
{
  const bx = -0.62, by = 1.55;
  add('basket', 'Blanket basket', 'Round rattan basket with woven rings, rope handles and two rolled blankets, beside the armchair', [
    `basket = pipe(0.2, 0.188, 0.32, segs=40, at=${P(bx, by, 0.16)}) | add(cyl(0.2, 0.015, segs=40, at=${P(bx, by, 0.0075)}))`,
    `  | add(torus(0.2, 0.006), at=${L([0.06, 0.12, 0.18, 0.24, 0.3].map((z) => [bx, by, z]))})`,
    `  | add(torus(0.04, 0.009) | rot(90, 0, 0), at=${L([[bx - 0.2, by, 0.29], [bx + 0.2, by, 0.29]])})`,
    `  | mat("rattan", color=${C(0.72, 0.55, 0.33)}, roughness=0.9)`,
    `basket_blanket1 = cyl(0.075, 0.46, segs=24) | bevel(top_rim, 0.03) | rot(22, 0, 0) | move(${f(bx - 0.06)}, ${f(by - 0.02)}, 0.4) | mat("knit_cream", color=${C(0.9, 0.85, 0.75)}, roughness=1)`,
    `basket_blanket2 = cyl(0.07, 0.42, segs=24) | bevel(top_rim, 0.03) | rot(-18, 12, 0) | move(${f(bx + 0.08)}, ${f(by + 0.04)}, 0.38) | mat("knit_sage", color=${C(0.52, 0.6, 0.5)}, roughness=1)`,
  ]);
}

// ── a cat asleep on the rug ──
{
  const x = 0.15, y = -0.1, z = 0.017;  // rug top is at 0.016
  add('cat', 'Cat', 'Ginger cat curled up asleep on the rug', [
    `cat = sphere(0.16, segs=32) | scale(1.25, 0.85, 0.6) | move(${f(x)}, ${f(y)}, ${f(z + 0.096)})`,
    `  | add(sphere(0.085, segs=24) | scale(1, 1, 0.85) | move(${f(x + 0.17)}, ${f(y - 0.05)}, ${f(z + 0.1)}))`,
    `  | add(cone(0.03, 0.003, 0.06), at=${L([[x + 0.19, y - 0.09, z + 0.18], [x + 0.21, y - 0.0, z + 0.18]])})`,
    `  | add(tube(bezier(${L([[x - 0.17, y + 0.02, z + 0.05], [x - 0.22, y - 0.18, z + 0.025], [x + 0.05, y - 0.22, z + 0.025], [x + 0.12, y - 0.13, z + 0.03]])}, segs=24), r=0.022))`,
    `  | mat("fur_ginger", color=${C(0.85, 0.52, 0.25)}, roughness=0.95)`,
  ]);
}

if (process.argv.includes('--json')) console.log(JSON.stringify(objects, null, 1));
else console.log(objects.map((o) => `# ${o.name} — ${o.description}\n${o.code}\n`).join('\n'));
