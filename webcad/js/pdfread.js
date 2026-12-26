// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The vector contents of a PDF page as plain geometry: lines, real arcs and circles, free curves, filled areas and texts.
 *
 * CAD programs write circles in two ways: as four Bezier curves or as many short straight pieces. Both come back here as arcs, so that the
 * drawing can be dimensioned and edited. Everything is in millimetres on the paper, y upwards, with the page the right way up.
 *
 *   read(page, lib) -> { w, h, paths: [{ segs, closed, stroke, fill, width, dash, layer }], texts: [{ s, x, y, h, w, rot, color, layer }] }
 *   a segment is { k: 'line', a, b } | { k: 'arc', a, b, c, r, sweep } | { k: 'curve', a, b, pts }                                         */
'use strict';
const PdfRead = (() => {
  const P = (x, y) => ({ x, y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), TAU = 2 * Math.PI, MM = 25.4 / 72;
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const app = (m, x, y) => P(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
  const hex = (a) => (typeof a[0] === 'string' ? a[0].toLowerCase() : '#' + Array.from(a).slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''));
  const gray = (v) => hex([v * 255, v * 255, v * 255]);

  /* ---- arcs ---- */
  function circle3(a, b, c) {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)); if (Math.abs(d) < 1e-12) return null;
    const q = (p) => p.x * p.x + p.y * p.y, x = (q(a) * (b.y - c.y) + q(b) * (c.y - a.y) + q(c) * (a.y - b.y)) / d, y = (q(a) * (c.x - b.x) + q(b) * (a.x - c.x) + q(c) * (b.x - a.x)) / d;
    return { c: P(x, y), r: Math.hypot(a.x - x, a.y - y) };
  }
  const norm = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  /* an arc from a over m to b */
  function arcOver(a, m, b, k) { const an = (p) => Math.atan2(p.y - k.c.y, p.x - k.c.x), s = norm(an(m) - an(a)) + norm(an(b) - an(m)); return { k: 'arc', a, b, c: k.c, r: k.r, sweep: s }; }
  const bezAt = (p, t) => { const u = 1 - t, f = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return P(f[0] * p[0].x + f[1] * p[1].x + f[2] * p[2].x + f[3] * p[3].x, f[0] * p[0].y + f[1] * p[1].y + f[2] * p[2].y + f[3] * p[3].y); };
  function bezier(p) {
    const size = Math.max(...[1, 2, 3].map((i) => dist(p[0], p[i]))); if (size < 1e-6) return null;
    const off = (q) => { const d = dist(p[0], p[3]); return d < 1e-9 ? dist(q, p[0]) : Math.abs((p[3].x - p[0].x) * (q.y - p[0].y) - (p[3].y - p[0].y) * (q.x - p[0].x)) / d; };
    if (off(p[1]) < 1e-3 * size + 2e-4 && off(p[2]) < 1e-3 * size + 2e-4 && dist(p[0], p[3]) > size * 0.98) return { k: 'line', a: p[0], b: p[3] };
    const m = bezAt(p, 0.5), k = circle3(p[0], m, p[3]);
    if (k && k.r < 1e5 && [0.12, 0.25, 0.38, 0.62, 0.75, 0.88].every((t) => Math.abs(dist(bezAt(p, t), k.c) - k.r) < 1.5e-3 * k.r + 2e-3)) return arcOver(p[0], m, p[3], k);
    return { k: 'curve', a: p[0], b: p[3], pts: Array.from({ length: 13 }, (_, i) => (i === 0 ? p[0] : i === 12 ? p[3] : bezAt(p, i / 12))) };
  }
  /* neighbouring arcs of one circle become one arc */
  function joinArcs(segs) {
    const out = [];
    for (const s of segs) {
      const l = out[out.length - 1];
      if (l && l.k === 'arc' && s.k === 'arc' && dist(l.b, s.a) < 5e-3 && dist(l.c, s.c) < 0.01 + 4e-3 * s.r && Math.abs(l.r - s.r) < 0.01 + 4e-3 * s.r && Math.sign(l.sweep) === Math.sign(s.sweep) && Math.abs(l.sweep + s.sweep) < TAU + 0.05) {
        const w = Math.abs(l.sweep), v = Math.abs(s.sweep), t = w + v; Object.assign(l, { b: s.b, c: P((l.c.x * w + s.c.x * v) / t, (l.c.y * w + s.c.y * v) / t), r: (l.r * w + s.r * v) / t, sweep: l.sweep + s.sweep });
      } else out.push({ ...s });
    }
    return out;
  }
  /* a chain of many short straight pieces that lie on a circle: tol is how exactly the file gives its points */
  function curveLines(segs, tol) {
    const out = []; let i = 0;
    while (i < segs.length) {
      let j = i; while (j < segs.length && segs[j].k === 'line' && (j === i || dist(segs[j - 1].b, segs[j].a) < 1e-6)) j++;
      if (j === i) { out.push(segs[i++]); continue; }
      const p = [segs[i].a, ...segs.slice(i, j).map((s) => s.b)], n = p.length - 1, L = p.slice(1).map((q, m) => dist(q, p[m])), A = p.slice(1).map((q, m) => Math.atan2(q.y - p[m].y, q.x - p[m].x));
      let s = 0;
      while (s < n) {
        let e = s + 1, sum = 0;
        while (e < n) {
          const t = norm(A[e] - A[e - 1]); if (Math.abs(t) > 0.42 || (sum && Math.sign(t) !== Math.sign(sum) && Math.abs(t) > 2 * tol / Math.min(L[e], L[e - 1])) || L[e] > 2.2 * L[s] + 4 * tol || L[e] < L[s] / 2.6 - 4 * tol || Math.abs(sum + t) > TAU + 0.1) break; sum += t; e++;
          if (e - s >= 4) { const k = fitted(p.slice(s, e + 1)); if (!k || k.err > tol) { e--; sum -= t; break; } }
        }
        const k = e - s >= 4 && Math.abs(sum) > 0.12 ? fitted(p.slice(s, e + 1)) : null;
        if (k && k.err <= tol && k.r < 1e4) { const mid = p[s + ((e - s) >> 1)]; let arc = arcOver(p[s], mid, p[e], k); if (dist(p[s], p[e]) < 1e-6 + tol && e - s > 6) arc = { ...arc, sweep: Math.sign(sum) * TAU }; else if (Math.sign(arc.sweep) !== Math.sign(sum)) arc.sweep += Math.sign(sum) * TAU; out.push(arc); s = e; } else { out.push({ k: 'line', a: p[s], b: p[s + 1] }); s++; }
      }
      i = j;
    }
    return out;
  }
  function fitted(p) {
    const n = p.length, k0 = dist(p[0], p[n - 1]) < 1e-6 ? circle3(p[0], p[Math.floor(n / 3)], p[Math.floor(2 * n / 3)]) : circle3(p[0], p[n >> 1], p[n - 1]); if (!k0) return null;
    let { x, y } = k0.c, r = k0.r;       // least squares on the distances, a few steps
    for (let it = 0; it < 4; it++) {
      let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, m = 0;
      for (const q of p) { const D = Math.hypot(q.x - x, q.y - y) || 1e-12, u = (x - q.x) / D, v = (y - q.y) / D, w = r - D; a += u * u; b += u * v; c -= u; d += v * v; e -= v; f++; g += u * w; h += v * w; m -= w; }
      const det = a * (d * f - e * e) - b * (b * f - e * c) + c * (b * e - d * c); if (Math.abs(det) < 1e-9 * f) break;
      const dx = (g * (d * f - e * e) - b * (h * f - e * m) + c * (h * e - d * m)) / det, dy = (a * (h * f - m * e) - g * (b * f - e * c) + c * (b * m - h * c)) / det, dr = (a * (d * m - e * h) - b * (b * m - h * c) + g * (b * e - d * c)) / det;
      if (!Number.isFinite(dx + dy + dr) || Math.hypot(dx, dy) > r) break; x += dx; y += dy; r += dr;
    }
    return { c: P(x, y), r, err: Math.max(...p.map((q) => Math.abs(Math.hypot(q.x - x, q.y - y) - r))) };
  }

  /* ---- the page ---- */
  async function read(page, lib, o = {}) {
    const O = lib.OPS, ops = await page.getOperatorList(), vp = page.getViewport({ scale: 1 }), t = vp.transform, base = [t[0] * MM, -t[1] * MM, t[2] * MM, -t[3] * MM, t[4] * MM, (vp.height - t[5]) * MM];      // the viewer's turn of the page, y upwards
    const names = {}; try { const cfg = await o.pdf.getOptionalContentConfig(); for (const [id, g] of Object.entries(cfg.getGroups() || {})) names[id] = g.name; } catch (e) { /* no layers */ }
    const paths = []; let st = { m: base, stroke: '#000000', fill: '#000000', width: 1, dash: null }, path = [], from = null; const stack = [], marks = [], layer = () => marks.reduce((l, n) => n || l, null);
    const at = (x, y) => app(st.m, x, y), sub = () => path[path.length - 1], put = (s) => { const c = sub(); if (c && s) c.segs.push(s); };
    const line = (p) => { if (from && dist(from, p) > 1e-7) put({ k: 'line', a: from, b: p }); from = p; }, move = (p) => { path.push({ segs: [], start: p, closed: false }); from = p; };
    const close = () => { const c = sub(); if (c) { line(c.start); c.closed = true; } };
    const build = (list, v) => {
      let j = 0; const p = () => at(v[j++], v[j++]);
      for (const op of list) {
        if (op === O.moveTo) move(p()); else if (op === O.lineTo) { const q = p(); if (!sub()) move(q); else line(q); }
        else if (op === O.curveTo || op === O.curveTo2 || op === O.curveTo3) { const a = from, q = op === O.curveTo2 ? [a, a, p(), p()] : op === O.curveTo3 ? [a, p(), null, null] : [a, p(), p(), p()]; if (op === O.curveTo3) q[2] = q[3] = p(); if (a) { put(bezier(q)); from = q[3]; } }
        else if (op === O.closePath) close();
        else if (op === O.rectangle) { const x = v[j++], y = v[j++], w = v[j++], h = v[j++]; move(at(x, y)); line(at(x + w, y)); line(at(x + w, y + h)); line(at(x, y + h)); close(); }
      }
    };
    const emit = (stroke, fill) => {
      const k = Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2])), unit = Math.min(0.03, 0.75 * k + 2e-3);       // points are often whole numbers of a small unit
      for (const c of path) { if (!c.segs.length) continue; const segs = joinArcs(curveLines(c.segs, unit)); paths.push({ segs, closed: c.closed, stroke: stroke ? st.stroke : null, fill: fill ? st.fill : null, width: st.width * k, dash: st.dash && st.dash.length ? st.dash.map((d) => d * k) : null, layer: layer() }); }
      if (fill && path.length > 1) { const l = paths.slice(-path.filter((c) => c.segs.length).length); l.forEach((q) => { q.group = l[0]; }); }
      path = []; from = null;
    };
    for (let i = 0; i < ops.fnArray.length; i++) {
      const f = ops.fnArray[i], a = ops.argsArray[i];
      switch (f) {
        case O.save: stack.push({ ...st }); break;
        case O.restore: if (stack.length) st = stack.pop(); break;
        case O.transform: st.m = mul(st.m, a); break;
        case O.paintFormXObjectBegin: stack.push({ ...st }); if (a && a[0]) st.m = mul(st.m, a[0]); break;
        case O.paintFormXObjectEnd: if (stack.length) st = stack.pop(); break;
        case O.setLineWidth: st.width = a[0]; break;
        case O.setDash: st.dash = a[0]; break;
        case O.setGState: for (const [k, v] of a[0] || []) { if (k === 'LW') st.width = v; else if (k === 'D') st.dash = v[0]; } break;
        case O.setStrokeRGBColor: st.stroke = hex(a); break;
        case O.setFillRGBColor: st.fill = hex(a); break;
        case O.setStrokeGray: st.stroke = gray(a[0]); break;
        case O.setFillGray: st.fill = gray(a[0]); break;
        case O.beginMarkedContentProps: marks.push(a[0] === 'OC' && a[1] ? names[a[1].id] || null : null); break;
        case O.beginMarkedContent: marks.push(null); break;
        case O.endMarkedContent: marks.pop(); break;
        case O.constructPath: build(a[0], a[1]); break;
        case O.stroke: emit(true, false); break;
        case O.closeStroke: close(); emit(true, false); break;
        case O.fill: case O.eoFill: emit(false, true); break;
        case O.fillStroke: case O.eoFillStroke: emit(true, true); break;
        case O.closeFillStroke: case O.closeEOFillStroke: close(); emit(true, true); break;
        case O.endPath: path = []; from = null; break;
        default: break;
      }
    }
    const texts = [];
    for (const it of (await page.getTextContent()).items) {
      if (!it.str || !it.str.trim()) continue; const m = mul(base, it.transform), h = Math.hypot(m[2], m[3]);
      texts.push({ s: it.str, x: m[4], y: m[5], h: h || 2.5, w: it.width * MM, rot: Math.atan2(m[1], m[0]) });
    }
    return { w: vp.width * MM, h: vp.height * MM, paths, texts };
  }
  /* points along a segment, without the first one */
  function along(s, step = 0.12) { if (s.k === 'line') return [s.b]; if (s.k === 'curve') return s.pts.slice(1); const n = Math.max(2, Math.ceil(Math.abs(s.sweep) / step)), a0 = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x); return Array.from({ length: n }, (_, i) => (i === n - 1 ? s.b : P(s.c.x + s.r * Math.cos(a0 + s.sweep * (i + 1) / n), s.c.y + s.r * Math.sin(a0 + s.sweep * (i + 1) / n)))); }
  const outline = (p, step) => (p.segs.length ? [p.segs[0].a, ...p.segs.flatMap((s) => along(s, step))] : []);
  /* a stroked path as drawing objects: line, circle, arc, or a polyline with its bulges */
  function ents(p) {
    const s = p.segs, whole = (q) => q.k === 'arc' && Math.abs(Math.abs(q.sweep) - TAU) < 0.02;
    if (s.length === 1 && s[0].k === 'line') return [{ type: 'line', x1: s[0].a.x, y1: s[0].a.y, x2: s[0].b.x, y2: s[0].b.y }];
    if (s.length === 1 && whole(s[0])) return [{ type: 'circle', cx: s[0].c.x, cy: s[0].c.y, r: s[0].r }];
    if (s.length === 1 && s[0].k === 'arc') { const q = s[0], an = (v) => Math.atan2(v.y - q.c.y, v.x - q.c.x), [u, v] = q.sweep > 0 ? [q.a, q.b] : [q.b, q.a]; return [{ type: 'arc', cx: q.c.x, cy: q.c.y, r: q.r, a1: an(u), a2: an(v) }]; }
    const out = []; let run = [];
    const flush = () => { if (!run.length) return; const pts = [run[0].a], b = []; for (const q of run) { if (q.k === 'curve') for (const v of q.pts.slice(1)) { b.push(0); pts.push(v); } else { b.push(q.k === 'arc' ? Math.tan(q.sweep / 4) : 0); pts.push(q.b); } } const shut = run.length === s.length && (p.closed || dist(pts[0], pts[pts.length - 1]) < 1e-6) && pts.length > 2; if (shut && dist(pts[0], pts[pts.length - 1]) < 1e-6) pts.pop(); else b.push(0); out.push({ type: 'pline', closed: shut, pts, ...(b.some((v) => v) ? { bulges: b } : {}) }); run = []; };
    for (const q of s) { if (whole(q)) { flush(); out.push(...ents({ segs: [q] })); } else run.push(q); } flush(); return out;
  }
  /* the outlines of each filled area together: an area with holes is drawn as several outlines */
  const grouped = (paths) => { const m = new Map(); for (const p of paths) { const g = p.group || p; if (m.has(g)) m.get(g).push(p); else m.set(g, [p]); } return m; };
  return { grouped, read, along, outline, ents, circle3, norm };
})();
if (typeof window !== 'undefined') window.PdfRead = PdfRead;
if (typeof module !== 'undefined') module.exports = PdfRead;
