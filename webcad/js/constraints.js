/* Cadora — parametric constraints (AutoCAD GEOMCONSTRAINT / DIMCONSTRAINT / PARAMETERS).
 * doc.constraints: [{ type, refs, ... }]   doc.params: [{ name, expr }]
 * A ref is { id, p } for a point (p: 's' start, 'e' end, 'm' mid, 'c' center, or a polyline vertex index),
 * { id, seg } for a straight segment, or { id } for the whole object. Lines, circles, arcs and polylines take part.
 * The solver moves the geometry by a weighted minimum-norm Gauss-Newton step, so objects the user just edited stay put. */
'use strict';

const Cons = (() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const SUPPORTED = new Set(['line', 'circle', 'arc', 'pline']);

  /* ---------------- entity parameters ---------------- */
  function getVars(e) {
    switch (e.type) {
      case 'line': return [e.x1, e.y1, e.x2, e.y2];
      case 'circle': return [e.cx, e.cy, e.r];
      case 'arc': return [e.cx, e.cy, e.r, e.a1, e.a2];
      case 'pline': return e.pts.flatMap((p) => [p.x, p.y]);
      default: return [];
    }
  }
  function setVars(e, v) {
    switch (e.type) {
      case 'line': return { ...e, x1: v[0], y1: v[1], x2: v[2], y2: v[3] };
      case 'circle': return { ...e, cx: v[0], cy: v[1], r: Math.abs(v[2]) };
      case 'arc': return { ...e, cx: v[0], cy: v[1], r: Math.abs(v[2]), a1: v[3], a2: v[4] };
      case 'pline': return { ...e, pts: e.pts.map((_, i) => P(v[2 * i], v[2 * i + 1])) };
      default: return e;
    }
  }
  /* geometry read from a variable vector (v) of an entity of type t */
  function pointOf(t, v, p) {
    if (t === 'line') return p === 's' ? [v[0], v[1]] : p === 'e' ? [v[2], v[3]] : [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2];
    if (t === 'circle') return [v[0], v[1]];
    if (t === 'arc') {
      if (p === 'c') return [v[0], v[1]];
      const a = p === 's' ? v[3] : v[4];
      return [v[0] + v[2] * Math.cos(a), v[1] + v[2] * Math.sin(a)];
    }
    if (t === 'pline') { const i = +p; return [v[2 * i], v[2 * i + 1]]; }
    return [0, 0];
  }
  function segOf(e, v, k) {
    if (e.type === 'line') return [[v[0], v[1]], [v[2], v[3]]];
    const n = e.pts.length, j = (k + 1) % n;
    return [[v[2 * k], v[2 * k + 1]], [v[2 * j], v[2 * j + 1]]];
  }
  const radiusOf = (v) => v[2];
  function pointsOf(e) {   // pickable constraint points
    switch (e.type) {
      case 'line': return [['s', P(e.x1, e.y1)], ['e', P(e.x2, e.y2)], ['m', P((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2)]];
      case 'circle': return [['c', P(e.cx, e.cy)]];
      case 'arc': return [['c', P(e.cx, e.cy)], ['s', G.polar(P(e.cx, e.cy), e.a1, e.r)], ['e', G.polar(P(e.cx, e.cy), e.a2, e.r)]];
      case 'pline': return e.pts.map((p, i) => [i, p]);
      default: return [];
    }
  }
  const segCount = (e) => (e.type === 'line' ? 1 : e.type === 'pline' ? (e.closed ? e.pts.length : e.pts.length - 1) : 0);
  const isStraightSeg = (e, k) => e.type === 'line' || (e.type === 'pline' && !((e.bulges || [])[k]));

  /* ---------------- vector helpers ---------------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const len = (a) => Math.hypot(a[0], a[1]) || 1e-12;
  const wrap = (a) => { a %= 2 * Math.PI; if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };

  /* ---------------- parameters (named values with expressions) ---------------- */
  function evalExpr(src, lookup) {
    let i = 0;
    const s = String(src);
    const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    const fail = (m) => { throw new Error(m || `Invalid expression "${s}"`); };
    const FN = { sin: (x) => Math.sin(x * Math.PI / 180), cos: (x) => Math.cos(x * Math.PI / 180), tan: (x) => Math.tan(x * Math.PI / 180), sqrt: Math.sqrt, abs: Math.abs, round: Math.round, min: Math.min, max: Math.max };
    function prim() {
      ws();
      if (s[i] === '(') { i++; const v = expr(); ws(); if (s[i] !== ')') fail(); i++; return v; }
      if (s[i] === '-') { i++; return -prim(); }
      if (s[i] === '+') { i++; return prim(); }
      const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
      if (num) { i += num[0].length; return parseFloat(num[0]); }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
      if (!id) fail();
      i += id[0].length;
      const name = id[0];
      ws();
      if (s[i] === '(') {
        const f = FN[name.toLowerCase()]; if (!f) fail(`Unknown function ${name}`);
        i++; const args = [expr()]; ws();
        while (s[i] === ',') { i++; args.push(expr()); ws(); }
        if (s[i] !== ')') fail(); i++;
        return f(...args);
      }
      if (name.toLowerCase() === 'pi') return Math.PI;
      return lookup(name);
    }
    function pow() { const b = prim(); ws(); if (s[i] === '^') { i++; return Math.pow(b, pow()); } return b; }
    function term() { let v = pow(); for (;;) { ws(); if (s[i] === '*') { i++; v *= pow(); } else if (s[i] === '/') { i++; const d = pow(); if (d === 0) fail('Division by zero'); v /= d; } else return v; } }
    function expr() { let v = term(); for (;;) { ws(); if (s[i] === '+') { i++; v += term(); } else if (s[i] === '-') { i++; v -= term(); } else return v; } }
    const v = expr(); ws();
    if (i < s.length) fail();
    if (!isFinite(v)) fail('The expression has no finite value');
    return v;
  }
  function paramValues(doc) {
    const list = doc.params || [], byName = new Map(list.map((p) => [p.name.toLowerCase(), p])), out = new Map(), busy = new Set();
    const get = (name) => {
      const k = name.toLowerCase();
      if (out.has(k)) return out.get(k);
      const p = byName.get(k); if (!p) throw new Error(`Unknown parameter "${name}"`);
      if (busy.has(k)) throw new Error(`Parameter "${name}" refers to itself`);
      busy.add(k); const v = evalExpr(p.expr, get); busy.delete(k);
      out.set(k, v); return v;
    };
    for (const p of list) get(p.name);
    return out;
  }
  function nextParamName(doc, prefix) {
    const names = new Set((doc.params || []).map((p) => p.name.toLowerCase()));
    let n = 1; while (names.has((prefix + n).toLowerCase())) n++;
    return prefix + n;
  }

  /* ---------------- residuals ---------------- */
  function residuals(doc, ctx, x, vals) {
    const r = [];
    const V = (id) => { const o = ctx.off.get(id); return x.subarray(o, o + ctx.n.get(id)); };
    const E = (id) => ctx.ent.get(id);
    const pt = (ref) => pointOf(E(ref.id).type, V(ref.id), ref.p);
    const seg = (ref) => segOf(E(ref.id), V(ref.id), ref.seg || 0);
    for (const c of doc.constraints) {
      const R = c.refs;
      switch (c.type) {
        case 'coincident': {
          const a = pt(R[0]);
          if (R[1].p != null) { const b = pt(R[1]); r.push(a[0] - b[0], a[1] - b[1]); break; }
          const e = E(R[1].id), v = V(R[1].id);
          if (e.type === 'circle' || e.type === 'arc') r.push(len(sub(a, [v[0], v[1]])) - radiusOf(v));
          else { const [s, t] = seg(R[1]); const d = sub(t, s); r.push(cross(d, sub(a, s)) / len(d)); }
          break;
        }
        case 'horizontal': case 'vertical': {
          const [a, b] = R.length === 2 ? [pt(R[0]), pt(R[1])] : seg(R[0]);
          r.push(c.type === 'horizontal' ? a[1] - b[1] : a[0] - b[0]);
          break;
        }
        case 'parallel': case 'perpendicular': case 'collinear': {
          const [a1, b1] = seg(R[0]), [a2, b2] = seg(R[1]), d1 = sub(b1, a1), d2 = sub(b2, a2);
          if (c.type === 'perpendicular') r.push(dot(d1, d2) / (len(d1) * len(d2)) * ctx.L);
          else r.push(cross(d1, d2) / (len(d1) * len(d2)) * ctx.L);
          if (c.type === 'collinear') r.push(cross(d1, sub(a2, a1)) / len(d1));
          break;
        }
        case 'equal': {
          const e = E(R[0].id);
          if (e.type === 'circle' || e.type === 'arc') r.push(radiusOf(V(R[0].id)) - radiusOf(V(R[1].id)));
          else { const [a1, b1] = seg(R[0]), [a2, b2] = seg(R[1]); r.push(len(sub(b1, a1)) - len(sub(b2, a2))); }
          break;
        }
        case 'concentric': { const a = V(R[0].id), b = V(R[1].id); r.push(a[0] - b[0], a[1] - b[1]); break; }
        case 'tangent': {
          const e0 = E(R[0].id), e1 = E(R[1].id), round0 = e0.type === 'circle' || e0.type === 'arc', round1 = e1.type === 'circle' || e1.type === 'arc';
          if (round0 && round1) {
            const a = V(R[0].id), b = V(R[1].id), d = len(sub([a[0], a[1]], [b[0], b[1]]));
            r.push(c.inner ? d - Math.abs(radiusOf(a) - radiusOf(b)) : d - (radiusOf(a) + radiusOf(b)));
          } else {
            const [lr, cr] = round0 ? [R[1], R[0]] : [R[0], R[1]];
            const [s, t] = seg(lr), v = V(cr.id), d = sub(t, s);
            r.push(Math.abs(cross(d, sub([v[0], v[1]], s))) / len(d) - radiusOf(v));
          }
          break;
        }
        case 'symmetric': {
          const a = pt(R[0]), b = pt(R[1]), [s, t] = seg(R[2]), d = sub(t, s), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          r.push(cross(d, sub(m, s)) / len(d), dot(sub(b, a), d) / len(d));
          break;
        }
        case 'fix': {
          if (R[0].p != null) { const a = pt(R[0]); r.push(a[0] - c.at[0], a[1] - c.at[1]); }
          else { const v = V(R[0].id); for (let k = 0; k < v.length; k++) r.push(v[k] - c.at[k]); }
          break;
        }
        case 'dimAligned': case 'dimHorizontal': case 'dimVertical': {
          const val = vals.get(c.param.toLowerCase()), a = pt(R[0]), b = pt(R[1]);
          if (c.type === 'dimAligned') r.push(len(sub(b, a)) - val);
          else r.push((c.type === 'dimHorizontal' ? b[0] - a[0] : b[1] - a[1]) * (c.sign || 1) - val);
          break;
        }
        case 'dimAngular': {
          const val = vals.get(c.param.toLowerCase()) * Math.PI / 180;
          const [a1, b1] = seg(R[0]), [a2, b2] = seg(R[1]), d1 = sub(b1, a1), d2 = sub(b2, a2);
          r.push(wrap((c.sign || 1) * Math.atan2(cross(d1, d2), dot(d1, d2)) - val) * ctx.L);
          break;
        }
        case 'dimRadius': case 'dimDiameter': {
          const val = vals.get(c.param.toLowerCase()), v = V(R[0].id);
          r.push((c.type === 'dimDiameter' ? 2 : 1) * radiusOf(v) - val);
          break;
        }
        default: break;
      }
    }
    return r;
  }

  /* dense linear solve (partial pivoting); A is m x m, overwritten */
  function linsolve(A, b) {
    const m = b.length;
    for (let k = 0; k < m; k++) {
      let piv = k, best = Math.abs(A[k][k]);
      for (let i = k + 1; i < m; i++) if (Math.abs(A[i][k]) > best) { best = Math.abs(A[i][k]); piv = i; }
      if (best < 1e-300) return null;
      if (piv !== k) { [A[k], A[piv]] = [A[piv], A[k]]; [b[k], b[piv]] = [b[piv], b[k]]; }
      for (let i = k + 1; i < m; i++) {
        const f = A[i][k] / A[k][k]; if (!f) continue;
        for (let j = k; j < m; j++) A[i][j] -= f * A[k][j];
        b[i] -= f * b[k];
      }
    }
    const x = new Array(m);
    for (let i = m - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < m; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  }

  function refIds(c) { return c.refs.map((r) => r.id); }
  /* Drop constraints whose objects are gone or no longer fit; returns the live entity map. */
  function prune(doc) {
    const ent = new Map(doc.entities.map((e) => [e.id, e]));
    const ok = (c) => c.refs.every((r) => {
      const e = ent.get(r.id); if (!e || !SUPPORTED.has(e.type)) return false;
      if (typeof r.p === 'number' && (e.type !== 'pline' || r.p >= e.pts.length)) return false;
      if (r.seg != null && (r.seg >= segCount(e) || !isStraightSeg(e, r.seg))) return false;
      return true;
    });
    const before = doc.constraints.length;
    doc.constraints = doc.constraints.filter(ok);
    if (doc.params) {
      const used = new Set(doc.constraints.filter((c) => c.param).map((c) => c.param.toLowerCase()));
      const removed = doc.params.filter((p) => p.dim && !used.has(p.name.toLowerCase()));
      if (removed.length) doc.params = doc.params.filter((p) => !removed.includes(p));
    }
    return { ent, dropped: before - doc.constraints.length };
  }

  /* Solve all constraints; heavy = ids that should stay put (locked first, then only nudged if that fails). Returns { ok, error, moved }. */
  function solve(doc, heavy = []) {
    if (heavy.length) { const r = solveWith(doc, heavy, 0); if (r.ok) return r; }
    return solveWith(doc, heavy, 1e-4);
  }
  function solveWith(doc, heavy, heavyWeight) {
    if (!doc.constraints || !doc.constraints.length) return { ok: true, moved: [] };
    const { ent } = prune(doc);
    if (!doc.constraints.length) return { ok: true, moved: [] };
    let vals;
    try { vals = paramValues(doc); } catch (e) { return { ok: false, error: e.message }; }
    const ids = [...new Set(doc.constraints.flatMap(refIds))];
    const ctx = { off: new Map(), n: new Map(), ent: new Map(), L: 1 };
    let N = 0;
    const x0 = [];
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const id of ids) {
      const e = ent.get(id), v = getVars(e);
      ctx.off.set(id, N); ctx.n.set(id, v.length); ctx.ent.set(id, e); N += v.length; for (const q of v) x0.push(q);
      for (const [, p] of pointsOf(e)) { lo = [Math.min(lo[0], p.x), Math.min(lo[1], p.y)]; hi = [Math.max(hi[0], p.x), Math.max(hi[1], p.y)]; }
    }
    ctx.L = Math.max(1, hi[0] - lo[0], hi[1] - lo[1]);
    const heavySet = new Set(heavy);
    const D = new Float64Array(N);   // inverse weights: how freely a variable may move
    for (const id of ids) {
      const e = ent.get(id), o = ctx.off.get(id), w = heavySet.has(id) ? heavyWeight : 1;
      // arc angles are scaled to lengths; radii change reluctantly so circles move rather than grow
      for (let k = 0; k < ctx.n.get(id); k++) D[o + k] = (e.type === 'arc' && k >= 3) ? w * ctx.L * ctx.L / 100 : ((e.type === 'circle' || e.type === 'arc') && k === 2) ? w * 0.02 : w;
    }
    const x = Float64Array.from(x0);
    const tol = 1e-9 * ctx.L;
    let r = residuals(doc, ctx, x, vals), norm = r.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    for (let it = 0; it < 80 && norm > tol; it++) {
      const m = r.length, J = Array.from({ length: m }, () => new Float64Array(N));
      for (let j = 0; j < N; j++) {
        const h = 1e-7 * Math.max(1, Math.abs(x[j]));
        const keep = x[j];
        x[j] = keep + h; const rp = residuals(doc, ctx, x, vals);
        x[j] = keep - h; const rm = residuals(doc, ctx, x, vals);
        x[j] = keep;
        for (let i = 0; i < m; i++) J[i][j] = (rp[i] - rm[i]) / (2 * h);
      }
      // dx = -D J^T (J D J^T + mu I)^-1 r
      const A = Array.from({ length: m }, () => new Float64Array(m));
      let tr = 0;
      for (let i = 0; i < m; i++) for (let k = i; k < m; k++) {
        let s = 0; const Ji = J[i], Jk = J[k];
        for (let j = 0; j < N; j++) s += Ji[j] * D[j] * Jk[j];
        A[i][k] = A[k][i] = s; if (i === k) tr += s;
      }
      const mu = 1e-10 * (tr / Math.max(1, m)) + 1e-14;
      for (let i = 0; i < m; i++) A[i][i] += mu;
      const y = linsolve(A, r.slice());
      if (!y) break;
      const dx = new Float64Array(N);
      for (let j = 0; j < N; j++) { let s = 0; for (let i = 0; i < m; i++) s += J[i][j] * y[i]; dx[j] = -D[j] * s; }
      // step with backtracking
      let step = 1, improved = false;
      for (let t = 0; t < 12; t++) {
        const xn = Float64Array.from(x, (v, j) => v + step * dx[j]);
        const rn = residuals(doc, ctx, xn, vals), nn = rn.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        if (nn < norm || nn <= tol) { x.set(xn); r = rn; norm = nn; improved = true; break; }
        step /= 2;
      }
      if (!improved) break;
    }
    if (norm > Math.max(tol, 1e-7 * ctx.L)) return { ok: false, error: 'The constraints cannot all be satisfied.' };
    const moved = [];
    for (const id of ids) {
      const o = ctx.off.get(id), n = ctx.n.get(id), e = ent.get(id);
      let changed = false;
      for (let k = 0; k < n; k++) if (Math.abs(x[o + k] - x0[o + k]) > 1e-12 * ctx.L) { changed = true; break; }
      if (!changed) continue;
      const ne = setVars(e, Array.from(x.subarray(o, o + n)));
      const i = doc.entities.findIndex((q) => q.id === id);
      if (i >= 0) doc.entities[i] = ne;
      moved.push(id);
    }
    return { ok: true, moved };
  }

  /* Called by the app after a command or edit; snapshot is the document JSON before it. Returns false if it must be undone. */
  function afterEdit(doc, snapshot) {
    if (!doc.constraints || !doc.constraints.length) return true;
    let before = null;
    try { before = new Map(JSON.parse(snapshot).entities.map((e) => [e.id, JSON.stringify(e)])); } catch (e) { before = new Map(); }
    const ids = new Set(doc.constraints.flatMap(refIds));
    const edited = doc.entities.filter((e) => ids.has(e.id) && before.get(e.id) !== JSON.stringify(e)).map((e) => e.id);
    const res = solve(doc, edited);
    if (!res.ok) { W().log(`${res.error} The change was undone.`, 'err'); return false; }
    return true;
  }

  /* ---------------- picking ---------------- */
  function nearestPoint(e, at) {
    let best = null, bd = Infinity;
    for (const [p, q] of pointsOf(e)) { const d = G.dist(q, at); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  function nearestSeg(e, at) {
    if (e.type === 'line') return 0;
    let best = -1, bd = Infinity;
    for (let k = 0; k < segCount(e); k++) {
      if (!isStraightSeg(e, k)) continue;
      const a = e.pts[k], b = e.pts[(k + 1) % e.pts.length], d = G.distPtSeg(at, a, b);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  function* pickEnt(api, prompt, ok, bad) {
    for (;;) {
      const r = yield req('entity', prompt);
      if (!r || !r.id) return null;
      const e = api.get(r.id);
      if (e && ok(e)) return { e, pt: r.pt };
      api.log(bad);
    }
  }
  function* pickPoint(api, prompt) {
    const r = yield* pickEnt(api, prompt, (e) => SUPPORTED.has(e.type), 'Select a line, circle, arc or polyline.');
    return r && { id: r.e.id, p: nearestPoint(r.e, r.pt) };
  }
  function* pickSeg(api, prompt) {
    for (;;) {
      const r = yield* pickEnt(api, prompt, (e) => e.type === 'line' || e.type === 'pline', 'Select a line or a polyline segment.');
      if (!r) return null;
      const k = nearestSeg(r.e, r.pt);
      if (k >= 0) return { id: r.e.id, seg: k };
      api.log('That polyline has no straight segments.');
    }
  }
  function* pickRound(api, prompt) {
    const r = yield* pickEnt(api, prompt, (e) => e.type === 'circle' || e.type === 'arc', 'Select a circle or an arc.');
    return r && { id: r.e.id };
  }
  function* pickSegOrRound(api, prompt) {
    const r = yield* pickEnt(api, prompt, (e) => SUPPORTED.has(e.type), 'Select a line, polyline, circle or arc.');
    if (!r) return null;
    if (r.e.type === 'circle' || r.e.type === 'arc') return { id: r.e.id, round: true };
    const k = nearestSeg(r.e, r.pt); if (k < 0) { api.log('That segment is not straight.'); return null; }
    return { id: r.e.id, seg: k };
  }

  /* ---------------- adding constraints ---------------- */
  function addConstraint(api, c, firstId, quiet) {
    const doc = W().doc;
    if (!doc.constraints) doc.constraints = [];
    if (c.refs.length > 1 && c.refs.every((r) => r.id === c.refs[0].id && r.p == null && r.seg == null)) { api.log('Select two different objects.'); return false; }
    const snap = JSON.stringify({ constraints: doc.constraints, params: doc.params, entities: doc.entities });
    doc.constraints.push(c);
    const res = solve(doc, firstId != null ? [firstId] : []);
    if (!res.ok) {
      const old = JSON.parse(snap);
      doc.constraints = old.constraints; doc.params = old.params; doc.entities.length = 0; old.entities.forEach((e) => doc.entities.push(e));
      api.log(`Constraint not applied: ${res.error || 'it conflicts with existing constraints.'}`, 'err');
      return false;
    }
    api.markDirty();
    if (!quiet) api.log(`${LABEL[c.type] || c.type} constraint added.`);
    return true;
  }
  const LABEL = { coincident: 'Coincident', horizontal: 'Horizontal', vertical: 'Vertical', parallel: 'Parallel', perpendicular: 'Perpendicular', collinear: 'Collinear', equal: 'Equal', concentric: 'Concentric', tangent: 'Tangent', symmetric: 'Symmetric', fix: 'Fix',
    dimAligned: 'Aligned', dimHorizontal: 'Horizontal', dimVertical: 'Vertical', dimAngular: 'Angular', dimRadius: 'Radial', dimDiameter: 'Diameter' };

  const GEO = {
    *Horizontal(api) {
      const a = yield* pickSegOrRound(api, 'Select an object (line or polyline segment)'); if (!a || a.round) return;
      addConstraint(api, { type: 'horizontal', refs: [a] }, null);
    },
    *Vertical(api) {
      const a = yield* pickSegOrRound(api, 'Select an object (line or polyline segment)'); if (!a || a.round) return;
      addConstraint(api, { type: 'vertical', refs: [a] }, null);
    },
    *Parallel(api) { yield* twoSegs(api, 'parallel'); },
    *Perpendicular(api) { yield* twoSegs(api, 'perpendicular'); },
    *Collinear(api) { yield* twoSegs(api, 'collinear'); },
    *Coincident(api) {
      const a = yield* pickPoint(api, 'Select first point (pick near the end, middle or center)'); if (!a) return;
      const r = yield req('entity', 'Select second point, or a line/circle/arc to put the point on [Object]', { options: ['Object'] });
      let b;
      if (opt(r) === 'Object') { const s = yield* pickEnt(api, 'Select an object', (e) => SUPPORTED.has(e.type), 'Select a line, circle, arc or polyline.'); if (!s) return; b = s.e.type === 'circle' || s.e.type === 'arc' ? { id: s.e.id } : { id: s.e.id, seg: nearestSeg(s.e, s.pt) }; }
      else { if (!r || !r.id) return; const e = api.get(r.id); if (!e || !SUPPORTED.has(e.type)) { api.log('Select a line, circle, arc or polyline.'); return; } b = { id: e.id, p: nearestPoint(e, r.pt) }; }
      if (b.id === a.id && b.p === a.p) { api.log('Select two different points.'); return; }
      addConstraint(api, { type: 'coincident', refs: [a, b] }, a.id);
    },
    *Concentric(api) {
      const a = yield* pickRound(api, 'Select first circle or arc'); if (!a) return;
      const b = yield* pickRound(api, 'Select second circle or arc'); if (!b) return;
      addConstraint(api, { type: 'concentric', refs: [a, b] }, a.id);
    },
    *Tangent(api) {
      const a = yield* pickSegOrRound(api, 'Select first object'); if (!a) return;
      const b = yield* pickSegOrRound(api, 'Select second object'); if (!b) return;
      if (!a.round && !b.round) { api.log('One of the objects must be a circle or an arc.'); return; }
      const c = { type: 'tangent', refs: [a, b].map(({ id, seg }) => (seg != null ? { id, seg } : { id })) };
      if (a.round && b.round) {
        const e1 = api.get(a.id), e2 = api.get(b.id), d = Math.hypot(e1.cx - e2.cx, e1.cy - e2.cy);
        c.inner = Math.abs(d - Math.abs(e1.r - e2.r)) < Math.abs(d - (e1.r + e2.r));
      }
      addConstraint(api, c, a.id);
    },
    *Equal(api) {
      const a = yield* pickSegOrRound(api, 'Select first object'); if (!a) return;
      const b = yield* pickSegOrRound(api, 'Select second object'); if (!b) return;
      if (!!a.round !== !!b.round) { api.log('Select two lines/segments, or two circles/arcs.'); return; }
      addConstraint(api, { type: 'equal', refs: [a, b].map(({ id, seg }) => (seg != null ? { id, seg } : { id })) }, a.id);
    },
    *Symmetric(api) {
      const a = yield* pickPoint(api, 'Select first point'); if (!a) return;
      const b = yield* pickPoint(api, 'Select second point'); if (!b) return;
      const l = yield* pickSeg(api, 'Select symmetry line'); if (!l) return;
      addConstraint(api, { type: 'symmetric', refs: [a, b, l] }, a.id);
    },
    *Fix(api) {
      const r = yield req('entity', 'Select point or [Object]', { options: ['Object'] });
      if (opt(r) === 'Object') {
        const s = yield* pickEnt(api, 'Select object', (e) => SUPPORTED.has(e.type), 'Select a line, circle, arc or polyline.'); if (!s) return;
        addConstraint(api, { type: 'fix', refs: [{ id: s.e.id }], at: getVars(s.e) }, s.e.id);
        return;
      }
      if (!r || !r.id) return;
      const e = api.get(r.id); if (!e || !SUPPORTED.has(e.type)) { api.log('Select a line, circle, arc or polyline.'); return; }
      const p = nearestPoint(e, r.pt), q = pointOf(e.type, getVars(e), p);
      addConstraint(api, { type: 'fix', refs: [{ id: e.id, p }], at: q }, e.id);
    },
  };
  function* twoSegs(api, type) {
    const a = yield* pickSeg(api, 'Select first object'); if (!a) return;
    const b = yield* pickSeg(api, 'Select second object'); if (!b) return;
    if (a.id === b.id && a.seg === b.seg) { api.log('Select two different segments.'); return; }
    addConstraint(api, { type, refs: [a, b] }, a.id);
  }

  function* GEOMCONSTRAINT(api, preset) {
    const names = Object.keys(GEO);
    let k = preset ? names.find((n) => n.toUpperCase() === preset.toUpperCase()) : null;
    if (!k) {
      const r = yield req('keyword', `Enter constraint type [${names.join('/')}] <Coincident>`, { options: names, default: { option: 'Coincident' } });
      k = opt(r); if (!k) return;
    }
    yield* GEO[k](api);
  }

  /* ---------------- dimensional constraints ---------------- */
  function* askValue(api, name, current) {
    const v = yield req('string', `Dimension text <${name}=${Ent.fmt(current)}>`, { default: '' });
    const txt = (typeof v === 'string' ? v : '').trim();
    if (!txt) return String(+current.toFixed(8));
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(txt);
    return m ? m[2] : txt;
  }
  function addParam(doc, name, expr) {
    if (!doc.params) doc.params = [];
    doc.params.push({ name, expr: String(expr), dim: true });
  }
  function* DIMCONSTRAINT(api, preset) {
    const kinds = ['Linear', 'Horizontal', 'Vertical', 'Aligned', 'Angular', 'Radial', 'Diameter'];
    let k = preset ? kinds.find((n) => n.toUpperCase() === preset.toUpperCase()) : null;
    if (!k) {
      const r = yield req('keyword', `Enter constraint type [${kinds.join('/')}] <Aligned>`, { options: kinds, default: { option: 'Aligned' } });
      k = opt(r); if (!k) return;
    }
    const doc = W().doc;
    if (k === 'Radial' || k === 'Diameter') {
      const a = yield* pickEnt(api, 'Select arc or circle', (e) => e.type === 'circle' || e.type === 'arc', 'Select a circle or an arc.'); if (!a) return;
      const cur = k === 'Diameter' ? 2 * a.e.r : a.e.r;
      const name = nextParamName(doc, k === 'Diameter' ? 'dia' : 'rad');
      const expr = yield* askValue(api, name, cur);
      addParam(doc, name, expr);
      const ang = Math.atan2(a.pt.y - a.e.cy, a.pt.x - a.e.cx);
      if (!addConstraint(api, { type: k === 'Diameter' ? 'dimDiameter' : 'dimRadius', refs: [{ id: a.e.id }], param: name, ang }, null, true)) { doc.params.pop(); return; }
      api.log(`${name} = ${expr}`);
      return;
    }
    if (k === 'Angular') {
      const a = yield* pickSeg(api, 'Select first line'); if (!a) return;
      const b = yield* pickSeg(api, 'Select second line'); if (!b) return;
      const ea = api.get(a.id), eb = api.get(b.id);
      const [a1, b1] = segOf(ea, getVars(ea), a.seg || 0), [a2, b2] = segOf(eb, getVars(eb), b.seg || 0), d1 = sub(b1, a1), d2 = sub(b2, a2);
      let ang = Math.atan2(cross(d1, d2), dot(d1, d2));
      const sign = ang < 0 ? -1 : 1; ang = Math.abs(ang) * 180 / Math.PI;
      const name = nextParamName(doc, 'ang');
      const expr = yield* askValue(api, name, ang);
      addParam(doc, name, expr);
      if (!addConstraint(api, { type: 'dimAngular', refs: [a, b], param: name, sign }, a.id, true)) { doc.params.pop(); return; }
      api.log(`${name} = ${expr}°`);
      return;
    }
    const a = yield* pickPoint(api, 'Specify first constraint point (pick near an end, middle or center)'); if (!a) return;
    const b = yield* pickPoint(api, 'Specify second constraint point'); if (!b) return;
    if (a.id === b.id && a.p === b.p) { api.log('Select two different points.'); return; }
    const pa = pointOf(api.get(a.id).type, getVars(api.get(a.id)), a.p), pb = pointOf(api.get(b.id).type, getVars(api.get(b.id)), b.p);
    let type = k === 'Horizontal' ? 'dimHorizontal' : k === 'Vertical' ? 'dimVertical' : 'dimAligned';
    if (k === 'Linear') type = Math.abs(pb[0] - pa[0]) >= Math.abs(pb[1] - pa[1]) ? 'dimHorizontal' : 'dimVertical';
    const delta = type === 'dimHorizontal' ? pb[0] - pa[0] : type === 'dimVertical' ? pb[1] - pa[1] : Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const mid = P((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2);
    api.preview = (c) => [{ type: 'line', x1: mid.x, y1: mid.y, x2: c.x, y2: c.y }];
    const loc = yield req('point', 'Specify dimension line location', { base: mid });
    api.preview = null;
    const name = nextParamName(doc, 'd');
    const expr = yield* askValue(api, name, Math.abs(delta));
    addParam(doc, name, expr);
    const off = isPt(loc) ? [loc.x - mid.x, loc.y - mid.y] : [0, 0];
    if (!addConstraint(api, { type, refs: [a, b], param: name, sign: delta < 0 ? -1 : 1, off }, a.id, true)) { doc.params.pop(); return; }
    api.log(`${name} = ${expr}`);
  }

  /* DCCONVERT: a dimension that measures points of lines, circles, arcs or polylines becomes the constraint that holds that size */
  function convertDim(api, d) {
    const doc = W().doc, es = doc.entities.filter((e) => SUPPORTED.has(e.type)), kind = d.kind || 'ali', near = (x, y) => {
      const tol = 1e-6 * Math.max(1, Math.abs(x), Math.abs(y)), out = []; for (const e of es) for (const [p, q] of pointsOf(e)) if (Math.hypot(q.x - x, q.y - y) <= tol) out.push({ id: e.id, p }); return out;
    };
    const put = (prefix, value, c, first) => { const name = nextParamName(doc, prefix), n = doc.constraints ? doc.constraints.length : 0; addParam(doc, name, String(+value.toFixed(8))); if (!addConstraint(api, { ...c, param: name }, first, true)) { doc.params.pop(); return null; } return doc.constraints.length > n ? name : null; };
    if (kind === 'rad' || kind === 'dia') {
      const e = es.find((q) => (q.type === 'circle' || q.type === 'arc') && Math.hypot(q.cx - d.x1, q.cy - d.y1) < 1e-6 * Math.max(1, q.r) && Math.abs(q.r - d.r) < 1e-6 * Math.max(1, q.r)); if (!e) return null;
      return put(kind === 'dia' ? 'dia' : 'rad', kind === 'dia' ? 2 * e.r : e.r, { type: kind === 'dia' ? 'dimDiameter' : 'dimRadius', refs: [{ id: e.id }], ang: Math.atan2(d.oy - e.cy, d.ox - e.cx) }, null);
    }
    if (kind === 'ang') {
      const V = P(d.vx, d.vy), line = (x, y) => { for (const e of es) for (let s = 0; s < segCount(e); s++) if (isStraightSeg(e, s)) { const [a, b] = segOf(e, getVars(e), s), A = P(a[0], a[1]), B = P(b[0], b[1]), L = G.dist(A, B), off = (q) => Math.abs((B.x - A.x) * (q.y - A.y) - (B.y - A.y) * (q.x - A.x)) / (L || 1); if (L > 1e-9 && off(V) < 1e-6 * L && off(P(x, y)) < 1e-6 * L) return { id: e.id, ...(e.type === 'line' ? {} : { seg: s }), a, b }; } return null; };
      const u = line(d.x1, d.y1), v = line(d.x2, d.y2); if (!u || !v || (u.id === v.id && u.seg === v.seg)) return null;
      const d1 = sub(u.b, u.a), d2 = sub(v.b, v.a), ang = Math.atan2(cross(d1, d2), dot(d1, d2)), R = ({ id, seg }) => (seg != null ? { id, seg } : { id });
      return put('ang', Math.abs(ang) * 180 / Math.PI, { type: 'dimAngular', refs: [R(u), R(v)], sign: ang < 0 ? -1 : 1 }, u.id);
    }
    const rot = (((d.rot || 0) % Math.PI) + Math.PI) % Math.PI, type = kind === 'ali' ? 'dimAligned' : kind !== 'lin' ? null : Math.min(rot, Math.PI - rot) < 1e-6 ? 'dimHorizontal' : Math.abs(rot - Math.PI / 2) < 1e-6 ? 'dimVertical' : null; if (!type) return null;
    const A = near(d.x1, d.y1), B = near(d.x2, d.y2); let a = null, b = null; for (const p of A) for (const q of B) if (!a && !(p.id === q.id && p.p === q.p)) { a = p; b = q; } if (!a) return null;
    const delta = type === 'dimHorizontal' ? d.x2 - d.x1 : type === 'dimVertical' ? d.y2 - d.y1 : Math.hypot(d.x2 - d.x1, d.y2 - d.y1); if (Math.abs(delta) < 1e-9) return null;
    return put('d', Math.abs(delta), { type, refs: [a, b], sign: delta < 0 ? -1 : 1, off: [d.ox - (d.x1 + d.x2) / 2, d.oy - (d.y1 + d.y2) / 2] }, a.id);
  }
  function* DCCONVERT(api) {
    if (api.inLayout()) { api.log('DCCONVERT works in model space.'); return; }
    const ids = yield* Commands.selectObjects(api, 'Select associative dimensions to convert'); if (!ids) return;
    const dims = ids.map((id) => api.get(id)).filter((e) => e && e.type === 'dim'); if (!dims.length) { api.log('No dimensions selected.'); return; }
    const made = [], left = [];
    for (const d of dims) { const name = convertDim(api, d); if (name) { made.push(name); api.remove(d.id); } else left.push(d); }
    if (made.length) api.log(`${made.length} dimension(s) converted to dimensional constraints: ${made.join(', ')}.`);
    if (left.length) api.log(`${left.length} dimension(s) stay as they are: they do not measure points of lines, arcs, circles or polylines, or the size is held already.`);
  }

  /* ---------------- parameters, deletion, auto constraints ---------------- */
  function* PARAMETERS(api, preset) {
    const doc = W().doc;
    for (;;) {
      let vals = new Map();
      try { vals = paramValues(doc); } catch (e) { api.log(e.message, 'err'); }
      const list = doc.params || [];
      if (!list.length) { api.log('There are no parameters. Add dimensional constraints with DIMCONSTRAINT (DCON).'); return; }
      if (!preset) for (const p of list) api.log(`  ${p.name} = ${p.expr}${String(+(vals.get(p.name.toLowerCase()) ?? NaN).toFixed(6)) !== p.expr ? `   (${Ent.fmt(vals.get(p.name.toLowerCase()) ?? NaN)})` : ''}`, 'mono');
      const def = preset ? list.find((p) => p.name.toLowerCase() === preset.toLowerCase()) : null;
      const r = yield req('string', def ? `Enter new value or expression for ${def.name} <${def.expr}>` : 'Enter name=value or expression, or a new parameter (e.g. width=40) <exit>', { default: '' });
      const txt = (typeof r === 'string' ? r : '').trim();
      if (!txt) return;
      let name, expr;
      if (def && !/=/.test(txt)) { name = def.name; expr = txt; }
      else { const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(txt); if (!m) { api.log('Type name=value, e.g. d1=50 or d2=d1/2.'); continue; } [, name, expr] = m; }
      const p = list.find((q) => q.name.toLowerCase() === name.toLowerCase());
      const snap = JSON.stringify({ params: doc.params, entities: doc.entities });
      if (p) p.expr = expr; else doc.params.push({ name, expr });
      const res = solve(doc, []);
      if (!res.ok) {
        const old = JSON.parse(snap); doc.params = old.params; doc.entities.length = 0; old.entities.forEach((e) => doc.entities.push(e));
        api.log(`Not changed: ${res.error}`, 'err');
      } else { api.markDirty(); api.log(`${name} = ${expr}`); W().refreshAll(); }
      if (preset) return;
    }
  }
  function* DELCONSTRAINT(api) {
    const ids = yield req('select', 'Select objects to remove all constraints from');
    if (!ids || !ids.length) return;
    const doc = W().doc, set = new Set(ids), n0 = (doc.constraints || []).length;
    doc.constraints = (doc.constraints || []).filter((c) => !c.refs.some((r) => set.has(r.id)));
    prune(doc);
    const n = n0 - doc.constraints.length;
    if (n) api.markDirty();
    api.log(`${n} constraint(s) removed.`);
  }
  function* AUTOCONSTRAIN(api) {
    const ids = yield req('select', 'Select objects');
    if (!ids || !ids.length) return;
    const doc = W().doc, es = ids.map((id) => api.get(id)).filter((e) => e && SUPPORTED.has(e.type));
    if (!doc.constraints) doc.constraints = [];
    const tolP = 1e-6 * es.reduce((m, e) => { const b = Ent.bbox(e); return Math.max(m, b.x2 - b.x1, b.y2 - b.y1); }, 1);
    const has = (type, refs) => doc.constraints.some((c) => c.type === type && JSON.stringify(c.refs) === JSON.stringify(refs));
    const add = (c) => { if (!has(c.type, c.refs) && addConstraint(api, c, null, true)) count++; };
    let count = 0;
    const pts = [];
    for (const e of es) for (const [p, q] of pointsOf(e)) if (p !== 'm' && p !== 'c') pts.push({ id: e.id, p, q });
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      if (pts[i].id === pts[j].id) continue;
      if (G.dist(pts[i].q, pts[j].q) <= tolP) add({ type: 'coincident', refs: [{ id: pts[i].id, p: pts[i].p }, { id: pts[j].id, p: pts[j].p }] });
    }
    const segs = [];
    for (const e of es) for (let k = 0; k < segCount(e); k++) if (isStraightSeg(e, k)) {
      const [a, b] = segOf(e, getVars(e), k), d = sub(b, a), L = len(d);
      if (L < tolP) continue;
      const hv = Math.abs(d[1]) / L < 1e-9 ? 'horizontal' : Math.abs(d[0]) / L < 1e-9 ? 'vertical' : null;
      const ref = e.type === 'line' ? { id: e.id } : { id: e.id, seg: k };
      if (hv) add({ type: hv, refs: [{ ...ref, seg: ref.seg ?? 0 }] });
      segs.push({ ref: { ...ref, seg: ref.seg ?? 0 }, a, b, d, L, hv });
    }
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i], t = segs[j];
      if (s.hv && t.hv) continue;
      const touch = [s.a, s.b].some((p) => [t.a, t.b].some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tolP));
      if (touch && Math.abs(dot(s.d, t.d)) / (s.L * t.L) < 1e-9) add({ type: 'perpendicular', refs: [s.ref, t.ref] });
    }
    const rounds = es.filter((e) => e.type === 'circle' || e.type === 'arc');
    for (let i = 0; i < rounds.length; i++) for (let j = i + 1; j < rounds.length; j++) {
      const a = rounds[i], b = rounds[j];
      if (Math.hypot(a.cx - b.cx, a.cy - b.cy) <= tolP) add({ type: 'concentric', refs: [{ id: a.id }, { id: b.id }] });
    }
    for (const c of rounds) for (const s of segs) {
      if (Math.abs(Math.abs(cross(s.d, sub([c.cx, c.cy], s.a))) / s.L - c.r) > tolP) continue;
      if (c.type === 'arc' && ![c.a1, c.a2].some((a) => { const q = [c.cx + c.r * Math.cos(a), c.cy + c.r * Math.sin(a)]; return [s.a, s.b].some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tolP); })) continue;
      add({ type: 'tangent', refs: [s.ref, { id: c.id }] });
    }
    api.log(`${count} constraint(s) applied to ${es.length} object(s).`);
  }
  function* CONSTRAINTBAR(api) {
    const r = yield req('keyword', 'Enter an option [Showall/Hideall] <Showall>', { options: ['Showall', 'Hideall'], default: { option: 'Showall' } });
    W().S.consBar = opt(r) !== 'Hideall'; W().refreshAll();
  }
  function* DCDISPLAY(api) {
    const r = yield req('keyword', 'Enter an option [On/Off] <On>', { options: ['On', 'Off'], default: { option: 'On' } });
    W().S.dcDisplay = opt(r) !== 'Off'; W().refreshAll();
  }

  /* ---------------- drawing ---------------- */
  const GLYPH = { horizontal: 'H', vertical: 'V', parallel: '//', perpendicular: '⊥', collinear: 'Y', equal: '=', concentric: '◎', tangent: 'T', symmetric: '[]', fix: 'F' };
  const textHits = [];
  function draw(ctx, w2s, doc, S) {
    textHits.length = 0;
    const cs = doc.constraints;
    if (!cs || !cs.length) return;
    const ent = new Map(doc.entities.map((e) => [e.id, e]));
    if (!cs.every((c) => c.refs.every((r) => ent.has(r.id)))) return;
    let vals = new Map();
    try { vals = paramValues(doc); } catch (e) { /* shown by the solver */ }
    const pt = (r) => { const e = ent.get(r.id); const q = pointOf(e.type, getVars(e), r.p); return P(q[0], q[1]); };
    const segMid = (r) => { const e = ent.get(r.id), [a, b] = segOf(e, getVars(e), r.seg || 0); return { m: P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), d: P(b[0] - a[0], b[1] - a[1]) }; };
    ctx.save();
    ctx.font = '10px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (S.consBar !== false) {
      const slots = new Map();
      const badge = (r, g) => {
        const e = ent.get(r.id);
        let anchor, nrm = P(0, 1);
        if (r.seg != null || e.type === 'line') { const s = segMid(r); anchor = s.m; const L = Math.hypot(s.d.x, s.d.y) || 1; nrm = P(-s.d.y / L, s.d.x / L); }
        else if (e.type === 'circle' || e.type === 'arc') anchor = P(e.cx, e.cy + e.r);
        else if (r.p != null) anchor = pt(r);
        else { const b = Ent.bbox(e); anchor = P((b.x1 + b.x2) / 2, b.y2); }
        const key = r.id + ':' + (r.seg ?? '');
        const k = slots.get(key) || 0; slots.set(key, k + 1);
        const s = w2s(anchor), x = s.x + nrm.x * 14 + k * 16 - 0, y = s.y - nrm.y * 14;
        ctx.fillStyle = 'rgba(40,46,56,.92)'; ctx.strokeStyle = '#8aa0b8'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.rect(x - 7, y - 7, 14, 14); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e8eef8'; ctx.fillText(g, x, y + 0.5);
      };
      for (const c of cs) {
        if (c.type === 'coincident') {
          const s = w2s(pt(c.refs[0]));
          ctx.fillStyle = '#4fa3ff'; ctx.fillRect(s.x - 3, s.y - 3, 6, 6);
          continue;
        }
        const g = GLYPH[c.type]; if (!g) continue;
        if (c.type === 'fix' && c.refs[0].p != null) { const s = w2s(pt(c.refs[0])); ctx.fillStyle = 'rgba(40,46,56,.92)'; ctx.fillRect(s.x + 5, s.y - 17, 12, 12); ctx.fillStyle = '#ff9f43'; ctx.fillText('F', s.x + 11, s.y - 10.5); continue; }
        const refs = c.type === 'symmetric' ? [c.refs[2]] : c.refs;
        for (const r of refs) badge(r, g);
      }
    }
    if (S.dcDisplay !== false) {
      ctx.strokeStyle = '#6fb0ff'; ctx.fillStyle = '#6fb0ff'; ctx.lineWidth = 1;
      const label = (c) => {
        const p = (doc.params || []).find((q) => q.name.toLowerCase() === c.param.toLowerCase()), v = vals.get(c.param.toLowerCase());
        const shown = p && !/^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(p.expr) ? p.expr : (v == null ? '?' : Ent.fmt(v));
        return `${c.param}=${shown}${c.type === 'dimAngular' ? '°' : ''}`;
      };
      const text = (c, s, ang) => {
        const t = label(c);
        ctx.save(); ctx.translate(s.x, s.y); let a = -ang; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; ctx.rotate(a);
        const w = ctx.measureText(t).width + 6;
        ctx.fillStyle = 'rgba(25,30,38,.85)'; ctx.fillRect(-w / 2, -7, w, 14);
        ctx.fillStyle = '#9fd0ff'; ctx.fillText(t, 0, 0.5); ctx.restore();
        textHits.push({ x: s.x, y: s.y, r: Math.max(10, w / 2), param: c.param });
      };
      for (const c of cs) {
        if (!c.param) continue;
        if (c.type === 'dimRadius' || c.type === 'dimDiameter') {
          const e = ent.get(c.refs[0].id), a = c.ang || 0.785, cen = P(e.cx, e.cy), q = G.polar(cen, a, e.r), q2 = c.type === 'dimDiameter' ? G.polar(cen, a + Math.PI, e.r) : cen;
          const s1 = w2s(q2), s2 = w2s(q);
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
          text(c, w2s(G.lerp(q2, q, 0.6)), a);
          continue;
        }
        if (c.type === 'dimAngular') {
          const A = segMid(c.refs[0]), B = segMid(c.refs[1]);
          const m = P((A.m.x + B.m.x) / 2, (A.m.y + B.m.y) / 2), s = w2s(m);
          text(c, P(s.x, s.y - 14), 0);
          continue;
        }
        const a = pt(c.refs[0]), b = pt(c.refs[1]), mid = G.mid(a, b), off = c.off || [0, 0];
        let d1, d2;
        if (c.type === 'dimHorizontal') { const y = mid.y + off[1]; d1 = P(a.x, y); d2 = P(b.x, y); }
        else if (c.type === 'dimVertical') { const x = mid.x + off[0]; d1 = P(x, a.y); d2 = P(x, b.y); }
        else {
          const L = G.dist(a, b) || 1, n = P(-(b.y - a.y) / L, (b.x - a.x) / L), k = off[0] * n.x + off[1] * n.y;
          d1 = G.add(a, G.mul(n, k)); d2 = G.add(b, G.mul(n, k));
        }
        const s1 = w2s(d1), s2 = w2s(d2), e1 = w2s(a), e2 = w2s(b);
        ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(e1.x, e1.y); ctx.lineTo(s1.x, s1.y); ctx.moveTo(e2.x, e2.y); ctx.lineTo(s2.x, s2.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
        text(c, P((s1.x + s2.x) / 2, (s1.y + s2.y) / 2), Math.atan2(d2.y - d1.y, d2.x - d1.x));
      }
    }
    ctx.restore();
  }
  /* screen point -> parameter name of a dimensional constraint label */
  function paramAt(sx, sy) { const h = textHits.find((t) => Math.abs(t.x - sx) <= t.r && Math.abs(t.y - sy) <= 8); return h ? h.param : null; }

  /* ---------------- register ---------------- */
  const D = Commands.defs, A = Commands.aliases;
  Object.assign(D, {
    GEOMCONSTRAINT: [GEOMCONSTRAINT, 'Applies a geometric constraint (horizontal, parallel, tangent, coincident…)'],
    DCCONVERT: [DCCONVERT, 'Converts dimensions to dimensional constraints'],
    DIMCONSTRAINT: [DIMCONSTRAINT, 'Applies a dimensional constraint (linear, aligned, angular, radial, diameter)'],
    PARAMETERS: [PARAMETERS, 'Lists and edits the dimensional constraint parameters (e.g. d1=50, d2=d1/2)'],
    '-PARAMETERS': [PARAMETERS, 'Edits parameters from the command line'],
    DELCONSTRAINT: [DELCONSTRAINT, 'Removes all constraints from the selected objects'],
    AUTOCONSTRAIN: [AUTOCONSTRAIN, 'Applies coincident, horizontal, vertical, perpendicular, concentric and tangent constraints automatically'],
    CONSTRAINTBAR: [CONSTRAINTBAR, 'Shows or hides the geometric constraint markers'],
    DCDISPLAY: [DCDISPLAY, 'Shows or hides the dimensional constraints'],
  });
  for (const k of Object.keys(GEO)) D['GC' + k.toUpperCase()] = [(api) => GEO[k](api), `Applies a ${k.toLowerCase()} constraint`];
  for (const [k, t] of Object.entries({ LINEAR: 'Linear', HORIZONTAL: 'Horizontal', VERTICAL: 'Vertical', ALIGNED: 'Aligned', ANGULAR: 'Angular', RADIUS: 'Radial', DIAMETER: 'Diameter' }))
    D['DC' + k] = [(api) => DIMCONSTRAINT(api, t), `Applies a ${t.toLowerCase()} dimensional constraint`];
  Object.assign(A, { GCON: 'GEOMCONSTRAINT', DCON: 'DIMCONSTRAINT', PAR: 'PARAMETERS', DELCON: 'DELCONSTRAINT', AUTOC: 'AUTOCONSTRAIN', CBAR: 'CONSTRAINTBAR' });

  return { solve, afterEdit, draw, paramAt, evalExpr, paramValues };
})();
window.Cons = Cons;
