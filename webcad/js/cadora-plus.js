/* Cadora — more AutoCAD commands: points, DIVIDE/MEASURE, DONUT, BOUNDARY, text tools, FIND, LIST, quick
 * dimensions, GD&T TOLERANCE, layer tools, RENAME, WBLOCK, ATTSYNC, named VIEWs, 3DARRAY and utilities. */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const sel = function* (api, prompt) { return yield* Commands.selectObjects(api, prompt); };
  const startTime = Date.now();

  /* ---------------- points along objects ---------------- */
  const CURVES = new Set(['line', 'arc', 'circle', 'pline', 'spline', 'ellipse']);
  function polylineOf(e) {   // dense polyline of a curve, in drawing order
    const out = [];
    for (const pr of Ent.prims(e)) for (const pl of Ent.tessAll(pr)) for (const q of pl) if (!out.length || G.dist(out[out.length - 1], q) > 1e-12) out.push(P(q.x, q.y));
    return out;
  }
  /* point and tangent angle at distance d from the start */
  function atDist(e, d) {
    if (e.type === 'line') { const a = P(e.x1, e.y1), b = P(e.x2, e.y2), L = G.dist(a, b); return { p: G.lerp(a, b, d / L), ang: G.angle(a, b) }; }
    if (e.type === 'circle' || e.type === 'arc') { const a0 = e.type === 'arc' ? e.a1 : 0, t = a0 + d / e.r; return { p: G.polar(P(e.cx, e.cy), t, e.r), ang: t + Math.PI / 2 }; }
    const pts = polylineOf(e);
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const s = G.dist(pts[i], pts[i + 1]);
      if (acc + s >= d - 1e-12) return { p: G.lerp(pts[i], pts[i + 1], s ? (d - acc) / s : 0), ang: G.angle(pts[i], pts[i + 1]) };
      acc += s;
    }
    const n = pts.length; return { p: pts[n - 1], ang: n > 1 ? G.angle(pts[n - 2], pts[n - 1]) : 0 };
  }
  const isClosed = (e) => e.type === 'circle' || (e.type === 'ellipse' && !(e.a1 != null && Math.abs(G.arcSpan(e.a1, e.a2) - G.TAU) > 1e-6)) || (e.closed && (e.type === 'pline' || e.type === 'spline'));
  function* placeAlong(api, e, dists) {
    const k = yield req('keyword', 'Place [Points/Block] <Points>', { options: ['Points', 'Block'], default: { option: 'Points' } });
    if (opt(k) === 'Block') {
      const names = Object.keys(api.blocks()).filter((n) => !n.startsWith('*'));
      if (!names.length) { api.log('There are no blocks in this drawing.'); return 0; }
      const r = yield req('string', `Enter name of block to insert <${names[0]}>`, { default: '' });
      const nm = names.find((n) => n.toUpperCase() === String(r || names[0]).trim().toUpperCase());
      if (!nm) { api.log('Block not found.'); return 0; }
      const al = yield req('keyword', 'Align block with object? [Yes/No] <Yes>', { options: ['Yes', 'No'], default: { option: 'Yes' } });
      for (const d of dists) { const { p, ang } = atDist(e, d); api.add({ type: 'insert', name: nm, x: p.x, y: p.y, sx: 1, sy: 1, rot: opt(al) === 'No' ? 0 : ang, layer: api.currentLayer() }); }
      return dists.length;
    }
    for (const d of dists) { const { p } = atDist(e, d); api.add({ type: 'point', x: p.x, y: p.y }); }
    if (!(api.S.pdmode != null)) api.log('Points show as small crosses. Change their look with DDPTYPE.', 'muted');
    return dists.length;
  }
  function* pickCurve(api, prompt) {
    for (;;) {
      const r = yield req('entity', prompt); if (!r || !r.id) return null;
      const e = api.get(r.id);
      if (e && CURVES.has(e.type)) return e;
      api.log('Select a line, arc, circle, polyline, spline or ellipse.');
    }
  }
  function* DIVIDE(api) {
    const e = yield* pickCurve(api, 'Select object to divide'); if (!e) return;
    const n = yield req('number', 'Enter the number of segments');
    if (typeof n !== 'number' || n < 2 || n > 32767) { api.log('Enter a number from 2 to 32767.'); return; }
    const N = Math.round(n), L = Ent.length(e);
    const dists = Array.from({ length: isClosed(e) ? N : N - 1 }, (_, i) => L * (isClosed(e) ? i : i + 1) / N);
    const c = yield* placeAlong(api, e, dists);
    if (c) api.log(`${c} marker(s) placed: ${N} equal segments of ${f(L / N)}.`);
  }
  function* MEASURE(api) {
    const e = yield* pickCurve(api, 'Select object to measure'); if (!e) return;
    const d = yield req('distance', 'Specify length of segment');
    if (typeof d !== 'number' || d <= 0) return;
    const L = Ent.length(e), dists = [];
    for (let s = d; s < L - 1e-9; s += d) dists.push(s);
    if (!dists.length) { api.log('The object is shorter than that length.'); return; }
    const c = yield* placeAlong(api, e, dists);
    if (c) api.log(`${c} marker(s) placed every ${f(d)}.`);
  }
  function* POINT(api) {
    for (;;) {
      const p = yield req('point', 'Specify a point <exit>'); if (!isPt(p)) return;
      api.add({ type: 'point', x: p.x, y: p.y });
    }
  }
  function* DDPTYPE(api) {
    const modes = { Dot: 0, Plus: 2, Cross: 3, Circle: 32, CirclePlus: 34, CircleCross: 35 };
    const cur = Object.keys(modes).find((k) => modes[k] === (api.S.pdmode ?? 3)) || 'Cross';
    const k = yield req('keyword', `Point style [${Object.keys(modes).join('/')}] <${cur}>`, { options: Object.keys(modes), default: { option: cur } });
    if (opt(k)) api.S.pdmode = modes[opt(k)];
    const s = yield req('distance', `Point size in drawing units <${f(api.S.pdsize || 2)}>`, { default: api.S.pdsize || 2 });
    if (typeof s === 'number' && s > 0) api.S.pdsize = s;
    api.markDirty(); W().refreshAll();
    api.log(`Point style ${opt(k) || cur}, size ${f(api.S.pdsize || 2)}.`);
  }

  /* ---------------- DONUT, BOUNDARY, BLEND ---------------- */
  function* DONUT(api) {
    const di = yield req('distance', `Specify inside diameter of donut <${f(api.S.donutIn ?? 0.5)}>`, { default: api.S.donutIn ?? 0.5 }); if (typeof di !== 'number' || di < 0) return;
    const doo = yield req('distance', `Specify outside diameter of donut <${f(api.S.donutOut ?? 1)}>`, { default: api.S.donutOut ?? 1 }); if (typeof doo !== 'number' || doo <= di) { api.log('The outside diameter must be larger.'); return; }
    api.S.donutIn = di; api.S.donutOut = doo;
    const ring = (c, r) => Array.from({ length: 96 }, (_, i) => G.polar(c, i * G.TAU / 96, r));
    const mk = (c) => ({ type: 'hatch', pattern: 'SOLID', loops: di > 0 ? [ring(c, doo / 2), ring(c, di / 2)] : [ring(c, doo / 2)] });
    for (;;) {
      api.preview = (c) => [mk(c)];
      const p = yield req('point', 'Specify center of donut <exit>'); if (!isPt(p)) return;
      api.add(mk(p));
    }
  }
  function* BOUNDARY(api) {
    let n = 0;
    for (;;) {
      const p = yield req('point', 'Pick internal point <done>', { noSnap: true }); if (!isPt(p)) break;
      const res = Commands.findBoundary(api, p);
      if (!res || res.error) { api.log(res && res.error ? res.error : 'No closed boundary there.'); continue; }
      for (const loop of res.loops) { api.add({ type: 'pline', closed: true, pts: loop.map((q) => P(q.x, q.y)) }); n++; }
    }
    if (n) api.log(`BOUNDARY created ${n} polyline(s).`);
  }
  function ends(e) {
    if (e.type === 'line') return [P(e.x1, e.y1), P(e.x2, e.y2)];
    if (e.type === 'arc') return [G.polar(P(e.cx, e.cy), e.a1, e.r), G.polar(P(e.cx, e.cy), e.a2, e.r)];
    const pts = polylineOf(e); return [pts[0], pts[pts.length - 1]];
  }
  function endTangent(e, atStart) {   // direction leaving the curve at that end
    const L = Ent.length(e), d = Math.min(L * 0.01, 1e-3 * Math.max(1, L));
    const a = atDist(e, atStart ? 0 : L).p, b = atDist(e, atStart ? d : L - d).p;
    return G.norm(G.sub(a, b));
  }
  function* BLEND(api) {
    const r1 = yield req('entity', 'Select first object near the end to blend'); if (!r1 || !r1.id) return;
    const r2 = yield req('entity', 'Select second object near the end to blend'); if (!r2 || !r2.id) return;
    const e1 = api.get(r1.id), e2 = api.get(r2.id);
    if (![e1, e2].every((e) => ['line', 'arc', 'pline', 'spline'].includes(e.type) && !isClosed(e))) { api.log('Select open lines, arcs, polylines or splines.'); return; }
    const [a1, b1] = ends(e1), [a2, b2] = ends(e2);
    const s1 = G.dist(r1.pt, a1) < G.dist(r1.pt, b1), s2 = G.dist(r2.pt, a2) < G.dist(r2.pt, b2);
    const p0 = s1 ? a1 : b1, p3 = s2 ? a2 : b2, t0 = endTangent(e1, s1), t3 = endTangent(e2, s2), k = G.dist(p0, p3) / 3;
    const c1 = G.add(p0, G.mul(t0, k)), c2 = G.add(p3, G.mul(t3, k));
    const pts = Array.from({ length: 7 }, (_, i) => { const t = i / 6, u = 1 - t; return P(u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x, u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y); });
    api.add({ type: 'spline', pts, closed: false, layer: e1.layer });
    api.log('Blend spline created.');
  }
  function* REVERSE(api) {
    const ids = yield* sel(api, 'Select lines, polylines or splines to reverse'); if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id), t = Ent.clone(e);
      if (e.type === 'line') Object.assign(t, { x1: e.x2, y1: e.y2, x2: e.x1, y2: e.y1 });
      else if (e.type === 'spline') t.pts = e.pts.slice().reverse();
      else if (e.type === 'pline') {
        const m = e.pts.length, b = e.bulges || [];
        t.pts = e.pts.slice().reverse();
        if (b.length) t.bulges = t.pts.map((_, i) => { const src = e.closed ? (m - 2 - i + m) % m : m - 2 - i; return src >= 0 ? -(b[src] || 0) : 0; });
      } else continue;
      api.replace(id, t); n++;
    }
    api.log(`${n} object(s) reversed.`);
  }

  /* ---------------- properties ---------------- */
  function* CHPROP(api) {
    const ids = yield* sel(api, 'Select objects'); if (!ids) return;
    for (;;) {
      const k = yield req('keyword', 'Enter property to change [Color/LAyer/LType/LWeight] <done>', { options: ['Color', 'LAyer', 'LType', 'LWeight'], default: null });
      const o = opt(k); if (!o) return;
      const v = yield req('string', o === 'Color' ? 'New color (1-255 or BYLAYER)' : o === 'LAyer' ? 'New layer name' : o === 'LType' ? 'New linetype (CONTINUOUS, HIDDEN, CENTER… or BYLAYER)' : 'New lineweight in mm (or BYLAYER)', { default: '' });
      const s = String(v || '').trim(); if (!s) continue;
      const by = /^bylayer$/i.test(s);
      if (o === 'LAyer' && !api.layerExists(s)) { api.log(`Layer "${s}" not found.`); continue; }
      if (o === 'LType' && !by && !LINETYPES[s.toUpperCase()]) { api.log(`Linetype "${s}" not found.`); continue; }
      for (const id of ids) {
        const t = api.get(id);
        if (o === 'Color') { if (by) delete t.color; else { const c = parseInt(s, 10); if (!(c >= 1 && c <= 255)) { api.log('Enter 1-255 or BYLAYER.'); break; } t.color = c; } }
        if (o === 'LAyer') t.layer = s;
        if (o === 'LType') { if (by) delete t.lt; else t.lt = s.toUpperCase(); }
        if (o === 'LWeight') { if (by) delete t.lw; else { const w = parseFloat(s); if (!(w >= 0)) { api.log('Enter a lineweight in mm.'); break; } t.lw = w; } }
        api.replace(id, t);
      }
      api.log(`${o} changed on ${ids.length} object(s).`);
    }
  }
  function* currentProp(api, label, key, check) {
    const cur = W().doc[key];
    const v = yield req('string', `Enter new ${label} <${cur == null ? 'BYLAYER' : cur}>`, { default: '' });
    const s = String(v || '').trim(); if (!s) return;
    if (/^bylayer$/i.test(s)) { delete W().doc[key]; api.markDirty(); api.log(`Current ${label}: BYLAYER`); return; }
    const val = check(s); if (val == null) { api.log(`Invalid ${label}.`); return; }
    W().doc[key] = val; api.markDirty(); W().refreshAll(); api.log(`Current ${label}: ${val}`);
  }

  /* ---------------- text ---------------- */
  const isText = (e) => e && (e.type === 'text' || e.type === 'mtext');
  function* SCALETEXT(api) {
    const ids = (yield* sel(api, 'Select text objects')) || [];
    const ts = ids.filter((id) => isText(api.get(id))); if (!ts.length) { api.log('No text selected.'); return; }
    const h = yield req('distance', 'Specify new height or [Scale factor]', { options: ['Scale factor'] });
    let fn;
    if (opt(h)) { const s = yield req('number', 'Specify scale factor'); if (typeof s !== 'number' || s <= 0) return; fn = (x) => x * s; }
    else { if (typeof h !== 'number' || h <= 0) return; fn = () => h; }
    ts.forEach((id) => { const t = api.get(id); t.h = fn(t.h); api.replace(id, t); });
    api.log(`${ts.length} text object(s) scaled.`);
  }
  function* JUSTIFYTEXT(api) {
    const ids = (yield* sel(api, 'Select text objects')) || [];
    const ts = ids.filter((id) => isText(api.get(id))); if (!ts.length) { api.log('No text selected.'); return; }
    const k = yield req('keyword', 'Enter a justification [Left/Center/Right] <Left>', { options: ['Left', 'Center', 'Right'], default: { option: 'Left' } });
    const al = String(opt(k) || 'Left').toLowerCase();
    for (const id of ts) {
      const t = api.get(id), b = Ent.bbox(t);
      if (t.type === 'text' && !t.rot) t.x = al === 'left' ? b.x1 : al === 'right' ? b.x2 : (b.x1 + b.x2) / 2;   // keep the text where it is
      t.align = al; api.replace(id, t);
    }
    api.log(`${ts.length} text object(s) justified ${al}.`);
  }
  function* TEXTEDIT(api) {
    for (;;) {
      const r = yield req('entity', 'Select a text, dimension or attribute definition <exit>'); if (!r || !r.id) return;
      const e = api.get(r.id);
      const fmtTxt = (s) => String(s).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±');
      if (isText(e)) { const v = yield req('string', `New text <${e.text}>`, { default: '' }); if (typeof v === 'string' && v.length) { e.text = fmtTxt(v); api.replace(e.id, e); } }
      else if (e.type === 'dim') {
        const v = yield req('string', `New dimension text, <> = measured value <${e.text || '<>'}>`, { default: '' });
        if (typeof v === 'string' && v.length) {
          const fmt = fmtTxt(v);
          const U = typeof window !== 'undefined' && window.WebCADUpdates;
          const nv = (api.S.dimDrive || api.S.autoDim) && U && U.parseDimNumericValue ? U.parseDimNumericValue(e, fmt) : null;
          if (nv != null && U.driveDimChange && api.visibleEntities) {
            const list = api.visibleEntities();
            const origMap = new Map(list.map((x) => [x.id, x]));
            e.text = '';
            if (U.driveDimChange(list, e, nv)) {
              for (const x of list) {
                if (x && x.id != null && x.id !== e.id && origMap.get(x.id) !== x) api.replace(x.id, x);
              }
              api.replace(e.id, e);
              continue;
            }
          }
          e.text = v === '<>' ? '' : fmt;
          api.replace(e.id, e);
        }
      }
      else if (e.type === 'attdef') { const v = yield req('string', `New tag <${e.tag}>`, { default: '' }); if (typeof v === 'string' && v.trim()) { e.tag = v.trim().toUpperCase(); api.replace(e.id, e); } }
      else api.log('That object has no text to edit.');
    }
  }
  function* TXT2MTXT(api) {
    const ids = (yield* sel(api, 'Select single-line text objects')) || [];
    const ts = ids.map((id) => api.get(id)).filter((e) => e && e.type === 'text');
    if (!ts.length) { api.log('No single-line text selected.'); return; }
    ts.sort((a, b) => b.y - a.y || a.x - b.x);
    const boxes = ts.map((t) => Ent.bbox(t)), x = boxes.reduce((a, b) => Math.min(a, b.x1), Infinity), top = boxes.reduce((a, b) => Math.max(a, b.y2), -Infinity), w = boxes.reduce((a, b) => Math.max(a, b.x2), -Infinity) - x;
    ts.forEach((t) => api.remove(t.id));
    api.add({ type: 'mtext', x, y: top, w: w * 1.05, h: ts[0].h, text: ts.map((t) => t.text).join('\n'), align: 'left', layer: ts[0].layer });
    api.log(`${ts.length} text line(s) combined into one multiline text.`);
  }
  function* TCOUNT(api) {
    const ids = (yield* sel(api, 'Select text objects to number')) || [];
    const ts = ids.map((id) => api.get(id)).filter((e) => e && isText(e));
    if (!ts.length) { api.log('No text objects selected.'); return; }
    const order = opt(yield req('keyword', 'Sort selected objects by [X/Y/Select-order] <Select-order>', { options: ['X', 'Y', 'Select-order'], default: { option: 'Select-order' } })) || 'Select-order';
    if (order === 'X') ts.sort((a, b) => a.x - b.x || b.y - a.y);
    else if (order === 'Y') ts.sort((a, b) => b.y - a.y || a.x - b.x);
    const siRaw = String((yield req('string', 'Specify starting number and increment (Start,increment) <1,1>', { default: '1,1' })) || '1,1').trim();
    const parts = siRaw.split(',').map((s) => parseFloat(s.trim()));
    const start = Number.isFinite(parts[0]) ? parts[0] : 1;
    const inc = parts.length > 1 && Number.isFinite(parts[1]) ? parts[1] : 1;
    const mode = opt(yield req('keyword', 'Placement of numbers in text [Overwrite/Prefix/Suffix/Find&replace] <Prefix>', { options: ['Overwrite', 'Prefix', 'Suffix', 'Find&replace'], default: { option: 'Prefix' } })) || 'Prefix';
    let search = '';
    if (mode === 'Find&replace') {
      search = String((yield req('string', 'Enter search string')) || '');
      if (!search) { api.log('Search string cannot be empty.'); return; }
    }
    ts.forEach((e, i) => {
      const t = Ent.clone(e);
      const numStr = String(start + i * inc);
      const cur = String(t.text || '');
      if (mode === 'Overwrite') t.text = numStr;
      else if (mode === 'Suffix') t.text = cur + numStr;
      else if (mode === 'Find&replace') t.text = cur.split(search).join(numStr);
      else t.text = numStr + cur;
      api.replace(t.id, t);
    });
    api.log(`${ts.length} text object(s) numbered.`);
  }
  function* TORIENT(api) {
    const ids = (yield* sel(api, 'Select text or attribute objects')) || [];
    const ts = ids.map((id) => api.get(id)).filter((e) => e && (isText(e) || e.type === 'attdef'));
    if (!ts.length) { api.log('No text objects selected.'); return; }
    const ans = String((yield req('string', 'New absolute rotation (degrees) or press Enter for Most readable <Most readable>', { default: 'Most readable' })) || 'Most readable').trim();
    const isAuto = !ans || /^m/i.test(ans);
    let fixedRot = null;
    if (!isAuto) {
      const deg = parseFloat(ans);
      if (!Number.isFinite(deg)) { api.log('Invalid rotation angle.'); return; }
      fixedRot = G.rad(deg);
    }
    ts.forEach((e) => {
      const t = Ent.clone(e);
      t.rot = fixedRot != null ? fixedRot : Ent.readable(t.rot || 0);
      api.replace(t.id, t);
    });
    api.log(`${ts.length} text object(s) oriented.`);
  }
  function* MLEADER(api) {
    const mlName = (api.S && api.S.mleaderStyle) || 'Standard', mls = ((window.WebCAD && window.WebCAD.doc && window.WebCAD.doc.mleaderStyles) || {})[mlName];
    const h = mls ? mls.h : ((api.S && api.S.textHeight) || 2.5);
    const first = yield req('point', 'Specify leader arrowhead location or [Content first]', { options: ['Content first'] });
    const pts = [];
    let text = '';
    if (opt(first) === 'Content first') {
      const tp = yield req('point', 'Specify text location');
      if (!isPt(tp)) return;
      const s = yield req('mtext', 'Type the multileader text. Ctrl+Enter to finish', { at: tp, w: 0, h, align: 'left' });
      text = (s || '').replace(/\s+$/, '');
      const head = yield req('point', 'Specify leader arrowhead location', { base: tp });
      if (!isPt(head)) return;
      pts.push(head, tp);
    } else {
      if (!isPt(first)) return;
      pts.push(first);
      for (;;) {
        api.preview = (c) => [{ type: 'leader', pts: [...pts, c], h, landingDist: h * 1.5 }];
        const nxt = yield req('point', pts.length < 2 ? 'Specify leader landing location' : 'Specify next point <text>', { base: pts[pts.length - 1] });
        if (!isPt(nxt)) break;
        pts.push(nxt);
        if (pts.length >= 4) break;
      }
      if (pts.length < 2) return;
      api.preview = () => [{ type: 'leader', pts, h, landingDist: h * 1.5 }];
      const last = pts[pts.length - 1], dir = last.x >= pts[pts.length - 2].x ? 1 : -1;
      const s = yield req('mtext', 'Type the multileader text. Ctrl+Enter to finish', { at: P(last.x + dir * h * 1.9, last.y + h * 0.5), w: 0, h, align: dir > 0 ? 'left' : 'right' });
      text = (s || '').replace(/\s+$/, '');
    }
    api.preview = null;
    api.add({ type: 'leader', pts, text, h, landingDist: mls ? mls.ld : h * 1.5, ...(mls ? { mlstyle: mlName } : {}) });
  }
  function* clipEntityCmd(api, kind, noun) {
    const ids = (yield* sel(api, `Select ${noun} to clip`)) || [];
    const targets = ids.map((id) => api.get(id)).filter((e) => e && e.type === kind);
    if (!targets.length) { api.log(`No ${noun} selected.`); return; }
    const mode = opt(yield req('keyword', 'Enter clipping option [ON/OFF/Delete/New boundary] <New boundary>', { options: ['ON', 'OFF', 'Delete', 'New boundary'], default: { option: 'New boundary' } })) || 'New boundary';
    if (mode === 'Delete') {
      targets.forEach((e) => { const t = Ent.clone(e); delete t.clip; api.replace(t.id, t); });
      api.log(`Clipping boundary deleted from ${targets.length} ${noun}(s).`);
      return;
    }
    if (mode === 'ON' || mode === 'OFF') {
      let n = 0;
      targets.forEach((e) => { if (e.clip) { const t = Ent.clone(e); t.clip.off = mode === 'OFF'; api.replace(t.id, t); n++; } });
      api.log(n ? `Clipping ${mode} for ${n} ${noun}(s).` : `Selected ${noun}(s) have no clipping boundary.`);
      return;
    }
    const a = yield req('point', 'Specify first corner of clipping boundary'); if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'pline', closed: true, pts: [P(a.x, a.y), P(c.x, a.y), P(c.x, c.y), P(a.x, c.y)] }];
    const b = yield req('point', 'Specify opposite corner', { base: a });
    api.preview = null;
    if (!isPt(b)) return;
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
    if (x2 - x1 < 1e-9 || y2 - y1 < 1e-9) { api.log('Clipping rectangle cannot have zero area.'); return; }
    const pts = [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)];
    targets.forEach((e) => { const t = Ent.clone(e); t.clip = { pts: pts.map((q) => P(q.x, q.y)), off: false }; api.replace(t.id, t); });
    api.log(`Clipped ${targets.length} ${noun}(s).`);
  }
  function* CLIP(api) {
    const ids = (yield* sel(api, 'Select object to clip (block, xref or image)')) || [];
    const es = ids.map((id) => api.get(id)).filter(Boolean);
    const img = es.filter((e) => e.type === 'image'), blk = es.filter((e) => e.type === 'insert');
    if (!img.length && !blk.length) { api.log('CLIP works on blocks, xrefs and images.'); return; }
    const noun = img.length ? 'image' : 'block/xref';
    const targets = img.length ? img : blk;
    const mode = opt(yield req('keyword', 'Enter clipping option [ON/OFF/Delete/New boundary] <New boundary>', { options: ['ON', 'OFF', 'Delete', 'New boundary'], default: { option: 'New boundary' } })) || 'New boundary';
    if (mode === 'Delete') { targets.forEach((e) => { const t = Ent.clone(e); delete t.clip; api.replace(t.id, t); }); api.log(`Clipping boundary deleted from ${targets.length} ${noun}(s).`); return; }
    if (mode === 'ON' || mode === 'OFF') { let n = 0; targets.forEach((e) => { if (e.clip) { const t = Ent.clone(e); t.clip.off = mode === 'OFF'; api.replace(t.id, t); n++; } }); api.log(n ? `Clipping ${mode} for ${n} ${noun}(s).` : `Selected ${noun}(s) have no clipping boundary.`); return; }
    const a = yield req('point', 'Specify first corner of clipping boundary'); if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'pline', closed: true, pts: [P(a.x, a.y), P(c.x, a.y), P(c.x, c.y), P(a.x, c.y)] }];
    const b = yield req('point', 'Specify opposite corner', { base: a });
    api.preview = null;
    if (!isPt(b)) return;
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
    if (x2 - x1 < 1e-9 || y2 - y1 < 1e-9) { api.log('Clipping rectangle cannot have zero area.'); return; }
    const pts = [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)];
    targets.forEach((e) => { const t = Ent.clone(e); t.clip = { pts: pts.map((q) => P(q.x, q.y)), off: false }; api.replace(t.id, t); });
    api.log(`Clipped ${targets.length} ${noun}(s).`);
  }
  function* XCLIP(api) { yield* clipEntityCmd(api, 'insert', 'block/xref'); }
  function* IMAGECLIP(api) { yield* clipEntityCmd(api, 'image', 'image'); }
  function* BURST(api) {
    const ids = (yield* sel(api, 'Select block references to burst')) || [];
    const ins = ids.map((id) => api.get(id)).filter((e) => e && e.type === 'insert');
    if (!ins.length) { api.log('No block references selected.'); return; }
    let count = 0;
    for (const e of ins) {
      const parts = Ent.explode(e);
      if (!parts) continue;
      api.remove(e.id);
      parts.forEach((p) => api.add(p));
      count++;
    }
    api.log(`Burst ${count} block reference(s).`);
  }
  function flattenNested(e, depth = 0) {
    if (depth > 8) return [];
    if (e.type !== 'insert') return [e];
    const out = [];
    for (const k of Ent.children(e)) out.push(...flattenNested(k, depth + 1));
    return out;
  }
  function* NCOPY(api) {
    for (;;) {
      const r = yield req('entity', 'Select nested object to copy <exit>');
      if (!r || !r.id) return;
      const e = api.get(r.id);
      if (!e) return;
      let picked = null;
      if (e.type === 'insert') {
        const flat = flattenNested(e);
        let bd = Infinity;
        for (const c of flat) {
          const d = Ent.hitDist(c, r.pt || P(e.x, e.y));
          if (d < bd) { bd = d; picked = c; }
        }
      } else picked = e;
      if (!picked) { api.log('No nested object found there.'); continue; }
      const clone = Ent.clone(picked); delete clone.id;
      const base = yield req('point', 'Specify base point', { default: r.pt || P(0, 0) });
      if (!isPt(base)) return;
      api.preview = (c) => [Ent.transform(clone, G.mTranslate(c.x - base.x, c.y - base.y))];
      const dest = yield req('point', 'Specify second point', { base });
      api.preview = null;
      if (!isPt(dest)) return;
      api.add(Ent.transform(clone, G.mTranslate(dest.x - base.x, dest.y - base.y)));
      api.log('Nested object copied.');
    }
  }
  function* DIMBREAK(api) {
    const r = yield req('entity', 'Select dimension to add or remove break');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'dim') { api.log('Select a dimension object.'); return; }
    const mode = opt(yield req('keyword', 'Enter break option [Auto/Manual/Remove] <Auto>', { options: ['Auto', 'Manual', 'Remove'], default: { option: 'Auto' } })) || 'Auto';
    const t = Ent.clone(e);
    if (mode === 'Remove') {
      delete t.breaks;
      api.replace(e.id, t);
      api.log('Dimension breaks removed.');
      return;
    }
    if (mode === 'Manual') {
      const a = yield req('point', 'Specify first break point'); if (!isPt(a)) return;
      const b = yield req('point', 'Specify second break point', { base: a }); if (!isPt(b)) return;
      t.breaks = [...(t.breaks || []), { a: P(a.x, a.y), b: P(b.x, b.y) }];
      api.replace(e.id, t);
      api.log('Manual dimension break added.');
      return;
    }
    const dimSegs = Ent.prims(e).filter((pr) => pr.k === 'seg');
    const gap = Math.max(0.5, ((Ent.dimStyleOf(e).txt || 2.5) * 0.6));
    const found = [];
    const nearEnd = (pt, seg) => G.dist(pt, seg.a) < 1e-4 || G.dist(pt, seg.b) < 1e-4;
    for (const other of api.allEntities()) {
      if (other.id === e.id) continue;
      if (other.type === 'hatch') continue;
      const oPrims = Ent.prims(other).filter((pr) => pr.k === 'seg' || pr.k === 'circ' || pr.k === 'arc');
      for (const ds of dimSegs) {
        for (const op of oPrims) {
          for (const pt of Ent.primInts(ds, op)) {
            if (nearEnd(pt, ds)) continue;
            if (!found.some((f) => G.dist(f, pt) < 1e-4)) found.push({ x: pt.x, y: pt.y, r: gap });
          }
        }
      }
    }
    if (!found.length) { api.log('No intersecting objects found for dimension break.'); return; }
    t.breaks = found;
    api.replace(e.id, t);
    api.log(`Added ${found.length} dimension break(s).`);
  }
  function* FIND(api) {
    const fnd = yield req('string', 'Find what'); const what = String(fnd || ''); if (!what) return;
    const rep = yield req('string', 'Replace with <leave unchanged: only find>', { default: '' });
    const k = yield req('keyword', 'Match case? [Yes/No] <No>', { options: ['Yes', 'No'], default: { option: 'No' } });
    const doRep = typeof rep === 'string' && rep.length > 0, cs = opt(k) === 'Yes';
    const rx = new RegExp(what.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs ? 'g' : 'gi');
    const found = []; let count = 0;
    const sub = (s) => { if (typeof s !== 'string') return s; const m = s.match(rx); if (!m) return s; count += m.length; return doRep ? s.replace(rx, rep) : s; };
    for (const e of api.allEntities()) {
      const t = Ent.clone(e), before = count;
      if (t.text != null) t.text = sub(t.text);
      if (t.def != null) t.def = sub(t.def);
      if (t.attribs) for (const key of Object.keys(t.attribs)) t.attribs[key] = sub(t.attribs[key]);
      if (t.cells) t.cells = t.cells.map((row) => (row || []).map(sub));
      if (count > before) { found.push(e.id); if (doRep) api.replace(e.id, t); }
    }
    api.setSelection(doRep ? [] : found);
    api.log(count ? `${count} match(es) in ${found.length} object(s)${doRep ? ` replaced with "${rep}"` : ' (selected)'}.` : `"${what}" not found.`);
  }

  /* ---------------- inquiry ---------------- */
  function describe(e) {
    const L = [`${e.type.toUpperCase()}${e.kind ? ' (' + e.kind + ')' : ''}   Layer: "${e.layer || '0'}"   Color: ${e.color == null ? 'BYLAYER' : e.color}   Linetype: ${e.lt || 'BYLAYER'}`];
    if (e.type === 'line') L.push(`  from ${f(e.x1)},${f(e.y1)} to ${f(e.x2)},${f(e.y2)}   Length ${f(Ent.length(e))}   Angle ${f(G.deg(G.normAng(Math.atan2(e.y2 - e.y1, e.x2 - e.x1))))}°`);
    else if (e.type === 'circle') L.push(`  center ${f(e.cx)},${f(e.cy)}   Radius ${f(e.r)}   Diameter ${f(2 * e.r)}   Circumference ${f(G.TAU * e.r)}   Area ${f(Math.PI * e.r * e.r)}`);
    else if (e.type === 'arc') L.push(`  center ${f(e.cx)},${f(e.cy)}   Radius ${f(e.r)}   Start ${f(G.deg(e.a1))}°   End ${f(G.deg(e.a2))}°   Length ${f(Ent.length(e))}`);
    else if (e.type === 'point') L.push(`  at ${f(e.x)},${f(e.y)}`);
    else if (isText(e)) L.push(`  at ${f(e.x)},${f(e.y)}   Height ${f(e.h)}   Text "${e.text}"`);
    else if (e.type === 'insert') L.push(`  block "${e.name}" at ${f(e.x)},${f(e.y)}   Scale ${f(e.sx)},${f(e.sy)}   Rotation ${f(G.deg(e.rot || 0))}°`);
    else if (e.type === 'dim') L.push(`  value ${Ent.dimLabel(e)}`);
    if (['pline', 'spline', 'ellipse'].includes(e.type)) {
      L.push(`  Length ${f(Ent.length(e))}${e.type === 'pline' ? `   ${e.pts.length} vertices` : ''}`);
      const poly = Ent.closedPolygon(e); if (poly) L.push(`  Area ${f(Math.abs(G.polyArea(poly)))}`);
    }
    return L;
  }
  function* LIST(api) {
    const ids = yield req('select', 'Select objects'); if (!ids || !ids.length) return;
    for (const id of ids.slice(0, 50)) describe(api.get(id)).forEach((l) => api.log(l, 'mono'));
    if (ids.length > 50) api.log(`… and ${ids.length - 50} more.`);
    W().listed('The list');
  }
  function* MEASUREGEOM(api) {
    const k = yield req('keyword', 'Enter an option [Quick/Distance/Radius/Angle/ARea] <Quick>', { options: ['Quick', 'Distance', 'Radius', 'Angle', 'ARea'], default: { option: 'Quick' } });
    const o = opt(k) || 'Quick';
    if (o === 'Quick') { setTimeout(() => W().startCommand('QUICKMEASURE'), 0); return; }
    if (o === 'Distance') { setTimeout(() => W().startCommand('DIST'), 0); return; }
    if (o === 'ARea') { setTimeout(() => W().startCommand('AREA'), 0); return; }
    if (o === 'Radius') {
      const r = yield req('entity', 'Select arc or circle'); const e = r && r.id && api.get(r.id);
      if (!e || (e.type !== 'circle' && e.type !== 'arc')) { api.log('Select an arc or a circle.'); return; }
      api.log(`Radius = ${f(e.r)}   Diameter = ${f(2 * e.r)}`); return;
    }
    const a = yield req('entity', 'Select first line'); const b = a && a.id ? yield req('entity', 'Select second line') : null;
    const e1 = a && api.get(a.id), e2 = b && b.id && api.get(b.id);
    if (!e1 || !e2 || e1.type !== 'line' || e2.type !== 'line') { api.log('Select two lines.'); return; }
    const d1 = G.sub(P(e1.x2, e1.y2), P(e1.x1, e1.y1)), d2 = G.sub(P(e2.x2, e2.y2), P(e2.x1, e2.y1));
    const ang = G.deg(Math.acos(Math.min(1, Math.abs(G.dot(d1, d2)) / (G.len(d1) * G.len(d2)))));
    api.log(`Angle = ${f(ang)}°  (and ${f(180 - ang)}°)`);
  }
  function* TIME(api) {
    const now = new Date(), mins = Math.round((Date.now() - startTime) / 60000);
    api.log(`Current time: ${now.toLocaleString()}`);
    api.log(`In this session: ${Math.floor(mins / 60)} h ${mins % 60} min`);
  }
  function* STATUS(api) {
    const w = W(), d = w.doc, ex = w.extents && w.extents(), cnt = {};
    for (const e of d.entities) cnt[e.type] = (cnt[e.type] || 0) + 1;
    api.log(`${w.fileName}: ${d.entities.length} objects in model space (${Object.entries(cnt).map(([k, v]) => `${v} ${k}`).join(', ')}).`, 'mono');
    api.log(`Layers ${d.layers.length} (current "${d.currentLayer}")   Blocks ${Object.keys(d.blocks).filter((n) => !n.startsWith('*')).length}   Layouts ${d.layouts.length}`, 'mono');
    if (ex) api.log(`Extents  X ${f(ex.x1)} .. ${f(ex.x2)}   Y ${f(ex.y1)} .. ${f(ex.y2)}`, 'mono');
    if (d.limits) api.log(`Limits   ${f(d.limits.x1)},${f(d.limits.y1)}  to  ${f(d.limits.x2)},${f(d.limits.y2)}`, 'mono');
    api.log(`Snap ${w.S.snap ? 'on' : 'off'}  Grid ${w.S.grid ? 'on' : 'off'}  Ortho ${w.S.ortho ? 'on' : 'off'}  Osnap ${w.S.osnap ? 'on' : 'off'}  LTSCALE ${w.S.ltScale}`, 'mono');
    w.listed('The status');
  }

  /* ---------------- dimensions ---------------- */
  function* DIMJOGGED(api) {
    const r = yield req('entity', 'Select arc or circle');
    const raw = r && r.id ? api.get(r.id) : null;
    const e = raw && Ent.segAt(raw, r.pt);
    if (!e || (e.type !== 'circle' && e.type !== 'arc')) { api.log('Select an arc, a circle or an arc segment of a polyline.'); return; }
    const U = typeof window !== 'undefined' && window.WebCADUpdates;
    const assoc = U && U.assocForCurve ? U.assocForCurve([raw], raw.id, e) : null;
    const pl = raw.plane, flat = (p) => (pl ? Ent.planeFromPlan(pl, p) : p);
    const base = { type: 'dim', kind: 'rad', x1: e.cx, y1: e.cy, r: e.r, ...(e.type === 'arc' ? { a1: e.a1, a2: e.a2 } : {}), ...(pl ? { plane: Ent.clone(pl) } : {}), ...(assoc ? { assoc } : {}), dimstyle: api.S.dimStyle };
    const mk = (o, centre, jog) => { const q = flat(o), d = { ...base, ox: q.x, oy: q.y }; return { ...d, jogr: Ent.radJogOf(d, centre ? flat(centre) : null, jog ? flat(jog) : null) }; };
    const start = r.pt || { x: e.cx + e.r, y: e.cy };
    api.preview = (c) => [mk(start, c)];
    const cen = yield req('point', 'Specify the place to show as centre <automatic>', { noSnap: true }), centre = isPt(cen) ? cen : null;
    api.preview = (c) => [mk(c, centre)];
    const at = yield req('point', 'Specify dimension line location', { noSnap: true }); if (!isPt(at)) return;
    api.preview = (c) => [mk(at, centre, c)];
    const jog = yield req('point', 'Specify the place of the jog <in the middle>', { noSnap: true });
    api.preview = null; api.add(mk(at, centre, isPt(jog) ? jog : null));
  }
  function* QDIM(api) {
    const ids = yield* sel(api, 'Select geometry to dimension'); if (!ids) return;
    const pts = [];
    for (const id of ids) for (const s of Ent.snaps(api.get(id))) if (['end', 'cen', 'node'].includes(s.k)) pts.push(P(s.x, s.y));
    if (pts.length < 2) { api.log('Not enough points to dimension.'); return; }
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), bb = { x1: xs.reduce((m, v) => Math.min(m, v), Infinity), y1: ys.reduce((m, v) => Math.min(m, v), Infinity), x2: xs.reduce((m, v) => Math.max(m, v), -Infinity), y2: ys.reduce((m, v) => Math.max(m, v), -Infinity) };
    const chain = (c) => {
      const horiz = c.y > bb.y2 || c.y < bb.y1 || (c.x >= bb.x1 && c.x <= bb.x2);
      const key = (p) => Math.round((horiz ? p.x : p.y) * 1e6);
      const uniq = [...new Map(pts.map((p) => [key(p), p])).values()].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
      const out = [];
      for (let i = 0; i < uniq.length - 1; i++) out.push({ type: 'dim', x1: uniq[i].x, y1: uniq[i].y, x2: uniq[i + 1].x, y2: uniq[i + 1].y, ox: c.x, oy: c.y, rot: horiz ? 0 : Math.PI / 2, dimstyle: api.S.dimStyle });
      return out;
    };
    api.preview = (c) => chain(c);
    const p = yield req('point', 'Specify dimension line position', { noSnap: true }); if (!isPt(p)) return;
    const ds = chain(p); ds.forEach((d) => api.add(d));
    api.log(`${ds.length} continuous dimension(s) created.`);
  }
  function* DIMSPACE(api) {
    const r = yield req('entity', 'Select base dimension'); const base = r && r.id && api.get(r.id);
    if (!base || base.type !== 'dim' || base.kind || base.rot == null) { api.log('Select a linear (horizontal or vertical) dimension.'); return; }
    const ids = yield req('select', 'Select dimensions to space');
    const ds = (ids || []).map((id) => api.get(id)).filter((d) => d && d.type === 'dim' && !d.kind && d.rot === base.rot && d.id !== base.id);
    if (!ds.length) { api.log('No parallel linear dimensions selected.'); return; }
    const v = yield req('distance', 'Enter value or [Auto] <Auto>', { options: ['Auto'], default: { option: 'Auto' } });
    const horiz = Math.abs(base.rot) < 1e-9;
    const st = Ent.dimStyleOf ? Ent.dimStyleOf(base) : { txt: 2.5 };
    const gap = typeof v === 'number' ? v : (st.txt || st.textH || 2.5) * 2 + 2;
    const at = (d) => (horiz ? d.oy : d.ox), feat = (d) => (horiz ? (d.y1 + d.y2) / 2 : (d.x1 + d.x2) / 2);
    const sign = Math.sign(at(base) - feat(base)) || 1;
    ds.sort((a, b) => sign * (at(a) - at(b)));
    ds.forEach((d, i) => { if (horiz) d.oy = base.oy + sign * gap * (i + 1); else d.ox = base.ox + sign * gap * (i + 1); api.replace(d.id, d); });
    api.log(`${ds.length} dimension(s) spaced ${f(gap)} apart.`);
  }
  /* GD&T (AutoCAD 2027 style): geometric tolerance feature control frames are now a single
     editable 'gdtol' entity (characteristic + tolerance value + diameter/material modifiers + datum
     references + optional leader), and datum feature symbols are a single 'datum' entity.
     Double-click either one to edit its values; see entities.js for the drawing geometry. */
  const GDT = Ent.GDT_SYMBOLS || ['Position', 'Flatness', 'Straightness', 'Circularity', 'Cylindricity', 'Profile', 'Parallelism', 'Perpendicularity', 'Angularity', 'Concentricity', 'Coaxiality', 'Symmetry', 'Runout', 'TotalRunout'];
  function* TOLERANCE(api) {
    const k = yield req('keyword', `Geometric characteristic [${GDT.join('/')}] <Position>`, { options: GDT, default: { option: 'Position' } });
    const sym = opt(k) || 'Position';
    const t = yield req('string', 'Tolerance value (diameter symbol %%c and modifiers allowed, e.g. 0.05) <0.05>', { default: '' });
    let tol = String(t || '').trim() || '0.05';
    let dia = false;
    if (/^%%c/i.test(tol) || tol.startsWith('Ø')) { dia = true; tol = tol.replace(/^%%c/i, '').replace(/^Ø/, '').trim(); }
    const mk = yield req('keyword', 'Material condition [None/Maximum/Less/Regardless] <None>', { options: ['None', 'Maximum', 'Less', 'Regardless'], default: { option: 'None' } });
    const mat = { Maximum: 'M', Less: 'L', Regardless: 'R' }[opt(mk) || 'None'] || '';
    const d = yield req('string', 'Datum references (e.g. A B C) <none>', { default: '' });
    const datums = String(d || '').trim().split(/\s+/).filter(Boolean).slice(0, 3).map((x) => x.toUpperCase());
    const lk = yield req('keyword', 'Attach a leader to the feature? [Leader/NoLeader] <NoLeader>', { options: ['Leader', 'NoLeader'], default: { option: 'NoLeader' } });
    const h = (api.S.textHeight || 2.5) * 2;
    const tmp = (pt, leader) => ({ type: 'gdtol', x: pt.x, y: pt.y, h, rot: 0, sym, tol, dia, mat, datums, leader: leader || null, style: api.S.textStyle });
    api.preview = (c) => [tmp(c)];
    const p = yield req('point', 'Enter tolerance location (left-middle of the frame)'); if (!isPt(p)) return;
    api.preview = null;
    let leader = null;
    if (opt(lk) === 'Leader') {
      const lp = yield req('point', 'Specify feature point (arrow end)');
      if (isPt(lp)) leader = P(lp.x, lp.y);
    }
    api.add(tmp(p, leader));
    api.log(`Feature control frame: ${sym} ${(dia ? 'Ø' : '') + tol}${mat ? ' ' + mat : ''}${datums.length ? ' | ' + datums.join(' | ') : ''}. Double-click to edit.`);
  }
  function* DATUM(api) {
    const r = yield req('string', 'Enter datum letter <A>', { default: '' });
    const letter = (String(r || 'A').trim().toUpperCase().split(/\s+/)[0] || 'A').slice(0, 3);
    const lk = yield req('keyword', 'Attach a leader to the feature? [Leader/NoLeader] <NoLeader>', { options: ['Leader', 'NoLeader'], default: { option: 'NoLeader' } });
    const h = (api.S.textHeight || 2.5) * 2;
    const tmp = (pt, leader) => ({ type: 'datum', x: pt.x, y: pt.y, h, rot: 0, letter, leader: leader || null, style: api.S.textStyle });
    api.preview = (c) => [tmp(c)];
    const p = yield req('point', 'Specify datum symbol location (base of the triangle)'); if (!isPt(p)) return;
    api.preview = null;
    let leader = null;
    if (opt(lk) === 'Leader') {
      const lp = yield req('point', 'Specify feature point (arrow end)');
      if (isPt(lp)) leader = P(lp.x, lp.y);
    }
    api.add(tmp(p, leader));
    api.log(`Datum feature symbol ${letter} created. Double-click to edit the letter.`);
  }
  /* DIMTOL: set dimensional tolerance (symmetric / deviation / limits / basic) on selected dimensions, AutoCAD DDIM style. */
  function* DIMTOL(api) {
    const ids = yield req('select', 'Select dimensions to set tolerance on');
    const dims = (ids || []).map((id) => api.get(id)).filter((e) => e && e.type === 'dim');
    if (!dims.length) { api.log('No dimensions selected.'); return; }
    const k = yield req('keyword', 'Tolerance type [None/Symmetric/Deviation/Limits/Basic] <Symmetric>', { options: ['None', 'Symmetric', 'Deviation', 'Limits', 'Basic'], default: { option: 'Symmetric' } });
    const mode = (opt(k) || 'Symmetric').toLowerCase();
    let up = 0, lo = 0;
    if (mode !== 'none') {
      const u = yield req('number', 'Upper tolerance value <0.1>', { default: 0.1 });
      up = Math.abs(typeof u === 'number' ? u : 0.1);
      if (mode === 'limits' || mode === 'deviation') {
        const l = yield req('number', `Lower tolerance value <${up}>`, { default: up });
        lo = Math.abs(typeof l === 'number' ? l : up);
      } else lo = up;
    }
    for (const d of dims) {
      if (mode === 'none') { delete d.tolMode; delete d.tolUpper; delete d.tolLower; }
      else { d.tolMode = mode; d.tolUpper = up; d.tolLower = mode === 'limits' || mode === 'deviation' ? lo : up; }
      api.replace(d.id, d);
    }
    api.log(`Dimensional tolerance ${mode === 'none' ? 'removed from' : `set (${mode}) on`} ${dims.length} dimension(s).`);
  }
  /* DIMINSPECT (AutoCAD 2024+): report a dimension's measured value, displayed text and tolerance range. */
  function* DIMINSPECT(api) {
    const r = yield req('entity', 'Select a dimension to inspect');
    const d = r && r.id && api.get(r.id);
    if (!d || d.type !== 'dim') { api.log('Select a dimension.'); return; }
    const ds = Ent.dimStyleOf(d), tol = Ent.dimTolerance(d, ds);
    const v = Ent.dimValue(d) * (d.kind === 'ang' ? 1 : ds.lfac);
    api.log(`DIMINSPECT — measured ${f(v)}${d.kind === 'ang' ? '°' : ''}; displayed "${Ent.dimLabel(d, ds)}".`, 'mono');
    if (tol.mode === 'symmetric') api.log(`Tolerance: symmetric ±${tol.upper.toFixed(tol.dec)}  →  range ${f(v - tol.upper)} … ${f(v + tol.upper)}`, 'mono');
    else if (tol.mode === 'deviation') api.log(`Tolerance: deviation +${tol.upper.toFixed(tol.dec)}/-${tol.lower.toFixed(tol.dec)}  →  range ${f(v - tol.lower)} … ${f(v + tol.upper)}`, 'mono');
    else if (tol.mode === 'limits') api.log(`Tolerance: limits  →  largest ${f(v + tol.upper)}, smallest ${f(v - tol.lower)} (shown instead of the measurement)`, 'mono');
    else if (tol.mode === 'basic') api.log('Tolerance: basic (theoretically exact) dimension.', 'mono');
    else api.log('Tolerance: none on this dimension (set it in the Dim Style dialog, Properties, or DIMTOL).', 'mono');
  }
  function* DIMEDIT(api) {
    const k = yield req('keyword', 'Enter type of dimension editing [New text/Home/Oblique off] <New text>', { options: ['New text', 'Home'], default: { option: 'New text' } });
    let txt = '';
    if (opt(k) !== 'Home') { const v = yield req('string', 'Enter dimension text, <> = measured value', { default: '<>' }); txt = String(v || '<>'); }
    const ids = yield req('select', 'Select dimensions'); if (!ids || !ids.length) return;
    let n = 0;
    for (const id of ids) { const d = api.get(id); if (d.type !== 'dim') continue; d.text = opt(k) === 'Home' || txt === '<>' ? '' : txt; api.replace(id, d); n++; }
    api.log(`${n} dimension(s) edited.`);
  }
  function* DIMTEDIT(api) {
    const r = yield req('entity', 'Select dimension'); const d = r && r.id && api.get(r.id);
    if (!d || d.type !== 'dim') { api.log('Select a dimension.'); return; }
    const own = !d.kind || d.kind === 'ang' || d.kind === 'arcl';      // these keep their line where it is and move only the text
    const put = (c) => (own ? { ...d, tpx: c.x, tpy: c.y } : { ...d, ox: c.x, oy: c.y });
    api.preview = (c) => [put(c)];
    const p = yield req('point', 'Specify new location for dimension text', { noSnap: true, ...(own && d.tpx != null ? { options: ['Home'] } : {}) });
    if (p && p.option === 'Home') { const t = { ...d }; delete t.tpx; delete t.tpy; api.replace(d.id, t); return; }
    if (!isPt(p)) return;
    api.replace(d.id, put(p));
  }

  /* ---------------- layers ---------------- */
  function* layerOfPick(api, prompt) {
    const r = yield req('entity', prompt); if (!r || !r.id) return null;
    return api.get(r.id).layer || '0';
  }
  function* LAYFRZ(api) {
    for (;;) {
      const ln = yield* layerOfPick(api, 'Select an object on the layer to freeze <exit>'); if (!ln) return;
      if (ln === api.currentLayer()) { api.log('The current layer cannot be frozen.'); continue; }
      const L = api.layer(ln); L.visible = false; L.frozen = true; api.markDirty(); W().refreshAll(); api.log(`Layer "${ln}" frozen.`);
    }
  }
  function* LAYTHW(api) {
    let n = 0; api.allLayers().forEach((l) => { if (l.frozen) { l.frozen = false; l.visible = true; n++; } });
    api.markDirty(); api.log(`${n} layer(s) thawed.`);
  }
  function* LAYUNISO(api) {
    const prev = W().doc.layisoPrev;
    if (prev) { const m = new Map(prev); api.allLayers().forEach((l) => { if (m.has(l.name)) l.visible = m.get(l.name); }); delete W().doc.layisoPrev; }
    else api.allLayers().forEach((l) => { if (!l.frozen) l.visible = true; });
    api.markDirty(); api.log('Layers restored.');
  }
  function* moveToLayer(api, ids, ln) { let n = 0; for (const id of ids) { const t = api.get(id); if (t.layer !== ln) { t.layer = ln; api.replace(id, t); n++; } } return n; }
  function* LAYCUR(api) {
    const ids = yield* sel(api, 'Select objects to move to the current layer'); if (!ids) return;
    const n = yield* moveToLayer(api, ids, api.currentLayer());
    api.log(`${n} object(s) moved to the current layer "${api.currentLayer()}".`);
  }
  function* LAYMCH(api) {
    const ids = yield* sel(api, 'Select objects to change'); if (!ids) return;
    const r = yield req('entity', 'Select object on destination layer or [Name]', { options: ['Name'] });
    let ln;
    if (opt(r) === 'Name') { const s = yield req('string', 'Enter layer name'); ln = String(s || '').trim(); if (!api.layerExists(ln)) { api.log(`Layer "${ln}" not found.`); return; } }
    else { if (!r || !r.id) return; ln = api.get(r.id).layer || '0'; }
    const n = yield* moveToLayer(api, ids, ln);
    api.log(`${n} object(s) moved to layer "${ln}".`);
  }
  function renameLayerEverywhere(from, to) {
    const d = W().doc, fix = (e) => { if ((e.layer || '0') === from) e.layer = to; };
    d.entities.forEach(fix); d.layouts.forEach((L) => L.ents.forEach(fix)); Object.values(d.blocks).forEach((b) => b.ents.forEach(fix));
  }
  function* LAYMRG(api) {
    const ids = yield req('select', 'Select objects on the layer(s) to merge'); if (!ids || !ids.length) return;
    const from = [...new Set(ids.map((id) => api.get(id).layer || '0'))];
    const to = yield* layerOfPick(api, 'Select an object on the target layer'); if (!to) return;
    const src = from.filter((l) => l !== to && l !== '0');
    if (!src.length) { api.log('Nothing to merge (layer 0 cannot be merged away).'); return; }
    src.forEach((l) => renameLayerEverywhere(l, to));
    api.removeLayers(src); if (src.includes(api.currentLayer())) api.setCurrentLayer(to);
    api.markDirty(); W().refreshAll();
    api.log(`Layer(s) ${src.join(', ')} merged into "${to}".`);
  }
  function* LAYDEL(api) {
    const ln = yield* layerOfPick(api, 'Select an object on the layer to delete'); if (!ln) return;
    if (ln === '0' || ln === api.currentLayer()) { api.log('Layer 0 and the current layer cannot be deleted.'); return; }
    const d = W().doc, on = (e) => (e.layer || '0') === ln;
    const n = d.entities.filter(on).length + d.layouts.reduce((s, L) => s + L.ents.filter(on).length, 0);
    const k = yield req('keyword', `Delete layer "${ln}" and its ${n} object(s)? [Yes/No] <No>`, { options: ['Yes', 'No'], default: { option: 'No' } });
    if (opt(k) !== 'Yes') return;
    d.entities.filter(on).forEach((e) => api.remove(e.id));
    d.layouts.forEach((L) => { L.ents = L.ents.filter((e) => !on(e)); });
    Object.values(d.blocks).forEach((b) => { b.ents = b.ents.filter((e) => !on(e)); });
    api.removeLayers([ln]); api.markDirty(); W().refreshAll();
    api.log(`Layer "${ln}" and ${n} object(s) deleted.`);
  }

  /* ---------------- utilities ---------------- */
  function* AUDIT(api) {
    const d = W().doc, bad = [], fixed = [];
    const finite = (e) => Object.entries(e).every(([k, v]) => typeof v !== 'number' || Number.isFinite(v) || k === 'id');
    for (const e of [...d.entities]) {
      if (!finite(e)) { bad.push(e.id); continue; }
      if (e.type === 'insert' && !d.blocks[e.name]) { bad.push(e.id); continue; }
      if (e.type === 'circle' && !(e.r > 0)) { bad.push(e.id); continue; }
      if ((e.type === 'pline' || e.type === 'spline') && (!Array.isArray(e.pts) || e.pts.length < 2)) { bad.push(e.id); continue; }
      if (e.layer && !d.layers.some((l) => l.name === e.layer)) { d.layers.push({ name: e.layer, color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }); fixed.push(`layer "${e.layer}" recreated`); }
    }
    const k = bad.length ? yield req('keyword', `${bad.length} invalid object(s) found. Delete them? [Yes/No] <Yes>`, { options: ['Yes', 'No'], default: { option: 'Yes' } }) : null;
    if (bad.length && opt(k) !== 'No') bad.forEach((id) => api.remove(id));
    if (fixed.length) api.markDirty();
    api.log(`AUDIT: ${d.entities.length} objects checked, ${bad.length} error(s)${bad.length && opt(k) !== 'No' ? ' fixed' : ''}${fixed.length ? ', ' + [...new Set(fixed)].join(', ') : ''}.`);
  }
  function* CAL(api) {
    for (;;) {
      const v = yield req('string', 'Expression (e.g. 25.4*3/2, sqrt(2)*10, sin(30)) <exit>', { default: '' });
      const s = String(v || '').trim(); if (!s) return;
      try { api.log(`${s} = ${+Cons.evalExpr(s, (n) => { throw new Error(`Unknown name "${n}"`); }).toPrecision(12)}`); }
      catch (e) { api.log(e.message, 'err'); }
    }
  }
  function* LIMITS(api) {
    const d = W().doc, cur = d.limits || { x1: 0, y1: 0, x2: 420, y2: 297 };
    const a = yield req('point', `Specify lower left corner <${f(cur.x1)},${f(cur.y1)}>`, { default: P(cur.x1, cur.y1) }); if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }];
    const b = yield req('point', `Specify upper right corner <${f(cur.x2)},${f(cur.y2)}>`, { default: P(cur.x2, cur.y2), base: a }); if (!isPt(b)) return;
    d.limits = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) }; api.markDirty();
    api.log(`Limits set to ${f(d.limits.x1)},${f(d.limits.y1)} - ${f(d.limits.x2)},${f(d.limits.y2)}.`);
  }
  function* RENAME(api) {
    const k = yield req('keyword', 'Rename [Layer/Block] <Layer>', { options: ['Layer', 'Block'], default: { option: 'Layer' } });
    const old = String((yield req('string', 'Enter old name')) || '').trim(); if (!old) return;
    const nu = String((yield req('string', `Rename "${old}" to`)) || '').trim(); if (!nu) return;
    if (!/^[^<>/\\":;?*|=`,]{1,255}$/.test(nu)) { api.log('Invalid name.'); return; }
    const d = W().doc;
    if (opt(k) === 'Block') {
      if (!d.blocks[old]) { api.log(`Block "${old}" not found.`); return; }
      if (d.blocks[nu]) { api.log(`Block "${nu}" already exists.`); return; }
      const fix = (e) => { if (e.type === 'insert' && e.name === old) e.name = nu; };
      d.entities.forEach(fix); d.layouts.forEach((L) => L.ents.forEach(fix)); Object.values(d.blocks).forEach((b) => b.ents.forEach(fix));
      const blocks = {}; for (const [n, b] of Object.entries(d.blocks)) blocks[n === old ? nu : n] = b; d.blocks = blocks;
    } else {
      const L = d.layers.find((l) => l.name === old); if (!L) { api.log(`Layer "${old}" not found.`); return; }
      if (old === '0') { api.log('Layer 0 cannot be renamed.'); return; }
      if (d.layers.some((l) => l.name === nu)) { api.log(`Layer "${nu}" already exists.`); return; }
      renameLayerEverywhere(old, nu); L.name = nu; if (d.currentLayer === old) d.currentLayer = nu;
    }
    api.markDirty(); W().refreshAll(); api.log(`Renamed "${old}" to "${nu}".`);
  }
  function* LINETYPE(api) {
    api.log('Linetypes: ' + Object.keys(LINETYPES).join(', '), 'mono');
    yield* currentProp(api, 'linetype', 'curLt', (s) => (LINETYPES[s.toUpperCase()] ? s.toUpperCase() : null));
  }
  function* LTSCALE(api) {
    const v = yield req('number', `Enter new linetype scale factor <${api.S.ltScale}>`, { default: api.S.ltScale });
    if (typeof v === 'number' && v > 0) { api.S.ltScale = v; W().refreshAll(); api.log(`LTSCALE = ${v}`); }
  }
  function* CELTSCALE(api) {
    const cur = W().doc.curLtScale != null ? W().doc.curLtScale : 1;
    const v = yield req('number', `Enter new current entity linetype scale <${cur}>`, { default: cur });
    if (typeof v === 'number' && v > 0) { W().doc.curLtScale = v; api.markDirty(); W().refreshAll(); api.log(`CELTSCALE = ${v}`); }
  }
  function* LWEIGHT(api) { yield* currentProp(api, 'lineweight (mm)', 'curLw', (s) => { const w = parseFloat(s); return w >= 0 && w <= 2.11 ? w : null; }); }
  function* COLOR(api) { yield* currentProp(api, 'color (1-255)', 'curColor', (s) => { const c = parseInt(s, 10); return c >= 1 && c <= 255 ? c : null; }); }
  function* XREF(api) {
    const d = W().doc, xr = Object.entries(d.blocks).filter(([, b]) => b.xref);
    if (xr.length) xr.forEach(([n, b]) => api.log(`  ${n}   (from ${b.xref}, ${d.entities.filter((e) => e.type === 'insert' && e.name === n).length} reference(s))`, 'mono'));
    else api.log('No attached drawings.');
    const k = yield req('keyword', 'Enter an option [Attach/Detach] <Attach>', { options: ['Attach', 'Detach'], default: { option: 'Attach' } });
    if (opt(k) !== 'Detach') { setTimeout(() => W().startCommand('XATTACH'), 0); return; }
    const nm = String((yield req('string', 'Enter name of reference to detach')) || '').trim();
    const hit = xr.find(([n]) => n.toUpperCase() === nm.toUpperCase());
    if (!hit) { api.log('Reference not found.'); return; }
    d.entities.filter((e) => e.type === 'insert' && e.name === hit[0]).forEach((e) => api.remove(e.id));
    const blocks = { ...d.blocks }; for (const n of Object.keys(blocks)) if (n === hit[0] || n.startsWith(hit[0] + '|')) delete blocks[n];
    d.blocks = blocks; api.markDirty(); api.log(`"${hit[0]}" detached.`);
  }
  function* WBLOCK(api) {
    const k = yield req('keyword', 'Write [Objects/Block] to a new drawing <Objects>', { options: ['Objects', 'Block'], default: { option: 'Objects' } });
    const d = W().doc;
    let ents, base = P(0, 0), name;
    if (opt(k) === 'Block') {
      const nm = String((yield req('string', 'Enter block name')) || '').trim();
      const hit = Object.keys(d.blocks).find((n) => n.toUpperCase() === nm.toUpperCase());
      if (!hit) { api.log('Block not found.'); return; }
      ents = d.blocks[hit].ents.map((e) => Ent.clone(e)); base = d.blocks[hit].base || base; name = hit;
    } else {
      const b = yield req('point', 'Specify base point <0,0>', { default: P(0, 0) }); if (isPt(b)) base = b;
      const ids = yield* sel(api, 'Select objects'); if (!ids) return;
      ents = ids.map((id) => api.get(id)); name = (W().fileName || 'drawing') + '-wblock';
    }
    const moved = ents.map((e, i) => ({ ...Ent.transform(e, G.mTranslate(-base.x, -base.y)), id: i + 1 }));
    const used = new Set(moved.map((e) => e.layer || '0'));
    const sub = { ...d, entities: moved, layouts: [], layers: d.layers.filter((l) => used.has(l.name) || l.name === '0'), nextId: moved.length + 1, constraints: [], params: [], blocks: Ent.collectBlockDefs ? Ent.collectBlockDefs(d.blocks || {}, [moved]) : (d.blocks || {}) };
    const fk = yield req('keyword', 'File type [DWG/DXF] <DWG>', { options: ['DWG', 'DXF'], default: { option: 'DWG' } });
    const fn = String((yield req('string', `Enter file name <${name}>`, { default: '' })) || '').trim().replace(/\.(dwg|dxf)$/i, '');
    const fname = (fn || name).replace(/[<>/\\":;?*|=`,]/g, '_');
    try {
      if (opt(fk) === 'DXF') {
        IO.download(fname + '.dxf', new Blob([IO.toDXF2000(sub)], { type: 'application/dxf' }), 'application/dxf');
        api.log(`${moved.length} object(s) written to ${fname}.dxf (re-insert it with INSERTFILE).`);
      } else {
        const bytes = yield* waitFor(DWG.fromDXF(IO.toDXF2000(sub)));
        IO.download(fname + '.dwg', new Blob([bytes], { type: 'application/acad' }), 'application/acad');
        api.log(`${moved.length} object(s) written to ${fname}.dwg.`);
      }
    } catch (e) { api.log('Could not write the drawing: ' + (e.message || e), 'err'); }
  }
  /* wait for a promise inside a command (the command stays active until it settles) */
  function* waitFor(promise) {
    let done = false, val, err;
    promise.then((v) => { done = true; val = v; W()._int.step('__ready'); }, (e) => { done = true; err = e; W()._int.step('__ready'); });
    while (!done) yield req('keyword', 'Working…', { options: [] });
    if (err) throw err;
    return val;
  }
  /* BATTMAN (AutoCAD 2027 Block Attribute Manager): add/edit/delete attribute definitions of a block. */
  function* BATTMAN(api) {
    const d = W().doc;
    const names = Object.keys(d.blocks || {}).filter((n) => !n.startsWith('*'));
    if (!names.length) { api.log('No blocks defined. Use BLOCK (B) to create one first.'); return; }
    api.log('Blocks: ' + names.join(', '), 'mono');
    const r = yield req('string', `Enter block name for attribute management <${names[0]}>`, { default: '' });
    const hit = names.find((n) => n.toUpperCase() === String(r || names[0]).trim().toUpperCase());
    if (!hit) { api.log('Block not found.'); return; }
    const def = d.blocks[hit];
    def.ents = def.ents || [];
    const sync = () => {
      const defs = def.ents.filter((e) => e.type === 'attdef');
      for (const e of api.allEntities().filter((x) => x.type === 'insert' && x.name === hit)) {
        const t = Ent.clone(e), old = t.attribs || {}, nu = {};
        for (const a of defs) nu[a.tag] = old[a.tag] != null ? old[a.tag] : (a.def || '');
        t.attribs = nu; delete t.attribGeo; api.replace(e.id, t);   // synchronised attributes go back to the definition's places
      }
      d.blocks = { ...d.blocks, [hit]: def };
      W().refreshAll && W().refreshAll();
      api.markDirty();
    };
    const list = () => {
      const defs = def.ents.filter((e) => e.type === 'attdef');
      api.log(defs.length ? `Attributes of "${hit}": ${defs.map((a) => `${a.tag} (default: ${a.def || ''})`).join(', ')}` : `"${hit}" has no attribute definitions.`, 'mono');
    };
    for (;;) {
      list();
      const k = yield req('keyword', 'Enter an option [Add/Edit/Delete/Exit] <Exit>', { options: ['Add', 'Edit', 'Delete', 'Exit'], default: { option: 'Exit' } });
      const o = opt(k) || 'Exit';
      if (o === 'Exit') { api.log('BATTMAN closed.'); return; }
      if (o === 'Add') {
        const tagR = yield req('string', 'Enter attribute tag (no spaces)');
        const tag = String(tagR || '').trim().toUpperCase();
        if (!tag || /\s/.test(tag)) { api.log('Invalid tag.'); continue; }
        if (def.ents.some((e) => e.type === 'attdef' && e.tag === tag)) { api.log(`Tag ${tag} already exists.`); continue; }
        const promptR = yield req('string', `Enter attribute prompt <${tag}>`, { default: '' });
        const defR = yield req('string', 'Enter default value <empty>', { default: '' });
        api.preview = (c) => [{ type: 'attdef', tag, prompt: String(promptR || tag), def: String(defR || ''), x: c.x, y: c.y, h: api.S.textHeight || 2.5, rot: 0, align: 'left', style: api.S.textStyle }];
        const p = yield req('point', 'Specify attribute location'); if (!isPt(p)) { api.preview = null; continue; }
        api.preview = null;
        def.ents.push({ type: 'attdef', tag, prompt: String(promptR || tag), def: String(defR || ''), x: p.x, y: p.y, h: api.S.textHeight || 2.5, rot: 0, align: 'left', style: api.S.textStyle });
        sync();
        api.log(`Attribute ${tag} added to "${hit}". All references updated.`);
      } else if (o === 'Edit') {
        const defs = def.ents.filter((e) => e.type === 'attdef');
        if (!defs.length) { api.log('No attributes to edit.'); continue; }
        const tagR = yield req('string', `Enter tag to edit (${defs.map((a) => a.tag).join(', ')})`);
        const a = defs.find((x) => x.tag === String(tagR || '').trim().toUpperCase());
        if (!a) { api.log('Tag not found.'); continue; }
        const field = yield req('keyword', 'Edit [Prompt/Default] <Prompt>', { options: ['Prompt', 'Default'], default: { option: 'Prompt' } });
        if (opt(field) === 'Default') {
          const v = yield req('string', `Enter default value <${a.def || ''}>`, { default: '' });
          a.def = String(v || '');
        } else {
          const v = yield req('string', `Enter attribute prompt <${a.prompt || a.tag}>`, { default: '' });
          a.prompt = String(v || a.prompt || a.tag);
        }
        sync();
        api.log(`Attribute ${a.tag} updated.`);
      } else if (o === 'Delete') {
        const defs = def.ents.filter((e) => e.type === 'attdef');
        if (!defs.length) { api.log('No attributes to delete.'); continue; }
        const tagR = yield req('string', `Enter tag to delete (${defs.map((a) => a.tag).join(', ')})`);
        const tag = String(tagR || '').trim().toUpperCase();
        const idx = def.ents.findIndex((e) => e.type === 'attdef' && e.tag === tag);
        if (idx < 0) { api.log('Tag not found.'); continue; }
        def.ents.splice(idx, 1);
        sync();
        api.log(`Attribute ${tag} deleted from "${hit}".`);
      }
    }
  }
  function* ATTSYNC(api) {
    const d = W().doc, names = Object.keys(d.blocks).filter((n) => d.blocks[n].ents.some((e) => e.type === 'attdef'));
    if (!names.length) { api.log('No blocks with attributes.'); return; }
    const nm = String((yield req('string', `Enter block name to synchronize <${names[0]}>`, { default: '' })) || names[0]).trim();
    const hit = names.find((n) => n.toUpperCase() === nm.toUpperCase()); if (!hit) { api.log('Block not found or has no attributes.'); return; }
    const defs = d.blocks[hit].ents.filter((e) => e.type === 'attdef');
    let n = 0;
    for (const e of api.allEntities().filter((x) => x.type === 'insert' && x.name === hit)) {
      const t = Ent.clone(e), old = t.attribs || {}, nu = {};
      for (const a of defs) nu[a.tag] = old[a.tag] != null ? old[a.tag] : (a.def || '');
      t.attribs = nu; delete t.attribGeo; api.replace(e.id, t); n++;
    }
    api.log(`ATTSYNC: ${n} reference(s) of "${hit}" updated.`);
  }
  function* VIEW(api) {
    const d = W().doc; d.views = d.views || {};
    const names = Object.keys(d.views);
    if (names.length) api.log('Views: ' + names.join(', '), 'mono');
    const k = yield req('keyword', 'Enter an option [Save/Restore/Delete] <Restore>', { options: ['Save', 'Restore', 'Delete'], default: { option: names.length ? 'Restore' : 'Save' } });
    const o = opt(k) || 'Restore';
    const nm = String((yield req('string', o === 'Save' ? 'Enter view name to save' : 'Enter view name')) || '').trim(); if (!nm) return;
    if (o === 'Save') { const v = W().view; d.views[nm] = { cx: v.cx, cy: v.cy, scale: v.scale }; api.markDirty(); api.log(`View "${nm}" saved.`); return; }
    const hit = Object.keys(d.views).find((n) => n.toUpperCase() === nm.toUpperCase()); if (!hit) { api.log(`View "${nm}" not found.`); return; }
    if (o === 'Delete') { delete d.views[hit]; api.markDirty(); api.log(`View "${hit}" deleted.`); return; }
    Object.assign(W().view, d.views[hit]); W().refreshAll(); api.log(`View "${hit}" restored.`);
  }
  function* ARRAY3D(api) {
    const ids = yield* sel(api, 'Select objects'); if (!ids) return;
    const k = yield req('keyword', 'Enter the type of array [Rectangular/Polar] <Rectangular>', { options: ['Rectangular', 'Polar'], default: { option: 'Rectangular' } });
    if (k == null) return;
    const S3 = Solid3D, es = ids.map((id) => api.get(id)).filter(Boolean);
    const xfPt = (M, p) => ({ x: M[0] * p.x + M[4] * p.y + M[8] * (p.z || 0) + M[12], y: M[1] * p.x + M[5] * p.y + M[9] * (p.z || 0) + M[13], z: M[2] * p.x + M[6] * p.y + M[10] * (p.z || 0) + M[14] });
    const xfVec = (M, v) => ({ x: M[0] * v.x + M[4] * v.y + M[8] * (v.z || 0), y: M[1] * v.x + M[5] * v.y + M[9] * (v.z || 0), z: M[2] * v.x + M[6] * v.y + M[10] * (v.z || 0) });
    const copy = (M) => es.forEach((e) => {
      if (e.type === 'solid') { const t = Ent.clone(e); delete t.id; t.m = S3.mmul(M, e.m || S3.I4); api.add(t); }
      else if (e.type === 'poly3d') { const t = Ent.clone(e); delete t.id; t.pts = t.pts.map((p) => xfPt(M, p)); api.add(t); }
      else if (e.type === 'helix') { const t = Ent.clone(e); delete t.id; const c = xfPt(M, { x: e.cx, y: e.cy, z: e.z || 0 }); t.cx = c.x; t.cy = c.y; t.z = c.z; api.add(t); }
      else if (Ent.hasPlane && Ent.hasPlane(e)) { const t = Ent.clone(e); delete t.id; t.plane = { o: xfPt(M, t.plane.o), x: xfVec(M, t.plane.x), y: xfVec(M, t.plane.y) }; api.add(t); }
    });
    if (opt(k) === 'Polar') {
      const n = yield req('number', 'Enter the number of items in the array'); if (typeof n !== 'number' || n < 2) return;
      const a = yield req('number', 'Specify the angle to fill (+=ccw, -=cw) <360>', { default: 360 }); if (a == null) return;
      const c = yield req('point', 'Specify center point of array'); if (!isPt(c)) return;
      const c2 = yield req('point', 'Specify second point on axis of rotation <Z axis>', { default: null, base: c });
      if (c2 === undefined) return;
      const ax = isPt(c2) ? (() => { const v = [c2.x - c.x, c2.y - c.y, (c2.z || 0) - (c.z || 0)], l = Math.hypot(...v) || 1; return v.map((x) => x / l); })() : [0, 0, 1];
      const fill = typeof a === 'number' ? a : 360, N = Math.round(n), step = Math.abs(fill) >= 360 ? fill / N : fill / (N - 1);
      for (let i = 1; i < N; i++) copy(S3.rotateAxis([c.x, c.y, c.z || 0], ax, G.rad(step * i)));
      const skipped = es.filter((e) => e.type !== 'solid' && e.type !== 'poly3d' && e.type !== 'helix' && !(Ent.hasPlane && Ent.hasPlane(e)));
      if (skipped.length) api.log(`${skipped.length} flat 2D object(s) skipped in Polar 3D array; use ARRAYPOLAR for 2D.`, 'muted');
      api.log(`${N - 1} copies arrayed about the axis.`); return;
    }
    const r0 = yield req('number', 'Enter the number of rows (---) <1>', { default: 1 }); if (r0 == null) return;
    const c0 = yield req('number', 'Enter the number of columns (|||) <1>', { default: 1 }); if (c0 == null) return;
    const l0 = yield req('number', 'Enter the number of levels (...) <1>', { default: 1 }); if (l0 == null) return;
    const rows = Math.max(1, Math.round(typeof r0 === 'number' ? r0 : 1));
    const cols = Math.max(1, Math.round(typeof c0 === 'number' ? c0 : 1));
    const lev = Math.max(1, Math.round(typeof l0 === 'number' ? l0 : 1));
    const dr = rows > 1 ? yield req('distance', 'Specify the distance between rows (---)') : 0; if (rows > 1 && dr == null) return;
    const dc = cols > 1 ? yield req('distance', 'Specify the distance between columns (|||)') : 0; if (cols > 1 && dc == null) return;
    const dl = lev > 1 ? yield req('distance', 'Specify the distance between levels (...)') : 0; if (lev > 1 && dl == null) return;
    let n = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let l = 0; l < lev; l++) { if (!r && !c && !l) continue; copy(S3.translate(c * (dc || 0), r * (dr || 0), l * (dl || 0))); n++; }
    if (es.some((e) => e.type !== 'solid' && e.type !== 'poly3d' && e.type !== 'helix' && !(Ent.hasPlane && Ent.hasPlane(e)))) api.log('Flat 2D objects in XY were skipped; use ARRAY for 2D objects.', 'muted');
    api.log(`${n} copies created.`);
  }

  /* LAYUNISO needs the layer state from before LAYISO */
  const D = Commands.defs, A = Commands.aliases;
  const layiso = D.LAYISO;
  if (layiso) D.LAYISO = [function* (api) { const snap = api.allLayers().map((l) => [l.name, l.visible]); yield* layiso[0](api); W().doc.layisoPrev = snap; }, layiso[1]];

  Object.assign(D, {
    POINT: [POINT, 'Create point objects'], DDPTYPE: [DDPTYPE, 'Point style and size'], PTYPE: [DDPTYPE, 'Point style and size'],
    DIVIDE: [DIVIDE, 'Place points or blocks dividing an object into equal segments'], MEASURE: [MEASURE, 'Place points or blocks at measured intervals along an object'],
    DONUT: [DONUT, 'Filled ring or disc'], BOUNDARY: [BOUNDARY, 'Create a closed polyline from an area enclosed by objects'],
    BLEND: [BLEND, 'Smooth spline connecting the ends of two curves'], REVERSE: [REVERSE, 'Reverse the direction of lines, polylines and splines'],
    CHPROP: [CHPROP, 'Change color, layer, linetype or lineweight of objects'], CHANGE: [CHPROP, 'Change object properties'],
    SCALETEXT: [SCALETEXT, 'Change the height of text objects'], JUSTIFYTEXT: [JUSTIFYTEXT, 'Change text justification without moving it'],
    TEXTEDIT: [TEXTEDIT, 'Edit text, dimension text or attribute tags'], DDEDIT: [TEXTEDIT, 'Edit text'], TXT2MTXT: [TXT2MTXT, 'Combine single-line texts into multiline text'],
    TCOUNT: [TCOUNT, 'Add sequential numbering to selected text objects'], TORIENT: [TORIENT, 'Rotate text objects to most readable or a given angle'],
    CLIP: [CLIP, 'Clip a block, xref or image to a rectangular boundary'], MLEADER: [MLEADER, 'Create a multileader with landing and multiline text'], XCLIP: [XCLIP, 'Clip a block or xref insert to a rectangular boundary'],
    IMAGECLIP: [IMAGECLIP, 'Clip a raster image to a rectangular boundary'], BURST: [BURST, 'Explode blocks converting attributes into text values'],
    NCOPY: [NCOPY, 'Copy nested objects from a block or xref into the drawing'], DIMBREAK: [DIMBREAK, 'Add or remove breaks where dimensions cross other objects'],
    FIND: [FIND, 'Find and replace text in the drawing'], LIST: [LIST, 'Show the properties of selected objects'], MEASUREGEOM: [MEASUREGEOM, 'Measure distance, radius, angle or area'],
    TIME: [TIME, 'Show the time and session duration'], STATUS: [STATUS, 'Drawing statistics and settings'],
    DIMJOGGED: [DIMJOGGED, 'Radius dimension for large arcs'], QDIM: [QDIM, 'Quick continuous dimensions from selected geometry'], DIMSPACE: [DIMSPACE, 'Equal spacing of parallel dimensions'],
    TOLERANCE: [TOLERANCE, 'Geometric tolerance (GD&T feature control frame)'], DATUM: [DATUM, 'Datum feature symbol (GD&T)'], DIMTOL: [DIMTOL, 'Set dimensional tolerance (symmetric/deviation/limits/basic) on dimensions'], DIMINSPECT: [DIMINSPECT, 'Inspect a dimension value and its tolerance range'], DIMEDIT: [DIMEDIT, 'Override or restore dimension text'], DIMTEDIT: [DIMTEDIT, 'Move dimension text'],
    LAYFRZ: [LAYFRZ, 'Freeze the layer of selected objects'], LAYTHW: [LAYTHW, 'Thaw all frozen layers'], LAYUNISO: [LAYUNISO, 'Restore layers hidden by LAYISO'],
    LAYCUR: [LAYCUR, 'Move objects to the current layer'], LAYMCH: [LAYMCH, 'Move objects to the layer of another object'], LAYMRG: [LAYMRG, 'Merge layers into one'], LAYDEL: [LAYDEL, 'Delete a layer and its objects'],
    AUDIT: [AUDIT, 'Check the drawing for errors and fix them'], CAL: [CAL, 'Calculator'], LIMITS: [LIMITS, 'Set drawing limits'],
    RENAME: [RENAME, 'Rename layers or blocks'], LINETYPE: [LINETYPE, 'Set the current linetype'], LTSCALE: [LTSCALE, 'Global linetype scale'], CELTSCALE: [CELTSCALE, 'Current entity linetype scale'], LWEIGHT: [LWEIGHT, 'Set the current lineweight'],
    COLOR: [COLOR, 'Set the current color'], XREF: [XREF, 'List, attach or detach referenced drawings'], WBLOCK: [WBLOCK, 'Write objects or a block to a new DWG/DXF file'],
    ATTSYNC: [ATTSYNC, 'Update block references to match their attribute definitions'], BATTMAN: [BATTMAN, 'Block Attribute Manager: add/edit/delete attribute definitions'], VIEW: [VIEW, 'Save and restore named views'], '3DARRAY': [ARRAY3D, 'Rectangular or polar array of solids in 3D'],
  });
  Object.assign(A, { PO: 'POINT', DIV: 'DIVIDE', ME: 'MEASURE', DO: 'DONUT', BO: 'BOUNDARY', LI: 'LIST', LS: 'LIST', MEA: 'MEASUREGEOM', DJO: 'DIMJOGGED', JOG: 'DIMJOGGED',
    TOL: 'TOLERANCE', GDTOL: 'TOLERANCE', DDIM: 'DIMSTYLE', DED: 'DIMEDIT', LTS: 'LTSCALE', LW: 'LWEIGHT', COL: 'COLOR', REN: 'RENAME', W: 'WBLOCK', XR: 'XREF', ED: 'TEXTEDIT', '3A': '3DARRAY', LT: 'LINETYPE', DATUMSYMBOL: 'DATUM', BMAN: 'BATTMAN',
    MLD: 'MLEADER', XC: 'XCLIP', ICL: 'IMAGECLIP' });
})();
