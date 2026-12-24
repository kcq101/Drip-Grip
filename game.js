import { createHero } from './hero.js';
import * as snd from './sounds.js';

const $ = id => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- tuning
const TUNE = {
  missTighten: 8, streamTighten: 4, chunkTighten: 9,  // clamp points out of 100
  dripFill: 7, streamFill: 3.5,                       // bucket points out of 100
  streakToLoosen: 8, loosenBy: 14, restBetweenNights: 35,
  topSpeed: 1050, heavySpeed: 600,                    // empty and full bucket, loft px/s
  depthReach: 100,                                    // how far off in depth a catch still counts
};
function nightRules(n) {
  return {
    time: 28 + Math.min(n, 11) * 2,
    gap: Math.max(0.38, 1.75 * Math.pow(0.87, n - 1)),  // seconds between leaks
    fall: Math.max(0.85, 2.3 * Math.pow(0.915, n - 1)), // seconds for a drip to land
    streams: n < 2 ? 0 : Math.min(0.5, 0.08 + 0.06 * n),
    chunks: n < 4 ? 0 : Math.max(5, 13 - n),           // seconds between falling plaster
    depth: Math.min(1, 0.15 + 0.17 * (n - 1)),
  };
}
const NIGHT_NOTES = [
  'Just a few slow drips. He has this under control.',
  'Some leaks now come in quick streams. Stay under them.',
  'The landlord says Tuesday. He did not say which Tuesday.',
  'The ceiling is crumbling. Dodge the plaster.',
  'Upstairs is running a bath.',
  'The upstairs bath has overflowed.',
  'It is raining indoors, technically.',
  'The plumber saw the ceiling and left.',
  'The roof is now mostly a suggestion.',
];

// ---------------------------------------------------------------- stage: everything is drawn in loft pixels
const game = $('game'), loft = $('loft');
const back = $('back').getContext('2d'), front = $('front').getContext('2d');
const view = { x0: 0, x1: 941, y0: 0, y1: 1672, k: 1, dpr: 1 };
let hero = null;
const base = { x0: 0, x1: 941, y0: 0, y1: 1672, k: 1, d2: 1 }, cam = { zoom: 1, x: 470, y: 836 };
function layout() {
  const H = window.innerHeight, W = Math.min(window.innerWidth, Math.round(H * 0.62));
  game.style.width = W + 'px';
  const k = Math.max(W / 941, H / 1672);
  Object.assign(base, { k, x0: 470.5 - W / 2 / k, x1: 470.5 + W / 2 / k, y0: 1672 - H / k, y1: 1672, d2: Math.min(window.devicePixelRatio || 1, 1.5) });
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const c of [back, front]) { c.canvas.width = W * base.d2; c.canvas.height = H * base.d2; }
  if (hero) hero.resize(W, H, view.dpr, base);
  $('clampFill').style.setProperty('--w', $('clampFill').parentElement.clientWidth + 'px');
  look();
}
// Point the picture, both drawing layers and the 3D camera at the same window of the loft.
function look() {
  const w = (base.x1 - base.x0) / cam.zoom, h = (base.y1 - base.y0) / cam.zoom, k = base.k * cam.zoom;
  view.k = k;
  view.x0 = clamp(cam.x - w / 2, base.x0, base.x1 - w); view.x1 = view.x0 + w;
  view.y0 = clamp(cam.y - h / 2, base.y0, base.y1 - h); view.y1 = view.y0 + h;
  loft.style.transform = `translate(${-view.x0 * k}px,${-view.y0 * k}px) scale(${k})`;
  for (const c of [back, front]) c.setTransform(base.d2 * k, 0, 0, base.d2 * k, -view.x0 * base.d2 * k, -view.y0 * base.d2 * k);
  if (hero) hero.look(view);
}
addEventListener('resize', layout);

// ---------------------------------------------------------------- state
const DUMP = { x: 505, y: 1300 }, PANE = { x: 357, y: 790 };
const FLOOR_BACK = 1285, FLOOR_FRONT = 1565;
const st = { px: 470, py: 1440, vx: 0, vy: 0, fill: 0, tight: 0, ow: 0, thrill: 0, dump: 0, stun: 0 };
let mode = 'loading', night = 1, rules = nightRules(1), tx = 470, ty = 1440, clock = 0, left = 30;
let score = 0, nightStart = 0, caught = 0, streak = 0, bestStreak = 0, tightStart = 0;
let nextDrip = 0, nextChunk = 0, lastX = 470, warnedFull = false, dumped = false, muted = false, endWait = 0;
let drips = [], splats = [], puddles = [], texts = [], sparks = [], stains = [], toss = [], chunks = [];
let store = { night: 1, score: 0 };
try { store = Object.assign(store, JSON.parse(localStorage.getItem('dripgrip') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('dripgrip', JSON.stringify(store)); } catch (e) {} };

const leftEdge = () => view.x0 + 95, rightEdge = () => view.x1 - 95;
// Where the ceiling is above a given x: along the duct on the left, the beam elsewhere.
const ceilingY = x => x < 285 ? 370 + (x - 100) * 1.1 : x < 765 ? lerp(322, 274, (x - 285) / 480) : 250;

function say(x, y, text, color = '#fff3e0', size = 46) { texts.push({ x, y, text, color, size, t: 0 }); }
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

// ---------------------------------------------------------------- the loss scene
// Keyframes over its running time in seconds. `dead` and `breath` are times inside those two animation clips.
const LOSS_END = 6.5, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOSS = {
  slow: [[0, 0.22], [0.7, 0.35], [0.9, 1]],
  breath: [[0, 4.9], [0.6, 4.9], [1.3, 5.6], [2.1, 6.4], [2.4, 6.5]],
  dead: [[0, 0.05], [2.1, 0.05], [2.45, 0.4], [3.5, 0.56], [4.1, 1.62], [5.0, 1.9], [5.55, 2.7], [5.8, 2.95]],
  shake: [[0, 1], [0.8, 0.7], [1, 0.45], [2.1, 0.5], [2.4, 1], [3.5, 1], [3.7, 0]],
  arch: [[0, 0], [0.12, 1], [0.7, 0.9], [1, 0], [2.4, 0], [2.7, 0.55], [3.5, 0.55], [3.9, 0]],
  yaw: [[0, 0], [3.5, 0], [4.1, -0.3], [5.0, -0.45], [5.4, -1.15]],
  zoom: [[0, 1], [0.25, 1.5], [0.9, 1.4], [2.1, 1.5], [2.5, 1.6], [3.5, 2.15], [3.9, 1.5], [5.0, 1.65], [5.5, 1.3], [6.5, 1]],
  up: [[0, 430], [0.9, 430], [1.4, 330], [2.1, 330], [2.5, 450], [3.5, 470], [4.1, 290], [5.0, 300], [5.5, 90]], // camera height above his feet
};
const key = (pts, t) => { let i = 1; while (i < pts.length - 1 && t > pts[i][0]) i++; const [a, x] = pts[i - 1], [b, y] = pts[i], u = clamp((t - a) / (b - a), 0, 1); return x + (y - x) * u * u * (3 - 2 * u); };
const loss = { t: 0, next: 0, clip: 'Walking', dead: 0, breath: 0, shake: 0, arch: 0, yaw: 0, bx: 0, by: 0 };
const CUES = [
  [0, () => { snd.play('snap'); buzz([80, 40, 200]); burst(26, 620); }],
  [0.45, () => snd.play('clang')],
  [0.72, () => snd.play('clang')],
  [1.0, () => snd.play('heart')],
  [1.45, () => { snd.play('yelp', 'Ow!', 0, false); say(hero.chest.x, hero.chest.y - 130, 'ow…', '#fff3e0', 34); }],
  [1.75, () => snd.play('heart')],
  [2.35, () => { snd.play('yelp', 'Yowch!', 1, false, 1.75); buzz(300); burst(20, 520); texts.push({ x: st.px, y: st.py - 665, text: 'YOWCH!', color: '#ffd23c', size: 74, t: 0, life: 1.3 }); }],
  [2.9, () => burst(12, 420)],
  [3.4, () => rain(-210, 0.62)], [3.6, () => rain(190, 0.6)], [3.85, () => rain(-120, 0.62)],
  [3.95, () => { snd.play('thunk'); buzz(50); }],
  [4.1, () => rain(250, 0.6)], [4.3, () => rain(120, 0.62)], [4.5, () => rain(-260, 0.6)],
  [5.0, () => drips.push({ hat: 1, x: hero.hatAt.x, fy: hero.hatAt.y, sy: ceilingY(300), t: -0.3, T: 0.68, y: 0 })],
  [5.25, () => { snd.play('lose'); buzz(120); for (let i = 0; i < 12; i++) splats.push({ x: st.px + rand(-330, 60), y: st.py, vx: rand(-160, 160), vy: rand(-240, -80), g: st.py + 14, t: 0 }); }],
];
function burst(n, v) { for (const c of hero.clampAt) for (let i = 0; i < n; i++) sparks.push({ x: c.x, y: c.y, vx: rand(-v, v), vy: rand(-v, v * 0.4), t: 0, life: rand(0.25, 0.7) }); }
function rain(dx, T) { const x = clamp(st.px + dx, leftEdge(), rightEdge()); drips.push({ x, fy: st.py + rand(-10, 70), sy: ceilingY(x), t: 0, T, y: 0 }); }
function poseLoss() {
  const t = loss.t;
  loss.clip = t < 0.7 ? 'Walking' : t < 2.1 ? 'Catching_Breath' : 'Dead';
  for (const k of ['breath', 'dead', 'shake', 'arch', 'yaw']) loss[k] = key(LOSS[k], t);
  cam.zoom = calm ? 1 : key(LOSS.zoom, t); cam.x = st.px + (t > 5 ? -150 * clamp((t - 5) * 2, 0, 1) : 0); cam.y = st.py - key(LOSS.up, t);
  look();
}
function stepLoss(dt) {
  loss.t += dt;
  while (loss.next < CUES.length && loss.t >= CUES[loss.next][0]) CUES[loss.next++][1]();
  if (loss.t >= LOSS_END) return endLoss();
  poseLoss();
}
function endLoss() {
  loss.t = LOSS_END; loss.next = CUES.length; endWait = 0;
  st.px = 590; st.py = 1300; drips = []; texts = [];
  poseLoss(); game.classList.remove('cine'); $('skip').hidden = true; showPanel('lose');
}
$('skip').onclick = () => { if (mode === 'lose' && loss.t < LOSS_END) { snd.hush(); endLoss(); } };

function startNight(n, tight) {
  night = n; rules = nightRules(n); mode = 'play';
  Object.assign(st, { px: 470, py: 1440, vx: 0, vy: 0, fill: 0, tight, ow: 0, dump: 0, stun: 0 });
  cam.zoom = 1; game.classList.remove('cine'); $('skip').hidden = true;
  tightStart = tight; nightStart = score;
  tx = 470; ty = 1440; left = rules.time; caught = 0; streak = 0; bestStreak = 0; warnedFull = false;
  drips = []; splats = []; puddles = []; texts = []; sparks = []; stains = []; toss = []; chunks = [];
  nextDrip = 1; nextChunk = rules.chunks ? 5 : 1e9; lastX = 470;
  hero.pose('play');
  $('title').hidden = $('panel').hidden = true; $('hud').hidden = false;
  layout(); say(470, 760, 'Night ' + n, '#fff3e0', 96);
  snd.startMusic(); hud();
}

function endNight(won) {
  mode = won ? 'win' : 'lose'; endWait = won ? 0.9 : 1;
  drips = []; chunks = [];
  store.score = Math.max(store.score, score);
  if (won) {
    score += Math.round(100 * night + (100 - st.tight) * 2); store.score = Math.max(store.score, score); store.night = Math.max(store.night, night + 1);
    hero.pose('dance'); snd.play('win'); st.ow = 0;
  } else { 
    hero.pose('dead'); st.tight = 100; st.fill = 0; st.dump = 0; st.stun = 0; st.vx = st.vy = 0; drag = null; texts = [];
    Object.assign(loss, { t: 0, next: 0, bx: clamp(st.px + (st.px < 470 ? -150 : 150), base.x0 + 70, base.x1 - 70), by: Math.min(1560, st.py + 45) });
    snd.stopMusic(); snd.hush(); game.classList.add('cine'); $('skip').hidden = false; $('hud').hidden = true; poseLoss();
  }
  save(); hud();
}
function showPanel(kind) {
  const won = kind === 'win', paused = kind === 'pause';
  $('hud').hidden = true; $('panel').hidden = false; $('stats').hidden = paused; $('slogan').hidden = kind !== 'lose';
  $('pTitle').textContent = paused ? 'Paused' : won ? `Night ${night} survived` : 'The clamps win';
  $('pText').textContent = paused ? 'The roof is waiting.' : won ? `Night ${night + 1}: ${NIGHT_NOTES[Math.min(night, NIGHT_NOTES.length - 1)]}` : `He made it to night ${night}. Best score so far: ${store.score}.`;
  $('sScore').textContent = score; $('sCaught').textContent = caught; $('sStreak').textContent = bestStreak;
  $('pGo').textContent = paused ? 'Keep going' : won ? 'Next night' : `Retry night ${night}`;
  $('song').textContent = 'Song: ' + snd.songName();
  $('pAlt').textContent = 'Start over'; $('pAlt').hidden = won;
}
$('start').onclick = () => { snd.unlock(); score = 0; startNight(1, 0); };
$('pGo').onclick = () => {
  snd.unlock();
  if (mode === 'pause') { mode = 'play'; $('panel').hidden = true; $('hud').hidden = false; snd.startMusic(); }
  else if (mode === 'win') startNight(night + 1, Math.max(0, st.tight - TUNE.restBetweenNights));
  else { score = nightStart; startNight(night, Math.min(tightStart, 30)); }
};
$('pAlt').onclick = () => { snd.unlock(); score = 0; startNight(1, 0); };
$('sound').onclick = () => { muted = !muted; snd.unlock(); snd.setMuted(muted); $('sound').textContent = 'Sound: ' + (muted ? 'off' : 'on'); };
$('song').onclick = () => { snd.unlock(); snd.nextSong(); $('song').textContent = 'Song: ' + snd.songName(); };
function pause() { if (mode !== 'play') return; mode = 'pause'; drag = null; snd.stopMusic(); showPanel('pause'); }
$('pause').onclick = pause;
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); snd.stopMusic(); } });

// ---------------------------------------------------------------- touch: drag from anywhere, he follows the movement
let drag = null;
game.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  try { game.setPointerCapture(e.pointerId); } catch (err) {}
});
game.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId || mode !== 'play') return;
  tx = clamp(tx + (e.clientX - drag.x) / view.k * 1.3, leftEdge(), rightEdge());
  ty = clamp(ty + (e.clientY - drag.y) / view.k * 1.3, FLOOR_BACK, FLOOR_FRONT);
  drag.x = e.clientX; drag.y = e.clientY;
});
for (const n of ['pointerup', 'pointercancel']) game.addEventListener(n, e => { if (drag && drag.id === e.pointerId) drag = null; });
for (const n of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) document.addEventListener(n, e => { if (!(e.target.closest && e.target.closest('button'))) e.preventDefault(); }, { passive: false });
for (const n of ['touchend', 'pointerup', 'click']) document.addEventListener(n, () => { if (mode !== 'loading') snd.unlock(); });
const keys = {};
addEventListener('keydown', e => { keys[e.key] = 1; if (e.key === 'Escape') pause(); if (/^Arrow/.test(e.key)) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.key] = 0; });

// ---------------------------------------------------------------- rules of play
const YELPS = ['Ow!', 'Gah!', 'Yeow!', 'Yowch!'];
let thrilled = true; // flips on every yelp, so the first one is pain
function tighten(by, x, y, word) {
  streak = 0; st.tight = Math.min(100, st.tight + by); st.ow = Math.max(st.ow, by > 5 ? 1 : 0.6);
  snd.play('ratchet');
  // His yelps build with the clamps, and he alternates between pain and a guilty thrill.
  const cry = YELPS[clamp(Math.floor(st.tight / 25) - (Math.random() < 0.2 ? 1 : 0), 0, 3)];
  const voiced = by > 5 || Math.random() < 0.5;
  if (voiced) { thrilled = !word && !thrilled; st.thrill = thrilled ? 1 : 0; if (st.tight < 100) snd.play('yelp', cry, st.tight / 100, thrilled); }
  buzz(by > 5 ? 60 : 25);
  for (const c of hero.clampAt) for (let i = 0; i < 7; i++) sparks.push({ x: c.x, y: c.y, vx: rand(-420, 420), vy: rand(-460, 160), t: 0, life: rand(0.2, 0.5) });
  if (by > 5) say(hero.chest.x, hero.chest.y - 190, word || cry, thrilled ? '#ff9a4d' : '#ffd23c', 50 + st.tight * 0.36);
  const b = $('clampBar'); b.classList.remove('jolt'); void b.offsetWidth; b.classList.add('jolt');
}
function onCatch(d) {
  if (st.fill >= 99.5) {
    splash(hero.rim.x + rand(-40, 40), hero.rim.y + 10, 8); snd.play('splat'); puddle(d.x, st.py + 25, 0.7);
    tighten(d.small ? TUNE.streamTighten : TUNE.missTighten, 0, 0, 'Too full!'); return;
  }
  st.fill = Math.min(100, st.fill + (d.small ? TUNE.streamFill : TUNE.dripFill));
  caught++; streak++; bestStreak = Math.max(bestStreak, streak);
  const mult = Math.min(5, 1 + Math.floor(streak / TUNE.streakToLoosen));
  score += (d.small ? 5 : 10) * mult;
  splash(d.x, hero.rim.y, 4); snd.play('catch', st.fill, streak);
  if (streak % TUNE.streakToLoosen === 0) {
    if (st.tight > 0) { st.tight = Math.max(0, st.tight - TUNE.loosenBy); say(hero.chest.x, hero.chest.y - 190, 'Ahh, looser', '#8ff0a0', 54); snd.play('loosen'); }
    else say(hero.chest.x, hero.chest.y - 190, streak + ' in a row', '#8ff0a0', 50);
  }
  if (st.fill >= 80 && !warnedFull) { warnedFull = true; snd.play('full'); }
}
function splash(x, y, n) { for (let i = 0; i < n; i++) splats.push({ x, y, vx: rand(-190, 190), vy: rand(-330, -110), g: y + 12, t: 0 }); }
function puddle(x, y, size) { puddles.push({ x, y, r: 0, max: rand(38, 54) * size, t: 0 }); if (puddles.length > 26) puddles.shift(); }

function spawn() {
  const p = 1 - left / rules.time, gap = rules.gap * lerp(1.15, 0.8, p);
  const reach = 90 + gap * TUNE.heavySpeed * 0.62;
  const lo = Math.max(leftEdge(), lastX - reach), hi = Math.min(rightEdge(), lastX + reach);
  let x = rand(lo, hi); if (Math.abs(x - lastX) < 70) x = clamp(lastX + (Math.random() < 0.5 ? -1 : 1) * rand(80, reach), leftEdge(), rightEdge());
  const mid = 1435, fy = clamp(mid + rand(-125, 115) * rules.depth, 1310, 1555);
  const stream = Math.random() < rules.streams, n = stream ? 3 + (Math.random() * Math.min(3, night / 3) | 0) : 1;
  for (let i = 0; i < n; i++) drips.push({ x, fy, sy: ceilingY(x), t: -0.35 - i * 0.17, T: rules.fall * rand(0.92, 1.06), small: stream, y: 0 });
  stains.push({ x, y: ceilingY(x), r: 0, seed: Math.random() * 99 }); if (stains.length > 12) stains.shift();
  lastX = x; nextDrip = gap + (stream ? n * 0.13 : 0);
}

function step(dt, realDt) {
  clock += dt;
  if (mode === 'play') {
    const kx = (keys.ArrowRight || 0) - (keys.ArrowLeft || 0), ky = (keys.ArrowDown || 0) - (keys.ArrowUp || 0);
    if (kx || ky) { tx = clamp(st.px + kx * 160, leftEdge(), rightEdge()); ty = clamp(st.py + ky * 60, FLOOR_BACK, FLOOR_FRONT); }
    left -= dt; if (left <= 0) { left = 0; endNight(true); return; }
    nextDrip -= dt; if (nextDrip <= 0 && left > rules.fall * 0.6) spawn();
    nextChunk -= dt;
    if (nextChunk <= 0) { nextChunk = rules.chunks * rand(0.8, 1.2); chunks.push({ x: clamp(st.px + rand(-60, 60), leftEdge(), rightEdge()), fy: st.py, sy: 280, t: -0.8, T: 0.75, a: 0 }); snd.play('crack'); }
    if (st.fill > 12 && st.dump === 0 && st.stun <= 0 && Math.abs(st.px - DUMP.x) < 85 && st.py < 1335) {
      st.dump = 0.001; dumped = true; snd.play('dump');
      const amount = st.fill; score += Math.round(amount / 2); say(PANE.x + 40, PANE.y - 70, '+' + Math.round(amount / 2), '#9fe2ff', 50);
      for (let i = 0; i < 46; i++) toss.push({ d: 0.12 + i * 0.008, t: 0, ox: rand(-26, 26), oy: rand(-22, 22), r: rand(7, 17) });
    }
  }
  // movement: heavier bucket, slower feet
  const speed = lerp(TUNE.topSpeed, TUNE.heavySpeed, st.fill / 100) * (st.stun > 0 ? 0.15 : 1) * (st.dump > 0 ? 0.1 : 1);
  if (mode === 'play') {
    const gx = clamp((tx - st.px) * 11, -speed, speed), gy = clamp((ty - st.py) * 11, -speed * 0.6, speed * 0.6), f = Math.min(1, dt * lerp(20, 11, st.fill / 100));
    st.vx += (gx - st.vx) * f; st.vy += (gy - st.vy) * f;
  } else { // drift to centre stage, clear of the buttons
    const f = Math.min(1, dt * 3.5); st.vx *= 0.8; st.vy *= 0.8;
    if (mode === 'win') { st.px += (440 - st.px) * f; st.py += (1300 - st.py) * f; }
    if (mode === 'lose' && loss.t > 0.7) { const g = Math.min(1, realDt * 2.2); st.px += (590 - st.px) * g; st.py += (1300 - st.py) * g; }
  }
  st.px += st.vx * dt; st.py += st.vy * dt;
  st.ow = Math.max(0, st.ow - dt * 1.9); st.stun = Math.max(0, st.stun - dt);
  if (st.dump > 0) { st.dump += dt / 0.6; if (st.dump > 0.35) st.fill = Math.max(0, st.fill - dt * 420); if (st.dump >= 1) { st.dump = 0; st.fill = 0; warnedFull = false; } }

  for (const d of drips) {
    d.t += dt; if (d.hat) { d.x = hero.hatAt.x; d.fy = hero.hatAt.y; }
    if (d.t < 0) { d.y = d.sy; continue; }
    const before = d.y, u = d.t / d.T; d.y = lerp(d.sy, d.fy, u * (0.35 + 0.65 * u));
    const r = hero.rim;
    if (!d.gone && d.y >= r.y && before < r.y + 45 && Math.abs(d.x - r.x) < r.r * 1.12 + 8 && Math.abs(d.fy - st.py) < TUNE.depthReach && st.dump === 0 && mode === 'play') { d.gone = 1; onCatch(d); }
    else if (d.hat && u >= 1) { d.gone = 1; splash(d.x, d.fy, 8); snd.play('plip'); hero.plip(); }
    else if (!d.gone && u >= 1) {
      d.gone = 1; splash(d.x, d.fy, d.small ? 5 : 9); puddle(d.x, d.fy, d.small ? 0.7 : 1); snd.play('splat');
      if (mode === 'play') tighten(d.small ? TUNE.streamTighten : TUNE.missTighten);
    }
  }
  for (const c of chunks) {
    c.t += dt; if (c.t < 0) continue;
    const u = c.t / c.T; c.y = lerp(c.sy, c.fy, u * u); c.a += dt * 7;
    if (!c.gone && c.y > st.py - 560 * 0.95 && Math.abs(c.x - st.px) < 82 && Math.abs(c.fy - st.py) < 75 && mode === 'play') {
      c.gone = 1; st.stun = 0.9; st.fill *= 0.5; snd.play('thunk'); tighten(TUNE.chunkTighten, 0, 0, 'Bonk!'); rubble(c.x, c.y);
    } else if (!c.gone && u >= 1) { c.gone = 1; snd.play('thunk'); rubble(c.x, c.fy); if (mode === 'play') { score += 25; say(c.x, c.fy - 60, 'Dodged +25', '#fff3e0', 40); } }
  }
  drips = drips.filter(d => !d.gone); chunks = chunks.filter(c => !c.gone);
  for (const s of splats) { s.t += dt; s.vy += 1300 * dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.rock) s.a += dt * 9; }
  splats = splats.filter(s => s.y < s.g || s.vy < 0);
  for (const p of puddles) { p.t += dt; p.r += (p.max - p.r) * Math.min(1, dt * 7); }
  for (const s of stains) s.r += (1 - s.r) * Math.min(1, dt * 2);
  for (const s of sparks) { s.t += dt; s.vy += 1100 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  sparks = sparks.filter(s => s.t < s.life);
  for (const t of texts) t.t += dt; texts = texts.filter(t => t.t < (t.life || 1.1));
  for (const w of toss) w.t += dt; toss = toss.filter(w => w.t < w.d + 0.55);
  if (mode === 'play' && st.tight >= 100) endNight(false);
  if (mode === 'win' && endWait > 0) { endWait -= dt; if (endWait <= 0) showPanel(mode); }
}
function rubble(x, y) { for (let i = 0; i < 9; i++) splats.push({ x, y, vx: rand(-260, 260), vy: rand(-420, -120), g: Math.max(y + 20, st.py), t: 0, rock: rand(8, 20), a: rand(0, 6) }); }

// ---------------------------------------------------------------- drawing
function ellipse(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); }
function drawDrop(c, x, y, r, stretch) {
  const h = r * stretch;
  c.beginPath(); c.moveTo(x, y - h * 2.1); c.bezierCurveTo(x + r * 0.35, y - h * 0.9, x + r, y - r * 0.5, x + r, y); c.arc(x, y, r, 0, Math.PI); c.bezierCurveTo(x - r, y - r * 0.5, x - r * 0.35, y - h * 0.9, x, y - h * 2.1);
  c.fillStyle = '#4cc3ff'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#eafaff'; c.stroke();
  c.fillStyle = '#ffffffd0'; ellipse(c, x - r * 0.35, y - r * 0.15, r * 0.22, r * 0.4); c.fill();
}
const flakes = Array.from({ length: 9 }, () => [Math.random(), Math.random(), rand(0.4, 1)]);
function drawWindow(c) { // the pane he throws water through, swung open
  const x = 312, y = 750, w = 90, h = 80;
  c.fillStyle = '#060a22'; c.fillRect(x, y, w, h);
  c.fillStyle = '#ffffffcc';
  for (const [a, b, s] of flakes) { const v = (b + clock * 0.35 * s) % 1; ellipse(c, x + ((a + v * 0.4) % 1) * w, y + v * h, 2.6, 2.6); c.fill(); }
  c.fillStyle = '#17141a'; c.strokeStyle = '#17141a'; c.lineWidth = 7;
  c.beginPath(); c.moveTo(x, y); c.lineTo(x - 40, y + 14); c.lineTo(x - 40, y + h + 24); c.lineTo(x, y + h); c.closePath(); c.stroke();
  c.fillStyle = '#5f8cff3a'; c.fill();
}
function drawBack() {
  const c = back; c.clearRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  drawWindow(c);
  for (const s of stains) {
    c.save(); c.translate(s.x, s.y); c.globalAlpha = 0.8 * s.r;
    for (const [q, col] of [[1, '#6b3d18'], [0.68, '#472509']]) {
      c.beginPath(); for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU, r = (34 + 11 * Math.sin(a * 3 + s.seed) + 7 * Math.sin(a * 5 + s.seed * 2)) * q * s.r; c.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.42); }
      c.fillStyle = col; c.fill();
    }
    c.restore();
  }
  for (const p of puddles) {
    const k = p.y / 1440; c.globalAlpha = 0.75; c.fillStyle = '#2b6ea8'; ellipse(c, p.x, p.y, p.r * k, p.r * 0.3 * k); c.fill();
    c.strokeStyle = '#a9e2ff'; c.lineWidth = 2.5; ellipse(c, p.x, p.y, p.r * k, p.r * 0.3 * k); c.stroke();
    c.fillStyle = '#d9f4ff'; ellipse(c, p.x - p.r * 0.35, p.y - p.r * 0.08, p.r * 0.25, p.r * 0.05); c.fill();
  }
  c.globalAlpha = 1;
  if (mode === 'play') {
    const need = clamp((st.fill - 12) / 60, 0, 1), pulse = 0.5 + 0.5 * Math.sin(clock * 7);
    if (need > 0) {
      c.globalAlpha = 0.35 + need * 0.6; c.strokeStyle = '#7fd8ff'; c.lineWidth = 6 + need * pulse * 5; c.fillStyle = '#1c86d866';
      ellipse(c, DUMP.x, DUMP.y, 92 + need * pulse * 8, 26); c.fill(); c.stroke(); c.globalAlpha = 1;
    }
  }
  for (const d of drips) { // landing marks
    const u = clamp((d.t + 0.35) / (d.T + 0.35), 0, 1); if (d.t < -0.35) continue;
    if (d.hat) continue;
    const k = d.fy / 1440; c.fillStyle = `rgba(10,30,60,${0.25 + 0.4 * u})`; ellipse(c, d.x, d.fy, (16 + 26 * u) * k, (6 + 8 * u) * k); c.fill();
    c.strokeStyle = `rgba(140,220,255,${0.45 + 0.5 * u})`; c.lineWidth = 4; ellipse(c, d.x, d.fy, (72 - 30 * u) * k, (22 - 9 * u) * k); c.stroke();
  }
  for (const h of chunks) {
    const on = Math.sin(clock * 28) > -0.2; c.strokeStyle = on ? '#ff4a3d' : '#ff4a3d66'; c.lineWidth = 7; c.fillStyle = '#ff2a1d44';
    ellipse(c, h.x, h.fy, 82, 25); c.fill(); c.stroke();
  }
  const s = st.py / 1440; // his shadow
  const g = c.createRadialGradient(0, 0, 5, 0, 0, 130); g.addColorStop(0, '#000000b0'); g.addColorStop(1, '#00000000');
  c.save(); c.translate(st.px, st.py); c.scale(s, s * 0.24); c.fillStyle = g; c.fillRect(-140, -140, 280, 280); c.restore();
  for (const d of drips) if (d.fy < st.py - 40) drip(c, d);
}
function drip(c, d) {
  if (d.t < 0) { if (d.t > -0.35) drawDrop(c, d.x, d.sy + 6, 5 + (d.t + 0.35) * 22, 0.7); return; }
  drawDrop(c, d.x, d.y, d.small ? 11 : 15, 1 + clamp(d.t / d.T, 0, 1) * 0.6);
}
function comic(c, t) {
  const p = Math.min(1, t.t * 9), end = t.life || 1.1, a = t.t > end - 0.35 ? (end - t.t) / 0.35 : 1;
  c.save(); c.globalAlpha = Math.max(0, a); c.font = `${t.size * (0.6 + 0.4 * p)}px "Titan One", Rubik, sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round';
  const half = c.measureText(t.text).width / 2 + 14, x = clamp(t.x, view.x0 + half, view.x1 - half);
  c.translate(x, t.y - t.t * 50); c.lineWidth = t.size * 0.2; c.strokeStyle = '#2a0d10'; c.strokeText(t.text, 0, 0); c.fillStyle = t.color; c.fillText(t.text, 0, 0); c.restore();
}
function drawFront() {
  const c = front; c.clearRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  if (mode === 'play' && st.fill > 60 && !st.dump) {
    const y = PANE.y + 130 + Math.sin(clock * 8) * 9;
    comic(c, { x: PANE.x, y: PANE.y - 60 + Math.sin(clock * 8) * 6, text: st.fill > 85 ? 'Dump it!' : 'Dump here', size: 44, color: '#9fe2ff', t: 0.12 });
    c.fillStyle = '#9fe2ff'; c.strokeStyle = '#2a0d10'; c.lineWidth = 6; c.beginPath(); c.moveTo(PANE.x, y - 62); c.lineTo(PANE.x + 26, y - 26); c.lineTo(PANE.x + 10, y - 26); c.lineTo(PANE.x + 10, y); c.lineTo(PANE.x - 10, y); c.lineTo(PANE.x - 10, y - 26); c.lineTo(PANE.x - 26, y - 26); c.closePath(); c.stroke(); c.fill();
  }
  for (const d of drips) if (d.fy >= st.py - 40) drip(c, d);
  for (const w of toss) {
    const u = (w.t - w.d) / 0.55; if (u < 0) continue;
    const x = lerp(hero.rim.x - 20, PANE.x, u) + w.ox * (1 - u * 0.4), y = lerp(hero.rim.y, PANE.y, u) - Math.sin(u * Math.PI) * 170 + w.oy * (1 - u * 0.4), r = w.r * (1 - u * 0.45);
    c.fillStyle = '#4cc3ffd8'; ellipse(c, x, y, r * 1.3, r); c.fill(); c.fillStyle = '#e8faffd0'; ellipse(c, x - r * 0.3, y - r * 0.3, r * 0.4, r * 0.25); c.fill();
  }
  for (const s of splats) {
    if (s.rock) { c.save(); c.translate(s.x, s.y); c.rotate(s.a); c.fillStyle = '#cdb79a'; c.fillRect(-s.rock / 2, -s.rock / 2, s.rock, s.rock * 0.8); c.restore(); }
    else { c.fillStyle = '#a5e4ff'; ellipse(c, s.x, s.y, 5, 6.5); c.fill(); }
  }
  for (const h of chunks) {
    if (h.t < 0) { c.fillStyle = '#d9c4a6'; for (let i = 0; i < 6; i++) { const u = (clock * 1.7 + i / 6) % 1; ellipse(c, h.x + Math.sin(i * 9) * 38, h.sy + u * 170, 4, 4); c.fill(); } continue; }
    c.save(); c.translate(h.x, h.y); c.rotate(h.a); c.fillStyle = '#e4d3b8'; c.strokeStyle = '#7a5a38'; c.lineWidth = 6;
    c.beginPath(); [[-46, -20], [-14, -38], [30, -30], [48, 4], [22, 34], [-26, 30]].forEach(p => c.lineTo(...p)); c.closePath(); c.stroke(); c.fill();
    c.fillStyle = '#8a5b2c99'; ellipse(c, 6, 4, 22, 14); c.fill(); c.restore();
  }
  c.lineCap = 'round';
  for (const s of sparks) { c.strokeStyle = s.t < s.life * 0.5 ? '#fff7c2' : '#ffb52e'; c.lineWidth = 5; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * 0.04, s.y - s.vy * 0.04); c.stroke(); }
  for (const t of texts) comic(c, t);
}

// ---------------------------------------------------------------- HUD
{ let d = 'M0 14V5'; for (let x = 0; x < 640; x += 40) d += `Q${x + 10} 0 ${x + 20} 5T${x + 40} 5`; $('wave').setAttribute('d', d + 'V14z'); }
const shown = {};
function put(id, v, set) { if (shown[id] !== v) { shown[id] = v; set(v); } }
function hud() {
  const T = st.tight, F = st.fill;
  put('t', Math.ceil(left), v => { $('time').textContent = v; $('time').classList.toggle('low', v <= 5); if (v <= 5 && v > 0 && mode === 'play') snd.play('tick'); });
  put('s', score, v => $('score').textContent = v);
  put('n', night, v => $('night').textContent = 'Night ' + v);
  put('m', Math.min(5, 1 + Math.floor(streak / TUNE.streakToLoosen)), v => $('mult').textContent = v > 1 ? v + '× streak' : '');
  put('c', Math.round(T), v => {
    $('clampFill').style.width = `calc(${v}% - ${v * 0.04}px)`;
    const a = lerp(15, 0, v / 100); $('jawA').setAttribute('transform', `rotate(${-a} 14.5 12)`); $('jawB').setAttribute('transform', `rotate(${a} 14.5 12)`);
    $('clampWord').textContent = v < 20 ? 'Loose' : v < 45 ? 'Snug' : v < 70 ? 'Tight' : v < 88 ? 'Ouch' : 'Yowch!';
    $('clampBar').lastElementChild.classList.toggle('hot', v >= 70);
  });
  put('b', Math.round(F), v => { $('bucketFill').style.width = `calc(${v}% - ${v * 0.04}px)`; $('bucketWord').textContent = v < 5 ? 'Empty' : v < 50 ? 'Light' : v < 80 ? 'Heavy' : 'Dump it!'; $('bucketBar').lastElementChild.classList.toggle('hot', v >= 80); });
}

// ---------------------------------------------------------------- loop
let last = 0;
function advance(dt) { // one frame of the whole game
  const real = dt;
  if (mode === 'lose' && endWait > 0) { dt *= key(LOSS.slow, loss.t); stepLoss(real); }
  if (mode !== 'pause') step(dt, real);
  hero.update(mode === 'pause' ? 0.0001 : dt, clock, { ...st, fill: st.fill / 100, tight: st.tight / 100, loss });
  drawBack(); drawFront(); if (!$('hud').hidden) hud();
  if (mode === 'play') snd.updateMusic(st.tight / 100);
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  if (!window.__hold) advance(dt);
  requestAnimationFrame(frame);
}
window.__test = { advance, st, startNight, get mode() { return mode; }, get drips() { return drips; }, get chunks() { return chunks; }, get left() { return left; }, loss, get score() { return score; }, goto(x, y) { tx = x; ty = y; }, get hero() { return hero; } };

layout();
createHero($('gl')).then(h => {
  hero = h; layout(); mode = 'title'; snd.preload();
  st.tight = 25; st.fill = 30;
  $('load').hidden = true; $('start').hidden = false;
  if (store.score) $('best').textContent = `Best score ${store.score}, reached night ${store.night}`;
  requestAnimationFrame(frame);
}).catch(err => { console.error(err); $('load').textContent = 'The 3D character could not load. Check your connection and reload the page.'; });
