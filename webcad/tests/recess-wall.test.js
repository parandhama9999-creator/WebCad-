// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The metal that a recess leaves of the head: measured against shapes worked out by hand, told in the plan, judged in the check, and no blow is calculated when the recess
 * breaks through. Run with: node webcad/tests/recess-wall.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), C = at('fastener-catalog.js'), PTF = at('part-to-forge.js'), FT = at('forge-tools.js'), RC = at('robust-check.js');
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log(`FAIL ${name}  ${more}`); } }, near = (a, b, t = 0.01) => Math.abs(a - b) < t;
const hex = (af, depth) => ({ kind: 'hex', n: 6, af, d: (2 * af) / Math.sqrt(3), depth, draftDeg: 0 }), W = (p) => PTF.recessWall(p);
/* plain cylinder Ø16 × 9 on a shank Ø8: to the side, down to the corner of head and shank, and through the floor beside the shank */
const cyl = (af, depth) => ({ headShape: 'round', headD: 16, headH: 9, flangeD: 0, flangeH: 0, shankD: 8, shankL: 30, recess: hex(af, depth) });
ok('no recess, nothing to measure', W({ ...cyl(6, 4), recess: null }) === null);
ok('cylinder: the way down to the corner at the shank', near(W(cyl(6, 7)).wall, Math.hypot(4 - 6 / Math.sqrt(3), 2)), String(W(cyl(6, 7)).wall));
ok('cylinder: the way to the side', near(W(cyl(11, 4)).wall, 8 - 11 / Math.sqrt(3)), String(W(cyl(11, 4)).wall));
ok('cylinder: a wide recess through the underside breaks through', W(cyl(10, 9.5)).through); ok('cylinder: a narrow one that goes on into the shank is measured there', near(W(cyl(5, 11)).wall, 4 - 5 / Math.sqrt(3)) && !W(cyl(5, 11)).through && W(cyl(5, 11)).floor < 0);
/* cone of 45° from the shank Ø8 to Ø18, 5 high: a corner at r, z stands (r0 + z - r) / √2 away from it */
const cone = (af, depth) => ({ ...cyl(af, depth), headD: 18, headH: 5, outline: [[4, 0], [9, 5]] }), want = (af, depth) => (4 + 5 - depth - af / Math.sqrt(3)) / Math.SQRT2;
for (const [af, d] of [[5, 2], [5, 3], [7, 4]]) ok(`cone: ${af} × ${d}`, near(W(cone(af, d)).wall, want(af, d)), `${W(cone(af, d)).wall} ${want(af, d)}`); ok('cone: breaking through is negative', W(cone(9, 4.8)).wall < 0 && W(cone(9, 4.8)).through);
/* the whole list stays above the limit */
let low = [9, '']; for (const f of C.kinds()) for (const field of f.for) for (const size of C.sizes(f, field)) for (const drive of f.drives) { if (drive === 'none') continue; const r = C.make({ kind: f.id, field, size, L: Math.round(4 * C.diameter(size).d), drive, material: C.materials(f, field)[0] }); if (!r.ok) continue; const p = PTF.sanitizePart({ ...r.h.part }), w = W(p); if (w && w.wall / w.least < low[0]) low = [w.wall / w.least, `${f.id} ${size} ${drive}`]; }
ok('every screw of the list has enough metal', low[0] > 1.2 && low[0] < 9, low.join(' '));
/* plan, blows and check */
const plan = (af, depth) => { const r = C.make({ kind: 'csk90', field: 'auto', size: 'M8', L: 30, drive: 'hex', material: '10B21' }), all = r.h.part.headVolMm3 + r.h.part.recessVolMm3, v = (Math.sqrt(3) / 2) * af * af * depth; return PTF.optimizeForging({ ...r.h.part, name: r.name, matKey: '10B21', maxPressKN: 1200, recess: hex(af, depth), recessVolMm3: v, headVolMm3: all - v }); };
const H = C.make({ kind: 'csk90', field: 'auto', size: 'M8', L: 30, drive: 'hex', material: '10B21' }).h.part.outline.at(-1)[1], good = plan(5, 2.4), thin = plan(7, 0.68 * H), gone = plan(8, 0.95 * H);
ok('enough metal: no word', !good.warnings.some((t) => /Thin head|does not fit/.test(t)) && !FT.headJob(good).why); ok('thin head: a warning with the thickness, the blows can be calculated', W(thin.part).wall < W(thin.part).least && !W(thin.part).through && /Thin head.*mm of metal/.test(thin.warnings[0]) && !FT.headJob(thin).why, JSON.stringify([W(thin.part), thin.warnings[0], FT.headJob(thin).why]));
ok('through: it says so and nothing is pressed', W(gone.part).through && /does not fit/.test(gone.warnings[0]) && /breaks through/.test(FT.headJob(gone).why || ''), JSON.stringify([W(gone.part), gone.warnings[0]]));
const row = (r) => RC.judge({ runs: [], done: false }, FT.headJob(r), { part: r.part, head: 0.2 }).find((q) => q.what === 'Metal left round the recess'); ok('the check judges it', row(good).state === 'PASS' && row(thin).state === 'RISK', JSON.stringify([row(good), row(thin)]));
/* a warm forging says so on its sheet */
const SS = at('stage-sheet.js'), said = (r) => JSON.stringify(SS.sequence(r).ents), warm = (() => { const r = C.make({ kind: 'csk100', field: 'aero', size: 'M8', L: 30, drive: 'hex', material: 'Ti6Al4V' }); return PTF.optimizeForging({ ...r.h.part, name: r.name, matKey: 'Ti6Al4V', maxPressKN: 1200, processMode: 'warm', tempC: 700 }); })();
ok('warm forging: the temperature stands on the sheet', /METAL AT 700(%%d|°)C/.test(said(warm)) && !/COLD METAL/.test(said(warm))); ok('cold forging: no temperature', !/WARM FORGING/.test(said(good)) && /COLD METAL/.test(said(good)));
console.log(bad ? `${bad} of ${n} FAILED` : `recess-wall: ${n} checks passed`); process.exit(bad ? 1 : 0);
