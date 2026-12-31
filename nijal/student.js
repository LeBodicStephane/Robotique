'use strict';
const COLORS = ['#ff8a1e', '#24e6ff', '#ff4fd0', '#2bff7a', '#ffe433', '#b455ff', '#ff5470', '#5aa0ff'];
let TK = null, NAME = '', SAVE = null, CTL = { show: { n: 12, duration: 45, nums: [1], storyboard: '' } }, tab = 'missions';
let saveDirty = false, lastProgSent = '', lastRaceId = 0, lastMsg = 0, lastWipe = null, lastForce = 0, lastInput = Date.now();

let compDirty = true;
const blankSave = () => ({ stars: {}, tries: {}, progs: {}, best: {}, scores: {}, brevet: false, mode: 'facile', wipes: 0 });
const touchSave = () => { saveDirty = true; try { localStorage.setItem('nijal:' + NAME.toLowerCase(), JSON.stringify(SAVE)); } catch (e) { } };
const totalStars = () => Object.values(SAVE.stars).reduce((a, s) => a + s.n, 0);
function header() { $('#who').textContent = NAME; $('#wScore').textContent = '⭐ ' + totalStars() + (SAVE.brevet ? ' · 🎓' : ''); }

/* ================= connexion ================= */
async function login() {
  const nm = $('#nm').value.trim(), cd = $('#cd').value.trim();
  if (!nm || !/^\d{4}$/.test(cd)) { $('#lerr').textContent = 'Un prénom et un code de 4 chiffres, s’il te plaît.'; return; }
  try {
    const r = await api('/api/login', { nom: nm, code: cd });
    TK = r.tk; NAME = r.nom; SAVE = Object.assign(blankSave(), r.save || {}); CTL = r.ctl; lastMsg = CTL.msg ? CTL.msg.id : 0; lastForce = CTL.force ? CTL.force.id : 0;
    try { sessionStorage.setItem('nijal:login', JSON.stringify([nm, cd])); } catch (e) { }
    $('#login').classList.add('hidden'); header(); demoBar(); setTab('missions'); netLoop();
  } catch (e) { $('#lerr').textContent = e.status ? e.message : 'Serveur injoignable.'; }
}
$('#enter').onclick = login; $('#cd').onkeydown = $('#nm').onkeydown = e => { if (e.key === 'Enter') login(); };
$('#snd').onclick = () => { Au.soundOn(!Au.isSound()); $('#snd').textContent = Au.isSound() ? '🔊' : '🔇'; };

/* ================= navigation ================= */
function setTab(t, opt) {
  if (race && t !== 'race') { toast(race.salon ? 'Pour partir, clique sur ✖ Quitter la course.' : 'Course en cours : reste à ton poste !'); return; }
  if (CTL.noFly && t === 'fly') { toast('Le pilotage manuel est désactivé par le contrôleur.', 3500); t = tab === 'fly' || !tab ? 'missions' : tab; }
  if (compOn() && t !== 'race' && t !== 'missions' && t !== 'work') { toast('🏆 Compétition en cours : place aux défis !'); t = 'missions'; }
  else if (CTL.only && t !== 'race' && t !== CTL.only && !(CTL.only === 'missions' && t === 'work')) { toast('Le contrôleur a choisi l’activité du moment.'); t = CTL.only; }
  if (work.active) work.leave();
  tab = t;
  $$('header nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === (t === 'work' ? 'missions' : t)));
  $('#vMissions').classList.toggle('hidden', t !== 'missions');
  $('#vWork').classList.toggle('hidden', !(t === 'work' || t === 'free' || t === 'show'));
  $('#vFly').classList.toggle('hidden', !(t === 'fly' || t === 'race'));
  $('#vFly').classList.toggle('racing', t === 'race');
  if (t !== 'fly' && t !== 'race') fly.leave();
  if (t === 'missions') listMissions();
  if (t === 'work') work.open({ kind: 'mission', id: typeof opt === 'object' ? opt.id : opt, comp: typeof opt === 'object' && opt.comp });
  if (t === 'free') work.open({ kind: 'free' });
  if (t === 'show') work.open({ kind: 'show' });
  if (t === 'fly') fly.open(fly.sel);
}
$$('header nav button').forEach(b => b.onclick = () => { b.blur(); setTab(b.dataset.tab); });

/* ================= compétition de programmation (défis chrono) ================= */
const COMP_PTS = [10, 20, 30, 40];
const compOn = () => !!(CTL.comp && CTL.comp.phase !== 'idle');
const compLive = () => CTL.comp && CTL.comp.phase === 'running' && clock.now() >= CTL.comp.startAt && clock.now() < CTL.comp.endAt;
const compList = () => M.MISSIONS.filter(m => (CTL.comp.levels || []).includes(m.lv));
const mmss = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function compSync() {
  const c = CTL.comp; if (!compOn()) return;
  if (!SAVE.cp || SAVE.cp.id !== c.id) { /* nouvelle compétition : on repart de zéro, sans les programmes de la précédente */
    SAVE.cp = { id: c.id, done: {}, tries: {} }; for (const k of Object.keys(SAVE.progs)) if (k.startsWith('cp:')) delete SAVE.progs[k]; touchSave(); compDirty = true;
  }
}
function compClock() {
  const el = $('#compClock'); if (!el) return; const c = CTL.comp;
  if (!compOn()) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
  el.classList.remove('hidden'); const now = clock.now();
  const txt = c.phase === 'ready' ? '🏆 Compétition : attends le départ' : now < c.startAt ? '🏆 Départ dans ' + Math.ceil((c.startAt - now) / 1000) : now < c.endAt && c.phase === 'running' ? `🏆 ⏱ ${mmss(c.endAt - now)} · ${compPts()} pts${c.rank ? ' · ' + c.rank + 'e/' + c.count : ''}` : `🏆 Terminé : ${compPts()} pts${c.rank ? ' · ' + c.rank + 'e/' + c.count : ''}`;
  const cl = $('#cLeft'); if (cl && c.phase === 'running') cl.textContent = mmss(c.endAt - now);
  const cr = $('#cRank'), rk = c.rank ? c.rank + '<sup>e</sup> sur ' + c.count : ''; if (cr && cr.innerHTML !== rk) cr.innerHTML = rk;
  if (el.textContent !== txt) { el.textContent = txt; el.classList.toggle('urgent', c.phase === 'running' && c.endAt - now < 60000 && now < c.endAt); }
  const st = compLive() ? 'live' : c.phase + (now < c.startAt ? 'w' : ''); if (st !== compClock.st) { compClock.st = st; if (tab === 'missions') listMissions(); }
}
const compPts = () => SAVE.cp ? Object.values(SAVE.cp.done).reduce((a, d) => a + d.pts, 0) : 0;
function listComp() {
  const el = $('#vMissions'), c = CTL.comp, live = compLive(), done = SAVE.cp ? SAVE.cp.done : {};
  const head = c.phase === 'ready' || clock.now() < c.startAt ? '<div class="compHead">🏆 <b>Compétition de programmation</b> — réussis un maximum de défis en <b>' + c.duration + ' min</b>. Le professeur va donner le départ…</div>'
    : live ? `<div class="compHead">🏆 <b>Défis chrono</b> — temps restant <b id="cLeft">${mmss(c.endAt - clock.now())}</b> — <b>${compPts()} points</b> — <span id="cRank">${c.rank ? c.rank + '<sup>e</sup> sur ' + c.count : ''}</span></div>`
      : `<div class="compHead">🏁 <b>Temps écoulé !</b> Tu termines avec <b>${compPts()} points</b>${c.rank ? ` — <b>${c.rank}<sup>e</sup></b> sur ${c.count}` : ''}. Regarde le tableau !</div>`;
  el.innerHTML = head + M.LEVELS.filter(L => c.levels.includes(L.id)).map(L => `<section class="lvl"><h2>${L.ico} ${L.nom} <span class="dim">— ${COMP_PTS[L.id - 1]} pts par défi, +5 par étoile en plus</span></h2><div class="cards">` +
    compList().filter(m => m.lv === L.id).map((m, i) => { const d = done[m.id]; return `<div class="card ${d ? 'done' : ''} ${live ? '' : 'lock'}" data-cm="${live ? m.id : ''}"><b>${i + 1}. ${esc(m.title)}</b><div class="stars">${d ? '★'.repeat(d.n) + '☆'.repeat(3 - d.n) : '☆☆☆'}</div><span class="dim">${d ? '<b style="color:#2bff7a">+' + d.pts + ' pts</b>' : 'max ' + (COMP_PTS[m.lv - 1] + 10) + ' pts'}${m.rnd ? ' · 🎲' : ''}</span></div>`; }).join('') + '</div></section>').join('')
    + '<p class="dim">Tu peux rejouer un défi pour gagner des étoiles en plus. ⭐ réussi · ⭐ programme court · ⭐ rapide (ou qui marche sur 5 autres terrains 🎲).</p>';
  el.querySelectorAll('[data-cm]').forEach(x => { if (x.dataset.cm) x.onclick = () => setTab('work', { id: x.dataset.cm, comp: true }); });
}
const TERRAINS = () => [['libre', 'Vol libre'], ...Object.entries(S.CIRCUITS).filter(([k], i) => !CTL.demo || i === 0).map(([k, c]) => [k, c.nom]), ...(CTL.demo ? [] : [['ballons', 'Terrain à ballons'], ['secours', 'Clairière du sauvetage']])];
const SHOW_LOCAL_MAX = () => CTL.demo ? 8 : 40;
const showLocal = () => !window.SOLO && (CTL.show.phase === 'idle' || CTL.show.mode === 'defile');
const SH = () => { const s = CTL.show; if (!showLocal()) return s; const n = Math.max(1, Math.min(SHOW_LOCAL_MAX(), +SAVE.shN || Math.min(s.n, SHOW_LOCAL_MAX()))), d = Math.max(20, Math.min(120, +SAVE.shD || s.duration)); return { ...s, n, duration: d, nums: [1] }; };
const demoCirc = () => Object.entries(S.CIRCUITS).filter(([k], i) => !CTL.demo || i === 0);
const showSimple = () => !!CTL.showSimple || !!CTL.demo || (SAVE.showMode || 'simple') === 'simple';
$('#showMode').onchange = e => { e.target.blur(); SAVE.showMode = e.target.value; touchSave(); if (work.active && work.ctx.kind === 'show') { work.ws.updateToolbox(Bl.toolbox(work.level())); toast(showSimple() ? '🧸 Mode simple : des figures toutes faites !' : '🧠 Mode expert : coordonnées, calculs, variables…', 3000); } };
const demoLocked = m => !!CTL.demo && M.MISSIONS.indexOf(m) >= 3;
function demoUpsell() { toast('🔒 Dans la version complète : 69 missions de plus, 10 circuits, tous les skins, Python, mode délire et spectacles jusqu’à 50 drones.', 8000, 'bad'); }
function demoBar() {
  const b = $('#demoBar'); if (!b) return; b.classList.toggle('hidden', !CTL.demo); if (!CTL.demo) return;
  const lnk = CTL.buy ? `<a href="${esc(CTL.buy)}" target="_blank" rel="noopener">Version complète 11,99 € →</a>` : '<b>Version complète 11,99 €</b>';
  const h = '🎮 Version démo : 3 missions sur 72, un seul circuit, spectacle limité. ' + lnk; if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; }
}
const lvlOpen = lv => CTL.unlockAll || lv === 1 || M.MISSIONS.filter(m => m.lv === lv - 1).every(m => SAVE.stars[m.id]);
function listMissions() {
  if (compOn()) { compSync(); return listComp(); }
  const el = $('#vMissions');
  el.innerHTML = M.LEVELS.map(L => {
    const open = lvlOpen(L.id), list = M.MISSIONS.filter(m => m.lv === L.id), done = list.filter(m => SAVE.stars[m.id]).length;
    return `<section class="lvl"><h2>${L.ico} Niveau ${L.nom} <span class="dim">— ${L.desc} · ${done}/${list.length}${open ? '' : CTL.demo ? ' · 🔒 version complète' : ' · 🔒 termine le niveau précédent'}</span></h2><div class="cards">` +
      list.map((m, i) => { const s = SAVE.stars[m.id], dl = demoLocked(m); return `<div class="card ${s ? 'done' : ''} ${open && !dl ? '' : 'lock'}" data-m="${open && !dl ? m.id : ''}" ${dl ? 'data-dl="1"' : ''}><b>${i + 1}. ${esc(m.title)}</b><div class="stars">${s ? '★'.repeat(s.n) + '☆'.repeat(3 - s.n) : '☆☆☆'}</div><span class="dim">${dl ? '🔒 version complète' : m.rnd ? '🎲 terrain variable' : ''}</span></div>`; }).join('') + '</div></section>';
  }).join('') + '<p class="dim">⭐ mission réussie · ⭐ programme court · ⭐ rapide (ou, sur terrain variable 🎲, programme qui réussit aussi sur 5 autres terrains).</p>';
  el.querySelectorAll('[data-m]').forEach(c => { if (c.dataset.m) c.onclick = () => setTab('work', c.dataset.m); });
  el.querySelectorAll('[data-dl]').forEach(c => c.onclick = demoUpsell);
}

/* ================= atelier (programmation) ================= */
/* ================= éditeur Python (texte <-> blocs) ================= */
const pyui = {
  on: false, prog: null, err: '', errLine: 0, ta: $('#py'), tm: 0,
  KW: new Set(['if', 'elif', 'else', 'while', 'for', 'in', 'def', 'and', 'or', 'not', 'pass', 'import', 'from']),
  esc: t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  paint() {
    const src = this.ta.value;
    const out = src.split('\n').map(l => {
      const ci = l.indexOf('#'); let code = ci >= 0 ? l.slice(0, ci) : l, com = ci >= 0 ? l.slice(ci) : '';
      code = this.esc(code).replace(/("[^"]*"|'[^']*')|\b(\d+(?:\.\d+)?)\b|([\p{L}_][\p{L}\p{N}_]*)/gu, (m, s, n, w) => s ? `<span class="s">${s}</span>` : n ? `<span class="n">${n}</span>` : this.KW.has(w) || w === 'True' || w === 'False' ? `<span class="k">${w}</span>` : /^(RED|GREEN|BLUE|NONE)$/.test(w) ? `<span class="v">${w}</span>` : PY_NAMES.has(w) ? `<span class="f">${w}</span>` : m);
      return code + (com ? `<span class="c">${this.esc(com)}</span>` : '');
    }).join('\n');
    $('#pyCode').innerHTML = out + '\n';
    const n = src.split('\n').length; $('#pyGut').innerHTML = Array.from({ length: n }, (_, i) => i + 1 === this.errLine ? `<span class="bad">${i + 1}</span>` : i + 1).join('\n');
    this.sync();
  },
  sync() { const t = this.ta; $('#pyCode').scrollTop = t.scrollTop; $('#pyCode').scrollLeft = t.scrollLeft; $('#pyGut').scrollTop = t.scrollTop; this.placeHl(); },
  lineH() { return window.innerWidth <= 820 ? 20 : 22; },
  placeHl() { const hl = $('#pyHl'); if (this.hlLine > 0) { hl.style.display = 'block'; hl.style.top = (8 + (this.hlLine - 1) * this.lineH() - this.ta.scrollTop) + 'px'; } else if (this.errLine > 0) { hl.style.display = 'block'; hl.style.top = (8 + (this.errLine - 1) * this.lineH() - this.ta.scrollTop) + 'px'; } else hl.style.display = 'none'; hl.classList.toggle('err', !(this.hlLine > 0)); },
  highlight(id) { const m = /^L(\d+)/.exec(id || ''); this.hlLine = m ? +m[1] : 0; if (this.hlLine) { const t = this.ta, top = (this.hlLine - 1) * this.lineH(), v = t.clientHeight; if (top < t.scrollTop || top > t.scrollTop + v - 40) t.scrollTop = Math.max(0, top - v / 3); } this.placeHl(); },
  refresh(now) {
    const r = PY.compile(this.ta.value); this.prog = r.prog || this.prog; this.err = r.error || ''; this.errLine = r.error ? r.line : 0;
    if (r.prog) this.prog = r.prog;
    const box = $('#pyErr'); box.classList.toggle('hidden', !this.err); box.textContent = this.err;
    this.paint(); work.count();
  },
  setText(t) { this.ta.value = t; this.hlLine = 0; this.refresh(); },
  show(on) {
    this.on = !!on; $('#blockly').classList.toggle('hidden', this.on); $('#pyBox').classList.toggle('hidden', !this.on);
    $('#bBlocs').classList.toggle('on', !this.on); $('#bPy').classList.toggle('on', this.on); this.hlLine = 0;
    if (this.on) { this.refresh(); this.sync(); } else { this.err = ''; if (work.ws) setTimeout(() => window.Blockly.svgResize(work.ws), 30); }
  },
  lockButtons() { const lock = !!CTL.demo; $('#bPy').classList.toggle('lock', lock); $('#bPy').textContent = lock ? '🐍 Python 🔒' : '🐍 Python'; },
  toPy() {
    if (this.on) return; if (CTL.demo) { toast('Le Python est dans la version complète.', 4000, 'bad'); return; }
    this.setText(PY.toPython(Bl.save(work.ws))); this.show(true); work.store(); toast('Voici tes blocs en Python !', 2500, 'good');
  },
  toBlocks() {
    if (!this.on) return; this.refresh(true);
    if (this.err) { toast(this.err, 5000, 'bad'); return; }
    work.loading = true; try { Bl.load(work.ws, this.prog); } finally { work.loading = false; }
    this.show(false); work.store(); setTimeout(() => { window.Blockly.svgResize(work.ws); work.ws.scroll(8, 8); }, 40);
  },
  insert(txt) { const t = this.ta, a = t.selectionStart; t.setRangeText(txt, a, t.selectionEnd, 'end'); t.focus(); this.onInput(); },
  onInput() { this.hlLine = 0; this.refresh(); clearTimeout(this.tm); this.tm = setTimeout(() => work.store(), 350); },
  init() {
    const t = this.ta;
    t.addEventListener('input', () => this.onInput()); t.addEventListener('scroll', () => this.sync());
    t.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); work.run(); return; }
      if (e.key === 'Tab') { e.preventDefault(); const a = t.selectionStart, b = t.selectionEnd, v = t.value;
        if (a !== b && v.slice(a, b).includes('\n')) { const s0 = v.lastIndexOf('\n', a - 1) + 1, blk = v.slice(s0, b), nb = e.shiftKey ? blk.replace(/^( {1,4}|\t)/gm, '') : blk.replace(/^/gm, '    '); t.setRangeText(nb, s0, b, 'select'); }
        else if (e.shiftKey) { const s0 = v.lastIndexOf('\n', a - 1) + 1, m = /^( {1,4}|\t)/.exec(v.slice(s0)); if (m) t.setRangeText('', s0, s0 + m[0].length, 'end'); }
        else t.setRangeText('    ', a, b, 'end');
        this.onInput(); return; }
      if (e.key === 'Enter') { e.preventDefault(); const a = t.selectionStart, v = t.value, ls = v.lastIndexOf('\n', a - 1) + 1, line = v.slice(ls, a), ind = /^[ \t]*/.exec(line)[0]; t.setRangeText('\n' + ind + (/:\s*(#.*)?$/.test(line) ? '    ' : ''), a, t.selectionEnd, 'end'); this.onInput(); }
    });
    const memo = $('#pyMemo'); memo.innerHTML = PY.MEMO.map(([cat, rows]) => `<h4>${esc(T(cat))}</h4>` + rows.map(([c, d]) => `<div class="m" data-c="${esc(c)}"><code>${esc(c)}</code><span>${esc(T(d))}</span></div>`).join('')).join('');
    memo.addEventListener('click', e => { const d = e.target.closest('.m'); if (!d) return; let c = d.dataset.c.replace(/ == [A-Z]+$/, ''); const needs = /:$/.test(c); this.insert(c + (needs ? '\n    ' : '\n')); });
    $('#bPy').onclick = () => this.toPy(); $('#bBlocs').onclick = () => this.toBlocks();
  },
};
const PY_NAMES = new Set(['takeoff', 'land', 'forward', 'backward', 'left', 'right', 'up', 'down', 'turn_right', 'turn_left', 'speed', 'cruise', 'stop', 'face', 'wait', 'photo', 'drop', 'flip', 'led', 'hue', 'goto', 'wait_until', 'shape', 'spin', 'wave', 'fireworks', 'rainbow', 'distance', 'altitude', 'heading', 'timer', 'battery', 'gates_left', 'balloons_left', 'x_position', 'depth', 'sees', 'target_distance', 'target_angle', 'target_height', 'panel_color', 'drone_number', 'drone_count', 'sin', 'cos', 'tan', 'abs', 'sqrt', 'round', 'floor', 'ceil', 'randint', 'range']);
pyui.init();
const work = {
  active: false, ctx: null, ws: null, r3: null, view: null, cam: new R.Cam('chase'), inset: new R.Cam('fpv'), sim: null, running: false, finished: false, seed: 1, acc: 0, flash: 0,
  show: null, showT: 0, meNum: 1, cur: null,
  key() { const c = this.ctx; return c.kind === 'mission' ? (c.comp ? 'cp:' : '') + c.id : c.kind; },
  level() { const c = this.ctx; return c.kind === 'mission' ? M.MISSION[c.id].lv : c.kind === 'show' ? (showSimple() ? 'showS' : 'show') : 3; },
  defaultProg() {
    const c = this.ctx, A = S.A;
    if (c.kind === 'mission') { const m = M.MISSION[c.id]; return m.starter ? m.starter() : S.PROG([]); }
    if (c.kind === 'show' && showSimple()) return S.PROG([A.arcenciel(), A.deco(), A.top(2), A.fig('LIGNE', 6)]);
    if (c.kind === 'show') return S.PROG([A.led('CYAN'), A.deco(), A.goto_(A.op(A.op(A.num(), 'MINUS', A.op(A.op(A.total(), 'ADD', 1), 'DIVIDE', 2)), 'MULTIPLY', 2), 10, 0, 5), A.top(12), A.loop()]);
    return S.PROG([A.deco()]);
  },
  open(ctx) {
    this.ctx = ctx; this.active = true;
    if (!this.r3) this.r3 = R.makeRenderer($('#c3'));
    if (!this.ws) {
      this.ws = Bl.inject($('#blockly'), this.level());
      this.ws.addChangeListener(e => { if (e.isUiEvent || this.loading || !this.active) return; this.store(); });
    } else this.ws.updateToolbox(Bl.toolbox(this.level()));
    this.loading = true;
    const saved = SAVE.progs[this.key()];
    try { Bl.load(this.ws, saved || this.defaultProg()); } catch (e) { Bl.load(this.ws, this.defaultProg()); }
    const kk = this.key(), wantPy = !CTL.demo && SAVE.pyOn && SAVE.pyOn[kk] && typeof (SAVE.py || {})[kk] === 'string';
    if (wantPy) { pyui.setText(SAVE.py[kk]); pyui.show(true); } else pyui.show(false);
    pyui.lockButtons();
    setTimeout(() => { window.Blockly.svgResize(this.ws); this.ws.scroll(8, 8); this.loading = false; this.count(); }, 60);
    const isShow = ctx.kind === 'show';
    $$('.showonly').forEach(e => e.classList.toggle('hidden', !isShow));
    $('#showMode').classList.toggle('hidden', !isShow || !!CTL.showSimple || !!CTL.demo); $('#showMode').value = showSimple() ? 'simple' : 'expert';
    $('#examples').classList.toggle('hidden', !isShow || !!CTL.noExamples);
    if (isShow) $('#examples').innerHTML = '<option value="">📚 Exemples…</option>' + Object.entries(M.SHOWS).map(([k, v]) => `<option value="${k}">${v.nom}</option>`).join('');
    ctx.terrain = ctx.kind === 'free' ? (SAVE.terrain && TERRAINS().some(t => t[0] === SAVE.terrain) ? SAVE.terrain : 'libre') : null;
    const ts = $('#terrSel'); ts.classList.toggle('hidden', ctx.kind !== 'free');
    if (ctx.kind === 'free') { ts.innerHTML = TERRAINS().map(([k, n]) => `<option value="${k}">🗺 ${esc(n)}</option>`).join(''); ts.value = ctx.terrain; }
    $('#musSel').value = SAVE.mus || 'neon';
    this.newMapBtn();
    $('#run').textContent = isShow ? '▶ Répétition' : '▶ Lancer';
    this.cam = new R.Cam(isShow ? 'public' : 'chase'); this.camButtons();
    this.seed = 1 + Math.random() * 9000 | 0;
    this.reset(); this.brief();
  },
  leave() { this.store(); this.active = false; this.running = false; Au.motor(0, false); Au.music(false); },
  store() {
    if (!this.ws || !this.active || this.loading) return; const k = this.key();
    SAVE.py = SAVE.py || {}; SAVE.pyOn = SAVE.pyOn || {};
    if (pyui.on) { SAVE.py[k] = pyui.ta.value; SAVE.pyOn[k] = true; if (pyui.prog) SAVE.progs[k] = pyui.prog; }
    else { SAVE.progs[k] = Bl.save(this.ws); SAVE.pyOn[k] = false; }
    if (this.ctx.kind === 'show' && SAVE.progs[k]) SAVE.progs[k].mus = SAVE.mus || 'neon';
    touchSave(); this.count(); if (this.ctx.kind === 'show') this.show = null;
  },
  curProg() { const p = pyui.on ? (pyui.prog || S.PROG([])) : Bl.save(this.ws); if (this.ctx.kind === 'show') p.mus = SAVE.mus || 'neon'; return p; },
  loadProg(prog) { if (prog && prog.mus && Au.STYLES[prog.mus]) { SAVE.mus = prog.mus; $('#musSel').value = prog.mus; } if (pyui.on) pyui.setText(PY.toPython(prog)); else Bl.load(this.ws, prog); },
  hl(id) { if (pyui.on) pyui.highlight(id); else if (this.ws) this.ws.highlightBlock(id || null); },
  nbNow() { return pyui.on ? PY.count(pyui.prog || {}) : Bl.countBlocks(this.ws); },
  count() { const n = this.nbNow(), m = this.ctx.kind === 'mission' ? M.MISSION[this.ctx.id] : null; $('#nblocks').textContent = `${n} bloc${n > 1 ? 's' : ''}` + (m ? ` (⭐ si ≤ ${m.par})` : ''); },
  brief() {
    const c = this.ctx, el = $('#brief');
    if (c.kind === 'mission') {
      const m = M.MISSION[c.id], tries = (c.comp ? (SAVE.cp && SAVE.cp.tries[c.id]) : SAVE.tries[c.id]) || 0, i = M.MISSIONS.filter(x => x.lv === m.lv).indexOf(m) + 1;
      let h = `<h2>${M.LEVELS[m.lv - 1].ico} ${i}. ${esc(m.title)}</h2><div>${m.brief}</div>`;
      if (c.comp) h = `<h2>🏆 ${esc(m.title)} <span class="dim">(${COMP_PTS[m.lv - 1]} pts, +5 par étoile en plus)</span></h2><div>${m.brief}</div>`;
      if (m.lv < 3 && tries >= 3 && m.hints.length && (!c.comp || CTL.comp.hints)) h += `<div id="hint">💡 <b>Indice${m.hints.length > 1 ? 's' : ''} :</b> ${m.hints.slice(0, 1 + Math.floor((tries - 3) / 2)).join('<br>💡 ')}</div>`;
      el.innerHTML = h;
    } else if (c.kind === 'free') el.innerHTML = '<h2>🧩 Atelier libre</h2><div>Un terrain pour tout essayer : portes, arbres, plateformes. Tous les blocs sont disponibles.</div>';
    else { const sh = SH(); el.innerHTML = `<h2>🎆 Spectacle synchronisé</h2><div>${showLocal() ? '' : 'La troupe compte <b>' + sh.n + '</b> drones.'} ${sh.nums.length > 1 ? 'Tes drones portent les n°' : 'Ton drone porte le n°'} <b style="color:var(--or)">${sh.nums.join(', ')}</b>. ${showLocal() ? '' : 'Durée : <b>' + sh.duration + ' s</b>.'}</div>${sh.storyboard ? `<div style="white-space:pre-line;margin-top:4px;color:#ffe66b">${esc(sh.storyboard)}</div>` : ''}<div class="dim">La répétition suppose que tous les drones ont TON programme.</div>${window.SOLO || showLocal() ? `<div id="soloShow" style="margin-top:6px">Troupe : <select id="sN">${(CTL.demo ? [1, 2, 4, 6, 8] : [1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40]).map(n => `<option ${n === sh.n ? 'selected' : ''}>${n}</option>`).join('')}</select> drones · durée : <select id="sD">${[30, 45, 60, 90, 120].map(n => `<option ${n === sh.duration ? 'selected' : ''}>${n}</option>`).join('')}</select> s</div>` : ''}`; this.fillMe(); if (window.SOLO) { const f = () => { CTL.show = window.SOLO.setShow(+$('#sN').value, +$('#sD').value); this.reset(); this.brief(); }; $('#sN').onchange = f; $('#sD').onchange = f; } else if (showLocal()) { const f = () => { SAVE.shN = +$('#sN').value; SAVE.shD = +$('#sD').value; touchSave(); this.reset(); this.brief(); }; $('#sN').onchange = f; $('#sD').onchange = f; } }
  },
  fillMe() { const sh = SH(), sel = $('#meSel'); if (sel.options.length !== sh.n) { sel.innerHTML = Array.from({ length: sh.n }, (_, i) => `<option value="${i + 1}">Suivre n° ${i + 1}</option>`).join(''); $('#fsMe').innerHTML = sel.innerHTML; } this.meNum = Math.min(sh.n, sh.nums[0] || 1); sel.value = this.meNum; $('#fsMe').value = this.meNum; },
  newMapBtn() { const c = this.ctx; $('#newMap').classList.toggle('hidden', !((c.kind === 'mission' && M.MISSION[c.id].rnd) || (c.kind === 'free' && ['ballons', 'secours'].includes(c.terrain)))); },
  wk() { const c = this.ctx; if (c.kind === 'free' && c.terrain && c.terrain !== 'libre') return S.CIRCUITS[c.terrain] ? { t: 'c', id: c.terrain, laps: 1 } : { t: 'g', id: c.terrain, seed: this.seed }; return c.kind === 'mission' ? { t: 'm', id: c.id, seed: M.MISSION[c.id].rnd ? this.seed : 0 } : c.kind === 'show' ? { t: 'show' } : { t: 'g', id: 'libre', seed: 1 }; },
  reset() {
    const k = this.wk(), key = worldKey(k);
    if (!this.view || this.viewKey !== key) { if (this.view) this.view.dispose(); this.world = worldFrom(k); this.view = new R.WorldView(this.world); this.viewKey = key; }
    else { this.view.dispose(); this.world = worldFrom(k); this.view = new R.WorldView(this.world); }
    this.sim = null; this.show = null; this.running = false; this.finished = false; this.flash = 0; $('#result').classList.add('hidden'); $('#status').textContent = ''; if (this.ws) this.hl(null);
    this.idle = S.newDrone(this.world); this.idleSt = S.newState(this.world); this.cam.pos = null;
    const w = this.world, pts = [w.start, ...w.gates, ...w.pads, ...w.photos, ...w.persons, ...w.balloons];
    const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
    this.frame = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, r: Math.max(7, (Math.max(...xs) - Math.min(...xs)) / 2 + 2, (Math.max(...zs) - Math.min(...zs)) / 2 + 2) };
    if (w.theme === 'show') this.frame = { x: 0, z: 0, r: 22 };
    this.cam.target.set(this.frame.x, w.theme === 'show' ? 12 : 1.5, this.frame.z); this.cam.orbit.d = this.frame.r * 1.9;
    Au.music(false);
  },
  run() {
    if (this.ctx.comp && !compLive()) { toast(clock.now() < (CTL.comp.startAt || Infinity) ? 'Attends le départ !' : '⏱ Temps écoulé !', 2500, 'bad'); return; }
    if (this.finished || this.sim || this.show) { const m = this.ctx.kind === 'mission' && M.MISSION[this.ctx.id]; if (m && m.rnd && this.finished) this.seed = 1 + Math.random() * 9000 | 0; this.reset(); }
    if (pyui.on) { pyui.refresh(true); if (pyui.err) { toast(pyui.err, 5000, 'bad'); return; } }
    this.store(); const prog = this.curProg();
    if (this.ctx.kind === 'show') {
      const sh = SH(); this.show = S.simulateShow(Array.from({ length: sh.n }, () => prog), sh.duration); this.showT = 0; this.showPrev = -1; this.running = true;
      const err = this.show.errors.find(Boolean); if (err) toast(err, 4000, 'bad');
      Au.music(true, () => this.showT, SAVE.mus);
      return;
    }
    const m = this.ctx.kind === 'mission' ? M.MISSION[this.ctx.id] : null;
    this.prog = structuredClone(prog); this.nb = this.nbNow();
    this.sim = new S.ProgSim(this.world, structuredClone(prog), { goal: m ? m.goal : {}, limit: m ? (m.limit || 180) : 400, seed: this.seed, free: !m });
    this.running = true; this.acc = 0; this.pv = null;
  },
  end() {
    const r = this.sim.result, c = this.ctx; this.finished = true; this.running = false; this.hl(r.ok ? null : this.sim.runner.cur || null);
    const box = $('#result'); box.className = 'panel ' + (r.ok ? 'ok' : 'ko');
    if (c.kind !== 'mission') { box.innerHTML = `<div class="big">${r.ok ? '🏁 Terminé' : '💥 Oups'}</div><div>${esc(r.why)}</div><button id="rClose">Fermer</button>`; $('#rClose').onclick = () => this.reset(); return; }
    const m = M.MISSION[c.id];
    if (!r.ok) {
      if (c.comp && SAVE.cp) SAVE.cp.tries[c.id] = (SAVE.cp.tries[c.id] || 0) + 1; else SAVE.tries[c.id] = (SAVE.tries[c.id] || 0) + 1; touchSave(); Au.play(/Crash|Batterie/.test(r.why) ? 'crash' : 'fail');
      box.innerHTML = `<div class="big">${/Crash/.test(r.why) ? '💥 Crash !' : '❌ Pas encore…'}</div><div>${esc(r.why)}</div><button class="go" id="rClose">Corriger mon programme</button>`;
      $('#rClose').onclick = () => { if (m.rnd) this.seed = 1 + Math.random() * 9000 | 0; this.reset(); }; this.brief(); return;
    }
    Au.play('ok');
    const s1 = this.nb <= m.par; let s2, txt2;
    if (m.rnd) {
      let good = 0; for (let k = 1; k <= 5; k++) { const sd = this.seed + k * 137, sim = new S.ProgSim(M.missionWorld(c.id, sd), structuredClone(this.prog), { goal: m.goal, limit: m.limit || 180, seed: sd }); const res = sim.run(500); if (res && res.ok) good++; }
      s2 = good === 5; txt2 = `Testé sur 5 autres terrains : ${good}/5`;
    } else { s2 = r.t <= m.tpar; txt2 = `Temps ${r.t} s (⭐ si ≤ ${m.tpar} s)`; }
    const n = 1 + (s1 ? 1 : 0) + (s2 ? 1 : 0), old = SAVE.stars[c.id];
    if (!old || n >= old.n) SAVE.stars[c.id] = { n, t: r.t, blocks: this.nb }; touchSave(); header();
    if (c.comp) {
      const pts = COMP_PTS[m.lv - 1] + 5 * (n - 1), old2 = SAVE.cp.done[c.id], late = !compLive();
      if (!late && (!old2 || pts > old2.pts)) { SAVE.cp.done[c.id] = { pts, n, at: +((clock.now() - CTL.comp.startAt) / 1000).toFixed(1) }; touchSave(); compDirty = true; }
      const gain = late ? 0 : pts - (old2 ? Math.min(old2.pts, pts) : 0), cl = compList(), nx2 = cl.slice(cl.indexOf(m) + 1).concat(cl).find(x => !SAVE.cp.done[x.id] && x !== m);
      box.innerHTML = `<div class="big">${late ? '⏱ Trop tard…' : '🎉 Défi réussi !'}</div><div class="stars" style="font-size:34px">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</div><div style="font-size:22px;color:#2bff7a;font-weight:800">${late ? 'Le temps était écoulé' : gain > 0 ? '+' + gain + ' points' : 'Pas mieux que ton essai précédent'}</div><div class="dim">${s1 ? '✅' : '⬜'} ${this.nb} blocs (⭐ si ≤ ${m.par})<br>${s2 ? '✅' : '⬜'} ${txt2}</div><button id="rClose">Améliorer</button>${nx2 && !late ? '<button class="go" id="rNext">Défi suivant ▶</button>' : ''}<button id="rList">Tous les défis</button>`;
      $('#rClose').onclick = () => { if (m.rnd) this.seed = 1 + Math.random() * 9000 | 0; this.reset(); }; $('#rList').onclick = () => setTab('missions');
      const b2 = $('#rNext'); if (b2) b2.onclick = () => setTab('work', { id: nx2.id, comp: true });
      return;
    }
    const list = M.MISSIONS, nx = list[list.indexOf(m) + 1];
    box.innerHTML = `<div class="big">🎉 Mission réussie !</div><div class="stars" style="font-size:34px">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</div><div class="dim">${s1 ? '✅' : '⬜'} ${this.nb} blocs (⭐ si ≤ ${m.par})<br>${s2 ? '✅' : '⬜'} ${txt2}</div><button id="rClose">Rejouer</button>${nx && lvlOpen(nx.lv) ? '<button class="go" id="rNext">Mission suivante ▶</button>' : ''}<button id="rList">Liste</button>`;
    $('#rClose').onclick = () => { if (m.rnd) this.seed = 1 + Math.random() * 9000 | 0; this.reset(); }; $('#rList').onclick = () => setTab('missions');
    const b = $('#rNext'); if (b) b.onclick = () => setTab('work', nx.id);
  },
  camButtons() { $$('#camBar [data-cam], #fsBar [data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === this.cam.mode)); },
  curDrone() {
    if (this.ctx.kind === 'show') { if (this.show) return showFrame(this.show, this.showT * 30)[this.meNum - 1]; const h = S.showHome(this.meNum - 1, SH().n); return { x: h.x, y: .15, z: h.z, h: 0, pitch: 0, roll: 0, led: '#24e6ff', flying: false }; }
    return this.sim ? this.sim.d : this.idle;
  },
  state() { return this.sim ? this.sim.st : this.idleSt; },
  frameStep(dt, t) {
    const spd = +$('#spd').value;
    if (this.running && this.sim) {
      this.acc += Math.min(.1, dt) * spd;
      while (this.acc >= S.DT && !this.sim.result) { this.acc -= S.DT; this.pv = R.snapD(this.sim.d); this.sim.tick(); this.events(this.sim.st, this.sim.d, this.view); if (this.sim.st.msg !== this.lastSimMsg) { this.lastSimMsg = this.sim.st.msg; $('#status').textContent = this.sim.st.msg; } }
      if (this.sim.runner.cur !== this.cur) { this.cur = this.sim.runner.cur; this.hl(this.cur || null); }
      if (this.sim.result) { this.events(this.sim.st, this.sim.d, this.view); this.end(); }
    }
    let others = [], me = null;
    if (this.ctx.kind === 'show') {
      const sh = SH();
      if (this.show) {
        if (this.running) { this.showT += Math.min(.1, dt) * (spd > 2 ? 2 : spd); if (this.showT >= this.show.duration) { this.showT = this.show.duration; this.running = false; this.finished = true; Au.music(false); const mine = this.show.collisions.length; toast(mine ? `Répétition terminée : ${mine} collision(s) !` : 'Répétition terminée : aucune collision 👏', 4000, mine ? 'bad' : 'good'); if (this.show.late.some(x => x)) toast('Certains trajets sont trop longs pour la durée demandée.', 4000, 'bad'); } }
        const f = Math.floor(this.showT * 30), all = showFrame(this.show, this.showT * 30);
        for (const c of this.show.collisions) if (c.f > this.showPrev && c.f <= f) { this.view.fx('crash', c.x, c.y, c.z); Au.play('bump'); }
        this.showPrev = f; me = all[this.meNum - 1]; others = all; this.view.showPlay(this.show, this.showT, dt, { playing: this.running, ended: this.finished, mus: SAVE.mus, all });
        const ids = this.show.cur[Math.min(f, this.show.cur.length - 1)][this.meNum - 1]; if (this.running && ids !== this.cur) { this.cur = ids; this.hl(ids || null); }
        $('#status').textContent = `🎵 ${this.showT.toFixed(1)} s / ${this.show.duration} s · collisions : ${this.show.collisions.filter(c => c.f <= f).length}`;
      } else { me = this.curDrone(); others = Array.from({ length: sh.n }, (_, i) => { const h = S.showHome(i, sh.n); return { id: 's' + i, x: h.x, y: .15, z: h.z, h: 0, led: '#3b57a0', flying: false, color: i === this.meNum - 1 ? '#ff8a1e' : '#6c7bff' }; }); this.view.showPlay(null, 0, dt, { playing: false, mus: SAVE.mus, all: others }); }
      this.lastAll = others;
      this.view.setOthers(others, t, 2.6); this.view.drone.visible = false;
    } else { me = this.curDrone(); if (this.running && this.sim && this.pv) me = R.mixD(this.pv, me, Math.min(1, this.acc / S.DT)); }
    R.setDrone(this.view.drone, me, t, this.ctx.kind === 'show' ? 2.2 : 1);
    const st = this.state(); this.view.setState(st, this.world.gates.length ? st.gate : null); this.view.anim(dt, t);
    Au.motor(Math.min(1, Math.hypot(me.vx || 0, me.vy || 0, me.vz || 0) / 6), this.running && me.y > .2 && this.ctx.kind !== 'show');
    this.draw(me, dt);
  },
  events(st, d, view) {
    for (const e of st.events) { if (e.seen) continue; e.seen = 1;
      if (e.k === 'gate') { Au.play('gate'); const g = this.world.gates[e.i]; view.fx('gate', g.x, g.y, g.z); }
      else if (e.k === 'pop') { Au.play('pop'); const b = this.world.balloons[e.i]; view.fx('pop', b.x, b.y, b.z); }
      else if (e.k === 'photo') { Au.play('photo'); this.flash = 1; }
      else if (e.k === 'crash') { Au.play('crash'); view.fx('crash', d.x, d.y, d.z); this.cam.shake(1); }
      else Au.play(e.k);
    }
  },
  draw(me, dt) {
    const c = $('#c3'); if (!R.fit(this.r3, c)) return;
    const W = c.clientWidth, H = c.clientHeight, isShow = this.ctx.kind === 'show';
    const camOpt = { size: this.frame.r, blocked: (x, y, z) => !!S.solidHit(this.world, x, y, z, .15), half: SH().n > 40 ? 34 : SH().n > 24 ? 28 : 20, all: this.lastAll, t: this.show ? this.showT : performance.now() / 1000 };
    if (this.cam.mode === 'top') this.cam.target.set(this.frame.x, 0, this.frame.z);
    this.cam.update(me, dt, camOpt);
    this.view.drone.visible = this.cam.mode !== 'fpv' && !isShow;
    R.renderRect(this.r3, this.view, this.cam, 0, 0, W, H, H);
    const o = $('#o3'), g = o.getContext('2d'); if (o.width !== W || o.height !== H) { o.width = W; o.height = H; } g.clearRect(0, 0, W, H);
    this.flash = Math.max(0, this.flash - dt * 3);
    const st = this.state(), crashed = this.finished && this.sim && !this.sim.result.ok && /Crash|signal/.test(this.sim.result.why);
    const opts = { bat: isShow ? undefined : me.bat, noise: crashed ? .85 : 0, flash: this.flash, title: isShow ? 'DRONE n° ' + this.meNum : 'NIJAL FPV' };
    const ng = this.world.gates[st.gate]; if (ng && !isShow) opts.target = targetInfo(this.world, me, ng, 'PORTE ' + (st.gate + 1));
    const full = this.cam.mode === 'fpv';
    if (full) R.osd(g, W, H, me, Object.assign({}, opts, { lines: this.ctx.kind === 'mission' && this.sim ? [`⏱ ${this.sim.d.t.toFixed(1)} s`] : [] }));
    else if (this.cam.mode === 'film' || (isShow && document.fullscreenElement)) { /* plein spectacle : aucune inscription */ }
    else { /* pas d'incrustation : un simple texte discret dans le coin, la vue reste dégagée */
      const L = isShow ? [`DRONE n° ${this.meNum} · ${me.y.toFixed(1)} m`] : [`${me.y.toFixed(1)} m` + (this.ctx.kind === 'mission' && this.sim ? ` · ⏱ ${this.sim.d.t.toFixed(1)} s` : '')];
      g.save(); g.font = 'bold 15px system-ui,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'bottom'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.75)'; g.fillStyle = '#e8f6ff';
      L.forEach((t, k) => { g.strokeText(t, 10, H - 10 - k * 20); g.fillText(t, 10, H - 10 - k * 20); }); g.restore();
    }
  },
  tele() {
    const d = this.curDrone(), st = this.state();
    return { scr: this.ctx.kind === 'show' ? 'show' : 'work', title: this.ctx.kind === 'mission' ? (this.ctx.comp ? '🏆 ' : '') + M.MISSION[this.ctx.id].title : this.ctx.kind === 'show' ? 'Spectacle' : 'Atelier libre', wk: this.wk(), d: pack(d), led: d.led, run: this.running, cur: this.running ? this.cur : null, st: { gate: st.gate, popped: Object.keys(st.popped).map(Number), found: Object.keys(st.found).map(Number), parcels: st.parcels.map(p => ({ x: p.x, y: p.y, z: p.z })) }, msg: this.finished && this.sim ? this.sim.result.why : st.msg, level: this.level(), key: this.key() };
  },
};
$('#run').onclick = () => { $('#run').blur(); work.run(); };
$('#stop').onclick = () => { const m = work.ctx.kind === 'mission' && M.MISSION[work.ctx.id]; if (m && m.rnd && work.finished) work.seed = 1 + Math.random() * 9000 | 0; work.reset(); };
$('#terrSel').onchange = e => { work.ctx.terrain = e.target.value; SAVE.terrain = e.target.value; touchSave(); work.seed = 1 + Math.random() * 9000 | 0; work.newMapBtn(); work.reset(); };
$('#newMap').onclick = () => { work.seed = 1 + Math.random() * 9000 | 0; work.reset(); toast('Nouveau terrain !'); };
$('#reset').onclick = () => { if (confirm('Effacer ton programme et revenir à celui de départ ?')) { work.loadProg(work.defaultProg()); work.store(); work.reset(); } };
$('#examples').onchange = e => { const k = e.target.value; e.target.value = ''; if (!k || CTL.noExamples) return; if (!confirm('Remplacer ton programme par cet exemple ?')) return; work.loadProg(M.SHOWS[k].prog()); work.ws.scroll(8, 8); work.store(); work.reset(); };
$('#meSel').onchange = e => { work.meNum = +e.target.value; $('#fsMe').value = work.meNum; };
$('#musSel').onchange = e => { e.target.blur(); SAVE.mus = e.target.value; touchSave(); if (work.active && work.ctx.kind === 'show') { const run = work.running, sh = work.show; work.store(); work.show = sh; if (run) Au.music(true, () => work.showT, SAVE.mus); } };
$('#fsMe').onchange = e => { work.meNum = +e.target.value; $('#meSel').value = work.meNum; };
$$('#camBar [data-cam], #fsBar [data-cam]').forEach(b => b.onclick = () => { work.cam.mode = b.dataset.cam; work.cam.pos = null; work.camButtons(); b.blur(); });
/* plein écran de la scène (répétition du spectacle, missions, atelier libre) */
const toggleStageFull = () => { const b = $('#stageBox'); if (document.fullscreenElement) document.exitFullscreen(); else (b.requestFullscreen || b.webkitRequestFullscreen).call(b); };
$('#wFull').onclick = e => { e.target.blur(); toggleStageFull(); };
$('#fsExit').onclick = () => document.exitFullscreen && document.exitFullscreen();
$('#fsRun').onclick = e => { e.target.blur(); work.run(); }; $('#fsStop').onclick = e => { e.target.blur(); $('#stop').click(); };
window.addEventListener('keydown', e => { if (e.code === 'KeyF' && tab === 'work' && !typing(e) && !e.ctrlKey && !e.metaKey) toggleStageFull(); });
{ let drag = null; const c = $('#stageBox');
  c.addEventListener('pointerdown', e => { if (work.cam.mode === 'orbit') drag = [e.clientX, e.clientY]; });
  window.addEventListener('pointerup', () => drag = null);
  window.addEventListener('pointermove', e => { if (!drag) return; const o = work.cam.orbit; o.a -= (e.clientX - drag[0]) * .008; o.e = S.clamp(o.e + (e.clientY - drag[1]) * .006, .08, 1.5); drag = [e.clientX, e.clientY]; });
  c.addEventListener('wheel', e => { if (work.cam.mode === 'orbit') { work.cam.orbit.d = S.clamp(work.cam.orbit.d * (e.deltaY > 0 ? 1.1 : .9), 4, 110); e.preventDefault(); } }, { passive: false });
}
$('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ nijal: 1, key: work.key(), prog: work.curProg(), py: pyui.on ? pyui.ta.value : undefined })], { type: 'application/json' })); a.download = `nijal_${NAME}_${work.key()}.json`.replace(/\s+/g, '_'); a.click(); };
$('#dlHtml').onclick = async () => {
  try {
    if (pyui.on) { pyui.refresh(true); if (pyui.err) { toast(pyui.err, 5000, 'bad'); return; } }
    const prog = work.curProg(), sh = SH();
    const [tpl, bundle] = await Promise.all([fetch('/showplayer.html').then(r => r.text()), fetch('/common.bundle.js').then(r => r.text())]);
    const data = JSON.stringify({ nom: NAME, n: sh.n, duration: sh.duration, prog, lang: window.LANG || 'fr' }).replace(/</g, '\\u003c');
    const html = tpl.replace('/*BUNDLE*/', () => bundle.replace(/<\/script/gi, '<\\/script')).replace('/*DATA*/', () => data);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = `spectacle_${NAME}.html`.replace(/\s+/g, '_'); a.click();
    toast('Fichier HTML créé : ouvre-le dans un navigateur (même sans NIJAL).', 4500, 'good');
  } catch (x) { toast('Impossible de créer le fichier HTML.', 3500, 'bad'); }
};
$('#ul').onclick = () => $('#file').click();
$('#file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.nijal) throw 0; if (pyui.on && typeof j.py === 'string') pyui.setText(j.py); else work.loadProg(j.prog); work.ws.scroll(8, 8); work.store(); work.reset(); toast('Programme chargé.', 2500, 'good'); } catch (x) { toast('Ce fichier n’est pas un programme NIJAL.', 3500, 'bad'); } };

/* ================= pilotage manuel ================= */
const keys = new Set();
const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
window.addEventListener('keydown', e => {
  lastInput = Date.now(); if ((tab !== 'fly' && tab !== 'race') || typing(e) || !TK) return;
  if (/Arrow|Space|Key[WASD]/.test(e.code)) e.preventDefault();
  if (!e.repeat) { if (e.code === 'Space') { if (fly.sel.t === 'race') fly.useItem(); else fly.photo(); } if (e.code === 'KeyT') fly.toggleTherm(); if (e.code === 'KeyC') fly.nextCam(); if (e.code === 'Enter') { e.preventDefault(); fly.restart(); } if (e.code === 'KeyR') fly.unstick(); }
  keys.add(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('pointerdown', () => lastInput = Date.now());
/* manettes tactiles (tablettes, smartphones) */
const touch = { ax: 0, ay: 0, bx: 0, by: 0 };
const COARSE = (window.matchMedia && matchMedia('(pointer:coarse)').matches) || /[?&]touch\b/.test(location.search) || navigator.maxTouchPoints > 1;
if (COARSE) document.documentElement.classList.add('coarse');
function setHeaderVar() { const h = document.querySelector('header'); if (h) document.documentElement.style.setProperty('--hh', h.offsetHeight + 'px'); }
window.addEventListener('resize', setHeaderVar); window.addEventListener('orientationchange', () => setTimeout(setHeaderVar, 200)); setTimeout(setHeaderVar, 50); if (window.ResizeObserver) new ResizeObserver(setHeaderVar).observe(document.querySelector('header'));
function makeStick(id, label, setv) {
  const el = document.createElement('div'); el.className = 'stick'; el.id = id; el.innerHTML = `<small>${label}</small><i></i>`; const knob = el.firstChild.nextSibling; let pid = null;
  const move = e => { const r = el.getBoundingClientRect(), R = r.width / 2; let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R, L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L; } knob.style.transform = `translate(${dx * R * .6}px,${dy * R * .6}px)`; const dz = v => Math.abs(v) < .18 ? 0 : v; setv(dz(dx), dz(-dy)); lastInput = Date.now(); };
  const end = () => { pid = null; knob.style.transform = ''; setv(0, 0); };
  el.addEventListener('pointerdown', e => { pid = e.pointerId; el.setPointerCapture(pid); move(e); e.preventDefault(); });
  el.addEventListener('pointermove', e => { if (e.pointerId === pid) move(e); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  return el;
}
{
  const box = $('#flyBox'), pad = document.createElement('div'); pad.id = 'tpad'; pad.className = 'on';
  pad.append(makeStick('stL', 'Gaz ↕ · Tourner ↔', (x, y) => { touch.ax = x; touch.ay = y; }), makeStick('stR', 'Avancer ↕ · Pencher ↔', (x, y) => { touch.bx = x; touch.by = y; }));
  const bt = document.createElement('div'); bt.id = 'tbtn'; bt.innerHTML = '<button id="tAct">🎯</button><button id="tCam">🎥</button><button id="tRst">⟲</button>'; pad.append(bt);
  box.append(pad);
  const act = e => { e.preventDefault(); if (fly.sel.t === 'race') fly.useItem(); else fly.photo(); };
  $('#tAct').addEventListener('pointerdown', act); $('#tCam').addEventListener('pointerdown', e => { e.preventDefault(); fly.nextCam(); }); $('#tRst').addEventListener('pointerdown', e => { e.preventDefault(); fly.restart(); });
}
let padPrev = [];
function readInput(mode) {
  const k = c => keys.has(c) ? 1 : 0;
  let t = k('KeyW') - k('KeyS'), y = k('KeyD') - k('KeyA'), p = k('ArrowUp') - k('ArrowDown'), r = k('ArrowRight') - k('ArrowLeft');
  if (touch.ax || touch.ay || touch.bx || touch.by) { t = touch.ay || t; y = touch.ax || y; p = touch.by || p; r = touch.bx || r; }
  { const a = y; y = r; r = a; } /* mêmes touches dans les 3 modes : ←/→ tourner, Q/D pas de côté */
  const pad = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
  if (pad) {
    const dz = v => Math.abs(v || 0) < .12 ? 0 : v, a = pad.axes;
    let px = dz(a[0]), pt = -dz(a[1]), rx = dz(a[2]), pp = -dz(a[3]);
    [px, rx] = [rx, px];
    if (px || pt || rx || pp) { y = px || y; t = pt || t; r = rx || r; p = pp || p; lastInput = Date.now(); }
    const bt = pad.buttons.map(b => b.pressed), edge = i => bt[i] && !padPrev[i];
    if (edge(0)) { if (fly.sel.t === 'race') fly.useItem(); else fly.photo(); } if (edge(3)) fly.toggleTherm(); if (edge(2)) fly.nextCam(); if (edge(9)) fly.restart();
    padPrev = bt;
  }
  return { t, y, p, r };
}
let race = null, SALONS = [], salonsTag = '';
const MK = { circuit: 'ovale', laps: 2, bots: window.SOLO ? 3 : 0, delire: true };
function multiMenu() {
  const box = $('#multi'); if (!box) return;
  if (window.SOLO) { const h = box.previousElementSibling; if (h) h.textContent = '🏁 Course contre les robots'; }
  if (!CTL.salons) { box.innerHTML = '<p class="dim" style="font-size:13px">Le contrôleur a fermé les courses entre joueurs.</p>'; return; }
  const opt = (v, cur, txt) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${txt}</option>`;
  box.innerHTML = SALONS.map(x => `<button class="item" data-salon="${x.id}">${x.delire ? '🔫' : '🏁'} Course de ${esc(x.owner)} <b>${x.n}/8</b><span>${esc(S.CIRCUITS[x.circuit].nom)} · ${x.laps} tour(s)${x.delire ? ' · mode délire' : ''}${x.bots ? ' · ' + x.bots + ' robot(s)' : ''} — <b>Rejoindre</b></span></button>`).join('')
    + `<div id="mkForm"><select id="mkC" style="width:100%">${demoCirc().map(([k, c]) => opt(k, MK.circuit, c.nom + ' ' + '◆'.repeat(c.diff))).join('')}</select>
      <select id="mkL">${[1, 2, 3, 4, 5].map(n => opt(n, MK.laps, n + ' tour' + (n > 1 ? 's' : ''))).join('')}</select>
      <select id="mkB">${[0, 1, 2, 3, 4].map(n => opt(n, MK.bots, n ? n + ' robot' + (n > 1 ? 's' : '') : 'sans robot')).join('')}</select>
      <label><input type="checkbox" id="mkD" ${MK.delire && !CTL.demo ? 'checked' : ''} ${CTL.demo ? 'disabled' : ''}> 🔫 Mode délire (mitrailleuse, missiles…)${CTL.demo ? ' 🔒' : ''}</label>
      <button class="go" id="mkGo" style="width:100%">➕ Créer une course</button></div>`;
  $('#mkC').onchange = e => MK.circuit = e.target.value; $('#mkL').onchange = e => MK.laps = +e.target.value; $('#mkB').onchange = e => MK.bots = +e.target.value; $('#mkD').onchange = e => MK.delire = e.target.checked;
  $('#mkGo').onclick = e => { e.target.blur(); salonCmd('create', { circuit: MK.circuit, laps: MK.laps, bots: MK.bots, botLevel: 1, delire: MK.delire, mode: 'libre' }); };
  $$('[data-salon]').forEach(b => b.onclick = () => { b.blur(); salonCmd('join', { id: +b.dataset.salon }); });
}
async function salonCmd(cmd, extra = {}) {
  try { await api('/api/salon', { tk: TK, cmd, ...extra }); if (cmd === 'create' || cmd === 'join') toast('🏁 Course rejointe : attends le départ…', 2500, 'good'); }
  catch (e) { toast(e.message || 'Serveur injoignable.', 4000, 'bad'); }
}
$('#fGo').onclick = e => { e.target.blur(); salonCmd('go'); };
$('#fAgain').onclick = e => { e.target.blur(); salonCmd('again'); };
$('#fLeave').onclick = e => { e.target.blur(); salonCmd('leave'); };
/* petit plan du circuit, dessiné à partir des portes */
function trackSvg(c) { const G = [c.start, ...c.gates], n = c.gates.length, k = 46 / (2 * c.size + 4), X = v => (v * k + 23).toFixed(1), g = c.gates; let d = ''; for (let i = 0; i < n; i++) { const a = g[(i + n - 1) % n], b = g[i], e = g[(i + 1) % n], f = g[(i + 2) % n]; if (!i) d = `M${X(b.x)} ${X(b.z)}`; d += `C${X(b.x + (e.x - a.x) / 6)} ${X(b.z + (e.z - a.z) / 6)} ${X(e.x - (f.x - b.x) / 6)} ${X(e.z - (f.z - b.z) / 6)} ${X(e.x)} ${X(e.z)}`; } return `<svg class="trk" viewBox="0 0 46 46" aria-hidden="true"><path d="${d}"/><circle cx="${X(c.start.x)}" cy="${X(c.start.z)}" r="2.4"/></svg>`; }
const fly = {
  sel: { t: 'g', id: 'libre' }, active: false, r3: null, view: null, cam: new R.Cam('fpv'), inset: new R.Cam('chase'), d: null, dv: null, pv: null, st: null, acc: 0, flash: 0, therm: false, ghost: null, rec: [], smooth: new Smooth(), others: [],
  menu() {
    $('#modes').innerHTML = Object.entries(S.FLIGHT).map(([k, v]) => `<button data-fm="${k}" class="${SAVE.mode === k ? 'on' : ''}" style="margin-right:4px">${v.nom}</button>`).join('');
    $$('[data-fm]').forEach(b => b.onclick = () => { SAVE.mode = b.dataset.fm; touchSave(); b.blur(); this.menu(); this.restart(); });
    $('#games').innerHTML = Object.entries(M.GAMES).map(([k, g]) => { const sc = k === 'brevet' ? (SAVE.brevet ? '✅ obtenu' : '') : SAVE.scores[k] !== undefined ? 'record : ' + SAVE.scores[k] : ''; return `<button class="item ${this.sel.t === 'g' && this.sel.id === k ? 'on' : ''}" data-g="${k}">${g.ico} ${g.nom}<span>${g.desc} ${sc ? '<b style="color:#ffd21e">' + sc + '</b>' : ''}</span></button>`; }).join('');
    $('#circuits').innerHTML = demoCirc().map(([k, c]) => `<button class="item ${this.sel.t === 'c' && this.sel.id === k ? 'on' : ''}" data-c="${k}">${trackSvg(c)}🏁 ${c.nom} ${'◆'.repeat(c.diff)}<span>${c.laps} tours · ton record : ${fmt(SAVE.best[k] ? SAVE.best[k].t : null)}</span></button>`).join('');
    multiMenu();
    $('#skins').innerHTML = R.SKIN_IDS.filter((k, i) => !CTL.demo || i < 3).map(k => `<button class="skin ${(SAVE.skin || 'classique') === k ? 'on' : ''}" data-skin="${k}" title="${R.SKINS[k].nom}"><span>${R.SKINS[k].ico}</span>${R.SKINS[k].nom}</button>`).join('');
    $$('[data-skin]').forEach(b => b.onclick = () => { b.blur(); SAVE.skin = b.dataset.skin; touchSave(); if (this.view) this.view.setSkin(SAVE.skin); if (this.cam.mode === 'fpv') toast('Appuie sur C pour changer de vue et voir ton drone.', 2500); this.menu(); });
    $$('[data-g]').forEach(b => b.onclick = () => { b.blur(); this.open({ t: 'g', id: b.dataset.g }); });
    $$('[data-c]').forEach(b => b.onclick = () => { b.blur(); this.open({ t: 'c', id: b.dataset.c }); });
    $('#keys').innerHTML = ('<kbd>Z</kbd>/<kbd>S</kbd> monter / descendre<br><kbd>↑</kbd>/<kbd>↓</kbd> avancer / reculer<br><kbd>←</kbd>/<kbd>→</kbd> tourner<br><kbd>Q</kbd>/<kbd>D</kbd> pas de côté') + '<br><kbd>C</kbd> caméra · <kbd>R</kbd> revenir à la dernière porte<br><kbd>Espace</kbd> photo · <kbd>T</kbd> thermique<br><kbd>Espace</kbd> en course délire : lancer l’objet<br>🎮 Manette USB reconnue';
  },
  open(sel) {
    this.sel = sel; this.active = true; if (!this.r3) this.r3 = R.makeRenderer($('#cf'));
    if (sel.t !== 'race') this.menu(); this.restart();
  },
  leave() { this.active = false; keys.clear(); Au.motor(0, false); },
  wk() { const s = this.sel; return s.t === 'race' ? { t: 'c', id: race.circuit, laps: race.laps } : s.t === 'c' ? { t: 'c', id: s.id, laps: S.CIRCUITS[s.id].laps } : { t: 'g', id: s.id, seed: this.seed }; },
  build() { if (this.view) this.view.dispose(); this.world = worldFrom(this.wk()); this.view = new R.WorldView(this.world, { skin: SAVE.skin }); this.therm = false; },
  restart() {
    if (!this.active) return; if (this.sel.t === 'race' && this.d) { toast('Pas de redémarrage en course. R = revenir à la dernière porte.'); return; }
    this.seed = 1 + Math.random() * 999 | 0; this.build();
    this.pv = null; this.d = S.newDrone(this.world, 'manual'); this.st = S.newState(this.world); this.acc = 0; this.t0 = null; this.done = null; this.rec = []; this.hold = 0; this.step = 0; this.finish = null; this.lapTimes = []; this.cam.pos = null;
    if (this.sel.t === 'race') { const k = race.grid, h = this.world.start.h, a = S.fwd(h), r = S.rgt(h), lat = ((k % 5) - 2) * 1.05, back = Math.floor(k / 5) * 1.2; this.d.x += r.x * lat - a.x * back; this.d.z += r.z * lat - a.z * back; }
    this.ghost = null; this.del = null; this.item = null; this.roll = null; this.spin = 0; this.shield = 0; this.fog = 0; this.out = [];
    if (this.sel.t === 'race' && race.delire) { this.del = new I.Delire(this.world, race.meKey); this.boxes = I.itemBoxes(this.world).map(b => ({ ...b, on: true, back: 0 })); }
    if (this.sel.t === 'c') {
      const id = this.sel.id, best = SAVE.best[id], cr = CTL.records && CTL.records[id];
      if (best && best.ghost) this.ghost = { ...best, name: '👻 mon record' };
      if (cr && (!best || cr.t < best.t)) api('/api/ghost', { tk: TK, circuit: id }).then(r => { if (r.ghost && this.sel.t === 'c' && this.sel.id === id && this.t0 === null) this.ghost = { ...r, name: '👻 ' + r.name }; }).catch(() => { });
    }
    $('#fTherm').classList.toggle('hidden', !(this.sel.t === 'g' && this.sel.id === 'secours'));
    $('#flyRank').classList.toggle('hidden', this.sel.t !== 'race'); raceButtons();
    $('#fStatus').textContent = '';
  },
  unstick() { if (this.d && !this.done && this.st.tookoff) { S.respawn(this.world, this.d, this.st); } },
  nextCam() { const l = ['fpv', 'chase', 'top']; this.cam.mode = l[(l.indexOf(this.cam.mode) + 1) % 3]; this.cam.pos = null; },
  toggleTherm() { if (this.sel.t === 'g' && this.sel.id === 'secours') { this.therm = !this.therm; this.view.thermal(this.therm); } },
  photo() { if (!this.active || this.done || !this.world.persons.length && !this.world.photos.length) return; if (performance.now() - (this.lastShot || 0) < 700) return; this.lastShot = performance.now(); S.shoot(this.world, this.st, this.d); $('#fStatus').textContent = this.st.msg; },
  nameOf(k) { if (k === race?.meKey) return NAME; const o = this.others.find(o => o.id === k); return o ? o.name : '?'; },
  send(e) { e.id = (race.meKey || 'x') + '.' + race.id + '.' + (this.evc = (this.evc || 0) + 1); e.by = race.meKey; this.out.push(e); this.del.ingest([e], k => this.nameOf(k), clock.now()); return e; },
  ahead() { const L = this.rankList || [], i = L.findIndex(p => p.me); return i > 0 ? L.slice(0, i).filter(p => !p.bot && p.finish == null) : []; },
  useItem() {
    if (!this.del || !this.item || this.roll || this.spin > 0 || this.finish !== null || this.raceTime() < 0) return;
    const d = this.d, it = this.item, now = clock.now(), a = S.fwd(d.h);
    if (it.k === 'mitrailleuse' || it.k === 'tourelle') {
      const rear = it.k === 'tourelle';
      for (let i = 0; i < 4; i++) setTimeout(() => {
        const dd = this.d; if (!this.active || !dd || this.finish !== null) return;
        const hh = (dd.h + (rear ? 180 : 0) + (Math.random() - .5) * 3 + 360) % 360, aa = S.fwd(hh);
        this.send({ k: 'tir', x: +(dd.x + aa.x * .7).toFixed(2), y: +dd.y.toFixed(2), z: +(dd.z + aa.z * .7).toFixed(2), h: Math.round(hh * 10) / 10, t0: clock.now() });
        if (i % 2 === 0) Au.play('photo');
      }, i * 90);
    }
    else if (it.k === 'canon') { this.send({ k: 'tir', x: +(d.x + a.x * .8).toFixed(2), y: +d.y.toFixed(2), z: +(d.z + a.z * .8).toFixed(2), h: Math.round(d.h * 10) / 10, big: 1, t0: now }); Au.play('crash'); }
    else if (it.k === 'missile') { const tg = this.ahead().pop(); this.send({ k: 'missile', x: +d.x.toFixed(2), y: +d.y.toFixed(2), z: +d.z.toFixed(2), h: Math.round(d.h), target: tg ? tg.id : '', t0: now }); Au.play('go'); if (!tg) this.banner('Personne devant toi…'); }
    else if (it.k === 'salve') { const L = this.ahead().slice(-3); L.forEach(tg => this.send({ k: 'missile', x: +d.x.toFixed(2), y: +d.y.toFixed(2), z: +d.z.toFixed(2), h: Math.round(d.h), target: tg.id, t0: now })); Au.play('go'); if (!L.length) this.banner('Personne devant toi…'); }
    else if (it.k === 'brouilleur') { const L = this.ahead(); this.send({ k: 'crachin', targets: L.map(p => p.id).join(','), t0: now }); this.banner(L.length ? `📡 Brouillage sur ${L.length} pilote(s) !` : 'Personne devant toi…'); }
    else if (it.k === 'turbo' || it.k === 'turbo3') { d.boost = 2.2; Au.play('gate'); }
    else if (it.k === 'bouclier') { this.shield = 10; Au.play('ok'); }
    if (--it.n <= 0) this.item = null;
  },
  hit(item, from, src) {
    if (this.finish !== null || this.spin > 0) return;
    if (this.shield > 0) { this.shield = 0; this.banner('🛡️ Bouclier !'); Au.play('bump'); this.send({ k: 'touche', item, from, src, blocked: 1 }); this.del.remove(src); return; }
    this.spin = I.SPIN[item] || 1; this.d.boost = 0; Au.play('crash');
    this.banner({ missile: '💥 Missile !', mitrailleuse: '🔫 Rafale !', canon: '💥 Plasma !' }[item] + ' (' + this.nameOf(from) + ')');
    this.send({ k: 'touche', item, from, src }); this.del.remove(src);
  },
  delireStep() {
    const d = this.d, D = this.del, now = clock.now(), me = race.meKey, pf = performance.now();
    this.shield = Math.max(0, this.shield - S.DT); this.fog = Math.max(0, this.fog - S.DT);
    if (this.roll && pf > this.roll.until) { this.item = { k: this.roll.k, n: I.ITEMS[this.roll.k].charges || 1 }; this.roll = null; Au.play('ok'); }
    for (const b of this.boxes) {
      if (!b.on && pf > b.back) b.on = true;
      if (b.on && Math.hypot(d.x - b.x, d.y - b.y, d.z - b.z) < 1.15) {
        b.on = false; b.back = pf + 4000; Au.play('pop');
        if (!this.item && !this.roll) { const n = this.rankN || 1, f = n < 2 ? .5 : ((this.rankPos || 1) - 1) / (n - 1); this.roll = { k: I.pickItem(f), until: pf + 1100 }; }
      }
    }
    if (this.finish !== null) return;
    (this.hist || (this.hist = [])).push([now, d.x, d.y, d.z]); if (this.hist.length > 75) this.hist.shift();
    for (const sh of D.shots.values()) {
      if (sh.by !== me) {
        /* tout le trajet depuis le dernier contrôle, comparé à là où MON drone était à ce moment-là (le réseau a du retard) */
        if (sh.done) continue;
        const tEnd = sh.t0 + sh.range / sh.v * 1000, t1 = Math.min(now, tEnd); let hitNow = false;
        for (let tau = sh.chk || sh.t0; tau <= t1; tau += 15) {
          const k = (tau - sh.t0) / 1000, sx = sh.x + sh.vx * k, sz = sh.z + sh.vz * k, h = this.hist.find(e => e[0] >= tau) || this.hist[this.hist.length - 1];
          if (Math.hypot(sx - h[1], sz - h[3]) < (sh.big ? 2 : 1.05) && Math.abs(sh.y - h[2]) < (sh.big ? 2 : 1.3)) { hitNow = true; break; }
        }
        sh.chk = t1; if (t1 >= tEnd) sh.done = true;
        if (hitNow) { this.hit(sh.big ? 'canon' : 'mitrailleuse', sh.by, sh.id); break; }
        continue;
      }
      const q = D.shotPos(sh, now); if (!q) continue;
    }
    for (const m of D.missiles.values()) if (m.target === me && Math.hypot(m.x - d.x, m.y - d.y, m.z - d.z) < .95) { this.hit('missile', m.by, m.id); break; }
  },
  onEvents(list) {
    const me = race.meKey;
    for (const e of list) {
      if (e.k === 'touche' && e.from === me && e.by !== me) { this.banner(e.blocked ? `🛡️ ${this.nameOf(e.by)} s’est protégé` : `🎯 Touché : ${this.nameOf(e.by)} !`); Au.play('ok'); }
      if (e.k === 'crachin' && e.by !== me && (e.targets || '').split(',').includes(me)) {
        if (this.shield > 0) { this.shield = 0; this.banner('🛡️ Bouclier !'); } else { this.fog = 4.5; this.banner('📡 BROUILLAGE ! (' + this.nameOf(e.by) + ')'); Au.play('bump'); }
      }
    }
  },
  drawItems(g, W, H) {
    const k = Math.max(.6, Math.min(1.4, W / 900)), s = 62 * k, x = W / 2 - s / 2, y = H - s - 44 * k;
    g.save(); g.fillStyle = 'rgba(6,10,28,.7)'; g.strokeStyle = this.item ? '#ffd21e' : 'rgba(255,255,255,.4)'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x, y, s, s, 10); g.fill(); g.stroke();
    const keys = Object.keys(I.ITEMS), ico = this.roll ? I.ITEMS[keys[Math.floor(performance.now() / 70) % keys.length]].ico : this.item ? I.ITEMS[this.item.k].ico : '';
    g.font = `${Math.round(s * .62)}px system-ui,"Segoe UI Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; if (ico) g.fillText(ico, W / 2, y + s / 2 + 2);
    g.font = `bold ${Math.round(12 * k)}px system-ui,sans-serif`; g.textBaseline = 'alphabetic';
    if (this.item && !this.roll) { g.fillStyle = '#ffd21e'; g.fillText((this.item.n > 1 ? '×' + this.item.n + ' · ' : '') + 'ESPACE', W / 2, y + s + 15 * k); }
    if (this.shield > 0) { g.fillStyle = '#5ff2ff'; g.fillText('🛡️ ' + this.shield.toFixed(0) + ' s', W / 2, y + s + 30 * k); }
    const lg = this.del.log.filter(l => performance.now() - l.at < 5000);
    g.textAlign = 'right'; g.font = `bold ${Math.round(14 * k)}px system-ui,sans-serif`;
    lg.forEach((l, i) => { g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(l.text, W - 12, H * .6 + i * 19 * k); g.fillStyle = '#fff'; g.fillText(l.text, W - 12, H * .6 + i * 19 * k); });
    g.restore();
  },
  drawFog(g, W, H) {
    /* brouillage : parasites néon (barres décalées, lignes de balayage, grésil) */
    const a = Math.min(1, this.fog / 1.2), t = performance.now() / 1000;
    g.save(); g.fillStyle = `rgba(20,4,40,${.55 * a})`; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 7; i++) {
      const y = ((i * 0.173 + t * (.4 + i * .07)) % 1) * H, h = 6 + (i * 13) % 26, dx = Math.sin(t * 9 + i * 3) * 24;
      g.fillStyle = i % 2 ? `rgba(255,46,136,${.28 * a})` : `rgba(34,229,255,${.26 * a})`; g.fillRect(dx, y, W, h);
    }
    g.fillStyle = `rgba(255,255,255,${.1 * a})`; for (let y = (t * 60) % 5; y < H; y += 5) g.fillRect(0, y, W, 1.4);
    for (let i = 0; i < 160; i++) { const x = Math.random() * W, y = Math.random() * H; g.fillStyle = `rgba(255,255,255,${(.15 + Math.random() * .5) * a})`; g.fillRect(x, y, 2 + Math.random() * 18, 1.5); }
    g.restore();
  },
  mode() { return this.sel.t === 'race' && race.mode !== 'libre' ? race.mode : SAVE.mode; },
  raceTime() { return race ? (clock.now() - race.startAt) / 1000 : 0; },
  simStep() {
    const w = this.world, d = this.d, st = this.st, s = this.sel;
    let inp = readInput(this.mode());
    if (s.t === 'race') { if (!race.startAt || this.raceTime() < 0) return; if (this.finish !== null) inp = { t: d.y < 3 ? .5 : 0, y: .25, p: .25, r: 0 }; else if (this.spin > 0) inp = { t: d.y < 1.4 ? .4 : 0, y: 0, p: 0, r: 0 }; }
    if (this.done && s.t !== 'race') return;
    S.manualStep(w, d, st, inp, this.mode());
    if (this.spin > 0) { this.spin -= S.DT; d.h += 330 * S.DT; d.roll = (this.spin * 700) % 360; d.vx *= .9; d.vz *= .9; if (this.spin <= 0) d.roll = 0; }
    if (this.del) this.delireStep();
    if (this.t0 === null && st.tookoff) this.t0 = d.t;
    const el = s.t === 'race' ? Math.max(0, this.raceTime()) : this.t0 === null ? 0 : d.t - this.t0; this.elapsed = el;
    for (const e of st.events) { if (e.seen) continue; e.seen = 1;
      if (e.k === 'gate') { Au.play('gate'); const g = w.gates[e.i]; this.view.fx('gate', g.x, g.y, g.z); if (w.laps && st.gate % w.gates.length === 0) { const lap = st.gate / w.gates.length; this.lapTimes.push(el); if (lap < w.laps) this.banner(lap === w.laps - 1 ? 'DERNIER TOUR !' : `TOUR ${lap + 1}/${w.laps}`); } }
      else if (e.k === 'pop') { Au.play('pop'); const b = w.balloons[e.i]; this.view.fx('pop', b.x, b.y, b.z); if (b.pts === 3) this.banner('+3 !'); }
      else if (e.k === 'photo') { Au.play('photo'); this.flash = 1; if (e.got) { this.banner('✔ Personne retrouvée !'); Au.play('ok'); } }
      else if (e.k === 'crash') { Au.play('crash'); this.view.fx('crash', d.x, d.y, d.z); this.cam.shake(1.2); }
      else if (e.k === 'bump') { Au.play('bump'); this.cam.shake(.5); }
      else if (e.k === 'land') { Au.play('land'); this.landed = performance.now(); }
      else Au.play(e.k);
    }
    st.events = st.events.slice(-12); if (st.parcels.length) st.parcels = [];
    if (s.t === 'race') {
      if (this.finish === null && st.gate >= w.gates.length * w.laps) { this.finish = el; this.banner('🏁 ARRIVÉE ! ' + fmt(el), 6000); Au.play('ok'); }
      return;
    }
    if (s.t === 'c') {
      if (this.t0 !== null) { if (Math.round(el * 30) % 3 === 0) this.rec.push([+d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2), Math.round(d.h)]); }
      if (st.gate >= w.gates.length * w.laps) {
        const old = SAVE.best[s.id]; const rec = !old || el < old.t;
        if (rec) { SAVE.best[s.id] = { t: +el.toFixed(2), mode: SAVE.mode, ghost: this.rec }; touchSave(); this.pendingRecord = { circuit: s.id, t: +el.toFixed(2), ghost: this.rec, mode: SAVE.mode }; }
        this.done = `🏁 ${fmt(el)}${rec ? ' — nouveau record !' : ''}`; Au.play('ok'); this.menu();
      }
      return;
    }
    const dur = M.GAMES[s.id].dur;
    if (s.id === 'brevet') {
      const b = w.bubble;
      if (this.step === 0) { const inside = Math.hypot(d.x - b.x, d.y - b.y, d.z - b.z) < b.r - .2; this.hold = inside ? this.hold + S.DT : 0; if (this.hold >= 4) { this.step = 1; this.view.bubble.visible = false; this.banner('Stationnaire validé ✔'); Au.play('ok'); st.gate = 0; } }
      else if (this.step === 1) { if (st.gate >= 3) { this.step = 2; this.banner('Portes validées ✔ — pose-toi sur la cible verte'); Au.play('ok'); } }
      else if (this.step === 2 && !d.flying && st.tookoff) { const p = w.pads.find(p => p.id === 'A'); if (Math.hypot(d.x - p.x, d.z - p.z) < p.r) { SAVE.brevet = true; touchSave(); header(); this.done = '🎓 BREVET DE PILOTE OBTENU !'; Au.play('ok'); this.menu(); } }
      if (this.step === 0) st.gate = 0;
    }
    if (s.id === 'ballons' || s.id === 'secours') {
      const score = s.id === 'ballons' ? Object.keys(st.popped).reduce((a, i) => a + w.balloons[i].pts, 0) : Object.keys(st.found).length; this.score = score;
      if (el >= dur || (s.id === 'secours' && score === 6)) {
        const val = s.id === 'secours' && score === 6 ? score + Math.round((dur - el) / 20) : score;
        if (SAVE.scores[s.id] === undefined || val > SAVE.scores[s.id]) { SAVE.scores[s.id] = val; touchSave(); }
        this.done = s.id === 'ballons' ? `⏱ Fini ! ${score} points` : score === 6 ? `🚑 Tout le monde est sauvé en ${fmt(el)} !` : `⏱ Fini ! ${score}/6 personnes retrouvées`; Au.play('ok'); this.menu();
      }
    }
    if (dur && s.id === 'brevet' && el >= dur) { this.done = '⏱ Temps écoulé : recommence (Entrée)'; }
  },
  banner(t, ms = 1800) { this.bannerText = t; this.bannerUntil = performance.now() + ms; },
  lines() {
    const s = this.sel, w = this.world, st = this.st, el = this.elapsed || 0, out = [];
    if (s.t === 'c' || s.t === 'race') { const n = w.gates.length; out.push(`TOUR ${Math.min(w.laps, Math.floor(st.gate / n) + 1)}/${w.laps} · porte ${st.gate % n + 1}/${n}`, `⏱ ${fmt(this.finish !== null ? this.finish : Math.max(0, el))}${this.ghost && this.sel.t === 'c' ? ' · fantôme ' + fmt(this.ghost.t) : ''}`); }
    else if (s.id === 'ballons') out.push(`🎈 ${this.score || 0} points`, `⏱ ${Math.max(0, 120 - el).toFixed(0)} s`);
    else if (s.id === 'secours') out.push(`🚑 ${Object.keys(st.found).length}/6`, `⏱ ${Math.max(0, 180 - el).toFixed(0)} s`);
    else if (s.id === 'brevet') out.push(['Épreuve 1 : reste dans la bulle verte ' + (this.hold > 0 ? this.hold.toFixed(1) + ' / 4 s' : ''), `Épreuve 2 : portes ${st.gate}/3`, 'Épreuve 3 : atterris sur la cible verte ▼'][this.step], `⏱ ${Math.max(0, 180 - el).toFixed(0)} s`);
    else out.push('Vol libre');
    out.push('Mode ' + S.FLIGHT[this.mode()].nom);
    return out;
  },
  frameStep(dt, t) {
    if (!this.view) return;
    this.acc += Math.min(.1, dt); while (this.acc >= S.DT) { this.acc -= S.DT; this.pv = R.snapD(this.d); this.simStep(); if (!this.d) return; }
    const d = this.pv ? R.mixD(this.pv, this.d, Math.min(1, this.acc / S.DT)) : this.d, w = this.world, st = this.st, s = this.sel;
    R.setDrone(this.view.drone, d, t);
    this.view.setState(st, w.gates.length && !(s.id === 'brevet' && this.step === 0) && s.id !== 'libre' ? st.gate : null);
    let others = [], ranking = null;
    if (s.t === 'race') {
      const rt = race.startAt ? this.raceTime() : -10;
      const net = this.others.map(o => this.smooth.get(o.id, dt)).filter(Boolean);
      const bots = botsAt(race, rt);
      others = [...net, ...bots];
      const meP = { id: 'me', name: NAME, x: d.x, y: d.y, z: d.z, gate: st.gate, finish: this.finish, me: true };
      ranking = rankPilots(w, [meP, ...others.map(o => ({ ...o }))]);
      const pos = ranking.findIndex(p => p.me) + 1; this.rankList = ranking; this.rankPos = pos; this.rankN = ranking.length;
      if (this.del) {
        const byId = new Map(others.map(o => [o.id, o])), me = race.meKey;
        for (const m of this.del.update(dt, clock.now(), id => id === me ? d : byId.get(id))) { this.view.fx('crash', m.x, m.y, m.z, '#ff7a2e'); Au.play('bump'); }
        const now = clock.now();
        this.view.items({ boxes: this.boxes, bananas: [...this.del.bananas.values()], shots: [...this.del.shots.values()].map(x => this.del.shotPos(x, now)).filter(Boolean), missiles: [...this.del.missiles.values()],
          shields: [...others.filter(o => o.fx && o.fx.sh), ...(this.shield > 0 ? [d] : [])], fogs: others.filter(o => o.fx && o.fx.fg) }, t);
      }
      const top = ranking.slice(0, 6); if (pos > 6) top.push(ranking[pos - 1]);
      const rkH = `<b>Position ${pos}/${ranking.length}</b>` + top.map(p => `<div class="${p.me ? 'me' : ''}">${ranking.indexOf(p) + 1}. ${esc(p.name)} ${p.finish != null ? fmt(p.finish) : ''}</div>`).join(''); if (this.rkH !== rkH) { this.rkH = rkH; $('#flyRank').innerHTML = rkH; }
    } else if (this.ghost && this.t0 !== null && !this.done) {
      const G = this.ghost.ghost, F = Math.min(G.length - 1, ((this.elapsed || 0) + this.acc) * 10), i = Math.floor(F), k = F - i, q0 = G[i], q1 = G[Math.min(G.length - 1, i + 1)], q = q0 && [0, 1, 2].map(a => q0[a] + (q1[a] - q0[a]) * k).concat(lerpA(q0[3], q1[3], k)); if (q) others = [{ id: 'ghost', name: this.ghost.name, x: q[0], y: q[1], z: q[2], h: q[3], led: '#ffffff', color: '#aab8ff', flying: true }];
    }
    this.view.setOthers(others, t); this.view.anim(dt, t);
    Au.motor(Math.min(1, Math.hypot(d.vx, d.vy, d.vz) / 14 + (d.flying ? .15 : 0)), d.flying);
    const c = $('#cf'); if (!R.fit(this.r3, c)) return; const W = c.clientWidth, H = c.clientHeight;
    const M0 = S.FLIGHT[this.mode()], camOpt = { size: w.size, tilt: M0.cam, blocked: (x, y, z) => !!S.solidHit(w, x, y, z, .15) };
    this.cam.target.set(0, 0, 0); this.cam.update(d, dt, camOpt); this.view.drone.visible = this.cam.mode !== 'fpv';
    R.renderRect(this.r3, this.view, this.cam, 0, 0, W, H, H); this.view.drone.visible = true;
    const o = $('#of'), g = o.getContext('2d'); if (o.width !== W || o.height !== H) { o.width = W; o.height = H; } g.clearRect(0, 0, W, H);
    this.flash = Math.max(0, this.flash - dt * 3);
    const opts = { lines: this.lines(), flash: this.flash, noise: d.crashed > 0 ? .9 : 0, title: this.therm ? 'CAM THERMIQUE' : 'NIJAL FPV' };
    if (w.gates.length && s.id !== 'libre' && !(s.id === 'brevet' && this.step !== 1)) { const ng = w.gates[w.laps ? st.gate % w.gates.length : st.gate]; if (ng) opts.target = targetInfo(w, d, ng); }
    if (s.id === 'brevet' && this.step === 0) opts.target = targetInfo(w, d, w.bubble, 'BULLE');
    if (d.crashed > 0) { opts.center = '💥 CRASH'; opts.centerColor = '#ff5470'; }
    else if (this.done) { opts.center = this.done; opts.centerSize = 28; opts.sub = 'Entrée pour recommencer'; }
    else if (s.t === 'race') { const rt = this.raceTime(); if (!race.startAt) { opts.center = race.salon ? `COURSE DE ${race.ownerName.toUpperCase()}` : 'SUR LA GRILLE'; opts.centerSize = race.salon ? 34 : 44; opts.sub = !race.salon ? 'Attends le départ du contrôleur' : race.isOwner ? `${race.count} pilote(s) : clique sur 🚦 Départ quand tout le monde est là` : `${race.count} pilote(s) — ${race.ownerName} donnera le départ`; } else if (rt < 0) { opts.center = rt < -3 ? 'PRÊTS ?' : String(Math.ceil(-rt)); opts.centerSize = 90; } else if (rt < 1.2) { opts.center = 'GO !'; opts.centerSize = 90; opts.centerColor = '#2bff7a'; } if (race.phase === 'finished') { opts.center = ''; opts.sub = ''; } }
    else if (!st.tookoff) { opts.center = M.GAMES[s.id] ? M.GAMES[s.id].nom : S.CIRCUITS[s.id].nom; opts.centerSize = 30; opts.sub = 'Appuie sur Z (ou pousse le manche) pour décoller'; }
    if (performance.now() < this.bannerUntil && !this.done) { opts.center = this.bannerText; opts.centerSize = 34; opts.centerColor = '#ffe66b'; }
    if (s.t === 'race') { const rt = this.raceTime(); if (race.startAt && rt < 1 && rt > -3.05) { const k = Math.ceil(-rt); if (k !== this.lastBip) { this.lastBip = k; Au.play(k > 0 ? 'bip' : 'go'); } } }
    if (this.fog > 0) this.drawFog(g, W, H);
    R.osd(g, W, H, d, opts);
    if (this.del) this.drawItems(g, W, H);
    const ms = Math.min(190, W * .22); miniMap(g, 10, 44, ms, w, [...others, { ...d, me: true, color: '#ff8a1e' }], w.gates.length ? st.gate : undefined);
  },
  tele() {
    const d = this.d, st = this.st, s = this.sel;
    return { scr: s.t === 'race' ? 'race' : 'fly', title: s.t === 'race' ? (race.salon ? 'Course de ' + race.ownerName : 'Course') + (race.delire ? ' 🔫' : '') : s.t === 'c' ? S.CIRCUITS[s.id].nom : M.GAMES[s.id].nom, wk: this.wk(), d: pack(d), led: d.led, run: d.flying, st: { gate: st.gate, popped: Object.keys(st.popped).map(Number), found: Object.keys(st.found).map(Number), parcels: [] }, msg: this.done || this.lines().slice(0, 2).join(' · '), crashes: st.crashes };
  },
};
$('#fRestart').onclick = e => { e.target.blur(); fly.restart(); };
$('#fCam').onclick = e => { e.target.blur(); fly.nextCam(); };
$('#fTherm').onclick = e => { e.target.blur(); fly.toggleTherm(); };
$('#fFull').onclick = e => { e.target.blur(); if (document.fullscreenElement) document.exitFullscreen(); else $('#flyBox').requestFullscreen().catch(() => { }); };

/* ================= réseau ================= */
function tele() {
  let t;
  if ((tab === 'work' || tab === 'free' || tab === 'show') && work.active) t = work.tele();
  else if ((tab === 'fly' || tab === 'race') && fly.active && fly.d) t = fly.tele();
  else t = { scr: 'missions', title: 'Liste des missions' };
  t.skin = SAVE.skin; t.hidden = document.hidden; t.idle = Math.round((Date.now() - lastInput) / 1000); t.stars = totalStars(); t.done = Object.keys(SAVE.stars); t.brevet = SAVE.brevet;
  return t;
}
function applyCtl(c) {
  const old = CTL; CTL = c;
  $('#freeze').classList.toggle('hidden', !c.freeze); if (c.freeze) { keys.clear(); work.running = false; }
  if (c.msg && c.msg.id !== lastMsg) { lastMsg = c.msg.id; toast('📢 ' + c.msg.text, 9000); }
  if (c.wipes !== undefined && c.wipes > SAVE.wipes) { SAVE.wipes = c.wipes; SAVE.progs = {}; touchSave(); toast('Le contrôleur a effacé les programmes : à toi de les reconstruire !', 7000, 'bad'); if (work.active) { Bl.load(work.ws, work.defaultProg()); work.reset(); } }
  if (c.force && c.force.id !== lastForce) { lastForce = c.force.id; if (!race) setTab(c.force.tab); }
  if (compOn()) { compSync(); if (!race && tab !== 'missions' && tab !== 'work') setTab('missions'); if (tab === 'work' && work.ctx && !work.ctx.comp && !work.running) setTab('missions'); }
  else if (old.comp && old.comp.phase !== 'idle') { if (tab === 'missions' || (tab === 'work' && work.ctx && work.ctx.comp)) setTab('missions'); }
  if (!compOn() && c.only && !race && tab !== c.only && !(c.only === 'missions' && tab === 'work')) setTab(c.only);
  { const fb = document.querySelector('header nav [data-tab="fly"]'); if (fb) fb.classList.toggle('hidden', !!c.noFly); if (c.noFly && tab === 'fly' && !race) setTab('missions'); }
  if (tab === 'missions' && old.unlockAll !== c.unlockAll) listMissions();
  if (work.active && work.ctx.kind === 'show' && !!old.showSimple !== !!c.showSimple) { work.ws.updateToolbox(Bl.toolbox(work.level())); $('#showMode').classList.toggle('hidden', !!c.showSimple); $('#showMode').value = showSimple() ? 'simple' : 'expert'; }
  if (work.active && work.ctx.kind === 'show') { $('#examples').classList.toggle('hidden', !!c.noExamples); if (JSON.stringify(old.show) !== JSON.stringify(c.show)) { work.reset(); work.brief(); } }
}
function raceButtons() {
  const on = !!race && race.salon;
  $('#fGo').classList.toggle('hidden', !(on && race.isOwner && race.phase === 'grid'));
  $('#fAgain').classList.toggle('hidden', !(on && race.isOwner && race.phase === 'finished'));
  $('#fLeave').classList.toggle('hidden', !on);
  $('#fRestart').classList.toggle('hidden', !!race);
  const res = $('#raceRes'), fin = race && race.phase === 'finished';
  res.classList.toggle('hidden', !fin);
  if (fin) { const html = `<h3>🏆 Résultats</h3>` + (race.results.length ? '<ol>' + race.results.map(r => `<li class="${r.name === NAME ? 'me' : ''}">${esc(r.name)} — ${r.finish != null ? fmt(r.finish) : r.gate + ' portes'}${r.pts ? ' (+' + r.pts + ' pts)' : ''}</li>`).join('') + '</ol>' : '<p>Personne n’a franchi de porte.</p>') + `<p class="dim" style="margin-top:6px">${race.salon ? (race.isOwner ? 'Revanche ou retour au pilotage ?' : 'Attends la revanche ou quitte la course.') : 'Le contrôleur va fermer la course.'}</p>`; if (res.innerHTML !== html) res.innerHTML = html; }
}
function applySalons(list) {
  const tag = JSON.stringify([list, CTL.salons]); if (tag === salonsTag) return; salonsTag = tag; SALONS = list || [];
  if (tab === 'fly' && !race) multiMenu();
}
function applyRace(rc) {
  if (rc && rc.phase !== 'finished' && rc.id !== lastRaceId && rc.me !== undefined) {
    lastRaceId = rc.id; race = { ...rc, grid: rc.me }; fly.smooth = new Smooth(); fly.others = [];
    setTab('race'); fly.d = null; fly.cam.mode = 'fpv'; fly.open({ t: 'race' }); toast(rc.salon ? (rc.delire ? '🔫 Course délire : ramasse les cristaux, Espace pour tirer !' : '🏁 Course multijoueur : en place !') : '🏁 Course : rejoins ta place sur la grille !', 5000);
  }
  if (race) {
    if (!rc || rc.id !== race.id) { race = null; setTab('fly'); fly.sel = { t: 'g', id: 'libre' }; fly.open(fly.sel); return; }
    for (const f of ['startAt', 'phase', 'isOwner', 'ownerName', 'names', 'results', 'count']) race[f] = rc[f];
    raceButtons();
    fly.others = (rc.pilots || []).map(p => { const o = { id: p.id, name: p.name, color: p.color, led: p.color, gate: p.gate, finish: p.finish, fx: p.fx, skin: p.skin, flying: true, ...unpack(p.d) }; fly.smooth.push(p.id, o); return o; });
    if (fly.del && rc.ev) fly.onEvents(fly.del.ingest(rc.ev, k => fly.nameOf(k), clock.now()));
  }
}
async function netLoop() {
  const t0 = Date.now();
  try {
    const body = { tk: TK, tele: tele(), skin: SAVE.skin || 'classique' };
    var evs = null;
    if (race && fly.d) { body.race = { id: race.id, d: pack(fly.d), gate: fly.st.gate, finish: fly.finish }; if (fly.del) { evs = fly.out.splice(0); body.race.ev = evs; body.race.fx = { sh: fly.shield > 0 ? 1 : 0, sp: fly.spin > 0 ? 1 : 0, fg: fly.fog > 0 ? 1 : 0 }; body.evAfter = fly.del.after; } }
    if (work.active && work.ws && tab !== 'missions') { const p = JSON.stringify(work.curProg()), tag = work.key() + p; if (tag !== lastProgSent) { body.prog = { key: work.key(), json: JSON.parse(p) }; } var tagSent = body.prog ? tag : null; }
    const sv = saveDirty && (!race || Math.random() < .05); if (sv) { body.save = SAVE; saveDirty = false; }
    const rec = fly.pendingRecord; if (rec) { body.record = rec; fly.pendingRecord = null; }
    const cs = compDirty && SAVE.cp && compOn() && CTL.comp.id === SAVE.cp.id; if (cs) { body.comp = { id: SAVE.cp.id, done: SAVE.cp.done }; compDirty = false; }
    let r;
    try { r = await api('/api/sync', body); } catch (e) { if (sv) saveDirty = true; if (rec) fly.pendingRecord = rec; if (cs) compDirty = true; if (evs && evs.length && fly.out) fly.out.unshift(...evs); throw e; }
    if (tagSent) lastProgSent = tagSent;
    clock.upd(r.now, t0, Date.now()); applyCtl(r.ctl); applyRace(r.race); applySalons(r.salons); $('#who').style.color = '';
  } catch (e) {
    if (e.status === 401) { location.reload(); return; }
    $('#who').style.color = '#ff5470';
  }
  const period = race ? 100 : CTL.fast ? 150 : 700; setTimeout(netLoop, Math.max(30, period - (Date.now() - t0)));
}

/* ================= boucle d'affichage ================= */
let last = performance.now();
function loop(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; const t = now / 1000;
  if (TK) compClock();
  if (TK) { if (work.active && tab !== 'missions' && !CTL.freeze) work.frameStep(dt, t); if (fly.active && (tab === 'fly' || tab === 'race') && !CTL.freeze) fly.frameStep(dt, t); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
/* en course, la physique continue même si l'onglet est masqué */
window.addEventListener('resize', () => { if (work.ws) window.Blockly.svgResize(work.ws); });
try { const s = JSON.parse(sessionStorage.getItem('nijal:login')); if (s) { $('#nm').value = s[0]; $('#cd').value = s[1]; } } catch (e) { }
window.NIJAL = { work, fly, setTab, get save() { return SAVE; } };

/* qualité des graphismes : automatique, ou choisie par l'élève */
{ const q = $('#qSel'); q.value = R.Q.name; q.onchange = () => { R.Q.set(q.value); q.blur(); toast('Graphismes : ' + q.options[q.selectedIndex].text.replace(/^\S+ /, ''), 1800); }; }
