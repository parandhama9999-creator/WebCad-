// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pure unit tests for offline full-text OCR helper logic (webcad/js/ocr-text.js).
 * Run with: node webcad/tests/ocr-text.test.js */
'use strict';
const O = require('../js/ocr-text.js');
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + extra));
  if (!ok) fails++;
};
const J = JSON.stringify;

// parseLangs
check('parseLangs default is eng+rus', J(O.parseLangs('')) === '["eng","rus"]');
check('parseLangs splits + and deduplicates', J(O.parseLangs('eng+rus, eng deu')) === '["eng","rus","deu"]');
check('parseLangs rejects invalid codes', J(O.parseLangs('eng+../../bad+123+tel')) === '["eng","tel"]');
check('parseLangs falls back when all invalid', J(O.parseLangs('!!!')) === '["eng","rus"]');

// extractCallouts (real-world mixed EN/RU engineering drawing text like 1000237114.pdf)
const sample = '4 places Ø6±0.5, Ø32±0.05, R0.6, R100.98, Ra1.25, 4 отв. M3-6H, M2-6H, 6 holes, 6x M8x1.25-6g';
const c = O.extractCallouts(sample);
check('extractCallouts finds threads', c.threads.includes('M3-6H') && c.threads.includes('M2-6H') && c.threads.some((t) => /M8x1\.25/.test(t)), J(c.threads));
check('extractCallouts finds diameters with tolerance', c.diameters.includes('Ø6±0.5') && c.diameters.includes('Ø32±0.05'), J(c.diameters));
check('extractCallouts finds radii', c.radii.includes('R0.6') && c.radii.includes('R100.98'), J(c.radii));
check('extractCallouts finds roughness', c.roughness.includes('Ra1.25'), J(c.roughness));
check('extractCallouts finds quantities (EN + RU)', c.quantities.some((q) => /4 places/i.test(q)) && c.quantities.some((q) => /4 отв/i.test(q)) && c.quantities.some((q) => /6 holes/i.test(q)), J(c.quantities));
const gradeC = O.extractCallouts('16X GOST 10160-75, 4x M6');
check('extractCallouts ignores steel grade 16X GOST', !gradeC.quantities.some((q) => /16X/i.test(q)) && gradeC.quantities.some((q) => /4x/i.test(q)), J(gradeC.quantities));

// placeWords coordinate mapping & confidence flagging
const placed = O.placeWords([
  { text: 'M3-6H', confidence: 92, bbox: { x0: 20, y0: 40, x1: 120, y1: 60 } },
  { text: 'Ra1.25?', confidence: 41, bbox: { x0: 200, y0: 100, x1: 300, y1: 120 } },
  { text: '   ', confidence: 99, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } },
], { k: 0.5, w: 400, h: 200, x: 10, y: 20, rot: 0 }, { scaleX: 2, scaleY: 2, confMin: 60 });

check('placeWords skips blank items', placed.length === 2, placed.length);
check('placeWords maps top-down scaled bbox to CAD coords',
  placed[0].type === 'text' &&
  Math.abs(placed[0].x - (10 + 10 * 0.5)) < 1e-6 &&
  Math.abs(placed[0].y - (20 + (200 - 30) * 0.5)) < 1e-6 &&
  placed[0].layer === O.LAYER &&
  placed[0].color === undefined,
  J(placed[0]));
check('placeWords marks low-confidence text red', placed[1].color === 1 && placed[1].ocrConf === 41, J(placed[1]));

// rotation check (90 deg CCW)
const rotPlaced = O.placeWords([
  { text: 'A-A', confidence: 88, bbox: { x0: 0, y0: 100, x1: 40, y1: 120 } },
], { k: 1, w: 200, h: 120, x: 0, y: 0, rot: Math.PI / 2 });
check('placeWords applies image rotation', Math.abs(rotPlaced[0].rot - Math.PI / 2) < 1e-6 && Math.abs(rotPlaced[0].x) < 1e-6 && Math.abs(rotPlaced[0].y) < 1e-6, J(rotPlaced[0]));

// constants
check('default layer name is Text (OCR)', O.LAYER === 'Text (OCR)');

console.log(fails ? `${fails} failed` : 'ocr-text: all passed');
process.exit(fails ? 1 : 0);
