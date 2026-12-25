// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Vendor tool (NOT shipped in WebCAD): mint signed licence keys and print the app public key.
 *
 * Usage:
 *   node tools/licence-keygen.js --name "Acme Ltd" --email a@b.com [--days 365] --machine XXXX-XXXX-XXXX-XXXX
 *   node tools/licence-keygen.js --name "Acme Ltd" --lifetime
 *   node tools/licence-keygen.js --public-key            # what to paste into licence.js
 *
 * Keys: store the Ed25519 *private* key (PKCS8 base64) in LICENCE_VENDOR_PRIVATE_KEY env var,
 * or in tools/vendor-private-key.txt (git-ignored). Never commit that file.
 *
 * Key format: WCAD1.<base64url(payload JSON)>.<base64url(Ed25519 signature)>
 * The signature covers the ASCII text "WCAD1.<payload>".
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_FILE = path.join(__dirname, 'vendor-private-key.txt');
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const todayISO = (ms) => new Date(ms == null ? Date.now() : ms).toISOString().slice(0, 10);

function loadPrivateKey() {
  const pemLike = process.env.LICENCE_VENDOR_PRIVATE_KEY;
  if (pemLike) return crypto.createPrivateKey({ key: Buffer.from(pemLike, 'base64'), format: 'der', type: 'pkcs8' });
  if (fs.existsSync(KEY_FILE)) {
    const text = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (text) return crypto.createPrivateKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'pkcs8' });
  }
  return null;
}

function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubDer = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const privDer = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  return { publicKey, privateKey, pubDer, privDer };
}

function createKey(privateKey, payload) {
  const body = `WCAD1.${b64url(Buffer.from(JSON.stringify(payload), 'utf8'))}`;
  const sig = crypto.sign(null, Buffer.from(body, 'ascii'), privateKey);
  return `${body}.${b64url(sig)}`;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--public-key') out.publicKey = true;
    else if (a === '--generate') out.generate = true;
    else if (a === '--lifetime') out.lifetime = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);

  // Bootstrap: generate a vendor keypair once and persist the private half locally.
  if (args.generate) {
    if (fs.existsSync(KEY_FILE)) {
      console.error('vendor-private-key.txt already exists — refusing to overwrite it.');
      process.exit(1);
    }
    const kp = generateKeyPair();
    fs.writeFileSync(KEY_FILE, kp.privDer + '\n', { mode: 0o600 });
    console.log('Private key written to tools/vendor-private-key.txt (git-ignored — back it up somewhere safe).');
    console.log('Paste this public key into webcad/js/licence.js PUBLIC_KEY_B64 and rebuild:');
    console.log(kp.pubDer);
    return;
  }

  if (args.publicKey) {
    const key = loadPrivateKey();
    if (!key) { console.error('No vendor private key found. Run with --generate first.'); process.exit(1); }
    console.log(crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64'));
    return;
  }

  const name = args.name;
  if (!name) { console.error('Usage: --name "Customer" (--lifetime | --days N) --machine XXXX-XXXX-XXXX-XXXX [--email x]'); process.exit(1); }
  // One key = one computer: the customer sends the Computer ID shown in the app's activation window.
  const mid = String(args.machine || '').replace(/[^0-9a-z]/gi, '').toUpperCase();
  if (!/^[0-9A-F]{16}$/.test(mid)) { console.error('Give the customer\'s Computer ID with --machine XXXX-XXXX-XXXX-XXXX (16 hex digits, shown in the app\'s activation window).'); process.exit(1); }
  const privateKey = loadPrivateKey();
  if (!privateKey) { console.error('No vendor private key found. Run with --generate first, or set LICENCE_VENDOR_PRIVATE_KEY.'); process.exit(1); }

  const days = args.days != null ? parseInt(args.days, 10) : null;
  if (!args.lifetime && (!days || days <= 0)) { console.error('Specify --lifetime or --days N (positive).'); process.exit(1); }
  const seats = 1;   // one key works on one computer only
  const serial = 'WC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const payload = {
    v: 1,
    kind: 'paid',
    name,
    ...(args.email ? { email: args.email } : {}),
    plan: args.lifetime ? 'lifetime' : 'term',
    ...(args.lifetime ? {} : { exp: todayISO(Date.now() + days * 24 * 3600 * 1000) }),
    seats,
    serial,
    iat: todayISO(),
    mid: mid.match(/.{4}/g).join('-'),
  };
  const keyText = createKey(privateKey, payload);
  console.log(JSON.stringify({ payload, key: keyText }, null, 2));
}

if (require.main === module) main();

module.exports = { b64url, todayISO, loadPrivateKey, generateKeyPair, createKey, parseArgs };
