// Sky Courier — synthesized sound, WebAudio only, no audio files.
// One clear job: engine hum, wind, and event sounds (ring, drop, landing,
// crash) from oscillators and filtered noise, all generated at runtime.

export function createAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engineOsc: null,
    engineGain: null,
    windSource: null,
    windGain: null,
    windFilter: null,
    started: false,
  };

  // Must be called from a user gesture (key/click) at least once.
  audio.ensure = function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audio.ctx = new Ctx();
      // Engine: two detuned sawtooths through a low-pass filter.
      audio.engineOsc = audio.ctx.createOscillator();
      audio.engineOsc.type = 'sawtooth';
      audio.engineOsc.frequency.value = 55;
      const engineOsc2 = audio.ctx.createOscillator();
      engineOsc2.type = 'sawtooth';
      engineOsc2.frequency.value = 55 * 1.5;
      const engineFilter = audio.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      audio.engineGain = audio.ctx.createGain();
      audio.engineGain.gain.value = 0;
      audio.engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(audio.engineGain);
      audio.engineGain.connect(audio.ctx.destination);
      audio.engineOsc.start();
      engineOsc2.start();
      audio.engineOsc2 = engineOsc2;
      // Wind: looped white noise through a band-pass filter.
      const len = audio.ctx.sampleRate * 2;
      const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      audio.windSource = audio.ctx.createBufferSource();
      audio.windSource.buffer = buffer;
      audio.windSource.loop = true;
      audio.windFilter = audio.ctx.createBiquadFilter();
      audio.windFilter.type = 'bandpass';
      audio.windFilter.frequency.value = 700;
      audio.windFilter.Q.value = 0.6;
      audio.windGain = audio.ctx.createGain();
      audio.windGain.gain.value = 0;
      audio.windSource.connect(audio.windFilter);
      audio.windFilter.connect(audio.windGain);
      audio.windGain.connect(audio.ctx.destination);
      audio.windSource.start();
      audio.started = true;
    } catch {
      audio.ctx = null;
    }
  };

  // Called every frame: engine pitch follows throttle, wind follows speed.
  audio.update = function update(throttle, speed, flying) {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const engineLevel = flying ? 0.05 + throttle * 0.06 : 0;
    audio.engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    const freq = 48 + throttle * 55 + speed * 0.25;
    audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.1);
    audio.engineOsc2.frequency.setTargetAtTime(freq * 1.5, t, 0.1);
    const windLevel = flying ? Math.min(0.12, speed * 0.0011) : 0;
    audio.windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    audio.windFilter.frequency.setTargetAtTime(400 + speed * 9, t, 0.2);
  };

  function blip(freq, dur, type, level, when) {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime + (when || 0);
    const osc = audio.ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level || 0.18, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  audio.ring = function ring() {
    blip(880, 0.35, 'sine', 0.22, 0);
    blip(1318, 0.5, 'sine', 0.18, 0.08);
  };
  audio.miss = function miss() {
    blip(220, 0.3, 'square', 0.1, 0);
    blip(165, 0.4, 'square', 0.1, 0.1);
  };
  audio.drop = function drop() {
    blip(520, 0.15, 'sine', 0.15, 0);
  };
  audio.land = function land() {
    blip(180, 0.4, 'triangle', 0.25, 0);
    blip(90, 0.6, 'sine', 0.25, 0.05);
  };
  audio.crash = function crash() {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const noise = audio.ctx.createBufferSource();
    const len = audio.ctx.sampleRate * 0.6;
    const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    noise.buffer = buffer;
    const gain = audio.ctx.createGain();
    gain.gain.value = 0.4;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(audio.ctx.destination);
    noise.start(t);
    blip(70, 0.7, 'sine', 0.3, 0);
  };
  audio.win = function win() {
    blip(523, 0.3, 'sine', 0.2, 0);
    blip(659, 0.3, 'sine', 0.2, 0.12);
    blip(784, 0.5, 'sine', 0.2, 0.24);
    blip(1046, 0.7, 'sine', 0.2, 0.36);
  };
  audio.toggleMute = function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.ctx) {
      const t = audio.ctx.currentTime;
      if (audio.engineGain) audio.engineGain.gain.setTargetAtTime(audio.muted ? 0 : 0.05, t, 0.05);
      if (audio.windGain) audio.windGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return audio.muted;
  };

  return audio;
}
