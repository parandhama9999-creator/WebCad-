// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Node verification for UI Depth/Flat + Light/Dark theme & View3D Standard/Enhanced quality. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
const view3dJs = fs.readFileSync(path.join(ROOT, 'js', 'view3d.js'), 'utf8');

/* PART 1: HTML + CSS + app.js checks */
assert.ok(/<html lang="en" class="[^"]*\bui-depth\b[^"]*">/.test(html), 'index.html must default to ui-depth');
assert.ok(/<html lang="en" class="[^"]*\bicons-l\b[^"]*">/.test(html), 'index.html must default to large icons');
assert.ok(html.includes('data-set="iconSize"'), 'settings dialog must offer the icon size');
assert.ok(html.includes('data-set="uiStyle"'), 'Settings dialog must expose uiStyle (Depth/Flat)');
assert.ok(html.includes('data-set="uiMode"'), 'Settings dialog must expose uiMode (Dark/Light)');
assert.ok(html.includes('data-set="view3dQuality"'), 'Settings dialog must expose view3dQuality (Enhanced/Standard)');
assert.ok(!html.includes('ViewCube'), 'UI text must not contain third-party trademark ViewCube');

assert.ok(css.includes('html.ui-depth'), 'style.css must define html.ui-depth');
assert.ok(css.includes('html.ui-light'), 'style.css must define html.ui-light');
assert.ok(css.includes('.palette, .askbox, .about-box, #massReport'), 'style.css must style all dialog boxes with white background and black text');
assert.ok(css.includes('html.ui-light #cmdHistory') && css.includes('html.ui-light #cmdMini') && css.includes('html.ui-light .ac b'), 'style.css must style command history, mini bar, and autocomplete text black in light mode');
assert.ok(css.includes('prefers-reduced-motion: reduce'), 'style.css must respect prefers-reduced-motion');
assert.ok(!css.includes('backdrop-filter'), 'style.css must not use backdrop-filter on UI surfaces');

assert.ok(appJs.includes("uiStyle: 'depth'") && appJs.includes("uiMode: 'dark'") && appJs.includes("view3dQuality: 'enhanced'"), 'app.js must default uiStyle, uiMode, view3dQuality');
assert.ok(appJs.includes('function applyUiTheme()'), 'app.js must implement applyUiTheme()');

/* PART 2: view3d.js checks */
for (const sym of [
  'MATERIAL_PBR', 'ACESFilmicToneMapping', 'PCFSoftShadowMap', 'ShadowMaterial',
  'setQuality', 'applyQuality', 'beginInteract', 'endInteractSoon',
  'webglcontextlost', 'webglcontextrestored', 'disposeSceneObjects',
]) {
  assert.ok(view3dJs.includes(sym), `view3d.js missing ${sym}`);
}
assert.ok(!view3dJs.includes('ViewCube:'), 'view3d.js tooltip must not contain third-party trademark ViewCube');

console.log('ui-depth-view3d: all assertions passed');
