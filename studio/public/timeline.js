// Video script evaluator, shared by the browser player and the server (validation, tests).
// No three.js here: positions are Sculta coordinates (Z-up, meters), yaw in degrees
// (0 = facing +X, 90 = facing +Y, counter-clockwise), times in seconds.

export const LIMITS = { duration: 120, actors: 8, actions: 80, cameraKeys: 40 };
export const FPS = [24, 25, 30, 60];
export const FADE = 0.3;        // clip cross-fade, s
export const TURN = 0.45;       // time to turn towards a new facing, s
export const EYE = 1.45;        // "look at actor" height above its feet, m
export const IDLE = '@idle';    // resolved by the player to the character's idle clip

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => x * x * (3 - 2 * x);
const lerp = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const dist2 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const yawTo = (from, to) => (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
function lerpYaw(a, b, k) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * k;
}

function point(v, path, errors, dims = [2, 3]) {
  if (!Array.isArray(v) || !dims.includes(v.length) || !v.every(isNum)) {
    errors.push(`${path}: нужен массив [x, y] или [x, y, z] в метрах`);
    return null;
  }
  return [v[0], v[1], v[2] ?? 0];
}

/**
 * Validate and normalise a script. `ctx` = { characters: [{key, clips: [name]}], elements: [key] }.
 * Returns { script, errors, warnings }; the script is usable only when errors is empty.
 */
export function normalizeScript(input, ctx = {}) {
  const errors = [], warnings = [];
  let raw = input;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (e) { return { script: null, errors: [`JSON: ${e.message}`], warnings }; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { script: null, errors: ['сценарий должен быть объектом JSON'], warnings };
  const chars = new Map((ctx.characters || []).map((c) => [c.key, c]));
  const elements = new Set(ctx.elements || []);

  const s = { duration: 10, fps: 30, size: [1280, 720], actors: [], camera: [] };
  if (raw.title != null) s.title = String(raw.title).slice(0, 120);
  if (raw.duration != null) {
    if (!isNum(raw.duration) || raw.duration <= 0) errors.push('duration: положительное число секунд');
    else s.duration = Math.min(raw.duration, LIMITS.duration);
  }
  if (raw.fps != null) s.fps = FPS.includes(raw.fps) ? raw.fps : 30;
  if (raw.size != null) {
    if (Array.isArray(raw.size) && raw.size.length === 2 && raw.size.every(isNum)) {
      s.size = raw.size.map((v) => clamp(Math.round(v / 2) * 2, 128, 1920));
    } else errors.push('size: [ширина, высота] в пикселях');
  }

  const actorIds = new Set();
  const target = (v, path) => {
    if (typeof v === 'string') {
      if (v === 'camera' || actorIds.has(v) || elements.has(v)) return v;
      // Actors declared later are checked in a second pass below.
      return v;
    }
    if (isNum(v)) return v;
    return point(v, path, errors);
  };

  const actors = Array.isArray(raw.actors) ? raw.actors.slice(0, LIMITS.actors) : [];
  if (raw.actors != null && !Array.isArray(raw.actors)) errors.push('actors: массив');
  actors.forEach((a, i) => {
    const p = `actors[${i}]`;
    if (!a || typeof a !== 'object') { errors.push(`${p}: объект`); return; }
    const character = String(a.character || '');
    if (!chars.has(character)) {
      errors.push(`${p}.character: нет персонажа «${character}»${chars.size ? ` (есть: ${[...chars.keys()].join(', ')})` : ' — сначала загрузите персонажа'}`);
    }
    let id = String(a.id || character || `actor${i + 1}`).replace(/[^\p{L}\p{N}_-]+/gu, '_');
    while (actorIds.has(id)) id += '_';
    actorIds.add(id);
    const actor = { id, character, at: point(a.at ?? [0, 0], `${p}.at`, errors) || [0, 0, 0], face: -90, actions: [] };
    if (a.face != null) actor.face = target(a.face, `${p}.face`);
    if (a.height != null) {
      if (isNum(a.height) && a.height > 0.1 && a.height < 10) actor.height = a.height;
      else errors.push(`${p}.height: метры, 0.1–10`);
    }
    const clips = chars.get(character)?.clips || [];
    const list = Array.isArray(a.actions) ? a.actions.slice(0, LIMITS.actions) : [];
    list.forEach((act, j) => {
      const q = `${p}.actions[${j}]`;
      if (!act || typeof act !== 'object') { errors.push(`${q}: объект`); return; }
      if (!isNum(act.t) || act.t < 0) { errors.push(`${q}.t: время начала, с`); return; }
      const out = { t: Math.min(act.t, s.duration) };
      if (act.clip != null) {
        out.clip = String(act.clip);
        if (clips.length && out.clip !== IDLE && !matchClip(clips, out.clip)) {
          warnings.push(`${q}.clip: у «${character}» нет движения «${out.clip}» (есть: ${clips.join(', ')})`);
        }
      }
      if (act.at != null) out.at = point(act.at, `${q}.at`, errors);
      if (act.to != null) out.to = point(act.to, `${q}.to`, errors);
      if (act.speed != null) { if (isNum(act.speed) && act.speed > 0) out.speed = Math.min(act.speed, 12); else errors.push(`${q}.speed: м/с`); }
      if (act.dur != null) { if (isNum(act.dur) && act.dur > 0) out.dur = act.dur; else errors.push(`${q}.dur: секунды`); }
      if (act.face != null) out.face = target(act.face, `${q}.face`);
      if (act.then != null) out.then = String(act.then);
      if (act.once) out.once = true;
      actor.actions.push(out);
    });
    actor.actions.sort((x, y) => x.t - y.t);
    s.actors.push(actor);
  });

  const cam = Array.isArray(raw.camera) ? raw.camera.slice(0, LIMITS.cameraKeys) : [];
  if (raw.camera != null && !Array.isArray(raw.camera)) errors.push('camera: массив ключевых кадров');
  cam.forEach((k, i) => {
    const p = `camera[${i}]`;
    if (!k || typeof k !== 'object' || !isNum(k.t) || k.t < 0) { errors.push(`${p}: нужен t (с)`); return; }
    const out = { t: Math.min(k.t, s.duration) };
    if (k.follow != null) {
      out.follow = String(k.follow);
      out.offset = k.offset != null ? point(k.offset, `${p}.offset`, errors, [3]) || [0, -3, 1.6] : [0, -3, 1.6];
    } else out.pos = point(k.pos, `${p}.pos`, errors, [3]) || [0, -4, 1.6];
    if (k.look != null) out.look = typeof k.look === 'string' ? k.look : point(k.look, `${p}.look`, errors, [2, 3]);
    if (k.fov != null) out.fov = isNum(k.fov) ? clamp(k.fov, 10, 100) : 45;
    if (k.cut) out.cut = true;
    s.camera.push(out);
  });
  s.camera.sort((x, y) => x.t - y.t);

  // References by name: actors, elements or "camera".
  const known = (v) => typeof v !== 'string' || v === 'camera' || actorIds.has(v) || elements.has(v);
  for (const a of s.actors) {
    if (!known(a.face)) warnings.push(`${a.id}.face: неизвестная цель «${a.face}»`);
    for (const act of a.actions) if (!known(act.face)) warnings.push(`${a.id}: неизвестная цель «${act.face}»`);
  }
  for (const k of s.camera) {
    if (k.follow && !actorIds.has(k.follow)) errors.push(`camera: follow «${k.follow}» — нет такого актёра`);
    if (typeof k.look === 'string' && !actorIds.has(k.look) && !elements.has(k.look)) warnings.push(`camera: look «${k.look}» не найден`);
  }
  return { script: errors.length ? null : s, errors, warnings };
}

/** Best clip name for a requested one: exact, case-insensitive, then substring. */
export function matchClip(clips, want) {
  if (!want) return null;
  const w = want.toLowerCase();
  return clips.find((c) => c === want) || clips.find((c) => c.toLowerCase() === w) ||
    clips.find((c) => c.toLowerCase().includes(w)) || clips.find((c) => w.includes(c.toLowerCase())) || null;
}
export const idleClip = (clips) => clips.find((c) => /idle|stand|breath|rest/i.test(c)) || clips[0] || null;

/**
 * Precompute one actor's movement into segments. `resolve(target, t)` turns a facing target
 * (number | point | name) into a point or null, so the plan can face cameras and objects.
 */
export function planActor(actor, duration, resolve) {
  const segs = [];
  let pos = actor.at.slice(), yaw = isNum(actor.face) ? actor.face : -90;
  const faceInit = !isNum(actor.face) ? resolve(actor.face, 0) : null;
  if (faceInit) yaw = yawTo(pos, faceInit);
  let clip = IDLE, clipStart = 0;
  const acts = actor.actions.length ? actor.actions : [{ t: 0, clip: IDLE }];
  if (acts[0].t > 0) segs.push({ t0: 0, t1: acts[0].t, from: pos, to: pos, yaw0: yaw, yaw1: yaw, clip, clipStart, once: false });

  acts.forEach((act, i) => {
    const tEnd = i + 1 < acts.length ? acts[i + 1].t : duration;
    let t = act.t;
    if (act.at) pos = act.at.slice();
    const newClip = act.clip ?? (act.to ? 'walk' : clip);
    if (newClip !== clip) { clip = newClip; clipStart = t; }
    const faceTarget = act.face != null ? (isNum(act.face) ? act.face : resolve(act.face, t)) : null;
    const faceYaw = faceTarget == null ? null : isNum(faceTarget) ? faceTarget : yawTo(pos, faceTarget);

    if (act.to && dist2(pos, act.to) > 1e-3) {
      const d = dist2(pos, act.to);
      const speed = act.speed ?? (/run|sprint|jog/i.test(clip) ? 3 : 1.2);
      const moveEnd = Math.min(tEnd, t + (act.dur ?? d / speed));
      const k = clamp((moveEnd - t) / (act.dur ?? d / speed), 0, 1);
      const dest = lerp3(pos, act.to, k);
      const heading = yawTo(pos, act.to);
      segs.push({ t0: t, t1: moveEnd, from: pos, to: dest, yaw0: yaw, yaw1: heading, clip, clipStart, once: !!act.once, moving: true });
      pos = dest; yaw = heading; t = moveEnd;
      if (t < tEnd) {
        const after = act.then ?? IDLE;
        if (after !== clip) { clip = after; clipStart = t; }
      }
    }
    if (t < tEnd || (t === tEnd && i === acts.length - 1)) {
      const y1 = faceYaw ?? yaw;
      segs.push({ t0: t, t1: Math.max(tEnd, t), from: pos, to: pos, yaw0: yaw, yaw1: y1, clip, clipStart, once: !!act.once });
      yaw = y1;
    }
  });
  return segs;
}

/** Actor state at time t: { pos, yaw, clips: [{ clip, time, weight, once }] }. */
export function actorAt(segs, t) {
  if (!segs.length) return null;
  let i = segs.findIndex((s) => t < s.t1);
  if (i < 0) i = segs.length - 1;
  const s = segs[i];
  const span = Math.max(s.t1 - s.t0, 1e-6);
  const k = clamp((t - s.t0) / span, 0, 1);
  const pos = lerp3(s.from, s.to, s.moving ? k : 0);
  const turnK = s.moving ? clamp((t - s.t0) / TURN, 0, 1) : clamp((t - s.t0) / TURN, 0, 1);
  const yaw = lerpYaw(s.yaw0, s.yaw1, smooth(turnK));
  const clips = [{ clip: s.clip, time: Math.max(0, t - s.clipStart), weight: 1, once: s.once }];
  // Cross-fade from the previous clip.
  const fadeK = (t - s.clipStart) / FADE;
  if (fadeK < 1) {
    const prev = [...segs.slice(0, i)].reverse().find((p) => p.clip !== s.clip && p.t1 <= s.clipStart + 1e-6);
    if (prev) {
      clips[0].weight = smooth(clamp(fadeK, 0, 1));
      clips.push({ clip: prev.clip, time: Math.max(0, t - prev.clipStart), weight: 1 - clips[0].weight, once: prev.once });
    }
  }
  return { pos, yaw, clips };
}

/**
 * Evaluate the whole script at time t.
 * `ctx.elementCenter(key)` → [x,y,z] | null; `ctx.actorHeight(id)` → meters (for look targets).
 * Returns { actors: { id: state }, camera: { pos, look, fov } | null }.
 */
export function createTimeline(script, ctx = {}) {
  const center = (key) => ctx.elementCenter?.(key) || null;
  const camKeys = script.camera || [];
  const staticCam = (t) => {
    // Camera position ignoring follow keys (used by actors that face the camera).
    const ks = camKeys.filter((k) => k.pos);
    if (!ks.length) return null;
    let best = ks[0];
    for (const k of ks) if (k.t <= t) best = k;
    return best.pos;
  };
  const plans = new Map();
  const resolveFace = (actorId) => (target, t) => {
    if (target == null) return null;
    if (Array.isArray(target)) return target;
    if (target === 'camera') return staticCam(t);
    if (target !== actorId && plans.has(target)) return actorAt(plans.get(target), t)?.pos || null;
    const c = center(target);
    return c;
  };
  // Two passes so actors can face actors declared after them.
  for (let pass = 0; pass < 2; pass++) {
    for (const a of script.actors || []) plans.set(a.id, planActor(a, script.duration, resolveFace(a.id)));
  }

  const eye = (id) => ctx.actorHeight?.(id) ?? EYE;
  const lookPoint = (look, t, fallback) => {
    if (Array.isArray(look)) return [look[0], look[1], look[2] ?? 1];
    if (typeof look === 'string') {
      if (plans.has(look)) { const p = actorAt(plans.get(look), t).pos; return [p[0], p[1], p[2] + eye(look) * 0.9]; }
      const c = center(look);
      if (c) return c;
    }
    return fallback;
  };
  const keyPose = (k, t) => {
    let pos = k.pos;
    let look = k.look;
    if (k.follow && plans.has(k.follow)) {
      const p = actorAt(plans.get(k.follow), t).pos;
      pos = [p[0] + k.offset[0], p[1] + k.offset[1], p[2] + k.offset[2]];
      look ??= k.follow;
    }
    pos ||= [0, -4, 1.6];
    return { pos, look: lookPoint(look, t, [pos[0], pos[1] + 1, pos[2] - 0.15]), fov: k.fov ?? 45 };
  };

  function cameraAt(t) {
    if (!camKeys.length) return null;
    let i = -1;
    for (let j = 0; j < camKeys.length; j++) if (camKeys[j].t <= t) i = j;
    if (i < 0) return keyPose(camKeys[0], t);
    const a = camKeys[i], b = camKeys[i + 1];
    const pa = keyPose(a, t);
    if (!b || b.cut) return pa;
    const k = smooth(clamp((t - a.t) / Math.max(b.t - a.t, 1e-6), 0, 1));
    const pb = keyPose(b, t);
    return { pos: lerp3(pa.pos, pb.pos, k), look: lerp3(pa.look, pb.look, k), fov: lerp(pa.fov, pb.fov, k) };
  }

  return {
    duration: script.duration,
    at(t) {
      const actors = {};
      for (const [id, segs] of plans) actors[id] = actorAt(segs, t);
      return { actors, camera: cameraAt(t) };
    },
  };
}
