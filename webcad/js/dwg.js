/* WebCAD — DWG support via the desktop bridge (external converter only). No WebAssembly. */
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

  const hasDesktop = () => !!window.__TAURI__;

  const NO_CONVERTER_MSG =
    'DWG support requires an installed converter. Install one of:\n' +
    '  • dwg2dxf from LibreDWG (Linux: install the libredwg-tools package; Windows/macOS: build or download from https://www.gnu.org/software/libredwg/)\n' +
    '  • ODA File Converter from https://www.opendesign.com/guestfiles/oda_file_converter';

  const requireDesktop = () => {
    if (!hasDesktop()) {
      const msg = 'DWG support requires the WebCAD desktop app.';
      const W = () => window.WebCAD;
      if (W() && W().log) W().log(msg, 'err');
      throw new Error(msg);
    }
  };

  const requireConverter = () => {
    if (!hasDesktop()) {
      const msg = 'DWG support requires the WebCAD desktop app.';
      const W = () => window.WebCAD;
      if (W() && W().log) W().log(msg, 'err');
      throw new Error(msg);
    }
    const msg = NO_CONVERTER_MSG;
    const W = () => window.WebCAD;
    if (W() && W().log) W().log(msg, 'err');
    throw new Error(msg);
  };

  /* DWG bytes → DXF text. On the desktop this is handled by the bridge
     (invoke('open_drawing', { path })) which uses the external converter.
     This raw-bytes entry point is not usable without a file path. */
  async function toDXF(bytes) {
    requireDesktop();
    const msg = 'DWG open requires a file path. Use the desktop app to open DWG files.';
    const W = () => window.WebCAD;
    if (W() && W().log) W().log(msg, 'err');
    throw new Error(msg);
  }

  /* DXF text → DWG bytes via acad-ts (MIT, bundled separately). Used by the
     desktop bridge's save_dwg path when creating DWG bytes directly. */
  let acadP = null;
  const loadAcad = () => {
    if (!acadP) {
      const url = new URL('vendor/acad-ts/acad-ts.min.js', document.baseURI).href;
      acadP = import(url).catch((e) => { acadP = null; throw e; });
    }
    return acadP;
  };

  async function fromDXF(dxfText, ver) {
    const A = await loadAcad();
    const ascii = dxfText.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    const doc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
    doc.header.version = A.ACadVersion[ver || 'AC1032'];
    return new Uint8Array(A.DwgWriter.writeToBuffer(doc));
  }

  /* DXF text → DXF text of another AutoCAD version (AC1015 … AC1032). */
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
