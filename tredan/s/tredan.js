/* TREDAN — bibliothèque commune (blocs, schéma de câblage animé, pilotage de la simulation) */
(function () {
const T = window.T = {};
T.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
T.api = async (path, body) => {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
};
T.sleep = ms => new Promise(r => setTimeout(r, ms));

/* ───────────────────────── BLOCS ───────────────────────── */
T.Blocks = class {
  constructor(el) { this.el = el; this.zoom = 1; this.last = 0; }
  render(groups, errors) {
    const seg = s => s[0] === 't' ? `<span>${T.esc(s[1])}</span>` : s[0] === 'c' ? `<span class="pc">${T.esc(s[1])}</span>` : `<span class="pe">${T.esc(s[1])}</span>`;
    const blk = b => `<div class="b cat-${b.cat}" data-line="${b.line}">` + b.secs.map(s => `<div class="bar">${s.segs.map(seg).join('')}</div>` + (s.body.length ? `<div class="bd">${s.body.map(blk).join('')}</div>` : '')).join('') + '</div>';
    let h = '';
    if (errors && errors.length) h += `<div style="color:#f87171;margin-bottom:10px">⚠ ligne ${errors[0].line} : ${T.esc(errors[0].msg)}</div>`;
    for (const g of groups) h += `<div class="grp"><div class="hat cat-${g.cat}">${T.esc(g.title)}</div>${g.items.map(blk).join('')}</div>`;
    this.el.innerHTML = h || '<div style="color:var(--mut)">Écris un programme : il sera traduit ici en blocs.</div>';
    this.setZoom(this.zoom);
    this.highlight(this.last);
  }
  setZoom(z) { this.zoom = Math.max(.5, Math.min(2.2, z)); this.el.style.zoom = this.zoom; }
  highlight(line) {
    this.last = line;
    let first = null;
    this.el.querySelectorAll('.b.on').forEach(e => e.classList.remove('on'));
    if (line) this.el.querySelectorAll(`.b[data-line="${line}"]`).forEach(e => { e.classList.add('on'); first = first || e; });
    if (first) { const p = this.el.parentElement.getBoundingClientRect(), r = first.getBoundingClientRect(); if (r.top < p.top + 20 || r.bottom > p.bottom - 20) first.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
};

/* ───────────────────────── SCHÉMA DE CÂBLAGE ───────────────────────── */
const PORT_H = 78, BOARD_W = 290, SOCK_X = 252, RAIL5_X = 46, RAILG_X = 68, COMP_X = 500;
const CSPEC = {
  '3pin': { w: 190, h: 64, pins: { S: [6, 14], V: [6, 32], G: [6, 50] } },
  servo: { w: 210, h: 96, pins: { S: [6, 18], V: [6, 48], G: [6, 78] } },
  hcsr04: { w: 230, h: 120, pins: { VCC: [6, 18], T: [6, 44], E: [6, 70], GND: [6, 96] } },
  matrix: { w: 210, h: 200, pins: { VCC: [6, 20], GND: [6, 56], DIN: [6, 92], CS: [6, 128], CLK: [6, 164] } },
  feux: { w: 190, h: 116, pins: { GND: [6, 18], VERT: [6, 44], JAUNE: [6, 70], ROUGE: [6, 96] } },
};
const rolesSpec = (roles, w) => { const pins = {}; roles.forEach((q, i) => pins[q] = [6, 16 + i * 24]); return { w, h: Math.max(70, 16 + roles.length * 24), pins }; };
const spec = c => c.kind === 'l298n' ? rolesSpec([...Object.keys(c.pins), 'GND'], 250) : c.kind === 'module' ? rolesSpec(['VCC', 'GND', ...Object.keys(c.pins)], 220)
  : c.kind === 'lcd' ? rolesSpec(['GND', 'VCC', 'SDA', 'SCL'], 262) : CSPEC[c.kind] || CSPEC['3pin'];
const multi = k => k === 'l298n' || k === 'module' || k === 'lcd';
const WCOL = { S: '#fbbf24', V: '#ef4444', G: '#0f172a', VCC: '#ef4444', GND: '#0f172a', T: '#fbbf24', E: '#a3e635', DIN: '#f59e0b', CS: '#38bdf8', CLK: '#4ade80' };
const COLORS = { rouge: '#ff3b3b', orange: '#ffa31a', vert: '#2ee66b', bleu: '#3b82ff', blanc: '#f1f5f9', jaune: '#ffe14a' };
const BCOL = { uno: '#0b7a86', nano: '#1e4fc2', nanoold: '#1e4fc2', mega: '#0b7a86', esp32: '#1f2937' };
const PADLAB = { S: 'S', V: 'V', G: 'G', VERT: 'G', JAUNE: 'Y', ROUGE: 'R' };
const wseg = (a, b) => { const dx = Math.max(40, (b[0] - a[0]) * .5); return { a, b, c1: [a[0] + dx, a[1]], c2: [b[0] - dx, b[1]] }; };
const wd = w => `M${w.a[0]} ${w.a[1]} C${w.c1[0]} ${w.c1[1]} ${w.c2[0]} ${w.c2[1]} ${w.b[0]} ${w.b[1]}`;
class PB {
  constructor(p) { this.d = `M${p[0]} ${p[1]}`; }
  L(p) { this.d += ` L${p[0]} ${p[1]}`; return this; }
  W(w) { this.L(w.a); this.d += ` C${w.c1[0]} ${w.c1[1]} ${w.c2[0]} ${w.c2[1]} ${w.b[0]} ${w.b[1]}`; return this; }
  R(w) { this.L(w.b); this.d += ` C${w.c2[0]} ${w.c2[1]} ${w.c1[0]} ${w.c1[1]} ${w.a[0]} ${w.a[1]}`; return this; }
}
const pt = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

T.Circuit = class {
  constructor(el, opts) {
    this.el = el; this.opts = opts || {}; this.zoom = .9; this.circ = null; this.f = null; this.pulse = {}; this.lastTouch = {}; this.phase = 0;
    this.inputs = this.opts.inputs || { pressed: {}, analog: {}, dist: 60 };
    this.flows = []; this.items = []; this.sig = {}; this.dark = true; this.raf = null; this.lt = performance.now();
    const loop = t => { const dt = Math.min(.1, (t - this.lt) / 1000); this.lt = t; this.anim(dt); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  setZoom(z) { this.zoom = Math.max(.25, Math.min(2.5, z)); if (this.svg) { this.svg.setAttribute('width', this.W * this.zoom); this.svg.setAttribute('height', this.H * this.zoom); } }
  fit() { if (!this.svg) return; const z = Math.min(1.6, (this.el.clientWidth - 16) / this.W, (this.el.clientHeight - 16) / this.H); this.setZoom(z); }
  build(circ) {
    this.circ = circ; this.flows = []; this.items = []; this.sig = {};
    const ports = circ.ports, n = Math.max(1, ports.length), bh = Math.max(320, 96 + n * PORT_H + 70), board = circ.board;
    const sock = {}, top0 = 84, yLast = top0 + n * PORT_H;
    let s = `<defs>${Object.entries(COLORS).map(([k, c]) => `<radialGradient id="lg-${k}"><stop offset="0" stop-color="${c}" stop-opacity=".8"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}
      <radialGradient id="mglow"><stop offset="0" stop-color="#ff503c" stop-opacity=".85"/><stop offset="1" stop-color="#ff2828" stop-opacity="0"/></radialGradient>
      <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lighten(BCOL[board] || '#0b7a86', .15)}"/><stop offset="1" stop-color="${lighten(BCOL[board] || '#0b7a86', -.4)}"/></linearGradient></defs>`;
    s += `<rect x="0" y="0" width="${BOARD_W}" height="${bh}" rx="18" fill="url(#bg1)" stroke="#03161a" stroke-width="2.5"/>`;
    s += `<rect x="14" y="40" width="${BOARD_W - 28}" height="${bh - 120}" rx="12" fill="#16296b" stroke="#0b1647" stroke-width="2"/>`;
    s += `<text x="24" y="52" fill="#9db4ff" font-size="9" font-weight="700">SHIELD DE DÉVELOPPEMENT · câbles 3 fils G · V · S</text>`;
    s += `<text x="${RAIL5_X - 8}" y="74" fill="#fca5a5" font-size="11" font-weight="700">5V</text><text x="${RAILG_X - 12}" y="74" fill="#d1d5db" font-size="11" font-weight="700" dx="4">GND</text>`;
    s += `<rect x="-14" y="${bh - 104}" width="40" height="44" fill="#94a3b8" stroke="#334155" stroke-width="2"/><text x="-8" y="${bh - 84}" fill="#1e293b" font-size="9" font-weight="700">USB</text>`;
    s += `<text x="40" y="${bh - 46}" fill="#e8fffe" font-size="18" font-weight="800">${T.esc(circ.bname.toUpperCase())}</text>`;
    s += `<line x1="${RAIL5_X}" y1="78" x2="${RAIL5_X}" y2="${yLast - 10}" stroke="#ef4444" stroke-width="4"/><line x1="${RAILG_X}" y1="78" x2="${RAILG_X}" y2="${yLast - 10}" stroke="#e5e7eb" stroke-width="4"/>`;
    ports.forEach((pin, i) => {
      const y0 = top0 + i * PORT_H, ys = { S: y0 + 22, V: y0 + 42, G: y0 + 62 };
      for (const r of 'SVG') sock[pin + r] = [SOCK_X, ys[r]];
      s += `<line x1="${RAIL5_X}" y1="${ys.V}" x2="${SOCK_X}" y2="${ys.V}" stroke="#ef4444" stroke-width="3"/><circle cx="${RAIL5_X}" cy="${ys.V}" r="4" fill="#ef4444"/>`;
      s += `<line x1="${RAILG_X}" y1="${ys.G}" x2="${SOCK_X}" y2="${ys.G}" stroke="#e5e7eb" stroke-width="3"/><circle cx="${RAILG_X}" cy="${ys.G}" r="4" fill="#e5e7eb"/>`;
      s += `<line x1="118" y1="${ys.S}" x2="${SOCK_X}" y2="${ys.S}" stroke="#fbbf24" stroke-width="3"/>`;
      s += `<rect x="92" y="${ys.S - 11}" width="74" height="22" rx="11" fill="#fef3c7" stroke="#92400e" stroke-width="1.5"/>`;
      s += `<text x="129" y="${ys.S + 4}" text-anchor="middle" fill="#451a03" font-size="12" font-weight="800">${T.esc(circ.labels[pin])}${circ.pwm[pin] ? ' ~' : ''}</text>`;
      s += `<text id="lv${pin}" x="176" y="${ys.S - 8}" fill="#94a3b8" font-size="12" font-weight="800"></text>`;
      for (const [r, col] of [['S', '#fbbf24'], ['V', '#ef4444'], ['G', '#111827']]) s += `<circle cx="${SOCK_X}" cy="${ys[r]}" r="7" fill="${col}" stroke="#f8fafc" stroke-width="1.8"/><text x="${SOCK_X + 12}" y="${ys[r] + 3}" fill="#c7d2fe" font-size="9" font-weight="800">${r}</text>`;
    });
    // composants : position
    const items = [];
    for (const c of circ.comps) {
      const sp = spec(c), P = c.pins; let top;
      const sv = (p, r) => sock[p + r][1];
      if (c.kind === 'matrix') top = sv(P.DIN, 'V') - sp.h / 2;
      else if (c.kind === 'hcsr04') top = (sv(P.T, 'V') + sv(P.E, 'V')) / 2 - sp.h / 2;
      else if (c.kind === 'feux') top = (sv(P.ROUGE, 'V') + sv(P.JAUNE, 'V') + sv(P.VERT, 'V')) / 3 - sp.h / 2;
      else if (multi(c.kind)) { const v = Object.values(P); top = v.reduce((a, p) => a + sv(p, 'V'), 0) / v.length - sp.h / 2; }
      else { const mp = P.S != null ? P.S : Object.values(P)[0]; top = sv(mp, 'V') - sp.pins.V[1]; }
      items.push({ c, sp, top });
    }
    items.sort((a, b) => a.top - b.top);
    let prev = -10;
    for (const it of items) { it.top = Math.max(it.top, prev + 34); prev = it.top + it.sp.h; }
    // fils + flux
    let wires = '', comps = '';
    for (const it of items) {
      const c = it.c, P = c.pins, ox = COMP_X, oy = it.top, M = q => [ox + q[0], oy + q[1]], cp = r => M(it.sp.pins[r]);
      const W = {};
      const wl = this.wireList(c);
      for (const [role, [pin, sr]] of Object.entries(wl)) {
        const w = W[role] = wseg(sock[pin + sr], cp(role));
        const col = WCOL[role] || '#fbbf24';
        wires += `<path d="${wd(w)}" fill="none" stroke="${lum(col) < 60 ? '#e2e8f0' : '#0b1220'}" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/><path d="${wd(w)}" fill="none" stroke="${col}" stroke-width="4.2" stroke-linecap="round"/>`;
      }
      this.makeFlows(it, W, sock, M);
      comps += `<g id="cg${c.id}" transform="translate(${ox},${oy})" ${c.kind === 'button' ? 'style="cursor:pointer"' : ''}><g class="dyn"></g></g>`;
      this.items.push({ c, sp: it.sp, ox, oy });
    }
    const W = COMP_X + 270, H = Math.max(bh, ...items.map(t => t.top + t.sp.h)) + 60;
    this.W = W + 30; this.H = H + 20;
    this.el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -20 ${this.W} ${this.H}" width="${this.W * this.zoom}" height="${this.H * this.zoom}" font-family="Segoe UI,sans-serif">${s}${wires}${comps}<g id="flowlayer"></g></svg>`;
    this.svg = this.el.querySelector('svg'); this.flowlayer = this.svg.querySelector('#flowlayer');
    for (const f of this.flows) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', f.d); f.len = p.getTotalLength(); f.p = p; }
    for (const it of this.items) {
      const g = this.svg.querySelector('#cg' + it.c.id); it.g = g; it.dyn = g.querySelector('.dyn');
      if (it.c.kind === 'button') {
        const pin = it.c.pins.S, set = v => { this.inputs.pressed[pin] = v; if (this.opts.onInput) this.opts.onInput(); this.paintAll(); };
        g.addEventListener('pointerdown', e => { e.preventDefault(); set(true); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) g.addEventListener(ev, () => { if (this.inputs.pressed[pin]) set(false); });
      }
    }
    this.hlSet = new Set(this.hl || []);
    this.sig = {}; this.paintAll(); this.updatePorts();
  }
  setHl(ids) { this.hl = ids || []; this.hlSet = new Set(this.hl); this.sig = {}; this.paintAll(); }
  wireList(c) {
    const P = c.pins, k = c.kind;
    if (k === 'matrix') return { VCC: [P.DIN, 'V'], GND: [P.DIN, 'G'], DIN: [P.DIN, 'S'], CS: [P.CS, 'S'], CLK: [P.CLK, 'S'] };
    if (k === 'hcsr04') return { VCC: [P.T, 'V'], GND: [P.T, 'G'], T: [P.T, 'S'], E: [P.E, 'S'] };
    if (k === 'feux') return { GND: [P.ROUGE, 'G'], ROUGE: [P.ROUGE, 'S'], JAUNE: [P.JAUNE, 'S'], VERT: [P.VERT, 'S'] };
    if (multi(k)) {
      const w = {}, first = Object.values(P)[0]; w.GND = [first, 'G']; if (k !== 'l298n') w.VCC = [first, 'V'];
      for (const [q, p] of Object.entries(P)) w[q] = [p, 'S']; return w;
    }
    return { S: [P.S, 'S'], V: [P.S, 'V'], G: [P.S, 'G'] };
  }
  makeFlows(it, W, sock, M) {
    const c = it.c, k = c.kind, P = c.pins, add = (pb, kind, o) => this.flows.push(Object.assign({ d: pb.d, kind, cid: c.id }, o));
    const mp = pts => pts.map(M);
    const loop = (pin, first, pts) => { const pb = new PB(sock[pin + 'S']); pb.W(W[first]); mp(pts.slice(1)).forEach(q => pb.L(q)); pb.R(W.G); pb.L([RAILG_X, sock[pin + 'G'][1]]); return pb; };
    const powerPath = (pin, vr, pts, gr) => { const pb = new PB([RAIL5_X, sock[pin + 'V'][1]]); pb.L(sock[pin + 'V']); pb.W(W[vr]); mp(pts).forEach(q => pb.L(q)); pb.R(W[gr]); pb.L([RAILG_X, sock[pin + 'G'][1]]); return pb; };
    if (k === 'feux') {
      for (const [role, y] of [['VERT', 44], ['JAUNE', 70], ['ROUGE', 96]]) {
        const pb = new PB(sock[P[role] + 'S']); pb.W(W[role]);
        mp([[40, y], [90, y], [121, y], [135, y], [149, y], [172, y], [172, 18], [6, 18]]).forEach(q => pb.L(q));
        pb.R(W.GND); pb.L([RAILG_X, sock[P.ROUGE + 'G'][1]]);
        add(pb, 'lamp', { pin: P[role], role });
      }
    } else if (k === 'led' || k === 'relay' || k === 'buzzer') {
      const pts = { led: [[6, 14], [40, 14], [90, 14], [120, 14], [120, 32], [134, 32], [162, 32], [172, 32], [172, 50], [6, 50]], relay: [[6, 14], [120, 14], [120, 32], [120, 50], [6, 50]], buzzer: [[6, 14], [148, 14], [148, 34], [148, 50], [6, 50]] }[k];
      add(loop(P.S, 'S', pts), 'out', { pin: P.S });
    } else if (k === 'button') {
      if (c.pullup) add(loop(P.S, 'S', [[6, 14], [80, 14], [80, 32], [124, 32], [124, 50], [6, 50]]), 'btn', { pin: P.S });
      else { const pb = new PB([RAIL5_X, sock[P.S + 'V'][1]]); pb.L(sock[P.S + 'V']); pb.W(W.V); mp([[80, 32], [124, 32], [124, 14], [6, 14]]).forEach(q => pb.L(q)); pb.R(W.S); add(pb, 'btn', { pin: P.S }); }
    } else if (k === 'dht') {
      add(powerPath(P.S, 'V', [[60, 32], [60, 50], [6, 50]], 'G'), 'power', { pin: P.S, base: .4 });
      const pb = new PB(M(it.sp.pins.S)); pb.R(W.S); add(pb, 'power', { pin: P.S, base: .3 });
    } else if (k === 'l298n') {
      for (const [q, p] of Object.entries(P)) { const pb = new PB(sock[p + 'S']); pb.W(W[q]); add(pb, 'lamp', { pin: p }); }
    } else if (k === 'module' || k === 'lcd') {
      const f0 = Object.values(P)[0], a = it.sp.pins.VCC, g = it.sp.pins.GND;
      add(powerPath(f0, 'VCC', [[30, a[1]], [30, g[1]], g], 'GND'), 'power', { pin: f0, base: .4 });
      for (const [q, p] of Object.entries(P)) { const pb = new PB(sock[p + 'S']); pb.W(W[q]); add(pb, 'pulse', { pin: k === 'lcd' ? f0 : p }); }
    } else if (k === 'pot' || k === 'ldr' || k === 'sensor') {
      add(powerPath(P.S, 'V', [[40, 32], [100, 32], [120, 32], [120, 50], [6, 50]], 'G'), 'power', { pin: P.S, base: .4 });
      const pb = new PB(M(it.sp.pins.S)); pb.R(W.S); add(pb, 'analog', { pin: P.S });
    } else if (k === 'servo') {
      add(powerPath(P.S, 'V', [[28, 48], [28, 78], [6, 78]], 'G'), 'power', { pin: P.S, base: .5 });
      const pb = new PB(sock[P.S + 'S']); pb.W(W.S); add(pb, 'pulse', { pin: P.S });
    } else if (k === 'hcsr04') {
      add(powerPath(P.T, 'VCC', [[30, 18], [30, 96], [6, 96]], 'GND'), 'power', { pin: P.T, base: .4 });
      const a = new PB(sock[P.T + 'S']); a.W(W.T); add(a, 'pulse', { pin: P.T });
      const e = new PB(M(it.sp.pins.E)); e.R(W.E); add(e, 'echo', { pin: P.T });
    } else if (k === 'matrix') {
      add(powerPath(P.DIN, 'VCC', [[30, 20], [30, 56], [6, 56]], 'GND'), 'power', { pin: P.DIN, base: .4 });
      for (const r of ['DIN', 'CS', 'CLK']) { const pb = new PB(sock[P[r] + 'S']); pb.W(W[r]); add(pb, 'matrix', { pin: P.DIN }); }
    }
  }
  /* ---- état venant de la simulation ---- */
  update(f) {
    this.f = f;
    for (const [pin, cnt] of Object.entries(f.touch || {})) if (this.lastTouch[pin] !== cnt) { this.lastTouch[pin] = cnt; this.pulse[pin] = 1; }
    for (const m of f.mat || []) { const key = 'm' + m.din; if (this.lastTouch[key] !== m.act) { this.lastTouch[key] = m.act; this.pulse[m.din] = 1; } }
    this.updatePorts(); this.paintAll();
  }
  resetState() { this.f = null; this.pulse = {}; this.lastTouch = {}; this.updatePorts(); this.sig = {}; this.paintAll(); }
  lv(pin) { return this.f && this.f.lv[pin] != null ? this.f.lv[pin] : 0; }
  updatePorts() {
    if (!this.circ) return;
    for (const pin of this.circ.ports) {
      const t = this.svg && this.svg.querySelector('#lv' + pin); if (!t) continue;
      let v = this.lv(pin);
      if (this.f && (this.f.weak || []).includes(+pin) && v > 0 && v < .2) v = 1;
      if (v > .97) { t.textContent = '+  HAUT (5 V)'; t.setAttribute('fill', '#fde047'); }
      else if (v < .03) { t.textContent = '−  BAS (0 V)'; t.setAttribute('fill', '#94a3b8'); }
      else { t.textContent = '~  ' + Math.round(v * 100) + ' %'; t.setAttribute('fill', '#fdba74'); }
    }
  }
  compState(c) {
    const f = this.f || { lv: {}, tone: {}, servo: {}, mat: [] }, P = c.pins, k = c.kind, st = { hl: this.hlSet.has(c.id) };
    if (k === 'led' || k === 'relay') st.lvl = f.lv[P.S] || 0;
    else if (k === 'buzzer') { st.tone = f.tone[P.S] || 0; st.lvl = f.lv[P.S] || 0; st.ph = Math.floor(this.phase * 14); }
    else if (k === 'feux') st.lv = { ROUGE: f.lv[P.ROUGE] || 0, JAUNE: f.lv[P.JAUNE] || 0, VERT: f.lv[P.VERT] || 0 };
    else if (k === 'button') st.pressed = !!this.inputs.pressed[P.S];
    else if (k === 'pot' || k === 'ldr' || k === 'sensor') st.val = this.inputs.analog[P.S] != null ? this.inputs.analog[P.S] : 512;
    else if (k === 'dht') { st.t = this.inputs.temp; st.h = this.inputs.hum; }
    else if (k === 'lcd') { const x = (f.lcd || []).find(x => x.pin === P.SDA) || {}; st.rows = x.rows || ['', '']; st.on = !!x.on; }
    else if (k === 'l298n') {
      const l = q => P[q] == null ? null : f.lv[P[q]] || 0, sp = (a, b, e) => a == null ? 0 : ((a > .5) - ((b || 0) > .5)) * (e == null ? 1 : e);
      st.m = [sp(l('IN1'), l('IN2'), l('ENA')), sp(l('IN3'), l('IN4'), l('ENB'))]; st.ph = st.m.some(v => v) ? Math.floor(this.phase * 20) : 0; st.two = P.IN3 != null;
      this.rot = this.rot || {}; const R = this.rot[c.id] = this.rot[c.id] || [0, 0]; if (this.lastPh !== st.ph) { this.lastPh = st.ph; R[0] += st.m[0] * 14; R[1] += st.m[1] * 14; } st.r = R.map(Math.round);
    }
    else if (k === 'servo') st.angle = f.servo[P.S] != null ? f.servo[P.S] : 90;
    else if (k === 'hcsr04') { st.dist = Math.round(this.inputs.dist); st.pulse = (this.pulse[P.T] || 0) > .1; st.ph = Math.floor(this.phase * 14); }
    else if (k === 'matrix') { const m = (f.mat || []).find(m => m.din === P.DIN); st.rows = m ? m.rows : Array(8).fill(0); st.off = m ? m.off : true; st.inten = m ? m.inten : 0; }
    return st;
  }
  paintAll() {
    if (!this.svg) return;
    for (const it of this.items) {
      const st = this.compState(it.c), sg = JSON.stringify(st) + (this.dark ? 'd' : 'l');
      if (this.sig[it.c.id] === sg) continue;
      this.sig[it.c.id] = sg; it.dyn.innerHTML = this.drawComp(it.c, st, it.sp);
    }
  }
  flowInt(fl) {
    const f = this.f || { lv: {}, tone: {} }, c = this.circ.comps.find(x => x.id === fl.cid), P = c.pins;
    switch (fl.kind) {
      case 'out': return c.kind === 'buzzer' ? ((f.tone[P.S] || (f.lv[P.S] || 0) > .5) ? 1 : 0) : (f.lv[P.S] || 0);
      case 'lamp': return f.lv[fl.pin] || 0;
      case 'btn': return this.inputs.pressed[P.S] ? 1 : 0;
      case 'power': return fl.base;
      case 'analog': return (this.inputs.analog[P.S] != null ? this.inputs.analog[P.S] : 512) / 1023;
      case 'pulse': case 'matrix': return this.pulse[fl.pin] || 0;
      case 'echo': return (this.pulse[fl.pin] || 0) * (this.inputs.dist < 400 ? 1 : 0);
    } return 0;
  }
  anim(dt) {
    if (!this.svg) return;
    this.phase += dt;
    for (const k of Object.keys(this.pulse)) { this.pulse[k] *= Math.pow(.93, dt * 60); if (this.pulse[k] < .02) delete this.pulse[k]; }
    let h = '';
    for (const fl of this.flows) {
      const it = this.flowInt(fl); if (it < .04 || fl.len < 5) continue;
      const sp = 30 - 14 * Math.min(1, it); let d = (this.phase * (50 + 110 * it)) % sp;
      for (; d < fl.len; d += sp) { const q = fl.p.getPointAtLength(d); h += `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="3.3" fill="#fff0a0" stroke="rgba(255,226,122,.4)" stroke-width="5"/>`; }
    }
    this.flowlayer.innerHTML = h;
    this.paintAll();
  }
  /* ---- dessin des modules ---- */
  drawComp(c, st, sp) {
    const w = sp.w, h = sp.h, txt = 'var(--txt)';
    const pcb = col => `<rect x="12" y="0" width="${w - 12}" height="${h}" rx="9" fill="${col}" stroke="#05080c" stroke-width="1.6"/>`;
    const pads = () => Object.entries(sp.pins).map(([r, [x, y]]) => `<circle cx="${x}" cy="${y}" r="5" fill="#facc15" stroke="#8a6d1a"/><text x="${x + 10}" y="${y + 3.5}" fill="#e2f5ea" font-size="9" font-weight="700">${PADLAB[r] || r}</text>`).join('');
    const tr = (pts, col) => `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col || '#7fb89d'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    const zz = (x0, x1, y, t) => `<rect x="${x0}" y="${y - 5}" width="${x1 - x0}" height="10" rx="3" fill="#c08457" stroke="#e5c07b" stroke-width="1.4"/><text x="${(x0 + x1) / 2}" y="${y + 2.5}" text-anchor="middle" font-size="7" fill="#1b1b1b">${t}</text>`;
    let s = `<text x="14" y="-9" font-size="11" font-weight="700" fill="${txt}">${T.esc(c.label)}</text>`;
    if (st.hl) s += `<rect class="hlr" x="8" y="-4" width="${w - 4}" height="${h + 8}" rx="12" fill="none" stroke="#ffe27a" stroke-width="4"/>`;
    const k = c.kind;
    if (k === 'led') {
      const col = COLORS[c.color] || '#ffe14a', l = st.lvl, name = COLORS[c.color] ? c.color : 'jaune';
      s += pcb('#173f37') + pads() + tr([[6, 14], [40, 14]]) + tr([[90, 14], [120, 14], [120, 32], [134, 32]]) + tr([[162, 32], [172, 32], [172, 50], [6, 50]]) + zz(40, 90, 14, '220 Ω');
      if (l > .02) s += `<circle cx="148" cy="32" r="40" fill="url(#lg-${name})" opacity="${l}"/>`;
      s += `<circle cx="148" cy="32" r="14" fill="${mix(darken(col, .68), lighten(col, .25), l)}" stroke="#0a0a0a" stroke-width="1.5"/><path d="M${pt(148, 32, 9, -2.2).join(',')} A9 9 0 0 1 ${pt(148, 32, 9, -1).join(',')}" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.6"/>`;
    } else if (k === 'feux') {
      s += pcb('#1f3b2e') + pads() + tr([[6, 18], [172, 18], [172, 96]]);
      for (const [role, y, col, nm] of [['VERT', 44, '#2ee66b', 'vert'], ['JAUNE', 70, '#ffa31a', 'orange'], ['ROUGE', 96, '#ff3b3b', 'rouge']]) {
        const l = st.lv[role]; s += tr([[6, y], [40, y]]) + zz(40, 90, y, '220 Ω') + tr([[90, y], [121, y]]) + tr([[149, y], [172, y]]);
        if (l > .02) s += `<circle cx="135" cy="${y}" r="30" fill="url(#lg-${nm})" opacity="${l}"/>`;
        s += `<circle cx="135" cy="${y}" r="11" fill="${mix(darken(col, .68), lighten(col, .25), l)}" stroke="#0a0a0a" stroke-width="1.5"/>`;
      }
    } else if (k === 'relay') {
      const l = st.lvl;
      s += pcb('#3a2f55') + pads() + tr([[6, 14], [120, 14], [120, 32]]) + tr([[120, 32], [120, 50], [6, 50]]) + `<rect x="100" y="22" width="70" height="20" rx="5" fill="rgb(${60 + 190 * l | 0},${90 + 130 * l | 0},60)" stroke="#0a0a0a"/><text x="135" y="36" text-anchor="middle" fill="#fff" font-size="9" font-weight="700">${l > .5 ? 'SORTIE ON' : 'sortie off'}</text>`;
    } else if (k === 'button') {
      const pr = st.pressed;
      s += pcb('#1f3a5f') + pads() + (c.pullup ? tr([[6, 14], [80, 14], [80, 32]]) + tr([[124, 32], [124, 50], [6, 50]]) : tr([[6, 32], [80, 32]]) + tr([[124, 32], [124, 14], [6, 14]]));
      s += `<line x1="80" y1="32" x2="${pr ? 124 : 120}" y2="${pr ? 32 : 17}" stroke="#f1f5f9" stroke-width="3" stroke-linecap="round"/><rect x="140" y="12" width="40" height="40" rx="8" fill="#cbd5e1" stroke="#0a0a0a"/><circle cx="160" cy="32" r="${pr ? 9 : 12}" fill="${pr ? '#7f1d1d' : '#dc2626'}"/>`;
      s += `<text x="24" y="62" font-size="8" fill="#cfe3ff">${c.pullup ? 'rappel interne' : 'bouton + résistance'}</text>`;
    } else if (k === 'pot') {
      const a = (225 - st.val / 1023 * 270) * Math.PI / 180;
      s += pcb('#2b3a55') + pads() + tr([[6, 32], [40, 32]]) + tr([[100, 32], [120, 32], [120, 50], [6, 50]]) + zz(40, 100, 32, '10 kΩ') + tr([[6, 14], [150, 14], [150, 24]]);
      s += `<circle cx="150" cy="36" r="20" fill="#e2e8f0" stroke="#0a0a0a" stroke-width="1.5"/><line x1="150" y1="36" x2="${150 + 16 * Math.cos(a)}" y2="${36 - 16 * Math.sin(a)}" stroke="#dc2626" stroke-width="3.5" stroke-linecap="round"/>`;
    } else if (k === 'ldr' || k === 'sensor') {
      const v = st.val / 1023;
      s += pcb('#2b3a55') + pads() + tr([[6, 32], [40, 32]]) + tr([[100, 32], [120, 32], [120, 50], [6, 50]]) + zz(40, 100, 32, k === 'ldr' ? 'LDR' : '?') + tr([[6, 14], [150, 14], [150, 24]]);
      s += `<circle cx="150" cy="38" r="9" fill="rgba(255,220,80,${.16 + .78 * v})" stroke="rgba(255,220,80,${.35 + .6 * v})" stroke-width="2.2"/>`;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; s += `<line x1="${150 + 13 * Math.cos(a)}" y1="${38 + 13 * Math.sin(a)}" x2="${150 + 18 * Math.cos(a)}" y2="${38 + 18 * Math.sin(a)}" stroke="rgba(255,220,80,${.35 + .6 * v})" stroke-width="2"/>`; }
    } else if (k === 'buzzer') {
      s += pcb('#40302a') + pads() + tr([[6, 14], [148, 14], [148, 24]]) + tr([[148, 44], [148, 50], [6, 50]]) + `<circle cx="148" cy="34" r="17" fill="#111827" stroke="#0a0a0a" stroke-width="1.5"/><circle cx="148" cy="34" r="4" fill="#374151"/>`;
      if (st.tone || st.lvl > .5) for (let i = 0; i < 3; i++) { const r = 22 + ((st.ph + i * 7) % 21); s += `<path d="M${pt(148, 34, r, -.7).join(',')} A${r} ${r} 0 0 1 ${pt(148, 34, r, .7).join(',')}" fill="none" stroke="rgba(255,226,122,${Math.max(0, 1 - (r - 22) / 21)})" stroke-width="2"/>`; }
    } else if (k === 'servo') {
      const a = st.angle * Math.PI / 180;
      s += pcb('#202a3a') + pads() + tr([[6, 18], [100, 18], [100, 28]]) + tr([[6, 48], [28, 48], [28, 78], [6, 78]]);
      s += `<rect x="34" y="28" width="150" height="40" rx="6" fill="#2563eb" stroke="#0a0a0a" stroke-width="1.5"/><text x="40" y="42" fill="#dbeafe" font-size="10" font-weight="700">SERVO SG90</text>`;
      s += `<line x1="150" y1="48" x2="${150 + 44 * Math.cos(a)}" y2="${48 - 44 * Math.sin(a)}" stroke="#f8fafc" stroke-width="6" stroke-linecap="round"/><circle cx="150" cy="48" r="9" fill="#e5e7eb" stroke="#0a0a0a" stroke-width="1.5"/><text x="40" y="62" fill="#fde68a" font-size="11">${st.angle}°</text>`;
    } else if (k === 'hcsr04') {
      s += pcb('#1e3a8a') + pads() + tr([[6, 18], [30, 18], [30, 96], [6, 96]]) + tr([[6, 44], [72, 44]]) + tr([[6, 70], [50, 70], [50, 108], [180, 108], [180, 92]]);
      for (const cx of [100, 180]) s += `<circle cx="${cx}" cy="64" r="28" fill="#cbd5e1" stroke="#94a3b8" stroke-width="3"/><circle cx="${cx}" cy="64" r="17" fill="#64748b" stroke="#475569" stroke-width="2"/>`;
      if (st.pulse) for (let i = 0; i < 3; i++) { const r = 34 + ((st.ph + i * 9) % 27); s += `<path d="M${pt(100, 64, r, -.8).join(',')} A${r} ${r} 0 0 1 ${pt(100, 64, r, .8).join(',')}" fill="none" stroke="rgba(125,211,252,${Math.max(0, 1 - (r - 34) / 27)})" stroke-width="2"/>`; }
      s += `<text x="60" y="14" fill="#dbeafe" font-size="11">HC-SR04   ${st.dist} cm</text>`;
    } else if (k === 'dht') {
      s += pcb('#1d3557') + pads() + tr([[6, 32], [60, 32], [60, 50], [6, 50]]) + `<rect x="96" y="6" width="84" height="52" rx="6" fill="#3b82f6" stroke="#0a0a0a"/>` + [0, 1, 2, 3].map(i => `<line x1="104" x2="172" y1="${15 + i * 5}" y2="${15 + i * 5}" stroke="#1e3a8a" stroke-width="2"/>`).join('');
      s += `<text x="138" y="50" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">${st.t} °C · ${st.h} %</text>`;
    } else if (k === 'lcd') {
      s += pcb('#14532d') + pads(); const n = Math.max(...st.rows.map(x => x.length), 16), fs = Math.min(17, 190 / n / .62), lhh = st.rows.length > 2 ? 18 : 26;
      s += `<rect x="50" y="14" width="204" height="${st.rows.length * lhh + 18}" rx="5" fill="${st.on ? '#2f6fd6' : '#26344a'}" stroke="#02040a" stroke-width="2"/>`;
      st.rows.forEach((x, i) => { s += `<text x="58" y="${36 + i * lhh}" xml:space="preserve" style="white-space:pre" fill="${st.on ? '#eaf6ff' : '#4b5d78'}" font-family="Consolas,'Courier New',monospace" font-size="${fs}" font-weight="700">${T.esc(x)}</text>`; });
      if (!st.on) s += `<text x="58" y="${h - 8}" fill="#fca5a5" font-size="9.5">fond éteint : lcd.init() et lcd.backlight()</text>`;
    } else if (k === 'module') {
      s += pcb('#334155') + pads() + `<rect x="80" y="14" width="${w - 96}" height="${h - 28}" rx="6" fill="#0f172a" stroke="#64748b"/><text x="${80 + (w - 96) / 2}" y="${h / 2 + 4}" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-weight="700">module</text>`;
    } else if (k === 'l298n') {
      s += pcb('#7f1d1d') + pads() + `<rect x="62" y="${h / 2 - 22}" width="44" height="44" rx="4" fill="#111827" stroke="#0a0a0a"/><text x="84" y="${h / 2 + 4}" text-anchor="middle" fill="#e5e7eb" font-size="10" font-weight="700">L298N</text>`;
      const wh = (cx, cy, v, rot, nm) => { let o = `<circle cx="${cx}" cy="${cy}" r="24" fill="#1f2937" stroke="${v ? '#fde047' : '#64748b'}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="7" fill="#facc15"/>`; for (let i = 0; i < 3; i++) { const a = (rot + i * 120) * Math.PI / 180; o += `<line x1="${cx}" y1="${cy}" x2="${cx + 20 * Math.cos(a)}" y2="${cy + 20 * Math.sin(a)}" stroke="#facc15" stroke-width="3.5"/>`; } return o + `<text x="${cx}" y="${cy + 38}" text-anchor="middle" fill="#fee2e2" font-size="9.5" font-weight="700">${nm} ${v ? (v > 0 ? '▲ ' : '▼ ') + Math.round(Math.abs(v) * 100) + ' %' : 'arrêt'}</text>`; };
      if (st.two) s += wh(145, h / 2 - 8, st.m[0], st.r[0], 'A') + wh(212, h / 2 - 8, st.m[1], st.r[1], 'B'); else s += wh(180, h / 2 - 8, st.m[0], st.r[0], 'A');
    } else if (k === 'matrix') {
      s += pcb('#14213d') + pads();
      for (const p of [[[6, 20], [30, 20], [30, 56], [6, 56]], [[6, 92], [56, 92]], [[6, 128], [56, 128]], [[6, 164], [56, 164]]]) s += tr(p);
      s += `<text x="64" y="26" fill="#9db4d6" font-size="10" font-weight="700">MAX7219  8×8</text><rect x="58" y="32" width="142" height="142" rx="5" fill="#05070d" stroke="#02040a" stroke-width="1.5"/>`;
      const kk = .45 + .55 * st.inten / 15;
      for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) {
        const on = ((st.rows[r] >> (7 - q)) & 1) && !st.off, cx = 58 + 9 + 17.5 * q, cy = 32 + 9 + 17.5 * r;
        if (on) s += `<circle cx="${cx}" cy="${cy}" r="11" fill="url(#mglow)" opacity="${kk}"/><circle cx="${cx}" cy="${cy}" r="5.5" fill="rgb(255,${90 + 100 * kk | 0},${80 + 60 * kk | 0})"/>`;
        else s += `<circle cx="${cx}" cy="${cy}" r="4.5" fill="#3a1111"/>`;
      }
      if (st.off) s += `<text x="64" y="190" fill="#fca5a5" font-size="10">écran éteint (shutdown)</text>`;
    } else s += pcb('#334155') + pads();
    return s;
  }
};
function hex2(c) { return [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16)); }
function toHex(a) { return '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
function lighten(c, k) { return toHex(hex2(c).map(v => k >= 0 ? v + (255 - v) * k : v * (1 + k))); }
function darken(c, k) { return toHex(hex2(c).map(v => v * (1 - k))); }
function mix(a, b, t) { const x = hex2(a), y = hex2(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); }
function lum(c) { const [r, g, b] = c.length === 7 ? hex2(c) : [255, 255, 255]; return (Math.max(r, g, b) + Math.min(r, g, b)) / 510 * 100; }

/* ───────────────────────── PILOTAGE DE LA SIMULATION ───────────────────────── */
T.SimCtl = class {
  constructor(o) { this.o = o; this.sid = Math.random().toString(36).slice(2); this.q = []; this.playing = false; this.speed = 1; this.busy = false; this.tok = 0; this.ready = false; this.ended = false;
    setInterval(() => this.tick(), 20); }
  inputs() { return this.o.inputs(); }
  async open(code, board) {
    this.code = code; this.board = board; this.q = []; this.tok++; this.ended = false;
    const r = await T.api('/api/sim', { op: 'new', sid: this.sid, code, board, inputs: this.inputs() });
    this.ready = !!r.ok;
    if (!r.ok) { this.o.onError && this.o.onError(r.error, r.line); return false; }
    this.o.onFrame(r.frames[0], true); return true;
  }
  async reset() { this.playing = false; this.o.onPlay && this.o.onPlay(false); return this.open(this.code, this.board); }
  async step() {
    this.playing = false; this.o.onPlay && this.o.onPlay(false); this.q = []; this.tok++;
    if (!this.ready || this.ended) { if (!(await this.open(this.code, this.board))) return; }
    const r = await T.api('/api/sim', { op: 'step', sid: this.sid, inputs: this.inputs() });
    if (r.frames) { this.o.onFrame(r.frames[0]); if (r.frames[0].done || r.frames[0].err) this.ended = true; }
  }
  async play() {
    if (!this.ready || this.ended) { if (!(await this.open(this.code, this.board))) return; }
    this.playing = true; this.o.onPlay && this.o.onPlay(true); this.fetch();
  }
  pause() { this.playing = false; this.q = []; this.tok++; this.o.onPlay && this.o.onPlay(false); }
  flush() { if (this.playing) { this.q = []; this.tok++; this.busy = false; this.fetch(); } }
  async fetch() {
    if (this.busy || !this.playing) return;
    this.busy = true; const tok = this.tok;
    try {
      const r = await T.api('/api/sim', { op: 'advance', sid: this.sid, ms: 200 * this.speed, frames: 10, inputs: this.inputs() });
      if (tok === this.tok && r.frames) this.q.push(...r.frames);
    } catch (e) { /* réseau */ }
    this.busy = false;
  }
  tick() {
    if (!this.playing) return;
    if (performance.now() < (this.hold || 0)) return;
    if (this.q.length) {
      const f = this.q.shift(); this.o.onFrame(f);
      if (f.ln) this.hold = performance.now() + Math.max(40, 450 / this.speed);   // la ligne exécutée reste visible
      if (f.done || f.err) { this.playing = false; this.ended = true; this.q = []; this.o.onPlay && this.o.onPlay(false); return; }
    }
    if (this.q.length < 12) this.fetch();
  }
  close() { try { navigator.sendBeacon('/api/sim', new Blob([JSON.stringify({ op: 'close', sid: this.sid })], { type: 'application/json' })); } catch (e) { } }
};

/* ───────────────────────── Coloration C++ ───────────────────────── */
const KW1 = new Set('if else for while do switch case break continue return default const static volatile unsigned signed long short struct class public private new delete void typedef enum sizeof'.split(' '));
const KW2 = new Set('int byte char bool boolean float double word String size_t uint8_t uint16_t uint32_t int8_t int16_t int32_t Servo LedControl DHT LiquidCrystal_I2C NewPing'.split(' '));
const KW3 = new Set('init backlight setCursor clear readTemperature readHumidity ping_cm pinMode digitalWrite digitalRead analogRead analogWrite delay delayMicroseconds millis micros tone noTone pulseIn map constrain abs min max random randomSeed sqrt pow Serial begin print println available read write attach detach setup loop setRow setLed setColumn clearDisplay shutdown setIntensity'.split(' '));
const KW4 = new Set('HIGH LOW OUTPUT INPUT INPUT_PULLUP true false LED_BUILTIN A0 A1 A2 A3 A4 A5 A6 A7 PI'.split(' '));
T.highlight = function (text) {
  const lines = text.split('\n'), out = []; let inC = false;
  for (const ln of lines) {
    let h = '', i = 0; const n = ln.length;
    while (i < n) {
      if (inC) { const e = ln.indexOf('*/', i); if (e < 0) { h += `<span class="cm">${T.esc(ln.slice(i))}</span>`; i = n; } else { h += `<span class="cm">${T.esc(ln.slice(i, e + 2))}</span>`; i = e + 2; inC = false; } continue; }
      const ch = ln[i];
      if (ch === '/' && ln[i + 1] === '/') { h += `<span class="cm">${T.esc(ln.slice(i))}</span>`; i = n; }
      else if (ch === '/' && ln[i + 1] === '*') { inC = true; }
      else if (ch === '"' || ch === "'") { let j = i + 1; while (j < n && ln[j] !== ch) { if (ln[j] === '\\') j++; j++; } h += `<span class="st">${T.esc(ln.slice(i, j + 1))}</span>`; i = j + 1; }
      else if (ch === '#') { h += `<span class="pp">${T.esc(ln.slice(i))}</span>`; i = n; }
      else if (/[0-9]/.test(ch)) { const m = /^(0x[0-9a-fA-F]+|0b[01]+|\d+\.?\d*)/.exec(ln.slice(i)); h += `<span class="nu">${T.esc(m[0])}</span>`; i += m[0].length; }
      else if (/[A-Za-z_]/.test(ch)) { const m = /^[A-Za-z_]\w*/.exec(ln.slice(i))[0]; const c = KW1.has(m) ? 'k1' : KW2.has(m) ? 'k2' : KW3.has(m) ? 'k3' : KW4.has(m) ? 'nu' : ''; h += c ? `<span class="${c}">${m}</span>` : m; i += m.length; }
      else { h += T.esc(ch); i++; }
    }
    out.push(h);
  }
  return out;
};
})();
