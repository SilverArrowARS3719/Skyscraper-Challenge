// The 3D building site: sky, grass, plot, props, the tower and the weather effects.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MATERIALS, PLOT } from './materials.js';
import { cellsOf, parse } from './sim.js';

const MID = PLOT / 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Small seeded random, so the trees are in the same place every visit.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const canvas = (w, h = w) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const shade = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getStyle();

// ---------- block textures, drawn once ----------
function paint(id) {
  const c = canvas(64), g = c.getContext('2d');
  const base = MATERIALS[id].color, dark = shade(base, 0.62), light = shade(base, 1.2);
  g.fillStyle = base;
  g.fillRect(0, 0, 64, 64);
  const speckle = (count, alpha) => {
    g.globalAlpha = alpha;
    for (let i = 0; i < count; i++) {
      g.fillStyle = rand() < 0.5 ? dark : light;
      g.fillRect(rand() * 64, rand() * 64, 2, 2);
    }
    g.globalAlpha = 1;
  };
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  if (id === 'concrete') speckle(300, 0.35);
  if (id === 'rconcrete') {
    speckle(200, 0.25);
    g.strokeStyle = '#7a5a48'; g.lineWidth = 3;
    [16, 32, 48].forEach((x) => line(x, 4, x, 60));
  }
  if (id === 'steel') {
    g.fillStyle = dark;
    g.fillRect(6, 6, 52, 9); g.fillRect(6, 49, 52, 9); g.fillRect(27, 6, 10, 52);
    g.fillStyle = light;
    for (const [x, y] of [[11, 10], [53, 10], [11, 53], [53, 53]]) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
  }
  if (id === 'glass') {
    const grad = g.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0, '#dff6ff'); grad.addColorStop(1, base);
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3;
    line(32, 0, 32, 64); line(0, 32, 64, 32);
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 5;
    line(8, 26, 26, 8); line(40, 58, 58, 40);
  }
  if (id === 'timber') {
    g.strokeStyle = dark; g.lineWidth = 2;
    [16, 32, 48].forEach((y) => line(0, y, 64, y));
    g.globalAlpha = 0.3;
    for (let i = 0; i < 14; i++) { const y = rand() * 64; line(0, y, 64, y + rand() * 3 - 1.5); }
    g.globalAlpha = 1;
  }
  if (id === 'brace') {
    g.fillStyle = '#3c4a59'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = base; g.lineWidth = 7;
    line(6, 6, 58, 58); line(58, 6, 6, 58);
    g.strokeRect(5, 5, 54, 54);
  }
  if (id === 'pile') {
    speckle(200, 0.3);
    g.strokeStyle = dark; g.lineWidth = 4;
    line(12, 8, 32, 56); line(32, 56, 52, 8); line(4, 20, 60, 20);
  }
  if (id === 'damper') {
    g.fillStyle = dark; g.beginPath(); g.arc(32, 32, 20, 0, 7); g.fill();
    g.fillStyle = light; g.beginPath(); g.arc(32, 32, 9, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 4;
  g.strokeRect(2, 2, 60, 60);
  return c;
}
const paintings = Object.fromEntries(Object.keys(MATERIALS).map((id) => [id, paint(id)]));
export const iconURL = (id) => paintings[id].toDataURL();

function texture(c, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

const MATS = {}, WARN = {};
for (const id of Object.keys(MATERIALS)) {
  MATS[id] = new THREE.MeshStandardMaterial({
    map: texture(paintings[id]),
    roughness: id === 'glass' ? 0.08 : id === 'steel' || id === 'brace' ? 0.45 : 0.85,
    metalness: id === 'steel' || id === 'brace' ? 0.45 : 0,
    transparent: id === 'glass',
    opacity: id === 'glass' ? 0.62 : 1,
  });
  WARN[id] = MATS[id].clone();
  WARN[id].emissive = new THREE.Color('#ff1f1f');
  WARN[id].emissiveIntensity = 0.55;
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const EDGES = new THREE.EdgesGeometry(BOX);

// ---------- the world around the site ----------
function grassTexture() {
  const c = canvas(128), g = c.getContext('2d');
  g.fillStyle = '#5fa63a'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = ['#4f9530', '#6db845', '#58a035', '#7cc552'][i % 4];
    g.fillRect(rand() * 128, rand() * 128, 2, 3);
  }
  return texture(c, 90);
}

function stripeTexture() {
  const c = canvas(64, 16), g = c.getContext('2d');
  g.fillStyle = '#f5c518'; g.fillRect(0, 0, 64, 16);
  g.fillStyle = '#1d1d1d';
  for (let x = -16; x < 64; x += 16) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 8, 0); g.lineTo(x + 16, 0); g.lineTo(x + 8, 16); g.fill(); }
  const t = texture(c);
  t.repeat.set(PLOT, 1);
  return t;
}

function skyTexture() {
  const c = canvas(2, 256), g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3f86d8'); grad.addColorStop(0.65, '#9ccdf2'); grad.addColorStop(1, '#e6f3fb');
  g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });
function mesh(geo, mat, x, y, z, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

function tree(world, x, z) {
  const s = 0.8 + rand() * 0.9;
  world.add(mesh(new THREE.CylinderGeometry(0.15 * s, 0.22 * s, 1.4 * s, 6), flat('#7a5230'), x, 0.7 * s, z));
  const leaves = mesh(new THREE.IcosahedronGeometry(1.1 * s, 0), flat(rand() < 0.5 ? '#3f8f3a' : '#2f7a34'), x, 2 * s, z);
  leaves.scale.y = 1.3;
  world.add(leaves);
}

function crane(world) {
  const yellow = flat('#f2b632', { metalness: 0.3 });
  const x = -2.5, z = -2.5, h = 34;
  world.add(mesh(new THREE.BoxGeometry(1.4, 0.6, 1.4), flat('#8d8d8d'), x, 0.3, z));
  const lattice = canvas(32), g = lattice.getContext('2d');
  g.strokeStyle = '#f2b632'; g.lineWidth = 4; g.strokeRect(2, 2, 28, 28);
  g.beginPath(); g.moveTo(2, 2); g.lineTo(30, 30); g.stroke();
  const latticeMap = texture(lattice); latticeMap.repeat.set(1, h);
  world.add(mesh(new THREE.BoxGeometry(0.9, h, 0.9), new THREE.MeshStandardMaterial({ map: latticeMap, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }), x, h / 2, z));
  world.add(mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), flat('#e1e6ea'), x, h + 0.4, z));
  const jib = mesh(new THREE.BoxGeometry(24, 0.55, 0.55), yellow, x + 7, h + 1.2, z);
  world.add(jib);
  world.add(mesh(new THREE.BoxGeometry(2.2, 1.4, 1.2), flat('#7b7f84'), x - 4, h + 0.4, z));
  const cable = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x + 15, h + 1, z), new THREE.Vector3(x + 15, h - 8, z)]),
    new THREE.LineBasicMaterial({ color: '#333' }),
  );
  world.add(cable);
  world.add(mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), flat('#d94d2b'), x + 15, h - 8.3, z));
}

function props(world) {
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2, r = 16 + rand() * 60;
    const x = MID + Math.cos(a) * r, z = MID + Math.sin(a) * r;
    if (x > -6 && x < PLOT + 8 && z > -6 && z < PLOT + 8) continue;
    tree(world, x, z);
  }
  const cone = new THREE.ConeGeometry(0.22, 0.7, 10);
  const orange = flat('#ff6a1f');
  for (let i = 0; i <= PLOT; i += 3)
    for (const [x, z] of [[i, -0.9], [i, PLOT + 0.9], [-0.9, i], [PLOT + 0.9, i]]) world.add(mesh(cone, orange, x, 0.35, z));
  // Site cabin and a pile of materials.
  world.add(mesh(new THREE.BoxGeometry(4, 2.6, 2.4), flat('#f08a24'), PLOT + 5, 1.3, 2));
  world.add(mesh(new THREE.BoxGeometry(4.2, 0.2, 2.6), flat('#e9ecef'), PLOT + 5, 2.7, 2));
  for (let i = 0; i < 4; i++) world.add(mesh(BOX, MATS[['steel', 'concrete', 'timber', 'concrete'][i]], PLOT + 4 + (i % 2) * 1.05, 0.5 + Math.floor(i / 2), 6));
  // A city in the distance.
  const city = flat('#8ea4bb');
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2, r = 120 + rand() * 60, h = 8 + rand() * 50;
    world.add(mesh(new THREE.BoxGeometry(6 + rand() * 6, h, 6 + rand() * 6), city, MID + Math.cos(a) * r, h / 2, MID + Math.sin(a) * r, false));
  }
}

// ---------- the scene ----------
export function createSite(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Building site. Arrow keys move the cursor, Enter builds, Delete removes.');
  container.append(renderer.domElement);
  const tint = Object.assign(document.createElement('div'), { className: 'tint' });
  container.append(tint);

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog('#d7ebf8', 90, 260);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 600);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 6;
  controls.maxDistance = 110;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  const recenter = (height = 0) => {
    const y = Math.max(3, height / 2);
    controls.target.set(MID, y, MID);
    const d = Math.max(26, height * 1.4);
    camera.position.set(MID + d * 0.75, y + d * 0.45, MID + d * 0.9);
  };
  recenter();

  scene.add(new THREE.HemisphereLight('#e2f2ff', '#4f8a33', 1.1));
  const sun = new THREE.DirectionalLight('#fff6e8', 2.4);
  sun.position.set(MID + 30, 60, MID + 18);
  sun.target.position.set(MID, 0, MID);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 45, bottom: -20, near: 10, far: 160 });
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  // Everything that shakes in an earthquake.
  const world = new THREE.Group();
  scene.add(world);
  const ground = mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }), MID, -0.12, MID, false);
  ground.rotation.x = -Math.PI / 2;
  world.add(ground);
  const padTex = texture(paintings.concrete, PLOT); // one tile per block, so the tile edges are the grid
  const pad = mesh(new THREE.BoxGeometry(PLOT, 0.12, PLOT), new THREE.MeshStandardMaterial({ map: padTex, color: '#c9c3b6', roughness: 1 }), MID, -0.06, MID, false);
  world.add(pad);
  const stripes = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.8 });
  for (const [w, d, x, z] of [[PLOT + 0.6, 0.3, MID, -0.15], [PLOT + 0.6, 0.3, MID, PLOT + 0.15], [0.3, PLOT, -0.15, MID], [0.3, PLOT, PLOT + 0.15, MID]]) {
    world.add(mesh(new THREE.BoxGeometry(w, 0.16, d), stripes, x, -0.04, z, false));
  }
  props(world);
  crane(world);

  const tower = new THREE.Group();
  world.add(tower);
  const blocks = new Map();
  const record = new THREE.Group();
  world.add(record);

  const preview = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }));
  preview.scale.setScalar(1.02);
  preview.add(new THREE.LineSegments(EDGES, new THREE.LineBasicMaterial({ color: '#ffffff' })));
  preview.visible = false;
  world.add(preview);

  // ---------- weather props ----------
  const water = mesh(new THREE.BoxGeometry(400, 1, 400), new THREE.MeshStandardMaterial({ color: '#3f86c6', transparent: true, opacity: 0.6, roughness: 0.15 }), MID, 0, MID, false);
  water.visible = false;
  world.add(water);
  const wave = mesh(new THREE.BoxGeometry(8, 3.6, 120), new THREE.MeshStandardMaterial({ color: '#2a9d9a', transparent: true, opacity: 0.78, roughness: 0.2 }), 0, 1.8, MID, false);
  const foam = mesh(new THREE.BoxGeometry(1.2, 0.5, 120), new THREE.MeshStandardMaterial({ color: '#eefaff' }), 3.6, 1.8, 0, false);
  wave.add(foam);
  wave.visible = false;
  world.add(wave);
  const DROPS = 1500;
  const rainPos = new Float32Array(DROPS * 6);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#cfe3ff', transparent: true, opacity: 0.55 }));
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);
  const drops = Array.from({ length: DROPS }, () => [MID + (rand() - 0.5) * 60, rand() * 50, MID + (rand() - 0.5) * 60]);

  // ---------- public API ----------
  function sync(t, warn = new Set()) {
    for (const [k, m] of blocks) if (t[k] !== m.userData.m) { tower.remove(m); blocks.delete(k); }
    for (const c of cellsOf(t)) {
      let m = blocks.get(c.k);
      if (!m) {
        m = mesh(BOX, MATS[c.m], c.x + 0.5, c.y + 0.5, c.z + 0.5);
        m.userData = { k: c.k, m: c.m, cell: [c.x, c.y, c.z] };
        tower.add(m);
        blocks.set(c.k, m);
      }
      m.material = warn.has(c.k) ? WARN[c.m] : MATS[c.m];
    }
  }

  function setRecord(t) {
    record.clear();
    const mat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 });
    for (const c of cellsOf(t || {})) {
      const e = new THREE.LineSegments(EDGES, mat);
      e.position.set(c.x + 0.5, c.y + 0.5, c.z + 0.5);
      record.add(e);
    }
  }

  const ray = new THREE.Raycaster();
  function pick(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects([...blocks.values(), pad], false)[0];
    if (!hit) return null;
    if (hit.object === pad) return { place: [Math.floor(hit.point.x), 0, Math.floor(hit.point.z)], remove: null };
    const [x, y, z] = hit.object.userData.cell;
    const n = hit.face.normal;
    return { place: [x + Math.round(n.x), y + Math.round(n.y), z + Math.round(n.z)], remove: hit.object.userData.k };
  }

  function showPreview(cell, colour) {
    preview.visible = !!cell;
    if (!cell) return;
    const [x, y, z] = typeof cell === 'string' ? parse(cell) : cell;
    preview.position.set(x + 0.5, y + 0.5, z + 0.5);
    preview.material.color.set(colour);
  }

  function snapshot() {
    const was = [preview.visible, record.visible];
    preview.visible = record.visible = false;
    renderer.render(scene, camera);
    const src = renderer.domElement, out = canvas(160, 120);
    const s = Math.min(src.width / 4, src.height / 3);
    out.getContext('2d').drawImage(src, (src.width - s * 4) / 2, (src.height - s * 3) / 2, s * 4, s * 3, 0, 0, 160, 120);
    [preview.visible, record.visible] = was;
    return out.toDataURL('image/jpeg', 0.7);
  }

  // ---------- weather animation ----------
  let fx = null;
  const TINTS = { heat: ['#ff7a1a', 0.3], flood: ['#24476e', 0.28], typhoon: ['#16212e', 0.38], quake: ['#5b3a1e', 0.1], tsunami: ['#0e3b4a', 0.18] };
  function reset() {
    world.position.set(0, 0, 0);
    for (const m of blocks.values()) {
      const [x, y, z] = m.userData.cell;
      m.position.set(x + 0.5, y + 0.5, z + 0.5);
      m.rotation.set(0, 0, 0);
      m.material = MATS[m.userData.m];
    }
    water.visible = wave.visible = rain.visible = false;
    tint.style.opacity = 0;
    sun.color.set('#fff6e8');
    sun.intensity = 2.4;
  }

  function weather(now, dt) {
    const { id, lost, start, ms } = fx;
    const t = Math.min(1, (now - start) / ms);
    const power = Math.sin(Math.PI * Math.min(1, t / 0.75));
    const fall = Math.max(0, (t - 0.75) / 0.25);
    const [colour, strength] = TINTS[id];
    tint.style.background = colour;
    tint.style.opacity = strength * Math.max(power, id === 'heat' || fall ? 0.6 : 0);
    if (id === 'heat') { sun.color.set('#ffb36b'); sun.intensity = 2.4 + 1.6 * power; }
    world.position.x = id === 'quake' && !calm ? Math.sin(t * 95) * 0.22 * power : 0;
    world.position.z = id === 'quake' && !calm ? Math.cos(t * 71) * 0.12 * power : 0;
    for (const m of blocks.values()) {
      const [x, y, z] = m.userData.cell;
      const sway = !calm && (id === 'typhoon' || id === 'quake') ? Math.sin(t * (id === 'quake' ? 45 : 12)) * power * 0.04 * y : 0;
      m.position.set(x + 0.5 + sway, y + 0.5, z + 0.5);
      if (!lost.has(m.userData.k)) continue;
      m.material = t > 0.45 && (calm || Math.floor(t * 16) % 2) ? WARN[m.userData.m] : MATS[m.userData.m];
      if (fall) {
        m.position.y = Math.max(0.5, y + 0.5 - fall * fall * (y + 4));
        m.position.x += fall * 2.5 * ((x % 3) - 1);
        m.rotation.set(fall * 1.5 * ((z % 2) - 0.5), 0, fall * 2 * ((x % 2) - 0.5));
      }
    }
    rain.visible = id === 'flood' || id === 'typhoon';
    if (rain.visible) {
      const slant = id === 'typhoon' ? 2.2 : 0.2;
      drops.forEach((d, i) => {
        d[1] -= dt * 42;
        d[0] += dt * slant * 12;
        if (d[1] < 0) { d[1] += 50; d[0] = MID + (rand() - 0.5) * 60; }
        rainPos.set([d[0], d[1], d[2], d[0] - slant * 0.6, d[1] + 1, d[2]], i * 6);
      });
      rainGeo.attributes.position.needsUpdate = true;
    }
    const level = id === 'flood' ? 0.75 * Math.min(1, t * 2) : id === 'tsunami' ? 0.6 * Math.max(0, (t - 0.4) / 0.6) : 0;
    water.visible = level > 0;
    water.scale.y = Math.max(level, 0.01);
    water.position.y = level / 2 - 0.12;
    wave.visible = id === 'tsunami';
    wave.position.x = -45 + 110 * t;
  }

  function play(step, ms) {
    reset();
    fx = { id: step.hazard.id, lost: new Set(step.lost), start: performance.now(), ms };
    // A timer, not frames, ends it, so a hidden tab still finishes.
    return new Promise((resolve) => setTimeout(() => { fx = null; reset(); resolve(); }, ms));
  }

  // ---------- loop ----------
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    controls.update();
    if (fx) weather(now, dt);
    renderer.render(scene, camera);
  });

  return { canvas: renderer.domElement, sync, setRecord, pick, showPreview, snapshot, play, recenter };
}
