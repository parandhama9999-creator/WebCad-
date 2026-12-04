// SPDX-License-Identifier: GPL-3.0-or-later
/* WebCAD minimal LibreDWG wrapper — webcad/vendor/libredwg/src/webcad_wrapper.cpp
 *
 * This is a NEW minimal wrapper implementation, written to replace an unrecorded
 * original C++ wrapper that was never committed to this repository.
 *
 * It provides webcad_dwg_to_dxf(input_path, output_path), exposed to JavaScript
 * as dwg_write_dxf via webcad/vendor/libredwg/src/post.js:
 *
 *   const rc = m.dwg_write_dxf('/in.dwg', '/out.dxf');
 *
 * where both arguments are Emscripten FS paths (strings), and the return value
 * is an integer status code (0 = success, non-zero = error).
 *
 * The C function is named webcad_dwg_to_dxf to avoid clashing with
 * LibreDWG's own dwg_write_dxf(Bit_Chain*, Dwg_Data*) defined in
 * src/out_dxf.c.
 *
 * Internally it calls LibreDWG's public API:
 *   dwg_read_file(input_path, &dwg)     // read DWG from FS path
 *   dxf_write_file(output_path, &dwg, 0) // write text DXF to FS path
 *   dwg_free(&dwg)                       // release the Dwg_Data structure
 *
 * No embind bindings are needed. post.js uses Module.cwrap to expose the
 * function under the name dwg.js already uses.
 */

#include <dwg.h>
#include <cstring>

extern "C" {

int webcad_dwg_to_dxf(const char *input_path, const char *output_path) {
    if (!input_path || !output_path) {
        return -1;
    }

    Dwg_Data dwg;
    std::memset(&dwg, 0, sizeof(dwg));

    int rc = dwg_read_file(input_path, &dwg);
    if (rc != 0) {
        return rc;
    }

    rc = dxf_write_file(output_path, &dwg, 0);  // 0 = text DXF, not binary
    dwg_free(&dwg);
    return rc;
}

} // extern "C"
