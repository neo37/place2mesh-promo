// File-backed scene storage: data/scenes/<id>/{scene.json, scene.glb, preview.png, assets/}
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA = path.resolve(process.env.DATA_DIR || 'data');
const SCENES = path.join(DATA, 'scenes');
fs.mkdirSync(SCENES, { recursive: true });

const dir = (id) => {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('bad scene id');
  return path.join(SCENES, id);
};
const writeAtomic = (file, data) => {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
};

const cache = new Map();

export function listScenes() {
  return fs.readdirSync(SCENES)
    .filter((id) => fs.existsSync(path.join(SCENES, id, 'scene.json')))
    .map((id) => getScene(id))
    .map(({ id, name, updatedAt, elements, version }) => ({ id, name, updatedAt, version, elements: elements.length }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getScene(id) {
  if (cache.has(id)) return cache.get(id);
  const file = path.join(dir(id), 'scene.json');
  if (!fs.existsSync(file)) return null;
  const scene = JSON.parse(fs.readFileSync(file, 'utf8'));
  cache.set(id, scene);
  return scene;
}

export function createScene(name = 'Новая сцена') {
  const id = crypto.randomUUID().slice(0, 8);
  const scene = { id, name, createdAt: Date.now(), updatedAt: Date.now(), version: 0, elements: [], chat: [] };
  fs.mkdirSync(path.join(dir(id), 'assets'), { recursive: true });
  saveScene(scene);
  return scene;
}

export function saveScene(scene) {
  scene.updatedAt = Date.now();
  cache.set(scene.id, scene);
  writeAtomic(path.join(dir(scene.id), 'scene.json'), JSON.stringify(scene, null, 1));
}

export function deleteScene(id) {
  cache.delete(id);
  fs.rmSync(dir(id), { recursive: true, force: true });
}

export function writeBuild(id, glb, png) {
  for (const [f, data] of [['scene.glb', glb], ['preview.png', png]]) {
    const file = path.join(dir(id), f);
    if (data) writeAtomic(file, data); else fs.rmSync(file, { force: true });
  }
}

export const buildFile = (id, f) => {
  const file = path.join(dir(id), f);
  return fs.existsSync(file) ? file : null;
};

export function saveAsset(id, name, bytes) {
  fs.mkdirSync(path.join(dir(id), 'assets'), { recursive: true });
  writeAtomic(path.join(dir(id), 'assets', path.basename(name)), bytes);
}
// Character models and recorded videos live next to the scene: scenes/<id>/<sub>/<name>.
const SUBDIRS = ['characters', 'videos'];
export function filePath(id, sub, name) {
  if (!SUBDIRS.includes(sub)) throw new Error('bad dir');
  return path.join(dir(id), sub, path.basename(name));
}
export function saveFile(id, sub, name, bytes) {
  const f = filePath(id, sub, name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  writeAtomic(f, bytes);
  return f;
}
export const removeFile = (id, sub, name) => fs.rmSync(filePath(id, sub, name), { force: true });

export const readAsset = (id, name) => fs.readFileSync(path.join(dir(id), 'assets', path.basename(name)));
export const removeAsset = (id, name) => fs.rmSync(path.join(dir(id), 'assets', path.basename(name)), { force: true });

/** True when `key` can be used next to the scene's keys (no equal key, neither is a "<other>_" prefix of the other). */
export function keyFree(scene, key) {
  return /^[a-z][a-z0-9_]{0,40}$/.test(key) && !scene.elements.some((e) =>
    e.key === key || e.key.startsWith(key + '_') || key.startsWith(e.key + '_'));
}

/** Unique, Sculta-safe identifier derived from a human name (or `preferred` when it is free). */
export function makeKey(scene, name, preferred) {
  if (preferred && keyFree(scene, preferred)) return preferred;
  const tr = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
  let base = String(name).toLowerCase().replace(/[а-яё]/g, (c) => tr[c] ?? '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'obj';
  if (/^\d/.test(base)) base = 'o' + base;
  // "floor_lamp" next to "floor" can never be fixed by a suffix, so also try the underscore-free form.
  const bases = [...new Set([base, base.replace(/_/g, '')])];
  for (let i = 1; i < 1000; i++) {
    for (const b of bases) {
      const key = i === 1 ? b : `${b}${i}`;
      if (keyFree(scene, key)) return key;
    }
  }
  return `obj_${Date.now().toString(36)}`;
}
