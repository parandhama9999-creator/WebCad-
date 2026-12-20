# Open CASCADE Technology (OCCT) — LGPL-2.1 compliance

This file documents how Cadora satisfies the GNU Lesser General Public License version 2.1
("LGPL-2.1") for the Open CASCADE Technology (OCCT) component that is compiled into the
bundled WebAssembly kernel. It is a compliance record, not legal advice.

## 1. Component and exact versions

| Item | Value | Evidence |
| --- | --- | --- |
| OCCT release | **V8_0_1** | `DEPS.json` in `opencascade.js` v3.1.0 |
| OCCT upstream commit | **`b8f597c677811d1f9f4d8a97f5ae2825c0353a42`** | Same `DEPS.json` (`repository: https://github.com/Open-Cascade-SAS/OCCT.git`) |
| opencascade.js build image | **3.1.0** (`ghcr.io/taucad/opencascade.js:3.1.0-single-threaded`) | `replicad-opencascadejs@1.2.1` build script |
| replicad-opencascadejs | **1.2.1** | `replicad_single.js` and `replicad_single.wasm` are byte-identical (SHA-256) to the 1.2.1 npm package |
| replicad (core JS) | **1.2.1** | `replicad.bundle.js` contains the 1.2.1-specific `finally { transformer.delete() }` fix and has the 1.2.1 export surface |
| Bundled files | `replicad_single.js`, `replicad_single.wasm`, `replicad.bundle.js` | `webcad/vendor/occ/` |

Recorded SHA-256 of the bundled kernel files:

```
465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d  replicad_single.js
a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9  replicad_single.wasm
```

No OCCT, replicad or opencascade.js source file was modified by Cadora. The WebAssembly
kernel is an unmodified build output of those upstream projects.

## 2. Licence

OCCT is licensed under **LGPL-2.1 with the OCCT exception**. The full LGPL-2.1 text is in
`LICENSE-opencascade.txt`; the upstream exception is reproduced verbatim in
`OCCT_LGPL_EXCEPTION.txt`. The OCCT exception only covers object code that incorporates
material from OCCT header files. It does not remove the LGPL-2.1 relinking and source-offer
obligations for the compiled library, so those obligations are met below.

## 3. Separate, replaceable WebAssembly file

The OCCT kernel is distributed as a separate WebAssembly file, `replicad_single.wasm` (not
statically linked as a native object). The desktop installer also places a user-replaceable
copy on disk as a Tauri resource at `vendor/occ/replicad_single.wasm` (next to
`replicad_single.js` and `replicad.bundle.js`) inside the installed app's resources. At run
time `webcad/js/kernel.js` prefers that on-disk resource copy in the Tauri desktop app:

```js
const p = await window.__TAURI__.core.invoke('occ_resource_path', { name: 'replicad_single.wasm' });
if (p) wasmUrl = window.__TAURI__.core.convertFileSrc(p);
oc = await glue.default({ locateFile: (f) => (f === 'replicad_single.wasm' ? wasmUrl : base + f) });
```

A user can replace the on-disk `vendor/occ/replicad_single.wasm` resource with a compatible
build of the same OCCT/replicad interface without recompiling Cadora, and can run Cadora with
the modified library. This is the practical relinking path required by LGPL-2.1 section 6.

## 4. Written offer for corresponding source code

**Written offer (LGPL-2.1 section 6).** For at least three (3) years from the date a copy of
this product is distributed, Parandama hereby offers to give any third party who receives
that copy a complete machine-readable copy of the corresponding source code for the Open
CASCADE Technology component and the build scripts used to produce `replicad_single.wasm`,
including any modifications, on the same terms as the LGPL-2.1 licence, for a charge no more
than the cost of physically performing the source distribution. To exercise this offer,
contact **`parandhama9999@gmail.com`** and identify the Cadora version and the OCCT component.

The corresponding source is also available directly from upstream at the exact revisions in
section 1:

- OCCT: <https://github.com/Open-Cascade-SAS/OCCT/tree/b8f597c677811d1f9f4d8a97f5ae2825c0353a42>
- opencascade.js: <https://github.com/taucad/opencascade.js/tree/v3.1.0>
- replicad: <https://github.com/sgenoud/replicad/tree/v1.2.1>

## 5. Notices and licence texts in the distribution

- `LICENSE-opencascade.txt` — LGPL-2.1 text.
- `OCCT_LGPL_EXCEPTION.txt` — upstream OCCT exception, verbatim.
- `LICENSE-replicad.txt` — replicad MIT licence.
- `NOTICE` — prominent statement that Cadora uses OCCT.
- `THIRD_PARTY_LICENSES.md` — component inventory and this obligation summary.
- The desktop installer copies these files into its resources (see
  `webcad-desktop/src-tauri/tauri.conf.json`, `bundle.resources`).
- The in-app About dialog points to this file and states the written offer.

## 6. Owner checklist before sale

1. Confirm the exact distribution date and keep records for the three-year offer period.
2. Keep the published contact address current (`parandhama9999@gmail.com`).
3. If the bundled `.wasm` is rebuilt, update the hashes and versions in this file.
4. Keep `replicad_single.wasm` as a separate, user-replaceable file in every installer.
5. Re-check the relinking path after any change to `kernel.js` or the bundle layout.
