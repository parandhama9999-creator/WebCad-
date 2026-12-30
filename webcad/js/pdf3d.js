// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PDFTO3D: a drawing in a PDF becomes an editable 2D drawing and a 3D solid in one step.
 *
 *   sort()     tells apart what stands on the page: frame and title block, dimensions, centre lines, hidden lines, hatching, outlines
 *   views()    groups the outlines into views and finds the scale of each from its dimensions
 *   turned()   reads the half section of a turned part, with its bores, and gives every step the size that is written on the drawing
 *   build()    makes the exact solids
 *
 * The written sizes count, not the drawn ones: many drawings are reused with other numbers. What could not be read is said, never guessed at
 * in silence. Everything up to build() is plain arithmetic on the output of PdfRead and is tested without the app. */
'use strict';
const Pdf3D = (() => {
  const Read = typeof PdfRead !== 'undefined' ? PdfRead : require('./pdfread.js'), True = { hole: (...a) => (typeof TrueSize !== 'undefined' ? TrueSize : require('./truesize.js')).hole(...a) };
  const P = (x, y) => ({ x, y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), TAU = 2 * Math.PI;
  const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };
  const boxOf = (l) => { const b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }; for (const s of l) for (const q of s.box) { b.x1 = Math.min(b.x1, q.x); b.y1 = Math.min(b.y1, q.y); b.x2 = Math.max(b.x2, q.x); b.y2 = Math.max(b.y2, q.y); } return b; };
  const has = (b, p, m = 0) => p.x >= b.x1 - m && p.x <= b.x2 + m && p.y >= b.y1 - m && p.y <= b.y2 + m;
  const meet = (a, b, m = 0) => a.x1 <= b.x2 + m && b.x1 <= a.x2 + m && a.y1 <= b.y2 + m && b.y1 <= a.y2 + m;
  /* the corners of a piece, with the points where an arc stands out */
  function corners(s) {
    if (s.k === 'line') return [s.a, s.b]; if (s.k === 'curve') return s.pts;
    const a0 = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), out = [s.a, s.b];
    for (let i = 0; i < 4; i++) { const w = i * Math.PI / 2, d = s.sweep > 0 ? ((w - a0) % TAU + TAU) % TAU : ((a0 - w) % TAU + TAU) % TAU; if (d <= Math.abs(s.sweep) + 1e-9) out.push(P(s.c.x + s.r * Math.cos(w), s.c.y + s.r * Math.sin(w))); } return out;
  }
  const flat = (s) => s.k === 'line' && Math.abs(s.a.y - s.b.y) < 0.02, upright = (s) => s.k === 'line' && Math.abs(s.a.x - s.b.x) < 0.02, whole = (s) => s.k === 'arc' && Math.abs(s.sweep) > TAU - 0.03;
  const angle = (s) => ((Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) % Math.PI) + Math.PI) % Math.PI;
  const off = (s, q) => { const l = dist(s.a, s.b) || 1; return Math.abs((s.b.x - s.a.x) * (q.y - s.a.y) - (s.b.y - s.a.y) * (q.x - s.a.x)) / l; };
  /* how far a point is from a piece */
  function away(s, q) {
    if (s.k === 'arc') { const d = Math.abs(dist(q, s.c) - s.r), a0 = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), w = Math.atan2(q.y - s.c.y, q.x - s.c.x), t = s.sweep > 0 ? ((w - a0) % TAU + TAU) % TAU : ((a0 - w) % TAU + TAU) % TAU; return t <= Math.abs(s.sweep) + 1e-6 ? d : Math.min(dist(q, s.a), dist(q, s.b)); }
    if (s.k === 'curve') return Math.min(...s.pts.slice(1).map((p, i) => away({ k: 'line', a: s.pts[i], b: p }, q)));
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((q.x - s.a.x) * dx + (q.y - s.a.y) * dy) / l)) : 0; return Math.hypot(q.x - s.a.x - dx * t, q.y - s.a.y - dy * t);
  }

  /* ================= what stands on the page ================= */
  /* the number that a dimension text says */
  function sizeOf(s) {
    /* across flats or across corners, in front of the number or behind it */
    const w = s.trim().match(/^(A\s?[\/.]?\s?[FC])\b\.?\s*[=:]?\s*(?=[\d.(])|^(A\s?[\/.]?\s?[FC])(?=\d)/i) || s.trim().match(/\d[^A-Za-z]*\s*\b(A\s?[\/.]\s?[FC]|A[FC])\b\.?\s*$/); if (w) { const u = w[1] || w[2], o = sizeOf(w[0].startsWith(u) ? s.trim().slice(w[0].length) : s.trim().slice(0, s.trim().lastIndexOf(u))); return o && { ...o, kind: 'len', across: /f$/i.test(u) ? 'flats' : 'corners', text: s.trim() }; }
    const t = s.replace(/,(?=\d)/g, '.').replace(/%%c/gi, 'Ø').replace(/[⌀ø∅]/g, 'Ø').trim(), m = t.match(/^(?:(\d+)\s*[xX×]\s*)?(SØ|SR|Ø|R|M|□|CR|C)?\s*\(?(\d*\.?\d+)\)?/); if (!m) return null;
    const rest = t.slice(m[0].length); if (!m[2] && /^(st|nd|rd|th)\b/i.test(rest) || /^\s*[/\-:]\s*\w/.test(rest) || /^[A-Za-z]{3,}(?<!max|min|ref|typ|thru|dia|deg)/i.test(rest.trim()) && !/^\s*(max|min|ref|typ|thru|dia|deg|mm|nom|x)/i.test(rest) || /^\s*(bi|double)?[\s-]*hex/i.test(rest)) return null;
    if (!(+m[3] > 0)) return null;
    const many = t.match(/^(\d+)[xX×]\s+(\d+(?:\.\d+)?)\s*°\s*$/); if (many) return { v: +many[2], n: +many[1], kind: 'ang', text: t };      // six times 60 degrees, not a chamfer
    const ch = t.match(/^(?:\d+\s*[xX×]\s*)?C?(\d*\.?\d+)\s*[xX×]\s*(\d+(?:\.\d+)?)\s*°/); if (ch) return { v: +ch[1], ang: +ch[2], n: 1, kind: 'cham', text: t };
    return { v: +m[3], n: m[1] ? +m[1] : 1, kind: m[2] === 'Ø' || m[2] === 'SØ' || /^\s*dia/i.test(rest) ? 'dia' : /R$/.test(m[2] || '') ? 'rad' : /^\s*(°|deg)/i.test(rest) ? 'ang' : 'len', loose: /(?<![a-z])(max|min|ref)/i.test(rest) || /^\(/.test(t), text: t };
  }
  function sort(page) {
    const segs = [], arrows = [], solid = [];
    for (const p of page.paths) {
      const own = p.segs.filter((s) => s.k !== 'line' || dist(s.a, s.b) > 1e-6);
      if (p.fill) {      // large slim arrows: a small part that was plotted to fill the paper
        const v = own.every((s) => s.k === 'line') ? own.map((s) => s.a) : []; if (v.length === 4 && dist(v[0], v[3]) < 0.02) v.pop();
        const L = v.length === 3 ? [dist(v[1], v[2]), dist(v[2], v[0]), dist(v[0], v[1])] : null, i = L ? L.indexOf(Math.min(...L)) : -1;      // the tip stands opposite the shortest side
        if (L && Math.max(...L) > 0.6 && Math.max(...L) < 18 && L[i] < (Math.max(...L) < 9 ? 0.75 : 0.45) * Math.max(...L) && Math.abs(L[(i + 1) % 3] - L[(i + 2) % 3]) < 0.12 * Math.max(...L)) { const m = P((v[(i + 1) % 3].x + v[(i + 2) % 3].x) / 2, (v[(i + 1) % 3].y + v[(i + 2) % 3].y) / 2), l = dist(m, v[i]); arrows.push({ loop: v, color: p.fill, tip: v[i], end: m, d: P((v[i].x - m.x) / l, (v[i].y - m.y) / l), l }); }
        else solid.push(p); if (!p.stroke || L) continue; if (p.stroke === p.fill && p.width < 0.05) continue;
      }
      if (p.stroke) for (const s of own) segs.push({ ...s, box: corners(s), cls: `${p.stroke}|${(Math.round(p.width * 20) / 20).toFixed(2)}|${p.layer || ''}`, dash: p.dash, color: p.stroke, width: p.width, layer: p.layer, path: p, role: '' });
    }
    /* a piece hardly longer than the rounding of the coordinates is a corner: what ends there ends at one point */
    const tiny = segs.filter((t) => t.k === 'line' && !t.dash && dist(t.a, t.b) < 0.04), same = (q, p) => Math.abs(q.x - p.x) < 0.004 && Math.abs(q.y - p.y) < 0.004; for (const t of tiny.length < 400 ? tiny : []) {
      const near = segs.filter((s) => s !== t && s.role !== 'twice' && (s.k !== 'line' || dist(s.a, s.b) > 0.2) && s.box.some((q) => dist(q, t.a) < 0.05)), ends = (q) => near.filter((s) => same(s.a, q) || same(s.b, q)), d = dist(t.a, t.b), square = (l) => l.some((s) => s.k === 'line' && Math.abs((s.b.x - s.a.x) * (t.b.x - t.a.x) + (s.b.y - s.a.y) * (t.b.y - t.a.y)) < 0.1 * d * dist(s.a, s.b)), [A, B] = [ends(t.a), ends(t.b)]; if (!A.length || !B.length) continue;
      const keep = square(B) && !square(A) ? 'b' : 'a', to = t[keep], from = t[keep === 'a' ? 'b' : 'a']; t.role = 'twice'; for (const s of near) for (const e of ['a', 'b']) if (same(s[e], from)) { s[e] = to; s.box = corners(s); }      // a line square to the short piece must not become crooked
    }
    /* the same piece drawn twice counts once */
    const seen = new Set(), key = (q) => `${Math.round(q.x * 50)},${Math.round(q.y * 50)}`; for (const s of segs) { if (s.role) continue; const k = [s.k, ...[key(s.a), key(s.b)].sort(), s.k === 'arc' ? key(s.c) + Math.sign(s.sweep) * (key(s.a) < key(s.b) ? 1 : -1) : ''].join(';'); if (seen.has(k)) s.role = 'twice'; else seen.add(k); }
    const free = () => segs.filter((s) => !s.role), texts = page.texts.map((t) => ({ ...t, mid: P(t.x + Math.cos(t.rot) * t.w / 2 - Math.sin(t.rot) * t.h * 0.35, t.y + Math.sin(t.rot) * t.w / 2 + Math.cos(t.rot) * t.h * 0.35), size: sizeOf(t.s) }));
    sheet(page, segs, texts, arrows);
    controls(free(), arrows, texts); dashes(free()); const dims = dimensions(free, arrows, texts); hatching(free());
    /* the tracer knows its hatching: strokes that lie a little crooked are not found by their angle */
    { const l = segs.filter((s) => s.role === 'hatch' && s.pitch), m = l.length ? median(l.map((s) => s.pitch)) : 1.5; for (const s of segs) if (!s.role && s.path.hatch && s.k === 'line' && !flat(s) && !upright(s)) { s.role = 'hatch'; s.pitch = m; } }
    /* the dimension lines may have a colour or a width of their own. Then another one draws the part: the arrows stand level with its corners */
    const kinds = new Map(); for (const s of segs) if (s.role !== 'sheet' && s.role !== 'twice' && !s.dash) { if (!kinds.has(s.cls)) kinds.set(s.cls, { n: 0, dim: 0, x: [], y: [] }); const k = kinds.get(s.cls); k.n++; if (s.role === 'dim') k.dim++; else if (s.role !== 'hatch') for (const q of s.box) { k.x.push(q.x); k.y.push(q.y); } }
    const lin = dims.filter((d) => d.q), level = (k) => lin.filter((d) => { const ax = Math.abs(d.p.y - d.q.y) < 0.05 ? 'x' : Math.abs(d.p.x - d.q.x) < 0.05 ? 'y' : null; return ax && [d.p, d.q].every((e) => k[ax].some((v) => Math.abs(v - e[ax]) < 0.1)); }).length;
    const plain = [...kinds.values()].filter((k) => !k.dim && k.n > 2).map(level), sure = lin.length > 1 && Math.max(0, ...plain) >= 0.5 * lin.length;
    if (sure) for (const s of free()) if (!s.dash && kinds.get(s.cls).dim) s.role = 'dim';
    for (const s of free()) s.role = s.dash ? (s.dash.length > 2 ? 'center' : 'hidden') : 'line';
    fuse(segs);
    return { w: page.w, h: page.h, segs, arrows, texts, dims, solid };
  }
  /* A straight edge that was written in many short pieces, end to end, is one edge again. First the ends that are the same point, so that crumbs of a
   * few hundredths of a millimetre (the edge of a round body seen from the side) are put together too, then the ends that only lie close to each other.
   * Every point on the way has to lie on the straight line: a curve in fine steps stays a curve */
  function fuse(segs) {
    for (const grid of [1e4, 25]) {
      const l = segs.filter((s) => s.role === 'line' && s.k === 'line'), key = (q) => `${Math.round(q.x * grid)},${Math.round(q.y * grid)}`, at = new Map(); for (const s of segs) if (s.role === 'line' && !whole(s)) for (const q of [s.a, s.b]) { const k = key(q); if (!at.has(k)) at.set(k, []); at.get(k).push(s); }
      for (const s of l) {
        if (s.role !== 'line') continue; for (const end of ['b', 'a']) for (;;) {
          const n = at.get(key(s[end])) || [], t = n.length === 2 ? n.find((q) => q !== s) : null; if (!t || t.k !== 'line' || t.role !== 'line' || t.cls !== s.cls) break;
          const far = key(t.a) === key(s[end]) ? t.b : t.a, fix = end === 'b' ? s.a : s.b, via = [...(s.via || []), s[end], ...(t.via || [])]; if ((s[end].x - fix.x) * (far.x - s[end].x) + (s[end].y - fix.y) * (far.y - s[end].y) <= 0 || via.some((q) => off({ a: fix, b: far }, q) > 0.012)) break;
          t.role = 'part'; const k = at.get(key(far)); if (k) k.splice(k.indexOf(t), 1, s); s[end] = far; s.via = via; s.box = [s.a, s.b];
        }
      }
    }
    for (const s of segs) delete s.via;
  }
  /* border, title block and tables: what hangs together with the long lines along the edge of the page */
  function sheet(page, segs, texts, arrows = []) {
    const near = (s) => { const b = boxOf([s]), m = 0.13; return (flat(s) && (b.y2 < page.h * m || b.y1 > page.h * (1 - m)) && b.x2 - b.x1 > page.w * 0.35) || (upright(s) && (b.x2 < page.w * m || b.x1 > page.w * (1 - m)) && b.y2 - b.y1 > page.h * 0.35); };
    const straight = segs.filter((s) => (flat(s) || upright(s)) && !s.dash), group = straight.filter(near); if (!group.length) return;
    const inGroup = new Set(group), touches = (s, t) => away(t, s.a) < 0.12 || away(t, s.b) < 0.12 || away(s, t.a) < 0.12 || away(s, t.b) < 0.12;
    for (let i = 0; i < group.length; i++) for (const s of straight) if (!inGroup.has(s) && meet(boxOf([s]), boxOf([group[i]]), 0.12) && touches(s, group[i])) { inGroup.add(s); group.push(s); }
    const parts = []; for (const s of group) { const hit = parts.filter((g) => g.some((t) => meet(boxOf([s]), boxOf([t]), 0.12) && touches(s, t))), g = [s, ...hit.flat()]; for (const h of hit) parts.splice(parts.indexOf(h), 1); parts.push(g); }
    for (const g of parts) { const b = boxOf(g); if (arrows.filter((a) => !has(b, a.tip, 0.2)).length > 1 || b.x2 - b.x1 < page.w * 0.62 && b.y2 - b.y1 < page.h * 0.62 && !texts.some((t) => !t.size && has(b, t.mid, 0) && g.some((s) => near(s)) && g.length > 12)) for (const s of g) group.splice(group.indexOf(s), 1); }
    if (!group.length) return; for (const s of group) s.role = 'sheet';
    const full = (s) => { const f = flat(s), n = f ? 'y' : 'x', m = f ? 'x' : 'y'; return group.reduce((l, t) => l + ((f ? flat(t) : upright(t)) && Math.abs(t.a[n] - s.a[n]) < 0.1 ? Math.abs(t.a[m] - t.b[m]) : 0), 0) > 0.6 * (f ? page.w : page.h); }, rim = group.filter((s) => near(s) && full(s)), most = (l, f, d) => Math[f](d, ...l), H = rim.filter(flat).map((s) => s.a.y), U = rim.filter(upright).map((s) => s.a.x);
    /* tables that hang on the border: everything in them belongs to the sheet */
    const cells = group.filter((s) => !rim.includes(s)), sets = []; for (const s of cells) { const hit = sets.filter((g) => g.some((t) => meet(boxOf([s]), boxOf([t]), 0.12) && touches(s, t))); const g = [s, ...hit.flat()]; for (const h of hit) sets.splice(sets.indexOf(h), 1); sets.push(g); }
    const rects = sets.filter((g) => g.length > 2).map(boxOf).filter((b) => (b.x2 - b.x1 < page.w * 0.7 && b.y2 - b.y1 < page.h * 0.5) || (b.y2 - b.y1 < page.h * 0.33 && (b.y1 < page.h * 0.13 || b.y2 > page.h * 0.87)));
    const x1 = most(U.filter((x) => x < page.w / 2), 'max', 0), x2 = most(U.filter((x) => x > page.w / 2), 'min', page.w), y1 = most(H.filter((y) => y < page.h / 2), 'max', 0), y2 = most(H.filter((y) => y > page.h / 2), 'min', page.h), outside = (p) => p.x < x1 || p.x > x2 || p.y < y1 || p.y > y2;
    for (const s of segs) if (!s.role && (rects.some((b) => s.box.every((q) => has(b, q, 0.1))) || s.box.every(outside))) s.role = 'sheet';
    for (const t of texts) if (rects.some((b) => has(b, t.mid, 0.1)) || outside(t.mid)) t.sheet = true;
  }
  /* Frames of geometrical tolerances (a sign, a value, letters of datums), the letters of datums in their boxes, and boxes round sizes that are exact.
   * They are no part of a view: their lines, their pointers and the short lines that prolong an edge for a pointer count as dimension lines. The value in
   * a frame is no size of the part; the number in a box of its own is one. */
  function controls(segs, arrows, texts) {
    const small = segs.filter((s) => s.k === 'line' && !s.dash && dist(s.a, s.b) > 0.8 && dist(s.a, s.b) < 120), own = (l) => { for (const s of l) s.role = 'dim'; };
    /* the arrow at the end of a pointer is taken: it is no end of a dimension */
    const points = (q) => { const a = arrows.find((o) => !o.held && (dist(o.tip, q) < 0.3 || dist(o.end, q) < 0.3)); if (!a) return false; a.held = true; own(segs.filter((s) => !s.role && s.k === 'line' && [s.a, s.b].every((e) => a.loop.some((c) => dist(c, e) < 0.03)))); return true; };
    for (const t of texts) {
      if (t.sheet || t.framed) continue; const u = P(Math.cos(t.rot), Math.sin(t.rot)), at = (q) => [(q.x - t.mid.x) * u.x + (q.y - t.mid.y) * u.y, -(q.x - t.mid.x) * u.y + (q.y - t.mid.y) * u.x], e = 0.06 * t.h + 0.08, along = [], up = [];
      for (const s of small) {
        if (s.role || dist(s.a, t.mid) > 90 && dist(s.b, t.mid) > 90) continue; const [a, b] = [at(s.a), at(s.b)];
        if (Math.abs(a[1] - b[1]) < e && Math.abs(a[1]) < 4 * t.h) along.push({ s, y: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) }); else if (Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < 4 * t.h && Math.min(a[1], b[1]) < 0 && Math.max(a[1], b[1]) > 0) up.push({ s, x: (a[0] + b[0]) / 2, lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) });
      }
      const half = t.w / 2 - 0.25 * t.h, r = up.filter((q) => q.x > half).sort((p, q) => p.x - q.x)[0], l = up.filter((q) => q.x < -half).sort((p, q) => q.x - p.x)[0]; if (!l || !r || Math.abs(l.lo - r.lo) > e || Math.abs(l.hi - r.hi) > e || l.hi - l.lo < 1.1 * t.h) continue;
      /* the row of cells to which this one belongs */
      const rule = (y) => along.filter((q) => Math.abs(q.y - y) < e), covers = (y, a, b) => { let x = a; for (const q of rule(y).sort((p, w) => p.lo - w.lo)) if (q.lo < x + e) x = Math.max(x, q.hi); return x > b - e; }; if (!covers(l.lo, l.x, r.x) || !covers(l.hi, l.x, r.x)) continue;
      const row = up.filter((q) => Math.abs(q.lo - l.lo) < e && Math.abs(q.hi - l.hi) < e).sort((p, q) => p.x - q.x), cells = [[l, r]]; for (let i = row.indexOf(l); i > 0 && covers(l.lo, row[i - 1].x, row[i].x) && covers(l.hi, row[i - 1].x, row[i].x); i--) if (row[i].x - row[i - 1].x > e) cells.unshift([row[i - 1], row[i]]); for (let i = row.indexOf(r); i < row.length - 1 && covers(l.lo, row[i].x, row[i + 1].x) && covers(l.hi, row[i].x, row[i + 1].x); i++) if (row[i + 1].x - row[i].x > e) cells.push([row[i], row[i + 1]]);
      const x1 = cells[0][0].x, x2 = cells[cells.length - 1][1].x, H = l.hi - l.lo, inside = (q, a = x1, b = x2, m = e) => { const [x, y] = at(q); return x > a - m && x < b + m && y > l.lo - m && y < l.hi + m; }, words = (c) => texts.filter((o) => !o.sheet && inside(o.mid, c[0].x, c[1].x, 0)), word = t.s.trim();
      const sign = words(cells[0]), wide = cells[0][1].x - cells[0][0].x, drawn = segs.some((s) => !s.role && s.box.every((q) => inside(q, cells[0][0].x + e, cells[0][1].x - e, -e)));
      const control = cells.length > 1 && cells.length < 7 && wide < 2.5 * H && (sign.length === 0 ? drawn : sign.length === 1 && /^[^\w\s.,]$/.test(sign[0].s.trim())) && words(cells[1]).some((o) => /\d/.test(o.s)), letter = cells.length === 1 && /^[A-Z]{1,2}$/.test(word) && x2 - x1 < 1.6 * H, exact = cells.length === 1 && (t.size || /^(\d+\s*[xX×]\s*)?[ØR⌀]?\s?\d/.test(word)) && x2 - x1 < t.w + 2.4 * t.h && H < 2.8 * t.h;
      if (!control && !letter && !exact) continue;
      const mine = segs.filter((s) => !s.role && s.box.every((q) => inside(q))); own(mine); const cls = l.s.cls; if (exact) { t.framed = 'exact'; continue; }
      for (const o of texts) if (!o.sheet && inside(o.mid, x1, x2, 0)) { o.framed = control ? 'control' : 'letter'; o.size = null; }
      /* what hangs on it: a short stem, a level piece, the pointer */
      const edge = (q) => { const [x, y] = at(q); return x > x1 - 0.3 && x < x2 + 0.3 && y > l.lo - 0.3 && y < l.hi + 0.3 && (Math.min(Math.abs(x - x1), Math.abs(x - x2)) < 0.3 || Math.min(Math.abs(y - l.lo), Math.abs(y - l.hi)) < 0.3); };
      let tails = []; for (const s of segs) if (!s.role && s.k === 'line' && !s.dash && s.cls === cls) for (const [a, b] of [[s.a, s.b], [s.b, s.a]]) if (!s.role && edge(a) && !inside(b, x1, x2, 0.2)) { const tip = points(b); if (tip || dist(a, b) < 0.8 * H) { s.role = 'dim'; if (!tip) tails.push(b); } }
      for (let n = 0; n < 3 && tails.length; n++) { const next = []; for (const q of tails) for (const s of segs) if (!s.role && s.k === 'line' && !s.dash && s.cls === cls) for (const [a, b] of [[s.a, s.b], [s.b, s.a]]) if (!s.role && dist(a, q) < 0.15 && points(b)) s.role = 'dim'; tails = next; }
    }
    /* the line that prolongs an edge, for a pointer that has no room at the edge itself: nothing touches its ends */
    const alone = (s, q) => !segs.some((o) => o !== s && o.role !== 'dim' && away(o, q) < 0.25); for (const a of arrows) if (a.held) for (const s of segs) if (!s.role && s.k === 'line' && !s.dash && away(s, a.tip) < 0.06 && dist(s.a, s.b) < 30 && Math.min(dist(s.a, a.tip), dist(s.b, a.tip)) > 0.4 && alone(s, s.a) && alone(s, s.b)) s.role = 'dim';
  }
  /* dashes that were written as single short pieces: pieces on one line whose ends touch nothing */
  function dashes(segs) {
    const lines = new Map(), ends = new Map(), k = (q) => `${Math.round(q.x / 0.1)},${Math.round(q.y / 0.1)}`; for (const s of segs) for (const q of [s.a, s.b]) ends.set(k(q), (ends.get(k(q)) || 0) + 1);
    const lonely = (q) => { let n = 0; for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) n += ends.get(`${Math.round(q.x / 0.1) + dx},${Math.round(q.y / 0.1) + dy}`) || 0; return n <= 1; };
    for (const s of segs) if (s.k === 'line' && !s.dash && dist(s.a, s.b) < 40) { const w = angle(s), n = P(-Math.sin(w), Math.cos(w)), d = s.a.x * n.x + s.a.y * n.y, key = `${s.cls}|${Math.round(w * 180 / Math.PI) % 180}|${Math.round(d / 0.1)}`; if (!lines.has(key)) lines.set(key, []); lines.get(key).push({ s, u: P(Math.cos(w), Math.sin(w)) }); }
    for (const g of lines.values()) {
      if (g.length < 3) continue; const u = g[0].u, l = g.map(({ s }) => { const t = [s.a, s.b].map((q) => q.x * u.x + q.y * u.y).sort((a, b) => a - b); return { s, a: t[0], b: t[1] }; }).sort((p, q) => p.a - q.a);
      let run = [l[0]]; const flush = () => { if (run.length >= 3) { const free = run.filter((r) => lonely(r.s.a) + lonely(r.s.b) >= 1).length, len = run.map((r) => r.b - r.a); if (free > run.length * 0.7) { const c = Math.max(...len) > 2.6 * Math.min(...len) && Math.min(...len) < 4; const pat = c ? [1, 1, 1, 1] : [1, 1]; for (const r of run) { r.s.dash = pat; r.s.chain = run[0].s; } run[0].s.span = [run[0], run[run.length - 1]].map((r, i) => { const t = i ? r.b : r.a, q = run[0].s.a, t0 = q.x * u.x + q.y * u.y; return P(q.x + u.x * (t - t0), q.y + u.y * (t - t0)); }); } } };
      for (const r of l.slice(1)) { const p = run[run.length - 1], gap = r.a - p.b; if (gap > 0.15 && gap < 4.5) run.push(r); else { flush(); run = [r]; } } flush();
    }
    /* A slanting centre line of a few dashes: PDF coordinates are rounded, so its pieces do not lie on one line exactly. Long, short, long in a row */
    const slope = segs.filter((s) => s.k === 'line' && !s.dash && dist(s.a, s.b) < 40 && !flat(s) && !upright(s)), gap = (s, t) => { let b = null; for (const p of [s.a, s.b]) for (const q of [t.a, t.b]) { const d = dist(p, q); if (!b || d < b.d) b = { d, p, q }; } return b; };
    for (const m of slope) { const n = dist(m.a, m.b); if (m.dash || n > 4) continue; const near = slope.filter((t) => t !== m && !t.dash && t.cls === m.cls && dist(t.a, t.b) > 2.6 * n && [m.a, m.b].every((q) => off(t, q) < 0.12)).map((t) => ({ t, ...gap(m, t) })).filter((o) => o.d > 0.15 && o.d < 4.5 && lonely(o.p) && lonely(o.q)), [p, q] = [near.find((o) => o.p === m.a), near.find((o) => o.p === m.b)]; if (p && q) { for (const t of [m, p.t, q.t]) { t.dash = [1, 1, 1, 1]; t.chain = m; } m.span = [p, q].map((o) => (o.q === o.t.a ? o.t.b : o.t.a)); } }
    /* a hidden edge so short that it has only two dashes, on a sheet that draws its dashes one by one */
    const drawn = new Map(); for (const s of segs) if (s.dash && s.chain && s.dash.length === 2) drawn.set(s.cls, (drawn.get(s.cls) || 0) + 1);
    const pair = segs.filter((s) => s.k === 'line' && !s.dash && drawn.get(s.cls) > 3 && dist(s.a, s.b) < 4); for (const p of pair) if (!p.dash) for (const q of pair) if (q !== p && !q.dash && Math.abs(dist(p.a, p.b) / dist(q.a, q.b) - 1) < 0.03 && [q.a, q.b].every((e) => off(p, e) < 0.05)) { const g = gap(p, q); if (g.d > 0.15 && g.d < 0.6 * dist(p.a, p.b) && lonely(g.p) && lonely(g.q)) { p.dash = q.dash = [1, 1]; p.chain = q.chain = p; p.span = [g.p === p.a ? p.b : p.a, g.q === q.a ? q.b : q.a]; break; } }
  }
  /* arrows, the lines they stand on, the lines they point at, and the number that belongs to them */
  function dimensions(free, all, texts) {
    const arrows = all.filter((a) => !a.held);
    const out = [], numbers = texts.filter((t) => t.size && !t.sheet); let list = free();
    for (const a of arrows) { a.lines = list.filter((s) => s.k === 'line' && off(s, a.tip) < 0.06 && Math.abs((s.b.x - s.a.x) * a.d.y - (s.b.y - s.a.y) * a.d.x) < 0.02 * dist(s.a, s.b) + 0.01 && (away(s, a.end) < 0.3 || away(s, a.tip) < 0.1)); a.arcs = list.filter((s) => s.k === 'arc' && !whole(s) && Math.min(away(s, a.end), away(s, a.tip)) < 0.15 && Math.abs((a.tip.x - s.c.x) * a.d.x + (a.tip.y - s.c.y) * a.d.y) < 0.35 * s.r); }
    for (const a of arrows) for (const s of a.lines) s.role = 'dim'; list = free();
    /* the thin lines that lead from the part to the arrow: square to it, through its tip, going on a little beyond it */
    const pairs = [], used = new Set();
    for (const a of arrows) {
      const c = arrows.filter((b) => b !== a && a.d.x * b.d.x + a.d.y * b.d.y < -0.999 && Math.abs((b.tip.x - a.tip.x) * a.d.y - (b.tip.y - a.tip.y) * a.d.x) < 0.08 && dist(a.tip, b.tip) > 0.05).map((b) => { const l = (b.tip.x - a.tip.x) * a.d.x + (b.tip.y - a.tip.y) * a.d.y; return { b, l, out: l < 0 }; });
      a.mates = c;
    }
    const lead = (a) => list.filter((s) => s.k === 'line' && !s.dash && (!a.lines.length || a.lines.some((l) => l.cls === s.cls)) && away(s, a.tip) < 0.06 && Math.abs((s.b.x - s.a.x) * a.d.x + (s.b.y - s.a.y) * a.d.y) < (a.arcs.length && !a.lines.length ? 0.14 : 0.02) * dist(s.a, s.b) + 0.01).filter((s) => { const e = [s.a, s.b].map((q) => dist(q, a.tip)); return Math.min(...e) > 0.06 && Math.min(...e) < Math.max(4, 0.9 * a.l) && Math.max(...e) > 0.6; });
    for (const a of arrows) { a.leads = lead(a); a.foot = a.leads.reduce((f, s) => [s.a, s.b].reduce((g, q) => (dist(q, a.tip) > dist(g, a.tip) ? q : g), f), a.tip); }
    for (const t of numbers) {
      if (t.size.kind === 'ang' || t.size.kind === 'cham') continue; const u = P(Math.cos(t.rot), Math.sin(t.rot)); let best = null;
      for (const a of arrows) for (const m of a.mates) {
        if (Math.abs(a.d.x * u.y - a.d.y * u.x) > 0.02 && t.size.kind !== 'dia') continue;                            // the number stands along its line
        const A = a.tip, B = m.b.tip, L = dist(A, B), w = P((B.x - A.x) / L, (B.y - A.y) / L), s = (t.mid.x - A.x) * w.x + (t.mid.y - A.y) * w.y, h = Math.abs((t.mid.x - A.x) * w.y - (t.mid.y - A.y) * w.x); if (h > 2.6 * t.h) continue;
        const facing = !m.out && L > 8 * a.l + t.w; if (facing && [a, m.b].some((q) => q.mates.some((o) => o.out))) continue;      // arrows that point at each other stand outside a gap too small for them. These two belong to dimensions of two views
        const reach = [a, m.b].flatMap((q) => q.lines.flatMap((l) => [l.a, l.b])).map((q) => (q.x - A.x) * w.x + (q.y - A.y) * w.y), lo = Math.min(0, ...reach), hi = Math.max(L, ...reach); if (s < lo - t.w / 2 - 1 || s > hi + t.w / 2 + 1) continue;
        const between = arrows.some((q) => q !== a && q !== m.b && Math.abs((q.tip.x - A.x) * w.y - (q.tip.y - A.y) * w.x) < 0.08 && (q.tip.x - A.x) * w.x + (q.tip.y - A.y) * w.y > 0.05 && (q.tip.x - A.x) * w.x + (q.tip.y - A.y) * w.y < L - 0.05);      // another dimension of the same chain
        if (between && /[A-Z]{3,}/i.test(t.s)) continue;      // the note of a hole does not stand on a chain of dimensions
        const cost = h + (s < 0 ? -s : s > L ? s - L : 0) * 0.35 + (between ? 8 : 0) + (used.has(a) && used.has(m.b) ? 4 : 0) + (facing ? 6 : 0) + L * 0.002; if (!best || cost < best.cost) best = { cost, a, b: m.b, L };
      }
      if (best) { used.add(best.a); used.add(best.b); pairs.push(best); out.push({ ...t.size, p: best.a.tip, q: best.b.tip, feet: [best.a.foot, best.b.foot], L: best.L, t }); t.dim = true; continue; }
      if (t.size.kind === 'rad') { const a = arrows.filter((q) => !q.mates.length || t.size.kind === 'rad').map((q) => ({ q, d: Math.min(dist(q.tip, t.mid), dist(q.end, t.mid), ...q.lines.map((l) => away(l, t.mid))) })).sort((x, y) => x.d - y.d)[0]; if (a && a.d < 3 * t.h) { out.push({ ...t.size, p: a.q.tip, at: a.q.tip, t }); t.dim = true; } }
    }
    for (const a of arrows) for (const s of a.leads) s.role = 'dim'; for (const a of arrows) for (const s of a.arcs) s.role = 'dim';
    list = free(); const on = (q, l) => l.some((p) => dist(p, q) < 0.03), ruled = (s) => s.k === 'line' && !s.dash;
    for (const a of arrows) for (const s of list) if (!s.role && ruled(s) && on(s.a, a.loop) && on(s.b, a.loop)) s.role = 'dim';      // the head as an outline
    for (const a of arrows) if (a.arcs.length && !a.lines.length) for (const l of a.leads) for (const s of list) if (!s.role && ruled(s) && off(l, s.a) < 0.03 && off(l, s.b) < 0.03 && Math.min(away(l, s.a), away(l, s.b)) < 2.2 && dist(s.a, s.b) < 1.5 * dist(l.a, l.b) && [s.a, s.b].some((q) => !list.some((o) => o !== s && !o.role && o.k !== 'curve' && away(o, q) < 0.05))) s.role = 'dim';
    /* a number in a ring at the blunt end of a pointer: a part number. At a hole the arrow itself touches the ring */
    for (const s of list) if (!s.role && whole(s) && s.r < 9 && texts.some((t) => /^(\d{1,3}[a-z]?|[a-z]\d?)$/i.test(t.s.trim()) && dist(t.mid, s.c) < 0.6 * s.r) && arrows.some((a) => Math.abs(dist(a.tip, s.c) - s.r) > 1.5 && a.lines.some((l) => [l.a, l.b].some((q) => Math.abs(dist(q, s.c) - s.r) < 1.2)))) s.role = 'dim';
    /* the cross in the middle of a circle or a polygon */
    { const ends = new Map(), k = (q) => `${Math.round(q.x * 20)},${Math.round(q.y * 20)}`; for (const s of list) if (!s.role) for (const q of [s.a, s.b]) ends.set(k(q), (ends.get(k(q)) || 0) + 1);
      const l = list.filter((s) => !s.role && ruled(s) && (flat(s) || upright(s)) && ends.get(k(s.a)) === 1 && ends.get(k(s.b)) === 1), m = (s) => P((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2);
      for (const s of l) if (flat(s)) { const t = l.find((o) => upright(o) && dist(m(o), m(s)) < 0.04 && Math.abs(dist(o.a, o.b) - dist(s.a, s.b)) < 0.08); if (t && list.some((o) => !o.role && o !== s && o !== t && (o.k === 'arc' ? dist(o.c, m(s)) < 0.05 : dist(o.a, m(s)) > 0.6 * dist(s.a, s.b)))) s.role = t.role = 'center'; } }
    return out;
  }
  /* hatching: slanting lines with neighbours at the same distance on both sides. Lines that are neighbours at one distance are one hatched area */
  function hatching(segs) {
    const g = new Map(); for (const s of segs) if (s.k === 'line' && !s.dash) { const w = angle(s) * 180 / Math.PI; if (w < 4 || w > 176 || Math.abs(w - 90) < 4) continue; const k = `${s.cls}|${Math.round(w)}`; if (!g.has(k)) g.set(k, []); g.get(k).push(s); }
    let n = 0;
    for (const l of g.values()) {
      if (l.length < 6) continue; const w = median(l.map(angle)), u = P(Math.cos(w), Math.sin(w)), h = l.map((s) => { const t = [s.a, s.b].map((q) => q.x * u.x + q.y * u.y).sort((p, q) => p - q); return { s, a: t[0], b: t[1], d: -s.a.x * u.y + s.a.y * u.x, up: null, down: null }; }).sort((p, q) => p.d - q.d);
      const beside = (p, q) => { const gap = Math.abs(p.d - q.d); return gap >= 0.05 && Math.min(p.b, q.b) - Math.max(p.a, q.a) >= -1.2 * gap && Math.max(p.b - p.a, q.b - q.a) >= 0.4 * gap ? { t: q, gap } : null; };
      for (let i = 0; i < h.length; i++) { for (let j = i + 1; j < h.length && h[j].d - h[i].d < 12 && !h[i].up; j++) h[i].up = beside(h[i], h[j]); for (let j = i - 1; j >= 0 && h[i].d - h[j].d < 12 && !h[i].down; j--) h[i].down = beside(h[i], h[j]); }
      const like = (p, q) => Math.abs(p - q) < 0.13 * Math.max(p, q) + 0.02, steady = (q) => q.up && q.down && like(q.up.gap, q.down.gap), pairs = (q) => q.up && q.down && q.up.t.up && q.down.t.down && like(q.up.t.up.gap, q.down.gap) && like(q.down.t.down.gap, q.up.gap), sure = h.filter((q) => steady(q) || pairs(q)); if (sure.length < 4) continue;      // pairs: lines that stand two by two
      const pitch = new Map(); for (const q of sure) { let id = q; while (pitch.get(id)) id = pitch.get(id); for (const o of [q.up.t, q.down.t]) { let e = o; while (pitch.get(e)) e = pitch.get(e); if (e !== id) pitch.set(e, id); } }
      const root = (q) => { while (pitch.get(q)) q = pitch.get(q); return q; }, sets = new Map(); for (const q of h) { const r = root(q); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(q); }
      for (const q of sets.values()) { if (q.length < 3) continue; n++; const m = median(q.filter((o) => o.up).map((o) => o.up.gap)); for (const o of q) { o.s.role = 'hatch'; o.s.pitch = m; } }
      /* single lines at the rim of such an area: a class of lines that is hatching nearly everywhere, or one at a whole number of steps from its neighbour */
      const pure = segs.filter((s) => s.cls === l[0].cls), most = pure.filter((s) => s.role === 'hatch').length > 0.6 * pure.length;
      for (const [i, o] of h.entries()) if (!o.s.role) { const c = h.slice(Math.max(0, i - 80), i + 80).filter((e) => e.s.role && Math.min(e.b, o.b) - Math.max(e.a, o.a) > -1.2 * e.s.pitch).map((e) => ({ e, f: Math.abs(e.d - o.d) / e.s.pitch })).sort((x, y) => x.f - y.f)[0]; if (c && (most || (c.f > 0.5 && c.f < 2.3 && Math.abs(c.f - Math.round(c.f)) < 0.12))) { o.s.role = 'hatch'; o.s.pitch = c.e.s.pitch; } }
    }
    const by = new Map(); for (const s of segs) { if (!by.has(s.cls)) by.set(s.cls, []); by.get(s.cls).push(s); }
    for (const l of by.values()) { const h = l.filter((s) => s.role === 'hatch'); if (h.length > 0.7 * l.length) for (const s of l) if (!s.role && s.k === 'line' && !flat(s) && !upright(s)) { s.role = 'hatch'; s.pitch = median(h.map((q) => q.pitch)); } }
  }

  /* ================= views ================= */
  function views(S) {
    const mine = S.segs.filter((s) => s.role === 'line' || s.role === 'hidden'), left = new Set(mine), out = [], cell = 8, grid = new Map(), cells = (b, m) => { const o = []; for (let i = Math.floor((b.x1 - m) / cell); i <= Math.floor((b.x2 + m) / cell); i++) for (let j = Math.floor((b.y1 - m) / cell); j <= Math.floor((b.y2 + m) / cell); j++) o.push(`${i},${j}`); return o; };
    for (const s of mine) for (const c of cells(boxOf([s]), 0)) { if (!grid.has(c)) grid.set(c, []); grid.get(c).push(s); }
    const touch = (s, t) => (s.k === 'line' && t.k === 'line' ? cross(s, t) : false) || [s.a, s.b].some((q) => away(t, q) < 0.3) || [t.a, t.b].some((q) => away(s, q) < 0.3) || (s.k !== 'line' || t.k !== 'line') && (s.box.some((q) => away(t, q) < 0.3) || t.box.some((q) => away(s, q) < 0.3));
    for (const s0 of mine) { if (!left.has(s0)) continue; left.delete(s0); const g = [s0]; for (let i = 0; i < g.length; i++) for (const c of cells(boxOf([g[i]]), 0.3)) for (const t of grid.get(c) || []) if (left.has(t) && touch(g[i], t)) { left.delete(t); g.push(t); } out.push({ segs: g, box: boxOf(g) }); }
    /* what lies inside a view, such as the holes of a plate, belongs to it */
    for (let again = true; again;) { again = false; for (const v of out) { const w = out.find((o) => o !== v && meet(o.box, v.box, 0.4)); if (w) { w.segs.push(...v.segs); w.box = boxOf(w.segs); out.splice(out.indexOf(v), 1); again = true; break; } } }
    const list = out.filter((v) => Math.max(v.box.x2 - v.box.x1, v.box.y2 - v.box.y1) > 3 && v.segs.some((s) => s.role === 'line') && (v.segs.length > 3 || v.segs.some((s) => s.k === 'arc')));
    for (const v of list) { const b = v.box; v.center = S.segs.filter((s) => s.role === 'center' && s.box.some((q) => has(b, q, 6))); v.hatch = S.segs.filter((s) => s.role === 'hatch' && has(b, P((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2), 0.3)); v.dims = []; }
    /* a dimension belongs to the view whose corners its arrows stand level with */
    for (const d of S.dims) {
      let best = null, lvl = null; for (const v of list) { const b = v.box, m = d.q ? P((d.p.x + d.q.x) / 2, (d.p.y + d.q.y) / 2) : d.p, gx = Math.max(b.x1 - m.x, 0, m.x - b.x2), gy = Math.max(b.y1 - m.y, 0, m.y - b.y2); let c = Math.hypot(gx, gy), miss = 0; const ft = d.feet ? Math.max(...d.feet.map((f) => Math.hypot(Math.max(b.x1 - f.x, 0, f.x - b.x2), Math.max(b.y1 - f.y, 0, f.y - b.y2)))) : 99; if (d.q) { const ax = Math.abs(d.p.y - d.q.y) < 0.05 ? 'x' : Math.abs(d.p.x - d.q.x) < 0.05 ? 'y' : null; if (ax) for (const e of [d.p, d.q]) { const t = Math.min(...v.segs.flatMap((s) => s.box).map((q) => Math.abs(q[ax] - e[ax]))); c += Math.min(20, t * 25); miss = Math.max(miss, t); } else miss = 9; } if (!best || c < best.c) best = { c, v, miss, ft }; if (miss < 0.1 && (!lvl || (ft < 3 && lvl.ft > 8) || (c < lvl.c && !(lvl.ft < 3 && ft > 8)))) lvl = { c, v, ft }; }
      if (lvl && ((best.miss > 0.8 && lvl.c < best.c + 25) || (lvl.ft < 3 && best.ft > 8))) best = lvl;      // level with both ends of another view, or led from it by its thin lines, though a little farther away
      if (best && best.c < 90) { best.v.dims.push(d); d.view = best.v; }
    }
    for (const v of list) v.k = scaleOf(v.dims);
    const all = scaleOf(S.dims); for (const v of list) v.k = v.k || all;
    return list.sort((a, b) => (b.box.x2 - b.box.x1) * (b.box.y2 - b.box.y1) - (a.box.x2 - a.box.x1) * (a.box.y2 - a.box.y1));
  }
  function cross(s, t) { const d = (s.b.x - s.a.x) * (t.b.y - t.a.y) - (s.b.y - s.a.y) * (t.b.x - t.a.x); if (Math.abs(d) < 1e-9) return false; const u = ((t.a.x - s.a.x) * (t.b.y - t.a.y) - (t.a.y - s.a.y) * (t.b.x - t.a.x)) / d, v = ((t.a.x - s.a.x) * (s.b.y - s.a.y) - (t.a.y - s.a.y) * (s.b.x - s.a.x)) / d; return u >= 0 && u <= 1 && v >= 0 && v <= 1; }
  /* real size of a millimetre of paper: what most dimensions agree on, else the middle of them */
  /* Real units for 1 mm of paper. A usual scale (1:1, 1:2, 2:1 …) is taken when the measured lengths allow it: the longest one is known to about 0.15 mm, and a sheet that
   * was fitted to the paper has a scale close to a usual one only by chance */
  function scaleOf(dims) {
    const l = dims.filter((d) => d.L && d.v > 0 && d.kind !== 'rad' && d.L > 1).map((d) => ({ L: d.L, r: d.v / d.L, w: Math.sqrt(d.L) * (d.loose ? 0.3 : 1) })); if (!l.length) return 0;
    const votes = l.map((a) => ({ r: a.r, same: l.filter((b) => Math.abs(b.r / a.r - 1) < 0.012) })).map((q) => ({ ...q, w: q.same.reduce((s, b) => s + b.w, 0) })).sort((a, b) => b.w - a.w)[0], total = l.reduce((s, b) => s + b.w, 0);
    if (votes.same.length > 1 && votes.w > 0.4 * total) { const r = votes.same.reduce((s, b) => s + b.r * b.w, 0) / votes.w, near = Math.min(0.008, 0.0015 + 0.15 / Math.max(...votes.same.map((b) => b.L))), nice = [1, 2, 5, 10, 20, 50, 100, 2.5, 4, 3].flatMap((n) => [n, 1 / n]).find((n) => Math.abs(r / n - 1) < near); return nice || r; }
    const s = l.sort((a, b) => a.r - b.r); let w = 0; for (const a of s) { w += a.w; if (w >= total / 2) return a.r; } return s[0].r;
  }

  /* ================= turned parts ================= */
  /* Coordinates of a turned view: u along the axis, r away from it. The half that shows more is read. */
  function local(v, c, lying, up) {
    const q = lying ? (p) => P(p.x, (p.y - c) * up) : (p) => P(p.y, (p.x - c) * up), turn = (lying ? 1 : -1) * up;      // the sense in which arcs run
    const piece = (s) => ({ ...s, a: q(s.a), b: q(s.b), ...(s.k === 'arc' ? { c: q(s.c), sweep: s.sweep * turn } : {}), ...(s.k === 'curve' ? { pts: s.pts.map(q) } : {}), from: s });
    return { q, piece, back: (u, r) => (lying ? P(u, c + r * up) : P(c + r * up, u)) };
  }
  function axisOf(v, mates) {
    const b = v.box, lines = v.segs.filter((s) => s.role === 'line'), out = [];
    for (const lying of [true, false]) {
      const [lo, hi] = lying ? [b.y1, b.y2] : [b.x1, b.x2], mid = (lo + hi) / 2, n = lying ? 'y' : 'x', half = (hi - lo) / 2; if (half < 0.5) continue;
      const cross = v.dims.filter((d) => d.q && Math.abs(d.p[lying ? 'x' : 'y'] - d.q[lying ? 'x' : 'y']) < 0.05 && Math.abs((d.p[n] + d.q[n]) / 2 - mid) < 0.12 * half + 0.2), dia = cross.filter((d) => d.kind === 'dia');
      const along = v.center.filter((s) => (lying ? flat(s) : upright(s)) && Math.abs(s.a[n] - mid) < 0.1 * half + 0.2);
      const c = dia.length ? median(dia.map((d) => (d.p[n] + d.q[n]) / 2)) : along.length ? along[0].a[n] : mid, m = (p) => (lying ? P(p.x, 2 * c - p.y) : P(2 * c - p.x, p.y));
      const probe = lines.flatMap((s) => [s.a, s.b, P((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2)]), total = Math.min(probe.length, 240), step = probe.length / total; let same = 0; for (let i = 0; i < total; i++) { const q = m(probe[Math.floor(i * step)]); if (lines.some((s) => away(s, q) < 0.15)) same++; }
      /* the arc that carries the arrow of a radius can stick out on one side: then the outermost edge that is there on both sides counts */
      const level = lines.filter((s) => (lying ? flat(s) : upright(s)) && dist(s.a, s.b) > 0.5), true2 = Math.max(0, ...level.filter((s) => level.some((t) => Math.abs(s.a[n] + t.a[n] - 2 * c) < 0.15 && t !== s)).map((s) => Math.abs(s.a[n] - c))), level2 = (h) => mates.filter((o) => o !== v && Math.abs((lying ? o.box.y1 : o.box.x1) - (c - h)) < 0.35 && Math.abs((lying ? o.box.y2 : o.box.x2) - (c + h)) < 0.35);
      const lo2 = lying ? b.y1 : b.x1, hi2 = lying ? b.y2 : b.x2, same0 = mates.filter((o) => o !== v && Math.abs((lying ? o.box.y1 : o.box.x1) - lo2) < 0.35 && Math.abs((lying ? o.box.y2 : o.box.x2) - hi2) < 0.35), ends = same0.length || true2 < 0.6 * half ? same0 : level2(true2), steps = lines.filter((s) => (lying ? flat(s) : upright(s))).map((s) => Math.abs(s.a[n] - c));
      const fits = ends.filter((o) => { const m = middle(o, c, lying); return m && (m.radii.some((r) => steps.some((q) => Math.abs(q - r) < 0.12)) || hexesAbout(o, c, m.w, lying).some((h) => [h.d, (2 * h.d) / Math.sqrt(3)].some((r) => steps.some((q) => Math.abs(q - r) < 0.12)))); }), round = fits[0] || null, after = (o) => (lying ? o.box.x1 > b.x1 : o.box.y1 > b.y1), gapTo = (o) => (lying ? Math.max(o.box.x1 - b.x2, b.x1 - o.box.x2) : Math.max(o.box.y1 - b.y2, b.y1 - o.box.y2)), beside = [true, false].map((w) => fits.filter((o) => after(o) === w).sort((p, q) => gapTo(p) - gapTo(q))[0]).filter(Boolean), disc = lines.some((s) => whole(s) && Math.abs(s.r - half) < 0.2 && Math.abs(s.c[n] - c) < 0.2);
      out.push({ lying, c, half, trim: round && !same0.length ? true2 : 0, sym: same / total, dia: dia.length, along: along.length > 0, round, beside: beside.map((o) => ({ o, after: after(o) })), other: !round && ends.length > 0, disc, score: same / total + Math.min(dia.length, 3) * 0.3 + (along.length ? 0.2 : 0) + (round ? 1 : 0) - (ends.length && !round ? 1 : 0) - (disc ? 2 : 0) });
    }
    return out.sort((p, q) => q.score - p.score);
  }
  /* the middle of a view from the end, and the radii of the circles about it */
  function middle(o, c, lying) {
    const m = lying ? 'x' : 'y', n = lying ? 'y' : 'x', round = o.segs.filter((s) => s.k === 'arc' && Math.abs(s.c[n] - c) < 0.25), mid = lying ? (o.box.x1 + o.box.x2) / 2 : (o.box.y1 + o.box.y2) / 2;
    if (!round.length) return hexesAbout(o, c, mid, lying).length ? { w: mid, radii: [], own: new Set() } : null;      // a hexagon alone has a middle too
    const at = median(round.filter((s) => whole(s) || Math.abs(s.c[m] - mid) < 0.3 * (o.box.x2 - o.box.x1)).map((s) => s.c[m])); if (!Number.isFinite(at)) return null;
    const own = round.filter((s) => Math.abs(s.c[m] - at) < 0.25); return { w: at, radii: knots(own.map((s) => s.r), 0.06), own: new Set(own) };
  }
  /* the hexagons of a view about a point: c across the axis, w to the side */
  const hexesAbout = (o, c, w, lying) => hexagons(o.segs.filter((s) => s.k === 'line' && (s.role === 'line' || s.role === 'hidden')).map((s) => { const q = (p) => (lying ? P(p.y - c, p.x - w) : P(p.x - c, p.y - w)); return { k: 'line', a: q(s.a), b: q(s.b) }; }));
  /* what the view from the end adds: holes beside the axis, shapes that are not round, flats. In the coordinates t (that of the side view) and w */
  function fromEnd(v, ax) {
    const o = ax.round; if (!o) return null; const M = middle(o, ax.c, ax.lying), q = (p) => (ax.lying ? P(p.y - ax.c, p.x - M.w) : P(p.x - ax.c, p.y - M.w)), flip = -1, Q = (s) => ({ ...s, a: q(s.a), b: q(s.b), ...(s.k === 'arc' ? { c: q(s.c), sweep: s.sweep * (ax.lying ? flip : 1) } : {}), ...(s.k === 'curve' ? { pts: s.pts.map(q) } : {}), from: s });
    const all = o.segs.filter((s) => s.role === 'line' || s.role === 'hidden'), holes = [], loops = [], chords = [];
    for (const s of all) if (whole(s) && !M.own.has(s)) { const c = q(s.c); if (!holes.some((h) => dist(h.c, c) < 0.1 && Math.abs(h.r - s.r) < 0.05)) holes.push({ c, r: s.r }); }
    const rest = all.filter((s) => !whole(s) && s.k !== 'curve').map(Q), key = new Map(), ends = (e) => { for (const [k, l] of key) if (dist(k, e) < 0.12) return l; const l = []; key.set(e, l); return l; }; for (const s of rest) { s.ea = ends(s.a); s.ea.push(s); s.eb = ends(s.b); s.eb.push(s); }
    const hexes = hexagons(rest), sides = new Set(hexes.flatMap((h) => h.lines));
    const used = new Set(); for (const s0 of rest) { if (used.has(s0)) continue; const run = [{ s: s0, on: true }], seen = new Set([s0]); let e = s0.eb, ok = true; while (e !== s0.ea) { const n = e.length === 2 ? e.find((s) => !seen.has(s)) : null; if (!n) { ok = false; break; } seen.add(n); const on = n.ea === e; run.push({ s: n, on }); e = on ? n.eb : n.ea; } if (!ok || run.length < 2) continue;
      for (const r of run) used.add(r.s); if (run.every((r) => sides.has(r.s) || (r.s.k === 'arc' && M.own.has(r.s.from))) && run.some((r) => sides.has(r.s))) continue; loops.push(loopOf(run)); }      // what only lies between a hexagon and circles about the axis is no shape of its own
    for (const s of sides) used.add(s); if (!loops.some((l) => l.around) && !sides.size) {
      const dir = (s, on) => { const p = on ? s.a : s.b; if (s.k === 'line') { const e = on ? s.b : s.a; return Math.atan2(e.y - p.y, e.x - p.x); } const w = Math.atan2(p.y - s.c.y, p.x - s.c.x); return w + (Math.sign(s.sweep) * (on ? 1 : -1)) * Math.PI / 2; };
      for (const s0 of rest) for (const on0 of [true, false]) {
        const run = []; let s = s0, on = on0; for (let i = 0; i < 40; i++) { run.push({ s, on }); const node = on ? s.eb : s.ea, back = dir(s, !on); let best = null; for (const n of node) for (const o of n === s ? [!on] : [true, false]) { if ((o ? n.ea : n.eb) !== node) continue; const w = ((back - dir(n, o)) % TAU + TAU) % TAU || TAU; if (!best || w < best.w) best = { n, o, w }; } if (!best) break; s = best.n; on = best.o; if (s === s0 && on === on0) break; }
        if (run.length < 3 || run.length > 39 || run.some((r) => r.s.k !== 'line') || s !== s0 || on !== on0 || new Set(run.map((r) => r.s)).size !== run.length) continue; const l = loopOf(run); if (l.around && turns(l.pts) > 0 && !loops.some((q) => Math.abs(q.far - l.far) < 0.05)) loops.push(l);
      }
      const inner = loops.filter((l) => l.around).sort((x, y) => x.far - y.far)[0]; for (const l of loops.slice()) if (l.around && l !== inner) loops.splice(loops.indexOf(l), 1);
    }
    for (const s of rest) if (s.k === 'line' && !used.has(s)) { const A = Math.hypot(s.a.x, s.a.y), B = Math.hypot(s.b.x, s.b.y), R = M.radii.find((r) => Math.abs(r - A) < 0.15 && Math.abs(r - B) < 0.15), d = away(s, P(0, 0)); if (R && d > 0.05 * R && d < R - 0.1) chords.push({ a: s.a, b: s.b, d, r: R }); }
    const cuts = rest.filter((s) => s.k === 'line' && !used.has(s) && off(s, P(0, 0)) < 0.1 && Math.sign(s.a.x * s.b.x + s.a.y * s.b.y) > 0).map((s) => { const [a, b] = [s.a, s.b].sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y)); return { w: Math.atan2(b.y, b.x), r: Math.hypot(b.x, b.y), in: Math.hypot(a.x, a.y) }; });
    return { view: o, radii: M.radii, holes, loops, chords, cuts, hexes, q };
  }
  /* Regular hexagons about the axis. Their sides may be parted, or partly missing, where circles and chamfers meet them: lines that lie equally far out in six directions */
  function hexagons(list) {
    const L = list.filter((s) => s.k === 'line' && dist(s.a, s.b) > 0.15).map((s) => { const l = dist(s.a, s.b), x = (s.b.x - s.a.x) / l, y = (s.b.y - s.a.y) / l, c = s.a.x * y - s.a.y * x; return { s, d: Math.abs(c), w: Math.atan2(-x * c, y * c), u: [s.a.x * x + s.a.y * y, s.b.x * x + s.b.y * y].map((v) => v * Math.sign(c)).sort((p, q) => p - q) }; }).filter((q) => q.d > 0.6), out = [];
    for (const d of knots(L.map((q) => q.d), 0.05)) {
      const half = d / Math.sqrt(3), l = L.filter((q) => Math.abs(q.d - d) < 0.1 && q.u[0] > -half - 0.15 && q.u[1] < half + 0.15); if (l.length < 4 || out.some((h) => Math.abs(h.d - d) < 0.1)) continue; const S6 = Math.PI / 3, w0 = l.reduce((m, q) => (q.u[1] - q.u[0] > m.u[1] - m.u[0] ? q : m)).w, own = l.filter((q) => { const t = (q.w - w0) / S6; return Math.abs(t - Math.round(t)) * S6 < 0.03; });
      const seen = [0, 1, 2, 3, 4, 5].map((i) => { const on = own.filter((q) => ((Math.round((q.w - w0) / S6) % 6) + 6) % 6 === i).map((q) => q.u).sort((p, q) => p[0] - q[0]); let n = 0, e = -Infinity; for (const [a, b] of on) { n += Math.max(0, b - Math.max(a, e)); e = Math.max(e, b); } return n / (2 * half); });
      if (seen.filter((v) => v > 0.2).length < 5 || seen.reduce((n, v) => n + v, 0) < 2.7) continue; out.push({ d, w: w0, lines: own.map((q) => q.s), pts: [0, 1, 2, 3, 4, 5].map((i) => { const a = w0 + (i + 0.5) * S6; return P((2 * half) * Math.cos(a), (2 * half) * Math.sin(a)); }) });
    }
    return out;
  }
  function loopOf(run) { const pts = run.map((r) => (r.on ? r.s.a : r.s.b)), sweeps = run.map((r) => (r.s.k === 'arc' ? r.s.sweep * (r.on ? 1 : -1) : 0)), arcs = run.map((r) => (r.s.k === 'arc' ? r.s : null)); return { pts, sweeps, arcs, box: boxOf(run.map((r) => ({ box: corners(r.s) }))), around: Math.abs(turns(run.flatMap((r) => { const n = r.s.k === 'arc' ? 24 : 1, a0 = r.s.k === 'arc' ? Math.atan2(r.s.a.y - r.s.c.y, r.s.a.x - r.s.c.x) : 0, l = Array.from({ length: n }, (_, i) => { const t = r.on ? i / n : 1 - i / n; return r.s.k === 'arc' ? P(r.s.c.x + r.s.r * Math.cos(a0 + r.s.sweep * t), r.s.c.y + r.s.r * Math.sin(a0 + r.s.sweep * t)) : r.on ? r.s.a : r.s.b; }); return l; }))) > 0.5, near: Math.min(...run.map((r) => away(r.s, P(0, 0)))), far: Math.max(...run.flatMap((r) => corners(r.s)).map((p) => Math.hypot(p.x, p.y))) }; }
  const turns = (p) => p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y); }, 0) / TAU;
  const rAt = (s, u) => {
    if (s.k === 'line') return s.a.y + (s.b.y - s.a.y) * (u - s.a.x) / (s.b.x - s.a.x);
    const h = Math.sqrt(Math.max(0, s.r * s.r - (u - s.c.x) ** 2)); return s.c.y + s.side * h;
  };
  /* pieces that are functions of u: an arc is parted where it turns back */
  function spans(list) {
    const out = [];
    for (const s of list) {
      if (s.k === 'line') { if (Math.abs(s.a.x - s.b.x) > 0.015) out.push(s.a.x < s.b.x ? { ...s } : { ...s, a: s.b, b: s.a }); continue; }
      if (s.k === 'curve') { s.pts.slice(1).forEach((q, i) => { const p = s.pts[i]; if (Math.abs(p.x - q.x) > 1e-4) out.push({ ...s, k: 'line', pts: null, a: p.x < q.x ? p : q, b: p.x < q.x ? q : p }); }); continue; }
      const a0 = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), cut = [0, Math.abs(s.sweep)], d = Math.sign(s.sweep); for (const w of [0, Math.PI]) { const t = ((d * (w - a0)) % TAU + TAU) % TAU; if (t > 1e-3 && t < Math.abs(s.sweep) - 1e-3) cut.push(t); } cut.sort((p, q) => p - q);
      for (let i = 1; i < cut.length; i++) { const g = (t) => P(s.c.x + s.r * Math.cos(a0 + d * t), s.c.y + s.r * Math.sin(a0 + d * t)), p = g(cut[i - 1]), q = g(cut[i]), m = g((cut[i] + cut[i - 1]) / 2); if (Math.abs(p.x - q.x) > 1e-4) out.push({ ...s, a: p.x < q.x ? p : q, b: p.x < q.x ? q : p, side: Math.sign(m.y - s.c.y) || 1 }); }
    }
    return out;
  }
  function knots(l, tol) { const s = l.slice().sort((a, b) => a - b), out = []; for (const v of s) if (!out.length || v - out[out.length - 1][0] > tol) out.push([v]); else out[out.length - 1].push(v); return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length); }
  /* The half view cut into columns between all corners; in every column the lines lie one above the other and bound cells */
  function columns(list) {
    const S = spans(list), U = []; for (const s of S) U.push(s.a.x, s.b.x); for (const s of list) if (s.k === 'line' && Math.abs(s.a.x - s.b.x) <= 0.015) U.push(s.a.x);
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const a = Math.max(S[i].a.x, S[j].a.x), b = Math.min(S[i].b.x, S[j].b.x); if (b - a < 0.02) continue; const f = (u) => rAt(S[i], u) - rAt(S[j], u); let p = a + 1e-4, q = b - 1e-4, fp = f(p); if (fp * f(q) >= 0) continue; for (let k = 0; k < 40; k++) { const m = (p + q) / 2, fm = f(m); if (fp * fm <= 0) q = m; else { p = m; fp = fm; } } U.push((p + q) / 2); }
    const K = knots(U, 0.03), out = [];
    for (let i = 1; i < K.length; i++) { const a = K[i - 1], b = K[i], m = (a + b) / 2, l = S.filter((s) => s.a.x < m && s.b.x > m).map((s) => ({ s, r: rAt(s, m) })).filter((q) => q.r > 0.02).sort((p, q) => p.r - q.r), one = []; for (const q of l) if (!one.length || q.r - one[one.length - 1].r > 0.03) one.push(q); else if (q.s.role === 'line' && one[one.length - 1].s.role !== 'line') one[one.length - 1] = q; out.push({ a, b, m, lines: one }); }
    return out;
  }
  /* a recess that only one half of the view shows: the outline steps in there while the other half goes on straight. It is no groove around the part but a flat on one side.
   * Gives the half that is whole, and the flats; `odd` when the step in is too short for a flat, like the mouth of a hole */
  function onesided(v, ax) {
    const half = [1, -1].map((up) => { const L = local(v, ax.c, ax.lying, up), l = v.segs.filter((s) => s.role === 'line' && !whole(s)).map(L.piece); return { up, l, col: columns(l.filter((s) => s.a.y > -0.03 || s.b.y > -0.03)) }; }), level = (p) => p && p.s.k === 'line' && Math.abs(p.s.a.y - p.s.b.y) < 0.03;
    const at = (h, u) => { const c = h.col.find((q) => q.a < u && q.b > u); return c && c.lines[c.lines.length - 1]; }, U = knots(half.flatMap((h) => h.col.flatMap((c) => [c.a, c.b])), 0.05), out = [];
    for (let i = 1; i < U.length; i++) {
      const m = (U[i - 1] + U[i]) / 2, p = half.map((h) => at(h, m)); if (!level(p[0]) || !level(p[1]) || Math.abs(p[0].r - p[1].r) < 0.12) continue; const low = p[0].r < p[1].r ? 0 : 1, f = { low, d: p[low].r, r: p[1 - low].r, a: U[i - 1], b: U[i] }, o = out[out.length - 1];
      if (o && o.low === low && Math.abs(o.b - f.a) < 1e-6 && Math.abs(o.d - f.d) < 0.03 && Math.abs(o.r - f.r) < 0.03) o.b = f.b; else out.push(f);
    }
    /* the floor of a recess ends at its walls; a bore that shows through a hole in the wall goes on */
    const real = out.filter((f) => f.b - f.a > 0.3), ends = (f) => half[f.low].l.every((s) => !(s.k === 'line' && Math.abs(s.a.y - f.d) < 0.05 && Math.abs(s.b.y - f.d) < 0.05 && Math.max(s.a.x, s.b.x) > f.a + 0.1 && Math.min(s.a.x, s.b.x) < f.b - 0.1 && (Math.min(s.a.x, s.b.x) < f.a - 0.1 || Math.max(s.a.x, s.b.x) > f.b + 0.1)));
    if (!real.length || real.some((f) => f.low !== real[0].low)) return { flats: [], odd: real }; const up = half[real[0].low].up, ok = (f) => f.b - f.a > 1.5 * (f.r - f.d) && f.d > 0.45 * f.r && ends(f); return { keep: -up, flats: real.filter(ok).map((f) => ({ ...f, up })), odd: real.filter((f) => !ok(f)) };
  }
  function section(v, ax, end, outside, keep) {
    const pick = (up) => { const L = local(v, ax.c, ax.lying, up), all = v.segs.map(L.piece), hatch = v.hatch.map(L.piece); return { L, up, all, hatch: hatch.filter((s) => (s.a.y + s.b.y) / 2 > 0) }; };
    const top = pick(1), low = pick(-1), len = (h) => h.hatch.reduce((n, s) => n + dist(s.a, s.b), 0);
    /* ends of edges that nothing joins: a corner whose chamfer lies under an arrow is whole on the other side of the axis */
    const loose = (h) => { const l = h.all.filter((s) => s.role === 'line' && !whole(s)); return l.flatMap((s) => [s.a, s.b].filter((p) => p.y > 0.3 && !l.some((t) => t !== s && (away(t, p) < 0.1)))).length; }, gaps2 = v.hatch.length ? loose(top) - loose(low) : 0;
    const H = keep ? (keep > 0 ? top : low) : len(low) > 1.15 * len(top) + 1 ? low : len(top) > 1.15 * len(low) + 1 ? top : gaps2 > 1 ? low : gaps2 < -1 ? top : (low.all.filter((s) => s.a.y > 0).length > top.all.filter((s) => s.a.y > 0).length + 2 ? low : top);
    const clip = (s) => s.a.y > -0.03 || s.b.y > -0.03 || (s.k === 'arc' && s.c.y + s.r > 0.03), list = H.all.filter(clip), cut = !outside && len(H) > 4;
    /* an edge that was drawn a little past the start of a rounding ends there */
    for (const s of list) if (s.k === 'line' && s.role === 'line' && Math.abs(s.a.y - s.b.y) < 0.03 && Math.abs(s.a.x - s.b.x) > 3) for (const e of ['a', 'b']) { const t = list.find((o) => o.k === 'arc' && o.role === 'line' && !whole(o) && [[o.a, o.b], [o.b, o.a]].some(([p, q]) => { const d = Math.sign(s[e].x - s[e === 'a' ? 'b' : 'a'].x); return Math.abs(p.y - s[e].y) < 0.05 && (s[e].x - p.x) * d > 0.02 && (s[e].x - p.x) * d < 1.5 && (q.x - s[e].x) * d > 0 && Math.abs(Math.abs(o.c.y - p.y) - o.r) < 0.02 * o.r; })); if (!t || list.some((o) => o !== s && o !== t && o.role === 'line' && away(o, s[e]) < 0.05 && Math.abs(o.a.y - o.b.y) > 0.03)) continue; const p = Math.abs(t.a.y - s[e].y) < 0.05 ? t.a : t.b; s[e] = P(p.x, s[e].y); }
    const known = (r) => !end || end.radii.some((q) => Math.abs(q - r) < 0.15), bores = [];
    /* dashed lines of a hole beside the axis, or the round mouth of a hole from the side, are no bore */
    const aside = (s) => !!end && [1, -1].some((d) => end.holes.some((h) => { const t = h.c.x * d, in2 = (y) => Math.abs(y - t) < h.r + 0.1, rim = (y) => Math.abs(Math.abs(y - t) - h.r) < 0.1; return Math.abs(s.a.y - s.b.y) < 0.03 ? rim(s.a.y) && !end.radii.some((q) => Math.abs(q - s.a.y) < 0.06) : in2(s.a.y) && in2(s.b.y) && (rim(s.a.y) || rim(s.b.y)) && Math.min(Math.abs(s.a.y - t), Math.abs(s.b.y - t)) < h.r - 0.1; }));
    /* short or slanted dashed pieces count when their chain runs into a longer line along the axis: a chamfer or a rounding does, the round mouth of a hole from the side does not */
    const small = new Set(); if (end) {
      const bits = list.filter((s) => s.role === 'hidden' && !(s.k === 'line' && Math.abs(s.a.y - s.b.y) < 0.03 && Math.abs(s.a.x - s.b.x) > 0.35) && !(s.k === 'line' && Math.abs(s.a.x - s.b.x) < 0.03)), long = list.filter((s) => s.k === 'line' && Math.abs(s.a.y - s.b.y) < 0.03 && Math.abs(s.a.x - s.b.x) > 0.35 && known(s.a.y)).flatMap((s) => [s.a, s.b]), left = new Set(bits), touch = (s, t) => [s.a, s.b].some((p) => dist(p, t.a) < 0.06 || dist(p, t.b) < 0.06);
      for (const s0 of bits) { if (!left.has(s0)) continue; left.delete(s0); const g = [s0]; for (let i = 0; i < g.length; i++) for (const t of [...left]) if (touch(g[i], t)) { left.delete(t); g.push(t); } if (!g.some((s) => [s.a, s.b].some((p) => long.some((q) => dist(p, q) < 0.1)))) for (const s of g) small.add(s); }
    }
    const bore = (s) => s.role !== 'hidden' || ((known(s.a.y) || known(s.b.y)) && !small.has(s) && !aside(s));
    const col = columns(cut ? list.filter((s) => s.role === 'line') : list.filter(bore)), lineR = (q, u) => (q ? rAt(q.s, u) : 0), notes = [];
    for (const c of col) c.cells = c.lines.map((q, i) => ({ c, lo: c.lines[i - 1] || null, hi: q, len: new Map(), root: null }));
    if (cut) {
      /* cells that belong together: next to each other, with no line standing between them */
      const walls = list.filter((s) => s.role === 'line' && s.k === 'line' && Math.abs(s.a.x - s.b.x) <= 0.015), root = (q) => { while (q.root) q = q.root; return q; };
      for (let i = 1; i < col.length; i++) { const A = col[i - 1], B = col[i]; if (B.a - A.b > 1e-6) continue; const at = walls.filter((s) => Math.abs(s.a.x - B.a) < 0.05).map((s) => [Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)]);
        for (const p of A.cells) for (const q of B.cells) { const lo = Math.max(lineR(p.lo, B.a), lineR(q.lo, B.a)), hi = Math.min(lineR(p.hi, B.a), lineR(q.hi, B.a)); if (hi - lo < 0.04) continue; let shut = 0; for (const [a, b] of at) shut += Math.max(0, Math.min(b, hi) - Math.max(a, lo)); if (shut < 0.7 * (hi - lo)) { const x = root(p), y = root(q); if (x !== y) y.root = x; } } }
      const areas = new Map(); for (const c of col) for (const q of c.cells) { const r = root(q); if (!areas.has(r)) areas.set(r, { cells: [], area: 0, len: 0, hatch: new Map() }); const g = areas.get(r); g.cells.push(q); q.area = g; g.area += (c.b - c.a) * (lineR(q.hi, c.m) - lineR(q.lo, c.m)); }
      for (const s of H.hatch) { const l = dist(s.a, s.b), n = Math.max(2, Math.ceil(l / 0.25)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, u = s.a.x + (s.b.x - s.a.x) * t, r = s.a.y + (s.b.y - s.a.y) * t, c = col.find((q) => u >= q.a && u < q.b), q = c && c.cells.find((e) => r > lineR(e.lo, u) && r < lineR(e.hi, u)); if (q) q.area.hatch.set(s, (q.area.hatch.get(s) || 0) + l / n); } }
      for (const g of areas.values()) { const by = new Map(); for (const [s, l] of g.hatch) { const w = Math.round(angle(s) * 180 / Math.PI) % 180; by.set(w, (by.get(w) || 0) + l); } const w = [...by].sort((p, q) => q[1] - p[1])[0]; if (!w) continue; const t = w[0] * Math.PI / 180, own = [...g.hatch].filter(([s]) => Math.abs(angle(s) * 180 / Math.PI - w[0]) < 2.5), d = knots(own.map(([s]) => -s.a.x * Math.sin(t) + s.a.y * Math.cos(t)), 0.05), gaps = d.slice(1).map((v, i) => v - d[i]), m = gaps.length > 1 ? median(gaps) : median(own.map(([s]) => s.pitch)); g.kind = { w: w[0], m, sure: gaps.length > 1, cross: [...by].filter(([o]) => { const d = Math.abs(o - w[0]); return Math.min(d, 180 - d) > 20; }).reduce((n, [, l]) => n + l, 0) > 0.5 * w[1] }; g.len = own.reduce((x, [, l]) => x + l, 0) * m; }
      const full = [...areas.values()].filter((g) => g.len > 0.45 * g.area), shown = new Set(full.flatMap((g) => g.cells.map((q) => q.c))), long = (l) => l.reduce((n, c) => n + c.b - c.a, 0); if (long([...shown]) < 0.5 * long(col)) return section(v, ax, end, true, keep);      // a hatched band on an outside view
      /* a hole beside the axis that the section runs through: the part goes on around it */
      if (end) for (const g of areas.values()) if (!full.includes(g)) { const c = g.cells[0], lo = lineR(c.lo, c.c.m), hi = lineR(c.hi, c.c.m), h = end.holes.find((o) => Math.abs(Math.hypot(o.c.x, o.c.y) - o.r - lo) < 0.2 && Math.abs(Math.hypot(o.c.x, o.c.y) + o.r - hi) < 0.2), side = h && full.find((f) => f.cells.some((q) => q.c === c.c && (q.hi === c.lo || q.lo === c.hi))); if (side) { g.kind = side.kind; g.filled = true; bores.push({ h, a: Math.min(...g.cells.map((q) => q.c.a)), b: Math.max(...g.cells.map((q) => q.c.b)) }); } }
      /* the tip of a drill, beyond the end of such a hole */
      for (const b of bores) for (const g of areas.values()) if (!g.filled && !full.includes(g)) { const m = Math.hypot(b.h.c.x, b.h.c.y), x = g.cells.map((q) => q.c.a), y = g.cells.map((q) => q.c.b), lo = Math.min(...x), hi = Math.max(...y); if ((Math.abs(lo - b.b) < 0.05 || Math.abs(hi - b.a) < 0.05) && hi - lo < b.h.r && g.cells.every((q) => lineR(q.lo, q.c.m) > m - b.h.r - 0.1 && lineR(q.hi, q.c.m) < m + b.h.r + 0.1)) { const f = [...areas.values()].find((o) => o.filled && o.cells.some((q) => q.c.a === b.a)); g.kind = (f || full[0]).kind; g.filled = true; b.tip = true; } }
      full.push(...[...areas.values()].filter((g) => g.filled));
      /* areas with the same hatching that lie against each other are one part */
      const alike = (p, q) => p.cross === q.cross && (Math.abs(p.w - q.w) < 2.5 || (p.cross && Math.abs(Math.abs(p.w - q.w) - 90) < 2.5)) && (!p.sure || !q.sure || Math.abs(p.m - q.m) < 0.15 * Math.max(p.m, q.m)), bodies = full.sort((p, q) => q.area - p.area).map((g) => [g]), near = (g, h) => g.cells.some((p) => h.cells.some((q) => (p.c === q.c && (p.hi === q.lo || p.lo === q.hi)) || (Math.abs(p.c.b - q.c.a) < 1e-6 || Math.abs(q.c.b - p.c.a) < 1e-6) && Math.min(lineR(p.hi, p.c.b), lineR(q.hi, p.c.b)) - Math.max(lineR(p.lo, p.c.b), lineR(q.lo, p.c.b)) > 0.05));
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) if (alike(bodies[i][0].kind, bodies[j][0].kind) && bodies[i].some((g) => bodies[j].some((h) => near(g, h)))) { bodies[i].push(...bodies[j]); bodies.splice(j, 1); j = i; }
      return { H, col, cut, notes, bores, bodies: bodies.map((g) => outline(col, new Set(g.flatMap((a) => a.cells)))) };
    }
    /* an outside view: everything under the outermost line, less what dashed lines show inside */
    const mine = new Set(); let two = false;
    for (const c of col) { const o = c.lines.filter((q) => q.s.role === 'line').pop(); if (!o) continue; const h = c.lines.filter((q) => q.s.role === 'hidden' && q.r < o.r - 0.03); if (h.length > 1) two = true; const cell = { c, lo: h[0] || null, hi: o }; c.cells = [cell]; mine.add(cell); }
    if (two) notes.push('several hidden lines lie above each other: the innermost one was taken as the bore');
    return { H, col, cut, notes, bores, bodies: [outline(col, mine)] };
  }
  /* the outline of a set of cells: closed runs of pieces */
  function outline(col, mine) {
    const pieces = [], at = (q, u) => (q ? rAt(q.s, u) : 0), add = (a, b, s) => { if (dist(a, b) > 1e-6) pieces.push({ a, b, s, sweep: s && s.k === 'arc' ? turn(a, b, s) : 0 }); }, turn = (a, b, s) => { const d = Math.atan2(b.y - s.c.y, b.x - s.c.x) - Math.atan2(a.y - s.c.y, a.x - s.c.x), g = -s.side * Math.sign(b.x - a.x); return g > 0 ? ((d % TAU) + TAU) % TAU : -(((-d % TAU) + TAU) % TAU); };
    col.forEach((c, i) => {
      const l = c.cells.filter((q) => mine.has(q)), prev = i && Math.abs(col[i - 1].b - c.a) < 1e-6 ? col[i - 1].cells.filter((q) => mine.has(q)) : [];
      for (const q of l) { if (!l.some((o) => o.hi === q.lo)) add(P(c.a, at(q.lo, c.a)), P(c.b, at(q.lo, c.b)), q.lo && q.lo.s); if (!l.some((o) => o.lo === q.hi)) add(P(c.b, at(q.hi, c.b)), P(c.a, at(q.hi, c.a)), q.hi.s); }
      const ends = (set, u) => { const t = []; for (const q of set) t.push([at(q.lo, u), 1], [at(q.hi, u), -1]); return t; }, side = (A, B, u) => { const e = [...ends(A, u).map(([r, d]) => [r, d, 0]), ...ends(B, u).map(([r, d]) => [r, 0, d])].sort((p, q) => p[0] - q[0]); let x = 0, y = 0, from = null; for (const [r, d, f] of e) { const was = (x > 0) - (y > 0); if (was && from !== null && r - from > 1e-6) { if (was > 0) add(P(u, from), P(u, r)); else add(P(u, r), P(u, from)); } x += d; y += f; from = r; } };
      side(prev, l, c.a); const next = col[i + 1]; if (!next || Math.abs(next.a - c.b) > 1e-6) side(l, [], c.b);
    });
    const loops = [], left = pieces.slice();
    while (left.length) {
      const run = [left.shift()];
      for (;;) { const e = run[run.length - 1].b; if (run.length > 1 && dist(e, run[0].a) < 0.05) break; let k = -1, best = 0.06; left.forEach((q, i) => { const d = dist(q.a, e); if (d < best) { best = d; k = i; } }); if (k < 0) break; run.push(left.splice(k, 1)[0]); }
      if (run.length > 2 && dist(run[run.length - 1].b, run[0].a) < 0.08) loops.push(tidy(run));
    }
    return loops.sort((p, q) => Math.abs(area(q)) - Math.abs(area(p)));
  }
  const area = (l) => l.reduce((s, q) => s + q.a.x * q.b.y - q.b.x * q.a.y, 0) / 2;
  /* pieces of one line or one arc that follow each other become one */
  function tidy(run) {
    const l = run.map((p) => ({ ...p, arc: p.s && p.s.k === 'arc' ? p.s : null })), join = (p, q) => (p.arc && q.arc ? dist(p.arc.c, q.arc.c) < 0.03 && Math.abs(p.arc.r - q.arc.r) < 0.03 : !p.arc && !q.arc && off({ a: p.a, b: q.b }, p.b) < 0.008 && (p.b.x - p.a.x) * (q.b.x - q.a.x) + (p.b.y - p.a.y) * (q.b.y - q.a.y) > 0);
    for (let i = 0; i < l.length && l.length > 2;) { const j = (i + 1) % l.length; if (join(l[i], l[j])) { l[i].b = l[j].b; l[i].sweep += l[j].sweep; l.splice(j, 1); if (j < i) i--; } else i++; }
    for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; const m = P((p.b.x + q.a.x) / 2, (p.b.y + q.a.y) / 2); p.b = m; q.a = m; }
    return l;
  }

  /* ================= the written sizes ================= */
  const nice = (v, tol) => { for (const s of [1, 0.5, 0.25, 0.1, 0.05, 0.02, 0.01, 0.005, 0.001]) { const r = Math.round(v / s) * s; if (Math.abs(r - v) <= tol) return +r.toFixed(6); } return +v.toFixed(6); };
  /* Places along one direction (paper), distances between some of them (real): the real place of each. A place without a size of its own goes
   * in proportion between its neighbours. Returns the places and the sizes that contradict the others */
  function places(at, links, k, tol) {
    const n = at.length, g = at.map((_, i) => i), pos = at.map(() => 0), bad = [], used = [], members = (id) => g.map((v, i) => (v === id ? i : -1)).filter((i) => i >= 0);
    for (const l of links.slice().sort((a, b) => (a.loose ? 1 : 0) - (b.loose ? 1 : 0) || at[b.j] - at[b.i] - at[a.j] + at[a.i])) {
      if (l.i === l.j) { bad.push(l); continue; } const d = pos[l.j] - pos[l.i];
      if (g[l.i] === g[l.j]) { if (Math.abs(d - l.v) > 0.01 * l.v + 1e-6) bad.push(l); else used.push(l); continue; }
      const move = l.v - d, from = g[l.j], to = g[l.i], M = members(from), T = members(to), all = [...M.map((i) => [at[i], pos[i] + move]), ...T.map((i) => [at[i], pos[i]])].sort((a, b) => a[0] - b[0]);
      if (all.some((q, i) => i && q[1] < all[i - 1][1] - 1e-9)) { bad.push(l); continue; } for (const i of M) { pos[i] += move; g[i] = to; } used.push(l);
    }
    const sets = [...new Set(g)].map(members).filter((m) => m.length > 1).sort((a, b) => b.length - a.length || at[b[b.length - 1]] - at[b[0]] - at[a[a.length - 1]] + at[a[0]]), known = new Map(); if (sets.length) for (const i of sets[0]) known.set(i, pos[i]);
    const guess = (x) => { const K = [...known].map(([i, v]) => [at[i], v]).sort((a, b) => a[0] - b[0]); if (!K.length) return x * k; if (x <= K[0][0]) return K[0][1] - (K[0][0] - x) * k; const e = K[K.length - 1]; if (x >= e[0]) return e[1] + (x - e[0]) * k; const j = K.findIndex((q) => q[0] >= x), a = K[j - 1], b = K[j]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
    for (const m of sets.slice(1)) {      // a group of sizes without a link to the others: placed by its middle
      const c = m.map((i) => guess(at[i]) - pos[i]).reduce((a, b) => a + b, 0) / m.length, set = m.map((i) => [i, nice(pos[i] + c - pos[m[0]], tol) + pos[m[0]]]), all = [...known, ...set].map(([i, v]) => [at[i], v]).sort((a, b) => a[0] - b[0]);
      if (all.some((q, i) => i && q[1] < all[i - 1][1] - 1e-9)) { for (const l of links) if (m.includes(l.i) && !bad.includes(l)) { bad.push(l); used.splice(used.indexOf(l), 1); } } else for (const [i, v] of set) known.set(i, v);
    }
    const out = at.map((x, i) => (known.has(i) ? known.get(i) : null)); at.forEach((x, i) => { if (out[i] === null) out[i] = { g: guess(x) }; }); const zero = Math.min(...out.map((v) => (typeof v === 'number' ? v : v.g)));
    return { known, zero, pos: out.map((v) => (typeof v === 'number' ? +(v - zero).toFixed(9) : nice(v.g - zero, tol))), used, bad };
  }
  /* the half outlines of a turned view with the sizes of the drawing */
  function sized(v, ax, sec, V, S) {
    const { q } = sec.H.L, k = v.k, all = sec.bodies.flat(2), pts = all.flatMap((p) => [p.a, p.b]), tolU = 0.02 * k + 1e-6, spoken = [], notes = [];
    const U = knots([...pts.map((p) => p.x), ...(sec.more || [])], 0.06), R = knots(pts.map((p) => p.y).filter((r) => r > 0.05), 0.04), nearest = (l, x) => l.reduce((b, v, i) => (Math.abs(v - x) < Math.abs(l[b] - x) ? i : b), 0);
    const dims = v.dims.filter((d) => d.q).map((d) => ({ d, p: q(d.p), q: q(d.q), feet: d.feet.map(q) })), links = [], round = [];
    for (const m of dims) {
      if (Math.abs(m.p.y - m.q.y) < 0.06) { const [a, b] = m.p.x < m.q.x ? [m.p, m.q] : [m.q, m.p], i = nearest(U, a.x), j = nearest(U, b.x); if (Math.abs(U[i] - a.x) < 0.5 && Math.abs(U[j] - b.x) < 0.5 && i !== j) links.push({ i, j, v: m.d.v, loose: m.d.loose || Math.abs(U[i] - a.x) + Math.abs(U[j] - b.x) > 0.25, d: m.d }); }
      else if (Math.abs(m.p.x - m.q.x) < 0.06 && Math.abs(m.p.y + m.q.y) < 0.35) round.push(m);
    }
    const P1 = places(U, links, k, tolU); spoken.push(...P1.used.map((l) => l.d));
    /* a diameter belongs to the line that its arrows, or the thin lines from them, lead to */
    const claims = []; for (const m of round) {
      const r = Math.abs(m.p.y - m.q.y) / 2, foot = m.feet.map((f) => f.x); let best = null;
      for (const p of all) { const lo = Math.min(p.a.x, p.b.x), hi = Math.max(p.a.x, p.b.x); for (const e of [p.a, p.b]) { if (e.y < 0.05 || Math.abs(e.y - r) > Math.max(0.15, Math.min(0.5, 0.1 * r))) continue; const c = Math.abs(e.y - r) + 0.06 * Math.min(...foot.map((x) => Math.max(lo - x, 0, x - hi))); if (!best || c < best.c) best = { c, i: nearest(R, e.y), u: e.x }; } }
      if (best) { claims.push({ i: best.i, u: best.u, v: m.d.v / 2, d: m.d }); spoken.push(m.d); }
    }
    const one = new Map(); for (const c of claims) { if (!one.has(c.i)) one.set(c.i, []); one.get(c.i).push(c); } let line = [...one].map(([i, l]) => ({ r: R[i], v: l[0].v, i })).sort((a, b) => a.r - b.r);
    { const best = line.map(() => 1), prev = line.map(() => -1); line.forEach((a, i) => line.slice(0, i).forEach((b, j) => { if (b.v < a.v && best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; } })); let e = best.indexOf(Math.max(...best)); const keep = []; while (e >= 0 && line.length) { keep.unshift(line[e]); e = prev[e]; } line = keep; }
    const guess = (r) => { const K = [{ r: 0, v: 0 }, ...line], e = K[K.length - 1]; if (r >= e.r) return e.v + (r - e.r) * k; const j = K.findIndex((q) => q.r >= r), a = K[j - 1], b = K[j]; return a.v + (b.v - a.v) * (r - a.r) / (b.r - a.r); };
    /* diameters that stand in a detail view, where they fit */
    const other = V.filter((o) => o !== v).flatMap((o) => o.dims.filter((d) => d.q && !spoken.includes(d) && (d.kind === 'dia'))), free = R.map((r, i) => i).filter((i) => !one.has(i));
    for (const d of other) { const c = free.filter((i) => !one.has(i)).map((i) => ({ i, e: Math.abs(guess(R[i]) - d.v / 2) })).sort((a, b) => a.e - b.e)[0]; if (c && c.e < 0.012 * d.v / 2 + 1e-6) { one.set(c.i, [{ i: c.i, u: 0, v: d.v / 2, d }]); spoken.push(d); } }
    const radius = (r, u) => { if (r < 0.05) return 0; const i = nearest(R, r), l = one.get(i); return l ? l.reduce((b, c) => (Math.abs(c.u - u) < Math.abs(b.u - u) ? c : b)).v : nice(guess(R[i]), tolU); };
    /* written angles: of the two ends of a slope the one without a size of its own moves until the angle is right */
    const D = 180 / Math.PI, slopes = all.filter((p) => !p.arc && Math.abs(p.a.x - p.b.x) > 0.05 && Math.abs(p.a.y - p.b.y) > 0.05).map((p) => ({ p, w: Math.atan2(Math.abs(p.a.y - p.b.y), Math.abs(p.a.x - p.b.x)) * D, i: nearest(U, p.a.x), j: nearest(U, p.b.x) })), moved = new Set();
    for (const t of S ? S.texts : []) {
      if (!t.size || t.sheet || (t.size.kind !== 'ang' && t.size.kind !== 'cham')) continue; const near = (e) => { const m = q(t.mid); return Math.min(away({ k: 'line', a: e.p.a, b: e.p.b }, m), away({ k: 'line', a: P(e.p.a.x, -e.p.a.y), b: P(e.p.b.x, -e.p.b.y) }, m)); };
      if (t.size.kind === 'cham') { const c = slopes.filter((e) => Math.min(Math.abs(e.w - t.size.ang), Math.abs(90 - e.w - t.size.ang)) < 1.5 && [Math.abs(e.p.a.x - e.p.b.x), Math.abs(e.p.a.y - e.p.b.y)].some((l) => Math.abs(l * k / t.size.v - 1) < 0.04)); if (c.length) { spoken.push({ t, text: t.size.text }); continue; } }
      const v = t.size.kind === 'cham' ? t.size.ang : t.size.v, fits = slopes.map((e) => ({ e, w: [v / 2, 90 - v / 2, v, 90 - v].find((w) => Math.abs(w - e.w) < 1.2), d: near(e) })).filter((q) => q.w !== undefined).sort((x, y) => x.d - y.d); if (!fits.length || fits[0].d > 40) continue; let ok = true;
      for (const { e, w } of fits.filter((q) => q.d < fits[0].d + 4)) {
        const dr = Math.abs(radius(e.p.a.y, e.p.a.x) - radius(e.p.b.y, e.p.b.x)), du = dr / Math.tan(w / D), free = [e.i, e.j].filter((i) => !P1.known.has(i) && !moved.has(i)), now = Math.abs(P1.pos[e.i] - P1.pos[e.j]); if (Math.abs(now - du) <= tolU + 0.004 * du) { moved.add(e.i); moved.add(e.j); continue; }
        if (!free.length || e.i === e.j) { ok = false; continue; } const i = free.length === 1 ? free[0] : (e.p.a.y > e.p.b.y ? e.i : e.j), o = i === e.i ? e.j : e.i, x = P1.pos[o] + Math.sign(U[i] - U[o]) * du, d = x - P1.pos[i], dir = Math.sign(d), push = [i]; let g = i + dir;
        while (P1.pos[g] !== undefined && dir * (P1.pos[g] - (P1.pos[g - dir] + d)) < -1e-9 && !P1.known.has(g) && !moved.has(g)) { push.push(g); g += dir; }      // what lies in the way and has no size either goes along
        if (P1.pos[g] !== undefined && dir * (P1.pos[g] - (P1.pos[g - dir] + d)) < -1e-9) { ok = false; continue; } for (const n of push) P1.pos[n] = +(P1.pos[n] + d).toFixed(6); moved.add(i); moved.add(o);
      }
      if (ok) spoken.push({ t, text: t.size.text });
    }
    /* radii of rounded corners */
    const bows = new Map(); for (const d of v.dims) if (d.kind === 'rad' && d.at) { const a = q(d.at), arcs = all.filter((p) => p.arc).map((p) => ({ p, e: away(p.arc, a) })).concat(all.filter((p) => p.arc).map((p) => ({ p, e: Math.abs(dist(P(a.x, -a.y), p.arc.c) - p.arc.r) }))).sort((x, y) => x.e - y.e)[0]; if (arcs && arcs.e < 0.4) { const r0 = arcs.p.arc.r; for (const p of all) if (p.arc && Math.abs(p.arc.r - r0) < 0.04 && (d.n > 1 || p.arc.from === arcs.p.arc.from || dist(p.arc.c, arcs.p.arc.c) < 0.05)) bows.set(p, d.v); spoken.push(d); } }
    const real = (p) => P(P1.pos[nearest(U, p.x)], radius(p.y, p.x));
    const bodies = sec.bodies.map((b) => b.map((l) => { const out = { pts: [], bulges: [] }; for (const p of l) { const a = real(p.a), b = real(p.b), L = dist(a, b); if (L < 1e-9) continue; let g = p.arc ? Math.tan(p.sweep / 4) : 0; const r = bows.get(p); if (r && L <= 2 * r) g = Math.sign(g) * Math.tan(Math.asin(L / 2 / r) / 2); out.pts.push(a); out.bulges.push(g); } return out; }).filter((l) => l.pts.length > 2 || (l.pts.length === 2 && l.bulges.some((g) => g))));
    return { bodies, U, pos: P1.pos, radius, bad: P1.bad.map((l) => l.d), used: [...new Set(spoken)], notes, idle: round.map((m) => m.d).filter((d) => !spoken.includes(d)) };
  }

  /* What a turned part would lack: visible lines along most of it that are no edge of it, such as a bore when the
   * hatching was not recognised, and diameters across the axis that belong to no edge. As diameters. With a view from the end (ended) lines may be flats or holes beside the axis: then only the diameters count */
  function lost(sec, z, k, ended) {
    const edges = sec.bodies.flat(2).filter((p) => !p.s || p.s.k === 'line').filter((p) => Math.abs(p.a.y - p.b.y) < 0.05), wide = z.U[z.U.length - 1] - z.U[0], runs = new Map(), out = z.idle.map((d) => ({ v: d.v, text: d.text })); if (ended) return out;
    for (const s of sec.H.all) if (s.role === 'line' && s.k === 'line' && Math.abs(s.a.y - s.b.y) < 0.05 && s.a.y > 0.3) { const key = [...runs.keys()].find((r) => Math.abs(r - s.a.y) < 0.1); runs.set(key === undefined ? s.a.y : key, (runs.get(key) || 0) + Math.abs(s.a.x - s.b.x)); }
    for (const [r, l] of runs) if (l > 0.6 * wide && !edges.some((p) => Math.abs(p.a.y - r) < 0.12) && !out.some((d) => Math.abs(d.v / (2 * r * k) - 1) < 0.35)) out.push({ v: 2 * r * k, text: '' });
    return out;
  }

  /* what the section says about places: u on the paper in real size, the lines along the axis at a height t, written diameters */
  function measures(v, sec, z, S, used) {
    const k = v.k, tol = 0.02 * k + 1e-6, L = sec.H.L, up = sec.H.up, segs = v.segs.map((s) => ({ s, a: L.q(s.a), b: L.q(s.b) })).filter((q) => q.s.k === 'line' && Math.abs(q.a.y - q.b.y) < 0.03);      // both halves: lines along the axis
    const uAt = (u) => { let j = 0; z.U.forEach((x, i) => { if (Math.abs(x - u) < Math.abs(z.U[j] - u)) j = i; }); if (Math.abs(z.U[j] - u) < 0.2) return z.pos[j]; let i = z.U.findIndex((x) => x > u); if (i <= 0) i = i === 0 ? 1 : z.U.length - 1; return nice(z.pos[i - 1] + (z.pos[i] - z.pos[i - 1]) * (u - z.U[i - 1]) / (z.U[i] - z.U[i - 1]), tol); };
    const along = (t) => segs.filter((q) => Math.abs(q.a.y * up - t) < 0.13).map((q) => [Math.min(q.a.x, q.b.x), Math.max(q.a.x, q.b.x)]), join = (l) => { const o = []; for (const q of l.sort((x, y) => x[0] - y[0])) if (o.length && q[0] < o[o.length - 1][1] + 0.1) o[o.length - 1][1] = Math.max(o[o.length - 1][1], q[1]); else o.push(q.slice()); return o; }, longest = (l) => l.sort((x, y) => y[1] - y[0] - x[1] + x[0])[0];
    const outer = (c) => { const l = c.lines.filter((q) => q.s.role === 'line'); return l.length ? l[l.length - 1].r : 0; };
    const written = (paper, kind) => { const d = S.texts.filter((t) => t.size && t.size.kind === kind && !t.sheet && Math.abs(t.size.v / (kind === 'dia' ? 2 : 1) / (paper * k) - 1) < 0.03).sort((a, b) => Math.abs(a.size.v / 2 / paper / k - 1) - Math.abs(b.size.v / 2 / paper / k - 1))[0]; if (d) used.add(d); return d ? d.size.v / (kind === 'dia' ? 2 : 1) : null; };
    return { uAt, along, join, longest, outer, written, whole0: z.U[0], whole1: z.U[z.U.length - 1] };
  }

  /* The side view for reading its half outline: without the lines of a slit; dashes that were drawn one by one are whole lines; and hidden lines of a
   * bore that were drawn a little beside the circle of the view from the end go to that circle, which has the size */
  function matched(v, ax, end, cuts) {
    const n = ax.lying ? 'y' : 'x', m = ax.lying ? 'x' : 'y', level = (s) => s.k === 'line' && (ax.lying ? flat(s) : upright(s)), at = (s) => Math.abs((s.a[n] + s.b[n]) / 2 - ax.c), gone = new Set(cuts.flatMap((c) => c.lines)), rows = v.segs.filter((s) => level(s) && (s.role === 'line' || s.role === 'hidden')), wide = ax.lying ? v.box.x2 - v.box.x1 : v.box.y2 - v.box.y1, put = [];
    /* a dashed line can end with a gap: it still goes on to the edge that is there */
    const walls = v.segs.filter((s) => s.role === 'line' && s.k === 'line' && (ax.lying ? upright(s) : flat(s))).map((s) => (s.a[m] + s.b[m]) / 2), reach = (t, far) => { const w = walls.reduce((b, e) => (Math.abs(e - t) < Math.abs(b - t) ? e : b), Infinity); return Math.abs(w - t) < far ? w : t; };
    const chains = new Map(); for (const s of rows) if (s.role === 'hidden' && s.chain) { const key = `${Math.round(s.a[n] * 10)}`; if (!chains.has(key)) chains.set(key, []); chains.get(key).push(s); }
    for (const l of chains.values()) { l.sort((p, q) => Math.min(p.a[m], p.b[m]) - Math.min(q.a[m], q.b[m])); let run = [l[0]]; const lo = (s) => Math.min(s.a[m], s.b[m]), hi = (s) => Math.max(s.a[m], s.b[m]), flush = () => { if (run.length > 2) { const far = 1.15 * Math.max(...run.slice(1).map((s, i) => lo(s) - hi(run[i]))) + 0.1; const p = { ...run[0].a, [m]: reach(lo(run[0]), far) }, q = { ...run[0].a, [m]: reach(Math.max(...run.map(hi)), far) }; put.push({ ...run[0], a: p, b: q, box: [p, q] }); for (const s of run) gone.add(s); } }; for (const s of l.slice(1)) if (lo(s) - Math.max(...run.map(hi)) < (s.chain === run[0].chain ? 4.5 : 1.3)) run.push(s); else { flush(); run = [s]; } flush(); }
    const segs = [...v.segs.filter((s) => !gone.has(s)), ...put], lines = segs.filter((s) => level(s) && (s.role === 'line' || s.role === 'hidden')), to = new Map();
    for (const r of end.radii) { if (r < 0.3 || lines.some((s) => Math.abs(at(s) - r) < 0.15)) continue; const near = lines.filter((s) => s.role === 'hidden' && Math.abs(at(s) - r) < 0.06 * r && !end.radii.some((q) => Math.abs(q - at(s)) < 0.15)); for (const up of [1, -1]) { const l = near.filter((s) => (s.a[n] - ax.c) * up > 0); if (l.length && Math.max(...l.map((s) => s.a[n])) - Math.min(...l.map((s) => s.a[n])) < 0.05 && l.reduce((w, s) => w + dist(s.a, s.b), 0) > 0.6 * wide) for (const s of l) to.set(s, ax.c + up * r); } }
    return gone.size || to.size ? { ...v, segs: segs.map((s) => (to.has(s) ? { ...s, a: { ...s.a, [n]: to.get(s) }, b: { ...s.b, [n]: to.get(s) } } : s)) } : v;
  }
  /* A slanting slit through the wall of a ring, as spring rings have it: two parallel lines right across the side view, from one face to the other.
   * They are visible, so the slit is in the near half; it goes through both walls only where the view from the end shows it on both sides */
  function slits(v, ax, end) {
    const L = local(v, ax.c, ax.lying, 1), square = v.segs.filter((s) => s.role === 'line' && s.k === 'line' && (flat(s) || upright(s))).flatMap((s) => [L.q(s.a).x, L.q(s.b).x]), u0 = Math.min(...square), u1 = Math.max(...square), out = [], had = new Set();
    const l = v.segs.filter((s) => s.role === 'line' && s.k === 'line' && !flat(s) && !upright(s)).map((s) => ({ s, a: L.q(s.a), b: L.q(s.b) })).map((o) => (o.a.x < o.b.x ? o : { ...o, a: o.b, b: o.a })).filter((o) => Math.abs(o.a.x - u0) < 0.5 && Math.abs(u1 - o.b.x) < 0.5);
    for (const p of l) for (const q of l) {
      if (p === q || had.has(p) || had.has(q)) continue; const wp = Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x), wq = Math.atan2(q.b.y - q.a.y, q.b.x - q.a.x), g = (off({ a: p.a, b: p.b }, q.a) + off({ a: p.a, b: p.b }, q.b)) / 2; if (Math.abs(wp - wq) > 0.012 || Math.abs(wp) < 0.12 || Math.abs(wp) > 1.45 || g < 0.15 || g > 0.35 * ax.half) continue;
      const w = (wp + wq) / 2, mid = P((p.a.x + p.b.x + q.a.x + q.b.x) / 4, (p.a.y + p.b.y + q.a.y + q.b.y) / 4); had.add(p); had.add(q); out.push({ lines: [p.s, q.s], u0, u1, w, g, t: mid.y + Math.tan(w) * ((u0 + u1) / 2 - mid.x) });
    }
    return out;
  }
  function slitOp(v, ax, end, o, uAt, k, tol, S, used) {
    const L = local(v, ax.c, ax.lying, 1), b = v.box, D = 180 / Math.PI, near = (e) => e.mid.x > b.x1 - 40 && e.mid.x < b.x2 + 40 && e.mid.y > b.y1 - 40 && e.mid.y < b.y2 + 40; let w = o.w;
    const t = S.texts.find((e) => e.size && e.size.kind === 'ang' && !e.sheet && near(e) && [Math.abs(w) * D, 90 - Math.abs(w) * D].some((q) => Math.abs(q - e.size.v) < 1)); if (t) { const e = t.size.v / D; w = Math.sign(w) * (Math.abs(Math.abs(w) - e) < 0.02 ? e : Math.PI / 2 - e); used.add({ t, text: t.size.text }); }
    const across = v.dims.find((d) => { if (!d.q || Math.abs(d.v / (o.g * k) - 1) > 0.05) return false; const p = L.q(d.p), q = L.q(d.q); return Math.abs((q.x - p.x) * Math.cos(w) + (q.y - p.y) * Math.sin(w)) < 0.05 * dist(p, q); }); if (across) used.add(across);
    const at = end.view.segs.filter((s) => (s.role === 'line' || s.role === 'hidden') && s.k === 'line').map((s) => [end.q(s.a), end.q(s.b)]).filter(([p, q]) => Math.abs(p.x - q.x) < 0.05 && Math.abs(p.y - q.y) > 0.2).map(([p, q]) => Math.sign(p.y + q.y));
    return { op: 'slit', u: (uAt(o.u0) + uAt(o.u1)) / 2, t: Math.abs(o.t) < 0.15 ? 0 : nice(o.t * k, tol), w, wide: across ? across.v : nice(o.g * k, tol), through: at.includes(1) && at.includes(-1) };
  }

  /* A hexagon without a view from the end. The side view shows three of its sides, with two edges half as far out as the outline; or two sides, with an edge on the axis, or a text that says that the width is across flats */
  function flanks(v, sec, S, k, { along, join, longest, outer }) {
    if (sec.cut) return []; const out = [], af = S.texts.filter((t) => /\bHEX|\bA\s?\/?\s?F\b|ACROSS\s+FLATS|\bSW\s?\d/i.test(t.s)).flatMap((t) => (t.s.match(/\d+(?:\.\d+)?/g) || []).map(Number)), says = (x) => af.some((a) => Math.abs(a / (x * k) - 1) < 0.012);
    for (const W of knots(sec.col.map(outer), 0.05)) {
      const run = join(sec.col.filter((c) => Math.abs(outer(c) - W) < 0.06).map((c) => [c.a, c.b])); if (!run.length || W < 1) continue; const [a, b] = longest(run), cover = (t) => join(along(t)).reduce((n, [p, q]) => n + Math.max(0, Math.min(q, b) - Math.max(p, a)), 0) / (b - a);
      if (b - a > 0.5 && cover(W / 2) > 0.6 && cover(-W / 2) > 0.6) out.push({ d: (W * Math.sqrt(3)) / 2, w: Math.PI / 6, wide: W, alone: true }); else if (b - a > 0.5 && b - a < 1.6 * W && (says(2 * W) || (cover(0) > 0.8 && join(along(0)).reduce((n, [p, q]) => n + q - p, 0) < 1.1 * (b - a)))) out.push({ d: W, w: 0, wide: W, alone: true });      // an edge on the axis, on the head alone, stands between two of the sides
    }
    return out;
  }
  /* The hexagon h as a piece of the outside: where the outline of the side view is as wide as it. There the turned outline goes in to a core well inside the flats (a cylinder that only
   * touches them is hard for the kernel), and the prism is added with the cone of its chamfer. null when no such place is there, or when lines inside a wider step show that it is a recess */
  function headOf(h, z, sec, end, S, { along, join, longest, outer, uAt, whole0, whole1 }, k, tol, used, notes) {
    const far = (2 * h.d) / Math.sqrt(3), t = h.pts ? h.pts.map((p) => p.x) : [], level = (c) => { const q = c.lines.filter((e) => e.s.role === 'line').pop(); return q && q.s.k === 'line' && Math.abs(q.s.a.y - q.s.b.y) < 0.05; };
    let W = 0, span = null; for (const w of h.wide ? [h.wide] : [Math.max(...t), h.d, far]) { const run = join(sec.col.filter((c) => level(c) && Math.abs(outer(c) - w) < 0.12).map((c) => [c.a, c.b])); if (run.length && longest(run)[1] - longest(run)[0] > 0.3) { W = w; span = longest(run); break; } } if (!span) return null;
    if (end && end.radii.some((r) => Math.abs(r - W) < 0.08)) { const wider = sec.col.filter((c) => outer(c) > W + 0.15), inside = (r) => wider.reduce((n, c) => n + Math.max(0, Math.min(c.b, r[1]) - Math.max(c.a, r[0])), 0) > 0.7 * (r[1] - r[0]); if ([...new Set(t.map((x) => +x.toFixed(1)))].filter((x) => Math.abs(x) > 0.3).some((x) => join(along(x)).some((r) => r[1] - r[0] > 0.4 && inside(r)))) return null; }
    const say = S.dims.filter((d) => d.q && Math.abs(d.v / (2 * h.d * k) - 1) < 0.02 && (!end || d.view === end.view || Math.abs(W - h.d) < 0.1)).sort((p, q) => (q.view === (end && end.view)) - (p.view === (end && end.view)))[0], text = say ? null : S.texts.filter((e) => e.size && !e.sheet && Math.abs(e.size.v / (2 * h.d * k) - 1) < 0.008).sort((p, q) => Math.abs(p.size.v / (2 * h.d * k) - 1) - Math.abs(q.size.v / (2 * h.d * k) - 1))[0]; if (say) used.add(say); if (text) used.add({ t: text, text: text.size.text });
    const D = say ? say.v / 2 : text ? text.size.v / 2 : Math.abs(W - h.d) < 0.1 ? z.radius(W, span[0]) : nice(h.d * k, tol), core = 0.8 * D, R = (2 * D) / Math.sqrt(3), real = z.radius(W, span[0]), a = uAt(span[0]), b = uAt(span[1]); if (h.alone) notes.push(`a hexagon ${+(2 * D).toFixed(2)} across flats was read from the side view alone: compare it with the drawing`);
    const cap = end ? end.radii.filter((r) => r > 0.86 * h.d && r < 1.01 * h.d).pop() : 0, free = (x) => Math.abs(x - uAt(whole0)) < tol || Math.abs(x - uAt(whole1)) < tol;
    return { make: (bodies) => {
      const edge = [a, b].map((x) => ({ x, r: Infinity, to: x }));
      for (const body of bodies) for (const l of body) { const p0 = l.pts.map((p) => ({ ...p })), on = (p) => p.x > a - 1.5 * tol && p.x < b + 1.5 * tol && Math.abs(p.y - real) < 2 * tol, n = p0.length; p0.forEach((p, i) => { if (!on(p)) return; const j = [(i + n - 1) % n, (i + 1) % n].find((q) => !on(p0[q])), e = edge[Math.abs(p.x - a) < Math.abs(p.x - b) ? 0 : 1]; if (j === undefined) { l.pts[i] = P(p.x, core); return; } const q = p0[j], dx = q.x - p.x, dy = q.y - p.y, bow = l.bulges[j === (i + 1) % n ? i : j], at = (y) => p.x + (dx * (y - p.y)) / dy;
        if (dy > tol) {      // into the wider step beside it, that covers its end
          const go = j === (i + 1) % n ? 1 : n - 1; let u = i, from = null, to = null; for (let c = 0; c < n && to === null; c++) { const w = (u + go) % n, s = p0[u], t = p0[w], cross = (s.y - R) * (t.y - R) < 0 ? s.x + ((t.x - s.x) * (R - s.y)) / (t.y - s.y) : t.y === R ? t.x : null; if (cross !== null) { if (from === null) from = cross; else to = cross; } if (t.y < tol && from === null) break; u = w; }
          if (from !== null && to !== null && Math.abs(to - from) > tol) e.x = e.to = from + 0.3 * (to - from);
        }
        if (Math.abs(dx) < tol || Math.abs(dy) < tol || bow) { l.pts[i] = P(p.x, core); return; }
        if (dy < 0) { e.x = q.x; e.r = q.y; e.to = at(1.02 * R); const m = p0[(2 * j - i + n) % n]; if (q.y < core - tol) l.pts[i] = P(at(core), core); else { l.pts[i] = P(q.x, core); if (Math.abs(m.x - q.x) < tol) l.pts[j] = P(q.x, core); } } else l.pts[i] = P(at(core), core); }); }
      if (edge.every((e) => e.r === Infinity) && cap) { const e = edge.find((q) => free(q.x)); if (e) { const r = Math.min(D, cap > 0.985 * h.d ? 0.98 * D : nice(cap * k, tol)); e.r = r; e.to = e.x + (e === edge[0] ? 1 : -1) * (1.02 * R - r) * Math.tan(Math.PI / 6); notes.push('the view from the end shows a chamfer on the hexagon: it was made with 30°'); } }
      const [p, q] = edge, top = 1.02 * R, line = [P(p.x, 0), P(p.x, Math.min(p.r, top)), P(p.to, top), P(q.to, top), P(q.x, Math.min(q.r, top)), P(q.x, 0)].filter((c, i, o) => !i || dist(c, o[i - 1]) > 1e-6).reverse();      // round the same way as the outlines
      return { op: 'put', loop: { pts: [0, 1, 2, 3, 4, 5].map((i) => P(R * Math.cos(h.w + (i + 0.5) * Math.PI / 3), R * Math.sin(h.w + (i + 0.5) * Math.PI / 3))), bulges: [0, 0, 0, 0, 0, 0] }, a: p.x, b: q.x, cap: p.r < Infinity || q.r < Infinity ? { pts: line, bulges: line.map(() => 0) } : null };
    } };
  }

  /* A turned part, ready to be built: half outlines in real sizes, and what the view from the end adds:
   *   cut:  a prism (loop or circle, seen along the axis) taken away between two places; trim: only what lies inside the loop stays there */
  function turned(v, ax, V, S) {
    const end = fromEnd(v, ax), cuts = end ? slits(v, ax, end) : [], one = !cuts.length && (v.hatch.length > 3 || !end) ? onesided(v, ax) : { flats: [], odd: [] }, sec = section(end ? matched(v, ax, end, cuts) : v, ax, end, false, one.keep); if (sec) sec.more = one.flats.flatMap((f) => [f.a, f.b]); if (!sec || !sec.bodies.some((b) => b.length)) return null; const z = sized(v, ax, sec, V, S), notes = [...sec.notes], k = v.k, tol = 0.02 * k + 1e-6, ops = [], used = new Set(z.used);
    const L = sec.H.L, { uAt, along, join, longest, outer, written, whole0, whole1 } = measures(v, sec, z, S, used);
    /* hexagons: the head of a screw, a nut or a collar when the outline of the side view has its width, otherwise a shape that is cut */
    const heads = []; for (const h of end && end.hexes.length ? end.hexes : flanks(v, sec, S, k, { along, join, longest, outer })) { const o = headOf(h, z, sec, end, S, { along, join, longest, outer, uAt, whole0, whole1 }, k, tol, used, notes); if (o) heads.push(o); else if (end && h.pts) end.loops.push(loopOf(h.pts.map((p, i) => ({ s: { k: 'line', a: p, b: h.pts[(i + 1) % 6] }, on: true })))); }
    if (end) {
      /* holes beside the axis: equal ones on one circle stand on it exactly */
      const groups = []; for (const h of end.holes) { const d = Math.hypot(h.c.x, h.c.y), g = groups.find((q) => Math.abs(q.d - d) < 0.1 && Math.abs(q.r - h.r) < 0.05); if (g) g.l.push(h); else groups.push({ d, r: h.r, l: [h] }); }
      for (const g of groups) {
        const R = written(g.r, 'dia') || nice(g.r * k, tol), D = written(g.d, 'dia') || nice(g.d * k, tol); g.l.forEach((h) => {
          const w = nice(Math.atan2(h.c.y, h.c.x) * 180 / Math.PI, 0.12) * Math.PI / 180, b = sec.bores.find((q) => q.h === h), lines = [h.c.x - h.r, h.c.x + h.r].map((t) => join(along(t))), both = lines[0].flatMap((p) => lines[1].map((q) => [Math.max(p[0], q[0]), Math.min(p[1], q[1])])).filter((q) => q[1] - q[0] > 0.1);
          let span = b ? [b.a, b.b] : both.length ? longest(both) : null; if (!span) { const run = join(sec.col.filter((c) => outer(c) > g.d + g.r - 0.15).map((c) => [c.a, c.b])); if (run.length) { span = longest(run); if (run.length > 1) notes.push('a hole beside the axis: its depth is not shown, it was made through the largest step'); } }
          if (span) ops.push({ op: 'cut', c: P(D * Math.cos(w), D * Math.sin(w)), r: R, a: uAt(span[0]), b: uAt(span[1]) });
        });
      }
      const flatK = (l) => { const across = l.pts.length >= 4 && l.sweeps.every((q) => !q) ? S.dims.filter((d) => d.q && d.view === end.view && Math.abs(d.v / (2 * l.near * k) - 1) < 0.02)[0] : null; if (across) used.add(across); return across ? across.v / (2 * l.near) : k; };
      const shape = (l, f) => ({ pts: l.pts.map((p) => P(l.sweeps.some((q) => q) ? nice(p.x * f, tol) : p.x * f, l.sweeps.some((q) => q) ? nice(p.y * f, tol) : p.y * f)), bulges: l.sweeps.map((w) => Math.tan(w / 4)) });
      for (const l of end.loops) {
        const f = flatK(l), wide = Math.max(Math.abs(l.box.x1), Math.abs(l.box.x2)), out = join(sec.col.filter((c) => Math.abs(outer(c) - wide) < 0.15 && !end.radii.some((r) => Math.abs(r - wide) < 0.08 && !l.arcs.some((q) => q && Math.abs(q.r - r) < 0.08))).map((c) => [c.a, c.b])), sh = shape(l, f);
        if (l.around && out.length && l.far > 0) { for (const [a, b] of out) { const ra = uAt(a), rb = uAt(b); ops.push({ op: 'trim', loop: sh, a: ra, b: rb, from: z.radius(wide, a), far: Math.max(...sh.pts.map((p) => Math.hypot(p.x, p.y))) }); } continue; }
        const at = [...new Set(l.pts.map((p) => +p.x.toFixed(1)))].filter((t) => Math.abs(t) > 0.3).flatMap((t) => along(t)), span = at.length ? longest(join(at)) : null; if (!span) notes.push('a shape in the end view has no depth in the side view: it was cut through'); const [a, b] = span || [whole0, whole1];
        ops.push({ op: 'cut', loop: sh, a: uAt(a), b: uAt(b), around: l.around, near: l.near * f, r: l.pts.map((p) => Math.abs(p.x)) });
      }
      for (const c of end.chords) {
        const at = [c.a.x, c.b.x].filter((t) => Math.abs(t) > 0.3).flatMap((t) => along(t)).filter((q) => q[1] - q[0] > 0.2), span = at.length ? longest(join(at)) : [whole0, whole1], n = P((c.a.x + c.b.x) / 2 / c.d, (c.a.y + c.b.y) / 2 / c.d), pair = end.chords.find((q) => q !== c && Math.abs(q.d - c.d) < 0.1 && Math.abs((q.a.x + q.b.x) / 2 / q.d + n.x) < 0.02), w = S.dims.find((d) => d.q && d.view === end.view && Math.abs(d.v / ((pair ? 2 * c.d : c.d + c.r) * k) - 1) < 0.02); if (w) used.add(w);
        const flat1 = one.flats.find((f) => Math.abs(c.d - f.d) < 0.12 && Math.abs(n.y) < 0.02 && Math.sign(n.x) === f.up); if (flat1 && !w) { flat1.shown = true; continue; } if (flat1) flat1.done = true;      // the side view gives its depth
        const R = z.radius(c.r, span[0]), D = w ? (pair ? w.v / 2 : w.v - R) : nice(c.d * k, tol), far = 3 * R, e = P(-n.y, n.x), at2 = (d, t) => P(n.x * d + e.x * t, n.y * d + e.y * t); ops.push({ op: 'cut', loop: { pts: [at2(D, -far), at2(far, -far), at2(far, far), at2(D, far)], bulges: [0, 0, 0, 0] }, a: uAt(span[0]), b: uAt(span[1]) });
      }
    }
    /* flats on one side, with the depth that is written: from the round outside, from the axis, or across to the other side */
    for (const f of one.flats) {
      if (f.done) continue; const q = local(v, ax.c, ax.lying, f.up).q, R = z.radius(f.r, f.a), a = uAt(f.a), b = uAt(f.b), near = (x, y) => Math.abs(x - y) < 0.2; let D = nice(f.d * k, tol);
      for (const d of v.dims) { if (!d.q || used.has(d)) continue; const p = q(d.p), t = q(d.q); if (Math.abs(p.x - t.x) > 0.06) continue; const [lo, hi] = [p.y, t.y].sort((x, y) => x - y), w = near(lo, f.d) && near(hi, f.r) ? R - d.v : near(lo, -f.r) && near(hi, f.d) ? d.v - R : near(lo, 0) && near(hi, f.d) ? d.v : 0; if (w > 0 && Math.abs(w - f.d * k) < 0.1 * f.d * k) { D = w; used.add(d); break; } }
      const far = 3 * R, x = f.up; ops.push({ op: 'cut', loop: { pts: x > 0 ? [P(D, -far), P(far, -far), P(far, far), P(D, far)] : [P(-far, -far), P(-D, -far), P(-D, far), P(-far, far)], bulges: [0, 0, 0, 0] }, a, b });
      if (!f.shown) notes.push(`only one side of the view steps in from ${+a.toFixed(2)} to ${+b.toFixed(2)}: it was made as a flat, ${+(R - D).toFixed(2)} deep. A slot or keyway can look the same there`);
    }
    for (const f of one.odd) notes.push(`the two halves of the view differ from ${+uAt(f.a).toFixed(2)} to ${+uAt(f.b).toFixed(2)}: what only one side shows there was not made`);
    if (end) for (const o of cuts) ops.push(slitOp(v, ax, end, o, uAt, k, tol, S, used));
    /* diameters that stand at the circles of the view from the end */
    if (end) for (const t of S.texts) if (t.size && t.size.kind === 'dia' && !t.sheet && end.view.box && t.mid.x > end.view.box.x1 - 40 && t.mid.x < end.view.box.x2 + 40 && t.mid.y > end.view.box.y1 - 40 && t.mid.y < end.view.box.y2 + 40 && ![...used].some((d) => d.t === t) && z.bodies.some((b) => b.some((l) => l.pts.some((p) => Math.abs(p.y - t.size.v / 2) < tol)))) used.add({ t, text: t.size.text });
    if (end) z.bodies.forEach((b, i) => {      // radial lines right across a ring: it consists of segments
      const top = Math.max(...b.flatMap((l) => l.pts.map((p) => p.y))), l = end.cuts.filter((c) => Math.abs(z.radius(c.r, 0) - top) < 3 * tol).map((c) => nice(c.w * 180 / Math.PI, 0.15)).sort((p, q) => p - q).filter((w, j, a) => !j || w - a[j - 1] > 1); if (l.length < 2 || l.some((w, j) => ((l[(j + 1) % l.length] - w) % 360 + 360) % 360 > 181)) return;
      ops.push({ op: 'split', body: b, at: l }); const t = S.texts.find((q) => q.size && q.size.kind === 'ang' && !q.sheet && Math.abs(q.size.v - 360 / l.length) < 0.5); if (t) used.add({ t, text: t.s });
    });
    for (const b of z.bodies) for (const l of b) l.raw = l.pts.slice();      // as the section shows it
    for (const h of heads) ops.push(h.make(z.bodies));
    for (const x of ops) if (x.op === 'trim') for (const b of z.bodies) for (const l of b) l.pts.forEach((p, i) => { if (p.x > x.a - tol && p.x < x.b + tol && Math.abs(p.y - x.from) < 2 * tol) l.pts[i] = P(p.x, x.far); });
    /* a bore that the end view shows as a hexagon or a square is cut with that shape, not turned */
    for (const x of ops) if (x.op === 'cut' && x.around) for (const b of z.bodies) for (const l of b) { const was = l.pts.slice(); l.pts.forEach((p, i) => { if (p.y > 0 && p.x > x.a - tol && p.x < x.b + tol && x.r.some((r) => Math.abs(z.radius(r, 0) - p.y) < 3 * tol) && !end.radii.some((r) => Math.abs(z.radius(r, 0) - p.y) < 2 * tol)) l.pts[i] = P(p.x, x.near / 2); });
      /* a countersink at its mouth stays the same cone, and runs on into the flats of the shape */
      l.pts.forEach((p, i) => { if (Math.abs(p.y - was[i].y) < 1e-9) return; for (const j of [(i + 1) % was.length, (i + was.length - 1) % was.length]) { const o = was[j]; if (Math.abs(l.pts[j].y - o.y) > 1e-9 || Math.abs(o.x - p.x) < tol || o.y <= was[i].y + tol || (l.bulges[i] && j !== (i + was.length - 1) % was.length) || (l.bulges[j] && j === (i + was.length - 1) % was.length)) continue; const t = (p.y - was[i].y) / (o.y - was[i].y), q = was[i].x + (o.x - was[i].x) * t; if (q > x.a + tol && q < x.b + 1e-9) l.pts[i] = P(q, p.y); } }); }
    return { kind: 'turned', view: v, axis: ax, bodies: z.bodies.filter((b) => b.length), ops, bad: z.bad, used: [...used], notes, back: L.back, pos: z.pos, lost: lost(sec, { ...z, idle: z.idle.filter((d) => !used.has(d)) }, k, !!end) };
  }

  /* ================= parts with a view from each end ================= */
  /* What is written about holes: "6x M3 x 6 DEEP, DRILL Ø2.5 x 8 DEEP ON Ø42 PCD", "4x Ø5.5 THRU, CSK Ø8 x 90°", "2 HOLES Ø9 THRU".
   * Gives the number, the drill, the thread, the countersink and the counterbore of each note */
  function holeNotes(S) {
    const list = S.texts.filter((t) => !t.sheet && Math.abs(t.rot || 0) < 0.02), used = new Set(), out = [], N = '(\\d*\\.\\d+|\\d+)';
    const more = /^\s*(?:DRILL|CSK|C'?SINK|COUNTER|C'?BORE|SPOT|TAP|THRU|DEEP|DEPTH|[⌴⌵↧]|EQUI|EQ\b|ON\b|[A-Z ]*P\.?C\.?D)/i;
    for (const t of list.slice().sort((a, b) => b.y - a.y)) {
      if (used.has(t)) continue; let s = t.s; const own = [t]; for (let last = t; ;) { const u = list.find((q) => !used.has(q) && !own.includes(q) && more.test(q.s) && Math.abs(q.x - t.x) < 3 * t.h && last.y - q.y > 1.05 * t.h && last.y - q.y < 2.6 * t.h); if (!u) break; s += ' , ' + u.s; own.push(u); last = u; }
      s = s.replace(/,(?=\d)/g, '.').replace(/%%c|[⌀ø∅]/gi, 'Ø').toUpperCase().replace(new RegExp(`${N}\\s*(?:MM\\s*)?DIA\\b\\.?`, 'g'), 'Ø$1').replace(/\bDIA\b\.?\s*(?=\d)/g, 'Ø');
      const note = { n: 1, texts: own }; let m = s.match(/^\s*\(?(\d+)\)?\s*(?:[X×]\s*(?=[ØMDCS])|-\s*(?=[ØM])|(?:NO'?S?\b\.?|HOLES?\b|OFF\b|PLACES\b)[\s,-]*(?:HOLES?\b)?)/); if (m) { note.n = +m[1]; note.counted = true; s = s.slice(m[0].length); } else if ((m = s.match(/(\d+)\s*(?:HOLES?|PLACES|PLCS?|NO'?S)\b/))) { note.n = +m[1]; note.counted = true; s = s.replace(m[0], ' '); }
      if ((m = s.match(new RegExp(`(?:\\bON\\s+)?Ø?\\s*${N}\\s*(?:P\\.?C\\.?D\\b|B\\.?C\\.?D?\\b)`))) || (m = s.match(new RegExp(`(?:P\\.?C\\.?D\\b|B\\.?C\\.?D?\\b)\\.?\\s*Ø?\\s*${N}`))) || (m = s.match(new RegExp(`\\bON\\s+Ø\\s*${N}`)))) { note.pcd = +m[1]; s = s.replace(m[0], ' '); }
      const re = new RegExp(`(DRILL(?:ED)?|TAP(?:PED)?|CSK|C'?SINK|COUNTERSINK|CSINK|⌵|C'?BORE|COUNTERBORE|⌴|SPOT\\s?FACE)?\\s*(Ø|\\bM(?=\\d))?\\s*${N}`, 'g'), hits = []; for (let q; (q = re.exec(s));) if (q[1] || q[2]) hits.push({ key: q[1] || '', sym: q[2] || '', v: +q[3], at: q.index, end: q.index + q[0].length });
      hits.forEach((h, i) => {
        const tail = s.slice(h.end, i + 1 < hits.length ? hits[i + 1].at : s.length), key = h.key || (tail.match(/^\s*(CSK|C'?SINK|C'?BORE|SPOT\s?FACE)/) || [''])[0], thru = /THRU|THROUGH/.test(tail), deg = tail.match(new RegExp(`${N}\\s*°`)), rest = deg ? tail.replace(deg[0], ' ') : tail;
        const deep = rest.match(new RegExp(`${N}\\s*(?:MM\\s*)?(?:DEEP|DEPTH|DP)\\b`)) || rest.match(new RegExp(`(?:DEEP|DEPTH|DP|↧)\\s*:?\\s*${N}`)), by = [...rest.matchAll(new RegExp(`[X×]\\s*${N}`, 'g'))].map((q) => +q[1]); if (h.sym === 'M' && by.length && by[0] <= Math.max(0.3 * h.v, 0.5)) by.shift();      // the pitch
        const depth = deep ? +deep[1] : by.length ? by[by.length - 1] : null;
        if (/CSK|SINK|⌵/.test(key)) note.csk = deg ? { d: h.v, ang: +deg[1] } : /^\s*°/.test(s.slice(h.end)) ? { d: 0, ang: h.v } : { d: h.v, ang: 90 }; else if (/BORE|⌴|SPOT/.test(key)) note.cbore = { d: h.v, depth };
        else if (h.sym === 'M') note.thread = { d: h.v, depth, thru }; else if (/TAP/.test(key) && !h.sym && note.thread && /^\s*(?:MM\s*)?(?:DEEP|DEPTH|DP)/.test(s.slice(h.end))) note.thread.depth = h.v; else if (/DRILL/.test(key) && !h.sym && /^\s*(?:MM\s*)?(?:DEEP|DEPTH|DP)/.test(s.slice(h.end))) note.drill = { ...(note.drill || {}), depth: h.v, tip: true };
        else if (!note.drill) note.drill = { d: h.v, depth, thru, tip: /DRILL/.test(key) || !!note.thread };
      });
      if ((note.drill || note.thread) && (note.counted || note.thread || (note.drill && (note.drill.depth || note.drill.thru)) || note.csk || note.cbore)) { for (const q of own) used.add(q); out.push(note); }
    }
    return out;
  }
  /* The places in a view from the end in real size, from the axis: a written distance that lies evenly about the axis counts half to each side */
  function placesOf(list, k, tol, used) {
    const A = [{ p: 0, r: 0 }], near = (x) => A.reduce((b, a) => (Math.abs(a.p - x) < Math.abs(b.p - x) ? a : b)), at = (x) => { const a = near(x); return Math.abs(a.p - x) < 0.1 ? a : null; }, put = (p, r, d) => { if (!at(p) && A.every((a) => (a.p < p) === (a.r < r))) { A.push({ p, r, d }); return true; } return false; }, left = [];
    for (const l of list) if (Math.abs(l.a + l.b) < 0.25) { const h = (l.b - l.a) / 2; put(h, l.v / 2, l.d); put(-h, -l.v / 2, l.d); } else left.push(l);
    for (let again = true; again;) { again = false; for (const l of left) { const a = at(l.a), b = at(l.b); if (a && !b) again = put(l.b, a.r + l.v, l.d) || again; else if (b && !a) again = put(l.a, b.r - l.v, l.d) || again; } }
    for (const a of A.slice()) if (a.p) put(-a.p, -a.r, a.d); A.sort((a, b) => a.p - b.p);
    return (x) => { const e = at(x); if (e) { if (e.d) used.add(e.d); return { v: e.r, sure: true }; } let i = A.findIndex((a) => a.p > x); const p = i > 0 ? A[i - 1] : null, q = i >= 0 ? A[i] : null; return { v: nice(p && q ? p.r + (q.r - p.r) * (x - p.p) / (q.p - p.p) : p ? p.r + (x - p.p) * k : (i === 0 ? A[0].r - (A[0].p - x) * k : A[A.length - 1].r + (x - A[A.length - 1].p) * k), tol), sure: false }; };
  }
  /* the pieces of a closed shape whose sides may be arcs */
  const pieceOf = (a, b, w) => { if (Math.abs(w) < 1e-9) return { k: 'line', a, b }; const d = dist(a, b), h = d / 2 / Math.tan(w / 2), c = P((a.x + b.x) / 2 - (b.y - a.y) / d * h, (a.y + b.y) / 2 + (b.x - a.x) / d * h); return { k: 'arc', a, b, c, r: dist(a, c), sweep: w }; };
  const within = (pts, p) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const bent = (pts, bulges) => pts.flatMap((a, i) => { const b = pts[(i + 1) % pts.length], w = 4 * Math.atan(bulges[i] || 0); if (!w) return [a]; const s = pieceOf(a, b, w), n = Math.max(2, Math.ceil(Math.abs(w) / 0.2)), a0 = Math.atan2(a.y - s.c.y, a.x - s.c.x); return Array.from({ length: n }, (_, j) => P(s.c.x + s.r * Math.cos(a0 + w * j / n), s.c.y + s.r * Math.sin(a0 + w * j / n))); });

  /* without the points that only cut a straight side in two, as a circle does that touches it */
  function unsplit(pts, sw) {
    const flat3 = (a, b, w) => Math.abs(w) < 1e-9 || dist(a, b) * Math.abs(w) / 8 < 0.01, n = pts.length, keep = pts.map((_, i) => i); let on = true;
    while (on && keep.length > 3) { on = false; for (let j = 0; j < keep.length; j++) { const i = keep[j], h = keep[(j + keep.length - 1) % keep.length], m = keep[(j + 1) % keep.length], a = pts[h], p = pts[i], b = pts[m], d = dist(a, b); if (dist(a, p) > 0.03 && (!flat3(a, p, sw[h]) || !flat3(p, b, sw[i]))) continue; if (dist(a, p) <= 0.03 ? sw[h] && !flat3(a, p, sw[h]) : d < 0.05 || Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / d > 0.02) continue; if (dist(a, p) <= 0.03) sw[h] = sw[i]; else sw[h] = 0; keep.splice(j, 1); on = true; break; } }
    return keep.length === n ? { pts, sw } : { pts: keep.map((i) => pts[i]), sw: keep.map((i) => sw[i]) };
  }
  /* One view from the end, seen from the axis: x is the height t that the section has too, y goes to the side. mirror: -1 for the view from the other end */
  function lookAt(v, ax, e, mirror) {
    const { o } = e, M = middle(o, ax.c, ax.lying), q = (p) => (ax.lying ? P(p.y - ax.c, mirror * (p.x - M.w)) : P(p.x - ax.c, mirror * (p.y - M.w))), turn = ax.lying ? -mirror : mirror;
    const list = drawn(o).map((s) => ({ ...s, a: q(s.a), b: q(s.b), ...(s.k === 'arc' ? { c: q(s.c), sweep: s.sweep * turn } : {}), ...(s.k === 'curve' ? { pts: s.pts.map(q) } : {}) })), O = P(0, 0), mid = (s) => s.k === 'arc' && dist(s.c, O) < 0.25;
    /* closed shapes round the axis: what a step at this end looks like, and the outline of all */
    const shapes = [], add = (h) => { if (!shapes.some((g) => Math.abs(g.area / h.area - 1) < 0.004 && Math.abs(g.top - h.top) < 0.12 && Math.abs(g.low - h.low) < 0.12)) shapes.push(h); };
    for (const s of list) if (mid(s) && whole(s)) add({ round: true, r: s.r, area: Math.PI * s.r * s.r, top: s.r, low: s.r, hidden: s.role === 'hidden' });
    for (const l of areas(list.filter((s) => s.role === 'line'))) {
      let pts = l.pts, sw = l.sw; if (l.area < 0) { pts = pts.slice().reverse(); sw = sw.map((_, i) => -sw[(2 * sw.length - 2 - i) % sw.length]); } if (!l.circle) ({ pts, sw } = unsplit(pts, sw.slice())); const ring = pts.map((a, i) => pieceOf(a, pts[(i + 1) % pts.length], sw[i])), poly = bent(pts, sw.map((w) => Math.tan(w / 4))); if (!within(poly, O) || (l.circle && dist(l.circle.c, O) < 0.25)) continue;
      const reach = (d) => ring.reduce((b, s) => { for (const c of corners(s)) if (Math.abs(c.y) < 0.02 && c.x * d > b) b = c.x * d; if (s.k === 'line' && (s.a.y > 0) !== (s.b.y > 0)) { const x = s.a.x + (s.b.x - s.a.x) * -s.a.y / (s.b.y - s.a.y); if (x * d > b) b = x * d; } return b; }, 0);
      add({ pts, sw, ring, poly, area: Math.abs(l.area), all: l.area < 0, top: Math.max(...ring.flatMap(corners).map((c) => c.x)), low: -Math.min(...ring.flatMap(corners).map((c) => c.x)), upAt: reach(1), downAt: reach(-1), near: Math.min(...ring.map((s) => away(s, O))), far: Math.max(...ring.flatMap(corners).map((c) => dist(c, O))) });
    }
    /* a circle of which only parts show, behind something else */
    for (const r of knots(list.filter((s) => mid(s) && !whole(s)).map((s) => s.r), 0.06)) { const own = list.filter((s) => !whole(s) && s.k === 'arc' && ((mid(s) && Math.abs(s.r - r) < 0.08) || (Math.abs(s.sweep) < 0.3 && [0, 0.5, 1].every((t) => { const w = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x) + s.sweep * t; return Math.abs(Math.hypot(s.c.x + s.r * Math.cos(w), s.c.y + s.r * Math.sin(w)) - r) < 0.05; })))); /* the middle of a short arc is not exact */ const spread = own.map((s) => Math.atan2(s.a.y + s.b.y, s.a.x + s.b.x)).sort((a, b) => a - b); if ((own.reduce((n, s) => n + Math.abs(s.sweep), 0) > 0.12 * TAU || (own.length > 2 && spread.every((w, i) => (i + 1 < spread.length ? spread[i + 1] : spread[0] + TAU) - w < Math.PI - 0.1))) && !shapes.some((h) => h.ring && h.ring.some((s) => s.k === 'arc' && mid(s) && Math.abs(s.r - r) < 0.08))) add({ round: true, r, area: Math.PI * r * r, top: r, low: r, part: true, hidden: own.every((s) => s.role === 'hidden') }); }
    const holes = []; for (const s of list) if (whole(s) && !mid(s)) { const h = holes.find((p) => dist(p.c, s.c) < 0.12 && Math.abs(p.r - s.r) < 0.06); if (!h) holes.push({ c: s.c, r: s.r, hidden: s.role === 'hidden' }); else if (s.role !== 'hidden') h.hidden = false; }
    /* a hole of which a round step in front hides a part: its arc, that may come in pieces, ends on the circle of that step */
    const front = shapes.filter((h) => h.round && !h.part && !h.hidden).map((h) => h.r), bits = list.filter((s) => s.k === 'arc' && !whole(s) && !mid(s) && s.role === 'line');
    for (const s of bits) if (Math.abs(s.sweep) > 0.8 && !holes.some((p) => dist(p.c, s.c) < 0.12 && Math.abs(p.r - s.r) < 0.06)) { const ends = bits.filter((t) => dist(t.c, s.c) < 0.3 && Math.abs(t.r - s.r) < 0.3).flatMap((t) => [t.a, t.b]); if (front.some((r) => s.r < 0.5 * r && ends.filter((q) => Math.abs(dist(q, O) - r) < 0.1).length > 1)) holes.push({ c: s.c, r: s.r, hidden: false, part: true }); }
    return { ...e, mirror, shapes: shapes.sort((a, b) => a.area - b.area), holes, radii: M.radii, q };
  }
  /* A turned body whose steps take the shape that the view from their own end shows, with the holes that are seen from either end. method: 'first' or 'third'.
   * plain: flats whose length the section does not show are left out (doubt says that there are some), for solve() to find */
  function twoEnded(v, ax, V, S, method, plain) {
    const E = ax.beside.map((e, i) => lookAt(v, ax, e, i && e.after !== ax.beside[0].after ? -1 : 1)), k = v.k, tol = 0.02 * k + 1e-6; if (!E.length) return null; for (const e of E) e.high = e.after === (method === 'third');      // sees the end where u is largest
    /* the holes of both views in one list */
    const holes = []; for (const half of [false, true]) for (const e of E) for (const h of e.holes) { if (!!h.part !== half) continue; let g = holes.find((q) => dist(q.c, h.c) < 0.2 && Math.abs(q.r - h.r) < 0.07); if (g && half && !g.part) continue; if (!g) { g = { c: h.c, r: h.r, part: half, seen: new Set(), dashed: new Set() }; holes.push(g); } (h.hidden ? g.dashed : g.seen).add(e); }
    const end = { view: E[0].o, radii: knots(E.flatMap((e) => e.shapes.filter((h) => h.round).map((h) => h.r)), 0.06), holes, loops: [], chords: [], cuts: [] }, sec = section(v, ax, end); if (!sec || !sec.bodies.some((b) => b.length)) return null;
    const z = sized(v, ax, sec, V, S), used = new Set(z.used), notes = [...sec.notes], ops = [], { uAt, along, join, longest, outer, written, whole0, whole1 } = measures(v, sec, z, S, used), up = sec.H.up, spans = (t) => join(along(t)), real = (r, u) => z.radius(r, u);
    /* sizes across the axis, those of the section included */
    const flat2 = (d) => d.q && Math.abs(d.p.y - d.q.y) < 0.06, up2 = (d) => d.q && Math.abs(d.p.x - d.q.x) < 0.06, link = (d, f) => { const [a, b] = [f(d.p), f(d.q)].sort((x, y) => x - y); return { a, b, v: d.v, d }; };
    const T = placesOf([...E.flatMap((e) => e.o.dims.filter((d) => (ax.lying ? up2(d) : flat2(d)) && d.kind !== 'ang').map((d) => link(d, (p) => e.q(p).x))), ...v.dims.filter((d) => (ax.lying ? up2(d) : flat2(d)) && d.kind !== 'ang').map((d) => link(d, (p) => (ax.lying ? p.y : p.x) - ax.c))], k, tol, used), W = placesOf(E.flatMap((e) => e.o.dims.filter((d) => (ax.lying ? flat2(d) : up2(d)) && d.kind !== 'ang').map((d) => link(d, (p) => e.q(p).y))), k, tol, used);
    /* the steps: where the outermost line runs along the axis */
    const steps = []; for (const c of sec.col) { const r = outer(c), l = c.lines.filter((q) => q.s.role === 'line').pop(); if (!l || l.s.k !== 'line' || Math.abs(l.s.a.y - l.s.b.y) > 0.02) continue; const s = steps[steps.length - 1]; if (s && Math.abs(s.r - r) < 0.05 && c.a - s.b < 0.05) s.b = c.b; else steps.push({ a: c.a, b: c.b, r }); }
    const vague = new Set(), size = (v) => +nice(v, 0.01).toFixed(3), round = (s) => v.dims.some((d) => d.q && d.kind === 'dia' && [d.p, d.q].map(sec.H.L.q).every((p) => p.x > s.a - 0.1 && p.x < s.b + 0.1 && Math.abs(Math.abs(p.y) - s.r) < 0.15));
    const claimed = new Set(), claims = []; for (const s of steps) {
      const all = E.flatMap((e) => {
        const front = steps.filter((o) => (e.high ? o.a > s.a : o.a < s.a)), fit = e.shapes.filter((h) => (up > 0 ? [h.top, h.upAt] : [h.low, h.downAt]).some((x) => x !== undefined && Math.abs(x - s.r) < 0.15)); if (!fit.length) return []; const seen = fit.filter((h) => !h.hidden), hid = front.some((o) => o.r > s.r + 0.1);
        const list = [...seen.filter((h) => !h.part), ...seen.filter((h) => h.part), ...fit.filter((h) => h.hidden)], before = front.filter((o) => Math.abs(o.r - s.r) < 0.15).length, h = list[Math.min(before, list.length - 1)]; return [{ s, h, e, unseen: hid || before > list.length - 1, cost: (e.high ? whole1 - s.b : s.a - whole0) + (hid ? 1000 : 0) + (before > list.length - 1 ? 200 : 0) }];
      }).sort((p, q) => p.cost - q.cost); for (const c of all) claimed.add(c.h); if (!all.length && !round(s) && !written(s.r, 'dia') && [[s.a - whole0, false], [whole1 - s.b, true]].some(([d, high]) => d < 0.1 && !E.some((e) => e.high === high))) vague.add(`no view shows the shape of the step from ${size(uAt(s.a))} to ${size(uAt(s.b))}: it was taken round`);
      if (!all.length || all[0].h.round || (all[0].unseen && round(s))) continue; claims.push(all[0]);
      if (all[0].unseen && !all[0].h.hidden) vague.add(`no view shows the shape of the step from ${size(uAt(s.a))} to ${size(uAt(s.b))} from its own side: it was taken like the step in front of it`);
    }
    const shapeOf = (h) => {
      /* across flats: one written size for all corners of a hexagon */
      const across = h.sw.every((w) => !w) && h.pts.length > 4 ? S.dims.filter((d) => d.q && E.some((e) => d.view === e.o) && Math.abs(d.v / (2 * h.near * k) - 1) < 0.02)[0] : null; if (across) used.add(across); const f = across ? across.v / (2 * h.near) : 0;
      return { pts: h.pts.map((p) => (f ? P(p.x * f, p.y * f) : P(T(p.x).v, W(p.y).v))), bulges: h.sw.map((w) => Math.tan(w / 4)) };
    };
    let doubt = false; for (const { s, h } of claims) {
      let a = s.a, b = s.b; const O = P(0, 0), flats = h.ring.filter((q) => q.k === 'line'), onOne = h.ring.every((q) => q.k === 'line' || (dist(q.c, O) < 0.25 && Math.abs(q.r - h.far) < 0.1));
      /* flats on a round step may be shorter than the step: the section shows their edges */
      if (onOne && flats.length && flats.length < h.ring.length) { const f = flats.flatMap((q) => [q.a.x, q.b.x]).filter((t) => Math.abs(t) > 0.3).flatMap(spans).map(([p, q]) => [Math.max(p, a), Math.min(q, b)]).filter(([p, q]) => q - p > 0.2); if (f.length) [a, b] = longest(f); else { doubt = true; if (plain) continue; } }
      const loop = shapeOf(h), ra = uAt(a), rb = uAt(b); ops.push({ op: 'trim', loop, a: ra, b: rb, from: real(s.r, a), far: 1.001 * Math.max(...bent(loop.pts, loop.bulges).map((p) => Math.hypot(p.x, p.y))) });
    }
    for (const x of ops) for (const b of z.bodies) for (const l of b) l.pts.forEach((p, i) => { if (p.x > x.a - tol && p.x < x.b + tol && Math.abs(p.y - x.from) < 2 * tol) l.pts[i] = P(p.x, x.far); });
    /* a bore that is not round */
    for (const e of E) for (const h of e.shapes) if (h.ring && !h.all && !claimed.has(h)) { const f = h.pts.map((p) => +p.x.toFixed(1)).filter((t, i, l) => Math.abs(t) > 0.3 && l.indexOf(t) === i).flatMap(spans); if (!f.length) continue; const [a, b] = longest(join(f)), near = real(h.near, a), cut = { op: 'cut', loop: shapeOf(h), a: uAt(a), b: uAt(b) }; if (ops.some((o) => o.op === 'cut' && Math.abs(o.a - cut.a) + Math.abs(o.b - cut.b) < tol)) continue; ops.push(cut); for (const g of z.bodies) for (const l of g) l.pts.forEach((p, i) => { if (p.y > 0 && p.x > cut.a - tol && p.x < cut.b + tol && h.pts.some((q) => Math.abs(real(Math.abs(q.x), a) - p.y) < 3 * tol) && !end.radii.some((r) => Math.abs(real(r, a) - p.y) < 2 * tol)) l.pts[i] = P(p.x, near / 2); }); }

    /* where the part is solid along a line beside the axis */
    const U = [...new Set(z.pos)].sort((a, b) => a - b), outlines = z.bodies.map((b) => b.map((l) => bent(l.pts, l.bulges))), solidAt = (c) => { const r = Math.hypot(c.x, c.y), out = []; for (let i = 1; i < U.length; i++) { const u = (U[i] + U[i - 1]) / 2; if (U[i] - U[i - 1] < 1e-6 || !outlines.some((b) => b.filter((l) => within(l, P(u, r))).length % 2) || ops.some((o) => o.op === 'trim' && u > o.a && u < o.b && !within(bent(o.loop.pts, o.loop.bulges), c))) continue; const l = out[out.length - 1]; if (l && Math.abs(l[1] - U[i - 1]) < 1e-6) l[1] = U[i]; else out.push([U[i - 1], U[i]]); } return out; };
    /* equal holes on one circle are one group; circles about the middle of a smaller one are its countersink or counterbore */
    const groups = [], sideOf = (h) => [...h.seen].map((e) => (e.high ? 1 : 0)).sort().join(); for (const h of holes) if (!holes.some((o) => o !== h && o.r < h.r - 0.05 && dist(o.c, h.c) < 0.2)) { h.rings = holes.filter((o) => o !== h && dist(o.c, h.c) < 0.2); const id = `${sideOf(h)};${h.rings.map((o) => o.r.toFixed(1) + sideOf(o)).join()}`, g = groups.find((q) => q.id === id && Math.abs(q.r - h.r) < 0.06); if (g) g.l.push(h); else groups.push({ id, r: h.r, l: [h] }); }
    const slants = drawn(v).filter((s) => s.k === 'line').map((s) => ({ a: sec.H.L.q(s.a), b: sec.H.L.q(s.b) })).filter((s) => Math.abs(s.a.x - s.b.x) > 0.05 && Math.abs(s.a.y - s.b.y) > 0.05), leans = (h, r1, r2, u) => slants.some((s) => [[s.a, s.b], [s.b, s.a]].some(([p, q]) => Math.abs(uAt(p.x) - u) < 5 * tol && Math.abs(Math.abs(p.y * up - h.c.x) - r1) < 0.12 && Math.abs(Math.abs(q.y * up - h.c.x) - r2) < 0.12));      // a line from the radius r1 at u to the radius r2
    const words = holeNotes(S), taken = new Set(), TIP = Math.tan(59 * Math.PI / 180);
    for (const g of groups) {
      const like = (r, d, t) => Math.abs(d / 2 / (r * k) - 1) < t, note = words.filter((n) => !taken.has(n) && (n.drill && n.drill.d ? like(g.r, n.drill.d, 0.03) || (n.thread && like(g.r, n.thread.d, 0.03)) : n.thread && g.r * k > 0.36 * n.thread.d && g.r * k < 0.52 * n.thread.d)).sort((a, b) => (a.n === g.l.length ? 0 : 1) - (b.n === g.l.length ? 0 : 1))[0]; if (note) { taken.add(note); for (const t of note.texts) used.add({ t, text: t.s }); }
      const R = note && note.drill && note.drill.d ? note.drill.d / 2 : written(g.r, 'dia') || nice(g.r * k, tol), rings = g.l[0].rings;
      const D = g.l.map((h) => Math.hypot(h.c.x, h.c.y)), one = Math.max(...D) - Math.min(...D) < 0.15, turn = g.l.map((h) => Math.atan2(h.c.y, h.c.x)).sort((a, b) => a - b), even = one && g.l.length > 2 && turn.every((w, i) => Math.abs((i + 1 < turn.length ? turn[i + 1] : turn[0] + TAU) - w - TAU / g.l.length) < 0.02), pcd = one ? (note && note.pcd && like(D[0], note.pcd, 0.03) ? note.pcd / 2 : written(D[0], 'dia')) : null;
      for (const h of g.l) {
        const x = T(h.c.x), y = W(h.c.y), w = nice(Math.atan2(h.c.y, h.c.x) * 180 / Math.PI, 0.12) * Math.PI / 180, far = pcd || (even ? nice(D[0] * k, tol) : 0), c = !pcd && x.sure && y.sure ? P(x.v, y.v) : far ? P(far * Math.cos(w), far * Math.sin(w)) : P(x.v, y.v), M = solidAt(h.part ? P(c.x * (1 + 0.9 * R / Math.hypot(c.x, c.y)), c.y * (1 + 0.9 * R / Math.hypot(c.x, c.y))) : c); if (!M.length) continue;
        const high = [...h.seen].some((e) => e.high), low = [...h.seen].some((e) => !e.high), top = high || (!low && [...h.dashed].some((e) => !e.high)), first = top ? M[M.length - 1] : M[0], face = top ? first[1] : first[0], down = top ? -1 : 1, thick = first[1] - first[0];
        const put = (a, b, r) => ops.push({ op: 'cut', c, r, a: Math.min(a, b), b: Math.max(a, b) }), cone = (a, b, r1, r2) => ops.push(a < b ? { op: 'cone', c, a, b, r1, r2 } : { op: 'cone', c, a: b, b: a, r1: r2, r2: r1 });      // r1 at a
        const drill = (depth, tip) => { const e = face + down * depth; put(face, e, R); if (tip) cone(e, e + down * R / TIP, R, 0); };
        const bore = sec.bores.find((q) => g.l.includes(q.h)), both = (t, r) => { const [p, q] = [spans((t - r) * 1), spans(t + r)]; return p.flatMap((a) => q.map((b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])])).filter((s) => s[1] - s[0] > 0.1); }, drawnAt = g.l.map((o) => both(o.c.x, o.r)).find((l) => l.length) || [], deep = note && ((note.drill && note.drill.depth) || (note.thread && note.thread.depth));
        if (high && low) put(M[0][0], M[M.length - 1][1], R); else if (note && ((note.drill && note.drill.thru) || (note.thread && note.thread.thru))) put(first[0], first[1], R); else if (deep) { if (deep < thick - 1e-6) drill(deep, (note.drill && note.drill.tip) || !!note.thread || g.l.some((o) => leans(o, o.r, 0, face + down * deep))); else put(first[0], first[1], R); }
        else if (drawnAt.length || bore) { let [a, b] = drawnAt.length ? longest(drawnAt) : [bore.a, bore.b]; const tipped = bore && (bore.tip || (top ? a - bore.a : bore.b - b) > 0.1); a = uAt(a); b = uAt(b); put(a, b, R); if (tipped) { if (top) cone(a, a - R / TIP, R, 0); else cone(b, b + R / TIP, R, 0); } }
        else if (E.length > 1 && M.length === 1) { const d = nice(Math.min(thick / 2, 5 * R), 0.5); drill(d, false); vague.add(`the depth of the hole ${`Ø${+(2 * R).toFixed(3)}`} is not written and not shown: it was made ${d} deep`); }
        else { put(first[0], first[1], R); vague.add(`the depth of the hole Ø${+(2 * R).toFixed(3)} is not written and not shown: it was made through`); }
        /* the wider part at the mouth, on each side where it is seen */
        const mouths = rings.length ? rings.flatMap((o) => [...(o.seen.size ? o.seen : o.dashed)].map((e) => ({ r: o.r, high: o.seen.size ? e.high : !e.high }))) : note && (note.csk || note.cbore) ? [{ r: 0, high: top }] : [];
        if (E.length === 1 && high !== low && M.length === 1 && rings.length === 1) { const f = top ? M[0][0] : M[0][1]; if (g.l.some((o) => leans(o, rings[0].r, o.r, f))) mouths.push({ r: rings[0].r, high: !top }); }      // the other end shows only in dashed lines
        for (const m of mouths) {
          const s = m.high ? M[M.length - 1] : M[0], f = m.high ? s[1] : s[0], d = m.high ? -1 : 1, is = (q) => q && (!m.r || !q.d || like(m.r, q.d, 0.04));
          if (note && note.csk && is(note.csk)) { const r = note.csk.d ? note.csk.d / 2 : nice(m.r * k, tol); if (r > R) cone(f, f + d * (r - R) / Math.tan(note.csk.ang * Math.PI / 360), r, R); } else if (note && note.cbore && note.cbore.depth && is(note.cbore)) put(f, f + d * note.cbore.depth, note.cbore.d / 2);
          else { const l = m.r ? g.l.map((o) => both(o.c.x, m.r)).find((q) => q.length) : null; if (l) { const [a, b] = longest(l); put(uAt(a), uAt(b), written(m.r, 'dia') || nice(m.r * k, tol)); } else vague.add('the wider mouth of a hole has no depth on the drawing: it was left out'); }
        }
      }
    }
    return { kind: 'turned', view: v, axis: ax, doubt, bodies: z.bodies.filter((b) => b.length), ops, bad: z.bad, used: [...used], notes: [...notes, ...vague], vague: [...vague], back: sec.H.L.back, pos: z.pos };
  }

  /* ================= the solids ================= */
  /* Built standing on its axis: t to the right, w away, u up. side: +1 when w runs the way of the drawing's depth */
  function buildTurned(m, side = 1) {
    const K = Kernel, loop = (l, f = 1) => ({ type: 'pline', closed: true, pts: f > 0 ? l.pts.map((p) => P(p.x, p.y)) : l.pts.map((p) => P(p.x, -p.y)), bulges: l.bulges.map((b) => b * f) }), stand = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];
    const lying = m.axis.lying, det = lying ? -side : side;      // a turn cannot mirror: the end view is mirrored instead where it has to be
    const prism = (l, a, b) => K.placed(K.extrude(K.faceOf(loop(l, det)), b - a), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, a, 1]), far = 3 * Math.max(1e-6, ...m.bodies.flat().flatMap((l) => l.pts.map((p) => p.y))), pad = far * 0.01, U = m.bodies.flat().flatMap((l) => l.pts.map((p) => p.x)), lo = Math.min(...U), hi = Math.max(...U);
    const end = (v, d) => (d < 0 ? (v <= lo + 1e-6 ? v - pad : v) : v >= hi - 1e-6 ? v + pad : v);
    const full = (r) => { try { return K.massProps(r).volume > 1e-9; } catch (e) { return false; } };
    const out = m.bodies.flatMap((b) => {
      const spin = (l) => K.placed(K.revolve(K.faceOf(loop(l)), [0, 0], [1, 0], 360), stand), s = Math.sign(area2(b[0])); let r = spin(b[0]); for (const l of b.slice(1)) if (Math.sign(area2(l)) !== s) r = K.boolean('subtract', r, spin(l)); else r = K.boolean('union', r, spin(l));
      /* a slit: a plate that stands on the slanting line; the near half is the one towards the viewer of the side view */
      const plate = (o) => { const c = Math.cos(o.w), n = Math.sin(o.w), h = o.wide / 2, at = (d, e) => P(o.t + d * n + e * c, o.u + d * c - e * n), pts = [at(-far, -h), at(far, -h), at(far, h), at(-far, h)]; return K.placed(K.extrude(K.faceOf({ type: 'pline', closed: true, pts, bulges: [0, 0, 0, 0] }), o.through ? 2 * far : far), [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, o.through || lying ? far : 0, 0, 1]); };
      const toolOf = (o) => (o.op === 'slit' ? plate(o) : o.op === 'cone' ? K.prim.frustum(o.c.x, o.c.y * det, o.a, Math.max(o.r1, 1e-4 * o.r2), Math.max(o.r2, 1e-4 * o.r1), o.b - o.a) : o.op === 'trim' ? K.boolean('subtract', K.prim.cylinder(0, 0, o.a, far, o.b - o.a), prism(o.loop, o.a - pad, o.b + pad)) : o.op === 'taper' ? funnel(o) : o.loop ? prism(o.loop, end(o.a, -1), end(o.b, 1)) : K.prim.cylinder(o.c.x, o.c.y * det, end(o.a, -1), o.r, end(o.b, 1) - end(o.a, -1)));
      /* a hole with corners that gets wider: the skin between its two ends, drawn out a little beyond both */
      const funnel = (o) => { const w = o.b - o.a, at = (t) => K.placed(K.faceOf(loop({ pts: o.la.pts.map((p, i) => P(p.x + (o.lb.pts[i].x - p.x) * t, p.y + (o.lb.pts[i].y - p.y) * t)), bulges: o.la.bulges }, det)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, o.a + w * t, 1]), t0 = end(o.a, -1) < o.a ? -pad / w : 0, t1 = end(o.b, 1) > o.b ? 1 + pad / w : 1; return K.loftFaces([at(t0), at(t1)]); };
      /* round tools that do not touch each other are taken away in one go */
      const sets = [], reach = (o) => Math.max(o.r || 0, o.r1 || 0, o.r2 || 0); for (const o of m.ops) { if (o.op === 'split') continue; if (o.op === 'put') { const h = prism(o.loop, o.a, o.b); r = K.boolean('union', r, o.cap ? K.boolean('intersect', h, spin(o.cap)) : h); continue; } const g = o.c && sets.find((l) => l.every((q) => q.c && dist(q.c, o.c) > reach(q) + reach(o) + 1e-3)); if (g) g.push(o); else sets.push([o]); }
      for (const l of sets) r = K.boolean('subtract', r, l.length > 1 ? K.compound(l.map(toolOf)) : toolOf(l[0]));
      const cut = m.ops.find((o) => o.op === 'split' && o.body === b); if (!cut) return [r];
      return cut.at.map((w, i) => { const e = cut.at[(i + 1) % cut.at.length], d = ((e - w) % 360 + 360) % 360, n = Math.max(1, Math.ceil(d / 60)), at = (g) => P(far * Math.cos(g * Math.PI / 180), far * Math.sin(g * Math.PI / 180)); const pts = [P(0, 0), ...Array.from({ length: n + 1 }, (_, j) => at(w + d * j / n))]; return K.boolean('intersect', r, prism({ pts, bulges: pts.map(() => 0) }, lo - pad, hi + pad)); });
    });
    if (out.some((r) => !full(r))) out.splice(0, out.length, ...out.filter(full));      // nothing is left of a piece that the cuts took away whole
    return lying ? out.map((r) => K.placed(r, [0, 0, 1, 0, 0, side * det * 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1])) : out.map((r) => K.placed(r, [1, 0, 0, 0, 0, side * det, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  }
  const area2 = (l) => l.pts.reduce((s, a, i) => { const b = l.pts[(i + 1) % l.pts.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

  /* ================= parts with several views ================= */
  /* The areas into which the lines of a view divide it: every line is cut where another one meets it, then each area is walked round.
   * Loops that run the other way are the outside of what hangs together. */
  function areas(list) {
    const TOL = 0.05, at = (s, t) => (s.k === 'line' ? P(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t) : P(s.c.x + s.r * Math.cos(s.w + s.sweep * t), s.c.y + s.r * Math.sin(s.w + s.sweep * t)));
    const L = list.filter((s) => s.k !== 'curve').map((s) => (s.k === 'arc' ? { ...s, w: Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), len: Math.abs(s.sweep) * s.r } : { ...s, len: dist(s.a, s.b) })).filter((s) => s.len > 0.02), box = L.map((s) => boxOf([{ box: corners(s) }])), cuts = L.map((s) => (whole(s) ? [0, 0.5, 1] : [0, 1]));
    const par = (s, q) => { if (s.k === 'line') { const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y; return ((q.x - s.a.x) * dx + (q.y - s.a.y) * dy) / (dx * dx + dy * dy); } const w = Math.atan2(q.y - s.c.y, q.x - s.c.x), t = s.sweep > 0 ? ((w - s.w) % TAU + TAU) % TAU : ((s.w - w) % TAU + TAU) % TAU; return t / Math.abs(s.sweep); };
    const put = (i, q) => { const s = L[i], t = par(s, q); if (t > 0 && t < 1 && dist(at(s, t), q) < TOL * 1.5) cuts[i].push(t); };
    const cross2 = (s, t) => {
      if (s.k === 'line' && t.k === 'line') { const d = (s.b.x - s.a.x) * (t.b.y - t.a.y) - (s.b.y - s.a.y) * (t.b.x - t.a.x); if (Math.abs(d) < 1e-9 * s.len * t.len) return []; const u = ((t.a.x - s.a.x) * (t.b.y - t.a.y) - (t.a.y - s.a.y) * (t.b.x - t.a.x)) / d; return [at(s, u)]; }
      if (t.k === 'line') [s, t] = [t, s]; if (s.k === 'line') { const dx = (s.b.x - s.a.x) / s.len, dy = (s.b.y - s.a.y) / s.len, h = (t.c.x - s.a.x) * dx + (t.c.y - s.a.y) * dy, f = P(s.a.x + dx * h, s.a.y + dy * h), d = dist(f, t.c); if (d > t.r + TOL) return []; const m = Math.sqrt(Math.max(0, t.r * t.r - d * d)); return m < TOL ? [f] : [P(f.x + dx * m, f.y + dy * m), P(f.x - dx * m, f.y - dy * m)]; }
      const d = dist(s.c, t.c); if (d < 1e-6 || d > s.r + t.r + TOL || d < Math.abs(s.r - t.r) - TOL) return []; const a = (s.r * s.r - t.r * t.r + d * d) / (2 * d), m = Math.sqrt(Math.max(0, s.r * s.r - a * a)), ex = (t.c.x - s.c.x) / d, ey = (t.c.y - s.c.y) / d; return [P(s.c.x + ex * a - ey * m, s.c.y + ey * a + ex * m), P(s.c.x + ex * a + ey * m, s.c.y + ey * a - ex * m)];
    };
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (meet(box[i], box[j], TOL)) { for (const q of cross2(L[i], L[j])) if (away(L[i], q) < TOL && away(L[j], q) < TOL) { put(i, q); put(j, q); } for (const q of [L[i].a, L[i].b]) if (away(L[j], q) < TOL) put(j, q); for (const q of [L[j].a, L[j].b]) if (away(L[i], q) < TOL) put(i, q); }
    const nodes = [], node = (q) => { let n = nodes.find((e) => dist(e.p, q) < TOL * 1.6); if (!n) { n = { p: q, out: [] }; nodes.push(n); } return n; }, edges = new Map(), half = [];
    L.forEach((s, i) => { const c = [...new Set(cuts[i])].sort((a, b) => a - b).filter((t, j, l) => !j || (t - l[j - 1]) * s.len > TOL); if ((1 - c[c.length - 1]) * s.len > TOL) c.push(1); else c[c.length - 1] = 1; for (let j = 1; j < c.length; j++) { const u = c[j - 1], v = c[j], A = node(at(s, u)), B = node(at(s, v)), m = at(s, (u + v) / 2); if (A === B && s.k === 'line') continue; const key = `${Math.min(nodes.indexOf(A), nodes.indexOf(B))},${Math.max(nodes.indexOf(A), nodes.indexOf(B))}`, same = edges.get(key) || []; if (same.some((q) => dist(q, m) < TOL * 2)) continue; same.push(m); edges.set(key, same); const e = { s, u, v, len: (v - u) * s.len }, f = { from: A, to: B, e, on: true }, g = { from: B, to: A, e, on: false, twin: f }; f.twin = g; A.out.push(f); B.out.push(g); half.push(f, g); } });
    /* loose ends lead nowhere */
    for (let again = true; again;) { again = false; for (const n of nodes) if (n.out.length === 1) { const f = n.out[0]; n.out = []; f.to.out = f.to.out.filter((h) => h !== f.twin); f.dead = f.twin.dead = again = true; } }
    for (const n of nodes) { const step = Math.min(0.4, ...n.out.map((h) => h.e.len / 2)); for (const h of n.out) { const { s, u, v } = h.e, q = at(s, h.on ? u + step / s.len : v - step / s.len); h.w = Math.atan2(q.y - n.p.y, q.x - n.p.x); } n.out.sort((a, b) => a.w - b.w); }
    const seen = new Set(), out = [];
    for (const h0 of half) {
      if (seen.has(h0) || h0.dead) continue; const run = []; let h = h0; while (!seen.has(h)) { seen.add(h); run.push(h); const o = h.to.out, i = o.indexOf(h.twin); h = o[(i - 1 + o.length) % o.length]; } if (h !== h0) continue;
      let pts = run.map((r) => r.from.p), sw = run.map((r) => (r.e.s.k === 'arc' ? r.e.s.sweep * (r.e.v - r.e.u) * (r.on ? 1 : -1) : 0)); const src = run.map((r) => r.e.s);
      /* a run of short lines on one circle is an arc */
      if (pts.length > 5) for (let i = 0; i < pts.length; i++) {
        const n = pts.length, at2 = (j) => pts[((j % n) + n) % n], C = src[i].k === 'arc' && sw[i] ? { c: src[i].c, r: src[i].r } : !sw[i] && !sw[(i + 1) % n] && !sw[(i + 2) % n] && !sw[(i + 3) % n] ? Read.circle3(at2(i), at2(i + 2), at2(i + 4)) : null; if (!C || !(C.r > 0.3) || C.r > 400) continue; const ok = (j) => { const a = at2(j), b = at2(j + 1), m = P((a.x + b.x) / 2, (a.y + b.y) / 2), q = ((j % n) + n) % n; return !sw[q] && Math.abs(dist(a, C.c) - C.r) < 0.02 && Math.abs(dist(b, C.c) - C.r) < 0.02 && C.r - dist(m, C.c) < 0.03 && dist(a, b) < 0.4 * C.r; };
        const add = []; let j = sw[i] ? i + 1 : i; while (add.length < n - 1 && ok(j)) add.push(j++); if (sw[i]) { j = i - 1; while (add.length < n - 1 && ok(j)) add.push(j--); } if (add.length < (sw[i] ? 1 : 4)) continue;
        for (const e of add) { const q = ((e % n) + n) % n, a = at2(e), b = at2(e + 1); let w = Math.atan2(b.y - C.c.y, b.x - C.c.x) - Math.atan2(a.y - C.c.y, a.x - C.c.x); w -= TAU * Math.round(w / TAU); sw[q] = w; src[q] = { k: 'arc', c: C.c, r: C.r }; }
      }
      /* pieces of one line or one arc are put together again */
      for (let i = 0; i < pts.length && pts.length > 2; i++) { const j = (i + 1) % pts.length, k = (j + 1) % pts.length; const line = !sw[i] && !sw[j] && off({ a: pts[i], b: pts[k] }, pts[j]) < 0.02 && (pts[j].x - pts[i].x) * (pts[k].x - pts[j].x) + (pts[j].y - pts[i].y) * (pts[k].y - pts[j].y) > 0, arc = sw[i] && sw[j] && src[i].k === 'arc' && src[j].k === 'arc' && Math.sign(sw[i]) === Math.sign(sw[j]) && dist(src[i].c, src[j].c) < 0.05 && Math.abs(src[i].r - src[j].r) < 0.05 && Math.abs(sw[i] + sw[j]) < 1.1 * Math.PI; if (line || arc) { if (arc) sw[i] += sw[j]; pts.splice(j, 1); sw.splice(j, 1); src.splice(j, 1); i = Math.max(-1, i - 2); if (j === 0) i = -1; } }
      let area = 0; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; area += (a.x * b.y - b.x * a.y) / 2; if (sw[i]) area += src[i].r ** 2 * (sw[i] - Math.sin(sw[i])) / 2; }); if (Math.abs(area) < 0.01) continue;
      const bx = boxOf(run.map((r) => ({ box: r.e.s.k === 'arc' ? corners({ ...r.e.s, a: r.from.p, b: r.to.p, sweep: r.e.s.sweep * (r.e.v - r.e.u) * (r.on ? 1 : -1) }) : [r.from.p, r.to.p] }))), circle = src.every((q) => q.k === 'arc' && dist(q.c, src[0].c) < 0.05 && Math.abs(q.r - src[0].r) < 0.05) ? { c: src[0].c, r: src[0].r } : null;
      out.push({ pts, sw, area, box: bx, circle });
    }
    return out;
  }
  /* the projection method: written, or read from its symbol, a cone beside two circles. The view of the small end stands beside the small end in the third angle */
  function angleOf(S) {
    const t = S.texts.map((q) => q.s).join(' '); if (/\b(first|1st)\s+angle/i.test(t)) return 'first'; if (/\b(third|3rd)\s+angle/i.test(t)) return 'third';
    const c = S.segs.filter((s) => whole(s) && s.r < 8 && s.role !== 'dim');
    for (const a of c) { const b = c.find((q) => q.r < a.r * 0.95 && dist(q.c, a.c) < 0.15); if (!b) continue; const near = S.segs.filter((s) => s.k === 'line' && dist(P((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2), a.c) < 7 * a.r), up = near.filter((s) => upright(s) && Math.abs((s.a.y + s.b.y) / 2 - a.c.y) < 0.3 && Math.abs(s.a.x - a.c.x) > a.r && dist(s.a, s.b) < 2.6 * a.r).sort((p, q) => dist(p.a, p.b) - dist(q.a, q.b));
      for (const s of up) for (const l of up) if (dist(l.a, l.b) > 1.2 * dist(s.a, s.b) && Math.sign(l.a.x - a.c.x) === Math.sign(s.a.x - a.c.x) && near.some((q) => !flat(q) && !upright(q) && [q.a, q.b].some((e) => away(l, e) < 0.2) && [q.a, q.b].some((e) => away(s, e) < 0.2))) return Math.abs(s.a.x - a.c.x) < Math.abs(l.a.x - a.c.x) ? 'third' : 'first'; }
    return null;
  }
  /* which views show the same part: they stand level with each other */
  function triple(V, first, beside) {
    const same = (a, b, x) => Math.abs(a.box[x + 1] - b.box[x + 1]) < 0.4 && Math.abs(a.box[x + 2] - b.box[x + 2]) < 0.4, L = V.filter((v) => v.k && v.segs.length > 2 && v.segs.length < 2000); let best = null;
    for (const F of L) { if (first && F !== first) continue; const over = L.filter((v) => v !== F && same(F, v, 'x')), beside = L.filter((v) => v !== F && same(F, v, 'y'));
      for (const T of [...over, null]) for (const R of [...beside, null]) { if (!T && !R) continue; if (T && R && Math.abs((T.box.y2 - T.box.y1) - (R.box.x2 - R.box.x1)) > 0.5) continue; const m = (T && R ? 100 : 0) + [F, T, R].filter(Boolean).reduce((n, v) => n + Math.min(20, v.segs.length) * 0.1 + v.dims.length, 0) - (T ? Math.hypot(T.box.y1 - F.box.y1) : 0) / 1000; if (!best || m > best.m) best = { m, F, T, R }; } }
    /* a turned part with a view from each end: both count */
    if (first && beside && beside.length) { const [e, e2] = beside, lying = Math.abs(e.o.box.y1 - first.box.y1) < 0.4 && Math.abs(e.o.box.y2 - first.box.y2) < 0.4, T = best && best.T && lying && best.T, R = best && best.R && !lying && best.R; return lying ? { m: 0, F: first, T: T || null, R: e.o, R2: e2 && e2.o } : { m: 0, F: first, T: e.o, R: R || null, T2: e2 && e2.o }; }
    return best;
  }
  /* the lines of a view as whole pieces: dashes are put together */
  function drawn(v) {
    const out = [], hid = []; for (const s of v.segs) { if (s.role !== 'line' && s.role !== 'hidden') continue; if (s.span) { out.push({ k: 'line', a: s.span[0], b: s.span[1], role: s.role }); continue; } if (s.chain) continue; if (s.role === 'hidden' && s.k === 'arc' && !whole(s)) { const g = hid.find((q) => dist(q[0].c, s.c) < 0.1 && Math.abs(q[0].r - s.r) < 0.05); if (g) g.push(s); else hid.push([s]); continue; } out.push(s.k === 'curve' ? { k: 'curve', pts: s.pts, a: s.a, b: s.b, role: s.role } : { k: s.k, a: s.a, b: s.b, role: s.role, ...(s.k === 'arc' ? { c: s.c, r: s.r, sweep: s.sweep } : {}) }); }
    for (const g of hid) if (g.length > 3 && g.reduce((n, s) => n + Math.abs(s.sweep), 0) > 0.35 * TAU) out.push({ k: 'arc', c: g[0].c, r: g[0].r, sweep: TAU, a: P(g[0].c.x + g[0].r, g[0].c.y), b: P(g[0].c.x + g[0].r, g[0].c.y), role: 'hidden' }); else out.push(...g.map((s) => ({ k: 'arc', a: s.a, b: s.b, c: s.c, r: s.r, sweep: s.sweep, role: 'hidden' }))); return out;
  }
  /* Where a rounding begins, many programs draw a thin line across the view: it stands upright on the outline where an arc runs into a straight line. It is no edge of an area. */
  function smooth(list) {
    const lines = list.filter((s) => s.k === 'line' && s.role === 'line'), arcs = list.filter((s) => s.k === 'arc' && !whole(s) && s.role === 'line'), ends = (s, q) => dist(s.a, q) < 0.08 || dist(s.b, q) < 0.08, turn = (s, w) => { const d = Math.abs(((angle(s) - w) % Math.PI + Math.PI) % Math.PI); return Math.min(d, Math.PI - d); };
    for (const c of arcs) for (const e of [c.a, c.b]) { const w = Math.atan2(e.y - c.c.y, e.x - c.c.x) + Math.PI / 2; if (!lines.some((s) => ends(s, e) && turn(s, w) < 0.02)) continue; for (const s of lines) if (ends(s, e) && Math.abs(turn(s, w) - Math.PI / 2) < 0.02) s.role = 'smooth'; }
    return list;
  }
  /* The views in real coordinates: x to the right, y away, z up. method: 'first' or 'third' */
  function aligned(t, S, method) {
    const { F } = t, k = F.k, tol = 0.02 * k + 1e-6, third = method === 'third', views = [{ v: F, name: 'front', h: 0, u: 2, d: 1, hx: (p) => p.x - F.box.x1, ux: (p) => p.y - F.box.y1 }];
    for (const T of [t.T, t.T2]) if (T) { const top = (T.box.y1 > F.box.y1) === third; views.push({ v: T, name: top ? 'top' : 'bottom', h: 0, u: 1, d: 2, flip: !top, hx: (p) => p.x - T.box.x1, ux: top ? (p) => p.y - T.box.y1 : (p) => T.box.y2 - p.y }); }
    for (const R of [t.R, t.R2]) if (R) { const right = (R.box.x1 > F.box.x1) === third; views.push({ v: R, name: right ? 'right' : 'left', h: 1, u: 2, d: 0, flip: !right, hx: right ? (p) => p.x - R.box.x1 : (p) => R.box.x2 - p.x, ux: (p) => p.y - R.box.y1 }); }
    const at = [[], [], []]; for (const w of views) { w.list = smooth(drawn(w.v)); for (const s of w.list) { for (const q of corners(s)) { at[w.h].push(w.hx(q)); at[w.u].push(w.ux(q)); } if (s.k === 'arc' && has(w.v.box, s.c, 0)) { at[w.h].push(w.hx(s.c)); at[w.u].push(w.ux(s.c)); } } }      // the centre of a rounding can lie outside the part: it is no end of it
    const U = at.map((l) => knots(l, 0.06)), near = (l, x) => l.reduce((b, v, i) => (Math.abs(v - x) < Math.abs(l[b] - x) ? i : b), 0), links = [[], [], []], used = new Set(), bad = [];
    for (const w of views) for (const d of w.v.dims) { if (!d.q || d.kind === 'ang') continue; const lie = Math.abs(d.p.y - d.q.y) < 0.06, up = Math.abs(d.p.x - d.q.x) < 0.06; if (!lie && !up) continue; const ax = lie ? w.h : w.u, m = lie ? w.hx : w.ux, [a, b] = [m(d.p), m(d.q)].sort((x, y) => x - y), i = near(U[ax], a), j = near(U[ax], b); if (i !== j && Math.abs(U[ax][i] - a) < 0.35 && Math.abs(U[ax][j] - b) < 0.35) links[ax].push({ i, j, v: d.v, loose: d.loose, d }); }
    const pos = U.map((l, i) => { if (!l.length) return null; const r = places(l, links[i], k, tol); for (const q of r.used) used.add(q.d); for (const q of r.bad) bad.push(q.d); return r.pos; });
    const real = (ax, x) => { const l = U[ax], p = pos[ax], i = near(l, x); if (Math.abs(l[i] - x) < 0.08) return p[i]; let j = l.findIndex((v) => v > x); if (j <= 0) j = j === 0 ? 1 : l.length - 1; if (!j) return x * k; return p[j - 1] + (p[j] - p[j - 1]) * (x - l[j - 1]) / (l[j] - l[j - 1]); };
    const size = pos.map((p) => (p ? Math.max(...p) : 0)); for (const w of views) { w.q = (p) => P(real(w.h, w.hx(p)), real(w.u, w.ux(p))); const turn = w.flip ? -1 : 1; w.turn = turn; w.lines = w.list.map((s) => ({ ...s, a: w.q(s.a), b: w.q(s.b), ...(s.k === 'arc' ? { c: w.q(s.c), r: s.r * k, sweep: s.sweep * turn } : {}), ...(s.k === 'curve' ? { pts: s.pts.map(w.q) } : {}) })); w.hidden = w.list.some((s) => s.role === 'hidden'); w.mid = w.v.center.map((s) => (s.span ? { k: 'line', a: w.q(s.span[0]), b: w.q(s.span[1]) } : s.k === 'line' ? { k: 'line', a: w.q(s.a), b: w.q(s.b) } : null)).filter(Boolean); }
    for (const w of views) if (w.v.hatch.length > 3) w.cut = size[w.d] / 2;      // a section: the half in front of the middle is taken away before it is compared
    return { views, k, tol, size, used, bad, method, S };
  }
  /* does a turned body look the same in a mirror along its axis? Then it need not be tried both ways round */
  function evenOps(ops) {
    const near = (a, b) => Math.abs(a - b) < 0.02, twin = (o) => ops.some((q) => q.op === o.op && near(q.a, o.a) && near(q.b, o.b) && (o.c ? q.c && near(q.c.x, o.c.x) && near(q.c.y, -o.c.y) && near(q.r || 0, o.r || 0) && near(q.r1 || 0, o.r1 || 0) : q.loop && q.loop.pts.length === o.loop.pts.length && o.loop.pts.every((p) => q.loop.pts.some((e) => near(e.x, p.x) && near(e.y, -p.y)))));
    return ops.every((o) => o.op !== 'split' && twin(o));
  }
  /* What may have to be taken away: every area of a view, between the places where another view shows its edges */
  function candidates(M) {
    const { views, k, tol, size, S } = M, eps = 0.1 * k, out = [], dia = (r) => { const t = S.texts.filter((q) => q.size && q.size.kind === 'dia' && !q.sheet && Math.abs(q.size.v / 2 / r - 1) < 0.02).sort((a, b) => Math.abs(a.size.v / 2 / r - 1) - Math.abs(b.size.v / 2 / r - 1))[0]; return t ? { r: t.size.v / 2, t } : { r: nice(r, tol) }; };
    for (const w of views) {
      const sets = [areas(w.list.filter((s) => s.role === 'line')), w.hidden ? areas(w.list) : []], loops = [], out0 = sets[0].filter((l) => l.area < 0).sort((a, b) => a.area - b.area)[0]; if (!out0) return null;
      const real = (l) => { const c = l.circle && Math.abs(Math.abs(l.area) / (Math.PI * l.circle.r ** 2) - 1) < 0.01 ? { c: w.q(l.circle.c), ...dia(l.circle.r * k) } : null, back = (l.area < 0) !== !!w.flip; let pts = l.pts.map(w.q), b = l.sw.map((x) => Math.tan(x * w.turn / 4)); if (back) { pts = pts.slice().reverse(); b = b.map((_, i) => -b[(2 * b.length - 2 - i) % b.length]); } b = b.map((x, i) => { const p = pts[i], q = pts[(i + 1) % pts.length], dx = Math.abs(q.x - p.x), dy = Math.abs(q.y - p.y), Q = Math.SQRT2 - 1; return Math.abs(Math.abs(x) - Q) < 0.002 && Math.abs(dx - dy) < 1e-6 * (dx + dy) ? Math.sign(x) * Q : x; });      // the quarter of a circle, without the rounding of the file
      const cs = [w.q(P(l.box.x1, l.box.y1)), w.q(P(l.box.x2, l.box.y2))]; return { circle: c, pts, bulges: b, area: Math.abs(l.area) * k * k, mid: P((cs[0].x + cs[1].x) / 2, (cs[0].y + cs[1].y) / 2), box: { x1: Math.min(cs[0].x, cs[1].x), x2: Math.max(cs[0].x, cs[1].x), y1: Math.min(cs[0].y, cs[1].y), y2: Math.max(cs[0].y, cs[1].y) } }; };
      w.loops = loops; w.outline = real(out0); const all = [...sets[0].filter((l) => l !== out0).map(real), ...w.list.filter(whole).map((s) => { const r = dia(s.r * k), c = w.q(s.c); return { circle: { c, ...r }, pts: [P(c.x - r.r, c.y), P(c.x + r.r, c.y)], bulges: [1, 1], area: Math.PI * r.r ** 2, box: { x1: c.x - r.r, x2: c.x + r.r, y1: c.y - r.r, y2: c.y + r.r }, dim: s.role === 'hidden' ? 0.5 : 0 }; }), ...sets[1].map(real).map((l) => ({ ...l, dim: l.circle ? 0.5 : 2 }))];
      for (const l of all) if (l.area > 0.3 * eps * eps && l.area < w.outline.area * 0.995 && !loops.some((o) => Math.abs(o.area / l.area - 1) < 0.01 && Math.abs(o.box.x1 - l.box.x1) + Math.abs(o.box.y1 - l.box.y1) + Math.abs(o.box.x2 - l.box.x2) + Math.abs(o.box.y2 - l.box.y2) < 3 * eps)) loops.push(l);
      /* edges along the depth in another view */
      const others = views.filter((o) => o !== w).map((o) => { const m = o.h === w.d ? 'x' : 'y', n = m === 'x' ? 'y' : 'x', shared = o.h === w.d ? o.u : o.h; return { o, m, n, side: shared === w.h ? 'x' : 'y', along: o.lines.filter((s) => s.k === 'line' && Math.abs(s.a[n] - s.b[n]) < 0.3 * eps), slant: o.lines.filter((s) => s.k === 'line' && Math.abs(s.a[n] - s.b[n]) > eps && Math.abs(s.a[m] - s.b[m]) > 0.3 * eps), level: o.lines.filter((s) => s.k === 'line' && Math.abs(s.a[m] - s.b[m]) < 0.3 * eps) }; });
      const D = size[w.d], join = (l) => { const r = []; for (const q of l.sort((x, y) => x[0] - y[0])) if (r.length && q[0] < r[r.length - 1][1] + 0.6 * eps) r[r.length - 1][1] = Math.max(r[r.length - 1][1], q[1]); else r.push(q.slice()); return r; }, both = (a, b) => a.flatMap((p) => b.map((q) => [Math.max(p[0], q[0]), Math.min(p[1], q[1])])).filter((q) => q[1] - q[0] > eps);
      const near = (l) => (v) => l.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), v), snap = (v) => { const l = [0, D, ...others.flatMap((o) => o.level.map((s) => s.a[o.m]))]; const x = near(l)(l.reduce((b, y) => (Math.abs(y - v) < Math.abs(b - v) ? y : b), Infinity)); return Math.abs(x - v) < eps ? x : v; };
      for (const l of loops) {
        const spans = new Map(), add = (a, b, e) => { a = snap(a); b = snap(b); const id = `${a.toFixed(3)},${b.toFixed(3)}`, old = spans.get(id); if (b - a > 0.3 * eps && !(old && old[2] <= e)) spans.set(id, [a, b, e]); };
        for (const o of others) {
          const lo = l.box[o.side + 1], hi = l.box[o.side + 2], edge = (t) => join(o.along.filter((s) => Math.abs(s.a[o.n] - t) < eps).map((s) => [Math.min(s.a[o.m], s.b[o.m]), Math.max(s.a[o.m], s.b[o.m])])), E = [edge(lo), edge(hi)], found = both(...E); o.found = found;
          /* what was cut off at the rim shows only its inner edge */
          const rimmed = found.length ? found.map((f) => [f, 1]) : [...E[0], ...E[1]].filter((q) => q[1] - q[0] > eps).map((f) => [f, 1.5]); if (!l.circle && found.length) for (const f of [...E[0], ...E[1]]) if (f[1] - f[0] > eps && !found.some((q) => Math.abs(q[0] - f[0]) + Math.abs(q[1] - f[1]) < eps)) rimmed.push([f, 3]);
          for (const [f, e] of rimmed) {
            add(...f, e); const inside = new Set(o.level.filter((s) => Math.min(s.a[o.n], s.b[o.n]) < hi - eps && Math.max(s.a[o.n], s.b[o.n]) > lo + eps).map((s) => +s.a[o.m].toFixed(4)));
            const cut = [f[0], ...[...inside].filter((v) => v > f[0] + eps && v < f[1] - eps), f[1]].sort((x, y) => x - y); for (let i = 0; i < cut.length && cut.length < 9; i++) for (let j = i + 1; j < cut.length; j++) add(cut[i], cut[j], e + 1);
            const all = [...new Set(others.flatMap((q) => q.level.map((s) => +s.a[q.m].toFixed(4))))].filter((v) => v > f[0] + eps && v < f[1] - eps && ![...inside].some((x) => Math.abs(x - v) < eps)); if (all.length < 5) for (const v of all) { add(f[0], v, e + 1.5); add(v, f[1], e + 1.5); }
          }
        }
        if (l.circle) for (const o of others) if (o.found.length > 1) add(o.found[0][0], o.found[o.found.length - 1][1], 1);
        if (others.length > 1) for (const f of both(others[0].found, others[1].found)) add(...f, 0);
        const lv = [...new Set([0, D, ...others.flatMap((o) => o.level.filter((s) => Math.min(s.a[o.n], s.b[o.n]) < l.box[o.side + 2] - eps && Math.max(s.a[o.n], s.b[o.n]) > l.box[o.side + 1] + eps).map((s) => +s.a[o.m].toFixed(4)))])].sort((x, y) => x - y); if (!l.circle && lv.length < 8 && !others.some((o) => o.o.hidden)) for (let i = 0; i < lv.length; i++) for (let j = i + 1; j < lv.length; j++) add(lv[i], lv[j], 4);
        const kind = (l.circle ? 0 : l.bulges.some((x) => x) ? 1 : 3) + (l.dim || 0); for (const [a, b, e] of spans.values()) { out.push({ op: 'cut', rank: kind + e, w, l, a, b, vol: l.area * (b - a) }); if (l.circle || l.bulges.some((x) => x) || l.pts.length !== 4) out.push({ op: 'only', rank: kind + e + (l.circle ? 2 : 5), w, l, a, b, vol: Math.max(0, (l.box.x2 - l.box.x1) * (l.box.y2 - l.box.y1) - l.area) * (b - a) }); }
        /* an area with a boss in it: everything around the boss is taken away, the boss stays (M.rings: asked for by live3d.js) */
        if (M.rings) {
          const poly = (o) => (o.circle ? Array.from({ length: 24 }, (_, i) => P(o.circle.c.x + o.circle.r * Math.cos(i * TAU / 24), o.circle.c.y + o.circle.r * Math.sin(i * TAU / 24))) : bent(o.pts, o.bulges)), holds = (o, q) => q !== o && q.area < o.area * 0.98 && q.box.x1 >= o.box.x1 - eps && q.box.x2 <= o.box.x2 + eps && q.box.y1 >= o.box.y1 - eps && q.box.y2 <= o.box.y2 + eps && poly(q).every((e) => within(poly(o), P(e.x + (((q.box.x1 + q.box.x2) / 2) - e.x) * 1e-3, e.y + (((q.box.y1 + q.box.y2) / 2) - e.y) * 1e-3)));
          const inner = loops.filter((q) => holds(l, q)), keep = inner.filter((q) => !inner.some((o) => holds(o, q))); if (keep.length && keep.length < 9) for (const [a, b, e] of spans.values()) out.push({ op: 'ring', rank: 2 + e, w, l, keep, a, b, vol: Math.max(0, l.area - keep.reduce((n, q) => n + q.area, 0)) * (b - a) });
        }
        /* countersinks and the tips of drills: slanted lines on both sides of the middle */
        if (l.circle) for (const o of others) { const c = l.circle.c[o.side], R = l.circle.r; for (const s of o.slant) { const [p, q] = Math.abs(s.a[o.n] - c) > Math.abs(s.b[o.n] - c) ? [s.a, s.b] : [s.b, s.a], r1 = Math.abs(p[o.n] - c), r2 = Math.abs(q[o.n] - c); if (Math.abs(r1 - R) > eps || !(p[o.n] > c)) continue; if (r2 > eps && !o.slant.some((e) => e !== s && [[e.a, e.b], [e.b, e.a]].some(([x, y]) => Math.abs(x[o.n] - (2 * c - p[o.n])) < eps && Math.abs(y[o.n] - (2 * c - q[o.n])) < eps && Math.abs(x[o.m] - p[o.m]) < eps))) continue; const inner = r2 < eps ? 0 : dia(r2).r; out.push({ op: 'cone', rank: 1, w, l, big: snap(p[o.m]), small: snap(q[o.m]), r1: R, r2: inner, a: Math.min(p[o.m], q[o.m]), b: Math.max(p[o.m], q[o.m]), vol: Math.PI * (R * R + R * inner + inner * inner) / 3 * Math.abs(p[o.m] - q[o.m]) }); } }
      }
    }
    /* equal shapes at equal depths are one step: ten holes in a row */
    const sets = new Map(); for (const c of out) { const l = c.l, id = [c.op, c.w.name, c.a.toFixed(2), c.b.toFixed(2), (l.box.x2 - l.box.x1).toFixed(1), (l.box.y2 - l.box.y1).toFixed(1), l.area.toPrecision(3), c.r2 || 0, c.keep ? c.keep.length : ''].join(); if (!sets.has(id)) sets.set(id, []); const g = sets.get(id); if (!g.some((q) => Math.abs(q.l.box.x1 - l.box.x1) + Math.abs(q.l.box.y1 - l.box.y1) < eps)) g.push(c); }
    return [...sets.values()].map((l) => ({ list: l, vol: l.reduce((v, c) => v + c.vol, 0), op: l[0].op, rank: Math.min(...l.map((c) => c.rank)), id: `${l[0].w.name},${l.length},${l[0].l.box.x1.toFixed(1)},${l[0].l.box.y1.toFixed(1)},${l[0].l.area.toPrecision(3)}${l[0].keep ? ',ring' : ''}` })).sort((a, b) => a.rank - b.rank || b.vol - a.vol);
  }
  const frameOf = (w, t) => (w.name === 'front' ? [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, t, 0, 1] : w.d === 2 ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, t, 1] : [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, t, 0, 0, 1]);
  /* a shape of a view, as a body between two depths */
  function bodyOf(w, l, a, b) { const K = Kernel, t = w.name === 'front' ? b : a, h = b - a; return K.placed(l.circle ? K.prim.cylinder(l.circle.c.x, l.circle.c.y, 0, l.circle.r, h) : K.extrude(K.faceOf({ type: 'pline', closed: true, pts: l.pts, bulges: l.bulges }), h), frameOf(w, t)); }
  /* tools that do not touch are taken away in one go */
  function together(list, M) {
    const t = list.map((c) => toolOf(c, M)); if (t.length < 2) return t[0]; const free = list.every((c, i) => list.every((d, j) => j <= i || c.l.box.x2 < d.l.box.x1 || d.l.box.x2 < c.l.box.x1 || c.l.box.y2 < d.l.box.y1 || d.l.box.y2 < c.l.box.y1)); return free && Kernel.compound ? Kernel.compound(t) : t.reduce((a, b) => Kernel.boolean('union', a, b));
  }
  function toolOf(c, M) {
    const K = Kernel, { w, l } = c, D = M.size[w.d], pad = 0.02 * Math.max(...M.size), a = c.a < 1e-6 ? -pad : c.a, b = c.b > D - 1e-6 ? D + pad : c.b; if (c.op === 'cut') return bodyOf(w, l, a, b);
    if (c.op === 'ring') return c.keep.reduce((s, q) => K.boolean('subtract', s, bodyOf(w, q, a - pad, b + pad)), bodyOf(w, l, a, b));
    if (c.op === 'cone') { const up = c.big > c.small, h = Math.abs(c.big - c.small), front = w.name === 'front', lift = (z) => (front ? -z : z), z1 = Math.min(lift(c.big), lift(c.small)), first = lift(c.big) < lift(c.small) ? c.r1 : Math.max(c.r2, 1e-4 * c.r1), last = lift(c.big) < lift(c.small) ? Math.max(c.r2, 1e-4 * c.r1) : c.r1; void up; return K.placed(K.prim.frustum(l.circle.c.x, l.circle.c.y, z1, first, last, h), frameOf(w, 0)); }
    const q = l.box, m = pad, big = { pts: [P(q.x1 - (q.x1 < 1e-6 ? m : 0), q.y1 - (q.y1 < 1e-6 ? m : 0)), P(q.x2 + (q.x2 > M.size[w.h] - 1e-6 ? m : 0), q.y1 - (q.y1 < 1e-6 ? m : 0)), P(q.x2 + (q.x2 > M.size[w.h] - 1e-6 ? m : 0), q.y2 + (q.y2 > M.size[w.u] - 1e-6 ? m : 0)), P(q.x1 - (q.x1 < 1e-6 ? m : 0), q.y2 + (q.y2 > M.size[w.u] - 1e-6 ? m : 0))], bulges: [0, 0, 0, 0] };
    return K.boolean('subtract', bodyOf(w, big, c.a, c.b), bodyOf(w, l, c.a - pad, c.b + pad));
  }
  const edgesOf = (O) => O.pts.map((a, i) => { const b = O.pts[(i + 1) % O.pts.length], u = O.bulges[i]; if (Math.abs(u) < 1e-9) return { k: 'line', a, b }; const sw = 4 * Math.atan(u), d = dist(a, b), r = d / 2 / Math.sin(Math.abs(sw) / 2), h = (d / 2) / Math.tan(sw / 2), c = P((a.x + b.x) / 2 - (b.y - a.y) / d * h, (a.y + b.y) / 2 + (b.x - a.x) / d * h); return { k: 'arc', a, b, c, r, sweep: sw }; });
  /* How well a solid agrees with the lines of the drawing, 0..1, and the part of the drawn lines that it shows */
  function agree(shape, M, strict) {
    let good = 0, sum = 0, seen = 0, total = 0, lost = 0, rim = 0; const shown = new Map(), tol = 0.22 * M.k, step = Math.max(...M.size) / 70;
    for (const w of M.views) {
      let seenBody = shape; if (w.cut) { const big = 3 * Math.max(...M.size), lo = [-big, -big, -big], hi = [big, big, big]; if (w.name === 'front' || w.name === 'left' || w.name === 'bottom') hi[w.d] = w.cut; else lo[w.d] = w.cut; seenBody = Kernel.boolean('subtract', shape, Kernel.prim.box(...lo, ...hi)); }
      const pr = Kernel.projectView([seenBody], w.name, true), conv = (e) => { const f = (x, y) => (w.name === 'bottom' ? P(x, -y) : w.name === 'left' ? P(-x, y) : P(x, y)), t = w.flip ? -1 : 1; if (e.type === 'line') return { k: 'line', a: f(e.x1, e.y1), b: f(e.x2, e.y2) }; if (e.type === 'circle' || e.type === 'arc') { const c = f(e.cx, e.cy), a1 = e.type === 'circle' ? 0 : e.a1, sw = e.type === 'circle' ? TAU : ((e.a2 - e.a1) % TAU + TAU) % TAU, q = (a) => f(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)); return { k: 'arc', c, r: e.r, a: q(a1), b: q(a1 + sw), sweep: sw * t }; } const pts = (e.pts || []).map((q) => f(q.x, q.y)); return { k: 'curve', pts, a: pts[0], b: pts[pts.length - 1] }; };
      const vis = pr.visible.map(conv), hid = pr.hidden.map(conv), dv = w.lines.filter((s) => s.role === 'line'), ds = w.lines.filter((s) => s.role === 'smooth'), dh = w.lines.filter((s) => s.role === 'hidden');
      const points = (s) => { const out = [], poly = s.k === 'curve' ? s.pts : null, len = s.k === 'line' ? dist(s.a, s.b) : s.k === 'arc' ? s.r * Math.abs(s.sweep) : poly.slice(1).reduce((n, p, i) => n + dist(p, poly[i]), 0), n = Math.max(2, Math.min(60, Math.ceil(len / step))), a0 = s.k === 'arc' ? Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x) : 0; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; out.push(s.k === 'line' ? P(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t) : s.k === 'arc' ? P(s.c.x + s.r * Math.cos(a0 + s.sweep * t), s.c.y + s.r * Math.sin(a0 + s.sweep * t)) : poly[Math.min(poly.length - 1, Math.floor(t * poly.length))]); } return { out, w: len / n }; };
      const on = (l, q) => l.some((s) => away(s, q) < tol), look = (list, first, second, weight, drawn1) => { for (const s of list) { const p = points(s); for (const q of p.out) { const v = on(first, q) ? 1 : on(second, q) ? 0.3 : on(ds, q) ? 1 : 0; good += v * p.w * weight; sum += p.w * weight; if (drawn1) { seen += (v ? 1 : 0) * p.w * weight; total += p.w * weight; } } } };
      const O = w.outline; w.rim = w.rim || edgesOf(O);
      for (const s of w.rim) { const p = points(s); for (const q of p.out) { rim += p.w; if (!on(vis, q)) lost += p.w; } } if (strict !== undefined && lost > strict + 0.004 * rim + step * 0.5) return { score: 0, seen: 0, lost };
      shown.set(w, [...vis, ...hid]); look(dv, vis, hid, 1, true); look(vis, dv, dh, 1); if (w.hidden) { look(dh, hid, vis, 0.7, true); for (const s of hid) { const p = points(s); for (const q of p.out) { if (on(dv, q) || on(ds, q) || on(w.mid, q)) continue; sum += 0.7 * p.w; if (on(dh, q)) good += 0.7 * p.w; } } }
    }
    return { score: sum ? good / sum : 0, seen: total ? seen / total : 0, lost, shown };
  }
  /* The part from its views: the outlines pushed through each other, then step by step what makes it agree better with the lines. Yields now and then, so that the window stays alive */
  /* the time allowed for a part must not depend on how fast the computer is, or a slow one gives another solid: one try counts for a quarter of a second
   * at most, however long it takes. Three times the allowed time on the clock is the end in any case */
  let spent = 0, seenAt = 0;
  const clock = () => { const t = Date.now(); spent += Math.max(0, Math.min(250, t - seenAt)); seenAt = t; return spent; }, timer = () => { const w = clock(), t = Date.now(); return (ms) => clock() - w > ms || Date.now() - t > 3 * ms; };
  function* solve(M, limit = 12000, start) {
    const K = Kernel, list = M.steps || candidates(M); if (!list) return null; const over = timer(), pad = 0.05 * Math.max(...M.size); let s = start || null;
    if (!s) for (const w of M.views) { const b = bodyOf(w, w.outline, s || M.views.length < 2 ? -pad : -pad, M.size[w.d] + pad); s = s ? K.boolean('intersect', s, b) : b; }
    let now = agree(s, M);
    /* flats and steps that show in the outlines are cut from a turned body */
    if (start) for (const w of M.views) { try { const q = K.boolean('intersect', s, bodyOf(w, w.outline, -pad, M.size[w.d] + pad)), a = agree(q, M); if (a.score > now.score + 0.003 && a.seen > now.seen - 0.002) { s = q; now = a; } } catch (e) { /* the body stays as it is */ } yield now; }
    const hull = s, base = start ? now.lost : 0, lumps = Math.max(1, K.separate(s).length), steps = [], vol = (q) => K.massProps(q).volume; let v0 = vol(s); M.first = now; const fine = () => now.seen > 0.998 && now.score > (start ? 0.9 : 0.97), late = () => over(limit);
    const attempt = (list) => { try { const q = K.boolean('subtract', s, together(list, M)), v = vol(q); if (!(v > 1e-9) || v > v0 - 1e-7 * v0 || v0 - v < 0.03 * list.reduce((n, c) => n + c.vol, 0) || K.separate(q).length > lumps) return null;      // nothing but a sliver, or the part falls to pieces
         const a = agree(q, M, base); return a.score > now.score + 0.0004 ? { q, a, v, list } : null; } catch (e) { return null; } }, take = (r) => { s = r.q; now = r.a; v0 = r.v; steps.push({ list: r.list, op: r.list[0].op }); };
    /* does the solid show this shape already? */
    const there = (l) => l.every((c) => { const L = now.shown.get(c.w); return L && (c.keep ? c.keep.flatMap(edgesOf) : edgesOf(c.l)).every((s) => [0.1, 0.3, 0.5, 0.7, 0.9].every((t) => { const w = s.k === 'arc' ? Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x) + s.sweep * t : 0, q = s.k === 'arc' ? P(s.c.x + s.r * Math.cos(w), s.c.y + s.r * Math.sin(w)) : P(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t); return L.some((e) => away(e, q) < 0.22 * M.k); })); });
    const shapes = new Map(); for (const g of list) { if (!shapes.has(g.id)) shapes.set(g.id, []); shapes.get(g.id).push(g); }
    for (let round = 0; round < 3 && !fine() && !late(); round++) {
      const before = steps.length; for (const g of shapes.values()) {
        if (!round && there(g[0].list)) continue;
        for (let again = 0; again < 3; again++) {
          let best = null; for (const c of g.slice(0, 14)) { if (c.used || late()) continue; const r = attempt(c.list); if (r && (!best || r.a.score > best.a.score + 0.0002)) best = { ...r, c }; yield now; if (best && best.a.score > 0.9995) break; }
          if (best) { take(best); best.c.used = true; if (fine()) break; continue; }
          if (!again) for (const c of g.slice(0, 4)) if (c.list.length > 1) for (const o of c.list) { if (late()) break; const r = attempt([o]); if (r) take(r); yield now; }
          break;
        }
        if (fine()) break;
      }
      if (steps.length === before) break;
    }
    /* a step that a later one has made wrong, or a part of one, is taken back */
    if (now.score < 0.9995) for (let i = steps.length - 1; i >= 0 && !late(); i--) for (const c of steps[i].list.length > 1 && steps[i].list.length < 7 ? [null, ...steps[i].list] : [null]) {
      if (late() || (steps.length === 1 && !c)) break; let q = hull; const rest = steps.map((g, j) => (j !== i ? g : c ? { ...g, list: g.list.filter((e) => e !== c) } : null)).filter((g) => g && g.list.length); try { for (const g of rest) q = K.boolean('subtract', q, together(g.list, M)); const a = agree(q, M, base); if (a.score > now.score + 0.0004) { s = q; now = a; steps.splice(0, steps.length, ...rest); yield now; break; } } catch (e) { /* it stays */ } yield now;
    }
    /* the diameters and radii that are now in the part */
    const radii = [M.views.map((w) => w.outline), steps.flatMap((g) => g.list.map((c) => c.l))].flat().flatMap((l) => (l.circle ? [l.circle.r] : l.pts.map((p, i) => { const b = l.bulges[i]; return b ? dist(p, l.pts[(i + 1) % l.pts.length]) / 2 / Math.sin(2 * Math.atan(Math.abs(b))) : 0; }))).filter((r) => r > 0);
    for (const t of M.S.texts) if (t.size && !t.sheet && (t.size.kind === 'dia' || t.size.kind === 'rad') && radii.some((r) => Math.abs((t.size.kind === 'dia' ? t.size.v / 2 : t.size.v) / r - 1) < 0.01)) M.used.add({ t, text: t.s });
    return { shape: s, ...now, steps, late: late() };
  }
  /* ================= the page as a drawing ================= */
  const LAYERS = { line: ['Outline', 7], hidden: ['Hidden', 8, 'HIDDEN'], center: ['Center', 1, 'CENTER'], hatch: ['Hatching', 8], dim: ['Dimensions', 3], sheet: ['Sheet', 8], text: ['Text', 7] };
  /* the objects of the page, k real units to a millimetre of paper: chains of dashes are one line again, nothing is drawn twice */
  function drawing(S, k) {
    const out = [], dash = Math.abs(k - 1) < 1e-9 ? {} : { ltScale: +k.toPrecision(3) }, aci = (c) => (typeof window !== 'undefined' && window.CadoraPlus2 ? window.CadoraPlus2.nearestAci(c) : 7), put = (e, role, color) => out.push({ ...e, layer: LAYERS[role][0], color: aci(color), ...(role === 'hidden' || role === 'center' ? dash : {}) }), paths = new Map();
    for (const s of S.segs) { if (!paths.has(s.path)) paths.set(s.path, []); paths.get(s.path).push(s); }
    for (const [p, l] of paths) {
      const first = l[0]; if (first.chain || l.some((s) => s.chain)) { for (const s of l) if (s.span) put({ type: 'line', x1: s.span[0].x, y1: s.span[0].y, x2: s.span[1].x, y2: s.span[1].y }, s.role === 'hidden' ? 'hidden' : 'center', s.color); else if (!s.chain) for (const e of Read.ents({ segs: [s] })) put(e, LAYERS[s.role] ? s.role : 'line', s.color); continue; }
      const same = l.length === p.segs.length && l.every((s) => s.role === first.role && s.a === p.segs[l.indexOf(s)].a && s.b === p.segs[l.indexOf(s)].b); if (same && LAYERS[first.role]) { for (const e of Read.ents(p)) put(e, first.role, first.color); continue; }
      for (const s of l) if (LAYERS[s.role]) for (const e of Read.ents({ segs: [s] })) put(e, s.role, s.color);
    }
    const inSheet = (q) => S.texts.some((t) => t.sheet && Math.abs(t.mid.y - q.y) < 12 && Math.abs(t.mid.x - q.x) < 25);
    for (const a of S.arrows) put({ type: 'hatch', pattern: 'SOLID', loops: [a.loop] }, 'dim', a.color);
    for (const [, list] of Read.grouped(S.solid)) { const p = list[0], loops = list.map((q) => Read.outline(q)).filter((l) => l.length > 2); if (loops.length) put({ type: 'hatch', pattern: 'SOLID', loops }, inSheet(loops[0][0]) ? 'sheet' : 'line', p.fill); }
    for (const t of S.texts) out.push({ type: 'text', x: t.x, y: t.y, h: t.h, rot: t.rot, text: t.s, layer: LAYERS[t.sheet || t.h > 0.08 * S.h ? 'sheet' : t.dim ? 'dim' : 'text'][0], color: 7 });
    return k === 1 ? out : out.map((e) => Ent.transform(e, G.mScale(P(0, 0), k)));
  }
  /* everything that can be read from one page */
  function understand(page, more = []) {
    const S = sort(page); for (const d of more) { S.dims.push(d); S.texts.push(d.t); } const V = views(S);
    /* what sticks out beyond the edges that are the same on both sides belongs to a dimension, when the view from the end says how high the part is */
    for (const v of V) { const a = axisOf(v, V)[0]; if (!a || !a.trim || a.score < 1.3) continue; const n = a.lying ? 'y' : 'x', out = v.segs.filter((s) => s.role !== 'hidden' && s.box.some((q) => Math.abs(q[n] - a.c) > a.trim + 0.2)); if (!out.length || out.length > 0.3 * v.segs.length) continue; for (const s of out) s.role = 'dim'; v.segs = v.segs.filter((s) => !out.includes(s)); v.box = boxOf(v.segs); }
    const c = V.flatMap((v) => axisOf(v, V).slice(0, 1).map((ax) => ({ v, ax }))).sort((a, b) => b.ax.score - a.ax.score)[0]; let model = null; if (c && c.ax.score >= 1.3) model = turned(c.v, c.ax, V, S); if (model) True.hole(model, S, V);
    const main = model ? model.view : V[0], sizes = S.texts.filter((t) => t.size && !t.sheet), used = new Set(model ? model.used.map((d) => d.t) : []);
    const B = model ? null : ball(S, V); return { S, V, model, ball: B, score: c ? c.ax.score : 0, k: (main && main.k) || (B && B.k) || 0, sizes, left: sizes.filter((t) => !used.has(t)) };
  }
  /* a ball: a round outline with a spherical diameter, and nothing else in the view */
  function ball(S, V) {
    const t = S.texts.find((q) => q.size && !q.sheet && /^(?:\d+\s*[xX×]\s*)?S\s?[ØRø⌀]/.test(q.s.trim())); if (!t) return null; const v = V.find((q) => { const l = q.segs.filter((s) => s.role === 'line' || s.role === 'hidden'); return l.length && l.every((s) => s.k === 'arc' && dist(s.c, l[0].c) < 0.1 && Math.abs(s.r - l[0].r) < 0.05) && l.reduce((n, s) => n + Math.abs(s.sweep), 0) > 0.95 * TAU; }); if (!v) return null;
    const R = t.size.kind === 'rad' ? t.size.v : t.size.v / 2; return { R, used: [t], kind: 'Ball', k: R / v.segs.find((s) => s.k === 'arc').r, notes: [] };
  }
  /* a flat part: one view with everything cut through, and its thickness in words */
  function flatPart(r) {
    let h = 0, T = null; for (const t of r.S.texts) { const m = t.s.replace(/,(?=\d)/g, '.').match(/(?:\bthk\.?|\bthickness|\bt)\s*[=:.\-]?\s*(\d*\.?\d+)|(\d*\.?\d+)\s*(?:mm\s*)?(?:thk\b|thick\b)/i); if (m && +(m[1] || m[2]) > 0) { h = +(m[1] || m[2]); T = t; break; } } const v = r.V.find((q) => q.k && q.dims.length); if (!h || !v) return null;
    const M = aligned({ F: v, T: null, R: null }, r.S, 'first'), w = M.views[0]; M.size[1] = h; const list = areas(w.list.filter((s) => s.role === 'line')).filter((l) => l.area < 0).sort((a, b) => a.area - b.area); if (!list.length) return null; if (!candidates(M)) return null;
    const holes = list.slice(1).map((l) => w.loops.find((o) => Math.abs(o.area / (Math.abs(l.area) * M.k * M.k) - 1) < 0.03 && Math.abs(o.mid.x - w.q(P((l.box.x1 + l.box.x2) / 2, 0)).x) < 0.2 * M.k && Math.abs(o.mid.y - w.q(P(0, (l.box.y1 + l.box.y2) / 2)).y) < 0.2 * M.k)).filter(Boolean); let s = Kernel.extrude(Kernel.faceOf({ type: 'pline', closed: true, pts: w.outline.pts, bulges: w.outline.bulges }), h);
    for (const l of holes) { s = Kernel.boolean('subtract', s, Kernel.placed(l.circle ? Kernel.prim.cylinder(l.circle.c.x, l.circle.c.y, 0, l.circle.r, 3 * h) : Kernel.extrude(Kernel.faceOf({ type: 'pline', closed: true, pts: l.pts, bulges: l.bulges }), 3 * h), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -h, 1])); if (l.circle && l.circle.t) M.used.add({ t: l.circle.t }); }
    return { solids: [s], used: [T, ...[...M.used].map((d) => d.t)], bad: M.bad, kind: 'Flat part', k: M.k, notes: list.length - 1 > holes.length ? ['an opening could not be read'] : [] };
  }
  /* The 3D of what was read. A round part is turned; any other part is made from its views. Yields now and then */
  function* model3d(r, setting) {
    const known = angleOf(r.S), t = triple(r.V), round = function* () {
      const m = r.model, o = m.axis.round, a = m.view.box, b = o && o.box, after = o && (m.axis.lying ? b.x1 > a.x1 : b.y1 > a.y1), side = (q, way) => (!o || after !== (way === 'first') ? 1 : -1), out = { solids: buildTurned(m, side(m, known || setting)), used: m.used.map((d) => d.t), bad: m.bad, notes: m.notes, kind: 'Turned part', k: m.view.k };
      /* Is there a view from the end? Then the lines of the views show whether holes and flats beside the axis were read well */
      const ended = o && m.axis.beside.filter((e) => e.o.hatch.length < 4), t2 = o && ended.length && !m.hole ? triple(r.V, m.view, ended) : null; if (!t2) return out;
      let best = null; const ends2 = { ...m.axis, beside: ended }, ways = (known ? [known] : [setting, setting === 'first' ? 'third' : 'first']).map((way) => { const M = aligned(t2, r.S, way); M.steps = candidates(M); return { way, M }; }).filter((w) => w.M.steps), over = timer(), left = () => !over(12000);
      const good = () => best && best.seen > 0.998 && best.score > 0.99, enough = () => good() || (best && best.seen > 0.975 && best.score > 0.95 && over(5000)), tried = function* (list) {
        const starts = []; for (const [q, M] of list) for (const d of q && q.ops.length && !evenOps(q.ops) ? [1, -1] : [1]) { if (!q || !q.bodies.length) continue; try { const s0 = buildTurned(q, d), s1 = s0[0], lo = s1.boundingBox.bounds; if (s0.length !== 1 || [0, 1, 2].some((i) => M.size[i] && Math.abs(lo[1][i] - lo[0][i] - M.size[i]) > 0.02 * Math.max(...M.size))) continue; const s = Kernel.placed(s1, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -lo[0][0], -lo[0][1], -lo[0][2], 1]), g = agree(s, M), old = starts.find((e) => e.q === q && e.M === M); if (!old) starts.push({ s, q, M, i: starts.length, ...g }); else if (g.score > old.score + 0.0004) Object.assign(old, { s, ...g }); } catch (e) { /* the other ways remain */ } yield; }
        /* the start that agrees best is improved first; the others only while something is missing and there is time */
        const step = (e) => Math.round(e.score / 0.002); starts.sort((a, b) => step(b) - step(a) || a.i - b.i);
        for (const e of starts) { if (best && (!left() || enough() || e.score < best.score - 0.06)) break; const q = yield* solve(e.M, best ? 4000 : 9000, e.s); if (q && (!best || q.score > best.score + 0.002)) best = { ...q, M: e.M, q: e.q }; if (good()) break; }
      };
      /* first with the shapes that the views from the ends show, then turned as a whole */
      yield* tried(ways.flatMap(({ way, M }) => { try { const two = twoEnded(m.view, ends2, r.V, r.S, way); return two ? [[two, M], ...(two.doubt ? [[twoEnded(m.view, ends2, r.V, r.S, way, true), M]] : [])] : []; } catch (e) { return []; } }));
      if (!enough()) { const plain = turned(m.view, { ...m.axis, round: null }, r.V, r.S); yield* tried(ways.flatMap(({ M }) => [[m, M], [plain, M]])); }
      /* the search ends when it is near enough or out of time: the part that was simply turned counts when the lines of all views fit it better */
      if (best && !good() && out.solids.length === 1) { try { const { M } = ways[0], lo = out.solids[0].boundingBox.bounds[0], g = agree(Kernel.placed(out.solids[0], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...lo.map((x) => -x), 1]), M); if (g.seen >= best.seen && g.score > best.score + 0.002) return { ...out, seen: g.seen, score: g.score, notes: g.seen > 0.99 ? m.vague || [] : m.notes }; } catch (e) { /* not compared */ } }
      if (!best || best.seen < (out.solids.length > 1 ? 0.95 : 0.8)) { try { const { M } = ways[0], s1 = out.solids.length > 1 ? Kernel.compound(out.solids.map((q) => q.clone())) : out.solids[0], lo = s1.boundingBox.bounds[0], g = agree(Kernel.placed(s1, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...lo.map((x) => -x), 1]), M); if (out.solids.length < 2 || g.seen < 0.95) Object.assign(out, { seen: g.seen, score: g.score }); } catch (e) { /* not compared */ } return out; } return { ...out, solids: [best.shape], used: [...new Set([...best.q.used, ...best.M.used].map((d) => d.t))], bad: best.q.bad, seen: best.seen, score: best.score, steps: best.steps, notes: best.seen > 0.99 ? best.q.vague || [] : best.q.notes };
    };
    if (r.model && (r.score >= 2.2 || !t || r.model.hole)) return yield* round();
    if (t) {
      let best = null; for (const way of known ? [known] : setting === 'third' ? ['third', 'first'] : ['first', 'third']) { const M = aligned(t, r.S, way), q = yield* solve(M, known ? 15000 : 8000); if (q && (!best || q.score > best.score + 0.002)) best = { ...q, M }; }
      if (best && (best.seen > 0.9 || !r.model) && best.seen > 0.6) return { solids: [best.shape], used: [...best.M.used].map((d) => d.t), bad: best.M.bad, kind: 'Part', k: best.M.k, seen: best.seen, score: best.score, steps: best.steps, notes: [] };
      if (r.model) return yield* round(); return null;
    }
    return r.ball ? { ...r.ball, solids: [Kernel.prim.sphere(0, 0, 0, r.ball.R)] } : flatPart(r);
  }

  /* ================= the command ================= */
  const W = () => window.WebCAD, COLORS = [9, 30, 3, 1, 5, 6, 40, 4]; let waiting = null;
  function* PDFTO3D(api) {
    const wait = window.DrawingViews.waitFor, L = window.CadoraPlus2, ask = (type, prompt, o = {}) => ({ type, prompt, ...o }); let { bytes, name } = waiting || {}; waiting = null;
    if (!bytes) { const f = yield* wait(L.pickFile('.pdf,application/pdf')); if (!f) return; bytes = new Uint8Array(yield* wait(f.arrayBuffer())); name = f.name; }
    api.log(`Reading ${name || 'the PDF'}…`, 'muted'); let pdf, lib, page; try { lib = yield* wait(L.pdfjs()); pdf = yield* wait(L.readPDF(bytes)); } catch (e) { api.log(`This PDF cannot be read: ${e.message || e}`, 'err'); return; }
    let n = 1; if (pdf.numPages > 1) { const v = yield ask('number', `Enter page number (1-${pdf.numPages}) <1>`, { default: 1 }); if (typeof v !== 'number') return; n = Math.min(pdf.numPages, Math.max(1, Math.round(v))); }
    try { page = yield* wait(Read.read(yield* wait(pdf.getPage(n)), lib, { pdf })); } catch (e) { api.log(`PDF import failed: ${e.message || e}`, 'err'); return; }
    if (page.paths.length < 3) { yield* scanned(api, { pdf, page: n, name }); return; }
    const r = understand(page); let k = r.k;
    if (!k) { const v = yield ask('number', 'No sizes could be read. Enter the scale: real units for 1 mm of paper <1>', { default: 1 }); k = typeof v === 'number' && v > 0 ? v : 1; if (r.model) r.model = null; }
    const made3 = able(r) ? yield* build(api, r) : null, off3 = !!made3 && unlike(made3), solids = made3 && !off3 ? made3.solids : [];
    for (const [nm, c, lt] of Object.values(LAYERS)) if (!api.layerExists(nm)) api.allLayers().push({ ...W().newLayer(nm, c), ...(lt ? { lt } : {}) });
    /* From here on nothing waits any more, so that all of it is one step of undo. It is put beside what the drawing already holds */
    const old = W().doc.entities.length ? W().extents() : null, has = !!old && Number.isFinite(old.x2), dx = has ? old.x2 + page.w * k * 0.1 : 0, tall = page.h * k, next = has ? W().doc.entities.reduce((m, e) => { let b; try { b = Ent.bbox(e); } catch (x) { return m; } return b && b.x2 > m.x2 ? b : m; }, { x2: -Infinity, y1: 0, y2: 0 }) : null, dy = has && (next.y1 > 2 * tall || next.y2 < -tall) ? next.y1 : 0, ents = drawing(r.S, k), move = G.mTranslate(dx, dy), ids = ents.map((e) => api.add(dx || dy ? Ent.transform(e, move) : e).id);      // level with the object it stands beside, when that lies far from the origin
    api.log(`${name || 'PDF'}: ${ents.length} objects, ${k === 1 ? 'full size' : `in real size (1 mm on the paper is ${+k.toFixed(4)})`}, sorted into layers.`);
    if (solids.length) {
      const made = place(api, solids, made3.kind, P(dx + page.w * k, dy + page.h * k / 2)); report(api, r, made3); show3d([...ids, ...made.map((e) => e.id)]);
    } else {
      if (off3) unlikeSay(api, made3); else api.log('The 3D of this drawing could not be read by itself: only the 2D was made. It works for turned parts, for parts with a front view and a top or side view level with it, and for flat parts with their thickness in words. For others use REBUILD: click inside each view.', 'hint');
      api.zoom.objects(ids);
    }
    if (has) api.log('The drawing held other objects already. The new ones stand to the right of them; ZOOM Extents shows all.', 'hint');
    api.markDirty(); if (window.DrawCheckTool) window.DrawCheckTool.hint(api);
  }
  /* a solid that shows hardly more than half of the drawing is another part: better none than a wrong one */
  const unlike = (m) => m.seen !== undefined && m.seen < 0.75, unlikeSay = (api, m) => api.log(`No 3D part was made: the one that was read shows only ${Math.floor(m.seen * 100)}% of the lines of the views, so it would be wrong. The 2D drawing is there. REBUILD makes the part from views that you point at.`, 'err');
  /* is there anything to make a solid from? */
  const able = (r) => !!(r.model || r.ball || triple(r.V) || r.S.texts.some((t) => /thk|thick/i.test(t.s)));
  function* kernel(api) { if (Kernel.ok()) return true; api.log('Loading the 3D kernel…', 'muted'); yield* window.DrawingViews.waitFor(Kernel.load()); return Kernel.ok(); }
  function* build(api, r) {
    const wait = window.DrawingViews.waitFor; if (!(yield* kernel(api))) { api.log('3D kernel could not be loaded: only the 2D drawing was made.', 'err'); return null; }
    api.log('Building the 3D part…', 'muted'); yield* wait(new Promise((f) => setTimeout(f, 20)));
    try { const g = model3d(r, api.S.projAngle === 'third' ? 'third' : 'first'); let last = Date.now(); for (;;) { const q = g.next(); if (q.done) return q.value; if (Date.now() - last > 150) { yield* wait(new Promise((f) => setTimeout(f, 0))); last = Date.now(); } } } catch (e) { api.log(`The 3D part could not be built: ${e.message || e}`, 'err'); return null; }
  }
  /* the solids stand on the ground, to the right of a point */
  function place(api, solids, name, at) {
    if (!api.layerExists('3D')) api.allLayers().push(W().newLayer('3D', 9));
    const b = solids.map((s) => s.boundingBox.bounds), lo = [0, 1, 2].map((i) => Math.min(...b.map((q) => q[0][i]))), hi = [0, 1, 2].map((i) => Math.max(...b.map((q) => q[1][i]))), gap = Math.max(...hi.map((v, i) => v - lo[i])) * 0.3, to = [at.x + gap - lo[0], at.y - (lo[1] + hi[1]) / 2, -lo[2]];
    const made = solids.map((s, i) => api.add({ ...Kernel.toEnt(Kernel.placed(s, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...to, 1]), solids.length > 1 ? `Part ${i + 1}` : name), layer: '3D', color: COLORS[i % COLORS.length] })), vol = solids.reduce((v, s) => v + Kernel.massProps(s).volume, 0), f = (v) => String(+v.toFixed(3));
    api.log(`3D: ${made.length} solid(s), ${hi.map((v, i) => f(v - lo[i])).join(' x ')}, volume ${f(vol)}.`); return made;
  }
  /* turns to the 3D view and to the new objects, however far from them the rest of the drawing lies. box: with the objects that lie in it */
  function show3d(ids, box) {
    W()._int.setWorkspace('3d', false); View3D.setStyle('Shaded with edges'); View3D.setView('SE Isometric', { instant: true }); const all = [...ids];
    if (box) for (const e of W().api.visibleEntities()) { let b; try { b = Ent.bbox(e); } catch (x) { continue; } if (b && b.x1 >= box.x1 && b.x2 <= box.x2 && b.y1 >= box.y1 && b.y2 <= box.y2) all.push(e.id); }
    if (View3D.split) { View3D.fitViews(all); return; }
    if (!View3D.zoomer.objects(all)) W().zoomExtents();
  }
  /* a page that holds only a picture: its lines can be traced, but the tracing of pictures does the rest, up to the solid */
  function* scanned(api, src) {
    api.log('There are no lines on this page: it is a scan or a photo. The best way is the PDF, DWG or DXF from the CAD program itself. Without it the picture can be traced: that gives the 2D drawing, and the 3D part where the views and numbers are clear enough.', 'hint');
    const r = yield { type: 'keyword', prompt: 'Trace the picture of this page? [Yes/No] <Yes>', options: ['Yes', 'No'], default: { option: 'Yes' } }; if (r && r.option === 'Yes') yield* window.TraceImage.trace(api, src);
  }
  function report(api, r, m) {
    const used = new Set(m.used), left = r.sizes.filter((t) => !used.has(t)).map((t) => t.s.trim()), n = r.sizes.length; api.log(`Sizes on the drawing: ${n}. Used for the 3D: ${n - left.length}.`);
    if (left.length) api.log(`Not used, check these yourself: ${left.join(', ')}.`, 'hint'); for (const d of m.bad || []) api.log(`The size ${d.text} contradicts the others and was left out.`, 'hint'); for (const t of new Set(m.notes)) api.log(`Note: ${t}.`, 'hint');
    if (m.seen !== undefined) { const clean = m.score > (m.kind === 'Turned part' ? 0.9 : 0.96); if (m.seen > 0.995) api.log(clean ? 'Checked: the 3D part shows every line of the views.' : 'Checked: the 3D part shows every line of the views, but it also has edges that the drawing does not show. Compare the part with the drawing.', clean ? undefined : 'hint'); else api.log(`Checked: the 3D part shows ${Math.floor(m.seen * 100)}% of the lines of the views. Something is missing: compare the part with the drawing.`, 'err'); }
    api.log('A size that is not written was taken from the lines of the drawing. Compare the part with the drawing before you make it.', 'hint');
  }
  function open(bytes, name) { waiting = { bytes, name }; W().startCommand('PDFTO3D'); }
  function* run(api, bytes, name) { waiting = { bytes, name }; yield* PDFTO3D(api); }      // inside another command
  if (typeof Commands !== 'undefined') { Commands.defs.PDFTO3D = [PDFTO3D, 'Makes an editable 2D drawing and a 3D solid from the drawing in a PDF in one step']; Object.assign(Commands.aliases, { PDF3D: 'PDFTO3D', PDF2CAD: 'PDFTO3D', PDFTOCAD: 'PDFTO3D' }); }
  return { run, scanned, unlike, unlikeSay, able, kernel, build, place, show3d, report, areas, angleOf, triple, aligned, candidates, solve, together, open, understand, model3d, drawing, sort, views, axisOf, fromEnd, turned, buildTurned, agree, bodyOf, section, sized, twoEnded, lookAt, holeNotes, area, sizeOf, scaleOf, away, whole, flat, upright, angle, boxOf, median };
})();
if (typeof window !== 'undefined') window.Pdf3D = Pdf3D;
if (typeof module !== 'undefined') module.exports = Pdf3D;
