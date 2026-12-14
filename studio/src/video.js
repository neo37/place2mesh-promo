// Characters with skeletons, the shot script and recorded videos. Rendering happens in the browser
// (three.js + WebCodecs); the server stores files, validates scripts and asks the LLM to write them.
import path from 'node:path';
import crypto from 'node:crypto';
import * as store from './store.js';
import { mustScene, touch, httpError } from './studio.js';
import { normalizeScript, idleClip, matchClip } from '../public/timeline.js';
import { mannequinGlb } from './mannequin.js';
import { generateVideoScript, llmEnabled } from './llm.js';

export const SCRIPT_DOC = `Video script (JSON). Coordinates are the scene's: Sculta, Z up, meters, floor z=0, +Y = back, +X = right.
Angles ("face" as a number) are degrees: 0 = facing +X, 90 = facing +Y, -90 = facing -Y (towards the front).
{
  "title": "optional",
  "duration": 12,                 // seconds, <= 120
  "fps": 30,                      // 24 | 25 | 30 | 60
  "size": [1280, 720],            // pixels, <= 1920 per side
  "actors": [{
    "id": "anna",                 // unique, referenced by camera and "face"
    "character": "<character key>",
    "at": [x, y],                 // start position on the floor ([x, y, z] to stand on something)
    "face": -90 | [x, y] | "<actor id>" | "<object key>" | "camera",
    "height": 1.7,                // optional: rescale the character to this height, m
    "actions": [                  // sorted by t; each lasts until the next one starts
      { "t": 0,   "clip": "Idle" },
      { "t": 1,   "clip": "Walk", "to": [x, y], "speed": 1.2, "then": "Idle" },  // walks in a straight line, then plays "then"
      { "t": 5,   "clip": "Wave", "face": "camera" },
      { "t": 8,   "clip": "Sit", "at": [x, y, z], "face": [x, y] },              // "at" snaps to a place
      { "t": 10,  "clip": "Jump", "once": true }                                  // play once and hold the last frame
    ]
  }],
  "camera": [                     // keyframes, smooth moves between them
    { "t": 0, "pos": [x, y, z], "look": [x, y, z] | "<actor id>" | "<object key>", "fov": 45 },
    { "t": 6, "follow": "<actor id>", "offset": [dx, dy, dz] },                 // moves with the actor, looks at it
    { "t": 9, "pos": [...], "look": "anna", "cut": true }                         // hard cut instead of a move
  ]
}
Rules: clip names must be from the character's list ("@idle" = its idle clip). Walking speed is ~1.2 m/s, running ~3 m/s:
leave enough time between "t" values for a walk to finish. Keep paths clear of furniture (use the bounding boxes), keep the
camera inside the room 1.5–4 m from the subject at eye height 1.2–1.8 m, and give every shot at least 2 seconds.`;

const GLB_MAGIC = 0x46546c67;

/** Read the glTF JSON from a GLB without a 3D library: clips, skins, bones. */
export function glbInfo(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== GLB_MAGIC) throw httpError(400, 'нужен .glb (glTF binary)');
  const len = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a) throw httpError(400, 'повреждённый GLB');
  let j;
  try { j = JSON.parse(bytes.subarray(20, 20 + len).toString('utf8')); } catch { throw httpError(400, 'повреждённый GLB'); }
  const skins = j.skins || [];
  if (!skins.length) throw httpError(400, 'в модели нет скелета (skin) — нужен риггованный персонаж');
  const clips = (j.animations || []).map((a, i) => {
    let dur = 0;
    for (const s of a.samplers || []) dur = Math.max(dur, j.accessors?.[s.input]?.max?.[0] || 0);
    return { name: a.name || `clip${i + 1}`, duration: Math.round(dur * 1000) / 1000 };
  });
  return { clips, bones: Math.max(...skins.map((s) => s.joints?.length || 0)), meshes: (j.meshes || []).length };
}

export const scriptCtx = (scene) => ({
  characters: (scene.characters || []).map((c) => ({ key: c.key, clips: c.clips.map((x) => x.name) })),
  elements: scene.elements.map((e) => e.key),
});

function characterKey(scene, name) {
  const base = String(name || 'hero').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'hero';
  const used = new Set([...(scene.characters || []).map((c) => c.key), ...scene.elements.map((e) => e.key)]);
  let key = /^[a-z]/.test(base) ? base : `c_${base}`;
  for (let i = 2; used.has(key); i++) key = `${base}${i}`;
  return key;
}

export function addCharacter(sceneId, { name, filename = '', bytes, builtin }) {
  const scene = mustScene(sceneId);
  if (builtin === 'mannequin') { bytes = mannequinGlb(); filename = 'mannequin.glb'; name ||= 'Манекен'; }
  if (!bytes?.length) throw httpError(400, 'пустой файл');
  const ext = path.extname(filename).toLowerCase();
  if (ext && ext !== '.glb') throw httpError(400, 'поддерживается .glb (glTF binary). FBX/GLTF конвертируйте в GLB, например в Blender');
  const info = glbInfo(bytes);
  scene.characters ||= [];
  const key = characterKey(scene, builtin || name || path.basename(filename, ext));
  const file = `${key}-${crypto.randomBytes(3).toString('hex')}.glb`;
  store.saveFile(sceneId, 'characters', file, bytes);
  const ch = { key, name: String(name || path.basename(filename, ext) || key).slice(0, 60), file, size: bytes.length, ...info, createdAt: Date.now() };
  scene.characters.push(ch);
  // The first character gets a ready-made script so something moves right away.
  if (!scene.video?.script?.actors?.length) setScriptOn(scene, autoScript(scene), 'auto');
  touch(scene);
  return ch;
}

export function removeCharacter(sceneId, key) {
  const scene = mustScene(sceneId);
  const ch = (scene.characters || []).find((c) => c.key === key);
  if (!ch) throw httpError(404, `персонаж ${key} не найден`);
  scene.characters = scene.characters.filter((c) => c !== ch);
  store.removeFile(sceneId, 'characters', ch.file);
  if (scene.video?.script) {
    const s = scene.video.script;
    s.actors = s.actors.filter((a) => a.character !== key);
    const ids = new Set(s.actors.map((a) => a.id));
    s.camera = s.camera.filter((k) => !k.follow || ids.has(k.follow));
    scene.video.warnings = normalizeScript(s, scriptCtx(scene)).warnings;
  }
  touch(scene);
}

export function renameCharacter(sceneId, key, name) {
  const scene = mustScene(sceneId);
  const ch = (scene.characters || []).find((c) => c.key === key);
  if (!ch) throw httpError(404, `персонаж ${key} не найден`);
  ch.name = String(name).slice(0, 60);
  touch(scene);
  return ch;
}

function setScriptOn(scene, input, source) {
  const r = normalizeScript(input, scriptCtx(scene));
  if (r.errors.length) throw Object.assign(httpError(400, `сценарий: ${r.errors.join('; ')}`), { errors: r.errors });
  const prev = scene.video?.script;
  scene.video = { script: r.script, warnings: r.warnings, source, updatedAt: Date.now(), prev: prev || scene.video?.prev || null };
  return scene.video;
}

export function setScript(sceneId, input, source = 'manual') {
  const scene = mustScene(sceneId);
  const v = setScriptOn(scene, input, source);
  touch(scene);
  return v;
}

export function undoScript(sceneId) {
  const scene = mustScene(sceneId);
  if (!scene.video?.prev) throw httpError(400, 'нет предыдущего сценария');
  const r = normalizeScript(scene.video.prev, scriptCtx(scene));
  scene.video = { script: r.script || scene.video.prev, warnings: r.warnings, source: 'undo', updatedAt: Date.now(), prev: scene.video.script };
  touch(scene);
  return scene.video;
}

export function autoScriptFor(sceneId) {
  const scene = mustScene(sceneId);
  if (!scene.characters?.length) throw httpError(400, 'сначала добавьте персонажа');
  const v = setScriptOn(scene, autoScript(scene), 'auto');
  touch(scene);
  return v;
}

// ───────────── automatic script: walk into the room, show off the clips ─────────────

function layout(scene) {
  const els = scene.elements.filter((e) => e.bbox);
  const area = (b) => (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]);
  const flat = els.filter((e) => e.bbox.max[2] < 0.12).sort((a, b) => area(b.bbox) - area(a.bbox));
  let floor = flat[0]?.bbox;
  if (!floor && els.length) {
    floor = { min: [Math.min(...els.map((e) => e.bbox.min[0])), Math.min(...els.map((e) => e.bbox.min[1]))], max: [Math.max(...els.map((e) => e.bbox.max[0])), Math.max(...els.map((e) => e.bbox.max[1]))] };
  }
  floor ||= { min: [-2.5, -2], max: [2.5, 2] };
  if (floor.max[0] - floor.min[0] < 2.5 || floor.max[1] - floor.min[1] < 2.5) {
    const c = [(floor.min[0] + floor.max[0]) / 2, (floor.min[1] + floor.max[1]) / 2];
    floor = { min: [c[0] - 2.5, c[1] - 2], max: [c[0] + 2.5, c[1] + 2] };
  }
  const obstacles = els.filter((e) => e.bbox.max[2] > 0.12 && e.bbox.min[2] < 1.9).map((e) => e.bbox);
  const w = floor.max[0] - floor.min[0];
  const frontWall = els.some((e) => {
    const b = e.bbox;
    return b.max[1] - b.min[1] < 0.35 && b.max[0] - b.min[0] > w * 0.5 && b.max[2] - b.min[2] > 1.5 && Math.abs(b.min[1] - floor.min[1]) < 0.4;
  });
  return { floor, obstacles, frontWall };
}

function freeAt(L, p, r = 0.35) {
  const m = 0.3;
  if (p[0] < L.floor.min[0] + m || p[0] > L.floor.max[0] - m || p[1] < L.floor.min[1] + m || p[1] > L.floor.max[1] - m) return false;
  return L.obstacles.every((b) => p[0] < b.min[0] - r || p[0] > b.max[0] + r || p[1] < b.min[1] - r || p[1] > b.max[1] + r);
}
function pathFree(L, a, b) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
  for (let i = 0; i <= n; i++) if (!freeAt(L, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], 0.3)) return false;
  return true;
}
const round = (v) => Math.round(v * 100) / 100;

export function autoScript(scene) {
  const L = layout(scene);
  const { min, max } = L.floor;
  const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2;
  const grid = [];
  for (let x = min[0]; x <= max[0]; x += 0.2) for (let y = min[1]; y <= max[1]; y += 0.2) if (freeAt(L, [x, y])) grid.push([round(x), round(y)]);
  const near = (p) => [...grid].sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]));

  const chars = (scene.characters || []).slice(0, 3);
  const actors = [];
  const used = [];
  let end = 0;
  chars.forEach((ch, i) => {
    const clips = ch.clips.map((c) => c.name);
    const idle = idleClip(clips) || '@idle';
    const walk = matchClip(clips, 'walk') || matchClip(clips, 'run');
    const extras = clips.filter((c) => c !== idle && c !== walk && !/walk|run|jog|sit|t-?pose|bind|a-?pose/i.test(c)).slice(0, 3);
    const startWish = [min[0] + (max[0] - min[0]) * (0.2 + i * 0.25), min[1] + 0.6];
    const A = near(startWish).find((p) => !used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) < 0.8)) || startWish;
    const goal = [cx + (i - (chars.length - 1) / 2) * 0.9, cy];
    const B = near(goal).find((p) => Math.hypot(p[0] - A[0], p[1] - A[1]) > 1.2 && pathFree(L, A, p) &&
      !used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) < 0.8)) || A;
    used.push(A, B);
    const actions = [{ t: 0, clip: idle }];
    let t = 1.2 + i * 0.6;
    if (walk && B !== A) {
      actions.push({ t: round(t), clip: walk, to: B, speed: /run|jog/i.test(walk) ? 3 : 1.2, then: idle });
      t += Math.hypot(B[0] - A[0], B[1] - A[1]) / (/run|jog/i.test(walk) ? 3 : 1.2) + 0.6;
    }
    actions.push({ t: round(t), clip: idle, face: 'camera' });
    t += 1;
    for (const c of extras) {
      const dur = Math.max(2.4, Math.min(5, (ch.clips.find((x) => x.name === c)?.duration || 2) * 2));
      actions.push({ t: round(t), clip: c, face: 'camera' });
      t += dur;
    }
    actions.push({ t: round(t), clip: idle, face: 'camera' });
    end = Math.max(end, t + 1.5);
    actors.push({ id: ch.key, character: ch.key, at: A, face: B !== A ? B : 'camera', actions });
  });

  const duration = Math.min(60, Math.max(6, Math.ceil(end)));
  const first = actors[0]?.id;
  const focus = used.length ? [used.reduce((s, p) => s + p[0], 0) / used.length, used.reduce((s, p) => s + p[1], 0) / used.length] : [cx, cy];
  const camY = L.frontWall ? min[1] + 0.3 : Math.min(focus[1] - 3.2, min[1] - 0.4);
  const clampX = (x) => Math.min(max[0] - 0.3, Math.max(min[0] + 0.3, x));
  const walkEnd = actors[0]?.actions.find((a) => a.to) ? actors[0].actions[2]?.t ?? duration / 2 : duration / 2;
  const camera = first ? [
    { t: 0, pos: [round(clampX(focus[0] - 1.6)), round(camY), 1.6], look: first, fov: 45 },
    { t: round(Math.min(walkEnd, duration - 2)), pos: [round(clampX(focus[0] + 0.6)), round(camY + 0.5), 1.4], look: first, fov: 42 },
    { t: duration, pos: [round(clampX(focus[0] + 1.3)), round(Math.min(camY + 1.1, focus[1] - 1.6)), 1.35], look: first, fov: 38 },
  ] : [];
  return { title: 'Автосценарий', duration, fps: 30, size: [1280, 720], actors, camera };
}

// ───────────── LLM ─────────────

export async function generateScript(sceneId, prompt) {
  const scene = mustScene(sceneId);
  if (!llmEnabled()) throw httpError(503, 'ANTHROPIC_API_KEY не задан на сервере — используйте «Авто» или редактор');
  if (!scene.characters?.length) throw httpError(400, 'сначала добавьте персонажа');
  const sceneText = scene.elements.filter((e) => e.bbox).map((e) =>
    `- ${e.key} (${e.name}) bbox [${e.bbox.min.join(', ')}]..[${e.bbox.max.join(', ')}]`).join('\n') || '(empty scene)';
  const charactersText = scene.characters.map((c) =>
    `- key=${c.key} "${c.name}": clips ${c.clips.map((x) => `${x.name} (${x.duration}s)`).join(', ') || '(none)'}`).join('\n');
  const feedback = [];
  scene.video = { ...(scene.video || {}), generating: true };
  touch(scene);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = await generateVideoScript({ doc: SCRIPT_DOC, sceneText, charactersText, current: scene.video?.script, prompt, feedback });
      const r = normalizeScript(raw, scriptCtx(scene));
      if (!r.errors.length) {
        const v = setScriptOn(scene, r.script, 'llm');
        v.prompt = prompt;
        return v;
      }
      feedback.push(r.errors.join('\n'));
    }
    throw httpError(422, `модель не смогла написать корректный сценарий: ${feedback.at(-1)}`);
  } finally {
    if (scene.video) delete scene.video.generating;
    touch(scene);
  }
}

// ───────────── recorded videos ─────────────

const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

export function addVideo(sceneId, { bytes, type, meta = {} }) {
  const scene = mustScene(sceneId);
  const ext = VIDEO_TYPES[String(type).split(';')[0]];
  if (!ext) throw httpError(400, 'нужен video/mp4 или video/webm');
  if (!bytes?.length) throw httpError(400, 'пустой файл');
  const id = crypto.randomBytes(4).toString('hex');
  const file = `${id}.${ext}`;
  store.saveFile(sceneId, 'videos', file, bytes);
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : undefined);
  const v = {
    id, file, type: `video/${ext}`, size: bytes.length, createdAt: Date.now(),
    title: String(meta.title || scene.video?.script?.title || scene.name).slice(0, 120),
    width: num(meta.width), height: num(meta.height), fps: num(meta.fps), duration: num(meta.duration),
    codec: meta.codec ? String(meta.codec).slice(0, 20) : undefined, renderer: 'browser',
  };
  const all = [v, ...(scene.videos || [])];
  for (const old of all.slice(50)) store.removeFile(sceneId, 'videos', old.file);
  scene.videos = all.slice(0, 50);
  touch(scene);
  return v;
}

export function removeVideo(sceneId, id) {
  const scene = mustScene(sceneId);
  const v = (scene.videos || []).find((x) => x.id === id);
  if (!v) throw httpError(404, 'видео не найдено');
  scene.videos = scene.videos.filter((x) => x !== v);
  store.removeFile(sceneId, 'videos', v.file);
  touch(scene);
}

export function videoFile(sceneId, id) {
  const scene = mustScene(sceneId);
  const v = (scene.videos || []).find((x) => x.id === id);
  if (!v) throw httpError(404, 'видео не найдено');
  return { v, file: store.filePath(sceneId, 'videos', v.file) };
}
export function characterFile(sceneId, key) {
  const scene = mustScene(sceneId);
  const c = (scene.characters || []).find((x) => x.key === key);
  if (!c) throw httpError(404, `персонаж ${key} не найден`);
  return store.filePath(sceneId, 'characters', c.file);
}
