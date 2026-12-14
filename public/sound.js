// Short, self-contained instruments. Synthesize each cue once, on its first use.
// A 24 kHz source is ample for the wood, glass and breath bands used here.
// The playback context (including iOS) keeps its native hardware sample rate.
const rate = 24000;
const tau = 2 * Math.PI;

// Relative loudness trims, including extra headroom for stacked cues.
const balance = {
  tap: 1.19, round: 0.81, deal: 1.24, treasure: 1.12, artifact: 0.81,
  snake: 1.42, jaguar: 0.74, rocks: 0.9, bats: 1.26, spiders: 1.22,
  reveal: 1.18, bank: 1.07, disaster: 0.67, safe: 0.91, win: 0.83, finish: 0.9
};

function synth(context, cue) {
  const signal = new Float32Array(2 * rate);
  let end = 0;
  let seed = 157;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2147483648 - 1;

  // Give even the shortest contacts a rounded start and a click-free tail.
  function layer(start, duration, volume, attack, decay, sample) {
    const offset = Math.round(start * rate);
    const size = Math.round(duration * rate);
    const edge = 1 / Math.max(1, attack * rate);
    const release = Math.max(1, Math.min(0.055 * rate, size * 0.28));
    const fade = Math.exp(-decay / size);
    end = Math.max(end, offset + size);
    for (let i = 0; i < size; i++) {
      const ramp = Math.min(1, i * edge, (size - i) / release);
      signal[offset + i] += sample(i / rate) * volume * ramp * (2 - ramp);
      volume *= fade;
    }
  }

  // Damped harmonic modes. A brief pitch glide models the initial strike.
  function mode(at, hz, len, amp, bend = 0, attack = 0.002, decay = 5) {
    if (hz > 6600) return;
    let phase = 0;
    const settle = Math.exp(-1 / (rate * Math.min(0.06, len / 4)));
    layer(at, len, amp, attack, decay, () => {
      phase += tau / rate * (hz + bend);
      bend *= settle;
      return Math.sin(phase);
    });
  }

  // White noise through a resonant band-pass. Low Q for paper, high Q for air.
  function noise(at, hz, len, amp, q = 1, attack = 0.003, decay = 3.7) {
    const w = tau * hz / rate;
    const a = Math.sin(w) / (2 * q);
    const k = a / (1 + a);
    const b = 2 * Math.cos(w) / (1 + a);
    const c = (1 - a) / (1 + a);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    layer(at, len, amp, attack, decay, () => {
      const x = random();
      const y = k * (x - x2) + b * y1 - c * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    });
  }

  function wood(at, f, v, len = 0.12) {
    mode(at, f, len, v, f * 0.06);
    mode(at, f * 2.67, len * 0.61, v * 0.4, 28);
    mode(at, f * 4.2, len * 0.41, v * 0.22);
    noise(at, 1650, 0.044, v, 0.75, 0.001);
  }
  function drum(at, f, v, len = 0.44) {
    mode(at, f, len, v, f * 0.72, 0.005);
    mode(at, f * 1.57, len * 0.77, v * 0.66, f * 0.44);
    mode(at, f * 2.09, len * 0.58, v * 0.29, 27);
    noise(at, 510, len * 0.34, v * 0.88);
  }
  function glass(at, f, v, len = 0.4) {
    mode(at, f, len, v);
    mode(at, f * 1.004, len * 0.79, v * 0.48);
    mode(at, f * 2.47, len * 0.64, v * 0.28);
    mode(at, f * 4.15, len * 0.39, v * 0.13);
    noise(at, 2500, 0.041, v * 0.61);
  }
  function flute(at, f, v, len) {
    noise(at, f * 2, len, v * 0.44, 2.7, 0.028, 2.4);
    noise(at, 1880, 0.12, v * 0.36, 1.4, 0.018);
    mode(at, f, len, v, -f * 0.028, 0.042, 1.94);
    mode(at, f * 2.001, len, v * 0.18, -f * 0.04, 0.023, 3);
    mode(at, f * 3.002, len, v * 0.06, -f * 0.03, 0.026, 4);
  }
  function slide(t, scale, v) {
    noise(t, 920, 0.15 * scale, v, 0.9, 0.043, 1.5);
    noise(t + 0.042 * scale, 2450, 0.106 * scale, v * 0.54, 1.1, 0.036, 1.6);
    noise(t + 0.121 * scale, 1250, 0.075, v * 0.84, 1.3);
    wood(t + 0.126 * scale, 215, v * 0.55, 0.08);
  }
  function gravel(t, v) {
    drum(t, 111, 0.19 * v, 0.29);
    for (let i = 0; i < 9; i++) {
      const pos = t + 0.005 + i * 0.047 + random() * 0.005;
      const vol = v * (1 - i / 12);
      wood(pos, 257 + random() * 116, vol * 0.12, 0.135);
      noise(pos, 550 + random() * 265, 0.15, vol * 0.33);
    }
  }

  switch (cue) {
    case 'tap':
      wood(0, 395, 0.108, 0.081);
      break;
    case 'join':
      wood(0, 440, 0.14, 0.19);
      wood(0.087, 659, 0.102, 0.25);
      glass(0.09, 880, 0.036);
      break;
    case 'select':
      noise(0, 1540, 0.075, 0.105);
      wood(0.031, 277, 0.16);
      wood(0.046, 529, 0.062, 0.082);
      break;
    case 'round':
      drum(0, 127, 0.14);
      flute(0.012, 392, 0.133, 0.24);
      flute(0.153, 440, 0.109, 0.22);
      flute(0.276, 587, 0.125, 0.39);
      wood(0.27, 294, 0.132, 0.33);
      break;
    case 'deal':
      slide(0, 1, 0.153);
      break;
    case 'treasure':
      wood(0, 512, 0.075, 0.11);
      glass(0.006, 988, 0.091, 0.34);
      glass(0.073, 1318, 0.062, 0.38);
      glass(0.13, 1175, 0.041, 0.22);
      break;
    case 'artifact':
      noise(0, 1592, 0.56, 0.077, 2.9, 0.162, 1.2);
      glass(0.05, 440, 0.14, 0.92);
      glass(0.088, 659, 0.069, 0.87);
      glass(0.205, 1175, 0.046, 0.72);
      flute(0.08, 294, 0.082, 0.68);
      break;
    case 'snake':
      noise(0, 1880, 0.24, 0.129, 2.3, 0.03, 2);
      noise(0.088, 3370, 0.36, 0.111, 2, 0.04, 1.85);
      for (let i = 0; i < 7; i++) noise(0.19 + i * 0.038, 1890, 0.026, 0.068, 1.5);
      break;
    case 'jaguar':
      // A pulsing, descending growl with chest and throat resonances.
      layer(0, 0.63, 0.169, 0.065, 1.66, t => {
        const pulse = Math.sin(tau * (26 * t - 11 * t * t));
        const throat = tau * (151 * t - 63 * t * t) + 0.42 * pulse;
        return (0.7 + 0.3 * pulse) * Math.tanh(1.8 * Math.sin(throat) + 0.61 * Math.sin(throat * 1.97));
      });
      noise(0, 430, 0.56, 0.38, 0.94, 0.045, 1.86);
      noise(0.05, 1110, 0.37, 0.147, 1.9, 0.057, 2.17);
      break;
    case 'rocks':
      gravel(0, 1);
      break;
    case 'bats':
      for (const t of [0, 0.13, 0.26]) {
        noise(t, 608, 0.12, 0.25, 1.3, 0.034, 1.63);
        noise(t + 0.036, 1350, 0.12, 0.117, 1.3, 0.012, 2);
      }
      mode(0.035, 1670, 0.11, 0.05, 840, 0.021, 2.4);
      mode(0.241, 1320, 0.12, 0.054, 640, 0.021, 2.4);
      break;
    case 'spiders':
      for (const [i, t] of [0, 0.027, 0.065, 0.121, 0.214, 0.247, 0.284, 0.33].entries()) {
        wood(t, 790 + (i % 3) * 178, 0.073, 0.05);
        noise(t, 1580, 0.039, 0.105, 0.82);
      }
      noise(0, 621, 0.43, 0.082, 1.51, 0.1, 1.4);
      break;
    case 'reveal':
      slide(0, 0.64, 0.137);
      wood(0.091, 392, 0.111);
      wood(0.122, 523, 0.091);
      break;
    case 'bank':
      noise(0, 710, 0.285, 0.21, 1.36, 0.057, 1.74);
      for (const [i, f] of [1318, 988, 1175, 784, 659].entries()) {
        glass(0.019 + i * 0.042, f, 0.046, 0.17);
      }
      drum(0.19, 146, 0.104, 0.23);
      break;
    case 'claim':
      glass(0, 587, 0.109, 0.61);
      glass(0.091, 880, 0.078, 0.66);
      glass(0.19, 1175, 0.062, 0.68);
      flute(0.155, 440, 0.115, 0.47);
      break;
    case 'disaster':
      drum(0, 94, 0.258, 0.56);
      drum(0.177, 67, 0.252, 0.69);
      gravel(0.125, 0.73);
      noise(0.135, 230, 0.74, 0.43, 0.85, 0.034, 3.6);
      break;
    case 'safe':
      wood(0, 294, 0.151, 0.27);
      flute(0.016, 494, 0.121, 0.32);
      flute(0.184, 392, 0.138, 0.52);
      glass(0.19, 784, 0.043, 0.47);
      break;
    case 'win':
      drum(0, 100, 0.165);
      drum(0.611, 133, 0.17);
      for (const [t, f, len] of [[0, 392, 0.24], [0.14, 494, 0.25], [0.3, 587, 0.32],
        [0.52, 494, 0.17], [0.62, 784, 0.75]]) {
        flute(t, f, 0.142, len);
        wood(t, f / 2, 0.086, len);
      }
      glass(0.622, 988, 0.057, 0.94);
      glass(0.696, 1175, 0.047, 0.92);
      break;
    case 'finish':
      wood(0, 294, 0.154, 0.35);
      flute(0, 523, 0.123, 0.28);
      flute(0.163, 494, 0.115, 0.26);
      wood(0.36, 220, 0.118, 0.43);
      flute(0.36, 392, 0.128, 0.56);
      glass(0.367, 587, 0.052, 0.62);
      break;
    default:
      return null;
  }

  // Small stereo reflections, with no live reverb or looping nodes.
  const room = cue === 'tap' || cue === 'select' || cue === 'deal' ? 0.045 : 0.112;
  const trim = balance[cue] ?? 1;
  const buffer = context.createBuffer(2, end + Math.ceil(0.08 * rate), rate);
  for (let side = 0; side < 2; side++) {
    const samples = buffer.getChannelData(side);
    const delays = side ? [647, 1069, 1619] : [421, 887, 1789];
    for (let i = 0; i < end; i++) {
      const s = signal[i] * trim;
      samples[i] += s;
      samples[i + delays[0]] += s * room;
      samples[i + delays[1]] -= s * room * 0.69;
      samples[i + delays[2]] += s * room * 0.42;
    }
  }
  return buffer;
}

/** One mixer per page. Only unlock(), called from a gesture, opens audio. */
export function createSound(enabled = true) {
  const cache = new Map();
  const active = new Map();
  let context, resuming = false;

  function stop() {
    for (const [source, gain] of active) {
      try {
        const now = context.currentTime;
        if (context.state !== 'running') { source.stop(now); continue; }
        gain.gain.setValueAtTime(1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.012);
        source.stop(now + 0.012);
      } catch { /* The source or its context may have closed already. */ }
    }
    active.clear();
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    if (!enabled) stop();
  }

  function unlock() {
    try {
      if (!enabled || document.hidden) return;
      if (!context || context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
        resuming = false;
        cache.clear();
        // A silent frame also primes older iOS audio sessions.
        const prime = context.createBufferSource();
        prime.buffer = context.createBuffer(1, 1, context.sampleRate);
        prime.connect(context.destination);
        prime.start();
      }
      if (context.state !== 'running' && !resuming) {
        const ready = context.resume();
        resuming = true;
        const settled = () => { resuming = false; };
        Promise.resolve(ready).then(settled, settled);
      }
    } catch { /* Sound is optional, including in restricted web views. */ }
  }

  function play(cue, delaySeconds = 0) {
    try {
      if (!enabled || !context || document.hidden || active.size >= 24) return;
      if (context.state !== 'running' && !resuming) return;
      const when = context.currentTime + Math.max(0, Number(delaySeconds) || 0);
      const buffer = cache.get(cue) || synth(context, cue);
      if (!buffer || !Number.isFinite(when)) return;
      cache.set(cue, buffer);
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(context.destination);
      source.onended = () => {
        active.delete(source);
        try { source.disconnect(); gain.disconnect(); } catch { /* already released */ }
      };
      source.start(when);
      active.set(source, gain);
    } catch { /* Audio output unavailable. */ }
  }

  try {
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
    window.addEventListener('pagehide', stop);
  } catch { /* Non-browser environments have no visibility events. */ }
  return { unlock, setEnabled, play, stop };
}
