'use strict';
/* contrôleur de vol (édition famille) : remplace la page « professeur » */
let DATA = null, PIN = ''; try { PIN = sessionStorage.getItem('nijal:pin') || ''; } catch (e) { }
async function papi(path, body = {}) {
  try { return await api(path, { ...body, pin: PIN }); }
  catch (e) { if (e.status === 403) { const p = prompt('Code PIN du contrôleur (affiché dans la fenêtre NIJAL du PC) :'); if (p === null) throw e; PIN = p.trim(); try { sessionStorage.setItem('nijal:pin', PIN); } catch (x) { } return papi(path, body); } throw e; }
}
const cmd = async (c, o = {}) => { try { await papi('/api/prof/cmd', { cmd: c, ...o }); } catch (e) { toast(e.message, 4000, 'bad'); } await refresh(); };
$('#rCircuit').innerHTML = Object.entries(S.CIRCUITS).map(([k, c]) => `<option value="${k}">${esc(c.nom)} ${'◆'.repeat(c.diff)}</option>`).join('');
$('#rOpen').onclick = () => cmd('race_open', { circuit: $('#rCircuit').value, laps: +$('#rLaps').value, mode: 'libre', bots: +$('#rBots').value, botLevel: 1, brevet: false, delire: $('#rDelire').checked });
$('#rGo').onclick = () => cmd('race_go'); $('#rStop').onclick = () => cmd('race_stop'); $('#rClose').onclick = () => cmd('race_close');
$('#sMode').onchange = () => { $('#sDef').classList.toggle('hidden', $('#sMode').value !== 'defile'); };
$('#sPrep').onclick = async () => {
  const def = $('#sMode').value === 'defile';
  await cmd('ctl', { showSimple: $('#cShowS').checked });
  const who = def ? [...document.querySelectorAll('#sWho input:checked')].map(x => x.value) : null;
  await cmd('show_config', { n: +$('#sN').value, duration: Math.max(20, Math.min(120, +$('#sD').value || 45)), storyboard: def ? '' : M.STORYBOARDS[$('#cShowS').checked ? 'simple' : 'classique'], force: def && $('#sForce').checked, who });
  await cmd('show_prepare', { mode: def ? 'defile' : 'troupe' });
  toast(def ? 'Défilé prêt : appuie sur « Lancer ». Tout passera sur l’écran TV (/tni).' : 'Spectacle prêt : appuie sur « Lancer ».', 3500, 'good');
};
$('#cUnlock').onchange = () => cmd('ctl', { unlockAll: $('#cUnlock').checked });
$('#cNoFly').onchange = () => cmd('ctl', { noFly: $('#cNoFly').checked });
$('#sPlay').onclick = () => cmd('show_play'); $('#sClose').onclick = () => cmd('show_close');
function render() {
  if (!DATA) return;
  $('#addr').textContent = DATA.urls[0] || '';
  const on = DATA.students.filter(s => s.online);
  $('#count').textContent = on.length; $('#who').innerHTML = on.map(s => `<span class="who on">${esc(s.nom)}</span>`).join('') || '<span class="dim">Personne pour l’instant.</span>';
  const rc = DATA.race;
  $('#rState').textContent = !rc ? 'Aucune course ouverte.' : `${S.CIRCUITS[rc.circuit]?.nom} · ${rc.laps} tour(s) · ${rc.count} pilote(s) · ${{ grid: 'sur la grille', running: 'course lancée', finished: 'terminée' }[rc.phase]}`;
  $('#rGo').disabled = !rc || rc.phase !== 'grid'; $('#rStop').disabled = !rc || rc.phase === 'finished'; $('#rClose').disabled = !rc;
  $('#rList').innerHTML = !rc ? '' : rc.phase === 'finished' ? '<ol style="padding-left:20px">' + rc.results.map(r => `<li>${esc(r.name)} — ${r.finish != null ? fmt(r.finish) : r.gate + ' portes'}</li>`).join('') + '</ol>' : rc.pilots.map(p => `<span class="who">${esc(p.name)}</span>`).join('');
  $('#sPlay').disabled = DATA.show.phase === 'idle';
  { const box = $('#sWho'), sel = new Set([...box.querySelectorAll('input:checked')].map(x => x.value)), known = box._k || (box._k = new Set()), list = DATA.students.filter(x => x.hasShow), sig = list.map(x => x.nom).join('|');
    if (box.dataset.sig !== sig) { box.dataset.sig = sig; box.innerHTML = list.length ? 'Élèves qui présentent un spectacle : ' + list.map(x => `<label class="who"><input type="checkbox" value="${esc(x.nom)}" ${sel.has(x.nom) || !known.has(x.nom) ? 'checked' : ''}> ${esc(x.nom)}</label>`).join('') : 'Aucun élève n’a encore préparé de spectacle.'; list.forEach(x => known.add(x.nom)); } }
  if (DATA.ctl && document.activeElement !== $('#cUnlock')) $('#cUnlock').checked = !!DATA.ctl.unlockAll;
  if (DATA.ctl && document.activeElement !== $('#cNoFly')) $('#cNoFly').checked = !!DATA.ctl.noFly;
  $('#recs').innerHTML = Object.entries(DATA.records).map(([k, r]) => `<div>${S.CIRCUITS[k]?.nom || esc(k)} : <b>${fmt(r.t)}</b> (${esc(r.name)})</div>`).join('') || '<p class="dim">Aucun record pour l’instant.</p>';
  $('#champ').innerHTML = DATA.champ.length ? '<h3>Championnat</h3><ol style="padding-left:22px">' + DATA.champ.map(c => `<li>${esc(c[0])} — ${c[1]} pts</li>`).join('') + '</ol>' : '';
}
let busy = false;
async function refresh() { if (busy) return; busy = true; try { DATA = await papi('/api/prof/state'); render(); } catch (e) { $('#count').textContent = '⚠'; } busy = false; }
(async function loop() { await refresh(); setTimeout(loop, 900); })();
