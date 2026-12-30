// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* erase many objects in one pass when the host offers it */
function removeAll(api, ids) { if (api.removeMany) api.removeMany(ids); else ids.forEach((id) => api.remove(id)); }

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
  const axisTurn = (api) => (api.ucsTurn ? api.ucsTurn() : 0);      // how far the X axis of the user's coordinate system is turned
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
      a = yield req('point', 'Specify first corner point or [Chamfer/Fillet/Width]', { options: ['Chamfer', 'Fillet', 'Width'] });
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
      if (opt(a) === 'Width') {
        const w = yield req('distance', `Specify line width for rectangles <${f(S.rectWidth || 0)}>`, { default: S.rectWidth || 0 });
        if (typeof w === 'number' && w >= 0) S.rectWidth = w;
        continue;
      }
      break;
    }
    if (!isPt(a)) return;
    let rotDeg = S.rectRot || 0;
    /* the sides run along the X and Y axes of the user's coordinate system: worked out along the axes, then turned with them */
    const turn = axisTurn(api), un = (q) => (turn ? G.add(a, G.rot(G.sub(q, a), -turn)) : q), at = (dx, dy) => G.add(a, turn ? G.rot(P(dx, dy), turn) : P(dx, dy));
    const makeRect = (bPt) => {
      const m = modeOf(), b0 = un(bPt);
      let ent = rectPline(a, b0, m);
      if (!ent) ent = rectPline(a, b0, null);
      if (S.rectWidth > 0) ent.constWidth = S.rectWidth;
      if (rotDeg || turn) ent = Ent.transform(ent, G.mRotate(a, G.rad(rotDeg) + turn));
      return ent;
    };
    let b = null;
    for (;;) {
      api.preview = (c) => { const q = un(c); return Math.abs(q.x - a.x) > 1e-9 && Math.abs(q.y - a.y) > 1e-9 ? [makeRect(c)] : []; };
      const sizes = (c) => { const q = un(c); return [Math.abs(q.x - a.x), Math.abs(q.y - a.y)]; };
      b = yield req('point', 'Specify other corner point, type the length, or [Area/Dimensions/Rotation]', { base: a, options: ['Area', 'Dimensions', 'Rotation'], sizes, tabNext: true });
      /* a number is the length; then the width is asked for. The pointer shows to which side; a click gives the width too */
      if (isPt(b) && b.typed) {
        const len = G.dist(a, b), on = (c) => { const q = un(c); return at(q.x >= a.x ? len : -len, q.y - a.y); }; if (!(len > 1e-9)) return;
        api.preview = (c) => (Math.abs(un(c).y - a.y) > 1e-9 ? [makeRect(on(c))] : []);
        const h = yield req('point', `Length ${f(len)}. Type the width or click`, { base: a, sizes: (c) => [len, sizes(c)[1]], tabNext: true });
        if (!isPt(h)) return; if (h.typed) { const q = un(h), w = G.dist(a, h); b = at(q.x >= a.x ? len : -len, q.y >= a.y ? w : -w); } else b = on(h);
        break;
      }
      if (opt(b) === 'Rotation') {
        const ang = yield req('angle', `Specify rotation angle <${f(rotDeg)}>`, { base: a, default: rotDeg });
        if (typeof ang === 'number') { rotDeg = ang; S.rectRot = ang; }
        continue;
      }
      if (opt(b) === 'Area') {
        const areaVal = yield req('distance', 'Enter area of rectangle in current units');
        if (typeof areaVal !== 'number' || areaVal <= 0) return;
        const by = yield req('keyword', 'Calculate rectangle dimensions based on [Length/Width] <Length>', { options: ['Length', 'Width'], default: { option: 'Length' } });
        const useW = opt(by) === 'Width';
        const sideLen = yield req('distance', useW ? 'Enter rectangle width' : 'Enter rectangle length');
        if (typeof sideLen !== 'number' || sideLen <= 0) return;
        const w = useW ? areaVal / sideLen : sideLen;
        const h = useW ? sideLen : areaVal / sideLen;
        b = at(w, h);
        break;
      }
      if (opt(b) === 'Dimensions') {
        const w = yield req('distance', 'Specify length for rectangles', { base: a });
        if (typeof w !== 'number') return;
        const h = yield req('distance', 'Specify width for rectangles', { base: a });
        if (typeof h !== 'number') return;
        const corner = (c) => { const q = un(c); return at(q.x >= a.x ? w : -w, q.y >= a.y ? h : -h); };
        api.preview = (c) => [makeRect(corner(c))];
        const s2 = yield req('point', 'Specify other corner point (side)', { base: a });
        if (!isPt(s2)) return;
        b = corner(s2);
        break;
      }
      break;
    }
    if (!isPt(b)) return;
    const bu = un(b), m = modeOf(); if (Math.abs(bu.x - a.x) <= 1e-9 || Math.abs(bu.y - a.y) <= 1e-9) return;
    if (m && !rectPline(a, bu, m)) api.log(`The rectangle is too small for ${modeText()}: drawn with square corners.`);
    api.add(makeRect(b));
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
    const objs = [], planes = [];
    /* the circle lies on the plane, so also at the height, of the objects it touches */
    const level = (pl) => { const l = pl && Ent.levelOf({ plane: pl }); return !pl || !!(l && !l.m); };
    // nothing to be tangent to: say so, instead of a bare "No object found there." at every click
    const there = api.visibleEntities ? api.visibleEntities().filter((e) => TANGENTABLE.includes(e.type)).length : n;
    if (there < 1) { api.log(`Tangent circles touch existing lines, circles, arcs or polylines: draw ${n === 3 ? 'three' : 'two'} of them first.`); return null; }
    api.log(`Click ${n === 3 ? 'three' : 'two'} lines, circles or arcs (near the side the circle should touch).`, 'muted');
    while (objs.length < n) {
      if (preview && objs.length === n - 1) api.preview = (c) => { const h = api.pickAt ? api.pickAt(c, false) : null; const o = h != null ? tanObj(api, { id: h, pt: c }) : null; const t = o && tangentCircle([...objs, o]); return t ? [{ type: 'circle', cx: t.c.x, cy: t.c.y, r: t.r, ...(planes[0] ? { plane: planes[0] } : {}) }] : []; };
      const r = yield req('entity', `Specify point on object for ${words[objs.length]} tangent of circle`);
      api.preview = null;
      if (!r || r.id == null) return null;
      const o = tanObj(api, r);
      if (!o) { api.log('Select a line, circle, arc or polyline.'); continue; }
      const pl = (api.get(r.id) || {}).plane || null;
      if (planes.length && JSON.stringify(pl) !== JSON.stringify(planes[0]) && !(level(pl) && level(planes[0]))) { api.log('This object does not lie on the plane of the first one. Select another.'); continue; }
      objs.push(o); planes.push(pl);
    }
    objs.plane = planes[0];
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
      api.add({ type: 'circle', cx: t.c.x, cy: t.c.y, r: t.r, ...(objs.plane ? { plane: Ent.clone(objs.plane) } : {}) });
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
      if (api.S.polyMark !== false) { const k = plineCentre({ pts }); addCenterMark(api, k.c, k.r); }
      api.add({ type: 'pline', closed: true, pts });      // after its mark, so that L (last) means the polygon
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
      if (rr > 1e-9) done(polygonPts(c, sides, rr, mode, q.typed ? flatBottom + axisTurn(api) : G.angle(c, q)));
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
    const h = yield req('distance', `Specify height <${Ent.len(api.S.textHeight)}>`, { base: p, default: api.S.textHeight });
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
    let a, b, pickedId = null;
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
        pickedId = r.id;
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
    const U = typeof window !== 'undefined' && window.WebCADUpdates;
    const list = pickedId != null ? [api.get(pickedId)] : (api.visibleEntities ? api.visibleEntities() : []);
    const assoc = U && U.assocForEnds ? U.assocForEnds(list, pickedId, a, b) : null;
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
    const mk = (c) => ({ type: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: c.x, oy: c.y, rot: rotFor(c), ...(over ? { text: over } : {}), ...(assoc ? { assoc } : {}), dimstyle: api.S.dimStyle });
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

  const activeCmdPlane = () => {
    const W0 = typeof window !== 'undefined' ? window.WebCAD : null;
    const c = W0 && W0._int && W0._int.cmd ? W0._int.cmd() : null;
    return c && c.plane !== undefined ? c.plane : null;
  };
  const xf = (e, m) => (Ent.transformInPlane ? Ent.transformInPlane(e, m, activeCmdPlane()) : Ent.transform(e, m));
  const shiftZ = (e, dz) => {
    if (!dz || Math.abs(dz) < 1e-12) return e;
    return Ent.transformInPlane ? Ent.transformInPlane(e, [1, 0, 0, 1, 0, dz], { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } }) : e;
  };

  function* MOVE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const orig = ids.map((id) => api.get(id));
    const base = yield req('point', 'Specify base point or [Displacement] <Displacement>', { options: ['Displacement'] });
    let M = null, dz = 0;
    if (opt(base) === 'Displacement' || base == null) {
      const d = yield req('point', 'Specify displacement <0,0,0>', { default: P(0, 0) });
      if (!isPt(d)) return;
      M = G.mTranslate(d.x, d.y);
      if (!activeCmdPlane()) dz = d.z || 0;
    } else if (isPt(base)) {
      api.preview = (c) => orig.map((e) => xf(e, G.mTranslate(c.x - base.x, c.y - base.y)));
      const p = yield req('point', 'Specify second point of displacement or <use first point as displacement>', { base });
      api.preview = null;
      M = isPt(p) ? G.mTranslate(p.x - base.x, p.y - base.y) : G.mTranslate(base.x, base.y);
      if (!activeCmdPlane()) dz = isPt(p) ? ((p.z || 0) - (base.z || 0)) : (base.z || 0);
    } else return;
    ids.forEach((id) => api.replace(id, shiftZ(xf(api.get(id), M), dz)));
    api.log(`${ids.length} object(s) moved.`);
  }

  function* COPY(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const orig = ids.map((id) => api.get(id));
    let base = null;
    for (;;) {
      const r = yield req('point', 'Specify base point or [Displacement/mOde] <Displacement>', { options: ['Displacement', 'mOde'] });
      if (opt(r) === 'mOde') {
        const mk = yield req('keyword', `Enter a copy mode option [Single/Multiple] <${api.S.copyMode || 'Multiple'}>`, { options: ['Single', 'Multiple'], default: { option: api.S.copyMode || 'Multiple' } });
        if (opt(mk)) api.S.copyMode = opt(mk);
        continue;
      }
      if (opt(r) === 'Displacement' || r == null) {
        const d = yield req('point', 'Specify displacement <0,0,0>', { default: P(0, 0) });
        if (!isPt(d)) return;
        const dz = !activeCmdPlane() ? (d.z || 0) : 0;
        orig.forEach((e) => { const t = shiftZ(xf(e, G.mTranslate(d.x, d.y)), dz); delete t.id; api.add(t); });
        api.log(`${ids.length} object(s) copied.`);
        return;
      }
      if (isPt(r)) { base = r; break; }
      return;
    }
    const batches = [];
    let total = 0;
    for (;;) {
      api.preview = (c) => orig.map((e) => xf(e, G.mTranslate(c.x - base.x, c.y - base.y)));
      const p = yield req('point', 'Specify second point of displacement or [Array/Exit/Undo] <exit>', { base, options: ['Array', 'Exit', 'Undo'] });
      if (opt(p) === 'Undo') {
        const prev = batches.pop();
        if (prev) { prev.forEach((id) => api.remove(id)); total -= prev.length; }
        else api.log('Nothing to undo.');
        continue;
      }
      if (opt(p) === 'Array') {
        const cnt = yield req('number', 'Enter number of items to array');
        const N = Math.round(+cnt);
        if (!isFinite(N) || N < 2) { api.log('Need at least 2 items.'); continue; }
        api.preview = (c) => {
          const out = [], dx = c.x - base.x, dy = c.y - base.y;
          for (let i = 1; i < N; i++) for (const e of orig) out.push(xf(e, G.mTranslate(dx * i, dy * i)));
          return out;
        };
        const sp = yield req('point', 'Specify second point or [Fit]', { base, options: ['Fit'] });
        let fit = false, endPt = sp;
        if (opt(sp) === 'Fit') {
          fit = true;
          api.preview = (c) => {
            const out = [], dx = (c.x - base.x) / (N - 1), dy = (c.y - base.y) / (N - 1);
            for (let i = 1; i < N; i++) for (const e of orig) out.push(xf(e, G.mTranslate(dx * i, dy * i)));
            return out;
          };
          endPt = yield req('point', 'Specify last point of array', { base });
        }
        if (!isPt(endPt)) continue;
        const stepX = fit ? (endPt.x - base.x) / (N - 1) : (endPt.x - base.x);
        const stepY = fit ? (endPt.y - base.y) / (N - 1) : (endPt.y - base.y);
        const added = [];
        for (let i = 1; i < N; i++) {
          orig.forEach((e) => { const t = xf(e, G.mTranslate(stepX * i, stepY * i)); delete t.id; const a = api.add(t); if (a && a.id) added.push(a.id); });
        }
        batches.push(added); total += added.length;
        if (api.S.copyMode === 'Single') break;
        continue;
      }
      if (opt(p) === 'Exit' || !isPt(p)) break;
      const dz = !activeCmdPlane() ? ((p.z || 0) - (base.z || 0)) : 0;
      const added = [];
      orig.forEach((e) => { const t = shiftZ(xf(e, G.mTranslate(p.x - base.x, p.y - base.y)), dz); delete t.id; const a = api.add(t); if (a && a.id) added.push(a.id); });
      batches.push(added); total += added.length;
      if (api.S.copyMode === 'Single') break;
    }
    api.preview = null;
    if (total) api.log(`${total} object(s) copied.`);
  }

  function* ROTATE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) return;
    const orig = ids.map((id) => api.get(id));
    let copy = false, refAng = 0;
    for (;;) {
      api.preview = (c) => orig.map((e) => xf(e, G.mRotate(base, G.angle(base, c) - refAng)));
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
      orig.forEach((e) => { const t = xf(e, m); if (copy) { delete t.id; api.add(t); } else api.replace(e.id, t); });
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
      orig.forEach((e) => { const t = xf(e, G.mScale(base, s)); if (copy) { delete t.id; api.add(t); } else api.replace(e.id, t); });
      api.log(`${ids.length} object(s) ${copy ? 'copied and ' : ''}scaled by ${Ent.fmt(s)}.`);
    };
    for (;;) {
      api.preview = (c) => { const s = G.dist(base, c); return s > 1e-9 ? orig.map((e) => xf(e, G.mScale(base, s))) : []; };
      const s = yield req('distance', `Specify scale factor${copy ? ' (copy)' : ''}`, { base, options: ['Copy', 'Reference'] });
      if (opt(s) === 'Copy') { copy = !copy; continue; }
      if (opt(s) === 'Reference') {
        const r1 = yield req('distance', 'Specify reference length <1>', { default: 1 });
        if (typeof r1 !== 'number' || r1 <= 0) return;
        api.preview = (c) => { const k = G.dist(base, c) / r1; return k > 1e-9 ? orig.map((e) => xf(e, G.mScale(base, k))) : []; };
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
    api.preview = (c) => (G.dist(a, c) > 1e-9 ? orig.map((e) => xf(e, G.mMirror(a, c))) : []);
    const b = yield req('point', 'Specify second point of mirror line', { base: a });
    if (!isPt(b) || G.dist(a, b) < 1e-9) return;
    const m = G.mMirror(a, b);
    api.preview = () => orig.map((e) => xf(e, m));
    const k = yield req('keyword', 'Erase source objects? <No>', { options: ['Yes', 'No'] });
    const erase = opt(k) === 'Yes';
    orig.forEach((e) => { const t = xf(e, m); if (erase) api.replace(e.id, t); else { delete t.id; api.add(t); } });
  }

  function* ERASE(api) {
    const ids = yield* selectObjects(api);
    if (!ids) return;
    removeAll(api, ids);
    api.log(`${ids.length} object(s) erased.`);
  }

  function throughDist(e, pt) {
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
      return Math.abs(G.dot(G.sub(pt, a), G.perp(G.norm(G.sub(b, a)))));
    }
    if (e.type === 'circle' || e.type === 'arc') return Math.abs(G.dist(pt, P(e.cx, e.cy)) - e.r);
    return Ent.hitDist(e, pt);
  }

  function* OFFSET(api) {
    let through = false, eraseSrc = !!api.S.offsetErase, layerOpt = api.S.offsetLayer || 'Source';
    let d = api.S.offsetDist || 10;
    for (;;) {
      const r = yield req('distance', `Specify offset distance or [Through/Erase/Layer] <${Ent.len(d)}>`, { default: d, options: ['Through', 'Erase', 'Layer'] });
      if (opt(r) === 'Through') { through = true; break; }
      if (opt(r) === 'Erase') {
        const ek = yield req('keyword', `Erase source object after offsetting? [Yes/No] <${eraseSrc ? 'Yes' : 'No'}>`, { options: ['Yes', 'No'], default: { option: eraseSrc ? 'Yes' : 'No' } });
        eraseSrc = opt(ek) === 'Yes'; api.S.offsetErase = eraseSrc;
        continue;
      }
      if (opt(r) === 'Layer') {
        const lk = yield req('keyword', `Enter layer option for offset objects [Current/Source] <${layerOpt}>`, { options: ['Current', 'Source'], default: { option: layerOpt } });
        if (opt(lk)) { layerOpt = opt(lk); api.S.offsetLayer = layerOpt; }
        continue;
      }
      if (typeof r !== 'number' || r <= 0) return;
      d = r; api.S.offsetDist = d;
      break;
    }
    const history = [];
    for (;;) {
      api.preview = null;
      const r = yield req('entity', 'Select object to offset or [Exit/Undo] <Exit>', { options: ['Exit', 'Undo'] });
      if (opt(r) === 'Undo') {
        const h = history.pop();
        if (!h) { api.log('Nothing to undo.'); continue; }
        if (h.addedId) api.remove(h.addedId);
        if (h.removed) api.add(h.removed);
        continue;
      }
      if (opt(r) === 'Exit' || !r || !r.id) return;
      const e = api.get(r.id);
      if (!['line', 'circle', 'arc', 'pline'].includes(Ent.openCurve(e).type)) { api.log('Cannot offset that object.'); continue; }
      api.highlight = [e.id];
      const hasEPl = Ent.hasPlane && Ent.hasPlane(e);
      const localC = (c) => (hasEPl && !activeCmdPlane() ? (in3DView() ? Ent.planeFrom3D(e.plane, c) : onObject(e, c)) : c);
      api.preview = (c) => { const lc = localC(c); const dd = through ? throughDist(e, lc) : d; const t = dd > 1e-9 ? Ent.offset(e, dd, lc) : null; return t ? [t] : []; };
      const side = yield req('point', through ? 'Specify through point' : 'Specify point on side to offset');
      api.highlight = [];
      if (!isPt(side)) return;
      const ls = localC(side);
      const dd = through ? throughDist(e, ls) : d;
      const t = dd > 1e-9 ? Ent.offset(e, dd, ls) : null;
      if (!t) { api.log('Offset not possible.'); continue; }
      if (hasEPl && !t.plane) t.plane = Ent.clone(e.plane);
      if (layerOpt === 'Current' && api.currentLayer) t.layer = api.currentLayer();
      const added = api.add(t);
      let removed = null;
      if (eraseSrc && (!api.editable || api.editable(e.id))) { removed = e; api.remove(e.id); }
      history.push({ addedId: added && added.id, removed });
    }
  }

  const in3DView = () => typeof window !== 'undefined' && !!(window.View3D && window.View3D.active && window.View3D.active());
  /* a point clicked in the plan view, in the coordinates of the object it was clicked on (an object at a height has those of the drawing) */
  const onObject = (e, p) => (p && e && !in3DView() && Ent.hasPlane && Ent.hasPlane(e) && !Ent.isRaised(e) ? Ent.planeFromPlan(e.plane, p) : p);
  /* Trim / Extend helpers */
  function cuttingPrims(api, ids, excludeId) {
    const src = ids && ids.length ? ids.map((id) => api.get(id)) : api.visibleEntities();
    const target = excludeId != null ? api.get(excludeId) : null;
    const tp = target && Ent.hasPlane && Ent.hasPlane(target) ? target.plane : null;
    const samePl = (a, b) => {
      if (!a && !b) return true;
      if (!a || !b) return false;
      const n1 = Ent.planeNormal3 ? Ent.planeNormal3(a) : { x: 0, y: 0, z: 1 };
      const n2 = Ent.planeNormal3 ? Ent.planeNormal3(b) : { x: 0, y: 0, z: 1 };
      if (Math.abs(n1.x * n2.x + n1.y * n2.y + n1.z * n2.z) < 1 - 1e-5) return false;
      return Math.abs((a.o.x - b.o.x) * n2.x + (a.o.y - b.o.y) * n2.y + ((a.o.z || 0) - (b.o.z || 0)) * n2.z) < 1e-4;
    };
    const out = [];
    for (const e of src) {
      if (!e || e.id === excludeId) continue;
      const ep = Ent.hasPlane && Ent.hasPlane(e) ? e.plane : null;
      if (target && !samePl(ep, tp) && in3DView()) continue;      // in plan, objects at other heights cut where they are seen to cross
      for (const pr of target || !in3DView() ? Ent.planPrims(e, tp) : Ent.geomPrims(e)) out.push(pr);
    }
    return out;
  }

  /* A polyline, spline or ellipse as a path with one parameter: u counts its pieces (an ellipse: its angle). It can be
     asked for a point, for the place nearest to a point, for its crossings with other objects, and for a piece of
     itself, which keeps its kind, its arcs and its shape. */
  function course(e) {
    const strip = (o) => { const t = { ...o }; delete t.id; return t; };
    const wrap = (o) => ({ ...o, crossings: (prims) => { const us = prims.flatMap(o.hits).map((u) => (o.closed && u > o.N - 1e-9 ? 0 : Math.min(o.N, Math.max(0, u)))).sort((a, b) => a - b), tol = 1e-7 * Math.max(1, o.N); return us.filter((u, i) => !i || u - us[i - 1] > tol); } });
    /* a place where the curve goes through a piece of another object, found between two samples and then sharpened */
    const cross = (at, N, n) => {
      const pts = Array.from({ length: n + 1 }, (_, i) => at(N * i / n));
      return (pr) => {
        const seg = pr.k === 'seg', d = seg ? G.sub(pr.b, pr.a) : null, L = seg ? G.len(d) : 0; if (seg && L < 1e-12) return [];
        const f = seg ? (p) => G.cross(d, G.sub(p, pr.a)) / L : (p) => G.dist(p, pr.c) - pr.r, out = [];
        let a = f(pts[0]);
        for (let i = 1; i <= n; i++) {
          const b = f(pts[i]);
          if (a === 0 || a * b < 0) {
            let lo = N * (i - 1) / n, hi = N * i / n, fa = a; if (a !== 0) for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2, fm = f(at(m)); if (fm === 0) { lo = hi = m; break; } if (fa * fm < 0) hi = m; else { lo = m; fa = fm; } } else hi = lo;
            const u = (lo + hi) / 2, q = at(u), on = seg ? (() => { const t = G.projT(q, pr.a, pr.b); return t > -1e-9 && t < 1 + 1e-9; })() : pr.k === 'circ' || G.angInArc(G.angle(pr.c, q), pr.a1, pr.a2); if (on) out.push(u);
          }
          a = b;
        }
        return out;
      };
    };
    const nearest = (at, N, n) => (p) => { let u = 0, bd = Infinity; for (let i = 0; i <= n; i++) { const d = G.dist(at(N * i / n), p); if (d < bd) { bd = d; u = N * i / n; } } let h = N / n; for (let k = 0; k < 50; k++) { h /= 1.6; for (const v of [Math.max(0, u - h), Math.min(N, u + h)]) { const d = G.dist(at(v), p); if (d < bd) { bd = d; u = v; } } } return u; };
    if (e.type === 'pline' && e.pts && e.pts.length > 1) {
      const n = e.pts.length, N = e.closed ? n : n - 1, V = e.pts.map((q) => (Array.isArray(q) ? P(q[0], q[1]) : P(q.x, q.y)));
      const segs = Array.from({ length: N }, (_, i) => { const a = V[i], b = V[(i + 1) % n], bul = (e.bulges && e.bulges[i]) || 0; return Math.abs(bul) > 1e-12 && G.dist(a, b) > 1e-12 ? { a, b, bul, arc: Ent.bulgeArc(a, b, bul), th: 4 * Math.atan(bul) } : { a, b, bul: 0 }; });
      const frac = (g, p) => { if (!g.arc) return G.projT(p, g.a, g.b); const w = Math.abs(g.th), s = G.normAng(g.bul > 0 ? G.angle(g.arc.c, p) - G.angle(g.arc.c, g.a) : G.angle(g.arc.c, g.a) - G.angle(g.arc.c, p)); return (s > (w + G.TAU) / 2 ? s - G.TAU : s) / w; };
      const on = (g, t) => (g.arc ? G.polar(g.arc.c, G.angle(g.arc.c, g.a) + t * g.th, g.arc.r) : G.lerp(g.a, g.b, t));
      const at = (u) => { const i = Math.min(N - 1, Math.max(0, Math.floor(u))), t = u - i; return t === 0 ? segs[i].a : t >= 1 ? segs[i].b : on(segs[i], t); };
      return wrap({ N, closed: !!e.closed, at, segs,
        near: (p) => { let u = 0, bd = Infinity; segs.forEach((g, i) => { const t = Math.max(0, Math.min(1, frac(g, p))), d = G.dist(p, on(g, t)); if (d < bd) { bd = d; u = i + t; } }); return u; },
        hits: (pr) => segs.flatMap((g, i) => (g.arc ? Ent.circleVsPrim(g.arc.c, g.arc.r, pr).map((q) => frac(g, q)) : G.dist(g.a, g.b) < 1e-12 ? [] : Ent.lineVsPrim(g.a, g.b, pr)).filter((t) => t > -1e-9 && t < 1 + 1e-9).map((t) => i + Math.max(0, Math.min(1, t)))),
        cut: (u0, u1) => {
          const pts = [], bul = []; let u = u0;
          while (u < u1 - 1e-9) {
            const i = Math.floor(u + 1e-9), g = segs[i % N], t0 = Math.max(0, u - i), t1 = Math.min(1, u1 - i), a = t0 < 1e-9 ? g.a : on(g, t0); if (t1 - t0 < 1e-12) break;
            pts.push(P(a.x, a.y)); bul.push(!g.arc ? 0 : t0 < 1e-9 && t1 > 1 - 1e-9 ? g.bul : Math.tan((t1 - t0) * g.th / 4)); u = i + t1; if (u >= u1 - 1e-9) { const b = t1 > 1 - 1e-9 ? g.b : on(g, t1); pts.push(P(b.x, b.y)); bul.push(0); }
          }
          const { bulges, ...rest } = strip(e); return pts.length < 2 ? null : { ...rest, closed: false, pts, ...(bul.some((b) => b) ? { bulges: bul } : {}) };
        } });
    }
    if (e.type === 'ellipse') {
      const closed = e.a1 == null, a0 = closed ? 0 : e.a1, N = closed ? G.TAU : G.normAng(e.a2 - e.a1) || G.TAU, co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
      const at = (u) => { const x = e.ra * Math.cos(a0 + u), y = e.rb * Math.sin(a0 + u); return P(e.cx + x * co - y * si, e.cy + x * si + y * co); };
      return wrap({ N, closed, at, near: nearest(at, N, 360), hits: cross(at, N, 360), cut: (u0, u1) => ({ ...strip(e), a1: G.normAng(a0 + u0), a2: G.normAng(a0 + u1) }) });
    }
    if (e.type === 'spline' && e.pts && e.pts.length > 1) {
      const B = Ent.splineBeziers(e), N = B.length, bez = ([a, b, c, d], t) => { const w = 1 - t, k = [w * w * w, 3 * w * w * t, 3 * w * t * t, t * t * t]; return P(k[0] * a.x + k[1] * b.x + k[2] * c.x + k[3] * d.x, k[0] * a.y + k[1] * b.y + k[2] * c.y + k[3] * d.y); };
      const at = (u) => { const v = e.closed ? u % N : u, i = Math.min(N - 1, Math.max(0, Math.floor(v))); return bez(B[i], v - i); };
      return wrap({ N, closed: !!e.closed, at, near: nearest(at, N, N * 24), hits: cross(at, N, N * 24),
        /* a spline is held by its points; as many are taken from the old curve as it needs to run where the old one ran */
        cut: (u0, u1) => {
          const knots = [u0]; for (let i = Math.floor(u0 + 1e-6) + 1; i < u1 - 1e-6; i++) knots.push(i); knots.push(u1);
          const ref = Array.from({ length: 400 }, (_, i) => at(u0 + (u1 - u0) * i / 399)), box = ref.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]), tol = 2e-5 * Math.hypot(box[2] - box[0], box[3] - box[1]);
          let best = null;
          for (const m of [1, 2, 4, 8, 16]) {
            const us = knots.flatMap((k, i) => (i ? Array.from({ length: m }, (_, j) => knots[i - 1] + (k - knots[i - 1]) * (j + 1) / m) : [k])); best = { ...strip(e), closed: false, pts: us.map((u) => { const p = at(u); return P(p.x, p.y); }) };
            const q = course(best); if (ref.every((p) => G.dist(p, q.at(q.near(p))) <= tol)) break;
          }
          return best;
        } });
    }
    return null;
  }
  /* what TRIM takes away at a point, and what stays: null when nothing crosses it */
  function trimCourse(e, pick, prims, allowWhole) {
    const c = course(e); if (!c) return undefined;
    const eps = 1e-7 * Math.max(1, c.N), us = c.crossings(prims).filter((u) => c.closed || (u > eps && u < c.N - eps)), up = c.near(pick);
    if (us.length < (c.closed ? 2 : 1)) return allowWhole ? { gone: e, keep: [] } : null;
    if (c.closed) { let i = us.findIndex((u) => u > up); if (i < 0) i = 0; const hi = us[i], lo = us[(i - 1 + us.length) % us.length]; return { gone: c.cut(lo, hi > lo ? hi : hi + c.N), keep: [c.cut(hi, lo > hi ? lo : lo + c.N)] }; }
    const lo = us.filter((u) => u <= up).pop() || 0, hi = us.find((u) => u > up) || c.N;
    return { gone: c.cut(lo, hi), keep: [lo > eps ? c.cut(0, lo) : null, hi < c.N - eps ? c.cut(hi, c.N) : null].filter(Boolean) };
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
    const t = trimCourse(e, pick, prims, allowWhole); return t && t.keep;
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
    const t = trimCourse(e, pick, prims, allowWhole); return t && t.gone ? [{ ...t.gone, ...style }] : [];
  }

  /* TRIM / EXTEND by a drag: the objects a fence (open path) crosses, with the exact crossing
     point on each, in order along the fence; or one point per object inside a crossing window */
  const TRIMMABLE = ['line', 'circle', 'arc', 'pline', 'spline', 'ellipse'];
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
      for (const pr of in3DView() ? Ent.geomPrims(e) : Ent.planPrims(e)) for (let k = 1; k < fence.length; k++) {
        for (const t of Ent.lineVsPrim(fence[k - 1], fence[k], pr)) {
          if (t < -1e-9 || t > 1 + 1e-9) continue;
          const pt = G.lerp(fence[k - 1], fence[k], t);
          if (!out.some((o) => o.id === e.id && G.dist(o.at, pt) < 1e-9)) out.push({ id: e.id, pt: onObject(e, pt), at: pt, s: k - 1 + t });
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
      for (const pr of in3DView() ? Ent.geomPrims(e) : Ent.planPrims(e)) for (const pl of Ent.tessAll(pr)) for (let i = 1; i < pl.length; i++) {
        const c = clipSeg(pl[i - 1], pl[i], R);
        if (!c) continue;
        let m = G.lerp(c[0], c[1], 0.5);
        if (pr.k !== 'seg') m = G.polar(pr.c, G.angle(pr.c, m), pr.r);
        const d = G.dist(m, mid);
        if (d < bd) { bd = d; best = m; }
      }
      if (best) out.push({ id: e.id, pt: onObject(e, best) });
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
    const undoLog = [];
    /* the part of a hatch around the point, between the cutting edges. The net of edges is kept while nothing changes */
    let hatchNet = null;
    const hatchParts = (id, pt) => { const h = api.get(id), n = api.allEntities ? api.allEntities().length : -1; if (!hatchNet || hatchNet.h !== h || hatchNet.n !== n || hatchNet.edges !== edgeIds) hatchNet = { h, n, edges: edgeIds, net: HatchEdit.net(h.loops, cuttingPrims(api, edgeIds, id)) }; return HatchEdit.split(hatchNet.net, pt); };
    const trimAt = (id, pt, quiet) => {
      const e = api.get(id);
      if (!e) return null;
      if (!api.editable(e.id)) { if (!quiet) api.log('Object is on a locked layer.'); return null; }
      if (e.type !== 'hatch') hatchNet = null;
      const origSnap = api.get(id);
      if (e.type === 'hatch') {
        const c = hatchParts(id, pt);
        if (!c) { if (!quiet) api.log('Object does not intersect a cutting edge.'); return null; }
        if (c.whole) { if (!allowWhole) { if (!quiet) api.log('Object does not intersect a cutting edge.'); return null; } api.remove(id); undoLog.push({ removed: [origSnap], addedIds: [] }); return []; }
        const { assoc, ...rest } = origSnap; api.replace(id, { ...rest, loops: c.rest }); undoLog.push({ replaced: origSnap }); return [id];
      }
      const res = trimEntity(e, pt, cuttingPrims(api, edgeIds, id), allowWhole);
      if (res === undefined) { if (!quiet) api.log('Cannot trim that object.'); return null; }
      if (res === null) { if (!quiet) api.log('Object does not intersect a cutting edge.'); return null; }
      api.remove(id);
      const made = res.map((x) => { const t = { ...x }; delete t.id; const a = api.add(t); return a && a.id; }).filter(Boolean);
      undoLog.push({ removed: [origSnap], addedIds: made });
      // a trimmed cutting edge stays a cutting edge: its pieces replace it
      if (edgeIds && edgeIds.includes(id)) { edgeIds = edgeIds.filter((x) => x !== id).concat(made); api.highlight = edgeIds; }
      return made;
    };
    // a fence or window: every object it crosses, one after the other (an object crossed twice is cut twice)
    const trimMany = (picks) => {
      const now = new Map();
      let n = 0;
      const before = undoLog.length;
      for (const { id, pt } of picks) {
        const cur = now.has(id) ? now.get(id) : [id];
        let best = null, bd = Infinity;
        for (const c of cur) { const e = api.get(c); if (!e) continue; const d = Ent.hitDist({ ...e, plane: undefined }, pt); if (d < bd) { bd = d; best = c; } }
        if (best == null || bd > 1e-6 * (1 + Math.abs(pt.x) + Math.abs(pt.y))) continue;   // that part is already gone
        const made = trimAt(best, pt, true);
        if (!made) continue;
        n++;
        now.set(id, cur.filter((c) => c !== best).concat(made));
      }
      if (undoLog.length > before + 1) {
        const chunk = undoLog.splice(before);
        undoLog.push({ batch: chunk });
      }
      api.log(n ? `${n} segment${n > 1 ? 's' : ''} trimmed.` : 'Nothing to trim there.');
    };
    const undoOne = (entry) => {
      if (!entry) return; hatchNet = null;
      if (entry.replaced) { api.replace(entry.replaced.id, entry.replaced); return; }
      if (entry.batch) { for (let i = entry.batch.length - 1; i >= 0; i--) undoOne(entry.batch[i]); return; }
      for (const id of entry.addedIds || []) api.remove(id);
      for (const ent of entry.removed || []) { const t = { ...ent }; delete t.id; api.add(t); }
    };
    const piecesAt = (he, c, hid) => {
      if (!he) return [];
      if (he.type === 'hatch') { const h = hatchParts(hid, c), l = h && (h.whole ? (allowWhole ? he.loops : []) : h.cut); return (l || []).map((pts) => ({ type: 'pline', closed: true, pts, _color: '#ff6b6b', _dash: [5, 3], _width: 2.5, ...(he.plane ? { plane: he.plane } : {}) })); }
      return trimCutSegments(he, c, cuttingPrims(api, edgeIds, hid), allowWhole);
    };
    try {
      for (;;) {
        api.preview = (c) => {
          const dp = dragPicks(api);
          if (dp) return dp.flatMap(({ id, pt }) => piecesAt(api.get(id), pt, id));
          const hid = api.pickAt ? api.pickAt(c, true) : null;
          const he = hid ? api.get(hid) : null; return he ? piecesAt(he, onObject(he, c), hid) : [];
        };
        const r = yield req('entity', 'Select object to trim or drag across objects or [Fence/Crossing/eRase/Undo] <exit>', { options: ['Fence', 'Crossing', 'eRase', 'Undo'], fence: true });
        if (opt(r) === 'Undo') {
          const last = undoLog.pop();
          if (last) undoOne(last); else api.log('Nothing to undo.');
          continue;
        }
        if (opt(r) === 'eRase') {
          const eids = yield* selectObjects(api, 'Select objects to erase');
          if (eids && eids.length) {
            const snaps = eids.map((id) => api.get(id)).filter(Boolean);
            eids.forEach((id) => api.remove(id));
            undoLog.push({ removed: snaps, addedIds: [] });
            api.log(`${snaps.length} object(s) erased.`);
          }
          continue;
        }
        let area = r && (r.fence || r.rect || r.picks) ? r : null;
        if (opt(r) === 'Fence') area = yield* askFence(api);
        else if (opt(r) === 'Crossing') area = yield* askCrossing(api);
        else if (!r || (!r.id && !area)) break;
        if (area) { trimMany(areaPicks(api, area)); continue; }
        trimAt(r.id, r.pt, false);
      }
    } finally { api.preview = null; api.highlight = []; }
  }

  function extendArcPt(api, edgeIds, e, pt) {
    if (!e || e.type !== 'arc') return null;
    const c = P(e.cx, e.cy), span = G.arcSpan(e.a1, e.a2);
    const ptSpan = G.normAng(G.angle(c, pt) - e.a1);
    const atEnd = ptSpan >= span / 2;
    let bestDelta = null;
    for (const pr of cuttingPrims(api, edgeIds, e.id)) {
      for (const p of Ent.circleVsPrim(c, e.r, pr)) {
        const ang = G.normAng(G.angle(c, p));
        if (atEnd) {
          const d = G.normAng(ang - e.a2);
          if (d > 1e-6 && d < G.TAU - span - 1e-6 && (bestDelta == null || d < bestDelta)) bestDelta = d;
        } else {
          const d = G.normAng(e.a1 - ang);
          if (d > 1e-6 && d < G.TAU - span - 1e-6 && (bestDelta == null || d < bestDelta)) bestDelta = d;
        }
      }
    }
    if (bestDelta == null) return null;
    return atEnd ? { atEnd: true, a1: e.a1, a2: G.normAng(e.a2 + bestDelta) } : { atEnd: false, a1: G.normAng(e.a1 - bestDelta), a2: e.a2 };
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

  /* the end of an open polyline or of an elliptical arc, carried on to the next edge: the longer object and the part that is new */
  function extendEnd(api, edgeIds, e, pt) {
    if (e.type === 'pline' && !e.closed && e.pts.length > 1) {
      const c = course(e), atEnd = c.near(pt) >= c.N / 2, g = c.segs[atEnd ? c.N - 1 : 0], tip = atEnd ? g.b : g.a, base = { id: e.id, ...(e.plane ? { plane: e.plane } : {}) }, t = Ent.clone(e), k = atEnd ? t.pts.length - 1 : 0;
      if (!g.arc) { const x = extendLinePt(api, edgeIds, { ...base, type: 'line', x1: g.a.x, y1: g.a.y, x2: g.b.x, y2: g.b.y }, tip); if (!x) return null; t.pts[k] = P(x.p.x, x.p.y); return { e: t, add: { type: 'line', x1: tip.x, y1: tip.y, x2: x.p.x, y2: x.p.y } }; }
      const x = extendArcPt(api, edgeIds, { ...base, type: 'arc', cx: g.arc.c.x, cy: g.arc.c.y, r: g.arc.r, a1: g.arc.a1, a2: g.arc.a2 }, tip); if (!x) return null;
      const q = G.polar(g.arc.c, x.atEnd ? x.a2 : x.a1, g.arc.r); t.pts[k] = P(q.x, q.y); t.bulges = t.pts.map((_, i) => (e.bulges && e.bulges[i]) || 0); t.bulges[atEnd ? k - 1 : 0] = Math.sign(g.bul) * Math.tan(G.arcSpan(x.a1, x.a2) / 4);
      return { e: t, add: { type: 'arc', cx: g.arc.c.x, cy: g.arc.c.y, r: g.arc.r, a1: x.atEnd ? g.arc.a2 : x.a1, a2: x.atEnd ? x.a2 : g.arc.a1 } };
    }
    if (e.type === 'ellipse' && e.a1 != null) {
      const span = G.normAng(e.a2 - e.a1), atEnd = course(e).near(pt) >= span / 2, { a1, a2, ...whole } = e, us = course(whole).crossings(cuttingPrims(api, edgeIds, e.id)), gap = G.TAU - span;
      const d = us.map((u) => G.normAng(atEnd ? u - e.a2 : e.a1 - u)).filter((v) => v > 1e-7 && v < gap - 1e-7).sort((a, b) => a - b)[0]; if (d == null) return null;
      return atEnd ? { e: { ...e, a2: G.normAng(e.a2 + d) }, add: { ...whole, a1: e.a2, a2: G.normAng(e.a2 + d) } } : { e: { ...e, a1: G.normAng(e.a1 - d) }, add: { ...whole, a1: G.normAng(e.a1 - d), a2: e.a1 } };
    }
    return null;
  }

  function* EXTEND(api) {
    const ids = yield req('select', 'Select boundary edges or <select all>');
    const edgeIds = ids && ids.length ? ids : null;
    api.highlight = edgeIds || [];
    const undoLog = [];
    const extendOne = (e, pt) => {
      if (!e) return false;
      if (e.type === 'line') {
        const ext = extendLinePt(api, edgeIds, e, pt);
        if (!ext) return false;
        undoLog.push({ id: e.id, prev: api.get(e.id) });
        api.replace(e.id, ext.atEnd ? { ...e, x2: ext.p.x, y2: ext.p.y } : { ...e, x1: ext.p.x, y1: ext.p.y });
        return true;
      }
      if (e.type === 'arc') {
        const ext = extendArcPt(api, edgeIds, e, pt);
        if (!ext) return false;
        undoLog.push({ id: e.id, prev: api.get(e.id) });
        api.replace(e.id, { ...e, a1: ext.a1, a2: ext.a2 });
        return true;
      }
      const ext = extendEnd(api, edgeIds, e, pt); if (!ext) return false;
      undoLog.push({ id: e.id, prev: api.get(e.id) }); api.replace(e.id, ext.e); return true;
    };
    try {
      for (;;) {
        const extPrev = (he, c) => {
          if (!he) return [];
          if (he.type === 'line') {
            const ext = extendLinePt(api, edgeIds, he, c);
            if (!ext) return [];
            const q = ext.atEnd ? P(he.x2, he.y2) : P(he.x1, he.y1);
            return [{ type: 'line', x1: q.x, y1: q.y, x2: ext.p.x, y2: ext.p.y, ...(he.plane ? { plane: he.plane } : {}), _color: '#4fc3f7', _dash: [5, 3], _width: 2 }];
          }
          if (he.type === 'arc') {
            const ext = extendArcPt(api, edgeIds, he, c);
            if (!ext) return [];
            return [{ type: 'arc', cx: he.cx, cy: he.cy, r: he.r, a1: ext.atEnd ? he.a2 : ext.a1, a2: ext.atEnd ? ext.a2 : he.a1, ...(he.plane ? { plane: he.plane } : {}), _color: '#4fc3f7', _dash: [5, 3], _width: 2 }];
          }
          const ext = extendEnd(api, edgeIds, he, c); return ext ? [{ ...ext.add, id: undefined, ...(he.plane ? { plane: he.plane } : {}), _color: '#4fc3f7', _dash: [5, 3], _width: 2 }] : [];
        };
        api.preview = (c) => {
          const dp = dragPicks(api);
          if (dp) return dp.flatMap(({ id, pt }) => extPrev(api.get(id), pt));
          const hid = api.pickAt ? api.pickAt(c, true) : null;
          const he = hid ? api.get(hid) : null; return extPrev(he, onObject(he, c));
        };
        const r = yield req('entity', 'Select object to extend or drag across objects or [Fence/Crossing/Undo] <exit>', { options: ['Fence', 'Crossing', 'Undo'], fence: true });
        if (opt(r) === 'Undo') {
          const last = undoLog.pop();
          if (!last) { api.log('Nothing to undo.'); continue; }
          if (Array.isArray(last)) { for (let i = last.length - 1; i >= 0; i--) api.replace(last[i].id, last[i].prev); }
          else api.replace(last.id, last.prev);
          continue;
        }
        let area = r && (r.fence || r.rect || r.picks) ? r : null;
        if (opt(r) === 'Fence') area = yield* askFence(api);
        else if (opt(r) === 'Crossing') area = yield* askCrossing(api);
        else if (!r || (!r.id && !area)) break;
        if (area) {
          let n = 0;
          const before = undoLog.length;
          const picks = areaPicks(api, area);
          for (const { id, pt } of picks) {
            const e = api.get(id);
            if (e && api.editable(id) && extendOne(e, pt)) n++;
          }
          if (undoLog.length > before + 1) { const ch = undoLog.splice(before); undoLog.push(ch); }
          api.log(n ? `${n} object${n > 1 ? 's' : ''} extended.` : 'Nothing to extend there.');
          continue;
        }
        if (!r.id) continue;
        const e = api.get(r.id);
        if (!['line', 'arc'].includes(e.type) && !(e.type === 'pline' && !e.closed) && !(e.type === 'ellipse' && e.a1 != null)) { api.log('Lines, arcs, open polylines and elliptical arcs can be extended.'); continue; }
        if (!extendOne(e, r.pt)) { api.log('No boundary found in that direction.'); continue; }
      }
    } finally { api.preview = null; api.highlight = []; }
  }

  /* FILLET between lines, arcs and circles. A circle of the radius that touches both is looked for beside every pair of offset
     curves; the one whose touching points are nearest to the two picks is taken. Lines and arcs are cut or carried on to it,
     circles stay whole. */
  function filletCurves(e1, pt1, e2, pt2, R) {
    const E = [e1, e2], pk = [pt1, pt2], curve = (e) => (e.type === 'line' ? { a: P(e.x1, e.y1), u: G.norm(P(e.x2 - e.x1, e.y2 - e.y1)) } : { c: P(e.cx, e.cy), r: e.r }), K = E.map(curve);
    const beside = (k, d) => (k.c ? [k.r + d, Math.abs(k.r - d)].filter((r, i, a) => r > 1e-9 && (!i || Math.abs(r - a[0]) > 1e-12)).map((r) => ({ c: k.c, r })) : d > 0 ? [1, -1].map((g) => ({ a: G.add(k.a, G.mul(G.perp(k.u), g * d)), u: k.u })) : [k]);
    const meet = (p, q) => {
      if (!p.c && !q.c) { const x = G.llInt(p.a, G.add(p.a, p.u), q.a, G.add(q.a, q.u)); return x ? [x.p] : []; }
      if (p.c && q.c) { const d = G.dist(p.c, q.c); if (d < 1e-12) return []; const a = (d * d + p.r * p.r - q.r * q.r) / (2 * d), h2 = p.r * p.r - a * a; if (h2 < -1e-9 * p.r * p.r) return []; const h = Math.sqrt(Math.max(0, h2)), u = G.mul(G.sub(q.c, p.c), 1 / d), m = G.add(p.c, G.mul(u, a)); return h < 1e-9 ? [m] : [G.add(m, G.mul(G.perp(u), h)), G.sub(m, G.mul(G.perp(u), h))]; }
      const l = p.c ? q : p, o = p.c ? p : q, t = G.dot(G.sub(o.c, l.a), l.u), f = G.add(l.a, G.mul(l.u, t)), h2 = o.r * o.r - G.dist(f, o.c) ** 2; if (h2 < -1e-9 * o.r * o.r) return []; const h = Math.sqrt(Math.max(0, h2)); return h < 1e-9 ? [f] : [G.add(f, G.mul(l.u, h)), G.sub(f, G.mul(l.u, h))];
    };
    const touch = (k, C) => { if (!k.c) return G.add(k.a, G.mul(k.u, G.dot(G.sub(C, k.a), k.u))); const d = G.dist(k.c, C); if (d < 1e-9) return null; const u = G.mul(G.sub(C, k.c), 1 / d), far = Math.abs(d - (R - k.r)) < 1e-6 * (1 + R) && R > k.r; return G.add(k.c, G.mul(u, far ? -k.r : k.r)); };
    const all = [];
    for (const p of beside(K[0], R)) for (const q of beside(K[1], R)) for (const C of meet(p, q)) {
      const T = K.map((k) => (R > 0 ? touch(k, C) : C)); if (T.some((t) => !t) || (R > 0 && (T.some((t) => Math.abs(G.dist(t, C) - R) > 1e-6 * (1 + R)) || G.dist(T[0], T[1]) < 1e-9))) continue;
      let join = null, into = null;
      if (R > 0) { let a1 = G.angle(C, T[0]), a2 = G.angle(C, T[1]); const ccw = G.normAng(a2 - a1) <= Math.PI; into = [0, 1].map((i) => { const a = i ? a2 : a1, g = (i ? -1 : 1) * (ccw ? 1 : -1); return P(-Math.sin(a) * g, Math.cos(a) * g); }); if (!ccw) [a1, a2] = [a2, a1]; join = { type: 'arc', cx: C.x, cy: C.y, r: R, a1, a2 }; }
      /* which side stays: away from the rounding; without one the side that was picked */
      const keep = E.map((e, i) => {
        if (e.type === 'circle') return { ok: true };
        if (e.type === 'line') { const d = into ? G.mul(into[i], -1) : G.norm(G.sub(pk[i], T[i])), a = P(e.x1, e.y1), b = P(e.x2, e.y2), first = G.dot(G.sub(a, T[i]), d) >= G.dot(G.sub(b, T[i]), d), far = first ? a : b; return { ok: G.dot(G.sub(pk[i], T[i]), d) > -1e-9 && G.dot(G.sub(far, T[i]), d) > 1e-9, e: first ? { ...e, x2: T[i].x, y2: T[i].y } : { ...e, x1: T[i].x, y1: T[i].y } }; }
        const a = G.angle(K[i].c, T[i]), up = into ? G.dot(into[i], P(-Math.sin(a), Math.cos(a))) < 0 : G.normAng(G.angle(K[i].c, pk[i]) - a) < Math.PI, o = up ? { ...e, a1: a } : { ...e, a2: a };
        return { ok: G.angInArc(G.angle(K[i].c, pk[i]), o.a1, o.a2) && G.arcSpan(o.a1, o.a2) > 1e-9, e: o };
      });
      all.push({ keep, join, bad: keep.filter((k) => !k.ok).length, d: G.dist(T[0], pt1) + G.dist(T[1], pt2) });
    }
    const best = all.filter((a) => !a.bad).sort((a, b) => a.d - b.d)[0]; if (!best) return { err: R > 0 ? `No rounding of radius ${Ent.len(R)} fits between these objects there.` : 'These objects do not meet.' };
    return { n1: best.keep[0].e, n2: best.keep[1].e, join: best.join };
  }
  /* two parallel lines are joined by a half circle at the end of the first one that is nearer to the pick */
  function filletParallel(e1, pt1, e2) {
    const a = P(e1.x1, e1.y1), b = P(e1.x2, e1.y2), start = G.dist(a, pt1) <= G.dist(b, pt1), T = start ? a : b, far = start ? b : a, c = P(e2.x1, e2.y1), d = P(e2.x2, e2.y2), Q = G.lerp(c, d, G.projT(T, c, d)), w = G.dist(T, Q); if (w < 1e-9) return { err: 'These lines lie on one another.' };
    const u = G.norm(G.sub(far, T)), first = G.dot(G.sub(c, Q), u) >= G.dot(G.sub(d, Q), u), m = G.mid(T, Q), out = G.angle(m, G.sub(m, u)); let a1 = G.angle(m, T), a2 = G.angle(m, Q); if (!G.angInArc(out, a1, a2)) [a1, a2] = [a2, a1];
    return { n1: e1, n2: first ? { ...e2, x2: Q.x, y2: Q.y } : { ...e2, x1: Q.x, y1: Q.y }, join: { type: 'arc', cx: m.x, cy: m.y, r: w / 2, a1, a2 } };
  }
  /* R: the radius, or for a chamfer [distance on the first, distance on the second] or { d, angle } from the first line */
  function cornerGeom(e1, pt1, e2, pt2, R, isF) {
    if (isF && !(e1.type === 'line' && e2.type === 'line')) return filletCurves(e1, pt1, e2, pt2, R);
    const a1 = P(e1.x1, e1.y1), b1 = P(e1.x2, e1.y2), a2 = P(e2.x1, e2.y1), b2 = P(e2.x2, e2.y2);
    const X = G.llInt(a1, b1, a2, b2);
    if (!X) return isF ? filletParallel(e1, pt1, e2) : { err: 'Lines are parallel.' };
    const x = X.p;
    const dirFrom = (a, b, pick) => {
      const pp = G.lerp(a, b, G.projT(pick, a, b));
      let u = G.norm(G.sub(pp, x));
      if (G.len(u) < 0.5) u = G.norm(G.sub(G.dist(a, x) > G.dist(b, x) ? a : b, x));
      const far = G.dot(G.sub(a, x), u) > G.dot(G.sub(b, x), u) ? a : b;
      return { u, far };
    };
    const s1 = dirFrom(a1, b1, pt1), s2 = dirFrom(a2, b2, pt2);
    const th = Math.acos(Math.max(-1, Math.min(1, G.dot(s1.u, s2.u)))), size = isF ? [R, R] : chamferSides(R, th);
    if (!size) return { err: 'This angle does not fit into this corner.' };
    if (Math.max(...size) <= 1e-9) {
      return {
        l1: { x1: x.x, y1: x.y, x2: s1.far.x, y2: s1.far.y },
        l2: { x1: x.x, y1: x.y, x2: s2.far.x, y2: s2.far.y },
        join: null,
      };
    }
    if (th < 1e-6 || th > Math.PI - 1e-6) return { err: 'Cannot process these lines.' };
    const t = isF ? R / Math.tan(th / 2) : 0;
    const T1 = G.add(x, G.mul(s1.u, isF ? t : size[0])), T2 = G.add(x, G.mul(s2.u, isF ? t : size[1]));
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

  /* the two sides of a chamfer in a corner of angle th */
  function chamferSides(R, th) {
    if (Array.isArray(R)) return R;
    const c = Math.PI - th - R.angle; return R.angle > 0 && c > 1e-6 ? [R.d, R.d * Math.sin(R.angle) / Math.sin(c)] : null;
  }
  /* the corners of a polyline between straight pieces (only: one corner); its arcs stay as they are. n: how many were made, short: how many had no room */
  function cornerPolyline(e, R, isF, only = null) {
    if (!e || e.type !== 'pline' || !e.pts || e.pts.length < 3) return null;
    const n = e.pts.length, V = e.pts.map((q) => P(q.x, q.y)), closed = !!e.closed, bulge = (i) => (e.bulges && e.bulges[i]) || 0, left = V.map((p, i) => G.dist(p, V[(i + 1) % n])), at = new Map(); let short = 0;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
      const h = (i - 1 + n) % n; if ((only != null && i !== only) || bulge(h) || bulge(i)) continue;
      const u1 = G.norm(G.sub(V[h], V[i])), u2 = G.norm(G.sub(V[(i + 1) % n], V[i])), th = Math.acos(Math.max(-1, Math.min(1, G.dot(u1, u2)))); if (th < 1e-6 || th > Math.PI - 1e-6) continue;
      const size = isF ? [R / Math.tan(th / 2), R / Math.tan(th / 2)] : chamferSides(R, th); if (!size || Math.max(...size) <= 1e-9) continue;
      if (size[0] > left[h] + 1e-9 || size[1] > left[i] + 1e-9) { short++; continue; }
      left[h] -= size[0]; left[i] -= size[1]; at.set(i, { T1: G.add(V[i], G.mul(u1, size[0])), T2: G.add(V[i], G.mul(u2, size[1])), b: isF ? Math.tan((Math.PI - th) / 4) * (G.cross(u1, u2) >= 0 ? -1 : 1) : 0 });
    }
    if (!at.size) return short ? { n: 0, short } : null;
    const pts = [], bul = [], put = (p, b) => { if (pts.length && !bul[bul.length - 1] && G.dist(pts[pts.length - 1], p) < 1e-9) bul[bul.length - 1] = b; else { pts.push(P(p.x, p.y)); bul.push(b); } };
    V.forEach((p, i) => { const c = at.get(i); if (c) { put(c.T1, c.b); put(c.T2, bulge(i)); } else put(p, bulge(i)); });
    if (closed && pts.length > 2 && !bul[bul.length - 1] && G.dist(pts[0], pts[pts.length - 1]) < 1e-9) { pts.pop(); bul.pop(); }
    const { bulges, ...rest } = e; return { n: at.size, short, e: { ...rest, pts, ...(bul.some((b) => b) ? { bulges: bul } : {}) } };
  }

  function* corner(api, mode) {
    const isF = mode === 'fillet';
    const dimOpt = isF ? 'Radius' : 'Distance', sizeOpts = isF ? ['Radius'] : ['Distance', 'Angle'];
    if (api.S.trimCorner === undefined) api.S.trimCorner = true;
    const S = api.S, byAngle = () => !isF && S.chamferAngle > 0, second = () => (S.chamferDist2 == null ? S.chamferDist : S.chamferDist2);
    const getR = () => (isF ? S.filletRadius : byAngle() ? { d: S.chamferDist, angle: G.rad(S.chamferAngle) } : [S.chamferDist, second()]);
    const label = () => `Mode = ${S.trimCorner ? 'TRIM' : 'NOTRIM'}, ${isF ? `Radius = ${Ent.len(S.filletRadius)}` : byAngle() ? `Length = ${Ent.len(S.chamferDist)}, Angle = ${Ent.fmt(S.chamferAngle)}` : second() === S.chamferDist ? `Distance = ${Ent.len(S.chamferDist)}` : `Distances = ${Ent.len(S.chamferDist)}, ${Ent.len(second())}`}`;
    function* askSize(o) {
      if (isF) { const r = yield req('distance', `Specify fillet radius <${Ent.len(S.filletRadius)}>`, { default: S.filletRadius }); if (typeof r === 'number' && r >= 0) S.filletRadius = r; return; }
      if (o === 'Angle') {
        const d = yield req('distance', `Specify chamfer length on the first line <${Ent.len(S.chamferDist)}>`, { default: S.chamferDist }); if (typeof d !== 'number' || d < 0) return;
        const a = yield req('number', `Specify chamfer angle from the first line <${Ent.fmt(S.chamferAngle || 45)}>`, { default: S.chamferAngle || 45 }); if (typeof a !== 'number' || !(a > 0 && a < 180)) { api.log('The angle lies between 0 and 180 degrees.', 'err'); return; }
        S.chamferDist = d; S.chamferDist2 = null; S.chamferAngle = a; return;
      }
      const d1 = yield req('distance', `Specify first chamfer distance <${Ent.len(S.chamferDist)}>`, { default: S.chamferDist }); if (typeof d1 !== 'number' || d1 < 0) return;
      S.chamferDist = d1; S.chamferDist2 = null; S.chamferAngle = null;
      const d2 = yield req('distance', `Specify second chamfer distance <${Ent.len(d1)}>`, { default: d1 }); if (typeof d2 === 'number' && d2 >= 0 && d2 !== d1) S.chamferDist2 = d2;
    }
    const undoLog = [];
    const putCorners = (pe, res) => {
      if (res && res.n) { undoLog.push({ replaced: [[pe.id, pe]], joinId: null }); api.replace(pe.id, res.e); }
      if (!res) api.log('This polyline has no corner between straight lines that can take this size.'); else api.log(`${res.n} corner${res.n === 1 ? '' : 's'} ${isF ? 'rounded' : 'chamfered'}${res.short ? `, ${res.short} had no room` : ''}.`);
    };
    /* the piece of a polyline that was picked; two neighbours of one polyline share a corner */
    const pieceOf = (e, pt) => (e && e.type === 'pline' ? Math.min(course(e).N - 1, Math.floor(course(e).near(pt))) : null);
    const cornerOf = (e, i, k) => { const n = course(e).N; return i === k ? null : k === (i + 1) % n && (e.closed || k > i) ? k : i === (k + 1) % n && (e.closed || i > k) ? i : null; };
    const shapes = (a, pa, b, pb) => { const g = cornerGeom(a, pa, b, pb, getR(), isF); return g.l1 ? { n1: { ...a, ...g.l1 }, n2: { ...b, ...g.l2 }, join: g.join } : g; };
    const fits = (e) => e && (e.type === 'line' || (isF && ['arc', 'circle'].includes(e.type))), WORKS = isF ? 'FILLET works on lines, arcs, circles and the corners of a polyline.' : 'CHAMFER works on lines and the corners of a polyline.';
    let multi = false;
    for (;;) {
      let first;
      for (;;) {
        first = yield req('entity', `Select first object or [Undo/Polyline/${sizeOpts.join('/')}/Trim/mUltiple] (${label()})`, { options: ['Undo', 'Polyline', ...sizeOpts, 'Trim', 'mUltiple'] });
        if (opt(first) === 'Undo') {
          const u = undoLog.pop();
          if (!u) { api.log('Nothing to undo.'); continue; }
          if (u.joinId) api.remove(u.joinId);
          for (const [id, prev] of u.replaced) api.replace(id, prev);
          continue;
        }
        if (sizeOpts.includes(opt(first))) { yield* askSize(opt(first)); continue; }
        if (opt(first) === 'Trim') {
          const tk = yield req('keyword', `Enter Trim mode option [Trim/No trim] <${api.S.trimCorner ? 'Trim' : 'No trim'}>`, { options: ['Trim', 'No trim'], default: { option: api.S.trimCorner ? 'Trim' : 'No trim' } });
          if (opt(tk)) api.S.trimCorner = opt(tk) === 'Trim';
          continue;
        }
        if (opt(first) === 'mUltiple') { multi = true; continue; }
        if (opt(first) === 'Polyline') {
          const pr = yield req('entity', 'Select 2D polyline');
          if (pr && pr.id) {
            const pe = api.get(pr.id);
            putCorners(pe, cornerPolyline(pe, getR(), isF));
          }
          if (!multi) return;
          continue;
        }
        break;
      }
      if (!first || !first.id) return;
      const e1 = api.get(first.id);
      const seg1 = pieceOf(e1, first.pt);
      if (!fits(e1) && seg1 == null) { api.log(WORKS); if (!multi) return; continue; }
      api.highlight = [e1.id];
      api.preview = (c) => {
        const hid = api.pickAt ? api.pickAt(c, true) : null; if (!hid) return [];
        const e2 = api.get(hid);
        if (seg1 != null) { const v = hid === e1.id ? cornerOf(e1, seg1, pieceOf(e1, onObject(e1, c))) : null, r = v == null ? null : cornerPolyline(e1, getR(), isF, v); return r && r.n ? [{ ...r.e, id: undefined, _color: '#f2c66d', _width: 2 }] : []; }
        if (hid === e1.id || !fits(e2)) return [];
        const g = shapes(e1, first.pt, e2, onObject(e2, c));
        if (g.err) return [];
        const out = api.S.trimCorner ? [g.n1, g.n2].filter(Boolean).map((e) => ({ ...e, id: undefined, _color: '#6ec6ff', _dash: [4, 3] })) : [];
        if (g.join) out.push({ ...g.join, ...(e1.plane ? { plane: e1.plane } : {}), _color: '#f2c66d', _width: 2 });
        return out;
      };
      let next;
      for (;;) {
        next = yield req('entity', `Select second object or [${sizeOpts.join('/')}]`, { options: sizeOpts });
        if (sizeOpts.includes(opt(next))) { yield* askSize(opt(next)); continue; }
        break;
      }
      api.preview = null;
      api.highlight = [];
      if (!next || !next.id) { if (!multi) return; continue; }
      const e2 = api.get(next.id);
      if (seg1 != null || pieceOf(e2, next.pt) != null) {
        const v = e2.id === e1.id ? cornerOf(e1, seg1, pieceOf(e1, next.pt)) : null;
        if (v == null) api.log(e2.id === e1.id ? 'Pick two neighbouring pieces of the polyline.' : 'A polyline and another object: join them first (JOIN), or explode the polyline (EXPLODE).'); else putCorners(e1, cornerPolyline(e1, getR(), isF, v));
        if (!multi) return; continue;
      }
      if (e2.id === e1.id) { if (!multi) return; continue; }
      if (!fits(e2)) { api.log(WORKS); if (!multi) return; continue; }
      const g = shapes(e1, first.pt, e2, next.pt);
      if (g.err) { api.log(g.err); if (!multi) return; continue; }
      const replaced = [];
      if (api.S.trimCorner) {
        for (const [e, n] of [[e1, g.n1], [e2, g.n2]]) if (n) { replaced.push([e.id, e]); api.replace(e.id, { ...n, id: e.id }); }
      }
      const added = g.join ? api.add({ ...g.join, ...(e1.plane ? { plane: Ent.clone(e1.plane) } : {}), layer: e1.layer }) : null;
      undoLog.push({ replaced, joinId: added && added.id });
      if (!multi) return;
    }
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
    let base = yield req('point', 'Specify base point'); if (base == null) base = yield req('point', 'Specify base point');      // the first Enter ends the selection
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
    ['lt', 'Linetype', null, ['lt', 'ltScale']],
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
    if (isPt(p)) api.log(`X = ${Ent.len(p.x)}     Y = ${Ent.len(p.y)}     Z = ${Ent.len(p.z || 0)}`);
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
    api.log(n ? `${n} object(s) exploded.` : 'Nothing could be exploded. EXPLODE takes blocks, polylines, dimensions, hatches, tables and other objects made of parts.');
  }

  /* ------------------------------------------------ Inquiry / view ------------------------------------------------ */
  function* DIST(api) {
    const a = yield req('point', 'Specify first point');
    if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'line', x1: a.x, y1: a.y, x2: c.x, y2: c.y }];
    const b = yield req('point', 'Specify second point', { base: a });
    if (!isPt(b)) return;
    const f = Ent.len, dx = b.x - a.x, dy = b.y - a.y, dz = (b.z || 0) - (a.z || 0), d3 = Math.hypot(dx, dy, dz);
    const zPart = Math.abs(dz) > 1e-9 ? `,  Delta Z = ${f(dz)}` : '';
    api.log(`Distance = ${f(d3)},  Angle in XY plane = ${Ent.fmt(G.deg(G.normAng(G.angle(a, b))))}°,  Delta X = ${f(dx)},  Delta Y = ${f(dy)}${zPart}`);
  }

  /* the area an object encloses (an open one: closed by a straight line) and its length round; null when it has none. Arcs and curves count exactly */
  function areaOf(e) {
    if (!e) return null; const TAU = G.TAU, seg = (r, th) => r * r * (th - Math.sin(th)) / 2;
    if (e.type === 'circle') return { a: Math.PI * e.r * e.r, p: TAU * e.r, round: true };
    if (e.type === 'arc') { const th = G.arcSpan(e.a1, e.a2); return { a: seg(e.r, th), p: e.r * th + 2 * e.r * Math.abs(Math.sin(th / 2)) }; }
    if (e.type === 'ellipse') { const th = e.a1 == null ? TAU : G.normAng(e.a2 - e.a1) || TAU, c = course(e); return { a: Math.abs(e.ra * e.rb * (th - (e.a1 == null ? 0 : Math.sin(th))) / 2), p: Ent.length(e) + (e.a1 == null ? 0 : G.dist(c.at(0), c.at(c.N))) }; }
    if (e.type === 'pline' && e.pts.length > 1) { const c = course({ ...e, closed: true }); if (e.pts.length < 3 && !c.segs.some((g) => g.arc)) return null; if (!e.closed) { const g = c.segs[c.N - 1]; g.arc = null; g.bul = 0; } return { a: Math.abs(c.segs.reduce((s, g) => s + G.cross(g.a, g.b) / 2 + (g.arc ? Math.sign(g.bul) * seg(g.arc.r, Math.abs(g.th)) : 0), 0)), p: c.segs.reduce((s, g) => s + (g.arc ? g.arc.r * Math.abs(g.th) : G.dist(g.a, g.b)), 0) }; }
    if (e.type === 'spline' && e.pts.length > 2) {
      const W = [[0.5 - Math.sqrt(0.15), 5 / 18], [0.5, 8 / 18], [0.5 + Math.sqrt(0.15), 5 / 18]]; let a = 0; const B = Ent.splineBeziers(e);
      for (const [p, q, r, z] of B) for (const [t, w] of W) { const u = 1 - t, X = u * u * u * p.x + 3 * u * u * t * q.x + 3 * u * t * t * r.x + t * t * t * z.x, Y = u * u * u * p.y + 3 * u * u * t * q.y + 3 * u * t * t * r.y + t * t * t * z.y, dx = 3 * (u * u * (q.x - p.x) + 2 * u * t * (r.x - q.x) + t * t * (z.x - r.x)), dy = 3 * (u * u * (q.y - p.y) + 2 * u * t * (r.y - q.y) + t * t * (z.y - r.y)); a += w * (X * dy - Y * dx) / 2; }
      const A = B[0][0], Z = B[B.length - 1][3]; return { a: Math.abs(a + (e.closed ? 0 : G.cross(Z, A) / 2)), p: Ent.length(e) + (e.closed ? 0 : G.dist(A, Z)) };
    }
    if ((e.type === 'hatch' || e.type === 'region') && e.loops) return { a: Math.abs(Ent.hatchArea(e.loops)), p: e.loops.reduce((s, l) => s + l.reduce((q, p, i) => q + G.dist(p, l[(i + 1) % l.length]), 0), 0) };
    return null;
  }
  function* AREA(api) {
    const area = (v) => (Ent.mm() === 1 ? Ent.fmt(v) : Ent.area(v));      // plain numbers in millimetres, as always
    const tell = (r) => api.log(`Area = ${area(r.a)},  ${r.round ? 'Circumference' : 'Perimeter'} = ${Ent.len(r.p)}`);
    let sign = 0, total = 0;
    /* one area: { a, p }, an option, or null when it was ended without one */
    function* one(pts) {
      for (;;) {
        api.preview = pts.length ? (c) => [{ type: 'pline', pts: [...pts, c], closed: true }] : null;
        const options = pts.length ? [] : sign ? ['Object', sign > 0 ? 'Subtract area' : 'Add area'] : ['Object', 'Add area', 'Subtract area'];
        const r = yield req('point', pts.length ? 'Specify next point or <total>' : `${sign ? (sign > 0 ? '(ADD mode) ' : '(SUBTRACT mode) ') : ''}Specify first corner point or [${options.join('/')}]${sign ? ' <done>' : ''}`, { base: pts[pts.length - 1], options });
        if (opt(r) === 'Object') { const s = yield req('entity', 'Select object'); if (!s || !s.id) return null; const m = areaOf(api.get(s.id)); if (!m) { api.log('This object encloses no area. Select a circle, ellipse, arc, polyline, spline, region or hatch.'); if (sign) continue; return null; } return m; }
        if (opt(r)) return opt(r); if (!isPt(r)) break; pts.push(r);
      }
      return pts.length < 3 ? null : { a: Math.abs(G.polyArea(pts)), p: Ent.length({ type: 'pline', pts, closed: true }) };
    }
    for (;;) {
      const r = yield* one([]);
      if (r === 'Add area') { sign = 1; continue; } if (r === 'Subtract area') { sign = -1; continue; }
      if (!r) return; tell(r); if (!sign) return; total += sign * r.a; api.log(`Total area = ${area(total)}`);
    }
  }

  const ZOOM_OPTS = ['All', 'Center', 'Dynamic', 'Extents', 'Previous', 'Scale', 'Window', 'Object'];
  function* ZOOM(api, preset) {
    const z = api.zoom, screen = { screen: true, noSnap: true, noOrtho: true };
    let r = preset ? { option: ZOOM_OPTS.find((o) => o.toUpperCase().startsWith(preset)) || 'Real time' }
      : yield req('point', `Specify corner of window, enter a scale factor (nX or nXP), or [${ZOOM_OPTS.join('/')}] <real time>`, { ...screen, options: ZOOM_OPTS, acceptNumber: true, acceptScale: true, default: { option: 'Real time' } });
    if (r == null) return;
    let o = opt(r);
    if (o === 'Scale') { r = yield req('number', 'Enter a scale factor (n, nX or nXP)', { acceptScale: true }); if (r == null) return; o = null; }
    if (typeof r === 'number') { z.scale(r, ''); return; }
    if (r.scale) { z.scale(r.scale, r.unit); return; }
    if (o === 'All') { z.all(); return; }
    if (o === 'Extents') { z.extents(); return; }
    if (o === 'Previous') { z.previous(); return; }
    if (o === 'Real time') { z.mark(); yield req('pan', 'Drag up to zoom in, down to zoom out.  Press Esc or Enter to exit.', { zoom: true }); return; }
    if (o === 'Object') {
      const ids = yield req('select', 'Select objects'); if (!ids || !ids.length) { api.log('Nothing selected.'); return; }
      z.objects(ids); return;
    }
    if (o === 'Center') {
      const c = yield req('point', 'Specify center point <middle of the view>', { default: z.middle() }); if (!isPt(c)) return;
      const h0 = z.height(), h = yield req('distance', `Enter magnification (nX) or height <${Ent.len(h0)}>`, { acceptScale: true, default: h0 });
      if (h && h.scale) z.center(c, h0 / h.scale); else if (typeof h === 'number' && h > 0) z.center(c, h);
      return;
    }
    if (o === 'Dynamic') { if (!z.in3D()) { yield* zoomDynamic(api, z, screen); return; } api.log('The view box works in the 2D view. Drag a window here instead.', 'muted'); o = 'Window'; }
    let a = r;
    if (o === 'Window') { a = yield req('point', 'Specify first corner', screen); if (!isPt(a)) return; }
    api.preview = (c) => (z.in3D() ? [{ type: 'hl3d', polys: [View3D.screenRect(a, c)], color: 0xe6e9ee, dots: false }] : [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }]);
    const b = yield req('point', 'Specify opposite corner', { ...screen, base: a }); api.preview = null;
    if (isPt(b)) z.window(a, b);
  }
  /* the whole drawing with a box of the shape of the view: a click switches between placing the box and changing its size, Enter goes there */
  function* zoomDynamic(api, z, screen) {
    z.mark(); const home = z.rect(), all = z.wholeArea(), k = home.w / home.h;
    const x1 = Math.min(all.x1, home.x - home.w / 2), x2 = Math.max(all.x2, home.x + home.w / 2), y1 = Math.min(all.y1, home.y - home.h / 2), y2 = Math.max(all.y2, home.y + home.h / 2), H = Math.max(y2 - y1, (x2 - x1) / k) * 1.1;
    const line = (r) => ({ type: 'pline', closed: true, pts: [P(r.x - r.w / 2, r.y - r.h / 2), P(r.x + r.w / 2, r.y - r.h / 2), P(r.x + r.w / 2, r.y + r.h / 2), P(r.x - r.w / 2, r.y + r.h / 2)] });
    let box = { ...home }, size = false, done = false;
    const follow = (c) => { if (!isPt(c)) return; if (size) { const left = box.left, w = Math.max(H * 1e-4, c.x - left); box = { left, x: left + w / 2, y: box.y, w, h: w / k }; } else box = { ...box, x: c.x, y: c.y }; };
    try {
      z.show({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, h: H });
      for (;;) {
        api.preview = (c) => {
          follow(c); const s = Math.min(box.w, box.h) * 0.12, r = box.x + box.w / 2;
          return [line(home), line(box), ...(size ? [{ type: 'pline', pts: [P(r - 2 * s, box.y + s), P(r, box.y), P(r - 2 * s, box.y - s)] }] : [{ type: 'line', x1: box.x - s, y1: box.y - s, x2: box.x + s, y2: box.y + s }, { type: 'line', x1: box.x - s, y1: box.y + s, x2: box.x + s, y2: box.y - s }])];
        };
        const p = yield req('point', size ? 'Set the size of the view box; click to place it, Enter to zoom' : 'Place the view box; click to change its size, Enter to zoom', { ...screen, default: null });
        if (!isPt(p)) break;
        follow(p); size = !size; if (size) box = { ...box, left: box.x - box.w / 2 };
      }
      done = true; api.preview = null; z.show(box);
    } finally { if (!done) { api.preview = null; z.show(home); } }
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
    removeAll(api, ids);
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
      const pl = smart && !p.keyed && typeof SmartBlocks !== 'undefined' ? SmartBlocks.place(api, nm, p, rot) : null;      // a typed point counts as it is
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
  function findBoundary(api, p, opts = {}) {
    const vr = opts.ignoreViewRect ? null : api.viewRect();
    const samePl = (a, b) => {
      if (!a && !b) return true;
      if (!a || !b || !Ent.planeNormal3) return false;
      const na = Ent.planeNormal3(a), nb = Ent.planeNormal3(b);
      const d = na.x * nb.x + na.y * nb.y + na.z * nb.z;
      if (Math.abs(d) < 0.999) return false;
      const off = (b.o.x - a.o.x) * na.x + (b.o.y - a.o.y) * na.y + ((b.o.z || 0) - (a.o.z || 0)) * na.z;
      return Math.abs(off) < 1e-3;
    };
    const ents = (opts.ents || api.visibleEntities()).filter((e) => !['text', 'mtext', 'dim', 'hatch', 'leader', 'solid', 'helix'].includes(e.type) && (opts.wp === undefined || samePl(Ent.hasPlane && Ent.hasPlane(e) ? e.plane : null, opts.wp)));
    const onScreen = (e) => { if (!vr) return true; const b = Ent.bbox(e); return !(b.x2 < vr.x1 || b.x1 > vr.x2 || b.y2 < vr.y1 || b.y1 > vr.y2); };
    // 1) segments
    const segs = [];
    for (const e of ents) {
      if (!onScreen(e)) continue;
      for (const pr of opts.wp === undefined && !opts.ents && !in3DView() ? Ent.planPrims(e) : Ent.geomPrims(e)) {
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
    const traceFace = (start, mark) => {
      const poly = [];
      let cur = start, guard = 0;
      do {
        const h = he[cur];
        poly.push(nodes[h.from].p);
        if (mark) mark.add(cur);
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
        const outer = face, least = Math.abs(area) * 1e-9, mid = (poly) => { const b = poly.reduce((r, q) => [Math.min(r[0], q.x), Math.min(r[1], q.y), Math.max(r[2], q.x), Math.max(r[3], q.y)], [Infinity, Infinity, -Infinity, -Infinity]); return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, d: Math.hypot(b[2] - b[0], b[3] - b[1]) }; };
        const islands = islandsFound.filter((f) => Math.abs(G.polyArea(f)) > least);
        // every other outline of the graph that lies inside, also one made of several lines and arcs that the ray did not meet
        for (let i = 0; i < he.length; i++) {
          if (used.has(i)) continue;
          const f = traceFace(i, used);
          if (f && f.length > 2 && G.polyArea(f) < -least && !G.pointInPoly(p, f) && G.pointInPoly(f[0], outer)) islands.push(f);
        }
        const closed = ents.filter(onScreen).map((e) => Ent.closedPolygon(e)).filter(Boolean)
          .filter((poly) => !G.pointInPoly(p, poly) && poly.every((q) => G.pointInPoly(q, outer)) && Math.abs(G.polyArea(poly)) < Math.abs(area));
        for (const poly of closed) {      // one already found: of the same size and at the same place (equal holes beside each other are different ones)
          const c = mid(poly), A = Math.abs(G.polyArea(poly));
          const k = islands.findIndex((isl) => { const o = mid(isl); return Math.abs(Math.abs(G.polyArea(isl)) - A) < A * 0.02 && Math.hypot(o.x - c.x, o.y - c.y) < c.d * 0.02; });
          if (k < 0) islands.push(poly); else islands[k] = poly;      // the object's own outline is the finer one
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
    const groups = [], ties = [];      // ties: what each area was made from, so that the hatch can follow it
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
        if (opt(r) === 'Undo') { groups.pop(); ties.pop(); continue; }
        if (opt(r) === 'Select') {
          const ids = yield req('select', 'Select closed objects (polylines, circles, ellipses)');
          const selEnts = (ids || []).map((id) => api.get(id)).filter(Boolean);
          const loops = selEnts.map((e) => Ent.closedPolygon(e)).filter(Boolean);
          if (!loops.length) api.log('No closed objects selected.');
          else { groups.push(loops); ties.push({ loops, ids: selEnts.filter((e) => Ent.closedPolygon(e)).map((e) => e.id) }); if (!groups.plane && selEnts[0] && selEnts[0].plane) groups.plane = Ent.clone(selEnts[0].plane); }
          continue;
        }
        if (!isPt(r)) continue;
        const res = findBoundary(api, r);
        if (res && res.error) { api.log(res.error); continue; }
        if (!res) { api.log('Valid hatch boundary not found. Make sure the area is fully closed, and zoom so it is on screen.'); continue; }
        groups.push(res.loops); ties.push({ loops: res.loops, seed: r });
        api.log(`Boundary found${res.loops.length > 1 ? ` (${res.loops.length - 1} island${res.loops.length > 2 ? 's' : ''})` : ''}.`);
      }
      if (groups.length) { const hh = api.add({ ...mk(), ...(groups.plane ? { plane: groups.plane } : {}) }); const tie = hh.plane ? null : HatchEdit.link(ties, api.visibleEntities()); if (tie) hh.assoc = tie; api.reorder([hh.id], 'back'); }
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
      if (opt(b) === 'Height') { const v = yield req('distance', `Specify height <${Ent.len(h)}>`, { default: h }); if (typeof v === 'number' && v > 0) { h = v; api.S.textHeight = v; } continue; }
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
    const raw = api.get(r.id);
    const e = Ent.segAt(raw, r.pt);     // a polyline gives its arc segment under the pick
    if (!e || (e.type !== 'circle' && e.type !== 'arc')) { api.log('Select an arc, a circle or an arc segment of a polyline.'); return; }
    const U = typeof window !== 'undefined' && window.WebCADUpdates;
    const assoc = U && U.assocForCurve ? U.assocForCurve([raw], raw.id, e) : null;
    const mk = (c) => ({ type: 'dim', kind, x1: e.cx, y1: e.cy, r: e.r, ...(e.type === 'arc' ? { a1: e.a1, a2: e.a2 } : {}), ox: c.x, oy: c.y, ...(assoc ? { assoc } : {}), dimstyle: api.S.dimStyle });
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
    const c = course(e);
    if (c) {
      let ua = c.near(p1), ub = c.near(p2); const tol = 1e-9 * Math.max(1, c.N);
      if (c.closed) { if (Math.abs(ua - ub) <= tol) return e.type === 'ellipse' ? null : [c.cut(ua, ua + c.N)]; const o = c.cut(ub, ua > ub ? ua : ua + c.N); return o ? [o] : null; }      // from the first point to the second goes
      if (ua > ub) [ua, ub] = [ub, ua];
      return [ua > tol ? c.cut(0, ua) : null, ub < c.N - tol ? c.cut(ub, c.N) : null].filter(Boolean);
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
      const s = yield req('point', 'Specify second break point or [First point]', { options: ['First'], from: p1 });
      if (opt(s) === 'First') {
        p1 = yield req('point', 'Specify first break point');
        if (!isPt(p1)) return;
        p2 = yield req('point', 'Specify second break point', { base: p1 });
        if (!isPt(p2)) return;
      } else if (isPt(s)) p2 = s; else return;
    }
    const res = breakEntity(e, p1, p2);
    if (!res) { api.log(['circle', 'ellipse'].includes(e.type) ? 'A circle or an ellipse needs two different break points.' : 'Cannot break that object.'); return; }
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
    const ents = ids.map((id) => Ent.openCurve(api.get(id)));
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
    const h = yield req('distance', `Specify text height <${Ent.len(api.S.textHeight)}>`, { base: p, default: api.S.textHeight });
    if (typeof h !== 'number' || h <= 0) return;
    api.add({ type: 'attdef', tag: tag.trim().toUpperCase().replace(/\s+/g, '_'), prompt: (prompt || tag).trim(), def: def || '', x: p.x, y: p.y, h, rot: 0, align: 'left', style: api.S.textStyle });
    api.log('Attribute definition created. Include it when you create a BLOCK.');
  }

  /* ---- title blocks (ISO frames in mm, scaled by the drawing scale) ---- */
  const SHEETS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841], A: [279.4, 215.9], B: [431.8, 279.4], C: [558.8, 431.8], D: [863.6, 558.8], E: [1117.6, 863.6] };
  const inches = () => Math.abs(Ent.mm() % 25.4) < 1e-9 && Ent.mm() > 25, sheetNames = () => (inches() ? ['A', 'B', 'C', 'D', 'E'] : ['A4', 'A3', 'A2', 'A1', 'A0']);      // a drawing in inches or feet goes on American sheets
  const paperName = (s) => ({ A: 'ANSI A (Letter)', B: 'ANSI B (Tabloid)' }[s] || (s.length > 1 ? `ISO ${s}` : `ANSI ${s}`));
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
    const own = sheetNames(), k = yield req('keyword', `Sheet size <${own[1]}>`, { options: [...own, ...Object.keys(SHEETS).filter((s) => !own.includes(s))], default: { option: own[1] } });
    const sheet = opt(k) || own[1], L = api.inLayout && api.inLayout() ? api.currentLayout() : null, u = L ? (L.unit === 'in' ? 25.4 : 1) : Ent.mm();      // millimetres of one unit where the frame goes
    const sc = yield req('number', 'Drawing scale 1:N, enter N <1> (frame is drawn at paper size × N)', { default: 1 });
    if (typeof sc !== 'number' || sc <= 0) return;
    const name = 'TITLEBLOCK-' + sheet;
    if (!api.blocks()[name]) api.defineBlock(name, titleBlockDef(sheet));
    api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: sc / u, sy: sc / u, rot: 0 }];
    const p = yield req('point', 'Specify insertion point (lower-left corner of the sheet) <0,0>', { default: P(0, 0) });
    const at = isPt(p) ? p : P(0, 0);
    api.preview = null;
    const vals = yield* askAttribs(api, name);
    if (!vals.SCALE || vals.SCALE === '1:1') vals.SCALE = `1:${sc}`;
    api.add({ type: 'insert', name, x: at.x, y: at.y, sx: sc / u, sy: sc / u, rot: 0, attribs: vals });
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
    if (Ent.openCurve(e) !== e) { const { id, ...pl } = Ent.openCurve(e); api.replace(id, pl); e = { ...pl, id }; }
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
    api.preview = (c) => orig.map((e) => xf(e, G.mTranslate(c.x - s1.x, c.y - s1.y)));   // objects follow the cursor
    const d1 = yield req('point', 'Specify first destination point', { base: s1 }); if (!isPt(d1)) return;
    let m = G.mTranslate(d1.x - s1.x, d1.y - s1.y);
    api.preview = () => orig.map((e) => xf(e, m));
    const s2 = yield req('point', 'Specify second source point or <continue>');
    if (isPt(s2)) {
      const m0 = m, s2m = P(s2.x + d1.x - s1.x, s2.y + d1.y - s1.y);
      // preview: rotated about the first destination point so that the second source point lines up with the cursor
      api.preview = (c) => [...orig.map((e) => xf(xf(e, m0), G.mRotate(d1, G.angle(d1, c) - G.angle(d1, s2m)))), { type: 'line', x1: d1.x, y1: d1.y, x2: c.x, y2: c.y }];
      const d2 = yield req('point', 'Specify second destination point', { base: s2 }); if (!isPt(d2)) return;
      api.preview = null;
      const k = yield req('keyword', 'Scale objects based on alignment points? <No>', { options: ['Yes', 'No'] });
      const ang = G.angle(d1, d2) - G.angle(s1, s2);
      const sc = opt(k) === 'Yes' ? G.dist(d1, d2) / Math.max(G.dist(s1, s2), 1e-12) : 1;
      const R = G.mRotate(d1, ang), Sm = G.mScale(d1, sc);
      const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
      m = mul(Sm, mul(R, m));
    }
    ids.forEach((id) => api.replace(id, xf(api.get(id), m)));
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
    const cw = yield req('distance', `Column width <${Ent.len(th * 8)}>`, { default: th * 8 }); if (typeof cw !== 'number') return;
    const rh = yield req('distance', `Row height <${Ent.len(th * 2)}>`, { default: th * 2 }); if (typeof rh !== 'number') return;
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
    const onPlane = (d) => { const c = typeof window !== 'undefined' && window.WebCAD && WebCAD._int && WebCAD._int.cmd ? WebCAD._int.cmd() : null; if (c && (d.plane || c.plane)) c.plane = d.plane ? Ent.clone(d.plane) : null; };      // the chain goes on in the plane of the dimension it starts from
    if (prev) { prev = Ent.clone(prev); base = P(prev.x1, prev.y1); onPlane(prev); }
    for (;;) {
      if (needSelect) {
        const r = yield req('entity', baseline ? 'Select base dimension' : 'Select continued dimension');
        if (!r || !r.id) return;
        const d = api.get(r.id);
        if (!d || d.type !== 'dim' || d.kind) { api.log('Select a linear or aligned dimension.'); continue; }
        prev = Ent.clone(d); onPlane(prev);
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
    const raw = api.get(r.id);
    const e = Ent.segAt(raw, r.pt);     // a polyline gives the arc segment under the pick
    if (!e || e.type !== 'arc') { api.log('Select an arc or an arc segment of a polyline.'); return; }
    const U = typeof window !== 'undefined' && window.WebCADUpdates;
    const assoc = U && U.assocForCurve ? U.assocForCurve([raw], raw.id, e) : null;
    const mk = (c) => ({ type: 'dim', kind: 'arcl', cx: e.cx, cy: e.cy, r: e.r, a1: e.a1, a2: e.a2, ox: c.x, oy: c.y, ...(assoc ? { assoc } : {}), dimstyle: api.S.dimStyle });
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

  /* Clip a layout viewport to a rectangle, polygon or an existing closed object. The boundary is kept
     normalized to the viewport box (0..1), so moving or stretching the viewport moves the clip with it. */
  function* VPCLIP(api) {
    if (!api.inLayout()) { api.log('VPCLIP works in a layout. Click a Layout tab first.'); return; }
    const L = api.currentLayout();
    const vps = () => L.ents.filter((v) => v.type === 'vport');
    if (!vps().length) { api.log('There is no viewport in this layout. Create one with MVIEW.'); return; }
    const p = yield req('point', 'Select viewport to clip');
    if (!isPt(p)) return;
    const vp = [...L.ents].reverse().find((v) => v.type === 'vport' && p.x >= v.x1 && p.x <= v.x2 && p.y >= v.y1 && p.y <= v.y2);
    if (!vp) { api.log('That point is not inside a viewport.'); return; }
    const o = yield req('keyword', 'Enter clipping option [Rectangular/Polygonal/Object/Delete] <Rectangular>', { options: ['Rectangular', 'Polygonal', 'Object', 'Delete'], default: { option: 'Rectangular' } });
    const mode = opt(o) || 'Rectangular';
    const setClip = (pts) => {
      if (!pts || pts.length < 3) return;
      const nx = (x) => (x - vp.x1) / Math.max(1e-9, vp.x2 - vp.x1), ny = (y) => (y - vp.y1) / Math.max(1e-9, vp.y2 - vp.y1);
      const clipN = pts.map((q) => [+nx(q.x).toFixed(6), +ny(q.y).toFixed(6)]);
      api.replace(vp.id, { ...vp, clipN });
      api.log(`Viewport clipped to ${clipN.length} points.`);
    };
    if (mode === 'Delete') { const v2 = { ...vp }; delete v2.clipN; api.replace(vp.id, v2); api.log('Viewport clipping removed.'); return; }
    if (mode === 'Rectangular') {
      const a = yield req('point', 'Specify first corner of clipping rectangle', { base: p, noOrtho: true });
      if (!isPt(a)) return;
      api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }];
      const b = yield req('point', 'Specify opposite corner', { base: a, noOrtho: true });
      api.preview = null;
      if (!isPt(b)) return;
      setClip([P(Math.min(a.x, b.x), Math.min(a.y, b.y)), P(Math.max(a.x, b.x), Math.min(a.y, b.y)), P(Math.max(a.x, b.x), Math.max(a.y, b.y)), P(Math.min(a.x, b.x), Math.max(a.y, b.y))]);
      return;
    }
    if (mode === 'Object') {
      const r = yield req('entity', 'Select a closed object to use as the clipping boundary');
      if (!r || !r.id) return;
      const e = api.get(r.id);
      if (!e) return;
      let pts = [];
      if (e.type === 'pline' || e.type === 'polygon' || e.type === 'rect') pts = (e.pts || []).map((q) => P(q.x, q.y));
      else if (e.type === 'circle') { for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2; pts.push(P(e.cx + e.r * Math.cos(t), e.cy + e.r * Math.sin(t))); } }
      else if (e.type === 'ellipse' && e.a1 == null) pts = Ent.ellipsePts(e, 72);
      if (pts.length < 3) { api.log('Select a closed polyline, rectangle, polygon, circle or ellipse.'); return; }
      setClip(pts);
      return;
    }
    const pts = [];
    for (;;) {
      api.preview = (c) => [{ type: 'pline', closed: pts.length >= 2, pts: [...pts, c] }];
      const q = yield req('point', pts.length ? 'Specify next point or [Undo] <close>' : 'Specify first point of the polygon', { ...(pts.length ? { base: pts[pts.length - 1], options: ['Undo'] } : {}) });
      if (opt(q) === 'Undo') { pts.pop(); continue; }
      if (!isPt(q)) break;
      pts.push(q);
    }
    api.preview = null;
    setClip(pts);
  }

  /* grip editing (started by clicking a grip) */
  function* GRIP(api, id, gi) {
    const orig = Ent.clone(api.get(id));
    const g = (Ent.planGrips && !in3DView() ? Ent.planGrips : Ent.grips)(orig)[gi];
    api.preview = (c) => { const t = Ent.clone(orig); g.move(t, c); return [t]; };
    const p = yield req('point', '** STRETCH **  Specify stretch point', { base: P(g.x, g.y), ignoreId: id });
    if (!isPt(p)) return;
    const t = Ent.clone(orig); g.move(t, p);
    api.replace(id, t);
  }

  /* ---- Command-line (-CMD) variants ---- */
  function* CLI_LAYER(api) {
    const layers = () => (api.allLayers ? api.allLayers() : []);
    const findLayer = (nm) => layers().find((l) => l.name.toUpperCase() === String(nm || '').trim().toUpperCase());
    const ensureLayer = (nm) => {
      const hit = findLayer(nm);
      if (hit) return hit;
      if (api.addLayer) return api.addLayer(nm);
      const l = { name: nm, color: 7, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 };
      layers().push(l);
      if (api.markDirty) api.markDirty();
      return l;
    };
    const matchLayers = (spec) => {
      const s = String(spec || '').trim();
      if (!s) return [];
      if (s === '*') return layers();
      const wanted = s.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
      return layers().filter((l) => wanted.includes(l.name.toUpperCase()));
    };
    const OPTS = ['?', 'Make', 'Set', 'New', 'Rename', 'ON', 'OFF', 'Color', 'Ltype', 'LWeight', 'TRansparency', 'Plot', 'Freeze', 'Thaw', 'LOck', 'Unlock'];
    for (;;) {
      const cur = api.currentLayer ? api.currentLayer() : '0';
      const r = yield req('keyword', `Current layer: "${cur}"  Enter an option [?/Make/Set/New/Rename/ON/OFF/Color/Ltype/LWeight/TRansparency/Plot/Freeze/Thaw/LOck/Unlock]`, { options: OPTS });
      const o = opt(r);
      if (!o) return;
      if (o === '?') {
        for (const l of layers()) {
          api.log(`${l.name === cur ? '*' : ' '} ${l.name.padEnd(18)} ${l.visible === false ? 'Off' : 'On '} ${l.frozen ? 'Frozen' : 'Thawed'} ${l.locked ? 'Locked  ' : 'Unlocked'} Color=${l.color} LT=${l.lt || 'CONTINUOUS'} LW=${l.lw ?? 0.25} Plot=${l.plot !== false ? 'Yes' : 'No'} Transp=${l.transp || 0}%`, 'mono');
        }
        continue;
      }
      if (o === 'Make' || o === 'Set') {
        const nm = String((yield req('string', o === 'Make' ? `Enter name for new layer (becomes the current layer) <${cur}>` : `Enter layer name to make current <${cur}>`)) || '').trim();
        if (!nm) continue;
        const l = o === 'Make' ? ensureLayer(nm) : findLayer(nm);
        if (!l) { api.log(`Layer "${nm}" not found.`); continue; }
        if (l.frozen) { api.log(`Layer "${l.name}" is frozen and cannot be made current.`); continue; }
        api.setCurrentLayer(l.name);
        if (api.markDirty) api.markDirty();
        api.log(`Current layer: "${l.name}".`);
        continue;
      }
      if (o === 'New') {
        const raw = String((yield req('string', 'Enter name list for new layer(s)')) || '').trim();
        for (const nm of raw.split(',').map((x) => x.trim()).filter(Boolean)) ensureLayer(nm);
        continue;
      }
      if (o === 'Rename') {
        const oldNm = String((yield req('string', 'Enter layer name to rename')) || '').trim();
        const l = findLayer(oldNm);
        if (!l || l.name === '0') { api.log('Layer cannot be renamed.'); continue; }
        const newNm = String((yield req('string', `Enter new name for layer "${l.name}"`)) || '').trim();
        if (!newNm || findLayer(newNm)) { api.log('Invalid or duplicate layer name.'); continue; }
        const prev = l.name;
        l.name = newNm;
        if (api.currentLayer && api.currentLayer() === prev) api.setCurrentLayer(newNm);
        for (const e of (api.allEntities ? api.allEntities() : [])) if (e.layer === prev) api.replace(e.id, { ...e, layer: newNm });
        const doc = typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc;
        if (doc) {
          for (const e of (doc.entities || [])) if (e.layer === prev) e.layer = newNm;
          for (const L of (doc.layouts || [])) {
            for (const e of (L.ents || [])) {
              if (e.layer === prev) e.layer = newNm;
              if (e.type === 'vport' && Array.isArray(e.vpFrozen)) e.vpFrozen = e.vpFrozen.map((x) => (x === prev ? newNm : x));
            }
          }
        }
        if (api.markDirty) api.markDirty();
        continue;
      }
      if (o === 'Color') {
        const c = yield req('number', 'New color (1-255)');
        const ci = Math.round(+c);
        if (!isFinite(ci) || ci < 1 || ci > 255) { api.log('Color must be 1-255.'); continue; }
        const spec = yield req('string', `Enter name list of layer(s) for color ${ci} <${cur}>`, { default: cur });
        for (const l of matchLayers(spec || cur)) l.color = ci;
        if (api.markDirty) api.markDirty();
        continue;
      }
      if (o === 'Ltype') {
        const lt = String((yield req('string', 'Enter loaded linetype name <CONTINUOUS>', { default: 'CONTINUOUS' })) || 'CONTINUOUS').trim();
        const spec = yield req('string', `Enter name list of layer(s) for linetype ${lt} <${cur}>`, { default: cur });
        for (const l of matchLayers(spec || cur)) l.lt = lt;
        if (api.markDirty) api.markDirty();
        continue;
      }
      if (o === 'LWeight') {
        const lw = yield req('number', 'Enter lineweight (mm, e.g. 0.25)');
        if (typeof lw !== 'number' || lw < 0 || lw > 2.11) continue;
        const spec = yield req('string', `Enter name list of layer(s) for lineweight ${lw} <${cur}>`, { default: cur });
        for (const l of matchLayers(spec || cur)) l.lw = lw;
        if (api.markDirty) api.markDirty();
        continue;
      }
      if (o === 'TRansparency') {
        const tr = yield req('number', 'Enter transparency value (0-90)');
        if (typeof tr !== 'number' || tr < 0 || tr > 90) continue;
        const spec = yield req('string', `Enter name list of layer(s) for transparency ${Math.round(tr)}% <${cur}>`, { default: cur });
        for (const l of matchLayers(spec || cur)) l.transp = Math.round(tr);
        if (api.markDirty) api.markDirty();
        continue;
      }
      if (o === 'Plot') {
        const pk = yield req('keyword', 'Enter a plotting preference [Plot/No] <Plot>', { options: ['Plot', 'No'], default: { option: 'Plot' } });
        const on = opt(pk) !== 'No';
        const spec = yield req('string', `Enter name list of layer(s) <${cur}>`, { default: cur });
        for (const l of matchLayers(spec || cur)) l.plot = on;
        if (api.markDirty) api.markDirty();
        continue;
      }
      const spec = yield req('string', `Enter name list of layer(s) to ${o.toLowerCase()} <${cur}>`, { default: cur });
      for (const l of matchLayers(spec || cur)) {
        if (o === 'ON') l.visible = true;
        else if (o === 'OFF') l.visible = false;
        else if (o === 'Freeze') {
          if (l.name === cur) { api.log('The current layer cannot be frozen.'); continue; }
          l.frozen = true; l.visible = false;
        } else if (o === 'Thaw') { l.frozen = false; l.visible = true; }
        else if (o === 'LOck') l.locked = true;
        else if (o === 'Unlock') l.locked = false;
      }
      if (api.markDirty) api.markDirty();
    }
  }

  function* CLI_DIMSTYLE(api) {
    const d = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc) || {};
    const styles = d.dimStyles || (api.dimStyles && api.dimStyles()) || { Standard: {} };
    const k = yield req('keyword', `Current dimension style: ${api.S.dimStyle || 'Standard'}  Enter a dimension style option [Save/Restore/Status/Variables/?] <Status>`, { options: ['Save', 'Restore', 'Status', 'Variables', '?'], default: { option: 'Status' } });
    const o = opt(k) || 'Status';
    if (o === '?') {
      for (const n of Object.keys(styles)) api.log(`${n === api.S.dimStyle ? '*' : ' '} ${n}`, 'mono');
      return;
    }
    if (o === 'Status' || o === 'Variables') {
      const st = styles[api.S.dimStyle] || styles.Standard || {};
      api.log(`Dimension style "${api.S.dimStyle || 'Standard'}": scale=${st.scale ?? 1}, txt=${st.txt ?? 2.5}, asz=${st.asz ?? 2.5}, dec=${st.dec ?? 2}, exo=${st.exo ?? 1}, exe=${st.exe ?? 2}, tstyle=${st.tstyle || 'Standard'}`);
      return;
    }
    if (o === 'Restore') {
      const nm = String((yield req('string', 'Enter a dimension style name to restore')) || '').trim();
      const hit = Object.keys(styles).find((n) => n.toUpperCase() === nm.toUpperCase());
      if (!hit) { api.log(`Dimension style "${nm}" not found.`); return; }
      api.S.dimStyle = hit;
      api.log(`Current dimension style: "${hit}".`);
      return;
    }
    if (o === 'Save') {
      const nm = String((yield req('string', 'Enter name for new dimension style')) || '').trim();
      if (!nm) return;
      styles[nm] = { ...(styles[api.S.dimStyle] || styles.Standard || {}) };
      api.S.dimStyle = nm;
      if (api.markDirty) api.markDirty();
      api.log(`Dimension style "${nm}" saved and set current.`);
    }
  }

  function* CLI_STYLE(api) {
    const d = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc) || {};
    const styles = d.textStyles || { Standard: { font: 'Arial', height: 0, width: 1 } };
    const nm = String((yield req('string', `Enter name of text style or [?] <${api.S.textStyle || 'Standard'}>`, { default: api.S.textStyle || 'Standard' })) || '').trim();
    if (nm === '?') { for (const [k, v] of Object.entries(styles)) api.log(`${k === api.S.textStyle ? '*' : ' '} ${k}: font=${v.font || 'Arial'}, height=${v.height || 0}, width=${v.width || 1}`, 'mono'); return; }
    if (!nm) return;
    const hit = Object.keys(styles).find((n) => n.toUpperCase() === nm.toUpperCase()) || nm;
    const cur = styles[hit] || { font: 'Arial', height: 0, width: 1 };
    const font = String((yield req('string', `Specify full font name <${cur.font || 'Arial'}>`, { default: cur.font || 'Arial' })) || cur.font || 'Arial').trim();
    const h = yield req('number', `Specify height of text <${cur.height || 0}>`, { default: cur.height || 0 });
    const w = yield req('number', `Specify width factor <${cur.width || 1}>`, { default: cur.width || 1 });
    styles[hit] = { ...cur, font, height: typeof h === 'number' && h >= 0 ? h : (cur.height || 0), width: typeof w === 'number' && w > 0 ? w : (cur.width || 1) };
    api.S.textStyle = hit;
    if (api.markDirty) api.markDirty();
    api.log(`"${hit}" is now the current text style.`);
  }

  function* CLI_UNITS(api) {
    const p = yield req('number', `Enter number of digits to right of decimal point (0-8) <${api.S.precision ?? 2}>`, { default: api.S.precision ?? 2 });
    if (typeof p !== 'number' || !isFinite(p)) return;
    const prec = Math.max(0, Math.min(8, Math.round(p)));
    api.S.precision = prec;
    Ent.precision = prec;
    api.log(`Units precision set to ${prec} decimal place(s).`);
  }

  /* ---- 2C: Daily & Productivity Commands ---- */
  function* HIDEOBJECTS(api) {
    const ids = yield* selectObjects(api, 'Select objects to hide');
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (e) { api.replace(id, { ...e, _hidden: true }); n++; }
    }
    if (api.setSelection) api.setSelection([]);
    api.log(`${n} object(s) hidden. Use UNISOLATEOBJECTS to restore.`);
  }

  function* ISOLATEOBJECTS(api) {
    const ids = yield* selectObjects(api, 'Select objects to isolate');
    if (!ids) return;
    const keep = new Set(ids);
    let hidden = 0;
    for (const e of (api.visibleEntities ? api.visibleEntities() : [])) {
      if (!keep.has(e.id)) {
        const c = api.get(e.id);
        if (c) { api.replace(e.id, { ...c, _hidden: true }); hidden++; }
      }
    }
    api.log(`${ids.length} object(s) isolated (${hidden} hidden). Use UNISOLATEOBJECTS to restore.`);
  }

  function* UNISOLATEOBJECTS(api) {
    let n = 0;
    for (const e of (api.allEntities ? api.allEntities() : [])) {
      if (e._hidden) {
        const c = api.get(e.id);
        if (c) { delete c._hidden; api.replace(e.id, c); n++; }
      }
    }
    api.log(n ? `${n} hidden object(s) restored.` : 'No hidden objects found.');
  }

  function* ADDSELECTED(api) {
    const r = yield req('entity', 'Select an object to add another of the same type');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e) return;
    if (e.layer && api.setCurrentLayer) api.setCurrentLayer(e.layer);
    const MAP_CMD = {
      line: 'LINE', pline: 'PLINE', circle: 'CIRCLE', arc: 'ARC', ellipse: 'ELLIPSE',
      spline: 'SPLINE', text: 'TEXT', mtext: 'MTEXT', hatch: 'HATCH', leader: 'MLEADER',
      insert: 'INSERT', table: 'TABLE', mline: 'MLINE', wipeout: 'WIPEOUT', point: 'POINT',
      xline: 'XLINE', ray: 'RAY',
      dim: e.kind === 'rad' ? 'DIMRADIUS' : e.kind === 'dia' ? 'DIMDIAMETER' : e.kind === 'ang' ? 'DIMANGULAR' : e.kind === 'ord' ? 'DIMORDINATE' : e.kind === 'arcl' ? 'DIMARC' : 'DIMLINEAR',
    };
    const target = MAP_CMD[e.type];
    if (!target) { api.log(`ADDSELECTED: "${e.type}" is not supported.`); return; }
    if (e.type === 'insert' && e.name) api.S.lastBlock = e.name;
    if (e.type === 'dim' && e.dimstyle) api.S.dimStyle = e.dimstyle;
    if ((e.type === 'text' || e.type === 'mtext') && e.style) api.S.textStyle = e.style;
    api.log(`ADDSELECTED -> ${target} (layer: ${e.layer || '0'})`);
    if (api.startCommand) api.startCommand(e.type === 'insert' && e.name ? `INSERT:${e.name}` : target);
  }

  function* FILTER(api) {
    const by = opt(yield req('keyword', 'Select filter property [Type/Layer/Color/Linetype] <Type>', { options: ['Type', 'Layer', 'Color', 'Linetype'], default: { option: 'Type' } })) || 'Type';
    const val = String((yield req('string', `Enter ${by.toLowerCase()} value (e.g. ${by === 'Type' ? 'LINE' : by === 'Layer' ? '0' : by === 'Color' ? '1' : 'CONTINUOUS'})`)) || '').trim();
    if (!val) return;
    const u = val.toUpperCase();
    const matches = (api.visibleEntities ? api.visibleEntities() : []).filter((e) => {
      const lr = api.layer ? api.layer(e.layer) : null;
      if (by === 'Type') return e.type.toUpperCase() === u || (u === 'POLYLINE' && e.type === 'pline') || (u === 'DIMENSION' && e.type === 'dim');
      if (by === 'Layer') return (e.layer || '0').toUpperCase() === u;
      if (by === 'Color') return String(e.color != null ? e.color : (lr && lr.color != null ? lr.color : 7)) === val;
      if (by === 'Linetype') return (e.lt || (lr && lr.lt) || 'CONTINUOUS').toUpperCase() === u;
      return false;
    });
    if (api.setSelection) api.setSelection(matches.map((e) => e.id));
    api.log(`${matches.length} object(s) matched (${by} = ${val}).`);
  }

  function* TEXTTOFRONT(api) {
    const k = yield req('keyword', 'Bring to front [Text/Dimensions/Leaders/All] <All>', { options: ['Text', 'Dimensions', 'Leaders', 'All'], default: { option: 'All' } });
    const o = opt(k) || 'All';
    const want = new Set(o === 'Text' ? ['text', 'mtext'] : o === 'Dimensions' ? ['dim'] : o === 'Leaders' ? ['leader'] : ['text', 'mtext', 'dim', 'leader']);
    const ids = (api.visibleEntities ? api.visibleEntities() : []).filter((e) => want.has(e.type)).map((e) => e.id);
    if (!ids.length) { api.log('No matching annotations found.'); return; }
    if (api.reorder) api.reorder(ids, 'front');
    api.log(`${ids.length} annotation object(s) brought to front.`);
  }

  function* HATCHTOBACK(api) {
    const ids = (api.visibleEntities ? api.visibleEntities() : []).filter((e) => e.type === 'hatch').map((e) => e.id);
    if (!ids.length) { api.log('No hatches found.'); return; }
    if (api.reorder) api.reorder(ids, 'back');
    api.log(`${ids.length} hatch(es) sent to back.`);
  }

  function* TEXTFIT(api) {
    const r = yield req('entity', 'Select text to stretch or shrink');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || (e.type !== 'text' && e.type !== 'mtext')) { api.log('Select a text or mtext object.'); return; }
    const pt = yield req('point', 'Specify new ending point (or width)', { base: P(e.x, e.y) });
    if (!isPt(pt)) return;
    const targetW = Math.max(0.5, G.dist(P(e.x, e.y), pt));
    if (e.type === 'mtext') {
      api.replace(e.id, { ...e, w: targetW });
      api.log(`MTEXT width set to ${Ent.fmt(targetW)}.`);
      return;
    }
    const baseW = Math.max(0.5, (e.h || 2.5) * 0.62 * Math.max(1, String(e.text || '').length));
    const wf = Math.max(0.1, Math.min(10, targetW / baseW));
    api.replace(e.id, { ...e, wf });
    api.log(`TEXT width factor set to ${wf.toFixed(2)}.`);
  }

  function* DIMOVERRIDE(api) {
    const k = yield req('keyword', 'Enter dimension variable to override [Scale/Height/Arrow/Precision/Prefix/Suffix/Clear] <Clear>', { options: ['Scale', 'Height', 'Arrow', 'Precision', 'Prefix', 'Suffix', 'Clear'], default: { option: 'Clear' } });
    const o = opt(k) || 'Clear';
    let val = null;
    if (o === 'Scale' || o === 'Height' || o === 'Arrow' || o === 'Precision') {
      val = yield req('number', `Enter new ${o.toLowerCase()} value`);
      if (typeof val !== 'number' || !isFinite(val) || val < 0) return;
      if (o === 'Precision') val = Math.max(0, Math.min(8, Math.round(val)));
    } else if (o === 'Prefix' || o === 'Suffix') {
      val = String((yield req('string', `Enter ${o.toLowerCase()} string`)) || '');
    }
    const ids = yield* selectObjects(api, 'Select dimensions');
    if (!ids) return;
    const KEY = { Scale: 'scale', Height: 'h', Arrow: 'asz', Precision: 'dec', Prefix: 'prefix', Suffix: 'suffix' };
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (!e || e.type !== 'dim') continue;
      if (o === 'Clear') {
        for (const fk of Object.values(KEY)) delete e[fk];
      } else {
        e[KEY[o]] = val;
      }
      api.replace(id, e);
      n++;
    }
    api.log(n ? `DIMOVERRIDE: ${o} applied to ${n} dimension(s).` : 'No dimensions selected.');
  }

  function* DIMJOGLINE(api) {
    const r = yield req('entity', 'Select dimension to add or remove jog');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'dim' || (e.kind && e.kind !== 'linear' && e.kind !== 'aligned')) {
      api.log('Select a linear or aligned dimension.');
      return;
    }
    if (e.jog != null) {
      const k = yield req('keyword', 'Dimension already has a jog. [Remove/Move] <Remove>', { options: ['Remove', 'Move'], default: { option: 'Remove' } });
      if (opt(k) !== 'Move') {
        const c = { ...e }; delete c.jog; api.replace(e.id, c);
        api.log('Jog removed from dimension.');
        return;
      }
    }
    const pt = yield req('point', 'Specify jog location (or Enter for default)');
    let jt = 0.25;
    if (isPt(pt) && e.x1 != null && e.x2 != null) {
      const len = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
      if (len > 1e-6) jt = Math.max(0.15, Math.min(0.85, G.projT(pt, P(e.x1, e.y1), P(e.x2, e.y2))));
    }
    api.replace(e.id, { ...e, jog: jt });
    api.log('Jog line added to dimension.');
  }

  function* DIMDISASSOCIATE(api) {
    const ids = yield* selectObjects(api, 'Select dimensions to disassociate');
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (e && e.type === 'dim' && e.assoc) {
        delete e.assoc;
        e._disassoc = true;
        api.replace(id, e);
        n++;
      }
    }
    api.log(`${n} dimension(s) disassociated.`);
  }

  function* MLEADEREDIT(api) {
    const k = yield req('keyword', 'Enter an option [Add leader/Remove leader] <Add leader>', { options: ['Add leader', 'Remove leader'], default: { option: 'Add leader' } });
    const remove = opt(k) === 'Remove leader';
    const r = yield req('entity', 'Select a multileader');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'leader') { api.log('Select a multileader.'); return; }
    const branches = Array.isArray(e.branches) ? e.branches.map((b) => b.slice()) : [];
    if (remove) {
      if (!branches.length) { api.log('Multileader has no extra leader branches to remove.'); return; }
      branches.pop();
      api.replace(e.id, { ...e, branches });
      api.log(`Removed branch (${branches.length} extra remaining).`);
      return;
    }
    const landing = e.pts[e.pts.length - 1];
    const head = yield req('point', 'Specify leader arrowhead location', { base: landing });
    if (!isPt(head)) return;
    branches.push([head, P(landing.x, landing.y)]);
    api.replace(e.id, { ...e, branches });
    api.log(`Added leader branch (${branches.length} extra).`);
  }

  function* MLEADERALIGN(api) {
    const ids = yield* selectObjects(api, 'Select multileaders to align');
    if (!ids) return;
    const leaders = ids.map((id) => api.get(id)).filter((e) => e && e.type === 'leader' && e.pts && e.pts.length >= 2);
    if (leaders.length < 2) { api.log('Select at least 2 multileaders.'); return; }
    const k = yield req('keyword', 'Align multileaders [Vertical/Horizontal] <Vertical>', { options: ['Vertical', 'Horizontal'], default: { option: 'Vertical' } });
    const horiz = opt(k) === 'Horizontal';
    const ref = leaders[0].pts[leaders[0].pts.length - 1];
    for (const l of leaders) {
      const pts = l.pts.map((p) => P(p.x, p.y));
      const last = pts[pts.length - 1];
      if (horiz) last.y = ref.y; else last.x = ref.x;
      api.replace(l.id, { ...l, pts });
    }
    api.log(`${leaders.length} multileader(s) aligned ${horiz ? 'horizontally' : 'vertically'}.`);
  }

  function* MLEADERCOLLECT(api) {
    const ids = yield* selectObjects(api, 'Select multileaders to collect');
    if (!ids) return;
    const leaders = ids.map((id) => api.get(id)).filter((e) => e && e.type === 'leader');
    if (leaders.length < 2) { api.log('Select at least 2 multileaders.'); return; }
    const base = leaders[0];
    const combinedText = leaders.map((l) => (l.text || '').trim()).filter(Boolean).join('\\P');
    const branches = Array.isArray(base.branches) ? base.branches.slice() : [];
    for (let i = 1; i < leaders.length; i++) {
      if (leaders[i].pts && leaders[i].pts.length) {
        const last = base.pts[base.pts.length - 1];
        branches.push([P(leaders[i].pts[0].x, leaders[i].pts[0].y), P(last.x, last.y)]);
      }
      api.remove(leaders[i].id);
    }
    api.replace(base.id, { ...base, text: combinedText, branches });
    api.log(`Collected ${leaders.length} multileaders into one.`);
  }

  function* BCOUNT(api) {
    const ids = yield req('select', 'Select blocks to count or <all>');
    const src = ids && ids.length ? ids.map((id) => api.get(id)).filter(Boolean) : (api.allEntities ? api.allEntities() : []);
    const counts = new Map();
    for (const e of src) {
      if (e && e.type === 'insert') counts.set(e.name, (counts.get(e.name) || 0) + 1);
    }
    if (!counts.size) { api.log('No block references found.'); return; }
    api.log('Block                      Count', 'mono');
    api.log('--------------------------------', 'mono');
    let total = 0;
    for (const [nm, cnt] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      api.log(`${nm.padEnd(26)} ${String(cnt).padStart(5)}`, 'mono');
      total += cnt;
    }
    api.log(`Total block references: ${total}`);
  }

  function* SKETCH(api) {
    const inc = yield req('distance', `Record increment <${Ent.len(api.S.sketchInc || 1)}>`, { default: api.S.sketchInc || 1 });
    if (typeof inc !== 'number' || inc <= 0) return;
    api.S.sketchInc = inc;
    const pts = [];
    for (;;) {
      api.preview = (c) => (pts.length ? [{ type: 'pline', pts: [...pts, c], closed: false }] : []);
      const p = yield req('point', pts.length ? 'Specify next sketch point <finish>' : 'Specify start point of sketch', pts.length ? { base: pts[pts.length - 1], noOrtho: true } : { noOrtho: true });
      if (!isPt(p)) break;
      if (!pts.length || G.dist(pts[pts.length - 1], p) >= inc * 0.25) pts.push(P(p.x, p.y));
    }
    api.preview = null;
    if (pts.length >= 2) {
      api.add({ type: 'pline', pts, closed: false });
      api.log(`SKETCH: polyline created with ${pts.length} vertices.`);
    }
  }

  function* TABLEEXPORT(api) {
    const r = yield req('entity', 'Select a table object to export');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'table') { api.log('Select a table object.'); return; }
    const escCsv = (s) => {
      const t = String(s == null ? '' : s);
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const cells = Array.isArray(e.cells) ? e.cells : e.data || [], n = Math.max(0, (e.cols || []).length, ...cells.map((row) => (row || []).length));
    const say = (s) => Ent.ctrlCodes(Ent.isRichCell(String(s ?? '')) && typeof MText !== 'undefined' ? MText.plain(String(s)) : String(s ?? ''));      // plain letters, without codes for their look
    const rows = cells.map((row) => Array.from({ length: Array.isArray(e.cells) ? n : (row || []).length }, (_, i) => say((row || [])[i])));
    const csv = rows.map((row) => row.map(escCsv).join(',')).join('\n');
    const fname = `${String(e.title || (e.titleRow && rows[0] && rows[0][0]) || 'table').replace(/[^\w-]+/g, '_')}.csv`;
    const tell = () => api.log(`Exported ${rows.length} table row(s) to ${fname}.`), data = '\ufeff' + csv;      // the mark tells spreadsheets that Ø and ± are UTF-8
    if (api.deliver) api.deliver(fname, data, 'text/csv', tell); else { if (api.download) api.download(fname, data, 'text/csv'); tell(); }
  }

  function* LAYWALK(api) {
    const layers = api.allLayers ? api.allLayers() : [];
    if (!layers.length) return;
    const snap = layers.map((l) => [l.name, l.visible]);
    api.log('Layers: ' + layers.map((l) => l.name).join(', '), 'mono');
    const raw = String((yield req('string', 'Enter layer name(s) to show (comma-separated, or * for all)')) || '').trim();
    if (!raw) return;
    const wanted = new Set(raw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    for (const l of layers) l.visible = raw === '*' || wanted.has(l.name.toUpperCase());
    if (api.markDirty) api.markDirty();
    const k = yield req('keyword', 'Keep displayed layers or restore previous visibility? [Keep/Restore] <Restore>', { options: ['Keep', 'Restore'], default: { option: 'Restore' } });
    if (opt(k) !== 'Keep') {
      for (const [nm, vis] of snap) { const l = layers.find((x) => x.name === nm); if (l) l.visible = vis; }
      if (api.markDirty) api.markDirty();
      api.log('Previous layer visibility restored.');
    } else {
      api.log('Layer visibility updated.');
    }
  }

  function* PASTESPEC(api) {
    const k = yield req('keyword', 'Paste special format [Entities/Block/Original coordinates] <Entities>', { options: ['Entities', 'Block', 'Original coordinates'], default: { option: 'Entities' } });
    const o = opt(k) || 'Entities';
    if (o === 'Block') { yield* defs.PASTEBLOCK[0](api); return; }
    if (o === 'Original coordinates') { yield* defs.PASTEORIG[0](api); return; }
    yield* defs.PASTECLIP[0](api);
  }

  const COMMON_TYPOS = {
    teh: 'the', recive: 'receive', recieve: 'receive', seperate: 'separate',
    occured: 'occurred', accomodate: 'accommodate', lenght: 'length', widht: 'width',
    heigth: 'height', diamter: 'diameter', raduis: 'radius', centerlne: 'centerline',
    tollerance: 'tolerance', dimmension: 'dimension', materail: 'material',
    alumium: 'aluminum', standardd: 'standard', notez: 'notes',
    seciton: 'section', detial: 'detail', elevaton: 'elevation',
  };
  function* SPELL(api) {
    const targets = (api.allEntities ? api.allEntities() : []).filter((e) => e && (e.type === 'text' || e.type === 'mtext' || e.type === 'leader'));
    let checked = 0, fixed = 0;
    for (const e of targets) {
      const txt = String(e.text || '');
      checked++;
      const hits = [], seen = new Set();
      for (const m of txt.matchAll(/\b([A-Za-z]+)\b/g)) {
        const w = m[1], lw = w.toLowerCase();
        if (COMMON_TYPOS[lw] && !seen.has(w)) { seen.add(w); hits.push([w, COMMON_TYPOS[lw]]); }
      }
      if (!hits.length) continue;
      let next = txt;
      for (const [bad, sug] of hits) {
        const k = yield req('keyword', `Misspelled "${bad}" -> "${sug}" in "${txt.slice(0, 40)}" [Change/Ignore] <Change>`, { options: ['Change', 'Ignore'], default: { option: 'Change' } });
        if (opt(k) !== 'Ignore') {
          const rep = bad[0] === bad[0].toUpperCase() ? (bad === bad.toUpperCase() ? sug.toUpperCase() : sug[0].toUpperCase() + sug.slice(1)) : sug;
          next = next.replace(new RegExp(`\\b${bad}\\b`, 'g'), rep);
          fixed++;
        }
      }
      if (next !== txt) api.replace(e.id, { ...api.get(e.id), text: next });
    }
    api.log(`SPELL: checked ${checked} text/leader object(s), ${fixed} correction(s) made.`);
  }

  function* MLSTYLE(api) {
    const d = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc) || {};
    d.mlineStyles = d.mlineStyles || { STANDARD: { elements: [{ offset: 10 }, { offset: -10 }] } };
    const names = Object.keys(d.mlineStyles);
    const cur = api.S.mlineStyle || 'STANDARD';
    const k = yield req('keyword', `Current multiline style: ${cur}  [?/New/Set] <?>`, { options: ['?', 'New', 'Set'], default: { option: '?' } });
    const o = opt(k) || '?';
    if (o === '?') { for (const n of names) api.log(`${n === cur ? '*' : ' '} ${n}`, 'mono'); return; }
    if (o === 'Set') {
      const nm = String((yield req('string', 'Enter multiline style name')) || '').trim().toUpperCase();
      if (!d.mlineStyles[nm]) { api.log(`Style "${nm}" not found.`); return; }
      api.S.mlineStyle = nm;
      api.log(`Current multiline style: ${nm}.`);
      return;
    }
    const nm = String((yield req('string', 'Enter name for new multiline style')) || '').trim().toUpperCase();
    if (!nm) return;
    const gap = yield req('distance', 'Total width between outer elements <20>', { default: 20 });
    const w = typeof gap === 'number' && gap > 0 ? gap / 2 : 10;
    d.mlineStyles[nm] = { elements: [{ offset: w }, { offset: -w }] };
    api.S.mlineStyle = nm;
    if (api.markDirty) api.markDirty();
    api.log(`Multiline style "${nm}" created (width ${Ent.fmt(w * 2)}).`);
  }

  function* ARRAYCLOSE(api) {
    if (api.setSelection) api.setSelection([]);
    api.log('Array editing closed.');
  }

  /* A line whose ends are at different heights (other programs make them, often by accident) is kept in the coordinates of the plane
     that rises with it. In plan these commands get it as it is seen there, and what they make of it rises as before. */
  const rises = (e) => !!e && e.type === 'line' && !!Ent.hasPlane && Ent.hasPlane(e) && Math.abs(e.y1) + Math.abs(e.y2) < 1e-9 && Math.abs(e.plane.y.z || 0) < 1e-9 && Math.abs(e.plane.x.z || 0) > 1e-9 && Math.hypot(e.plane.x.x, e.plane.x.y) > 1e-9;
  const seenInPlan = (e) => {
    if (!rises(e)) return e; const [a, b] = [Ent.planeTo3D(e.plane, P(e.x1, e.y1)), Ent.planeTo3D(e.plane, P(e.x2, e.y2))], t = { ...e, x1: a.x, y1: a.y, x2: b.x, y2: b.y, _rise: [a, b] }; delete t.plane; return t;
  };
  const risen = (e) => {
    if (!e || !e._rise) return e; const { _rise: [a, b], ...t } = e, dx = b.x - a.x, dy = b.y - a.y, zAt = (p) => a.z + (b.z - a.z) * ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    if (t.type === 'line') return Ent.lineInSpace({ x: t.x1, y: t.y1, z: zAt(P(t.x1, t.y1)) }, { x: t.x2, y: t.y2, z: zAt(P(t.x2, t.y2)) }, t);
    const c = t.pts ? t.pts[0] : t.cx != null ? P(t.cx, t.cy) : null, z = c ? zAt(c) : 0; return Ent.hasPlane(t) || Math.abs(z) < 1e-9 ? t : { ...t, plane: Ent.levelPlane(z) };
  };
  const inPlan = (f) => { const g = function* (api, ...a) {
    if (in3DView()) { yield* f(api, ...a); return; }
    const own = { get: (id) => seenInPlan(api.get(id)), replace: (id, e, ...r) => api.replace(id, risen(e), ...r), add: (e, ...r) => api.add(risen(e), ...r) };
    yield* f(new Proxy(api, { get: (o, k) => (Object.prototype.hasOwnProperty.call(own, k) ? own[k] : o[k]), set: (o, k, v) => { o[k] = v; return true; } }), ...a);      // (what a command sets, its preview above all, is set on api itself)
  }; g.inPlan = true; return g; };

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
    TITLEBLOCK: [TITLEBLOCK, 'Insert a sheet frame with title block: A4 to A0, or ANSI A to E'],
    UCS: [function*(api,preset){ const o=(preset||'').toUpperCase(); if(o==='WORLD'||o==='W'){ api.log('UCS: World.'); return;} if(o==='Z'){ api.log('UCS: Z rotation (not yet interactive).'); return;} if(o==='VIEW'){ api.log('UCS: View.'); return;} api.log('UCS: World/Object/Z/Prev/View (basic support).'); }, 'Sets user coordinate system'],
    COUNTLIST: [function*(api){ const n=(api.allEntities ? api.allEntities() : []).filter(e=>e.type==='insert').length; api.log('Block references: '+n); }, 'Counts block references'],
    ACTIVITYINSIGHTS: [function*(api){ api.log('Activity Insights: command history is shown in the command line.'); }, 'Shows drawing activity history'],
    MVIEW: [MVIEW, 'Create a layout viewport'],
    VPCLIP: [VPCLIP, 'Clip a layout viewport to a rectangle, polygon or closed object'],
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
    EXTEND: [EXTEND, 'Extend lines, arcs, open polylines and elliptical arcs to boundary edges'],
    FILLET: [FILLET, 'Rounds the corner between lines, arcs, circles or the pieces of a polyline'],
    CHAMFER: [CHAMFER, 'Bevels the corner of two lines or of a polyline, by two distances or a length and an angle'],
    STRETCH: [STRETCH, 'Stretch objects crossed by a window'],
    MATCHPROP: [MATCHPROP, 'Copy properties between objects'],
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
    ZOOM: [ZOOM, 'Zooms the view: all, center, dynamic, extents, previous, scale, window, object or real time. \'Z works inside other commands'],
    PAN: [PAN, 'Pan the view'],
    '-LAYER': [CLI_LAYER, 'Manage layers and layer properties from the command line'],
    '-DIMSTYLE': [CLI_DIMSTYLE, 'Create and modify dimension styles from the command line'],
    '-STYLE': [CLI_STYLE, 'Create, modify, or specify text styles from the command line'],
    '-UNITS': [CLI_UNITS, 'Control coordinate and angle display precision from the command line'],
    '-PURGE': [PURGE, 'Remove unused blocks, layers and styles from the command line'],
    '-OVERKILL': [OVERKILL, 'Remove duplicate or overlapping objects from the command line'],
    '-BLOCK': [BLOCK, 'Create a block definition from the command line'],
    '-INSERT': [INSERT, 'Insert a block from the command line'],
    HIDEOBJECTS: [HIDEOBJECTS, 'Temporarily hide selected objects'],
    ISOLATEOBJECTS: [ISOLATEOBJECTS, 'Hide all objects except the selected ones'],
    UNISOLATEOBJECTS: [UNISOLATEOBJECTS, 'Restore objects hidden by HIDEOBJECTS or ISOLATEOBJECTS'],
    ADDSELECTED: [ADDSELECTED, 'Create a new object with the same type and properties as a selected object'],
    FILTER: [FILTER, 'Select objects matching a property filter (Type, Layer, Color, Linetype)'],
    TEXTTOFRONT: [TEXTTOFRONT, 'Bring text, dimensions and leaders to the front'],
    HATCHTOBACK: [HATCHTOBACK, 'Send all hatches behind other objects'],
    TEXTFIT: [TEXTFIT, 'Stretch or shrink text to fit between two points'],
    DIMOVERRIDE: [DIMOVERRIDE, 'Override or clear dimension style properties on selected dimensions'],
    DIMJOGLINE: [DIMJOGLINE, 'Add or remove a jog line on a linear or aligned dimension'],
    DIMDISASSOCIATE: [DIMDISASSOCIATE, 'Remove associativity from selected dimensions'],
    MLEADEREDIT: [MLEADEREDIT, 'Add or remove leader branches on a multileader'],
    MLEADERALIGN: [MLEADERALIGN, 'Align selected multileaders vertically or horizontally'],
    MLEADERCOLLECT: [MLEADERCOLLECT, 'Combine selected multileaders into one'],
    BCOUNT: [BCOUNT, 'Count block references in the drawing or selection'],
    SKETCH: [SKETCH, 'Create a freehand polyline sketch'],
    TABLEEXPORT: [TABLEEXPORT, 'Export a table object to a CSV file'],
    LAYWALK: [LAYWALK, 'Temporarily view selected layers by name'],
    PASTESPEC: [PASTESPEC, 'Paste clipboard objects with format choice'],
    SPELL: [SPELL, 'Check spelling in text and multileader objects'],
    MLSTYLE: [MLSTYLE, 'Create and manage multiline styles'],
    ARRAYCLOSE: [ARRAYCLOSE, 'Close array editing state'],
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
    UNHIDE: 'UNISOLATEOBJECTS', XBIND: 'BINDXREF', LAYTRANS: 'LAYERTRANSLATOR',
    CHECKSTANDARDS: 'STDCHECK', STANDARDS: 'STDCHECK', EATTEXT: 'DATAEXTRACTION',
    DIMREASSOCIATE: 'DIMREASSOC', ACTIVITYINSIGHTSOPEN: 'ACTIVITYINSIGHTS',
    COUNTAREA: 'COUNT', BDETECT: 'BCONVERT',
  };
  for (const n of ['FILLET', 'CHAMFER', 'BREAK', 'BREAKATPOINT', 'JOIN', 'PEDIT', 'LENGTHEN', 'DIMANGULAR', 'DIMLINEAR', 'DIMALIGNED', 'CIRCLE', 'CENTERLINE']) defs[n][0] = inPlan(defs[n][0]);

  /* wait for a promise inside a command: the command stays active until it settles */
  function* waitFor(promise) {
    /* the news goes to the command that waits, not to another one that was started after Esc. While 'ZOOM or 'PAN holds it, the news waits too */
    let done = false, val, err; const I = window.WebCAD._int, mine = I.cmd && I.cmd(), held = (c) => !!c && (c === mine || held(c.held && c.held.cmd)), ready = () => { if (!mine) { I.step('__ready'); return; } const now = I.cmd(); if (now === mine) I.step('__ready'); else if (held(now)) setTimeout(ready, 100); };
    promise.then((v) => { done = true; val = v; ready(); }, (e) => { done = true; err = e; ready(); });
    while (!done) yield req('keyword', 'Working…', { options: [] });
    if (err) throw err;
    return val;
  }

  return { waitFor, defs, aliases, inPlan, rises, seenInPlan, GRIP, titleBlockDef, SHEETS, sheetNames, paperName, inches, selectObjects, findBoundary, hoverBoundary };
})();
