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

// "Yowch!": a buzzy voice pushed through moving vowel filters, ending in a "ch".
function yowch(pain) {
  const t = ac.currentTime + 0.05, len = 0.34 + pain * 0.25, up = 1 + pain * 0.45;
  const o = ac.createOscillator(), vib = ac.createOscillator(), vg = ac.createGain(), g = ac.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(170 * up, t);
  o.frequency.exponentialRampToValueAtTime(330 * up, t + len * 0.35);
  o.frequency.exponentialRampToValueAtTime(150 * up, t + len);
  vib.frequency.value = 9; vg.gain.value = 9 + pain * 14; vib.connect(vg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + 0.04);
  g.gain.setValueAtTime(1, t + len * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  const formants = [[300, 820, 380, 7, 1.1], [2300, 1250, 850, 9, 0.7], [3000, 2600, 2400, 9, 0.25]];
  for (const [a, b, c, q, amp] of formants) {
    const f = ac.createBiquadFilter(), fg = ac.createGain();
    f.type = 'bandpass'; f.Q.value = q; fg.gain.value = amp;
    f.frequency.setValueAtTime(a, t);
    f.frequency.linearRampToValueAtTime(b, t + len * 0.4);
    f.frequency.linearRampToValueAtTime(c, t + len);
    o.connect(f).connect(fg).connect(g);
  }
  g.connect(sfx);
  o.start(t); vib.start(t); o.stop(t + len + 0.05); vib.stop(t + len + 0.05);
  hiss('bandpass', 3600, 2800, 1.5, 0.22, 0.13, len);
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
  yowch,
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
