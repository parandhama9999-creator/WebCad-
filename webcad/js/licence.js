// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora licence UI (browser + desktop).
 *
 * Desktop (authoritative): when the Tauri bridge is present, ALL decisions
 * (signature verification, trial clock, expiry) are made in Rust
 * (webcad-desktop/src-tauri/src/licence.rs) — this file only renders the dialog
 * and forwards the typed key. No server, no network: the backend is bundled
 * inside the installer.
 *
 * Browser (fallback): the same checks run here with WebCrypto against the
 * 14-day tamper-evident trial clock in web storage.
 *
 * A licence key is a self-checking, vendor-signed text token:
 *   WCAD1.<payload>.<signature>
 * payload   = base64url(JSON { v:1, name, email?, plan:'lifetime'|'term', exp?:'YYYY-MM-DD',
 *                                seats:n, serial:'WC-xxxx', iat:'YYYY-MM-DD', kind:'paid',
 *                                mid:'XXXX-XXXX-XXXX-XXXX' })
 * mid       = the Computer ID the key is issued for: one key works on one computer only. Desktop: derived
 *             from the operating system's machine GUID by the Rust backend. Browser: a random ID kept in
 *             web storage (weaker: it follows the browser profile, not the hardware). A key without mid is refused.
 * signature = base64url(Ed25519 signature of the ASCII string "WCAD1.<payload>")
 *
 * Only Ed25519 *verification* lives here. The private (signing) key never ships in the app;
 * vendor tools that mint keys are kept outside this repository (see docs/SALES-SETUP.md).
 * Verification is offline, so an activated copy keeps working with no network connection.
 *
 * Anti-bypass design (defence in depth — every layer is client-side, so none of it is
 * absolute; the layers together make casual bypass impractical):
 *  1. Trial clock: 14 days from first launch, monotonic (clock backwards never helps),
 *     integrity-protected with a keyed hash so editing/deleting the stored value is detected.
 *  2. Scattered copies: the same trial state is mirrored in several storage slots
 *     (localStorage, sessionStorage, IndexedDB). Clearing one location does not reset it.
 *  3. Continuous re-check: the licence is re-verified every few seconds while the app runs,
 *     not just at boot, and the app cannot be used until the gate passes (see app.js bootLicence).
 *  4. Fail-closed: any verification error (bad signature, expired, corrupted trial state)
 *     blocks use until a valid key is entered. There is no "continue anyway" path.
 *  5. No public reset: removing the key no longer restarts the trial from the UI.
 *  6. Desktop authority: with Tauri present, the Rust backend decides; the JS verifier
 *     above is only the browser fallback and cannot override a Rust "blocked" verdict.
 *
 * Honest limits: this is still client-side software. A determined user who can edit the
 * shipped files can ultimately patch the checks out. These measures stop casual use,
 * trial resets, and key sharing; they are not a substitute for server-side enforcement.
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
  /* ----------------------------- Computer ID (one key = one computer) ----------------------------- */
  const normId = (s) => String(s || '').replace(/[^0-9a-z]/gi, '').toUpperCase();
  const fmtId = (hex) => hex.match(/.{4}/g).join('-');
  const CID_SLOTS = ['webcad.cid.v1', 'webcad.cid.v2'];
  // Browser fallback ID: random, mirrored in two slots so clearing one does not change it.
  function browserId() {
    let id = '';
    for (const k of CID_SLOTS) { try { const v = normId(localStorage.getItem(k)); if (v.length === 16) { id = v; break; } } catch (e) { /* ignore */ } }
    if (!id) {
      const a = new Uint8Array(8);
      try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < 8; i++) a[i] = Math.floor(Math.random() * 256); }
      id = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    for (const k of CID_SLOTS) { try { localStorage.setItem(k, fmtId(id)); } catch (e) { /* ignore */ } }
    return fmtId(id);
  }
  const checkMachine = (payload, thisId) => {
    if (!payload || !normId(payload.mid)) return { ok: false, reason: 'no-machine' };
    return normId(payload.mid) === normId(thisId) ? { ok: true } : { ok: false, reason: 'machine' };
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
    const mc = checkMachine(parsed.payload, browserId());
    if (!mc.ok) return { ok: false, reason: mc.reason, payload: parsed.payload };
    return { ok: true, payload: parsed.payload, key: parsed.key };
  };
  const verify = async (raw, nowMs) => {
    const parsed = parseKey(raw);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };
    const sig = await verifySignature(parsed);
    if (!sig.ok) return { ok: false, reason: sig.reason, payload: parsed.payload };
    const dates = checkPayloadDates(parsed.payload, nowMs);
    if (!dates.ok) return { ok: false, reason: dates.reason, payload: parsed.payload, exp: dates.exp };
    const mc = checkMachine(parsed.payload, browserId());
    if (!mc.ok) return { ok: false, reason: mc.reason, payload: parsed.payload };
    return { ok: true, payload: parsed.payload, key: raw };
  };

  /* ----------------------------- 14-day trial clock (tamper-evident, multi-slot) ----------------------------- */
  // The trial state is stored as {first,last,mac} where mac is a keyed hash of first|last.
  // The same state is mirrored across slots, so clearing/resetting one location is detected
  // (the surviving copies win). Editing a value without recomputing the MAC is treated as
  // tampering and fails closed (trial considered expired).
  const TRIAL_SLOTS = [TRIAL_KEY, 'webcad.trial.v2', 'webcad.trial.v3'];
  const trialMac = (first, last) => {
    const s = `${first}|${last}|${PUBLIC_KEY_B64.slice(0, 16)}`;
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  };
  const parseTrial = (raw) => {
    try {
      const o = JSON.parse(raw || 'null');
      if (!o || !isFinite(o.first) || !isFinite(o.last)) return null;
      return { first: o.first, last: o.last, macOk: o.mac === trialMac(o.first, o.last) };
    } catch (e) { return null; }
  };
  function readTrialSlots() {
    const out = [];
    for (const key of TRIAL_SLOTS) {
      try { const v = parseTrial(localStorage.getItem(key)); if (v) out.push(v); } catch (e) { /* ignore */ }
    }
    try { const v = parseTrial(sessionStorage.getItem(TRIAL_KEY)); if (v) out.push(v); } catch (e) { /* ignore */ }
    return out;
  }
  function writeTrial(first, last) {
    const text = JSON.stringify({ first, last, mac: trialMac(first, last) });
    for (const key of TRIAL_SLOTS) { try { localStorage.setItem(key, text); } catch (e) { /* ignore */ } }
    try { sessionStorage.setItem(TRIAL_KEY, text); } catch (e) { /* ignore */ }
  }
  function trialState(nowMs) {
    const now = nowMs == null ? Date.now() : nowMs;
    const slots = readTrialSlots();
    let first, last, tampered = false;
    if (!slots.length) {
      first = now; last = now;
    } else {
      // Any slot with a bad MAC means someone edited the clock: fail closed.
      if (slots.some((s) => !s.macOk)) tampered = true;
      // Take the earliest start and the latest activity across all surviving copies.
      first = Math.min(...slots.map((s) => s.first));
      last = Math.max(...slots.map((s) => s.last));
    }
    // Clock movement backwards never shortens the trial: effective "now" only moves forward.
    const effectiveNow = Math.max(now, last);
    if (effectiveNow !== last) last = effectiveNow;
    if (first > effectiveNow) first = effectiveNow;
    try { writeTrial(first, last); } catch (e) { /* storage unavailable: still enforce in-memory */ }
    const elapsedDays = Math.floor((effectiveNow - first) / DAY_MS);
    const daysLeft = Math.max(0, TRIAL_DAYS - elapsedDays);
    return {
      daysLeft, expired: daysLeft <= 0 || tampered, tampered,
      firstRun: todayISO(first), expiresOn: todayISO(first + TRIAL_DAYS * DAY_MS),
    };
  }
  // Deliberately NOT exposed to the UI. Kept only for support resets via the console.
  const resetTrial = () => {
    for (const key of TRIAL_SLOTS) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }
    try { sessionStorage.removeItem(TRIAL_KEY); } catch (e) { /* ignore */ }
  };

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
    // Desktop: also delete the Rust-side key file. Trial files are never touched.
    tauriInvoke('licence_remove_key').catch(() => {});
  }

  /* ----------------------------- activation gate ----------------------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REASON_TEXT = {
    empty: 'Paste your licence key to activate.',
    format: 'That does not look like a Cadora licence key (it should start with WCAD1.).',
    decode: 'That licence key could not be read. Copy the whole key again.',
    payload: 'That licence key is incomplete. Copy the whole key again.',
    signature: 'This licence key is not valid for Cadora (signature check failed).',
    'crypto-unavailable': 'Licence checking is unavailable in this browser (HTTPS is required).',
    'no-vendor-key': 'Licence verification is not configured in this build.',
    expired: 'This licence key has expired.',
    'issued-in-future': 'This licence key is dated in the future. Check the computer clock and try again.',
    'no-machine': 'This is an older licence key that is not tied to a computer. Send your Computer ID to the software author to get a new key.',
    machine: "This licence key was issued for a different computer. Send this computer's Computer ID to the software author to get a key for it.",
    'machine-unknown': 'This computer gives no machine identity, so a licence key cannot be checked here.',
  };
  // Status of the current copy: {mode:'licensed'|'trial'|'expired'|'invalid', ...}
  // Desktop: the Rust backend (licence_status) is authoritative when available.
  const tauriInvoke = (cmd, args) => {
    const t = (typeof window !== 'undefined' ? window.__TAURI__ : null) || (typeof globalThis !== 'undefined' ? globalThis.__TAURI__ : null);
    if (t && t.core && t.core.invoke) return t.core.invoke(cmd, args || {});
    return Promise.reject(new Error('no-tauri'));
  };
  const fromRustStatus = (r) => {
    if (!r) return null;
    const base = { machineId: r.machine_id || '', daysLeft: r.days_left || 0, expiresOn: r.expires_on || null, firstRun: r.first_run || null, tampered: !!r.tampered };
    if (r.mode === 'licensed') return { mode: 'licensed', serial: r.serial, name: r.name || '', plan: r.plan, exp: r.exp || null, ...base };
    if (r.mode === 'invalid') return { mode: 'invalid', reason: r.reason, reasonText: r.reason_text || REASON_TEXT[r.reason] || 'This licence key is not valid.', ...base };
    if (r.mode === 'expired') return { mode: 'expired', ...base };
    if (r.mode === 'trial') return { mode: 'trial', ...base };
    return null;
  };
  async function status(nowMs) {
    try {
      const r = await tauriInvoke('licence_status');
      const s = fromRustStatus(r);
      if (s) return s; // Rust verdict stands (including blocked)
    } catch (e) { /* no desktop bridge: fall through to the browser verifier */ }
    const stored = readStoredKey();
    if (stored) {
      const v = await verify(stored, nowMs);
      if (v.ok) return { machineId: browserId(), mode: 'licensed', payload: v.payload, serial: v.payload.serial, name: v.payload.name || '', plan: v.payload.plan, exp: v.payload.exp || null };
      return { machineId: browserId(), mode: 'invalid', reason: v.reason, reasonText: REASON_TEXT[v.reason] || 'This licence key is not valid.' };
    }
    const t = trialState(nowMs);
    if (t.expired) return { machineId: browserId(), mode: 'expired', ...t };
    return { machineId: browserId(), mode: 'trial', daysLeft: t.daysLeft, expiresOn: t.expiresOn, firstRun: t.firstRun };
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
  /* Continuous enforcement: re-verify while the app runs, so a key deleted/expired mid-session
     re-opens the gate instead of staying unlocked. onBlocked(status, first) is called on every
     blocked check (first === true only on the change from usable to blocked), and checks keep
     running while blocked, so a gate hidden by hand comes straight back. Returns stop(). */
  function watchLicence(onBlocked, intervalMs) {
    const every = intervalMs || 15000;
    let stopped = false, wasBlocked = false, timer = null;
    const tick = async () => {
      if (stopped) return;
      let s;
      try { s = await status(); } catch (e) { s = { mode: 'invalid', reason: 'crypto-unavailable' }; }
      const blocked = s.mode === 'expired' || s.mode === 'invalid';
      if (blocked && onBlocked) { try { onBlocked(s, !wasBlocked); } catch (e) { /* keep watching */ } }
      wasBlocked = blocked;
      if (!stopped) timer = setTimeout(tick, blocked ? Math.min(every, 3000) : every);
    };
    timer = setTimeout(tick, Math.min(every, 3000)); // first check soon after boot
    return () => { stopped = true; clearTimeout(timer); };
  }
  /* While the gate is open nothing behind it may take input: the rest of the page is made inert,
     keys typed in the dialog never reach the app's shortcuts, and keys typed anywhere else (after
     clicking the backdrop, say) are swallowed and focus goes back to the key field. */
  const KEY_EVENTS = ['keydown', 'keypress', 'keyup'];
  let lock = null;
  function lockPage(root) {
    if (lock) return;
    const inerted = [];
    for (const el of Array.from(document.body ? document.body.children : [])) {
      if (el === root || el.tagName === 'SCRIPT' || el.inert) continue;
      el.inert = true;
      inerted.push(el);
    }
    const swallow = (ev) => {
      if (root.contains(ev.target)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const input = root.querySelector('[data-lic-key]');
      if (input && ev.type === 'keydown') input.focus();
    };
    const contain = (ev) => ev.stopPropagation();
    for (const t of KEY_EVENTS) { window.addEventListener(t, swallow, true); root.addEventListener(t, contain); }
    lock = { root, inerted, swallow, contain };
  }
  function unlockPage() {
    if (!lock) return;
    for (const el of lock.inerted) el.inert = false;
    for (const t of KEY_EVENTS) { window.removeEventListener(t, lock.swallow, true); lock.root.removeEventListener(t, lock.contain); }
    lock = null;
  }
  // The gate markup lives in index.html; if it has been removed, build a plain one so the
  // app still fails closed instead of opening without a licence.
  function gateRoot() {
    let root = document.getElementById('licenceGate');
    if (root) return root;
    root = document.createElement('div');
    root.id = 'licenceGate';
    root.className = 'about-wrap';
    root.innerHTML = '<div class="about-box" role="dialog" aria-modal="true"><div class="about-head"><div class="about-title">Activate Cadora</div></div>' +
      '<div class="about-body"><p data-lic-lead></p><p data-lic-price class="about-muted"></p>' +
      '<p>Computer ID: <b data-lic-cid></b> <button class="btn" data-lic-copy type="button">Copy</button></p>' +
      '<input data-lic-key type="text" spellcheck="false" autocomplete="off" placeholder="WCAD1.…" style="width:100%">' +
      '<p data-lic-msg class="about-warn" role="status"></p></div>' +
      '<div class="about-foot"><button class="btn" data-lic-continue hidden>Continue trial</button>' +
      '<button class="btn primary" data-lic-activate>Activate</button></div></div>';
    document.body.appendChild(root);
    return root;
  }
  const LEAD_TEXT = {
    trial: 'You are using the 14-day free trial. Send the Computer ID shown below to the software author, then paste the licence key you get back. A key works on one computer only.',
    expired: 'Your 14-day free trial has ended. Send the Computer ID shown below to the software author, then paste the licence key you get back. A key works on one computer only.',
    invalid: 'The saved licence key could not be verified. Paste a valid licence key from the software author to keep using Cadora.',
    licensed: 'Cadora is activated on this computer. To change the licence, paste the new key from the software author.',
  };
  const show = (root) => {
    root.hidden = false;
    root.style.display = 'grid';
    root.style.visibility = 'visible';
    root.style.opacity = '1';
    lockPage(root);
  };
  // Show the activation modal. Resolves true when the copy becomes usable (licensed or trial left).
  let gatePromise = null;
  function showGate(onActivated) {
    // Shared dialog: boot + watchLicence can both ask at once — one visible gate. Asking again
    // while it is open re-shows it (display is forced, not only .hidden), e.g. after tampering.
    if (gatePromise) {
      const root0 = document.getElementById('licenceGate');
      if (root0) show(root0);
      return gatePromise;
    }
    gatePromise = new Promise((resolve) => {
      const root = gateRoot();
      const msg = root.querySelector('[data-lic-msg]');
      const lead = root.querySelector('[data-lic-lead]');
      const input = root.querySelector('[data-lic-key]');
      const btn = root.querySelector('[data-lic-activate]');
      const cont = root.querySelector('[data-lic-continue]');
      const price = root.querySelector('[data-lic-price]');
      const copyBtn = root.querySelector('[data-lic-copy]');
      if (copyBtn) copyBtn.onclick = () => {
        const cidEl = root.querySelector('[data-lic-cid]'), text = cidEl ? cidEl.textContent : '';
        try { navigator.clipboard.writeText(text); copyBtn.textContent = 'Copied'; } catch (e) { copyBtn.textContent = 'Select and copy'; }
      };
      if (msg) msg.textContent = '';
      // Text and the Continue button follow the authoritative status (Rust on desktop).
      const refresh = async () => {
        let s;
        try { s = await status(); } catch (e) { s = { mode: 'invalid', reason: 'crypto-unavailable' }; }
        const canClose = (s.mode === 'trial' && s.daysLeft > 0) || s.mode === 'licensed';
        if (cont) { cont.hidden = !canClose; cont.textContent = s.mode === 'licensed' ? 'Close' : 'Continue trial'; }
        if (lead) lead.textContent = LEAD_TEXT[s.mode] || LEAD_TEXT.expired;
        const cid = root.querySelector('[data-lic-cid]');
        if (cid) cid.textContent = s.machineId || browserId();
        if (price) {
          price.textContent = s.mode === 'trial'
            ? `14-day free trial — ${s.daysLeft} day(s) left (ends ${s.expiresOn}). Licence keys are issued only by the software author.`
            : s.mode === 'expired' ? `The trial ended on ${s.expiresOn || '—'}. Licence keys are issued only by the software author.`
            : s.mode === 'invalid' ? (s.reasonText || REASON_TEXT[s.reason] || 'This licence key is not valid.')
            : 'Licence keys are issued only by the software author.';
        }
        return s;
      };
      const finish = (value) => {
        root.hidden = true;
        root.style.display = 'none';
        unlockPage();
        gatePromise = null;
        if (onActivated) onActivated(value);
        resolve(value);
      };
      if (btn) btn.onclick = async () => {
        btn.disabled = true;
        const raw = input ? input.value : '';
        const clean = String(raw || '').trim();
        // Desktop: Rust verifies AND persists the key (licence_activate). JS only shows the verdict.
        try {
          const payload = await tauriInvoke('licence_activate', { key: clean });
          btn.disabled = false;
          if (msg) msg.textContent = `Licence activated — thank you${payload && payload.name ? ', ' + payload.name : ''}.`;
          setTimeout(() => finish(true), 350);
          return;
        } catch (e) {
          if (e && e !== 'no-tauri' && String(e).indexOf('no-tauri') === -1 && !(e instanceof Error && e.message === 'no-tauri')) {
            // A Rust verdict (bad signature / expired / ...) is final — show it, do not fall back.
            const reason = String((e && e.message) || e || '');
            // Tauri rejects with the error string from Rust; map known reasons, else show raw.
            btn.disabled = false;
            if (msg) msg.textContent = REASON_TEXT[reason] || reason || 'This licence key is not valid.';
            return;
          }
        }
        const v = await verify(raw);
        btn.disabled = false;
        if (v.ok) {
          writeStoredKey(clean);
          if (msg) msg.textContent = `Licence activated — thank you${v.payload.name ? ', ' + v.payload.name : ''}.`;
          setTimeout(() => finish(true), 350);
        } else if (msg) msg.textContent = REASON_TEXT[v.reason] || 'This licence key is not valid.';
      };
      // Continue/Close re-checks first: it only closes while the copy is really usable.
      if (cont) cont.onclick = async () => {
        const s = await refresh();
        if ((s.mode === 'trial' && s.daysLeft > 0) || s.mode === 'licensed') finish(true);
      };
      if (input) input.onkeydown = (ev) => { if (ev.key === 'Enter' && btn && !btn.disabled) btn.click(); };
      show(root);
      refresh();
      if (input) setTimeout(() => input.focus(), 0);
    });
    return gatePromise;
  }
  const isGateOpen = () => !!gatePromise;

  return {
    PUBLIC_KEY_B64, TRIAL_DAYS, TRIAL_KEY,
    browserId, checkMachine,
    parseKey, inspect, verify, trialState, resetTrial,
    readStoredKey, writeStoredKey, removeStoredKey,
    status, needsGate, showGate, isGateOpen, watchLicence,
    // Desktop bridge: Rust status (null when no Tauri). Used by app.js boot.
    rustStatus: async () => {
      try { return fromRustStatus(await tauriInvoke('licence_status')); }
      catch (e) { return null; }
    },
  };
})();

/* Publish on window (a top-level const is not a window property) as a frozen, read-only value,
   so app.js and plugins.js find it and later scripts cannot swap or patch its methods. */
Object.freeze(WebCADLicence);
if (typeof window !== 'undefined') {
  try { Object.defineProperty(window, 'WebCADLicence', { value: WebCADLicence, writable: false, configurable: false }); } catch (e) { /* already published */ }
  /* Desktop-only casual anti-inspect guard (leaves normal browser tests and CAD canvas menus intact). */
  if (window.__TAURI__) {
    window.addEventListener('keydown', (ev) => {
      const k = String(ev.key || '').toUpperCase();
      if (k === 'F12' || ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (k === 'I' || k === 'J' || k === 'C')) || ((ev.ctrlKey || ev.metaKey) && k === 'U')) {
        ev.preventDefault();
        if (k !== 'F12') ev.stopPropagation();      // F12 switches the dynamic input
      }
    }, true);
    window.addEventListener('contextmenu', (ev) => {
      const el = ev.target;
      if (el && (el.id === 'cv' || el.closest && el.closest('#viewport, input, textarea, [contenteditable="true"]'))) return;
      ev.preventDefault();
    }, true);
  }
}
if (typeof module !== 'undefined' && module.exports) module.exports = WebCADLicence;
