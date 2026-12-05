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
    const reply = await AIProviders.complete({ system: VALIDATOR_SYSTEM, messages, json: true });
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

const api = { MAX_RETRIES, VALIDATOR_SYSTEM, validateDrawing };
const g = typeof window !== 'undefined' ? window : globalThis;
g.WebCADAIValidate = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
