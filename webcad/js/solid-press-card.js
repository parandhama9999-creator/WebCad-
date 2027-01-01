// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The card "Press any shape in 3D" of the Forming Studio: drawn solids or a plain billet, pressed as a whole body by solid-press.js in a worker. */
'use strict';

const SolidPressCard = (() => {
  const ROLE = { billet: 'Workpiece / Billet', punch: 'Upper Punch', die: 'Lower Die Insert', slide: 'Sliding Tool (spring)' };
  const FIELDS = { peeq: ['Plastic strain', '', 2], temp: ['Temperature', '°C', 0], damage: ['Damage (crack risk from 1)', '', 2], stays: ['Stress that stays', 'MPa', 0], tension: ['Tension that stays', 'MPa', 0], spring: ['Spring back', 'mm', 3] }, TOOL = { punch: 'Tension in the punch at the highest load, large pieces', die: 'Tension in the die at the highest load, large pieces' };
  const S = { src: 'drawn', lx: 0, ly: 0, lz: 0, stroke: '', size: 'coarse', tools: 'ring', od: '', fit: '', push: 'down', preload: '', rate: '', travel: '', field: 'peeq', busy: false, said: '', error: '', out: null, stop: null, of: '' };
  const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) && x > 0 ? x : 0; };

  /* solids of the drawing by their role, in millimetres. One solid for each role: the calculation knows a workpiece, a punch, a die and one tool on a spring */
  function drawn(project) {
    const ents = new Map(window.WebCAD.doc.entities.filter((e) => e.type === 'solid' && e.mesh).map((e) => [String(e.id), e])), out = {};
    for (const [k, role] of Object.entries(ROLE)) {
      const l = [...new Set(project.tooling.filter((t) => t.role === role && ents.has(String(t.id))).map((t) => String(t.id)))]; if (l.length > 1) throw new Error(`${l.length} solids have the role "${role}": join them with UNION, or give the role to one only`);
      if (l.length) out[k] = window.AutoStage.meshOf(ents.get(l[0]));
    }
    if (!out.billet) throw new Error(`no solid has the role "${ROLE.billet}". Take the solids in on the page with the tools and give each one its role, or choose a plain billet here`); return out;
  }
  /* does a solid of the drawing have the role of the sliding tool */
  const sliding = (project) => S.src === 'drawn' && project.tooling.some((t) => t.role === ROLE.slide && window.WebCAD.doc.entities.some((e) => e.type === 'solid' && String(e.id) === String(t.id)));
  function specOf(project, stage) {
    const p = stage.params, plain = S.src !== 'drawn', part = plain ? null : drawn(project); let h = S.lz || p.l0;
    if (part) { let lo = Infinity, hi = -Infinity; for (let i = 2; i < part.billet.v.length; i += 3) { lo = Math.min(lo, part.billet.v[i]); hi = Math.max(hi, part.billet.v[i]); } h = hi - lo; }
    const bodies = plain ? { billet: { shape: S.src, lx: S.lx || p.d0, ly: S.src === 'cylinder' ? S.lx || p.d0 : S.ly || p.d0, lz: h }, punch: null, die: null } : { billet: { mesh: part.billet }, punch: part.punch || null, die: part.die || null };
    if (part && part.slide) {
      if (!/^tet/.test(S.size)) throw new Error('a sliding tool needs Tet 3D: choose it under Calculation'); if (!num(S.preload)) throw new Error('give the preload of the spring in N'); if (S.push === 'up' && !num(S.travel)) throw new Error('a floating tool needs its travel in mm');
      bodies.slide = { mesh: part.slide, push: S.push, preloadN: num(S.preload), rateNmm: num(S.rate), ...(num(S.travel) ? { travel: num(S.travel) } : {}) };
    }
    const tools = plain || S.tools === 'none' ? null : { ring: S.tools === 'ring' ? { od: num(S.od), ...(num(S.fit) ? { fitDia: num(S.fit) } : {}) } : false };
    return { ...bodies, tools, matKey: p.matKey, tempC: p.tempC, friction: p.friction, size: { tet: 'coarse', tetfine: 'medium' }[S.size] || S.size, tet: /^tet/.test(S.size), stroke: num(S.stroke) || Math.min(0.75, p.reduction) * h };
  }
  function run(project, stage, render) {
    if (S.busy) return; S.error = ''; S.out = null; if (TOOL[S.field]) S.field = 'peeq'; let spec; try { spec = specOf(project, stage); } catch (x) { S.error = x.message; render(); return; }
    S.busy = true; S.said = `The workpiece is divided into ${spec.tet ? 'tetrahedra' : 'bricks'}…`; S.of = `${spec.punch || spec.die ? 'drawn tools' : 'flat plates'}, stroke ${spec.stroke.toFixed(2)} mm`; const w = new Worker(new URL('js/solid-press-worker.js', document.baseURI).href), end = (error, out) => { w.onmessage = w.onerror = null; w.terminate(); /* what comes late does not count any more */ S.busy = false; S.stop = null; S.error = error; S.out = out; render(); };
    S.stop = () => end('stopped by you', null); w.onerror = (e) => end(e.message || 'the background work did not start', null);
    w.onmessage = (e) => { if (e.data.say) { S.said = e.data.say; const q = document.getElementById('fsPressSay'); if (q) q.textContent = S.said; } else if (e.data.error) end(e.data.error, null); else end('', e.data.result); };
    w.postMessage({ spec, own: window.FeaMaterials && window.FeaMaterials.ownDef ? window.FeaMaterials.ownDef() : null }); render();
  }
  async function show() {
    const V = window.View3D, f = S.field, tool = S.out && (S.out.tools || []).find((t) => t.view && t.kind === f), r = tool ? { X: tool.view.X, skin: tool.view.skin, values: { [f]: tool.view.tension }, max: { [f]: tool.view.tension.reduce((a, b) => Math.max(a, b), 1) }, yieldMPa: 0 } : S.out; if (!r || !r.values[f] || !V || !V.setFeaMesh) return; const s = window.SolidPress.surface(r, f, Ent.mm()), lo = f === 'temp' ? s.values.reduce((a, b) => Math.min(a, b), Infinity) : 0;
    const put = () => V.setFeaMesh(s, { values: s.values, lo, hi: Math.max(lo + 1e-6, r.max[f]), yieldMPa: r.yieldMPa }); let ok = put();
    if (!ok && V.setView) { V.setView('SW Isometric'); for (let i = 0; i < 100 && !ok; i++) { await new Promise((q) => setTimeout(q, 100)); ok = put(); } } if (ok && V.zoomFeaMesh) V.zoomFeaMesh();
  }
  function curve(cv, r) {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height, xm = r.curve[r.curve.length - 1][0], nice = (x) => { const k = Math.pow(10, Math.floor(Math.log10(x / 4))), q = [1, 2, 2.5, 5, 10].find((m) => m * k * 4.5 >= x); return q * k; }, dx = nice(xm), dy = nice(r.peakKN), ym = r.peakKN * 1.1, txt = (v, d) => String(+v.toFixed(d < 0.1 ? 3 : 2)), X = (x) => 46 + ((W - 58) * x) / xm, Y = (y) => H - 26 - ((H - 38) * y) / ym; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.font = '11px sans-serif'; c.strokeStyle = '#ddd'; c.fillStyle = '#333'; c.textAlign = 'right';
    for (let y = 0; y <= ym; y += dy) { c.beginPath(); c.moveTo(46, Y(y)); c.lineTo(W - 12, Y(y)); c.stroke(); c.fillText(txt(y, dy), 41, Y(y) + 4); } c.textAlign = 'center'; for (let x = 0; x <= xm * 1.0001; x += dx) c.fillText(txt(x, dx), X(x), H - 12); c.textAlign = 'left'; c.fillText('kN', 6, 12); c.textAlign = 'right'; c.fillText('mm', W - 4, H - 1);
    c.strokeStyle = '#2a78d6'; c.lineWidth = 2; c.beginPath(); r.curve.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke();
  }
  function told(r) {
    const n = (x, d) => x.toFixed(d), l = [];
    l.push(`${r.reached > 0.9999 ? 'Pressed to the end' : `Stopped at ${Math.round(100 * r.reached)} % of the stroke: ${r.why}`} · ${S.of} · ${r.bricks} ${r.tets ? 'tetrahedra' : 'bricks'}${r.news ? `, body divided anew ${r.news === 1 ? 'once' : `${r.news} times`}` : ''} · ${Math.round(r.seconds)} s`);
    l.push(`Load: ${n(r.endKN, 1)} kN at the end, highest ${n(r.peakKN, 1)} kN · part ${r.size.map((x) => n(x, 2)).join(' × ')} mm`);
    l.push(`Largest strain ${n(r.max.peeq, 2)} · ${n(r.max.temp, 0)} °C · damage ${n(r.max.damage, 2)}${r.max.damage >= 1 ? ' (a crack is likely)' : ''}`);
    if (r.springback) l.push(`Tools taken away: height ${r.springback.height >= 0 ? '+' : ''}${n(r.springback.height, 3)} mm, largest movement ${n(r.springback.far, 3)} mm · stress that stays up to ${n(r.max.stays, 0)} MPa, tension up to ${n(r.max.tension, 0)} MPa`);
    l.push(`Checks: metal ${r.volumeOff >= 0 ? '+' : ''}${n(100 * r.volumeOff, 2)} %${Math.abs(r.meshOff) > 0.035 ? `, the ${r.tets ? 'tetrahedra' : 'bricks'} are a rough picture of this workpiece (${n(100 * Math.abs(r.meshOff), 0)} % of the metal had to be made up)` : ''}, metal in the tools ${n(Math.max(r.deep, r.overlap || 0), 2)} mm`);
    return l;
  }
  /* the tool on the spring: did it stay closed, how hard the metal pushes it, and the spring that holds it */
  function slideLines(r) {
    const q = r.slide, n = (x, d) => x.toFixed(d), N = (x) => `${Math.round(x)} N`, l = []; if (!q || !q.curve.length) return l; const last = q.curve[q.curve.length - 1], far = Math.abs(last[1]);
    if (q.down) {
      const shut = q.curve.slice(q.curve.findIndex(([, y]) => y > q.under - 0.005) + 1), early = q.closed ? Math.ceil(Math.max(0, ...shut.map(([, , spring, metal]) => 1200 * metal - (1000 * spring - q.preloadN))) / 100) * 100 : 0;
      if (!q.closed) l.push(['WARN', `Sliding tool: it came down ${n(far, 2)} mm and did not reach the die, so the metal is not closed in.`]);
      else if (q.opened > 0.02) l.push(['RISK', `Sliding tool: the metal lifts it off the die by ${n(q.opened, 2)} mm. The spring is too weak and flash comes out. The metal pushes with ${n(q.mostKN, 2)} kN, as much as the spring holds; held shut it would be more. Try a preload of ${N(Math.max(early, 2 * q.preloadN))} and press again.`]);
      else if (q.mostKN < 0.01) l.push(['PASS', `Sliding tool: it stays on the die. ${last[3] < -0.05 ? `Rubbing in its bore even pulls it down with ${n(-last[3], 1)} kN, so the metal` : 'The metal'} does not press it up yet, and this says nothing about the spring that a longer stroke needs; the spring gives ${n(last[2], 2)} kN at the end.`]);
      else if (early > q.preloadN) l.push(['WARN', `Sliding tool: it stays on the die, but with little reserve: the metal pushes it up with up to ${n(q.mostKN, 2)} kN, the spring gives ${n(last[2], 2)} kN at the end. A preload of ${N(early)} at the same rate gives 20 % reserve on the whole way.`]);
      else l.push(['PASS', `Sliding tool: it stays on the die. The metal pushes it up with up to ${n(q.mostKN, 2)} kN, the spring gives ${n(last[2], 2)} kN at the end. With 20 % reserve a preload of ${N(Math.max(100, early))} at the same rate would do.`]);
    } else l.push(['', `Sliding tool: the metal takes it down by ${n(far, 2)} mm${q.travel && !q.block ? ` of ${n(q.travel, 2)} mm` : ''}; the spring pushes up with ${n(last[2], 2)} kN at the end.`]);
    if (q.block === 'bed') l.push(['WARN', 'Sliding tool: it stands on its lower stop at the end and does not float any more. Give it more travel or a stronger spring.']);
    if (q.block === 'punch') l.push(['WARN', 'Sliding tool: its travel is used up and the punch stands on it. From there it is pressed like a solid punch.']);
    const press = q.rateNmm > 0 ? q.preloadN / q.rateNmm + (q.down ? Math.max(0, last[0] - far) : far) : 0;
    l.push(['', `${q.down ? 'The load above holds the force of the spring, which the press has to give too. ' : ''}${press ? `A steel spring is pressed in by ${n(press, 1)} mm in all: that should be at most 75 % of its possible way. ` : ''}${q.down ? 'Rubbing in its bore is counted and helps to hold it: with slipperier oil it needs a stronger spring. ' : ''}The stress in the sliding tool itself is not calculated.`]); return l;
  }
  /* stress and life of the drawn tools */
  function toolLines(r) {
    const T = window.ToolStress, L = window.ToolLife; if (!r.tools || !r.tools.length || !T) return []; const own = L ? L.mine() : null, l = r.tools.flatMap((t) => T.told(t, own)); if (r.reached <= 0.9999) l.unshift(['WARN', `The pressing stopped at ${Math.round(100 * r.reached)} % of the stroke: stress and wear below hold up to there only.`]); if (r.tools.some((t) => t.cycle) && L) l.push(['', L.note(own)]); return l;
  }
  function card(el, project, stage, render) {
    const more = sliding(project), p = stage.params, plain = S.src !== 'drawn', field = (id, label, key, def) => el('label', {}, [label, el('input', { id, type: 'number', min: '0.1', step: '0.1', style: 'width:70px;', disabled: S.busy, value: String(S[key] || def), onchange: (e) => { S[key] = num(e.target.value); } })]), pick = (id, key, list, then) => el('select', { id, disabled: S.busy && key !== 'field', onchange: (e) => { S[key] = e.target.value; if (then) then(); } }, list.map(([k, t]) => el('option', { value: k, selected: S[key] === k }, t))), r = S.out;
    const cv = r ? el('canvas', { id: 'fsPressCv', width: 420, height: 170, class: 'fs-cv', style: 'margin-top:6px;' }) : null; if (r) curve(cv, r);
    return el('div', { class: 'fs-card', id: 'fsPress', style: 'margin-top:8px;cursor:default;' }, [
      el('div', { class: 'fs-card-t' }, 'Press any shape in 3D (Cadora\'s own element calculation)'),
      el('div', { class: 'fs-card-d' }, 'The whole workpiece, without symmetry, between stiff tools; the punch goes down along Z. Material, temperature and friction come from the stage above. A role without a solid becomes a flat plate. Checked against theory, not yet against a press. Bricks need a full workpiece with flat ends and stay the same on the way. Tet 3D takes any closed solid, also with holes and undercuts, and divides the body anew on the way. One drawn tool can slide on a spring: give it the role Sliding Tool (spring). After the pressing the drawn punch and die are calculated as elastic carbide: tension, ring, life. Flash thinner than its pieces and very fine details stop both, and that is said.'),
      el('div', { class: 'fs-row', style: 'margin-top:6px;flex-wrap:wrap;gap:6px;' }, [
        el('label', {}, ['Workpiece ', pick('fsPressSrc', 'src', [['drawn', 'Solids of the drawing, by role'], ['cylinder', 'Round billet, flat plates'], ['block', 'Block, flat plates'], ['ellipse', 'Oval billet, flat plates']], render)]),
        plain ? field('fsPressX', S.src === 'cylinder' ? 'Ø mm ' : 'X mm ', 'lx', p.d0) : null, plain && S.src !== 'cylinder' ? field('fsPressY', 'Y mm ', 'ly', p.d0) : null, plain ? field('fsPressZ', 'Height mm ', 'lz', p.l0) : null,
        el('label', {}, ['Stroke mm ', el('input', { id: 'fsPressStroke', type: 'number', min: '0.1', step: '0.1', style: 'width:110px;', disabled: S.busy, value: S.stroke, placeholder: `${Math.round(100 * Math.min(0.75, p.reduction))} % of height`, onchange: (e) => { S.stroke = e.target.value; } })]),
        el('label', {}, ['Calculation ', pick('fsPressSize', 'size', [['coarse', 'Bricks, quick (about a minute)'], ['medium', 'Bricks, fine (many minutes)'], ['tet', 'Tet 3D, quick (any shape, minutes)'], ['tetfine', 'Tet 3D, fine (any shape, long)']])]),
        plain ? null : el('label', {}, ['Stress in the drawn tools ', pick('fsPressTools', 'tools', [['ring', 'Carbide in a steel ring'], ['alone', 'Carbide without a ring'], ['none', 'Not calculated']], render)]),
        ...(!plain && S.tools === 'ring' ? [['fsPressOD', 'Ring Ø mm ', 'od', '2 × tool'], ['fsPressFit', 'Too small by, on Ø, mm ', 'fit', '0.45 % of Ø']].map(([id, label, key, hint]) => el('label', {}, [label, el('input', { id, type: 'number', min: '0', step: '0.01', style: 'width:115px;', disabled: S.busy, value: S[key], placeholder: hint, onchange: (e) => { S[key] = e.target.value; } })])) : []),
        ...(more ? [el('label', {}, ['Sliding tool ', pick('fsPressPush', 'push', [['down', 'Sleeve: the spring pushes it down, it goes with the punch'], ['up', 'Floating die: the spring holds it up from below']], render)]),
          ...[['fsPressPre', 'Preload N ', 'preload', 'needed'], ['fsPressRate', 'Spring rate N/mm ', 'rate', '0 = gas spring'], ['fsPressTravel', 'Travel mm ', 'travel', S.push === 'up' ? 'needed' : 'free']].map(([id, label, key, hint]) => el('label', {}, [label, el('input', { id, type: 'number', min: '0', step: '1', style: 'width:105px;', disabled: S.busy, value: S[key], placeholder: hint, onchange: (e) => { S[key] = e.target.value; } })]))] : []),
        S.busy ? el('button', { id: 'fsPressStop', onclick: () => S.stop && S.stop() }, 'Stop') : el('button', { id: 'fsPressRun', class: 'fs-pri', onclick: () => run(project, stage, render) }, 'Press it'),
        S.busy ? el('span', { id: 'fsPressSay', class: 'fs-stat' }, S.said) : null,
      ]),
      S.error ? el('div', { id: 'fsPressErr', class: 'fs-card-d', style: 'margin-top:6px;color:#b42318;' }, `Not pressed: ${S.error}`) : null,
      r ? el('div', { id: 'fsPressOut', class: 'fs-card-d', style: 'margin-top:6px;' }, told(r).map((t) => el('div', {}, t))) : null, cv,
      r && r.slide ? el('div', { id: 'fsPressSlide', class: 'fs-card-d', style: 'margin-top:6px;' }, slideLines(r).map(([s, t]) => el('div', { style: 'margin-top:3px;' }, [s ? el('b', { style: `color:${{ PASS: '#166534', WARN: '#92400e', RISK: '#b42318' }[s] || '#444'};` }, `${s} · `) : null, t]))) : null,
      r && toolLines(r).length ? el('div', { id: 'fsPressTool', class: 'fs-card-d', style: 'margin-top:6px;' }, toolLines(r).map(([s, t]) => el('div', { style: 'margin-top:3px;' }, [s ? el('b', { style: `color:${{ PASS: '#166534', WARN: '#92400e', RISK: '#b42318' }[s] || '#444'};` }, `${s} · `) : null, t]))) : null,
      r ? el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [pick('fsPressField', 'field', Object.entries(FIELDS).filter(([k]) => r.values[k]).map(([k, [t, u, d]]) => [k, `${t}, up to ${r.max[k].toFixed(d)}${u ? ` ${u}` : ''}`]).concat((r.tools || []).filter((t) => t.view).map((t) => [t.kind, TOOL[t.kind]])), () => { if (window.View3D && window.View3D.hasFeaMesh && window.View3D.hasFeaMesh()) show(); }), el('button', { id: 'fsPressShow', onclick: show }, 'Show in 3D')]) : null,
    ]);
  }
  return { card, slideLines, state: S };
})();

if (typeof window !== 'undefined') window.SolidPressCard = SolidPressCard;
