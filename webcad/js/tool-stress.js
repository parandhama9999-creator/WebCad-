// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Stress in the punch and the die that the user has drawn, after the pressing of solid-press.js or tet-press.js.
 * The drawn solid is a carbide insert. It is divided into tetrahedra with ten nodes (quadratic movement), carries the pressure and the rubbing of the metal as the
 * pressing gave them, and stands on its back. A steel ring round it is taken as thick round pipe (Lamé) that holds every place of the round outside like a spring.
 * The places with the highest tension are cut out and calculated again with much smaller pieces, moved at the cut as the whole tool moves there.
 * One way only: the bent tool does not change the flow of the metal. Pure (webcad/tests/tool-stress.test.js). Millimetres, newton, MPa. */
'use strict';

const ToolStress = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Solid = () => load('SolidPress', './solid-press.js'), Fill = () => load('TetFill', './tet-fill.js'), LDL = () => load('SparseLDL', './sparse-ldl.js'), Elastic = () => load('ElasticSolver', './elastic-solver.js'), After = () => load('ForgeAfter', './forge-after.js'), Life = () => load('ToolLife', './tool-life.js'), Tet = () => load('TetPress', './tet-press.js');
  const CARBIDE = { E: 540000, nu: 0.22 }, STEEL = { E: 210000, nu: 0.3 }, MID = [[0, 1], [1, 2], [0, 2], [0, 3], [1, 3], [2, 3]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]);

  /* four points inside a tetrahedron; shape functions of ten nodes and their slopes along the four shares */
  const GA = 0.5854101966249685, GB = 0.1381966011250105, POINTS = [0, 1, 2, 3].map((k) => [0, 1, 2, 3].map((i) => (i === k ? GA : GB)));
  const shape10 = (l) => [...l.map((x) => x * (2 * x - 1)), ...MID.map(([a, b]) => 4 * l[a] * l[b])], slope10 = (l) => [...l.map((x, i) => l.map((_, k) => (k === i ? 4 * x - 1 : 0))), ...MID.map(([a, b]) => l.map((_, k) => (k === a ? 4 * l[b] : k === b ? 4 * l[a] : 0)))], SLOPES = POINTS.map(slope10);
  /* from the four points out to the corners */
  const OUT = [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((g) => (c === g ? (1 - GB) / (GA - GB) : -GB / (GA - GB))));
  /* six points in a triangle (exact to the fourth degree): shares and weight */
  const TRI = [[0.445948490915965, 0.223381589678011], [0.091576213509771, 0.109951743655322]].flatMap(([a, w]) => [[1 - 2 * a, a, a, w], [a, 1 - 2 * a, a, w], [a, a, 1 - 2 * a, w]]);

  /* slopes in space at point g of tetrahedron e; answers volume × weight */
  function space(X, e, S, D) {
    const J = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let a = 0; a < 10; a++) { const o = 3 * e[a], s = S[a]; for (let r = 0; r < 3; r++) { const d = s[r + 1] - s[0]; J[3 * r] += d * X[o]; J[3 * r + 1] += d * X[o + 1]; J[3 * r + 2] += d * X[o + 2]; } }
    const [a, b, c, d, f, g, h, i, j] = J, A = f * j - g * i, B = g * h - d * j, C = d * i - f * h, V = a * A + b * B + c * C; if (!(V > 0)) return 0;
    const I = [A, c * i - b * j, b * g - c * f, B, a * j - c * h, c * d - a * g, C, b * h - a * i, a * f - b * d]; for (let n = 0; n < 10; n++) { const s = S[n], x = s[1] - s[0], y = s[2] - s[0], z = s[3] - s[0]; D[3 * n] = (I[0] * x + I[1] * y + I[2] * z) / V; D[3 * n + 1] = (I[3] * x + I[4] * y + I[5] * z) / V; D[3 * n + 2] = (I[6] * x + I[7] * y + I[8] * z) / V; } return V / 24;
  }

  /* several sizes and places of the lattice are tried until no piece is flat */
  function divide(mesh, size, window) {
    let got = null; for (const [k, move] of [[1, 1.137], [0.96, 1.41], [0.91, 1.27], [1.05, 1.19], [0.86, 1.33], [0.8, 1.08]]) { let r; try { if (window) { const s = (move - 1.137) * size, w = { lo: window.lo.map((x) => x - s), hi: window.hi.map((x) => x + s) }; r = Fill().fill(mesh, size * k, { window: w }); } else r = Fill().fill(mesh, size * k, { move: [move, move + 0.17, move + 0.09] }); } catch (e) { continue; } r.size = size * k; if (!got || r.low > got.low) got = r; if (got.low > 0.08) break; } return got && got.low > 0.004 ? got : null;
  }
  /* ten nodes for every tetrahedron. The middle of an edge on a smooth part of the skin is put onto the drawn face */
  function ten(got, tr) {
    const X = [...got.X], at = new Map(), n4 = got.X.length / 3, key = (a, b) => (a < b ? a * 1e7 + b : b * 1e7 + a), mid = (a, b) => { const k = key(a, b); if (!at.has(k)) { at.set(k, X.length / 3); for (let d = 0; d < 3; d++) X.push((X[3 * a + d] + X[3 * b + d]) / 2); } return at.get(k); };
    const els = got.els.map((e) => [...e, ...MID.map(([a, b]) => mid(e[a], e[b]))]), held = new Set(got.held || []), faces = []; for (const [a, b] of [...at.keys()].map((k) => [Math.floor(k / 1e7), k % 1e7])) if (held.has(a) && held.has(b)) held.add(at.get(key(a, b)));
    const sharp = new Set(got.sharp.map(([a, b]) => key(a, b))), near = new Map(); els.forEach((e, i) => { for (let k = 4; k < 10; k++) { if (!near.has(e[k])) near.set(e[k], []); near.get(e[k]).push(i); } });
    const D = new Float64Array(30), fine = (n) => near.get(n).every((i) => SLOPES.every((s) => space(X, els[i], s, D) > 0)), done = new Set();
    for (const f of got.skin) {
      if (f.every((q) => held.has(q))) continue; const m = [at.get(key(f[0], f[1])), at.get(key(f[1], f[2])), at.get(key(f[2], f[0]))]; faces.push([...f, ...m]);
      f.forEach((a, k) => { const b = f[(k + 1) % 3], n = m[k]; if (done.has(n) || held.has(n) || sharp.has(key(a, b))) return; done.add(n); const p = [X[3 * n], X[3 * n + 1], X[3 * n + 2]], r = Solid().distance(tr, p[0], p[1], p[2]), c = r[5], l = Math.hypot(X[3 * a] - X[3 * b], X[3 * a + 1] - X[3 * b + 1], X[3 * a + 2] - X[3 * b + 2]); if (len(sub(p, c)) > 0.12 * l) return; for (let d = 0; d < 3; d++) X[3 * n + d] = c[d]; if (!fine(n)) for (let d = 0; d < 3; d++) X[3 * n + d] = p[d]; });
    }
    return { X: Float64Array.from(X), els, faces, held, corners: n4, four: got.els };
  }

  /* force per area at six points of every free face, times k; answers the list and its sum */
  function loads({ X, faces }, pull, k = 1) {
    const out = new Float64Array(18 * faces.length), sum = [0, 0, 0]; let o = 0; for (const f of faces) {
      const c = [0, 1, 2].map((i) => [X[3 * f[i]], X[3 * f[i] + 1], X[3 * f[i] + 2]]), g = cross(sub(c[1], c[0]), sub(c[2], c[0])), A = len(g) / 2, n = g.map((x) => x / (2 * A || 1));
      for (const [x, y, z, w] of TRI) { const t = A > 0 ? pull([0, 1, 2].map((d) => x * c[0][d] + y * c[1][d] + z * c[2][d]), n) : null; if (t) for (let d = 0; d < 3; d++) { out[o + d] = k * t[d]; sum[d] += k * t[d] * A * w; } o += 3; }
    } return { at: out, sum };
  }

  /* mat: { E, nu }; body: answer of ten(). cases: [{ pull: answer of loads() or null, moved: (p) → movement of the held nodes }]
   * back(p, n): stands on the back (no movement along the axis). ring: { round(p, n) → outward direction or null, k (MPa per mm), fit (mm) }
   * Answers for every case { u, s: six stresses for every corner node, squeeze: highest pressure on the ring } */
  function solve(body, mat, cases, { back, ring } = {}) {
    const { X, els, faces, held } = body, N = X.length / 3, L = LDL(), P = L.plan(N, els, X, 3), val = P.val, mu = mat.E / (2 * (1 + mat.nu)), la = (mat.E * mat.nu) / ((1 + mat.nu) * (1 - 2 * mat.nu)), D = new Float64Array(30), b = cases.map(() => new Float64Array(3 * N));
    const add = (p, q, i, j, x) => { const k = L.block(P, p, q); if (k >= 0) val[9 * k + 3 * i + j] += x; }, K = new Float64Array(900);
    for (const e of els) {
      K.fill(0); for (const S of SLOPES) { const J = space(X, e, S, D); if (!J) throw new Error('a piece of the tool is turned over'); for (let p = 0; p < 10; p++) for (let q = 0; q < 10; q++) { const o = 3 * p, r = 3 * q, dd = mu * (D[o] * D[r] + D[o + 1] * D[r + 1] + D[o + 2] * D[r + 2]); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) K[90 * p + 30 * i + r + j] += J * (la * D[o + i] * D[r + j] + mu * D[o + j] * D[r + i] + (i === j ? dd : 0)); } }
      for (let p = 0; p < 10; p++) for (let q = 0; q < 10; q++) { const k = L.block(P, e[p], e[q]); if (k >= 0) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) val[9 * k + 3 * i + j] += K[90 * p + 30 * i + 3 * q + j]; }
    }
    const at = (a) => [X[3 * a], X[3 * a + 1], X[3 * a + 2]], stands = new Set(), ringAt = []; let stiff = 0; for (let a = 0; a < N; a++) stiff = Math.max(stiff, val[9 * L.block(P, a, a)]);
    let at6 = 0; for (const f of faces) {
      const c = [0, 1, 2].map((i) => at(f[i])), g = cross(sub(c[1], c[0]), sub(c[2], c[0])), A = len(g) / 2; if (!(A > 0)) { at6 += 6; continue; } const n = g.map((x) => x / (2 * A)); if (back && back(c, n)) f.forEach((a) => stands.add(a)); const R = ring && ring.round(c, n);
      for (const [x, y, z, w] of TRI) {
        const s = [x * (2 * x - 1), y * (2 * y - 1), z * (2 * z - 1), 4 * x * y, 4 * y * z, 4 * z * x], p = [0, 1, 2].map((d) => x * c[0][d] + y * c[1][d] + z * c[2][d]);
        cases.forEach((q, i) => { if (!q.pull) return; const o = 3 * at6, t = q.pull; for (let a = 0; a < 6; a++) for (let d = 0; d < 3; d++) b[i][3 * f[a] + d] += s[a] * t[o + d] * A * w; }); at6++;
        if (R) { const l = Math.hypot(p[0] - ring.cx, p[1] - ring.cy) || 1, r = [(p[0] - ring.cx) / l, (p[1] - ring.cy) / l, 0], k = ring.k * A * w; ringAt.push({ f, s, r }); for (let a = 0; a < 6; a++) { b.forEach((v) => { for (let d = 0; d < 2; d++) v[3 * f[a] + d] -= k * ring.fit * s[a] * r[d]; }); for (let e = 0; e < 6; e++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) add(f[a], f[e], i, j, k * s[a] * s[e] * r[i] * r[j]); } }
      }
    }
    for (const a of stands) { if (held.has(a)) continue; add(a, a, 2, 2, 1e5 * stiff); for (let d = 0; d < 2; d++) add(a, a, d, d, 1e-5 * stiff); }
    for (const a of held) for (let d = 0; d < 3; d++) { add(a, a, d, d, 1e5 * stiff); cases.forEach((q, i) => { if (q.moved) b[i][3 * a + d] += 1e5 * stiff * q.moved(at(a), a)[d]; }); }
    if (!L.factor(P, [1, 1, 1])) throw new Error('the equations of the tool have no solution');
    return b.map((v, i) => { L.solve(P, v); let most = 0; for (const { f, s, r } of ringAt) { let q = 0; for (let a = 0; a < 6; a++) q += s[a] * (v[3 * f[a]] * r[0] + v[3 * f[a] + 1] * r[1]); most = Math.max(most, ring.k * (ring.fit + q)); } return { u: v, s: stress(body, v, mu, la), squeeze: most }; });
  }
  /* stress at the points, taken out to the corners, mean by volume */
  function stress({ X, els, corners }, u, mu, la) {
    const s = new Float64Array(6 * corners), c = new Float64Array(corners), D = new Float64Array(30), q = new Float64Array(24); for (const e of els) {
      let V = 0; SLOPES.forEach((S, g) => { V += space(X, e, S, D); let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0; for (let a = 0; a < 10; a++) { const o = 3 * e[a], x = D[3 * a], y = D[3 * a + 1], z = D[3 * a + 2]; xx += x * u[o]; yy += y * u[o + 1]; zz += z * u[o + 2]; xy += y * u[o] + x * u[o + 1]; yz += z * u[o + 1] + y * u[o + 2]; zx += z * u[o] + x * u[o + 2]; } const t = la * (xx + yy + zz), o = 6 * g; q[o] = t + 2 * mu * xx; q[o + 1] = t + 2 * mu * yy; q[o + 2] = t + 2 * mu * zz; q[o + 3] = mu * xy; q[o + 4] = mu * yz; q[o + 5] = mu * zx; });
      for (let a = 0; a < 4; a++) { c[e[a]] += V; for (let d = 0; d < 6; d++) { let v = 0; for (let g = 0; g < 4; g++) v += OUT[a][g] * q[6 * g + d]; s[6 * e[a] + d] += V * v; } }
    } for (let a = 0; a < corners; a++) for (let d = 0; d < 6; d++) s[6 * a + d] /= c[a] || 1; return s;
  }

  /* ---------------- pressure of the metal on a drawn tool ----------------
   * q: a step of the pressing { X, tri, way, list }, k: 0 punch, 1 die. Everything stands where the tool was drawn. Answers (p, n) → force per area, n: out of the tool */
  function metal(q, k, shift, size) {
    const N = q.X.length / 3, v = Float64Array.from(q.X), lift = (k ? 0 : q.way) - shift[k]; for (let a = 0; a < N; a++) v[3 * a + 2] += lift; const P = (a) => [v[3 * a], v[3 * a + 1], v[3 * a + 2]], sides = new Map(), on = new Map(), marks = [];
    for (let i = 0; i < q.tri.length; i += 3) { const t = [q.tri[i], q.tri[i + 1], q.tri[i + 2]], g = cross(sub(P(t[1]), P(t[0])), sub(P(t[2]), P(t[0]))), l = len(g) || 1; for (const a of t) { if (!sides.has(a)) sides.set(a, []); sides.get(a).push([l / 6, g.map((x) => x / l)]); } }
    const area = (a, n) => { let all = 0, mine = 0; for (const [A, m] of sides.get(a) || []) { all += A; if (dot(m, n) < -0.7) mine += A; } return Math.max(mine, 0.25 * all) || 1; };
    for (const c of q.list) if (c.k === k) c.ids.forEach((a, i) => { const p = c.p * c.w[i]; if (!(p > 0)) return; const A = area(a, c.n), e = { n: c.n, p: p / A, rub: c.rub.map((x) => (x * c.w[i]) / A) }; if (!on.has(a)) on.set(a, []); on.get(a).push(e); marks.push({ at: P(a), work: (p / A) * c.way, A }); });
    const S = Solid(), tr = S.tree({ v, t: q.tri }), far = 0.3 * size, foot = q.list.reduce((s, c) => (c.k === k ? s - c.p * c.n[2] + c.rub[2] : s), 0);
    const pull = (p, n) => { for (let d = 0; d < 3; d++) if (p[d] < tr.lo[d] - far || p[d] > tr.hi[d] + far) return null; const r = S.distance(tr, p[0], p[1], p[2]), t = r[4]; if (Math.abs(r[0]) > far || dot(t.n, n) > -0.5) return null; const w = S.kit.weights(t, r[5]), f = [0, 0, 0]; let press = 0; t.id.forEach((a, i) => { for (const e of on.get(a) || []) if (dot(e.n, n) > 0.7) { press += w[i] * e.p; for (let d = 0; d < 3; d++) f[d] += w[i] * e.rub[d]; } }); if (!(press > 0)) return null; const s = dot(f, n); return n.map((x, d) => -press * x + f[d] - s * x); };
    return { pull, foot, marks };
  }
  /* pressure × sliding way on every place of the tool over all steps; the highest mean of neighbours */
  function slide(steps) {
    let A = 0, n = 0; for (const l of steps) for (const m of l) { A += m.A; n++; } if (!n) return null; const h = 1.3 * Math.sqrt(A / n), cells = new Map();
    for (const l of steps) { const now = new Map(); for (const { at, work } of l) { const c = at.map((x) => Math.round(x / h)), k = c.join(), o = now.get(k) || { s: 0, n: 0, at, c }; o.s += work; o.n++; now.set(k, o); } for (const [k, o] of now) { const t = cells.get(k) || { w: 0, at: o.at, c: o.c }; t.w += o.s / o.n; cells.set(k, t); } }
    let best = null; for (const t of cells.values()) { let s = 0, m = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const q = cells.get([t.c[0] + a, t.c[1] + b, t.c[2] + c].join()); if (q) { s += q.w; m++; } } if (!best || s / m > best.work) best = { work: s / m, at: t.at }; } return best;
  }

  /* shares of a place p in the tetrahedron i when its edges are bent; h: the shares with straight edges. Without this the pieces that are cut out would be moved wrongly beside round walls */
  function within({ X, els }, i, p, h) {
    const e = els[i]; let l = h.slice(); for (let turn = 0; turn < 8; turn++) {
      const s = shape10(l), S = slope10(l), x = [0, 0, 0], J = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let a = 0; a < 10; a++) for (let d = 0; d < 3; d++) { const v = X[3 * e[a] + d]; x[d] += s[a] * v; for (let c = 0; c < 3; c++) J[c][d] += (S[a][c + 1] - S[a][0]) * v; }
      const g = sub(p, x), [a, b, c] = J, V = dot(a, cross(b, c)); if (!(Math.abs(V) > 0)) return h; const k = [dot(g, cross(b, c)) / V, dot(g, cross(c, a)) / V, dot(g, cross(a, b)) / V]; l = [l[0] - k[0] - k[1] - k[2], l[1] + k[0], l[2] + k[1], l[3] + k[2]]; if (Math.max(...k.map(Math.abs)) < 1e-9) break;
    } return Math.min(...l) > -0.25 && l.every(Number.isFinite) ? l : h;
  }

  /* ---------------- one drawn tool ---------------- */
  /* inner edges of the solid that are drawn sharp (turn of more than 35 degrees): in them the stress has no upper limit.
   * small: answers instead the inner edges that belong to a radius below this size */
  function creases(mesh, small) {
    const key = new Map(), P = [], id = (i) => { const p = [mesh.v[3 * i], mesh.v[3 * i + 1], mesh.v[3 * i + 2]], k = p.map((x) => Math.round(x * 1e4)).join(); if (!key.has(k)) { key.set(k, P.length); P.push(p); } return key.get(k); }, E = new Map(), out = []; let vol = 0; for (let i = 0; i < mesh.t.length; i += 3) { const [x, y, z] = [0, 1, 2].map((q) => { const o = 3 * mesh.t[i + q]; return [mesh.v[o], mesh.v[o + 1], mesh.v[o + 2]]; }); vol += dot(x, cross(y, z)); } const way = vol < 0 ? -1 : 1;      // drawn inside out: the normals are turned
    for (let i = 0; i < mesh.t.length; i += 3) { const t = [id(mesh.t[i]), id(mesh.t[i + 1]), id(mesh.t[i + 2])], g = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])), l = len(g); if (!(l > 1e-10)) continue; const n = g.map((x) => (way * x) / l); for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], q = a < b ? `${a},${b}` : `${b},${a}`, w = { n, o: P[t[(k + 2) % 3]], a: P[a], b: P[b], h: l / (len(sub(P[b], P[a])) || 1) }, m = E.get(q); if (!m) E.set(q, w); else if (dot(m.n, sub(w.o, w.a)) > 1e-6) { const turn = Math.acos(Math.max(-1, Math.min(1, dot(m.n, n)))); if (small ? turn > 0.06 && turn <= 0.609 && Math.min(m.h, w.h) / turn < small : turn > 0.609) out.push([w.a, w.b]); } } } return out;
  }
  const toLine = (p, [a, b]) => { const d = sub(b, a), l = dot(d, d), t = l ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l)) : 0; return len([p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1], p[2] - a[2] - t * d[2]]); };
  /* start values of the ring: twice the diameter of the tool, 0.45 % of the diameter too small */
  const RING = { wide: 2, fit: 0.0045 };

  /* k: 0 punch, 1 die. set: { ring: false, or { od, fitDia } in mm, or { wide, fit } as shares of the diameter } */
  function one(mesh, k, run, set = {}, say = () => {}) {
    const S = Solid(), El = Elastic(), t0 = Date.now(), tr = S.tree(mesh), H = tr.hi[2] - tr.lo[2], cx = (tr.lo[0] + tr.hi[0]) / 2, cy = (tr.lo[1] + tr.hi[1]) / 2, a0 = Math.cbrt((12 * tr.volume) / (set.pieces || 4500)); let wide = 0; for (let i = 0; i < mesh.v.length; i += 3) wide = Math.max(wide, Math.hypot(mesh.v[i] - cx, mesh.v[i + 1] - cy));
    const end = k ? tr.lo[2] : tr.hi[2], back = (c, n) => (k ? -n[2] : n[2]) > 0.98 && c.every((p) => Math.abs(p[2] - end) < 1e-3 * H), round = (c, n) => Math.abs(n[2]) < 0.2 && c.every((p) => Math.hypot(p[0] - cx, p[1] - cy) > 0.985 * wide);
    const got = divide(mesh, a0); if (!got) return { why: 'the tool has details that are too fine to divide it' }; const body = ten(got, tr); let stand = 0, belt = 0; for (const f of body.faces) { const c = [0, 1, 2].map((i) => [body.X[3 * f[i]], body.X[3 * f[i] + 1], body.X[3 * f[i] + 2]]), g = cross(sub(c[1], c[0]), sub(c[2], c[0])), A = len(g) / 2, n = g.map((x) => x / (2 * A || 1)); if (back(c, n)) stand += A; if (round(c, n)) belt += A; }
    if (stand < 0.15 * Math.PI * wide * wide) return { why: `it has no flat ${k ? 'lower' : 'upper'} face to stand on` };
    const given = run.given, steps = given ? [0] : run.kept.filter((q) => q.list.some((c) => c.k === k)); if (!steps.length) return { why: 'the metal did not touch it' }; const hard = given ? { kN: given[0].foot / 1000 } : steps.reduce((m, q) => (q.kN > m.kN ? q : m)), way = given ? 0 : run.kept.at(-1).way, soon = given ? { kN: given[1].foot / 1000 } : steps.filter((q) => q.way <= 0.955 * way).reduce((m, q) => (!m || q.kN > m.kN ? q : m), null) || hard;
    const M = given || [hard, soon].map((q) => metal(q, k, run.shift, run.size)), raw = M.map((m) => loads(body, m.pull)), scale = raw.map((r, i) => M[i].foot / r.sum[2]); if (scale.some((x) => !(x > 0.6 && x < 1.7))) return { why: 'the pressure on the tool and the load do not agree', share: scale };
    /* a ring helps a tool with a cavity or a bore; a plain punch has none */
    const eye = S.hits(tr, [cx + 1e-3 * wide, cy + 7e-4 * wide, k ? tr.hi[2] + 1 : tr.lo[2] - 1], [0, 0, k ? -1 : 1]), hollow = !eye.length || Math.min(...eye) > 1 + 0.02 * H, wants = set.ring !== false, R = { ...RING, ...(set.ring && set.ring.od > 0 ? { wide: set.ring.od / (2 * wide) } : {}), ...(set.ring && set.ring.fitDia >= 0 ? { fit: set.ring.fitDia / (2 * wide) } : {}), ...(set.ring && set.ring.wide ? { wide: set.ring.wide } : {}), ...(set.ring && set.ring.fit ? { fit: set.ring.fit } : {}) }, ringed = wants && hollow && belt > 0.5 * 2 * Math.PI * wide * H && R.wide > 1.02, c = R.wide * wide, form = (c * c + wide * wide) / (c * c - wide * wide), ring = ringed ? { cx, cy, k: STEEL.E / (wide * (form + STEEL.nu)), fit: R.fit * wide, round } : null;
    const lines = creases(mesh), off = (p) => lines.reduce((m, l) => Math.min(m, toLine(p, l)), Infinity), cases = (b) => [null, ...M.map((m, i) => loads(b, m.pull, scale[i]).at)], G = solve(body, CARBIDE, cases(body).map((pull) => ({ pull })), { back, ring });
    /* highest tension at the free places of a body; keep: which places count */
    const top = (b, r, keep) => { let best = null; const skin = new Set(b.faces.flatMap((f) => f.slice(0, 3))); for (const a of skin) { if (b.held.has(a)) continue; const p = [b.X[3 * a], b.X[3 * a + 1], b.X[3 * a + 2]]; if (!keep(p)) continue; const v = El.main(r.s, 6 * a).top; if (!best || v > best.v) best = { v, a, at: p }; } return best; };
    const find = Tet().finder(body.X.slice(0, 3 * body.corners), body.four, got.size), carry = (r, f, b) => (p) => { const [i, h0] = f(p), s = shape10(within(b, i, p, h0)), e = b.els[i], u = [0, 0, 0]; for (let a = 0; a < 10; a++) for (let d = 0; d < 3; d++) u[d] += s[a] * r.u[3 * e[a] + d]; return u; };
    /* a piece round p: half width w, pieces of the size s; R0, f0, b0: answers, finder and body of the larger model */
    const cut = (p, w, s, R0, f0, b0) => { const g = divide(mesh, s, { lo: p.map((x) => x - w), hi: p.map((x) => x + w) }); if (!g || !g.held.size) return null; const b = ten(g, tr), pulls = cases(b); try { return { b, g, w, p, r: solve(b, CARBIDE, R0.map((q, i) => ({ pull: pulls[i], moved: carry(q, f0, b0) })), { back, ring }) }; } catch (e) { return null; } };
    const fine = got.size / 3.3, inner = (z) => (p) => p.every((x, d) => Math.abs(x - z.p[d]) < z.w - (z.rim || 1.2) * z.g.size), clear = (p) => off(p) > fine, places = [], sharpAt = lines.length ? top(body, G[1], (p) => !(off(p) > 0.6 * got.size)) : null;
    for (let i = 0; i < 2; i++) { const b = top(body, G[1], (p) => clear(p) && places.every((q) => len(sub(p, q.at)) > 2.2 * got.size)); if (b && (!i || b.v > 0.6 * places[0].v)) places.push(b); }
    /* the pieces of the whole tool are larger than the small radii in it and do not show their stress: every such radius is looked at with small pieces, the ones in the most loaded parts first */
    { const l = [], room = 0.7 * got.size; for (const [p, q] of creases(mesh, 0.75 * got.size)) { const n = Math.max(1, Math.ceil(len(sub(q, p)) / (0.5 * room))); for (let i = 0; i < n; i++) { const x = p.map((v, d) => v + ((i + 0.5) / n) * (q[d] - v)); if (!clear(x)) continue; const [e, h] = find(x); let v = 0; for (let a = 0; a < 4; a++) v += Math.max(0, Math.min(1, h[a])) * El.main(G[1].s, 6 * body.els[e][a]).mises; l.push({ v, at: x }); } }
      l.sort((x, y) => y.v - x.v); let n = 0; for (const q of l) { if (n === (set.places || 10)) break; if (places.some((o) => o.at.every((x, d) => Math.abs(x - q.at[d]) < room))) continue; places.push(q); n++; } }
    let best = null, wider = null; for (const q of places) { say(); const z = cut(q.at, 1.1 * got.size, fine, G, find, body); if (!z) continue; const b = top(z.b, z.r[1], (p) => clear(p) && inner(z)(p)); if (b && (!best || b.v > best.v)) { best = b; wider = z; } } if (!best) best = places[0] && places[0].a != null ? { ...places[0], z: null } : null; if (!best) return { why: 'no place to look at' };
    let z = wider, change = null; if (wider) { say(); const f1 = Tet().finder(wider.b.X.slice(0, 3 * wider.b.corners), wider.b.four, wider.g.size), y = cut(best.at, 1.9 * fine, fine / 3, wider.r, f1, wider.b); if (y) { y.rim = 2.5; const b = top(y.b, y.r[1], (p) => clear(p) && inner(y)(p)); if (b) { change = b.v / best.v; best = b; z = y; } } }
    let sharp = null; if (sharpAt) { say(); const s = cut(sharpAt.at, 1.1 * got.size, fine, G, find, body), b = s && top(s.b, s.r[1], (p) => !clear(p) && inner(s)(p)); sharp = b || sharpAt; sharp = { tension: sharp.v, at: sharp.at }; }
    /* the cycle at the places near the highest tension: rest (ring only) and full load */
    const L = Life(), src = z ? z.b : body, res = z ? z.r : G; let cycle = null; for (const a of new Set(src.faces.flatMap((f) => f.slice(0, 3)))) { if (src.held.has(a)) continue; const p = [src.X[3 * a], src.X[3 * a + 1], src.X[3 * a + 2]], v = El.main(res[1].s, 6 * a).top; if (!(v > 0.7 * best.v) || !clear(p) || (z && !inner(z)(p))) continue; const n = After().direction(res[1].s, 6 * a, v), q = res[0].s, o = 6 * a, low = n[0] * n[0] * q[o] + n[1] * n[1] * q[o + 1] + n[2] * n[2] * q[o + 2] + 2 * (n[0] * n[1] * q[o + 3] + n[1] * n[2] * q[o + 4] + n[2] * n[0] * q[o + 5]), eq = L.equal(v, low); if (!cycle || eq > cycle.eq) cycle = { top: v, low, eq, at: p }; }
    const nearly = Math.max(0, (top(src, res[2], (p) => clear(p) && (!z || inner(z)(p))) || { v: 0 }).v), bulk = (q) => q * Math.sqrt(form * form + form + 1), about = (p) => ({ wide: 2 * Math.hypot(p[0] - cx, p[1] - cy), deep: k ? tr.hi[2] - p[2] : p[2] - tr.lo[2] }), worn = given ? null : slide(run.kept.map((q) => metal(q, k, run.shift, run.size).marks)), view = Float64Array.from({ length: body.corners }, (_, a) => Math.max(0, El.main(G[1].s, 6 * a).top));
    return { kind: k ? 'die' : 'punch', name: k ? 'Die' : 'Punch', kN: hard.kN, way: hard.way, kNearly: soon.kN, tension: best.v, place: about(best.at), at: best.at, soon: nearly, change, sharp: sharp && { ...sharp, place: about(sharp.at) }, cycle, slide: worn && { ...worn, place: about(worn.at) }, ring: ringed ? { mises: bulk(G[1].squeeze), rest: bulk(G[0].squeeze), od: 2 * c, fitDia: 2 * ring.fit } : null, noRing: wants && !ringed ? (!hollow ? 'it has no cavity' : R.wide > 1.02 ? 'its outside is not round' : 'the ring is not larger than the tool') : '', od: 2 * wide, share: scale, pieces: body.els.length, seconds: (Date.now() - t0) / 1000, view: { X: body.X.slice(0, 3 * body.corners), skin: got.skin, tension: view } };
  }
  /* spec: as in tet-press.js, spec.tools: { ring }. run: { kept: steps, shift, size: of the pieces of the metal }; or run: { given: two answers { pull, foot } } for a known pressure */
  function all(spec, run, say = () => {}) {
    return [spec.punch, spec.die].map((m, k) => { if (!m) return null; let n = 0; const tell = () => say(`Stress in the ${k ? 'die' : 'punch'}, part ${++n}`), head = { kind: k ? 'die' : 'punch', name: k ? 'Die' : 'Punch' }; tell(); try { return { ...head, ...one(m, k, run, spec.tools === true ? {} : spec.tools, tell) }; } catch (e) { return { ...head, why: String((e && e.message) || e) }; } }).filter(Boolean);
  }

  /* ---------------- sentences for the card: [status, text] ---------------- */
  const LIMIT = { tension: 1000, ring: 1200 }, tens = (v) => (Math.round(v / 10) * 10).toFixed(0), where = (p) => `Ø${p.wide.toFixed(1)}, ${Math.max(0, p.deep).toFixed(1)} deep`;
  const open = (t) => Boolean(t.sharp && t.sharp.tension > 300);
  const state = (t) => (t.why ? 'OPEN' : t.tension > LIMIT.tension || (t.ring && t.ring.mises > LIMIT.ring) ? 'RISK' : open(t) || t.tension > 300 || (t.ring && t.ring.mises > LIMIT.ring / 1.1) ? 'WARN' : 'PASS');
  function told(t, own = Life() ? Life().mine() : null) {
    if (t.why) return [['OPEN', `${t.name}: stress not worked out (${t.why}).`]]; const out = [], r = t.ring;
    out.push([state(t), `${t.name}, carbide ${r ? `in a steel ring Ø${r.od.toFixed(1)} that is ${r.fitDia.toFixed(3)} mm too small` : `without a ring${t.noRing ? ` (${t.noRing})` : ''}`}: at ${t.kN.toFixed(0)} kN the highest tension is ${tens(Math.max(0, t.tension))} MPa of ${LIMIT.tension} taken as the limit, at ${where(t.place)}${t.kNearly < 0.97 * t.kN ? `; ${tens(t.soon)} MPa at ${t.kNearly.toFixed(0)} kN, before the last 5 %` : ''}.${r ? ` Ring ${tens(r.mises)} of ${LIMIT.ring} MPa.` : ''}${t.tension > LIMIT.tension ? ' It is likely to crack early: less load, a larger radius there or a split insert helps.' : ''}${t.change && Math.abs(t.change - 1) > 0.25 ? ` Rough: with smaller pieces this figure still moved by ${Math.round(100 * Math.abs(t.change - 1))} %.` : ''}`]);
    if (open(t)) out.push(['WARN', `${t.name}: an inner corner is drawn sharp at ${where(t.sharp.place)}. Under load the tension in a sharp corner has no upper limit, so no life is given for it. Draw a radius there with FILLETEDGE and press again.`]);
    if (Life()) out.push(...Life().told({ name: t.name, kind: t.kind, cycle: open(t) && t.sharp.tension > 0.5 * t.tension ? null : t.cycle, slide: t.slide && { work: t.slide.work, at: [t.slide.place.wide / 2, t.slide.place.deep] } }, own)); return out;
  }

  return { within, all, one, told, state, LIMIT, creases, metal, slide, loads, RING, divide, solve, ten, CARBIDE, STEEL, space, shape10, MID, sub, dot, cross, len };
})();

if (typeof module !== 'undefined') module.exports = ToolStress;
if (typeof window !== 'undefined') window.ToolStress = ToolStress;
if (typeof self !== 'undefined') self.ToolStress = ToolStress;
