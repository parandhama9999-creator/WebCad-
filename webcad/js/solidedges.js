// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* FILLETEDGE and CHAMFEREDGE: edges of solids are rounded or cut off at an angle.
 *   - the edge under the pointer lights up together with the edges that run on smoothly from it (they are always taken together);
 *   - Loop takes all edges round a face; a chosen edge that is clicked again is left out, Undo takes back the last step;
 *   - the result is shown while the edges are chosen, while the size is typed and while the pointer shows it;
 *   - a size that does not fit is refused with the largest one that does. */
(() => {
  'use strict';
  const W = () => window.WebCAD, S3 = () => window.Solid3D, isPt = (r) => r && typeof r.x === 'number', opt = (r) => (r && r.option) || null, req = (type, prompt, o = {}) => ({ type, prompt, ...o }), fmt = (v) => Ent.fmt(v);
  const in3D = () => !!(window.View3D && View3D.active()), ready = () => !!(window.Kernel && Kernel.ok()), same = (v) => Math.abs(v[0] - v[v.length - 1]) < 1e-12;
  const HOVER = 0x34d1ff, PICKED = 0xff8c1a, BAD = 0xff5a5a;
  const TOOLS = {
    fillet: {
      word: 'fillet', done: 'filleted', size: 'Radius', last: [1], told: (v) => `Radius = ${fmt(v[0])}`, by: (v) => `with radius ${fmt(v[0])}`, both: (n) => [n],
      shape: (st, v) => Kernel.filletEdges(st.shape, v[0], st.picks.map((k) => k.edge)), feat: (v) => ({ r: v[0] }),
      ask: 'Specify fillet radius', put: (n) => [n],
      mesh: (m, sharp, v, seg) => CSG3.fillet(m, sharp, v[0], seg),
    },
    chamfer: {
      word: 'chamfer', done: 'chamfered', size: 'Distance', last: [1, 1], told: (v) => `Distance 1 = ${fmt(v[0])}, distance 2 = ${fmt(v[1])}${same(v) ? '' : ' (distance 1 is measured on the face you click on)'}`, by: (v) => `(${fmt(v[0])} × ${fmt(v[1])})`, both: (n) => [n, n],
      shape: (st, v) => Kernel.chamferEdges(st.shape, v[0], v[1], st.picks), feat: (v) => ({ d1: v[0], d2: v[1] }),
      ask: 'Specify first chamfer distance', put: (n, v) => [n, same(v) ? n : v[1]],
      mesh: (m, sharp, v) => CSG3.chamfer(m, sharp, v[0], v[1]),
    },
  };
  /* distance from a point to a line of points; flat: seen from above */
  function distTo(p, poly, flat) {
    let best = Infinity;
    for (let i = 0; i + 1 < poly.length; i++) {
      const a = poly[i], d = [0, 1, 2].map((k) => (flat && k === 2 ? 0 : poly[i + 1][k] - a[k])), w = [0, 1, 2].map((k) => (flat && k === 2 ? 0 : p[k] - a[k])), L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = L2 ? Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / L2)) : 0;
      best = Math.min(best, Math.hypot(w[0] - t * d[0], w[1] - t * d[1], w[2] - t * d[2]));
    }
    return best;
  }
  const boxes = new WeakMap();
  function boxOf(e) {
    let b = boxes.get(e); if (b) return b;
    const v = S3().world(e).v; b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i + 2 < v.length; i += 3) for (let k = 0; k < 3; k++) { b[0][k] = Math.min(b[0][k], v[i + k]); b[1][k] = Math.max(b[1][k], v[i + k]); }
    boxes.set(e, b); return b;
  }

  function* edges(api, T) {
    const exact = api.visibleEntities().filter((e) => e.type === 'solid' && !e.isMesh && !e.surface && Kernel.hasBrep(e)), solids = exact.filter((e) => api.editable(e.id));
    if (!solids.length) { api.log('The solids are on locked layers.'); return; }
    if (solids.length < exact.length) api.log(`${exact.length - solids.length} solid(s) on locked layers are left out.`);
    let v = T.last, loop = false, hist = [], hot = null, over = false, last = null, timer = 0; const sets = new Map(), typed = S3().typedValue();
    /* a solid with its edges, read when the pointer first comes near it */
    const setOf = (e) => { if (!sets.has(e.id)) { let st = null; try { const shape = Kernel.shapeOf(e), net = Kernel.edgeNet(shape); st = { id: e.id, e, shape, net, picks: [], made: new Map(), ms: net.list.length * 4 }; st.lines = net.list.filter((it) => it.chain).map((it) => ({ st, it })); } catch (x) { /* unreadable */ } sets.set(e.id, st); } return sets.get(e.id); };
    const on = () => [...sets.values()].filter((st) => st && st.picks.length), picks = () => on().flatMap((st) => st.picks), count = () => picks().reduce((n, k) => n + k.chain.length, 0);

    /* ---- what is under the pointer ---- */
    function under() {
      const l = solids.filter((e) => View3D.nearBox(boxOf(e), 14)).map(setOf).filter(Boolean).flatMap((st) => st.lines), h = l.length ? View3D.nearestPoly(l.map((x) => x.it.pts), 12, true) : null;
      if (!h) return null;
      const f = View3D.faceUnder(); return { ...l[h.i], p: f && f.id === l[h.i].st.id ? f.point : h.p };
    }
    function nearTo(p, flat, tol) {      // from above a corner stands for its upright edge, a line for the highest edge there
      const l = solids.filter((e) => { const b = boxOf(e), g = Math.max(tol, Math.hypot(...b[1].map((x, k) => x - b[0][k])) * 0.04); return p.every((x, k) => (flat && k === 2) || (x > b[0][k] - g && x < b[1][k] + g)); }).map(setOf).filter(Boolean)
        .flatMap((st) => { const b = boxOf(st.e), g = Math.max(tol, Math.hypot(...b[1].map((x, k) => x - b[0][k])) * 0.04); return st.lines.map((x) => ({ ...x, d: distTo(p, x.it.pts, flat), g })).filter((x) => x.d <= x.g); });
      if (!l.length) return null;
      const min = Math.min(...l.map((x) => x.d)), up = (x) => Math.hypot(x.it.pts[0][0] - x.it.pts[x.it.pts.length - 1][0], x.it.pts[0][1] - x.it.pts[x.it.pts.length - 1][1]) < 1e-9 && x.it.pts.length === 2, z = (x) => Math.max(...x.it.pts.map((q) => q[2]));
      const best = l.filter((x) => x.d <= min + (flat ? 1 / W().view.scale : 1e-9)); if (flat) best.sort((a, b) => up(b) - up(a) || z(b) - z(a)); return { ...best[0], p };
    }
    /* the face beside an edge on which the pointer is, first; then the one on the other side */
    const sides = (h) => (h.it.faces.length < 2 ? h.it.faces : h.it.faces.map((f) => ({ f, d: Kernel.distTo(f.face, h.p) })).sort((a, b) => a.d - b.d).map((x) => x.f));
    const pickOf = (st, it, face) => ({ st, it, chain: it.chain, edge: it.edge, face, get near() { return this._n || (this._n = this.face ? Kernel.besideEdge(this.it, this.face.face) : null); } });
    /* the loops an edge belongs to, each as picks */
    function loopsOf(h) {
      const out = [];
      for (const f of sides(h)) for (const l of f.loops) {
        if (!l.includes(h.it)) continue; const seen = new Set(), k = [];
        for (const it of l) if (it.chain && !seen.has(it.chain)) { seen.add(it.chain); k.push(pickOf(h.st, it, f)); }
        if (!out.some((o) => o.length === k.length && o.every((x) => seen.has(x.chain)))) out.push(k);
      }
      return out;
    }
    const pointed = (h) => (!h ? [] : loop ? loopsOf(h)[0] || [] : [pickOf(h.st, h.it, sides(h)[0])]);

    /* ---- the result ---- */
    const keyOf = (st, v) => `${v.join()}|${st.picks.map((k) => `${k.it.index}${same(v) ? '' : `/${k.face ? k.face.index : ''}`}`).sort().join()}`;
    function make(st, v) {
      const k = keyOf(st, v); if (st.made.has(k)) return st.made.get(k);
      const t = performance.now(); let r;
      try { const ent = Kernel.toEnt(T.shape(st, v), 'Solid'); r = { ent: window.Features ? Features.recordEdges(ent, st, T.word, T.feat(v)) : ent }; } catch (x) { r = { error: true }; }
      st.ms = performance.now() - t; if (st.made.size > 40) st.made.clear(); st.made.set(k, r); return r;
    }
    const redraw = () => { if (!over) W()._int.render(); };
    const hide = (ids) => { const a = api.previewHide ? [...api.previewHide].join() : '', b = ids.join(); if (a !== b) { api.previewHide = ids.length ? new Set(ids) : null; setTimeout(redraw); } };
    /* the solids with the size v: at once when that is quick, else as soon as the pointer rests; not at all while choosing on a very heavy solid */
    function result(v, must) {
      const l = on(), todo = l.filter((st) => !st.made.has(keyOf(st, v))), cost = todo.reduce((s, st) => s + st.ms, 0);
      clearTimeout(timer);
      if (todo.length && !must && cost > 45) { if (cost < 900) { timer = setTimeout(() => { if (over) return; todo.forEach((st) => make(st, v)); redraw(); }, 70); return last; } hide([]); return (last = null); }
      last = l.map((st) => ({ st, ...make(st, v) })); return last;
    }
    /* chosen edges, the ones under the pointer and the result; with two distances also the face the first one is measured on */
    function show(v, more = [], must = false) {
      const r = v[0] > 0 ? result(v, must) : null, good = r ? r.filter((x) => x.ent && x.st.picks.length) : [], bad = new Set(r ? r.filter((x) => x.error).map((x) => x.st) : []); hide(good.map((x) => x.st.id));
      const lines = (l) => l.flatMap((k) => k.chain.map((it) => it.pts)), chosen = picks(), of = (l, color, wide) => (!l.length ? [] : in3D() ? [{ type: 'hl3d', polys: lines(l), color, wide, dots: false }] : lines(l).map((q) => ({ type: 'pline', pts: q.map((p) => ({ x: p[0], y: p[1] })) })));
      const face = more[0] || (chosen.length && !same(v) ? chosen[chosen.length - 1] : null), out = good.map((x) => ({ ...x.ent, _pvResult: true }));
      if (face && face.face && !same(v) && in3D()) { const m = face.face.skin || (face.face.skin = Kernel.meshOf(face.face.face)); out.push({ type: 'tint3d', v: m.v, t: m.t, color: HOVER, opacity: 0.18 }); }
      return [...out, ...of(chosen.filter((k) => !bad.has(k.st)), PICKED, 2.5), ...of(chosen.filter((k) => bad.has(k.st)), BAD, 3), ...of(more, HOVER, 3.5)];
    }
    const typing = (v) => { const n = typed.get(); return n != null && n > 0 ? T.both(n) : v; };

    /* ---- the size ---- */
    function* size() {
      const pointer = in3D() && picks().length ? picks().flatMap((k) => k.chain.map((it) => it.pts)) : null, one = function* (prompt, now, put) {
        api.preview = () => { const n = typed.get(); return show(put(n > 0 ? n : (pointer && View3D.reach(pointer)) || now)); };
        const n = yield req('distance', prompt, { default: now, hiddenToo: true, noSnap: true, ...(pointer ? { reach: pointer } : {}) }); api.preview = null; if (typeof n !== 'number') return null;
        if (n <= 0) { api.log('The value must be greater than zero.'); return now; } return n;
      };
      const a = yield* one(`${T.ask} <${fmt(v[0])}>`, v[0], (n) => T.put(n, v)); if (a == null) return; v = T.put(a, v);
      if (v.length > 1) { const b = yield* one(`Specify other chamfer distance <${fmt(v[1])}>`, v[1], (n) => [v[0], n]); if (b != null) v = [v[0], b]; }
      T.last = v;
    }
    /* the largest size (in the same proportion) that works on all chosen edges */
    function largest() {
      const l = on(), t0 = performance.now(), fits = (k) => { try { for (const st of l) T.shape(st, v.map((x) => x * k)); return true; } catch (x) { return false; } }; let lo = 0, hi = 1;
      for (let i = 0; i < 14 && performance.now() - t0 < 1200; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
      if (!lo) return null;
      const s = 10 ** (Math.floor(Math.log10(v[0] * lo)) - 2), a = Math.floor(v[0] * lo / s + 1e-6) * s, k = a / v[0]; return a > 0 && fits(k) ? v.map((x) => +(x * k).toPrecision(6)) : null;
    }

    const take = (l) => {      // chosen already: left out again
      hist.push(new Map(on().map((st) => [st, st.picks.slice()]))); const st = l[0].st, has = (k) => st.picks.some((x) => x.chain === k.chain);
      st.picks = l.every(has) ? st.picks.filter((x) => !l.some((k) => k.chain === x.chain)) : [...st.picks, ...l.filter((k) => !has(k))];
    };
    try {
      api.log(`${T.told(v)}`, 'muted');
      for (;;) {
        // choosing the edges
        for (;;) {
          const n = count(); api.preview = (c) => { hot = in3D() ? under() : c ? nearTo([c.x, c.y, 0], true, 12 / W().view.scale) : null; return show(typing(v), pointed(hot)); };
          const r = yield req('point', `${loop ? 'Select an edge of the loop' : 'Select an edge'}${n ? ` (${n} selected)` : ''} or [${loop ? 'Edge' : 'Chain'}/${loop ? 'Chain' : 'Loop'}/${T.size}/Undo]${n ? ' <done>' : ''}`, { options: ['Edge', 'Chain', 'Loop', T.size, 'Undo'], noSnap: true, acceptNumber: true, hiddenToo: true }), o = opt(r);
          if (typeof r === 'number') { if (r > 0) { v = T.last = T.both(r); api.log(T.told(v), 'muted'); } continue; }
          if (o === T.size) { yield* size(); continue; }
          if (o === 'Loop') { loop = true; continue; }
          if (o === 'Edge' || o === 'Chain') { loop = false; if (o === 'Chain') api.log('Edges that run on smoothly into each other are always taken together.', 'muted'); continue; }
          if (o === 'Undo') { const h = hist.pop(); if (!h) { api.log('Nothing to undo.'); continue; } for (const st of sets.values()) if (st) st.picks = h.get(st) || []; continue; }
          if (!isPt(r)) break;
          const h = r.clicked && in3D() ? under() : nearTo([r.x, r.y, r.z || 0], !in3D() && r.z == null, 0);
          if (!h) { api.log('No edge there. Point at an edge of a solid: it lights up when it can be taken.'); continue; }
          if (!loop) { take([pickOf(h.st, h.it, sides(h)[0])]); continue; }
          const l = loopsOf(h); let i = 0;
          while (l.length > 1) { api.preview = () => show(typing(v), l[i]); const k = opt(yield req('keyword', 'Take the edges that are lit? [Accept/Next] <Accept>', { options: ['Accept', 'Next'], default: { option: 'Accept' } })); if (k !== 'Next') { if (!k) i = -1; break; } i = (i + 1) % l.length; }
          if (l.length && i >= 0) take(l[i]);
        }
        if (!count()) return;
        // the result; Enter takes it
        for (;;) {
          const r = result(v, true), bad = r.filter((x) => x.error);
          if (bad.length === r.length) {
            const max = largest(); api.log(max ? `${T.size} ${v.map(fmt).join(' × ')} is too large for the selected edges. The largest that fits is ${max.map(fmt).join(' × ')}.` : `The selected edges cannot be ${T.done} together. Select fewer edges or give a smaller value.`, 'err');
            if (max) v = max; const was = v.join(); yield* size(); if (!max && v.join() === was) break; continue;      // unchanged: back to the edges
          }
          if (bad.length) api.log(`${bad.length} solid(s) cannot be ${T.done} with this value and stay as they are.`, 'err');
          const flip = T.size === 'Distance' && !same(v); api.preview = () => show(typing(v), [], !typed.get());
          const k = yield req('number', `Press Enter to accept the ${T.word} or [${T.size}${flip ? '/Flip' : ''}]`, { options: ['Accept', T.size, ...(flip ? ['Flip'] : [])], default: { option: 'Accept' } }), o = opt(k); api.preview = null;
          if (typeof k === 'number') { if (k > 0) v = T.last = T.both(k); continue; }
          if (o === T.size) { yield* size(); continue; }
          if (o === 'Flip') { for (const st of on()) st.picks = st.picks.map((p) => pickOf(p.st, p.it, p.it.faces.find((f) => f !== p.face) || p.face)); continue; }
          if (o !== 'Accept') return;
          const good = r.filter((x) => x.ent), n = good.reduce((s, x) => s + x.st.picks.reduce((m, p) => m + p.chain.length, 0), 0);
          for (const x of good) api.replace(x.st.id, { ...x.ent, ...S3().keepProps(x.st.e) });
          api.log(`${n} edge(s) ${T.done} ${T.by(v)}.`); return;
        }
      }
    } finally { over = true; clearTimeout(timer); typed.stop(); api.preview = null; api.previewHide = null; }
  }
  /* solids without exact geometry: all sharp edges at once */
  function* meshes(api, T) {
    let v = T.last; const ask = function* (prompt, now) { const n = yield req('distance', prompt, { default: now }); return typeof n === 'number' && n > 0 ? n : now; };
    v = T.put(yield* ask(`${T.ask} <${fmt(v[0])}>`, v[0]), v); if (v.length > 1) v = [v[0], yield* ask(`Specify other chamfer distance <${fmt(v[1])}>`, v[1])]; T.last = v;
    const ids = yield* Commands.selectObjects(api, `Select solids to ${T.word} (solids without exact geometry: all sharp edges)`); if (!ids) return;
    let seg = 8, n = 0; if (T.word === 'fillet') { const s = yield req('number', 'Number of segments <8>', { default: 8 }); if (typeof s === 'number' && s >= 2) seg = Math.round(s); }
    for (const id of ids) {
      const e = api.get(id); if (!S3().isSolid(e)) continue;
      const m = S3().world(e), sharp = CSG3.findSharpEdges(m, 30); if (!sharp.length) { api.log('No sharp edges found on a solid (it may already be smooth).'); continue; }
      const r = T.mesh(m, sharp, v, seg); if (r.t.length) { api.replace(id, { ...S3().solidEnt(r, 'Solid'), ...S3().keepProps(e) }); n++; }
    }
    api.log(`${n} solid(s) ${T.done} ${T.by(v)}.`);
  }
  const command = (T) => function* (api) { yield* (ready() && api.visibleEntities().some((e) => e.type === 'solid' && !e.isMesh && !e.surface && Kernel.hasBrep(e)) ? edges(api, T) : meshes(api, T)); };
  Object.assign(Commands.defs, {
    FILLETEDGE: [command(TOOLS.fillet), 'Rounds edges of solids: single edges with all that run on smoothly from them, or the loop round a face'],
    CHAMFEREDGE: [command(TOOLS.chamfer), 'Bevels edges of solids with one or two distances: single edges or the loop round a face'],
  });
})();
