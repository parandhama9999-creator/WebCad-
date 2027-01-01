// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The kinds of screws, bolts and rivets to choose from in Auto Stages. A kind, a size and a length become a finished part as part-reader.js
 * would read it from a solid; from there on the way is the same: wire, blows, sheets, every blow pressed.
 * Where the sizes come from: the thread gives the diameter; spanner and key widths are the usual ones of the trade; all other sizes follow from the
 * diameter by proportions of our own. They are start values and no copy of a standard: the drawing of the customer decides. */
const FastenerCatalog = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const PTF = () => load('PartToForge', './part-to-forge.js'), IN = 25.4, r2 = (v) => +v.toFixed(2), r3 = (v) => +v.toFixed(3), half = (v) => Math.round(v * 2) / 2, rad = (a) => (a * Math.PI) / 180;
  const METRIC = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', 'M14', 'M16', 'M20'], UNF = ['#10-32 UNF', '1/4-28 UNF', '5/16-24 UNF', '3/8-24 UNF', '7/16-20 UNF', '1/2-20 UNF', '5/8-18 UNF'], UNC = ['#8-32 UNC', '1/4-20 UNC', '5/16-18 UNC', '3/8-16 UNC', '1/2-13 UNC', '5/8-11 UNC'], RIVET = ['3/32 in', '1/8 in', '5/32 in', '3/16 in', '1/4 in', '3 mm', '4 mm', '5 mm', '6 mm'];
  /* widths by nominal diameter in mm; between them: by proportion */
  const row = (s) => s.split(' ').map((q) => q.split(':').map(Number)), near = (t, d) => { const q = t.find((x) => Math.abs(x[0] - d) < 0.06); return q ? q[1] : 0; };
  const SPANNER = row('3:5.5 4:7 5:8 6:10 8:13 10:16 12:18 14:21 16:24 20:30 4.166:8.73 4.826:9.525 6.35:11.11 7.938:12.7 9.525:14.29 11.113:15.875 12.7:19.05 15.875:23.81'), SMALL = row('5:8 6:8 8:10 10:13 12:15 14:18 16:21 20:27 4.826:7.94 6.35:9.525 7.938:12.7 9.525:14.29 11.113:15.875 12.7:19.05 15.875:23.81');
  const KEY = row('3:2.5 4:3 5:4 6:5 8:6 10:8 12:10 14:12 16:14 20:17 4.166:3.572 4.826:3.969 6.35:4.763 7.938:6.35 9.525:7.938 11.113:9.525 12.7:9.525 15.875:12.7'), LOWKEY = row('3:2 4:2.5 5:3 6:4 8:5 10:6 12:8 14:10 16:10 20:12 4.166:2.381 4.826:3.175 6.35:3.969 7.938:4.763 9.525:5.556 11.113:6.35 12.7:7.938 15.875:9.525');
  const af = (t, d, k) => near(t, d) || half(k * d), capD = (d) => r2((d <= 10 ? 1.5 * d + 1 : 1.5 * d) - 0.015 * d);
  /* a ball cap from half width R, height h, in short pieces: [[r, z]...] from z0 upwards */
  const dome = (R, h, z0, flat = 0, n = 10) => { const rho = Math.sqrt(R * R + ((R * R - flat * flat - h * h) / (2 * h)) ** 2), low = Math.sqrt(rho * rho - R * R), c = R * R - flat * flat > h * h ? low : -low; return Array.from({ length: n }, (_, i) => { const r = R + ((flat - R) * (i + 1)) / n; return [r3(r), r3(z0 + Math.sqrt(Math.max(0, rho * rho - r * r)) - c)]; }); };
  const pan = (D, k, edge, flat) => [[D / 2, 0], [D / 2, r3(edge * k)], ...dome(D / 2, k - edge * k, edge * k, (flat * D) / 2)], sunk = (d, D, angle, land) => { const h = (D - d) / 2 / Math.tan(rad(angle / 2)); return [[d / 2, 0], [D / 2, r3(h)], [D / 2, r3(h + land)]]; };
  /* drives: 'hex' and 'round' are pressed as they are; the others as a round pin with the same section, and it says so */
  const DRIVES = { none: 'none', hex: 'hexagon socket', lobe: 'six-lobe', cross: 'cross' };
  const A = 'auto', B = 'aero', F = [
    { id: 'hex', label: 'Hexagon head bolt', for: [A, B], drives: ['none'], head: (d) => ({ headShape: 'hex', headD: af(SPANNER, d, 1.5), headH: r2(0.65 * d) }) },
    { id: 'hexflange', label: 'Hexagon flange bolt', for: [A, B], drives: ['none'], head: (d) => ({ headShape: 'hex', headD: af(SMALL, d, 1.3), headH: r2(0.8 * d), flangeD: r2(2.15 * d + 0.5), flangeH: r2(0.14 * d + 0.2), flangeConeDeg: 20 }) },
    { id: 'hexthin', label: 'Thin hexagon head, shear bolt', for: [B], grip: true, drives: ['none'], head: (d) => ({ headShape: 'hex', headD: af(SPANNER, d, 1.5), headH: r2(0.42 * d) }) },
    { id: 'bihex', label: '12-point flange bolt', for: [A, B], grip: true, drives: ['none'], head: (d) => ({ headShape: 'bihex', headD: af(SMALL, d, 1.25), headH: r2(0.75 * d), flangeD: r2(Math.max(1.85 * d, 1.25 * af(SMALL, d, 1.25))), flangeH: r2(0.16 * d + 0.2), flangeConeDeg: 15 }) },
    { id: 'lobeflange', label: 'External six-lobe flange bolt', for: [A], drives: ['none'], left: 'the six lobes of the head: planned and pressed as a round head of the same section', head: (d) => ({ headShape: 'round', headD: r2(1.22 * d), headH: r2(0.75 * d), flangeD: r2(1.95 * d + 0.5), flangeH: r2(0.15 * d + 0.2), flangeConeDeg: 15 }) },
    { id: 'cap', label: 'Socket head cap screw', for: [A, B], drives: ['hex', 'lobe'], head: (d) => ({ round: [[capD(d) / 2, 0], [capD(d) / 2, r2(0.985 * d)]], key: af(KEY, d, 0.8), deep: 0.5 * d + 0.2 }) },
    { id: 'lowcap', label: 'Low socket head cap screw', for: [A], drives: ['hex', 'lobe'], head: (d) => ({ round: [[capD(d) / 2, 0], [capD(d) / 2, r2(0.68 * d)]], key: af(LOWKEY, d, 0.62), deep: 0.36 * d }) },
    { id: 'button', label: 'Button head screw', for: [A, B], drives: ['hex', 'lobe'], head: (d) => ({ round: pan(1.85 * d, 0.56 * d, 0.16, 0.5), key: af(LOWKEY, d, 0.62), deep: 0.32 * d }) },
    { id: 'buttonflange', label: 'Button head screw with collar', for: [A], drives: ['hex', 'lobe'], head: (d) => ({ round: [[1.15 * d, 0], [1.15 * d, r3(0.12 * d)], [r3(0.9 * d), r3(0.17 * d)], ...dome(0.9 * d, 0.4 * d, 0.17 * d, 0.5 * d)], key: af(LOWKEY, d, 0.62), deep: 0.32 * d }) },
    { id: 'csk90', label: 'Countersunk 90° screw', for: [A], drives: ['hex', 'lobe', 'cross'], sunk: true, head: (d, b) => ({ round: sunk(b, 1.9 * d, 90, 0.07 * d), key: af(LOWKEY, d, 0.62), deep: 0.31 * d }) },
    { id: 'csk100', label: 'Countersunk 100° screw', for: [B], grip: true, drives: ['lobe', 'cross', 'hex'], sunk: true, head: (d, b) => ({ round: sunk(b, 1.9 * d, 100, 0.07 * d), key: af(LOWKEY, d, 0.62), deep: 0.28 * d }) },
    { id: 'raised', label: 'Raised countersunk screw', for: [A], drives: ['cross', 'lobe'], sunk: true, head: (d, b) => { const s = sunk(b, 1.9 * d, 90, 0.07 * d), z = s[2][1]; return { round: [...s, ...dome(0.95 * d, 0.2 * d, z, 0)], key: 0, deep: 0.38 * d }; } },
    { id: 'pan', label: 'Pan head screw', for: [A, B], drives: ['lobe', 'cross', 'hex'], head: (d) => ({ round: pan(1.95 * d, 0.68 * d, 0.45, 0.55), key: af(LOWKEY, d, 0.62), deep: 0.36 * d }) },
    { id: 'cheese', label: 'Cheese head screw', for: [A], drives: ['lobe', 'cross'], head: (d) => ({ round: [[0.82 * d, 0], [0.82 * d, r2(0.65 * d)]], key: 0, deep: 0.33 * d }) },
    { id: 'truss', label: 'Truss head screw', for: [A], drives: ['cross', 'lobe'], head: (d) => ({ round: pan(2.25 * d, 0.55 * d, 0.2, 0.1), key: 0, deep: 0.33 * d }) },
    { id: 'roundhead', label: 'Round head bolt', for: [A], drives: ['none', 'cross'], head: (d) => ({ round: pan(1.9 * d, 0.62 * d, 0.1, 0.12), key: 0, deep: 0.36 * d }) },
    { id: 'square', label: 'Square head bolt', for: [A], drives: ['none'], left: 'the four sides of the head: planned and pressed as a round head of the same section', head: (d) => ({ round: [[r2(0.5642 * 1.5 * d), 0], [r2(0.5642 * 1.5 * d), r2(0.65 * d)]] }) },
    { id: 'pinhead', label: 'Headed pin, no thread', for: [A, B], plain: true, drives: ['none'], head: (d) => ({ round: [[0.78 * d, 0], [0.78 * d, r2(0.33 * d)]] }) },
    { id: 'rivetdome', label: 'Solid rivet, domed head', for: [B, A], plain: true, rivet: true, drives: ['none'], head: (d) => ({ round: pan(2 * d, 0.45 * d, 0.3, 0.35) }) },
    { id: 'rivetcsk', label: 'Solid rivet, countersunk 100°', for: [B], plain: true, rivet: true, sunk: true, drives: ['none'], head: (d, b) => ({ round: sunk(b, 1.8 * d, 100, 0.05 * d) }) },
  ];
  /* what cannot be chosen, and why: said in the window */
  const NOT = 'Not in the list, because Auto Stages cannot plan them yet: set screws and studs (no head), T-heads, square necks, wheel bolts with a cone or ball seat, blind rivets, lockbolts.';
  /* the usual wire for the two fields, to start with; the keys of fea-materials.js */
  const MATS = { auto: ['10B21', 'SCM435', 'AISI4037', 'C1018', 'C1010', 'SS302HQ', 'SS316Cu'], aero: ['A286', 'AISI4340', 'SS302HQ', 'Monel400', 'Ti6Al4V'], rivet: ['Al2024O', 'Al5056O', 'Al1100', 'Monel400', 'A286', 'C1010'] };
  const WARM = { Ti6Al4V: 650 };      // degrees C
  const get = (id) => F.find((q) => q.id === id) || null, list = (field) => F.filter((q) => q.for.includes(field));
  const sizes = (f, field) => (f.rivet ? RIVET : field === B ? [...UNF, ...METRIC.slice(1, 9)] : [...METRIC, ...UNC]), materials = (f, field) => (f.rivet ? MATS.rivet : MATS[field] || MATS.auto);
  const diameter = (size) => { const m = /^([\d.]+) mm$/.exec(size), i = /^(\d+)\/(\d+) in$/.exec(size); if (m) return { d: +m[1] }; if (i) return { d: (+i[1] / +i[2]) * IN }; const t = PTF().threadBlank(size); return t ? { d: t.d, t } : null; };
  const vol = (o) => { let v = 0; for (let i = 1; i < o.length; i++) v += ((o[i][0] ** 2 + o[i][0] * o[i - 1][0] + o[i - 1][0] ** 2) * (o[i][1] - o[i - 1][1])) / 3; return v * Math.PI; };

  /* { kind, field, size, L, threadL (0 = all), drive, material } -> what AutoStage.pick answers, or { ok: false, why } */
  function make(c) {
    const f = get(c.kind), no = (why) => ({ ok: false, why }); if (!f) return no('This kind is not in the list.'); const s = diameter(c.size); if (!s) return no(`The size ${c.size} is not known.`); const d = s.d, t = f.plain ? null : s.t, L = +c.L; if (!f.plain && !t) return no(`${c.size} is not a thread.`);
    if (!(L >= d && L <= 40 * d)) return no(`The length must lie between ${r2(d)} and ${r2(40 * d)} mm for ${c.size}.`);
    const drive = f.drives.includes(c.drive) ? c.drive : f.drives[0], note = [], left = f.left ? [f.left] : [];
    /* the shank: grip and thread; a countersunk head counts in the length */
    const body = t ? t.blank : r2(d), TL = t && c.threadL > 0 && c.threadL < L - 0.1 * d ? +c.threadL : 0, first = TL ? r2(d - 0.01 * d) : body, H = f.head(d, first / 2 * 2), under = f.sunk ? r3(L - H.round[H.round.length - 1][1]) : L;
    if (under < 0.6 * d || (TL && under - TL < 0.1)) return no('The shank is too short for this head and thread.');
    const steps = TL ? [{ d: first, l: r3(under - TL) }, { d: body, l: TL, rolled: true }] : [{ d: body, l: under, ...(t ? { rolled: true } : {}) }];
    const part = { partKind: 'headed', headShape: H.headShape || 'round', headD: 0, headH: 0, flangeD: 0, flangeH: 0, flangeConeDeg: 0, boreD: 0, steps, shankD: first, shankL: under, headVolMm3: 0, recessVolMm3: 0, recess: null, outline: null };
    if (!H.round) Object.assign(part, H);
    else {
      const o = H.round.map((q) => q.map(r3)), W = Math.max(...o.map((q) => q[0])), top = o[o.length - 1][1]; part.outline = o; part.headD = r3(2 * W); part.headH = top; let v = vol(o);
      if (drive !== 'none') {
        const depth = r2(Math.min(H.deep, top * 0.72)), draftDeg = 0.3, more = 2 * Math.tan(rad(draftDeg)) * depth + 0.02;
        if (drive === 'hex') { const a = r2(H.key + more); part.recess = { kind: 'hex', n: 6, af: a, d: r2(a * 1.1547), depth, draftDeg }; part.recessVolMm3 = r3((Math.sqrt(3) / 2) * a * a * depth); note.push(`hexagon socket for a ${r2(H.key)} mm key`); }
        else { const e = r2((drive === 'lobe' ? 0.74 : 0.46) * d); part.recess = { kind: 'round', n: 0, af: 0, d: e, depth, draftDeg }; part.recessVolMm3 = r3((Math.PI / 4) * e * e * depth); left.push(`the form of the ${DRIVES[drive]} drive: drawn and pressed as a round pin Ø${e} with about the same section. Order the pin after the drawing of the drive`); }
        v -= part.recessVolMm3;
      }
      part.headVolMm3 = r3(v);
    }
    const shank = steps.reduce((m, q) => m + (Math.PI / 4) * q.d * q.d * q.l, 0), high = part.headH + part.flangeH, whole = PTF().partVolumes({ ...part, thread: t ? t.name : '', matKey: c.material }), name = `${f.label}, ${c.size} × ${r2(L)}`;
    return { ok: true, name, catalog: { ...c, drive, threadL: TL }, h: { ok: true, part, note, left, steps: steps.map((q) => ({ d: q.d, l: q.l })), length: r3(under + high), volume: r3(part.headVolMm3 > 0 ? part.headVolMm3 + shank : whole.vNet) }, thread: t ? { name: t.name, from: 'catalog' } : {}, material: c.material || '', ...(WARM[c.material] ? { warm: WARM[c.material] } : {}), notes: [...(WARM[c.material] ? [`This alloy cracks when it is headed cold: it is planned warm, at ${WARM[c.material]} °C. Change the temperature above if your shop uses another.`] : []), `Chosen from the list: ${name}${t ? `, thread ${TL ? `${r2(TL)} long` : 'over the whole shank'}` : ''}. Apart from thread and key these are start values by proportion, not those of a standard: compare them with your drawing and change them above.`] };
  }
  /* side view for the tile: lines in mm, head upwards, z = 0 under the head (of a countersunk head: its lower end) */
  function picture(id, drive) {
    const f = get(id), d = 10, H = f.head(d, d), o = [[d / 2, -14]], face = [], low = -14; let top;
    if (H.round) { o.push([d / 2, 0], ...H.round); top = H.round[H.round.length - 1][1]; } else {
      const w = (H.headD / 2) * (H.headShape === 'round' ? 1 : 1.1547), foot = H.flangeH || 0, rise = H.flangeD ? (H.flangeD / 2 - w) * Math.tan(rad(H.flangeConeDeg)) : 0; top = foot + H.headH; o.push([d / 2, 0]); if (H.flangeD) o.push([H.flangeD / 2, 0], [H.flangeD / 2, foot], [w, foot + rise]); else o.push([w, 0]); o.push([w, top - 0.6], [w - 1, top]);
      for (const r of id === 'lobeflange' ? [0.3, 0.75] : H.headShape === 'bihex' ? [0.26, 0.71] : [0.5]) face.push([[w * r, foot + rise], [w * r, top - 0.6]]);
    }
    if (id === 'square') face.push([[0, 0], [0, top]]);
    const k = drive || f.drives[0], dr = k === 'none' ? null : { w: k === 'hex' ? H.key * 0.577 : (k === 'lobe' ? 0.37 : 0.23) * d, z: top - Math.min(H.deep, top * 0.72) }; return { o, face, dr, top, low, thread: !f.plain };
  }
  return { DRIVES, NOT, get, list, sizes, materials, diameter, make, picture, kinds: () => F.slice() };
})();

if (typeof module !== 'undefined') module.exports = FastenerCatalog;
if (typeof window !== 'undefined') window.FastenerCatalog = FastenerCatalog;
