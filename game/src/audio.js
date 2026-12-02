// audio.js — the engine sound: one WebAudio oscillator whose pitch follows
// the player's speed, plus a soft skid hiss when the car drifts. No audio
// files, no network: everything is synthesized in the browser.

export function makeEngineSound() {
  const sound = {
    ctx: null,
    osc: null,
    osc2: null,
    gain: null,
    skidGain: null,
    muted: false,
    running: false,
  };

  sound.start = function () {
    if (sound.ctx || sound.running) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const skid = ctx.createGain();
      skid.gain.value = 0.0;
      // A looping noise buffer for the skid hiss.
      const len = ctx.sampleRate * 0.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 1400;
      noise.connect(noiseFilter);
      noiseFilter.connect(skid);
      skid.connect(ctx.destination);
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 70;
      osc2.frequency.value = 105;
      osc.start();
      osc2.start();
      noise.start();
      sound.ctx = ctx;
      sound.osc = osc;
      sound.osc2 = osc2;
      sound.gain = gain;
      sound.skidGain = skid;
      sound.running = true;
    } catch (err) {
      sound.running = false;
    }
  };

  sound.update = function (speedRatio, drifting, racing) {
    if (!sound.ctx || !sound.running) return;
    const t = sound.ctx.currentTime;
    const target = sound.muted ? 0 : racing ? 0.05 + speedRatio * 0.075 : 0.02;
    sound.gain.gain.setTargetAtTime(target, t, 0.08);
    const freq = 62 + speedRatio * 175 + (drifting ? 22 : 0);
    sound.osc.frequency.setTargetAtTime(freq, t, 0.06);
    sound.osc2.frequency.setTargetAtTime(freq * 1.5, t, 0.06);
    const skid = sound.muted ? 0 : drifting ? 0.05 : 0;
    sound.skidGain.gain.setTargetAtTime(skid, t, 0.05);
  };

  sound.toggleMute = function () {
    sound.muted = !sound.muted;
    return sound.muted;
  };

  return sound;
}
