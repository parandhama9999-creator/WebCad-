// SPDX-License-Identifier: GPL-3.0-or-later
/* WebCAD minimal LibreDWG wrapper — webcad/vendor/libredwg/src/webcad_wrapper.cpp
 *
 * This is a NEW minimal wrapper implementation, written to replace an unrecorded
 * original C++ wrapper that was never committed to this repository.
 *
 * It provides dwg_write_dxf(input_path, output_path), matching the call contract
 * used by webcad/js/dwg.js:
 *
 *   const rc = m.dwg_write_dxf('/in.dwg', '/out.dxf');
 *
 * where both arguments are Emscripten FS paths (strings), and the return value
 * is an integer status code (0 = success, non-zero = error).
 *
 * Internally it calls LibreDWG's public API:
 *   dwg_read_file(input_path, &dwg)     // read DWG from FS path
 *   dxf_write_file(output_path, &dwg, 0) // write text DXF to FS path
 *   dwg_free(&dwg)                       // release the Dwg_Data structure
 *
 * No embind bindings are needed because dwg.js calls the function directly
 * through the Module object (extern "C" + EXPORTED_FUNCTIONS).
 */

#include <dwg.h>
#include <cstring>

extern "C" {

int dwg_write_dxf(const char *input_path, const char *output_path) {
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
