/* Cadora — Smart Blocks: search & convert, smart replace, smart placement, COUNT, revision clouds.
 * Registers its commands into Commands.defs (loaded before app.js). */
'use strict';

const SmartBlocks = (() => {
  const P = (x, y) => ({ x, y });
  const isPt = (r) => r && typeof r.x === 'number';
  const opt = (r) => (r && r.option) || null;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const R3 = (v) => Math.round(v * 1000) / 1000;
  const k3 = (v) => R3(v).toFixed(3);

  /* ---------- shape signature (rotation/translation invariant) and reference point ---------- */
  function shape(e) {
    switch (e.type) {
      case 'line': return { key: 'L' + k3(Math.hypot(e.x2 - e.x1, e.y2 - e.y1)), ref: P((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2) };
      case 'circle': return { key: 'C' + k3(e.r), ref: P(e.cx, e.cy) };
      case 'arc': { const s = G.arcSpan(e.a1, e.a2); return { key: 'A' + k3(e.r) + '_' + k3(s), ref: G.polar(P(e.cx, e.cy), e.a1 + s / 2, e.r) }; }
      case 'ellipse': return { key: 'E' + k3(e.ra) + '_' + k3(e.rb) + (e.a1 == null ? '' : '_' + k3(Ent.length(e))), ref: P(e.cx, e.cy) };
      case 'pline': case 'spline': {
        const n = e.pts.length, c = e.pts.reduce((a, p) => P(a.x + p.x / n, a.y + p.y / n), P(0, 0));
        return { key: 'P' + n + '_' + k3(Ent.length(e)) + '_' + (e.closed ? 1 : 0), ref: c };
      }
      case 'text': case 'mtext': return { key: 'T' + e.text + '_' + k3(e.h), ref: P(e.x, e.y) };
      case 'insert': return { key: 'I' + e.name + '_' + k3(e.sx == null ? 1 : e.sx), ref: P(e.x, e.y) };
      case 'hatch': { const l = e.loops[0], n = l.length; return { key: 'H' + (e.pattern || '') + '_' + k3(Math.abs(G.polyArea(l))), ref: l.reduce((a, p) => P(a.x + p.x / n, a.y + p.y / n), P(0, 0)) }; }
    }
    return null;
  }
  /* exact world-position fingerprint (order-independent where geometry is) */
  const ptk = (p) => k3(p.x) + ',' + k3(p.y);
  const angk = (a) => k3(G.normAng(a) % (2 * Math.PI));
  function canon(e) {
    switch (e.type) {
      case 'line': return 'L|' + [ptk(P(e.x1, e.y1)), ptk(P(e.x2, e.y2))].sort().join('|');
      case 'circle': return 'C|' + ptk(P(e.cx, e.cy)) + '|' + k3(e.r);
      case 'arc': { const c = P(e.cx, e.cy); return 'A|' + ptk(c) + '|' + k3(e.r) + '|' + ptk(G.polar(c, e.a1, e.r)) + '|' + ptk(G.polar(c, e.a2, e.r)); }
      case 'ellipse': { const c = P(e.cx, e.cy), a = G.polar(c, e.rot || 0, e.ra), b = G.polar(c, (e.rot || 0) + Math.PI, e.ra); return 'E|' + ptk(c) + '|' + k3(e.rb) + '|' + [ptk(a), ptk(b)].sort().join('|') + (e.a1 == null ? '' : '|' + [0, 48, 96].map((i) => ptk(Ent.ellipsePts(e, 96)[i])).join('|')); }
      case 'pline': case 'spline': return e.type[0] + '|' + (e.closed ? 1 : 0) + '|' + e.pts.map(ptk).sort().join('|');
      case 'text': case 'mtext': return 'T|' + ptk(P(e.x, e.y)) + '|' + e.text + '|' + angk(e.rot || 0);
      case 'insert': return 'I|' + e.name + '|' + ptk(P(e.x, e.y)) + '|' + angk(e.rot || 0) + '|' + k3(e.sx == null ? 1 : e.sx);
      case 'hatch': return 'H|' + (e.pattern || '') + '|' + e.loops.map((l) => l.map(ptk).sort().join(';')).join('/');
    }
    return null;
  }
  function placeMatrix(refP0, refA, th) {
    const co = Math.cos(th), si = Math.sin(th);
    return [co, si, -si, co, refA.x - (co * refP0.x - si * refP0.y), refA.y - (si * refP0.x + co * refP0.y)];
  }

  /* ---------- search: find copies of a pattern anywhere in `pool` ---------- */
  function findCopies(pattern, pool) {
    const shapes = pattern.map(shape);
    if (shapes.some((s) => !s)) return { error: 'Only lines, arcs, circles, ellipses, polylines, splines, text, hatches and blocks can be matched.' };
    const patIds = new Set(pattern.map((e) => e.id));
    const byKey = new Map(), byCanon = new Map();
    for (const e of pool) {
      if (patIds.has(e.id)) continue;
      const s = shape(e), c = canon(e);
      if (!s || !c) continue;
      if (!byKey.has(s.key)) byKey.set(s.key, []);
      byKey.get(s.key).push({ e, ref: s.ref });
      if (!byCanon.has(c)) byCanon.set(c, []);
      byCanon.get(c).push(e.id);
    }
    // anchor = rarest shape; reference = farthest from the anchor
    let ai = 0;
    shapes.forEach((s, i) => { if ((byKey.get(s.key) || []).length < (byKey.get(shapes[ai].key) || []).length) ai = i; });
    let ri = -1, d = 0;
    shapes.forEach((s, i) => { const dd = G.dist(s.ref, shapes[ai].ref); if (i !== ai && dd > d + 1e-9) { d = dd; ri = i; } });
    const used = new Set(), groups = [];
    const tryMatch = (refA, th) => {
      const M = placeMatrix(shapes[ai].ref, refA, th);
      const ids = [];
      for (const e of pattern) {
        const c = canon(Ent.transform(e, M));
        const hit = (byCanon.get(c) || []).find((id) => !used.has(id) && !ids.includes(id));
        if (hit == null) return null;
        ids.push(hit);
      }
      return ids;
    };
    for (const A of byKey.get(shapes[ai].key) || []) {
      if (used.has(A.e.id)) continue;
      const thetas = [];
      if (ri < 0) {                                   // single-object pattern: orientation from the object itself
        const e0 = pattern[0];
        if (e0.type === 'line') thetas.push(Math.atan2(A.e.y2 - A.e.y1, A.e.x2 - A.e.x1) - Math.atan2(e0.y2 - e0.y1, e0.x2 - e0.x1));
        else if (e0.type === 'text' || e0.type === 'mtext' || e0.type === 'insert' || e0.type === 'ellipse') thetas.push((A.e.rot || 0) - (e0.rot || 0));
        else thetas.push(0);
      } else {
        const base = G.angle(shapes[ai].ref, shapes[ri].ref);
        for (const Rc of byKey.get(shapes[ri].key) || []) {
          if (Rc.e.id === A.e.id || used.has(Rc.e.id)) continue;
          if (Math.abs(G.dist(A.ref, Rc.ref) - d) > 1e-3 * Math.max(1, d)) continue;
          thetas.push(G.angle(A.ref, Rc.ref) - base);
        }
      }
      for (const th of thetas) {
        const ids = tryMatch(A.ref, th);
        if (ids) { ids.forEach((id) => used.add(id)); groups.push({ ids, at: A.ref, rot: th }); break; }
      }
    }
    return { groups, base: shapes[ai].ref };
  }

  /* ---------- BCONVERT: search & convert ---------- */
  function* BCONVERT(api) {
    const ids = yield req('select', 'Select the objects to search for (or one block reference)');
    if (!ids || !ids.length) return;
    let ents = ids.map((id) => api.get(id));
    let name, base;
    if (ents.length === 1 && ents[0].type === 'insert') {
      // convert loose geometry that looks like this block
      const ins = ents[0], def = api.blocks()[ins.name];
      if (!def) return;
      name = ins.name;
      const M = (() => { const co = Math.cos(ins.rot || 0), si = Math.sin(ins.rot || 0), sx = ins.sx == null ? 1 : ins.sx, sy = ins.sy == null ? 1 : ins.sy; const a = co * sx, b = si * sx, c = -si * sy, d = co * sy; return [a, b, c, d, ins.x - (a * def.base.x + c * def.base.y), ins.y - (b * def.base.x + d * def.base.y)]; })();
      ents = def.ents.filter((k) => k.type !== 'attdef').map((k, i) => ({ ...Ent.transform(k, M), id: -1 - i }));
      base = P(ins.x, ins.y);
      const res = findCopies(ents, api.allEntities().filter((e) => api.editable(e.id)));
      if (res.error) { api.log(res.error); return; }
      const shapeBase = res.base;
      for (const g of res.groups) {
        // insertion point of the copy = base mapped through the same placement
        const M2 = placeMatrix(shapeBase, g.at, g.rot);
        const at = G.ap(M2, base);
        g.ids.forEach((id) => api.remove(id));
        api.add({ type: 'insert', name, x: at.x, y: at.y, sx: ins.sx, sy: ins.sy, rot: G.normAng((ins.rot || 0) + g.rot), layer: ins.layer });
      }
      api.log(res.groups.length ? `${res.groups.length} matching group(s) converted to "${name}".` : 'No matching geometry found.');
      return;
    }
    const res = findCopies(ents, api.allEntities().filter((e) => api.editable(e.id)));
    if (res.error) { api.log(res.error); return; }
    api.log(`${res.groups.length} matching copy(ies) found (including rotated copies).`);
    const blocks = api.blocks();
    let i = 1; while (blocks['SMART_' + i]) i++;
    const raw = yield req('string', `Enter block name <SMART_${i}>`);
    name = (raw && raw.trim()) || 'SMART_' + i;
    if (blocks[name]) { api.log(`Block "${name}" already exists. Choose another name.`); return; }
    base = res.base;
    api.defineBlock(name, { base: P(base.x, base.y), ents: ents.map((e) => { const t = { ...e }; delete t.id; return t; }) });
    const layer = ents[0].layer;
    ents.forEach((e) => api.remove(e.id));
    api.add({ type: 'insert', name, x: base.x, y: base.y, sx: 1, sy: 1, rot: 0, layer });
    for (const g of res.groups) {
      g.ids.forEach((id) => api.remove(id));
      api.add({ type: 'insert', name, x: g.at.x, y: g.at.y, sx: 1, sy: 1, rot: G.normAng(g.rot), layer });
    }
    api.log(`Block "${name}" created and ${res.groups.length + 1} occurrence(s) converted to block references.`);
  }

  /* ---------- BREPLACE: smart replace with similarity suggestions ---------- */
  function blockFeatures(def) {
    let bb = null; const hist = {};
    for (const e of def.ents) {
      hist[e.type] = (hist[e.type] || 0) + 1;
      const b = Ent.bbox(e);
      bb = bb ? { x1: Math.min(bb.x1, b.x1), y1: Math.min(bb.y1, b.y1), x2: Math.max(bb.x2, b.x2), y2: Math.max(bb.y2, b.y2) } : b;
    }
    return { w: bb ? bb.x2 - bb.x1 : 0, h: bb ? bb.y2 - bb.y1 : 0, hist, n: def.ents.length };
  }
  function similarity(nameA, fa, nameB, fb) {
    const toks = (s) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    const ta = toks(nameA), tb = toks(nameB);
    const common = [...ta].filter((t) => tb.has(t)).length;
    const nameScore = common / Math.max(1, Math.max(ta.size, tb.size));
    const ratio = (a, b) => (a <= 1e-9 && b <= 1e-9 ? 1 : Math.min(a, b) / Math.max(a, b, 1e-9));
    const sizeScore = (ratio(fa.w, fb.w) + ratio(fa.h, fb.h)) / 2;
    const keys = new Set([...Object.keys(fa.hist), ...Object.keys(fb.hist)]);
    let dot = 0, na = 0, nb = 0;
    for (const k of keys) { const a = fa.hist[k] || 0, b = fb.hist[k] || 0; dot += a * b; na += a * a; nb += b * b; }
    const histScore = na && nb ? dot / Math.sqrt(na * nb) : 0;
    return 0.4 * nameScore + 0.35 * sizeScore + 0.25 * histScore;
  }
  function suggest(blocks, name) {
    const fa = blockFeatures(blocks[name]);
    return Object.keys(blocks).filter((n) => n !== name && !n.startsWith('*') && !n.includes('|'))
      .map((n) => ({ name: n, score: similarity(name, fa, n, blockFeatures(blocks[n])) }))
      .sort((a, b) => b.score - a.score);
  }
  function* BREPLACE(api) {
    const ids = yield req('select', 'Select block references to replace');
    const ins = (ids || []).map((id) => api.get(id)).filter((e) => e.type === 'insert');
    if (!ins.length) { api.log('Select one or more block references.'); return; }
    const blocks = api.blocks();
    const src = ins[0].name;
    const list = suggest(blocks, src).slice(0, 8);
    if (!list.length) { api.log('There are no other blocks to replace it with. Insert or create more blocks first.'); return; }
    api.log(`Suggested replacements for "${src}": ` + list.map((s, i) => `${i + 1}) ${s.name} (${Math.round(s.score * 100)}%)`).join('   '));
    const r = yield req('string', `Replace with which block <${list[0].name}>`, { options: list.map((s) => s.name) });
    const target = opt(r) || (r && r.trim()) || list[0].name;
    if (!blocks[target]) { api.log(`Block "${target}" not found.`); return; }
    const k = yield req('keyword', `Replace only the selected (${ins.length}) or All "${src}" references? <Selected>`, { options: ['Selected', 'All'], default: { option: 'Selected' } });
    const all = opt(k) === 'All';
    const targets = all ? api.allEntities().filter((e) => e.type === 'insert' && e.name === src && api.editable(e.id)).map((e) => api.get(e.id)) : ins;
    const tags = new Set(blocks[target].ents.filter((e) => e.type === 'attdef').map((a) => a.tag));
    for (const e of targets) {
      const t = { ...e, name: target };
      if (e.attribs) { t.attribs = {}; for (const [kk, v] of Object.entries(e.attribs)) if (tags.has(kk)) t.attribs[kk] = v; }
      api.replace(e.id, t);
    }
    api.log(`${targets.length} block reference(s) replaced with "${target}".`);
  }

  /* ---------- COUNT ---------- */
  function* COUNT(api) {
    const counts = {};
    for (const e of api.allEntities()) if (e.type === 'insert') counts[e.name] = (counts[e.name] || 0) + 1;
    const names = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    if (!names.length) { api.log('There are no block references in this space.'); return; }
    api.log('Block count: ' + names.map((n) => `${n} × ${counts[n]}`).join('   |   '));
    const r = yield req('keyword', 'Select the references of a block? <exit>', { options: names.slice(0, 10) });
    if (opt(r)) {
      api.setSelection(api.allEntities().filter((e) => e.type === 'insert' && e.name === opt(r)).map((e) => e.id));
      api.log(`${counts[opt(r)]} "${opt(r)}" reference(s) selected.`);
    }
  }

  /* ---------- REVCLOUD ---------- */
  function cloudFromPolygon(pts, arc) {
    if (G.polyArea(pts) < 0) pts = pts.slice().reverse();          // counter-clockwise so positive bulges point outward
    const out = [], bul = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], L = G.dist(a, b);
      const n = Math.max(1, Math.round(L / arc));
      for (let k = 0; k < n; k++) { out.push(G.lerp(a, b, k / n)); bul.push(0.55); }
    }
    return { pts: out, bulges: bul };
  }
  function* REVCLOUD(api) {
    let arc = api.S.cloudArc || 10;
    for (;;) {
      const a = yield req('point', `Specify first corner (arc length ${Ent.fmt(arc)})`, { options: ['Arc', 'Object'] });
      if (opt(a) === 'Arc') { const v = yield req('distance', `Specify arc length <${Ent.fmt(arc)}>`, { default: arc }); if (typeof v === 'number' && v > 0) { arc = v; api.S.cloudArc = v; } continue; }
      if (opt(a) === 'Object') {
        const r = yield req('entity', 'Select a closed polyline, circle or ellipse');
        if (!r || !r.id) return;
        const poly = Ent.closedPolygon(api.get(r.id));
        if (!poly) { api.log('Select a closed object.'); return; }
        const c = cloudFromPolygon(poly.length > 64 ? poly.filter((_, i) => i % Math.ceil(poly.length / 64) === 0) : poly, arc);
        api.add({ type: 'pline', closed: true, ...c });
        return;
      }
      if (!isPt(a)) return;
      api.preview = (c) => [{ type: 'pline', closed: true, ...cloudFromPolygon([a, P(c.x, a.y), c, P(a.x, c.y)], arc) }];
      const b = yield req('point', 'Specify opposite corner', { base: a, noOrtho: true });
      if (!isPt(b) || Math.abs(b.x - a.x) < 1e-9 || Math.abs(b.y - a.y) < 1e-9) return;
      api.add({ type: 'pline', closed: true, ...cloudFromPolygon([a, P(b.x, a.y), b, P(a.x, b.y)], arc) });
      return;
    }
  }

  /* ---------- smart placement (used by INSERT) ---------- */
  function nearestSegment(api, p, tol) {
    let best = null;
    for (const e of api.visibleEntities()) {
      if (e.type !== 'line' && e.type !== 'pline') continue;
      for (const pr of Ent.prims(e)) {
        if (pr.k !== 'seg') continue;
        const q = G.closestOnSeg(p, pr.a, pr.b), d = G.dist(p, q);
        if (d < tol && (!best || d < best.d)) best = { d, q, a: pr.a, b: pr.b, ang: G.angle(pr.a, pr.b) };
      }
    }
    return best;
  }
  /* learn how this block usually sits on lines (rotation relative to the line, offset across it) */
  function learned(api, name) {
    const stats = [];
    for (const e of api.allEntities()) {
      if (e.type !== 'insert' || e.name !== name) continue;
      const s = nearestSegment(api, P(e.x, e.y), 1e-3 + Math.max(1, Ent.bbox(e).x2 - Ent.bbox(e).x1) * 0.25);
      if (s) {
        let rel = G.normAng((e.rot || 0) - s.ang);
        const side = G.cross(G.sub(s.b, s.a), G.sub(P(e.x, e.y), s.a)) >= 0 ? 1 : -1;
        stats.push({ rel, off: s.d * side });
      }
    }
    if (!stats.length) return null;
    stats.sort((a, b) => a.rel - b.rel);
    return stats[Math.floor(stats.length / 2)];
  }
  function place(api, name, c, rot) {
    const tol = api.pxToWorld ? api.pxToWorld(25) : 0;
    if (!tol) return null;
    const s = nearestSegment(api, c, tol);
    if (!s) return null;
    const L = learned(api, name);
    const n = G.perp(G.norm(G.sub(s.b, s.a)));
    const side = G.cross(G.sub(s.b, s.a), G.sub(c, s.a)) >= 0 ? 1 : -1;
    const off = L ? Math.abs(L.off) * side : 0;
    const relRot = L ? L.rel : (side > 0 ? 0 : Math.PI);
    return { x: s.q.x + n.x * off, y: s.q.y + n.y * off, rot: s.ang + relRot + (rot || 0), learned: !!L };
  }

  /* ---------- register ---------- */
  Object.assign(Commands.defs, {
    BCONVERT: [BCONVERT, 'Smart Blocks: find repeated geometry (also rotated) and convert it to blocks'],
    BREPLACE: [BREPLACE, 'Smart Blocks: replace block references with suggested similar blocks'],
    COUNT: [COUNT, 'Count block references and select them'],
    REVCLOUD: [REVCLOUD, 'Revision cloud (rectangle or around an object)'],
  });
  Object.assign(Commands.aliases, { BSEARCH: 'BCONVERT', SMARTCONVERT: 'BCONVERT', BRE: 'BREPLACE', SMARTREPLACE: 'BREPLACE', RC: 'REVCLOUD', REV: 'REVCLOUD' });
  return { findCopies, suggest, place, cloudFromPolygon, shape, canon };
})();
