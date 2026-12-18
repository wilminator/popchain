// Pop chain — the whole game loop.
// Physics and rules live here; how things look lives in skins.js.
import { SKINS, pickSkin, seasonalSkin } from './skins.js';

const $ = id => document.getElementById(id);

// ======================= Saved data =======================
// localStorage can be missing (private mode) or full, so every access is wrapped.
const STORE = 'popchain.v1';
function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch {} }
const saved = Object.assign({ best: 0, skin: 'seasonal', tuning: {} }, load());

// ======================= Tuning =======================
const KNOBS = [
  // key,         label,                          min,  max, step, default
  ['gravity',    'Gravity',                        100, 1500,  50, 500],
  ['vy0',        'Max starting fall speed',          0,  400,  10, 80],
  ['vx0',        'Max sideways speed',               0,  300,  10, 60],
  ['spawn',      'Items per second at start',      0.2,    3, 0.1, 0.8],
  ['ramp',       'Extra items/sec each minute',      0,    3, 0.1, 0.6],
  ['bonus',      'Hit bonus (extra upward speed)',   0,  400,  10, 120],
  ['minLaunch',  'Minimum tap launch speed',         0,  800,  20, 300],
  ['wallKick',   'Wall bounce kick',                 0,  300,  10, 80],
  ['size',       'Item size',                       12,   44,   1, 28],
];
const DEFAULTS = Object.fromEntries(KNOBS.map(k => [k[0], k[5]]));
const S = { ...DEFAULTS, ...saved.tuning };   // S = current settings

function buildKnobs() {
  $('knobs').innerHTML = KNOBS.map(([k, l, mn, mx, st]) =>
    `<label>${l}<output id="o-${k}">${S[k]}</output>
     <input type="range" id="k-${k}" min="${mn}" max="${mx}" step="${st}" value="${S[k]}"></label>`).join('');
  for (const [k] of KNOBS) {
    $('k-' + k).addEventListener('input', e => {
      S[k] = +e.target.value; $('o-' + k).textContent = e.target.value;
      saved.tuning[k] = S[k]; save();
    });
  }
}
$('resetKnobs').addEventListener('click', () => { Object.assign(S, DEFAULTS); saved.tuning = {}; save(); buildKnobs(); });

// ======================= Skins =======================
let skin = pickSkin(saved.skin);
function buildSkinPicker() {
  $('skin').innerHTML =
    `<option value="seasonal">Seasonal (today: ${seasonalSkin().name})</option>` +
    SKINS.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  $('skin').value = saved.skin;
}
$('skin').addEventListener('change', e => { saved.skin = e.target.value; save(); applySkin(); });
function applySkin() {
  skin = pickSkin(saved.skin);
  document.body.classList.toggle('light', !!skin.light);
  document.querySelector('meta[name=theme-color]').content = skin.sky[0];
  sky = null; // rebuild the background gradient next frame
}

// ======================= Canvas =======================
// The canvas is drawn at the screen's real pixel density so it stays sharp,
// but all game maths uses CSS pixels (W × H).
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, sky = null;
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 3);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sky = null;
}
addEventListener('resize', resize);
resize();

// ======================= Game state =======================
const WALL = 14;        // bumper width on each side, in CSS pixels
let mode = 'menu';      // 'menu' | 'play' | 'paused' | 'over'
let items, fx, wallHits, score, hearts, elapsed, spawnAcc, bestChain, clock = 0;

function newGame() {
  items = []; fx = []; wallHits = [];
  score = 0; hearts = 100; elapsed = 0; spawnAcc = 0; bestChain = 0;
  show(null); setMode('play');
}

function spawn() {
  const r = S.size * (0.8 + Math.random() * 0.4);
  items.push({
    x: WALL + r + Math.random() * (W - 2 * WALL - 2 * r),
    y: -r,
    vx: (Math.random() * 2 - 1) * S.vx0,
    vy: Math.random() * S.vy0,          // +y is DOWN on a canvas
    r,
    k: Math.random() * 1e6 | 0,         // which drawing (taken modulo the skin's kinds)
    c: Math.random() * 1e6 | 0,         // which colour (modulo the skin's colours)
    rot: (Math.random() - .5) * .6, spin: (Math.random() - .5) * 2,
    rising: false,                      // true once tapped or hit
    chain: 0,                           // 0 = tapped directly, 1 = hit by a tapped item, ...
  });
}

// Remove an item and award 1 point plus 1 per link of chain depth.
function pop(o) {
  o.dead = true;
  const pts = 1 + o.chain;
  score += pts;
  bestChain = Math.max(bestChain, o.chain);
  fx.push({ x: o.x, y: Math.max(o.y, 60), t: 0, color: skin.colors[o.c % skin.colors.length],
            text: o.chain ? `+${pts} chain ${o.chain}` : '+1' });
}

// ======================= Input =======================
// pointerdown fires for mouse, touch and pen alike, and fires immediately
// (a 'click' on phones can lag and needs a lift of the finger).
cv.addEventListener('pointerdown', e => {
  if (mode !== 'play') return;
  const px = e.clientX, py = e.clientY;
  for (let i = items.length - 1; i >= 0; i--) {   // topmost first
    const o = items[i];
    if (o.rising || o.dead) continue;
    const pad = 10;                               // forgiveness for small fingers
    if ((o.x - px) ** 2 + (o.y - py) ** 2 <= (o.r + pad) ** 2) {
      o.vy = -Math.max(Math.abs(o.vy), S.minLaunch);
      o.rising = true; o.chain = 0;
      break;
    }
  }
});

// ======================= Physics =======================
function step(dt) {
  elapsed += dt;
  spawnAcc += dt * (S.spawn + S.ramp * elapsed / 60);
  while (spawnAcc >= 1) { spawnAcc--; spawn(); }

  for (const o of items) {
    if (o.dead) continue;
    const wasRising = o.vy < 0;
    o.vy += S.gravity * dt;
    o.x += o.vx * dt; o.y += o.vy * dt;
    if (skin.spin) o.rot += o.spin * dt;

    // Bumper walls: reflect, and make sure it leaves with at least wallKick speed inward.
    const left = WALL + o.r, right = W - WALL - o.r;
    if (o.x < left)  { o.x = left;  o.vx =  Math.max(Math.abs(o.vx), S.wallKick); wallHits.push({ side: 0, y: o.y, t: 0 }); }
    if (o.x > right) { o.x = right; o.vx = -Math.max(Math.abs(o.vx), S.wallKick); wallHits.push({ side: 1, y: o.y, t: 0 }); }

    if (o.rising && wasRising && o.vy >= 0) { pop(o); continue; }   // top of the arc
    if (o.y - o.r > H) { o.dead = true; hearts--; }                  // reached the bottom
  }

  // A rising item that touches another hands over its speed plus the bonus, then pops.
  for (const a of items) {
    if (a.dead || !a.rising || a.vy >= 0) continue;
    for (const b of items) {
      if (b === a || b.dead) continue;
      if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > (a.r + b.r) ** 2) continue;
      if (b.rising && b.vy < a.vy) continue;   // already rising faster: leave it
      b.vy = a.vy - S.bonus;
      b.vx += a.vx * 0.5;
      b.rising = true;
      b.chain = a.chain + 1;
      pop(a);
      break;
    }
  }

  items = items.filter(o => !o.dead);
  for (const f of fx) f.t += dt;
  fx = fx.filter(f => f.t < .9);

  if (hearts <= 0) gameOver();
}

function gameOver() {
  hearts = 0; setMode('over');
  const isBest = score > saved.best;
  if (isBest) { saved.best = score; save(); }
  $('finalScore').textContent = score;
  $('finalNote').textContent = (isBest ? 'New best score! ' : `Best ${saved.best}. `) +
    `Longest chain ${bestChain}, lasted ${Math.round(elapsed)} seconds.`;
  show('over');
}

// ======================= Drawing =======================
function draw(dt) {
  clock += dt;
  wallHits = wallHits.filter(h => (h.t += dt) < .35);

  // Sky gradient is cached: building it every frame is wasted work.
  if (!sky) { sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, skin.sky[0]); sky.addColorStop(1, skin.sky[1]); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  skin.decor?.(ctx, W, H, clock);

  // Bumper walls, with a glow where something just bounced.
  for (const side of [0, 1]) {
    const x = side ? W - WALL : 0;
    const g = ctx.createLinearGradient(x, 0, x + WALL, 0);
    g.addColorStop(side ? 1 : 0, skin.wall); g.addColorStop(side ? 0 : 1, skin.wall + '88');
    ctx.fillStyle = g; ctx.fillRect(x, 0, WALL, H);
  }
  for (const h of wallHits) {
    ctx.globalAlpha = 1 - h.t / .35;
    ctx.fillStyle = '#fff';
    ctx.fillRect(h.side ? W - WALL : 0, h.y - 30, WALL, 60);
    ctx.globalAlpha = 1;
  }
  // Danger strip along the bottom.
  ctx.fillStyle = '#ff5d7a55'; ctx.fillRect(0, H - 5, W, 5);

  if (items) for (const o of items) {
    const drawItem = skin.kinds[o.k % skin.kinds.length];
    drawItem(ctx, { x: o.x, y: o.y, r: o.r, rot: skin.spin ? o.rot : 0, color: skin.colors[o.c % skin.colors.length] });
    if (o.rising) {   // a ring marks items that are flying and will pop
      ctx.strokeStyle = skin.light ? '#1b164099' : '#ffffffcc'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 5, 0, Math.PI * 2); ctx.stroke();
    }
  }
  if (fx) for (const f of fx) {
    const k = f.t / .9;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = f.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(f.x, f.y, 10 + k * 40, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = skin.light ? '#1b1640' : '#fff';
    ctx.font = '600 20px Fredoka, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y - 20 - k * 30);
    ctx.globalAlpha = 1;
  }
  if (mode !== 'menu') { $('score').textContent = score; $('hearts').textContent = '♥ ' + hearts; }
}

// ======================= Main loop =======================
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);   // cap so a hiccup can't teleport items
  last = now;
  if (mode === 'play') step(dt);
  draw(mode === 'paused' ? 0 : dt);
  requestAnimationFrame(frame);
}

// ======================= Screens =======================
let settingsReturn = 'menu';
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
}
function setMode(m) {
  mode = m;
  $('hud').hidden = m === 'menu';
}
function pause() { if (mode === 'play') { setMode('paused'); show('paused'); } }
function toMenu() { items = []; fx = []; setMode('menu'); $('bestMenu').textContent = saved.best; show('menu'); }

$('play').addEventListener('click', newGame);
$('again').addEventListener('click', newGame);
$('pauseBtn').addEventListener('click', pause);
$('resume').addEventListener('click', () => { show(null); setMode('play'); });
$('quit').addEventListener('click', toMenu);
$('toMenu').addEventListener('click', toMenu);
$('openSettings').addEventListener('click', () => { settingsReturn = 'menu'; show('settings'); });
$('pauseSettings').addEventListener('click', () => { settingsReturn = 'paused'; show('settings'); });
$('closeSettings').addEventListener('click', () => show(settingsReturn));
// Switching apps or locking the phone pauses the game, so no hearts are lost while away.
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'p') mode === 'play' ? pause() : mode === 'paused' && $('resume').click(); });

// ======================= Install as an app =======================
// Chrome/Edge/Android fire beforeinstallprompt when the site qualifies as a PWA.
// We keep the event and show our own Install button. iPhone has no such event:
// there, people use Share > Add to Home Screen.
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install').hidden = false; });
$('install').addEventListener('click', async () => {
  if (!installEvt) return;
  installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('install').hidden = true;
});
addEventListener('appinstalled', () => { $('install').hidden = true; });

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ======================= Start =======================
buildKnobs(); buildSkinPicker(); applySkin();
items = []; fx = []; wallHits = [];
$('bestMenu').textContent = saved.best;
requestAnimationFrame(frame);

// Handy for testing in the browser console: popchain.skin('easter')
window.popchain = { skin: id => { saved.skin = id; applySkin(); }, state: () => ({ mode, score, hearts, items: items.length }) };
