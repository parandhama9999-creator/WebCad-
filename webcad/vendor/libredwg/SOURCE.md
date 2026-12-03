# LibreDWG WebAssembly build — source information

`webcad/vendor/libredwg/` contains only the prebuilt WebAssembly module and its
JavaScript glue:

- `libredwg-web.js` — Emscripten JavaScript loader/glue (ES module)
- `libredwg-web.wasm` — the compiled LibreDWG library

There are **no build scripts, patches, CMake files, Makefiles or upstream source files**
in this folder, so the module cannot be rebuilt from this repository alone.

## Upstream

- Project: **GNU LibreDWG**
- Repository: https://github.com/LibreDWG/libredwg
- GNU project page: https://www.gnu.org/software/libredwg/
- Licence: GPL-3.0-or-later (see `LICENSE` in the repository root and
  `THIRD_PARTY_LICENSES.md`)

## Version

The module reports its version at runtime as:

```
LibreDWG 0.14.8608.348_95563_dirty
```

This corresponds to LibreDWG 0.14.8608.348, built from git commit `95563` with
uncommitted local changes (“dirty”). The exact commit date and branch are not recorded
in this repository.

## Build

The build command and Emscripten flags used for this module are **not recorded** in the
repository. The file is an Emscripten/embind build, but the exact upstream configure
options, Emscripten version and patches are unknown. Do not assume the module can be
reproduced byte-for-byte from the upstream tag.

To rebuild from upstream, follow LibreDWG's own build instructions and compile it with
Emscripten; then generate a JavaScript loader plus `.wasm` with the same exported
functions used by `webcad/js/dwg.js`. Any rebuilt module should be tested against the
WebCAD DWG import/export path before replacing these files.

## Integrity

SHA-256 checksums of the bundled files:

```
d8149b65fd46a9d453323efe4c8df31423f0cbfe0aa34c80518d369213396545  libredwg-web.js
3444c72e3ac151537af1f8c7814af7c70478498e8256d01e37619ad49eea7b0e  libredwg-web.wasm
```
