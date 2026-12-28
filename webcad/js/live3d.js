// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The 3D that follows the drawing: with 4 Views on, what is drawn in Top, Front and Right is read as three views of one part, and its solid is
 * made and kept up to date after every change. The views lie in space where they belong (Top on XY, Front on XZ, Right on YZ), so nothing has to be
 * guessed about which view is which. How a solid is found from its views is in pdf3d.js (candidates, solve, agree). */
(function () {
  'use strict';
  const P = (x, y) => ({ x, y }), TAU = 2 * Math.PI, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), AX = ['x', 'y', 'z'];
  /* h, u: the axes to the right and up in the view; d: the one that is looked along; size: what each axis is called there */
  const VIEW = { top: { h: 0, u: 1, d: 2 }, front: { h: 0, u: 2, d: 1 }, right: { h: 1, u: 2, d: 0 } }, NAME = { top: 'Top', front: 'Front', right: 'Right' }, SIZE = ['width', 'depth', 'height'], LAYER = '3D', num = (v) => String(+(+v).toFixed(3)), MAXLINES = 600;

  /* ================= the drawing as three views ================= */
  /* objects -> the lines of each view in its own two axes, in real size. layers: name -> linetype */
  function read(ents, layers = {}) {
    const out = { views: {}, other: 0 };
    for (const e of ents) {
      if (e.layer === LAYER || e.layer === 'Check' || e.type === 'solid') continue; const lt = String(e.lt && !/bylayer/i.test(e.lt) ? e.lt : layers[e.layer] || ''); if (/cent|phant|chain|dashdot|divide/i.test(lt) || /^cent(er|re)/i.test(e.layer || '')) continue;
      const pl = e.plane && e.plane.x && e.plane.y ? e.plane : null; let d = 2; if (pl) { const a = pl.x, b = pl.y, n = [a.y * (b.z || 0) - (a.z || 0) * b.y, (a.z || 0) * b.x - a.x * (b.z || 0), a.x * b.y - a.y * b.x]; d = n.findIndex((v) => Math.abs(Math.abs(v) - 1) < 1e-6); if (d < 0) continue; }
      const pcs = DrawCheck.pieces(e); if (!pcs) { if (e.type === 'ellipse' || e.type === 'spline') out.other++; continue; }
      const name = d === 2 ? 'top' : d === 1 ? 'front' : 'right', { h, u } = VIEW[name], to = (q) => { const w = pl ? Ent.planeTo3D(pl, q) : q; return P(w[AX[h]] || 0, w[AX[u]] || 0); }, side = pl ? Math.sign((pl.x[AX[h]] || 0) * (pl.y[AX[u]] || 0) - (pl.x[AX[u]] || 0) * (pl.y[AX[h]] || 0)) : 1, role = /hid|dash|dot/i.test(lt) ? 'hidden' : 'line';
      const v = out.views[name] || (out.views[name] = { name, segs: [] }); for (const s of pcs) v.segs.push({ k: s.k, a: to(s.a), b: to(s.b), role, id: e.id, ...(s.k === 'arc' ? { c: to(s.c), r: s.r, sweep: s.sweep * side } : {}) });
    }
    for (const v of Object.values(out.views)) if (!v.segs.length) delete out.views[v.name];
    return out;
  }
  const ends = (s) => (s.k === 'line' ? [s.a, s.b] : [s.a, s.b, ...[0, 1, 2, 3].map((q) => q * TAU / 4).filter((w) => { const a = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), t = s.sweep > 0 ? ((w - a) % TAU + TAU) % TAU : ((a - w) % TAU + TAU) % TAU; return t < Math.abs(s.sweep); }).map((w) => P(s.c.x + s.r * Math.cos(w), s.c.y + s.r * Math.sin(w)))]);
  const boxOf = (pts) => pts.reduce((b, p) => ({ x1: Math.min(b.x1, p.x), y1: Math.min(b.y1, p.y), x2: Math.max(b.x2, p.x), y2: Math.max(b.y2, p.y) }), { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
  const fits = (l) => l.reduce((n, s) => n + (s.k === 'line' ? 1 : 0) + `${s.a.x},${s.a.y},${s.b.x},${s.b.y},${s.k === 'arc' ? s.r + ',' + s.sweep : ''},${s.role}`.length, 0);
  /* what the drawing says about the part, as a short text: it changes when a line does */
  function signOf(views, height) {
    let h = 5381; const put = (t) => { for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; }, f = (v) => (Math.round(v * 1e6) / 1e6).toString();
    for (const n of Object.keys(views).sort()) { put(n); for (const s of views[n].segs) put([s.k, f(s.a.x), f(s.a.y), f(s.b.x), f(s.b.y), s.k === 'arc' ? f(s.c.x) + f(s.c.y) + f(s.r) + f(s.sweep) : '', s.role].join()); }
    return `${h.toString(36)}/${fits(Object.values(views).flatMap((v) => v.segs))}/${height || 0}`;
  }
  /* The outline of each view and how large the part is. { need } tells what is still missing, { differ } which views do not fit together */
  function plan(views, height) {
    const list = Object.values(views), all = boxOf(list.flatMap((v) => v.segs.flatMap(ends))), k = Math.max(...list.map((v) => { const b = boxOf(v.segs.flatMap(ends)); return Math.max(b.x2 - b.x1, b.y2 - b.y1); })) / 150; if (!(k > 0) || !Number.isFinite(all.x1)) return { need: 'outline' };
    if (list.reduce((n, v) => n + v.segs.length, 0) > MAXLINES) return { need: 'less' };
    const small = (s) => ({ ...s, a: P(s.a.x / k, s.a.y / k), b: P(s.b.x / k, s.b.y / k), ...(s.k === 'arc' ? { c: P(s.c.x / k, s.c.y / k), r: s.r / k } : {}) }), full = [], bare = [];
    for (const v of list) { const loops = Pdf3D.areas(v.segs.filter((s) => s.role === 'line').map(small)).filter((l) => l.area < 0).sort((a, b) => a.area - b.area); if (loops.length) { const b = loops[0].box; full.push({ ...v, ...VIEW[v.name], loops, box: { x1: b.x1 * k, y1: b.y1 * k, x2: b.x2 * k, y2: b.y2 * k } }); } else bare.push({ ...v, ...VIEW[v.name], box: boxOf(v.segs.flatMap(ends)) }); }
    if (!full.length) return { need: 'outline' };
    const lo = [null, null, null], size = [0, 0, 0], from = [null, null, null], differ = [], tol = 0.05 * k;
    for (const v of full) for (const [ax, a, b] of [[v.h, v.box.x1, v.box.x2], [v.u, v.box.y1, v.box.y2]]) { if (lo[ax] === null) { lo[ax] = a; size[ax] = b - a; from[ax] = v.name; } else if (Math.abs(size[ax] - (b - a)) > tol) differ.push({ ax, a: from[ax], b: v.name, va: size[ax], vb: b - a }); v.at = v.at || {}; v.at[ax] = a; }
    if (differ.length) return { differ };
    if (full.length === 1) {      // one view: how thick is the part? A line in another view says it, or the height that was given
      const d = full[0].d, b = bare.find((v) => v.h === d || v.u === d), r = b && (b.h === d ? [b.box.x1, b.box.x2] : [b.box.y1, b.box.y2]);
      if (r && r[1] - r[0] > tol) { lo[d] = r[0]; size[d] = r[1] - r[0]; } else if (height > 0) { lo[d] = 0; size[d] = height; } else return { need: 'height', view: full[0].name };
    }
    const moved = full.some((v) => Object.keys(v.at).some((ax) => Math.abs(v.at[ax] - lo[ax]) > tol)); return { full, bare, lo, size, k, moved, small };
  }
  /* the views as pdf3d.js wants them: from the corner of the part, in real size, with every line's object */
  function model(p) {
    const { k, size } = p, views = p.full.map((v) => {
      const o = P(v.at[v.h] / k, v.at[v.u] / k), mv = (q) => P(q.x / k - o.x, q.y / k - o.y), list = v.segs.map((s) => ({ ...s, a: mv(s.a), b: mv(s.b), ...(s.k === 'arc' ? { c: mv(s.c), r: s.r / k } : {}) })), q = (e) => P(e.x * k, e.y * k);
      return { v: { box: { x1: 0, y1: 0, x2: size[v.h] / k, y2: size[v.u] / k }, dims: [], center: [], hatch: [] }, name: v.name, h: v.h, u: v.u, d: v.d, flip: false, turn: 1, q, list, lines: list.map((s) => ({ ...s, a: q(s.a), b: q(s.b), ...(s.k === 'arc' ? { c: q(s.c), r: s.r * k } : {}) })), hidden: list.some((s) => s.role === 'hidden'), mid: [] };
    });
    return { views, k, tol: 1e-9 * Math.max(...size), size, used: new Set(), bad: [], method: 'third', rings: true, S: { texts: [] } };
  }
  /* One view and a thickness: the outline is raised, areas in it are openings, and what stands in an opening is solid again */
  function raised(M, height) {
    const K = Kernel, w = M.views[0]; if (!Pdf3D.candidates(M)) return null; const loops = Pdf3D.areas(w.list.filter((s) => s.role === 'line')).filter((l) => l.area < 0).sort((a, b) => a.area - b.area), inside = (b, a) => b.box.x1 >= a.box.x1 - 0.02 && b.box.x2 <= a.box.x2 + 0.02 && b.box.y1 >= a.box.y1 - 0.02 && b.box.y2 <= a.box.y2 + 0.02;
    let s = null; loops.forEach((l, i) => { const deep = loops.slice(0, i).filter((o) => inside(l, o)).length, pts = l.pts.map(w.q).reverse(), n = pts.length, bul = l.sw.map((x) => Math.tan(x / 4)), b = bul.map((_, j) => -bul[(2 * n - 2 - j) % n]), t = Pdf3D.bodyOf(w, l.circle ? { circle: { c: w.q(l.circle.c), r: l.circle.r * M.k } } : { pts, bulges: b }, deep % 2 ? -0.1 * height : 0, deep % 2 ? 1.1 * height : height); s = !s ? t : K.boolean(deep % 2 ? 'subtract' : 'union', s, t); });
    return s;
  }
  /* A round part: one view shows a circle as its outline, and another one an outline that is the same on both sides of the axis. Half of that is turned */
  function turned(M) {
    const w = M.views.find((v) => v.outline.circle), o = w && M.views.find((v) => v !== w && (v.h === w.d || v.u === w.d) && v.outline.pts.length > 3); if (!o) return null;
    const lying = o.h === w.d, ax = lying ? o.u : o.h, c = w.outline.circle.c, mid = w.h === ax ? c.x : c.y, tol = 0.1 * M.k, L = o.outline, to = (q) => (lying ? P(q.x, q.y - mid) : P(q.y, q.x - mid)), pts = L.pts.map(to), f = lying ? 1 : -1;
    if (!pts.every((q) => pts.some((e) => Math.abs(e.x - q.x) < tol && Math.abs(e.y + q.y) < tol))) return null;
    /* every edge is cut where it meets the axis, and what lies above it is kept */
    const all = []; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], g = (L.bulges[i] || 0) * f; if (Math.abs(g) < 1e-9) { if (a.y * b.y < 0 && Math.min(Math.abs(a.y), Math.abs(b.y)) > 1e-9) { const m = P(a.x + (b.x - a.x) * a.y / (a.y - b.y), 0); all.push([a, m, 0], [m, b, 0]); } else all.push([a, b, 0]); return; }
      const sw = 4 * Math.atan(g), d = dist(a, b), h = d / 2 / Math.tan(sw / 2), e = P((a.x + b.x) / 2 - (b.y - a.y) / d * h, (a.y + b.y) / 2 + (b.x - a.x) / d * h), R = dist(a, e), w0 = Math.atan2(a.y - e.y, a.x - e.x), cuts = [0, 1]; if (Math.abs(e.y) < R) for (const x of [Math.asin(-e.y / R), Math.PI - Math.asin(-e.y / R)]) { const t = sw > 0 ? (((x - w0) % TAU + TAU) % TAU) / sw : (((w0 - x) % TAU + TAU) % TAU) / -sw; if (t > 1e-6 && t < 1 - 1e-6) cuts.push(t); }
      cuts.sort((x, y) => x - y); const at = (t) => (t === 0 ? a : t === 1 ? b : P(e.x + R * Math.cos(w0 + sw * t), 0)); for (let j = 1; j < cuts.length; j++) all.push([at(cuts[j - 1]), at(cuts[j]), Math.tan(sw * (cuts[j] - cuts[j - 1]) / 4)]); });
    const up = all.map(([a, b, g]) => (a.y + b.y) / 2 - (g ? (b.x - a.x) * g / 2 : 0) > 1e-9), n = all.length, first = up.findIndex((u, i) => u && !up[(i + n - 1) % n]); if (first < 0) return null; const run = []; for (let i = 0; i < n && up[(first + i) % n]; i++) run.push(all[(first + i) % n]); if (run.length !== up.filter(Boolean).length) return null;
    const p2 = [...run.map((e) => P(e[0].x, Math.max(0, e[0].y))), P(run[run.length - 1][1].x, 0)], b2 = [...run.map((e) => e[2]), 0], K = Kernel, face = K.faceOf({ type: 'pline', closed: true, pts: p2, bulges: b2 }), col = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (j === (w.d + i) % 3 ? 1 : 0))), t = [0, 0, 0]; t[w.h] = c.x; t[w.u] = c.y;
    return K.placed(K.revolve(face, [0, 0], [1, 0], 360), [...col[0], 0, ...col[1], 0, ...col[2], 0, ...t, 1]);
  }
  /* the objects whose lines the solid does not show */
  function strangers(M, shown) {
    const bad = new Map(); for (const w of M.views) { const l = shown.get(w); if (!l) continue; for (const s of w.lines) { const w0 = s.k === 'arc' ? Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x) : 0; let off = 0; const N = 15; for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, q = s.k === 'arc' ? P(s.c.x + s.r * Math.cos(w0 + s.sweep * t), s.c.y + s.r * Math.sin(w0 + s.sweep * t)) : P(s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t); if (!l.some((e) => Pdf3D.away(e, q) < 0.22 * M.k)) off++; } if (off > 0.25 * N) bad.set(s.id, w.name); } } return bad;
  }
  /* the solid from the views, step by step, so that the window stays alive. -> { shape, seen, strange, others } */
  function* build(p) {
    const M = model(p), K = Kernel, vol = (s) => K.massProps(s).volume;
    if (M.views.length < 2) { const shape = raised(M, p.size[M.views[0].d]); return shape ? { shape, seen: 1, strange: new Map(), others: [] } : null; }
    const steps = M.steps = Pdf3D.candidates(M); if (!steps) return null;
    /* the order in which the steps are tried can decide what comes out: first with what stands on the part, then with what is cut into it */
    const pad = 0.05 * Math.max(...M.size), hull = M.views.reduce((q, w) => { const b = Pdf3D.bodyOf(w, w.outline, -pad, M.size[w.d] + pad); return q ? K.boolean('intersect', q, b) : b; }, null), whole = Pdf3D.agree(hull, M).score, rings = [];
    for (const g of steps.filter((q) => q.op === 'ring').slice(0, 16)) { yield; try { const a = Pdf3D.agree(K.boolean('subtract', hull, Pdf3D.together(g.list, M)), M); if (a.score > whole + 0.0004) rings.push([a.score, g]); } catch (e) { /* not this one */ } }
    let round = null, turn = null; try { round = turned(M); if (round) turn = Pdf3D.agree(round, M); } catch (e) { round = null; }
    if (round && turn.score > whole - 0.1) { const q = yield* Pdf3D.solve(M, 3000, round); for (const g of steps) delete g.used; if (q && q.seen > 0.998 && q.score > 0.85) { const strange = strangers(M, q.shown); if (!strange.size) return { shape: q.shape, seen: q.seen, score: q.score, strange, others: [] }; } if (q) round = q; else round = null; } else round = null;
    rings.sort((a, b) => b[0] - a[0]); const good = (q) => q && q.seen > 0.998 && q.score > 0.985; let r = null;
    const began = Date.now(); for (const order of rings.length ? [[...rings.map((q) => q[1]), ...steps.filter((g) => g.op !== 'ring')], steps] : [steps]) { for (const g of steps) delete g.used; M.steps = order; const q = yield* Pdf3D.solve(M, 3000); if (q && (!r || q.score > r.score + 0.0005)) r = q; if (good(r) || Date.now() - began > 4000) break; }
    if (round && (!r || round.score > r.score)) r = { ...round, steps: [] }; if (!r) return null; const strange = strangers(M, r.shown), others = [];
    /* Two views can leave the depth of a step open: is there another one that shows the same lines? */
    if (M.views.length === 2 && r.steps.length && r.steps.length < 7 && !strange.size) {
      const t0 = Date.now(), vols = [vol(r.shape)];
      for (let i = 0; i < r.steps.length && others.length < 3; i++) { const own = M.steps.find((g) => g.list.includes(r.steps[i].list[0])); for (const g of M.steps.filter((q) => own && q !== own && q.id === own.id).slice(0, 10)) {
        if (Date.now() - t0 > 2500 || others.length > 2) break; yield; try { let q = hull; r.steps.forEach((s, j) => { q = K.boolean('subtract', q, Pdf3D.together(j === i ? g.list : s.list, M)); }); if (K.separate(q).length > K.separate(r.shape).length) continue; const a = Pdf3D.agree(q, M), v = vol(q); if (a.score < r.score - 0.0005 || a.seen < r.seen - 0.0005 || vols.some((x) => Math.abs(x / v - 1) < 0.003)) continue; vols.push(v); others.push(q); } catch (e) { /* not this one */ } } }
    }
    return { shape: r.shape, seen: r.seen, score: r.score, strange, others };
  }

  /* ================= in the program ================= */
  const W = () => window.WebCAD, V = () => window.View3D, on = () => W().S.live3d !== false, mem = new WeakMap(), state = () => { const t = W()._int.tab(); if (!mem.has(t)) mem.set(t, { done: '', result: null }); return mem.get(t); };
  let job = null, last = 0, seenTick = '', tagText = '';
  document.addEventListener('pointerdown', () => { last = Date.now(); }, true); document.addEventListener('pointermove', () => { last = Date.now(); }, true); document.addEventListener('keydown', () => { last = Date.now(); }, true);
  const printOf = (e) => { const b = String(e.brep || ''); let h = b.length; for (let i = 0; i < b.length; i++) h = ((h * 33) ^ b.charCodeAt(i)) >>> 0; const v = (e.mesh && e.mesh.v) || []; return `${h.toString(36)}/${v.length}/${[0, 1, 2, v.length - 3, v.length - 2, v.length - 1].map((i) => num(v[i] || 0)).join()}/${e.m ? e.m.map(num).join() : ''}`; };
  const mine = () => W().doc.entities.find((e) => e.type === 'solid' && e.live && e.live.id === e.id);
  const heightOf = () => +(W().doc.live3dHeight || 0);
  const ready = () => !!(W() && V() && V().split && V().active() && !(W().api.inLayout && W().api.inLayout()));
  /* the note beside the name of the 3D view */
  function tag(text, warn, title, click) {
    if (!V() || !V().split) return; const i = V().split.views.findIndex((v) => v.name === '3D'), bar = document.querySelectorAll('#vpViews .vp-pane')[i]; if (!bar) return; let b = bar.querySelector('.vp-live'); const key = [text, warn, title].join('|');
    if (!text) { if (b) b.remove(); tagText = ''; return; } if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'vp-live'; bar.querySelector('.vp-bar').appendChild(b); } else if (key === tagText) { b.onclick = click || null; return; }
    tagText = key; b.textContent = text; b.title = title || ''; b.classList.toggle('warn', !!warn); b.onclick = click || null;
  }
  /* the solid is put into the drawing without a step of its own in the undo list: it belongs to the change of the lines */
  function put(shape, p, sig) {
    const d = W().doc, old = mine(), id = old ? old.id : d.nextId++; if (!d.layers.some((l) => l.name === LAYER)) d.layers.push(W().newLayer(LAYER, 9));
    const e = { ...Kernel.toEnt(Kernel.placed(shape, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...p.lo, 1]), 'Part'), layer: old ? old.layer : LAYER, color: old ? old.color : 9, ...(old && old.trueColor ? { trueColor: old.trueColor } : {}), ...(old && old.material ? { material: old.material } : {}), id }; e.live = { id, sig, print: printOf(e) };
    if (old) d.entities[d.entities.indexOf(old)] = e; else d.entities.push(e); W().refreshAll();
  }
  function drop() { const old = mine(); if (!old) return; const d = W().doc; d.entities.splice(d.entities.indexOf(old), 1); W().selection.delete(old.id); W().refreshAll(); }
  const choose = (ids) => { W().selection.clear(); for (const id of ids) W().selection.add(id); W()._int.refreshSelectionUI(); W()._int.render(); };
  function say(st) {
    const r = st.result; if (!r) { tag(''); return; }
    if (r.heavy) { tag('Click to update', true, 'This part takes too long to follow every change. Click to make its 3D from the lines as they are now', () => { st.once = true; st.done = ''; st.again = true; seenTick = ''; }); return; }
    if (r.off) { tag('Not live', false, 'The solid was changed by itself, so it no longer follows the lines. Click to make a new one that does', again); return; }
    if (r.need === 'height') tag('Draw the height', false, `Only ${NAME[r.view]} is drawn. Draw another view, or a line as long as the part is thick, or click here to type the thickness`, () => W().submit('LIVE3D:Thickness'));
    else if (r.need === 'less') tag('Too many lines', true, `More than ${MAXLINES} lines: the 3D is not made by itself`); else if (r.need) tag('');
    else if (r.differ) { const d = r.differ[0]; tag(`${SIZE[d.ax][0].toUpperCase()}${SIZE[d.ax].slice(1)}: ${NAME[d.a]} ${num(d.va)}, ${NAME[d.b]} ${num(d.vb)}`, true, 'The views do not fit together, so the 3D was not changed. Click to select the outlines', () => choose(r.ids)); }
    else if (r.failed) tag('No solid from these lines', true, 'The views could not be read as one part');
    else if (r.strange.length) tag(`${r.strange.length} line${r.strange.length > 1 ? 's do' : ' does'} not fit`, true, 'The 3D does not show these objects: another view does not say how deep they go. A hole needs its hidden lines there, a boss its outline. Click to select them', () => choose(r.strange));
    else if (r.shapes.length > 1) tag(`Shape ${r.pick + 1} of ${r.shapes.length}`, true, 'More than one part has these views. Click for the next one, or draw another view to settle it', next);
    else if (r.other) tag('Curves left out', true, 'Ellipses and splines are not used for the 3D'); else tag('Live', false, 'The 3D follows what is drawn in Top, Front and Right. LIVE3D has more', () => W().submit('LIVE3D'));
  }
  function again() { delete W().doc.live3dOff; const st = state(); st.done = ''; st.result = null; seenTick = ''; W().log('The 3D follows the drawing again. The solid that you changed stays: erase it when you do not need it.', 'hint'); }
  function next() { const st = state(), r = st.result; if (!r || !r.shapes || W().busy) return; r.pick = (r.pick + 1) % r.shapes.length; put(r.shapes[r.pick], r.p, st.done); say(st); }
  function look() {
    if (!ready() || !on()) { if (job) job.stop = true; if (V() && V().split) tag(''); seenTick = ''; return; }
    const st = state(), tick = W()._int.sceneToken() + W()._int.tab().id + heightOf(); if (tick === seenTick && !st.again) { if (!job) say(st); return; } if (W().busy || Date.now() - last < 350) return;      // a command is running, or the hand is still moving
    const own = mine(); if (own && printOf(own) !== own.live.print) { delete own.live; W().doc.live3dOff = true; }      // changed by hand: it is the user's own now
    if (W().doc.live3dOff) { seenTick = W()._int.sceneToken() + W()._int.tab().id + heightOf(); if (job) job.stop = true; st.done = ''; st.result = { off: true }; say(st); return; }
    if (st.heavy && !st.once) { seenTick = tick; st.result = { heavy: true }; say(st); return; }
    const lay = Object.fromEntries((W().doc.layers || []).map((q) => [q.name, q.lt])), R = read(W().api.visibleEntities(), lay), sig = signOf(R.views, heightOf()); seenTick = tick; st.again = false;
    if (sig === st.done) { say(st); return; } if (own && own.live.sig === sig && !st.result) { st.done = sig; st.result = { strange: [], shapes: [null], pick: 0 }; say(st); return; }      // the solid that is there belongs to these lines (undo, or a drawing that was opened)
    /* an ordinary drawing in one plane is left alone until another view or a thickness is there */
    const names = Object.keys(R.views); if (!names.length || (names.length < 2 && !heightOf())) { if (job) job.stop = true; if (own && !names.length) drop(); st.done = sig; st.result = names.length === 1 && R.views[names[0]].segs.length < 60 ? { need: 'height', view: names[0] } : { need: 'none' }; seenTick = W()._int.sceneToken() + W()._int.tab().id + heightOf(); say(st); return; }
    run(st, R, sig);
  }
  async function run(st, R, sig) {
    if (job) job.stop = true; const me = job = { stop: false }, once = st.once, tab = W()._int.tab(), doc = W().doc, end = (r) => { if (once) st.once = false; st.done = sig; st.result = r; if (job === me) job = null; if (W()._int.tab() === tab) { seenTick = W()._int.sceneToken() + tab.id + heightOf(); say(st); } };
    try {
      if (!Kernel.ok()) { tag('Loading 3D…'); await Kernel.load(); if (!Kernel.ok() || me.stop) { if (job === me) job = null; return; } }
      const p = plan(R.views, heightOf()); if (p.need) { end(p); return; } if (p.differ) { const d = p.differ[0]; end({ ...p, ids: [...new Set([d.a, d.b].flatMap((n) => R.views[n].segs.map((s) => s.id)))] }); return; }
      const g = build(p); let q, t = Date.now(); const t0 = t;
      for (;;) {
        const s0 = Date.now(); q = g.next(); if (q.done) break; if (Date.now() - s0 > 1500 && !st.once) { st.heavy = true; end({ heavy: true }); return; }      // one step must not hold up the hand for long
        if (Date.now() - t0 > 400) tag('Working…');
        if (Date.now() - t > 12) { await new Promise((f) => setTimeout(f, 0)); while (!me.stop && Date.now() - last < 120) await new Promise((f) => setTimeout(f, 60)); t = Date.now(); }      // the pointer goes first
        if (me.stop || W()._int.tab() !== tab) { if (job === me) job = null; return; }
      }
      /* a command may have begun meanwhile: the solid waits for its end, and is thrown away when the lines have changed */
      while (W().busy && !me.stop) await new Promise((f) => setTimeout(f, 80)); if (me.stop || W()._int.tab() !== tab || !ready()) { if (job === me) job = null; return; }
      const lay = Object.fromEntries((W().doc.layers || []).map((l) => [l.name, l.lt])); if (W().doc !== doc || signOf(read(W().api.visibleEntities(), lay).views, heightOf()) !== sig) { if (job === me) job = null; seenTick = ''; return; }
      const r = q.value; if (!r || r.seen < 0.6) { end({ failed: true }); return; }
      put(r.shape, p, sig); end({ p, strange: [...r.strange.keys()], shapes: [r.shape, ...r.others], pick: 0, other: R.other, moved: p.moved }); if (p.moved && !st.told) { st.told = true; W().log('The views do not stand at the same place, so they were put together by their outlines. Snap to the ends in the other views to keep them in line.', 'hint'); }
    } catch (e) { if (job === me) job = null; st.done = sig; st.result = { failed: true }; if (ready()) say(st); if (window.console) console.warn('live 3D:', e); }
  }
  function* LIVE3D(api, preset) {
    let p = String(preset || '').toLowerCase(); const own = mine();
    if (!p) { const a = yield { type: 'keyword', prompt: `3D that follows the drawing in Top, Front and Right: ${on() ? 'on' : 'off'} [ON/OFf/Thickness/Next shape/Keep] <${on() ? 'OFf' : 'ON'}>`, options: ['ON', 'OFf', 'Thickness', 'Next shape', 'Keep'], default: { option: on() ? 'OFf' : 'ON' } }; if (!a || !a.option) return; p = a.option.toLowerCase(); }
    if (p === 'on' || p === 'off') { api.S.live3d = p === 'on'; W()._int.saveSettings(); if (p === 'on' && W().doc.live3dOff) again(); state().again = true; seenTick = ''; api.log(p === 'on' ? (V().split ? 'The 3D follows the drawing.' : 'The 3D follows the drawing when the 4 Views are on (FOURVIEWS).') : 'The 3D stays as it is.'); return; }
    if (p === 'thickness') { const h = heightOf(), v = yield { type: 'number', prompt: `Thickness of a part that is drawn in one view only (0 = none) <${num(h)}>`, default: h }; if (typeof v !== 'number' || !(v >= 0)) return; if (v !== h) { api.markDirty(); W().doc.live3dHeight = v; } state().done = ''; seenTick = ''; return; }
    if (p === 'next shape') { const r = state().result; if (r && r.shapes && r.shapes.length > 1) setTimeout(next, 0); else api.log('Only one part was found for these views.'); return; }
    if (p === 'keep') { if (!own) { api.log('There is no 3D that follows the drawing.', 'hint'); return; } const { live, ...rest } = own; void live; api.replace(own.id, rest); W().doc.live3dOff = true; api.markDirty(); seenTick = ''; api.log('The solid is an object of its own now and no longer follows the lines.'); }
  }
  window.Live3D = { read, plan, build, model, turned, signOf, look, next, state: () => state().result, mine, get working() { return !!job || (ready() && on() && (W().busy || seenTick !== W()._int.sceneToken() + W()._int.tab().id + heightOf())); } };
  if (typeof Commands === 'undefined') return;
  Commands.defs.LIVE3D = [LIVE3D, 'The 3D solid that follows what is drawn in the Top, Front and Right views: on or off, thickness of a flat part, next shape that fits, keep the solid'];
  window.addEventListener('load', () => setInterval(() => { try { if (W() && W()._int) look(); } catch (e) { if (window.console) console.warn('live 3D:', e); } }, 200));
})();
