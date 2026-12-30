# Cadora — Install, Licence & Troubleshooting Guide (Step by Step)

> ఈ guide మూడు భాగాలు: **(A) మీరు — యాప్‌ని install చేయడం**, **(B) మీరు — licence key ఇవ్వడం**,
> **(C) Customer — activate చేయడం + Troubleshooting**.

---

## A) యాప్ Install చేయడం

### A1. Installer download చేయడం

GitHub release `webcad-v<version>` నుంచి (`<version>` = చివరి release సంఖ్య, ఉదా: 1.2.190) మీ OS కి సరిపోయే ఫైల్ download చేయండి:

| OS | File |
|---|---|
| Windows (64-bit) | `Cadora_<version>_x64-setup.exe` |
| Linux (Debian/Ubuntu) | `Cadora_<version>_amd64.deb` |
| Linux (Fedora/RHEL) | `Cadora-<version>-1.x86_64.rpm` |
| macOS (Apple Silicon) | `Cadora_<version>_aarch64.dmg` |

### A2. Install చేయడం

- **Windows:** `.exe` ని double-click చేయండి → wizard లో Next → Install → Finish.
  (Windows “publisher unknown” హెచ్చరిక వస్తే → **More info → Run anyway**.)
- **Linux (.deb):** `sudo dpkg -i Cadora_<version>_amd64.deb` లేదా file manager లో double-click.
- **Linux (.rpm):** `sudo rpm -i Cadora-<version>-1.x86_64.rpm`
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

### B1. Customer Computer ID తీసుకోవడం

**ఒక key = ఒక కంప్యూటర్.** Customer యాప్‌లో **ABOUT → Activate Licence** window లో కనిపించే
**Computer ID** (`XXXX-XXXX-XXXX-XXXX`) ని copy చేసి మీకు పంపాలి. అది లేకుండా key తయారు కాదు.

### B2. Key తయారు చేయడం

సులభమైన దారి: **Cadora Key Generator** app (`tools/keygen-app`). పేరు, Computer ID ఇచ్చి **Generate licence key** నొక్కండి.

లేదా project folder లో terminal తెరిచి (Node.js ఉండాలి):

```bash
# Lifetime key (default — ఒక్కసారి ఇస్తే జీవితాంతం)
node tools/licence-keygen.js --name "Customer Name" --email buyer@example.com --lifetime --machine 1234-ABCD-5678-EF01

# Term key (ఉదా: 365 రోజులు)
node tools/licence-keygen.js --name "Customer Name" --days 365 --machine 1234-ABCD-5678-EF01

# Company లో 5 కంప్యూటర్లు అయితే: ప్రతి కంప్యూటర్ Computer ID తో ఒక key, మొత్తం 5 keys
```

Output:

```json
{
  "payload": { "v": 1, "kind": "paid", "name": "Customer Name", "plan": "lifetime",
               "seats": 1, "serial": "WC-XXXXXXXX", "iat": "YYYY-MM-DD" },
  "key": "WCAD1.eyJ2IjoxLCJraW5kIjoi..."
}
```

### B3. Key పంపడం

`key` విలువను (WCAD1.… మొత్తం ఒకే line) customer కి **email/WhatsApp** ద్వారా పంపండి.
Payment ఎలా తీసుకుంటారో అది మీ వ్యవహారం — యాప్‌లో payment link/amount లేదు.

### B4. మీ records ఉంచుకోవడం

పంపిన ప్రతి key ని ఒక file లో (ఉదా: `orders.txt`) ఇలా నమోదు చేయండి:

```
2026-12-09  Customer Name  buyer@example.com  WC-XXXXXXXX  lifetime  1234-ABCD-5678-EF01
```

---

## C) Customer — Activate చేయడం

0. Key కొనే ముందు: **ABOUT → Activate Licence** లో కనిపించే **Computer ID** ని copy చేసి seller కి పంపండి.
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
**Fix:** B2 లో కొత్త key తయారు చేసి పంపండి. Lifetime key అయితే దీని సమస్య రాదు.

### D3a. “This licence key was issued for a different computer”

→ Key వేరే కంప్యూటర్ Computer ID కి తయారైంది.
**Fix:** ఈ కంప్యూటర్ లోని Computer ID ని customer నుంచి తీసుకుని B2 లో కొత్త key తయారు చేయండి.
Windows మళ్లీ install చేసినా, కంప్యూటర్ మారినా Computer ID మారవచ్చు.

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
