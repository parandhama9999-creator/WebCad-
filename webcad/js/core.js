// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* CadoraCore: loader for the Rust core (webcad-core, compiled to wasm/cadora_core.wasm).
 * Everything here is optional: callers check CadoraCore.ready and fall back to the JavaScript path,
 * so the app also works where WebAssembly cannot be loaded. */
(function () {
  'use strict';
  const C = { ready: false, version: 0 };
  let X = null;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const NAN_CODE = -2147483648;
  /* DXF text -> [[code, value], ...] exactly like the JavaScript split/parseInt/trim loop (NaN for a non-numeric code) */
  C.dxfPairs = function (text) {
    if (!X) return null;
    const b = enc.encode(text), p = X.cc_alloc(b.length);
    try {
      new Uint8Array(X.memory.buffer, p, b.length).set(b);
      const n = X.dxf_tokenize(p, b.length);
      if (n < 0) return null;
      const mem = X.memory.buffer;
      const codes = new Int32Array(mem, X.dxf_codes_ptr(), n), offs = new Uint32Array(mem, X.dxf_offs_ptr(), n), lens = new Uint32Array(mem, X.dxf_lens_ptr(), n);
      const bytes = new Uint8Array(mem, p, b.length), out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = [codes[i] === NAN_CODE ? NaN : codes[i], dec.decode(bytes.subarray(offs[i], offs[i] + lens[i]))];
      return out;
    } finally { X.cc_free(p, b.length); }
  };
  C.load = function (url) {
    if (typeof WebAssembly === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false);
    return fetch(url || 'wasm/cadora_core.wasm').then((r) => r.arrayBuffer()).then((buf) => WebAssembly.instantiate(buf, {}))
      .then((m) => { X = m.instance.exports; C.version = X.cc_version(); C.ready = true; return true; })
      .catch(() => false);
  };
  window.CadoraCore = C;
  C.load();
})();
