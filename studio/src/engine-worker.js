// Runs Sculta in a worker thread so a runaway script cannot freeze the HTTP server.
import { parentPort } from 'node:worker_threads';
import { tryElement, buildScene, exportBytes } from './engine.js';

const ops = { tryElement, buildScene, exportBytes };

parentPort.on('message', ({ id, op, args }) => {
  try {
    parentPort.postMessage({ id, ok: true, result: ops[op](...args) });
  } catch (e) {
    parentPort.postMessage({ id, ok: false, error: String(e?.message || e) });
  }
});
