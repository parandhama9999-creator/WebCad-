// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* What the tests of the solid commands share (solid-edges.test.js, sweep.test.js): a page with solids and drawn objects, real mouse moves
 * and clicks at points of the drawing, what is shown before the click, and the exact volume and place of the result. */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const BOX = 240000, PI = Math.PI, J = JSON.stringify, near = (a, b, t = 1) => Math.abs(a - b) < t, boxIs = (b, want, tol = 0.05) => b && want.every((w, i) => near(b[i][0], w[0], tol) && near(b[i][1], w[1], tol));
async function session(b, work) {
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => {
    WebCAD._int.setWorkspace('3d', true); Object.assign(WebCAD.S, { osnap: false, otrack: false, ortho: false, polar: false, snap: false });
    const api = WebCAD.api; let fn = api.preview; Object.defineProperty(api, 'preview', { configurable: true, get: () => fn && ((c) => (window.__pv = fn(c) || [])), set: (f) => { fn = f; if (!f) window.__pv = []; } });
  });
  await page.waitForTimeout(800);
  const settled = () => page.evaluate(async () => { let k = '', t = performance.now(), n = 0; const t0 = t; while (performance.now() - t0 < 20000) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const q = JSON.stringify(View3D.state); if (q !== k) { k = q; t = performance.now(); n = 0; } else n++; if (n > 4 && performance.now() - t > 250) return; } });
  const quiet = () => page.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))); await f(); await f(); await new Promise((r) => setTimeout(r, 150)); await f(); await f(); });
  const t = {
    page, quiet, settled,
    start: async (cmd, ents = [], o = {}) => {
      await page.evaluate(([ents, o]) => {
        WebCAD.cancelCommand(); WebCAD.selection.clear(); const K = Kernel, made = { box: () => K.prim.box(0, 0, 0, 100, 60, 40), two: () => K.prim.box(200, 0, 0, 240, 60, 40), cyl: () => K.prim.cylinder(0, 0, 0, 20, 50),
          slab: () => K.shapeOf({ brep: K.toEnt(K.extrude(K.faceOf({ type: 'pline', closed: true, pts: [[10, 0], [90, 0], [100, 10], [100, 50], [90, 60], [10, 60], [0, 50], [0, 10]].map(([x, y]) => ({ x, y })), bulges: [0, 1, 0, 1, 0, 1, 0, 1].map((k) => k * Math.tan(Math.PI / 8)) }), 20), 'Solid').brep }) };
        WebCAD.doc.ucs = o.ucs || null; WebCAD.doc.entities = [...(o.solids || []).map((k, i) => ({ ...(k === 'box' ? Features.stamp(K.toEnt(made[k](), 'Box'), { op: 'box', x: 0, y: 0, z: 0, L: 100, W: 60, H: 40 }) : K.toEnt(made[k](), 'Solid')), id: i + 1, layer: '0' })), ...ents.map((e, i) => ({ id: 10 + i, layer: '0', ...e }))];
        WebCAD.doc.nextId = 50; document.querySelector('#cmdHistory').textContent = ''; View3D.setStyle(o.flat ? '2D Wireframe' : 'Shaded with edges'); View3D.setView(o.flat ? 'Top' : o.view || 'SW Isometric');
      }, [ents, o]);
      await settled(); await page.evaluate(() => WebCAD.submit('ZE')); await settled(); await page.evaluate((c) => { WebCAD.submit('Z'); WebCAD.submit('0.6x'); WebCAD.submit(c); }, cmd); await settled(); await quiet();
    },
    pick: async (...ids) => { await page.evaluate((ids) => { ids.forEach((i) => WebCAD.selection.add(i)); WebCAD.submit(''); }, ids); await quiet(); },
    at: (p) => page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p),
    hover: async (p) => { const a = await t.at(p); await page.mouse.move(a[0] - 3, a[1] + 1); await page.mouse.move(a[0], a[1]); await quiet(); },
    click: async (p, ctrl) => { if (ctrl) await page.keyboard.down('Control'); if (p) await t.hover(p); await page.mouse.down(); await page.mouse.up(); if (ctrl) await page.keyboard.up('Control'); await quiet(); },
    type: async (...v) => { for (const x of v) { if (x) await page.keyboard.type(x); await page.keyboard.press('Enter'); await page.waitForTimeout(80); } await quiet(); },
    shot: (n) => page.screenshot({ path: path.join(os.tmpdir(), `solid-edges-${n}.png`), clip: { x: 0, y: 230, width: 1220, height: 560 } }),
    prompt: () => page.evaluate(() => (WebCAD._int.req() || {}).prompt || ''), log: () => page.evaluate(() => document.querySelector('#cmdHistory').textContent),
    all: () => page.evaluate(() => WebCAD.doc.entities.map((e) => { if (e.type !== 'solid') return e; const v = Solid3D.world(e).v, b = [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }), s = e.brep ? Kernel.shapeOf(e) : null, m = s && Kernel.massProps(s); return { id: e.id, type: 'solid', surface: !!e.surface, vol: m ? m.volume : 0, area: m ? m.area : 0, ok: !!s && Kernel.isValid(s), box: b, feat: e.feat && e.feat.op }; })),
    shown: () => page.evaluate(() => (window.__pv || []).map((e) => { let v = null; if (e.type === 'solid') v = Solid3D.world(e).v; else if (e.v) v = e.v; return { type: e.type, color: e.color, n: (e.polys || []).length, result: !!e._pvResult, box: v && v.length ? [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }) : null }; })),
  };
  await work(t); await page.close();
}

const HOVER = 0x34d1ff, PICKED = 0xff8c1a, BAD = 0xff5a5a, F = (r, l) => (1 - PI / 4) * r * r * l, F2 = (r) => r ** 3 * (5 / 3 - PI / 2);      // what a rounding of radius r takes off a straight edge; the correction where a closed outline turns
const result = (s) => s.filter((e) => e.result), solids = (s) => s.filter((e) => e.type === 'solid'), lit = (s, c) => s.filter((e) => e.type === 'hl3d' && e.color === c).reduce((n, e) => n + e.n, 0);
/* runs the parts at the same time, each in a page of its own; one alone when it is named on the command line */
async function run(parts) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), only = process.argv[2];
  try { await Promise.all(Object.entries(parts).filter(([k]) => !only || k === only).map(([, f]) => session(b, f))); } catch (e) { check('the test ran to its end', false, e.stack); }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
}
module.exports = { run, check, near, boxIs, J, PI, BOX, HOVER, PICKED, BAD, F, F2, result, solids, lit };
