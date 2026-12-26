// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D view, with real mouse moves: object snaps (incl. intersection / perpendicular / nearest), object snap tracking (one path, two
 * crossing paths, isometric view, Z for solid commands), polar guide, hover and selection highlight (lines and texts, following an
 * edited object, without redrawing the scene), lineweight, linetype and exact colours measured in pixels.
 * Run with: node webcad/tests/browser/view3d-track-highlight.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && /shader|WebGL/i.test(m.text())) errs.push(m.text()); });
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const load = async (d, view = 'Top') => {
    await page.evaluate(([d, v]) => { WebCAD.cancelCommand && WebCAD.cancelCommand(); WebCAD.selection.clear(); WebCAD.loadText('t.json', JSON.stringify({ blocks: {}, currentLayer: '0', nextId: 90, ...d })); WebCAD._int.setWorkspace('3d', true); View3D.setView(v); WebCAD.submit('ZE'); }, [d, view]);
    await page.waitForTimeout(900);
  };
  const scr = (x, y, z = 0) => page.evaluate(([x, y, z]) => { const r = document.getElementById('cv3d').getBoundingClientRect(), s = View3D.toScreen([x, y, z]); return [r.left + s[0], r.top + s[1]]; }, [x, y, z]);
  const go = async (x, y, z = 0, dx = 0, dy = 0) => { const s = await scr(x, y, z); await page.mouse.move(s[0] + dx, s[1] + dy); await page.waitForTimeout(90); };
  // the pause on a snap point that acquires it: wait for the result, not for a fixed time (a busy machine is slower)
  const acquired = (n) => page.waitForFunction((n) => WebCAD._int.tracked().length === n, n, { timeout: 5000 }).catch(() => {});
  const cmd = (...a) => page.evaluate((a) => a.forEach((t) => WebCAD.submit(t)), a);
  const setS = (o) => page.evaluate((o) => Object.assign(WebCAD.S, o), o);
  const L0 = [{ name: '0', color: 7 }];
  const line = (id, x1, y1, x2, y2, o = {}) => ({ id, type: 'line', layer: '0', x1, y1, x2, y2, ...o });
  const last = () => page.evaluate(() => { const e = WebCAD.doc.entities[WebCAD.doc.entities.length - 1]; return { ...e }; });

  /* ---- tracking on the plan ---- */
  await setS({ osnap: true, otrack: true, polar: false, ortho: false, snap: false, grid: false });
  await load({ layers: L0, entities: [line(1, 0, 0, -20, -10), line(2, 40, 30, 60, 45)] });
  await go(0, 0, 0, 2, 2);
  check('no snap marker while no command wants a point', (await page.evaluate(() => View3D.snapHit())) === null);
  await cmd('LINE');
  await go(0, 0, 0, 3, 2); await acquired(1);
  check('resting on an endpoint acquires it for tracking', (await page.evaluate(() => WebCAD._int.tracked().length)) === 1);
  await go(25, 0, 0, 0, 5);
  let t = await page.evaluate(() => View3D.trackHit());
  check('pointer locks to the horizontal path through it', t && t.lines === 1 && near(t.p[1], 0) && Math.abs(t.p[0] - 25) < 1, JSON.stringify(t));
  await go(40, 30, 0, 2, -2); await acquired(2);
  await go(40, 0, 0, 5, 4);
  t = await page.evaluate(() => View3D.trackHit());
  check('two acquired points: locks to the crossing of their paths', t && t.lines === 2 && near(t.p[0], 40) && near(t.p[1], 0), JSON.stringify(t));
  await page.mouse.down(); await page.mouse.up(); await cmd('70,70', '');
  let e = await last();
  check('the click uses the tracked point exactly', e.type === 'line' && near(e.x1, 40) && near(e.y1, 0), JSON.stringify([e.x1, e.y1]));
  check('tracking points are cleared after the pick', (await page.evaluate(() => WebCAD._int.tracked().length)) === 0);
  await setS({ otrack: false }); await cmd('LINE'); await go(0, 0, 0, 3, 2); await page.waitForTimeout(550);
  check('nothing is acquired with OTRACK off', (await page.evaluate(() => WebCAD._int.tracked().length)) === 0);
  await page.evaluate(() => WebCAD.cancelCommand()); await setS({ otrack: true });

  /* ---- isometric view, and Z tracking for a solid command ---- */
  await load({ layers: L0, entities: [line(1, 0, 0, -20, -10), line(2, 40, 30, 60, 45)] }, 'SE Isometric');
  await cmd('LINE'); await go(0, 0, 0, 2, 1); await acquired(1); await go(25, 0, 0, 0, 4);
  t = await page.evaluate(() => View3D.trackHit());
  check('isometric view: locks to the X path in space', t && near(t.p[1], 0) && near(t.p[2], 0) && Math.abs(t.p[0] - 25) < 2, JSON.stringify(t));
  await page.evaluate(() => WebCAD.cancelCommand());
  await cmd('3DPOLY'); await go(0, 0, 0, 2, 1); await acquired(1); await go(0, 0, 22, 4, 0);
  t = await page.evaluate(() => View3D.trackHit());
  check('solid / 3D command: locks to the Z path above the point', t && near(t.p[0], 0) && near(t.p[1], 0) && Math.abs(t.p[2] - 22) < 2, JSON.stringify(t));
  await page.evaluate(() => WebCAD.cancelCommand());

  /* ---- calculated snaps and polar ---- */
  await load({ layers: L0, entities: [line(1, 0, 0, 40, 40), line(2, 0, 30, 60, 10)] });
  await page.evaluate(() => { WebCAD.S.osnapModes = { end: true, int: true, per: true, mid: false, nea: false }; });
  await cmd('LINE'); await go(22.5, 22.5, 0, 3, 3);
  let s = await page.evaluate(() => View3D.snapHit());
  check('intersection snap', s && s[3] === 'int' && near(s[0], 22.5) && near(s[1], 22.5), JSON.stringify(s));
  await cmd('60,60'); await go(40, 16.6667, 0, 0, 0);
  const foot = (() => { const d = [60, -20], k = (60 * 60 + 30 * -20) / (60 * 60 + 400); return [60 * k, 30 - 20 * k]; })();
  await go(foot[0], foot[1], 0, 2, 2); s = await page.evaluate(() => View3D.snapHit());
  check('perpendicular snap', s && s[3] === 'per' && near(s[0], foot[0], 1e-4) && near(s[1], foot[1], 1e-4), JSON.stringify(s) + ' want ' + foot);
  await setS({ polar: true, polarInc: 45, osnap: false }); await go(30, 30, 0, 3, -3);
  const ph = await page.evaluate(() => View3D.polarHit());
  check('polar guide appears at 225 degrees', ph && near(((ph.ang * 180 / Math.PI) + 360) % 360, 225, 1e-6), JSON.stringify(ph));
  await page.evaluate(() => { WebCAD.cancelCommand(); }); await setS({ polar: false, osnap: true });

  /* ---- highlight ---- */
  await load({ layers: [{ name: '0', color: 7 }, { name: 'O', color: 30 }], entities: [line(1, 0, 0, 60, 0, { layer: 'O' }), { id: 2, type: 'text', layer: '0', x: 5, y: 20, h: 6, rot: 0, text: 'LABEL' }, line(3, 0, 40, 60, 40)] });
  const layer = (x, y) => page.evaluate(([x, y]) => { const c = document.getElementById('cv3dov'), q = View3D.toScreen([x, y, 0]), k = c.width / c.clientWidth; const d = c.getContext('2d').getImageData(Math.round(q[0] * k) - 1, Math.round(q[1] * k) - 1, 3, 3).data; let m = 0; for (let i = 4; i < d.length; i += 4) if (d[i + 3] > d[m + 3]) m = i; return [...d.slice(m, m + 4)]; }, [x, y]);      // the strongest of the pixels round it: a line may run between two rows
  await page.evaluate(() => { window.__n = 0; const f = View3D.draw; View3D.draw = function (...a) { window.__n++; return f.apply(this, a); }; });
  await go(10, 0); await page.evaluate(() => { window.__n = 0; });
  await go(12, 0); let px = await layer(45, 0);
  check('hovered line is highlighted in its own colour', px[3] > 200 && px[0] > 240 && Math.abs(px[1] - 127) < 12 && px[2] < 12, JSON.stringify(px));
  await go(12, 21);
  const txt = () => page.evaluate(() => { const el = [...document.querySelectorAll('#dim3dOverlay > *')][0]; return { stroke: el.getAttribute('stroke'), sw: el.getAttribute('stroke-width'), fill: el.getAttribute('fill') }; });
  const hov = await txt(); px = await layer(45, 0);
  check('leaving a line removes its highlight', px[3] === 0, JSON.stringify(px));
  check('hovered text is highlighted', (await page.evaluate(() => View3D.hoverId())) === 2, JSON.stringify(hov));
  check('hovering never redraws the 3D scene', (await page.evaluate(() => window.__n)) === 0, String(await page.evaluate(() => window.__n)));
  await page.evaluate(() => { WebCAD.selection.clear(); WebCAD.selection.add(2); WebCAD.selection.add(3); WebCAD._int.render(); }); await page.waitForTimeout(200);
  const selT = await txt(); check('selected text turns blue', selT.stroke === '#4da3ff' || selT.fill === '#4da3ff', JSON.stringify(selT));
  const shot = async (pts) => { await page.mouse.move(520, 8); await page.waitForTimeout(60); const im = (await page.screenshot()).toString('base64'); const at = []; for (const p of pts) at.push((await scr(p[0], p[1])).map(Math.round));
    return page.evaluate(async ([im, at]) => { const i = new Image(); i.src = 'data:image/png;base64,' + im; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
      return at.map(([X, Y]) => { const d = x.getImageData(X, Y - 12, 1, 25).data; let best = 0, n = 0, col = null; for (let k = 0; k < 25; k++) { const v = Math.max(Math.abs(d[4 * k] - 33), Math.abs(d[4 * k + 1] - 40), Math.abs(d[4 * k + 2] - 48)); if (v > 60) n++; if (v > best) { best = v; col = [d[4 * k], d[4 * k + 1], d[4 * k + 2]]; } } return { n, col }; }); }, [im, at]); };
  let [a] = await shot([[31, 40]]);
  check('selected line is blue and wide', a.col && a.col[2] > 200 && a.n >= 2, JSON.stringify(a));
  await page.evaluate(() => { WebCAD.selection.clear(); WebCAD.selection.add(3); }); await cmd('MOVE', '0,0', '0,-10'); await page.waitForTimeout(300);
  await page.evaluate(() => { if (!WebCAD.selection.size) WebCAD.selection.add(3); WebCAD._int.render(); }); await page.waitForTimeout(250);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const mv = await shot([[31, 40], [31, 30]]);
  check('the highlight follows a moved object', mv[0].n === 0 && mv[1].n >= 2, JSON.stringify(mv));

  /* ---- a command typed while the view is still turning does not leave it tilted; the background is the 2D one ---- */
  await page.evaluate(() => { WebCAD.selection.clear(); View3D.setView('SE Isometric'); }); await page.waitForTimeout(700);
  await page.evaluate(() => { View3D.setView('Top'); ['ZOOM', 'W', '0,-10', '60,60'].forEach((c) => WebCAD.submit(c)); }); await page.waitForTimeout(900);
  const dir = await page.evaluate(() => View3D.state.dir);
  check('view change completes although a command ran meanwhile', dir[2] === 1, JSON.stringify(dir));
  const bg = await page.evaluate(async (im) => { const i = new Image(); i.src = 'data:image/png;base64,' + im; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(i, -300, -500); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); }, (await page.screenshot()).toString('base64'));
  check('3D background is the 2D background colour', bg.join() === '33,40,48', JSON.stringify(bg));

  /* ---- lineweight, linetype, colours ---- */
  await setS({ lwt: true });
  await load({ layers: [{ name: '0', color: 7 }, { name: 'D', color: 3, lt: 'DASHED' }, { name: 'W', color: 30, lw: 1.0 }], entities: [
    line(1, 0, 0, 90, 0), line(2, 0, 10, 90, 10, { lw: 2.0 }), line(3, 0, 20, 90, 20, { layer: 'W' }), line(4, 0, 30, 90, 30, { layer: 'D' }), line(5, 0, 40, 90, 40, { color: 8, lw: 1.0 }), line(6, 0, 50, 90, 50, { layer: 'D', lw: 1.4 }),
    { id: 7, type: 'insert', name: 'LV', layer: '0', x: 100, y: 0, sx: 1, sy: 1, rot: 0, z: 5 }],
    blocks: { LV: { base: { x: 0, y: 0 }, ents: [{ type: 'hatch', layer: '0', pattern: 'SOLID', loops: [[{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }, { x: 0, y: 9 }]] }] } } });
  const w = await shot([[31, 0], [31, 10], [31, 20], [6, 30], [15, 30], [31, 40], [6, 50], [15, 50]]);
  check('ordinary line is 1 px', w[0].n >= 1 && w[0].n <= 2, JSON.stringify(w[0]));
  check('lineweight 2.0 is about 8 px', w[1].n >= 7 && w[1].n <= 9, JSON.stringify(w[1]));
  check('layer lineweight 1.0 is about 4 px', w[2].n >= 3 && w[2].n <= 5, JSON.stringify(w[2]));
  check('orange (a mid tone) is exact', w[2].col[0] === 255 && Math.abs(w[2].col[1] - 127) <= 2 && w[2].col[2] === 0, JSON.stringify(w[2].col));
  check('dashed: drawn in the dash, empty in the gap', w[3].n > 0 && w[4].n === 0, JSON.stringify([w[3], w[4]]));
  check('grey (ACI 8) is exact', w[5].col.every((v) => Math.abs(v - 128) <= 2), JSON.stringify(w[5].col));
  check('dashed and heavy together', w[6].n >= 5 && w[7].n === 0, JSON.stringify([w[6], w[7]]));
  check('a fill inside a raised block does not break the view', (await page.evaluate(() => View3D.sceneStats().fillTriangles)) >= 2);
  await setS({ lwt: false }); await page.evaluate(() => WebCAD._int.render()); await page.waitForTimeout(300);
  const thin = await shot([[31, 10]]); check('lineweight display off: thin again', thin[0].n >= 1 && thin[0].n <= 2, JSON.stringify(thin));
  check('no page or shader errors', errs.length === 0, errs.join(' | ').slice(0, 400));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
