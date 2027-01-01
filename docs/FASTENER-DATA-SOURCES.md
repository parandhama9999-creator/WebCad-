# Fastener and standards data — source, version and copyright-risk report

Provenance of these tables is pending owner verification.

Status: compliance research note for the owner. This is **not legal advice**. No fastener
data was removed or changed. This report records where each family lives, how many parts or
sizes it covers, what kind of data it is, its apparent origin, and the copyright/trademark
risk flag. It also documents the build-time/config switch that can exclude ISO/DIN families
without deleting them.

## Where the data lives

All fastener and tooling data is embedded in first-party JavaScript. There are **no** JSON,
CSV, TSV or DAT data files in the repository. Tables are editable in the app and stored in
browser `localStorage`; no external data file is loaded at runtime.

| File | Role |
| --- | --- |
| `webcad/js/fastlib.js` | Default ISO size tables (`DEFAULT_TABLES`), generic part builders, tooling and upset-stage planner, the ISO/DIN exclusion switch. |
| `webcad/js/fasteners.js` | Thread tables, additional ISO/DIN/automotive/aerospace builders and the MS/AN/NAS dash-number tables. |
| `webcad/js/fastener-catalog.js` | Kinds of heads to choose from in Auto Stages. Spanner and key widths as single numbers per diameter; every other size by proportions of our own. No standard numbers and no standard tables. |
| `webcad/js/fastlib3d.js` | 3D geometry for a subset of the same part types; no independent dimensional data. |

## Risk flags

| Flag | Meaning |
| --- | --- |
| **LIKELY-PUBLIC** | Factual dimensions from US military/AN standards or pure arithmetic; low risk, but keep the citation. |
| **CHECK-SOURCE** | Values appear to be transcribed from, or derived from, a copyrighted standards document or a proprietary catalogue. Verify provenance and do not copy the published table layout, notes or illustrations verbatim. |
| **LIKELY-COPYRIGHTED** | Treat as unsafe to ship without a licence or independent re-derivation. No family is currently marked this way, but any ISO/DIN table copied from a standards PDF would fall here. |

## Family-by-family report

“Approx. count” is the number of built-in sizes or distinct builders in the family. Builders
can generate an open-ended range from user-entered dimensions, so the count is not a limit.

| Standard family | File | Approx. count | Data type | Apparent origin | Risk flag |
| --- | --- | --- | --- | --- | --- |
| ISO metric coarse thread (M1.6–M36) | `fasteners.js` | 19 sizes | Numeric `(d, pitch)` pairs | ISO 261 / ISO 262 definitions | **LIKELY-PUBLIC** — factual pairs, widely published; keep the citation. |
| ISO metric fine thread (M8×1–M24×2) | `fasteners.js` | 11 sizes | Numeric `(d, pitch)` pairs | ISO 261 / ISO 262 definitions | **LIKELY-PUBLIC** — factual pairs; keep the citation. |
| ASME UNC/UNF inch thread (`#4-40`–`1-12 UNF`) | `fasteners.js` | 23 sizes | Numeric `(d, TPI)` pairs | ASME B1.1 | **CHECK-SOURCE** — sizes/TPI are facts, but ASME B1.1 is a copyrighted document; do not reproduce its tables or commentary. |
| ISO 4014 / ISO 4017 hex bolt | `fastlib.js` (`hexBolt`) | 13 sizes | Numeric table `d, P, s, k` | ISO 4014 / ISO 4017 | **CHECK-SOURCE** — confirm the values were independently compiled or licensed; do not copy the standard's table presentation. |
| ISO 4762 socket head cap screw | `fastlib.js` (`shcs`) | 13 sizes | Numeric table `d, P, dk, k, s, t` | ISO 4762 | **CHECK-SOURCE** — same ISO caveat. |
| ISO 10642 countersunk socket screw | `fastlib.js` (`csk`) | 9 sizes | Numeric table `d, P, dk, k, s` | ISO 10642 | **CHECK-SOURCE** — same ISO caveat. |
| ISO 4032 hex nut | `fastlib.js` (`nut`) | 13 sizes | Numeric table `d, P, s, m` | ISO 4032 | **CHECK-SOURCE** — same ISO caveat. |
| ISO 7089 plain washer | `fastlib.js` (`washer`) | 13 sizes | Numeric table `d1, d2, h` | ISO 7089 | **CHECK-SOURCE** — same ISO caveat. |
| ISO 15977 open-end blind rivet | `fastlib.js` (`rivet`) | 8 sizes | Numeric table `d, dk, k, dm` | ISO 15977 | **CHECK-SOURCE** — same ISO caveat. |
| ISO 4026–4029, 7380, 7045, 1207, 7046, 7049, 1481, 4162, 15071 screw builders | `fasteners.js` (`setScrew`, `buttonScrew`, `panScrew`, `tappingScrew`, `flangeBolt`) | 5 builders, open-ended sizes | Parametric formulas plus standard labels | ISO standards and common screw proportions | **CHECK-SOURCE** — formulas are original/representative; the standard numbers are identifiers, not reproduced tables. |
| DIN 913–916, 7500 set/tapping screw labels | `fasteners.js` (`setScrew`, `tappingScrew`) | labels only | Labels/options | DIN designations | **CHECK-SOURCE** — DIN standards are copyrighted; do not imply exact DIN conformity without source data. |
| DIN 938–940, 976 studs and threaded rod | `fasteners.js` (`stud`) | 4 types | Parametric formulas | DIN 938/939/940/976 | **CHECK-SOURCE** — representative proportions; verify before claiming conformity. |
| ISO 8734 / 2338 dowel pin | `fasteners.js` (`dowelPin`) | 1 builder | Parametric formula | ISO 8734 / ISO 2338 | **CHECK-SOURCE** — generic pin proportions. |
| ISO 8752 spring pin | `fasteners.js` (`springPin`) | 1 builder | Parametric formula | ISO 8752 | **CHECK-SOURCE** — generic slotted-pin proportions. |
| ISO 2341 clevis pin | `fasteners.js` (`clevisPin`) | 1 builder | Parametric formula | ISO 2341 | **CHECK-SOURCE** — generic headed-pin proportions. |
| ISO 1234 cotter pin | `fasteners.js` (`cotterPin`) | 1 builder | Parametric formula | ISO 1234 | **CHECK-SOURCE** — generic split-pin proportions. |
| DIN 471 / 472 retaining rings | `fasteners.js` (`circlipExt`, `circlipInt`) | 2 builders | Parametric formula | DIN 471 / DIN 472 | **CHECK-SOURCE** — approximate proportions, not catalogue data. |
| ISO/DIN nut variants (ISO 4035, 4161, 10511; DIN 985, 935, 1587, 557, 929) | `fasteners.js` (`nutx`) | 12 nut types | Parametric formulas plus option labels | ISO/DIN designations and common proportions | **CHECK-SOURCE** — generic builders; do not copy catalogue dimensions or notes. |
| DIN 127, 6798, 2093 washer variants | `fasteners.js` (`washerx`) | 9 washer types | Parametric formulas plus option labels | DIN designations and common proportions | **CHECK-SOURCE** — generic builders; Belleville/disc-spring proportions are representative. |
| Automotive builders (wheel bolt/stud, banjo bolt, U-bolt, flange bolt) | `fasteners.js` | 5 builders | Parametric formulas | Generic automotive practice; ISO/EN labels on some options | **CHECK-SOURCE** — no manufacturer catalogue data embedded; verify any OEM claim. |
| Rivet diameter dash numbers | `fasteners.js` (`rivetDash`) | 8 entries | Numeric arithmetic (`n/32 in`) | 1/32-inch convention | **LIKELY-PUBLIC** — pure arithmetic; no expressive content. |
| Pin diameter dash numbers | `fasteners.js` (`pinDash`) | 5 entries | Numeric arithmetic (`n/32 in`) | 1/32-inch convention | **LIKELY-PUBLIC** — pure arithmetic. |
| MS solid rivet heads (MS20470, MS20426, MS20455, MS20442, MS20435) | `fasteners.js` (`solidRivet`) | 5 head types | Parametric head formulas | US military MS standards / common rivet formulas | **LIKELY-PUBLIC** — US military standards are generally public domain; the code uses formulas, not scanned tables. |
| NAS1198 solid rivet head label | `fasteners.js` (`solidRivet`) | 1 head option | Label plus formula | Aerospace Industries Association (AIA) NAS standard | **CHECK-SOURCE** — NAS documents are sold by AIA and may be copyrighted; verify before claiming conformity. |
| AN3–AN10 aircraft bolt head-size table | `fasteners.js` (`anBolt`) | 8 sizes | Numeric table `d, P, s, k` | AN (Army-Navy) aircraft standards | **LIKELY-PUBLIC** — AN standards are generally public domain; the table is labelled “typical head sizes”; verify against the current standard. |
| NAS 12-point flange bolt (NAS1003/1004/6603/624 tags) | `fasteners.js` (`nas12pt`) | 1 builder | Parametric formula, no NAS table | Generic 12-point flange bolt | **CHECK-SOURCE** — NAS is an AIA standard; avoid claiming exact NAS conformity. |
| Hi-Lok type threaded pin + frangible collar | `fasteners.js` (`hiLok`) | 1 builder | Parametric, representative proportions | Proprietary brand (Hi-Lok is a trademark of its owner) | **CHECK-SOURCE** — keep the “type” wording; do not present as an exact Hi-Lok catalogue part or copy manufacturer drawings. |
| Lockbolt (pin + swaged collar, Huck type) | `fasteners.js` (`lockBolt`) | 1 builder | Parametric, representative proportions | Proprietary lockbolt type | **CHECK-SOURCE** — Huck is a brand name; representative proportions only. |
| Structural blind rivet (NAS1398, NAS1399, MS21140, CR3213) | `fasteners.js` (`structBlind`) | 1 builder | Parametric, representative proportions | Mixed: MS public, NAS/AIA and CR3213 proprietary | **CHECK-SOURCE** — CR3213 is a manufacturer part number; do not imply an exact match without source data. |
| Helical coil insert (Heli-Coil type, NAS1130, MS21209) | `fasteners.js` (`coilInsert`) | 1 builder | Parametric, representative proportions | Generic helical coil insert; Heli-Coil is a brand | **CHECK-SOURCE** — keep the brand reference nominative; verify MS/NAS claims. |
| Key-locking insert (Keensert type, MS51830, NAS1394) | `fasteners.js` (`keyInsert`) | 1 builder | Parametric, representative proportions | Generic key-locking insert; Keensert is a brand | **CHECK-SOURCE** — do not copy catalogue dimensions; verify MS/NAS claims. |
| MS/NAS nut, washer, clevis-pin and cotter-pin tags | `fasteners.js` (`nutx`, `washerx`, `clevisPin`, `cotterPin`) | 4 builders | Parametric formulas plus identifiers | Generic builders; MS21042, NAS1291, NAS1149, AN960, MS15795, MS20392, NAS1610, MS24665 | **CHECK-SOURCE** — these are part-number tags, not embedded standard tables; verify any conformity claim. |
| Cold-heading dies, heading punch, extrusion die, ejector pin and upset planner | `fastlib.js` | 5 tool families | Original parametric formulas | Original implementation | **LIKELY-PUBLIC** — assumed original. If any tooling dimensions were copied from a manufacturer catalogue, reclassify as CHECK-SOURCE. |
| Heads in Auto Stages | `fastener-catalog.js` | 20 kinds | Own proportions of the diameter, plus the widths of spanners and keys in common use | Original; widths are facts of the trade, entered from general knowledge and not checked against a standard | **CHECK-SOURCE** — have the widths checked; do not claim conformity with a standard. |

## Verbatim-text and catalogue-layout flags

- No standard prose, clause text, table notes, forewords or illustrations are reproduced in
  the source. Code comments and labels are original wording.
- The **highest-risk items are the ISO/DIN numeric tables** in `fastlib.js` (`hexBolt`,
  `shcs`, `csk`, `nut`, `washer`, `rivet`). The numbers may be facts, but the selection and
  arrangement of a standard's table can be protected. Confirm they were independently
  compiled or licensed, and do not reproduce the standard's layout, footnotes or graphics.
- The ASME, ISO, DIN, SAE and AIA/NAS documents named above are **copyrighted publications**.
  Standard numbers are used as identifiers only; no standards text is sublicensed.
- Brand-name parts (Hi-Lok, Heli-Coil, Keensert, Huck, Nyloc, Belleville, Seeger, CR3213 and
  similar) are referenced nominatively for technical identification. The geometries are
  representative and must not be presented as exact catalogue parts.

## ISO/DIN exclusion switch (build-time / config)

The ISO/DIN families are excluded from the build by default **without deleting any data**.
In `webcad/js/fastlib.js` the default is:

```js
const BUILD_CONFIG = Object.assign({ excludeIsoDin: true }, window.WEBCAD_BUILD_CONFIG || {});
```

Set it to `false` in either of these ways to include ISO/DIN families again:

1. **Runtime/config override** — load a small script before `js/fastlib.js`:
   ```html
   <script>window.WEBCAD_BUILD_CONFIG = { excludeIsoDin: false };</script>
   ```
2. **Build-time default** — change `excludeIsoDin: true` to `excludeIsoDin: false` in
   `webcad/js/fastlib.js` before building the installer.

When enabled, the picker hides these ISO/DIN families and refuses to open them by name:
`hexBolt`, `shcs`, `csk`, `nut`, `washer`, `rivet`, `setScrew`, `buttonScrew`, `panScrew`,
`tappingScrew`, `flangeBolt`, `stud`, `dowelPin`, `springPin`, `clevisPin`, `cotterPin`,
`circlipExt`, `circlipInt`. The ISO/DIN table editor is filtered to match. The tables and
builders remain in the source, so setting the flag back to `false` restores them; nothing is
removed.

> Note: the flag defaults to **excluded** (`true`). Existing drawings that contain those
> parts still open, because exclusion only affects the part picker and opening a family by
> name. The tables and builders remain available in the source for a build that re-enables
> them.

## Recommended next steps

1. Record an edition/year and “independently compiled” note for every ISO/DIN table.
2. Have the owner or a lawyer review any table transcribed from a purchased standard.
3. State in the release notes and the About dialog that ISO/DIN families are excluded by
   default and how to re-enable them.
4. Keep the trademark attributions in `NOTICE`, `THIRD_PARTY_LICENSES.md` and the About
   dialog in sync with any new brand or standard reference.
