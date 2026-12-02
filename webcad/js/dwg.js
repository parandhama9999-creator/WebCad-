/* WebCAD — DWG reading through LibreDWG compiled to WebAssembly (vendor/libredwg, GPL-3.0). */
'use strict';

const DWG = (() => {
  const VERSIONS = {
    AC1032: 'AutoCAD 2018+', AC1027: 'AutoCAD 2013', AC1024: 'AutoCAD 2010', AC1021: 'AutoCAD 2007',
    AC1018: 'AutoCAD 2004', AC1015: 'AutoCAD 2000', AC1014: 'AutoCAD R14', AC1012: 'AutoCAD R13', AC1009: 'AutoCAD R12',
  };
  let modP = null;

  const version = (bytes) => {
    const v = String.fromCharCode(...bytes.slice(0, 6));
    return VERSIONS[v] || v;
  };

  const load = () => {
    if (!modP) {
      const url = new URL('vendor/libredwg/libredwg-web.js', document.baseURI).href;
      modP = import(url).then((m) => m.default()).catch((e) => { modP = null; throw e; });
    }
    return modP;
  };

  async function toDXF(bytes) {
    const m = await load();
    m.FS.writeFile('/in.dwg', bytes);
    try {
      const rc = m.dwg_write_dxf('/in.dwg', '/out.dxf');
      let out;
      try { out = m.FS.readFile('/out.dxf'); } catch (e) { throw new Error(`LibreDWG could not read this file (error ${rc}).`); }
      m.FS.unlink('/out.dxf');
      if (!out.length) throw new Error(`LibreDWG could not read this file (error ${rc}).`);
      return new TextDecoder('utf-8').decode(out);
    } finally {
      m.FS.unlink('/in.dwg');
    }
  }

  let acadP = null;
  const loadAcad = () => {
    if (!acadP) {
      const url = new URL('vendor/acad-ts/acad-ts.min.js', document.baseURI).href;
      acadP = import(url).catch((e) => { acadP = null; throw e; });
    }
    return acadP;
  };

  /* DXF text -> DWG bytes (vendor/acad-ts, MIT). Default AutoCAD 2018 format. */
  async function fromDXF(dxfText, ver) {
    const A = await loadAcad();
    // The DXF declares ANSI_1252, so non-ASCII text goes in as AutoCAD \U+XXXX escapes.
    const ascii = dxfText.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver || 'AC1032'];
    return new Uint8Array(A.DwgWriter.writeToBuffer(doc));
  }

  /* DXF text -> DXF text of another AutoCAD version (AC1015 … AC1032) */
  async function dxfAs(dxfText, ver) {
    const A = await loadAcad();
    const ascii = dxfText.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver];
    const parts = [];
    A.DxfWriter.writeToStream({ write: (s) => parts.push(s) }, doc, false);
    return parts.join('');
  }

  return { toDXF, fromDXF, dxfAs, version };
})();
