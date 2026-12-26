// Tüm sesler WebAudio ile üretilir; ses dosyası yok.
let ctx, out, noise, murmur; export const audio = { on: localStorage.gm_sound !== '0' };
export function unlock() {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  out = ctx.createGain(); out.gain.value = audio.on ? 0.6 : 0; const c = ctx.createDynamicsCompressor(); out.connect(c).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.playbackRate.value = 0.5; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 480; f.Q.value = 0.6; murmur = ctx.createGain(); murmur.gain.value = 0; n.connect(f).connect(murmur).connect(out); n.start();
}
export function setSound(on) { audio.on = on; localStorage.gm_sound = on ? '1' : '0'; if (out) out.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, 0.03); }
export const crowd = (v) => murmur?.gain.setTargetAtTime(v, ctx.currentTime, 0.6);
function tone(type, f0, f1, dur, vol, at = 0) { const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur); }
function hiss(type, f, q, dur, vol, atk = 0.002) { const t = ctx.currentTime, n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.001, t + dur); n.connect(b).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + dur); }
function whistle(at, d) { for (const f of [2350, 2480]) { const t = ctx.currentTime + at, o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; l.frequency.value = 34; lg.gain.value = 130; l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.02); g.gain.setValueAtTime(0.1, t + d - 0.04); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g).connect(out); o.start(t); l.start(t); o.stop(t + d); l.stop(t + d); } }
export function sfx(e, s = 0) {
  if (!ctx || ctx.state !== 'running' || !audio.on) return;
  if (e === 'kick') { tone('sine', 190 + s * 60, 55, 0.13, 0.5 + s * 0.5); hiss('lowpass', 1400 + s * 1800, 0.5, 0.07, 0.25 + s * 0.3); }
  else if (e === 'trap') tone('sine', 150, 80, 0.07, 0.22); else if (e === 'bounce') tone('sine', 120, 60, 0.09, 0.22); else if (e === 'save' || e === 'punch') { tone('sine', 130, 60, 0.12, 0.6); hiss('bandpass', 900, 0.7, 0.12, 0.4); hiss('bandpass', 700, 0.5, 1.1, 0.16, 0.25); }
  else if (e === 'post') { for (const f of [820, 1370, 2210]) tone('sine', f, f * 0.99, 0.7, 0.18); hiss('bandpass', 600, 0.5, 1, 0.2, 0.2); } else if (e === 'wall') { hiss('highpass', 2600, 0.4, 0.3, 0.14); tone('triangle', 240, 140, 0.12, 0.15); } else if (e === 'tackle') hiss('bandpass', 1800, 0.5, 0.25, 0.32);
  else if (e === 'whistle') whistle(0, 0.38); else if (e === 'end') { whistle(0, 0.25); whistle(0.35, 0.25); whistle(0.7, 0.8); } else if (e === 'gold') { whistle(0, 0.2); whistle(0.3, 0.5); } else if (e === 'beep') tone('square', 520, 520, 0.09, 0.06); else if (e === 'call') tone('sine', 640, 900, 0.12, 0.14); else if (e === 'click') tone('sine', 420, 300, 0.05, 0.14); else if (e === 'join') { tone('sine', 520, 520, 0.12, 0.16); tone('sine', 780, 780, 0.18, 0.16, 0.1); }
  else if (e === 'goal') { hiss('bandpass', 760, 0.45, 3.4, 0.7, 0.18); hiss('highpass', 3000, 0.4, 0.4, 0.2); for (const [f, a] of [[392, 0.05], [523, 0.2], [659, 0.35], [784, 0.5]]) tone('triangle', f, f, 0.45, 0.14, a); }
}
