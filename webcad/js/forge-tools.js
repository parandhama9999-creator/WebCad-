// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PARTTOFORGE, second half: the tools of every station with their sizes, their drawing, and the head pressed step by step.
 *   - tools(res): extrusion die, cone punch, heading die, finish punch; every insert with ring and interference from Lame's formulas
 *   - draw(tools): sections with dimensions as Cadora objects
 *   - headJob(res) and simulate(job, solve, say): cone preform and finish blow with fea-head.js (one twelfth of the head)
 * Radii, angles and gaps are usual start values, not calculated; the page says so. Pure (webcad/tests/forge-tools.test.js). */
'use strict';

const ForgeTools = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Head = () => load('FeaHead', './fea-head.js'), PTF = () => load('PartToForge', './part-to-forge.js'), Flow = () => load('FlowSolver', './flow-solver.js');
  const r2 = (v) => +v.toFixed(2), rad = (a) => (a * Math.PI) / 180;
  const ringVol = (p) => { let v = 0; for (let i = 1; i < p.length; i++) v += ((p[i][0] ** 2 + p[i][0] * p[i - 1][0] + p[i - 1][0] ** 2) * (p[i][1] - p[i - 1][1])) / 3; return Math.abs(v) * Math.PI; };

  /* the cavity of the finish punch; the flange pocket is made as wide as the metal needs, so that the tool does not close on a full cavity */
  function cavity(part, metal) {
    const H = Head(), hex = part.headShape === 'hex', flange = part.flangeD > part.headD && part.flangeH > 0, gap = flange ? Math.min(0.3, part.flangeH / 4) : 0.2, high = part.headH + (flange ? part.flangeH : 0), corner = hex ? part.headD / Math.cos(H.SECTOR) : part.headD;
    const q = { hex, size: part.headD, edgeR: hex ? r2(Math.max(0.15, part.headD * 0.03)) : 0, depth: high - gap, chamfer: hex ? part.headD * 0.95 : 0, rim: flange ? part.flangeH - gap : 0, cone: flange ? part.flangeConeDeg || 0 : 0, rootR: 0.3, flangeD: 0 };
    const room = () => { const n = 24; let v = 0; for (let j = 0; j <= n; j++) v += ringVol(H.headPunch({ ...q, outer: 1000 })((H.SECTOR * j) / n).slice(1)) * (j && j < n ? 1 : 0.5); return v / n + Math.PI * ((q.flangeD || q.size) / 2) ** 2 * gap; };
    if (flange) { q.flangeD = Math.max(part.flangeD * 1.02, corner + 0.4); while (room() < metal * 1.03 && q.flangeD < part.flangeD * 1.25) q.flangeD += 0.02; q.flangeD = r2(q.flangeD); }
    return { ...q, gap, corner: r2(corner), room: room(), full: room() < metal };
  }

  function tools(res) {
    const c = res.best, part = res.part, fit = (r, p, least) => PTF().optimizeShrinkFit(r, p, least), out = [], S = c.stages;
    S.forEach((s, i) => {
      if (s.kind === 'extrude') {
        const from = S[i - 1].segs.at(-1).d, to = s.segs.at(-1).d, half = 15, deep = s.segs.at(-1).l;
        out.push({ station: s.station, kind: 'extrude', name: `Extrusion die, station ${s.station}`, bore: r2(from + 0.03), exit: r2(to), halfAngle: half, land: r2(Math.max(0.5, to * 0.15)), relief: r2(to + 0.2), entry: r2(Math.max(5, from)), below: r2(Math.max(8, deep)), forceKN: s.forceKN, ...pick(fit(from / 2, s.meanMPa)) });
      }
      if (s.kind === 'preform' && s.cone) out.push({ station: s.station, kind: 'cone', name: `Cone punch, station ${s.station}`, big: s.cone.big, small: s.cone.small, depth: r2(s.cone.h - 0.3), gap: 0.3, mouthR: 0.5, bottomR: 0.5, angle: r2((Math.atan((s.cone.big - s.cone.small) / 2 / s.cone.h) * 180) / Math.PI), forceKN: s.forceKN, ...pick(fit(s.cone.big / 2, s.meanMPa)) });
      if (s.kind === 'finish') {
        const q = cavity(part, c.headVol), wide = Math.max(q.corner, q.flangeD); out.push({ station: s.station, kind: 'finish', name: `Finish punch, station ${s.station}`, cavity: q, depth: r2(q.depth), forceKN: s.forceKN, ...pick(fit(wide / 2, s.meanMPa * (c.hexFill ? c.hexFill.cornerFactor : 1))) });
        if (part.shankL > 0.5) out.push({ station: s.station, kind: 'heading', name: 'Heading die', bore: r2(part.shankD + 0.05), rootR: r2(Math.max(0.2, part.shankD * 0.05)), long: r2(part.shankL), forceKN: s.forceKN, ...pick(fit((part.shankD + 0.05) / 2, s.meanMPa, wide * 0.6)) });
      }
    });
    return out;
  }
  const pick = (f) => ({ insertOD: f.insertOD, ringOD: f.ringOD, fitRadius: f.interferenceMm, fitDia: f.interferenceDiaMm, borePressureMPa: f.borePressureMPa, safetyRing: f.safetyRing, status: f.status });
  const words = (t) => {
    const fit = `insert Ø${t.insertOD}, ring Ø${t.ringOD}, interference ${t.fitDia.toFixed(3)} mm on the diameter (${t.fitRadius.toFixed(3)} on the radius)${t.status === 'SAFE' ? '' : `, ${t.status}: see the die note`}`;
    if (t.kind === 'extrude') return `${t.name}: bore Ø${t.bore}, exit Ø${t.exit}, half angle ${t.halfAngle}°, land ${t.land}, behind it Ø${t.relief}; ${fit}`;
    if (t.kind === 'cone') return `${t.name}: Ø${t.big} to Ø${t.small}, ${t.depth} deep, side ${t.angle}°; ${fit}`;
    if (t.kind === 'heading') return `${t.name}: bore Ø${t.bore}, radius ${t.rootR} at the head, ${t.long} deep; ${fit}`;
    const q = t.cavity; return `${t.name}: ${q.hex ? `hexagon ${q.size} across flats, edges R${q.edgeR} (Ø${q.corner} sharp)` : `Ø${q.size}`}, ${t.depth} deep${q.flangeD ? `, flange pocket Ø${q.flangeD} × ${r2(q.rim)}${q.cone ? ` with ${q.cone}° cone` : ''}` : ''}, stops ${r2(q.gap)} above the die${q.full ? '. THE CAVITY IS TOO SMALL FOR THE METAL' : ''}; ${fit}`;
  };

  /* ---------------- the drawing: every tool cut in half, working side up ---------------- */
  function half(t) {      // inner outline [r, y] of the insert from the working face downwards
    if (t.kind === 'extrude') { const a = (t.bore - t.exit) / 2 / Math.tan(rad(t.halfAngle)), y1 = -t.entry, y2 = y1 - a, y3 = y2 - t.land; return [[t.bore / 2, 0], [t.bore / 2, y1], [t.exit / 2, y2], [t.exit / 2, y3], [t.relief / 2, y3], [t.relief / 2, y3 - t.below]]; }
    if (t.kind === 'heading') return [[t.bore / 2, 0], [t.bore / 2, -t.long]];
    if (t.kind === 'cone') return [[t.big / 2, 0], [t.small / 2, -t.depth], [0, -t.depth]];
    const q = t.cavity, p = Head().headPunch({ ...q, rootR: 0, outer: 1000 })(0).slice(1); return p.map(([r, z]) => [r, -z]);
  }
  function draw(list, x0 = 0, y0 = 0) {
    const out = []; let x = x0;
    const text = (px, y, s, h = 2.5) => out.push({ type: 'text', layer: 'DIMS', x: px, y, h, rot: 0, text: s.replace(/Ø/g, '%%c').replace(/°/g, '%%d') });
    const dia = (cx, d, y, oy) => out.push({ type: 'dim', layer: 'DIMS', dimstyle: 'FORGE', rot: 0, text: '%%c<>', x1: cx - d / 2, y1: y, x2: cx + d / 2, y2: y, ox: cx, oy });
    const deep = (px, y1, y2, ox) => out.push({ type: 'dim', layer: 'DIMS', dimstyle: 'FORGE', rot: Math.PI / 2, text: '', x1: px, y1, x2: px, y2, ox, oy: (y1 + y2) / 2 });
    for (const t of list) {
      const p = half(t), low = Math.min(...p.map((q) => q[1])), closed = p.at(-1)[0] === 0, bottom = closed ? low - Math.max(6, t.insertOD * 0.3) : low, R = t.ringOD / 2, I = t.insertOD / 2, cx = x + R + 22, at = (r, y) => ({ x: cx + r, y: y0 + y });
      const poly = (pts, layer) => out.push({ type: 'pline', layer, closed: true, pts });
      if (closed) poly([at(-I, 0), ...p.map(([r, y]) => at(-r, y)), ...p.slice(0, -1).reverse().map(([r, y]) => at(r, y)), at(I, 0), at(I, bottom), at(-I, bottom)], 'INSERT');
      else for (const s of [-1, 1]) poly([at(s * I, 0), ...p.map(([r, y]) => at(s * r, y)), at(s * I, bottom)], 'INSERT');
      for (const s of [-1, 1]) poly([at(s * I, 0), at(s * R, 0), at(s * R, bottom), at(s * I, bottom)], 'RING');
      out.push({ type: 'line', layer: 'CENTER', x1: cx, y1: y0 + 5, x2: cx, y2: y0 + bottom - 5 });
      let up = y0 + 8; const D = (d, y) => { dia(cx, d, y0 + y, up); up += 7; };
      if (t.kind === 'finish') { const q = t.cavity, foot = q.flangeD ? q.rim + ((q.flangeD - q.size) / 2) * Math.tan(rad(q.cone)) : 0; out.push({ type: 'dim', layer: 'DIMS', dimstyle: 'FORGE', rot: 0, text: q.hex ? 'HEX <>' : '%%c<>', x1: cx - q.size / 2, y1: y0 - foot, x2: cx + q.size / 2, y2: y0 - foot, ox: cx, oy: up }); up += 7; if (q.flangeD) D(q.flangeD, 0); }
      else if (t.kind === 'cone') { dia(cx, t.small, y0 - t.depth, y0 + bottom - 8); D(t.big, 0); }
      else { D(t.bore, 0); if (t.kind === 'extrude') dia(cx, t.exit, y0 + p[3][1], y0 + bottom - 8); }
      deep(cx + p[0][0], y0, y0 + (t.kind === 'extrude' ? p[1][1] : low), cx + R + 8); D(t.insertOD, 0); D(t.ringOD, 0);
      if (t.kind === 'finish' && t.cavity.flangeD) deep(cx - t.cavity.flangeD / 2, y0, y0 - t.cavity.rim, cx - R - 8);
      const left = cx - R; let y = y0 + bottom - 20; const say = (s) => { text(left, y, s); y -= 4.5; };
      say(t.name.toUpperCase()); say(`INTERFERENCE ${t.fitDia.toFixed(3)} ON DIAMETER (${t.fitRadius.toFixed(3)} ON RADIUS)`);
      if (t.kind === 'extrude') say(`HALF ANGLE ${t.halfAngle}°, LAND ${t.land}, RELIEF Ø${t.relief}`); if (t.kind === 'cone') say(`SIDE ${t.angle}°, R${t.mouthR} AT THE MOUTH, R${t.bottomR} INSIDE`); if (t.kind === 'heading') say(`R${t.rootR} AT THE HEAD`);
      if (t.kind === 'finish') { if (t.cavity.hex) say(`EDGES R${t.cavity.edgeR}, Ø${t.cavity.corner} SHARP`); if (t.cavity.cone) say(`FLANGE CONE ${t.cavity.cone}°`); say(`STOPS ${r2(t.cavity.gap)} ABOVE THE DIE`); }
      say('START VALUES BY RULES AND FORMULAS. NOT PROVEN.'); x = cx + Math.max(R + 14, 60);
    }
    return out;
  }

  /* ---------------- the head pressed step by step ---------------- */
  function headJob(res) {
    const c = res.best, part = res.part, cones = c.stages.filter((s) => s.kind === 'preform' && s.cone), cold = part.tempC <= 100;
    const why = !cones.length ? 'this plan has no cone preform' : cones.length > 1 ? 'two cones in a row are not in the model' : !cold ? 'the model knows cold metal only' : part.recessVolMm3 > 0 ? 'a recess is not in the model' : part.processMode === 'open_flash' ? 'flash is not in the model' : '';
    if (why) return { why }; const s = cones[0], q = cavity(part, c.headVol); if (q.full) return { why: 'the cavity is too small for the metal' };
    const wide = Math.max(q.corner, q.flangeD, s.cone.big), outer = wide / 2 + Math.max(2.5, wide * 0.25);
    return { d: c.dWire, shank: part.shankD, h: c.headVol / (Math.PI * (c.dWire / 2) ** 2), volume: c.headVol, matKey: part.matKey, friction: part.friction, outer, cone: { ...s.cone, depth: s.cone.h - 0.3, gap: 0.3, mouth: 0.5, bottom: 0.5, outer }, head: { ...q, outer }, press: part.maxPressKN, key: keyOf(res) };
  }
  const keyOf = (res) => JSON.stringify([res.part, res.best.dWire]);
  async function simulate(job, mesh, solve, say = () => {}) {
    const H = Head(), G = H.MESH[mesh] || H.MESH.coarse, size = G.h * Math.cbrt(job.volume), body = H.blank(job.d, job.h, Math.max(6, Math.round(job.d / 2 / size)), Math.max(8, Math.round(job.h / size)), G.layers), set = { matKey: job.matKey, friction: job.friction, mesh, outer: job.outer, mat: job.mat || H.metal(job.matKey), ...(solve ? {} : { own: Flow().step }) }, solver = solve ? 'CalculiX' : 'Cadora', full = job.volume / H.room(H.conePunch(job.cone), job.cone.gap, job.cone.big / 2);
    const cone = await H.blow(body, H.conePunch(job.cone), job.cone.depth, job.cone.gap, set, solve, (q) => say({ blow: 'Cone preform', ...q })); if (cone.reached < 0.999) return { key: job.key, mesh, solver, full, cone, head: null, done: false };
    const head = await H.blow(cone.body, H.headPunch(job.head), job.head.depth, job.head.gap, set, solve, (q) => say({ blow: 'Finish blow', ...q })); head.gap = job.head.gap;
    return { key: job.key, mesh, solver, full, cone, head, done: head.reached > 0.999, size: H.measure(head, job.head), lost: 1 - H.volume(head.body) / job.volume };
  }
  /* the same beside the window with Cadora's own solver. Answers { result, stop } */
  function apart(job, mesh, say) {
    let w = null, no = null; const result = new Promise((ok, bad) => { no = bad; w = new Worker(new URL('js/flow-worker.js', document.baseURI).href); w.onmessage = (e) => { const d = e.data; if (d.say) say(d.say); else { w.terminate(); if (d.error) bad(new Error(d.error)); else ok(d.sim); } }; w.onerror = (e) => { w.terminate(); bad(new Error(e.message || 'the background work did not start')); }; w.postMessage({ job: { ...job, mat: Head().metal(job.matKey) }, mesh }); });
    return { result, stop: () => { if (w) w.terminate(); no(new Error('cancelled')); } };
  }
  /* answer of the desktop app -> what fea-head.js reads */
  const answer = (r) => ({ time: (r && r.last_time) || 0, nodes: new Map(((r && r.nodes) || []).map((n) => [n.id, [n.ux, n.uy, n.uz, n.peeq]])), force: ((r && r.forces) || []).map((p) => [p.time, p.fz_kn == null ? p.force_kn : p.fz_kn]), why: r && r.log_tail });
  function told(sim, job) {
    const out = [`Cone preform: ${sim.cone.peak.toFixed(0)} kN${sim.cone.reached > 0.999 ? '' : `, stopped at ${(100 * sim.cone.reached).toFixed(0)}% of the stroke`}.`]; if (sim.full > 0.995) out.push('The room in the cone punch is no larger than the metal, so its load shoots up in the last hundredths of a millimetre. Set the press to stop a little earlier.'); if (!sim.head) return out;
    const near = sim.head.force.filter((q) => q[0] <= 0.955 * sim.head.stroke).reduce((m, q) => Math.max(m, q[1]), 0);
    out.push(`Finish blow: ${sim.done ? `${near.toFixed(0)} kN at 95% of the stroke, ${sim.head.peak.toFixed(0)} kN at its end` : `STOPPED at ${(100 * sim.head.reached).toFixed(0)}% of the stroke (${sim.head.peak.toFixed(0)} kN so far): no statement about the finished head`}.`); if (!sim.done) return out;
    const s = sim.size, F = s.flange; if (job.head.hex) out.push(`Width over the edges ${s.corners.toFixed(2)} of ${s.cavity.toFixed(2)} mm at the widest place.`); if (job.head.flangeD) out.push(`Flange Ø${F[0].toFixed(1)} in the middle of a flat, Ø${F.at(-1).toFixed(1)} at the edge (pocket Ø${job.head.flangeD}).${F[0] - F.at(-1) > 0.03 * F[0] ? ' It is not round: the metal goes out over the flats first.' : ''}`);
    out.push(`Highest plastic strain ${s.strain.toFixed(2)}; metal lost by the calculation ${(100 * sim.lost).toFixed(1)}%.`, `The load at the end is only a rough value: it rises steeply there, and other settings of the calculation gave up to a third more, at 95% too.${sim.head.skew < 12 ? ' Some elements were very skew at the end.' : ''} A little more metal or stroke changes it a lot.`, 'Every new mesh makes a dip in the load curve that is not real.'); if (job.press && sim.head.peak > job.press) out.push(`This is more than the ${job.press} kN of the press.`); return out;
  }
  const colour = (x) => { const s = [[48, 18, 59], [63, 120, 235], [32, 200, 200], [120, 240, 80], [240, 200, 40], [225, 80, 20], [122, 4, 3]], v = Math.max(0, Math.min(0.9999, x)) * (s.length - 1), i = Math.floor(v), t = v - i; return `rgb(${[0, 1, 2].map((k) => Math.round(s[i][k] + (s[i + 1][k] - s[i][k]) * t)).join(',')})`; };
  /* sections: the edge on the right, the middle of a flat on the left */
  function paint(cv, sim, job) {
    let h = cv.height; const g = cv.getContext('2d'), w = cv.width, F = sim.cone.frames, shots = [['Wire', F[0], job.cone, 1, F], ['Cone preform', F.at(-1), job.cone, 1, F]], H = Head(); if (sim.head) { const K = sim.head.frames, near = (t) => K.reduce((m, q) => (Math.abs(q.way - t) < Math.abs(m.way - t) ? q : m)); shots.push(['Finish blow, 70%', near(0.7 * sim.head.stroke), job.head, 0, K], [sim.done ? 'Finished' : `NOT COMPLETE ${(100 * sim.head.reached).toFixed(0)}%`, K.at(-1), job.head, 0, K]); }
    { const high = Math.max(...F[0].body.planes[0].p.map((q) => q[1])) + 6, fit = Math.round(((w / shots.length - 14) / (2 * job.outer)) * high) + 62; if (cv.height > fit) { cv.height = fit; h = fit; } }
    const top = Math.max(...F[0].body.planes[0].p.map((q) => q[1])), col = w / shots.length, k = Math.min((col - 14) / (2 * job.outer), (h - 62) / (top + 2)), base = h - 34, max = 2; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    shots.forEach(([name, f, q, isCone, all], n) => {
      const cx = col * (n + 0.5), P = ([r, z], s) => [cx + s * r * k, base - z * k], z0 = Math.max(...all[0].body.planes[0].p.map((p) => p[1])) - q.depth - f.way, shape = isCone ? H.conePunch(q) : H.headPunch(q), clip = 24; g.strokeStyle = '#475569'; g.lineWidth = 1;
      for (const s of [-1, 1]) { const o = shape(s > 0 ? H.SECTOR : 0).map(([r, z]) => P([r, z + z0], s)); g.fillStyle = '#c3ccd6'; g.beginPath(); o.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.lineTo(cx, clip); g.lineTo(o[0][0], clip); g.closePath(); g.fill(); g.stroke(); const b = f.body, pl = b.planes[s > 0 ? b.planes.length - 1 : 0], N = b.nr + 1; for (let j = 0; j < b.nz; j++) for (let i = 0; i < b.nr; i++) { const c = [i + j * N, i + 1 + j * N, i + 1 + (j + 1) * N, i + (j + 1) * N]; g.fillStyle = colour(c.reduce((m, x) => m + pl.e[x], 0) / 4 / max); g.beginPath(); c.forEach((x, m) => (m ? g.lineTo(...P(pl.p[x], s)) : g.moveTo(...P(pl.p[x], s)))); g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 0.5; g.stroke(); } g.lineWidth = 1; g.strokeStyle = '#475569'; }
      g.fillStyle = '#94a3b8'; g.fillRect(cx - job.outer * k, base, 2 * job.outer * k, 8); g.fillStyle = '#111'; g.font = 'bold 12px system-ui'; g.textAlign = 'center'; g.fillText(name, cx, 15);
    });
    for (let i = 0; i < 120; i++) { g.fillStyle = colour(i / 120); g.fillRect(12 + i, h - 15, 1.5, 8); } g.fillStyle = '#111'; g.font = '11px system-ui'; g.textAlign = 'left'; g.fillText(`plastic strain 0 to ${max} · left: middle of a flat, right: edge · mesh ${sim.mesh}`, 140, h - 7);
  }

  /* ---------------- 3D picture: the whole head from its one twelfth, all steps of both blows ---------------- */
  const steps = (sim) => [...sim.cone.frames.map((f, i) => ({ blow: 0, body: f.body, way: f.way, first: !i })), ...(sim.head ? sim.head.frames.slice(1).map((f) => ({ blow: 1, body: f.body, way: f.way })) : [])];
  /* faces { p: four points [x, y, z], e: strain, or null for the shank }; open: a quarter is taken away and the two cuts are shown */
  function faces(body, open, shank, long) {
    const H = Head(), n = body.planes.length - 1, N = body.nr + 1, out = [], from = open ? 3 : 0, line = Array.from({ length: body.nr + 1 }, (_, i) => i).concat(Array.from({ length: body.nz }, (_, k) => body.nr + (k + 1) * N), Array.from({ length: body.nr }, (_, i) => body.nz * N + body.nr - 1 - i));
    const at = (w, j, q) => { const t = (w + (w % 2 ? n - j : j) / n) * H.SECTOR, [r, z] = body.planes[j].p[q]; return [r * Math.cos(t), r * Math.sin(t), z]; }, E = (js, qs) => { let s = 0; for (const j of js) for (const q of qs) s += body.planes[j].e[q]; return s / js.length / qs.length; };
    for (let w = from; w < 12; w++) for (let j = 0; j < n; j++) for (let i = 1; i < line.length; i++) out.push({ p: [at(w, j, line[i - 1]), at(w, j, line[i]), at(w, j + 1, line[i]), at(w, j + 1, line[i - 1])], e: E([j, j + 1], [line[i - 1], line[i]]) });
    if (open) for (const [w, j] of [[3, n], [11, 0]]) for (let k = 0; k < body.nz; k++) for (let i = 0; i < body.nr; i++) { const c = [i + k * N, i + 1 + k * N, i + 1 + (k + 1) * N, i + (k + 1) * N]; out.push({ p: c.map((q) => at(w, j, q)), e: E([j], c), cut: true }); }
    const M = 48, m0 = open ? M / 4 : 0, R = shank / 2, ring = (m, z, r = R) => [r * Math.cos((m * 2 * Math.PI) / M), r * Math.sin((m * 2 * Math.PI) / M), z], L = Math.max(1, Math.round(long / (R || 1)));
    if (long > 0) { for (let m = m0; m < M; m++) { for (let k = 0; k < L; k++) out.push({ p: [ring(m, (-long * k) / L), ring(m + 1, (-long * k) / L), ring(m + 1, (-long * (k + 1)) / L), ring(m, (-long * (k + 1)) / L)], e: null }); out.push({ p: [ring(m, -long), ring(m + 1, -long), [0, 0, -long], [0, 0, -long]], e: null }); } if (open) for (const m of [M / 4, M]) for (let k = 0; k < L; k++) out.push({ p: [[0, 0, (-long * k) / L], ring(m, (-long * k) / L), ring(m, (-long * (k + 1)) / L), [0, 0, (-long * (k + 1)) / L]], e: null, cut: true }); }
    return out;
  }
  /* depth by point, not by face: a small canvas of its own, so that nothing lies in front of what covers it */
  function paint3D(cv, sim, job, view = {}) {
    const all = steps(sim), f = all[Math.max(0, Math.min(all.length - 1, view.step == null ? all.length - 1 : view.step))], long = job.d, list = faces(f.body, view.open !== false, job.shank || job.d, long), a = view.turn == null ? 0.55 : view.turn, b = view.tilt == null ? 0.45 : view.tilt, w = cv.width, h = cv.height, g = cv.getContext('2d');
    const flat = f.body.planes.flatMap((q) => q.p), high = Math.max(...flat.map((q) => q[1])), wide = Math.max(...flat.map((q) => q[0])), scale = Math.min(w / (2.4 * wide), (h - 0.18 * h) / ((high + long) * Math.cos(b) + 2 * wide * Math.abs(Math.sin(b)))) * (view.zoom || 1), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), mid = (high - long) / 2, max = 2;
    /* screen x, screen y, towards the eye */
    const P = ([x, y, z]) => { const u = x * ca - y * sa, v = x * sa + y * ca, q = z - mid; return [w / 2 + u * scale, h / 2 - (q * cb - v * sb) * scale, v * cb + q * sb]; };
    const img = g.createImageData(w, h), D = img.data, Z = new Float32Array(w * h).fill(-Infinity); for (let i = 0; i < D.length; i++) D[i] = 255;
    const rgb = (e) => (e == null ? [148, 163, 184] : colour(e / max).match(/\d+/g).map(Number));
    for (const q of list) {
      const s = q.p.map(P), n = [0, 0, 0]; for (let i = 0; i < 4; i++) { const A = s[i], B = s[(i + 1) % 4]; n[0] += (A[1] - B[1]) * (A[2] + B[2]) * scale; n[1] += (A[2] - B[2]) * scale * (A[0] + B[0]); n[2] += (A[0] - B[0]) * (A[1] + B[1]); }
      const len = Math.hypot(...n) || 1, lit = q.cut ? 1 : 0.5 + 0.5 * Math.abs((0.35 * Math.sign(n[2] || 1) * n[0] - 0.45 * Math.sign(n[2] || 1) * n[1] + 0.82 * Math.abs(n[2])) / len), c = rgb(q.e).map((x) => Math.round(x * Math.min(1, lit)));
      for (const t of [[s[0], s[1], s[2]], [s[0], s[2], s[3]]]) {
        const [A, B, C] = t, d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / d, v = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue; const z = A[2] + u * (B[2] - A[2]) + v * (C[2] - A[2]), i = y * w + x; if (z > Z[i]) { Z[i] = z; D[4 * i] = c[0]; D[4 * i + 1] = c[1]; D[4 * i + 2] = c[2]; } }
      }
    }
    g.putImageData(img, 0, 0); const kN = loadAt(sim, f), k = w / 420; g.fillStyle = '#111'; g.font = `bold ${12 * k}px system-ui`; g.textAlign = 'left'; g.fillText(`${f.blow ? 'Finish blow' : f.first ? 'Wire' : 'Cone preform'}${f.first ? '' : ` · ${f.way.toFixed(2)} mm · ${kN.toFixed(0)} kN`}${sim.done ? '' : ' · NOT COMPLETE'}`, 8 * k, 16 * k);
    for (let i = 0; i < 100; i++) { g.fillStyle = colour(i / 100); g.fillRect((8 + i) * k, h - 14 * k, 1.5 * k, 8 * k); } g.fillStyle = '#111'; g.font = `${11 * k}px system-ui`; g.fillText(`plastic strain 0 to ${max}, grey: shank, not calculated`, 114 * k, h - 6 * k);
    return { step: all.indexOf(f), count: all.length, faces: list.length };
  }
  const loadAt = (sim, f) => { const F = (f.blow ? sim.head : sim.cone).force; let m = null; for (const p of F) if (p[0] <= f.way + 1e-6) m = p; return m ? m[1] : 0; };

  /* ---------------- load over the way of the punch, both blows on one scale ---------------- */
  const LINES = [['Cone preform', '#257de0'], ['Finish blow', '#f47230']];
  function paintLoad(cv, sim, view = {}) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = w / 420, runs = [sim.cone, sim.head].map((r) => (r ? [[0, 0], ...r.force] : [])), pts = runs.flat(), nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)), q = v / p; return (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * p; };
    const dy = nice(Math.max(1, ...pts.map((p) => p[1])) / 4), top = Math.ceil((Math.max(1, ...pts.map((p) => p[1])) * 1.05) / dy) * dy, dx = nice(Math.max(0.1, ...pts.map((p) => p[0])) / 5), end = Math.max(0.1, ...pts.map((p) => p[0])) * 1.02, L = 40 * k, R = w - 12 * k, T = 40 * k, B = h - 34 * k, X = (x) => L + (x / end) * (R - L), Y = (y) => B - (y / top) * (B - T), dig = (d) => (d < 1 ? 1 : 0);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.textAlign = 'left'; g.font = `bold ${12 * k}px system-ui`; g.fillText('Load on the punch, kN', 8 * k, 16 * k); g.font = `${11 * k}px system-ui`; let x = 8 * k;
    LINES.forEach(([name, c], i) => { if (!runs[i].length) return; g.fillStyle = c; g.fillRect(x, 26 * k, 14 * k, 3 * k); g.fillStyle = '#334155'; const s = `${name}, highest ${Math.max(...runs[i].map((p) => p[1])).toFixed(0)} kN`; g.fillText(s, x + 19 * k, 31 * k); x += 34 * k + g.measureText(s).width; });
    g.lineWidth = k; g.strokeStyle = '#e2e8f0'; g.fillStyle = '#475569'; g.textAlign = 'right'; for (let y = 0; y <= top + 1e-9; y += dy) { g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(R, Y(y)); g.stroke(); g.fillText(y.toFixed(dig(dy)), L - 5 * k, Y(y) + 4 * k); }
    g.textAlign = 'center'; for (let q = 0; q <= end + 1e-9; q += dx) g.fillText(q.toFixed(dig(dx)), X(q), B + 14 * k); g.fillText('way of the punch in each blow, mm (dips: a new mesh, not real)', (L + R) / 2, h - 5 * k);
    runs.forEach((r, i) => { if (!r.length) return; g.strokeStyle = LINES[i][1]; g.lineWidth = 2 * k; g.lineJoin = 'round'; g.beginPath(); r.forEach((p, n) => (n ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke(); });
    const all = steps(sim), f = view.step == null ? null : all[Math.max(0, Math.min(all.length - 1, view.step))], dot = (i, p) => { g.fillStyle = LINES[i][1]; g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 5 * k, 0, 7); g.fill(); g.stroke(); };
    if (f) dot(f.blow, [f.way, f.first ? 0 : loadAt(sim, f)]);
    /* mouse: the nearest way on both lines */
    if (view.mouse != null && view.mouse >= L && view.mouse <= R) {
      const q = ((view.mouse - L) / (R - L)) * end, near = runs.map((r) => (r.length && q <= r[r.length - 1][0] * 1.02 ? r.reduce((m, p) => (Math.abs(p[0] - q) < Math.abs(m[0] - q) ? p : m)) : null)), rows = near.map((p, i) => (p ? [LINES[i][1], `${LINES[i][0]} ${p[1].toFixed(1)} kN at ${p[0].toFixed(2)} mm`] : null)).filter(Boolean);
      g.strokeStyle = '#94a3b8'; g.lineWidth = k; g.beginPath(); g.moveTo(view.mouse, T); g.lineTo(view.mouse, B); g.stroke(); near.forEach((p, i) => { if (p) dot(i, p); });
      if (rows.length) { const bw = Math.max(...rows.map((r) => g.measureText(r[1]).width)) + 26 * k, bx = view.mouse + bw + 12 * k > R ? view.mouse - bw - 8 * k : view.mouse + 8 * k; g.fillStyle = '#fff'; g.strokeStyle = '#94a3b8'; g.fillRect(bx, T + 4 * k, bw, (rows.length * 16 + 6) * k); g.strokeRect(bx, T + 4 * k, bw, (rows.length * 16 + 6) * k); g.textAlign = 'left'; rows.forEach(([c, s], i) => { g.fillStyle = c; g.fillRect(bx + 6 * k, T + (13 + 16 * i) * k, 10 * k, 3 * k); g.fillStyle = '#111'; g.fillText(s, bx + 20 * k, T + (18 + 16 * i) * k); }); }
    }
  }

  const loadCSV = (sim) => ['blow,way mm,load kN', ...[sim.cone, sim.head].flatMap((r, i) => (r ? r.force.map((p) => `${LINES[i][0]},${p[0].toFixed(4)},${p[1].toFixed(2)}`) : []))].join('\n') + '\n';

  return { cavity, tools, words, draw, headJob, keyOf, simulate, apart, answer, told, paint, steps, faces, paint3D, paintLoad, loadCSV };
})();

if (typeof module !== 'undefined') module.exports = ForgeTools;
if (typeof window !== 'undefined') window.ForgeTools = ForgeTools;
