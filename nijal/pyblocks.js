/* NIJAL : programmer en Python.
   Le texte Python est converti en « arbre de blocs » (le même format que Blockly) : le simulateur exécute donc exactement
   la même chose qu'avec les blocs, et on peut passer des blocs au Python (et inversement) sans rien perdre.
   Sous-ensemble de Python : appels de commandes, variables, + - * / // % **, comparaisons, and / or / not,
   if / elif / else, while, for … in range(…), def nom(): sans paramètre. */
(function () {
  'use strict';
  const { S } = window.NJ, B = S.B;
  const tr = s => (typeof window.T === 'function' ? window.T(s) : s);

  /* ---------------- vocabulaire (anglais : le même code pour toutes les langues) ---------------- */
  const TARGETS = { gate: 'PORTE', balloon: 'BALLON', person: 'PERSONNE', monument: 'MONUMENT', base: 'BASE' };
  const SEES = { person: 'PERSONNE', balloon: 'BALLON', gate: 'PORTE', monument: 'MONUMENT' };
  const COLORS = { red: 'ROUGE', orange: 'ORANGE', yellow: 'JAUNE', green: 'VERT', cyan: 'CYAN', blue: 'BLEU', violet: 'VIOLET', pink: 'ROSE', white: 'BLANC', off: 'ETEINT' };
  const SHAPES = { line: 'LIGNE', circle: 'CERCLE', square: 'CARRE', triangle: 'TRIANGLE', heart: 'COEUR', star: 'ETOILE', wall: 'MUR', spiral: 'SPIRALE', v: 'V', crown: 'COURONNE', triskell: 'TRISKELL', lighthouse: 'PHARE', fish: 'POISSON', butterfly: 'PAPILLON', flower: 'FLEUR', sphere: 'SPHERE', helix: 'HELICE' };
  const ROCKETS = { round: 'ROND', heart: 'COEUR', willow: 'SAULE', ring: 'ANNEAU', palm: 'PALMIER', triskell: 'TRISKELL' }, BEAMS = { fan: 'EVENTAIL', sweep: 'BALAYAGE', cross: 'CROISES', off: 'ETEINTS' }, TRAILS = { short: 'COURTE', long: 'LONGUE', off: 'SANS' };
  const SIDES = { front: 'AV', left: 'GA', right: 'DR' };
  const CONSTS = { RED: 'ROUGE', GREEN: 'VERT', BLUE: 'BLEU', NONE: 'AUCUNE' };
  const rev = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
  const R_TARGETS = rev(TARGETS), R_SEES = rev(SEES), R_COLORS = rev(COLORS), R_SHAPES = rev(SHAPES), R_SIDES = rev(SIDES), R_CONSTS = rev(CONSTS), R_ROCKETS = rev(ROCKETS), R_BEAMS = rev(BEAMS), R_TRAILS = rev(TRAILS);
  const mv = (dir, d) => B('n_move', { DIR: dir }, { D: d });
  const sensor = c => () => B('n_sensor', { S: c });
  /* instructions : nom → { nombre d'arguments → [indices des arguments « mot », fabrique] } */
  const STMT = {
    takeoff: { 0: [[], () => B('n_takeoff')] },
    land: { 0: [[], () => B('n_land')] },
    forward: { 1: [[], d => mv('AV', d)] }, backward: { 1: [[], d => mv('RE', d)] },
    left: { 1: [[], d => mv('GA', d)], 2: [[], (d, s) => B('n_left', {}, { D: d, S: s })] },
    right: { 1: [[], d => mv('DR', d)], 2: [[], (d, s) => B('n_right', {}, { D: d, S: s })] },
    up: { 1: [[], d => mv('HA', d)], 2: [[], (d, s) => B('n_up', {}, { D: d, S: s })] },
    down: { 1: [[], d => mv('BA', d)], 2: [[], (d, s) => B('n_down', {}, { D: d, S: s })] },
    turn_right: { 1: [[], a => B('n_turn', { DIR: 'D' }, { A: a })] }, turn_left: { 1: [[], a => B('n_turn', { DIR: 'G' }, { A: a })] },
    speed: { 1: [[], p => B('n_speed', {}, { P: p })] }, cruise: { 1: [[], v => B('n_cruise', {}, { V: v })] }, stop: { 0: [[], () => B('n_stop')] },
    face: { 1: [[0], t => B('n_face', { T: TARGETS[t] })] },
    wait: { 1: [[], s => B('n_wait', {}, { S: s })] }, photo: { 0: [[], () => B('n_photo')] }, drop: { 0: [[], () => B('n_drop')] }, flip: { 0: [[], () => B('n_flip')] },
    led: { 1: [[0], c => B('n_led', { C: COLORS[c] })] }, hue: { 1: [[], h => B('n_hue', {}, { H: h })] },
    goto: { 4: [[], (x, h, p, s) => B('n_goto', {}, { X: x, H: h, P: p, S: s })] },
    wait_until: { 1: [[], s => B('n_waituntil', {}, { S: s })] },
    shape: { 2: [[0], (f, s) => B('n_fig', { F: SHAPES[f] }, { S: s })] },
    word: { 2: [[0], (w, s) => B('n_word', { W: w }, { S: s })] },
    spin: { 2: [[], (n, s) => B('n_spin', {}, { N: n, S: s })] }, wave: { 1: [[], s => B('n_wave', {}, { S: s })] },
    fireworks: { 0: [[], () => B('n_fire')] }, rainbow: { 0: [[], () => B('n_rainbow')] },
    rocket: { 1: [[0], k => B('n_rocket', { K: ROCKETS[k] })] }, beams: { 1: [[0], k => B('n_beams', { M: BEAMS[k] })] }, trail: { 1: [[0], k => B('n_trail', { M: TRAILS[k] })] },
  };
  const WORDS = { word: { BRAVO: 1 }, face: TARGETS, led: COLORS, shape: SHAPES, rocket: ROCKETS, beams: BEAMS, trail: TRAILS, distance: SIDES, sees: SEES, target_distance: TARGETS, target_angle: TARGETS, target_height: TARGETS };
  const EXPR = {
    distance: { 1: [[0], s => B('n_dist', { DIR: SIDES[s] })] },
    altitude: { 0: [[], sensor('ALT')] }, heading: { 0: [[], sensor('CAP')] }, timer: { 0: [[], sensor('TPS')] }, battery: { 0: [[], sensor('BAT')] },
    gates_left: { 0: [[], sensor('GATES')] }, balloons_left: { 0: [[], sensor('BALLOONS')] }, x_position: { 0: [[], sensor('X')] }, depth: { 0: [[], sensor('P')] },
    sees: { 1: [[0], t => B('n_sees', { T: SEES[t] })] },
    target_distance: { 1: [[0], t => B('n_target', { I: 'DIST', T: TARGETS[t] })] },
    target_angle: { 1: [[0], t => B('n_target', { I: 'ANGLE', T: TARGETS[t] })] },
    target_height: { 1: [[0], t => B('n_target', { I: 'HAUT', T: TARGETS[t] })] },
    panel_color: { 0: [[], () => B('n_color')] },
    drone_number: { 0: [[], () => B('n_me', { W: 'NUM' })] }, drone_count: { 0: [[], () => B('n_me', { W: 'TOT' })] },
    sin: { 1: [[], x => B('math_trig', { OP: 'SIN' }, { NUM: x })] }, cos: { 1: [[], x => B('math_trig', { OP: 'COS' }, { NUM: x })] }, tan: { 1: [[], x => B('math_trig', { OP: 'TAN' }, { NUM: x })] },
    abs: { 1: [[], x => B('math_single', { OP: 'ABS' }, { NUM: x })] }, sqrt: { 1: [[], x => B('math_single', { OP: 'ROOT' }, { NUM: x })] },
    round: { 1: [[], x => B('math_round', { OP: 'ROUND' }, { NUM: x })] }, floor: { 1: [[], x => B('math_round', { OP: 'ROUNDDOWN' }, { NUM: x })] }, ceil: { 1: [[], x => B('math_round', { OP: 'ROUNDUP' }, { NUM: x })] },
    randint: { 2: [[], (a, b) => B('math_random_int', {}, { FROM: a, TO: b })] },
  };
  const RESERVED = new Set([...Object.keys(STMT), ...Object.keys(EXPR), ...Object.keys(CONSTS), 'True', 'False', 'range', 'and', 'or', 'not', 'if', 'elif', 'else', 'while', 'for', 'in', 'def', 'pass', 'import', 'from']);
  const UNSUPPORTED = new Set(['break', 'continue', 'return', 'class', 'lambda', 'try', 'except', 'with', 'global', 'del', 'print', 'input', 'yield', 'async', 'await', 'None', 'is']);

  class PyErr extends Error { constructor(msg, line, detail) { super(msg); this.line = line; this.detail = detail || ''; } }
  const fail = (line, msg, detail) => { throw new PyErr(msg, line, detail); };

  /* ---------------- analyse lexicale ---------------- */
  function lex(src) {
    const toks = [], ind = [0], lines = src.replace(/\r/g, '').split('\n');
    let depth = 0;
    for (let li = 0; li < lines.length; li++) {
      const ln = li + 1; let L = lines[li], i = 0;
      if (depth === 0) {
        let w = 0; while (i < L.length && (L[i] === ' ' || L[i] === '\t')) { w += L[i] === '\t' ? 4 - (w % 4) : 1; i++; }
        if (i >= L.length || L[i] === '#') continue;
        if (w > ind[ind.length - 1]) { ind.push(w); toks.push({ t: 'INDENT', ln }); }
        else if (w < ind[ind.length - 1]) { while (w < ind[ind.length - 1]) { ind.pop(); toks.push({ t: 'DEDENT', ln }); } if (w !== ind[ind.length - 1]) fail(ln, 'Mauvaise indentation : décale les lignes de 4 espaces après « : ».'); }
      }
      while (i < L.length) {
        const c = L[i];
        if (c === ' ' || c === '\t') { i++; continue; }
        if (c === '#') break;
        if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(L[i + 1] || ''))) { let j = i; while (j < L.length && /[0-9._]/.test(L[j])) j++; toks.push({ t: 'NUM', v: parseFloat(L.slice(i, j).replace(/_/g, '')), ln }); i = j; continue; }
        const m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(L.slice(i));
        if (m) { toks.push({ t: 'NAME', v: m[0], ln }); i += m[0].length; continue; }
        if (c === '"' || c === "'") { const j = L.indexOf(c, i + 1); if (j < 0) fail(ln, 'Texte non terminé (il manque un guillemet).'); toks.push({ t: 'STR', v: L.slice(i + 1, j), ln }); i = j + 1; continue; }
        const two = L.substr(i, 3) === '**=' ? '**=' : L.substr(i, 2);
        if (['==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '//', '**'].includes(two)) { toks.push({ t: 'OP', v: two, ln }); i += two.length; continue; }
        if ('+-*/%<>=(),:'.includes(c)) { if (c === '(') depth++; if (c === ')') depth = Math.max(0, depth - 1); toks.push({ t: 'OP', v: c, ln }); i++; continue; }
        fail(ln, 'Caractère inattendu :', c);
      }
      if (depth === 0) toks.push({ t: 'NL', ln });
    }
    if (depth > 0) fail(lines.length, 'Il manque une parenthèse.');
    const last = lines.length;
    while (ind.length > 1) { ind.pop(); toks.push({ t: 'DEDENT', ln: last }); }
    toks.push({ t: 'EOF', ln: last });
    return toks;
  }

  /* ---------------- analyse syntaxique + traduction en blocs ---------------- */
  function compile(src, opts = {}) {
    const toks = lex(String(src || '')); let p = 0;
    const peek = () => toks[p], next = () => toks[p++], isOp = v => toks[p].t === 'OP' && toks[p].v === v, isKw = v => toks[p].t === 'NAME' && toks[p].v === v;
    const expectOp = v => { if (!isOp(v)) { if (v === ':') fail(peek().ln, 'Il manque « : » à la fin de la ligne.'); if (v === ')') fail(peek().ln, 'Il manque une parenthèse.'); fail(peek().ln, 'Je ne comprends pas cette ligne.'); } return next(); };
    const vars = new Set(), procs = new Map(), defs = {}; let uid = 0;
    /* première passe : repérer les noms des sous-programmes (appel possible avant la définition) */
    for (let i = 0; i < toks.length - 1; i++) if (toks[i].t === 'NAME' && toks[i].v === 'def' && toks[i + 1].t === 'NAME') procs.set(toks[i + 1].v, true);

    /* expressions : renvoient un nombre JS (littéral) ou un bloc */
    function atom() {
      const t = next();
      if (t.t === 'NUM') return t.v;
      if (t.t === 'OP' && t.v === '(') { const e = orExpr(); expectOp(')'); return e; }
      if (t.t === 'OP' && t.v === '-') { const e = power(); return typeof e === 'number' ? -e : B('math_single', { OP: 'NEG' }, { NUM: e }); }
      if (t.t === 'OP' && t.v === '+') return power();
      if (t.t === 'NAME') {
        if (t.v === 'True' || t.v === 'False') return B('logic_boolean', { BOOL: t.v === 'True' ? 'TRUE' : 'FALSE' });
        if (CONSTS[t.v]) return B('n_colorv', { C: CONSTS[t.v] });
        if (isOp('(')) {
          next(); const args = []; if (!isOp(')')) { for (;;) { args.push(arg()); if (isOp(',')) { next(); continue; } break; } } expectOp(')');
          return call(t, args, EXPR, 'expr');
        }
        if (UNSUPPORTED.has(t.v)) fail(t.ln, 'Cette instruction n’est pas disponible :', t.v);
        if (!vars.has(t.v)) fail(t.ln, 'Variable inconnue (donne-lui d’abord une valeur) :', t.v);
        return B('variables_get', { VAR: { id: t.v } });
      }
      if (t.t === 'STR') fail(t.ln, 'Le mot attendu est entre guillemets, par exemple', '"gate"');
      fail(t.ln, 'Je ne comprends pas cette ligne.');
    }
    function arg() { if (peek().t === 'STR') { const s = next(); return { str: s.v, ln: s.ln }; } return orExpr(); }
    function call(t, args, table, kind) {
      const e = table[t.v];
      if (!e) { if (UNSUPPORTED.has(t.v)) fail(t.ln, 'Cette instruction n’est pas disponible :', t.v); fail(t.ln, 'Fonction inconnue :', t.v + '()'); }
      const spec = e[args.length];
      if (!spec) fail(t.ln, 'Mauvais nombre de valeurs pour', t.v + '()');
      const vals = args.map((a, i) => {
        const isWord = spec[0].includes(i);
        if (isWord) {
          if (!(a && typeof a === 'object' && a.str !== undefined)) fail(t.ln, 'Le mot attendu est entre guillemets, par exemple', '"' + Object.keys(WORDS[t.v])[0] + '"');
          if (t.v !== 'word' && !WORDS[t.v][a.str]) fail(t.ln, 'Valeur inconnue :', '"' + a.str + '" → ' + Object.keys(WORDS[t.v]).join(', '));
          return a.str;
        }
        if (a && typeof a === 'object' && a.str !== undefined) fail(t.ln, 'Un nombre est attendu ici.', '"' + a.str + '"');
        return a;
      });
      return spec[1](...vals);
    }
    function power() { let a = atomOrCall(); if (isOp('**')) { next(); const b = unary(); return B('math_arithmetic', { OP: 'POWER' }, { A: a, B: b }); } return a; }
    function atomOrCall() { return atom(); }
    function unary() { if (isOp('-') || isOp('+')) return atom(); return power(); }
    function term() {
      let a = unary();
      while (isOp('*') || isOp('/') || isOp('%') || isOp('//')) {
        const o = next().v, b = unary();
        if (o === '*') a = B('math_arithmetic', { OP: 'MULTIPLY' }, { A: a, B: b });
        else if (o === '/') a = B('math_arithmetic', { OP: 'DIVIDE' }, { A: a, B: b });
        else if (o === '%') a = B('math_modulo', {}, { DIVIDEND: a, DIVISOR: b });
        else a = B('math_round', { OP: 'ROUNDDOWN' }, { NUM: B('math_arithmetic', { OP: 'DIVIDE' }, { A: a, B: b }) });
      }
      return a;
    }
    function sum() { let a = term(); while (isOp('+') || isOp('-')) { const o = next().v, b = term(); a = B('math_arithmetic', { OP: o === '+' ? 'ADD' : 'MINUS' }, { A: a, B: b }); } return a; }
    const CMP = { '==': 'EQ', '!=': 'NEQ', '<': 'LT', '<=': 'LTE', '>': 'GT', '>=': 'GTE' };
    function comparison() {
      let a = sum();
      if (peek().t === 'OP' && CMP[peek().v]) { const o = next().v, b = sum(); a = B('logic_compare', { OP: CMP[o] }, { A: a, B: b }); if (peek().t === 'OP' && CMP[peek().v]) fail(peek().ln, 'Je ne comprends pas cette ligne.'); }
      return a;
    }
    function notExpr() { if (isKw('not')) { next(); return B('logic_negate', {}, { BOOL: notExpr() }); } return comparison(); }
    function andExpr() { let a = notExpr(); while (isKw('and')) { next(); a = B('logic_operation', { OP: 'AND' }, { A: a, B: notExpr() }); } return a; }
    function orExpr() { let a = andExpr(); while (isKw('or')) { next(); a = B('logic_operation', { OP: 'OR' }, { A: a, B: andExpr() }); } return a; }
    const asCond = (e, ln) => { if (typeof e === 'number') fail(ln, 'Une condition est attendue ici.'); return e; };

    /* instructions */
    const mark = (blk, ln) => { blk.id = 'L' + ln + (uid++ ? 'x' + uid : ''); return blk; };
    function block() {
      if (peek().t !== 'NL') fail(peek().ln, 'Je ne comprends pas cette ligne.');
      next();
      if (peek().t !== 'INDENT') fail(peek().ln, 'Mauvaise indentation : décale les lignes de 4 espaces après « : ».');
      next(); const out = [];
      while (peek().t !== 'DEDENT' && peek().t !== 'EOF') out.push(...statement());
      if (peek().t === 'DEDENT') next();
      return out;
    }
    function endLine() { if (peek().t === 'NL') next(); else if (peek().t !== 'EOF') fail(peek().ln, 'Je ne comprends pas cette ligne.'); }
    function statement() {
      const t = peek(), ln = t.ln;
      if (t.t === 'NL') { next(); return []; }
      if (t.t === 'INDENT') fail(ln, 'Mauvaise indentation : décale les lignes de 4 espaces après « : ».');
      if (t.t !== 'NAME') fail(ln, 'Je ne comprends pas cette ligne.');
      const kw = t.v;
      if (kw === 'pass') { next(); endLine(); return []; }
      if (kw === 'import' || kw === 'from') { while (peek().t !== 'NL' && peek().t !== 'EOF') next(); endLine(); return []; }
      if (kw === 'if') {
        next(); const inputs = {}; let n = 0, hasElse = false;
        inputs.IF0 = asCond(orExpr(), ln); expectOp(':'); inputs.DO0 = block();
        for (;;) {
          if (isKw('elif')) { const l2 = next().ln; n++; inputs['IF' + n] = asCond(orExpr(), l2); expectOp(':'); inputs['DO' + n] = block(); continue; }
          if (isKw('else')) { next(); expectOp(':'); inputs.ELSE = block(); hasElse = true; }
          break;
        }
        const extra = (n || hasElse) ? Object.assign({}, n ? { elseIfCount: n } : {}, hasElse ? { hasElse: true } : {}) : undefined;
        return [mark(B('controls_if', {}, inputs, extra), ln)];
      }
      if (kw === 'while') {
        next(); let c = orExpr(); expectOp(':'); const body = block();
        let mode = 'WHILE';
        if (c && c.type === 'logic_negate') { mode = 'UNTIL'; c = c.inputs.BOOL.block || c.inputs.BOOL.shadow; }
        return [mark(B('controls_whileUntil', { MODE: mode }, { BOOL: asCond(c, ln), DO: body }), ln)];
      }
      if (kw === 'for') {
        next(); const v = next(); if (v.t !== 'NAME') fail(ln, 'Je ne comprends pas cette ligne.');
        if (!isKw('in')) fail(ln, 'Je ne comprends pas cette ligne.'); next();
        if (!isKw('range')) fail(ln, 'for … in range(…) : utilise range avec 1 ou 2 nombres.'); next(); expectOp('(');
        const a = [orExpr()]; if (isOp(',')) { next(); a.push(orExpr()); } expectOp(')'); expectOp(':');
        const use = v.v !== '_'; if (use) { if (RESERVED.has(v.v)) fail(ln, 'Ce nom est réservé à une commande :', v.v); vars.add(v.v); }
        const body = block(); let times = a[0], start = 0;
        if (a.length === 2) { start = a[0]; times = (typeof a[0] === 'number' && typeof a[1] === 'number') ? Math.max(0, a[1] - a[0]) : B('math_arithmetic', { OP: 'MINUS' }, { A: a[1], B: a[0] }); }
        const used = use && JSON.stringify(body).includes('"id":"' + v.v + '"');
        if (!used) return [mark(B('controls_repeat_ext', {}, { TIMES: times, DO: body }), ln)];
        const body2 = [...body, B('math_change', { VAR: { id: v.v } }, { DELTA: 1 })];
        return [B('variables_set', { VAR: { id: v.v } }, { VALUE: start }), mark(B('controls_repeat_ext', {}, { TIMES: times, DO: body2 }), ln)];
      }
      if (kw === 'def') {
        next(); const nm = next(); if (nm.t !== 'NAME') fail(ln, 'Je ne comprends pas cette ligne.');
        if (RESERVED.has(nm.v)) fail(ln, 'Ce nom est réservé à une commande :', nm.v);
        expectOp('('); if (!isOp(')')) fail(ln, 'Un sous-programme n’a pas de paramètres ici.'); next(); expectOp(':');
        const body = block(); defs[nm.v] = body; return [];
      }
      if (kw === 'else' || kw === 'elif') fail(ln, 'Je ne comprends pas cette ligne.');
      if (UNSUPPORTED.has(kw)) fail(ln, 'Cette instruction n’est pas disponible :', kw);
      const nameTok = next();
      /* affectation */
      if (peek().t === 'OP' && ['=', '+=', '-=', '*=', '/='].includes(peek().v)) {
        const op = next().v;
        if (RESERVED.has(kw) || procs.has(kw)) fail(ln, 'Ce nom est réservé à une commande :', kw);
        const val = orExpr(); endLine();
        if (op !== '=' && !vars.has(kw)) fail(ln, 'Variable inconnue (donne-lui d’abord une valeur) :', kw);
        vars.add(kw);
        if (op === '=') return [mark(B('variables_set', { VAR: { id: kw } }, { VALUE: val }), ln)];
        if (op === '+=') return [mark(B('math_change', { VAR: { id: kw } }, { DELTA: val }), ln)];
        if (op === '-=') return [mark(B('math_change', { VAR: { id: kw } }, { DELTA: typeof val === 'number' ? -val : B('math_single', { OP: 'NEG' }, { NUM: val }) }), ln)];
        const g = B('variables_get', { VAR: { id: kw } });
        return [mark(B('variables_set', { VAR: { id: kw } }, { VALUE: B('math_arithmetic', { OP: op === '*=' ? 'MULTIPLY' : 'DIVIDE' }, { A: g, B: val }) }), ln)];
      }
      /* appel */
      if (isOp('(')) {
        next(); const args = []; if (!isOp(')')) { for (;;) { args.push(arg()); if (isOp(',')) { next(); continue; } break; } } expectOp(')'); endLine();
        if (procs.has(kw) && !STMT[kw]) { if (args.length) fail(ln, 'Un sous-programme n’a pas de paramètres ici.'); return [mark(B('procedures_callnoreturn', {}, {}, { name: kw }), ln)]; }
        return [mark(call(nameTok, args, STMT, 'stmt'), ln)];
      }
      if (EXPR[kw]) fail(ln, 'Je ne comprends pas cette ligne.');
      fail(ln, 'Fonction inconnue :', kw);
    }
    const main = [];
    while (peek().t !== 'EOF') main.push(...statement());
    return S.PROG(main, defs);
  }

  /* message d'erreur lisible, traduit */
  const message = e => (e instanceof PyErr ? tr('Ligne') + ' ' + e.line + ' : ' + tr(e.message) + (e.detail ? ' ' + e.detail : '') : String(e && e.message || e));
  function tryCompile(src) { try { return { prog: compile(src) }; } catch (e) { if (e instanceof PyErr) return { error: message(e), line: e.line }; return { error: String(e && e.message || e), line: 0 }; } }

  /* ---------------- blocs → Python ---------------- */
  const ident = s => { s = String(s == null ? '' : s).trim().replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, ''); if (!s) s = 'x'; if (/^\p{N}/u.test(s)) s = 'v_' + s; if (RESERVED.has(s) || UNSUPPORTED.has(s)) s = s + '_'; return s; };
  const fnum = n => { n = +n; if (!Number.isFinite(n)) return '0'; return String(Math.round(n * 1e6) / 1e6); };
  const inp = (b, k) => { const i = b && b.inputs && b.inputs[k]; return i ? (i.block || i.shadow || null) : null; };
  const PREC = { or: 1, and: 2, not: 3, cmp: 4, add: 5, mul: 6, neg: 7, pow: 8, atom: 9 };
  function toPython(prog) {
    const blocks = (prog && prog.blocks && prog.blocks.blocks) || [], out = [];
    const q = (b, k, min = 0) => ex(inp(b, k), min);
    function ex(b, min = 0) {
      const [s, pr] = ex2(b); return pr < min ? '(' + s + ')' : s;
    }
    function ex2(b) {
      if (!b || b.disabled) return ['0', PREC.atom];
      const f = b.fields || {};
      switch (b.type) {
        case 'math_number': { const n = +f.NUM; return n < 0 ? [fnum(n), PREC.neg] : [fnum(n), PREC.atom]; }
        case 'logic_boolean': return [f.BOOL === 'TRUE' ? 'True' : 'False', PREC.atom];
        case 'variables_get': return [ident(f.VAR && f.VAR.id), PREC.atom];
        case 'math_arithmetic': {
          const op = f.OP;
          if (op === 'POWER') return [q(b, 'A', PREC.pow + 1) + ' ** ' + q(b, 'B', PREC.neg), PREC.pow];
          const mul = op === 'MULTIPLY' || op === 'DIVIDE', sym = { ADD: '+', MINUS: '-', MULTIPLY: '*', DIVIDE: '/' }[op] || '+';
          return [q(b, 'A', mul ? PREC.mul : PREC.add) + ' ' + sym + ' ' + q(b, 'B', (mul ? PREC.mul : PREC.add) + 1), mul ? PREC.mul : PREC.add];
        }
        case 'math_modulo': return [q(b, 'DIVIDEND', PREC.mul) + ' % ' + q(b, 'DIVISOR', PREC.mul + 1), PREC.mul];
        case 'math_trig': return [({ SIN: 'sin', COS: 'cos', TAN: 'tan' }[f.OP] || 'sin') + '(' + q(b, 'NUM') + ')', PREC.atom];
        case 'math_single': return f.OP === 'NEG' ? ['-' + q(b, 'NUM', PREC.pow), PREC.neg] : [(f.OP === 'ROOT' ? 'sqrt' : 'abs') + '(' + q(b, 'NUM') + ')', PREC.atom];
        case 'math_round': return [({ ROUNDUP: 'ceil', ROUNDDOWN: 'floor' }[f.OP] || 'round') + '(' + q(b, 'NUM') + ')', PREC.atom];
        case 'math_random_int': return ['randint(' + q(b, 'FROM') + ', ' + q(b, 'TO') + ')', PREC.atom];
        case 'logic_compare': return [q(b, 'A', PREC.add) + ' ' + ({ EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' }[f.OP] || '==') + ' ' + q(b, 'B', PREC.add), PREC.cmp];
        case 'logic_operation': return f.OP === 'OR' ? [q(b, 'A', PREC.or) + ' or ' + q(b, 'B', PREC.or + 1), PREC.or] : [q(b, 'A', PREC.and) + ' and ' + q(b, 'B', PREC.and + 1), PREC.and];
        case 'logic_negate': return ['not ' + q(b, 'BOOL', PREC.not), PREC.not];
        case 'n_dist': return ['distance("' + (R_SIDES[f.DIR] || 'front') + '")', PREC.atom];
        case 'n_sensor': return [({ ALT: 'altitude()', CAP: 'heading()', TPS: 'timer()', BAT: 'battery()', GATES: 'gates_left()', BALLOONS: 'balloons_left()', X: 'x_position()', P: 'depth()' }[f.S] || 'altitude()'), PREC.atom];
        case 'n_sees': return ['sees("' + (R_SEES[f.T] || 'person') + '")', PREC.atom];
        case 'n_target': return [({ DIST: 'target_distance', ANGLE: 'target_angle', HAUT: 'target_height' }[f.I] || 'target_distance') + '("' + (R_TARGETS[f.T] || 'gate') + '")', PREC.atom];
        case 'n_color': return ['panel_color()', PREC.atom];
        case 'n_colorv': return [R_CONSTS[f.C] || 'NONE', PREC.atom];
        case 'n_me': return [f.W === 'TOT' ? 'drone_count()' : 'drone_number()', PREC.atom];
      }
      return ['0', PREC.atom];
    }
    const pad = n => '    '.repeat(n);
    function seq(b, d, acc) {
      let any = false;
      for (; b; b = b.next && b.next.block) { if (b.disabled || b.enabled === false) continue; stmt(b, d, acc); any = true; }
      if (!any) acc.push(pad(d) + 'pass');
    }
    const body = (b, k, d, acc) => { const i = b.inputs && b.inputs[k]; seq(i && i.block, d, acc); };
    function stmt(b, d, acc) {
      const f = b.fields || {}, P = pad(d), a = s => acc.push(P + s);
      switch (b.type) {
        case 'n_takeoff': return a('takeoff()'); case 'n_land': return a('land()');
        case 'n_move': return a(({ AV: 'forward', RE: 'backward', GA: 'left', DR: 'right', HA: 'up', BA: 'down' }[f.DIR] || 'forward') + '(' + q(b, 'D') + ')');
        case 'n_turn': return a((f.DIR === 'G' ? 'turn_left(' : 'turn_right(') + q(b, 'A') + ')');
        case 'n_speed': return a('speed(' + q(b, 'P') + ')'); case 'n_cruise': return a('cruise(' + q(b, 'V') + ')'); case 'n_stop': return a('stop()');
        case 'n_face': return a('face("' + (R_TARGETS[f.T] || 'gate') + '")');
        case 'n_wait': return a('wait(' + q(b, 'S') + ')'); case 'n_photo': return a('photo()'); case 'n_drop': return a('drop()'); case 'n_flip': return a('flip()');
        case 'n_led': return a('led("' + (R_COLORS[f.C] || 'cyan') + '")'); case 'n_hue': return a('hue(' + q(b, 'H') + ')');
        case 'n_goto': return a('goto(' + ['X', 'H', 'P', 'S'].map(k => q(b, k)).join(', ') + ')');
        case 'n_waituntil': return a('wait_until(' + q(b, 'S') + ')');
        case 'n_word': return a('word("' + String(f.W || '').replace(/["\\]/g, '') + '", ' + q(b, 'S') + ')');
        case 'n_fig': return a('shape("' + (R_SHAPES[f.F] || 'line') + '", ' + q(b, 'S') + ')');
        case 'n_spin': return a('spin(' + q(b, 'N') + ', ' + q(b, 'S') + ')'); case 'n_wave': return a('wave(' + q(b, 'S') + ')');
        case 'n_up': case 'n_down': case 'n_left': case 'n_right': return a(b.type.slice(2) + '(' + q(b, 'D') + ', ' + q(b, 'S') + ')');
        case 'n_fire': return a('fireworks()'); case 'n_rainbow': return a('rainbow()');
        case 'n_rocket': return a('rocket("' + (R_ROCKETS[f.K] || 'round') + '")'); case 'n_beams': return a('beams("' + (R_BEAMS[f.M] || 'fan') + '")'); case 'n_trail': return a('trail("' + (R_TRAILS[f.M] || 'short') + '")');
        case 'variables_set': return a(ident(f.VAR && f.VAR.id) + ' = ' + q(b, 'VALUE'));
        case 'math_change': return a(ident(f.VAR && f.VAR.id) + ' += ' + q(b, 'DELTA'));
        case 'procedures_callnoreturn': return a(ident((b.extraState && b.extraState.name) || f.NAME) + '()');
        case 'controls_repeat_ext': a('for _ in range(' + q(b, 'TIMES') + '):'); return body(b, 'DO', d + 1, acc);
        case 'controls_whileUntil': a('while ' + (f.MODE === 'UNTIL' ? 'not ' + q(b, 'BOOL', PREC.not) : q(b, 'BOOL')) + ':'); return body(b, 'DO', d + 1, acc);
        case 'controls_if': {
          const st = b.extraState || {}, n = st.elseIfCount || 0;
          a('if ' + q(b, 'IF0') + ':'); body(b, 'DO0', d + 1, acc);
          for (let i = 1; i <= n; i++) { a('elif ' + q(b, 'IF' + i) + ':'); body(b, 'DO' + i, d + 1, acc); }
          if (st.hasElse || (b.inputs && b.inputs.ELSE)) { a('else:'); body(b, 'ELSE', d + 1, acc); }
          return;
        }
      }
    }
    for (const b of blocks) if (b.type === 'procedures_defnoreturn') { out.push('def ' + ident(b.fields && b.fields.NAME) + '():'); body(b, 'STACK', 1, out); out.push(''); }
    const start = blocks.find(b => b.type === 'n_start');
    if (start && start.next) seq(start.next.block, 0, out);
    while (out.length && out[out.length - 1] === '') out.pop();
    return out.join('\n') + '\n';
  }

  /* nombre de blocs d'un programme (comme le compteur des blocs : sans le chapeau ni les nombres « fantômes ») */
  function count(prog) {
    let n = 0;
    const walk = b => {
      if (!b || typeof b !== 'object') return;
      if (b.type && b.type !== 'n_start' && b.type !== 'procedures_defnoreturn') n++;
      if (b.inputs) for (const v of Object.values(b.inputs)) if (v.block) walk(v.block);
      if (b.next && b.next.block) walk(b.next.block);
    };
    for (const b of (prog && prog.blocks && prog.blocks.blocks) || []) { if (b.inputs) for (const v of Object.values(b.inputs)) if (v.block) walk(v.block); if (b.next && b.next.block) walk(b.next.block); }
    return n;
  }

  /* mémo affiché dans l'éditeur : [catégorie, [[code, explication]]] */
  const MEMO = [
    ['Vol', [['takeoff()', 'Décoller'], ['land()', 'Atterrir'], ['forward(5)', 'Avancer de 5 m (aussi backward, left, right, up, down)'], ['turn_right(90)', 'Tourner à droite de 90° (aussi turn_left)'], ['speed(150)', 'Vitesse en % (100 % = 3 m/s)'], ['cruise(2)', 'Avancer en continu à 2 m/s (stop() pour s’arrêter)'], ['face("gate")', 'S’orienter vers : "gate", "balloon", "person", "monument", "base"'], ['goto(0, 2, 10, 4)', 'Aller à x, hauteur, profondeur en 4 s']]],
    ['Actions et lumières', [['wait(1)', 'Attendre 1 s'], ['photo()', 'Prendre une photo'], ['drop()', 'Larguer un colis'], ['flip()', 'Faire un looping'], ['led("red")', 'Couleur : red, orange, yellow, green, cyan, blue, violet, pink, white, off'], ['hue(120)', 'Teinte de 0 à 360']]],
    ['Capteurs', [['distance("front")', 'Distance (m) : "front", "left", "right"'], ['altitude()', 'Altitude (m) ; aussi heading(), timer(), battery()'], ['gates_left()', 'Portes restantes ; aussi balloons_left()'], ['sees("person")', 'La caméra voit… "person", "balloon", "gate", "monument"'], ['target_angle("gate")', 'Angle de la cible ; aussi target_distance, target_height'], ['panel_color() == RED', 'Couleur du panneau : RED, GREEN, BLUE, NONE']]],
    ['Répéter et décider', [['for i in range(4):', 'Répéter 4 fois (i vaut 0, 1, 2, 3)'], ['while altitude() < 3:', 'Répéter tant que…'], ['if sees("person"):', 'Si… (puis elif et else)'], ['def carre():', 'Créer ta propre commande, puis l’appeler : carre()'], ['x = 2 * x + 1', 'Variables et calculs : + - * / // % **']]],
    ['Spectacle', [['drone_number()', 'Mon numéro de drone ; aussi drone_count()'], ['wait_until(10)', 'Attendre le temps 10 s du chrono'], ['shape("circle", 6)', 'Former une figure en 6 s : line, circle, square, triangle, heart, star…'], ['up(3, 3)', 'Monter la troupe de 3 m en 3 s (aussi down, left, right)'], ['word("BRAVO", 3)', 'Écrire un mot lettre par lettre (3 s par lettre) ; les autres drones se placent autour'], ['spin(1, 8)', 'Manège : 1 tour en 8 s'], ['wave(6)', 'La vague pendant 6 s'], ['rainbow()', 'Arc-en-ciel'], ['fireworks()', 'Feu d’artifice'], ['rocket("heart")', 'Tirer une fusée : round, heart, willow, ring, palm, triskell'], ['beams("fan")', 'Projecteurs : fan, sweep, cross, off'], ['trail("long")', 'Traînées : short, long, off'], ['shape("sphere", 6)', 'Autres figures : triskell, lighthouse, fish, butterfly, flower, sphere, helix']]],
  ];

  window.PY = { compile: tryCompile, compileStrict: compile, toPython, count, MEMO, message };
})();
