// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — T2D engine parity: JS reference vs Rust crate.
 * Runs every case through webcad/js/t2d-dsl.js and through the Rust CLI
 * (webcad-desktop/t2d, binary t2d-cli) and compares the outputs:
 *   - entities, layers, expected, assumptions, questions: deep equal with 1e-9 tolerance
 *   - errors: same line numbers and error kind
 * Usage: node webcad/tests/t2d-parity/run.js [path-to-t2d-cli]
 * The Rust binary is built by CI with:
 *   cargo build --manifest-path webcad-desktop/t2d/Cargo.toml
 * Run: node webcad/tests/t2d-parity/run.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const D = require(path.join(__dirname, '..', '..', 'js', 't2d-dsl.js'));
const { cases } = require('./cases.js');

const TOL = 1e-9;
let pass = 0, fail = 0;
const failures = [];

function numClose(a, b) {
  return Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b));
}

/* Deep compare with numeric tolerance. Returns null when equal, else a path message. */
function diff(a, b, where) {
  const at = where || '$';
  if (typeof a === 'number' && typeof b === 'number') return numClose(a, b) ? null : `${at}: JS ${a} != Rust ${b}`;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return a === b ? null : `${at}: JS ${JSON.stringify(a)} != Rust ${JSON.stringify(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${at}: array mismatch`;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${at}: length JS ${a.length} != Rust ${b.length}`;
    for (let i = 0; i < a.length; i++) { const d = diff(a[i], b[i], `${at}[${i}]`); if (d) return d; }
    return null;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!(k in a)) return `${at}.${k}: missing in JS`;
    if (!(k in b)) return `${at}.${k}: missing in Rust`;
    const d = diff(a[k], b[k], `${at}.${k}`);
    if (d) return d;
  }
  return null;
}

function jsResult(dsl) {
  const r = D.build(dsl);
  if (!r.ok) return { ok: false, errors: r.errors };
  return {
    ok: true,
    entities: r.spec.entities,
    layers: r.spec.layers,
    expected: r.spec.expected,
    assumptions: r.assumptions,
    questions: r.questions,
  };
}

function rustResult(cli, dsl) {
  const proc = spawnSync(cli, [], { input: dsl, encoding: 'utf8', timeout: 30000 });
  if (proc.error) throw proc.error;
  if (proc.status !== 0) throw new Error(`t2d-cli exited ${proc.status}: ${(proc.stderr || '').trim()}`);
  const r = JSON.parse(proc.stdout);
  if (!r.ok) return { ok: false, errors: r.errors || [] };
  return {
    ok: true,
    entities: r.spec.entities,
    layers: r.spec.layers,
    expected: r.spec.expected,
    assumptions: (r.spec && r.spec.assumptions) || r.assumptions,
    questions: (r.spec && r.spec.questions) || r.questions,
  };
}

/* "line 3: P rect: missing w=" -> {line:3, kind:'P rect'} */
function errInfo(msg) {
  const m = /^line (\d+): (.*)$/.exec(String(msg));
  const line = m ? Number(m[1]) : null;
  const body = m ? m[2] : String(msg);
  return { line, kind: body.split(':')[0].trim() };
}

function compareErrors(jsErr, rustErr) {
  const ja = (jsErr || []).map(errInfo), ra = (rustErr || []).map(errInfo);
  if (ja.length !== ra.length) return `error count JS ${ja.length} != Rust ${ra.length} (JS: ${JSON.stringify(jsErr)} Rust: ${JSON.stringify(rustErr)})`;
  for (let i = 0; i < ja.length; i++) {
    if (ja[i].line !== ra[i].line) return `error ${i} line JS ${ja[i].line} != Rust ${ra[i].line}`;
    if (ja[i].kind !== ra[i].kind) return `error ${i} kind JS "${ja[i].kind}" != Rust "${ra[i].kind}"`;
  }
  return null;
}

function main() {
  const cli = process.argv[2] || process.env.T2D_CLI || path.join(__dirname, '..', '..', '..', 'webcad-desktop', 't2d', 'target', 'debug', 't2d-cli');
  // Fail fast with a clear message when the Rust binary was not built.
  const probe = spawnSync(cli, [], { input: 'P rect w=1 h=1', encoding: 'utf8' });
  if (probe.error) {
    console.error(`Cannot run the Rust engine at ${cli}: ${probe.error.message}`);
    console.error('Build it first: cargo build --manifest-path webcad-desktop/t2d/Cargo.toml');
    process.exit(2);
  }

  for (const c of cases) {
    const dsl = c.dsl;
    let js, rust;
    try { js = jsResult(dsl); } catch (e) { failures.push(`${c.name}: JS threw ${e.message}`); fail++; continue; }
    try { rust = rustResult(cli, dsl); } catch (e) { failures.push(`${c.name}: Rust threw ${e.message}`); fail++; continue; }
    let d = null;
    if (js.ok !== rust.ok) d = `ok JS ${js.ok} != Rust ${rust.ok}`;
    else if (!js.ok) d = compareErrors(js.errors, rust.errors);
    else {
      d = diff(js.entities, rust.entities, 'entities')
        || diff(js.layers, rust.layers, 'layers')
        || diff(js.expected, rust.expected, 'expected')
        || diff(js.assumptions, rust.assumptions, 'assumptions')
        || diff(js.questions, rust.questions, 'questions');
    }
    if (d) { fail++; failures.push(`${c.name} [${JSON.stringify(dsl)}]: ${d}`); }
    else pass++;
  }

  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(`\nparity: ${pass}/${cases.length} cases matched${fail ? `, ${fail} mismatched` : ''}`);
  process.exit(fail ? 1 : 0);
}

main();
