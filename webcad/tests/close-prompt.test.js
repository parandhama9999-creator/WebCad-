// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Close-document prompt regressions. app.js needs a browser DOM, so this test inspects
 * the source for the required AutoCAD-style Yes / No / Cancel contract.
 * Run with: node webcad/tests/close-prompt.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');

function bodyOf(signature) {
  const start = src.indexOf(signature);
  assert.ok(start >= 0, `missing ${signature}`);
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(brace, i + 1);
    }
  }
  throw new Error(`unbalanced braces after ${signature}`);
}

/* 1. The save question is Yes / No / Cancel and resolves a three-way answer. */
{
  const start = src.indexOf('const askSave =');
  assert.ok(start >= 0, 'askSave helper exists');
  const block = src.slice(start, src.indexOf('/* text input box', start));
  for (const label of ["'Yes'", "'No'", "'Cancel'"]) assert.ok(block.includes(label), `askSave offers ${label}`);
  assert.ok(/resolve\(value\)/.test(block), 'askSave resolves the chosen answer');
  assert.ok(/Escape/.test(block) && /'cancel'/.test(block), 'Escape cancels');
}

/* 2. Closing a modified tab asks the AutoCAD-style question and honours the answer. */
{
  const close = bodyOf('async function closeTab(');
  assert.ok(/askSave\(/.test(close), 'closeTab uses the Yes/No/Cancel prompt');
  assert.ok(/Do you want to save your changes\?/.test(close), 'AutoCAD-style wording');
  assert.ok(!/Close it without saving\?/.test(close), 'the old discard-only prompt is gone');
  assert.ok(/r === 'cancel'\) return/.test(close), 'Cancel keeps the drawing open');
  assert.ok(/r === 'yes'/.test(close), 'Yes saves');
  assert.ok(/await writeAs\(/.test(close), 'Yes saves the drawing before closing');
  assert.ok(/await saveAsDialog\(\)/.test(close), 'Yes asks where when the drawing was never saved');
  assert.ok(/if \(!saved\) return/.test(close), 'a cancelled/failed save keeps the drawing open');
}

/* 3. Save As reports whether the drawing was actually saved. */
{
  const dlg = bodyOf('function saveAsDialog(');
  assert.ok(/new Promise/.test(dlg), 'saveAsDialog resolves a result');
  assert.ok(/resolve\(saved\)/.test(dlg), 'it resolves the writeAs result');
  assert.ok(/close\(false\)/.test(dlg), 'Cancel resolves false');
}

/* 4. The block editor close uses the same three-way prompt. */
{
  const at = src.indexOf('Save the changes to block');
  assert.ok(at >= 0, 'block-editor save prompt exists');
  const around = src.slice(Math.max(0, at - 400), at + 400);
  assert.ok(/askSave\(/.test(around), 'block editor uses askSave');
  assert.ok(/r === 'cancel'\) return/.test(around), 'block editor Cancel aborts');
}

/* 5. Export commands write a copy and must never clear the modified flag, or closing the tab
 *    would discard unsaved work without prompting (DXFOUT used to do exactly that). */
{
  const names = [...src.matchAll(/function (export[A-Za-z0-9_]*)\(/g)].map((m) => m[1]);
  assert.ok(names.length >= 3, 'export helpers are present');
  for (const name of names) {
    const body = bodyOf(`function ${name}(`);
    assert.ok(!/setModified\(false\)/.test(body), `${name} must keep the modified flag`);
    assert.ok(!/tabs\[activeTab\]\.modified\s*=\s*false/.test(body), `${name} must not mark the tab saved`);
  }
  assert.ok(/DXFOUT: \[exportDXF,/.test(src), 'DXFOUT still points at the shared export helper');
  assert.ok(/DXFOUTR12: \[exportDXF12,/.test(src), 'DXFOUTR12 still points at the R12 export helper');
}

console.log('close-prompt: all assertions passed');
