// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D view: moving the mouse with no command running must not redraw the whole WebGL scene or rebuild the
 * dimension-text overlay (that made the pointer crawl on slow graphics). A running command still redraws.
 * Run with: node webcad/tests/browser/cursor-3d-fast.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const ents = [];
    for (let i = 0; i < 30; i++) ents.push({ id: i + 1, type: 'line', layer: '0', x1: i * 10, y1: 0, x2: i * 10 + 8, y2: 30 }, { id: 100 + i, type: 'text', layer: '0', x: i * 10, y: 40, h: 3, rot: 0, text: 'T' + i, align: 'left', style: 'Standard' });
    ents.push({ id: 500, type: 'dim', kind: 'linear', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: -15, rot: 0 });
    WebCAD.loadText('a.json', JSON.stringify({ entities: ents, layers: [{ name: '0', color: 7 }], blocks: {}, units: 'mm' }));
    WebCAD.submit('ZE'); WebCAD._int.setWorkspace('3d', true);
  });
  await page.waitForTimeout(3000);
  const moves = (n) => page.evaluate(async (n) => {
    const cv = document.getElementById('cv3d'), rc = cv.getBoundingClientRect();
    for (let i = 0; i < n; i++) { cv.dispatchEvent(new PointerEvent('pointermove', { clientX: rc.left + 200 + i * 5, clientY: rc.top + 500 + (i % 3), bubbles: true })); await new Promise((r) => requestAnimationFrame(r)); }
  }, n);
  await page.evaluate(() => { window.__renders = 0; const o = View3D.draw; View3D.draw = function (...a) { window.__renders++; return o.apply(this, a); }; });
  await page.evaluate(() => { window.__renders = 0; WebCAD._int.render(); });
  await page.waitForTimeout(400);
  check('spy sees a forced redraw', (await page.evaluate(() => window.__renders)) >= 1);
  await moves(3); await page.waitForTimeout(300);
  const ov0 = await page.evaluate(() => { const s = document.getElementById('dim3dOverlay'); return { n: s ? s.childNodes.length : -1, first: s && s.firstChild ? 1 : 0 }; });
  await page.evaluate(() => { window.__renders = 0; window.__first = document.getElementById('dim3dOverlay').firstChild; });
  await moves(30); await page.waitForTimeout(200);
  const idle = await page.evaluate(() => ({ renders: window.__renders, same: document.getElementById('dim3dOverlay').firstChild === window.__first }));
  check('overlay has dimension text to protect', ov0.n > 0, JSON.stringify(ov0));
  check('plain mouse moves do not redraw the WebGL scene', idle.renders <= 2, 'renders=' + idle.renders);
  check('plain mouse moves keep the dimension-text overlay', idle.same);
  // a running command: the rubber band is drawn on its own layer, the scene is not redrawn on every move
  await page.evaluate(() => { WebCAD.submit('LINE'); WebCAD.submit('0,0,0'); });
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__renders = 0; });
  await moves(20); await page.waitForTimeout(200);
  const cmd = await page.evaluate(() => {
    const pv = document.getElementById('cv3dov'), g = document.createElement('canvas'); g.width = pv.width; g.height = pv.height;   // line previews are on the cursor canvas
    const x = g.getContext('2d'); x.drawImage(pv, 0, 0);
    const d = x.getImageData(0, 0, g.width, g.height).data; let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) lit++;
    return { renders: window.__renders, lit };
  });
  check('rubber band is drawn on the light cursor layer', cmd.lit > 400, JSON.stringify(cmd));
  check('command mouse moves do not redraw the whole scene', cmd.renders <= 3, 'renders=' + cmd.renders);
  // finishing the command clears the rubber band
  await page.evaluate(() => { WebCAD.submit('3,3,0'); WebCAD.submit(''); });
  await page.waitForTimeout(500);
  const gone = await page.evaluate(() => { const pv = document.getElementById('cv3dpv'), g = document.createElement('canvas'); g.width = pv.width; g.height = pv.height; const x = g.getContext('2d'); x.drawImage(pv, 0, 0); const d = x.getImageData(0, 0, g.width, g.height).data; let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) lit++; return lit; });
  check('preview layer is empty after the command ends', gone < 5, 'lit=' + gone);
  // orbit, pan and zoom: nothing disappears while the view moves (texts used to be hidden and every second line left out); the labels
  // travel with the drawing and are laid out afresh only when the view stops
  const lab = () => page.evaluate(() => { const svg = document.getElementById('dim3dOverlay'), el = [...svg.querySelectorAll('text, path')].find((e) => e.textContent === 'T3' || e.textContent) || svg.firstChild, r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, n: svg.childNodes.length, seen: getComputedStyle(svg).visibility !== 'hidden', busy: View3D.interacting, segs: View3D.sceneStats().drawn }; });
  const drag = async (shift) => {
    await page.evaluate(() => { window.__first = document.getElementById('dim3dOverlay').firstChild; });
    const before = await lab();
    const during = await page.evaluate(async (shift) => {
      const cv = document.getElementById('cv3d'), rc = cv.getBoundingClientRect(), svg = document.getElementById('dim3dOverlay');
      const o = (t, x, y, down) => cv.dispatchEvent(new PointerEvent(t, { clientX: rc.left + x, clientY: rc.top + y, bubbles: true, button: t === 'pointermove' ? -1 : 1, buttons: down ? 4 : 0, shiftKey: shift, pointerId: 1 }));
      window.__drag = o; o('pointerdown', 400, 400, true);
      for (let i = 1; i <= 8; i++) { o('pointermove', 400 + i * 10, 400 + i * 3, true); await new Promise((r) => requestAnimationFrame(r)); }
      return { same: svg.firstChild === window.__first };
    }, shift);
    Object.assign(during, await lab());
    await page.evaluate(() => window.__drag('pointerup', 480, 424, false)); await page.waitForTimeout(600);
    return { before, during, after: await lab() };
  };
  const pan = await drag(false);
  check('texts stay visible while panning', pan.during.busy && pan.during.seen && pan.during.n === pan.before.n, JSON.stringify(pan.during));
  check('they travel with the drawing', Math.abs(pan.during.x - pan.before.x - 80) < 1 && Math.abs(pan.during.y - pan.before.y - 24) < 1, JSON.stringify([pan.before, pan.during]));
  check('no jump when the view stops', !pan.after.busy && Math.abs(pan.after.x - pan.during.x) < 1.5 && Math.abs(pan.after.y - pan.during.y) < 1.5 && Math.abs(pan.after.w - pan.during.w) < 1.5, JSON.stringify([pan.during, pan.after]));
  check('the labels are not rebuilt on every frame', pan.during.same);
  check('all lines are drawn while the view moves', pan.during.segs === pan.before.segs && pan.before.segs > 0, JSON.stringify([pan.before.segs, pan.during.segs]));
  const orb = await drag(true);
  check('texts stay visible while orbiting', orb.during.busy && orb.during.seen && orb.during.n > 0, JSON.stringify(orb.during));
  const zo = await page.evaluate(async () => {
    const cv = document.getElementById('cv3d'), rc = cv.getBoundingClientRect(), svg = document.getElementById('dim3dOverlay'), el = svg.firstChild, box = () => { const r = el.getBoundingClientRect(); return r.width * r.height; }, a = box();
    for (let i = 0; i < 4; i++) { cv.dispatchEvent(new WheelEvent('wheel', { clientX: rc.left + 500, clientY: rc.top + 300, deltaY: -80, bubbles: true, cancelable: true })); await new Promise((r) => requestAnimationFrame(r)); }
    const out = { grow: box() / a, seen: getComputedStyle(svg).visibility !== 'hidden', busy: View3D.interacting }; await new Promise((r) => setTimeout(r, 500)); return out;
  });
  check('texts stay and grow with the drawing while zooming', zo.busy && zo.seen && zo.grow > 1.3, JSON.stringify(zo));
  // zoom: thirty wheel notches in and out rebuild the grid only a few times, not on every notch
  const zoom = await page.evaluate(async () => {
    const cv = document.getElementById('cv3d'), rc = cv.getBoundingClientRect(), g0 = View3D.gridBuilds;
    for (let i = 0; i < 30; i++) { cv.dispatchEvent(new WheelEvent('wheel', { clientX: rc.left + 500, clientY: rc.top + 300, deltaY: i % 2 ? -50 : 50, bubbles: true, cancelable: true })); await new Promise((r) => requestAnimationFrame(r)); }
    await new Promise((r) => setTimeout(r, 500));
    return { builds: View3D.gridBuilds - g0, interacting: View3D.interacting };
  });
  check('grid is not rebuilt on every wheel notch', zoom.builds <= 3 && !zoom.interacting, JSON.stringify(zoom));
  // the cursor layer follows the mouse
  const cur = await page.evaluate(() => { const o = document.getElementById('cv3dov'); return !!o && !o.hidden; });
  check('cursor layer visible', cur);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  process.exit(fails ? 1 : 0);
})();
