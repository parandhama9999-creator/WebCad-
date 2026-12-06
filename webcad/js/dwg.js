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

  /* DXF text values are only valid as ASCII. Escape group 1/3 text by code point
     (so astral characters stay one \U+1F600 sequence instead of a surrogate pair),
     and leave table/name values untouched. */
  function escapeUnicode(s) {
    let out = '';
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      out += cp > 0x7f ? '\\U+' + cp.toString(16).toUpperCase().padStart(4, '0') : ch;
    }
    return out;
  }
  function escapeDxfText(dxfText) {
    const lines = String(dxfText == null ? '' : dxfText).split('\n');
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = lines[i].replace(/\r$/, '').trim();
      if (code !== '1' && code !== '3') continue;
      const value = lines[i + 1];
      const cr = value.endsWith('\r') ? '\r' : '';
      lines[i + 1] = escapeUnicode(cr ? value.slice(0, -1) : value) + cr;
    }
    return lines.join('\n');
  }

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
    return parts.join('');
  }

  return { version, toDXF, fromDXF, dxfAs, escapeDxfText };
})();
