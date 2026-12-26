// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* FILLETEDGE and CHAMFEREDGE with real mouse moves and clicks in the 3D view, and typed: what lights up, what is shown before the
 * click, and the exact volume and place of the result.
 * Run with: node webcad/tests/browser/solid-edges.test.js [fillet|chamfer] */
'use strict';
const { run, check, near, boxIs, J, PI, BOX, HOVER, PICKED, BAD, F, F2, result, solids, lit } = require('./solid-tools.js');

async function fillet(t) {
  const vol = async (n, want, tol = 0.5) => { const s = solids(await t.all()); check(n, s.length === 1 && s[0].ok && near(s[0].vol, want, tol), `${J(s)} want ${want} ${await t.log()}`); return s[0]; };
  // the front view of the box from the south west shows the faces x = 0, y = 0 and z = 40
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.hover([50, 0, 40]); let s = await t.shown(); check('the edge under the pointer is lit', lit(s, HOVER) === 1 && !lit(s, PICKED), J(s));
  await t.click(); s = await t.shown(); check('a chosen edge is lit and its result is shown at once', lit(s, PICKED) === 1 && result(s).length === 1, J(s)); check('the prompt counts it', /1 selected/.test(await t.prompt()), await t.prompt());
  await t.click([50, 0, 40]); s = await t.shown(); check('a second click leaves it out again', !lit(s, PICKED) && !result(s).length, J(s));
  await t.type('U'); s = await t.shown(); check('Undo brings it back', lit(s, PICKED) === 1, J(s));
  await t.type('R'); await t.page.keyboard.type('5'); await t.page.waitForTimeout(300); await t.quiet(); await t.shot('fillet-typed'); await t.type('', '', ''); let r = await vol('radius 5 on one edge', BOX - F(5, 100)); check('the step is recorded', r && r.feat === 'fillet', J(r));
  await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); await vol('one undo', BOX);
  // the radius shown by the pointer
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.click([50, 0, 40]); await t.type('R'); await t.hover([50, 0, 28]); s = await t.shown(); const tip = await t.page.evaluate(() => document.querySelector('#tooltip').textContent); check('the pointer shows a radius, and its result', result(s).length === 1 && /radius <.*>.*\d/.test(tip), `${tip} ${J(s)}`); const px = +tip.trim().split(/\s+/).pop(); await t.click(); await t.type('', ''); await vol('a click takes that radius', BOX - F(px, 100)); check('it is about as far as the pointer was from the edge', px > 6 && px < 13, String(px));
  // typed at once, corner of three edges
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('4'); for (const p of [[50, 0, 40], [0, 30, 40], [0, 0, 20]]) await t.click(p); s = await t.shown(); await t.shot('fillet-corner'); check('three edges at a corner', lit(s, PICKED) === 3 && result(s).length === 1, J(s)); await t.type('', ''); r = 4; await vol('a rounded corner', BOX - F(r, 100 - r) - F(r, 60 - r) - F(r, 40 - r) - (r ** 3 - PI / 6 * r ** 3), 0.5);
  // hidden edges
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.hover([100, 60, 20]); s = await t.shown(); check('an edge behind the solid does not light up', !lit(s, HOVER), J(s)); await t.page.evaluate(() => View3D.setStyle('Wireframe')); await t.settled(); await t.hover([100, 60, 20]); s = await t.shown(); check('in the wireframe style it does', lit(s, HOVER) === 1, J(s));
  // smooth chains
  await t.start('FILLETEDGE', [], { solids: ['slab'] }); await t.hover([50, 0, 20]); s = await t.shown(); check('all edges that run on smoothly light up together', lit(s, HOVER) === 8, J(s)); await t.type('3'); await t.click([50, 0, 20]); await t.type('', ''); await vol('and are rounded together', (6000 - F(10, 4)) * 20 - F(3, 240 + 20 * PI) + PI * F2(3)); check('all eight of them', /8 edge/.test(await t.log()), await t.log());
  await t.start('FILLETEDGE', [], { solids: ['slab'] }); await t.hover([0.2, 10, 10]); s = await t.shown(); check('a joint that is smooth already is not offered', !lit(s, HOVER), J(s));
  // loop
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('2', 'L'); await t.hover([50, 0.8, 40]); s = await t.shown(); check('Loop: the edges round the face under the pointer light up', lit(s, HOVER) === 4, J(s)); await t.click(); check('there are two faces to choose from', /Accept\/Next/.test(await t.prompt()), await t.prompt()); await t.type('N'); s = await t.shown(); check('Next: the other face', lit(s, HOVER) === 4, J(s)); await t.type('N', ''); await t.type('', ''); await vol('the top is rounded all round', BOX - F(2, 320) + 4 * F2(2));
  // too large
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('70'); await t.click([50, 0, 40]); s = await t.shown(); check('a radius that does not fit: the edge turns red', lit(s, BAD) === 1 && !result(s).length, J(s)); await t.type(''); const L = await t.log(), max = parseFloat((/largest that fits is ([\d.]+)/.exec(L) || [])[1]); check('it is refused with the largest that fits, and asked again', max > 39 && max <= 40 && /radius/.test(await t.prompt()), `${L} ${await t.prompt()}`); await t.type('', ''); await vol('Enter takes the largest one', BOX - F(max, 100), 1);
  // a round rim, a seam, two solids, a locked layer, typed points
  await t.start('FILLETEDGE', [], { solids: ['cyl'] }); await t.type('3'); await t.click([-14.142, -14.142, 50]); await t.type('', ''); await vol('the rim of a cylinder', PI * 400 * 50 - F(3, 40 * PI) + PI * F2(3));
  await t.start('FILLETEDGE', [], { solids: ['box', 'two'] }); await t.type('5'); await t.click([50, 0, 40]); await t.click([220, 0, 40]); await t.type('', ''); r = solids(await t.all()); check('edges of two solids at once', r.length === 2 && near(r[0].vol, BOX - F(5, 100)) && near(r[1].vol, 96000 - F(5, 40)), J(r)); await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); r = solids(await t.all()); check('one undo for both', near(r[0].vol, BOX) && near(r[1].vol, 96000), J(r));
  await t.start('ID', [], { solids: ['box'] }); await t.page.evaluate(() => { WebCAD.cancelCommand(); WebCAD.doc.layers[0].locked = true; WebCAD.submit('FILLETEDGE'); }); check('a solid on a locked layer is left alone', /locked layers/.test(await t.log()) && !(await t.prompt()), await t.log()); await t.page.evaluate(() => { WebCAD.doc.layers[0].locked = false; });
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('R', '5', '50,0,40', '100,60,20', '', ''); await vol('typed points', BOX - F(5, 140)); await t.start('FILLETEDGE', [], { solids: ['box'], flat: true }); await t.type('5'); await t.hover([50, 0, 0]); await t.type('50,0', '', ''); await vol('in the 2D view the highest edge at the point is taken', BOX - F(5, 100));
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.click([50, 0, 40]); await t.page.keyboard.press('Escape'); await t.quiet(); s = await t.page.evaluate(() => [WebCAD.api.previewHide, !!WebCAD.api.preview]); check('Esc leaves nothing behind', !s[0] && !s[1], J(s)); await vol('and changes nothing', BOX);
}

async function chamfer(t) {
  const vol = async (n, want, box, tol = 0.5) => { const s = solids(await t.all()); check(n, s.length === 1 && s[0].ok && near(s[0].vol, want, tol) && (!box || boxIs(s[0].box, box)), `${J(s)} want ${want} ${await t.log()}`); return s[0]; };
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '6', ''); await t.click([50, 0, 40]); let s = await t.shown(); check('one distance: the second one is the same', lit(s, PICKED) === 1 && result(s).length === 1 && /Distance/.test(await t.prompt()), `${J(s)} ${await t.prompt()}`); await t.type('', ''); let r = await vol('6 x 6', BOX - 18 * 100); check('the step is recorded', r && r.feat === 'chamfer', J(r));
  // two distances: the first one on the face that was pointed at, the top here
  const cutAt = () => t.page.evaluate(() => { const v = Solid3D.world(WebCAD.doc.entities[0]).v; let top = Infinity, front = -Infinity; for (let i = 0; i < v.length; i += 3) { if (Math.abs(v[i + 2] - 40) < 1e-4) top = Math.min(top, v[i + 1]); if (Math.abs(v[i + 1]) < 1e-4) front = Math.max(front, v[i + 2]); } return [+top.toFixed(3), +front.toFixed(3)]; });
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '10', '4'); await t.hover([50, 0.8, 40]); s = await t.shown(); check('two distances: the face of the first one is tinted', s.some((e) => e.type === 'tint3d') && lit(s, HOVER) === 1, J(s)); await t.shot('chamfer-side'); await t.click(); await t.type('', ''); await vol('10 x 4', BOX - 20 * 100); check('10 on the top, 4 on the front', J(await cutAt()) === '[10,36]', J(await cutAt()));
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '10', '4'); await t.click([50, 0, 39.2]); await t.type(''); s = await t.shown(); check('the result is shown before Enter', result(s).length === 1 && /Distance\/Flip/.test(await t.prompt()), `${J(s)} ${await t.prompt()}`); await t.type(''); check('pointed at the front: 10 on the front, 4 on the top', J(await cutAt()) === '[4,30]', J(await cutAt()));
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '10', '4'); await t.click([50, 0, 39.2]); await t.type('', 'F', ''); check('Flip changes the sides', J(await cutAt()) === '[10,36]', J(await cutAt()));
  // the loop round a face with two distances
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '5', '2', 'L'); await t.click([50, 0.8, 40]); await t.type('', '', ''); await vol('the loop round the top: 5 on the top, 2 down the sides', BOX - 12000 + (6000 + 4 * 95 * 55 + 90 * 50) / 3, [[0, 100], [0, 60], [0, 40]]); check('on every side of it', J(await cutAt()) === '[5,38]', J(await cutAt()));
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('45'); await t.click([50, 0, 40]); await t.type(''); const L = await t.log(); check('too large: refused with the largest that fits', /largest that fits is (39|40)/.test(L), L); await t.type('10', '', ''); await vol('then a smaller one', BOX - 50 * 100);
}

run({ fillet, chamfer });
