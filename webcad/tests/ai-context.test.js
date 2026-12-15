// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The AI assistant sends only recent turns: older drawing dumps are dropped and tool
   calls stay paired with their results. Run with: node webcad/tests/ai-context.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'ai.js'), 'utf8');
const m = /  const KEEP_TURNS = 4;\n  function compactHistory[\s\S]*?\n  }\n/.exec(src);
assert.ok(m, 'compactHistory is defined in js/ai.js');
const compact = vm.runInNewContext(m[0] + '; compactHistory', {});
const turn = (n) => [
  { role: 'user', content: 'question ' + n },
  { role: 'assistant', content: [{ type: 'tool_use', id: 't' + n, name: 'get_drawing_info', input: {} }] },
  { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't' + n, content: 'x'.repeat(1000) }] },
  { role: 'assistant', content: [{ type: 'text', text: 'answer ' + n }] },
];
let h = [];
for (let i = 1; i <= 10; i++) h.push(...turn(i));

const sent = compact(h);
assert.strictEqual(sent[0].role, 'user', 'a sent history starts with a user message');
assert.strictEqual(sent[0].content, 'question 7', 'only the last 4 questions are sent');
assert.strictEqual(sent.filter((m) => typeof m.content === 'string').length, 4, 'four user questions');
const ids = new Set();
for (const m of sent) if (Array.isArray(m.content)) for (const b of m.content) {
  if (b.type === 'tool_use') ids.add(b.id);
  if (b.type === 'tool_result') assert.ok(ids.has(b.tool_use_id), 'every tool result has its tool call in the same window');
}
assert.ok(JSON.stringify(sent).length < JSON.stringify(h).length / 2, 'the sent history is less than half of the full chat');
assert.strictEqual(compact(turn(1)).length, 4, 'a short chat is sent unchanged');
assert.strictEqual(h.length, 40, 'the stored history is not modified');
console.log('ai-context: all checks passed');
