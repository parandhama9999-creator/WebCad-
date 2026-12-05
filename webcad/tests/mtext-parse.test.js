/* Node tests for the MTEXT formatting parser. Run: node tests/mtext-parse.test.js */
'use strict';

const assert = require('assert');
const MText = require('../js/mtext.js');

function one(src) {
  const p = MText.parse(src);
  assert.strictEqual(p.length, 1, `expected one paragraph for ${JSON.stringify(src)}`);
  return p[0];
}
function first(src) {
  const p = one(src);
  assert.ok(p.length, `expected at least one run for ${JSON.stringify(src)}`);
  return p[0];
}
function lastRun(src) {
  const p = one(src);
  return p[p.length - 1];
}

let run;

/* ---- stacked fractions ---- */
run = first('\\S1^2;');
assert.deepStrictEqual(run.stack, { num: '1', den: '2', kind: 'none' });

run = first('\\S1/2;');
assert.deepStrictEqual(run.stack, { num: '1', den: '2', kind: 'bar' });

run = first('\\Sa#b;');
assert.deepStrictEqual(run.stack, { num: 'a', den: 'b', kind: 'diag' });

/* The reported dimension override: base measurement plus a stacked tolerance. */
(function () {
  const p = one('60°\\S±1°;');
  assert.strictEqual(p.length, 2);
  assert.strictEqual(p[0].text, '60°');
  assert.ok(p[1].stack, 'the \\S tolerance must become a stack run');
  assert.strictEqual(p[1].stack.num, '±1°');
  assert.strictEqual(p[1].stack.den, '');
  assert.strictEqual(MText.plain('60°\\S±1°;'), '60°±1°');
})();

/* Text after a stack stays on the same line. */
(function () {
  const p = one('\\S1/2; mm');
  assert.ok(p[0].stack);
  assert.strictEqual(p[1].text, ' mm');
})();

/* ---- paragraph break ---- */
(function () {
  const p = MText.parse('one\\Ptwo');
  assert.strictEqual(p.length, 2);
  assert.strictEqual(p[0][0].text, 'one');
  assert.strictEqual(p[1][0].text, 'two');
  assert.strictEqual(MText.plain('one\\Ptwo'), 'one\ntwo');
})();

/* ---- non-breaking space ---- */
assert.strictEqual(first('a\\~b').text, 'a\u00a0b');

/* ---- under/over/strike on and off ---- */
run = first('\\Lunder\\lplain');
assert.strictEqual(run.underline, true);
run = lastRun('\\Lunder\\lplain');
assert.strictEqual(run.underline, false);

run = first('\\Oover\\oplain');
assert.strictEqual(run.overline, true);
run = lastRun('\\Oover\\oplain');
assert.strictEqual(run.overline, false);

run = first('\\Kstrike\\kplain');
assert.strictEqual(run.strike, true);
run = lastRun('\\Kstrike\\kplain');
assert.strictEqual(run.strike, false);

/* ---- font, height, colour, width factor and alignment ---- */
run = first('\\fArial|b1|i0;text');
assert.strictEqual(run.font, 'Arial');
assert.strictEqual(run.bold, true);
assert.strictEqual(run.italic, false);

run = first('\\H5;text');
assert.strictEqual(run.height, 5);

run = first('\\H2x;text');
assert.strictEqual(run.relHeight, 2);
assert.strictEqual(run.height, null);

run = first('\\C1;text');
assert.strictEqual(run.colorIndex, 1);

run = first('\\c#ff8800;text');
assert.strictEqual(run.color, '#ff8800');

run = first('\\W1.25;text');
assert.strictEqual(run.width, 1.25);

run = first('\\A0;bottom');
assert.strictEqual(run.align, 0);
run = first('\\A1;middle');
assert.strictEqual(run.align, 1);
run = first('\\A2;top');
assert.strictEqual(run.align, 2);

/* ---- literal escapes ---- */
assert.strictEqual(first('a\\\\b').text, 'a\\b');
assert.strictEqual(first('\\{x\\}').text, '{x}');

/* ---- %% control codes ---- */
assert.strictEqual(first('45%%d').text, '45°');
assert.strictEqual(first('%%p0.1').text, '±0.1');
assert.strictEqual(first('%%c20').text, 'Ø20');
assert.strictEqual(first('100%%%').text, '100%');
assert.strictEqual(first('%%065').text, 'A');

/* ---- unsupported codes are stripped, never printed ---- */
assert.strictEqual(first('a\\Zb').text, 'ab');
assert.strictEqual(first('a\\Zparams;b').text, 'ab');
assert.strictEqual(one('\\Q15;oblique')[0].text, 'oblique');
assert.strictEqual(one('\\T1.5;tracked')[0].text, 'tracked');
assert.strictEqual(one('\\pxqc;paragraph')[0].text, 'paragraph');

/* ---- grouping braces and real newlines ---- */
assert.strictEqual(first('{grouped}').text, 'grouped');
(function () {
  const p = MText.parse('first\nsecond');
  assert.strictEqual(p.length, 2);
  assert.strictEqual(p[1][0].text, 'second');
})();

/* Scoped braces restore formatting and \pxqc sets paragraph alignment */
(function () {
  const p = MText.parse('{\\C1;Red} Normal');
  assert.strictEqual(p[0].length, 2);
  assert.strictEqual(p[0][0].colorIndex, 1);
  assert.strictEqual(p[0][1].colorIndex, null);

  const centered = MText.parse('\\pxqc;\\fArial|b1|i0|c0|p34;TAD\\PAEROSPACE');
  assert.strictEqual(centered[0][0].paraAlign, 'center');
  assert.strictEqual(centered[0][0].bold, true);
  assert.strictEqual(MText.plain('\\pxqc;\\fArial|b1|i0|c0|p34;TAD\\PAEROSPACE'), 'TAD\nAEROSPACE');
})();

console.log('mtext-parse: all assertions passed');
