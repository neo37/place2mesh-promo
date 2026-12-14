// Starship demo: a roofless cutaway ship (models/starship.glb) inside a procedural space panorama,
// with a camera tour that circles the hull and then flies into every room.
// Sculta is Z-up; the GLB is Y-up, so a Sculta point (x, y, z) is three's (x, z, -y).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const box = document.getElementById('ship');
const canvas = document.getElementById('ship-c');
const label = document.getElementById('ship-room');
const playBtn = document.getElementById('ship-play');
const chips = document.getElementById('ship-stops');
const small = matchMedia('(max-width: 720px)').matches;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.4;
scene.background = makeSpacePanorama(small ? 2048 : 4096);
scene.backgroundIntensity = 1.2;

const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 600);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

const sun = new THREE.DirectionalLight(0xfff1dd, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xbfd4ff, 0x30283a, 0.55));

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.4, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const S = (x, y, z) => new THREE.Vector3(x, z, -y);

// ---------- tour ----------
// Every stop: camera position and look target in Sculta coordinates (meters, Z-up).
// Rooms are entered over the walls (the ship has no roof), the corridor is walked through.
const STOPS = [
  { id: 'exterior', p: [34, 22, 16], l: [0, -14, 0], hold: 0 },
  { id: 'bridge', p: [5.5, -4.2, 2.5], l: [-1, 3.5, 1.3], hold: 2.2 },
  { id: 'bridge', p: [-5.2, -3.6, 2.3], l: [2, 4, 1.5], hold: 2.0, sub: true },
  { id: 'briefing', p: [-2.4, -14.3, 2.9], l: [-6.5, -8.5, 0.8], hold: 2.4 },
  { id: 'medbay', p: [2.4, -5.9, 2.9], l: [6.6, -12, 0.8], hold: 2.4 },
  { id: 'corridor', p: [0, -6.2, 1.7], l: [0, -16, 1.5], hold: 0.6 },
  { id: 'corridor', p: [0, -22.5, 1.7], l: [0, -30, 1.4], hold: 0.4, sub: true, walk: true },
  { id: 'quarters', p: [-2.4, -24.3, 2.9], l: [-8.2, -17.5, 0.8], hold: 2.4 },
  { id: 'mess', p: [2.3, -15.4, 3.4], l: [7, -21.5, 0.6], hold: 2.4 },
  { id: 'hangar', p: [-2.4, -25.8, 3.3], l: [-7.2, -31.5, 1.0], hold: 2.6 },
  { id: 'reactor', p: [10.3, -25.8, 3.3], l: [5.5, -31, 1.8], hold: 2.6 },
  { id: 'engines', p: [9, -54, 5], l: [0, -40, 1.6], hold: 2.0 },
];
// The exterior orbit: an arc of points around the ship appended to the end of the tour, so the loop
// goes engines → past the left side and the nose → back to the first stop (front right).
const ORBIT_C = [0, -14, 0];
for (let i = 1; i <= 12; i++) {
  const a = -1.35 - (i / 12) * 4.12;
  STOPS.push({ id: 'exterior', p: [45 * Math.cos(a), ORBIT_C[1] + 45 * Math.sin(a), 15 + 4 * Math.sin(i / 2)], l: ORBIT_C, hold: 0, sub: true, orbit: true });
}
for (const s of STOPS) { s.P = S(...s.p); s.L = S(...s.l); }

const SPEED = 9;          // m/s along the path
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const ROOF = 4.0;         // wall height in Sculta meters

// A segment from pose A to pose B: a cubic Bezier that lifts over the walls when both ends are
// inside the ship, and runs straight (walk) or along the orbit otherwise.
function segment(A, B) {
  const a = A.P.clone(), b = B.P.clone();
  const inside = (v) => v.y < ROOF + 0.5 && Math.abs(v.x) < 12 && v.z < 43 && v.z > -15;
  let c1, c2;
  if (B.walk || B.orbit || A.orbit) {
    const d = b.clone().sub(a).multiplyScalar(1 / 3);
    c1 = a.clone().add(d); c2 = b.clone().sub(d);
  } else {
    const up = inside(a) || inside(b) ? Math.max(ROOF + 2.5, (a.y + b.y) / 2) : (a.y + b.y) / 2;
    c1 = new THREE.Vector3(a.x, up + (inside(a) ? 1.5 : 0), a.z);
    c2 = new THREE.Vector3(b.x, up + (inside(b) ? 1.5 : 0), b.z);
  }
  const curve = new THREE.CubicBezierCurve3(a, c1, c2, b);
  const len = curve.getLength();
  const dur = B.orbit || A.orbit ? len / 14 : Math.max(2.2, len / SPEED);
  return { curve, A, B, dur };
}

let segs = [], seg = 0, segT = 0, holdT = 0, playing = true, current = 0;
const look = new THREE.Vector3();
function buildFrom(i) {
  segs = [];
  for (let k = 0; k < STOPS.length; k++) segs.push(segment(STOPS[(i + k) % STOPS.length], STOPS[(i + k + 1) % STOPS.length]));
  seg = 0; segT = 0; holdT = 0;
}
function flyTo(i) {
  // From wherever the camera is now to stop i, then on with the tour.
  const here = { P: camera.position.clone(), L: look.clone() };
  buildFrom(i);
  segs.unshift(segment(here, STOPS[i]));
  setPlaying(true);
}

function setRoom(id) {
  if (label.dataset.id === id) return;
  label.dataset.id = id;
  label.textContent = window.i18nText?.('ship.s.' + id) || chips.querySelector(`[data-stop="${id}"]`)?.textContent || id;
  for (const c of chips.children) c.classList.toggle('on', c.dataset.stop === id);
}
function setPlaying(on) {
  playing = on;
  playBtn.dataset.on = on ? '1' : '';
  playBtn.textContent = (on ? '❚❚ ' : '▶ ') + (window.i18nText?.(on ? 'ship.pause' : 'ship.play') || (on ? 'Pause' : 'Tour'));
  controls.enabled = !on;
  if (!on) controls.target.copy(look);
}

function step(dt) {
  if (!playing || !segs.length) return;
  const s = segs[seg];
  if (segT < s.dur) {
    segT = Math.min(s.dur, segT + dt);
    const k = s.B.orbit && s.A.orbit ? segT / s.dur : ease(segT / s.dur);
    camera.position.copy(s.curve.getPoint(k));
    look.lerpVectors(s.A.L, s.B.L, k);
    if (k > 0.5) setRoom(s.B.id);
  } else if (holdT < (s.B.hold || 0)) {
    holdT += dt;
    // a slow drift while holding, so the room does not look like a still
    const d = Math.sin(holdT * 0.8) * 0.25;
    camera.position.copy(s.B.P).add(new THREE.Vector3(d, 0, -d));
    look.copy(s.B.L);
  } else {
    seg = (seg + 1) % segs.length;
    if (seg === 0) buildFrom(STOPS.indexOf(segs[segs.length - 1].B));
    segT = 0; holdT = 0;
  }
  camera.lookAt(look);
}

// ---------- UI ----------
const ROOMS = [...new Set(STOPS.map((s) => s.id))];
playBtn.onclick = () => (playing ? setPlaying(false) : flyTo(Math.max(0, STOPS.findIndex((s) => s.id === label.dataset.id))));
for (const c of chips.querySelectorAll('[data-stop]')) c.onclick = () => flyTo(STOPS.findIndex((s) => s.id === c.dataset.stop));
canvas.addEventListener('pointerdown', () => { if (playing) setPlaying(false); }, { capture: true });
canvas.addEventListener('wheel', () => { if (playing) setPlaying(false); }, { passive: true });
document.addEventListener('langchange', () => { const id = label.dataset.id; label.dataset.id = ''; setRoom(id); setPlaying(playing); });

// ---------- load ----------
new GLTFLoader().load('models/starship.glb', (gltf) => {
  const ship = gltf.scene;
  ship.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = !o.material.transparent;
    if (o.material.emissive?.getHex()) o.material.emissiveIntensity = 1.6;
  });
  scene.add(ship);
  const b = new THREE.Box3().setFromObject(ship), c = b.getCenter(new THREE.Vector3());
  const r = b.getSize(new THREE.Vector3()).length() / 2;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = 1; sc.far = r * 4; sc.updateProjectionMatrix();
  sun.position.copy(c).add(new THREE.Vector3(0.35, 1, 0.25).multiplyScalar(r * 1.6));
  sun.target.position.copy(c);
  box.classList.add('ready');
  camera.position.copy(STOPS[0].P); look.copy(STOPS[0].L); camera.lookAt(look);
  buildFrom(0);
  setRoom('exterior');
  setPlaying(true);
});

function resize() {
  const w = box.clientWidth, h = box.clientHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(box);

// Render only while the block is on screen.
let visible = false;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.05 }).observe(box);
const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  if (!visible) return;
  if (playing) step(dt); else controls.update();
  composer.render();
});

// ---------- space panorama ----------
// An equirectangular canvas used as scene.background: a sphere at infinity.
function makeSpacePanorama(W = 4096, H = W / 2) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const k = W / 4096;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  g.fillStyle = '#020309';
  g.fillRect(0, 0, W, H);
  const blob = (x, y, r, rgba) => {
    for (const dx of [-W, 0, W]) {
      if (x + dx + r < 0 || x + dx - r > W) continue;
      const grd = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      grd.addColorStop(0, rgba);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x + dx - r, y - r, 2 * r, 2 * r);
    }
  };
  g.globalCompositeOperation = 'lighter';
  const band = (u) => H * (0.5 + 0.18 * Math.sin(u * Math.PI * 2 + 0.6));
  for (let i = 0; i < 900; i++) {
    const x = rnd() * W, y = band(x / W) + (rnd() - 0.5) * H * 0.12 * (0.4 + rnd());
    blob(x, y, (40 + rnd() * 160) * k, rnd() < 0.5 ? `rgba(120,90,140,${0.025 + rnd() * 0.03})` : `rgba(70,100,160,${0.025 + rnd() * 0.03})`);
  }
  for (const [u, v, rgb] of [[0.18, 0.35, '255,70,120'], [0.62, 0.62, '60,170,255'], [0.85, 0.3, '140,80,255'], [0.4, 0.75, '255,140,60']]) {
    for (let i = 0; i < 160; i++) {
      const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 1.5) * H * 0.16;
      blob(u * W + Math.cos(a) * d * 1.6, v * H + Math.sin(a) * d, (30 + rnd() * 140) * k, `rgba(${rgb},${0.02 + rnd() * 0.035})`);
    }
  }
  const star = (x, y, r, col, a) => { g.fillStyle = `rgba(${col},${a})`; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const cols = ['255,255,255', '200,220,255', '255,240,210', '255,210,170', '170,200,255'];
  for (let i = 0; i < 14000 * k * k + 3000; i++) {
    const x = rnd() * W;
    let y = (Math.acos(2 * rnd() - 1) / Math.PI) * H;
    if (rnd() < 0.35) y = band(x / W) + (rnd() - 0.5) * H * 0.15;
    const m = Math.pow(rnd(), 3);
    star(x, y, Math.max(0.5, (0.5 + m * 1.6) * k), cols[(rnd() * cols.length) | 0], 0.35 + m * 0.65);
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W, y = (Math.acos(2 * rnd() - 1) / Math.PI) * H;
    blob(x, y, (14 + rnd() * 16) * k, `rgba(${cols[(rnd() * cols.length) | 0]},0.35)`);
    star(x, y, 2.2 * k, '255,255,255', 1);
  }
  g.globalCompositeOperation = 'source-over';
  const planet = (u, v, r, base, dark, glow) => {
    const x = u * W, y = v * H;
    blob(x, y, r * 1.25, `rgba(${glow},0.35)`);
    const body = g.createRadialGradient(x - r * 0.45, y - r * 0.4, r * 0.1, x, y, r);
    body.addColorStop(0, `rgb(${base})`); body.addColorStop(0.75, `rgb(${dark})`); body.addColorStop(1, 'rgb(8,6,10)');
    g.fillStyle = body;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.save(); g.clip(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(${glow},${0.04 + rnd() * 0.05})`;
      g.fillRect(x - r, y - r + (i / 9) * 2 * r + rnd() * 10 * k, 2 * r, r * (0.05 + rnd() * 0.08));
    }
    g.restore();
  };
  planet(0.29, 0.56, 260 * k, '214,160,105', '120,70,45', '255,190,130');
  planet(0.205, 0.42, 48 * k, '190,195,205', '80,85,95', '200,210,230');
  const tex = new THREE.CanvasTexture(cv);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
