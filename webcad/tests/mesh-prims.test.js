// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Mesh primitives must stay closed for any FACETRES value: segment counts derived from it
 * (FACETRES/3, FACETRES/2) are often fractional, which used to crash TORUS.
 * Run with: node webcad/tests/mesh-prims.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'csg.js'), 'utf8') + '\n;globalThis.__csg = CSG3;', { filename: 'csg.js' });
const C = globalThis.__csg;

let checks = 0;
/* every edge of a closed mesh is used exactly twice (vertices are matched by position) */
function closed(m) {
  const key = (i) => [m.v[3 * i], m.v[3 * i + 1], m.v[3 * i + 2]].map((n) => n.toFixed(6)).join(',');
  const edges = new Map();
  for (let i = 0; i < m.t.length; i += 3) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const p = key(m.t[i + a]), q = key(m.t[i + b]);
      const e = p < q ? p + '|' + q : q + '|' + p;
      edges.set(e, (edges.get(e) || 0) + 1);
    }
  }
  return m.t.length > 0 && [...edges.values()].every((n) => n === 2);
}
const check = (name, m, ideal) => {
  checks++;
  assert.ok(closed(m), name + ' is closed');
  const v = C.volume(m);
  checks++;
  assert.ok(v > 0.9 * ideal && v <= ideal * 1.0001, `${name} volume ${v} near ${ideal}`);
};

/* 64 is the default; 50, 33, 47 and 33.5 give fractional derived counts */
for (const res of [64, 48, 50, 33, 47, 33.5]) {
  check(`torus @${res}`, C.torus(0, 0, 0, 10, 2, res, Math.max(12, res / 3)), 2 * Math.PI ** 2 * 10 * 4);
  check(`sphere @${res}`, C.sphere(0, 0, 0, 5, res, Math.max(12, res / 2)), 4 / 3 * Math.PI * 125);
  check(`cylinder @${res}`, C.cylinder(0, 0, 0, 5, 10, res), Math.PI * 250);
}

console.log(`mesh-prims: ${checks} assertions passed`);
