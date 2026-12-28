// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The 3D that follows the drawing in the 4 Views: the right solid after every change, undo, views that do not fit, two possible parts, thickness,
 * a solid that was changed by hand, saving. Run with: node webcad/tests/browser/live-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' }, J = JSON.stringify, PI = Math.PI;
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, near = (a, b, t = 1e-4) => Math.abs(a - b) <= t * Math.abs(b);
async function open(b) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 860 } }), page = await ctx.newPage(); page.on('pageerror', (e) => check('no page errors', false, e.stack.slice(0, 400))); page.on('console', (m) => { if (/live 3D/.test(m.text())) check('no errors in the live 3D', false, m.text()); });
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok() && document.readyState === 'complete', null, { timeout: 60000 });
  const ev = (f, a) => page.evaluate(f, a); await ev(() => { Object.assign(WebCAD.S, { osnap: false, otrack: false, polar: false, ortho: false, snap: false }); WebCAD.submit('FOURVIEWS'); });
  return { page, ev, close: () => ctx.close(), say: (...l) => ev((l) => { for (const x of l) WebCAD.submit(x); }, l), draw: (i, ...l) => ev(([i, l]) => { View3D.activate(i); for (const x of l) WebCAD.submit(x); }, [i, l]),
    /* the solid when everything has settled */
    now: async () => { await page.waitForTimeout(700); await page.waitForFunction(() => !Live3D.working, null, { timeout: 40000 }); await page.waitForTimeout(260); return ev(() => { const e = Live3D.mine(), s = e && Kernel.shapeOf(e), r = Live3D.state() || {}; return { tag: (document.querySelector('.vp-live') || {}).textContent || '', vol: s ? Kernel.massProps(s).volume : 0, box: s ? s.boundingBox.bounds.map((q) => q.map((v) => +v.toFixed(2)).join()).join(' ') : '', solids: WebCAD.doc.entities.filter((q) => q.type === 'solid').length, n: WebCAD.doc.entities.length, id: e && e.id, strange: r.strange || [], need: r.need }; }); } };
}
const hidden = (t) => t.ev(() => { if (!WebCAD.doc.layers.some((l) => l.name === 'Hidden')) WebCAD.doc.layers.push({ ...WebCAD.newLayer('Hidden', 8), lt: 'HIDDEN' }); WebCAD.doc.currentLayer = 'Hidden'; }), solid = (t) => t.ev(() => { WebCAD.doc.currentLayer = '0'; });
const L = 110 * 50 * 14 + 25 * 50 * 36, BOSS = PI * 15 * 15 * 11, HOLE = PI * 36 * 25;

async function bracket(b) {
  const t = await open(b); await t.draw(0, 'RECTANG', '10,10', '120,60'); let s = await t.now(); check('Top alone: no solid yet, and it says what is missing', !s.solids && s.tag === 'Draw the height', J(s));
  await t.draw(2, 'PLINE', '10,0', '120,0', '120,14', '35,14', '35,50', '10,50', 'C'); s = await t.now(); check('Front added: the solid is there', near(s.vol, L) && s.solids === 1, J([s, L])); check('it stands where the views stand', s.box === '10,10,0 120,60,50', s.box); check('the lines in Front lie in its plane, with typed points too', await t.ev(() => { const e = WebCAD.doc.entities.find((q) => q.type === 'pline' && q.plane); return !!e && e.plane.y.z === 1; }));
  const id = s.id; await t.draw(0, 'LINE', '35,10', '35,60', '', 'CIRCLE', '80,35', '15'); s = await t.now(); check('a circle that no other view explains is named, the solid stays', s.tag === '1 line does not fit' && s.strange.length === 1 && near(s.vol, L), J(s)); await t.page.click('.vp-live'); check('a click selects it', await t.ev(() => [...WebCAD.selection].map((i) => WebCAD.doc.entities.find((e) => e.id === i).type).join()) === 'circle'); await t.ev(() => WebCAD.selection.clear());
  await t.draw(2, 'RECTANG', '65,14', '95,25'); s = await t.now(); check('with its outline in Front it is a round boss', near(s.vol, L + BOSS) && s.tag === 'Live', J([s, L + BOSS])); check('it is still the same object', s.id === id && s.solids === 1);
  await t.draw(0, 'CIRCLE', '80,35', '6'); await hidden(t); await t.draw(2, 'LINE', '74,0', '74,25', '', 'LINE', '86,0', '86,25', ''); s = await t.now(); check('a circle in Top and hidden lines in Front: a hole', near(s.vol, L + BOSS - HOLE), J([s, L + BOSS - HOLE])); await solid(t);
  await t.draw(3, 'PLINE', '10,0', '60,0', '60,50', '10,50', 'C'); await hidden(t); await solid(t); await t.draw(3, 'LINE', '10,14', '60,14', '', 'LINE', '20,14', '20,25', '', 'LINE', '20,25', '50,25', '', 'LINE', '50,25', '50,14', ''); s = await t.now(); check('a view from the right that agrees changes nothing in the size', near(s.vol, L + BOSS - HOLE, 2e-3), J(s));
  await t.close();
}
async function change(b) {
  const t = await open(b); await t.draw(0, 'RECTANG', '0,0', '80,40'); await t.draw(2, 'RECTANG', '0,0', '80,10'); let s = await t.now(); check('a plate', near(s.vol, 80 * 40 * 10), J(s));
  await t.draw(2, 'RECTANG', '0,0', '80,30'); s = await t.now(); check('a second, higher outline: the higher one counts', near(s.vol, 80 * 40 * 30), J(s)); let m = s; for (let i = 0; i < 4 && !near(m.vol, 80 * 40 * 10); i++) { await t.say('U'); m = await t.now(); } check('undo brings the lines and the solid back together', near(m.vol, 80 * 40 * 10) && m.n === 3, J(m)); for (let i = 0; i < 4 && !near(m.vol, 80 * 40 * 30); i++) { await t.say('REDO'); m = await t.now(); } check('and redo too', near(m.vol, 80 * 40 * 30) && m.n === 4, J(m));
  /* a size is changed */
  await t.ev(() => { const l = WebCAD.doc.entities.filter((e) => e.plane && e.type === 'pline'); WebCAD.selection.clear(); WebCAD.selection.add(l[1].id); WebCAD.submit('ERASE'); }); s = await t.now(); check('the outline is erased: the other one counts again', near(s.vol, 80 * 40 * 10), J(s));
  await t.ev(() => { const e = WebCAD.doc.entities.find((q) => !q.plane && q.type === 'pline'); WebCAD.selection.clear(); WebCAD.selection.add(e.id); WebCAD.submit('SCALE'); WebCAD.submit('0,0'); WebCAD.submit('2'); }); s = await t.now(); check('views that do not fit are named with both sizes, the solid stays as it was', s.tag === 'Width: Top 160, Front 80' && near(s.vol, 80 * 40 * 10), J(s));
  await t.ev(() => { const e = WebCAD.doc.entities.find((q) => q.plane && q.type === 'pline'); WebCAD.selection.clear(); WebCAD.selection.add(e.id); WebCAD.submit('SCALE'); WebCAD.submit('0,0'); WebCAD.submit('2'); }); s = await t.now(); check('both changed: the 3D follows', near(s.vol, 160 * 80 * 20) && s.tag === 'Live', J(s));
  /* saved and opened */
  const json = await t.ev(() => JSON.stringify({ app: 'WebCAD', version: 3, ...WebCAD.doc })); await t.ev((j) => { WebCAD.loadText('b.json', j); }, json); s = await t.now(); check('saved and opened: one solid, and it still follows', s.solids === 1 && near(s.vol, 160 * 80 * 20), J(s)); await t.draw(0, 'CIRCLE', '40,40', '10'); await hidden(t); await t.draw(2, 'LINE', '30,0', '30,20', '', 'LINE', '50,0', '50,20', ''); s = await t.now(); check('a hole is added to it', s.solids === 1 && near(s.vol, 160 * 80 * 20 - PI * 2000), J(s)); await solid(t);
  /* changed by hand: it is the user's */
  await t.ev(() => { WebCAD.selection.clear(); WebCAD.selection.add(Live3D.mine().id); WebCAD.submit('MOVE'); WebCAD.submit('0,0,0'); WebCAD.submit('0,0,100'); }); s = await t.now(); check('a solid that is changed by hand is left alone from then on', s.tag === 'Not live' && s.solids === 1 && !s.id, J(s)); await t.draw(0, 'CIRCLE', '120,40', '5'); s = await t.now(); check('also when the lines change', s.solids === 1 && s.tag === 'Not live'); await t.page.click('.vp-live'); s = await t.now(); check('a click makes a new one that follows, the other one stays', s.solids === 2 && !!s.id, J(s));
  await t.say('LIVE3D:KEEP'); s = await t.now(); check('Keep: the solid is an object of its own', s.solids === 2 && !s.id && s.tag === 'Not live', J(s)); await t.say('LIVE3D:ON'); s = await t.now(); check('and On makes a new one', s.solids === 3 && !!s.id, J(s));
  await t.say('LIVE3D:OFF'); await t.draw(2, 'RECTANG', '0,0', '160,60'); const v = s.vol; s = await t.now(); check('off: nothing changes', s.vol === v && s.tag === '', J(s)); await t.say('LIVE3D:ON'); s = await t.now(); check('on: it follows again', s.vol > v, J(s));
  await t.close();
}
async function plates(b) {
  const t = await open(b); await t.draw(0, 'RECTANG', '0,0', '70,30', 'CIRCLE', '15,15', '5', 'CIRCLE', '50,15', '10', 'CIRCLE', '50,15', '4'); let s = await t.now(); check('one view alone makes nothing', !s.solids && s.need === 'height', J(s));
  await t.say('LIVE3D:THICKNESS', '6'); s = await t.now(); const plate = (70 * 30 - PI * 25 - PI * 100 + PI * 16) * 6; check('with a thickness: a plate with its openings, and what stands in one', near(s.vol, plate), J([s, plate])); await t.say('LIVE3D:THICKNESS', '0'); s = await t.now(); await t.draw(2, 'LINE', '0,0', '0,9', ''); s = await t.now(); check('or a line in Front as long as the part is thick', near(s.vol, plate * 1.5), J([s, plate * 1.5]));
  await t.say('NEW'); await t.page.waitForTimeout(300); s = await t.now(); check('a new drawing begins without a solid', !s.solids && s.tag === '', J(s));
  /* Top: a square in a square; Front: a step. Both a boss and a rib along the depth can be meant only when the Top view allows it */
  await t.draw(0, 'RECTANG', '0,0', '60,60', 'LINE', '20,0', '20,60', '', 'LINE', '40,0', '40,60', ''); await t.draw(2, 'PLINE', '0,0', '60,0', '60,10', '40,10', '40,30', '20,30', '20,10', '0,10', 'C'); s = await t.now(); check('a rib', near(s.vol, 60 * 60 * 10 + 20 * 60 * 20), J(s));
  /* an ordinary drawing in one plane is left alone */
  await t.say('NEW'); await t.page.waitForTimeout(300); await t.ev(() => { View3D.activate(0); for (let i = 0; i < 90; i++) WebCAD.doc.entities.push({ id: 5000 + i, layer: '0', type: 'line', x1: i, y1: 0, x2: i, y2: 50 }); WebCAD.refreshAll(); }); s = await t.now(); check('an ordinary drawing gets no solid and no note', !s.solids && s.tag === '', J(s));
  /* back to one view: no work, no note */
  await t.say('FOURVIEWS'); await t.page.waitForTimeout(400); check('with one view nothing runs', await t.ev(() => !Live3D.working && !document.querySelector('.vp-live')));
  await t.close();
}
/* drawn by hand: every point is a click of the mouse */
async function mouse(b) {
  const t = await open(b), { page, ev } = t; await page.waitForTimeout(500); const at = await ev(() => View3D.split.views.map((v) => [v.rect.left, v.rect.top]));
  const click = async (i, x, y) => { const X = at[i][0] + x, Y = at[i][1] + y; await page.mouse.move(X - 12, Y - 8, { steps: 3 }); await page.mouse.move(X, Y, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.click(X, Y); await page.waitForTimeout(120); };
  const rect = async (i, a, c) => { await click(i, 40, 40); await page.keyboard.type('RECTANG'); await page.keyboard.press('Enter'); await page.waitForTimeout(120); await click(i, ...a); await click(i, ...c); }, sizes = () => ev(() => WebCAD.doc.entities.filter((e) => e.type === 'pline').map((e) => [0, 1].map((k) => { const l = e.pts.map((p) => (k ? p.y : p.x)); return Math.max(...l) - Math.min(...l); })));
  await rect(0, [200, 80], [500, 220]); await rect(2, [200, 230], [500, 150]); let s = await t.now(), z = await sizes(); check('drawn with the mouse: a box', z.length === 2 && near(s.vol, z[0][0] * z[0][1] * z[1][1]) && s.tag === 'Live', J([s, z]));
  await t.say('SELECT', 'LAST', ''); check('Last is the object that was drawn last, not the solid', await ev(() => { const l = [...WebCAD.selection], e = WebCAD.doc.entities.filter((q) => q.type === 'pline').pop(); return l.length === 1 && l[0] === e.id; }), J(await ev(() => [...WebCAD.selection])));
  await t.say('ERASE'); await rect(2, [212, 230], [488, 150]); s = await t.now(); check('a width that differs is told, and no other solid is made up', s.solids === 1 && near(s.vol, z[0][0] * z[0][1] * z[1][1]) && /^Width: Top [\d.]+, Front [\d.]+$/.test(s.tag), J(s));
  await t.close();
}
/* many kinds of parts, each with the volume that is worked out by hand */
async function kinds(b) {
  const t = await open(b); await t.say('LIVE3D:OFF'); const ln = (...p) => p.flatMap((q, i) => (i % 2 ? [q, ''] : ['LINE', q])), Q = Math.SQRT2 - 1, PLANE = { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } }, pl = (pts, bulges, plane) => ({ e: { layer: '0', type: 'pline', closed: true, pts: pts.map(([x, y]) => ({ x, y })), bulges, ...(plane ? { plane } : {}) } }), y8 = '18.330302779823';
  const P = {      // [view, what is typed or put there, 'h' for hidden lines]; 0 Top, 2 Front, 3 Right
    'a stepped shaft': [[[0, ['CIRCLE', '0,0', '20', 'CIRCLE', '0,0', '12']], [2, ['RECTANG', '-20,0', '20,15', 'RECTANG', '-12,15', '12,50']]], PI * (400 * 15 + 144 * 35)],
    'a shaft that lies, with a bore': [[[3, ['CIRCLE', '0,0', '20', 'CIRCLE', '0,0', '12', 'CIRCLE', '0,0', '5']], [2, ['RECTANG', '0,-20', '15,20', 'RECTANG', '15,-12', '50,12']], [2, ln('0,5', '50,5', '0,-5', '50,-5'), 'h']], PI * (400 * 15 + 144 * 35 - 25 * 50)],
    'a cone': [[[0, ['CIRCLE', '0,0', '20', 'CIRCLE', '0,0', '10']], [2, ['PLINE', '-20,0', '20,0', '10,30', '-10,30', 'C']]], PI * 10 * 700],
    'a dome with a blind hole': [[[0, ['CIRCLE', '50,50', '20', 'CIRCLE', '50,50', '6']], [2, pl([[30, 0], [70, 0], [70, 10], [30, 10]], [0, 0, 1, 0], PLANE)], [2, ln('44,0', '44,15', '56,0', '56,15', '44,15', '56,15'), 'h']], PI * 4000 + PI * 16000 / 3 - PI * 540],
    'a round part with a flat': [[[0, ['CIRCLE', '0,0', '20', ...ln('-12,-16', '-12,16')]], [2, ['PLINE', '-20,0', '20,0', '20,30', '-12,30', '-12,20', '-20,20', 'C']]], PI * 12000 - 10 * (400 * Math.acos(0.6) - 192)],
    'a round part with a slot': [[[0, ['CIRCLE', '0,0', '20', ...ln('-8,-' + y8, '-8,' + y8, '8,-' + y8, '8,' + y8)]], [2, ['PLINE', '-20,0', '20,0', '20,30', '8,30', '8,12', '-8,12', '-8,30', '-20,30', 'C']]], PI * 12000 - 18 * (PI * 400 - 2 * (400 * Math.acos(0.4) - 8 * Math.sqrt(336)))],
    'rounded corners': [[[0, pl([[10, 0], [70, 0], [80, 10], [80, 40], [70, 50], [10, 50], [0, 40], [0, 10]], [0, Q, 0, Q, 0, Q, 0, Q])], [2, ['RECTANG', '0,0', '80,12']]], (4000 - (4 - PI) * 100) * 12],
    'a wedge': [[[0, ['RECTANG', '0,0', '60,30']], [2, ['PLINE', '0,0', '60,0', '0,40', 'C']]], 36000],
    'four holes': [[[0, ['RECTANG', '0,0', '100,60', 'CIRCLE', '15,15', '5', 'CIRCLE', '85,15', '5', 'CIRCLE', '15,45', '5', 'CIRCLE', '85,45', '5']], [2, ['RECTANG', '0,0', '100,10']], [2, ln('10,0', '10,10', '20,0', '20,10', '80,0', '80,10', '90,0', '90,10'), 'h']], 60000 - 1000 * PI],
    'a pocket': [[[0, ['RECTANG', '0,0', '100,60', 'RECTANG', '20,15', '80,45']], [2, ['RECTANG', '0,0', '100,30']], [2, ln('20,30', '20,12', '20,12', '80,12', '80,12', '80,30'), 'h']], 180000 - 32400],
    'three views': [[[0, ['RECTANG', '0,0', '90,40']], [0, ln('30,0', '30,40', '60,0', '60,40'), 'h'], [2, ['PLINE', '30,0', '60,0', '60,40', '90,40', '90,60', '0,60', '0,40', '30,40', 'C']], [3, ['RECTANG', '0,0', '40,60', ...ln('0,40', '40,40')]]], 48000 + 72000],
    'a hole from the front': [[[0, ['RECTANG', '0,0', '100,40']], [2, ['RECTANG', '0,0', '100,40', 'CIRCLE', '50,20', '10']], [0, ln('40,0', '40,40', '60,0', '60,40'), 'h']], 160000 - 4000 * PI],
  };
  for (const [name, [steps, vol]] of Object.entries(P)) {
    const r = await t.ev((steps) => { const d = WebCAD.doc; d.entities.length = 0; d.layers = [WebCAD.newLayer('0'), { ...WebCAD.newLayer('Hidden', 8), lt: 'HIDDEN' }]; for (const [i, l, h] of steps) { d.currentLayer = h ? 'Hidden' : '0'; View3D.activate(i); if (l.e) d.entities.push({ ...l.e, id: d.nextId++ }); else for (const x of l) WebCAD.submit(x); } d.currentLayer = '0';
      const p = Live3D.plan(Live3D.read(WebCAD.api.visibleEntities(), { Hidden: 'HIDDEN' }).views, 0); if (p.need || p.differ) return p; const g = Live3D.build(p); let q; do q = g.next(); while (!q.done); return q.value && { vol: Kernel.massProps(q.value.shape).volume, strange: q.value.strange.size }; }, steps); check(name, !!r && near(r.vol, vol) && !r.strange, J([r, vol]));
  }
  await t.close();
}
(async () => { const b = await chromium.launch(); try { await Promise.all([bracket(b), change(b), plates(b), kinds(b), mouse(b)]); } finally { await b.close(); } console.log(fails ? `\n${fails} FAILED` : '\nAll passed.'); process.exit(fails ? 1 : 0); })();
