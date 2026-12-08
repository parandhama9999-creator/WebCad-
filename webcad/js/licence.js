// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD licence verification (browser).
 *
 * A licence key is a self-checking, vendor-signed text token:
 *   WCAD1.<payload>.<signature>
 * payload   = base64url(JSON { v:1, name, email?, plan:'lifetime'|'term', exp?:'YYYY-MM-DD',
 *                                seats:n, serial:'WC-xxxx', iat:'YYYY-MM-DD', kind:'paid' })
 * signature = base64url(Ed25519 signature of the ASCII string "WCAD1.<payload>")
 *
 * Only Ed25519 *verification* lives here. The private (signing) key never ships in the app;
 * vendor tools that mint keys are kept outside this repository (see docs/SALES-SETUP.md).
 * Verification is offline, so an activated copy keeps working with no network connection.
 *
 * Trial: 14 days from first launch. The trial clock is stored locally and monotonic
 * (forward-only), so moving the system clock backwards does not extend it. This is a
 * convenience deterrent, not copy protection — anyone with the app files can reset the clock.
 */
'use strict';

const WebCADLicence = (() => {
  /* Vendor Ed25519 public key (SPKI DER, base64). Empty until the vendor keypair is installed. */
  const PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEASPwzjzMS4jFm5nO2BE4ny6+uYmn9E954qgegeoC8sQI=';
  const TRIAL_DAYS = 14;
  const TRIAL_KEY = 'webcad.trial.v1';
  const MAX_SKEW_MS = 2 * 24 * 3600 * 1000; // allow the clock to be this far "in the future" without failing a key

  const DAY_MS = 24 * 3600 * 1000;
  const todayISO = (ms) => new Date(ms == null ? Date.now() : ms).toISOString().slice(0, 10);
  const b64urlToBytes = (s) => {
    const b64 = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  };
  const parseKey = (raw) => {
    const text = String(raw || '').trim().replace(/\s+/g, '');
    if (!text) return { ok: false, reason: 'empty' };
    const parts = text.split('.');
    if (parts.length !== 3 || parts[0] !== 'WCAD1' || !parts[1] || !parts[2]) return { ok: false, reason: 'format' };
    let payload;
    try {
      const bytes = b64urlToBytes(parts[1]);
      payload = JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (e) { return { ok: false, reason: 'decode' }; }
    if (!payload || typeof payload !== 'object' || payload.v !== 1 || typeof payload.serial !== 'string' || !payload.serial) {
      return { ok: false, reason: 'payload' };
    }
    return { ok: true, key: text, payload, signingInput: `WCAD1.${parts[1]}`, signature: parts[2] };
  };
  // Verify the Ed25519 signature with WebCrypto. Fails closed when no public key is installed.
  const verifySignature = async (parsed) => {
    if (!PUBLIC_KEY_B64 || PUBLIC_KEY_B64.indexOf('__WEBCAD') === 0) return { ok: false, reason: 'no-vendor-key' };
    try {
      const der = b64urlToBytes(PUBLIC_KEY_B64);
      const key = await crypto.subtle.importKey('spki', der, { name: 'Ed25519' }, false, ['verify']);
      const okSig = await crypto.subtle.verify('Ed25519', key, b64urlToBytes(parsed.signature), new TextEncoder().encode(parsed.signingInput));
      return okSig ? { ok: true } : { ok: false, reason: 'signature' };
    } catch (e) { return { ok: false, reason: 'crypto-unavailable' }; }
  };
  const checkPayloadDates = (payload, nowMs) => {
    const now = nowMs == null ? Date.now() : nowMs;
    const today = todayISO(now);
    if (payload.exp && payload.exp < today) return { ok: false, reason: 'expired', exp: payload.exp };
    if (payload.iat && payload.iat > todayISO(now + MAX_SKEW_MS)) return { ok: false, reason: 'issued-in-future', iat: payload.iat };
    return { ok: true };
  };
  /* Synchronous structural check usable at boot without waiting on WebCrypto (format + expiry).
     The cryptographic signature is checked separately by verify(). */
  const inspect = (raw, nowMs) => {
    const parsed = parseKey(raw);
    if (!parsed.ok) return parsed;
    const dates = checkPayloadDates(parsed.payload, nowMs);
    if (!dates.ok) return { ok: false, reason: dates.reason, payload: parsed.payload, exp: dates.exp };
    return { ok: true, payload: parsed.payload, key: parsed.key };
  };
  const verify = async (raw, nowMs) => {
    const parsed = parseKey(raw);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };
    const sig = await verifySignature(parsed);
    if (!sig.ok) return { ok: false, reason: sig.reason, payload: parsed.payload };
    const dates = checkPayloadDates(parsed.payload, nowMs);
    if (!dates.ok) return { ok: false, reason: dates.reason, payload: parsed.payload, exp: dates.exp };
    return { ok: true, payload: parsed.payload, key: raw };
  };

  /* ----------------------------- 14-day trial clock ----------------------------- */
  function trialState(nowMs) {
    const now = nowMs == null ? Date.now() : nowMs;
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(TRIAL_KEY) || 'null'); } catch (e) { stored = null; }
    if (!stored || typeof stored !== 'object' || !isFinite(stored.first) || !isFinite(stored.last)) {
      stored = { first: now, last: now };
    }
    // Clock movement backwards never shortens the trial: effective "now" only moves forward.
    const effectiveNow = Math.max(now, stored.last);
    if (effectiveNow !== stored.last || stored.first > effectiveNow) stored.last = effectiveNow;
    try { localStorage.setItem(TRIAL_KEY, JSON.stringify(stored)); } catch (e) { /* storage unavailable: treat as trial */ }
    const elapsedDays = Math.floor((effectiveNow - stored.first) / DAY_MS);
    const daysLeft = Math.max(0, TRIAL_DAYS - elapsedDays);
    return { daysLeft, expired: daysLeft <= 0, firstRun: todayISO(stored.first), expiresOn: todayISO(stored.first + TRIAL_DAYS * DAY_MS) };
  }
  const resetTrial = () => { try { localStorage.removeItem(TRIAL_KEY); } catch (e) { /* ignore */ } };

  /* ----------------------------- storage of the key ----------------------------- */
  const KEYS = ['webcad.licence.v1', 'webcad.license.v1'];
  function readStoredKey() {
    for (const k of KEYS) { try { const v = localStorage.getItem(k); if (v) return v; } catch (e) { /* ignore */ } }
    return '';
  }
  function writeStoredKey(key) {
    try { localStorage.setItem(KEYS[0], String(key == null ? '' : key)); } catch (e) { /* ignore */ }
  }
  function removeStoredKey() {
    for (const k of KEYS) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  }

  /* ----------------------------- activation gate ----------------------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REASON_TEXT = {
    empty: 'Paste your licence key to activate.',
    format: 'That does not look like a WebCAD licence key (it should start with WCAD1.).',
    decode: 'That licence key could not be read. Copy the whole key again.',
    payload: 'That licence key is incomplete. Copy the whole key again.',
    signature: 'This licence key is not valid for WebCAD (signature check failed).',
    'crypto-unavailable': 'Licence checking is unavailable in this browser (HTTPS is required).',
    'no-vendor-key': 'Licence verification is not configured in this build.',
    expired: 'This licence key has expired.',
    'issued-in-future': 'This licence key is dated in the future. Check the computer clock and try again.',
  };
  // Status of the current copy: {mode:'licensed'|'trial'|'expired', ...}
  async function status(nowMs) {
    const stored = readStoredKey();
    if (stored) {
      const v = await verify(stored, nowMs);
      if (v.ok) return { mode: 'licensed', payload: v.payload, serial: v.payload.serial, name: v.payload.name || '', plan: v.payload.plan, exp: v.payload.exp || null };
      return { mode: 'invalid', reason: v.reason, reasonText: REASON_TEXT[v.reason] || 'This licence key is not valid.' };
    }
    const t = trialState(nowMs);
    if (t.expired) return { mode: 'expired', ...t };
    return { mode: 'trial', daysLeft: t.daysLeft, expiresOn: t.expiresOn, firstRun: t.firstRun };
  }
  // Synchronous boot check: only decides whether the gate must be shown before anything interactive.
  function needsGate(nowMs) {
    const stored = readStoredKey();
    if (stored) {
      const i = inspect(stored, nowMs);
      return !i.ok; // a structurally bad/expired stored key forces re-activation
    }
    const t = trialState(nowMs);
    return t.expired;
  }
  // Show the activation modal. Resolves true when the copy becomes usable (licensed or trial left).
  function showGate(onActivated) {
    return new Promise((resolve) => {
      const root = document.getElementById('licenceGate');
      if (!root) { resolve(true); return; }
      const msg = root.querySelector('[data-lic-msg]');
      const input = root.querySelector('[data-lic-key]');
      const btn = root.querySelector('[data-lic-activate]');
      const cont = root.querySelector('[data-lic-continue]');
      const buy = root.querySelector('[data-lic-buy]');
      const price = root.querySelector('[data-lic-price]');
      const t = trialState();
      if (price) price.textContent = `₹50,000 lifetime licence (one-time payment). 14-day free trial — ${t.daysLeft} day(s) left.`;
      if (buy && buy.dataset.licUrl) buy.href = buy.dataset.licUrl;
      const refresh = async () => {
        const s = await status();
        if (cont) cont.hidden = !(s.mode === 'trial' && s.daysLeft > 0);
        return s;
      };
      const finish = (value) => {
        root.hidden = true;
        root.style.display = 'none';
        if (onActivated) onActivated(value);
        resolve(value);
      };
      if (btn) btn.onclick = async () => {
        btn.disabled = true;
        const raw = input ? input.value : '';
        const v = await verify(raw);
        btn.disabled = false;
        if (v.ok) {
          writeStoredKey(raw.trim());
          if (msg) msg.textContent = `Licence activated — thank you${v.payload.name ? ', ' + v.payload.name : ''}.`;
          setTimeout(() => finish(true), 350);
        } else if (msg) msg.textContent = REASON_TEXT[v.reason] || 'This licence key is not valid.';
      };
      if (cont) cont.onclick = () => finish(true);
      if (input) input.onkeydown = (ev) => { if (ev.key === 'Enter' && btn && !btn.disabled) btn.click(); };
      root.hidden = false;
      root.style.display = 'grid';
      refresh();
      if (input) setTimeout(() => input.focus(), 0);
    });
  }

  return {
    PUBLIC_KEY_B64, TRIAL_DAYS, TRIAL_KEY,
    parseKey, inspect, verify, trialState, resetTrial,
    readStoredKey, writeStoredKey, removeStoredKey,
    status, needsGate, showGate,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WebCADLicence;
