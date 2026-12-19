// Pop chain — the whole game loop.
// Physics and rules live here; how things look lives in skins.js.
import { SKINS, pickSkin, seasonalSkin } from './skins.js';
import { unlock, setMuted, sfx } from './sound.js';

const $ = id => document.getElementById(id);

// ======================= Saved data =======================
// localStorage can be missing (private mode) or full, so every access is wrapped.
const STORE = 'popchain.v1';
function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch {} }
const saved = Object.assign({ best: 0, skin: 'seasonal', tuning: {}, muted: false, speed: 2, amount: 2 }, load());

// ======================= Player settings =======================
// Two simple sliders for everyone. Each notch is a multiplier on the tuning below.
const SPEED  = [{ label: 'Super slow', k: 0.45 }, { label: 'Slow', k: 0.7 }, { label: 'Normal', k: 1 }, { label: 'Fast', k: 1.4 }, { label: 'Super fast', k: 1.9 }];
const AMOUNT = [{ label: 'Just a few', k: 0.5 }, { label: 'Fewer', k: 0.75 }, { label: 'Normal', k: 1 }, { label: 'Lots', k: 1.4 }, { label: 'Tons!', k: 2 }];
// Faster falling means stronger gravity, which would also make every launch
// lower. Scaling launch speeds by the square root of the gravity change keeps
// launches reaching the same height (height = speed² / 2·gravity).
const lift = () => Math.sqrt(SPEED[saved.speed].k);

// The full tuning knobs are for testing, so only preview copies show them.
// On the real site everyone gets the defaults plus the two sliders above.
const DEV = location.hostname !== 'popchain.wilminator.com';

// ======================= Tuning =======================
const KNOBS = [
  // key,         label,                          min,  max, step, default
  ['gravity',    'Gravity',                        100, 1500,  50, 500],
  ['vy0',        'Max starting fall speed',          0,  400,  10, 80],
  ['vx0',        'Max sideways speed',               0,  300,  10, 60],
  ['spawn',      'Items per second at start',      0.2,    3, 0.1, 0.8],
  ['ramp',       'Extra items/sec each minute',      0,    3, 0.1, 0.6],
  ['bonus',      'Hit bonus (extra upward speed)',   0,  400,  10, 120],
  ['tapSpeed',   'Tap launch speed',                 0,  900,  20, 420],
  ['tapReach',   'Tap aim help (px)',                0,  120,   5, 45],
  ['bump',       'Swipe launch speed',               0,  600,  10, 260],
  ['flickPower', 'Flick power (x finger speed)',   0.2,    2, 0.1, 0.8],
  ['flickMax',   'Fastest flick',                  600, 3000, 100, 1400],
  ['wallKick',   'Wall bounce kick',                 0,  300,  10, 80],
  ['size',       'Item size',                       12,   44,   1, 28],
];
const DEFAULTS = Object.fromEntries(KNOBS.map(k => [k[0], k[5]]));
const S = { ...DEFAULTS, ...(DEV ? saved.tuning : {}) };   // S = current settings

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
let items, fx, taps = [], wallHits, score, hearts, elapsed, spawnAcc, bestChain, clock = 0;

function newGame() {
  items = []; fx = []; taps = []; wallHits = [];
  score = 0; hearts = 100; elapsed = 0; spawnAcc = 0; bestChain = 0;
  show(null); setMode('play');
}

function spawn() {
  const r = S.size * (0.8 + Math.random() * 0.4);
  items.push({
    x: WALL + r + Math.random() * (W - 2 * WALL - 2 * r),
    y: -r,
    vx: (Math.random() * 2 - 1) * S.vx0,
    vy: Math.random() * S.vy0 * lift(),          // +y is DOWN on a canvas
    r,
    k: Math.random() * 1e6 | 0,         // which drawing (taken modulo the skin's kinds)
    c: Math.random() * 1e6 | 0,         // which colour (modulo the skin's colours)
    rot: (Math.random() - .5) * .6, spin: (Math.random() - .5) * 2,
    rising: false,                      // true once tapped or hit
    trail: [],                          // recent [time, x, y] points, for forgiving taps
    chain: 0,                           // 0 = tapped directly, 1 = hit by a tapped item, ...
  });
}

// Scoring rewards skill. Every launched item remembers HOW its chain began
// (o.how = 'tap' | 'swipe' | 'flick'), and items it knocks up inherit that.
//   - The item you tapped or flicked yourself: 2 points. Swiped: 1 point.
//   - Items knocked up in a chain: 1 point, plus a chain bonus of 1 per link
//     of depth, doubled when the chain began with a flick.
const SCORE = {
  base:  { tap: 2, flick: 2, swipe: 1 },
  bonus: { tap: 1, flick: 2, swipe: 1 },   // points per link of chain depth
};
function points(o) {
  if (o.chain === 0) return SCORE.base[o.how] ?? 1;
  return 1 + o.chain * (SCORE.bonus[o.how] ?? 1);
}

function pop(o) {
  o.dead = true;
  const pts = points(o);
  sfx.pop(o.chain);
  score += pts;
  bestChain = Math.max(bestChain, o.chain);
  fx.push({ x: o.x, y: Math.max(o.y, 60), t: 0, color: skin.colors[o.c % skin.colors.length],
            text: o.chain ? `+${pts} chain ${o.chain}` : `+${pts}` });
}

// ======================= Input =======================
// pointerdown fires for mouse, touch and pen alike, and fires immediately
// (a 'click' on phones can lag and needs a lift of the finger).
//
// Why taps used to miss: a phone's touch screen reports a tap 50-100 ms after
// the finger lands, and the picture you aimed at is a frame or two old too.
// An item falling at 500 px/s moves 25-50 px in that time, which can be more
// than its whole radius. So we keep a short trail of where each item has been
// (o.trail) and accept a tap that lands near ANY point on that trail.
const TRAIL_SECS = 0.15;                 // how far back in time a tap may "reach"

// Distance from point (px,py) to the line segment (ax,ay)-(bx,by).
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// How close a tap came to an item, measured along its recent trail.
function tapDistance(o, px, py) {
  let best = Math.hypot(px - o.x, py - o.y);
  let ax = o.x, ay = o.y;
  for (let i = o.trail.length - 1; i >= 0; i--) {
    const [, bx, by] = o.trail[i];
    best = Math.min(best, distToSegment(px, py, ax, ay, bx, by));
    ax = bx; ay = by;
  }
  return best;
}

// ---------- Three gestures ----------
// TAP   (finger barely moves): a moderate launch, aimed for you: it picks the
//       nearest falling item within reach, even if you were a bit off.
// SWIPE (finger drags): a small launch for every item the finger passes
//       through. Each one hops up a little, pops at the top and scores like
//       a tap, but low hops rarely start big chains.
// FLICK (a quick, fast stroke that starts ON an item): launches that item at
//       your finger's speed and direction. No aim help at all: all skill.
//
// We only know which gesture it was when the finger lifts, so pointerdown
// remembers what was under the finger, pointermove applies swipe bumps as
// they happen, and pointerup decides between tap and flick.
// A real finger wobbles during a tap, especially on a moving target, so a
// gesture only becomes a swipe once it clearly travels: SWIPE_DIST px, or
// MOVE_SLOP px while held longer than SWIPE_TIME. Until then nothing is
// bumped, so a wobbly tap still counts as a tap.
const MOVE_SLOP = 14;        // px: below this it's always a tap
const SWIPE_TIME = 250;      // ms: a slow drag past MOVE_SLOP is a swipe
const SWIPE_DIST = { touch: 40, mouse: 20 };   // px: any drag this far is a swipe
const FLICK_SPEED = 900;     // px/s at release to count as a flick
const FLICK_TIME = 300;      // ms: flicks are quick
const gestures = new Map();  // one entry per finger, so two-finger play works

// Nearest falling item to (px,py) within `reach` px of its edge, or null.
function nearestItem(px, py, reach) {
  let hit = null, best = Infinity;
  for (const o of items) {
    if (o.rising || o.dead) continue;
    const d = tapDistance(o, px, py);
    if (d <= o.r + reach && d / o.r < best) { hit = o; best = d / o.r; }
  }
  return hit;
}

cv.addEventListener('pointerdown', e => {
  if (mode !== 'play') return;
  cv.setPointerCapture?.(e.pointerId);   // keep getting moves even if the finger leaves the canvas
  const touch = e.pointerType !== 'mouse';
  const p = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  gestures.set(e.pointerId, {
    start: p, path: [p], swiping: false, bumped: new Set(), touch,
    tapTarget: nearestItem(p.x, p.y, touch ? S.tapReach : S.tapReach / 2),
    flickTarget: nearestItem(p.x, p.y, 4),            // must start right on an item
  });
});

// Launch every falling item that the stroke from a to b passes through, with a small bump.
function bumpAlong(g, a, b) {
  for (const o of items) {
    if (o.rising || o.dead || g.bumped.has(o)) continue;
    if (distToSegment(o.x, o.y, a.x, a.y, b.x, b.y) <= o.r + 6) {
      g.bumped.add(o);
      o.vy = -S.bump * lift();                       // a small launch: it pops at the top of a short hop
      o.rising = true; o.chain = 0; o.how = 'swipe';
      taps.push({ x: o.x, y: o.y, t: 0, hit: 'bump' });
      sfx.bump();
    }
  }
}

cv.addEventListener('pointermove', e => {
  const g = gestures.get(e.pointerId);
  if (!g || mode !== 'play') return;
  // getCoalescedEvents gives every point the finger visited since the last
  // event (phones report more often than they deliver events), so fast swipes
  // don't skip over items.
  const evs = e.getCoalescedEvents?.() || [];
  for (const ev of evs.length ? evs : [e]) {
    const p = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
    g.path.push(p);
    if (!g.swiping) {
      const d = Math.hypot(p.x - g.start.x, p.y - g.start.y);
      if (d > SWIPE_DIST[g.touch ? 'touch' : 'mouse'] || (d > MOVE_SLOP && p.t - g.start.t > SWIPE_TIME)) {
        g.swiping = true;
        // Now that we know it's a swipe, catch up on the stroke so far.
        for (let i = 1; i < g.path.length; i++) bumpAlong(g, g.path[i - 1], g.path[i]);
      }
    } else {
      bumpAlong(g, g.path[g.path.length - 2], p);
    }
  }
  if (g.path.length > 40) g.path.splice(0, g.path.length - 40);
});

function endGesture(e) {
  const g = gestures.get(e.pointerId);
  gestures.delete(e.pointerId);
  if (!g || mode !== 'play') return;
  const end = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  // Release velocity: how far the finger moved over its last ~60 ms.
  let i = g.path.length - 1;
  while (i > 0 && end.t - g.path[i].t < 60) i--;
  const ref = g.path[i], dt = Math.max((end.t - ref.t) / 1000, 0.008);
  const vx = (end.x - ref.x) / dt, vy = (end.y - ref.y) / dt;
  const speed = Math.hypot(vx, vy), moved = Math.hypot(end.x - g.start.x, end.y - g.start.y);
  const f = g.flickTarget;
  // (The flick's own stroke may already have swipe-launched its item; the flick takes over.)
  if (f && !f.dead && (!f.rising || g.bumped.has(f)) && moved > MOVE_SLOP && speed > FLICK_SPEED && vy < 0 && end.t - g.start.t < FLICK_TIME) {
    // ---- FLICK: the item takes the finger's velocity, scaled and capped.
    const k = Math.min(S.flickPower, S.flickMax * lift() / speed);
    f.vx = vx * k; f.vy = vy * k;
    f.rising = true; f.chain = 0; f.how = 'flick';
    sfx.flick(Math.min(speed / 3000, 1));
    taps.push({ x: g.start.x, y: g.start.y, t: 0, hit: true });
    return;
  }
  if (!g.swiping) {                                   // ---- TAP (even if the finger wobbled)
    const o = g.tapTarget;
    if (o && !o.dead && !o.rising) {
      o.vy = -Math.max(Math.abs(o.vy), S.tapSpeed * lift());
      o.rising = true; o.chain = 0; o.how = 'tap';
      sfx.launch();
    }
    taps.push({ x: g.start.x, y: g.start.y, t: 0, hit: !!o });
  }
  // Otherwise it was a swipe, and its bumps already happened during the move.
}
cv.addEventListener('pointerup', endGesture);
cv.addEventListener('pointercancel', e => gestures.delete(e.pointerId));

// ======================= Physics =======================
function step(dt) {
  elapsed += dt;
  // Out of hearts: nothing new drops, but what's already on screen plays out.
  if (hearts > 0) {
    spawnAcc += dt * (S.spawn + S.ramp * elapsed / 60) * AMOUNT[saved.amount].k;
    while (spawnAcc >= 1) { spawnAcc--; spawn(); }
  }

  for (const o of items) {
    if (o.dead) continue;
    const wasRising = o.vy < 0;
    o.vy += S.gravity * SPEED[saved.speed].k * dt;
    o.trail.push([elapsed, o.x, o.y]);                               // remember where it was
    while (o.trail.length && elapsed - o.trail[0][0] > TRAIL_SECS) o.trail.shift();
    o.x += o.vx * dt; o.y += o.vy * dt;
    if (skin.spin) o.rot += o.spin * dt;

    // Bumper walls: reflect, and make sure it leaves with at least wallKick speed inward.
    const left = WALL + o.r, right = W - WALL - o.r;
    if (o.x < left)  { o.x = left;  o.vx =  Math.max(Math.abs(o.vx), S.wallKick); wallHits.push({ side: 0, y: o.y, t: 0 }); sfx.bounce(); }
    if (o.x > right) { o.x = right; o.vx = -Math.max(Math.abs(o.vx), S.wallKick); wallHits.push({ side: 1, y: o.y, t: 0 }); sfx.bounce(); }

    if (o.rising && wasRising && o.vy >= 0) { pop(o); continue; }   // top of the arc
    if (o.rising && o.y - o.r < 0) { pop(o); continue; }            // or the top of the screen, whichever comes first
    if (o.y - o.r > H) { o.dead = true; if (hearts > 0) { hearts--; sfx.heartLost(); } }                  // reached the bottom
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
      b.how = a.how;                           // the chain keeps how it started
      pop(a);
      break;
    }
  }

  items = items.filter(o => !o.dead);
  for (const f of fx) f.t += dt;
  fx = fx.filter(f => f.t < .9);

  // Game over waits until every item has popped or fallen off the screen.
  if (hearts <= 0 && items.length === 0) gameOver();
}

function gameOver() {
  hearts = 0; setMode('over');
  const isBest = score > saved.best;
  if (isBest) { saved.best = score; save(); }
  isBest && score > 0 ? sfx.newBest() : sfx.gameOver();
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
  // Tap glints.
  taps = taps.filter(g => (g.t += dt) < .4);
  for (const g of taps) {
    const k = g.t / .4;
    ctx.globalAlpha = 1 - k;
    if (g.hit === 'bump') {            // swipe bump: a little upward chevron
      ctx.strokeStyle = skin.light ? '#1b1640' : '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      const y = g.y - 10 - k * 20;
      ctx.beginPath(); ctx.moveTo(g.x - 8, y + 6); ctx.lineTo(g.x, y - 2); ctx.lineTo(g.x + 8, y + 6); ctx.stroke();
    } else if (g.hit) {                // four-point sparkle that grows and fades
      ctx.fillStyle = '#fff';
      ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(k);
      const s = 8 + k * 18;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, rr = i % 2 ? s * .25 : s;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.fill(); ctx.restore();
    } else {                           // small, soft ring for a miss
      ctx.strokeStyle = skin.light ? '#1b1640' : '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(g.x, g.y, 6 + k * 14, 0, Math.PI * 2); ctx.stroke();
    }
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
function toMenu() { window.reloadIfUpdated?.(); items = []; fx = []; setMode('menu'); $('bestMenu').textContent = saved.best; show('menu'); }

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

function buildPlayerSliders() {
  for (const [key, list] of [['speed', SPEED], ['amount', AMOUNT]]) {
    const inp = $(key), out = $(key + 'Out');
    inp.max = list.length - 1; inp.value = saved[key]; out.textContent = list[saved[key]].label;
    inp.addEventListener('input', () => { saved[key] = +inp.value; out.textContent = list[saved[key]].label; save(); });
  }
}

// ======================= Sound =======================
// Browsers keep audio locked until the first touch, so unlock on any tap.
document.addEventListener('pointerdown', unlock, true);
function applyMute() {
  setMuted(saved.muted);
  $('muteBtn').setAttribute('aria-pressed', saved.muted);
  $('muteBtn').classList.toggle('off', saved.muted);
  $('soundOn').checked = !saved.muted;
}
function toggleMute(m = !saved.muted) { saved.muted = m; save(); applyMute(); }
$('muteBtn').addEventListener('click', () => toggleMute());
$('soundOn').addEventListener('change', e => toggleMute(!e.target.checked));
addEventListener('keydown', e => { if (e.key === 'm') toggleMute(); });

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
  // When a new version's service worker takes over, reload to show it, but
  // only on the menu, never in the middle of a game. (No reload on the very
  // first install, when there was no older worker.)
  let hadController = !!navigator.serviceWorker.controller, pendingReload = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    if (mode === 'menu') location.reload(); else pendingReload = true;
  });
  window.reloadIfUpdated = () => { if (pendingReload) location.reload(); };
}

// ======================= Start =======================
buildKnobs(); buildSkinPicker(); applySkin(); applyMute(); buildPlayerSliders();
document.getElementById('advanced').hidden = !DEV;
items = []; fx = []; wallHits = [];
$('bestMenu').textContent = saved.best;
requestAnimationFrame(frame);

// Handy for testing in the browser console: popchain.skin('easter')
window.popchain = { skin: id => { saved.skin = id; applySkin(); }, state: () => ({ mode, score, hearts, items: items.length, falling: items.filter(o => !o.rising).map(o => [o.x, o.y]), rising: items.filter(o => o.rising).length, goingUp: items.filter(o => !o.rising && o.vy < 0).length, risingFast: Math.max(0, ...items.filter(o => o.rising).map(o => -o.vy)) }) };
