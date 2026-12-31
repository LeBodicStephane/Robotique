/* common.js — petits outils partagés par toutes les pages */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function h(tag, attrs) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
    else if (k.slice(0, 2) === 'on') el[k] = v; else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
  }
  for (let i = 2; i < arguments.length; i++) {
    const c = arguments[i]; if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) c.forEach(x => x && el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x));
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return el;
}
async function api(path, body) {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    return await r.json();
  } catch (e) { return { err: 'Pas de connexion au serveur' }; }
}
function loadRegistry() { return fetch('/registry.json').then(r => r.json()); }

/* flux temps réel (reconnexion automatique) */
function connect(o) {
  let es, ok = false;
  function open() {
    es = new EventSource('/events?role=' + (o.role || 'eleve') + '&sid=' + encodeURIComponent(o.sid || '') + (o.pin ? '&pin=' + encodeURIComponent(o.pin) : ''));
    es.onmessage = ev => { try { o.onMsg(JSON.parse(ev.data)); } catch (e) { console.error(e); } };
    es.onopen = () => { ok = true; o.onStatus && o.onStatus(true); };
    es.onerror = () => { if (ok) o.onStatus && o.onStatus(false); ok = false; es.close(); setTimeout(open, 1500); };
  }
  open();
}

/* ---------- équipement ---------- */
function eqCost(reg, eq) { let s = 0; for (const k in reg.catalog) s += reg.catalog[k][eq[k]].cout; return s; }
const POWER = { pelle: 0.15, pique: 0.5, marteau: 0.7, catapulte: 0.45, lame: 0.85, flammes: 0.8, tesla: 0.7 };
function deriveStats(reg, eq) {
  const C = reg.catalog, ch = C.ch[eq.ch], pr = C.pr[eq.pr], wp = C.wp[eq.wp], ar = C.ar[eq.ar], se = C.se[eq.se];
  const v = ch.v * pr.vm * ar.vm, mass = ch.mass + ar.mass + wp.mass, hp = ch.hp, eff = hp / (1 - ar.red) / (1 - wp.front * 0.4) + ar.shield;
  return [
    ['VITESSE', v / 140], ['POIDS (poussée)', mass / 24], ['SOLIDITÉ', eff / 220], ['PUISSANCE', POWER[eq.wp]], ['ADHÉRENCE', pr.trac / 1000], ['PORTÉE CAPTEUR', se.range / 160]
  ];
}
function eqIcons(reg, eq) { const C = reg.catalog; return ['ch', 'pr', 'wp', 'ar', 'se'].map(k => C[k][eq[k]].ico).join(' '); }

/* ---------- tournoi (utilisé par l'élève, le TNI et le prof) ---------- */
function renderTournament(el, lob, o) {
  o = o || {}; el.innerHTML = '';
  const P = {}; lob.players.forEach(p => P[p.id] = p);
  const t = lob.tour;
  if (!t) { el.appendChild(h('div', { class: 'empty' }, 'Pas de tournoi pour l\'instant.\nLe prof va le lancer bientôt !')); return; }
  const pill = id => {
    const p = P[id]; if (!p) return h('span', { class: 'pill mut' }, '—');
    return h('span', { class: 'pill' + (o.me === id ? ' me' : ''), style: 'color:' + (o.me === id ? '' : p.color) }, h('i', { style: 'background:' + p.color }), h('span', { style: o.me === id ? '' : 'color:#fff' }, p.name));
  };
  const box = m => {
    const rows = m.ids.map(id => h('div', { class: 'row' + (m.st === 'done' ? (m.win === id ? ' win' : ' lose') : '') }, pill(id), m.st === 'done' && m.win === id ? h('span', null, '🏆') : null));
    if (m.st === 'bye') rows.push(h('div', { class: 'row mut' }, 'qualifié d\'office'));
    if (m.ids.length === 2 && !o.noVs && m.st !== 'done') rows.splice(1, 0, h('div', { class: 'mut', style: 'font-size:11px;text-align:center' }, 'VS'));
    const stl = m.st === 'live' ? h('span', { class: 'badge live' }, 'EN DIRECT') : m.st === 'pending' ? h('span', { class: 'badge wait' }, 'à venir') : null;
    const why = m.st === 'done' ? { ko: '💥 K.O.', ring: '⬇ ring out', time: '⏱ aux points', double: '💥 double K.O.' }[m.reason] : null;
    return h('div', { class: 'bm ' + m.st }, h('div', { class: 'lab' }, h('span', null, m.label), stl || (why ? h('span', null, why) : null)), rows);
  };
  const wrap = h('div', { class: 'tour' });
  wrap.appendChild(h('div', { class: 'thead' }, h('span', null, t.label), t.done ? h('span', { class: 'badge ok' }, 'TERMINÉ') : null));
  if (t.done && t.champion && P[t.champion]) wrap.appendChild(h('div', { class: 'champ', style: 'color:' + P[t.champion].color }, '🏆 ' + P[t.champion].name + ' 🏆'));
  const rounds = h('div', { class: 'rounds' });
  t.rounds.forEach((r, i) => {
    const col = h('div', { class: 'rcol' });
    col.appendChild(h('h4', null, t.kind === 'swiss' || (t.kind === 'poules' && r[0] && r[0].grp) ? 'MANCHE ' + (i + 1) : t.kind === 'royale' ? (i ? 'FINALE' : 'ROYALE') : (r[0] ? r[0].label.replace(/ \d+$/, '') : '')));
    r.forEach(m => col.appendChild(box(m)));
    rounds.appendChild(col);
  });
  wrap.appendChild(rounds);
  if (t.kind === 'poules') {
    const gs = h('div', { class: 'groups', style: 'display:flex;flex-wrap:wrap;gap:12px;margin-top:10px' });
    const letters = 'ABCDEFGH';
    for (let gi = 0; gi < t.ngroups; gi++) {
      const L = letters[gi], rows = t.standings.filter(s => s.g === L);
      const tb = h('table', { class: 'stand', style: 'flex:1;min-width:210px' }, h('tr', null, h('th', { colspan: 2 }, 'POULE ' + L), h('th', null, 'PTS'), h('th', null, 'V'), h('th', null, 'D')));
      rows.forEach((s, i) => tb.appendChild(h('tr', { class: i < 2 ? 'first' : '' }, h('td', null, i + 1), h('td', null, pill(s.id)), h('td', null, s.pts), h('td', null, s.w), h('td', null, s.l))));
      gs.appendChild(tb);
    }
    wrap.appendChild(h('div', { class: 'mut', style: 'font-size:12px;margin-top:8px' }, '2 premiers de chaque poule → phase finale'));
    wrap.appendChild(gs);
  } else if (t.kind !== 'elim') {
    const tb = h('table', { class: 'stand' }, h('tr', null, h('th', null, '#'), h('th', null, 'ROBOT'), h('th', null, 'PTS'), h('th', null, 'V'), h('th', null, 'D'), h('th', null, 'DÉGÂTS')));
    t.standings.forEach((s, i) => tb.appendChild(h('tr', { class: i === 0 ? 'first' : '' }, h('td', null, i + 1), h('td', null, pill(s.id)), h('td', null, s.pts), h('td', null, s.w), h('td', null, s.l), h('td', null, s.dealt))));
    wrap.appendChild(tb);
  }
  el.appendChild(wrap);
}

function playerPill(p, me) { return h('span', { class: 'pill' + (me ? ' me' : ''), style: 'color:' + p.color }, h('i', { style: 'background:' + p.color }), p.name); }
