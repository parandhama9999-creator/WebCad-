// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* GEAR: every common gear type — spur, helical, internal (ring), rack, meshing pair, bevel,
   worm and wheel, roller chain sprocket — with the sizes checked against the standard formulas
   and meshing parts checked not to overlap.
   Run with: node webcad/tests/gear-types.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'commands.js', 'cadora-disciplines.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
const D = CadoraDisciplines;
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const P = (x, y) => ({ x, y });
const K = (o) => ({ option: o });
const rad = (d) => d * Math.PI / 180;

function makeApi() {
  const layers = [{ name: '0' }];
  return {
    S: {}, preview: null, ents: [], logs: [], prompts: [],
    add(e) { this.ents.push(e); return e; }, log(m) { this.logs.push(m); },
    layerExists: (n) => layers.some((l) => l.name === n), allLayers: () => layers,
  };
}
function run(preset, answers) {
  const api = makeApi();
  const gen = Commands.defs.GEAR[0](api, preset);
  let r = gen.next(), i = 0;
  while (!r.done) {
    api.prompts.push(r.value.prompt);
    if (typeof api.preview === 'function') api.preview(P(1, 1)).forEach((e) => Ent.prims(e));
    assert.ok(i < answers.length, `GEAR:${preset}: unexpected prompt "${r.value.prompt}"`);
    r = gen.next(answers[i++]);
  }
  assert.strictEqual(i, answers.length, `GEAR:${preset}: ${answers.length - i} answers left over`);
  return api;
}
const plines = (api) => api.ents.filter((e) => e.type === 'pline');
const radii = (pts, c) => pts.map((q) => Math.hypot(q.x - c.x, q.y - c.y));
const overlap = (A, B) => B.some((q) => G.pointInPoly(q, A)) || A.some((q) => G.pointInPoly(q, B));
// no two non-neighbouring edges of a closed outline cross
function simple(pts) {
  const n = pts.length, X = (a, b, c, d) => { const r = G.llInt(a, b, c, d); return r && r.t > 1e-9 && r.t < 1 - 1e-9 && r.u > 1e-9 && r.u < 1 - 1e-9; };
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (X(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return false; }
  return true;
}
const minGap = (A, B) => { let m = Infinity; for (const a of A) for (const b of B) m = Math.min(m, Math.hypot(a.x - b.x, a.y - b.y)); return m; };

/* the type prompt */
{
  const api = run(undefined, [null, 2, 20, 20, P(0, 0), 0]);
  ok(/^Gear type \[Spur\/Helical\/Internal\/Rack\/Pair\/Bevel\/Worm\/Chain sprocket\] <Spur>$/.test(api.prompts[0]), 'prompt lists all eight gear types, Enter = Spur');
  ok(api.S.gearType === 'Spur' && plines(api).length === 1, 'Enter draws a spur gear');
  const api2 = makeApi(); api2.S.gearType = 'Rack';
  const g = Commands.defs.GEAR[0](api2); const r = g.next();
  ok(/<Rack>$/.test(r.value.prompt), 'the last type is remembered as the default');
}

/* spur */
{
  const api = run('SPUR', [2, 20, 20, P(0, 0), 10]);
  const rs = radii(plines(api)[0].pts, P(0, 0));
  ok(near(Math.max(...rs), 22) && near(Math.min(...rs), 17.5), 'spur m2 z20: outside Ø44, root Ø35');
}

/* helical */
{
  const api = run('HELICAL', [2, 20, 20, 20, K('Right'), 20, P(0, 0), 0]);
  const mt = 2 / Math.cos(rad(20)), rp = mt * 10;
  const face = plines(api)[0], rs = radii(face.pts, P(0, 0));
  ok(near(Math.max(...rs), rp + 2) && near(Math.min(...rs), rp - 2.5), 'helical mn2 z20 β20°: pitch Ø = mn·z/cos β, outside +2mn, root -2.5mn');
  ok(api.ents.some((e) => e.type === 'circle' && near(e.r, rp)), 'helical: pitch circle at the transverse pitch Ø');
  const side = plines(api)[1], xs = side.pts.map((q) => q.x);
  ok(near(Math.max(...xs) - Math.min(...xs), 20), 'helical: side view as wide as the face width');
  const helixR = api.ents.filter((e) => e.type === 'line' && e.layer === 'M-PART');
  const slope = (e) => (e.y2 - e.y1) / (e.x2 - e.x1);
  ok(helixR.length === 3 && helixR.every((e) => near(Math.abs(slope(e)), Math.tan(rad(20)), 1e-9) && slope(e) < 0), 'helical right hand: three helix lines at 20°, falling to the right');
  const apiL = run('HELICAL', [2, 20, 20, 20, K('Left'), 20, P(0, 0), 0]);
  ok(apiL.ents.filter((e) => e.type === 'line' && e.layer === 'M-PART').every((e) => slope(e) > 0), 'helical left hand: helix lines rising to the right');
  ok(api.ents.some((e) => e.layer === 'M-HIDDEN') && /transverse module 2\.1284/.test(api.logs[0]), 'helical: hidden root lines in the side view; log gives the transverse module');
}

/* internal */
{
  const api = run('INTERNAL', [2, 60, 20, 140, P(0, 0)]);
  const rs = radii(plines(api)[0].pts, P(0, 0));
  ok(near(Math.min(...rs), 58) && near(Math.max(...rs), 62.5), 'internal m2 z60: tips inside at Ø116, roots at Ø125');
  ok(api.ents.some((e) => e.type === 'circle' && near(e.r, 70) && e.layer === 'M-PART'), 'internal: ring outside Ø140');
  // a z20 pinion meshes inside it without overlapping
  const ring = D.internalOutline(2, 60, 20, P(0, 0)).pts, pin = D.gearOutline(2, 20, 20, P(40, 0)).pts;
  const inside = pin.every((q) => Math.hypot(q.x, q.y) < 62.5);
  // zero backlash: only the straight-segment approximation of the curves may touch, by under 0.001
  const segd = (q, a, b) => { const t = Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2))); return Math.hypot(q.x - a.x - t * (b.x - a.x), q.y - a.y - t * (b.y - a.y)); };
  const depth = (q) => Math.min(...ring.map((a, i) => segd(q, a, ring[(i + 1) % ring.length])));
  const deep = pin.filter((q) => !G.pointInPoly(q, ring) && depth(q) > 1e-3).length;
  ok(inside && deep === 0 && minGap(ring, pin) < 0.3, 'internal: a z20 pinion at centre distance 40 fits the teeth with no overlap');
  const bad = run('INTERNAL', [2, 60, 20, 120]);
  ok(/larger than the root/.test(bad.logs[0]), 'internal: ring smaller than the roots is refused');
}

/* rack */
{
  const api = run('RACK', [2, 10, 20, 8, P(0, 0)]);
  const pts = plines(api)[0].pts, xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  ok(near(Math.max(...xs) - Math.min(...xs), 10 * Math.PI * 2) && near(Math.max(...ys), 2) && near(Math.min(...ys), -8), 'rack m2 10 teeth: length 10·πm, addendum m, back at the rack height');
  const h = D.rackHeight(2, 20, 0);
  let lo = 0, hi = 5;   // tooth thickness on the pitch line = πm/2
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (h(mid) > 0) lo = mid; else hi = mid; }
  ok(near(2 * lo, Math.PI, 1e-9), 'rack: tooth thickness on the pitch line is πm/2');
  ok(near((h(Math.PI / 2 + 0.1) - h(Math.PI / 2 - 0.1)) / 0.2, -1 / Math.tan(rad(20)), 1e-9), 'rack: flanks at the 20° pressure angle');
}

/* meshing pair */
{
  const api = run('PAIR', [2, 18, 36, 20, P(0, 0), 30]);
  const [g1, g2] = plines(api).map((e) => e.pts);
  const c2 = P(54 * Math.cos(rad(30)), 54 * Math.sin(rad(30)));
  ok(api.ents.some((e) => e.type === 'circle' && near(e.cx, c2.x) && near(e.cy, c2.y) && near(e.r, 36)), 'pair m2 z18/36: second gear at centre distance 54 in the given direction');
  ok(!overlap(g1, g2) && minGap(g1, g2) < 0.25, 'pair: the teeth mesh (touching, not overlapping)');
  ok(/ratio 1:2\.000, centre distance 54\.000/.test(api.logs[0]), 'pair: ratio and centre distance reported');
  for (const [z1, z2, ang] of [[13, 29, 0], [20, 21, 115], [40, 17, -60]]) {
    const a = run('PAIR', [3, z1, z2, 20, P(5, 7), ang]);
    const [p1, p2] = plines(a).map((e) => e.pts);
    ok(!overlap(p1, p2) && minGap(p1, p2) < 0.4, `pair z${z1}/${z2} at ${ang}°: mesh without overlap`);
  }
}

/* bevel */
{
  const api = run('BEVEL', [3, 20, 40, 20, 20, 15, P(100, 0)]);
  const up = plines(api)[0].pts, dl = Math.atan(20 / 40), da = 60 + 2 * 3 * Math.cos(dl);
  ok(near(Math.max(...up.map((q) => q.y)), da / 2, 1e-9), 'bevel m3 z20 (mates z40): outside Ø = d + 2m·cos δ');
  ok(near(Math.max(...up.map((q) => q.x)), 100), 'bevel: placed at the back face centre');
  ok(plines(api).length === 2 && /pitch cone 26\.57°/.test(api.logs[0]), 'bevel: both halves of the section; pitch cone δ = atan(z/z2)');
  const cones = api.ents.filter((e) => e.type === 'line' && e.layer === 'M-CENTER' && e.x1 !== e.x2 && e.y1 !== e.y2);
  ok(cones.length === 2 && cones.every((e) => near(Math.abs(Math.atan2(e.y2 - e.y1, e.x2 - e.x1)), dl, 1e-9)), 'bevel: pitch cone lines from the apex');
}

/* worm and wheel */
{
  const api = run('WORM', [2, 1, 30, 10, 20, 40, P(0, 0)]);
  const [wheel, worm] = plines(api).map((e) => e.pts);
  ok(api.ents.some((e) => e.type === 'circle' && near(e.r, 30)), 'worm wheel m2 z30: pitch Ø60');
  const ys = worm.map((q) => q.y), a = 40;
  ok(near(Math.min(...ys), a - 10 - 2) && near(Math.max(...ys), a + 10 + 2), 'worm q10: pitch Ø20 at centre distance 40, outside Ø24');
  ok(!overlap(wheel, worm) && minGap(wheel, worm) < 0.5, 'worm and wheel mesh without overlap');
  ok(/ratio 30\.00:1/.test(api.logs[0]) && /lead angle 5\.71°/.test(api.logs[0]), 'worm: ratio and lead angle reported');
  const two = run('WORM', [2, 2, 30, 10, 20, 40, P(0, 0)]);
  ok(/ratio 15\.00:1/.test(two.logs[0]), 'two-start worm halves the ratio');
}

/* chain sprocket */
{
  const p = 12.7, d1 = 8.51, z = 20;
  const api = run('SPROCKET', [p, d1, z, P(0, 0), 0]);
  const pts = plines(api)[0].pts, rs = radii(pts, P(0, 0)), d = p / Math.sin(Math.PI / z);
  ok(api.ents.some((e) => e.type === 'circle' && near(e.r, d / 2)) && near(d, 81.19, 0.01), 'sprocket 12.7 x 20: pitch Ø = p / sin(180°/z) = 81.19');
  const g = D.sprocketOutline(p, d1, z);
  ok(near(Math.max(...rs), g.ra, 1e-9) && near(Math.min(...rs), d / 2 - g.ri, 1e-6), 'sprocket: tip and root diameters');
  ok(g.da > d && g.da < d + 1.25 * p - d1 + 1e-9, 'sprocket: tip Ø between the ISO 606 min and max');
  let fits = true;
  for (let k = 0; k < z; k++) {
    const c = P(d / 2 * Math.sin(2 * Math.PI * k / z), d / 2 * Math.cos(2 * Math.PI * k / z));
    for (let i = 0; i < 48; i++) { const q = P(c.x + d1 / 2 * 0.999 * Math.cos(i / 48 * 2 * Math.PI), c.y + d1 / 2 * 0.999 * Math.sin(i / 48 * 2 * Math.PI)); if (G.pointInPoly(q, pts)) fits = false; }
  }
  ok(fits, 'sprocket: every chain roller sits in its tooth seat');
  ok(simple(pts), 'sprocket: the outline never crosses itself');
  ok(run('SPROCKET', [12.7, 12, 20]).logs[0].startsWith('Use a positive pitch'), 'sprocket: a roller too big for the pitch is refused');
  for (const [pp, dd, zz] of [[9.525, 6.35, 9], [15.875, 10.16, 31], [25.4, 15.88, 57]]) {
    const o = D.sprocketOutline(pp, dd, zz).pts;
    ok(simple(o) && Math.max(...radii(o, P(0, 0))) > pp / Math.sin(Math.PI / zz) / 2, `sprocket ${pp} x ${zz}: clean outline, teeth above the pitch circle`);
  }
}

/* every outline is a clean closed shape */
{
  ok(simple(D.gearOutline(2, 20, 20).pts) && simple(D.gearOutline(1, 9, 25).pts) && simple(D.internalOutline(2, 60, 20).pts) && simple(D.internalOutline(1.5, 24, 20).pts), 'spur and internal outlines never cross themselves');
}

/* ribbon */
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui.js'), 'utf8');
  ok(['SPUR', 'HELICAL', 'INTERNAL', 'RACK', 'PAIR', 'BEVEL', 'WORM', 'SPROCKET'].every((k) => src.includes(`X('GEAR:${k}'`)), 'ribbon: Gear drop-down with all eight types');
}

console.log(`gear-types: ${pass} checks passed`);
