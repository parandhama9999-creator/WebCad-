// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — drawing & editing commands.
 *
 * Every interactive command is a generator. It yields "requests" and receives the
 * user's answer back from the engine (app.js):
 *   point    -> {x,y} | {option} | null
 *   distance -> number | {option} | null     (click = distance from `base`)
 *   angle    -> degrees | {option} | null    (click = angle from `base`)
 *   number   -> number | {option} | null
 *   string   -> string | null
 *   keyword  -> {option} | null
 *   select   -> [ids]                       (uses pre-selection when present)
 *   entity   -> {id, pt} | {option} | null
 * `null` means the user pressed Enter / right-click with no input.
 */
'use strict';

const Commands = (() => {
  const P = (x, y) => ({ x, y });
  const isPt = (r) => r && typeof r.x === 'number';
  const opt = (r) => (r && r.option) || null;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });

  /* ------------------------------------------------ Draw ------------------------------------------------ */
  function* LINE(api) {
    const first = yield req('point', 'Specify first point');
    if (!isPt(first)) return;
    let p = first;
    const added = [];
    for (;;) {
      api.preview = (c) => [{ type: 'line', x1: p.x, y1: p.y, x2: c.x, y2: c.y }];
      const canClose = added.length >= 2;
      const r = yield req('point', `Specify next point or [Undo${canClose ? '/Close' : ''}]`, { base: p, options: canClose ? ['Undo', 'Close'] : ['Undo'] });
      if (r == null) return;
      if (opt(r) === 'Undo') {
        if (added.length) { const e = added.pop(); api.remove(e.id); p = P(e.x1, e.y1); }
        continue;
      }
      if (opt(r) === 'Close') { api.add({ type: 'line', x1: p.x, y1: p.y, x2: first.x, y2: first.y }); return; }
      if (!isPt(r)) continue;
      added.push(api.add({ type: 'line', x1: p.x, y1: p.y, x2: r.x, y2: r.y }));
      p = r;
    }
  }

  function* PLINE(api) {
    const first = yield req('point', 'Specify start point');
    if (!isPt(first)) return;
    const pts = [first], bul = [];
    let arcMode = false;
    const tangentAtEnd = () => {
      const n = pts.length;
      if (n < 2) return null;
      const a = pts[n - 2], b = pts[n - 1], bb = bul[n - 2] || 0;
      const dir = G.angle(a, b);
      return dir + 2 * Math.atan(bb);   // end tangent = chord angle + θ/2, where θ = 4·atan(bulge)
    };
    const bulgeTo = (c) => {
      const a = pts[pts.length - 1];
      let t = tangentAtEnd();
      if (t == null) t = 0;
      const ch = G.angle(a, c);
      let d = ch - t; while (d > Math.PI) d -= G.TAU; while (d < -Math.PI) d += G.TAU;
      return Math.tan(d / 2);      // included angle θ = 2·d  ->  bulge = tan(θ/4)
    };
    const shape = (c) => {
      const p = [...pts, c], b = [...bul, arcMode ? bulgeTo(c) : 0, 0];
      return { type: 'pline', pts: p, bulges: b, closed: false };
    };
    for (;;) {
      api.preview = (c) => [shape(c)];
      const opts = [arcMode ? 'Line' : 'Arc', ...(pts.length >= 3 ? ['Close'] : []), 'Undo'];
      const prompt = arcMode ? `Specify end point of arc or [${opts.join('/')}]` : `Specify next point or [${opts.join('/')}]`;
      const r = yield req('point', prompt, { base: pts[pts.length - 1], options: opts });
      if (r == null) break;
      if (opt(r) === 'Arc') { arcMode = true; continue; }
      if (opt(r) === 'Line') { arcMode = false; continue; }
      if (opt(r) === 'Undo') { if (pts.length > 1) { pts.pop(); bul.pop(); } continue; }
      if (opt(r) === 'Close') {
        if (pts.length >= 3) {
          // If the last segment already returned to the start point, drop the duplicate
          // point and its bulge: the closing bulge below re-creates that segment.
          const last = pts.length - 1;
          if (G.dist(pts[last], pts[0]) < 1e-9) { pts.pop(); bul.pop(); }
          bul.push(arcMode ? bulgeTo(pts[0]) : 0);
          api.add(clean({ type: 'pline', pts, bulges: bul, closed: true }));
        }
        return;
      }
      if (isPt(r)) { bul.push(arcMode ? bulgeTo(r) : 0); pts.push(r); }
    }
    if (pts.length >= 2) { bul.push(0); api.add(clean({ type: 'pline', pts, bulges: bul, closed: false })); }
    function clean(e) {
      if (e.bulges) e.bulges = e.bulges.map((b) => (Math.abs(b) < 1e-12 ? 0 : Math.round(b * 1e12) / 1e12));
      if (!e.bulges.some((b) => Math.abs(b) > 1e-12)) delete e.bulges;
      return e;
    }
  }

  /* Rectangle corners a, b as a closed polyline, with every corner filleted (radius r) or chamfered
     (d1 along the side coming into the corner, d2 along the side leaving it). Returns null when the
     corners do not fit (they would overlap), so the caller can fall back to square corners. */
  const rectPline = (a, b, mode) => {
    const pts = [P(a.x, a.y), P(b.x, a.y), P(b.x, b.y), P(a.x, b.y)];
    const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    if (!mode || (mode.r == null && mode.d1 == null)) return { type: 'pline', closed: true, pts };
    const fil = mode.r != null;
    const d1 = fil ? mode.r : mode.d1, d2 = fil ? mode.r : mode.d2;
    // every side loses d2 at its start corner and d1 at its end corner
    if (d1 + d2 > Math.min(w, h) + 1e-9) return null;
    const out = [], bul = [];
    const turn = Math.sign((pts[1].x - pts[0].x) * (pts[2].y - pts[1].y) - (pts[1].y - pts[0].y) * (pts[2].x - pts[1].x)) || 1;
    for (let i = 0; i < 4; i++) {
      const c = pts[i], prev = pts[(i + 3) % 4], next = pts[(i + 1) % 4];
      const uin = G.norm(G.sub(prev, c)), uout = G.norm(G.sub(next, c));
      out.push(G.add(c, G.mul(uin, d1)), G.add(c, G.mul(uout, d2)));
      bul.push(fil ? turn * Math.tan(Math.PI / 8) : 0, 0);   // a quarter circle has bulge tan(90°/4)
    }
    // corners that use up a whole side leave a zero-length side: drop it (a slot / obround shape)
    const P2 = [], B2 = [];
    out.forEach((q, i) => { const nx = out[(i + 1) % out.length]; if (G.dist(q, nx) > 1e-9 || bul[i]) { P2.push(q); B2.push(bul[i]); } });
    return fil ? { type: 'pline', closed: true, pts: P2, bulges: B2 } : { type: 'pline', closed: true, pts: P2 };
  };

  function* RECTANG(api) {
    const S = api.S;
    const f = (x) => (+x).toFixed(S.precision != null ? S.precision : 2);
    const modeOf = () => (S.rectFillet > 0 ? { r: S.rectFillet } : S.rectChamfer && (S.rectChamfer[0] > 0 || S.rectChamfer[1] > 0) ? { d1: S.rectChamfer[0], d2: S.rectChamfer[1] } : null);
    const modeText = () => { const m = modeOf(); return m ? (m.r != null ? `Fillet=${f(m.r)}` : `Chamfer=${f(m.d1)} x ${f(m.d2)}`) : ''; };
    if (modeText()) api.log(`Current rectangle modes: ${modeText()}`);
    let a;
    for (;;) {
      a = yield req('point', 'Specify first corner point or [Chamfer/Fillet]', { options: ['Chamfer', 'Fillet'] });
      if (opt(a) === 'Chamfer') {
        const c1 = yield req('distance', `Specify first chamfer distance for rectangles <${f(S.rectChamfer ? S.rectChamfer[0] : 0)}>`, { default: S.rectChamfer ? S.rectChamfer[0] : 0 });
        if (typeof c1 !== 'number' || c1 < 0) return;
        const c2 = yield req('distance', `Specify second chamfer distance for rectangles <${f(c1)}>`, { default: c1 });
        if (typeof c2 !== 'number' || c2 < 0) return;
        S.rectChamfer = [c1, c2]; S.rectFillet = 0;   // as in AutoCAD, one corner style at a time
        api.log(modeText() ? `Rectangle modes: ${modeText()}` : 'Rectangle corners: square');
        continue;
      }
      if (opt(a) === 'Fillet') {
        const r = yield req('distance', `Specify fillet radius for rectangles <${f(S.rectFillet || 0)}>`, { default: S.rectFillet || 0 });
        if (typeof r !== 'number' || r < 0) return;
        S.rectFillet = r; S.rectChamfer = null;
        api.log(modeText() ? `Rectangle modes: ${modeText()}` : 'Rectangle corners: square');
        continue;
      }
      break;
    }
    if (!isPt(a)) return;
    const shape = (b) => rectPline(a, b, modeOf()) || rectPline(a, b, null);
    api.preview = (c) => (Math.abs(c.x - a.x) > 1e-9 && Math.abs(c.y - a.y) > 1e-9 ? [shape(c)] : []);
    let b = yield req('point', 'Specify other corner point', { base: a, options: ['Dimensions'] });
    if (opt(b) === 'Dimensions') {
      const w = yield req('distance', 'Specify length for rectangles', { base: a });
      if (typeof w !== 'number') return;
      const h = yield req('distance', 'Specify width for rectangles', { base: a });
      if (typeof h !== 'number') return;
      api.preview = (c) => [shape(P(a.x + (c.x >= a.x ? w : -w), a.y + (c.y >= a.y ? h : -h)))];
      const s2 = yield req('point', 'Specify other corner point (side)', { base: a });
      if (!isPt(s2)) return;
      b = P(a.x + (s2.x >= a.x ? w : -w), a.y + (s2.y >= a.y ? h : -h));
    }
    if (!isPt(b) || Math.abs(b.x - a.x) <= 1e-9 || Math.abs(b.y - a.y) <= 1e-9) return;
    const m = modeOf(), e = rectPline(a, b, m);
    if (m && !e) api.log(`The rectangle is too small for ${modeText()}: drawn with square corners.`);
    api.add(e || rectPline(a, b, null));
  }

  /* ---- Circles tangent to objects (Tan Tan Radius, Tan Tan Tan). A tangent object is an infinite
     line { k: 'line', n, d } (n·p = d, n unit) or a circle { k: 'circ', c, r } (arcs count as their circle).
     Each tangency is an equation in the centre (x, y) and radius R, written as
       q·(x² + y² − R²) + lx·x + ly·y + lR·R + k = 0
     line: n·p − d = s·R;  circle: |p − c|² = (r + s·R)²  (s = ±1: either side / outside or inside). */
  function tanObj(api, r) {
    let e = r && r.id != null ? api.get(r.id) : null;
    if (!e || !r.pt) return null;
    if (e.type === 'pline') {
      let best = null, bd = Infinity;
      for (const q of Ent.explode(e)) { const d = Ent.hitDist(q, r.pt); if (d < bd) { bd = d; best = q; } }
      e = best;
    }
    if (!e) return null;
    const pick = P(r.pt.x, r.pt.y);
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2), L = G.dist(a, b);
      if (L < 1e-12) return null;
      const n = P(-(b.y - a.y) / L, (b.x - a.x) / L);
      return { k: 'line', n, d: n.x * a.x + n.y * a.y, pick };
    }
    if (e.type === 'circle' || e.type === 'arc') return { k: 'circ', c: P(e.cx, e.cy), r: e.r, pick };
    return null;
  }
  const tanEq = (o, s) => (o.k === 'line'
    ? { q: 0, l: [o.n.x, o.n.y, -s], k: -o.d }
    : { q: 1, l: [-2 * o.c.x, -2 * o.c.y, -2 * o.r * s], k: o.c.x * o.c.x + o.c.y * o.c.y - o.r * o.r });
  function solveLin(A, b) {   // 2x2 or 3x3 by Cramer's rule
    const n = A.length;
    const det = (M) => (n === 2 ? M[0][0] * M[1][1] - M[0][1] * M[1][0]
      : M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]));
    const D = det(A);
    const sc = Math.max(1e-300, ...A.flat().map(Math.abs));
    if (Math.abs(D) < 1e-12 * sc ** n) return null;
    return A.map((_, j) => det(A.map((row, i) => row.map((v, k) => (k === j ? b[i] : v)))) / D);
  }
  /* solutions u = [x, y] (R fixed) or [x, y, R] of the tangency equations */
  function solveTan(eqs, Rfix) {
    const n = Rfix == null ? 3 : 2;
    const E = eqs.map((e) => (n === 3 ? e : { q: e.q, l: [e.l[0], e.l[1]], k: e.k + e.l[2] * Rfix - e.q * Rfix * Rfix }));
    const Qd = n === 3 ? [1, 1, -1] : [1, 1];
    const quad = E.filter((e) => e.q), lin = E.filter((e) => !e.q).map((e) => ({ l: e.l, k: e.k }));
    const base = quad[0];
    for (const o of quad.slice(1)) lin.push({ l: o.l.map((v, i) => v - base.l[i]), k: o.k - base.k });
    if (!base) { const u = solveLin(lin.map((e) => e.l), lin.map((e) => -e.k)); return u ? [u] : []; }
    let P0, D;
    if (n === 2) {
      const [l0, l1] = lin[0].l, ll = l0 * l0 + l1 * l1;
      if (ll < 1e-24) return [];
      P0 = [-lin[0].k * l0 / ll, -lin[0].k * l1 / ll]; D = [-l1, l0];
    } else {
      const [a, b] = [lin[0].l, lin[1].l];
      D = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      P0 = solveLin([a, b, D], [-lin[0].k, -lin[1].k, 0]);
      if (!P0) return [];
    }
    const dotQ = (x, y) => x.reduce((m, v, i) => m + Qd[i] * v * y[i], 0), dot = (x, y) => x.reduce((m, v, i) => m + v * y[i], 0);
    const A = dotQ(D, D), B = 2 * dotQ(P0, D) + dot(base.l, D), C = dotQ(P0, P0) + dot(base.l, P0) + base.k;
    let ts;
    if (Math.abs(A) < 1e-12 * (Math.abs(B) + Math.abs(C) + 1e-300)) ts = Math.abs(B) > 1e-300 ? [-C / B] : [];
    else { const disc = B * B - 4 * A * C; if (disc < -1e-9 * (B * B + Math.abs(4 * A * C))) return []; const sq = Math.sqrt(Math.max(0, disc)); ts = [(-B + sq) / (2 * A), (-B - sq) / (2 * A)]; }
    return ts.map((t) => P0.map((v, i) => v + t * D[i]));
  }
  function tanPoint(o, p, R) {
    if (o.k === 'line') { const e = o.n.x * p.x + o.n.y * p.y - o.d; return P(p.x - e * o.n.x, p.y - e * o.n.y); }
    const d = G.dist(p, o.c);
    if (d < 1e-12) return null;
    const u = P((p.x - o.c.x) / d, (p.y - o.c.y) / d);
    const inner = R > o.r && Math.abs(d - (R - o.r)) < Math.abs(d - (o.r + R));
    return inner ? P(o.c.x - u.x * o.r, o.c.y - u.y * o.r) : P(o.c.x + u.x * o.r, o.c.y + u.y * o.r);
  }
  /* the tangent circle nearest the picked points (as AutoCAD does), or null */
  function tangentCircle(objs, Rfix) {
    let best = null, bs = Infinity;
    const N = objs.length;
    for (let m = 0; m < (1 << N); m++) {
      const eqs = objs.map((o, i) => tanEq(o, (m >> i) & 1 ? -1 : 1));
      for (const u of solveTan(eqs, Rfix)) {
        const p = P(u[0], u[1]), R = Rfix == null ? u[2] : Rfix;
        if (!(R > 1e-9) || !isFinite(p.x) || !isFinite(p.y)) continue;
        let score = 0, okTan = true;
        for (const o of objs) {
          const err = o.k === 'line' ? Math.abs(Math.abs(o.n.x * p.x + o.n.y * p.y - o.d) - R) : Math.min(Math.abs(G.dist(p, o.c) - (o.r + R)), Math.abs(G.dist(p, o.c) - Math.abs(o.r - R)));
          const tp = tanPoint(o, p, R);
          if (err > 1e-6 * (1 + R + Math.abs(p.x) + Math.abs(p.y)) || !tp) { okTan = false; break; }
          score += G.dist(tp, o.pick);
        }
        if (okTan && score < bs) { bs = score; best = { c: p, r: R }; }
      }
    }
    return best;
  }
  const TANGENTABLE = ['line', 'circle', 'arc', 'pline'];
  function* tanPicks(api, n, words, preview) {
    const objs = [];
    // nothing to be tangent to: say so, instead of a bare "No object found there." at every click
    const there = api.visibleEntities ? api.visibleEntities().filter((e) => TANGENTABLE.includes(e.type)).length : n;
    if (there < 1) { api.log(`Tangent circles touch existing lines, circles, arcs or polylines: draw ${n === 3 ? 'three' : 'two'} of them first.`); return null; }
    api.log(`Click ${n === 3 ? 'three' : 'two'} lines, circles or arcs (near the side the circle should touch).`, 'muted');
    while (objs.length < n) {
      if (preview && objs.length === n - 1) api.preview = (c) => { const h = api.pickAt ? api.pickAt(c, false) : null; const o = h != null ? tanObj(api, { id: h, pt: c }) : null; const t = o && tangentCircle([...objs, o]); return t ? [{ type: 'circle', cx: t.c.x, cy: t.c.y, r: t.r }] : []; };
      const r = yield req('entity', `Specify point on object for ${words[objs.length]} tangent of circle`);
      api.preview = null;
      if (!r || r.id == null) return null;
      const o = tanObj(api, r);
      if (!o) { api.log('Select a line, circle, arc or polyline.'); continue; }
      objs.push(o);
    }
    return objs;
  }

  function* CIRCLE(api, preset) {
    const PRE = { '2P': '2P', '3P': '3P', TTR: 'Ttr (tan tan radius)', TTT: 'TTT (tan tan tan)' };
    const r0 = PRE[preset] ? { option: PRE[preset] } : yield req('point', 'Specify center point for circle or [3P/2P/Ttr (tan tan radius)/TTT (tan tan tan)]', { options: ['3P', '2P', 'Ttr (tan tan radius)', 'TTT (tan tan tan)'] });
    if (r0 == null) return;
    if (opt(r0) === 'Ttr (tan tan radius)' || opt(r0) === 'TTT (tan tan tan)') {
      const ttt = opt(r0) === 'TTT (tan tan tan)';
      const objs = yield* tanPicks(api, ttt ? 3 : 2, ['first', 'second', 'third'], ttt);
      if (!objs) return;
      let R = null;
      if (!ttt) {
        R = yield req('distance', `Specify radius of circle${api.S.lastRadius ? ` <${+api.S.lastRadius.toFixed(4)}>` : ''}`, { default: api.S.lastRadius });
        if (!(typeof R === 'number' && R > 0)) return;
      }
      const t = tangentCircle(objs, R);
      if (!t) { api.log('Circle does not exist.'); return; }
      api.S.lastRadius = t.r;
      api.add({ type: 'circle', cx: t.c.x, cy: t.c.y, r: t.r });
      if (ttt) api.log(`Circle radius ${+t.r.toFixed(4)}.`);
      return;
    }
    if (opt(r0) === '2P') {
      const a = yield req('point', 'Specify first end point of diameter');
      if (!isPt(a)) return;
      api.preview = (c) => [{ type: 'circle', cx: (a.x + c.x) / 2, cy: (a.y + c.y) / 2, r: G.dist(a, c) / 2 }];
      const b = yield req('point', 'Specify second end point of diameter', { base: a });
      if (isPt(b) && G.dist(a, b) > 1e-9) api.add({ type: 'circle', cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, r: G.dist(a, b) / 2 });
      return;
    }
    if (opt(r0) === '3P') {
      const a = yield req('point', 'Specify first point on circle');
      if (!isPt(a)) return;
      api.preview = (c) => [{ type: 'line', x1: a.x, y1: a.y, x2: c.x, y2: c.y }];
      const b = yield req('point', 'Specify second point on circle', { base: a });
      if (!isPt(b)) return;
      api.preview = (c) => { const cc = G.circum(a, b, c); return cc ? [{ type: 'circle', cx: cc.x, cy: cc.y, r: G.dist(cc, a) }] : []; };
      const c = yield req('point', 'Specify third point on circle', { base: b });
      if (!isPt(c)) return;
      const cc = G.circum(a, b, c);
      if (cc) api.add({ type: 'circle', cx: cc.x, cy: cc.y, r: G.dist(cc, a) });
      else api.log('Points are collinear.');
      return;
    }
    const c = r0;
    api.preview = (p) => [{ type: 'circle', cx: c.x, cy: c.y, r: G.dist(c, p) }];
    let r = preset === 'D' ? { option: 'Diameter' } : yield req('distance', 'Specify radius of circle', { base: c, options: ['Diameter'], default: api.S.lastRadius });
    if (opt(r) === 'Diameter') {
      api.preview = (p) => [{ type: 'circle', cx: c.x, cy: c.y, r: G.dist(c, p) / 2 }];
      r = yield req('distance', 'Specify diameter of circle', { base: c });
      if (typeof r === 'number') r /= 2;
    }
    if (typeof r === 'number' && r > 0) { api.S.lastRadius = r; api.add({ type: 'circle', cx: c.x, cy: c.y, r }); }
  }

  /* ---- Arcs (every AutoCAD way of drawing one). All return {c, r, a1, a2, ccw} with the arc
     counter-clockwise from a1 to a2; ccw tells whether it was drawn from start to end that way. */
  const ArcG = (() => {
    const N = G.normAng;
    const out = (c, r, from, to, ccw) => (r > 1e-9 && isFinite(r) ? { c, r, a1: N(ccw ? from : to), a2: N(ccw ? to : from), ccw } : null);
    // start, centre, end: counter-clockwise from the start; the end only sets the angle
    const cse = (c, s, e) => out(c, G.dist(c, s), G.angle(c, s), G.angle(c, e), true);
    // start, centre, included angle (degrees; negative = clockwise)
    const csa = (c, s, deg) => {
      const t = G.rad(deg), a = G.angle(c, s);
      if (Math.abs(t) < 1e-12) return null;
      return t > 0 ? out(c, G.dist(c, s), a, a + t, true) : out(c, G.dist(c, s), a, a + t, false);
    };
    // start, centre, chord length (negative = the large arc); counter-clockwise
    const csl = (c, s, L) => {
      const r = G.dist(c, s);
      if (!(Math.abs(L) > 1e-12) || Math.abs(L) > 2 * r + 1e-9) return null;
      let t = 2 * Math.asin(Math.min(1, Math.abs(L) / (2 * r)));
      if (L < 0) t = G.TAU - t;
      const a = G.angle(c, s);
      return out(c, r, a, a + t, true);
    };
    const chord = (s, e) => { const d = G.dist(s, e); return d > 1e-12 ? { d, m: P((s.x + e.x) / 2, (s.y + e.y) / 2), n: P(-(e.y - s.y) / d, (e.x - s.x) / d) } : null; };
    // start, end, included angle (degrees; positive = counter-clockwise from the start)
    const sea = (s, e, deg) => {
      const t = G.rad(deg);
      if (Math.abs(t) < 1e-9 || Math.abs(t) >= G.TAU - 1e-9) return null;
      if (t < 0) { const a = sea(e, s, -deg); return a && { ...a, ccw: false }; }
      const k = chord(s, e);
      if (!k) return null;
      const h = (k.d / 2) / Math.tan(t / 2), c = P(k.m.x + k.n.x * h, k.m.y + k.n.y * h);
      return out(c, G.dist(c, s), G.angle(c, s), G.angle(c, e), true);
    };
    // start, end, radius: counter-clockwise from the start; positive = small arc, negative = large arc
    const ser = (s, e, R) => {
      const k = chord(s, e);
      if (!k || !(Math.abs(R) >= k.d / 2 - 1e-9)) return null;
      const h = Math.sqrt(Math.max(0, R * R - k.d * k.d / 4)) * (R > 0 ? 1 : -1), c = P(k.m.x + k.n.x * h, k.m.y + k.n.y * h);
      return out(c, G.dist(c, s), G.angle(c, s), G.angle(c, e), true);
    };
    // start, end, tangent direction at the start (radians)
    const sed = (s, e, dir) => {
      const nT = P(-Math.sin(dir), Math.cos(dir)), v = P(e.x - s.x, e.y - s.y), dn = v.x * nT.x + v.y * nT.y;
      if (Math.abs(dn) < 1e-12) return null;
      const k = (v.x * v.x + v.y * v.y) / (2 * dn), c = P(s.x + nT.x * k, s.y + nT.y * k);
      return out(c, Math.abs(k), G.angle(c, s), G.angle(c, e), k > 0);
    };
    // start, end and a point the arc passes through
    const sep = (s, e, p) => {
      const g = G.arc3(s, p, e);
      if (!g) return null;
      const ccw = (p.x - s.x) * (e.y - p.y) - (p.y - s.y) * (e.x - p.x) > 0;
      return { c: g.c, r: g.r, a1: g.a1, a2: g.a2, ccw };
    };
    // the end of an arc drawn this way, and the direction of travel there
    const endOf = (g) => {
      const a = g.ccw ? g.a2 : g.a1;
      return { p: G.polar(g.c, a, g.r), t: a + (g.ccw ? 1 : -1) * Math.PI / 2 };
    };
    return { cse, csa, csl, sea, ser, sed, sep, endOf };
  })();

  function* ARC(api, preset) {
    const ent = (g) => (g ? { type: 'arc', cx: g.c.x, cy: g.c.y, r: g.r, a1: g.a1, a2: g.a2 } : null);
    const show = (f) => { api.preview = (p) => { const e = ent(f(p)); return e ? [e] : []; }; };
    const add = (g, what) => {
      if (!g) { api.log(what || 'Those points do not make an arc.'); return; }
      api.add(ent(g));
      const end = ArcG.endOf(g);
      api.S.arcEnd = { x: end.p.x, y: end.p.y, t: end.t };
    };
    // Continue: from the end of the last line or arc, along its direction
    const lastEnd = () => {
      const all = api.allEntities ? api.allEntities() : [];
      for (let i = all.length - 1; i >= 0; i--) {
        const e = all[i];
        if (e.type === 'line') return { p: P(e.x2, e.y2), t: Math.atan2(e.y2 - e.y1, e.x2 - e.x1) };
        if (e.type === 'arc') {
          const k = api.S.arcEnd, ends = [[e.a2, 1], [e.a1, -1]].map(([a, sg]) => ({ p: G.polar(P(e.cx, e.cy), a, e.r), t: a + sg * Math.PI / 2 }));
          if (k) { const m = ends.find((q) => G.dist(q.p, k) < 1e-6 * Math.max(1, e.r)); if (m) return { p: m.p, t: k.t }; }
          return ends[0];
        }
      }
      return null;
    };
    const ang = (prompt, base) => req('angle', prompt, { base });
    const P0 = preset ? String(preset).toUpperCase() : '';

    // ---- Center first: Center, Start, End / Angle / Length
    let r0;
    if (P0 === 'CONT') r0 = { option: 'Continue' };
    else if (/^C/.test(P0)) r0 = { option: 'Center' };
    else {
      const cont = lastEnd();
      r0 = yield req('point', `Specify start point of arc or [Center${cont ? '/Continue' : ''}]`, { options: cont ? ['Center', 'Continue'] : ['Center'], default: cont ? { option: 'Continue' } : undefined });
    }
    if (r0 == null) return;
    if (opt(r0) === 'Continue') {
      const k = lastEnd();
      if (!k) { api.log('Draw a line or an arc first: Continue starts at its end.'); return; }
      show((p) => ArcG.sed(k.p, p, k.t));
      const e = yield req('point', 'Specify end point of arc (tangent to the last line or arc)', { base: k.p });
      if (isPt(e)) add(ArcG.sed(k.p, e, k.t));
      return;
    }
    if (opt(r0) === 'Center') {
      const c = yield req('point', 'Specify center point of arc');
      if (!isPt(c)) return;
      api.preview = (p) => [{ type: 'line', x1: c.x, y1: c.y, x2: p.x, y2: p.y }];
      const s = yield req('point', 'Specify start point of arc', { base: c });
      if (!isPt(s) || G.dist(c, s) < 1e-9) return;
      yield* centreStart(c, s, P0 === 'CSA' ? 'Angle' : P0 === 'CSL' ? 'chord Length' : null);
      return;
    }
    const s = r0;
    if (!isPt(s)) return;

    // ---- Start first: second point (3-point arc), Center, or End
    let r1;
    if (/^SC/.test(P0)) r1 = { option: 'Center' };
    else if (/^SE/.test(P0)) r1 = { option: 'End' };
    else {
      api.preview = (p) => [{ type: 'line', x1: s.x, y1: s.y, x2: p.x, y2: p.y }];
      r1 = yield req('point', 'Specify second point of arc or [Center/End]', { base: s, options: ['Center', 'End'] });
    }
    if (r1 == null) return;
    if (opt(r1) === 'Center') {
      api.preview = (p) => [{ type: 'line', x1: s.x, y1: s.y, x2: p.x, y2: p.y }];
      const c = yield req('point', 'Specify center point of arc', { base: s });
      if (!isPt(c) || G.dist(c, s) < 1e-9) return;
      yield* centreStart(c, s, P0 === 'SCA' ? 'Angle' : P0 === 'SCL' ? 'chord Length' : null);
      return;
    }
    if (opt(r1) === 'End') {
      api.preview = (p) => [{ type: 'line', x1: s.x, y1: s.y, x2: p.x, y2: p.y }];
      const e = yield req('point', 'Specify end point of arc', { base: s });
      if (!isPt(e) || G.dist(s, e) < 1e-9) return;
      let how = P0 === 'SEA' ? { option: 'Angle' } : P0 === 'SED' ? { option: 'Direction' } : P0 === 'SER' ? { option: 'Radius' } : null;
      if (!how) {
        // the arc follows the cursor through the point picked: start, end, and which way it bends
        show((p) => ArcG.sep(s, e, p));
        how = yield req('point', 'Specify point on arc or [Angle/Direction/Radius/Center]', { base: e, options: ['Angle', 'Direction', 'Radius', 'Center'] });
        if (how == null) return;
        if (isPt(how)) { add(ArcG.sep(s, e, how), 'The point is on the line through the start and end points.'); return; }
      }
      if (opt(how) === 'Angle') {
        show((p) => ArcG.sea(s, e, G.deg(G.normAng(G.angle(s, p)))));
        const a = yield ang('Specify included angle (counter-clockwise; negative = clockwise)', s);
        if (typeof a === 'number') add(ArcG.sea(s, e, a), 'The included angle must be between -360 and 360 and not 0.');
      } else if (opt(how) === 'Direction') {
        show((p) => ArcG.sed(s, e, G.angle(s, p)));
        const a = yield ang('Specify tangent direction for the start point of arc', s);
        if (typeof a === 'number') add(ArcG.sed(s, e, G.rad(a)), 'The direction points straight at the end point.');
      } else if (opt(how) === 'Radius') {
        show((p) => ArcG.ser(s, e, G.dist(e, p)));
        const r = yield req('distance', 'Specify radius of arc (negative = the large arc)', { base: e });
        if (typeof r === 'number') add(ArcG.ser(s, e, r), 'The radius is smaller than half the distance between the points.');
      } else if (opt(how) === 'Center') {
        show((p) => ArcG.cse(p, s, e));
        const c = yield req('point', 'Specify center point of arc', { base: s });
        if (isPt(c)) add(ArcG.cse(c, s, e));
      }
      return;
    }

    // ---- 3-point arc
    const b = r1;
    if (!isPt(b)) return;
    show((p) => ArcG.sep(s, p, b));
    const e = yield req('point', 'Specify end point of arc', { base: b });
    if (isPt(e)) add(ArcG.sep(s, e, b), 'Points are collinear.');

    // after a centre and a start point: end point, included angle or chord length
    function* centreStart(c, s, force) {
      let how = force ? { option: force } : null;
      if (!how) {
        show((p) => ArcG.cse(c, s, p));
        how = yield req('point', 'Specify end point of arc (counter-clockwise) or [Angle/chord Length]', { base: c, options: ['Angle', 'chord Length'] });
        if (how == null) return;
        if (isPt(how)) { add(ArcG.cse(c, s, how)); return; }
      }
      if (opt(how) === 'Angle') {
        show((p) => ArcG.csa(c, s, G.deg(G.normAng(G.angle(c, p) - G.angle(c, s)))));
        const a = yield ang('Specify included angle (counter-clockwise; negative = clockwise)', c);
        if (typeof a === 'number') add(ArcG.csa(c, s, a), 'The included angle must not be 0.');
      } else if (opt(how) === 'chord Length') {
        show((p) => ArcG.csl(c, s, G.dist(s, p)));
        const L = yield req('distance', 'Specify length of chord (negative = the large arc)', { base: s });
        if (typeof L === 'number') add(ArcG.csl(c, s, L), 'The chord is longer than the diameter.');
      }
    }
  }

  /* Regular polygon vertices. mode 'I' (inscribed in circle): r reaches the corners, so 2r is the size
     across corners; 'C' (circumscribed about circle): r reaches the middle of the sides, 2r is across flats.
     a = direction from the centre to a corner (I) or to the middle of a side (C). */
  const polygonPts = (c, n, r, mode, a) => {
    const rv = mode === 'C' ? r / Math.cos(Math.PI / n) : r, a0 = mode === 'C' ? a + Math.PI / n : a;
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(G.polar(c, a0 + i * G.TAU / n, rv));
    return pts;
  };
  const polygonSizes = (n, rv) => {
    const af = 2 * rv * Math.cos(Math.PI / n), ac = n % 2 ? rv * (1 + Math.cos(Math.PI / n)) : 2 * rv;
    return { af, ac, side: 2 * rv * Math.sin(Math.PI / n) };
  };

  function* POLYGON(api, preset) {
    const n = yield req('number', 'Enter number of sides', { default: api.S.polySides || 6 });
    const sides = Math.round(typeof n === 'number' ? n : 6);
    if (sides < 3 || sides > 1024) { api.log('Number of sides must be between 3 and 1024.'); return; }
    api.S.polySides = sides;
    const done = (pts) => {
      api.add({ type: 'pline', closed: true, pts });
      if (api.S.polyMark !== false) { const k = plineCentre({ pts }); addCenterMark(api, k.c, k.r); }
      const z = polygonSizes(sides, G.dist(pts[0], polygonCentre(pts)));
      const f = (x) => (+x).toFixed(api.S.precision != null ? api.S.precision : 2);
      api.log(`Polygon: ${sides} sides, across flats ${f(z.af)}, across corners ${f(z.ac)}, side ${f(z.side)}.`);
    };
    const polygonCentre = (pts) => P(pts.reduce((t, p) => t + p.x, 0) / pts.length, pts.reduce((t, p) => t + p.y, 0) / pts.length);

    // center mark (cross + lines past the corners) at the centre: on unless turned off with Mark (remembered)
    let c;
    for (;;) {
      const on = api.S.polyMark !== false;
      c = yield req('point', `Specify center of polygon or [Edge/Mark] (center mark ${on ? 'on' : 'off'})`, { options: ['Edge', 'Mark'] });
      if (opt(c) !== 'Mark') break;
      api.S.polyMark = !on;
      api.log(`Polygon center mark: ${on ? 'off' : 'on'}`);
    }
    if (c == null) return;
    if (opt(c) === 'Edge') {
      // by one side: the polygon is built on the left of the first -> second endpoint
      const a = yield req('point', 'Specify first endpoint of edge');
      if (!isPt(a)) return;
      const mkE = (b) => {
        const s = G.dist(a, b);
        if (s < 1e-9) return null;
        const pts = [a];
        let ang = G.angle(a, b);
        for (let i = 1; i < sides; i++) { pts.push(G.polar(pts[i - 1], ang, s)); ang += G.TAU / sides; }
        return pts;
      };
      api.preview = (p) => { const pts = mkE(p); return pts ? [{ type: 'pline', closed: true, pts }] : []; };
      const b = yield req('point', 'Specify second endpoint of edge', { base: a });
      const pts = isPt(b) ? mkE(b) : null;
      if (pts) done(pts);
      return;
    }
    if (!isPt(c)) return;

    let mode = /^[IC]$/i.test(preset || '') ? preset.toUpperCase() : null;
    if (!mode) {
      const INS = 'Inscribed (across corners)', CIR = 'Circumscribed (across flats)';
      const last = api.S.polyMode === 'C' ? CIR : INS;
      const r = yield req('keyword', `Enter an option [${INS}/${CIR}] <${last === INS ? 'I' : 'C'}>`, { options: [INS, CIR], default: { option: last } });
      if (r == null) return;
      mode = opt(r) === CIR ? 'C' : 'I';
    }
    api.S.polyMode = mode;
    const SIZE = mode === 'C' ? 'Size across flats' : 'Size across corners';
    // a picked point is a corner (inscribed) or the middle of a side (circumscribed);
    // a typed radius keeps the bottom side horizontal, as in AutoCAD
    const flatBottom = -Math.PI / 2 + (mode === 'C' ? 0 : Math.PI / sides);
    const show = (scale) => { api.preview = (p) => (G.dist(c, p) > 1e-9 ? [{ type: 'pline', closed: true, pts: polygonPts(c, sides, G.dist(c, p) * scale, mode, G.angle(c, p)) }] : []); };
    // a typed value (marked .typed) gives the size with the bottom side flat; a click gives the size and the turn
    const make = (q, scale) => {
      const rr = G.dist(c, q) * scale;
      if (rr > 1e-9) done(polygonPts(c, sides, rr, mode, q.typed ? flatBottom : G.angle(c, q)));
    };
    show(1);
    const r = yield req('point', `Specify radius of circle or [${SIZE}]`, { base: c, options: [SIZE] });
    if (opt(r) === SIZE) {
      // the full size (typed): the diameter of the circle through the corners / touching the sides;
      // a click still marks a corner / the middle of a side
      show(1);
      const d = yield req('point', `Specify ${SIZE.toLowerCase()} (diameter of the circle ${mode === 'C' ? 'touching the sides' : 'through the corners'})`, { base: c });
      if (isPt(d)) make(d, d.typed ? 0.5 : 1);
      return;
    }
    if (isPt(r)) make(r, 1);
  }

  function* ELLIPSE(api) {
    const c = yield req('point', 'Specify center of ellipse');
    if (!isPt(c)) return;
    api.preview = (p) => [{ type: 'line', x1: c.x, y1: c.y, x2: p.x, y2: p.y }];
    const a = yield req('point', 'Specify endpoint of first axis', { base: c });
    if (!isPt(a)) return;
    const ra = G.dist(c, a), rot = G.angle(c, a);
    const mk = (rb) => ({ type: 'ellipse', cx: c.x, cy: c.y, ra, rb: Math.max(rb, 1e-9), rot });
    api.preview = (p) => [mk(G.dist(c, p))];
    const rb = yield req('distance', 'Specify distance to other axis', { base: c });
    if (typeof rb === 'number' && rb > 0 && ra > 0) api.add(mk(rb));
  }

  function* TEXT(api) {
    const p = yield req('point', 'Specify start point of text');
    if (!isPt(p)) return;
    const h = yield req('distance', `Specify height <${Ent.fmt(api.S.textHeight)}>`, { base: p, default: api.S.textHeight });
    if (typeof h !== 'number' || h <= 0) return;
    api.S.textHeight = h;
    const a = yield req('angle', 'Specify rotation angle of text <0>', { base: p, default: 0 });
    if (typeof a !== 'number') return;
    api.preview = null;
    const s = yield req('string', 'Enter text');
    if (s) {
      const clean = String(s).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±');
      api.add({ type: 'text', x: p.x, y: p.y, h, rot: G.rad(a), text: clean, align: 'left', style: api.S.textStyle });
    }
  }

  /* the two extension line origins of an object picked for DIMLINEAR / DIMALIGNED, like AutoCAD:
     line / arc: its end points (a polyline: the segment picked); circle: the ends of the diameter
     through the picked point */
  function dimObjectEnds(e, pt) {
    if (!e) return null;
    if (e.type === 'pline') {
      let best = null, bd = Infinity;
      for (const q of Ent.explode(e)) { const d = Ent.hitDist(q, pt); if (d < bd) { bd = d; best = q; } }
      return dimObjectEnds(best, pt);
    }
    if (e.type === 'line') return [P(e.x1, e.y1), P(e.x2, e.y2)];
    if (e.type === 'arc') { const c = P(e.cx, e.cy); return [G.polar(c, e.a1, e.r), G.polar(c, e.a2, e.r)]; }
    if (e.type === 'circle') {
      const c = P(e.cx, e.cy), d = G.dist(c, pt), u = d > 1e-9 ? P((pt.x - c.x) / d, (pt.y - c.y) / d) : P(1, 0);
      return [P(c.x + u.x * e.r, c.y + u.y * e.r), P(c.x - u.x * e.r, c.y - u.y * e.r)];
    }
    return null;
  }

  function* dimCommand(api, linear) {
    let a, b;
    const first = yield req('point', 'Specify first extension line origin or <select object>', { default: { option: 'select' } });
    if (first == null) return;
    if (opt(first) === 'select') {
      // Enter: pick the object to dimension; its ends become the extension line origins
      for (;;) {
        const r = yield req('entity', 'Select object to dimension');
        if (!r || r.id == null) return;
        const ends = dimObjectEnds(api.get(r.id), r.pt);
        if (!ends) { api.log('Select a line, arc, circle or polyline.'); continue; }
        [a, b] = ends;
        break;
      }
      if (G.dist(a, b) < 1e-9) { api.log('The object has no length to dimension.'); return; }
    } else {
      if (!isPt(first)) return;
      a = first;
      api.preview = (c) => [{ type: 'line', x1: a.x, y1: a.y, x2: c.x, y2: c.y }];
      b = yield req('point', 'Specify second extension line origin', { base: a });
      if (!isPt(b) || G.dist(a, b) < 1e-9) return;
    }
    // linear: horizontal or vertical follows the mouse (above / below the object = horizontal,
    // left / right of it = vertical) until Horizontal, Vertical or Rotated fixes it
    let fix = null, over = null;
    const rotFor = (c) => {
      if (!linear) return null;
      if (fix != null) return fix;
      const dx = Math.max(0, Math.min(a.x, b.x) - c.x, c.x - Math.max(a.x, b.x));
      const dy = Math.max(0, Math.min(a.y, b.y) - c.y, c.y - Math.max(a.y, b.y));
      return dy >= dx ? 0 : Math.PI / 2;
    };
    const mk = (c) => ({ type: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: c.x, oy: c.y, rot: rotFor(c), ...(over ? { text: over } : {}), dimstyle: api.S.dimStyle });
    const options = linear ? ['Text', 'Horizontal', 'Vertical', 'Rotated'] : ['Text'];
    for (;;) {
      api.preview = (c) => [mk(c)];
      const o = yield req('point', `Specify dimension line location or [${options.join('/')}]`, { base: b, options });
      const op = opt(o);
      if (op === 'Horizontal') { fix = 0; continue; }
      if (op === 'Vertical') { fix = Math.PI / 2; continue; }
      if (op === 'Rotated') {
        const ang = yield req('angle', 'Specify angle of dimension line <0>', { base: a, default: 0 });
        if (typeof ang === 'number') fix = G.rad(ang);
        continue;
      }
      if (op === 'Text') {
        const t = yield req('string', 'Enter dimension text <measured value>');
        over = t ? String(t) : null;
        continue;
      }
      if (isPt(o)) api.add(mk(o));
      return;
    }
  }
  function* DIMLINEAR(api) { yield* dimCommand(api, true); }
  function* DIMALIGNED(api) { yield* dimCommand(api, false); }

  /* ------------------------------------------------ Modify ------------------------------------------------ */
  function* selectObjects(api, prompt = 'Select objects') {
    const ids = yield req('select', prompt);
    if (!ids || !ids.length) { api.log('Nothing selected.'); return null; }
    const editable = ids.filter((id) => api.editable(id));
    if (editable.length < ids.length) api.log(`${ids.length - editable.length} object(s) on locked layers were ignored.`);
    return editable.length ? editable : null;
  }

  function* transformCommand(api, name, prompts) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) return;
    const orig = ids.map((id) => api.get(id));
    const res = yield* prompts(base, orig);
    if (!res) return;
    ids.forEach((id) => api.replace(id, Ent.transform(api.get(id), res)));
    api.log(`${ids.length} object(s) ${name}.`);
  }

  function* MOVE(api) {
    yield* transformCommand(api, 'moved', function* (base, orig) {
      api.preview = (c) => orig.map((e) => Ent.transform(e, G.mTranslate(c.x - base.x, c.y - base.y)));
      const p = yield req('point', 'Specify second point of displacement or <use first point as displacement>', { base });
      return isPt(p) ? G.mTranslate(p.x - base.x, p.y - base.y) : null;
    });
  }

  function* COPY(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) return;
    const orig = ids.map((id) => api.get(id));
    let n = 0;
    for (;;) {
      api.preview = (c) => orig.map((e) => Ent.transform(e, G.mTranslate(c.x - base.x, c.y - base.y)));
      const p = yield req('point', 'Specify second point of displacement or <exit>', { base });
      if (!isPt(p)) break;
      orig.forEach((e) => { const t = Ent.transform(e, G.mTranslate(p.x - base.x, p.y - base.y)); delete t.id; api.add(t); });
      n++;
    }
    if (n) api.log(`${n * ids.length} object(s) copied.`);
  }

  function* ROTATE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) return;
    const orig = ids.map((id) => api.get(id));
    let copy = false, refAng = 0;
    for (;;) {
      api.preview = (c) => orig.map((e) => Ent.transform(e, G.mRotate(base, G.angle(base, c) - refAng)));
      const a = yield req('angle', `Specify rotation angle${copy ? ' (copy)' : ''}`, { base, options: ['Copy', 'Reference'] });
      if (opt(a) === 'Copy') { copy = !copy; api.log(copy ? 'Rotating a copy of the selected objects.' : 'Copy off.'); continue; }
      if (opt(a) === 'Reference') {
        const r1 = yield req('angle', 'Specify the reference angle <0>', { default: 0 });
        if (typeof r1 !== 'number') return;
        refAng = G.rad(r1);
        const n = yield req('angle', 'Specify the new angle', { base });
        if (typeof n !== 'number') return;
        apply(G.mRotate(base, G.rad(n) - refAng));
        return;
      }
      if (typeof a !== 'number') return;
      apply(G.mRotate(base, G.rad(a) - refAng));
      return;
    }
    function apply(m) {
      orig.forEach((e) => { const t = Ent.transform(e, m); if (copy) { delete t.id; api.add(t); } else api.replace(e.id, t); });
      api.log(`${ids.length} object(s) ${copy ? 'copied and ' : ''}rotated.`);
    }
  }

  function* SCALE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) return;
    const orig = ids.map((id) => api.get(id));
    let copy = false;
    const apply = (s) => {
      orig.forEach((e) => { const t = Ent.transform(e, G.mScale(base, s)); if (copy) { delete t.id; api.add(t); } else api.replace(e.id, t); });
      api.log(`${ids.length} object(s) ${copy ? 'copied and ' : ''}scaled by ${Ent.fmt(s)}.`);
    };
    for (;;) {
      api.preview = (c) => { const s = G.dist(base, c); return s > 1e-9 ? orig.map((e) => Ent.transform(e, G.mScale(base, s))) : []; };
      const s = yield req('distance', `Specify scale factor${copy ? ' (copy)' : ''}`, { base, options: ['Copy', 'Reference'] });
      if (opt(s) === 'Copy') { copy = !copy; continue; }
      if (opt(s) === 'Reference') {
        const r1 = yield req('distance', 'Specify reference length <1>', { default: 1 });
        if (typeof r1 !== 'number' || r1 <= 0) return;
        api.preview = (c) => { const k = G.dist(base, c) / r1; return k > 1e-9 ? orig.map((e) => Ent.transform(e, G.mScale(base, k))) : []; };
        const n = yield req('distance', 'Specify new length', { base });
        if (typeof n !== 'number' || n <= 0) return;
        apply(n / r1);
        return;
      }
      if (typeof s !== 'number' || s <= 0) return;
      apply(s);
      return;
    }
  }

  function* MIRROR(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const a = yield req('point', 'Specify first point of mirror line');
    if (!isPt(a)) return;
    const orig = ids.map((id) => api.get(id));
    api.preview = (c) => (G.dist(a, c) > 1e-9 ? orig.map((e) => Ent.transform(e, G.mMirror(a, c))) : []);
    const b = yield req('point', 'Specify second point of mirror line', { base: a });
    if (!isPt(b) || G.dist(a, b) < 1e-9) return;
    const m = G.mMirror(a, b);
    api.preview = () => orig.map((e) => Ent.transform(e, m));
    const k = yield req('keyword', 'Erase source objects? <No>', { options: ['Yes', 'No'] });
    const erase = opt(k) === 'Yes';
    orig.forEach((e) => { const t = Ent.transform(e, m); if (erase) api.replace(e.id, t); else { delete t.id; api.add(t); } });
  }

  function* ERASE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    ids.forEach((id) => api.remove(id));
    api.log(`${ids.length} object(s) erased.`);
  }

  function* OFFSET(api) {
    const d = yield req('distance', `Specify offset distance <${Ent.fmt(api.S.offsetDist)}>`, { default: api.S.offsetDist });
    if (typeof d !== 'number' || d <= 0) return;
    api.S.offsetDist = d;
    for (;;) {
      api.preview = null;
      const r = yield req('entity', 'Select object to offset or <exit>');
      if (!r || !r.id) return;
      const e = api.get(r.id);
      if (!['line', 'circle', 'arc', 'pline'].includes(e.type)) { api.log('Cannot offset that object.'); continue; }
      api.highlight = [e.id];
      api.preview = (c) => { const t = Ent.offset(e, d, c); return t ? [t] : []; };
      const side = yield req('point', 'Specify point on side to offset');
      api.highlight = [];
      if (!isPt(side)) return;
      const t = Ent.offset(e, d, side);
      if (t) api.add(t); else api.log('Offset not possible.');
    }
  }

  /* Trim / Extend helpers */
  function cuttingPrims(api, ids, excludeId) {
    const src = ids && ids.length ? ids.map((id) => api.get(id)) : api.visibleEntities();
    const out = [];
    for (const e of src) if (e && e.id !== excludeId) for (const pr of Ent.geomPrims(e)) out.push(pr);
    return out;
  }

  function trimEntity(e, pick, prims, allowWhole = false) {
    const eps = 1e-7;
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
      const ts = [];
      for (const pr of prims) for (const t of Ent.lineVsPrim(a, b, pr)) if (t > eps && t < 1 - eps) ts.push(t);
      if (!ts.length) return allowWhole ? [] : null;
      const tp = G.projT(pick, a, b);
      const lo = ts.reduce((m, t) => (t < tp ? Math.max(m, t) : m), 0);
      const hi = ts.reduce((m, t) => (t > tp ? Math.min(m, t) : m), 1);
      const out = [];
      const piece = (t1, t2) => { const p1 = G.lerp(a, b, t1), p2 = G.lerp(a, b, t2); out.push({ ...e, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }); };
      if (lo > eps) piece(0, lo);
      if (hi < 1 - eps) piece(hi, 1);
      return out;
    }
    if (e.type === 'circle') {
      const c = P(e.cx, e.cy);
      const angs = [];
      for (const pr of prims) for (const p of Ent.circleVsPrim(c, e.r, pr)) angs.push(G.normAng(G.angle(c, p)));
      const uniq = [...new Set(angs.map((a) => a.toFixed(9)))].map(Number).sort((x, y) => x - y);
      if (uniq.length < 2) return allowWhole ? [] : null;
      const ap = G.normAng(G.angle(c, pick));
      let lo = uniq[uniq.length - 1], hi = uniq[0];
      for (let i = 0; i < uniq.length; i++) {
        const a1 = uniq[i], a2 = uniq[(i + 1) % uniq.length];
        if (G.angInArc(ap, a1, a2)) { lo = a1; hi = a2; break; }
      }
      const { id, cx, cy, r, ...rest } = e;
      return [{ ...rest, type: 'arc', cx, cy, r, a1: hi, a2: lo }];
    }
    if (e.type === 'arc') {
      const c = P(e.cx, e.cy), span = G.arcSpan(e.a1, e.a2);
      const ss = [];
      for (const pr of prims) for (const p of Ent.circleVsPrim(c, e.r, pr)) {
        const s = G.normAng(G.angle(c, p) - e.a1);
        if (s > eps && s < span - eps) ss.push(s);
      }
      if (!ss.length) return allowWhole ? [] : null;
      const sp = G.normAng(G.angle(c, pick) - e.a1);
      const lo = ss.reduce((m, s) => (s < sp ? Math.max(m, s) : m), 0);
      const hi = ss.reduce((m, s) => (s > sp ? Math.min(m, s) : m), span);
      const out = [];
      if (lo > eps) out.push({ ...e, a2: e.a1 + lo });
      if (hi < span - eps) out.push({ ...e, a1: e.a1 + hi });
      return out;
    }
    return undefined;
  }

  function trimCutSegments(e, pick, prims, allowWhole = false) {
    const eps = 1e-7;
    const style = { _color: '#ff6b6b', _dash: [5, 3], _width: 2.5, ...(e.plane ? { plane: e.plane } : {}) };
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
      const ts = [];
      for (const pr of prims) for (const t of Ent.lineVsPrim(a, b, pr)) if (t > eps && t < 1 - eps) ts.push(t);
      if (!ts.length) return allowWhole ? [{ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...style }] : [];
      const tp = G.projT(pick, a, b);
      const lo = ts.reduce((m, t) => (t < tp ? Math.max(m, t) : m), 0), hi = ts.reduce((m, t) => (t > tp ? Math.min(m, t) : m), 1);
      const p1 = G.lerp(a, b, lo), p2 = G.lerp(a, b, hi);
      return [{ type: 'line', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ...style }];
    }
    if (e.type === 'circle' || e.type === 'arc') {
      const c = P(e.cx, e.cy);
      if (e.type === 'circle') {
        const angs = [];
        for (const pr of prims) for (const p of Ent.circleVsPrim(c, e.r, pr)) angs.push(G.normAng(G.angle(c, p)));
        const uniq = [...new Set(angs.map((a) => a.toFixed(9)))].map(Number).sort((x, y) => x - y);
        if (uniq.length < 2) return allowWhole ? [{ type: 'circle', cx: e.cx, cy: e.cy, r: e.r, ...style }] : [];
        const ap = G.normAng(G.angle(c, pick));
        for (let i = 0; i < uniq.length; i++) {
          const a1 = uniq[i], a2 = uniq[(i + 1) % uniq.length];
          if (G.angInArc(ap, a1, a2)) return [{ type: 'arc', cx: e.cx, cy: e.cy, r: e.r, a1, a2, ...style }];
        }
      } else {
        const span = G.arcSpan(e.a1, e.a2), ss = [];
        for (const pr of prims) for (const p of Ent.circleVsPrim(c, e.r, pr)) {
          const s = G.normAng(G.angle(c, p) - e.a1);
          if (s > eps && s < span - eps) ss.push(s);
        }
        if (!ss.length) return allowWhole ? [{ type: 'arc', cx: e.cx, cy: e.cy, r: e.r, a1: e.a1, a2: e.a2, ...style }] : [];
        const sp = G.normAng(G.angle(c, pick) - e.a1);
        const lo = ss.reduce((m, s) => (s < sp ? Math.max(m, s) : m), 0), hi = ss.reduce((m, s) => (s > sp ? Math.min(m, s) : m), span);
        return [{ type: 'arc', cx: e.cx, cy: e.cy, r: e.r, a1: e.a1 + lo, a2: e.a1 + hi, ...style }];
      }
    }
    return [];
  }

  /* TRIM / EXTEND by a drag: the objects a fence (open path) crosses, with the exact crossing
     point on each, in order along the fence; or one point per object inside a crossing window */
  const TRIMMABLE = ['line', 'circle', 'arc', 'pline'];
  function fenceCandidates(api, x1, y1, x2, y2) {
    return api.visibleEntities().filter((e) => {
      if (!TRIMMABLE.includes(e.type) || !api.editable(e.id)) return false;
      let b; try { b = Ent.bbox(e); } catch (x) { return false; }
      return b && !(b.x2 < x1 || b.x1 > x2 || b.y2 < y1 || b.y1 > y2);
    });
  }
  function fencePicks(api, fence) {
    const out = [];
    if (!fence || fence.length < 2) return out;
    const xs = fence.map((q) => q.x), ys = fence.map((q) => q.y);
    for (const e of fenceCandidates(api, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) {
      for (const pr of Ent.geomPrims(e)) for (let k = 1; k < fence.length; k++) {
        for (const t of Ent.lineVsPrim(fence[k - 1], fence[k], pr)) {
          if (t < -1e-9 || t > 1 + 1e-9) continue;
          const pt = G.lerp(fence[k - 1], fence[k], t);
          if (!out.some((o) => o.id === e.id && G.dist(o.pt, pt) < 1e-9)) out.push({ id: e.id, pt, s: k - 1 + t });
        }
      }
    }
    return out.sort((a, b) => a.s - b.s);
  }
  function clipSeg(a, b, R) {
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    for (const [pp, q] of [[-dx, a.x - R.x1], [dx, R.x2 - a.x], [-dy, a.y - R.y1], [dy, R.y2 - a.y]]) {
      if (Math.abs(pp) < 1e-15) { if (q < 0) return null; continue; }
      const r = q / pp;
      if (pp < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      if (t0 > t1) return null;
    }
    return [G.lerp(a, b, t0), G.lerp(a, b, t1)];
  }
  function windowPicks(api, a, b) {
    const R = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
    const mid = P((R.x1 + R.x2) / 2, (R.y1 + R.y2) / 2), out = [];
    for (const e of fenceCandidates(api, R.x1, R.y1, R.x2, R.y2)) {
      let best = null, bd = Infinity;
      for (const pr of Ent.geomPrims(e)) for (const pl of Ent.tessAll(pr)) for (let i = 1; i < pl.length; i++) {
        const c = clipSeg(pl[i - 1], pl[i], R);
        if (!c) continue;
        let m = G.lerp(c[0], c[1], 0.5);
        if (pr.k !== 'seg') m = G.polar(pr.c, G.angle(pr.c, m), pr.r);
        const d = G.dist(m, mid);
        if (d < bd) { bd = d; best = m; }
      }
      if (best) out.push({ id: e.id, pt: best });
    }
    return out;
  }
  /* the fence / window the person is dragging, as picks (for the live preview) */
  function dragPicks(api) {
    const d = api.dragFence ? api.dragFence() : null;
    if (!d) return null;
    return d.picks || (d.fence ? fencePicks(api, d.fence) : d.rect ? windowPicks(api, d.rect[0], d.rect[1]) : null);
  }
  // a fence or window from the 2D view (world points) or picks already worked out by a 3D view
  const areaPicks = (api, a) => a.picks || (a.fence ? fencePicks(api, a.fence) : windowPicks(api, a.rect[0], a.rect[1]));
  /* Fence / Crossing typed at the prompt */
  function* askFence(api) {
    const pts = [];
    let r = yield req('point', 'Specify first fence point');
    if (!isPt(r)) return null;
    pts.push(r);
    for (;;) {
      api.preview = (c) => [...pts, c].slice(1).map((q, i) => ({ type: 'line', x1: pts[i].x, y1: pts[i].y, x2: (pts[i + 1] || c).x, y2: (pts[i + 1] || c).y, _color: '#ff6b6b', _dash: [6, 4] }));
      r = yield req('point', pts.length > 1 ? 'Specify next fence point or [Undo] <done>' : 'Specify next fence point', { base: pts[pts.length - 1], options: ['Undo'] });
      if (opt(r) === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
      if (!isPt(r)) break;
      pts.push(r);
    }
    api.preview = null;
    return pts.length > 1 ? { fence: pts } : null;
  }
  function* askCrossing(api) {
    const a = yield req('point', 'Specify first corner');
    if (!isPt(a)) return null;
    api.preview = (c) => [[a.x, a.y, c.x, a.y], [c.x, a.y, c.x, c.y], [c.x, c.y, a.x, c.y], [a.x, c.y, a.x, a.y]].map(([x1, y1, x2, y2]) => ({ type: 'line', x1, y1, x2, y2, _color: '#46c86e', _dash: [5, 4] }));
    const b = yield req('point', 'Specify opposite corner');
    api.preview = null;
    return isPt(b) ? { rect: [a, b] } : null;
  }

  function* TRIM(api) {
    const ids = yield req('select', 'Select cutting edges or <select all>');
    let edgeIds = ids && ids.length ? ids.slice() : null;
    const allowWhole = !edgeIds;
    api.highlight = edgeIds || [];
    // trim one object at a point; returns the ids of what is left, or null
    const trimAt = (id, pt, quiet) => {
      let e = api.get(id);
      if (!e) return null;
      if (!api.editable(e.id)) { if (!quiet) api.log('Object is on a locked layer.'); return null; }
      let extra = [];
      if (e.type === 'pline') {
        // explode polyline, trim the picked segment
        const parts = Ent.explode(e);
        let best = 0, bd = Infinity;
        parts.forEach((q, i) => { const d = Ent.hitDist(q, pt); if (d < bd) { bd = d; best = i; } });
        extra = parts.filter((_, i) => i !== best);
        e = { ...parts[best], id: e.id };
      }
      const res = trimEntity(e, pt, cuttingPrims(api, edgeIds, id), allowWhole);
      if (res === undefined) { if (!quiet) api.log('Cannot trim that object.'); return null; }
      if (res === null) { if (!quiet) api.log('Object does not intersect a cutting edge.'); return null; }
      api.remove(id);
      const made = [...extra, ...res].map((x) => { const t = { ...x }; delete t.id; const a = api.add(t); return a && a.id; }).filter(Boolean);
      // a trimmed cutting edge stays a cutting edge: its pieces replace it
      if (edgeIds && edgeIds.includes(id)) { edgeIds = edgeIds.filter((x) => x !== id).concat(made); api.highlight = edgeIds; }
      return made;
    };
    // a fence or window: every object it crosses, one after the other (an object crossed twice is cut twice)
    const trimMany = (picks) => {
      const now = new Map();
      let n = 0;
      for (const { id, pt } of picks) {
        const cur = now.has(id) ? now.get(id) : [id];
        let best = null, bd = Infinity;
        for (const c of cur) { const e = api.get(c); if (!e) continue; const d = Ent.hitDist(e, pt); if (d < bd) { bd = d; best = c; } }
        if (best == null || bd > 1e-6 * (1 + Math.abs(pt.x) + Math.abs(pt.y))) continue;   // that part is already gone
        const made = trimAt(best, pt, true);
        if (!made) continue;
        n++;
        now.set(id, cur.filter((c) => c !== best).concat(made));
      }
      api.log(n ? `${n} segment${n > 1 ? 's' : ''} trimmed.` : 'Nothing to trim there.');
    };
    const piecesAt = (he, c, hid) => {
      if (!he) return [];
      if (he.type === 'pline') {
        const parts = Ent.explode(he);
        let best = 0, bd = Infinity;
        parts.forEach((q, i) => { const d = Ent.hitDist(q, c); if (d < bd) { bd = d; best = i; } });
        he = parts[best];
      }
      return he ? trimCutSegments(he, c, cuttingPrims(api, edgeIds, hid), allowWhole) : [];
    };
    try {
      for (;;) {
        api.preview = (c) => {
          const dp = dragPicks(api);
          if (dp) return dp.flatMap(({ id, pt }) => piecesAt(api.get(id), pt, id));
          const hid = api.pickAt ? api.pickAt(c, true) : null;
          return hid ? piecesAt(api.get(hid), c, hid) : [];
        };
        const r = yield req('entity', 'Select object to trim or drag across objects or [Fence/Crossing] <exit>', { options: ['Fence', 'Crossing'], fence: true });
        let area = r && (r.fence || r.rect || r.picks) ? r : null;
        if (opt(r) === 'Fence') area = yield* askFence(api);
        else if (opt(r) === 'Crossing') area = yield* askCrossing(api);
        else if (!r || (!r.id && !area)) break;
        if (area) { trimMany(areaPicks(api, area)); continue; }
        trimAt(r.id, r.pt, false);
      }
    } finally { api.preview = null; api.highlight = []; }
  }

  function extendLinePt(api, edgeIds, e, pt) {
    if (!e || e.type !== 'line') return null;
    const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
    const atEnd = G.projT(pt, a, b) >= 0.5;
    let best = null;
    for (const pr of cuttingPrims(api, edgeIds, e.id)) {
      for (const t of Ent.lineVsPrim(a, b, pr)) {
        if (atEnd && t > 1 + 1e-7 && (best == null || t < best)) best = t;
        if (!atEnd && t < -1e-7 && (best == null || t > best)) best = t;
      }
    }
    return best == null ? null : { atEnd, p: G.lerp(a, b, best) };
  }

  function* EXTEND(api) {
    const ids = yield req('select', 'Select boundary edges or <select all>');
    const edgeIds = ids && ids.length ? ids : null;
    api.highlight = edgeIds || [];
    try {
      for (;;) {
        const extPrev = (he, c) => {
          const ext = extendLinePt(api, edgeIds, he, c);
          if (!ext) return [];
          const q = ext.atEnd ? P(he.x2, he.y2) : P(he.x1, he.y1);
          return [{ type: 'line', x1: q.x, y1: q.y, x2: ext.p.x, y2: ext.p.y, _color: '#4fc3f7', _dash: [5, 3], _width: 2 }];
        };
        api.preview = (c) => {
          const dp = dragPicks(api);
          if (dp) return dp.flatMap(({ id, pt }) => extPrev(api.get(id), pt));
          const hid = api.pickAt ? api.pickAt(c, true) : null;
          return extPrev(hid ? api.get(hid) : null, c);
        };
        const r = yield req('entity', 'Select line to extend or drag across lines or [Fence/Crossing] <exit>', { options: ['Fence', 'Crossing'], fence: true });
        let area = r && (r.fence || r.rect || r.picks) ? r : null;
        if (opt(r) === 'Fence') area = yield* askFence(api);
        else if (opt(r) === 'Crossing') area = yield* askCrossing(api);
        else if (!r || (!r.id && !area)) break;
        if (area) {
          let n = 0;
          const picks = areaPicks(api, area);
          for (const { id, pt } of picks) {
            const e = api.get(id);
            const ext = e && api.editable(id) ? extendLinePt(api, edgeIds, e, pt) : null;
            if (!ext) continue;
            api.replace(id, ext.atEnd ? { ...e, x2: ext.p.x, y2: ext.p.y } : { ...e, x1: ext.p.x, y1: ext.p.y });
            n++;
          }
          api.log(n ? `${n} line${n > 1 ? 's' : ''} extended.` : 'Nothing to extend there.');
          continue;
        }
        if (!r.id) continue;
        const e = api.get(r.id);
        if (e.type !== 'line') { api.log('Only lines can be extended.'); continue; }
        const ext = extendLinePt(api, edgeIds, e, r.pt);
        if (!ext) { api.log('No boundary found in that direction.'); continue; }
        api.replace(e.id, ext.atEnd ? { ...e, x2: ext.p.x, y2: ext.p.y } : { ...e, x1: ext.p.x, y1: ext.p.y });
      }
    } finally { api.preview = null; api.highlight = []; }
  }

  function cornerGeom(e1, pt1, e2, pt2, R, isF) {
    const a1 = P(e1.x1, e1.y1), b1 = P(e1.x2, e1.y2), a2 = P(e2.x1, e2.y1), b2 = P(e2.x2, e2.y2);
    const X = G.llInt(a1, b1, a2, b2);
    if (!X) return { err: 'Lines are parallel.' };
    const x = X.p;
    const dirFrom = (a, b, pick) => {
      const pp = G.lerp(a, b, G.projT(pick, a, b));
      let u = G.norm(G.sub(pp, x));
      if (G.len(u) < 0.5) u = G.norm(G.sub(G.dist(a, x) > G.dist(b, x) ? a : b, x));
      const far = G.dot(G.sub(a, x), u) > G.dot(G.sub(b, x), u) ? a : b;
      return { u, far };
    };
    const s1 = dirFrom(a1, b1, pt1), s2 = dirFrom(a2, b2, pt2);
    if (R <= 1e-9) {
      return {
        l1: { x1: x.x, y1: x.y, x2: s1.far.x, y2: s1.far.y },
        l2: { x1: x.x, y1: x.y, x2: s2.far.x, y2: s2.far.y },
        join: null,
      };
    }
    const th = Math.acos(Math.max(-1, Math.min(1, G.dot(s1.u, s2.u))));
    if (th < 1e-6 || th > Math.PI - 1e-6) return { err: 'Cannot process these lines.' };
    const t = isF ? R / Math.tan(th / 2) : R;
    const T1 = G.add(x, G.mul(s1.u, t)), T2 = G.add(x, G.mul(s2.u, t));
    let join;
    if (isF) {
      const C = G.add(x, G.mul(G.norm(G.add(s1.u, s2.u)), R / Math.sin(th / 2)));
      let A1 = G.angle(C, T1), A2 = G.angle(C, T2);
      if (G.normAng(A2 - A1) > Math.PI) [A1, A2] = [A2, A1];
      join = { type: 'arc', cx: C.x, cy: C.y, r: R, a1: A1, a2: A2 };
    } else {
      join = { type: 'line', x1: T1.x, y1: T1.y, x2: T2.x, y2: T2.y };
    }
    return {
      l1: { x1: T1.x, y1: T1.y, x2: s1.far.x, y2: s1.far.y },
      l2: { x1: T2.x, y1: T2.y, x2: s2.far.x, y2: s2.far.y },
      join,
    };
  }

  function* corner(api, mode) {
    const isF = mode === 'fillet';
    const label = () => (isF ? `radius = ${Ent.fmt(api.S.filletRadius)}` : `distance = ${Ent.fmt(api.S.chamferDist)}`);
    let first;
    for (;;) {
      first = yield req('entity', `Select first line (${label()})`, { options: [isF ? 'Radius' : 'Distance'] });
      if (opt(first) === 'Radius' || opt(first) === 'Distance') {
        const r = yield req('distance', isF ? 'Specify fillet radius' : 'Specify chamfer distance', { default: isF ? api.S.filletRadius : api.S.chamferDist });
        if (typeof r === 'number' && r >= 0) { if (isF) api.S.filletRadius = r; else api.S.chamferDist = r; }
        continue;
      }
      break;
    }
    if (!first || !first.id) return;
    const e1 = api.get(first.id);
    if (e1.type !== 'line') { api.log(`${mode.toUpperCase()} works on lines.`); return; }
    const R = isF ? api.S.filletRadius : api.S.chamferDist;
    api.highlight = [e1.id];
    api.preview = (c) => {
      const hid = api.pickAt ? api.pickAt(c, true) : null;
      if (!hid || hid === e1.id) return [];
      const e2 = api.get(hid);
      if (!e2 || e2.type !== 'line') return [];
      const g = cornerGeom(e1, first.pt, e2, c, R, isF);
      if (g.err) return [];
      const out = [
        { type: 'line', ...g.l1, _color: '#6ec6ff', _dash: [4, 3] },
        { type: 'line', ...g.l2, _color: '#6ec6ff', _dash: [4, 3] },
      ];
      if (g.join) out.push({ ...g.join, _color: '#f2c66d', _width: 2 });
      return out;
    };
    const second = yield req('entity', 'Select second line');
    api.preview = null;
    api.highlight = [];
    if (!second || !second.id || second.id === e1.id) return;
    const e2 = api.get(second.id);
    if (e2.type !== 'line') { api.log(`${mode.toUpperCase()} works on lines.`); return; }
    const g = cornerGeom(e1, first.pt, e2, second.pt, R, isF);
    if (g.err) { api.log(g.err); return; }
    api.replace(e1.id, { ...e1, ...g.l1 });
    api.replace(e2.id, { ...e2, ...g.l2 });
    if (g.join) api.add({ ...g.join, layer: e1.layer });
  }
  function* FILLET(api) { yield* corner(api, 'fillet'); }
  function* CHAMFER(api) { yield* corner(api, 'chamfer'); }

  function* STRETCH(api) {
    const a = yield req('point', 'Specify first corner of crossing window', { noOrtho: true });
    if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }];
    const b = yield req('point', 'Specify opposite corner', { base: a, noOrtho: true });
    if (!isPt(b)) return;
    const rect = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
    const targets = api.visibleEntities().filter((e) => api.editable(e.id) && Ent.crossesRect(e, rect)).map((e) => Ent.clone(e));
    if (!targets.length) { api.log('Nothing found in the crossing window.'); return; }
    api.log(`${targets.length} found`);
    api.highlight = targets.map((e) => e.id);
    api.preview = null;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) { api.highlight = []; return; }
    api.preview = (c) => targets.map((e) => Ent.stretch(e, rect, c.x - base.x, c.y - base.y));
    const p = yield req('point', 'Specify second point', { base });
    api.highlight = [];
    if (!isPt(p)) return;
    targets.forEach((e) => api.replace(e.id, Ent.stretch(e, rect, p.x - base.x, p.y - base.y)));
  }

  /* ARRAY, ARRAYRECT, ARRAYPOLAR, ARRAYPATH and ARRAYEDIT are in arrays.js */

  /* ---- MATCHPROP: copy properties from one object to others ---- */
  const MP_GROUPS = [
    // [setting key, label, applies to, property keys]
    ['color', 'Color', null, ['color', 'trueColor']],
    ['layer', 'Layer', null, ['layer']],
    ['lt', 'Linetype', null, ['lt']],
    ['lw', 'Lineweight', null, ['lw', '_lwDxf']],
    ['material', 'Material (3D solids)', ['solid'], ['material']],
    ['text', 'Text (style, height, font, bold, italic, width)', ['text', 'mtext', 'attdef', 'table'],
      (type) => (type === 'table' ? ['style', 'th'] : ['style', 'h', 'font', 'bold', 'italic', 'wf'])],
    // a dimension's own overrides (set in Properties) follow with its style; the measured text override does not
    ['dim', 'Dimension / leader style and overrides', ['dim', 'leader'],
      (type) => (type === 'leader' ? ['mlstyle', 'h', 'landingDist', 'arrow', 'asz']
        : ['dimstyle', 'scale', 'h', 'tstyle', 'tad', 'asz', 'arrow', 'exo', 'exe', 'dec', 'lfac', 'prefix', 'suffix', 'tolMode', 'tolUpper', 'tolLower', 'tolFac', 'tolDec'])],
    ['hatch', 'Hatch (pattern, scale, angle, gradient)', ['hatch'], ['pattern', 'pat', 'scale', 'angle', 'grad']],
    ['anno', 'Annotative', ['text', 'mtext', 'dim', 'leader', 'hatch'], ['anno']],
  ];
  const TEXTISH = new Set(['text', 'mtext', 'attdef']);
  const mpSettings = () => {
    const S = window.WebCAD.S;
    if (!S.matchProp) S.matchProp = {};
    for (const [k] of MP_GROUPS) if (S.matchProp[k] == null) S.matchProp[k] = true;
    return S.matchProp;
  };
  const sameKind = (a, b) => a === b || (TEXTISH.has(a) && TEXTISH.has(b));
  /* a copy of dst with the chosen properties of src (null when nothing changes) */
  function matchedProps(src, dst, set) {
    const t = Ent.clone ? Ent.clone(dst) : JSON.parse(JSON.stringify(dst));
    let changed = false;
    for (const [k, , kinds, keys] of MP_GROUPS) {
      if (!set[k]) continue;
      if (kinds && !(kinds.includes(src.type) && kinds.includes(dst.type))) continue;
      if (kinds && k !== 'anno' && !sameKind(src.type, dst.type)) continue;
      for (const key of (typeof keys === 'function' ? keys(dst.type) : keys)) {
        if (k === 'hatch' && key === 'grad' && src.grad === undefined && dst.grad === undefined) continue;
        const before = JSON.stringify(t[key]);
        if (src[key] === undefined) delete t[key]; else t[key] = JSON.parse(JSON.stringify(src[key]));
        if (JSON.stringify(t[key]) !== before) changed = true;
      }
    }
    return changed ? t : null;
  }
  function mpDialog(api) {
    const set = mpSettings();
    const wrap = document.createElement('div'); wrap.className = 'askbox-wrap';
    const box = document.createElement('div'); box.className = 'askbox mp-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<div class="askbox-title">Property Settings</div><div class="mp-hint">Properties copied from the source object:</div><div class="mp-list"></div><div class="askbox-btns"></div>';
    const list = box.querySelector('.mp-list');
    for (const [k, label] of MP_GROUPS) {
      const l = document.createElement('label'); l.className = 'mp-item';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!set[k]; cb.dataset.k = k;
      l.append(cb, document.createTextNode(' ' + label)); list.appendChild(l);
    }
    const close = (ok) => {
      if (ok) { for (const cb of list.querySelectorAll('input')) set[cb.dataset.k] = cb.checked; if (window.WebCAD._int.saveSettings) window.WebCAD._int.saveSettings(); api.log('Match Properties settings saved.', 'muted'); }
      document.removeEventListener('keydown', onKey, true); wrap.remove();
      const c = document.getElementById('cmd'); if (c) c.focus();
    };
    const btns = box.querySelector('.askbox-btns');
    const mk = (label, fn, primary) => { const b = document.createElement('button'); b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label; b.onclick = fn; return b; };
    const all = (v) => () => list.querySelectorAll('input').forEach((cb) => { cb.checked = v; });
    btns.append(mk('Select All', all(true)), mk('Clear All', all(false)), mk('OK', () => close(true), true), mk('Cancel', () => close(false)));
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(false); } else if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); close(true); } };
    document.addEventListener('keydown', onKey, true);
    wrap.appendChild(box); document.body.appendChild(wrap);
  }
  function* MATCHPROP(api) {
    let src = null;
    for (;;) {
      const s = yield req('entity', 'Select source object or [Settings]', { options: ['Settings'] });
      if (s && s.option === 'Settings') { mpDialog(api); continue; }
      if (!s || !s.id) return;
      src = api.get(s.id); break;
    }
    const set = mpSettings();
    const on = MP_GROUPS.filter(([k]) => set[k]).map(([, l]) => l.replace(/ \(.*$/, ''));
    const tn = (e) => ((window.WebCAD._int.typeNames || {})[e.type] || e.type) + (e.type === 'dim' ? ` (style ${e.dimstyle || 'Standard'})` : '');
    api.log(`Source: ${tn(src)} on layer ${src.layer || '0'}.`);
    api.log(`Current active settings: ${on.length ? on.join(', ') : 'none (use Settings)'}`, 'muted');
    api.highlight = [src.id];
    let n = 0;
    for (;;) {
      const ids = yield req('select', 'Select destination object(s) or [Settings]', { options: ['Settings'], immediate: true });
      if (ids && ids.option === 'Settings') { mpDialog(api); continue; }
      if (!ids || !ids.length) break;
      let locked = 0, same = 0;
      for (const id of ids) {
        if (id === src.id) continue;
        if (!api.editable(id)) { locked++; continue; }
        const t = matchedProps(src, api.get(id), mpSettings());
        if (!t) { same++; continue; }
        api.replace(id, t); n++;
      }
      if (locked) api.log(`${locked} object(s) on locked layers were skipped.`);
      if (same && !locked && same === ids.filter((i) => i !== src.id).length) api.log(`${same} object(s) already have these properties.`, 'muted');
    }
    api.highlight = [];
    api.log(n ? `Properties matched on ${n} object(s).` : 'No objects were changed.');
  }

  let clipBase = null;   // base point chosen with COPYBASE (null: lower-left corner of the copied objects)
  function* COPYCLIP(api) {
    const ids = yield req('select', 'Select objects');
    if (!ids || !ids.length) return;
    api.setClipboard(ids.map((id) => api.get(id))); clipBase = null;
    api.log(`${ids.length} object(s) copied to clipboard.`);
  }
  function* CUTCLIP(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    api.setClipboard(ids.map((id) => api.get(id))); clipBase = null;
    ids.forEach((id) => api.remove(id));
    api.log(`${ids.length} object(s) cut to clipboard.`);
  }
  function* COPYBASE(api) {
    const b = yield req('point', 'Specify base point'); if (!isPt(b)) return;
    const ids = yield req('select', 'Select objects');
    if (!ids || !ids.length) return;
    api.setClipboard(ids.map((id) => api.get(id))); clipBase = P(b.x, b.y);
    api.log(`${ids.length} object(s) copied with base point ${Ent.fmt(b.x)},${Ent.fmt(b.y)}.`);
  }
  function clipAnchor(clip) {
    if (clipBase) return clipBase;
    let bx = Infinity, by = Infinity;
    for (const e of clip) { const b = Ent.bbox(e); bx = Math.min(bx, b.x1); by = Math.min(by, b.y1); }
    return P(bx, by);
  }
  function* PASTEORIG(api) {
    const clip = api.getClipboard();
    if (!clip || !clip.length) { api.log('The clipboard is empty.'); return; }
    clip.forEach((e) => { const t = Ent.clone(e); delete t.id; if (!api.layerExists(t.layer)) t.layer = '0'; api.add(t); });
    api.log(`${clip.length} object(s) pasted at their original coordinates.`);
  }
  function* PASTEBLOCK(api) {
    const clip = api.getClipboard();
    if (!clip || !clip.length) { api.log('The clipboard is empty.'); return; }
    const a = clipAnchor(clip);
    let n = 1; while (api.blocks()['A$C' + n]) n++;
    const name = 'A$C' + n;
    api.defineBlock(name, { base: P(a.x, a.y), ents: clip.map((e) => { const t = Ent.clone(e); delete t.id; return t; }) });
    api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: 1, sy: 1, rot: 0 }];
    const p = yield req('point', 'Specify insertion point'); if (!isPt(p)) return;
    api.add({ type: 'insert', name, x: p.x, y: p.y, sx: 1, sy: 1, rot: 0 });
    api.log(`Pasted as block ${name}.`);
  }
  function* PASTECLIP(api) {
    const clip = api.getClipboard();
    if (!clip || !clip.length) { api.log('The clipboard is empty.'); return; }
    const { x: bx, y: by } = clipAnchor(clip);
    api.preview = (c) => clip.map((e) => Ent.transform(e, G.mTranslate(c.x - bx, c.y - by)));
    const p = yield req('point', 'Specify insertion point');
    if (!isPt(p)) return;
    clip.forEach((e) => { const t = Ent.transform(e, G.mTranslate(p.x - bx, p.y - by)); delete t.id; if (!api.layerExists(t.layer)) t.layer = '0'; api.add(t); });
  }

  /* layer tools */
  function* pickLayers(api, prompt, fn) {
    for (;;) {
      const r = yield req('entity', prompt);
      if (!r || !r.id) return;
      fn(api.get(r.id).layer);
    }
  }
  function* LAYOFF(api) {
    yield* pickLayers(api, 'Select an object on the layer to be turned off or <exit>', (name) => {
      api.layer(name).visible = false; api.markDirty(); api.log(`Layer "${name}" has been turned off.`);
    });
  }
  function* LAYISO(api) {
    const ids = yield req('select', 'Select objects on the layer(s) to be isolated');
    if (!ids || !ids.length) return;
    const keep = new Set(ids.map((id) => api.get(id).layer));
    api.allLayers().forEach((l) => { l.visible = keep.has(l.name); });
    if (!keep.has(api.currentLayer())) api.setCurrentLayer([...keep][0]);
    api.markDirty();
    api.log(`Isolated layer(s): ${[...keep].join(', ')}`);
  }
  function* LAYON(api) {
    api.allLayers().forEach((l) => { l.visible = true; });
    api.markDirty(); api.log('All layers have been turned on.');
  }
  function* LAYMCUR(api) {
    const r = yield req('entity', 'Select object whose layer will become current');
    if (!r || !r.id) return;
    const name = api.get(r.id).layer;
    api.setCurrentLayer(name); api.markDirty(); api.log(`${name} is now the current layer.`);
  }
  function* LAYLCK(api) {
    yield* pickLayers(api, 'Select an object on the layer to be locked or <exit>', (name) => {
      api.layer(name).locked = true; api.markDirty(); api.log(`Layer "${name}" has been locked.`);
    });
  }
  function* LAYULK(api) {
    yield* pickLayers(api, 'Select an object on the layer to be unlocked or <exit>', (name) => {
      api.layer(name).locked = false; api.markDirty(); api.log(`Layer "${name}" has been unlocked.`);
    });
  }
  function* PURGE(api) {
    const d = window.WebCAD.doc, S = api.S;
    const layoutEnts = [...(d.entities || []), ...(d.layouts || []).flatMap((L) => L.ents || [])];
    const usedBlocks = Ent.referencedBlocks ? Ent.referencedBlocks(d.blocks || {}, [layoutEnts]) : new Set();
    const blkList = Object.keys(d.blocks || {}).filter((n) => !n.startsWith('*') && !n.includes('|') && !usedBlocks.has(n));
    const usedLayers = new Set(['0', d.currentLayer]);
    const usedT = new Set(['Standard', S.textStyle]); const usedD = new Set(['Standard', S.dimStyle]);
    const scan = (ents) => { for (const e of ents || []) { if (e.layer) usedLayers.add(e.layer); if (e.style) usedT.add(e.style); if (e.tstyle) usedT.add(e.tstyle); if (e.dimstyle) usedD.add(e.dimstyle); } };
    scan(layoutEnts);
    for (const b of Object.values(d.blocks || {})) scan(b.ents);
    for (const [n, st] of Object.entries(d.dimStyles || {})) if (usedD.has(n) && st.tstyle) usedT.add(st.tstyle);
    const layList = (d.layers || []).filter((l) => l.name !== '0' && l.name !== d.currentLayer && !usedLayers.has(l.name)).map((l) => l.name);
    const txtList = Object.keys(d.textStyles || {}).filter((n) => !usedT.has(n));
    const dimList = Object.keys(d.dimStyles || {}).filter((n) => !usedD.has(n));
    const k = yield req('keyword', 'Purge unused items [Blocks/Layers/Styles/All] <All>', { options: ['Blocks', 'Layers', 'Styles', 'All'], default: { option: 'All' } });
    const what = opt(k) || 'All';
    const plan = [];
    if (what === 'Blocks' || what === 'All') plan.push([blkList, 'block(s)']);
    if (what === 'Layers' || what === 'All') plan.push([layList, 'layer(s)']);
    if (what === 'Styles' || what === 'All') plan.push([[...txtList.map((n) => 'text style ' + n), ...dimList.map((n) => 'dim style ' + n)], 'style(s)']);
    const total = plan.reduce((a, [list]) => a + list.length, 0);
    if (!total) { api.log(`PURGE: no unused ${what === 'All' ? 'blocks, layers or styles' : what.toLowerCase() + 's'} found.`); return; }
    const summary = plan.filter(([list]) => list.length).map(([list, label]) => `${list.length} ${label}`).join(', ');
    const y = yield req('keyword', `Purge ${summary}? [Yes/No] <Yes>`, { options: ['Yes', 'No'], default: { option: 'Yes' } });
    if (opt(y) === 'No') { api.log('PURGE cancelled.'); return; }
    if (what === 'Blocks' || what === 'All') {
      const nb = { ...d.blocks };
      blkList.forEach((n) => delete nb[n]);
      d.blocks = nb;
      if (blkList.length) api.log(`${blkList.length} block(s) purged: ${blkList.join(', ')}`);
    }
    if (what === 'Layers' || what === 'All') {
      if (layList.length) { api.removeLayers(layList); api.log(`${layList.length} layer(s) purged: ${layList.join(', ')}`); }
    }
    if (what === 'Styles' || what === 'All') {
      if (txtList.length) d.textStyles = Object.fromEntries(Object.entries(d.textStyles || {}).filter(([n]) => !txtList.includes(n)));
      if (dimList.length) d.dimStyles = Object.fromEntries(Object.entries(d.dimStyles || {}).filter(([n]) => !dimList.includes(n)));
      if (txtList.length) api.log(`${txtList.length} text style(s) purged: ${txtList.join(', ')}`);
      if (dimList.length) api.log(`${dimList.length} dim style(s) purged: ${dimList.join(', ')}`);
    }
    api.markDirty();
    api.log(`PURGE complete: ${summary} removed.`);
  }
  function* ID(api) {
    const p = yield req('point', 'Specify point');
    if (isPt(p)) api.log(`X = ${Ent.fmt(p.x)}     Y = ${Ent.fmt(p.y)}     Z = ${Ent.fmt(0)}`);
  }

  function* EXPLODE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const parts = Ent.explode(api.get(id));
      if (!parts) continue;
      api.remove(id);
      parts.forEach((p) => api.add(p));
      n++;
    }
    api.log(n ? `${n} object(s) exploded.` : 'Nothing could be exploded (polylines and dimensions only).');
  }

  /* ------------------------------------------------ Inquiry / view ------------------------------------------------ */
  function* DIST(api) {
    const a = yield req('point', 'Specify first point');
    if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'line', x1: a.x, y1: a.y, x2: c.x, y2: c.y }];
    const b = yield req('point', 'Specify second point', { base: a });
    if (!isPt(b)) return;
    const f = Ent.fmt;
    api.log(`Distance = ${f(G.dist(a, b))},  Angle in XY plane = ${f(G.deg(G.normAng(G.angle(a, b))))}°,  Delta X = ${f(b.x - a.x)},  Delta Y = ${f(b.y - a.y)}`);
  }

  function* AREA(api) {
    const pts = [];
    for (;;) {
      api.preview = pts.length ? (c) => [{ type: 'pline', pts: [...pts, c], closed: true }] : null;
      const r = yield req('point', pts.length ? 'Specify next point or <total>' : 'Specify first corner point', { base: pts[pts.length - 1], options: pts.length ? [] : ['Object'] });
      if (opt(r) === 'Object') {
        const s = yield req('entity', 'Select object');
        if (!s || !s.id) return;
        const e = api.get(s.id);
        if (e.type === 'circle') api.log(`Area = ${Ent.fmt(Math.PI * e.r * e.r)},  Circumference = ${Ent.fmt(G.TAU * e.r)}`);
        else if (e.type === 'pline') api.log(`Area = ${Ent.fmt(Math.abs(G.polyArea(Ent.closedPolygon(e) || e.pts.map((p) => (Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y))))))},  Perimeter = ${Ent.fmt(Ent.length({ ...e, closed: true }))}`);
        else api.log('Select a circle or polyline.');
        return;
      }
      if (!isPt(r)) break;
      pts.push(r);
    }
    if (pts.length < 3) return;
    api.log(`Area = ${Ent.fmt(Math.abs(G.polyArea(pts)))},  Perimeter = ${Ent.fmt(Ent.length({ type: 'pline', pts, closed: true }))}`);
  }

  function* ZOOM(api, preset) {
    const r = preset === 'W' ? { option: 'Window' } : yield req('point', 'Specify corner of window or [Extents/Window] or scale factor', { options: ['Extents', 'Window'], acceptNumber: true });
    if (r == null) return;
    if (typeof r === 'number') { api.zoomFactor(r); return; }
    if (opt(r) === 'Extents') { api.zoomExtents(); return; }
    let a = r;
    if (opt(r) === 'Window') { a = yield req('point', 'Specify first corner'); if (!isPt(a)) return; }
    api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }];
    const b = yield req('point', 'Specify opposite corner', { base: a, noOrtho: true });
    if (isPt(b)) api.zoomWindow(a, b);
  }

  function* PAN(api) {
    yield req('pan', 'Drag to pan.  Press Esc or Enter to exit.');
  }

  /* ------------------------------------------------ Blocks ------------------------------------------------ */
  function* BLOCK(api) {
    const raw = yield req('string', 'Enter block name');
    const nm = (raw || '').trim();
    if (!nm) return;
    if (!/^[^<>/\\":;?*|=`,]{1,255}$/.test(nm) || nm.startsWith('*')) { api.log('Invalid block name.'); return; }
    if (api.blocks()[nm]) {
      const k = yield req('keyword', `Block "${nm}" already exists. Redefine it? <No>`, { options: ['Yes', 'No'] });
      if (opt(k) !== 'Yes') return;
    }
    const modeR = yield req('keyword', 'Source objects [Convert/Retain/Delete] <Convert>', { options: ['Convert', 'Retain', 'Delete'], default: { option: 'Convert' } });
    const mode = opt(modeR) || 'Convert';
    const base = yield req('point', 'Specify insertion base point');
    if (!isPt(base)) return;
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const ents = ids.map((id) => { const e = api.get(id); delete e.id; return e; });
    if (ents.some((e) => Ent.usesBlock(e, nm))) { api.log('A block cannot contain a reference to itself.'); return; }
    const layer = api.get(ids[0]).layer;
    api.defineBlock(nm, { base: P(base.x, base.y), ents });
    if (mode === 'Retain') { api.log(`Block "${nm}" defined with ${ents.length} object(s); the source objects were retained.`); return; }
    ids.forEach((id) => api.remove(id));
    if (mode === 'Delete') { api.log(`Block "${nm}" defined with ${ents.length} object(s); the source objects were deleted.`); return; }
    api.add({ type: 'insert', name: nm, x: base.x, y: base.y, sx: 1, sy: 1, rot: 0, layer });
    api.log(`Block "${nm}" defined with ${ents.length} object(s).`);
  }

  function* INSERT(api, preset) {
    const names = Object.keys(api.blocks()).filter((n) => !n.startsWith('*')).sort();
    if (!names.length) { api.log('No blocks defined. Use BLOCK (B) to create one, or open a DXF that contains blocks.'); return; }
    let nm = preset && api.blocks()[preset] ? preset : null;
    if (!nm) {
      const def = api.S.lastBlock && names.includes(api.S.lastBlock) ? api.S.lastBlock : names[0];
      api.log(`Blocks: ${names.slice(0, 40).join(', ')}${names.length > 40 ? ' …' : ''}`);
      const r = yield req('string', `Enter block name <${def}>`, { options: names.length <= 8 ? names : undefined });
      nm = opt(r) || (r && r.trim()) || def;
      const hit = names.find((n) => n.toUpperCase() === nm.toUpperCase());
      if (!hit) { api.log(`Block "${nm}" not found.`); return; }
      nm = hit;
    }
    api.S.lastBlock = nm;
    let s = 1, rot = 0, smart = api.S.smartPlace !== false;
    const mk0 = (p) => ({ type: 'insert', name: nm, x: p.x, y: p.y, sx: s, sy: s, rot });
    const mk = (p) => {
      const pl = smart && typeof SmartBlocks !== 'undefined' ? SmartBlocks.place(api, nm, p, rot) : null;
      return pl ? { ...mk0(P(pl.x, pl.y)), rot: pl.rot } : mk0(p);
    };
    for (;;) {
      api.preview = (c) => [mk(c)];
      const p = yield req('point', `Specify insertion point${smart ? ' (smart placement: aligns to nearby lines)' : ''}`, { options: ['Scale', 'Rotate', smart ? 'Free' : 'Smart'] });
      if (opt(p) === 'Free' || opt(p) === 'Smart') { smart = opt(p) === 'Smart'; api.S.smartPlace = smart; continue; }
      if (opt(p) === 'Scale') {
        const v = yield req('number', `Specify scale factor <${s}>`, { default: s });
        if (typeof v === 'number' && Math.abs(v) > 1e-12) { s = Math.abs(v); if (v < 0) rot += Math.PI; }
        continue;
      }
      if (opt(p) === 'Rotate') {
        const v = yield req('angle', 'Specify rotation angle <0>', { default: 0 });
        if (typeof v === 'number') rot = G.rad(v);
        continue;
      }
      if (!isPt(p)) return;
      api.preview = null;
      const attribs = yield* askAttribs(api, nm);
      const ins = mk(p);
      if (Object.keys(attribs).length) ins.attribs = attribs;
      api.add(ins);
      return;
    }
  }

  /* ------------------------------------------------ Hatch ------------------------------------------------ */
  /* Find the closed area around point p: outer boundary + islands. Works with closed objects and with lines/arcs. */
  function findBoundary(api, p) {
    const vr = api.viewRect();
    const ents = api.visibleEntities().filter((e) => !['text', 'mtext', 'dim', 'hatch', 'leader', 'solid', 'helix'].includes(e.type));
    const onScreen = (e) => { const b = Ent.bbox(e); return !(b.x2 < vr.x1 || b.x1 > vr.x2 || b.y2 < vr.y1 || b.y1 > vr.y2); };
    // 1) segments
    const segs = [];
    for (const e of ents) {
      if (!onScreen(e)) continue;
      for (const pr of Ent.geomPrims(e)) {
        if (pr.k === 'seg') { if (G.dist(pr.a, pr.b) > 1e-12) segs.push([pr.a, pr.b]); continue; }
        const span = pr.k === 'circ' ? G.TAU : G.arcSpan(pr.a1, pr.a2), a1 = pr.k === 'circ' ? 0 : pr.a1;
        const n = Math.max(6, Math.ceil(span / G.TAU * 72));
        for (let i = 0; i < n; i++) segs.push([G.polar(pr.c, a1 + span * i / n, pr.r), G.polar(pr.c, a1 + span * (i + 1) / n, pr.r)]);
      }
    }
    if (segs.length < 2 || segs.length > 12000) return segs.length > 12000 ? { error: 'Too many objects on screen; zoom in to the area to hatch.' } : null;
    // 2) split at intersections
    const bbs = segs.map(([a, b]) => [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)]);
    const ts = segs.map(() => [0, 1]);
    const order = segs.map((_, i) => i).sort((i, j) => bbs[i][0] - bbs[j][0]);
    for (let oi = 0; oi < order.length; oi++) {
      const i = order[oi];
      for (let oj = oi + 1; oj < order.length; oj++) {
        const j = order[oj];
        if (bbs[j][0] > bbs[i][2] + 1e-9) break;
        if (bbs[j][1] > bbs[i][3] + 1e-9 || bbs[j][3] < bbs[i][1] - 1e-9) continue;
        const r = G.llInt(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
        if (!r) continue;
        const e = 1e-9;
        if (r.t >= -e && r.t <= 1 + e && r.u >= -e && r.u <= 1 + e) { ts[i].push(Math.min(1, Math.max(0, r.t))); ts[j].push(Math.min(1, Math.max(0, r.u))); }
      }
    }
    // 3) graph
    let size = 1;
    for (const b of bbs) size = Math.max(size, Math.abs(b[0]), Math.abs(b[1]), Math.abs(b[2]), Math.abs(b[3]));
    const tol = size * 1e-9 + 1e-9;
    const nodes = [], nodeMap = new Map();
    const nodeOf = (pt) => {
      const key = Math.round(pt.x / tol / 1000) + ',' + Math.round(pt.y / tol / 1000);
      let id = nodeMap.get(key);
      if (id === undefined) { id = nodes.length; nodes.push({ p: pt, out: [] }); nodeMap.set(key, id); }
      return id;
    };
    const edges = [];
    segs.forEach(([a, b], i) => {
      const t = [...new Set(ts[i].map((v) => +v.toFixed(12)))].sort((x, y) => x - y);
      for (let k = 0; k + 1 < t.length; k++) {
        const pa = G.lerp(a, b, t[k]), pb = G.lerp(a, b, t[k + 1]);
        const u = nodeOf(pa), v = nodeOf(pb);
        if (u === v) continue;
        edges.push([u, v]);
      }
    });
    const he = [];
    const seen = new Set();
    for (const [u, v] of edges) {
      const key = u < v ? u + '-' + v : v + '-' + u;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const [a, b] of [[u, v], [v, u]]) {
        const id = he.length;
        he.push({ from: a, to: b, ang: G.angle(nodes[a].p, nodes[b].p) });
        nodes[a].out.push(id);
      }
    }
    const twin = (id) => (id % 2 === 0 ? id + 1 : id - 1);
    const traceFace = (start) => {
      const poly = [];
      let cur = start, guard = 0;
      do {
        const h = he[cur];
        poly.push(nodes[h.from].p);
        const back = G.normAng(h.ang + Math.PI);
        let best = -1, bestA = Infinity;
        for (const o of nodes[h.to].out) {
          let cw = G.normAng(back - he[o].ang);
          if (cw < 1e-12) cw = G.TAU;
          if (cw < bestA) { bestA = cw; best = o; }
        }
        if (best < 0) return null;
        cur = best;
        if (++guard > 200000) return null;
      } while (cur !== start);
      return poly;
    };
    // 4) ray to the right from p
    const hits = [];
    he.forEach((h, id) => {
      if (id % 2) return;
      const a = nodes[h.from].p, b = nodes[h.to].p;
      if ((a.y > p.y) === (b.y > p.y)) return;
      const x = a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y);
      if (x > p.x) hits.push({ x, id });
    });
    hits.sort((m, n) => m.x - n.x);
    const used = new Set();
    const islandsFound = [];
    for (const hit of hits) {
      if (used.has(hit.id)) continue;
      const h = he[hit.id];
      const a = nodes[h.from].p, b = nodes[h.to].p;
      const start = G.cross(G.sub(b, a), G.sub(p, a)) > 0 ? hit.id : twin(hit.id);
      const face = traceFace(start);
      if (!face || face.length < 3) continue;
      const area = G.polyArea(face);
      // mark both orientations of this boundary's edges as used
      let cur = start, guard = 0;
      do { used.add(cur); used.add(twin(cur)); const hh = he[cur]; const back = G.normAng(hh.ang + Math.PI); let best = -1, bestA = Infinity; for (const o of nodes[hh.to].out) { let cw = G.normAng(back - he[o].ang); if (cw < 1e-12) cw = G.TAU; if (cw < bestA) { bestA = cw; best = o; } } cur = best; } while (cur !== start && cur >= 0 && ++guard < 200000);
      if (area > 0 && G.pointInPoly(p, face)) {
        // islands: closed outlines (from the graph or closed objects) fully inside the face
        const outer = face;
        const islands = [...islandsFound];
        const closed = ents.filter(onScreen).map((e) => Ent.closedPolygon(e)).filter(Boolean)
          .filter((poly) => !G.pointInPoly(p, poly) && poly.every((q) => G.pointInPoly(q, outer)) && Math.abs(G.polyArea(poly)) < Math.abs(area));
        for (const poly of closed) {
          const dup = islands.some((isl) => Math.abs(Math.abs(G.polyArea(isl)) - Math.abs(G.polyArea(poly))) < Math.abs(G.polyArea(poly)) * 0.02 && G.pointInPoly(poly[0], isl) === G.pointInPoly(isl[0], poly));
          if (!dup) islands.push(poly);
        }
        const top = islands.filter((isl, i) => !islands.some((o, j) => j !== i && Math.abs(G.polyArea(o)) > Math.abs(G.polyArea(isl)) && isl.every((q) => G.pointInPoly(q, o))));
        return { loops: [outer, ...top] };
      }
      if (area < 0) islandsFound.push(face);
    }
    return null;
  }

  function hoverBoundary(api) {
    let lastPt = null, lastRes = null, lastErr = false;
    return (c) => {
      if (!isPt(c)) return null;
      if (lastRes && lastRes.loops && Ent.pointInLoops(c, lastRes.loops)) return lastRes;
      const step = api.pxToWorld ? api.pxToWorld(6) : 2;
      if (lastPt && G.dist(c, lastPt) < step && !lastRes && !lastErr) return null;
      lastPt = c;
      const res = findBoundary(api, c);
      lastErr = !!(res && res.error);
      lastRes = res && res.loops ? res : null;
      return lastRes;
    };
  }

  function* HATCH(api) {
    const groups = [];
    const S = api.S;
    const mk = (extraLoops) => S.hatchPattern === 'GRADIENT'
      ? { type: 'hatch', pattern: 'SOLID', grad: { type: S.gradType || 'linear', c1: S.gradC1 || '#1e64c8', c2: S.gradC2 || '#ffffff', angle: G.rad(S.hatchAngle || 0) }, anno: !!S.annoNew, loops: extraLoops || groups.flat() }
      : { type: 'hatch', pattern: S.hatchPattern || 'ANSI31', scale: S.hatchScale || 1, angle: G.rad(S.hatchAngle || 0), anno: !!S.annoNew, loops: extraLoops || groups.flat() };
    const hoverFind = hoverBoundary(api);
    api.showHatchPanel(true);
    try {
      for (;;) {
        api.preview = (c) => {
          const out = groups.length ? [mk()] : [];
          const hr = hoverFind(c);
          if (hr && hr.loops) out.push({ ...mk(hr.loops), _color: '#6ec6ff', _dash: [4, 3] });
          return out;
        };
        const r = yield req('point', groups.length ? 'Pick internal point or <done>' : 'Pick internal point', { options: groups.length ? ['Select', 'Undo'] : ['Select'], noSnap: true });
        if (r == null) break;
        if (opt(r) === 'Undo') { groups.pop(); continue; }
        if (opt(r) === 'Select') {
          const ids = yield req('select', 'Select closed objects (polylines, circles, ellipses)');
          const loops = (ids || []).map((id) => Ent.closedPolygon(api.get(id))).filter(Boolean);
          if (!loops.length) api.log('No closed objects selected.');
          else groups.push(loops);
          continue;
        }
        if (!isPt(r)) continue;
        const res = findBoundary(api, r);
        if (res && res.error) { api.log(res.error); continue; }
        if (!res) { api.log('Valid hatch boundary not found. Make sure the area is fully closed, and zoom so it is on screen.'); continue; }
        groups.push(res.loops);
        api.log(`Boundary found${res.loops.length > 1 ? ` (${res.loops.length - 1} island${res.loops.length > 2 ? 's' : ''})` : ''}.`);
      }
      if (groups.length) { const hh = api.add(mk()); api.reorder([hh.id], 'back'); }
    } finally { api.showHatchPanel(false); }
  }

  /* ------------------------------------------------ Text & annotation ------------------------------------------------ */
  function* MTEXT(api) {
    let h = api.S.textHeight, align = 'left';
    const a = yield req('point', 'Specify first corner');
    if (!isPt(a)) return;
    let b;
    for (;;) {
      api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }, { type: 'mtext', x: Math.min(a.x, c.x), y: Math.max(a.y, c.y), w: Math.abs(c.x - a.x), h, text: 'abc', align }];
      b = yield req('point', `Specify opposite corner (text height ${Ent.fmt(h)})`, { base: a, options: ['Height', 'Justify'], noOrtho: true });
      if (opt(b) === 'Height') { const v = yield req('distance', `Specify height <${Ent.fmt(h)}>`, { default: h }); if (typeof v === 'number' && v > 0) { h = v; api.S.textHeight = v; } continue; }
      if (opt(b) === 'Justify') { const k = yield req('keyword', 'Enter justification', { options: ['Left', 'Center', 'Right'] }); if (opt(k)) align = opt(k).toLowerCase(); continue; }
      break;
    }
    if (!isPt(b)) return;
    const w = Math.abs(b.x - a.x), top = P(Math.min(a.x, b.x), Math.max(a.y, b.y));
    api.preview = null;
    const mr = req('mtext', 'Type the text. Ctrl+Enter or click outside to finish, Esc to cancel', { at: top, w, h, align, allowAlign: true });
    const s = yield mr;
    if (s && s.trim()) api.add({ type: 'mtext', x: top.x, y: top.y, w, h, rot: 0, text: s.replace(/\s+$/, ''), align: mr.align || align, style: api.S.textStyle });
  }

  function* LEADER(api) {
    const pts = [];
    const first = yield req('point', 'Specify leader arrowhead location');
    if (!isPt(first)) return;
    pts.push(first);
    for (;;) {
      api.preview = (c) => [{ type: 'leader', pts: [...pts, c], h: dimTxt(api) }];
      const r = yield req('point', pts.length < 2 ? 'Specify leader landing location' : 'Specify next point <text>', { base: pts[pts.length - 1] });
      if (!isPt(r)) break;
      pts.push(r);
      if (pts.length >= 3) break;
    }
    if (pts.length < 2) return;
    api.preview = () => [{ type: 'leader', pts, h: dimTxt(api) }];
    const last = pts[pts.length - 1], dir = last.x >= pts[pts.length - 2].x ? 1 : -1;
    const s = yield req('mtext', 'Type the leader text. Ctrl+Enter to finish', { at: P(last.x + dir * dimTxt(api) * 1.4, last.y + dimTxt(api) * 0.5), w: 0, h: dimTxt(api), align: dir > 0 ? 'left' : 'right' });
    api.add({ type: 'leader', pts, text: (s || '').replace(/\s+$/, ''), h: dimTxt(api) });
  }

  function* dimRad(api, kind) {
    const r = yield req('entity', 'Select arc or circle');
    if (!r || !r.id) return;
    const e = Ent.segAt(api.get(r.id), r.pt);     // a polyline gives its arc segment under the pick
    if (!e || (e.type !== 'circle' && e.type !== 'arc')) { api.log('Select an arc, a circle or an arc segment of a polyline.'); return; }
    const mk = (c) => ({ type: 'dim', kind, x1: e.cx, y1: e.cy, r: e.r, ...(e.type === 'arc' ? { a1: e.a1, a2: e.a2 } : {}), ox: c.x, oy: c.y, dimstyle: api.S.dimStyle });
    api.preview = (c) => [mk(c)];
    const p = yield req('point', 'Specify dimension line location', { noSnap: true });
    if (isPt(p)) api.add(mk(p));
  }
  function* DIMRADIUS(api) { yield* dimRad(api, 'rad'); }
  function* DIMDIAMETER(api) { yield* dimRad(api, 'dia'); }

  function* DIMANGULAR(api) {
    // like AutoCAD: pick an arc, a circle or a line, or press Enter and give the vertex and two end points
    const r1 = yield req('entity', 'Select arc, circle, line or <specify vertex>', { default: { option: 'vertex' } });
    if (r1 == null) return;
    let v, p1, p2;
    const spoke = (a, b) => ({ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, _color: '#f2c66d', _dash: [4, 3] });
    if (opt(r1) === 'vertex') {
      v = yield req('point', 'Specify angle vertex');
      if (!isPt(v)) return;
      api.preview = (c) => [spoke(v, c)];
      p1 = yield req('point', 'Specify first angle endpoint', { base: v });
      if (!isPt(p1)) return;
      api.preview = (c) => [spoke(v, p1), spoke(v, c)];
      p2 = yield req('point', 'Specify second angle endpoint', { base: v });
      if (!isPt(p2)) return;
      if (G.dist(v, p1) < 1e-9 || G.dist(v, p2) < 1e-9) { api.log('An end point is at the vertex.'); return; }
    } else {
      if (!r1.id) return;
      const e1 = Ent.segAt(api.get(r1.id), r1.pt);     // a polyline gives the segment under the pick
      if (e1 && e1.type === 'arc') {
        v = P(e1.cx, e1.cy); p1 = G.polar(v, e1.a1, e1.r); p2 = G.polar(v, e1.a2, e1.r);
      } else if (e1 && e1.type === 'circle') {
        // the pick is the first end point; the second is given with the mouse
        v = P(e1.cx, e1.cy);
        p1 = G.polar(v, G.angle(v, r1.pt), e1.r);
        api.preview = (c) => [spoke(v, p1), spoke(v, G.polar(v, G.angle(v, c), e1.r))];
        const q = yield req('point', 'Specify second angle endpoint', { base: v });
        if (!isPt(q) || G.dist(q, v) < 1e-9) return;
        p2 = G.polar(v, G.angle(v, q), e1.r);
      } else if (e1 && e1.type === 'line') {
        api.highlight = [r1.id];
        const r2 = yield req('entity', 'Select second line');
        api.highlight = [];
        if (!r2 || !r2.id) return;
        const e2 = Ent.segAt(api.get(r2.id), r2.pt);
        if (!e2 || e2.type !== 'line') { api.log('Select a line.'); return; }
        const a1 = P(e1.x1, e1.y1), b1 = P(e1.x2, e1.y2), a2 = P(e2.x1, e2.y1), b2 = P(e2.x2, e2.y2);
        const X = G.llInt(a1, b1, a2, b2);
        if (!X) { api.log('Lines are parallel.'); return; }
        v = X.p;
        const pick = (a, b, pt) => { const pp = G.lerp(a, b, G.projT(pt, a, b)); return G.dist(pp, v) > 1e-9 ? pp : (G.dist(a, v) > G.dist(b, v) ? a : b); };
        p1 = pick(a1, b1, r1.pt); p2 = pick(a2, b2, r2.pt);
      } else { api.log('Select an arc, a circle or a line.'); return; }
    }
    const mk = (c) => ({ type: 'dim', kind: 'ang', vx: v.x, vy: v.y, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ox: c.x, oy: c.y, dimstyle: api.S.dimStyle });
    api.preview = (c) => [mk(c)];
    const o = yield req('point', 'Specify dimension arc line location', { noSnap: true });
    if (isPt(o)) api.add(mk(o));
  }

  /* ------------------------------------------------ Break / Join ------------------------------------------------ */
  function plineParam(pts, closed, p) {
    let best = 0, bd = Infinity, acc = 0;
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], L = G.dist(a, b);
      const t = Math.max(0, Math.min(1, G.projT(p, a, b)));
      const d = G.dist(p, G.lerp(a, b, t));
      if (d < bd) { bd = d; best = acc + t * L; }
      acc += L;
    }
    return { s: best, L: acc };
  }
  function plineSub(pts, closed, s0, s1) {
    const out = [];
    const n = closed ? pts.length : pts.length - 1;
    const segs = [];
    let acc = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = G.dist(a, b); segs.push({ a, b, s: acc, L }); acc += L; }
    const at = (s) => { for (const g of segs) if (s <= g.s + g.L + 1e-12) return G.lerp(g.a, g.b, g.L ? (s - g.s) / g.L : 0); const l = segs[segs.length - 1]; return l.b; };
    const walk = (a, b) => { out.push(at(a)); for (const g of segs) if (g.s > a + 1e-12 && g.s < b - 1e-12) out.push(g.a); out.push(at(b)); };
    if (s1 >= s0) walk(s0, s1);
    else { walk(s0, acc); out.pop(); walk(0, s1); }
    return out.filter((p, i) => i === 0 || G.dist(p, out[i - 1]) > 1e-12);
  }
  function breakEntity(e, p1, p2) {
    const strip = (o) => { const t = { ...o }; delete t.id; return t; };
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
      let t1 = Math.max(0, Math.min(1, G.projT(p1, a, b))), t2 = Math.max(0, Math.min(1, G.projT(p2, a, b)));
      if (t1 > t2) [t1, t2] = [t2, t1];
      const out = [];
      const piece = (u, v) => { if (v - u > 1e-9) { const q1 = G.lerp(a, b, u), q2 = G.lerp(a, b, v); out.push(strip({ ...e, x1: q1.x, y1: q1.y, x2: q2.x, y2: q2.y })); } };
      piece(0, t1); piece(t2, 1);
      return out;
    }
    if (e.type === 'circle') {
      const c = P(e.cx, e.cy), a1 = G.angle(c, p1), a2 = G.angle(c, p2);
      if (Math.abs(G.normAng(a2 - a1)) < 1e-9) return null;
      const { cx, cy, r, ...rest } = strip(e);
      return [{ ...rest, type: 'arc', cx, cy, r, a1: a2, a2: a1 }];
    }
    if (e.type === 'arc') {
      const c = P(e.cx, e.cy), span = G.arcSpan(e.a1, e.a2);
      const sOf = (p) => { const s = G.normAng(G.angle(c, p) - e.a1); return s > span ? (s - span < G.TAU - s ? span : 0) : s; };
      let s1 = sOf(p1), s2 = sOf(p2);
      if (s1 > s2) [s1, s2] = [s2, s1];
      const out = [];
      if (s1 > 1e-9) out.push(strip({ ...e, a2: e.a1 + s1 }));
      if (span - s2 > 1e-9) out.push(strip({ ...e, a1: e.a1 + s2 }));
      return out;
    }
    if (e.type === 'pline') {
      const { s: sa, L } = plineParam(e.pts, e.closed, p1), { s: sb } = plineParam(e.pts, e.closed, p2);
      if (e.closed) {
        const pts = plineSub(e.pts, true, sb, Math.abs(sa - sb) < 1e-12 ? sa - 1e-12 : sa);
        return pts.length >= 2 ? [strip({ ...e, closed: false, pts })] : null;
      }
      const s0 = Math.min(sa, sb), s1 = Math.max(sa, sb);
      const out = [];
      if (s0 > 1e-9) out.push(strip({ ...e, closed: false, pts: plineSub(e.pts, false, 0, s0) }));
      if (L - s1 > 1e-9) out.push(strip({ ...e, closed: false, pts: plineSub(e.pts, false, s1, L) }));
      return out.filter((o) => o.pts.length >= 2);
    }
    return null;
  }
  function* BREAK(api, preset) {
    const r = yield req('entity', 'Select object');
    if (!r || !r.id) return;
    if (!api.editable(r.id)) { api.log('Object is on a locked layer.'); return; }
    const e = api.get(r.id);
    let p1 = r.pt, p2;
    if (preset === 'AT') {
      const p = yield req('point', 'Specify break point');
      if (!isPt(p)) return;
      p1 = p2 = p;
    } else {
      const s = yield req('point', 'Specify second break point or [First point]', { options: ['First'] });
      if (opt(s) === 'First') {
        p1 = yield req('point', 'Specify first break point');
        if (!isPt(p1)) return;
        p2 = yield req('point', 'Specify second break point', { base: p1 });
        if (!isPt(p2)) return;
      } else if (isPt(s)) p2 = s; else return;
    }
    const res = breakEntity(e, p1, p2);
    if (!res) { api.log(e.type === 'circle' ? 'A circle needs two different break points.' : 'Cannot break that object.'); return; }
    api.remove(e.id);
    res.forEach((x) => api.add(x));
  }
  function* BREAKATPOINT(api) { yield* BREAK(api, 'AT'); }

  /* Absolute tolerance (mm) for endpoint matching when joining. */
  const JOIN_TOL = 1e-6;
  /* Remove floating-point noise from a bulge: a semicircle is exactly 1. */
  const snapBulge = (b) => (Math.abs(b || 0) < 1e-12 ? 0 : Math.round(b * 1e12) / 1e12);

  function* JOIN(api) {
    const ids = yield* selectObjects(api, 'Select objects to join');
    if (!ids) return;
    const ents = ids.map((id) => api.get(id));
    const TOL = JOIN_TOL;
    const near = (a, b) => G.dist(a, b) <= TOL;

    /* ---- Convert every selected entity into oriented segments ----
       Each segment: { start, end, bulge, cx, cy, r, a1, a2, kind:'line'|'arc', src:[entity] }
       bulge = tan(theta/4), positive = CCW from start to end point. */
    const segs = [];
    for (const e of ents) {
      if (e.type === 'line') {
        segs.push({ start: P(e.x1, e.y1), end: P(e.x2, e.y2), bulge: 0, src: [e], kind: 'line' });
      } else if (e.type === 'arc') {
        const s = G.polar(P(e.cx, e.cy), e.a1, e.r);
        const en = G.polar(P(e.cx, e.cy), e.a2, e.r);
        const span = G.arcSpan(e.a1, e.a2);
        segs.push({ start: s, end: en, bulge: Math.tan(span / 4), cx: e.cx, cy: e.cy, r: e.r, a1: e.a1, a2: e.a2, src: [e], kind: 'arc' });
      } else if (e.type === 'pline' && e.pts && e.pts.length >= 2) {
        const pts = e.pts.map((p) => P(p.x, p.y));
        const closed = !!e.closed;
        const bulges = e.bulges || [];
        const n = closed ? pts.length : pts.length - 1;
        for (let i = 0; i < n; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const bul = bulges[i] || 0;
          if (Math.abs(bul) > 1e-12) {
            const arc = Ent.bulgeArc(a, b, bul);
            segs.push({ start: a, end: b, bulge: bul, cx: arc.c.x, cy: arc.c.y, r: arc.r, a1: arc.a1, a2: arc.a2, src: [e], kind: 'arc' });
          } else {
            segs.push({ start: a, end: b, bulge: 0, src: [e], kind: 'line' });
          }
        }
      }
    }

    if (segs.length === 0) { api.log('Nothing to join.'); return; }

    /* ---- Build chains by endpoint matching (extend at both ends) ---- */
    const used = new Array(segs.length).fill(false);
    const chains = [];

    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      const chain = { pts: [segs[i].start, segs[i].end], bulges: [segs[i].bulge], src: [...segs[i].src], closed: false };
      used[i] = true;

      let extended = true;
      while (extended) {
        extended = false;
        const startPt = chain.pts[0];
        const endPt = chain.pts[chain.pts.length - 1];

        for (let j = 0; j < segs.length; j++) {
          if (used[j]) continue;
          const s = segs[j];

          // Append at end: chain end matches segment start (forward)
          if (near(endPt, s.start)) {
            chain.pts.push(s.end);
            chain.bulges.push(s.bulge);
            chain.src.push(...s.src);
            used[j] = true;
            extended = true;
            break;
          }
          // Append at end (reversed): chain end matches segment end
          if (near(endPt, s.end)) {
            chain.pts.push(s.start);
            chain.bulges.push(-s.bulge);
            chain.src.push(...s.src);
            used[j] = true;
            extended = true;
            break;
          }
          // Prepend at start: segment end matches chain start (forward)
          if (near(s.end, startPt)) {
            chain.pts.unshift(s.start);
            chain.bulges.unshift(s.bulge);
            chain.src.unshift(...s.src);
            used[j] = true;
            extended = true;
            break;
          }
          // Prepend at start (reversed): segment start matches chain start
          if (near(s.start, startPt)) {
            chain.pts.unshift(s.end);
            chain.bulges.unshift(-s.bulge);
            chain.src.unshift(...s.src);
            used[j] = true;
            extended = true;
            break;
          }
        }
      }

      // Detect closed loop: first and last point coincide within tolerance.
      // Keep the last bulge: for a closed pline it is the bulge of the closing segment.
      if (chain.pts.length >= 4 && near(chain.pts[0], chain.pts[chain.pts.length - 1])) {
        chain.closed = true;
        chain.pts.pop(); // drop duplicate closing point
      } else if (chain.pts.length >= 3 && near(chain.pts[0], chain.pts[chain.pts.length - 1])) {
        // Two arcs that together turn a full circle stay a CIRCLE.
        const total = chain.bulges.reduce((s, b) => s + Math.abs(4 * Math.atan(b)), 0);
        if (Math.abs(total - G.TAU) < 1e-6 && chain.bulges.some((b) => Math.abs(b) > 1e-12)) {
          const k = chain.bulges.findIndex((b) => Math.abs(b) > 1e-12);
          const arc = Ent.bulgeArc(chain.pts[k], chain.pts[k + 1], chain.bulges[k]);
          chain.circle = { cx: arc.c.x, cy: arc.c.y, r: arc.r };
        }
      }

      chains.push(chain);
    }

    /* ---- Build output entities from chains ---- */
    const results = [];
    let anyJoined = false;

    for (const chain of chains) {
      if (chain.src.length < 2) continue; // single entity: nothing to join
      anyJoined = true;

      if (chain.circle) {
        const out = { ...chain.src[0] };
        delete out.id;
        ['x1', 'y1', 'x2', 'y2', 'pts', 'closed', 'bulges', 'a1', 'a2'].forEach((k) => delete out[k]);
        out.type = 'circle';
        out.cx = chain.circle.cx; out.cy = chain.circle.cy; out.r = chain.circle.r;
        results.push({ out, src: chain.src });
        continue;
      }

      // All-straight open chain → try to collapse to a single line (collinear)
      const allStraight = chain.bulges.every((b) => Math.abs(b) <= 1e-12);
      let out = null;

      if (allStraight && !chain.closed && chain.pts.length >= 2) {
        const a = chain.pts[0], b = chain.pts[chain.pts.length - 1];
        const span = G.dist(a, b);
        let collinear = span > TOL;
        for (let k = 1; k < chain.pts.length - 1 && collinear; k++) {
          if (Math.abs(G.cross(G.sub(chain.pts[k], a), G.sub(b, a))) / span > TOL) collinear = false;
        }
        if (collinear) {
          out = { ...chain.src[0] };
          delete out.id;
          ['x1', 'y1', 'x2', 'y2', 'pts', 'closed', 'bulges', 'a1', 'a2', 'cx', 'cy', 'r'].forEach((k) => delete out[k]);
          out.type = 'line';
          out.x1 = a.x; out.y1 = a.y; out.x2 = b.x; out.y2 = b.y;
        }
      }

      if (!out) {
        // Output as polyline (with bulges where applicable).
        // Walk the segments so a dropped zero-length segment cannot misalign the bulges.
        const cleanPts = [chain.pts[0]];
        const cleanBulges = [];
        const cn = chain.pts.length;
        for (let k = 0; k < chain.bulges.length; k++) {
          const a = cleanPts[cleanPts.length - 1];
          const b = (k + 1 < cn) ? chain.pts[k + 1] : chain.pts[0];
          if (k + 1 < cn && G.dist(a, b) <= TOL) continue; // zero-length segment
          cleanBulges.push(snapBulge(chain.bulges[k]));
          if (k + 1 < cn) cleanPts.push(b);
        }
        out = { ...chain.src[0] };
        delete out.id;
        ['x1', 'y1', 'x2', 'y2', 'pts', 'closed', 'bulges', 'a1', 'a2', 'cx', 'cy', 'r'].forEach((k) => delete out[k]);
        out.type = 'pline';
        out.pts = cleanPts;
        out.closed = chain.closed;
        const hasBulge = cleanBulges.some((b) => Math.abs(b) > 1e-12);
        if (hasBulge) out.bulges = cleanBulges;
      }

      results.push({ out, src: chain.src });
    }

    /* ---- Apply changes ---- */
    let joined = 0;
    for (const r of results) {
      r.src.forEach((s) => api.remove(s.id));
      api.add(r.out);
      joined += r.src.length;
    }

    if (!anyJoined) {
      api.log(`0 objects joined (${ents.length} selected). Entities do not share endpoints within tolerance (${TOL} mm).`);
    } else {
      api.log(`${joined} objects joined into ${results.length}.`);
    }
  }

  /* ================================ Phase A/B additions ================================ */
  const dimTxt = (api) => Ent.dimStyleOf({ dimstyle: api.S.dimStyle || 'Standard' }).txt;

  function* askAttribs(api, name) {
    const def = api.blocks()[name];
    const atts = def ? def.ents.filter((k) => k.type === 'attdef') : [];
    const vals = {};
    for (const a of atts) {
      const v = yield req('string', `${a.prompt || a.tag} <${a.def || ''}>`);
      vals[a.tag] = v == null || v === '' ? (a.def || '') : v;
    }
    return vals;
  }

  function* ATTDEF(api) {
    const tag = yield req('string', 'Enter attribute tag (no spaces)');
    if (!tag || !tag.trim()) return;
    const prompt = yield req('string', `Enter attribute prompt <${tag.trim().toUpperCase()}>`);
    const def = yield req('string', 'Enter default value <>');
    const p = yield req('point', 'Specify start point');
    if (!isPt(p)) return;
    const h = yield req('distance', `Specify text height <${Ent.fmt(api.S.textHeight)}>`, { base: p, default: api.S.textHeight });
    if (typeof h !== 'number' || h <= 0) return;
    api.add({ type: 'attdef', tag: tag.trim().toUpperCase().replace(/\s+/g, '_'), prompt: (prompt || tag).trim(), def: def || '', x: p.x, y: p.y, h, rot: 0, align: 'left', style: api.S.textStyle });
    api.log('Attribute definition created. Include it when you create a BLOCK.');
  }

  /* ---- title blocks (ISO frames in mm, scaled by the drawing scale) ---- */
  const SHEETS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
  function titleBlockDef(sheet) {
    const [W, H] = SHEETS[sheet];
    const L = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2, layer: '0' });
    const T = (x, y, h, text) => ({ type: 'text', x, y, h, rot: 0, text, align: 'left', layer: '0' });
    const A = (tag, prompt, def, x, y, h) => ({ type: 'attdef', tag, prompt, def, x, y, h, rot: 0, align: 'left', layer: '0' });
    const m = 10, ml = 20;                               // ISO 5457: 20 mm binding margin, 10 mm elsewhere
    const ents = [
      { type: 'pline', closed: true, pts: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], layer: '0' },
      { type: 'pline', closed: true, pts: [{ x: ml, y: m }, { x: W - m, y: m }, { x: W - m, y: H - m }, { x: ml, y: H - m }], layer: '0', lw: 0.5 },
    ];
    const bw = 180, bh = 36, x0 = W - m - bw, y0 = m;     // title block: 180 x 36 mm, bottom right
    ents.push(L(x0, y0, x0, y0 + bh), L(x0, y0 + bh, W - m, y0 + bh));
    ents.push(L(x0, y0 + 12, W - m, y0 + 12), L(x0, y0 + 24, W - m, y0 + 24));
    ents.push(L(x0 + 60, y0, x0 + 60, y0 + 24), L(x0 + 110, y0, x0 + 110, y0 + 24), L(x0 + 145, y0, x0 + 145, y0 + 24));
    const lab = (x, y, s) => ents.push(T(x + 1.5, y + 8.6, 1.8, s));
    lab(x0, y0 + 24, 'TITLE'); lab(x0, y0 + 12, 'DRAWING No.'); lab(x0 + 60, y0 + 12, 'DRAWN BY'); lab(x0 + 110, y0 + 12, 'DATE');
    lab(x0 + 145, y0 + 12, 'SCALE'); lab(x0, y0, 'COMPANY'); lab(x0 + 60, y0, 'CHECKED'); lab(x0 + 110, y0, 'SHEET'); lab(x0 + 145, y0, 'REV');
    ents.push(A('TITLE', 'Drawing title', 'TITLE', x0 + 3, y0 + 26.5, 5));
    ents.push(A('DWGNO', 'Drawing number', 'DWG-001', x0 + 3, y0 + 14.5, 3.5));
    ents.push(A('DRAWN', 'Drawn by', '', x0 + 63, y0 + 14.5, 3));
    ents.push(A('DATE', 'Date', new Date().toISOString().slice(0, 10), x0 + 113, y0 + 14.5, 3));
    ents.push(A('SCALE', 'Scale', '1:1', x0 + 148, y0 + 14.5, 3));
    ents.push(A('COMPANY', 'Company', '', x0 + 3, y0 + 2.5, 3));
    ents.push(A('CHECKED', 'Checked by', '', x0 + 63, y0 + 2.5, 3));
    ents.push(A('SHEET', 'Sheet', '1 / 1', x0 + 113, y0 + 2.5, 3));
    ents.push(A('REV', 'Revision', 'A', x0 + 148, y0 + 2.5, 3));
    return { base: { x: 0, y: 0 }, ents };
  }
  function* TITLEBLOCK(api) {
    const k = yield req('keyword', 'Sheet size <A3>', { options: ['A4', 'A3', 'A2', 'A1', 'A0'], default: { option: 'A3' } });
    const sheet = opt(k) || 'A3';
    const sc = yield req('number', 'Drawing scale 1:N, enter N <1> (frame is drawn at paper size × N)', { default: 1 });
    if (typeof sc !== 'number' || sc <= 0) return;
    const name = 'TITLEBLOCK-' + sheet;
    if (!api.blocks()[name]) api.defineBlock(name, titleBlockDef(sheet));
    api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: sc, sy: sc, rot: 0 }];
    const p = yield req('point', 'Specify insertion point (lower-left corner of the sheet) <0,0>', { default: P(0, 0) });
    const at = isPt(p) ? p : P(0, 0);
    api.preview = null;
    const vals = yield* askAttribs(api, name);
    if (!vals.SCALE || vals.SCALE === '1:1') vals.SCALE = `1:${sc}`;
    api.add({ type: 'insert', name, x: at.x, y: at.y, sx: sc, sy: sc, rot: 0, attribs: vals });
    api.log(`${sheet} title block inserted at 1:${sc}. Double-click it to edit the fields.`);
  }

  function* EATTEDIT(api) {
    const r = yield req('entity', 'Select a block with attributes');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (e.type !== 'insert') { api.log('That is not a block reference.'); return; }
    api.editAttributes(r.id);
  }

  /* ---- splines & polyline editing ---- */
  function* SPLINE(api) {
    const pts = [];
    for (;;) {
      api.preview = pts.length ? (c) => [{ type: 'spline', pts: [...pts, c] }] : null;
      const r = yield req('point', pts.length ? 'Enter next fit point or <done>' : 'Specify first fit point', { base: pts[pts.length - 1], options: pts.length >= 3 ? ['Close', 'Undo'] : pts.length ? ['Undo'] : [] });
      if (r == null) break;
      if (opt(r) === 'Undo') { pts.pop(); continue; }
      if (opt(r) === 'Close') { if (pts.length >= 3) api.add({ type: 'spline', pts, closed: true }); return; }
      if (isPt(r)) pts.push(r);
    }
    if (pts.length >= 2) api.add({ type: 'spline', pts, closed: false });
  }

  function* PEDIT(api) {
    const r = yield req('entity', 'Select polyline (or line/arc to convert)');
    if (!r || !r.id) return;
    let e = api.get(r.id);
    if (!api.editable(e.id)) { api.log('Object is on a locked layer.'); return; }
    if (e.type === 'line' || e.type === 'arc') {
      const k = yield req('keyword', 'Object selected is not a polyline. Do you want to turn it into one? <Y>', { options: ['Yes', 'No'], default: { option: 'Yes' } });
      if (opt(k) === 'No') return;
      const base = { layer: e.layer }; for (const kk of ['color', 'lt', 'lw']) if (e[kk] != null) base[kk] = e[kk];
      const pl = e.type === 'line' ? { ...base, type: 'pline', pts: [P(e.x1, e.y1), P(e.x2, e.y2)], closed: false }
        : { ...base, type: 'pline', pts: [G.polar(P(e.cx, e.cy), e.a1, e.r), G.polar(P(e.cx, e.cy), e.a2, e.r)], bulges: [Math.tan(G.arcSpan(e.a1, e.a2) / 4), 0], closed: false };
      api.replace(e.id, pl); e = { ...pl, id: e.id };
    }
    if (e.type !== 'pline') { api.log('PEDIT works on polylines, lines and arcs.'); return; }
    for (;;) {
      e = api.get(e.id);
      const k = yield req('keyword', 'Enter an option <eXit>', { options: [e.closed ? 'Open' : 'Close', 'Join', 'Spline', 'Decurve', 'Reverse', 'eXit'] });
      const o = opt(k);
      if (!o || o === 'eXit') return;
      if (o === 'Close' || o === 'Open') api.replace(e.id, { ...e, closed: o === 'Close' });
      else if (o === 'Decurve') { const t = { ...e }; delete t.bulges; api.replace(e.id, t); }
      else if (o === 'Reverse') { const n = e.pts.length; const t = { ...e, pts: e.pts.slice().reverse() }; if (e.bulges) { const b = []; for (let i = 0; i < n - 1; i++) b[i] = -(e.bulges[n - 2 - i] || 0); b[n - 1] = e.closed ? -(e.bulges[n - 1] || 0) : 0; t.bulges = b; } api.replace(e.id, t); }
      else if (o === 'Spline') { const t = { ...e, type: 'spline', pts: e.pts.map((p) => P(p.x, p.y)) }; delete t.bulges; api.replace(e.id, t); api.log('Converted to a spline.'); return; }
      else if (o === 'Join') {
        const ids = yield req('select', 'Select objects to join');
        if (ids && ids.length) { api.setSelection([e.id, ...ids.filter((x) => x !== e.id)]); yield* JOIN(api); return; }
      }
    }
  }

  /* ---- modify tools ---- */
  function* LENGTHEN(api) {
    let mode = 'DElta', val = api.S.lengthenDelta || 10;
    for (;;) {
      const r = yield req('entity', `Select an object to change or [DElta/Percent/Total/DYnamic] (${mode} = ${mode === 'DYnamic' ? 'drag' : Ent.fmt(val)})`, { options: ['DElta', 'Percent', 'Total', 'DYnamic'] });
      if (r == null) return;
      if (opt(r)) {
        mode = opt(r);
        if (mode !== 'DYnamic') {
          const v = yield req('distance', mode === 'Percent' ? 'Enter percentage length <100>' : mode === 'Total' ? 'Specify total length' : 'Enter delta length (negative shortens)', { default: mode === 'Percent' ? 100 : val });
          if (typeof v === 'number') { val = v; if (mode === 'DElta') api.S.lengthenDelta = v; }
        }
        continue;
      }
      if (!r.id) continue;
      const e = api.get(r.id);
      if (e.type !== 'line' && e.type !== 'arc') { api.log('LENGTHEN works on lines and arcs.'); continue; }
      const cur = Ent.length(e);
      const atEnd = e.type === 'line' ? G.projT(r.pt, P(e.x1, e.y1), P(e.x2, e.y2)) >= 0.5
        : G.normAng(G.angle(P(e.cx, e.cy), r.pt) - e.a1) >= G.arcSpan(e.a1, e.a2) / 2;
      const apply = (newLen) => {
        if (!(newLen > 1e-9)) return null;
        if (e.type === 'line') {
          const a = P(e.x1, e.y1), b = P(e.x2, e.y2), u = G.norm(G.sub(b, a));
          return atEnd ? { ...e, x2: a.x + u.x * newLen, y2: a.y + u.y * newLen } : { ...e, x1: b.x - u.x * newLen, y1: b.y - u.y * newLen };
        }
        const span = newLen / e.r;
        if (span >= G.TAU) return null;
        return atEnd ? { ...e, a2: e.a1 + span } : { ...e, a1: e.a2 - span };
      };
      let t;
      if (mode === 'DYnamic') {
        api.preview = (c) => { const L = e.type === 'line' ? Math.abs(G.dot(G.sub(c, atEnd ? P(e.x1, e.y1) : P(e.x2, e.y2)), G.norm(G.sub(P(e.x2, e.y2), P(e.x1, e.y1))))) : null; const tt = L ? apply(L) : null; return tt ? [tt] : []; };
        const p = yield req('point', 'Specify new end point');
        api.preview = null;
        if (!isPt(p)) continue;
        if (e.type === 'line') t = apply(Math.abs(G.dot(G.sub(p, atEnd ? P(e.x1, e.y1) : P(e.x2, e.y2)), G.norm(G.sub(P(e.x2, e.y2), P(e.x1, e.y1))))));
        else { const ang = G.angle(P(e.cx, e.cy), p); t = atEnd ? { ...e, a2: ang } : { ...e, a1: ang }; }
      } else t = apply(mode === 'Percent' ? cur * val / 100 : mode === 'Total' ? val : cur + val);
      if (t) api.replace(e.id, t); else api.log('Invalid resulting length.');
    }
  }

  function* ALIGN(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const orig = ids.map((id) => api.get(id));
    const s1 = yield req('point', 'Specify first source point'); if (!isPt(s1)) return;
    api.preview = (c) => orig.map((e) => Ent.transform(e, G.mTranslate(c.x - s1.x, c.y - s1.y)));   // objects follow the cursor
    const d1 = yield req('point', 'Specify first destination point', { base: s1 }); if (!isPt(d1)) return;
    let m = G.mTranslate(d1.x - s1.x, d1.y - s1.y);
    api.preview = () => orig.map((e) => Ent.transform(e, m));
    const s2 = yield req('point', 'Specify second source point or <continue>');
    if (isPt(s2)) {
      const m0 = m, s2m = P(s2.x + d1.x - s1.x, s2.y + d1.y - s1.y);
      // preview: rotated about the first destination point so that the second source point lines up with the cursor
      api.preview = (c) => [...orig.map((e) => Ent.transform(Ent.transform(e, m0), G.mRotate(d1, G.angle(d1, c) - G.angle(d1, s2m)))), { type: 'line', x1: d1.x, y1: d1.y, x2: c.x, y2: c.y }];
      const d2 = yield req('point', 'Specify second destination point', { base: s2 }); if (!isPt(d2)) return;
      api.preview = null;
      const k = yield req('keyword', 'Scale objects based on alignment points? <No>', { options: ['Yes', 'No'] });
      const ang = G.angle(d1, d2) - G.angle(s1, s2);
      const sc = opt(k) === 'Yes' ? G.dist(d1, d2) / Math.max(G.dist(s1, s2), 1e-12) : 1;
      const R = G.mRotate(d1, ang), Sm = G.mScale(d1, sc);
      const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
      m = mul(Sm, mul(R, m));
    }
    ids.forEach((id) => api.replace(id, Ent.transform(api.get(id), m)));
    api.log(`${ids.length} object(s) aligned.`);
  }

  function* OVERKILL(api) {
    const ids = yield req('select', 'Select objects (Enter = all)');
    const ents = (ids && ids.length ? ids.map((id) => api.get(id)) : api.visibleEntities().map((e) => Ent.clone(e))).filter((e) => api.editable(e.id));
    const tol = 1e-6;
    const key = (e) => JSON.stringify(e, (k, v) => (k === 'id' ? undefined : typeof v === 'number' ? Math.round(v / tol) : v));
    const seen = new Map();
    let removed = 0;
    for (const e of ents) {
      let k = key(e);
      if (e.type === 'line') { const r = { ...e, x1: e.x2, y1: e.y2, x2: e.x1, y2: e.y1 }; const k2 = key(r); if (k2 < k) k = k2; }
      if (seen.has(k)) { api.remove(e.id); removed++; } else seen.set(k, e.id);
    }
    // merge overlapping collinear lines on the same layer
    const lines = ents.filter((e) => e.type === 'line' && api.editable(e.id));
    const groups = new Map();
    for (const l of lines) {
      let a = G.angle(P(l.x1, l.y1), P(l.x2, l.y2)); a = G.normAng(a); if (a >= Math.PI - 1e-9) a -= Math.PI;
      const n = P(-Math.sin(a), Math.cos(a)), d = n.x * l.x1 + n.y * l.y1;
      const gk = `${l.layer}|${l.color}|${l.lt}|${Math.round(a * 1e6)}|${Math.round(d * 1e5)}`;
      if (!groups.has(gk)) groups.set(gk, { a, ls: [] });
      groups.get(gk).ls.push(l);
    }
    let merged = 0;
    for (const { a, ls } of groups.values()) {
      if (ls.length < 2) continue;
      const u = P(Math.cos(a), Math.sin(a));
      const iv = ls.map((l) => { const t1 = G.dot(P(l.x1, l.y1), u), t2 = G.dot(P(l.x2, l.y2), u); return { lo: Math.min(t1, t2), hi: Math.max(t1, t2), l }; }).sort((x, y) => x.lo - y.lo);
      let cur = { ...iv[0], members: [iv[0].l] };
      const flush = () => {
        if (cur.members.length < 2) return;
        const l0 = cur.members[0], n = P(-u.y, u.x), d = n.x * l0.x1 + n.y * l0.y1;
        const p1 = G.add(G.mul(u, cur.lo), G.mul(n, d)), p2 = G.add(G.mul(u, cur.hi), G.mul(n, d));
        cur.members.forEach((m) => api.remove(m.id));
        const t = { ...l0, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }; delete t.id;
        api.add(t); merged += cur.members.length - 1;
      };
      for (let i = 1; i < iv.length; i++) {
        if (iv[i].lo <= cur.hi + 1e-9) { cur.hi = Math.max(cur.hi, iv[i].hi); cur.members.push(iv[i].l); }
        else { flush(); cur = { ...iv[i], members: [iv[i].l] }; }
      }
      flush();
    }
    api.log(`${removed} duplicate(s) deleted, ${merged} overlapping line(s) merged.`);
  }

  function* DRAWORDER(api, preset) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    let o = preset;
    if (!o) { const k = yield req('keyword', 'Enter object ordering option <Back>', { options: ['Front', 'Back'], default: { option: 'Back' } }); o = (opt(k) || 'Back').toUpperCase(); }
    api.reorder(ids, o === 'FRONT' ? 'front' : 'back');
  }

  /* ---------------- center marks and centerlines ---------------- */
  const centerExt = (api) => (api.S.centerExt > 0 ? api.S.centerExt : 3);
  /* AutoCAD-style center mark at c for a shape of radius r: short cross at the centre, a gap, then
     lines running past the shape. Grouped (*CMn) so it selects as one. Returns the lines. */
  function addCenterMark(api, c, r, layer) {
    const m = Math.min(3, Math.max(0.5, r * 0.15)), g = m * 0.6, L = r + Math.min(6, Math.max(1, r * 0.3)) * (centerExt(api) / 3);
    const spans = L > m + g ? [[-L, -(m + g)], [-m, m], [m + g, L]] : [[-L, L]];
    const out = [];
    const lay = layer ? { layer } : {};
    for (const [a, b] of spans) {
      out.push(api.add({ type: 'line', x1: c.x + a, y1: c.y, x2: c.x + b, y2: c.y, ...lay }));
      out.push(api.add({ type: 'line', x1: c.x, y1: c.y + a, x2: c.x, y2: c.y + b, ...lay }));
    }
    if (api.groups && api.setGroup) {
      const groups = api.groups() || {};
      let n = 1; while (groups['*CM' + n]) n++;
      api.setGroup('*CM' + n, out.filter(Boolean).map((x) => x.id));
    }
    return out;
  }
  // centre and size of a closed polyline (polygon, rectangle): the middle of its corners and the farthest corner
  const plineCentre = (e) => {
    const c = P(e.pts.reduce((t, p) => t + p.x, 0) / e.pts.length, e.pts.reduce((t, p) => t + p.y, 0) / e.pts.length);
    return { c, r: Math.max(...e.pts.map((p) => G.dist(c, p))) };
  };
  function* CENTERMARK(api) {
    const ids = yield req('select', 'Select circles, arcs, polygons or rectangles to add a center mark');
    const es = (ids || []).map((id) => api.get(id)).filter((e) => e && (e.type === 'circle' || e.type === 'arc' || (e.type === 'pline' && e.closed && e.pts && e.pts.length >= 3)));
    if (!es.length) { api.log('Select circles, arcs, polygons or rectangles.'); return; }
    for (const e of es) {
      const k = e.type === 'pline' ? plineCentre(e) : { c: P(e.cx, e.cy), r: e.r };
      addCenterMark(api, k.c, k.r, e.layer);
    }
    api.log(`${es.length} center mark(s) added.`);
  }
  function* pickStraight(api, prompt) {
    for (;;) {
      const r = yield req('entity', prompt);
      if (!r || !r.id) return null;
      const e = api.get(r.id);
      const segs = e ? Ent.prims(e).filter((p) => p.k === 'seg') : [];
      if (segs.length && (e.type === 'line' || e.type === 'pline')) {
        let best = segs[0], bd = Infinity;
        for (const s of segs) { const d = G.distPtSeg(r.pt, s.a, s.b); if (d < bd) { bd = d; best = s; } }
        return { a: best.a, b: best.b, layer: e.layer };
      }
      api.log('Select a line or a straight polyline segment.');
    }
  }
  function* CENTERLINE(api) {
    const s1 = yield* pickStraight(api, 'Select first line'); if (!s1) return;
    const s2 = yield* pickStraight(api, 'Select second line'); if (!s2) return;
    let { a: a2, b: b2 } = s2;
    if (G.dot(G.sub(s1.b, s1.a), G.sub(b2, a2)) < 0) [a2, b2] = [b2, a2];   // run both the same way
    let p = G.mid(s1.a, a2), q = G.mid(s1.b, b2);
    if (G.dist(p, q) < 1e-9) { api.log('The lines do not define a centerline.'); return; }
    const u = G.norm(G.sub(q, p)), ext = centerExt(api);
    p = G.sub(p, G.mul(u, ext)); q = G.add(q, G.mul(u, ext));
    api.add({ type: 'line', x1: p.x, y1: p.y, x2: q.x, y2: q.y, lt: 'CENTER', layer: s1.layer });
    api.log('Centerline added.');
  }

  function* GROUP(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const groups = api.groups();
    let i = 1; while (groups['*A' + i]) i++;
    const nm = yield req('string', `Enter group name <*A${i}>`);
    const name = (nm && nm.trim()) || '*A' + i;
    api.setGroup(name, ids);
    api.log(`Group "${name}" created with ${ids.length} objects.`);
  }
  function* UNGROUP(api) {
    const r = yield req('entity', 'Select a grouped object');
    if (!r || !r.id) return;
    const names = Object.entries(api.groups()).filter(([, ids]) => ids.includes(r.id)).map(([n]) => n);
    if (!names.length) { api.log('Object is not in a group.'); return; }
    names.forEach((n) => api.setGroup(n, null));
    api.log(`Group ${names.join(', ')} exploded.`);
  }

  function* SELECTSIMILAR(api) {
    const ids = yield req('select', 'Select objects');
    if (!ids || !ids.length) return;
    const ref = ids.map((id) => api.get(id));
    const out = api.visibleEntities().filter((e) => api.editable(e.id) && ref.some((r) => r.type === e.type && r.layer === e.layer && (r.type !== 'insert' || r.name === e.name)));
    api.setSelection(out.map((e) => e.id));
    api.log(`${out.length} similar object(s) selected.`);
  }

  /* ---- tables ---- */
  function* TABLE(api) {
    const nc = yield req('number', 'Number of columns <4>', { default: 4 }); if (typeof nc !== 'number') return;
    const nr = yield req('number', 'Number of data rows <3>', { default: 3 }); if (typeof nr !== 'number') return;
    const tsName = api.S.tableStyle || 'Standard', tst = ((window.WebCAD && window.WebCAD.doc && window.WebCAD.doc.tableStyles) || {})[tsName];
    const th = tst ? tst.th : api.S.textHeight;
    const cw = yield req('distance', `Column width <${Ent.fmt(th * 8)}>`, { default: th * 8 }); if (typeof cw !== 'number') return;
    const rh = yield req('distance', `Row height <${Ent.fmt(th * 2)}>`, { default: th * 2 }); if (typeof rh !== 'number') return;
    const C = Math.max(1, Math.min(50, Math.round(nc))), R = Math.max(1, Math.min(200, Math.round(nr)));
    const cells = [['Title'], Array.from({ length: C }, (_, i) => `Header ${i + 1}`), ...Array.from({ length: R }, () => Array(C).fill(''))];
    const mk = (p) => ({ type: 'table', x: p.x, y: p.y, cols: Array(C).fill(cw), rows: [rh * 1.2, rh, ...Array(R).fill(rh)], cells, th, titleRow: true, style: api.S.textStyle, ...(tst ? { tstyle: tsName } : {}) });
    api.preview = (c) => [mk(c)];
    const p = yield req('point', 'Specify insertion point (top-left corner)');
    if (!isPt(p)) return;
    api.add(mk(p));
    api.log('Table created. Double-click a cell to type in it.');
  }

  /* ---- more dimensions ---- */
  function lastLinearDim(api) { return api.allEntities().slice().reverse().find((e) => e.type === 'dim' && !e.kind); }
  function* dimChain(api, baseline) {
    // like AutoCAD: continues from the last linear dimension; Enter (or Select) picks another base
    // dimension, the extension line nearest the pick being where the chain starts; Undo takes the last one back
    let prev = lastLinearDim(api), startPt = null, base = null;
    const done = [];
    let needSelect = !prev;
    if (prev) { prev = Ent.clone(prev); base = P(prev.x1, prev.y1); }
    for (;;) {
      if (needSelect) {
        const r = yield req('entity', baseline ? 'Select base dimension' : 'Select continued dimension');
        if (!r || !r.id) return;
        const d = api.get(r.id);
        if (!d || d.type !== 'dim' || d.kind) { api.log('Select a linear or aligned dimension.'); continue; }
        prev = Ent.clone(d);
        const e1 = P(prev.x1, prev.y1), e2 = P(prev.x2, prev.y2);
        const near = G.dist(r.pt, e1) <= G.dist(r.pt, e2) ? e1 : e2;
        base = near; startPt = near;
        done.length = 0;
        needSelect = false;
      }
      const g = Ent.dimGeom(prev);
      const n = G.perp(g.u);
      const side = G.dot(G.sub(P(prev.ox, prev.oy), g.p1), n) >= 0 ? 1 : -1;
      const step = baseline ? (api.S.dimBaseline || Ent.dimStyleOf(prev).bsp || Ent.dimStyleOf(prev).txt * 2.2) : 0;
      const from = baseline ? base : (startPt || P(prev.x2, prev.y2));
      const mk = (c) => { const o = G.add(P(prev.ox, prev.oy), G.mul(n, side * step)); const d = { type: 'dim', x1: from.x, y1: from.y, x2: c.x, y2: c.y, ox: o.x, oy: o.y, rot: prev.rot == null ? g.rot : prev.rot, dimstyle: prev.dimstyle || api.S.dimStyle }; if (!prev.dimstyle && prev.h) { d.h = prev.h; delete d.dimstyle; } return d; };
      api.preview = (c) => [mk(c)];
      const p = yield req('point', 'Specify a second extension line origin or [Undo/Select] <Select>', { base: from, options: ['Undo', 'Select'], default: { option: 'Select' } });
      if (opt(p) === 'Select') { needSelect = true; continue; }
      if (opt(p) === 'Undo') {
        const last = done.pop();
        if (!last) { api.log('Nothing to undo.'); continue; }
        if (api.remove) api.remove(last.id);
        prev = last.prev; startPt = last.startPt;
        continue;
      }
      if (!isPt(p)) return;
      const added = api.add(mk(p));
      done.push({ id: added && added.id, prev, startPt });
      prev = added; startPt = null;
    }
  }
  function* DIMBASELINE(api) { yield* dimChain(api, true); }
  function* DIMCONTINUE(api) { yield* dimChain(api, false); }
  /* ordinate datum (the 0,0 every ordinate dimension measures from): a point set with the Datum
     option (saved in the drawing), else the UCS origin, else the world origin */
  const ordDatum = () => {
    const d = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc) || {};
    if (d.ordDatum) return { x: d.ordDatum.x, y: d.ordDatum.y, from: 'datum point' };
    if (d.ucs) return { x: d.ucs.ox, y: d.ucs.oy, from: 'UCS origin' };
    return { x: 0, y: 0, from: 'world origin' };
  };
  function* setOrdDatum(api) {
    const d = window.WebCAD.doc, cur = ordDatum();
    const r = yield req('point', `Specify datum point (0,0 of ordinate dimensions) or [Ucs/World] <${Ent.fmt(cur.x)},${Ent.fmt(cur.y)}>`, { options: ['Ucs', 'World'] });
    if (opt(r) === 'Ucs' || opt(r) === 'World') { delete d.ordDatum; if (opt(r) === 'World' && d.ucs) d.ordDatum = { x: 0, y: 0 }; api.markDirty(); }
    else if (isPt(r)) { d.ordDatum = { x: r.x, y: r.y }; api.markDirty(); }
    const n = ordDatum();
    api.log(`Ordinate datum: ${Ent.fmt(n.x)}, ${Ent.fmt(n.y)} (${n.from}).`);
  }
  function* DIMORDINATE(api) {
    let f0;
    for (;;) {
      const dt = ordDatum();
      f0 = yield req('point', `Specify feature location or [Datum] (datum ${Ent.fmt(dt.x)},${Ent.fmt(dt.y)})`, { options: ['Datum'] });
      if (opt(f0) === 'Datum') { yield* setOrdDatum(api); continue; }
      break;
    }
    const fp = f0;
    if (!isPt(fp)) return;
    let force = null;
    const mk = (c) => { const dt = ordDatum(); return { type: 'dim', kind: 'ord', x1: fp.x, y1: fp.y, ox: c.x, oy: c.y, axis: force || (Math.abs(c.x - fp.x) < Math.abs(c.y - fp.y) ? 'x' : 'y'), bx: dt.x, by: dt.y, dimstyle: api.S.dimStyle }; };
    for (;;) {
      api.preview = (c) => [mk(c)];
      const p = yield req('point', 'Specify leader endpoint or [Xdatum/Ydatum]', { base: fp, options: ['Xdatum', 'Ydatum'] });
      if (opt(p) === 'Xdatum') { force = 'x'; continue; }
      if (opt(p) === 'Ydatum') { force = 'y'; continue; }
      if (isPt(p)) api.add(mk(p));
      return;
    }
  }
  function* DIMDATUM(api) { yield* setOrdDatum(api); }
  function* DIMARC(api) {
    const r = yield req('entity', 'Select arc or polyline arc segment');
    if (!r || !r.id) return;
    const e = Ent.segAt(api.get(r.id), r.pt);     // a polyline gives the arc segment under the pick
    if (!e || e.type !== 'arc') { api.log('Select an arc or an arc segment of a polyline.'); return; }
    const mk = (c) => ({ type: 'dim', kind: 'arcl', cx: e.cx, cy: e.cy, r: e.r, a1: e.a1, a2: e.a2, ox: c.x, oy: c.y, dimstyle: api.S.dimStyle });
    api.preview = (c) => [mk(c)];
    const p = yield req('point', 'Specify arc length dimension location', { noSnap: true });
    if (isPt(p)) api.add(mk(p));
  }

  /* ---- paper space ---- */
  function* MVIEW(api) {
    if (!api.inLayout()) { api.log('MVIEW works in a layout. Click a Layout tab first.'); return; }
    const a = yield req('point', 'Specify corner of viewport', { options: ['Fit'] });
    let r;
    if (opt(a) === 'Fit') { r = api.layoutPrintable(); }
    else {
      if (!isPt(a)) return;
      api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }];
      const b = yield req('point', 'Specify opposite corner', { base: a, noOrtho: true });
      if (!isPt(b)) return;
      r = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
    }
    if (r.x2 - r.x1 < 1 || r.y2 - r.y1 < 1) return;
    api.addViewport(r);
  }

  /* grip editing (started by clicking a grip) */
  function* GRIP(api, id, gi) {
    const orig = Ent.clone(api.get(id));
    const g = Ent.grips(orig)[gi];
    api.preview = (c) => { const t = Ent.clone(orig); g.move(t, c); return [t]; };
    const p = yield req('point', '** STRETCH **  Specify stretch point', { base: P(g.x, g.y) });
    if (!isPt(p)) return;
    const t = Ent.clone(orig); g.move(t, p);
    api.replace(id, t);
  }

  /* name -> [generator, description]; aliases map to names */
  const defs = {
    LINE: [LINE, 'Draw straight line segments'],
    PLINE: [PLINE, 'Draw a polyline'],
    RECTANG: [RECTANG, 'Draw a rectangle, with chamfered or filleted corners if set'],
    CIRCLE: [CIRCLE, 'Draw a circle (center/radius, 2P, 3P)'],
    ARC: [ARC, 'Draw an arc: 3-point, start/end/point, start/center, start/end with angle, direction or radius, center/start, or continue'],
    POLYGON: [POLYGON, 'Draw a regular polygon: inscribed in a circle (across corners), circumscribed about a circle (across flats), or by one edge'],
    ELLIPSE: [ELLIPSE, 'Draw an ellipse'],
    TEXT: [TEXT, 'Place single-line text'],
    MTEXT: [MTEXT, 'Multiline text with word wrap'],
    LEADER: [LEADER, 'Leader with text (callout)'],
    DIMRADIUS: [DIMRADIUS, 'Radius dimension'],
    DIMDIAMETER: [DIMDIAMETER, 'Diameter dimension'],
    DIMANGULAR: [DIMANGULAR, 'Angular dimension'],
    HATCH: [HATCH, 'Fill an area with a hatch pattern'],
    COPYBASE: [COPYBASE, 'Copy objects to the clipboard with a base point'], PASTEBLOCK: [PASTEBLOCK, 'Paste the clipboard as a block'], PASTEORIG: [PASTEORIG, 'Paste the clipboard at its original coordinates'],
    CENTERMARK: [CENTERMARK, 'Center mark (cross and extension lines) on circles, arcs, polygons and rectangles'],
    CENTERLINE: [CENTERLINE, 'Centerline between two lines (parallel or not)'],
    BLOCK: [BLOCK, 'Create a block from objects'],
    INSERT: [INSERT, 'Insert a block'],
    BREAK: [BREAK, 'Break an object between two points'],
    BREAKATPOINT: [BREAKATPOINT, 'Split an object at a point'],
    JOIN: [JOIN, 'Join lines, polylines and arcs'],
    SPLINE: [SPLINE, 'Smooth curve through fit points'],
    PEDIT: [PEDIT, 'Edit polylines (close, join, spline, decurve, reverse)'],
    LENGTHEN: [LENGTHEN, 'Change the length of lines and arcs'],
    ALIGN: [ALIGN, 'Move/rotate/scale objects to align with other objects'],
    OVERKILL: [OVERKILL, 'Delete duplicate and overlapping objects'],
    DRAWORDER: [DRAWORDER, 'Bring objects to front or send to back'],
    GROUP: [GROUP, 'Group objects so they select together'],
    UNGROUP: [UNGROUP, 'Remove a group'],
    SELECTSIMILAR: [SELECTSIMILAR, 'Select objects with the same type and layer'],
    TABLE: [TABLE, 'Create a table'],
    DIMBASELINE: [DIMBASELINE, 'Baseline dimensions from the last linear dimension'],
    DIMCONTINUE: [DIMCONTINUE, 'Chain dimensions from the last linear dimension'],
    DIMORDINATE: [DIMORDINATE, 'Ordinate (X/Y datum) dimension'],
    DIMDATUM: [DIMDATUM, 'Set the datum point (0,0) that ordinate dimensions measure from'],
    DIMARC: [DIMARC, 'Arc length dimension'],
    ATTDEF: [ATTDEF, 'Define a block attribute (editable field)'],
    EATTEDIT: [EATTEDIT, 'Edit the attribute values of a block'],
    TITLEBLOCK: [TITLEBLOCK, 'Insert an ISO A4-A0 sheet frame with title block'],
    UCS: [function*(api,preset){ const o=(preset||'').toUpperCase(); if(o==='WORLD'||o==='W'){ api.log('UCS: World.'); return;} if(o==='Z'){ api.log('UCS: Z rotation (not yet interactive).'); return;} if(o==='VIEW'){ api.log('UCS: View.'); return;} api.log('UCS: World/Object/Z/Prev/View (basic support).'); }, 'Sets user coordinate system'],
    VPORTS: [function*(api, preset){
      const p = String(preset || '').toUpperCase();
      const named = { SINGLE: 'Single', '1': 'Single', '2': 'Two: Horizontal', '2H': 'Two: Horizontal', '2V': 'Two: Vertical', '3': 'Three', '3H': 'Three: Horizontal', '3V': 'Three: Vertical', '4': 'Four' };
      if (named[p]) { api.log(`Viewport configuration: ${named[p]} (single model-space viewport).`); return; }
      const a = yield req('keyword', 'Enter viewport configuration [Single/2/3/4] <Single>', { options: ['Single', '2', '3', '4'], default: { option: 'Single' } });
      const v = (opt(a) || 'Single').toUpperCase();
      api.log(`Viewport configuration: ${named[v] || v} (single model-space viewport).`);
    }, 'Model space viewport configuration'],
    COUNTLIST: [function*(api){ const n=(api.doc?.entities||[]).filter(e=>e.type==='insert').length; api.log('Block references: '+n); }, 'Counts block references'],
    ACTIVITYINSIGHTS: [function*(api){ api.log('Activity Insights: command history is shown in the command line.'); }, 'Shows drawing activity history'],
    MVIEW: [MVIEW, 'Create a layout viewport'],
    DIMLINEAR: [DIMLINEAR, 'Horizontal / vertical dimension'],
    DIMALIGNED: [DIMALIGNED, 'Aligned dimension'],
    MOVE: [MOVE, 'Move objects'],
    COPY: [COPY, 'Copy objects'],
    ROTATE: [ROTATE, 'Rotate objects'],
    SCALE: [SCALE, 'Scale objects'],
    MIRROR: [MIRROR, 'Mirror objects'],
    ERASE: [ERASE, 'Erase objects'],
    OFFSET: [OFFSET, 'Offset lines, circles, arcs, polylines'],
    TRIM: [TRIM, 'Trim objects at cutting edges'],
    EXTEND: [EXTEND, 'Extend lines to boundary edges'],
    FILLET: [FILLET, 'Fillet two lines with a radius'],
    CHAMFER: [CHAMFER, 'Chamfer two lines'],
    STRETCH: [STRETCH, 'Stretch objects crossed by a window'],
    MATCHPROP: [MATCHPROP, 'Copy properties between objects'],
    COPYCLIP: [COPYCLIP, 'Copy objects to the clipboard'],
    CUTCLIP: [CUTCLIP, 'Cut objects to the clipboard'],
    PASTECLIP: [PASTECLIP, 'Paste objects from the clipboard'],
    LAYOFF: [LAYOFF, "Turn off an object's layer"],
    LAYISO: [LAYISO, 'Isolate layers of selected objects'],
    LAYON: [LAYON, 'Turn all layers on'],
    LAYMCUR: [LAYMCUR, "Make an object's layer current"],
    LAYLCK: [LAYLCK, "Lock an object's layer"],
    LAYULK: [LAYULK, "Unlock an object's layer"],
    PURGE: [PURGE, 'Remove unused layers'],
    ID: [ID, 'Show the coordinates of a point'],
    EXPLODE: [EXPLODE, 'Break polylines/dimensions/ellipses into parts'],
    DIST: [DIST, 'Measure distance and angle'],
    AREA: [AREA, 'Measure area and perimeter'],
    ZOOM: [ZOOM, 'Zoom extents / window / factor'],
    PAN: [PAN, 'Pan the view'],
  };
  const aliases = {
    CM: 'CENTERMARK', CL: 'CENTERLINE', DIMCENTER: 'CENTERMARK', DCE: 'CENTERMARK',
    L: 'LINE', PL: 'PLINE', REC: 'RECTANG', RECT: 'RECTANG', C: 'CIRCLE', A: 'ARC', POL: 'POLYGON', EL: 'ELLIPSE',
    T: 'MTEXT', MT: 'MTEXT', DT: 'TEXT', DTEXT: 'TEXT', DRA: 'DIMRADIUS', DDI: 'DIMDIAMETER', DAN: 'DIMANGULAR', LE: 'LEADER', QLEADER: 'LEADER', H: 'HATCH', BH: 'HATCH', B: 'BLOCK', I: 'INSERT', BR: 'BREAK', J: 'JOIN', DLI: 'DIMLINEAR', DIM: 'DIMLINEAR', DAL: 'DIMALIGNED',
    M: 'MOVE', CO: 'COPY', CP: 'COPY', RO: 'ROTATE', SC: 'SCALE', MI: 'MIRROR', E: 'ERASE', DEL: 'ERASE',
    O: 'OFFSET', TR: 'TRIM', EX: 'EXTEND', F: 'FILLET', X: 'EXPLODE', AR: 'ARRAY', DI: 'DIST', AA: 'AREA',
    Z: 'ZOOM', P: 'PAN', CHA: 'CHAMFER', S: 'STRETCH', MA: 'MATCHPROP', PAINTER: 'MATCHPROP',
    PU: 'PURGE', SPL: 'SPLINE', PE: 'PEDIT', LEN: 'LENGTHEN', AL: 'ALIGN', OV: 'OVERKILL', DR: 'DRAWORDER',
    G: 'GROUP', TB: 'TABLE', DBA: 'DIMBASELINE', DCO: 'DIMCONTINUE', DOR: 'DIMORDINATE', DAR: 'DIMARC', ATT: 'ATTDEF',
    ATE: 'EATTEDIT', ATTEDIT: 'EATTEDIT', MV: 'MVIEW', TITLE: 'TITLEBLOCK',
  };

  return { defs, aliases, GRIP, titleBlockDef, SHEETS, selectObjects, findBoundary, hoverBoundary };
})();
