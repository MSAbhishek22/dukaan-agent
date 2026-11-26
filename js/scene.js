/*
 * Dukaan Agent — the 3D shop shelf.
 * One box per item in catalogue.json, grouped on shelf units by category.
 * Box height and colour come from the item's live stock: tall green = plenty,
 * amber = 5 or less, short red stub = finished. Booking in the chat calls
 * setStock() and the box shrinks here too — the shelf never lies about stock.
 *
 * The WebGL buffer is sized from the CANVAS element itself (clientWidth /
 * clientHeight), never from a wrapper — a wrapper-sized buffer squashes the
 * scene. Rendering pauses when the canvas is off-screen or the tab is hidden.
 */
import * as THREE from '../vendor/three.module.js';

const LOW = 5;
let scene = null;

function stockClass(stock) {
  if (stock <= 0) return 'out';
  if (stock <= LOW) return 'low';
  return 'ok';
}

function boxColor(item, stock) {
  const cls = stockClass(stock);
  if (cls === 'out') return new THREE.Color('#b3372a');
  if (cls === 'low') return new THREE.Color('#e8930c');
  // Healthy stock: deep shop greens, lightness varied a little per item so
  // neighbouring boxes do not melt into one green block.
  let h = 0;
  for (const ch of item.id) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const c = new THREE.Color();
  c.setHSL(0.355, 0.48, 0.26 + (h % 5) * 0.025);
  return c;
}

function boxHeight(stock, maxStock) {
  if (stock <= 0) return 0.1;
  return 0.25 + 0.6 * (stock / Math.max(maxStock, 1));
}

function makeLabel(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#0e3d1e';
  g.beginPath(); g.roundRect(4, 4, 504, 88, 18); g.fill();
  g.strokeStyle = '#e8930c'; g.lineWidth = 5;
  g.beginPath(); g.roundRect(7, 7, 498, 82, 15); g.stroke();
  g.fillStyle = '#fdf6df';
  g.font = '700 37px Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 52);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(4.4, 0.62, 1);
  return sp;
}

function init(items) {
  const canvas = document.getElementById('shelfCanvas');
  if (!canvas || scene) return;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const sc = new THREE.Scene();
  sc.background = new THREE.Color('#f7ecd2');
  sc.fog = new THREE.Fog('#f7ecd2', 26, 46);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 6.4, 20.5);

  sc.add(new THREE.AmbientLight('#fff4d6', 0.85));
  const sun = new THREE.DirectionalLight('#ffffff', 1.1);
  sun.position.set(6, 12, 9);
  sc.add(sun);
  const fill = new THREE.DirectionalLight('#ffe1a8', 0.35);
  fill.position.set(-8, 4, 6);
  sc.add(fill);

  // Floor — the shop's cement floor, one flat warm plane.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 30),
    new THREE.MeshStandardMaterial({ color: '#e4d3ab', roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  sc.add(floor);

  // Group items by category, keeping catalogue order.
  const cats = [];
  const byCat = new Map();
  for (const it of items) {
    if (!byCat.has(it.category)) { byCat.set(it.category, []); cats.push(it.category); }
    byCat.get(it.category).push(it);
  }

  const meshes = new Map(); // itemId -> {mesh, boardTop, maxStock, item}
  const pickables = [];
  const wood = new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: 0.9 });
  const backMat = new THREE.MeshStandardMaterial({ color: '#efe0ba', roughness: 1 });

  const UNIT_W = 5.5, UNIT_H = 3.9, GAP_X = 0.75, GAP_Y = 0.35;
  cats.forEach((cat, ci) => {
    const col = ci % 3, row = Math.floor(ci / 3);
    const ox = (col - 1) * (UNIT_W + GAP_X);
    const oy = (2 - row) * (UNIT_H + GAP_Y); // first category top-left
    const group = new THREE.Group();
    group.position.set(ox, oy, 0);

    const back = new THREE.Mesh(new THREE.BoxGeometry(UNIT_W, UNIT_H, 0.12), backMat);
    back.position.set(0, UNIT_H / 2, -0.42);
    group.add(back);

    const list = byCat.get(cat);
    const maxStock = Math.max(...list.map(i => i.stock), 1);
    list.forEach((item, idx) => {
      const board = Math.floor(idx / 5);
      const slot = idx % 5;
      const boardY = 0.25 + board * 1.1;
      if (slot === 0) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(UNIT_W - 0.2, 0.09, 0.95), wood);
        plank.position.set(0, boardY - 0.05, 0);
        group.add(plank);
      }
      const h = boxHeight(item.stock, maxStock);
      const geo = new THREE.BoxGeometry(0.8, 1, 0.58);
      geo.translate(0, 0.5, 0); // origin at the bottom: scaling grows upward from the board
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: boxColor(item, item.stock), roughness: 0.65,
      }));
      mesh.position.set(-UNIT_W / 2 + 0.62 + slot * 1.06, boardY, 0);
      mesh.scale.y = h;
      mesh.userData = { itemId: item.id, targetH: h };
      group.add(mesh);
      meshes.set(item.id, { mesh, maxStock, item });
      pickables.push(mesh);
    });

    // The label sits inside the top of the unit's own back panel, so it can
    // never be mistaken for the shelf above it.
    const label = makeLabel(cat);
    label.position.set(0, UNIT_H - 0.32, 0.35);
    group.add(label);
    sc.add(group);
  });

  // ---- picking ----
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  let selected = null;
  canvas.addEventListener('pointerdown', ev => {
    const rect = canvas.getBoundingClientRect();
    ptr.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(pickables, false);
    if (!hits.length) return;
    const entry = meshes.get(hits[0].object.userData.itemId);
    if (!entry) return;
    if (selected) selected.material.emissive.setHex(0x000000);
    selected = entry.mesh;
    selected.material.emissive.setHex(0x664400);
    if (window.__dukaanOnSelect) window.__dukaanOnSelect(entry.item);
  });

  // ---- sizing: buffer from the canvas element itself ----
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // ---- run / pause ----
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true, running = true;
  new IntersectionObserver(en => { visible = en[0].isIntersecting; }, { threshold: 0.05 })
    .observe(canvas);
  document.addEventListener('visibilitychange', () => { running = !document.hidden; });

  const clock = new THREE.Clock();
  (function loop() {
    requestAnimationFrame(loop);
    if (!visible || !running) return;
    const t = clock.getElapsedTime();
    if (!reduced) {
      camera.position.x = Math.sin(t * 0.25) * 0.7;
      camera.position.y = 6.4 + Math.sin(t * 0.18) * 0.25;
    }
    camera.lookAt(0, 5.9, 0);
    // Ease boxes toward their target height after a booking changes stock.
    meshes.forEach(({ mesh }) => {
      const target = mesh.userData.targetH;
      if (Math.abs(mesh.scale.y - target) > 0.005) {
        mesh.scale.y += (target - mesh.scale.y) * 0.12;
      }
    });
    renderer.render(sc, camera);
  })();

  scene = {
    setStock(id, stock) {
      const entry = meshes.get(id);
      if (!entry) return;
      entry.mesh.userData.targetH = boxHeight(stock, entry.maxStock);
      entry.mesh.material.color.copy(boxColor(entry.item, stock));
    },
  };
  window.DukaanScene = scene;
}

window.DukaanScene = { init, setStock: (id, s) => { if (scene) scene.setStock(id, s); } };
window.dispatchEvent(new Event('dukaan-scene-ready'));
