# WebCAD Key Generator (owner only)

Small Tauri window app that signs WebCAD licence keys with **your** vendor
Ed25519 private key. Signing happens in Rust (`ed25519-dalek`) on your machine;
the private key is never embedded, stored, or sent anywhere by this app.

> ⚠️ **Never distribute this app (or its installer) to customers.**
> It can mint lifetime keys. Keep it on your own machine only.
> The private key file (`tools/vendor-private-key.txt`) must also never be
> committed or shared.

## Run (development)

Requirements: Rust stable + Node 18+, plus Tauri system dependencies
(see `webcad-desktop/README.md`).

```bash
cd tools/keygen-app
npm install
npm run dev
```

## Build installers

```bash
npm run build
# installers land in src-tauri/target/release/bundle/
```

## How to use

1. Open the app. Paste the contents of `tools/vendor-private-key.txt`
   (or Load key file → Browse) into the private-key box.
2. Fill customer name / email / plan / seats → **Generate licence key**.
3. **Copy key** and send it to the customer (email/WhatsApp). They paste it in
   WebCAD → ABOUT → Activate / change licence key.
4. **Save record (.txt)** keeps an orders trail next to your downloads.
5. **Show app public key** prints the SPKI public key to paste into
   `webcad/js/licence.js` (`PUBLIC_KEY_B64`) — only needed if you ever
   rotate to a new vendor keypair (`node tools/licence-keygen.js --generate`).

Notes:
- Key format is identical to the CLI: `WCAD1.<payload>.<signature>`.
- The same key works on every machine (offline verification; seats recorded, not enforced).
- Closing the app forgets the pasted private key (memory only).
