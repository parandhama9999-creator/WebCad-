// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Licence tests: trial clock (14 days, monotonic), key parsing, Ed25519 sign/verify round-trip
 * using a throwaway vendor keypair generated in-memory (never the real vendor key).
 * Run with: node webcad/tests/licence.test.js */
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const path = require('path');

const here = __dirname;

/* Minimal browser globals the module touches at load/trial time. */
let store = new Map();
let sess = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
global.sessionStorage = {
  getItem: (k) => (sess.has(k) ? sess.get(k) : null),
  setItem: (k, v) => sess.set(k, String(v)),
  removeItem: (k) => sess.delete(k),
};
global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');

function freshModule() {
  store = new Map(); sess = new Map();
  delete require.cache[require.resolve(path.join(here, '..', 'js', 'licence.js'))];
  return require(path.join(here, '..', 'js', 'licence.js'));
}
const Lic = freshModule();

const DAY = 24 * 3600 * 1000;
const T0 = Date.UTC(2026, 11, 8, 12, 0, 0); // 2026-12-08

let checks = 0;
function ok(name, cond) { checks++; assert.ok(cond, name); }

/* ---------------- Trial clock ------------------------------ */
{
  const t = Lic.trialState(T0);
  ok('trial starts with 14 days', t.daysLeft === 14 && !t.expired);
  ok('trial expiry date is first run + 14 days', t.expiresOn === '2026-12-22');
  const mid = Lic.trialState(T0 + 10 * DAY);
  ok('after 10 days, 4 days remain', mid.daysLeft === 4 && !mid.expired);
  const back = Lic.trialState(T0 + 2 * DAY); // clock moved backwards: must not restore the 12 days spent
  ok('moving the clock backwards does not extend the trial', back.daysLeft === 4);
  Lic.resetTrial();
  const fresh = Lic.trialState(T0);
  ok('resetTrial restarts the trial', fresh.daysLeft === 14);
}

/* Trial clock is integrity-protected: tampering fails closed (expired). */
{
  Lic.resetTrial();
  Lic.trialState(T0);
  const raw = JSON.parse(localStorage.getItem(Lic.TRIAL_KEY));
  raw.first = T0 + 10 * DAY; // pretend the trial started later
  localStorage.setItem(Lic.TRIAL_KEY, JSON.stringify(raw));
  const t = Lic.trialState(T0);
  ok('edited trial clock is detected and fails closed', t.tampered === true && t.expired === true);
}

/* Clearing one slot does not reset the trial (mirrors survive). */
{
  Lic.resetTrial();
  Lic.trialState(T0);
  Lic.trialState(T0 + 10 * DAY);
  localStorage.removeItem(Lic.TRIAL_KEY);
  const t = Lic.trialState(T0 + 10 * DAY);
  ok('clearing one storage slot does not reset the trial', t.daysLeft === 4 && !t.expired);
}

/* A completely corrupt slot alone is ignored (fresh trial), never a crash. */
{
  Lic.resetTrial();
  localStorage.setItem(Lic.TRIAL_KEY, 'not json {{{');
  const t = Lic.trialState(T0);
  ok('corrupt trial storage resets cleanly', t.daysLeft === 14 && !t.tampered);
}

/* Exact expiry boundary on a fresh trial. */
{
  Lic.resetTrial();
  Lic.trialState(T0);
  const almost = Lic.trialState(T0 + 13 * DAY + 3600000);
  ok('one hour before day 14 still has a day left', almost.daysLeft === 1 && !almost.expired);
  const end = Lic.trialState(T0 + 14 * DAY);
  ok('trial expires on day 14', end.expired === true && end.daysLeft === 0);
}

/* ---------------- Key parsing / inspection ---------------- */
{
  Lic.writeStoredKey('');
  const empty = Lic.inspect('');
  ok('empty key is rejected', !empty.ok && empty.reason === 'empty');
  const bad = Lic.inspect('hello world');
  ok('garbage is rejected', !bad.ok && bad.reason !== 'empty');
  const wrongPrefix = Lic.inspect('XXXX1.abc.def');
  ok('wrong prefix is rejected', !wrongPrefix.ok && wrongPrefix.reason === 'format');
}

/* ---------------- Signature round-trip with a test keypair ------------- */
{
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubB64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sign = (payload) => {
    const body = `WCAD1.${b64url(Buffer.from(JSON.stringify(payload), 'utf8'))}`;
    const sig = crypto.sign(null, Buffer.from(body, 'ascii'), privateKey);
    return `${body}.${b64url(sig)}`;
  };
  const MID = Lic.browserId();
  const payload = { v: 1, kind: 'paid', name: 'Test Buyer', plan: 'lifetime', seats: 1, serial: 'WC-TEST1', iat: '2026-12-08', mid: MID };
  const key = sign(payload);

  // Install the test public key exactly as a vendor build would (replace whatever ships).
  const src = require('fs').readFileSync(path.join(here, '..', 'js', 'licence.js'), 'utf8');
  const patched = src.replace(/const PUBLIC_KEY_B64 = '[^']*';/, `const PUBLIC_KEY_B64 = '${pubB64}';`);
  assert.ok(patched.includes(pubB64) && patched !== src, 'test public key installed into module copy');
  const tmpFile = path.join(__dirname, '.licence-test-module.js');
  require('fs').writeFileSync(tmpFile, patched);
  delete require.cache[require.resolve(tmpFile)];
  const Lic2 = require(tmpFile);
  require('fs').unlinkSync(tmpFile);

  (async () => {
    const good = await Lic2.verify(key, Date.UTC(2027, 5, 1));
    ok('valid signed lifetime key verifies', good.ok === true && good.payload.serial === 'WC-TEST1');

    const parts = key.split('.');
    const tampered = `WCAD1.${parts[1]}.${Buffer.from('x'.repeat(64)).toString('base64url')}`;
    const badSig = await Lic2.verify(tampered, Date.UTC(2027, 5, 1));
    ok('tampered signature is rejected', !badSig.ok && badSig.reason === 'signature');

    const expiredPayload = { ...payload, serial: 'WC-OLD1', plan: 'term', exp: '2026-12-31' };
    const expKey = sign(expiredPayload);
    const exp = await Lic2.verify(expKey, Date.UTC(2027, 0, 15));
    ok('expired term key is rejected', !exp.ok && exp.reason === 'expired');

    const futurePayload = { ...payload, serial: 'WC-FUT1', iat: '2030-01-01' };
    const fut = await Lic2.verify(sign(futurePayload), Date.UTC(2027, 0, 15));
    ok('future-dated key is rejected', !fut.ok && fut.reason === 'issued-in-future');

    // One key = one computer
    const otherPc = await Lic2.verify(sign({ ...payload, serial: 'WC-PC2', mid: '0000-1111-2222-3333' }), Date.UTC(2027, 5, 1));
    ok('a key for another computer is rejected', !otherPc.ok && otherPc.reason === 'machine');
    const noMid = { ...payload, serial: 'WC-OLD2' }; delete noMid.mid;
    const old = await Lic2.verify(sign(noMid), Date.UTC(2027, 5, 1));
    ok('a key without a Computer ID is rejected', !old.ok && old.reason === 'no-machine');
    const lower = await Lic2.verify(sign({ ...payload, serial: 'WC-LOW', mid: MID.toLowerCase().replace(/-/g, '') }), Date.UTC(2027, 5, 1));
    ok('Computer ID matching ignores case and dashes', lower.ok === true);
    ok('Computer ID is stable between calls', Lic2.browserId() === MID && /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(MID));

    // Status: licensed
    Lic2.writeStoredKey(key);
    const st = await Lic2.status(Date.UTC(2027, 5, 1));
    ok('status reports licensed', st.mode === 'licensed' && st.serial === 'WC-TEST1' && st.plan === 'lifetime');

    // Status: invalid stored key
    Lic2.writeStoredKey('WCAD1.garbage.sig');
    const st2 = await Lic2.status(Date.UTC(2027, 5, 1));
    ok('status reports invalid for a bad stored key', st2.mode === 'invalid');

    // needsGate mirrors inspect() only (synchronous, pre-crypto)
    Lic2.writeStoredKey(key);
    ok('needsGate is false for a valid stored key', Lic2.needsGate(Date.UTC(2027, 5, 1)) === false);
    Lic2.removeStoredKey();
    ok('needsGate is true once the trial has expired', Lic2.needsGate(T0 + 20 * DAY) === true);

    console.log(`licence: ${checks} assertions passed`);
  })().catch((e) => { console.error(e); process.exit(1); });
}
