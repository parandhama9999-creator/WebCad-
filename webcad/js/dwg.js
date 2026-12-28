/* Cadora — built-in DWG <-> DXF converter (via acad-ts, MIT). */
'use strict';

const DWG = (() => {
  const VERSIONS = {
    AC1032: 'DWG 2018+', AC1027: 'DWG 2013', AC1024: 'DWG 2010', AC1021: 'DWG 2007',
    AC1018: 'DWG 2004', AC1015: 'DWG 2000', AC1014: 'DWG R14', AC1012: 'DWG R13', AC1009: 'DWG R12',
  };

  const version = (bytes) => {
    const v = String.fromCharCode(...bytes.slice(0, 6));
    return VERSIONS[v] || v;
  };

  let acadP = null;
  const loadAcad = () => {
    if (!acadP) {
      if (typeof window !== 'undefined' && window.__ACAD_TS__) return (acadP = Promise.resolve(window.__ACAD_TS__));
      const url = typeof document === 'undefined' ? new URL('../vendor/acad-ts/acad-ts.min.js', self.location.href).href : new URL('vendor/acad-ts/acad-ts.min.js', document.baseURI).href;
      acadP = import(url).catch((e) => { acadP = null; throw e; });
    }
    return acadP;
  };

  /* ---- drawings made in an elevation UCS (plane not parallel to world XY) ----
     A 2D drawing can be saved while the model-space UCS is tuned to a side view:
     e.g. UCS X = world Y, UCS Y = world Z, so the plane normal is (1,0,0). Every
     2D entity then carries that normal as its extrusion, the points DXF stores in
     WCS (line ends, MTEXT/LEADER/TOLERANCE points, DIMENSION definition points)
     lie in the YZ plane as (0, x, y), while OCS coordinates (circles, arcs,
     hatches, polylines, inserts) are already the drawing's own X/Y. A 2D viewer
     that draws in world XY sees two unrelated areas. When the header says the
     model-space UCS is such a plane, its basis is the OCS of that normal, and the
     model-space entities use that normal, the DXF is flattened into XY (drawing
     X/Y = UCS X/Y, extrusions become (0,0,1)). */
  const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross3 = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const v3 = (p) => ({ x: +(p && p.x) || 0, y: +(p && p.y) || 0, z: +(p && p.z) || 0 });
  /* DXF arbitrary axis algorithm: the OCS X axis for an extrusion normal */
  const arbitraryAxisX = (n) => {
    const ax = (Math.abs(n.x) < 1 / 64 && Math.abs(n.y) < 1 / 64) ? cross3({ x: 0, y: 1, z: 0 }, n) : cross3({ x: 0, y: 0, z: 1 }, n);
    const l = Math.hypot(ax.x, ax.y, ax.z) || 1;
    return { x: ax.x / l, y: ax.y / l, z: ax.z / l };
  };
  function planarUcs(doc) {
    const u = doc && doc.header && doc.header.modelSpaceUcs;
    if (!u || !u.xAxis || !u.yAxis) return null;
    const ux = v3(u.xAxis), uy = v3(u.yAxis);
    if (Math.abs(Math.hypot(ux.x, ux.y, ux.z) - 1) > 1e-6 || Math.abs(Math.hypot(uy.x, uy.y, uy.z) - 1) > 1e-6) return null;
    if (Math.abs(dot3(ux, uy)) > 1e-6) return null;
    const n = cross3(ux, uy);
    if (Math.abs(n.z) > 1 - 1e-6) return null;   // a plan UCS (world XY or turned about Z): world XY already is the drawing plane
    // the plane's OCS must be the UCS basis, so OCS coordinates are the drawing coordinates as they stand
    const ax = arbitraryAxisX(n), ay = cross3(n, ax);
    if (dot3(ax, ux) < 1 - 1e-6 || dot3(ay, uy) < 1 - 1e-6) return null;
    const o = v3(u.origin);
    if (Math.abs(dot3(o, ux)) > 1e-9 || Math.abs(dot3(o, uy)) > 1e-9) return null;   // only a plane through the UCS origin
    // the model space must really be drawn in that plane
    const mp = doc.modelSpace || (doc.blockRecords && [...doc.blockRecords.entries.values()].find((b) => b.name === '*Model_Space'));
    if (!mp || !mp.entities) return null;
    const total = mp.entities.count != null ? mp.entities.count : mp.entities.length;
    let on = 0, off = 0;
    for (let i = 0; i < total; i++) {
      const e = mp.entities.getAt ? mp.entities.getAt(i) : mp.entities[i];
      const nm = e && e.normal; if (!nm) continue;
      if (Math.abs(nm.x - n.x) < 1e-6 && Math.abs(nm.y - n.y) < 1e-6 && Math.abs(nm.z - n.z) < 1e-6) on++; else off++;
    }
    if (!on || on < off) return null;
    return { ux, uy, n };
  }
  /* WCS point / direction group codes per entity type (everything else is OCS
     coordinates, which already are in the drawing plane), and OCS entity types
     whose extrusion alone is reset to (0,0,1). */
  const WCS_PTS = { LINE: [10, 11], MTEXT: [10], LEADER: [10], TOLERANCE: [10], DIMENSION: [10, 13, 14, 15], POINT: [10], '3DFACE': [10, 11, 12, 13], SPLINE: [10, 11], ELLIPSE: [10] };
  const WCS_VECS = { MTEXT: [11], LEADER: [211, 212, 213], TOLERANCE: [11], XLINE: [11], RAY: [11], ELLIPSE: [11] };
  const OCS_TYPES = new Set(['CIRCLE', 'ARC', 'HATCH', 'LWPOLYLINE', 'TEXT', 'ATTRIB', 'ATTDEF', 'INSERT', 'POLYLINE', 'VERTEX', 'SOLID', 'TRACE', 'SHAPE', 'MPOLYGON', 'WIPEOUT', 'IMAGE']);
  function flattenPlanarUcsDxf(dxf, plane) {
    const { ux, uy, n } = plane;
    const eol = dxf.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
    const lines = dxf.split(/\r?\n/);
    const fmt = (v) => { const r = Math.abs(v) < 1e-12 ? 0 : v; return Object.is(r, -0) ? '0' : String(r); };
    const rewrite = (a, b, type) => {   // group pairs a..b-1 (lines[2k] = code, lines[2k+1] = value)
      const pts = WCS_PTS[type], vecs = WCS_VECS[type], ocs = OCS_TYPES.has(type);
      if (!pts && !vecs && !ocs) return;
      let nx = 0, ny = 0, nz = 1, hasN = false;
      for (let k = a; k < b; k++) {
        const c = lines[2 * k].trim();
        if (c === '210') { nx = parseFloat(lines[2 * k + 1]) || 0; hasN = true; }
        else if (c === '220') ny = parseFloat(lines[2 * k + 1]) || 0;
        else if (c === '230') nz = parseFloat(lines[2 * k + 1]) || 0;
      }
      if (!hasN || Math.abs(nx - n.x) > 1e-6 || Math.abs(ny - n.y) > 1e-6 || Math.abs(nz - n.z) > 1e-6) return;
      const byCode = new Map();
      for (let k = a; k < b; k++) {
        const c = lines[2 * k].trim();
        if (!byCode.has(c)) byCode.set(c, []);
        byCode.get(c).push(k);
      }
      const map = (codes) => {
        for (const base of codes) {
          const ix = byCode.get(String(base)), iy = byCode.get(String(base + 10)), iz = byCode.get(String(base + 20));
          if (!ix) continue;
          for (let occ = 0; occ < ix.length; occ++) {
            const gx = ix[occ], gy = iy ? iy[occ] : -1, gz = iz ? iz[occ] : -1;
            const x = parseFloat(lines[2 * gx + 1]) || 0;
            const y = gy >= 0 ? (parseFloat(lines[2 * gy + 1]) || 0) : 0;
            const z = gz >= 0 ? (parseFloat(lines[2 * gz + 1]) || 0) : 0;
            const rx = x * ux.x + y * ux.y + z * ux.z;
            const ry = x * uy.x + y * uy.y + z * uy.z;
            const rz = x * n.x + y * n.y + z * n.z;
            lines[2 * gx + 1] = fmt(rx);
            if (gy >= 0) lines[2 * gy + 1] = fmt(ry);
            if (gz >= 0) lines[2 * gz + 1] = fmt(rz);
          }
        }
      };
      if (pts) map(pts);
      if (vecs) map(vecs);
      for (const k of byCode.get('210') || []) lines[2 * k + 1] = fmt(0);
      for (const k of byCode.get('220') || []) lines[2 * k + 1] = fmt(0);
      for (const k of byCode.get('230') || []) lines[2 * k + 1] = fmt(1);
      if (type === 'DIMENSION') {
        // acad-ts computes the "actual measurement" (42) of rotated linear dimensions from the raw
        // 3D points as if the plane were world XY; in this plane its value is wrong. Recompute it
        // from the flattened definition points and the dimension-line angle (50, degrees).
        const one = (c) => { const ks = byCode.get(c); return ks && ks.length ? parseFloat(lines[2 * ks[0] + 1]) || 0 : null; };
        const flags = one('70'), g42 = byCode.get('42');
        if (flags != null && (flags & 7) === 0 && g42 && g42.length) {
          const x1 = one('13'), y1 = one('23'), x2 = one('14'), y2 = one('24'), ang = (one('50') || 0) * Math.PI / 180;
          if (x1 != null && y1 != null && x2 != null && y2 != null) {
            const val = Math.abs((x2 - x1) * Math.cos(ang) + (y2 - y1) * Math.sin(ang));
            lines[2 * g42[0] + 1] = fmt(val);
          }
        }
      }
    };
    let section = null, p = 0;
    const pairs = Math.floor(lines.length / 2);
    while (p < pairs) {
      const code = lines[2 * p].trim(), val = lines[2 * p + 1];
      if (code === '0' && val === 'SECTION') {
        section = p + 1 < pairs && lines[2 * (p + 1)].trim() === '2' ? lines[2 * (p + 1) + 1].trim() : null;
        p += 2; continue;
      }
      if (code === '0' && val === 'ENDSEC') { section = null; p++; continue; }
      if (code === '0' && (section === 'ENTITIES' || section === 'BLOCKS')) {
        let q = p + 1;
        while (q < pairs && lines[2 * q].trim() !== '0') q++;
        rewrite(p + 1, q, val);
        p = q; continue;
      }
      p++;
    }
    return lines.join(eol);
  }

  /* DWG bytes -> DXF text. A file is read on a thread of its own (js/dwg-worker.js): the program stays usable meanwhile, and a damaged file
     that would be read for ever is given up after a while. Where there are no threads it is read here. */
  const LIMIT = (size) => Math.min(300, 30 + size / 1e5) * 1000;      // 30 s, and 10 s more for every MB
  async function toDXF(bytes, limit) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (typeof Worker === 'undefined' || typeof document === 'undefined' || (typeof window !== 'undefined' && window.__ACAD_TS__)) return readHere(u8);
    let w; try { w = new Worker(new URL('js/dwg-worker.js', document.baseURI).href); } catch (e) { return readHere(u8); }
    let timer = 0;
    try {
      const r = await new Promise((done) => {
        const ms = limit || LIMIT(u8.length); timer = setTimeout(() => done({ error: `This DWG file could not be read: it is damaged (stopped after ${Math.round(ms / 1000)} seconds).` }), ms);
        w.onmessage = (ev) => done(ev.data); w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); done({ none: true }); };
        w.postMessage(u8);
      });
      if (r.none) return await readHere(u8);
      if (r.error) throw new Error(r.error);
      return r.dxf;
    } finally { clearTimeout(timer); w.terminate(); }
  }
  /* the reading itself, with the built-in DwgReader + DxfWriter of acad-ts (MIT) */
  async function readHere(u8) {
    const A = await loadAcad();
    try {
      const doc = A.DwgReader.readFromStream(u8, () => {});
      const parts = [];
      new A.DxfWriter({ write: (s) => parts.push(s) }, doc, false).write();
      let dxf = parts.join('');
      const plane = planarUcs(doc);
      if (plane) dxf = flattenPlanarUcsDxf(dxf, plane);
      return dxf;
    } catch (e) {
      const ver = version(u8);
      throw new Error(`Built-in converter could not read this ${ver} DWG (${e.message || e}). Save as DXF or configure an external converter via DWGSETUP.`);
    }
  }

  /* DXF up to version 2004 is a file of one byte per letter: every other letter, in texts and in names, is told
     by its number (\U+0C24; a letter beyond FFFF by its two halves). */
  const escapeDxfText = (s) => String(s == null ? '' : s).replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));

  /* DXF text -> DWG bytes (AC1015 .. AC1032) using built-in acad-ts DxfReader + DwgWriter (MIT). */
  async function fromDXF(dxfText, ver) {
    const A = await loadAcad();
    const ascii = escapeDxfText(dxfText);
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver || 'AC1032'];
    return new Uint8Array(A.DwgWriter.writeToBuffer(doc));
  }

  /* DXF text -> DXF text of another AutoCAD version (AC1015 .. AC1032). */
  async function dxfAs(dxfText, ver) {
    const A = await loadAcad();
    const ascii = escapeDxfText(dxfText);
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver];
    const parts = [];
    new A.DxfWriter({ write: (s) => parts.push(s) }, doc, false).write();
    const out = parts.join('');
    return ver === 'AC1015' || ver === 'AC1018' ? escapeDxfText(out) : out;
  }

  return { version, toDXF, readHere, fromDXF, dxfAs, escapeDxfText };
})();
