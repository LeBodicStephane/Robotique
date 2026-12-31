'use strict';
let PIN = ''; try { PIN = sessionStorage.getItem('nijal:pin') || ''; } catch (e) { }
let DATA = null, view = 'accueil';
const canvas = $('#c'), over = $('#o'), rend = R.makeRenderer(canvas);
async function papi(path, body = {}) {
  try { return await api(path, { ...body, pin: PIN }); }
  catch (e) { if (e.status === 403) { const p = prompt('Code PIN professeur :'); if (p === null) throw e; PIN = p.trim(); try { sessionStorage.setItem('nijal:pin', PIN); } catch (x) { } return papi(path, body); } throw e; }
}
const RC = { id: 0, w: null, view: null, smooth: new Smooth(), cam: new R.Cam('chase'), camMode: 0, sw: 0, who: 0, seen: new Map(), cams: [new R.Cam('chase'), new R.Cam('fpv'), new R.Cam('fpv'), new R.Cam('fpv')], last: null };
const SH = { id: 0, loading: 0, sim: null, view: null, cam: new R.Cam('public'), mode: 0, prev: -1, drones: [], music: false, kind: 'troupe', items: [], curK: -1, localT: 0, musicK: -1 };
const D_INTRO = 5, D_OUTRO = 3;
function itemSim(it) { if (!it.sim) it.sim = S.simulateShow(Array.from({ length: it.n }, () => it.prog || M.SHOWS.ligne.prog()), it.duration); return it.sim; }
function determine(d) {
  const v = d.tv.view; if (v !== 'auto') return v;
  if (d.race) return 'course'; if (d.comp && d.comp.phase !== 'idle') return 'defis'; if (d.show.phase !== 'idle') return 'spectacle'; return 'accueil';
}
window.addEventListener('keydown', e => {
  if (e.code === 'KeyF') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
  if (e.code === 'KeyC') { RC.camMode = (RC.camMode + 1) % 4; SH.mode = (SH.mode + 1) % 5; SH.cam.pos = null; }
  if (e.code === 'KeyS') toggleSound();
});
function toggleSound() { Au.soundOn(!Au.isSound()); SH.music = false; toast(Au.isSound() ? '🔊 Son activé' : '🔇 Son coupé', 1500); }
window.addEventListener('pointerdown', () => { if (!Au.isSound()) toggleSound(); }, { once: true });
async function poll() {
  const t0 = Date.now();
  try {
    DATA = await papi('/api/tv', { evAfter: RC.del ? RC.del.after : 0 }); clock.upd(DATA.now, t0, Date.now()); view = determine(DATA);
    if (DATA.students) pushTele(DATA.students.filter(s => s.key));
    if (DATA.race) {
      if (RC.id !== DATA.race.id) { RC.id = DATA.race.id; if (RC.view) RC.view.dispose(); RC.w = S.circuitWorld(DATA.race.circuit, DATA.race.laps); RC.view = new R.WorldView(RC.w); RC.view.drone.visible = false; RC.view.noMe = true; RC.smooth = new Smooth(); RC.seen = new Map(); RC.lastBip = null; RC.del = DATA.race.delire ? new I.Delire(RC.w) : null; RC.boxes = RC.del ? I.itemBoxes(RC.w).map(b => ({ ...b, on: true })) : []; }
      for (const p of DATA.race.pilots) RC.smooth.push(p.id, { id: p.id, name: p.name, color: p.color, led: p.color, gate: p.gate, finish: p.finish, fx: p.fx, skin: p.skin, flying: true, ...unpack(p.d) });
      if (RC.del && DATA.race.ev) RC.del.ingest(DATA.race.ev, k => (DATA.race.pilots.find(p => p.id === k) || { name: '?' }).name, clock.now());
    }
    const sh = DATA.show;
    if (sh.phase !== 'idle' && sh.id !== SH.id && SH.loading !== sh.id) {
      SH.loading = sh.id; const d = await papi('/api/show/data');
      SH.kind = d.mode === 'defile' ? 'defile' : 'troupe'; SH.curK = -1; SH.musicK = -1;
      if (SH.kind === 'defile') {
        SH.items = d.queue.map(q => ({ ...q, sim: null })); SH.drones = []; SH.sim = SH.items.length ? itemSim(SH.items[0]) : null;
        SH.items.slice(1).forEach((it, i) => setTimeout(() => { try { itemSim(it); } catch (e) { } }, 400 + i * 250));
      } else { SH.items = []; SH.sim = S.simulateShow(d.drones.map(x => x.prog || M.SHOWS.ligne.prog()), d.duration); SH.drones = d.drones; }
      SH.id = d.id; SH.prev = -1;
      if (SH.view) SH.view.dispose(); SH.view = new R.WorldView(S.showWorld()); SH.view.drone.visible = false;
    }
    panels();
  } catch (e) { $('#tip').textContent = '⚠ serveur injoignable'; }
  setTimeout(poll, view === 'course' && DATA?.race?.phase === 'running' ? 90 : view === 'eleve' ? 180 : 600);
}
function panels() {
  $('#home').classList.toggle('hidden', view !== 'accueil');
  $('#defis').classList.toggle('hidden', view !== 'defis');
  $('#board').classList.toggle('hidden', view !== 'course' || !DATA.race);
  $('#title').classList.toggle('hidden', view === 'accueil' || view === 'mur' || view === 'defis');
  if (view !== 'course') $('#podium').classList.add('hidden');
  if (view !== 'course' && view !== 'spectacle') $('#banner').innerHTML = '';
  if (view === 'accueil') {
    $('#hUrl').textContent = '👉 ' + DATA.urls[0];
    $('#hPilots').innerHTML = DATA.students.map(s => `<span style="border-color:${s.color};color:${s.color}">${esc(s.nom)}</span>`).join('') || '<i class="dim">En attente des pilotes…</i>';
    $('#hChamp').innerHTML = DATA.champ.length ? '<ol>' + DATA.champ.slice(0, 6).map(c => `<li>${esc(c[0])} — ${c[1]} pts</li>`).join('') + '</ol>' : 'La première course lancera le championnat.';
    $('#hRec').innerHTML = Object.entries(S.CIRCUITS).map(([k, c]) => `<div>${c.nom} : ${DATA.records[k] ? '<b>' + fmt(DATA.records[k].t) + '</b> ' + esc(DATA.records[k].name) : '—'}</div>`).join('');
  }
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now; const t = now / 1000;
  if (!DATA || !R.fit(rend, canvas)) return;
  const W = canvas.clientWidth, H = canvas.clientHeight; if (over.width !== W || over.height !== H) { over.width = W; over.height = H; }
  const g = over.getContext('2d'); g.clearRect(0, 0, W, H);
  rend.setScissorTest(false); rend.setViewport(0, 0, W, H); rend.setClearColor(0x050818); rend.clear();
  if (view === 'defis') drawDefis();
  if (view === 'course') drawRace(g, W, H, dt, t);
  else if (view === 'spectacle') drawShow(g, W, H, dt, t);
  else if (view === 'mur') drawWall(g, W, H, dt, t);
  else if (view === 'eleve') drawFocus(g, W, H, dt, t);
  if (view !== 'spectacle' && SH.music) { Au.music(false); SH.music = false; }
}
function drawRace(g, W, H, dt, t) {
  const rc = DATA.race; if (!rc || !RC.w) { $('#title').textContent = 'Pas de course en cours'; return; }
  const w = RC.w, rt = rc.startAt ? (clock.now() - rc.startAt) / 1000 : -99;
  const humans = rc.pilots.map(p => RC.smooth.get(p.id, dt)).filter(Boolean), all = [...humans, ...botsAt(rc, rt)];
  const rank = rankPilots(w, all.map(p => ({ ...p })));
  RC.view.setState(null, rank.length ? rank[0].gate : 0); RC.view.setOthers(all, t, 1.7); RC.view.anim(dt, t);
  if (RC.del) {
    const now = clock.now(), byId = new Map(humans.map(p => [p.id, p]));
    for (const m of RC.del.update(dt, now, id => byId.get(id))) RC.view.fx('crash', m.x, m.y, m.z, '#ff7a2e');
    RC.view.items({ boxes: RC.boxes, bananas: [...RC.del.bananas.values()], shots: [...RC.del.shots.values()].map(x => RC.del.shotPos(x, now)).filter(Boolean), missiles: [...RC.del.missiles.values()],
      shields: humans.filter(p => p.fx && p.fx.sh), fogs: humans.filter(p => p.fx && p.fx.fg) }, t);
  }
  for (const p of rank) { const old = RC.seen.get(p.id) || 0; if (p.gate > old && w.gates.length) { const q = w.gates[(p.gate - 1) % w.gates.length]; RC.view.fx('gate', q.x, q.y, q.z, p.color); } RC.seen.set(p.id, p.gate); }
  /* réalisateur automatique : poursuite du leader, vue d'ensemble, caméra embarquée */
  const auto = RC.camMode === 0, phase = auto ? Math.floor(t / 9) % 4 : RC.camMode - 1;
  let mode = phase === 2 ? 'top' : phase === 3 ? 'fpv' : 'chase'; if (rt < 1) mode = 'orbit';
  const target = rank[phase === 1 && rank.length > 1 ? 1 : 0] || { x: w.start.x, y: 1, z: w.start.z, h: 0 };
  RC.cam.mode = mode;
  if (mode === 'orbit') { RC.cam.target.set(w.start.x, 1, w.start.z - 2); RC.cam.orbit = { a: t * .22, e: .42, d: 12 }; } else RC.cam.target.set(0, 0, 0);
  RC.cam.update(target, dt, { size: w.size * .92, blocked: (x, y, z) => !!S.solidHit(w, x, y, z, .15) });
  RC.view.others.forEach((e, id) => { e.m.visible = !(mode === 'fpv' && id === target.id); if (e.l) { e.l.visible = e.m.visible; e.l.scale.set(mode === 'top' ? 8 : 1.6, mode === 'top' ? 2 : .4, 1); } });
  R.renderRect(rend, RC.view, RC.cam, 0, 0, W, H, H);
  /* retours vidéo des 3 premiers */
  const ph = Math.round(H * .23), pw = Math.round(ph * 1.6);
  if (rt > 0 && rc.phase === 'running') rank.slice(0, 3).forEach((p, i) => {
    const x = 10 + i * (pw + 10), y = H - ph - 10, c = RC.cams[i + 1];
    RC.view.others.forEach((e, id) => { e.m.visible = id !== p.id; if (e.l) { e.l.visible = e.m.visible; e.l.scale.set(1.6, .4, 1); } });
    c.update(p, dt); R.renderRect(rend, RC.view, c, x, y, pw, ph, H);
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, pw, ph); g.clip(); R.osd(g, pw, ph, p, { mini: true, title: `${i + 1}. ${p.name}`, lines: [`${Math.round(Math.hypot(p.vx || 0, p.vz || 0) * 3.6)} km/h`] }); g.restore();
    g.strokeStyle = p.color; g.lineWidth = 3; g.strokeRect(x, y, pw, ph);
  });
  RC.view.others.forEach(e => { e.m.visible = true; if (e.l) e.l.visible = true; });
  if (RC.del) { g.save(); g.textAlign = 'left'; g.font = `bold ${Math.round(W * .016)}px system-ui,sans-serif`; RC.del.log.filter(l => performance.now() - l.at < 7000).forEach((l, i) => { const y = H * .13 + i * W * .022; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(l.text, 14, y); g.fillStyle = '#fff'; g.fillText(l.text, 14, y); }); g.restore(); }
  const ms = Math.min(H * .3, W * .2); miniMap(g, W - ms - 10, H - ms - 18, ms, w, rank.map(p => ({ ...p })));
  const ng = w.gates.length, total = ng * rc.laps;
  $('#title').textContent = `${rc.delire ? '🔫 ' : '🏁 '}${rc.salon ? 'Course de ' + rc.ownerName + ' · ' : ''}${S.CIRCUITS[rc.circuit].nom} — ${rc.laps} tour(s)${rt > 0 && rc.phase === 'running' ? ' — ⏱ ' + fmt(rt) : ''}`;
  const maxRows = Math.floor(H * .62 / Math.max(20, W * .0205));
  $('#board').innerHTML = rank.slice(0, maxRows).map((p, i) => `<div><span style="color:${p.color}">${i + 1}. ${esc(p.name)}</span><span>${p.finish != null ? '🏁 ' + fmt(p.finish) : rt > 0 ? 'T' + Math.min(rc.laps, Math.floor(p.gate / ng) + 1) + ' · ' + Math.round(100 * p.gate / total) + '%' : 'prêt'}</span></div>`).join('') + (rank.length > maxRows ? `<div class="dim">+ ${rank.length - maxRows} autres</div>` : '');
  let ban = '';
  if (rc.phase === 'grid') ban = `<div style="font-size:6vw">${rc.delire ? '🔫 COURSE DÉLIRE' : 'SUR LA GRILLE'}</div><div style="font-size:2.4vw">${rc.count} pilote(s) — en attente du départ</div>`;
  else if (rc.phase === 'running' && rt < 0) ban = `<div style="font-size:16vw">${rt < -3 ? 'PRÊTS ?' : Math.ceil(-rt)}</div>`;
  else if (rc.phase === 'running' && rt < 1.4) ban = '<div style="font-size:16vw;color:#2bff7a">GO !</div>';
  if ($('#banner').innerHTML !== ban) $('#banner').innerHTML = ban;
  if (rc.phase === 'running' && rt < 1 && rt > -3.05) { const k = Math.ceil(-rt); if (k !== RC.lastBip) { RC.lastBip = k; Au.play(k > 0 ? 'bip' : 'go'); } }
  const pod = $('#podium');
  if (rc.phase === 'finished') {
    if (pod.classList.contains('hidden')) {
      const rows = rc.results.length ? rc.results : [];
      const step = (r, i, h, col) => r ? `<div class="step" style="height:${h}vh;background:${col}"><div style="font-size:4vw">${['🥇', '🥈', '🥉'][i]}</div>${esc(r.name)}<div style="font-size:1.4vw">${r.finish != null ? fmt(r.finish) : r.gate + ' portes'}${r.pts ? ' · +' + r.pts : ''}</div></div>` : '';
      pod.innerHTML = `<div style="font-size:5vw;font-weight:900">🏆 PODIUM</div><div class="steps">${step(rows[1], 1, 28, '#cfd8e8')}${step(rows[0], 0, 38, '#ffd21e')}${step(rows[2], 2, 22, '#e0955a')}</div>` + (rows.length ? '' : '<div style="font-size:2vw">Aucun pilote classé.</div>') + `<div style="font-size:1.5vw">${rows.slice(3, 12).map((r, i) => `${i + 4}. ${esc(r.name)}`).join(' &nbsp;·&nbsp; ')}</div>${rc.salon ? '' : `<div style="font-size:1.7vw;color:#ffe66b">Championnat : ${DATA.champ.slice(0, 5).map(c => esc(c[0]) + ' ' + c[1]).join(' · ')}</div>`}`;
      pod.classList.remove('hidden'); Au.play('ok');
    }
  } else pod.classList.add('hidden');
}
function defileState(sh) {
  /* position dans le défilé : { k, ph: 'wait'|'intro'|'play'|'outro'|'end', el } (el = temps dans le spectacle de l'élève) */
  const raw = sh.phase === 'playing' ? (clock.now() - sh.startAt) / 1000 : sh.phase === 'done' ? 1e9 : -99;
  if (raw < 0) return { k: 0, ph: 'wait', el: raw, raw };
  let acc = 0;
  for (let k = 0; k < SH.items.length; k++) {
    const it = SH.items[k], loc = raw - acc;
    if (loc < D_INTRO) return { k, ph: 'intro', el: -1, raw };
    if (loc < D_INTRO + it.duration) return { k, ph: 'play', el: loc - D_INTRO, raw };
    if (loc < D_INTRO + it.duration + D_OUTRO) return { k, ph: 'outro', el: it.duration, raw };
    acc += D_INTRO + it.duration + D_OUTRO;
  }
  return { k: Math.max(0, SH.items.length - 1), ph: 'end', el: 1e9, raw };
}
function drawShow(g, W, H, dt, t) {
  const sh = DATA.show, defile = SH.kind === 'defile';
  if (!SH.view || (defile ? !SH.items.length : !SH.sim)) { $('#title').textContent = defile && SH.id && !SH.items.length ? '🎞 Défilé : aucun spectacle préparé' : '🎆 Spectacle : préparation…'; return; }
  let el, ds = null;
  if (defile) {
    ds = defileState(sh); if (SH.curK !== ds.k) { SH.curK = ds.k; SH.prev = -1; SH.sim = itemSim(SH.items[ds.k]); SH.drones = [{ owner: SH.items[ds.k].owner }]; }
    el = ds.ph === 'intro' || ds.ph === 'wait' ? -99 : ds.el;
  } else el = sh.phase === 'playing' ? (clock.now() - sh.startAt) / 1000 : sh.phase === 'done' ? SH.sim.duration : -99;
  const sim = SH.sim, st = Math.max(0, Math.min(sim.duration - S.DT, el)), f = Math.floor(st * 30);
  SH.localT = Math.max(0, el);
  const all = showFrame(sim, st * 30);
  if (el > 0) for (const c of sim.collisions) if (c.f > SH.prev && c.f <= f) { SH.view.fx('crash', c.x, c.y, c.z); Au.play('bump'); }
  SH.prev = el > 0 ? f : -1;
  const mus = defile ? (SH.items[ds.k].prog || {}).mus : ((SH.drones.find(d => d.prog && d.prog.mus) || {}).prog || {}).mus, joue = defile ? ds.ph === 'play' : sh.phase === 'playing' && el >= 0 && el < sim.duration;
  SH.view.setOthers(all, t, 3.2); SH.view.showPlay(sim, Math.max(0, st), dt, { playing: joue, ended: defile ? ds.ph === 'outro' || ds.ph === 'end' : el >= sim.duration, mus, all, clean: true }); SH.view.anim(dt, t);
  const mode = ['film', 'public', 'orbit', 'side', 'fpv'][SH.mode];
  SH.cam.mode = joue || mode !== 'film' ? mode : 'public'; if (mode === 'orbit') { SH.cam.target.set(0, 13, 0); SH.cam.orbit = { a: Math.sin(t * .16) * .9, e: .08, d: 52 }; }
  const lead = all[Math.floor(t / 8) % all.length];
  SH.cam.update(lead, dt, { half: sim.n > 40 ? 34 : sim.n > 24 ? 28 : 20, all, t: Math.max(0, el) });
  R.renderRect(rend, SH.view, SH.cam, 0, 0, W, H, H);
  const owners = [...new Set(SH.drones.map(d => d.owner).filter(Boolean))];
  let ban = '';
  if (defile) {
    const it = SH.items[ds.k], N = SH.items.length;
    $('#title').textContent = `🎞 ${ds.k + 1}/${N} · ${it.owner} · ${it.n} drones${ds.ph === 'play' ? ' · ' + ds.el.toFixed(0) + ' s' : ''}`;
    if (ds.ph === 'wait') ban = sh.phase === 'ready' ? `<div style="font-size:5vw">LE DÉFILÉ VA COMMENCER</div><div style="font-size:1.8vw">Spectacles du défilé : ${esc(SH.items.map(x => x.owner).join(' · '))}</div>` : `<div style="font-size:13vw">${Math.ceil(-ds.raw)}</div>`;
    else if (ds.ph === 'intro') ban = `<div style="font-size:2vw;color:#ffe66b">SPECTACLE ${ds.k + 1} / ${N}</div><div style="font-size:7vw">${esc(it.owner)}</div><div style="font-size:1.8vw">${it.n} drones · ${it.duration} s</div>`;
    else if (ds.ph === 'outro') ban = `<div style="font-size:6vw">👏 BRAVO ${esc(it.owner.toUpperCase())} ! 👏</div><div style="font-size:2vw">${sim.collisions.length ? sim.collisions.length + ' collision(s) à corriger' : 'Aucune collision : parfait !'}</div>`;
    else if (ds.ph === 'end') ban = `<div style="font-size:6vw">🎞 FIN DU DÉFILÉ</div><div style="font-size:2vw">Merci aux pilotes : ${esc(SH.items.map(x => x.owner).join(' · '))}</div>`;
  } else {
    $('#title').textContent = `🎆 ${sim.n} drones${el > 0 ? ' · ' + st.toFixed(0) + ' s' : ''}`;
    if (sh.phase === 'ready') ban = `<div style="font-size:5vw">LE SPECTACLE VA COMMENCER</div><div style="font-size:1.8vw">Chorégraphie : ${esc(owners.join(' · ') || 'démonstration NIJAL')}</div>`;
    else if (el < 0) ban = `<div style="font-size:13vw">${Math.ceil(-el)}</div>`;
    else if (sh.phase === 'done' || el >= sim.duration) ban = `<div style="font-size:6vw">👏 BRAVO ! 👏</div><div style="font-size:2vw">${sim.collisions.length ? sim.collisions.length + ' collision(s) à corriger' : 'Aucune collision : parfait !'}</div><div style="font-size:1.5vw">${esc(owners.join(' · '))}</div>`;
  }
  if ($('#banner').innerHTML !== ban) $('#banner').innerHTML = ban;
  const playing = defile ? ds.ph === 'play' : sh.phase === 'playing' && el >= 0 && el < sim.duration, mk = defile ? ds.k : 0;
  if (SH.music && SH.musicK !== mk) { SH.music = false; Au.music(false); }
  if (playing && !SH.music && Au.isSound()) { SH.music = true; SH.musicK = mk; Au.music(true, defile ? () => SH.localT : () => (clock.now() - DATA.show.startAt) / 1000, mus); }
  if (!playing && SH.music) { SH.music = false; Au.music(false); }
}
function drawWall(g, W, H, dt, t) {
  const list = (DATA.students || []).filter(s => s.tele && s.tele.wk && s.tele.d);
  const n = list.length; if (!n) { g.fillStyle = '#9fb4e8'; g.font = '3vw system-ui'; g.textAlign = 'center'; g.fillText('Aucun retour vidéo pour l’instant', W / 2, H / 2); return; }
  const cols = Math.ceil(Math.sqrt(n * W / H / 1.6)), rows = Math.ceil(n / cols), cw = Math.floor(W / cols), ch = Math.floor(H / rows);
  list.forEach((s, i) => { const r = { x: (i % cols) * cw + 2, y: Math.floor(i / cols) * ch + 2, w: cw - 4, h: ch - 4 }; drawStudent(rend, g, s, r, H, dt, t); g.strokeStyle = s.color; g.lineWidth = 2; g.strokeRect(r.x, r.y, r.w, r.h); });
}
function drawFocus(g, W, H, dt, t) {
  const s = (DATA.students || []).find(x => x.key === DATA.tv.focus);
  $('#title').textContent = '';
  if (!s || !drawStudent(rend, g, s, { x: 0, y: 0, w: W, h: H }, H, dt, t, 'fpv', false)) { g.fillStyle = '#9fb4e8'; g.font = '3vw system-ui'; g.textAlign = 'center'; g.fillText(s ? s.nom + ' n’a pas de retour vidéo pour l’instant' : 'Choisis un élève dans la page professeur', W / 2, H / 2); return; }
  const w = Math.round(W * .26), h = Math.round(w * .62); drawStudent(rend, g, s, { x: W - w - 12, y: H - h - 12, w, h }, H, 0, t, 'chase'); g.strokeStyle = s.color; g.lineWidth = 3; g.strokeRect(W - w - 12, H - h - 12, w, h);
}
poll(); requestAnimationFrame(frame);

/* compétition de programmation */
const DF = { feedSeen: '', played: 0 };
function drawDefis() {
  const c = DATA.comp; if (!c || c.phase === 'idle') return;
  const now = clock.now(), mm = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const clk = c.phase === 'ready' ? mm(c.duration * 60000) : now < c.startAt ? String(Math.ceil((c.startAt - now) / 1000)) : c.phase === 'running' ? mm(c.endAt - now) : '0:00';
  const el = $('#dClock'); if (el.textContent !== clk) { el.textContent = clk; if (c.phase === 'running' && now < c.startAt) Au.play('bip'); }
  el.classList.toggle('urgent', c.phase === 'running' && now > c.startAt && c.endAt - now < 60000);
  const lv = M.LEVELS.filter(L => c.levels.includes(L.id)).map(L => L.ico + ' ' + L.nom).join(' · '), n = M.MISSIONS.filter(m => c.levels.includes(m.lv)).length;
  const sub = c.phase === 'ready' ? `${c.duration} minute${c.duration > 1 ? 's' : ''} pour réussir un maximum de défis<br>${n} défis : ${lv}<br><b style="color:#ffe66b">Attention au départ…</b>` : c.phase === 'finished' ? '<b style="font-size:2.4vw;color:#2bff7a">🏁 Temps écoulé !</b>' : `${n} défis : ${lv}`;
  if ($('#dSub').innerHTML !== sub) $('#dSub').innerHTML = sub;
  const b = c.board || [], max = Math.max(1, ...b.map(r => r.pts)), rows = Math.max(5, Math.floor(window.innerHeight * .62 / Math.max(22, window.innerWidth * .028)));
  const medal = i => ['🥇', '🥈', '🥉'][i] || (i + 1) + '.';
  const hb = '<h2>Classement</h2>' + (b.length ? b.slice(0, rows).map((r, i) => `<div class="r"><span>${medal(i)}</span><div><span style="color:${r.color};font-weight:800">${esc(r.name)}</span> <span class="dim" style="font-size:.7em">${r.n} défi${r.n > 1 ? 's' : ''}</span><div class="bar" style="width:${Math.max(3, 100 * r.pts / max)}%"></div></div><b style="text-align:right">${r.pts}</b></div>`).join('') + (b.length > rows ? `<div class="dim">+ ${b.length - rows} autres</div>` : '') : '<p class="dim">En attente des premiers défis réussis…</p>');
  if ($('#dBoard').innerHTML !== hb) $('#dBoard').innerHTML = hb;
  const f = (c.feed || []).slice().reverse(), title = id => (M.MISSION[id] || { title: id }).title;
  const hf = '<h2>Dernières réussites</h2>' + (f.length ? f.map(e => `<div>✅ <b>${esc(e.name)}</b> réussit « ${esc(title(e.mid))} » ${'★'.repeat(e.n)} <b style="color:#2bff7a">+${e.gain}</b></div>`).join('') : '<p class="dim">Aucune pour l’instant.</p>');
  if ($('#dFeed').innerHTML !== hf) { $('#dFeed').innerHTML = hf; const k = f.length ? f[0].name + f[0].mid + f[0].gain : ''; if (k && k !== DF.feedSeen && DF.feedSeen !== '') Au.play('ok'); DF.feedSeen = k || DF.feedSeen || ' '; }
}
