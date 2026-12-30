// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
'use strict';
/* Fingers: a tap clicks, a drag draws a window, two fingers zoom and pan, three turn a 3D view, a held finger is the right button. */
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); let bad = 0;
  const ok = (c, m, got) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m, c ? '' : JSON.stringify(got)); }, near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
  try {
    const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 800 } }), page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
    await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD?.api && window.Touch); await page.waitForTimeout(300);
    const cdp = await ctx.newCDPSession(page), T = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) }), wait = (n) => page.waitForTimeout(n);
    const start = async (...cmds) => page.evaluate(async (cmds) => { const W = WebCAD; if (window.CadoraUX && CadoraUX.closeStartTab) CadoraUX.closeStartTab(); W.cancelCommand(); W.S.osnap = false; W.S.dynInput = false; for (const k of ['snap', 'ortho', 'polar', 'otrack', 'gridSnap']) W.S[k] = false; for (const c of cmds) W.submit(c); }, cmds);
    const st = () => page.evaluate(() => ({ s: WebCAD.view.scale, cx: WebCAD.view.cx, cy: WebCAD.view.cy, n: WebCAD.doc.entities.length, sel: WebCAD.selection.size, mode: Touch.mode() }));
    const slide = async (from, to, n = 6) => { await T('touchStart', ...from); for (let i = 1; i <= n; i++) await T('touchMove', ...from.map(([x, y], k) => [x + (to[k][0] - x) * i / n, y + (to[k][1] - y) * i / n])); };
    const world = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('#cv').getBoundingClientRect(), v = WebCAD.view; return [v.cx + (x - r.left - r.width / 2) / v.scale, v.cy - (y - r.top - r.height / 2) / v.scale]; }, [x, y]);
    await start('CIRCLE', '0,0', '20', 'ZOOM', 'E');
    /* two fingers: twice as far apart is twice as large, and the drawing stays under the fingers */
    let a = await st(), w0 = await world(600, 400); await slide([[550, 400], [650, 400]], [[540, 430], [740, 430]]); await T('touchEnd'); let b = await st(), w1 = await world(640, 430);
    ok(near(b.s / a.s, 2, 1e-3) && near(w0[0], w1[0], 1e-3) && near(w0[1], w1[1], 1e-3), 'two fingers zoom and move the drawing under them', [a, b, w0, w1]); ok(b.n === 1 && b.sel === 0 && b.mode === 'none', '… and pick nothing', b);
    /* taps give points; a zoom in the middle of a command gives none */
    await start('LINE'); let p = await world(500, 350); await T('touchStart', [500, 350]); await T('touchEnd'); await wait(60); await slide([[500, 300], [700, 300]], [[550, 300], [650, 300]]); await T('touchEnd'); await wait(60);
    let q = await world(700, 450); await T('touchStart', [700, 450]); await T('touchEnd'); await wait(60); const l = await page.evaluate(() => { WebCAD.submit(''); return WebCAD.doc.entities.at(-1); });
    ok(l.type === 'line' && near(l.x1, p[0], 1e-3) && near(l.y1, p[1], 1e-3) && near(l.x2, q[0], 1e-3) && near(l.y2, q[1], 1e-3), 'two taps draw a line, with a zoom between them', [l, p, q]); b = await st(); ok(b.n === 2, '… one line', b);
    /* a tap picks, a drag makes a window */
    await start('ZOOM', 'E'); await page.evaluate(() => WebCAD.selection.clear()); const at = await page.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(), v = WebCAD.view, e = WebCAD.doc.entities[0]; return [r.left + r.width / 2 + (e.cx + e.r - v.cx) * v.scale, r.top + r.height / 2 - (e.cy - v.cy) * v.scale]; });
    await T('touchStart', at); await T('touchEnd'); await wait(80); b = await st(); ok(b.sel === 1, 'a tap picks an object', b); await start(); await page.evaluate(() => { WebCAD.selection.clear(); });
    const box = await page.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return [r.left + 60, r.top + 60, r.right - 120, r.bottom - 120]; });
    await slide([[box[2], box[3]]], [[box[0], box[1]]], 3); await T('touchEnd'); await wait(80); b = await st(); ok(b.sel === 2, 'a drag with one finger is a selection window', b);
    /* a second finger while the first one draws a window: the window is given up */
    await page.evaluate(() => WebCAD.selection.clear()); await slide([[box[0], box[1]]], [[box[0] + 100, box[1] + 100]], 3); await T('touchStart', [box[0] + 100, box[1] + 100], [box[0] + 300, box[1] + 100]); await T('touchMove', [box[0] + 80, box[1] + 100], [box[0] + 320, box[1] + 100]); await T('touchEnd'); await wait(60); const c = await st(); ok(c.sel === 0 && near(c.s / b.s, 1.2, 1e-2), 'a second finger turns a window into a zoom', [b, c]);
    /* held still: the menu; in a command that asks for objects: Enter */
    await T('touchStart', [box[0] + 40, box[3] - 40]); await wait(700); const menu = await page.evaluate(() => { const m = document.querySelector('#ctxMenu'); return getComputedStyle(m).display !== 'none' && m.textContent.length > 20; }); await T('touchEnd'); ok(menu, 'a held finger opens the menu'); await page.keyboard.press('Escape'); await page.evaluate(() => { document.querySelector('#ctxMenu').style.display = 'none'; });
    await start('ERASE', 'L'); await T('touchStart', [box[0] + 40, box[3] - 40]); await wait(700); await T('touchEnd'); b = await st(); ok(b.n === 1, 'a held finger ends the selection of a command', b);
    /* 3D: two fingers zoom, three turn */
    await start(); await page.evaluate(() => View3D.setDir([1, -1, 0.8])); await page.waitForFunction(() => View3D.active(), null, { timeout: 8000 }); await wait(700);
    const v3 = () => page.evaluate(() => { const s = View3D.state; return { h: s.halfH, dir: s.dir, t: s.target }; }); let e0 = await v3(); await slide([[550, 400], [650, 400]], [[500, 400], [700, 400]]); await T('touchEnd'); await wait(300); let e1 = await v3(); await slide([[500, 400], [600, 400], [700, 400]], [[560, 400], [660, 400], [760, 400]]); await T('touchEnd'); await wait(300); let e2 = await v3();
    ok(near(e0.h / e1.h, 2, 1e-2) && e0.dir.every((v, i) => near(v, e1.dir[i], 1e-6)), '3D: two fingers zoom', [e0, e1]); const turned = Math.acos(Math.min(1, e1.dir.reduce((s, v, i) => s + v * e2.dir[i], 0))); ok(turned > 0.2 && near(e1.h, e2.h, 1e-6), '3D: three fingers turn the view', [e1, e2]);
    e0 = e2; await slide([[550, 400], [650, 400]], [[650, 440], [750, 440]]); await T('touchEnd'); await wait(300); e1 = await v3(); ok(near(e0.h, e1.h, 1e-3) && Math.hypot(...e0.t.map((v, i) => v - e1.t[i])) > 0.5, '3D: two fingers move the view', [e0, e1]);
    b = await st(); ok(b.mode === 'none' && b.n === 1, '3D: nothing is picked by the way', b); ok(!errors.length, 'no errors', errors);
  } finally { await browser.close(); }
  console.log(bad ? `${bad} FAILED` : 'touch: all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
