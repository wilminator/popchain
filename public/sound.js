// Sound effects, made on the fly with the Web Audio API. No audio files at all.
//
// How Web Audio works, in one paragraph: you build a little graph of "nodes"
// and connect them, ending at ctx.destination (the speakers). An OscillatorNode
// makes a pure tone (sine, triangle, square...). A GainNode is a volume knob,
// and you can schedule that knob to move over time, which is how a sound gets
// its shape: a quick rise (attack) and a fade (decay). Changing the oscillator's
// frequency over time makes it slide up or down in pitch.
//
// Browsers only let a page make sound after the player has touched it, so
// unlock() must be called from a tap or click.

let ctx = null, master = null, muted = false;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;   // overall volume
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
}

// One tone: type of wave, start and end pitch (Hz), length (s), loudness, delay (s).
function tone(type, f1, f2, len, vol = 0.3, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f1, t);
  osc.frequency.exponentialRampToValueAtTime(f2, t + len);   // pitch slide
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(vol, t + 0.01);        // fast attack, no click
  env.gain.exponentialRampToValueAtTime(0.0001, t + len);      // fade out
  osc.connect(env).connect(master);
  osc.start(t); osc.stop(t + len + 0.02);
}

// A short burst of noise, filtered so it sounds like a soft "pff" rather than static.
let noiseBuf = null;
function puff(len = 0.08, vol = 0.2, freq = 2500) {
  if (!ctx || muted) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(), filt = ctx.createBiquadFilter(), env = ctx.createGain();
  src.buffer = noiseBuf;
  filt.type = 'bandpass'; filt.frequency.value = freq; filt.Q.value = 1.2;
  env.gain.setValueAtTime(vol, t);
  env.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(filt).connect(env).connect(master);
  src.start(t); src.stop(t + len + 0.02);
}

// Chain pops climb a major pentatonic scale. Any notes from this scale sound
// nice together, so a long chain plays a little happy run instead of noise.
const SCALE = [0, 2, 4, 7, 9];
function note(step) {
  const octave = Math.floor(step / SCALE.length), deg = SCALE[step % SCALE.length];
  return 523.25 * 2 ** (octave + deg / 12);    // starting from C5
}

// Throttle sounds that can fire many times a frame (wall bounces), so they don't pile up.
let lastTick = 0;

export const sfx = {
  launch()      { tone('sine', 300, 700, 0.12, 0.18); },                       // tap: "fwip" upward
  pop(chain)    { puff(0.07, 0.25); tone('triangle', note(chain), note(chain) * 1.5, 0.12, 0.25); },
  bump()        { tone('sine', 500, 650, 0.06, 0.08); },                        // swipe: light tick up
  flick(power)  { puff(0.12, 0.15, 1500 + power * 2500); tone('sine', 300, 900 + power * 900, 0.16, 0.2); },
  bounce()      { const n = performance.now(); if (n - lastTick < 60) return; lastTick = n; tone('sine', 900, 600, 0.05, 0.06); },
  heartLost()   { tone('sine', 220, 110, 0.25, 0.25); },                       // soft low "bwomp"
  gameOver()    { [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.98, 0.3, 0.25, i * 0.18)); },
  newBest()     { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.18, 0.22, i * 0.1)); },
};
