/* audio.js — tous les sons sont fabriqués en direct (aucun fichier à charger) */
const Sfx = (function () {
  let ac = null, master = null, noiseBuf = null, on = false, musicOn = false, musicTimer = null;
  let loops = null, last = {}, nextNote = 0, step = 0;

  function init() {
    if (ac) return true;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return false; }
    master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
    const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    noiseBuf = b;
    // boucles continues : flammes, lame, arc
    loops = {};
    const mk = (type, f, q) => {
      const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1;
      const g = ac.createGain(); g.gain.value = 0;
      src.connect(fl); fl.connect(g); g.connect(master); src.start();
      return { g, fl };
    };
    loops.fire = mk('lowpass', 900, 0.7);
    loops.zap = mk('bandpass', 2600, 4);
    const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 300;
    const og = ac.createGain(); og.gain.value = 0; osc.connect(og); og.connect(master); osc.start();
    loops.blade = { g: og, osc };
    loops.crowd = mk('bandpass', 620, 0.6); loops.crowd2 = mk('bandpass', 1500, 0.9);
    return true;
  }
  function ok(name, gap) {
    if (!on || !ac) return false;
    const t = ac.currentTime;
    if (last[name] && t - last[name] < (gap || 0.04)) return false;
    last[name] = t; return true;
  }
  function noise(dur, f0, f1, vol, type, q) {
    const t = ac.currentTime, s = ac.createBufferSource(); s.buffer = noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = type || 'bandpass'; fl.Q.value = q || 1;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random(), dur + 0.05);
  }
  function tone(f0, f1, dur, vol, type) {
    const t = ac.currentTime, o = ac.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }

  // ---------- petite musique synthwave
  const bass = [55, 43.65, 65.41, 49];
  const arp = [1, 1.5, 2, 3, 2, 1.5, 2, 3];
  function sched() {
    if (!musicOn || !ac) return;
    const spb = 60 / 126 / 4;      // 16e de croche
    while (nextNote < ac.currentTime + 0.15) {
      const t = nextNote, bar = Math.floor(step / 16) % 4, s16 = step % 16;
      if (s16 % 4 === 0) { // grosse caisse
        const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.12); g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2);
      }
      if (s16 % 2 === 0 && s16 % 4 !== 0 || s16 % 4 === 2) { // charleston
        const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
        const g = ac.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random(), 0.06);
      }
      if (s16 % 2 === 0) { // basse
        const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
        o.type = 'sawtooth'; o.frequency.value = bass[bar] * (s16 % 8 === 6 ? 2 : 1); f.type = 'lowpass'; f.frequency.value = 420;
        g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + spb * 1.9);
        o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + spb * 2);
      }
      { // arpège
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'square'; o.frequency.value = bass[bar] * 4 * arp[s16 % 8] * (s16 >= 8 ? 1.25 : 1);
        g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.001, t + spb * 0.9);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + spb);
      }
      nextNote += spb; step++;
    }
  }

  return {
    init, get on() { return on; },
    enable(v) {
      if (v && !init()) return false;
      on = !!v;
      if (ac && ac.state === 'suspended') ac.resume();
      if (!on) { this.music(false); this.loops(0, 0, 0); this.crowd(0); }
      return on;
    },
    music(v) {
      if (!on || !ac) v = false;
      if (v === musicOn) return;
      musicOn = v;
      if (v) { nextNote = ac.currentTime + 0.05; step = 0; musicTimer = setInterval(sched, 25); }
      else if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    },
    loops(fire, spin, zap) {
      if (!ac || !loops) return;
      const t = ac.currentTime;
      loops.fire.g.gain.setTargetAtTime(on ? Math.min(0.35, fire * 0.17) : 0, t, 0.05);
      loops.zap.g.gain.setTargetAtTime(on ? Math.min(0.2, zap * 0.12) : 0, t, 0.03);
      loops.blade.g.gain.setTargetAtTime(on && spin > 0.05 ? Math.min(0.07, spin * 0.05) : 0, t, 0.05);
      loops.blade.osc.frequency.setTargetAtTime(150 + spin * 650, t, 0.1);
    },
    /* le public : un murmure qui enfle avec l'action */
    crowd(k) { if (!ac || !loops) return; const t = ac.currentTime, w = 0.8 + 0.2 * Math.sin(t * 2.1) * Math.sin(t * 0.7); loops.crowd.g.gain.setTargetAtTime(on && k ? (0.03 + k * k * 0.22) * w : 0, t, 0.25); loops.crowd2.g.gain.setTargetAtTime(on && k ? k * k * k * 0.11 * w : 0, t, 0.2); loops.crowd.fl.frequency.setTargetAtTime(480 + k * 420, t, 0.3); },
    cheer() { if (!ok('cheer', 1.2)) return; const t = ac.currentTime; for (const [f, v, q] of [[900, 0.34, 0.7], [1900, 0.16, 1.2]]) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = q; fl.frequency.setValueAtTime(f * 0.7, t); fl.frequency.linearRampToValueAtTime(f * 1.15, t + 0.5); const g = ac.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(v, t + 0.35); g.gain.exponentialRampToValueAtTime(0.001, t + 2.8); s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + 3); } },
    ooh() { if (!ok('ooh', 1.6)) return; const t = ac.currentTime; [196, 233, 262, 311].forEach((f, i) => { const o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.12, t); o.frequency.linearRampToValueAtTime(f * 0.86, t + 0.7); fl.type = 'bandpass'; fl.frequency.value = 520 + i * 60; fl.Q.value = 3; g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.055, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8); o.connect(fl); fl.connect(g); g.connect(master); o.start(t); o.stop(t + 0.85); }); },
    swoosh() { if (!ok('sw', 0.4)) return; noise(0.6, 250, 5200, 0.35, 'bandpass', 1.4); tone(90, 380, 0.5, 0.12, 'sawtooth'); },
    hit(p) { if (!ok('hit', 0.035)) return; p = Math.min(1, (p || 3) / 25); noise(0.12 + p * 0.1, 3500, 400, 0.25 + p * 0.3, 'bandpass', 1.2); tone(160, 50, 0.1 + p * 0.1, 0.3 + p * 0.3, 'triangle'); },
    clang() { if (!ok('clang', 0.06)) return; tone(900, 700, 0.15, 0.12, 'square'); noise(0.1, 6000, 3000, 0.15, 'highpass'); },
    boom() { if (!ac || !on) return; noise(1.4, 1800, 60, 0.9, 'lowpass', 0.8); tone(110, 28, 0.9, 0.9, 'sine'); tone(60, 25, 1.2, 0.5, 'sawtooth'); },
    whoosh() { if (!ok('wh', 0.1)) return; noise(0.25, 300, 2500, 0.25, 'bandpass', 2); },
    zap() { if (!ok('zap', 0.05)) return; tone(1800, 200, 0.08, 0.1, 'sawtooth'); },
    fall() { if (!ac || !on) return; tone(700, 60, 1.0, 0.3, 'sine'); noise(0.9, 2000, 100, 0.2, 'lowpass'); },
    land() { if (!ok('land', 0.1)) return; tone(120, 40, 0.2, 0.4, 'sine'); },
    shield() { if (!ok('sh', 0.1)) return; tone(1400, 2200, 0.2, 0.12, 'sine'); },
    beep(f, d) { if (!ac || !on) return; tone(f || 660, f || 660, d || 0.15, 0.25, 'square'); },
    horn() { if (!ac || !on) return; tone(220, 220, 0.7, 0.3, 'sawtooth'); tone(330, 330, 0.7, 0.2, 'sawtooth'); noise(0.5, 1500, 300, 0.2, 'bandpass'); },
    fanfare() {
      if (!ac || !on) return;
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.35, 0.22, 'square'), i * 140));
    },
  };
})();
