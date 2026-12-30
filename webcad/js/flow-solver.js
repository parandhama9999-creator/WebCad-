// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora's own solver for one step of a pressed head (fea-head.js): no other program is needed.
 * Rigid-plastic flow: the displacements of the step make the plastic work, the volume penalty, the contact penalty and the friction together
 * smallest. Bricks with eight nodes, one mean volume change per brick, geometry taken in the middle of the step, Newton steps with a line
 * search, banded Cholesky for the equations. Not in it: elasticity (spring back follows afterwards, forge-after.js), heat, speed. Stiff tools. Pure (webcad/tests/flow-solver.test.js). */
'use strict';

const FlowSolver = (() => {
  const SECTOR = Math.PI / 6, G = 1 / Math.sqrt(3), CORNER = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  /* shape functions and slopes at the eight points */
  const SHAPE = CORNER.map((g) => CORNER.map((c) => { const [x, y, z] = g.map((q) => q * G); return [((1 + c[0] * x) * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[0] * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[1] * (1 + c[0] * x) * (1 + c[2] * z)) / 8, (c[2] * (1 + c[0] * x) * (1 + c[1] * y)) / 8]; }));

  /* banded matrix: row i holds columns i-w … i at A[i * (w + 1) …]; solved in place, false when it is not positive */
  function cholesky(A, n, w, first) {
    const W = w + 1;
    for (let i = 0; i < n; i++) {
      const fi = first[i], ri = i * W + w - i;      // A[ri + j] is element (i, j)
      for (let j = fi; j < i; j++) {
        const rj = j * W + w - j; let k = Math.max(fi, first[j]), s0 = 0, s1 = 0, s2 = 0, s3 = 0; const e = j - 3;
        for (; k < e; k += 4) { s0 += A[ri + k] * A[rj + k]; s1 += A[ri + k + 1] * A[rj + k + 1]; s2 += A[ri + k + 2] * A[rj + k + 2]; s3 += A[ri + k + 3] * A[rj + k + 3]; }
        for (; k < j; k++) s0 += A[ri + k] * A[rj + k]; A[ri + j] = (A[ri + j] - (s0 + s1 + s2 + s3)) * A[rj + j];
      }
      let d = A[ri + i]; for (let k = fi; k < i; k++) d -= A[ri + k] * A[ri + k]; if (!(d > 0)) return false; A[ri + i] = 1 / Math.sqrt(d);      // the diagonal is kept as its reciprocal
    }
    return true;
  }
  function solveBand(A, n, w, first, b) {
    const W = w + 1; for (let i = 0; i < n; i++) { const r = i * W + w - i; let s = b[i]; for (let k = first[i]; k < i; k++) s -= A[r + k] * b[k]; b[i] = s * A[r + i]; }
    for (let i = n - 1; i >= 0; i--) { const r = i * W + w - i, x = (b[i] *= A[r + i]); for (let k = first[i]; k < i; k++) b[k] -= A[r + k] * x; }
  }

  /* distance of a point from a tool, less than nothing inside it, and the direction out of the tool (radial, round the axis, up) */
  function near(o, r, z, up) {
    let best = Infinity, nr = 0, nz = 0, cross = 0;
    for (let i = 1; i < o.length; i++) {
      const a = o[i - 1], b = o[i], dr = b[0] - a[0], dz = b[1] - a[1], l2 = dr * dr + dz * dz; if (l2 < 1e-14) continue;
      const t = Math.max(0, Math.min(1, ((r - a[0]) * dr + (z - a[1]) * dz) / l2)), x = r - a[0] - t * dr, y = z - a[1] - t * dz, d = x * x + y * y; if (d < best) { best = d; nr = x; nz = y; }
      if ((a[0] > r) !== (b[0] > r)) { const h = a[1] + ((r - a[0]) / dr) * dz; if (up ? h < z : h > z) cross++; }      // edges between the point and the free side of the tool
    }
    best = Math.sqrt(best); return [cross % 2 ? -best : best, nr, nz];
  }
  function gap(line, r, t, z, up) {
    const h = 1e-4, d = near(line(t), r, z, up)[0], a = (near(line(t), r + h, z, up)[0] - near(line(t), Math.max(0, r - h), z, up)[0]) / (r > h ? 2 * h : r + h), c = (near(line(t), r, z + h, up)[0] - near(line(t), r, z - h, up)[0]) / (2 * h), k = r > 1e-3 ? (near(line(t + h), r, z, up)[0] - near(line(t - h), r, z, up)[0]) / (2 * h * r) : 0, l = Math.hypot(a, c, k) || 1;
    return [d / l, a / l, k / l, c / l];
  }

  /* body and punch as in fea-head.js; the punch stands z0 high and goes down by dz. Answers what the text for CalculiX would have given */
  function step(body, punch, z0, dz, job, opt = {}) {
    const L = body.planes.length - 1, N = body.nr + 1, M = body.nz + 1, S = N * M, P = L + 1, th = Array.from({ length: P }, (_, j) => (SECTOR * j) / L), cs = th.map(Math.cos), sn = th.map(Math.sin);
    /* unknowns: per node radial, round, up, in its own plane; the shorter side of the mesh counts first */
    const eq = new Int32Array(P * S * 3).fill(-1), byRow = N <= M, order = []; if (byRow) for (let k = 0; k < M; k++) for (let i = 0; i < N; i++) order.push(i + k * N); else for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) order.push(i + k * N);
    let n = 0; for (const q of order) { if (q % N === 0) { n++; for (let j = 0; j < P; j++) eq[(j * S + q) * 3 + 2] = n - 1; continue; } for (let j = 0; j < P; j++) { const a = (j * S + q) * 3; eq[a] = n++; if (j && j < L) eq[a + 1] = n++; eq[a + 2] = n++; } }
    const X = new Float64Array(P * S * 3), E0 = new Float64Array(P * S), u = new Float64Array(n), high = Math.max(...body.planes.flatMap((pl) => pl.p.map((p) => p[1]))); body.planes.forEach((pl, j) => pl.p.forEach(([r, z], q) => { const a = j * S + q; X[3 * a] = r * cs[j]; X[3 * a + 1] = r * sn[j]; X[3 * a + 2] = z; E0[a] = pl.e[q]; if (eq[3 * a] >= 0) u[eq[3 * a]] = (0.5 * r * dz) / high; if (eq[3 * a + 2] >= 0) u[eq[3 * a + 2]] = (-z * dz) / high; }));
    const els = []; for (let j = 0; j < L; j++) for (let k = 0; k < body.nz; k++) for (let i = 0; i < body.nr; i++) els.push([[j, i, k], [j, i + 1, k], [j + 1, i + 1, k], [j + 1, i, k], [j, i, k + 1], [j, i + 1, k + 1], [j + 1, i + 1, k + 1], [j + 1, i, k + 1]].map(([a, b, c]) => a * S + b + c * N));
    const first = new Int32Array(n); for (let i = 0; i < n; i++) first[i] = i; for (const e of els) { let lo = n; for (const a of e) for (let d = 0; d < 3; d++) if (eq[3 * a + d] >= 0) lo = Math.min(lo, eq[3 * a + d]); for (const a of e) for (let d = 0; d < 3; d++) { const q = eq[3 * a + d]; if (q >= 0) first[q] = Math.min(first[q], lo); } }
    let w = 0; for (let i = 0; i < n; i++) w = Math.max(w, i - first[i]); const A = new Float64Array(n * (w + 1)), R = new Float64Array(n);
    /* skin of the metal with its area per node */
    const skin = new Map(), quad = (c) => { const p = c.map((a) => [X[3 * a], X[3 * a + 1], X[3 * a + 2]]), v = (a, b) => p[b].map((x, m) => x - p[a][m]), x = v(0, 2), y = v(1, 3), ar = Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) / 8; for (const a of c) skin.set(a, (skin.get(a) || 0) + ar); };
    for (let j = 0; j < L; j++) { for (let i = 0; i < body.nr; i++) for (const k of [0, body.nz]) quad([j * S + i + k * N, j * S + i + 1 + k * N, (j + 1) * S + i + 1 + k * N, (j + 1) * S + i + k * N]); for (let k = 0; k < body.nz; k++) quad([j * S + body.nr + k * N, j * S + body.nr + (k + 1) * N, (j + 1) * S + body.nr + (k + 1) * N, (j + 1) * S + body.nr + k * N]); }
    const m = job.mat, sig = (x) => m.K * Math.pow(Math.max(x, 0.004), m.n), slope = (x) => (x > 0.004 ? m.K * m.n * Math.pow(x, m.n - 1) : 0), work = (a, b) => { const F = (x) => (x > 0.004 ? (m.K * Math.pow(x, m.n + 1)) / (m.n + 1) - (m.K * Math.pow(0.004, m.n + 1)) / (m.n + 1) + 0.004 * sig(0) : x * sig(0)); return F(b) - F(a); };
    const bulk = opt.bulk || 1e6, hard = job.stiff || 2e5, eps = 4e-4, zEnd = z0 - dz, wide = (l) => { const o = l.slice(), end = o[0][0] > o[o.length - 1][0] ? 0 : o.length - 1, q = [o[end][0] + 100, o[end][1]]; if (end) o.push(q); else o.unshift(q); return o; },      // the tool goes on outwards, so metal behind the wall of a pocket is inside the tool
      pLine = (t) => wide(punch(t).map(([r, z]) => [r, z + zEnd])), flat = wide(job.die || [[0, 0], [job.outer, 0]]), dLine = () => flat, touch = [...skin].map(([a, ar]) => ({ a, ar, j: Math.floor(a / S), p: [0, 0], f: [null, null] }));
    const at = (v, a, d) => { const j = Math.floor(a / S), r = eq[3 * a] < 0 ? 0 : v[eq[3 * a]], t = eq[3 * a + 1] < 0 ? 0 : v[eq[3 * a + 1]]; return d === 2 ? v[eq[3 * a + 2]] : d === 0 ? r * cs[j] - t * sn[j] : r * sn[j] + t * cs[j]; };
    const Ug = new Float64Array(P * S * 3), Un = new Float64Array(P * S * 3), ke = new Float64Array(576), re = new Float64Array(24), dN = new Float64Array(24), all = new Float64Array(192), wt = new Float64Array(8), mean = new Float64Array(24), hv = new Float64Array(24); let force = [0, 0], freeze = false, keep = false, exact = 0;      // exact 0: stiffness of the chord, every step goes down; 1: true tangent, fast near the end
    /* v: displacements; build: also the equations. Answers the sum that is to become smallest, or Infinity for a turned over brick */
    function sum(v, build) {
      let W = 0; for (let a = 0; a < P * S; a++) { Un[3 * a] = at(v, a, 0); Un[3 * a + 1] = at(v, a, 1); Un[3 * a + 2] = at(v, a, 2); } if (build) { A.fill(0); R.fill(0); }
      for (const e of els) {
        let vol = 0; mean.fill(0);
        for (let g = 0; g < 8; g++) {
          let a = 0, b = 0, c = 0, d = 0, f = 0, h = 0, p = 0, q = 0, r = 0; for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], o = 3 * e[k], x = X[o] + Ug[o], y = X[o + 1] + Ug[o + 1], z = X[o + 2] + Ug[o + 2]; a += s[1] * x; b += s[1] * y; c += s[1] * z; d += s[2] * x; f += s[2] * y; h += s[2] * z; p += s[3] * x; q += s[3] * y; r += s[3] * z; }
          const A1 = f * r - h * q, B1 = h * p - d * r, C1 = d * q - f * p, J = a * A1 + b * B1 + c * C1; if (!(J > 0)) return Infinity; wt[g] = J; vol += J;
          for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], o = 24 * g + 3 * k, x = (s[1] * A1 + s[2] * (c * q - b * r) + s[3] * (b * h - c * f)) / J, y = (s[1] * B1 + s[2] * (a * r - c * p) + s[3] * (c * d - a * h)) / J, z = (s[1] * C1 + s[2] * (b * p - a * q) + s[3] * (a * f - b * d)) / J; all[o] = x; all[o + 1] = y; all[o + 2] = z; mean[3 * k] += x * J; mean[3 * k + 1] += y * J; mean[3 * k + 2] += z * J; }
        }
        let div = 0; for (let k = 0; k < 8; k++) for (let d = 0; d < 3; d++) { mean[3 * k + d] /= vol; div += mean[3 * k + d] * Un[3 * e[k] + d]; } W += 0.5 * bulk * div * div * vol;
        if (build) { ke.fill(0); for (let a = 0; a < 24; a++) { re[a] = bulk * div * vol * mean[a]; const x = bulk * vol * mean[a]; for (let b = 0; b <= a; b++) ke[24 * a + b] = x * mean[b]; } }
        for (let g = 0; g < 8; g++) {
          let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0, e0 = 0; for (let k = 0; k < 8; k++) { const o = 24 * g + 3 * k, U = 3 * e[k], x = all[o], y = all[o + 1], z = all[o + 2], a = Un[U], b = Un[U + 1], c = Un[U + 2]; xx += x * a; yy += y * b; zz += z * c; xy += (y * a + x * b) / 2; yz += (z * b + y * c) / 2; zx += (z * a + x * c) / 2; e0 += SHAPE[g][k][0] * E0[e[k]]; }
          const tr = (xx + yy + zz) / 3; xx -= tr; yy -= tr; zz -= tr; const d = Math.sqrt((2 / 3) * (xx * xx + yy * yy + zz * zz + 2 * (xy * xy + yz * yz + zx * zx)) + eps * eps); W += work(e0, e0 + d) * wt[g]; if (!build) continue;
          const s = sig(e0 + d), a = ((2 / 3) * s * wt[g]) / d, b = ((4 / 9) * (slope(e0 + d) - (exact * s) / d) * wt[g]) / (d * d); for (let k = 0; k < 24; k++) dN[k] = all[24 * g + k];
          for (let k = 0; k < 8; k++) { const o = 3 * k, x = dN[o], y = dN[o + 1], z = dN[o + 2]; hv[o] = xx * x + xy * y + zx * z; hv[o + 1] = xy * x + yy * y + yz * z; hv[o + 2] = zx * x + yz * y + zz * z; re[o] += a * hv[o]; re[o + 1] += a * hv[o + 1]; re[o + 2] += a * hv[o + 2]; }
          for (let k = 0; k < 8; k++) for (let l = 0; l <= k; l++) { const o = 3 * k, q = 3 * l, half = 0.5 * a * (dN[o] * dN[q] + dN[o + 1] * dN[q + 1] + dN[o + 2] * dN[q + 2]); for (let i = 0; i < 3; i++) { const hi = b * hv[o + i], ni = (a / 3) * dN[o + i], row = 24 * (o + i); for (let c = 0; c < 3; c++) ke[row + q + c] += (i === c ? half : 0) + 0.5 * a * dN[o + c] * dN[q + i] - ni * dN[q + c] + hi * hv[q + c]; } }
        }
        if (build) put(e);
      }
      force = [0, 0];
      for (const c of touch) {
        const o = 3 * c.a, x = X[o] + Un[o], y = X[o + 1] + Un[o + 1], z = X[o + 2] + Un[o + 2], r = Math.hypot(x, y), t = r > 1e-9 ? Math.atan2(y, x) : 0, ca = Math.cos(t), sa = Math.sin(t);
        for (const k of [0, 1]) {
          const [g, a, b, d] = gap(k ? dLine : pLine, r, t, z, !k), pen = Math.max(0, -g), P0 = freeze ? c.p[k] : (c.p[k] = kn * pen * c.ar); W += 0.5 * kn * pen * pen * c.ar;
          const nx = a * ca - b * sa, ny = a * sa + b * ca, vz = Un[o + 2] + (k ? 0 : dz), dot = nx * Un[o] + ny * Un[o + 1] + d * vz, sx = Un[o] - dot * nx, sy = Un[o + 1] - dot * ny, sz = vz - dot * d, F = job.friction * P0, slip = Math.max(1e-5, F / ((job.stick || 6000) * c.ar)), l = Math.sqrt(sx * sx + sy * sy + sz * sz + slip * slip); W += F * l;
          force[k] += kn * pen * c.ar * d + (F * -sz) / l; if (keep) c.f[k] = [kn * pen * c.ar * nx - (F * sx) / l, kn * pen * c.ar * ny - (F * sy) / l, kn * pen * c.ar * d - (F * sz) / l]; if (!build || (!pen && !F)) continue;
          const nn = [nx, ny, d], ss = [sx, sy, sz], q = pen > 0 ? kn * c.ar : 0, f3 = nn.map((v, i) => -q * pen * v + (F * ss[i]) / l), K3 = [0, 1, 2].map((i) => [0, 1, 2].map((h) => q * nn[i] * nn[h] + (F / l) * ((i === h ? 1 : 0) - nn[i] * nn[h] - (exact * ss[i] * ss[h]) / (l * l)))), C = [[cs[c.j], sn[c.j], 0], [-sn[c.j], cs[c.j], 0], [0, 0, 1]];
          for (let i = 0; i < 3; i++) { const I = eq[o + i]; if (I < 0) continue; R[I] += C[i][0] * f3[0] + C[i][1] * f3[1] + C[i][2] * f3[2]; for (let h = 0; h < 3; h++) { const H = eq[o + h]; if (H < 0 || H > I) continue; let s = 0; for (let p = 0; p < 3; p++) for (let e = 0; e < 3; e++) s += C[i][p] * K3[p][e] * C[h][e]; A[I * (w + 1) + w - I + H] += s; } }
        }
      }
      return W;
    }
    /* the brick into the equations, turned into the planes of its nodes */
    const full = new Float64Array(576);
    function put(e) {
      for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) full[24 * a + b] = Math.floor(b / 3) <= Math.floor(a / 3) ? ((Math.floor(b / 3) < Math.floor(a / 3) || b <= a) ? ke[24 * a + b] : ke[24 * b + a]) : 0;
      for (let k = 0; k < 8; k++) for (let l = k + 1; l < 8; l++) for (let i = 0; i < 3; i++) for (let c = 0; c < 3; c++) full[24 * (3 * k + i) + 3 * l + c] = full[24 * (3 * l + c) + 3 * k + i];
      for (let k = 0; k < 8; k++) { const j = Math.floor(e[k] / S), c = cs[j], s = sn[j], o = 3 * k; for (let b = 0; b < 24; b++) { const x = full[24 * o + b], y = full[24 * (o + 1) + b]; full[24 * o + b] = c * x + s * y; full[24 * (o + 1) + b] = -s * x + c * y; } for (let a = 0; a < 24; a++) { const x = full[24 * a + o], y = full[24 * a + o + 1]; full[24 * a + o] = c * x + s * y; full[24 * a + o + 1] = -s * x + c * y; } const x = re[o], y = re[o + 1]; re[o] = c * x + s * y; re[o + 1] = -s * x + c * y; }
      for (let a = 0; a < 24; a++) { const I = eq[3 * e[a / 3 | 0] + (a % 3)]; if (I < 0) continue; R[I] += re[a]; const row = I * (w + 1) + w - I; for (let b = 0; b < 24; b++) { const H = eq[3 * e[b / 3 | 0] + (b % 3)]; if (H >= 0 && H <= I) A[row + H] += full[24 * a + b]; } }
    }
    /* The bricks stand still at the middle of the step while the Newton steps run, so the sum has one smallest place; then they are moved. The contact begins soft. */
    let rounds = 0, change = Infinity, moved = Infinity, why = ''; const most = opt.rounds || 60, tol = opt.tol || Math.min(1e-3 * dz, (0.02 * m.K) / hard), tryU = new Float64Array(n), levels = [hard / 25, hard / 5, hard]; let kn = levels[0];
    const place = () => { let d = 0; for (let a = 0; a < P * S; a++) for (let k = 0; k < 3; k++) { const x = at(u, a, k) / 2; d = Math.max(d, Math.abs(x - Ug[3 * a + k])); Ug[3 * a + k] = x; } return d; };
    place(); let past = []; for (let level = 0, tries = 0, turns = 0; rounds < most; rounds++) {
      freeze = false; const W0 = sum(u, true); if (!Number.isFinite(W0)) { why = 'a brick is turned over'; break; }
      for (let i = 0; i < n; i++) { A[i * (w + 1) + w] *= 1 + 1e-10; R[i] = -R[i]; } if (!cholesky(A, n, w, first)) { why = 'the equations have no solution'; break; } solveBand(A, n, w, first, R);
      freeze = true; let big = 0; for (let i = 0; i < n; i++) big = Math.max(big, Math.abs(R[i])); let s = Math.min(1, (0.7 * dz) / big), W = Infinity, g = 0; for (; g < 10; g++) { for (let i = 0; i < n; i++) tryU[i] = u[i] + s * R[i]; W = sum(tryU, false); if (W <= W0 + 1e-10 * Math.abs(W0)) break; s *= 0.5; }
      if (g < 10) u.set(tryU); change = s * big; const was = exact; exact = exact ? (s > 0.4 && big < 0.05 * dz ? 1 : 0) : (s === 1 && big < 0.02 * dz ? 1 : 0); tries++; const last = level === 2, want = last ? tol : 20 * tol; past.push(Math.min(W0, W)); const k = past.length, flat = k > 3 && past[k - 4] - past[k - 1] < (last ? 4e-5 : 2e-3) * Math.abs(W0);      // at the edges of the tools single nodes go to and fro for ever: then the work decides if (opt.say) opt.say({ info: was ? 'exact' : '', level, change, W, s, moved });
      if ((g === 10 && !was) || (s === 1 && change < want) || flat || (!last && tries > 9)) { moved = place(); tries = 0; past = []; if (level < 2) kn = levels[++level]; else if (++turns > 1 && (moved < 0.02 * dz || turns > 4)) { rounds++; change = 0; break; } }
    }
    if (!why && (change > 25 * tol || moved > 0.1 * dz)) why = 'no balance after ' + rounds + ' rounds'; freeze = false; if (!why) { keep = true; sum(u, false); keep = false; const [p, q] = force.map(Math.abs); if (Math.abs(p - q) > 0.05 * Math.max(p, q)) why = 'the forces on the two tools differ by more than 5 %'; }
    /* strain of the step, from the points to the nodes */
    const add = new Float64Array(P * S), cnt = new Float64Array(P * S); if (!why) for (const e of els) for (let g = 0; g < 8; g++) {
      const J = [0, 0, 0, 0, 0, 0, 0, 0, 0], D = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], o = 3 * e[k]; for (let i = 0; i < 3; i++) for (let d = 0; d < 3; d++) { J[3 * i + d] += s[i + 1] * (X[o + d] + Un[o + d] / 2); D[3 * i + d] += s[i + 1] * Un[o + d]; } }
      const [a, b, c, d, f, h, p, q, r] = J, det = a * (f * r - h * q) + b * (h * p - d * r) + c * (d * q - f * p), I = [f * r - h * q, c * q - b * r, b * h - c * f, h * p - d * r, a * r - c * p, c * d - a * h, d * q - f * p, b * p - a * q, a * f - b * d].map((x) => x / det), H = (x, y) => I[3 * x] * D[y] + I[3 * x + 1] * D[3 + y] + I[3 * x + 2] * D[6 + y];
      const xx = H(0, 0), yy = H(1, 1), zz = H(2, 2), t = (xx + yy + zz) / 3, xy = (H(0, 1) + H(1, 0)) / 2, yz = (H(1, 2) + H(2, 1)) / 2, zx = (H(2, 0) + H(0, 2)) / 2, v = Math.sqrt((2 / 3) * ((xx - t) ** 2 + (yy - t) ** 2 + (zz - t) ** 2 + 2 * (xy * xy + yz * yz + zx * zx))); add[e[g]] += v * det; cnt[e[g]] += det;
    }
    for (let i = 0; i < S; i += N) { let a = 0, c = 0; for (let j = 0; j < P; j++) { a += add[j * S + i]; c += cnt[j * S + i]; } for (let j = 0; j < P; j++) { add[j * S + i] = a; cnt[j * S + i] = c; } }
    const nodes = new Map(); let id = 0; for (let j = 0; j < P; j++) for (let q = 0; q < S; q++) { if (q % N === 0 && j) continue; const a = j * S + q; nodes.set(++id, [Un[3 * a], Un[3 * a + 1], Un[3 * a + 2], cnt[a] ? add[a] / cnt[a] : 0]); }
    return { time: why ? 0 : 1, nodes: why ? null : nodes, force: why ? [] : [[1, Math.abs(force[0]) / 1000]], die: Math.abs(force[1]) / 1000, why, rounds, unknowns: n, band: w, contact: touch.map((c) => ({ a: c.a, p: c.p.slice(), f: c.f, area: c.ar })) };
  }
  return { step, cholesky, solveBand, near, gap };
})();

if (typeof module !== 'undefined') module.exports = FlowSolver;
if (typeof window !== 'undefined') window.FlowSolver = FlowSolver;
