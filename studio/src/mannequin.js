// A built-in rigged mannequin (glTF 2.0 binary): 15 bones, rigid skinning, six looping clips.
// Lets the video feature work before a real character is uploaded. glTF axes: Y up, faces +Z, meters.

const HEIGHT = 1.75;
const BONES = [
  // name, parent, local translation (bind pose, arms down)
  ['Hips', -1, [0, 0.95, 0]],
  ['Spine', 0, [0, 0.12, 0]],
  ['Chest', 1, [0, 0.24, 0]],
  ['Neck', 2, [0, 0.2, 0]],
  ['Head', 3, [0, 0.07, 0]],
  ['UpperArm.L', 2, [0.2, 0.17, 0]],
  ['ForeArm.L', 5, [0, -0.29, 0]],
  ['UpperArm.R', 2, [-0.2, 0.17, 0]],
  ['ForeArm.R', 7, [0, -0.29, 0]],
  ['Thigh.L', 0, [0.1, -0.04, 0]],
  ['Shin.L', 9, [0, -0.43, 0]],
  ['Foot.L', 10, [0, -0.42, 0]],
  ['Thigh.R', 0, [-0.1, -0.04, 0]],
  ['Shin.R', 12, [0, -0.43, 0]],
  ['Foot.R', 13, [0, -0.42, 0]],
];
const B = Object.fromEntries(BONES.map(([n], i) => [n, i]));
const world = BONES.map(() => null);
BONES.forEach(([, p, t], i) => { world[i] = p < 0 ? t : t.map((v, k) => v + world[p][k]); });

const BODY = [0.62, 0.66, 0.74], JOINT = [0.32, 0.36, 0.45], SKIN = [0.86, 0.78, 0.7];

// ── geometry helpers: each piece is attached rigidly to one bone ──
const pos = [], nrm = [], col = [], jnt = [], idx = [];
function vert(p, n, c, bone) {
  pos.push(...p); nrm.push(...n); col.push(...c, 1); jnt.push(bone, 0, 0, 0);
  return pos.length / 3 - 1;
}
/** Tapered cylinder (ellipse section rx×rz) along Y from y0 to y1, centered at (cx, ·, cz). */
function capsule(bone, [cx, cz], y0, y1, r0, r1, c, rz = 1, segs = 14) {
  const rings = [[y0, r0], [y1, r1]];
  const base = pos.length / 3;
  for (const [y, r] of rings) {
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      vert([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r * rz], [Math.cos(a), 0, Math.sin(a)], c, bone);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = base + i, b = base + i + 1, d = base + segs + 1 + i, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  // Caps as small spheres keep joints closed.
  sphere(bone, [cx, y0, cz], r0, c, rz);
  sphere(bone, [cx, y1, cz], r1, c, rz);
}
function sphere(bone, [cx, cy, cz], r, c, rz = 1, sy = 1, w = 14, h = 9) {
  const base = pos.length / 3;
  for (let j = 0; j <= h; j++) {
    const v = (j / h) * Math.PI;
    for (let i = 0; i <= w; i++) {
      const u = (i / w) * Math.PI * 2;
      const n = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
      vert([cx + n[0] * r, cy + n[1] * r * sy, cz + n[2] * r * rz], n, c, bone);
    }
  }
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const a = base + j * (w + 1) + i, b = a + 1, d = a + w + 1, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
}
function box(bone, [cx, cy, cz], [sx, sy, sz], c) {
  const faces = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 1, 2].map((k) => [cx, cy, cz][k] + (n[k] + u[k] * a + v[k] * b) * [sx, sy, sz][k] / 2);
      vert(p, n, c, bone);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

const w = (n) => world[B[n]];
// torso
sphere(B.Hips, [0, 0.93, 0], 0.17, BODY, 0.72, 0.62);
capsule(B.Spine, [0, 0], 1.03, 1.2, 0.135, 0.15, JOINT, 0.7);
sphere(B.Chest, [0, 1.38, 0.005], 0.205, BODY, 0.62, 0.78);
capsule(B.Neck, [0, 0], 1.5, 1.6, 0.05, 0.045, JOINT);
sphere(B.Head, [0, 1.72, 0.01], 0.115, SKIN, 0.92, 1.18);
box(B.Head, [0, 1.735, 0.115], [0.09, 0.03, 0.015], JOINT); // visor: shows where the face is
for (const s of ['L', 'R']) {
  const sh = w(`UpperArm.${s}`), el = w(`ForeArm.${s}`);
  capsule(B[`UpperArm.${s}`], [sh[0], 0], el[1] + 0.02, sh[1], 0.045, 0.055, BODY);
  capsule(B[`ForeArm.${s}`], [el[0], 0], el[1] - 0.25, el[1], 0.035, 0.042, BODY);
  sphere(B[`ForeArm.${s}`], [el[0], el[1] - 0.29, 0.005], 0.048, SKIN, 0.6, 1.25);
  const hip = w(`Thigh.${s}`), knee = w(`Shin.${s}`), ankle = w(`Foot.${s}`);
  capsule(B[`Thigh.${s}`], [hip[0], 0], knee[1] + 0.02, hip[1], 0.06, 0.085, BODY);
  capsule(B[`Shin.${s}`], [knee[0], 0], ankle[1] + 0.03, knee[1], 0.045, 0.058, BODY);
  box(B[`Foot.${s}`], [ankle[0], 0.035, 0.05], [0.095, 0.07, 0.25], JOINT);
}

// ── animation ──
const D = Math.PI / 180;
function quat([x, y, z]) { // XYZ euler (degrees) → quaternion
  const [cx, sx] = [Math.cos(x * D / 2), Math.sin(x * D / 2)];
  const [cy, sy] = [Math.cos(y * D / 2), Math.sin(y * D / 2)];
  const [cz, sz] = [Math.cos(z * D / 2), Math.sin(z * D / 2)];
  return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz];
}
const S = Math.sin, TAU = Math.PI * 2;
// Each pose(t, p) returns { bone: [rx, ry, rz] (deg), hips: [dx, dy, dz] (m) } at phase p ∈ [0,1).
const CLIPS = {
  Idle: [3.0, (p) => ({
    Chest: [S(p * TAU) * 1.6, 0, 0], Head: [S(p * TAU + 1) * 2, S(p * TAU * 0.5) * 6, 0],
    'UpperArm.L': [0, 0, 4 + S(p * TAU) * 1.5], 'UpperArm.R': [0, 0, -4 - S(p * TAU) * 1.5],
    'ForeArm.L': [-8, 0, 0], 'ForeArm.R': [-8, 0, 0], hips: [0, S(p * TAU) * 0.004, 0],
  })],
  Walk: [1.05, (p) => {
    const a = S(p * TAU), bend = (q) => Math.max(0, S(q * TAU)) * 45 + 5;
    return {
      'Thigh.L': [-a * 26, 0, 0], 'Thigh.R': [a * 26, 0, 0],
      'Shin.L': [bend(p + 0.25) * 1, 0, 0], 'Shin.R': [bend(p + 0.75), 0, 0],
      'Foot.L': [a * 8, 0, 0], 'Foot.R': [-a * 8, 0, 0],
      'UpperArm.L': [a * 22, 0, 5], 'UpperArm.R': [-a * 22, 0, -5],
      'ForeArm.L': [-15 - Math.max(0, a) * 15, 0, 0], 'ForeArm.R': [-15 - Math.max(0, -a) * 15, 0, 0],
      Spine: [3, a * 6, 0], Chest: [0, -a * 5, 0], hips: [0, -Math.abs(S(p * TAU)) * 0.03 + 0.01, 0],
    };
  }],
  Run: [0.68, (p) => {
    const a = S(p * TAU), bend = (q) => Math.max(0, S(q * TAU)) * 85 + 15;
    return {
      'Thigh.L': [-a * 45 - 12, 0, 0], 'Thigh.R': [a * 45 - 12, 0, 0],
      'Shin.L': [bend(p + 0.2), 0, 0], 'Shin.R': [bend(p + 0.7), 0, 0],
      'UpperArm.L': [a * 45, 0, 8], 'UpperArm.R': [-a * 45, 0, -8],
      'ForeArm.L': [-80, 0, 0], 'ForeArm.R': [-80, 0, 0],
      Spine: [12, a * 8, 0], Head: [-8, 0, 0], hips: [0, -Math.abs(S(p * TAU)) * 0.06 + 0.02, 0],
    };
  }],
  Wave: [1.6, (p) => ({
    'UpperArm.R': [0, 0, -150 + S(p * TAU) * 4], 'ForeArm.R': [0, 0, -18 + S(p * TAU * 2) * 28],
    'UpperArm.L': [0, 0, 5], 'ForeArm.L': [-10, 0, 0],
    Head: [0, -10, -4], Chest: [0, -6, S(p * TAU) * 1.5],
  })],
  Sit: [3.0, (p) => ({
    'Thigh.L': [-88, 0, 4], 'Thigh.R': [-88, 0, -4], 'Shin.L': [86, 0, 0], 'Shin.R': [86, 0, 0],
    'UpperArm.L': [-28, 0, 8], 'UpperArm.R': [-28, 0, -8], 'ForeArm.L': [-62, 0, 0], 'ForeArm.R': [-62, 0, 0],
    Spine: [-6, 0, 0], Chest: [S(p * TAU) * 1.5, 0, 0], Head: [4, S(p * TAU) * 5, 0],
    hips: [0, -0.47, -0.08],
  })],
  Dance: [1.2, (p) => {
    const a = S(p * TAU), b = S(p * TAU * 2);
    return {
      'UpperArm.L': [-20, 0, 120 + a * 30], 'UpperArm.R': [-20, 0, -120 + a * 30],
      'ForeArm.L': [0, 0, 40 + b * 20], 'ForeArm.R': [0, 0, -40 + b * 20],
      'Thigh.L': [-Math.max(0, b) * 30, 0, 4], 'Thigh.R': [-Math.max(0, -b) * 30, 0, -4],
      'Shin.L': [Math.max(0, b) * 50, 0, 0], 'Shin.R': [Math.max(0, -b) * 50, 0, 0],
      Spine: [0, a * 15, a * 6], Head: [0, -a * 12, -a * 8], hips: [a * 0.06, -Math.abs(b) * 0.05, 0],
    };
  }],
};

export function mannequinGlb() {
  const chunks = [];
  let offset = 0;
  const views = [], accessors = [];
  function add(arr, Type, target, extra = {}) {
    const bytes = Buffer.from(new Type(arr).buffer);
    const pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes, Buffer.alloc(pad));
    offset += bytes.length + pad;
    accessors.push({ bufferView: views.length - 1, ...extra });
    return accessors.length - 1;
  }
  const n = pos.length / 3;
  const min = [0, 1, 2].map((k) => Math.min(...pos.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...pos.filter((_, i) => i % 3 === k)));
  const aPos = add(pos, Float32Array, 34962, { componentType: 5126, count: n, type: 'VEC3', min, max });
  const aNrm = add(nrm, Float32Array, 34962, { componentType: 5126, count: n, type: 'VEC3' });
  const aCol = add(col, Float32Array, 34962, { componentType: 5126, count: n, type: 'VEC4' });
  const aJnt = add(jnt, Uint8Array, 34962, { componentType: 5121, count: n, type: 'VEC4' });
  const aWgt = add(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), Float32Array, 34962, { componentType: 5126, count: n, type: 'VEC4' });
  const aIdx = add(idx, Uint16Array, 34963, { componentType: 5123, count: idx.length, type: 'SCALAR' });
  // Bind pose has no rotation, so inverse bind = translate(-world).
  const ibm = world.flatMap((t) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -t[0], -t[1], -t[2], 1]);
  const aIbm = add(ibm, Float32Array, null, { componentType: 5126, count: BONES.length, type: 'MAT4' });

  const animations = Object.entries(CLIPS).map(([name, [dur, pose]]) => {
    const fps = 30, frames = Math.round(dur * fps) + 1;
    const times = Array.from({ length: frames }, (_, i) => (i / (frames - 1)) * dur);
    const aT = add(times, Float32Array, null, { componentType: 5126, count: frames, type: 'SCALAR', min: [0], max: [dur] });
    const samples = times.map((t) => pose(t / dur));
    const samplers = [], channels = [];
    BONES.forEach(([bone], bi) => {
      const rot = samples.flatMap((s) => quat(s[bone] || [0, 0, 0]));
      samplers.push({ input: aT, output: add(rot, Float32Array, null, { componentType: 5126, count: frames, type: 'VEC4' }), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: bi, path: 'rotation' } });
    });
    const tr = samples.flatMap((s) => BONES[0][2].map((v, k) => v + (s.hips?.[k] || 0)));
    samplers.push({ input: aT, output: add(tr, Float32Array, null, { componentType: 5126, count: frames, type: 'VEC3' }), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: 0, path: 'translation' } });
    return { name, samplers, channels };
  });

  const nodes = BONES.map(([name, , t], i) => ({
    name, translation: t, ...(BONES.some(([, p]) => p === i) ? { children: BONES.flatMap(([, p], j) => (p === i ? [j] : [])) } : {}),
  }));
  const meshNode = nodes.push({ name: 'MannequinBody', mesh: 0, skin: 0 }) - 1;
  // Modelled 1.86 m tall; scaled to an average 1.75 m so it matches real furniture.
  const root = nodes.push({ name: 'Mannequin', scale: [HEIGHT / 1.86, HEIGHT / 1.86, HEIGHT / 1.86], children: [0, meshNode] }) - 1;
  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: '2.0', generator: 'sculta-studio mannequin' },
    scene: 0, scenes: [{ nodes: [root] }], nodes,
    meshes: [{ name: 'MannequinBody', primitives: [{ attributes: { POSITION: aPos, NORMAL: aNrm, COLOR_0: aCol, JOINTS_0: aJnt, WEIGHTS_0: aWgt }, indices: aIdx, material: 0 }] }],
    materials: [{ name: 'mannequin', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.05, roughnessFactor: 0.55 } }],
    skins: [{ name: 'MannequinRig', joints: BONES.map((_, i) => i), skeleton: 0, inverseBindMatrices: aIbm }],
    animations, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([header, ch(json.length, 0x4e4f534a), json, ch(bin.length, 0x004e4942), bin]);
}
