# WebCAD అమ్మకం ఏర్పాటు (Sales Setup)

> **Original work only.** No Autodesk/AutoCAD code, logos or assets. జాబితాలోని టూల్స్ అన్నీ
> మీ స్వంత ఖర్చు లేకుండా (free signup) ఉంటాయి.

## ధర మరియు లైసెన్స్

| విషయం | నిర్ణయం |
|---|---|
| ధర | **₹50,000** (one-time payment) |
| రకం | **Lifetime licence** — ఒక్కసారి చెల్లిస్తే జీవితాంతం |
| Trial | **14 రోజులు** free గా వాడవచ్చు |
| Seats | Default 1 machine (keygen లో `--seats N` తో పెంచవచ్చు) |

## మీరు చేయాల్సిన పని (నేను చేయలేనిది)

1. **Lemon Squeezy account** సృష్టించుకోండి (free signup): <https://www.lemonsqueezy.com>
   - మీ పేరు, email, bank/payout వివరాలు మీరే ఇవ్వండి (నేను అడగను, ఇవ్వకూడదు కూడా).
2. Product సృష్టించండి: **WebCAD — Lifetime Licence**, ధర **₹50,000**.
3. **Licence key generation ఆన్ చేయండి** (Lemon Squeezy built-in) — payment success అయ్యాక
   customer కి key + download link ఆటోమేటిక్‌గా email వస్తుంది.
4. Buy link (`https://your-store.lemonsqueezy.com/buy/...`) నాకు ఇస్తే, activation dialog లో
   “Buy a licence” button కి ఆ link వేస్తాను.

**ఖర్చు వివరం:** Lemon Squeezy signup free. అమ్మకం జరిగినప్పుడు మాత్రమే దాని కమీషన్
(~5% + fixed fee) ఆ అమ్మకం నుంచే పోతుంది. GST/VAT టాక్స్ కూడా Lemon Squeezyనే వసూలు చేస్తుంది.

## Repo ని private చేయడం (మీ ఆదేశం తర్వాతే చేస్తాను)

1. ముందు Lemon Squeezy లో file delivery సిద్ధం చేయాలి (installers అక్కడ upload చేయండి:
   Windows `.exe`, Linux `.deb`/`.rpm`, Mac `.dmg`).
2. తర్వాత:
   ```
   gh repo edit parandhama9999-creator/WebCad- --visibility private
   ```
   ⚠️ Private చేస్తే GitHub releases కూడా private అవుతాయి — అందుకే file delivery ముందే
   సిద్ధం అయ్యాకే చేయాలి. Installers Lemon Squeezy లో పెట్టాక, customers కి అక్కడి నుంచే
   download వస్తుంది.

## Licence keys తయారు చేయడం (మీరు ఒక్క ఆదేశంతో)

Vendor private key `tools/vendor-private-key.txt` లో ఉంది — **ఇది ఎప్పుడూ commit చేయకూడదు**
(`.gitignore` లో ఉంది), సురక్షితంగా backup తీసి ఉంచుకోండి.

```bash
# Lifetime key (default, ₹50,000 plan)
node tools/licence-keygen.js --name "Customer Name" --email buyer@example.com --lifetime

# Term key (ఉదా: 365 రోజులు)
node tools/licence-keygen.js --name "Customer Name" --days 365

# ఎన్ని machines కైనా
node tools/licence-keygen.js --name "Company" --lifetime --seats 5

# App లోకి పెట్టాల్సిన public key చూపించడానికి
node tools/licence-keygen.js --public-key
```

Output లో `key` అనే విలువనే customer కి పంపండి. Customer ఆ key ని యాప్‌లోని
**About → Activate / change licence key** లో paste చేస్తే సరిపోతుంది.

## Lemon Squeezy webhook (ఐచ్ఛికం)

Lemon Squeezy ఆటోమేటిక్‌గా keyలు generate చేస్తుంది కాబట్టి, మీరు వేరే server ఏమీ
నిర్మించక్కర్లేదు. ఒకవేళ మీరు స్వయంగా keyలు పంపాలనుకుంటే, Lemon Squeezy webhook
(`order_created` event) ని `tools/licence-keygen.js` కి కనెక్ట్ చేసే చిన్న script తర్వాత రాయవచ్చు.

## కొత్త version విడుదల విధానం

1. `webcad-desktop/src-tauri/tauri.conf.json` లో version పెంచండి.
2. `node webcad/tests/registry-consistency.test.js` మరియు ఇతర tests నడపండి.
3. Tag చేసి push చేయండి: `git tag webcad-v1.2.28 && git push origin webcad-v1.2.28`
4. GitHub Actions installers తయారు చేస్తుంది — వాటిని Lemon Squeezy లో upload చేయండి.
