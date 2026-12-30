// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Forming Studio in the real app, with a stand-in for the solver of the desktop app: what is handed to the solver, what is shown, what is switched off.
 * Run with: node webcad/tests/browser/forming-studio-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.FormingStudio && typeof Commands !== 'undefined' && !!Commands.defs.FORMINGSTUDIO, null, { timeout: 60000 });
  /* what the user sees, in the desktop app too: no mesh, no program from outside, and none is looked for */
  await page.evaluate(() => { window.looked = 0; window.WebCADDesktop = Object.assign(window.WebCADDesktop || {}, { setDirty() {}, backup() {}, discardBackup() {}, feaDetect: async () => { window.looked++; return {}; } }); WebCAD.submit('FORMINGSTUDIO'); });
  await page.waitForSelector('#formingModal'); await page.click('#fsNav button:has-text("3D Preview")'); await page.waitForTimeout(150);
  eq('no mesh and no solver from outside is offered', await page.evaluate(() => { const m = document.querySelector('#formingModal'); return [/mesh|CalculiX|ccx|\.inp/i.test(m.innerText), m.querySelectorAll('#fsRemesh, #fsStroke3D').length, window.looked]; }), [false, 0, 0]);
  eq('the checks of the stage are still there', [await page.locator('#fsMain .fs-checklist > div').count() > 4, await page.locator('#fsFeaStage option').count() > 0], [true, true]);
  if (process.env.SHOT6) await page.locator('#formingModal').screenshot({ path: process.env.SHOT6 });
  await page.click('#fsToStages'); await page.waitForSelector('#ptfModal'); eq('the way to the own solver', await page.locator('#formingModal').count(), 0); await page.evaluate(() => PartToForge.closeModal());
  /* the comparison with programs from outside, for our own checks only */
  await page.evaluate(() => { window.CadoraOutsideSolver = true; });
  await page.evaluate(() => {
    const tool = { found: true, path: '/x', version: '2.21' }; window.sent = []; window.peak = 100; window.until = 1;
    window.WebCADDesktop = Object.assign(window.WebCADDesktop || {}, { setDirty() {}, backup() {}, discardBackup() {}, feaDetect: async () => ({ ccx: tool, gmsh: tool, ready_axisym: true, ready_3d: true, threads: 2 }),
      feaRunCcx: async (id, inp) => { window.sent.push(inp); const n = (inp.match(/NSET=NALL\n([\s\S]*?)\n\*/)[1]).split('\n').map((l) => l.split(',').map(Number)); return { nodes: n.map(([i, x, y]) => ({ id: i, x, y, z: 0, ux: 0, uy: 0, uz: 0, mises: 1, peeq: 0.1 })), max_mises: 500, max_peeq: 1, max_disp: 2, forces: [{ time: window.until, force_kn: window.peak }], last_time: 1, elapsed_ms: 10, log_tail: '', surface: null }; } });
    WebCAD.submit('FORMINGSTUDIO');
  });
  await page.waitForSelector('#formingModal');
  const text = () => page.evaluate(() => document.querySelector('#fsMain').innerText), go = async (t) => { await page.click(`#fsNav button:has-text("${t}")`); await page.waitForTimeout(120); };
  const pick = async (t) => { await go('Start'); await page.click(`#fsMain .fs-card:has-text("${t}")`); await page.waitForTimeout(80); }, stage = async (i) => { await page.selectOption('#fsFeaStage', String(i)); await page.waitForTimeout(80); }, off = (t) => page.isDisabled(`#fsMain button:has-text("${t}")`), sent = () => page.evaluate(() => window.sent.pop().split('\n')[1].match(/(d0|l0|red|mu|strain)=[\d.]+/g).map((t) => +t.split('=')[1]));

  await pick('2-Blow'); await go('3D Preview'); await page.waitForFunction(() => /2\.21/.test(document.querySelector('#fsMain').innerText));
  await stage(0); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(200); eq('stage 1 goes to the solver: d, l, reduction, friction, earlier strain', await sent(), [10, 36, 38, 0.1, 0]);
  eq('solver and formula stand side by side', (await text()).match(/Stage 1: solver .*/)[0], 'Stage 1: solver 100.0 kN, formula 66.6 kN · 50% apart: plan with the higher load');
  await stage(1); eq('the old result is marked when another stage is shown', /Stage 1: solver .* run it again/.test(await text()), true);
  await page.evaluate(() => { window.until = 0.6; }); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(200); eq('stage 2 starts with the size and strain of stage 1', await sent(), [12.7, 22.32, 58, 0.08, 0.478]);
  eq('a solver that stopped early is told', /stopped at 60% of the stroke/.test(await text()), true);
  await page.evaluate(() => { window.until = 1; window.peak = 36.13; }); await page.click('#fsMain button:has-text("Run Self-Test")'); await page.waitForTimeout(200); eq('self-test passes with the right force', /Self-test PASSED/.test(await text()), true);
  await page.evaluate(() => { window.peak = 0.2; }); await page.click('#fsMain button:has-text("Run Self-Test")'); await page.waitForTimeout(200); eq('self-test fails with a wrong force', /Self-test FAILED/.test(await text()), true);
  await page.click('#fsMain button:has-text("Run 3D FEA")'); await page.waitForTimeout(200); eq('3D without solids: says what is missing', /3D FEA: no solid has the role "Workpiece \/ Billet"/.test(await text()), true);

  /* the solver result: values at a place, time steps, a path, the 3D view. The stand-in presses the bar to half its height; stress = 40 x radius */
  await pick('2-Blow'); await go('3D Preview'); await stage(0);
  await page.evaluate(() => { const D = window.WebCADDesktop; window.oldRun = D.feaRunCcx; D.feaRunCcx = async (id, inp) => {
    const r = await window.oldRun(id, inp), at = (n, t) => [n.x * 0.2 * t, -n.y * 0.5 * t, 0, 40 * n.x * t, 0.7 * t], q = inp.match(/\*ELEMENT, ?TYPE=CAX4[^\n]*\n([\s\S]*?)\n\*/i)[1].split('\n').map((l) => l.split(',').map(Number)), row = new Map(r.nodes.map((n, i) => [n.id, i]));
    r.frames = [0.25, 0.5, 0.75, 1].map((time) => ({ time, data: r.nodes.flatMap((n) => at(n, time)) })); r.nodes.forEach((n) => { [n.ux, n.uy, n.uz, n.mises, n.peeq] = at(n, 1); });
    r.surface = { node_ids: r.nodes.map((n) => n.id), indices: q.flatMap(([, a, b, c, d]) => [a, b, c, a, c, d]).map((i) => row.get(i)) }; return r; }; });
  await page.evaluate(() => { window.peak = 100; }); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForSelector('#fsFeaCv'); const cv = page.locator('#fsFeaCv'), state = () => page.evaluate(() => [document.querySelector('#fsFeaPick').textContent, document.querySelector('#fsFeaStepTxt').textContent]);
  /* the part, Ø12 x 18, stands at the bottom of a picture that has room for the first step, 31.5 high */
  const tap = async (r, z) => { await cv.scrollIntoViewIfNeeded(); const c = await cv.boundingBox(), k = 356 / 31.5, x = 16 + 604 / 2 + r * k, y = 26 + 356 - z * k; await page.mouse.click(c.x + 1 + (x * (c.width - 2)) / 720, c.y + 1 + (y * (c.height - 2)) / 400); await page.waitForTimeout(80); };
  await tap(3, 9); const [t1, s1] = await state(); eq('click in the result: the values of that place', [Math.abs(t1.match(/stress ([\d.]+)/)[1] - 100) < 3, /plastic strain 0\.700/.test(t1), s1], [true, true, 'Step 4 of 4 · 100.0 kN']);
  const slide = (id, v) => page.evaluate(([i, x]) => { const e = document.querySelector(i); e.value = x; e.dispatchEvent(new Event('input')); }, [id, String(v)]);
  await slide('#fsFeaStep', 1); eq('time step: the values change with it', [/plastic strain 0\.350/.test((await state())[0]), (await state())[1].slice(0, 11)], [true, 'Step 2 of 4']);
  await page.click('#fsFeaPlay'); await page.waitForFunction(() => /Step 4 of 4/.test(document.querySelector('#fsFeaStepTxt').textContent), null, { timeout: 8000 }); eq('play runs to the last step', (await state())[1].slice(0, 11), 'Step 4 of 4');
  const grey = () => page.evaluate(() => { const c = document.querySelector('#fsFeaCv'), d = c.getContext('2d').getImageData(20, 26, 580, 350).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 71 && d[i + 1] === 85 && d[i + 2] === 105) n++; return n; });
  const g0 = await grey(); await slide('#fsFeaCut', 50); eq('hide below: the inner half turns grey', [g0, (await grey()) > 5000], [0, true]);
  await page.click('#fsMain button:text-is("Path")'); await tap(-8, 9); await tap(8, 9); await page.waitForTimeout(150); eq('path through the part: a chart appears', await page.evaluate(() => { const c = document.querySelector('#fsPathCv'); if (!c) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] > 200) n++; return n > 80; }), true);
  const [vid] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#fsMain button:has-text("Save Video")')]); eq('video', [vid.suggestedFilename(), fs.statSync(await vid.path()).size > 2000], ['cadora-forming.webm', true]);
  await slide('#fsFeaCut', 0); await page.click('#fsMain button:has-text("Show in 3D")'); await page.waitForFunction(() => View3D.hasFeaMesh && View3D.hasFeaMesh(), null, { timeout: 20000 }); await page.waitForTimeout(300); await page.click('#fsMain button:has-text("Probe in 3D")'); await page.waitForTimeout(800);
  await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = 'hidden'; }); const v3 = await page.locator('#cv3d').boundingBox(); await page.mouse.click(v3.x + v3.width / 2, v3.y + v3.height / 2); await page.waitForTimeout(150);
  const tip = await page.evaluate(() => document.querySelector('#fsTip').textContent), num = (k) => +tip.match(new RegExp(k + ' (-?[\\d.]+)'))[1], rad = Math.hypot(num('x'), num(' y')) / 1.2; eq('values in the 3D view fit the place', Math.abs(num('Stress') - 40 * rad) < 1.5, true);
  await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = ''; }); await page.click('#fsMain button:has-text("Clear 3D")'); eq('3D view is clean again', await page.evaluate(() => [View3D.hasFeaMesh(), document.querySelector('#fsTip')]), [false, null]);
  /* the solver gives up half way: the part gets new elements and pressing goes on, unless the user does not want it */
  await page.evaluate(() => { const D = window.WebCADDesktop, run = D.feaRunCcx; window.jobs = 0; D.feaRunCcx = async (...a) => { const r = await run(...a); if (window.jobs++ % 2) return r; r.frames = r.frames.slice(0, 2); r.forces = [{ time: 0.25, force_kn: 40 }, { time: 0.5, force_kn: 60 }]; return r; }; });
  await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(500); const again = await text(); eq('new mesh: second job, told in the log', [await page.evaluate(() => window.jobs), /New mesh 1: the old one was good up to 50% of the stroke/.test(again), /Mesh: 1 time new/.test(again), /stopped at/.test(again)], [2, true, true, false]);
  await page.evaluate(() => { window.jobs = 0; }); await page.click('#fsRemesh'); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(400); eq('switched off: one job, and it says how far it came', [await page.evaluate(() => window.jobs), /stopped at 50% of the stroke/.test(await text())], [1, true]); await page.click('#fsRemesh');
  /* defects and tool life: from this solver result, on three pages, in the drawing; open for a stage that was not solved */
  await page.evaluate(() => { window.jobs = 1; }); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(400);
  const list = (sel) => page.evaluate((q) => [...document.querySelectorAll(`${q} .fs-checklist > div`)].slice(0, 5).map((d) => `${d.querySelector('.fs-badge').textContent} ${d.querySelector('b').textContent.replace(':', '').trim()}`), sel), solvedList = await list('#fsMain');
  eq('page 6: five checks, the edge comes from the solver', [solvedList.length, /^(PASS|WARN) Edge filled$/.test(solvedList[0]), /not a release of the tools/.test(await text())], [5, true, true]);
  await page.click('#fsMain button:has-text("Save Summary")'); const kept = await page.evaluate(() => { const q = WebCAD.doc.formingProject; return [q.feaSummary.length, JSON.stringify(q).length < 6000, /nodes|positions|indices/.test(JSON.stringify(q))]; }); eq('numbers are kept in the drawing, no mesh', kept, [1, true, false]);
  await go('2D'); eq('page 5: the same list', await list('#fsChecks2D'), solvedList);
  await go('Report'); eq('page 7: the same list', await list('#fsMain details'), solvedList); await go('3D Preview');
  await page.evaluate(() => { window.WebCADDesktop.feaRunCcx = window.oldRun; });

  /* three solids of the drawing pressed together: the meshes are made here, everything else is the real way */
  {
    const gmshText = require('../fixtures/gmsh-boxes.js'), solids = { punch: { tag: 1, lo: [-10, -10, 22], hi: [10, 10, 30] }, billet: { tag: 2, lo: [-5, -5, 0], hi: [5, 5, 20] }, die: { tag: 3, lo: [-10, -10, -9], hi: [10, 10, -1] } };
    await page.evaluate(() => { document.querySelector('#formingModal .fs-hd button:last-child').click(); }); await page.evaluate((q) => { for (const { lo, hi } of [q.punch, q.billet, q.die]) for (const t of ['BOX', lo.join(), hi.slice(0, 2).join(), String(hi[2] - lo[2])]) WebCAD.submit(t); }, solids); await page.waitForTimeout(300);
    eq('three solids are drawn', await page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'solid').length), 3);
    await page.evaluate(([m1, m2]) => { const D = window.WebCADDesktop; D.feaMesh3D = async (id, step, geo) => { window.meshed = [/ISO-10303-21/.test(step.slice(0, 40)), (step.match(/MANIFOLD_SOLID_BREP/g) || []).length, geo.map((g) => /Merge "assembly.step"/.test(g))]; return [m1, m2]; };
      D.feaRunCcx = async (id, inp, limit) => { window.sent.push(inp); window.limit = limit; const n = inp.match(/NSET=NALL\n([\s\S]*?)\n\*/)[1].split('\n').map((l) => l.split(',').map(Number)), H = 20, at = ([, x, y, z], t) => [0, 0, -(z * 0.45) * t, 300 + z * t, 0.6 * t];
        const skin = [...inp.matchAll(/\n(\d+), S([1-4])(?=\n)/g)].slice(0, 48), el = new Map(inp.match(/ELSET=EBILLET\n([\s\S]*?)\n\*/)[1].split('\n').map((l) => l.split(',').map(Number)).map((q) => [q[0], q.slice(1)])), F = [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];
        return { nodes: n.map((q) => { const [ux, uy, uz, mises, peeq] = at(q, 1); return { id: q[0], x: q[1], y: q[2], z: q[3], ux, uy, uz, mises, peeq, rf: 0 }; }), frames: [0.5, 1].map((time) => ({ time, data: n.flatMap((q) => at(q, time)) })), surface: { node_ids: n.map((q) => q[0]), indices: skin.flatMap(([, e, k]) => F[k - 1].map((i) => el.get(+e)[i] - 1)) }, forces: [{ time: 1, force_kn: 88 }], elapsed_ms: 1000, last_time: 1, log_tail: '', max_mises: 311, max_peeq: 0.6, max_disp: 9 }; }; },
    [gmshText([solids.billet], 2), gmshText([solids.punch, solids.die], 1)]);
    await page.evaluate(() => { WebCAD.submit('FORMINGSTUDIO'); }); await page.waitForSelector('#formingModal'); await pick('Cold Heading (1'); await go('Dies'); await page.click('#fsMain button:has-text("Import 3D Solids")'); await page.waitForTimeout(150);
    eq('page 3 proposes the roles', await page.evaluate(() => [...document.querySelectorAll('#fsMain select')].map((q) => q.value)), ['Upper Punch', 'Workpiece / Billet', 'Lower Die Insert']);
    await go('3D Preview'); await page.fill('#fsStroke3D', '9'); await page.press('#fsStroke3D', 'Tab'); await page.click('#fsMain button:has-text("Run 3D FEA")'); await page.waitForFunction(() => /3D solved|3D FEA:/.test(document.querySelector('#fsMain').innerText), null, { timeout: 30000 }); const said = await text();
    eq('3D: the solids go to the mesher as STEP', await page.evaluate(() => window.meshed), [true, 3, [true, true]]); eq('3D: gaps are closed and told', [/punch was 2\.00 mm away/.test(said), /die was 1\.00 mm away/.test(said), /force on the punch 88\.0 kN/.test(said)], [true, true, true]);
    eq('3D: stroke and time limit for the solver', await page.evaluate(() => [/NPUNCH, 3, 3, -9\n/.test(window.sent[window.sent.length - 1]), window.limit]), [true, 14400]);
    await page.click('#fsMain button:has-text("Show in 3D")'); await page.waitForFunction(() => View3D.hasFeaMesh(), null, { timeout: 20000 }); await page.click('#fsMain button:has-text("Probe in 3D")'); await page.waitForTimeout(800); await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = 'hidden'; });
    const v = await page.locator('#cv3d').boundingBox(); await page.mouse.click(v.x + v.width / 2, v.y + v.height / 2); await page.waitForTimeout(150); const t = await page.evaluate(() => document.querySelector('#fsTip').textContent), z = +t.match(/z (-?[\d.]+)/)[1]; eq('3D: values on the formed workpiece', Math.abs(+t.match(/Stress ([\d.]+)/)[1] - 300 - z / 0.55) < 0.3, true);
    await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = ''; }); await page.click('#fsMain button:has-text("Clear 3D")'); eq('3D: view clean again', await page.evaluate(() => View3D.hasFeaMesh()), false); await page.evaluate(() => { window.WebCADDesktop.feaRunCcx = window.oldRun; });
  }

  /* springback: two steps, height after unloading */
  await pick('2-Blow'); await go('3D Preview'); await stage(0); await page.evaluate(() => { window.peak = 66; const D = window.WebCADDesktop, run = D.feaRunCcx; D.feaRunCcx = async (...a) => ({ ...(await run(...a)), last_time: 2 }); });
  await page.click('#fsMain button:has-text("Run Springback")'); await page.waitForTimeout(200); eq('springback takes the dies away and tells the height', [await page.evaluate(() => (window.sent.pop().match(/\*MODEL CHANGE/g) || []).length), /height in the dies 22\.320 mm, after springback 36\.000 mm/.test(await text())], [2, true]);
  await page.selectOption('#fsMain select:has(option[value=temp])', 'temp'); await page.waitForTimeout(60); eq('no button for a file that cannot be solved', await page.locator('#fsMain button:has-text("Thermo")').count(), 0);

  /* the material that is clicked is the one that is calculated */
  await pick('Cold Heading (1'); const loadOf = async (name) => { await go('Billet'); await page.click(`#fsMain tbody tr:has-text("${name}")`); await go('Report'); return +(await text()).match(/([\d.]+) kN/)[1]; };
  const L = {}; for (const m of ['1018', '316L', '1100-O', '4140']) L[m] = await loadOf(m); eq('every material has its own load', [L['1018'], new Set(Object.values(L)).size, L['1100-O'] < 40, L['316L'] > 180], [107.6, 4, true, true]);
  eq('report: not confirmed', /not confirmed by a published source/.test(await text()), true); await loadOf('Stainless 304'); eq('report: confirmed material has no such note', /not confirmed/.test(await text()), false);
  await go('Billet'); eq('die steel is not offered for the billet', /H13|Carbide/.test(await text()), false); await page.click('input[placeholder="Search alloy..."]'); await page.keyboard.type('316'); eq('the search box keeps the cursor', [await page.inputValue('input[placeholder="Search alloy..."]'), await page.locator('#fsMain tbody tr').count()], ['316', 1]); await page.fill('input[placeholder="Search alloy..."]', '');
  if (process.env.SHOT) await page.locator('#formingModal').screenshot({ path: process.env.SHOT });

  await pick('Forward Extrusion'); await go('3D Preview'); await stage(0); eq('extrusion is not sent to a model that cannot extrude', [await off('Run 2D FEA'), /cannot extrude/.test(await text())], [true, true]);
  await go('Report'); eq('report: the part with head and shank', /Ø16\.0×34\.0 → Ø16\.0×17\.0 \+ Ø12\.0×30\.2 mm/.test(await text()), true);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#fsMain button:has-text("Export CSV")')]); eq('the CSV arrives', [d.suggestedFilename(), /Peak Die Pressure/.test(fs.readFileSync(await d.path(), 'utf8'))], ['cadora-forming-report.csv', true]);
  await go('Press'); await page.click('.fs-tab:has-text("Stage 1")'); await page.fill('#fsPush', '100'); await page.press('#fsPush', 'Tab'); await page.waitForTimeout(100); eq('length pushed through', /Ø16\.0×34\.0 → Ø12\.0×60\.4 mm/.test(await text()), true);
  await page.click('.fs-tab:has-text("Stage 2")'); eq('the extruded bar is too long for one blow', /RISK/.test(await text()), true);
  await pick('2-Blow'); await go('Press'); await page.click('.fs-tab:has-text("Stage 2")'); const kn = async () => +(await text()).match(/Peak ([\d.]+) kN/)[1], hard = await kn(); await page.check('#fsAnneal'); await page.waitForTimeout(100); eq('annealing lowers the load', [hard, await kn() < hard], [213.1, true]);
  await pick('2-Blow'); await go('Billet'); await page.evaluate(() => { const i = document.querySelectorAll('#fsMain input[type=number]')[1]; i.value = '100'; i.dispatchEvent(new Event('change')); }); await go('Report'); eq('too long for two blows: RISK', /buckling risk/.test(await text()), true);
  for (const t of ['Cold Heading (1', 'Forward Extrusion']) { await pick(t); await go('2D Forming'); await page.waitForTimeout(150); eq(`2D view draws: ${t}`, await page.evaluate(() => { const c = document.querySelector('#fsCanvas2d'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return s.size > 40; }), true); }
  eq('assumed values are called assumed', /Rough guide, assumed values/.test(await text()), true);
  /* own material */
  await pick('2-Blow'); await go('Press'); const before = +(await text()).match(/Peak ([\d.]+) kN/)[1]; await go('Billet'); await page.click('#fsOwn summary'); const say = () => page.textContent('#fsOwnMsg');
  await page.fill('#fsOwn_name', 'Heat 42'); await page.fill('#fsOwn_rm', '682'); await page.click('#fsOwnUse'); eq('own material: something is missing', await say(), 'Enter the uniform elongation or the yield strength as well.');
  await page.fill('#fsOwn_ag', '28.4025'); await page.click('#fsOwnUse'); await page.waitForTimeout(100); eq('own material from a certificate', [/In use: K = 1238\S* MPa, n = 0\.25; tensile strength of this curve 682 MPa/.test(await say()), await page.evaluate(() => document.querySelector('#fsMain tr.on').innerText.split('\t')[0].trim()), /certificate/.test(await page.textContent('#fsMatNote'))], [true, 'Own: Heat 42', true]);
  await go('Press'); eq('the load goes with K', Math.abs(+(await text()).match(/Peak ([\d.]+) kN/)[1] / before - 2) < 0.02, true); await go('Report'); eq('the report names it', /Own: Heat 42/.test(await page.evaluate(() => FormingStudio.reportCSV(FormingStudio.sanitizeProject({ matKey: 'OWN' })))), true);
  await go('Billet'); await page.selectOption('#fsOwnFrom', 'curve'); await page.waitForTimeout(80); await page.setInputFiles('#fsOwnCsv', { name: 'test.csv', mimeType: 'text/csv', buffer: Buffer.from('strain,stress\n' + Array.from({ length: 25 }, (_, i) => { const e = i + 0.5, x = Math.log(1 + e / 100); return `${e},${((900 * x ** 0.3) / (1 + e / 100)).toFixed(2)}`; }).join('\n')) }); await page.waitForTimeout(150);
  await page.click('#fsOwnUse'); await page.waitForTimeout(100); eq('own material from a test curve', (await say()).match(/K = (\d+)\S* MPa, n = (0\.\d\d)/).slice(1).map(Number).map((v, i) => (i ? Math.abs(v - 0.3) <= 0.011 : Math.abs(v - 900) < 12)), [true, true]);
  await page.selectOption('#fsMain select:has(option[value=jc])', 'jc'); await page.waitForTimeout(80); await page.selectOption('#fsMain select:has(option[value=jc])', 'hollomon'); await go('2D Forming'); eq('damage is not made up for it', /damage not known for this material/.test(await text()), true);
  eq('no errors in the page', errs, []);
  await b.close(); console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
})();
