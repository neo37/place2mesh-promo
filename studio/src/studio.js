// Scene operations shared by the web UI and the MCP server, plus the one-at-a-time build queue.
import { EventEmitter } from 'node:events';
import path from 'node:path';
import * as store from './store.js';
import { tryElement, buildScene } from './engine-pool.js';
import { generateElementCode, plan, llmEnabled } from './llm.js';

export const events = new EventEmitter();
events.setMaxListeners(0);

const HISTORY = 8;
const IMPORT_EXT = ['.glb', '.obj', '.stl'];

export function mustScene(id) {
  const s = store.getScene(id);
  if (!s) throw httpError(404, `scene ${id} not found`);
  return s;
}
function mustElement(scene, key) {
  const el = scene.elements.find((e) => e.key === key);
  if (!el) throw httpError(404, `element ${key} not found`);
  return el;
}
export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function touch(scene) {
  store.saveScene(scene);
  events.emit('scene', scene.id);
}

// ───────────────────────────── queue ─────────────────────────────

const jobs = [];
let running = null;
let seq = 0;

export const queueState = () => ({
  running: running && { sceneId: running.sceneId, key: running.key, mode: running.mode },
  waiting: jobs.map((j) => ({ sceneId: j.sceneId, key: j.key, mode: j.mode })),
});

function enqueue(job) {
  job.id = ++seq;
  const done = new Promise((resolve) => { job.resolve = resolve; });
  jobs.push(job);
  events.emit('queue');
  pump();
  return { jobId: job.id, done };
}

async function pump() {
  if (running) return;
  while (jobs.length) {
    running = jobs.shift();
    events.emit('queue');
    let result;
    try {
      result = await runJob(running);
    } catch (e) {
      result = { ok: false, error: String(e.message || e) };
      console.error('job failed', running.mode, running.key, e);
    }
    running.resolve({ key: running.key, ...result });
    running = null;
    events.emit('queue');
  }
}

function contextText(scene, key) {
  return scene.elements
    .filter((e) => e.key !== key && e.code)
    .map((e) => {
      const b = e.bbox ? ` bbox [${e.bbox.min.join(', ')}]..[${e.bbox.max.join(', ')}]` : '';
      return `- ${e.key} (${e.name})${b}: ${e.description || ''}`;
    })
    .join('\n');
}

async function runJob(job) {
  const scene = store.getScene(job.sceneId);
  const el = scene?.elements.find((e) => e.key === job.key);
  if (!el) return { ok: false, error: 'element was removed' };

  const isNew = !el.code;
  el.status = 'building';
  el.error = null;
  touch(scene);

  let best = null; // { code, res }
  let lastError = null;

  if (job.mode === 'code') {
    const res = await tryElement(scene, el, job.code);
    if (res.ok) best = { code: job.code, res };
    else lastError = res.error;
  } else {
    if (!llmEnabled()) return fail('ANTHROPIC_API_KEY не задан — генерация недоступна');
    const task = {
      mode: el.kind === 'import' ? 'import' : job.mode, key: el.key, name: el.name,
      description: el.description, code: el.code, instruction: job.instruction,
    };
    const feedback = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      let code;
      try {
        code = await generateElementCode(task, contextText(scene, el.key), feedback);
      } catch (e) {
        lastError = String(e.message || e);
        break;
      }
      let res;
      try { res = await tryElement(scene, el, code); } catch (e) { res = { ok: false, error: String(e.message || e) }; }
      if (!res.ok) {
        lastError = res.error;
        feedback.push({ code, error: res.error });
        if (feedback.length > 2) feedback.shift();
        continue;
      }
      if (!best || res.warnings.length < best.res.warnings.length) best = { code, res };
      // Clean result, or we already spent a fix-up round on lint warnings: stop.
      if (!res.warnings.length || attempt >= 2) break;
      feedback.push({ code, error: `It evaluated, but the geometry check reported:\n${res.warnings.join('\n')}\nFix these (overlap pieces of the same object, keep clear of other objects).` });
    }
  }

  if (!best) return fail(lastError || 'не удалось построить объект');

  if (el.code) el.history = [...(el.history || []), el.code].slice(-HISTORY);
  el.code = best.code;
  el.parts = best.res.parts;
  el.bbox = best.res.bbox;
  el.warnings = best.res.warnings;
  el.status = 'ok';
  el.failedCode = null;
  if (job.mode === 'improve') el.improved = (el.improved || 0) + 1;
  await rebuild(scene);
  return { ok: true, warnings: best.res.warnings, bbox: el.bbox };

  function fail(error) {
    el.error = error;
    if (isNew) {
      el.status = 'error';
      el.failedCode = job.code || null;
    } else {
      el.status = 'ok'; // keep the previous working version
    }
    touch(scene);
    return { ok: false, error };
  }
}

export async function rebuild(scene) {
  let built;
  try {
    built = await buildScene(scene);
  } catch (e) {
    console.error('rebuild failed', scene.id, e.message);
    touch(scene);
    return;
  }
  const { glb, png, info, errors } = built;
  store.writeBuild(scene.id, glb, png);
  for (const el of scene.elements) {
    if (info[el.key]) Object.assign(el, info[el.key]);
    if (errors[el.key]) el.error = errors[el.key];
  }
  scene.version = (scene.version || 0) + 1;
  touch(scene);
}

// ───────────────────────────── operations ─────────────────────────────

export const listScenes = () => store.listScenes();
export const getScene = (id) => mustScene(id);

export function createScene(name) {
  const s = store.createScene(name || 'Новая сцена');
  events.emit('list');
  return s;
}
export function renameScene(id, name) {
  const s = mustScene(id);
  s.name = String(name).slice(0, 80);
  touch(s);
  events.emit('list');
  return s;
}
export function deleteScene(id) {
  mustScene(id);
  for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].sceneId === id) jobs.splice(i, 1)[0].resolve({ ok: false, error: 'scene deleted' });
  store.deleteScene(id);
  events.emit('list');
}

function newElement(scene, { name, description, kind = 'gen', asset = null, key = null }) {
  const el = {
    key: store.makeKey(scene, name, key), name: String(name).slice(0, 60), description: description || '',
    kind, asset, code: null, status: 'queued', error: null, parts: [], bbox: null, history: [], createdAt: Date.now(),
  };
  scene.elements.push(el);
  return el;
}

export function addElements(sceneId, items) {
  const scene = mustScene(sceneId);
  const els = items.map((it) => newElement(scene, it));
  touch(scene);
  return els.map((el) => ({ key: el.key, ...enqueue({ sceneId, key: el.key, mode: 'create' }) }));
}

export function modifyElement(sceneId, key, instruction) {
  const scene = mustScene(sceneId);
  const el = mustElement(scene, key);
  if (!el.code) {
    // Never built: fold the instruction into the description and build from scratch.
    el.description = `${el.description}\n${instruction}`.trim();
    el.status = 'queued';
    touch(scene);
    return enqueue({ sceneId, key, mode: 'create' });
  }
  el.status = 'queued';
  touch(scene);
  return enqueue({ sceneId, key, mode: 'modify', instruction });
}

export function improveScene(sceneId, keys, wishes) {
  const scene = mustScene(sceneId);
  const targets = scene.elements.filter((e) => e.code && e.kind !== 'import' && (!keys?.length || keys.includes(e.key)));
  for (const el of targets) el.status = 'queued';
  touch(scene);
  return targets.map((el) => ({ key: el.key, ...enqueue({ sceneId, key: el.key, mode: 'improve', instruction: wishes }) }));
}

export async function regenerateElement(sceneId, key) {
  const scene = mustScene(sceneId);
  const el = mustElement(scene, key);
  if (el.kind === 'import') throw httpError(400, 'загруженный объект нельзя перегенерировать');
  if (el.code) el.history = [...(el.history || []), el.code].slice(-HISTORY);
  el.code = null;
  el.status = 'queued';
  await rebuild(scene);
  return enqueue({ sceneId, key, mode: 'create' });
}

/** Set code directly (no LLM). Creates the element when `key` is unknown. */
export function setElementCode(sceneId, { key, name, description, code }) {
  const scene = mustScene(sceneId);
  let el = key && scene.elements.find((e) => e.key === key);
  if (!el) {
    el = newElement(scene, { name: name || key || 'Объект', description, kind: 'code', key });
  } else if (description) el.description = description;
  el.status = 'queued';
  touch(scene);
  return { key: el.key, ...enqueue({ sceneId, key: el.key, mode: 'code', code: String(code) }) };
}

export function importObject(sceneId, { name, filename, bytes, description }) {
  const scene = mustScene(sceneId);
  const ext = path.extname(filename || '').toLowerCase();
  if (!IMPORT_EXT.includes(ext)) throw httpError(400, `поддерживаются ${IMPORT_EXT.join(', ')}`);
  if (!bytes?.length) throw httpError(400, 'пустой файл');
  const el = newElement(scene, { name: name || path.basename(filename, ext), description: description || `Загруженный файл ${filename}`, kind: 'import' });
  el.asset = `${el.key}${ext}`;
  store.saveAsset(sceneId, el.asset, bytes);
  touch(scene);
  const code = `${el.key} = load("${el.asset}") | align_z0(0) | move(0, 0, 0)`;
  return { key: el.key, ...enqueue({ sceneId, key: el.key, mode: 'code', code }) };
}

export async function removeElements(sceneId, keys) {
  const scene = mustScene(sceneId);
  const set = new Set(keys);
  for (let i = jobs.length - 1; i >= 0; i--) {
    if (jobs[i].sceneId === sceneId && set.has(jobs[i].key)) jobs.splice(i, 1)[0].resolve({ ok: false, error: 'removed' });
  }
  const removed = scene.elements.filter((e) => set.has(e.key));
  scene.elements = scene.elements.filter((e) => !set.has(e.key));
  for (const el of removed) if (el.asset) store.removeAsset(sceneId, el.asset);
  await rebuild(scene);
  events.emit('queue');
  return removed.map((e) => e.key);
}

export async function undoElement(sceneId, key) {
  const scene = mustScene(sceneId);
  const el = mustElement(scene, key);
  if (!el.history?.length) throw httpError(400, 'нет предыдущей версии');
  el.code = el.history.pop();
  el.status = 'ok';
  el.error = null;
  await rebuild(scene);
  return el;
}

export function reorderElement(sceneId, key, delta) {
  const scene = mustScene(sceneId);
  const i = scene.elements.findIndex((e) => e.key === key);
  const j = Math.max(0, Math.min(scene.elements.length - 1, i + delta));
  if (i < 0 || i === j) return;
  const [el] = scene.elements.splice(i, 1);
  scene.elements.splice(j, 0, el);
  touch(scene);
}

export function stateText(scene) {
  if (!scene.elements.length) return '(empty scene)';
  return scene.elements.map((e) => {
    const b = e.bbox ? ` bbox [${e.bbox.min.join(', ')}]..[${e.bbox.max.join(', ')}]` : '';
    return `- key=${e.key} name="${e.name}" kind=${e.kind} status=${e.status}${b}\n  ${e.description || ''}`;
  }).join('\n');
}

/** Chat with the planner: it turns the request into queued element jobs. */
export async function chat(sceneId, text, author = 'web') {
  const scene = mustScene(sceneId);
  if (!llmEnabled()) throw httpError(503, 'ANTHROPIC_API_KEY не задан на сервере');
  const history = scene.chat.filter((m) => m.role === 'user' || m.role === 'assistant');
  scene.chat.push({ role: 'user', text, ts: Date.now(), author });
  scene.thinking = true;
  touch(scene);
  const queued = [];
  try {
    const reply = await plan(history, stateText(scene), text, {
      add_elements: ({ items }) => {
        const r = addElements(sceneId, items);
        queued.push(...r.map((x) => x.key));
        return `queued: ${r.map((x) => x.key).join(', ')}`;
      },
      modify_element: ({ key, instruction }) => { modifyElement(sceneId, key, instruction); queued.push(key); return `queued change for ${key}`; },
      remove_elements: async ({ keys }) => `removed: ${(await removeElements(sceneId, keys)).join(', ') || 'nothing'}`,
      improve_scene: ({ keys, wishes }) => {
        const r = improveScene(sceneId, keys, wishes);
        queued.push(...r.map((x) => x.key));
        return `queued detail pass for: ${r.map((x) => x.key).join(', ') || 'nothing'}`;
      },
      rename_scene: ({ name }) => { renameScene(sceneId, name); return 'ok'; },
    });
    scene.chat.push({ role: 'assistant', text: reply, ts: Date.now(), queued });
    return { reply, queued };
  } catch (e) {
    scene.chat.push({ role: 'assistant', text: `⚠️ ${e.message || e}`, ts: Date.now(), error: true });
    throw e;
  } finally {
    scene.chat = scene.chat.slice(-200);
    scene.thinking = false;
    touch(scene);
  }
}

/** Resolve when the scene has no queued/running jobs (or after timeoutMs). */
export function waitIdle(sceneId, timeoutMs = 120000) {
  const busy = () => running?.sceneId === sceneId || jobs.some((j) => j.sceneId === sceneId);
  if (!busy()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => { events.off('queue', on); resolve(false); }, timeoutMs);
    function on() { if (!busy()) { clearTimeout(t); events.off('queue', on); resolve(true); } }
    events.on('queue', on);
  });
}
