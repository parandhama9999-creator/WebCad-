# LibreDWG WebAssembly — exported functions and app usage

This document records how `webcad/js/dwg.js` uses the bundled
`webcad/vendor/libredwg/libredwg-web.js` / `libredwg-web.wasm` module, and which
C functions the app expects to be exported. It is the basis for reproducing the
build in `.github/workflows/build-libredwg-wasm.yml`.

## Module loading

- `dwg.js` loads the glue via **ES module dynamic import**:

  ```js
  const url = new URL('vendor/libredwg/libredwg-web.js', document.baseURI).href;
  modP = import(url).then((m) => m.default());
  ```

- The glue file is an **ES module**: `export default createModule;`
- `createModule(moduleArg={})` returns either the `Module` object directly or a
  `Promise` resolving to it (depending on runtime initialization).
- Supported environments: `ENVIRONMENT_IS_WEB`, `ENVIRONMENT_IS_WORKER`,
  `ENVIRONMENT_IS_NODE` (set from `globalThis` checks).
- WASM binary located via `Module["locateFile"]` or relative to
  `import.meta.url` → `libredwg-web.wasm`.
- WASM fetched with `fetch()` (web) / synchronous XHR (worker) / `fs.readFileSync` (node).

## Functions called by `webcad/js/dwg.js`

The app calls the following on the module object (`m`):

| Call | Type | Notes |
|------|------|-------|
| `m.FS.writeFile('/in.dwg', bytes)` | Emscripten FS API | Writes DWG bytes into the virtual FS |
| `m.dwg_write_dxf('/in.dwg', '/out.dxf')` | **C function** | Converts DWG → DXF; returns int status code |
| `m.FS.readFile('/out.dxf')` | Emscripten FS API | Reads the produced DXF text |
| `m.FS.unlink('/out.dxf')` | Emscripten FS API | Deletes temp DXF from virtual FS |
| `m.FS.unlink('/in.dwg')` | Emscripten FS API | Deletes temp DWG from virtual FS |

## WASM binary exports (31 total)

Parsed from `libredwg-web.wasm` export section. **None of these is `dwg_write_dxf`**:

```
memory, __wasm_call_ctors, _Znwm, _ZdlPvm, free,
__indirect_function_table, malloc, realloc, calloc,
__getTypeName, strndup, _ZdaPv, _ZdaPvm, _ZdlPv,
emscripten_builtin_malloc, _Znam, _ZnamSt11align_val_t,
_ZnwmSt11align_val_t, __libc_calloc, __libc_free,
__libc_malloc, __libc_realloc, emscripten_builtin_calloc,
emscripten_builtin_free, emscripten_builtin_realloc,
malloc_size, malloc_usable_size, reallocf,
_emscripten_stack_restore, _emscripten_stack_alloc,
emscripten_stack_get_current
```

## WASM imports

Primarily embind runtime (`_emval_*`, `_embind_register_*`), Emscripten syscalls
(`__syscall_openat`, `__syscall_fcntl64`, etc.), WASI (`fd_read`, `fd_write`,
`fd_close`, `fd_seek`, `environ_get`, `environ_sizes_get`, `random_get`), and
time helpers (`emscripten_get_now`, `_tzset_js`, `_mktime_js`, `_gmtime_js`,
`_abort_js`, `emscripten_err`, `emscripten_resize_heap`).

## ⚠️ Unexplained symbol — `dwg_write_dxf`

The function `dwg_write_dxf` is **called by `dwg.js` as `m.dwg_write_dxf()`**
but is **not found** in:

1. The glue file `libredwg-web.js` — no string or identifier `dwg_write_dxf`
   appears anywhere in the 110,386-byte minified file.
2. The WASM binary `libredwg-web.wasm` — none of the 31 exports match
   `dwg_write_dxf` or any `dwg_*` function.

This strongly suggests `dwg_write_dxf` is bound to the Module object **at
runtime via Emscripten embind** from C++ source code that is **not present in
this repository**. The C++ source would contain something like:

```cpp
EMSCRIPTEN_BINDINGS(libredwg) {
    function("dwg_write_dxf", &dwg_write_dxf);
}
```

Without that C++ wrapper source and its embind registration, the exact
`EXPORTED_FUNCTIONS` list and emcc link flags **cannot be determined** from the
files in this repo. The build workflow below must be treated as a starting point
that will need adjustment once the missing C++ source is located.

## Implied emcc settings (from glue file structure)

- **MODULARIZE**: yes (module is a callable `createModule` function)
- **EXPORT_NAME**: `createModule` (default export name)
- **ENVIRONMENT**: `web,worker,node` (all three supported)
- **FS API**: required (`writeFile`, `readFile`, `unlink`)
- **Embind**: required (`_emval_*`, `_embind_register_*` imports present)
- **ALLOW_MEMORY_GROWTH**: unknown (not determinable from minified glue)
- **MALLOC**: emscripten's builtin malloc (`emscripten_builtin_malloc` etc.)

## Files in `webcad/vendor/libredwg/`

| File | Size | Description |
|------|------|-------------|
| `libredwg-web.js` | 110,386 bytes | Emscripten glue (ES module, minified) |
| `libredwg-web.wasm` | 7,879,352 bytes | Compiled LibreDWG WebAssembly module |
| `SOURCE.md` | 1,851 bytes | Build provenance (incomplete — see file) |
| `EXPORTS.md` | this file | Exported functions and app usage |

## Integrity (current bundled files)

```
d8149b65fd46a9d453323efe4c8df31423f0cbfe0aa34c80518d369213396545  libredwg-web.js
3444c72e3ac151537af1f8c7814af7c70478498e8256d01e37619ad49eea7b0e  libredwg-web.wasm
```