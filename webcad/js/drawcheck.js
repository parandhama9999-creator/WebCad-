// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* DRAWCHECK: does the drawing say the same thing everywhere? It compares what is written with what is drawn:
 *
 *   size     a written size and the length between its arrows differ (views that are not to scale)
 *   circle   a circle in the view from the end has another size than the diameter written at the side view
 *   hole     the walls of a hole with corners in the section do not fit the view from the end
 *   sum      sizes that contradict each other: a chain and its total, across flats and across corners
 *   shape    the name says bi-hex, hexagon or square, the figure is another one
 *   missing  a size, a tolerance or a fit that is not written
 *
 * It only lists them. Nothing is changed before the user presses a button, and each change is one step of undo.
 * Works on dimensions, and on loose lines, arrows and texts as they come from a PDF. Then DRAWING3D makes the solid from the corrected drawing.
 * The first part is plain arithmetic, tested without the app. */
'use strict';
const DrawCheck = (() => {
  const P = (x, y) => ({ x, y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), TAU = 2 * Math.PI, MARK = 'Check';
  const D3 = () => (typeof Pdf3D !== 'undefined' ? Pdf3D : require('./pdf3d.js')), True = () => (typeof TrueSize !== 'undefined' ? TrueSize : require('./truesize.js'));
  const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; }, num = (v) => String(+(+v).toFixed(3));
  const decimals = (t) => { const m = String(t).replace(',', '.').match(/\d*\.(\d+)/); return m ? m[1].length : 0; };

  /* ================= the drawing as a page ================= */
  const bend = (a, b, g) => { const L = dist(a, b), w = 4 * Math.atan(g), h = L / 2 / Math.tan(w / 2), m = P((a.x + b.x) / 2, (a.y + b.y) / 2), n = P(-(b.y - a.y) / L, (b.x - a.x) / L), c = P(m.x + n.x * h, m.y + n.y * h); return { k: 'arc', a, b, c, r: dist(a, c), sweep: w }; };
  const plain = (t) => { let s = String(t || ''); if (typeof Ent !== 'undefined' && Ent.ctrlCodes) s = Ent.ctrlCodes(s); return s.replace(/\\P/g, '\n').replace(/\\S([^;]*?)[\^#/]([^;]*?);/g, ' $1/$2 ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/[{}]/g, '').replace(/\\~/g, ' '); };
  /* one object as pieces of line, or null when it is none that can be compared */
  function pieces(e) {
    if (e.type === 'line') return [{ k: 'line', a: P(e.x1, e.y1), b: P(e.x2, e.y2) }];
    if (e.type === 'circle') return [{ k: 'arc', a: P(e.cx + e.r, e.cy), b: P(e.cx + e.r, e.cy), c: P(e.cx, e.cy), r: e.r, sweep: TAU }];
    if (e.type === 'arc') { const at = (w) => P(e.cx + e.r * Math.cos(w), e.cy + e.r * Math.sin(w)); return [{ k: 'arc', a: at(e.a1), b: at(e.a2), c: P(e.cx, e.cy), r: e.r, sweep: (((e.a2 - e.a1) % TAU) + TAU) % TAU || TAU }]; }
    if (e.type === 'pline' && e.pts) return e.pts.map((a, i) => [a, e.pts[i + 1] || (e.closed ? e.pts[0] : null), (e.bulges || [])[i] || 0]).filter(([a, b]) => b && dist(a, b) > 1e-9).map(([a, b, g]) => (Math.abs(g) > 1e-9 ? bend(P(a.x, a.y), P(b.x, b.y), g) : { k: 'line', a: P(a.x, a.y), b: P(b.x, b.y) }));
    return null;
  }
  /* what is written at a dimension of the drawing, and its two ends */
  function realDim(e, h) {
    if (e.kind === 'ang' || e.kind === 'arcl' || e.kind === 'ord') return null; const own = e.text && String(e.text).trim() && !String(e.text).includes('<>'), ds = typeof Ent !== 'undefined' && Ent.dimStyleOf ? Ent.dimStyleOf(e) : { lfac: 1 }, fac = ds.lfac || 1, said = own ? plain(e.text) : typeof Ent !== 'undefined' ? plain(Ent.dimLabel(e)) : '', s = own ? D3().sizeOf(said) : null; if (own && !s) return { e, empty: true, said };
    let p, q, feet, kind = 'len', drawn;
    if (e.kind === 'rad' || e.kind === 'dia') { const w = Math.atan2(e.oy - e.y1, e.ox - e.x1), u = P(Math.cos(w) * e.r, Math.sin(w) * e.r), c = P(e.x1, e.y1); q = P(c.x + u.x, c.y + u.y); p = e.kind === 'dia' ? P(c.x - u.x, c.y - u.y) : c; feet = [p, q]; kind = e.kind; drawn = e.kind === 'dia' ? 2 * e.r : e.r; }
    else { const rot = e.rot == null ? Math.atan2(e.y2 - e.y1, e.x2 - e.x1) : e.rot, u = P(Math.cos(rot), Math.sin(rot)), on = (x, y) => { const t = (x - e.ox) * u.x + (y - e.oy) * u.y; return P(e.ox + u.x * t, e.oy + u.y * t); }; p = on(e.x1, e.y1); q = on(e.x2, e.y2); feet = [P(e.x1, e.y1), P(e.x2, e.y2)]; drawn = dist(p, q); if (/^(\d+\s*[xX×]\s*)?Ø/.test(said)) kind = 'dia'; }
    return { e, own: !!own, said, v: own ? s.v : drawn * fac, n: s ? s.n : 1, across: s ? s.across : undefined, loose: !!(s && s.loose), kind, p, q, feet, fac, h };
  }
  /* entities → page in millimetres of paper, as Pdf3D reads it. layers: name → linetype */
  function pageOf(ents, layers = {}) {
    const mine = ents.filter((e) => !e.plane && e.layer !== MARK && !e.hidden), pc = new Map(), skipped = {}; for (const e of mine) { const s = pieces(e); if (s) pc.set(e, s); }
    /* what stands in a block is compared too, but it is not redrawn */
    const inner = [], open = (e, id, deep) => { let l = []; try { l = Ent.explode(e) || []; } catch (x) { return; } for (const c of l) { if (inner.length > 8000) return; const o = { ...c, layer: !c.layer || c.layer === '0' ? e.layer : c.layer, id, fixed: true }; if (c.type === 'insert') { if (deep < 4) open(o, id, deep + 1); } else if (!o.plane && !/^sheet$/i.test(o.layer || '')) { const s = pieces(o); if (s) { pc.set(o, s); inner.push(o); } else if (o.type === 'hatch') inner.push(o); } } };
    if (typeof Ent !== 'undefined' && Ent.explode) for (const e of mine) if (e.type === 'insert' && !/title|border|frame|sheet/i.test(e.name || '')) open(e, e.id, 0);
    const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }, grow = (q) => { box.x1 = Math.min(box.x1, q.x); box.y1 = Math.min(box.y1, q.y); box.x2 = Math.max(box.x2, q.x); box.y2 = Math.max(box.y2, q.y); }; for (const s of pc.values()) for (const q of s) { if (q.k === 'arc') { grow(P(q.c.x - q.r, q.c.y - q.r)); grow(P(q.c.x + q.r, q.c.y + q.r)); } else { grow(q.a); grow(q.b); } }
    const words = mine.filter((e) => (e.type === 'text' || e.type === 'mtext') && plain(e.text).trim()), dims = mine.filter((e) => e.type === 'dim'); for (const t of words) grow(P(t.x, t.y)); for (const d of dims) { grow(P(d.ox == null ? d.x1 : d.ox, d.oy == null ? d.y1 : d.oy)); } if (!(box.x2 > box.x1)) return null;
    /* Is there a border? Only when lines run along all four sides of everything. Without one the page is made larger, so that the outline of a part is not taken for it */
    { const e = 0.004 * Math.max(box.x2 - box.x1, box.y2 - box.y1), l = [...pc.values()].flat().filter((s) => s.k === 'line'), side = (n, m, v) => l.some((s) => Math.abs(s.a[n] - v) < e && Math.abs(s.b[n] - v) < e && Math.abs(s.a[m] - s.b[m]) > 0.3 * (box[m + 2] - box[m + 1])), inside = [...pc.keys()].filter((q) => pc.get(q).every((s) => [s.a, s.b].every((a) => a.x > box.x1 + e && a.x < box.x2 - e && a.y > box.y1 + e && a.y < box.y2 - e))).length;
      if (!(side('x', 'y', box.x1) && side('x', 'y', box.x2) && side('y', 'x', box.y1) && side('y', 'x', box.y2) && inside > 3 && words.length + dims.length > 0)) { const p = 0.3 * Math.max(box.x2 - box.x1, box.y2 - box.y1); box.x1 -= p; box.y1 -= p; box.x2 += p; box.y2 += p; } }
    const hs = [...words.map((t) => t.h || t.height), ...dims.map((d) => (typeof Ent !== 'undefined' && Ent.dimStyleOf ? Ent.dimStyleOf(d).h || Ent.dimStyleOf(d).txt : 0))].filter((v) => v > 0), wide = Math.max(box.x2 - box.x1, box.y2 - box.y1), k0 = hs.length ? median(hs) / 2.6 : wide / 280, k = Math.min(Math.max(k0, wide / 1500), wide / 60), o = P(box.x1, box.y1), q = (a) => P((a.x - o.x) / k, (a.y - o.y) / k), back = (a) => P(a.x * k + o.x, a.y * k + o.y);
    const small = (s) => (s.k === 'arc' ? { ...s, a: q(s.a), b: q(s.b), c: q(s.c), r: s.r / k } : { ...s, a: q(s.a), b: q(s.b) }), dashOf = (e) => { const lt = String(e.lt && !/bylayer/i.test(e.lt) ? e.lt : layers[e.layer] || ''); return /cent|phant|chain|dashdot|divide/i.test(lt) ? [6, 1, 1, 1] : /hid|dash|dot/i.test(lt) ? [2, 1] : null; };
    const paths = [], texts = [], sheet = []; const path = (e, segs, x = {}) => ({ segs: segs.map(small), closed: false, stroke: `#${e.layer}/${e.color == null ? '' : e.color}`, fill: null, width: 0.25, dash: dashOf(e), layer: e.layer, ent: e.id, ...(e.fixed ? { fixed: true } : {}), ...(/^hatch/i.test(e.layer || '') ? { hatch: true } : {}), ...x });
    for (const e of [...mine, ...inner]) {
      if (/^sheet$/i.test(e.layer || '')) { sheet.push(e.id); if (e.type !== 'text' && e.type !== 'mtext') continue; }
      if (pc.has(e)) paths.push(path(e, pc.get(e)));
      else if (e.type === 'hatch') { if (e.pattern === 'SOLID' && !e.pat || e.grad) for (const l of e.loops || []) paths.push(path(e, l.map((a, i) => ({ k: 'line', a, b: l[(i + 1) % l.length] })), { stroke: null, fill: '#0', dash: null })); else if (typeof Ent !== 'undefined') { const l = Ent.explode(e) || []; if (l.length < 4000) for (const s of l) if (s.type === 'line') paths.push(path(e, pieces(s), { hatch: true, dash: null })); } }
      else if (e.type === 'text' || e.type === 'mtext') { const h = (e.h || e.height || 2.6 * k), rot = e.rot || 0; plain(e.text).split('\n').forEach((s, i) => { if (!s.trim()) return; const w = s.trim().length * h * 0.62, back2 = /cent|mid/i.test(e.align || e.just || '') ? w / 2 : /right/i.test(e.align || e.just || '') ? w : 0, down = (e.type === 'mtext' ? h : 0) + i * h * 1.6, at = P(e.x - back2 * Math.cos(rot) + down * Math.sin(rot), e.y - back2 * Math.sin(rot) - down * Math.cos(rot)); texts.push({ s: s.trim(), ...q(at), h: h / k, w: w / k, rot, ent: e.id, line: i, sheet: sheet.includes(e.id) }); }); }
      else if (e.type !== 'dim' && e.type !== 'solid' && e.type !== 'mesh' && e.type !== 'insert') skipped[e.type] = (skipped[e.type] || 0) + 1;
    }
    const D = [], empty = []; for (const e of dims) { const d = realDim(e); if (!d) continue; if (d.empty) { if (!/\d/.test(d.said)) empty.push(d); continue; } const p = q(d.p), z = q(d.q), t = { s: d.said, x: (p.x + z.x) / 2, y: (p.y + z.y) / 2, h: 2.6, w: 6, rot: 0, mid: P((p.x + z.x) / 2, (p.y + z.y) / 2), dim: true, ent: e.id, size: { v: d.v, n: d.n, kind: d.kind, loose: d.loose, text: d.said, across: d.across } }; D.push({ v: d.v, n: d.n, kind: d.kind, loose: d.loose, across: d.across, text: d.said, p, q: z, at: d.kind === 'rad' ? z : undefined, feet: d.feet.map(q), L: dist(p, z), t, real: e.id, own: d.own, fac: d.fac }); }
    return { w: (box.x2 - box.x1) / k, h: (box.y2 - box.y1) / k, paths, texts, k, o, q, back, dims: D, empty, skipped, ents: new Map(mine.map((e) => [e.id, e])) };
  }

  /* ================= what is wrong ================= */
  const SCALES = [2, 2.5, 3, 4, 5, 10, 20, 25, 50, 100].flatMap((n) => [n, 1 / n]), NAMES = [
    { re: /\b(bi|double)[\s-]*hex(agon(al)?)?\b|\b12[\s-]*(pt|point)s?\b/i, kind: 'bihex', n: 12, name: 'bi-hex', is: 'a bi-hex with 12 points', make: 'Bi-hex, 12 points' },
    { re: /\bhex(agon(al)?)?\b/i, kind: 'polygon', n: 6, name: 'hexagon', is: 'a hexagon', make: 'Hexagon' }, { re: /\bsquare\b/i, kind: 'polygon', n: 4, name: 'square', is: 'a square', make: 'Square' }, { re: /\boctagon(al)?\b/i, kind: 'polygon', n: 8, name: 'octagon', is: 'an octagon', make: 'Octagon' }];
  const say = (g) => (g.kind === 'bihex' ? 'a bi-hex with 12 points' : `a figure with ${g.n} equal sides`);
  /* how much a written size may differ from another one that is worked out from rounded sizes */
  const near = (t) => { const d = decimals(t); return d >= 2 ? 1.1 * 10 ** -d : d === 1 ? 0.055 : 0.1; };
  const slack = (d, k) => (d.real ? Math.max(1e-6, Math.min(0.55 * 10 ** -decimals(d.text), 0.01 * d.v)) : Math.max(0.008 * d.v, 0.05 * k));

  function analyse(page) {
    const k = page.k, r = D3().understand(page, page.dims), { S, V, model } = r, T = True(), issues = [], put = (o) => { if (!issues.some((q) => q.key === o.key)) issues.push({ level: 'fault', actions: [], ...o }); return o; };
    const key = (...l) => l.join('|').replace(/\s+/g, ' ').trim(), done = new Set(), drawn = (d) => d.L * k * (d.fac || 1), target = (d) => d.v / (d.fac || 1), spot = (d) => ({ x1: Math.min(d.p.x, (d.q || d.p).x, d.t.mid.x), y1: Math.min(d.p.y, (d.q || d.p).y, d.t.mid.y), x2: Math.max(d.p.x, (d.q || d.p).x, d.t.mid.x), y2: Math.max(d.p.y, (d.q || d.p).y, d.t.mid.y) }), at = (t) => ({ x1: t.mid.x - t.w / 2, y1: t.mid.y - t.h, x2: t.mid.x + t.w / 2, y2: t.mid.y + t.h });
    if (!S.dims.length && !V.length) return { page, r, S, V, model, issues, systems: [], rounds: [], notes: [] };

    /* round views: the circles, the figure with corners, and the diameters that belong to them */
    const rounds = [], notes = []; for (const v of V) {
      const f = T.polygonAbout(v), half = Math.min(v.box.x2 - v.box.x1, v.box.y2 - v.box.y1) / 2; if (!f || f.circles[f.circles.length - 1] < 0.9 * half) continue; const R = { v, c: f.c, circles: f.circles.slice().sort((a, b) => b - a).map((r0) => ({ r: r0 })), figures: f.figures, nodes: [] }; rounds.push(R);
      for (const d of v.dims) if (d.q && Math.abs((d.p.x + d.q.x) / 2 - R.c.x) + Math.abs((d.p.y + d.q.y) / 2 - R.c.y) < 0.3 + d.L || d.q) { const c = R.circles.find((q) => Math.abs(2 * q.r - d.L) < 0.2 && (d.kind === 'dia' || !d.across)); if (c && !c.d && !R.figures.some((g) => (T.scaleOfFigure(g, [d]) || {}).d)) { c.d = d; c.to = target(d) / 2 / k; } }
      for (const g of R.figures) { const s = T.scaleOfFigure(g, v.dims); if (s) { g.to = (s.d.v / (s.d.fac || 1)) / s.d.L / k; g.d = s.d; g.all = s.all; } }
    }
    const isRound = (v) => rounds.find((q) => q.v === v);

    /* the other views: places along x and y, and the sizes between them. Views that stand level share them */
    const systems = []; for (const v of V) if (!isRound(v)) for (const n of ['x', 'y']) {
      const lo = v.box[n + 1], hi = v.box[n + 2], s = systems.find((q) => q.n === n && Math.abs(q.lo - lo) < 0.35 && Math.abs(q.hi - hi) < 0.35), y = s || { n, lo, hi, views: [], links: [] }; if (!s) systems.push(y); y.views.push(v);
      for (const d of v.dims) if (d.q && d.kind !== 'rad' && !(d.real && d.kind === 'dia' && page.ents.get(d.real).kind === 'dia') && Math.abs(n === 'x' ? d.p.y - d.q.y : d.p.x - d.q.x) < 0.05) { const [a, b] = [d.p[n], d.q[n]].sort((p, q) => p - q); if (b - a > 0.02) y.links.push({ d, a, b, v: target(d) / k }); }
    }
    for (const y of systems) {
      const at2 = []; const node = (x) => { let i = at2.findIndex((q) => Math.abs(q - x) < 0.08); if (i < 0) i = at2.push(x) - 1; return i; }; for (const l of y.links) { l.i = node(l.a); l.j = node(l.b); } y.at = at2; y.links = y.links.filter((l) => l.i !== l.j);
      const f = solve(y, y.links); for (const { l, path, sum } of f.bad) {
        const d = l.d, V0 = sum * k * (d.fac || 1), w = V0.toFixed(Math.max(decimals(d.text), ...path.map((q) => decimals(q.l.d.text)))), many = path.length > 1; if (Math.abs(V0 - d.v) <= Math.max(near(d.text), ...path.map((q) => near(q.l.d.text)))) continue;
        put({ key: key('sum', d.text, w, Math.round(l.a), Math.round(l.b)), type: 'sum', title: many ? `${path.map((q, i) => `${q.s < 0 ? '− ' : i ? '+ ' : ''}${num(q.l.d.v)}`).join(' ')} = ${num(w)}, but ${d.text} is written` : `The same distance has two sizes: ${path[0].l.d.text} and ${d.text}`, detail: 'These sizes contradict each other. One of them is wrong.', box: spot(d), actions: d.real && !d.own ? [] : [{ label: `Write ${num(w)}`, do: 'write', d, value: +w }] });
      }
    }
    /* sizes that are written otherwise than they are drawn. A view with one scale of its own is a detail, not a fault */
    const off = (d) => Math.abs(drawn(d) - d.v) > slack(d, k); for (const v of V) {
      const l = v.dims.filter((d) => d.q && d.kind !== 'rad' && d.L > 0.3), q = l.map((d) => d.v / drawn(d)), m = median(q), own = l.length > 1 && q.every((x) => Math.abs(x / m - 1) < 0.01) && SCALES.find((x) => Math.abs(m * x - 1) < 0.01); if (own) { v.own = own; notes.push(`A view is drawn ${own > 1 ? `${num(own)} times as large` : `at 1/${num(1 / own)}`}: ${l.map((d) => d.text).slice(0, 4).join(', ')} fit that scale.`); continue; }
    }
    for (const d of S.dims) {
      if (d.t.sheet || !(d.v > 0) || !d.q || (d.view && d.view.own) || d.L < 0.3 && !d.real) continue; if (d.kind === 'rad' && !d.real) continue; if (!off(d)) continue; done.add(d); const L = drawn(d), view = d.view, R = view && isRound(view), y = systems.find((s) => s.links.some((l) => l.d === d)), real = d.real && page.ents.get(d.real), ring = real && (real.kind === 'dia' || real.kind === 'rad'), can = ring ? !!holder(page, real) : R ? !!(R.circles.some((c) => c.d === d) || R.figures.some((g) => (g.all || []).includes(d))) : !!y;
      put({ key: key('size', d.text, Math.round(d.t.mid.x), Math.round(d.t.mid.y)), type: 'size', d, title: `${d.text}: ${num(L)} is drawn`, detail: `Not to scale: drawn ${num(Math.abs(L / d.v - 1) * 100)}% too ${L > d.v ? 'large' : 'small'}.`, box: spot(d), actions: [...(can ? [{ label: 'Redraw', do: 'redraw', main: true }] : []), { label: `Write ${num(L.toFixed(Math.max(decimals(d.text), 2)))}`, do: 'write', d, value: +L.toFixed(Math.max(decimals(d.text), 2)) }] });
    }
    /* the circles of the view from the end against the diameters of the side view */
    const ax = model && model.axis, side = model && model.view; for (const R of rounds) {
      if (R.v.own || !side || R.v === side || Math.abs((ax.lying ? R.c.y : R.c.x) - ax.c) > 1.2) continue; const n = ax.lying ? 'y' : 'x', D = side.dims.filter((d) => d.q && Math.abs(d.p[ax.lying ? 'x' : 'y'] - d.q[ax.lying ? 'x' : 'y']) < 0.06 && Math.abs((d.p[n] + d.q[n]) / 2 - ax.c) < 0.5).map((d) => ({ d, r: d.L / 2 }));
      const step = []; for (const s of side.segs) if (s.role === 'line' && s.k === 'line' && Math.abs(s.a[n] - s.b[n]) < 0.03 && dist(s.a, s.b) > 0.5) { const q = Math.abs(s.a[n] - ax.c); if (q > 0.3 && !step.some((e) => Math.abs(e - q) < 0.1)) step.push(q); } step.sort((a, b) => b - a);
      /* some circles fit the side view: then it has the same scale, and another circle contradicts it */
      const there = (c) => step.some((q) => Math.abs(q - c.r) < 0.15) || c.d && !c.from; if (R.circles.some((c) => step.some((q) => Math.abs(q - c.r) < 0.15))) { const c = R.circles[0]; if (!there(c)) { const L = num((2 * c.r * k).toFixed(2)); put({ key: key('ring', L, Math.round(R.c.x)), type: 'circle', title: `The view from the end shows Ø${L}, the side view does not`, detail: `The side view has ${step.slice(0, 5).map((q) => `Ø${num((2 * q * k).toFixed(2))}`).join(', ')}. One of the two views is wrong.`, box: { x1: R.c.x - c.r, y1: R.c.y - c.r, x2: R.c.x + c.r, y2: R.c.y + c.r }, actions: [{ label: 'Mark red', do: 'mark', note: `Ø${L} ?`, main: true }] }); } for (const q of R.circles) if (!there(q)) q.told = true; continue; }
      R.circles.forEach((c, i) => { if (c.d || step[i] === undefined || Math.abs(c.r / step[i] / (R.circles[0].r / step[0]) - 1) > 0.15) return; const o = D.find((q) => Math.abs(q.r - step[i]) < 0.12); if (!o) return; c.d = o.d; c.from = true; c.to = target(o.d) / 2 / k; const L = 2 * c.r * k * (o.d.fac || 1); if (Math.abs(L - o.d.v) > slack({ ...o.d, real: 0 }, k)) put({ key: key('circle', o.d.text, Math.round(R.c.x), Math.round(R.c.y)), type: 'circle', R, c, title: `${o.d.text}: its circle in the view from the end is drawn ${num(L)}`, detail: 'The two views do not have the same scale.', box: { x1: R.c.x - c.r, y1: R.c.y - c.r, x2: R.c.x + c.r, y2: R.c.y + c.r }, actions: [{ label: 'Redraw', do: 'redraw', main: true }] }); });
    }
    /* the hole with corners in the section */
    const wall = model && model.hole ? walls(model, k) : null; if (wall && wall.some((w) => Math.abs(w.r - w.to) > 0.05 + 0.008 * w.to)) { const [a, b] = wall, f = (r0) => num((2 * r0 * k).toFixed(2)); put({ key: key('hole', f(a.to), f(b.to)), type: 'hole', wall, title: `The hole in the section is drawn ${f(a.r)}${Math.abs(a.r - b.r) > 0.05 ? ` and ${f(b.r)}` : ''} wide`, detail: `The view from the end${Math.abs(a.to - b.to) > 1e-3 ? ' and the angle need' : ' needs'} ${f(a.to)}${Math.abs(a.to - b.to) > 1e-3 ? ` and ${f(b.to)}` : ''} there.`, box: side.box, actions: [{ label: 'Redraw', do: 'redraw', main: true }] }); }

    /* across flats and across corners; the name and the shape */
    const named = NAMES.map((n) => ({ ...n, t: S.texts.find((t) => n.re.test(t.s)) })).filter((n) => n.t).filter((n, i, l) => !(n.name === 'hexagon' && l.some((o) => o.kind === 'bihex')) || S.texts.some((t) => n.re.test(t.s) && !NAMES[0].re.test(t.s))), figures = []; for (const v of V) for (const g of T.rings(v.segs.filter((s) => s.role === 'line' || s.role === 'hidden'))) { const q = T.regular(g.pts); if (q) figures.push({ ...q, segs: g.segs, v }); }
    for (const g of figures) {
      const c = T.scaleOfFigure(g, g.v.dims.filter((d) => d.view === g.v)); if (!c || c.all.length < 2) continue; const all = g.kind === 'bihex' ? T.corners('bihex', 12, g.c, g.R, g.w0) : T.corners('polygon', g.n, g.c, g.R, g.w0), ideal = (d) => { const u = P((d.q.x - d.p.x) / d.L, (d.q.y - d.p.y) / d.L), l = all.map((q) => q.x * u.x + q.y * u.y), t = [d.p, d.q].map((q) => { const w = q.x * u.x + q.y * u.y; return l.reduce((b, x) => (Math.abs(x - w) < Math.abs(b - w) ? x : b)); }); return Math.abs(t[1] - t[0]); }, m = c.d;
      for (const d of c.all) if (d !== m) { const w = m.v / (m.fac || 1) * ideal(d) / ideal(m) * (d.fac || 1), dec = Math.max(1, decimals(d.text)); if (Math.abs(w - d.v) > 0.55 * 10 ** -decimals(d.text) * (decimals(d.text) ? 1 : 0.2)) put({ key: key('sum', m.text, d.text), type: 'sum', title: `${m.text} needs ${num(w.toFixed(Math.max(2, dec)))} there, but ${d.text} is written`, detail: `In ${say(g)} the two sizes depend on each other${d.loose ? '. The second one is only a reference' : ''}.`, box: spot(d), actions: d.real && !d.own ? [] : [{ label: `Write ${num(w.toFixed(Math.max(2, dec)))}`, do: 'write', d, value: +w.toFixed(Math.max(2, dec)), main: true }] }); }
    }
    for (const n of named) { const l = figures.filter((g) => g.n > 3 || n.n === 3); if (!l.length || l.some((g) => g.kind === n.kind && g.n === n.n) || (n.kind === 'polygon' && l.some((g) => g.kind === 'bihex'))) continue; const g = l.sort((a, b) => a.R - b.R)[0]; put({ key: key('shape', n.name, g.kind, g.n), type: 'shape', figure: g, title: `"${n.t.s.slice(0, 40)}" is written, but ${say(g)} is drawn`, detail: `The name means ${n.is}. Which one is right?`, box: { x1: g.c.x - g.R, y1: g.c.y - g.R, x2: g.c.x + g.R, y2: g.c.y + g.R }, choice: true, actions: [{ label: g.kind === 'bihex' ? 'A: as drawn' : `A: ${g.n} sides, as drawn`, do: 'keep' }, { label: `B: ${n.make}`, do: 'shape', figure: g, kind: n.kind, n: n.n }] }); }

    /* what is not written */
    const miss = (o) => put({ level: 'missing', type: 'missing', ...o, actions: [{ label: 'Mark red', do: 'mark', note: o.note, main: true }] }), fit = /±|\+\s*\d|\/\s*[+-]?\d|\b[A-Za-z]{1,2}\d{1,2}\b|\bfit\b|press|slip/i, tol = (t) => fit.test(t.s.replace(/^[^\d]*[\d.,]+/, '')) || S.texts.some((o) => o !== t && !o.size && fit.test(o.s) && dist(o.mid, t.mid) < 2.2 * t.h + (t.w + o.w) / 2);
    const joint = new Set(); if (model && model.bodies.length > 1) for (const d of S.dims) if (d.kind === 'dia' && d.view === side) { const r0 = d.v / 2, has = (b) => b.some((l) => l.pts.some((p, i) => Math.abs(p.y - r0) < 1e-6 && Math.abs(l.pts[(i + 1) % l.pts.length].y - r0) < 1e-6)); if (model.bodies.filter(has).length > 1) joint.add(d.t); }
    for (const t of S.texts) if (t.size && !t.sheet && (joint.has(t) || /\bnom(inal)?\b/i.test(t.s)) && !tol(t)) miss({ key: key('fit', t.s, Math.round(t.mid.x)), title: `${t.s}: no tolerance or fit is written`, detail: joint.has(t) ? 'Two parts meet at this diameter. Press fit or clearance? Only the designer knows.' : 'It is a nominal size only.', box: at(t), note: 'TOLERANCE / FIT ?' });
    if (!S.dims.length) miss({ key: 'nodims', title: 'The drawing has no sizes', detail: 'No dimension could be read.', box: V[0].box, note: 'SIZES ?' });
    else {
      const nums = S.texts.filter((t) => !t.sheet || t.dim).flatMap((t) => { const s = t.s.replace(/,(?=\d)/g, '.'), l = []; for (const m of s.matchAll(/(Ø|\bR|\bM|\bdia\.?\s*)?\s*(\d*\.?\d+)/gi)) l.push({ v: +m[2], p: (m[1] || '').trim().toUpperCase() }); return l; }).concat(S.dims.map((d) => ({ v: d.v / (d.fac || 1), p: d.kind === 'dia' ? 'Ø' : d.kind === 'rad' ? 'R' : '' })), S.dims.filter((d) => d.L).map((d) => ({ v: d.L * k, p: d.kind === 'dia' ? 'Ø' : d.kind === 'rad' ? 'R' : '' }))), groups = [];
      for (const v of V) { if (v.own || !v.dims.length && V.length > 1 && Math.max(v.box.x2 - v.box.x1, v.box.y2 - v.box.y1) < 16) continue; /* the sign for the projection method is no part */ const R = isRound(v); for (const s of v.segs) if (T.whole(s) && s.role !== 'dim') { const c = R && R.circles.find((q) => Math.abs(q.r - s.r) < 0.08 && dist(R.c, s.c) < 0.3); if (c && (c.d || c.told)) continue; const g = groups.find((q) => Math.abs(q.r - s.r) < 0.06); if (g) g.l.push(s); else groups.push({ r: s.r, l: [s] }); } }
      for (const g of groups) { const fac = median((V.find((v) => v.segs.includes(g.l[0])) || { dims: [] }).dims.concat(S.dims).slice(0, 5).map((d) => d.fac || 1)) || 1, D = 2 * g.r * k * fac; if ([D, D / fac].some((D) => nums.some((q) => (q.p === 'R' ? Math.abs(q.v / (D / 2) - 1) : Math.min(Math.abs(q.v / D - 1), q.p === 'M' ? Math.abs(q.v * 0.83 / D - 1) - 0.06 : 1)) < 0.02))) continue; const s = g.l[0]; miss({ key: key('circle', num(D.toFixed(2))), title: `${g.l.length > 1 ? `${g.l.length} circles` : 'A circle'} of Ø${num(D.toFixed(2))} ${g.l.length > 1 ? 'have' : 'has'} no written size`, detail: 'The size was measured from the lines.', box: { x1: s.c.x - s.r, y1: s.c.y - s.r, x2: s.c.x + s.r, y2: s.c.y + s.r }, note: `Ø ? (${num(D.toFixed(2))})` }); }
      for (const y of systems) { const v = y.views.find((q) => q.dims.length && !q.own); if (!v || y.views.some((q) => isRound(q)) || y.hi - y.lo < 3) continue; const i = y.at.findIndex((q) => Math.abs(q - y.lo) < 0.1), j = y.at.findIndex((q) => Math.abs(q - y.hi) < 0.1), f = solve(y, y.links), W = (y.hi - y.lo) * k; if ((i >= 0 && j >= 0 && f.group[i] === f.group[j]) || nums.some((q) => Math.abs((q.p === 'R' ? 2 : 1) * q.v / W - 1) < 0.01) || model && side === v) continue; miss({ key: key('overall', y.n, num(W.toFixed(1))), title: `The overall ${y.n === 'x' ? 'length' : 'height'} of a view is not written`, detail: `About ${num(W.toFixed(2))} by the lines.`, box: v.box, note: `OVERALL ${y.n === 'x' ? 'LENGTH' : 'HEIGHT'} ?` }); }
    }
    /* dimensions that hang in the air, or hold no number */
    for (const d of page.empty) miss({ key: key('empty', d.e.id), title: `A dimension shows no number: "${d.said.slice(0, 30)}"`, detail: 'Its own text hides the measured size.', box: spotOf(page, d.e), note: 'SIZE ?' });
    for (const d of S.dims) if (d.real && page.ents.get(d.real).kind === undefined && d.L > 0 && d.feet.some((f) => { const u = P((d.q.x - d.p.x) / d.L, (d.q.y - d.p.y) / d.L), level = (e) => Math.abs((e.x - f.x) * u.x + (e.y - f.y) * u.y) < 0.12; return !S.segs.some((s) => D3().away(s, f) < 0.25 || (dist(s.a, f) < 60 && (s.box.some(level) || s.k === 'arc' && level(s.c)))); })) put({ key: key('air', d.real, Math.round(d.p.x)), type: 'air', title: `${d.text}: an end of this dimension stands on no line`, detail: 'The part may have been moved or changed after it.', box: spot(d), actions: [{ label: 'Mark red', do: 'mark', note: 'WHERE ?' }] });
    /* a view in a block cannot be redrawn in place */
    const stuck = (v) => v && v.segs.some((s) => s.path.fixed); for (const i of issues) { const v = i.R ? i.R.v : i.type === 'hole' ? side : i.d && i.d.view; if (stuck(v) && i.actions.some((a) => a.do === 'redraw')) { i.actions = i.actions.filter((a) => a.do !== 'redraw'); i.detail += ' This view is a block: EXPLODE it to redraw it.'; } }
    const order = { size: 0, circle: 1, hole: 2, sum: 3, shape: 4, air: 5, missing: 6 }; issues.sort((a, b) => order[a.type] - order[b.type]); return { page, r, S, V, model, issues, systems, rounds, notes, wall, k };
  }
  const spotOf = (page, e) => { const a = page.q(P(e.x1 || 0, e.y1 || 0)), b = page.q(P(e.x2 == null ? e.x1 : e.x2, e.y2 == null ? e.y1 : e.y2)); return { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) }; };
  const holder = (page, e) => [...page.ents.values()].find((c) => c.type === 'circle' && Math.hypot(c.cx - e.x1, c.cy - e.y1) < 1e-4 * page.k + 1e-6 && Math.abs(c.r - e.r) < 1e-4 * page.k + 1e-6);
  /* the lines of the hole in the section, as they are drawn and as they should be: [place along the axis, distance from it, right distance] */
  function walls(m, k) {
    const ax = m.axis, n = ax.lying ? 'y' : 'x', u = ax.lying ? 'x' : 'y', v = m.view, side = v.segs.filter((s) => s.role === 'line' && s.k === 'line').map((s) => (s.a[u] < s.b[u] ? [s.a, s.b] : [s.b, s.a])).filter(([a, b]) => Math.abs(b[u] - a[u]) > 0.75 * (v.box[u + 2] - v.box[u + 1]) && (a[n] - ax.c) * (b[n] - ax.c) > 0).map(([a, b]) => ({ a, b, r: Math.abs(a[n] + b[n] - 2 * ax.c) / 2 })).sort((p, q) => p.r - q.r)[0]; if (!side) return null;
    const { lo, hi } = m.hole.wall; return [{ u: side.a[u], r: Math.abs(side.a[n] - ax.c), to: lo.r / k }, { u: side.b[u], r: Math.abs(side.b[n] - ax.c), to: hi.r / k }];
  }
  /* Places on one axis and sizes between them: where every place has to be. Sizes that contradict the ones before them come back as bad, with the way between their two ends */
  function solve(y, links) {
    const n = y.at.length, group = y.at.map((_, i) => i), pos = y.at.map(() => 0), used = [], bad = [];
    for (const l of links.slice().sort((a, b) => (a.d.loose ? 1 : 0) - (b.d.loose ? 1 : 0) || (a.d.real && !a.d.own ? 0 : 1) - (b.d.real && !b.d.own ? 0 : 1) || (a.b - a.a) - (b.b - b.a))) {
      if (group[l.i] === group[l.j]) { const have = pos[l.j] - pos[l.i]; if (Math.abs(have - l.v) > 1e-6) { const w = way(used, l.i, l.j); bad.push({ l, sum: have, path: w }); } continue; }
      const move = l.v - (pos[l.j] - pos[l.i]), from = group[l.j]; for (let i = 0; i < n; i++) if (group[i] === from) { pos[i] += move; group[i] = group[l.i]; } used.push(l);
    }
    return { group, pos, bad, used };
  }
  /* the sizes that lead from one place to another */
  function way(used, i, j) {
    const from = new Map([[i, null]]), line = [i]; while (line.length) { const c = line.shift(); if (c === j) break; for (const l of used) for (const [a, b, s] of [[l.i, l.j, 1], [l.j, l.i, -1]]) if (a === c && !from.has(b)) { from.set(b, { a, l, s }); line.push(b); } }
    const out = []; for (let c = j; from.get(c); c = from.get(c).a) out.unshift(from.get(c)); return out;
  }

  /* ================= redrawing ================= */
  /* straight between the places, one to one beyond them */
  const run = (l) => { const N = l.slice().sort((a, b) => a[0] - b[0]); return (x) => { if (!N.length) return x; if (x <= N[0][0]) return N[0][1] + x - N[0][0]; const e = N[N.length - 1]; if (x >= e[0]) return e[1] + x - e[0]; const i = N.findIndex((q) => q[0] >= x), a = N[i - 1], b = N[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }; };
  /* the map of one axis when only these sizes are put right */
  function axisMap(y, links) {
    const f = solve(y, links), ids = [...new Set(f.group)].map((g) => f.group.map((v, i) => (v === g ? i : -1)).filter((i) => i >= 0)).filter((m) => m.length > 1).sort((a, b) => b.length - a.length || Math.max(...b.map((i) => y.at[i])) - Math.min(...b.map((i) => y.at[i])) - Math.max(...a.map((i) => y.at[i])) + Math.min(...a.map((i) => y.at[i]))); if (!ids.length) return null;
    const N = []; let left = 0; for (const m of ids) { const mid = (l) => (Math.min(...l) + Math.max(...l)) / 2, a = mid(m.map((i) => y.at[i])), b = mid(m.map((i) => f.pos[i])), to = run(N)(a), set = m.map((i) => [y.at[i], f.pos[i] - b + to]), all = [...N, ...set].sort((p, q) => p[0] - q[0]); if (all.some((q, i) => i && q[1] <= all[i - 1][1] + 1e-9)) { left++; continue; } N.push(...set); }
    const g = run(N), c = (y.lo + y.hi) / 2, d = c - g(c); return { f: (x) => g(x) + d, left };
  }
  /* new objects for these faults: Map id → object. `list` are issues of analyse() that can be redrawn */
  function redraw(A, list) {
    const { page, S, V, systems, rounds, model, k } = A, out = new Map(), todo = new Set(list.map((i) => i.d).filter(Boolean)), right = (d) => Math.abs(d.L * k * (d.fac || 1) - d.v) <= slack(d, k), want = (d) => todo.has(d) || right(d), circles = new Set(list.map((i) => i.c).filter(Boolean)), hole = list.find((i) => i.type === 'hole'), same = (x) => x;
    /* what belongs to which view */
    const part = new Map(), note = new Map(), sheet = new Set(S.segs.filter((s) => s.role === 'sheet').map((s) => s.path.ent)); for (const v of V) for (const s of [...v.segs, ...v.hatch]) part.set(s.path.ent, v); for (const v of V) for (const s of v.center) if (!part.has(s.path.ent)) note.set(s.path.ent, v);
    for (const t of S.texts) if (t.sheet) sheet.add(t.ent); for (const d of S.dims) if (d.view) note.set(d.t.ent, d.view); const gap = (v, q) => Math.hypot(Math.max(v.box.x1 - q.x, 0, q.x - v.box.x2), Math.max(v.box.y1 - q.y, 0, q.y - v.box.y2));
    /* arrows, their lines and the thin lines to the part go with the size that they belong to, even when another view is nearer */
    const own = S.dims.filter((d) => d.view && d.q && !d.real), hits = (e) => { const l = spots(e).map(page.q), seg = e.type === 'line' ? { k: 'line', a: l[0], b: l[1] } : null, u = (d) => P((d.q.x - d.p.x) / d.L, (d.q.y - d.p.y) / d.L); return own.find((d) => l.some((q) => dist(q, d.p) < 0.15 || dist(q, d.q) < 0.15) || (seg && ([d.p, d.q].some((q) => D3().away(seg, q) < 0.08) || (d.L > 0.1 && l.every((q) => Math.abs((q.x - d.p.x) * u(d).y - (q.y - d.p.y) * u(d).x) < 0.08) && l.some((q) => dist(q, d.p) < d.L + 12))))); };
    for (const [id, e] of page.ents) if (!part.has(id) && !note.has(id) && !sheet.has(id)) { const d = hits(e); if (d) note.set(id, d.view); }
    for (const [id, e] of page.ents) if (!part.has(id) && !note.has(id) && !sheet.has(id) && !/^sheet$/i.test(e.layer || '') && e.type !== 'solid') { const l = spots(e).map(page.q); if (!l.length) continue; const b = V.map((v) => ({ v, g: Math.min(...l.map((q) => gap(v, q))) })).sort((p, q) => p.g - q.g)[0]; if (b && b.g < 45) note.set(id, b.v); }
    let left = 0; for (const v of V) {
      const R = rounds.find((q) => q.v === v); let geo, ann, moved = false;
      if (R) {
        const N = [[0, 0]], X = new Map([['x', []], ['y', []]]); for (const c of R.circles) { const to = c.to !== undefined && (circles.has(c) || todo.has(c.d) || !c.from && right(c.d)) ? c.to : null; if (to) { N.push([c.r, to]); if (Math.abs(to - c.r) > 1e-6) moved = true; } }
        for (const g of R.figures) if (g.to && g.all.some((d) => todo.has(d))) { N.push([g.R, g.R * g.to]); moved = true; for (const d of g.all) for (const n of ['x', 'y']) if (Math.abs(d.p[n] - d.q[n]) > 0.05) for (const q of [d.p, d.q]) X.get(n).push([q[n], R.c[n] + (q[n] - R.c[n]) * g.to]); } else if (g.to) N.push([g.R, g.R]);
        if (!moved) continue; const big = R.circles[0].r; const rad = run(N.sort((a, b) => a[0] - b[0]).filter((q, i, l) => !i || (q[0] > l[i - 1][0] + 1e-6 && q[1] > l[i - 1][1]))), axis = (n) => { const l = [...X.get(n), [R.c[n], R.c[n]], [R.c[n] - big, R.c[n] - rad(big)], [R.c[n] + big, R.c[n] + rad(big)]].sort((a, b) => a[0] - b[0]).filter((q, i, o) => !i || q[0] > o[i - 1][0] + 0.02); return run(l); }, fx = axis('x'), fy = axis('y');
        geo = (q) => { const d = dist(q, R.c), t = d < 1e-9 ? 1 : rad(d) / d; return P(R.c.x + (q.x - R.c.x) * t, R.c.y + (q.y - R.c.y) * t); }; geo.r = (c, r) => (dist(c, R.c) < 0.3 ? rad(r) : r); ann = (q) => P(fx(q.x), fy(q.y));
      } else {
        const f = {}; for (const n of ['x', 'y']) { const y = systems.find((s) => s.n === n && s.views.includes(v)), m = y && y.links.some((l) => todo.has(l.d)) ? axisMap(y, y.links.filter((l) => want(l.d))) : null; f[n] = m ? m.f : same; if (m) { moved = true; left += m.left; } }
        const near2 = [], ax = model && model.axis, w = hole && model.view === v ? hole.wall : null; if (w) { moved = true; for (const e of w) for (const s of [1, -1]) near2.push(ax.lying ? [P(e.u, ax.c + s * e.r), P(f.x(e.u), f.y(ax.c) + s * e.to)] : [P(ax.c + s * e.r, e.u), P(f.x(ax.c) + s * e.to, f.y(e.u))]); } if (!moved) continue;
        const wide = w && Math.max(...w.map((e) => e.r)); ann = (q) => P(f.x(q.x), f.y(q.y)); geo = (q) => { const s = near2.find(([a]) => dist(a, q) < 0.12); if (s) return s[1]; const z = ann(q);
          /* hatching that ends on the slanting wall goes with it */
          if (w && w.length === 2 && q.u !== 1) { const n = ax.lying ? 'y' : 'x', u = ax.lying ? 'x' : 'y', t = (q[u] - w[0].u) / (w[1].u - w[0].u), r0 = w[0].r + (w[1].r - w[0].r) * t, r1 = w[0].to + (w[1].to - w[0].to) * t, h = q[n] - ax.c; if (t > -0.01 && t < 1.01 && Math.abs(Math.abs(h) - r0) < 0.15 && wide) return ax.lying ? P(z.x, f.y(ax.c) + Math.sign(h) * r1) : P(f.x(ax.c) + Math.sign(h) * r1, z.y); } return z; };
        geo.r = (c, r) => (dist(geo(P(c.x + r, c.y)), geo(P(c.x - r, c.y))) + dist(geo(P(c.x, c.y + r)), geo(P(c.x, c.y - r)))) / 4;
      }
      const D = (g) => { const h = (q) => page.back(g(page.q(q))); h.r = (c, r) => (g.r ? g.r(page.q(c), r / k) * k : r); return h; }, dg = D(geo), da = D(ann);
      for (const [m, g] of [[part, dg], [note, da]]) for (const [id, w] of m) if (w === v && !out.has(id)) { const e = page.ents.get(id), q = e && carried(e, g, e.type === 'dim' ? dg : g, da); if (q) out.set(id, q); }
    }
    /* diameters and radii of the drawing itself: their circle takes the written size */
    for (const i of list) if (i.d && i.d.real) { const e = out.get(i.d.real) || page.ents.get(i.d.real); if (e.kind !== 'dia' && e.kind !== 'rad') continue; const c = holder(page, page.ents.get(i.d.real)), r = (e.kind === 'dia' ? i.d.v / 2 : i.d.v) / (i.d.fac || 1); if (!c) continue; const c2 = out.get(c.id) || c; out.set(c.id, { ...c2, r }); const s = r / e.r; for (const [id, o] of page.ents) if (o.type === 'dim' && (o.kind === 'dia' || o.kind === 'rad') && Math.hypot(o.x1 - c.cx, o.y1 - c.cy) < 1e-6 + 1e-4 * k && Math.abs(o.r - c.r) < 1e-6 + 1e-4 * k) { const q = out.get(id) || o; out.set(id, { ...q, r, ox: q.x1 + (q.ox - q.x1) * (Math.hypot(q.ox - q.x1, q.oy - q.y1) < 1.05 * e.r ? s : 1), oy: q.y1 + (q.oy - q.y1) * (Math.hypot(q.ox - q.x1, q.oy - q.y1) < 1.05 * e.r ? s : 1) }); } }
    for (const [id, e] of out) { const t = e.type === 'dim' ? tied(e) : e; out.set(id, t); if (JSON.stringify(t) === JSON.stringify(page.ents.get(id))) out.delete(id); } return { ents: out, left };
  }
  /* a dimension whose own text says the measured size measures again */
  function tied(e) { if (!e.text || String(e.text).includes('<>') || typeof Ent === 'undefined') return e; const s = D3().sizeOf(plain(e.text)); if (!s) return e; const m = plain(Ent.dimLabel({ ...e, text: undefined, tolMode: 'none' })).match(/\d*\.?\d+/), w = String(e.text).match(/\d*\.?\d+/g) || [], at = w.find((x) => +x === s.v); if (!m || !at || +m[0] !== s.v || !(decimals(m[0]) >= decimals(at))) return e; const full = e.kind === 'dia' && /^Ø/.test(e.text) ? 'Ø' + at : e.kind === 'rad' && /^R/.test(e.text) ? 'R' + at : at, t = String(e.text).replace(full, '<>'); return t === '<>' ? { ...e, text: '' } : { ...e, text: t }; }
  const spots = (e) => (e.type === 'text' || e.type === 'mtext' ? [P(e.x, e.y)] : e.type === 'hatch' ? (e.loops || []).flat() : e.type === 'dim' ? [P(e.x1, e.y1)] : (pieces(e) || []).flatMap((s) => (s.k === 'arc' && Math.abs(s.sweep) > TAU - 0.01 ? [s.c] : [s.a, s.b])).concat(!pieces(e) && Number.isFinite(e.x) ? [P(e.x, e.y)] : []));
  /* an object under a map. g moves points; dims have their feet on the part (feet) and their lines beside it (line) */
  function carried(e, g, feet, line) {
    const by = (o, at) => { const q = g(at), dx = q.x - at.x, dy = q.y - at.y; return (typeof Ent !== 'undefined' ? Ent.transform(o, G.mTranslate(dx, dy)) : o); };
    if (e.type === 'line') { const a = g(P(e.x1, e.y1)), b = g(P(e.x2, e.y2)); return { ...e, x1: a.x, y1: a.y, x2: b.x, y2: b.y }; }
    if (e.type === 'circle') { const c = g(P(e.cx, e.cy)); return { ...e, cx: c.x, cy: c.y, r: g.r(P(e.cx, e.cy), e.r) }; }
    if (e.type === 'arc') { const [s] = pieces(e), a = g(s.a), b = g(s.b), L = dist(a, b), w = s.sweep; if (L < 1e-9 || w > TAU - 0.01) { const c = g(s.c); return { ...e, cx: c.x, cy: c.y, r: g.r(s.c, e.r) }; } const n = bend(a, b, Math.tan(w / 4)), an = (q) => Math.atan2(q.y - n.c.y, q.x - n.c.x); return { ...e, cx: n.c.x, cy: n.c.y, r: n.r, a1: an(a), a2: an(b) }; }
    if (e.type === 'pline') return { ...e, pts: e.pts.map((p) => ({ ...p, ...g(P(p.x, p.y)) })) };
    if (e.type === 'hatch') { const l = (e.loops || []).flat(); if (!l.length) return null; if (e.pattern === 'SOLID' && e.loops.length === 1 && l.length <= 5) { const v = l.slice(0, 3), i = [0, 1, 2].map((j) => dist(v[(j + 1) % 3], v[(j + 2) % 3])), t = v[i.indexOf(Math.min(...i))]; return { ...by(e, P(t.x, t.y)) }; } return { ...e, loops: e.loops.map((o) => o.map((p) => ({ ...p, ...g(P(p.x, p.y)) }))) }; }
    if (e.type === 'text' || e.type === 'mtext') return by(e, P(e.x, e.y));
    if (e.type === 'dim') { const o = { ...e }; const put = (a, b, m) => { if (Number.isFinite(e[a]) && Number.isFinite(e[b])) { const q = m(P(e[a], e[b])); o[a] = q.x; o[b] = q.y; } }; put('x1', 'y1', feet); put('x2', 'y2', feet); put('vx', 'vy', feet); put('ox', 'oy', line); put('tpx', 'tpy', line); if (e.kind === 'dia' || e.kind === 'rad') o.r = feet.r(P(e.x1, e.y1), e.r); return o; }
    if (Number.isFinite(e.x) && Number.isFinite(e.y)) return by(e, P(e.x, e.y)); return null;
  }
  /* the same text with another number */
  function rewritten(s, v) { const t = String(s), o = D3().sizeOf(plain(t)), l = [...t.matchAll(/\d*[.,]?\d+/g)]; const m = l.find((q) => o && Math.abs(+q[0].replace(',', '.') - o.v) < 1e-9) || l[0]; if (!m) return t; const w = v.toFixed(Math.max(decimals(m[0]), decimals(String(+v.toFixed(3))))); return t.slice(0, m.index) + (m[0].includes(',') ? w.replace('.', ',') : w) + t.slice(m.index + m[0].length); }

  return { pageOf, analyse, redraw, rewritten, solve, plain, realDim, MARK, pieces };
})();
if (typeof window !== 'undefined') window.DrawCheck = DrawCheck;

/* ================= the window and the commands ================= */
if (typeof window !== 'undefined' && typeof Commands !== 'undefined') window.DrawCheckTool = (() => {
  const C = DrawCheck, W = () => window.WebCAD, P = (x, y) => ({ x, y }), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let box = null, A = null, token = '', all = false; const $ = (q) => box.querySelector(q), memo = () => W().doc.drawcheck || { ignore: [] }, now = () => W()._int.sceneToken();
  /* reads the drawing that is open */
  function look() { const l = Object.fromEntries((W().doc.layers || []).map((q) => [q.name, q.lt])), page = C.pageOf(W().api.visibleEntities(), l); A = page ? C.analyse(page) : null; token = now(); if (A) { const marked = new Set(W().api.allEntities().filter((e) => e.layer === C.MARK && e.check).map((e) => e.check)), ign = new Set(memo().ignore); for (const i of A.issues) { i.marked = marked.has(i.key); i.ignored = ign.has(i.key); } } return A; }
  const open = () => (A ? A.issues.filter((i) => !i.ignored) : []), can = (i) => i.actions.some((a) => a.do === 'redraw');

  /* ---- what the buttons do: always from the drawing as it is now ---- */
  function layer() { const d = W().doc; if (!d.layers.some((l) => l.name === C.MARK)) d.layers.push(W().newLayer(C.MARK, 1)); }
  /* what stands on a locked layer is not touched */
  const shut = (ids) => { const api = W().api, l = [...ids].filter((id) => api.get(id) && !api.editable(id)); if (!l.length) return false; api.log(`Nothing was changed: ${l.length} object(s) stand on a locked layer (${[...new Set(l.map((id) => api.get(id).layer))].join(', ')}). Unlock it first.`, 'err'); return true; };
  function act(key, n) {
    look(); const i = A && A.issues.find((q) => q.key === key), a = i && i.actions[n]; if (!a) { show(); return; } const api = W().api, { page } = A, k = A.k;
    if (a.do === 'keep') return ignore(key); if (a.do === 'redraw') return redraw([i]);
    if (a.do === 'write' && shut([a.d.t.ent])) return;
    if (a.do === 'write') W().recordChange(() => { const e = api.get(a.d.t.ent); if (e) api.replace(e.id, { ...e, text: C.rewritten(e.text, a.value) }); });
    if (a.do === 'mark') W().recordChange(() => { layer(); const b = i.box, m = 2.2, p = page.back(P(b.x1 - m, b.y1 - m)), q = page.back(P(b.x2 + m, b.y2 + m)), base = { layer: C.MARK, color: 1, check: key }; api.add({ type: 'pline', closed: true, pts: [P(p.x, p.y), P(q.x, p.y), P(q.x, q.y), P(p.x, q.y)], ...base }); api.add({ type: 'text', x: p.x, y: q.y + 1.2 * k, h: 3 * k, rot: 0, text: a.note || '?', ...base }); });
    if (a.do === 'shape') {
      const g = a.figure, ids = [...new Set(g.segs.map((s) => s.path.ent))], first = api.get(ids[0]), n2 = ids.reduce((t, id) => t + (C.pieces(api.get(id)) || []).length, 0); if (!first || n2 !== g.pts.length) { api.log('The figure is part of a larger object. EXPLODE it first.', 'err'); return; } if (shut(ids)) return;
      const family = (o) => o.kind === 'bihex' || o.n === 6 || o.n === 12, R = family(g) && family(a) ? g.R : g.near / Math.cos(Math.PI / a.n), pts = TrueSize.corners(a.kind, a.n, g.c, R, g.w0).map(page.back); W().recordChange(() => { for (const id of ids) api.remove(id); api.add({ type: 'pline', closed: true, pts, layer: first.layer, color: first.color, ...(first.lt ? { lt: first.lt } : {}), ...(first.lw != null ? { lw: first.lw } : {}) }); });
      api.log(`The figure was drawn again: ${a.kind === 'bihex' ? 'a bi-hex with 12 points' : `${a.n} equal sides`}.${solids().length ? ' The 3D part still has the old shape: press "Make 3D".' : ''}`);
    }
    show();
  }
  function redraw(l) {
    const r = C.redraw(A, l), api = W().api; if (!r.ents.size) { api.log('Nothing could be redrawn: the sizes contradict each other.', 'err'); show(); return; } if (shut(r.ents.keys())) return; W().recordChange(() => { for (const [id, e] of r.ents) api.replace(id, e); });
    const was = l.length; show(); const rest = A ? A.issues.filter((i) => can(i) && l.some((q) => q.key === i.key)).length : 0; api.log(`${was - rest} of ${was} redrawn to the written size: ${r.ents.size} objects changed. U takes it back.${solids().length ? ' The 3D part still has the old sizes: press "Make 3D".' : ''}`, rest ? 'hint' : undefined);
  }
  function fixAll() { look(); const l = open().filter(can); if (l.length) redraw(l); else show(); }
  function ignore(key) { W().recordChange(() => { const m = new Set(memo().ignore); if (m.has(key)) m.delete(key); else m.add(key); W().doc.drawcheck = { ignore: [...m] }; }); show(); }
  function unmark() { const api = W().api, l = api.allEntities().filter((e) => e.layer === C.MARK && e.check).map((e) => e.id); if (shut(l)) return; if (l.length) W().recordChange(() => { for (const id of l) api.remove(id); }); show(); }
  const solids = () => W().api.allEntities().filter((e) => e.type === 'solid' && e.layer === '3D');
  function go(key) { const i = A && A.issues.find((q) => q.key === key); if (!i) return; const b = i.box, m = Math.max(14, 0.4 * Math.max(b.x2 - b.x1, b.y2 - b.y1)), p = A.page.back(P(b.x1 - m, b.y1 - m)), q = A.page.back(P(b.x2 + m, b.y2 + m)), d = i.actions.map((a) => a.d).find(Boolean) || i.d; W().api.zoomWindow(p, q); W().selection.clear(); if (d && d.t.ent) W().selection.add(d.t.ent); W()._int.refreshSelectionUI(); W()._int.render(); }

  /* ---- window ---- */
  function build() {
    box = document.createElement('div'); box.id = 'palDrawcheck'; box.className = 'palette'; box.hidden = true;
    box.innerHTML = `<div class="pal-head"><span>DRAWCHECK</span><button class="pal-close" title="Close">×</button></div><div class="pal-body dc"><div id="dcSum" role="status"></div><div id="dcList"></div>
      <div class="dc-foot"><button id="dcAll" class="main" title="Redraws every view to the sizes that are written">Redraw all sizes</button><button id="dc3d" title="Makes the solid from the drawing as it is now">Make 3D</button><button id="dcAgain">Check again</button><button id="dcClear" title="Removes the red marks">Clear marks</button><label class="chk"><input type="checkbox" id="dcIgn"> Show ignored</label></div></div>`;
    document.querySelector('.palette').parentNode.append(box); $('.pal-close').onclick = () => toggle(false); box.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') toggle(false); });
    $('#dcAll').onclick = fixAll; $('#dcAgain').onclick = show; $('#dcClear').onclick = unmark; $('#dc3d').onclick = () => W().submit('DRAWING3D'); $('#dcIgn').onchange = (ev) => { all = ev.target.checked; fill(); };
    $('#dcList').onclick = (ev) => { const row = ev.target.closest('[data-i]'), b = ev.target.closest('button'), i = row && A && A.issues[+row.dataset.i]; if (!i) return; if (!b) go(i.key); else if (b.dataset.n === 'ign') ignore(i.key); else act(i.key, +b.dataset.n); };
    box.addEventListener('mouseenter', () => { if (A && now() !== token && !W().busy) show(); });
  }
  function show() { look(); fill(); }
  function fill() {
    if (!box || box.hidden) return; const l = open(), f = l.filter((i) => i.level === 'fault').length, m = l.length - f, n = A ? A.issues.length - l.length : 0; $('#dcSum').textContent = !A ? 'The drawing is empty.' : l.length ? `${f} fault${f === 1 ? '' : 's'}, ${m} missing size${m === 1 ? '' : 's'} or tolerance${m === 1 ? '' : 's'}${n ? `, ${n} ignored` : ''}. Click a line to see the place.` : `No fault was found${n ? ` (${n} ignored)` : ''}. ${A.S.dims.length} sizes were compared.`;
    $('#dcList').innerHTML = (A ? A.issues : []).map((i, j) => (i.ignored && !all ? '' : `<div class="dc-row ${i.level}${i.ignored ? ' ign' : ''}" data-i="${j}"><div class="t">${esc(i.title)}${i.marked ? ' <i>marked</i>' : ''}</div><div class="d">${esc(i.detail)}</div><div class="b">${i.ignored ? '' : i.actions.map((a, q) => (a.do === 'mark' && i.marked ? '' : `<button data-n="${q}"${a.main ? ' class="main"' : ''}>${esc(a.label)}</button>`)).join('')}${i.choice && !i.ignored ? '' : `<button data-n="ign">${i.ignored ? 'Check it again' : 'Ignore'}</button>`}</div></div>`)).join('') + (A ? A.notes.map((t) => `<div class="dc-note">${esc(t)}</div>`).join('') : '');
    $('#dcAll').disabled = !l.some(can); $('#dcClear').disabled = !A || !A.issues.some((i) => i.marked) && !W().api.allEntities().some((e) => e.layer === C.MARK && e.check);
  }
  function toggle(on) {
    if (!box) build(); const v = on == null ? box.hidden : on; box.hidden = !v; if (!v) return; show(); const p = box.parentNode.getBoundingClientRect(); if (!box.dataset.placed) { box.dataset.placed = '1'; box.style.left = '12px'; box.style.top = '40px'; } if (box.offsetLeft > p.width - 60) box.style.left = Math.max(0, p.width - box.offsetWidth - 8) + 'px'; if (box.offsetTop > p.height - 60) box.style.top = '16px';
    let z = 30; for (const b of document.querySelectorAll('.palette')) if (b !== box) z = Math.max(z, parseInt(getComputedStyle(b).zIndex, 10) || 0); box.style.zIndex = z + 1;
  }
  function* DRAWCHECK(api) {
    look(); if (!A) { api.log('The drawing is empty: open or draw one first.', 'err'); return; } const l = open(), skip = Object.entries(A.page.skipped).map(([t, n]) => `${n} ${t}`).join(', ');
    api.log(l.length ? `DRAWCHECK: ${l.length} point(s). Nothing is changed until you press a button in the window.` : `DRAWCHECK: no fault was found, ${A.S.dims.length} sizes were compared.`); for (const i of l.slice(0, 20)) api.log(`  ${i.title}`, i.level === 'fault' ? 'err' : 'hint'); if (skip) api.log(`Not compared: ${skip}.`, 'muted'); toggle(true);
  }
  /* the solid from the drawing that is open */
  function* DRAWING3D(api) {
    look(); if (!A || !A.V.length) { api.log('There is no 2D drawing to make a solid from.', 'err'); return; } const r = A.r, old = solids(); if (!Pdf3D.able(r)) { api.log('The views could not be read by themselves. REBUILD makes the part from views that you point at.', 'err'); return; }
    let away = false; if (old.length) { const q = yield { type: 'keyword', prompt: `Replace the ${old.length} solid(s) on the layer 3D? [Yes/No] <Yes>`, options: ['Yes', 'No'], default: { option: 'Yes' } }; away = !!q && q.option === 'Yes'; if (away && shut(old.map((e) => e.id))) return; }
    const made = yield* Pdf3D.build(api, r); if (!made || !made.solids || !made.solids.length) { api.log('The views could not be read by themselves. REBUILD makes the part from views that you point at.', 'err'); return; } if (Pdf3D.unlike(made)) { Pdf3D.unlikeSay(api, made); return; }
    if (away) for (const e of old) api.remove(e.id); const p = A.page, right = away ? p.o.x + p.w * p.k : Math.max(p.o.x + p.w * p.k, ...old.map((e) => { try { return Kernel.shapeOf(e).boundingBox.bounds[1][0]; } catch (x) { return -Infinity; } })); const put = Pdf3D.place(api, made.solids, made.kind, P(right, p.o.y + p.h * p.k / 2)); Pdf3D.report(api, r, made); Pdf3D.show3d(put.map((e) => e.id), { x1: p.o.x - 1, y1: p.o.y - 1, x2: p.o.x + p.w * p.k + 1, y2: p.o.y + p.h * p.k + 1 }); api.markDirty(); setTimeout(() => { if (box && !box.hidden) show(); }, 0);
  }
  Commands.defs.DRAWCHECK = [DRAWCHECK, 'Compares the written sizes with the drawn ones, finds sizes that contradict each other or are missing, and puts them right after your yes'];
  Commands.defs.DRAWING3D = [DRAWING3D, 'Makes a 3D solid from the 2D drawing that is open']; Object.assign(Commands.aliases, { DWGCHECK: 'DRAWCHECK', CHECKDRAWING: 'DRAWCHECK', DRAWTO3D: 'DRAWING3D', '2DTO3D': 'DRAWING3D' });
  /* after a PDF was read: is there something to check? */
  const hint = (api) => { try { look(); const n = open().filter((i) => i.level === 'fault').length; if (n) api.log(`${n} size(s) or names on this drawing do not agree with what is drawn. DRAWCHECK shows them and puts them right.`, 'hint'); } catch (e) { /* the drawing is there all the same */ } };
  return { toggle, look, act, fixAll, ignore, unmark, hint, get result() { return A; } };
})();
if (typeof module !== 'undefined') module.exports = DrawCheck;
