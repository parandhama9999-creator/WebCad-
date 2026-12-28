// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The Symbols window: drafting, geometric tolerance, mathematics, Greek, powers and fractions, arrows, money, units, shapes, marks,
 * electrical and any other sign by its number. A click puts the sign where text is being written (text editor, command line, a field
 * of a window); when nothing is being written it is placed in the drawing as a text. */
(() => {
  'use strict';
  const T = `Drafting
⌀ diameter|Ø diameter, letter|° degree|± plus or minus|∓ minus or plus|□ square|■ square, filled|⌴ counterbore, spot face|⌵ countersink|↧ depth|⌒ arc length|⌓ profile of a surface|⏢ slope, trapezoid|⌲ conical taper|⌳ slope|∠ angle|∟ right angle|⟂ perpendicular|∥ parallel|℄ centre line|⅊ property line|✕ places, times|× times|⎯ line|⌖ position|℮ estimated|▽ surface finish|▼ surface finish, filled|△ triangle, revision|◁ first angle|▷ third angle|⊕ projection
Geometric tolerance
⏤ straightness|⏥ flatness|○ circularity|⌭ cylindricity|⌒ profile of a line|⌓ profile of a surface|∠ angularity|⟂ perpendicularity|∥ parallelism|⌖ position|◎ concentricity|⌯ symmetry|↗ circular runout|⌰ total runout|Ⓜ maximum material|Ⓛ least material|Ⓢ regardless of feature size|Ⓕ free state|Ⓟ projected zone|Ⓣ tangent plane|Ⓤ unequal profile|Ⓔ envelope|Ⓘ independency|Ⓡ reciprocity|↔ between|⟲ all around|⌀ diameter|□ square
Mathematics
+ plus|− minus|× times|÷ divided by|= equal|≠ not equal|≈ about equal|≅ congruent|≡ identical|∼ similar|< less|> greater|≤ less or equal|≥ greater or equal|≪ much less|≫ much greater|∝ proportional|∞ infinity|√ square root|∛ cube root|∜ fourth root|∑ sum|∏ product|∫ integral|∬ double integral|∮ contour integral|∂ partial|∆ increment|∇ nabla|∅ empty set|∈ element of|∉ not element of|∩ intersection|∪ union|⊂ subset|⊃ superset|⊆ subset or equal|∧ and|∨ or|¬ not|⊕ circled plus|⊗ circled times|∴ therefore|∵ because|∀ for all|∃ there is|⌈ ceiling left|⌉ ceiling right|⌊ floor left|⌋ floor right|% per cent|‰ per mille|· middle dot|∙ dot|′ minute, foot|″ second, inch|‴ triple prime|ℓ length|ℝ real numbers|ℕ natural numbers|ℤ whole numbers
Greek
α alpha|β beta|γ gamma|δ delta|ε epsilon|ζ zeta|η eta|θ theta|ι iota|κ kappa|λ lambda|μ mu|ν nu|ξ xi|ο omicron|π pi|ρ rho|σ sigma|ς final sigma|τ tau|υ upsilon|φ phi|χ chi|ψ psi|ω omega|Α Alpha|Β Beta|Γ Gamma|Δ Delta|Ε Epsilon|Ζ Zeta|Η Eta|Θ Theta|Ι Iota|Κ Kappa|Λ Lambda|Μ Mu|Ν Nu|Ξ Xi|Ο Omicron|Π Pi|Ρ Rho|Σ Sigma|Τ Tau|Υ Upsilon|Φ Phi|Χ Chi|Ψ Psi|Ω Omega|ϕ phi, straight|ϑ theta, script|ϵ epsilon, straight
Powers and fractions
⁰ power 0|¹ power 1|² power 2, square|³ power 3, cube|⁴ power 4|⁵ power 5|⁶ power 6|⁷ power 7|⁸ power 8|⁹ power 9|⁺ power plus|⁻ power minus|⁼ power equal|⁽ power bracket|⁾ power bracket|ⁿ power n|ⁱ power i|₀ index 0|₁ index 1|₂ index 2|₃ index 3|₄ index 4|₅ index 5|₆ index 6|₇ index 7|₈ index 8|₉ index 9|₊ index plus|₋ index minus|₌ index equal|ₐ index a|ₑ index e|ₒ index o|ₓ index x|ₙ index n|½ one half|⅓ one third|⅔ two thirds|¼ one quarter|¾ three quarters|⅕ one fifth|⅖ two fifths|⅗ three fifths|⅘ four fifths|⅙ one sixth|⅚ five sixths|⅛ one eighth|⅜ three eighths|⅝ five eighths|⅞ seven eighths|⁄ fraction line|⅟ one over
Arrows
← left|→ right|↑ up|↓ down|↔ left and right|↕ up and down|↖ up left|↗ up right|↘ down right|↙ down left|⇐ double left|⇒ double right|⇑ double up|⇓ double down|⇔ double both|⟵ long left|⟶ long right|⟷ long both|↦ from bar|↵ return|↺ turn left|↻ turn right|⟲ turn left, open|⟳ turn right, open|⇄ right over left|⇅ up and down|⇌ balance|➔ heavy right|➜ round tip right|➤ arrowhead right|▲ solid up|▼ solid down|◀ solid left|▶ solid right|⤓ down to bar|⤒ up to bar|⇥ right to bar|⇤ left to bar
Units
Å angstrom|µ micro|Ω ohm|℧ siemens|℃ degree Celsius|℉ degree Fahrenheit|K kelvin|㎜ mm|㎝ cm|㎞ km|㎡ m²|㎥ m³|㎟ mm²|㎣ mm³|㎠ cm²|㎤ cm³|㎏ kg|㎎ mg|㎍ µg|㎖ ml|㎐ Hz|㎑ kHz|㎒ MHz|㎓ GHz|㎩ Pa|㎪ kPa|㎫ MPa|㎬ GPa|㏀ kΩ|㏁ MΩ|㎾ kW|㎿ MW|㎸ kV|㎃ mA|㎂ µA|㎌ µF|㏈ dB|㎰ ps|㎲ µs|㎳ ms|㎧ m/s|㎨ m/s²|㎭ rad|㏄ cc
Money
₹ rupee|$ dollar|€ euro|£ pound|¥ yen, yuan|¢ cent|₩ won|₽ rouble|₺ lira|₫ dong|₱ peso|₪ shekel|฿ baht|₦ naira|₴ hryvnia|₿ bitcoin|₨ rupees|¤ currency
Shapes
● circle, filled|○ circle|◉ circle with dot|◎ two circles|◌ dotted circle|◐ half left|◑ half right|■ square, filled|□ square|▢ round square|▣ square in square|▤ lines across|▥ lines down|▦ grid|▧ hatched|▨ hatched|▩ cross hatched|▬ bar|▭ rectangle|▮ upright, filled|▯ upright|▰ slanted, filled|▱ slanted|▲ triangle, filled|△ triangle|▶ triangle right|▷ triangle right, open|▼ triangle down|▽ triangle down, open|◀ triangle left|◁ triangle left, open|◆ diamond, filled|◇ diamond|◈ diamond in diamond|⬟ pentagon|⬠ pentagon, open|⬢ hexagon|⬡ hexagon, open|★ star|☆ star, open|✦ star of four|✚ heavy cross|⬤ large circle|◯ large circle, open
Marks
✓ tick|✔ tick, heavy|✗ cross|✘ cross, heavy|☐ box|☑ box, ticked|☒ box, crossed|• bullet|◦ bullet, open|‣ bullet, pointed|⁃ dash bullet|§ section|¶ paragraph|† dagger|‡ double dagger|※ reference|© copyright|® registered|™ trade mark|℗ sound recording|№ number|℡ telephone|☎ telephone|✉ letter|⚠ warning|⚡ high voltage|☢ radiation|☣ biohazard|☠ poison|♻ recycling|⚙ gear|⚒ tools|✂ scissors|✎ pencil|☼ light|☀ sun|❄ frost|☂ umbrella, keep dry|♀ female, threaded inside|♂ male, threaded outside|♿ wheelchair|❶ one|❷ two|❸ three|❹ four|❺ five|❻ six|❼ seven|❽ eight|❾ nine|❿ ten|① one|② two|③ three|④ four|⑤ five|⑥ six|⑦ seven|⑧ eight|⑨ nine|⑩ ten|Ⓐ A|Ⓑ B|Ⓒ C|Ⓓ D
Electrical
⏚ earth|⏛ fuse|⏦ alternating current|⎓ direct current|⎍ pulse|∿ sine wave|⌁ electric arrow|⚡ high voltage|⎌ undo, open delta|⏻ power|⏼ power on and off|⭘ power off|⏽ power on|⏾ standby|⌇ wavy line|Ω ohm|℧ siemens|φ phase|Δ delta connection|Y star connection|~ alternating|⎋ broken circle, exit|⎔ software function|⎈ helm|⏸ pause|⏹ stop|⏺ record|⏵ play
Letters and dashes
– dash|— long dash|‑ dash that keeps together|… three dots|“ quote open|” quote close|‘ single open|’ single close|« quote open|» quote close|„ low quote|¡ exclamation|¿ question|À A|Á A|Â A|Ã A|Ä A|Å A|Æ AE|Ç C|È E|É E|Ê E|Ë E|Ì I|Í I|Î I|Ï I|Ñ N|Ò O|Ó O|Ô O|Õ O|Ö O|Œ OE|Š S|Ù U|Ú U|Û U|Ü U|Ý Y|Ž Z|ß ss|à a|á a|â a|ã a|ä a|å a|æ ae|ç c|è e|é e|ê e|ë e|ì i|í i|î i|ï i|ñ n|ò o|ó o|ô o|õ o|ö o|ø o|œ oe|š s|ù u|ú u|û u|ü u|ý y|ÿ y|ž z|ı i without dot|ł l|Ł L`;
  const SETS = []; { const l = T.split('\n'); for (let i = 0; i < l.length; i += 2) SETS.push({ name: l[i], list: l[i + 1].split('|').map((s) => { const ch = [...s][0]; return { ch, name: s.slice(ch.length + 1) }; }) }); }

  const KEY = 'cadora-symbols-recent', loadRecent = () => { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter((c) => typeof c === 'string').slice(0, 24) : []; } catch (e) { return []; } };
  let recent = loadRecent(), tab = 0, box = null, field = null;
  const nameOf = (ch) => { for (const s of SETS) for (const q of s.list) if (q.ch === ch) return q.name; return ''; };
  const code = (ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

  /* has this computer a font with the sign: compared with the box that is drawn for a sign no font has */
  const known = new Map(); let cx = null, none = null;
  function drawable(ch) {
    if (known.has(ch)) return known.get(ch); let ok = true;
    try {
      cx = cx || Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d', { willReadFrequently: true });
      const pic = (s) => { cx.clearRect(0, 0, 40, 40); cx.font = '24px Arial, Helvetica, sans-serif'; cx.textBaseline = 'middle'; cx.fillText(s, 4, 20); const d = cx.getImageData(0, 0, 40, 40).data; let h = 0; for (let i = 3; i < d.length; i += 4) h = (h * 31 + d[i]) | 0; return h; };
      if (none == null) none = [pic('\u0378'), pic('\u{10FFFD}'), pic('')]; ok = !none.includes(pic(ch));
    } catch (e) { ok = true; }
    known.set(ch, ok); return ok;
  }

  function build() {
    box = document.createElement('div'); box.id = 'palSymbols'; box.className = 'palette'; box.hidden = true;
    box.innerHTML = `<div class="pal-head"><span>SYMBOLS</span><button class="pal-close" title="Close">×</button></div><div class="pal-body sy">
      <div class="sy-top"><select id="syTab" aria-label="Kind of symbol">${SETS.map((s, i) => `<option value="${i}">${s.name}</option>`).join('')}</select><input id="syFind" type="search" placeholder="Find: diameter, 2205 …" aria-label="Find a symbol" autocomplete="off" spellcheck="false"></div>
      <div id="syRecent" class="sy-grid sy-recent" aria-label="Used last"></div><div id="syGrid" class="sy-grid"></div>
      <div class="sy-foot"><span id="syShow" class="sy-show"></span><span id="syName" class="muted small">Click a sign to insert it.</span></div></div>`;
    document.getElementById('viewport-wrap')?.append(box); if (!box.parentNode) document.querySelector('.palette').parentNode.append(box);
    box.querySelector('.pal-close').onclick = () => toggle(false);
    box.addEventListener('mousedown', (ev) => { if (ev.target.closest('.sy-grid button')) ev.preventDefault(); });      // the place where text is written keeps the cursor
    box.addEventListener('pointerdown', () => { if (window.WebCAD && WebCAD.togglePalette) box.style.zIndex = ''; raise(); });
    box.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') { ev.preventDefault(); toggle(false); } else if (ev.key === 'Enter' && ev.target.id === 'syFind') { const b = box.querySelector('#syGrid button'); if (b) insert(b.dataset.ch); } });
    box.querySelector('#syTab').onchange = (ev) => { tab = +ev.target.value; box.querySelector('#syFind').value = ''; fill(); };
    box.querySelector('#syFind').oninput = fill;
    const over = (ev) => { const b = ev.target.closest && ev.target.closest('.sy-grid button'); if (!b) return; box.querySelector('#syShow').textContent = b.dataset.ch; box.querySelector('#syName').textContent = `${nameOf(b.dataset.ch) || 'sign'}  ${code(b.dataset.ch)}${drawable(b.dataset.ch) ? '' : ' (no font of this computer has it)'}`; };
    box.addEventListener('mouseover', over); box.addEventListener('focusin', over);
    box.addEventListener('click', (ev) => { const b = ev.target.closest('.sy-grid button'); if (b) insert(b.dataset.ch); });
  }
  const raise = () => { let z = 30; for (const b of document.querySelectorAll('.palette, #mtEditor')) if (b !== box) z = Math.max(z, parseInt(getComputedStyle(b).zIndex, 10) || 0); box.style.zIndex = z + 1; };
  const buttons = (l) => l.map((q) => `<button type="button" data-ch="${q.ch}" title="${q.name || code(q.ch)}"${drawable(q.ch) ? '' : ' class="off"'}>${q.ch}</button>`).join('').replace(/data-ch="([<>&])"/g, (m, c) => `data-ch="&#${c.charCodeAt(0)};"`);
  function found(q) {
    q = q.trim().toLowerCase(); const seen = new Set(), out = [], put = (x) => { if (!seen.has(x.ch)) { seen.add(x.ch); out.push(x); } };
    const hex = /^(?:u\+|\\u\+?|0x)?([0-9a-f]{3,6})$/.exec(q), n = hex ? parseInt(hex[1], 16) : 0;
    for (const s of SETS) for (const x of s.list) if (x.ch === q || x.name.toLowerCase().includes(q)) put(x);
    if ([...q].length === 1) put({ ch: [...q][0], name: '' });
    if (n >= 0x20 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) && !(n >= 0x7f && n < 0xa0)) put({ ch: String.fromCodePoint(n), name: nameOf(String.fromCodePoint(n)) });
    return out;
  }
  function fill() {
    const q = box.querySelector('#syFind').value; box.querySelector('#syTab').value = tab;
    const l = q.trim() ? found(q) : SETS[tab].list, g = box.querySelector('#syGrid'); g.innerHTML = buttons(l) || '<span class="muted small">Nothing found.</span>';
    const r = box.querySelector('#syRecent'); r.innerHTML = buttons(recent.map((ch) => ({ ch, name: nameOf(ch) }))); r.hidden = !recent.length;
  }

  /* the field of a window or the command line where the cursor was last */
  document.addEventListener('focusin', (ev) => {
    const t = ev.target; if (box && box.contains(t)) return;
    field = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|)$/.test(t.type))) ? t : null;
  });
  const asksText = () => /text|string|prompt|name|value|title/i.test((window.WebCAD && WebCAD.prompt) || '');
  function insert(ch) {
    recent = [ch, ...recent.filter((c) => c !== ch)].slice(0, 24); try { localStorage.setItem(KEY, JSON.stringify(recent)); } catch (e) { /* private window */ }
    const put = (t) => { t.focus(); const a = t.selectionStart == null ? t.value.length : t.selectionStart, b = t.selectionEnd == null ? a : t.selectionEnd; t.setRangeText(ch, a, b, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); };
    const W = window.WebCAD, line = document.getElementById('cmd');
    if (W.textEdit && W.textEdit.active()) W.textEdit.insert(ch);
    else if (field && field !== line && field.isConnected && field.offsetParent) put(field);
    else if (W.busy && line && asksText()) put(line);
    else if (W.busy && !placing) { W.api.log('Finish the running command first, or place the cursor in a text.', 'err'); }
    else place(ch);
    fill();
  }
  let placing = false, sign = '';
  const isPt = (r) => r && typeof r.x === 'number';
  function* PLACE(api) {
    placing = true;
    try {
      let h = api.S.textHeight, rot = 0;
      for (;;) {
        api.preview = (c) => [{ type: 'text', x: c.x, y: c.y, h, rot, text: sign, align: 'center', style: api.S.textStyle }];
        const p = yield { type: 'point', prompt: `Specify the place of ${sign} <done>`, options: ['Height', 'Rotation'], default: { done: true } };
        if (p && p.option === 'Height') { const v = yield { type: 'distance', prompt: `Specify height <${Ent.fmt(h)}>`, default: h }; if (typeof v === 'number' && v > 0) { h = v; api.S.textHeight = v; } continue; }
        if (p && p.option === 'Rotation') { const v = yield { type: 'angle', prompt: 'Specify rotation angle', default: 0 }; if (typeof v === 'number') rot = v * Math.PI / 180; continue; }
        if (!isPt(p)) return;
        api.add({ type: 'text', x: p.x, y: p.y, h, rot, text: sign, align: 'center', style: api.S.textStyle });
      }
    } finally { placing = false; }
  }
  function place(ch) { sign = ch; if (placing) return; WebCAD.submit('-SYMBOL'); }
  Object.assign(Commands.defs, { '-SYMBOL': [function* (api) { if (!sign) sign = '⌀'; yield* PLACE(api); }, 'Places the symbol chosen last in the drawing'] });

  function toggle(on) {
    if (!box) build(); const show = on == null ? box.hidden : on; box.hidden = !show;
    if (show) { fill(); raise(); if (!box.dataset.placed) { box.dataset.placed = '1'; const p = box.parentNode.getBoundingClientRect(); box.style.left = Math.max(8, p.width - box.offsetWidth - 24) + 'px'; box.style.top = '16px'; } const p = box.parentNode.getBoundingClientRect(); if (box.offsetLeft > p.width - 60) box.style.left = Math.max(0, p.width - box.offsetWidth - 8) + 'px'; if (box.offsetTop > p.height - 60) box.style.top = Math.max(0, p.height - box.offsetHeight - 8) + 'px'; }
    else if (window.WebCAD && WebCAD.textEdit && WebCAD.textEdit.active()) WebCAD.textEdit.focus(); else { const c = document.getElementById('cmd'); if (c) c.focus({ preventScroll: true }); }
  }
  window.SymbolPanel = { toggle, insert, SETS, drawable, found };
})();
