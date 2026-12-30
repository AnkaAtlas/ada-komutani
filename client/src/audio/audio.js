// Dosyasız ses motoru: tek seferlik sesler açılışta tampona sentezlenir, motorlar canlı üretilir.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- Tampon tarifleri: (sr) => Float32Array ----
function render(sr, dur, f) { const n = (sr * dur) | 0, o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i / sr, i); let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < n; i++) o[i] *= 0.95 / m; const e = Math.min(n, (sr * 0.01) | 0); for (let i = 0; i < e; i++) o[n - 1 - i] *= i / e; return o; }
const noise = () => Math.random() * 2 - 1;
/** Tek kutuplu alçak geçiren; kesim fonksiyonla değişebilir */
const lp = (sr) => { let y = 0; return (x, fc) => (y += (1 - Math.exp(-TAU * fc / sr)) * (x - y)); };
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));

const gun = (sr, { dur, crack, body, tail, low, bright }) => { const l1 = lp(sr), l2 = lp(sr), l3 = lp(sr); return render(sr, dur, (t) => { const n = noise(); return (n - l1(n, 1500)) * env(t, 0.0004, crack) * 1.1 + l2(n, bright * Math.exp(-t / body) + 300) * env(t, 0.001, body) * 2 + Math.sin(TAU * low * t * Math.exp(-t * 6)) * env(t, 0.001, body * 1.3) * 1.1 + l3(noise(), 700) * env(t, 0.01, tail) * 0.9; }); };
const boom = (sr, dur, low, tail, bright) => { const a = lp(sr), b = lp(sr), c = lp(sr); return render(sr, dur, (t) => { const n = noise(), r = 0.75 + 0.25 * Math.sin(t * 19 + Math.sin(t * 7) * 3); return a(n, bright * Math.exp(-t * 5) + 120) * env(t, 0.003, tail * 0.35) * 2.4 + b(noise(), 240) * env(t, 0.03, tail) * r * 3 + Math.sin(TAU * (low * t + low * 0.6 * (1 - Math.exp(-t * 7)) / 7)) * env(t, 0.004, tail * 0.45) * 1.5 + (n - c(n, 2500)) * env(t, 0.001, 0.03) * 0.5; }); };
const tone = (sr, dur, f, a, d, h = 0.25) => render(sr, dur, (t) => { const p = TAU * (typeof f === 'function' ? f(t) : f) * t; return (Math.sin(p) + h * Math.sin(2 * p) + h * 0.5 * Math.sin(3 * p)) * env(t, a, d); });
const metal = (sr, dur, fs, d) => render(sr, dur, (t) => { let v = noise() * Math.exp(-t / 0.004) * 0.8; for (let i = 0; i < fs.length; i++) v += Math.sin(TAU * fs[i] * t + i) * Math.exp(-t / (d / (1 + i * 0.5))) / (1 + i * 0.4); return v; });

const RECIPES = {
  shot_rifle: (s) => gun(s, { dur: 0.7, crack: 0.012, body: 0.05, tail: 0.17, low: 150, bright: 5200 }),
  shot_sniper: (s) => gun(s, { dur: 1.5, crack: 0.02, body: 0.09, tail: 0.42, low: 95, bright: 6500 }),
  shot_mg: (s) => gun(s, { dur: 0.6, crack: 0.012, body: 0.06, tail: 0.15, low: 110, bright: 3800 }),
  shot_autocannon: (s) => gun(s, { dur: 0.8, crack: 0.015, body: 0.09, tail: 0.2, low: 80, bright: 3000 }),
  shot_cannon: (s) => boom(s, 2.4, 52, 0.6, 7000),
  shot_rocket: (s) => { const l = lp(s); return render(s, 1.3, (t) => l(noise(), 500 + 3800 * Math.exp(-t * 3)) * (env(t, 0.01, 0.35) * 1.4 + Math.exp(-t * 40))); },
  shot_missile: (s) => { const l = lp(s), k = lp(s); return render(s, 2.2, (t) => { const n = noise(); return (l(n, 900 + 2600 * Math.exp(-t * 1.5)) + k(n, 180) * 1.5) * env(t, 0.05, 0.7); }); },
  torpedo: (s) => { const l = lp(s); return render(s, 1.2, (t) => l(noise(), 900 * Math.exp(-t * 2) + 150) * env(t, 0.02, 0.35) + Math.sin(TAU * 60 * t) * env(t, 0.01, 0.12)); },
  bomb_drop: (s) => metal(s, 0.35, [190, 410, 733], 0.07),
  boom_small: (s) => boom(s, 1.5, 68, 0.4, 5000), boom_big: (s) => boom(s, 4, 36, 1.25, 4200),
  boom_water: (s) => { const l = lp(s), k = lp(s); return render(s, 2.8, (t) => l(noise(), 500 + 2200 * t * Math.exp(-t * 1.6)) * env(t, 0.05, 0.8) + Math.sin(TAU * 42 * t) * env(t, 0.005, 0.25) * 1.6 + k(noise(), 200) * env(t, 0.01, 0.5) * 2); },
  hit_metal: (s) => metal(s, 0.4, [1870, 2950, 4310, 5210], 0.09), hit_flesh: (s) => { const l = lp(s); return render(s, 0.2, (t) => l(noise(), 900) * env(t, 0.002, 0.035)); },
  hitmark: (s) => tone(s, 0.09, 1900, 0.001, 0.018), kill: (s) => render(s, 0.35, (t) => Math.sin(TAU * (t < 0.08 ? 880 : 1320) * t) * env(t < 0.08 ? t : t - 0.08, 0.002, 0.07)),
  reload: (s) => { const a = [0, 0.32, 0.62], l = lp(s); return render(s, 0.85, (t) => { let v = 0; for (const q of a) if (t >= q) v += (noise() - l(noise(), 900)) * Math.exp(-(t - q) / 0.018) + Math.sin(TAU * (900 + q * 900) * (t - q)) * Math.exp(-(t - q) / 0.02) * 0.6; return v; }); },
  empty: (s) => metal(s, 0.09, [2300, 3400], 0.012),
  lock_tone: (s) => tone(s, 0.09, 950, 0.004, 0.06, 0.4), locked_tone: (s) => render(s, 0.24, (t) => Math.sign(Math.sin(TAU * 1450 * t)) * 0.5 * (t < 0.22 ? 1 : 0)),
  warning: (s) => render(s, 0.42, (t) => { const f = (t * 9.5) % 1 < 0.5 ? 1250 : 880; return (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 3 * t)) * (t < 0.4 ? 1 : 0); }),
  splash: (s) => { const l = lp(s); return render(s, 0.7, (t) => l(noise(), 2600 * Math.exp(-t * 3) + 400) * env(t, 0.01, 0.16)); },
  flare: (s) => { const l = lp(s); return render(s, 0.6, (t) => (noise() - l(noise(), 1800)) * env(t, 0.004, 0.13)); },
  step: (s) => { const l = lp(s); return render(s, 0.16, (t) => l(noise(), 1400 * Math.exp(-t * 20) + 250) * env(t, 0.004, 0.03)); },
  build: (s) => { const l = lp(s); return render(s, 1.1, (t) => { let v = 0; for (const q of [0, 0.24, 0.5, 0.7]) if (t >= q) v += Math.sin(TAU * (320 + q * 200) * (t - q)) * Math.exp(-(t - q) / 0.05) + l(noise(), 1800) * Math.exp(-(t - q) / 0.02); return v; }); },
  fill: (s) => { const l = lp(s); return render(s, 1.5, (t) => l(noise(), 1500 + 700 * Math.sin(t * 9)) * Math.sin(Math.PI * Math.min(1, t / 1.5)) ** 0.7); },
  money: (s) => render(s, 0.45, (t) => { let v = 0; for (const [q, f] of [[0, 1568], [0.07, 2093], [0.14, 2637]]) if (t >= q) v += Math.sin(TAU * f * (t - q)) * Math.exp(-(t - q) / 0.08); return v; }),
  ui_click: (s) => tone(s, 0.05, 1200, 0.001, 0.008), ui_open: (s) => tone(s, 0.18, (t) => 420 + 900 * t, 0.01, 0.06), ui_close: (s) => tone(s, 0.16, (t) => 700 - 900 * t, 0.01, 0.05),
  ui_error: (s) => tone(s, 0.25, 185, 0.005, 0.09, 0.7), ui_ok: (s) => render(s, 0.28, (t) => Math.sin(TAU * (t < 0.09 ? 660 : 990) * t) * env(t < 0.09 ? t : t - 0.09, 0.003, 0.07)),
  ui_cash: (s) => RECIPES.money(s),
};
// uzaklık ayarı: tam duyulduğu yarıçap ve erim (m)
const REACH = { shot_cannon: [60, 3500], boom_big: [90, 4500], boom_small: [35, 2200], boom_water: [50, 2500], shot_sniper: [25, 1500], shot_missile: [35, 1800], shot_rocket: [25, 1200], shot_autocannon: [30, 1900], shot_mg: [22, 1400], shot_rifle: [18, 1100], step: [2.5, 35], reload: [3, 40], hit_flesh: [4, 80], hit_metal: [8, 250] };
const DEF_REACH = [12, 500];
const MIN_GAP = { shot_mg: 0.03, shot_autocannon: 0.04, shot_rifle: 0.025, hit_metal: 0.04, hit_flesh: 0.04, splash: 0.04, boom_small: 0.05, step: 0.05 };
const MAX_VOICES = 40;

// Motor türleri: temel frekans (boşta, tam), harmonik karışımı, gürültü bandı
const ENGINES = {
  jeep: { f: [28, 95], h: [1, 0.6, 0.35, 0.2], noise: [300, 1200, 0.15], g: 0.5, r: [7, 260] },
  apc: { f: [22, 62], h: [1, 0.8, 0.4, 0.3], noise: [220, 900, 0.25], g: 0.6, r: [9, 380] },
  tank: { f: [19, 48], h: [1, 0.9, 0.55, 0.4], noise: [260, 1500, 0.4], g: 0.75, r: [12, 550] },
  boat: { f: [30, 88], h: [1, 0.7, 0.4, 0.2], noise: [350, 1500, 0.3], g: 0.6, r: [12, 600] },
  ship: { f: [16, 30], h: [1, 0.5, 0.3, 0.1], noise: [120, 420, 0.7], g: 0.8, r: [45, 1300] },
  jet: { f: [340, 860], h: [0.10, 0.05, 0.03, 0], noise: [420, 3400, 1.6], g: 0.9, r: [30, 3200] },
  prop: { f: [52, 92], h: [1, 0.7, 0.5, 0.3], noise: [260, 900, 0.5], g: 0.8, r: [30, 2200] },
  heli: { f: [19, 23], h: [1, 0.8, 0.5, 0.35], noise: [260, 900, 0.9], g: 0.95, r: [28, 1900], chop: true },
};
const AMBIENT = { wind: [300, 0.6], rain: [2600, 0.45], ocean: [420, 0.8] };

export function createAudio(settings) {
  let ctx = null, master, buses = {}, noiseBuf, buffers = {}, voices = 0;
  const L = { x: 0, y: 0, z: 0, yaw: 0 }, last = {};
  const vols = () => { if (!ctx) return; const v = settings.v, t = ctx.currentTime; master.gain.setTargetAtTime(v.volMaster, t, 0.03); for (const [b, k] of [['fx', 'volFx'], ['engine', 'volEngine'], ['ambient', 'volAmbient'], ['ui', 'volUi']]) buses[b].gain.setTargetAtTime(v[k], t, 0.03); };

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.18; comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = 0; master.connect(comp);
    for (const b of ['fx', 'engine', 'ambient', 'ui']) { buses[b] = ctx.createGain(); buses[b].connect(master); }
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = noise();
    vols();
    // Tarifleri kareleri dondurmadan sırayla üret
    const names = Object.keys(RECIPES); const step = () => { const t0 = performance.now(); while (names.length && performance.now() - t0 < 6) make(names.shift()); if (names.length) setTimeout(step, 4); }; step();
  }
  function make(name) { if (buffers[name] || !RECIPES[name]) return buffers[name]; const a = RECIPES[name](ctx.sampleRate), b = ctx.createBuffer(1, a.length, ctx.sampleRate); b.copyToChannel(a, 0); return (buffers[name] = b); }

  /** Konumdan kazanç, sağ-sol, alçak geçiren kesim ve gecikme */
  function spatial(pos, [near, far]) {
    const dx = pos[0] - L.x, dy = pos[1] - L.y, dz = pos[2] - L.z, d = Math.hypot(dx, dy, dz); if (d > far) return null;
    const g = (near / Math.max(near, d)) ** 0.9 * (1 - (d / far) ** 2);
    const right = dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw);
    return { g, pan: d < 0.5 ? 0 : clamp(right / d, -1, 1) * 0.8, fc: clamp(20000 * Math.exp(-d / (far * 0.28)), 260, 20000), delay: Math.min(d / 340, 3), d };
  }
  function start(name, bus, vol, rate, sp) {
    const buf = make(name); if (!buf || voices >= MAX_VOICES) return;
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; const g = ctx.createGain(); let out = s;
    if (sp) { if (sp.fc < 15000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sp.fc; out.connect(f); out = f; } const p = ctx.createStereoPanner(); p.pan.value = sp.pan; out.connect(p); out = p; }
    g.gain.value = vol * (sp ? sp.g : 1); out.connect(g); g.connect(buses[bus]); voices++;
    s.onended = () => { voices--; g.disconnect(); }; s.start(ctx.currentTime + (sp ? sp.delay : 0));
  }

  const api = {
    unlock,
    play(name, { pos, vol = 1, rate = 1 } = {}) {
      if (!ctx || ctx.state !== 'running') return; const now = ctx.currentTime, gap = MIN_GAP[name];
      if (gap) { if (now - (last[name] || -1) < gap) return; last[name] = now; }
      const sp = pos ? spatial(pos, REACH[name] || DEF_REACH) : null; if (pos && (!sp || sp.g * vol < 0.004)) return;
      start(name, 'fx', vol, rate * (0.95 + Math.random() * 0.1), sp);
    },
    ui(name) { if (ctx && ctx.state === 'running') start('ui_' + name, 'ui', 0.7, 1, null); },
    setListener(pos, yaw) { L.x = pos[0]; L.y = pos[1]; L.z = pos[2]; L.yaw = yaw; },
    loop(kind) {
      if (!ctx) return { set() {}, stop() {} };
      const amb = AMBIENT[kind], E = ENGINES[kind] || ENGINES.jeep, bus = amb ? 'ambient' : 'engine';
      const g = ctx.createGain(); g.gain.value = 0; const pan = ctx.createStereoPanner(), air = ctx.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = 20000; air.connect(pan); pan.connect(g); g.connect(buses[bus]);
      const nodes = [], n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.loopStart = 0; const nf = ctx.createBiquadFilter(); nf.type = kind === 'jet' || amb ? 'bandpass' : 'lowpass'; nf.Q.value = 0.5; const ng = ctx.createGain(); n.connect(nf); nf.connect(ng); ng.connect(air); n.start(0, Math.random() * 2.5); nodes.push(n);
      let osc = null, chop = null;
      if (amb) { nf.frequency.value = amb[0]; ng.gain.value = amb[1]; } else {
        const re = new Float32Array(E.h.length + 1), im = new Float32Array(E.h.length + 1); E.h.forEach((v, i) => { im[i + 1] = v; });
        osc = ctx.createOscillator(); osc.setPeriodicWave(ctx.createPeriodicWave(re, im)); osc.frequency.value = E.f[0]; const og = ctx.createGain(); og.gain.value = 0.55; osc.connect(og); og.connect(air); osc.start(); nodes.push(osc);
        nf.frequency.value = E.noise[0]; ng.gain.value = E.noise[2] * 0.3;
        if (E.chop) { chop = ctx.createOscillator(); chop.type = 'sawtooth'; chop.frequency.value = 18; const cg = ctx.createGain(); cg.gain.value = E.noise[2] * 0.6; chop.connect(cg); cg.connect(ng.gain); chop.start(); nodes.push(chop); }
      }
      let dead = false, px = 0, prevD = null, prevT = 0;
      return {
        set({ pos, power = 0, vol = 1 }) {
          if (dead) return; const t = ctx.currentTime, p = clamp(power, 0, 1.2); let dop = 1, gain = vol * (amb ? 1 : E.g * (0.35 + 0.65 * p));
          if (pos) { const sp = spatial(pos, E.r || DEF_REACH); if (!sp) { g.gain.setTargetAtTime(0, t, 0.1); prevD = null; return; }
            if (prevD !== null && t > prevT) { px += (clamp((sp.d - prevD) / (t - prevT), -300, 300) - px) * 0.2; dop = clamp(340 / (340 + px), 0.6, 1.8); } prevD = sp.d; prevT = t;
            gain *= sp.g; pan.pan.setTargetAtTime(sp.pan, t, 0.05); air.frequency.setTargetAtTime(sp.fc, t, 0.05); }
          g.gain.setTargetAtTime(gain, t, 0.08);
          if (osc) { const f = (E.f[0] + (E.f[1] - E.f[0]) * p) * dop; osc.frequency.setTargetAtTime(f, t, 0.08); nf.frequency.setTargetAtTime((E.noise[0] + (E.noise[1] - E.noise[0]) * p) * dop, t, 0.1); ng.gain.setTargetAtTime(E.noise[2] * (0.25 + 0.75 * p), t, 0.1); if (chop) chop.frequency.setTargetAtTime(f * 0.95, t, 0.1); }
        },
        stop() { if (dead) return; dead = true; const t = ctx.currentTime; g.gain.setTargetAtTime(0, t, 0.08); for (const o of nodes) o.stop(t + 0.5); setTimeout(() => g.disconnect(), 700); },
      };
    },
  };
  settings.onChange(vols);
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, unlock, { capture: true });
  return api;
}
