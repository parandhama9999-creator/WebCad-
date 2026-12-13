/* Synthetic DXF drawings in the style of older AutoCAD releases, shared by the legacy import tests. */
'use strict';

const dxf = (rows) => rows.flat().map(String).join('\n') + '\n';
const rec = (type, ...codes) => [0, type, ...codes];

/* R12 drawing: forward reference, $ block names, attributes */
const r12 = dxf([
  rec('SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009'), rec('ENDSEC'),
  rec('SECTION', 2, 'BLOCKS'),
  rec('BLOCK', 8, '0', 2, '$MODEL_SPACE', 70, 0, 10, 0, 20, 0), rec('ENDBLK', 8, '0'),
  rec('BLOCK', 8, '0', 67, 1, 2, '$PAPER_SPACE', 70, 0, 10, 0, 20, 0), rec('ENDBLK', 8, '0'),
  rec('BLOCK', 8, '0', 2, 'TITLE', 70, 2, 10, 0, 20, 0),
  rec('LINE', 8, '0', 10, 0, 20, 0, 11, 420, 21, 0),
  rec('INSERT', 8, '0', 2, 'LOGO', 10, 400, 20, 10),                       // LOGO is defined further down
  rec('ATTDEF', 8, '0', 10, 10, 20, 10, 40, 5, 1, '', 3, 'Title?', 2, 'TITLE', 70, 0),
  rec('ATTDEF', 8, '0', 10, 10, 20, 20, 40, 3, 1, '', 3, 'Number?', 2, 'DWGNO', 70, 0),
  rec('ENDBLK', 8, '0'),
  rec('BLOCK', 8, '0', 2, 'LOGO', 70, 0, 10, 0, 20, 0),
  rec('CIRCLE', 8, '0', 10, 0, 20, 0, 40, 5),
  rec('INSERT', 8, '0', 2, 'MISSING', 10, 0, 20, 0),                       // never defined: kept verbatim
  rec('ENDBLK', 8, '0'),
  rec('ENDSEC'),
  rec('SECTION', 2, 'ENTITIES'),
  rec('INSERT', 8, '0', 67, 1, 66, 1, 2, 'TITLE', 10, 0, 20, 0),
  rec('ATTRIB', 8, '0', 67, 1, 10, 50, 20, 15, 40, 7, 1, 'MY PART', 2, 'TITLE', 70, 0, 72, 1, 11, 50, 21, 15),   // moved, larger, centred
  rec('ATTRIB', 8, '0', 67, 1, 10, 10, 20, 20, 40, 3, 1, 'D-001', 2, 'DWGNO', 70, 1),                             // hidden
  rec('ATTRIB', 8, '0', 67, 1, 10, 10, 20, 30, 40, 2.5, 1, 'REV A', 2, 'REV', 70, 0),                           // no ATTDEF in the block
  rec('SEQEND', 8, '0'),
  rec('INSERT', 8, '0', 66, 1, 2, 'TITLE', 10, 100, 20, 50, 41, 2, 42, 2, 50, 90),                              // rotated + scaled in model space
  rec('ATTRIB', 8, '0', 10, 70, 20, 70, 40, 10, 1, 'ROTATED', 2, 'TITLE', 70, 0, 50, 90),
  rec('SEQEND', 8, '0'),
  rec('LINE', 8, '0', 10, 0, 20, 0, 11, 10, 21, 10),
  rec('ENDSEC'), rec('EOF'),
]);

/* AutoCAD 2000+ drawing: named layouts, viewports, xref, LEADER, table in a block */
const r2000 = dxf([
  rec('SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015'), rec('ENDSEC'),
  rec('SECTION', 2, 'TABLES'),
  rec('TABLE', 2, 'BLOCK_RECORD', 5, '1', 70, 6),
  rec('BLOCK_RECORD', 5, '1F', 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, '*Model_Space'),
  rec('BLOCK_RECORD', 5, '1B', 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, '*Paper_Space'),
  rec('BLOCK_RECORD', 5, '50', 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, '*Paper_Space0'),
  rec('BLOCK_RECORD', 5, '60', 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, 'FRAME'),
  rec('BLOCK_RECORD', 5, '70', 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, 'SITE'),
  rec('BLOCK_RECORD', 5, '80', 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, '*T1'),
  rec('ENDTAB'),
  rec('ENDSEC'),
  rec('SECTION', 2, 'BLOCKS'),
  rec('BLOCK', 5, '20', 330, '1F', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockBegin', 2, '*Model_Space', 70, 0, 10, 0, 20, 0), rec('ENDBLK', 5, '21', 330, '1F', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockEnd'),
  rec('BLOCK', 5, '1C', 330, '1B', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbBlockBegin', 2, '*Paper_Space', 70, 0, 10, 0, 20, 0), rec('ENDBLK', 5, '1D', 330, '1B', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbBlockEnd'),
  rec('BLOCK', 5, '51', 330, '50', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbBlockBegin', 2, '*Paper_Space0', 70, 0, 10, 0, 20, 0),
  rec('VIEWPORT', 5, '52', 330, '50', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbViewport', 10, 148.5, 20, 105, 30, 0, 40, 297, 41, 210, 68, 0, 69, 0, 12, 148.5, 22, 105, 45, 210),   // the sheet
  rec('VIEWPORT', 5, '53', 330, '50', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbViewport', 10, 100, 20, 100, 30, 0, 40, 100, 41, 80, 68, 0, 69, 0, 12, 50, 22, 40, 45, 160),
  rec('LINE', 5, '54', 330, '50', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbLine', 10, 0, 20, 0, 30, 0, 11, 297, 21, 0, 31, 0),
  rec('ACAD_TABLE', 5, '55', 330, '50', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbBlockReference', 2, '*T1', 10, 200, 20, 20, 30, 0),
  rec('ENDBLK', 5, '56', 330, '50', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbBlockEnd'),
  rec('BLOCK', 5, '61', 330, '60', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockBegin', 2, 'FRAME', 70, 0, 10, 0, 20, 0),
  rec('LINE', 5, '62', 330, '60', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLine', 10, 0, 20, 0, 30, 0, 11, 10, 21, 0, 31, 0),
  rec('ACAD_TABLE', 5, '63', 330, '60', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockReference', 2, '*T1', 10, 5, 20, 5, 30, 0),
  rec('ENDBLK', 5, '64', 330, '60', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockEnd'),
  rec('BLOCK', 5, '71', 330, '70', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockBegin', 2, 'SITE', 70, 4, 10, 0, 20, 0, 1, 'C:\\Projects\\site.dwg'),
  rec('ENDBLK', 5, '72', 330, '70', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockEnd'),
  rec('BLOCK', 5, '81', 330, '80', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockBegin', 2, '*T1', 70, 1, 10, 0, 20, 0),
  rec('LINE', 5, '82', 330, '80', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLine', 10, 0, 20, 0, 30, 0, 11, 30, 21, 0, 31, 0),
  rec('ENDBLK', 5, '83', 330, '80', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockEnd'),
  rec('ENDSEC'),
  rec('SECTION', 2, 'ENTITIES'),
  rec('VIEWPORT', 5, '90', 330, '1B', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbViewport', 10, 210, 20, 148.5, 30, 0, 40, 420, 41, 297, 68, 1, 69, 1, 12, 210, 22, 148.5, 45, 297),
  rec('VIEWPORT', 5, '91', 330, '1B', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbViewport', 10, 200, 20, 150, 30, 0, 40, 300, 41, 200, 68, 2, 69, 2, 12, 0, 22, 0, 45, 100),
  rec('INSERT', 5, '92', 330, '1B', 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbBlockReference', 2, 'FRAME', 10, 0, 20, 0, 30, 0),
  rec('INSERT', 5, '93', 330, '1F', 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockReference', 2, 'SITE', 10, 0, 20, 0, 30, 0),
  rec('LEADER', 5, '94', 330, '1F', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLeader', 3, 'Standard', 71, 1, 72, 0, 73, 3, 76, 3, 10, 0, 20, 0, 30, 0, 10, 20, 20, 10, 30, 0, 10, 30, 20, 10, 30, 0),
  rec('LINE', 5, '95', 330, '1F', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLine', 10, 0, 20, 0, 30, 0, 11, 100, 21, 100, 31, 0),
  rec('ENDSEC'),
  rec('SECTION', 2, 'OBJECTS'),
  rec('DICTIONARY', 5, 'C', 330, 0, 100, 'AcDbDictionary', 3, 'ACAD_LAYOUT', 350, '1A'),
  rec('DICTIONARY', 5, '1A', 330, 'C', 100, 'AcDbDictionary', 3, 'Model', 350, 'A0', 3, 'A1 Sheet', 350, 'A1', 3, 'Detail', 350, 'A2'),
  rec('LAYOUT', 5, 'A0', 330, '1A', 100, 'AcDbPlotSettings', 1, '', 100, 'AcDbLayout', 1, 'Model', 70, 1, 71, 0, 330, '1F'),
  rec('LAYOUT', 5, 'A1', 330, '1A', 100, 'AcDbPlotSettings', 1, 'Page setup', 100, 'AcDbLayout', 1, 'A1 Sheet', 70, 1, 71, 2, 330, '1B'),
  rec('LAYOUT', 5, 'A2', 330, '1A', 100, 'AcDbPlotSettings', 1, '', 100, 'AcDbLayout', 1, 'Detail', 70, 1, 71, 1, 330, '50'),
  rec('ENDSEC'), rec('EOF'),
]);
module.exports = { r12, r2000 };
