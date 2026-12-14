import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { initVideo } from '/video.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function api(path, opts = {}) {
  const init = { ...opts, headers: { ...(opts.headers || {}) } };
  if (opts.json !== undefined) {
    init.body = JSON.stringify(opts.json);
    init.headers['Content-Type'] = 'application/json';
    init.method ||= 'POST';
  }
  const res = await fetch(path, init);
  if (res.status === 401 && !path.endsWith('/login')) { showLogin(); throw new Error('unauthorized'); }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}
const toast = (msg) => alert(msg);

// ───────────────────────── state ─────────────────────────
let scene = null;          // current scene object from the server
let sceneId = null;
let es = null;             // EventSource
let selectedKey = null;
const expanded = new Set();
let loadedVersion = -1;
let queue = { running: null, waiting: [] };

// ───────────────────────── login ─────────────────────────
function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  es?.close();
}
$('#login-form').onsubmit = async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  try {
    await api('/api/login', { json: { password: $('#password').value } });
    $('#password').value = '';
    start();
  } catch (err) { $('#login-error').textContent = err.message; }
};
$('#logout').onclick = async () => { await api('/api/logout', { method: 'POST' }); showLogin(); };

// ───────────────────────── viewer ─────────────────────────
const canvas = $('#canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const world = new THREE.Scene();
world.background = new THREE.Color(0x15171c);
world.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
world.environmentIntensity = 0.6;
const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
const sun = new THREE.DirectionalLight(0xfff1dd, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
world.add(sun, sun.target, new THREE.HemisphereLight(0xbfd4ff, 0x3a2a1a, 0.45));
const grid = new THREE.GridHelper(20, 20, 0x3a4050, 0x262a33);
world.add(grid);

let model = null;
let framed = false;
const loader = new GLTFLoader();

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);

function frame() {
  if (!model) return;
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return;
  const size = Math.max(box.getSize(new THREE.Vector3()).length(), 0.5);
  const center = box.getCenter(new THREE.Vector3());
  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(0.75, 0.7, 0.95).multiplyScalar(size));
  camera.near = size / 1000; camera.far = size * 30; camera.updateProjectionMatrix();
  updateSun();
}
function updateSun() {
  if (!model) return;
  const box = new THREE.Box3().setFromObject(model);
  const size = Math.max(box.getSize(new THREE.Vector3()).length(), 1);
  const center = box.getCenter(new THREE.Vector3());
  const s = sun.shadow.camera, r = size / 1.4;
  s.left = s.bottom = -r; s.right = s.top = r; s.near = 0.01; s.far = size * 5; s.updateProjectionMatrix();
  sun.position.copy(center).add(new THREE.Vector3(0.5, 0.9, 0.35).multiplyScalar(size));
  sun.target.position.copy(center);
  grid.position.y = box.min.y - 0.001;
}
$('#fit').onclick = frame;

function elementOfMesh(obj) {
  // Node names are Sculta part names: "<key>" or "<key>_<suffix>".
  for (let o = obj; o; o = o.parent) {
    const el = scene?.elements.find((e) => o.name === e.key || o.name.startsWith(e.key + '_'));
    if (el) return el.key;
  }
  return null;
}

function applyHighlight() {
  if (!model) return;
  model.traverse((o) => {
    if (!o.isMesh) return;
    const on = selectedKey && elementOfMesh(o) === selectedKey;
    for (const m of [o.material].flat()) {
      if (!m.userData.base) m.userData.base = { emissive: m.emissive?.clone(), intensity: m.emissiveIntensity };
      if (!m.emissive) continue;
      if (on) { m.emissive.set(0x3355ff); m.emissiveIntensity = 0.45; }
      else { m.emissive.copy(m.userData.base.emissive); m.emissiveIntensity = m.userData.base.intensity; }
    }
  });
}

function loadModel(version) {
  if (!sceneId) return;
  const id = sceneId;
  loader.load(`/api/scenes/${id}/scene.glb?v=${version}`, (gltf) => {
    if (id !== sceneId) return;
    if (model) world.remove(model);
    model = gltf.scene;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      // Clone so highlight edits don't bleed between parts sharing a material.
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      for (const m of [o.material].flat()) if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = 1.5;
    });
    world.add(model);
    if (!framed) { frame(); framed = true; } else updateSun();
    video.refresh(); // the script camera wins over the initial framing
    applyHighlight();
  }, undefined, () => {
    if (id !== sceneId) return;
    if (model) world.remove(model);
    model = null;
  });
}

// Click on the model selects the object.
const ray = new THREE.Raycaster();
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || !model) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObject(model, true)[0];
  select(hit ? elementOfMesh(hit.object) : null, true);
});

// ───────────────────────── video ─────────────────────────
const video = initVideo({
  world, camera, controls, renderer, canvas, grid, api, toast, download: (u) => download(u),
  getSceneId: () => sceneId, select: (k) => select(k), switchTab: (n) => switchTab(n),
});

renderer.setAnimationLoop((now) => {
  video.tick(now);
  if (video.busy()) return; // the recorder drives the renderer
  controls.update();
  renderer.render(world, camera);
});

// ───────────────────────── scenes ─────────────────────────
async function refreshList(list) {
  list ||= await api('/api/scenes');
  const sel = $('#scene-select');
  sel.replaceChildren(...list.map((s) => new Option(`${s.name} (${s.elements})`, s.id)));
  if (sceneId) sel.value = sceneId;
  return list;
}
$('#scene-select').onchange = (e) => openScene(e.target.value);
$('#scene-new').onclick = async () => {
  const name = prompt('Название сцены', 'Новая сцена');
  if (name === null) return;
  const s = await api('/api/scenes', { json: { name } });
  await refreshList();
  openScene(s.id);
};
$('#scene-rename').onclick = async () => {
  if (!scene) return;
  const name = prompt('Новое название', scene.name);
  if (!name) return;
  await api(`/api/scenes/${sceneId}`, { method: 'PATCH', json: { name } });
  refreshList();
};
$('#scene-delete').onclick = async () => {
  if (!scene || !confirm(`Удалить сцену «${scene.name}» со всеми объектами?`)) return;
  await api(`/api/scenes/${sceneId}`, { method: 'DELETE' });
  sceneId = null;
  const list = await refreshList();
  if (list[0]) openScene(list[0].id); else $('#scene-new').click();
};

function openScene(id) {
  sceneId = id;
  history.replaceState(null, '', `#${id}${currentTab === 'video' ? '/video' : ''}`);
  $('#scene-select').value = id;
  scene = null; selectedKey = null; loadedVersion = -1; framed = false;
  expanded.clear();
  if (model) { world.remove(model); model = null; }
  es?.close();
  es = new EventSource(`/api/scenes/${id}/events`);
  es.addEventListener('scene', (e) => onScene(JSON.parse(e.data)));
  es.addEventListener('queue', (e) => { queue = JSON.parse(e.data); renderQueue(); });
  es.addEventListener('list', (e) => refreshList(JSON.parse(e.data)));
  es.addEventListener('deleted', () => location.reload());
  es.onerror = () => { if (es.readyState === EventSource.CLOSED) setTimeout(() => sceneId === id && openScene(id), 3000); };
}

function onScene(s) {
  if (s.id !== sceneId) return;
  const prevChat = scene?.chat.length, prevThinking = scene?.thinking;
  scene = s;
  if (s.version !== loadedVersion) { loadedVersion = s.version; loadModel(s.version); }
  if (prevChat !== s.chat.length || prevThinking !== s.thinking) renderChat();
  renderObjects();
  renderQueue();
  video.onScene(s);
  $('#empty-hint').hidden = s.elements.length > 0;
  const opt = [...$('#scene-select').options].find((o) => o.value === s.id);
  if (opt) opt.text = `${s.name} (${s.elements.length})`;
}

function renderQueue() {
  const el = $('#queue-status');
  const MODE = { create: 'создаю', modify: 'меняю', improve: 'улучшаю', code: 'проверяю код' };
  if (queue.running) {
    const name = queue.running.sceneId === sceneId ? (scene?.elements.find((e) => e.key === queue.running.key)?.name || queue.running.key) : 'другая сцена';
    el.textContent = `${MODE[queue.running.mode] || ''}: ${name} · в очереди ${queue.waiting.length}`;
    el.classList.add('busy');
  } else {
    el.textContent = scene?.thinking ? 'планирую…' : 'очередь пуста';
    el.classList.toggle('busy', !!scene?.thinking);
  }
}

// ───────────────────────── chat ─────────────────────────
function renderChat() {
  const box = $('#messages');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.innerHTML = (scene.chat.length ? '' : `<div class="muted small">Опишите сцену или изменение. Каждый объект строится отдельно, по очереди — следите за ними во вьюере и на вкладке «Объекты».</div>`) +
    scene.chat.map((m) => `<div class="msg ${m.role}${m.error ? ' err' : ''}">${esc(m.text)}${
      m.queued?.length ? `<span class="meta">в очередь: ${m.queued.map(esc).join(', ')}</span>` : ''}${
      m.author === 'mcp' ? '<span class="meta">через MCP</span>' : ''}</div>`).join('') +
    (scene.thinking ? '<div class="msg assistant typing">думаю</div>' : '');
  if (atBottom || scene.thinking) box.scrollTop = box.scrollHeight;
}
$('#chat-form').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('#chat-input').value.trim();
  if (!text || !sceneId) return;
  $('#chat-input').value = '';
  $('#send').disabled = true;
  try { await api(`/api/scenes/${sceneId}/chat`, { json: { text } }); }
  catch (err) { if (err.message !== 'unauthorized') { $('#chat-input').value = text; } }
  finally { $('#send').disabled = false; }
};
$('#chat-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#chat-form').requestSubmit(); }
});

// ───────────────────────── objects ─────────────────────────
const STATUS = { ok: 'готов', queued: 'в очереди', building: 'строится', error: 'ошибка' };

function renderObjects() {
  $('#obj-count').textContent = scene.elements.length ? `(${scene.elements.length})` : '';
  const box = $('#objects');
  if (!scene.elements.length) { box.innerHTML = '<div class="muted small" style="padding:8px">Пока пусто.</div>'; return; }
  box.innerHTML = scene.elements.map((e) => {
    const open = expanded.has(e.key);
    const dot = e.status === 'ok' && (e.warnings?.length || e.error) ? 'warn' : e.status;
    return `<div class="obj${selectedKey === e.key ? ' selected' : ''}" data-key="${esc(e.key)}">
      <div class="obj-head" data-act="toggle">
        <span class="dot ${dot}" title="${STATUS[e.status] || e.status}"></span>
        <span class="name">${esc(e.name)}</span>
        ${e.kind === 'import' ? '<span class="badge">файл</span>' : ''}
        ${e.improved ? `<span class="badge">✨${e.improved}</span>` : ''}
        <span class="key">${esc(e.key)}</span>
      </div>
      ${open ? `<div class="obj-body">
        ${e.description ? `<div class="desc">${esc(e.description)}</div>` : ''}
        ${e.bbox ? `<div class="small muted">размер ${e.bbox.max.map((v, i) => (v - e.bbox.min[i]).toFixed(2)).join(' × ')} м</div>` : ''}
        ${e.error ? `<div class="error small">${esc(e.error)}</div>` : ''}
        ${e.warnings?.length ? `<div class="small" style="color:var(--warn)">${e.warnings.map(esc).join('<br>')}</div>` : ''}
        <div class="actions">
          <button data-act="modify">✎ Изменить</button>
          ${e.kind !== 'import' && e.code ? '<button data-act="improve">✨ Детализировать</button>' : ''}
          <button data-act="code">&lt;/&gt; Код</button>
          ${e.history?.length ? '<button data-act="undo">↶ Откат</button>' : ''}
          ${e.kind !== 'import' ? '<button data-act="regen">⟳ Заново</button>' : ''}
          <button data-act="up">↑</button><button data-act="down">↓</button>
          ${e.code ? `<select data-act="fmt"><option>glb</option><option>obj</option><option>stl</option><option>3mf</option><option>step</option><option>sculta</option></select><button data-act="export">⤓</button>` : ''}
          <button data-act="delete">✕</button>
        </div>
      </div>` : ''}
    </div>`;
  }).join('');
}

function select(key, fromViewer = false) {
  selectedKey = key;
  if (key && fromViewer) {
    expanded.add(key);
    switchTab('objects');
  }
  applyHighlight();
  if (scene) renderObjects();
  if (key && fromViewer) document.querySelector(`.obj[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest' });
}

$('#objects').addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-act]');
  const card = ev.target.closest('.obj');
  if (!btn || !card || btn.tagName === 'SELECT') return;
  const key = card.dataset.key;
  const el = scene.elements.find((e) => e.key === key);
  const base = `/api/scenes/${sceneId}/elements/${encodeURIComponent(key)}`;
  try {
    switch (btn.dataset.act) {
      case 'toggle':
        if (expanded.has(key)) expanded.delete(key); else expanded.add(key);
        select(selectedKey === key && !expanded.has(key) ? null : key);
        break;
      case 'modify': {
        const instruction = prompt(`Что изменить в «${el.name}»?`, '');
        if (instruction) await api(`${base}/modify`, { json: { instruction } });
        break;
      }
      case 'improve': await api(`${base}/improve`, { json: {} }); break;
      case 'code': openCode(el); break;
      case 'undo': await api(`${base}/undo`, { method: 'POST' }); break;
      case 'regen': if (confirm(`Сгенерировать «${el.name}» заново?`)) await api(`${base}/regenerate`, { method: 'POST' }); break;
      case 'up': await api(`${base}/move`, { json: { delta: -1 } }); break;
      case 'down': await api(`${base}/move`, { json: { delta: 1 } }); break;
      case 'export': {
        const fmt = card.querySelector('[data-act="fmt"]').value;
        download(`/api/scenes/${sceneId}/export?format=${fmt}&key=${encodeURIComponent(key)}`);
        break;
      }
      case 'delete':
        if (confirm(`Удалить «${el.name}»?`)) { await api(base, { method: 'DELETE' }); expanded.delete(key); if (selectedKey === key) select(null); }
        break;
    }
  } catch (err) { if (err.message !== 'unauthorized') toast(err.message); }
});

// Code editor
let codeKey = null;
function openCode(el) {
  codeKey = el.key;
  $('#code-title').textContent = `Код: ${el.name}`;
  $('#code-key').textContent = el.key;
  $('#code-text').value = el.code || el.failedCode || `${el.key} = box(1, 1, 1, z0=0) | mat("${el.key}", color=(0.7, 0.7, 0.7))`;
  $('#code-error').textContent = '';
  $('#code-dialog').showModal();
}
$('#code-save').onclick = async (e) => {
  e.preventDefault();
  $('#code-save').disabled = true;
  $('#code-error').textContent = 'проверяю…';
  try {
    const r = await api(`/api/scenes/${sceneId}/elements/${encodeURIComponent(codeKey)}/code`, { method: 'PUT', json: { code: $('#code-text').value } });
    if (r.ok) $('#code-dialog').close();
    else $('#code-error').textContent = r.error;
  } catch (err) { $('#code-error').textContent = err.message; }
  finally { $('#code-save').disabled = false; }
};

// ───────────────────────── toolbar ─────────────────────────
function download(url) {
  const a = document.createElement('a');
  a.href = url; a.download = '';
  document.body.append(a); a.click(); a.remove();
}
$('#export').onclick = () => sceneId && download(`/api/scenes/${sceneId}/export?format=${$('#export-format').value}`);

$('#improve').onclick = async () => {
  if (!scene?.elements.some((e) => e.code && e.kind !== 'import')) return toast('Сначала создайте объекты');
  const wishes = prompt('Улучшить все объекты по очереди. Пожелания (необязательно):', '');
  if (wishes === null) return;
  try {
    const r = await api(`/api/scenes/${sceneId}/improve`, { json: { wishes: wishes || undefined } });
    switchTab('objects');
    if (!r.queued.length) toast('Нечего улучшать');
  } catch (err) { toast(err.message); }
};

async function uploadFile(file) {
  if (!sceneId || !file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['glb', 'obj', 'stl'].includes(ext)) return toast('Поддерживаются .glb, .obj, .stl');
  const name = prompt('Название объекта', file.name.replace(/\.[^.]+$/, ''));
  if (name === null) return;
  try {
    await api(`/api/scenes/${sceneId}/upload?filename=${encodeURIComponent(file.name)}&name=${encodeURIComponent(name)}`, { method: 'POST', body: file });
    switchTab('objects');
  } catch (err) { toast(err.message); }
}
$('#upload-btn').onclick = () => $('#upload').click();
$('#upload').onchange = (e) => { uploadFile(e.target.files[0]); e.target.value = ''; };
const viewerEl = $('#viewer');
viewerEl.addEventListener('dragover', (e) => { e.preventDefault(); $('#drop-hint').hidden = false; });
viewerEl.addEventListener('dragleave', (e) => { if (!viewerEl.contains(e.relatedTarget)) $('#drop-hint').hidden = true; });
viewerEl.addEventListener('drop', (e) => { e.preventDefault(); $('#drop-hint').hidden = true; uploadFile(e.dataTransfer.files[0]); });

$('#mcp-info').onclick = () => {
  const url = `${location.origin}/mcp`;
  $('#mcp-cmd').textContent =
    `claude mcp add --transport http sculta-studio ${url} \\\n  --header "Authorization: Bearer <пароль>"\n\n` +
    `Инструменты: list_scenes, create_scene, get_scene, chat, add_objects, modify_object,\nset_object_code, improve_scene, remove_objects, undo_object, upload_object,\nexport, render, queue_status, sculta_spec\nВидео: get_video, add_character, remove_character, set_video_script,\nauto_video_script, generate_video_script, delete_video\n\nТекущая сцена: ${sceneId || '—'}`;
  $('#mcp-dialog').showModal();
};

let currentTab = 'chat';
function switchTab(name) {
  currentTab = name;
  video.setActive(name === 'video');
  if (sceneId) history.replaceState(null, '', `#${sceneId}${name === 'video' ? '/video' : ''}`);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });

// Links like #<scene>/video (from MCP) also work on an open page.
window.addEventListener('hashchange', () => {
  const [id, tab] = location.hash.slice(1).split('/');
  if (tab === 'video') switchTab('video');
  if (id && id !== sceneId && [...$('#scene-select').options].some((o) => o.value === id)) openScene(id);
});

// ───────────────────────── boot ─────────────────────────
async function start() {
  let list;
  try { list = await refreshList(); } catch { return; }
  $('#login').hidden = true;
  $('#app').hidden = false;
  resize();
  const [fromHash, tab] = location.hash.slice(1).split('/');
  if (tab === 'video') switchTab('video');
  if (list.some((s) => s.id === fromHash)) openScene(fromHash);
  else if (list[0]) openScene(list[0].id);
  else {
    const s = await api('/api/scenes', { json: { name: 'Первая сцена' } });
    await refreshList();
    openScene(s.id);
  }
}
start();
