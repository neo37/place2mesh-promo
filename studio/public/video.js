// Video tab: rigged characters, shot script, preview player and MP4/WebM recording in the browser.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createTimeline, matchClip, idleClip, IDLE } from '/timeline.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtT = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const mb = (n) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} МБ`;

// Sculta (Z up) → three (Y up): (x, y, z) → (x, z, -y).
const toThree = (p) => new THREE.Vector3(p[0], p[2] ?? 0, -p[1]);
const yawToThree = (deg) => { const r = (deg * Math.PI) / 180; return Math.atan2(Math.cos(r), -Math.sin(r)); };

const loader = new GLTFLoader()
  .setDRACOLoader(new DRACOLoader().setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/'))
  .setMeshoptDecoder(MeshoptDecoder);

/**
 * @param app { world, camera, controls, renderer, canvas, grid, api, toast, getScene, getSceneId, select, switchTab }
 */
export function initVideo(app) {
  const { world, camera, controls, renderer, canvas } = app;
  const group = new THREE.Group();
  group.name = '__actors';
  world.add(group);

  const chars = new Map();   // key → { file, promise, data: { scene, clips, height, minY }, error }
  let actors = new Map();    // actor id → { outer, inner, mixer, actions, clipNames, data, character, eye }
  let actorsSig = '';
  let script = null, timeline = null, timelineSig = '';
  let t = 0, playing = false, lastNow = 0;
  let active = false;        // video tab is open
  let camOn = true;          // follow the script's camera
  let preview = null;        // { character, clip, start } — clip preview from a chip
  let recording = null;      // { cancel }
  let scene = null;

  // ───────────── characters ─────────────
  function loadCharacter(ch) {
    const sid = app.getSceneId();
    let c = chars.get(ch.key);
    if (c && c.file === ch.file) return c.promise;
    c = { file: ch.file, data: null, error: null };
    c.promise = loader.loadAsync(`/api/scenes/${sid}/characters/${encodeURIComponent(ch.key)}/model.glb?f=${encodeURIComponent(ch.file)}`)
      .then((gltf) => { c.data = prepare(gltf); renderCharacters(); return c.data; })
      .catch((e) => { c.error = String(e.message || e); renderCharacters(); throw e; });
    chars.set(ch.key, c);
    return c.promise;
  }

  function prepare(gltf) {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    // Root bone = a bone whose parent is not a bone; clips play "in place" (horizontal root motion removed).
    let rootBone = null;
    root.traverse((o) => { if (!rootBone && o.isBone && !o.parent?.isBone) rootBone = o; });
    const clips = gltf.animations.map((clip) => {
      const c = clip.clone();
      if (rootBone) {
        const parentInv = new THREE.Matrix4().copy(rootBone.parent.matrixWorld).invert();
        const up = new THREE.Vector3(0, 1, 0).transformDirection(parentInv).normalize();
        for (const tr of c.tracks) {
          if (!tr.name.endsWith('.position') || tr.name.slice(0, -9).split('/').pop() !== rootBone.name) continue;
          const v = tr.values, p0 = new THREE.Vector3(v[0], v[1], v[2]), p = new THREE.Vector3();
          for (let i = 0; i < v.length; i += 3) {
            const along = p.set(v[i], v[i + 1], v[i + 2]).sub(p0).dot(up); // keep only the vertical part
            p.copy(up).multiplyScalar(along).add(p0);
            v[i] = p.x; v[i + 1] = p.y; v[i + 2] = p.z;
          }
        }
      }
      return c;
    });
    // Skinned bounds need posed bone matrices; measure in the bind pose.
    root.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.pose(); o.skeleton.update(); } });
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    const height = Math.max(box.max.y - box.min.y, 0.01);
    return { scene: root, clips, height, minY: box.min.y };
  }

  function buildActors() {
    const list = script?.actors || [];
    const sig = JSON.stringify(list.map((a) => [a.id, a.character, a.height, chars.get(a.character)?.file, !!chars.get(a.character)?.data]));
    if (sig === actorsSig) return;
    actorsSig = sig;
    for (const a of actors.values()) { a.mixer.stopAllAction(); group.remove(a.outer); }
    actors = new Map();
    for (const a of list) {
      const data = chars.get(a.character)?.data;
      if (!data) continue;
      const inner = SkeletonUtils.clone(data.scene);
      inner.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
      });
      const natural = data.height;
      const k = a.height ? a.height / natural : natural < 0.3 || natural > 3.5 ? 1.75 / natural : 1;
      inner.scale.multiplyScalar(k);
      inner.position.y = -data.minY * k;
      const outer = new THREE.Group();
      outer.name = `actor:${a.id}`;
      outer.add(inner);
      group.add(outer);
      const mixer = new THREE.AnimationMixer(inner);
      const actions = new Map();
      for (const clip of data.clips) {
        const act = mixer.clipAction(clip);
        act.enabled = false;
        act.play();
        actions.set(clip.name, act);
      }
      actors.set(a.id, { outer, inner, mixer, actions, clipNames: data.clips.map((c) => c.name), character: a.character, eye: natural * k * 0.93 });
    }
    applyAt(t);
  }

  function resolveClip(actor, name) {
    if (!actor.clipNames.length) return null;
    if (!name || name === IDLE) return idleClip(actor.clipNames);
    return matchClip(actor.clipNames, name) || idleClip(actor.clipNames);
  }

  // ───────────── evaluation ─────────────
  const elementCenter = (key) => {
    const e = scene?.elements.find((x) => x.key === key);
    if (!e?.bbox) return null;
    return e.bbox.min.map((v, i) => (v + e.bbox.max[i]) / 2);
  };

  function rebuildTimeline() {
    const sig = JSON.stringify([script, scene?.version]);
    if (sig === timelineSig) return;
    timelineSig = sig;
    timeline = script ? createTimeline(script, { elementCenter, actorHeight: (id) => actors.get(id)?.eye }) : null;
    t = Math.min(t, script?.duration || 0);
  }

  function applyAt(time, withCamera = active && camOn, cam = camera) {
    if (!timeline) return;
    const st = timeline.at(time);
    for (const [id, a] of actors) {
      const s = st.actors[id];
      if (!s) continue;
      a.outer.position.copy(toThree(s.pos));
      a.outer.rotation.y = yawToThree(s.yaw);
      let clips = s.clips;
      if (preview && preview.character === a.character && !recording) clips = [{ clip: preview.clip, time: (performance.now() - preview.start) / 1000, weight: 1 }];
      for (const act of a.actions.values()) { act.enabled = false; act.setEffectiveWeight(0); }
      const weights = new Map();
      for (const c of clips) {
        const name = resolveClip(a, c.clip);
        if (!name) continue;
        const act = a.actions.get(name);
        const prev = weights.get(name);
        weights.set(name, (prev || 0) + c.weight);
        if (prev !== undefined) continue; // the same clip twice: keep the newest phase
        const dur = Math.max(act.getClip().duration, 1e-3);
        act.enabled = true;
        act.loop = c.once ? THREE.LoopOnce : THREE.LoopRepeat;
        act.clampWhenFinished = !!c.once;
        act.time = c.once ? Math.min(c.time, dur - 1e-4) : c.time % dur;
        act.paused = false;
      }
      for (const [name, w] of weights) a.actions.get(name).setEffectiveWeight(Math.min(1, w));
      a.mixer.update(0);
    }
    if (withCamera && st.camera) {
      cam.position.copy(toThree(st.camera.pos));
      const look = toThree(st.camera.look);
      cam.lookAt(look);
      if (cam === camera) controls.target.copy(look);
      // The preview keeps the video's framing: widen the view when the video is wider than the viewer.
      const size = script.size || [1280, 720];
      const va = size[0] / size[1], ca = cam.aspect, fov = st.camera.fov;
      cam.fov = cam === camera && va > ca ? (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (va / ca)) * 180) / Math.PI : fov;
      cam.updateProjectionMatrix();
    }
  }

  // ───────────── main-loop hook ─────────────
  function tick(now) {
    const dt = lastNow ? Math.min((now - lastNow) / 1000, 0.1) : 0;
    lastNow = now;
    if (recording || !timeline) return;
    if (playing) {
      t += dt;
      if (t >= script.duration) { t = script.duration; playing = false; renderPlayer(); }
    }
    if (playing || preview || dirty) applyAt(t);
    dirty = false;
    if (playing) updatePlayerTime();
    controls.enabled = !(active && camOn && script?.camera?.length);
  }
  let dirty = true;

  // ───────────── UI: player bar ─────────────
  const pl = {
    bar: $('#player'), play: $('#pl-play'), seek: $('#pl-seek'), time: $('#pl-time'), cam: $('#pl-cam'), rec: $('#pl-rec'), guide: $('#frame-guide'),
  };
  function updatePlayerTime() {
    const d = script?.duration || 0;
    pl.time.textContent = `${fmtT(t)} / ${fmtT(d)}`;
    if (document.activeElement !== pl.seek) pl.seek.value = d ? Math.round((t / d) * 1000) : 0;
    highlightBeat();
  }
  function renderPlayer() {
    pl.bar.hidden = !active;
    pl.play.textContent = playing ? '⏸' : '▶';
    pl.play.disabled = !script;
    pl.cam.classList.toggle('on', camOn);
    pl.cam.title = camOn ? 'Камера сценария (нажмите для свободной)' : 'Свободная камера (нажмите для камеры сценария)';
    pl.rec.disabled = !script || !actors.size;
    updatePlayerTime();
    updateGuide();
  }
  function updateGuide() {
    const show = active && camOn && !!script?.camera?.length;
    pl.guide.hidden = !show;
    if (!show) return;
    const box = canvas.parentElement.getBoundingClientRect();
    const [w, h] = script.size || [1280, 720];
    const va = w / h, ca = box.width / box.height;
    const gw = va <= ca ? box.height * va : box.width, gh = va <= ca ? box.height : box.width / va;
    Object.assign(pl.guide.style, { width: `${gw}px`, height: `${gh}px`, left: `${(box.width - gw) / 2}px`, top: `${(box.height - gh) / 2}px` });
  }
  new ResizeObserver(() => { updateGuide(); dirty = true; }).observe(canvas.parentElement);

  function setPlaying(on) {
    if (!script) return;
    if (on && t >= script.duration - 1e-3) t = 0;
    playing = on;
    preview = null;
    renderPlayer();
    renderCharacters();
  }
  pl.play.onclick = () => setPlaying(!playing);
  pl.seek.oninput = () => { t = (Number(pl.seek.value) / 1000) * (script?.duration || 0); preview = null; dirty = true; updatePlayerTime(); };
  pl.cam.onclick = () => { camOn = !camOn; if (!camOn) { camera.fov = 45; camera.updateProjectionMatrix(); } dirty = true; renderPlayer(); };
  pl.rec.onclick = () => record();
  document.addEventListener('keydown', (e) => {
    if (!active || e.code !== 'Space' || e.target.closest('input, textarea, select, button, dialog')) return;
    e.preventDefault();
    setPlaying(!playing);
  });

  // ───────────── UI: characters ─────────────
  function renderCharacters() {
    const box = $('#characters');
    const list = scene?.characters || [];
    $('#char-count').textContent = list.length ? `(${list.length})` : '';
    if (!list.length) { box.innerHTML = '<div class="muted small">Персонажей пока нет. Загрузите GLB со скелетом или добавьте манекен, чтобы попробовать.</div>'; return; }
    box.innerHTML = list.map((ch) => {
      const c = chars.get(ch.key);
      const state = c?.error ? `<span class="error small">не загрузился: ${esc(c.error)}</span>` : !c?.data ? '<span class="muted small">загружается…</span>' : '';
      const inScript = script?.actors.some((a) => a.character === ch.key);
      return `<div class="char" data-key="${esc(ch.key)}">
        <div class="char-head">
          <span class="name">${esc(ch.name)}</span>
          <span class="key">${esc(ch.key)}</span>
          <button data-act="rename" title="Переименовать">✎</button>
          <button data-act="delete" title="Удалить">✕</button>
        </div>
        <div class="small muted">${ch.bones} костей · ${ch.clips.length} движений · ${mb(ch.size)}${inScript ? '' : ' · <span style="color:var(--warn)">нет в сценарии</span>'}</div>
        ${state}
        <div class="chips">${ch.clips.map((cl) => `<button class="chip${preview?.character === ch.key && preview.clip === cl.name ? ' on' : ''}" data-act="clip" data-clip="${esc(cl.name)}" title="${cl.duration} с — нажмите, чтобы посмотреть">${esc(cl.name)}</button>`).join('') || '<span class="muted small">в файле нет анимаций</span>'}</div>
      </div>`;
    }).join('');
  }
  $('#characters').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('.char');
    if (!btn || !card) return;
    const key = card.dataset.key;
    const ch = scene.characters.find((c) => c.key === key);
    const base = `/api/scenes/${app.getSceneId()}/characters/${encodeURIComponent(key)}`;
    try {
      if (btn.dataset.act === 'clip') {
        const clip = btn.dataset.clip;
        if (!script?.actors.some((a) => a.character === key)) return app.toast('Этого персонажа нет в сценарии — нажмите «Авто» или напишите сценарий');
        preview = preview?.character === key && preview.clip === clip ? null : { character: key, clip, start: performance.now() };
        playing = false;
        renderPlayer();
        renderCharacters();
        dirty = true;
      } else if (btn.dataset.act === 'rename') {
        const name = prompt('Имя персонажа', ch.name);
        if (name) await app.api(base, { method: 'PATCH', json: { name } });
      } else if (btn.dataset.act === 'delete') {
        if (confirm(`Удалить персонажа «${ch.name}»? Его действия уйдут из сценария.`)) await app.api(base, { method: 'DELETE' });
      }
    } catch (err) { if (err.message !== 'unauthorized') app.toast(err.message); }
  });

  async function uploadCharacter(file) {
    if (!file) return;
    if (!/\.glb$/i.test(file.name)) return app.toast('Нужен .glb со скелетом. FBX и glTF можно сконвертировать в GLB в Blender (File → Export → glTF Binary).');
    const name = prompt('Имя персонажа', file.name.replace(/\.[^.]+$/, ''));
    if (name === null) return;
    const btn = $('#char-upload');
    btn.disabled = true; btn.textContent = 'загружаю…';
    try {
      await app.api(`/api/scenes/${app.getSceneId()}/characters?filename=${encodeURIComponent(file.name)}&name=${encodeURIComponent(name)}`, { method: 'POST', body: file });
    } catch (err) { if (err.message !== 'unauthorized') app.toast(err.message); }
    finally { btn.disabled = false; btn.textContent = '⤒ Загрузить GLB'; }
  }
  $('#char-upload').onclick = () => $('#char-file').click();
  $('#char-file').onchange = (e) => { uploadCharacter(e.target.files[0]); e.target.value = ''; };
  $('#char-mannequin').onclick = async () => {
    try { await app.api(`/api/scenes/${app.getSceneId()}/characters?builtin=mannequin`, { method: 'POST' }); }
    catch (err) { if (err.message !== 'unauthorized') app.toast(err.message); }
  };

  // ───────────── UI: script ─────────────
  const SOURCE = { auto: 'авто', llm: 'модель', manual: 'вручную', mcp: 'MCP', undo: 'откат' };
  function renderScript() {
    const v = scene?.video;
    $('#script-source').textContent = v?.script ? SOURCE[v.source] || v.source || '' : '';
    $('#script-source').hidden = !v?.script;
    $('#script-undo').disabled = !v?.prev;
    $('#script-gen').disabled = !!v?.generating;
    $('#script-gen').textContent = v?.generating ? 'пишу сценарий…' : '✨ Написать сценарий';
    $('#script-warn').innerHTML = (v?.warnings || []).map((w) => `<div>⚠ ${esc(w)}</div>`).join('');
    const box = $('#beats');
    if (!script) { box.innerHTML = '<div class="muted small">Сценария нет. Добавьте персонажа — появится автосценарий, или опишите ролик словами.</div>'; return; }
    const beats = [];
    for (const a of script.actors) {
      for (const act of a.actions) {
        const what = [act.clip === IDLE ? 'стоит' : act.clip || '', act.to ? `→ (${act.to.slice(0, 2).map((n) => n.toFixed(1)).join(', ')})` : '', act.at ? `в (${act.at.slice(0, 2).map((n) => n.toFixed(1)).join(', ')})` : '', act.face != null ? `смотрит: ${Array.isArray(act.face) ? 'в точку' : act.face}` : ''].filter(Boolean).join(' ');
        beats.push({ t: act.t, who: a.id, what, kind: 'actor' });
      }
    }
    for (const k of script.camera) {
      const what = k.follow ? `следует за ${k.follow}` : `${k.cut ? 'склейка' : 'камера'} → ${typeof k.look === 'string' ? k.look : 'точка'}`;
      beats.push({ t: k.t, who: '🎥', what, kind: 'cam' });
    }
    beats.sort((a, b) => a.t - b.t);
    box.innerHTML = `<div class="small muted">${esc(script.title || 'Без названия')} · ${script.duration} с · ${script.size.join('×')} · ${script.fps} fps</div>` +
      beats.map((b) => `<div class="beat ${b.kind}" data-t="${b.t}"><span class="bt">${fmtT(b.t)}</span><span class="bw">${esc(b.who)}</span><span class="bd">${esc(b.what)}</span></div>`).join('');
    highlightBeat();
  }
  let lastBeat = null;
  function highlightBeat() {
    const rows = [...document.querySelectorAll('#beats .beat')];
    let cur = null;
    for (const r of rows) if (Number(r.dataset.t) <= t + 1e-6) cur = r;
    if (cur === lastBeat) return;
    lastBeat?.classList.remove('now');
    cur?.classList.add('now');
    lastBeat = cur;
  }
  $('#beats').addEventListener('click', (e) => {
    const row = e.target.closest('.beat');
    if (!row) return;
    t = Number(row.dataset.t);
    preview = null;
    dirty = true;
    updatePlayerTime();
  });

  const call = async (fn) => { try { return await fn(); } catch (err) { if (err.message !== 'unauthorized') app.toast(err.message); } };
  $('#script-gen').onclick = () => call(async () => {
    const prompt = $('#script-prompt').value.trim();
    if (!scene?.characters?.length) return app.toast('Сначала добавьте персонажа');
    await app.api(`/api/scenes/${app.getSceneId()}/video/generate`, { json: { prompt } });
    t = 0;
  });
  $('#script-prompt').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#script-gen').click(); }
  });
  $('#script-auto').onclick = () => call(async () => { await app.api(`/api/scenes/${app.getSceneId()}/video/auto`, { method: 'POST' }); t = 0; });
  $('#script-undo').onclick = () => call(() => app.api(`/api/scenes/${app.getSceneId()}/video/undo`, { method: 'POST' }));
  $('#script-edit').onclick = async () => {
    $('#script-text').value = JSON.stringify(script || { duration: 10, actors: [], camera: [] }, null, 2);
    $('#script-error').textContent = '';
    if (!$('#script-spec').textContent) $('#script-spec').textContent = await fetch('/api/video/spec').then((r) => r.text()).catch(() => '');
    $('#script-dialog').showModal();
  };
  $('#script-save').onclick = async (e) => {
    e.preventDefault();
    let body;
    try { body = JSON.parse($('#script-text').value); } catch (err) { $('#script-error').textContent = `JSON: ${err.message}`; return; }
    try {
      await app.api(`/api/scenes/${app.getSceneId()}/video/script`, { method: 'PUT', json: { script: body } });
      $('#script-dialog').close();
    } catch (err) { $('#script-error').textContent = err.message; }
  };

  // ───────────── recording ─────────────
  function recSettings() {
    const [w, h] = $('#rec-size').value === 'script' ? script.size : $('#rec-size').value.split('x').map(Number);
    const fps = $('#rec-fps').value === 'script' ? script.fps : Number($('#rec-fps').value);
    return { w, h, fps, quality: $('#rec-quality').value };
  }

  async function record(hw = 'no-preference') {
    if (recording || !script) return;
    if (!actors.size && !(script.actors || []).length) return app.toast('В сценарии нет персонажей');
    if (typeof VideoEncoder === 'undefined') return app.toast('Этот браузер не умеет кодировать видео (WebCodecs). Нужен Chrome, Edge, Safari 16.4+ или свежий Firefox.');
    const { w, h, fps, quality } = recSettings();
    const mbx = await import('/vendor/mediabunny/mediabunny.min.mjs');
    let fmt = null;
    for (const [codec, container] of [['avc', 'mp4'], ['vp9', 'webm'], ['vp8', 'webm']]) {
      if (await mbx.canEncodeVideo(codec, { width: w, height: h })) { fmt = { codec, container }; break; }
    }
    if (!fmt) return app.toast(`Браузер не может закодировать видео ${w}×${h}. Попробуйте меньшее разрешение.`);
    await Promise.allSettled((scene.characters || []).map(loadCharacter));
    buildActors();

    const overlay = $('#rec-overlay'), bar = $('#rec-bar'), label = $('#rec-label'), thumb = $('#rec-preview');
    recording = { cancel: false };
    playing = false; preview = null;
    app.select(null);
    // The main renderer draws each frame at the video size (the canvas is shown letterboxed meanwhile);
    // the frame is copied at once into a CPU canvas that the encoder reads.
    const saved = { pr: renderer.getPixelRatio(), size: renderer.getSize(new THREE.Vector2()), grid: app.grid.visible };
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    canvas.style.objectFit = 'contain';
    app.grid.visible = false;
    const recCam = new THREE.PerspectiveCamera(45, w / h, camera.near, camera.far);
    recCam.position.copy(camera.position); recCam.quaternion.copy(camera.quaternion);
    thumb.width = 240; thumb.height = Math.round((240 * h) / w);
    const tctx = thumb.getContext('2d');
    const restore = () => {
      renderer.setPixelRatio(saved.pr);
      renderer.setSize(saved.size.x, saved.size.y, false);
      canvas.style.objectFit = '';
      app.grid.visible = saved.grid;
      recording = null;
      overlay.hidden = true;
      dirty = true;
      renderPlayer();
    };
    overlay.hidden = false;
    label.textContent = 'готовлюсь…';
    bar.style.width = '0%';
    const QUALITY = { medium: mbx.QUALITY_MEDIUM, high: mbx.QUALITY_HIGH, max: mbx.QUALITY_VERY_HIGH };
    let output;
    try {
      output = new mbx.Output({
        format: fmt.container === 'mp4' ? new mbx.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mbx.WebMOutputFormat(),
        target: new mbx.BufferTarget(),
      });
      // The encoder reads a CPU-side copy: reading a WebGL canvas straight from the encoder can stall on some GPUs/drivers.
      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = w; frameCanvas.height = h;
      const fctx = frameCanvas.getContext('2d', { willReadFrequently: true, alpha: false });
      const gl = renderer.getContext();
      const px = new Uint8Array(w * h * 4), img = fctx.createImageData(w, h), row = w * 4;
      const source = new mbx.CanvasSource(frameCanvas, {
        codec: fmt.codec, quality: QUALITY[quality] || mbx.QUALITY_HIGH, keyFrameInterval: 2,
        hardwareAcceleration: hw,
      });
      output.addVideoTrack(source, { frameRate: fps });
      await output.start();
      const frames = Math.max(1, Math.round(script.duration * fps));
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) {
        if (recording.cancel) break;
        const tt = i / fps;
        applyAt(tt, true, recCam);
        renderer.render(world, recCam);
        // Read the frame that was just drawn (drawImage of a WebGL canvas may return the last displayed one).
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
        fctx.putImageData(img, 0, 0);
        if (gl.isContextLost() || gl.drawingBufferWidth === 0) throw Object.assign(new Error('WebGL context lost'), { contextLost: true });
        await source.add(tt, 1 / fps);
        if (i % 3 === 0 || i === frames - 1) {
          const done = (i + 1) / frames, el = (performance.now() - t0) / 1000;
          bar.style.width = `${(done * 100).toFixed(1)}%`;
          label.textContent = `кадр ${i + 1} из ${frames} · ${((i + 1) / Math.max(el, 1e-3)).toFixed(1)} кадр/с · осталось ~${Math.ceil((el / done) * (1 - done))} с`;
          tctx.drawImage(frameCanvas, 0, 0, thumb.width, thumb.height);
          await new Promise((r) => setTimeout(r, 0)); // let the page breathe
        }
      }
      if (recording.cancel) { await output.cancel(); restore(); return; }
      label.textContent = 'собираю файл…';
      await output.finalize();
      const type = fmt.container === 'mp4' ? 'video/mp4' : 'video/webm';
      const blob = new Blob([output.target.buffer], { type });
      restore();
      await saveVideo(blob, { w, h, fps, codec: fmt.codec, type });
    } catch (err) {
      try { await output?.cancel(); } catch {}
      restore();
      if (err.contextLost && hw !== 'prefer-software') {
        // Some GPU drivers drop the WebGL context while the hardware encoder runs: try again with the software one.
        await waitContext();
        return record('prefer-software');
      }
      app.toast(err.contextLost ? 'Видеокарта сбросила WebGL во время записи. Попробуйте меньшее разрешение или другой браузер.' : `Запись не удалась: ${err.message || err}`);
    }
  }
  function waitContext() {
    const gl = renderer.getContext();
    if (!gl.isContextLost()) return Promise.resolve();
    return new Promise((res) => {
      canvas.addEventListener('webglcontextrestored', () => setTimeout(res, 300), { once: true });
      setTimeout(res, 5000);
    });
  }
  $('#rec-cancel').onclick = () => { if (recording) recording.cancel = true; };
  $('#rec-start').onclick = () => record();

  async function saveVideo(blob, { w, h, fps, codec, type }) {
    const qs = new URLSearchParams({ title: script.title || scene.name, width: w, height: h, fps, duration: script.duration, codec: { avc: 'H.264', vp9: 'VP9', vp8: 'VP8' }[codec] || codec });
    try {
      await app.api(`/api/scenes/${app.getSceneId()}/videos?${qs}`, { method: 'POST', body: blob, headers: { 'Content-Type': type } });
      app.switchTab('video');
      document.querySelector('#videos')?.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      // Keep the work even if the upload fails.
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(script.title || 'video').replace(/[^\p{L}\p{N}_-]+/gu, '_')}.${type === 'video/mp4' ? 'mp4' : 'webm'}`;
      a.click();
      app.toast(`Не удалось сохранить на сервере (${err.message}); файл скачан.`);
    }
  }

  // ───────────── UI: videos ─────────────
  function renderVideos() {
    const list = scene?.videos || [];
    const box = $('#videos');
    $('#video-count').textContent = list.length ? `(${list.length})` : '';
    const sid = app.getSceneId();
    const keep = new Map([...box.querySelectorAll('.vid')].map((n) => [n.dataset.id, n]));
    if (!list.length) { box.innerHTML = '<div class="muted small">Записанные ролики появятся здесь.</div>'; return; }
    box.replaceChildren(...list.map((v) => {
      if (keep.has(v.id)) return keep.get(v.id); // don't restart a playing video
      const el = document.createElement('div');
      el.className = 'vid';
      el.dataset.id = v.id;
      el.innerHTML = `<video src="/api/scenes/${sid}/videos/${v.id}" controls preload="metadata" playsinline></video>
        <div class="vid-meta"><b>${esc(v.title)}</b><span class="small muted">${v.width}×${v.height} · ${v.fps} fps · ${Number(v.duration).toFixed(1)} с · ${v.codec || ''} · ${mb(v.size)} · ${new Date(v.createdAt).toLocaleString()}</span></div>
        <div class="actions">
          <button data-act="dl">⤓ Скачать</button>
          <button data-act="link">🔗 Ссылка</button>
          <button data-act="del">✕</button>
        </div>`;
      return el;
    }));
  }
  $('#videos').addEventListener('click', (e) => call(async () => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('.vid');
    if (!btn || !card) return;
    const base = `/api/scenes/${app.getSceneId()}/videos/${card.dataset.id}`;
    if (btn.dataset.act === 'dl') app.download(`${base}?download=1`);
    if (btn.dataset.act === 'link') {
      const { url } = await app.api(`${base}/link`);
      await navigator.clipboard?.writeText(url).catch(() => {});
      prompt('Ссылка на 24 часа (скопирована):', url);
    }
    if (btn.dataset.act === 'del' && confirm('Удалить ролик?')) await app.api(base, { method: 'DELETE' });
  }));

  // ───────────── scene updates ─────────────
  function onScene(s) {
    const sceneChanged = s.id !== scene?.id;
    scene = s;
    if (sceneChanged) reset();
    const newScript = s.video?.script || null;
    if (JSON.stringify(newScript) !== JSON.stringify(script)) { script = newScript; dirty = true; }
    for (const ch of s.characters || []) loadCharacter(ch).then(() => { buildActors(); dirty = true; }, () => {});
    for (const key of [...chars.keys()]) if (!(s.characters || []).some((c) => c.key === key)) chars.delete(key);
    rebuildTimeline();
    buildActors();
    renderCharacters();
    renderScript();
    renderVideos();
    renderPlayer();
  }
  function reset() {
    for (const a of actors.values()) group.remove(a.outer);
    actors = new Map(); actorsSig = ''; chars.clear();
    script = null; timeline = null; timelineSig = '';
    t = 0; playing = false; preview = null;
    $('#videos').innerHTML = '';
  }
  function setActive(on) {
    if (active === on) return;
    active = on;
    if (!on) { playing = false; preview = null; camera.fov = 45; camera.updateProjectionMatrix(); controls.enabled = true; }
    dirty = true;
    renderPlayer();
    renderCharacters();
  }

  if (new URLSearchParams(location.search).has('debug')) window.__video = { get actors() { return actors; }, get timeline() { return timeline; }, get script() { return script; }, applyAt, record };
  return { tick, onScene, setActive, busy: () => !!recording, refresh: () => { dirty = true; } };
}
