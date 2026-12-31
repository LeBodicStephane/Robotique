/* L'atelier caché : Python (Pyodide, licence MPL 2.0) qui fait tourner le programme du jeu */
import { loadPyodide } from './python/pyodide.js';
let P = null, req = null; const T = new TextDecoder(), dit = (e, p) => postMessage({ t: 'etat', e, p });
const synchro = q => new Promise(k => P.FS.syncfs(q, k));
async function depart(d) {
  dit('Chargement de Python…', 10); P = await loadPyodide({ indexURL: new URL('./python/', import.meta.url).href, stdout: s => console.log(s), stderr: s => console.log(s) });
  dit('Ouverture de ta sauvegarde…', 55); const D = '/jeu_' + d.base.split('/').slice(-2)[0].replace(/\W/g, '_'); P.FS.mkdirTree(D); try { P.FS.mount(P.FS.filesystems.IDBFS, {}, D); await synchro(true); } catch (e) { console.warn(e); }
  const lis = async u => { const r = await fetch(u); if (!r.ok) throw new Error('fichier introuvable : ' + u); return r.text(); }, [A, S, R] = await Promise.all([lis(new URL('./adaptateur.txt', import.meta.url).href), lis(new URL('programme.txt', d.base).href), lis(new URL('reglages.txt', d.base).href)]);
  dit('Démarrage du jeu…', 70); P.runPython("import os; os.environ['HOME'] = '" + D + "'; os.chdir('" + D + "')"); P.globals.set('SOURCE_JEU', S); await P.runPythonAsync(A); await P.runPythonAsync(R + '\nNone'); req = P.globals.get('requete'); dit('Prêt', 100); postMessage({ t: 'pret' }); setInterval(() => synchro(false), 6000);
}
onmessage = async ev => { const d = ev.data; try {
  if (d.t === 'depart') return await depart(d);
  if (d.t === 'garde') return synchro(false);
  if (d.t === 'coupe') { P.globals.get('coupe')(d.cle); return; }
  if (d.t === 'req') { const [code, H, corps, cle] = req(d.m, d.u, JSON.stringify(d.h || {}), d.b ? new Uint8Array(d.b) : null, d.port || 0, x => postMessage({ t: 'flux', id: d.id, x })); postMessage({ t: 'rep', id: d.id, code, H, corps, cle }); }
  if (d.t === 'ws') P.globals.get('ws_' + d.a)(d.id, d.x === undefined ? '' : d.x, x => postMessage({ t: 'ws', id: d.id, x }));
} catch (e) { console.error(e); if (d.t === 'depart') postMessage({ t: 'panne', m: String(e.message || e).split('\n').slice(-3).join(' ') }); else if (d.id) postMessage({ t: 'rep', id: d.id, code: 500, H: [], corps: null }); } };
