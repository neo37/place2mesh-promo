import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as studio from './studio.js';
import * as store from './store.js';
import { mimeOf, EXPORT_FORMATS } from './engine.js';
import { exportBytes } from './engine-pool.js';
import { getUsage, llmEnabled, MODEL } from './llm.js';
import { mcpHandler } from './mcp.js';
import * as video from './video.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const PASSWORD = process.env.APP_PASSWORD || '';
if (PASSWORD.length < 6 || PASSWORD === 'change-me') {
  console.error('APP_PASSWORD is not set (min 6 chars). Put it in .env.');
  process.exit(1);
}
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');

// Secret for cookies and signed download links; persisted so logins survive restarts.
const secretFile = path.join(store.DATA, 'secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const SECRET = process.env.SESSION_SECRET || fs.readFileSync(secretFile, 'utf8').trim();

const hmac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const sessionToken = () => hmac(`session:${PASSWORD}`); // changing the password logs everyone out

function signPath(p, ttlSec = 86400) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return `${p}${p.includes('?') ? '&' : '?'}exp=${exp}&sig=${hmac(`${p}|${exp}`)}`;
}
function checkSigned(req) {
  const { exp, sig } = req.query;
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  const u = new URL(req.originalUrl, 'http://x');
  u.searchParams.delete('exp');
  u.searchParams.delete('sig');
  return safeEq(String(sig), hmac(`${u.pathname}${u.search}|${exp}`));
}
const baseUrl = (req) => PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
const linkFor = (req, p, signed) => baseUrl(req) + (signed ? signPath(p) : p);

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function authed(req) {
  const c = cookies(req).s3d;
  if (c && safeEq(c, sessionToken())) return true;
  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return bearer && safeEq(bearer, PASSWORD);
}

// Recover from a restart: rebuild interrupted jobs.
for (const { id } of store.listScenes()) {
  const scene = store.getScene(id);
  let touched = false;
  for (const el of scene.elements) {
    if (el.status === 'queued' || el.status === 'building') {
      touched = true;
      if (el.code) el.status = 'ok';
      else { el.status = 'error'; el.error = 'прервано перезапуском сервера — нажмите ⟳'; }
    }
  }
  scene.thinking = false;
  if (touched) store.saveScene(scene);
}

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

app.get('/health', (req, res) => res.json({ ok: true }));

// ── login ──
const failures = new Map();
app.post('/api/login', express.json(), async (req, res) => {
  const ip = req.ip;
  const f = failures.get(ip) || { n: 0, t: 0 };
  if (f.n >= 10 && Date.now() - f.t < 10 * 60_000) return res.status(429).json({ error: 'слишком много попыток, подождите 10 минут' });
  if (!safeEq(String(req.body?.password || ''), PASSWORD)) {
    failures.set(ip, { n: f.n + 1, t: Date.now() });
    await new Promise((r) => setTimeout(r, 600));
    return res.status(401).json({ error: 'неверный пароль' });
  }
  failures.delete(ip);
  const secure = req.secure ? '; Secure' : '';
  res.set('Set-Cookie', `s3d=${sessionToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure}`);
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => {
  res.set('Set-Cookie', 's3d=; Path=/; Max-Age=0').json({ ok: true });
});

// ── MCP (Bearer <password>) ──
app.all('/mcp', express.json({ limit: '60mb' }), (req, res, next) => {
  if (!authed(req)) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'unauthorized' });
  next();
}, mcpHandler(linkFor));

// ── API auth (cookie, bearer, or signed link for downloads) ──
app.use('/api', (req, res, next) => {
  if (authed(req) || (req.method === 'GET' && checkSigned(req))) return next();
  res.status(401).json({ error: 'unauthorized' });
});

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  if (!e.status) console.error(e);
  res.status(e.status || 500).json({ error: String(e.message || e) });
});
const json = express.json({ limit: '2mb' });

app.get('/api/status', (req, res) => res.json({ ok: true, model: MODEL, llm: llmEnabled(), queue: studio.queueState(), usage: getUsage() }));
app.get('/api/scenes', (req, res) => res.json(studio.listScenes()));
app.post('/api/scenes', json, wrap((req, res) => res.json(studio.createScene(req.body?.name))));
app.get('/api/scenes/:id', wrap((req, res) => res.json(studio.getScene(req.params.id))));
app.patch('/api/scenes/:id', json, wrap((req, res) => res.json(studio.renameScene(req.params.id, req.body.name))));
app.delete('/api/scenes/:id', wrap((req, res) => { studio.deleteScene(req.params.id); res.json({ ok: true }); }));

app.post('/api/scenes/:id/chat', json, wrap(async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: 'пустое сообщение' });
  res.json(await studio.chat(req.params.id, text.slice(0, 4000)));
}));
app.post('/api/scenes/:id/improve', json, wrap((req, res) => {
  const r = studio.improveScene(req.params.id, req.body?.keys, req.body?.wishes);
  res.json({ queued: r.map((x) => x.key) });
}));
app.post('/api/scenes/:id/elements', json, wrap((req, res) => {
  const { name, description } = req.body || {};
  if (!name) return res.status(400).json({ error: 'нужно имя' });
  res.json({ queued: studio.addElements(req.params.id, [{ name, description }]).map((x) => x.key) });
}));
app.post('/api/scenes/:id/elements/:key/modify', json, wrap((req, res) => {
  studio.modifyElement(req.params.id, req.params.key, String(req.body?.instruction || ''));
  res.json({ ok: true });
}));
app.put('/api/scenes/:id/elements/:key/code', json, wrap(async (req, res) => {
  const r = studio.setElementCode(req.params.id, { key: req.params.key, code: String(req.body?.code || '') });
  res.json(await r.done);
}));
app.post('/api/scenes/:id/elements/:key/undo', wrap(async (req, res) => { await studio.undoElement(req.params.id, req.params.key); res.json({ ok: true }); }));
app.post('/api/scenes/:id/elements/:key/regenerate', wrap(async (req, res) => { await studio.regenerateElement(req.params.id, req.params.key); res.json({ ok: true }); }));
app.post('/api/scenes/:id/elements/:key/improve', json, wrap((req, res) => {
  studio.improveScene(req.params.id, [req.params.key], req.body?.wishes);
  res.json({ ok: true });
}));
app.post('/api/scenes/:id/elements/:key/move', json, wrap((req, res) => {
  studio.reorderElement(req.params.id, req.params.key, Number(req.body?.delta) || 0);
  res.json({ ok: true });
}));
app.delete('/api/scenes/:id/elements/:key', wrap(async (req, res) => res.json({ removed: await studio.removeElements(req.params.id, [req.params.key]) })));

app.post('/api/scenes/:id/upload', express.raw({ type: () => true, limit: '60mb' }), wrap((req, res) => {
  const filename = String(req.query.filename || '');
  const r = studio.importObject(req.params.id, { filename, name: req.query.name ? String(req.query.name) : undefined, bytes: req.body });
  res.json({ key: r.key });
}));

// ── video: characters, script, recorded videos ──
app.post('/api/scenes/:id/characters', express.raw({ type: () => true, limit: '100mb' }), wrap((req, res) => {
  if (req.query.builtin) return res.json(video.addCharacter(req.params.id, { builtin: String(req.query.builtin), name: req.query.name ? String(req.query.name) : undefined }));
  res.json(video.addCharacter(req.params.id, { filename: String(req.query.filename || ''), name: req.query.name ? String(req.query.name) : undefined, bytes: req.body }));
}));
app.get('/api/scenes/:id/characters/:key/model.glb', wrap((req, res) => {
  res.set('Cache-Control', 'private, max-age=31536000, immutable').type('model/gltf-binary').sendFile(video.characterFile(req.params.id, req.params.key));
}));
app.patch('/api/scenes/:id/characters/:key', json, wrap((req, res) => res.json(video.renameCharacter(req.params.id, req.params.key, String(req.body?.name || '')))));
app.delete('/api/scenes/:id/characters/:key', wrap((req, res) => { video.removeCharacter(req.params.id, req.params.key); res.json({ ok: true }); }));
app.put('/api/scenes/:id/video/script', json, wrap((req, res) => res.json(video.setScript(req.params.id, req.body?.script))));
app.post('/api/scenes/:id/video/auto', wrap((req, res) => res.json(video.autoScriptFor(req.params.id))));
app.post('/api/scenes/:id/video/undo', wrap((req, res) => res.json(video.undoScript(req.params.id))));
app.post('/api/scenes/:id/video/generate', json, wrap(async (req, res) => res.json(await video.generateScript(req.params.id, String(req.body?.prompt || '').slice(0, 4000)))));
app.get('/api/video/spec', (req, res) => res.type('text').send(video.SCRIPT_DOC));
app.post('/api/scenes/:id/videos', express.raw({ type: () => true, limit: '1gb' }), wrap((req, res) => {
  res.json(video.addVideo(req.params.id, { bytes: req.body, type: req.get('content-type'), meta: req.query }));
}));
app.get('/api/scenes/:id/videos/:vid/link', wrap((req, res) => {
  video.videoFile(req.params.id, req.params.vid);
  res.json({ url: linkFor(req, `/api/scenes/${req.params.id}/videos/${req.params.vid}`, true) });
}));
app.get('/api/scenes/:id/videos/:vid', wrap((req, res) => {
  const { v, file } = video.videoFile(req.params.id, req.params.vid);
  if (req.query.download) {
    const name = `${(v.title || 'video').replace(/[^\p{L}\p{N}_-]+/gu, '_')}.${v.file.split('.').pop()}`;
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  }
  res.type(v.type).sendFile(file);
}));
app.delete('/api/scenes/:id/videos/:vid', wrap((req, res) => { video.removeVideo(req.params.id, req.params.vid); res.json({ ok: true }); }));

app.get('/api/scenes/:id/scene.glb', wrap((req, res) => {
  studio.getScene(req.params.id);
  const f = store.buildFile(req.params.id, 'scene.glb');
  if (!f) return res.status(404).json({ error: 'сцена пуста' });
  res.set('Cache-Control', 'no-store').type('model/gltf-binary').sendFile(f);
}));
app.get('/api/scenes/:id/preview.png', wrap((req, res) => {
  const f = store.buildFile(req.params.id, 'preview.png');
  if (!f) return res.status(404).end();
  res.set('Cache-Control', 'no-store').type('png').sendFile(f);
}));
app.get('/api/scenes/:id/export', wrap(async (req, res) => {
  const scene = studio.getScene(req.params.id);
  const format = String(req.query.format || 'glb');
  const key = req.query.key ? String(req.query.key) : undefined;
  if (![...EXPORT_FORMATS, 'sculta', 'png'].includes(format)) return res.status(400).json({ error: 'unknown format' });
  let bytes;
  try { bytes = await exportBytes(scene, format, key, String(req.query.view || 'iso')); } catch (e) { return res.status(400).json({ error: String(e.message || e) }); }
  const base = (key || scene.name).replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'scene';
  const ext = format === 'sculta' ? 'sculta' : format;
  res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${base}.${ext}`)}`).type(mimeOf(format)).send(bytes);
}));
app.get('/api/scenes/:id/link', wrap((req, res) => {
  studio.getScene(req.params.id);
  const qs = new URLSearchParams({ format: String(req.query.format || 'glb'), ...(req.query.key ? { key: String(req.query.key) } : {}) });
  res.json({ url: linkFor(req, `/api/scenes/${req.params.id}/export?${qs}`, true) });
}));

// ── live updates (SSE) ──
app.get('/api/scenes/:id/events', wrap((req, res) => {
  const id = req.params.id;
  studio.getScene(id);
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
  res.flushHeaders();
  const send = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
  let pending = null;
  const onScene = (sid) => {
    if (sid !== id || pending) return;
    pending = setTimeout(() => {
      pending = null;
      const s = store.getScene(id);
      if (s) send('scene', s); else send('deleted', { id });
    }, 80);
  };
  const onQueue = () => send('queue', studio.queueState());
  const onList = () => send('list', studio.listScenes());
  studio.events.on('scene', onScene);
  studio.events.on('queue', onQueue);
  studio.events.on('list', onList);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  send('scene', store.getScene(id));
  onQueue();
  req.on('close', () => {
    clearInterval(ping);
    clearTimeout(pending);
    studio.events.off('scene', onScene);
    studio.events.off('queue', onQueue);
    studio.events.off('list', onList);
  });
}));

// ── static: UI + three.js ──
app.use('/vendor/mediabunny', express.static(path.resolve(here, '../node_modules/mediabunny/dist/bundles'), { maxAge: '7d' }));
app.use('/vendor/three', express.static(path.resolve(here, '../node_modules/three'), { maxAge: '7d' }));
app.use(express.static(path.resolve(here, '../public')));

app.listen(PORT, () => {
  console.log(`sculta-studio on :${PORT} (model ${MODEL}, llm ${llmEnabled() ? 'on' : 'OFF — set ANTHROPIC_API_KEY'})`);
});
