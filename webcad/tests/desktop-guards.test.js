// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Desktop bridge guard regressions. The Rust code cannot run under node, so this test
 * inspects the command implementation for the required security and status contract.
 * Run with: node webcad/tests/desktop-guards.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'webcad-desktop', 'src-tauri', 'src', 'lib.rs'), 'utf8');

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

/* 1. open_drawing trusts only known paths, the startup file, and drawing extensions. */
{
  const open = bodyOf('async fn open_drawing(');
  const some = open.slice(open.indexOf('Some(p) =>'), open.indexOf('None =>'));
  assert.ok(some.length > 0, 'open_drawing has a frontend-path branch');

  assert.ok(/is_drawing_ext\s*\(&target\)/.test(some), 'frontend path checks the extension');
  assert.ok(/is_known_path\s*\(&state,\s*&target\)/.test(some), 'frontend path checks known paths');
  assert.ok(/startup_file\.lock\(\)/.test(some) && /path_key\(Path::new\(s\)\)\s*==\s*path_key\(&target\)/.test(some),
    'frontend path compares against the startup file');
  assert.ok(/!is_startup\s*&&\s*!is_known_path/.test(some), 'untrusted paths are rejected');

  const guard = open.indexOf('!is_startup && !is_known_path');
  const insert = open.indexOf('.insert(path_key');
  assert.ok(guard >= 0, 'the trust guard exists');
  assert.ok(insert > guard, 'known_paths is only written after the trust guard');

  const ext = bodyOf('fn is_drawing_ext(');
  for (const e of ['dwg', 'dxf', 'json']) assert.ok(ext.includes(`"${e}"`), `extension ${e} is allowed`);

  const startup = bodyOf('fn startup_file(');
  assert.ok(/\.clone\(\)/.test(startup), 'startup_file peeks so open_drawing can compare it');
  assert.ok(!/\.take\(\)/.test(startup), 'startup_file no longer consumes the path');
}

/* 11. a dropped file is read only when it really was dropped, once, and not when it is a drawing or huge */
{
  const drop = bodyOf('async fn read_dropped(');
  assert.ok(/!is_import_ext\(&p\)\s*\|\|\s*!state\.dropped\.lock\(\)\.unwrap\(\)\.remove\(/.test(drop), 'only dropped files, and each of them once');
  assert.ok(drop.indexOf('remove(') < drop.indexOf('fs::read('), 'the check comes before the reading'); assert.ok(/300 \* 1024 \* 1024/.test(drop), 'there is a limit');
  const ext = bodyOf('fn is_import_ext('); for (const e of ['step', 'stp', 'pdf', 'png', 'jpg']) assert.ok(ext.includes(`"${e}"`), e); for (const e of ['exe', 'txt', 'js', 'key']) assert.ok(!ext.includes(`"${e}"`), `${e} is not read`);
}

/* 12. converter_status distinguishes the built-in codec from an external converter. */
{
  const info = bodyOf('struct ConverterInfo');
  assert.ok(/builtin\s*:\s*bool/.test(info), 'ConverterInfo exposes builtin');

  const status = bodyOf('fn converter_status(');
  assert.ok(/builtin\s*:\s*false/.test(status), 'external converter reports builtin:false');
  assert.ok(/builtin\s*:\s*true/.test(status), 'built-in converter reports builtin:true');

  const header = src.slice(0, src.indexOf('mod ai;'));
  assert.ok(/acad-ts/.test(header), 'the module comment names the built-in acad-ts codec');
  assert.ok(!/DWG open\/save \(via LibreDWG or the ODA File Converter\)/.test(header), 'the outdated comment is gone');
}

console.log('desktop-guards: all assertions passed');
