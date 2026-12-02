// Procedural WebAudio only — no audio files. Engine hum pitched with speed,
// skid noise, countdown beeps. The AudioContext is created lazily on the
// first user gesture so headless runs stay silent-safe.

let ctx = null, engineOsc = null, engineGain = null, skidSrc = null, skidGain = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(lp); lp.connect(engineGain); engineGain.connect(ctx.destination);
    engineOsc.start();
    // Skid: looped noise through a bandpass.
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSrc = ctx.createBufferSource(); skidSrc.buffer = buf; skidSrc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8;
    skidGain = ctx.createGain(); skidGain.gain.value = 0;
    skidSrc.connect(bp); bp.connect(skidGain); skidGain.connect(ctx.destination);
    skidSrc.start();
  } catch (e) { ctx = null; }
}

export function engineSound(speedRatio, drifting) {
  if (!ctx || !engineGain) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(55 + speedRatio * 210, t, 0.08);
  engineGain.gain.setTargetAtTime(0.045 + speedRatio * 0.05, t, 0.1);
  skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, t, 0.05);
}

export function beep(final) {
  if (!ctx) return;
  try {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = final ? 880 : 440;
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (final ? 0.5 : 0.22));
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + (final ? 0.5 : 0.22));
  } catch (e) { /* silent */ }
}

export function silence() {
  if (!ctx) return;
  try {
    engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  } catch (e) { /* silent */ }
}
