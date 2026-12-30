// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 4 Views: the choice at the start, Top, 3D, Front and Right together, one drawing in all of them, each with its own zoom, and no view names in a print.
 * Run with: node webcad/tests/browser/four-views.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' }, J = JSON.stringify;
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
async function open(b, human) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 860 }, acceptDownloads: true }), page = await ctx.newPage(); page.on('pageerror', (e) => check('no page errors', false, e.stack.slice(0, 400)));
  if (human) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  const load = async () => { await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok() && document.readyState === 'complete', null, { timeout: 60000 }); await page.waitForTimeout(400); }; await load();
  const ev = (f, a) => page.evaluate(f, a), wait = (n = 250) => page.waitForTimeout(n);
  return { page, ev, wait, load, close: () => ctx.close(),
    type: async (...v) => { for (const x of v) { if (x) await page.keyboard.type(x); await page.keyboard.press('Enter'); await wait(60); } },
    calm: () => ev(() => { Object.assign(WebCAD.S, { osnap: false, otrack: false, polar: false, ortho: false, snap: false, dynamicUcs: false }); }),
    views: () => ev(() => { const s = View3D.split; return s && { act: s.active, big: s.big, link: s.link, names: s.views.map((v) => v.name).join(), h: s.views.map((v) => +v.halfH.toFixed(4)), t: s.views.map((v) => v.target.map((q) => +q.toFixed(3))), n: s.views.map((v) => v.painted), r: s.views.map((v) => v.rect) }; }),
    /* the pixels of a view that are brighter than the background, as a share of the view */
    lit: (i) => ev((i) => { View3D.draw(); const s = View3D.split, r = s.views[i].rect, c = document.querySelector('#cv3d'), b = c.getBoundingClientRect(), k = c.width / b.width, o = document.createElement('canvas'); o.width = r.width; o.height = r.height; const g = o.getContext('2d'); g.drawImage(c, (r.left - b.left) * k, (r.top - b.top) * k, r.width * k, r.height * k, 0, 0, r.width, r.height); const d = g.getImageData(0, 0, o.width, o.height).data; let n = 0; for (let j = 0; j < d.length; j += 4) if (d[j] > 150 && d[j + 1] > 150 && d[j + 2] > 150) n++; return n / (d.length / 4); }, i) };
}

async function start(b) {
  const t = await open(b, true), { page, ev, wait } = t, shown = () => ev(() => !document.querySelector('#startOverlay').hidden);
  check('the first start asks how to begin', await shown() && /How do you want to start\?/.test(await ev(() => document.querySelector('#startOverlay').textContent)));
  check('two choices, and what the views are called', J(await ev(() => [...document.querySelectorAll('.st-how b')].map((e) => e.textContent))) === '["Normal","4 Views"]');
  await page.click('[data-how="4"]'); await wait(); let v = await t.views(); check('4 Views: Top, 3D, Front and Right', !(await shown()) && !!v && v.names === 'Top,3D,Front,Right', J(v));
  check('Top over Front, 3D over Right', v.r[0].left === v.r[2].left && v.r[0].bottom < v.r[2].top && v.r[1].left === v.r[3].left && v.r[0].right < v.r[1].left);
  await t.load(); v = await t.views(); check('the choice is kept: the next start shows 4 Views without asking', !(await shown()) && !!v && v.names === 'Top,3D,Front,Right');
  await ev(() => CadoraUX.openStartTab()); await wait(); await page.click('[data-how="1"]'); await wait(); check('Normal: one view, the 2D view', (await t.views()) === null && await ev(() => !View3D.active() && WebCAD.S.startViews === '1'));
  await t.load(); check('and Normal is kept too', !(await shown()) && (await t.views()) === null);
  await ev(() => CadoraUX.openStartTab()); await wait(); await page.click('#stHowKeep'); await page.click('[data-how="4"]'); await wait(); await t.load(); check('without "Always start this way" the question comes again', await shown());
  await t.close();
}

async function work(b) {
  const t = await open(b), { page, ev, wait, type } = t; await t.calm();
  check('a program that drives the page is not asked', await ev(() => document.querySelector('#startOverlay').hidden));
  await page.click('#viewsBtn'); await wait(); let v = await t.views(); check('the button in the status bar shows 4 Views', !!v && await ev(() => document.querySelector('#viewsBtn').classList.contains('on')));
  await type('RECTANG', '20,20', '120,84', 'BOX', '20,20,0', '120,84,0', '16', 'CYLINDER', '84,52,16', '16', '14'); await ev(() => View3D.fitViews()); await wait();
  const lit = [await t.lit(0), await t.lit(1), await t.lit(2), await t.lit(3)]; check('the part shows in every view', lit.every((x) => x > 0.04), J(lit));
  v = await t.views(); check('Top, Front and Right start at one scale and in line', v.h[0] === v.h[2] && v.h[2] === v.h[3] && v.t[0][0] === v.t[2][0] && v.t[2][2] === v.t[3][2]);
  const at = (i, x, y) => [v.r[i].left + x, v.r[i].top + y], look = () => ev(() => { const own = WebCAD.doc.entities.filter((e) => !e.live), l = own[own.length - 1]; return { type: l.type, n: own.length, z: l.plane ? l.plane.y.z : null, x: l.plane ? l.plane.x : null }; });
  // the wheel works in the view under the pointer, without going there
  await page.mouse.move(...at(3, 200, 100)); await page.mouse.wheel(0, -240); await wait(); let w = await t.views(); check('the wheel zooms only the view under the pointer', w.h[3] < v.h[3] && w.h[0] === v.h[0] && w.h[2] === v.h[2] && w.act === 0, J([v.h, w.h]));
  // a click makes a view the one that is worked in; it draws nothing
  const n0 = (await look()).n; await page.mouse.click(...at(2, 60, 60)); await wait(); w = await t.views(); check('a click in Front makes it the view to work in and nothing more', w.act === 2 && (await look()).n === n0 && await ev(() => WebCAD.selection.size === 0));
  await type('LINE'); await page.mouse.click(...at(2, 80, 60)); await page.mouse.click(...at(2, 200, 120)); await page.keyboard.press('Escape'); await wait(); let l = await look(); check('a line drawn in Front lies upright in the plane of Front', l.type === 'line' && l.n === n0 + 1 && l.z === 1 && l.x.x === 1, J(l));
  const was = (await t.views()).n; await ev(() => { WebCAD.submit('CIRCLE'); WebCAD.submit('0,40'); WebCAD.submit('9'); }); await wait(); w = await t.views(); check('what is drawn in one view shows in all', w.n.every((n, i) => i === 2 || n > was[i]), J([was, w.n]));
  for (let i = 0; i < 25; i++) await page.mouse.move(...at(2, 60 + 8 * i, 100)); await wait(); const m = await t.views(); check('moving the pointer paints no other view', J(m.n) === J(w.n), J([w.n, m.n]));
  const pan0 = await t.views(); await page.mouse.move(...at(2, 200, 100)); await page.mouse.down({ button: 'middle' }); await page.mouse.move(...at(2, 260, 130), { steps: 6 }); await page.mouse.up({ button: 'middle' }); await wait(400); w = await t.views(); check('pan moves only this view, and paints only this one', w.t[2][0] !== pan0.t[2][0] && J(w.t[0]) === J(pan0.t[0]) && J([w.n[0], w.n[1], w.n[3]]) === J([pan0.n[0], pan0.n[1], pan0.n[3]]), J([pan0, w]));
  // a command goes on in another view: the click there only changes the view, the next one gives the point
  await ev(() => View3D.fitViews()); await wait(); const n1 = (await look()).n; await type('LINE'); await page.mouse.click(...at(2, 80, 60)); await page.mouse.click(...at(0, 60, 60)); await wait(); w = await t.views(); check('in a command a click in another view goes there and gives no point', w.act === 0 && (await look()).n === n1, J([w.act, (await look()).n, n1]));
  await page.mouse.click(...at(0, 90, 90)); await page.keyboard.press('Escape'); await wait(); check('and the command goes on there', (await look()).n === n1 + 1);
  // selection and change in another view
  await page.mouse.click(...at(0, 20, 20)); await wait(); await ev(() => View3D.fitViews()); await wait(); await ev(() => { WebCAD.selection.clear(); WebCAD.submit('Z'); WebCAD.submit('E'); }); await ev(async () => { let k = '', n = 0; const t0 = performance.now(); while (n < 6 && performance.now() - t0 < 15000) { await new Promise((f) => requestAnimationFrame(() => setTimeout(f, 30))); const q = JSON.stringify(View3D.toScreen([20, 40, 0])); n = q === k ? n + 1 : 0; k = q; } });      // the view glides to its place
  const p = await ev(() => { const s = View3D.toScreen([20, 40, 0]), r = View3D.split.views[0].rect; return [r.left + s[0], r.top + s[1]]; }); await page.mouse.click(...p); await wait(); check('picking works in the box of the view', await ev(() => WebCAD.selection.size === 1), J(p));
  await page.keyboard.press('Escape'); await ev(() => WebCAD.selection.clear());
  // large and back
  await page.mouse.dblclick(...at(0, 14, 200)); await wait(); w = await t.views(); check('a double-click on an empty place makes the view large', w.big === 0 && w.r[0].width > 1300 && await ev(() => [...document.querySelectorAll('.vp-pane')].filter((e) => !e.hidden).length === 1), J(w));
  await page.mouse.dblclick(w.r[0].left + 14, w.r[0].top + 300); await wait(); w = await t.views(); check('and again: all four', w.big === null && w.r[0].width < 720);
  // in line
  await type('VPORTS', 'K'); w = await t.views(); check('Keep in line can be switched on', w.link === true); await page.mouse.move(...at(0, 300, 100)); await page.mouse.wheel(0, 300); await wait(); w = await t.views(); check('then Front and Right follow Top', w.h[0] === w.h[2] && w.h[2] === w.h[3] && w.t[0][0] === w.t[2][0] && w.t[0][1] === w.t[3][1], J(w)); await type('VPORTS', 'K');
  // another drawing and back
  const mine = await t.views(); await type('NEW'); await wait(400); await ev(() => document.querySelectorAll('.ftab:not(.start)')[0].click()); await wait(400); w = await t.views(); check('another drawing and back: the views are where they were', J(w.h) === J(mine.h) && J(w.t) === J(mine.t), J([mine.h, w.h, mine.t, w.t]));
  await type('UNDO'); await wait(); w = await t.views(); check('undo works with 4 Views on', !!w && w.names === 'Top,3D,Front,Right');
  // the 3D workspace goes to the 3D view and leaves Top alone
  await ev(() => WebCAD._int.setWorkspace('3d', true)); await wait(); w = await t.views(); check('the 3D workspace works in the 3D view, Top stays Top', w.act === 1 && w.names === 'Top,3D,Front,Right'); await ev(() => WebCAD._int.setWorkspace('2d', true)); await wait(); w = await t.views(); check('and the 2D workspace keeps the four views', !!w && w.names === 'Top,3D,Front,Right');
  // the orientation cube belongs to the 3D view
  await page.mouse.click(...at(0, 20, 20)); await wait(); await ev(() => { const c = document.querySelector('#vc3d').getBoundingClientRect(); window.__c = [c.left, c.top, c.width]; }); const c = await ev(() => window.__c), r1 = (await t.views()).r[1]; check('the orientation cube stands in the 3D view', c[0] > r1.left && c[0] + c[2] <= r1.right + 1 && c[1] >= r1.top, J([c, r1]));
  // sheet: no views there
  await ev(() => document.querySelectorAll('#layoutTabs button, .ltab')[1].click()); await wait(400); check('on a sheet there are no views and no names', await ev(() => !View3D.active() && document.querySelector('#vpViews').hidden)); await ev(() => document.querySelectorAll('#layoutTabs button, .ltab')[0].click()); await wait(400); check('back on Model they are there again', await ev(() => View3D.active() && !document.querySelector('#vpViews').hidden));
  await page.click('#viewsBtn', { button: 'right' }); const pick = (x) => page.locator('#viewsMenu .mitem', { hasText: x }).click(); await pick('Front beside 3D'); await wait(); check('a right-click on the button offers the other choices', (await t.views()).names === 'Front,3D');
  await page.click('#viewsBtn', { button: 'right' }); await pick('Always start with 4 Views'); check('and what to start with', await ev(() => WebCAD.S.startViews === '4' && document.querySelector('#viewsMenu').style.display === 'none'));
  await type('SETTINGS'); await wait(); check('the settings show and hold it too', await ev(() => { const f = document.querySelector('#dlgSettings [data-set="startViews"]'); return !!f && f.value === '4' && f.options.length === 3; })); await page.keyboard.press('Escape'); await wait();
  await type('VPORTS', 'S'); await wait(); check('VPORTS Single: one view again, in 2D', (await t.views()) === null && await ev(() => !View3D.active() && !document.querySelector('#vpViews') && document.querySelector('#cv').style.visibility !== 'hidden'));
  for (const [k, names] of [['2V', 'Front,3D'], ['2H', 'Top,Front'], ['3', 'Top,Front,3D']]) { await type('VPORTS', k); await wait(); w = await t.views(); check(`VPORTS ${k}: ${names}`, !!w && w.names === names, J(w)); } await type('VPORTS', 'S');
  await t.close();
}

async function print(b) {
  const t = await open(b), { page, ev, wait, type } = t; await t.calm();
  await type('RECTANG', '20,20', '120,84'); await ev(() => { WebCAD.doc.entities.push({ id: 900, layer: '0', type: 'text', x: 30, y: 40, h: 8, rot: 0, text: 'PLATE' }); WebCAD.refreshAll(); });
  await ev(() => { window.__got = []; IO.download = async (n, data) => { const b = data instanceof Blob ? data : new Blob([data]); window.__got.push({ n, u: URL.createObjectURL(b), s: new TextDecoder('latin1').decode(await b.arrayBuffer()) }); }; });
  const out = async (c) => { await ev(() => { window.__got.length = 0; }); await type(c); await page.waitForFunction(() => window.__got.length, null, { timeout: 8000 }); return ev(() => window.__got[0]); };
  const strip = (s) => s.replace(/\/CreationDate[^\n]*/g, '').replace(/\/ID\s*\[[^\]]*\]/g, ''), pdf1 = strip((await out('EXPORTPDF')).s), svg1 = (await out('SVG')).s, dxf1 = (await out('DXFOUT')).s;
  await type('FOURVIEWS'); await wait(400); check('the names are on the screen', J(await ev(() => [...document.querySelectorAll('.vp-name')].map((e) => e.textContent))) === '["Top","3D","Front","Right"]');
  const pdf4 = strip((await out('EXPORTPDF')).s), svg4 = (await out('SVG')).s, dxf4 = (await out('DXFOUT')).s;
  check('PDF: the same as with one view, so no view names', pdf4.length > 500 && pdf4 === pdf1, `${pdf1.length} ${pdf4.length}`); check('SVG: the same, with the text of the drawing and no view names', svg4 === svg1 && /PLATE/.test(svg4) && !/>(Top|Front|Right|3D)</.test(svg4)); const names = (s) => /\n(Top|Front|Right|3D)\r?\n/.test(s); check('DXF: no view names', dxf4.length > 1000 && names(dxf4) === names(dxf1));
  const g = await out('PNG'), px = await ev(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const s = View3D.split, b = document.querySelector('#cv3d').getBoundingClientRect(), k = i.width / b.width, lit = (l, t, w, h) => { const d = x.getImageData(l * k, t * k, w * k, h * k).data; let n = 0; for (let j = 0; j < d.length; j += 4) if (d[j] + d[j + 1] + d[j + 2] > 330) n++; return n; }; const names = [...document.querySelectorAll('.vp-bar')].map((e) => { const r = e.getBoundingClientRect(); return lit(r.left - b.left, r.top - b.top, r.width, r.height); }), q = s.views[0].rect; return { w: i.width, names, top: lit(q.left - b.left, q.top - b.top + 30, q.width, q.height - 30) }; }, g.u);
  check('PNG: the drawing is there', px.w > 1300 && px.top > 300, J(px)); check('PNG: the places of the view names are empty', px.names.every((n) => n === 0), J(px));
  check('printing the page itself hides them too', await (async () => { await page.emulateMedia({ media: 'print' }); const h = await ev(() => getComputedStyle(document.querySelector('#vpViews')).display); await page.emulateMedia({ media: 'screen' }); return h === 'none'; })());
  await t.close();
}

(async () => { const b = await chromium.launch(); try { await Promise.all([start(b), work(b), print(b)]); } finally { await b.close(); } console.log(fails ? `\n${fails} FAILED` : '\nAll passed.'); process.exit(fails ? 1 : 0); })();
