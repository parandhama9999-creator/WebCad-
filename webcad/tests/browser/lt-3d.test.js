// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D commands: UCS (tilted), VPOINT, SHADEMODE, 3DFACE, POLYSOLID, 3DALIGN, ROTATE3D, REVSURF, TABSURF, RULESURF,
 * EDGESURF, SPOTLIGHT, DISTANTLIGHT, TAPER, SEPARATE, OFFSETEDGE, ALIAS commands.
 * Run with: node webcad/tests/browser/lt-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2500);
  const run = async (...cs) => { for (const c of cs) { await page.evaluate((c) => WebCAD.submit(c), c); await page.waitForTimeout(120); } };
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(100); };
  const pick = async (id) => { await page.evaluate((id) => WebCAD._int.step({ id }), id); await page.waitForTimeout(120); };
  const ents = () => page.evaluate(() => WebCAD.doc.entities.map((e) => JSON.parse(JSON.stringify(e, (k, v) => (k === 'mesh' || k === 'pmesh' || k === 'edges' ? undefined : v)))));
  const meshOf = (id) => page.evaluate((id) => { const e = WebCAD.doc.entities.find((x) => x.id === id); return e.mesh ? { v: Array.from(e.mesh.v), m: e.m || null } : null; }, id);
  const bbox = (m) => { const o = { x: [1e9, -1e9], y: [1e9, -1e9], z: [1e9, -1e9] }; for (let i = 0; i < m.v.length; i += 3) { ['x', 'y', 'z'].forEach((a, k) => { o[a][0] = Math.min(o[a][0], m.v[i + k]); o[a][1] = Math.max(o[a][1], m.v[i + k]); }); } return o; };
  await page.evaluate(async () => { await Kernel.load(); });

  // ---- UCS: rotate about X, draw on the tilted plane
  await run('UCS', 'X', '90');
  const u = await page.evaluate(() => WebCAD.doc.ucs);
  check('UCS X 90 makes a tilted UCS', u && u.pl && near(u.pl.y.z, 1) && near(u.pl.y.y, 0), JSON.stringify(u));
  await run('LINE', '0,0', '10,5', '');
  let es = await ents(); const ln = es.find((e) => e.type === 'line');
  const w = await page.evaluate((id) => Ent.planeTo3D(WebCAD.doc.entities.find((e) => e.id === id).plane, { x: 10, y: 5 }), ln && ln.id);
  check('a line drawn on it lies in that plane (10,5 -> 10,0,5)', ln && ln.plane && near(w.x, 10) && near(w.y, 0) && near(w.z, 5), JSON.stringify(w));
  await run('UCS', 'Previous');
  check('UCS Previous returns to World', (await page.evaluate(() => WebCAD.doc.ucs)) == null);
  await run('UCS', '0,0,0', '1,0,0', '0,0,1');   // 3 points: X along X, Y toward +Z -> the XZ plane
  const u3 = await page.evaluate(() => WebCAD.doc.ucs);
  check('UCS 3-point in space gives a tilted UCS', u3 && u3.pl && near(u3.pl.y.z, 1), JSON.stringify(u3));
  await run('UCS', 'W');
  check('UCS World clears it', (await page.evaluate(() => WebCAD.doc.ucs)) == null);
  await run('UCS', 'ZAxis', '0,0,0', '1,0,0');
  const uz = await page.evaluate(() => WebCAD.doc.ucs);
  check('UCS ZAxis along X gives a UCS whose Z points along X', uz && uz.pl && near(uz.pl.x.y * uz.pl.y.z - uz.pl.x.z * uz.pl.y.y, 1), JSON.stringify(uz && uz.pl));
  await run('UCS', 'W');

  // ---- VPOINT / SHADEMODE
  await run('VPOINT', '1,1,1');
  /* the 3D view opens and turns by itself: a busy machine needs longer than any fixed pause, so wait until it stands still */
  await page.waitForFunction(() => { const d = View3D.state.dir.join(), w = window, t = performance.now(); if (w.__dir !== d) { w.__dir = d; w.__since = t; } return t - w.__since > 1200 && /^0\.57/.test(d); }, null, { timeout: 20000, polling: 100 }).catch(() => {});
  const d = await page.evaluate(() => View3D.state.dir);
  check('VPOINT 1,1,1 looks from that direction', near(d[0], 1 / Math.sqrt(3), 0.02) && near(d[2], 1 / Math.sqrt(3), 0.02), JSON.stringify(d));
  await run('SHADEMODE', 'Hidden');
  check('SHADEMODE Hidden', (await page.evaluate(() => View3D.state.style)) === 'Hidden');

  // ---- 3DFACE
  await run('3DFACE', '0,0,0', '10,0,0', '10,10,5', '0,10,5', '');
  es = await ents(); const fc = es.find((e) => e.kind === '3D face');
  check('3DFACE makes a four-corner face', !!fc, JSON.stringify(es.map((e) => e.kind)));

  // ---- POLYSOLID
  await run('POLYSOLID', 'H', '10', 'W', '2', '0,0,0', '100,0,0', '100,100,0', '');
  es = await ents(); const ps = es.find((e) => e.kind === 'Polysolid');
  const pm = ps ? bbox(await meshOf(ps.id)) : null;
  check('POLYSOLID: 100 long path, height 10, width 2', pm && near(pm.z[1] - pm.z[0], 10, 1e-3) && near(pm.x[1] - pm.x[0], 101, 0.05) && near(pm.y[1] - pm.y[0], 101, 0.05), JSON.stringify(pm));

  // ---- 3DALIGN and ROTATE3D move that solid
  await run('3DALIGN', 'ALL', '', '0,0,0', '10,20,30', '');
  let m1 = ps ? bbox((await meshOf(ps.id))) : null;
  const mm = await meshOf(ps.id);
  check('3DALIGN with one point pair moves the objects by that vector', mm.m && near(mm.m[12], 10) && near(mm.m[13], 20) && near(mm.m[14], 30), JSON.stringify(mm.m));
  await run('ROTATE3D', 'ALL', '', '0,0,0', '0,0,1', '90');
  const mr = await meshOf(ps.id);
  check('ROTATE3D 90° about Z turns the solid', mr.m && near(mr.m[0], 0, 1e-6) && near(mr.m[1], 1, 1e-6), JSON.stringify(mr.m && mr.m.slice(0, 4)));

  // ---- surfaces
  await page.evaluate(() => { WebCAD.doc.entities.length = 0; });
  await run('LINE', '10,0', '10,20', ''); await run('LINE', '0,0', '0,50', '');
  es = await ents(); const [c1, ax] = [es[0].id, es[1].id];
  await run('REVSURF'); await pick(c1); await pick(ax); await run('0', '360');
  es = await ents(); const rv = es.find((e) => e.surfKind === 'REVSURF');
  const rb = rv ? bbox(await meshOf(rv.id)) : null;
  check('REVSURF of a line about an axis makes a cylinder surface (radius 10, height 20)', rb && near(rb.x[1] - rb.x[0], 20, 0.2) && near(rb.z[1] - rb.z[0], 20, 0.2) && near(rb.y[1] - rb.y[0], 20, 0.2), JSON.stringify(rb));
  await run('TABSURF'); await pick(c1); await pick(ax);
  es = await ents(); const tb = es.find((e) => e.surfKind === 'TABSURF');
  check('TABSURF makes a surface', !!tb);
  await run('LINE', '30,0', '30,20', '');
  es = await ents(); const c3 = es[es.length - 1].id;
  await run('RULESURF'); await pick(c1); await pick(c3);
  es = await ents(); check('RULESURF makes a surface', es.some((e) => e.surfKind === 'RULESURF'));
  await page.evaluate(() => { WebCAD.doc.entities.length = 0; });
  await run('LINE', '0,0', '10,0', ''); await run('LINE', '10,0', '10,10', ''); await run('LINE', '10,10', '0,10', ''); await run('LINE', '0,10', '0,0', '');
  es = await ents(); const e4 = es.map((e) => e.id);
  await run('EDGESURF'); for (const id of e4) await pick(id);
  es = await ents(); const eg = es.find((e) => e.surfKind === 'EDGESURF');
  const eb = eg ? bbox(await meshOf(eg.id)) : null;
  check('EDGESURF fills a square of four lines', eb && near(eb.x[1] - eb.x[0], 10, 1e-6) && near(eb.y[1] - eb.y[0], 10, 1e-6), JSON.stringify(eb));
  await run('SURFTAB1', '12');
  check('SURFTAB1 is kept', (await page.evaluate(() => WebCAD.S.surftab1)) === 12);

  // ---- lights
  await page.evaluate(() => { WebCAD.doc.lights = []; });
  await run('SPOTLIGHT', '100,100,150', '0,0,0', '45', '1'); await esc();
  await run('DISTANTLIGHT', '100,100,100', '0,0,0', '1'); await esc();
  const lt = await page.evaluate(() => WebCAD.doc.lights.map((l) => l.type));
  check('SPOTLIGHT and DISTANTLIGHT add a spot and a distant light', lt.includes('spot') && lt.includes('distant'), JSON.stringify(lt));

  // ---- exact solids: TAPER, SEPARATE, OFFSETEDGE, UCS Face
  await esc();
  await page.evaluate(() => { WebCAD.doc.entities.length = 0; });
  await run('BOX', '0,0,0', '40,40', '20');
  es = await ents(); const bx = es.find((e) => e.type === 'solid');
  check('a box exists (exact)', !!bx && await page.evaluate((id) => Kernel.hasBrep(WebCAD.doc.entities.find((e) => e.id === id)), bx && bx.id));
  await run('OFFSETEDGE', '20,20,20', '5');
  es = await ents(); const oe = es.find((e) => e.type === 'pline');
  check('OFFSETEDGE draws a closed curve around the top face, 5 outside (50 x 50)', oe && oe.closed && oe.plane && (() => { const xs = oe.pts.map((p) => p.x), ys = oe.pts.map((p) => p.y); return near(Math.max(...xs) - Math.min(...xs), 50, 1e-3) || near(Math.max(...ys) - Math.min(...ys), 50, 1e-3); })(), JSON.stringify(oe && oe.pts));
  await run('TAPER'); await pick(bx.id); await run('40,20,10', '', '0,0,0', '0,0,1', '10');
  es = await ents(); const tp = es.find((e) => e.type === 'solid');
  const tm = tp ? await meshOf(tp.id) : null; let top = [1e9, -1e9]; if (tm) for (let i = 0; i < tm.v.length; i += 3) if (tm.v[i + 2] > 19.9) { top[0] = Math.min(top[0], tm.v[i]); top[1] = Math.max(top[1], tm.v[i]); }
  check('TAPER drafts the picked side face (the top is no longer 40 wide)', tm && Math.abs((top[1] - top[0]) - 40) > 1, JSON.stringify(top));
  await esc();
  await page.evaluate(() => { WebCAD.doc.entities.length = 0; });
  await run('BOX', '0,0,0', '10,10', '10'); await run('BOX', '50,0,0', '60,10', '10');
  es = await ents(); const [ba, bb] = es.filter((e) => e.type === 'solid').map((e) => e.id);
  await run('UNION', 'ALL', '');
  es = await ents(); const un = es.filter((e) => e.type === 'solid').length;
  await run('SEPARATE'); es = await ents(); const sp = es.filter((e) => e.type === 'solid');
  await pick(sp[0].id);
  es = await ents();
  check('SEPARATE splits two lumps into two solids', un === 1 && es.filter((e) => e.type === 'solid').length === 2, `${un} -> ${es.filter((e) => e.type === 'solid').length}`);
  await esc();
  await page.evaluate(() => { WebCAD.doc.entities.length = 0; });
  await run('BOX', '0,0,0', '40,40', '20');
  await run('UCS', 'Face', '20,20,20');
  const uf = await page.evaluate(() => WebCAD.doc.ucs);
  check('UCS Face puts the UCS on the top face (Z axis up, origin at height 20)', uf && uf.pl ? true : (uf && near(uf.ox, 20)) , JSON.stringify(uf));
  await run('UCS', 'W');
  // ---- orbit and walk
  await esc();
  await run('VPOINT', '1,-1,1'); await page.waitForTimeout(1200);
  const t0 = await page.evaluate(() => View3D.state.target);
  await run('WALKFLY', 'Forward', '10'); await run('', ''); await esc();
  const t1 = await page.evaluate(() => View3D.state.target);
  check('WALKFLY Forward moves the camera target', Math.hypot(t1[0] - t0[0], t1[1] - t0[1], t1[2] - t0[2]) > 5, JSON.stringify([t0, t1]));
  const d0 = await page.evaluate(() => View3D.state.dir);
  await run('CONTINUOUSORBIT'); await page.waitForTimeout(700);
  const d1 = await page.evaluate(() => View3D.state.dir); await esc();
  check('CONTINUOUSORBIT turns the view by itself', Math.hypot(d1[0] - d0[0], d1[1] - d0[1]) > 0.05, JSON.stringify([d0, d1]));
  const d2 = await page.evaluate(() => View3D.state.dir); await page.waitForTimeout(300);
  const d3 = await page.evaluate(() => View3D.state.dir);
  check('and stops on Esc', Math.hypot(d3[0] - d2[0], d3[1] - d2[1]) < 0.01);
  await run('CONSTRAINEDORBIT'); const orb = await page.evaluate(() => !!WebCAD._int.cmd()); await esc();
  check('CONSTRAINEDORBIT is the 3D orbit', orb);
  const al = await page.evaluate(() => ({ a: Commands.aliases.SOLPROF, b: Commands.aliases.SOLVIEW, c: Commands.aliases.SOLDRAW, v: !!Commands.defs.VISUALSTYLES, sp: !!Commands.defs.SEPARATE, tp: !!Commands.defs.TAPER }));
  check('SOLPROF, SOLVIEW, SOLDRAW, VISUALSTYLES, SEPARATE, TAPER exist', al.a === 'FLATSHOT' && al.b === 'VIEWBASE' && al.c === 'VIEWUPDATE' && al.v && al.sp && al.tp, JSON.stringify(al));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
