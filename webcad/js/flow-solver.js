// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora's own solver for one step of a pressed head (fea-head.js): no other program is needed.
 * Rigid-plastic flow: the displacements of the step make the plastic work, the volume penalty, the contact penalty and the friction together
 * smallest. Bricks with eight nodes, one mean volume change per brick, geometry taken in the middle of the step, Newton steps with a line
 * search, banded Cholesky for the equations. Not in it: elasticity (spring back follows afterwards, forge-after.js), heat, speed. Stiff tools. Pure (webcad/tests/flow-solver.test.js). */
'use strict';

const FlowSolver = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* optional */ } return null; };
  const SECTOR = Math.PI / 6, G = 1 / Math.sqrt(3), CORNER = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  /* shape functions and slopes at the eight points */
  const PULL = 2.4; // highest mean tension over flow stress: slip line field in front of a sharp crack
  const SHAPE = CORNER.map((g) => CORNER.map((c) => { const [x, y, z] = g.map((q) => q * G); return [((1 + c[0] * x) * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[0] * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[1] * (1 + c[0] * x) * (1 + c[2] * z)) / 8, (c[2] * (1 + c[0] * x) * (1 + c[1] * y)) / 8]; }));

  /* largest principal stress of a symmetric Cauchy stress tensor via deviatoric trigonometric cubic */
  function maxPrincipal(sxx, syy, szz, sxy, syz, sxz) {
    const sm = (sxx + syy + szz) / 3, a = sxx - sm, b = syy - sm, c = szz - sm;
    const j2 = 0.5 * (a * a + b * b + c * c) + sxy * sxy + syz * syz + sxz * sxz;
    if (!(j2 > 1e-12)) return sm;
    const j3 = a * b * c + 2 * sxy * syz * sxz - a * syz * syz - b * sxz * sxz - c * sxy * sxy;
    const q = Math.sqrt(j2 / 3), r = Math.max(-1, Math.min(1, (0.5 * j3) / (q * q * q)));
    return sm + 2 * q * Math.cos(Math.acos(r) / 3);
  }

  /* thermal + strain-rate flow stress multiplier (falls back cleanly if FeaMaterials is absent) */
  function rateTemp(mat, edot, tempC) {
    const M = load('FeaMaterials', './fea-materials.js');
    if (M && M.rateTempFactor) return M.rateTempFactor(mat, edot, tempC).factor;
    const C = Number.isFinite(mat.C) ? mat.C : 0.015, m = Number.isFinite(mat.m) ? mat.m : 1.0, Tm = Number.isFinite(mat.Tm) ? mat.Tm : 1450;
    const rate = edot > 1 ? 1 + C * Math.log(edot) : 1, h = tempC > 20 ? Math.min(0.95, Math.max(0, (tempC - 20) / Math.max(100, Tm - 20))) : 0;
    return rate * (h > 0 ? Math.max(0.12, 1 - Math.pow(h, m)) : 1);
  }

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
    const isHollow = Boolean((body.rIn && body.rIn > 1e-5) || job.mandrel || (body.planes[0] && body.planes[0].p[0][0] > 1e-4));
    /* unknowns: per node radial, round, up, in its own plane; the shorter side of the mesh counts first */
    const eq = new Int32Array(P * S * 3).fill(-1), byRow = N <= M, order = []; if (byRow) for (let k = 0; k < M; k++) for (let i = 0; i < N; i++) order.push(i + k * N); else for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) order.push(i + k * N);
    let n = 0; for (const q of order) { if (!isHollow && q % N === 0) { n++; for (let j = 0; j < P; j++) eq[(j * S + q) * 3 + 2] = n - 1; continue; } for (let j = 0; j < P; j++) { const a = (j * S + q) * 3; eq[a] = n++; if (j && j < L) eq[a + 1] = n++; eq[a + 2] = n++; } }
    const X = new Float64Array(P * S * 3), E0 = new Float64Array(P * S), T0 = new Float64Array(P * S), CL0 = new Float64Array(P * S), u = new Float64Array(n), high = Math.max(...body.planes.flatMap((pl) => pl.p.map((p) => p[1]))), baseT = Number.isFinite(job.tempC) ? job.tempC : 20;
    body.planes.forEach((pl, j) => pl.p.forEach(([r, z], q) => { const a = j * S + q; X[3 * a] = r * cs[j]; X[3 * a + 1] = r * sn[j]; X[3 * a + 2] = z; E0[a] = pl.e[q]; T0[a] = pl.T && pl.T[q] != null ? pl.T[q] : baseT; CL0[a] = pl.cl && pl.cl[q] != null ? pl.cl[q] : 0; if (eq[3 * a] >= 0) u[eq[3 * a]] = (0.5 * (r - (isHollow ? (body.rIn || 0) : 0)) * dz) / high; if (eq[3 * a + 2] >= 0) u[eq[3 * a + 2]] = (-z * dz) / high; }));
    const els = []; for (let j = 0; j < L; j++) for (let k = 0; k < body.nz; k++) for (let i = 0; i < body.nr; i++) els.push([[j, i, k], [j, i + 1, k], [j + 1, i + 1, k], [j + 1, i, k], [j, i, k + 1], [j, i + 1, k + 1], [j + 1, i + 1, k + 1], [j + 1, i, k + 1]].map(([a, b, c]) => a * S + b + c * N));
    const first = new Int32Array(n); for (let i = 0; i < n; i++) first[i] = i; for (const e of els) { let lo = n; for (const a of e) for (let d = 0; d < 3; d++) if (eq[3 * a + d] >= 0) lo = Math.min(lo, eq[3 * a + d]); for (const a of e) for (let d = 0; d < 3; d++) { const q = eq[3 * a + d]; if (q >= 0) first[q] = Math.min(first[q], lo); } }
    let w = 0; for (let i = 0; i < n; i++) w = Math.max(w, i - first[i]); const A = new Float64Array(n * (w + 1)), R = new Float64Array(n);
    /* skin of the metal with its area per node (includes inner bore wall when hollow/mandrel is present) */
    const skin = new Map(), quad = (c) => { const p = c.map((a) => [X[3 * a], X[3 * a + 1], X[3 * a + 2]]), v = (a, b) => p[b].map((x, m) => x - p[a][m]), x = v(0, 2), y = v(1, 3), ar = Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) / 8; for (const a of c) skin.set(a, (skin.get(a) || 0) + ar); };
    for (let j = 0; j < L; j++) { for (let i = 0; i < body.nr; i++) for (const k of [0, body.nz]) quad([j * S + i + k * N, j * S + i + 1 + k * N, (j + 1) * S + i + 1 + k * N, (j + 1) * S + i + k * N]); for (let k = 0; k < body.nz; k++) { quad([j * S + body.nr + k * N, j * S + body.nr + (k + 1) * N, (j + 1) * S + body.nr + (k + 1) * N, (j + 1) * S + body.nr + k * N]); if (isHollow) quad([j * S + k * N, j * S + (k + 1) * N, (j + 1) * S + (k + 1) * N, (j + 1) * S + k * N]); } }
    const m = job.mat, coupled = Boolean(job.coupled || (job.tempC != null && job.tempC > 40) || job.edot > 0), dt = job.dt || dz / Math.max(1, job.ramSpeed || 100);
    const sig0 = (x) => m.K * Math.pow(Math.max(x, 0.004), m.n), slope0 = (x) => (x > 0.004 ? m.K * m.n * Math.pow(x, m.n - 1) : 0), work0 = (a, b) => { const F = (x) => (x > 0.004 ? (m.K * Math.pow(x, m.n + 1)) / (m.n + 1) - (m.K * Math.pow(0.004, m.n + 1)) / (m.n + 1) + 0.004 * sig0(0) : x * sig0(0)); return F(b) - F(a); };
    const fEl = new Float64Array(els.length).fill(1), killedEl = new Uint8Array(els.length), killNodes = new Float64Array(P * S);
    const cCrit = Math.max(0.1, m.Ccrit || 0.65), doKill = job.elementKill !== false;
    const updateFlowScale = () => {
      const nomRate = job.edot || (dz / Math.max(1e-3, high * dt));
      for (let ei = 0; ei < els.length; ei++) {
        let tSum = 0, clSum = 0; const e = els[ei]; for (let k = 0; k < 8; k++) { tSum += T0[e[k]]; clSum += CL0[e[k]]; }
        let sc = coupled ? rateTemp(m, nomRate, tSum / 8) : 1;
        if (doKill && (clSum / 8) / cCrit >= 1.0) { killedEl[ei] = 1; sc *= 0.03; for (let k = 0; k < 8; k++) killNodes[e[k]] = 1; }
        fEl[ei] = sc;
      }
    };
    updateFlowScale();
    const bulk = opt.bulk || 1e6, hard = job.stiff || 2e5, dieComp = Math.max(0, Number(job.dieCompliance) || 0), eps = 4e-4, zEnd = z0 - dz, wide = (l) => { const o = l.slice(), end = o[0][0] > o[o.length - 1][0] ? 0 : o.length - 1, q = [o[end][0] + 100, o[end][1]]; if (end) o.push(q); else o.unshift(q); return o; },
      pLine = (t) => wide(punch(t).map(([r, z]) => [r, z + zEnd])), flat = wide(job.die || [[0, 0], [job.outer, 0]]), dLine = () => flat,
      mFlat = job.mandrel ? (typeof job.mandrel === 'function' ? job.mandrel : [[-1, -100], ...(Array.isArray(job.mandrel) ? job.mandrel : [[job.mandrel, -100], [job.mandrel, 500]]), [-1, 500]]) : null,
      mLine = mFlat ? (typeof mFlat === 'function' ? mFlat : () => mFlat) : null,
      contactIds = mLine ? [0, 1, 2] : [0, 1],
      touch = [...skin].map(([a, ar]) => ({ a, ar, j: Math.floor(a / S), p: [0, 0, 0], def: [0, 0, 0], lam: [0, 0, 0], f: [null, null, null], slip: [0, 0, 0] }));
    const at = (v, a, d) => { const j = Math.floor(a / S), r = eq[3 * a] < 0 ? 0 : v[eq[3 * a]], t = eq[3 * a + 1] < 0 ? 0 : v[eq[3 * a + 1]]; return d === 2 ? v[eq[3 * a + 2]] : d === 0 ? r * cs[j] - t * sn[j] : r * sn[j] + t * cs[j]; };
    const Ug = new Float64Array(P * S * 3), Un = new Float64Array(P * S * 3), ke = new Float64Array(576), re = new Float64Array(24), dN = new Float64Array(24), all = new Float64Array(192), wt = new Float64Array(8), mean = new Float64Array(24), hv = new Float64Array(24); let force = [0, 0, 0], freeze = false, keep = false, exact = 0;      // exact 0: chord stiffness; 1: full tangent
    /* v: displacements; build: also the equations. Answers the sum that is to become smallest, or Infinity for a turned over brick */
    function sum(v, build) {
      let W = 0; for (let a = 0; a < P * S; a++) { Un[3 * a] = at(v, a, 0); Un[3 * a + 1] = at(v, a, 1); Un[3 * a + 2] = at(v, a, 2); } if (build) { A.fill(0); R.fill(0); }
      for (let ei = 0; ei < els.length; ei++) {
        const e = els[ei], fRate = fEl[ei];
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
          const tr = (xx + yy + zz) / 3; xx -= tr; yy -= tr; zz -= tr; const d = Math.sqrt((2 / 3) * (xx * xx + yy * yy + zz * zz + 2 * (xy * xy + yz * yz + zx * zx)) + eps * eps); W += fRate * work0(e0, e0 + d) * wt[g]; if (!build) continue;
          const s = fRate * sig0(e0 + d), a = ((2 / 3) * s * wt[g]) / d, b = ((4 / 9) * (fRate * slope0(e0 + d) - (exact * s) / d) * wt[g]) / (d * d); for (let k = 0; k < 24; k++) dN[k] = all[24 * g + k];
          for (let k = 0; k < 8; k++) { const o = 3 * k, x = dN[o], y = dN[o + 1], z = dN[o + 2]; hv[o] = xx * x + xy * y + zx * z; hv[o + 1] = xy * x + yy * y + yz * z; hv[o + 2] = zx * x + yz * y + zz * z; re[o] += a * hv[o]; re[o + 1] += a * hv[o + 1]; re[o + 2] += a * hv[o + 2]; }
          for (let k = 0; k < 8; k++) for (let l = 0; l <= k; l++) { const o = 3 * k, q = 3 * l, half = 0.5 * a * (dN[o] * dN[q] + dN[o + 1] * dN[q + 1] + dN[o + 2] * dN[q + 2]); for (let i = 0; i < 3; i++) { const hi = b * hv[o + i], ni = (a / 3) * dN[o + i], row = 24 * (o + i); for (let c = 0; c < 3; c++) ke[row + q + c] += (i === c ? half : 0) + 0.5 * a * dN[o + c] * dN[q + i] - ni * dN[q + c] + hi * hv[q + c]; } }
        }
        if (build) put(e);
      }
      force = [0, 0, 0];
      for (const c of touch) {
        const o = 3 * c.a, x = X[o] + Un[o], y = X[o + 1] + Un[o + 1], z = X[o + 2] + Un[o + 2], r = Math.hypot(x, y), t = r > 1e-9 ? Math.atan2(y, x) : 0, ca = Math.cos(t), sa = Math.sin(t);
        for (const k of contactIds) {
          const line = k === 0 ? pLine : k === 1 ? dLine : mLine, [gRaw, a, b, d] = gap(line, r, t, z, k !== 1), g = gRaw + c.def[k], lam = c.lam[k], eff = lam - kn * g, active = eff > 0;
          const Fn = active ? eff * c.ar : 0, P0 = freeze ? c.p[k] : (c.p[k] = Fn);
          if (active) W += (lam * -g + 0.5 * kn * g * g) * c.ar; else if (lam > 0) W -= (lam * lam * c.ar) / (2 * kn);
          const nx = a * ca - b * sa, ny = a * sa + b * ca, vz = Un[o + 2] + (k === 0 ? dz : 0), dot = nx * Un[o] + ny * Un[o + 1] + d * vz, sx = Un[o] - dot * nx, sy = Un[o + 1] - dot * ny, sz = vz - dot * d, F = job.friction * P0, slip = Math.max(1e-5, F / ((job.stick || 6000) * c.ar)), l = Math.sqrt(sx * sx + sy * sy + sz * sz + slip * slip); W += F * l; c.slip[k] = active ? Math.hypot(sx, sy, sz) : 0;
          force[k] += Fn * d + (F * -sz) / l; if (keep) c.f[k] = [Fn * nx - (F * sx) / l, Fn * ny - (F * sy) / l, Fn * d - (F * sz) / l]; if (!build || (!active && !F)) continue;
          const nn = [nx, ny, d], ss = [sx, sy, sz], q = active ? kn * c.ar : 0, f3 = nn.map((v, i) => -Fn * v + (F * ss[i]) / l), K3 = [0, 1, 2].map((i) => [0, 1, 2].map((h) => q * nn[i] * nn[h] + (F / l) * ((i === h ? 1 : 0) - nn[i] * nn[h] - (exact * ss[i] * ss[h]) / (l * l)))), C = [[cs[c.j], sn[c.j], 0], [-sn[c.j], cs[c.j], 0], [0, 0, 1]];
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
    /* Uzawa Augmented-Lagrangian + coupled elastic die compliance update */
    function updateAL(updateDef = true) {
      let maxPen = 0, maxDef = 0;
      for (const c of touch) {
        const o = 3 * c.a, x = X[o] + Un[o], y = X[o + 1] + Un[o + 1], z = X[o + 2] + Un[o + 2], r = Math.hypot(x, y), t = r > 1e-9 ? Math.atan2(y, x) : 0;
        for (const k of contactIds) {
          const [gRaw, a, b] = gap(k === 0 ? pLine : k === 1 ? dLine : mLine, r, t, z, k !== 1);
          if (updateDef && dieComp > 0 && c.p[k] > 0) {
            const pMpa = c.p[k] / Math.max(1e-6, c.ar), target = Math.min(0.25, dieComp * pMpa * Math.hypot(a, b));
            c.def[k] = 0.5 * c.def[k] + 0.5 * target;
            if (c.def[k] > maxDef) maxDef = c.def[k];
          }
          const g = gRaw + c.def[k];
          if (g < 0) maxPen = Math.max(maxPen, -g);
          c.lam[k] = Math.max(0, Math.min(20000, c.lam[k] - kn * g));
        }
      }
      return maxPen;
    }
    /* The bricks stand still at the middle of the step while the Newton steps run, then updated with AL multipliers. */
    let rounds = 0, change = Infinity, moved = Infinity, why = ''; const most = opt.rounds || 160, tol = opt.tol || Math.min(1e-3 * dz, (0.02 * m.K) / hard), tryU = new Float64Array(n), levels = [hard / 25, hard / 5, hard]; let kn = levels[0];
    let ease = 1; const place = () => { let d = 0; for (let a = 0; a < P * S; a++) for (let k = 0; k < 3; k++) { const x = at(u, a, k) / 2; d = Math.max(d, Math.abs(x - Ug[3 * a + k])); Ug[3 * a + k] += ease * (x - Ug[3 * a + k]); } return d; };      // ease below 1 when the places of the bricks swing to and fro
    const far = () => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(u[i])); return Math.max(dz, 0.25 * m); };      // in a thin flash the metal goes many times as far as the punch
    place(); let past = []; for (let level = 0, tries = 0, turns = 0, last1 = 0; rounds < most; rounds++) {
      freeze = false; const W0 = sum(u, true); if (!Number.isFinite(W0)) { why = 'a brick is turned over'; break; }
      for (let i = 0; i < n; i++) { A[i * (w + 1) + w] *= 1 + 1e-10; R[i] = -R[i]; } if (!cholesky(A, n, w, first)) { why = 'the equations have no solution'; break; } solveBand(A, n, w, first, R);
      freeze = true; let big = 0; for (let i = 0; i < n; i++) big = Math.max(big, Math.abs(R[i])); let s = Math.min(1, (0.7 * far()) / big), W = Infinity, g = 0; for (; g < 10; g++) { for (let i = 0; i < n; i++) tryU[i] = u[i] + s * R[i]; W = sum(tryU, false); if (W <= W0 + 1e-10 * Math.abs(W0)) break; s *= 0.5; }
      if (g < 10) u.set(tryU); change = s * big; const was = exact; exact = exact ? (s > 0.4 && big < 0.05 * dz ? 1 : 0) : (s === 1 && big < 0.02 * dz ? 1 : 0); tries++; const last = level === 2, want = last ? tol : 20 * tol; past.push(Math.min(W0, W)); const k = past.length, flat = k > 3 && past[k - 4] - past[k - 1] < (last ? 4e-5 : 2e-3) * Math.abs(W0);
      /* the places are final: the balance is found once more in them, because the pressure in the metal answers to the smallest change of place */
      if (last1) { if ((g === 10 && !was) || (s === 1 && change < 0.05 * tol) || ++last1 > 16) { rounds++; change = Math.min(change, tol); break; } continue; }
      if ((g === 10 && !was) || (s === 1 && change < want) || flat || (!last && tries > 9)) {
        moved = place(); tries = 0; past = [];
        if (level < 2) { kn = levels[++level]; }
        else {
          const lastTurn = moved > 0.1 * far() ? 10 : 4, willExit = turns >= 1 && (moved < 0.02 * far() || turns >= lastTurn); if (turns >= 3) ease = 0.5;
          if (turns < 3 && opt.al !== false && !willExit) updateAL(turns === 0);
          if (++turns > 1 && (moved < 0.02 * far() || turns > lastTurn)) { last1 = 1; exact = 0; continue; }
        }
      }
    }
    if (!why && (change > 25 * tol || moved > 0.1 * far())) why = 'no balance after ' + rounds + ' rounds'; freeze = false; if (!why) { keep = true; sum(u, false); keep = false; if (Math.abs(force[0] + force[1] + force[2]) > 0.05 * Math.max(Math.abs(force[0]), Math.abs(force[1]))) why = 'the forces on the two tools differ by more than 5 %'; }
    /* strain, Cauchy stress, damage (Cockcroft-Latham & Oyane), adiabatic heat of the step */
    const add = new Float64Array(P * S), addCL = new Float64Array(P * S), addOy = new Float64Array(P * S), addDT = new Float64Array(P * S), addS1 = new Float64Array(P * S), addSm = new Float64Array(P * S), cnt = new Float64Array(P * S);
    const rhoCp = (m.density || m.rho || 7.85) * 1e-3 * (m.cp || 480);
    if (!why) for (let ei = 0; ei < els.length; ei++) {
      const e = els[ei], fRate = fEl[ei];
      let vol = 0, div = 0; mean.fill(0);
      const gx = [], gd = [], jW = [];
      for (let g = 0; g < 8; g++) {
        const J = [0, 0, 0, 0, 0, 0, 0, 0, 0], D = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], o = 3 * e[k]; for (let i = 0; i < 3; i++) for (let d = 0; d < 3; d++) { J[3 * i + d] += s[i + 1] * (X[o + d] + Ug[o + d]); D[3 * i + d] += s[i + 1] * Un[o + d]; } }
        const [a, b, c, d, f, h, p, q, r] = J, A1 = f * r - h * q, B1 = h * p - d * r, C1 = d * q - f * p, det = a * A1 + b * B1 + c * C1;
        const I = [A1, c * q - b * r, b * h - c * f, B1, a * r - c * p, c * d - a * h, C1, b * p - a * q, a * f - b * d].map((x) => x / det), H = (x, y) => I[3 * x] * D[y] + I[3 * x + 1] * D[3 + y] + I[3 * x + 2] * D[6 + y];
        for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], dx = s[1] * I[0] + s[2] * I[1] + s[3] * I[2], dy = s[1] * I[3] + s[2] * I[4] + s[3] * I[5], dzg = s[1] * I[6] + s[2] * I[7] + s[3] * I[8]; mean[3 * k] += dx * det; mean[3 * k + 1] += dy * det; mean[3 * k + 2] += dzg * det; }
        vol += det; jW.push(det); gx.push([H(0, 0), H(1, 1), H(2, 2), (H(0, 1) + H(1, 0)) / 2, (H(1, 2) + H(2, 1)) / 2, (H(2, 0) + H(0, 2)) / 2]);
        let e0 = 0; for (let k = 0; k < 8; k++) e0 += SHAPE[g][k][0] * E0[e[k]]; gd.push(e0);
      }
      for (let k = 0; k < 8; k++) for (let d = 0; d < 3; d++) div += (mean[3 * k + d] / vol) * Un[3 * e[k] + d];
      const smAll = bulk * div;      // mean stress of the brick: the volume penalty is what keeps it in balance, so it is taken in the very places the balance was found in
      for (let g = 0; g < 8; g++) {
        const [xx, yy, zz, xy, yz, zx] = gx[g], t = (xx + yy + zz) / 3, v = Math.sqrt((2 / 3) * ((xx - t) ** 2 + (yy - t) ** 2 + (zz - t) ** 2 + 2 * (xy * xy + yz * yz + zx * zx))), sg = fRate * sig0(gd[g] + v);
        /* tension on all sides above PULL times the flow stress does not exist in yielding metal (the highest is that in front of a sharp crack): more is a brick that swells for one step in a corner */
        const sm = Math.min(smAll, PULL * sg);
        const sc = v > 1e-9 ? (2 / 3) * sg / Math.sqrt(v * v + eps * eps) : 0, s1 = maxPrincipal(sc * (xx - t) + sm, sc * (yy - t) + sm, sc * (zz - t) + sm, sc * xy, sc * yz, sc * zx);
        const dCL = (Math.max(0, s1) / Math.max(1, sg)) * v, dOy = Math.max(0, 1 + 3.0 * (sm / Math.max(1, sg))) * v, dT = (0.9 * sg * v) / rhoCp, det = jW[g];
        const qi = e[g]; add[qi] += v * det; addCL[qi] += dCL * det; addOy[qi] += dOy * det; addDT[qi] += dT * det; addS1[qi] += s1 * det; addSm[qi] += sm * det; cnt[qi] += det;
      }
    }
    if (!isHollow) for (let i = 0; i < S; i += N) { for (const arr of [add, addCL, addOy, addDT, addS1, addSm, cnt]) { let a = 0; for (let j = 0; j < P; j++) a += arr[j * S + i]; for (let j = 0; j < P; j++) arr[j * S + i] = a; } }
    /* tool chill & ambient convection over dt */
    const dTemp = new Float64Array(P * S), toolT = Number.isFinite(job.toolTempC) ? job.toolTempC : 60, hChar = Math.max(0.2, high / Math.max(2, body.nz));
    for (let a = 0; a < P * S; a++) dTemp[a] = T0[a] + (cnt[a] ? addDT[a] / cnt[a] : 0);
    if (!why && dt > 0) {
      for (const c of touch) { const contact = c.p[0] > 0 || c.p[1] > 0 || (c.p[2] && c.p[2] > 0), h = contact ? 4000 : 25, sink = contact ? toolT : 20, alpha = Math.min(0.35, (h * dt) / (rhoCp * 1e6 * hChar * 1e-3)); dTemp[c.a] += alpha * (sink - dTemp[c.a]); }
      const cond = Math.min(0.15, ((m.k || 40) * dt) / (rhoCp * 1e6 * hChar * hChar * 1e-6)), Tnext = dTemp.slice();
      for (let j = 0; j < P; j++) for (let k = 0; k < M; k++) for (let i = 0; i < N; i++) {
        const a = j * S + i + k * N; let sumT = 0, nc = 0;
        if (i > 0) { sumT += dTemp[a - 1]; nc++; } if (i < N - 1) { sumT += dTemp[a + 1]; nc++; }
        if (k > 0) { sumT += dTemp[a - N]; nc++; } if (k < M - 1) { sumT += dTemp[a + N]; nc++; }
        if (nc) Tnext[a] = dTemp[a] + cond * (sumT / nc - dTemp[a]);
      }
      dTemp.set(Tnext);
    }
    const Mats = load('FeaMaterials', './fea-materials.js'), nodes = new Map(), temp = new Map(), damageCL = new Map(), damageOy = new Map(), sig1 = new Map(), sigM = new Map(), hvMap = new Map(), cracked = new Map();
    let id = 0, maxTemp = -Infinity, maxCL = 0, maxOy = 0, maxS1 = -Infinity, killedCount = 0;
    for (let ei = 0; ei < killedEl.length; ei++) if (killedEl[ei]) killedCount++;
    const maxDieDeflectMm = touch.reduce((mx, c) => Math.max(mx, c.def[0], c.def[1], c.def[2] || 0), 0);
    for (let j = 0; j < P; j++) for (let q = 0; q < S; q++) {
      if (!isHollow && q % N === 0 && j) continue; const a = j * S + q, c = cnt[a] || 1, peeq = cnt[a] ? add[a] / c : 0, cl = cnt[a] ? addCL[a] / c : 0, oy = cnt[a] ? addOy[a] / c : 0, s1 = cnt[a] ? addS1[a] / c : 0, sm = cnt[a] ? addSm[a] / c : 0, Tn = dTemp[a];
      nodes.set(++id, [Un[3 * a], Un[3 * a + 1], Un[3 * a + 2], peeq]);
      temp.set(id, Tn); damageCL.set(id, cl); damageOy.set(id, oy); sig1.set(id, s1); sigM.set(id, sm); cracked.set(id, killNodes[a] ? 1 : 0);
      hvMap.set(id, Mats && Mats.hardnessHV ? Mats.hardnessHV(m, E0[a] + peeq, Tn) : 140);
      if (Tn > maxTemp) maxTemp = Tn; if (cl > maxCL) maxCL = cl; if (oy > maxOy) maxOy = oy; if (s1 > maxS1) maxS1 = s1;
    }
    return { time: why ? 0 : 1, nodes: why ? null : nodes, temp: why ? null : temp, damageCL: why ? null : damageCL, damageOy: why ? null : damageOy, sig1: why ? null : sig1, sigM: why ? null : sigM, hv: why ? null : hvMap, cracked: why ? null : cracked, summary: { maxTemp, maxCL, maxOy, maxS1, killedCount, maxDieDeflectMm }, force: why ? [] : [[1, Math.abs(force[0]) / 1000]], die: Math.abs(force[1]) / 1000, why, rounds, unknowns: n, band: w, contact: touch.map((c) => ({ a: c.a, p: c.p.slice(), f: c.f, area: c.ar, slip: c.slip.slice() })) };
  }

  /* Heat of the piece on its way to the next station: conduction in every plane as a body of revolution (triangles, heat kept in the nodes),
   * loss to the air by convection (25 W/m2K) and radiation (0.78) over the whole surface; implicit steps. Not in it: grippers and die contact.
   * reheatC: heated through to this temperature before the next blow */
  function coolDwell(body, opt = {}) {
    const time = Math.max(0, Number(opt.dwellSec) || 0), reheat = Number(opt.reheatC) || 0; if (!body || (!time && !reheat)) return body;
    const m = opt.mat || { density: 7.85, cp: 480, k: 42 }, rc = (m.density || 7.85) * 1e-6 * (m.cp || 480), k = (m.k || 42) * 1e-3, air = Number.isFinite(opt.ambientC) ? opt.ambientC : 20;      // J/mm3K, W/mmK
    const N = body.nr + 1, M = body.nz + 1, S = N * M, w = N + 1, hollow = body.rIn > 1e-5;
    const planes = body.planes.map((pl) => {
      const T = Float64Array.from({ length: S }, (_, q) => (pl.T && pl.T[q] != null ? pl.T[q] : Number.isFinite(opt.tempC) ? opt.tempC : air));
      if (time > 0) {
        const C = new Float64Array(S), K = new Float64Array(S * (w + 1)), A = new Float64Array(S), p = pl.p, put = (a, b, x) => { const [i, j] = a > b ? [a, b] : [b, a]; K[i * (w + 1) + w - i + j] += x; };
        const tri = (n) => { const [a, b, c] = n.map((q) => p[q]), D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (!(D > 1e-12)) return; const r = (a[0] + b[0] + c[0]) / 3, B = [b[1] - c[1], c[1] - a[1], a[1] - b[1]], E = [c[0] - b[0], a[0] - c[0], b[0] - a[0]]; for (let x = 0; x < 3; x++) { C[n[x]] += (rc * Math.PI * D * (2 * r + n.reduce((s, q) => s + p[q][0], 0) / 3 + p[n[x]][0])) / 12; for (let y = 0; y <= x; y++) put(n[x], n[y], (k * Math.PI * r * (B[x] * B[y] + E[x] * E[y])) / D); } };
        for (let j = 0; j < M - 1; j++) for (let i = 0; i < N - 1; i++) { const a = i + j * N, c = [a, a + 1, a + 1 + N, a + N]; tri([c[0], c[1], c[2]]); tri([c[0], c[2], c[3]]); }
        const edge = (a, b) => { const l = Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]) * Math.PI; A[a] += (l * (2 * p[a][0] + p[b][0])) / 3; A[b] += (l * (p[a][0] + 2 * p[b][0])) / 3; };
        for (let i = 0; i < N - 1; i++) { edge(i, i + 1); edge(i + (M - 1) * N, i + 1 + (M - 1) * N); } for (let j = 0; j < M - 1; j++) { edge(N - 1 + j * N, N - 1 + (j + 1) * N); if (hollow) edge(j * N, (j + 1) * N); }
        const first = Int32Array.from({ length: S }, (_, i) => Math.max(0, i - w)), n = Math.max(12, Math.min(200, Math.ceil(time / 0.1))), dt = time / n;
        for (let s = 0; s < n; s++) {
          const L = K.slice(), b = new Float64Array(S); for (let i = 0; i < S; i++) { const t = T[i] + 273.15, t0 = air + 273.15, h = (25 + 0.78 * 5.67e-8 * (t * t + t0 * t0) * (t + t0)) * 1e-6 * A[i], c = C[i] / dt; L[i * (w + 1) + w] += c + h; b[i] = c * T[i] + h * air; }
          if (!cholesky(L, S, w, first)) break; solveBand(L, S, w, first, b); T.set(b);
        }
      }
      if (reheat > air) T.fill(reheat); return { ...pl, T: Array.from(T) };
    });
    return { ...body, planes };
  }

  return { step, coolDwell, cholesky, solveBand, near, gap, maxPrincipal, rateTemp };
})();

if (typeof module !== 'undefined') module.exports = FlowSolver;
if (typeof window !== 'undefined') window.FlowSolver = FlowSolver;
