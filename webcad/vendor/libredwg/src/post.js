// SPDX-License-Identifier: GPL-3.0-or-later
/* WebCAD JS glue — webcad/vendor/libredwg/src/post.js
 *
 * Exposes the C function webcad_dwg_to_dxf (exported as _webcad_dwg_to_dxf)
 * to JavaScript under the name dwg_write_dxf, matching the call contract used
 * by webcad/js/dwg.js:
 *
 *   const rc = m.dwg_write_dxf('/in.dwg', '/out.dxf');
 *
 * This runs after the Emscripten runtime has initialized.
 */

Module['dwg_write_dxf'] = Module.cwrap('webcad_dwg_to_dxf', 'number', ['string', 'string']);
