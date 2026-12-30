// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The productivity module (cadora-ux.js) is live: Smart DIM, Quick Measure, Count palette, Activity
 * Insights, Trace, Start tab, selection cycling and the hover grip menu — without taking over
 * standard names (SC stays SCALE, COUNT stays the command-line count) or the Orientation Cube Home button.
 * Run with: node webcad/tests/browser/cadora-ux.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-3) => Math.abs(a - b) < t;

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2500);
  const ev = (f, a) => page.evaluate(f, a);
  const sub = async (...xs) => { for (const x of xs) { await ev((t) => window.WebCAD.submit(t), x); await page.waitForTimeout(50); } };
  const prompt = () => ev(() => document.getElementById('prompt').textContent);
  const hist = () => ev(() => document.getElementById('cmdHistory').innerText);
  const dims = () => ev(() => window.WebCAD.doc.entities.filter((e) => e.type === 'dim'));
  // Keep the drawing in the middle of the canvas, clear of the command line and the navigation bar.
  const frame = async (cx, cy, scale) => { await ev(([cx, cy, scale]) => { const v = window.WebCAD.view; v.cx = cx; v.cy = cy; v.scale = scale; window.WebCAD.refreshAll(); }, [cx, cy, scale]); await page.waitForTimeout(250); };
  const scr = (x, y) => ev(([x, y]) => { const r = document.getElementById('cv').getBoundingClientRect(); const s = window.WebCAD._int.w2s({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const clickAt = async (x, y) => { const p = await scr(x, y); await page.mouse.move(p.x - 3, p.y - 3); await page.mouse.move(p.x, p.y); await page.waitForTimeout(60); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };

  /* Registration */
  const reg = await ev(() => ({
    defs: ['START', 'SELECTIONCYCLING', 'QUICKMEASURE', 'DIM', 'COUNTLIST', 'ACTIVITYINSIGHTS', 'TRACE', 'TRACECLOSE'].filter((n) => !Commands.defs[n]),
    win: typeof window.CadoraUX === 'object' && typeof window.CadoraUX.drawOverlay === 'function',
    sc: Commands.aliases.SC, qm: Commands.aliases.QM, dimAlias: Commands.aliases.DIM, count: Commands.defs.COUNT && Commands.defs.COUNT[1],
    cycling: window.WebCAD.S.selCycling,
  }));
  check('all module commands are registered', reg.defs.length === 0, reg.defs.join(','));
  check('window.CadoraUX is published for app.js', reg.win);
  check('SC is still SCALE, QM is Quick Measure', reg.sc === 'SCALE' && reg.qm === 'QUICKMEASURE');
  check('DIM is Smart Dimension (no longer an alias of DIMLINEAR)', reg.dimAlias === undefined);
  check('COUNT stays the command-line count; the palette is COUNTLIST', /Count block references/.test(reg.count || ''), reg.count);
  check('selection cycling is off by default', reg.cycling === false);

  /* Smart DIM */
  await sub('LINE', '0,0', '100,0', '');
  await sub('CIRCLE', '170,30', '20');
  await sub('ARC', 'C', '240,30', '260,30', '240,50');
  await sub('PLINE', '0,60', '60,60', '60,100', '');
  await frame(130, 45, 3.2);
  await sub('DIM');
  await clickAt(30, 0); check('DIM: clicking a line asks for the dimension line location', /dimension line location/.test(await prompt()));
  await clickAt(30, -15);
  await clickAt(170, 50); await clickAt(190, 60);          // circle → diameter
  await clickAt(254.142, 44.142); await clickAt(270, 60);  // arc (45°) → radius
  await clickAt(60, 80); await clickAt(75, 80);            // vertical segment of the polyline
  await clickAt(120, 90); await clickAt(150, 90); await clickAt(135, 100); // empty space → two points
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  const d = await dims();
  const lin = d.find((e) => !e.kind && near(e.y1, 0) && near(e.x2, 100));
  check('DIM on a line: horizontal linear dimension of the whole line', !!lin && lin.rot === 0 && near(lin.x1, 0), JSON.stringify(d.map((e) => e.kind || 'lin')));
  check('DIM on a circle: diameter dimension', d.some((e) => e.kind === 'dia' && near(e.r, 20)));
  check('DIM on an arc: radius dimension', d.some((e) => e.kind === 'rad' && near(e.r, 20)));
  check('DIM on a polyline: the picked segment, vertical', d.some((e) => !e.kind && near(e.x1, 60) && near(e.x2, 60) && near(e.rot, Math.PI / 2)));
  check('DIM in empty space: two-point linear dimension', d.some((e) => !e.kind && near(e.x1, 120, 0.05) && near(e.x2, 150, 0.05)));
  check('DIM created 5 dimensions', d.length === 5, String(d.length));

  /* Quick Measure */
  await sub('ERASE', 'ALL', '');
  await sub('RECTANG', '0,0', '100,60');
  await frame(50, 30, 4);
  await sub('QM'); await clickAt(40, 25); await page.waitForTimeout(80); await clickAt(40, 25);
  await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  const h = await hist();
  check('Quick Measure reports the gaps inside a rectangle', /H-span = 100/.test(h) && /V-span = 60/.test(h), (h.match(/Quick Measure:.*/) || [''])[0]);

  /* Count palette, Activity Insights */
  await sub('COUNTLIST'); await page.waitForTimeout(100);
  const pal = await ev(() => ({ open: !document.getElementById('palCount').hidden, text: document.getElementById('countBody').innerText }));
  check('COUNTLIST opens the Count palette with object totals', pal.open && /All Objects \(1\)/i.test(pal.text), pal.text.replace(/\s+/g, ' ').slice(0, 80));
  await sub('ACTIVITYINSIGHTS'); await page.waitForTimeout(100);
  const act = await ev(() => document.getElementById('actList').innerText);
  check('Activity Insights lists the commands that changed the drawing', /RECTANG/.test(act) && /DIM/.test(act));
  check('the activity log is not written into the drawing file', await ev(() => !JSON.stringify(window.WebCAD.doc).includes('activityLog')));
  const nAct = await ev(() => window.WebCAD.doc.activityLog.length);
  await sub('U'); await page.waitForTimeout(100);
  check('undo keeps the activity log', await ev((n) => window.WebCAD.doc.activityLog && window.WebCAD.doc.activityLog.length >= n, nAct));
  await sub('REDO');

  /* Trace */
  await sub('TRACE');
  check('TRACE: draws on layer TRACE with the banner shown', await ev(() => window.WebCAD.doc.currentLayer === 'TRACE' && !document.getElementById('traceBanner').hidden));
  await sub('LINE', '10,10', '20,20', '');
  await page.click('#tracePromote'); await page.waitForTimeout(100);
  check('Promote moves the trace markups to MARKUP and closes Trace', await ev(() => window.WebCAD.doc.entities.some((e) => e.layer === 'MARKUP') && window.WebCAD.doc.currentLayer === '0' && document.getElementById('traceBanner').hidden));

  /* Start tab */
  await sub('START'); await page.waitForTimeout(150);
  check('START opens the Start tab', await ev(() => !document.getElementById('startOverlay').hidden && /Cadora\s+by Parandama Systems/.test(document.getElementById('startOverlay').innerText)));
  await page.click('#stBack'); await page.waitForTimeout(80);
  check('Return to Drawing closes it', await ev(() => document.getElementById('startOverlay').hidden));

  /* Selection cycling */
  await sub('ERASE', 'ALL', '');
  await sub('LINE', '0,0', '100,100', ''); await sub('LINE', '0,100', '100,0', '');
  await frame(50, 50, 4);
  await clickAt(50, 50);
  const off = await ev(() => ({ sel: window.WebCAD.selection.size, popup: getComputedStyle(document.getElementById('selCycle')).display, cmd: window.WebCAD.busy, prompt: document.getElementById('prompt').textContent }));
  check('cycling off: a click on overlapping objects selects directly', off.sel === 1 && off.popup === 'none', JSON.stringify(off));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  check('status bar SC button starts off', await ev(() => !document.getElementById('scBtn').classList.contains('on')));
  await page.click('#scBtn'); await page.waitForTimeout(80);
  check('status bar SC button turns selection cycling on', await ev(() => window.WebCAD.S.selCycling === true && document.getElementById('scBtn').classList.contains('on')));
  await clickAt(50, 50); await page.waitForTimeout(100);
  const cyc = await ev(() => ({ shown: getComputedStyle(document.getElementById('selCycle')).display !== 'none', rows: document.querySelectorAll('#selCycle [data-scid]').length, sel: window.WebCAD.selection.size }));
  check('cycling on: the overlapping objects are listed to choose from', cyc.shown && cyc.rows === 2 && cyc.sel === 0, JSON.stringify(cyc));
  await page.click('#selCycle [data-scid]:nth-of-type(2)'); await page.waitForTimeout(80);
  check('choosing one from the list selects just that object', await ev(() => window.WebCAD.selection.size === 1));
  await sub('SELECTIONCYCLING'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  /* Hover grip menu */
  await sub('ERASE', 'ALL', '');
  await sub('PLINE', '0,0', '100,0', '100,60', '');
  await frame(50, 30, 4);
  await clickAt(50, 30); // empty: nothing
  await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'pline'); window.WebCAD.selection.add(e.id); window.WebCAD.refreshAll(); });
  const g = await scr(100, 0); await page.mouse.move(g.x - 30, g.y - 30); await page.mouse.move(g.x, g.y); await page.waitForTimeout(450);
  const menu = await ev(() => { const m = document.getElementById('gripMenu'); return { shown: m.style.display === 'block', items: [...m.querySelectorAll('.mitem')].map((x) => x.textContent) }; });
  check('hovering a polyline grip shows the grip menu', menu.shown && menu.items.includes('Stretch') && menu.items.includes('Add Vertex') && menu.items.includes('Remove Vertex'), menu.items.join(','));
  if (menu.shown) {
    await page.click('#gripMenu .mitem:has-text("Add Vertex")'); await page.waitForTimeout(100);
    check('Add Vertex adds a point to the polyline', await ev(() => window.WebCAD.doc.entities.find((x) => x.type === 'pline').pts.length === 4));
    await sub('U'); await page.waitForTimeout(80);
    check('undo removes it again', await ev(() => window.WebCAD.doc.entities.find((x) => x.type === 'pline').pts.length === 3));
  }

  /* Orientation Cube Home keeps zooming to extents in 2D */
  await page.keyboard.press('Escape');
  const home = await page.$('#viewcube .vc-home');
  if (home) {
    await home.click(); await page.waitForTimeout(200);
    check('Orientation Cube Home in 2D stays in 2D', await ev(() => !(window.View3D && View3D.active && View3D.active())));
  }

  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
