// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Damaged DWG files (cut off, or with wrong bytes) end with a drawing or an error, and never go on for ever. Every release is read on a
 * thread of its own that is stopped when one file takes too long. Run with: node webcad/tests/dwg-damaged.test.js */
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), LIMIT = 45000;
if (isMainThread) {
  let fails = 0;
  (async () => {
    for (const ver of ['AC1015', 'AC1018', 'AC1021', 'AC1032']) await new Promise((done) => {
      const w = new Worker(__filename, { workerData: ver }); let now = 'making the file', t = 0; const stop = () => { console.log(`FAIL ${ver}: no end: ${now}`); fails++; w.terminate(); }, arm = () => { clearTimeout(t); t = setTimeout(stop, LIMIT); }; arm();
      w.on('message', (m) => { if (m.now) { now = m.now; arm(); } else { const ok = m.whole === 60 && m.read + m.refused === m.count; console.log(`${ok ? 'PASS' : 'FAIL'} ${ver}: ${m.count} damaged files, ${m.read} opened, ${m.refused} refused; the whole file has ${m.whole} objects`); if (!ok) fails++; } });
      w.on('error', (e) => { console.log(`FAIL ${ver}: ${e.message} (${now})`); fails++; }); w.on('exit', () => { clearTimeout(t); done(); });
    });
    console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
  })();
} else (async () => {
  global.window = global; console.warn = console.error = console.log = () => {};
  const A = await import('file://' + path.join(ROOT, 'vendor', 'acad-ts', 'acad-ts.min.js')); window.__ACAD_TS__ = A; for (const f of ['geometry.js', 'mtext.js', 'textfmt.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js', 'dwg.js']) vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), { filename: f });
  const DWG = vm.runInThisContext('DWG'), IO = vm.runInThisContext('IO'), entities = Array.from({ length: 60 }, (_, i) => (i % 2 ? { id: i + 1, type: 'line', x1: i, y1: 0, x2: i + 5, y2: 9, layer: '0' } : { id: i + 1, type: 'text', x: i, y: 3, h: 2.5, rot: 0, text: 'Note ' + i, align: 'left', style: 'Standard', layer: '0' }));
  const doc = { currentLayer: '0', ltScale: 1, units: 'mm', layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }], textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } }, dimStyles: {}, blocks: {}, entities, layouts: [] }, whole = new Uint8Array(await DWG.fromDXF(IO.toDXF2000(doc, workerData), workerData));
  const open = (u) => A.DwgReader.readFromStream(u, () => {}), n = [...open(whole.slice()).entities].length; let read = 0, refused = 0, count = 0;
  const go = (what, u) => { parentPort.postMessage({ now: what }); count++; try { open(u); read++; } catch (e) { refused++; } };
  for (const part of [0, 0.01, 0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.95, 0.98, 0.999]) go(`cut at ${part}`, whole.slice(0, Math.floor(whole.length * part)));
  for (let s = 1; s <= 60; s++) { const u = whole.slice(); let q = s * 7919 + 13; for (let i = 0; i < [1, 5, 40][s % 3]; i++) { q = (q * 16807) % 2147483647; const at = q % u.length; q = (q * 16807) % 2147483647; u[at] = q & 255; } go(`wrong bytes ${s}`, u); }
  parentPort.postMessage({ whole: n, read, refused, count });
})();
