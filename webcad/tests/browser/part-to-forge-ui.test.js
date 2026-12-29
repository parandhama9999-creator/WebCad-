// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PARTTOFORGE in the real app: the drawing of the stations, one undo, the hand-over to the Forming Studio, what the page says.
 * Run with: node webcad/tests/browser/part-to-forge-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.PartToForge && typeof Commands !== 'undefined' && !!Commands.defs.PARTTOFORGE, null, { timeout: 60000 });
  await page.evaluate(() => WebCAD.submit('PARTTOFORGE')); await page.waitForSelector('#ptfModal');
  const text = () => page.evaluate(() => document.querySelector('#ptfBody').innerText), count = () => page.evaluate(() => WebCAD.doc.entities.length);
  eq('the page says that nothing is verified', [/not verified by a solver or a trial/.test(await text()), /WINNER|OPTIMI[SZ]ED/i.test(await text())], [true, false]);
  eq('no die steel in the list of billets', await page.evaluate(() => [...document.querySelectorAll('#ptfBody select')][0].innerText.match(/H13|D2|Carbide/)), null);
  const plan = await page.evaluate(() => { const r = PartToForge.optimizeForging(PartToForge.DEFAULT_PART).best; return { n: r.stages.reduce((m, s) => m + s.segs.length + 2, 0), kN: r.stages.slice(1).map((s) => s.forceKN), w: r.dWire, l: r.lBlank }; });
  await page.click('#ptfBody button:has-text("Draw Stages")'); eq('every cylinder of every station is drawn, with two lines of text', await count(), plan.n);
  eq('the drawn wire has the right size', await page.evaluate(() => { const p = WebCAD.doc.entities.find((e) => e.type === 'pline').pts, x = p.map((q) => q.x), y = p.map((q) => q.y); return [Math.max(...x) - Math.min(...x), +(Math.max(...y) - Math.min(...y)).toFixed(2)]; }), [plan.w, plan.l]);
  eq('and can be seen: every outline has a size', await page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type !== 'text').every((e) => { const q = Ent.bbox(e); return q && q.x2 > q.x1 && q.y2 > q.y1; })), true);
  await page.evaluate(() => WebCAD.submit('U')); await page.waitForTimeout(150); eq('one undo takes all of it back', await count(), 0);
  /* tools: under the drawing, with dimensions, one undo */
  await page.click('#ptfBody button:has-text("Draw Stages")'); const before = await count(); await page.click('#ptfBody button:has-text("Draw Tools")');
  eq('the tools lie below the stages, with dimensions', await page.evaluate((n) => { const a = WebCAD.doc.entities.slice(0, n).map((e) => Ent.bbox(e).y1), t = WebCAD.doc.entities.slice(n), y = t.map((e) => Ent.bbox(e).y2); return [Math.max(...y) < Math.min(...a), t.filter((e) => e.type === 'dim').length > 9, t.filter((e) => e.type === 'pline' && e.layer === 'INSERT').length > 2, t.every((e) => WebCAD.isVisible(e))]; }, before), [true, true, true, true]);
  await page.evaluate(() => WebCAD.submit('U')); await page.waitForTimeout(150); eq('one undo takes the tools back', await count(), before); await page.evaluate(() => WebCAD.submit('U')); await page.waitForTimeout(150);
  /* another wire of the list, and back */
  await page.click('#ptfBody tbody tr:nth-child(2)'); eq('a click takes another wire', [/Chosen wire, not the best score/.test(await text()), await page.evaluate(() => document.querySelector('#ptfBody tbody tr:nth-child(2)').className)], [true, 'on']); await page.click('#ptfBody tbody tr:nth-child(1)'); eq('and back to the best score', /Best score of/.test(await text()), true);
  /* the head pressed: without the desktop app it says so; with a stand-in for the solver it runs, can be cancelled, and an unfinished blow is called so */
  const put = async (label, v) => { const i = page.locator(`#ptfBody label:has-text("${label}") input`).first(); await i.fill(String(v)); await i.dispatchEvent('change'); };
  await page.locator('#ptfBody select').nth(1).selectOption('hex'); await put('Flange cone', 20); await put('Thread', 'M12'); eq('the thread gives the shank', /Shank Ø 10\.79 \(from the thread\)/.test(await text()), true); eq('without the desktop app: a hint', /Needs the desktop app/.test(await text()), true);
  await page.evaluate(() => { window.WebCADDesktop = { feaCancel: async () => { window.stopped = true; }, feaRunCcx: async (id, t) => {
    window.asked = (window.asked || 0) + 1; if (window.hold) await new Promise((r) => setTimeout(r, 60)); const nodes = [], dz = -Number(t.match(/NPUNCH, 3, 3, (\S+)/)[1]), part = window.upTo && window.asked > window.upTo ? 0 : 1, count = t.match(/\*INITIAL CONDITIONS[^\n]*\n([\s\S]*?)\nNPUNCH/)[1].split('\n').length; let on = false, h = 0;
    for (const l of t.split('\n')) { if (l[0] === '*') on = /^\*NODE, /.test(l); else if (on) { const v = l.split(',').map(Number); if (v[0] <= count) { nodes.push(v); h = Math.max(h, v[3]); } } } const k = Math.sqrt(h / (h - dz)) - 1;
    if (!part) throw new Error('no convergence'); return { last_time: 1, forces: [{ time: 1, force_kn: 9, fz_kn: 8 }], nodes: nodes.map(([i, x, y, z]) => ({ id: i, x, y, z, ux: x * k, uy: y * k, uz: (-z * dz) / h, peeq: Math.log(h / (h - dz)), mises: 0 })), log_tail: '' }; } }; });
  const press = async () => { await page.click('#ptfBody button:has-text("Press the head")'); await page.waitForFunction(() => { const q = document.querySelector('#ptfRun'); return !q || !q.textContent; }, null, { timeout: 60000 }); await page.waitForTimeout(100); };
  await page.click('#ptfBody tbody tr:nth-child(1)'); await press(); eq('both blows run to the end and are shown', [/Finish blow: \d+ kN at 95% of the stroke, 96 kN at its end/.test(await text()), /not proven by a trial/.test(await text()), await page.evaluate(() => { const c = document.querySelector('#ptfSim'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 2] > 100) n++; return n > 500; })], [true, true, true]);
  await put('Friction', 0.12); eq('another part: the old result is gone', await page.locator('#ptfSim').count(), 0);
  await page.evaluate(() => { window.upTo = window.asked + 12; }); await press(); eq('a blow that stops is not a result', [/NOT COMPLETE: do not use this load/.test(await text()), /STOPPED at \d+%|stopped at \d+%/.test(await text())], [true, true]);
  await page.evaluate(() => { window.upTo = 0; window.hold = true; }); await page.click('#ptfBody button:has-text("Press the head")'); await page.waitForTimeout(150); await page.click('#ptfBody button:has-text("Cancel")'); await page.waitForFunction(() => /was cancelled/.test(document.querySelector('#ptfBody').innerText), null, { timeout: 20000 }); eq('cancel stops the solver', await page.evaluate(() => window.stopped), true);
  await page.evaluate(() => { delete window.WebCADDesktop; }); await page.locator('#ptfBody select').nth(1).selectOption('round'); await put('Flange cone', 0); await put('Friction', 0.1); await put('Thread', ''); await put('Shank Ø', 12);
  await page.click('#ptfBody button:has-text("Open in FORMINGSTUDIO")'); await page.waitForSelector('#formingModal');
  eq('the studio shows the same loads', await page.evaluate(() => FormingStudio.calcMultiStage(WebCAD.doc.formingProject).stages.map((s) => +s.peakForceKN.toFixed(1))), plan.kN);
  await page.click('#fsNav button:has-text("Billet")'); eq('the shank is held in the die there', await page.evaluate(() => +document.querySelector('#fsHeld').value > 20), true);
  eq('no error in the page', errs, []); await b.close(); console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('STOP', e.message); process.exit(1); });
