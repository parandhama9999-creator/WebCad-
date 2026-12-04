# LibreDWG WebAssembly build — source information

## (a) Currently bundled binaries

The files `webcad/vendor/libredwg/libredwg-web.js` and
`webcad/vendor/libredwg/libredwg-web.wasm` are **prebuilt binaries** that were
included in the repository before the reproducible build workflow existed.

- They are **NOT reproducible** from any recorded source in this repository.
- The exact upstream commit, patches, and Emscripten build command are **unknown**.
- Runtime version string: `LibreDWG 0.14.8608.348_95563_dirty` — a dirty tree with uncommitted local changes.
- These files **must not be redistributed** until a replacement has been built
  from a recorded LibreDWG commit with a complete, recorded build script.

Integrity (SHA-256 of the currently bundled files):

```
d8149b65fd46a9d453323efe4c8df31423f0cbfe0aa34c80518d369213396545  libredwg-web.js
3444c72e3ac151537af1f8c7814af7c70478498e8256d01e37619ad49eea7b0e  libredwg-web.wasm
```

## (b) Planned reproducible build

A GitHub Actions workflow at `.github/workflows/build-libredwg-wasm.yml` is
planned to build LibreDWG from recorded source. It:

- Checks out LibreDWG at a pinned tag (default `0.15`, commit to be recorded
  after the first successful run)
- Configures with `emconfigure ./configure --disable-bindings --disable-docs --disable-shared --enable-static`
- Builds with `emmake make`
- Links with `emcc` producing `libredwg-web.js` + `libredwg-web.wasm`
- Publishes `SOURCE.md`, `COPYING`, and checksums as workflow artifacts

**No successful run has produced a replacement yet.** The bundled binaries
above remain the prebuilt, non-reproducible files. A tag or commit hash for
the reproducible build will be recorded here only after the first successful
workflow run.

## Upstream

- Project: **GNU LibreDWG**
- Repository: https://github.com/LibreDWG/libredwg
- GNU project page: https://www.gnu.org/software/libredwg/
- Licence: GPL-3.0-or-later

## Wrapper source

- `webcad/vendor/libredwg/src/webcad_wrapper.cpp` — minimal WebCAD wrapper
  (new implementation, committed to this repository). It calls LibreDWG's
  public API to read a DWG file and write a DXF file.

## GPL Corresponding Source

When the reproducible build succeeds, the complete corresponding source will
consist of:

- LibreDWG upstream source at the pinned tag/commit (to be recorded after
  the first successful run)
- WebCAD wrapper: `webcad/vendor/libredwg/src/webcad_wrapper.cpp`
- Build instructions in `.github/workflows/build-libredwg-wasm.yml`

Until then, the bundled binaries cannot be reproduced and their corresponding
source is unavailable.
