# Fastener and standards data — source and copyright-risk report

Status: compliance research note for the owner. This is not legal advice. No fastener data
was removed or changed.

## Where the data lives

All fastener and tooling data is embedded in first-party JavaScript. There are **no** JSON,
CSV, TSV or DAT data files in the repository.

| Location | What it contains |
| --- | --- |
| `webcad/js/fastlib.js` (around lines 17-35) | Default size tables for ISO hex bolts, socket head cap screws, countersunk screws, nuts, washers and blind rivets. |
| `webcad/js/fasteners.js` (around lines 18-25) | Metric coarse/fine and UNC/UNF thread diameter/pitch table. |
| `webcad/js/fasteners.js` (around line 549) | Rivet diameter dash-number table (1/32 in increments). |
| `webcad/js/fasteners.js` (around line 595) | Pin diameter dash-number table (1/32 in increments). |
| `webcad/js/fasteners.js` (around lines 680-682) | AN3-AN10 aircraft bolt head-size table. |
| `webcad/js/fasteners.js` and `webcad/js/fastlib3d.js` | Parametric part proportions, head formulas, tooling geometry and 2D/3D builders. Most values are calculated or marked "representative"; users can override them from the Edit Tables UI. |

The tables can be edited in the app and are stored in browser `localStorage`; no external
data file is loaded at runtime.

## Risk flags

- **LIKELY-PUBLIC** — factual dimensions from US military/AN standards or obvious
  arithmetic definitions; low risk, but keep the standard citation.
- **CHECK-SOURCE** — values appear to be transcribed from, or derived from, a copyrighted
  standards document or a proprietary manufacturer catalogue. Verify the source and do not
  copy the published table layout, notes or illustrations verbatim.
- **LIKELY-COPYRIGHTED** — treat as unsafe to ship without a licence or independent
  re-derivation. No source in this repository is currently marked this way, but ISO/DIN
  entries should be treated as this if they were copied from a standards PDF.

## Source-by-source report

| Data source | Apparent origin | Risk flag | Notes / recommended action |
| --- | --- | --- | --- |
| Metric coarse/fine thread table (`M1.6`-`M36`) | ISO 261 / ISO 262 definitions | **LIKELY-PUBLIC** | Diameter/pitch pairs are factual and widely published. Keep the ISO citation. |
| UNC/UNF thread table (`#4-40`-`1-12 UNF`) | ASME B1.1 | **CHECK-SOURCE** | Thread sizes and TPI are factual, but ASME B1.1 is a copyrighted document. Do not reproduce its tables or commentary. |
| Hex bolt table (`ISO 4014/4017`) | ISO 4014 / ISO 4017 | **CHECK-SOURCE** | ISO standards are copyrighted. The compact values are factual, but confirm they were independently compiled or licensed, and do not copy the standard's table presentation. |
| Socket head cap screw table (`ISO 4762`) | ISO 4762 | **CHECK-SOURCE** | Same ISO caveat. |
| Countersunk screw table (`ISO 10642`) | ISO 10642 | **CHECK-SOURCE** | Same ISO caveat. |
| Hex nut table (`ISO 4032`) | ISO 4032 | **CHECK-SOURCE** | Same ISO caveat. |
| Plain washer table (`ISO 7089`) | ISO 7089 | **CHECK-SOURCE** | Same ISO caveat. |
| Blind rivet table (`ISO 15977`) | ISO 15977 | **CHECK-SOURCE** | Same ISO caveat. |
| Rivet and pin dash numbers | 1/32-inch arithmetic convention | **LIKELY-PUBLIC** | Pure arithmetic; no expressive content. |
| Solid rivet head proportions (`MS20470`, `MS20426`, `MS20455`, `MS20442`, `MS20435`) | US military MS standards / common rivet formulas | **LIKELY-PUBLIC** | US military standards are generally public domain. The code uses formulas and representative proportions, not scanned tables. |
| Solid rivet `NAS1198` variant | Aerospace Industries Association (AIA) NAS standard | **CHECK-SOURCE** | NAS documents are sold by AIA and may be copyrighted. The code only uses a head-shape label; verify before claiming conformity. |
| Hi-Lok type pin and collar | Generic representation of a proprietary brand (Hi-Lok is a trademark of its owner) | **CHECK-SOURCE** | The part is explicitly described as "Hi-Lok type" with "representative" proportions. Do not present it as an exact Hi-Lok catalogue part or copy manufacturer drawings. Keep the nominative trademark reference only. |
| Lockbolt (pin + swaged collar) | Generic representation of a proprietary lockbolt type | **CHECK-SOURCE** | Representative proportions only. Brand names such as Huck belong to their owners. |
| Structural blind rivet (`NAS1398`, `NAS1399`, `MS21140`, `CR3213`) | Mixed: MS public, NAS/AIA and CR3213 proprietary | **CHECK-SOURCE** | The geometry is generic and marked representative. `CR3213` is a manufacturer part number; do not imply an exact match without source data. |
| AN3-AN10 aircraft bolt table | AN (Army-Navy) aircraft standards | **LIKELY-PUBLIC** | AN standards are generally public domain. The table is labelled "typical head sizes"; verify the values against the current AN standard before release. |
| NAS 12-point flange bolt | Generic 12-point flange bolt; tags `NAS1003`, `NAS1004`, `NAS6603`, `NAS624` | **CHECK-SOURCE** | No NAS dimension table is embedded, but NAS is an AIA standard. Avoid claiming exact NAS conformity. |
| Helical coil insert ("Heli-Coil") | Generic helical coil insert; tags `NAS1130`, `MS21209` | **CHECK-SOURCE** | Heli-Coil is a brand name. The code draws a generic installed insert. Keep the brand reference nominative and verify any MS/NAS claims. |
| Key-locking insert ("Keensert") | Generic key-locking insert; tags `MS51830`, `NAS1394` | **CHECK-SOURCE** | Keensert is a brand name. The code draws a generic section. Verify any MS/NAS claims and do not copy catalogue dimensions. |
| Nut, washer, clevis-pin, cotter-pin builders | Generic proportions; tags include `MS21042`, `NAS1291`, `NAS1149`, `AN960`, `MS15795`, `MS20392`, `NAS1610`, `MS24665` | **CHECK-SOURCE** | These are parametric builders, not embedded standard tables. The part-number tags are identifiers; verify that the generated geometry is not presented as an exact standard part. |
| Cold-heading / extrusion tooling and upset-stage geometry | Original parametric formulas in `fastlib.js` / `fastlib3d.js` | **LIKELY-PUBLIC** | Assumed to be original implementation. If any tooling dimensions were copied from a manufacturer's catalogue, reclassify as CHECK-SOURCE. |
| DIN references in labels (`DIN 938`-`940`, `976`, `985`, `935`, `1587`, `929`, `127`, `2093`, `6798`, `471`, `472`, `913`-`916`, `7500`) | DIN standards | **CHECK-SOURCE** | DIN standards are copyrighted. The code generally uses generic proportions keyed to these names; do not present the output as an exact DIN part without verifying and, if needed, licensing the standard. |

## Summary

- **No external data files** are shipped; all values are in the JS source.
- **US military MS/AN geometry** is the lowest-risk category and is generally public.
- **ISO, DIN, ASME, SAE and AIA/NAS standards** are copyrighted publications. The numeric
  dimensions may be facts, but the selection, arrangement, table layout and explanatory
  text can be protected. Treat these as **CHECK-SOURCE** and verify provenance before
  selling.
- **Brand-name parts** (Hi-Lok, Heli-Coil, Keensert, Huck, CR3213 and similar) are
  proprietary trademarks/part numbers. The code mostly uses representative proportions;
  keep the "type" wording, avoid implying exact conformity, and do not copy manufacturer
  drawings or catalogue tables.
- Recommended next step: add a short source note to each table (edition/year and whether it
  was independently compiled), and have the owner or a lawyer review any table that was
  transcribed from a purchased standard.
