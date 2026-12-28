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
  /* DXF text -> { pairs, fast }.  `pairs` is the usual [[code, value], ...] list, except that the body of every entity the
   * Rust fast lane parsed (LINE, CIRCLE, ARC, POINT, LWPOLYLINE with only plain codes) is one shared placeholder pair, so no
   * strings are built for it. `fast` describes those entities; see fromDXF in io.js. */
  const FAST_PAIR = Object.freeze([-1, '']);
  C.FAST_PAIR = FAST_PAIR;
  /* names (layers, linetypes, styles, blocks) can hold letters told by their number: \U+0C24 */
  const unName = (s) => (s.includes('\\U+') || s.includes('\\u+') ? s.replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : s);
  C.dxfParse = function (text) {
    if (!X) return null;
    const b = enc.encode(text), p = X.cc_alloc(b.length);
    try {
      new Uint8Array(X.memory.buffer, p, b.length).set(b);
      const n = X.dxf_parse(p, b.length);
      if (n < 0) return null;
      const mem = X.memory.buffer, nr = X.dxf_rec_count(), ns = X.dxf_str_count();
      const codes = new Int32Array(mem, X.dxf_codes_ptr(), n), offs = new Uint32Array(mem, X.dxf_offs_ptr(), n), lens = new Uint32Array(mem, X.dxf_lens_ptr(), n);
      const num = new Float64Array(mem, X.dxf_rec_num_ptr(), nr * 16).slice(), u = new Uint32Array(mem, X.dxf_rec_u32_ptr(), nr * 12).slice();
      let totalV = 0; for (let r = 0; r < nr; r++) if (u[r * 12 + 2] === 5) totalV += num[r * 16 + 5];
      const vx = new Float64Array(mem, X.dxf_vx_ptr(), totalV).slice(), vy = new Float64Array(mem, X.dxf_vy_ptr(), totalV).slice(), vb = new Float64Array(mem, X.dxf_vb_ptr(), totalV).slice();
      const so = new Uint32Array(mem, X.dxf_str_offs_ptr(), ns), sl = new Uint32Array(mem, X.dxf_str_lens_ptr(), ns), strs = new Array(ns);
      for (let k = 0; k < ns; k++) strs[k] = unName(dec.decode(b.subarray(so[k], so[k] + sl[k])));
      const pairs = new Array(n); let r = 0;
      for (let i = 0; i < n; i++) {
        while (r < nr && u[r * 12 + 1] <= i) r++;
        pairs[i] = r < nr && i > u[r * 12] ? FAST_PAIR : [codes[i] === NAN_CODE ? NaN : codes[i], dec.decode(b.subarray(offs[i], offs[i] + lens[i]))];
      }
      const nseg = X.dxf_seg_count(), sgo = new Uint32Array(mem, X.dxf_seg_offs_ptr(), nseg).slice(), sgl = new Uint32Array(mem, X.dxf_seg_lens_ptr(), nseg).slice();
      const str = (o, l) => dec.decode(b.subarray(o, o + l));
      return { pairs, fast: { n: nr, num, u, vx, vy, vb, strs,
        handle: (rec) => { const o = u[rec * 12 + 5], l = u[rec * 12 + 6]; return l ? str(o, l) : ''; },
        /* the concatenated text segments of a record (MTEXT: every code 3 value, then code 1; TEXT: code 1) */
        text: (rec) => { let t = ''; const s0 = u[rec * 12 + 8], n = u[rec * 12 + 9]; for (let k = 0; k < n; k++) t += str(sgo[s0 + k], sgl[s0 + k]); return t; },
        /* the group as [code, value] pairs (without its type pair), for the rare case JavaScript needs it */
        group: (rec) => {
          const lines = str(u[rec * 12 + 10], u[rec * 12 + 11] - u[rec * 12 + 10]).split(/\r?\n/), g = [];
          for (let k = 1; k + 1 < lines.length; k += 2) { const c = parseInt(lines[k].trim(), 10), v = lines[k + 1]; g.push([c, c === 1 || c === 3 || c === 1000 ? v : c === 2 || (c >= 6 && c <= 8) ? unName(v.trim()) : v.trim()]); }   // texts keep their spaces
          return g;
        } } };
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
