/* observation : reconstitue la vue d'un élève à partir de ses télémesures */
const worlds = new Map();
function viewFor(wk) {
  const k = worldKey(wk); let v = worlds.get(k);
  if (v) { worlds.delete(k); worlds.set(k, v); return v; }
  const w = worldFrom(wk); v = { w, view: new R.WorldView(w) }; v.view.still = true; worlds.set(k, v);
  if (worlds.size > 34) { const old = worlds.keys().next().value; worlds.get(old).view.dispose(); worlds.delete(old); }
  return v;
}
const watchSmooth = new Smooth(), watchCams = new Map();
function pushTele(students) { for (const s of students) if (s.tele && s.tele.d) { const t = s.tele, d = { ...unpack(t.d), led: t.led, flying: t.run }; const key = s.key + '|' + worldKey(t.wk); watchSmooth.push(key, d); } }
/* dessine la vue de l'élève dans un rectangle ; renvoie false s'il n'a pas de vue 3D */
function drawStudent(renderer, g, s, rect, H, dt, t, mode = 'fpv', mini = true) {
  const te = s.tele; if (!te || !te.wk || !te.d) return false;
  const { w, view } = viewFor(te.wk), d = watchSmooth.get(s.key + '|' + worldKey(te.wk), dt); if (!d) return false;
  const st = { gate: te.st?.gate || 0, popped: Object.fromEntries((te.st?.popped || []).map(i => [i, 1])), found: Object.fromEntries((te.st?.found || []).map(i => [i, 1])), photos: {}, parcels: te.st?.parcels || [] };
  view.setState(st, w.gates.length ? st.gate : null); if (te.wk.t !== 'show') view.setSkin(te.skin); R.setDrone(view.drone, d, t, te.wk.t === 'show' ? 2 : 1); view.anim(dt, t);
  const ck = s.key + mode + (mini ? 'm' : 'b'); let cam = watchCams.get(ck); if (!cam) watchCams.set(ck, cam = new R.Cam(mode));
  cam.mode = mode; cam.update(d, dt, { size: w.size }); view.drone.visible = mode !== 'fpv';
  R.renderRect(renderer, view, cam, rect.x, rect.y, rect.w, rect.h, H); view.drone.visible = true;
  g.save(); g.translate(rect.x, rect.y); g.beginPath(); g.rect(0, 0, rect.w, rect.h); g.clip();
  if (mode === 'fpv') { const o = { mini, title: s.nom, lines: [`${te.title || ''} · ${d.y.toFixed(1)} m`] }; const ng = w.gates[w.laps ? st.gate % w.gates.length : st.gate]; if (ng && te.scr !== 'show') o.target = targetInfo(w, d, ng); R.osd(g, rect.w, rect.h, d, o); }
  g.restore(); return true;
}
function activity(s) {
  if (!s.online) return ['hors ligne', 'off'];
  const t = s.tele || {};
  if (t.hidden) return ['⚠ fenêtre cachée', 'bad'];
  if (t.idle > 90 && !t.run) return ['💤 inactif ' + Math.floor(t.idle / 60) + ' min', 'warn'];
  const m = { missions: '📋 choisit une mission', work: t.run ? '▶ teste son programme' : '🧩 programme', show: t.run ? '▶ répète le spectacle' : '🎆 prépare le spectacle', fly: t.run ? '🕹️ en vol' : '🕹️ au sol', race: '🏁 en course' };
  return [m[t.scr] || 'connecté', t.run ? 'run' : 'ok'];
}
