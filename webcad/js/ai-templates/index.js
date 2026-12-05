// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Precise Text-to-Drawing: template library hook.
 * A template is {name, keywords, paramsSchema, build(params) -> schema JSON}.
 * The AI is first asked whether the request matches a template; if yes it only fills params
 * and the template builds the exact geometry in code. */
'use strict';

(() => {
function buildRectPlateWithHoles(p) {
  const w = Number(p.width) || 200, h = Number(p.height) || 120, r = Number(p.holeR) || 6, n = Number(p.holeCount) || 4, m = Number(p.margin) || 15;
  const cols = Math.max(1, Math.ceil(Math.sqrt(n)), Math.ceil(n / Math.max(1, Math.ceil(Math.sqrt(n)))));
  const rows = Math.max(1, Math.ceil(n / cols));
  const holes = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, rI = Math.floor(i / cols);
    holes.push({ type: 'circle', layer: 'HOLES', cx: m + ((w - 2 * m) * (c + 0.5)) / cols, cy: m + ((h - 2 * m) * (rI + 0.5)) / rows, r });
  }
  return {
    units: 'mm',
    layers: [{ name: 'OUTLINE', color: 7 }, { name: 'HOLES', color: 1 }],
    entities: [ { type: 'rect', layer: 'OUTLINE', x: 0, y: 0, w, h } ].concat(holes),
    dimensions: [{ type: 'linear', p1: [0, 0], p2: [w, 0], offset: -10 }],
    expected: [ { what: 'rect', w, h }, { what: 'circle', count: n, r } ],
    assumptions: ['hole edge distance measured to hole centre'],
    questions: [],
  };
}

function buildColumnGrid(p) {
  const cols = Number(p.cols) || 4, rows = Number(p.rows) || 3, cw = Number(p.columnW) || 50, gap = Number(p.gap) || 25, h = Number(p.height) || 300;
  const entities = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) entities.push({ type: 'rect', layer: 'COLUMNS', x: c * (cw + gap), y: r * (cw + gap), w: cw, h });
  return {
    units: 'mm',
    layers: [{ name: 'COLUMNS', color: 3 }],
    entities,
    dimensions: [],
    expected: [{ what: 'rect', w: cw, h: cw }],
    assumptions: ['column spacing measured centre-to-centre'],
    questions: [],
  };
}

function buildSimpleRoom(p) {
  const w = Number(p.width) || 4000, d = Number(p.depth) || 3000, wt = Number(p.wallThickness) || 100, dw = Number(p.doorWidth) || 900, dh = Number(p.doorHeight) || 2100;
  const entities = [
    { type: 'line', layer: 'WALLS', x1: 0, y1: 0, x2: w, y2: 0 },
    { type: 'line', layer: 'WALLS', x1: w, y1: 0, x2: w, y2: d },
    { type: 'line', layer: 'WALLS', x1: w, y2: d, x2: 0, y2: d },
    { type: 'line', layer: 'WALLS', x1: 0, y2: d, x2: 0, y2: 0 },
  ];
  return {
    units: 'mm',
    layers: [{ name: 'WALLS', color: 8 }],
    entities,
    dimensions: [],
    expected: [{ what: 'line', count: 4 }],
    assumptions: ['walls with thickness; one door opening'],
    questions: [],
  };
}

const TEMPLATES = [
  { name: 'rect-plate-with-holes', keywords: ['plate', 'hole', 'bolt', 'holes', 'washer'], paramsSchema: { width: { type: 'number' }, height: { type: 'number' }, holeR: { type: 'number' }, holeCount: { type: 'number' }, margin: { type: 'number' } }, build: (p) => buildRectPlateWithHoles(p) },
  { name: 'column-grid', keywords: ['column', 'grid', 'columns', 'pillar'], paramsSchema: { cols: { type: 'number' }, rows: { type: 'number' }, columnW: { type: 'number' }, gap: { type: 'number' }, height: { type: 'number' } }, build: (p) => buildColumnGrid(p) },
  { name: 'simple-room', keywords: ['room', 'floor plan', 'apartment', 'house', 'walls', 'door', 'floor'], paramsSchema: { width: { type: 'number' }, depth: { type: 'number' }, wallThickness: { type: 'number' }, doorWidth: { type: 'number' }, doorHeight: { type: 'number' } }, build: (p) => buildSimpleRoom(p) },
];

function findTemplate(text) {
  const t = String(text || '').toLowerCase();
  let best = null, bestScore = 0;
  for (const tp of TEMPLATES) {
    const score = tp.keywords.filter((k) => t.includes(k)).length;
    if (score > bestScore) { bestScore = score; best = tp; }
  }
  return best;
}

const api = { TEMPLATES, findTemplate };
const g = typeof window !== 'undefined' ? window : globalThis;
g.WebCADAITemplates = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
