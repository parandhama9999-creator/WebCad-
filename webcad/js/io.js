// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — file I/O: DXF (R12 ASCII) import/export, vector PDF & SVG plotting */
'use strict';

const IO = (() => {
  const P = (x, y) => ({ x, y });

  /* ======================================================================
     DXF export (AutoCAD R12 ASCII — readable by every CAD program)
     ====================================================================== */
  /* DXF caret notation for control characters in strings: ^I = tab, ^J = line feed, ^M = CR,
     "^ " = a literal caret (AutoCAD also writes tolerance stacks as \S+0.1^ -0.2;). */
  const TEXT_CODES = new Set([1, 3, 1000]);      // texts keep their spaces, also at the start and end of a piece
  const NAME_CODES = new Set([2, 6, 7, 8, 1003]);      // names of blocks, linetypes, styles and layers
  /* a letter can be told by its number (\U+0C24); names are decoded at once, the texts of objects when they are read */
  const unName = (s) => (/\\U\+/i.test(s) ? String(s).replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : s);
  /* DXF up to version 2004 is a file of one byte per letter: every other letter is told by its number */
  const asciiDxf = (s) => (/[^\x00-\x7f]/.test(s) ? s.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')) : s);
  /* the colour number nearest to #rrggbb, and whether number k can stand for the true colour c */
  const rgbOf = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); return m ? parseInt(m[1], 16) : null; };
  const apart = (a, b) => ((a >> 16) - (b >> 16)) ** 2 + (((a >> 8) & 255) - ((b >> 8) & 255)) ** 2 + ((a & 255) - (b & 255)) ** 2;
  const aciOf = (hex) => { const c = rgbOf(hex); let best = 7, bd = Infinity; if (c != null) for (let k = 1; k < 256; k++) { const v = rgbOf(ACI[k]); if (v != null && apart(v, c) < bd) { bd = apart(v, c); best = k; } } return best; };
  const standsFor = (k, c) => { const v = rgbOf(ACI[k]), n = rgbOf(ACI[aciOf('#' + c.toString(16).padStart(6, '0'))]); return v != null && n != null && apart(v, c) <= 2 * apart(n, c) + 900; };
  const dxfUncaret = (s) => String(s).replace(/\^([ @-_])/g, (m, c) => (c === ' ' ? '^' : String.fromCharCode(c.charCodeAt(0) - 64)));
  const dxfCaret = (s) => String(s).replace(/\^/g, '^ ').replace(/[\x00-\x1f]/g, (c) => '^' + String.fromCharCode(c.charCodeAt(0) + 64));

  function toDXF(doc) {
    if (doc.refEdit || doc.entities.some((e) => e._refedit || e._refHidden)) doc = { ...doc, entities: doc.entities.filter((e) => !e._refedit).map((e) => { if (!e._refHidden) return e; const t = { ...e }; delete t._refHidden; delete t.visible; return t; }) };   // saved as before REFEDIT
    if (Ent.flattenArr) doc = Ent.flattenArr(doc);
    if (Ent.flattenDyn) doc = Ent.flattenDyn(doc);
    if (Ent.bakeAnno) doc = Ent.bakeAnno(doc, doc.annoScale || 1);
    if (Ent.safeBlockNames) doc = Ent.safeBlockNames(doc);
    const out = [];
    const w = (code, val) => { out.push(String(code)); out.push(TEXT_CODES.has(code) ? dxfCaret(val) : String(val)); };
    const num = (v) => (Math.abs(v) < 1e-12 ? 0 : +(+v).toFixed(8));
    const deg = (r) => num(G.deg(G.normAng(r)));
    const SIGN = { '°': '%%d', 'Ø': '%%c', '⌀': '%%c', '±': '%%p' }, safeTxt = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/[°Ø⌀±]/g, (c) => SIGN[c]);      // (R12 knows these signs by their codes only)
    const near = (c) => aciOf('#' + c.toString(16).padStart(6, '0'));
    const common = (e, type) => {
      w(0, type); w(8, e.layer || '0');
      if (e.lt) w(6, e.lt);
      if (e.ltScale != null && e.ltScale !== 1) w(48, num(e.ltScale));
      if (e.color != null || e.trueColor != null) w(62, e.trueColor != null ? near(e.trueColor) : e.color);      // (R12 has 255 colours: the nearest one)
    };
    let Z = 0, face = null;      // the height of the object that is being written, and the direction it faces when that is not up
    const facing = () => { if (face) { w(210, num(face.n.x)); w(220, num(face.n.y)); w(230, num(face.n.z)); } };
    const inSpace = (p) => (face ? { x: face.x.x * p.x + face.y.x * p.y + face.n.x * face.z, y: face.x.y * p.x + face.y.y * p.y + face.n.y * face.z, z: face.x.z * p.x + face.y.z * p.y + face.n.z * face.z } : { x: p.x, y: p.y, z: +Z });
    /* trapezoid decomposition of an even-odd polygon set -> SOLID entities */
    const emitFill = (e, loops) => {
      const ys = [...new Set(loops.flat().map((p) => p.y))].sort((a, b) => a - b);
      for (let i = 0; i + 1 < ys.length; i++) {
        const y0 = ys[i], y1 = ys[i + 1];
        if (y1 - y0 < 1e-12) continue;
        const ym = (y0 + y1) / 2;
        const xs = [];
        for (const l of loops) for (let k = 0; k < l.length; k++) {
          const a = l[k], b = l[(k + 1) % l.length];
          if ((a.y > ym) !== (b.y > ym)) {
            const xAt = (y) => a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y);
            xs.push({ m: xAt(ym), lo: xAt(y0), hi: xAt(y1) });
          }
        }
        xs.sort((p, q) => p.m - q.m);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const L = xs[k], R = xs[k + 1];
          common(e, 'SOLID');
          w(10, num(L.lo)); w(20, num(y0)); w(30, Z); w(11, num(R.lo)); w(21, num(y0)); w(31, Z);
          w(12, num(L.hi)); w(22, num(y1)); w(32, Z); w(13, num(R.hi)); w(23, num(y1)); w(33, Z); facing();
        }
      }
    };
    const emitPrim = (e, pr) => {
      switch (pr.k) {
        case 'seg': { const a = inSpace(pr.a), b = inSpace(pr.b); common(e, 'LINE'); w(10, num(a.x)); w(20, num(a.y)); w(30, num(a.z)); w(11, num(b.x)); w(21, num(b.y)); w(31, num(b.z)); break; }
        case 'circ': common(e, 'CIRCLE'); w(10, num(pr.c.x)); w(20, num(pr.c.y)); w(30, Z); w(40, num(pr.r)); facing(); break;
        case 'arc': common(e, 'ARC'); w(10, num(pr.c.x)); w(20, num(pr.c.y)); w(30, Z); w(40, num(pr.r)); w(50, deg(pr.a1)); w(51, deg(pr.a2)); facing(); break;
        case 'text':
          common(e, 'TEXT'); w(10, num(pr.p.x)); w(20, num(pr.p.y)); w(30, Z); w(40, num(pr.h)); w(1, safeTxt(pr.s)); w(50, deg(pr.rot)); if (pr.wf > 0 && pr.wf !== 1) w(41, num(pr.wf));
          if (pr.align === 'center' || pr.align === 'right') { w(72, pr.align === 'center' ? 1 : 2); w(11, num(pr.p.x)); w(21, num(pr.p.y)); w(31, Z); }
          facing(); break;
        case 'tri': {
          common(e, 'SOLID');
          const [a, b, c] = pr.pts;
          w(10, num(a.x)); w(20, num(a.y)); w(30, Z); w(11, num(b.x)); w(21, num(b.y)); w(31, Z);
          w(12, num(c.x)); w(22, num(c.y)); w(32, Z); w(13, num(c.x)); w(23, num(c.y)); w(33, Z); facing();
          break;
        }
        case 'fill': emitFill(e, pr.loops); break;
      }
    };
    const emitPolyline = (e, pts, closed, bulges) => {
      common(e, 'POLYLINE'); w(66, 1); w(10, 0); w(20, 0); w(30, Z); w(70, closed ? 1 : 0); facing();
      pts.forEach((p, i) => { w(0, 'VERTEX'); w(8, e.layer || '0'); w(10, num(p.x)); w(20, num(p.y)); w(30, Z); if (bulges && bulges[i]) w(42, num(bulges[i])); });
      w(0, 'SEQEND'); w(8, e.layer || '0');
    };
    const emitAttr = (type, e, a, value, m) => {
      const p = m ? G.ap(m, { x: a.x, y: a.y }) : { x: a.x, y: a.y };
      const rot = m ? Math.atan2(m[1] * Math.cos(a.rot || 0) + m[3] * Math.sin(a.rot || 0), m[0] * Math.cos(a.rot || 0) + m[2] * Math.sin(a.rot || 0)) : (a.rot || 0);
      const al = a.align === 'center' ? 1 : a.align === 'right' ? 2 : 0;
      common({ ...a, layer: (!a.layer || a.layer === '0') && e ? e.layer : a.layer }, type);
      w(10, num(p.x)); w(20, num(p.y)); w(30, Z); const q = m ? Ent.letterScale(m, a.rot) : { h: 1, w: 1 }, wf = (a.wf > 0 ? a.wf : (Ent.tstyle(a.style) || {}).width || 1) * (Math.abs(q.w - 1) > 1e-9 ? q.w : 1); w(40, num(a.h * q.h)); w(1, safeTxt(value)); if (Math.abs(wf - 1) > 1e-9) w(41, num(wf));
      if (type === 'ATTDEF') w(3, safeTxt(a.prompt || a.tag));
      w(2, a.tag); w(70, a.invisible ? 1 : 0); if (Math.abs(rot) > 1e-12) w(50, deg(rot));
      if (al) { w(72, al); w(11, num(p.x)); w(21, num(p.y)); w(31, Z); }
      facing();
    };
    const emitEntity = (e) => {
      const sp = Ent.dxfSpace && !['solid', 'helix', 'poly3d'].includes(e.type) ? Ent.dxfSpace(e) : null; Z = 0; face = null;
      const e0 = e, onto = (p) => G.ap(sp.m, p), turned = (pr) => ({ ...pr, ...(pr.a ? { a: onto(pr.a) } : {}), ...(pr.b ? { b: onto(pr.b) } : {}), ...(pr.c ? { c: onto(pr.c) } : {}), ...(pr.p ? { p: onto(pr.p), rot: (pr.rot || 0) + sp.turn } : {}), ...(pr.a1 != null ? { a1: pr.a1 + sp.turn, a2: pr.a2 + sp.turn } : {}), ...(pr.pts ? { pts: pr.pts.map(onto) } : {}), ...(pr.loops ? { loops: pr.loops.map((l) => l.map(onto)) } : {}) });
      const drawn = () => (sp && sp.m ? Ent.prims({ ...e0, plane: undefined }).map(turned) : Ent.prims(e));      // as it looks on its plane
      if (sp) { e = sp.m ? Ent.transform({ ...e, plane: undefined }, sp.m) : { ...e }; delete e.plane; Z = num(sp.z); if (!sp.up) face = sp; } else if (e.type === 'insert') Z = num(e.z || 0);
      switch (e.type) {
        case 'text': {      // as it was typed, not in the pieces it is drawn with
          const body = safeTxt(e.field && Ent.fieldText ? Ent.fieldText(e) : e.text), st = (doc.textStyles || {})[e.style], wf = e.wf != null ? +e.wf : (st && +st.width) || 1;
          if (body.includes('\t') || asciiDxf(body).length > 250) {      // a tab stop is a place, and a line holds 255 letters
            for (const pr of drawn()) emitPrim(e, pr); break; }
          common(e, 'TEXT'); w(10, num(e.x)); w(20, num(e.y)); w(30, Z); w(40, num(e.h)); w(1, body); w(50, deg(e.rot || 0)); if (wf > 0 && wf !== 1) w(41, num(wf));
          if (e.align === 'center' || e.align === 'right') { w(72, e.align === 'center' ? 1 : 2); w(11, num(e.x)); w(21, num(e.y)); w(31, Z); }
          facing(); break;
        }
        case 'line': case 'circle': case 'arc':
          for (const pr of drawn()) emitPrim(e, pr);
          break;
        case 'poly3d':
          common(e, 'POLYLINE'); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, (e.closed ? 1 : 0) | 8);
          (e.pts || []).forEach((p) => { w(0, 'VERTEX'); w(8, e.layer || '0'); w(10, num(p.x)); w(20, num(p.y)); w(30, num(p.z || 0)); w(70, 32); });
          w(0, 'SEQEND'); w(8, e.layer || '0');
          break;
        case 'solid': if (typeof Solid3D !== 'undefined' && Solid3D.world) {
          const m = Solid3D.world(e), v = m.v;
          for (let i = 0; i < m.t.length; i += 3) {
            const a = m.t[i] * 3, b = m.t[i + 1] * 3, c = m.t[i + 2] * 3;
            common(e, '3DFACE');
            w(10, num(v[a])); w(20, num(v[a + 1])); w(30, num(v[a + 2]));
            w(11, num(v[b])); w(21, num(v[b + 1])); w(31, num(v[b + 2]));
            w(12, num(v[c])); w(22, num(v[c + 1])); w(32, num(v[c + 2]));
            w(13, num(v[c])); w(23, num(v[c + 1])); w(33, num(v[c + 2]));
          }
        } break;
        case 'helix': if (typeof Solid3D !== 'undefined' && Solid3D.helixPath) {
          const p = Solid3D.helixPath(e);
          for (let i = 0; i < p.length - 1; i++) { common(e, 'LINE'); w(10, num(p[i][0])); w(20, num(p[i][1])); w(30, num(p[i][2])); w(11, num(p[i + 1][0])); w(21, num(p[i + 1][1])); w(31, num(p[i + 1][2])); }
        } break;
        case 'point': { const p = inSpace({ x: e.x, y: e.y }); w(0, 'POINT'); w(8, e.layer || '0'); w(10, num(p.x)); w(20, num(p.y)); w(30, num(p.z)); break; }
        case 'pline': emitPolyline(e, e.pts, e.closed, e.bulges); break;
        case 'spline': emitPolyline(e, Ent.splinePts(e), e.closed); break;
        case 'attdef': emitAttr('ATTDEF', null, e, e.def || '', null); break;
        case 'image': break;
        case 'ellipse': emitPolyline(e, Ent.ellipsePts(e, 96), e.a1 == null); break;
        case 'solid2d': case 'trace2d': {
          if (!e.pts || e.pts.length < 3 || e.pts.length > 4) { for (const pr of drawn()) emitPrim(e, pr); break; }
          common(e, e.type === 'trace2d' && e.pts.length === 4 ? 'TRACE' : 'SOLID');
          [e.pts[0], e.pts[1], e.pts[3] || e.pts[2], e.pts[2]].forEach((p, k) => { w(10 + k, num(p.x)); w(20 + k, num(p.y)); w(30 + k, Z); });
          facing(); break;
        }
        case 'insert':
          common(e, 'INSERT'); w(2, e.name); w(10, num(e.x)); w(20, num(e.y)); w(30, Z);
          w(41, num(e.sx == null ? 1 : e.sx)); w(42, num(e.sy == null ? 1 : e.sy)); w(43, num(!(Ent.isTall && Ent.isTall(e, doc.blocks || {})) ? 1 : e.sz != null ? e.sz : Math.abs(e.sy == null ? 1 : e.sy))); w(50, deg(e.rot || 0));
          if (e.arr && e.arr.mi) { w(70, e.arr.cols); w(71, e.arr.rows); w(44, num(e.arr.dx * (e.sx == null ? 1 : e.sx))); w(45, num(e.arr.dy * (e.sy == null ? 1 : e.sy))); } else if (e._repeat) { w(70, e._repeat[0]); w(71, e._repeat[1]); w(44, num(e._repeat[2])); w(45, num(e._repeat[3])); }
          facing();
          {
            const def = (doc.blocks || {})[e.name];
            const atts = def ? Ent.attribItems(e, def) : [];
            if (atts.length) {
              const idx = out.lastIndexOf('INSERT');
              out.splice(idx + 1, 0, '66', '1');
              const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy;
              const a = co * sx, b = si * sx, c = -si * sy, d = co * sy;
              const m = [a, b, c, d, e.x - (a * def.base.x + c * def.base.y), e.y - (b * def.base.x + d * def.base.y)];
              for (const at of atts) emitAttr('ATTRIB', e, { ...at, invisible: at.inv }, at.value, m);
              w(0, 'SEQEND'); w(8, e.layer || '0');
            }
          }
          break;
        default: for (const pr of drawn()) emitPrim(e, pr); /* dim, mtext, leader, hatch */
      }
    };

    w(0, 'SECTION'); w(2, 'HEADER');
    w(9, '$ACADVER'); w(1, 'AC1009');
    w(9, '$INSUNITS'); w(70, { in: 1, ft: 2, mm: 4, cm: 5, m: 6 }[doc.units] || 4);
    if (doc.lunits) { w(9, '$LUNITS'); w(70, { scientific: 1, engineering: 3, architectural: 4, fractional: 5 }[doc.lunits] || 2); w(9, '$LUPREC'); w(70, doc.lprec == null ? 4 : doc.lprec); }
    if (doc.currentLayer) { w(9, '$CLAYER'); w(8, doc.currentLayer); }
    if (doc.ltScale > 0) { w(9, '$LTSCALE'); w(40, num(doc.ltScale)); }
    { const dst = (doc.dimStyles && doc.dimStyles.Standard) || {};
      w(9, '$DIMTOL'); w(70, dst.tolMode === 'symmetric' || dst.tolMode === 'deviation' ? 1 : 0);
      w(9, '$DIMLIM'); w(70, dst.tolMode === 'limits' ? 1 : 0);
      w(9, '$DIMTP'); w(40, num(Math.abs(+dst.tolUpper || 0)));
      w(9, '$DIMTM'); w(40, num(Math.abs(+dst.tolLower || 0)));
      w(9, '$DIMTFAC'); w(40, num(dst.tolFac == null ? 1 : +dst.tolFac));
      w(9, '$DIMTOLJ'); w(70, dst.tolJust === 'bottom' ? 0 : dst.tolJust === 'top' ? 2 : 1);
      if (dst.tolDec != null) { w(9, '$DIMTDEC'); w(70, Math.round(+dst.tolDec)); } }
    w(0, 'ENDSEC');

    w(0, 'SECTION'); w(2, 'TABLES');
    const lts = Object.entries(LINETYPES);
    w(0, 'TABLE'); w(2, 'LTYPE'); w(70, lts.length);
    for (const [name, def] of lts) {
      w(0, 'LTYPE'); w(2, name); w(70, 0); w(3, def.desc); w(72, 65); w(73, def.pat.length);
      w(40, def.pat.reduce((a, b) => a + Math.abs(b), 0));
      for (const d of def.pat) w(49, d);
    }
    w(0, 'ENDTAB');
    w(0, 'TABLE'); w(2, 'LAYER'); w(70, doc.layers.length);
    for (const l of doc.layers) {
      w(0, 'LAYER'); w(2, l.name); w(70, (l.locked ? 4 : 0) | (l.frozen ? 1 : 0));
      w(62, (l.visible === false && (!l.frozen || l._offToo) ? -1 : 1) * Math.abs(l.trueColor != null ? near(l.trueColor) : l.color || 7)); w(6, l.lt || 'CONTINUOUS');
    }
    w(0, 'ENDTAB');
    w(0, 'ENDSEC');

    w(0, 'SECTION'); w(2, 'BLOCKS');
    for (const [name, def] of Object.entries(doc.blocks || {})) {
      w(0, 'BLOCK'); w(8, '0'); w(2, name); w(70, name.startsWith('*') ? 1 : 0); w(10, num(def.base.x)); w(20, num(def.base.y)); w(30, 0); w(3, name); w(1, '');
      for (const e of def.ents) emitEntity(e);
      w(0, 'ENDBLK'); w(8, '0');
    }
    w(0, 'ENDSEC');

    w(0, 'SECTION'); w(2, 'ENTITIES');
    for (const e of doc.entities) emitEntity(e);
    w(0, 'ENDSEC');
    w(0, 'EOF');
    return asciiDxf(out.join('\r\n') + '\r\n');
  }

  /* ======================================================================
     DXF import
     ====================================================================== */
  function bulgePts(a, b, bulge) {
    if (!bulge || Math.abs(bulge) < 1e-9) return [];
    const chord = G.dist(a, b);
    if (chord < 1e-12) return [];
    const th = 4 * Math.atan(bulge);                 // signed included angle (+ = CCW)
    const r = chord / (2 * Math.sin(Math.abs(th) / 2));
    // centre: rotate the chord direction; distance from the chord midpoint along the normal
    const m = G.mid(a, b), d = G.norm(G.sub(b, a)), n = G.perp(d);
    const sag = (chord / 2) / Math.tan(th / 2);      // signed offset of centre from midpoint along n
    const c = G.add(m, G.mul(n, sag));
    const a0 = G.angle(c, a);
    const steps = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 24)));
    const out = [];
    for (let i = 1; i < steps; i++) out.push(G.polar(c, a0 + th * i / steps, r));
    return out;
  }
  function expandBulges(verts, closed) {
    const out = [];
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      out.push(P(v.x, v.y));
      const nx = verts[i + 1] || (closed ? verts[0] : null);
      if (nx && v.b) for (const q of bulgePts(v, nx, v.b)) out.push(q);
    }
    return out;
  }

  function deBoor(p, ctrl, U, t) {
    let k = p;
    while (k < ctrl.length - 1 && t >= U[k + 1]) k++;
    const d = [];
    for (let j = 0; j <= p; j++) d.push({ ...ctrl[j + k - p] });
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const den = U[j + 1 + k - r] - U[j + k - p];
      const a = den ? (t - U[j + k - p]) / den : 0;
      d[j] = { x: (1 - a) * d[j - 1].x + a * d[j].x, y: (1 - a) * d[j - 1].y + a * d[j].y };
    }
    return d[p];
  }
  function plineFrom(b, verts, closed) {
    const o = { ...b, type: 'pline', pts: verts.map((v) => ({ x: v.x, y: v.y })), closed };
    if (verts.some((v) => v.b && Math.abs(v.b) > 1e-12)) o.bulges = verts.map((v) => v.b || 0);
    return o;
  }
  const MAX_REPEAT = 10000;      // a reference repeated more often than this shows its first place only (all of it is saved again)
  function fromDXF(text, opts = {}) {
    const dimEditable = opts.dimBlocks !== true;
    const parsed = typeof CadoraCore !== 'undefined' && CadoraCore.ready && text.length > 20000 ? CadoraCore.dxfParse(text) : null;   // Rust parser for big files
    let pairs = parsed ? parsed.pairs : null;
    const fastRecs = parsed ? parsed.fast : null;
    let fastAt = 0;
    /* 1.#QNAN, -1.#IND, 1.#INF: what a failed calculation of the program that wrote the file looks like. Read as a number it would be 1; it is none, so the object is left out and told */
    const noNum = (code, v) => code >= 10 && code < 60 && /^\s*[-+]?\d+\.#[A-Z]/i.test(v), plainValue = (code, v) => { if (noNum(code, v)) return code === 39 ? '0' : code === 48 ? '1' : 'NaN'; if (TEXT_CODES.has(code)) return v.includes('^') ? dxfUncaret(v) : v; return NAME_CODES.has(code) ? unName(v.includes('^') ? dxfUncaret(v) : v) : v; };
    if (pairs) { for (let i = 0; i < pairs.length; i++) { const q = pairs[i], v = q[0] > 0 ? plainValue(q[0], q[1]) : q[1]; if (v !== q[1]) q[1] = v; } }
    else {
      pairs = [];
      const lines = text.split(/\r?\n/);
      for (let i = 0; i + 1 < lines.length; i += 2) {
        const code = parseInt(lines[i].trim(), 10), v = lines[i + 1];
        pairs.push([code, plainValue(code, TEXT_CODES.has(code) ? v : v.trim())]);
      }
    }

    const layers = new Map();
    const blocks = {};
    const entities = [], paper = [];
    const hdr = {}, headerCodes = {}, dimStyles = {}, dimOverrides = new Map();
    const textStyles = {};
    const linetypes = {};
    const appIds = new Set();
    const paperRecHandles = new Set();
    const sheetSeen = new Set();   // layouts whose own sheet viewport has been seen (when the file has no viewport ids)
    const vpNoId = new Map();      // owner -> number of viewports that carry no viewport id (code 69)
    for (let q = 0; q < pairs.length; q++) {
      if (pairs[q][0] !== 0 || pairs[q][1] !== 'VIEWPORT') continue;
      let own = '', hasId = false, r = q + 1;
      for (; r < pairs.length && pairs[r][0] !== 0; r++) { if (pairs[r][0] === 330) own = String(pairs[r][1]).toUpperCase(); else if (pairs[r][0] === 69) hasId = true; }
      if (!hasId) vpNoId.set(own, (vpNoId.get(own) || 0) + 1);
    }
    const recNameByHandle = {};
    const paperBy = new Map();   // paper-space block name (*Paper_Space, *Paper_Space0, ...) -> its objects
    const paperOf = (name) => { const k = /^[*$]paper_space$/i.test(name || '') ? '*Paper_Space' : name; if (!paperBy.has(k)) paperBy.set(k, []); return paperBy.get(k); };
    const xrefs = [];
    const classRecs = [], objectRecs = [];
    const raw = { entities: [], paper: [], blocks: {}, objects: [], classes: [], appIds: [] };
    const tableHandles = { layer: {}, ltype: {}, style: {}, dimstyle: {}, block: {}, blockRec: {}, appid: {} };
    const styleByHandle = {};
    let section = null;
    let curBlock = null;
    let i = 0;

    const readEntity = () => {
      const type = pairs[i][1]; const g = [];
      i++;
      while (i < pairs.length && pairs[i][0] !== 0) { g.push(pairs[i]); i++; }
      return { type, g };
    };
    const get = (g, code, def) => { const f = g.find((p) => p[0] === code); return f ? f[1] : def; };
    const getN = (g, code, def = 0) => { const v = get(g, code); return v == null ? def : parseFloat(v); };
    const lwOf = (v) => {
      if (v == null) return 0.25;
      const mm = +v / 100;
      if (!isFinite(mm) || mm <= 0) return 0.25;
      return LINEWEIGHTS.reduce((b, x) => (Math.abs(x - mm) < Math.abs(b - mm) ? x : b), 0.25);
    };
    const base = (g) => {
      const o = { layer: get(g, 8, '0') };
      const c = get(g, 62); if (c != null && +c >= 0 && +c < 256) o.color = +c;
      const tc = get(g, 420); if (tc != null && String(tc).trim() && Number.isInteger(+tc) && +tc >= 0 && +tc <= 0xffffff) o.trueColor = +tc;
      const lt = (get(g, 6) || '').toUpperCase(); if (lt === 'BYBLOCK' || LINETYPES[lt]) o.lt = lt;
      const lts = get(g, 48); if (lts != null && +lts > 0 && +lts !== 1) o.ltScale = +lts;
      const lw = get(g, 370); if (lw != null && +lw > 0) { o.lw = lwOf(lw); o._lwDxf = +lw; }
      const h = get(g, 5); if (h) o._dxfHandle = h;
      if (+get(g, 60, 0) === 1) o._hidden = true;      // hidden by the program that made the file (also the states of a block that are not shown)
      return o;
    };
    /* Keep inline MTEXT codes and grouping braces: MText.parse handles grouping & stacks. */
    const cleanMText = (s) => String(s == null ? '' : s);
    const cleanText = (s) => String(s == null ? '' : s);   // TEXT braces are literal; MTEXT keeps its own parser
    const decodeEsc = (s) => String(s == null ? '' : s)
      .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%')
      .replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    /* Font file name -> the font family to draw and show in the Text Style dialog.
       The original file name is kept in st.fontFile, so a save writes it back unchanged. */
    const FONT_ALIASES = {
      arial: 'Arial', arialmt: 'Arial', arialbd: 'Arial', arialb: 'Arial', ariali: 'Arial', arialbi: 'Arial', arialblack: 'Arial',
      helvetica: 'Arial', swiss: 'Arial', sans: 'Arial', 'sans-serif': 'Arial', simplex: 'Arial', isocp: 'Arial', isocp2: 'Arial', isocpeur: 'Arial',
      isoct: 'Arial', gothic: 'Arial', gdt: 'Arial', romans: 'Times New Roman', romand: 'Times New Roman', romant: 'Times New Roman',
      romanc: 'Times New Roman', complex: 'Times New Roman', italic: 'Times New Roman', italicc: 'Times New Roman', italict: 'Times New Roman', greekc: 'Times New Roman', greeks: 'Times New Roman', scriptc: 'Times New Roman', scripts: 'Times New Roman', times: 'Times New Roman', timesnewroman: 'Times New Roman', timesbd: 'Times New Roman',
      timesb: 'Times New Roman', timesi: 'Times New Roman', timesbi: 'Times New Roman', serif: 'Times New Roman',
      cour: 'Courier New', courier: 'Courier New', couriernew: 'Courier New', courbd: 'Courier New', courierbd: 'Courier New', txt: 'Courier New', monotxt: 'Courier New', monospace: 'Courier New',
      arialn: 'Arial Narrow', arialnb: 'Arial Narrow', arialni: 'Arial Narrow', arialnarrow: 'Arial Narrow', 'arial narrow': 'Arial Narrow',
      verdana: 'Verdana', georgia: 'Georgia', tahoma: 'Tahoma',
    };
    const fontKey = (file) => String(file || '').replace(/^.*[\\/]/, '').replace(/\.(ttf|otf|shx|ttc)$/i, '').replace(/[\s_-]+/g, '').toLowerCase();
    const fontName = (file) => {
      const raw = String(file || '').trim();
      if (!raw) return 'Arial';
      const k = fontKey(raw);
      if (FONT_ALIASES[k]) return FONT_ALIASES[k];
      const low = raw.replace(/^.*[\\/]/, '').replace(/\.(ttf|otf|shx|ttc)$/i, '').trim();
      // a plain family name (for example 'Calibri' or 'Times New Roman') keeps its own spelling
      if (!/\.(ttf|otf|shx|ttc)$/i.test(raw)) return low || 'Arial';
      // an installed TTF/OTF whose family is not in the common list keeps its file stem as its family name
      if (/\.(ttf|otf|ttc)$/i.test(raw)) return low.replace(/[_-]+/g, ' ').trim() || 'Arial';
      return 'Arial';   // an unknown SHX font still falls back to Arial
    };
    /* names are the same whatever their capitals: STANDARD is Standard */
    const nameIn = (all, n) => { if (Object.prototype.hasOwnProperty.call(all, n)) return n; const u = String(n).toUpperCase(); return Object.keys(all).find((k) => k.toUpperCase() === u) || n; };
    const styleCache = new Map(), styleOf = (n) => { if (!n) return 'Standard'; let r = styleCache.get(n); if (r == null || !textStyles[r]) { r = nameIn(textStyles, n); if (r.toUpperCase() === 'STANDARD') r = 'Standard'; styleCache.set(n, r); } return r; };
    /* The width of a text that tells none is 1, whatever its style says. (Cadora itself left it out up to 1.2.162 when the style's width was meant.) */
    const widthOf = (g, style) => { const s = (textStyles[style] && textStyles[style].width) || 1, w = getN(g, 41, fromCadora ? s : 1); return isFinite(w) && w > 0 && Math.abs(w - s) > 1e-9 ? { wf: w } : null; };
    /* Cadora private XDATA: 1001 WEBCAD + JSON split over 1000 chunks (chunks are kept in order). */
    /* entity record r of the Rust fast lane -> the same object parseEntity would have built from its group */
    const NONE32 = 0xFFFFFFFF;
    const buildFast = (r) => {
      const e = fastEnt(r), N = fastRecs.num, o = r * 16;
      return e.type === 'insert' ? scaleZ(e, N[o + 15]) : e.type === 'line' ? liftLine(e, N[o + 14], N[o + 15]) : lift(e, N[o + 14]);
    };
    const fastEnt = (r) => {
      const f = fastRecs, N = f.num, U = f.u, o = r * 16, u = r * 12;
      const b = { layer: U[u + 3] === NONE32 ? '0' : f.strs[U[u + 3]] };
      const c = N[o]; if (c >= 0 && c < 256) b.color = c;
      const tc = N[o + 1]; if (Number.isInteger(tc) && tc >= 0 && tc <= 0xffffff) b.trueColor = tc;
      if (U[u + 4] !== NONE32) { const lt = f.strs[U[u + 4]].toUpperCase(); if (lt === 'BYBLOCK' || LINETYPES[lt]) b.lt = lt; }
      const lts = N[o + 2]; if (lts > 0 && lts !== 1) b.ltScale = lts;
      const lw = N[o + 3]; if (lw > 0) { b.lw = lwOf(lw); b._lwDxf = lw; }
      if (U[u + 6]) b._dxfHandle = f.handle(r);
      switch (U[u + 2]) {
        case 1: return { ...b, type: 'line', x1: N[o + 4], y1: N[o + 5], x2: N[o + 6], y2: N[o + 7] };
        case 2: return { ...b, type: 'circle', cx: N[o + 4], cy: N[o + 5], r: N[o + 6] };
        case 3: return { ...b, type: 'arc', cx: N[o + 4], cy: N[o + 5], r: N[o + 6], a1: G.rad(N[o + 7]), a2: G.rad(N[o + 8]) };
        case 4: return { ...b, type: 'point', x: N[o + 4], y: N[o + 5] };
        case 6: {   // TEXT (same rules as parseEntity)
          const al = N[o + 12], val = N[o + 13], style = styleOf(U[u + 7] === NONE32 ? '' : f.strs[U[u + 7]]);
          const sh = textStyles[style] && textStyles[style].height ? textStyles[style].height : 0;
          const h = (N[o + 8] === N[o + 8] ? N[o + 8] : (sh || 2.5)) || 2.5;
          let rot = G.rad(N[o + 9]);
          const has11 = N[o + 11] === 1;
          if ((al === 3 || al === 5) && has11) {
            const dx = N[o + 6] - N[o + 4], dy = N[o + 7] - N[o + 5];
            if (Math.hypot(dx, dy) > 1e-9) rot = Math.atan2(dy, dx);
          }
          const useAlignPt = has11 && (al === 1 || al === 2 || al === 4 || (al === 0 && val !== 0));
          let x = useAlignPt ? N[o + 6] : N[o + 4];
          let y = useAlignPt ? N[o + 7] : N[o + 5];
          const dyOff = (al === 4 || val === 2) ? -0.35 * h : (val === 3 ? -0.75 * h : 0);
          if (dyOff) { x -= dyOff * Math.sin(rot); y += dyOff * Math.cos(rot); }
          const out = { ...b, type: 'text', x, y, h, rot, text: decodeEsc(cleanText(f.text(r))), align: al === 2 ? 'right' : (al === 1 || al === 4) ? 'center' : 'left', style };
          const sw = (textStyles[style] && textStyles[style].width) || 1, wf = N[o + 10] === N[o + 10] ? N[o + 10] : fromCadora ? sw : 1;
          if (wf > 0 && Math.abs(wf - sw) > 1e-9) out.wf = wf;
          return out;
        }
        case 7: {   // MTEXT
          const txt = decodeEsc(cleanMText(f.text(r)));
          const att = N[o + 12] || 1;
          const style = styleOf(U[u + 7] === NONE32 ? '' : f.strs[U[u + 7]]);
          const sh = textStyles[style] && textStyles[style].height ? textStyles[style].height : 0;
          const h = (N[o + 6] === N[o + 6] ? N[o + 6] : (sh || 2.5)) || 2.5;
          let rot = G.rad(N[o + 8]);
          if (N[o + 9] === 1) rot = Math.atan2(N[o + 11], N[o + 10]);
          const col = (att - 1) % 3, row = Math.floor((att - 1) / 3);
          const w = N[o + 7];
          let align = col === 1 ? 'center' : col === 2 ? 'right' : 'left';
          if (col === 0 && w > 0) {
            const pm = /\\p(?:[^;]*[,x])?q([lcrj])[^;]*;/i.exec(txt);
            if (pm) align = pm[1].toLowerCase() === 'c' ? 'center' : pm[1].toLowerCase() === 'r' ? 'right' : 'left';
          }
          let shiftY = 0;   // the line count is only needed when the text hangs from its middle or bottom
          if (row !== 0) { const totalH = h + (Ent.wrapLines(txt, h, w).length - 1) * h * 1.667; shiftY = row === 1 ? totalH / 2 : row === 2 ? totalH : 0; }
          const shiftX = w ? (col === 1 ? -w / 2 : col === 2 ? -w : 0) : 0;
          const co = Math.cos(rot), si = Math.sin(rot);
          return { ...b, type: 'mtext', x: N[o + 4] + shiftX * co - shiftY * si, y: N[o + 5] + shiftX * si + shiftY * co, h, w, rot, text: txt, align, style };
        }
        case 8: {   // INSERT (no attributes follow)
          const name = f.strs[U[u + 7]];
          let sx = N[o + 7], sy = N[o + 8], rot = G.rad(N[o + 9]);
          if (sy < 0) { sy = -sy; sx = -sx; rot += Math.PI; }
          const z = N[o + 6];
          const ins = { ...b, type: 'insert', name, x: N[o + 4], y: N[o + 5], sx, sy, rot, ...(z ? { z } : {}) };
          if (!blocks[name]) Object.defineProperty(ins, '_rawRec', { value: { type: 'INSERT', groups: f.group(r), owner: undefined }, enumerable: false, configurable: true, writable: true });
          return ins;
        }
        default: {
          const s0 = N[o + 4], n = N[o + 5], verts = [];
          for (let k = 0; k < n; k++) verts.push({ x: f.vx[s0 + k], y: f.vy[s0 + k], b: f.vb[s0 + k] });
          return plineFrom(b, verts, N[o + 6] === 1);
        }
      }
    };
    /* ---- heights and directions ----
       DXF gives an object its height (code 30, 38 for a polyline) and, when it does not face up, its direction (210, 220, 230). The
       points of circles, arcs, polylines, texts, block references, hatches and filled quads are then told in the axes that belong to
       that direction; those of lines, points, splines, ellipses and dimensions always lie in space. */
    const Z_MIN = 1e-9;      // smaller heights are rounding of the program that wrote the file
    const lift = (e, z) => { if (e && Math.abs(z) > Z_MIN) { if (e.type === 'insert') e.z = z; else e.plane = Ent.levelPlane(z); } return e; };
    const liftLine = (e, z1, z2) => (Math.abs(z1) > Z_MIN || Math.abs(z2) > Z_MIN ? Ent.lineInSpace({ x: e.x1, y: e.y1, z: z1 }, { x: e.x2, y: e.y2, z: z2 }, e) : e);
    const insertZ = new Map(), fromCadora = /\bWEBCAD\b/.test(text);
    /* (Cadora itself wrote 1 for every reference until 1.2.151: that says nothing about the heights; told: a file since then) */
    const scaleZ = (e, sz, told) => { if (e && sz && !insertZ.has(e) && isFinite(sz) && (sz !== 1 || told || !fromCadora) && Math.abs(Math.abs(sz) - Math.abs(e.sy)) > 1e-9) insertZ.set(e, sz); return e; };      // kept when the block has heights in it
    const facing = (g) => {      // the direction of an object that does not face up, with its axes
      if (get(g, 230) == null && get(g, 210) == null) return null;
      const x = getN(g, 210), y = getN(g, 220), z = getN(g, 230, 1), l = Math.hypot(x, y, z); if (!(l > 1e-9) || (z > 0 && Math.hypot(x, y) < 1e-6 * l)) return null;
      const down = z < 0 && Math.hypot(x, y) < 1e-6 * l, n = down ? { x: 0, y: 0, z: -1 } : { x: x / l, y: y / l, z: z / l }; return { n, down, ...Ent.axesFor(n) };
    };
    const OWN_AXES = new Set(['CIRCLE', 'ARC', 'LWPOLYLINE', 'POLYLINE', 'TEXT', 'INSERT', 'HATCH', 'SOLID', 'TRACE', 'ATTRIB']), OF_SPACE = { ELLIPSE: [[10], [11]], MTEXT: [[10], [11]], DIMENSION: [[10, 13, 14, 15], []] };
    const MIRROR = [-1, 0, 0, 1, 0, 0], d3 = (a, b) => a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0);
    const heightOf = (type, g) => (type === 'LWPOLYLINE' ? getN(g, 38) : getN(g, 30));
    /* the points and directions given in space, told in the axes of F */
    const inAxes = (g, F, [pts, vecs]) => {
      const to = new Map(); for (const c of [...pts, ...vecs]) { if (get(g, c) == null) continue; const v = { x: getN(g, c), y: getN(g, c + 10), z: getN(g, c + 20) }, on = (a) => v.x * a.x + v.y * a.y + v.z * a.z; to.set(c, on(F.x)); to.set(c + 10, on(F.y)); to.set(c + 20, on(F.n)); }
      return g.map((p) => (to.has(p[0]) ? [p[0], String(to.get(p[0]))] : p));
    };
    /* the points of a curve told in the coordinates of plane pl, or null when they do not lie on it */
    const curveOnPlane = (g, pl, last = 11) => {
      const n = Ent.planeNormal3(pl), out = g.map((p) => p.slice());
      for (let i = 0; i + 2 < g.length; i++) {
        const c = g[i][0]; if (c < 10 || c > last || g[i + 1][0] !== c + 10 || g[i + 2][0] !== c + 20) continue;
        const w = { x: parseFloat(g[i][1]), y: parseFloat(g[i + 1][1]), z: parseFloat(g[i + 2][1]) }, v = { x: w.x - pl.o.x, y: w.y - pl.o.y, z: w.z - (pl.o.z || 0) };
        if (Math.abs(v.x * n.x + v.y * n.y + v.z * n.z) > 1e-6 * (1 + Math.abs(w.x) + Math.abs(w.y) + Math.abs(w.z))) return null;
        const q = Ent.planeFrom3D(pl, w); out[i][1] = String(q.x); out[i + 1][1] = String(q.y); out[i + 2][1] = '0';
      }
      return out;
    };
    /* the plane through all of these points, or null */
    const planeThrough = (Q) => {
      const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), cr = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }), len = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z), most = (f) => Q.reduce((m, q) => (f(q) > f(m) ? q : m), Q[0]);
      const u = sub(most((q) => len(sub(q, Q[0]))), Q[0]), L = len(u); if (!(L > 1e-9)) return null; const N = cr(u, sub(most((q) => len(cr(u, sub(q, Q[0])))), Q[0])), l = len(N); if (!(l > 1e-6 * L * L)) return null;
      const s = (N.z || N.y || N.x) < 0 ? -1 / l : 1 / l, n = { x: N.x * s, y: N.y * s, z: N.z * s }, h = n.x * Q[0].x + n.y * Q[0].y + n.z * Q[0].z; if (Q.some((q) => Math.abs(n.x * q.x + n.y * q.y + n.z * q.z - h) > 1e-6 * L)) return null;
      return { o: { x: n.x * h, y: n.y * h, z: n.z * h }, ...Ent.axesFor(n) };
    };
    /* a curve that does not stay at one height: on the plane it lies on, or drawn through points of space */
    const curveInSpace = (g, e) => {
      const P3 = (c) => { const L = []; let last = 0; for (const [k, v] of g) { if (k === c) L.push({ x: parseFloat(v), y: 0, z: 0 }); else if (L.length && k === c + 10 && last === c) L[L.length - 1].y = parseFloat(v); else if (L.length && k === c + 20) L[L.length - 1].z = parseFloat(v); last = k; } return L; };
      const ctrl = P3(10), fit = P3(11), all = ctrl.length ? ctrl : fit; if (!all.length) return e;
      const z0 = all[0].z, tol = 1e-9 * Math.max(1, Math.abs(z0)); if ([...ctrl, ...fit].every((p) => Math.abs(p.z - z0) <= tol)) return lift(e, z0);
      const on = planeThrough([...ctrl, ...fit]), q = on && curveOnPlane(g, on), flatE = q && parseEntity('SPLINE', q); if (flatE) return Object.assign(flatE, { plane: on });
      const knots = g.filter((p) => p[0] === 40).map((p) => parseFloat(p[1])), deg = parseInt(get(g, 71, '3'), 10); let pts = fit.length >= 2 ? fit : ctrl;
      if (ctrl.length > deg && knots.length === ctrl.length + deg + 1) {
        const t0 = knots[deg], t1 = knots[ctrl.length], n = Math.max(16, ctrl.length * 12), up = ctrl.map((p) => ({ x: p.z, y: 0 })); pts = [];
        for (let k = 0; k <= n; k++) { const t = Math.min(t0 + (t1 - t0) * k / n, t1 - 1e-12), q = deBoor(deg, ctrl, knots, t); pts.push({ x: q.x, y: q.y, z: deBoor(deg, up, knots, t).x }); }
      }
      const { type, pts: flat, ctrl: c0, ...rest } = e; return { ...rest, type: 'poly3d', pts, closed: !!e.closed };
    };
    /* an object that faces down, seen from above: mirrored; a text stays readable and fills the same place */
    const upFacing = (e) => {
      const t = Ent.transform(e, MIRROR); if (t.type !== 'text' && t.type !== 'mtext') return t;
      if (t.align === 'right') t.align = 'left'; else if (t.align !== 'center') t.align = 'right';
      try { const mid = (x) => { let n = 0, sx = 0, sy = 0; for (const pr of Ent.prims(x)) if (pr.k === 'text') for (const q of Ent.textRect(pr)) { sx += q.x; sy += q.y; n++; } return n ? { x: sx / n, y: sy / n } : null; }, a = mid(e), b = mid(t); if (a && b && Math.hypot(-a.x - b.x, a.y - b.y) > 1e-9 * (1 + Math.abs(a.x))) { t.x += -a.x - b.x; t.y += a.y - b.y; } } catch (er) { /* where the mirror puts it */ }
      return t;
    };
    /* does the object still lie on the plane pl it had when Cadora saved it? Another program can have moved or turned it since then */
    const SPACE_PTS = { LINE: [[10, 11], []], POINT: [[10], []], XLINE: [[10], [11]], RAY: [[10], [11]], ELLIPSE: [[10], [11]], MTEXT: [[10], [11]] };
    const stillOn = (type, g, pl, F) => {
      const pn = Ent.planeNormal3(pl), at = d3(pl.o, pn), near = (v, s) => Math.abs(v) <= 1e-5 * (1 + s);
      if (OWN_AXES.has(type) || type === 'ELLIPSE' || type === 'MTEXT') { const n = F ? F.n : { x: 0, y: 0, z: 1 }; if (d3(n, pn) < 1 - 1e-6) return false; if (OWN_AXES.has(type)) return near(heightOf(type, g) - at, Math.abs(at)); }
      const s = SPACE_PTS[type]; if (!s) return true;
      const v3 = (c) => ({ x: getN(g, c), y: getN(g, c + 10), z: getN(g, c + 20) });
      return s[0].every((c) => { const p = v3(c); return near(d3(p, pn) - at, Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z)); }) && s[1].every((c) => get(g, c) == null || near(d3(v3(c), pn), 0));
    };
    /* reads an object and puts it where it lies; own: the plane it had when Cadora saved it */
    const readPlaced = (type, g, { own = null, axes = false } = {}, parse = parseEntity) => {
      const F = OWN_AXES.has(type) || OF_SPACE[type] ? facing(g) : null;
      if (own && axes && !stillOn(type, g, own, F)) own = null;
      if (own && (type === 'SPLINE' || (!axes && (type === 'SOLID' || type === 'TRACE')))) { const q = curveOnPlane(g, own, type === 'SPLINE' ? 11 : 13), e = q && parse(type, q); if (e) { savedPlanes = true; e.plane = own; return e; } if (axes) own = null; }
      if (type === 'DIMENSION' && own && axes) { const q = dimOnPlane(g, own, F), e = q && parse(type, q); if (e && e.type === 'dim') { savedPlanes = true; e.plane = own; return e; } own = null; }
      if (type === 'DIMENSION' && F && F.down) {      // seen from above: only its text point and angles are told in turned axes
        const e = parse(type, g.map((p) => (p[0] === 11 || p[0] === 16 || p[0] === 50 ? [p[0], String(-parseFloat(p[1]))] : p))); return own ? e : liftDim(e, g);
      }
      const gg = F && OF_SPACE[type] ? inAxes(type === 'DIMENSION' ? g.filter((p) => p[0] !== 42) : g, F, OF_SPACE[type]) : g, e = parse(type, gg); if (!e || (type === 'DIMENSION' && e.type !== 'dim')) return e;      // (a dimension shown by its block: that lies in space already)
      if (own) { savedPlanes = true; return ownPlane(e, g, own, F, heightOf(type, gg), axes && (OWN_AXES.has(type) || !!OF_SPACE[type]), axes); }
      if (F) {
        const h = heightOf(type, gg); delete e.z;
        if (F.down) { const t = upFacing(e); if (type === 'INSERT') insertZ.set(t, -(getN(g, 43, 0) || Math.abs(e.sy == null ? 1 : e.sy))); if (e._rawRec) Object.defineProperty(t, '_rawRec', { value: e._rawRec, enumerable: false, configurable: true, writable: true }); return lift(t, -h); }
        delete e._pic; e.plane = { o: { x: F.n.x * h, y: F.n.y * h, z: F.n.z * h }, x: F.x, y: F.y }; return e;
      }
      switch (type) {
        case 'LINE': return liftLine(e, getN(g, 30), getN(g, 31));
        case 'SPLINE': return curveInSpace(g, e);
        case 'DIMENSION': return liftDim(e, g);
        case 'LEADER': { const zs = g.filter((p) => p[0] === 30).map((p) => parseFloat(p[1])), z = zs[0] || 0; return zs.every((v) => Math.abs(v - z) <= Z_MIN) ? liftSrc(e, z) : e; }
        case 'TOLERANCE': return liftSrc(e, getN(g, 30));
        case 'XLINE': case 'RAY': return Math.abs(getN(g, 31)) > 1e-9 ? riseAlong(e, g) : lift(e, getN(g, 30));
        case 'INSERT': return e;
        default: return OWN_AXES.has(type) || OF_SPACE[type] || type === 'POINT' ? lift(e, heightOf(type, g)) : e;
      }
    };
    /* (42, the size that was measured, is only told right by every program for dimensions in plan: it is measured again) */
    /* a dimension that Cadora saved: its points told in the coordinates of its plane, or null when it no longer lies there */
    const dimOnPlane = (g, pl, F) => {
      const pn = Ent.planeNormal3(pl), n = F ? F.n : { x: 0, y: 0, z: 1 }, d = (a, b) => a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0), to = new Map(); if (d(pn, n) < 1 - 1e-6) return null;
      const ax = F || { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }, turn = Ent.dxfSpace({ plane: pl }).turn, h = d(pl.o, n);
      for (const c of [10, 13, 14, 15, 11, 16]) {
        if (get(g, c) == null) continue; let v = { x: getN(g, c), y: getN(g, c + 10), z: getN(g, c + 20) };
        if (c === 11 || c === 16) v = { x: ax.x.x * v.x + ax.y.x * v.y + n.x * h, y: ax.x.y * v.x + ax.y.y * v.y + n.y * h, z: ax.x.z * v.x + ax.y.z * v.y + n.z * h };
        const w = { x: v.x - pl.o.x, y: v.y - pl.o.y, z: v.z - (pl.o.z || 0) }, off = d(w, pn); if (c !== 11 && c !== 16 && c !== 15 && Math.abs(off) > 1e-5 * (1 + Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z))) return null;
        to.set(c, d(w, pl.x)); to.set(c + 10, d(w, pl.y)); to.set(c + 20, 0);
      }
      return g.filter((p) => p[0] !== 42).map((p) => (to.has(p[0]) ? [p[0], String(to.get(p[0]))] : p[0] === 50 ? [50, String(parseFloat(p[1]) - turn * 180 / Math.PI)] : p));
    };
    const liftDim = (e, g) => { const zs = [10, 13, 14, 15].filter((c) => get(g, c) != null).map((c) => getN(g, c + 20)), z = zs[zs.length - 1] || 0; return e && e.type === 'dim' && zs.every((v) => Math.abs(v - z) <= 1e-6) ? lift(e, z) : e; };
    const liftSrc = (e, z) => { lift(e, z); if (e.plane && e._src) e._srcPl = JSON.stringify(e.plane); return e; };
    const riseAlong = (e, g) => { const l = Ent.lineInSpace({ x: e.x, y: e.y, z: getN(g, 30) }, { x: e.x + getN(g, 11), y: e.y + getN(g, 21), z: getN(g, 30) + getN(g, 31) }); return { ...e, x: 0, y: 0, dx: 1, dy: 0, plane: l.plane }; };
    /* A 2D drawing can be made on a plane that stands upright: its coordinate system or its saved view looks at the front or at a side,
       and most objects face that way. From above only edges would be seen, so it is laid flat (as when such a DWG is opened). */
    const laidFlat = (list) => {
      const vec = (gs, c) => { const o = {}; for (const [k, v] of gs || []) o[k] = parseFloat(v); return o[c] == null ? null : { x: o[c], y: o[c + 10] || 0, z: o[c + 20] || 0 }; };
      const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }), dot = (a, b) => a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0), looks = [];
      const facesOf = list.filter((e) => e.type !== 'line' && e.type !== 'poly3d' && Ent.hasPlane(e) && !Ent.levelOf(e)).map((e) => Ent.planeNormal3(e.plane)); if (!facesOf.length) return list;
      const ux = vec(headerCodes.$UCSXDIR, 10), uy = vec(headerCodes.$UCSYDIR, 10);
      if (ux && uy && Math.abs(dot(ux, ux) - 1) < 1e-6 && Math.abs(dot(uy, uy) - 1) < 1e-6 && Math.abs(dot(ux, uy)) < 1e-6) looks.push({ x: ux, y: uy, n: cross(ux, uy) });
      for (let q = 0; q < pairs.length; q++) if (pairs[q][0] === 0 && pairs[q][1] === 'VPORT') {
        const gs = []; for (let r = q + 1; r < pairs.length && pairs[r][0] !== 0; r++) gs.push(pairs[r]); if (!/^\*active$/i.test(String(get(gs, 2, '')).trim())) continue;
        const d = vec(gs, 16), l = d && Math.sqrt(dot(d, d)); if (l > 1e-9) { const n = { x: d.x / l, y: d.y / l, z: d.z / l }; looks.push({ n, ...Ent.axesFor(n) }); } break;
      }
      const L = looks.find((k) => Math.abs(k.n.z) < 1 - 1e-6 && facesOf.filter((n) => dot(n, k.n) > 1 - 1e-6).length * 2 >= list.filter((e) => e.type !== 'line' && e.type !== 'poly3d' && e.type !== 'point').length); if (!L) return list;
      const to = (p) => ({ x: dot(p, L.x), y: dot(p, L.y), z: dot(p, L.n) }), XY = Ent.levelPlane(0);
      return list.map((e) => {
        if (e.type === 'poly3d') return { ...e, pts: e.pts.map(to) };
        const pl = Ent.hasPlane(e) ? e.plane : e.z ? Ent.levelPlane(e.z) : XY;
        if (e.type === 'line') return Ent.lineInSpace(to(Ent.planeTo3D(pl, { x: e.x1, y: e.y1 })), to(Ent.planeTo3D(pl, { x: e.x2, y: e.y2 })), { ...e, plane: undefined });
        const q = { o: to(pl.o), x: to(pl.x), y: to(pl.y) }, s = Ent.dxfSpace({ plane: q }), t = { ...e, plane: undefined }; delete t.plane; delete t.z;
        if (s.up) return lift(s.m ? Ent.transform(t, s.m) : t, s.z);
        if (s.n.z < -1 + 1e-9) return lift(Ent.transform(Ent.transform(t, s.m), MIRROR), -s.z);
        t.plane = q; return t;
      });
    };
    /* a file saved by Cadora: the object goes back onto the plane it had, from where its points lie now */
    let savedPlanes = false;
    const ownPlane = (e, g, pl, F, h, turned, axes) => {
      delete e.z; e.plane = pl; const n = F ? F.n : { x: 0, y: 0, z: 1 }, ax = F ? F.x : { x: 1, y: 0, z: 0 }, ay = F ? F.y : { x: 0, y: 1, z: 0 }, pn = Ent.planeNormal3(pl);
      const d = (a, b) => a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0), size = 1e-5 * (1 + Math.abs(h) + Math.abs(d(pl.o, n)));
      if (!turned || d(n, pn) < 1 - 1e-6 || Math.abs(d(pl.o, n) - h) > size) { if (e.type !== 'dim' && e.type !== 'insert') ontoPlane(e, g, axes); return e; }
      const o = { x: n.x * h - pl.o.x, y: n.y * h - pl.o.y, z: n.z * h - (pl.o.z || 0) }, m = [d(ax, pl.x), d(ax, pl.y), d(ay, pl.x), d(ay, pl.y), d(o, pl.x), d(o, pl.y)];
      if (Math.abs(m[0] - 1) < 1e-12 && Math.abs(m[1]) < 1e-12 && Math.abs(m[4]) < 1e-12 && Math.abs(m[5]) < 1e-12) return e;
      return Object.assign(Ent.transform({ ...e, plane: undefined }, m), { plane: pl });
    };
    const sidecarText = (g) => {
      const i0 = g.findIndex((p) => p[0] === 1001 && p[1] === 'WEBCAD');
      if (i0 < 0) return '';
      let s = '';
      for (let k = i0 + 1; k < g.length; k++) {
        if (g[k][0] === 1001) break;
        if (g[k][0] === 1000) s += g[k][1];
      }
      return s;
    };
    /* A 3D solid or a picture can be longer than what one object may carry: it is told in pieces by hidden lines in the block that shows it */
    const longParts = new Map();      // block name -> [piece, piece, ...]
    if (text.includes('PART ')) {
      let blk = '';
      for (let q = 0; q < pairs.length; q++) {
        if (pairs[q][0] !== 0) continue;
        const v = pairs[q][1];
        if (v === 'BLOCK') { for (let r = q + 1; r < pairs.length && pairs[r][0] !== 0; r++) if (pairs[r][0] === 2) { blk = pairs[r][1]; break; } }
        else if (v === 'ENDBLK') blk = '';
        else if (v === 'LINE' && blk[0] === '*') {
          const g = []; for (let r = q + 1; r < pairs.length && pairs[r][0] !== 0; r++) g.push(pairs[r]);
          const m = /^PART (\d+) /.exec(sidecarText(g)); if (!m) continue;
          if (!longParts.has(blk)) longParts.set(blk, []);
          longParts.get(blk)[+m[1]] = sidecarText(g).slice(m[0].length);
        }
      }
    }
    const sidecar = (g) => {
      const s = sidecarText(g);
      if (!s) return null;
      if (s.startsWith('PART ')) return { skip: true };
      try {
        const o = JSON.parse(s);
        if (o && o.parts) { const L = longParts.get(get(g, 2, '')); if (!L || L.length !== o.parts || L.includes(undefined)) return null; o.v = JSON.parse(Array.from(L).join('')); }
        return o;
      } catch (e) { return null; }
    };
    const stripWebcad = (groups) => {
      const out = []; let skip = false;
      for (const p of groups) {
        if (p[0] === 1001) { skip = p[1] === 'WEBCAD'; if (skip) continue; }
        if (!skip) out.push(p);
      }
      return out;
    };
    const applySidecar = (e, g) => {
      const s = sidecar(g);
      if (!s) return e;
      if (s.skip) return null;
      if (s.full && s.v && typeof s.v === 'object') {
        const o = { ...s.v };
        o.layer = o.layer || get(g, 8, '0');
        const c = get(g, 62);
        if (o.color == null && c != null && +c > 0 && +c < 256) o.color = +c;
        if (o.lt == null && get(g, 6) != null && LINETYPES[String(get(g, 6)).toUpperCase()]) o.lt = String(get(g, 6)).toUpperCase();
        return o;
      }
      if (s.trace && e && e.type === 'solid2d') e.type = 'trace2d';
      if (s.nostyle && e && e.type === 'dim') delete e.dimstyle;
      if (s.x && s.x.trueColor != null && (get(g, 420) != null || !standsFor(+get(g, 62, 0), +s.x.trueColor))) { delete s.x.trueColor; if (get(g, 420) == null) delete s.x.color; }      // the colour was changed by another program
      if (s.x && e) { const { plane, ...x } = s.x; if (plane && !Ent.hasPlane(e) && e.type === 'dim') { delete x.ox; delete x.oy; } Object.assign(e, x); }      // (its plane is already taken into account, see readPlaced)
      return e;
    };
    /* An object on a plane of its own is written with the points where they lie in space, but it is kept in the coordinates of its
       plane: these are found again here. Points that do not lie on the plane were written in its coordinates and stay as they are. */
    const ontoPlane = (e, g, axes) => {
      if (!Ent.hasPlane || !Ent.hasPlane(e) || e.type === 'dim' || e.type === 'insert') return;
      const pl = e.plane, all = (c) => g.filter((p) => p[0] === c).map((p) => parseFloat(p[1])), read = (c) => { const X = all(c), Y = all(c + 10), Z = all(c + 20); return X.map((x, i) => ({ x, y: Y[i] || 0, z: Z[i] || 0 })); };
      const local = (w) => { const q = Ent.planeFrom3D(pl, w), b = Ent.planeTo3D(pl, q); return Math.hypot(b.x - w.x, b.y - w.y, (b.z || 0) - w.z) < 1e-5 * (1 + Math.abs(w.x) + Math.abs(w.y) + Math.abs(w.z)) ? q : null; };
      if (e.type === 'pline') {
        const h = all(38); if (!h.length) return; const L = e.pts.map((p) => local({ x: p.x, y: p.y, z: h[0] })); if (L.every(Boolean)) e.pts = e.pts.map((p, i) => ({ ...p, x: L[i].x, y: L[i].y })); return;
      }
      const A = read(10), B = read(11), a = A[0] && local(A[0]); if (!a) return; const dx = a.x - A[0].x, dy = a.y - A[0].y, b = B[0] && local(B[0]);
      if (e.type === 'circle' || e.type === 'arc' || e.type === 'ellipse') { e.cx += dx; e.cy += dy; }
      else if (e.type === 'line') { if (b) Object.assign(e, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }); }
      else if (e.type === 'xline' || e.type === 'ray') { e.x = a.x; e.y = a.y; if (axes) { const v = B[0], on = (q) => v.x * q.x + v.y * q.y + v.z * (q.z || 0); e.dx = on(pl.x); e.dy = on(pl.y); } else if (b) { const n = Math.hypot(b.x, b.y) || 1; e.dx = b.x / n; e.dy = b.y / n; } }
      else if (e.type === 'spline') { const L = B.map(local); if (e.pts && L.length === e.pts.length && L.every(Boolean)) e.pts = L.map((q) => ({ x: q.x, y: q.y })); }
      else if (e.x != null && e.y != null) { e.x += dx; e.y += dy; }
    };
    /* ---- dimension styles: DIMSTYLE records, header defaults and per-dimension overrides (XDATA "DSTYLE") ---- */
    const dimDefaults = () => {
      const metric = hdr.$MEASUREMENT != null ? +hdr.$MEASUREMENT === 1 : hdr.$INSUNITS != null && +hdr.$INSUNITS !== 1 && +hdr.$INSUNITS !== 2;
      const H = (k, d) => (hdr[k] != null && isFinite(+hdr[k]) ? +hdr[k] : d);
      return { 40: H('$DIMSCALE', 1), 41: H('$DIMASZ', metric ? 2.5 : 0.18), 42: H('$DIMEXO', metric ? 0.625 : 0.0625), 44: H('$DIMEXE', metric ? 1.25 : 0.18),
        140: H('$DIMTXT', metric ? 2.5 : 0.18), 144: H('$DIMLFAC', 1), 271: H('$DIMDEC', metric ? 2 : 4), 77: H('$DIMTAD', metric ? 1 : 0), 142: H('$DIMTSZ', 0), 3: hdr.$DIMPOST || '',
        47: H('$DIMTP', 0), 48: H('$DIMTM', 0), 146: H('$DIMTFAC', 1), 283: H('$DIMTOLJ', 1), 71: H('$DIMTOL', 0), 72: H('$DIMLIM', 0), 272: H('$DIMTDEC', null) };
    };
    const DIM_CODES = new Set([3, 4, 40, 41, 42, 43, 44, 45, 47, 48, 71, 72, 73, 74, 75, 76, 77, 78, 140, 141, 142, 143, 144, 146, 147, 170, 171, 173, 176, 177, 178, 179, 271, 272, 275, 277, 278, 279, 281, 282, 283, 284, 342, 343, 344]);
    /* the arrowheads that Cadora has under the names every CAD program knows */
    const ARROW_BLOCKS = { _DOT: 'dot', _OPEN30: 'open', _NONE: 'none', _OBLIQUE: 'oblique' };
    const arrowsOf = (st, v) => {      // 342: both ends; 173 = 1: 343 the first and 344 the second end
      const kind = (h) => { if (!h || String(h) === '0') return 'closed'; const nm = recNameByHandle[String(h).toUpperCase()]; return nm ? ARROW_BLOCKS[nm.toUpperCase()] || null : 'closed'; };
      const keep = (c) => { if (v[c] && String(v[c]) !== '0' && kind(v[c]) == null) (st._codes = st._codes || []).push([c, v[c]]); };
      if (+v[142] > 0) return;
      if (+v[173] === 1) {
        const a = kind(v[343]), b = kind(v[344]);
        if (a && b) { st.arrow = a; if (b !== a) st.arrow2 = b; } else { (st._codes = st._codes || []).push([173, '1']); keep(343); keep(344); }
      } else { const a = kind(v[342]); if (a) st.arrow = a; else keep(342); }
    };
    /* settings of the style dialog's Lines / Symbols / Text / Units tabs that DXF has codes for */
    const extraFrom = (v, n) => {
      const o = {};
      if (n(75)) o.se1 = true; if (n(76)) o.se2 = true; if (n(281)) o.sd1 = true; if (n(282)) o.sd2 = true;
      if (n(141)) o.cen = n(141);
      if (n(147) != null) { o.gap = Math.abs(n(147)); if (n(147) < 0) o.frame = true; }
      if (n(77) === 4) o.tad = 'below';
      if (n(73) === 1 && n(74) === 1) o.talign = 'horizontal'; else if (n(73) === 0 && n(74) === 1) o.talign = 'iso';
      if (n(277) != null) o.ufmt = { 1: 'scientific', 3: 'engineering', 4: 'architectural', 5: 'fractional' }[n(277)] || 'decimal';
      if (n(278) != null && n(278) > 0) o.dsep = String.fromCharCode(n(278));
      if (n(45) > 0) o.rnd = n(45);
      if (n(78) != null) { const z = n(78); o.zsup = (z & 4) && (z & 8) ? 'both' : (z & 4) ? 'lead' : (z & 8) ? 'trail' : ''; }
      if (n(275) != null) o.afmt = ['deg', 'dms', 'grad', 'rad'][n(275)] || 'deg';
      if (n(179) != null) o.adec = Math.max(0, Math.min(8, Math.round(n(179))));
      if (n(170)) o.alt = true;
      if (n(143) > 0) o.altf = n(143);
      if (n(171) != null) o.altd = Math.max(0, Math.min(8, Math.round(n(171))));
      if (v[4]) { const [pre, suf] = String(v[4]).includes('<>') ? String(v[4]).split('<>') : ['', String(v[4])]; o.altPre = decodeEsc(pre || ''); o.altSuf = decodeEsc(suf || ''); }
      if (n(284) != null) { const z = n(284); o.tolZsup = (z & 4) && (z & 8) ? 'both' : (z & 4) ? 'lead' : (z & 8) ? 'trail' : ''; }
      if (n(43) > 0) o.bsp = n(43);
      if (n(279) === 2) o.tmove = 'free'; else if (n(279) === 0) o.tmove0 = true;      // 2: text moved by hand gets no leader; 0 is written back as it was
      // colours of the dimension line, extension lines and text (ACI; 0 = by block, 256 = by layer and 7 = white/black follow the object)
      const clr = (c) => { const a = n(c); return a != null && a > 0 && a < 256 && a !== 7 && typeof ACI !== 'undefined' && ACI[a] ? ACI[a] : ''; };
      if (clr(176)) o.clrD = clr(176);
      if (clr(177)) o.clrE = clr(177);
      if (clr(178)) o.clrT = clr(178);
      return o;
    };
    const styleFrom = (v) => {   // v: { dxf code: value }
      const n = (c) => (v[c] != null && isFinite(+v[c]) ? +v[c] : null);
      const sc = n(40) || 1, tsz = n(142) || 0, post = String(v[3] || '');
      const [pre, suf] = post.includes('<>') ? post.split('<>') : ['', post];
      const st = { txt: n(140) || 2.5, asz: tsz > 0 ? tsz : (n(41) != null ? n(41) : 2.5), arrow: tsz > 0 ? 'oblique' : 'closed', exo: n(42) != null ? n(42) : 0.625, exe: n(44) != null ? n(44) : 1.25,
        dec: n(271) != null ? Math.max(0, Math.min(8, Math.round(n(271)))) : 2, prefix: decodeEsc(pre || ''), suffix: decodeEsc(suf || ''), scale: sc, tstyle: 'Standard',
        tad: n(77) === 0 ? 'centered' : 'above', lfac: n(144) > 0 ? n(144) : 1,
        tolMode: n(72) === 1 ? 'limits' : (n(71) === 1 ? (Math.abs((n(47) || 0) - (n(48) || 0)) > 1e-12 ? 'deviation' : 'symmetric') : ''), tolUpper: n(47) || 0, tolLower: n(48) || 0, tolFac: n(146) == null ? 1 : Math.abs(n(146)), tolDec: n(272) == null ? null : Math.max(0, Math.min(8, Math.round(n(272)))), tolJust: n(283) === 0 ? 'bottom' : n(283) === 2 ? 'top' : 'middle',
        ...extraFrom(v, n), _raw: v };
      /* settings that DXF has no code for, noted by Cadora: [setting, code, what was written there]; they hold as long as that is unchanged */
      for (const [k, t] of Object.entries(v._notes || {})) if (Array.isArray(t) && /^\w+$/.test(k) && k[0] !== '_' && (t[1] == null || (n(t[1]) != null && Math.abs(n(t[1]) - t[2]) < 1e-6 * (1 + Math.abs(t[2]))))) st[k] = t[0];
      return st;
    };
    const xdataStyle = (g) => {   // ACAD DSTYLE overrides: 1070 code, then its value
      const i0 = g.findIndex((p) => p[0] === 1000 && p[1] === 'DSTYLE');
      if (i0 < 0) return null;
      const o = {};
      for (let k = i0 + 1; k < g.length - 1; k++) {
        if (g[k][0] === 1002 && g[k][1] === '}') break;
        if (g[k][0] === 1070) { o[parseInt(g[k][1], 10)] = g[k + 1][1]; k++; }
      }
      return Object.keys(o).length ? o : null;
    };
    const dimStyleFor = (g) => {
      let name = unName(String(get(g, 3, '')).trim()) || 'Standard';
      if (!dimStyles[name]) { name = nameIn(dimStyles, name); if (!dimStyles[name]) dimStyles[name] = styleFrom(dimDefaults()); }
      const ov = xdataStyle(g);
      if (!ov) return name;
      const own = sidecar(g); if (own && own.ov) return name;      // Cadora notes what is set on this dimension alone in the dimension itself
      const key = name + JSON.stringify(ov);
      if (!dimOverrides.has(key)) {
        let nm = `${name}$${dimOverrides.size + 1}`;
        while (dimStyles[nm]) nm += '_';
        dimStyles[nm] = styleFrom({ ...dimStyles[name]._raw, ...ov });
        dimOverrides.set(key, nm);
      }
      return dimOverrides.get(key);
    };
    /* DIMENSION -> editable Cadora dimension; null when the type is not supported or the geometry does not give the stored measurement */
    function parseDim(g) {
      const t70 = parseInt(get(g, 70, '0'), 10) || 0, kindN = t70 & 7;
      const pt = (c) => P(getN(g, c), getN(g, c + 10));
      const has = (c) => get(g, c) != null;
      const raw = get(g, 1, '');
      const o = { ...base(g), type: 'dim', dimstyle: dimStyleFor(g) };
      if (raw && raw !== '<>') o.text = unName(cleanMText(raw));
      const m = has(42) ? getN(g, 42) : null;
      let e;
      if (kindN === 0 || kindN === 1) {
        const p1 = pt(13), p2 = pt(14), d = pt(10);
        e = { ...o, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ox: d.x, oy: d.y };
        if (kindN === 0) e.rot = G.rad(getN(g, 50));
        if ((t70 & 128) && has(11)) { const tp = pt(11); if (isFinite(tp.x) && isFinite(tp.y)) { e.tpx = tp.x; e.tpy = tp.y; } }   // the text was placed by hand
        else if (G.dist(p1, p2) < 1e-12) return null;
      } else if (kindN === 4) {
        const c = pt(10), q = pt(15), r = G.dist(c, q), t11 = pt(11);
        const t = has(11) && ((t70 & 128) !== 0 || Math.hypot(t11.x, t11.y) > 1e-9 || G.dist(c, t11) <= Math.max(1, r) * 3) ? t11 : q;
        e = { ...o, kind: 'rad', x1: c.x, y1: c.y, r, ox: t.x, oy: t.y };
      } else if (kindN === 3) {
        const a = pt(10), b = pt(15), c = G.mid(a, b), r = G.dist(a, b) / 2, t11 = pt(11);
        const t = has(11) && ((t70 & 128) !== 0 || Math.hypot(t11.x, t11.y) > 1e-9 || G.dist(c, t11) <= Math.max(1, r) * 3) ? t11 : a;
        e = { ...o, kind: 'dia', x1: c.x, y1: c.y, r, ox: t.x, oy: t.y };
      } else if (kindN === 2 || kindN === 5) {
        let v, p1, p2, arcAt;
        if (kindN === 5) { v = pt(15); p1 = pt(13); p2 = pt(14); arcAt = pt(10); }
        else {
          const a1 = pt(13), a2 = pt(14), b1 = pt(15), b2 = pt(10);
          const X = G.llInt(a1, a2, b1, b2);
          if (!X) return null;
          v = X.p; arcAt = pt(16);
          p1 = G.dist(a2, v) > G.dist(a1, v) ? a2 : a1; p2 = G.dist(b2, v) > G.dist(b1, v) ? b2 : b1;
        }
        if (G.dist(p1, v) < 1e-12 || G.dist(p2, v) < 1e-12) return null;
        e = { ...o, kind: 'ang', vx: v.x, vy: v.y, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ox: arcAt.x, oy: arcAt.y };
        if ((t70 & 128) && has(11)) { const tp = pt(11); if (isFinite(tp.x) && isFinite(tp.y)) { e.tpx = tp.x; e.tpy = tp.y; } }   // the text was placed by hand
      } else if (kindN === 6) {
        const b0 = pt(10), f = pt(13), l = pt(14);
        e = { ...o, kind: 'ord', x1: f.x, y1: f.y, ox: l.x, oy: l.y, axis: (t70 & 64) ? 'x' : 'y', bx: b0.x, by: b0.y };
      } else return null;
      if (m != null && isFinite(m) && Math.abs(m) > 1e-12) {   // check against AutoCAD's own measurement
        const lfac = (e.kind !== 'ang' && dimStyles[o.dimstyle] && dimStyles[o.dimstyle].lfac) || 1;
        const off = (x, k = 1) => { let v = Ent.dimValue(x); if (x.kind === 'ang') v = G.rad(v); else v *= k; return Math.abs(Math.abs(v) - Math.abs(m)) > 1e-4 * Math.max(1, Math.abs(m)); };
        if (off(e) && e.kind === 'ord') e.axis = e.axis === 'x' ? 'y' : 'x';   // some converters lose the X/Y-type flag
        if (off(e) && (Math.abs(lfac - 1) <= 1e-9 || off(e, lfac))) return null;
      }
      return e;
    }

    function parseHatch(g) {
      const o = { ...base(g), type: 'hatch', loops: [] };
      let k = 0;
      const at = (code) => { while (k < g.length && g[k][0] !== code) k++; return k < g.length ? g[k++][1] : null; };
      o.pattern = (get(g, 2, 'ANSI31') || 'ANSI31').toUpperCase();
      const solid = parseInt(get(g, 70, '0'), 10) === 1;
      if (solid) o.pattern = 'SOLID';
      const nLoops = parseInt(at(91) || '0', 10);
      for (let li = 0; li < nLoops; li++) {
        const flags = parseInt(at(92) || '0', 10);
        const loop = [];
        if (flags & 2) {
          const hasBulge = parseInt(at(72) || '0', 10);
          at(73);
          const n = parseInt(at(93) || '0', 10);
          const verts = [];
          for (let v = 0; v < n; v++) {
            const x = parseFloat(at(10)), y = parseFloat(at(20));
            let b = 0;
            if (hasBulge && g[k] && g[k][0] === 42) b = parseFloat(g[k++][1]);
            verts.push({ x, y, b });
          }
          for (const q of expandBulges(verts, true)) loop.push(q);
        } else {
          const nE = parseInt(at(93) || '0', 10);
          for (let ei = 0; ei < nE; ei++) {
            const et = parseInt(at(72) || '0', 10);
            if (et === 1) {
              const a = P(parseFloat(at(10)), parseFloat(at(20))), b = P(parseFloat(at(11)), parseFloat(at(21)));
              if (!loop.length || G.dist(loop[loop.length - 1], a) > 1e-9) loop.push(a);
              loop.push(b);
            } else if (et === 2) {
              const c = P(parseFloat(at(10)), parseFloat(at(20))), r = parseFloat(at(40));
              let a1 = G.rad(parseFloat(at(50))), a2 = G.rad(parseFloat(at(51)));
              const ccw = parseInt(at(73) || '1', 10);
              let span = a2 - a1; if (span <= 0) span += G.TAU;
              const n = Math.max(4, Math.ceil(span / (Math.PI / 24)));
              const pts = [];
              for (let s = 0; s <= n; s++) pts.push(ccw ? G.polar(c, a1 + span * s / n, r) : G.polar(c, -(a1 + span * s / n), r));
              for (const q of pts) loop.push(q);
            } else if (et === 3) {
              const c = P(parseFloat(at(10)), parseFloat(at(20))), mx = parseFloat(at(11)), my = parseFloat(at(21)), ratio = parseFloat(at(40));
              const t1 = G.rad(parseFloat(at(50))), t2 = G.rad(parseFloat(at(51)));
              const ra = Math.hypot(mx, my), rb = ra * ratio, rot = Math.atan2(my, mx);
              let span = t2 - t1; if (span <= 0) span += G.TAU;
              const n = Math.max(8, Math.ceil(span / (Math.PI / 24)));
              for (let s = 0; s <= n; s++) { const t = t1 + span * s / n, x = ra * Math.cos(t), y = rb * Math.sin(t); loop.push(P(c.x + x * Math.cos(rot) - y * Math.sin(rot), c.y + x * Math.sin(rot) + y * Math.cos(rot))); }
            } else break; // spline edges are not supported
          }
        }
        const clean = loop.filter((p, j) => j === 0 || G.dist(p, loop[j - 1]) > 1e-9);
        if (clean.length > 1 && G.dist(clean[0], clean[clean.length - 1]) < 1e-9) clean.pop();
        if (clean.length >= 3 && clean.every((p) => isFinite(p.x) && isFinite(p.y))) o.loops.push(clean);
      }
      const nLines = parseInt(at(78) || '0', 10);
      if (!solid && nLines > 0) {
        const pat = [];
        for (let pl = 0; pl < nLines; pl++) {
          const a = parseFloat(at(53)), ox = parseFloat(at(43)), oy = parseFloat(at(44)), offx = parseFloat(at(45)), offy = parseFloat(at(46));
          const nd = parseInt(at(79) || '0', 10);
          const dash = [];
          for (let d = 0; d < nd; d++) dash.push(parseFloat(at(49)));
          const u = P(Math.cos(G.rad(a)), Math.sin(G.rad(a))), n = G.perp(u);
          pat.push({ a, ox, oy, dx: offx * u.x + offy * u.y, dy: offx * n.x + offy * n.y, dash: dash.length ? dash : null });
        }
        if (pat.length && pat.every((p) => isFinite(p.a) && isFinite(p.dy) && Math.abs(p.dy) > 1e-9)) o.pat = pat;
      }
      if (!Object.prototype.hasOwnProperty.call(HATCH_PATTERNS, o.pattern) && !o.pat) o.pattern = 'ANSI31';
      return o.loops.length ? o : null;
    }

    function parseEntity(type, g) {
      switch (type) {
        case 'LINE': return { ...base(g), type: 'line', x1: getN(g, 10), y1: getN(g, 20), x2: getN(g, 11), y2: getN(g, 21) };
        case 'CIRCLE': return { ...base(g), type: 'circle', cx: getN(g, 10), cy: getN(g, 20), r: getN(g, 40) };
        case 'ARC': return { ...base(g), type: 'arc', cx: getN(g, 10), cy: getN(g, 20), r: getN(g, 40), a1: G.rad(getN(g, 50)), a2: G.rad(getN(g, 51)) };
        case 'TEXT': case 'ATTRIB': {
          if (type === 'ATTRIB' && (parseInt(get(g, 70, '0'), 10) & 1)) return null;
          const al = parseInt(get(g, 72, '0'), 10) || 0, val = parseInt(get(g, 73, '0'), 10) || 0;
          const style = styleOf(get(g, 7));
          const sh = textStyles[style] && textStyles[style].height ? textStyles[style].height : 0;
          const h = getN(g, 40, sh || 2.5) || 2.5;
          let rot = G.rad(getN(g, 50));
          const has11 = get(g, 11) != null;
          if ((al === 3 || al === 5) && has11) {
            const dx = getN(g, 11) - getN(g, 10), dy = getN(g, 21) - getN(g, 20);
            if (Math.hypot(dx, dy) > 1e-9) rot = Math.atan2(dy, dx);
          }
          const useAlignPt = has11 && (al === 1 || al === 2 || al === 4 || (al === 0 && val !== 0));
          let x = useAlignPt ? getN(g, 11) : getN(g, 10);
          let y = useAlignPt ? getN(g, 21) : getN(g, 20);
          const dyOff = (al === 4 || val === 2) ? -0.35 * h : (val === 3 ? -0.75 * h : 0);
          if (dyOff) { x -= dyOff * Math.sin(rot); y += dyOff * Math.cos(rot); }
          const out = {
            ...base(g), type: 'text', x, y, h, rot, text: decodeEsc(cleanText(get(g, 1, ''))),
            align: al === 2 ? 'right' : (al === 1 || al === 4) ? 'center' : 'left', style,
          };
          return Object.assign(out, widthOf(g, style));
        }
        case 'TOLERANCE': {
          // an editable feature control frame; the record is kept so an unchanged one is saved back exactly as it was
          const DP = typeof DxfProxy !== 'undefined' ? DxfProxy : (typeof window !== 'undefined' && window.DxfProxy);
          if (!DP || !DP.toTolerance) return null;
          const ov = xdataStyle(g);
          const T = DP.toTolerance(g, { dimStyles }, ov ? { txt: ov[140] != null ? +ov[140] : 0, scale: ov[40] != null ? +ov[40] : 0 } : null);
          if (!T) return null;
          const out = { ...base(g), type: 'gdtol', ...T };
          out._src = { type, groups: g, owner: get(g, 330) };
          out._srcSig = DP.tolSig(out);
          return out;
        }
        case 'LEADER': case 'MULTILEADER': case 'MLEADER': {
          // an editable leader; the record is kept so an unchanged leader is saved back exactly as it was
          const DP = typeof DxfProxy !== 'undefined' ? DxfProxy : (typeof window !== 'undefined' && window.DxfProxy);
          if (!DP || !DP.toLeader) return null;
          const L = DP.toLeader(type, g, { dimStyles });
          if (!L) return null;
          const out = { ...base(g), type: 'leader', ...L };
          if (L.text) out.text = decodeEsc(cleanMText(L.text));
          const an = type === 'LEADER' ? get(g, 340) : null; if (an) out._annot = String(an);
          out._src = { type, groups: g, owner: get(g, 330) };
          out._srcSig = DP.leaderSig(out);
          return out;
        }
        case 'MTEXT': {
          const txt = decodeEsc(cleanMText(g.filter((p) => p[0] === 3).map((p) => p[1]).join('') + get(g, 1, '')));
          const att = parseInt(get(g, 71, '1'), 10) || 1;
          const style = styleOf(get(g, 7));
          const sh = textStyles[style] && textStyles[style].height ? textStyles[style].height : 0;
          const h = getN(g, 40, sh || 2.5) || 2.5;
          let rot = G.rad(getN(g, 50));
          if (get(g, 11) != null) rot = Math.atan2(getN(g, 21), getN(g, 11));
          const col = (att - 1) % 3, row = Math.floor((att - 1) / 3);
          const w = getN(g, 41, 0);
          let align = col === 1 ? 'center' : col === 2 ? 'right' : 'left';
          if (col === 0 && w > 0) {
            const pm = /\\p(?:[^;]*[,x])?q([lcrj])[^;]*;/i.exec(txt);
            if (pm) align = pm[1].toLowerCase() === 'c' ? 'center' : pm[1].toLowerCase() === 'r' ? 'right' : 'left';
          }
          const nLines = Ent.wrapLines(txt, h, w).length;
          const totalH = h + (nLines - 1) * h * 1.667;
          const shiftY = row === 1 ? totalH / 2 : row === 2 ? totalH : 0;
          const shiftX = w ? (col === 1 ? -w / 2 : col === 2 ? -w : 0) : 0;
          const co = Math.cos(rot), si = Math.sin(rot);
          return { ...base(g), type: 'mtext', x: getN(g, 10) + shiftX * co - shiftY * si, y: getN(g, 20) + shiftX * si + shiftY * co, h, w, rot, text: txt, align, style };
        }
        case 'LWPOLYLINE': {
          const verts = [];
          for (const [c, v] of g) {
            if (c === 10) verts.push({ x: parseFloat(v), y: 0, b: 0 });
            else if (c === 20 && verts.length) verts[verts.length - 1].y = parseFloat(v);
            else if (c === 42 && verts.length) verts[verts.length - 1].b = parseFloat(v);
          }
          const closed = (parseInt(get(g, 70, '0'), 10) & 1) === 1;
          return verts.length >= 2 ? plineFrom(base(g), verts, closed) : null;
        }
        case 'ATTDEF': {
          const al = parseInt(get(g, 72, '0'), 10) || 0, val = parseInt(get(g, 73, '0'), 10) || 0;
          const style = styleOf(get(g, 7));
          const sh = textStyles[style] && textStyles[style].height ? textStyles[style].height : 0;
          const h = getN(g, 40, sh || 2.5) || 2.5, rot = G.rad(getN(g, 50));
          const useAlignPt = get(g, 11) != null && (al === 1 || al === 2 || al === 4 || (al === 0 && val !== 0));
          let x = useAlignPt ? getN(g, 11) : getN(g, 10), y = useAlignPt ? getN(g, 21) : getN(g, 20);
          const dyOff = (al === 4 || val === 2) ? -0.35 * h : (val === 3 ? -0.75 * h : 0);
          if (dyOff) { x -= dyOff * Math.sin(rot); y += dyOff * Math.cos(rot); }
          const out = { ...base(g), type: 'attdef', tag: get(g, 2, 'TAG'), prompt: decodeEsc(get(g, 3, '')), def: decodeEsc(cleanText(get(g, 1, ''))), x, y,
            h, rot, align: al === 2 ? 'right' : (al === 1 || al === 4) ? 'center' : 'left', invisible: (parseInt(get(g, 70, '0'), 10) & 1) === 1, style };
          return Object.assign(out, widthOf(g, style));
        }
        case 'SPLINE': {
          const fit = [], ctrl = [], knots = [];
          let lastCode = 0;
          for (const [c, v] of g) {
            if (c === 11) fit.push({ x: parseFloat(v), y: 0 });
            else if (c === 21 && lastCode === 11) fit[fit.length - 1].y = parseFloat(v);
            else if (c === 10) ctrl.push({ x: parseFloat(v), y: 0 });
            else if (c === 20 && lastCode === 10) ctrl[ctrl.length - 1].y = parseFloat(v);
            else if (c === 40) knots.push(parseFloat(v));
            lastCode = c;
          }
          const closed = (parseInt(get(g, 70, '0'), 10) & 1) === 1;
          if (fit.length >= 2) return { ...base(g), type: 'spline', pts: fit, closed };
          const deg = parseInt(get(g, 71, '3'), 10);
          if (ctrl.length < 2 || knots.length !== ctrl.length + deg + 1) return ctrl.length >= 2 ? { ...base(g), type: 'pline', pts: ctrl, closed: false } : null;
          /* the curve through points that Cadora draws, told by its control points only: found again when it is the very same curve */
          if (deg === 3 && ctrl.length >= 4 && (ctrl.length - 1) % 3 === 0 && knots.every((k, i) => i < 4 || i >= ctrl.length || knots[1 + 3 * Math.floor((i - 1) / 3)] === k)) {
            const ends = ctrl.filter((_, i) => i % 3 === 0), size = 1e-6 * (1 + ctrl.reduce((m, p) => Math.max(m, Math.abs(p.x), Math.abs(p.y)), 0));
            const same = (s) => { const bz = Ent.splineBeziers(s); return bz.length === ends.length - 1 && bz.every((b, i) => b.every((p, j) => G.dist(p, ctrl[3 * i + j]) <= size)); };
            const loop = G.dist(ends[0], ends[ends.length - 1]) <= size && ends.length > 3 ? { type: 'spline', pts: ends.slice(0, -1), closed: true } : null, open = { type: 'spline', pts: ends, closed: false };
            for (const s of [loop, open]) if (s && same(s)) return { ...base(g), ...s };
          }
          const pts = [], t0 = knots[deg], t1 = knots[ctrl.length], n = Math.max(16, ctrl.length * 12);
          for (let k = 0; k <= n; k++) pts.push(deBoor(deg, ctrl, knots, Math.min(t0 + (t1 - t0) * k / n, t1 - 1e-12)));
          return { ...base(g), type: 'pline', pts, closed };
        }
        case 'ELLIPSE': {
          const cx = getN(g, 10), cy = getN(g, 20), mx = getN(g, 11), my = getN(g, 21), ratio = getN(g, 40, 1);
          const t1 = getN(g, 41, 0), t2 = getN(g, 42, G.TAU);
          const ell = { type: 'ellipse', cx, cy, ra: Math.hypot(mx, my), rb: Math.hypot(mx, my) * ratio, rot: Math.atan2(my, mx) };
          // Test the original sweep before wrapping: a tiny positive arc is open.
          const sweep = t2 - t1;
          if (sweep !== 0 && Math.abs(Math.abs(sweep) - G.TAU) > 1e-10) {
            ell.a1 = t1;
            ell.a2 = t2;
          }
          return { ...base(g), ...ell };
        }
        case 'DIMENSION': case 'ARC_DIMENSION': {
          if (type === 'DIMENSION' && dimEditable) {
            const d = parseDim(g);
            if (d) {
              // AutoCAD's own picture of the dimension (its *D block) stays attached until the dimension is changed
              const bn = get(g, 2);
              // (a dimension Cadora wrote itself carries WEBCAD data and draws from it, unless the block it wrote is AutoCAD's picture)
              const sc = sidecar(g);
              if (bn && (!sc || sc.pic)) d._pic = { name: bn, tm: [getN(g, 11), getN(g, 21)] };
              return d;
            }
          }
          const name = get(g, 2);
          return name ? { ...base(g), type: 'insert', name, x: 0, y: 0, sx: 1, sy: 1, rot: 0 } : null;
        }
        case 'INSERT': {
          const name = get(g, 2);
          if (!name) return null;
          const isIns = type === 'INSERT';
          let sx = isIns ? getN(g, 41, 1) : 1, sy = isIns ? getN(g, 42, 1) : 1;
          let rot = isIns ? G.rad(getN(g, 50)) : 0;
          if (sy < 0) { sy = -sy; sx = -sx; rot += Math.PI; }
          const z = isIns ? getN(g, 30) : 0;
          /* repeated in columns and rows: an array of it (the distances do not grow with its scale) */
          const cols = Math.max(1, parseInt(get(g, 70, '1'), 10) || 1), rows = Math.max(1, parseInt(get(g, 71, '1'), 10) || 1), rep = {};
          if (cols * rows > 1) {
            const dx = getN(g, 44), dy = getN(g, 45), kx = getN(g, 41, 1) || 1, ky = getN(g, 42, 1) || 1;
            if (cols * rows <= MAX_REPEAT) rep.arr = { kind: 'rect', cols, rows, dx: dx / kx, dy: dy / ky, mi: true }; else rep._repeat = [cols, rows, dx, dy];
          }
          return { ...base(g), type: 'insert', name, x: isIns ? getN(g, 10) : 0, y: isIns ? getN(g, 20) : 0, sx, sy, rot, ...(z ? { z } : {}), ...rep };
        }
        case 'SOLID': case 'TRACE': {
          const pts = [P(getN(g, 10), getN(g, 20)), P(getN(g, 11), getN(g, 21)), P(getN(g, 13), getN(g, 23)), P(getN(g, 12), getN(g, 22))];
          const uniq = pts.filter((p, k) => k === 0 || G.dist(p, pts[k - 1]) > 1e-12);
          if (uniq.length > 3 && G.dist(uniq[0], uniq[uniq.length - 1]) < 1e-12) uniq.pop();
          if (uniq.length < 3) return null;
          // Keep the original quad object editable (was flattened to a hatch).
          return type === 'TRACE'
            ? { ...base(g), type: 'trace2d', pts: uniq }
            : { ...base(g), type: 'solid2d', pts: uniq };
        }
        case 'POLYLINE': {
          // Old-style POLYLINE: flag 8 = 3D polyline, flag 1 = closed. Vertices follow as VERTEX records (handled by caller via seq).
          const flags = parseInt(get(g, 70, '0'), 10) || 0;
          if (flags & 8) return { ...base(g), type: '__poly3d_start__', closed: !!(flags & 1) };
          return null;
        }
        case 'HATCH': return parseHatch(g);
        case 'POINT': return { ...base(g), type: 'point', x: getN(g, 10), y: getN(g, 20) };
        case 'XLINE': case 'RAY': return { ...base(g), type: type === 'RAY' ? 'ray' : 'xline', x: getN(g, 10), y: getN(g, 20), dx: getN(g, 11, 1), dy: getN(g, 21) };
        default: return null;
      }
    }

    while (i < pairs.length) {
      const [code, val] = pairs[i];
      if (code !== 0) {
        if (section === 'HEADER' && code === 9) {
          const name = val, groups = [];
          let k = i + 1;
          while (k < pairs.length && pairs[k][0] !== 9 && pairs[k][0] !== 0) { groups.push([pairs[k][0], pairs[k][1]]); k++; }
          if (!/^\$DIMA?POST$/.test(name)) for (const p of groups) if (p[0] === 1 || p[0] === 3) p[1] = p[1].trim();
          headerCodes[name] = groups;
          if (groups.length) hdr[name] = groups[0][1];
          i = k; continue;
        }
        i++; continue;
      }
      if (val === 'SECTION') { section = pairs[i + 1] ? pairs[i + 1][1] : null; i += 2; continue; }
      if (val === 'ENDSEC') { section = null; i++; continue; }
      if (val === 'EOF') break;
      if (section === 'TABLES' && val === 'DIMSTYLE') {
        const { g } = readEntity();
        const name = get(g, 2);
        if (name) {
          const v = dimDefaults();
          for (const [c, x] of g) if (DIM_CODES.has(c)) v[c] = x;
          const nt = sidecar(g); if (nt && nt.d && typeof nt.d === 'object') v._notes = nt.d;
          const tsh = get(g, 340); if (tsh) v._tstyleHandle = String(tsh).toUpperCase();
          const st = styleFrom(v);
          if (v._tstyleHandle) st._tstyleHandle = v._tstyleHandle;
          st._codes = stripWebcad(g.filter(([c]) => ![0, 2, 5, 70, 100, 105, 330, 340].includes(c) && !DIM_CODES.has(c)));
          if (!st._codes.length) delete st._codes;
          dimStyles[name] = st;
          const h = get(g, 105) || get(g, 5); if (h) tableHandles.dimstyle[name] = h;
        }
        continue;
      }
      if (section === 'TABLES' && val === 'STYLE') {
        const { g } = readEntity();
        const name = String(get(g, 2, '')).toUpperCase() === 'STANDARD' ? 'Standard' : get(g, 2);
        if (name) {
          for (const p of g) if (p[0] === 3 || p[0] === 4) p[1] = String(p[1]).trim();
          const st = { font: fontName(get(g, 3)), height: Math.max(0, getN(g, 40)), width: getN(g, 41, 1) || 1 };
          const ff = get(g, 3), bf = get(g, 4);
          if (ff) st.fontFile = ff;
          if (bf) st.bigFont = bf;
          st.oblique = getN(g, 50); st.flags = parseInt(get(g, 70, '0'), 10) || 0; st.gen = parseInt(get(g, 71, '0'), 10) || 0; st.lastH = getN(g, 42, 2.5);
          st._codes = g.filter(([c]) => ![0, 2, 5, 100, 330, 3, 4, 40, 41, 42, 50, 70, 71].includes(c));
          if (!st._codes.length) delete st._codes;
          const look = Ent.styleLook ? Ent.styleLook(st) : null; if (look && look.bold) st.bold = true; if (look && look.italic) st.italic = true;
          const note = (st._codes || []).findIndex(([c, v]) => +c === 1001 && v === 'WEBCAD');
          if (note >= 0) { st._codes.length = note; st._made = true; if (!st._codes.length) delete st._codes; }      // made while saving, for a text with a look of its own
          textStyles[name] = st;
          const h = get(g, 5); if (h) { tableHandles.style[name] = h; styleByHandle[String(h).toUpperCase()] = name; }
        }
        continue;
      }
      if (section === 'TABLES' && val === 'LTYPE') {
        const { g } = readEntity();
        const name = (get(g, 2) || '').toUpperCase();
        if (name) {
          const pat = g.filter((p) => p[0] === 49).map((p) => parseFloat(p[1])).filter((v) => isFinite(v));
          const def = { desc: unName(String(get(g, 3, name)).trim()) || name, pat, _codes: g.filter(([c]) => ![0, 2, 5, 70, 100, 330].includes(c)) };
          linetypes[name] = def;
          if (!LINETYPES[name]) LINETYPES[name] = { desc: def.desc, pat };
          const h = get(g, 5); if (h) tableHandles.ltype[name] = h;
        }
        continue;
      }
      if (section === 'TABLES' && val === 'BLOCK_RECORD') {
        const { g } = readEntity();
        const name = get(g, 2);
        if (name) { const h = get(g, 5); if (h) { tableHandles.blockRec[name] = h; recNameByHandle[String(h).toUpperCase()] = name; if (/^[*$]Paper_Space/i.test(name)) paperRecHandles.add(String(h).toUpperCase()); } }
        continue;
      }
      if (section === 'TABLES' && val === 'APPID') {
        const { g } = readEntity();
        const name = get(g, 2);
        if (name) { appIds.add(name); const h = get(g, 5); if (h) tableHandles.appid[name] = h; }
        continue;
      }
      if (section === 'TABLES' && val === 'LAYER') {
        const { g } = readEntity();
        const name = get(g, 2);
        if (name) {
          const c = parseInt(get(g, 62, '7'), 10);
          const lt = (get(g, 6) || '').toUpperCase();
          const f = parseInt(get(g, 70, '0'), 10) || 0;
          const l = { name, color: ACI[Math.abs(c)] ? Math.abs(c) : 7, visible: c >= 0 && !(f & 1), frozen: (f & 1) !== 0, locked: (f & 4) !== 0, lt: LINETYPES[lt] ? lt : 'CONTINUOUS', lw: lwOf(get(g, 370)) };
          const tc = get(g, 420); if (tc != null && String(tc).trim() && Number.isInteger(+tc) && +tc >= 0 && +tc <= 0xffffff) l.trueColor = +tc;
          const lwv = get(g, 370); if (lwv != null && +lwv > 0) l._lwDxf = +lwv;
          l._flags = f;
          if (c < 0 && (f & 1)) l._offToo = true;      // off and frozen
          if (get(g, 290) != null && +get(g, 290) === 0) l.plot = false;
          const app = (a) => { const i0 = g.findIndex((p) => p[0] === 1001 && String(p[1]).toUpperCase() === a.toUpperCase()); if (i0 < 0) return []; let k = i0 + 1; while (k < g.length && g[k][0] !== 1001) k++; return g.slice(i0 + 1, k); };
          const tr = app('AcCmTransparency').find((p) => p[0] === 1071); if (tr && ((+tr[1] >>> 24) & 3) === 2) { const t = Math.round((1 - (+tr[1] & 255) / 255) * 100); if (t > 0) l.transp = Math.min(90, t); }
          const ds = app('AcAecLayerStandard').filter((p) => p[0] === 1000)[1]; if (ds && ds[1]) l.desc = decodeEsc(ds[1]);
          const ls = sidecar(g);
          if (ls && ls.x) {
            if (ls.x.trueColor != null && l.trueColor == null) { if (standsFor(l.color, +ls.x.trueColor)) l.trueColor = +ls.x.trueColor; else delete ls.x.color; }
            if (ls.x.color != null) l.color = +ls.x.color;
            if (ls.x.flags != null) l._flags = (+ls.x.flags & ~5) | (f & 5);
          }
          let ownApp = false;
          const codes = stripWebcad(g).filter(([cc, x]) => { if (cc === 1001) ownApp = /^(AcCmTransparency|AcAecLayerStandard)$/i.test(x); return !(ownApp && cc >= 1000) && ![0, 2, 5, 100, 330, 62, 6, 370, 420, 390, 70, 290].includes(cc); });
          if (codes.length) l._codes = codes;
          const h = get(g, 5); if (h) tableHandles.layer[name] = h;
          layers.set(name, l);
        }
        continue;
      }
      if (section === 'CLASSES' && val === 'CLASS') {
        const { g } = readEntity();
        classRecs.push({ type: 'CLASS', groups: g });
        continue;
      }
      if (section === 'OBJECTS') {
        const { g } = readEntity();
        objectRecs.push({ type: val, groups: g });
        continue;
      }
      if (section === 'BLOCKS') {
        if (val === 'BLOCK') {
          const { g } = readEntity();
          const name = get(g, 2, '');
          const ps = /^[*$]paper_space/i.test(name), ms = /^[*$]model_space/i.test(name);   // R12 writes $MODEL_SPACE / $PAPER_SPACE
          curBlock = { name, base: P(getN(g, 10), getN(g, 20)), flags: parseInt(get(g, 70, '0'), 10) || 0, ents: [], raw: [], ps, ms, handle: get(g, 5), vps: 0 };
          if ((curBlock.flags & 4) && !ps && !ms) { curBlock.xref = unName(String(get(g, 1, '') || '').trim()); }
          if (name && curBlock.handle) tableHandles.block[name] = curBlock.handle;
          continue;
        }
        if (val === 'ENDBLK') {
          if (curBlock) {
            const append = (dst, src) => { for (const x of src) dst.push(x); };   // no spread: blocks can hold 100 000+ objects
            if (curBlock.ps) { append(paper, curBlock.ents); append(paperOf(curBlock.name), curBlock.ents); append(raw.paper, curBlock.raw); }
            else if (curBlock.ms) { append(entities, curBlock.ents); append(raw.entities, curBlock.raw); }
            else {
              blocks[curBlock.name] = { base: curBlock.base, flags: curBlock.flags, ents: curBlock.ents }; if (curBlock.handle) blocks[curBlock.name]._dxfHandle = curBlock.handle; if (curBlock.raw.length) blocks[curBlock.name].raw = curBlock.raw;
              if (curBlock.xref != null) { blocks[curBlock.name].xref = true; if (curBlock.xref) blocks[curBlock.name].xrefPath = curBlock.xref; xrefs.push({ name: curBlock.name, path: curBlock.xref }); }
            }
          }
          curBlock = null; readEntity(); continue;
        }
        if (!curBlock) { readEntity(); continue; }
      } else if (section !== 'ENTITIES') { readEntity(); continue; }

      if (fastRecs) {
        while (fastAt < fastRecs.n && fastRecs.u[fastAt * 12] < i) fastAt++;
        if (fastAt < fastRecs.n && fastRecs.u[fastAt * 12] === i) {   // parsed by the Rust fast lane
          const fe = buildFast(fastAt); i = fastRecs.u[fastAt * 12 + 1]; fastAt++;
          if (section === 'BLOCKS' && curBlock) curBlock.ents.push(fe); else entities.push(fe);
          continue;
        }
      }
      const { type, g } = readEntity();
      const side = sidecar(g), own = { own: side && side.x && side.x.plane && Ent.hasPlane(side.x) ? side.x.plane : null, axes: !!(side && side.a) };      // (axes: written in the axes of DXF, since 1.2.152)
      let e = null;
      const owner = String(get(g, 330, '')).toUpperCase();
      const inPaper = section === 'ENTITIES' && ((get(g, 67) != null && String(get(g, 67)).trim() === '1') || paperRecHandles.has(owner));
      let onPaper = inPaper, sheetVp = false;
      if (type === 'VIEWPORT') {
        // paper-space viewport into model space; id 1 is the layout's own sheet, status 0 means off
        // some converters leave the viewport id (69) out: the first viewport of a layout is then its sheet
        // (one by itself is the sheet when it shows the paper 1:1; versions before 1.2.163 wrote one of the user's own with flags 0)
        let id = parseInt(get(g, 69, ''), 10);
        const status = parseInt(get(g, 68, '1'), 10), w = getN(g, 40), h = getN(g, 41), vh = getN(g, 45);
        if (isNaN(id)) { const own1 = (parseInt(get(g, 90, '0'), 10) || 0) !== 0 && Math.abs(vh - h) < 1e-6 * h; id = section === 'ENTITIES' && ((vpNoId.get(owner) || 0) > 1 || own1) && !sheetSeen.has(owner) ? 1 : 2; if (section === 'ENTITIES') sheetSeen.add(owner); }
        // a layout that is not the current one keeps its viewports in its *Paper_SpaceN block, all switched off
        // (status 0, id 0); the first one there is the sheet itself
        const inBlk = section === 'BLOCKS' && curBlock && curBlock.ps, inLayoutBlock = inBlk && curBlock.vps++ > 0;
        sheetVp = (inBlk && !inLayoutBlock) || (section === 'ENTITIES' && id === 1);   // the layout's own sheet
        if (((section === 'ENTITIES' && id > 1 && status !== 0) || inLayoutBlock) && w > 0 && h > 0 && vh > 0) {
          const cx = getN(g, 10), cy = getN(g, 20);
          e = { type: 'vport', x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, cx: get(g, 12) != null ? getN(g, 12) : getN(g, 17), cy: get(g, 22) != null ? getN(g, 22) : getN(g, 27), k: h / vh, locked: false, layer: get(g, 8, '0') };
          if (inLayoutBlock) onPaper = true;
        }
      } else if (type === 'POLYLINE') {
        const verts = [];
        while (i < pairs.length && pairs[i][0] === 0 && pairs[i][1] === 'VERTEX') {
          const v = readEntity();
          if (parseInt(get(v.g, 70, '0'), 10) & 16) continue;
          verts.push({ x: getN(v.g, 10), y: getN(v.g, 20), z: getN(v.g, 30, 0), b: getN(v.g, 42, 0) });
        }
        if (i < pairs.length && pairs[i][1] === 'SEQEND') readEntity();
        const flags = parseInt(get(g, 70, '0'), 10) || 0;
        const closed = (flags & 1) === 1;
        if (flags & 8) {
          if (verts.length >= 2) e = { ...base(g), type: 'poly3d', pts: verts.map((v) => ({ x: v.x, y: v.y, z: v.z || 0 })), closed };
        } else if (verts.length >= 2) {
          const z = getN(g, 30) || (verts.every((v) => Math.abs(v.z - verts[0].z) <= Z_MIN) ? verts[0].z : 0), g1 = z === getN(g, 30) ? g : [...g.filter((p) => p[0] !== 30), [30, String(z)]];
          e = readPlaced('POLYLINE', g1, own, () => plineFrom(base(g), verts, closed));
        }
      } else if (type === 'INSERT' && parseInt(get(g, 66, '0'), 10) === 1) {
        try { e = scaleZ(readPlaced(type, g, own), getN(g, 43, 0), own.axes); } catch (err) { e = null; }
        const attribs = {}, world = {}, turned = facing(g);
        while (i < pairs.length && pairs[i][0] === 0 && pairs[i][1] === 'ATTRIB') {
          const a = readEntity(), tag = get(a.g, 2, '');
          attribs[tag] = decodeEsc(cleanText(get(a.g, 1, '')));
          // where AutoCAD shows this attribute (it can differ from the ATTDEF: moved, rotated, resized, hidden)
          let t = null; try { t = parseEntity('TEXT', a.g); if (t && turned && turned.down) t = Ent.transform(t, MIRROR); } catch (err) { t = null; }
          if (t && tag) world[tag] = { x: t.x, y: t.y, h: t.h, rot: t.rot || 0, align: t.align, style: t.style, ...(t.wf != null ? { wf: t.wf } : {}), layer: t.layer, ...(t.color != null ? { color: t.color } : {}), ...((parseInt(get(a.g, 70, '0'), 10) & 1) ? { inv: true } : {}) };
        }
        if (i < pairs.length && pairs[i][1] === 'SEQEND') readEntity();
        if (e) { e.attribs = attribs; if (Object.keys(world).length) Object.defineProperty(e, '_attWorld', { value: world, enumerable: false, configurable: true, writable: true }); }
      } else {
        try { e = readPlaced(type, g, own); if (type === 'INSERT') scaleZ(e, getN(g, 43, 0), own.axes); } catch (err) { e = null; }
      }
      if (side && side.skip) continue;
      if (side) { e = applySidecar(e, g); if (side.ps) onPaper = true; }
      if (!e) {
        // Objects Cadora cannot draw are kept verbatim so a save never loses them.
        const r0 = { type, groups: g, owner: get(g, 330) };
        if (sheetVp) r0.sheet = true;
        if (section === 'BLOCKS' && curBlock) curBlock.raw.push(r0);
        else if (onPaper) raw.paper.push(r0);
        else if (section === 'ENTITIES') raw.entities.push(r0);
        continue;
      }
      if (!e._dxfHandle) { const h = get(g, 5); if (h) e._dxfHandle = h; }
      // a reference to a block defined later in the file (nested title blocks, R12 *U blocks) is resolved at the end
      if (e.type === 'insert' && !blocks[e.name]) Object.defineProperty(e, '_rawRec', { value: { type, groups: g, owner: get(g, 330) }, enumerable: false, configurable: true });
      if (section === 'BLOCKS' && curBlock) curBlock.ents.push(e);
      else if (onPaper) { paper.push(e); paperOf(recNameByHandle[owner] || '*Paper_Space').push(e); }
      else if (section === 'ENTITIES') entities.push(e);
    }
    /* References whose block is not in the file stay as they were read, so a save keeps them. */
    const ok = (rawList) => (e) => {
      if (e.type !== 'insert' || blocks[e.name]) return true;
      if (e._rawRec) rawList.push(e._rawRec);
      return false;
    };
    let allEnts = entities.filter(ok(raw.entities));
    let paperEnts = paper.filter(ok(raw.paper));
    for (const [k, list] of paperBy) paperBy.set(k, list.filter((e) => e.type !== 'insert' || blocks[e.name]));
    for (const b of Object.values(blocks)) { const r = b.raw || []; b.ents = b.ents.filter(ok(r)); if (r.length) b.raw = r; }
    /* Attributes keep their own place, size, angle and visibility, stored in block coordinates so they
       follow the reference when it is moved, rotated or scaled. Only those that differ from the ATTDEF are kept. */
    const near = (a, b, tol) => Math.abs((a || 0) - (b || 0)) <= tol;
    const angDiff = (p, q) => { const d = Math.abs(((p - q) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return d; };
    for (const e of [...allEnts, ...paperEnts, ...Object.values(blocks).flatMap((b) => b.ents)]) {
      const w = e._attWorld;
      if (!w) continue;
      delete e._attWorld;
      const def = blocks[e.name];
      if (!def) continue;
      const m = Ent.insertMatrix(e, def.base || P(0, 0)), det = m[0] * m[3] - m[1] * m[2];
      if (!isFinite(det) || Math.abs(det) < 1e-18) continue;
      const inv = Ent.invAff(m), geo = {};
      for (const [tag, wg] of Object.entries(w)) {
        const l = Ent.transform({ type: 'text', text: '', ...wg }, inv);
        const g = { x: l.x, y: l.y, h: l.h, rot: l.rot || 0, align: wg.align || 'left', style: wg.style };
        if (wg.wf != null) g.wf = wg.wf;
        if (wg.layer) g.layer = wg.layer;
        if (wg.color != null) g.color = wg.color;
        if (wg.inv) g.inv = true;
        const a = def.ents.find((k) => k.type === 'attdef' && k.tag === tag);
        const tol = Math.max(1e-6, (a ? a.h || 1 : 1) * 1e-3);
        const same = a && near(a.x, g.x, tol) && near(a.y, g.y, tol) && near(a.h, g.h, tol) && angDiff(a.rot || 0, g.rot) < 1e-4
          && (a.align || 'left') === g.align && !!a.invisible === !!g.inv && (a.style || 'Standard') === (g.style || 'Standard');
        if (!same) geo[tag] = g;
      }
      if (Object.keys(geo).length) e.attribGeo = geo;
    }
    const drawn = [...paperEnts, ...[...paperBy.values()].flat()];
    for (const e of drawn) {      // a sheet is flat
      if (!Ent.hasPlane(e)) continue;
      if (Ent.isRaised(e)) delete e.plane; else if (e.type === 'line' && !savedPlanes) { const a = Ent.planeTo3D(e.plane, { x: e.x1, y: e.y1 }), b = Ent.planeTo3D(e.plane, { x: e.x2, y: e.y2 }); Object.assign(e, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }); delete e.plane; }
    }
    /* the picture of a dimension lies where the dimension does: it is kept in its coordinates */
    for (const e of [...allEnts, ...drawn, ...Object.values(blocks).flatMap((b) => b.ents)]) if (e.type === 'dim' && e._pic && blocks[e._pic.name]) {
      const own = e.plane && JSON.stringify(e.plane);
      for (const k of blocks[e._pic.name].ents) { if (k.type === 'insert') delete k.z; if (Ent.hasPlane(k) && (Ent.isRaised(k) || JSON.stringify(k.plane) === own)) delete k.plane; }
    }
    if (insertZ.size) {      // the height scale of a reference only matters when its block has heights in it
      for (const [e, sz] of insertZ) if (Ent.isTall(e, blocks)) e.sz = sz;
    }
    if (!savedPlanes) allEnts = laidFlat(allEnts);
    const layerUp = new Map([...layers.keys()].map((k) => [k.toUpperCase(), k]));
    for (const e of [...allEnts, ...paperEnts, ...Object.values(blocks).flatMap((b) => b.ents)]) if (e.layer && !layers.has(e.layer) && layerUp.has(e.layer.toUpperCase())) e.layer = layerUp.get(e.layer.toUpperCase());
    for (const e of [...allEnts, ...paperEnts, ...Object.values(blocks).flatMap((b) => b.ents)]) {
      if (e.layer && !layers.has(e.layer)) layers.set(e.layer, { name: e.layer, color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 });
    }
    for (const b of Object.values(blocks)) for (const rec of b.raw || []) {
      const name = get(rec.groups, 8, '0');
      if (name && !layers.has(name)) layers.set(name, { name, color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 });
    }
    if (!layers.has('0')) layers.set('0', { name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 });
    /* A radius / diameter dimension of an arc: learn which arc it measures (the arc with the same centre and radius), so that when its
       text sits on the far side of the circle the dimension line is carried round to the real arc by a thin extension arc, as
       AutoCAD does, instead of floating beside empty space. The generated drawing replaces the stored picture in that case. */
    {
      const arcs = allEnts.filter((x) => x.type === 'arc');
      if (arcs.length) for (const d of allEnts) {
        if (d.type !== 'dim' || (d.kind !== 'rad' && d.kind !== 'dia') || d.a1 != null) continue;
        const tol = 1e-3 * Math.max(1, d.r);
        const a = arcs.find((q) => Math.abs(q.cx - d.x1) < tol && Math.abs(q.cy - d.y1) < tol && Math.abs(q.r - d.r) < tol);
        if (!a) continue;
        d.a1 = a.a1; d.a2 = a.a2;
        const dir = Math.atan2(d.oy - d.y1, d.ox - d.x1);
        const inside = (ang) => G.angInArc(G.normAng(ang), G.normAng(a.a1), G.normAng(a.a2));
        if (d._pic && !inside(dir) && !(d.kind === 'dia' && inside(dir + Math.PI))) delete d._pic;
      }
    }
    // anonymous dimension blocks (*D...) that nothing references any more: the dimensions are drawn from their own data
    const used = new Set();
    const mark = (e) => {
      const nm = e.type === 'insert' ? e.name : (e.type === 'dim' && e._pic ? e._pic.name : null);   // a dimension keeps AutoCAD's picture of it
      if (nm && !used.has(nm)) { used.add(nm); const b = blocks[nm]; if (b) b.ents.forEach(mark); }
    };
    [...allEnts, ...paperEnts].forEach(mark);
    for (const [n, b] of Object.entries(blocks)) if (!n.startsWith('*')) b.ents.forEach(mark);
    const pointedAt = (h) => { h = String(h || '').toUpperCase(); const by = (g) => (g || []).some(([c, v]) => c > 330 && c < 370 && String(v).toUpperCase() === h); return !!h && (Object.values(dimStyles).some((s) => by(s._codes)) || [...raw.entities, ...raw.paper, ...objectRecs, ...allEnts.map((e) => e._src).filter(Boolean)].some((r) => by(r.groups))); };
    const keep = {};
    for (const [n, b] of Object.entries(blocks)) {
      const anon = /^\*D\d*$/i.test(n) || /^\*W\d+$/i.test(n) || (fromCadora && ARROW_BLOCKS[n.toUpperCase()] && !pointedAt(tableHandles.blockRec[n]));   // orphaned dimension / Cadora placeholder blocks, arrowheads that are written again when needed
      if (!anon || used.has(n)) keep[n] = b;
    }
    const styles = {};
    for (const [n, st] of Object.entries(dimStyles)) {
      if (st._tstyleHandle && styleByHandle[st._tstyleHandle]) st.tstyle = styleByHandle[st._tstyleHandle];
      if (st._raw) arrowsOf(st, st._raw);
      const { _raw, _tstyleHandle, ...rest } = st; styles[n] = rest;
    }
    /* Paper-space layouts by name and tab order (LAYOUT objects point at their *Paper_SpaceN block record). */
    const paperLayouts = [];
    {
      const byRec = {};
      for (const r of objectRecs) {
        if (r.type !== 'LAYOUT') continue;
        const k0 = r.groups.findIndex((p) => p[0] === 100 && p[1] === 'AcDbLayout');
        const gs = k0 >= 0 ? r.groups.slice(k0) : r.groups;
        const nm = unName(String(get(gs, 1, '')).trim()), rec = get(gs, 330), tab = parseInt(get(gs, 71, '0'), 10) || 0;
        const recName = rec != null ? recNameByHandle[String(rec).toUpperCase()] : null;
        if (!nm || !recName || /^[*$]model_space$/i.test(recName)) continue;
        byRec[/^[*$]paper_space$/i.test(recName) ? '*Paper_Space' : recName] = { name: nm, tab, inch: k0 > 0 && parseInt(get(r.groups.slice(0, k0), 72, '1'), 10) === 0 };      // paper measured in inches
      }
      const named = Object.keys(byRec).length > 0;
      const recOf = (k) => { const n = Object.keys(tableHandles.blockRec).find((x) => (k === '*Paper_Space' ? /^[*$]paper_space$/i.test(x) : x === k)); return n ? String(tableHandles.blockRec[n]).toUpperCase() : null; };
      const item = (name, tab, k, list) => { const o = { name, tab, ents: list, current: k === '*Paper_Space' }; const r = recOf(k); if (r) o.rec = r; return o; };
      for (const [k, info] of Object.entries(byRec)) paperLayouts.push({ ...item(info.name, info.tab, k, paperBy.get(k) || []), ...(info.inch ? { inch: true } : {}) });
      for (const [k, list] of paperBy) if (!byRec[k] && list.length) paperLayouts.push(item(named ? k.replace(/^[*$]/, '') : 'Layout1', 999, k, list));
      paperLayouts.sort((a, b) => a.tab - b.tab);
    }
    /* A damaged file can carry NaN or infinite numbers; an object with one would break zooming and drawing,
       so such objects are left out (and counted) instead of being loaded. */
    const finite = (v, depth = 0) => { if (v == null || depth > 5) return true; if (typeof v === 'number') return isFinite(v); if (typeof v !== 'object') return true; for (const k of Object.keys(v)) if (k !== '_raw' && !finite(v[k], depth + 1)) return false; return true; };
    let droppedBad = 0;
    const keepFinite = (list) => list.filter((e) => { if (finite(e)) return true; droppedBad++; return false; });
    allEnts = keepFinite(allEnts); paperEnts = keepFinite(paperEnts);
    for (const l of paperLayouts) if (l && Array.isArray(l.ents)) l.ents = keepFinite(l.ents);
    for (const b of Object.values(keep)) if (b && Array.isArray(b.ents)) b.ents = keepFinite(b.ents);
    const unitsCode = hdr.$INSUNITS != null ? +hdr.$INSUNITS : null;
    if (Object.values(textStyles).some((s) => s._made)) {      // styles made while saving go again, unless another program has put a text on one
      const inUse = new Set(); for (const l of [allEnts, paperEnts, ...paperLayouts.map((L) => L.ents || L.entities || []), ...Object.values(keep).map((b) => (b && b.ents) || [])]) for (const e of l) if (e && e.style) inUse.add(e.style);
      for (const n of Object.keys(textStyles)) if (textStyles[n]._made) { if (inUse.has(n)) delete textStyles[n]._made; else { delete textStyles[n]; delete tableHandles.style[n]; } }
    }
    const units = unitsCode == null ? null : (({ 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' })[unitsCode] || null);
    return {
      layers: [...layers.values()], entities: allEnts, paper: paperEnts, paperLayouts, xrefs: xrefs.filter((x) => keep[x.name]), blocks: keep, dimStyles: styles,
      textStyles, header: hdr, headerCodes, units, linetypes, tableHandles, droppedBad,
      raw: {
        entities: raw.entities, paper: raw.paper,
        blocks: Object.fromEntries(Object.entries(blocks).filter(([, b]) => b.raw && b.raw.length).map(([n, b]) => [n, b.raw])),
        objects: objectRecs, classes: classRecs, appIds: [...appIds],
      },
    };
  }

  /* ======================================================================
     Plotting: draw operations in paper millimetres, then PDF / SVG writers.
     items: [{ e, color, lt, lw }]  (blocks flattened, colours resolved)
     geom:  { area, k (mm per drawing unit), ox, oy, pw, ph, clip, mono, plotLw, ltScale }
     ====================================================================== */
  const PAPERS = {
    'ISO A4': [297, 210], 'ISO A3': [420, 297], 'ISO A2': [594, 420], 'ISO A1': [841, 594], 'ISO A0': [1189, 841],
    'ANSI A (Letter)': [279.4, 215.9], 'ANSI B (Tabloid)': [431.8, 279.4], 'ANSI C': [558.8, 431.8], 'ANSI D': [863.6, 558.8], 'ANSI E': [1117.6, 863.6],
  };

  function plotOps(items, geom) {
    const ops = [];
    const Xg = (p) => P(geom.ox + (p.x - geom.area.x1) * geom.k, geom.oy + (p.y - geom.area.y1) * geom.k);
    const ar = geom.area;
    const visible = (e) => { const b = Ent.bbox(e); return !(b.x2 < ar.x1 || b.x1 > ar.x2 || b.y2 < ar.y1 || b.y1 > ar.y2); };
    const arcBezM = (c, r, a1, span, X) => {
      const segs = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2)));
      const d = span / segs, out = [];
      for (let i = 0; i < segs; i++) {
        const a = a1 + d * i, b = a + d, kk = 4 / 3 * Math.tan(d / 4);
        const p0 = G.polar(c, a, r), p3 = G.polar(c, b, r);
        const p1 = P(p0.x - kk * r * Math.sin(a), p0.y + kk * r * Math.cos(a));
        const p2 = P(p3.x + kk * r * Math.sin(b), p3.y - kk * r * Math.cos(b));
        out.push({ c: [X(p1), X(p2), X(p3)], start: X(p0) });
      }
      return out;
    };
    const af0 = Ent.annoFactor ? Ent.annoFactor() : 1;
    for (const it of items) {
      const vp = it.vp;
      const Xd = Xg;
      if (Ent.setAnnoFactor) Ent.setAnnoFactor(it.af != null ? it.af : af0);   // viewport scale for annotative objects
      const X2 = vp ? (p) => P(p.x * vp.k + vp.tx, p.y * vp.k + vp.ty) : Xd;
      if (!vp && !visible(it.e)) continue;
      if (vp) { const b = Ent.bbox(it.e); if (b.x2 < vp.area.x1 || b.x1 > vp.area.x2 || b.y2 < vp.area.y1 || b.y1 > vp.area.y2) continue; }
      const clip = vp ? vp.clip : null;
      const k = vp ? vp.k : geom.k;
      if (it.e.type === 'image') {
        if (it.img) {
          const co = Math.cos(it.e.rot || 0), si = Math.sin(it.e.rot || 0);
          const o = X2(P(it.e.x, it.e.y));
          ops.push({ kind: 'image', clip, x: o.x, y: o.y, w: it.e.w * k, h: it.e.h * k, rot: it.e.rot || 0, img: it.img, co, si });
        }
        continue;
      }
      let color = it.color.toLowerCase();
      if (geom.mono || color === '#ffffff') color = '#000000';
      else if (geom.gray) { const n = parseInt(color.slice(1), 16), l = Math.round(0.3 * (n >> 16 & 255) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255)); const v = Math.min(200, l).toString(16).padStart(2, '0'); color = '#' + v + v + v; }
      let width = geom.plotLw ? Math.max(0.05, it.lw) : 0.18;
      if (geom.ctb) {   // plot style table: colour, lineweight and screening by object colour
        const st = geom.ctb[it.aci] || geom.ctb.all;
        if (st) {
          if (st.color) color = st.color;
          if (st.lw != null) width = Math.max(0.05, st.lw);
          if (st.screen != null && st.screen < 100) { const n = parseInt(color.slice(1), 16), k = st.screen / 100, mix = (c) => Math.round(255 - (255 - c) * k).toString(16).padStart(2, '0'); color = '#' + mix(n >> 16 & 255) + mix(n >> 8 & 255) + mix(n & 255); }
        }
      }
      const def = LINETYPES[it.lt];
      const es = it.ltScale > 0 ? it.ltScale : (it.e && it.e.ltScale > 0 ? it.e.ltScale : 1);
      const dash = def && def.pat.length && !['dim', 'text', 'mtext', 'leader', 'hatch'].includes(it.e.type)
        ? def.pat.map((v) => Math.max(0.1, Math.abs(v) * (geom.ltScale || 1) * es * k)) : null;
      const stroke = { kind: 'stroke', color, width, dash, d: [], clip };
      const X = X2, own = new Map();
      // a part with a colour of its own (coloured words, the colours of a dimension style); in a black or grey plot it is black or grey as well
      const clr = (c) => { c = String(c || '').toLowerCase(); if (!c || geom.ctb) return color; if (geom.mono || c === '#ffffff') return '#000000'; if (!geom.gray) return c;
        const n = parseInt(c.slice(1), 16), l = Math.min(200, Math.round(0.3 * (n >> 16 & 255) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255))).toString(16).padStart(2, '0'); return '#' + l + l + l; };
      const base = stroke, strokeOf = (pr) => { const c = pr.color ? clr(pr.color) : color; if (c === color) return base; if (!own.has(c)) own.set(c, { ...base, color: c, d: [] }); return own.get(c); };
      for (const pr of Ent.prims(it.e)) {
        const stroke = strokeOf(pr), color = stroke.color;
        switch (pr.k) {
          case 'seg': stroke.d.push(['M', X(pr.a)], ['L', X(pr.b)]); break;
          case 'circ': case 'arc': {
            const span = pr.k === 'circ' ? G.TAU : G.arcSpan(pr.a1, pr.a2);
            const bz = arcBezM(pr.c, pr.r, pr.k === 'circ' ? 0 : pr.a1, span, X);
            stroke.d.push(['M', bz[0].start]);
            for (const b of bz) stroke.d.push(['C', ...b.c]);
            break;
          }
          case 'tri': ops.push({ kind: 'fill', color, loops: [pr.pts.map(X)], clip }); break;
          case 'fill': ops.push({ kind: 'fill', color: pr.mask ? '#ffffff' : (pr.grad && !geom.mono ? pr.grad.c1 : color), loops: pr.loops.map((l) => l.map(X)), clip }); break;
          case 'text': {
            const shxApi = typeof SHXFonts !== 'undefined' ? SHXFonts : (typeof window !== 'undefined' && window.SHXFonts) || null;
            if (pr.shx && shxApi && shxApi.canDraw(pr.s)) {
              const lay = shxApi.layout(pr.s, pr.h, pr.shx, { wf: pr.wf || 1, align: pr.align || 'left', rot: pr.rot || 0, x: pr.p.x, y: pr.p.y, italic: !!pr.italic });
              const sd = [];
              for (const pl of lay.polylines) {
                if (!pl.length) continue;
                sd.push(['M', X(pl[0])]);
                for (let i = 1; i < pl.length; i++) sd.push(['L', X(pl[i])]);
              }
              if (sd.length) ops.push({ kind: 'stroke', color, width: Math.max(0.08, pr.h * k * (pr.bold ? 0.095 : lay.strokeRatio)), d: sd, clip });
            } else {
              ops.push({ kind: 'text', color, p: X(pr.p), size: pr.h * k, rot: pr.rot, s: pr.s, align: pr.align, font: pr.font, wf: pr.wf || 1, clip, ...(pr.bold ? { bold: true } : {}), ...(pr.italic ? { italic: true } : {}) });
            }
            break;
          }
        }
      }
      if (stroke.d.length) ops.push(stroke);
      for (const o of own.values()) if (o.d.length) ops.push(o);
    }
    if (Ent.setAnnoFactor) Ent.setAnnoFactor(af0);
    if (geom.stamp) ops.push({ kind: 'text', stamp: true, p: P(5, 1.5), size: 2.5, s: geom.stamp, color: '#000000', rot: 0, align: 'left' });
    return ops;
  }

  /* Helvetica widths (1/1000 em) for ASCII 32..126 */
  const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const helvWidth = (s, size) => { let w = 0; for (const ch of String(s)) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? HELV[c - 32] : 556; } return w / 1000 * size; };
  /* the letters a PDF font has by itself besides those: the place in the font (WinAnsi) and the width */
  const WINANSI = new Map([...'€128 556,‚130 222,ƒ131 556,„132 333,…133 1000,†134 556,‡135 556,ˆ136 333,‰137 1000,Š138 667,‹139 333,Œ140 1000,Ž142 611,‘145 222,’146 222,“147 333,”148 333,•149 350,–150 556,—151 1000,˜152 333,™153 1000,š154 500,›155 333,œ156 944,ž158 500,Ÿ159 667'.split(',').map((q) => [q[0], q.slice(1).split(' ').map(Number)]),
    ...[278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500].map((w, k) => [String.fromCharCode(160 + k), [160 + k, w]])]);
  const inPdfFont = (s) => { for (const ch of s) if (!(ch >= ' ' && ch <= '~') && !WINANSI.has(ch)) return false; return true; };
  const pdfStr = (s) => {
    let o = '';
    for (const ch of String(s)) {
      if (ch === '(' || ch === ')' || ch === '\\') o += '\\' + ch;
      else if (WINANSI.has(ch)) o += '\\' + WINANSI.get(ch)[0].toString(8).padStart(3, '0');
      else o += ch >= ' ' && ch <= '~' ? ch : '?';
    }
    return o;
  };
  const pdfUni = (s) => { let o = '<FEFF'; for (let k = 0; k < s.length; k++) o += s.charCodeAt(k).toString(16).toUpperCase().padStart(4, '0'); return o + '>'; };
  const pdfText = (s) => (inPdfFont(String(s)) ? `(${pdfStr(s)})` : pdfUni(String(s)));      // title and the like
  /* A text with letters the PDF fonts do not have (Telugu, Hindi, ₹ ⌀ ≤ ≥ ≠ Ω π ...): its shape as the screen draws it, 1200 dots to the
     inch, black or nothing, so it prints sharp in the colour of the text. null where there is no canvas. */
  let maskCv = null;
  function textMask(op) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = maskCv || (maskCv = document.createElement('canvas')), x = cv.getContext && cv.getContext('2d', { willReadFrequently: true }); if (!x) return null;
    let em = Math.min(400, Math.max(48, Math.round(op.size / 25.4 * 1200))); const set = () => { x.font = `${op.italic ? 'italic ' : ''}${op.bold ? 'bold ' : ''}${em}px ${Ent.fontCss(op.font)}`; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; return x.measureText(op.s); };
    let m = set(); if (m.width > 12000) { em = Math.max(12, Math.floor(em * 12000 / m.width)); m = set(); }
    const l = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + 2, r = Math.ceil(Math.max(m.width, m.actualBoundingBoxRight)) + 2, up = Math.ceil(Math.max(0, m.actualBoundingBoxAscent)) + 2, down = Math.ceil(Math.max(0, m.actualBoundingBoxDescent)) + 2, w = l + r, h = up + down;
    cv.width = w; cv.height = h; set(); x.fillStyle = '#000'; x.fillText(op.s, l, up);
    const px = x.getImageData(0, 0, w, h).data, row = (w + 7) >> 3, bits = new Uint8Array(row * h); for (let j = 0, k = 3; j < h; j++) for (let i = 0; i < w; i++, k += 4) if (px[k] > 127) bits[j * row + (i >> 3)] |= 128 >> (i & 7);
    return { w, h, data: runLength(bits), l: l / em, down: down / em, W: w / em, H: h / em, width: m.width / em };
  }
  /* RunLengthDecode: n < 128: n + 1 bytes follow; n > 128: the next byte 257 - n times; 128: the end */
  function runLength(b) {
    const out = [];
    for (let i = 0; i < b.length;) {
      let n = 1; while (n < 128 && b[i + n] === b[i] && i + n < b.length) n++;
      if (n > 1) { out.push(257 - n, b[i]); i += n; continue; }
      let e = i + 1; while (e < b.length && e - i < 128 && !(b[e] === b[e + 1] && b[e] === b[e + 2])) e++;
      out.push(e - i - 1); for (; i < e; i++) out.push(b[i]);
    }
    out.push(128); return Uint8Array.from(out);
  }
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => +(v / 255).toFixed(3)).join(' '); };
  const f = (v) => +(+v).toFixed(3);

  const pdfFont = (f, bold, italic) => 'F' + ((/times|georgia/i.test(f || '') ? 2 : /courier/i.test(f || '') ? 3 : 1) + (bold ? 3 : 0) + (italic ? 6 : 0));      // F1-F3 plain, F4-F6 bold, F7-F9 slanted, F10-F12 both
  /* the widths of the bold letters where they differ (ASCII; Helvetica-Bold) */
  const HELVB = new Map([...'!333"474&722\'238:333;333?611@975A722B722J556K722L611[333]333^584`333b611c556d611f333g611h611i278j278k556l278m889n611o611p611q611r389s556t333u611v556w778x556y556z500{389|280}389'.matchAll(/(\D)(\d{3})/g)].map((m) => [m[1], +m[2]]));
  const pdfWidth = (s, size, bold) => { let w = 0; for (const ch of String(s)) { const c = ch.charCodeAt(0), q = WINANSI.get(ch); w += bold && HELVB.has(ch) ? HELVB.get(ch) : c >= 32 && c <= 126 ? HELV[c - 32] : q ? q[1] : 556; } return w / 1000 * size; };
  const textWidthPdf = (s, size, font, bold) => (pdfFont(font) === 'F3' ? String(s).length * 0.6 * size : pdfWidth(s, size, bold) * (pdfFont(font) === 'F2' ? 0.93 : 1));
  function pageContent(ops, geom, imgRefs, maskRefs) {
    const MM = 72 / 25.4;
    const u = MM.toFixed(8), c = [`${u} 0 0 ${u} 0 0 cm`, '1 J 1 j q'];
    const cl = geom.clip;
    c.push(`${f(cl.x1)} ${f(cl.y1)} ${f(cl.x2 - cl.x1)} ${f(cl.y2 - cl.y1)} re W n`);
    let curClip = null;
    const setClip = (cp) => {
      if (cp === curClip) return;
      if (curClip) c.push('Q');
      if (cp) c.push(`q ${f(cp.x1)} ${f(cp.y1)} ${f(cp.x2 - cp.x1)} ${f(cp.y2 - cp.y1)} re W n`);
      curClip = cp;
    };
    for (const op of ops) {
      setClip(op.clip || null); if (op.stamp) c.push('Q q');      // the stamp stands below the frame
      if (op.kind === 'stroke') {
        c.push(`${rgb(op.color)} RG ${f(op.width)} w ${op.dash ? `[${op.dash.map(f).join(' ')}] 0 d` : '[] 0 d'}`);
        let path = '';
        for (const [cmd, ...pts] of op.d) path += cmd === 'M' ? `${f(pts[0].x)} ${f(pts[0].y)} m ` : cmd === 'L' ? `${f(pts[0].x)} ${f(pts[0].y)} l ` : `${pts.map((p) => `${f(p.x)} ${f(p.y)}`).join(' ')} c `;
        c.push(path + 'S');
      } else if (op.kind === 'fill') {
        let path = '';
        for (const l of op.loops) { path += `${f(l[0].x)} ${f(l[0].y)} m `; for (let i = 1; i < l.length; i++) path += `${f(l[i].x)} ${f(l[i].y)} l `; path += 'h '; }
        c.push(`${rgb(op.color)} rg ${path}f*`);
      } else if (op.kind === 'text' && op.size > 0.05) {
        const wide = maskRefs && !inPdfFont(op.s) ? maskRefs(op) : null;
        if (wide) {
          const { m, name } = wide, wf = op.wf || 1, z = op.size, co = Math.cos(op.rot), si = Math.sin(op.rot), dx = ((op.align === 'center' ? -m.width / 2 : op.align === 'right' ? -m.width : 0) - m.l) * z * wf, dy = -m.down * z;
          c.push(`/Span << /ActualText ${pdfUni(op.s)} >> BDC q ${rgb(op.color)} rg ${f(m.W * z * wf * co)} ${f(m.W * z * wf * si)} ${f(-m.H * z * si)} ${f(m.H * z * co)} ${f(op.p.x + dx * co - dy * si)} ${f(op.p.y + dx * si + dy * co)} cm /${name} Do Q EMC`);
          continue;
        }
        const w = textWidthPdf(op.s, op.size, op.font, op.bold) * (op.wf || 1);
        const dx = op.align === 'center' ? -w / 2 : op.align === 'right' ? -w : 0;
        const co = Math.cos(op.rot), si = Math.sin(op.rot), wf = op.wf || 1;
        c.push(`BT ${rgb(op.color)} rg /${pdfFont(op.font, op.bold, op.italic)} ${f(op.size)} Tf ${f(co * wf)} ${f(si * wf)} ${f(-si)} ${f(co)} ${f(op.p.x + dx * co)} ${f(op.p.y + dx * si)} Tm (${pdfStr(op.s)}) Tj ET`);
      } else if (op.kind === 'image' && imgRefs) {
        const name = imgRefs(op.img);
        c.push(`q ${f(op.w * op.co)} ${f(op.w * op.si)} ${f(-op.h * op.si)} ${f(op.h * op.co)} ${f(op.x)} ${f(op.y)} cm /${name} Do Q`);
      }
    }
    setClip(null); c.push('Q');
    return c.join('\n');
  }
  /* pages: [{ items, geom }]  -> one PDF with a page per sheet */
  function toPDFPages(pages, title = 'Cadora drawing') {
    const MM = 72 / 25.4;
    const objs = [];            // strings or {bin}
    const add = (o) => { objs.push(o); return objs.length; };
    const catalog = add(null), pagesObj = add(null);
    const FACE = ['Helvetica', 'Times-Roman', 'Courier', 'Helvetica-Bold', 'Times-Bold', 'Courier-Bold', 'Helvetica-Oblique', 'Times-Italic', 'Courier-Oblique', 'Helvetica-BoldOblique', 'Times-BoldItalic', 'Courier-BoldOblique'], fonts = new Map();
    const fontId = (n) => { if (!fonts.has(n)) fonts.set(n, add(`<< /Type /Font /Subtype /Type1 /BaseFont /${FACE[+n.slice(1) - 1]} /Encoding /WinAnsiEncoding >>`)); return fonts.get(n); };
    const images = new Map(), masks = new Map();
    const kids = [];
    for (const pg of pages) {
      const ops = plotOps(pg.items, pg.geom);
      const used = {}, faces = new Set(['F1', 'F2', 'F3']); for (const op of ops) if (op.kind === 'text') faces.add(pdfFont(op.font, op.bold, op.italic));
      const ref = (img) => {
        if (!images.has(img)) {
          const head = `<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.data.length} >>\nstream\n`;
          images.set(img, { id: add({ head, bin: img.data, tail: '\nendstream' }), name: 'Im' + (images.size + 1) });
        }
        const r = images.get(img); used[r.name] = r.id; return r.name;
      };
      const maskRef = (op) => {
        const key = `${op.font || ''}|${op.bold ? 1 : 0}${op.italic ? 1 : 0}|${op.size.toFixed(2)}|${op.s}`;
        if (!masks.has(key)) {
          const m = textMask(op); if (!m) return null;
          masks.set(key, { m, name: 'Tx' + (masks.size + 1), id: add({ head: `<< /Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Filter /RunLengthDecode /Length ${m.data.length} >>\nstream\n`, bin: m.data, tail: '\nendstream' }) }); m.data = null;
        }
        const r = masks.get(key); used[r.name] = r.id; return r;
      };
      const content = pageContent(ops, pg.geom, ref, maskRef);
      const cid = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      const xo = Object.keys(used).length ? ` /XObject << ${Object.entries(used).map(([n, id]) => `/${n} ${id} 0 R`).join(' ')} >>` : '';
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${f(pg.geom.pw * MM)} ${f(pg.geom.ph * MM)}] /Resources << /Font << ${[...faces].map((n) => `/${n} ${fontId(n)} 0 R`).join(' ')} >>${xo} >> /Contents ${cid} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title ${pdfText(title)} /Producer (Cadora) >>`);
    const parts = [];
    let len = 0;
    const push = (x) => { if (typeof x === 'string') { const b = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) b[i] = x.charCodeAt(i) & 255; parts.push(b); len += b.length; } else { parts.push(x); len += x.length; } };
    push('%PDF-1.4\n%âãÏÓ\n');
    const offs = [];
    objs.forEach((o, i) => {
      offs.push(len);
      push(`${i + 1} 0 obj\n`);
      if (typeof o === 'string') push(o); else { push(o.head); push(o.bin); push(o.tail); }
      push('\nendobj\n');
    });
    const xref = len;
    push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join(''));
    push(`trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  const toPDF = (items, geom, title) => toPDFPages([{ items, geom }], title);

  function toSVG(items, geom) {
    const ops = plotOps(items, geom);
    const H = geom.ph;
    const Y = (p) => f(H - p.y);
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const parts = [];
    const clips = new Map();
    const clipAttr = (cp) => {
      if (!cp) return '';
      if (!clips.has(cp)) clips.set(cp, 'v' + clips.size);
      return ` clip-path="url(#${clips.get(cp)})"`;
    };
    for (const op of ops) {
      const ca = clipAttr(op.clip);
      if (op.stamp) parts.push('</g>\n<g fill="none">');
      if (ca) parts.push(`<g${ca}>`);
      if (op.kind === 'image') {
        parts.push(`<image href="${op.img.url}" x="0" y="${f(-op.h)}" width="${f(op.w)}" height="${f(op.h)}" preserveAspectRatio="none" transform="translate(${f(op.x)} ${f(H - op.y)}) rotate(${f(-G.deg(op.rot))})"/>`);
      } else if (op.kind === 'stroke') {
        let d = '';
        for (const [cmd, ...pts] of op.d) d += `${cmd}${pts.map((p) => `${f(p.x)} ${Y(p)}`).join(' ')} `;
        parts.push(`<path d="${d.trim()}" stroke="${op.color}" stroke-width="${f(op.width)}"${op.dash ? ` stroke-dasharray="${op.dash.map(f).join(' ')}"` : ''}/>`);
      } else if (op.kind === 'fill') {
        const d = op.loops.map((l) => 'M' + l.map((p) => `${f(p.x)} ${Y(p)}`).join(' L') + ' Z').join(' ');
        parts.push(`<path d="${d}" fill="${op.color}" fill-rule="evenodd" stroke="none"/>`);
      } else if (op.kind === 'text') {
        const anchor = op.align === 'center' ? 'middle' : op.align === 'right' ? 'end' : 'start';
        parts.push(`<text transform="translate(${f(op.p.x)} ${Y(op.p)}) rotate(${f(-G.deg(op.rot))}) scale(${f(op.wf || 1)} 1)" font-size="${f(op.size)}" font-family="${esc(Ent.fontCss(op.font)).replace(/"/g, '&quot;')}" text-anchor="${anchor}"${op.bold ? ' font-weight="bold"' : ''}${op.italic ? ' font-style="italic"' : ''} fill="${op.color}" stroke="none">${esc(op.s)}</text>`);
      }
      if (ca) parts.push('</g>');
    }
    const clipDefs = [...clips.entries()].map(([cp, id]) => `<clipPath id="${id}"><rect x="${f(cp.x1)}" y="${f(H - cp.y2)}" width="${f(cp.x2 - cp.x1)}" height="${f(cp.y2 - cp.y1)}"/></clipPath>`).join('');
    const cl = geom.clip;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${f(geom.pw)}mm" height="${f(geom.ph)}mm" viewBox="0 0 ${f(geom.pw)} ${f(geom.ph)}">\n` +
      `<defs>${clipDefs}<clipPath id="c"><rect x="${f(cl.x1)}" y="${f(H - cl.y2)}" width="${f(cl.x2 - cl.x1)}" height="${f(cl.y2 - cl.y1)}"/></clipPath></defs>\n` +
      `<rect width="100%" height="100%" fill="#ffffff"/>\n` +
      `<g clip-path="url(#c)" fill="none" stroke-linecap="round" stroke-linejoin="round">\n${parts.join('\n')}\n</g>\n</svg>\n`;
  }

  function download(name, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /* what is wrong with the text of a DXF file: nothing (null), { bad } when it cannot be one, { cut } when its end is missing */
  function dxfFault(text) {
    const s = String(text || ''); if (!s.replace(/[\s\0]+/g, '')) return { bad: 'the file is empty' };
    if (/^AutoCAD Binary DXF/.test(s)) return { bad: 'it is a binary DXF; save it as an ASCII DXF or as a DWG in the program that made it' };
    if (!/^[ \t]*0[ \t]*\r?\n[ \t]*SECTION[ \t]*\r?$/m.test(s)) return { bad: /^AC10\d\d/.test(s) ? 'it is a DWG file with the wrong ending; rename it to .dwg' : /^%PDF/.test(s) ? 'it is a PDF file with the wrong ending' : 'it is not a DXF drawing, or it is badly damaged' };
    return /(^|\n)[ \t]*0[ \t]*\r?\n[ \t]*EOF[\s\0\x1a]*$/.test(s.slice(-400)) ? null : { cut: true };
  }
  /* save a file and tell it: the desktop app asks where, and nothing is told when the user cancels there */
  function deliver(name, content, mime, tell) { const r = IO.download(name, content, mime); if (r && typeof r.then === 'function') return r.then((ok) => { if (ok !== false) tell(); return ok !== false; }); tell(); return r; }

  return { dxfFault, deliver, toDXF, fromDXF, asciiDxf, aciOf, dxfCaret, dxfUncaret, plotOps, toPDF, toPDFPages, toSVG, download, PAPERS, helvWidth, bulgePts };
})();
