// Async facade over engine-worker.js with a per-call timeout. A call that times out
// terminates the worker (WASM cannot be interrupted otherwise); the next call respawns it.
import { Worker } from 'node:worker_threads';

const TIMEOUT_MS = Number(process.env.SCULTA_TIMEOUT_MS || 30000);
let worker = null;
let seq = 0;
const pending = new Map();

function failAll(err) {
  for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(err); }
  pending.clear();
}

function spawn() {
  const w = new Worker(new URL('./engine-worker.js', import.meta.url));
  w.on('message', ({ id, ok, result, error }) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    clearTimeout(p.timer);
    if (ok) p.resolve(result); else p.reject(new Error(error));
  });
  w.on('error', (e) => { if (worker === w) worker = null; failAll(e); });
  w.on('exit', () => { if (worker === w) { worker = null; failAll(new Error('Sculta worker exited')); } });
  return w;
}

function run(op, ...args) {
  worker ||= spawn();
  const w = worker;
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Sculta did not finish in ${TIMEOUT_MS / 1000} s — the geometry is too heavy (fewer segments/array copies/subsurf levels)`));
      if (worker === w) worker = null;
      w.terminate();
      failAll(new Error('Sculta worker restarted after a timeout'));
    }, TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    w.postMessage({ id, op, args });
  });
}

// Buffers arrive from the worker as plain Uint8Arrays.
const buf = (u8) => (u8 ? Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength) : null);

export const tryElement = (scene, el, code) => run('tryElement', scene, el, code);
export const exportBytes = async (scene, format, key, view) => buf(await run('exportBytes', scene, format, key, view));
export async function buildScene(scene) {
  const r = await run('buildScene', scene);
  return { ...r, glb: buf(r.glb), png: buf(r.png) };
}
