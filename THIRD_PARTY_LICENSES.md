# Third-party licences and notices

WebCAD itself is proprietary commercial software Copyright (C) 2024-2026 Parandhama,
licensed under `LICENSE` (Commercial EULA). See `LICENSE` and `NOTICE`.

This file lists the third-party open-source components that are included in, linked into
or used to build WebCAD. Their licences allow commercial distribution of WebCAD provided
the copyright notices and licence texts below and in `webcad/vendor/` are preserved.
The standalone Open CASCADE WebAssembly binary (`webcad/vendor/occ/replicad_single.wasm`,
LGPL-2.1 with the OCCT exception) is kept as a separate, replaceable file. See the OCCT
section below for the exact exception text and the LGPL-2.1 section 6 obligations that still
apply.

## Summary

| Component | Version | Licence | Location in this repository | Bundled / distributed | Upstream |
| --- | --- | --- | --- | --- | --- |
| Open CASCADE Technology (OCCT) | Not recorded in the bundle | LGPL-2.1 (with the OCCT exception) | `webcad/vendor/occ/replicad_single.wasm`, `webcad/vendor/occ/LICENSE-opencascade.txt`, `webcad/vendor/occ/OCCT_LGPL_EXCEPTION.txt` | Yes — compiled into the replicad WebAssembly build as a separate replaceable file | https://github.com/Open-Cascade-SAS/OCCT |
| replicad | Not recorded in the bundle | MIT | `webcad/vendor/occ/replicad.bundle.js`, `replicad_single.js`, `replicad_single.wasm`, `LICENSE-replicad.txt` | Yes | https://github.com/sgenoud/replicad |
| acad-ts | Not recorded in the bundle | MIT | `webcad/vendor/acad-ts/` | Yes | https://github.com/mlightcad/acad-ts |
| pdf.js | 4.10.38 | Apache-2.0 | `webcad/vendor/pdfjs/` | Yes | https://github.com/mozilla/pdf.js |
| three.js | r147 | MIT | `webcad/vendor/three.min.js`, `webcad/vendor/three.LICENSE` | Yes | https://github.com/mrdoob/three.js |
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
Open CASCADE Exception (version 1.0) to GNU LGPL version 2.1.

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

### Tauri and Rust crates

The Tauri project and the Rust crates listed above are dual-licensed under MIT or
Apache-2.0. Their copyright notices are retained in the upstream crate sources:
Tauri is Copyright (c) 2017-present The Tauri Programme within The Commons Conservancy;
each other crate is Copyright its respective authors. Cargo's `LICENSE` metadata and the
crates' own licence files are the authoritative texts. No Rust crate source is vendored
into this repository; dependencies are fetched at build time as recorded in
`webcad-desktop/src-tauri/Cargo.lock`.

## Rust/desktop dependency licences — TODO before commercial release

**Status: incomplete — must be regenerated with a Rust toolchain before release.** The
environment used for this review did not have `cargo`, `cargo-about` or `cargo-license`, so
the full transitive crate licence list could not be generated. `Cargo.lock` currently pins
516 packages. The direct dependencies from `Cargo.toml` are listed in the summary table
above; the transitive crates are not yet enumerated. Direct crates:
`tauri`, `tauri-plugin-dialog`, `tauri-plugin-single-instance`, `serde`, `serde_json`,
`base64`, `which`, `tempfile` and `reqwest`; build-time only: `tauri-build`.

Run the following on a machine with Rust and fold the result into
`THIRD_PARTY_LICENSES_RUST.md` (or this file), then link it from `NOTICE`:

```bash
cd webcad-desktop/src-tauri
cargo install cargo-about
cargo about generate about.hbs > ../../THIRD_PARTY_LICENSES_RUST.md
# alternative: cargo install cargo-license && cargo license --tsv
```

Review the generated list for any non-permissive licences (for example GPL, AGPL or LGPL)
that would affect distribution of the desktop binaries. No crate source is vendored;
dependencies are fetched at build time.

## External tools, not distributed with WebCAD

WebCAD does not bundle or distribute either of the following DWG converters. Each is
obtained and licensed by the user directly, and WebCAD only detects and invokes a
converter that the user has installed.

### LibreDWG (dwg2dxf / dxf2dwg)

LibreDWG is free software under the GNU General Public License, version 3 or later.
It is **not** included with WebCAD. Users who want DWG support must install it
separately:

- Linux: install the `libredwg-tools` package
- Windows/macOS: build from source or download from https://www.gnu.org/software/libredwg/
- Upstream: https://github.com/LibreDWG/libredwg

### ODA File Converter

The ODA File Converter is proprietary software available from the Open Design Alliance.
It is **not** distributed with WebCAD, is not a build dependency and must not be bundled
in WebCAD installers or release archives. Users who choose to install it do so
separately and must accept the Open Design Alliance's terms themselves.

- Download: https://www.opendesign.com/guestfiles/oda_file_converter

## Trademarks

AutoCAD, DWG and Autodesk are trademarks or registered trademarks of Autodesk, Inc.
WebCAD is an independent project, not affiliated with, sponsored by or endorsed by
Autodesk, Inc.

## No warranty

WebCAD and the third-party components are provided “AS IS”, without warranty of any kind.
Verify all dimensions, geometry and exported files independently before using them for
construction, manufacturing, engineering, medical, safety-critical or regulatory purposes.
