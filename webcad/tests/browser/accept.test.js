// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — real-browser Text-to-Drawing Accept test (Playwright + Chromium).
 * Opens index.html in a real browser, runs TEXT2DWG on "slot 100x20" through the
 * local fast path, clicks Accept, and checks the inserted entity:
 * one closed pline on layer AI, 4 vertices, bulges [0,1,0,1], area 1914.16 ± 0.01,
 * and no separate LINE/ARC entities.
 * Run: npm ci && npx playwright install --with-deps chromium && node tests/browser/accept.test.js */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
};

function startServer() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(String(req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const full = path.normalize(path.join(ROOT, p));
    if (!full.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

(async () => {
  const { chromium } = require('playwright');
  const { server, port } = await startServer();
  let browser = null;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    page.on('pageerror', (e) => { pageErrors.push(e.message); console.error('page error:', e.message); });
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load', timeout: 60000 });

    /* the application must finish booting */
    await page.waitForFunction(() => window.WebCAD && window.WebCAD.api && window.WebCAD.api.allEntities, null, { timeout: 60000 });

    /* open the Text to Drawing panel and generate the slot through the local fast path */
    await page.evaluate(() => window.WebCAD.submit('TEXT2DWG'));
    await page.waitForSelector('#t2dText', { state: 'visible', timeout: 30000 });
    await page.fill('#t2dText', 'slot 100x20');
    await page.click('#t2dGo');
    const accept = page.locator('[data-acc]').first();
    await accept.waitFor({ state: 'visible', timeout: 30000 });
    await accept.click();

    /* the Accept path inserts into the drawing (single undo step) */
    try {
      await page.waitForFunction(() => window.WebCAD.api.allEntities().some((e) => e.layer === 'AI'), null, { timeout: 30000 });
    } catch (e) {
      const diag = await page.evaluate(() => ({
        entities: window.WebCAD.api.allEntities().map((x) => ({ type: x.type, layer: x.layer })),
        done: (document.querySelector('.t2d-done') || {}).textContent || null,
        doneHTML: (document.querySelector('.t2d-done') || {}).innerHTML || null,
        status: (document.querySelector('.t2d-msg.err') || {}).textContent || null,
        hasAccept: !!document.querySelector('[data-acc]'),
      })).catch(() => null);
      console.error('ACCEPT TIMEOUT diagnostics:', JSON.stringify(diag, null, 1));
      console.error('page errors seen:', JSON.stringify(pageErrors));
      throw e;
    }

    const result = await page.evaluate(() => {
      const ents = window.WebCAD.api.allEntities();
      const ai = ents.filter((e) => e.layer === 'AI');
      const e = ai[0];
      const poly = (Ent.closedPolygon(e) || e.pts.map((p) => ({ x: p.x, y: p.y })));
      let area = 0;
      for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a.x * b.y - b.x * a.y; }
      return {
        total: ents.length,
        lines: ents.filter((x) => x.type === 'line').length,
        arcs: ents.filter((x) => x.type === 'arc').length,
        ai: ai.length, type: e && e.type, closed: e && e.closed,
        pts: e && e.pts ? e.pts.length : 0, bulges: e && e.bulges, area: Math.abs(area) / 2,
      };
    });

    assert.strictEqual(result.ai, 1, 'exactly one object on layer AI');
    assert.strictEqual(result.type, 'pline', 'the slot is a polyline');
    assert.strictEqual(result.closed, true, 'the slot polyline is closed');
    assert.strictEqual(result.pts, 4, 'the slot has 4 vertices');
    assert.deepStrictEqual(result.bulges, [0, 1, 0, 1], 'the semicircle bulges are [0,1,0,1]');
    assert.ok(Math.abs(result.area - 1914.16) <= 0.01, `slot area ${result.area} must be 1914.16 ± 0.01`);
    assert.strictEqual(result.lines, 0, 'no separate LINE entities were created');
    assert.strictEqual(result.arcs, 0, 'no separate ARC entities were created');

    console.log(`browser-accept: passed (1 closed pline, 4 vertices, bulges [0,1,0,1], area ${result.area.toFixed(4)})`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
  process.exit(0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
