// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Editing the outline of a hatch.
 *   split()    cuts a hatch along the objects that cross it and tells which part a point lies in (TRIM)
 *   grips()    corners, edges, arcs and circles of the outline that can be dragged; actions() adds, removes and bends
 *   link()     remembers the objects a hatch was made from; sync() lets the hatch follow them when they change
 * The outline of a hatch is e.loops: polygons, a curve is many short edges. */
'use strict';
const HatchEdit = (() => {
  const P = (x, y) => ({ x, y }), len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), copy = (l) => l.map((p) => P(p.x, p.y));
  const extent = (loops) => { const b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }; for (const l of loops) for (const p of l) { b.x1 = Math.min(b.x1, p.x); b.y1 = Math.min(b.y1, p.y); b.x2 = Math.max(b.x2, p.x); b.y2 = Math.max(b.y2, p.y); } return b; };
  const sizeOf = (b) => Math.max(b.x2 - b.x1, b.y2 - b.y1);
  const inside = (p, loops) => { let n = false; for (const l of loops) if (G.pointInPoly(p, l)) n = !n; return n; };

  /* ================= cutting ================= */
  /* The hatch and everything that crosses it as one net of edges. faceAt(p) is the smallest closed area around a point */
  function net(loops, prims) {
    const box = extent(loops), size = sizeOf(box); if (!(size > 0)) return null; const tol = 1e-7 * (size + Math.abs(box.x1) * 1e-3 + Math.abs(box.y1) * 1e-3), segs = [];      // [a, b, radius of the arc it comes from, is it the hatch]
    for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if (len(a, b) > tol) segs.push([a, b, 0, true]); }
    const own = segs.length, far = (a, b) => Math.max(a.x, b.x) < box.x1 - tol || Math.min(a.x, b.x) > box.x2 + tol || Math.max(a.y, b.y) < box.y1 - tol || Math.min(a.y, b.y) > box.y2 + tol;
    for (const pr of prims) {
      if (pr.k === 'seg') { if (len(pr.a, pr.b) > tol && !far(pr.a, pr.b)) segs.push([pr.a, pr.b, 0, false]); continue; } if (pr.k !== 'circ' && pr.k !== 'arc') continue;
      const span = pr.k === 'circ' ? G.TAU : G.arcSpan(pr.a1, pr.a2), a1 = pr.k === 'circ' ? 0 : pr.a1, n = Math.max(6, Math.ceil(span / G.TAU * 144)); for (let i = 0; i < n; i++) { const a = G.polar(pr.c, a1 + span * i / n, pr.r), b = G.polar(pr.c, a1 + span * (i + 1) / n, pr.r); if (len(a, b) > tol && !far(a, b)) segs.push([a, b, pr.r, false]); }
      if (segs.length > 20000) return null;
    }
    if (segs.length > 20000 || segs.length === own) return segs.length === own ? { alone: true } : null;
    /* where they meet, also where one ends on the other or runs along it */
    const cuts = segs.map(() => [0, 1]), low = segs.map(([a, b]) => Math.min(a.x, b.x)), high = segs.map(([a, b]) => Math.max(a.x, b.x)), order = segs.map((_, i) => i).sort((i, j) => low[i] - low[j]);
    const on = (p, i) => { const [a, b] = segs[i], t = G.projT(p, a, b); if (t > 0 && t < 1 && len(p, G.lerp(a, b, t)) < 2 * tol) cuts[i].push(t); };
    for (let m = 0; m < order.length; m++) for (let n = m + 1; n < order.length; n++) {
      const i = order[m], j = order[n]; if (low[j] > high[i] + 2 * tol) break; const [a, b] = segs[i], [c, d] = segs[j]; if (Math.min(a.y, b.y) > Math.max(c.y, d.y) + 2 * tol || Math.min(c.y, d.y) > Math.max(a.y, b.y) + 2 * tol) continue;
      on(c, i); on(d, i); on(a, j); on(b, j); const r = G.llInt(a, b, c, d); if (r && r.t > 0 && r.t < 1 && r.u > 0 && r.u < 1) { cuts[i].push(r.t); cuts[j].push(r.u); }
    }
    /* points closer than the tolerance are one point */
    const nodes = [], cells = new Map(), g = 4 * tol, nodeOf = (p) => { const x = Math.floor(p.x / g), y = Math.floor(p.y / g); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const k of cells.get(`${x + i},${y + j}`) || []) if (len(nodes[k].p, p) < g) return k; const k = nodes.length, c = `${x},${y}`; nodes.push({ p, out: [] }); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(k); return k; };
    const he = [], seen = new Map(); segs.forEach(([a, b, r, hatch], i) => { const t = cuts[i].sort((x, y) => x - y), ids = t.map((v) => nodeOf(v === 0 ? a : v === 1 ? b : G.lerp(a, b, v))); for (let k = 0; k + 1 < ids.length; k++) { const u = ids[k], v = ids[k + 1]; if (u === v) continue; const key = u < v ? `${u}-${v}` : `${v}-${u}`, old = seen.get(key); if (old !== undefined) { he[old].r = he[old ^ 1].r = Math.max(he[old].r, r); if (hatch) he[old].hatch = he[old ^ 1].hatch = true; continue; } seen.set(key, he.length); for (const [f, e] of [[u, v], [v, u]]) { nodes[f].out.push(he.length); he.push({ from: f, to: e, ang: G.angle(nodes[f].p, nodes[e].p), r, hatch, ring: -1 }); } } });
    const turn = (h, ok) => { const back = G.normAng(he[h].ang + Math.PI); let best = -1, w = Infinity; for (const o of nodes[he[h].to].out) { if (ok && !ok(o)) continue; let d = G.normAng(back - he[o].ang); if (d < 1e-12) d = G.TAU; if (d < w) { w = d; best = o; } } return best; };
    const rings = []; for (let s = 0; s < he.length; s++) { if (he[s].ring >= 0) continue; const edges = []; let h = s, n = 0; do { he[h].ring = rings.length; edges.push(h); h = turn(h); } while (h !== s && h >= 0 && ++n < 1e6); const pts = edges.map((q) => nodes[he[q].from].p); rings.push({ edges, pts, area: G.polyArea(pts), box: extent([pts]) }); }
    const areas = rings.filter((r) => r.area > tol * tol), faceAt = (p) => { let best = null; for (const r of areas) if ((!best || r.area < best.area) && p.x >= r.box.x1 && p.x <= r.box.x2 && p.y >= r.box.y1 && p.y <= r.box.y2 && G.pointInPoly(p, r.pts)) best = r; return best; };
    const beside = (h) => { const a = nodes[he[h].from].p, b = nodes[he[h].to].p, l = len(a, b), e = Math.min(10 * tol, 0.01 * l); return P((a.x + b.x) / 2 - (b.y - a.y) / l * e, (a.y + b.y) / 2 + (b.x - a.x) / l * e); }, longest = (r) => r.edges.reduce((m, h) => (len(nodes[he[h].from].p, nodes[he[h].to].p) > len(nodes[he[m].from].p, nodes[he[m].to].p) ? h : m));
    /* the area to the left of every edge; what stands free in an area lies in that area */
    for (const r of rings) r.face = areas.includes(r) ? r : faceAt(beside(longest(r))); for (const r of areas) { const q = beside(longest(r)); r.full = inside(q, loops); const R = Math.max(...r.edges.map((h) => he[h].r)), way = r.edges.reduce((s, h) => s + len(nodes[he[h].from].p, nodes[he[h].to].p), 0); r.thin = R > 0 && 2 * r.area / way < 0.004 * R; }      // thin: between the hatch and the arc it was drawn from
    const left = (h) => rings[he[h].ring].face, full = (f) => !!f && f.full;
    const outline = (has) => { const ok = (h) => has(left(h)) && !has(left(h ^ 1)), used = new Set(), out = []; for (let s = 0; s < he.length; s++) { if (used.has(s) || !ok(s)) continue; const l = []; let h = s, n = 0; do { used.add(h); l.push(nodes[he[h].from].p); h = turn(h, (o) => ok(o) && (o === s || !used.has(o))); } while (h !== s && h >= 0 && ++n < 1e6); const c = straight(l, tol); if (c.length > 2 && Math.abs(G.polyArea(c)) > tol * size) out.push(c); } return out; };
    return { faceAt, full, areas, outline, near: (f) => { const s = new Set(); for (let h = 0; h < he.length; h++) if (left(h) === f) { const o = left(h ^ 1); if (o && o !== f) s.add(o); } return s; } };
  }
  /* without the points in the middle of straight edges */
  function straight(l, tol) { const out = []; for (let i = 0; i < l.length; i++) { const a = out.length ? out[out.length - 1] : l[(i + l.length - 1) % l.length], b = l[i], c = l[(i + 1) % l.length], t = G.projT(b, a, c); if (t > 0 && t < 1 && len(b, G.lerp(a, c, t)) < 2 * tol) continue; out.push(P(b.x, b.y)); } return out; }
  /* { cut, rest }: the outlines of the part around the point and of what is left. null: nothing crosses the hatch there. whole: nothing is left */
  function split(N, p) {
    if (!N) return null; if (N.alone) return { whole: true }; const f = N.faceAt(p); if (!N.full(f)) return null; const gone = new Set([f]); for (let l = [f]; l.length;) { const n = []; for (const q of l) for (const o of N.near(q)) if (o.thin && o.full && !gone.has(o)) { gone.add(o); n.push(o); } l = n; }
    if (!N.areas.some((r) => r.full && !r.thin && !gone.has(r))) return { whole: true };
    return { cut: N.outline((r) => gone.has(r)), rest: N.outline((r) => N.full(r) && !gone.has(r) && !(r.thin && [...N.near(r)].every((o) => !o.full || gone.has(o)))) };
  }

  /* ================= the outline as edges and curves ================= */
  const BEND = 16 * Math.PI / 180, kept = new WeakMap();
  /* one loop as a chain: { k: 'line' | 'arc' | 'curve', pts } from corner to corner, or one { k: 'circle' } */
  function chain(loop) {
    if (kept.has(loop)) return kept.get(loop); const l = loop.filter((p, i) => len(p, loop[(i + 1) % loop.length]) > 1e-12), n = l.length, at = (i) => l[(i + n) % n]; if (n < 3) { kept.set(loop, null); return null; }
    const w = l.map((_, i) => { const a = G.angle(at(i - 1), at(i)), b = G.angle(at(i), at(i + 1)); let d = b - a; while (d > Math.PI) d -= G.TAU; while (d < -Math.PI) d += G.TAU; return d; }), L = l.map((p, i) => len(p, at(i + 1)));
    const smooth = (i) => { const a = Math.abs(w[(i + n) % n]), p = L[(i - 1 + n) % n], q = L[(i + n) % n]; return a > 0.003 && a < BEND && Math.max(p, q) < 1.7 * Math.min(p, q); };      // a point in the middle of a curve
    const join = l.map((_, i) => smooth(i) && (smooth(i - 1) || smooth(i + 1))), first = join.indexOf(false); let out;
    if (first < 0) { const b = extent([l]), c = P((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2), r = l.map((p) => len(p, c)), R = Math.max(...r); if (R - Math.min(...r) < 0.004 * R) out = [{ k: 'circle', c, r: R, pts: copy(l) }]; else { const q = [0, 1, 2, 3].map((i) => Math.round(i * n / 4)); out = q.map((s, i) => ({ k: 'curve', pts: Array.from({ length: (i < 3 ? q[i + 1] : n) - s + 1 }, (_, j) => P(at(s + j).x, at(s + j).y)) })); } }
    else { out = []; for (let i = 0; i < n;) { const pts = [at(first + i)]; do { i++; pts.push(at(first + i)); } while (i < n && join[(first + i) % n]); out.push({ k: pts.length > 2 ? (round(pts) ? 'arc' : 'curve') : 'line', pts: copy(pts) }); } }
    kept.set(loop, out); return out;
  }
  const circle3 = (a, b, c) => { const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)); if (Math.abs(d) < 1e-9 * (len(a, c) ** 2 + 1e-12)) return null; const s = (p) => p.x * p.x + p.y * p.y, o = P((s(a) * (b.y - c.y) + s(b) * (c.y - a.y) + s(c) * (a.y - b.y)) / d, (s(a) * (c.x - b.x) + s(b) * (a.x - c.x) + s(c) * (b.x - a.x)) / d); return { c: o, r: len(o, a) }; };
  const round = (l) => { const q = circle3(l[0], l[l.length >> 1], l[l.length - 1]); return !!q && l.every((p) => Math.abs(len(p, q.c) - q.r) < 0.003 * q.r); };
  const middle = (s) => { if (s.pts.length === 2) return G.mid(s.pts[0], s.pts[1]); const n = s.pts.length - 1; return n % 2 ? G.mid(s.pts[n >> 1], s.pts[(n >> 1) + 1]) : s.pts[n / 2]; };
  /* the arc from a over m to b, in short edges */
  function arcOver(a, m, b) { const q = circle3(a, m, b); if (!q || q.r > 1e4 * len(a, b)) return [P(a.x, a.y), P(b.x, b.y)]; const w0 = G.angle(q.c, a), ccw = G.cross(G.sub(m, a), G.sub(b, a)) > 0, span = ccw ? G.normAng(G.angle(q.c, b) - w0) : -G.normAng(w0 - G.angle(q.c, b)), n = Math.max(6, Math.ceil(Math.abs(span) / G.TAU * 144)); return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? P(a.x, a.y) : i === n ? P(b.x, b.y) : G.polar(q.c, w0 + span * i / n, q.r))); }
  /* a curve between two new ends: turned and scaled with them */
  function between(l, a, b) { if (l.length === 2) return [a, b]; const u = l[0], v = l[l.length - 1], d = P(v.x - u.x, v.y - u.y), e = P(b.x - a.x, b.y - a.y), q = d.x * d.x + d.y * d.y; if (q < 1e-18) return l; const c = (e.x * d.x + e.y * d.y) / q, s = (e.y * d.x - e.x * d.y) / q; return l.map((p, i) => (i === 0 ? P(a.x, a.y) : i === l.length - 1 ? P(b.x, b.y) : P(a.x + c * (p.x - u.x) - s * (p.y - u.y), a.y + s * (p.x - u.x) + c * (p.y - u.y)))); }
  const loopOf = (ch) => (ch[0].k === 'circle' ? copy(ch[0].pts) : ch.flatMap((s) => copy(s.pts.slice(0, -1))));
  /* the chain after its corners were moved: at is a map from the number of a corner to its new place */
  const moved = (ch, at) => ch.map((s, i) => { const a = at.get(i), b = at.get((i + 1) % ch.length); return a || b ? { ...s, pts: between(s.pts, a || s.pts[0], b || s.pts[s.pts.length - 1]) } : s; });

  /* the grips in the order of their numbers: { loop, i, kind: 'corner' | 'edge' | 'radius', x, y } */
  function places(e) {
    const c = kept.get(e.loops); if (c) return c; const corners = [], edges = []; e.loops.forEach((l, loop) => { const ch = chain(l); if (!ch) return; if (ch[0].k === 'circle') { for (let i = 0; i < 4; i++) { const p = G.polar(ch[0].c, i * Math.PI / 2, ch[0].r); edges.push({ loop, i, kind: 'radius', x: p.x, y: p.y }); } return; } ch.forEach((s, i) => { corners.push({ loop, i, kind: 'corner', x: s.pts[0].x, y: s.pts[0].y }); const m = middle(s); edges.push({ loop, i, kind: 'edge', x: m.x, y: m.y }); }); });
    const out = corners.length + edges.length <= 160 ? [...corners, ...edges] : corners.length <= 300 ? corners : []; kept.set(e.loops, out); return out;
  }
  const put = (t, e, loop, ch) => { t.loops = e.loops.map((l, i) => (i === loop ? loopOf(ch) : copy(l))); };
  function drag(t, e, g, p) {
    const ch = chain(e.loops[g.loop]), s = ch[g.i]; p = P(p.x, p.y);
    if (g.kind === 'radius') { const k = Math.max(1e-6, len(ch[0].c, p)) / ch[0].r, c = ch[0].c; put(t, e, g.loop, [{ ...ch[0], pts: ch[0].pts.map((q) => P(c.x + (q.x - c.x) * k, c.y + (q.y - c.y) * k)) }]); return; }
    if (g.kind === 'corner') { put(t, e, g.loop, moved(ch, new Map([[g.i, p]]))); return; }
    const a = s.pts[0], b = s.pts[s.pts.length - 1], d = P(p.x - g.x, p.y - g.y);
    if (s.k === 'line') { const at = new Map([[g.i, P(a.x + d.x, a.y + d.y)], [(g.i + 1) % ch.length, P(b.x + d.x, b.y + d.y)]]); put(t, e, g.loop, moved(ch, at)); return; }
    const n = s.pts.length - 1, pts = s.k === 'arc' ? arcOver(a, p, b) : s.pts.map((q, i) => { const w = 4 * (i / n) * (1 - i / n); return P(q.x + d.x * w, q.y + d.y * w); }); put(t, e, g.loop, ch.map((q, i) => (i === g.i ? { ...q, pts } : q)));
  }
  const grips = (e) => places(e).map((g) => ({ x: g.x, y: g.y, ...(g.kind === 'corner' ? {} : { shape: 'diamond' }), move: (t, p) => drag(t, e, g, p) }));
  /* what the menu of a grip offers besides stretching; gi counts from the first grip after the one in the middle */
  function actions(e, gi) {
    const g = places(e)[gi]; if (!g || g.kind === 'radius') return []; const ch = chain(e.loops[g.loop]), n = ch.length, s = ch[g.i], made = (c) => { const t = Ent.clone(e); put(t, e, g.loop, c); return t; }, swap = (...l) => made(ch.flatMap((q, i) => (i === g.i ? l : [q])));
    if (g.kind === 'corner') { const prev = ch[(g.i + n - 1) % n], rest = ch.filter((q) => q !== s && q !== prev), one = { k: 'line', pts: [prev.pts[0], s.pts[s.pts.length - 1]] }; const all = [one, ...Array.from({ length: n - 2 }, (_, i) => ch[(g.i + 1 + i) % n])]; return rest.length + 1 >= 2 && loopOf(all).length > 2 ? [{ label: 'Remove Vertex', make: () => made(all) }] : []; }
    const a = s.pts[0], b = s.pts[s.pts.length - 1], h = s.pts.length >> 1;
    if (s.k === 'line') { const m = middle(s), d = P(b.x - a.x, b.y - a.y), out = G.polyArea(e.loops[g.loop]) > 0 ? 1 : -1; return [{ label: 'Add Vertex', make: () => swap({ k: 'line', pts: [a, m] }, { k: 'line', pts: [m, b] }) }, { label: 'Convert to Arc', make: () => swap({ k: 'arc', pts: arcOver(a, P(m.x + d.y * 0.2 * out, m.y - d.x * 0.2 * out), b) }) }]; }
    return [{ label: 'Add Vertex', make: () => swap({ k: 'line', pts: [a, s.pts[h]] }, { k: 'line', pts: [s.pts[h], b] }) }, ...(n > 2 ? [{ label: 'Convert to Line', make: () => swap({ k: 'line', pts: [a, b] }) }] : [])];
  }

  /* ================= following the objects of the boundary ================= */
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }, flat = (e) => !Ent.hasPlane(e), LOOKS = new Set(['id', 'layer', 'color', 'trueColor', 'lt', 'lw', 'ltScale', 'transp', 'group']);
  const sign = (l) => hash(l.map((e) => JSON.stringify(e, (k, v) => (LOOKS.has(k) ? undefined : typeof v === 'number' ? +v.toPrecision(12) : v))).join()), signLoops = (l) => hash(l.map((q) => q.map((p) => `${+p.x.toPrecision(12)},${+p.y.toPrecision(12)}`).join()).join(';'));
  const areaOf = (loops) => loops.reduce((s, l) => s + Math.abs(G.polyArea(l)), 0), same = (a, b) => { if (!a || a.length !== b.length) return false; const p = extent(a), q = extent(b), t = 0.003 * sizeOf(q); return ['x1', 'y1', 'x2', 'y2'].every((k) => Math.abs(p[k] - q[k]) < t) && Math.abs(areaOf(a) - areaOf(b)) < 0.004 * areaOf(b); };
  /* does the object draw one of the edges? */
  function draws(e, loops, tol) {
    let prims; try { prims = Ent.geomPrims(e); } catch (x) { return false; }
    return prims.some((pr) => loops.some((l) => l.some((a, i) => { const b = l[(i + 1) % l.length]; if (len(a, b) < 4 * tol) return false; if (pr.k === 'seg') return G.distPtSeg(a, pr.a, pr.b) < tol && G.distPtSeg(b, pr.a, pr.b) < tol; const on = (p) => Math.abs(len(p, pr.c) - pr.r) < tol && (pr.k === 'circ' || G.distPtArc(p, pr.c, pr.r, pr.a1, pr.a2) < tol); return on(a) && on(b) && len(a, b) < 0.6 * pr.r; })));
  }
  const again = (list, seed) => { const r = Commands.findBoundary({}, seed, { ents: list, ignoreViewRect: true }); return r && r.loops ? r.loops : null; };
  /* groups: [{ loops, seed }] for a point that was clicked, [{ loops, ids }] for objects that were chosen. The link for the hatch, or null */
  function link(groups, ents) {
    const out = {}, pts = []; let n = 0; const all = ents.filter((e) => e.type !== 'hatch' && e.type !== 'vport'), by = new Map(all.map((e) => [e.id, e]));
    for (const [g, q] of groups.entries()) {
      let ids = q.ids; if (ids) { if (ids.some((id) => !by.has(id) || !flat(by.get(id)))) return null; pts.push(null); }
      else { const b = extent(q.loops), tol = 1e-6 * sizeOf(b) + 1e-9 * (Math.abs(b.x1) + Math.abs(b.y1)), l = all.filter((e) => { let k; try { k = Ent.bbox(e); } catch (x) { return false; } return k && k.x1 <= b.x2 + tol && k.x2 >= b.x1 - tol && k.y1 <= b.y2 + tol && k.y2 >= b.y1 - tol && draws(e, q.loops, tol); }); if (!l.length || l.length > 400 || l.some((e) => !flat(e)) || !same(again(l, q.seed), q.loops)) return null; ids = l.map((e) => e.id); pts.push(P(q.seed.x, q.seed.y)); }
      for (const id of ids) out[`b${n++}`] = { id, g };
    }
    if (!n) return null; out.seed = { p: pts }; const loops = groups.flatMap((q) => q.loops); out.sig = { s: sign(sources(out, by)), l: signLoops(loops) }; return out;
  }
  const refs = (a) => Object.entries(a).filter(([k, q]) => /^b\d+$/.test(k) && q).map(([, q]) => q), sources = (a, by) => refs(a).map((q) => by.get(q.id));
  function rebuild(h, by, stretched) {
    const a = h.assoc, l = refs(a), out = [], pts = [];
    for (const [g, s] of (a.seed.p || []).entries()) {
      const mine = l.filter((q) => q.g === g).map((q) => by.get(q.id)); if (!s) { const c = mine.map((e) => Ent.closedPolygon(e)); if (!c.length || c.some((q) => !q)) return null; out.push(...c); pts.push(null); continue; }
      let r = again(mine, s), at = s; if (!r && stretched) { const o = extent(h.loops), tries = [];
        /* the point that was clicked is outside now: another one where the hatch was, the nearest first; then the same place in the stretched boundary */
        for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) { const q = P(o.x1 + (o.x2 - o.x1) * i / 8, o.y1 + (o.y2 - o.y1) * j / 8); if (inside(q, h.loops)) tries.push(q); } tries.sort((u, v) => len(u, s) - len(v, s)); const b = extent(mine.map((e) => { const k = Ent.bbox(e); return [P(k.x1, k.y1), P(k.x2, k.y2)]; })), f = (v, p, q, u, w) => u + (w - u) * (q - p > 1e-12 ? (v - p) / (q - p) : 0.5); at = P(f(s.x, o.x1, o.x2, b.x1, b.x2), f(s.y, o.y1, o.y2, b.y1, b.y2)); for (const q of [...tries, at]) { r = again(mine, q); if (r) { at = q; break; } } } if (!r) return null; out.push(...r); pts.push(at);
    }
    return out.length ? { loops: out, pts } : null;
  }
  /* Brings the hatches up to date after a change. A hatch whose own outline was changed, or whose boundary is no longer closed, stands on its own from then on */
  function sync(list) {
    let by = null; const done = [];
    for (let j = 0; j < list.length; j++) {
      const h = list[j]; if (!h || h.type !== 'hatch' || !h.assoc) continue; by = by || new Map(list.map((e) => [e.id, e])); const a = h.assoc, src = sources(a, by); if (src.length && src.some((e) => !e)) continue;      // a part of the boundary was erased: the hatch stays as it is
      const s = sign(src), l = signLoops(h.loops); if (a.sig && a.sig.s === s && a.sig.l === l) continue; const own = !a.sig || a.sig.l !== l; let r = null; try { r = src.length && a.seed && flat(h) && src.every(flat) ? rebuild(h, by, true) : null; } catch (x) { r = null; }
      const { assoc, ...rest } = h; let next = rest; if (r && (!own || same(r.loops, h.loops))) { const loops = own || same(r.loops, h.loops) && signLoops(r.loops) === l ? h.loops : r.loops; next = { ...rest, loops, assoc: { ...a, seed: { p: r.pts }, sig: { s, l: signLoops(loops) } } }; }
      /* a copy: it belongs to the copies of the boundary, if they were copied with it */
      else if (own && a.seed && a.seed.p && a.seed.p.length === 1 && a.seed.p[0] && flat(h) && done.length < 300) { let t = null; try { t = link([{ loops: h.loops, seed: a.seed.p[0] }], list); } catch (x) { t = null; } if (t) next = { ...rest, assoc: t }; }
      list[j] = next; done.push(h.id);
    }
    return done;
  }
  return { net, split, chain, places, grips, actions, link, sync, extent, inside };
})();
if (typeof module !== 'undefined') module.exports = HatchEdit;
