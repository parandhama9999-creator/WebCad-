# Cadora — Install, Licence & Troubleshooting Guide (Step by Step)

> **Original work only.** No Autodesk/AutoCAD code, logos or assets.
> ఈ guide మూడు భాగాలు: **(A) మీరు — యాప్‌ని install చేయడం**, **(B) మీరు — licence key ఇవ్వడం**,
> **(C) Customer — activate చేయడం + Troubleshooting**.

---

## A) యాప్ Install చేయడం

### A1. Installer download చేయడం

GitHub release `webcad-v1.2.139` (or latest `webcad-v*`) నుంచి మీ OS కి సరిపోయే ఫైల్ download చేయండి:

| OS | File |
|---|---|
| Windows (64-bit) | `Cadora_1.2.139_x64-setup.exe` |
| Linux (Debian/Ubuntu) | `Cadora_1.2.139_amd64.deb` |
| Linux (Fedora/RHEL) | `Cadora-1.2.139-1.x86_64.rpm` |
| macOS (Apple Silicon) | `Cadora_1.2.139_aarch64.dmg` |

### A2. Install చేయడం

- **Windows:** `.exe` ని double-click చేయండి → wizard లో Next → Install → Finish.
  (Windows “publisher unknown” హెచ్చరిక వస్తే → **More info → Run anyway**.)
- **Linux (.deb):** `sudo dpkg -i Cadora_1.2.139_amd64.deb` లేదా file manager లో double-click.
- **Linux (.rpm):** `sudo rpm -i Cadora-1.2.139-1.x86_64.rpm`
- **macOS:** `.dmg` తెరిచి `Cadora.app` ని **Applications** folder లోకి drag చేయండి.
  (మొదటిసారి “damaged/unidentified developer” అంటే → **right-click → Open** ఒకసారి చేయండి.)

### A3. మొదటిసారి తెరవడం

1. Start menu / Applications నుంచి **Cadora** తెరవండి.
2. మొదటి launch లోనే **14 రోజుల trial** మొదలవుతుంది. Command line లో ఇలా కనిపిస్తుంది:
   `Cadora trial: 14 day(s) remaining (expires YYYY-MM-DD).`
3. Trial లో అన్ని features పని చేస్తాయి — key అవసరం లేదు.

### A4. Source నుంచి build చేయాల్సి వస్తే (developers కోసం)

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev   # Ubuntu/Debian
cd webcad-desktop
npm install        # Tauri CLI
npm run dev        # development window
npm run build      # installers: src-tauri/target/release/bundle/
```

---

## B) మీరు — Licence Key Issue చేయడం (OWNER మాత్రమే)

> ⚠️ **ముఖ్యం:** Vendor private key `tools/vendor-private-key.txt` లో ఉంది.
> దాన్ని **ఎప్పుడూ commit చేయకూడదు** (git-ignored), **ఎవరికీ పంపకూడదు**,
> మరియు **సురక్షితమైన చోట backup** తీసి ఉంచుకోండి. అది పోతే కొత్త keys తయారు చేయలేరు
> (ఇప్పటికే ఇచ్చిన keys మాత్రం పని చేస్తూనే ఉంటాయి).

### B1. Key తయారు చేయడం

Project folder లో terminal తెరిచి (Node.js ఉండాలి):

```bash
# Lifetime key (default — ఒక్కసారి ఇస్తే జీవితాంతం)
node tools/licence-keygen.js --name "Customer Name" --email buyer@example.com --lifetime

# Term key (ఉదా: 365 రోజులు)
node tools/licence-keygen.js --name "Customer Name" --days 365

# ఎన్ని machines కైనా (ఉదా: company లో 5)
node tools/licence-keygen.js --name "Company" --lifetime --seats 5
```

Output:

```json
{
  "payload": { "v": 1, "kind": "paid", "name": "Customer Name", "plan": "lifetime",
               "seats": 1, "serial": "WC-XXXXXXXX", "iat": "YYYY-MM-DD" },
  "key": "WCAD1.eyJ2IjoxLCJraW5kIjoi..."
}
```

### B2. Key పంపడం

`key` విలువను (WCAD1.… మొత్తం ఒకే line) customer కి **email/WhatsApp** ద్వారా పంపండి.
Payment ఎలా తీసుకుంటారో అది మీ వ్యవహారం — యాప్‌లో payment link/amount లేదు.

### B3. మీ records ఉంచుకోవడం

పంపిన ప్రతి key ని ఒక file లో (ఉదా: `orders.txt`) ఇలా నమోదు చేయండి:

```
2026-12-09  Customer Name  buyer@example.com  WC-XXXXXXXX  lifetime  1 seat
```

---

## C) Customer — Activate చేయడం

1. యాప్ తెరవండి. Trial అయిపోయి ఉంటే **Activate Cadora** dialog వస్తుంది.
2. మీరు పంపిన **WCAD1.… key** మొత్తం copy చేసి, **Licence key** box లో paste చేయండి.
3. **Activate** button నొక్కండి → “Licence activated” అని వస్తుంది.
4. తర్వాత కూడా key మార్చాల్సి వస్తే: menu లో **ABOUT** → **Activate / change licence key…**.

---

## D) Troubleshooting

### D1. “signature check failed” / “not valid for Cadora”

→ Key సరిగ్గా copy కాలేదు (మధ్యలో line break వచ్చి ఉంటుంది).
**Fix:** మొత్తం `WCAD1.` నుంచి చివరి అక్షరం వరకు ఒకేసారి copy చేసి paste చేయండి. Spaces ఉన్నా
పర్లేదు — యాప్ తీసేస్తుంది, కానీ అక్షరాలు తప్పకూడదు.

### D2. “Licence checking is unavailable in this browser (HTTPS is required)”

→ Browser version లో HTTP (non-secure) లో తెరిచారు; WebCrypto కి HTTPS కావాలి.
**Fix:** Desktop app వాడండి, లేదా `https://` address లో తెరవండి.

### D3. Trial అయిపోయింది కానీ key వేసినా gate మళ్లీ వస్తుంది

→ Key expired అయి ఉండవచ్చు (term key) లేదా తప్పు key.
**Fix:** B1 లో కొత్త key తయారు చేసి పంపండి. Lifetime key అయితే దీని సమస్య రాదు.

### D4. “This licence key is dated in the future”

→ Customer కంప్యూటర్ clock తప్పుగా ఉంది (భవిష్యత్తులో ఉంది).
**Fix:** OS date/time సరిచేసి మళ్లీ try చేయండి.

### D5. Trial reset అవుతుందా? (customer అడిగితే)

→ **కాదు.** Clock వెనక్కి తిప్పినా, storage clear చేసినా trial reset కాదు
(MAC hash + అనేక slots). Key తీసేసినా trial మొదటి నుంచి మొదలుకాదు.
Trial అయిపోతే key తప్పనిసరి.

### D6. “Trial expired” అని వస్తుంది, కానీ నేను ఇప్పుడే install చేశాను

→ పాత trial సమాచారం ఇంకా ఉంది (అదే కంప్యూటర్‌లో పాత install).
**Fix:** ఇది customer వైపు ఉద్దేశపూర్వక రక్షణ — మీరు కొత్త key ఇవ్వడమే పరిష్కారం.
మీరు support గా: About → key వేయండి; key ఉంటే trial సమస్య ఉండదు.

### D7. యాప్ తెరుచుకోదు / blank screen

1. యాప్ ని close చేసి మళ్లీ తెరవండి.
2. ఇంకా రాకపోతే: install చేసిన version పాతదో కొత్త వేడా చెక్ చేయండి.
   About dialog లో version కనిపిస్తుంది. కొత్త installer తో reinstall చేయండి
   (drawings పోతాయి కాదు — files మీ disk మీదే ఉంటాయి; unsaved work ఉంటే
   crash-recovery backup నుంచి recover అవుతుంది).

### D8. DWG file తెరుచుకోదు

→ Built-in DWG engine (acad-ts) చాలా files ని తెరుస్తుంది. Legacy/encrypted DWG అయితే
ODA File Converter లేదా LibreDWG ని వేరుగా install చేసి **DWGSETUP** లో configure చేయాలి
(అవి యాప్‌తో రావు — customer స్వయంగా తీసుకోవాలి).

### D9. నా private key పోయింది / మరిచిపోయాను

→ కొత్త keys తయారు చేయడం **సాధ్యం కాదు**. అప్పుడు:
1. కొత్త keypair తయారు చేయాలి: `node tools/licence-keygen.js --generate`
2. కొత్త public key ని `webcad/js/licence.js` లోని `PUBLIC_KEY_B64` లో వేయాలి.
3. యాప్ ని rebuild చేసి కొత్త version release చేయాలి.
4. **పాత keys ఆ కొత్త యాప్‌లో పని చేయవు** — అందుకే private key ని ఎప్పుడూ backup ఉంచుకోండి.

### D10. Customer serial number అడుగుతున్నారు

→ About dialog లో licence status ఉంటుంది (`Licensed to <name> · WC-XXXXXXXX`).
ఆ serial ని orders file లో మీరు నమోదు చేసిన దానితో సరిచూడండి.
