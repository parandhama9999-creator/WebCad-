# Cadora Key Generator (owner only)

Small Tauri window app that signs Cadora licence keys with **your** vendor
Ed25519 private key. Signing happens in Rust (`ed25519-dalek`) on your machine;
the private key is never embedded, stored, or sent anywhere by this app.

> ⚠️ **Never distribute this app (or its installer) to customers.**
> It can mint lifetime keys. Keep it on your own machine only.
> The private key file (`tools/vendor-private-key.txt`) must also never be
> committed or shared.

## Easiest way — no terminal needed (recommended)

1. Open <https://github.com/parandhama9999-creator/WebCad-> in your browser.
2. Click the **Actions** tab → **Build Key Generator (owner only)** → **Run workflow**.
3. Wait ~5 minutes, open the finished run, download your OS artifact
   (Windows `.exe` / Linux `.deb` · `.rpm` / macOS `.dmg`).
4. Double-click the installer. After that, launch **“Cadora Key Generator”**
   from your Start menu / Applications — no terminal ever needed.
5. In the app: paste your private key (or Load key file…), fill customer details,
   press **Generate licence key**, then **Copy key** and send it to the customer.

Double-click launchers also live here: `START-HERE.bat` (Windows) /
`start-here.sh` (Linux/macOS).

## Run (development, terminal)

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
   Cadora → ABOUT → Activate / change licence key.
4. **Save record (.txt)** keeps an orders trail next to your downloads.
5. **Show app public key** prints the SPKI public key to paste into
   `webcad/js/licence.js` (`PUBLIC_KEY_B64`) — only needed if you ever
   rotate to a new vendor keypair (`node tools/licence-keygen.js --generate`).

Notes:
- Key format is identical to the CLI: `WCAD1.<payload>.<signature>`.
- The same key works on every machine (offline verification; seats recorded, not enforced).
- Closing the app forgets the pasted private key (memory only).
