// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant tests: router routing (30+ expected-route cases), checker rules,
 * selection filters, BOM counts, help lookup, error table, script guard. Offline, stubbed LLM.
 * Run: node webcad/tests/assistant/assistant.test.js */
'use strict';
const fs = require('fs');
const path = require('path');

const here = __dirname;
const rj = (rel) => path.join(here, '..', '..', 'js', 'assistant', rel);
const Router = require(rj('router.js'));
const Checker = require(rj('checker.js'));
const Bom = require(rj('bom.js'));
const Select = require(rj('select.js'));
const Errors = require(rj('errors.js'));
const Help = require(rj('help.js'));
const Script = require(rj('script.js'));
const Context = require(rj('context.js'));
const HELP_INDEX = JSON.parse(fs.readFileSync(rj('help-index.json'), 'utf8'));

let pass = 0, fail = 0;
const failedNames = [];
function ok(name, cond, extra) {
  if (cond) { pass++; }
  else { fail++; failedNames.push(name); console.log(`FAIL ${name}${extra ? ' — ' + extra : ''}`); }
}

const ENT = [
  { id: 1, type: 'circle', cx: 0, cy: 0, r: 4, layer: 'HOLES' },
  { id: 2, type: 'circle', cx: 50, cy: 0, r: 15, layer: 'HOLES' },
  { id: 3, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, layer: 'OUTLINE' },
  { id: 4, type: 'line', x1: 0, y1: 10, x2: 0, y2: 10, layer: '0' },
  { id: 5, type: 'circle', cx: 5, cy: 0, r: 4, layer: 'HOLES' },
  { id: 6, type: 'pline', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 0.2 }], closed: false, layer: 'OUTLINE' },
  { id: 7, type: 'circle', cx: 0, cy: 0, r: 4, layer: 'HOLES' },
  { id: 8, type: 'text', x: 0, y: 0, h: 3, text: 'A', layer: 'NOTES' },
  { id: 9, type: 'text', x: 10, y: 0, h: 3, text: 'B', layer: 'NOTES' },
  { id: 10, type: 'text', x: 20, y: 0, h: 3, text: 'C', layer: 'NOTES' },
  { id: 11, type: 'text', x: 30, y: 0, h: 5, text: 'D', layer: 'NOTES' },
  { id: 12, type: 'dim', kind: 'rad', r: 4, text: 'R9', layer: 'DIMS' },
  { id: 13, type: 'insert', name: 'SCREW-HEX-M10x30', x: 0, y: 0, layer: 'FASTENERS', attribs: { THREAD: 'M10' } },
  { id: 14, type: 'insert', name: 'SCREW-HEX-M10x30', x: 20, y: 0, layer: 'FASTENERS', attribs: { THREAD: 'M10' } },
  { id: 15, type: 'insert', name: 'WASHER-M10', x: 40, y: 0, layer: 'FASTENERS' },
  { id: 16, type: 'insert', name: 'CHAIR-01', x: 60, y: 0, layer: 'FURNITURE', attribs: { TYPE: 'Chair' } },
];
const LAYERS = [{ name: '0', color: 7 }, { name: 'HOLES', color: 1 }, { name: 'OUTLINE', color: 7 }, { name: 'NOTES', color: 2 }, { name: 'FASTENERS', color: 5 }];

/* ------------- stub LLM (records prompts; counts as the only "provider") ------------- */
const llmPrompts = [];
async function stubComplete({ system, prompt }) {
  llmPrompts.push({ system, prompt });
  let text = 'stub reply';
  if (system.includes('filter line')) text = 'SELECT type=circle maxSize=10 layer=HOLES';
  else if (system.includes('ONLY JavaScript') || system.includes('cad.*')) text = prompt.includes('evil') ? "require('fs');\nwindow.location = 'x';\ncad.circle(0, 0, 5);" : "cad.layer('AI', 6);\ncad.circle(0, 0, 10);";
  else if (system.includes('command failed')) text = 'FILLET needs two lines meeting at a corner; pick two lines that share an endpoint.';
  else if (system.includes('command entries')) text = 'Use CIRCLE, then enter the centre point and radius.';
  return { text, usage: { input: 120, output: 30 } };
}

function makeRouter(extra) {
  return Router.createRouter(Object.assign({
    getEntities: () => ENT,
    getLayers: () => LAYERS,
    helpIndex: HELP_INDEX,
    completeLLM: stubComplete,
    contextLine: () => 'cmd=idle units=mm layer=HOLES sel=2 (circle×2) err="boom"',
    dev: () => false,
  }, extra || {}));
}

(async () => {
  /* ---------------- A. routing table (expected route per message) ---------------- */
  const ROUTING = [
    ['check the drawing', 'checker'],
    ['check the drawing for problems', 'checker'],
    ['validate this drawing', 'checker'],
    ["what's wrong with this drawing", 'checker'],
    ['give me a BOM', 'bom'],
    ['bill of materials please', 'bom'],
    ['count the blocks', 'bom'],
    ['count fasteners', 'bom'],
    ['select circles under 10 mm on HOLES layer', 'select'],
    ['select all lines longer than 50', 'select'],
    ['select red text', 'select'],
    ['pick inserts on layer FASTENERS', 'select'],
    ['select circles with diameter exactly 8', 'select'],
    ['select everything between 10 and 20 mm', 'select'],
    ['how do I draw a circle?', 'help'],
    ['how do I fillet two lines?', 'help'],
    ['what does PLINE do?', 'help'],
    ['what does the DLI command do?', 'help'],
    ['can I mirror text?', 'help'],
    ['Draw a circle r50 at 0,0', 't2d-local'],
    ['rect 200x120', 't2d-local'],
    ['create a rectangle 300 by 200', 't2d-local'],
    ['make a plate 200 x 120 mm, 10 mm corner radius, four d12 holes 15 mm from each edge', 't2d-local'],
    ['make a flange with a bore', 't2d-create'],
    ['draw a flange od150 bore60', 't2d-create'],
    ['write a script to draw a grid of holes', 'llm-script'],
    ['automate placing fasteners with a script', 'llm-script'],
    ['select the ones near the edge', 'llm-select'],
    ['Unknown command "ZZZ". Press F1 for a list', 'error-known'],
    ['why did it say Invalid option keyword?', 'error-known'],
    ['cannot delete: layer contains objects and cannot be deleted', 'error-known'],
    ['FILLET failed with Error: radius too large for segments', 'error-unknown'],
    ["why didn't OFFSET work when I clicked?", 'error-unknown'],
    ['hello, who are you?', 'llm'],
    ['tell me a joke', 'llm'],
    ['explain this drawing to me', 'help'],
  ];
  const router = makeRouter();
  let localClassified = 0;
  for (const [text, expected] of ROUTING) {
    let route = '';
    try { route = router.classify(text).route; } catch (e) { route = 'threw:' + e.message; }
    if (['checker', 'bom', 'select', 'error-known', 'help', 't2d-local'].includes(route)) localClassified++;
    ok(`route "${text.slice(0, 44)}" -> ${expected}`, route === expected, `got ${route}`);
  }

  /* ---------------- B. handle(): checker / bom / select / docs (zero LLM) ---------------- */
  llmPrompts.length = 0;
  const rc = await makeRouter().handle('check the drawing');
  ok('handle checker route', rc.route === 'checker');
  ok('handle checker found duplicate', rc.issues.some((i) => i.rule === 'duplicate' && i.entityId === 7));
  ok('handle checker found overlap', rc.issues.some((i) => i.rule === 'overlap'));
  ok('handle checker found zero-length #4', rc.issues.some((i) => i.rule === 'zero-length' && i.entityId === 4));
  ok('handle checker found layer-0 #4', rc.issues.some((i) => i.rule === 'layer-0' && i.entityId === 4));
  ok('handle checker found open-profile #6', rc.issues.some((i) => i.rule === 'open-profile' && i.entityId === 6));
  ok('handle checker found text-height #11', rc.issues.some((i) => i.rule === 'text-height' && i.entityId === 11));
  ok('handle checker found dim-mismatch #12', rc.issues.some((i) => i.rule === 'dim-mismatch' && i.entityId === 12));
  ok('checker used no LLM', llmPrompts.length === 0);

  const clean = [
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: 'OUTLINE' },
    { id: 2, type: 'circle', cx: 30, cy: 30, r: 5, layer: 'HOLES' },
    { id: 3, type: 'text', x: 0, y: 0, h: 3, text: 'A', layer: 'NOTES' },
    { id: 4, type: 'text', x: 0, y: 5, h: 3, text: 'B', layer: 'NOTES' },
    { id: 5, type: 'text', x: 0, y: 10, h: 3, text: 'C', layer: 'NOTES' },
  ];
  ok('checker clean drawing -> no issues', Checker.check(clean).length === 0, JSON.stringify(Checker.check(clean)));

  const rb = await makeRouter().handle('give me a BOM');
  const screw = rb.rows.find((r) => r.name === 'SCREW-HEX-M10x30');
  const washer = rb.rows.find((r) => r.name === 'WASHER-M10');
  const chair = rb.rows.find((r) => r.name === 'CHAIR-01');
  ok('bom total 4 inserts', rb.total === 4);
  ok('bom screws counted 2 as fastener', !!screw && screw.count === 2 && screw.kind === 'fastener' && screw.attribs.THREAD === 'M10');
  ok('bom washer fastener', !!washer && washer.kind === 'fastener');
  ok('bom chair is block', !!chair && chair.kind === 'block' && chair.count === 1);
  ok('bom csv header + rows', rb.csv.startsWith('Name,Kind,Count,Attributes') && rb.csv.includes('SCREW-HEX-M10x30,fastener,2'));
  ok('bom used no LLM', llmPrompts.length === 0);

  const rs = await makeRouter().handle('select circles under 10 mm on HOLES layer');
  ok('select route + filter', rs.route === 'select' && rs.filter.types[0] === 'circle' && rs.filter.maxSize === 10 && rs.filter.layer === 'HOLES', JSON.stringify(rs.filter));
  ok('select ids dia<=10 on HOLES', JSON.stringify(rs.ids) === JSON.stringify([1, 5, 7]), JSON.stringify(rs.ids));

  const rd = await makeRouter().handle('how do I draw a circle?');
  ok('docs route confident', rd.route === 'docs' && /CIRCLE/.test(rd.answer), rd.route + ' ' + rd.answer);
  ok('docs used no LLM', llmPrompts.length === 0);

  const rl = await makeRouter().handle('Draw a circle r50 at 0,0');
  ok('t2d-local handle', rl.route === 't2d-local' && rl.built.ok === true);
  ok('t2d-local used no LLM', llmPrompts.length === 0);

  /* a slot must be ONE closed pline with bulges - never separate LINE/ARC entities */
  const rSlot = await makeRouter().handle('draw a slot 100x20');
  ok('slot route is the local fast path', rSlot.route === 't2d-local', rSlot.route);
  const slotEnts = (rSlot.built && rSlot.built.spec && rSlot.built.spec.entities) || [];
  ok('slot creates exactly one entity', slotEnts.length === 1, JSON.stringify(slotEnts.map((e) => e.type)));
  ok('slot entity is a closed pline', slotEnts[0] && slotEnts[0].type === 'pline' && slotEnts[0].closed === true, JSON.stringify(slotEnts[0]));
  ok('slot creates no separate LINE/ARC entities', !slotEnts.some((e) => e.type === 'line' || e.type === 'arc'), JSON.stringify(slotEnts.map((e) => e.type)));
  ok('slot has 4 vertices and bulges [0,1,0,1]', slotEnts[0] && slotEnts[0].pts.length === 4 && JSON.stringify(slotEnts[0].bulges) === JSON.stringify([0, 1, 0, 1]), JSON.stringify(slotEnts[0]));
  ok('slot used no LLM', llmPrompts.length === 0);

  /* ---------------- C. handle(): LLM tier (stubbed) ---------------- */
  const rSel = await makeRouter().handle('select the ones near the edge');
  ok('llm-select returns parsed filter + hits', rSel.route === 'llm-select' && rSel.filter.types[0] === 'circle' && JSON.stringify(rSel.ids) === JSON.stringify([1, 5, 7]), JSON.stringify(rSel));

  const rScript = await makeRouter().handle('write a script to draw two circles');
  ok('llm-script valid script accepted by validator', rScript.route === 'llm-script' && rScript.validation.ok === true, JSON.stringify(rScript.validation));
  const rEvil = await makeRouter().handle('write a script to evil things');
  ok('llm-script evil script rejected', rEvil.route === 'llm-script' && rEvil.validation.ok === false && rEvil.validation.problems.some((p) => p.includes('require')), JSON.stringify(rEvil.validation));

  llmPrompts.length = 0;
  const rErr = await makeRouter().handle('FILLET failed with Error: radius too large for segments');
  ok('llm-error route + reply', rErr.route === 'llm-error' && rErr.cmd === 'FILLET' && /two lines/.test(rErr.reply), JSON.stringify(rErr));
  ok('llm-error prompt sends only command + error', llmPrompts.length === 1 && llmPrompts[0].prompt.includes('Command: FILLET') && llmPrompts[0].prompt.includes('radius too large') && !llmPrompts[0].prompt.includes('sel=') && !llmPrompts[0].prompt.includes('SCREW'), llmPrompts[0] && llmPrompts[0].prompt);

  llmPrompts.length = 0;
  const rGen = await makeRouter().handle('tell me about this drawing');
  ok('llm general route', (rGen.route === 'llm' || rGen.route === 'llm-help'), rGen.route);
  ok('context line included when message refers', llmPrompts.some((p) => p.prompt.includes('sel=2')), llmPrompts.map((p) => p.prompt).join(' | ').slice(0, 200));
  llmPrompts.length = 0;
  await makeRouter().handle('tell me a joke');
  ok('no context line for unrelated message', llmPrompts.length === 1 && !llmPrompts[0].prompt.includes('sel='), llmPrompts[0] && llmPrompts[0].prompt);

  /* stats over a mixed session */
  const session = makeRouter();
  for (const t of ['check the drawing', 'give me a BOM', 'how do I draw a circle?', 'select circles under 10 mm', 'tell me a joke', 'write a script to draw a box']) await session.handle(t);
  const st = session.stats();
  ok('session stats: 4 local/docs of 6', st.local + st.docs === 4 && st.llm === 2 && st.handled === 6, JSON.stringify(st));
  ok('session stats tokens tracked', st.tokensIn === 240 && st.tokensOut === 60, JSON.stringify(st));

  /* ---------------- D. pure units ---------------- */
  ok('filter line parse', JSON.stringify(Select.parseFilterLine('SELECT type=circle,line minSize=2 maxSize=10 layer=HOLES color=1')) === JSON.stringify({ types: ['circle', 'line'], minSize: 2, maxSize: 10, layer: 'HOLES', color: 1 }));
  ok('filter line rejects junk', Select.parseFilterLine('not a filter') === null && Select.parseFilterLine('SELECT bogus') === null);
  ok('nl select lines longer than 50', (() => { const f = Select.parseSelect('select all lines longer than 50'); return f && f.types[0] === 'line' && f.minSize === 50; })());
  ok('nl select red text colour', (() => { const f = Select.parseSelect('select red text'); return f && f.color === 1 && f.types.includes('text'); })());
  ok('nl select not triggered otherwise', Select.parseSelect('delete the circles') === null);
  ok('sizeOf circle = diameter', Select.sizeOf({ type: 'circle', r: 4 }) === 8);
  ok('sizeOf line = length', Select.sizeOf({ type: 'line', x1: 0, y1: 0, x2: 3, y2: 4 }) === 5);

  ok('script valid cad script', Script.validateScript("cad.layer('AI', 6);\nfor (let i = 0; i < 3; i++) cad.circle(i * 20, 0, 5);").ok === true);
  ok('script rejects bare call', Script.validateScript('circle(0,0,5);').ok === false);
  ok('script rejects unknown cad method', Script.validateScript('cad.teleport(1,2);').ok === false);
  ok('script rejects window', Script.validateScript("window.alert('x')").ok === false);
  ok('script allows Math', Script.validateScript('cad.circle(Math.floor(1.5), 0, 5);').ok === true);
  ok('script rejects prototype trick', Script.validateScript('cad.circle(0,0,5); x.__proto__ = {};').ok === false);

  ok('errors match unknown command', /spelling/.test(Errors.matchError('Unknown command "ZZZ".') || ''));
  ok('errors match invalid option', /option keywords shown/.test(Errors.matchError('Invalid option keyword.') || ''));
  ok('errors unknown -> null', Errors.matchError('FILLET failed with Error: radius too large') === null);
  ok('errors extractCommand unknown-command', Errors.extractCommand('Unknown command "ZZZ".') === 'ZZZ');

  const hits = Help.search('how do I draw a circle?', HELP_INDEX);
  ok('help search top hit CIRCLE', hits.length >= 1 && hits[0].entry.name === 'CIRCLE', JSON.stringify(hits[0]));
  ok('help search top3 max', hits.length <= 3);
  ok('help confident for circle question', Help.confident(hits) === true);
  const noHits = Help.search('how do I frobnicate the wibble?', HELP_INDEX);
  ok('help not confident for nonsense', Help.confident(noHits) === false);

  ok('context refers detection', Context.refers('fix this circle') === true && Context.refers('why did it fail') === true && Context.refers('tell me a joke') === false);
  ok('context line format', Context.buildLine({ cmd: 'LINE', units: 'mm', layer: 'HOLES', selCount: 2, selTypes: { circle: 2 } }) === 'cmd=LINE units=mm layer=HOLES sel=2 (circle×2)');
  ok('help index generated with real commands', HELP_INDEX.length >= 70 && HELP_INDEX.some((e) => e.name === 'CIRCLE' && e.aliases.includes('C')));

  /* ---------------- report ---------------- */
  const localPct = Math.round((localClassified / ROUTING.length) * 1000) / 10;
  console.log(`\nrouting cases: ${ROUTING.length}, classified local/docs: ${localClassified} (${localPct}%)`);
  console.log(`session handle stats: ${JSON.stringify(st)} -> local ${st.local + st.docs}/${st.handled}, avg tokens/LLM call ${session.avgTokensPerLLMCall()}`);
  console.log(`\n${pass} passed, ${fail} failed${fail ? ' (' + failedNames.join('; ') + ')' : ''}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
