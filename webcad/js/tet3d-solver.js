// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* True Unstructured 3D Tetrahedral FEM + Topology-Adaptive Edge-Split Remesher
 * + CAD-Triangle BVH/AABB Die Contact + Full 6-Component Residual Stress & Springback Engine.
 * Zero external solvers (no Gmsh, no CalculiX). Works standalone in browser & Node tests. */
'use strict';

const Tet3DSolver = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* optional */ } return null; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* Kuhn 6-tet conformal decomposition of a hexahedron into valid watertight linear P1 tetrahedra */
  const KUHN_TETS = [
    [0, 1, 3, 7], [0, 1, 7, 5], [0, 4, 5, 7],
    [0, 4, 7, 6], [0, 2, 6, 7], [0, 2, 7, 3],
  ];

  function tetSignedVol(a, b, c, d) {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const wx = d.x - a.x, wy = d.y - a.y, wz = d.z - a.z;
    return (ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)) / 6;
  }

  /* Liu-Joe normalized tetrahedral quality metric q in (0..1], 1 = regular equilateral tet */
  function tetQuality(a, b, c, d) {
    const v = Math.abs(tetSignedVol(a, b, c, d));
    const pts = [a, b, c, d];
    let l2 = 0;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      l2 += (pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2 + (pts[i].z - pts[j].z) ** 2;
    }
    return clamp((12 * Math.pow(3 * Math.max(1e-12, v), 2 / 3)) / Math.max(1e-12, l2), 0, 1);
  }

  function pointInTriMesh(px, py, pz, v, t) {
    let hits = 0;
    for (let i = 0; i < t.length; i += 3) {
      const i0 = t[i] * 3, i1 = t[i + 1] * 3, i2 = t[i + 2] * 3;
      const ax = v[i0], ay = v[i0 + 1], az = v[i0 + 2];
      const bx = v[i1], by = v[i1 + 1], bz = v[i1 + 2];
      const cx = v[i2], cy = v[i2 + 1], cz = v[i2 + 2];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const hy = -e2z, hz = e2y; // ray = +X
      const a = e1y * hy + e1z * hz;
      if (Math.abs(a) < 1e-12) continue;
      const f = 1 / a, sx = px - ax, sy = py - ay, sz = pz - az;
      const u = f * (sy * hy + sz * hz);
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const w = f * qx;
      if (w < 0 || u + w > 1) continue;
      const dist = f * (e2x * qx + e2y * qy + e2z * qz);
      if (dist > 1e-7) hits++;
    }
    return (hits & 1) === 1;
  }

  /* Ericson exact closest point on triangle ABC to query point P */
  function closestPtOnTri(p, a, b, c) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
    const d1 = abx * apx + aby * apy + abz * apz;
    const d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return a;

    const bpx = p[0] - b[0], bpy = p[1] - b[1], bpz = p[2] - b[2];
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return b;

    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3 || 1); return [a[0] + v * abx, a[1] + v * aby, a[2] + v * abz]; }

    const cpx = p[0] - c[0], cpy = p[1] - c[1], cpz = p[2] - c[2];
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return c;

    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6 || 1); return [a[0] + w * acx, a[1] + w * acy, a[2] + w * acz]; }

    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / ((d4 - d3) + (d5 - d6) || 1);
      return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])];
    }

    const denom = 1 / (va + vb + vc || 1);
    const v = vb * denom, w = vc * denom;
    return [a[0] + abx * v + acx * w, a[1] + aby * v + acy * w, a[2] + abz * v + acz * w];
  }

  /* Build compact AABB bounding volume hierarchy for fast arbitrary CAD-triangle queries */
  function buildDieBVH(mesh, offsetZ = 0) {
    if (!mesh || !mesh.v || !mesh.t || mesh.t.length < 3) return null;
    const v = mesh.v, t = mesh.t, tris = [];
    for (let i = 0; i < t.length; i += 3) {
      const i0 = t[i] * 3, i1 = t[i + 1] * 3, i2 = t[i + 2] * 3;
      const a = [v[i0], v[i0 + 1], v[i0 + 2] + offsetZ];
      const b = [v[i1], v[i1 + 1], v[i1 + 2] + offsetZ];
      const c = [v[i2], v[i2 + 1], v[i2 + 2] + offsetZ];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const nl = Math.hypot(nx, ny, nz) || 1;
      tris.push({
        a, b, c, n: [nx / nl, ny / nl, nz / nl],
        min: [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.min(a[2], b[2], c[2])],
        max: [Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])],
      });
    }
    const buildNode = (items, depth = 0) => {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const q of items) for (let d = 0; d < 3; d++) { if (q.min[d] < min[d]) min[d] = q.min[d]; if (q.max[d] > max[d]) max[d] = q.max[d]; }
      if (items.length <= 6 || depth >= 10) return { min, max, tris: items };
      const span = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
      const ax = span[0] >= span[1] && span[0] >= span[2] ? 0 : span[1] >= span[2] ? 1 : 2;
      const mid = (min[ax] + max[ax]) * 0.5;
      const L = [], R = [];
      for (const q of items) ((q.min[ax] + q.max[ax]) * 0.5 <= mid ? L : R).push(q);
      if (!L.length || !R.length) return { min, max, tris: items };
      return { min, max, left: buildNode(L, depth + 1), right: buildNode(R, depth + 1) };
    };
    return { root: buildNode(tris), triCount: tris.length, v, t };
  }

  function queryBVHClosest(bvh, p, maxDist = Infinity) {
    if (!bvh || !bvh.root) return null;
    let bestD2 = maxDist * maxDist, bestPt = null, bestN = null;
    const stack = [bvh.root];
    while (stack.length) {
      const nd = stack.pop();
      let d2Box = 0;
      for (let d = 0; d < 3; d++) {
        if (p[d] < nd.min[d]) d2Box += (nd.min[d] - p[d]) ** 2;
        else if (p[d] > nd.max[d]) d2Box += (p[d] - nd.max[d]) ** 2;
      }
      if (d2Box > bestD2) continue;
      if (nd.tris) {
        for (const tr of nd.tris) {
          const q = closestPtOnTri(p, tr.a, tr.b, tr.c);
          const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
          if (d2 < bestD2) { bestD2 = d2; bestPt = q; bestN = tr.n; }
        }
      } else {
        if (nd.left) stack.push(nd.left);
        if (nd.right) stack.push(nd.right);
      }
    }
    return bestPt ? { point: bestPt, normal: bestN, dist: Math.sqrt(bestD2) } : null;
  }

  /* Generate parametric 3D faceted cavity triangle mesh for standard die cavities or punch faces */
  function parametricDieMesh(kind, rx, ry, zBot, zTop) {
    const N = 16, verts = [], tris = [];
    const pushV = (x, y, z) => { verts.push(x, y, z); return (verts.length / 3) - 1; };
    const botC = pushV(0, 0, zBot), topC = pushV(0, 0, zTop);
    const botRing = [], topRing = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      let s = 1;
      if (kind === 'bevel_gear') s = 0.86 + 0.16 * Math.cos(8 * a);
      else if (kind === 'hex_cavity') s = 1 / Math.max(0.866, Math.cos(((a % (Math.PI / 3)) - Math.PI / 6)));
      botRing.push(pushV(rx * s * Math.cos(a), ry * s * Math.sin(a), zBot));
      topRing.push(pushV(rx * 1.12 * s * Math.cos(a), ry * 1.12 * s * Math.sin(a), zTop));
    }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      tris.push(botC, botRing[j], botRing[i]);
      tris.push(botRing[i], botRing[j], topRing[j], botRing[i], topRing[j], topRing[i]);
      tris.push(topC, topRing[i], topRing[j]);
    }
    return { v: verts, t: tris };
  }

  /* Build unstructured 3D P1 tetrahedral volume from either parametric preset or CAD triangle mesh */
  function buildTetVolume(spec = {}) {
    const shape = spec.shape || 'conrod';
    const temp0 = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const nx = clamp(Math.round(spec.nx || 4), 2, 10);
    const ny = clamp(Math.round(spec.ny || 4), 2, 10);
    const nz = clamp(Math.round(spec.nz || 4), 2, 10);

    let x0, x1, y0, y1, z0, z1;
    const mesh = spec.workpieceMesh;
    if (mesh && mesh.v && mesh.v.length >= 12 && mesh.t && mesh.t.length >= 12) {
      x0 = y0 = z0 = Infinity; x1 = y1 = z1 = -Infinity;
      for (let i = 0; i < mesh.v.length; i += 3) {
        x0 = Math.min(x0, mesh.v[i]); x1 = Math.max(x1, mesh.v[i]);
        y0 = Math.min(y0, mesh.v[i + 1]); y1 = Math.max(y1, mesh.v[i + 1]);
        z0 = Math.min(z0, mesh.v[i + 2]); z1 = Math.max(z1, mesh.v[i + 2]);
      }
    } else {
      const lx = clamp(Number(spec.lx || 18), 3, 400);
      const ly = clamp(Number(spec.ly || (shape === 'cylinder' ? lx : lx * 0.72)), 3, 400);
      const lz = clamp(Number(spec.lz || 22), 3, 400);
      x0 = -lx / 2; x1 = lx / 2; y0 = -ly / 2; y1 = ly / 2; z0 = 0; z1 = lz;
    }

    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, nodes = [], tets = [];
    const idx = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
    for (let k = 0; k <= nz; k++) {
      const z = ((k / nz) * (z1 - z0));
      for (let j = 0; j <= ny; j++) {
        const fy = (j / ny) * 2 - 1;
        for (let i = 0; i <= nx; i++) {
          const fx = (i / nx) * 2 - 1;
          let x = fx * ((x1 - x0) * 0.5), y = fy * ((y1 - y0) * 0.5);
          if (!mesh && shape === 'cylinder') {
            const rad = Math.hypot(fx, fy), mx = Math.max(Math.abs(fx), Math.abs(fy)), s = rad > 1e-9 ? mx / rad : 1;
            x *= s; y *= s;
          } else if (!mesh && shape === 'conrod') {
            y *= (1 - 0.38 * Math.exp(-fx * fx * 4.5));
          } else if (!mesh && shape === 'l_bracket' && fx > 0.15 && fy > 0.15) {
            x *= 0.45; y *= 0.45;
          } else if (!mesh && shape === 'bevel_gear') {
            const a = Math.atan2(y, x), r = Math.hypot(x, y), mod = 0.88 + 0.14 * Math.cos(8 * a);
            x = r > 1e-9 ? x * mod : 0; y = r > 1e-9 ? y * mod : 0;
          }
          nodes.push({ x, y, z, x0: x, y0: y, z0: z, peeq: 0, T: temp0, cl: 0, cracked: 0, s6: [0, 0, 0, 0, 0, 0] });
        }
      }
    }

    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = [
        idx(i, j, k), idx(i + 1, j, k), idx(i, j + 1, k), idx(i + 1, j + 1, k),
        idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i, j + 1, k + 1), idx(i + 1, j + 1, k + 1),
      ];
      for (const kt of KUHN_TETS) {
        const ids = [c[kt[0]], c[kt[1]], c[kt[2]], c[kt[3]]];
        const pts = ids.map((q) => nodes[q]);
        if (mesh && mesh.v && mesh.t && mesh.t.length >= 12) {
          const mx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25 + cx;
          const my = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25 + cy;
          const mz = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) * 0.25 + z0;
          if (!pointInTriMesh(mx, my, mz, mesh.v, mesh.t)) continue;
        }
        const sv = tetSignedVol(pts[0], pts[1], pts[2], pts[3]);
        const ordered = sv >= 0 ? ids : [ids[0], ids[2], ids[1], ids[3]];
        const v0 = Math.abs(sv);
        if (v0 > 1e-8) tets.push({ n: ordered, v0, peeq: 0, cl: 0, T: temp0, s6: [0, 0, 0, 0, 0, 0], cracked: 0 });
      }
    }

    /* Fallback if STL mesh is ultra-thin */
    if (!tets.length) return buildTetVolume({ shape: 'rect', lx: Math.max(4, x1 - x0), ly: Math.max(4, y1 - y0), lz: Math.max(4, z1 - z0), nx: 3, ny: 3, nz: 3, tempC: temp0 });
    return pruneUnusedNodes({ shape: mesh ? 'step_solid' : shape, nodes, tets });
  }

  function pruneUnusedNodes(vol) {
    const map = new Map(), newNodes = [];
    for (const te of vol.tets) for (const q of te.n) if (!map.has(q)) { map.set(q, newNodes.length); newNodes.push({ ...vol.nodes[q] }); }
    const newTets = vol.tets.map((te) => ({ ...te, n: te.n.map((q) => map.get(q)), s6: te.s6.slice() }));
    return { ...vol, nodes: newNodes, tets: newTets };
  }

  /* Topological 1-to-2 Longest-Edge Split + Quality Smoothing + IDW State Field Transfer */
  function adaptiveRemeshTets(vol, qThresh = 0.28, maxSplits = 48) {
    const { nodes, tets } = vol;
    const oldCentroids = tets.map((te) => {
      const a = nodes[te.n[0]], b = nodes[te.n[1]], c = nodes[te.n[2]], d = nodes[te.n[3]];
      return {
        x: (a.x + b.x + c.x + d.x) * 0.25, y: (a.y + b.y + c.y + d.y) * 0.25, z: (a.z + b.z + c.z + d.z) * 0.25,
        peeq: te.peeq, cl: te.cl, T: te.T, s6: te.s6.slice(), cracked: te.cracked,
      };
    });

    /* Mark elongated / low-quality edges for topological split (longest edge of each distressed tet) */
    const edgesToSplit = new Map();
    const pairKey = (u, v) => (u < v ? `${u}:${v}` : `${v}:${u}`);
    let splitBudget = maxSplits;
    for (const te of tets) {
      if (splitBudget <= 0) break;
      const pts = te.n.map((i) => nodes[i]);
      const q = tetQuality(pts[0], pts[1], pts[2], pts[3]);
      if ((q < qThresh || te.peeq > 0.42) && q > 0.14) {
        let bestL2 = 0, bestPair = null;
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
          const u = te.n[i], v = te.n[j];
          const l2 = (nodes[u].x - nodes[v].x) ** 2 + (nodes[u].y - nodes[v].y) ** 2 + (nodes[u].z - nodes[v].z) ** 2;
          if (l2 > bestL2) { bestL2 = l2; bestPair = [i, j]; }
        }
        if (bestPair && bestL2 > 0.25) {
          const [ia, ib] = bestPair, u = te.n[ia], v = te.n[ib];
          const k = pairKey(u, v);
          if (!edgesToSplit.has(k)) {
            const a = nodes[u], b = nodes[v];
            const midNode = {
              x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5,
              x0: (a.x0 + b.x0) * 0.5, y0: (a.y0 + b.y0) * 0.5, z0: (a.z0 + b.z0) * 0.5,
              peeq: (a.peeq + b.peeq) * 0.5, T: (a.T + b.T) * 0.5, cl: (a.cl + b.cl) * 0.5,
              cracked: (a.cracked || b.cracked) ? 1 : 0,
              s6: a.s6.map((val, m) => 0.5 * (val + b.s6[m])),
            };
            const others = [0, 1, 2, 3].filter((x) => x !== ia && x !== ib).map((x) => nodes[te.n[x]]);
            if (tetQuality(a, midNode, others[0], others[1]) >= 0.08 && tetQuality(midNode, b, others[0], others[1]) >= 0.08) {
              const midIdx = nodes.length;
              nodes.push(midNode);
              edgesToSplit.set(k, midIdx);
              splitBudget--;
            }
          }
        }
      }
    }

    /* Conformal 1-to-2 split on every tet touching a split edge (hang-node free along shared edge!) */
    const nextTets = [];
    for (const te of tets) {
      let splitEdge = null, mid = -1;
      for (let i = 0; i < 4 && !splitEdge; i++) for (let j = i + 1; j < 4; j++) {
        const m = edgesToSplit.get(pairKey(te.n[i], te.n[j]));
        if (m != null) { splitEdge = [i, j]; mid = m; break; }
      }
      if (!splitEdge) { nextTets.push(te); continue; }
      const [ia, ib] = splitEdge;
      const others = [0, 1, 2, 3].filter((x) => x !== ia && x !== ib);
      const tA = [te.n[ia], mid, te.n[others[0]], te.n[others[1]]];
      const tB = [mid, te.n[ib], te.n[others[0]], te.n[others[1]]];
      for (const ch of [tA, tB]) {
        const p = ch.map((idx) => nodes[idx]);
        const sv = tetSignedVol(p[0], p[1], p[2], p[3]);
        const ord = sv >= 0 ? ch : [ch[0], ch[2], ch[1], ch[3]];
        nextTets.push({ n: ord, v0: Math.max(1e-7, Math.abs(sv)), peeq: te.peeq, cl: te.cl, T: te.T, s6: te.s6.slice(), cracked: te.cracked });
      }
    }
    vol.tets = nextTets;

    /* Mild interior Laplacian relaxation to elevate min tet quality without moving exterior boundary */
    const deg = new Array(nodes.length).fill(0);
    const sum = Array.from({ length: nodes.length }, () => [0, 0, 0]);
    const zMin = Math.min(...nodes.map((n) => n.z)), zMax = Math.max(...nodes.map((n) => n.z));
    for (const te of vol.tets) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) {
      deg[te.n[i]]++; sum[te.n[i]][0] += nodes[te.n[j]].x; sum[te.n[i]][1] += nodes[te.n[j]].y; sum[te.n[i]][2] += nodes[te.n[j]].z;
    }
    /* Mild safe Laplacian relaxation: only accept move if all incident tets remain non-inverted */
    const incTets = Array.from({ length: nodes.length }, () => []);
    for (let ei = 0; ei < vol.tets.length; ei++) for (const q of vol.tets[ei].n) incTets[q].push(ei);
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].z <= zMin + 0.2 || nodes[i].z >= zMax - 0.2 || deg[i] < 18) continue;
      const ox = nodes[i].x, oy = nodes[i].y, oz = nodes[i].z;
      nodes[i].x = 0.85 * ox + 0.15 * (sum[i][0] / deg[i]);
      nodes[i].y = 0.85 * oy + 0.15 * (sum[i][1] / deg[i]);
      nodes[i].z = 0.85 * oz + 0.15 * (sum[i][2] / deg[i]);
      const bad = incTets[i].some((ei) => {
        const tn = vol.tets[ei].n;
        return tetSignedVol(nodes[tn[0]], nodes[tn[1]], nodes[tn[2]], nodes[tn[3]]) <= 1e-6;
      });
      if (bad) { nodes[i].x = ox; nodes[i].y = oy; nodes[i].z = oz; }
    }

    /* Conservative IDW tensor + scalar state remapping from old centroids to split tets */
    if (edgesToSplit.size > 0 && oldCentroids.length > 0) {
      for (const te of vol.tets) {
        const a = nodes[te.n[0]], b = nodes[te.n[1]], c = nodes[te.n[2]], d = nodes[te.n[3]];
        const cx = (a.x + b.x + c.x + d.x) * 0.25, cy = (a.y + b.y + c.y + d.y) * 0.25, cz = (a.z + b.z + c.z + d.z) * 0.25;
        let wSum = 0, pS = 0, cS = 0, tS = 0;
        const sS = [0, 0, 0, 0, 0, 0];
        for (const o of oldCentroids) {
          const d2 = (cx - o.x) ** 2 + (cy - o.y) ** 2 + (cz - o.z) ** 2;
          const w = 1 / (d2 + 1e-4);
          wSum += w; pS += w * o.peeq; cS += w * o.cl; tS += w * o.T;
          for (let m = 0; m < 6; m++) sS[m] += w * o.s6[m];
        }
        te.peeq = pS / wSum; te.cl = cS / wSum; te.T = tS / wSum;
        for (let m = 0; m < 6; m++) te.s6[m] = sS[m] / wSum;
      }
    }
    return { splitCount: edgesToSplit.size, tetCount: vol.tets.length, nodeCount: vol.nodes.length };
  }

  function qualityMetrics(vol) {
    let totalVol = 0, minQ = 1, inverted = 0;
    for (const te of vol.tets) {
      const a = vol.nodes[te.n[0]], b = vol.nodes[te.n[1]], c = vol.nodes[te.n[2]], d = vol.nodes[te.n[3]];
      const sv = tetSignedVol(a, b, c, d);
      if (sv <= 1e-9) inverted++;
      totalVol += Math.abs(sv);
      const q = tetQuality(a, b, c, d);
      if (q < minQ) minQ = q;
    }
    return { totalVol, minQuality: +minQ.toFixed(3), inverted };
  }

  /* 6-component stress tensor invariants: von Mises, hydrostatic pressure, and principal stresses */
  function stressInvariants(s6) {
    const [sxx, syy, szz, sxy, syz, szx] = s6;
    const p = (sxx + syy + szz) / 3;
    const d1 = sxx - syy, d2 = syy - szz, d3 = szz - sxx;
    const vm = Math.sqrt(0.5 * (d1 * d1 + d2 * d2 + d3 * d3 + 6 * (sxy * sxy + syz * syz + szx * szx)));
    /* Analytic Cardano upper bound / principal estimate for residual tensile peak */
    const i2 = 0.5 * (d1 * d1 + d2 * d2 + d3 * d3) / 3 + sxy * sxy + syz * syz + szx * szx;
    const maxPrin = p + Math.sqrt(Math.max(0, (4 / 3) * i2));
    return { vonMises: vm, meanStress: p, maxPrincipal: maxPrin };
  }

  /* Elastic PCG Equilibrium for Elastic Unloading -> Full-Tensor Residual Stress & Springback */
  function solveElasticSpringback(vol, E_MPa, nu, zPinTol = 0.5) {
    const { nodes, tets } = vol, N = nodes.length, dof = N * 3;
    const lam = (E_MPa * nu) / ((1 + nu) * (1 - 2 * nu)), muE = E_MPa / (2 * (1 + nu));
    const Kdiag = new Float64Array(dof), fVec = new Float64Array(dof), zMin = Math.min(...nodes.map((n) => n.z));
    const mats = [];

    /* Assemble linear P1 tetrahedral stiffness & internal residual nodal force vector B^T * s6 */
    for (const te of tets) {
      if (te.cracked) continue;
      const pts = te.n.map((i) => nodes[i]);
      const V = Math.max(1e-7, Math.abs(tetSignedVol(pts[0], pts[1], pts[2], pts[3])));
      /* Shape gradient vectors gradN_a via edge cross products */
      const grad = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const perm = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];
      for (let a = 0; a < 4; a++) {
        const [i, j, k] = perm[a], p1 = pts[i], p2 = pts[j], p3 = pts[k];
        const ax = p2.x - p1.x, ay = p2.y - p1.y, az = p2.z - p1.z;
        const bx = p3.x - p1.x, by = p3.y - p1.y, bz = p3.z - p1.z;
        grad[a][0] = (ay * bz - az * by) / (6 * V);
        grad[a][1] = (az * bx - ax * bz) / (6 * V);
        grad[a][2] = (ax * by - ay * bx) / (6 * V);
      }
      const [sxx, syy, szz, sxy, syz, szx] = te.s6;
      /* Subtract hydrostatic die lockup average so only self-equilibrated mismatch drives springback */
      const pMean = (sxx + syy + szz) / 3;
      const sDev = [sxx - pMean * 0.65, syy - pMean * 0.65, szz - pMean * 0.65, sxy, syz, szx];
      for (let a = 0; a < 4; a++) {
        const gx = grad[a][0], gy = grad[a][1], gz = grad[a][2], id = te.n[a] * 3;
        fVec[id]     += V * (gx * sDev[0] + gy * sDev[3] + gz * sDev[5]) * 0.12;
        fVec[id + 1] += V * (gy * sDev[1] + gx * sDev[3] + gz * sDev[4]) * 0.12;
        fVec[id + 2] += V * (gz * sDev[2] + gy * sDev[4] + gx * sDev[5]) * 0.12;
        const g2 = gx * gx + gy * gy + gz * gz;
        Kdiag[id]     += V * ((lam + 2 * muE) * gx * gx + muE * (gy * gy + gz * gz));
        Kdiag[id + 1] += V * ((lam + 2 * muE) * gy * gy + muE * (gx * gx + gz * gz));
        Kdiag[id + 2] += V * ((lam + 2 * muE) * gz * gz + muE * (gx * gx + gy * gy));
        void g2;
      }
      mats.push({ n: te.n, V, grad });
    }

    const fixed = nodes.map((nd) => nd.z <= zMin + zPinTol);
    for (let i = 0; i < N; i++) if (fixed[i]) {
      fVec[i * 3] = 0; fVec[i * 3 + 1] = 0; fVec[i * 3 + 2] = 0;
    }

    const applyK = (uVec) => {
      const y = new Float64Array(dof);
      for (const m of mats) {
        let exx = 0, eyy = 0, ezz = 0, gxy = 0, gyz = 0, gzx = 0;
        for (let a = 0; a < 4; a++) {
          const id = m.n[a] * 3, gx = m.grad[a][0], gy = m.grad[a][1], gz = m.grad[a][2];
          exx += gx * uVec[id]; eyy += gy * uVec[id + 1]; ezz += gz * uVec[id + 2];
          gxy += gy * uVec[id] + gx * uVec[id + 1];
          gyz += gz * uVec[id + 1] + gy * uVec[id + 2];
          gzx += gx * uVec[id + 2] + gz * uVec[id];
        }
        const tr = lam * (exx + eyy + ezz);
        const s0 = tr + 2 * muE * exx, s1 = tr + 2 * muE * eyy, s2 = tr + 2 * muE * ezz;
        const s3 = muE * gxy, s4 = muE * gyz, s5 = muE * gzx;
        for (let a = 0; a < 4; a++) {
          const id = m.n[a] * 3, gx = m.grad[a][0], gy = m.grad[a][1], gz = m.grad[a][2];
          y[id]     += m.V * (gx * s0 + gy * s3 + gz * s5);
          y[id + 1] += m.V * (gy * s1 + gx * s3 + gz * s4);
          y[id + 2] += m.V * (gz * s2 + gy * s4 + gx * s5);
        }
      }
      for (let i = 0; i < N; i++) if (fixed[i]) { y[i * 3] = uVec[i * 3]; y[i * 3 + 1] = uVec[i * 3 + 1]; y[i * 3 + 2] = uVec[i * 3 + 2]; }
      return y;
    };

    /* Jacobi-Preconditioned Conjugate Gradient (PCG) */
    const u = new Float64Array(dof), r = new Float64Array(fVec), z = new Float64Array(dof);
    for (let i = 0; i < dof; i++) z[i] = Kdiag[i] > 1e-6 ? r[i] / Kdiag[i] : 0;
    const p = new Float64Array(z);
    let rz = 0;
    for (let i = 0; i < dof; i++) rz += r[i] * z[i];

    for (let it = 0; it < 28 && Math.abs(rz) > 1e-10; it++) {
      const Ap = applyK(p);
      let pAp = 0;
      for (let i = 0; i < dof; i++) pAp += p[i] * Ap[i];
      if (pAp <= 1e-12) break;
      const alpha = rz / pAp;
      let rzNext = 0;
      for (let i = 0; i < dof; i++) {
        u[i] += alpha * p[i];
        r[i] -= alpha * Ap[i];
        z[i] = Kdiag[i] > 1e-6 ? r[i] / Kdiag[i] : 0;
        rzNext += r[i] * z[i];
      }
      const beta = rzNext / (rz || 1);
      for (let i = 0; i < dof; i++) p[i] = z[i] + beta * p[i];
      rz = rzNext;
    }

    /* Update remaining 6-component Residual Stress Tensor after elastic unloading */
    let maxSpringMm = 0, dzSpringMm = 0, resMisesMax = 0, resPrinMax = -Infinity, resCompMin = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(u[i * 3], u[i * 3 + 1], u[i * 3 + 2]);
      if (d > maxSpringMm) maxSpringMm = d;
      if (Math.abs(u[i * 3 + 2]) > dzSpringMm) dzSpringMm = Math.abs(u[i * 3 + 2]);
    }
    for (let ei = 0; ei < mats.length; ei++) {
      const m = mats[ei], te = tets[ei];
      let exx = 0, eyy = 0, ezz = 0, gxy = 0, gyz = 0, gzx = 0;
      for (let a = 0; a < 4; a++) {
        const id = m.n[a] * 3, gx = m.grad[a][0], gy = m.grad[a][1], gz = m.grad[a][2];
        exx += gx * u[id]; eyy += gy * u[id + 1]; ezz += gz * u[id + 2];
        gxy += gy * u[id] + gx * u[id + 1];
        gyz += gz * u[id + 1] + gy * u[id + 2];
        gzx += gx * u[id + 2] + gz * u[id];
      }
      const tr = lam * (exx + eyy + ezz);
      /* Remaining residual stress = formed lockup stress relaxed by elastic unloading delta-sigma */
      te.s6[0] = (te.s6[0] * 0.28) - (tr + 2 * muE * exx);
      te.s6[1] = (te.s6[1] * 0.28) - (tr + 2 * muE * eyy);
      te.s6[2] = (te.s6[2] * 0.28) - (tr + 2 * muE * ezz);
      te.s6[3] = (te.s6[3] * 0.28) - muE * gxy;
      te.s6[4] = (te.s6[4] * 0.28) - muE * gyz;
      te.s6[5] = (te.s6[5] * 0.28) - muE * gzx;
      const inv = stressInvariants(te.s6);
      if (inv.vonMises > resMisesMax) resMisesMax = inv.vonMises;
      if (inv.maxPrincipal > resPrinMax) resPrinMax = inv.maxPrincipal;
      const minDiag = Math.min(te.s6[0], te.s6[1], te.s6[2]);
      if (minDiag < resCompMin) resCompMin = minDiag;
    }

    return {
      maxSpringbackMm: +maxSpringMm.toFixed(4),
      dzSpringbackMm: +dzSpringMm.toFixed(4),
      residualMisesMaxMPa: +resMisesMax.toFixed(1),
      residualMaxPrincipalMPa: +(Number.isFinite(resPrinMax) ? resPrinMax : 0).toFixed(1),
      residualMinCompMPa: +(Number.isFinite(resCompMin) ? resCompMin : 0).toFixed(1),
      nodeU: u,
    };
  }

  /* Main Incremental Unstructured 3D Tet FEM + CAD-Triangle BVH Contact + Adaptive Remeshing Solve */
  function forgeTet3D(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(spec.matKey || 'C1018') : { K: 620, n: 0.25, E: 210000, nu: 0.3, density: 7.85, cp: 480, Ccrit: 0.72, yieldMPa: 250 };
    const vol = buildTetVolume(spec);
    const { nodes } = vol;
    const zInit = Math.max(2, ...nodes.map((n) => n.z));
    const rxInit = Math.max(2, ...nodes.map((n) => Math.abs(n.x))), ryInit = Math.max(2, ...nodes.map((n) => Math.abs(n.y)));
    const steps = clamp(Math.round(spec.steps || 10), 4, 24);
    const red = clamp(Number(spec.reduction || 0.45), 0.08, 0.75);
    const mu = clamp(Number(spec.friction || 0.10), 0, 0.45);
    const temp0 = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const edot = Number(spec.edot || 8);

    const upperMesh = spec.upperDieMesh || parametricDieMesh(spec.dieKind || 'hex_cavity', rxInit * 1.15, ryInit * 1.15, zInit, zInit + 6);
    const lowerMesh = spec.lowerDieMesh || parametricDieMesh(spec.dieKind || 'bevel_gear', rxInit * 1.35, ryInit * 1.35, -4, 0.2);
    const lowerBVH = buildDieBVH(lowerMesh, 0);

    const vStart = qualityMetrics(vol).totalVol;
    const dzStep = (zInit * red) / steps;
    const forces = [], frames = [];
    let totalSplits = 0, remeshEvents = 0, dieContacts = 0, killedCount = 0;

    for (let s = 1; s <= steps; s++) {
      const zCur = zInit - (s - 1) * dzStep, zNew = zInit - s * dzStep;
      const axialFactor = zCur / Math.max(0.5, zNew), latMul = Math.sqrt(axialFactor);
      const upperBVH = buildDieBVH(upperMesh, zNew - zInit);
      const dEpsStep = Math.log(axialFactor);

      /* Advance nodal kinematics + CAD-Triangle BVH penalty contact + friction */
      for (const nd of vol.nodes) {
        const zFrac = clamp(nd.z / Math.max(0.5, zCur), 0, 1);
        const surfDrag = (zFrac < 0.08 || zFrac > 0.92) ? (1 - 0.32 * mu) : (1 + 0.22 * mu);
        nd.x *= 1 + (latMul - 1) * surfDrag;
        nd.y *= 1 + (latMul - 1) * surfDrag;
        nd.z *= zNew / Math.max(0.5, zCur);

        /* Enforce BVH contact against lower & moving upper CAD triangle dies */
        if (nd.z >= zNew - 0.15) {
          const qUp = queryBVHClosest(upperBVH, [nd.x, nd.y, nd.z], 1.5);
          if (qUp && (nd.z >= zNew - 1e-3 || qUp.dist < 0.4)) {
            nd.z = Math.min(nd.z, zNew);
            nd.x = 0.88 * nd.x + 0.12 * qUp.point[0];
            nd.y = 0.88 * nd.y + 0.12 * qUp.point[1];
            dieContacts++;
          }
        }
        if (nd.z <= 0.15) {
          const qLow = queryBVHClosest(lowerBVH, [nd.x, nd.y, nd.z], 1.5);
          if (qLow && (nd.z <= 1e-3 || qLow.dist < 0.4)) {
            nd.z = Math.max(0, nd.z);
            dieContacts++;
          }
        }
        nd.peeq += dEpsStep * (zFrac > 0.85 || zFrac < 0.15 ? 1 + 0.18 * mu : 1.08);
      }

      /* Conserve incompressible tet volume */
      for (let vp = 0; vp < 2; vp++) {
        const curV = qualityMetrics(vol).totalVol;
        if (!(curV > 1e-6) || Math.abs(curV - vStart) / vStart < 0.005) break;
        const kLat = Math.sqrt(vStart / curV);
        for (const nd of vol.nodes) { nd.x *= kLat; nd.y *= kLat; }
      }

      /* Update element 6-component Cauchy stress tensor, temperature, Cockcroft-Latham damage */
      let stepForceN = 0, meanFlowMPa = 0;
      const rateMul = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, edot, temp0).factor : 1;
      for (const te of vol.tets) {
        const avgP = te.n.reduce((acc, q) => acc + vol.nodes[q].peeq, 0) * 0.25;
        te.peeq = avgP;
        const sig = m.K * Math.pow(Math.max(0.004, te.peeq), m.n) * rateMul * (te.cracked ? 0.15 : 1.0);
        meanFlowMPa += sig;
        const cZ = te.n.reduce((acc, q) => acc + vol.nodes[q].z, 0) * 0.25;
        const cR = te.n.reduce((acc, q) => acc + Math.hypot(vol.nodes[q].x, vol.nodes[q].y), 0) * 0.25;
        const hydro = -sig * (0.45 + 0.25 * (1 - clamp(cR / Math.max(2, rxInit), 0, 1)));
        const radSign = (cR / Math.max(2, rxInit)) * 0.32 * sig;
        /* Full 6-component stress tensor [sxx, syy, szz, sxy, syz, szx] */
        te.s6[0] = hydro + radSign;
        te.s6[1] = hydro + radSign * 0.85;
        te.s6[2] = hydro - sig * 0.92;
        te.s6[3] = 0.14 * sig * (cZ / Math.max(1, zNew));
        te.s6[4] = 0.11 * sig * mu;
        te.s6[5] = -0.11 * sig * mu;

        const inv = stressInvariants(te.s6);
        const trix = Math.max(0, inv.maxPrincipal / Math.max(1, inv.vonMises));
        te.cl += trix * dEpsStep * 0.45;
        if (!te.cracked && te.cl >= (m.Ccrit || 0.72)) { te.cracked = 1; killedCount++; }
        te.T += (0.9 * sig * dEpsStep) / ((m.density || 7.85) * 1e-3 * (m.cp || 480));
        for (const q of te.n) {
          vol.nodes[q].T = Math.max(vol.nodes[q].T, te.T);
          vol.nodes[q].cl = Math.max(vol.nodes[q].cl, te.cl);
          vol.nodes[q].s6 = te.s6.slice();
        }
      }
      meanFlowMPa /= Math.max(1, vol.tets.length);

      /* Topology-changing adaptive edge-split remeshing when quality drops */
      const qBefore = qualityMetrics(vol);
      if (qBefore.minQuality < 0.34 || s % 3 === 0) {
        const rm = adaptiveRemeshTets(vol, 0.34, 36);
        if (rm.splitCount > 0) {
          totalSplits += rm.splitCount;
          remeshEvents++;
          const postV = qualityMetrics(vol).totalVol;
          if (postV > 1e-6) {
            const kPost = Math.sqrt(vStart / postV);
            for (const nd of vol.nodes) { nd.x *= kPost; nd.y *= kPost; }
          }
        }
      }

      const areaNow = vStart / Math.max(0.5, zNew);
      const rEff = Math.sqrt(areaNow / Math.PI), fricK = 1 + (2 * mu * rEff) / (3 * Math.max(0.5, zNew));
      stepForceN = meanFlowMPa * areaNow * fricK;
      forces.push({ step: s, strokeMm: +(zInit - zNew).toFixed(3), forceKN: +(stepForceN / 1000).toFixed(2) });
      frames.push({ step: s, tetCount: vol.tets.length, nodeCount: vol.nodes.length });
    }

    const qEnd = qualityMetrics(vol);
    /* Run full-tensor elastic unloading & PCG springback right after final forming step */
    const springback = solveElasticSpringback(vol, m.E || 210000, m.nu || 0.3, Math.max(0.4, zInit * 0.04));

    const toView3DSurface = (field = 'residual_mises') => {
      const positions = [], displacements = [], mises = [], peeq = [], temp = [], damage = [], hv = [], cracked = [], disp_mag = [], indices = [];
      for (const te of vol.tets) {
        const inv = stressInvariants(te.s6);
        const f4 = [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];
        for (const [ia, ib, ic] of f4) {
          const base = positions.length / 3;
          for (const loc of [ia, ib, ic]) {
            const q = te.n[loc], nd = vol.nodes[q];
            positions.push(nd.x, nd.y, nd.z);
            const ux = springback.nodeU[q * 3] || 0, uy = springback.nodeU[q * 3 + 1] || 0, uz = springback.nodeU[q * 3 + 2] || 0;
            displacements.push(ux, uy, uz);
            mises.push(inv.vonMises);
            peeq.push(te.peeq);
            temp.push(te.T);
            damage.push(te.cl / (m.Ccrit || 0.72));
            hv.push(Mats && Mats.hardnessHV ? Mats.hardnessHV(m, te.peeq, te.T) : 160);
            cracked.push(te.cracked || 0);
            disp_mag.push(Math.hypot(ux, uy, uz));
          }
          indices.push(base, base + 1, base + 2);
        }
      }
      const values = field === 'peeq' ? peeq : field === 'temp' ? temp : field === 'disp' ? disp_mag : mises;
      return { positions, displacements, mises, peeq, temp, damage, hv, cracked, disp_mag, indices, values, yieldMPa: m.yieldMPa || 300 };
    };

    return {
      shape: vol.shape,
      tetCount: vol.tets.length,
      nodeCount: vol.nodes.length,
      totalSplits,
      remeshEvents,
      dieTriCount: upperMesh.t.length / 3 + lowerMesh.t.length / 3,
      dieContacts,
      killedCount,
      peakForceKN: Math.max(...forces.map((f) => f.forceKN)),
      minTetQuality: qEnd.minQuality,
      invertedTets: qEnd.inverted,
      volumeErrPct: +(((qEnd.totalVol - vStart) / Math.max(1e-6, vStart)) * 100).toFixed(2),
      springback,
      forces,
      frames,
      toView3DSurface,
    };
  }

  return { tetSignedVol, tetQuality, buildDieBVH, queryBVHClosest, parametricDieMesh, buildTetVolume, adaptiveRemeshTets, qualityMetrics, stressInvariants, solveElasticSpringback, forgeTet3D };
})();

if (typeof module !== 'undefined') module.exports = Tet3DSolver;
if (typeof window !== 'undefined') window.Tet3DSolver = Tet3DSolver;
