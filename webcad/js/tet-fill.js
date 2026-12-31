// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Any closed triangle solid filled with tetrahedra: a regular lattice of tetrahedra is cut at the skin (after the method "isosurface stuffing" of Labelle and
 * Shewchuk, 2007), then nodes are brought onto the sharp edges and corners of the solid and the shapes are improved by moving nodes.
 * Holes, undercuts and steps are allowed. Pure (webcad/tests/tet-press.test.js). Millimetres. */
'use strict';

const TetFill = (() => {
  const Solid = () => (typeof window !== 'undefined' && window.SolidPress ? window.SolidPress : require('./solid-press.js'));
  const SHARP = Math.cos((40 * Math.PI) / 180);
  function vol6(X, a, b, c, d) { const o = 3 * a, p = 3 * b, q = 3 * c, r = 3 * d, x0 = X[o], y0 = X[o + 1], z0 = X[o + 2], ax = X[p] - x0, ay = X[p + 1] - y0, az = X[p + 2] - z0, bx = X[q] - x0, by = X[q + 1] - y0, bz = X[q + 2] - z0, cx = X[r] - x0, cy = X[r + 1] - y0, cz = X[r + 2] - z0; return ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx); }
  /* 1 for an even tetrahedron, 0 for a flat one, less than 0 when it is turned over */
  function shape(X, t) { let s = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const a = 3 * t[i], b = 3 * t[j]; s += (X[a] - X[b]) ** 2 + (X[a + 1] - X[b + 1]) ** 2 + (X[a + 2] - X[b + 2]) ** 2; } return (vol6(X, t[0], t[1], t[2], t[3]) * Math.SQRT2) / Math.pow(s / 6, 1.5); }
  const FACES = [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]];      // seen from outside
  function skinOf(els) { const m = new Map(); for (const e of els) for (const f of FACES) { const c = [e[f[0]], e[f[1]], e[f[2]]], k = c.slice().sort((a, b) => a - b).join(); m.set(k, m.has(k) ? null : c); } return [...m.values()].filter(Boolean); }

  /* smooth patches, sharp edges and corners of the triangle solid */
  /* keep: sharp edges the body had before (its own point numbers): they stay sharp down to 25 degrees, a new one needs 55; otherwise the limit is 40 */
  function features(mesh, keep) {
    const COS = keep ? 0.574 : SHARP, bent = keep ? 0.64 : 0.77, old = new Set();
    const key = new Map(), P = [], id = Int32Array.from({ length: mesh.v.length / 3 }, (_, i) => { const p = [0, 1, 2].map((d) => mesh.v[3 * i + d]), k = p.map((x) => Math.round(x * 1e4)).join(); if (!key.has(k)) { key.set(k, P.length); P.push(p); } return key.get(k); });
    if (keep) for (const [a, b] of keep) old.add(id[a] < id[b] ? `${id[a]},${id[b]}` : `${id[b]},${id[a]}`);
    const T = [], N = []; let cut = 0; for (let i = 0; i < mesh.t.length; i += 3) { const t = [id[mesh.t[i]], id[mesh.t[i + 1]], id[mesh.t[i + 2]]], [a, b, c] = t.map((q) => P[q]), u = b.map((x, d) => x - a[d]), w = c.map((x, d) => x - a[d]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); T.push(t); N.push(l > 1e-10 ? n.map((x) => x / l) : null); if (!(l > 1e-10)) cut++; }
    const E = new Map(); T.forEach((t, i) => { for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; if (a === b) continue; const q = a < b ? `${a},${b}` : `${b},${a}`; if (!E.has(q)) E.set(q, []); E.get(q).push(i); } });
    const patch = new Int32Array(T.length).fill(-1), flat = (i, j, k) => !N[i] || !N[j] || N[i][0] * N[j][0] + N[i][1] * N[j][1] + N[i][2] * N[j][2] > (old.has(k) ? 0.906 : COS), next = T.map(() => []), sharp = []; for (const [k, l] of E) { if (l.length === 2 && flat(l[0], l[1], k)) { next[l[0]].push(l[1]); next[l[1]].push(l[0]); } else if (l.length === 2) sharp.push([...k.split(',').map(Number), l]); }
    let n = 0; for (let i = 0; i < T.length; i++) if (patch[i] < 0) { const s = [i]; patch[i] = n; while (s.length) for (const q of next[s.pop()]) if (patch[q] < 0) { patch[q] = n; s.push(q); } n++; }
    const at = new Map(); for (const [a, b] of sharp) for (const [p, q] of [[a, b], [b, a]]) { if (!at.has(p)) at.set(p, []); at.get(p).push(q); }
    const corners = []; for (const [a, l] of at) { if (l.length === 2) { const [p, q] = l.map((b) => { const d = P[b].map((x, k) => x - P[a][k]), s = Math.hypot(...d); return d.map((x) => x / s); }); if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < -bent) continue; } corners.push(P[a]); }
    /* direction of a sharp line at its point a (mean of the two pieces that meet there almost straight), else that of the piece itself */
    const along = (a, b) => { const l = at.get(a), f = (p, q) => { const d = P[q].map((x, k) => x - P[p][k]), s = Math.hypot(...d) || 1; return d.map((x) => x / s); }, u = f(a, b); if (l.length !== 2) return u; const w = f(l[0] === b ? l[1] : l[0], a), c = u[0] * w[0] + u[1] * w[1] + u[2] * w[2]; if (c < bent) return u; const m = u.map((x, k) => x + w[k]), s = Math.hypot(...m); return m.map((x) => x / s); };
    return { patch, corners, edges: sharp.map(([a, b, l]) => ({ a: P[a], b: P[b], ta: along(a, b), tb: along(b, a), of: [patch[l[0]], patch[l[1]]] })), patches: n };
  }
  const onEdge = (e, p) => { const d = e.b.map((x, k) => x - e.a[k]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = l ? Math.max(0, Math.min(1, ((p[0] - e.a[0]) * d[0] + (p[1] - e.a[1]) * d[1] + (p[2] - e.a[2]) * d[2]) / l)) : 0; return e.a.map((x, k) => x + t * d[k]); };
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  /* a body that was calculated already has flat pieces only because its skin is made of triangles: the curved face through their corners (half way to the
     * planes that touch at the corners: right for a circle) */
  function bulge(t, c) {
    const w = Solid().kit.weights(t, c), o = [c[0], c[1], c[2]]; [t.a, t.b, t.c].forEach((v, k) => { const n = t.m[k], h = (v[0] - c[0]) * n[0] + (v[1] - c[1]) * n[1] + (v[2] - c[2]) * n[2]; for (let d = 0; d < 3; d++) o[d] += 0.5 * w[k] * h * n[d]; }); return o;
  }
  function bend(e, c) { const l = gap(e.a, e.b) || 1, t = gap(e.a, c) / l, off = (v, g, d) => { const q = c.map((y, k) => y - v[k]), s = q[0] * g[0] + q[1] * g[1] + q[2] * g[2]; return s * g[d] - q[d]; }; return c.map((x, d) => x + 0.5 * ((1 - t) * off(e.a, e.ta, d) + t * off(e.b, e.tb, d))); }

  /* mesh: closed triangles { v, t }; a: size of the lattice (mm). Answers { X, els, skin, low }
   * opt.window { lo, hi }: only the piece of the solid in this box; the nodes where it was cut out of the rest are in the answer as held */
  function fill(mesh, a, opt = {}) {
    const S = Solid(), tr = S.tree(mesh), F = features(mesh, opt.keep), pts = [], sg = [], nodes = new Map(), far = 0.866 * a, win = opt.window, lo = win ? win.lo.slice() : tr.lo.map((x, d) => (x + tr.hi[d]) / 2 - a * (Math.ceil((tr.hi[d] - x) / (2 * a)) + (opt.move ? opt.move[d] : 1.137))), n = lo.map((x, d) => (win ? Math.max(1, Math.round((win.hi[d] - x) / a)) : Math.ceil((tr.hi[d] - x) / a) + 1));
    if (n[0] * n[1] * n[2] > 4e5) throw new Error('the workpiece needs too many tetrahedra'); const dist = (p) => S.distance(tr, p[0], p[1], p[2]);
    const node = (i, j, k) => { const key = (i * 4096 + j) * 4096 + k; let q = nodes.get(key); if (q === undefined) { q = pts.length; nodes.set(key, q); const p = [lo[0] + (i * a) / 2, lo[1] + (j * a) / 2, lo[2] + (k * a) / 2]; pts.push(p); const d = p.some((x, c) => x < tr.lo[c] - far || x > tr.hi[c] + far) ? 1 : dist(p)[0]; sg.push(Math.abs(d) < 1e-6 * a ? 0 : d); } return q; };
    /* tetrahedra of the lattice: two middles of neighbouring boxes and one edge of the wall between them */
    const raw = [], AX = [[0, 1, 2], [1, 2, 0], [2, 0, 1]]; for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) for (const [x, y, z] of AX) {
      const c = [2 * i + 1, 2 * j + 1, 2 * k + 1], e = c.slice(); e[x] += 2; if (e[x] > 2 * n[x]) continue; const m = node(...c), o = node(...e), r = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => { const w = c.slice(); w[x] += 1; w[y] += p; w[z] += q; return node(...w); }); for (let q = 0; q < 4; q++) raw.push([m, o, r[q], r[(q + 1) % 4]]);
    }
    const rim = new Set(); if (win) { const m = new Map(); for (const t of raw) for (const f of FACES) { const c = f.map((q) => t[q]), k = c.slice().sort((x, y) => x - y).join(); m.set(k, m.has(k) ? null : c); } for (const c of m.values()) if (c) c.forEach((q) => rim.add(q)); }
    const mine = raw.filter((t) => t.some((q) => sg[q] < 0)), nb = new Map(), link = (p, q) => { if (!nb.has(p)) nb.set(p, new Set()); nb.get(p).add(q); }; for (const t of mine) for (const p of t) for (const q of t) if (p !== q) link(p, q);
    const between = (p, q) => { let s = 0, e = 1, f = sg[p], h = sg[q]; let t = f / (f - h); for (let i = 0; i < 5; i++) { const x = pts[p].map((v, d) => v + t * (pts[q][d] - v)), g = dist(x)[0]; if (Math.abs(g) < 1e-4 * a) break; if (g < 0 === f < 0) { s = t; f = g; } else { e = t; h = g; } t = i % 2 ? (s + e) / 2 : s + ((e - s) * f) / (f - h); } return t; };
    /* nodes near the skin are moved onto it */
    for (const [p, l] of nb) { if (!sg[p]) continue; let best = null, near = Infinity; for (const q of l) { if (!(sg[p] * sg[q] < 0)) continue; const t = between(p, q), len = gap(pts[p], pts[q]); if (t < (len > 0.95 * a ? 0.25 : 0.41) && t * len < near) { near = t * len; best = pts[p].map((v, d) => v + t * (pts[q][d] - v)); } } if (best) { pts[p] = best; sg[p] = 0; } }
    const cuts = new Map(), cut = (p, q) => { const k = p < q ? `${p},${q}` : `${q},${p}`; if (!cuts.has(k)) { const t = between(p, q); if (rim.has(p) && rim.has(q)) rim.add(pts.length); cuts.set(k, pts.length); pts.push(pts[p].map((v, d) => v + t * (pts[q][d] - v))); sg.push(0); } return cuts.get(k); };
    let els = []; const quad = (q) => { const i = q.indexOf(Math.min(...q)); return i % 2 ? [[q[1], q[2], q[3]], [q[1], q[3], q[0]]] : [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]; };
    /* wedge a0 a1 a2 | b0 b1 b2: every side is halved from its lowest number, so that neighbours fit */
    const wedge = (w) => { const m = w.indexOf(Math.min(...w)), up = m > 2, A = up ? w.slice(3) : w.slice(0, 3), B = up ? w.slice(0, 3) : w.slice(3), k = m % 3, [a0, a1, a2] = [A[k], A[(k + 1) % 3], A[(k + 2) % 3]], [b0, b1, b2] = [B[k], B[(k + 1) % 3], B[(k + 2) % 3]]; els.push([a0, b0, b1, b2]); for (const t of quad([a1, a2, b2, b1])) els.push([a0, ...t]); };
    for (const t of mine) {
      const I = t.filter((q) => sg[q] < 0), Z = t.filter((q) => sg[q] === 0), O = t.filter((q) => sg[q] > 0); if (!I.length) continue; if (!O.length) { els.push(t.slice()); continue; }
      if (I.length === 1) els.push([I[0], ...Z, ...O.map((o) => cut(I[0], o))]); else if (I.length === 2 && O.length === 2) wedge([I[0], cut(I[0], O[0]), cut(I[0], O[1]), I[1], cut(I[1], O[0]), cut(I[1], O[1])]); else if (I.length === 2) { const q = [I[0], I[1], cut(I[1], O[0]), cut(I[0], O[0])]; for (const f of quad(q)) els.push([Z[0], ...f]); } else wedge([...I, ...I.map((q) => cut(q, O[0]))]);
    }
    /* own numbers, all turned the same way */
    const no = new Map(), P = []; els = els.map((t) => t.map((q) => { if (!no.has(q)) { no.set(q, P.length / 3); P.push(...pts[q]); } return no.get(q); })); const fixed = new Set([...rim].filter((q) => no.has(q)).map((q) => no.get(q))); let X = Float64Array.from(P); const right = (t) => { if (vol6(X, ...t) < 0) { const q = t[0]; t[0] = t[1]; t[1] = q; } return t; }; els.forEach(right); els = els.filter((t) => shape(X, t) > 1e-6);
    const done = improve({ X, els, tr, F, S, a, curved: opt.curved, fixed }); X = done.X; els = done.els; if (!els.length) throw new Error('the workpiece is thinner than the tetrahedra');
    const used = new Map(), Y = []; els = els.map((t) => t.map((q) => { if (!used.has(q)) { used.set(q, Y.length / 3); Y.push(X[3 * q], X[3 * q + 1], X[3 * q + 2]); } return used.get(q); })); X = Float64Array.from(Y); let V = 0, low = 1; for (const t of els) { V += vol6(X, ...t) / 6; low = Math.min(low, shape(X, t)); }
    const skin = skinOf(els), number = new Map([...used].map(([q, i]) => [i, q])), sharp = [], seen = new Set(); for (const f of skin) for (let k = 0; k < 3; k++) { const p = f[k], q = f[(k + 1) % 3]; if (p > q || seen.has(p * 1e6 + q)) continue; seen.add(p * 1e6 + q); if (done.sharp(number.get(p), number.get(q))) sharp.push([p, q]); }
    return { X, els, skin, sharp, low, V, volume: tr.volume, ...(win ? { held: new Set([...fixed].filter((q) => used.has(q)).map((q) => used.get(q))) } : {}) };
  }

  /* nodes onto sharp edges and corners, then better shapes; the skin stays on the solid */
  function improve({ X, els, tr, F, S, a, curved, fixed }) {
    const N = X.length / 3, around = () => { const l = Array.from({ length: N }, () => []); els.forEach((t) => t.forEach((q) => l[q].push(t))); return l; }; let near = around(); const kind = new Int8Array(N), home = new Int32Array(N).fill(-1), P = (q) => [X[3 * q], X[3 * q + 1], X[3 * q + 2]], put = (q, p) => { X[3 * q] = p[0]; X[3 * q + 1] = p[1]; X[3 * q + 2] = p[2]; }, worst = (q) => { let m = 1; for (const t of near[q]) m = Math.min(m, shape(X, t)); return m; };
    const skin = skinOf(els), rim = new Set(skin.flat()), place = (p) => { const r = S.distance(tr, p[0], p[1], p[2]); return { at: r[5].slice(0, 3), patch: F.patch[r[4].i], d: r[0] }; }; for (const q of rim) { if (fixed.has(q)) { kind[q] = 3; continue; } const r = place(P(q)); kind[q] = 1; home[q] = r.patch; }
    for (const c of F.corners) { let b = -1, d = 0.75 * a; for (const q of rim) { if (kind[q] === 3) continue; const g = gap(P(q), c); if (g < d) { d = g; b = q; } } if (b >= 0) { put(b, c); kind[b] = 3; } }
    /* an edge of the skin that runs over a sharp edge of the solid: its nearer end goes onto the sharp edge */
    const pairs = new Set(); for (const f of skin) for (let k = 0; k < 3; k++) { const p = f[k], q = f[(k + 1) % 3]; pairs.add(p < q ? p * N + q : q * N + p); }
    const nearest = (p, one, two) => { let b = null, d = Infinity; for (const e of F.edges) { if (two >= 0 && !((e.of[0] === one && e.of[1] === two) || (e.of[0] === two && e.of[1] === one))) continue; const c = onEdge(e, p), g = gap(c, p); if (g < d) { d = g; b = { c, e }; } } return b && { ...b, d }; }, line = new Array(N).fill(null);
    if (F.edges.length) for (let turn = 0; turn < 8; turn++) { const todo = []; for (const k of pairs) { const p = Math.floor(k / N), q = k % N; if (kind[p] !== 1 || kind[q] !== 1 || home[p] === home[q]) continue; const A = nearest(P(p), home[p], home[q]), B = nearest(P(q), home[p], home[q]); if (!A || !B) continue; const tight = (c, o) => { for (const t of near[o]) for (const n of t) if (n !== o && kind[n] > 1 && gap(P(n), c) < 0.25 * a) return 2 * a; return 0; }, da = A.d + tight(A.c, p), db = B.d + tight(B.c, q); todo.push(da < db ? [da, p, q, A] : [db, q, p, B]); } if (!todo.length) break; todo.sort((x, y) => x[0] - y[0]); for (const [d, p, q, r] of todo) { if (kind[p] !== 1 || kind[q] !== 1 || d > (turn < 5 ? a : 3 * a)) continue; put(p, r.c); kind[p] = 2; line[p] = r.e.of.slice().sort((x, y) => x - y); } }
    /* a move counts only when the worst tetrahedron round the node becomes better */
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
    const held = (q, p) => { if (!kind[q]) return p; if (kind[q] === 3) return null; if (kind[q] === 2) { const r = nearest(p, line[q][0], line[q][1]); return r && r.c; } const r = place(p); return r.patch === home[q] && r.d < 0.5 * a ? r.at : null; };
    const better = (limit, turns) => { let bad = 0; for (let turn = 0; turn < turns; turn++) { bad = 0; for (let q = 0; q < N; q++) { if (!near[q].length || kind[q] === 3) continue; let w = worst(q); if (w > limit) continue; bad++; const p = P(q), m = [0, 0, 0], l = new Set(near[q].flat()); l.delete(q); for (const o of l) for (let d = 0; d < 3; d++) m[d] += X[3 * o + d] / l.size; let best = p; for (let i = 0; i < 9; i++) { const s = i < 3 ? [1, 0.5, 0.2][i] : 0, r = 0.35 * a * Math.pow(0.6, turn % 5), c = held(q, i < 3 ? p.map((x, d) => x + s * (m[d] - x)) : best.map((x) => x + r * rnd())); if (!c) continue; put(q, c); const v = worst(q); if (v > w + 1e-6) { w = v; best = c; } } put(q, best); } if (!bad) break; } };
    better(0.35, 14);
    /* flat ones on the skin are taken off, the skin then runs along their other side */
    for (let turn = 0; turn < 4; turn++) { const m = new Map(); for (const t of els) for (const f of FACES) { const k = [t[f[0]], t[f[1]], t[f[2]]].sort((x, y) => x - y).join(); m.set(k, (m.get(k) || 0) + 1); } const was = els.length; els = els.filter((t) => { const q = shape(X, t); if (q > 0.08 || t.some((o) => fixed.has(o))) return true; const free = FACES.filter((f) => m.get([t[f[0]], t[f[1]], t[f[2]]].sort((x, y) => x - y).join()) === 1).length; if (free < 2) return true; for (const f of FACES) { const k = [t[f[0]], t[f[1]], t[f[2]]].sort((x, y) => x - y).join(); m.set(k, m.get(k) - 1); } return false; }); if (els.length === was) break; near = around(); better(0.3, 6); }
    /* what is still bad has a node too many: it is drawn into a neighbour on the same face or edge, where the others allow it */
    for (let turn = 0; turn < 6; turn++) {
      const gone = new Set(), bad = els.filter((t) => shape(X, t) < 0.12).sort((p, q) => shape(X, p) - shape(X, q)); let n = 0; if (!bad.length) break;
      const may = (p, q) => { if (kind[p] > kind[q] || kind[p] === 3 || (kind[p] && fixed.has(q))) return false; if (kind[p] === 2) return kind[q] === 3 ? F.edges.some((e) => e.of.every((o) => line[p].includes(o)) && (gap(e.a, P(q)) < 1e-6 || gap(e.b, P(q)) < 1e-6)) : line[p][0] === line[q][0] && line[p][1] === line[q][1]; if (kind[p] === 1) return kind[q] === 1 ? home[p] === home[q] : kind[q] === 2 ? line[q].includes(home[p]) : near[q].some((t) => t.some((o) => kind[o] === 1 && home[o] === home[p])); return true; };
      const draw = (p, q) => { const at = near[p].filter((t) => !gone.has(t)), both = at.filter((t) => t.includes(q)), rest = at.filter((t) => !t.includes(q)); if (!both.length) return false; const A = new Set(at.flat()), B = new Set(near[q].filter((t) => !gone.has(t)).flat()), C = new Set(both.flat()); for (const o of A) if (B.has(o) && !C.has(o)) return false; if (kind[p] === 0 && kind[q] && rest.some((t) => t.filter((o) => kind[o]).length === 3)) return false; const was = Math.min(...at.map((t) => shape(X, t))), old = P(p); put(p, P(q)); const w = Math.min(...rest.map((t) => shape(X, t))); put(p, old); if (!(w > Math.max(0.03, was + 0.02))) return false; for (const t of both) gone.add(t); for (const t of rest) { t[t.indexOf(p)] = q; near[q].push(t); } near[p] = []; n++; return true; };
      for (const t of bad) { if (gone.has(t)) continue; const l = []; for (const p of t) for (const q of t) if (p !== q && may(p, q)) l.push([gap(P(p), P(q)), p, q]); l.sort((x, y) => x[0] - y[0]); for (const [, p, q] of l) if (draw(p, q)) break; }
      els = els.filter((t) => !gone.has(t)); near = around(); better(0.3, 5); if (!n) break;
    }
    if (curved) for (let q = 0; q < N; q++) { if (!near[q].length || (kind[q] !== 1 && kind[q] !== 2)) continue; const p = P(q), w = worst(q); let c = p; if (kind[q] === 1) { const g = S.distance(tr, p[0], p[1], p[2]); if (F.patch[g[4].i] === home[q]) c = bulge(g[4], g[5]); } else { const g = nearest(p, line[q][0], line[q][1]); if (g) c = bend(g.e, g.c); } if (gap(c, p) > 0.3 * a) continue; put(q, c); if (worst(q) < Math.min(0.12, 0.6 * w)) put(q, p); }
    /* every triangle of the new skin belongs to a face of the solid; where two faces meet the edge is sharp */
    const face = (f) => { for (const q of f) if (kind[q] === 1) return home[q]; const c = [0, 1, 2].map((d) => (X[3 * f[0] + d] + X[3 * f[1] + d] + X[3 * f[2] + d]) / 3); return place(c).patch; }, sides = new Map(); for (const f of skinOf(els)) { const h = face(f); for (let k = 0; k < 3; k++) { const p = f[k], q = f[(k + 1) % 3], n = p < q ? p * N + q : q * N + p; if (!sides.has(n)) sides.set(n, []); sides.get(n).push(h); } } const on = (p, q) => { const l = sides.get(p < q ? p * N + q : q * N + p) || []; return l.length === 2 && l[0] !== l[1]; };
    return { X, els, sharp: on };
  }
  return { fill, shape, vol6, skinOf, features, FACES };
})();

if (typeof module !== 'undefined') module.exports = TetFill;
if (typeof window !== 'undefined') window.TetFill = TetFill;
if (typeof self !== 'undefined') self.TetFill = TetFill;
