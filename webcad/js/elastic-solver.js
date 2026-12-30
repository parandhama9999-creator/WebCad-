// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora's own solver for small elastic movements: stress in the tools of a blow, and the spring back of the pressed part.
 * Bricks with eight nodes in planes through the axis, as in flow-solver.js; both outer planes are planes of symmetry. A round body needs only one thin slice.
 * Linear: one stiffness, any number of loads. Shrink fit: the ring is a little too small in the plane of the circle (no slip in the joint).
 * Pure (webcad/tests/elastic-solver.test.js). Sizes in millimetres, forces in newton, stress in MPa. */
'use strict';

const ElasticSolver = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; if (typeof self !== 'undefined' && self[g]) return self[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Flow = () => load('FlowSolver', './flow-solver.js');
  const G = 1 / Math.sqrt(3), CORNER = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  const slopes = (g) => CORNER.map((c) => { const [x, y, z] = g; return [(c[0] * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[1] * (1 + c[0] * x) * (1 + c[2] * z)) / 8, (c[2] * (1 + c[0] * x) * (1 + c[1] * y)) / 8]; });
  const POINTS = CORNER.map((c) => slopes(c.map((q) => q * G)));
  /* from the eight points out to the eight corners */
  const OUT = CORNER.map((n) => CORNER.map((c) => { const s = Math.sqrt(3); return ((1 + c[0] * n[0] * s) * (1 + c[1] * n[1] * s) * (1 + c[2] * n[2] * s)) / 8; }));

  /* slopes of the shape functions in space at one point: [dx, dy, dz] per corner, and the volume factor */
  function space(S, P, D) {
    let a = 0, b = 0, c = 0, d = 0, f = 0, h = 0, p = 0, q = 0, r = 0; for (let k = 0; k < 8; k++) { const s = S[k], x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2]; a += s[0] * x; b += s[0] * y; c += s[0] * z; d += s[1] * x; f += s[1] * y; h += s[1] * z; p += s[2] * x; q += s[2] * y; r += s[2] * z; }
    const A = f * r - h * q, B = h * p - d * r, C = d * q - f * p, J = a * A + b * B + c * C;
    for (let k = 0; k < 8; k++) { const s = S[k]; D[3 * k] = (s[0] * A + s[1] * (c * q - b * r) + s[2] * (b * h - c * f)) / J; D[3 * k + 1] = (s[0] * B + s[1] * (a * r - c * p) + s[2] * (c * d - a * h)) / J; D[3 * k + 2] = (s[0] * C + s[1] * (b * p - a * q) + s[2] * (a * f - b * d)) / J; }
    return J;
  }

  /* model: { nr, nz, th: [angles], planes: [[[r, z]...] per angle], part: (i, k) => number of the material, mats: [{ E, nu, small }], hold: (i, k) => true where it cannot move up or down }
   *   small: how much too small the piece is made (interference / radius of the joint)
   * loads: [Map or array: node → [fx, fy, fz]]. Node (j, i, k) = j * S + i + k * N. The interference acts in every answer unless plain is set.
   * Answers [{ u: per node [x, y, z], s: per material and node [xx, yy, zz, xy, yz, zx] }] */
  function solve(model, loads, plain) {
    const { nr, nz, th, planes } = model, N = nr + 1, M = nz + 1, S = N * M, P = th.length, L = P - 1, cs = th.map(Math.cos), sn = th.map(Math.sin), axis = (q) => planes[0][q][0] < 1e-9;
    const eq = new Int32Array(P * S * 3).fill(-1), order = []; if (N <= M) for (let k = 0; k < M; k++) for (let i = 0; i < N; i++) order.push(i + k * N); else for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) order.push(i + k * N);
    let n = 0; for (const q of order) { const up = !model.hold(q % N, Math.floor(q / N)); if (axis(q)) { if (up) { n++; for (let j = 0; j < P; j++) eq[(j * S + q) * 3 + 2] = n - 1; } continue; } for (let j = 0; j < P; j++) { const a = (j * S + q) * 3; eq[a] = n++; if (j && j < L) eq[a + 1] = n++; if (up) eq[a + 2] = n++; } }
    const X = new Float64Array(P * S * 3); planes.forEach((pl, j) => pl.forEach(([r, z], q) => { const a = 3 * (j * S + q); X[a] = r * cs[j]; X[a + 1] = r * sn[j]; X[a + 2] = z; }));
    const els = []; for (let j = 0; j < L; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nr; i++) els.push({ m: model.part(i, k), n: [[j, i, k], [j, i + 1, k], [j + 1, i + 1, k], [j + 1, i, k], [j, i, k + 1], [j, i + 1, k + 1], [j + 1, i + 1, k + 1], [j + 1, i, k + 1]].map(([a, b, c]) => a * S + b + c * N) });
    const first = new Int32Array(n); for (let i = 0; i < n; i++) first[i] = i; for (const e of els) { let lo = n; for (const a of e.n) for (let d = 0; d < 3; d++) if (eq[3 * a + d] >= 0) lo = Math.min(lo, eq[3 * a + d]); for (const a of e.n) for (let d = 0; d < 3; d++) { const q = eq[3 * a + d]; if (q >= 0) first[q] = Math.min(first[q], lo); } }
    let w = 0; for (let i = 0; i < n; i++) w = Math.max(w, i - first[i]); const A = new Float64Array(n * (w + 1)), R = loads.map(() => new Float64Array(n)), pre = new Float64Array(n);
    const Pe = new Float64Array(24), D = new Float64Array(24), K = new Float64Array(576), re = new Float64Array(24);
    /* too small in the plane of the circle: the same in x and y, nothing along the axis */
    const law = (m) => { const mu = m.E / (2 * (1 + m.nu)), la = (m.E * m.nu) / ((1 + m.nu) * (1 - 2 * m.nu)), s = plain ? 0 : -(m.small || 0); return { mu, la, s, side: 2 * (la + mu) * s, up: 2 * la * s }; }, laws = model.mats.map(law);
    /* a vector at a node turned into its plane */
    const turn = (v, o, j, F) => { const x = v[o], y = v[o + 1]; F[0] = cs[j] * x + sn[j] * y; F[1] = -sn[j] * x + cs[j] * y; F[2] = v[o + 2]; }, F3 = [0, 0, 0];
    for (const e of els) {
      e.n.forEach((a, k) => { for (let d = 0; d < 3; d++) Pe[3 * k + d] = X[3 * a + d]; }); K.fill(0); re.fill(0); const { mu, la, side, up } = laws[e.m];
      for (const pt of POINTS) {
        const J = space(pt, Pe, D); if (!(J > 0)) throw new Error('an element of the tool is turned over');
        for (let a = 0; a < 8; a++) { const x = D[3 * a], y = D[3 * a + 1], z = D[3 * a + 2]; re[3 * a] += side * x * J; re[3 * a + 1] += side * y * J; re[3 * a + 2] += up * z * J; for (let b = 0; b < 8; b++) { const g = [D[3 * b], D[3 * b + 1], D[3 * b + 2]], dot = mu * (x * g[0] + y * g[1] + z * g[2]), v = [x, y, z]; for (let i = 0; i < 3; i++) for (let c = 0; c < 3; c++) K[24 * (3 * a + i) + 3 * b + c] += (la * v[i] * g[c] + mu * v[c] * g[i] + (i === c ? dot : 0)) * J; } }
      }
      for (let k = 0; k < 8; k++) { const j = Math.floor(e.n[k] / S), c = cs[j], s = sn[j], o = 3 * k; for (let b = 0; b < 24; b++) { const x = K[24 * o + b], y = K[24 * (o + 1) + b]; K[24 * o + b] = c * x + s * y; K[24 * (o + 1) + b] = -s * x + c * y; } for (let a = 0; a < 24; a++) { const x = K[24 * a + o], y = K[24 * a + o + 1]; K[24 * a + o] = c * x + s * y; K[24 * a + o + 1] = -s * x + c * y; } turn(re, o, j, F3); for (let d = 0; d < 3; d++) re[o + d] = F3[d]; }
      for (let a = 0; a < 24; a++) { const I = eq[3 * e.n[(a / 3) | 0] + (a % 3)]; if (I < 0) continue; pre[I] += re[a]; const row = I * (w + 1) + w - I; for (let b = 0; b < 24; b++) { const H = eq[3 * e.n[(b / 3) | 0] + (b % 3)]; if (H >= 0 && H <= I) A[row + H] += K[24 * a + b]; } }
    }
    loads.forEach((l, q) => { for (const [a, f] of l) { turn(f, 0, Math.floor(a / S), F3); for (let d = 0; d < 3; d++) { const I = eq[3 * a + d]; if (I >= 0) R[q][I] += F3[d]; } } for (let i = 0; i < n; i++) R[q][i] += pre[i]; });
    const F = Flow(); if (!F.cholesky(A, n, w, first)) throw new Error('the equations of the tool have no solution');
    return R.map((b) => {
      F.solveBand(A, n, w, first, b); const at = (a, d) => (eq[3 * a + d] < 0 ? 0 : b[eq[3 * a + d]]), u = new Float64Array(P * S * 3); for (let a = 0; a < P * S; a++) { const j = Math.floor(a / S), x = at(a, 0), y = at(a, 1); u[3 * a] = cs[j] * x - sn[j] * y; u[3 * a + 1] = sn[j] * x + cs[j] * y; u[3 * a + 2] = at(a, 2); }
      /* stress at the points, taken out to the corners, mean of the elements of the same material */
      const s = model.mats.map(() => new Float64Array(P * S * 6)), c = model.mats.map(() => new Float64Array(P * S)), sp = new Float64Array(48);
      for (const e of els) {
        e.n.forEach((a, k) => { for (let d = 0; d < 3; d++) Pe[3 * k + d] = X[3 * a + d]; }); const { mu, la, s: t0 } = laws[e.m];
        POINTS.forEach((pt, g) => { space(pt, Pe, D); let xx = -t0, yy = -t0, zz = 0, xy = 0, yz = 0, zx = 0; for (let k = 0; k < 8; k++) { const o = 3 * e.n[k], x = D[3 * k], y = D[3 * k + 1], z = D[3 * k + 2]; xx += x * u[o]; yy += y * u[o + 1]; zz += z * u[o + 2]; xy += y * u[o] + x * u[o + 1]; yz += z * u[o + 1] + y * u[o + 2]; zx += x * u[o + 2] + z * u[o]; } const tr = la * (xx + yy + zz); sp.set([tr + 2 * mu * xx, tr + 2 * mu * yy, tr + 2 * mu * zz, mu * xy, mu * yz, mu * zx], 6 * g); });
        e.n.forEach((a, k) => { c[e.m][a]++; for (let d = 0; d < 6; d++) { let v = 0; for (let g = 0; g < 8; g++) v += OUT[k][g] * sp[6 * g + d]; s[e.m][6 * a + d] += v; } });
      }
      s.forEach((v, m) => { for (let q = 0; q < S; q++) if (axis(q)) { let k = 0; const t = [0, 0, 0, 0, 0, 0]; for (let j = 0; j < P; j++) { k += c[m][j * S + q]; for (let d = 0; d < 6; d++) t[d] += v[6 * (j * S + q) + d]; } for (let j = 0; j < P; j++) { c[m][j * S + q] = k; for (let d = 0; d < 6; d++) v[6 * (j * S + q) + d] = t[d]; } } for (let a = 0; a < P * S; a++) if (c[m][a]) for (let d = 0; d < 6; d++) v[6 * a + d] /= c[m][a]; });
      return { u, s, used: c };
    });
  }
  /* von Mises, highest tension and highest pressure of six stresses */
  function main(v, o = 0) {
    const [a, b, c, d, e, f] = [v[o], v[o + 1], v[o + 2], v[o + 3], v[o + 4], v[o + 5]], m = (a + b + c) / 3, x = a - m, y = b - m, z = c - m, J2 = (x * x + y * y + z * z) / 2 + d * d + e * e + f * f, mises = Math.sqrt(3 * J2); if (J2 < 1e-18) return { mises: 0, top: m, low: m };
    const J3 = x * (y * z - e * e) - d * (d * z - e * f) + f * (d * e - y * f), t = Math.acos(Math.max(-1, Math.min(1, (1.5 * Math.sqrt(3) * J3) / Math.pow(J2, 1.5)))) / 3, r = 2 * Math.sqrt(J2 / 3); return { mises, top: m + r * Math.cos(t), low: m + r * Math.cos(t + (2 * Math.PI) / 3) };
  }

  return { solve, main };
})();

if (typeof module !== 'undefined') module.exports = ElasticSolver;
if (typeof window !== 'undefined') window.ElasticSolver = ElasticSolver;
