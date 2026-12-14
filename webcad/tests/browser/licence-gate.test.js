// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Licence gate in the real page: the trial runs, an expired trial or a forged key locks the app,
 * nothing typed behind the gate reaches the command line, the gate comes back if hidden by hand,
 * and plugins only load while the copy is licensed or in its trial.
 * (Served over https so WebCrypto Ed25519 is available, as in the desktop app.)
 * Run with: node webcad/tests/browser/licence-gate.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const DAY = 24 * 3600 * 1000;
const b64u = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const FORGED = `WCAD1.${b64u(JSON.stringify({ v: 1, name: 'Forged', plan: 'lifetime', seats: 1, serial: 'WC-FORGED', iat: '2026-01-01', kind: 'paid' }))}.${b64u('x'.repeat(64))}`;

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 700 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  const open = async () => { await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2200); };
  const gate = () => page.evaluate(() => {
    const g = document.getElementById('licenceGate'); const r = g.getBoundingClientRect(); const cs = getComputedStyle(g);
    const btn = g.querySelector('[data-lic-continue]');
    return { visible: !g.hidden && cs.display !== 'none' && r.width >= innerWidth - 1 && r.height >= innerHeight - 1, cont: !btn.hidden, lead: (g.querySelector('[data-lic-lead]') || {}).textContent || '', price: g.querySelector('[data-lic-price]').textContent, msg: g.querySelector('[data-lic-msg]').textContent };
  });
  const entities = () => page.evaluate(() => window.WebCAD.doc.entities.length);
  const history = () => page.evaluate(() => document.body.innerText);
  const installPlugin = () => page.evaluate(async () => {
    const f = (name, text) => ({ name, text: async () => text });
    const r = await window.WebCADPlugins.install([f('plugin.json', JSON.stringify({ id: 'gate-probe', name: 'Gate Probe', main: 'plugin.js' })), f('plugin.js', "window.__probeRan = true; api.registerCommand('GATEPROBE', 'probe', function* () {});")]);
    return r.ok;
  });

  /* 1. Fresh copy: trial running, licence module published, plugins work. */
  await open();
  const pub = await page.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(window, 'WebCADLicence');
    let swapped = false; try { window.WebCADLicence = {}; swapped = window.WebCADLicence.status === undefined; } catch (e) { /* strict */ }
    const orig = window.WebCADLicence.status;
    try { window.WebCADLicence.status = async () => ({ mode: 'licensed' }); } catch (e) { /* frozen */ }
    return { onWindow: !!(d && d.value && d.value.status), readOnly: d && !d.writable && !d.configurable, frozen: Object.isFrozen(window.WebCADLicence), swapped, patched: window.WebCADLicence.status !== orig };
  });
  check('licence module is on window (app.js can find it)', pub.onWindow);
  check('it is read-only and frozen (cannot be swapped or patched)', pub.readOnly && pub.frozen && !pub.swapped && !pub.patched, JSON.stringify(pub));
  check('trial start is logged', /Cadora trial: 14 day\(s\) remaining/.test(await history()));
  check('no gate during the trial', !(await gate()).visible);
  check('Plugin Manager commands are registered in the app', await page.evaluate(() => !!(Commands.defs.PLUGINS && Commands.defs.PLUGINLOAD && Commands.defs.PLUGINUNLOAD)));
  check('plugins load during the trial', (await installPlugin()) === true && await page.evaluate(() => !!Commands.defs.GATEPROBE));
  await page.evaluate(() => window.WebCAD.submit('PLUGINUNLOAD')); await page.waitForTimeout(100);
  await page.evaluate(() => window.WebCAD.submit('GATEPROBE')); await page.waitForTimeout(300);
  check('PLUGINUNLOAD removes the plugin command', await page.evaluate(() => !Commands.defs.GATEPROBE));

  /* 2. Trial over: the app is locked. */
  await page.evaluate((DAY) => { WebCADLicence.resetTrial(); WebCADLicence.trialState(Date.now() - 20 * DAY); }, DAY);
  await open();
  let g = await gate();
  check('expired trial: gate covers the window', g.visible);
  check('expired trial: no Continue button', !g.cont);
  check('expired trial: text says the trial has ended', /has ended/.test(g.lead) && /trial ended on/.test(g.price), g.lead + ' | ' + g.price);
  check('expired trial: plugins are not loaded', await page.evaluate(() => !Commands.defs.GATEPROBE && !window.__probeRan));
  check('expired trial: the plugin refusal is logged', /plugins need an active licence or trial/.test(await history()));
  check('expired trial: the rest of the page is inert', await page.evaluate(() => { const v = document.getElementById('viewport'); let n = v; while (n && n.parentElement !== document.body) n = n.parentElement; return !!(n && n.inert); }));
  const before = await entities();
  await page.mouse.click(5, 5); // backdrop: focus leaves the key field
  await page.keyboard.type('LINE'); await page.keyboard.press('Enter');
  await page.keyboard.type('0,0'); await page.keyboard.press('Enter');
  await page.keyboard.type('100,100'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('typing behind the gate draws nothing', (await entities()) === before);
  check('a stray key sends focus back to the key field', await page.evaluate(() => document.activeElement && document.activeElement.matches('[data-lic-key]')));
  await page.keyboard.press('Control+z'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check('Escape / shortcuts do not close the gate', (await gate()).visible);
  await page.fill('[data-lic-key]', 'WCAD1.abc.def'); await page.click('[data-lic-activate]'); await page.waitForTimeout(300);
  g = await gate();
  check('garbage key is refused, gate stays', g.visible && /could not be read|incomplete|does not look/.test(g.msg), g.msg);
  await page.fill('[data-lic-key]', FORGED); await page.click('[data-lic-activate]'); await page.waitForTimeout(400);
  g = await gate();
  check('forged key (bad signature) is refused, gate stays', g.visible && /signature check failed/.test(g.msg), g.msg);
  await page.evaluate(() => { const el = document.getElementById('licenceGate'); el.hidden = true; el.style.display = 'none'; });
  check('gate hidden by hand…', !(await gate()).visible);
  await page.waitForTimeout(3600);
  check('…comes back within seconds', (await gate()).visible);

  /* 3. A well-formed but forged stored key locks the app at boot even with trial days left. */
  await page.evaluate((k) => { WebCADLicence.resetTrial(); localStorage.setItem('webcad.licence.v1', k); }, FORGED);
  await open();
  g = await gate();
  check('forged stored key: gate at boot', g.visible && !g.cont, JSON.stringify(g));
  check('forged stored key: reason is logged', /could not be verified/.test(await history()));

  /* 4. Opening the gate during the trial (ABOUT → Activate) can be closed and unlocks again. */
  await page.evaluate(() => { localStorage.removeItem('webcad.licence.v1'); WebCADLicence.resetTrial(); });
  await open();
  await page.evaluate(() => { WebCADLicence.showGate(); }); await page.waitForTimeout(400);
  g = await gate();
  check('trial: gate opened by hand shows Continue trial', g.visible && g.cont && /14-day free trial — 14 day\(s\) left/.test(g.price), g.price);
  await page.click('[data-lic-continue]'); await page.waitForTimeout(200);
  check('Continue closes it and the page is usable again', !(await gate()).visible && await page.evaluate(() => !document.getElementById('viewport').closest('[inert]')));
  const n0 = await entities();
  await page.evaluate(() => { window.WebCAD.submit('LINE'); window.WebCAD.submit('0,0'); window.WebCAD.submit('50,0'); window.WebCAD.submit(''); }); await page.waitForTimeout(200);
  check('drawing works after the gate closes', (await entities()) === n0 + 1);

  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
