/* ==========================================================================
   MERRY CHRISTMAS — a constellation of the people I love
   Vanilla JS · canvas particles + polaroid layer
   ========================================================================== */
'use strict';

/* ---------- helpers ------------------------------------------------------ */
const TAU = Math.PI * 2;
const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const pad2 = (n) => String(n).padStart(2, '0');
const frac = (x) => x - Math.floor(x);

/* ---------- dom ---------------------------------------------------------- */
const bgCanvas = document.getElementById('bg');
const fgCanvas = document.getElementById('fg');
const bgx = bgCanvas.getContext('2d');
const fgx = fgCanvas.getContext('2d');

const photosEl = document.getElementById('photos');
const thumbsEl = document.getElementById('thumbs');
const countEl = document.getElementById('count');
const fileInput = document.getElementById('fileInput');
const toastEl = document.getElementById('toast');

const focusEl = document.getElementById('focus');
const focusImg = document.getElementById('focusImg');
const focusCap = document.getElementById('focusCap');
const focusIdx = document.getElementById('focusIdx');
const focusPrev = document.getElementById('focusPrev');
const focusNext = document.getElementById('focusNext');
const focusClose = document.getElementById('focusClose');

const selfieEl = document.getElementById('selfie');
const selfieVideo = document.getElementById('selfieVideo');
const selfieLabel = document.getElementById('selfieLabel');
const selfieClose = document.getElementById('selfieClose');
const selfieFallback = document.getElementById('selfieFallback');

const partyBtn = document.querySelector('[data-action="party"]');

/* ---------- constants ---------------------------------------------------- */
const MAX_PHOTOS = 12;
const motionOK = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ORB_COLORS = ['#ffd79a', '#ffc16f', '#ffa95e', '#ffe9c6', '#ff9a63', '#ffbf72'];

const CONFETTI_COLORS = [
  '#ffe3ad', '#ffc46a', '#ffa05a', '#ff7f63',
  '#f7ead2', '#6fe0c0', '#9ad57a', '#ffcbd4', '#ffd98a',
];

const PORTRAITS = [
  { emoji: '👩', label: 'MAMA',       c1: '#ffb36b', c2: '#a5384f' },
  { emoji: '👨', label: 'PAPA',       c1: '#8bb8ff', c2: '#22356e' },
  { emoji: '👵', label: 'GRANNY',     c1: '#ffd48a', c2: '#8a4b28' },
  { emoji: '👴', label: 'GRANDPA',    c1: '#b7d49b', c2: '#2b5543' },
  { emoji: '🧒', label: 'LITTLE ONE', c1: '#ffb7c9', c2: '#7c2b50' },
  { emoji: '🐶', label: 'THE DOG',    c1: '#ffc97d', c2: '#7a401d' },
  { emoji: '🐱', label: 'THE CAT',    c1: '#c9b3ff', c2: '#372668' },
  { emoji: '👨‍👩‍👧', label: 'US',     c1: '#8fe3cf', c2: '#134c4b' },
];

/* ---------- state -------------------------------------------------------- */
const state = {
  mode: 'scatter',      // 'scatter' | 'tree'
  treeMix: 0,
  party: false,
  focus: null,
};

let W = 0, H = 0, DPR = 1;
let CX = 0, CY = 0;

const TREE = { h: 0, apexY: 0, baseR: 0 };
const SC = { rx: 0, ry: 0, rz: 0 };

let time = 0;
let rot = -0.55;
let COS = 1, SIN = 0;
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

let photos = [];      // {src, label, tilt, default}
let photoEls = [];    // {wrap, card}
let sims = [];        // 3d spring state per photo

let orbs = [];
let confetti = [];
let stars = [];
let dust = [];
let bursts = [];

let ORB_SPRITES = [];
let noiseTile = null;

let userInteracted = false;
let partyTimer = 0;
let partyNextAt = 0;
let lastPointerDown = 0;

/* ==========================================================================
   Sprites & procedural photos
   ========================================================================== */

function hexA(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function makeOrbSprite(color) {
  const s = 160;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const h = s / 2;

  const g = x.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,251,238,1)');
  g.addColorStop(0.16, hexA(color, 0.95));
  g.addColorStop(0.42, hexA(color, 0.4));
  g.addColorStop(0.72, hexA(color, 0.1));
  g.addColorStop(1, hexA(color, 0));
  x.fillStyle = g;
  x.beginPath();
  x.arc(h, h, h, 0, TAU);
  x.fill();

  // faint bokeh rim
  x.globalCompositeOperation = 'lighter';
  const ring = x.createRadialGradient(h, h, h * 0.3, h, h, h * 0.49);
  ring.addColorStop(0, 'rgba(255,240,215,0)');
  ring.addColorStop(0.72, 'rgba(255,240,215,0.12)');
  ring.addColorStop(1, 'rgba(255,240,215,0)');
  x.fillStyle = ring;
  x.fillRect(0, 0, s, s);

  return c;
}

function buildNoise() {
  const s = 160;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const img = x.createImageData(s, s);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = Math.random() * 24;
  }
  x.putImageData(img, 0, 0);
  noiseTile = c;
}

function makePortrait(def) {
  const Wp = 480, Hp = 600;
  const c = document.createElement('canvas');
  c.width = Wp;
  c.height = Hp;
  const x = c.getContext('2d');

  const g = x.createLinearGradient(0, 0, Wp, Hp);
  g.addColorStop(0, def.c1);
  g.addColorStop(1, def.c2);
  x.fillStyle = g;
  x.fillRect(0, 0, Wp, Hp);

  // window light from the top-left
  const light = x.createRadialGradient(Wp * 0.26, Hp * 0.14, 0, Wp * 0.26, Hp * 0.14, Wp * 0.95);
  light.addColorStop(0, 'rgba(255,246,220,0.5)');
  light.addColorStop(1, 'rgba(255,246,220,0)');
  x.fillStyle = light;
  x.fillRect(0, 0, Wp, Hp);

  // out-of-focus bokeh
  for (let i = 0; i < 26; i++) {
    const bx = rand(0, Wp), by = rand(0, Hp), br = rand(8, 72);
    const bgGrad = x.createRadialGradient(bx, by, 0, bx, by, br);
    bgGrad.addColorStop(0, `rgba(255,238,196,${rand(0.05, 0.17).toFixed(3)})`);
    bgGrad.addColorStop(1, 'rgba(255,238,196,0)');
    x.fillStyle = bgGrad;
    x.beginPath();
    x.arc(bx, by, br, 0, TAU);
    x.fill();
  }

  // spotlight behind the subject
  const spot = x.createRadialGradient(Wp * 0.5, Hp * 0.42, 10, Wp * 0.5, Hp * 0.46, Wp * 0.52);
  spot.addColorStop(0, 'rgba(255,241,208,0.32)');
  spot.addColorStop(1, 'rgba(255,241,208,0)');
  x.fillStyle = spot;
  x.fillRect(0, 0, Wp, Hp);

  // subject
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `${Math.round(Wp * 0.5)}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  x.shadowColor = 'rgba(42,18,4,0.45)';
  x.shadowBlur = 46;
  x.shadowOffsetY = 24;
  x.fillText(def.emoji, Wp / 2, Hp * 0.47);
  x.shadowColor = 'transparent';
  x.shadowBlur = 0;
  x.shadowOffsetY = 0;

  // warm film grade
  x.globalCompositeOperation = 'soft-light';
  x.fillStyle = 'rgba(255,150,70,0.3)';
  x.fillRect(0, 0, Wp, Hp);
  x.globalCompositeOperation = 'source-over';

  // vignette
  const vig = x.createRadialGradient(Wp / 2, Hp / 2, Hp * 0.22, Wp / 2, Hp / 2, Hp * 0.78);
  vig.addColorStop(0, 'rgba(12,5,0,0)');
  vig.addColorStop(1, 'rgba(12,5,0,0.55)');
  x.fillStyle = vig;
  x.fillRect(0, 0, Wp, Hp);

  // grain
  if (noiseTile) {
    x.globalAlpha = 0.65;
    x.fillStyle = x.createPattern(noiseTile, 'repeat');
    x.fillRect(0, 0, Wp, Hp);
    x.globalAlpha = 1;
  }

  return {
    src: c.toDataURL('image/jpeg', 0.9),
    label: def.label,
    tilt: rand(-7, 7),
    default: true,
  };
}

function createDefaultPhotos() {
  photos = PORTRAITS.map(makePortrait);
}

/* ==========================================================================
   Geometry
   ========================================================================== */

function measure() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);

  const bgDpr = Math.min(DPR, 1.15);
  bgCanvas.width = Math.round(W * bgDpr);
  bgCanvas.height = Math.round(H * bgDpr);
  fgCanvas.width = Math.round(W * DPR);
  fgCanvas.height = Math.round(H * DPR);
  bgx.setTransform(bgDpr, 0, 0, bgDpr, 0, 0);
  fgx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const tray = W < 1360;
  const usableH = H - (tray ? 118 : 0);

  CX = W / 2;
  CY = usableH * (tray ? 0.66 : 0.615);

  TREE.h = Math.min(usableH * 0.66, 720);
  TREE.apexY = CY - TREE.h * 0.54;
  TREE.baseR = Math.min(TREE.h * 0.72, W * (W < 760 ? 0.42 : 0.34));

  SC.rx = Math.min(W * 0.33, 460);
  SC.ry = Math.min(usableH * 0.215, 190);
  SC.rz = SC.rx * 0.62;
}

/* ==========================================================================
   Particles
   ========================================================================== */

function buildOrbSprites() {
  ORB_SPRITES = ORB_COLORS.map(makeOrbSprite);
}

function createParticles() {
  orbs = [];
  confetti = [];

  const orbCount = W < 760 ? 340 : 780;
  for (let i = 0; i < orbCount; i++) {
    const big = Math.random() < 0.2;
    orbs.push({
      a: [rand(-W * 0.3, W * 0.3), rand(-H * 0.2, H * 0.2), rand(-180, 180)],
      s: [0, 0, 0],
      t: [0, 0, 0],
      u1: Math.random(), u2: Math.random(), u3: Math.random(), u4: Math.random(),
      r: big ? rand(24, 58) : rand(3.4, 15),
      big,
      spiral: Math.random() < 0.3,
      sprite: Math.floor(Math.random() * ORB_SPRITES.length),
      ph: rand(0, TAU),
      tw: rand(0.5, 1.8),
      halo: Math.random() < 0.2,
    });
  }

  const confCount = W < 760 ? 260 : 470;
  for (let i = 0; i < confCount; i++) {
    confetti.push({
      a: [rand(-W * 0.3, W * 0.3), rand(-H * 0.2, H * 0.2), rand(-180, 180)],
      s: [0, 0, 0],
      t: [0, 0, 0],
      u1: Math.random(), u2: Math.random(), u3: Math.random(), u4: Math.random(),
      w: rand(2, 5.2),
      hRatio: rand(0.4, 0.9),
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      rot: rand(0, TAU),
      spin: rand(-1.8, 1.8),
      ph: rand(0, TAU),
      halo: Math.random() < 0.3,
    });
  }

  buildStars();
  buildDust();
}

function buildStars() {
  stars = [];
  const count = Math.min(Math.round((W * H) / 8500), 260);
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rand(0, W),
      y: rand(0, H * 0.92),
      r: rand(0.6, 1.8),
      a: rand(0.1, 0.55),
      ph: rand(0, TAU),
      sp: rand(0.5, 2.2),
      z: rand(0.3, 1),
    });
  }
}

function buildDust() {
  dust = [];
  const n = W < 760 ? 10 : 18;
  for (let i = 0; i < n; i++) {
    dust.push({
      x: rand(0, W),
      y: rand(0, H),
      r: rand(18, 70),
      a: rand(0.035, 0.09),
      sprite: Math.floor(Math.random() * ORB_SPRITES.length),
      vy: rand(4, 14),
      sw: rand(0.15, 0.5),
      ph: rand(0, TAU),
    });
  }
}

function layoutParticle(p) {
  // scatter — soft ellipsoid around the centre
  const th = p.u3 * TAU;
  const ph = Math.acos(2 * p.u2 - 1);
  const rr = Math.pow(p.u1, 0.55);
  p.s[0] = Math.sin(ph) * Math.cos(th) * SC.rx * rr;
  p.s[1] = Math.cos(ph) * SC.ry * rr;
  p.s[2] = Math.sin(ph) * Math.sin(th) * SC.rz * rr;

  // tree — a spiral garland cone
  const h = 0.06 + 0.94 * Math.pow(p.u4, 0.85);
  const spread = p.halo ? 1.26 : (0.55 + 0.62 * p.u2);
  const rad = TREE.baseR * (0.12 + 0.88 * Math.pow(h, 0.92)) * spread;
  const ang = p.spiral
    ? h * TAU * 2.2 + (p.u2 - 0.5) * 1.5
    : p.u3 * TAU + h * 9;
  p.t[0] = Math.cos(ang) * rad;
  p.t[1] = (TREE.apexY - CY) + h * TREE.h;
  p.t[2] = Math.sin(ang) * rad * 0.7;
}

function layoutTargets() {
  for (const p of orbs) layoutParticle(p);
  for (const p of confetti) layoutParticle(p);
}

/* ==========================================================================
   Photos
   ========================================================================== */

function syncSims() {
  while (sims.length < photos.length) {
    const i = sims.length;
    sims.push({
      a: [rand(-W * 0.22, W * 0.22), rand(-H * 0.12, H * 0.12), rand(-160, 160)],
      dragX: 0,
      dragY: 0,
      ph: rand(0, TAU),
      tilt: photos[i] ? photos[i].tilt : rand(-7, 7),
      ry: rand(-10, 10),
    });
  }
  sims.length = photos.length;
}

function anchorFor(i, n) {
  const j = frac(i * 0.6180339887);

  if (state.mode === 'tree') {
    // two depth bands per side: far cards and near cards, each band holding
    // two cards far apart vertically — no crowded piles in the middle
    const hgt = 0.18 + 0.62 * (i / Math.max(1, n - 1));
    const side = i % 2 === 0 ? 1 : -1;
    const near = i % 4 >= 2;
    const rad = TREE.baseR * (near ? 0.26 : 0.6) * (0.55 + 0.55 * hgt);
    return [
      side * rad,
      (TREE.apexY - CY) + hgt * TREE.h,
      near ? 60 : -60,
    ];
  }

  // scatter — sunflower disc so every card has its own slot
  const theta = i * 2.39996 + 0.4;
  const rr = Math.sqrt((i + 0.6) / Math.max(n, 1));
  return [
    Math.cos(theta) * SC.rx * (0.22 + 0.72 * rr),
    Math.sin(theta) * SC.ry * (0.3 + 0.9 * rr),
    Math.sin(theta * 1.7) * SC.rz * 0.45,
  ];
}

function renderPhotos() {
  photosEl.innerHTML = '';
  photoEls = photos.map((p, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'photo-wrap';

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'polaroid';
    card.setAttribute('aria-label', `${p.label} — 点击查看`);

    const img = new Image();
    img.src = p.src;
    img.alt = p.label;
    img.draggable = false;

    const cap = document.createElement('span');
    cap.className = 'polaroid__cap';
    cap.textContent = p.label;

    card.append(img, cap);
    wrap.appendChild(card);
    photosEl.appendChild(wrap);

    bindDrag(card, i);
    return { wrap, card };
  });
  fitCards();
}

function fitCards() {
  for (const el of photoEls) {
    const w = el.card.offsetWidth;
    const h = el.card.offsetHeight;
    if (!w || !h) continue;
    el.card.style.left = `${-w / 2}px`;
    el.card.style.top = `${-h / 2}px`;
  }
}

function bindDrag(card, i) {
  let dragging = false;
  let moved = false;
  let startX = 0, startY = 0;
  let originX = 0, originY = 0;

  const down = (e) => {
    if (state.focus !== null) return;
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    originX = sims[i] ? sims[i].dragX : 0;
    originY = sims[i] ? sims[i].dragY : 0;
    try { card.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
  };

  const move = (e) => {
    if (!dragging || !sims[i]) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
    sims[i].dragX = originX + dx;
    sims[i].dragY = originY + dy;
    lastPointerDown = performance.now();
  };

  const up = (e) => {
    if (!dragging) return;
    dragging = false;
    try { card.releasePointerCapture(e.pointerId); } catch (_) { /* noop */ }
    if (moved) {
      // springs pull the photo back home
      if (sims[i]) sims[i].release = true;
    } else {
      openFocus(i);
    }
  };

  card.addEventListener('pointerdown', down);
  card.addEventListener('pointermove', move);
  card.addEventListener('pointerup', up);
  card.addEventListener('pointercancel', () => { dragging = false; });
  card.addEventListener('click', (e) => {
    if (e.detail === 0) openFocus(i); // keyboard activation
  });
}

function updatePhotos(dt) {
  if (!photoEls.length) return;

  const k = 1 - Math.exp(-dt * 3.2);
  const bob = motionOK ? 1 : 0;
  const n = photos.length;

  for (let i = 0; i < n; i++) {
    const el = photoEls[i];
    const s = sims[i];
    if (!el || !s) continue;

    const target = anchorFor(i, n);
    s.a[0] += (target[0] - s.a[0]) * k;
    s.a[1] += (target[1] - s.a[1]) * k;
    s.a[2] += (target[2] - s.a[2]) * k;

    s.dragX *= Math.max(0, 1 - dt * 3.6);
    s.dragY *= Math.max(0, 1 - dt * 3.6);

    const x = s.a[0] + Math.sin(time * 0.45 + s.ph) * 7 * bob;
    const y = s.a[1] + Math.cos(time * 0.36 + s.ph * 1.4) * 6 * bob;
    const z = s.a[2];

    // photos keep their own slow, shallow angle: the fast particle rotation
    // would fold the four columns into the centre every few seconds
    const prot = -0.16 + Math.sin(time * 0.09) * 0.05;
    const pc = Math.cos(prot);
    const ps = Math.sin(prot);
    const rx = x * pc - z * ps;
    const rz = x * ps + z * pc;
    const persp = 900 / (900 + rz * 0.85);

    const sx = CX + rx * persp + pointer.x * 20 * (persp - 0.75) + s.dragX;
    const sy = CY + y * persp + pointer.y * 16 * (persp - 0.75) + s.dragY;

    const base = 0.86 + 0.3 * frac(i * 0.37);
    const scale = clamp(persp * base, 0.55, 1.45);

    el.wrap.style.transform = `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(2)}px, 0)`;
    el.wrap.style.zIndex = String(300 + Math.round(persp * 100));
    el.card.style.transform =
      `rotateY(${((s.ry ?? 0) + Math.sin(time * 0.22 + s.ph) * 1.6).toFixed(2)}deg) ` +
      `rotate(${(s.tilt + Math.sin(time * 0.28 + s.ph) * 1.3).toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    el.card.style.opacity = String(clamp(0.5 + (persp - 0.7) * 1.05, 0.45, 1));
  }
}

/* ==========================================================================
   Drawing
   ========================================================================== */

function drawStars() {
  bgx.globalCompositeOperation = 'lighter';
  for (const s of stars) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * s.sp + s.ph));
    bgx.globalAlpha = s.a * tw;
    bgx.fillStyle = '#ffeccd';
    bgx.fillRect(
      s.x + pointer.x * 10 * s.z,
      s.y + pointer.y * 8 * s.z,
      s.r,
      s.r
    );
  }
}

function drawConfetti(dt) {
  const k = 1 - Math.exp(-dt * 4.2);
  bgx.globalCompositeOperation = 'source-over';

  for (const p of confetti) {
    const target = state.mode === 'tree' ? p.t : p.s;
    p.a[0] += (target[0] - p.a[0]) * k;
    p.a[1] += (target[1] - p.a[1]) * k;
    p.a[2] += (target[2] - p.a[2]) * k;

    const x = p.a[0] + Math.sin(time * 0.6 + p.ph) * 3;
    const y = p.a[1] + Math.cos(time * 0.52 + p.ph * 1.6) * 3;
    const z = p.a[2];

    const rx = x * COS - z * SIN;
    const rz = x * SIN + z * COS;
    const persp = 900 / (900 + rz * 0.85);
    const sx = CX + rx * persp + pointer.x * 16 * (persp - 0.75);
    const sy = CY + y * persp + pointer.y * 12 * (persp - 0.75);

    p.rot += p.spin * dt;

    const w = p.w * persp;
    const h = p.w * p.hRatio * persp;
    if (sx < -w - 20 || sx > W + w + 20 || sy < -h - 20 || sy > H + h + 20) continue;

    const depth = clamp((persp - 0.72) / 0.8, 0, 1);
    bgx.save();
    bgx.translate(sx, sy);
    bgx.rotate(p.rot + rz * 0.0012);
    bgx.globalAlpha = 0.42 + depth * 0.5;
    bgx.fillStyle = p.color;
    bgx.fillRect(-w / 2, -h / 2, w, h);
    bgx.restore();
  }
}

function drawOrbs(dt) {
  const k = 1 - Math.exp(-dt * 4.2);
  const wx = pointer.x * 16;
  const wy = pointer.y * 12;

  bgx.globalCompositeOperation = 'lighter';

  for (const p of orbs) {
    const target = state.mode === 'tree' ? p.t : p.s;
    p.a[0] += (target[0] - p.a[0]) * k;
    p.a[1] += (target[1] - p.a[1]) * k;
    p.a[2] += (target[2] - p.a[2]) * k;

    const x = p.a[0] + (motionOK ? Math.sin(time * 0.55 + p.ph) * 3.2 : 0);
    const y = p.a[1] + (motionOK ? Math.cos(time * 0.47 + p.ph * 1.7) * 3.2 : 0);
    const z = p.a[2];

    const rx = x * COS - z * SIN;
    const rz = x * SIN + z * COS;
    const persp = 900 / (900 + rz * 0.85);
    const sx = CX + rx * persp + wx * (persp - 0.75);
    const sy = CY + y * persp + wy * (persp - 0.75);

    const size = p.r * persp;
    if (sx < -size - 40 || sx > W + size + 40 || sy < -size - 40 || sy > H + size + 40) continue;

    const depth = clamp((persp - 0.72) / 0.8, 0, 1);
    const tw = 0.8 + 0.2 * Math.sin(time * p.tw + p.ph);
    bgx.globalAlpha = (p.big ? 0.36 : 0.28 + depth * 0.5) * tw;
    bgx.drawImage(ORB_SPRITES[p.sprite], sx - size, sy - size, size * 2, size * 2);
  }
}

function drawTreeStar() {
  if (state.treeMix < 0.02) return;

  const x = 0, y = TREE.apexY - CY, z = 0;
  const rx = x * COS - z * SIN;
  const rz = x * SIN + z * COS;
  const persp = 900 / (900 + rz * 0.85);
  const sx = CX + rx * persp;
  const sy = CY + y * persp;

  const pulse = 0.85 + 0.15 * Math.sin(time * 1.6);
  const alpha = state.treeMix * pulse;

  bgx.save();
  bgx.translate(sx, sy);
  bgx.globalAlpha = 1;
  bgx.globalCompositeOperation = 'lighter';

  const glow = bgx.createRadialGradient(0, 0, 0, 0, 0, 78);
  glow.addColorStop(0, `rgba(255,250,232,${0.8 * alpha})`);
  glow.addColorStop(0.22, `rgba(255,222,168,${0.38 * alpha})`);
  glow.addColorStop(1, 'rgba(255,200,120,0)');
  bgx.fillStyle = glow;
  bgx.beginPath();
  bgx.arc(0, 0, 78, 0, TAU);
  bgx.fill();

  bgx.rotate(Math.sin(time * 0.25) * 0.14);
  bgx.beginPath();
  const outer = 34, inner = 5.5;
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) bgx.moveTo(px, py);
    else bgx.lineTo(px, py);
  }
  bgx.closePath();
  bgx.fillStyle = `rgba(255,244,214,${0.9 * alpha})`;
  bgx.fill();

  bgx.restore();
}

function drawScene(dt) {
  bgx.clearRect(0, 0, W, H);

  // warm halo behind the constellation
  const gy = CY - TREE.h * 0.18;
  const glow = bgx.createRadialGradient(CX, gy, 0, CX, gy, Math.max(TREE.h, W * 0.3) * 0.95);
  glow.addColorStop(0, 'rgba(255,172,100,0.12)');
  glow.addColorStop(0.55, 'rgba(255,138,66,0.055)');
  glow.addColorStop(1, 'rgba(255,120,50,0)');
  bgx.globalCompositeOperation = 'lighter';
  bgx.fillStyle = glow;
  bgx.fillRect(0, 0, W, H);
  bgx.globalCompositeOperation = 'source-over';

  drawStars();
  drawConfetti(dt);
  drawOrbs(dt);
  drawTreeStar();
  bgx.globalAlpha = 1;
  bgx.globalCompositeOperation = 'source-over';
}

/* ---------- foreground: floating dust + confetti bursts ------------------ */

function drawForeground(dt) {
  fgx.clearRect(0, 0, W, H);

  fgx.globalCompositeOperation = 'lighter';
  for (const d of dust) {
    const span = H + 180;
    const y = ((d.y - time * d.vy) % span + span) % span - 90;
    const x = d.x + Math.sin(time * d.sw + d.ph) * 46;
    fgx.globalAlpha = d.a;
    fgx.drawImage(ORB_SPRITES[d.sprite], x - d.r, y - d.r, d.r * 2, d.r * 2);
  }

  if (state.party && time > partyNextAt) {
    burstAt(rand(W * 0.12, W * 0.88), rand(H * 0.06, H * 0.3), 46, 0.85);
    partyNextAt = time + rand(0.45, 1.0);
  }

  updateBursts(dt);

  fgx.globalCompositeOperation = 'source-over';
  for (const b of bursts) {
    const t = b.life / b.max;
    const a = t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88;
    if (a <= 0) continue;
    fgx.save();
    fgx.translate(b.x, b.y);
    fgx.rotate(b.rot);
    fgx.globalAlpha = Math.max(0, a);
    fgx.fillStyle = b.color;
    fgx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    fgx.restore();
  }

  fgx.globalAlpha = 1;
}

function burstAt(x, y, n, spread) {
  if (bursts.length > 900) return;
  spread = spread || 1;
  for (let i = 0; i < n; i++) {
    const ang = rand(0, TAU);
    const speed = rand(50, 380) * spread;
    bursts.push({
      x, y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed - rand(40, 180) * spread,
      g: rand(620, 900),
      rot: rand(0, TAU),
      vr: rand(-7, 7),
      w: rand(2, 6),
      h: rand(3, 9),
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      life: 0,
      max: rand(1.1, 2.2),
    });
  }
}

function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life += dt;
    if (b.life > b.max) {
      bursts.splice(i, 1);
      continue;
    }
    b.vy += b.g * dt;
    b.vx *= 1 - dt * 0.4;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.rot += b.vr * dt;
  }
}

/* ==========================================================================
   Loop
   ========================================================================== */

let last = performance.now();

function tick(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  time += dt * (motionOK ? 1 : 0.3);

  pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 5);
  pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 5);

  rot += dt * (motionOK ? 1 : 0.25) * (state.party ? 0.3 : 0.1);
  COS = Math.cos(rot);
  SIN = Math.sin(rot);

  state.treeMix += ((state.mode === 'tree' ? 1 : 0) - state.treeMix) * Math.min(1, dt * 2.4);

  updatePhotos(dt);
  drawScene(dt);
  drawForeground(dt);

  requestAnimationFrame(tick);
}

/* ==========================================================================
   UI
   ========================================================================== */

function setMode(mode) {
  if (mode !== 'scatter' && mode !== 'tree') return;
  if (state.mode === mode) return;
  state.mode = mode;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
}

function padCount() {
  countEl.textContent = `${pad2(photos.length)} / ${MAX_PHOTOS}`;
}

function renderThumbs() {
  thumbsEl.innerHTML = '';

  photos.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'thumb';
    b.title = p.label;
    const img = document.createElement('img');
    img.src = p.src;
    img.alt = p.label;
    b.appendChild(img);
    b.addEventListener('click', () => openFocus(i));
    thumbsEl.appendChild(b);
  });

  padCount();
  markThumb();
}

function markThumb() {
  const kids = [...thumbsEl.children];
  kids.forEach((el, i) => el.classList.toggle('is-active', state.focus === i));
}

function openFocus(i) {
  if (!photos.length) return;
  const idx = ((i % photos.length) + photos.length) % photos.length;
  state.focus = idx;
  const p = photos[idx];

  focusImg.src = p.src;
  focusImg.alt = p.label;
  focusCap.textContent = p.label;
  focusIdx.textContent = `${pad2(idx + 1)} / ${pad2(photos.length)}`;

  focusEl.classList.add('open');
  focusEl.setAttribute('aria-hidden', 'false');
  markThumb();

  const el = photoEls[idx];
  if (el) {
    const r = el.card.getBoundingClientRect();
    burstAt(r.left + r.width / 2, r.top + r.height / 2, 20, 0.5);
  }
}

function closeFocus() {
  state.focus = null;
  focusEl.classList.remove('open');
  focusEl.setAttribute('aria-hidden', 'true');
  markThumb();
}

function stepFocus(dir) {
  if (state.focus === null) return;
  openFocus(state.focus + dir);
}

/* ---------- party -------------------------------------------------------- */

function toggleParty(force) {
  const on = typeof force === 'boolean' ? force : !state.party;
  if (on === state.party) return;

  state.party = on;
  document.body.classList.toggle('is-party', on);
  partyBtn.classList.toggle('active', on);

  if (on) {
    burstAt(W / 2, H * 0.32, 110, 1.15);
    partyNextAt = time + 0.4;
    clearTimeout(partyTimer);
    partyTimer = setTimeout(() => toggleParty(false), 7000);
  } else {
    clearTimeout(partyTimer);
  }
}

/* ---------- selfie ------------------------------------------------------- */

let selfieStream = null;

async function toggleSelfie() {
  if (selfieEl.classList.contains('on')) {
    stopSelfie();
    return;
  }

  selfieEl.classList.add('on');
  selfieEl.classList.remove('failed', 'live');
  selfieLabel.textContent = 'Selfie · Connecting';

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('unsupported');
    }
    selfieStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    selfieVideo.srcObject = selfieStream;
    await selfieVideo.play().catch(() => {});
    selfieEl.classList.add('live');
    selfieLabel.textContent = 'Selfie · Live';
  } catch (err) {
    selfieEl.classList.add('failed');
    selfieEl.classList.remove('live');
    selfieLabel.textContent = 'Selfie · Off';
    selfieFallback.innerHTML = '<strong>NO CAMERA</strong><small>这里会实时出现你，用手机打开更妙</small>';
  }
}

function stopSelfie() {
  selfieEl.classList.remove('on', 'live', 'failed');
  if (selfieStream) {
    selfieStream.getTracks().forEach((t) => t.stop());
    selfieStream = null;
  }
  selfieVideo.srcObject = null;
}

/* ---------- uploads ------------------------------------------------------ */

function labelFromFile(file) {
  let base = file.name.replace(/\.[^.]+$/, '').trim();
  // camera / messenger exports carry meaningless names — give them a warm default
  base = base
    .replace(/^(img|dsc|dscn|pxl|mvimg|screenshot|wechat|mmexport|photo|image)[-_ ]*\d*[-_ ]*/i, '')
    .replace(/^[\d_-]+/, '')
    .replace(/[_-]?\d{6,}.*$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!base || base.length < 2) return 'MY PEOPLE';
  return base.slice(0, 12).toUpperCase();
}

function addFiles(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;

  const allDefault = photos.every((p) => p.default);
  const next = allDefault ? [] : photos.slice();

  for (const f of files) {
    if (next.length >= MAX_PHOTOS) {
      toast(`最多 ${MAX_PHOTOS} 张照片`);
      break;
    }
    next.push({
      src: URL.createObjectURL(f),
      label: labelFromFile(f),
      tilt: rand(-7, 7),
      default: false,
    });
  }

  if (!next.length) return;

  photos = next;
  sims = [];
  syncSims();
  renderPhotos();
  renderThumbs();
  closeFocus();

  toast(allDefault
    ? `已换成你的照片 · ${photos.length} 张`
    : `已添加 · 共 ${photos.length} 张`);
}

let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

/* ---------- events ------------------------------------------------------- */

function bindUI() {
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
    btn.addEventListener('click', () => {
      userInteracted = true;
      setMode(btn.dataset.mode);
    });
  });

  document.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      userInteracted = true;
      const action = btn.dataset.action;
      if (action === 'party') toggleParty();
      if (action === 'selfie') toggleSelfie();
      if (action === 'focus') {
        if (state.focus !== null) stepFocus(1);
        else openFocus(0);
      }
    });
  });

  focusPrev.addEventListener('click', () => stepFocus(-1));
  focusNext.addEventListener('click', () => stepFocus(1));
  focusClose.addEventListener('click', closeFocus);
  focusEl.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', closeFocus);
  });

  selfieClose.addEventListener('click', stopSelfie);

  fileInput.addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });

  window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / W - 0.5) * 2;
    pointer.ty = (e.clientY / H - 0.5) * 2;
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.focus !== null) closeFocus();
      return;
    }

    if (state.focus !== null) {
      if (e.key === 'ArrowLeft') stepFocus(-1);
      if (e.key === 'ArrowRight') stepFocus(1);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      burstAt(rand(W * 0.2, W * 0.8), rand(H * 0.3, H * 0.55), 80, 1);
      return;
    }

    const k = e.key.toLowerCase();
    if (k === 't') { userInteracted = true; setMode('tree'); }
    if (k === 's') { userInteracted = true; setMode('scatter'); }
    if (k === 'p') { userInteracted = true; toggleParty(); }
  });

  // drag & drop photos anywhere
  let dragDepth = 0;
  const isFileDrag = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');

  window.addEventListener('dragenter', (e) => {
    if (!isFileDrag(e)) return;
    dragDepth++;
    document.body.classList.add('dropping');
  });
  window.addEventListener('dragover', (e) => {
    if (isFileDrag(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove('dropping');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dropping');
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      measure();
      layoutTargets();
      buildStars();
      buildDust();
      fitCards();
    }, 140);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) last = performance.now();
  });
}

/* ==========================================================================
   Boot
   ========================================================================== */

function boot() {
  buildNoise();
  buildOrbSprites();
  createDefaultPhotos();

  measure();
  createParticles();
  layoutTargets();

  syncSims();
  renderPhotos();
  renderThumbs();

  bindUI();

  requestAnimationFrame(tick);

  requestAnimationFrame(() => document.body.classList.add('ready'));

  // intro: scatter first, then the tree quietly assembles itself
  setTimeout(() => {
    if (!userInteracted) setMode('tree');
  }, 2400);
}

boot();

