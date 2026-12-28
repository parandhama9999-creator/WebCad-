// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
'use strict';
/* boxes of tetrahedra, 2 x 2 x 2 cells: [[min], [max]] each; order 2 has the nodes in the middle of the edges, as gmsh writes them */
function gmshText(boxes, order) {
  const nodes = [], at = new Map(), el = []; let e = 100;
  const node = (p, b) => { const k = b + ':' + p.map((x) => x.toFixed(5)).join(); if (!at.has(k)) { nodes.push(p); at.set(k, nodes.length); } return at.get(k); };
  boxes.forEach(({ tag, lo, hi }) => {
    el.push(`*ELEMENT, type=${order === 2 ? 'C3D10' : 'C3D4'}, ELSET=Volume${tag}`); const P = (i, j, k) => [i, j, k].map((q, d) => lo[d] + ((hi[d] - lo[d]) * q) / 2);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) for (const [a, b] of [[[1, 0, 0], [1, 1, 0]], [[1, 1, 0], [0, 1, 0]], [[0, 1, 0], [0, 1, 1]], [[0, 1, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1]], [[1, 0, 1], [1, 0, 0]]]) {
      const c = [[0, 0, 0], a, b, [1, 1, 1]].map((o) => P(i + o[0], j + o[1], k + o[2])), mid = (s, t) => c[s].map((x, d) => (x + c[t][d]) / 2), ids = c.map((p) => node(p, tag));
      if (order === 2) ids.push(...[[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]].map(([s, t]) => node(mid(s, t), tag)));
      const r = [++e, ...ids]; el.push(r.length > 10 ? r.slice(0, 10).join(', ') + ',\n' + r.slice(10).join(', ') : r.join(', '));
    }
  });
  return ['*Heading', ' job.inp', '*NODE', ...nodes.map((p, i) => `${i + 1}, ${p.join(', ')}`), '******* E L E M E N T S *************', ...el, '*ELSET,ELSET=ALL', '1, 2, 3', ''].join('\n');
}
module.exports = gmshText;
