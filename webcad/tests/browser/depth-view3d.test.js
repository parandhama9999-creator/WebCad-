// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Playwright verification for UI Flat/Depth (dark + light) and 3D Standard/Enhanced quality. */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SHOT_DIR = path.join(__dirname, 'screenshots');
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
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const { server, port } = await startServer();
  let browser = null;
  try {
    browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    page.on('pageerror', (e) => { pageErrors.push(e.message); console.error('page error:', e.message); });
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.WebCAD && window.WebCAD.api && window.View3D, null, { timeout: 60000 });

    /* 1. Default Depth + Dark theme */
    const hasDepthInit = await page.evaluate(() => document.documentElement.classList.contains('ui-depth'));
    assert.strictEqual(hasDepthInit, true, 'Default UI should have .ui-depth');
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-dark-depth.png') });

    /* 2. Switch to Flat + Dark via Settings dialog & verify dialog stays white/black */
    await page.evaluate(() => window.WebCAD.submit('OPTIONS'));
    await page.waitForSelector('#dlgSettings', { state: 'visible', timeout: 10000 });
    const darkDlg = await page.evaluate(() => {
      const dlg = document.getElementById('dlgSettings');
      const s = getComputedStyle(dlg);
      return { bg: s.backgroundColor, color: s.color };
    });
    assert.strictEqual(darkDlg.bg, 'rgb(255, 255, 255)', 'Dialogs must have white background even in dark mode');
    assert.strictEqual(darkDlg.color, 'rgb(0, 0, 0)', 'Dialogs must have black text even in dark mode');
    await page.selectOption('#dlgSettings [data-set="uiStyle"]', 'flat');
    await page.click('#dsOk');
    const hasDepthFlat = await page.evaluate(() => document.documentElement.classList.contains('ui-depth'));
    assert.strictEqual(hasDepthFlat, false, 'Flat UI must remove .ui-depth');
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-dark-flat.png') });

    /* 3. Switch to Depth + Light via Settings dialog & verify command + chrome text is black */
    await page.evaluate(() => window.WebCAD.submit('OPTIONS'));
    await page.waitForSelector('#dlgSettings', { state: 'visible', timeout: 10000 });
    await page.selectOption('#dlgSettings [data-set="uiStyle"]', 'depth');
    await page.selectOption('#dlgSettings [data-set="uiMode"]', 'light');
    await page.click('#dsOk');
    const lightDepth = await page.evaluate(() => ({
      depth: document.documentElement.classList.contains('ui-depth'),
      light: document.documentElement.classList.contains('ui-light'),
      saved: JSON.parse(localStorage.getItem('webcad.settings.v2') || '{}'),
      cmdHistColor: getComputedStyle(document.getElementById('cmdHistory')).color,
      cmdColor: getComputedStyle(document.getElementById('cmd')).color,
      cmdMiniColor: getComputedStyle(document.getElementById('cmdMini')).color,
      coordsColor: getComputedStyle(document.getElementById('coords')).color,
    }));
    assert.strictEqual(lightDepth.depth, true);
    assert.strictEqual(lightDepth.light, true);
    assert.strictEqual(lightDepth.saved.uiStyle, 'depth');
    assert.strictEqual(lightDepth.saved.uiMode, 'light');
    assert.strictEqual(lightDepth.cmdHistColor, 'rgb(0, 0, 0)', 'Command history text must be black in light mode');
    assert.strictEqual(lightDepth.cmdColor, 'rgb(0, 0, 0)', 'Command input text must be black in light mode');
    assert.strictEqual(lightDepth.cmdMiniColor, 'rgb(0, 0, 0)', 'Mini command bar text must be black in light mode');
    assert.strictEqual(lightDepth.coordsColor, 'rgb(0, 0, 0)', 'Status bar coordinates text must be black in light mode');
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-light-depth.png') });

    /* 4. Light + Flat */
    await page.evaluate(() => window.WebCAD.submit('OPTIONS'));
    await page.waitForSelector('#dlgSettings', { state: 'visible', timeout: 10000 });
    await page.selectOption('#dlgSettings [data-set="uiStyle"]', 'flat');
    await page.click('#dsOk');
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-light-flat.png') });

    /* Restore Dark + Depth for 3D viewport tests */
    await page.evaluate(() => {
      window.WebCAD.S.uiStyle = 'depth';
      window.WebCAD.S.uiMode = 'dark';
      window.WebCAD._int.applyUiTheme();
    });

    /* 5. Build 3D model and toggle Standard vs Enhanced in SE Isometric Realistic */
    await page.evaluate(() => {
      for (const s of ['BOX', '0,0', '60,40', '35', 'CYLINDER', '30,20', '12', '20']) window.WebCAD.submit(s);
      const ents = window.WebCAD.api.allEntities();
      if (ents[0]) window.WebCAD.api.replace(ents[0].id, { ...ents[0], material: 'Steel' });
      if (ents[1]) window.WebCAD.api.replace(ents[1].id, { ...ents[1], material: 'Brass', color: 2 });
      window.View3D.setView('SE Isometric', { instant: true, fit: true });
      window.View3D.setStyle('Realistic');
      window.View3D.setQuality('standard');
      window.View3D.draw();
    });
    await page.waitForTimeout(200);
    assert.strictEqual(await page.evaluate(() => window.View3D.state.quality), 'standard');
    await page.screenshot({ path: path.join(SHOT_DIR, '3d-standard.png') });

    await page.evaluate(() => {
      window.View3D.setQuality('enhanced');
      window.View3D.draw();
    });
    await page.waitForTimeout(250);
    assert.strictEqual(await page.evaluate(() => window.View3D.state.quality), 'enhanced');
    await page.screenshot({ path: path.join(SHOT_DIR, '3d-enhanced.png') });

    /* 6. Measure orbit frame time */
    const cvBox = await page.locator('#cv3d').boundingBox();
    assert.ok(cvBox && cvBox.width > 100, '#cv3d must be visible');
    const cx = cvBox.x + cvBox.width / 2, cy = cvBox.y + cvBox.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    const t0 = Date.now();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(cx + i * 8, cy + i * 3);
    }
    await page.mouse.up({ button: 'middle' });
    const elapsed = Date.now() - t0;
    console.log(`Orbit 12 steps elapsed: ${elapsed} ms (${(elapsed / 12).toFixed(1)} ms/step)`);

    assert.strictEqual(pageErrors.length, 0, 'pageErrors must be empty');
    console.log('depth-view3d browser test: all assertions passed');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})();
