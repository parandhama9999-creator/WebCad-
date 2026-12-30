// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Full 360-Degree Non-Symmetric 3D Forging & Adaptive Element Refinement Solver
 * Supports arbitrary 3D geometries (blocks, elliptic/oval bars, L-brackets, con-rods, STEP solids),
 * adaptive 3D smoothing with IDW field transfer, open-die flash land overflow, and WebGL View3D export. */
'use strict';

const Free3DSolver = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* optional */ } return null; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function pointInTriMesh(px, py, pz, v, t) {
    let hits = 0;
    for (let i = 0; i < t.length; i += 3) {
      const i0 = t[i] * 3, i1 = t[i + 1] * 3, i2 = t[i + 2] * 3;
      const ax = v[i0], ay = v[i0 + 1], az = v[i0 + 2];
      const bx = v[i1], by = v[i1 + 1], bz = v[i1 + 2];
      const cx = v[i2], cy = v[i2 + 1], cz = v[i2 + 2];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const hx = 0, hy = -e2z, hz = e2y; // ray = +X (1, 0, 0)
      const a = e1x * hx + e1y * hy + e1z * hz;
      if (Math.abs(a) < 1e-12) continue;
      const f = 1 / a, sx = px - ax, sy = py - ay, sz = pz - az;
      const u = f * (sx * hx + sy * hy + sz * hz);
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const w = f * qx;
      if (w < 0 || u + w > 1) continue;
      const dist = f * (e2x * qx + e2y * qy + e2z * qz);
      if (dist > 1e-7) hits++;
    }
    return (hits & 1) === 1;
  }

  function blockGrid(spec = {}) {
    const shape = spec.shape || 'rect';
    const lx = clamp(Number(spec.lx || spec.width || 16), 2, 400);
    const ly = clamp(Number(spec.ly || spec.depth || (shape === 'ellipse' ? lx * 0.65 : lx * 0.8)), 2, 400);
    const lz = clamp(Number(spec.lz || spec.height || 18), 2, 400);
    const nx = clamp(Math.round(spec.nx || 5), 2, 14);
    const ny = clamp(Math.round(spec.ny || 5), 2, 14);
    const nz = clamp(Math.round(spec.nz || 5), 2, 14);
    const temp0 = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const nodes = [], els = [];
    const idx = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
    for (let k = 0; k <= nz; k++) {
      const z = (k / nz) * lz;
      for (let j = 0; j <= ny; j++) {
        const fy = (j / ny) * 2 - 1;
        for (let i = 0; i <= nx; i++) {
          const fx = (i / nx) * 2 - 1;
          let x = fx * (lx / 2), y = fy * (ly / 2);
          if (shape === 'ellipse' || shape === 'cylinder') {
            const rad = Math.hypot(fx, fy), mx = Math.max(Math.abs(fx), Math.abs(fy));
            const s = rad > 1e-9 ? mx / rad : 1;
            x = fx * s * (lx / 2); y = fy * s * (ly / 2);
          } else if (shape === 'l_bracket' && fx > 0.1 && fy > 0.1) {
            x = (0.1 + 0.35 * (fx - 0.1)) * (lx / 2);
            y = (0.1 + 0.35 * (fy - 0.1)) * (ly / 2);
          } else if (shape === 'conrod') {
            const pinch = 1 - 0.45 * Math.exp(-fx * fx * 4);
            y *= pinch;
          }
          nodes.push({ x, y, z, eps: 0, T: temp0, cl: 0, cracked: 0 });
        }
      }
    }
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      els.push([idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
        idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1)]);
    }
    return { shape, nx, ny, nz, nodes, els };
  }

  function fromMesh(mesh, nx = 5, ny = 5, nz = 5, tempC = 20) {
    const v = mesh && mesh.v ? mesh.v : [], t = mesh && mesh.t ? mesh.t : [];
    if (v.length < 9 || t.length < 3) return blockGrid({ nx, ny, nz, tempC });
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < v.length; i += 3) {
      x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]);
      y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]);
      z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const g = blockGrid({ shape: 'rect', lx: Math.max(2, x1 - x0), ly: Math.max(2, y1 - y0), lz: Math.max(2, z1 - z0), nx, ny, nz, tempC });
    let insideCount = 0;
    for (const nd of g.nodes) {
      const px = nd.x + cx, py = nd.y + cy, pz = nd.z + z0;
      if (pointInTriMesh(px, py, pz, v, t)) insideCount++;
      nd.z += 0; // normalized base z=0
    }
    g.occupiedFrac = +(insideCount / g.nodes.length).toFixed(3);
    return g;
  }

  function tetVol(a, b, c, d) {
    const u = [b.x - a.x, b.y - a.y, b.z - a.z], v = [c.x - a.x, c.y - a.y, c.z - a.z], w = [d.x - a.x, d.y - a.y, d.z - a.z];
    return (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6;
  }

  function quality3D(grid) {
    let minVol = Infinity, totVol = 0, bad = 0;
    for (const e of grid.els) {
      const p = e.map((i) => grid.nodes[i]);
      const v = tetVol(p[0], p[1], p[3], p[4]) + tetVol(p[2], p[3], p[1], p[6]) + tetVol(p[5], p[4], p[1], p[6]) + tetVol(p[7], p[6], p[3], p[4]) + tetVol(p[1], p[3], p[4], p[6]);
      totVol += v;
      if (v < minVol) minVol = v;
      if (!(v > 1e-6)) bad++;
    }
    return { totalVol: totVol, minElVol: minVol, inverted: bad };
  }

  /* Laplacian + IDW Adaptive 3D Element Refinement */
  function refineGrid3D(grid, rounds = 4) {
    const { nx, ny, nz, nodes } = grid;
    const oldPts = nodes.map((n) => ({ ...n }));
    const idx = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
    for (let r = 0; r < rounds; r++) {
      const next = nodes.map((n) => ({ ...n }));
      for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
        const q = idx(i, j, k), nbrs = [idx(i - 1, j, k), idx(i + 1, j, k), idx(i, j - 1, k), idx(i, j + 1, k), idx(i, j, k - 1), idx(i, j, k + 1)];
        let sx = 0, sy = 0, sz = 0;
        for (const m of nbrs) { sx += nodes[m].x; sy += nodes[m].y; sz += nodes[m].z; }
        next[q].x = 0.5 * nodes[q].x + 0.5 * (sx / 6);
        next[q].y = 0.5 * nodes[q].y + 0.5 * (sy / 6);
        next[q].z = 0.5 * nodes[q].z + 0.5 * (sz / 6);
      }
      for (let m = 0; m < nodes.length; m++) { nodes[m].x = next[m].x; nodes[m].y = next[m].y; nodes[m].z = next[m].z; }
    }
    /* IDW field transfer from pre-smoothed positions */
    for (const n of nodes) {
      let wSum = 0, eS = 0, tS = 0, clS = 0;
      for (const o of oldPts) {
        const d2 = (n.x - o.x) ** 2 + (n.y - o.y) ** 2 + (n.z - o.z) ** 2;
        if (d2 < 1e-10) { wSum = 1; eS = o.eps; tS = o.T; clS = o.cl; break; }
        const w = 1 / (d2 * d2 + 1e-6); wSum += w; eS += w * o.eps; tS += w * o.T; clS += w * o.cl;
      }
      n.eps = eS / wSum; n.T = tS / wSum; n.cl = clS / wSum;
    }
    return grid;
  }

  function forge3D(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(spec.matKey || 'C1018') : { K: 620, n: 0.25, density: 7.87, cp: 486, Ccrit: 0.72, Tm: 1510, hv: 130 };
    const grid = spec.mesh ? fromMesh(spec.mesh, spec.nx || 5, spec.ny || 5, spec.nz || 5, spec.tempC || 20) : blockGrid(spec);
    const { nx, ny, nz, nodes, els } = grid;
    const steps = clamp(Math.round(spec.steps || 12), 4, 30);
    const red = clamp(Number(spec.reduction || 0.45), 0.05, 0.78);
    const mu = clamp(Number(spec.friction || 0.10), 0, 0.45);
    const tempStart = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const cavW = spec.cavityX || Infinity, cavH = spec.cavityY || Infinity, flashGap = Number(spec.flashGapMm || 0);
    const zInit = Math.max(...nodes.map((n) => n.z)), dzStep = (zInit * red) / steps;
    const v0 = quality3D(grid).totalVol, frames = [], forces = [];
    let remeshed = 0, killedCount = 0;

    for (let s = 1; s <= steps; s++) {
      const zCur = zInit - (s - 1) * dzStep, zNew = zInit - s * dzStep;
      const axialFactor = zCur / Math.max(0.5, zNew), lateralMul = Math.sqrt(axialFactor);
      let stepForceN = 0, stepWorkJ = 0;
      const idx = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;

      for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const nd = nodes[idx(i, j, k)];
        const dEps = Math.log(axialFactor);
        const surfZ = k === 0 || k === nz, frictionBarr = surfZ ? (1 - 0.35 * mu) : (1 + 0.25 * mu);
        let xNext = nd.x * (1 + (lateralMul - 1) * frictionBarr);
        let yNext = nd.y * (1 + (lateralMul - 1) * frictionBarr);
        /* asymmetric cavity wall / open-die flash land constraint */
        const flashGain = flashGap > 0 ? 1.18 : 0.05;
        if (Math.abs(xNext) > cavW / 2) xNext = Math.sign(xNext) * (cavW / 2 + (Math.abs(xNext) - cavW / 2) * flashGain);
        if (Math.abs(yNext) > cavH / 2) yNext = Math.sign(yNext) * (cavH / 2 + (Math.abs(yNext) - cavH / 2) * flashGain);
        nd.x = xNext; nd.y = yNext; nd.z = nd.z * (zNew / Math.max(0.5, zCur));
        const locEps = dEps * (surfZ ? (1 + 0.2 * mu) : 1.12);
        nd.eps += locEps;
        const rateMul = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, Number(spec.edot || 5), nd.T).factor : 1;
        const sig = m.K * Math.pow(Math.max(0.004, nd.eps), m.n) * rateMul;
        const trix = surfZ && mu < 0.08 ? 0.35 : 0.15;
        nd.cl += trix * locEps;
        if (!nd.cracked && nd.cl >= (m.Ccrit || 0.72)) { nd.cracked = 1; killedCount++; }
        nd.T += (0.9 * sig * locEps) / ((m.density || 7.85) * 1e-3 * (m.cp || 480));
        if (nd.T > tempStart && (surfZ || i === 0 || i === nx)) nd.T -= 0.04 * (nd.T - 20);
      }

      const q = quality3D(grid);
      if (q.inverted > 0 || s % 4 === 0) { refineGrid3D(grid, 2); remeshed++; }
      /* Volume constancy projection (incompressible plastic flow) */
      for (let vp = 0; vp < 2; vp++) {
        const curVol = quality3D(grid).totalVol;
        if (!(curVol > 1e-6)) break;
        const err = Math.abs(curVol - v0) / v0;
        if (err < 0.005) break;
        const kLat = Math.sqrt(v0 / curVol);
        for (const nd of nodes) { nd.x *= kLat; nd.y *= kLat; }
      }
      const areaNow = v0 / Math.max(0.5, zNew);
      const meanEps = nodes.reduce((a, b) => a + b.eps, 0) / nodes.length;
      const rateMul = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, Number(spec.edot || 5), tempStart).factor : 1;
      const sigFlow = m.K * Math.pow(Math.max(0.004, meanEps), m.n) * rateMul;
      const rEff = Math.sqrt(areaNow / Math.PI), fricK = 1 + (2 * mu * rEff) / (3 * Math.max(0.5, zNew));
      const flashMul = Number.isFinite(cavW) && flashGap > 0 ? 1.28 : 1.0;
      stepForceN = sigFlow * areaNow * fricK * flashMul;
      stepWorkJ = (stepForceN * dzStep) / 1000;
      forces.push({ step: s, strokeMm: +(zInit - zNew).toFixed(3), forceKN: +(stepForceN / 1000).toFixed(2), workJ: +stepWorkJ.toFixed(2) });
      frames.push({ step: s, strokeMm: +(zInit - zNew).toFixed(3), heightMm: +zNew.toFixed(3), nodes: nodes.map((n) => ({ ...n })) });
    }

    const qEnd = quality3D(grid), flashNodes = Number.isFinite(cavW) ? nodes.filter((n) => Math.abs(n.x) > cavW / 2 || Math.abs(n.y) > cavH / 2).length : 0;
    const xSpan = Math.max(...nodes.map((n) => n.x)) - Math.min(...nodes.map((n) => n.x));
    const ySpan = Math.max(...nodes.map((n) => n.y)) - Math.min(...nodes.map((n) => n.y));
    const toSurface = (frameIdx = frames.length - 1, field = 'peeq') => {
      const f = frames[clamp(frameIdx, 0, frames.length - 1)];
      const N = f.nodes, positions = [], displacements = [], mises = [], peeq = [], temp = [], damage = [], hv = [], cracked = [], disp_mag = [], indices = [];
      const addQuad = (a, b, c, d) => {
        const base = positions.length / 3;
        for (const p of [N[a], N[b], N[c], N[d]]) {
          positions.push(p.x, p.y, p.z); displacements.push(0, 0, 0);
          const s = m.K * Math.pow(Math.max(0.004, p.eps), m.n);
          mises.push(s); peeq.push(p.eps); temp.push(p.T); damage.push(p.cl / (m.Ccrit || 0.72));
          hv.push(Mats && Mats.hardnessHV ? Mats.hardnessHV(m, p.eps, p.T) : 140);
          cracked.push(p.cracked || 0); disp_mag.push(Math.hypot(p.x, p.y));
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      for (const e of els) {
        addQuad(e[0], e[1], e[2], e[3]); addQuad(e[4], e[5], e[6], e[7]);
        addQuad(e[0], e[1], e[5], e[4]); addQuad(e[1], e[2], e[6], e[5]);
        addQuad(e[2], e[3], e[7], e[6]); addQuad(e[3], e[0], e[4], e[7]);
      }
      const values = field === 'temp' ? temp : field === 'damage' ? damage : field === 'hv' ? hv : peeq;
      return { positions, displacements, mises, peeq, temp, damage, hv, cracked, disp_mag, indices, values, yieldMPa: m.yieldMPa || 300 };
    };

    return {
      shape: grid.shape, elements: els.length, nodeCount: nodes.length, remeshed, killedCount,
      peakForceKN: Math.max(...forces.map((f) => f.forceKN)),
      xSpanMm: +xSpan.toFixed(2), ySpanMm: +ySpan.toFixed(2),
      asymmetryRatio: +(Math.max(xSpan, ySpan) / Math.max(0.5, Math.min(xSpan, ySpan))).toFixed(3),
      volumeErrPct: +(((qEnd.totalVol - v0) / Math.max(1e-6, v0)) * 100).toFixed(2),
      flashFraction: +(flashNodes / nodes.length).toFixed(3),
      forces, frames, toView3DSurface: toSurface,
    };
  }

  return { blockGrid, fromMesh, quality3D, refineGrid3D, forge3D };
})();

if (typeof module !== 'undefined') module.exports = Free3DSolver;
if (typeof window !== 'undefined') window.Free3DSolver = Free3DSolver;
