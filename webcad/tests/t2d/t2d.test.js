// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Text-to-Drawing DSL tests: 30 cases, offline, no API key.
 * Run: node webcad/tests/t2d/t2d.test.js */
'use strict';
const path = require('path');
const D = require(path.join(__dirname, '..', '..', 'js', 't2d-dsl.js'));
const L = require(path.join(__dirname, '..', '..', 'js', 't2d-local.js'));

const approx = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 0.01 : tol);

const CASES = [
  { name: 'rect profile bbox', dsl: 'P rect w=200 h=120', check: (r) => approx(r.measure.bbox.w, 200) && approx(r.measure.bbox.h, 120) },
  { name: 'grid holes in plate', dsl: 'P rect w=200 h=120 r=10\nH grid rows=2 cols=2 d=12 dx=170 dy=90 at=15,15\nX', check: (r) => r.measure.holes.length === 4 && r.measure.holeDiameters[0] === 12 && approx(r.measure.minEdge, 9) },
  { name: 'flange template', dsl: 'T flange od=150 bore=60 n=6 d=11 pcd=120\nX', check: (r) => approx(r.measure.bbox.w, 150) && r.measure.holes.length === 6 && approx(r.measure.pcds[0], 120) && approx(r.measure.minEdge, 9.5) },
  { name: 'plate template', dsl: 'T plate w=200 h=120 n=4 d=12 m=15\nX', check: (r) => r.measure.holes.length === 4 && approx(r.measure.minEdge, 9) },
  { name: 'lbracket template bbox', dsl: 'T lbracket w=120 h=90 t=10\nX', check: (r) => approx(r.measure.bbox.w, 120) && approx(r.measure.bbox.h, 90) && approx(r.measure.bbox.x1, 0) },
  { name: 'shaft template volume', dsl: 'T shaft d1=40 l1=100 d2=25 l2=60\nX', check: (r) => r.spec.solids.length === 1 && approx(r.measure.volume, 155116.14, 0.05) },
  { name: 'gasket template', dsl: 'T gasket od=100 id=50 t=3 n=4 d=8 pcd=75\nX', check: (r) => r.spec.solids.length === 1 && r.measure.holes.length === 4 && approx(r.measure.volume, 17068.27, 0.05) && approx(r.measure.pcds[0], 75) && r.measure.summary.some((s) => s.includes('Pitch circle Ø75')) },
  { name: 'room template bbox', dsl: 'T room w=4000 d=3000 wall=100 door=900 window=1200\nX', check: (r) => approx(r.measure.bbox.w, 4000) && approx(r.measure.bbox.h, 3000) },
  { name: 'polar holes standalone', dsl: 'H polar n=6 d=12 pcd=90', check: (r) => r.measure.holes.length === 6 && approx(r.measure.pcds[0], 90) && approx(r.measure.minWeb, 33) },
  { name: 'linear holes', dsl: 'H linear n=5 d=8 dx=20 at=10,10', check: (r) => r.measure.holes.length === 5 && approx(r.measure.minWeb, 12) && approx(r.measure.bbox.w, 88) },
  { name: 'rotated slot bbox', dsl: 'P slot l=100 w=20 at=0,0 a=30', check: (r) => approx(r.measure.bbox.w, 89.239, 0.02) && approx(r.measure.bbox.h, 59.957, 0.02) },
  { name: 'hexagon polygon bbox', dsl: 'P poly n=6 r=50', check: (r) => approx(r.measure.bbox.w, 100) && approx(r.measure.bbox.h, 86.603, 0.01) },
  { name: 'circle extrude volume', dsl: 'P circle d=100 at=10,10\nE h=20\nX', check: (r) => r.spec.solids.length === 1 && approx(r.measure.volume, 157079.63, 0.05) },
  { name: 'line length', dsl: 'P line x1=0 y1=0 x2=100 y2=0', check: (r) => approx(r.measure.bbox.w, 100) && approx(r.measure.bbox.h, 0) },
  { name: 'boolean union volume', dsl: 'P rect w=100 h=100\nE h=10\nP circle r=5 at=20,20\nE h=20\nB union a=1 b=2\nX', check: (r) => r.spec.solids.length === 3 && approx(r.measure.volume, 101570.8, 0.05) },
  { name: 'fillet rect keeps bbox', dsl: 'P rect w=200 h=120\nF r=10\nX', check: (r) => approx(r.measure.bbox.w, 200) && r.checks.ok },
  { name: 'chamfer rect keeps bbox', dsl: 'P rect w=200 h=120\nC d=10\nX', check: (r) => approx(r.measure.bbox.h, 120) && r.checks.ok },
  { name: 'offset circle grows', dsl: 'P circle r=50 at=0,0\nO d=10\nX', check: (r) => approx(r.measure.bbox.w, 120) && r.checks.ok },
  { name: 'mirror across x', dsl: 'P rect w=100 h=50\nM axis=x\nX', check: (r) => approx(r.measure.bbox.y1, -50) && approx(r.measure.bbox.y2, 0) },
  { name: 'imperial units', dsl: 'U in\nP rect w=8 h=6\nX', check: (r) => r.spec.units === 'in' && approx(r.measure.bbox.w, 8) },
  { name: 'revolve offset rect volume', dsl: 'P rect w=100 h=20 at=0,30\nR a=360 axis=x\nX', check: (r) => r.spec.solids.length === 1 && approx(r.measure.volume, 502654.82, 0.05) },
  { name: 'error: corner radius too large', dsl: 'P rect w=10 h=10 r=20', error: 'larger than half' },
  { name: 'error: unknown key', dsl: 'P rect w=10 h=10 zz=2', error: 'unknown key' },
  { name: 'error: fillet without profile', dsl: 'F r=5', error: 'no previous profile' },
  { name: 'holes outside profile flagged', dsl: 'P rect w=100 h=100\nH polar n=4 d=30 pcd=100\nX', check: (r) => !r.checks.ok && r.checks.mismatches.some((m) => m.includes('outside')) },
  { name: 'error: boolean missing solid', dsl: 'B union a=1 b=2', error: 'does not exist' },
  { name: 'error: negative size', dsl: 'P rect w=-5 h=10', error: 'greater than 0' },
  { name: 'error: unknown template', dsl: 'T nonsense x=1', error: 'unknown template' },
  { name: 'question-only DSL', dsl: 'Q "how thick?"', check: (r) => r.questions.length === 1 && r.questions[0] === 'how thick?' },
  { name: 'local fast path natural language', text: 'Rectangular steel plate 200 × 120 mm, 10 mm corner radius, four Ø12 holes 15 mm from each edge', check: (r) => r.ok && r.source === 'local' && r.measure.holes.length === 4 && approx(r.measure.bbox.w, 200) },
];

let pass = 0, fail = 0;
for (const c of CASES) {
  let r = null, err = null;
  try {
    r = c.text ? L.tryParse(c.text) : D.build(c.dsl);
  } catch (e) { err = e; }
  const errs = r && r.errors ? r.errors.join('; ') : '';
  let ok = false, why = '';
  if (err) { why = err.message; }
  else if (c.error) { ok = !!r && !r.ok && errs.includes(c.error); why = `expected error containing "${c.error}", got ok=${r.ok} errors="${errs}"`; }
  else if (!r || !r.ok) { why = `build failed: ${errs || (r && r.reason) || 'no result'}`; }
  else {
    try { ok = !!c.check(r); } catch (e) { why = e.message; }
    if (!ok && !why) why = 'measurement assertion failed';
  }
  if (ok) { pass++; console.log(`ok   ${c.name}`); }
  else { fail++; console.log(`FAIL ${c.name} — ${why}`); }
}

/* Fast-path coverage over the built-in phrase list (informational, not counted above). */
const phrases = L.FAST_PATH_PHRASES || [];
const hit = phrases.filter((p) => L.tryParse(p).ok).length;
console.log(`\nfast-path phrases: ${hit}/${phrases.length} recognised`);
console.log(`system prompt: ${D.SYSTEM_PROMPT.length} chars (~${Math.ceil(D.SYSTEM_PROMPT.length / 4)} tokens)`);
console.log(`\n${pass}/${CASES.length} passed`);
process.exit(fail ? 1 : 0);
