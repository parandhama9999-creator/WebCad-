// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Precise Text-to-Drawing: validate the AI geometry JSON, auto-asking for fixes. */
'use strict';

(() => {
const MAX_RETRIES = 2;

const VALIDATOR_SYSTEM = `You are a precise CAD drafter inside WebCAD. You receive a drawing request and output ONLY a JSON object conforming to the WebCAD precise geometry schema (units, layers, entities, dimensions, expected, assumptions, questions).

Rules:
- Output ONLY the JSON object. No commands, no prose.
- Never invent a dimension. If any required size, position, count or unit is missing from the user text, put a question in "questions" and output NO entities.
- Never use expressions or strings in numeric fields; every numeric field must be a JSON number.
- Put every number the user stated into "expected".

If you receive validation errors, fix them and reply with the FULL corrected JSON again. "Fix these errors and resend the full JSON".`;

async function validateDrawing(userText, history) {
  let messages = (history || []).concat([{ role: 'user', text: userText }]);
  let spec = null;
  let errors = [];
  let attempts = 0;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const reply = await AIProviders.complete({ system: VALIDATOR_SYSTEM, messages, json: true, temperature: 0, maxTokens: 2000 });
    const parsed = AIProviders.extractJSON(reply);
    spec = parsed;
    const v = (typeof WebCADAISchema !== 'undefined' && WebCADAISchema) ? WebCADAISchema.validateSpec(parsed) : { ok: false, errors: ['validator unavailable'] };
    if (v.ok) return { ok: true, spec: parsed, errors: [], attempts: attempt };
    errors = v.errors || ['validation failed'];
    if (attempt === MAX_RETRIES) break;
    messages = messages.concat([
      { role: 'assistant', text: reply },
      { role: 'user', text: 'Fix these errors and resend the full JSON:\n' + errors.join('\n') },
    ]);
  }
  return { ok: false, spec, errors, attempts: MAX_RETRIES };
}

/* ---------------- compact DSL path (the default Text-to-Drawing path) ---------------- */
function stripFences(text) {
  return String(text == null ? '' : text).replace(/^\s*```(?:dsl|text)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
}

async function completeDSL(messages, opts) {
  const D = (typeof WebCADT2DDSL !== 'undefined' && WebCADT2DDSL) || globalThis.WebCADT2DDSL;
  if (!D) throw new Error('The DSL module is not loaded.');
  const reply = await AIProviders.complete({
    system: D.SYSTEM_PROMPT,
    messages,
    temperature: opts && opts.temperature != null ? opts.temperature : 0,
    maxTokens: opts && opts.maxTokens != null ? opts.maxTokens : 300,
    cache: true,
  });
  return stripFences(reply);
}

async function generateDSL(userText, history, opts) {
  const o = opts || {};
  const D = (typeof WebCADT2DDSL !== 'undefined' && WebCADT2DDSL) || globalThis.WebCADT2DDSL;
  if (!D) return { ok: false, stage: 'module', errors: ['The DSL module is not loaded.'], raw: '' };
  const context = o.context ? `\nExisting selected geometry: ${o.context}` : '';
  const messages = (history || []).concat([{ role: 'user', text: String(userText || '') + context }]);
  let raw = '';
  try {
    raw = await completeDSL(messages, o);
  } catch (e) {
    return { ok: false, stage: 'request', errors: [String((e && e.message) || e)], raw: '' };
  }
  const built = await D.buildAsync(raw);
  if (!built.ok) return { ok: false, stage: 'dsl', errors: built.errors || ['The model did not return valid DSL.'], raw, dsl: raw };
  return { ok: true, stage: 'ok', ...built, raw };
}

/* One repair round only. The caller decides when X checks failed. */
async function repairDSL(previousDSL, mismatches, opts) {
  const o = opts || {};
  const D = (typeof WebCADT2DDSL !== 'undefined' && WebCADT2DDSL) || globalThis.WebCADT2DDSL;
  if (!D) return { ok: false, stage: 'module', errors: ['The DSL module is not loaded.'], raw: '' };
  const list = (mismatches || []).map((m) => `- ${m}`).join('\n');
  const prompt = `Fix this WebCAD DSL. One line per mismatch follows, then the previous DSL. Return the corrected DSL only.\nMismatches:\n${list}\nPrevious DSL:\n${previousDSL}`;
  let raw = '';
  try {
    raw = await completeDSL([{ role: 'user', text: prompt }], o);
  } catch (e) {
    return { ok: false, stage: 'request', errors: [String((e && e.message) || e)], raw: '' };
  }
  const built = await D.buildAsync(raw);
  if (!built.ok) return { ok: false, stage: 'dsl', errors: built.errors || ['The model did not return valid DSL.'], raw, dsl: raw };
  return { ok: true, stage: 'ok', ...built, raw };
}

const api = { MAX_RETRIES, VALIDATOR_SYSTEM, validateDrawing, generateDSL, repairDSL, stripFences };
const g = typeof window !== 'undefined' ? window : globalThis;
g.WebCADAIValidate = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
