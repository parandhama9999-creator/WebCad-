// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A damaged DXF (NaN or infinite numbers, cut or shuffled records) opens without an exception, takes
 * a bounded time, and no loaded object carries a non-finite number.
 * Run with: node webcad/tests/dxf-damaged.test.js */
'use strict';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js']) { const full = path.join(__dirname, '..', 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); }
let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; const ri = (n) => Math.floor(rnd() * n);
const doc = { currentLayer: '0', units: 'mm', layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }], blocks: {}, textStyles: DEFAULT_TEXT_STYLES(), dimStyles: DEFAULT_DIM_STYLES(), layouts: [],
  entities: [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 5 }, { id: 2, type: 'circle', layer: '0', cx: 5, cy: 5, r: 3 }, { id: 3, type: 'arc', layer: '0', cx: 0, cy: 0, r: 4, a1: 0, a2: 2 },
    { id: 4, type: 'pline', layer: '0', closed: false, pts: [{ x: 0, y: 0, b: 0.5 }, { x: 5, y: 0, b: 0 }, { x: 5, y: 5, b: 0 }] }, { id: 5, type: 'text', layer: '0', x: 1, y: 1, h: 2, text: 'Hello', rot: 0 },
    { id: 8, type: 'dim', layer: '0', x1: 0, y1: 0, x2: 30, y2: 0, ox: 15, oy: -8, rot: 0, dimstyle: 'Standard' }, { id: 9, type: 'ellipse', layer: '0', cx: 0, cy: 0, rx: 5, ry: 2, rot: 0, a1: 0, a2: 6.28 }] };
const lines = IO.toDXF2000(doc).split(/\r?\n/); const pairs = []; for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i], lines[i + 1]]);
const junk = ['NaN', '1e999', '-1e999', '', '0', '-1', 'abc', '1e-320'];
const bad = (v, seen = new Set(), d = 0) => { if (d > 6 || v == null) return false; if (typeof v === 'number') return !isFinite(v); if (typeof v !== 'object' || seen.has(v)) return false; seen.add(v); return Object.keys(v).some((k) => bad(v[k], seen, d + 1)); };
let opened = 0;
for (let it = 0; it < 250; it++) {
  const P = pairs.map((p) => p.slice());
  for (let m = 0, n = 1 + ri(5); m < n && P.length; m++) { const i = ri(P.length), k = ri(4); if (k === 0) P[i][1] = junk[ri(junk.length)]; else if (k === 1) P.splice(i, ri(15)); else if (k === 2) P[i][0] = String(ri(400)); else { const j = ri(P.length); [P[i], P[j]] = [P[j], P[i]]; } }
  const t0 = Date.now();
  const r = IO.fromDXF(P.map((p) => p.join('\n')).join('\n') + '\n');
  assert.ok(Date.now() - t0 < 3000, 'iteration ' + it + ' took too long');
  assert.ok(!bad(r.entities) && !bad(r.paper), 'iteration ' + it + ': a loaded object has a non-finite number');
  opened++;
}
console.log('dxf-damaged: ' + opened + ' damaged files opened, no exception, no non-finite objects');
