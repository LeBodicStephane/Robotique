/* NIJAL solo : un mini-serveur local (localStorage) à la place du serveur Python.
   Il répond aux mêmes requêtes /api/* que le vrai serveur, ce qui laisse tout le reste du code intact. */
'use strict';
window.SOLO = true;
(() => {
  const K_ACC = 'nijal-solo:comptes', K_REC = 'nijal-solo:records', K_SHOW = 'nijal-solo:spectacle';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const COLORS = ['#ff8a1e', '#24e6ff', '#ff4fd0', '#2bff7a', '#ffe433', '#b455ff', '#ff5470', '#5aa0ff'];
  const unlockAll = /debloque/.test(location.hash);
  let user = null, seq = 1, R = null;
  const SHOW = Object.assign({ n: 12, duration: 45 }, load(K_SHOW, {}));
  const showInfo = () => ({ n: SHOW.n, duration: SHOW.duration, storyboard: '', nums: [1] });
  window.SOLO = { show: showInfo, setShow(n, d) { SHOW.n = n; SHOW.duration = d; store(K_SHOW, SHOW); return showInfo(); }, aide: window.SOLO_AIDE || '' };
  const ctl = () => {
    const rec = load(K_REC, {}), records = {};
    for (const [i, r] of Object.entries(rec)) records[i] = { name: r.name, t: r.t };
    return { freeze: false, unlockAll, noExamples: false, only: null, msg: null, force: null, salons: true, showSimple: false, wipes: 0, show: showInfo(), records,
      comp: { id: 0, phase: 'idle', duration: 30, levels: [1, 2], hints: false, startAt: 0, endAt: 0 }, fast: false };
  };
  class Err extends Error { constructor(m, s = 400) { super(m); this.s = s; } }
  const newRace = (b) => ({ id: seq++, phase: 'grid', circuit: ['ovale', 'broceliande', 'port', 'neon', 'montagnes'].includes(b.circuit) ? b.circuit : 'ovale',
    laps: Math.max(1, Math.min(5, +b.laps || 2)), mode: String(b.mode || 'libre').slice(0, 8), bots: Math.max(0, Math.min(4, +b.bots || 0)), botLevel: Math.max(0, Math.min(2, +b.botLevel || 0)),
    brevet: false, delire: !!b.delire, startAt: 0, results: [], ev: [], evn: 0, p: { gate: 0, finish: null, fx: null }, endAt: 0 });
  function finish(Rc) {
    if (Rc.phase === 'finished') return; Rc.phase = 'finished'; Rc.endAt = Date.now();
    const res = [];
    if (Rc.startAt && Date.now() > Rc.startAt && (Rc.p.gate > 0 || Rc.p.finish !== null)) res.push({ name: user.nom, finish: Rc.p.finish, gate: Rc.p.gate, pts: 0, me: true });
    try { botTracks(Rc).forEach((b, i) => { if (b.finish !== null && b.finish !== undefined) res.push({ name: BOT_NAMES[i], finish: b.finish, gate: 0, pts: 0 }); }); } catch (e) { }
    res.sort((a, b) => (a.finish !== null ? 0 : 1) - (b.finish !== null ? 0 : 1) || (a.finish - b.finish) || (b.gate - a.gate));
    Rc.results = res.map(({ me, ...x }) => x);
  }
  const tick = Rc => { if (!Rc || Rc.phase !== 'running' || Date.now() < Rc.startAt) return; if (Rc.p.finish !== null || Date.now() - Rc.startAt > 600000) finish(Rc); };
  const KINDS = ['tir', 'missile', 'crachin', 'touche', 'parti'];
  function events(Rc, evs) {
    if (!Rc.delire || Rc.phase !== 'running' || !Array.isArray(evs)) return;
    for (const e of evs.slice(0, 10)) { if (!e || !KINDS.includes(e.k)) continue; const o = {}; for (const [a, v] of Object.entries(e)) if ((typeof v === 'number' || (typeof v === 'string' && v.length <= 200)) && a !== 'n' && a !== 'by') o[a] = v; o.n = ++Rc.evn; o.by = 'me'; Rc.ev.push(o); }
    if (Rc.ev.length > 600) Rc.ev.splice(0, 200);
  }
  function pub(Rc, after) {
    if (!Rc) return null;
    const r = {}; for (const x of ['id', 'phase', 'circuit', 'laps', 'mode', 'startAt', 'bots', 'botLevel', 'brevet', 'results', 'delire']) r[x] = Rc[x];
    Object.assign(r, { salon: true, ownerName: user.nom, pilots: [], names: [user.nom], count: 1, me: 0, meKey: 'me', isOwner: true });
    if (Rc.delire && after !== undefined) r.ev = Rc.ev.filter(e => e.n > after).slice(0, 80);
    return r;
  }
  function login(b) {
    const nom = String(b.nom || '').replace(/[^\p{L}\p{N} \-_'&+.]/gu, '').trim().replace(/\s+/g, ' ').slice(0, 16), code = String(b.code || '');
    if (!nom || !/^\d{4}$/.test(code)) throw new Err('Prénom et code à 4 chiffres obligatoires.');
    const acc = load(K_ACC, {}), k = nom.toLowerCase();
    if (!acc[k]) acc[k] = { nom, code, save: null, color: COLORS[Object.keys(acc).length % COLORS.length] };
    else if (acc[k].code !== code) throw new Err('Le nom « ' + acc[k].nom + ' » existe déjà avec un autre code.');
    store(K_ACC, acc); user = acc[k]; user.k = k; R = null;
    return { tk: 'solo', nom: user.nom, save: user.save, color: user.color, ctl: ctl() };
  }
  function sync(b) {
    if (!user) throw new Err('Reconnecte-toi.', 401);
    if (b.save && typeof b.save === 'object') { const acc = load(K_ACC, {}); if (acc[user.k]) { acc[user.k].save = b.save; user.save = b.save; store(K_ACC, acc); } }
    const rec = b.record;
    if (rec && typeof rec.t === 'number' && rec.t > 5) { const all = load(K_REC, {}), id = String(rec.circuit).slice(0, 20); if (!all[id] || rec.t < all[id].t) { all[id] = { name: user.nom, t: rec.t, ghost: (rec.ghost || []).slice(0, 4000), mode: String(rec.mode).slice(0, 10) }; store(K_REC, all); } }
    if (R) {
      const r = b.race;
      if (r && r.id === R.id && R.phase !== 'finished') { R.p.gate = r.gate | 0; R.p.fx = r.fx || null; if (r.finish !== null && r.finish !== undefined && R.p.finish === null) R.p.finish = +r.finish; events(R, r.ev); }
      tick(R);
    }
    return { now: Date.now(), ctl: ctl(), race: pub(R, b.evAfter | 0), salons: [] };
  }
  function salon(b) {
    if (!user) throw new Err('Reconnecte-toi.', 401);
    const c = b.cmd;
    if (c === 'leave') { R = null; return { ok: true }; }
    if (c === 'create') { R = newRace(b); return { ok: true }; }
    if (c === 'join') throw new Err('Pas d’autres pilotes en version solo : crée ta course !');
    if (!R) throw new Err('Aucune course.');
    if (c === 'go' && R.phase === 'grid') { R.phase = 'running'; R.startAt = Date.now() + 6000; }
    else if (c === 'again' && R.phase === 'finished') { const o = R; R = newRace(o); }
    return { ok: true };
  }
  const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (path, opt) => {
    path = String(path);
    if (!path.startsWith('/api/')) throw new Error('hors ligne : ' + path);
    try {
      const b = opt && opt.body ? JSON.parse(opt.body) : {};
      if (path === '/api/login') return reply(login(b));
      if (path === '/api/sync') return reply(sync(b));
      if (path === '/api/salon') return reply(salon(b));
      if (path === '/api/ghost') return reply(load(K_REC, {})[String(b.circuit)] || {});
      return reply({ error: 'inconnu' }, 404);
    } catch (e) { return reply({ error: e.message }, e.s || 400); }
  };
  /* retouches de l'interface pour la version solo */
  addEventListener('DOMContentLoaded', () => {
    document.title = 'NIJAL solo — drone FPV';
    const lg = document.querySelector('header .logo small'); if (lg) lg.textContent = 'DRONE FPV VIRTUEL · SOLO';
    const a = document.querySelector('header a[href="/aide"]'); if (a && window.SOLO.aide) { a.href = URL.createObjectURL(new Blob([window.SOLO.aide], { type: 'text/html' })); }
    const p = document.querySelector('#login .panel .dim'); if (p) p.textContent = 'Version solo : tout reste sur cet ordinateur';
  });
})();
