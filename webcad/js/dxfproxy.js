/* Cadora — display-only graphics for DXF/DWG objects Cadora keeps verbatim but cannot edit
   (MLINE, 3DFACE, WIPEOUT, block-content MULTILEADER, ACAD_TABLE, TOLERANCE, POLYFACE meshes ...).
   LEADER and text MULTILEADER are opened as editable leaders (toLeader).
   The records themselves stay untouched in doc.dxfRaw so a save writes them back unchanged;
   this module only turns them into simple lines / text / block references for drawing. */
const DxfProxy = (() => {
  const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const pt = (x, y) => ({ x, y });
  const first = (g, code, def) => { for (const [c, v] of g) if (c === code) return v; return def; };

  function common(g) {
    const o = { layer: String(first(g, 8, '0')) };
    const c = first(g, 62); if (c != null && +c >= 0 && +c < 256) o.color = +c;
    const tc = first(g, 420); if (tc != null && String(tc).trim() && Number.isInteger(+tc) && +tc >= 0 && +tc <= 0xffffff) o.trueColor = +tc;
    return o;
  }
  const styleName = (g) => String(first(g, 3, '')).trim().replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) || 'Standard';
  const plain = (s) => String(s || '')
    .replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/[{}]/g, '').replace(/\\~/g, ' ')
    .replace(/%%v/gi, ' | ').replace(/%%[cdp]/gi, (m) => ({ c: '⌀', d: '°', p: '±' })[m[2].toLowerCase()]).trim();

  function face3d(g, o, out) {
    const P = [0, 1, 2, 3].map((i) => pt(num(first(g, 10 + i)), num(first(g, 20 + i))));
    const inv = parseInt(first(g, 70, '0'), 10) || 0;
    for (let i = 0; i < 4; i++) {
      const a = P[i], b = P[(i + 1) % 4];
      if ((inv >> i) & 1) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-12) continue;
      out.push({ ...o, type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }

  function wipeout(g, o, out) {
    const ins = pt(num(first(g, 10)), num(first(g, 20)));
    const u = pt(num(first(g, 11)), num(first(g, 21))), v = pt(num(first(g, 12)), num(first(g, 22)));
    const sz = pt(num(first(g, 13, 1)) || 1, num(first(g, 23, 1)) || 1);
    let cl = [];
    for (let k = 0; k < g.length; k++) if (g[k][0] === 14) cl.push(pt(num(g[k][1]), k + 1 < g.length && g[k + 1][0] === 24 ? num(g[k + 1][1]) : 0));
    if (cl.length === 2) cl = [cl[0], pt(cl[1].x, cl[0].y), cl[1], pt(cl[0].x, cl[1].y)];
    if (cl.length < 3) cl = [pt(-0.5, -0.5), pt(sz.x - 0.5, -0.5), pt(sz.x - 0.5, sz.y - 0.5), pt(-0.5, sz.y - 0.5)];
    // clip vertices are in pixel space (origin at the centre of the first pixel, Y down)
    const pts = cl.map((c) => { const s = c.x + 0.5, t = sz.y - (c.y + 0.5); return pt(ins.x + u.x * s + v.x * t, ins.y + u.y * s + v.y * t); });
    out.push({ ...o, type: 'pline', pts, closed: true });
  }

  /* An OLE2FRAME is a picture pasted into the drawing (from Paint, Word, a scanner ...): the bitmap sits inside an
     OLE compound file. It is shown as an image over its frame; the record itself stays in the file unchanged. */
  function ole2frame(g, o, out) {
    if (typeof Ole === 'undefined') return;
    const c = Ole.frameCorners(g);
    if (!c || !(c.x2 > c.x1) || !(c.y2 > c.y1)) return;
    const pic = Ole.framePicture(g);
    if (!pic) return;
    out.push({ ...o, type: 'image', x: c.x1, y: c.y1, w: c.x2 - c.x1, h: c.y2 - c.y1, rot: 0, src: Ole.dataUrl(pic), name: 'OLE picture' });
  }

  function mline(g, o, out) {
    const closed = ((parseInt(first(g, 71, '0'), 10) || 0) & 2) !== 0;
    const verts = [];
    let k = 0;
    while (k < g.length && g[k][0] !== 11) k++;
    while (k < g.length && g[k][0] === 11) {
      const v = { p: pt(num(g[k][1]), 0), m: pt(0, 0), offs: [] };
      k++;
      for (; k < g.length && g[k][0] !== 11; k++) {
        const [c, val] = g[k];
        if (c === 21) v.p.y = num(val);
        else if (c === 13) v.m.x = num(val);
        else if (c === 23) v.m.y = num(val);
        else if (c === 74) {   // element parameters: the first is the offset along the miter direction
          const n = parseInt(val, 10) || 0, ps = [];
          for (let j = 0; j < n && k + 1 < g.length && g[k + 1][0] === 41; j++) ps.push(num(g[++k][1]));
          v.offs.push(ps.length ? ps[0] : 0);
        }
      }
      verts.push(v);
    }
    if (verts.length < 2) return;
    const nEl = verts.reduce((n, v) => Math.max(n, v.offs.length), 0);
    for (let e = 0; e < nEl; e++) {
      const pts = verts.map((v) => { const d = v.offs[e] || 0; return pt(v.p.x + v.m.x * d, v.p.y + v.m.y * d); });
      out.push({ ...o, type: 'pline', pts, closed });
    }
    if (!closed) {   // end caps
      for (const v of [verts[0], verts[verts.length - 1]]) {
        if (v.offs.length < 2) continue;
        const lo = v.offs.reduce((a, b) => Math.min(a, b), Infinity), hi = v.offs.reduce((a, b) => Math.max(a, b), -Infinity);
        out.push({ ...o, type: 'line', x1: v.p.x + v.m.x * lo, y1: v.p.y + v.m.y * lo, x2: v.p.x + v.m.x * hi, y2: v.p.y + v.m.y * hi });
      }
    }
  }

  function mleader(g, o, out) {
    let depth = [], lp = null, dog = null, dogLen = 0, line = null, txt = null, tloc = null, th = 2.5;
    for (let k = 0; k < g.length; k++) {
      const [c, v] = g[k];
      if (c === 302 && String(v) === 'LEADER{') { depth.push('L'); lp = null; dog = null; dogLen = 0; continue; }
      if (c === 304 && String(v) === 'LEADER_LINE{') { depth.push('LL'); line = []; continue; }
      if (c === 300 && String(v) === 'CONTEXT_DATA{') { depth.push('C'); continue; }
      if (c === 305 || c === 303 || c === 301) {
        const d = depth.pop();
        if (d === 'LL' && line) {
          const pts = lp ? [...line, lp] : line;
          if (pts.length >= 2) out.push({ ...o, type: 'pline', pts, closed: false });
          line = null;
        } else if (d === 'L' && lp && dog && dogLen > 0) {
          out.push({ ...o, type: 'line', x1: lp.x, y1: lp.y, x2: lp.x + dog.x * dogLen, y2: lp.y + dog.y * dogLen });
        }
        continue;
      }
      const top = depth[depth.length - 1];
      const y = k + 1 < g.length ? num(g[k + 1][1]) : 0;
      if (top === 'LL' && c === 10) line.push(pt(num(v), y));
      else if (top === 'L' && c === 10) lp = pt(num(v), y);
      else if (top === 'L' && c === 11) dog = pt(num(v), y);
      else if (top === 'L' && c === 40) dogLen = num(v);
      else if (top === 'C' && c === 304) txt = plain(v);
      else if (top === 'C' && c === 12) tloc = pt(num(v), y);
      else if (top === 'C' && c === 41) th = num(v) || th;
    }
    if (txt && tloc) out.push({ ...o, type: 'text', x: tloc.x, y: tloc.y - th, h: th, rot: 0, text: txt, align: 'left', style: 'Standard' });
  }

  /* classic LEADER (R13-2007 QLEADER): vertex path with an optional arrowhead; its text is a separate MTEXT */
  function leader(g, o, out, doc) {
    const pts = [];
    for (let k = 0; k < g.length; k++) if (g[k][0] === 10) pts.push(pt(num(g[k][1]), k + 1 < g.length && g[k + 1][0] === 20 ? num(g[k + 1][1]) : 0));
    if (pts.length < 2) return;
    out.push({ ...o, type: 'pline', pts, closed: false });
    if ((parseInt(first(g, 71, '1'), 10) || 0) === 0) return;   // no arrowhead
    const ds = doc && doc.dimStyles ? (doc.dimStyles[styleName(g)] || doc.dimStyles.Standard) : null;
    let asz = ds ? (+ds.asz || 2.5) * (+ds.scale || 1) : 2.5;
    for (let k = 0; k < g.length - 1; k++) if (g[k][0] === 1070 && String(g[k][1]) === '41' && g[k + 1][0] === 1040) asz = num(g[k + 1][1]) * (ds ? +ds.scale || 1 : 1);   // DIMASZ override
    const a = pts[0], b = pts[1], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-12) return;
    const s = Math.min(asz, L / 2), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, w = s / 6;
    const q = pt(a.x + ux * s, a.y + uy * s);
    out.push({ ...o, type: 'hatch', pattern: 'SOLID', loops: [[a, pt(q.x - uy * w, q.y + ux * w), pt(q.x + uy * w, q.y - ux * w)]] });
  }

  function table(g, o, out, doc) {
    const name = first(g, 2);
    if (!name || !doc.blocks || !doc.blocks[name]) return;
    out.push({ ...o, type: 'insert', name: String(name), x: num(first(g, 10)), y: num(first(g, 20)), sx: 1, sy: 1, rot: 0 });
  }

  // GD&T font letters used by feature control frames
  const GDT = { a: '\u2220', b: '\u27c2', c: '\u23e5', d: '\u2313', e: '\u25cb', f: '\u2225', g: '\u232d', h: '\u2197', i: '\u232f', j: '\u2316', k: '\u2312', l: '\u24c1', m: '\u24c2', n: '\u2300', p: '\u24c5', r: '\u25ce', s: '\u24c8', t: '\u2330', u: '\u23e4' };
  function tolerance(g, o, out) {
    const src = String(first(g, 1, '')).replace(/\{\\Fgdt;([a-z])\}/gi, (m, ch) => GDT[ch.toLowerCase()] || ch);
    const rows = src.split(/\^ ?J|\r?\n/).map((r) => plain(r).replace(/(\s*\|\s*)+$/, '').replace(/\|\s*(?=\|)/g, '')).filter(Boolean);
    if (!rows.length) return;
    const dx = num(first(g, 11, 1)), dy = num(first(g, 21, 0)), rot = Math.atan2(dy, dx || 1);
    const x0 = num(first(g, 10)), y0 = num(first(g, 20)), h = 2.5;
    rows.forEach((t, i) => {
      const off = -1.25 - i * 2 * h;
      out.push({ ...o, type: 'text', x: x0 - off * Math.sin(rot), y: y0 + off * Math.cos(rot), h, rot, text: t, align: 'left', style: 'Standard' });
    });
  }

  /* TOLERANCE (feature control frame) as an editable Cadora tolerance: { x, y, rot, h, rows, dimstyle }.
     rows: one array of cells per frame row, in AutoCAD's cell order (symbol, tolerance 1, tolerance 2,
     datum 1-3); empty cells are kept so the frame is written back with the same layout.
     GD&T font codes ({\Fgdt;j}) become the Unicode GD&T characters; Ø is the diameter sign. */
  function tolCells(src) {
    return String(src || '').split(/\^ ?J|\r?\n/).map((row) => row.split(/%%v/i).map((cell) => plain(
      cell.replace(/\{\\Fgdt;([a-z])\}/gi, (m, ch) => (ch.toLowerCase() === 'n' ? 'Ø' : (GDT[ch.toLowerCase()] || ch)))
        .replace(/%%c/gi, 'Ø')).replace(/⌀/g, 'Ø').trim()));
  }
  const GDT_CODE = Object.fromEntries(Object.entries(GDT).map(([k, v]) => [v, k]));
  /* rows back to the AutoCAD TOLERANCE string (rows separated by a line break) */
  function tolString(rows) {
    return (rows || []).map((cells) => (cells || []).map((c) => String(c || '')
      .replace(/[Ø⌀]/g, '{\\Fgdt;n}')
      .replace(/[∠⟂⏥⌓○∥⌭↗⌯⌖⌒ⓁⓂⓅ◎Ⓢ⌰⏤]/g, (ch) => `{\\Fgdt;${GDT_CODE[ch]}}`))
      .join('%%v')).join('\n');   // the DXF writer stores the line break as ^J
  }
  function toTolerance(g, doc, dsOver) {
    const rows = tolCells(first(g, 1, ''));
    if (!rows.some((r) => r.some(Boolean))) return null;
    const dx = num(first(g, 11, 1)), dy = num(first(g, 21, 0));
    const name = styleName(g);
    const ds = doc && doc.dimStyles ? (doc.dimStyles[name] || doc.dimStyles.Standard) : null;
    const txt = (dsOver && dsOver.txt) || (ds ? +ds.txt || 2.5 : 2.5);
    const sc = (dsOver && dsOver.scale) || (ds ? +ds.scale || 1 : 1);
    return { x: num(first(g, 10)), y: num(first(g, 20)), rot: Math.atan2(dy, dx || (dy ? 0 : 1)), h: 2 * txt * sc, rows, dimstyle: name };
  }
  /* what decides whether an imported tolerance was changed (an unchanged one is saved back verbatim) */
  const tolSig = (e) => JSON.stringify([e.x, e.y, e.rot, e.h, e.rows, e.layer, e.color, e.trueColor, e.lt, e.lw]);

  /* LEADER / MULTILEADER as an editable Cadora leader: { pts, branches?, text?, h, asz, arrow, landingDist? }.
     pts start at the arrowhead. Returns null for what a leader cannot hold (block or tolerance
     content), which then stays a display-only record. */
  function toLeader(type, g, doc) {
    if (type === 'LEADER') {
      const pts = [];
      for (let k = 0; k < g.length; k++) if (g[k][0] === 10) pts.push(pt(num(g[k][1]), k + 1 < g.length && g[k + 1][0] === 20 ? num(g[k + 1][1]) : 0));
      if (pts.length < 2) return null;
      const ds = doc && doc.dimStyles ? (doc.dimStyles[styleName(g)] || doc.dimStyles.Standard) : null;
      let asz = ds ? (+ds.asz || 2.5) * (+ds.scale || 1) : 2.5;
      for (let k = 0; k < g.length - 1; k++) if (g[k][0] === 1070 && String(g[k][1]) === '41' && g[k + 1][0] === 1040) asz = num(g[k + 1][1]) * (ds ? +ds.scale || 1 : 1);
      const none = (parseInt(first(g, 71, '1'), 10) || 0) === 0;
      return { pts, h: asz, asz, arrow: none ? 'none' : 'closed' };
    }
    const ct = parseInt(first(g, 172, '2'), 10);
    if (ct === 1 || ct === 3) return null;
    const groups = [];   // one per LEADER{: { lp, dog, dogLen, lines: [[pts]] }
    let depth = [], cur = null, line = null, txt = null, th = 0, asz = 0;
    for (let k = 0; k < g.length; k++) {
      const [c, v] = g[k];
      if (c === 302 && String(v) === 'LEADER{') { depth.push('L'); cur = { lp: null, dog: null, dogLen: 0, lines: [] }; groups.push(cur); continue; }
      if (c === 304 && String(v) === 'LEADER_LINE{') { depth.push('LL'); line = []; continue; }
      if (c === 300 && String(v) === 'CONTEXT_DATA{') { depth.push('C'); continue; }
      if (c === 305 || c === 303 || c === 301) {
        const d = depth.pop();
        if (d === 'LL' && line && cur) { cur.lines.push(line); line = null; }
        continue;
      }
      const top = depth[depth.length - 1];
      const y = k + 1 < g.length ? num(g[k + 1][1]) : 0;
      if (top === 'LL' && c === 10) line.push(pt(num(v), y));
      else if (top === 'L' && c === 10) cur.lp = pt(num(v), y);
      else if (top === 'L' && c === 11) cur.dog = pt(num(v), y);
      else if (top === 'L' && c === 40) cur.dogLen = num(v);
      else if (top === 'C' && c === 304) txt = String(v);
      else if (top === 'C' && c === 41) th = num(v);
      else if (top === 'C' && c === 140) asz = num(v);
    }
    const paths = [];
    groups.forEach((gr, gi) => {
      for (const ln of gr.lines) {
        const p = gr.lp ? [...ln, gr.lp] : ln.slice();
        if (gi > 0 && gr.lp && gr.dog && gr.dogLen > 0) p.push(pt(gr.lp.x + gr.dog.x * gr.dogLen, gr.lp.y + gr.dog.y * gr.dogLen));
        if (p.length >= 2) paths.push(p);
      }
    });
    if (!paths.length) return null;
    const h = th > 0 ? th : 2.5;
    const o = { pts: paths[0], h, asz: asz > 0 ? asz : h, arrow: 'closed' };
    if (paths.length > 1) o.branches = paths.slice(1);
    const g0 = groups[0];
    o.landingDist = g0 && g0.dog && g0.dogLen > 0 ? g0.dogLen : 0;
    if (txt) o.text = txt;
    return o;
  }
  /* what decides whether an imported leader was changed (an unchanged one is saved back verbatim) */
  const leaderSig = (e) => JSON.stringify([e.pts, e.branches || null, e.text || '', e.h, e.layer, e.color, e.trueColor, e.lt, e.lw, e.arrow, e.asz, e.landingDist, e.mlstyle, e.w, e.ltScale]);

  /* fake Cadora entities for drawing the given raw records; cached per raw list */
  const cache = new WeakMap();
  function ents(list, doc) {
    if (!Array.isArray(list) || !list.length) return [];
    const hit = cache.get(list);
    if (hit && hit.n === list.length) return hit.out;
    const out = [];
    for (const r of list) {
      const g = r.groups || [], o = common(g);
      try {
        switch (r.type) {
          case '3DFACE': face3d(g, o, out); break;
          case 'WIPEOUT': wipeout(g, o, out); break;
          case 'OLE2FRAME': ole2frame(g, o, out); break;
          case 'MLINE': mline(g, o, out); break;
          case 'MULTILEADER': case 'MLEADER': mleader(g, o, out); break;
          case 'ACAD_TABLE': table(g, o, out, doc); break;
          case 'TOLERANCE': tolerance(g, o, out); break;
          case 'LEADER': leader(g, o, out, doc); break;
          default: break;
        }
      } catch (err) { /* a malformed record just draws nothing */ }
    }
    for (const e of out) e._proxy = true;
    cache.set(list, { n: list.length, out });
    return out;
  }
  /* which raw types have display graphics (for the import report) */
  const SHOWN = new Set(['3DFACE', 'WIPEOUT', 'MLINE', 'MULTILEADER', 'MLEADER', 'ACAD_TABLE', 'TOLERANCE', 'LEADER', 'OLE2FRAME']);
  return { ents, SHOWN, toLeader, leaderSig, toTolerance, tolSig, tolCells, tolString, _plain: plain };
})();
if (typeof window !== 'undefined') window.DxfProxy = DxfProxy;
if (typeof module !== 'undefined') module.exports = DxfProxy;
