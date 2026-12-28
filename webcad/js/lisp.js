/* Cadora — LISP (compatible with the common AutoLISP® functions; AutoLISP is a trademark of Autodesk, Inc.): reader, evaluator and the common AutoLISP functions, (command …), get* input functions,
 * entget/entmod/entmake, selection sets, getvar/setvar, C: commands, APPLOAD and the Startup Suite.
 * Evaluation is a generator so get* functions and (command …) can wait for the user like AutoCAD. */
'use strict';

const Lisp = (() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });

  /* ---------------- data ---------------- */
  class Sym { constructor(n) { this.name = n; } toString() { return this.name; } }
  const symtab = new Map();
  const sym = (n) => { const u = n.toUpperCase(); if (!symtab.has(u)) symtab.set(u, new Sym(u)); return symtab.get(u); };
  class LInt { constructor(v) { this.v = Math.trunc(v); } valueOf() { return this.v; } }
  class Pair { constructor(car, cdr) { this.car = car; this.cdr = cdr; } }
  class Ename { constructor(id) { this.id = id; } }
  class SSet { constructor(ids) { this.ids = ids.slice(); } }
  class LFun { constructor(params, locals, body, name) { this.params = params; this.locals = locals; this.body = body; this.name = name; } }
  const T = sym('T'), QUOTE = sym('QUOTE');
  const nil = null;
  const isNil = (x) => x === null || x === undefined || (Array.isArray(x) && x.length === 0);
  const truthy = (x) => !isNil(x) && x !== false;
  const num = (x) => (x instanceof LInt ? x.v : x);
  const isNum = (x) => typeof x === 'number' || x instanceof LInt;
  const int = (v) => new LInt(v);
  class LispError extends Error {}
  const err = (m) => { throw new LispError(m); };

  /* ---------------- reader ---------------- */
  function read(src) {
    const s = String(src), out = [];
    let i = 0;
    const ws = () => { for (;;) { while (i < s.length && /\s/.test(s[i])) i++; if (s[i] === ';') { if (s[i + 1] === '|') { const e = s.indexOf('|;', i + 2); i = e < 0 ? s.length : e + 2; } else while (i < s.length && s[i] !== '\n') i++; } else break; } };
    function form() {
      ws();
      if (i >= s.length) err('unexpected end of input (missing ")" ?)');
      const c = s[i];
      if (c === '(') {
        i++; const lst = [];
        for (;;) {
          ws();
          if (i >= s.length) err('missing ")"');
          if (s[i] === ')') { i++; return lst; }
          if (s[i] === '.' && /[\s()]/.test(s[i + 1] || ' ')) { i++; const cdr = form(); ws(); if (s[i] !== ')') err('bad dotted pair'); i++; if (lst.length !== 1) err('bad dotted pair'); return new Pair(lst[0], cdr); }
          lst.push(form());
        }
      }
      if (c === ')') { i++; err('extra ")"'); }
      if (c === "'") { i++; return [QUOTE, form()]; }
      if (c === '"') {
        i++; let str = '';
        while (i < s.length && s[i] !== '"') {
          if (s[i] === '\\') { const n = s[i + 1]; str += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'e' ? '\x1b' : n === 'r' ? '\r' : n; i += 2; } else str += s[i++];
        }
        if (s[i] !== '"') err('missing closing quote');
        i++; return str;
      }
      let tok = '';
      while (i < s.length && !/[\s()'";]/.test(s[i])) tok += s[i++];
      if (/^[+-]?\d+$/.test(tok)) return int(parseInt(tok, 10));
      if (/^[+-]?(\d+\.\d*|\.\d+|\d+)(e[+-]?\d+)?$/i.test(tok)) return parseFloat(tok);
      if (tok.toUpperCase() === 'NIL') return nil;
      return sym(tok);
    }
    ws();
    while (i < s.length) { out.push(form()); ws(); }
    return out;
  }

  /* ---------------- printing ---------------- */
  const fmtReal = (v) => { if (!isFinite(v)) return String(v); const r = +v.toPrecision(12); return Number.isInteger(r) ? r.toFixed(1) : String(r); };
  function show(x, princ) {
    if (isNil(x)) return 'nil';
    if (x === true) return 'T';
    if (x instanceof LInt) return String(x.v);
    if (typeof x === 'number') return fmtReal(x);
    if (typeof x === 'string') return princ ? x : JSON.stringify(x);
    if (x instanceof Sym) return x.name;
    if (x instanceof Pair) return `(${show(x.car, princ)} . ${show(x.cdr, princ)})`;
    if (x instanceof Ename) return `<Entity name: ${x.id.toString(16)}>`;
    if (x instanceof SSet) return `<Selection set: ${x.ids.length}>`;
    if (x instanceof LFun) return `#<USUBR @${x.name || 'lambda'}>`;
    if (typeof x === 'function') return `#<SUBR @${x.lispName || 'builtin'}>`;
    if (Array.isArray(x)) return `(${x.map((e) => show(e, princ)).join(' ')})`;
    return String(x);
  }

  /* ---------------- environment ---------------- */
  const globals = new Map();
  const lookup = (env, s) => { for (let e = env; e; e = e.parent) if (e.vars.has(s)) return e.vars.get(s); return globals.has(s) ? globals.get(s) : nil; };
  const assign = (env, s, v) => { for (let e = env; e; e = e.parent) if (e.vars.has(s)) { e.vars.set(s, v); return; } globals.set(s, v); };
  const scope = (parent) => ({ vars: new Map(), parent });

  /* ---------------- evaluator ---------------- */
  const special = new Map();
  function* evaluate(x, env) {
    if (x instanceof Sym) { if (x === T) return true; return lookup(env, x); }
    if (!Array.isArray(x) || x.length === 0) return x;
    const head = x[0];
    if (head instanceof Sym && special.has(head)) return yield* special.get(head)(x, env);
    const f = head instanceof Sym ? lookup(env, head) : yield* evaluate(head, env);
    const args = [];
    for (let k = 1; k < x.length; k++) args.push(yield* evaluate(x[k], env));
    return yield* apply(f, args, head instanceof Sym ? head.name : 'function');
  }
  function* apply(f, args, name) {
    if (f instanceof Sym) f = lookup(null, f);   // 'name
    else if (Array.isArray(f) && f[0] instanceof Sym && f[0].name === 'LAMBDA') { const { params, locals } = parseParams(f[1]); f = new LFun(params, locals, f.slice(2), 'lambda'); }   // '(lambda …)
    if (f instanceof LFun) {
      const env = scope(f.env || null);
      f.params.forEach((p, k) => env.vars.set(p, k < args.length ? args[k] : nil));
      f.locals.forEach((p) => env.vars.set(p, nil));
      let r = nil;
      for (const b of f.body) r = yield* evaluate(b, env);
      return r;
    }
    if (typeof f === 'function') {
      const r = f(...args);
      return r && typeof r.next === 'function' && typeof r[Symbol.iterator] === 'function' ? yield* r : r;
    }
    err(`no function definition: ${name}`);
  }
  function* progn(body, env) { let r = nil; for (const b of body) r = yield* evaluate(b, env); return r; }
  const def = (n, fn) => { fn.lispName = n; globals.set(sym(n), fn); };
  const sp = (n, fn) => special.set(sym(n), fn);
  function parseParams(lst) {
    const params = [], locals = [];
    let loc = false;
    for (const p of lst || []) { if (p instanceof Sym && p.name === '/') { loc = true; continue; } (loc ? locals : params).push(p); }
    return { params, locals };
  }
  sp('QUOTE', function* (x) { return x[1]; });
  sp('FUNCTION', function* (x, env) { return x[1] instanceof Sym ? lookup(env, x[1]) : yield* evaluate(x[1], env); });
  sp('SETQ', function* (x, env) { let v = nil; for (let k = 1; k < x.length; k += 2) { v = yield* evaluate(x[k + 1], env); assign(env, x[k], v); } return v; });
  sp('DEFUN', function* (x) {
    const name = x[1], { params, locals } = parseParams(x[2]);
    const f = new LFun(params, locals, x.slice(3), name.name);
    globals.set(name, f);
    if (/^C:/i.test(name.name)) registerCommand(name.name.slice(2).toUpperCase(), f);
    return name;
  });
  sp('DEFUN-Q', special.get(sym('DEFUN')));
  sp('LAMBDA', function* (x, env) { const { params, locals } = parseParams(x[1]); const f = new LFun(params, locals, x.slice(2), 'lambda'); f.env = env; return f; });
  sp('IF', function* (x, env) { return truthy(yield* evaluate(x[1], env)) ? yield* evaluate(x[2], env) : (x.length > 3 ? yield* evaluate(x[3], env) : nil); });
  sp('COND', function* (x, env) { for (let k = 1; k < x.length; k++) { const c = x[k]; const t = yield* evaluate(c[0], env); if (truthy(t)) return c.length > 1 ? yield* progn(c.slice(1), env) : t; } return nil; });
  sp('PROGN', function* (x, env) { return yield* progn(x.slice(1), env); });
  sp('WHILE', function* (x, env) { let r = nil, guard = 0; while (truthy(yield* evaluate(x[1], env))) { r = yield* progn(x.slice(2), env); if (++guard > 1e6) err('WHILE loop did not end'); } return r; });
  sp('REPEAT', function* (x, env) { const n = num(yield* evaluate(x[1], env)); let r = nil; for (let k = 0; k < n; k++) r = yield* progn(x.slice(2), env); return r; });
  sp('FOREACH', function* (x, env) { const lst = yield* evaluate(x[2], env); let r = nil; const e2 = scope(env); for (const it of lst || []) { e2.vars.set(x[1], it); r = yield* progn(x.slice(3), e2); } return r; });
  sp('AND', function* (x, env) { for (let k = 1; k < x.length; k++) if (!truthy(yield* evaluate(x[k], env))) return nil; return true; });
  sp('OR', function* (x, env) { for (let k = 1; k < x.length; k++) if (truthy(yield* evaluate(x[k], env))) return true; return nil; });
  sp('VL-CATCH-ALL-APPLY', function* (x, env) { const f = yield* evaluate(x[1], env), a = yield* evaluate(x[2], env); try { return yield* apply(f, a || [], 'function'); } catch (e) { return { lispError: e.message }; } });

  /* ---------------- built-in functions ---------------- */
  const allInt = (a) => a.every((v) => v instanceof LInt);
  const arith = (fn, init) => (...a) => { if (!a.length) return int(init); const r = a.map(num).reduce(fn); return allInt(a) ? int(r) : r; };
  def('+', arith((p, q) => p + q, 0)); def('*', arith((p, q) => p * q, 1));
  def('-', (...a) => (a.length === 1 ? (allInt(a) ? int(-num(a[0])) : -num(a[0])) : arith((p, q) => p - q, 0)(...a)));
  def('/', (...a) => { if (a.length === 1) return a[0]; let r = num(a[0]); for (let k = 1; k < a.length; k++) { const d = num(a[k]); if (d === 0) err('divide by zero'); r = allInt([a[0], a[k]]) && Number.isInteger(r) ? Math.trunc(r / d) : r / d; } return allInt(a) ? int(r) : r; });
  def('1+', (a) => (a instanceof LInt ? int(a.v + 1) : a + 1)); def('1-', (a) => (a instanceof LInt ? int(a.v - 1) : a - 1));
  def('ABS', (a) => (a instanceof LInt ? int(Math.abs(a.v)) : Math.abs(a)));
  def('MIN', (...a) => { let r = Infinity; for (const v of a) r = Math.min(r, num(v)); return allInt(a) ? int(r) : r; });
  def('MAX', (...a) => { let r = -Infinity; for (const v of a) r = Math.max(r, num(v)); return allInt(a) ? int(r) : r; });
  def('REM', (a, b) => { const r = num(a) % num(b); return allInt([a, b]) ? int(r) : r; });
  def('GCD', (a, b) => { let p = Math.abs(num(a)), q = Math.abs(num(b)); while (q) [p, q] = [q, p % q]; return int(p); });
  for (const [n, fn] of [['SQRT', Math.sqrt], ['SIN', Math.sin], ['COS', Math.cos], ['EXP', Math.exp], ['LOG', Math.log]]) def(n, (a) => fn(num(a)));
  def('ATAN', (a, b) => (b == null ? Math.atan(num(a)) : Math.atan2(num(a), num(b))));
  def('EXPT', (a, b) => { const r = num(a) ** num(b); return allInt([a, b]) && num(b) >= 0 ? int(r) : r; });
  def('FIX', (a) => int(Math.trunc(num(a)))); def('FLOAT', (a) => +num(a));
  def('ZEROP', (a) => num(a) === 0 || nil); def('MINUSP', (a) => num(a) < 0 || nil); def('NUMBERP', (a) => isNum(a) || nil);
  const cmpChain = (fn) => (...a) => { for (let k = 0; k < a.length - 1; k++) { const p = isNum(a[k]) ? num(a[k]) : a[k], q = isNum(a[k + 1]) ? num(a[k + 1]) : a[k + 1]; if (!fn(p, q)) return nil; } return true; };
  def('=', cmpChain((p, q) => p === q)); def('<', cmpChain((p, q) => p < q)); def('>', cmpChain((p, q) => p > q));
  def('<=', cmpChain((p, q) => p <= q)); def('>=', cmpChain((p, q) => p >= q)); def('/=', (a, b) => ((isNum(a) ? num(a) : a) !== (isNum(b) ? num(b) : b)) || nil);
  const equal = (a, b, fuzz = 0) => {
    if (isNum(a) && isNum(b)) return Math.abs(num(a) - num(b)) <= fuzz;
    if (isNil(a) && isNil(b)) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, k) => equal(v, b[k], fuzz));
    if (a instanceof Pair && b instanceof Pair) return equal(a.car, b.car, fuzz) && equal(a.cdr, b.cdr, fuzz);
    if (a instanceof Ename && b instanceof Ename) return a.id === b.id;
    return a === b;
  };
  def('EQ', (a, b) => (a === b || (isNum(a) && isNum(b) && num(a) === num(b)) || (a instanceof Ename && b instanceof Ename && a.id === b.id) || (isNil(a) && isNil(b))) || nil);
  def('EQUAL', (a, b, f) => equal(a, b, f == null ? 0 : num(f)) || nil);
  def('NULL', (a) => isNil(a) || nil); def('NOT', (a) => !truthy(a) || nil);
  def('ATOM', (a) => (!Array.isArray(a) || a.length === 0) && !(a instanceof Pair) || nil);
  def('LISTP', (a) => Array.isArray(a) || a instanceof Pair || isNil(a) || nil);
  def('BOUNDP', (s) => !isNil(globals.get(s)) || nil);
  def('TYPE', (a) => (isNil(a) ? nil : a instanceof LInt ? sym('INT') : typeof a === 'number' ? sym('REAL') : typeof a === 'string' ? sym('STR') : a instanceof Sym ? sym('SYM') : a instanceof Ename ? sym('ENAME') : a instanceof SSet ? sym('PICKSET') : a instanceof LFun ? sym('USUBR') : typeof a === 'function' ? sym('SUBR') : sym('LIST')));
  // lists
  def('LIST', (...a) => (a.length ? a : nil));
  def('CONS', (a, b) => (Array.isArray(b) ? [a, ...b] : isNil(b) ? [a] : new Pair(a, b)));
  const car = (l) => (l instanceof Pair ? l.car : isNil(l) ? nil : Array.isArray(l) ? l[0] : err('bad argument type: consp'));
  const cdr = (l) => (l instanceof Pair ? l.cdr : isNil(l) ? nil : Array.isArray(l) ? (l.length > 1 ? l.slice(1) : nil) : err('bad argument type: consp'));
  def('CAR', car); def('CDR', cdr);
  for (const path of ['AA', 'AD', 'DA', 'DD', 'ADD', 'DDD', 'AAD', 'DAD', 'ADDD']) def(`C${path}R`, (l) => { let r = l; for (let k = path.length - 1; k >= 0; k--) r = path[k] === 'A' ? car(r) : cdr(r); return r; });
  def('NTH', (n, l) => (l && num(n) < l.length ? l[num(n)] : nil));
  def('LENGTH', (l) => int(isNil(l) ? 0 : l.length));
  def('APPEND', (...ls) => { const r = [].concat(...ls.map((l) => l || [])); return r.length ? r : nil; });
  def('REVERSE', (l) => (l ? l.slice().reverse() : nil));
  def('LAST', (l) => (l && l.length ? l[l.length - 1] : nil));
  def('MEMBER', (x, l) => { const k = (l || []).findIndex((v) => equal(v, x)); return k < 0 ? nil : l.slice(k); });
  def('VL-POSITION', (x, l) => { const k = (l || []).findIndex((v) => equal(v, x)); return k < 0 ? nil : int(k); });
  def('ASSOC', (k, al) => (al || []).find((p) => equal(car(p), k)) || nil);
  def('SUBST', (n, o, l) => (l || []).map((v) => (equal(v, o) ? n : v)));
  def('MAPCAR', function* (f, ...ls) { const n = ls.reduce((m, l) => Math.min(m, l ? l.length : 0), Infinity), out = []; for (let k = 0; k < n; k++) out.push(yield* apply(f, ls.map((l) => l[k]), 'mapcar')); return out.length ? out : nil; });
  def('APPLY', function* (f, l) { return yield* apply(f, l || [], 'apply'); });
  def('VL-REMOVE-IF', function* (f, l) { const out = []; for (const v of l || []) if (!truthy(yield* apply(f, [v], 'pred'))) out.push(v); return out.length ? out : nil; });
  def('VL-REMOVE-IF-NOT', function* (f, l) { const out = []; for (const v of l || []) if (truthy(yield* apply(f, [v], 'pred'))) out.push(v); return out.length ? out : nil; });
  def('VL-SORT', function* (l, f) { const a = (l || []).slice(); for (let k = 1; k < a.length; k++) for (let j = k; j > 0 && truthy(yield* apply(f, [a[j], a[j - 1]], 'sort')); j--) [a[j], a[j - 1]] = [a[j - 1], a[j]]; return a.length ? a : nil; });
  // strings
  def('STRCAT', (...a) => a.join('')); def('STRLEN', (...a) => int(a.reduce((n, s) => n + String(s).length, 0)));
  def('SUBSTR', (s, st, n) => String(s).substr(num(st) - 1, n == null ? undefined : num(n)));
  def('STRCASE', (s, lower) => (truthy(lower) ? String(s).toLowerCase() : String(s).toUpperCase()));
  def('ITOA', (n) => String(num(n))); def('ATOI', (s) => int(parseInt(s, 10) || 0)); def('ATOF', (s) => parseFloat(s) || 0);
  def('RTOS', (n, mode, prec) => { const p = prec == null ? 4 : num(prec), m = mode == null ? 2 : num(mode); const v = num(n); return m === 1 ? v.toExponential(p) : v.toFixed(p); });
  def('DISTOF', (s) => { const v = parseFloat(s); return isNaN(v) ? nil : v; });
  def('ANGTOS', (a, mode, prec) => (num(a) * 180 / Math.PI).toFixed(prec == null ? 0 : num(prec)));
  def('ANGTOF', (s) => { const v = parseFloat(s); return isNaN(v) ? nil : v * Math.PI / 180; });
  def('CHR', (n) => String.fromCharCode(num(n))); def('ASCII', (s) => int(String(s).charCodeAt(0) || 0));
  def('READ', (s) => { const f = read(s); return f.length ? f[0] : nil; });
  def('VL-STRING-SEARCH', (p, s, st) => { const k = String(s).indexOf(p, st ? num(st) : 0); return k < 0 ? nil : int(k); });
  def('VL-PRINC-TO-STRING', (x) => show(x, true)); def('VL-PRIN1-TO-STRING', (x) => show(x, false));
  /* Visual-LISP / ActiveX-style shims (v1.2.34): minimal, safe subsets so common
     vl-* programs run. vlax-* operate on entity handles via the cad-level helpers. */
  def('VL-LOAD-COM', () => nil);
  def('VL-REGEXP-TEST', (pat, str) => { try { return new RegExp(String(pat)).test(String(str)) ? true : nil; } catch (e) { return nil; } });
  def('VL-STRING-TRIM', (chars, s) => { const cs = String(chars == null ? ' \t\r\n' : chars); let v = String(s == null ? '' : s); while (v.length && cs.includes(v[0])) v = v.slice(1); while (v.length && cs.includes(v[v.length - 1])) v = v.slice(0, -1); return v; });
  def('VL-STRING-TRANSLATE', (from, to, s) => { const f = String(from || ''), t = String(to || ''), v = String(s || ''); let o = ''; for (const ch of v) { const i = f.indexOf(ch); o += i >= 0 ? (t[i] || '') : ch; } return o; });
  def('VL-DOC-REF', () => nil); def('VLAX-GET', () => nil); def('VLAX-PUT', () => nil); def('VLAX-ADD-METHOD', () => nil);
  def('VLAX-INVOKE-METHOD', function* (obj, method, ...args) { return nil; });
  def('VL-CATCH-ALL-APPLY', function* (f, a) { try { return yield* apply(f, a || [], 'apply'); } catch (e) { return ['VL-CATCH-ALL-ERROR', e.message]; } });
  def('VL-XXOF', () => nil);
  def('TDUP', (x) => x); def('TRANS', (p) => p);
  def('WCMATCH', (s, pat) => String(pat).split(',').some((pt) => new RegExp('^' + pt.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/#/g, '\\d').replace(/@/g, '[A-Za-z]') + '$', 'i').test(String(s))) || nil);
  // geometry (points are lists of 2 or 3 reals)
  const pt = (l) => ({ x: num(l[0]), y: num(l[1]), z: l.length > 2 ? num(l[2]) : 0 });
  const lp = (p) => [p.x, p.y, p.z || 0];
  def('POLAR', (p, a, d) => { const q = pt(p); return [q.x + num(d) * Math.cos(num(a)), q.y + num(d) * Math.sin(num(a)), q.z]; });
  def('DISTANCE', (a, b) => { const p = pt(a), q = pt(b); return Math.hypot(q.x - p.x, q.y - p.y, a.length > 2 && b.length > 2 ? q.z - p.z : 0); });
  def('ANGLE', (a, b) => { const p = pt(a), q = pt(b); let r = Math.atan2(q.y - p.y, q.x - p.x); if (r < 0) r += 2 * Math.PI; return r; });
  def('INTERS', (a, b, c, d, onseg) => { const X = G.llInt(pt(a), pt(b), pt(c), pt(d)); if (!X) return nil; if (onseg !== nil && onseg !== undefined ? truthy(onseg) : true) { if (X.t < -1e-9 || X.t > 1 + 1e-9 || X.u < -1e-9 || X.u > 1 + 1e-9) return nil; } return [X.p.x, X.p.y, 0]; });
  def('TRANS', (p) => p); def('REDRAW', () => nil); def('VL-LOAD-COM', () => nil); def('GC', () => nil);
  // output
  const out = (s) => { const w = W(); if (w && w.log) w.log(s, 'lisp'); else console.log(s); };
  def('PRINC', (x) => { if (x !== undefined) out(show(x, true)); return x === undefined ? nil : x; });
  def('PRIN1', (x) => { out(show(x, false)); return x; }); def('PRINT', (x) => { out(show(x, false)); return x; });
  def('PROMPT', (s) => { out(String(s)); return nil; }); def('TERPRI', () => nil);
  def('ALERT', (s) => { out('⚠ ' + s); try { if (typeof window.alert === 'function' && !window.WebCADAuto) window.alert(String(s)); } catch (e) { /* ignore */ } return nil; });
  def('EXIT', () => err('quit / exit abort')); def('QUIT', () => err('quit / exit abort'));
  globals.set(sym('PI'), Math.PI);

  /* ---------------- user input (generators: they wait for the user) ---------------- */
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  let initKw = null, initBits = 0;
  def('INITGET', (bits, kw) => { if (typeof bits === 'string') { kw = bits; bits = 0; } initBits = num(bits || 0); initKw = kw ? String(kw).split(/\s+/).filter(Boolean) : null; return nil; });
  const takeInit = () => { const k = initKw, b = initBits; initKw = null; initBits = 0; return { kw: k, bits: b }; };
  const cleanPrompt = (s) => String(s || '').replace(/\s*:\s*$/, '').trim() || 'Specify point';
  function* getInput(type, prompt, base) {
    const { kw, bits } = takeInit();
    for (;;) {
      const r = yield req(type, cleanPrompt(prompt), { options: kw || undefined, base: base ? pt(base) : undefined, noOrtho: !base });
      if (r && r.option) return r.option;
      if (r == null) { if (bits & 1) { out('Requires an input.'); continue; } return nil; }
      return r;
    }
  }
  def('GETPOINT', function* (a, b) { let base = null, pr = a; if (Array.isArray(a)) { base = a; pr = b; } const r = yield* getInput('point', pr || 'Specify point', base); return r && r.x != null ? lp(r) : r; });
  def('GETCORNER', function* (base, pr) { const r = yield* getInput('point', pr || 'Specify opposite corner', base); return r && r.x != null ? lp(r) : r; });
  def('GETDIST', function* (a, b) { let base = null, pr = a; if (Array.isArray(a)) { base = a; pr = b; } const r = yield* getInput('distance', pr || 'Specify distance', base); return typeof r === 'number' ? r : r; });
  def('GETREAL', function* (pr) { const r = yield* getInput('number', pr || 'Enter a number'); return typeof r === 'number' ? r : r; });
  def('GETINT', function* (pr) { const r = yield* getInput('number', pr || 'Enter an integer'); return typeof r === 'number' ? int(Math.round(r)) : r; });
  def('GETANGLE', function* (a, b) { let base = null, pr = a; if (Array.isArray(a)) { base = a; pr = b; } const r = yield* getInput('angle', pr || 'Specify angle', base); return typeof r === 'number' ? r * Math.PI / 180 : r; });
  def('GETORIENT', globals.get(sym('GETANGLE')));
  def('GETSTRING', function* (a, b) { const pr = typeof a === 'string' ? a : b; const r = yield req('string', cleanPrompt(pr || 'Enter text')); return r == null ? '' : String(r); });
  def('GETKWORD', function* (pr) { const { kw, bits } = takeInit(); for (;;) { const r = yield req('keyword', cleanPrompt(pr || 'Enter an option'), { options: kw || [] }); if (r && r.option) return r.option; if (r == null && !(bits & 1)) return nil; } });

  /* ---------------- entities: entget / entmod / entmake ---------------- */
  const api = () => W().api;
  const findEnt = (id) => { const d = W().doc; return d.entities.find((e) => e.id === id) || (d.layouts || []).flatMap((L) => L.ents).find((e) => e.id === id) || null; };
  const DXFTYPE = { line: 'LINE', circle: 'CIRCLE', arc: 'ARC', text: 'TEXT', mtext: 'MTEXT', pline: 'LWPOLYLINE', point: 'POINT', insert: 'INSERT', ellipse: 'ELLIPSE', spline: 'SPLINE', hatch: 'HATCH', dim: 'DIMENSION', leader: 'LEADER', solid: '3DSOLID', region: 'REGION', xline: 'XLINE', ray: 'RAY' };
  const TYPEOF = Object.fromEntries(Object.entries(DXFTYPE).map(([k, v]) => [v, k]));
  const dp = (k, v) => new Pair(int(k), v);
  function entget(en) {
    const e = en && findEnt(en.id); if (!e) return nil;
    const l = [dp(-1, en), dp(0, DXFTYPE[e.type] || e.type.toUpperCase()), dp(8, e.layer || '0')];
    if (e.color != null) l.push(dp(62, int(e.color)));
    if (e.lt) l.push(dp(6, e.lt));
    switch (e.type) {
      case 'line': l.push([int(10), e.x1, e.y1, 0], [int(11), e.x2, e.y2, 0]); break;
      case 'circle': l.push([int(10), e.cx, e.cy, 0], dp(40, e.r)); break;
      case 'arc': l.push([int(10), e.cx, e.cy, 0], dp(40, e.r), dp(50, e.a1), dp(51, e.a2)); break;
      case 'point': l.push([int(10), e.x, e.y, 0]); break;
      case 'text': case 'mtext': l.push([int(10), e.x, e.y, 0], dp(40, e.h), dp(1, e.text || ''), dp(50, e.rot || 0)); break;
      case 'insert': l.push(dp(2, e.name), [int(10), e.x, e.y, 0], dp(41, e.sx == null ? 1 : e.sx), dp(42, e.sy == null ? 1 : e.sy), dp(50, e.rot || 0)); break;
      case 'pline': l.push(dp(90, int(e.pts.length)), dp(70, int(e.closed ? 1 : 0))); e.pts.forEach((q, k) => { l.push([int(10), q.x, q.y]); if (e.bulges && e.bulges[k]) l.push(dp(42, e.bulges[k])); }); break;
      default: break;
    }
    return l;
  }
  const val = (l, code) => { const p = (l || []).find((x) => (x instanceof Pair ? num(x.car) === code : Array.isArray(x) && num(x[0]) === code)); return p == null ? undefined : p instanceof Pair ? p.cdr : p.slice(1); };
  function fromList(l, base) {
    const type = TYPEOF[String(val(l, 0) || '').toUpperCase()] || (base && base.type);
    if (!type) err('entmake: unknown entity type');
    const e = base ? { ...base } : { type };
    const p10 = val(l, 10), p11 = val(l, 11), lay = val(l, 8), col = val(l, 62);
    if (lay != null) e.layer = String(lay);
    if (col != null) e.color = num(col);
    const n = (v, d) => (v == null ? d : num(v));
    switch (type) {
      case 'line': if (p10) { e.x1 = num(p10[0]); e.y1 = num(p10[1]); } if (p11) { e.x2 = num(p11[0]); e.y2 = num(p11[1]); } break;
      case 'circle': case 'arc': if (p10) { e.cx = num(p10[0]); e.cy = num(p10[1]); } e.r = n(val(l, 40), e.r); if (type === 'arc') { e.a1 = n(val(l, 50), e.a1 || 0); e.a2 = n(val(l, 51), e.a2 || Math.PI); } break;
      case 'point': if (p10) { e.x = num(p10[0]); e.y = num(p10[1]); } break;
      case 'text': case 'mtext': if (p10) { e.x = num(p10[0]); e.y = num(p10[1]); } e.h = n(val(l, 40), e.h || 2.5); if (val(l, 1) != null) e.text = String(val(l, 1)); e.rot = n(val(l, 50), e.rot || 0); break;
      case 'insert': if (val(l, 2) != null) e.name = String(val(l, 2)); if (p10) { e.x = num(p10[0]); e.y = num(p10[1]); } e.sx = n(val(l, 41), e.sx == null ? 1 : e.sx); e.sy = n(val(l, 42), e.sy == null ? 1 : e.sy); e.rot = n(val(l, 50), e.rot || 0); break;
      case 'pline': { const pts = (l || []).filter((x) => Array.isArray(x) && num(x[0]) === 10).map((x) => P(num(x[1]), num(x[2]))); if (pts.length) e.pts = pts; const fl = val(l, 70); if (fl != null) e.closed = !!(num(fl) & 1); break; }
      default: break;
    }
    return e;
  }
  def('ENTGET', entget);
  def('ENTMOD', (l) => { const en = val(l, -1); const e = en && findEnt(en.id); if (!e) return nil; const t = fromList(l, Ent.clone(e)); api().replace(e.id, t); return l; });
  def('ENTMAKE', (l) => { const e = fromList(l, null); delete e.id; const r = api().add(e); return r ? l : nil; });
  def('ENTDEL', (en) => { if (en && findEnt(en.id)) { api().remove(en.id); return en; } return nil; });
  def('ENTLAST', () => { const es = api().allEntities(); return es.length ? new Ename(es[es.length - 1].id) : nil; });
  def('ENTNEXT', (en) => { const es = api().allEntities(); if (!en) return es.length ? new Ename(es[0].id) : nil; const k = es.findIndex((e) => e.id === en.id); return k >= 0 && k + 1 < es.length ? new Ename(es[k + 1].id) : nil; });
  def('ENTUPD', (en) => en);
  def('ENTSEL', function* (pr) { const r = yield req('entity', cleanPrompt(pr || 'Select object')); return r && r.id ? [new Ename(r.id), lp(r.pt || P(0, 0))] : nil; });
  // selection sets
  function filterMatch(e, fl) {
    for (const f of fl || []) {
      const code = num(f instanceof Pair ? f.car : f[0]), v = f instanceof Pair ? f.cdr : f[1];
      if (code === 0 && !String(v).split(',').some((t) => (DXFTYPE[e.type] || '').toUpperCase() === t.trim().toUpperCase() || ((t.trim().toUpperCase() === 'POLYLINE') && e.type === 'pline'))) return false;
      if (code === 8 && !truthy(globals.get(sym('WCMATCH'))(e.layer || '0', String(v)))) return false;
      if (code === 62 && num(v) !== (e.color == null ? 256 : e.color)) return false;
      if (code === 2 && e.name !== String(v)) return false;
    }
    return true;
  }
  def('SSGET', function* (mode, a, b) {
    let ids, filter = null;
    if (Array.isArray(mode) && !(typeof mode[0] === 'number' || mode[0] instanceof LInt)) { filter = mode; mode = null; }
    const all = api().allEntities();
    if (mode === 'X') { ids = all.map((e) => e.id); filter = a; }
    else if (mode === 'L') ids = all.length ? [all[all.length - 1].id] : [];
    else if (mode === 'W' || mode === 'C') { const p = pt(a), q = pt(b), r = { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; ids = all.filter((e) => (mode === 'C' ? Ent.crossesRect(e, r) : Ent.insideRect(e, r))).map((e) => e.id); }
    else if (mode === '_I' || mode === 'I') { ids = [...W().selection]; filter = a || filter; }
    else { const r = yield req('select', 'Select objects'); ids = r || []; if (Array.isArray(a)) filter = a; }
    if (filter) ids = ids.filter((id) => { const e = findEnt(id); return e && filterMatch(e, filter); });
    return ids.length ? new SSet(ids) : nil;
  });
  def('SSLENGTH', (s) => (s ? int(s.ids.length) : nil));
  def('SSNAME', (s, k) => (s && num(k) < s.ids.length ? new Ename(s.ids[num(k)]) : nil));
  def('SSADD', (en, s) => { if (!en) return new SSet([]); const set = s || new SSet([]); if (!set.ids.includes(en.id)) set.ids.push(en.id); return set; });
  def('SSDEL', (en, s) => { if (s) s.ids = s.ids.filter((id) => id !== en.id); return s; });
  def('SSMEMB', (en, s) => (s && s.ids.includes(en.id) ? en : nil));

  /* ---------------- system variables ---------------- */
  const OSNAP_BITS = [['end', 1], ['mid', 2], ['cen', 4], ['node', 8], ['quad', 16], ['int', 32], ['ins', 64], ['per', 128], ['tan', 256], ['nea', 512], ['gcen', 1024]];
  const vars = new Map();
  const SYSVARS = {
    CLAYER: [() => W().doc.currentLayer, (v) => { if (W().api.layerExists(String(v))) W().doc.currentLayer = String(v); else err(`layer ${v} not found`); }],
    OSMODE: [() => { const S = W().S; let m = 0; for (const [k, b] of OSNAP_BITS) if (S.osnapModes && S.osnapModes[k]) m |= b; if (!S.osnap) m |= 16384; return int(m); }, (v) => { const S = W().S, m = num(v); S.osnapModes = S.osnapModes || {}; for (const [k, b] of OSNAP_BITS) S.osnapModes[k] = !!(m & b); S.osnap = !(m & 16384) && (m & 2047) !== 0; }],
    ORTHOMODE: [() => int(W().S.ortho ? 1 : 0), (v) => { W().S.ortho = !!num(v); }],
    TEXTSIZE: [() => W().S.textHeight, (v) => { W().S.textHeight = num(v); }],
    FILLETRAD: [() => W().S.filletRadius || 0, (v) => { W().S.filletRadius = num(v); }],
    LTSCALE: [() => W().S.ltScale || 1, (v) => { W().S.ltScale = num(v); }],
    DWGNAME: [() => `${W().fileName || 'Drawing1'}.dwg`, () => err('DWGNAME is read-only')],
    CDATE: [() => { const t = new Date(); return +`${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}.${String(t.getHours()).padStart(2, '0')}${String(t.getMinutes()).padStart(2, '0')}`; }, () => err('CDATE is read-only')],
    CMDECHO: [() => vars.get('CMDECHO') || int(1), (v) => vars.set('CMDECHO', v)],
  };
  const getvar = (n) => { const k = String(n).toUpperCase(); return SYSVARS[k] ? SYSVARS[k][0]() : (vars.has(k) ? vars.get(k) : null); };
  const setvar = (n, v) => { const k = String(n).toUpperCase(); if (SYSVARS[k]) SYSVARS[k][1](v); else vars.set(k, v); return v; };
  const varNames = () => [...Object.keys(SYSVARS), ...vars.keys()].sort();
  def('GETVAR', (n) => { const v = getvar(n); return v == null ? nil : v; });
  def('SETVAR', (n, v) => setvar(n, v));

  /* ---------------- (command …): drive a Cadora command with LISP values ---------------- */
  function matchOpt(options, text) {
    if (!options || !options.length) return null;
    const U = String(text).toUpperCase();
    return options.find((o) => o.toUpperCase() === U) || (/^[A-Z]/.test(U) ? options.find((o) => o.toUpperCase().startsWith(U)) : null) || null;
  }
  function parsePt(s, base) {
    const N = '([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)';
    const t = String(s).replace(/\s+/g, '');
    let m;
    if ((m = t.match(new RegExp(`^(@?)${N},${N}(?:,${N})?$`)))) { const rel = !!m[1] && base; const q = P(+m[2] + (rel ? base.x : 0), +m[3] + (rel ? base.y : 0)); if (m[4] != null) q.z = +m[4]; return q; }
    if ((m = t.match(new RegExp(`^(@?)${N}<${N}$`))) && (m[1] ? base : true)) { const b0 = m[1] ? base : P(0, 0); return G.polar(b0, +m[3] * Math.PI / 180, +m[2]); }
    return null;
  }
  /* LISP value -> the value a command's request expects; undefined = could not convert */
  function toInput(r, v) {
    const a = api();
    if (v === '' || isNil(v)) { if (r.type === 'select') return [...W().selection].length ? [...W().selection] : []; return r.default !== undefined ? r.default : null; }
    if (typeof v === 'string' && r.type !== 'string' && r.type !== 'mtext') { const o = matchOpt(r.options, v); if (o) return { option: o }; }
    switch (r.type) {
      case 'string': case 'mtext': return typeof v === 'string' ? v : show(v, true);
      case 'keyword': return typeof v === 'string' ? (matchOpt(r.options, v) ? { option: matchOpt(r.options, v) } : undefined) : undefined;
      case 'point': if (Array.isArray(v)) { const q = pt(v); return v.length > 2 && num(v[2]) ? q : P(q.x, q.y); } if (typeof v === 'string') return parsePt(v, r.base) || undefined; if (r.acceptNumber && isNum(v)) return num(v); return undefined;
      case 'distance': case 'number': case 'angle': if (isNum(v)) return num(v); if (typeof v === 'string' && !isNaN(parseFloat(v))) return parseFloat(v); if (Array.isArray(v) && r.base) return G.dist(r.base, pt(v)); return undefined;
      case 'select': if (v instanceof SSet) return v.ids.slice(); if (v instanceof Ename) return [v.id]; if (typeof v === 'string' && v.toUpperCase() === 'ALL') return a.allEntities().map((e) => e.id); if (Array.isArray(v) && v[0] instanceof Ename) return [v[0].id]; if (Array.isArray(v) && isNum(v[0])) { const id = a.pickAt ? a.pickAt(pt(v), true) : null; return id ? [id] : []; } return undefined;
      case 'entity': if (v instanceof Ename) return { id: v.id, pt: P(0, 0) }; if (Array.isArray(v) && v[0] instanceof Ename) return { id: v[0].id, pt: pt(v[1] || [0, 0]) }; if (Array.isArray(v) && isNum(v[0])) { const p = pt(v), id = a.pickAt ? a.pickAt(p, false) : null; return id ? { id, pt: p } : undefined; } return undefined;
      default: return v;
    }
  }
  const PAUSE = sym('PAUSE');
  globals.set(PAUSE, '\\');
  function* runCommand(args) {
    const a = api();
    let k = 0;
    while (k < args.length) {
      let name = args[k++];
      if (isNil(name) || name === '') continue;
      if (typeof name !== 'string') err('command: command name must be a string');
      name = name.replace(/^[._-]+/, '').toUpperCase();
      const full = Commands.aliases[name] || name, def0 = Commands.defs[full];
      if (!def0) {   // app-level command (ZOOM, REGEN…): no inputs
        try { W().startCommand(name, true); } catch (e) { err(`command ${name} failed: ${e.message}`); }
        continue;
      }
      const g = def0[0](a, undefined);
      let r = g.next();
      while (!r.done) {
        const rq = r.value;
        if (rq && rq.type === 'keyword' && rq.prompt === 'Working…') { r = g.next(yield rq); continue; }   // async step inside the command
        if (k >= args.length || args[k] === '\\') {   // out of arguments, or PAUSE: the user answers
          if (args[k] === '\\') k++;
          else if (k >= args.length) { r = g.next(yield rq); continue; }
          r = g.next(yield rq); continue;
        }
        const v = args[k];
        if (typeof v === 'string' && v !== '' && rq.type !== 'string' && rq.type !== 'mtext' && !matchOpt(rq.options, v) && Commands.defs[(Commands.aliases[v.toUpperCase()] || v.toUpperCase())] && toInput(rq, v) === undefined) break;   // next command name: end this one
        k++;
        const inp = toInput(rq, v);
        if (inp === undefined) { a.api ? 0 : 0; err(`command ${full}: "${show(v, true)}" is not a valid answer to "${rq.prompt}"`); }
        r = g.next(inp);
      }
      if (!r.done) { try { g.return(); } catch (e) { /* ignore */ } }
      a.preview = null; a.highlight = [];
    }
    return nil;
  }
  def('COMMAND', function* (...args) { return yield* runCommand(args); });
  def('VL-CMDF', function* (...args) { yield* runCommand(args); return true; });

  /* ---------------- running LISP ---------------- */
  function* evalSource(src, quietResult) {
    const forms = read(src);
    let r = nil;
    for (const f of forms) r = yield* evaluate(f, null);
    if (!quietResult) out(show(r, false));
    return r;
  }
  /* run without user input (APPLOAD of definition files, tests); throws if input is needed */
  function evalSync(src) {
    const g = evalSource(src, true);
    let r = g.next();
    while (!r.done) { if (r.value && r.value.prompt === 'Working…') { r = g.next(); continue; } err('this expression asks for input; type it at the command line instead'); }
    return r.value;
  }
  let pending = null;
  function* LISPEVAL(apiObj) {
    const job = pending; pending = null;
    if (!job) return;
    try {
      if (job.fn) yield* apply(job.fn, [], job.name);
      else yield* evalSource(job.src, false);
    } catch (e) {
      out(`; error: ${e instanceof LispError ? e.message : (e && e.message) || e}`);
      const handler = globals.get(sym('*ERROR*'));
      if (handler instanceof LFun) { try { const g = apply(handler, [e.message || String(e)], '*error*'); let r = g.next(); while (!r.done) r = g.next(null); } catch (e2) { /* ignore */ } }
    }
  }
  function evalLine(text) { pending = { src: text }; W().startCommand('LISPEVAL'); }
  function registerCommand(name, f) {
    Commands.defs[name] = [function* (apiObj) { pending = { fn: f, name }; yield* LISPEVAL(apiObj); }, `LISP command C:${name}`];
  }
  /* ---------------- APPLOAD and the Startup Suite ---------------- */
  const SUITE_KEY = 'webcad.lisp.startup';
  const suite = () => { try { return JSON.parse(localStorage.getItem(SUITE_KEY) || '[]'); } catch (e) { return []; } };
  const saveSuite = (l) => { try { localStorage.setItem(SUITE_KEY, JSON.stringify(l)); } catch (e) { /* ignore */ } };
  function load(name, src) {
    const before = new Set(Object.keys(Commands.defs));
    evalSync(src);
    const added = Object.keys(Commands.defs).filter((n) => !before.has(n));
    return added;
  }
  function pickFile() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.lsp,.mnl,.txt'; inp.multiple = true; inp.style.display = 'none';
      inp.addEventListener('change', () => { const fl = [...inp.files]; inp.remove(); resolve(fl); });
      inp.addEventListener('cancel', () => { inp.remove(); resolve([]); });
      document.body.appendChild(inp); inp.click();
    });
  }
  function* waitFor(promise) {
    let done = false, v, e0;
    promise.then((x) => { done = true; v = x; W()._int.step('__ready'); }, (x) => { done = true; e0 = x; W()._int.step('__ready'); });
    while (!done) yield req('keyword', 'Working…', { options: [] });
    if (e0) throw e0;
    return v;
  }
  function* APPLOAD(apiObj) {
    const k = yield req('keyword', `Enter an option [Load/Startup suite/List] <Load>${suite().length ? ` (${suite().length} file(s) load at startup)` : ''}`, { options: ['Load', 'Startup suite', 'List'], default: { option: 'Load' } });
    const o = (k && k.option) || 'Load';
    if (o === 'List') { const s = suite(); out(s.length ? `Startup Suite: ${s.map((x) => x.name).join(', ')}` : 'The Startup Suite is empty.'); return; }
    if (o === 'Startup suite') {
      const a = yield req('keyword', 'Startup Suite [Add/Remove/Clear]', { options: ['Add', 'Remove', 'Clear'] });
      if (!a || !a.option) return;
      if (a.option === 'Clear') { saveSuite([]); out('Startup Suite cleared.'); return; }
      if (a.option === 'Remove') { const n = yield req('string', 'File name to remove'); const s = suite().filter((x) => x.name.toUpperCase() !== String(n || '').toUpperCase()); saveSuite(s); out(`Startup Suite: ${s.length} file(s).`); return; }
      const files = yield* waitFor(pickFile());
      const s = suite();
      for (const fl of files) { const src = yield* waitFor(fl.text()); try { const added = load(fl.name, src); s.push({ name: fl.name, src }); out(`${fl.name} loaded and added to the Startup Suite${added.length ? ` (commands: ${added.join(', ')})` : ''}.`); } catch (e) { out(`; error in ${fl.name}: ${e.message}`); } }
      saveSuite(s);
      return;
    }
    const files = yield* waitFor(pickFile());
    for (const fl of files) {
      const src = yield* waitFor(fl.text());
      try { const added = load(fl.name, src); out(`${fl.name} successfully loaded.${added.length ? ` Commands: ${added.join(', ')}` : ''}`); } catch (e) { out(`; error in ${fl.name}: ${e.message}`); }
    }
  }
  function* VLISP(apiObj) {
    const src = yield req('string', 'Enter a LISP expression');
    if (!src) return;
    pending = { src: String(src) };
    yield* LISPEVAL(apiObj);
  }
  Object.assign(Commands.defs, {
    LISPEVAL: [LISPEVAL, 'Evaluates LISP typed at the command line (any input starting with "(")'],
    APPLOAD: [APPLOAD, 'Loads LISP (.lsp) files; the Startup Suite loads them every time Cadora starts'],
    VLISP: [VLISP, 'Evaluates a LISP expression'],
  });
  Object.assign(Commands.aliases, { AP: 'APPLOAD', VLIDE: 'VLISP' });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('load', () => setTimeout(() => { for (const f of suite()) { try { load(f.name, f.src); } catch (e) { console.warn('Startup Suite', f.name, e); } } }, 800));
  return { read, show, evalSync, evalLine, load, sym, int, LInt, Ename, SSet, globals, runCommand, toInput, getvar, setvar, varNames };
})();
if (typeof window !== 'undefined') window.Lisp = Lisp;
if (typeof module !== 'undefined') module.exports = Lisp;
