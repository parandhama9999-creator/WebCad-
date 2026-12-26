// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Faces of solids in the 3D view with real mouse moves and clicks: SHELL opens the faces that are clicked, EXTRUDE takes faces with Ctrl + click,
 * CYLINDER and the other solids are drawn on the face that is clicked.
 * Run with: node webcad/tests/browser/solid-faces.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const BOX = 240000, PI = Math.PI, near = (a, b, t = 1) => Math.abs(a - b) < t;
async function session(b, work) {
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => {
    WebCAD._int.setWorkspace('3d', true); Object.assign(WebCAD.S, { osnap: false, otrack: false, ortho: false, polar: false, snap: false });
    const api = WebCAD.api; let fn = api.preview; Object.defineProperty(api, 'preview', { configurable: true, get: () => fn && ((c) => (window.__pv = fn(c) || [])), set: (f) => { fn = f; if (!f) window.__pv = []; } });
    window.__log = []; const log = api.log; api.log = (m, k) => { window.__log.push(String(m)); return log(m, k); };
  });
  await page.waitForTimeout(800);
  /* the view stands still (it may be turning or zooming on a slow machine) */
  const settled = () => page.evaluate(async () => { let k = '', t = performance.now(), n = 0; const t0 = t; while (performance.now() - t0 < 20000) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const q = JSON.stringify(View3D.state); if (q !== k) { k = q; t = performance.now(); n = 0; } else n++; if (n > 4 && performance.now() - t > 250) return; } });
  /* the pointer move has been worked off, also where the highlight waits for the pointer to rest */
  const quiet = () => page.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))); await f(); await f(); await new Promise((r) => setTimeout(r, 200)); await f(); await f(); });
  const t = {
    page, quiet,
    start: async (kind, cmd, ents = [], view = 'SW Isometric') => {
      await page.evaluate(([kind, ents, view]) => {
        WebCAD.cancelCommand(); WebCAD.selection.clear(); const K = Kernel, box = () => K.prim.box(0, 0, 0, 100, 60, 40);
        const s = { box, hole: () => box().cut(K.prim.cylinder(50, 30, 0, 10, 40)), wedge: () => K.prim.wedge(0, 0, 0, 100, 60, 40), rod: () => K.prim.cylinder(50, 30, 0, 20, 40), ell: () => box().cut(K.prim.box(50, 30, 0, 100, 60, 40)) }[kind]();
        WebCAD.doc.entities = [{ ...K.toEnt(s, 'Solid'), id: 1, layer: '0' }, ...ents.map((e, i) => ({ id: 10 + i, layer: '0', ...e }))];
        WebCAD.doc.nextId = 50; WebCAD.S.lastHeight = 10; WebCAD.S.lastRadius = undefined; window.__log.length = 0; View3D.setStyle('Shaded with edges'); View3D.setView(view);
      }, [kind, ents, view]);
      await settled(); await page.evaluate(() => WebCAD.submit('ZE')); await settled(); await page.evaluate((c) => WebCAD.submit(c), cmd);
    },
    at: (p) => page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p),
    hover: async (p) => { const a = await t.at(p); await page.mouse.move(a[0] - 3, a[1] + 1); await page.mouse.move(a[0], a[1]); await quiet(); },
    click: async (p, ctrl) => { if (ctrl) await page.keyboard.down('Control'); if (p) await t.hover(p); await page.mouse.down(); await page.mouse.up(); if (ctrl) await page.keyboard.up('Control'); await page.waitForTimeout(150); await quiet(); },
    type: async (v) => { if (v) await page.keyboard.type(v); await page.keyboard.press('Enter'); await page.waitForTimeout(250); },
    shot: (n) => page.screenshot({ path: path.join(os.tmpdir(), `solid-faces-${n}.png`), clip: { x: 0, y: 230, width: 1220, height: 560 } }),
    prompt: () => page.evaluate(() => (WebCAD._int.req() || {}).prompt || ''),
    log: () => page.evaluate(() => window.__log.join(' | ')),
    solids: () => page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => { const v = Solid3D.world(e).v, b = [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }), s = e.brep ? Kernel.shapeOf(e) : null; return { id: e.id, vol: s ? Kernel.massProps(s).volume : CSG3.volume ? CSG3.volume(Solid3D.world(e)) : 0, ok: !!s && Kernel.isValid(s), box: b, name: e.kind || '' }; })),
    shown: () => page.evaluate(() => (window.__pv || []).map((e) => ({ type: e.type, color: e.color, n: (e.polys || []).length, result: !!e._pvResult, box: e.v && e.v.length ? [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < e.v.length; i += 3) { a = Math.min(a, e.v[i]); z = Math.max(z, e.v[i]); } return [a, z]; }) : null }))),
  };
  await work(t); await page.close();
}
const boxIs = (b, want, tol = 0.05) => b && want.every((w, i) => near(b[i][0], w[0], tol) && near(b[i][1], w[1], tol)), J = JSON.stringify;

async function shell(t) {
  const sel = async () => { await t.click([0, 0, 40]); await t.type(''); };
  const one = async (n, want, tol = 1) => { const s = await t.solids(); check(n, s.length === 1 && s[0].ok && near(s[0].vol, want, tol), `${J(s)} want ${want} log ${await t.log()}`); return s[0]; };
  await t.start('box', 'SHELL'); await sel(); check('SHELL asks for the faces to open', /faces to open/.test(await t.prompt()), await t.prompt());
  await t.hover([50, 30, 40]); let s = await t.shown(); check('SHELL lights the face under the pointer with its boundary', s.some((e) => e.type === 'tint3d' && near(e.box[2][0], 40, 0.01)) && s.some((e) => e.type === 'hl3d' && e.n === 1), J(s));
  await t.click(); await t.hover([50, 0, 20]); s = await t.shown(); await t.shot('shell-pick'); check('a chosen face stays lit in another colour', s.some((e) => e.type === 'tint3d' && e.color === 0xff8c1a) && s.some((e) => e.type === 'tint3d' && e.color === 0x34d1ff && near(e.box[1][1], 0, 0.01)), J(s));
  await t.type(''); await t.page.keyboard.type('5'); await t.page.waitForTimeout(700); await t.quiet(); s = await t.shown(); await t.shot('shell-preview'); check('SHELL shows the result while the thickness is typed', s.some((e) => e.result), J(s));
  await t.type(''); await one('top face open, wall 5', BOX - 90 * 50 * 35);
  await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(150); await one('one undo brings the solid back', BOX);
  await t.start('box', 'SHELL'); await sel(); await t.click([50, 0, 20]); await t.type(''); await t.type('5'); await one('front face open', BOX - 90 * 55 * 30);
  await t.start('box', 'SHELL'); await sel(); await t.click([50, 30, 40]); await t.click([50, 0, 20]); await t.type(''); await t.type('5'); await one('two faces open', BOX - 90 * 55 * 35);
  await t.start('box', 'SHELL'); await sel(); await t.click([50, 30, 40]); await t.click([50, 30, 40]); await t.click([50, 0, 20]); await t.type('U'); await t.type(''); await t.type('5'); await one('a second click and Undo leave faces out; none open: closed all round', BOX - 90 * 50 * 30);
  await t.start('box', 'SHELL'); await sel(); await t.type('T'); await t.type('B'); await t.type(''); await t.type('5'); await one('Top and Bottom as words', BOX - 90 * 50 * 40);
  await t.start('box', 'SHELL'); await sel(); await t.type('50,30,40'); await t.type(''); await t.type('5'); await one('a typed point on a face', BOX - 90 * 50 * 35);
  await t.start('box', 'SHELL'); await sel(); await t.click([50, 30, 40]); await t.type(''); await t.type('35'); s = await t.log(); check('a wall that is too thick is refused and asked again', /too thick/.test(s) && /thickness/.test(await t.prompt()), s);
  await one('the solid is untouched meanwhile', BOX); await t.type('-5'); await one('negative: walls outside', 110 * 70 * 45 - BOX);
  await t.start('hole', 'SHELL'); await sel(); await t.click([15, 10, 40]); await t.type(''); await t.type('3'); await one('a block with a hole keeps a wall round the hole', BOX - PI * 4000 - (94 * 54 - PI * 169) * 37, 5);
  await t.start('ell', 'SHELL'); await sel(); await t.click([20, 15, 40]); await t.type(''); await t.type('5'); await one('an L-shaped block has sharp inner corners', 180000 - (90 * 20 + 40 * 30) * 35);
  await t.start('rod', 'SHELL'); await t.click([50, 10, 40]); await t.type(''); await t.click([50, 30, 40]); await t.type(''); await t.type('2'); await one('a rod becomes a cup', PI * (400 * 40 - 324 * 38), 3);
}
async function extrude(t) {
  await t.start('box', 'EXTRUDE'); await t.click([50, 30, 40], true); let s = await t.shown();
  check('EXTRUDE: Ctrl + click takes the face, not the solid', s.some((e) => e.type === 'tint3d' && e.color === 0xff8c1a) && (await t.page.evaluate(() => WebCAD.selection.size)) === 0, J(s));
  await t.type(''); await t.hover([50, 30, 60]); s = await t.shown(); await t.shot('extrude-face'); check('the new body is shown while the height is given', s.some((e) => e.type === 'tint3d' && near(e.box[2][0], 40, 0.01) && near(e.box[2][1], 60, 0.5)), J(s));
  await t.click(); s = await t.solids(); check('a new solid grows out of the face, the first one stays', s.length === 2 && near(s[0].vol, BOX) && s[1].ok && boxIs(s[1].box, [[0, 100], [0, 60], [40, 60]], 0.5), J(s));
  await t.start('box', 'EXTRUDE'); await t.click([50, 0, 20], true); await t.type(''); await t.type('15'); s = await t.solids(); check('a side face goes straight out', s.length === 2 && boxIs(s[1].box, [[0, 100], [-15, 0], [0, 40]]), J(s));
  await t.start('hole', 'EXTRUDE'); await t.click([15, 10, 40], true); await t.type(''); await t.type('10'); s = await t.solids(); check('holes in the face stay holes', s.length === 2 && s[1].ok && near(s[1].vol, (6000 - PI * 100) * 10, 2), J(s));
  await t.start('wedge', 'EXTRUDE'); await t.click([50, 30, 20], true); await t.type(''); await t.type('10'); s = await t.solids(); check('a sloping face goes out square to itself', s.length === 2 && near(s[1].vol, 60 * Math.hypot(100, 40) * 10), J(s));
  await t.start('box', 'EXTRUDE'); await t.click([50, 30, 40], true); await t.type(''); await t.type('T'); await t.type('10'); await t.type('10'); s = await t.solids(); check('with a taper angle', s.length === 2 && boxIs(s[1].box, [[0, 100], [0, 60], [40, 50]]), J(s));
  await t.start('box', 'EXTRUDE'); await t.click([50, 30, 40], true); await t.type(''); await t.type('D'); await t.type('0,0,0'); await t.type('20,0,30'); s = await t.solids(); check('along a direction', s.length === 2 && s[1].ok && near(s[1].vol, 6000 * 30) && boxIs(s[1].box, [[0, 120], [0, 60], [40, 70]]), J(s));
  await t.start('box', 'EXTRUDE', [{ type: 'circle', cx: -40, cy: 30, r: 10 }]); await t.click([-50, 30, 0]); await t.click([50, 30, 40], true); await t.click([50, 0, 20], true); await t.click([50, 0, 20], true); await t.type(''); await t.type('5'); s = await t.solids();
  check('a drawn circle and a face together; a second Ctrl + click leaves a face out', s.length === 3 && s.some((e) => near(e.vol, PI * 500)) && s.some((e) => near(e.vol, 30000)), J(s));
  await t.start('rod', 'EXTRUDE'); const side = [50 - 20 * Math.SQRT1_2, 30 - 20 * Math.SQRT1_2, 20]; await t.click(side, true); s = await t.log(); check('a curved face is refused with a reason', /Only flat faces/.test(s), s);
}
async function primitives(t) {
  const second = async (n, f) => { const s = await t.solids(); check(n, s.length === 2 && near(s[0].vol, BOX) && s[1].ok && f(s[1]), `${J(s)} ${await t.prompt()}`); };
  await t.start('box', 'CYLINDER'); await t.hover([50, 0, 20]); let s = await t.shown(); check('CYLINDER lights the face the base would lie on', s.some((e) => e.type === 'tint3d' && near(e.box[1][1], 0, 0.01)) && s.some((e) => e.type === 'hl3d'), J(s));
  await t.click(); await t.click([58, 0, 20]); await t.hover([50, -20, 20]); await t.shot('cylinder-side'); await t.click(); await second('CYLINDER on a side face goes straight out of it', (e) => boxIs(e.box, [[42, 58], [-20, 0], [12, 28]], 0.4) && near(e.vol, PI * 64 * 20, 60));
  await t.start('box', 'CYLINDER'); await t.click([0, 30, 20]); await t.type('8'); await t.type('15'); await second('typed radius and height on the left face', (e) => boxIs(e.box, [[-15, 0], [22, 38], [12, 28]], 0.4));
  await t.start('box', 'CYLINDER'); await t.click([0, 30, 20]); await t.type('8'); await t.type('-15'); await second('a negative height goes into the solid', (e) => boxIs(e.box, [[0, 15], [22, 38], [12, 28]], 0.4));
  await t.start('box', 'CYLINDER'); await t.click([90, 30, 40]); await t.click([110, 30, 40]); await t.type('10'); await second('on the top face the radius point may lie beyond its edge', (e) => near(e.vol, PI * 4000, 80) && near(e.box[2][0], 40, 0.01));
  await t.start('wedge', 'CYLINDER'); await t.click([50, 30, 20]); await t.type('8'); await t.type('20'); s = await t.solids(); check('on a sloping face it stands square to the face', s.length === 2 && near(s[1].vol, PI * 64 * 20, 1) && s[1].box[0][1] - s[1].box[0][0] > 20 && s[1].box[2][1] - s[1].box[2][0] > 20, J(s));
  await t.start('box', 'BOX'); await t.click([20, 0, 10]); await t.click([60, 0, 30]); await t.type('12'); await second('BOX on a side face', (e) => boxIs(e.box, [[20, 60], [-12, 0], [10, 30]], 0.4));
  await t.start('box', 'BOX'); await t.click([20, 0, 10]); await t.type('@30,20'); await t.type('12'); await second('BOX with a relative corner measured along the face', (e) => near(e.vol, 7200, 1) && near(e.box[1][0], -12, 0.05) && near(e.box[0][1] - e.box[0][0], 30, 0.05) && near(e.box[2][1] - e.box[2][0], 20, 0.05));
  await t.start('box', 'CONE'); await t.click([50, 0, 20]); await t.type('8'); await t.type('15'); await second('CONE', (e) => boxIs(e.box, [[42, 58], [-15, 0], [12, 28]], 0.4));
  await t.start('box', 'PYRAMID'); await t.click([50, 0, 20]); await t.type('8'); await t.type('15'); await second('PYRAMID', (e) => near(e.box[1][0], -15, 0.05) && near(e.box[1][1], 0, 0.05));
  await t.start('box', 'WEDGE'); await t.click([20, 0, 10]); await t.click([60, 0, 30]); await t.type('12'); await second('WEDGE', (e) => boxIs(e.box, [[20, 60], [-12, 0], [10, 30]], 0.4));
  await t.start('box', 'TORUS'); await t.click([50, 0, 20]); await t.type('10'); await t.type('3'); await second('TORUS', (e) => boxIs(e.box, [[37, 63], [-3, 3], [7, 33]], 0.4));
  await t.page.evaluate(() => { WebCAD.S.osnap = true; }); await t.start('box', 'CYLINDER'); await t.click([50, 0, 39.3]); await t.type('8'); await t.type('15'); await second('with object snap the middle of an edge of the face is taken', (e) => boxIs(e.box, [[42, 58], [-15, 0], [32, 48]], 0.1)); await t.page.evaluate(() => { WebCAD.S.osnap = false; });
  await t.page.evaluate(() => View3D.setPersp(true)); await t.start('box', 'CYLINDER'); await t.click([50, 0, 20]); await t.click([58, 0, 20]); await t.type('20'); await second('in a perspective view', (e) => boxIs(e.box, [[42, 58], [-20, 0], [12, 28]], 0.5)); await t.page.evaluate(() => View3D.setPersp(false));
  await t.start('rod', 'CYLINDER'); await t.click([50, 30, 40]); await t.type('5'); await t.type('10'); s = await t.solids(); check('on the round end of a rod', s.length === 2 && boxIs(s[1].box, [[45, 55], [25, 35], [40, 50]], 0.4), J(s));
  await t.start('box', 'CYLINDER'); await t.type('50,30,40'); await t.type('5'); await t.type('10'); await second('typed coordinates stay in the usual directions', (e) => boxIs(e.box, [[45, 55], [25, 35], [40, 50]], 0.4));
  await t.page.evaluate(() => WebCAD.submit('DYNAMICUCS')); await t.start('box', 'CYLINDER'); await t.click([50, 0, 20]); await t.type('8'); await t.type('15'); await second('with Dynamic UCS off the cylinder stands upright', (e) => boxIs(e.box, [[42, 58], [-8, 8], [20, 35]], 0.4)); await t.page.evaluate(() => WebCAD.submit('DYNAMICUCS'));
  check('DYNAMICUCS turns it on again', await t.page.evaluate(() => WebCAD.S.dynamicUcs === true)); await t.page.evaluate(() => { WebCAD.S.dynamicUcs = undefined; });
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const only = process.argv[2], parts = { shell, extrude, primitives };
  await Promise.all(Object.entries(parts).filter(([k]) => !only || k === only).map(([k, f]) => session(b, f).catch((e) => check(`${k} runs to the end`, false, e.message.slice(0, 400)))));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
