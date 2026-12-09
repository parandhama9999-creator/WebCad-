# WebCAD లైసెన్స్ ఏర్పాటు (Licence Setup)

> **Original work only.** No Autodesk/AutoCAD code, logos or assets.
>
> **ముఖ్యం:** యాప్‌లో **payment link లేదు, అమ్మకానికి ధర (amount) ఏదీ లేదు.** Licence keys
> **మీరు మాత్రమే** తయారు చేసి ఇస్తారు. Payment ఎలా తీసుకుంటేనేమో అది మీకు–customerకి మధ్య
> వ్యవహారం; యాప్‌కు దానితో సంబంధం లేదు.

## లైసెన్స్ వివరాలు

| విషయం | వివరం |
|---|---|
| Trial | **14 రోజులు** free గా వాడవచ్చు |
| Licence key | **మీరు మాత్రమే** తయారు చేసి ఇస్తారు (క్రింద చూడండి) |
| Payment | యాప్‌లో లేదు — మీరు ఎలా తీసుకుంటే అది మీ వ్యవహారం |
| Seats | Default 1 machine (`--seats N` తో పెంచవచ్చు) |

## Licence key ఎలా తయారు చేయాలి (మీరు మాత్రమే)

Vendor private key `tools/vendor-private-key.txt` లో ఉంది — **ఇది ఎప్పుడూ commit చేయకూడదు**
(`.gitignore` లో ఉంది), సురక్షితంగా backup తీసి ఉంచుకోండి. ఈ ఒక్క ఫైల్ పోతే కొత్త keys
తయారు చేయలేరు (ఇప్పటికే ఇచ్చిన keys పని చేస్తూనే ఉంటాయి).

```bash
# Lifetime key (default)
node tools/licence-keygen.js --name "Customer Name" --email buyer@example.com --lifetime

# Term key (ఉదా: 365 రోజులు)
node tools/licence-keygen.js --name "Customer Name" --days 365

# ఎన్ని machines కైనా
node tools/licence-keygen.js --name "Company" --lifetime --seats 5

# App లోకి పెట్టాల్సిన public key చూపించడానికి
node tools/licence-keygen.js --public-key
```

Output లో `key` అనే విలువనే customer కి పంపండి (email / WhatsApp / ఏదైనా). Customer ఆ key ని
యాప్‌లో **About → Activate / change licence key** లో paste చేస్తే సరిపోతుంది.

## Customer కి ఏం చెప్పాలి

> “మీ 14 రోజుల free trial తర్వాత యాప్ licence key అడుగుతుంది. నా దగ్గర నుంచి key
> తీసుకుని యాప్‌లోని **About → Activate / change licence key** లో paste చేయండి.”

యాప్‌లో **Buy button గానీ, payment link గానీ, ధర గానీ లేదు** — customer key కోసం నేరుగా
మిమ్మల్ని సంప్రదించాలి.

## Repo ని private చేయడం (మీ ఆదేశం తర్వాతే చేస్తాను)

Repo private చేయడం వల్ల GitHub releases కూడా private అవుతాయి. Installers ని customerలకు
ఎలా ఇస్తారో (email, pen drive, మీ సొంత hosting) ముందు నిర్ణయించుకుని, తర్వాత:

```
gh repo edit parandhama9999-creator/WebCad- --visibility private
```

## కొత్త version విడుదల

1. `webcad-desktop/src-tauri/tauri.conf.json` లో version పెంచండి.
2. `node webcad/tests/licence.test.js` మరియు ఇతర tests నడపండి.
3. Tag చేసి push చేయండి: `git tag webcad-v1.2.28 && git push origin webcad-v1.2.28`
4. GitHub Actions installers తయారు చేస్తుంది.
