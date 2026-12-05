/* WebCAD — built-in DWG <-> DXF converter (via acad-ts, MIT). */
'use strict';

const DWG = (() => {
  const VERSIONS = {
    AC1032: 'AutoCAD 2018+', AC1027: 'AutoCAD 2013', AC1024: 'AutoCAD 2010', AC1021: 'AutoCAD 2007',
    AC1018: 'AutoCAD 2004', AC1015: 'AutoCAD 2000', AC1014: 'AutoCAD R14', AC1012: 'AutoCAD R13', AC1009: 'AutoCAD R12',
  };

  const version = (bytes) => {
    const v = String.fromCharCode(...bytes.slice(0, 6));
    return VERSIONS[v] || v;
  };

  let acadP = null;
  const loadAcad = () => {
    if (!acadP) {
      if (typeof window !== 'undefined' && window.__ACAD_TS__) return (acadP = Promise.resolve(window.__ACAD_TS__));
      const url = new URL('vendor/acad-ts/acad-ts.min.js', document.baseURI).href;
      acadP = import(url).catch((e) => { acadP = null; throw e; });
    }
    return acadP;
  };

  /* DWG bytes -> DXF text using built-in acad-ts DwgReader + DxfWriter (MIT). */
  async function toDXF(bytes) {
    const A = await loadAcad();
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    try {
      const doc = A.DwgReader.readFromStream(u8, () => {});
      const parts = [];
      new A.DxfWriter({ write: (s) => parts.push(s) }, doc, false).write();
      return parts.join('');
    } catch (e) {
      const ver = version(u8);
      throw new Error(`Built-in converter could not read this ${ver} DWG (${e.message || e}). Save as DXF or configure an external converter via DWGSETUP.`);
    }
  }

  /* DXF text -> DWG bytes (AC1015 .. AC1032) using built-in acad-ts DxfReader + DwgWriter (MIT). */
  async function fromDXF(dxfText, ver) {
    const A = await loadAcad();
    const ascii = dxfText.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver || 'AC1032'];
    return new Uint8Array(A.DwgWriter.writeToBuffer(doc));
  }

  /* DXF text -> DXF text of another AutoCAD version (AC1015 .. AC1032). */
  async function dxfAs(dxfText, ver) {
    const A = await loadAcad();
    const ascii = dxfText.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver];
    const parts = [];
    new A.DxfWriter({ write: (s) => parts.push(s) }, doc, false).write();
    return parts.join('');
  }

  return { version, toDXF, fromDXF, dxfAs };
})();
