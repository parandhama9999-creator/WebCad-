// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — Updates (v1.2.34): gap-fill commands implemented from scratch.
 *
 * Drawing: 3DPOLY, SOLID (2D filled quad), TRACE2D (2D filled quad; TRACE is the Trace review overlay)
 * Modify:   SETBYLAYER, MLEDIT (multiline), 3DSCALE (uniform/non-uniform Z)
 * Data:     DATAEXTRACTION, ATTEXT, ATTOUT, BREAKLINE (Express-style break), FLATTEN (z=0)
 * Standards: LAYERTRANSLATOR (map names), STDCHECK (rules report)
 * Automation: VL / ActiveX-style shims (vl-load-com, vlax), SYSVDLG stub editor
 * Files:    PDFUNDERLAY (attach PDF page image), OBJOUT (Wavefront OBJ mesh export)
 *
 * All original code. No Autodesk assets. Heavy/protected work stays in JS here;
 * Rust commands in the desktop backend remain authoritative for licence/DWG.
 */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const isPt = (r) => r && typeof r.x === 'number';
  const opt = (r) => (r && r.option) || null;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const f = (v) => Ent.fmt(v);

  /* ================= Drawing ================= */

  function* POLY3D(api) {
    const first = yield req('point', 'Specify start point of 3D polyline');
    if (!isPt(first)) return;
    const pts = [{ x: first.x, y: first.y, z: first.z || 0 }];
    for (;;) {
      api.preview = (c) => [{ type: 'poly3d', pts: [...pts, { x: c.x, y: c.y, z: c.z || 0 }] }];
      const r = yield req('point', 'Specify next point or [Close/Undo]', { base: { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, z: pts[pts.length - 1].z || 0 }, options: pts.length > 2 ? ['Close', 'Undo'] : ['Undo'] });
      if (r == null) break;
      if (opt(r) === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
      if (opt(r) === 'Close') { if (pts.length >= 3) { api.add({ type: 'poly3d', pts, closed: true }); api.log('3D polyline closed.'); } api.preview = null; return; }
      if (!isPt(r)) continue;
      pts.push({ x: r.x, y: r.y, z: r.z || 0 });
    }
    api.preview = null;
    if (pts.length >= 2) { api.add({ type: 'poly3d', pts }); api.log(`3D polyline (${pts.length} vertices).`); }
  }

  function* solidQuad(api, type, label) {
    // Four corners in order; 4th defaults to closing the quad.
    const a = yield req('point', `Specify first corner point of ${label}`);
    if (!isPt(a)) return;
    const b = yield req('point', 'Specify second corner point', { base: a });
    if (!isPt(b)) return;
    const c = yield req('point', 'Specify third corner point', { base: b });
    if (!isPt(c)) return;
    api.preview = (p) => [{ type, pts: [a, b, c, p] }];
    const d = yield req('point', 'Specify fourth corner point', { base: c });
    api.preview = null;
    if (!isPt(d)) return;
    api.add({ type, pts: [a, b, c, d] });
    api.log(`${label} created.`);
  }
  function* SOLIDCMD(api) { yield* solidQuad(api, 'solid2d', 'SOLID (2D filled quad)'); }
  function* TRACECMD(api) { yield* solidQuad(api, 'trace2d', 'TRACE2D'); }

  /* ================= Modify ================= */

  function* SETBYLAYER(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to set BYLAYER');
    if (!ids || !ids.length) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e) continue;
      const t = Ent.clone(e);
      let changed = false;
      // Colour / linetype / lineweight back to layer defaults (remove overrides).
      if (t.color != null) { delete t.color; changed = true; }
      if (t.lt) { delete t.lt; changed = true; }
      if (t.lw != null) { delete t.lw; changed = true; }
      if (changed) { api.replace(id, t); n++; }
    }
    api.log(n ? `${n} object(s) set to BYLAYER (color/linetype/lineweight).` : 'No overrides to clear.');
  }

  /* A multiline drawn with MLINE is two parallel outlines, closed at open ends by a short line across. Found again from any of its
     parts: by its group, or by its shape when the group is gone (a copy, or a file from another program). */
  function multilineAt(api, id) {
    const e = api.get(id); if (!e) return null;
    const path = (q) => (q.type === 'pline' && !(q.bulges || []).some((v) => v) ? q.pts : q.type === 'line' ? [P(q.x1, q.y1), P(q.x2, q.y2)] : null);
    const { mitred } = window.CadoraPlus2, near = (p, q, t) => G.dist(p, q) <= t;
    const group = Object.entries(api.groups()).find(([n, ids]) => n.startsWith('*MLINE') && ids.includes(id));
    const members = group ? group[1].map((k) => api.get(k)).filter(Boolean) : null;
    const pool = (members || api.visibleEntities()).filter((q) => q.layer === e.layer && path(q) && path(q).length > 1 && JSON.stringify(q.plane || null) === JSON.stringify(e.plane || null));
    const lines = pool.filter((q) => q.type === 'line');
    let best = null;
    for (const A of pool) {
      const p = path(A), closed = !!A.closed, u = G.norm(G.sub(p[1], p[0])), n = P(-u.y, u.x);
      if (A.type === 'line' && !members && A.id !== id) continue;
      for (const B of pool) {
        const q = path(B); if (B.id === A.id || q.length !== p.length || !!B.closed !== closed || B.type !== A.type) continue;
        const d = G.dot(G.sub(q[0], p[0]), n), tol = Math.max(1e-6, Math.abs(d) * 1e-5); if (Math.abs(d) < 1e-9 || best && Math.abs(d) >= Math.abs(best.d)) continue;
        if (!mitred(p, d, closed).every((w, i) => near(w, q[i], tol))) continue;
        const across = (i) => lines.find((c) => c.id !== A.id && c.id !== B.id && (near(path(c)[0], p[i], tol) && near(path(c)[1], q[i], tol) || near(path(c)[1], p[i], tol) && near(path(c)[0], q[i], tol)));
        const caps = closed ? [] : [across(0), across(p.length - 1)].filter(Boolean), parts = [A, B, ...caps];
        if (!parts.some((q) => q.id === id) || !members && !closed && caps.length < 2) continue;      // two parallel polylines alone are not a multiline
        best = { a: A, pts: p.map((w) => P(w.x, w.y)), d, closed, capped: closed || caps.length > 0, parts, group: group ? group[0] : null };
      }
    }
    if (best) best.mid = mitred(best.pts, best.d / 2, best.closed);
    return best;
  }
  function* MLEDIT(api) {
    const notOne = 'This is not a multiline. MLEDIT works on multilines drawn with MLINE.';
    const r = yield req('entity', 'Select a multiline edge to edit');
    if (!r || !r.id) return;
    const m = multilineAt(api, r.id); if (!m) { api.log(notOne); return; }
    const o = opt(yield req('keyword', 'Multiline edit [Join/Cut/Delete/Close/Open]', { options: ['Join', 'Cut', 'Delete', 'Close', 'Open'] })); if (!o) return;
    const flat = (p) => (m.a.plane ? Ent.planeFromPlan(m.a.plane, p) : P(p.x, p.y));
    const drop = (q) => { for (const e of q.parts) api.remove(e.id); if (q.group) api.setGroup(q.group, null); };
    const { type, id, pts, closed, bulges, x1, y1, x2, y2, _dxfHandle, ...look } = m.a;
    const put = (mid, shut) => {
      const made = window.CadoraPlus2.mlineEnts(mid, 'zero', Math.abs(m.d), shut).filter((e) => m.capped || e.type !== 'line').map((e) => api.add({ ...look, ...e }));
      let n = 1; while (api.groups()[`*MLINE${n}`]) n++;
      api.setGroup(`*MLINE${n}`, made.map((e) => e.id));
    };
    if (o === 'Delete') { drop(m); api.log('Multiline deleted.'); return; }
    if (o === 'Close' || o === 'Open') {
      if (m.closed === (o === 'Close')) { api.log(`The multiline is already ${o === 'Close' ? 'closed' : 'open'}.`); return; }
      if (o === 'Close' && m.mid.length < 3) { api.log('A multiline needs at least two segments to be closed.'); return; }
      drop(m); put(m.mid, o === 'Close'); api.log(o === 'Close' ? 'Multiline closed.' : 'Multiline opened.'); return;
    }
    if (o === 'Cut') {
      const n = m.mid.length, segs = m.closed ? n : n - 1;
      const at = (p) => {      // place along the middle line: number of the segment and the share of it
        let best = null; for (let i = 0; i < segs; i++) { const a = m.mid[i], b = m.mid[(i + 1) % n], v = G.sub(b, a), t = Math.max(0, Math.min(1, G.dot(G.sub(p, a), v) / Math.max(G.dot(v, v), 1e-18))), q = G.add(a, G.mul(v, t)), d = G.dist(q, p); if (!best || d < best.d) best = { d, s: i + t, q }; }
        return best;
      };
      const p1 = yield req('point', 'Specify cut point on the multiline'); if (!isPt(p1)) return;
      const p2 = yield req('point', 'Specify second point of the gap <no gap>', { base: p1 });
      let a = at(flat(p1)), b = isPt(p2) ? at(flat(p2)) : a;
      if (!m.closed && a.s > b.s) [a, b] = [b, a];
      const piece = (from, to) => {
        const out = [from.q], end = to.s <= from.s + (m.closed ? 1e-9 : 0) ? to.s + (m.closed ? n : 0) : to.s;
        for (let k = Math.floor(from.s) + 1; k < end; k++) out.push(m.mid[k % n]);
        out.push(to.q); return out.filter((q, i) => !i || G.dist(q, out[i - 1]) > 1e-7);
      };
      const parts = (m.closed ? [piece(b, a)] : [piece({ s: 0, q: m.mid[0] }, a), piece(b, { s: n - 1, q: m.mid[n - 1] })]).filter((q) => q.length > 1);
      if (!m.closed && parts.length < 2 && a === b) { api.log('The cut point must lie between the ends of the multiline.'); return; }
      if (!parts.length) { api.log('Nothing would be left. The multiline is unchanged.'); return; }
      drop(m); for (const q of parts) put(q, false);
      api.log(m.closed ? 'The closed multiline is cut open.' : parts.length > 1 ? 'Multiline cut into two parts.' : 'Multiline shortened.'); return;
    }
    const r2 = yield req('entity', 'Select the other multiline to join'); if (!r2 || !r2.id) return;
    const w = multilineAt(api, r2.id);
    if (!w || w.parts.some((e) => m.parts.some((q) => q.id === e.id))) { api.log(w ? 'Select another multiline.' : notOne); return; }
    if (m.closed || w.closed) { api.log('A closed multiline has no end to join.'); return; }
    if (Math.abs(Math.abs(m.d) - Math.abs(w.d)) > Math.max(1e-6, Math.abs(m.d) * 1e-5)) { api.log(`The multilines differ in width (${Ent.fmt(Math.abs(m.d))} and ${Ent.fmt(Math.abs(w.d))}).`); return; }
    if (JSON.stringify(m.a.plane || null) !== JSON.stringify(w.a.plane || null)) { api.log('The multilines lie on different planes.'); return; }
    const back = (q) => q.slice().reverse();
    const [p, q] = [[m.mid, w.mid], [m.mid, back(w.mid)], [w.mid, m.mid], [back(w.mid), m.mid]].sort((s, t) => G.dist(s[0][s[0].length - 1], s[1][0]) - G.dist(t[0][t[0].length - 1], t[1][0]))[0];
    let mid = [...p, ...(G.dist(p[p.length - 1], q[0]) < 1e-6 ? q.slice(1) : q)];
    const k = p.length - 1, straight = (i) => i > 0 && i < mid.length - 1 && Math.abs(G.cross(G.norm(G.sub(mid[i], mid[i - 1])), G.norm(G.sub(mid[i + 1], mid[i])))) < 1e-9 && G.dot(G.sub(mid[i], mid[i - 1]), G.sub(mid[i + 1], mid[i])) > 0;
    for (const i of [k + 1, k]) if (straight(i)) mid = mid.filter((x, j) => j !== i);      // a straight joint needs no corner
    drop(m); drop(w); put(mid, false); api.log('Multilines joined.');
  }

  function scaleEntityZ(e, s, bz = 0) {
    const t = Ent.clone(e);
    if (e.type === 'solid') {
      const S3 = window.Solid3D;
      const mz = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, s, 0, 0, 0, bz * (1 - s), 1];
      t.m = S3 && S3.mmul ? S3.mmul(mz, e.m || S3.I4) : mz;
      // Non-uniform scaling is not representable in OCC gp_Trsf.SetValues(); rebuild world mesh instead.
      if (t.brep) { delete t.brep; if (S3 && S3.world) { const w = S3.world(t); t.mesh = { v: Array.from(w.v), t: Array.from(w.t) }; delete t.edges; t.m = S3.I4; } }
    } else if (e.type === 'poly3d') {
      t.pts = e.pts.map((q) => ({ ...q, z: bz + ((q.z || 0) - bz) * s }));
    } else if (e.type === 'helix') {
      t.z = bz + ((e.z || 0) - bz) * s;
      t.h = (e.h || 0) * s;
    } else if (e.z != null || e.type === 'insert') {
      t.z = bz + ((e.z || 0) - bz) * s;
    }
    return t;
  }
  function* SCALE3D(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to scale in 3D');
    if (!ids || !ids.length) return;
    const k = yield req('keyword', 'Scale affects [UniformZ/ZOnly] <UniformZ>', { options: ['UniformZ', 'ZOnly'], default: { option: 'UniformZ' } });
    const mode = opt(k) || 'UniformZ';
    const base = yield req('point', 'Specify base point'); if (!isPt(base)) return;
    const bz = base.z || 0;
    const orig = ids.map((id) => api.get(id));
    let copy = false;
    const apply = (s) => {
      for (const e of orig) {
        let t;
        if (mode === 'ZOnly') t = scaleEntityZ(e, s, bz);
        else {
          const S3 = window.Solid3D;
          if (e.type === 'solid' && S3 && S3.mmul && S3.translate) {
            const bx = base.x, by = base.y;
            const M = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, bx * (1 - s), by * (1 - s), bz * (1 - s), 1];
            t = { ...Ent.clone(e), m: S3.mmul(M, e.m || S3.I4) };
          } else if (e.type === 'helix') {
            t = Ent.transform(e, G.mScale(base, s));
            t.z = bz + ((e.z || 0) - bz) * s;
            if (t.plane && Ent.hasPlane && Ent.hasPlane(t)) t.plane = { ...t.plane, o: { ...t.plane.o, z: (t.plane.o.z || 0) * s + bz * (1 - s) } };
          } else {
            const m2 = G.mScale(base, s);
            t = Ent.transform(e, m2);
            if (e.type === 'poly3d') t.pts = t.pts.map((q, i) => ({ ...q, z: bz + (((e.pts[i] && e.pts[i].z) || 0) - bz) * s }));
            else if (e.z != null || e.type === 'insert') t.z = bz + ((e.z || 0) - bz) * s;
            if (t.plane && Ent.hasPlane && Ent.hasPlane(t)) t.plane = { ...t.plane, o: { ...t.plane.o, z: (t.plane.o.z || 0) * s + bz * (1 - s) } };
          }
        }
        if (copy) { delete t.id; api.add(t); } else api.replace(e.id, t);
      }
      api.log(`${ids.length} object(s) scaled (${mode === 'ZOnly' ? 'Z only' : 'uniform 3D'} by ${f(s)}).`);
    };
    for (;;) {
      const s = yield req('distance', `Specify scale factor${copy ? ' (copy)' : ''}`, { base, options: ['Copy', 'Reference'] });
      if (opt(s) === 'Copy') { copy = !copy; continue; }
      if (opt(s) === 'Reference') {
        const r1 = yield req('distance', 'Specify reference length <1>', { default: 1 });
        if (typeof r1 !== 'number' || r1 <= 0) return;
        const n = yield req('distance', 'Specify new length', { base });
        if (typeof n !== 'number' || n <= 0) return;
        apply(n / r1); return;
      }
      if (typeof s !== 'number' || s <= 0) return;
      apply(s); return;
    }
  }

  /* ================= Data ================= */

  function escCsv(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function entityRow(e, blocks) {
    const b = e.type === 'insert' && blocks ? (blocks[e.name] || {}) : {};
    const atts = (b.ents || []).filter((k) => k.type === 'attdef');
    const vals = {};
    for (const a of atts) vals[a.tag] = e.attribs && e.attribs[a.tag] != null ? String(e.attribs[a.tag]) : (a.def || '');
    return {
      type: e.type, layer: e.layer || '0', name: e.name || '', kind: e.kind || '',
      color: e.color != null ? e.color : 'BYLAYER', linetype: e.lt || 'BYLAYER',
      attribs: vals,
    };
  }
  function* DATAEXTRACTION(api) {
    const w = W();
    const ents = api.allEntities ? api.allEntities() : (w.doc.entities || []);
    const blocks = api.blocks ? api.blocks() : (w.doc.blocks || {});
    // Options: Current / Selection / BlocksOnly / All
    const k = yield req('keyword', 'Data extraction from [Current/Selection/Blocks] <Current>', { options: ['Current', 'Selection', 'Blocks'], default: { option: 'Current' } });
    const mode = opt(k) || 'Current';
    let list = ents;
    if (mode === 'Selection') {
      const ids = yield* Commands.selectObjects(api, 'Select objects to extract');
      if (!ids || !ids.length) return;
      list = ids.map((id) => api.get(id)).filter(Boolean);
    } else if (mode === 'Blocks') list = ents.filter((e) => e.type === 'insert');
    const rows = list.map((e) => entityRow(e, blocks));
    const tags = [...new Set(rows.flatMap((r) => Object.keys(r.attribs)))].sort();
    const head = ['Type', 'Layer', 'Block', 'Kind', 'Color', 'Linetype', ...tags];
    const csv = [head.join(','), ...rows.map((r) => [r.type, r.layer, r.name, r.kind, r.color, r.linetype, ...tags.map((t) => r.attribs[t])].map(escCsv).join(','))].join('\r\n') + '\r\n';
    const name = 'cadora-dataextraction.csv';
    give(api, name, csv, 'text/csv', `DATAEXTRACTION: ${rows.length} row(s) -> ${name} (${tags.length} attribute column(s)).`);
    // Also drop a table on the drawing when asked via on-screen count.
    api.log(`Columns: ${head.join(', ')}`, 'muted');
  }
  function attRows(api, blocksOnly) {
    const w = W(); const ents = api.allEntities ? api.allEntities() : (w.doc.entities || []);
    const blocks = api.blocks ? api.blocks() : (w.doc.blocks || {});
    const rows = [];
    for (const e of ents) {
      if (e.type !== 'insert') continue;
      if (blocksOnly && !(blocks[e.name] || {}).ents) continue;
      rows.push(entityRow(e, blocks));
    }
    return rows;
  }
  const give = (api, name, data, mime, say) => (api.deliver ? api.deliver(name, data, mime, () => api.log(say)) : (api.download(name, data, mime), api.log(say)));      // told only when the file has been written
  function* ATTEXT(api) {
    const rows = attRows(api, false);
    const csv = ['Block,Layer,Tag,Value', ...rows.flatMap((r) => Object.entries(r.attribs).map(([t, v]) => [r.name, r.layer, t, v].map(escCsv).join(',')))].join('\r\n') + '\r\n';
    give(api, 'cadora-attributes.csv', csv, 'text/csv', `ATTEXT: ${rows.length} block reference(s) -> cadora-attributes.csv`);
  }
  function* ATTOUT(api) {
    const rows = attRows(api, false);
    const txt = rows.map((r) => `${r.name}  [${r.layer}]  ${Object.entries(r.attribs).map(([k, v]) => `${k}=${v}`).join('  ')}`).join('\n');
    give(api, 'cadora-attributes.txt', txt, 'text/plain', `ATTOUT: ${rows.length} block reference(s) -> cadora-attributes.txt`);
  }

  function* BREAKLINE(api) {
    // Express-style: break the object at two points (gap). Works on lines/plines.
    const r = yield req('entity', 'Select object to break'); if (!r || !r.id) return;
    const e = api.get(r.id);
    const p1 = yield req('point', 'Specify first break point', { base: r.pt || undefined }); if (!isPt(p1)) return;
    const p2 = yield req('point', 'Specify second break point', { base: p1 }); if (!isPt(p2)) return;
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
      const t1 = G.projT(p1, a, b), t2 = G.projT(p2, a, b);
      const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
      if (lo < 0 || hi > 1 || hi - lo < 1e-9) { api.log('Break points must lie on the line, in order.'); return; }
      api.remove(e.id);
      if (lo > 1e-9) api.add({ ...e, x2: G.lerp(a, b, lo).x, y2: G.lerp(a, b, lo).y });
      if (hi < 1 - 1e-9) api.add({ ...e, x1: G.lerp(a, b, hi).x, y1: G.lerp(a, b, hi).y });
      api.log('Line broken (gap removed).');
      return;
    }
    if (e.type === 'pline' && e.pts.length >= 2) {
      const nearIdx = (p) => { let bi = 0, bd = Infinity; e.pts.forEach((q, i) => { const d = G.dist(q, p); if (d < bd) { bd = d; bi = i; } }); return bi; };
      const i1 = nearIdx(p1), i2 = nearIdx(p2);
      const lo = Math.min(i1, i2), hi = Math.max(i1, i2);
      if (hi - lo < 1) { api.log('Pick two different break points.'); return; }
      api.remove(e.id);
      const head = e.pts.slice(0, lo + 1), tail = e.pts.slice(hi);
      if (head.length >= 2) api.add({ ...e, pts: head, closed: false });
      if (tail.length >= 2) api.add({ ...e, pts: tail, closed: false });
      api.log('Polyline broken (gap section removed).');
      return;
    }
    api.log('BREAKLINE works on lines and polylines in this build.');
  }

  function* FLATTEN(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to flatten (Z to 0)');
    if (!ids || !ids.length) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e) continue;
      const t = Ent.clone(e);
      let changed = false;
      const zero = (o) => { if (o && o.z != null && o.z !== 0) { o.z = 0; changed = true; } };
      zero(t);
      if (Array.isArray(t.pts)) t.pts.forEach((q) => zero(q));
      if (Array.isArray(t.loops)) t.loops.forEach((l) => l.forEach((q) => zero(q)));
      if (e.type === 'poly3d') { changed = true; }
      if (changed) { api.replace(id, t); n++; }
    }
    api.log(`${n} object(s) flattened to Z=0.`);
  }

  /* ================= Standards ================= */

  function* LAYERTRANSLATOR(api) {
    const w = W(); const d = w.doc;
    const k = yield req('keyword', 'Layer Standard [Map/Check] <Map>', { options: ['Map', 'Check'], default: { option: 'Map' } });
    const mode = opt(k) || 'Map';
    if (mode === 'Check') { yield* STDCHECK(api, true); return; }
    const rules = [];
    for (;;) {
      const from = yield req('string', 'From layer (empty = done)'); const a = String(from || '').trim();
      if (!a) break;
      const toRaw = yield req('string', `To standard layer for "${a}"`); const b = String(toRaw || '').trim();
      if (!b) break;
      rules.push([a, b]);
    }
    if (!rules.length) { api.log('No mapping entered.'); return; }
    const map = new Map(rules.map(([a, b]) => [a.toUpperCase(), b]));
    let objs = 0, layersMapped = 0;
    const fixList = (list) => { for (const e of list || []) { const cur = e.layer || '0'; const to = map.get(String(cur).toUpperCase()); if (to && to !== cur) { e.layer = to; objs++; } } };
    fixList(d.entities);
    (d.layouts || []).forEach((L) => fixList(L.ents));
    Object.values(d.blocks || {}).forEach((b) => fixList(b.ents));
    for (const [from, to] of rules) {
      if (!d.layers.some((l) => l.name.toUpperCase() === to.toUpperCase())) { d.layers.push(w.newLayer(to)); }
      const idx = d.layers.findIndex((l) => l.name.toUpperCase() === from.toUpperCase());
      if (idx >= 0 && from.toUpperCase() !== to.toUpperCase()) { d.layers.splice(idx, 1); layersMapped++; }
      if (d.currentLayer && d.currentLayer.toUpperCase() === from.toUpperCase()) d.currentLayer = to;
    }
    api.markDirty(); w.refreshAll && w.refreshAll();
    api.log(`LAYERTRANSLATOR: ${rules.length} mapping(s), ${objs} object(s) moved, ${layersMapped} layer(s) removed.`);
  }

  function* STDCHECK(api, quiet) {
    const w = W(); const d = w.doc;
    const issues = [];
    const stdLayers = new Set((w.S && w.S.standardLayers) || []);
    const required = (w.S && w.S.standardLayers) || ['0'];
    for (const e of d.entities || []) {
      if (e._proxy) continue;
      const ln = e.layer || '0';
      if (stdLayers.size && !stdLayers.has(ln)) issues.push(`Object #${e.id != null ? e.id : '?'} (${e.type}) on non-standard layer "${ln}".`);
      if (e.type === 'text' || e.type === 'mtext') {
        const txt = String(e.text || '');
        if (!txt.trim()) issues.push(`Empty ${e.type.toUpperCase()} #${e.id}.`);
      }
      if (e.type === 'dim' && e.dimstyle && d.dimStyles && !d.dimStyles[e.dimstyle]) issues.push(`Dimension #${e.id} uses missing style "${e.dimstyle}".`);
      if (e.type === 'insert' && e.name && d.blocks && !d.blocks[e.name]) issues.push(`Block reference #${e.id} -> missing block "${e.name}".`);
    }
    for (const ln of required) if (ln !== '0' && !(d.layers || []).some((l) => l.name.toUpperCase() === String(ln).toUpperCase())) issues.push(`Standard layer "${ln}" is missing.`);
    const badLw = (d.layers || []).filter((l) => l.lw != null && !(l.lw >= 0 && l.lw <= 2.11));
    for (const l of badLw) issues.push(`Layer "${l.name}" has an invalid lineweight.`);
    if (issues.length) {
      issues.slice(0, 40).forEach((m) => api.log('STDCHECK: ' + m, 'err'));
      if (issues.length > 40) api.log(`STDCHECK: …and ${issues.length - 40} more.`, 'muted');
    } else api.log('STDCHECK: no issues found. Drawing passes the built-in rules.');
    api.log(`STDCHECK: ${issues.length} issue(s).`, issues.length ? 'err' : 'muted');
    return issues;
  }

  /* ================= Automation / LISP shims ================= */

  function* SYSVDLG(api) {
    const w = W();
    const L = window.Lisp;
    const names = L && L.varNames ? L.varNames() : [];
    api.log('System variables (SETVAR changes one):', 'muted');
    if (L) for (const n of names) { let v; try { v = L.getvar(n); } catch (e) { v = '?'; } api.log(`  ${n} = ${L.show ? L.show(v, true) : v}`, 'mono'); }
    const name = yield req('string', 'System variable name (or Enter to close)');
    const n = String(name || '').trim().toUpperCase();
    if (!n) return;
    if (!L) { api.log('System variables are not available.', 'err'); return; }
    if (!L.varNames().includes(n)) { api.log(`Unknown system variable "${n}".`, 'err'); return; }
    const cur = L.getvar(n);
    const shown = L.show ? L.show(cur, true) : String(cur);
    const v = yield req('string', `Enter new value for ${n} <${shown}>`, { default: shown });
    if (v == null || String(v).trim() === '') return;
    const txt = String(v).trim(), val = /^[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?$/.test(txt) ? Number(txt) : txt;
    try { L.setvar(n, val); api.log(`${n} = ${L.show ? L.show(L.getvar(n), true) : val}`); } catch (e) { api.log(`${n}: ${(e && e.message) || e}`, 'err'); }
  }

  function* SETVAR(api) {
    const L = window.Lisp;
    if (!L || !L.getvar) { api.log('System variables are not available.', 'err'); return; }
    const name = yield req('string', 'Enter variable name or [?] to list');
    if (name == null) return;
    const n = String(name).trim().toUpperCase();
    if (!n) return;
    if (n === '?') {
      const names = L.varNames();
      api.log(`${names.length} system variable(s):`, 'muted');
      for (const k of names) { let v; try { v = L.getvar(k); } catch (e) { v = '?'; } api.log(`  ${k} = ${L.show ? L.show(v, true) : v}`, 'mono'); }
      return;
    }
    const cur = L.getvar(n);
    if (cur == null) { api.log(`Unknown variable "${n}". Type SETVAR then ? for the list.`, 'err'); return; }
    const shown = L.show ? L.show(cur, true) : String(cur);
    const v = yield req('string', `Enter new value for ${n} <${shown}>`, { default: shown });
    if (v == null || String(v).trim() === '') return;
    const txt = String(v).trim(), val = /^[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?$/.test(txt) ? Number(txt) : txt;
    try { L.setvar(n, val); api.log(`${n} = ${L.show ? L.show(L.getvar(n), true) : val}`); } catch (e) { api.log(`${n}: ${(e && e.message) || e}`, 'err'); }
  }

  /* ================= Files ================= */

  /* a page of a PDF as a picture behind the drawing: to scale, not editable (PDFIMPORT makes lines and text of it) */
  function* PDFUNDERLAY(api) {
    const { pickFile, readPDF, waitFor } = window.CadoraPlus2;
    const file = yield* waitFor(pickFile('.pdf,application/pdf')); if (!file) return;
    api.log(`Reading ${file.name}…`, 'muted');
    let pdf; try { pdf = yield* waitFor(file.arrayBuffer().then((b) => readPDF(new Uint8Array(b)))); } catch (e) { api.log(`This PDF cannot be read: ${(e && e.message) || e}`, 'err'); return; }
    try {
      let no = 1;
      if (pdf.numPages > 1) { const v = yield req('number', `Enter page number (1-${pdf.numPages}) <1>`, { default: 1 }); if (typeof v !== 'number') return; no = Math.min(pdf.numPages, Math.max(1, Math.round(v))); }
      let pic; try { pic = yield* waitFor(pageImage(pdf, no)); } catch (e) { api.log(`Page ${no} cannot be shown: ${(e && e.message) || e}`, 'err'); return; }
      const mk = (p, s) => ({ type: 'image', x: p.x, y: p.y, w: pic.w * s, h: pic.h * s, rot: 0, src: pic.src, name: `${file.name}, page ${no}`, layer: 'PDF_Underlay' });
      const frame = (p, s) => ({ type: 'pline', closed: true, pts: [P(p.x, p.y), P(p.x + pic.w * s, p.y), P(p.x + pic.w * s, p.y + pic.h * s), P(p.x, p.y + pic.h * s)] });
      api.preview = (c) => [frame(c, 1)];
      const at = yield req('point', 'Specify insertion point <0,0>', { default: P(0, 0) }), p = isPt(at) ? at : P(0, 0);
      api.preview = () => [frame(p, 1)];
      const sc = yield req('number', 'Specify scale factor (1 = size of the paper) <1>', { default: 1 }), s = typeof sc === 'number' && sc > 0 ? sc : 1;
      api.preview = null;
      if (!api.layerExists('PDF_Underlay')) api.addLayer('PDF_Underlay', 8);
      const e = api.add(mk(p, s)); api.reorder([e.id], 'back');
      api.log(`PDFUNDERLAY: page ${no} of ${file.name} placed behind the drawing, ${Ent.len(pic.w * s)} x ${Ent.len(pic.h * s)}, layer PDF_Underlay.`);
    } finally { api.preview = null; if (pdf.destroy) pdf.destroy(); }
  }
  async function pageImage(pdf, no) {      // about 200 dots per inch, less for very large sheets: the picture is kept in the drawing file
    const page = await pdf.getPage(no), v1 = page.getViewport({ scale: 1 }), k = Math.min(200 / 72, 4200 / Math.max(v1.width, v1.height)), vp = page.getViewport({ scale: k });
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
    const png = c.toDataURL('image/png'), jpg = png.length > 1.5e6 ? c.toDataURL('image/jpeg', 0.85) : png;      // line work is smallest as PNG, a photograph as JPEG
    return { src: jpg.length < png.length ? jpg : png, w: v1.width * 25.4 / 72 / Ent.mm(), h: v1.height * 25.4 / 72 / Ent.mm() };
  }

  function collectMesh(e, out, blocks) {
    if (!e) return;
    if (e.type === 'insert') {
      const def = blocks && blocks[e.name];
      if (def) {
        // Approximate: explode children (2D prims only) — solids inside blocks keep their matrices via Ent.children when available.
        try {
          const kids = typeof Ent !== 'undefined' && Ent.children ? Ent.children(e) : (def.ents || []);
          for (const k of kids) collectMesh(k, out, blocks);
        } catch (err) { /* ignore */ }
      }
      return;
    }
    if (e.type === 'solid') {
      if (e.pmesh && e.pmesh.v && e.pmesh.f) {
        const M = e.m || (window.Solid3D && Solid3D.I4);
        const vp = e.pmesh.v.map(([x, y, z]) => M ? {
          x: M[0] * x + M[4] * y + M[8] * z + M[12],
          y: M[1] * x + M[5] * y + M[9] * z + M[13],
          z: M[2] * x + M[6] * y + M[10] * z + M[14],
        } : { x, y, z });
        for (const fc of e.pmesh.f) if (fc.length >= 3) out.push({ v: fc.map((i) => vp[i]) });
        return;
      }
      const m = window.Solid3D && Solid3D.world ? Solid3D.world(e) : e.mesh;
      if (m && m.v && m.t && m.t.length >= 3) {
        const vtx = (i) => ({ x: m.v[3 * i], y: m.v[3 * i + 1], z: m.v[3 * i + 2] });
        for (let i = 0; i < m.t.length; i += 3) out.push({ v: [vtx(m.t[i]), vtx(m.t[i + 1]), vtx(m.t[i + 2])] });
        return;
      }
    }
  }
  function* OBJOUT(api) {
    const w = W();
    const ids = yield* Commands.selectObjects(api, 'Select solids/objects for OBJ export');
    if (!ids || !ids.length) return;
    const blocks = api.blocks ? api.blocks() : (w.doc.blocks || {});
    const faces = [];
    for (const id of ids) collectMesh(api.get(id), faces, blocks);
    if (!faces.length) { api.log('OBJOUT: no mesh geometry found in the selection.'); return; }
    const verts = new Map(), mm = Ent.mm(), n = (v) => (mm === 1 ? v : +(v * mm).toPrecision(12));      // in millimetres, like STL: the file names no unit
    const keyOf = (p) => `${p.x},${p.y},${p.z || 0}`;
    const lines = ['# Cadora OBJ export', 'o WebCADSelection'];
    const idx = new Map();
    let vi = 1;
    for (const f of faces) {
      const ids2 = f.v.map((p) => {
        const k = keyOf(p);
        if (!idx.has(k)) { idx.set(k, vi++); lines.push(`v ${n(p.x)} ${n(p.y)} ${n(p.z || 0)}`); }
        return idx.get(k);
      });
      if (ids2.length >= 3) lines.push('f ' + ids2.join(' '));
    }
    const text = lines.join('\n') + '\n';
    give(api, 'cadora-selection.obj', text, 'text/plain', `OBJOUT: ${faces.length} face(s), ${idx.size} vertices -> cadora-selection.obj`);
  }

  /* ================= Dynamic-block authoring extensions ================= */

  function* BPARAMETER2(api) {
    // Extended authoring: Polar / XY / Alignment / Lookup / Scale / Array actions.
    const be = W().blockEditInfo && W().blockEditInfo();
    if (!be) { api.log('BPARAMETER extensions work in the Block Editor (BEDIT first).'); return; }
    be.dyn = be.dyn || { params: [] };
    const used = new Set(be.dyn.params.map((p) => p.name));
    const nextName = (b) => { let i = 1; while (used.has(b + i)) i++; return b + i; };
    const k = yield req('keyword', 'Parameter type [Polar/XY/Alignment/Lookup/Scale/Array]', { options: ['Polar', 'XY', 'Alignment', 'Lookup', 'Scale', 'Array'] });
    const t = opt(k); if (!t) return;
    const baseName = t === 'Polar' ? 'PolarDist' : t === 'XY' ? 'XYDist' : t === 'Alignment' ? 'Alignment' : t === 'Lookup' ? 'Lookup' : t === 'Scale' ? 'ScaleFactor' : 'ArrayCount';
    const nm0 = nextName(baseName);
    const nr = yield req('string', `Enter parameter name <${nm0}>`, { default: nm0 });
    const name = String(nr || nm0).trim() || nm0;
    if (used.has(name)) { api.log(`A parameter named ${name} already exists.`); return; }
    const a = yield req('point', 'Specify base point'); if (!isPt(a)) return;
    const ids = yield req('select', 'Select objects for the action <all>');
    if (t === 'Polar') {
      const b = yield req('point', 'Specify end point (grip end)', { base: a }); if (!isPt(b)) return;
      be.dyn.params.push({ type: 'polar', name, base: a, end: b, sel: ids && ids.length ? ids : null });
    } else if (t === 'XY') {
      const b = yield req('point', 'Specify end point', { base: a }); if (!isPt(b)) return;
      be.dyn.params.push({ type: 'xy', name, base: a, end: b, sel: ids && ids.length ? ids : null });
    } else if (t === 'Alignment') {
      be.dyn.params.push({ type: 'alignment', name, a, sel: ids && ids.length ? ids : null });
    } else if (t === 'Lookup') {
      const vals = [];
      for (;;) {
        const v = yield req('string', vals.length ? 'Next lookup value or <done>' : 'First lookup value');
        const s = String(v || '').trim(); if (!s) break;
        vals.push(s);
      }
      if (vals.length < 2) { api.log('Lookup needs at least two values.'); return; }
      be.dyn.params.push({ type: 'lookup', name, values: vals, def: vals[0], sel: ids && ids.length ? ids : null });
    } else if (t === 'Scale') {
      be.dyn.params.push({ type: 'scaleAction', name, a, sel: ids && ids.length ? ids : null });
    } else {
      const n = yield req('number', 'Items per row <2>', { default: 2 });
      const count = Math.max(1, Math.round(typeof n === 'number' ? n : 2));
      be.dyn.params.push({ type: 'arrayAction', name, a, count, sel: ids && ids.length ? ids : null });
    }
    api.markDirty();
    api.log(`${t} parameter ${name} added. BSAVE to apply.`);
  }

  /* ================= DIMREASSOC ================= */

  /* a line that rises is measured as it is seen in plan */
  const inPlan = (e) => (e && e.type === 'line' && typeof Commands !== 'undefined' && Commands.seenInPlan ? Commands.seenInPlan(e) : e);
  /* Endpoint i of a line (0 = start, 1 = end) or polyline vertex (explicit ref.vi, or 0 = first, 1 = last). */
  function endpointOf(e, refOrIdx) {
    if (!e) return null;
    const isObj = typeof refOrIdx === 'object' && refOrIdx != null;
    const i = isObj ? refOrIdx.i : refOrIdx;
    const vi = isObj ? refOrIdx.vi : null;
    e = inPlan(e);
    if (e.type === 'line') return i === 0 ? P(e.x1, e.y1) : P(e.x2, e.y2);
    if (e.type === 'pline' && e.pts && e.pts.length) {
      const idx = vi != null && e.pts[vi] ? vi : (i === 0 ? 0 : e.pts.length - 1);
      const q = e.pts[idx];
      return q ? P(q.x, q.y) : null;
    }
    return null;
  }
  /* Index of the endpoint of `e` nearest to point `p`. */
  function nearestEndIndex(e, p) {
    const a = endpointOf(e, 0), b = endpointOf(e, 1);
    if (!a || !b) return null;
    return G.dist(a, p) <= G.dist(b, p) ? 0 : 1;
  }
  /* Nearest polyline vertex index to `p` within `tol` (null if none). */
  function nearestPlineVertex(e, p, tol = 1e-4) {
    if (!e || e.type !== 'pline' || !e.pts || !e.pts.length) return null;
    let best = null, bd = tol;
    for (let k = 0; k < e.pts.length; k++) {
      const d = G.dist(e.pts[k], p);
      if (d <= bd) { bd = d; best = k; }
    }
    return best;
  }
  /* Curve descriptor { cx, cy, r, a1?, a2? } for a circle, arc, or polyline arc segment. */
  function curveOf(e, ref) {
    if (!e) return null;
    if (e.type === 'circle') return { cx: e.cx, cy: e.cy, r: e.r };
    if (e.type === 'arc') return { cx: e.cx, cy: e.cy, r: e.r, a1: e.a1, a2: e.a2 };
    if (e.type === 'pline' && ref && ref.seg != null && typeof Ent !== 'undefined' && Ent.explode) {
      const segs = Ent.explode(e);
      const s = segs && segs[ref.seg];
      if (s && s.type === 'arc') return { cx: s.cx, cy: s.cy, r: s.r, a1: s.a1, a2: s.a2 };
    }
    return null;
  }
  const sameCurve = (a, b) => !!a && !!b
    && Math.abs(a.cx - b.cx) < 1e-6 && Math.abs(a.cy - b.cy) < 1e-6 && Math.abs((a.r || 0) - (b.r || 0)) < 1e-6
    && (a.a1 == null || b.a1 == null || (Math.abs(a.a1 - b.a1) < 1e-6 && Math.abs(a.a2 - b.a2) < 1e-6));

  /* Builds an `assoc` object linking a linear/aligned dim's endpoints p1/p2 to `id` (or matching scene geometry). */
  function assocForEnds(list, id, a, b) {
    if (!Array.isArray(list) || !a || !b) return null;
    const matchEnt = (e0, pt) => {
      const e = inPlan(e0); if (!e || (e.type !== 'line' && e.type !== 'pline')) return null;
      if (e.type === 'line') {
        if (Math.hypot(e.x1 - pt.x, e.y1 - pt.y) < 1e-4) return { id: e.id, i: 0, at: P(e.x1, e.y1) };
        if (Math.hypot(e.x2 - pt.x, e.y2 - pt.y) < 1e-4) return { id: e.id, i: 1, at: P(e.x2, e.y2) };
        return null;
      }
      const vi = nearestPlineVertex(e, pt, 1e-4);
      if (vi == null) return null;
      const q = e.pts[vi];
      return { id: e.id, i: vi === 0 ? 0 : 1, vi, at: P(q.x, q.y) };
    };
    const src = id != null ? list.find((x) => x.id === id) : null;
    let p1 = src ? matchEnt(src, a) : null;
    let p2 = src ? matchEnt(src, b) : null;
    if (!p1 || !p2) {
      for (const e of list) {
        if (!p1) p1 = matchEnt(e, a);
        if (!p2) p2 = matchEnt(e, b);
        if (p1 && p2) break;
      }
    }
    if (!p1 && !p2) return null;
    return { ...(p1 ? { p1 } : {}), ...(p2 ? { p2 } : {}) };
  }
  /* Builds an `assoc` object linking a radial/diameter/arcl dim to a circle, arc, or pline arc segment. */
  function assocForCurve(list, id, seg) {
    if (!Array.isArray(list) || !seg) return null;
    const c = { cx: seg.cx, cy: seg.cy, r: seg.r, ...(seg.a1 != null ? { a1: seg.a1, a2: seg.a2 } : {}) };
    const src = id != null ? list.find((x) => x.id === id) : null;
    if (src && (src.type === 'circle' || src.type === 'arc')) {
      return { obj: { id: src.id, at: { cx: src.cx, cy: src.cy, r: src.r, ...(src.a1 != null ? { a1: src.a1, a2: src.a2 } : {}) } } };
    }
    if (src && src.type === 'pline' && typeof Ent !== 'undefined' && Ent.explode) {
      const segs = Ent.explode(src) || [];
      const si = segs.findIndex((s) => s.type === 'arc' && sameCurve(s, c));
      if (si >= 0) return { obj: { id: src.id, seg: si, at: c } };
    }
    if (src == null) {
      for (const e of list) {
        if ((e.type === 'circle' || e.type === 'arc') && sameCurve(e, c)) {
          return { obj: { id: e.id, at: { cx: e.cx, cy: e.cy, r: e.r, ...(e.a1 != null ? { a1: e.a1, a2: e.a2 } : {}) } } };
        }
      }
    }
    return null;
  }

  /* Keeps associated dimensions (linear/aligned endpoints and radial/diameter/arcl curves) synced with their
   * source objects. Runs after edits and is idempotent. If only the dimension itself moved/detached without
   * its source changing, that association is dropped (like AutoCAD). Missing sources leave the dim alone. */
  function syncDimAssoc(list) {
    if (!list.some((d) => d.type === 'dim' && d.assoc)) return [];
    const byId = new Map(list.map((e) => [e.id, e]));
    const near = (p, q) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
    const moved = [];
    list.forEach((d, j) => {
      if (d.type !== 'dim' || !d.assoc) return;
      const next = { ...d }, assoc = {};
      let followed = false, edited = false;
      for (const [k, xk, yk] of [['p1', 'x1', 'y1'], ['p2', 'x2', 'y2']]) {
        const ref = d.assoc[k];
        if (!ref) continue;
        const q = endpointOf(byId.get(ref.id), ref);
        if (!q) { assoc[k] = ref; continue; }
        const anchor = P(d[xk], d[yk]);
        if (!near(anchor, q)) {
          if (ref.at && near(ref.at, q)) { edited = true; continue; }
          next[xk] = q.x; next[yk] = q.y; followed = true;
        }
        if (!ref.at || !near(ref.at, q)) edited = true;
        assoc[k] = { id: ref.id, i: ref.i, ...(ref.vi != null ? { vi: ref.vi } : {}), at: q };
      }
      if (followed) {
        /* the dimension line keeps its offset from the midpoint of the two origins */
        next.ox = (d.ox || 0) + (next.x1 + next.x2 - d.x1 - d.x2) / 2;
        next.oy = (d.oy || 0) + (next.y1 + next.y2 - d.y1 - d.y2) / 2;
      }
      if (d.assoc.obj) {
        const ref = d.assoc.obj;
        const cur = curveOf(byId.get(ref.id), ref);
        if (!cur) {
          assoc.obj = ref;
        } else {
          const isArcL = d.kind === 'arcl';
          const cxK = isArcL ? 'cx' : 'x1', cyK = isArcL ? 'cy' : 'y1';
          const dimC = {
            cx: d[cxK] != null ? d[cxK] : d.x1,
            cy: d[cyK] != null ? d[cyK] : d.y1,
            r: d.r,
            ...(isArcL ? { a1: d.a1, a2: d.a2 } : {}),
          };
          const curAt = { cx: cur.cx, cy: cur.cy, r: cur.r, ...(cur.a1 != null ? { a1: cur.a1, a2: cur.a2 } : {}) };
          if (!sameCurve(dimC, cur)) {
            if (ref.at && sameCurve(ref.at, cur)) {
              edited = true;
            } else {
              const dx = (d.ox != null ? d.ox : dimC.cx) - dimC.cx;
              const dy = (d.oy != null ? d.oy : dimC.cy) - dimC.cy;
              const sc = (d.r || 0) > 1e-9 && Math.hypot(dx, dy) > 1e-9 ? cur.r / d.r : 1;
              next[cxK] = cur.cx; next[cyK] = cur.cy; next.r = cur.r;
              if (cur.a1 != null && (isArcL || d.a1 != null)) { next.a1 = cur.a1; next.a2 = cur.a2; }
              next.ox = cur.cx + dx * sc;
              next.oy = cur.cy + dy * sc;
              followed = true;
              edited = true;
              assoc.obj = { id: ref.id, ...(ref.seg != null ? { seg: ref.seg } : {}), at: curAt };
            }
          } else {
            if (!ref.at || !sameCurve(ref.at, cur)) edited = true;
            assoc.obj = { id: ref.id, ...(ref.seg != null ? { seg: ref.seg } : {}), at: curAt };
          }
        }
      }
      if (!followed && !edited) return;
      if (followed) { moved.push(d.id); if (typeof Ent !== 'undefined' && Ent.keepDimText) Ent.keepDimText(d, next); }
      if (assoc.p1 || assoc.p2 || assoc.obj) next.assoc = assoc; else delete next.assoc;
      list[j] = next;
    });
    return moved;
  }

  /* Parses a pure numeric dimension edit (e.g. "120", "R75", "Ø150", "180.5"); returns model-space positive
   * number, or null if the input contains custom text overrides ("100 TYP", "<>", etc.). */
  function parseDimNumericValue(dimEnt, raw) {
    if (!dimEnt || raw == null) return null;
    let s = String(raw).trim();
    if (!s || s === '<>') return null;
    if (dimEnt.kind === 'rad') s = s.replace(/^R\s*/i, '');
    else if (dimEnt.kind === 'dia') s = s.replace(/^(?:%%c|[Ø⌀])\s*/i, '');
    else if (dimEnt.kind === 'ang') s = s.replace(/\s*°$/, '');
    s = s.trim();
    if (!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
    const v = parseFloat(s);
    if (!Number.isFinite(v) || v <= 1e-6) return null;
    const lfac = (dimEnt.kind !== 'ang' && typeof Ent !== 'undefined' && Ent.dimStyleOf)
      ? (Ent.dimStyleOf(dimEnt).lfac || 1)
      : 1;
    return v / lfac;
  }

  /* Drives the linked source object(s) when a dimension's numeric value is edited (bidirectional sync).
   * Anchor rule: lines/polylines fix p1 and move p2 (or opposite rectangle edge); circles/arcs fix center
   * and update radius. Runs syncDimAssoc(list) afterwards so sibling dims also update. */
  function driveDimChange(list, dimEnt, val, opts = {}) {
    if (!Array.isArray(list) || !dimEnt || dimEnt.type !== 'dim' || !Number.isFinite(val) || val <= 1e-6) return false;
    const cloneEnt = (e) => (typeof Ent !== 'undefined' && Ent.clone ? Ent.clone(e) : JSON.parse(JSON.stringify(e)));
    const dimWas = { ...dimEnt };
    const putEnt = (ent) => {
      if (!ent || ent.id == null) return;
      const idx = list.findIndex((x) => x.id === ent.id);
      if (idx >= 0) list[idx] = { ...ent };
    };
    const isRectPline = (e) => {
      if (!e || e.type !== 'pline' || !e.closed || !e.pts || e.pts.length !== 4) return false;
      for (let k = 0; k < 4; k++) {
        const a = e.pts[(k + 3) % 4], b = e.pts[k], c = e.pts[(k + 1) % 4];
        const v1 = G.sub(b, a), v2 = G.sub(c, b);
        const l1 = Math.hypot(v1.x, v1.y), l2 = Math.hypot(v2.x, v2.y);
        if (l1 < 1e-6 || l2 < 1e-6) return false;
        if (Math.abs(G.dot(v1, v2)) > 1e-4 * l1 * l2) return false;
      }
      return true;
    };

    if (dimEnt.kind === 'rad' || dimEnt.kind === 'dia' || dimEnt.kind === 'arcl') {
      const isArcL = dimEnt.kind === 'arcl';
      const newR = opts.rawRadius ? val
        : dimEnt.kind === 'dia' ? val / 2
          : isArcL ? (val / Math.max(G.arcSpan(dimEnt.a1, dimEnt.a2), 1e-9))
            : val;
      if (!Number.isFinite(newR) || newR <= 1e-6) return false;
      const cxK = isArcL ? 'cx' : 'x1', cyK = isArcL ? 'cy' : 'y1';
      const dcx = dimEnt[cxK] != null ? dimEnt[cxK] : dimEnt.x1;
      const dcy = dimEnt[cyK] != null ? dimEnt[cyK] : dimEnt.y1;
      const ref = dimEnt.assoc && dimEnt.assoc.obj;
      let src = ref ? list.find((x) => x.id === ref.id) : null;
      if (!src && !dimEnt._disassoc) {
        src = list.find((x) => (x.type === 'circle' || x.type === 'arc') && sameCurve(x, { cx: dcx, cy: dcy, r: dimEnt.r }));
      }
      if (src && (src.type === 'circle' || src.type === 'arc')) {
        const upd = cloneEnt(src);
        upd.r = newR;
        putEnt(upd);
      }
      const oldR = dimEnt.r || newR;
      const sc = oldR > 1e-9 ? newR / oldR : 1;
      const dx = (dimEnt.ox != null ? dimEnt.ox : dcx) - dcx;
      const dy = (dimEnt.oy != null ? dimEnt.oy : dcy) - dcy;
      dimEnt.r = newR;
      dimEnt.ox = dcx + dx * sc;
      dimEnt.oy = dcy + dy * sc;
      if (src && (src.type === 'circle' || src.type === 'arc')) {
        dimEnt.assoc = {
          ...(dimEnt.assoc || {}),
          obj: { id: src.id, at: { cx: src.cx, cy: src.cy, r: newR, ...(src.a1 != null ? { a1: src.a1, a2: src.a2 } : {}) } },
        };
      }
      putEnt(dimEnt);
      syncDimAssoc(list);
      const synced = list.find((x) => x.id === dimEnt.id);
      if (synced && synced !== dimEnt) Object.assign(dimEnt, synced);
      return true;
    }

    if (dimEnt.kind) return false;

    const dg = typeof Ent !== 'undefined' && Ent.dimGeom ? Ent.dimGeom(dimEnt) : null;
    const p1 = P(dimEnt.x1, dimEnt.y1), p2 = P(dimEnt.x2, dimEnt.y2);
    const u = dg ? dg.u : G.norm(G.sub(p2, p1));
    if (!u || Math.hypot(u.x, u.y) < 1e-9) return false;
    const curProj = G.dot(G.sub(p2, p1), u);
    const sgn = curProj >= -1e-9 ? 1 : -1;
    const delta = G.mul(u, sgn * val - curProj);
    if (Math.hypot(delta.x, delta.y) > 1e-9) {
      let assoc = dimEnt.assoc ? { ...dimEnt.assoc } : null;
      if ((!assoc || (!assoc.p1 && !assoc.p2)) && !dimEnt._disassoc) {
        const auto = assocForEnds(list, null, p1, p2);
        if (auto) { assoc = auto; dimEnt.assoc = auto; }
      }
      const ref1 = assoc && assoc.p1, ref2 = assoc && assoc.p2;
      const src2 = ref2 ? list.find((x) => x.id === ref2.id) : null;
      if (src2 && src2.type === 'line') {
        if (!ref1 || ref1.id !== ref2.id || ref1.i !== ref2.i) {
          const upd = cloneEnt(src2);
          if (ref2.i === 0) { upd.x1 += delta.x; upd.y1 += delta.y; }
          else { upd.x2 += delta.x; upd.y2 += delta.y; }
          putEnt(upd);
        }
      } else if (src2 && src2.type === 'pline' && src2.pts && src2.pts.length) {
        const vi2 = ref2.vi != null && src2.pts[ref2.vi] ? ref2.vi : (ref2.i === 0 ? 0 : src2.pts.length - 1);
        const vi1 = ref1 && ref1.id === src2.id
          ? (ref1.vi != null && src2.pts[ref1.vi] ? ref1.vi : (ref1.i === 0 ? 0 : src2.pts.length - 1))
          : null;
        if (vi1 == null || vi1 !== vi2) {
          const upd = cloneEnt(src2);
          const idxs = new Set([vi2]);
          if (isRectPline(upd)) {
            for (const nb of [(vi2 + 1) % 4, (vi2 + 3) % 4]) {
              if (nb === vi1) continue;
              const edge = G.sub(upd.pts[nb], upd.pts[vi2]);
              const elen = Math.hypot(edge.x, edge.y);
              if (elen > 1e-6 && Math.abs(G.dot(edge, u)) < 1e-4 * elen) idxs.add(nb);
            }
          }
          for (const k of idxs) { upd.pts[k].x += delta.x; upd.pts[k].y += delta.y; }
          putEnt(upd);
        }
      }
      dimEnt.x2 = p2.x + delta.x;
      dimEnt.y2 = p2.y + delta.y;
      dimEnt.ox = (dimEnt.ox || 0) + delta.x / 2;
      dimEnt.oy = (dimEnt.oy || 0) + delta.y / 2;
      if (dimEnt.assoc && dimEnt.assoc.p2) {
        dimEnt.assoc = { ...dimEnt.assoc, p2: { ...dimEnt.assoc.p2, at: P(dimEnt.x2, dimEnt.y2) } };
      }
    }
    if (typeof Ent !== 'undefined' && Ent.keepDimText) Ent.keepDimText(dimWas, dimEnt);      // text placed by hand goes along
    putEnt(dimEnt);
    syncDimAssoc(list);
    const synced = list.find((x) => x.id === dimEnt.id);
    if (synced && synced !== dimEnt) Object.assign(dimEnt, synced);
    return true;
  }

  function* DIMREASSOC(api) {
    const r = yield req('entity', 'Select a dimension to re-associate');
    if (!r || !r.id) return;
    const d = api.get(r.id);
    if (!d || d.type !== 'dim' || (d.kind && d.kind !== 'rad' && d.kind !== 'dia' && d.kind !== 'arcl')) {
      api.log('DIMREASSOC works on linear, aligned, radial, diameter, and arc length dimensions.');
      return;
    }
    if (!api.editable(d.id)) { api.log('That dimension is on a locked layer.'); return; }
    const next = { ...d, assoc: { ...(d.assoc || {}) } };
    delete next._disassoc;
    if (d.kind === 'rad' || d.kind === 'dia' || d.kind === 'arcl') {
      const o = yield req('entity', 'Select arc or circle to associate');
      if (!o || !o.id) return;
      const tgt = api.get(o.id);
      const hit = assocForCurve(tgt ? [tgt] : [], tgt && tgt.id, Ent.segAt(tgt, o.pt || P(d.x1, d.y1)));
      if (!hit) { api.log('Select a circle, arc, or polyline arc segment.'); return; }
      next.assoc = { ...next.assoc, ...hit };
      api.replace(d.id, next);
      api.log('Dimension re-associated with curve.');
      return;
    }
    const origins = [['p1', 'first', d.x1, d.y1], ['p2', 'second', d.x2, d.y2]];
    for (const [key, label] of origins) {
      const o = yield req('entity', `Select object for the ${label} extension line origin`);
      if (!o || !o.id) continue;
      const tgt = api.get(o.id);
      if (!tgt || tgt.id === d.id) continue;
      const pt = P(key === 'p1' ? d.x1 : d.x2, key === 'p1' ? d.y1 : d.y2);
      const vi = tgt.type === 'pline' ? nearestPlineVertex(tgt, pt, 1e9) : null;
      const i = tgt.type === 'pline' ? (vi === 0 ? 0 : 1) : nearestEndIndex(tgt, pt);
      if (i == null) { api.log(`The ${label} origin needs a line or polyline.`); continue; }
      next.assoc[key] = { id: tgt.id, i, ...(vi != null ? { vi } : {}) };
    }
    if (!next.assoc.p1 && !next.assoc.p2) { api.log('No dimension origin was associated.'); return; }
    api.replace(d.id, next);
    api.log('Dimension re-associated: it follows its referenced endpoints when they move.');
  }

  /* ================= Attribute import and xref binding ================= */

  /* Minimal RFC 4180 CSV parser: quoted fields, "" escapes, CRLF or LF line ends. */
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => !(r.length === 1 && r[0] === ''));
  }

  /* ATTEXT writes one row per attribute: Block,Layer,Tag,Value. Rows of one block reference come
   * out in order and a tag never repeats inside one reference, so a repeated tag starts the next. */
  function groupAttRows(rows) {
    const refs = []; const seen = new Set(); let cur = null;
    for (const r of rows) {
      if (r.length < 4 || (r[0] === 'Block' && r[2] === 'Tag')) continue;
      const [block, layer, tag, value] = r;
      if (!cur || cur.block !== block || cur.layer !== layer || seen.has(tag)) {
        cur = { block, layer, attribs: {} }; refs.push(cur); seen.clear();
      }
      seen.add(tag); cur.attribs[tag] = value;
    }
    return refs;
  }

  const waitForPromise = (promise) => Commands.waitFor(promise);
  function pickCsv() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.csv,text/csv'; inp.style.display = 'none';
      inp.addEventListener('change', () => { const fl = inp.files[0]; inp.remove(); resolve(fl || null); });
      inp.addEventListener('cancel', () => { inp.remove(); resolve(null); });
      document.body.appendChild(inp); inp.click();
    });
  }

  function* ATTIN(api) {
    const file = yield* waitForPromise(pickCsv());
    if (!file) return;
    const text = yield* waitForPromise(file.text());
    const refs = groupAttRows(parseCsv(text));
    if (!refs.length) { api.log('ATTIN: the file has no attribute rows (expected the ATTEXT CSV layout).'); return; }
    const queues = new Map();
    for (const r of refs) {
      const k = r.block + '\u0000' + r.layer;
      if (!queues.has(k)) queues.set(k, []);
      queues.get(k).push(r);
    }
    let updated = 0, locked = 0;
    for (const e of api.allEntities().filter((x) => x.type === 'insert')) {
      const q = queues.get((e.name || '') + '\u0000' + (e.layer || '0'));
      if (!q || !q.length) continue;
      const ref = q.shift();
      if (!api.editable(e.id)) { locked++; continue; }
      api.replace(e.id, { ...e, attribs: { ...(e.attribs || {}), ...ref.attribs } });
      updated++;
    }
    const left = [...queues.values()].reduce((n, q) => n + q.length, 0);
    api.log(`ATTIN: ${updated} block reference(s) updated from ${refs.length} record(s).${left ? ` ${left} record(s) had no matching block reference.` : ''}${locked ? ` ${locked} reference(s) on locked layers were left unchanged.` : ''}`);
  }

  function* BINDXREF(api) {
    const blocks = api.blocks();
    const names = Object.keys(blocks).filter((n) => blocks[n] && blocks[n].xref);
    if (!names.length) { api.log('No external references in this drawing.'); return; }
    api.log(`External references: ${names.join(', ')}`);
    const r = yield req('string', 'Xref name to bind (* = all)', { default: '*' });
    if (typeof r !== 'string' || !r.trim()) return;
    const want = r.trim().toUpperCase();
    const hit = names.filter((n) => want === '*' || n.toUpperCase() === want);
    if (!hit.length) { api.log(`No xref named ${r.trim()}.`); return; }
    for (const n of hit) { delete blocks[n].xref; delete blocks[n].xrefPath; }
    api.markDirty();
    api.log(`Bound ${hit.length} xref(s): ${hit.join(', ')}. They are now ordinary blocks.`);
  }

  /* ================= Express-style tools ================= */

  function* MOCORO(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects');
    if (!ids || !ids.length) return;
    let base = yield req('point', 'Specify base point'); if (!isPt(base)) return;
    const apply = (m) => ids.forEach((id) => api.replace(id, Ent.transform(api.get(id), m)));
    for (;;) {
      const k = yield req('keyword', 'Enter an option [Move/Copy/Rotate/Scale/Base/eXit] <eXit>', { options: ['Move', 'Copy', 'Rotate', 'Scale', 'Base', 'eXit'] });
      const o = opt(k);
      if (!o || o === 'eXit') return;
      if (o === 'Rotate') {
        const a = yield req('angle', 'Specify rotation angle', { base });
        if (typeof a === 'number') apply(G.mRotate(base, G.rad(a)));
        continue;
      }
      if (o === 'Scale') {
        const v = yield req('distance', 'Specify scale factor', { base });
        if (typeof v === 'number' && v > 0) apply(G.mScale(base, v));
        continue;
      }
      const p = yield req('point', o === 'Base' ? 'Specify new base point' : 'Specify second point', { base });
      if (!isPt(p)) continue;
      if (o === 'Base') { base = p; continue; }
      const m = G.mTranslate(p.x - base.x, p.y - base.y);
      if (o === 'Move') { apply(m); base = p; continue; }
      for (const id of ids) { const t = Ent.transform(api.get(id), m); delete t.id; api.add(t); }
    }
  }

  /* A line or arc as a one-segment polyline with the same properties (arc: bulges[0] = tan(sweep/4)). */
  function toPolyline(e) {
    if (e.type === 'pline') return Ent.clone(e); if (Ent.openCurve(e) !== e) return Ent.openCurve(e);
    const t = Ent.clone(e);
    if (e.type === 'line') {
      for (const k of ['x1', 'y1', 'x2', 'y2']) delete t[k];
      return { ...t, type: 'pline', closed: false, pts: [P(e.x1, e.y1), P(e.x2, e.y2)] };
    }
    if (e.type === 'arc') {
      for (const k of ['cx', 'cy', 'r', 'a1', 'a2']) delete t[k];
      const c = P(e.cx, e.cy);
      return { ...t, type: 'pline', closed: false, pts: [G.polar(c, e.a1, e.r), G.polar(c, e.a2, e.r)], bulges: [Math.tan(G.arcSpan(e.a1, e.a2) / 4), 0] };
    }
    return null;
  }

  function* MPEDIT(api) {
    const ids = yield* Commands.selectObjects(api, 'Select lines, arcs and polylines');
    if (!ids || !ids.length) return;
    const usable = ids.filter((id) => ['line', 'arc', 'pline'].includes(api.get(id).type));
    if (!usable.length) { api.log('MPEDIT works on lines, arcs and polylines.'); return; }
    const k = yield req('keyword', 'Enter an option [Pline/Close/Open]', { options: ['Pline', 'Close', 'Open'] });
    const o = opt(k); if (!o) return;
    let n = 0;
    for (const id of usable) {
      const t = toPolyline(api.get(id));
      if (o === 'Close') { if (t.pts.length < 3 && !(t.bulges || []).some(Boolean)) continue; t.closed = true; }
      if (o === 'Open') t.closed = false;
      api.replace(id, t); n++;
    }
    api.log(`MPEDIT: ${n} object(s) updated.`);
  }

  function* EXOFFSET(api) {
    const d = yield req('distance', `Specify offset distance <${f(api.S.offsetDist)}>`, { default: api.S.offsetDist });
    if (typeof d !== 'number' || d <= 0) return;
    api.S.offsetDist = d;
    const k = yield req('keyword', 'Put offset objects on layer [Source/Current] <Current>', { options: ['Source', 'Current'], default: { option: 'Current' } });
    const toCurrent = (opt(k) || 'Current') === 'Current';
    for (;;) {
      api.preview = null;
      const r = yield req('entity', 'Select object to offset or <exit>');
      if (!r || !r.id) return;
      const e = api.get(r.id);
      if (!['line', 'circle', 'arc', 'pline'].includes(Ent.openCurve(e).type)) { api.log('Cannot offset that object.'); continue; }
      api.preview = (c) => { const t = Ent.offset(e, d, c); return t ? [t] : []; };
      const side = yield req('point', 'Specify point on side to offset');
      api.preview = null;
      if (!isPt(side)) return;
      const t = Ent.offset(e, d, side);
      if (!t) { api.log('Offset not possible.'); continue; }
      if (toCurrent) t.layer = api.currentLayer();
      api.add(t);
    }
  }

  /* ================= Layout viewports ================= */

  /* Scale and view centre that show the same model space as `master`, lined up across the sheet. */
  function alignedView(master, other) {
    const mx = (master.x1 + master.x2) / 2, my = (master.y1 + master.y2) / 2;
    const ox = (other.x1 + other.x2) / 2, oy = (other.y1 + other.y2) / 2;
    return { k: master.k, cx: master.cx + (ox - mx) / master.k, cy: master.cy + (oy - my) / master.k };
  }

  function* VPSYNC(api) {
    const r = yield req('entity', 'Select the master viewport');
    if (!r || !r.id) return;
    const master = api.get(r.id);
    if (!master || master.type !== 'vport') { api.log('VPSYNC needs a layout viewport (switch to a layout tab first).'); return; }
    const ids = yield* Commands.selectObjects(api, 'Select viewports to align with the master');
    if (!ids) return;
    let n = 0, locked = 0;
    for (const id of ids) {
      const v = api.get(id);
      if (!v || v.type !== 'vport' || v.id === master.id) continue;
      if (v.locked) { locked++; continue; }
      api.replace(id, { ...v, ...alignedView(master, v) }); n++;
    }
    api.log(`VPSYNC: ${n} viewport(s) aligned.${locked ? ` ${locked} locked viewport(s) skipped.` : ''}`);
  }

  /* ================= Customisation and plotting ================= */

  const ALIAS_STORE = 'webcad.userAliases';
  function readUserAliases() {
    try { const v = JSON.parse(localStorage.getItem(ALIAS_STORE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /* Why an alias cannot be added, or '' when it can. Built-in names are never overridden. */
  function aliasProblem(alias, command, user) {
    if (!/^[A-Z0-9_-]{1,12}$/.test(alias)) return 'An alias is 1 to 12 letters, digits, - or _.';
    if (has(Commands.defs, alias) || (has(Commands.aliases, alias) && !has(user, alias))) return `${alias} is already a command or a built-in alias.`;
    if (W() && W().isImmediate && W().isImmediate(alias)) return `${alias} is already a command.`;
    if (!has(Commands.defs, command)) return `Unknown command ${command || '(none)'}.`;
    return '';
  }
  function* ALIASEDIT(api) {
    const k = yield req('keyword', 'Command aliases [Add/Remove/List] <List>', { options: ['Add', 'Remove', 'List'], default: { option: 'List' } });
    const o = opt(k) || 'List';
    const user = readUserAliases();
    if (o === 'List') {
      const list = Object.entries(user);
      api.log(list.length ? list.map(([a, c]) => `  ${a} = ${c}`).join('\n') : 'No user aliases defined.', 'mono');
      return;
    }
    const a = yield req('string', 'Alias');
    if (typeof a !== 'string' || !a.trim()) return;
    const alias = a.trim().toUpperCase();
    if (o === 'Remove') {
      if (!has(user, alias)) { api.log(`${alias} is not a user alias.`); return; }
      delete user[alias]; delete Commands.aliases[alias];
    } else {
      const c = yield req('string', 'Command it starts');
      if (typeof c !== 'string') return;
      const command = c.trim().toUpperCase();
      const problem = aliasProblem(alias, command, user);
      if (problem) { api.log(problem); return; }
      user[alias] = command; Commands.aliases[alias] = command;
    }
    try { localStorage.setItem(ALIAS_STORE, JSON.stringify(user)); } catch (e) { api.log('The alias works now but could not be saved.'); return; }
    api.log(o === 'Remove' ? `Alias ${alias} removed.` : `Alias ${alias} added.`);
  }

  function* PLOTSTAMP(api) {
    const on = !!(api.S.plot && api.S.plot.stamp);
    const k = yield req('keyword', `Plot stamp [ON/OFF] <${on ? 'ON' : 'OFF'}>`, { options: ['ON', 'OFF'] });
    if (!opt(k)) return;
    api.S.plot.stamp = opt(k) === 'ON';
    api.markDirty();
    api.log(`Plot stamp is ${opt(k)}: drawing name, date and sheet are printed at the bottom left.`);
  }

  /* Register everything. */
  Object.assign(Commands.defs, {
    MOCORO: [MOCORO, 'Move, copy, rotate and scale in one command'],
    MPEDIT: [MPEDIT, 'Edit several lines, arcs and polylines at once'],
    EXOFFSET: [EXOFFSET, 'Offset objects onto the source or current layer'],
    VPSYNC: [VPSYNC, 'Align layout viewports with a master viewport'],
    ALIASEDIT: [ALIASEDIT, 'Add, remove and list your own command aliases'],
    PLOTSTAMP: [PLOTSTAMP, 'Print drawing name, date and sheet on plots'],
    ATTIN: [ATTIN, 'Import block attribute values from an ATTEXT CSV file'],
    BINDXREF: [BINDXREF, 'Bind external references into the drawing as ordinary blocks'],
    DIMREASSOC: [DIMREASSOC, 'Re-associate a linear/aligned dimension with the objects it measures'],
    POLY3D: [POLY3D, '3D polyline through 3D points (x,y,z)'],
    '3DPOLY': [POLY3D, '3D polyline through 3D points (x,y,z)'],
    SOLID: [SOLIDCMD, 'Filled quadrilateral SOLID (2D)'],
    // TRACE is the Trace review overlay (cadora-ux.js, Start tab button); the filled quad has its own name
    TRACE2D: [TRACECMD, 'Filled quadrilateral trace (2D)'],
    SETBYLAYER: [SETBYLAYER, 'Set selected objects to BYLAYER color/linetype/lineweight'],
    MLEDIT: [MLEDIT, 'Edit a multiline: join/cut/delete/close/open'],
    SCALE3D: [SCALE3D, 'Scale objects in 3D (uniform or Z-only)'],
    DATAEXTRACTION: [DATAEXTRACTION, 'Extract object/block data to CSV'],
    ATTEXT: [ATTEXT, 'Extract block attributes to a CSV file'],
    ATTOUT: [ATTOUT, 'Write block attributes to a text file'],
    BREAKLINE: [BREAKLINE, 'Break a line/polyline with a gap (Express-style)'],
    FLATTEN: [FLATTEN, 'Flatten selected objects to Z=0'],
    LAYERTRANSLATOR: [LAYERTRANSLATOR, 'Translate layer names to a standard (Map/Check)'],
    STDCHECK: [function* (api) { yield* STDCHECK(api); }, 'Check the drawing against built-in CAD standards rules'],
    SYSVDLG: [SYSVDLG, 'System variable list and editor'],
    SETVAR: [SETVAR, 'Lists, shows or changes a system variable'],
    PDFUNDERLAY: [PDFUNDERLAY, 'Attach a PDF page as an underlay reference'],
    OBJOUT: [OBJOUT, 'Export selected solids as Wavefront OBJ'],
    BPARAMETER2: [BPARAMETER2, 'Dynamic block authoring: Polar/XY/Alignment/Lookup/Scale/Array actions'],
  });
  Object.assign(Commands.aliases, {
    '3DP': 'POLY3D',
    '3DSCALE': 'SCALE3D',
  });

  /* saved user aliases; a name that has since become built in is left alone */
  const saved = readUserAliases();
  for (const [a, c] of Object.entries(saved)) if (!has(Commands.aliases, a) && !has(Commands.defs, a) && has(Commands.defs, c)) Commands.aliases[a] = c;

  window.WebCADUpdates = {
    scaleEntityZ, syncDimAssoc, parseCsv, groupAttRows, toPolyline, alignedView, aliasProblem,
    assocForEnds, assocForCurve, parseDimNumericValue, driveDimChange,
  };
})();
