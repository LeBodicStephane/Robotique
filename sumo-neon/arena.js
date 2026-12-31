/* arena.js — rendu NÉON des combats : robots, étincelles, flammes, explosions, HUD */
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clampf = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function hex2rgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgba(h, a) { const c = hex2rgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
function shade(h, k) { const c = hex2rgb(h).map(v => Math.round(clampf(v * k, 0, 255))); return 'rgb(' + c.join(',') + ')'; }
function lighten(h, k) { const c = hex2rgb(h).map(v => Math.round(v + (255 - v) * k)); return 'rgb(' + c.join(',') + ')'; }
function angdiff(a, b) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

const _spr = {};
function sprite(col) {
  if (_spr[col]) return _spr[col];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.3, rgba(col, 0.6)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return _spr[col] = c;
}
function smokeSprite() {
  if (_spr.smoke) return _spr.smoke;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(70,60,85,0.8)'); gr.addColorStop(0.6, 'rgba(40,34,55,0.4)'); gr.addColorStop(1, 'rgba(30,25,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return _spr.smoke = c;
}

function glowText(g, txt, x, y, size, col, align, glow) {
  g.save();
  g.font = '900 ' + size + 'px Impact, "Arial Black", "Segoe UI Black", sans-serif';
  g.textAlign = align || 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = rgba(col, 0.18 * (glow === undefined ? 1 : glow)); g.lineWidth = size * 0.34; g.strokeText(txt, x, y);
  g.strokeStyle = rgba(col, 0.4 * (glow === undefined ? 1 : glow)); g.lineWidth = size * 0.16; g.strokeText(txt, x, y);
  g.strokeStyle = '#0a0414'; g.lineWidth = size * 0.07; g.strokeText(txt, x, y);
  g.fillStyle = lighten(col, 0.55); g.fillText(txt, x, y);
  g.restore();
}

/* =============================================================
   PARTICULES
   ============================================================= */
class FX {
  constructor() { this.p = []; this.shake = 0; this.flash = 0; this.flashCol = '#fff'; this.q = 1; this.zoom = 0; }
  add(o) { if (this.p.length < 1600) this.p.push(o); return o; }
  spark(x, y, n, cols, spd, ang, spr, life) {
    n = Math.max(1, Math.round(n * this.q));
    for (let i = 0; i < n; i++) {
      const a = ang === undefined ? rnd(0, TAU) : ang + rnd(-spr, spr), s = rnd(0.25, 1) * spd;
      this.add({ k: 's', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 0, m: rnd(0.25, 0.8) * (life || 1), c: cols[(Math.random() * cols.length) | 0] });
    }
  }
  puff(k, x, y, vx, vy, size, life, grow) { this.add({ k, x, y, vx, vy, l: 0, m: life, sz: size, gr: grow === undefined ? 0.9 : grow, rot: rnd(0, TAU) }); }
  ring(x, y, r0, r1, col, life, w) { this.add({ k: 'r', x, y, r0, r1, l: 0, m: life, c: col, w: w || 1.2 }); }
  bolt(x1, y1, x2, y2, col, life) {
    const n = 6, pts = [[x1, y1]], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    for (let i = 1; i < n; i++) { const t = i / n, o = rnd(-1, 1) * Math.min(3, L * 0.18); pts.push([x1 + dx * t + nx * o, y1 + dy * t + ny * o]); }
    pts.push([x2, y2]);
    this.add({ k: 'b', pts, l: 0, m: life || 0.09, c: col });
  }
  text(x, y, txt, col) { this.add({ k: 't', x, y, vx: rnd(-6, 6), vy: -22, l: 0, m: 0.9, c: col, txt }); }
  debris(x, y, col, n, spd) {
    for (let i = 0; i < n * this.q; i++) {
      const a = rnd(0, TAU), s = rnd(0.3, 1) * spd;
      this.add({ k: 'd', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 0, m: rnd(1.0, 2.0), c: col, rot: rnd(0, TAU), vr: rnd(-12, 12), sz: rnd(0.8, 2.2) });
    }
  }
  explosion(x, y, col, size) {
    const k = size / 8;
    this.flash = Math.max(this.flash, 0.9); this.flashCol = col; this.shake = Math.max(this.shake, 1.0);
    this.ring(x, y, 2, 46 * k, '#ffffff', 0.5, 2.2); this.ring(x, y, 1, 30 * k, col, 0.7, 1.6);
    this.spark(x, y, 90, ['#ffffff', '#ffe9a0', col, '#ff8a00'], 330, undefined, 0, 1.2);
    for (let i = 0; i < 22 * this.q; i++) { const a = rnd(0, TAU), s = rnd(0, 55); this.puff('f', x + Math.cos(a) * 3, y + Math.sin(a) * 3, Math.cos(a) * s, Math.sin(a) * s, rnd(12, 26) * k, rnd(0.5, 1.0), 0.6); }
    for (let i = 0; i < 14 * this.q; i++) { const a = rnd(0, TAU), s = rnd(5, 40); this.puff('m', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(9, 18) * k, rnd(1.4, 2.4), 1.2); }
    this.debris(x, y, col, 12, 210);
  }
  update(dt) {
    const a = this.p;
    for (let i = a.length - 1; i >= 0; i--) {
      const o = a[i]; o.l += dt;
      if (o.l >= o.m) { a[i] = a[a.length - 1]; a.pop(); continue; }
      if (o.vx !== undefined) {
        o.x += o.vx * dt; o.y += o.vy * dt;
        const d = o.k === 's' ? 2.5 : o.k === 'd' ? 2.2 : o.k === 'f' ? 1.2 : 0.8; const f = Math.max(0, 1 - d * dt); o.vx *= f; o.vy *= f;
        if (o.vr) o.rot += o.vr * dt;
      }
    }
    this.shake *= Math.pow(0.02, dt); this.flash *= Math.pow(0.0005, dt);
  }
  draw(g) {
    const a = this.p;
    g.save(); g.globalCompositeOperation = 'source-over';
    const sm = smokeSprite();
    for (const o of a) if (o.k === 'm') { const u = o.l / o.m, s = o.sz * (1 + u * o.gr) * 2; g.globalAlpha = (1 - u) * 0.55; g.drawImage(sm, o.x - s / 2, o.y - s / 2, s, s); }
    for (const o of a) if (o.k === 'd') {
      const u = o.l / o.m; g.save(); g.translate(o.x, o.y); g.rotate(o.rot); g.globalAlpha = 1 - u * u;
      g.fillStyle = '#16102a'; g.strokeStyle = o.c; g.lineWidth = 0.35; g.beginPath(); g.moveTo(-o.sz, -o.sz * 0.5); g.lineTo(o.sz, -o.sz * 0.7); g.lineTo(o.sz * 0.6, o.sz * 0.8); g.lineTo(-o.sz * 0.7, o.sz * 0.4); g.closePath(); g.fill(); g.stroke(); g.restore();
    }
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const o of a) {
      const u = o.l / o.m;
      if (o.k === 's') {
        g.globalAlpha = 1 - u; g.strokeStyle = o.c; g.lineWidth = 0.9 * (1 - u * 0.6);
        g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x - o.vx * 0.045, o.y - o.vy * 0.045); g.stroke();
      } else if (o.k === 'f') {
        const col = u < 0.2 ? '#fff3a8' : u < 0.55 ? '#ff9a1a' : '#ff2a00', s = o.sz * (0.7 + u * o.gr) * 2;
        g.globalAlpha = (1 - u) * 0.85; g.drawImage(sprite(col), o.x - s / 2, o.y - s / 2, s, s);
      } else if (o.k === 'g') {
        const s = o.sz * (1 + u * o.gr) * 2; g.globalAlpha = (1 - u) * 0.9; g.drawImage(sprite(o.c), o.x - s / 2, o.y - s / 2, s, s);
      } else if (o.k === 'r') {
        g.globalAlpha = (1 - u); g.strokeStyle = o.c; g.lineWidth = o.w * (1 - u * 0.5);
        g.beginPath(); g.arc(o.x, o.y, lerp(o.r0, o.r1, 1 - Math.pow(1 - u, 2)), 0, TAU); g.stroke();
      } else if (o.k === 'b') {
        g.globalAlpha = 1 - u; g.strokeStyle = rgba(o.c, 0.5); g.lineWidth = 2.6;
        g.beginPath(); o.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
        g.strokeStyle = '#ffffff'; g.lineWidth = 0.8; g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
    for (const o of a) if (o.k === 't') {
      const u = o.l / o.m; g.globalAlpha = 1 - u * u; g.font = '900 6px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.lineWidth = 1.4; g.strokeStyle = '#120820';
      g.strokeText(o.txt, o.x, o.y); g.fillStyle = o.c; g.fillText(o.txt, o.x, o.y);
    }
    g.restore();
  }
}

/* =============================================================
   DESSIN D'UN ROBOT (selon son équipement)
   ============================================================= */
const RobotArt = (function () {
  const BODY = {
    leger: [[10, 0], [2, -6], [-7, -6.5], [-8.2, -3], [-8.2, 3], [-7, 6.5], [2, 6]],
    equi: [[8, -4], [5.5, -7], [-6, -7], [-8, -5], [-8, 5], [-6, 7], [5.5, 7], [8, 4]],
    lourd: [[8.5, -5], [5, -8.5], [-5, -8.5], [-8.5, -5], [-8.5, 5], [-5, 8.5], [5, 8.5], [8.5, 5]],
  };
  function path(g, pts, s) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0] * (s || 1), p[1] * (s || 1)) : g.moveTo(p[0] * (s || 1), p[1] * (s || 1))); g.closePath(); }
  function neon(g, col, w, fn) {
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    fn(); g.strokeStyle = rgba(col, 0.28); g.lineWidth = w * 3.2; g.stroke();
    fn(); g.strokeStyle = lighten(col, 0.65); g.lineWidth = w; g.stroke();
    g.restore();
  }
  function rect(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r || 0); else g.rect(x, y, w, h); }

  /* info : {eq, color, r} ; st : état ; T : temps (s) ; o : options */
  function draw(g, info, st, T, o) {
    o = o || {};
    const eq = info.eq, col = info.color, u = info.r / 8, dead = o.dead;
    const C = dead ? '#554a60' : col;
    g.save();
    g.translate(st.x, st.y);
    const fall = st.fall || 0, air = st.air || 0;
    if (fall > 0) { const sc = 1 - fall * 0.85; g.scale(sc, sc); g.globalAlpha = 1 - fall * 0.7; g.rotate(fall * 5); }
    else if (air > 0) { const sc = 1 + Math.sin(air * Math.PI) * 0.55; g.scale(sc, sc); g.rotate(air * 6); }
    // ombre
    if (!fall) { g.save(); g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(1.5 * u, 2 * u + air * 6, info.r * 1.05, info.r * 0.95, 0, 0, TAU); g.fill(); g.restore(); }
    g.rotate(st.a + (o.rot || 0));
    g.scale(u, u);
    const ml = (st.ml || 0) / 100, mr = (st.mr || 0) / 100;
    const ph = o.tread || [0, 0];
    // --- propulsion
    const pr = eq.pr;
    g.save();
    if (pr === 'chenilles') {
      for (const sd of [-1, 1]) {
        const y = sd * 7.4; g.fillStyle = '#0c0818'; rect(g, -8.2, y - 1.7, 16.4, 3.4, 1.4); g.fill();
        g.strokeStyle = rgba(C, 0.9); g.lineWidth = 0.35; rect(g, -8.2, y - 1.7, 16.4, 3.4, 1.4); g.stroke();
        g.strokeStyle = rgba(C, 0.7); g.lineWidth = 0.5;
        const off = ((sd < 0 ? ph[0] : ph[1]) % 2 + 2) % 2;
        for (let x = -8 + off; x < 8.2; x += 2) { g.beginPath(); g.moveTo(x, y - 1.6); g.lineTo(x, y + 1.6); g.stroke(); }
      }
    } else {
      const small = pr === 'turbo';
      for (const sd of [-1, 1]) for (const fx of [-5, 5]) {
        const y = sd * (small ? 7.1 : 7.4), w = small ? 4 : 5.2, h = small ? 2 : 2.6;
        g.fillStyle = '#0c0818'; rect(g, fx - w / 2, y - h / 2, w, h, 1); g.fill();
        g.strokeStyle = rgba(C, 0.9); g.lineWidth = 0.35; rect(g, fx - w / 2, y - h / 2, w, h, 1); g.stroke();
        g.strokeStyle = rgba(C, 0.6); g.lineWidth = 0.4;
        const off = ((sd < 0 ? ph[0] : ph[1]) % 1.6 + 1.6) % 1.6;
        for (let x = fx - w / 2 + off; x < fx + w / 2; x += 1.6) { g.beginPath(); g.moveTo(x, y - h / 2); g.lineTo(x, y + h / 2); g.stroke(); }
      }
      if (small && (ml + mr) > 0.3 && !dead) {      // tuyère turbo
        g.globalCompositeOperation = 'lighter';
        const L = 5 + Math.random() * 4 + (ml + mr) * 2;
        const gr = g.createLinearGradient(-8, 0, -8 - L, 0); gr.addColorStop(0, 'rgba(120,220,255,0.95)'); gr.addColorStop(0.4, 'rgba(60,120,255,0.6)'); gr.addColorStop(1, 'rgba(60,40,255,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(-8, -2.2); g.lineTo(-8 - L, 0); g.lineTo(-8, 2.2); g.fill();
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.restore();
    // --- arme (derrière le corps pour les bras)
    drawWeapon(g, eq.wp, C, st, T, o, dead, 'under');
    // --- corps
    const pts = BODY[eq.ch];
    g.save();
    const gr = g.createLinearGradient(-8, -8, 8, 8); gr.addColorStop(0, dead ? '#2a2432' : shade(col, 0.32)); gr.addColorStop(1, '#0b0716');
    path(g, pts); g.fillStyle = gr; g.fill();
    neon(g, C, 0.55, () => path(g, pts));
    // détails : lignes internes
    g.strokeStyle = rgba(C, 0.35); g.lineWidth = 0.3;
    g.beginPath(); g.moveTo(-5, -4); g.lineTo(3, -4); g.moveTo(-5, 4); g.lineTo(3, 4); g.stroke();
    // armure
    const ar = eq.ar;
    if (ar === 'plaques' || ar === 'blindage') {
      const t = ar === 'blindage' ? 1.7 : 0.9;
      g.strokeStyle = dead ? '#6a5e78' : lighten(col, 0.35); g.lineWidth = t; g.lineCap = 'round';
      g.beginPath(); g.moveTo(7.3, -3.2); g.lineTo(5, -6); g.moveTo(7.3, 3.2); g.lineTo(5, 6);
      if (ar === 'blindage') { g.moveTo(-6, -6.6); g.lineTo(3, -6.6); g.moveTo(-6, 6.6); g.lineTo(3, 6.6); g.moveTo(-8, -3); g.lineTo(-8, 3); }
      g.stroke();
      if (ar === 'blindage') { g.fillStyle = lighten(col, 0.6); for (const p of [[5, -6], [5, 6], [-6, -6.6], [-6, 6.6]]) { g.beginPath(); g.arc(p[0], p[1], 0.6, 0, TAU); g.fill(); } }
    }
    // noyau lumineux
    if (!dead) {
      const pulse = 0.75 + 0.25 * Math.sin(T * 6 + info.r), cr = 2.3;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = pulse; g.drawImage(sprite(col), -cr * 2.2, -cr * 2.2, cr * 4.4, cr * 4.4);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = lighten(col, 0.8); g.beginPath(); g.arc(0, 0, 1.0, 0, TAU); g.fill();
    }
    g.restore();
    // capteur
    const se = eq.se;
    g.save(); g.lineWidth = 0.4;
    if (se === 'ultra') { g.fillStyle = '#0a0a18'; g.strokeStyle = dead ? '#555' : '#00f0ff'; for (const sd of [-1, 1]) { g.beginPath(); g.arc(6.2, sd * 3.6, 1.3, 0, TAU); g.fill(); g.stroke(); } }
    else if (se === 'radar') { g.strokeStyle = dead ? '#555' : '#ffe600'; g.lineWidth = 0.6; g.beginPath(); g.arc(-3.2, 0, 3.0, -1.2 + Math.sin(T * 3) * 0.2, 1.2 + Math.sin(T * 3) * 0.2); g.stroke(); g.beginPath(); g.moveTo(-3.2, 0); g.lineTo(-4.6, 0); g.stroke(); }
    else { g.fillStyle = '#0a0a18'; g.strokeStyle = dead ? '#555' : '#ff3355'; g.beginPath(); g.arc(-3.4, 0, 1.6, 0, TAU); g.fill(); g.stroke(); g.fillStyle = dead ? '#555' : '#ff3355'; g.beginPath(); g.arc(-3.4 + Math.cos(T * 8) * 1.1, Math.sin(T * 8) * 1.1, 0.5, 0, TAU); g.fill(); }
    g.restore();
    // --- arme (devant)
    drawWeapon(g, eq.wp, C, st, T, o, dead, 'over');
    g.restore();
    // bouclier d'énergie (hors rotation)
    if (eq.ar === 'bouclier' && !dead && (st.sh || 0) > 0) {
      g.save(); g.translate(st.x, st.y); g.globalCompositeOperation = 'lighter';
      const k = (st.sh || 0) / 100, R = info.r * 1.5 + Math.sin(T * 5) * 0.3;
      g.strokeStyle = 'rgba(80,160,255,' + (0.35 + 0.4 * k) + ')'; g.lineWidth = 0.9; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(60,120,255,' + (0.05 + 0.1 * k) + ')'; g.fill();
      g.strokeStyle = 'rgba(160,220,255,0.5)'; g.lineWidth = 0.4; g.beginPath(); for (let i = 0; i < 6; i++) { const a = T * 0.8 + i * TAU / 6; g.moveTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a + TAU / 6) * R, Math.sin(a + TAU / 6) * R); } g.stroke();
      g.restore();
    }
  }

  function drawWeapon(g, wp, C, st, T, o, dead, layer) {
    const wa = st.wa || 0, spin = st.spin || 0, fl = st.fl || 0;
    const bright = dead ? '#6d6279' : lighten(C, 0.5);
    g.save();
    if (wp === 'pelle' && layer === 'over') {
      const P = [[6.5, -7], [14, 0], [6.5, 7]];
      g.fillStyle = '#0d0a1c'; path(g, P); g.fill(); neon(g, C, 0.5, () => path(g, P));
      g.strokeStyle = rgba(C, 0.5); g.lineWidth = 0.3; g.beginPath(); g.moveTo(8, -4); g.lineTo(11.5, 0); g.lineTo(8, 4); g.stroke();
    } else if (wp === 'pique' && layer === 'over') {
      g.fillStyle = '#0d0a1c'; rect(g, 6, -2.6, 3, 5.2, 0.8); g.fill(); g.strokeStyle = rgba(C, 0.9); g.lineWidth = 0.4; rect(g, 6, -2.6, 3, 5.2, 0.8); g.stroke();
      const P = [[9, -2], [19, 0], [9, 2]];
      g.fillStyle = dead ? '#443c50' : '#e8f4ff'; path(g, P); g.fill(); neon(g, '#ff4466', 0.35, () => path(g, P));
    } else if (wp === 'marteau' && layer === 'under') {
      const th = wa < 0 ? -1.9 + wa * 0.5 : -1.9 + 2.3 * wa;
      g.save(); g.translate(2, -5.5); g.rotate(th);
      g.strokeStyle = '#2a2142'; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(11, 0); g.stroke();
      g.strokeStyle = rgba(C, 0.95); g.lineWidth = 0.5; g.beginPath(); g.moveTo(0, -1); g.lineTo(11, -1); g.moveTo(0, 1); g.lineTo(11, 1); g.stroke();
      g.fillStyle = '#12091f'; rect(g, 9.5, -3.6, 5.5, 7.2, 1); g.fill(); neon(g, C, 0.5, () => rect(g, 9.5, -3.6, 5.5, 7.2, 1));
      if (wa > 0.6 && !dead) { g.globalCompositeOperation = 'lighter'; g.drawImage(sprite('#ffffff'), 8, -7, 14, 14); }
      g.restore();
      g.fillStyle = bright; g.beginPath(); g.arc(2, -5.5, 1.3, 0, TAU); g.fill();
    } else if (wp === 'catapulte' && layer === 'over') {
      const th = wa < 0 ? Math.PI + Math.sin(T * 60) * 0.05 : Math.PI * (1 - wa);
      g.save(); g.rotate(th);
      g.strokeStyle = '#2a2142'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(11, 0); g.stroke();
      g.strokeStyle = rgba(C, 0.95); g.lineWidth = 0.45; g.beginPath(); g.moveTo(0, 0); g.lineTo(11, 0); g.stroke();
      const sc = [[10, -3.6], [14, -2.6], [14, 2.6], [10, 3.6]]; g.fillStyle = '#12091f'; path(g, sc); g.fill(); neon(g, C, 0.5, () => path(g, sc));
      g.restore(); g.fillStyle = bright; g.beginPath(); g.arc(0, 0, 1.6, 0, TAU); g.fill();
    } else if (wp === 'lame' && layer === 'over') {
      const R = 6.4, cx = 10.5, ang = (o.spinPh || 0);
      g.save(); g.translate(cx, 0);
      if (spin > 0.4 && !dead) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25 + spin * 0.35; g.drawImage(sprite('#00f0ff'), -R * 1.6, -R * 1.6, R * 3.2, R * 3.2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      g.rotate(ang);
      g.fillStyle = '#0d0a1c'; g.beginPath(); g.arc(0, 0, R * 0.7, 0, TAU); g.fill();
      g.beginPath(); const N = 8;
      for (let i = 0; i < N; i++) { const a = i * TAU / N; g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a + TAU / N * 0.5) * R * 0.62, Math.sin(a + TAU / N * 0.5) * R * 0.62); }
      g.closePath(); g.fillStyle = dead ? '#3a3342' : (spin > 0.5 ? 'rgba(230,250,255,0.55)' : '#cfe9f5'); g.fill();
      g.strokeStyle = dead ? '#6d6279' : '#00f0ff'; g.lineWidth = 0.4; g.stroke();
      g.fillStyle = bright; g.beginPath(); g.arc(0, 0, 1.4, 0, TAU); g.fill();
      g.restore();
    } else if (wp === 'flammes' && layer === 'over') {
      g.fillStyle = '#0d0a1c'; rect(g, 6.5, -2.2, 6.5, 4.4, 1); g.fill(); neon(g, '#ff7a00', 0.4, () => rect(g, 6.5, -2.2, 6.5, 4.4, 1));
      g.fillStyle = '#2a1608'; for (const sd of [-1, 1]) { g.beginPath(); g.arc(-2, sd * 4.5, 2, 0, TAU); g.fill(); g.strokeStyle = '#ff7a00'; g.lineWidth = 0.35; g.stroke(); }
      if (fl & 4 && !dead) { g.globalCompositeOperation = 'lighter'; g.drawImage(sprite('#ffb030'), 8, -6, 12, 12); }
      if (o.preview) {
        g.globalCompositeOperation = 'lighter';
        const gr = g.createLinearGradient(13, 0, 38, 0); gr.addColorStop(0, 'rgba(255,230,120,0.95)'); gr.addColorStop(0.4, 'rgba(255,120,0,0.7)'); gr.addColorStop(1, 'rgba(255,40,0,0)');
        g.fillStyle = gr; const w = 6 + Math.sin(T * 25) * 1.2; g.beginPath(); g.moveTo(13, -1.5); g.lineTo(38, -w); g.lineTo(38, w); g.lineTo(13, 1.5); g.fill();
      }
    } else if (wp === 'tesla' && layer === 'over') {
      g.fillStyle = '#0d0a1c'; g.beginPath(); g.arc(1, 0, 3.4, 0, TAU); g.fill(); neon(g, '#7aa8ff', 0.4, () => { g.beginPath(); g.arc(1, 0, 3.4, 0, TAU); });
      const on = (fl & 8) || o.preview;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = on ? 0.95 : 0.5 + 0.2 * Math.sin(T * 7); g.drawImage(sprite('#8ab4ff'), -4, -7, 10, 14 * 0 + 10); g.globalAlpha = 1;
      g.fillStyle = '#e8f0ff'; g.beginPath(); g.arc(1, 0, 1.2, 0, TAU); g.fill();
      if (o.preview) { g.strokeStyle = 'rgba(160,200,255,0.9)'; g.lineWidth = 0.6; for (let i = 0; i < 3; i++) { const a = rnd(0, TAU); g.beginPath(); g.moveTo(1, 0); g.lineTo(1 + Math.cos(a) * 6, Math.sin(a) * 6); g.lineTo(1 + Math.cos(a + 0.4) * 12, Math.sin(a + 0.4) * 12); g.stroke(); } }
    }
    g.restore();
  }
  return { draw };
})();

/* =============================================================
   L'ARÈNE
   ============================================================= */
const PHRASES_DEFAULT = ["Prends ça !", "À l'attaque !", "Pas peur !", "Trop facile !", "Aïe !", "Tremblez !", "GRRR !", "Bien joué !"];

class ArenaBase {
  constructor(canvas, o) {
    this.cv = canvas; this.g = canvas.getContext('2d');
    this.o = Object.assign({ hud: true, filter: () => true, sound: false, idle: '', phrases: PHRASES_DEFAULT, onPhase: null, mini: false }, o || {});
    this.fx = new FX(); this.sensors = false; this.mine = null;
    this.m = null; this.buf = []; this.evq = []; this.off = null; this.res = null;
    this.W = 300; this.H = 300; this.dpr = 1;
    this.T = 0; this.last = performance.now(); this.slow = 1; this.slowT = 0;
    this.ann = null; this.feed = []; this.bub = {}; this.hpLag = []; this.cam = { z: 1, x: 0, y: 0 };
    this.R = 100; this.R0 = 100; this.phPrev = ''; this.cntPrev = -1; this.why = '';
    this.slowMs = 0; this.frameAvg = 16; this.bgT = 0;
    this.resize();
    this._ro = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(() => this.resize()) : null;
    if (this._ro) this._ro.observe(canvas.parentElement || canvas); else window.addEventListener('resize', () => this.resize());
    requestAnimationFrame(t => this.loop(t));
  }
  resize() {
    const p = this.cv.parentElement || this.cv, w = Math.max(160, p.clientWidth), h = Math.max(160, p.clientHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5) * (this.fx.q < 0.7 ? 0.75 : 1);
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.W = w; this.H = h;
  }
  setSensors(v) { this.sensors = v; }

  /* ---------- messages du serveur ---------- */
  accept(m) {
    if (m.k === 'mstart') {
      if (!this.o.filter(m)) return false;
      if (this.m && this.m.kind !== 'train' && m.kind === 'train' && this.phase !== 'end') return false;
      this.begin(m); return true;
    }
    if (!this.m || m.m !== this.m.m) return false;
    if (m.k === 'f') this.pushFrame(m);
    else if (m.k === 'mend') { this.res = m.res; }
    else if (m.k === 'tstop') { this.m = null; this.buf = []; this.evq = []; this.res = null; this.phase = ''; }
    return true;
  }
  begin(m) {
    this.m = m; this.buf = []; this.evq = []; this.off = null; this.res = null; this.fx.p.length = 0;
    this.rob = m.robots.map(r => ({ info: r, tread: [0, 0], px: null, py: null, spinPh: 0, wreck: -1, lastSt: null }));
    this.R = this.R0 = m.R0; this.line = m.line; this.ann = null; this.feed = []; this.bub = {}; this.hpLag = m.robots.map(() => 100);
    this.phase = ''; this.phPrev = ''; this.cntPrev = -1; this.why = ''; this.slow = 1; this.cam = { z: 1, x: 0, y: 0 };
    this.lastKO = null; this.fightT = 0; this.doneSfx = false;
    this.mineIdx = this.mine ? m.robots.findIndex(r => r.sid === this.mine) : -1;
    if (this.o.sound && m.kind !== 'train') Sfx.music(false);
  }
  pushFrame(f) {
    const now = performance.now() / 1000, est = f.ts - now;
    if (this.off === null || est > this.off) this.off = est; else this.off += (est - this.off) * 0.003;
    this.buf.push(f);
    for (const e of f.ev) this.evq.push({ ts: f.ts, e });
    if (this.buf.length > 90) this.buf.shift();
    this.arr = performance.now();
  }

  /* ---------- événements du combat ---------- */
  fire(e) {
    const fx = this.fx, S = this.o.sound, rob = this.rob;
    const col = i => rob[i] ? rob[i].info.color : '#ffffff';
    switch (e[0]) {
      case 'h': {
        const [, x, y, d, kind, ang, sh] = e, n = clampf(d, 1, 40), nx = ang;
        if (sh) { fx.ring(x, y, 1, 7, '#66aaff', 0.25, 1); fx.spark(x, y, 5, ['#9cc8ff', '#ffffff'], 120, undefined, 0, 0.6); if (S) Sfx.shield(); break; }
        if (kind === 1 || kind === 6) fx.spark(x, y, 2 + n * 0.5, ['#ffffff', '#ffe27a', '#ff9a1a'], 230, nx + Math.PI + 1.3 * (Math.random() < 0.5 ? 1 : -1) * 0.3, 0.9, 0.9);
        else if (kind === 3 || kind === 8) { fx.puff('f', x, y, rnd(-10, 10), rnd(-10, 10), 5, 0.4); }
        else if (kind === 4) fx.spark(x, y, 4, ['#9cc8ff', '#ffffff'], 140, undefined, 0, 0.7);
        else {
          fx.spark(x, y, 4 + n * 0.7, ['#ffffff', '#ffe27a', '#ff9a1a'], 120 + n * 8, nx + Math.PI, 1.2, 1);
          if (kind === 2 || kind === 7 || kind === 5 || n > 8) { fx.ring(x, y, 1, 7 + n * 0.5, '#ffffff', 0.3, 1.4); fx.shake = Math.max(fx.shake, kind === 2 ? 0.55 : 0.3 + n / 80); }
        }
        if (n >= 3 && kind !== 3 && kind !== 8) fx.text(x + rnd(-2, 2), y - 4, '-' + Math.round(n), kind === 2 ? '#ffd23a' : '#ffffff');
        if (S) { if (kind === 1 || kind === 6) Sfx.clang(); else if (kind !== 3 && kind !== 8 && kind !== 4) Sfx.hit(n); }
        break;
      }
      case 'x': {
        const [, x, y, i, r] = e;
        fx.explosion(x, y, col(i), r * 1.2); this.lastKO = { x, y };
        if (this.rob[i]) { this.rob[i].wreck = this.T; }
        if (S) Sfx.boom();
        this.pushFeed(rob[i].info.name + '  EXPLOSE !', col(i));
        if (this.m.robots.length > 2 && this.o.hud) this.announce('💥 ' + rob[i].info.name, col(i), 1.4, 0.55);
        break;
      }
      case 'f': {
        const [, i, x, y] = e;
        fx.ring(x, y, 2, 24, col(i), 0.6, 1.8); fx.spark(x, y, 26, ['#ffffff', col(i)], 160, undefined, 0, 1.0);
        this.lastKO = { x, y };
        if (S) Sfx.fall();
        this.pushFeed(rob[i].info.name + '  TOMBE DU RING !', col(i));
        if (this.m.robots.length > 2 && this.o.hud) this.announce('⬇ ' + rob[i].info.name, col(i), 1.4, 0.55);
        break;
      }
      case 's': fx.ring(e[1], e[2], 2, 16, '#66aaff', 0.5, 1.6); fx.spark(e[1], e[2], 18, ['#9cc8ff', '#ffffff'], 150, undefined, 0, 0.9); fx.shake = Math.max(fx.shake, 0.3); if (S) Sfx.shield(); break;
      case 'l': fx.ring(e[1], e[2], 1, 18, '#ffffff', 0.4, 1.4); fx.spark(e[1], e[2], 10, ['#ffffff', '#cfe9ff'], 120, undefined, 0, 0.6); if (S) Sfx.land(); break;
      case 'w': if (S) Sfx.whoosh(); break;
      case 'a': fx.bolt(e[1], e[2], e[3], e[4], '#7aa8ff', 0.09); if (S) Sfx.zap(); break;
      case 'b': this.bub[e[1]] = { t: this.T, text: this.o.phrases[e[2]] || '!' }; break;
      case 'n': if (e[1] === 'shrink') { this.announce("L'ARÈNE RÉTRÉCIT !", '#ff2b4a', 2.2, 0.5); if (S) Sfx.beep(220, 0.4); } break;
    }
  }
  pushFeed(t, c) { this.feed.push({ t: this.T, text: t, c }); if (this.feed.length > 6) this.feed.shift(); }
  announce(text, col, dur, size) { this.ann = { text, col, t0: this.T, dur: dur || 1.2, size: size || 1 }; }

  /* ---------- état interpolé ---------- */
  state(rt) {
    const b = this.buf; if (!b.length) return null;
    let i = 0; while (i < b.length - 2 && b[i + 1].ts <= rt) i++;
    const A = b[i], B = b[Math.min(i + 1, b.length - 1)];
    let k = B.ts > A.ts ? clampf((rt - A.ts) / (B.ts - A.ts), 0, 1) : 1;
    const out = [];
    for (let j = 0; j < A.r.length; j++) {
      const a = A.r[j], c = B.r[j] || a;
      out.push({ x: lerp(a[0], c[0], k), y: lerp(a[1], c[1], k), a: a[2] + angdiff(a[2], c[2]) * k, hp: lerp(a[3], c[3], k), sh: a[4], fl: a[5], wa: a[6], spin: a[7],
        fall: a[8], air: a[9], ml: a[10], mr: a[11], bits: a[12] });
    }
    return { fr: A, to: B, k, rows: out, R: lerp(A.R, B.R, k) };
  }

  /* ---------- boucle ---------- */
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    if (document.hidden || !this.cv.offsetParent) {   // onglet caché : on ne dessine pas, mais on évacue les événements en retard
      const rt = now / 1000 + (this.off === null ? 0 : this.off) - 0.1;
      while (this.evq.length && this.evq[0].ts <= rt) this.evq.shift();
      this.last = now; return;
    }
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.frameAvg = this.frameAvg * 0.95 + (dt * 1000) * 0.05;
    if (this.frameAvg > 30 && this.fx.q > 0.45) { this.fx.q -= 0.05; this.frameAvg = 20; this.resize(); }
    this.T += dt;
    try { this.step(dt, now); this.draw(); } catch (err) { if (!this._warned) { this._warned = 1; console.error(err); } }
  }

  step(dt, nowMs) {
    const rt = nowMs / 1000 + (this.off === null ? 0 : this.off) - 0.1;
    this.rt = rt;
    this.st = null; this.phase = this.phase || '';
    if (!this.m) { this.fx.update(dt); return; }
    // événements
    while (this.evq.length && this.evq[0].ts <= rt) this.fire(this.evq.shift().e);
    const st = this.st = this.state(rt);
    if (st) {
      const fr = st.fr; const ph = fr.ph, pt = fr.pt + Math.max(0, rt - fr.ts);
      this.R = st.R; this.t = fr.t;
      if (ph !== this.phPrev) this.onPhase(ph, fr);
      this.phase = ph; this.pt = pt; if (fr.why) this.why = fr.why;
    }
    // ralenti
    let tgt = 1;
    if (this.phase === 'ko' && this.pt < 1.5 && this.m.robots.length >= 2) tgt = 0.3;
    this.slow += (tgt - this.slow) * Math.min(1, dt * 10);
    const fdt = dt * this.slow;
    this.fx.update(fdt);
    if (st) this.sceneFx(st, fdt, dt);
    // caméra
    let tz = 1, tx = 0, ty = 0;
    if (this.phase === 'ko' && this.lastKO && this.m.robots.length === 2 && !this.o.mini) { tz = 1.35; tx = this.lastKO.x * 0.6; ty = this.lastKO.y * 0.6; }
    const c = this.cam, s = Math.min(1, dt * 4); c.z += (tz - c.z) * s; c.x += (tx - c.x) * s; c.y += (ty - c.y) * s;
    // bulles / hp traînant
    if (st) st.rows.forEach((r, i) => { this.hpLag[i] += (r.hp - this.hpLag[i]) * Math.min(1, dt * (r.hp < this.hpLag[i] ? 1.6 : 8)); });
    // sons continus
    if (this.o.sound && st) {
      let fire = 0, spin = 0, zap = 0;
      st.rows.forEach((r, i) => { if (!(r.fl & 1)) return; if (r.fl & 4) fire++; if (r.fl & 8) zap++; spin = Math.max(spin, r.spin || 0); });
      Sfx.loops(this.phase === 'fight' ? fire : 0, this.phase === 'fight' ? spin : 0, this.phase === 'fight' ? zap : 0);
    }
  }

  onPhase(ph, fr) {
    const S = this.o.sound, m = this.m, n = m.robots.length;
    this.phPrev = ph;
    if (this.o.onPhase) this.o.onPhase(ph, this);
    if (ph === 'count') { this.cntPrev = -1; }
    if (ph === 'fight') { this.announce('FIGHT !', '#ffe600', 1.0, 1.1); if (S) { Sfx.horn(); if (m.kind !== 'train') Sfx.music(true); } this.fx.shake = 0.5; }
    if (ph === 'ko') {
      const w = fr.why || ''; const txt = w === 'ring' ? 'RING OUT !' : w === 'time' ? 'TEMPS ÉCOULÉ !' : w === 'double' ? 'DOUBLE K.O. !' : 'K.O. !';
      if (n === 2 || w === 'time') this.announce(txt, w === 'ring' ? '#00f0ff' : w === 'time' ? '#ffe600' : '#ff2b4a', 2.4, 1.3);
      else this.announce('DERNIER DEBOUT !', '#ffe600', 2.0, 1.0);
      if (S) Sfx.music(false);
    }
    if (ph === 'end') { if (S && !this.doneSfx) { this.doneSfx = true; Sfx.fanfare(); } }
  }

  sceneFx(st, fdt, dt) {
    const fx = this.fx, T = this.T, phase = this.phase;
    st.rows.forEach((r, i) => {
      const R = this.rob[i], inf = R.info, alive = r.fl & 1;
      // ruban de roues + lame
      if (R.px !== null) {
        const mdt = Math.max(dt, 0.001);
        R.tread[0] += (r.ml / 100) * 90 * dt * 0.12 * (inf.eq.pr === 'chenilles' ? 1 : 1.3); R.tread[1] += (r.mr / 100) * 90 * dt * 0.12 * (inf.eq.pr === 'chenilles' ? 1 : 1.3);
      }
      R.px = r.x; R.py = r.y;
      R.spinPh += (r.spin || 0) * 40 * dt;
      const fa = Math.cos(r.a), fb = Math.sin(r.a);
      if (!alive && r.fall === 0) {
        // épave qui fume puis disparaît
        if (R.wreck >= 0 && T - R.wreck < 3.2) {
          if (Math.random() < 0.5 * fx.q) fx.puff('m', r.x + rnd(-3, 3), r.y + rnd(-3, 3), rnd(-5, 5), rnd(-5, 5), rnd(5, 9), rnd(1, 1.8), 1.1);
          if (Math.random() < 0.35 * fx.q) fx.puff('f', r.x + rnd(-3, 3), r.y + rnd(-3, 3), rnd(-6, 6), rnd(-6, 6), rnd(5, 9), rnd(0.35, 0.6), 0.7);
        }
        return;
      }
      if (!alive) return;
      if (r.fl & 4) { // lance-flammes
        const nx = r.x + fa * (inf.r + 6), ny = r.y + fb * (inf.r + 6);
        for (let k = 0; k < 3 * fx.q; k++) { const a = r.a + rnd(-0.16, 0.16), sp = rnd(95, 150); fx.puff('f', nx, ny, Math.cos(a) * sp + rnd(-5, 5), Math.sin(a) * sp + rnd(-5, 5), rnd(4, 7), rnd(0.28, 0.42), 1.3); }
        if (Math.random() < 0.3) fx.puff('m', nx + fa * 25, ny + fb * 25, rnd(-6, 6), rnd(-6, 6), 7, 0.9, 1);
      }
      if (r.fl & 2) { if (Math.random() < 0.9 * fx.q) fx.puff('f', r.x + rnd(-4, 4), r.y + rnd(-4, 4), rnd(-8, 8), rnd(-14, -4), rnd(3.5, 6.5), rnd(0.3, 0.5), 0.8); }
      if (r.fl & 8 && Math.random() < 0.7) { const a = rnd(0, TAU); fx.bolt(r.x, r.y, r.x + Math.cos(a) * 14, r.y + Math.sin(a) * 14, '#7aa8ff', 0.06); }
      if (r.hp < 50 && Math.random() < (r.hp < 25 ? 0.5 : 0.22) * fx.q) fx.puff('m', r.x + rnd(-3, 3), r.y + rnd(-3, 3), rnd(-4, 4), rnd(-4, 4), rnd(4, 7), rnd(0.8, 1.4), 1.2);
      if (r.hp < 25 && Math.random() < 0.3 * fx.q) { fx.puff('f', r.x + rnd(-4, 4), r.y + rnd(-4, 4), rnd(-5, 5), rnd(-8, -2), rnd(3, 6), rnd(0.25, 0.45), 0.8); if (Math.random() < 0.3) fx.spark(r.x, r.y, 2, ['#ffe27a', '#ff9a1a'], 90, undefined, 0, 0.6); }
      // lame : petites étincelles sur le bord quand elle tourne vite
      if (inf.eq.wp === 'lame' && r.spin > 0.85 && Math.random() < 0.15) fx.spark(r.x + fa * (inf.r + 6), r.y + fb * (inf.r + 6), 1, ['#cfeaff'], 60, undefined, 0, 0.3);
      // paliers de casse : des morceaux volent
      const prev = R.lastHp === undefined ? 100 : R.lastHp;
      if ((prev > 66 && r.hp <= 66) || (prev > 33 && r.hp <= 33)) { fx.debris(r.x, r.y, inf.color, 4, 120); fx.spark(r.x, r.y, 14, ['#ffffff', '#ffe27a'], 200, undefined, 0, 0.8); }
      R.lastHp = r.hp;
    });
    // pièges
    if (this.m.haz && st.fr.jt) {
      const jt = st.fr.jt;
      for (let k = 0; k < 6; k++) if (jt[k] === '2') {
        const ang = k * TAU / 6 + 0.5, jx = Math.cos(ang) * (this.R - 9), jy = Math.sin(ang) * (this.R - 9);
        for (let q = 0; q < 3 * fx.q; q++) fx.puff('f', jx + rnd(-6, 6), jy + rnd(-6, 6), -Math.cos(ang) * rnd(20, 50), -Math.sin(ang) * rnd(20, 50), rnd(6, 11), rnd(0.35, 0.6), 0.9);
      }
    }
    // confettis / feu d'artifice en fin de match
    if (phase === 'end' && Math.random() < 0.5) { const a = rnd(0, TAU), rr = rnd(0, 60); const c = ['#ff2bd6', '#00f0ff', '#ffe600', '#39ff14'][(Math.random() * 4) | 0]; fx.spark(Math.cos(a) * rr, Math.sin(a) * rr, 10, [c, '#ffffff'], 150, undefined, 0, 1.3); }
  }

  /* ---------- dessin ---------- */
  geom() {
    const W = this.W, H = this.H, top = this.o.hud && !this.o.mini ? H * 0.1 : 0;
    const sc = Math.min(W, H - top) / (2 * this.R0 * 1.12);
    return { W, H, cx: W / 2, cy: top + (H - top) / 2, sc };
  }
  draw() {
    const g = this.g, W = this.W, H = this.H;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    this.drawBackground(g);
    const G = this.geom(), st = this.st;
    const sh = this.fx.shake, ox = (Math.random() - 0.5) * sh * 10, oy = (Math.random() - 0.5) * sh * 10;
    g.save();
    g.translate(G.cx + ox, G.cy + oy); g.scale(G.sc * this.cam.z, G.sc * this.cam.z); g.translate(-this.cam.x, -this.cam.y);
    this.drawRing(g, this.R);
    if (this.m && st) {
      if (this.m.haz) this.drawHazards(g, st);
      // épaves puis robots vivants
      const order = st.rows.map((r, i) => i).sort((a, b) => (st.rows[a].fl & 1) - (st.rows[b].fl & 1));
      for (const i of order) {
        const r = st.rows[i], R = this.rob[i], alive = r.fl & 1;
        if (!alive && r.fall === 0) { const w = R.wreck >= 0 ? this.T - R.wreck : 9; if (w > 3.4) continue; g.save(); g.globalAlpha = clampf(1 - (w - 2.4), 0, 1) * 0.9; RobotArt.draw(g, R.info, r, this.T, { dead: true, tread: R.tread, spinPh: 0 }); g.restore(); continue; }
        if (!alive && r.fall >= 1) continue;
        if (this.sensors && i === this.mineIdx && alive) this.drawSensors(g, R.info, r);
        RobotArt.draw(g, R.info, r, this.T, { tread: R.tread, spinPh: R.spinPh });
        if (alive && this.phase !== 'intro') this.drawTag(g, R.info, r, i);
      }
    }
    this.fx.draw(g);
    g.restore();
    // éclair d'explosion
    if (this.fx.flash > 0.02) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = rgba(this.fx.flashCol, Math.min(0.55, this.fx.flash * 0.5)); g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,' + Math.min(0.5, this.fx.flash * 0.45) + ')'; g.fillRect(0, 0, W, H); g.restore(); }
    this.drawVignette(g);
    if (this.m && this.o.hud) this.drawHud(g);
    if (this.m) this.drawOverlays(g);
    else this.drawIdle(g);
  }

  drawBackground(g) {
    const W = this.W, H = this.H;
    const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#120a2a'); bg.addColorStop(1, '#03010a'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (this.fx.q < 0.6 && this.o.mini) return;
    // grille néon qui défile
    g.save(); g.strokeStyle = 'rgba(160,60,255,0.13)'; g.lineWidth = 1;
    const s = 46, ox = (this.T * 6) % s, oy = (this.T * 4) % s;
    g.beginPath(); for (let x = -s + ox; x < W + s; x += s) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = -s + oy; y < H + s; y += s) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    g.restore();
  }
  drawVignette(g) {
    const W = this.W, H = this.H, v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  drawRing(g, R) {
    const R0 = this.R0, LW = this.line || 11, T = this.T, shrunk = R < R0 - 0.5;
    g.save();
    // vide autour
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.arc(0, 0, R0 * 1.06, 0, TAU); g.fill();
    // zone perdue (rouge)
    if (shrunk) {
      g.save(); g.beginPath(); g.arc(0, 0, R0, 0, TAU); g.arc(0, 0, R, 0, TAU, true); g.clip();
      g.fillStyle = 'rgba(255,0,60,' + (0.1 + 0.05 * Math.sin(T * 6)) + ')'; g.fillRect(-R0, -R0, R0 * 2, R0 * 2);
      g.strokeStyle = 'rgba(255,40,70,0.28)'; g.lineWidth = 3; g.beginPath(); for (let i = -R0 * 2; i < R0 * 2; i += 12) { g.moveTo(i, -R0); g.lineTo(i + R0, R0); } g.stroke();
      g.restore();
    }
    // sol
    const fl = g.createRadialGradient(0, 0, 0, 0, 0, R); fl.addColorStop(0, '#1a1236'); fl.addColorStop(1, '#0a0618');
    g.fillStyle = fl; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
    // décor sol
    g.strokeStyle = 'rgba(120,80,255,0.2)'; g.lineWidth = 0.5; for (const k of [0.3, 0.62]) { g.beginPath(); g.arc(0, 0, R * k, 0, TAU); g.stroke(); }
    g.beginPath(); g.moveTo(-R + LW, 0); g.lineTo(R - LW, 0); g.moveTo(0, -R + LW); g.lineTo(0, R - LW); g.strokeStyle = 'rgba(120,80,255,0.1)'; g.stroke();
    // bande blanche (bord)
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = LW + 7; g.beginPath(); g.arc(0, 0, R - LW / 2, 0, TAU); g.stroke();
    g.strokeStyle = shrunk ? 'rgba(255,240,240,0.88)' : 'rgba(240,250,255,0.88)'; g.lineWidth = LW; g.beginPath(); g.arc(0, 0, R - LW / 2, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(10,6,24,0.55)'; g.lineWidth = LW * 0.55; g.beginPath(); g.arc(0, 0, R - LW / 2, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 0.7; g.beginPath(); g.arc(0, 0, R - 0.5, 0, TAU); g.stroke();
    // guirlande de LED qui tourne sur le bord extérieur
    g.lineCap = 'butt';
    const c1 = shrunk ? '#ff2b4a' : '#00f0ff', c2 = shrunk ? '#ffa000' : '#ff2bd6';
    for (const [w, a] of [[5.5, 0.18], [2.4, 1]]) {
      g.lineWidth = w; g.setLineDash([5, 5]); g.lineDashOffset = -T * 22; g.strokeStyle = rgba(c1, a); g.beginPath(); g.arc(0, 0, R + 3.2, 0, TAU); g.stroke();
      g.lineDashOffset = -T * 22 + 5; g.strokeStyle = rgba(c2, a); g.beginPath(); g.arc(0, 0, R + 3.2, 0, TAU); g.stroke();
    }
    g.setLineDash([]);
    g.restore();
  }
  drawHazards(g, st) {
    const fr = st.fr, T = this.T;
    // scie centrale
    g.save(); g.rotate(fr.sw || 0);
    g.globalCompositeOperation = 'lighter'; g.drawImage(sprite('#ff2b4a'), -26, -26, 52, 52); g.globalCompositeOperation = 'source-over';
    g.beginPath(); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.lineTo(Math.cos(a) * 13.5, Math.sin(a) * 13.5); g.lineTo(Math.cos(a + TAU / 24) * 10, Math.sin(a + TAU / 24) * 10); }
    g.closePath(); g.fillStyle = '#1a0a14'; g.fill(); g.strokeStyle = '#ff5a6e'; g.lineWidth = 0.8; g.stroke();
    g.fillStyle = '#ff2b4a'; g.beginPath(); g.arc(0, 0, 2.2, 0, TAU); g.fill();
    g.restore();
    // jets de flammes
    const jt = fr.jt || '';
    for (let k = 0; k < 6; k++) {
      const s = jt[k], ang = k * TAU / 6 + 0.5, jx = Math.cos(ang) * (this.R - 9), jy = Math.sin(ang) * (this.R - 9);
      g.save(); g.translate(jx, jy);
      g.fillStyle = '#1a0d06'; g.beginPath(); g.arc(0, 0, 3.6, 0, TAU); g.fill(); g.strokeStyle = '#ff7a00'; g.lineWidth = 0.6; g.stroke();
      if (s === '1') { const p = 0.5 + 0.5 * Math.sin(T * 14); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.35 + 0.5 * p; g.drawImage(sprite('#ff6a00'), -17, -17, 34, 34); g.globalAlpha = 1; g.strokeStyle = 'rgba(255,120,0,' + (0.4 + 0.5 * p) + ')'; g.lineWidth = 0.8; g.setLineDash([2, 2]); g.beginPath(); g.arc(0, 0, 16, 0, TAU); g.stroke(); }
      else if (s === '2') { g.globalCompositeOperation = 'lighter'; g.drawImage(sprite('#ffb030'), -20, -20, 40, 40); }
      g.restore();
    }
  }
  drawSensors(g, info, r) {
    g.save(); g.translate(r.x, r.y); g.rotate(r.a);
    const seen = r.bits & 8, rr = info.r;
    g.beginPath(); g.moveTo(rr * 0.9, 0); g.arc(rr * 0.9, 0, info.srange, -info.shalf, info.shalf); g.closePath();
    g.fillStyle = seen ? 'rgba(255,60,80,0.2)' : 'rgba(0,240,255,0.1)'; g.fill(); g.strokeStyle = seen ? 'rgba(255,80,100,0.8)' : 'rgba(0,240,255,0.5)'; g.lineWidth = 0.4; g.stroke();
    const pts = [[rr, -0.65 * rr, 1], [rr, 0.65 * rr, 2], [-rr, 0, 4]];
    for (const p of pts) { g.beginPath(); g.arc(p[0], p[1], 1.6, 0, TAU); g.fillStyle = (r.bits & p[2]) ? '#ff2b4a' : '#39ff14'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.3; g.stroke(); }
    g.restore();
  }
  drawTag(g, info, r, i) {
    if (this.o.mini) return;
    g.save(); g.translate(r.x, r.y - info.r - 5);
    g.font = '700 5px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(8,4,20,0.9)'; g.strokeText(info.name, 0, 0); g.fillStyle = lighten(info.color, 0.5); g.fillText(info.name, 0, 0);
    const b = this.bub[i];
    if (b && this.T - b.t < 2.2) {
      const a = clampf(2.2 - (this.T - b.t), 0, 1); g.globalAlpha = a; g.font = '800 6px "Segoe UI", Arial, sans-serif';
      const w = g.measureText(b.text).width + 5; g.fillStyle = '#ffffff'; g.beginPath(); if (g.roundRect) g.roundRect(-w / 2, -16, w, 9, 3); else g.rect(-w / 2, -16, w, 9); g.fill();
      g.beginPath(); g.moveTo(-1.5, -7.2); g.lineTo(1.5, -7.2); g.lineTo(0, -4.8); g.fill();
      g.fillStyle = '#1a0a30'; g.textBaseline = 'middle'; g.fillText(b.text, 0, -11.5);
    }
    g.restore();
  }

  /* ---------- HUD ---------- */
  hpColor(p) { return p > 55 ? '#39ff14' : p > 28 ? '#ffe600' : '#ff2b4a'; }
  bar(g, x, y, w, h, p, lag, col, dir, sk) {
    g.save(); const s = sk || 10;
    const shape = (xx, ww) => { g.beginPath(); if (dir > 0) { g.moveTo(xx + s, y); g.lineTo(xx + ww + s, y); g.lineTo(xx + ww, y + h); g.lineTo(xx, y + h); } else { g.moveTo(xx, y); g.lineTo(xx + ww, y); g.lineTo(xx + ww - s, y + h); g.lineTo(xx - s, y + h); } g.closePath(); };
    shape(x, w); g.fillStyle = 'rgba(8,4,24,0.75)'; g.fill();
    const fw = w * clampf(lag, 0, 100) / 100, pw = w * clampf(p, 0, 100) / 100, X = dir > 0 ? x : x + w;
    if (fw > 0) { g.save(); shape(x, w); g.clip(); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(dir > 0 ? x : x + w - fw, y, fw + s, h); g.fillStyle = col; g.fillRect(dir > 0 ? x : x + w - pw, y, pw + s, h); g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(dir > 0 ? x : x + w - pw, y, pw + s, h * 0.35); g.restore(); }
    shape(x, w); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5; g.stroke();
    g.restore();
  }
  drawHud(g) {
    const m = this.m, st = this.st; if (!st || this.phase === 'intro') return;
    const W = this.W, H = this.H, k = Math.min(W / 1280, H / 720) * (this.o.mini ? 1.7 : 1), n = m.robots.length;
    const rows = st.rows;
    if (n === 2) {
      const bw = W / 2 - 100 * k, bh = 20 * k, y = 34 * k;
      for (let i = 0; i < 2; i++) {
        const dir = i === 0 ? 1 : -1, x = i === 0 ? 24 * k : W - 24 * k - bw, inf = m.robots[i], r = rows[i];
        g.save(); g.font = '900 ' + 22 * k + 'px Impact, "Arial Black", sans-serif'; g.textBaseline = 'alphabetic'; g.textAlign = i === 0 ? 'left' : 'right';
        g.lineWidth = 4 * k; g.strokeStyle = 'rgba(5,2,15,0.9)'; const nx = i === 0 ? x : x + bw; g.strokeText(inf.name, nx, y - 5 * k); g.fillStyle = lighten(inf.color, 0.45); g.fillText(inf.name, nx, y - 5 * k); g.restore();
        this.bar(g, x, y, bw, bh, r.hp, this.hpLag[i], this.hpColor(r.hp), dir, 12 * k);
        if (inf.shmax) { const bx = i === 0 ? x : x + bw - bw * 0.6; this.bar(g, bx + (i === 0 ? 8 * k : 0), y + bh + 3 * k, bw * 0.6, 5 * k, r.sh, r.sh, '#66aaff', dir, 5 * k); }
      }
      // chrono
      const cx = W / 2, rem = Math.max(0, Math.ceil(m.dur - (this.t || 0))), cy = 38 * k;
      g.save(); g.translate(cx, cy); g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + Math.PI / 6; g.lineTo(Math.cos(a) * 36 * k, Math.sin(a) * 30 * k); } g.closePath();
      g.fillStyle = 'rgba(8,4,24,0.85)'; g.fill(); g.strokeStyle = rem <= 10 && this.phase === 'fight' ? '#ff2b4a' : '#00f0ff'; g.lineWidth = 2.5 * k; g.stroke(); g.restore();
      glowText(g, this.phase === 'fight' || this.phase === 'ko' || this.phase === 'end' ? String(rem) : String(Math.ceil(m.dur)), cx, cy + 1 * k, 30 * k, rem <= 10 && this.phase === 'fight' ? '#ff2b4a' : '#00f0ff', 'center', 0.5);
      g.save(); g.font = '700 ' + 11 * k + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.65)'; g.fillText(m.title, cx, 84 * k); g.restore();
    } else {
      const alive = rows.filter(r => r.fl & 1 && !r.fall).length;
      const x = 14 * k, w = 190 * k, rh = Math.min(30 * k, (H - 120 * k) / n);
      rows.forEach((r, i) => {
        const inf = m.robots[i], y = 24 * k + i * rh, a = (r.fl & 1) && !r.fall;
        g.save(); g.globalAlpha = a ? 1 : 0.4; g.fillStyle = inf.color; g.fillRect(x, y + 2 * k, 6 * k, rh - 6 * k);
        g.font = '800 ' + 13 * k + 'px "Segoe UI", Arial'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(5,2,15,0.9)'; g.strokeText(inf.name, x + 12 * k, y + 7 * k); g.fillStyle = '#fff'; g.fillText(inf.name + (a ? '' : '  ✖'), x + 12 * k, y + 7 * k);
        this.bar(g, x + 12 * k, y + 14 * k, w - 20 * k, 6 * k, r.hp, this.hpLag[i], this.hpColor(r.hp), 1, 5 * k);
        g.restore();
      });
      const rem = Math.max(0, Math.ceil(m.dur - (this.t || 0)));
      glowText(g, String(rem), W / 2, 36 * k, 34 * k, rem <= 10 && this.phase === 'fight' ? '#ff2b4a' : '#00f0ff', 'center', 0.5);
      g.save(); g.font = '700 ' + 11 * k + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.65)'; g.fillText(m.title + '  —  ' + alive + ' en vie', W / 2, 66 * k); g.restore();
    }
    // fil des éliminations
    let yy = 100 * k; g.save(); g.textAlign = 'right'; g.font = '800 ' + 14 * k + 'px "Segoe UI", Arial';
    for (const f of this.feed) { const age = this.T - f.t; if (age > 6) continue; g.globalAlpha = clampf(6 - age, 0, 1); g.lineWidth = 4; g.strokeStyle = 'rgba(5,2,15,0.9)'; g.strokeText(f.text, W - 18 * k, yy); g.fillStyle = lighten(f.c, 0.4); g.fillText(f.text, W - 18 * k, yy); yy += 20 * k; }
    g.restore();
  }

  /* ---------- écrans : intro, décompte, annonces, victoire ---------- */
  drawOverlays(g) {
    const m = this.m, W = this.W, H = this.H, k = Math.min(W / 1280, H / 720) * (this.o.mini ? 1.7 : 1), ph = this.phase, pt = this.pt || 0;
    if (ph === 'intro') this.drawIntro(g, k, pt);
    if (ph === 'count') {
      const total = m.count, digits = total > 2.5 ? 4 : 2, seg = total / digits, idx = Math.min(digits - 1, Math.floor(pt / seg));
      if (idx !== this.cntPrev) {
        this.cntPrev = idx;
        const txt = digits === 4 ? ['3', '2', '1', 'FIGHT !'][idx] : ['PRÊT ?', 'FIGHT !'][idx];
        const col = txt === 'FIGHT !' ? '#ffe600' : txt === 'PRÊT ?' ? '#00f0ff' : '#ff2bd6';
        this.announce(txt, col, seg * 0.95, 1.5);
        if (this.o.sound) Sfx.beep(txt === 'FIGHT !' ? 880 : 520, 0.18);
        this.fx.ring(0, 0, 2, 60, col, 0.6, 2);
      }
    }
    if (this.ann) {
      const a = this.ann, age = this.T - a.t0;
      if (age > a.dur) this.ann = null;
      else {
        const p = Math.min(1, age / 0.22), s = (1 + 2.2 * Math.pow(1 - p, 3) * Math.sin(p * 2.4)) * (0.55 + 0.45 * p), al = clampf((a.dur - age) / 0.25, 0, 1);
        g.save(); g.globalAlpha = al; g.translate(W / 2 + (Math.random() - 0.5) * 3 * (1 - p), H * 0.42); g.scale(s, s);
        glowText(g, a.text, 0, 0, 110 * k * a.size, a.col, 'center'); g.restore();
      }
    }
    if (ph === 'end' && this.res) this.drawEnd(g, k, pt);
  }
  drawIntro(g, k, pt) {
    const m = this.m, W = this.W, H = this.H, n = m.robots.length, T = this.T;
    const e = clampf(pt / 0.7, 0, 1), ee = 1 - Math.pow(1 - e, 3);
    g.save(); g.fillStyle = 'rgba(4,1,12,' + 0.82 * Math.min(1, pt * 3) + ')'; g.fillRect(0, 0, W, H);
    // rayons
    g.globalCompositeOperation = 'lighter'; g.translate(W / 2, H / 2); g.rotate(T * 0.15);
    for (let i = 0; i < 14; i++) { g.rotate(TAU / 14); g.fillStyle = i % 2 ? 'rgba(255,43,214,0.05)' : 'rgba(0,240,255,0.05)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, -60); g.lineTo(W, 60); g.fill(); }
    g.restore();
    g.save(); g.font = '800 ' + 18 * k + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.fillStyle = '#ffe600'; g.fillText(m.title, W / 2, 42 * k); g.restore();
    const items = m.robots;
    if (n === 2) {
      items.forEach((inf, i) => {
        const side = i === 0 ? -1 : 1, cx = W / 2 + side * W * 0.26 + side * (1 - ee) * W * 0.6, cy = H * 0.46;
        g.save(); g.translate(cx, cy);
        const s = Math.min(W, H * 1.4) / 640 * 3.4;
        g.save(); g.scale(s, s); RobotArt.draw(g, inf, { x: 0, y: 0, a: side < 0 ? 0 : Math.PI, wa: Math.sin(T * 3) > 0.9 ? 1 : 0, spin: 1, fl: 1, sh: 100, ml: 100, mr: 100 }, T, { spinPh: T * 30, tread: [T * 3, T * 3], preview: true, rot: Math.sin(T * 0.8 + i) * 0.15 }); g.restore();
        glowText(g, inf.name, 0, 150 * k * 1.1, 52 * k, inf.color, 'center');
        g.font = '700 ' + 17 * k + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.85)';
        g.fillText(this.eqLine(inf), 0, 150 * k * 1.1 + 40 * k);
        if (inf.cry) { g.font = 'italic 600 ' + 16 * k + 'px "Segoe UI", Arial'; g.fillStyle = lighten(inf.color, 0.5); g.fillText('« ' + inf.cry + ' »', 0, 150 * k * 1.1 + 66 * k); }
        g.restore();
      });
      const flick = Math.random() < 0.08 ? 0.5 : 1;
      g.save(); g.globalAlpha = flick * clampf((pt - 0.5) * 3, 0, 1); glowText(g, 'VS', W / 2, H * 0.44, 150 * k, '#ffe600', 'center'); g.restore();
    } else {
      const cols = Math.min(4, n), rowsN = Math.ceil(n / cols), cw = W / cols, ch = (H - 90 * k) / rowsN;
      items.forEach((inf, i) => {
        const cx = (i % cols + 0.5) * cw, cy = 80 * k + (Math.floor(i / cols) + 0.5) * ch, appear = clampf((pt - i * 0.12) * 4, 0, 1);
        g.save(); g.globalAlpha = appear; g.translate(cx, cy - 8 * k);
        const s = Math.min(cw, ch) / 62; g.save(); g.scale(s, s); RobotArt.draw(g, inf, { x: 0, y: 0, a: -Math.PI / 2 + Math.sin(T + i) * 0.2, wa: 0, spin: 1, fl: 1, sh: 100, ml: 0, mr: 0 }, T, { spinPh: T * 30, tread: [0, 0], preview: false }); g.restore();
        glowText(g, inf.name, 0, ch * 0.34, Math.min(30 * k, ch * 0.18), inf.color, 'center'); g.restore();
      });
    }
  }
  eqLine(inf) { const C = this.o.catalog; if (!C) return ''; const e = inf.eq; return [C.ch[e.ch], C.wp[e.wp], C.pr[e.pr], C.ar[e.ar]].map(o => o.ico + ' ' + o.nom).join('  ·  '); }
  drawEnd(g, k, pt) {
    const res = this.res, m = this.m, W = this.W, H = this.H, T = this.T;
    const w = m.robots[res.winner], p = clampf(pt / 0.5, 0, 1);
    g.save(); g.fillStyle = 'rgba(4,1,12,' + 0.7 * p + ')'; g.fillRect(0, 0, W, H);
    if (m.kind === 'train') {
      const mineWin = this.mineIdx >= 0 ? res.winner === this.mineIdx : res.winner === 0;
      g.globalAlpha = p; glowText(g, mineWin ? 'VICTOIRE !' : 'DÉFAITE...', W / 2, H * 0.4, 100 * k, mineWin ? '#39ff14' : '#ff2b4a', 'center');
      g.font = '700 ' + 20 * k + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.fillStyle = '#fff';
      const why = { ko: 'Robot détruit', ring: 'Sorti du ring', time: 'Aux points', double: 'Double K.O.' }[res.reason] || '';
      g.fillText(why + ' — ' + res.t + ' s', W / 2, H * 0.4 + 70 * k);
      g.restore(); return;
    }
    g.globalAlpha = p;
    g.save(); g.translate(W / 2, H * 0.36); const s = Math.min(W, H * 1.4) / 640 * 3.0 * (0.8 + 0.2 * p);
    g.scale(s, s); RobotArt.draw(g, w, { x: 0, y: 0, a: -Math.PI / 2 + Math.sin(T * 1.5) * 0.25, wa: 0, spin: 1, fl: 1, sh: 100, ml: 0, mr: 0 }, T, { spinPh: T * 30, tread: [T, T] }); g.restore();
    glowText(g, 'VICTOIRE', W / 2, H * 0.12, 70 * k, '#ffe600', 'center');
    glowText(g, w.name, W / 2, H * 0.6, 84 * k, w.color, 'center');
    if (w.cry) { g.font = 'italic 700 ' + 26 * k + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.fillStyle = lighten(w.color, 0.55); g.fillText('« ' + w.cry + ' »', W / 2, H * 0.6 + 62 * k); }
    const why = { ko: 'par K.O. !', ring: 'par sortie de ring !', time: 'aux points', double: 'à la chance' }[res.reason] || '';
    g.font = '800 ' + 20 * k + 'px "Segoe UI", Arial'; g.fillStyle = '#fff'; g.fillText((res.coin ? 'Égalité parfaite : pile ou face ! ' : '') + why, W / 2, H * 0.6 + 100 * k);
    // stats
    g.font = '700 ' + 17 * k + 'px "Segoe UI", Arial';
    const by = H * 0.6 + 140 * k;
    res.stats.slice(0, 2).forEach((s2, i) => { g.fillStyle = m.robots[s2.i].color; g.fillText(m.robots[s2.i].name + ' : ' + s2.dealt + ' dégâts infligés', W / 2, by + i * 24 * k); });
    g.restore();
  }
  drawIdle(g) {
    const G = this.geom(), W = this.W, H = this.H, T = this.T;
    g.save(); g.translate(G.cx, G.cy); g.scale(G.sc, G.sc); this.drawRing(g, this.R0);
    if (this.o.celebrate && Math.random() < 0.07) {
      const a = rnd(0, TAU), rr = rnd(10, 90), c = ['#ff2bd6', '#00f0ff', '#ffe600', '#39ff14', '#ff6a00'][(Math.random() * 5) | 0];
      this.fx.spark(Math.cos(a) * rr, Math.sin(a) * rr, 46, [c, '#ffffff'], 190, undefined, 0, 1.5); this.fx.ring(Math.cos(a) * rr, Math.sin(a) * rr, 1, 22, c, 0.6, 1.4);
    }
    this.fx.draw(g); g.restore();
    this.fx.update(0.016);
    if (this.o.idle) {
      g.save(); g.font = '800 ' + Math.max(14, W / 24) + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(255,255,255,' + (0.6 + 0.3 * Math.sin(T * 3)) + ')'; const lines = this.o.idle.split('\n'); lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * Math.max(18, W / 20))); g.restore();
    }
  }
}

/* portrait animé d'un robot (atelier) */
class PortraitBase {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); this.info = null; this.T = 0; this.t0 = performance.now(); this.run = true; requestAnimationFrame(t => this.loop(t)); }
  set(info) { this.info = info; }
  loop(now) {
    if (!this.run) return; requestAnimationFrame(t => this.loop(t));
    const cv = this.cv; if (!cv.isConnected || !cv.offsetParent || !this.info) return;
    const w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = this.g, T = (now - this.t0) / 1000; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    const bg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.6); bg.addColorStop(0, rgba(this.info.color, 0.28)); bg.addColorStop(1, 'rgba(10,5,25,0)'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); const s = w / 34; g.scale(s, s);
    const cyc = T % 4;
    RobotArt.draw(g, this.info, { x: 0, y: 0, a: -0.5 + Math.sin(T * 0.7) * 0.5, wa: cyc > 3.3 ? (cyc < 3.4 ? -0.8 : (cyc < 3.7 ? 1 - (cyc - 3.4) / 0.3 : 0)) : 0, spin: 1, fl: 1, sh: 100, ml: 40, mr: 40 }, T, { spinPh: T * 25, tread: [T * 2, T * 2], preview: true });
    g.restore();
  }
}
