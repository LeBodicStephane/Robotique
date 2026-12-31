/* commun aux pages élève, prof et TNI */
const { S, M, R, Au, Bl, I } = window.NJ;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => t === null || t === undefined ? '—' : (t >= 60 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0') : t.toFixed(1) + ' s');
async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) { const e = new Error(j.error || r.status); e.status = r.status; throw e; } return j;
}
const clock = { off: 0, rtt: 1e9, age: 0, upd(sn, t0, t1) { const rtt = t1 - t0; if (rtt <= this.rtt * 1.4 || ++this.age > 60) { const o = sn - (t0 + t1) / 2; this.off = this.age > 60 || this.rtt > 1e8 ? o : this.off * .7 + o * .3; this.rtt = rtt; this.age = 0; } }, now() { return Date.now() + this.off; } };
function toast(msg, ms = 3500, cls = '') { let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); } const d = document.createElement('div'); d.className = 'toast ' + cls; d.textContent = msg; box.appendChild(d); setTimeout(() => d.remove(), ms); }
function worldFrom(k) {
  if (!k) return null;
  if (k.t === 'm' && M.MISSION[k.id]) return M.missionWorld(k.id, k.seed);
  if (k.t === 'g') return M.gameWorld(k.id, k.seed || 1);
  if (k.t === 'c') return S.circuitWorld(k.id, k.laps);
  if (k.t === 'show') return S.showWorld();
  return M.gameWorld('libre', 1);
}
const worldKey = k => k ? [k.t, k.id, k.seed, k.laps].join(':') : '';
/* --- course --- */
function distNext(w, p) { if (!w.gates.length) return 0; const g = w.gates[p.gate % w.gates.length]; return Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z); }
function rankPilots(w, list) {
  return list.sort((a, b) => {
    const fa = a.finish != null, fb = b.finish != null;
    if (fa || fb) return fa && fb ? a.finish - b.finish : fa ? -1 : 1;
    return (b.gate - a.gate) || (distNext(w, a) - distNext(w, b));
  });
}
const BOT_NAMES = ['🤖 Goéland', '🤖 Mouette', '🤖 Cormoran', '🤖 Macareux', '🤖 Sterne', '🤖 Fou de Bassan'];
const BOT_SKINS = ['canard', 'requin', 'abeille', 'soucoupe', 'homard', 'dragon'];
const BOT_COL = ['#c9d4e8', '#ffd21e', '#7dffb0', '#ff9ad5', '#9fa8ff', '#ffab70'];
const botCache = new Map();
function botTracks(race) {
  const key = [race.id, race.circuit, race.laps, race.bots, race.botLevel].join(':');
  if (!botCache.has(key)) { const w = S.circuitWorld(race.circuit, race.laps); botCache.set(key, Array.from({ length: race.bots }, (_, i) => S.botTrack(w, race.botLevel, i + 1 + race.id % 50))); }
  return botCache.get(key);
}
function botsAt(race, t) {
  return botTracks(race).map((b, i) => {
    /* position calculée entre deux pas du pilote automatique : vol parfaitement continu */
    const F = Math.max(0, Math.min(b.out.length - 1, t / S.DT)), f = Math.floor(F), k = F - f, q0 = b.out[f], q1 = b.out[Math.min(b.out.length - 1, f + 1)], prev = b.out[Math.max(0, f - 2)];
    const q = [q0[0] + (q1[0] - q0[0]) * k, q0[1] + (q1[1] - q0[1]) * k, q0[2] + (q1[2] - q0[2]) * k, lerpA(q0[3], q1[3], k), q0[4]];
    const dn = Math.max(.5, F - Math.max(0, f - 2)) * S.DT, vx = (q[0] - prev[0]) / dn, vz = (q[2] - prev[2]) / dn, a = S.fwd(q[3]), trn = S.normA(q1[3] - prev[3]);
    /* après l'arrivée, chaque pilote automatique va se garer en l'air, à l'écart des autres */
    const park = b.finish !== null && t > b.finish ? Math.min(1, (t - b.finish) / 2) : 0, side = S.rgt(q[3]), off = (i - (race.bots - 1) / 2) * 2.2 * park;
    return { id: 'bot' + i, bot: true, name: BOT_NAMES[i], color: BOT_COL[i], x: q[0] + side.x * off, y: q[1] + park * 4, z: q[2] + side.z * off, h: q[3], pitch: Math.max(-25, Math.min(25, (vx * a.x + vz * a.z) * 2)), roll: Math.max(-32, Math.min(32, trn * 4)), vx, vy: 0, vz, gate: t <= 0 ? 0 : q[4], finish: b.finish !== null && t >= b.finish ? b.finish : null, led: BOT_COL[i], flying: true, skin: race.delire ? BOT_SKINS[i] : undefined };
  });
}
/* interpolation des drones reçus du réseau */
class Smooth {
  constructor() { this.m = new Map(); }
  push(id, o) { const e = this.m.get(id); if (!e) this.m.set(id, { cur: { ...o }, tgt: o, at: performance.now() }); else { e.tgt = o; e.at = performance.now(); } }
  get(id, dt) {
    const e = this.m.get(id); if (!e) return null; const c = e.cur, t = e.tgt, age = Math.min(.25, (performance.now() - e.at) / 1000), k = 1 - Math.exp(-11 * dt);
    for (const a of ['x', 'y', 'z']) c[a] += (t[a] + (t['v' + a] || 0) * age - c[a]) * k;
    c.h += S.normA(t.h - c.h) * k; c.pitch = lerpA(c.pitch || 0, t.pitch || 0, k); c.roll = lerpA(c.roll || 0, t.roll || 0, k); c.led = t.led; c.vx = t.vx; c.vy = t.vy; c.vz = t.vz;
    /* seules la position et l'orientation sont lissées : tout le reste (portes, arrivée, objets) vient du dernier message */
    return { ...t, x: c.x, y: c.y, z: c.z, h: c.h, pitch: c.pitch, roll: c.roll };
  }
}
const lerpA = (a, b, k) => a + S.normA(b - a) * k;
const unpack = a => ({ x: a[0], y: a[1], z: a[2], h: a[3], pitch: a[4], roll: a[5], flip: a[6] || 0, vx: a[7] || 0, vy: a[8] || 0, vz: a[9] || 0 });
const pack = d => [d.x, d.y, d.z, d.h, d.pitch, d.roll, d.flip || 0, d.vx || 0, d.vy || 0, d.vz || 0].map(v => Math.round(v * 100) / 100);
function targetInfo(w, d, g, label) { return { angle: S.normA(S.headingTo(d.x, d.z, g.x, g.z) - d.h), dist: Math.hypot(g.x - d.x, g.z - d.z), up: g.y - d.y, label }; }
/* petite carte vue de dessus */
function miniMap(g, x, y, s, w, drones, nextGate) {
  const k = s / (2 * (w.size + 3)), X = v => x + s / 2 + v * k, Y = v => y + s / 2 + v * k;
  g.fillStyle = 'rgba(5,10,28,.72)'; g.fillRect(x, y, s, s); g.strokeStyle = '#2a4590'; g.lineWidth = 1; g.strokeRect(x, y, s, s);
  g.fillStyle = 'rgba(150,170,200,.35)';
  for (const c of w.cyls) { g.beginPath(); g.arc(X(c.x), Y(c.z), Math.max(1, c.r * k), 0, 7); g.fill(); }
  for (const b of w.boxes) g.fillRect(X(b.x - b.w / 2), Y(b.z - b.d / 2), Math.max(1, b.w * k), Math.max(1, b.d * k));
  for (const p of w.pads) { g.fillStyle = p.type === 'land' ? '#2bff7a' : p.type === 'drop' ? '#ff8a1e' : '#fff'; g.fillRect(X(p.x) - 3, Y(p.z) - 3, 6, 6); }
  w.gates.forEach((q, i) => { const r = S.rgt(q.h), nx = nextGate !== undefined && i === nextGate % w.gates.length; g.strokeStyle = nx ? '#2bff7a' : '#24e6ff'; g.lineWidth = nx ? 4 : 2; g.beginPath(); g.moveTo(X(q.x - r.x * q.r), Y(q.z - r.z * q.r)); g.lineTo(X(q.x + r.x * q.r), Y(q.z + r.z * q.r)); g.stroke(); });
  for (const d of drones) { const a = S.fwd(d.h), r = S.rgt(d.h), px = X(d.x), py = Y(d.z), n = d.me ? 8 : 5; g.fillStyle = d.color || '#ff8a1e'; g.beginPath(); g.moveTo(px + a.x * n, py + a.z * n); g.lineTo(px - a.x * n * .7 + r.x * n * .6, py - a.z * n * .7 + r.z * n * .6); g.lineTo(px - a.x * n * .7 - r.x * n * .6, py - a.z * n * .7 - r.z * n * .6); g.fill(); }
}
/* lecture d'un spectacle simulé */
const showFrame = R.showFrame;
