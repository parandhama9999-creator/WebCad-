# Copyright and licence audit

Date: 2026-12-13
Scope: the Cadora repository at `main` (v1.2.36), its git history, tags, GitHub
releases and the third-party files bundled into the desktop build.

This is an engineering provenance review, not legal advice. It records what was
checked, what was found and what was changed.

## Method

- Searched the working tree and every reachable commit for Autodesk/AutoCAD code,
  logos, icons, screenshots, fonts, documentation text and `acad.pat` / `acad.lin`
  data.
- Inspected every third-party file in `webcad/vendor/`: file headers, embedded
  strings, hashes and the accompanying licence files.
- Compared bundled libraries against their published upstream packages and
  licences (`replicad`, `replicad-opencascadejs`, `@node-projects/acad-ts`,
  `pdf.js`, `three.js`, `flatbush`, `opentype.js`).
- Checked each git tag and every GitHub release asset for the removed LibreDWG
  files.
- Reviewed the app icons and the in-app SVG artwork, the hatch/linetype tables,
  the generated help index and the documentation for verbatim copying.

## Findings

### Autodesk material

No Autodesk or AutoCAD source code, icons, logos, dialog screenshots, fonts,
sample drawings or copied help text were found in the repository. UI icons are
original inline SVG paths. References to AutoCAD, DWG, AutoLISP, `.pat`/`.lin`
formats and command names are descriptive compatibility references; the
trademark disclaimers in `NOTICE`, `README.md` and `webcad/index.html` cover them.

### Application icons

`webcad-desktop/src-tauri/icons/icon.png`, `webcad-desktop/app-icon.png` and the
keygen app icons are all renders of the same original white "W" mark on a blue
rounded square. The mark matches the inline logo SVG in `webcad/index.html`
(`#1f6fd1` square, `M5 7l3 10 4-8 4 8 3-10` stroke) and the smaller Windows
Store PNGs are Tauri-generated sizes of that image. No third-party artwork was
identified.

### Hatch and linetype tables

`webcad/js/entities.js` defines hatch patterns (ANSI31, ANSI32, …) and simple
linetypes (DASHED, HIDDEN, CENTER, …). These are functional, industry-standard
angle/spacing definitions (ANSI/ISO conventions), expressed in Cadora's own data
format. They are not a copy of Autodesk's `acad.pat` or `acad.lin` files, which
are not present in the repository.

### Help index

`webcad/js/assistant/help-index.json` contains 288 short command descriptions
generated from Cadora's command registry. They are concise, original summaries,
not extracts from Autodesk documentation.

### Third-party components

All bundled components have an upstream licence that permits commercial
distribution. Licence texts and notices are shipped in `webcad/vendor/` and in
the installed app's `licenses/` resources.

Gaps found and fixed in this pass:

1. **csg.js (MIT).** The BSP-tree boolean kernel in `webcad/js/csg.js` and
   `webcad-desktop/src-tauri/src/csg.rs` is a transliteration of Evan Wallace's
   csg.js algorithm. The MIT copyright and permission notice were missing.
   Added to `THIRD_PARTY_LICENSES.md`, `NOTICE`, the in-app About dialog and the
   file headers.
2. **flatbush (ISC) and opentype.js (MIT).** Both are runtime dependencies of
   replicad 1.2.1 and are minified inside `webcad/vendor/occ/replicad.bundle.js`.
   They were not listed separately. Added with their full licence texts.
3. **acad-ts upstream URL.** The documented upstream
   `github.com/mlightcad/acad-ts` no longer exists; the maintained package is
   `@node-projects/acad-ts` (`github.com/node-projects/acad-ts`). Corrected, and
   the missing in-file banner is explained (the MIT text is shipped in
   `webcad/vendor/acad-ts/LICENSE` and in the app resources).

Open CASCADE Technology (LGPL-2.1 with the OCCT exception) is kept as a separate
replaceable `replicad_single.wasm`; the written offer, source links and relinking
instructions are in `webcad/vendor/occ/LGPL-COMPLIANCE.md` and `NOTICE`.

### LibreDWG in git history

LibreDWG (GPL-3.0-or-later) was vendored briefly and then removed:

| Date (2026) | Commit | Event |
| --- | --- | --- |
| Dec 2 | `a5a31c3` | `webcad/vendor/libredwg/` binary + loader added (no licence text yet) |
| Dec 3 | `afd160e` | root GPL-3.0 `LICENSE`, `NOTICE`, `SOURCE.md` added |
| Dec 4 | `5aa17ad` | reproducible build, `COPYING`, wrapper source added |
| Dec 4 | `694061b` | build/provenance fixes |
| Dec 4 | `bd8438b` | LibreDWG removed; external converter only |
| Dec 5 | `95403b2` | commercial EULA replaces the GPL text |

- No tag and no GitHub release contains `webcad/vendor/libredwg/` (all tags
  postdate `bd8438b`), so no released source archive or installer includes it.
- The files remain in git history. At the commits where they existed the GPL
  licence and `COPYING` were present, and all commits in the repository are by
  the project owner (plus AI-assisted commits), so the historical snapshots were
  GPL-compliant for that component.
- One stale remote branch, `fix-selection-highlighting` (merged into `main`),
  still has the LibreDWG `.wasm`/loader tree from `a5a31c3` without the GPL text.
  Deleting that merged branch removes the last non-history copy on GitHub.

A full history rewrite to purge the old objects is possible but is destructive,
would rewrite every tag and requires GitHub support to clear cached objects. It
is not needed for licence compliance: nothing currently distributed contains
LibreDWG code.

### Other checks

- No font files are bundled; text uses system fonts.
- No Autodesk sample drawings, screen captures or standards documents are
  committed. Fastener/standards data is referenced, not reproduced; see
  `docs/FASTENER-DATA-SOURCES.md`.
- `THIRD_PARTY_LICENSES_RUST.md` is generated from `Cargo.lock` and lists 518
  crates with their licences; no crates are vendored as source.

## Changes made

- `THIRD_PARTY_LICENSES.md`: new summary rows, full flatbush/opentype.js/csg.js
  notices, acad-ts upstream correction and bundle-dependency note.
- `NOTICE`: component list updated.
- `webcad/index.html`: About dialog component list updated.
- `webcad/js/csg.js`, `webcad-desktop/src-tauri/src/csg.rs`: attribution headers.
- `docs/COPYRIGHT-AUDIT.md`: this record.

## Recommended follow-up

1. Delete the merged remote branch `fix-selection-highlighting` (owner action).
2. Keep `NOTICE`, `THIRD_PARTY_LICENSES.md` and the `licenses/` resources in every
   installer; they are already wired into `webcad-desktop/src-tauri/tauri.conf.json`.
3. When updating a vendored library, re-check its in-file notices and update this
   document.

## Update — 2026-12-14 (v1.2.45, Cadora)

- **Owner and trade name.** The copyright owner and Licensor is **Parandama**, trading as
  **Parandama Systems**. The earlier spelling "Parandhama" was corrected in `LICENSE`,
  `NOTICE`, `README.md`, `THIRD_PARTY_LICENSES.md`, `docs/AGREEMENT.md`,
  `docs/INVOICE-TEMPLATE.md`, `webcad/vendor/occ/LGPL-COMPLIANCE.md`, the About box, the
  installer copyright/publisher fields and every source-file header. The GitHub account name
  and the contact e-mail address are unchanged.
- **Product name.** `LICENSE` and `NOTICE` now say Cadora (they still said WebCAD after the
  v1.2.45 rename). `window.WebCAD`, `.wcad.json` and the `WEBCAD` DXF XDATA name stay for
  compatibility; they are internal identifiers, not the product name.
- **Trademarks.** `NOTICE` and `THIRD_PARTY_LICENSES.md` state that Cadora and Parandama
  Systems are trademarks of Parandama (unregistered; no ® is used).
- **Logo.** The v1.2.45 logo (drafting arc "C" with crosshair and grip squares) is original
  artwork drawn as SVG paths for this project; no third-party artwork or font is embedded.
- **Remote branches.** The stale `fix-selection-highlighting` branch with the old LibreDWG
  files is gone from GitHub; only `main` and `fix/dwg-dimension-double-click` remain, and
  neither contains LibreDWG files.
- **Third-party components.** No new bundled library since v1.2.36.

Open items for the owner before selling (not code changes): the repository is public, so the
full source and installers are freely downloadable; check and register the Cadora and
Parandama Systems names (India classes 9 and 42); publish a privacy policy (licence data,
AI assistant); code-sign the installers; GST registration as applicable.
