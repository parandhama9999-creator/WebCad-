# Third-party licences and notices

Cadora itself is proprietary commercial software Copyright (C) 2024-2026 Parandama (trading as Parandama Systems),
licensed under `LICENSE` (Commercial EULA). See `LICENSE` and `NOTICE`.

This file lists the third-party open-source components that are included in, linked into
or used to build Cadora. Their licences allow commercial distribution of Cadora provided
the copyright notices and licence texts below and in `webcad/vendor/` are preserved.
The standalone Open CASCADE WebAssembly binary (`webcad/vendor/occ/replicad_single.wasm`,
LGPL-2.1 with the OCCT exception) is kept as a separate, replaceable file. See the OCCT
section below for the exact exception text and the LGPL-2.1 section 6 obligations that still
apply.

## Summary

| Component | Version | Licence | Location in this repository | Bundled / distributed | Upstream |
| --- | --- | --- | --- | --- | --- |
| Open CASCADE Technology (OCCT) | V8_0_1 (commit `b8f597c`) | LGPL-2.1 (with the OCCT exception) | `webcad/vendor/occ/replicad_single.wasm`, `webcad/vendor/occ/LICENSE-opencascade.txt`, `webcad/vendor/occ/OCCT_LGPL_EXCEPTION.txt` | Yes — compiled into the replicad WebAssembly build as a separate replaceable file | https://github.com/Open-Cascade-SAS/OCCT |
| replicad | 1.2.1 | MIT | `webcad/vendor/occ/replicad.bundle.js`, `replicad_single.js`, `replicad_single.wasm`, `LICENSE-replicad.txt` | Yes | https://github.com/sgenoud/replicad |
| acad-ts | 3.11.0 with local changes | MIT | `webcad/vendor/acad-ts/` | Yes | https://github.com/node-projects/acad-ts |
| pdf.js | 4.10.38 | Apache-2.0 | `webcad/vendor/pdfjs/` | Yes | https://github.com/mozilla/pdf.js |
| three.js | r147 | MIT | `webcad/vendor/three.min.js`, `webcad/vendor/three.LICENSE` | Yes | https://github.com/mrdoob/three.js |
| csg.js (BSP CSG algorithm) | 2011 algorithm | MIT | `webcad/js/csg.js`, `webcad-desktop/src-tauri/src/csg.rs` | Yes — source transliteration of the BSP-tree algorithm | https://github.com/evanw/csg.js |
| flatbush | 4.x | ISC | `webcad/vendor/occ/replicad.bundle.js` | Yes — transitive dependency of replicad, minified inside the bundle | https://github.com/mourner/flatbush |
| opentype.js | 2.0.0 | MIT | `webcad/vendor/occ/replicad.bundle.js` | Yes — transitive dependency of replicad, minified inside the bundle | https://github.com/opentypejs/opentype.js |
| Tauri | 2.12.7 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/tauri-apps/tauri |
| tauri-plugin-dialog | 2.8.4 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-single-instance | 2.5.5 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/tauri-apps/plugins-workspace |
| serde | 1.0.229 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/serde-rs/serde |
| serde_json | 1.0.154 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/serde-rs/json |
| base64 | 0.22.1 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/marshallpierce/rust-base64 |
| which | 6.0.3 | MIT | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/harryfei/which-rs |
| tempfile | 3.27.0 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/Stebalien/tempfile |
| reqwest | 0.12.28 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | Yes — linked into the desktop app | https://github.com/seanmonstar/reqwest |
| tauri-build | 2.7.6 | MIT OR Apache-2.0 | `webcad-desktop/src-tauri/Cargo.toml` (resolved in `Cargo.lock`) | No — build-time dependency only | https://github.com/tauri-apps/tauri |

“Not recorded in the bundle” means the minified JavaScript or WebAssembly file does not
contain a readable version string. The files are redistributed as they were received; the
upstream project is the authoritative source for their exact revision.

`replicad.bundle.js` is replicad's own build output. replicad 1.2.1 declares
`flatbush` (ISC) and `opentype.js` (MIT) as runtime dependencies, and both are minified
inside that bundle. Their notices are reproduced below because they are part of the
distributed file even though they do not have a separate file in `webcad/vendor/`.

`acad-ts` upstream is now published as `@node-projects/acad-ts`
(https://github.com/node-projects/acad-ts); an older fork used the
`mlightcad/acad-ts` name. The minified build has no in-file banner, so the MIT text is
shipped next to it in `webcad/vendor/acad-ts/LICENSE` and in the installed app's
`licenses/acad-ts/LICENSE` resource (see `webcad-desktop/src-tauri/tauri.conf.json`).
Cadora ships its own build of version 3.11.0; the local changes are described in
`webcad/vendor/acad-ts/PATCHES.md` and kept as a readable diff in `webcad/vendor/acad-ts/cadora.patch`.

The OCCT and replicad versions above were determined from build evidence, not guessed:
`replicad_single.js` and `replicad_single.wasm` are byte-identical (SHA-256) to
`replicad-opencascadejs@1.2.1`; that package's build script uses
`ghcr.io/taucad/opencascade.js:3.1.0-single-threaded`; `opencascade.js` v3.1.0 records
OCCT `V8_0_1` at commit `b8f597c677811d1f9f4d8a97f5ae2825c0353a42`; and
`replicad.bundle.js` contains the 1.2.1-specific `finally { transformer.delete() }` fix
and the 1.2.1 export surface. See `webcad/vendor/occ/LGPL-COMPLIANCE.md`.

## Copyright notices

### Open CASCADE Technology (OCCT)

`webcad/vendor/occ/LICENSE-opencascade.txt` is the GNU Lesser General Public License
version 2.1, beginning with:

```
Copyright (C) 1991, 1999 Free Software Foundation, Inc.
```

The bundled licence file does **not** itself contain the OCCT exception. The exact exception
text from upstream is therefore included separately in
`webcad/vendor/occ/OCCT_LGPL_EXCEPTION.txt`:

```
Open CASCADE exception (version 1.0) to GNU LGPL version 2.1.

The object code (i.e. not a source) form of a "work that uses the Library"
can incorporate material from a header file that is part of the Library.
As a special exception to the GNU Lesser General Public License version 2.1,
you may distribute such object code incorporating material from header files
provided with the Open CASCADE Technology libraries (including code of CDL
generic classes) under terms of your choice, provided that you give
prominent notice in supporting documentation to this code that it makes use
of or is based on facilities provided by the Open CASCADE Technology software.
```

Open CASCADE Technology itself is Copyright Open CASCADE SAS and is distributed under
LGPL-2.1 with that exception. The OCCT wasm build is included inside replicad's
`replicad_single.wasm`.

**Does the exception permit static/WASM linking into a proprietary app without the LGPL
relinking obligation? No.** The exception is narrow: it only permits object code that
incorporates material from OCCT **header files** to be distributed under terms of your
choice, provided a prominent notice is given. It does not waive the LGPL-2.1 section 6
requirements for linking the library itself. Because OCCT is compiled into
`replicad_single.wasm`, shipping that WASM in the closed-source app still requires: (a) a
prominent notice that OCCT is used, (b) a copy of the LGPL text, (c) the corresponding OCCT
source or a valid written offer, and (d) a practical way for the user to run the app with a
modified OCCT (relinking). Keeping the `.wasm` as a separate, replaceable file helps with
(d), but the owner must verify the relinking path and publish the source/offer before
release. A commercial OCCT licence from Open CASCADE is the alternative if those
obligations cannot be met.

**Written offer and relinking (LGPL-2.1 section 6).** For at least three (3) years from
the date a copy of Cadora is distributed, Parandama offers any recipient a complete
machine-readable copy of the corresponding source code for the OCCT component and its build
scripts, including any modifications, for a charge no more than the cost of physically
performing the source distribution. Contact `parandhama9999@gmail.com`. The desktop installer places the `.wasm`
(and its JS glue) on disk as replaceable resources under `vendor/occ/`; at run time
`webcad/js/kernel.js` loads that on-disk WASM resource in the Tauri desktop app (via
`occ_resource_path` + `convertFileSrc`), so it can be replaced with a compatible build
without recompiling Cadora. Exact versions, hashes, upstream source links and the full offer
are in `webcad/vendor/occ/LGPL-COMPLIANCE.md`.

### replicad

`webcad/vendor/occ/LICENSE-replicad.txt` begins with:

```
Copyright 2023 QuaroTech Sàrl
```

MIT licence.

### acad-ts

`webcad/vendor/acad-ts/LICENSE` begins with:

```
MIT License

Copyright (c) 2026 Jochen Kühner
Copyright (c) 2021 Albert Domenech
```

### pdf.js

`webcad/vendor/pdfjs/pdf.min.mjs` carries the notice:

```
Copyright 2024 Mozilla Foundation
```

The bundled `webcad/vendor/pdfjs/LICENSE` is the Apache License, version 2.0.

### three.js

`webcad/vendor/three.LICENSE` begins with:

```
The MIT License

Copyright © 2010-2022 three.js authors
```

### csg.js (BSP CSG algorithm)

`webcad/js/csg.js` and `webcad-desktop/src-tauri/src/csg.rs` implement the BSP-tree
constructive-solid-geometry algorithm from csg.js (same plane/polygon/node model,
`clipTo` / `clipPolygons` / `invert` / `build` operations and union/subtract/intersect
sequences), rewritten to use arrays and explicit stacks. csg.js is:

```
Copyright (c) 2011 Evan Wallace (http://madebyevan.com/)
```

MIT licence:

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### flatbush (bundled inside replicad)

```
ISC License

Copyright (c) 2022, Vladimir Agafonkin

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

### opentype.js (bundled inside replicad)

```
The MIT License (MIT)

Copyright (c) 2020 Frederik De Bleser
```

MIT licence text as reproduced for csg.js above.

### Tauri and Rust crates

The Tauri project and the Rust crates listed above are dual-licensed under MIT or
Apache-2.0. Their copyright notices are retained in the upstream crate sources:
Tauri is Copyright (c) 2017-present The Tauri Programme within The Commons Conservancy;
each other crate is Copyright its respective authors. Cargo's `LICENSE` metadata and the
crates' own licence files are the authoritative texts. No Rust crate source is vendored
into this repository; dependencies are fetched at build time as recorded in
`webcad-desktop/src-tauri/Cargo.lock`.

## Rust/desktop dependency licences

The full transitive crate licence list (normal dependencies only) is generated automatically
by [`.github/workflows/licences.yml`](.github/workflows/licences.yml) and written to
[`THIRD_PARTY_LICENSES_RUST.md`](THIRD_PARTY_LICENSES_RUST.md). It is regenerated when
`webcad-desktop/src-tauri/Cargo.lock` changes or when the workflow is run manually from the
Actions tab. The direct dependencies are listed in the summary table above. No crate source
is vendored; dependencies are fetched at build time from the lockfile.

## External tools, not distributed with Cadora

Cadora does not bundle or distribute either of the following DWG converters. Each is
obtained and licensed by the user directly, and Cadora only detects and invokes a
converter that the user has installed.

### LibreDWG (dwg2dxf / dxf2dwg)

LibreDWG is free software under the GNU General Public License, version 3 or later.
It is **not** included with Cadora. Users who want DWG support must install it
separately:

- Linux: install the `libredwg-tools` package
- Windows/macOS: build from source or download from https://www.gnu.org/software/libredwg/
- Upstream: https://github.com/LibreDWG/libredwg

### ODA File Converter

The ODA File Converter is proprietary software available from the Open Design Alliance.
It is **not** distributed with Cadora, is not a build dependency and must not be bundled
in Cadora installers or release archives. Users who choose to install it do so
separately and must accept the Open Design Alliance's terms themselves.

- Download: https://www.opendesign.com/guestfiles/oda_file_converter

## Trademarks

Cadora and Parandama Systems are trademarks of Parandama.
AutoCAD, DWG and Autodesk are trademarks or registered trademarks of Autodesk, Inc.
Hi-Lok, Heli-Coil, Keensert, Huck, Torx, Phillips, Pozidriv, Nyloc, Belleville and Seeger
are trademarks or trade names of their respective owners. ISO and DIN are the names of their
respective standards bodies; ISO, DIN, ASME, SAE, NAS and MS standards are referenced only
for technical identification and are not reproduced or sublicensed. Cadora is an independent
project, not affiliated with, sponsored by or endorsed by Autodesk, Inc., any standards body
or any referenced third-party brand.

## No warranty

Cadora and the third-party components are provided “AS IS”, without warranty of any kind.
Verify all dimensions, geometry and exported files independently before using them for
construction, manufacturing, engineering, medical, safety-critical or regulatory purposes.
