/* blocks.js — éditeur de programmes en blocs (glisser-déposer maison, sans bibliothèque) */
class BlockEditor {
  constructor(o) {
    this.reg = o.reg; this.spec = {}; this.reg.blocks.forEach(b => this.spec[b.id] = b);
    this.cat = {}; this.reg.cats.forEach(c => this.cat[c.id] = c);
    this.palEl = o.palette; this.ws = o.workspace; this.onChange = o.onChange || (() => { });
    this.prog = { start: [], loop: [] }; this.hist = []; this.meta = new WeakMap(); this.drag = null; this.curCat = 'mouv';
    this.runEl = null;
    this.buildPalette(); this.render();
    this.ws.addEventListener('pointerdown', e => this.down(e, false));
    this.palEl.addEventListener('pointerdown', e => this.down(e, true));
  }

  /* ---------- modèle ---------- */
  newNode(id) {
    const sp = this.spec[id], n = { t: id };
    for (const k in sp.args) { const a = sp.args[k]; n[k] = a[0] === 'num' ? a[1] : a[0] === 'sel' ? a[1][0][0] : null; }
    if (sp.kind === 'c') { n.body = []; if (sp.bodies === 2) n.else = []; }
    return n;
  }
  defaultOf(node, arg) { const a = this.spec[node.t].args[arg]; return a[0] === 'num' ? a[1] : null; }
  setProg(p) {
    p = JSON.parse(JSON.stringify(p || {}));
    const fix = l => { (l || []).forEach(n => { if (n.body) fix(n.body); if (n.else) fix(n.else); }); return l || []; };
    this.prog = { start: fix(p.start), loop: fix(p.loop) }; this.hist = []; this.render();
  }
  getProg() { return JSON.parse(JSON.stringify(this.prog)); }
  count() { const c = l => l.reduce((s, n) => s + 1 + c(n.body || []) + c(n.else || []), 0); return c(this.prog.start) + c(this.prog.loop); }
  checkpoint() { this.hist.push(JSON.stringify(this.prog)); if (this.hist.length > 60) this.hist.shift(); }
  undo() { if (!this.hist.length) return; this.prog = JSON.parse(this.hist.pop()); this.render(); this.changed(); }
  clear() { this.checkpoint(); this.prog = { start: [], loop: [] }; this.render(); this.changed(); }
  changed() { this.onChange(this); }
  setRunning(i) {
    if (this.runEl) this.runEl.classList.remove('run');
    this.runEl = i >= 0 ? this.ws.querySelector('[data-i="' + i + '"]') : null;
    if (this.runEl) this.runEl.classList.add('run');
  }

  /* ---------- palette ---------- */
  buildPalette() {
    this.palEl.innerHTML = '';
    const chips = document.createElement('div'); chips.className = 'chips'; this.palEl.appendChild(chips);
    this.list = document.createElement('div'); this.list.className = 'plist'; this.palEl.appendChild(this.list);
    this.chips = {};
    for (const c of this.reg.cats) {
      const b = document.createElement('button'); b.className = 'chip'; b.textContent = c.nom; b.style.setProperty('--c', c.col);
      b.onclick = () => { this.curCat = c.id; this.fillPalette(); }; chips.appendChild(b); this.chips[c.id] = b;
    }
    this.fillPalette();
  }
  fillPalette() {
    for (const k in this.chips) this.chips[k].classList.toggle('on', k === this.curCat);
    this.list.innerHTML = '';
    for (const sp of this.reg.blocks) {
      if (sp.cat !== this.curCat) continue;
      const n = this.newNode(sp.id), el = sp.kind === 's' || sp.kind === 'c' ? this.stmtEl(n, null, true) : this.repEl(n, null, null, true);
      const wrap = document.createElement('div'); wrap.className = 'pitem'; wrap.appendChild(el); this.list.appendChild(wrap);
      this.meta.set(el, { pal: sp.id });
    }
  }

  /* ---------- rendu ---------- */
  render() {
    this.ws.innerHTML = ''; this.sockets = []; this.stacks = []; this.counter = 0;
    const mk = (key, title, sub, cls) => {
      const wrap = document.createElement('div'); wrap.className = 'hatwrap ' + cls;
      const hat = document.createElement('div'); hat.className = 'hat'; hat.innerHTML = title + ' <small>' + sub + '</small>'; wrap.appendChild(hat);
      wrap.appendChild(this.stackEl(this.prog[key], true)); this.ws.appendChild(wrap);
    };
    mk('start', '🏁 AU DÉPART', 'une seule fois, au début du combat', 'hs');
    mk('loop', '🔁 EN BOUCLE', 'recommence sans arrêt', 'hl');
    this.runEl = null;
  }
  stackEl(list, top) {
    const st = document.createElement('div'); st.className = 'stack'; this.stacks.push(st); this.meta.set(st, { list });
    for (const n of list) st.appendChild(this.stmtEl(n, list, false));
    return st;
  }
  stmtEl(node, list, proto) {
    const sp = this.spec[node.t], c = this.cat[sp.cat], el = document.createElement('div');
    el.className = 'blk ' + (sp.kind === 'c' ? 'c' : 's'); el.style.setProperty('--c', c.col); if (sp.tip) el.title = sp.tip;
    if (!proto) { el.dataset.i = this.counter++; this.meta.set(el, { node, list }); }
    const hd = document.createElement('div'); hd.className = 'hd'; el.appendChild(hd); this.fillParts(hd, sp, node, proto);
    if (!proto) { const x = document.createElement('span'); x.className = 'x'; x.textContent = '✕'; x.title = 'Supprimer ce bloc'; x.onclick = ev => { ev.stopPropagation(); this.checkpoint(); const i = list.indexOf(node); if (i >= 0) list.splice(i, 1); this.render(); this.changed(); }; hd.appendChild(x); }
    if (sp.kind === 'c') {
      const body = document.createElement('div'); body.className = 'cbody'; body.appendChild(proto ? this.protoStack() : this.stackEl(node.body)); el.appendChild(body);
      if (sp.bodies === 2) {
        const sn = document.createElement('div'); sn.className = 'hd sinon'; sn.textContent = 'sinon'; el.appendChild(sn);
        const b2 = document.createElement('div'); b2.className = 'cbody'; b2.appendChild(proto ? this.protoStack() : this.stackEl(node.else)); el.appendChild(b2);
      }
      const ft = document.createElement('div'); ft.className = 'ft'; el.appendChild(ft);
    }
    return el;
  }
  protoStack() { const d = document.createElement('div'); d.className = 'stack proto'; return d; }
  repEl(node, owner, arg, proto) {
    const sp = this.spec[node.t], c = this.cat[sp.cat], el = document.createElement('span');
    el.className = 'blk rep ' + (sp.kind === 'b' ? 'bool' : 'num'); el.style.setProperty('--c', c.col); if (sp.tip) el.title = sp.tip;
    if (!proto) this.meta.set(el, { rep: node, owner, arg });
    this.fillParts(el, sp, node, proto);
    return el;
  }
  fillParts(host, sp, node, proto) {
    for (const tok of sp.tpl) {
      const k = tok[0];
      if (k === '@') {
        const name = tok.slice(1), s = document.createElement('select'); s.className = 'sel';
        for (const [code, lab] of sp.args[name][1]) { const o = document.createElement('option'); o.value = code; o.textContent = lab; s.appendChild(o); }
        s.value = node[name]; if (proto) s.disabled = true;
        s.onchange = () => { this.checkpoint(); node[name] = s.value; this.changed(); };
        host.appendChild(s);
      } else if (k === '#' || k === '?') {
        const name = tok.slice(1), isB = k === '?', sock = document.createElement('span'); sock.className = 'sock ' + (isB ? 'bool' : 'num');
        const v = node[name];
        if (v && typeof v === 'object') sock.appendChild(this.repEl(v, node, name, proto));
        else if (!isB) {
          const inp = document.createElement('input'); inp.type = 'number'; inp.step = 'any'; inp.value = v === undefined || v === null ? 0 : v; if (proto) inp.disabled = true;
          inp.onfocus = () => { this._pre = JSON.stringify(this.prog); };
          inp.oninput = () => { const x = parseFloat(inp.value); node[name] = isFinite(x) ? x : 0; this.changed(); };
          inp.onchange = () => { if (this._pre) { this.hist.push(this._pre); this._pre = null; } };
          sock.appendChild(inp);
        } else sock.classList.add('empty');
        if (!proto) { this.sockets.push(sock); this.meta.set(sock, { owner: node, arg: name, isB }); }
        host.appendChild(sock);
      } else { const t = document.createElement('span'); t.className = 'tx'; t.textContent = tok; host.appendChild(t); }
    }
  }

  /* ---------- glisser-déposer ---------- */
  down(e, fromPal) {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('input,select,.x')) return;
    const be = e.target.closest('.blk'); if (!be) return;
    const m = this.meta.get(be); if (!m) return;
    e.preventDefault();
    this.pend = { m, be, x: e.clientX, y: e.clientY, fromPal, started: false };
    const mv = ev => this.move(ev), up = ev => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); this.up(ev); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  startDrag(ev) {
    const p = this.pend, m = p.m, r = p.be.getBoundingClientRect();
    this.checkpoint(); const snap = this.hist[this.hist.length - 1];
    const d = this.drag = { snap, ox: ev.clientX - r.left, oy: ev.clientY - r.top, origin: null, tail: null, rep: null };
    if (m.pal) { const n = this.newNode(m.pal); if (this.spec[m.pal].kind === 's' || this.spec[m.pal].kind === 'c') d.tail = [n]; else d.rep = n; }
    else if (m.rep) { d.rep = m.rep; d.origin = { owner: m.owner, arg: m.arg, val: m.rep }; m.owner[m.arg] = this.defaultOf(m.owner, m.arg); this.render(); }
    else { const i = m.list.indexOf(m.node); d.tail = m.list.splice(i); d.origin = { list: m.list, idx: i, tail: d.tail }; this.render(); }
    const g = document.createElement('div'); g.className = 'ghost'; document.body.appendChild(g); d.ghost = g;
    if (d.tail) { const st = document.createElement('div'); st.className = 'stack'; for (const n of d.tail) st.appendChild(this.stmtEl(n, null, true)); g.appendChild(st); }
    else g.appendChild(this.repEl(d.rep, null, null, true));
    d.line = document.createElement('div'); d.line.className = 'dropline'; d.line.style.display = 'none'; document.body.appendChild(d.line);
    document.body.classList.add('dragging');
  }
  move(ev) {
    const p = this.pend; if (!p) return;
    if (!this.drag) { if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 5) return; this.startDrag(ev); }
    const d = this.drag; d.ghost.style.transform = 'translate(' + (ev.clientX - d.ox) + 'px,' + (ev.clientY - d.oy) + 'px)';
    d.pt = { x: ev.clientX, y: ev.clientY };
    d.target = d.tail ? this.findStack(ev.clientX - d.ox, ev.clientY - d.oy) : this.findSocket(ev.clientX, ev.clientY);
    const over = this.palEl.contains(document.elementFromPoint(ev.clientX, ev.clientY));
    d.del = over; this.palEl.classList.toggle('trash', over);
    for (const s of this.sockets) s.classList.remove('hot');
    d.line.style.display = 'none';
    if (!over && d.target) {
      if (d.tail) { const t = d.target; d.line.style.display = 'block'; d.line.style.left = t.x + 'px'; d.line.style.top = t.y - 2 + 'px'; d.line.style.width = Math.max(60, t.w) + 'px'; }
      else d.target.el.classList.add('hot');
    }
  }
  findStack(gx, gy) {
    let best = null;
    for (const st of this.stacks) {
      if (!st.isConnected) continue;
      const mt = this.meta.get(st); if (!mt) continue;
      const r = st.getBoundingClientRect(), ch = Array.from(st.children), n = ch.length;
      for (let i = 0; i <= n; i++) {
        const y = i < n ? ch[i].getBoundingClientRect().top : (n ? ch[n - 1].getBoundingClientRect().bottom : r.top + 8);
        const dist = Math.hypot((gx - r.left) * 0.8, (gy - y) * 1.1);
        if (!best || dist < best.dist) best = { dist, list: mt.list, idx: i, x: r.left, y, w: r.width };
      }
    }
    return best && best.dist < 70 ? best : null;
  }
  findSocket(x, y) {
    const isB = this.spec[this.drag.rep.t].kind === 'b';
    let best = null;
    for (const s of this.sockets) {
      const mt = this.meta.get(s); if (!mt || !s.isConnected) continue;
      if (mt.isB && !isB) continue;
      const r = s.getBoundingClientRect();
      if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 8 && y <= r.bottom + 8) {
        const a = r.width * r.height; if (!best || a < best.a) best = { a, el: s, owner: mt.owner, arg: mt.arg };
      }
    }
    return best;
  }
  up(ev) {
    const p = this.pend; this.pend = null; const d = this.drag; this.drag = null;
    if (!d) return;
    d.ghost.remove(); d.line.remove(); document.body.classList.remove('dragging'); this.palEl.classList.remove('trash');
    let done = false;
    if (!d.del && d.target) {
      if (d.tail) { d.target.list.splice(d.target.idx, 0, ...d.tail); done = true; }
      else { d.target.owner[d.target.arg] = d.rep; done = true; }
    }
    if (!done && !d.del && d.origin) {         // lâché dans le vide : retour à la place d'origine
      if (d.origin.list) d.origin.list.splice(d.origin.idx, 0, ...d.origin.tail); else d.origin.owner[d.origin.arg] = d.origin.val;
    }
    if (JSON.stringify(this.prog) === d.snap) this.hist.pop();
    this.render(); this.changed();
  }
}
