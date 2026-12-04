# LibreDWG WebAssembly build — source information

`webcad/vendor/libredwg/` contains the WebAssembly module and its JavaScript glue,
built from recorded source via `.github/workflows/build-libredwg-wasm.yml`.

- `libredwg-web.js` — Emscripten JavaScript loader/glue (ES module)
- `libredwg-web.wasm` — the compiled LibreDWG library
- `src/webcad_wrapper.cpp` — WebCAD minimal wrapper (new implementation)
- `COPYING` — GNU GPL v3.0 full text (from LibreDWG upstream)

## Upstream

- Project: **GNU LibreDWG**
- Repository: https://github.com/LibreDWG/libredwg
- GNU project page: https://www.gnu.org/software/libredwg/
- Licence: GPL-3.0-or-later

## Pinned source

- Tag: `0.15`
- Commit: `a8f182c481137408f413fed77194ef3e1d40c193`
- Emscripten SDK version: `3.1.52` (via `mymindstorm/setup-emsdk@v14`)

## Build commands

### Configure

```bash
./autogen.sh
emconfigure ./configure \
  --disable-bindings \
  --disable-docs \
  --disable-shared \
  --enable-static \
  CC=emcc CXX=em++ AR=emar RANLIB=emranlib
```

### Build

```bash
emmake make -j$(nproc)
```

### Link (emcc)

```bash
emcc -O3 \
  -s MODULARIZE=1 \
  -s EXPORT_NAME='createModule' \
  -s "ENVIRONMENT='web,worker,node'" \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s FORCE_FILESYSTEM=1 \
  -s "EXPORTED_FUNCTIONS=['_dwg_write_dxf', '_malloc', '_free']" \
  -s "EXPORTED_RUNTIME_METHODS=['FS', 'UTF8ToString', 'cwrap', 'ccall']" \
  --bind \
  src/.libs/libredwg.a \
  webcad/vendor/libredwg/src/webcad_wrapper.cpp \
  -o webcad/vendor/libredwg/libredwg.js
```

## Exported functions

| Function | C signature | Notes |
|----------|-------------|-------|
| `dwg_write_dxf` | `int dwg_write_dxf(const char *input_path, const char *output_path)` | Reads DWG from FS path, writes text DXF to FS path. Returns 0 on success. |
| `malloc` | `void *malloc(size_t size)` | C runtime |
| `free` | `void free(void *ptr)` | C runtime |

## Exported runtime methods

- FS, UTF8ToString, cwrap, ccall

## Wrapper source

- `webcad/vendor/libredwg/src/webcad_wrapper.cpp` — **NEW minimal implementation**
  replacing an unrecorded original wrapper that was never committed to this repository.
  It calls LibreDWG's public API: `dwg_read_file`, `dxf_write_file`, `dwg_free`.

## GPL Corresponding Source

The complete corresponding source for this build consists of:

- LibreDWG upstream source at tag `0.15` (commit `a8f182c481137408f413fed77194ef3e1d40c193`)
- WebCAD wrapper: `webcad/vendor/libredwg/src/webcad_wrapper.cpp`
- Build instructions above

This replaces an earlier bundled module whose exact source commit, patches, and
build command were not recorded. The previous module cannot be reproduced byte-for-byte.

## Integrity

SHA-256 checksums are produced by the GitHub Actions workflow run and published
as workflow artifacts. They are not recorded here until a successful build completes.
