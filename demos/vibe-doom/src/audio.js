(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  let ctx = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function getNoiseBuffer(audioCtx) {
    if (noiseBuffer && noiseBuffer.sampleRate === audioCtx.sampleRate) {
      return noiseBuffer;
    }
    const length = Math.floor(audioCtx.sampleRate * 1.0);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return buffer;
  }

  function playTone(audioCtx, type, startFreq, endFreq, duration, gainVal, delay) {
    const t0 = audioCtx.currentTime + (delay || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(gainVal, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  function playNoise(audioCtx, filterType, startFreq, endFreq, duration, gainVal, delay) {
    const t0 = audioCtx.currentTime + (delay || 0);
    const src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer(audioCtx);
    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, startFreq), t0);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
    }
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(gainVal, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.01);
  }

  const SOUNDS = {
    pistol: function (c) {
      playNoise(c, 'bandpass', 1800, 420, 0.14, 0.35, 0);
      playTone(c, 'triangle', 190, 55, 0.11, 0.3, 0);
    },
    shotgun: function (c) {
      playNoise(c, 'lowpass', 2600, 220, 0.32, 0.5, 0);
      playTone(c, 'sawtooth', 140, 38, 0.22, 0.35, 0);
      playNoise(c, 'bandpass', 1200, 600, 0.08, 0.16, 0.2);
    },
    plasma: function (c) {
      playTone(c, 'sawtooth', 980, 220, 0.12, 0.22, 0);
      playTone(c, 'sine', 1500, 380, 0.1, 0.18, 0);
    },
    door: function (c) {
      playNoise(c, 'lowpass', 320, 140, 0.45, 0.24, 0);
      playTone(c, 'sawtooth', 75, 58, 0.42, 0.14, 0);
    },
    locked: function (c) {
      playTone(c, 'square', 130, 95, 0.08, 0.2, 0);
      playTone(c, 'square', 110, 80, 0.1, 0.2, 0.1);
    },
    pickup: function (c) {
      playTone(c, 'square', 520, 660, 0.07, 0.14, 0);
      playTone(c, 'square', 780, 980, 0.09, 0.14, 0.06);
    },
    key: function (c) {
      playTone(c, 'triangle', 587, 587, 0.08, 0.2, 0);
      playTone(c, 'triangle', 740, 740, 0.08, 0.2, 0.07);
      playTone(c, 'triangle', 1175, 1175, 0.16, 0.22, 0.14);
    },
    enemy_alert: function (c) {
      playTone(c, 'sawtooth', 260, 120, 0.22, 0.18, 0);
      playNoise(c, 'bandpass', 700, 350, 0.18, 0.12, 0.02);
    },
    enemy_hit: function (c) {
      playNoise(c, 'bandpass', 900, 280, 0.1, 0.22, 0);
      playTone(c, 'triangle', 180, 90, 0.09, 0.18, 0);
    },
    enemy_die: function (c) {
      playTone(c, 'sawtooth', 210, 52, 0.35, 0.22, 0);
      playNoise(c, 'lowpass', 950, 180, 0.32, 0.22, 0.03);
    },
    player_hit: function (c) {
      playTone(c, 'sawtooth', 160, 65, 0.18, 0.28, 0);
      playNoise(c, 'lowpass', 700, 200, 0.14, 0.22, 0);
    },
    level_clear: function (c) {
      playTone(c, 'triangle', 440, 440, 0.11, 0.2, 0);
      playTone(c, 'triangle', 554, 554, 0.11, 0.2, 0.1);
      playTone(c, 'triangle', 659, 659, 0.11, 0.2, 0.2);
      playTone(c, 'triangle', 880, 880, 0.28, 0.24, 0.3);
    },
    game_over: function (c) {
      playTone(c, 'sawtooth', 294, 277, 0.22, 0.18, 0);
      playTone(c, 'sawtooth', 247, 220, 0.24, 0.18, 0.22);
      playTone(c, 'sawtooth', 196, 130, 0.45, 0.2, 0.46);
    },
  };

  DOOM.AudioFX = {
    muted: false,

    unlock: function () {
      try {
        ensureContext();
      } catch (_) {}
    },

    toggleMute: function () {
      this.muted = !this.muted;
      return this.muted;
    },

    play: function (name) {
      if (this.muted) return;
      try {
        const c = ensureContext();
        if (!c) return;
        const fn = SOUNDS[name];
        if (fn) fn(c);
      } catch (_) {}
    },
  };
})();
