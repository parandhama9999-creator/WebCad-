// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3DTO2D: one command that makes a dimensioned drawing sheet of the 3D solids.
 *
 *   recognise()  reads the exact solids: flat faces, round holes and shafts, slots, fillets, chamfers, cones, balls
 *   measure()    decides what must be dimensioned, once each, in the view that shows it best
 *   AutoGDT      proposes datums and geometrical tolerances (autogdt.js)
 *   compose()    chooses the scale, sets out the views on the sheet and gives every dimension its place
 *   build()      makes the objects of the sheet
 *
 * The first two work in the coordinates of the model, the third in millimetres on the paper. Everything made here carries `auto3d`, so that
 * VIEWUPDATE can bring the sheet up to date after the solids were changed and leave alone what the user added. */
(() => {
  'use strict';
  const W = () => window.WebCAD, DV = () => window.DrawingViews, P = (x, y) => ({ x, y });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((v, i) => v - b[i]), len = (v) => Math.hypot(...v), unit = (v) => { const l = len(v) || 1; return v.map((x) => x / l); };
  const lo = (l) => Math.min(...l), hi = (l) => Math.max(...l), num = (v) => +v.toFixed(5), size = (v) => String(+v.toFixed(dec)); let dec = 2;
  /* the principal axis a direction runs along (0 x, 1 y, 2 z), or -1 */
  const axisOf = (d) => { const u = unit(d); return u.findIndex((v) => Math.abs(v) > 1 - 1e-7); };
  const span = (l) => l.reduce((r, v) => [Math.min(r[0], v), Math.max(r[1], v)], [Infinity, -Infinity]);

  /* ================= what the solids consist of ================= */
  function recognise(shapes, threads = []) {
    const faces = shapes.flatMap((s, body) => Kernel.faceInfo(s).map((f) => ({ ...f, body }))), box = [0, 1, 2].map((k) => span(faces.flatMap((f) => f.pts.map((q) => q[k]))));
    // balls and rings bulge out beyond their edges
    for (const f of faces) if ((f.kind === 'ball' && !f.hole) || f.kind === 'ring') for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
      const e = [0, 0, 0]; e[k] = s; const l = f.kind === 'ring' ? dot(e, f.d) : 0, flat = f.kind === 'ring' ? sub(e, f.d.map((v) => v * l)) : e; if (f.kind === 'ring' && len(flat) < 1e-6) flat[0] = 0;
      const out = f.kind === 'ring' ? (len(flat) > 1e-6 ? unit(flat) : square(f.d)) : e, c = f.kind === 'ring' ? f.p.map((v, i) => v + out[i] * f.R) : f.p, at = (r) => c.map((v, i) => v + e[i] * r);
      if (Kernel.inside(shapes[f.body], at(f.r * 0.999)) && !Kernel.inside(shapes[f.body], at(f.r * 1.001))) box[k][s > 0 ? 1 : 0] = s > 0 ? Math.max(box[k][1], at(f.r)[k]) : Math.min(box[k][0], at(f.r)[k]);
    }
    // so does a part of a shaft between them
    for (const f of faces) if (f.kind === 'round' && !f.hole) for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
      const e = [0, 0, 0]; e[k] = s; const l = dot(e, f.d), o = sub(e, f.d.map((v) => v * l)); if (len(o) < 1e-6) continue; const u = unit(o);
      for (const t of [0.1, 0.5, 0.9]) {
        const w = span(f.pts.map((q) => dot(sub(q, f.p), f.d))), c = f.p.map((v, i) => v + f.d[i] * (w[0] + (w[1] - w[0]) * t)), at = (r) => c.map((v, i) => v + u[i] * r), q = at(f.r)[k]; if (s > 0 ? q <= box[k][1] : q >= box[k][0]) continue;
        if (Kernel.inside(shapes[f.body], at(f.r * 0.999)) && !Kernel.inside(shapes[f.body], at(f.r * 1.001))) box[k][s > 0 ? 1 : 0] = q;
      }
    }
    const size = Math.hypot(...box.map(([a, b]) => b - a)), tol = size * 1e-5 + 1e-7, near = (a, b) => Math.abs(a - b) <= tol, info = { faces, box, size, tol, near, rounds: [], cones: [], balls: [], rings: [], flats: [], slants: [], odd: 0 };
    const across = (p, q, a) => Math.hypot(...[0, 1, 2].filter((k) => k !== a).map((k) => p[k] - q[k]));
    for (const f of faces) {
      if (f.kind === 'round' || f.kind === 'cone') {
        const a = axisOf(f.d); if (a < 0) { info.odd++; continue; }
        const [l, h] = span(f.pts.map((q) => q[a]));
        if (f.kind === 'cone') {
          const r = (z) => hi(f.pts.filter((q) => near(q[a], z)).map((q) => across(q, f.p, a))), old = info.cones.find((o) => o.a === a && across(o.c, f.p, a) < tol && near(o.lo, l) && near(o.hi, h) && o.hole === f.hole);
          if (!old) info.cones.push({ a, c: f.p, lo: l, hi: h, r0: r(l), r1: r(h), half: f.half, hole: f.hole, m: f.m, body: f.body }); continue;
        }
        const g = info.rounds.find((o) => o.a === a && o.body === f.body && o.hole === f.hole && near(o.r, f.r) && across(o.c, f.p, a) < tol && l <= o.hi + tol && h >= o.lo - tol);
        if (g) { g.span = Math.min(2 * Math.PI, g.span + f.span); g.lo = Math.min(g.lo, l); g.hi = Math.max(g.hi, h); g.pts.push(...f.pts); } else info.rounds.push({ a, c: f.p, r: f.r, lo: l, hi: h, span: f.span, hole: f.hole, m: f.m, pts: f.pts.slice(), body: f.body });
      } else if (f.kind === 'ball') { if (!info.balls.some((o) => len(sub(o.c, f.p)) < tol && near(o.r, f.r))) info.balls.push({ c: f.p, r: f.r, hole: f.hole, m: f.m }); }
      else if (f.kind === 'ring') { const a = axisOf(f.d); if (a < 0) info.odd++; else { const [l, h] = span(f.pts.map((q) => q[a])); info.rings.push({ a, c: f.p, R: f.R, r: f.r, m: f.m, hole: f.hole, lo: l, hi: h }); } }
      else if (f.kind === 'free') info.odd++;
    }
    /* a round surface that several solids share, such as the segments of a die, counts as one */
    for (const g of info.rounds.slice()) {
      if (g.span > Math.PI || !info.rounds.includes(g)) continue; const l = info.rounds.filter((o) => o.a === g.a && o.hole === g.hole && near(o.r, g.r) && across(o.c, g.c, g.a) < tol && near(o.lo, g.lo) && near(o.hi, g.hi));
      if (l.length > 1 && l.reduce((q, o) => q + o.span, 0) > 2 * Math.PI - 0.05) { g.span = 2 * Math.PI; g.pts = l.flatMap((o) => o.pts); info.rounds = info.rounds.filter((o) => o === g || !l.includes(o)); }
    }
    /* a round wall with a thread is told by the size of the thread */
    for (const w of threads) { const a = axisOf(w.d); if (a < 0) continue; const [z0, z1] = [w.p[a], w.p[a] + w.d[a] * w.L].sort((p, q) => p - q), r = w.inside ? w.bore : w.t.d / 2; const g = info.rounds.filter((o) => o.a === a && !!o.hole === w.inside && Math.abs(o.r - r) < 0.05 * w.t.P && across(o.c, w.p, a) < tol && o.lo < z1 - tol && o.hi > z0 + tol).sort((p, q) => q.hi - q.lo - p.hi + p.lo)[0]; if (g) { const L = w.L, all = g.hi - g.lo; g.thread = `${w.t.call}${w.left ? (/BS/.test(w.t.std) ? ' LH' : '-LH') : ''}${L < all - 0.6 * w.t.P ? ` x ${+L.toFixed(2)}` : ''}`; } }
    /* a hole: which of its ends are closed. Looked at just past the end, near the wall, so a pointed bottom counts too */
    for (const g of info.rounds) {
      g.full = g.span > Math.PI + 0.05; if (!g.hole || !g.full) continue;
      const [b, c] = [0, 1, 2].filter((k) => k !== g.a), solid = (z, s, w) => { const q = []; q[g.a] = z + s * g.r * 0.12; q[b] = g.c[b] + Math.cos(w) * g.r * 0.9; q[c] = g.c[c] + Math.sin(w) * g.r * 0.9; return Kernel.inside(shapes[g.body], q); }, shut = (z, s) => { const p = solid(z, s, 0.1), q = solid(z, s, 3.3); return p === q ? p : [1.3, 2.5, 4.9].filter((w) => solid(z, s, w)).length + 1 > 2; };
      g.shut = [shut(g.lo, -1), shut(g.hi, 1)];
    }
    for (const f of faces) if (f.kind === 'flat') {
      const a = axisOf(f.n), ext = [0, 1, 2].map((k) => span(f.pts.map((q) => q[k])));
      if (a >= 0) { if (!info.rounds.some((g) => g.hole && g.full && g.a === a && (near(ext[a][0], g.lo) || near(ext[a][0], g.hi)) && f.pts.every((q) => across(q, g.c, a) <= g.r + tol))) info.flats.push({ a, c: ext[a][0], ext, n: Math.sign(f.n[a]), pts: f.pts }); continue; }      // the bottom of a hole is told by its depth
      const z = f.n.findIndex((v) => Math.abs(v) < 1e-7); if (z < 0) info.odd++; else info.slants.push({ z, n: f.n, w: f.w, pts: f.pts, ext });
    }
    /* a turned part: a shaft, or a cone's wide end, that fills the box of the part across its axis */
    const fills = (o, r) => { const g = [0, 1, 2].filter((k) => k !== o.a).flatMap((k) => [o.c[k] - r - box[k][0], box[k][1] - o.c[k] - r]); return g.every((v) => v <= tol) && g.filter((v) => v >= -tol).length >= 3; };      // a flat on one side is allowed
    info.turned = [...info.rounds.filter((g) => !g.hole && g.full && fills(g, g.r)), ...info.cones.filter((g) => !g.hole && fills(g, Math.max(g.r0, g.r1))), ...info.rings.filter((g) => fills(g, g.R + g.r))].sort((p, q) => (q.hi - q.lo || 0) - (p.hi - p.lo || 0))[0] || null;
    /* flat faces along the axis of a turned part: pairs at the same distance on both sides of it (flats, keyways, hexagon holes: `walls`), and planes through it that divide it (`cuts`) */
    const T = info.turned; info.walls = []; info.cuts = []; info.within = false;
    if (T) {
      const all = [...info.flats.filter((f) => f.a !== T.a).map((f) => ({ f, n: [0, 1, 2].map((k) => (k === f.a ? f.n : 0)), d: f.n * (f.c - T.c[f.a]) })), ...info.slants.filter((f) => f.z === T.a).map((f) => ({ f, n: f.n, d: dot(f.n, sub(f.pts[0], T.c)) }))].map((o) => ({ ...o, ext: o.f.ext, pts: o.f.pts }));
      info.cuts = all.filter((o) => Math.abs(o.d) <= tol); info.walls = all.filter((o) => Math.abs(o.d) > tol && all.some((q) => near(q.d, o.d) && dot(q.n, o.n) < -1 + 1e-9)); const gone = new Set([...info.cuts, ...info.walls].map((o) => o.f)); info.flats = info.flats.filter((f) => !gone.has(f)); info.slants = info.slants.filter((f) => !gone.has(f));
      const free = (o) => { const p = [0, 1, 2].map((k) => (o.ext[k][0] + o.ext[k][1]) / 2 + o.n[k] * Math.abs(o.d) * 0.02), z = p[T.a]; return box[T.a].some((e) => Array.from({ length: 30 }, (_, i) => z + (e - z) * (i + 0.5) / 30).every((c) => { const q = p.slice(); q[T.a] = c; return !shapes.some((sh) => Kernel.inside(sh, q)); })); };
      info.within = info.walls.some((o) => !free(o)) || info.cuts.some((o) => !info.cuts.some((q) => Math.abs(dot(q.n, o.n)) > 1 - 1e-9 && q.ext[T.a].some((c) => box[T.a].some((e) => near(c, e)))));      // seen from no end
      /* a cone that runs into such flats does not end in a circle there */
      if (gone.size) for (const c of info.cones.filter((o) => inMiddle(T, o))) {
        const [b, e] = [0, 1, 2].filter((k) => k !== T.a), R = (z) => c.r0 + (c.r1 - c.r0) * (z - c.lo) / (c.hi - c.lo), solid = (z, r, w) => { const q = []; q[T.a] = z; q[b] = c.c[b] + Math.cos(w) * r; q[e] = c.c[e] + Math.sin(w) * r; return shapes.some((sh) => Kernel.inside(sh, q)); };
        c.rim = [c.lo + (c.hi - c.lo) * 0.03, c.hi - (c.hi - c.lo) * 0.03].map((z) => Array.from({ length: 12 }, (_, i) => solid(z, R(z) * (c.hole ? 1.01 : 0.99), 0.12 + i * Math.PI / 6)).filter((v) => !v).length < 3);
      }
    }
    return info;
  }
  const inMiddle = (T, g) => g.a === T.a && [0, 1, 2].every((k) => k === g.a || Math.abs(g.c[k] - T.c[k]) <= 1e-6 * (1 + Math.abs(T.c[k])) + Math.max(T.r || 0, T.r0 || 0, T.r1 || 0, T.R || 0) * 1e-5);
  const square = (d) => unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));

  /* ================= what has to be dimensioned ================= */
  /* views: { front, plan, side } each { d, x, g } with the edges g seen in it */
  function viewsOf(solids, info, first) {
    const front = Kernel.VIEWS.front, all = { front, plan: DV().projectedFrom(front, first ? 'down' : 'up', first), side: DV().projectedFrom(front, 'right', first) }, out = {};
    for (const [key, v] of Object.entries(all)) {
      const d = unit(v.d), x = unit(v.x), y = cross(d, x), h = axisOf(x), w = axisOf(y);
      out[key] = { key, v, h, w, z: axisOf(d), sh: Math.sign(x[h]), sw: Math.sign(y[w]), g: DV().viewGeometry(solids, v, true), at: (q) => [dot(q, x), dot(q, y)] };
      const V = out[key], b = [info.box[h].map((c) => c * V.sh).sort((p, q) => p - q), info.box[w].map((c) => c * V.sw).sort((p, q) => p - q)]; V.box = { x1: b[0][0], x2: b[0][1], y1: b[1][0], y2: b[1][1] };
    }
    /* a turned part is told by its long view and its end view, unless something points sideways; a ball by a single view */
    const T = info.turned; if (T && !info.odd && !info.within && !info.slants.length && !info.balls.length && ![...info.rounds, ...info.flats, ...info.cones, ...info.rings].some((g) => g.a !== T.a)) delete out[T.a === 2 ? 'side' : 'plan'];
    if (info.faces.length === 1 && info.balls.length === 1) { delete out.side; delete out.plan; }
    if (T && info.rounds.some((g) => g.hole && g.full && inMiddle(T, g))) {      // a turned part or a set of them with a bore: the long view is a section through the axis
      const V = T.a === 1 ? out.side : out.front, sec = { p0: T.c.slice(), sight: unit(V.v.d).map((c) => -c) }, g = DV().sectionGeometry(solids, sec, V.v); if (g) {
        V.g = g; V.section = sec; const E = Object.values(out).find((v) => v.z === T.a); if (E) { const c = E.at(T.c); E.g = { ...E.g, hidden: E.g.hidden.filter((e) => !((e.type === 'circle' || e.type === 'arc') && info.near(e.cx, c[0]) && info.near(e.cy, c[1]))) }; }      // the bores are told by the section, their broken circles would say nothing new
      }
    }
    return out;
  }
  function measure(info, views) {
    const { box, near, tol } = info, lin = [], notes = [], centres = [], loc = new Map(), has = (l, v) => l.some((q) => near(q, v)), T = info.turned, cutOpen = Object.values(views).some((v) => v.section), V = (k) => views[k], along = (a) => Object.values(views).find((v) => v.z === a), beside = (a) => ['front', 'plan', 'side'].map(V).filter((v) => v && v.z !== a);
    /* a distance along axis a, from c0 to c1, in a view; r0 and r1 say how far the measured edges reach across it */
    const place = (v, a, c0, c1, r0, r1, o = {}) => {
      const h = v.h === a, s = h ? v.sh : v.sw, t = h ? v.sw : v.sh, turn = (r) => r.map((q) => q * t).sort((p, q) => p - q), key = `${v.key} ${'xyz'[a]} ${num(c0)} ${num(c1)}${o.text || ''}`;
      if (Math.abs(c1 - c0) <= tol) return null; const old = lin.find((d) => d.key === key); if (old) { if (!o.pos) old.pos = false; return old; } lin.push({ key, v: v.key, a, c0, c1, h, from: c0 * s, to: c1 * s, r0: turn(r0), r1: turn(r1), ...o }); return lin[lin.length - 1];      // pos: it does nothing but locate a hole
    };
    const other = (v, a) => (v.h === a ? v.w : v.h);
    /* how much of a flat face is seen as a full line in a view */
    const seen = (v, a, c, r) => { const h = v.h === a, x = c * (h ? v.sh : v.sw), [p, q] = r.map((k) => k * (h ? v.sw : v.sh)).sort((m, n) => m - n); return v.g.visible.reduce((s, e) => { if (e.type !== 'line') return s; const [a1, a2, b1, b2] = h ? [e.x1, e.x2, e.y1, e.y2] : [e.y1, e.y2, e.x1, e.x2]; return near(a1, x) && near(a2, x) ? s + Math.max(0, Math.min(q, Math.max(b1, b2)) - Math.max(p, Math.min(b1, b2))) : s; }, 0); };
    const whole = (c) => !c.rim || c.rim.every(Boolean), bevel = (c) => whole(c) && Math.abs(c.half - Math.PI / 4) <= 1e-4 && c.hi - c.lo <= 0.3 * Math.max(c.r0, c.r1);
    /* 1. overall sizes; across a turned part its diameter tells them */
    for (let a = 0; a < 3; a++) {
      if ((T && a !== T.a && near(box[a][0] + box[a][1], 2 * T.c[a])) || (info.balls.length === 1 && info.balls[0].hole === false && near(box[a][1] - box[a][0], 2 * info.balls[0].r))) continue;
      const v = (T && a !== T.a && along(T.a)) || beside(a).find((k) => (a === 1 ? k.key !== 'front' : true)) || beside(a)[0], q = other(v, a), end = (c) => { const l = info.flats.filter((f) => f.a === a && near(f.c, c)).map((f) => f.ext[q]); return l.length ? [lo(l.map((r) => r[0])), hi(l.map((r) => r[1]))] : [box[q][0], box[q][1]]; };
      place(v, a, box[a][0], box[a][1], end(box[a][0]), end(box[a][1]), { overall: true });
    }
    /* 2. steps, shoulders, pockets: every flat face between the two ends, from the lower end */
    const from = (v, a) => { const q = other(v, a), l = info.flats.filter((f) => f.a === a && near(f.c, box[a][0])).map((f) => f.ext[q]); return l.length ? [lo(l.map((r) => r[0])), hi(l.map((r) => r[1]))] : [box[q][0], box[q][1]]; };
    const level = (a, c, faces, only) => {
      if (near(c, box[a][0]) || near(c, box[a][1])) return;
      const list = only ? [only] : beside(a), best = list.map((v, i) => ({ v, s: Math.max(...faces.map((f) => seen(v, a, c, f[other(v, a)]))) + (list.length - i) * tol })).sort((p, q) => q.s - p.s)[0].v, q = other(best, a);
      place(best, a, box[a][0], c, from(best, a), [lo(faces.map((f) => f[q][0])), hi(faces.map((f) => f[q][1]))]);
    };
    const levels = [0, 1, 2].map(() => []); for (const f of info.flats) { const l = levels[f.a].find((o) => near(o.c, f.c)); if (l) l.faces.push(f.ext); else levels[f.a].push({ c: f.c, faces: [f.ext] }); }
    const ends = info.rounds.filter((g) => !g.full && g.span > Math.PI - 0.05), wall = (a, c, f) => ends.some((g) => g.a !== a && near(Math.abs(c - g.c[a]), g.r) && f.every((q, k) => k === a || k === g.a || (g.c[k] >= q[0] - tol && g.c[k] <= q[1] + tol)));      // the straight side of a slot: told by its centre and radius
    levels.forEach((l, a) => l.forEach((o) => { const faces = o.faces.filter((f) => !wall(a, o.c, f)); if (faces.length) level(a, o.c, faces); }));
    if (T) {
      const told = (z) => near(z, box[T.a][0]) || near(z, box[T.a][1]) || levels[T.a].some((o) => near(o.c, z)) || lin.some((d) => d.a === T.a && (near(d.c0, z) || near(d.c1, z))), at = (z, r) => [[0, 1, 2].map((k) => (k === T.a ? [z, z] : [T.c[k] - r, T.c[k] + r]))];
      for (const g of info.rings.filter((q) => inMiddle(T, q))) if (!told(g.lo) && !told(g.hi)) { const z = near(g.lo, g.c[T.a]) ? g.hi : g.lo; level(T.a, z, at(z, g.R + g.r)); }      // a rounded step: the end where it does not run on smoothly
      if (cutOpen) for (const g of info.rounds.filter((q) => q.hole && q.full && inMiddle(T, q))) for (const z of [g.lo, g.hi]) if (!told(z) && !info.cones.some((c) => c.hole && inMiddle(T, c) && bevel(c) && (near(c.lo, z) || near(c.hi, z)))) {      // the depth of a bore, from the nearer end
        const v = beside(T.a)[0], k = other(v, T.a), e = z - box[T.a][0] < box[T.a][1] - z ? 0 : 1, l = [T.c[k] - g.r, T.c[k] + g.r]; place(v, T.a, box[T.a][e], z, from(v, T.a), l);
      }
    }
    /* 3. holes, bosses, slots and rounded corners, equal ones together */
    const names = (list, key) => { const out = []; for (const g of list) { const k = key(g), o = out.find((q) => q.k === k); if (o) o.list.push(g); else out.push({ k, list: [g] }); } return out.map((o) => o.list); }, count = (n) => (n > 1 ? `${n}x ` : '');
    const onAxis = (g) => T && inMiddle(T, g), inline = (g) => g.full && (g.hole ? cutOpen && onAxis(g) : onAxis(g) || g.hi - g.lo > 2 * g.r);
    const sink = (g) => info.cones.find((c) => c.hole && c.a === g.a && [0, 1, 2].every((k) => k === g.a || near(c.c[k], g.c[k])) && (near(c.lo, g.hi) || near(c.hi, g.lo)) && Math.max(c.r0, c.r1) > g.r + tol);
    for (const g of info.rounds) { const v = along(g.a); if (v && (g.full || g.span > Math.PI - 0.05)) centres.push({ v: v.key, c: v.at(g.c), r: g.r }); if (g.full) for (const w of beside(g.a)) centres.push({ v: w.key, line: [g.lo, g.hi].map((z) => { const q = g.c.slice(); q[g.a] = z; return w.at(q); }) }); }
    const coax = (p, q) => p.a === q.a && [0, 1, 2].every((k) => k === p.a || near(p.c[k], q.c[k])), bores = info.rounds.filter((g) => g.hole && g.full), wider = (g) => bores.find((q) => q !== g && q.body === g.body && coax(q, g) && q.r > g.r + tol && (near(q.lo, g.hi) || near(q.hi, g.lo))), sunk = new Set(bores.map(wider).filter(Boolean));
    const long = (g) => { const c = sink(g); return g.hi - g.lo + (c ? c.hi - c.lo : 0); };      // the depth of a hole counts from the face, its chamfer included
    const told = (g) => { if (!g.hole) return ''; const c = sink(g), w = wider(g), deep = g.shut[0] || g.shut[1] ? ` x ${size(long(g))} DEEP` : ' THRU'; return deep + (w ? `, CBORE Ø${size(2 * w.r)} x ${size(long(w))}` : '') + (c ? `, CSK Ø${size(2 * Math.max(c.r0, c.r1))} x ${size(2 * c.half * 180 / Math.PI)}°` : ''); };
    for (const l of names(info.rounds.filter((g) => g.full && !inline(g) && !(sunk.has(g) && !wider(g))), (g) => [g.a, num(g.r), g.hole, g.thread, told(g)].join())) {
      const g = l[0], v = along(g.a) || beside(g.a)[0], cs = sink(g); notes.push({ key: `${v.key} dia ${num(g.r)} ${l.length}${told(g)}${g.thread || ''}`, v: v.key, kind: 'dia', r: g.r, holes: l, text: g.thread ? `${count(l.length)}${g.thread}${g.hole ? `, <>${told(g)}` : ''}` : `${count(l.length)}<>${told(g)}`, at: l.map((o) => ({ c: v.at(o.c) })) });
      if (cs) centres.push(...l.map((o) => ({ v: v.key, c: v.at(o.c), r: Math.max(cs.r0, cs.r1) })));
    }
    const arcOf = (v, o) => { const c = v.at(o.c), m = v.at(o.m); return { c, dir: Math.atan2(m[1] - c[1], m[0] - c[0]), half: o.span / 2, hollow: o.hole && !slotEnd(o) }; }, slotEnd = (g) => g.span > Math.PI - 0.05;
    const rimOf = (v, o) => { const k = other(v, o.a), q = o.c.slice(), m = o.c.slice(), d = Math.hypot(...[0, 1, 2].filter((i) => i !== o.a).map((i) => o.m[i] - o.c[i])); q[k] += o.R; m[k] += d; m[o.a] = o.m[o.a]; const c = v.at(q), e = v.at(m); return { c, dir: Math.atan2(e[1] - c[1], e[0] - c[0]), half: Math.PI / 8, hollow: o.hole }; };
    const most = (l) => { const out = {}; for (const q of l) (out[q.v.key] = out[q.v.key] || []).push(q); return Object.values(out).sort((p, q) => q.length - p.length)[0]; };
    const curved = [...info.rounds.filter((g) => !g.full).map((g) => { const v = along(g.a) || beside(g.a)[0]; return { r: g.r, end: slotEnd(g), v, at: arcOf(v, g) }; }), ...info.rings.map((g) => { const v = beside(g.a)[0]; return { r: g.r, end: false, v, at: rimOf(v, g) }; })];
    for (const l of names(curved, (g) => [g.end, num(g.r)].join())) { const q = most(l); notes.push({ key: `${q[0].v.key} rad ${num(l[0].r)} ${l.length} ${l[0].end ? 'end' : ''}`, v: q[0].v.key, kind: 'rad', r: l[0].r, text: `${count(l.length)}<>`, at: q.map((o) => o.at) }); }
    /* 4. where the holes and slots are: equal holes on a circle by the circle, the others from the edges, or from the axis of a turned part */
    const placed = new Set();
    for (const l of names(info.rounds.filter((g) => g.full && !onAxis(g)), (g) => [g.a, num(g.r), g.hole].join())) {
      const v = along(l[0].a); if (!v || l.length < 3) continue; const q = l.map((g) => v.at(g.c)), m = [0, 1].map((k) => q.reduce((s, p) => s + p[k], 0) / q.length), r = Math.hypot(q[0][0] - m[0], q[0][1] - m[1]), w = q.map((p) => Math.atan2(p[1] - m[1], p[0] - m[0])).sort((p, n) => p - n);
      if (!(r > tol) || !q.every((p) => near(Math.hypot(p[0] - m[0], p[1] - m[1]), r)) || !w.every((p, i) => Math.abs(((w[(i + 1) % w.length] - p + 4 * Math.PI) % (2 * Math.PI)) - 2 * Math.PI / w.length) < 1e-4)) continue;
      const mid = T && T.a === l[0].a && near(m[0], v.at(T.c)[0]) && near(m[1], v.at(T.c)[1]); if (l.length === 4 && !mid && w.some((p) => Math.abs(Math.sin(4 * p + Math.PI)) < 1e-4 && Math.abs(Math.cos(2 * p)) < 1e-4)) continue;      // a square of holes is told by its sides
      l.forEach((g) => placed.add(g)); const by = notes.length; notes.push({ key: `${v.key} pcd ${num(r)}`, v: v.key, kind: 'dia', r, text: '<> PCD', at: [{ c: m }], ring: true }); centres.push({ v: v.key, ring: m, r });
      const a0 = w.map((p) => (p + 2 * Math.PI) % (Math.PI / 2)).every((p) => p > 1e-4 && p < Math.PI / 2 - 1e-4); if (a0) { const p = w.map((n) => (n + 2 * Math.PI) % (2 * Math.PI)).sort((n, o) => n - o)[0]; notes.push({ key: `${v.key} ang ${num(p)}`, v: v.key, kind: 'ang', c: m, r, ang: p }); }
      const own = notes.slice(by).concat(mid ? [] : where(v, l[0].a, m)); l.forEach((g) => loc.set(g, own));
    }
    function where(v, a, c, g) {      // both coordinates of a centre; a shaft in the middle of the part needs none
      if (g && !g.hole && near(c[0], (v.box.x1 + v.box.x2) / 2) && near(c[1], (v.box.y1 + v.box.y2) / 2)) return []; const by = [];
      for (const [k, s, i] of [[v.h, v.sh, 0], [v.w, v.sw, 1]]) { const z = c[i] * s, t = T && T.a === a, q = other(v, k), y = c[1 - i] * (i ? v.sh : v.sw), c0 = t ? T.c[k] : box[k][0]; by.push(place(v, k, c0, z, t ? [T.c[q], T.c[q]] : from(v, k), [y, y], { pos: true })); }
      return by.filter(Boolean);
    }
    for (const g of info.rounds) { const v = along(g.a); if (!v || placed.has(g) || onAxis(g) || !(g.full || g.span > Math.PI - 0.05) || (T && inline(g) && onAxis(g))) continue; loc.set(g, where(v, g.a, v.at(g.c), g)); }
    /* 5. diameters of shafts, and of the ends of cones, across the axis */
    const across = (a, c, r, l, h, o) => { const v = beside(a)[0], k = other(v, a); place(v, k, c[k] - r, c[k] + r, [l, h], [l, h], { text: 'Ø<>', ...o }); };
    for (const g of info.rounds.filter(inline)) across(g.a, g.c, g.r, g.lo, g.hi, g.thread ? { text: g.thread } : undefined);
    const tips = (c) => [[c.lo, c.r0], [c.hi, c.r1]], slope = info.cones.filter((c) => !c.hole || (cutOpen && inMiddle(T, c)));
    for (const l of names(slope.filter((q) => !whole(q)), (c) => [c.a, num(c.half), num(Math.max(c.r0, c.r1))].join())) {      // a cone that runs into a hexagon: its wide end and its angle
      const c = l[0], v = beside(c.a)[0], k = other(v, c.a), t = tips(c), e = c.r1 > c.r0 ? 1 : -1, d = [0, 0]; d[v.h === c.a ? 0 : 1] = e * (v.h === c.a ? v.sh : v.sw) * (c.hole ? 1 : -1);
      notes.push({ key: `${v.key} csk ${num(Math.max(c.r0, c.r1))}`, v: v.key, kind: 'slant', text: `${c.hole ? 'CSK ' : ''}Ø${size(2 * Math.max(c.r0, c.r1))} x ${size(2 * c.half * 180 / Math.PI)}°`, at: [1, -1].map((s) => t.map(([z, r]) => { const q = c.c.slice(); q[c.a] = z; q[k] += r * s; return v.at(q); })), out: [d, d], ...(v.h === c.a ? { beyond: d[0] > 0 ? 'right' : 'left' } : {}) });
    }
    for (const c of slope.filter((q) => whole(q) && !bevel(q))) for (const [z, r] of tips(c)) { if (r <= tol) continue; if (!info.rounds.some((g) => g.a === c.a && near(g.r, r) && g.hole === c.hole)) across(c.a, c.c, r, z, z); level(c.a, z, [[0, 1, 2].map((k) => (k === c.a ? [z, z] : [c.c[k] - r, c.c[k] + r]))]); }
    for (const l of names(slope.filter(bevel), (c) => [c.a, num(c.hi - c.lo)].join())) {
      const c = l[0], v = beside(c.a)[0], k = other(v, c.a), at = l.map((o) => tips(o).map(([z, r]) => { const q = o.c.slice(); q[o.a] = z; q[k] += r; return v.at(q); })); notes.push({ key: `${v.key} cone ${num(c.hi - c.lo)} ${l.length}`, v: v.key, kind: 'slant', text: `${count(l.length)}${size(c.hi - c.lo)} x 45°`, at });
    }
    for (const c of slope.filter(bevel)) if (![c.lo, c.hi].some((z) => near(z, box[c.a][0]) || near(z, box[c.a][1]) || levels[c.a].some((o) => near(o.c, z)))) level(c.a, c.lo, [[0, 1, 2].map((k) => (k === c.a ? [c.lo, c.lo] : [c.c[k] - c.r0, c.c[k] + c.r0]))]);
    for (const c of slope.filter(bevel)) { const [z, r] = tips(c).sort((p, q) => (c.hole ? p[1] - q[1] : q[1] - p[1]))[0]; if (r > tol && !info.rounds.some((g) => g.a === c.a && g.hole === c.hole && near(g.r, r))) across(c.a, c.c, r, z, z); }      // a bevel that ends on no shaft or bore: its own diameter
    /* 6. sloping flat faces: a 45° chamfer by its leg, faces that lie opposite each other by their distance, the rest by their ends */
    const slants = info.slants.map((f) => { const v = along(f.z); if (!v) return null; const q = f.pts.map((p) => v.at(p)), t = [-v.at(f.n)[1], v.at(f.n)[0]], s = q.map((p) => p[0] * t[0] + p[1] * t[1]); return { ...f, v, e: [q[s.indexOf(lo(s))], q[s.indexOf(hi(s))]], out: v.at(f.n) }; }).filter(Boolean), done = new Set(), opposite = [];
    for (const f of slants) {
      if (done.has(f)) continue; const p = slants.find((g) => g !== f && g.z === f.z && !done.has(g) && dot(g.n, f.n) < -1 + 1e-9 && g.w + f.w > tol && Math.abs(Math.hypot(f.e[0][0] - f.e[1][0], f.e[0][1] - f.e[1][1]) - Math.hypot(g.e[0][0] - g.e[1][0], g.e[0][1] - g.e[1][1])) < tol);
      const leg = Math.abs(f.e[0][0] - f.e[1][0]), eq = near(leg, Math.abs(f.e[0][1] - f.e[1][1])); if (!p || (eq && f.w + p.w > 4 * leg)) continue; done.add(f); done.add(p); if (!opposite.some((o) => o.v === f.v && near(o.s, f.w + p.w))) opposite.push({ v: f.v, s: f.w + p.w, f });
    }
    for (const o of opposite) { const k = o.v; if ([k.h, k.w].some((a) => near(box[a][1] - box[a][0], o.s) && box[a].every((c) => levels[a].some((q) => near(q.c, c))))) continue; const m = [0, 1].map((i) => (o.f.e[0][i] + o.f.e[1][i]) / 2), q = [0, 1].map((i) => m[i] - o.f.out[i] * o.s); notes.push({ key: `${k.key} flats ${num(o.s)}`, v: k.key, kind: 'ali', p: o.f.e[0], q: q.map((c, i) => c + o.f.e[0][i] - m[i]), m, around: slants.filter((f) => f.v === k && near(f.w, o.f.w)).flatMap((f) => f.e) }); }
    const rest = slants.filter((f) => !done.has(f)), leg = (f) => Math.abs(f.e[0][0] - f.e[1][0]), even = (f) => near(leg(f), Math.abs(f.e[0][1] - f.e[1][1])) && leg(f) <= 0.35 * Math.min(...[f.v.h, f.v.w].map((k) => box[k][1] - box[k][0]));
    for (const l of names(rest.filter(even), (f) => num(leg(f)))) { const q = most(l); notes.push({ key: `${q[0].v.key} chamfer ${num(leg(l[0]))} ${l.length}`, v: q[0].v.key, kind: 'slant', text: `${count(l.length)}${size(leg(l[0]))} x 45°`, at: q.map((f) => f.e), out: q.map((f) => f.out) }); }
    /* a face that runs smoothly into a rounded end needs nothing more there: centre and radius of the end are given */
    const led = (f, e) => info.rounds.some((g) => { if (g.a !== f.z || !(g.full || g.span > Math.PI - 0.05 || info.rounds.some((q) => q !== g && q.full && coax(q, g)))) return false; const c = f.v.at(g.c), n = f.out; return near(Math.hypot(e[0] - c[0], e[1] - c[1]), g.r) && Math.abs(Math.abs((e[0] - c[0]) * n[0] + (e[1] - c[1]) * n[1]) - g.r) < g.r * 1e-3; });
    for (const f of rest.filter((q) => !even(q))) for (const e of f.e.filter((q) => !led(f, q))) for (const [k, s, i] of [[f.v.h, f.v.sh, 0], [f.v.w, f.v.sw, 1]]) { const c = e[i] * s; if (!levels[k].some((o) => near(o.c, c))) { const x = [0, 1, 2].map((m) => box[m].slice()); x[k] = [c, c]; x[other(f.v, k)] = [0, 0].map(() => e[1 - i] * (i ? f.v.sh : f.v.sw)); level(k, c, [x], f.v); } }
    /* flats along a turned part: the distance across them, once; planes that divide it: the angle between two of them */
    if (T) {
      const v = along(T.a), said = [];
      for (const o of info.walls.slice().sort((p, q) => (axisOf(q.n) >= 0) - (axisOf(p.n) >= 0))) {
        const d = Math.abs(o.d); if (said.some((c) => near(c, d))) continue; said.push(d); const k = axisOf(o.n);
        if (k >= 0) { const e = o.ext[other(v, k)]; place(v, k, T.c[k] - d, T.c[k] + d, e, e); continue; }
        const u = v.at(o.n), q = o.pts.map((p) => v.at(p)), t = q.map((p) => p[1] * u[0] - p[0] * u[1]), p0 = q[t.indexOf(lo(t))], p1 = q[t.indexOf(hi(t))], over = (p) => p.map((c, i) => c - u[i] * 2 * o.d); notes.push({ key: `${v.key} flats ${num(2 * d)}`, v: v.key, kind: 'ali', p: p0, q: over(p0), m: [0, 1].map((i) => (p0[i] + p1[i]) / 2), around: info.walls.filter((w) => near(Math.abs(w.d), d)).flatMap((w) => w.pts.map((p) => v.at(p))) });
      }
      const c = v.at(T.c), far = info.cuts.map((o) => o.pts.map((p) => v.at(p)).sort((p, q) => Math.hypot(q[0] - c[0], q[1] - c[1]) - Math.hypot(p[0] - c[0], p[1] - c[1]))[0]), w = far.map((p) => (Math.atan2(p[1] - c[1], p[0] - c[0]) + 2 * Math.PI + 1e-6) % (2 * Math.PI)).sort((p, q) => p - q).filter((p, i, l) => !i || p - l[i - 1] > 1e-4);
      if (w.length > 1) { const r = Math.max(...far.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))), gap = (i) => (w[(i + 1) % w.length] - w[i] + 2 * Math.PI) % (2 * Math.PI), even = w.every((_, i) => Math.abs(gap(i) - gap(0)) < 1e-4); if (!even || w.length > 2) for (let i = 0; i < (even ? 1 : w.length - 1); i++) notes.push({ key: `${v.key} part ${num(w[i])}`, v: v.key, kind: 'ang', c, r, from: w[i], ang: w[i] + gap(i), text: even ? `${w.length}x <>` : '', off: 1.35 }); }
    }
    /* 7. rounded rims and balls; the corner where equal roundings meet is told by them */
    for (const o of info.rings) { const k = other(beside(o.a)[0], o.a); if (T && near(o.r + o.R, box[k][1] - T.c[k]) && !info.rounds.length) across(o.a, o.c, o.R, o.c[o.a], o.c[o.a]); }
    for (const b of info.balls.filter((q) => !curved.some((g) => !g.end && near(g.r, q.r)))) { const v = V('front'), m = v.at(b.m), c = v.at(b.c), whole = [0, 1, 2].every((k) => near(box[k][1] - box[k][0], 2 * b.r)); notes.push({ key: `front ball ${num(b.r)} ${num(c[0])}`, v: 'front', kind: whole ? 'dia' : 'rad', r: b.r, text: 'S<>', at: [{ c, dir: Math.hypot(m[0] - c[0], m[1] - c[1]) > b.r * 0.1 ? Math.atan2(m[1] - c[1], m[0] - c[0]) : Math.PI / 4, half: Math.PI / 6 }] }); }
    return { lin, notes, centres, loc, gd: [] };
  }

  /* ================= where it goes on the sheet (millimetres) ================= */
  const TXT = 3, FIRST = 10, ROW = 8, SCALES = [100, 50, 20, 10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000, 1 / 2000, 1 / 5000], PAPERS = ['A3', 'A2', 'A1', 'A0'], BLOCK = [180, 36], GH = 5.5;      // GH: height of a tolerance frame
  const EXACT = 'SHEET-EXACT', LAND = 0.4, frame = (g, x, y, leader) => ({ type: 'gdtol', x, y, h: GH, rot: 0, sym: g.sym, tol: g.tol, dia: !!g.dia, mat: '', datums: g.datums.slice(), leader: leader || null, ...(leader ? { landing: LAND } : {}) }), wideFrame = (g) => Math.max(...Ent.prims(frame(g, 0, 0)).filter((p) => p.k === 'seg').map((p) => p.b.x));
  const wide = (s) => s.length * TXT * 0.62 + TXT;
  /* which side of a view every distance goes to, and in which row; far too many of them are told from one zero line instead */
  function rows(plan, views, unitK) {
    const out = {};
    for (const v of Object.values(views)) {
      const b = v.box, sides = { bottom: [], top: [], left: [], right: [] }, busy = plan.notes.some((n) => n.v === v.key && n.kind === 'dia');
      for (const d of plan.lin.filter((q) => q.v === v.key)) {
        const [a0, a1] = d.h ? [b.y1, b.y2] : [b.x1, b.x2], low = Math.max(d.r0[0], d.r1[0]) - a0, high = a1 - Math.min(d.r0[1], d.r1[1]);
        const side = d.h ? (low <= high + 1e-9 ? 'bottom' : 'top') : low <= high + 1e-9 || busy ? 'left' : 'right'; sides[side].push({ ...d });
      }
      for (const [k, l] of Object.entries(sides)) {
        l.sort((p, q) => !!p.overall - !!q.overall || Math.abs(p.to - p.from) - Math.abs(q.to - q.from));
        const inner = l.filter((d) => !d.overall && !d.text), many = inner.length > 7 && inner.every((d) => Math.abs(d.from - inner[0].from) < 1e-6);
        if (many) { inner.sort((p, q) => p.to - q.to); l.ord = inner; l.splice(0, l.length, ...l.filter((d) => !inner.includes(d))); }
        l.forEach((d, i) => { const s = [d.from, d.to].sort((p, q) => p - q), pad = wide('000.00') / unitK / 4; d.row = 1 + Math.max(-1, ...l.slice(0, i).filter((q) => { const t = [q.from, q.to].sort((m, n) => m - n); return t[0] < s[1] + pad && t[1] > s[0] - pad; }).map((q) => q.row)); });
        const n = l.length ? 1 + Math.max(...l.map((d) => d.row)) : 0, o = l.ord ? 14 + wide('000.00') : 0; l.room = n || o ? o + (n ? FIRST + (n - 1) * ROW + TXT * 2 : 0) : 5; l.ordRoom = o; void k;
      }
      const notes = plan.notes.filter((n) => n.v === v.key); sides.right.room = Math.max(sides.right.room, notes.length ? 12 + Math.max(...notes.map((n) => wide((n.text || '').replace('<>', '000.00')))) : 0); if (notes.length) sides.top.room = Math.max(sides.top.room, 12); for (const n of notes) if (n.beyond) sides[n.beyond].room = (sides[n.beyond].length ? FIRST + sides[n.beyond].length * ROW : 0) + wide(n.text) + 12;
      const gd = plan.gd.filter((q) => q.v === v.key); if (gd.length) { const w = Math.max(...gd.map((q) => (q.kind === 'line' ? wideFrame(q) : 0)), ...notes.map((n) => (n.gd ? wideFrame(n.gd) : 0))); sides.right.room = Math.max(sides.right.room, 14 + w); sides.top.room = Math.max(sides.top.room, gd.some((q) => q.kind === 'line') ? 18 : 14); sides.left.room = Math.max(sides.left.room, 14); sides.bottom.room = Math.max(sides.bottom.room, 14); }
      out[v.key] = sides;
    }
    return out;
  }
  function compose(plan, views, o) {
    const has = (k) => !!views[k], sizeOf = (k) => (has(k) ? [views[k].box.x2 - views[k].box.x1, views[k].box.y2 - views[k].box.y1] : [0, 0]);
    const attempt = (paper, k) => {
      const [PW, PH] = Commands.SHEETS[paper], f = k * o.unit, side = rows(plan, views, f), m = (v, s) => (has(v) ? side[v][s].room : 0), F = sizeOf('front'), Q = sizeOf('plan'), S = sizeOf('side');
      const L = Math.max(m('front', 'left'), m('plan', 'left')), R = Math.max(m('front', 'right'), m('plan', 'right')), T = Math.max(m('front', 'top'), m('side', 'top')), B = Math.max(m('front', 'bottom'), m('side', 'bottom'));
      const w1 = L + Math.max(F[0], Q[0]) * f + R, w2 = has('side') ? m('side', 'left') + S[0] * f + m('side', 'right') : 0, h1 = T + F[1] * f + B, h2 = has('plan') ? m('plan', 'top') + Q[1] * f + m('plan', 'bottom') : 0;
      const x0 = 22, x1 = PW - 12, y0 = o.note ? 22 : 12, y1 = PH - 12, bx = PW - 10 - BLOCK[0] - 2, by = 10 + BLOCK[1] + 2;      // inside the frame; the title block takes the lower right corner
      const low = o.first ? (h2 ? w1 : w1 + w2) : w1 + w2, base = x0 + low > bx ? by : y0; if (w1 + w2 > x1 - x0 || h1 + h2 > y1 - base) return null;
      const gx = (x1 - x0 - w1 - w2) / (w2 ? 3 : 2), gy = (y1 - base - h1 - h2) / (h2 ? 3 : 2), X = x0 + Math.min(gx, 30) + L, up = y1 - Math.min(gy, 25), at = {}, put = (v, x, y) => { if (has(v)) at[v] = P(x - views[v].box.x1 * f, y - views[v].box.y1 * f); };
      const yF = o.first ? up - T - F[1] * f : up - h2 - Math.min(gy, 25) - T - F[1] * f, xS = X + Math.max(F[0], Q[0]) * f + R + Math.min(gx, 30) + m('side', 'left');
      put('front', X, yF); put('side', xS, yF); put('plan', X, o.first ? yF - B - Math.min(gy, 25) - m('plan', 'top') - Q[1] * f : up - m('plan', 'top') - Q[1] * f);
      const xr = X + Math.max(F[0], Q[0]) * f + R + 4, free = o.first ? (w2 ? { x1: xr, y1: by, x2: x1, y2: yF - B - 2 } : { x1: xr, y1: by, x2: x1, y2: y1 }) : (w2 ? { x1: xr, y1: up - h2, x2: x1, y2: y1 } : { x1: xr, y1: by, x2: x1, y2: y1 });
      const end = has('side') ? xS + S[0] * f + m('side', 'right') + 4 : 0, rest = w2 ? { x1: end, y1: by, x2: x1, y2: y1 } : free;
      return { paper, k, f, side, at, free: [free, rest], big: Math.max(F[0], F[1], Q[1], S[0]) * f };
    };
    const papers = Commands.inches && Commands.inches() ? ['B', 'C', 'D', 'E'] : PAPERS, last = papers[papers.length - 1];
    for (const paper of papers) for (const k of SCALES) { const r = attempt(paper, k); if (r) { if (r.big >= 45 || paper === last || (paper !== papers[0] && r.big >= 30)) return r; break; } }
    for (const k of SCALES) { const r = attempt(last, k); if (r) return r; }
    throw new Error('the views do not fit on a sheet');
  }

  /* ================= the objects ================= */
  const segCuts = (a, b, r) => { let t0 = 0, t1 = 1; const d = [b.x - a.x, b.y - a.y]; for (const [p, q] of [[-d[0], a.x - r.x1], [d[0], r.x2 - a.x], [-d[1], a.y - r.y1], [d[1], r.y2 - a.y]]) { if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; } const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; } return true; };
  const crosses = (a, b, p, q) => { const s = (m, n, o) => (n.x - m.x) * (o.y - m.y) - (n.y - m.y) * (o.x - m.x), e = 1e-6; return s(a, b, p) * s(a, b, q) < -e && s(p, q, a) * s(p, q, b) < -e; };
  const meets = (a, b) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
  function drawn(plan, views, sheet, o) {
    const out = [], [PW, PH] = Commands.SHEETS[sheet.paper], f = sheet.f, lfac = 1 / f, dim = (key, e) => out.push({ type: 'dim', dimstyle: 'SHEET', lfac, dec, layer: 'DIMS', auto3d: key, ...e });      // auto0, added at the end, tells later whether the user has changed it
    for (const v of Object.values(views)) {
      const at = sheet.at[v.key], pt = (q) => P(at.x + q[0] * f, at.y + q[1] * f), b = { x1: at.x + v.box.x1 * f, x2: at.x + v.box.x2 * f, y1: at.y + v.box.y1 * f, y2: at.y + v.box.y2 * f }, sides = sheet.side[v.key], taken = [], segs = [], dimAt = {}, gd = plan.gd.filter((q) => q.v === v.key), put = (key, e) => out.push({ layer: 'DIMS', auto3d: key, ...e, auto1: [e.x, e.y] });      // auto1: where it was put, tells later whether the user has moved it
      for (const e of v.g.visible.concat(v.g.hidden)) for (const pr of Ent.prims(e)) for (const pl of Ent.tessAll(pr)) for (let i = 1; i < pl.length; i++) segs.push([pt([pl[i - 1].x, pl[i - 1].y]), pt([pl[i].x, pl[i].y])]);
      const outline = segs.length;
      /* centre lines */
      const seenC = new Set(), axis = (p, q) => { const k = [p.x, p.y, q.x, q.y].map((c) => c.toFixed(2)).join(); if (!seenC.has(k)) { seenC.add(k); out.push({ type: 'line', x1: p.x, y1: p.y, x2: q.x, y2: q.y, layer: 'CENTER', ltScale: 0.35, auto3d: `centre ${v.key} ${k}` }); segs.push([p, q]); } };
      const crossAt = new Map(); for (const c of plan.centres.filter((q) => q.v === v.key && q.c)) { const k = c.c.map((x) => x.toFixed(4)).join(), old = crossAt.get(k); if (!old || old.r < c.r) crossAt.set(k, c); }
      for (const c of crossAt.values()) { const p = pt(c.c), r = c.r * f + 2.5; axis(P(p.x - r, p.y), P(p.x + r, p.y)); axis(P(p.x, p.y - r), P(p.x, p.y + r)); }
      const lines = new Map(); for (const c of plan.centres.filter((q) => q.v === v.key && q.line)) { const [p, q] = c.line.map(pt), h = Math.abs(p.y - q.y) < 1e-6, k = `${h ? 'h' : 'v'}${(h ? p.y : p.x).toFixed(3)}`, r = h ? [p.x, q.x] : [p.y, q.y], old = lines.get(k) || { h, c: h ? p.y : p.x, r: [Infinity, -Infinity] }; old.r = [Math.min(old.r[0], ...r), Math.max(old.r[1], ...r)]; lines.set(k, old); }
      for (const l of lines.values()) { const [p, q] = [l.r[0] - 2.5, l.r[1] + 2.5]; if (l.h) axis(P(p, l.c), P(q, l.c)); else axis(P(l.c, p), P(l.c, q)); }
      for (const c of plan.centres.filter((q) => q.v === v.key && q.ring)) { const p = pt(c.ring); out.push({ type: 'circle', cx: p.x, cy: p.y, r: c.r * f, layer: 'CENTER', ltScale: 0.35, auto3d: `ring ${v.key} ${c.r.toFixed(3)}` }); }
      /* distances in rows beside the view */
      for (const [name, l] of Object.entries(sides)) {
        const h = name === 'bottom' || name === 'top', out1 = name === 'bottom' || name === 'left' ? -1 : 1, edge = { bottom: b.y1, top: b.y2, left: b.x1, right: b.x2 }[name], pick = (r) => (out1 < 0 ? r[0] : r[1]);
        for (const d of l) {
          const w = edge + out1 * ((l.ordRoom || 0) + FIRST + d.row * ROW), p = pt(h ? [d.from, pick(d.r0)] : [pick(d.r0), d.from]), q = pt(h ? [d.to, pick(d.r1)] : [pick(d.r1), d.to]), s = Math.abs(d.to - d.from) * f, label = (d.text || '<>').replace('<>', size(Math.abs(d.to - d.from))), t = wide(label) + (d.exact ? 2 : 0);
          const e = h ? { x1: p.x, y1: p.y, x2: q.x, y2: q.y, ox: (p.x + q.x) / 2, oy: w, rot: 0 } : { x1: p.x, y1: p.y, x2: q.x, y2: q.y, ox: w, oy: (p.y + q.y) / 2, rot: Math.PI / 2 };
          let c = (h ? p.x + q.x : p.y + q.y) / 2; dimAt[d.key] = { h, w, ends: (h ? [p.x, q.x] : [p.y, q.y]).sort((m, n) => m - n), beyond: s < t + 2 }; if (s < t + 2) { c = Math.max(h ? p.x : p.y, h ? q.x : q.y) + t / 2 + 1; if (h) Object.assign(e, { tpx: c, tpy: w + TXT * 0.95 }); else Object.assign(e, { tpx: w - TXT * 0.95, tpy: c }); }      // no room between the arrows: the text goes beyond the end
          dim(d.key, { ...e, ...(d.text ? { text: d.text } : {}), ...(d.exact ? { dimstyle: EXACT } : {}) }); taken.push(h ? { x1: c - t / 2, x2: c + t / 2, y1: w - 0.5, y2: w + TXT * 1.6 } : { x1: w - TXT * 1.6, x2: w + 0.5, y1: c - t / 2, y2: c + t / 2 });
          segs.push(h ? [P(p.x, w), P(q.x, w)] : [P(w, p.y), P(w, q.y)], [p, h ? P(p.x, w) : P(w, p.y)], [q, h ? P(q.x, w) : P(w, q.y)]);
        }
        if (l.ord) {      // many distances: written side by side along one line, each from the same zero
          const zero = l.ord[0], all = [{ key: `${zero.key} zero`, to: zero.from, r1: zero.r0 }, ...l.ord], y = all.map((d) => pt([d.to, d.to])[h ? 'x' : 'y']), order = y.map((c, i) => i).sort((p, q) => y[p] - y[q]), room = TXT * 1.7, pos = order.map((i) => y[i]);
          for (let n = 0; n < 60; n++) for (let i = 1; i < pos.length; i++) { const g = room - (pos[i] - pos[i - 1]); if (g > 0) { pos[i - 1] -= g / 2; pos[i] += g / 2; } }
          const datum = pt([zero.from, zero.from]); order.forEach((i, n) => { const d = all[i], q = pt(h ? [d.to, pick(d.r1)] : [pick(d.r1), d.to]), w = edge + out1 * 14; dim(`${d.key} ord`, { kind: 'ord', axis: h ? 'x' : 'y', x1: q.x, y1: q.y, ox: h ? pos[n] : w, oy: h ? w : pos[n], bx: datum.x, by: datum.y, ...(d.exact ? { dimstyle: EXACT } : {}) }); });
          taken.push(h ? { x1: pos[0] - 3, x2: pos[pos.length - 1] + 3, y1: Math.min(edge, edge + out1 * l.ordRoom), y2: Math.max(edge, edge + out1 * l.ordRoom) } : { x1: Math.min(edge, edge + out1 * l.ordRoom), x2: Math.max(edge, edge + out1 * l.ordRoom), y1: pos[0] - 3, y2: pos[pos.length - 1] + 3 });
        }
      }
      /* sizes of holes, roundings and chamfers: each at the end of a leader, at the best free place */
      const cell = { x1: b.x1 - sides.left.room, x2: b.x2 + sides.right.room, y1: b.y1 - sides.bottom.room, y2: b.y2 + Math.max(sides.top.room, 12) };
      const spot = (starts, t, shape) => {      // starts: [{ p, dirs }]: where the leader begins and where it may go; shape: the room for what stands at its end
        let best = null;
        for (const s of starts) for (const [i, w] of s.dirs.entries()) for (const r of [4, 6, 8, 10, 12, 15, 18, 21, 25, 29, 33, 37, 42, 47, 53, 60, 68, 76, 85, 95, 110]) {
          const e = P(s.p.x + Math.cos(w) * r, s.p.y + Math.sin(w) * r), sx = Math.cos(w) >= 0 ? 1 : -1, [low, high] = shape || [1.5, TXT * 1.7], box = { x1: sx > 0 ? e.x - 0.5 : e.x - t - 1, x2: sx > 0 ? e.x + t + 1 : e.x + 0.5, y1: e.y - low, y2: e.y + high };
          let cost = r * 0.05 + i * 0.12 + (s.cost || 0) + (shape && !s.c ? (meets({ ...box, y1: box.y1 + 0.7, y2: box.y2 - 0.7 }, b) ? 14 : 0) : meets(box, b) ? (v.section ? 8 : 2) : 0); if (box.x1 < cell.x1 || box.x2 > cell.x2 || box.y1 < cell.y1 || box.y2 > cell.y2) cost += 12; if (shape && (box.x1 < 21 || box.x2 > PW - 11 || box.y1 < 21 || box.y2 > PH - 11 || (box.x2 > PW - 11 - BLOCK[0] && box.y1 < 11 + BLOCK[1]))) cost += 100;
          for (const q of taken) { if (meets(box, q)) cost += 20; else if (segCuts(s.p, e, q)) cost += 6; } if (shape && !s.c) segs.forEach(([p, q], j) => { if (crosses(s.p, e, p, q)) cost += j < outline ? 4 : 1.2; }); for (const [p, q] of segs) { if (segCuts(p, q, box)) cost += 4; if (cost > (best ? best.cost : Infinity)) break; }
          if (!best || cost < best.cost) best = { cost, s, e, box };
        }
        taken.push(best.box); segs.push([best.s.p, best.e]); return best;
      };
      const fan = (m, h, n) => Array.from({ length: n }, (_, i) => m + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * h / ((n - 1) / 2 || 1)), notes = plan.notes.filter((q) => q.v === v.key).sort((p, q) => (p.kind === 'ang' ? -1 : 0) - (q.kind === 'ang' ? -1 : 0) || (p.r || 0) - (q.r || 0));
      /* the letter of an axis stands in line with the dimension of its diameter, at the end that is free */
      for (const g of gd.filter((q) => q.kind === 'axis')) {
        const d = dimAt[g.dim]; if (!d) continue; const all = [-1, 1].map((s) => { const c = s < 0 ? d.ends[0] : d.ends[1], L = GH * 2, q = [c, c + s * L].sort((m, n) => m - n), box = d.h ? { x1: q[0], x2: q[1], y1: d.w - GH * 0.6, y2: d.w + GH * 0.6 } : { x1: d.w - GH * 0.6, x2: d.w + GH * 0.6, y1: q[0], y2: q[1] }, hit = { x1: box.x1 + 0.1, x2: box.x2 - 0.1, y1: box.y1 + 0.1, y2: box.y2 - 0.1 }; return { s, c, box, cost: (s > 0 && d.beyond ? 50 : 0) + taken.filter((t) => meets(t, box)).length * 20 + segs.filter(([m, n]) => segCuts(m, n, hit)).length + (box.x1 < cell.x1 || box.x2 > cell.x2 || box.y1 < cell.y1 || box.y2 > cell.y2 ? 3 : 0) }; }).sort((m, n) => m.cost - n.cost)[0];
        taken.push(all.box); put(g.key, { type: 'datum', x: d.h ? all.c : d.w, y: d.h ? d.w : all.c, h: GH, rot: d.h ? (all.s > 0 ? 0 : Math.PI) : all.s * Math.PI / 2, letter: g.letter, leader: null });
      }
      const under = (n, x, y, sx, t) => { if (!n.gd) return; const w = wideFrame(n.gd); put(`gd ${n.key}`, frame(n.gd, sx > 0 ? x : x - w, y - 1.2 - GH / 2)); void t; };
      for (const n of notes) {
        if (n.kind === 'ali') { const p = pt(n.p), q = pt(n.q), d = G.norm(P(q.x - p.x, q.y - p.y)), u = P(-d.y, d.x), m = pt(n.m), s = (m.x - p.x) * u.x + (m.y - p.y) * u.y > 0 ? -1 : 1, far = 8 + Math.max(0, ...n.around.map((c) => { const a = pt(c); return ((a.x - p.x) * u.x + (a.y - p.y) * u.y) * s; })); dim(n.key, { x1: p.x, y1: p.y, x2: q.x, y2: q.y, ox: p.x + u.x * s * far, oy: p.y + u.y * s * far, rot: null }); continue; }
        if (n.kind === 'ang') { const c = pt(n.c), r = n.r * f, a0 = n.from || 0, m = (a0 + n.ang) / 2, q = r * (n.off || 0.6); dim(n.key, { kind: 'ang', vx: c.x, vy: c.y, x1: c.x + r * Math.cos(a0), y1: c.y + r * Math.sin(a0), x2: c.x + r * Math.cos(n.ang), y2: c.y + r * Math.sin(n.ang), ox: c.x + q * Math.cos(m), oy: c.y + q * Math.sin(m), ...(n.text ? { text: n.text } : {}), ...(n.exact ? { dimstyle: EXACT } : {}) }); continue; }
        if (n.kind === 'slant') {
          const s = spot(n.at.map(([p, q], i) => { const a = pt(p), c = pt(q), m = P((a.x + c.x) / 2, (a.y + c.y) / 2), o1 = n.out ? n.out[i] : (() => { const u = [-(c.y - a.y), c.x - a.x], z = P((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2); return u[0] * (m.x - z.x) + u[1] * (m.y - z.y) < 0 ? u.map((x) => -x) : u; })(); return { p: m, dirs: fan(Math.atan2(o1[1], o1[0]), 0.7, 5) }; }), wide(n.text) + TXT);
          out.push({ type: 'leader', pts: [s.s.p, s.e], text: n.text, h: TXT, asz: TXT, arrow: 'closed', landingDist: TXT * 0.6, layer: 'DIMS', auto3d: n.key }); continue;
        }
        /* a hollow rounding may also be pointed at from its open side, by a plain leader */
        const r = n.r * f, name = n.text.replace('<>', (n.kind === 'dia' ? 'Ø' : 'R') + size(n.kind === 'dia' ? 2 * n.r : n.r)), s = spot(n.at.map((q) => { const c = pt(q.c), dirs = n.kind === 'dia' ? [1, 2, 0.5, 11, 10, 11.5, 5, 7, 4, 8].map((h) => h * Math.PI / 6) : fan(q.dir, Math.min(q.half * 0.8, 0.8), 7), on = (w) => ({ c, p: P(c.x + Math.cos(w) * r, c.y + Math.sin(w) * r) }); return [...dirs.map((w) => ({ ...on(w), dirs: [w] })), ...(q.hollow ? dirs.map((w) => ({ ...on(w), dirs: [w + Math.PI], open: true })) : [])]; }).flat(), Math.max(wide(name) + (n.exact ? 2 : 0), n.gd ? wideFrame(n.gd) : 0), n.gd ? [GH + 2, TXT * 1.7] : null);
        under(n, s.e.x, s.e.y, s.e.x >= s.s.p.x ? 1 : -1);
        if (s.s.open) out.push({ type: 'leader', pts: [s.s.p, s.e], text: name, h: TXT, asz: TXT, arrow: 'closed', landingDist: TXT * 0.6, layer: 'DIMS', auto3d: n.key }); else dim(n.key, { kind: n.kind, x1: s.s.c.x, y1: s.s.c.y, r, ox: s.e.x, oy: s.e.y, text: n.text, _free: true, ...(n.exact ? { dimstyle: EXACT } : {}) });
      }
      /* frames that point at a surface: at its line, or at a line that prolongs it */
      for (const g of gd.filter((q) => q.kind === 'line')) {
        const starts = []; for (const l of g.lines) {
          const on = (c) => pt(l.h ? [l.at, c] : [c, l.at]), w = Math.atan2(l.h ? 0 : l.out, l.h ? l.out : 0), dirs = [0, 0.35, -0.35, 0.6, -0.6, 0.85, -0.85, 1.1, -1.1].map((q) => w + q);
          for (const q of l.runs) for (const [i, t] of [0.5, 0.3, 0.7, 0.15, 0.85].entries()) if ((q[1] - q[0]) * f > 2) { const p = on(q[0] + (q[1] - q[0]) * t), near = { x1: p.x - 0.4, x2: p.x + 0.4, y1: p.y - 0.4, y2: p.y + 0.4 }; starts.push({ p, dirs, cost: i * 0.1 + (g.bore ? 4 : 0) + (segs.some(([m, n]) => (l.h ? Math.abs(m.x - n.x) : Math.abs(m.y - n.y)) > 0.5 && segCuts(m, n, near)) ? 2 : 0) }); }      // not where a centre line or a dimension ends
          for (const s of [-1, 1]) { const c = s < 0 ? l.runs[0][0] : l.runs[l.runs.length - 1][1]; for (const d of [6, 10, 15, 21]) { const a = on(c + s * 1 / f), p = on(c + s * d / f), e = on(c + s * (d + 2) / f), thin = { x1: Math.min(a.x, e.x) - 0.05, x2: Math.max(a.x, e.x) + 0.05, y1: Math.min(a.y, e.y) - 0.05, y2: Math.max(a.y, e.y) + 0.05 }; const same = ([m, n]) => (l.h ? Math.abs(m.x - a.x) + Math.abs(n.x - a.x) : Math.abs(m.y - a.y) + Math.abs(n.y - a.y)) < 1e-3; if ((g.bore && p.x > b.x1 - 1 && p.x < b.x2 + 1 && p.y > b.y1 - 1 && p.y < b.y2 + 1) || segs.some((q) => segCuts(...q, thin) && !same(q)) || taken.some((t) => meets(t, thin))) continue; const back = dirs.map((q) => q + Math.PI); starts.push({ p, dirs: g.bore ? dirs.concat(back) : dirs, cost: 1 + d * 0.05, ext: [a, e] }); if (!g.bore) starts.push({ p, dirs: back, cost: 7 + d * 0.05, ext: [a, e] }); } }
        }
        if (!starts.length) continue; const w = wideFrame(g), s = spot(starts, w + LAND * GH, [GH / 2 + 0.8 + (g.letter ? GH * 2.15 : 0), GH / 2 + 0.8]), right = s.e.x >= s.s.p.x - 1e-6 * 1, x = right ? s.e.x + LAND * GH : s.e.x - w - LAND * GH; put(g.key, frame(g, x, s.e.y, s.s.p));
        if (s.s.ext) { const [a, e] = s.s.ext; out.push({ type: 'line', x1: a.x, y1: a.y, x2: e.x, y2: e.y, layer: 'DIMS', auto3d: `ext ${g.key}` }); segs.push([a, e]); }
        if (g.letter) put(`${g.key} datum`, { type: 'datum', x: x + (right ? GH : w - GH), y: s.e.y - GH / 2, h: GH, rot: -Math.PI / 2, letter: g.letter, leader: null });
      }
    }
    void o; for (const e of out) if (isDim(e)) e.auto0 = mark(e);
    return out;
  }
  /* a short mark of everything that makes up a dimension: another mark later means that the user has changed it */
  const mark = (e) => { let h = 5381; for (const c of JSON.stringify(Object.entries(e).filter(([k]) => k !== 'id' && k !== 'auto0' && k !== 'auto3d').sort(([a], [b]) => (a < b ? -1 : 1)))) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h; };
  const ANGLE_SIGN = (x, y, first) => { const L = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 }), cone = (a) => [L(a, y - 2, a, y + 2), L(a + 8, y - 4, a + 8, y + 4), L(a, y - 2, a + 8, y - 4), L(a, y + 2, a + 8, y + 4)], rings = (a) => [{ type: 'circle', cx: a, cy: y, r: 2 }, { type: 'circle', cx: a, cy: y, r: 4 }]; return (first ? [...cone(x), ...rings(x + 15)] : [...rings(x + 4), ...cone(x + 11)]).map((e) => ({ ...e, layer: '0', auto3d: 'sign' })); };
  const scaleText = (k) => (k >= 1 ? `${+k.toFixed(4)}:1` : `1:${+(1 / k).toFixed(4)}`), MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

  /* everything for a sheet of these solids; want: { first } and, to renew a sheet, its paper and scale are chosen again */
  function make(api, solids, first, cls = 'none') {
    const doc = W().doc, src = solids.map((e) => e.id), exact = solids.every((e) => Kernel.hasBrep(e)), seen = exact && window.ThreadView ? ThreadView.standIn(solids) : { solids, threads: [], heavy: [] }, info = exact ? recognise(seen.solids.map((e) => Kernel.shapeOf(e)), seen.threads) : boxes(solids), views = viewsOf(solids, info, first), unitK = MM[doc.units] || 1; dec = unitK > 10 || Math.max(...info.box.map(([a, b]) => b - a)) < 10 ? 4 : 2; const plan = measure(info, views); let why = '';
    if (cls !== 'none') { const g = solids.length > 1 ? { items: [], why: 'the sheet shows several solids; tolerances belong to a single part' } : !exact ? { items: [], why: 'a mesh solid has no exact faces' } : AutoGDT.propose(info, views, plan, cls, unitK); plan.gd = g.items; if (!g.items.length) why = g.why || 'nothing on this part asks for them'; }
    const sheet = compose(plan, views, { first, unit: unitK, note: plan.gd.length > 0 });
    const ens = (n, c, lt) => { if (!api.layerExists(n)) api.allLayers().push({ ...W().newLayer(n, c), ...(lt ? { lt } : {}) }); }; ens('HIDDEN', 8, 'HIDDEN'); ens('CENTER', 1, 'CENTER'); ens('DIMS', 3); ens('HATCH', 8);
    if (!doc.dimStyles.SHEET) doc.dimStyles = { ...doc.dimStyles, SHEET: { ...(doc.dimStyles['ISO-25'] || doc.dimStyles.Standard), txt: TXT, asz: TXT, exo: 0.8, exe: 1.25, dec: 2, scale: 1, lfac: 1, zsup: 'trail', anno: false } };
    if (plan.gd.length && !doc.dimStyles[EXACT]) doc.dimStyles = { ...doc.dimStyles, [EXACT]: { ...doc.dimStyles.SHEET, frame: true, gap: TXT * 0.45 } };      // framed: sizes that are exact in theory, the tolerance is in the frame of the hole
    const ents = [], view = (key, v, g, at, k, sec) => { const name = DV().newViewName(api); api.defineBlock(name, { base: P(0, 0), ents: [...DV().viewBlockEnts(g), ...(g.hatch || []).map((h) => ({ ...h, layer: 'HATCH' }))] }); ents.push({ type: 'insert', name, x: at.x, y: at.y, sx: k, sy: k, rot: 0, layer: '0', view: { src, hidden: g.hidden.length > 0, first, d: v.d, x: v.x, ...(sec ? { section: sec } : {}) }, auto3d: `view ${key}` }); };
    for (const v of Object.values(views)) view(v.key, v.v, v.g, sheet.at[v.key], sheet.f, v.section);
    /* the picture of the part, in what room is left */
    const iso = Kernel.VIEWS.iso_se, g = DV().viewGeometry(solids, iso, false), b = DV().bboxOf(g.visible), room = (r) => Math.min((r.x2 - r.x1 - 8) / b.w, (r.y2 - r.y1 - 8) / b.h), r = sheet.free.sort((p, q) => room(q) - room(p))[0], k = Math.min(sheet.f, room(r));
    if (k > 0 && Math.max(b.w, b.h) * k > 12) view('iso', iso, g, P((r.x1 + r.x2) / 2 - b.cx * k, (r.y1 + r.y2) / 2 - b.cy * k), k);
    ents.push(...drawn(plan, views, sheet, { first })); const [PW] = Commands.SHEETS[sheet.paper]; ents.push(...ANGLE_SIGN(PW - 10 - BLOCK[0] - 26, 17, first));
    if (plan.gd.length) [`GEOMETRICAL TOLERANCES: PROPOSAL, VALUES OF ISO 2768-${cls}. CHECK BEFORE USE.`, ...(plan.gd.some((g) => g.kind === 'hole') ? [`POSITION OF HOLES: FROM ISO 2768-${AutoGDT.FINE[cls]}. FRAMED SIZES ARE EXACT.`] : [])].forEach((text, i, l) => ents.push({ type: 'text', x: 23, y: 12.5 + (l.length - 1 - i) * 4, h: 2.2, rot: 0, text, layer: 'DIMS', auto3d: `gd note ${i}` })); for (const e of ents) if (/^gd note/.test(e.auto3d)) e.auto0 = mark(e);
    return { ents, sheet, dims: ents.filter((e) => e.type === 'dim' || (e.type === 'leader')).length, gd: plan.gd.length, why, cls, odd: info.odd, exact, scale: scaleText(sheet.k), src };
  }
  /* solids without exact geometry: only their overall sizes are known */
  function boxes(solids) { const v = solids.map((e) => Solid3D.world(e).v), box = [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (const l of v) for (let i = k; i < l.length; i += 3) { a = Math.min(a, l[i]); z = Math.max(z, l[i]); } return [a, z]; }), tol = Math.hypot(...box.map(([a, z]) => z - a)) * 1e-5; return { box, tol, near: (a, b) => Math.abs(a - b) <= tol, faces: [], rounds: [], cones: [], balls: [], rings: [], flats: [], slants: [], odd: 0, turned: null }; }

  function* MAKE(api) {
    const all = W().doc.entities.filter((e) => Solid3D.isSolid(e) && W().isVisible(e)), sel = new Set(W().selection), chosen = all.filter((e) => sel.has(e.id)), solids = chosen.length ? chosen : all;
    if (!solids.length) { api.log('There are no 3D solids to draw. Model a part first (BOX, EXTRUDE, PRESSPULL…).', 'err'); return; }
    if (!Kernel.ok()) { api.log('Loading the 3D kernel…', 'muted'); yield* DV().waitFor(Kernel.load()); if (!Kernel.ok()) { api.log('3D kernel could not be loaded.', 'err'); return; } }
    const doc = W().doc, first = api.S.projAngle !== 'third', gdt = AutoGDT.norm(api.S.gdtClass), r = make(api, solids, first, gdt), block = `TITLEBLOCK-${r.sheet.paper}`; let n = 1; while (doc.layouts.some((l) => l.name === `Drawing ${n}`)) n++;
    if (!api.blocks()[block]) api.defineBlock(block, Commands.titleBlockDef(r.sheet.paper));
    const title = (W().fileName || 'Part').replace(/\.[^.]+$/, ''), id = (e) => ({ ...e, id: doc.nextId++ });
    doc.layouts.push({ ...W().newLayout(`Drawing ${n}`), paper: Commands.paperName(r.sheet.paper), orient: 'landscape', init: true, auto3d: { src: r.src, all: !chosen.length, first, gdt, made: r.ents.filter(isDim).map((e) => e.auto3d) }, ents: [id({ type: 'insert', name: block, x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0', attribs: { TITLE: title, DWGNO: `DWG-${String(n).padStart(3, '0')}`, SCALE: r.scale, SHEET: `${doc.layouts.length + 1} / ${doc.layouts.length + 1}`, DATE: new Date().toISOString().slice(0, 10) } }), ...r.ents.map(id)] });
    api.markDirty(); tell(api, r, `Drawing ${n}: ${solids.length} solid(s), ${Commands.paperName(r.sheet.paper)}, ${r.scale}, ${r.dims} dimension(s).`); api.showLayout(doc.layouts.length - 1);
  }
  function tell(api, r, text) {
    api.log(text); if (r.gd) api.log(`Datums and ${r.gd} geometrical tolerance(s) are proposals, values of ISO 2768-${r.cls}. Check them. GDTCLASS changes the class or leaves them out.`, 'hint'); else if (r.why) api.log(`No geometrical tolerances: ${r.why}.`, 'hint'); if (!r.exact) api.log('These solids are mesh solids: only the overall sizes could be dimensioned.', 'hint');
    if (r.odd) api.log(`${r.odd} curved or slanting face(s) could not be dimensioned by themselves. Add those dimensions by hand.`, 'hint');
  }
  /* after a change of the model: sheets made here are drawn anew. What the user added stays, a dimension that the user changed (its place, a
   * tolerance, its text) keeps the change as long as it still measures the same, and one that the user erased stays away */
  const GEOM = ['x1', 'y1', 'x2', 'y2', 'vx', 'vy', 'bx', 'by', 'r', 'lfac', 'auto0'], isGd = (e) => e.type === 'gdtol' || e.type === 'datum' || /^gd note/.test(e.auto3d || ''), isDim = (e) => e.type === 'dim' || e.type === 'leader' || isGd(e);
  function carried(old, e) {
    if (isGd(e)) {      // new values stay; so does a new place, which goes along with what the frame points at
      const o = old.auto1, moved = !o || Math.hypot(old.x - o[0], old.y - o[1]) > 1e-6, L = e.leader, q = old.leader; if (!moved) return { ...old, x: e.x, y: e.y, leader: L, ...(e.type === 'datum' ? { rot: e.rot } : {}), auto0: e.auto0, auto1: e.auto1 };
      const d = L && q ? [L.x - q.x, L.y - q.y] : o && e.auto1 ? [e.x - o[0], e.y - o[1]] : [0, 0]; return { ...old, x: old.x + d[0], y: old.y + d[1], leader: q ? L : null, auto0: e.auto0, auto1: e.auto1 };
    }
    if (e.type === 'leader') { const d = [e.pts[0].x - old.pts[0].x, e.pts[0].y - old.pts[0].y]; return { ...old, auto0: e.auto0, pts: old.pts.map((q) => P(q.x + d[0], q.y + d[1])) }; }
    const out = { ...old }, dx = e.x1 - old.x1, dy = e.y1 - old.y1; for (const k of GEOM) if (e[k] !== undefined) out[k] = e[k];
    for (const [k, d] of [['ox', dx], ['oy', dy], ['tpx', dx], ['tpy', dy]]) if (typeof old[k] === 'number') out[k] = old[k] + d; return out;
  }
  /* only, gdt: a single sheet and the class of its tolerances */
  function renew(api, only, gdt) {
    let n = 0; const doc = W().doc;
    for (const L of doc.layouts) {
      if (!L.auto3d || (only && L !== only)) continue; if (gdt) L.auto3d = { ...L.auto3d, gdt }; const A = L.auto3d, all = doc.entities.filter((e) => Solid3D.isSolid(e) && W().isVisible(e)), solids = A.all ? all : all.filter((e) => A.src.includes(e.id)); if (!solids.length) { api.log(`${L.name}: its solids were deleted or replaced. Run 3DTO2D again.`, 'hint'); continue; }
      const r = make(api, solids, L.auto3d.first, L.auto3d.gdt || 'none'), old = L.ents.filter((e) => e.auto3d), byKey = new Map(old.filter(isDim).map((e) => [e.auto3d, e])), changed = (e) => e.auto0 !== mark(e), erased = new Set((A.made || []).filter((k) => !byKey.has(k))), keys = new Set(r.ents.filter(isDim).map((e) => e.auto3d));
      const next = r.ents.filter((e) => (!isDim(e) || !erased.has(e.auto3d)) && !(/^ext gd/.test(e.auto3d) && erased.has(e.auto3d.slice(4)))).map((e) => { const o = isDim(e) && byKey.get(e.auto3d); return o && changed(o) && o.type === e.type ? carried(o, e) : { ...e, id: o ? o.id : doc.nextId++ }; }), lost = [...byKey.values()].filter((e) => changed(e) && !keys.has(e.auto3d)).length;
      const names = new Set(old.filter((e) => e.view).map((e) => e.name)), b = { ...doc.blocks }; for (const k of names) delete b[k]; doc.blocks = b;
      const sheet = `TITLEBLOCK-${r.sheet.paper}`; if (!doc.blocks[sheet]) api.defineBlock(sheet, Commands.titleBlockDef(r.sheet.paper)); L.paper = Commands.paperName(r.sheet.paper); delete L.unit; L.auto3d = { ...L.auto3d, src: r.src, made: [...keys, ...[...erased].filter((k) => !keys.has(k))] };
      L.ents = [...L.ents.filter((e) => !e.auto3d).map((e) => (e.type === 'insert' && /^TITLEBLOCK-/.test(e.name) ? { ...e, name: sheet, attribs: { ...e.attribs, SCALE: r.scale } } : e)), ...next]; n++; tell(api, r, `${L.name} is up to date: ${Commands.paperName(r.sheet.paper)}, ${r.scale}.`); if (lost) api.log(`${lost} dimension(s) that you had changed measure something else now and were made anew.`, 'hint');
    }
    if (n) api.markDirty(); return n;
  }
  /* the class of the proposed tolerances: for sheets to come, and for the sheet that is shown */
  function* GDTCLASS(api) {
    const now = AutoGDT.norm(api.S.gdtClass), at = api.inLayout() && api.currentLayout(), L = at && at.auto3d ? at : null, r = yield { type: 'keyword', prompt: `Class of the proposed geometrical tolerances, ISO 2768 [H (fine)/K (medium)/L (coarse)/None] <${now === 'none' ? 'None' : now}>`, options: ['H', 'K', 'L', 'None'], default: { option: now === 'none' ? 'None' : now } }, o = r && r.option; if (!o) return;
    api.S.gdtClass = AutoGDT.norm(o); W()._int.saveSettings(); api.log(api.S.gdtClass === 'none' ? '3DTO2D makes sheets without geometrical tolerances now.' : `3DTO2D proposes geometrical tolerances of class ${api.S.gdtClass} now.`);
    if (!L) return; if (!Kernel.ok()) { yield* DV().waitFor(Kernel.load()); if (!Kernel.ok()) { api.log('3D kernel could not be loaded.', 'err'); return; } } renew(api, L, api.S.gdtClass);
  }
  window.AutoDraw = { recognise, viewsOf, measure, compose, make, renew };
  Commands.defs['3DTO2D'] = [MAKE, 'Makes a drawing sheet of the 3D solids in one step: front, top and side views, a 3D picture, all dimensions, centre lines and title block'];
  Commands.defs.GDTCLASS = [GDTCLASS, 'Class of the geometrical tolerances that 3DTO2D proposes: H, K, L or none; the sheet that is shown is renewed'];
  Object.assign(Commands.aliases, { MAKEDRAWING: '3DTO2D', AUTODRAW: '3DTO2D' });
})();
