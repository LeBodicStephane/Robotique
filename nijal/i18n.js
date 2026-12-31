/* NIJAL : langues (fr, en, es, zh, pt, ja, de, it). Clés = texte français ; sans traduction, le français reste affiché. */
(function () {
  var SUP = ['fr', 'en', 'es', 'zh', 'pt', 'ja', 'de', 'it'], L = null;
  try { L = localStorage.getItem('nijal:lang'); } catch (e) { }
  if (SUP.indexOf(L) < 0) { var n = ((navigator.language || 'fr') + '').slice(0, 2).toLowerCase(); L = SUP.indexOf(n) >= 0 ? n : 'en'; }
  window.LANG = L; document.documentElement.lang = L === 'zh' ? 'zh-Hans' : L; window.NJ_DBG = window.NJ_DBG || null;
  var D = (window.NJ_LANGS && window.NJ_LANGS[L]) || null, frags = [], PT = ((window.NJ_PATS && window.NJ_PATS[L]) || []).map(function (p) { return [new RegExp('\\b' + p[0], 'g'), p[1]]; });
  if (D) frags = Object.keys(D).filter(function (k) { return k.length >= 8; }).sort(function (a, b) { return b.length - a.length; });
  var cache = Object.create(null);
  function tr(s) {
    if (!D || typeof s !== 'string' || !s) return s;
    var t = s.trim(); if (!t) return s;
    if (window.NJ_DBG && !Object.prototype.hasOwnProperty.call(D, t)) window.NJ_DBG.add(t);
    if (cache[s] !== undefined) return cache[s];
    var r, lead = s.slice(0, s.indexOf(t)), tail = s.slice(s.indexOf(t) + t.length);
    if (Object.prototype.hasOwnProperty.call(D, t)) r = lead + D[t] + tail;
    else { var x = s; for (var i = 0; i < frags.length; i++) { var k = frags[i]; if (x.indexOf(k) >= 0) x = x.split(k).join(D[k]); } for (var j = 0; j < PT.length; j++) x = x.replace(PT[j][0], PT[j][1]); r = x; }
    if (Object.keys(cache).length > 4000) cache = Object.create(null);
    cache[s] = r; return r;
  }
  window.T = tr;
  /* Blockly : fichier de messages de la langue */
  var ml = { fr: 'fr', en: 'en', es: 'es', zh: 'zh-hans', pt: 'pt', ja: 'ja', de: 'de', it: 'it' }[L];
  window.NJ_MSG = './msg_' + ml + '.js';
  if (window.NJ_MSGS) { if (window.Blockly && window.NJ_MSGS[ml]) window.NJ_MSGS[ml].call(window); }
  else if (window.Blockly) document.write('<script src="' + window.NJ_MSG + '"><\/script>');
  /* texte dessiné sur les canvas (écrans de pilotage, TNI) */
  if (D && window.CanvasRenderingContext2D && !/nocv/.test(location.search)) { var P = CanvasRenderingContext2D.prototype; ['fillText', 'strokeText'].forEach(function (n) { var o = P[n]; P[n] = function (t) { arguments[0] = tr(String(t)); return o.apply(this, arguments); }; }); }
  /* traduction automatique du DOM */
  var ATTR = ['placeholder', 'title', 'aria-label'];
  function doNode(n) {
    if (n.nodeType === 3) { var p = n.parentNode; if (p && /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return; var v = n.nodeValue; if (v && /\S/.test(v) && v !== n.__nj) { var w = tr(v); if (w !== v) { n.__nj = w; n.nodeValue = w; } } }
    else if (n.nodeType === 1) {
      if (/^(SCRIPT|STYLE)$/.test(n.nodeName)) return;
      for (var i = 0; i < ATTR.length; i++) { var a = n.getAttribute && n.getAttribute(ATTR[i]); if (a) { var b = tr(a); if (b !== a) n.setAttribute(ATTR[i], b); } }
      for (var c = n.firstChild; c; c = c.nextSibling) doNode(c);
    }
  }
  var busy = false;
  function start() {
    if (!D || /nodom/.test(location.search)) return;
    doNode(document.body);
    new MutationObserver(function (ms) {
      if (busy) return; busy = true;
      try { ms.forEach(function (m) { if (m.type === 'characterData') doNode(m.target); else if (m.type === 'attributes') doNode(m.target); else m.addedNodes.forEach(doNode); }); } finally { busy = false; }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  /* sélecteur de langue dans l'en-tête */
  function picker() {
    var h = document.querySelector('header'); if (!h) return;
    var s = document.createElement('select'); s.id = 'langSel'; s.title = 'Language'; s.style.cssText = 'padding:3px 6px';
    [['fr', '🇫🇷 Français'], ['en', '🇬🇧 English'], ['es', '🇪🇸 Español'], ['pt', '🇧🇷 Português'], ['de', '🇩🇪 Deutsch'], ['it', '🇮🇹 Italiano'], ['ja', '🇯🇵 日本語'], ['zh', '🇨🇳 中文']].forEach(function (o) { var e = document.createElement('option'); e.value = o[0]; e.textContent = o[1]; if (o[0] === L) e.selected = true; s.appendChild(e); });
    s.onchange = function () { try { localStorage.setItem('nijal:lang', s.value); } catch (e) { } location.reload(); };
    var sp = h.querySelector('.sp'); if (sp && sp.nextSibling) h.insertBefore(s, sp.nextSibling); else h.appendChild(s);
  }
  document.addEventListener('DOMContentLoaded', function () { picker(); start(); });
})();
