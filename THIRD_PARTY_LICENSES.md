# Third-party licences and notices

WebCAD itself is licensed under the **GNU General Public License, version 3 or later**
(`GPL-3.0-or-later`). See `LICENSE` and `NOTICE`.

This file lists the third-party components that are included in, linked into or used to
build WebCAD. The full licence texts that ship with the source tree are in the
`webcad/vendor/` folder; the corresponding copyright lines are reproduced below.

## Summary

| Component | Version | Licence | Location in this repository | Bundled / distributed | Upstream |
| --- | --- | --- | --- | --- | --- |
| LibreDWG | 0.14.8608.348 (build `95563`, dirty) | GPL-3.0-or-later | `webcad/vendor/libredwg/` | Yes — WebAssembly module and JS glue | https://github.com/LibreDWG/libredwg |
| Open CASCADE Technology (OCCT) | Not recorded in the bundle | LGPL-2.1 (with the OCCT exception) | `webcad/vendor/occ/replicad_single.wasm`, `webcad/vendor/occ/LICENSE-opencascade.txt` | Yes — compiled into the replicad WebAssembly build | https://github.com/Open-Cascade-SAS/OCCT |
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

### LibreDWG

```
LibreDWG - free implementation of the DWG file format
Copyright (C) 2009-2010, 2018-2025 Free Software Foundation, Inc.
```

Licensed under the GNU General Public License, version 3 or (at your option) any later
version. The upstream `COPYING` file contains the GPL-3.0 text; a copy is also in the
repository root as `LICENSE`. `webcad/vendor/libredwg/` does not contain its own
`COPYING` file, so the notice above is taken from the upstream source headers.

### Open CASCADE Technology (OCCT)

`webcad/vendor/occ/LICENSE-opencascade.txt` is the GNU Lesser General Public License
version 2.1, beginning with:

```
Copyright (C) 1991, 1999 Free Software Foundation, Inc.
```

Open CASCADE Technology itself is Copyright Open CASCADE SAS and is distributed under
LGPL-2.1 with the OCCT exception. The OCCT wasm build is included inside replicad's
`replicad_single.wasm`.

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

## ODA File Converter

The ODA File Converter is **not** distributed with WebCAD, is not a build dependency and
must not be bundled in WebCAD installers or release archives. It is proprietary software
available from the Open Design Alliance under its own licence. Users who choose to install
it do so separately and must accept the Open Design Alliance's terms themselves. WebCAD
only detects and invokes a converter that the user has installed.

## ⚠️ LibreDWG WebAssembly provenance — incomplete (DO NOT REDISTRIBUTE)

The bundled `webcad/vendor/libredwg/libredwg-web.js` and `libredwg-web.wasm` are **prebuilt
binaries**. Their exact source commit, patches, and Emscripten build command are **not
recorded** in this repository (see `webcad/vendor/libredwg/SOURCE.md`). The runtime reports
version `LibreDWG 0.14.8608.348_95563_dirty` — a dirty tree with uncommitted local changes.

**Do not redistribute this bundled LibreDWG WASM module** until it has been rebuilt from a
recorded LibreDWG commit with the full build script and complete source. Until that rebuild
is done and documented, the GPL corresponding-source obligation for this component cannot
be satisfied. This warning applies to both the browser app (`webcad/`) and the desktop app
(`webcad-desktop/`).

## Trademarks

AutoCAD, DWG and Autodesk are trademarks or registered trademarks of Autodesk, Inc.
WebCAD is an independent project, not affiliated with, sponsored by or endorsed by
Autodesk, Inc.

## No warranty

WebCAD and the third-party components are provided “AS IS”, without warranty of any kind.
Verify all dimensions, geometry and exported files independently before using them for
construction, manufacturing, engineering, medical, safety-critical or regulatory purposes.
