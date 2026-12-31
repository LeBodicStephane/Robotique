/* TREDAN — IDE élève (page HTML) */
(async function () {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const META = await T.api('/api/meta');
const S = { name: '', board: 'uno', title: 'Sans titre', progId: null, tp: null, parse: null, lastPushed: null, act: 'édite', execLine: 0, errs: {}, msgAfter: 0, fs: 14, port: null, portInfo: null, simOpen: false, connected: false };
const inputs = { pressed: {}, analog: {}, dist: 60, temp: 21, hum: 50 };
const M = { items: [], sel: {}, hors: [], rev: 0 };   // matériel : liste du prof, choix de l'élève, matériel hors liste
const isLocal = false;

/* ───────────── utilitaires d'interface ───────────── */
function modal(html, buttons) {
  return new Promise(res => {
    const mb = $('#mbox'); mb.innerHTML = html + `<div class="row">${(buttons || [['OK', 'ok', 'go']]).map(b => `<button class="${b[2] || ''}" data-r="${b[1]}">${b[0]}</button>`).join('')}</div>`;
    $('#modal').classList.add('on');
    mb.querySelectorAll('button[data-r]').forEach(b => b.onclick = () => { $('#modal').classList.remove('on'); res(b.dataset.r); });
  });
}
const confirmBox = async (msg, yes = 'Oui', no = 'Non') => (await modal(`<p>${msg}</p>`, [[no, 'no'], [yes, 'yes', 'go']])) === 'yes';
function toast(html, ms = 7000) { const d = document.createElement('div'); d.className = 'tst'; d.innerHTML = html; $('#toast').appendChild(d); setTimeout(() => d.remove(), ms); d.onclick = () => d.remove(); }
function tabs(root) {
  const el = $(root); el.querySelectorAll(':scope > .tabs > .tab').forEach(t => t.onclick = () => {
    el.querySelectorAll(':scope > .tabs > .tab').forEach(x => x.classList.toggle('on', x === t));
    el.querySelectorAll(':scope > .tabc').forEach(c => c.classList.toggle('on', c.id === ('t-' + t.dataset.t)));
    if (t.dataset.t === 'circ') setTimeout(() => circ.fit(), 30);
  });
}
const showTab = (root, id) => { const t = $(root + ' > .tabs > .tab[data-t="' + id + '"]'); if (t) t.click(); };
['#left', '#bottom', '#right'].forEach(tabs);
$$('.menu').forEach(m => { m.querySelector('button').onclick = e => { e.stopPropagation(); $$('.menu').forEach(x => x !== m && x.classList.remove('open')); m.classList.toggle('open'); }; });
document.addEventListener('click', () => $$('.menu').forEach(x => x.classList.remove('open')));

/* ───────────── console ───────────── */
const con = $('#t-con');
function say(txt, cls) { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = txt; con.appendChild(d); con.scrollTop = con.scrollHeight; return d; }
function sayErr(line, msg, help) {
  const d = document.createElement('div'); d.className = 'err';
  d.innerHTML = `✘ <a data-l="${line}">ligne ${line}</a> : ${T.esc(msg)}`; con.appendChild(d);
  d.querySelector('a').onclick = () => gotoLine(line);
  if (help) say('   💡 ' + help, 'help'); con.scrollTop = con.scrollHeight;
}
function gotoLine(n) {
  const ta = $('#ta'), lines = ta.value.split('\n'); let pos = 0;
  for (let i = 0; i < n - 1 && i < lines.length; i++) pos += lines[i].length + 1;
  ta.focus(); ta.setSelectionRange(pos, pos + (lines[n - 1] || '').length); ta.scrollTop = Math.max(0, (n - 4) * lh());
}

/* ───────────── éditeur ───────────── */
const ta = $('#ta'), hl = $('#hl'), gut = $('#gut');
const lh = () => Math.round(S.fs * 1.45);
function setFont(n) { S.fs = Math.max(10, Math.min(30, n)); document.documentElement.style.setProperty('--fs', S.fs + 'px'); document.documentElement.style.setProperty('--lh', lh() + 'px'); renderEd(); }
function renderEd() {
  const code = ta.value, hs = T.highlight(code);
  hl.innerHTML = hs.map((h, i) => { const n = i + 1; return `<span class="l${S.execLine === n ? ' exec' : ''}${S.errs[n] ? ' err' : ''}">${h || ' '}</span>`; }).join('');
  gut.textContent = hs.map((_, i) => i + 1).join('\n');
  syncScroll();
}
function syncScroll() { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; gut.scrollTop = ta.scrollTop; }
ta.addEventListener('scroll', syncScroll);
ta.addEventListener('input', () => { renderEd(); S.act = 'édite'; schedParse(); });
ta.addEventListener('keydown', e => {
  if (e.key === 'Tab') { e.preventDefault(); ins('  '); }
  else if (e.key === 'Enter') {
    e.preventDefault(); const v = ta.value, p = ta.selectionStart, ls = v.lastIndexOf('\n', p - 1) + 1, cur = v.slice(ls, p), ind = /^\s*/.exec(cur)[0];
    ins('\n' + ind + (/\{\s*$/.test(cur) ? '  ' : ''));
  } else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); setFont(S.fs + 1); }
  else if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); setFont(S.fs - 1); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProg(); }
});
function ins(t) { ta.focus(); if (!document.execCommand('insertText', false, t)) { const p = ta.selectionStart; ta.setRangeText(t, p, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } }
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProg(); } });
$('#edm').onclick = () => setFont(S.fs - 1); $('#edp').onclick = () => setFont(S.fs + 1);
const getCode = () => ta.value;
function setCode(code) { ta.value = code; S.execLine = 0; S.errs = {}; renderEd(); schedParse(0); }

/* ───────────── analyse -> blocs + schéma ───────────── */
const blocks = new T.Blocks($('#blocksc'));
const circ = new T.Circuit($('#circsc'), { inputs, onInput: () => { sim.flush(); } });
$('#bzp').onclick = () => blocks.setZoom(blocks.zoom * 1.15); $('#bzm').onclick = () => blocks.setZoom(blocks.zoom / 1.15);
$('#czp').onclick = () => circ.setZoom(circ.zoom * 1.2); $('#czm').onclick = () => circ.setZoom(circ.zoom / 1.2); $('#cfit').onclick = () => circ.fit();
for (const [id, f] of [['#blocksc', z => blocks.setZoom(blocks.zoom * z)], ['#circsc', z => circ.setZoom(circ.zoom * z)]]) $(id).addEventListener('keydown', e => { if (e.key === '+' || e.key === '=') f(1.15); else if (e.key === '-') f(1 / 1.15); });
let ptimer = null, circSig = '';
function schedParse(ms = 350) { clearTimeout(ptimer); ptimer = setTimeout(doParse, ms); }
async function doParse() {
  const tp = S.tp ? { tp: S.tp.id, step: S.tp.step } : {};
  const r = await T.api('/api/parse', Object.assign({ code: getCode(), board: S.board, hors: M.hors }, tp)); S.parse = r;
  S.errs = {}; (r.errors || []).forEach(e => S.errs[e.line] = 1); Object.assign(S.errs, S.cerrs || {});
  blocks.render(r.groups, r.errors);
  const sig = JSON.stringify(r.circuit);
  if (sig !== circSig) { circSig = sig; circ.build(r.circuit); buildSliders(r.circuit); if ($('#t-circ').classList.contains('on')) circ.fit(); }
  circ.setHl(r.hl);
  sim.playing && sim.pause(); sim.ready = false; sim.code = getCode(); sim.board = S.board; sim.ended = false;
  S.execLine = 0; circ.resetState(); blocks.highlight(0); $('#simOut').textContent = '';
  const miss = r.errors && r.errors[0];
  $('#cap').innerHTML = miss ? `<span style="color:var(--err)">⚠ ligne ${miss.line} : ${T.esc(miss.msg)}</span>` : r.has_setup && r.has_loop ? 'Prêt. Clique sur <b>▶ Lecture</b> ou <b>⏭ Pas à pas</b>.' : '<span style="color:var(--warn)">Il manque la fonction setup() ou loop().</span>';
  stat(null); renderEd();
}
function buildSliders(c) {
  const box = $('#sliders'); box.innerHTML = '';
  for (const k of c.comps) {
    if (['pot', 'ldr', 'sensor'].includes(k.kind)) {
      const pin = k.pins.S, v = inputs.analog[pin] != null ? inputs.analog[pin] : 512; inputs.analog[pin] = v;
      const l = document.createElement('label'); l.className = 'sl'; l.innerHTML = `${T.esc(k.label)} ${T.esc(c.labels[pin])} <input type="range" min="0" max="1023" value="${v}"><b>${v}</b>`;
      l.querySelector('input').oninput = e => { inputs.analog[pin] = +e.target.value; l.querySelector('b').textContent = e.target.value; sim.flush(); };
      box.appendChild(l);
    } else if (k.kind === 'hcsr04') {
      const l = document.createElement('label'); l.className = 'sl'; l.innerHTML = `Distance de l'obstacle <input type="range" min="2" max="400" value="${inputs.dist}"><b>${Math.round(inputs.dist)} cm</b>`;
      l.querySelector('input').oninput = e => { inputs.dist = +e.target.value; l.querySelector('b').textContent = e.target.value + ' cm'; sim.flush(); };
      box.appendChild(l);
    } else if (k.kind === 'dht') for (const [key, nm, a, b, u] of [['temp', 'Température', -10, 50, '°C'], ['hum', 'Humidité', 0, 100, '%']]) {
      const l = document.createElement('label'); l.className = 'sl'; l.innerHTML = `${nm} <input type="range" min="${a}" max="${b}" value="${inputs[key]}"><b>${inputs[key]} ${u}</b>`;
      l.querySelector('input').oninput = e => { inputs[key] = +e.target.value; l.querySelector('b').textContent = e.target.value + ' ' + u; sim.flush(); };
      box.appendChild(l);
    }
  }
}

/* ───────────── simulation ───────────── */
const sim = new T.SimCtl({
  inputs: () => inputs,
  onFrame: (f, isNew) => {
    S.execLine = f.cur; S.act = 'simule'; if (f.err) S.errs[f.err.line] = 1;
    renderEd(); blocks.highlight(f.cur); circ.update(f);
    $('#simOut').textContent = f.ser; const so = $('#simOut'); so.scrollTop = so.scrollHeight;
    let cap = '';
    if (f.err) cap = `<span style="color:var(--err)">⛔ Ligne ${f.err.line} : ${T.esc(f.err.msg)}</span>`;
    else if (f.done) cap = 'Programme terminé.';
    else if (f.cur) cap = `<b style="color:#ffd166">Ligne ${f.cur}</b> — ${T.esc(f.say)} <span style="color:var(--mut)">· temps simulé : ${(f.t / 1000).toFixed(1)} s</span>`;
    else if (f.pend) cap = `Prêt : la première instruction sera la <b>ligne ${f.pend}</b>.`;
    $('#cap').innerHTML = cap; stat(f);
  },
  onError: (msg, line) => { $('#cap').innerHTML = `<span style="color:var(--warn)">${T.esc(msg)}</span>`; if (line) gotoLine(line); },
  onPlay: p => { $('#cPlay').textContent = p ? '⏸ Pause' : '▶ Lecture'; }
});
$('#cPlay').onclick = () => sim.playing ? sim.pause() : sim.play();
$('#cStep').onclick = () => sim.step();
$('#cReset').onclick = async () => { await doParseNow(); };
async function doParseNow() { clearTimeout(ptimer); await doParse(); await sim.open(getCode(), S.board); }
function setSpeed(v) { v = Math.max(1, Math.min(40, v)); $('#speed').value = v; sim.speed = v / 4; $('#spv').textContent = '×' + (v / 4 % 1 ? (v / 4).toFixed(2).replace(/0$/, '') : v / 4); sim.flush(); }
$('#speed').oninput = e => setSpeed(+e.target.value);
$('#spm').onclick = () => { const v = +$('#speed').value; setSpeed(v > 4 ? v - 4 : v > 1 ? v - 1 : 1); };
$('#spp').onclick = () => { const v = +$('#speed').value; setSpeed(v >= 4 ? v + 4 : v + 1); };
function stat(f) {
  if (!circ.circ) return;
  const L = [], c = circ.circ, lab = p => c.labels[p];
  if (f) for (const k of c.comps) {
    const P = k.pins;
    if (k.kind === 'led') L.push(`${T.esc(k.label)} : ` + (f.lv[P.S] > .5 ? `<b style="color:#ffe27a">allumée — le courant passe : ${lab(P.S)} → résistance → LED → GND</b>` : 'éteinte'));
    else if (k.kind === 'feux') { const on = [['rouge', 'ROUGE'], ['orange', 'JAUNE'], ['vert', 'VERT']].filter(([, r]) => (f.lv[P[r]] || 0) > .5); L.push('Feux : ' + (on.length ? `<b style="color:#ffe27a">${on.map(x => x[0]).join(' + ')} allumé — le courant passe de ${on.map(([, r]) => lab(P[r])).join(' / ')} → résistance → LED → GND</b>` : 'tout éteint')); }
    else if (k.kind === 'button') L.push(`${T.esc(k.label)} : ${inputs.pressed[P.S] ? 'appuyé' : 'relâché (clique sur le bouton dans le schéma)'}`);
    else if (k.kind === 'servo') L.push(`Servo : ${f.servo[P.S] != null ? f.servo[P.S] : 90}°`);
    else if (k.kind === 'buzzer') L.push('Buzzer : ' + (f.tone[P.S] ? `sonne ${f.tone[P.S]} Hz` : 'silence'));
    else if (k.kind === 'l298n') { const v = q => P[q] == null ? null : f.lv[P[q]] || 0, w = (a, b, e) => { const d = (v(a) > .5) - ((v(b) || 0) > .5), s = v(e) == null ? 1 : v(e); return !d || !s ? 'arrêté' : (d > 0 ? 'avance' : 'recule') + ' à ' + Math.round(s * 100) + ' %'; }; L.push('Moteur A : ' + w('IN1', 'IN2', 'ENA') + (P.IN3 != null ? ' · moteur B : ' + w('IN3', 'IN4', 'ENB') : '') + ' <span class="mut">(la pile alimente les moteurs)</span>'); }
    else if (k.kind === 'relay') L.push(`${T.esc(k.label)} : ` + (f.lv[P.S] > .5 ? `<b style="color:#ffe27a">en marche (${lab(P.S)} à HAUT)</b>` : "à l'arrêt"));
    else if (k.kind === 'module') L.push(`${T.esc(k.label)} : non simulé, il fonctionnera sur la vraie carte`);
    else if (k.kind === 'matrix') { const m = (f.mat || []).find(m => m.din === P.DIN); L.push('Matrice : ' + (!m || m.off ? 'écran éteint (shutdown)' : m.rows.reduce((a, r) => a + r.toString(2).replace(/0/g, '').length, 0) + ' LED allumées')); }
  }
  (f ? f.warns : []).forEach(w => L.push(`<span style="color:var(--warn)">⚠ ${T.esc(w)}</span>`));
  c.warnings.forEach(w => L.push(`<span style="color:var(--warn)">⚠ ${T.esc(w)}</span>`));
  $('#stat').innerHTML = L.join('<br>');
}

/* ───────────── TP guidés ───────────── */
const TPS = META.tps;
$('#tpsel').innerHTML = '<option value="">— Mode libre (pas de TP) —</option>' + TPS.map(t => `<option value="${t.id}">TP · ${T.esc(t.titre)} (${T.esc(t.niveau)})</option>`).join('');
const curTP = () => S.tp ? TPS.find(t => t.id === S.tp.id) : null;
const maxOpen = () => { const tp = curTP(); let n = 0; while (S.tp.done[n] && n < tp.steps.length - 1) n++; return n; };
function renderTP() {
  const tp = curTP(), body = $('#tpbody');
  const dis = b => ['#tpPrev', '#tpNext', '#tpHint', '#tpSol', '#tpAct'].forEach(i => $(i).disabled = b);
  if (!tp) { $('#tpsteps').innerHTML = ''; body.innerHTML = "<h3>Mode libre</h3><p>Écris ton programme dans l'éditeur. Choisis un <b>TP</b> ci-dessus pour être guidé pas à pas.</p><p>Tu peux aussi utiliser l'onglet <b>Assistant IA</b> pour laisser Copilot te proposer un montage.</p>"; $('#tpbar').style.width = 0; $('#tpcount').textContent = ''; dis(true); $('#tpsel').value = ''; return; }
  const n = Object.keys(S.tp.done).length, mo = maxOpen(), st = tp.steps[S.tp.step];
  $('#tpsel').value = tp.id;
  $('#tpsteps').innerHTML = tp.steps.map((s, i) => `<li data-i="${i}" class="${i === S.tp.step ? 'cur' : ''}${i > mo ? ' lock' : ''}${S.tp.done[i] ? ' done' : ''}">${S.tp.done[i] ? '✔' : i === S.tp.step ? '●' : '○'}  ${i + 1}. ${T.esc(s.t)}</li>`).join('');
  $$('#tpsteps li').forEach(li => li.onclick = () => tpGoto(+li.dataset.i));
  $('#tpbar').style.width = (100 * n / tp.steps.length) + '%'; $('#tpcount').textContent = n + ' / ' + tp.steps.length + ' étapes';
  body.innerHTML = st.html;
  $('#tpAct').textContent = { info: 'Compris ✔', cable: "J'ai câblé ✔", code: 'Vérifier mon programme', test: 'Ça marche ! ✔' }[st.k];
  dis(false); $('#tpPrev').disabled = S.tp.step === 0; $('#tpNext').disabled = !(S.tp.done[S.tp.step] && S.tp.step < tp.steps.length - 1);
  $('#tpHint').disabled = !st.hint; $('#tpSol').disabled = !st.code;
}
function tpGoto(i) { const tp = curTP(); if (tp && i >= 0 && i < tp.steps.length && i <= maxOpen()) { S.tp.step = i; $('#tpfb').innerHTML = ''; renderTP(); schedParse(0); saveTPState(); } }
$('#tpPrev').onclick = () => tpGoto(S.tp.step - 1); $('#tpNext').onclick = () => tpGoto(S.tp.step + 1);
$('#tpsel').onchange = async e => {
  const id = e.target.value;
  if (!id) { S.tp = null; renderTP(); schedParse(0); return; }
  const tp = TPS.find(t => t.id === id);
  if (getCode().trim() && !(await confirmBox("Commencer ce TP remplace le programme affiché.<br>Ton travail actuel sera d'abord enregistré dans « Mes programmes ». Continuer ?", 'Continuer', 'Annuler'))) { renderTP(); return; }
  await saveProg(true);
  S.tp = { id, step: 0, done: {} }; newProgram(tp.start, tp.titre, tp.board); renderTP(); pushState('tp');
};
$('#tpAct').onclick = async () => {
  const tp = curTP(), st = tp.steps[S.tp.step], fb = $('#tpfb');
  if (st.k === 'code') {
    const r = await T.api('/api/tpcheck', { code: getCode(), board: S.board, tp: tp.id, step: S.tp.step });
    if (r.miss.length) { fb.innerHTML = `<span style="color:var(--warn)"><b>Pas encore…</b><br>${r.miss.map(m => '• ' + m).join('<br>')}</span>`; return; }
    fb.innerHTML = '<span style="color:var(--ok)"><b>Bravo ! 🎉 Ton programme est correct pour cette étape.</b></span>';
  } else fb.innerHTML = '';
  S.tp.done[S.tp.step] = true;
  if (S.tp.step < tp.steps.length - 1 && st.k !== 'code') S.tp.step++;
  renderTP(); schedParse(0); saveTPState(); pushState('tp');
};
$('#tpHint').onclick = () => { $('#tpfb').innerHTML = `<span style="color:#7dd3fc">💡 ${T.esc(curTP().steps[S.tp.step].hint)}</span>`; };
$('#tpSol').onclick = async () => { const c = curTP().steps[S.tp.step].code; if (c && await confirmBox("Le programme de l'étape remplacera le tien. Continuer ?", 'Remplacer', 'Annuler')) setCode(c); };
const tpSummary = () => S.tp ? { id: S.tp.id, titre: curTP().titre, nb: Object.keys(S.tp.done).length, total: curTP().steps.length, step: S.tp.step, done: S.tp.done } : {};
function saveTPState() { try { localStorage.setItem('tredan_tp_' + S.name, JSON.stringify(S.tp)); } catch (e) { } }

/* ───────────── programmes ───────────── */
function newProgram(code, title, board) {
  S.title = title || 'Sans titre'; S.progId = null; showCabl([]); if (board && META.boards[board]) { S.board = board; $('#board').value = board; }
  $('#title').textContent = S.title; setCode(code);
}
async function saveProg(silent) {
  if (!getCode().trim()) return;
  const r = await T.api('/api/prog/save', { name: S.name, id: S.progId, title: S.title, code: getCode(), board: S.board, tp: S.tp ? tpSummary() : {}, cablage: S.cabl || [] });
  if (r.ok) { S.progId = r.id; await listProgs(); if (!silent) toast('💾 Programme enregistré'); pushState('save'); }
}
async function listProgs() {
  const r = await T.api('/api/progs?name=' + encodeURIComponent(S.name)); const box = $('#plist'); box.innerHTML = '';
  if (!r.progs.length) box.innerHTML = '<div style="color:var(--mut)">Aucun programme enregistré pour le moment.</div>';
  for (const p of r.progs) {
    const d = document.createElement('div'); d.className = 'pitem'; d.innerHTML = `<b>${T.esc(p.title)}</b><small>${T.esc((p.date || '').replace('T', ' '))} · ${T.esc((META.boards[p.board] || { nom: p.board }).nom)}${p.tp && p.tp.titre ? ' · TP ' + T.esc(p.tp.titre) : ''}</small><div class="row" style="margin-top:4px"><button class="sm" data-a="o">Ouvrir</button><button class="sm" data-a="e">Exporter .ino</button><button class="sm" data-a="d">Supprimer</button></div>`;
    d.querySelector('[data-a=o]').onclick = async () => { if (getCode().trim()) await saveProg(true); openProg(p); };
    d.querySelector('[data-a=e]').onclick = () => download((p.title || 'programme').replace(/[^\w\- ]+/g, '') + '.ino', p.code);
    d.querySelector('[data-a=d]').onclick = async () => { if (await confirmBox(`Supprimer « ${T.esc(p.title)} » ?`, 'Supprimer', 'Garder')) { await T.api('/api/prog/delete', { name: S.name, id: p.id }); if (S.progId === p.id) S.progId = null; listProgs(); } };
    box.appendChild(d);
  }
}
function openProg(p) {
  S.tp = (p.tp && p.tp.id && p.tp.done && TPS.find(t => t.id === p.tp.id)) ? { id: p.tp.id, step: p.tp.step || 0, done: p.tp.done } : null;
  newProgram(p.code, p.title, p.board); S.progId = p.id; showCabl(p.cablage); renderTP(); showTab('#right', 'blocks');
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
$('#pNew').onclick = () => fileAction('new'); $('#pImp').onclick = () => $('#file').click(); $('#pSave').onclick = () => saveProg();
$('#file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; const txt = await f.text(); e.target.value = '';
  if (getCode().trim()) await saveProg(true);
  if (f.name.toLowerCase().endsWith('.tredan')) { try { const j = JSON.parse(txt); S.tp = null; newProgram(j.code || '', j.title || f.name, j.board); renderTP(); } catch (er) { toast('Fichier .tredan illisible'); } }
  else { S.tp = null; newProgram(txt, f.name.replace(/\.[^.]+$/, ''), null); renderTP(); }
  toast('📂 Fichier importé');
};
async function fileAction(a) {
  if (a === 'new') { if (getCode().trim()) await saveProg(true); S.tp = null; renderTP(); newProgram(META.new, 'Sans titre', null); }
  else if (a === 'save') saveProg();
  else if (a === 'import') $('#file').click();
  else if (a === 'export-ino') download((S.title || 'programme').replace(/[^\w\- ]+/g, '') + '.ino', getCode());
  else if (a === 'export-tredan') download((S.title || 'programme').replace(/[^\w\- ]+/g, '') + '.tredan', JSON.stringify({ tredan: 1, title: S.title, board: S.board, code: getCode(), tp: S.tp ? tpSummary() : {}, author: S.name, date: new Date().toISOString().slice(0, 19) }, null, 1));
}
$$('#mFile .pop div').forEach(d => d.onclick = () => fileAction(d.dataset.a));
$('#exlist').innerHTML = META.examples.map((e, i) => `<div data-i="${i}">${T.esc(e.title)}</div>`).join('');
$$('#exlist div').forEach(d => d.onclick = async () => { const e = META.examples[+d.dataset.i]; if (getCode().trim()) await saveProg(true); S.tp = null; renderTP(); newProgram(e.code, e.title, e.board); showTab('#right', 'circ'); });

/* ───────────── assistant IA et matériel ───────────── */
const sansAcc = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const iaKey = () => 'tredan_mat_' + S.name;
function saveMat() { try { localStorage.setItem(iaKey(), JSON.stringify({ sel: M.sel, hors: M.hors, goal: $('#iaGoal').value })); } catch (e) { } }
function loadMat() { let j = null; try { j = JSON.parse(localStorage.getItem(iaKey()) || 'null'); } catch (e) { } M.sel = j && j.sel || {}; M.hors = j && Array.isArray(j.hors) ? j.hors : []; $('#iaGoal').value = j && j.goal || ''; renderMat(); renderHors(); }
async function fetchMat() {
  const r = await T.api('/api/materiel'); const nouv = M.items.length ? r.items.filter(x => !M.items.some(y => y.id === x.id)) : [];
  M.items = r.items; M.rev = r.rev;
  M.hors = M.hors.filter(h => { const m = M.items.find(x => sansAcc(x.nom) === sansAcc(h.nom)); if (m) M.sel[m.id] = M.sel[m.id] || h.q || 1; return !m; }); saveMat(); renderHors();   // le prof l'a ajouté : il passe dans la liste
  if (nouv.length) toast('📦 Nouveau matériel dans la liste : ' + nouv.slice(0, 4).map(x => T.esc(x.nom)).join(', '));
}
function renderMat() {
  const q = sansAcc($('#iaQ').value.trim()), box = $('#iaList'); let h = '', cat = '';
  for (const m of M.items) {
    if (q && !sansAcc(m.nom + ' ' + m.cat).includes(q)) continue;
    if (m.cat !== cat) { cat = m.cat; h += `<div class="cat">${T.esc(cat)}</div>`; }
    const n = M.sel[m.id] || 0;
    h += `<div class="it"><label><input type="checkbox" data-m="${T.esc(m.id)}" ${n ? 'checked' : ''}><span>${T.esc(m.nom)}</span></label>${n ? `<span class="qt"><button data-q="-1" data-i="${T.esc(m.id)}">−</button><b>${n}</b><button data-q="1" data-i="${T.esc(m.id)}">+</button></span>` : ''}</div>`;
  }
  const sc = box.scrollTop; box.innerHTML = h || (M.items.length ? `<p class="mut">Rien avec ce nom. Ajoute-le à droite, dans « Matériel qui n'est pas dans la liste ».</p>` : '<p class="mut">Le professeur n\'a laissé aucun matériel dans la liste.</p>'); box.scrollTop = sc;
  const n = choisis().length + M.hors.length; $('#iaN').textContent = n + ' choisi' + (n > 1 ? 's' : '');
}
const choisis = () => M.items.filter(m => M.sel[m.id]).map(m => ({ id: m.id, q: M.sel[m.id] }));
function renderHors() {
  $('#hxList').innerHTML = M.hors.map((x, i) => `<div class="hx"><div><b>${x.q > 1 ? x.q + ' × ' : ''}${T.esc(x.nom)}</b>${x.broches ? `<small>${T.esc(x.broches)}</small>` : ''}</div><button class="sm" data-hx="${i}" title="Retirer">✕</button></div>`).join('');
  renderMat();
}
$('#iaList').addEventListener('change', e => { const i = e.target.dataset.m; if (!i) return; if (e.target.checked) M.sel[i] = 1; else delete M.sel[i]; saveMat(); renderMat(); });
$('#iaList').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b) return; const i = b.dataset.i; M.sel[i] = Math.min(20, (M.sel[i] || 0) + +b.dataset.q); if (M.sel[i] < 1) delete M.sel[i]; saveMat(); renderMat(); });
$('#iaQ').oninput = renderMat; $('#iaGoal').oninput = saveMat;
function addHors() {
  const nom = $('#hxNom').value.trim(), br = $('#hxBr').value.trim(), q = Math.max(1, Math.min(20, +$('#hxQ').value || 1));
  if (nom.length < 2) { $('#hxNom').focus(); toast('Écris le nom du matériel.'); return false; }
  const dans = M.items.find(m => sansAcc(m.nom) === sansAcc(nom));
  if (dans) { M.sel[dans.id] = Math.max(M.sel[dans.id] || 0, q); toast(`« ${T.esc(dans.nom)} » est dans la liste : je l'ai coché.`); }
  else { const d = M.hors.find(x => sansAcc(x.nom) === sansAcc(nom)); if (d) { d.q = q; if (br) d.broches = br; } else if (M.hors.length < 20) M.hors.push({ nom, broches: br, q }); }
  $('#hxNom').value = $('#hxBr').value = ''; $('#hxQ').value = 1; saveMat(); renderHors(); schedParse(0); return true;
}
$('#hxAdd').onclick = addHors; ['#hxNom', '#hxBr'].forEach(i => $(i).onkeydown = e => { if (e.key === 'Enter') addHors(); });
$('#hxList').onclick = e => { const b = e.target.closest('[data-hx]'); if (b) { M.hors.splice(+b.dataset.hx, 1); saveMat(); renderHors(); schedParse(0); } };
function iaView(v) { $$('#iaSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); $$('.iav').forEach(d => d.classList.toggle('on', d.id === 'iav' + v)); }
$$('#iaSeg button').forEach(b => b.onclick = () => iaView(b.dataset.v)); $('#iaTo2').onclick = () => iaView(2);
async function copier(t, el) { try { await navigator.clipboard.writeText(t); } catch (e) { const x = el || document.createElement('textarea'); if (!el) { x.value = t; document.body.appendChild(x); } x.select(); document.execCommand('copy'); if (!el) x.remove(); } }
$('#iaGen').onclick = async () => {
  if ($('#hxNom').value.trim()) addHors();          // nom tapé mais pas encore ajouté
  const r = await T.api('/api/ia/prompt', { board: S.board, comps: choisis(), hors: M.hors, goal: $('#iaGoal').value, name: S.name });
  $('#iaPrompt').value = r.text; $('#iaOut').style.display = 'block'; $('#iaOut').scrollIntoView({ block: 'end' });
};
$('#iaCopy').onclick = async () => { const t = $('#iaPrompt').value; if (!t) return; await copier(t, $('#iaPrompt')); toast('Demande copiée : colle-la dans Copilot (Ctrl+V).'); };
function showCabl(rows) {
  S.cabl = Array.isArray(rows) ? rows : []; $('#cabl').style.display = S.cabl.length ? 'block' : 'none';
  $('#cablT').innerHTML = S.cabl.length ? '<table><tr><th>Composant</th><th>Broche</th><th>Port</th><th>Fil</th></tr>' + S.cabl.map(x => '<tr>' + [0, 1, 2, 3].map(i => `<td>${T.esc(x[i] || '')}</td>`).join('') + '</tr>').join('') + '</table>' : '';
}
$('#iaImp').onclick = async () => {
  const r = await T.api('/api/ia/extract', { text: $('#iaResp').value, board: S.board, hors: M.hors });
  if (!r.code) { await modal("<p>Je ne trouve pas de programme dans la réponse.<br>Copie bien tout le message de Copilot. S'il t'a posé une question sur ton matériel, réponds-lui d'abord !</p>"); return; }
  if (getCode().trim() && !(await confirmBox("Le programme de Copilot remplacera celui de l'éditeur (il sera enregistré avant). Continuer ?", 'Importer', 'Annuler'))) return;
  await saveProg(true); S.tp = null; renderTP(); newProgram(r.code, 'Programme Copilot', null); showCabl(r.cablage);
  const d = r.diff || [];
  $('#iaDiff').innerHTML = !r.cablage.length ? '<span class="mut">Je n\'ai pas trouvé de tableau de câblage dans la réponse : fie-toi au schéma.</span>' : d.length ? '<b style="color:var(--warn)">⚠ Le tableau de Copilot et son programme ne disent pas la même chose :</b><br>' + d.map(x => '• ' + T.esc(x)).join('<br>') : '<b style="color:var(--ok)">✔ Le tableau de câblage et le programme sont d\'accord.</b>';
  if (d.length) toast('⚠ Le câblage et le programme de Copilot ne sont pas d\'accord : regarde les détails.', 9000);
  else { showTab('#right', 'circ'); if (r.cablage.length) $('#cabl').open = true; toast('Programme importé : câble comme sur le schéma.'); }
};
async function demandeFix(pb) {
  const errors = [...(S.lastErrs || []), ...((S.parse && S.parse.errors) || [])];
  const r = await T.api('/api/ia/fix', { board: S.board, code: getCode(), errors, pb });
  await copier(r.text); await modal(`<h3>Demande de correction copiée</h3><p>Colle-la dans Copilot (Ctrl+V), puis reviens dans <b>② La réponse de Copilot</b> pour importer le programme corrigé.</p><textarea readonly style="width:100%;height:170px;font:12px Consolas,monospace">${T.esc(r.text)}</textarea>`); showTab('#right', 'ia'); iaView(2); $('#iaResp').value = '';
}
$('#cabl').ontoggle = () => circ.fit();
$('#fxGo').onclick = () => demandeFix($('#fxPb').value);
$('#simSend').onclick = async () => { const v = $('#simIn').value; $('#simIn').value = ''; if (!sim.ready) { toast('Lance d\'abord la simulation (▶ Lecture).'); return; } await T.api('/api/sim', { op: 'serin', sid: sim.sid, text: v }); sim.flush(); };
$('#simIn').onkeydown = e => { if (e.key === 'Enter') $('#simSend').click(); };

/* ───────────── carte, port, compilation, téléversement ───────────── */
$('#board').innerHTML = Object.entries(META.boards).map(([k, v]) => `<option value="${k}">${T.esc(v.nom)}</option>`).join('');
$('#board').onchange = e => { S.board = e.target.value; schedParse(0); };
const serialOK = () => 'serial' in navigator;
async function needSerial() {
  const ua = navigator.userAgent, edge = /Edg\//.test(ua), ff = /Firefox\//.test(ua);
  if (ff) { await modal("<h3>Navigateur non compatible</h3><p>Pour téléverser vers la carte, utilise <b>Google Chrome</b> ou <b>Microsoft Edge</b> (pas Firefox).</p>"); return false; }
  if (!window.isSecureContext || !serialOK()) {
    if (!window.isSecureContext) {
      const fl = (edge ? 'edge' : 'chrome') + '://flags/#unsafely-treat-insecure-origin-as-secure';
      await modal(`<h3>Un réglage à faire une seule fois</h3><p>Tu es bien sur ${edge ? 'Edge' : 'Chrome'}, mais pour parler à la carte il exige une page « sécurisée », et l'adresse réseau ne l'est pas. On peut l'autoriser :</p>
      <ol><li>Ouvre un nouvel onglet et tape <code>${fl}</code></li>
      <li>Dans la case de texte, colle : <code>${T.esc(location.origin)}</code></li><li>Mets le réglage sur <b>Enabled</b> puis clique sur <b>Relaunch</b>.</li></ol>
      <p style="color:var(--mut)">Sur le PC du professeur, ouvre plutôt <code>http://localhost:${T.esc(location.port || '80')}</code> : il n'y a alors rien à régler. Le service informatique peut aussi déployer ce réglage sur tous les postes.</p>`);
    } else {
      await modal("<h3>Navigateur non compatible</h3><p>Ce navigateur ne sait pas parler à la carte (Web Serial). Utilise une version à jour de <b>Google Chrome</b> ou <b>Microsoft Edge</b>.</p>");
    }
    return false;
  }
  return true;
}
function usbBoards(info) { const u = META.usb.find(x => x.vid === info.usbVendorId && x.pid === info.usbProductId); return u ? u.boards : null; }
async function choosePort() {
  if (!(await needSerial())) return null;
  try { const p = await navigator.serial.requestPort(); S.port = p; S.portInfo = p.getInfo(); showPort(); return p; } catch (e) { return null; }
}
function showPort() {
  const i = S.portInfo; if (!S.port) { $('#bPort').textContent = '🔌 Choisir le port'; return; }
  const bs = i && usbBoards(i); $('#bPort').textContent = '🔌 ' + (i && i.usbVendorId ? 'USB ' + i.usbVendorId.toString(16).toUpperCase().padStart(4, '0') + ':' + i.usbProductId.toString(16).toUpperCase().padStart(4, '0') : 'port série') + (bs ? ' · ' + bs.map(b => META.boards[b].nom).join(' / ') : '');
}
$('#bPort').onclick = choosePort;
async function restorePorts() { if (serialOK() && window.isSecureContext) { try { const ps = await navigator.serial.getPorts(); if (ps.length) { S.port = ps[0]; S.portInfo = ps[0].getInfo(); showPort(); } } catch (e) { } } }

let busy = false;
async function runCompile(upload) {
  if (busy) { say('Une opération est déjà en cours…', 'warn'); return; }
  const boardKey = S.board;
  if (upload && !['uno', 'nano', 'nanoold', 'mega'].includes(boardKey)) {
    await modal(`<h3>Téléversement depuis le navigateur</h3><p>Depuis cette page, je sais téléverser sur <b>Arduino Uno, Nano et Mega 2560</b>. Pour ${T.esc(META.boards[boardKey].nom)}, clique sur <b>✔ Vérifier</b> pour contrôler ton programme, puis exporte-le en <b>.ino</b> (menu Fichier) et téléverse-le avec l'IDE Arduino.</p>`); return;
  }
  if (upload) {
    if (!(await needSerial())) return;
    if (!S.port && !(await choosePort())) { say('Aucun port choisi.', 'warn'); return; }
    const bs = S.portInfo && usbBoards(S.portInfo);
    if (bs && !bs.includes(boardKey) && !(await confirmBox(`⚠ Le port choisi ressemble à : <b>${bs.map(b => T.esc(META.boards[b].nom)).join(', ')}</b>.<br>Mais tu as choisi : <b>${T.esc(META.boards[boardKey].nom)}</b>.<br><br>Téléverser quand même ?`, 'Téléverser quand même', 'Annuler'))) return;
  }
  busy = true; $('#bVerify').disabled = $('#bUpload').disabled = true; showTab('#bottom', 'con'); S.cerrs = {}; S.act = upload ? 'téléverse' : 'vérifie';
  say(`━━━ ${upload ? 'Téléversement' : 'Vérification'} pour ${META.boards[boardKey].nom} ━━━`, 'title');
  if (S.parse && S.parse.errors.length) say(`Attention, ligne ${S.parse.errors[0].line} : ${S.parse.errors[0].msg} (je lance quand même le compilateur)`, 'warn');
  try {
    say('Compilation en cours… (la première fois, ça peut prendre une minute)');
    let r = await T.api('/api/compile', { code: getCode(), board: boardKey, name: S.name });
    for (let again = 0; again < 2 && !r.ok && (r.need_lib || r.need_core); again++) {
      const what = r.need_lib ? `La bibliothèque « ${r.need_lib} » manque.` : `Le support de la carte (${r.need_core}) n'est pas installé.`;
      if (!(await confirmBox(what + '<br>L\'installer maintenant ? (internet nécessaire sur le PC du professeur)', 'Installer', 'Non'))) break;
      say('Installation… patiente.', 'title'); const ins = await T.api('/api/install', { kind: r.need_lib ? 'lib' : 'core', name: r.need_lib || r.need_core });
      if (!ins.ok) { say(ins.log.slice(-600), 'err'); break; }
      say('Installé ✔ — nouvelle compilation…'); r = await T.api('/api/compile', { code: getCode(), board: boardKey, name: S.name });
    }
    if (r.nocli) { if (S.parse && S.parse.errors.length) say('✘ Corrige d\'abord cette erreur.', 'err'); else say('✔ TREDAN n\'a pas trouvé d\'erreur dans ton programme : tu peux le simuler.'); say('💡 Cette version web ne contient pas le compilateur Arduino. Pour envoyer le programme sur une vraie carte : menu Fichier → exporter en .ino, puis IDE Arduino.', 'help'); return; }
    S.lastErrs = r.errors || [];
    S.cerrs = {}; const seen = new Set();
    (r.errors || []).forEach(e => { S.cerrs[e.line] = 1; const k = e.line + e.msg; if (!seen.has(k)) { seen.add(k); sayErr(e.line, e.msg, e.help); } });
    Object.assign(S.errs, S.cerrs); renderEd();
    if (!r.ok) {
      if (!(r.errors || []).length) say((r.log || '').slice(-900), 'err');
      say('✘ Échec de la compilation', 'err');
      if (r.need_header) say(`💡 La bibliothèque qui contient « ${r.need_header} » n'est pas installée sur le PC du professeur : il vient d'être prévenu.`, 'help');
      else { const d = say('🤖 Demander à Copilot de corriger'); d.style.cssText = 'color:var(--acc);cursor:pointer;text-decoration:underline'; d.onclick = () => demandeFix(''); }
      return;
    }
    if (!upload) { say('✔ Vérification : aucun problème !', 'ok'); pushState('save'); return; }
    if (!r.hex) { say('✘ Le compilateur n\'a pas produit de fichier .hex.', 'err'); return; }
    say('Compilation réussie ✔ — envoi vers la carte…', 'ok');
    try { await flash(r.hex, boardKey); }
    catch (e) {
      if (!/sync/.test(e.message || '') || !['nano', 'nanoold'].includes(boardKey)) throw e;
      const autre = boardKey === 'nano' ? 'nanoold' : 'nano'; say(`   pas de réponse : j'essaie comme « ${META.boards[autre].nom} »…`, 'warn'); await T.sleep(400);
      await flash(r.hex, autre); S.board = autre; $('#board').value = autre;
    }
    say('✔ Téléversement réussi !', 'ok'); pushState('upload'); toast('✔ Programme téléversé sur la carte');
  } catch (e) { say('✘ ' + (e.message || e), 'err'); if (/sync|réponse/i.test(e.message || '')) say('💡 Vérifie le câble USB, le port, et le choix de la carte (Nano : essaie « ancien bootloader »).', 'help'); }
  finally { busy = false; $('#bVerify').disabled = $('#bUpload').disabled = false; }
}
$('#bVerify').onclick = () => runCompile(false); $('#bUpload').onclick = () => runCompile(true);

/* ---- Intel HEX + STK500v1 (Uno, Nano) par Web Serial ---- */
function parseHex(txt) {
  const mem = new Map(); let ext = 0, max = 0;
  for (const raw of txt.split(/\r?\n/)) {
    const l = raw.trim(); if (!l.startsWith(':')) continue;
    const n = parseInt(l.substr(1, 2), 16), a = parseInt(l.substr(3, 4), 16), t = parseInt(l.substr(7, 2), 16);
    if (t === 0) for (let i = 0; i < n; i++) { const ad = ext + a + i; mem.set(ad, parseInt(l.substr(9 + i * 2, 2), 16)); if (ad + 1 > max) max = ad + 1; }
    else if (t === 4) ext = parseInt(l.substr(9, 4), 16) << 16; else if (t === 2) ext = parseInt(l.substr(9, 4), 16) << 4; else if (t === 1) break;
  }
  const out = new Uint8Array(max).fill(0xFF); mem.forEach((v, k) => out[k] = v); return out;
}
class Ser {
  constructor(port) { this.port = port; this.buf = []; this.w = []; }
  async open(baud) { await this.port.open({ baudRate: baud }); this.reader = this.port.readable.getReader(); this.writer = this.port.writable.getWriter(); this.loop = this.rd(); }
  async rd() { try { for (; ;) { const { value, done } = await this.reader.read(); if (done) break; if (value) { for (const b of value) this.buf.push(b); this.onData && this.onData(value); const w = this.w; this.w = []; w.forEach(f => f()); } } } catch (e) { } }
  async read(n, ms) { const end = Date.now() + ms; while (this.buf.length < n) { const left = end - Date.now(); if (left <= 0) return null; await new Promise(r => { const t = setTimeout(r, left); this.w.push(() => { clearTimeout(t); r(); }); }); } return this.buf.splice(0, n); }
  async write(a) { await this.writer.write(new Uint8Array(a)); }
  async close() { try { await this.reader.cancel(); } catch (e) { } try { this.reader.releaseLock(); } catch (e) { } try { this.writer.releaseLock(); } catch (e) { } try { await this.loop; } catch (e) { } try { await this.port.close(); } catch (e) { } }
}
async function flash(hexTxt, boardKey) {
  const data = parseHex(hexTxt), PAGE = 128, baud = boardKey === 'nanoold' ? 57600 : 115200;
  await monClose();
  if (boardKey === 'mega') return flashMega(data);
  const s = new Ser(S.port);
  try { await s.open(baud); } catch (e) { throw new Error("Impossible d'ouvrir le port (déjà utilisé par un autre programme ? ferme l'IDE Arduino ou le moniteur série)."); }
  try {
    await S.port.setSignals({ dataTerminalReady: false, requestToSend: false }); await T.sleep(250);
    await S.port.setSignals({ dataTerminalReady: true, requestToSend: true }); await T.sleep(60);
    let ok = false;
    for (let i = 0; i < 14 && !ok; i++) { s.buf.length = 0; await s.write([0x30, 0x20]); const r = await s.read(2, 120); if (r && r[0] === 0x14 && r[1] === 0x10) ok = true; }
    if (!ok) throw new Error("La carte ne répond pas (sync). Vérifie la carte choisie et le câble.");
    const cmd = async (arr, nResp, ms = 1500) => { s.buf.length = 0; await s.write(arr); const r = await s.read(nResp, ms); if (!r || r[0] !== 0x14 || r[nResp - 1] !== 0x10) throw new Error('La carte a répondu de travers (réponse inattendue).'); return r; };
    const sig = await cmd([0x75, 0x20], 5); const sg = sig.slice(1, 4).map(x => x.toString(16).padStart(2, '0')).join('');
    if (sg !== '1e950f' && sg !== '1e9514') say('⚠ Microcontrôleur inattendu (' + sg + ') : ce n\'est pas un ATmega328P.', 'warn');
    await cmd([0x50, 0x20], 2);
    const pages = Math.ceil(data.length / PAGE); let lastPct = -1;
    for (let p = 0; p < pages; p++) {
      const off = p * PAGE, chunk = new Uint8Array(PAGE).fill(0xFF); chunk.set(data.subarray(off, off + PAGE));
      const wa = off >> 1;
      await cmd([0x55, wa & 255, wa >> 8, 0x20], 2);
      await cmd([0x64, 0, PAGE, 0x46, ...chunk, 0x20], 2, 2000);
      const pct = Math.floor((p + 1) * 50 / pages) * 2; if (pct !== lastPct && pct % 20 === 0) { lastPct = pct; say(`   écriture ${pct} %…`); }
    }
    say('   vérification…');
    for (let p = 0; p < pages; p++) {
      const off = p * PAGE, wa = off >> 1; await cmd([0x55, wa & 255, wa >> 8, 0x20], 2);
      s.buf.length = 0; await s.write([0x74, 0, PAGE, 0x46, 0x20]); const r = await s.read(PAGE + 2, 2000);
      if (!r || r[0] !== 0x14 || r[PAGE + 1] !== 0x10) throw new Error('Vérification impossible (pas de réponse).');
      for (let i = 0; i < PAGE; i++) { const exp = off + i < data.length ? data[off + i] : 0xFF; if (r[1 + i] !== exp) throw new Error('Erreur de vérification à l\'adresse ' + (off + i) + ' : la carte n\'a pas bien enregistré le programme.'); }
    }
    await s.write([0x51, 0x20]); await s.read(2, 500);
  } finally { await s.close(); }
}

/* Mega 2560 : bootloader « stk500v2 » (paquets 0x1B … somme XOR), pages de 256 octets, adresses étendues */
async function flashMega(data) {
  const PAGE = 256, s = new Ser(S.port);
  try { await s.open(115200); } catch (e) { throw new Error("Impossible d'ouvrir le port (déjà utilisé par un autre programme ? ferme l'IDE Arduino ou le moniteur série)."); }
  let seq = 0;
  const frame = body => { seq = (seq % 255) + 1; const f = [0x1B, seq, body.length >> 8, body.length & 255, 0x0E, ...body]; let c = 0; f.forEach(b => c ^= b); f.push(c); return f; };
  const cmd = async (body, ms = 1500) => {
    s.buf.length = 0; await s.write(frame(body));
    const end = Date.now() + ms; let h;
    for (;;) {                                   // on cherche le début 0x1B de la réponse
      const left = end - Date.now(); if (left <= 0) throw new Error('La carte ne répond pas (Mega).');
      const b = await s.read(1, left); if (!b) throw new Error('La carte ne répond pas (Mega).');
      if (b[0] !== 0x1B) continue;
      h = await s.read(4, 500); if (!h) throw new Error('Réponse incomplète de la carte.'); break;
    }
    const n = (h[1] << 8) | h[2]; if (h[3] !== 0x0E) throw new Error('La carte a répondu de travers (réponse inattendue).');
    const rest = await s.read(n + 1, ms); if (!rest) throw new Error('Réponse incomplète de la carte.');
    let c = 0x1B; [...h, ...rest.slice(0, n)].forEach(b => c ^= b); if (c !== rest[n]) throw new Error('Erreur de transmission (somme de contrôle).');
    const r = rest.slice(0, n); if (r[0] !== body[0] || r[1] !== 0x00) throw new Error('La carte a refusé la commande 0x' + body[0].toString(16) + '.'); return r;
  };
  try {
    await S.port.setSignals({ dataTerminalReady: false, requestToSend: false }); await T.sleep(250);
    await S.port.setSignals({ dataTerminalReady: true, requestToSend: true }); await T.sleep(60);
    let ok = false;
    for (let i = 0; i < 25 && !ok; i++) { try { await cmd([0x01], 150); ok = true; } catch (e) { } }
    if (!ok) throw new Error("La carte ne répond pas (sync). Vérifie la carte choisie et le câble.");
    try { await cmd([0x10, 200, 100, 25, 32, 0, 0x53, 3, 0xAC, 0x53, 0, 0]); } catch (e) { }
    const pages = Math.ceil(data.length / PAGE); let lastPct = -1;
    const load = async off => { const w = (off >> 1) | 0x80000000; await cmd([0x06, (w >>> 24) & 255, (w >>> 16) & 255, (w >>> 8) & 255, w & 255]); };
    for (let p = 0; p < pages; p++) {
      const off = p * PAGE, chunk = new Uint8Array(PAGE).fill(0xFF); chunk.set(data.subarray(off, off + PAGE));
      await load(off);
      await cmd([0x13, PAGE >> 8, PAGE & 255, 0xC1, 0x0A, 0x40, 0x4C, 0x20, 0xFF, 0xFF, ...chunk], 3000);
      const pct = Math.floor((p + 1) * 50 / pages) * 2; if (pct !== lastPct && pct % 20 === 0) { lastPct = pct; say(`   écriture ${pct} %…`); }
    }
    say('   vérification…');
    for (let p = 0; p < pages; p++) {
      const off = p * PAGE; await load(off);
      const r = await cmd([0x14, PAGE >> 8, PAGE & 255, 0x20], 3000);
      for (let i = 0; i < PAGE; i++) { const exp = off + i < data.length ? data[off + i] : 0xFF; if (r[2 + i] !== exp) throw new Error('Erreur de vérification à l\'adresse ' + (off + i) + ' : la carte n\'a pas bien enregistré le programme.'); }
    }
    try { await cmd([0x11, 1, 1]); } catch (e) { }
  } finally { await s.close(); }
}

/* ---- moniteur série de la carte ---- */
$('#baud').innerHTML = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200].map(b => `<option value="${b}"${b === 9600 ? ' selected' : ''}>${b} bauds</option>`).join('');
let mon = null; const dec = new TextDecoder();
async function monOpen() {
  if (!(await needSerial())) return; if (!S.port && !(await choosePort())) return;
  mon = new Ser(S.port);
  try { await mon.open(+$('#baud').value); } catch (e) { say('✘ Port occupé ou introuvable.', 'err'); mon = null; return; }
  mon.onData = v => { const o = $('#monOut'); o.textContent += dec.decode(v, { stream: true }); if (o.textContent.length > 20000) o.textContent = o.textContent.slice(-12000); o.scrollTop = o.scrollHeight; mon.buf.length = 0; };
  $('#monBtn').textContent = 'Fermer le moniteur';
}
async function monClose() { if (mon) { const m = mon; mon = null; await m.close(); $('#monBtn').textContent = 'Ouvrir le moniteur'; } }
$('#monBtn').onclick = () => mon ? monClose() : monOpen();
$('#monClr').onclick = () => $('#monOut').textContent = '';
async function monSend() { if (!mon) return; const v = $('#monIn').value; $('#monIn').value = ''; await mon.write(new TextEncoder().encode(v + '\n')); }
$('#monSend').onclick = monSend; $('#monIn').onkeydown = e => { if (e.key === 'Enter') monSend(); };

/* ───────────── réseau de classe ───────────── */
async function pushState(kind) {
  try { await T.api('/api/push', { name: S.name, code: getCode(), board: S.board, title: S.title, tp: S.tp ? tpSummary() : {}, kind: kind || 'auto', act: S.act, progId: S.progId, cablage: S.cabl || [] }); S.lastPushed = getCode(); setOnline(true); } catch (e) { setOnline(false); }
}
function setOnline(b) { S.connected = b; $('#dot').classList.toggle('on', b); }
async function poll() {
  try {
    const r = await T.api(`/api/poll?name=${encodeURIComponent(S.name)}&after=${S.msgAfter}`); setOnline(true);
    if (!S.polled) { S.polled = true; S.msgAfter = r.last || 0; return; }   // anciens messages : on les ignore
    S.msgAfter = r.last || S.msgAfter;
    if (r.mat !== M.rev) fetchMat();
    for (const m of r.msgs) {
      if (m.type === 'msg') toast('📢 <b>Message du professeur</b><br>' + T.esc(m.text), 15000);
      else if (m.type === 'prog' && await confirmBox(`Le professeur t'envoie un programme : <b>${T.esc(m.title)}</b>.<br>L'ouvrir maintenant ? (le tien sera d'abord enregistré)`, 'Ouvrir', 'Plus tard')) { await saveProg(true); S.tp = null; renderTP(); newProgram(m.code, m.title, m.board); }
    }
  } catch (e) { setOnline(false); }
}
setInterval(() => { if (S.name) pushState('auto'); }, 4000);
setInterval(() => S.name && poll(), 3000);
window.addEventListener('beforeunload', () => { sim.close(); });

/* ───────────── démarrage ───────────── */
$('#bTheme').onclick = () => { const l = document.body.classList.toggle('light'); circ.dark = !l; circ.sig = {}; circ.paintAll(); try { localStorage.setItem('tredan_theme', l ? 'light' : 'dark'); } catch (e) { } };
try { if (localStorage.getItem('tredan_theme') === 'light') { document.body.classList.add('light'); circ.dark = false; } } catch (e) { }
async function start(name) {
  S.name = name.trim().slice(0, 40) || 'anonyme'; try { localStorage.setItem('tredan_name', S.name); sessionStorage.setItem('tredan_on', '1'); } catch (e) { }
  S.polled = false; loadMat(); fetchMat();
  $('#login').style.display = 'none'; $('#whotxt').textContent = S.name + (isLocal ? ' (PC prof)' : '');
  try { const t = JSON.parse(localStorage.getItem('tredan_tp_' + S.name) || 'null'); if (t && TPS.find(x => x.id === t.id)) S.tp = t; } catch (e) { }
  const rp = await T.api('/api/progs?b=1&name=' + encodeURIComponent(S.name)), ps = rp.progs, br = rp.brouillon;
  if (ps.length) { const p = ps[0]; S.progId = p.id; S.title = p.title; S.board = META.boards[p.board] ? p.board : 'uno'; $('#board').value = S.board; setCode(p.code); if (!(p.tp && p.tp.id)) S.tp = null; }
  else { S.tp = null; newProgram(META.new, 'Sans titre', 'uno'); }
  if (ps.length) showCabl(ps[0].cablage);
  if (br && br.code && (!ps.length || (br.date > ps[0].date && br.code !== ps[0].code))) {      // travail non enregistré la dernière fois
    openProg(Object.assign({}, br, { id: ps.some(p => p.id === br.progId) ? br.progId : null })); toast('↩ J\'ai retrouvé ton travail non enregistré.');
  }
  $('#title').textContent = S.title; renderTP(); listProgs(); restorePorts(); pushState('auto'); poll();
}
$('#who').onclick = () => { $('#login').style.display = 'flex'; $('#nameIn').value = S.name; $('#nameIn').focus(); };
$('#nameGo').onclick = () => { const v = $('#nameIn').value.trim(); if (v) start(v); };
$('#nameIn').onkeydown = e => { if (e.key === 'Enter') $('#nameGo').click(); };
setFont(14); $('#board').value = 'uno';
let saved = ''; try { saved = localStorage.getItem('tredan_name') || ''; } catch (e) { }
$('#nameIn').value = saved || (isLocal ? 'Professeur' : ''); $('#nameIn').focus();
let enCours = false; try { enCours = !!sessionStorage.getItem('tredan_on'); } catch (e) { }
if (saved && enCours) start(saved);            // simple rechargement de la page ; sinon on redemande qui est là (PC partagés)
window.TREDAN = { S, M, sim, circ, blocks, setCode, doParse };
})();
