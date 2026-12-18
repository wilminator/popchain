// Skins change how things LOOK, never how they play.
// Every item is still a circle of radius r for physics and tapping,
// so a new skin only has to answer: "how do I draw an item that fits in this circle?"
//
// A skin is an object with:
//   id, name   – used in settings and saved in localStorage
//   sky        – [top, bottom] colours of the background gradient
//   light      – true when the sky is pale, so the score text switches to dark ink
//   kinds      – drawing functions; each new item picks one at random (repeat one to make it commoner)
//   colors     – the tint each item gets (some drawings ignore it)
//   decor      – optional: draws background extras (snow, hills, stars...) behind the items
//   wall       – colour of the bumper walls on each side
//   spin       – true: items slowly rotate as they fall
//   dates      – when "Seasonal" mode shows this skin: [[startMonth, startDay, endMonth, endDay], ...]
//                (months are 1–12, ranges are inclusive and never cross New Year)
//   season     – instead of dates, a function(date) for holidays that move (Easter)

// ======================= Drawing helpers =======================
const TAU = Math.PI * 2;
function shade(hex, amt) {             // lighten (amt>0) or darken (amt<0) a #rrggbb colour
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  return '#' + [n >> 16, n >> 8 & 255, n & 255].map(f).map(c => c.toString(16).padStart(2, '0')).join('');
}
function glossy(ctx, x, y, r, color) { // a shiny ball: white highlight up-left
  const g = ctx.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
  g.addColorStop(0, '#ffffffee'); g.addColorStop(.35, color); g.addColorStop(1, shade(color, -.35));
  ctx.fillStyle = g; circle(ctx, x, y, r);
}
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
function star(ctx, x, y, r, points = 5, inner = .45) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points, rr = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
}
function heartPath(ctx, s) {           // a heart about 2s wide, centred on (0,0)
  ctx.beginPath();
  ctx.moveTo(0, s * .9);
  ctx.bezierCurveTo(-s * 1.4, -s * .1, -s * .7, -s * 1.1, 0, -s * .45);
  ctx.bezierCurveTo(s * .7, -s * 1.1, s * 1.4, -s * .1, 0, s * .9);
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }
// Draw a function with (0,0) at the item centre, rotated by the item's spin.
// Using a wrapper like this means each drawing only thinks about its own shape.
const centred = fn => (ctx, o) => { ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot || 0); fn(ctx, o.r, o.color); ctx.restore(); };
// Same random numbers every frame, so background stars and snow don't flicker.
function rand(seed) { const x = Math.sin(seed * 999.1) * 43758.5; return x - Math.floor(x); }

// ======================= Items =======================
const orb = (ctx, o) => glossy(ctx, o.x, o.y, o.r, o.color);

// --- December: holiday gifts ---
const gift = centred((ctx, r, c) => {
  const s = r * 1.35;
  ctx.fillStyle = c; ctx.fillRect(-s / 2, -s / 2 + s * .08, s, s * .92);
  ctx.fillStyle = shade(c, -.25); ctx.fillRect(-s / 2, -s / 2 + s * .08, s, s * .12);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(-s * .09, -s / 2 + s * .08, s * .18, s * .92);
  ctx.fillRect(-s / 2, -s * .05, s, s * .16);
  ctx.beginPath();
  ctx.ellipse(-s * .16, -s / 2 + s * .02, s * .17, s * .1, -.5, 0, TAU);
  ctx.ellipse(s * .16, -s / 2 + s * .02, s * .17, s * .1, .5, 0, TAU);
  ctx.fill();
});
const tree = centred((ctx, r) => {
  ctx.fillStyle = '#7a4a2a'; ctx.fillRect(-r * .14, r * .6, r * .28, r * .35);
  ctx.fillStyle = '#2e9c5a';
  for (const [y, w] of [[-r * .55, .55], [-r * .15, .75], [r * .25, .95]]) {
    ctx.beginPath(); ctx.moveTo(0, y - r * .5); ctx.lineTo(-r * w, y + r * .4); ctx.lineTo(r * w, y + r * .4); ctx.fill();
  }
  ctx.fillStyle = '#ffd84a'; star(ctx, 0, -r * 1.02, r * .22);
  for (const [x, y, k] of [[-.3, -.05, '#ff5d7a'], [.35, .35, '#7ab8ff'], [-.45, .5, '#ffd84a'], [.15, -.45, '#fff']]) {
    ctx.fillStyle = k; circle(ctx, x * r, y * r, r * .08);
  }
});
const ornament = (ctx, o) => {
  glossy(ctx, o.x, o.y + o.r * .1, o.r * .9, o.color);
  centred((ctx, r) => {
    ctx.fillStyle = '#d8c27a'; ctx.fillRect(-r * .22, -r * 1.0, r * .44, r * .22);
  })(ctx, o);
};

// --- January: snow day ---
const snowflake = centred((ctx, r, c) => {
  ctx.strokeStyle = c; ctx.lineWidth = r * .14; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save(); ctx.rotate(i * TAU / 6);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * .55); ctx.lineTo(-r * .25, -r * .8);
    ctx.moveTo(0, -r * .55); ctx.lineTo(r * .25, -r * .8);
    ctx.stroke(); ctx.restore();
  }
});
const snowman = centred((ctx, r) => {
  ctx.fillStyle = '#f4f8ff'; circle(ctx, 0, r * .4, r * .55); circle(ctx, 0, -r * .35, r * .38);
  ctx.fillStyle = '#222'; ctx.fillRect(-r * .3, -r * .82, r * .6, r * .1); ctx.fillRect(-r * .2, -r * 1.1, r * .4, r * .3);
  circle(ctx, -r * .13, -r * .42, r * .05); circle(ctx, r * .13, -r * .42, r * .05);
  circle(ctx, 0, r * .25, r * .06); circle(ctx, 0, r * .5, r * .06);
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(0, -r * .32); ctx.lineTo(r * .32, -r * .27); ctx.lineTo(0, -r * .22); ctx.fill();
  ctx.fillStyle = '#e2364b'; ctx.fillRect(-r * .36, -r * .08, r * .72, r * .12);
});
const mitten = centred((ctx, r, c) => {
  ctx.fillStyle = c;
  rr(ctx, -r * .5, -r * .75, r * .9, r * 1.2, r * .45);       // hand
  ctx.beginPath(); ctx.ellipse(r * .5, -r * .05, r * .2, r * .38, -.5, 0, TAU); ctx.fill(); // thumb
  ctx.fillStyle = '#ffffff'; rr(ctx, -r * .55, r * .35, r * 1.0, r * .38, r * .1);          // cuff
});

// --- Valentine's: hearts and cards ---
const heart = centred((ctx, r, c) => {
  heartPath(ctx, r * .85);
  const g = ctx.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r);
  g.addColorStop(0, shade(c, .6)); g.addColorStop(.4, c); g.addColorStop(1, shade(c, -.3));
  ctx.fillStyle = g; ctx.fill();
});
const envelope = centred((ctx, r) => {
  ctx.fillStyle = '#fff4f6'; ctx.fillRect(-r * .9, -r * .6, r * 1.8, r * 1.2);
  ctx.strokeStyle = '#e8b4c0'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * .9, -r * .6); ctx.lineTo(0, r * .1); ctx.lineTo(r * .9, -r * .6); ctx.stroke();
  ctx.fillStyle = '#e2364b'; ctx.save(); ctx.translate(0, r * .05); heartPath(ctx, r * .22); ctx.fill(); ctx.restore();
});

// --- Late February: outer space ---
const planet = centred((ctx, r, c) => {
  ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = r * .12;
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * .3, -.35, Math.PI, TAU); ctx.stroke(); // back of ring
  glossy(ctx, 0, 0, r * .7, c);
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * .3, -.35, 0, Math.PI); ctx.stroke();    // front of ring
});
const rocket = centred((ctx, r) => {
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(-r * .2, r * .6); ctx.lineTo(0, r * 1.05); ctx.lineTo(r * .2, r * .6); ctx.fill(); // flame
  ctx.fillStyle = '#e2364b';
  ctx.beginPath(); ctx.moveTo(-r * .3, r * .2); ctx.lineTo(-r * .6, r * .7); ctx.lineTo(-r * .3, r * .6); ctx.fill();
  ctx.beginPath(); ctx.moveTo(r * .3, r * .2); ctx.lineTo(r * .6, r * .7); ctx.lineTo(r * .3, r * .6); ctx.fill();
  ctx.fillStyle = '#eef1f7'; ctx.beginPath(); ctx.ellipse(0, 0, r * .32, r * .75, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7ab8ff'; circle(ctx, 0, -r * .15, r * .15);
});
const starItem = centred((ctx, r, c) => { ctx.fillStyle = c; star(ctx, 0, r * .08, r); });

// --- St. Patrick's: clovers and coins ---
const clover = leaves => centred((ctx, r, c) => {
  ctx.strokeStyle = shade(c, -.3); ctx.lineWidth = r * .12; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * .2, r * .6, r * .45, r * .95); ctx.stroke();
  ctx.fillStyle = c;
  for (let i = 0; i < leaves; i++) {
    ctx.save(); ctx.rotate(i * TAU / leaves + Math.PI);
    ctx.translate(0, r * .45); ctx.rotate(Math.PI); heartPath(ctx, r * .38); ctx.fill();
    ctx.restore();
  }
});
const coin = (ctx, o) => {
  glossy(ctx, o.x, o.y, o.r * .85, '#f5c542');
  ctx.strokeStyle = '#b8871a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(o.x, o.y, o.r * .6, 0, TAU); ctx.stroke();
};

// --- Spring: flowers, butterflies, ladybugs ---
const flower = centred((ctx, r, c) => {
  ctx.fillStyle = c;
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * .5, Math.sin(a) * r * .5, r * .42, r * .26, a, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#ffd84a'; circle(ctx, 0, 0, r * .3);
});
const butterfly = centred((ctx, r, c) => {
  ctx.fillStyle = c;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(s * r * .45, -r * .3, r * .45, r * .5, s * .5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * r * .35, r * .4, r * .3, r * .35, -s * .4, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#ffffff88'; circle(ctx, -r * .5, -r * .35, r * .12); circle(ctx, r * .5, -r * .35, r * .12);
  ctx.fillStyle = '#3a2a1a'; rr(ctx, -r * .08, -r * .7, r * .16, r * 1.4, r * .08);
});
const ladybug = centred((ctx, r) => {
  ctx.fillStyle = '#222'; circle(ctx, 0, -r * .65, r * .32);
  ctx.fillStyle = '#e2364b'; circle(ctx, 0, r * .05, r * .75);
  ctx.strokeStyle = '#222'; ctx.lineWidth = r * .08; ctx.beginPath(); ctx.moveTo(0, -r * .7); ctx.lineTo(0, r * .8); ctx.stroke();
  ctx.fillStyle = '#222';
  for (const [x, y] of [[-.35, -.2], [.35, -.2], [-.4, .3], [.4, .3], [-.15, .55], [.15, .55]]) circle(ctx, x * r, y * r, r * .11);
});

// --- Easter: eggs and chicks ---
const egg = centred((ctx, r, c) => {
  const path = new Path2D();
  path.ellipse(0, 0, r * .78, r * 1.0, 0, Math.PI, 0);   // top half: taller
  path.ellipse(0, 0, r * .78, r * .82, 0, 0, Math.PI);   // bottom half: rounder
  ctx.fillStyle = c; ctx.fill(path);
  ctx.save(); ctx.clip(path);                            // stripes only inside the egg
  ctx.fillStyle = '#ffffffcc'; ctx.beginPath(); ctx.moveTo(-r, 0);
  for (let i = 0; i <= 8; i++) ctx.lineTo(-r + i * r / 4, i % 2 ? -r * .18 : r * .02);
  for (let i = 8; i >= 0; i--) ctx.lineTo(-r + i * r / 4, (i % 2 ? -r * .18 : r * .02) + r * .2);
  ctx.fill();
  ctx.fillStyle = shade(c, -.2);
  for (const [x, y] of [[-.3, -.5], [.25, -.55], [0, .5], [-.4, .45], [.4, .4]]) circle(ctx, x * r, y * r, r * .1);
  ctx.restore();
});
const chick = centred((ctx, r) => {
  ctx.fillStyle = '#ffd84a'; circle(ctx, 0, r * .15, r * .75); circle(ctx, 0, -r * .5, r * .45);
  ctx.fillStyle = '#222'; circle(ctx, -r * .15, -r * .55, r * .07); circle(ctx, r * .15, -r * .55, r * .07);
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(-r * .1, -r * .42); ctx.lineTo(r * .1, -r * .42); ctx.lineTo(0, -r * .28); ctx.fill();
});

// --- June: school's out ---
const notebook = centred((ctx, r, c) => {
  ctx.fillStyle = c; rr(ctx, -r * .7, -r * .9, r * 1.4, r * 1.8, r * .1);
  ctx.fillStyle = '#fff'; ctx.fillRect(-r * .35, -r * .5, r * .9, r * .35);
  ctx.fillStyle = '#ddd'; for (let i = 0; i < 5; i++) circle(ctx, -r * .55, -r * .7 + i * r * .35, r * .07);
});
const pencil = centred((ctx, r) => {
  ctx.rotate(-.6);
  ctx.fillStyle = '#ffc93c'; ctx.fillRect(-r * .2, -r * .75, r * .4, r * 1.3);
  ctx.fillStyle = '#ff8fb1'; ctx.fillRect(-r * .2, -r * 1.0, r * .4, r * .2);
  ctx.fillStyle = '#c0c0c0'; ctx.fillRect(-r * .2, -r * .8, r * .4, r * .08);
  ctx.fillStyle = '#f3d1a0'; ctx.beginPath(); ctx.moveTo(-r * .2, r * .55); ctx.lineTo(r * .2, r * .55); ctx.lineTo(0, r * 1.0); ctx.fill();
  ctx.fillStyle = '#333'; ctx.beginPath(); ctx.moveTo(-r * .07, r * .85); ctx.lineTo(r * .07, r * .85); ctx.lineTo(0, r * 1.0); ctx.fill();
});
const backpack = centred((ctx, r, c) => {
  ctx.strokeStyle = shade(c, -.3); ctx.lineWidth = r * .12;
  ctx.beginPath(); ctx.arc(0, -r * .7, r * .3, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = c; rr(ctx, -r * .7, -r * .75, r * 1.4, r * 1.6, r * .35);
  ctx.fillStyle = shade(c, -.15); rr(ctx, -r * .45, r * .1, r * .9, r * .6, r * .15);
  ctx.fillStyle = '#ffd84a'; ctx.fillRect(-r * .08, r * .05, r * .16, r * .12);
});

// --- Early July: fireworks ---
const burst = centred((ctx, r, c) => {
  ctx.strokeStyle = c; ctx.lineWidth = r * .1; ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * .3, Math.sin(a) * r * .3); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.stroke();
  }
  ctx.fillStyle = '#fff'; circle(ctx, 0, 0, r * .18);
});

// --- Summer: beach ---
const beachBall = centred((ctx, r) => {
  const cols = ['#e2364b', '#fff', '#3a7bd5', '#fff', '#ffd84a', '#fff'];
  cols.forEach((k, i) => { ctx.fillStyle = k; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i * TAU / 6, (i + 1) * TAU / 6); ctx.fill(); });
  ctx.fillStyle = '#fff'; circle(ctx, 0, 0, r * .18);
});
const iceCream = centred((ctx, r, c) => {
  ctx.fillStyle = '#e0a86a'; ctx.beginPath(); ctx.moveTo(-r * .45, -r * .05); ctx.lineTo(r * .45, -r * .05); ctx.lineTo(0, r * 1.0); ctx.fill();
  ctx.strokeStyle = '#b8803f'; ctx.lineWidth = 2;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * r * .3, 0); ctx.lineTo(-s * r * .1, r * .6); ctx.stroke(); }
  ctx.fillStyle = c; circle(ctx, 0, -r * .35, r * .48);
  ctx.fillStyle = '#e2364b'; circle(ctx, r * .05, -r * .85, r * .13);
});

// --- Autumn: leaves, apples, acorns ---
const leaf = centred((ctx, r, c) => {
  ctx.fillStyle = c; ctx.beginPath();
  ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * .9, -r * .2, 0, r * .75); ctx.quadraticCurveTo(-r * .9, -r * .2, 0, -r); ctx.fill();
  ctx.strokeStyle = shade(c, -.35); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -r * .8); ctx.lineTo(0, r);
  for (const y of [-.4, 0, .35]) { ctx.moveTo(0, y * r); ctx.lineTo(-r * .3, (y - .2) * r); ctx.moveTo(0, y * r); ctx.lineTo(r * .3, (y - .2) * r); }
  ctx.stroke();
});
const apple = (ctx, o) => {
  glossy(ctx, o.x, o.y + o.r * .1, o.r * .82, '#d8323f');
  centred((ctx, r) => {
    ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = r * .1; ctx.beginPath(); ctx.moveTo(0, -r * .6); ctx.lineTo(r * .1, -r * .95); ctx.stroke();
    ctx.fillStyle = '#3fbf5f'; ctx.beginPath(); ctx.ellipse(r * .3, -r * .85, r * .22, r * .1, -.4, 0, TAU); ctx.fill();
  })(ctx, o);
};
const acorn = centred((ctx, r) => {
  ctx.fillStyle = '#c98a4b'; ctx.beginPath(); ctx.ellipse(0, r * .2, r * .55, r * .7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7a4a2a'; ctx.beginPath(); ctx.ellipse(0, -r * .35, r * .7, r * .35, 0, Math.PI, TAU); ctx.lineTo(r * .7, -r * .25); ctx.lineTo(-r * .7, -r * .25); ctx.fill();
  ctx.fillRect(-r * .06, -r * .9, r * .12, r * .25);
});

// --- October: Halloween ---
const pumpkin = centred((ctx, r) => {
  ctx.fillStyle = '#3f8a3a'; ctx.fillRect(-r * .08, -r * .95, r * .16, r * .3);
  for (const [x, w] of [[-.4, .45], [.4, .45], [0, .5]]) {
    ctx.fillStyle = x ? '#e2701f' : '#f28a2e'; ctx.beginPath(); ctx.ellipse(x * r, r * .05, w * r, r * .75, 0, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#ffd84a';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * r * .4, -r * .2); ctx.lineTo(s * r * .15, -r * .2); ctx.lineTo(s * r * .28, -r * .42); ctx.fill(); }
  ctx.beginPath(); ctx.moveTo(-r * .45, r * .2); ctx.quadraticCurveTo(0, r * .65, r * .45, r * .2); ctx.quadraticCurveTo(0, r * .4, -r * .45, r * .2); ctx.fill();
});
const ghost = centred((ctx, r) => {
  ctx.fillStyle = '#f4f6ff'; ctx.beginPath();
  ctx.arc(0, -r * .2, r * .65, Math.PI, 0); ctx.lineTo(r * .65, r * .8);
  for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(r * (.48 - i * .32), r * .55, r * (.32 - i * .32), r * .8);
  ctx.fill();
  ctx.fillStyle = '#222'; circle(ctx, -r * .22, -r * .25, r * .1); circle(ctx, r * .22, -r * .25, r * .1);
  ctx.beginPath(); ctx.ellipse(0, r * .1, r * .1, r * .14, 0, 0, TAU); ctx.fill();
});
const candy = centred((ctx, r, c) => {
  ctx.fillStyle = shade(c, .3);
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * r * .4, 0); ctx.lineTo(s * r, -r * .4); ctx.lineTo(s * r, r * .4); ctx.fill(); }
  glossy(ctx, 0, 0, r * .5, c);
});

// --- November: harvest ---
const pie = centred((ctx, r) => {
  ctx.fillStyle = '#d69a52'; ctx.beginPath(); ctx.ellipse(0, r * .1, r, r * .6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c4622d'; ctx.beginPath(); ctx.ellipse(0, r * .05, r * .8, r * .45, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff6e6'; circle(ctx, 0, -r * .05, r * .22);
});
const corn = centred((ctx, r) => {
  ctx.fillStyle = '#7fae4a';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, r); ctx.quadraticCurveTo(s * r * .8, r * .1, s * r * .35, -r * .5); ctx.quadraticCurveTo(s * r * .2, r * .3, 0, r); ctx.fill(); }
  ctx.fillStyle = '#f5c542'; ctx.beginPath(); ctx.ellipse(0, -r * .1, r * .3, r * .8, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#d9a425';
  for (let y = -.7; y < .6; y += .22) for (const x of [-.12, .12]) circle(ctx, x * r, y * r, r * .06);
});

// ======================= Backgrounds =======================
function snow(ctx, W, H, t) {
  ctx.fillStyle = '#ffffffaa';
  for (let i = 0; i < 60; i++) {
    const x = ((rand(i) * W + Math.sin(t * .5 + i) * 12) % W + W) % W;
    const y = (rand(i + 100) * H + t * (15 + rand(i + 200) * 25)) % H;
    circle(ctx, x, y, 1 + rand(i + 300) * 2);
  }
}
function stars(ctx, W, H, t) {
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(255,255,255,${.25 + .35 * (1 + Math.sin(t * 2 + i)) / 2})`;
    ctx.fillRect(rand(i) * W, rand(i + 50) * H * .85, 2, 2);
  }
}
const hills = (color, height = 40) => (ctx, W, H) => {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, H - height - Math.sin(x / 90) * 18 - Math.sin(x / 37) * 6);
  ctx.lineTo(W, H); ctx.fill();
};
const sun = (ctx, W) => { ctx.fillStyle = '#fff3b0'; circle(ctx, W - 70, 80, 40); };
const both = (...fns) => (ctx, W, H, t) => fns.forEach(f => f(ctx, W, H, t));

// ======================= Easter date =======================
// Easter moves every year, so it can't be a fixed date range.
// This is the "anonymous Gregorian algorithm" (Meeus/Jones/Butcher).
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}
const DAY = 864e5;

// ======================= The skins =======================
// Order matters for "Seasonal": the FIRST skin whose dates match today wins.
// So short holidays go before the longer seasons they sit inside (Easter before Spring).
export const SKINS = [
  { id: 'orbs', wall: '#7a6cff', name: 'Orbs', sky: ['#231c5c', '#0b0920'], kinds: [orb],
    colors: ['#ff6b8b', '#ffcf4a', '#5ee0c1', '#7aa8ff', '#c08bff', '#ff9a52'], decor: stars },

  { id: 'easter', wall: '#ffb3cf', name: 'Easter eggs', sky: ['#9fd3f5', '#e7f6ff'], light: true, spin: true,
    kinds: [egg, egg, egg, chick], colors: ['#ff8fb1', '#ffd166', '#8bd3a5', '#9fb7ff', '#c9a2ff', '#ffb37a'],
    decor: hills('#8fd18a'),
    season: d => { const e = easter(d.getFullYear()); return d >= e - 14 * DAY && d < +e + 2 * DAY; } },

  { id: 'snow', wall: '#cfe6ff', name: 'Snow day', sky: ['#5b7fb5', '#1c2c4c'], spin: true,
    kinds: [snowflake, snowflake, snowman, mitten], colors: ['#ffffff', '#cfe6ff', '#e2364b', '#3a7bd5'],
    decor: both(hills('#eef5fb'), snow), dates: [[1, 1, 1, 31]] },

  { id: 'valentine', wall: '#e2364b', name: 'Hearts', sky: ['#ffd1dc', '#fff0f4'], light: true, spin: true,
    kinds: [heart, heart, envelope], colors: ['#e2364b', '#ff6b8b', '#ff9ab2', '#c0306b'],
    dates: [[2, 1, 2, 15]] },

  { id: 'space', wall: '#5e5aa8', name: 'Outer space', sky: ['#0d0b2e', '#000'], spin: true,
    kinds: [planet, planet, rocket, starItem], colors: ['#ff8a3d', '#7aa8ff', '#5ee0c1', '#c08bff', '#ffd84a'],
    decor: stars, dates: [[2, 16, 3, 9]] },

  { id: 'clover', wall: '#f5c542', name: 'Lucky clovers', sky: ['#1f6b3a', '#0b2a17'], spin: true,
    kinds: [clover(3), clover(3), clover(4), coin], colors: ['#3fbf5f', '#2ea24c', '#6fdc7c'],
    decor: hills('#14472a'), dates: [[3, 10, 3, 17]] },

  { id: 'spring', wall: '#7cc96f', name: 'Spring garden', sky: ['#bfe6ff', '#f0fbff'], light: true, spin: true,
    kinds: [flower, flower, butterfly, ladybug], colors: ['#ff8fb1', '#c9a2ff', '#ffb37a', '#7aa8ff', '#ff6b8b'],
    decor: hills('#7cc96f'), dates: [[3, 18, 5, 31]] },

  { id: 'school', wall: '#3a7bd5', name: "School's out", sky: ['#ffe7a3', '#fff8e1'], light: true, spin: true,
    kinds: [notebook, pencil, pencil, backpack], colors: ['#3a7bd5', '#e2364b', '#2e9c5a', '#8a5cd6', '#ff8a3d'],
    dates: [[6, 1, 6, 30]] },

  { id: 'fireworks', wall: '#e2364b', name: 'Fireworks', sky: ['#0d1a3a', '#03060f'], spin: true,
    kinds: [burst, burst, starItem], colors: ['#e2364b', '#ffffff', '#3a7bd5', '#ffd84a'],
    decor: stars, dates: [[7, 1, 7, 7]] },

  { id: 'beach', wall: '#ff9a52', name: 'Beach day', sky: ['#5cc8f0', '#c9f0ff'], light: true, spin: true,
    kinds: [beachBall, beachBall, iceCream, starItem], colors: ['#ff8fb1', '#a8e6cf', '#fff0b3', '#ff9a52'],
    decor: both(sun, hills('#f3dca2', 30)), dates: [[7, 8, 8, 31]] },

  { id: 'autumn', wall: '#b5541c', name: 'Autumn leaves', sky: ['#f6c28b', '#fde8cf'], light: true, spin: true,
    kinds: [leaf, leaf, apple, acorn], colors: ['#e2701f', '#d8323f', '#e0a019', '#b5541c'],
    decor: hills('#c98a4b'), dates: [[9, 1, 9, 30]] },

  { id: 'halloween', wall: '#ff8a3d', name: 'Spooky night', sky: ['#2a1645', '#0c0614'], spin: true,
    kinds: [pumpkin, pumpkin, ghost, candy], colors: ['#ff8a3d', '#8a5cd6', '#5ee0c1', '#e2364b'],
    decor: both(stars, hills('#150a22')), dates: [[10, 1, 10, 31]] },

  { id: 'harvest', wall: '#7a4a2a', name: 'Harvest', sky: ['#c86b3c', '#f3c189'], light: true, spin: true,
    kinds: [pie, corn, acorn, leaf], colors: ['#e2701f', '#d8323f', '#e0a019'],
    decor: hills('#8a5a2b'), dates: [[11, 1, 11, 30]] },

  { id: 'winter', wall: '#e2364b', name: 'Holiday gifts', sky: ['#14324a', '#08131f'], spin: true,
    kinds: [gift, gift, tree, ornament], colors: ['#e2364b', '#2e9c5a', '#3a7bd5', '#d4a017', '#b83fd1'],
    decor: both(hills('#e8f2fa'), snow), dates: [[12, 1, 12, 31]] },
];

function inRange(d, [m1, d1, m2, d2]) {
  const v = (d.getMonth() + 1) * 100 + d.getDate();   // e.g. March 17 -> 317, easy to compare
  return v >= m1 * 100 + d1 && v <= m2 * 100 + d2;
}
export function seasonalSkin(today = new Date()) {
  return SKINS.find(s => s.season ? s.season(today) : s.dates?.some(r => inRange(today, r))) || SKINS[0];
}
// choice is 'seasonal' or a skin id.
export function pickSkin(choice, today = new Date()) {
  return choice === 'seasonal' ? seasonalSkin(today) : (SKINS.find(s => s.id === choice) || SKINS[0]);
}
