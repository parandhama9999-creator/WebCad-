// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Shop Trial Calibration & Press Benchmark Manager (pure JS, no DOM)
 * Records measured shop press trials (load kN, AF/flange size mm, springback, defect outcome),
 * compares them against solver predictions, and derives empirical flow-stress (kFactor)
 * and friction (mu) calibration adjustments for shop-accurate forming predictions. */
'use strict';

const ShopCal = (() => {
  const OUTCOMES = ['PASS', 'UNDERFILL', 'FOLD', 'CRACK', 'TOOL_FAIL'];
  const num = (v, fb = 0) => { const x = Number(v); return Number.isFinite(x) ? x : fb; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const r2 = (v) => +Number(v || 0).toFixed(2);

  function sanitizeTrial(raw) {
    const t = raw || {};
    const outcome = OUTCOMES.includes(t.outcome) ? t.outcome : 'PASS';
    return {
      id: String(t.id || `tr-${Date.now()}-${Math.floor(Math.random() * 1e4)}`).slice(0, 48),
      date: String(t.date || new Date().toISOString().slice(0, 10)).slice(0, 16),
      label: String(t.label || 'Shop Trial').trim().slice(0, 64),
      partName: String(t.partName || '').trim().slice(0, 64),
      matKey: String(t.matKey || 'C1018').trim().slice(0, 32),
      wireD: r2(clamp(num(t.wireD, 0), 0, 250)),
      blankL: r2(clamp(num(t.blankL, 0), 0, 800)),
      measuredLoadKN: r2(clamp(num(t.measuredLoadKN, 0), 0, 50000)),
      predictedLoadKN: r2(clamp(num(t.predictedLoadKN, 0), 0, 50000)),
      measuredFlangeD: r2(clamp(num(t.measuredFlangeD, 0), 0, 400)),
      predictedFlangeD: r2(clamp(num(t.predictedFlangeD, 0), 0, 400)),
      measuredAF: r2(clamp(num(t.measuredAF, 0), 0, 400)),
      predictedAF: r2(clamp(num(t.predictedAF, 0), 0, 400)),
      measuredSpringbackMm: +num(t.measuredSpringbackMm, 0).toFixed(3),
      predictedSpringbackMm: +num(t.predictedSpringbackMm, 0).toFixed(3),
      pressTon: r2(clamp(num(t.pressTon, 0), 0, 10000)),
      dieTempC: r2(clamp(num(t.dieTempC, 60), 0, 800)),
      friction: +clamp(num(t.friction, 0.1), 0.01, 0.5).toFixed(3),
      outcome,
      notes: String(t.notes || '').trim().slice(0, 200),
    };
  }

  function compare(trial, overridePred = null) {
    const t = sanitizeTrial(trial);
    const predLoad = overridePred && overridePred.loadKN > 0 ? num(overridePred.loadKN) : t.predictedLoadKN;
    const predFlange = overridePred && overridePred.flangeD > 0 ? num(overridePred.flangeD) : t.predictedFlangeD;
    const predAF = overridePred && overridePred.af > 0 ? num(overridePred.af) : t.predictedAF;
    const predSB = overridePred && overridePred.springbackMm != null ? num(overridePred.springbackMm) : t.predictedSpringbackMm;

    const loadErrPct = t.measuredLoadKN > 0 && predLoad > 0 ? +(((t.measuredLoadKN - predLoad) / t.measuredLoadKN) * 100).toFixed(1) : null;
    const kFactor = t.measuredLoadKN > 0 && predLoad > 0 ? +clamp(t.measuredLoadKN / predLoad, 0.5, 2.0).toFixed(3) : 1.0;
    const flangeErrMm = t.measuredFlangeD > 0 && predFlange > 0 ? +((t.measuredFlangeD - predFlange).toFixed(2)) : null;
    const afErrMm = t.measuredAF > 0 && predAF > 0 ? +((t.measuredAF - predAF).toFixed(2)) : null;
    const springbackErrMm = (t.measuredSpringbackMm || predSB) ? +((t.measuredSpringbackMm - predSB).toFixed(3)) : null;

    /* Back-calculate empirical friction: higher measured load or smaller flange spread suggests higher tool friction */
    let muAdj = t.friction;
    if (loadErrPct != null) muAdj = clamp(t.friction + 0.002 * clamp(loadErrPct, -25, 25), 0.02, 0.45);
    if (flangeErrMm != null && flangeErrMm < -0.15) muAdj = clamp(muAdj + 0.02, 0.02, 0.45);
    const recommendedMu = +muAdj.toFixed(3);

    const absErr = loadErrPct != null ? Math.abs(loadErrPct) : 0;
    const status = t.outcome !== 'PASS' ? 'RISK' : absErr > 20 ? 'RISK' : absErr > 8 ? 'WARN' : 'PASS';
    const tag = status === 'PASS' ? 'MATCH' : status === 'WARN' ? 'TUNE' : 'RECHECK';
    const notes = [];
    if (loadErrPct != null) notes.push(`Load Δ ${loadErrPct > 0 ? '+' : ''}${loadErrPct}% (measured ${t.measuredLoadKN} vs pred ${r2(predLoad)} kN)`);
    if (flangeErrMm != null) notes.push(`Flange Δ ${flangeErrMm > 0 ? '+' : ''}${flangeErrMm} mm`);
    if (afErrMm != null) notes.push(`AF Δ ${afErrMm > 0 ? '+' : ''}${afErrMm} mm`);
    if (t.outcome !== 'PASS') notes.push(`Shop defect recorded: ${t.outcome}`);
    return { loadErrPct, flangeErrMm, afErrMm, springbackErrMm, kFactor, recommendedMu, status, tag, notes };
  }

  function calibrate(trials, matKey = null) {
    const clean = (Array.isArray(trials) ? trials : []).map(sanitizeTrial).filter((t) => (!matKey || t.matKey === matKey) && t.measuredLoadKN > 0 && t.predictedLoadKN > 0);
    if (!clean.length) return { count: 0, kFactor: 1.0, recommendedMu: null, avgLoadErrPct: 0, maxAbsErrPct: 0, summary: 'No matching shop press trials with measured & predicted loads.' };
    const cmps = clean.map((t) => compare(t));
    const avgK = +(cmps.reduce((s, c) => s + c.kFactor, 0) / cmps.length).toFixed(3);
    const avgMu = +(cmps.reduce((s, c) => s + c.recommendedMu, 0) / cmps.length).toFixed(3);
    const avgErr = +(cmps.reduce((s, c) => s + (c.loadErrPct || 0), 0) / cmps.length).toFixed(1);
    const maxAbs = +Math.max(...cmps.map((c) => Math.abs(c.loadErrPct || 0))).toFixed(1);
    return {
      count: clean.length,
      kFactor: avgK,
      recommendedMu: avgMu,
      avgLoadErrPct: avgErr,
      maxAbsErrPct: maxAbs,
      summary: `${clean.length} trial(s)${matKey ? ` for ${matKey}` : ''}: avg load delta ${avgErr > 0 ? '+' : ''}${avgErr}%, suggested flow multiplier kFactor ${avgK}×, friction μ ${avgMu}.`,
    };
  }

  function parseCSV(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const unq = (s) => String(s || '').trim().replace(/^"|"$/g, '').replace(/""/g, '"');
    const out = [];
    for (const line of lines) {
      const cols = line.split(/[,;\t]/).map(unq);
      if (cols.length < 4 || /^label$/i.test(cols[0])) continue;
      if (cols.length >= 11) {
        out.push(sanitizeTrial({
          label: cols[0], matKey: cols[1] || 'C1018', wireD: num(cols[2], 0), blankL: num(cols[3], 0),
          measuredLoadKN: num(cols[4], 0), predictedLoadKN: num(cols[5], 0),
          measuredFlangeD: num(cols[8], 0), predictedFlangeD: num(cols[9], 0),
          friction: num(cols[10], 0.1), outcome: OUTCOMES.includes((cols[11] || '').toUpperCase()) ? cols[11].toUpperCase() : 'PASS',
          notes: cols[12] || '',
        }));
      } else {
        out.push(sanitizeTrial({
          label: cols[0], matKey: cols[1] || 'C1018', wireD: num(cols[2], 0), measuredLoadKN: num(cols[3], 0),
          predictedLoadKN: num(cols[4], 0), measuredFlangeD: num(cols[5], 0), predictedFlangeD: num(cols[6], 0),
          friction: num(cols[7], 0.1), outcome: OUTCOMES.includes((cols[8] || '').toUpperCase()) ? cols[8].toUpperCase() : 'PASS',
          notes: cols[9] || '',
        }));
      }
    }
    return out;
  }

  function toCSV(trials) {
    const hdr = 'label,matKey,wireD_mm,blankL_mm,measuredLoad_kN,predictedLoad_kN,loadErr_pct,kFactor,measuredFlangeD_mm,predictedFlangeD_mm,friction,outcome,notes';
    const rows = (Array.isArray(trials) ? trials : []).map((raw) => {
      const t = sanitizeTrial(raw), c = compare(t);
      const q = (s) => `"${String(s || '').replace(/"/g, '""')}"`;
      return [q(t.label), t.matKey, t.wireD, t.blankL, t.measuredLoadKN, t.predictedLoadKN, c.loadErrPct ?? '', c.kFactor, t.measuredFlangeD, t.predictedFlangeD, t.friction, t.outcome, q(t.notes)].join(',');
    });
    return [hdr, ...rows].join('\n') + '\n';
  }

  return { OUTCOMES, sanitizeTrial, compare, calibrate, parseCSV, toCSV };
})();

if (typeof module !== 'undefined') module.exports = ShopCal;
if (typeof window !== 'undefined') window.ShopCal = ShopCal;
