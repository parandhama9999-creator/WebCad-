// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* MATCHPROP browser test: click and window targets are matched at once (no Enter needed),
 * text / dimension / hatch properties follow only between objects of the same kind,
 * Settings switches properties off, locked layers are skipped, one U undoes the command.
 * Run with: node webcad/tests/browser/matchprop.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const doc = {
    layers: [{ name: '0', color: 7 }, { name: 'RED', color: 1 }, { name: 'LOCK', color: 3, locked: true }],
    entities: [
      { id: 1, type: 'line', layer: 'RED', color: 5, lt: 'HIDDEN', lw: 0.5, x1: 0, y1: 0, x2: 10, y2: 0 },
      { id: 2, type: 'line', layer: '0', x1: 0, y1: 20, x2: 10, y2: 20 },
      { id: 3, type: 'circle', layer: '0', cx: 50, cy: 50, r: 3 },
      { id: 4, type: 'circle', layer: '0', cx: 60, cy: 50, r: 3 },
      { id: 5, type: 'line', layer: 'LOCK', x1: 0, y1: 40, x2: 10, y2: 40 },
      { id: 6, type: 'text', layer: '0', x: 0, y: 100, h: 5, text: 'SRC', style: 'Standard', bold: true, font: 'Georgia' },
      { id: 7, type: 'text', layer: '0', x: 0, y: 120, h: 2, text: 'DST', style: 'Standard' },
      { id: 8, type: 'hatch', layer: '0', pattern: 'ANSI37', scale: 3, angle: 0.5, loops: [[{ x: 200, y: 0 }, { x: 210, y: 0 }, { x: 210, y: 10 }, { x: 200, y: 10 }]] },
      { id: 9, type: 'hatch', layer: '0', pattern: 'ANSI31', scale: 1, loops: [[{ x: 220, y: 0 }, { x: 230, y: 0 }, { x: 230, y: 10 }, { x: 220, y: 10 }]] },
    ],
    blocks: {}, currentLayer: '0', nextId: 10,
  };
  await page.evaluate((d) => { window.WebCAD.loadText('mp.json', JSON.stringify(d)); for (const x of ['ZOOM', 'W', '-40,-80', '280,160']) window.WebCAD.submit(x); }, doc);
  await page.waitForTimeout(300);
  const get = (id) => page.evaluate((id) => window.WebCAD.doc.entities.find((e) => e.id === id), id);
  const I = (fn, ...a) => page.evaluate(([fn, a]) => window.WebCAD._int[fn](...a), [fn, a]);
  const run = (...t) => page.evaluate((t) => { for (const x of t) window.WebCAD.submit(x); }, t);
  const pickAt = async (x, y) => { const s = await I('w2s', { x, y }); const r = await page.locator('#cv').boundingBox(); await page.mouse.click(r.x + s.x, r.y + s.y); await page.waitForTimeout(120); };
  const windowSel = async (a, c) => { const r = await page.locator('#cv').boundingBox(); const s1 = await I('w2s', a), s2 = await I('w2s', c); await page.mouse.click(r.x + s1.x, r.y + s1.y); await page.mouse.move(r.x + s2.x, r.y + s2.y, { steps: 3 }); await page.mouse.click(r.x + s2.x, r.y + s2.y); await page.waitForTimeout(150); };   // click-click window (a drag is a lasso)

  await run('MATCHPROP');
  await pickAt(5, 0);                    // source: red layer, colour 5, HIDDEN, 0.5
  await pickAt(5, 20);                   // destination by click: applied at once
  let e2 = await get(2);
  check('click applies at once (no Enter)', e2.layer === 'RED' && e2.color === 5 && e2.lt === 'HIDDEN' && e2.lw === 0.5, JSON.stringify(e2));
  await windowSel({ x: 45, y: 45 }, { x: 65, y: 55 });   // window around both circles
  const [c3, c4] = [await get(3), await get(4)];
  check('window selection matches several objects', c3.layer === 'RED' && c4.layer === 'RED' && c4.lt === 'HIDDEN', JSON.stringify([c3.layer, c4.layer]));
  await pickAt(5, 40);
  check('locked layer is skipped', (await get(5)).layer === 'LOCK');
  await run('');
  await run('U'); await page.waitForTimeout(200);
  check('U undoes only the last match (the window)', (await get(2)).layer === 'RED' && (await get(4)).layer === '0');
  await run('U'); await page.waitForTimeout(200);
  check('next U undoes the first match', (await get(2)).layer === '0');

  // text properties between texts
  await run('MATCHPROP'); await pickAt(2, 101); await pickAt(2, 120.5); await run('');
  const t7 = await get(7);
  check('text: height, bold, font follow', t7.h === 5 && t7.bold === true && t7.font === 'Georgia' && t7.text === 'DST', JSON.stringify(t7));
  // text properties are not pushed onto a line
  await run('MATCHPROP'); await pickAt(2, 101); await pickAt(5, 20); await run('');
  e2 = await get(2);
  check('text properties do not go onto a line', e2.h === undefined && e2.font === undefined, JSON.stringify(e2));
  // hatch
  await run('MATCHPROP'); await pickAt(200, 5); await pickAt(220, 5); await run('');
  const h9 = await get(9);
  check('hatch pattern, scale, angle follow', h9.pattern === 'ANSI37' && h9.scale === 3 && h9.angle === 0.5 && h9.loops[0][0].x === 220, JSON.stringify(h9).slice(0, 160));

  // settings: switch Layer off
  await run('MATCHPROP', 'S'); await page.waitForSelector('.mp-box');
  check('Settings dialog lists 9 properties', (await page.$$('.mp-box input')).length === 9);
  await page.uncheck('.mp-box input[data-k="layer"]'); await page.click('.mp-box .btn.primary');
  await pickAt(5, 0); await pickAt(53, 50); await run('');   // (53,50) is on circle 3; (55,50) would tie with circle 4
  const c3b = await get(3);
  check('with Layer off only the other properties are copied', c3b.layer === '0' && c3b.color === 5 && c3b.lt === 'HIDDEN', JSON.stringify(c3b));
  check('settings are remembered', await page.evaluate(() => window.WebCAD.S.matchProp.layer === false));
  await page.evaluate(() => { const m = window.WebCAD.S.matchProp; for (const k of Object.keys(m)) m[k] = true; });

  // every kind of object in one crossing window gets the general properties
  const doc2 = {
    layers: [{ name: '0', color: 7 }, { name: 'RED', color: 1 }],
    entities: [
      { id: 1, type: 'line', layer: 'RED', color: 3, lt: 'DASHED', lw: 0.7, x1: -30, y1: -30, x2: -20, y2: -30 },
      { id: 2, type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 },
      { id: 3, type: 'circle', layer: '0', cx: 20, cy: 5, r: 3 },
      { id: 4, type: 'arc', layer: '0', cx: 30, cy: 5, r: 3, a1: 0, a2: 2 },
      { id: 5, type: 'pline', layer: '0', pts: [{ x: 40, y: 0 }, { x: 45, y: 5 }, { x: 50, y: 0 }], closed: false },
      { id: 6, type: 'ellipse', layer: '0', cx: 60, cy: 5, ra: 4, rb: 2, rot: 0 },
      { id: 7, type: 'spline', layer: '0', pts: [{ x: 70, y: 0 }, { x: 73, y: 6 }, { x: 77, y: 0 }], closed: false },
      { id: 8, type: 'text', layer: '0', x: 0, y: 20, h: 3, text: 'T', style: 'Standard' },
      { id: 9, type: 'mtext', layer: '0', x: 20, y: 25, h: 3, w: 20, text: 'M', style: 'Standard' },
      { id: 10, type: 'dim', layer: '0', x1: 40, y1: 20, x2: 60, y2: 20, ox: 50, oy: 26, rot: 0, dimstyle: 'Standard' },
      { id: 11, type: 'hatch', layer: '0', pattern: 'ANSI31', scale: 1, loops: [[{ x: 70, y: 18 }, { x: 78, y: 18 }, { x: 78, y: 26 }, { x: 70, y: 26 }]] },
      { id: 12, type: 'point', layer: '0', x: 5, y: 10 },
      { id: 13, type: 'leader', layer: '0', pts: [{ x: 85, y: 0 }, { x: 90, y: 6 }], text: 'L', h: 2.5 },
      { id: 14, type: 'circle', layer: '0', color: 4, cx: 95, cy: 20, r: 2 },
    ],
    blocks: {}, currentLayer: '0', nextId: 20,
  };
  await page.evaluate((d) => { window.WebCAD.loadText('mp2.json', JSON.stringify(d)); for (const x of ['ZOOM', 'W', '-40,-50', '110,60']) window.WebCAD.submit(x); }, doc2);
  await page.waitForTimeout(300);
  await run('MATCHPROP'); await pickAt(-25, -30);
  await windowSel({ x: 105, y: -10 }, { x: -5, y: 35 });   // right to left: crossing window
  await run('');
  const all = await page.evaluate(() => window.WebCAD.doc.entities.filter((e) => e.id !== 1));
  const bad = all.filter((e) => !(e.layer === 'RED' && e.color === 3 && e.lt === 'DASHED' && e.lw === 0.7)).map((e) => e.id + ':' + e.type);
  check('crossing window: every object type gets layer, colour, linetype, lineweight', bad.length === 0, bad.join(' '));

  // dimension overrides follow, the text override does not
  const doc3 = {
    layers: [{ name: '0', color: 7 }], blocks: {}, currentLayer: '0', nextId: 10,
    entities: [
      { id: 1, type: 'dim', layer: '0', x1: 0, y1: 0, x2: 20, y2: 0, ox: 10, oy: 6, rot: 0, dimstyle: 'Standard', h: 5, asz: 4, arrow: 'oblique', dec: 3, prefix: '%%c', suffix: ' mm', tolMode: 'symmetric', tolUpper: 0.1, scale: 2 },
      { id: 2, type: 'dim', layer: '0', x1: 0, y1: 30, x2: 20, y2: 30, ox: 10, oy: 36, rot: 0, dimstyle: 'Standard', text: 'KEEP' },
      { id: 3, type: 'leader', layer: '0', pts: [{ x: 40, y: 0 }, { x: 45, y: 6 }], text: 'A', h: 4, landingDist: 6 },
      { id: 4, type: 'leader', layer: '0', pts: [{ x: 40, y: 30 }, { x: 45, y: 36 }], text: 'B', h: 2.5 },
    ],
  };
  await page.evaluate((d) => { window.WebCAD.loadText('mp3.json', JSON.stringify(d)); for (const x of ['ZOOM', 'W', '-10,-10', '60,50']) window.WebCAD.submit(x); }, doc3);
  await page.waitForTimeout(300);
  await run('MATCHPROP'); await pickAt(5, 6); await pickAt(5, 36); await run('');
  const d2 = await get(2);
  check('dimension overrides follow (height, arrows, decimals, prefix, suffix, tolerance, scale)', d2.h === 5 && d2.asz === 4 && d2.arrow === 'oblique' && d2.dec === 3 && d2.prefix === '%%c' && d2.suffix === ' mm' && d2.tolMode === 'symmetric' && d2.tolUpper === 0.1 && d2.scale === 2, JSON.stringify(d2));
  check('the dimension text override stays', d2.text === 'KEEP');
  await run('MATCHPROP'); await pickAt(42.5, 3); await pickAt(42.5, 33); await run('');
  const l4 = await get(4);
  check('leader text height and landing follow', l4.h === 4 && l4.landingDist === 6 && l4.text === 'B', JSON.stringify(l4));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
