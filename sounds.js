// All sound effects are synthesised here, so there are no audio files to load.
// Music: MP3s in assets/, listed here. The first one is the default, and they loop in order.
const SONGS = [
  { name: 'Kissed by a Rosé', file: 'assets/kissed-by-a-rose.mp3' },
  { name: 'Drip Grip', file: 'assets/drip-grip.mp3' },
];

let ac = null, master, music, sfx, noiseBuf, muted = false;
let player = null, songIndex = 0, playing = -1, beat = 0, nextBeat = 0, wantMusic = false;

export function unlock() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.9;
    const comp = ac.createDynamicsCompressor();
    master.connect(comp).connect(ac.destination);
    sfx = ac.createGain(); sfx.connect(master);
    music = ac.createGain(); music.gain.value = 0.5; music.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
  resume();
}

export function setMuted(m) {
  muted = m;
  if (ac) master.gain.setTargetAtTime(m ? 0 : 0.9, ac.currentTime, 0.02);
}

function env(peak, attack, decay, t) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}
function tone(type, f0, f1, peak, decay, delay = 0, out = sfx) {
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = env(peak, 0.004, decay, t);
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + decay);
  o.connect(g).connect(out); o.start(t); o.stop(t + decay + 0.05);
}
function hiss(type, f0, f1, q, peak, decay, delay = 0, out = sfx) {
  const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = env(peak, 0.005, decay, t);
  s.buffer = noiseBuf; s.loop = true;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + decay);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + decay + 0.05);
}

// ---- his voice: a buzzing throat pushed through moving vowel shapes.
// Each word is a path through vowels: [how far through the word, vowel].
const VOWELS = { i: [300, 2250, 3000], e: [520, 1800, 2550], a: [790, 1230, 2600], o: [500, 900, 2450], u: [350, 780, 2300] };
const WORDS = {
  'Ow!': { path: [[0, 'a'], [0.45, 'a'], [1, 'u']], len: 0.3 },
  'Gah!': { path: [[0, 'e'], [0.12, 'a'], [1, 'a']], len: 0.34, start: 'g' },
  'Yeow!': { path: [[0, 'i'], [0.2, 'e'], [0.5, 'a'], [1, 'u']], len: 0.44 },
  'Yowch!': { path: [[0, 'i'], [0.22, 'a'], [0.6, 'a'], [1, 'u']], len: 0.46, end: 'ch' },
  ha: { path: [[0, 'a'], [1, 'a']], len: 0.1 },
};
// Pitch over the word. Pain jumps up and sags with a groan; a thrill swoops up into a whoop.
const PAIN = [[0, 1], [0.22, 1.7], [0.5, 1.5], [1, 0.72]];
const THRILL = [[0, 1], [0.18, 1.35], [0.4, 1.15], [0.8, 2.15], [1, 2.3]];
const HA = [[0, 1.15], [1, 0.9]];
const along = (pts, u) => { let i = 1; while (i < pts.length - 1 && u > pts[i][0]) i++; const [a, x] = pts[i - 1], [b, y] = pts[i]; return x + (y - x) * Math.min(1, Math.max(0, (u - a) / (b - a))); };

let mouth = null; // he has one mouth, so a new yelp cuts off the last one
function say(word, power, tune, t, base, loud, out, stretch = 1) {
  const w = WORDS[word], thrill = tune === THRILL, len = word === 'ha' ? w.len : w.len * (thrill ? 1.25 : 1) * (0.85 + power * 0.75) * stretch;
  const N = Math.ceil(len * 120) + 2, pitch = new Float32Array(N);
  let wob = 0;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1); wob = wob * 0.7 + (Math.random() - 0.5) * (thrill ? 0.02 : 0.03 + power * 0.05);
    const vib = Math.sin(u * len * 2 * Math.PI * (thrill ? 6.5 : 9)) * (thrill ? 0.05 * Math.max(0, u - 0.6) * 2 : 0.025 * power);
    pitch[i] = base * along(tune, u) * (1 + wob + vib);
  }
  const throat = ac.createOscillator(); throat.type = 'sawtooth'; throat.frequency.setValueCurveAtTime(pitch, t, len);
  const buzz = ac.createGain(); buzz.gain.value = 0.8; throat.connect(buzz);
  // rasp: a wobble an octave down, the sound of a voice cracking
  const crack = ac.createOscillator(), crackAmt = ac.createGain(); crack.type = 'triangle';
  crack.frequency.setValueCurveAtTime(pitch.map(p => p / 2), t, len); crackAmt.gain.value = thrill ? 0.06 : 0.1 + power * 0.4; crack.connect(crackAmt).connect(buzz.gain);
  const air = ac.createBufferSource(), airAmt = ac.createGain(); air.buffer = noiseBuf; air.loop = true; airAmt.gain.value = word === 'ha' ? 0.3 : thrill ? 0.14 : 0.1; air.connect(airAmt);
  const env = ac.createGain(); env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(loud, t + (w.start ? 0.012 : 0.03)); env.gain.setValueAtTime(loud, t + len * (thrill ? 0.87 : 0.7)); env.gain.exponentialRampToValueAtTime(0.0001, t + len);
  [1, 0.55, 0.28].forEach((amp, k) => {
    const f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'bandpass'; f.Q.value = [6, 9, 11][k]; g.gain.value = amp;
    w.path.forEach(([u, v], i) => { const hz = VOWELS[v][k] * (thrill ? 1.06 : 1); i ? f.frequency.linearRampToValueAtTime(hz, t + u * len) : f.frequency.setValueAtTime(hz, t); });
    buzz.connect(f); airAmt.connect(f); f.connect(g).connect(env);
  });
  env.connect(out);
  for (const n of [throat, crack]) { n.start(t); n.stop(t + len); } air.start(t, Math.random() * 0.5); air.stop(t + len);
  if (w.start) hiss('bandpass', 1500, 900, 2, 0.3, 0.03, t - ac.currentTime, out);
  if (w.end) hiss('bandpass', 3500, 2700, 1.4, 0.3, 0.14, t - ac.currentTime + len * 0.94, out);
  return len;
}
// power is clamp tightness, 0 to 1. It makes him louder, higher, longer and raspier.
function yelp(word, power, thrill, stretch = 1) {
  let t = ac.currentTime + 0.04;
  if (mouth) mouth.gain.setTargetAtTime(0, ac.currentTime, 0.015);
  mouth = ac.createGain(); mouth.connect(sfx);
  const base = (thrill ? 150 : 135) * (1 + power * (thrill ? 0.4 : 0.6)) * (0.95 + Math.random() * 0.1), loud = 0.7 + power * 0.75;
  t += say(word, power, thrill ? THRILL : PAIN, t, base, loud, mouth, stretch);
  if (thrill && power > 0.45) { // breathless laugh
    const n = power > 0.75 ? 4 : 2; t += word === 'Yowch!' ? 0.16 : 0.06;
    for (let i = 0; i < n; i++) { say('ha', power, HA, t, base * (1.75 - i * 0.14), loud * (0.6 - i * 0.08), mouth); t += 0.15; }
  }
}

const FX = {
  catch: (fill, streak) => {
    const f = 620 + fill * 5 + Math.min(streak, 24) * 14;
    tone('sine', f, f * 1.9, 0.35, 0.09); tone('triangle', 2300, 1900, 0.05, 0.16);
  },
  splat: () => { hiss('lowpass', 1900, 300, 1, 0.5, 0.16); tone('sine', 260, 90, 0.35, 0.12); },
  ratchet: () => { for (let i = 0; i < 4; i++) { hiss('bandpass', 2600 + i * 350, 2000, 6, 0.8, 0.03, i * 0.045); tone('square', 210 + i * 40, 160, 0.09, 0.03, i * 0.045); } },
  loosen: () => { [784, 988, 1319].forEach((f, i) => tone('triangle', f, f, 0.25, 0.22, i * 0.07)); hiss('highpass', 2000, 5000, 1, 0.12, 0.3); },
  dump: () => { hiss('bandpass', 500, 1700, 0.8, 0.9, 0.5); hiss('lowpass', 1400, 300, 1, 0.5, 0.5, 0.35); },
  full: () => { tone('square', 440, 440, 0.12, 0.09); tone('square', 330, 330, 0.12, 0.12, 0.11); },
  crack: () => { hiss('highpass', 1200, 2500, 1, 0.4, 0.12); hiss('bandpass', 700, 300, 2, 0.6, 0.25, 0.06); },
  thunk: () => { tone('sine', 180, 50, 0.9, 0.25); hiss('lowpass', 1200, 200, 1, 0.7, 0.2); },
  tick: () => tone('square', 1200, 1200, 0.05, 0.04),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.35, i === 5 ? 0.6 : 0.16, i * 0.12)),
  lose: () => { [392, 370, 349, 262].forEach((f, i) => tone('sawtooth', f, i === 3 ? 180 : f * 0.97, 0.16, i === 3 ? 0.9 : 0.26, 0.5 + i * 0.28)); FX.thunk(); },
  yelp,
  snap: () => { hiss('bandpass', 3200, 900, 1.2, 1, 0.12); tone('square', 520, 90, 0.3, 0.18); tone('sine', 120, 38, 1, 0.7); tone('triangle', 2900, 2700, 0.14, 0.9, 0.02); },
  clang: () => { [610, 973, 1487, 2210].forEach((f, i) => tone('triangle', f, f * 0.985, 0.2 / (i + 1), 0.7 - i * 0.1)); hiss('bandpass', 2000, 1200, 2, 0.4, 0.06); },
  heart: () => { tone('sine', 78, 42, 0.9, 0.16); tone('sine', 66, 38, 0.7, 0.18, 0.2); },
  plip: () => { tone('sine', 900, 1900, 0.3, 0.08); tone('sine', 1300, 2500, 0.12, 0.07, 0.1); },
};
export function play(name, ...args) {
  if (!ac || muted || ac.state !== 'running') return;
  FX[name](...args);
}

// Fallback tune if the songs can't load: a tiptoeing bass line that quickens as the clamps tighten.
const BASS = [45, 0, 52, 0, 48, 0, 52, 51, 45, 0, 52, 0, 50, 49, 48, 47];
const LEAD = [0, 0, 0, 69, 0, 72, 0, 0, 0, 0, 71, 0, 68, 0, 0, 0];
const hz = n => 440 * Math.pow(2, (n - 69) / 12);
export function updateMusic(tension) {
  if (!ac || !wantMusic || (SONGS.length && !SONGS[songIndex].failed) || ac.state !== 'running') return;
  if (nextBeat < ac.currentTime - 0.3) nextBeat = ac.currentTime + 0.05;
  while (nextBeat < ac.currentTime + 0.15) {
    const d = nextBeat - ac.currentTime, b = BASS[beat % 16], l = LEAD[beat % 16];
    if (b) tone('triangle', hz(b), hz(b) * 0.99, 0.5, 0.2, d, music);
    if (l && (beat >> 4) % 2) tone('sine', hz(l), hz(l), 0.22, 0.16, d, music);
    if (beat % 4 === 2) hiss('highpass', 7000, 7000, 1, 0.07, 0.03, d, music);
    beat++; nextBeat += 0.2 - tension * 0.06;
  }
}

// Songs are fetched whole and played from memory, which iPhones handle more reliably than streaming.
function load(i) {
  const s = SONGS[i];
  return s.job || (s.job = fetch(s.file).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
    .then(b => { s.url = URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })); })
    .catch(() => { s.job = null; s.failed = true; })
    .then(resume));
}
// Starts or continues the current song. Safe to call often: phones only allow it after a touch.
function resume() {
  if (!ac || !wantMusic || !SONGS.length) return;
  const s = SONGS[songIndex];
  if (!s.url) { if (!s.job && !s.failed) load(songIndex); return; }
  if (!player) {
    player = new Audio(); player.preload = 'auto';
    ac.createMediaElementSource(player).connect(music);
    player.addEventListener('ended', nextSong);
  }
  if (playing !== songIndex) { player.src = s.url; playing = songIndex; }
  if (player.paused) player.play().catch(() => {});
}
export function nextSong() { songIndex = (songIndex + 1) % SONGS.length; load(songIndex); startMusic(); }
export const songName = () => SONGS.length ? SONGS[songIndex].name : '';
export function startMusic() { wantMusic = true; resume(); }
export function stopMusic() { wantMusic = false; if (player) player.pause(); }
export async function preload() { for (let i = 0; i < SONGS.length; i++) await load(i); }
export function hush() { if (mouth) mouth.gain.setTargetAtTime(0, ac.currentTime, 0.02); }
