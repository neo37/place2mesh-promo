// Thin wrapper over the Sculta WASM engine: evaluates scene elements in a fresh
// session, validates a candidate element against the rest of the scene, exports.
import { loadSculta } from 'sculta-3d';
import { readAsset } from './store.js';

const engine = await loadSculta();

export const spec = () => engine.spec();
export const specTopic = (t) => engine.specTopic(t);

export const EXPORT_FORMATS = ['glb', 'obj', 'stl', '3mf', 'step'];
const MIME = {
  glb: 'model/gltf-binary', obj: 'text/plain', stl: 'model/stl', '3mf': 'model/3mf',
  step: 'model/step', png: 'image/png', sculta: 'text/plain; charset=utf-8',
};
export const mimeOf = (fmt) => MIME[fmt] || 'application/octet-stream';

const partNames = (s) => Object.keys(s.inspect().parts || {});

function withSession(fn) {
  const s = engine.createSession();
  try { return fn(s); } finally { s.free(); }
}

// Evaluate one element in session `s`; returns the part names it created.
function evalElement(s, sceneId, el, code = el.code) {
  if (el.asset) s.insertAsset(el.asset, readAsset(sceneId, el.asset));
  const before = new Set(partNames(s));
  s.eval(code, { strict: el.kind !== 'import' });
  return partNames(s).filter((p) => !before.has(p));
}

// An element takes part in the scene once it has working code (a pending change keeps the old code).
const readyElements = (scene) => scene.elements.filter((e) => e.code);

/** Names that a code snippet assigns at top level (excluding _locals). */
export function assignedNames(code) {
  const out = new Set();
  for (const m of code.matchAll(/^\s*([A-Za-z]\w*)\s*=(?!=)/gm)) out.add(m[1]);
  return [...out];
}

function bboxOf(parts, inv) {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const i = inv[p];
    if (!i) continue;
    min = min.map((v, k) => Math.min(v, i.bbox_min[k]));
    max = max.map((v, k) => Math.max(v, i.bbox_max[k]));
  }
  if (!isFinite(min[0])) return null;
  const r = (v) => Math.round(v * 1000) / 1000;
  return { min: min.map(r), max: max.map(r) };
}

/**
 * Try `code` as element `el` on top of every other ready element.
 * Returns { ok, error?, parts, bbox, warnings: string[] }.
 */
export function tryElement(scene, el, code) {
  const bad = assignedNames(code).filter((n) => n !== el.key && !n.startsWith(el.key + '_'));
  if (bad.length) {
    return { ok: false, error: `Part names must be "${el.key}" or start with "${el.key}_" (use "_name" for temporaries). Offending: ${bad.join(', ')}` };
  }
  if (/\bdel\s*\(/.test(code)) return { ok: false, error: 'del() is not allowed in element code.' };
  return withSession((s) => {
    for (const other of readyElements(scene)) {
      if (other.key === el.key) continue;
      try { evalElement(s, scene.id, other); } catch { /* broken neighbour: ignore */ }
    }
    let parts;
    try {
      parts = evalElement(s, scene.id, el, code);
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
    if (!parts.length) return { ok: false, error: `The code created no new part. Assign the result to "${el.key}".` };
    const inv = s.inspect().parts;
    const mine = new Set(parts);
    let warnings = [];
    try {
      warnings = (s.lint().findings || [])
        .filter((f) => {
          const ps = (f.part || '').split('<->');
          if (!ps.some((p) => mine.has(p))) return false;
          // Pieces of one object may overlap on purpose (cushion on a seat); only clashes with other objects count.
          return !(f.code === 'PART_INTERSECTION' && ps.length === 2 && ps.every((p) => mine.has(p)));
        })
        .map((f) => `${f.code}: ${f.part}: ${f.message}`);
    } catch { /* lint is advisory */ }
    return { ok: true, parts, bbox: bboxOf(parts, inv), warnings };
  });
}

/** Evaluate the whole scene; returns { glb, png, info: {key: {parts, bbox}}, errors: {key: msg} }. */
export function buildScene(scene) {
  return withSession((s) => {
    const info = {}, errors = {};
    for (const el of readyElements(scene)) {
      try {
        const parts = evalElement(s, scene.id, el);
        info[el.key] = { parts };
      } catch (e) {
        errors[el.key] = String(e.message || e);
      }
    }
    const inv = s.inspect().parts || {};
    for (const k in info) info[k].bbox = bboxOf(info[k].parts, inv);
    if (!Object.keys(inv).length) return { glb: null, png: null, info, errors };
    return {
      glb: Buffer.from(s.exportSceneBytes('glb')),
      png: Buffer.from(s.exportScenePngBytes(512, 'iso')),
      info, errors,
    };
  });
}

/** Export the scene (elementKey omitted) or a single element. */
export function exportBytes(scene, format, elementKey, view = 'iso') {
  if (format === 'sculta') {
    const els = readyElements(scene).filter((e) => !elementKey || e.key === elementKey);
    return Buffer.from(els.map((e) => `# ${e.name} — ${e.description || ''}\n${e.code.trim()}\n`).join('\n'));
  }
  return withSession((s) => {
    const els = readyElements(scene).filter((e) => !elementKey || e.key === elementKey);
    if (!els.length) throw new Error(elementKey ? `element "${elementKey}" is not built` : 'scene is empty');
    for (const el of els) {
      try { evalElement(s, scene.id, el); } catch (e) { if (elementKey) throw e; }
    }
    if (format === 'png') return Buffer.from(s.exportScenePngBytes(768, view));
    if (!EXPORT_FORMATS.includes(format)) throw new Error(`unsupported format ${format}`);
    return Buffer.from(s.exportSceneBytes(format));
  });
}
