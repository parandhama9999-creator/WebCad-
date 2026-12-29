// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* New mesh while a stage of Forming Studio is being pressed (2D, axisymmetric). When the elements have become too long or too skew, the
 * outline of the formed part is taken, filled with new elements of even shape, and pressing goes on. Every new element gets the plastic
 * strain of the place where it lies, so it is as hard as the metal was there. Stress is not carried over: the metal is loaded again
 * over a stretch of the stroke that was already solved with the old mesh, and that stretch is thrown away.
 * Pure (webcad/tests/fea-remesh.test.js); solve(text) -> answer of the desktop app. */
'use strict';

const FeaRemesh = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Deck = load('FeaDeck', './fea-deck.js'), View = load('FeaView', './fea-view.js');
  const LIMIT = { skew: 30, rounds: 8 };      // an angle at least this many degrees from 0 and 180; most new meshes in one stage

  /* worst element of a time step: side ratio, smallest distance of an angle from 0 or 180 degrees, turned inside out */
  function quality(mesh, nodes) {
    const at = new Map(nodes.map((n) => [n.id, [n.x + n.ux, n.y + n.uy]])); let aspect = 1, angle = 90, inverted = 0;
    for (const e of mesh.elements) {
      const p = e.n.map((i) => at.get(i)), L = p.map((q, i) => Math.hypot(p[(i + 1) % 4][0] - q[0], p[(i + 1) % 4][1] - q[1]));
      aspect = Math.max(aspect, (Math.max(L[0], L[2]) + 1e-12) / Math.max(1e-9, Math.min(L[1], L[3])), (Math.max(L[1], L[3]) + 1e-12) / Math.max(1e-9, Math.min(L[0], L[2])));
      for (let i = 0; i < 4; i++) { const a = p[(i + 3) % 4], b = p[i], c = p[(i + 1) % 4], u = [c[0] - b[0], c[1] - b[1]], v = [a[0] - b[0], a[1] - b[1]], w = (Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI; if (w <= 0) inverted++; angle = Math.min(angle, w, 180 - w); }
    }
    return { aspect, angle, inverted };
  }
  const good = (q) => q.inverted === 0 && q.angle >= LIMIT.skew;

  /* outline as four sides (each from the axis outwards or upwards), with the corners where the metal leaves the dies */
  function sides(mesh, nodes) {
    const at = new Map(nodes.map((n) => [n.id, [n.x + n.ux, n.y + n.uy]])), pts = (ids) => ids.map((i) => at.get(i)), low = pts(mesh.bottomNodes), top = pts(mesh.topNodes), out = pts(mesh.outerNodes);
    const z0 = Math.min(...low.map((p) => p[1])), z1 = Math.max(...top.map((p) => p[1])), tol = 2e-3 * (z1 - z0); let a = 0, b = out.length - 1;
    while (a + 1 < b && out[a + 1][1] <= z0 + tol && out[a + 1][0] > out[a][0]) a++;      // side metal that has rolled over onto the die
    while (b - 1 > a && out[b - 1][1] >= z1 - tol && out[b - 1][0] > out[b][0]) b--;
    const flat = (l, z) => l.map((p) => [Math.max(0, p[0]), z]);
    return { z0, z1, bottom: flat([...low, ...out.slice(1, a + 1)], z0), top: flat([...top, ...out.slice(b, -1).reverse()], z1), side: out.slice(a, b + 1).map((p, i, l) => (i === 0 ? [p[0], z0] : i === l.length - 1 ? [p[0], z1] : p)), axis: [[0, z0], [0, z1]] };
  }
  /* place at the share t (0..1) of the length of a line */
  function along(l) {
    const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    return (t) => { const w = t * s[s.length - 1]; let i = 1; while (i < s.length - 1 && s[i] < w) i++; const d = s[i] - s[i - 1], k = d > 0 ? (w - s[i - 1]) / d : 0; return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k]; };
  }
  /* new elements between the four sides, as even as the shape allows; keeps the numbering of axisymMesh */
  function fill(S, target) {
    const H = S.z1 - S.z0, R = Math.max(...S.bottom.map((p) => p[0]), ...S.top.map((p) => p[0])), size = Math.sqrt((R * H) / target), nr = Math.max(5, Math.min(40, Math.round(R / size))), nz = Math.max(4, Math.min(40, Math.round(H / size)));
    const B = along(S.bottom), T = along(S.top), A = along(S.axis), O = along(S.side), c = [B(0), B(1), T(0), T(1)], m = Deck.axisymMesh({ d0: 2 * R, l0: H, nr, nz });
    for (let j = 0; j <= m.nz; j++) for (let i = 0; i <= m.nr; i++) {
      const u = i / m.nr, v = j / m.nz, n = m.nodes[j * (m.nr + 1) + i], b = B(u), t = T(u), a = A(v), o = O(v);
      [n.r, n.z] = [0, 1].map((k) => (1 - v) * b[k] + v * t[k] + (1 - u) * a[k] + u * o[k] - ((1 - u) * (1 - v) * c[0][k] + u * (1 - v) * c[1][k] + (1 - u) * v * c[2][k] + u * v * c[3][k]));
      if (i === 0) n.r = 0; if (j === 0) n.z = S.z0; if (j === m.nz) n.z = S.z1;
    }
    return { ...m, r0: R, l0: H };
  }
  const area = (mesh) => mesh.elements.reduce((s, e) => { const p = e.n.map((i) => mesh.nodes[i - 1]); let a = 0, w = 0; for (let i = 0; i < 4; i++) { const q = p[i], r = p[(i + 1) % 4], x = q.r * r.z - r.r * q.z; a += x; w += (q.r + r.r) * x; } return s + (Math.PI * w) / 3; }, 0);      // volume of the ring body

  /* values of the old mesh at a place; just outside of it (the outline is made of straight pieces) the nearest place inside counts */
  function pick(m, f, r, z) {
    const s = View.sample(m, f, r, z); if (s) return s;
    let best = null; for (const t of m.frames[f].tris || m.tris) for (let k = 0; k < 3; k++) {
      const N = m.frames[f].nodes, a = N[t[k]], b = N[t[(k + 1) % 3]], A = [a.x + a.ux, a.y + a.uy], B = [b.x + b.ux, b.y + b.uy], d = [B[0] - A[0], B[1] - A[1]], q = Math.max(0, Math.min(1, ((r - A[0]) * d[0] + (z - A[1]) * d[1]) / Math.max(1e-12, d[0] ** 2 + d[1] ** 2))), w = Math.hypot(A[0] + q * d[0] - r, A[1] + q * d[1] - z);
      if (!best || w < best.w) { const mix = (n) => a[n] + (b[n] - a[n]) * q; best = { w, x: mix('x'), y: mix('y'), ux: mix('ux'), uy: mix('uy'), mises: mix('mises'), peeq: mix('peeq') }; }
    }
    return best;
  }

  /* params of buildAxisymDeck -> one result with all time steps. say(text): line for the log.
   * A new mesh starts from an earlier, still good step: the first part of its run only builds up stress and friction again and is not
   * used (the load would be up to 15 % too low there). The steps of the old mesh count as far as they are good, then those of the new. */
  async function run(params, solve, say = () => {}) {
    const total = params.l0 * params.reduction, target = { coarse: 60, medium: 140, fine: 280 }[params.meshDensity] || 60, all = { frames: [], tris: [] }, forces = [], log = { remeshed: 0, aspect: 1, angle: 90, volume: [], runIn: [], ms: 0, good: false };
    let mesh = Deck.axisymMesh(params), base = 0, strain = null, start = null, from = 0, used = 0, res = null; const v0 = area(mesh);
    for (let round = 0; ; round++) {
      const left = total - from, at = (t) => (from + t * left) / total; let r = null, failed = null;
      try { r = await solve(Deck.buildAxisymDeck({ ...params, mesh, peeqEl: strain, strokeMm: left, frameEvery: 2 })); } catch (e) { if (!round || /cancel/i.test(String(e))) throw e; failed = e; }
      if (failed) { say(`The new mesh could not be pressed further: ${String(failed).split('\n')[0].slice(0, 160)}`); break; }
      res = r; log.ms += r.elapsed_ms || 0;
      const m = View.model(r, mesh.nodes.length), far = 3 * params.l0; m.frames = m.frames.filter((f) => f.nodes.every((n) => Math.abs(n.ux) < far && Math.abs(n.uy) < far));      // a solver that broke down: the last pictures have no usable numbers
      if (!m.frames.length) { if (!round) return { plain: r }; say('CalculiX broke down after the new mesh.'); break; }
      if (!round && (!m.tris.length || m.frames[0].nodes.length !== mesh.nodes.length)) return { plain: r };      // nothing to look at
      const reach = Math.min(1, (r.forces || []).reduce((x, p) => Math.max(x, p.time || 0), 0)), Q = m.frames.map((f) => quality(mesh, f.nodes)); let k = 0;
      while (k + 1 < Q.length && good(Q[k + 1])) k++;
      /* back to the metal as it was before the first press: place and strain at the start of this round are added */
      const whole = m.frames.map((f) => ({ time: at(f.time), tris: m.tris, nodes: f.nodes.map((n, i) => { const s = start && start[i]; return s ? { ...n, x: s.x, y: s.y, ux: n.x + n.ux - s.x, uy: base + n.y + n.uy - s.y, peeq: n.peeq + s.peeq } : n; }) }));
      const ended = k === Q.length - 1 && reach > 0.999, goodTo = at(m.frames[k].time);
      /* the earlier step for the next mesh: the part at least 1.5 times as high as now; never the first half of this round's own way */
      const high = (j) => params.l0 - total * whole[j].time; let j = k; if (!ended) { while (j > 0 && high(j) < 1.5 * high(k)) j--; while (j < k && m.frames[j].time < 0.5 * m.frames[k].time) j++; }
      const stop = ended || goodTo <= used + 0.004 || whole[j].time * total <= from + 0.004 * total || round >= LIMIT.rounds, upTo = stop ? at(reach) : goodTo;
      const keep = (t) => t > used + 1e-9 && t <= upTo + 1e-9; all.frames.push(...whole.filter((f) => keep(f.time))); for (const p of r.forces || []) if (keep(at(p.time))) forces.push({ time: at(p.time), force_kn: p.force_kn });
      const q = Q[k]; log.aspect = Math.max(log.aspect, q.aspect); log.angle = Math.min(log.angle, (stop ? Q[Q.length - 1] : q).angle); used = Math.max(used, upTo);
      if (stop) { log.good = ended; break; }
      const src = { frames: [whole[j]], tris: m.tris }, S = sides(mesh, m.frames[j].nodes), next = fill(S, target), up = base, lost = area(next) / v0;
      for (const n of next.nodes) n.r /= Math.sqrt(lost);      // the straight sides of the new elements cut off a little metal: given back in the radius
      next.r0 /= Math.sqrt(lost);
      start = next.nodes.map((n) => pick(src, 0, n.r, n.z + up));
      strain = next.elements.map((e) => { const c = e.n.map((i) => next.nodes[i - 1]); return Math.max(0, pick(src, 0, c.reduce((x, n) => x + n.r, 0) / 4, c.reduce((x, n) => x + n.z, 0) / 4 + up).peeq); });
      base += S.z0; for (const n of next.nodes) n.z -= S.z0;      // CalculiX finds the first touch only when the die lies at height 0
      mesh = next; from = whole[j].time * total; log.remeshed++; log.volume.push(lost - 1); log.runIn.push([whole[j].time, goodTo]);
      say(`New mesh ${log.remeshed}: the old one was good up to ${(100 * goodTo).toFixed(0)}% of the stroke (smallest angle ${q.angle.toFixed(0)}°, side ratio ${q.aspect.toFixed(1)}). ${mesh.elements.length} new elements, started from ${(100 * whole[j].time).toFixed(0)}%; volume off by ${(100 * (lost - 1)).toFixed(2)}%, corrected.`);
    }
    all.tris = all.frames[all.frames.length - 1].tris; log.mesh = mesh;
    const end = all.frames[all.frames.length - 1].nodes, max = (f) => end.reduce((x, n) => Math.max(x, f(n)), 0);
    return { model: all, forces, reached: used, log, res: { ...res, forces, frames: [], elapsed_ms: log.ms, max_mises: max((n) => n.mises), max_peeq: max((n) => n.peeq), max_disp: max((n) => Math.hypot(n.ux, n.uy)) } };
  }

  return { LIMIT, quality, good, sides, fill, volume: area, pick, run };
})();

if (typeof module !== 'undefined') module.exports = FeaRemesh;
if (typeof window !== 'undefined') window.FeaRemesh = FeaRemesh;
