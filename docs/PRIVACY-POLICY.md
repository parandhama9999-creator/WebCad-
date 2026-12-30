# Privacy Policy — Cadora

Effective date: 29 December 2026 (applies to Cadora v1.2.190 and later)

This policy explains what personal data Cadora handles, why, and what choices you have.
It was written from a review of the Cadora source code, last at v1.2.190. It is not legal advice.

Cadora is published by **Parandama**, trading as **Parandama Systems** ("we", "us").
Contact for every privacy question: **parandhama9999@gmail.com**

---

## 1. Short version

- Cadora has **no account, no sign-up and no analytics**. It does not track you.
- Your drawings, settings and licence key stay on your computer.
- Cadora sends the content of your work over the internet only when **you** use the AI assistant
  (or the AI markup tools, or the AI drawing reader) and have chosen an AI provider and entered its key. Then the
  content of that request goes to the provider you chose (section 4).
- One more thing can use the internet: the download of the offline text reader, once, if you ask for it (section 5).
- If you use only the drawing features, Cadora sends nothing from your computer.

## 2. What Cadora stores on your computer

| Data | Where | Why | Leaves your computer? |
|---|---|---|---|
| Drawings (`.wcad.json`, `.dxf`, `.dwg`) | Folders you choose | To work on your drawings | No |
| Autosave and crash-recovery copies of drawings that are not saved yet | The app's own data folder, or browser storage | To give your work back after a crash | No |
| Program and language files of the offline text reader (`OCRTEXT`), if you loaded them | Browser or app storage | To read texts in pictures on your computer | No |
| Settings (units, layers, toolbar, colours, recent files) | Browser or app storage on your computer | To remember your preferences | No |
| Licence key | Browser or app storage on your computer | To check your licence | No |
| AI provider settings (provider name, model, server address) | Browser or app storage on your computer | To use the AI assistant | No |
| AI provider API key (desktop app) | The operating system keychain | To send AI requests on your behalf | No, except as a header to the provider you chose |
| AI provider API key (browser version) | Session storage by default; local storage only if you tick "remember" | Same | Only as a header to the provider you chose |

You can delete all of this at any time: delete the drawings, clear the app's storage, or
remove the key from AI settings.

## 3. Licence checking

Licence keys are checked **on your computer**, using a digital signature (Ed25519). The check
does not contact any server, so Cadora works offline. Your licence key contains your name or
company name, your e-mail address if you gave one, the licence type, its serial number, its
dates, and the **Computer ID** it was made for. It does not contain your drawings.

A key works on one computer. The Computer ID is a code of 16 digits and letters that Cadora makes from the identity
your operating system gave this computer (in the browser version: a random number). Cadora shows it
to you; it is sent to us only if you send it.

## 4. The AI assistant and AI markup tools (optional)

The AI assistant is off until you add a provider and a key. When you use it, Cadora sends:

- the text of your question;
- a **summary of the current drawing**: file name, layer names, block names, text and
  dimension values, object types and coordinates, the first 80 objects and the current
  selection (up to 60 objects);
- images, only if you use the markup import tool.

**The AI drawing reader (`AIDRAWING`)** is different: it sends the **whole picture of the drawing sheet**
that you choose, with everything on it (title block, company names, notes), and the instructions for
reading it. It does not send the rest of your drawing. Cadora asks you every time before the picture
is sent, and nothing is sent unless you answer Yes. Reading a scan with `TRACEIMAGE` and making 2D and
3D from a PDF with `PDFTO3D` happen on your computer and send nothing.

It is sent to the provider you chose: Anthropic, OpenAI, Google (Gemini), Mistral, Groq,
DeepSeek, xAI, OpenRouter, or a custom server you enter. Each provider handles that data
under its **own** privacy policy and terms; please read them. Check the provider's data
retention and training settings before sending confidential drawings.

If you use a **local** provider (Ollama or LM Studio on your own computer), the request
stays on your computer.

**Company mode** blocks every hosted provider. Only local providers are allowed.

Cadora does not store your prompts or responses on any server of ours. We do not receive them.

## 5. Other internet connections

Cadora does not load fonts or images from the internet. Besides the AI requests above there is one
connection: `OCRTEXT` > *Download* fetches the offline text reader and its languages, once, from the
public file server cdn.jsdelivr.net, after you answered Yes. That server sees your internet address, as with any
download; nothing of your drawing is sent. With *Import* you can load the same files from a disk
instead. Reading then happens on your computer. The DWG converter (built in, or an external
converter you install) runs locally.

## 6. Data we hold as the seller

When you buy a licence we keep the order details you give us: name or company name, e-mail
address, billing details, licence type, the Computer ID of each licensed computer, and the invoice. We use them to
issue the licence, send invoices and support you, and to meet tax and accounting rules in
India. We keep them for as long as the law requires for invoices and accounts, and then delete them.

We do not sell this information or share it for advertising.

## 7. Children

Cadora is business and professional software. It is not aimed at children under 18.

## 8. Your rights (India — Digital Personal Data Protection Act, 2023)

You may ask us to:

- tell you what personal data we hold about you;
- correct or update it;
- erase it, when we no longer need it for the purposes above or the law does not require us to keep it;
- give you a copy of it.

Write to **parandhama9999@gmail.com**. We will answer within the time the law sets. To complain,
contact the same address first. If you are not satisfied, you may complain to the Data
Protection Board of India once it is in operation.

## 9. Security

In the desktop app, AI keys are kept in the operating system keychain. Desktop saves write to a
temporary file first and keep the previous version as a `.bak` backup. No system is perfectly secure: keep backups and
protect your computer.

## 10. Changes

We will update this policy when Cadora's behaviour changes. The version history is in the
git repository and in `CHANGELOG.md`.

