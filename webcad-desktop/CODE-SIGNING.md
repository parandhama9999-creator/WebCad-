# Code signing the WebCAD installers

The build workflow (`.github/workflows/webcad-desktop.yml`) signs the installers **only when the
signing secrets exist** in the repository (Settings → Secrets and variables → Actions → New
repository secret). Without them it still builds, unsigned, exactly as before. No certificate,
key or password is ever stored in the repository.

After signing, the workflow checks every signature and fails the build if one is not valid.

---

## Windows (Authenticode)

Signed: `WebCAD.exe`, the `.msi` installer and the `.exe` (NSIS) installer.

Since June 2023, certificate authorities must keep the private key of a code-signing certificate
on hardware (a USB token or a cloud HSM), so you cannot get a plain `.pfx` file for a new
certificate. To sign in GitHub Actions you need a **cloud signing service**. The workflow supports
three ways. Configure **one**; if several are set, the first one in this list wins.

### Option A: Microsoft Azure Trusted Signing (cheapest, if you are eligible)

Microsoft verifies your identity and signs in the cloud, with a monthly subscription. Eligibility
depends on the country of the organisation or person. Check the current list on Microsoft's
Trusted Signing page before you sign up.

1. Create a Trusted Signing account and a certificate profile in the Azure portal.
2. Create an app registration (service principal) and give it the role
   *Trusted Signing Certificate Profile Signer* on the account.
3. Add these secrets:

| Secret | Value |
|---|---|
| `AZURE_TENANT_ID` | Directory (tenant) ID |
| `AZURE_CLIENT_ID` | Application (client) ID of the app registration |
| `AZURE_CLIENT_SECRET` | A client secret of the app registration |
| `TRUSTED_SIGNING_ENDPOINT` | The account endpoint, e.g. `https://eus.codesigning.azure.net` |
| `TRUSTED_SIGNING_ACCOUNT` | Trusted Signing account name |
| `TRUSTED_SIGNING_PROFILE` | Certificate profile name |

### Option B: an OV or EV certificate with SSL.com eSigner (works from most countries)

Buy an **OV code signing certificate** (organisation, or an individual developer certificate) from
SSL.com and enrol it in **eSigner** cloud signing (eSigner is a separate subscription). During
enrolment you get a QR code / secret for the one-time-password app: keep that secret, the build
needs it to sign without a phone.

| Secret | Value |
|---|---|
| `ESIGNER_USERNAME` | SSL.com account user name |
| `ESIGNER_PASSWORD` | SSL.com account password |
| `ESIGNER_TOTP_SECRET` | The eSigner OTP secret (the text behind the enrolment QR code) |
| `ESIGNER_CREDENTIAL_ID` | The eSigner credential ID of the certificate |

### Option C: a `.pfx` file you already have

Only for an older certificate that was issued as a file, or a key you can export legally.

| Secret | Value |
|---|---|
| `WINDOWS_CERTIFICATE` | The `.pfx` file as base64 (see below) |
| `WINDOWS_CERTIFICATE_PASSWORD` | Its password |

Base64 of a file: PowerShell `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx")) | Set-Clipboard`,
macOS/Linux `base64 -i cert.pfx | pbcopy` (or `base64 -w0 cert.pfx`).

### OV or EV?

Microsoft no longer gives EV certificates an instant SmartScreen pass. With OV or EV, SmartScreen
learns the reputation of your signed installers as people download them; the warning goes away
over time and comes back less often for each new version signed with the same certificate. OV is
enough for WebCAD.

The certificate is issued in the **legal name** of your business or of you; that name is what
Windows shows as the publisher. Use the same name you sell WebCAD under.

---

## macOS (Developer ID + notarization)

1. Join the Apple Developer Program (yearly fee) in the name you sell under.
2. In Xcode or on developer.apple.com create a **Developer ID Application** certificate, export it
   from Keychain Access as a `.p12` with a password.
3. Create an **app-specific password** for your Apple ID at appleid.apple.com (for notarization).

| Secret | Value |
|---|---|
| `APPLE_CERTIFICATE` | The `.p12` as base64 |
| `APPLE_CERTIFICATE_PASSWORD` | The `.p12` password |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Your Company (TEAMID1234)` |
| `APPLE_ID` | Apple ID e-mail (notarization) |
| `APPLE_PASSWORD` | The app-specific password (notarization) |
| `APPLE_TEAM_ID` | Your 10-character team ID (notarization) |

With only the first three, the app is signed but not notarized (macOS still warns on first open).
With all six it is signed and notarized.

---

## Linux

`.deb` / `.rpm` / AppImage do not use code-signing certificates. Publish SHA-256 checksums with
each release if customers ask for verification.

---

## Checking a signed build

* Windows: right-click the installer → Properties → Digital Signatures, or
  `Get-AuthenticodeSignature .\WebCAD_x64-setup.exe` in PowerShell (Status must be `Valid`).
* macOS: `codesign --verify --deep --strict --verbose=2 /Applications/WebCAD.app` and
  `spctl -a -vvv /Applications/WebCAD.app` (shows `Notarized Developer ID` when notarized).

The `TAURI_SIGNING_PRIVATE_KEY` secret is something else: it signs auto-update packages for the
Tauri updater (not enabled in WebCAD today). It does not remove SmartScreen warnings.
