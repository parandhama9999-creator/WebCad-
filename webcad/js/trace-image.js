// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* TRACEIMAGE: a scanned or photographed drawing becomes lines, arcs and circles that can be edited. The reading of the picture is in tracer.js;
 * here are the picture itself (a file, a picture in the drawing, a page of a PDF), the layers, the real size and the marks for checking. */
'use strict';
const TraceImage = (() => {
  const W = () => window.WebCAD, P = (x, y) => ({ x, y }), TAU = 2 * Math.PI, req = (type, prompt, o = {}) => ({ type, prompt, ...o }), opt = (r) => (r && r.option) || null, f = (v) => Ent.fmt(v), wait = (p) => window.DrawingViews.waitFor(p);
  const PICTURES = 'image/png,image/jpeg,image/webp,image/bmp,image/gif', LAYERS = { line: ['Outline', 7], thin: ['Thin lines', 4], hidden: ['Hidden', 8, 'HIDDEN'], center: ['Center', 6, 'CENTER'], hatch: ['Hatching', 8], dim: ['Dimensions', 3], text: ['Letters (traced)', 2], check: ['Check', 1], picture: ['Picture', 8] }, MOST = 36e6;
  const STAGE = { ink: 'finding the ink', thin: 'following the lines', pieces: 'lines and arcs', merge: 'joining the pieces', dashes: 'dashed lines', photo: 'setting the photo straight', joints: 'corners and check' };
  let waiting = null;

  /* ---- the picture ---- */
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return { c, x }; };
  const load = (src) => new Promise((done, bad) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => bad(new Error('this is not a picture that can be shown')); i.src = src; });
  function pixels(img) { const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, k = Math.min(1, Math.sqrt(MOST / (w0 * h0))), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k)), { c, x } = canvas(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); return { pic: { w, h, data: x.getImageData(0, 0, w, h).data }, c, k }; }
  /* only the part of a picture that IMAGECLIP leaves visible, so that the table under the sheet or a second drawing can be left out */
  function clipped(got, e) {
    const q = e.clip && !e.clip.off && Array.isArray(e.clip.pts) && e.clip.pts.length > 2 ? e.clip.pts : null; if (!q) return got; const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), { w, h } = got.pic, t = q.map((p) => P(((p.x - e.x) * co + (p.y - e.y) * si) * w / e.w, ((p.y - e.y) * co - (p.x - e.x) * si) * h / e.h));
    const x1 = Math.max(0, Math.floor(Math.min(...t.map((p) => p.x)))), x2 = Math.min(w, Math.ceil(Math.max(...t.map((p) => p.x)))), y1 = Math.max(0, Math.floor(Math.min(...t.map((p) => p.y)))), y2 = Math.min(h, Math.ceil(Math.max(...t.map((p) => p.y)))); if (x2 - x1 < 50 || y2 - y1 < 50) return got;
    const c = canvas(x2 - x1, y2 - y1); c.x.drawImage(got.c, -x1, y2 - h); return { ...got, c: c.c, pic: { w: x2 - x1, h: y2 - y1, data: c.x.getImageData(0, 0, x2 - x1, y2 - y1).data }, part: { x: x1, y: y1, w, h, pts: t } };
  }
  /* points per inch as the scanner wrote them into the file. Cameras and phones write 72 or 96, which says nothing */
  function density(b) {
    const u16 = (i) => (b[i] << 8) | b[i + 1], u32 = (i) => u16(i) * 65536 + u16(i + 2); let d = 0;
    if (b[0] === 0x89 && b[1] === 0x50) { for (let i = 8; i + 12 < b.length;) { const n = u32(i), t = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]); if (t === 'pHYs') { if (b[i + 16] === 1) d = u32(i + 8) * 0.0254; break; } if (t === 'IDAT') break; i += n + 12; } }
    else if (b[0] === 0xff && b[1] === 0xd8) { for (let i = 2; i + 18 < b.length && b[i] === 0xff;) { if (b[i + 1] === 0xe0 && b[i + 4] === 0x4a && b[i + 5] === 0x46) { d = u16(i + 12) * (b[i + 11] === 2 ? 2.54 : b[i + 11] === 1 ? 1 : 0); break; } if (b[i + 1] === 0xda) break; i += 2 + u16(i + 2); } }
    return d > 99 && d < 2500 ? d : 0;
  }
  /* a page of a PDF as a picture: as fine as the picture in it, so that nothing is lost and nothing invented */
  async function pagePicture(pdf, n) {
    const lib = await window.CadoraPlus2.pdfjs(), page = await pdf.getPage(n), v1 = page.getViewport({ scale: 1 }); let dpi = 0; try { const ops = await page.getOperatorList(); let m = [1, 0, 0, 1, 0, 0]; const st = [], mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]], O = lib.OPS; ops.fnArray.forEach((fn, i) => { const a = ops.argsArray[i]; /* scanners often keep the lines as a mask, twice as fine as the coloured picture under it */ const mask = fn === O.paintImageMaskXObject && a && a[0] && a[0].width; if (fn === O.save) st.push(m); else if (fn === O.restore) m = st.pop() || m; else if (fn === O.transform) m = mul(m, a); else if (((fn === O.paintImageXObject || fn === O.paintJpegXObject) && a && a[1] > 200) || mask > 200) { const pt = Math.hypot(m[0], m[1]); if (pt > 0.3 * Math.min(v1.width, v1.height)) dpi = Math.max(dpi, (mask || a[1]) / pt * 72); } }); } catch (e) { /* the usual fineness will do */ }
    dpi = Math.max(100, Math.min(600, dpi || 300)); dpi = Math.min(dpi, 72 * Math.sqrt(MOST / (v1.width * v1.height))); const vp = page.getViewport({ scale: dpi / 72 }), { c, x } = canvas(Math.round(vp.width), Math.round(vp.height)); /* a coarser layer is enlarged smoothly, not in steps: steps hide the arrow heads */ Object.defineProperty(x, 'imageSmoothingEnabled', { get: () => true, set() {} }); x.imageSmoothingQuality = 'high'; await page.render({ canvasContext: x, viewport: vp }).promise; return { pic: { w: c.width, h: c.height, data: x.getImageData(0, 0, c.width, c.height).data }, c, dpi };
  }
  /* the picture that lies under the trace: small enough for the drawing file and for Undo */
  function under(c, flat) {
    if (flat) { const q = canvas(flat.w, flat.h), d = q.x.createImageData(flat.w, flat.h); for (let i = 0, j = 0; i < flat.gray.length; i++, j += 4) { d.data[j] = d.data[j + 1] = d.data[j + 2] = flat.gray[i]; d.data[j + 3] = 255; } q.x.putImageData(d, 0, 0); c = q.c; }
    const k = Math.min(1, 2600 / Math.max(c.width, c.height)); if (k < 1) { const q = canvas(Math.round(c.width * k), Math.round(c.height * k)); q.x.imageSmoothingQuality = 'high'; q.x.drawImage(c, 0, 0, q.c.width, q.c.height); c = q.c; } return c.toDataURL('image/jpeg', 0.82);
  }

  /* ---- the work: on its own thread, or bit by bit where there is none ---- */
  function reader() {
    let w = null, last = null, stopped = false; try { w = new Worker(new URL('js/tracer.js', document.baseURI).href); } catch (e) { w = null; }
    const ask = (msg, move, tell) => new Promise((done, bad) => { w.onmessage = (ev) => { const m = ev.data; if (m.error) bad(new Error(m.error)); else if (m.out) done(m); else tell(m.at); }; w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); bad(Object.assign(new Error(e.message || 'no thread'), { thread: true })); }; w.postMessage(msg, move); });
    const here = async (pic, o, tell) => { const g = Tracer.run(pic, o); let t = Date.now(); for (;;) { if (stopped) return new Promise(() => {}); const q = g.next(); if (q.done) { last = q.value.R; return q.value; } tell(q.value); if (Date.now() - t > 60) { await new Promise((r) => setTimeout(r, 0)); t = Date.now(); } } };
    return { async run(pic, o, tell) { if (w) { try { return await ask({ pic, opt: o }, [], tell); } catch (e) { if (!e.thread) throw e; w.terminate(); w = null; } } return here(pic, o, tell); }, async again(o) { return w ? (await ask({ again: o }, [], () => {})).out : Tracer.result(last, Tracer.finish(last, o)); }, end() { if (w) w.terminate(); w = null; last = null; stopped = true; } };
  }

  /* ---- the drawing ---- */
  /* place: { k: size of a point, x, y: where the lower left corner of the straightened picture comes, rot } */
  function objects(R, place, dims) {
    const { k } = place, co = Math.cos(place.rot || 0), si = Math.sin(place.rot || 0), O = R.picture, at = (q) => { const x = (q.x - O.x) * k, y = (q.y - O.y) * k; return P(place.x + x * co - y * si, place.y + x * si + y * co); }, out = [], add = (e, role, extra) => out.push({ ...e, layer: LAYERS[role][0], ...extra });
    /* a real dimension takes the place of the traced line, heads and figures; a leader with its note stays */
    const gone = { pieces: new Set(), arrows: new Set(), glyphs: new Set(), missed: new Set() }; if (dims) for (const d of R.dims) for (const k in gone) for (const i of d[k]) gone[k].add(i); const left = (k) => R[k].filter((_, i) => !gone[k].has(i));
    for (const s of left('pieces')) { const role = LAYERS[s.role] ? s.role : 'line', a = at(s.a), b = at(s.b), red = s.doubt ? { color: 1 } : {}, dash = s.dashLen ? { ltScale: +Math.max(1e-4, (s.gap * k) / (role === 'center' ? 4 : 3)).toPrecision(3) } : {};
      if (s.k === 'line') add({ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, role, { ...red, ...dash }); else { const c = at(s.c); if (Math.abs(s.sweep) > TAU - 1e-6) add({ type: 'circle', cx: c.x, cy: c.y, r: s.r * k }, role, { ...red, ...dash }); else { const [u, v] = s.sweep > 0 ? [a, b] : [b, a]; add({ type: 'arc', cx: c.x, cy: c.y, r: s.r * k, a1: Math.atan2(u.y - c.y, u.x - c.x), a2: Math.atan2(v.y - c.y, v.x - c.x) }, role, { ...red, ...dash }); } } }
    for (const a of left('arrows')) { const m = P(a.tip.x - a.u.x * a.l, a.tip.y - a.u.y * a.l), h = a.wide / 2; add({ type: 'hatch', pattern: 'SOLID', loops: [[a.tip, P(m.x - a.u.y * h, m.y + a.u.x * h), P(m.x + a.u.y * h, m.y - a.u.x * h)].map(at)] }, 'dim'); }
    for (const g of left('glyphs')) if (g.length > 1) add({ type: 'pline', closed: false, pts: g.map(at), bulges: g.map(() => 0) }, 'text');
    const grow = 1.2 * R.line; for (const m of left('missed')) { const x = m.map((q) => q.x), y = m.map((q) => q.y), b = [P(Math.min(...x) - grow, Math.min(...y) - grow), P(Math.max(...x) + grow, Math.min(...y) - grow), P(Math.max(...x) + grow, Math.max(...y) + grow), P(Math.min(...x) - grow, Math.max(...y) + grow)]; add({ type: 'pline', closed: true, pts: b.map(at), bulges: [0, 0, 0, 0] }, 'check'); }
    if (dims) for (const d of R.dims) {
      const red = (R.uneven ? !clear(d) || (d.doubt && !d.off) : d.doubt) ? { color: 1 } : {}, c = d.k === 'line' ? null : at(d.c); if (c) { const u = P(d.u.x * co - d.u.y * si, d.u.x * si + d.u.y * co), e = d.end ? at(d.end) : null, z = e ? d.r * k + 3 * R.figure * k : 0.5 * d.r * k, w = e && (e.x - c.x) * u.x + (e.y - c.y) * u.y < 0 ? -z : z, o = P(c.x + u.x * w, c.y + u.y * w), arc = d.k === 'rad' ? { a1: Math.atan2(at(d.a).y - c.y, at(d.a).x - c.x), a2: Math.atan2(at(d.b).y - c.y, at(d.b).x - c.x) } : {}; add({ type: 'dim', kind: d.k, x1: c.x, y1: c.y, r: d.r * k, ox: o.x, oy: o.y, dimstyle: dims, ...arc }, 'dim', { ...red, ...(note(d, R.uneven, k) ? { text: note(d, R.uneven, k) } : {}) }); continue; }
      const a = at(d.a), b = at(d.b), p = at(d.p), q = at(d.q), rot = Math.atan2(q.y - p.y, q.x - p.x), m = P((p.x + q.x) / 2, (p.y + q.y) / 2), t = d.text && at(d.text), l = Math.hypot(q.x - p.x, q.y - p.y), off = t ? Math.abs((t.x - m.x) * Math.cos(rot) + (t.y - m.y) * Math.sin(rot)) : 0;
      add({ type: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: p.x, oy: p.y, rot, dimstyle: dims, ...(note(d, R.uneven, k) ? { text: note(d, R.uneven, k) } : {}), ...(off > Math.max(0.1 * l, R.figure * k) ? { tpx: t.x, tpy: t.y } : {}) }, 'dim', red);
    }
    return out;
  }
  /* what stands beside the measured size: Ø, a tolerance that was read clearly, and the number in the picture where it says something else */
  /* a number that was read without any doubt, with nothing strange beside it */
  const clear = (d) => { const r = d.read; return !!r && r.value > 0 && r.clean && r.p >= 0.85 && r.sign !== 'M' && !(r.sign === 'R' && d.k !== 'rad'); }, span = (d) => (d.k === 'line' ? Math.hypot(d.p.x - d.q.x, d.p.y - d.q.y) : d.r * (d.k === 'dia' ? 2 : 1));
  /* a drawing with other numbers than its lines have lengths: old blanks and catalogue sheets are drawn once and only the numbers are changed. No one size fits, whichever is taken */
  function uneven(R) { const l = R.dims.filter((d) => clear(d) && span(d) > 0).map((d) => ({ k: d.read.value / span(d), near: 0.012 + 2 / span(d) })); if (l.length < 3) return false; const most = Math.max(...l.map((p) => l.filter((q) => Math.abs(q.k / p.k - 1) < Math.max(p.near, q.near)).length)); return most < 3 || l.length - most >= 2; }
  /* a number that was read, but not clearly: better than the length of a line that is not to scale. It is red and has a question mark */
  const guessed = (d) => { const r = d.read; return !!r && !clear(d) && r.value > 0 && r.clean && r.p >= 0.45 && r.sign !== 'M' && !(r.sign === 'R' && d.k !== 'rad'); };
  const places = (k) => Math.max(0, Math.min(4, Math.round(-Math.log10(0.45 * k))));
  function note(d, written, k = 0) {
    if (written && (clear(d) || guessed(d))) { const r = d.read, t = r.section || `${d.k === 'rad' ? 'R' : d.k === 'dia' || d.sign || r.sign === 'Ø' ? 'Ø' : ''}${r.read}${r.tol > 0 ? ` ±${r.tol}` : ''}`; return clear(d) ? t : t + ' ?'; }
    /* the number agrees but the lines could not be set to it: the number counts, not 117 for a written 118 */
    if (k && d.said && d.said.same && d.said.first && !d.read.section && +(span(d) * k).toFixed(places(k)) !== d.said.v) return `${d.k === 'rad' ? 'R' : d.k === 'dia' || d.sign || d.read.sign === 'Ø' ? 'Ø' : ''}${d.said.v}${d.read.tol > 0 ? ` ±${d.read.tol}` : ''}`;
    if (d.read && d.read.section && d.said && d.said.same) return d.read.section; const r = d.read, s = d.said, dia = d.k === 'line' && (d.sign || (s && s.same && r.sign === 'Ø' && r.p > 0.6)) ? 'Ø' : '', t = s && s.same && r.tol > 0 ? ` ±${r.tol}` : s && !s.same ? ` (${s.v}?)` : ''; return dia || t ? (d.k === 'line' ? dia : d.k === 'dia' ? 'Ø' : 'R') + '<>' + t : ''; }
  /* the figures as high as those in the picture, with as many decimals as the picture is exact */
  function style(R, k) {
    const doc = W().doc, S = doc.dimStyles || {}, h = +(R.figure * k / 0.72).toPrecision(2) || 2.5, q = { ...(S['ISO-25'] || S.Standard), txt: h, asz: h, exo: 0, exe: +(0.4 * h).toPrecision(2), dec: places(k), scale: 1, lfac: 1, zsup: 'trail', anno: false }; let n = 'TRACED', i = 1; while (S[n] && JSON.stringify(S[n]) !== JSON.stringify(q)) n = `TRACED-${++i}`; doc.dimStyles = { ...S, [n]: q }; return n;
  }
  function layers(api, used) { for (const [n, c, lt] of Object.values(LAYERS)) if (used.has(n) && !api.layerExists(n)) api.allLayers().push({ ...W().newLayer(n, c), ...(lt ? { lt } : {}), ...(n === LAYERS.line[0] ? { lw: 0.5 } : {}) }); }

  function* TRACEIMAGE(api) { const src = waiting; waiting = null; yield* trace(api, src); }
  /* src: { bytes, name } a file, { ent } a picture in the drawing, { pdf, page, name } a page, or nothing: ask */
  /* -> { got, ppi, name, src }, or nothing where there is no picture */
  function* picture(api, src) {
    const L = window.CadoraPlus2;
    /* a picture that is already in the drawing, or a file */
    if (!src) {
      const sel = [...W().selection].map((id) => api.get(id)).filter((e) => e && e.type === 'image'); if (sel.length === 1) src = { ent: sel[0] };
      else if (W().doc.entities.some((e) => e.type === 'image')) { const r = yield req('entity', 'Select a picture in the drawing or [File] <File>', { options: ['File'], default: { option: 'File' } }); const e = r && r.entity ? r.entity : r && r.id ? api.get(r.id) : null; if (e) { if (e.type !== 'image') { api.log('This is not a picture.', 'err'); return; } src = { ent: e }; } }
      if (!src) { const file = yield* wait(L.pickFile(PICTURES + ',application/pdf,.pdf')); if (!file) return; src = { bytes: new Uint8Array(yield* wait(file.arrayBuffer())), name: file.name }; }
    }
    let got, ppi = 0; const name = src.name || (src.ent && src.ent.name) || 'The picture'; api.log(`Reading ${name}…`, 'muted');
    try {
      if (src.pdf || (src.bytes && src.bytes[0] === 0x25 && src.bytes[1] === 0x50)) { const pdf = src.pdf || (yield* wait(L.readPDF(src.bytes))); let n = src.page || 1; if (!src.page && pdf.numPages > 1) { const v = yield req('number', `Enter page number (1-${pdf.numPages}) <1>`, { default: 1 }); if (typeof v !== 'number') return; n = Math.min(pdf.numPages, Math.max(1, Math.round(v))); } got = yield* wait(pagePicture(pdf, n)); ppi = got.dpi; }
      else { let url = null; const img = yield* wait(load(src.ent ? src.ent.src : (url = URL.createObjectURL(new Blob([src.bytes]))))); got = pixels(img); if (src.ent) got = clipped(got, src.ent); if (url) { URL.revokeObjectURL(url); ppi = density(src.bytes) * got.k; } }
    } catch (e) { api.log(`${name} cannot be read: ${e.message || e}`, 'err'); return; }
    if (Math.min(got.pic.w, got.pic.h) < 60 || Math.max(got.pic.w, got.pic.h) < 200) { api.log('This picture is too small to be traced.', 'err'); return; }
    return { got, ppi, name, src };
  }
  function* trace(api, src0) {
    const pic = yield* picture(api, src0); if (!pic) return; const { got, ppi, name, src } = pic, work = reader(); let made = []; try {
      let shown = '', res; try { res = yield* wait(work.run(got.pic, {}, (at) => { const t = STAGE[at]; if (t && t !== shown) { shown = t; api.log(`Tracing: ${t}…`, 'muted'); } })); } catch (e) { api.log(`This picture could not be traced: ${e.message || e}`, 'err'); return; }
      let R = res.out; if (!R.pieces.length) { api.log('No lines were found in this picture.', 'err'); return; }
      /* where it goes: over the picture in the drawing, or beside what is there; the size: of the paper where it is known */
      const e0 = src.ent, quarter = Math.PI / 2, old = !e0 && W().doc.entities.length ? W().extents() : null, place = { k: (ppi ? 25.4 / ppi : 297 / Math.max(R.w, R.h)) / Ent.mm(), x: 0, y: 0, rot: 0 };
      if (e0) { const m = got.part || { x: 0, y: 0, w: got.pic.w }; place.k = e0.w / m.w * (got.pic.w / R.w); const w = (e0.rot || 0) - R.picture.rot, n = Math.round(w / quarter) * quarter; place.rot = Math.abs(w - n) < 0.1 ? n : w; const u = e0.w / m.w, co = Math.cos(e0.rot || 0), si = Math.sin(e0.rot || 0); place.x = e0.x + (m.x * co - m.y * si) * u; place.y = e0.y + (m.x * si + m.y * co) * u; if (got.part) api.log('Only the part inside the clip is traced.', 'muted'); } else if (old && Number.isFinite(old.x2)) { place.x = old.x2 + R.w * place.k * 0.08; place.y = old.y1; }
      const image = under(got.c, res.flat), put = (R, first, dims) => {
        R.uneven = uneven(R);
        const list = objects(R, place, dims && R.dims.length ? style(R, place.k) : null); layers(api, new Set([...list.map((e) => e.layer), LAYERS.picture[0]])); const p = { x: place.x, y: place.y, w: R.w * place.k, h: R.h * place.k, rot: place.rot + R.picture.rot };
        if (e0) {
          const e = api.get(e0.id), m = got.part, q = { ...e, ...p, fade: Math.max((e && e.fade) || 0, 75) }; if (res.flat) { q.src = image; delete q.clip; }
          else if (m) { const co = Math.cos(p.rot) * place.k, si = Math.sin(p.rot) * place.k, on = (x, y) => P(p.x + (x - m.x) * co - (y - m.y) * si, p.y + (x - m.x) * si + (y - m.y) * co), o = on(0, 0); Object.assign(q, { x: o.x, y: o.y, w: m.w * place.k, h: m.h * place.k, clip: { ...e.clip, pts: m.pts.map((t) => on(t.x, t.y)) } }); } if (e) api.replace(e.id, q);
        } else { const e = { type: 'image', ...p, src: image, name, fade: 80, layer: LAYERS.picture[0] }; if (first) made.pic = api.add(e); else api.replace(made.pic.id, { ...e, id: made.pic.id }); }
        for (const e of made) api.remove(e.id); const pic = made.pic; made = list.map((e) => api.add(e)); made.pic = pic; api.markDirty();
      };
      /* the traced lines, not the empty paper round them */
      const show = () => { const b = made.filter((e) => e.type === 'line' || e.type === 'circle').map((e) => (e.type === 'line' ? [Math.min(e.x1, e.x2), Math.min(e.y1, e.y2), Math.max(e.x1, e.x2), Math.max(e.y1, e.y2)] : [e.cx - e.r, e.cy - e.r, e.cx + e.r, e.cy + e.r])); if (!b.length) return; const x1 = Math.min(...b.map((q) => q[0])), y1 = Math.min(...b.map((q) => q[1])), x2 = Math.max(...b.map((q) => q[2])), y2 = Math.max(...b.map((q) => q[3])), m = 0.05 * Math.max(x2 - x1, y2 - y1); api.zoomWindow(P(x1 - m, y1 - m), P(x2 + m, y2 + m)); };
      put(R, true); show(); report(api, name, R, res.flat);
      if (!e0) api.log(ppi ? 'The size is that of the paper. If the drawing is not 1:1, give one size that you know.' : 'The picture does not say how large the paper was: give one size, or the sizes mean nothing.', ppi ? 'muted' : 'hint');
      /* the real size, from one line or circle whose size is known */
      let real = false; const N = R.says, paper = N && ppi ? N.k * Ent.mm() * ppi / 25.4 : 0, ratio = paper ? [1, 2, 2.5, 5, 10, 20, 50, 100].flatMap((v) => [[v, `1:${v}`], [1 / v, `${v}:1`]]).find(([v]) => Math.abs(paper / v - 1) < 0.012) : null;
      if (N) api.log(`Numbers in the picture were read: ${N.n} of ${N.of} agree with one size of the drawing${ratio ? `, drawn at a scale of ${ratio[1]}` : ''}.${N.good ? '' : ' The others do not, so take it with care.'}`, N.good ? undefined : 'hint');
      else if (R.dims.filter((d) => d.read).length > 3) api.log('Numbers in the picture were read, but they do not agree with one size: the drawing is not true to scale, or they are hard to read. Give one size yourself.', 'hint');
      for (;;) {
        const r = yield req('entity', N ? `Select a line or circle whose real size you know, or take it from the numbers in the picture [Numbers/Points/Keep] <${N.good ? 'Numbers' : 'Keep'}>` : 'Select a line or circle whose real size you know or [Points] <keep this size>', { options: N ? ['Numbers', 'Points', 'Keep'] : ['Points'], default: { option: N && N.good ? 'Numbers' : 'keep' } }); let now = 0, what = ''; if (!r || /^keep$/i.test(opt(r) || '')) break;
        if (opt(r) === 'Numbers' && N) { place.k = N.k; api.log('Bringing the drawing to the size its numbers give…', 'muted'); R = yield* wait(work.again({ scale: place.k, step: 'auto', numbers: true })); real = true; put(R, false, true); show(); api.log(`Real size: the whole picture is ${f(R.w * place.k)} x ${f(R.h * place.k)}. Lines whose number agrees with them were set to it.`); break; }
        if (opt(r) === 'Points') { const a = yield req('point', 'Specify first point'); if (!a || typeof a.x !== 'number') break; const b = yield req('point', 'Specify second point', { base: a }); if (!b || typeof b.x !== 'number') break; now = Math.hypot(b.x - a.x, b.y - a.y); what = 'distance'; }
        else { const e = r.entity || (r.id && api.get(r.id)); if (!e) continue; if (e.type === 'line') { now = Math.hypot(e.x2 - e.x1, e.y2 - e.y1); what = 'length'; } else if (e.type === 'circle') { now = 2 * e.r; what = 'diameter'; } else if (e.type === 'arc') { now = e.r; what = 'radius'; } else { api.log('Select a line, an arc or a circle.', 'hint'); continue; } }
        if (!(now > 0)) continue; const v = yield req('distance', `Enter its real ${what} <${f(now)}>`, { default: now }); if (typeof v !== 'number' || !(v > 0)) break; place.k *= v / now;
        const q = yield req('keyword', 'Make sizes even where the picture is exact enough (12.98 becomes 13)? [Yes/No/Step] <Yes>', { options: ['Yes', 'No', 'Step'], default: { option: 'Yes' } }); let step = 'auto'; if (opt(q) === 'No') step = 0; else if (opt(q) === 'Step') { const s = yield req('number', 'Enter the step for sizes <0.5>', { default: 0.5 }); step = typeof s === 'number' && s > 0 ? s : 0; }
        api.log('Bringing the drawing to its real size…', 'muted'); R = yield* wait(work.again({ scale: place.k, step, numbers: step ? true : 'compare' })); real = true; put(R, false, true); show(); api.log(`Real size: the whole picture is ${f(R.w * place.k)} x ${f(R.h * place.k)}. ${step ? 'Sizes the picture shows exactly enough were made even; the others were left as traced.' : ''}`); break;
      }
      if (!real && (ppi || e0) && R.dims.length) { real = true; R = yield* wait(work.again({ scale: place.k, step: 0, numbers: 'compare' })); put(R, false, true); if (N && N.good && Math.abs(N.k / place.k - 1) > 0.012) api.log(`The size was kept, but the numbers in the picture say that the drawing is ${f(+(N.k / place.k).toPrecision(3))} times as large. Start again and choose Numbers for the real size.`, 'hint'); } measured(api, R, place.k, real);
      const near = 0.3 * place.k; api.log(`Sizes from a picture are only as exact as the picture: here mostly within ±${f(+near.toPrecision(1))}, single ones up to ±${f(+place.k.toPrecision(1))}${R.poor ? ' or worse, it is grainy' : ''}. Check every size against the numbers on the drawing before you make the part.`, 'hint');
      if (real && R.uneven) api.log('No 3D part was offered: made from lines of the wrong length it would be wrong.', 'hint'); else if (real) yield* solid(api, R, place, name);
    } finally { work.end(); }
  }
  /* the views as a clean sheet, and from that the 3D part, where they allow it */
  function* solid(api, R, place, name) {
    let r = null; try { r = R.dims.length ? Pdf3D.understand(TracePart.page(R, place.k)) : null; } catch (e) { r = null; } if (!r || !r.k || !Pdf3D.able(r)) { api.log('No 3D part was offered: that needs a turned part with its diameters, or a front view with a top or side view level with it, and dimensions. AIDRAWING can let an AI service of your choice read the picture; it asks before anything is sent.', 'muted'); return; }
    /* better no part than one without its bore. With a view from the end the part is compared with the views first */
    const lost = (r.model && r.model.lost) || [], stop = () => api.log(`No 3D part was made: the drawing shows ${lost.map((d) => (d.text ? `the diameter ${d.text.trim()}` : `lines along the part about ${f(+d.v.toPrecision(3))} apart`)).join(' and ')}, but no edge of the part could be read there, so a hole or a step would be missing. REBUILD makes it from views that you point at.`, 'err'); if (lost.length && !r.model.axis.round) { stop(); return; }
    const a = yield req('keyword', 'Make the 3D part from these views? [Yes/No] <Yes>', { options: ['Yes', 'No'], default: { option: 'Yes' } }); if (!a || opt(a) !== 'Yes') return;
    const m = yield* Pdf3D.build(api, r); if (!m || !m.solids.length) { if (Kernel.ok()) api.log('The 3D part could not be read from these views by itself. REBUILD makes it from views that you point at.', 'hint'); return; }
    if (lost.length && m.kind === 'Turned part' && !(m.seen > 0.97)) { stop(); return; } if (Pdf3D.unlike(m)) { Pdf3D.unlikeSay(api, m); return; }
    const b = W().extents(), put = Pdf3D.place(api, m.solids, m.kind, P(b && Number.isFinite(b.x2) ? b.x2 : place.x + R.w * place.k, place.y + R.h * place.k / 2)); Pdf3D.report(api, r, m);
    /* where the number and the line differ, the part has one of them: say which */
    const by = R.dims.filter((d) => d.doubt).map((d) => ({ d, l: span(d) * place.k, s: d.k === 'rad' ? 'R' : d.k === 'dia' || d.sign || (d.read && d.read.sign === 'Ø') ? 'Ø' : '' })), has = (v) => [...(m.used || [])].some((t) => t.size && Math.abs(t.size.v - v) < 1e-3 * v + 1e-6), plain = (v) => f(v).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''), clear2 = by.filter((e) => TracePart.written(e.d, e.l) || (e.d.said && e.d.said.sure)), num = clear2.filter((e) => has(e.d.said.v)), line = by.filter((e) => !clear2.includes(e)), show = (l, v) => l.map(v).join(', '), one = (e) => `${e.s}${plain(+e.l.toFixed(places(place.k)))}`;
    if (num.length) api.log(`The number that is written and the length of the line differ. The 3D part was made with the number: ${show(num, (e) => `${e.s}${plain(e.d.said.v)} (the line measures ${one(e)})`)}. Check it.`, 'err'); if (line.length) api.log(`No number could be read clearly at ${line.length} size(s). The 3D part has the length of the line there: ${show(line, (e) => one(e) + (e.d.said ? ` (perhaps ${e.s}${plain(e.d.said.v)} is written)` : ''))}. Check it.`, 'err');
    if (m.seen === undefined) api.log('There was no second view that the 3D part could be compared with: check it with care.', 'hint'); api.log(`It comes from ${name === 'The picture' ? 'a picture' : name}: a line or number that was read wrongly makes a wrong part. Lay it beside the drawing and check every size.`, 'hint'); Pdf3D.show3d(put.map((e) => e.id), { x1: place.x - 1, y1: place.y - 1, x2: place.x + R.w * place.k + 1, y2: place.y + R.h * place.k + 1 }); api.markDirty();
  }
  /* what the dimensions say, for comparing with the drawing. They are measured: a figure on the drawing can differ, and then the drawing counts */
  function measured(api, R, k, real) {
    const D = R.dims, n = D.length, bad = D.filter((d) => d.doubt).length; if (!n) { api.log('No dimension lines were recognised: put the sizes on with the dimension commands.', 'hint'); return; }
    if (!real) { api.log(`${n} dimension line(s) were recognised, but no dimensions were made, because the real size is not known. Start again and give one size.`, 'hint'); return; }
    if (R.uneven) {
      const l = D.filter((d) => clear(d) || guessed(d)), rest = n - l.length; api.log('This drawing is not to scale: its numbers and the lengths of its lines do not belong together. The numbers count, so the dimensions show the number that is written there, as text.', 'hint');
      api.log(`${n} dimension(s) were placed. Read from the picture: ${l.map((d) => (d.doubt && !d.off && clear(d) ? '?' : '') + note(d, true)).join(', ')}.${rest ? ` At ${rest} no number could be read clearly: they show the length of the line in red, which is not the size.` : ''}`); api.log('A number can be read wrongly: compare each one with the picture. Do not measure in this drawing and do not make a part from its lines; draw it anew with these sizes.', 'hint'); return;
    }
    const dec = places(k), v = (d) => `${d.doubt ? '?' : ''}${d.k === 'rad' ? 'R' : d.k === 'dia' || d.sign ? 'Ø' : ''}${d.said && d.said.same && d.said.first ? d.said.v : +(span(d) * k).toFixed(dec)}`;
    api.log(`${n} dimension(s) were placed: ${D.map((d) => ({ d, l: d.k === 'line' ? Math.hypot(d.p.x - d.q.x, d.p.y - d.q.y) : d.r })).sort((a, b) => b.l - a.l).map((e) => v(e.d)).join(', ')}`);
    const same = D.filter((d) => d.said && d.said.same).length, off = D.filter((d) => d.said && !d.said.same), blind = n - D.filter((d) => d.said).length;
    api.log(`Sizes are measured between the lines and compared with the numbers in the picture: ${same} agree${off.length ? `, ${off.length} do not: ${off.map((d) => `${v(d)} measured, ${d.said.v} read`).join('; ')}` : ''}${blind ? `; at ${blind} no number could be read` : ''}.`, off.length || blind ? 'hint' : undefined);
    api.log(`A number can be read wrongly.${bad ? ` ${bad} size(s) with ? are doubtful and red.` : ''} Compare each one with the picture (switch the layer Dimensions off to see its numbers). Tolerances${D.some((d) => d.said && d.said.same && d.read.tol > 0) ? ' other than a plain ±' : ''}, threads, angles and notes are for you to add.`, 'hint');
  }
  function report(api, name, R, flat) {
    const n = (t) => R.pieces.filter(t).length, full = (s) => s.k === 'arc' && Math.abs(s.sweep) > TAU - 1e-6, doubt = n((s) => s.doubt), pc = Math.floor(R.covered * 1000) / 10; if (flat && flat.side) api.log('The photo was taken from the side: it was set straight first. The lens of a phone bends long lines a little as well: a scan is more exact.'); else if (flat) api.log(`Circles were ${f(Math.abs(flat.squeezed - 1) * 100)}% ${flat.squeezed > 1 ? 'too flat' : 'too tall'} in this picture: it was stretched until they were round.`); else if (Math.abs(R.picture.rot) > 2e-4) api.log(`The picture lay ${f(Math.abs(R.picture.rot) * 180 / Math.PI)}° askew: it was turned straight.`);
    api.log(`${name}: ${n((s) => s.k === 'line')} lines, ${n(full)} circles, ${n((s) => s.k === 'arc' && !full(s))} arcs (${n((s) => s.dashLen > 0)} of them dashed), ${R.arrows.length} arrow heads, sorted into layers.`);
    api.log(`Checked: ${pc}% of the ink of the lines has a line on it.${R.missed.length ? ` ${R.missed.length} place(s) without a line are framed in red on the layer Check.` : ''}${doubt ? ` ${doubt} doubtful line(s) are red.` : ''}`, R.missed.length || doubt ? 'hint' : undefined);
    if (R.deblurred) api.log('Soft/low-resolution picture: edge-aware sharpening was applied before tracing; verify small text and red Check frames carefully.', 'muted');
    if (R.areas) api.log(`${R.areas} filled area(s) were left out.`, 'hint'); if (R.glyphs.length) api.log('Letters were drawn as lines on a layer of their own. Only the numbers at dimension lines are read.', 'hint');
  }
  function open(o) { waiting = o; W().startCommand('TRACEIMAGE'); }
  if (typeof Commands !== 'undefined') { Commands.defs.TRACEIMAGE = [TRACEIMAGE, 'Turns a scanned or photographed drawing into lines, arcs, circles and measured dimensions, reads the numbers to find the real size, and marks what is doubtful']; Object.assign(Commands.aliases, { AUTOTRACE: 'TRACEIMAGE', IMAGETRACE: 'TRACEIMAGE', TRACEPICTURE: 'TRACEIMAGE' }); }
  return { open, trace, picture, reader, canvas, density, objects, pagePicture };
})();
if (typeof window !== 'undefined') window.TraceImage = TraceImage;
