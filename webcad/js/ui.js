/* Cadora — icon set and ribbon builder */
'use strict';

const UI = (() => {
  /* 20x20 icons. Classes: a = accent stroke, fa = accent fill, y = yellow stroke, fy = yellow fill, r = red stroke, g = green stroke */
  const I = {
    xline: '<path d="M1 15L19 5"/><circle class="fa" cx="10" cy="10" r="1.6"/>',
    ray: '<path d="M4 16L19 4"/><circle class="fa" cx="4" cy="16" r="1.8"/>',
    mline: '<path d="M2 7h11v11M2 11h7v7"/>',
    wipeout: '<path d="M2 10h16" class="a"/><rect class="fa" x="6" y="5" width="8" height="10" style="fill:#2b323c"/><rect x="6" y="5" width="8" height="10"/>',
    gradient: '<defs><linearGradient id="icg" x1="0" x2="1"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect x="3" y="4" width="14" height="12" fill="url(#icg)"/>',
    region: '<path class="fa" d="M3 4h14v12H3z" style="fill-opacity:.25"/><path d="M3 4h14v12H3z"/><circle cx="10" cy="10" r="3"/>',
    aidraw: '<path d="M3 3h9v7H3z"/><path d="M5 8l2-2.5 1.5 1.5 1-1 1 1.2" stroke-width="1"/><path d="M14.5 10.5l4 2v4.5l-4 2-4-2v-4.5zM10.5 12.5l4 2 4-2M14.5 14.5V19"/><path d="M16.5 2.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" stroke-width="1"/>',
    anim3d: '<rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M8 7.5l5 2.5-5 2.5z" fill="currentColor" stroke="none"/><path d="M4 19h12M7 17.5v3M13 17.5v3" stroke-width="1.2"/>',
    ocrtxt: '<path d="M3 4h11v14H3z"/><path d="M5.5 8h6M8.5 8v7" stroke-width="1.2"/><path d="M13 13l3.5 3.5M18 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" stroke-width="1"/>',
    traceimg: '<path d="M3 4h9v9H3z"/><path d="M4.5 11l2.5-3 2 2 1.2-1.4 1.8 2.4" stroke-width="1"/><circle cx="16" cy="15" r="4.2"/><path d="M8.5 15.5v4h5M14.6 15h2.8M16 13.6v2.8" stroke-width="1"/>',
    dcheck: '<path d="M4 2h8l3 3v5M4 2v15h5"/><path d="M6.5 7h5M6.5 7l1.2-1M6.5 7l1.2 1M11.5 7l-1.2-1M11.5 7l-1.2 1"/><path class="a" d="M10.5 14.5l2.3 2.5L18 11.5"/>',
    pdf3d: '<path d="M4 2h6l3 3v4M4 2v15h4"/><path d="M10 2v3h3"/><path d="M14.5 10.5l4 2v4.5l-4 2-4-2v-4.5zM10.5 12.5l4 2 4-2M14.5 14.5V19"/>',
    pdfimp: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><text x="6.2" y="15" font-size="5" font-family="Arial" stroke="none" fill="currentColor">PDF</text>',
    section: '<path d="M4 6l6-3 6 3v8l-6 3-6-3z"/><path class="r" d="M2 11h16"/><path class="a" d="M4 11l6 3 6-3"/>',
    bparam: '<rect x="3" y="7" width="10" height="8"/><path class="a" d="M3 4h14M15 2.5L17 4l-2 1.5"/><rect class="fa" x="15.5" y="9.5" width="3" height="3"/>',
    point: '<path d="M6 6l8 8M14 6l-8 8"/><circle class="fa" cx="10" cy="10" r="1.4"/>',
    divide: '<path d="M2 14h16"/><path class="a" d="M6.5 11.5l3 3M9.5 11.5l-3 3M13.5 11.5l3 3M16.5 11.5l-3 3"/>',
    measurept: '<path d="M2 14h16"/><path class="a" d="M5 12v4M10 12v4M15 12v4"/><path d="M5 6h10M5 4.5v3M15 4.5v3"/>',
    findtext: '<circle cx="8.5" cy="8.5" r="5"/><path d="M12.2 12.2L17 17"/><path class="a" d="M6.5 7h4M8.5 7v4"/>',
    dimquick: '<path d="M3 15V7M10 15V7M17 15V7M3 10h14"/><path class="a" d="M5 8.8L3 10l2 1.2M8 8.8L10 10 8 11.2M12 8.8L10 10l2 1.2M15 8.8l2 1.2-2 1.2"/>',
    dimspace: '<path d="M3 5h14M3 10h14M3 15h14"/><path class="a" d="M17.5 5v10"/>',
    tolerance: '<rect x="2" y="6" width="16" height="8"/><path d="M7 6v8M13 6v8"/><circle class="a" cx="4.5" cy="10" r="1.6"/>',
    dimjog: '<circle cx="8" cy="11" r="6"/><path class="a" d="M8 11l3-2-1.5-1.5 3-2.5"/>',
    revcloud: '<path d="M4 13a2.2 2.2 0 012-3.6 2.6 2.6 0 014.4-1.6 2.4 2.4 0 014 .9 2 2 0 011.6 3.6 2.2 2.2 0 01-2.6 2.2H6.2A2.2 2.2 0 014 13z"/>',
    centermark: '<circle cx="10" cy="10" r="6"/><path class="a" d="M1.5 10h5M8.5 10h3M13.5 10h5M10 1.5v5M10 8.5v3M10 13.5v5"/>',
    centerline: '<path d="M3 5h14M3 15h14"/><path class="a" d="M1 10h6M9 10h2M13 10h6"/>',
    gchor: '<path d="M3 13h14"/><text x="10" y="9" font-size="7" font-weight="700" text-anchor="middle" stroke="none" fill="currentColor">H</text>',
    gcver: '<path d="M7 3v14"/><text x="13" y="12.5" font-size="7" font-weight="700" text-anchor="middle" stroke="none" fill="currentColor">V</text>',
    gcpar: '<path d="M4 15L12 3M9 17l8-12"/>',
    gcperp: '<path d="M4 16h13M8 16V3"/><path class="a" d="M8 12h4v4"/>',
    gccoin: '<path d="M3 15l7-5M10 10l7 5"/><rect class="fa" x="8.3" y="8.3" width="3.4" height="3.4"/>',
    gccoll: '<path d="M2 16l6-4M11 10l7-4"/>',
    gccon: '<circle cx="10" cy="10" r="7"/><circle class="a" cx="10" cy="10" r="3.5"/>',
    gctan: '<circle cx="10" cy="11" r="5"/><path class="a" d="M2 6h16"/>',
    gceq: '<path d="M3 6h14M3 14h14"/><path class="a" d="M8 10h4"/>',
    gcsym: '<path class="a" d="M10 2v16"/><path d="M3 7l4 3-4 3M17 7l-4 3 4 3"/>',
    gcfix: '<rect x="5" y="9" width="10" height="8" rx="1"/><path class="a" d="M7 9V6.5a3 3 0 016 0V9"/>',
    autoc: '<path d="M3 16h14M5 16V5"/><path class="y" d="M12 3l1.2 2.6 2.8.4-2 2 .5 2.8-2.5-1.4-2.5 1.4.5-2.8-2-2 2.8-.4z"/>',
    dclin: '<path d="M3 15V6M17 15V6M3 9h14"/><path class="a" d="M5.5 7.5L3 9l2.5 1.5M14.5 7.5L17 9l-2.5 1.5"/><rect class="fy" x="8" y="12" width="4" height="4"/>',
    dcali: '<path d="M3 16L15 4"/><path class="a" d="M6 17l12-12"/><rect class="fy" x="2" y="5" width="4" height="4"/>',
    dcang: '<path d="M3 17h14M3 17L14 5"/><path class="a" d="M11 17a8 8 0 00-2-5.5"/>',
    dcrad: '<circle cx="9" cy="11" r="6"/><path class="a" d="M9 11l4.3-4.2"/>',
    dcdia: '<circle cx="10" cy="10" r="7"/><path class="a" d="M5 15L15 5"/>',
    params: '<text x="10" y="13.5" font-size="9" font-style="italic" font-weight="700" text-anchor="middle" stroke="none" fill="currentColor">fx</text>',
    delcon: '<path d="M4 15h12M7 15V5"/><path class="r" d="M11 4l6 6M17 4l-6 6"/>',
    cbar: '<rect x="3" y="7" width="6" height="6"/><rect x="11" y="7" width="6" height="6"/>',
    bedit: '<rect x="3" y="3" width="14" height="14" rx="1"/><path class="y" d="M7 13l1-3 5-5 2 2-5 5z"/>',
    line:'<path d="M3 17L17 3"/><rect class="fa" x="1.3" y="15.3" width="3.4" height="3.4"/><rect class="fa" x="15.3" y="1.3" width="3.4" height="3.4"/>',
    pline: '<path d="M2.5 16.5l4.5-10 5 7 5.5-10"/><circle class="fa" cx="7" cy="6.5" r="1.5"/><circle class="fa" cx="12" cy="13.5" r="1.5"/>',
    circle: '<circle cx="10" cy="10" r="7.5"/><path class="a" d="M10 10l5.3-5.3"/><circle class="fa" cx="10" cy="10" r="1.4"/>',
    circle2p: '<circle cx="10" cy="10" r="7.5"/><path class="a" d="M2.5 10h15"/><circle class="fa" cx="2.5" cy="10" r="1.5"/><circle class="fa" cx="17.5" cy="10" r="1.5"/>',
    circle3p: '<circle cx="10" cy="10" r="7.5"/><circle class="fa" cx="2.6" cy="11" r="1.5"/><circle class="fa" cx="12" cy="2.8" r="1.5"/><circle class="fa" cx="15" cy="15.6" r="1.5"/>',
    circlettr: '<circle cx="10" cy="9" r="5.5"/><path class="a" d="M1.5 17.5h17M1.5 17.5L11 1.5"/><path d="M10 9l4 -3.6"/>',
    circlettt: '<circle cx="10" cy="11.4" r="4.4"/><path class="a" d="M10 1.2L1.2 17.8h17.6z"/>',
    circled: '<circle cx="10" cy="10" r="7.5"/><path class="a" d="M4.7 15.3L15.3 4.7"/><circle class="fa" cx="10" cy="10" r="1.4"/>',
    arc: '<path d="M3 16A8.5 8.5 0 0117 16"/><circle class="fa" cx="3" cy="16" r="1.5"/><circle class="fa" cx="17" cy="16" r="1.5"/><circle class="fa" cx="10" cy="5.3" r="1.5"/>',
    arccse: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="10" cy="15" r="1.5"/><path class="a" d="M10 15L3 15M10 15l7 0" stroke-dasharray="1.5 1.5"/>',
    arcsep: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="3" cy="15" r="1.5"/><circle class="fa" cx="17" cy="15" r="1.5"/><path class="a" d="M14 5v5M11.5 7.5h5"/>',
    arcsce: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="3" cy="15" r="1.5"/><circle class="fa" cx="10" cy="15" r="1.5"/><path class="a" d="M3 15h7" stroke-dasharray="1.5 1.5"/>',
    arcsca: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="3" cy="15" r="1.5"/><path class="a" d="M3 15h7l3.5-6M13 15A3 3 0 0011.5 12.4"/>',
    arcscl: '<path d="M4 13A7 7 0 0116 13"/><circle class="fa" cx="4" cy="13" r="1.5"/><circle class="fa" cx="16" cy="13" r="1.5"/><path class="a" d="M4 17h12M4 15.5v3M16 15.5v3"/>',
    arcsea: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="3" cy="15" r="1.5"/><circle class="fa" cx="17" cy="15" r="1.5"/><path class="a" d="M7 15.5L10 12l3 3.5" stroke-dasharray="1.5 1"/>',
    arcsed: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="17" cy="15" r="1.5"/><path class="a" d="M3 16V4M1.2 6.5L3 4l1.8 2.5"/>',
    arcser: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="3" cy="15" r="1.5"/><circle class="fa" cx="17" cy="15" r="1.5"/><path class="a" d="M10 15l4.9-5"/>',
    arccsa: '<path d="M3 15A7 7 0 0117 15"/><circle class="fa" cx="10" cy="15" r="1.5"/><path class="a" d="M3 15h7l3.5-6M13 15A3 3 0 0011.5 12.4"/>',
    arccsl: '<path d="M4 13A7 7 0 0116 13"/><circle class="fa" cx="10" cy="16" r="1.5"/><path class="a" d="M4 13h12" stroke-dasharray="1.5 1.5"/>',
    arccont: '<path class="a" d="M1.5 16H7"/><path d="M7 16A5 5 0 0117 16"/><circle class="fa" cx="7" cy="16" r="1.5"/>',
    rect: '<rect x="2.5" y="5" width="15" height="10"/><rect class="fa" x="1" y="13.5" width="3" height="3"/><rect class="fa" x="16" y="3.5" width="3" height="3"/>',
    polygon: '<path d="M10 2.5l7 5-2.7 8.5H5.7L3 7.5z"/><circle class="fa" cx="10" cy="10" r="1.3"/>',
    polygoni: '<path d="M6 3.1h8l4 6.9-4 6.9H6L2 10z"/><circle class="a" cx="10" cy="10" r="8" stroke-dasharray="1.5 1.5"/>',
    polygonc: '<path d="M5.4 2h9.2L19 10l-4.4 8H5.4L1 10z"/><circle class="a" cx="10" cy="10" r="7.6" stroke-dasharray="1.5 1.5"/>',
    ellipse: '<ellipse cx="10" cy="10" rx="8" ry="5"/><path class="a" d="M2 10h16" stroke-dasharray="1.5 1.5"/>',
    text: '<path d="M4 4.5h12M10 4.5v12M7 16.5h6"/><path class="a" d="M4 4.5v2.2M16 4.5v2.2"/>',
    move: '<path d="M10 2v16M2 10h16"/><path class="a" d="M10 2l-2.6 2.6M10 2l2.6 2.6M10 18l-2.6-2.6M10 18l2.6-2.6M2 10l2.6-2.6M2 10l2.6 2.6M18 10l-2.6-2.6M18 10l-2.6 2.6"/>',
    copy: '<rect x="2.5" y="2.5" width="10" height="10"/><rect class="a" x="7.5" y="7.5" width="10" height="10"/>',
    stretch: '<path d="M2.5 15.5v-11h6"/><path class="a" d="M8.5 4.5l9 3.5v7.5h-15"/><rect class="fa" x="7" y="3" width="3" height="3"/>',
    rotate: '<path d="M16 10a6 6 0 11-2-4.5"/><path class="a" d="M14.6 1.8v4h-4"/><circle class="fa" cx="10" cy="10" r="1.3"/>',
    mirror: '<path d="M10 1.5v17" stroke-dasharray="2 1.6"/><path d="M8 5L2.5 15H8z"/><path class="a" d="M12 5l5.5 10H12z"/>',
    scale: '<rect x="2.5" y="10.5" width="7" height="7"/><path class="a" d="M2.5 10.5V2.5h15v15h-8" stroke-dasharray="2 1.5"/><path class="a" d="M9.5 10.5l6-6M12 4.5h3.5V8"/>',
    trim: '<path d="M10 2v16"/><path d="M2 10h8"/><path class="r" d="M11.5 10h6.5" stroke-dasharray="1.8 1.6"/><path class="r" d="M13 7.5l3 5M16 7.5l-3 5"/>',
    extend: '<path d="M17 2v16"/><path d="M2 10h7"/><path class="a" d="M9 10h8" stroke-dasharray="1.8 1.6"/><path class="a" d="M13.5 7.5L17 10l-3.5 2.5"/>',
    fillet: '<path d="M3 2.5v7"/><path d="M10 17h7.5"/><path class="a" d="M3 9.5a7.5 7.5 0 007.5 7.5"/>',
    chamfer: '<path d="M3 2.5v8"/><path d="M9.5 17h8"/><path class="a" d="M3 10.5L9.5 17"/>',
    array: '<rect x="2" y="2" width="4" height="4"/><rect class="a" x="8" y="2" width="4" height="4"/><rect class="a" x="14" y="2" width="4" height="4"/><rect class="a" x="2" y="8" width="4" height="4"/><rect class="a" x="8" y="8" width="4" height="4"/><rect class="a" x="14" y="8" width="4" height="4"/><rect class="a" x="2" y="14" width="4" height="4"/><rect class="a" x="8" y="14" width="4" height="4"/><rect class="a" x="14" y="14" width="4" height="4"/>',
    arraypolar: '<circle cx="10" cy="10" r="1.2" class="fa"/><rect x="8.3" y="1.5" width="3.4" height="3.4"/><rect class="a" x="15.1" y="8.3" width="3.4" height="3.4"/><rect class="a" x="8.3" y="15.1" width="3.4" height="3.4"/><rect class="a" x="1.5" y="8.3" width="3.4" height="3.4"/><path d="M14 4.5l1.5 1.5M4.5 14L6 15.5M14 15.5l1.5-1.5M4.5 6L6 4.5" opacity=".6"/>',
    explode: '<path d="M10 2v4M10 14v4M2 10h4M14 10h4"/><path class="a" d="M4.5 4.5l2.5 2.5M13 13l2.5 2.5M15.5 4.5L13 7M7 13l-2.5 2.5"/>',
    erase: '<path d="M8.5 17.5h9"/><path d="M3.5 12.5l7.2-7.2a1.6 1.6 0 012.2 0l2.8 2.8a1.6 1.6 0 010 2.2L10 16H6z"/><path class="a" d="M7.3 8.7l4.2 4.2"/>',
    offset: '<path d="M2.5 16A7.5 7.5 0 0117.5 16"/><path class="a" d="M6 16a4 4 0 018 0"/>',
    dimlinear: '<path d="M3 3.5v11M17 3.5v11M3 11.5h14"/><path class="fa" d="M3 11.5l3-1.6v3.2zM17 11.5l-3-1.6v3.2z"/><path class="a" d="M7.5 8h5"/>',
    dimaligned: '<path d="M2.5 13l9.5-9.5M8 18.5l9.5-9.5"/><path d="M4.5 15l9.5-9.5" class="a"/><path class="fa" d="M4.5 15l1.2-3 1.8 1.8zM14 5.5l-1.2 3-1.8-1.8z"/>',
    dim: '<path d="M3 3.5v11M17 3.5v11M3 11.5h14"/><path class="fa" d="M3 11.5l3-1.6v3.2zM17 11.5l-3-1.6v3.2z"/><path class="y" d="M7 7.5h6"/>',
    dist: '<rect x="1.5" y="7" width="17" height="6" rx="1"/><path class="a" d="M5 7v3M8 7v2M11 7v3M14 7v2"/>',
    area: '<path class="fa" opacity=".35" d="M3 16l3-12 11 4-4 8z"/><path d="M3 16l3-12 11 4-4 8z"/>',
    measure: '<path d="M2.5 17.5L17.5 2.5"/><path class="a" d="M5 15l1.5 1.5M8 12l2 2M11 9l1.5 1.5M14 6l2 2"/>',
    idpoint: '<path d="M10 2v5M10 13v5M2 10h5M13 10h5"/><circle class="fa" cx="10" cy="10" r="1.8"/>',
    layers: '<path d="M10 3l8 4-8 4-8-4z" class="a"/><path d="M2 10.5l8 4 8-4"/><path d="M2 14l8 4 8-4"/>',
    layoff: '<path d="M10 4l7 3.5-7 3.5-7-3.5z"/><path d="M3 11.5l7 3.5 7-3.5"/><path class="r" d="M3 17L17 3"/>',
    layiso: '<path d="M10 3l7 3.5-7 3.5-7-3.5z" class="a"/><path d="M3 11l7 3.5 7-3.5" opacity=".35"/><path d="M3 14.5l7 3.5 7-3.5" opacity=".35"/>',
    layon: '<path d="M10 3l7 3.5-7 3.5-7-3.5z"/><path d="M3 11l7 3.5 7-3.5"/><circle class="fy" cx="15.5" cy="15" r="3"/>',
    laymcur: '<path d="M10 3l7 3.5-7 3.5-7-3.5z"/><path d="M3 11l7 3.5 7-3.5"/><path class="g" d="M11.5 16l2 2 4.5-4.5"/>',
    laylck: '<path d="M9 3l6.5 3.2L9 9.5 2.5 6.2z"/><path d="M2.5 10l6.5 3.2"/><rect class="y" x="11.5" y="13" width="6.5" height="5" rx=".8"/><path class="y" d="M13 13v-1.6a1.75 1.75 0 013.5 0V13"/>',
    layulk: '<path d="M9 3l6.5 3.2L9 9.5 2.5 6.2z"/><path d="M2.5 10l6.5 3.2"/><rect class="g" x="11.5" y="13" width="6.5" height="5" rx=".8"/><path class="g" d="M13 13v-1.6a1.75 1.75 0 013.4-.6"/>',
    matchprop: '<path d="M12.5 2.5l5 5-6 6-5-5z" class="a"/><path d="M9 11l-5 5a1.4 1.4 0 002 2l5-5"/>',
    paste: '<rect x="3.5" y="3.5" width="11" height="14" rx="1"/><rect x="6.5" y="2" width="5" height="3" rx=".8"/><rect class="a" x="9" y="9" width="8.5" height="9" rx=".8"/>',
    copyclip: '<rect x="3" y="2.5" width="9" height="11" rx="1"/><rect class="a" x="8" y="6.5" width="9" height="11" rx="1"/>',
    cut: '<circle cx="5.5" cy="15" r="2.5"/><circle cx="14.5" cy="15" r="2.5"/><path class="a" d="M7.2 13.2L15 3M12.8 13.2L5 3"/>',
    selectall: '<rect x="2.5" y="2.5" width="15" height="15" stroke-dasharray="2 1.6"/><path class="a" d="M7 7l7.5 3-3 1.5-1.5 3z"/>',
    zoomext: '<path d="M2 7V2h5M13 2h5v5M18 13v5h-5M7 18H2v-5"/><rect class="a" x="6" y="6" width="8" height="8"/>',
    zoomwin: '<circle cx="8" cy="8" r="5.5"/><path d="M12 12l6 6"/><rect class="a" x="5.5" y="5.5" width="5" height="5" stroke-dasharray="1.5 1"/>',
    zoomall: '<rect x="2" y="3" width="16" height="14"/><circle class="a" cx="9" cy="9" r="3.5"/><path class="a" d="M11.6 11.6l3 3"/>',
    zoomprev: '<circle cx="8" cy="8" r="5.5"/><path d="M12 12l6 6"/><path class="a" d="M10.5 8h-5M7.5 5.8L5.3 8l2.2 2.2"/>',
    zoomobj: '<circle cx="8" cy="8" r="5.5"/><path d="M12 12l6 6"/><path class="a" d="M8 5.2l2.5 1.4v2.8L8 10.8 5.5 9.4V6.6z"/>',
    zoomin: '<circle cx="8" cy="8" r="5.5"/><path d="M12 12l6 6"/><path class="a" d="M5.5 8h5M8 5.5v5"/>',
    zoomout: '<circle cx="8" cy="8" r="5.5"/><path d="M12 12l6 6"/><path class="a" d="M5.5 8h5"/>',
    pan: '<path d="M7 10V4.5a1.3 1.3 0 012.6 0V9M9.6 9V3.3a1.3 1.3 0 012.6 0V9M12.2 9V4.5a1.3 1.3 0 012.6 0V12a6 6 0 01-6 6h-.5a5 5 0 01-4-2L2 12.5a1.3 1.3 0 012-1.6L7 13"/>',
    new: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><path class="a" d="M8 12h5M10.5 9.5v5"/>',
    open: '<path d="M2 5h6l2 2h8v10H2z"/><path class="a" d="M2 17l3-7h15l-3 7"/>',
    save: '<path d="M3 3h11l3 3v11H3z"/><path class="a" d="M6 3v5h7V3"/><path d="M6 17v-5h8v5"/>',
    saveas: '<path d="M3 3h11l3 3v4"/><path d="M3 3v14h6"/><path class="a" d="M6 3v5h7V3"/><path class="y" d="M11 17l1-3 5-5 2 2-5 5z"/>',
    undo: '<path class="a" d="M7 4L3 8l4 4"/><path d="M3 8h9a5 5 0 010 10H8"/>',
    redo: '<path class="a" d="M13 4l4 4-4 4"/><path d="M17 8H8a5 5 0 000 10h4"/>',
    plot: '<path d="M5 7V2.5h10V7"/><rect x="2" y="7" width="16" height="7" rx="1"/><path class="a" d="M5 12h10v5.5H5z"/>',
    dxf: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><text x="10.5" y="15.2" font-size="5.6" font-weight="700" text-anchor="middle" stroke="none" class="tfa">DXF</text>',
    svg: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><text x="10.5" y="15.2" font-size="5.6" font-weight="700" text-anchor="middle" stroke="none" class="tfa">SVG</text>',
    png: '<rect x="2" y="4" width="16" height="12" rx="1"/><path class="a" d="M2 14l5-5 4 4 2-2 5 5"/><circle cx="14" cy="8" r="1.5"/>',
    import: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><path class="a" d="M1 11h8M6.5 8.5L9 11l-2.5 2.5"/>',
    help: '<circle cx="10" cy="10" r="8"/><path class="a" d="M7.5 7.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5"/><circle class="fa" cx="10" cy="14.8" r=".8"/>',
    search: '<circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5l5 5"/>',
    gear: '<circle cx="10" cy="10" r="2.6"/><path d="M10 1.8v2.4M10 15.8v2.4M1.8 10h2.4M15.8 10h2.4M4.2 4.2l1.7 1.7M14.1 14.1l1.7 1.7M4.2 15.8l1.7-1.7M14.1 5.9l1.7-1.7"/><circle cx="10" cy="10" r="5.6"/>',
    grid: '<path d="M2 6.5h16M2 13.5h16M6.5 2v16M13.5 2v16"/><rect x="2" y="2" width="16" height="16"/>',
    snap: '<circle class="fa" cx="4" cy="4" r="1.1"/><circle class="fa" cx="10" cy="4" r="1.1"/><circle class="fa" cx="16" cy="4" r="1.1"/><circle class="fa" cx="4" cy="10" r="1.1"/><circle class="fa" cx="10" cy="10" r="1.1"/><circle class="fa" cx="16" cy="10" r="1.1"/><circle class="fa" cx="4" cy="16" r="1.1"/><circle class="fa" cx="10" cy="16" r="1.1"/><circle class="fa" cx="16" cy="16" r="1.1"/>',
    ortho: '<path d="M4 3v13h13"/><rect class="a" x="4" y="12" width="4" height="4"/>',
    polar: '<path d="M3 17h15"/><path d="M3 17L16 4" stroke-dasharray="2 1.6"/><path class="a" d="M9 17a6 6 0 00-1.8-4.2"/>',
    osnap: '<rect x="5" y="5" width="10" height="10"/><path class="a" d="M10 1.5v5M10 13.5v5M1.5 10h5M13.5 10h5"/>',
    lwt: '<path d="M2 4.5h16" stroke-width="1"/><path d="M2 10h16" stroke-width="2.4"/><path d="M2 15.5h16" stroke-width="3.8"/>',
    dyn: '<path d="M3 3l5.5 13 1.8-5.2L15.5 9z"/><rect class="a" x="11" y="13" width="7.5" height="4.5" rx=".8"/>',
    ucs: '<path class="r" d="M4 16h12M13.5 13.5L16 16l-2.5 2.5"/><path class="g" d="M4 16V4M1.5 6.5L4 4l2.5 2.5"/>',
    props: '<rect x="3" y="2.5" width="14" height="15" rx="1"/><path class="a" d="M6 6.5h8M6 10h8M6 13.5h5"/>',
    cmdline: '<rect x="2" y="4" width="16" height="12" rx="1"/><path class="a" d="M5 8l2.5 2L5 12M9 12.5h5"/>',
    clean: '<path d="M2 7V2h5M13 2h5v5M18 13v5h-5M7 18H2v-5"/><path class="a" d="M6 6l3 3M14 6l-3 3M6 14l3-3M14 14l-3-3"/>',
    navbar: '<rect x="12" y="2" width="6" height="16" rx="1.5"/><path class="a" d="M15 5v2M15 9v2M15 13v2"/><path d="M2 10h7"/>',
    viewcube: '<path d="M10 2l7 4v8l-7 4-7-4V6z"/><path class="a" d="M3 6l7 4 7-4M10 10v8"/>',
    purge: '<path d="M4 6h12M8 6V3.5h4V6M5.5 6l1 11h7l1-11"/><path class="a" d="M8.5 9.5l3 4M11.5 9.5l-3 4"/>',
    units: '<path d="M2 14h16M4 14v-3M7 14v-2M10 14v-3M13 14v-2M16 14v-3"/><text x="10" y="8" font-size="6" text-anchor="middle" stroke="none" class="tfa">0.00</text>',
    ltype: '<path d="M2 5h16"/><path class="a" d="M2 10h16" stroke-dasharray="3.5 2"/><path d="M2 15h16" stroke-dasharray="6 1.6 1.6 1.6"/>',
    close: '<path d="M5 5l10 10M15 5L5 15"/>',
    chevdown: '<path d="M5 8l5 5 5-5"/>',
    chevup: '<path d="M5 12l5-5 5 5"/>',
    wrench: '<path d="M12.5 2.5a4.5 4.5 0 00-4.2 6.1L2.8 14.1a1.8 1.8 0 002.6 2.6l5.5-5.5a4.5 4.5 0 006.1-4.2l-2.7 2.7-2.6-.5-.5-2.6z"/>',
    hatch: '<rect x="2.5" y="2.5" width="15" height="15"/><path class="a" d="M2.5 9.5l7-7M2.5 15.5l13-13M6.5 17.5l11-11M12.5 17.5l5-5"/>',
    mtext: '<path d="M3 3.5h14"/><path class="a" d="M3 7.5h14M3 11.5h14M3 15.5h9"/><path d="M3 3.5v2M17 3.5v2"/>',
    dimangular: '<path d="M3 17L17 17M3 17L13 4"/><path class="a" d="M12 17a9 9 0 00-3.2-6.9"/><path class="fa" d="M12 17l-1.6-2.6 3 .2zM8.8 10.1l2.9.9-2.2 1.9z"/>',
    dimradius: '<circle cx="9" cy="11" r="7"/><path class="a" d="M9 11l6-6 3 0"/><path class="fa" d="M14 6l-2.8.9 1.9 1.9z"/>',
    dimdiameter: '<circle cx="10" cy="10" r="7"/><path class="a" d="M5 15L15 5"/><path class="fa" d="M15 5l-1 2.8-1.8-1.8zM5 15l1-2.8 1.8 1.8z"/>',
    leader: '<path class="a" d="M3 16L10 7h7"/><path class="fa" d="M3 16l1.2-3.4 2 1.7z"/><path d="M11 4h7M11 10h5"/>',
    break: '<path d="M2 10h5.5M12.5 10H18"/><path class="r" d="M8.5 7l3 6"/><rect class="fa" x="6" y="8.5" width="3" height="3"/><rect class="fa" x="11" y="8.5" width="3" height="3"/>',
    breakat: '<path d="M2 10h7M11 10h7"/><path class="r" d="M10 5v10"/><circle class="fa" cx="10" cy="10" r="1.6"/>',
    join: '<path d="M2 14l6-6"/><path d="M12 8h6"/><path class="a" d="M8 8h4"/><circle class="fa" cx="8" cy="8" r="1.4"/><circle class="fa" cx="12" cy="8" r="1.4"/>',
    blockins: '<rect x="2.5" y="6.5" width="11" height="11"/><path class="a" d="M10 2h8v8"/><path class="a" d="M18 2l-8 8"/><circle cx="8" cy="12" r="2.5"/>',
    blockcre: '<rect x="2.5" y="2.5" width="15" height="15" stroke-dasharray="2 1.5"/><rect class="a" x="6" y="6" width="5" height="5"/><circle cx="12" cy="12" r="2.5"/>',
    pdf: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><text x="10.5" y="15.2" font-size="5.6" font-weight="700" text-anchor="middle" stroke="none" class="tfr">PDF</text>',
    spline: '<path d="M2 15c3-10 6-10 8-5s5 5 8-5"/><circle class="fa" cx="2" cy="15" r="1.4"/><circle class="fa" cx="10" cy="10" r="1.4"/><circle class="fa" cx="18" cy="10" r="1.4"/>',
    lengthen: '<path d="M2 10h11"/><path class="a" d="M13 10h5M15.5 7.5L18 10l-2.5 2.5"/><path d="M2 7v6"/>',
    align: '<rect x="2.5" y="10.5" width="6" height="6" transform="rotate(-20 5.5 13.5)"/><rect class="a" x="11.5" y="3.5" width="6" height="6"/><path d="M6 10l6-3" stroke-dasharray="1.5 1.5"/>',
    pedit: '<path d="M2 16l5-9 4 5 6-8"/><path class="y" d="M12 18l1-3 5-5 2 2-5 5z"/>',
    tofront: '<rect x="2.5" y="2.5" width="9" height="9"/><rect class="a" x="8.5" y="8.5" width="9" height="9" fill="#3b4452"/>',
    toback: '<rect class="a" x="8.5" y="8.5" width="9" height="9"/><rect x="2.5" y="2.5" width="9" height="9" fill="#3b4452"/>',
    table: '<rect x="2" y="3" width="16" height="14"/><path class="a" d="M2 7h16M2 11h16M2 14h16M8 7v10M13 7v10"/>',
    dimbase: '<path d="M3 3v14M10 9v8M17 6v11"/><path class="a" d="M3 15h7M3 12h14"/>',
    dimcont: '<path d="M3 5v12M10 5v12M17 5v12"/><path class="a" d="M3 9h14"/>',
    dimord: '<path d="M3 17h14M3 17V3"/><path class="a" d="M8 17V6M13 17V9"/><text x="8" y="5" font-size="4" text-anchor="middle" stroke="none" class="tfa">20</text>',
    dimarcl: '<path d="M3 16a9 9 0 0114 0"/><path class="a" d="M1 12a11 11 0 0118 0"/><path class="a" d="M7 6.5a3 3 0 016 0"/>',
    snap_tt: '<path d="M4 10h12M10 4v12" stroke-dasharray="1.8 1.5"/><rect class="a" x="7.5" y="7.5" width="5" height="5"/>',
    snap_from: '<path d="M4 15v-9h9" stroke-dasharray="2 1.5"/><rect class="a" x="11.5" y="4.5" width="4" height="4"/>',
    snap_end: '<path d="M3 16L15 4"/><rect class="a" x="13" y="2" width="4.5" height="4.5"/>',
    snap_mid: '<path d="M3 16L17 4"/><path class="a" d="M10 7.2l3 5.2H7z"/>',
    snap_int: '<path class="a" d="M4 4l12 12M16 4L4 16"/>',
    snap_appint: '<path class="a" d="M4 4l12 12M16 4L4 16"/><rect x="7.5" y="7.5" width="5" height="5"/>',
    snap_ext: '<path d="M2 10h6"/><path class="a" d="M9 10h9" stroke-dasharray="2.2 1.8"/>',
    snap_cen: '<circle cx="10" cy="10" r="6.5"/><circle class="fa" cx="10" cy="10" r="1.6"/>',
    snap_gcen: '<rect x="3.5" y="3.5" width="13" height="13"/><rect class="a" x="8" y="8" width="4" height="4"/>',
    snap_quad: '<circle cx="10" cy="10" r="6"/><path class="a" d="M10 2l2.2 2.2-2.2 2.2-2.2-2.2zM10 13.6l2.2 2.2-2.2 2.2-2.2-2.2zM2 10l2.2-2.2 2.2 2.2-2.2 2.2zM13.6 10l2.2-2.2 2.2 2.2-2.2 2.2z"/>',
    snap_tan: '<circle cx="9.5" cy="11" r="5.5"/><path class="a" d="M3 5.5h14"/>',
    snap_per: '<path d="M3 15.5h14M10 15.5V4"/><path class="a" d="M10 11h4.5v4.5"/>',
    snap_par: '<path class="a" d="M4 16L12 4M9 16L17 4"/>',
    snap_nod: '<circle class="a" cx="10" cy="10" r="3.5"/><path d="M5 5l10 10M15 5L5 15"/>',
    snap_ins: '<rect x="2.5" y="7.5" width="7.5" height="7.5"/><rect class="a" x="9.5" y="4.5" width="7.5" height="7.5"/>',
    snap_nea: '<path class="a" d="M5 4h10l-10 12h10z"/>',
    snap_none: '<path d="M5.5 16V9.5a4.5 4.5 0 019 0V16"/><path class="a" d="M5.5 13v3M14.5 13v3"/><path class="r" d="M12.5 3.5l4.5 4.5M17 3.5l-4.5 4.5"/>',
    snap_set: '<path d="M5.5 16V9.5a4.5 4.5 0 019 0V16"/><path class="a" d="M5.5 13v3M14.5 13v3"/><circle class="y" cx="15" cy="6" r="2.2"/>',
    attdef: '<rect x="2" y="5" width="16" height="10" rx="1"/><path class="a" d="M5 12l2-5 2 5M5.7 10.5h2.6"/><path d="M11 8h5M11 11h4"/>',
    attedit: '<rect x="2" y="5" width="16" height="10" rx="1"/><path d="M5 9h6M5 12h4"/><path class="y" d="M12 17l1-3 5-5 2 2-5 5z"/>',
    titleblk: '<rect x="2" y="3" width="16" height="14"/><rect x="3.5" y="4.5" width="13" height="11"/><path class="a" d="M9 15.5v-4h7.5M9 13.5h7.5M12.5 11.5v4"/>',
    image: '<rect x="2" y="4" width="16" height="12" rx="1"/><path class="a" d="M2 14l5-5 4 4 2-2 5 5"/><circle class="fy" cx="14" cy="8" r="1.6"/>',
    xref: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><path class="a" d="M7.5 9l5 6M12.5 9l-5 6"/>',
    layoutnew: '<rect x="2" y="4" width="13" height="11"/><rect class="a" x="4" y="6" width="6" height="5"/><path class="g" d="M16 12v6M13 15h6"/>',
    pagesetup: '<rect x="4" y="2" width="12" height="16"/><path class="a" d="M7 6h6M7 9h6M7 12h3"/><circle cx="14" cy="15" r="2.5" class="y"/>',
    views4: '<rect x="2" y="2.5" width="16" height="15" rx="1"/><path d="M10 2.5v15M2 10h16"/><path class="a" d="M14 4.2l2.4 1.2v2L14 8.6l-2.4-1.2v-2z"/>',
    mview: '<rect x="2" y="3" width="16" height="14"/><rect class="a" x="4.5" y="5.5" width="11" height="9"/><path d="M6 12l3-3 2 2 3-3" opacity=".7"/>',
    mspace: '<rect x="2" y="3" width="16" height="14"/><rect class="a" x="4.5" y="5.5" width="11" height="9" stroke-width="2.2"/>',
    publish: '<rect x="5" y="2" width="11" height="13"/><rect x="3" y="4" width="11" height="13" fill="#3b4452"/><path class="a" d="M6 9h5M6 12h5"/><text x="8.5" y="7.2" font-size="3.6" font-weight="700" text-anchor="middle" stroke="none" class="tfr">PDF</text>',
    qselect: '<path d="M3 4h14l-5 6v5l-4 2v-7z"/><path class="a" d="M13 14l2 2 3-4"/>',
    overkill: '<path d="M3 7h14M3 10h14" opacity=".6"/><path class="r" d="M6 13l8 4M14 13l-8 4"/>',
    textstyle: '<path d="M3 4h10M8 4v12M6 16h4"/><path class="a" d="M13 11l2.5-6 2.5 6M13.8 9.2h3.4"/>',
    dimstyle: '<path d="M3 4v9M17 4v9M3 10h14"/><path class="fa" d="M3 10l3-1.5v3zM17 10l-3-1.5v3z"/><path class="y" d="M11 18l1-3 5-5 2 2-5 5z"/>',
    arraypath: '<path d="M2 16c4-12 12-12 16 0" stroke-dasharray="2 1.6"/><rect class="a" x="1" y="13" width="3" height="3"/><rect class="a" x="8.5" y="5" width="3" height="3"/><rect class="a" x="16" y="13" width="3" height="3"/>',
    fbolt: '<path d="M2 6h4v8H2zM6 8h12v4H6z"/><path class="a" d="M10 8v4M12 8v4M14 8v4M16 8v4"/>',
    fshcs: '<rect x="2" y="5.5" width="5" height="9" rx="1"/><path d="M7 8h11v4H7z"/><path class="a" d="M3 8.5h2l1 1.5-1 1.5H3"/>',
    fcsk: '<path d="M2 4l4 4v4l-4 4z"/><path d="M6 8h12v4H6z"/><path class="a" d="M10 8v4M13 8v4M16 8v4"/>',
    fnut: '<path d="M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5z"/><circle class="a" cx="10" cy="10" r="3"/>',
    fwasher: '<circle cx="10" cy="10" r="7"/><circle class="a" cx="10" cy="10" r="3"/>',
    frivet: '<path d="M6 4a3 6 0 00-3 6 3 6 0 003 6z"/><path d="M6 7h9v6H6z"/><path class="a" d="M1 10h18"/>',
    fdie: '<path d="M3 3h5v14H3zM12 3h5v14h-5z"/><path class="a" d="M12 6l5 5M12 10l5 5M12 3l5 4"/>',
    fpunch: '<path d="M5 2h10v4h-2v12H7V6H5z"/><path class="a" d="M8 15h4v3H8z"/>',
    fext: '<path d="M3 3h4v6l2 2v6H3zM17 3h-4v6l-2 2v6h6z"/><path class="a" d="M10 1v18"/>',
    fpin: '<path d="M6 2h8v3h-2v13H8V5H6z"/><path class="a" d="M10 1v18"/>',
    fauto: '<path d="M1 20h22M3 20V7h2v13M9 20v-8H7.5V8h5v4H11v8M16 20v-9h-2.5V7h8v4H19v9"/><path class="a" d="M2 3h16M16 1l2.5 2L16 5"/>',
    fupset: '<path d="M2 18V6h3v12M8 18V9h3v9M14 18v-6h5v6"/><path class="a" d="M2 4h3M8 7h3M14 10h5"/>',
    fstudio: '<rect x="3" y="2" width="14" height="4" rx="1"/><path d="M5 18v-5h10v5M2 18h16"/><path class="a" d="M7 9h6l1.5 4h-9z"/><path class="a" d="M10 6v3"/>',
    flib: '<rect x="2" y="3" width="7" height="6" rx="1"/><rect x="11" y="3" width="7" height="6" rx="1"/><rect x="2" y="11" width="7" height="6" rx="1"/><path class="a" d="M14.5 11v6M11.5 14h6"/>',
    m3box: '<path d="M4 7l6-3 6 3v7l-6 3-6-3z"/><path class="a" d="M4 7l6 3 6-3M10 10v7"/>',
    m3cyl: '<ellipse cx="10" cy="5" rx="6" ry="2.2"/><path d="M4 5v10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V5"/><path class="a" d="M4 15c0-1.2 2.7-2.2 6-2.2s6 1 6 2.2" opacity=".5"/>',
    m3cone: '<path d="M10 3L4 15M10 3l6 12"/><ellipse class="a" cx="10" cy="15" rx="6" ry="2.2"/>',
    m3sphere: '<circle cx="10" cy="10" r="7"/><ellipse class="a" cx="10" cy="10" rx="7" ry="2.5"/>',
    m3pyr: '<path d="M10 3L3 15l7 2 7-2z"/><path class="a" d="M10 3v14"/>',
    m3wedge: '<path d="M3 15h14L3 6z"/><path class="a" d="M3 6l4-2 10 9"/>',
    m3torus: '<ellipse cx="10" cy="10" rx="7.5" ry="4"/><ellipse class="a" cx="10" cy="10" rx="3" ry="1.4"/>',
    m3ext: '<path d="M4 14h8l4-3H8z"/><path class="a" d="M4 14V7l4-3h8v7M12 14V7M4 7h8l4-3"/>',
    m3rev: '<path d="M10 3v14"/><path class="a" d="M10 5c4 0 6 2 6 5s-2 5-6 5"/><path d="M15 13l1 2 2-1"/>',
    m3sweep: '<path d="M3 15c3-8 9-8 14-2"/><circle class="a" cx="4" cy="14" r="2"/><circle class="a" cx="16" cy="12" r="2"/>',
    m3helix: '<path d="M5 16c5 1 10 0 10-2s-10-1-10-3 10-2 10-4-10-1-10-3"/>',
    m3uni: '<circle cx="8" cy="10" r="5"/><circle cx="12" cy="10" r="5"/><path class="a" d="M10 6v8"/>',
    m3sub: '<circle cx="8" cy="10" r="5"/><circle class="a" cx="12" cy="10" r="5" stroke-dasharray="2 1.5"/>',
    m3int: '<circle cx="8" cy="10" r="5" opacity=".5"/><circle cx="12" cy="10" r="5" opacity=".5"/><path class="a" d="M10 6.2a5 5 0 010 7.6 5 5 0 010-7.6z"/>',
    m3slice: '<path d="M4 7l6-3 6 3v7l-6 3-6-3z"/><path class="r" d="M2 12l16-6"/>',
    m3sheet: '<rect x="2" y="3" width="16" height="14"/><rect class="a" x="4" y="7" width="5" height="4"/><path d="M4 13.5h5M4 12.7v1.6M9 12.7v1.6"/><path class="a" d="M11 8.5l2.5-1.5 2.5 1.5v3l-2.5 1.5-2.5-1.5zM11 8.5l2.5 1.5 2.5-1.5M13.5 10v3"/>',
    m3flat: '<path d="M4 7l6-3 6 3v4"/><rect class="a" x="8" y="11" width="9" height="6"/>',
    m3mass: '<path d="M6 7h8l2 10H4z"/><circle class="a" cx="10" cy="5" r="2"/>',
    m3stl: '<path d="M4 7l6-3 6 3v7l-6 3-6-3z"/><path class="a" d="M7 12h6M10 9v6"/>',
    v3top: '<rect x="4" y="4" width="12" height="12"/><path class="a" d="M10 7v6M7 10h6"/>',
    v3side: '<rect x="4" y="6" width="12" height="8"/><path class="a" d="M4 14h12"/>',
    v3iso: '<path d="M4 7l6-3 6 3v7l-6 3-6-3z"/><path class="a" d="M10 10l6-3M10 10L4 7M10 10v7"/>',
    v3orbit: '<circle cx="10" cy="10" r="3"/><path class="a" d="M3 10a7 3 0 0014 0M3 10a7 3 0 0114 0"/>',
    vsconc: '<circle cx="10" cy="10" r="7" fill="#e8d9b0" opacity=".6"/><circle cx="10" cy="10" r="7"/>',
    vsshade: '<circle cx="10" cy="10" r="7" fill="#9fb3c8" opacity=".55"/>',
    vsreal: '<circle cx="10" cy="10" r="7" fill="#c8ccd2" opacity=".7"/><circle cx="7.5" cy="7.5" r="1.8" fill="#fff"/>',
    vshidden: '<circle cx="10" cy="10" r="7"/><path d="M5 12h10"/>',
    vswire: '<circle cx="10" cy="10" r="7"/><ellipse class="a" cx="10" cy="10" rx="3" ry="7"/><ellipse class="a" cx="10" cy="10" rx="7" ry="3"/>',
    vsxray: '<circle cx="10" cy="10" r="7" opacity=".5"/><ellipse class="a" cx="10" cy="10" rx="7" ry="3" opacity=".6"/>',
    ai: '<path d="M10 2l1.8 4.6L16.5 8l-4.7 1.6L10 14l-1.8-4.4L3.5 8l4.7-1.4z" class="a"/><path d="M15.5 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" class="y"/>',
    markup: '<rect x="2.5" y="3" width="11" height="14" rx="1"/><path d="M5 7h6M5 10h4"/><path class="r" d="M11 12c1-2 3-2 4 0s3 2 4 0" stroke-width="1.6"/><path class="r" d="M12 15.5h6"/>',
    revcloud: '<path class="r" d="M4 7a2 2 0 013-2 2 2 0 014-.5 2 2 0 013.5 1.5 2 2 0 011.5 3.5 2 2 0 01-1 3.5 2 2 0 01-3 1.5 2 2 0 01-4 0 2 2 0 01-3.5-1.5A2 2 0 013 9.5 2 2 0 014 7z"/>',
    bconvert: '<path d="M2.5 4.5h5v5h-5zM12.5 10.5h5v5h-5z"/><path class="a" d="M8 7h4.5l-1.5-1.5M12 13H7.5L9 14.5"/>',
    breplace: '<rect x="2" y="6" width="7" height="7"/><circle class="a" cx="14.5" cy="9.5" r="3.5"/><path class="y" d="M9.5 16.5l2-2 2 2"/>',
    count: '<rect x="2.5" y="3" width="15" height="14" rx="1"/><text x="10" y="13.5" font-size="8" font-weight="700" text-anchor="middle" stroke="none" class="tfa">12</text>',
    script: '<path d="M5 2h7l4 4v12H5z"/><path class="a" d="M7.5 10l-2 2 2 2M12 10l2 2-2 2"/>',
    record: '<circle cx="10" cy="10" r="7"/><circle class="fr" cx="10" cy="10" r="3.5"/>',
    model: '<rect x="2" y="3" width="16" height="12" rx="1"/><path d="M7 18h6M10 15v3"/>',
    layfrz: '<path d="M10 3l7 3.5-7 3.5-7-3.5z"/><path class="a" d="M14.5 11v7M11.5 12.8l6 3.4M17.5 12.8l-6 3.4"/>',
    laythw: '<path d="M10 3l7 3.5-7 3.5-7-3.5z"/><path d="M3 11l7 3.5 2-1"/><path class="y" d="M15 11c1.5 2 2.3 3.2 2.3 4.4a2.3 2.3 0 01-4.6 0c0-1.2.8-2.4 2.3-4.4z"/>',
    layuniso: '<path d="M10 3l7 3.5-7 3.5-7-3.5z"/><path d="M3 11l7 3.5 7-3.5" opacity=".55"/><path class="a" d="M3 15l7 3.5 7-3.5"/>',
    laymch: '<path d="M10 3l7 3.5-7 3.5-7-3.5z"/><path class="a" d="M3 13h9M9.5 10.5L12 13l-2.5 2.5"/><path d="M14 11l4 2-4 2"/>',
    pcolor: '<circle class="r" cx="7.5" cy="8" r="4.2"/><circle class="g" cx="12.5" cy="8" r="4.2"/><circle class="a" cx="10" cy="12.5" r="4.2"/>',
    plw: '<path d="M3 5h14" stroke-width=".8"/><path d="M3 9.5h14" stroke-width="1.6"/><path d="M3 15h14" stroke-width="3"/>',
    pltype: '<path d="M2 6h16"/><path class="a" d="M2 10h4M8 10h4M14 10h4"/><path d="M2 14h7M11 14h1M14 14h4"/>',
    group: '<rect x="2.5" y="2.5" width="15" height="15" rx="1" stroke-dasharray="2.5 1.5"/><rect class="a" x="5" y="5" width="5" height="5"/><circle class="a" cx="12.5" cy="12.5" r="2.7"/>',
    ungroup: '<rect x="2.5" y="2.5" width="7" height="7" rx="1" stroke-dasharray="2 1.3"/><rect class="a" x="4.5" y="4.5" width="3" height="3"/><circle class="a" cx="14" cy="14" r="3"/><path class="r" d="M11 4l5 5M16 4l-5 5"/>',
    calc: '<rect x="4" y="2" width="12" height="16" rx="1.2"/><rect class="a" x="6" y="4" width="8" height="3.5"/><path d="M7 10.5h.1M10 10.5h.1M13 10.5h.1M7 13.5h.1M10 13.5h.1M13 13.5h.1M7 16h.1M10 16h3" stroke-width="1.8" stroke-linecap="round"/>',
    xclip: '<rect x="2.5" y="4" width="15" height="12"/><rect class="a" x="6" y="7" width="8" height="6" stroke-dasharray="2 1.2"/><path d="M14 2v4M16 4h-4"/>',
    field: '<rect x="2" y="5" width="16" height="10" rx="1"/><path class="a" d="M5 8h2v4M5 8h-.5M11 8v4m0-4h2.5M11 10h2"/><path d="M15.5 8v4"/>',
    textheight: '<path d="M4 15l3.5-10L11 15M5.3 11.5h4.4"/><path class="a" d="M15 3v14M13 5l2-2 2 2M13 15l2 2 2-2"/>',
    diminspect: '<rect x="2" y="6.5" width="16" height="7" rx="3.5"/><path class="a" d="M7 6.5v7M13 6.5v7"/>',
    dimreassoc: '<path d="M3 15V5M17 15V5M3 8h14"/><path class="a" d="M7 13a3 3 0 006 0"/><path class="a" d="M12 11l1 2 2-1"/>',
    launch: '<path d="M6 6l8 8M14 9v5H9"/>',
    /* discipline commands (cadora-disciplines.js) */
    eladder: '<path d="M4 2v16M16 2v16"/><path class="a" d="M4 6h12M4 10h12M4 14h12"/>',
    esym: '<path d="M2 10h5M13 10h5"/><path class="a" d="M7 6v8M13 6v8"/>',
    ewire: '<path d="M2 15h7V5h9"/><circle class="fa" cx="2" cy="15" r="1.3"/><circle class="fa" cx="18" cy="5" r="1.3"/>',
    ewirenum: '<path d="M2 14h16"/><text x="10" y="11" font-size="7" font-weight="700" text-anchor="middle" stroke="none" class="tfa">W1</text>',
    mgearhel: '<circle cx="7" cy="10" r="5"/><path d="M7 3v14"/><path class="a" d="M13 4h5v12h-5zM14 7l3 2M14 10l3 2M14 13l3 2"/>',
    mgearint: '<circle cx="10" cy="10" r="8.5"/><path d="M10 3.5v2.2M10 14.3v2.2M3.5 10h2.2M14.3 10h2.2M5.4 5.4l1.6 1.6M13 13l1.6 1.6M5.4 14.6l1.6-1.6M13 7l1.6-1.6"/><circle class="a" cx="10" cy="10" r="5.6"/>',
    mrack: '<path d="M1.5 15.5h17M1.5 15.5V11h2l1-3h2l1 3h2l1-3h2l1 3h2l1-3h2v7.5"/><path class="a" d="M1.5 9.5h17"/>',
    mgearpair: '<circle cx="6.5" cy="10" r="4.5"/><circle cx="14.5" cy="10" r="3.6"/><path class="a" d="M6.5 10h8"/><circle class="fa" cx="6.5" cy="10" r="1"/><circle class="fa" cx="14.5" cy="10" r="1"/>',
    mbevel: '<path d="M3 6l8-3v14l-8-3z"/><path class="a" d="M11 3l6 3v8l-6 3M1.5 10h17"/>',
    mworm: '<circle cx="10" cy="13" r="5"/><path d="M2 3.5h16v4H2z"/><path class="a" d="M4.5 3.5l2 4M8.5 3.5l2 4M12.5 3.5l2 4"/>',
    msprocket: '<circle cx="10" cy="10" r="6.5"/><circle class="a" cx="10" cy="10" r="2"/><circle class="fa" cx="10" cy="2.4" r="1.2"/><circle class="fa" cx="17.6" cy="10" r="1.2"/><circle class="fa" cx="10" cy="17.6" r="1.2"/><circle class="fa" cx="2.4" cy="10" r="1.2"/>',
    mletters: '<path d="M2 15l7-4 9 3-7 4z"/><path class="a" d="M5.5 11L10 2l4.5 9M7 8h6"/>',
    mlettersin: '<path d="M2.5 2.5h15v15h-15z"/><path class="a" d="M6 14.5l4-9 4 9M7.3 11.5h5.4"/>',
    mthread: '<path d="M7 2h6M7 18h6M7 2v1.5M13 2v1.5M7 16.5V18M13 16.5V18"/><path class="a" d="M6 6.5l8-2.5M6 10l8-2.5M6 13.5l8-2.5M6 17l8-2.5"/>',
    mgear: '<circle cx="10" cy="10" r="5.5"/><path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3M4 4l2 2M14 14l2 2M4 16l2-2M14 6l2-2"/><circle class="a" cx="10" cy="10" r="2"/>',
    mshaft: '<path d="M2 7h5V5h6v2h5v6h-5v2H7v-2H2z"/><path class="a" d="M1 10h18" stroke-dasharray="3 1.5 1 1.5"/>',
    msurf: '<path d="M2 17h16"/><path class="a" d="M5 11l3 6 5-12h5"/><path d="M5 11h4.5"/>',
    mweld: '<path class="a" d="M3 17l6-8"/><path d="M9 9h9"/><path d="M12 9v4l4-4"/>',
    mballoon: '<circle class="a" cx="13" cy="7" r="4.5"/><path d="M9.8 10.2L3 17"/><circle class="fa" cx="3" cy="17" r="1.3"/>',
    cgrid: '<path d="M6 3v14M14 3v14M3 7h14M3 14h14" stroke-dasharray="3 1.5"/><circle class="a" cx="6" cy="2.5" r="1.8"/><circle class="a" cx="14" cy="2.5" r="1.8"/>',
    clevel: '<path class="a" d="M6 9l-2.5-4h5z"/><path d="M3.5 5H17M6 9v8"/>',
    cslope: '<path d="M2 6l16 8"/><path class="a" d="M5 4l9 4.5m0 0l-1.2-2.4M14 8.5l-2.6.4"/>',
    ccoord: '<circle class="fa" cx="4" cy="16" r="1.5"/><path d="M4 16l6-8h8"/><path class="a" d="M10 4h8M10 6.5h6"/>',
    cnorth: '<path d="M10 2l-5 15 5-4 5 4z"/><path class="fa" d="M10 2l-5 15 5-4z"/>',
    cscale: '<rect x="2" y="9" width="16" height="3"/><path class="fa" d="M2 9h4v3H2zM10 9h4v3h-4z"/><path d="M2 14v2M10 14v2M18 14v2"/>',
    cchain: '<path d="M2 15c5 0 7-10 16-10"/><path class="a" d="M5 12.5l1.6 2.6M10 8.3l2 2.2M15 5.6l.8 2.8"/>',
    v3front: '<path d="M10 2l7 4-7 4-7-4z"/><path class="fa" d="M3 6v8l7 4V10z"/><path d="M10 10v8l7-4V6z"/>',
    v3right: '<path d="M10 2l7 4-7 4-7-4z"/><path d="M3 6v8l7 4V10z"/><path class="fa" d="M10 10v8l7-4V6z"/>',
  };

  const svg = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 20 20" aria-hidden="true">${I[name] || I.help}</svg>`;

  /* --------------------------- Ribbon definition --------------------------- */
  const L = (cmd, label, icon, tip) => ({ t: 'L', cmd, label, icon, tip });
  const S = (cmd, label, icon, tip) => ({ t: 'S', cmd, label, icon, tip });
  const X = (cmd, label, icon, tip) => ({ cmd, label, icon, tip });

  const DIMS = [
    X('DIM', 'Smart Dimension', 'dimlinear', 'Auto-detects lines, circles and arcs to place linear, aligned, radius or diameter dimensions.'),
    X('DIMLINEAR', 'Linear', 'dimlinear', 'Creates a horizontal or vertical dimension.'),
    X('DIMALIGNED', 'Aligned', 'dimaligned', 'Creates a dimension aligned with the extension line origins.'),
    X('DIMANGULAR', 'Angular', 'dimangular', 'Measures the angle between two lines or of an arc.'),
    X('DIMRADIUS', 'Radius', 'dimradius', 'Creates a radius dimension for a circle or arc.'),
    X('DIMDIAMETER', 'Diameter', 'dimdiameter', 'Creates a diameter dimension for a circle or arc.'),
  ];
  /* small Linear drop-down, as on the AutoCAD Home and Annotate tabs */
  const DIMSMALL = [
    X('DIMLINEAR', 'Linear', 'dimlinear', 'Creates a horizontal or vertical dimension.'),
    X('DIMALIGNED', 'Aligned', 'dimaligned', 'Creates a dimension aligned with the extension line origins.'),
    X('DIMANGULAR', 'Angular', 'dimangular', 'Measures the angle between two lines or of an arc.'),
    X('DIMARC', 'Arc Length', 'dimarcl', 'Creates an arc length dimension.'),
    X('DIMRADIUS', 'Radius', 'dimradius', 'Creates a radius dimension for a circle or arc.'),
    X('DIMDIAMETER', 'Diameter', 'dimdiameter', 'Creates a diameter dimension for a circle or arc.'),
    X('DIMJOGGED', 'Jogged', 'dimjog', 'Creates a jogged radius dimension for large arcs.'),
    X('DIMORDINATE', 'Ordinate', 'dimord', 'Creates X/Y ordinate dimensions from the origin.'),
  ];
  /* a Layers panel row: four icon buttons, then one labelled button */
  const LROW = (icons, last) => '<div class="rb-row">' + icons.map((x) => { const [c, i, n, t] = x.split(':'); return `<button class="rb-ib" data-cmd="${c}" data-tip="${t}" data-name="${n}">${svg(i)}</button>`; }).join('') + buildItem(last) + '</div>';
  const RIBBON = [
    { tab: 'Home', panels: [
      { name: 'Draw', items: [
        L('LINE', 'Line', 'line', 'Creates straight line segments.'),
        L('PLINE', 'Polyline', 'pline', 'Creates a 2D polyline made of connected straight segments.'),
        { t: 'L', label: 'Circle', split: [
          X('CIRCLE', 'Center, Radius', 'circle', 'Creates a circle using a center point and a radius.'),
          X('CIRCLE:D', 'Center, Diameter', 'circled', 'Creates a circle using a center point and a diameter.'),
          X('CIRCLE:2P', '2-Point', 'circle2p', 'Creates a circle using two endpoints of the diameter.'),
          X('CIRCLE:3P', '3-Point', 'circle3p', 'Creates a circle through three points.'),
          X('CIRCLE:TTR', 'Tan, Tan, Radius', 'circlettr', 'Creates a circle with a given radius, tangent to two lines, circles or arcs.'),
          X('CIRCLE:TTT', 'Tan, Tan, Tan', 'circlettt', 'Creates a circle tangent to three lines, circles or arcs.'),
        ] },
        { t: 'L', label: 'Arc', split: [
          X('ARC', '3-Point', 'arc', 'Creates an arc using three points.'),
          X('ARC:SE', 'Start, End, Point', 'arcsep', 'Creates an arc from a start point and an end point; it bends through the point you pick, following the cursor.'),
          X('ARC:SCE', 'Start, Center, End', 'arcsce', 'Creates an arc from a start point, a center and an end point (counter-clockwise).'),
          X('ARC:SCA', 'Start, Center, Angle', 'arcsca', 'Creates an arc from a start point, a center and an included angle.'),
          X('ARC:SCL', 'Start, Center, Length', 'arcscl', 'Creates an arc from a start point, a center and a chord length.'),
          X('ARC:SEA', 'Start, End, Angle', 'arcsea', 'Creates an arc from a start point, an end point and an included angle.'),
          X('ARC:SED', 'Start, End, Direction', 'arcsed', 'Creates an arc from a start point, an end point and the tangent direction at the start point.'),
          X('ARC:SER', 'Start, End, Radius', 'arcser', 'Creates an arc from a start point, an end point and a radius.'),
          X('ARC:CSE', 'Center, Start, End', 'arccse', 'Creates an arc from a center, a start point and an end point.'),
          X('ARC:CSA', 'Center, Start, Angle', 'arccsa', 'Creates an arc from a center, a start point and an included angle.'),
          X('ARC:CSL', 'Center, Start, Length', 'arccsl', 'Creates an arc from a center, a start point and a chord length.'),
          X('ARC:CONT', 'Continue', 'arccont', 'Creates an arc tangent to the last line or arc drawn, starting at its end.'),
        ] },
        { t: 'col', items: [
          { t: 'S', label: 'Rectangle', split: [X('RECTANG', 'Rectangle', 'rect', 'Creates a rectangular polyline.'), X('POLYGON', 'Polygon', 'polygon', 'Creates an equilateral closed polyline.'), X('POLYGON:I', 'Polygon, Inscribed (across corners)', 'polygoni', 'Regular polygon whose corners touch a circle: its size is measured across corners.'), X('POLYGON:C', 'Polygon, Circumscribed (across flats)', 'polygonc', 'Regular polygon whose sides touch a circle: its size is measured across flats (e.g. a hex nut).'), X('DONUT', 'Donut', 'circle', 'Creates a filled ring or disc.')] },
          { t: 'S', label: 'Ellipse', split: [X('ELLIPSE', 'Ellipse', 'ellipse', 'Creates an ellipse.'), X('BOUNDARY', 'Boundary', 'hatch', 'Creates a closed polyline from an area enclosed by objects.'), X('REGION', 'Region', 'region', 'Converts closed objects into regions (UNION/SUBTRACT/INTERSECT and EXTRUDE work on them).')] },
          { t: 'S', label: 'Hatch', split: [X('HATCH', 'Hatch', 'hatch', 'Fills an enclosed area with a hatch pattern or solid fill. Pick inside a closed area.'), X('GRADIENT', 'Gradient', 'gradient', 'Fills an enclosed area with a two-colour gradient (linear or radial).'), X('HATCHEDIT', 'Edit Hatch', 'hatch', 'Changes the pattern, scale, angle or gradient of a hatch. (Or double-click a hatch.)')] },
        ] },
        { t: 'col', items: [
          { t: 'S', label: 'Spline', split: [X('SPLINE', 'Spline', 'spline', 'Creates a smooth curve through fit points.'), X('PEDIT', 'Edit Polyline', 'pedit', 'Close, open, join, curve or reverse polylines; convert lines and arcs.'), X('SPLINEDIT', 'Edit Spline', 'spline', 'Close/open a spline, add, move or delete fit points, reverse it or turn it into a polyline. (Or double-click a spline.)')] },
          { t: 'S', label: 'Construction Line', split: [X('XLINE', 'Construction Line', 'xline', 'Creates an infinite construction line (Hor/Ver/Ang/Bisect/Offset).'), X('RAY', 'Ray', 'ray', 'Creates a line that starts at a point and goes to infinity.'), X('MLINE', 'Multiline', 'mline', 'Draws parallel double lines (walls) with mitred corners. Scale sets the width.'), X('WIPEOUT', 'Wipeout', 'wipeout', 'Creates a polygon that hides the objects beneath it.')] },
          { t: 'S', label: 'Point', split: [X('POINT', 'Multiple Points', 'point', 'Creates point objects.'), X('DIVIDE', 'Divide', 'divide', 'Places points or blocks dividing an object into equal parts.'), X('MEASURE', 'Measure', 'measurept', 'Places points or blocks at measured intervals along an object.')] },
        ] },
      ], drawer: [
        X('SPLINE', 'Spline', 'spline', 'Creates a smooth curve through fit points.'),
        X('SPLINEDIT', 'Edit Spline', 'spline', 'Close/open a spline, add, move or delete fit points.'),
        X('XLINE', 'Construction Line', 'xline', 'Creates an infinite construction line.'),
        X('RAY', 'Ray', 'ray', 'Creates a line that starts at a point and goes to infinity.'),
        X('POINT', 'Multiple Points', 'point', 'Creates point objects.'),
        X('DIVIDE', 'Divide', 'divide', 'Places points dividing an object into equal parts.'),
        X('MEASURE', 'Measure', 'measurept', 'Places points at measured intervals along an object.'),
        X('REGION', 'Region', 'region', 'Converts closed objects into 2D regions.'),
        X('WIPEOUT', 'Wipeout', 'wipeout', 'Creates a polygon that hides objects beneath it.'),
        X('DONUT', 'Donut', 'circle', 'Creates a filled ring or disc.'),
        X('BOUNDARY', 'Boundary', 'hatch', 'Creates a closed polyline from an enclosed area.'),
        X('REVCLOUD', 'Revision Cloud', 'revcloud', 'Draws a revision cloud around geometry.'),
        X('HELIX', 'Helix', 'm3helix', 'Creates a 2D/3D spiral helix.'),
        X('MLINE', 'Multiline', 'mline', 'Draws parallel double lines with mitred corners.'),
      ] },
      { name: 'Modify', items: [
        { t: 'col', items: [S('MOVE', 'Move', 'move', 'Moves objects a specified distance in a specified direction.'), S('COPY', 'Copy', 'copy', 'Copies objects a specified distance in a specified direction.'), S('STRETCH', 'Stretch', 'stretch', 'Stretches objects crossed by a crossing window.')] },
        { t: 'col', items: [S('ROTATE', 'Rotate', 'rotate', 'Rotates objects around a base point.'), S('MIRROR', 'Mirror', 'mirror', 'Creates a mirrored copy of selected objects.'), S('SCALE', 'Scale', 'scale', 'Enlarges or reduces selected objects.')] },
        { t: 'col', items: [
          { t: 'S', label: 'Trim', split: [X('TRIM', 'Trim', 'trim', 'Trims objects to meet the edges of other objects.'), X('EXTEND', 'Extend', 'extend', 'Extends lines to meet the edges of other objects.')] },
          { t: 'S', label: 'Fillet', split: [X('FILLET', 'Fillet', 'fillet', 'Rounds the corner between two lines.'), X('CHAMFER', 'Chamfer', 'chamfer', 'Bevels the corner between two lines.')] },
          { t: 'S', label: 'Array', split: [X('ARRAYRECT', 'Rectangular Array', 'array', 'Distributes copies in rows and columns.'), X('ARRAYPOLAR', 'Polar Array', 'arraypolar', 'Distributes copies evenly around a center point.'), X('ARRAYPATH', 'Path Array', 'arraypath', 'Distributes copies along a path.'), X('ARRAYEDIT', 'Edit Array', 'array', 'Changes the rows, columns, spacing or item count of an associative array. (Or double-click the array.)'), X('ARRAYASSOC', 'Associative On/Off', 'array', 'Chooses whether new arrays are one editable object (associative) or separate copies.')] },
        ] },
        { t: 'col', items: [S('ERASE', 'Erase', 'erase', 'Removes objects from a drawing.'), S('EXPLODE', 'Explode', 'explode', 'Breaks a compound object into its component objects.'), S('OFFSET', 'Offset', 'offset', 'Creates concentric circles, parallel lines, and parallel curves.')] },
        { t: 'col', items: [
          { t: 'S', label: 'Break', split: [X('BREAK', 'Break', 'break', 'Breaks an object between two points.'), X('BREAKATPOINT', 'Break at Point', 'breakat', 'Splits an object into two at a point.'), X('JOIN', 'Join', 'join', 'Joins lines, polylines and arcs end to end into one object.'), X('LENGTHEN', 'Lengthen', 'lengthen', 'Changes the length of lines and arcs (delta, percent, total, dynamic).')] },
          { t: 'S', label: 'Align', split: [X('ALIGN', 'Align', 'align', 'Moves, rotates and optionally scales objects to align them with other objects.'), X('PEDIT', 'Edit Polyline', 'pedit', 'Joins, closes, widens or edits polylines.')] },
          { t: 'S', label: 'Draw Order', split: [X('DRAWORDER:FRONT', 'Bring to Front', 'tofront', 'Brings objects in front of all others.'), X('DRAWORDER:BACK', 'Send to Back', 'toback', 'Sends objects behind all others.')] },
        ] },
      ], drawer: [
        X('LENGTHEN', 'Lengthen', 'lengthen', 'Changes the length of lines and arcs.'),
        X('PEDIT', 'Edit Polyline', 'pedit', 'Joins, closes, widens or edits polylines.'),
        X('HATCHEDIT', 'Edit Hatch', 'hatch', 'Changes hatch pattern, scale, angle or gradient.'),
        X('ARRAYEDIT', 'Edit Array', 'array', 'Edits an associative rectangular/polar/path array.'),
        X('BREAK', 'Break', 'break', 'Breaks an object between two points.'),
        X('BREAKATPOINT', 'Break at Point', 'breakat', 'Splits an object into two at a point.'),
        X('JOIN', 'Join', 'join', 'Joins lines, polylines and arcs end to end.'),
        X('ALIGN', 'Align', 'align', 'Aligns objects with other objects in 2D/3D.'),
        X('REVERSE', 'Reverse', 'lengthen', 'Reverses vertices of lines, polylines and splines.'),
        X('OVERKILL', 'Delete Duplicate Objects', 'overkill', 'Deletes duplicate or overlapping objects.'),
        X('SETBYLAYER', 'Set to ByLayer', 'matchprop', 'Sets colour, linetype and lineweight of the selected objects to ByLayer.'),
        X('DRAWORDER:FRONT', 'Bring to Front', 'tofront', 'Brings objects in front of all others.'),
        X('DRAWORDER:BACK', 'Send to Back', 'toback', 'Sends objects behind all others.'),
      ] },
      { name: 'Annotation', items: [
        { t: 'L', label: 'Text', split: [
          X('MTEXT', 'Multiline Text', 'mtext', 'Creates a paragraph of text that wraps inside a width.'),
          X('TEXT', 'Single Line', 'text', 'Creates single-line text.'),
        ] },
        { t: 'L', label: 'Dimension', split: DIMS },
        { t: 'col', items: [
          { t: 'S', label: 'Linear', split: DIMSMALL },
          { t: 'S', label: 'Leader', split: [X('MLEADER', 'Multileader', 'leader', 'Creates a multileader with landing and multiline text.'), X('LEADER', 'Leader', 'leader', 'Creates a leader line with an arrow and text.')] },
          S('TABLE', 'Table', 'table', 'Creates a table. Double-click a cell to edit it.'),
        ] },
      ], drawer: [
        X('STYLE', 'Text Style', 'textstyle', 'Creates and modifies text styles.'),
        X('DIMSTYLE', 'Dimension Style', 'dimstyle', 'Creates and modifies dimension styles.'),
        X('MLEADERSTYLE', 'Multileader Style', 'leader', 'Creates and modifies multileader styles.'),
        X('TABLESTYLE', 'Table Style', 'table', 'Creates and modifies table styles.'),
        X('DIMCONTINUE', 'Continue', 'dimcont', 'Chains dimensions from the last linear dimension.'),
        X('DIMBASELINE', 'Baseline', 'dimbase', 'Creates dimensions from the same baseline as the last linear dimension.'),
        X('FIND', 'Find Text', 'findtext', 'Finds and replaces text in the drawing.'),
        X('TOLERANCE', 'Tolerance', 'tolerance', 'Creates a geometric tolerance frame (GD&T feature control frame).'),
        X('CENTERMARK', 'Center Mark', 'centermark', 'Adds center marks to circles and arcs.'),
        X('CENTERLINE', 'Centerline', 'centerline', 'Adds centerlines between lines.'),
      ] },
      { name: 'Layers', items: [
        { t: 'L', label: 'Layer\nProperties', split: [
          X('LAYER', 'Layer Properties', 'layers', 'Manages layers and layer properties.'),
          X('LAYERSTATE', 'Layer States', 'layers', 'Saves and restores the on/off, lock, colour and linetype settings of all layers under a name.'),
        ] },
        { t: 'custom', html: '<div class="rb-stack layers-stack"><div id="rbLayerDD" class="dd layer-dd"></div>' +
          LROW(['LAYOFF:layoff:Off:Turns off the layer of a selected object', 'LAYISO:layiso:Isolate:Hides or locks all layers except those of selected objects', 'LAYFRZ:layfrz:Freeze:Freezes the layer of a selected object', 'LAYLCK:laylck:Lock:Locks the layer of a selected object'], S('LAYMCUR', 'Make Current', 'laymcur', 'Makes the layer of a selected object the current layer.')) +
          LROW(['LAYON:layon:Turn All Layers On:Turns on all layers', 'LAYUNISO:layuniso:Unisolate:Restores the layers hidden by Isolate', 'LAYTHW:laythw:Thaw All Layers:Thaws all layers', 'LAYULK:layulk:Unlock:Unlocks the layer of a selected object'], S('LAYMCH', 'Match Layer', 'laymch', 'Moves the selected objects onto the layer of an object you pick.')) +
          '</div>' },
      ], drawer: [
        X('LAYER', 'Layer Properties', 'layers', 'Opens the Layer Properties Manager.'),
        X('LAYERSTATE', 'Layer States', 'layers', 'Manages saved layer states.'),
        X('LAYERP', 'Previous', 'layers', 'Undoes the last change to layer settings.'),
        X('LAYTHW', 'Thaw All', 'laythw', 'Thaws all layers in the drawing.'),
        X('LAYON', 'Turn On All', 'layon', 'Turns on all layers in the drawing.'),
        X('LAYULK', 'Unlock', 'layulk', 'Unlocks the layer of a selected object.'),
        X('LAYMRG', 'Merge', 'layers', 'Merges selected layers into a target layer.'),
        X('LAYDEL', 'Delete', 'overkill', 'Deletes a layer and all objects on it.'),
      ] },
      { name: 'Block', items: [
        L('INSERT', 'Insert', 'blockins', 'Inserts a block into the drawing.'),
        L('BCONVERT', 'Search and\nConvert', 'bconvert', 'Finds every copy of the selected geometry (also rotated) and converts them all to one block.'),
        { t: 'col', items: [S('BLOCK', 'Create', 'blockcre', 'Creates a block definition from selected objects.'), S('BEDIT', 'Edit', 'bedit', 'Opens a block definition in the Block Editor.'), { t: 'S', label: 'Edit Attributes', split: [X('EATTEDIT', 'Edit Attributes', 'attedit', 'Edits the attribute values of a block (or double-click the block).'), X('ATTDEF', 'Define Attributes', 'attdef', 'Creates an attribute definition (an editable field inside a block).')] }] },
      ], drawer: [
        X('BEDIT', 'Block Editor', 'bedit', 'Opens a block definition in the Block Editor.'),
        X('BASE', 'Set Base Point', 'point', 'Sets the insertion base point of the drawing or block.'),
        X('WBLOCK', 'Write Block', 'blockcre', 'Writes objects or a block to a separate DWG/DXF file.'),
        X('INSERTFILE', 'Insert from File', 'blockins', 'Loads a DWG/DXF file as a block and inserts it.'),
        X('ATTDEF', 'Define Attributes', 'attdef', 'Creates an attribute definition.'),
        X('EATTEDIT', 'Edit Attributes', 'attedit', 'Edits block attribute values.'),
        X('TITLEBLOCK', 'Title Block', 'titleblk', 'Inserts an ISO A4–A0 title block sheet.'),
      ] },
      { name: 'Properties', launch: X('PROPERTIES', 'Properties', 'props', 'Shows the Properties palette (Ctrl+1).'), items: [
        L('MATCHPROP', 'Match\nProperties', 'matchprop', 'Copies the properties of one object (colour, layer, linetype, lineweight, text style, dimension style, hatch) to other objects. Pick or window the targets; Settings chooses which properties.'),
        { t: 'custom', html: '<div class="rb-stack props-stack">' +
          `<div class="rb-prow">${svg('pcolor')}<select id="rbColor" class="dd" title="Object Color"></select></div>` +
          `<div class="rb-prow">${svg('plw')}<select id="rbLw" class="dd" title="Lineweight"></select></div>` +
          `<div class="rb-prow">${svg('pltype')}<select id="rbLtype" class="dd" title="Linetype"></select></div></div>` },
      ], drawer: [
        X('PROPERTIES', 'Properties', 'props', 'Shows the Properties palette (Ctrl+1).'),
        X('MATCHPROP', 'Match Properties', 'matchprop', 'Copies object properties to other objects.'),
        X('LINETYPE', 'Linetype Manager', 'ltype', 'Loads and manages linetypes.'),
        X('SETBYLAYER', 'Set to ByLayer', 'matchprop', 'Sets colour, linetype and lineweight of the selected objects to ByLayer.'),
        X('LIST', 'List', 'props', 'Lists detailed geometry and properties of selected objects.'),
      ] },
      { name: 'Groups', items: [
        L('GROUP', 'Group', 'group', 'Groups objects so that they are selected together.'),
        { t: 'col', items: [S('UNGROUP', 'Ungroup', 'ungroup', 'Removes the grouping of the selected group.')] },
      ] },
      { name: 'Utilities', items: [
        { t: 'L', label: 'Measure', split: [X('QUICKMEASURE', 'Quick', 'dist', 'Hover over objects to view live distances, gaps, angles and radii.'), X('DIST', 'Distance', 'dist', 'Measures the distance and angle between two points.'), X('AREA', 'Area', 'area', 'Calculates the area and perimeter of objects or regions.'), X('MASSPROP', 'Mass Properties', 'm3mass', 'Volume, mass, centroid and moments of inertia of 3D solids.'), X('DENSITY', 'Material (Density)', 'm3mass', 'Chooses the material (steel, aluminium…) or a density used by MASSPROP and the Properties palette.')] },
        { t: 'col', items: [S('QSELECT', 'Quick Select', 'qselect', 'Selects objects by type and property.'), S('QUICKCALC', 'QuickCalc', 'calc', 'Opens the calculator.'), S('SELECTALL', 'Select All', 'selectall', 'Selects all objects that are not on locked or turned-off layers.')] },
        { t: 'col', items: [S('ID', 'ID Point', 'idpoint', 'Displays the coordinates of a point.'), S('SELECTSIMILAR', 'Select Similar', 'selectall', 'Selects all objects of the same type and layer as the selected ones.'), S('COUNT', 'Count', 'count', 'Counts block references and selects them.')] },
      ], drawer: [
        X('QUICKMEASURE', 'Quick Measure', 'dist', 'Live hover dimensions and angles.'),
        X('DIST', 'Distance', 'dist', 'Measures distance and angle between two points.'),
        X('AREA', 'Area', 'area', 'Calculates area and perimeter.'),
        X('ID', 'ID Point', 'idpoint', 'Displays UCS coordinates of a specified point.'),
        X('LIST', 'List', 'props', 'Displays properties and coordinates of selected objects.'),
        X('DSETTINGS', 'Drafting Settings', 'gear', 'Opens Drafting Settings (Snap, Grid, Polar, OSNAP).'),
        X('UNITS', 'Units', 'units', 'Sets coordinate and unit display precision.'),
      ] },
      { name: 'Clipboard', items: [
        { t: 'L', label: 'Paste', split: [X('PASTECLIP', 'Paste', 'paste', 'Inserts objects from the clipboard.'), X('PASTEBLOCK', 'Paste as Block', 'paste', 'Pastes the clipboard objects as one block.'), X('PASTEORIG', 'Paste to Original Coordinates', 'paste', 'Pastes the clipboard objects at the coordinates they were copied from.')] },
        { t: 'col', items: [S('CUTCLIP', 'Cut', 'cut', 'Removes selected objects and copies them to the clipboard.'), { t: 'S', label: 'Copy Clip', split: [X('COPYCLIP', 'Copy Clip', 'copyclip', 'Copies selected objects to the clipboard.'), X('COPYBASE', 'Copy with Base Point', 'copyclip', 'Copies selected objects to the clipboard with a base point.')] }] },
      ] },
    ] },
    { tab: 'Insert', panels: [
      { name: 'Block', items: [
        L('INSERT', 'Insert', 'blockins', 'Inserts a block into the drawing.'),
        L('BCONVERT', 'Search and\nConvert', 'bconvert', 'Finds every copy of the selected geometry (also rotated) and converts them all to one block.'),
        { t: 'col', items: [
          S('EATTEDIT', 'Edit Attribute', 'attedit', 'Edits the attribute values of a block.'), S('ATTSYNC', 'Sync Attributes', 'attedit', 'Updates every copy of a block to match its attribute definitions.'),
          S('INSERTFILE', 'Insert from File', 'blockins', 'Loads a DWG/DXF file as a block and inserts it.'),
        ] },
      ] },
      { name: 'Block Definition', items: [
        { t: 'L', label: 'Create\nBlock', split: [X('BLOCK', 'Create Block', 'blockcre', 'Creates a block definition from selected objects.'), X('WBLOCK', 'Write Block', 'blockcre', 'Writes objects or a block to a separate DWG/DXF file.')] },
        L('ATTDEF', 'Define\nAttributes', 'attdef', 'Creates an attribute definition (editable field) for a block.'),
        L('BATTMAN', 'Manage\nAttributes', 'attdef', 'Adds, edits and deletes the attribute definitions of a block.'),
        L('BEDIT', 'Block\nEditor', 'bedit', 'Opens a block definition in the Block Editor.'),
      ], drawer: [
        X('ATTSYNC', 'Synchronize Attributes', 'attedit', 'Updates every copy of a block to match its attribute definitions.'),
        X('BASE', 'Set Base Point', 'point', 'Sets the insertion base point of the drawing or block.'),
        X('TITLEBLOCK', 'Title Block', 'titleblk', 'Inserts an ISO A4–A0 sheet frame with an editable title block.'),
      ] },
      { name: 'Reference', launch: X('XREF', 'External References', 'xref', 'Lists, attaches or detaches external drawing references (XREF).'), items: [
        { t: 'col', items: [S('XATTACH', 'Attach Drawing', 'xref', 'Attaches another DXF/JSON drawing as a reference block.'), S('IMAGEATTACH', 'Attach Image', 'image', 'Attaches a raster image (PNG, JPG…).'), S('PDFUNDERLAY', 'Attach PDF', 'pdfimp', 'Attaches a PDF page as an underlay.')] },
        { t: 'L', label: 'Clip', split: [X('XCLIP', 'Clip Drawing / Block', 'xclip', 'Clips a block or xref insert to a rectangular boundary.'), X('IMAGECLIP', 'Clip Image', 'xclip', 'Clips a raster image to a rectangular boundary.')] },
        { t: 'col', items: [S('XREF', 'External References', 'xref', 'Lists, reloads, detaches and binds attached references.'), S('BINDXREF', 'Bind', 'xref', 'Binds an attached reference into the drawing as a block.')] },
      ] },
      { name: 'Import', items: [
        L('DRAWCHECK', 'Check\nDrawing', 'dcheck', 'Compares the written sizes with the drawn ones, finds sizes that contradict each other or are missing, and puts them right after your yes.'), 
        L('PDFTO3D', 'PDF to\n2D + 3D', 'pdf3d', 'Reads the drawing in a PDF in one click: an editable 2D drawing in real size on layers, and the 3D solid of a turned part, a part with front, top or side views, or a flat part.'),
        L('TRACEIMAGE', 'Trace\nPicture', 'traceimg', 'Turns a scanned or photographed drawing into lines, arcs, circles and dimensions in real size, without the internet: straightens it, sorts it into layers, marks in red what it is not sure of, and offers the 3D part where the views allow it.'),
        L('OCRTEXT', 'Read Text\n(OCR)', 'ocrtxt', 'Reads full printed text, notes and callouts (English, Russian and more) from a scan or PDF page into editable TEXT on layer Text (OCR), using an optional offline Tesseract.js (Apache-2.0) pack.'),
        L('AIDRAWING', 'AI Reads\nDrawing', 'aidraw', 'Sends the picture of a drawing to the AI service you have set up with your own key, after asking you each time, and proposes the 3D part and its 2D sheet. Check every size.'),
        L('PDFIMPORT', 'PDF\nImport', 'pdfimp', 'Imports the lines, curves, fills and text of a PDF page as editable objects (layer PDF_Geometry).'),
        L('TXT2MTXT', 'Combine\nText', 'mtext', 'Joins several single-line texts into one paragraph of multiline text.'),
        { t: 'col', items: [S('OPEN', 'Import DXF / DWG', 'import', 'Opens a DXF, DWG or Cadora drawing file.'), S('MARKUPIMPORT', 'Markup Import', 'markup', 'Imports a scanned marked-up print and places its notes on layer MARKUP.')] },
      ] },
      { name: 'Data', items: [
        L('FIELD', 'Field', 'field', 'Inserts text that updates itself: date, file name, sheet number, area or length of an object…'),
        { t: 'col', items: [S('DATAEXTRACTION', 'Data Extraction', 'table', 'Extracts object and block data to a CSV file.'), S('ATTEXT', 'Attribute Extract', 'attedit', 'Writes block attribute values to a file.'), S('ATTOUT', 'Export Attributes', 'attedit', 'Exports attribute values for editing (ATTIN reads them back).')] },
      ] },
    ] },
    { tab: 'Annotate', panels: [
      { name: 'Text', launch: X('STYLE', 'Text Style', 'textstyle', 'Creates and modifies text styles (font, bold, italic, width factor).'), items: [
        L('MTEXT', 'Multiline\nText', 'mtext', 'Creates a paragraph of text that wraps inside a width.'),
        { t: 'col', items: [S('TEXT', 'Single Line', 'text', 'Creates single-line text.'), S('FIELD', 'Field', 'field', 'Inserts text that updates itself: date, file name, sheet number, area or length of an object…')] },
        { t: 'custom', html: '<div class="rb-stack text-stack">' +
          '<div class="rb-row rb-look">' + [['BOLD', '<b>B</b>', 'Bold'], ['ITALIC', '<i>I</i>', 'Italic'], ['UNDERLINE', '<u>U</u>', 'Underline'], ['OVERLINE', '<span style="text-decoration:overline">O</span>', 'Overline'], ['STRIKETHROUGH', '<s>S</s>', 'Strikethrough']]
            .map(([c, h, n]) => `<button class="rb-ib rb-lk" data-cmd="${c}" data-name="${n}" data-tip="${n} for the selected texts and dimensions, or for the words marked in the text editor.">${h}</button>`).join('') +
          '<button class="rb-ib rb-lk" data-cmd="SYMBOL" data-name="Symbols" data-tip="Symbols for texts: drafting, tolerances, mathematics, Greek, arrows, units and more.">Ω</button></div>' +
          `<div class="rb-prow">${svg('textstyle')}<select id="rbTextStyle" class="dd" title="Text Style"></select></div>` +
          `<div class="rb-prow">${svg('textheight')}<input id="rbTextH" class="dd" type="text" inputmode="decimal" autocomplete="off" title="Text Height"></div></div>` },
      ], drawer: [
        X('TEXT', 'Single Line', 'text', 'Creates single-line text.'),
        X('STYLE', 'Text Style', 'textstyle', 'Creates and modifies text styles.'),
        X('FIND', 'Find and Replace', 'findtext', 'Finds and replaces text in the drawing.'),
        X('SCALETEXT', 'Scale', 'text', 'Changes the height of text objects.'),
        X('JUSTIFYTEXT', 'Justify', 'text', 'Changes text justification without moving the text.'),
        X('TXT2MTXT', 'Combine Text', 'mtext', 'Joins several single-line texts into one paragraph of multiline text.'),
        X('FIELD', 'Field', 'field', 'Inserts text that updates itself.'),
      ] },
      { name: 'Dimensions', launch: X('DIMSTYLE', 'Dimension Style', 'dimstyle', 'Creates and modifies dimension styles (lines, arrows, text, fit, units, tolerances).'), items: [
        { t: 'L', label: 'Dimension', split: DIMS },
        { t: 'custom', html: '<div class="rb-stack dim-stack">' +
          `<div class="rb-prow">${svg('dimstyle')}<select id="rbDimStyle" class="dd" title="Dimension Style"></select></div>` +
          '</div>' },
        { t: 'col', items: [{ t: 'S', label: 'Linear', split: DIMSMALL }, S('DIMRADIUS', 'Radius', 'dimradius', 'Creates a radius dimension.'), S('DIMDIAMETER', 'Diameter', 'dimdiameter', 'Creates a diameter dimension.')] },
        { t: 'col', items: [S('QDIM', 'Quick', 'dimquick', 'Creates a chain of dimensions from selected geometry in one step.'), S('DIMSPACE', 'Adjust Space', 'dimspace', 'Equalizes the spacing between parallel linear dimensions.'), S('DIMBREAK', 'Break', 'dimjog', 'Breaks a dimension line or extension line where it crosses other objects.')] },
        { t: 'col', items: [S('DIMINSPECT', 'Inspect', 'diminspect', 'Adds or removes an inspection label (rate and frame) on a dimension.'), S('DIMREASSOC', 'Reassociate', 'dimreassoc', 'Attaches dimensions to objects so they follow them.'), S('DIMJOGGED', 'Jogged', 'dimjog', 'Radius dimension for large arcs.')] },
        { t: 'col', items: [S('DIMEDIT', 'Oblique / Override', 'dimstyle', 'Overrides, restores or obliques dimension text.'), S('DIMTEDIT', 'Text Angle / Position', 'dimaligned', 'Moves or rotates the text of a dimension.'), S('DATUM', 'Datum', 'tolerance', 'Creates a datum feature symbol (GD&T).')] },
      ], drawer: [
        X('DIMBASELINE', 'Baseline', 'dimbase', 'Creates dimensions from the same baseline as the last linear dimension.'),
        X('DIMCONTINUE', 'Continue', 'dimcont', 'Chains dimensions from the last linear dimension.'),
        X('DIMORDINATE', 'Ordinate', 'dimord', 'Creates X/Y ordinate dimensions from the origin.'),
        X('DIMDATUM', 'Ordinate Datum', 'dimord', 'Sets the datum point (0,0) that ordinate dimensions measure from.'),
        X('DIMARC', 'Arc Length', 'dimarcl', 'Creates an arc length dimension.'),
        X('DIMSTYLE', 'Dimension Style', 'dimstyle', 'Creates and modifies dimension styles.'),
      ] },
      { name: 'Centerlines', items: [L('CENTERMARK', 'Center\nMark', 'centermark', 'Adds a center mark (cross and extension lines) to selected circles and arcs. (CM)'), L('CENTERLINE', 'Centerline', 'centerline', 'Adds a centerline between two selected lines, parallel or not. (CL)')] },
      { name: 'Leaders', launch: X('MLEADERSTYLE', 'Multileader Style', 'leader', 'Creates and changes multileader styles: text height, arrowhead, landing, text frame.'), items: [
        { t: 'L', label: 'Multileader', split: [X('MLEADER', 'Multileader', 'leader', 'Creates a multileader with landing and multiline text.'), X('LEADER', 'Leader', 'leader', 'Creates a leader line with an arrow and text.')] },
        { t: 'col', items: [S('MLEADERSTYLE', 'Multileader Style', 'leader', 'Creates and changes multileader styles.'), S('LEADER', 'Leader', 'leader', 'Creates a leader line with an arrow and text.')] },
      ] },
      { name: 'Tables', launch: X('TABLESTYLE', 'Table Style', 'table', 'Creates and changes table styles: text height, title size, cell alignment.'), items: [
        L('TABLE', 'Table', 'table', 'Creates a table. Double-click a cell to edit it.'),
        { t: 'col', items: [S('TABLESTYLE', 'Table Style', 'table', 'Creates and changes table styles.'), S('DATAEXTRACTION', 'Extract Data', 'table', 'Extracts object and block data to a CSV file.')] },
      ] },
      { name: 'Markup', items: [L('WIPEOUT', 'Wipeout', 'wipeout', 'Creates a polygon that hides objects beneath it.'), { t: 'L', label: 'Revision\nCloud', split: [X('REVCLOUD', 'Revision Cloud', 'revcloud', 'Draws a revision cloud around changes.')] }] },
      { name: 'Annotation Scaling', items: [L('ANNOTATIVE', 'Add Current\nScale', 'cscale', 'Makes text, dimensions, leaders and hatches annotative and follow the current annotation scale.'), { t: 'col', items: [S('CANNOSCALE', 'Current Scale', 'cscale', 'Sets the annotation scale used for annotative objects.'), S('SCALELISTEDIT', 'Scale List', 'cscale', 'Adds, deletes or resets scales in the annotation scale list.')] }] },
    ] },
    { tab: 'View', panels: [
      { name: 'Navigate 2D', items: [
        L('PAN', 'Pan', 'pan', 'Moves the view by dragging.'),
        L('ZE', 'Extents', 'zoomext', 'Zooms to display the maximum extents of all objects.'),
        { t: 'col', items: [S('ZOOM:W', 'Window', 'zoomwin', 'Zooms to an area specified by a rectangular window.'), S('ZI', 'Zoom In', 'zoomin', 'Zooms in.'), S('ZO', 'Zoom Out', 'zoomout', 'Zooms out.')] },
        { t: 'col', items: [S('ZOOM:A', 'All', 'zoomall', 'Zooms to show everything drawn and the drawing limits.'), S('ZOOM:P', 'Previous', 'zoomprev', 'Goes back to the previous view.'), S('ZOOM:O', 'Object', 'zoomobj', 'Zooms to show the selected objects as large as possible.')] },
      ] },
      { name: 'Named Views', launch: X('VIEW', 'View Manager', 'v3top', 'Saves, restores or deletes named views (VIEW).'), items: [
        { t: 'custom', html: '<div class="rb-stack"><select id="rbNamedView" class="dd" title="Named Views"><option value="">Unnamed</option><option value="TOP">Top</option><option value="BOTTOM">Bottom</option><option value="LEFT">Left</option><option value="RIGHT">Right</option><option value="FRONT">Front</option><option value="BACK">Back</option></select></div>' },
        { t: 'col', items: [S('VIEW', 'View Manager', 'v3top', 'Saves, restores or deletes named views.'), S('VIEW:TOP', 'Top', 'v3top', 'Top view.'), S('VIEW:FRONT', 'Front', 'v3front', 'Front view.')] },
        { t: 'col', items: [S('VIEW:RIGHT', 'Right', 'v3right', 'Right view.')] },
      ] },
      { name: 'Coordinates', items: [
        L('UCS', 'UCS', 'ucs', 'Sets a user coordinate system.'),
        { t: 'col', items: [S('UCS:WORLD', 'World', 'ucs', 'Returns to the World coordinate system.'), S('UCS:Z', 'Z Axis Rotate', 'ucs', 'Rotates UCS around Z.'), S('UCS:VIEW', 'View UCS', 'ucs', 'Aligns UCS to the view.')] },
      ] },
      { name: 'Viewport Tools', items: [
        L('UCSICON', 'UCS\nIcon', 'ucs', 'Shows or hides the UCS icon.'),
        L('NAVVCUBE', 'Orient.\nCube', 'viewcube', 'Shows or hides the orientation cube.'),
        L('NAVBAR', 'Navigation\nBar', 'navbar', 'Shows or hides the navigation bar.'),
      ] },
      { name: 'Model Viewports', items: [
        L('VPORTS:4', '4 Views', 'views4', 'Shows Top, Front, Right and 3D together. What is drawn in one shows in all.'),
        L('VPORTS', 'Viewport\nConfiguration', 'mview', 'Chooses how many views the model is shown in.'),
        { t: 'col', items: [S('VPORTS:SINGLE', 'Single', 'mview', 'One large drawing area.'), S('VPORTS:2H', 'Two: Horizontal', 'mview', 'Top above Front.'), S('VPORTS:2V', 'Two: Vertical', 'mview', 'Front beside 3D.')] },
      ] },
      { name: 'Palettes', items: [
        L('PROPERTIES', 'Properties', 'props', 'Shows the Properties palette (Ctrl+1).'),
        L('LAYER', 'Layer\nProperties', 'layers', 'Opens the Layer Properties Manager.'),
        { t: 'col', items: [S('COUNTLIST', 'Count', 'count', 'Opens the Count palette to inspect and step through block references.'), S('ACTIVITYINSIGHTS', 'Activity Insights', 'script', 'Shows drawing revision & command activity history.'), S('COMMANDLINE', 'Command Line', 'cmdline', 'Shows or hides the command line (Ctrl+9).')] },
      ] },
      { name: 'User Interface', items: [
        L('CLEANSCREEN', 'Clean\nScreen', 'clean', 'Maximizes the drawing area (Ctrl+0).'),
        { t: 'col', items: [S('START', 'Start Tab', 'model', 'Opens the Start tab with templates and recent files.'), S('MENUBAR', 'Menu Bar', 'gear', 'Shows or hides the drop-down menu bar.')] },
      ] },
    ] },
    { tab: 'Layout', panels: [
      { name: 'Layout', items: [L('LAYOUT', 'New\nLayout', 'layoutnew', 'Creates a new paper space layout (sheet).'), L('PAGESETUP', 'Page\nSetup', 'pagesetup', 'Sets the paper size and orientation of the current layout.')] },
      { name: 'Create View', items: [L('3DTO2D', '3D to 2D\nDrawing', 'm3sheet', 'Makes a finished drawing sheet of the 3D solids in one click: front, top and side views, a 3D picture, all dimensions, centre lines and title block.'), L('VIEWBASE', 'Base\nView', 'section', 'Creates 2D drawing views (front, top, side, iso) of the 3D solids with hidden lines removed. Place the base view, then move right/left/up/down for projected views.'), { t: 'col', items: [S('VIEWPROJ', 'Projected', 'section', 'Adds projected views from an existing drawing view.'), S('VIEWSECTION', 'Section', 'section', 'Draw a section line across a drawing view and place the hatched section view.'), S('VIEWDETAIL', 'Detail', 'section', 'Circle part of a drawing view and place it enlarged (2:1 by default).')] }, { t: 'col', items: [S('VIEWUPDATE', 'Update', 'section', 'Updates the drawing views after the 3D model changed.')] }] },
      { name: 'Layout Viewports', items: [L('MVIEW', 'Rectangular', 'mview', 'Creates a viewport into model space on the layout.'), L('MSPACE', 'Model\nSpace', 'mspace', 'Works on the model through the viewport (or double-click inside it).'), L('PSPACE', 'Paper\nSpace', 'layoutnew', 'Returns to paper space (or double-click outside the viewport).')] },
      { name: 'Plot & Publish', items: [L('PLOT', 'Plot', 'plot', 'Plots this layout at 1:1 to PDF or a printer.'), L('PUBLISH', 'Publish', 'publish', 'Plots every layout into one multi-sheet PDF.'), L('SHEETSET', 'Sheet Set\nManager', 'layoutnew', 'Manages all sheets of the drawing: numbers, titles, order, new sheets with title block, sheet list table, title blocks filled automatically, publish.')] },
    ] },
    { tab: 'Parametric', panels: [
      { name: 'Geometric', items: [
        L('AUTOCONSTRAIN', 'Auto\nConstrain', 'autoc', 'Applies coincident, horizontal, vertical, perpendicular, concentric and tangent constraints to the selected objects.'),
        { t: 'col', items: [S('GCCOINCIDENT', 'Coincident', 'gccoin', 'Makes two points meet, or puts a point on an object.'), S('GCCOLLINEAR', 'Collinear', 'gccoll', 'Puts two lines on the same infinite line.'), S('GCCONCENTRIC', 'Concentric', 'gccon', 'Gives circles and arcs the same center.')] },
        { t: 'col', items: [S('GCFIX', 'Fix', 'gcfix', 'Locks a point or an object in place.'), S('GCPARALLEL', 'Parallel', 'gcpar', 'Makes two lines parallel.'), S('GCPERPENDICULAR', 'Perpendicular', 'gcperp', 'Makes two lines meet at 90°.')] },
        { t: 'col', items: [S('GCHORIZONTAL', 'Horizontal', 'gchor', 'Makes a line horizontal.'), S('GCVERTICAL', 'Vertical', 'gcver', 'Makes a line vertical.'), S('GCTANGENT', 'Tangent', 'gctan', 'Makes a line or circle touch a circle or arc.')] },
        { t: 'col', items: [S('GCSYMMETRIC', 'Symmetric', 'gcsym', 'Makes two points symmetric about a line.'), S('GCEQUAL', 'Equal', 'gceq', 'Gives two lines the same length or two circles the same radius.'), S('CONSTRAINTBAR', 'Show/Hide', 'cbar', 'Shows or hides the constraint markers.')] },
      ] },
      { name: 'Dimensional', items: [
        L('DCLINEAR', 'Linear', 'dclin', 'Constrains the horizontal or vertical distance between two points. Change the value to drive the geometry.'),
        { t: 'col', items: [S('DCALIGNED', 'Aligned', 'dcali', 'Constrains the distance between two points.'), S('DCANGULAR', 'Angular', 'dcang', 'Constrains the angle between two lines.'), S('DCRADIUS', 'Radius', 'dcrad', 'Constrains the radius of a circle or arc.')] },
        { t: 'col', items: [S('DCDIAMETER', 'Diameter', 'dcdia', 'Constrains the diameter of a circle or arc.'), S('DCDISPLAY', 'Show/Hide', 'cbar', 'Shows or hides the dimensional constraints.')] },
      ] },
      { name: 'Manage', items: [L('PARAMETERS', 'Parameters\nManager', 'params', 'Lists the dimensional constraints and lets you change them with values or expressions (d2 = d1/2). Double-click a constraint value to edit it.'), L('DELCONSTRAINT', 'Delete\nConstraints', 'delcon', 'Removes all constraints from the selected objects.')] },
      { name: 'Block', items: [L('BEDIT', 'Block\nEditor', 'bedit', 'Opens a block definition in the Block Editor. Every reference updates when you save. (Or double-click a block.)'),
        { t: 'col', items: [S('REFEDIT', 'Edit in Place', 'bedit', 'Edits a block reference right where it is in the drawing. REFCLOSE saves or discards.'), S('REFCLOSE', 'Close Ref Edit', 'bedit', 'Saves or discards the in-place block edit.')] },
        { t: 'col', items: [S('BPARAMETER', 'Parameter', 'bparam', 'In the Block Editor: adds a Linear (stretch), Flip or Visibility parameter, making the block dynamic.'), S('DYNPROPS', 'Dynamic Props', 'bparam', 'Changes the parameter values of a dynamic block reference (or drag its grips).'), S('BATTMAN', 'Attrib Manager', 'attedit', 'Block Attribute Manager: add, edit or delete attribute definitions of a block.')] }] },
    ] },
    { tab: '3D Modeling', panels: [
      { name: 'Primitive', items: [
        { t: 'L', label: 'Box', split: [X('BOX', 'Box', 'm3box', 'Creates a 3D solid box.'), X('CYLINDER', 'Cylinder', 'm3cyl', 'Creates a 3D solid cylinder.'), X('CONE', 'Cone', 'm3cone', 'Creates a 3D solid cone or frustum.'), X('SPHERE', 'Sphere', 'm3sphere', 'Creates a 3D solid sphere.'), X('PYRAMID', 'Pyramid', 'm3pyr', 'Creates a 3D solid pyramid.'), X('WEDGE', 'Wedge', 'm3wedge', 'Creates a 3D solid wedge.'), X('TORUS', 'Torus', 'm3torus', 'Creates a donut-shaped 3D solid.')] },
        L('EXTRUDE', 'Extrude', 'm3ext', 'Extrudes closed 2D objects into 3D solids (height, direction, path, taper).'),
        L('PRESSPULL', 'Presspull', 'm3ext', 'Click a closed area, a face of a solid (or a part of it), the wall of a round hole or an open curve, and press or pull it. Ctrl + click keeps the slope of the neighbouring faces.'),
        { t: 'col', items: [S('REVOLVE', 'Revolve', 'm3rev', 'Revolves closed 2D objects and flat faces about an axis; open curves become surfaces.'), S('SWEEP', 'Sweep', 'm3sweep', 'Sweeps closed objects, regions and flat faces along a line, arc, polyline, spline, helix or an edge of a solid; open curves become surfaces. The result is shown before the click.'), S('HELIX', 'Helix', 'm3helix', 'Creates a 3D spiral, e.g. as a path for springs.')] },
        L('THREAD', 'Thread', 'mthread', 'Screw threads after the standard: metric, UNC, UNF, BSW, BSF. In 3D click a rod, a hole or a flat face of a solid; in 2D click a circle, or the start and the end of the thread.'),
        L('EMBOSS', 'Emboss\nLetters', 'mletters', 'Letters that stand on a flat or round face of a solid. Type the letters, click the place, give the height.'), L('ENGRAVE', 'Engrave\nLetters', 'mlettersin', 'Letters cut into a flat or round face of a solid. Type the letters, click the place, give the depth.'),
      ], drawer: [
        X('BOX', 'Box', 'm3box', 'Creates a 3D solid box.'),
        X('CYLINDER', 'Cylinder', 'm3cyl', 'Creates a 3D solid cylinder.'),
        X('CONE', 'Cone', 'm3cone', 'Creates a 3D solid cone or frustum.'),
        X('SPHERE', 'Sphere', 'm3sphere', 'Creates a 3D solid sphere.'),
        X('PYRAMID', 'Pyramid', 'm3pyr', 'Creates a 3D solid pyramid.'),
        X('WEDGE', 'Wedge', 'm3wedge', 'Creates a 3D solid wedge.'),
        X('TORUS', 'Torus', 'm3torus', 'Creates a 3D solid torus.'),
        X('EXTRUDE', 'Extrude', 'm3ext', 'Extrudes closed profiles into solids.'),
        X('PRESSPULL', 'Presspull', 'm3ext', 'Pulls enclosed boundaries into solids.'),
        X('REVOLVE', 'Revolve', 'm3rev', 'Revolves closed profiles and flat faces around an axis.'),
        X('SWEEP', 'Sweep', 'm3sweep', 'Sweeps profiles along a path, also scaled or twisted.'),
        X('LOFT', 'Loft', 'm3ext', 'Lofts across cross-section profiles.'),
        X('HELIX', 'Helix', 'm3helix', 'Creates a 3D spiral path.'),
        X('EMBOSS', 'Emboss Letters', 'mletters', 'Letters that stand on a flat or round face of a solid. Type the letters, click the place, give the height.'),
        X('ENGRAVE', 'Engrave Letters', 'mlettersin', 'Letters cut into a flat or round face of a solid. Type the letters, click the place, give the depth.'),
        X('THREAD', 'Thread', 'mthread', 'Screw threads after the standard: metric, UNC, UNF, BSW, BSF. In 3D click a rod, a hole or a flat face of a solid; in 2D click a circle, or the start and the end of the thread.'),
      ] },
      { name: 'Sketch & Features', items: [
        L('SKETCHMODE', 'Sketch', 'line', 'Starts a sketch on the Front, Top or Right plane. Draw with the 2D commands, then Finish Sketch.'),
        { t: 'col', items: [S('FINISHSKETCH', 'Finish Sketch', 'region', 'Finishes the sketch and keeps it in the Feature Tree.'), S('EDITSKETCH', 'Edit Sketch', 'pedit', 'Reopens a finished sketch.'), S('DISCARDSKETCH', 'Discard', 'erase', 'Throws away the sketch in progress.')] },
        L('SKETCHFACE', 'Sketch on\nFace', 'rect', 'Starts a sketch on a flat face of a solid. Click the face in a 3D view.'),
        L('FEATUREMGR', 'Feature\nManager', 'props', 'Shows the tree of planes, sketches and solid bodies with their features. Change a value there and the solid is rebuilt.'),
        L('APPEARANCE', 'Appearance', 'm3mass', 'Opens the material library: pick a material, colour and finish for the selected solids.'),
      ] },
      { name: 'Solid Editing', items: [
        L('UNION', 'Union', 'm3uni', 'Combines solids into one.'),
        { t: 'col', items: [S('SOLIDEDIT', 'Solid Edit', 'm3ext', 'Edits faces (extrude, move, offset, taper) and bodies (separate, clean, check) of solids. Click faces in a 3D view.'), S('INTERFERE', 'Interfere', 'm3int', 'Finds where solids overlap, reports the volume and creates red interference solids.')] },
        { t: 'col', items: [S('SUBTRACT', 'Subtract', 'm3sub', 'Subtracts solids from other solids.'), S('INTERSECT', 'Intersect', 'm3int', 'Keeps the common volume of solids.'), S('SLICE', 'Slice', 'm3slice', 'Cuts solids with a plane or a surface; two points are enough for a straight cut.')] },
        { t: 'col', items: [S('FILLETEDGE', 'Fillet Edge', 'm3uni', 'Rounds the edges you pick on a solid (the edge under the cursor lights up; the result is previewed before you accept).'), S('CHAMFEREDGE', 'Chamfer Edge', 'm3uni', 'Bevels the edges you pick on a solid, with a live preview.'), S('SHELL', 'Shell', 'm3sub', 'Hollows a solid to a specified wall thickness.')] },
        L('FEATURES', 'History', 'm3ext', 'Feature history of a solid: change the sizes, fillet radius or chamfer distance of the features it was built from, switch features off, and rebuild.'),
        { t: 'col', items: [S('LOFT', 'Loft', 'm3ext', 'Creates a solid by lofting through cross-section profiles.'), S('SECTIONPLANE', 'Section', 'section', 'Cuts the solids with a plane and creates a hatched 2D section block.'), S('VIEWBASE', 'Views', 'section', 'Creates 2D drawing views (front, top, side, iso) of the solids with hidden lines removed.')] },
      ], drawer: [
        X('UNION', 'Union', 'm3uni', 'Combines solids into one.'),
        X('SUBTRACT', 'Subtract', 'm3sub', 'Subtracts solids from other solids.'),
        X('INTERSECT', 'Intersect', 'm3int', 'Keeps the common volume.'),
        X('SLICE', 'Slice', 'm3slice', 'Cuts solids with a plane or a surface; two points are enough for a straight cut.'),
        X('FILLETEDGE', 'Fillet Edge', 'm3uni', 'Rounds edges of a solid.'),
        X('CHAMFEREDGE', 'Chamfer Edge', 'm3uni', 'Bevels edges of a solid with one or two distances.'),
        X('SHELL', 'Shell', 'm3sub', 'Hollows out a solid; click the faces to leave open.'),
        X('FEATURES', 'History', 'm3ext', 'Edits the feature history of a solid.'),
        X('SECTIONPLANE', 'Section', 'section', 'Creates a 2D section block.'),
        X('FLATSHOT', 'Flatshot', 'm3flat', 'Creates 2D projection from 3D view.'),
        X('SOLIDEDIT', 'Solid Edit', 'm3ext', 'Edits faces and bodies of solids.'),
        X('INTERFERE', 'Interfere', 'm3int', 'Checks solids for interference.'),
      ] },
      { name: 'Modify', items: [
        { t: 'col', items: [S('3DMOVE', '3D Move', 'move', 'Moves objects in X, Y and Z.'), S('3DROTATE', '3D Rotate', 'rotate', 'Rotates objects about the X, Y or Z axis.'), S('SCALE3D', '3D Scale', 'scale', 'Scales objects uniformly or along Z in 3D.')] },
        { t: 'col', items: [S('MIRROR3D', '3D Mirror', 'mirror', 'Mirrors objects about any plane: three points, a face, or the XY, YZ or ZX plane.'), S('3DARRAY', '3D Array', 'array', 'Rectangular or polar array of objects in 3D.'), S('3DALIGN', '3D Align', 'align', 'Aligns objects with up to three point pairs.')] },
      ] },
      { name: 'View', items: [
        { t: 'L', label: 'Views', split: [X('VIEWSEISO', 'SE Isometric', 'v3iso', 'South-east isometric view (default 3D view).'), X('VIEWSWISO', 'SW Isometric', 'v3iso', 'South-west isometric view.'), X('VIEWNEISO', 'NE Isometric', 'v3iso', 'North-east isometric view.'), X('VIEWNWISO', 'NW Isometric', 'v3iso', 'North-west isometric view.'), X('VIEWTOP', 'Top', 'v3top', 'Plan view from above.'), X('VIEWBOTTOM', 'Bottom', 'v3top', 'View from below.'), X('VIEWLEFT', 'Left', 'v3side', 'View from the left.'), X('VIEWRIGHT', 'Right', 'v3side', 'View from the right.'), X('VIEWFRONT', 'Front', 'v3side', 'View from the front.'), X('VIEWBACK', 'Back', 'v3side', 'View from the back.')] },
        { t: 'L', label: 'Visual\nStyles', split: [X('VS_CONCEPTUAL', 'Conceptual', 'vsconc', 'Shaded, warm colours, edges.'), X('VS_SHADEDEDGES', 'Shaded with edges', 'vsshade', 'Shaded with visible edges.'), X('VS_SHADED', 'Shaded', 'vsshade', 'Smooth shading.'), X('VS_REALISTIC', 'Realistic', 'vsreal', 'Metallic shading.'), X('VS_HIDDEN', 'Hidden', 'vshidden', 'Lines with hidden edges removed.'), X('VS_WIREFRAME', 'Wireframe', 'vswire', 'Edges only.'), X('VS_XRAY', 'X-ray', 'vsxray', 'Transparent faces.'), X('VS_GRAY', 'Shades of Gray', 'vsshade', 'Gray shading with edges.'), X('VS_ZEBRA', 'Zebra', 'vsshade', 'Zebra stripe surface continuity analysis.'), X('VS_2D', '2D Wireframe', 'vswire', '2D wireframe (plan view drafting).')] },
        { t: 'col', items: [S('3DORBIT', 'Orbit', 'v3orbit', 'Rotates the view (also Shift + middle mouse button).'), S('PERSPECTIVE', 'Perspective', 'v3iso', 'Parallel / perspective projection.'), S('PLAN', 'Plan View', 'v3top', 'Back to the 2D plan view.')] },
      ] },
      { name: 'Output', items: [
        L('3DTO2D', '3D to 2D\nDrawing', 'm3sheet', 'Makes a finished drawing sheet of the 3D solids in one click: front, top and side views, a 3D picture, all dimensions, centre lines and title block.'),
        L('FLATSHOT', 'Flatshot', 'm3flat', 'Creates a 2D drawing (with hidden lines) of the solids as seen in the current view.'),
        { t: 'col', items: [S('MASSPROP', 'Mass Props', 'm3mass', 'Volume, mass, centroid and moments of inertia.'), { t: 'S', label: 'Export 3D', split: [X('STLOUT', 'STL Export', 'm3stl', 'Exports solids to STL for 3D printing.'), X('STEPOUT', 'STEP Export', 'm3stl', 'Exports solids to STEP AP214 for other CAD software.'), X('IGESOUT', 'IGES Export', 'm3stl', 'Exports solids to IGES format.'), X('OBJOUT', 'OBJ Export', 'm3stl', 'Exports 3D solids/meshes to Wavefront OBJ.')] }, S('STEPIN', 'Import STEP', 'dxf', 'Imports STEP (.stp/.step) 3D solids.')] },
      ] },
    ] },
    { tab: 'Fasteners & Tools', panels: [
      { name: 'Fasteners', items: [L('THREAD', 'Thread', 'mthread', 'Screw threads after the standard: metric, UNC, UNF, BSW, BSF. In 3D click a rod, a hole or a flat face of a solid; in 2D click a circle, or the start and the end of the thread.'), L('FL_SCREWS', 'Bolts &\nScrews', 'fbolt', 'Screw / bolt builder (any head, drive, shank, point), hex bolts, cap screws, set screws, machine and tapping screws.'), L('FL_NUTS', 'Nuts', 'fnut', 'Hex, lock (nylon / all-metal), flange, castle, cap, square, weld, wheel, anchor and rivet nuts.'), L('FL_WASHERS', 'Washers', 'fwasher', 'Plain, spring, wave, tooth, disc spring, wedge-lock and tab washers.'), L('FL_RIVETS', 'Rivets', 'frivet', 'Solid rivets (MS20470, MS20426…), blind rivets and structural blind rivets.'), L('FL_PINS', 'Pins &\nRings', 'fpin', 'Dowel, spring, clevis and cotter pins; DIN 471 / 472 retaining rings.'), L('FL_INSERTS', 'Inserts &\nStuds', 'fcsk', 'Helical coil and key-locking inserts, studs and threaded rod.')] },
      { name: 'Industry', items: [L('FL_AERO', 'Aerospace', 'fshcs', 'MS solid rivets, threaded pins and frangible collars (Hi-Lok style), lockbolts, structural blind rivets, AN and NAS 12-point bolts, anchor nuts, inserts.'), L('FL_AUTO', 'Automotive', 'fbolt', 'Flange bolts, wheel bolts / nuts / studs, banjo bolts, U-bolts, weld nuts, lock nuts.')] },
      { name: 'Tooling', items: [L('HEADDIE', 'Heading\nDie', 'fdie', 'Heading die insert in half section.'), L('HEADPUNCH', 'Heading\nPunch', 'fpunch', 'Heading punch with head cavity.'), L('EXTDIE', 'Extrusion\nDie', 'fext', 'Forward extrusion die with reduction check.'), L('KOPIN', 'Knock-out\nPin', 'fpin', 'Knock-out / ejector pin.')] },
      { name: 'Cold Forming', items: [L('FASTENERSTAGE', 'Choose a\nFastener', 'fbolt', 'Heads of screws, bolts and rivets for cars and aircraft. A click on one makes the wire, the blows, all drawings, and presses every blow by calculation.'), L('AUTOSTAGE', 'Auto\nStages', 'fauto', 'From the finished part (STEP file, PDF drawing or a selected solid) to the forging sequence: wire, blows, stage drawings, tool drawings, and every blow pressed by calculation.'), L('UPSETPLAN', 'Upset\nPlanner', 'fupset', 'Blank length, upset ratio and number of blows for a headed part, drawn stage by stage.'), L('PARTTOFORGE', 'Part to\nForge', 'fdie', 'Proposes wire Ø, cut length, blows and shrink-fit dies for a headed part, draws the stages and tools, and presses every blow by calculation.'), L('FORMINGSTUDIO', 'Forming\nStudio', 'fstudio', 'Analytical cold-forming studio: billet & material curves, dies/punch mold setup, 2D forming view, press loads and reports.')] },
      { name: 'Library', items: [L('FASTLIB', 'Library &\nBatch', 'flib', 'All parts, batch size ranges, drawing sheets and editable size tables.'), L('AUTOMATION', 'Automation\nEditor', 'script', 'Use cad.part(...) in scripts to generate parts.')] },
    ] },
    { tab: 'Disciplines', panels: [
      { name: 'Electrical', items: [L('LADDER', 'Ladder', 'eladder', 'Draws a ladder diagram: two rails, numbered rungs.'), L('ESYM', 'Symbol', 'esym', 'Inserts a schematic symbol (contact, coil, push button, switch, fuse, motor, lamp, resistor, capacitor, ground) with a device tag.'), L('WIRE', 'Wire', 'ewire', 'Draws a wire and labels it with the next wire number.'), L('WIRENUM', 'Renumber\nWires', 'ewirenum', 'Renumbers wire numbers top to bottom, left to right.')] },
      { name: 'Mechanical', items: [{ t: 'L', label: 'Gear', split: [
        X('GEAR:SPUR', 'Spur Gear', 'mgear', 'Involute spur gear from module, number of teeth and pressure angle.'),
        X('GEAR:HELICAL', 'Helical Gear', 'mgearhel', 'Helical gear: face view from the normal module and helix angle, and a side view with the helix lines (right or left hand).'),
        X('GEAR:INTERNAL', 'Internal (Ring) Gear', 'mgearint', 'Internal gear with involute teeth inside a ring.'),
        X('GEAR:RACK', 'Rack', 'mrack', 'Straight rack with teeth at the pressure angle, from module and number of teeth.'),
        X('GEAR:PAIR', 'Gear Pair (meshing)', 'mgearpair', 'Two spur gears meshing at the right centre distance, with the speed ratio.'),
        X('GEAR:BEVEL', 'Bevel Gear', 'mbevel', 'Straight bevel gear section from module, teeth and the mating gear (shafts at 90°).'),
        X('GEAR:WORM', 'Worm and Wheel', 'mworm', 'Worm (side view) meshing with its worm wheel, from module, starts and wheel teeth.'),
        X('GEAR:SPROCKET', 'Chain Sprocket', 'msprocket', 'Roller chain sprocket from chain pitch, roller diameter and number of teeth.'),
      ] }, L('SHAFT', 'Shaft', 'mshaft', 'Stepped shaft from diameter x length steps, with centre line.'), L('SURFSYM', 'Surface\nSymbol', 'msurf', 'Surface texture symbol with roughness value.'), L('WELDSYM', 'Weld\nSymbol', 'mweld', 'Weld symbol: arrow, reference line, fillet / V-groove / square / plug, size, all around.'), L('BALLOON', 'Balloon', 'mballoon', 'Numbered part balloon with leader; numbers count up.')] },
      { name: 'Civil', items: [L('GRIDLINES', 'Grid\nLines', 'cgrid', 'Structural grid with numbered and lettered bubbles.'), L('LEVELMARK', 'Level', 'clevel', 'Spot level symbol with its value.'), L('SLOPELABEL', 'Slope', 'cslope', 'Slope between two levels as % and 1:n, arrow pointing downhill.'), L('COORDLABEL', 'Coordinate\nLabel', 'ccoord', 'Easting / northing label with leader.'), L('NORTHARROW', 'North\nArrow', 'cnorth', 'North arrow.'), L('SCALEBAR', 'Scale\nBar', 'cscale', 'Graphic scale bar.'), L('CHAINAGE', 'Chainage', 'cchain', 'Chainage ticks and labels along a line or polyline.')] },
    ] },
    { tab: 'AI & Automation', panels: [
      { name: 'AI', items: [L('TEXT2DWG', 'Text to\nDrawing', 'ai', 'Describe a drawing in words; AI (Claude, GPT, Gemini, Mistral, local Ollama…) draws it for you to place.'), L('AI', 'AI\nAssistant', 'ai', 'Chat with AI: ask it to draw, modify or explain. Drawing changes wait for your approval.'), L('AISETUP', 'AI\nModel', 'gear', 'Choose the AI provider and model and enter its API key.')] },
      { name: 'Markup', items: [L('MARKUPIMPORT', 'Markup\nImport', 'markup', 'Import a scanned/photographed marked-up print; AI reads the notes and clouds and places them on layer MARKUP.'), L('TRACE', 'Trace\nOverlay', 'markup', 'Opens a translucent paper Trace overlay to review and sketch notes without altering model layers.'), L('REVCLOUD', 'Revision\nCloud', 'revcloud', 'Draws a revision cloud (rectangle or around an object).')] },
      { name: 'Insights', items: [L('ACTIVITYINSIGHTS', 'Activity\nInsights', 'script', 'Timeline of drawing edits, saves, exports and commands.')] },
      { name: 'Smart Blocks', items: [L('BCONVERT', 'Search &\nConvert', 'bconvert', 'Finds every copy of the selected geometry (also rotated) and converts them all to one block.'), L('BREPLACE', 'Smart\nReplace', 'breplace', 'Replaces block references with a similar block suggested by Cadora.'), L('COUNT', 'Count', 'count', 'Counts block references and selects them.'), L('INSERT', 'Smart\nPlacement', 'blockins', 'INSERT aligns blocks to nearby lines and learns how you usually place each block.')] },
      { name: 'Automation', items: [L('AUTOMATION', 'Automation\nEditor', 'script', 'Write and run command scripts or JavaScript (cad API).'), L('SCRIPT', 'Run\nScript', 'script', 'Runs a command script file (.scr).'), L('ACTRECORD', 'Record', 'record', 'Records what you type and click as a reusable script. Stop with ACTSTOP.'), L('ACTSTOP', 'Stop', 'record', 'Stops recording and opens the recorded script.')] },
      { name: 'Plugins', items: [L('PLUGINS', 'Plugins', 'script', 'Install, enable, load and remove Cadora plugins (folders, .js, .lsp or .zip packs).'), L('PLUGINLOAD', 'Install\nPlugin', 'script', 'Pick a plugin folder, .js/.lsp file or .zip pack to install.')] },
      { name: 'Updates', items: [L('DRAWCHECK', 'Check\nDrawing', 'dcheck', 'Compares the written sizes with the drawn ones, finds sizes that contradict each other or are missing, and puts them right after your yes.'), L('STDCHECK', 'Std\nCheck', 'script', 'Check layers, styles and blocks against built-in CAD standards rules.'), L('DATAEXTRACTION', 'Data\nExtract', 'script', 'Extract object/block data to CSV.'), L('LAYERTRANSLATOR', 'Layer\nTranslate', 'script', 'Map layer names to a standard (Map/Check).')] },
    ] },
    { tab: 'Reverse Engineering', panels: [
      { name: '2D to 3D', items: [
        L('REBUILD', 'Rebuild\n3D', 'm3box', 'Rebuilds a 3D solid from an existing 2D drawing: click inside its front (width × height), top (width × depth) and right (depth × height) views. The three extrusions are intersected into one solid.'),
      ] },
    ] },
    { tab: 'Manage', panels: [
      { name: 'Settings', items: [
        L('DSETTINGS', 'Drafting\nSettings', 'gear', 'Grid, snap, polar tracking, object snap and display settings.'),
        L('UNITS', 'Units', 'units', 'Controls the display precision of coordinates and distances.'),
        { t: 'custom', html: '<div class="rb-stack"><label class="rb-field">Linetype scale <input id="rbLtScale" type="number" step="any"></label></div>' },
      ] },
      { name: 'Styles', items: [L('STYLE', 'Text\nStyle', 'textstyle', 'Text style manager.'), L('DIMSTYLE', 'Dimension\nStyle', 'dimstyle', 'Dimension style manager.')] },
      { name: 'Applications', items: [L('APPLOAD', 'Load\nApplication', 'script', 'Loads LISP (.lsp) programs and manages the startup suite.'), L('VLISP', 'LISP\nConsole', 'script', 'Opens the LISP console to type and test LISP expressions.')] },
      { name: 'Compare', items: [L('DWGCOMPARE', 'Drawing\nCompare', 'overkill', 'Compares this drawing with another open drawing and shows the differences in colour.')] },
      { name: 'Cleanup', items: [L('PURGE', 'Purge', 'purge', 'Removes unused layers from the drawing.'), L('OVERKILL', 'Delete\nDuplicates', 'overkill', 'Deletes duplicate objects and merges overlapping lines.')] },
    ] },
    { tab: 'Output', panels: [
      { name: 'Plot', items: [L('PLOT', 'Plot', 'plot', 'Plots the drawing at an exact scale on a chosen paper size, to vector PDF or a printer.'), L('PLOTSTYLE', 'Plot\nStyles', 'gear', 'Plot style tables (.ctb): plotted colour, lineweight and screening for each object colour.')] },
      { name: 'Export', items: [
        L('SAVEDWG', 'Save\nDWG', 'save', 'Saves the drawing as a DWG file (DWG 2018 format).'),
        L('EXPORTPDF', 'Export\nPDF', 'pdf', 'Saves a vector PDF using the current plot settings.'),
        L('PUBLISH', 'Publish\nSheets', 'publish', 'Plots every layout into one multi-sheet PDF.'),
        L('STEPOUT', 'Export\nSTEP', 'dxf', 'Exports 3D solids to STEP AP214 format for other CAD software.'),
        L('IGESOUT', 'Export\nIGES', 'dxf', 'Exports 3D solids to IGES format.'),
        L('DXFOUT', 'Export\nDXF', 'dxf', 'Saves the drawing in DXF (R12) format.'),
        L('SVG', 'Export\nSVG', 'svg', 'Exports the drawing as a scalable vector image.'),
        L('PNG', 'Export\nPNG', 'png', 'Saves an image of the current view.'),
      ] },
    ] },
  ];

  /* --------------------------- Builder --------------------------- */
  function attr(it) {
    return `data-cmd="${it.cmd}" data-tip="${(it.tip || '').replace(/"/g, '&quot;')}" data-name="${it.label.replace(/\n/g, ' ')}"`;
  }
  function buildItem(it) {
    if (it.t === 'custom') return it.html;
    if (it.t === 'col') return `<div class="rb-col">${it.items.map(buildItem).join('')}</div>`;
    const cur = it.split ? it.split[0] : it;
    const label = (it.split ? it.label : it.label).replace(/\n/g, '<br>');
    if (it.t === 'L') {
      if (!it.split) return `<button class="rb-big" ${attr(it)}>${svg(it.icon)}<span>${label}</span></button>`;
      return `<div class="rb-split big" data-split='${JSON.stringify(it.split).replace(/'/g, '&#39;')}'>
        <button class="rb-big" ${attr({ ...cur, label: it.label })}>${svg(cur.icon)}</button>
        <button class="rb-arrow"><span>${label}</span>${svg('chevdown', 'chev')}</button></div>`;
    }
    if (!it.split) return `<button class="rb-small" ${attr(it)}>${svg(it.icon)}<span>${label}</span></button>`;
    return `<div class="rb-split small" data-split='${JSON.stringify(it.split).replace(/'/g, '&#39;')}'>
      <button class="rb-small" ${attr({ ...cur, label: it.label })}>${svg(cur.icon)}<span>${label}</span></button>
      <button class="rb-arrow">${svg('chevdown', 'chev')}</button></div>`;
  }
  /* Workspaces, as in AutoCAD: Drafting & Annotation (2D) and 3D Modeling show different ribbon tabs */
  (() => {
    const solid = RIBBON.find((t) => t.tab === '3D Modeling');
    const pnl = (name) => solid.panels.find((p) => p.name === name);
    RIBBON.find((t) => t.tab === 'Home').ws = ['2d'];
    solid.tab = 'Solid'; solid.ws = ['3d'];
    const home3d = { tab: 'Home', ws: ['3d'], panels: [
      { ...pnl('Primitive'), name: 'Modeling' },
      { name: 'Mesh', items: [
        { t: 'L', label: 'Mesh\nBox', split: [X('MESH', 'Mesh Primitive', 'm3box', 'Creates mesh boxes, cylinders, cones, pyramids, spheres and tori.'), X('MESHSMOOTH', 'Smooth Object', 'm3uni', 'Converts solids/surfaces into smooth meshes.'), X('CONVTOSOLID', 'Convert to Solid', 'm3box', 'Converts closed meshes into solids.')] },
        { t: 'col', items: [S('MESHSMOOTHMORE', 'Smooth More', 'm3uni', 'Increases mesh smoothness.'), S('MESHREFINE', 'Refine', 'm3uni', 'Refines mesh faces.'), S('MESHSPLIT', 'Split Mesh', 'm3slice', 'Splits a mesh with a plane.')] },
      ] },
      pnl('Solid Editing'),
      { name: 'Draw', items: [L('LINE', 'Line', 'line', 'Creates straight line segments.'), L('PLINE', 'Polyline', 'pline', 'Creates a 2D polyline.'),
        { t: 'col', items: [S('CIRCLE', 'Circle', 'circle', 'Creates a circle.'), S('ARC', 'Arc', 'arc', 'Creates an arc.'), S('RECTANG', 'Rectangle', 'rect', 'Creates a rectangle.')] },
        { t: 'col', items: [S('SPLINE', 'Spline', 'spline', 'Creates a smooth spline curve.'), S('3DPOLY', '3D Polyline', 'pline', 'Draws a polyline with X, Y and Z points.'), S('HELIX', 'Helix', 'm3helix', 'Creates a 3D spiral.')] }] },
      { name: 'Modify', items: [
        { t: 'col', items: [S('3DMOVE', '3D Move', 'move', 'Moves objects in X, Y and Z with gizmo or points.'), S('3DROTATE', '3D Rotate', 'rotate', 'Rotates objects about X, Y or Z with gizmo or angle.'), S('SCALE3D', '3D Scale', 'scale', 'Scales objects in 3D with gizmo or factor.')] },
        { t: 'col', items: [S('MIRROR3D', '3D Mirror', 'mirror', 'Mirrors objects about a plane.'), S('3DARRAY', '3D Array', 'array', 'Rectangular or polar array in 3D.'), S('3DALIGN', '3D Align', 'align', 'Aligns objects using up to 3 point pairs.')] },
        { t: 'col', items: [S('MOVE', 'Move', 'move', 'Moves objects.'), S('COPY', 'Copy', 'copy', 'Copies objects.'), S('ERASE', 'Erase', 'erase', 'Removes objects.')] },
        { t: 'col', items: [S('TRIM', 'Trim', 'trim', 'Trims objects to cutting edges.'), S('EXTEND', 'Extend', 'extend', 'Extends objects to boundary edges.'), S('FILLET', 'Fillet', 'fillet', 'Rounds corners of 2D objects.')] },
      ] },
      { name: 'Drawing', items: [L('PDFTO3D', 'PDF to\n2D + 3D', 'pdf3d', 'Reads the drawing in a PDF in one click: an editable 2D drawing in real size on layers, and the 3D solid of a turned part, a part with front, top or side views, or a flat part.'), L('DRAWING3D', 'Drawing\nto 3D', 'pdf3d', 'Makes a 3D solid from the 2D drawing that is open.'), L('DRAWCHECK', 'Check\nDrawing', 'dcheck', 'Compares the written sizes with the drawn ones, finds sizes that contradict each other or are missing, and puts them right after your yes.'), L('3DTO2D', '3D to 2D\nDrawing', 'm3sheet', 'Makes a finished drawing sheet of the 3D solids in one click: front, top and side views, a 3D picture, all dimensions, centre lines and title block.')] },
      { name: 'Section', items: [
        L('SECTIONPLANE', 'Section\nPlane', 'section', 'Cuts solids with a plane and creates a hatched 2D section.'),
        { t: 'col', items: [S('VIEWBASE', 'Base View', 'section', 'Creates 2D drawing views of 3D solids.'), S('VIEWSECTION', 'Section View', 'section', 'Creates a hatched section view.'), S('FLATTEN', 'Flatten', 'm3flat', 'Projects 3D objects onto the XY plane.')] },
      ] },
      { name: 'Coordinates', items: [L('UCS', 'UCS', 'ucs', 'Sets a user coordinate system: on a face, by axis rotation, by view, by object or by three points.'),
        { t: 'col', items: [S('UCS:WORLD', 'World', 'ucs', 'Returns to the World coordinate system.'), S('UCS:FACE', 'Face', 'ucs', 'Aligns the UCS to a flat face of a solid.'), S('UCS:VIEW', 'View', 'ucs', 'Aligns the UCS to the screen.')] },
        { t: 'col', items: [S('UCS:Z', 'Z Axis', 'ucs', 'Rotates UCS about the Z axis.'), S('DYNAMICUCS', 'Dynamic UCS', 'ucs', 'Toggles Dynamic UCS following solid faces.'), S('UCSICON', 'UCS Icon', 'ucs', 'Toggles the 3D UCS axis icon.')] }] },
      pnl('View'),
      { name: 'Selection', items: [
        { t: 'col', items: [S('SELECTALL', 'Select All', 'select', 'Selects all visible objects.'), S('QSELECT', 'Quick Select', 'select', 'Selects objects by properties.'), S('GROUP', 'Group', 'group', 'Groups selected objects.')] },
      ] },
      { name: 'Inquiry', items: [S('MASSPROP', 'Mass\nProps', 'm3mass', 'Volume, mass, centroid and moments of inertia of the selected solids.'), S('DENSITY', 'Material\n(Density)', 'm3mass', 'Chooses the material or density used for the mass.')] },
    ] };
    const visualize = { tab: 'Visualize', ws: ['3d'], panels: [pnl('View'),
      { name: 'Render', items: [L('RENDER', 'Render', 'm3uni', 'Renders a realistic image of the 3D model with materials, lights and shadows.'),
        L('ANIMATE', 'Assembly\nAnimate', 'anim3d', 'Exploded view, 360° turntable, part keyframes and offline WebM video export for 3D assemblies.'),
        { t: 'col', items: [S('MATERIALS', 'Materials', 'm3mass', 'Assigns realistic materials (steel, brass, glass, plastic...) to solids.'), S('LIGHT', 'Lights', 'm3sphere', 'Adds point, spot and distant lights.'), S('RENDERENVIRONMENT', 'Environment', 'gear', 'Background, shadows and exposure of rendered images.')] },
        { t: 'col', items: [S('CAMERA', 'Cameras', 'v3iso', 'Saves and restores named camera views.'), S('EXPLODEVIEW', 'Exploded View', 'anim3d', 'Opens an interactive 3D exploded view.'), S('ZEBRA', 'Zebra', 'vsshade', 'Zebra stripe surface continuity analysis.')] }] },
      pnl('Output')] };
    const surface = { tab: 'Surface', ws: ['3d'], panels: [
      { name: 'Create', items: [L('PLANESURF', 'Planar', 'rect', 'Creates a flat surface from two corners or from closed objects.'), L('SURFEXTRUDE', 'Extrude', 'm3ext', 'Extrudes lines, arcs and curves into surfaces.'),
        { t: 'col', items: [S('SURFREVOLVE', 'Revolve', 'm3rev', 'Revolves curves about an axis into a surface.'), S('SURFLOFT', 'Loft', 'm3ext', 'Lofts a surface through cross-section curves.'), S('SURFSWEEP', 'Sweep', 'm3sweep', 'Sweeps a curve along a path into a surface.')] },
        { t: 'col', items: [S('SURFPATCH', 'Patch', 'rect', 'Caps a closed boundary curve with a surface.'), S('SURFNETWORK', 'Network', 'rect', 'Builds a surface from U and V curve networks.'), S('SURFBLEND', 'Blend', 'm3ext', 'Blends smoothly between two surface edges.')] },
        { t: 'col', items: [S('CONVTOSURFACE', 'Convert', 'region', 'Converts closed 2D objects and regions into surfaces.')] }] },
      { name: 'Edit', items: [L('SURFOFFSET', 'Offset', 'offset', 'Creates a parallel surface at a distance.'), L('THICKEN', 'Thicken', 'm3ext', 'Turns surfaces into solids of a given thickness.'),
        { t: 'col', items: [S('SURFTRIM', 'Trim', 'trim', 'Trims a surface with cutting curves or surfaces.'), S('SURFUNTRIM', 'Untrim', 'extend', 'Restores trimmed surface regions.'), S('SURFEXTEND', 'Extend', 'extend', 'Extends a surface edge.')] },
        { t: 'col', items: [S('SURFFILLET', 'Fillet', 'fillet', 'Creates a fillet surface between two surfaces.'), S('SURFSCULPT', 'Sculpt', 'm3uni', 'Converts watertight enclosing surfaces into a solid.')] }] },
      { name: 'Control Vertices', items: [L('NURBSSURF', 'NURBS\nSurface', 'rect', 'Creates a NURBS surface shaped by a grid of control vertices.'), L('CVEDIT', 'Move\nCVs', 'move', 'Drags control vertices to reshape a NURBS surface.'),
        { t: 'col', items: [S('CONVTONURBS', 'Convert to NURBS', 'region', 'Converts surfaces into NURBS surfaces with control vertices.'), S('CVREBUILD', 'Rebuild', 'm3uni', 'Rebuilds a NURBS surface with a new number of control vertices.'), S('CVSHOW', 'Show CVs', 'rect', 'Shows the control vertex grid.'), S('CVHIDE', 'Hide CVs', 'rect', 'Hides the control vertex grid.')] }] },
      { name: 'Analysis', items: [
        { t: 'col', items: [S('ZEBRA', 'Zebra', 'vsshade', 'Zebra stripe surface continuity analysis.'), S('CURVATURE', 'Curvature', 'm3mass', 'Displays curvature analysis.'), S('DRAFTANALYSIS', 'Draft', 'm3mass', 'Checks draft angles on faces.')] },
      ] },
    ] };
    const mesh = { tab: 'Mesh', ws: ['3d'], panels: [
      { name: 'Primitives', items: [L('MESH', 'Mesh\nPrimitive', 'm3box', 'Creates mesh boxes, cylinders, cones, pyramids, spheres and tori.'), L('MESHSMOOTH', 'Smooth\nObject', 'm3uni', 'Converts solids and surfaces into mesh objects.')] },
      { name: 'Mesh', items: [{ t: 'col', items: [S('MESHSMOOTHMORE', 'Smooth More', 'm3uni', 'Rounds the mesh one level more (Catmull-Clark subdivision).'), S('MESHSMOOTHLESS', 'Smooth Less', 'm3uni', 'Goes back one level of smoothness.'), S('MESHREFINE', 'Refine', 'm3uni', 'Multiplies the mesh faces at the current smoothness.')] }] },
      { name: 'Edit Faces', items: [L('MESHEXTRUDE', 'Extrude\nFace', 'm3ext', 'Pulls mesh faces out (or in) by a distance.'),
        { t: 'col', items: [S('MESHCREASE', 'Add Crease', 'm3box', 'Keeps the selected edges sharp when the mesh is smoothed.'), S('MESHUNCREASE', 'Remove Crease', 'm3box', 'Removes crease from selected mesh edges.'), S('MESHMERGE', 'Merge Faces', 'm3box', 'Merges neighbouring faces into one.')] },
        { t: 'col', items: [S('MESHCOLLAPSE', 'Collapse Face', 'm3box', 'Collapses a face to its centre point.'), S('MESHSPLIT', 'Split Mesh', 'm3slice', 'Splits a mesh object with a cutting plane.')] }] },
      { name: 'Convert Mesh', items: [L('CONVTOSOLID', 'Convert\nto Solid', 'm3box', 'Turns closed mesh objects into exact 3D solids.'), L('CONVTOSURFACE', 'Convert\nto Surface', 'region', 'Converts mesh/closed objects into surfaces.')] },
    ] };
    solid.panels.splice(solid.panels.indexOf(pnl('Modify')), 0,
      { name: 'Solid Tools', items: [L('POLYSOLID', 'Polysolid', 'm3box', 'Draws a wall-like solid along a polyline path with a set width and height.'),
        { t: 'col', items: [S('TAPER', 'Taper Faces', 'm3ext', 'Drafts the side faces of a solid by an angle.'), S('SEPARATE', 'Separate', 'm3sub', 'Splits a solid made of disjoint parts into separate solids.'), S('OFFSETEDGE', 'Offset Edge', 'offset', 'Offsets the edges of a face on the same plane.')] },
        { t: 'col', items: [S('IMPRINT', 'Imprint', 'm3uni', 'Imprints a curve onto a solid face.'), S('SOLIDCHECK', 'Check Solid', 'm3mass', 'Checks a solid for geometry errors.'), S('FLATTEN', 'Flatten', 'm3flat', 'Flattens 3D geometry onto the XY plane.')] },
        { t: 'col', items: [S('3DFACE', '3D Face', 'rect', 'Creates a flat three- or four-sided face anywhere in 3D.'), S('3DALIGN', '3D Align', 'move', 'Aligns objects to others with up to three point pairs.'), S('ROTATE3D', 'Rotate 3D', 'rotate', 'Rotates objects about any axis.')] }] },
      { name: 'Analysis', items: [
        { t: 'col', items: [S('CURVATURE', 'Curvature', 'm3mass', 'Curvature analysis.'), S('DRAFTANALYSIS', 'Draft', 'm3mass', 'Draft angle analysis.'), S('ZEBRA', 'Zebra', 'vsshade', 'Zebra stripe analysis.')] },
      ] },
      { name: 'Coordinates', items: [L('UCS', 'UCS', 'ucs', 'Sets a user coordinate system.'),
        { t: 'col', items: [S('UCS:WORLD', 'World', 'ucs', 'Returns to the World coordinate system.'), S('UCS:FACE', 'Face', 'ucs', 'Aligns the UCS to a flat face of a solid.'), S('UCS:VIEW', 'View', 'ucs', 'Aligns the UCS to the screen.')] },
        { t: 'col', items: [S('UCS:Z', 'Z Axis', 'ucs', 'Rotates UCS about Z.'), S('DYNAMICUCS', 'Dynamic UCS', 'ucs', 'Toggles Dynamic UCS.'), S('UCSICON', 'UCS Icon', 'ucs', 'Toggles UCS icon.')] }] });
    surface.panels.splice(1, 0, { name: 'Surface Tools', items: [{ t: 'col', items: [S('REVSURF', 'Revolved Surface', 'm3rev', 'Revolves a curve about an axis into a mesh surface.'), S('TABSURF', 'Tabulated Surface', 'm3ext', 'Sweeps a curve along a direction vector.'), S('RULESURF', 'Ruled Surface', 'm3ext', 'Joins two curves with a ruled surface.')] },
      { t: 'col', items: [S('EDGESURF', 'Edge Surface', 'rect', 'Coons patch between four edges.'), S('SURFTAB1', 'Mesh Density M', 'gear', 'Sets the mesh density in the first direction.'), S('SURFTAB2', 'Mesh Density N', 'gear', 'Sets the mesh density in the second direction.')] }] });
    visualize.panels.splice(2, 0, { name: 'Lights', items: [{ t: 'col', items: [S('LIGHT', 'Point', 'm3sphere', 'Adds a point light.'), S('SPOTLIGHT', 'Spot', 'm3sphere', 'Adds a spot light with a cone.'), S('DISTANTLIGHT', 'Distant', 'm3sphere', 'Adds a distant (sun-like) light.')] }] },
      { name: 'Navigate', items: [{ t: 'col', items: [S('CONSTRAINEDORBIT', 'Constrained Orbit', 'v3orbit', 'Orbits keeping the vertical axis upright.'), S('CONTINUOUSORBIT', 'Continuous Orbit', 'v3orbit', 'Keeps the model spinning until you stop it.'), S('WALKFLY', 'Walk / Fly', 'v3orbit', 'Moves through the model step by step.')] },
        { t: 'col', items: [S('3DWALK', '3D Walk', 'v3orbit', 'Walk through the 3D scene.'), S('3DFLY', '3D Fly', 'v3orbit', 'Fly freely through the 3D scene.'), S('DVIEW', 'Dynamic View', 'v3iso', 'Dynamic camera/zoom/target view.')] },
        { t: 'col', items: [S('STEERINGWHEEL', 'Navigation Wheel', 'v3orbit', 'Opens the 3D navigation wheel.'), S('VIEWCUBESETTINGS', 'Cube Settings', 'gear', 'Orientation Cube appearance and behavior.'), S('VPOINT', 'View Point', 'v3iso', 'Sets the view direction from a point or angles.')] },
        { t: 'col', items: [S('SHADEMODE', 'Shade Mode', 'vsshade', 'Quickly picks a visual style.'), S('VISUALSTYLES', 'Visual Styles', 'vsshade', 'Manages visual styles.')] }] });
    const at = RIBBON.indexOf(solid);
    RIBBON.splice(at, 1);
    RIBBON.splice(1, 0, home3d, solid, surface, mesh, visualize);
  })();
  /* Tab order as in AutoCAD 2027: Home, Insert, Annotate, Parametric, View, Manage, Output,
   * Collaborate, then Cadora-specific tabs. 3D workspace tabs stay grouped after Home.
   * Stable sort keeps the 2D and 3D Home tabs in their own relative order. */
  (() => {
    const collab = { tab: 'Collaborate', panels: [
      { name: 'Compare', items: [L('DWGCOMPARE', 'DWG\nCompare', 'overkill', 'Compares this drawing with another open drawing and shows the differences in colour.')] },
      { name: 'Markup', items: [L('MARKUPIMPORT', 'Markup\nImport', 'markup', 'Imports a scanned or photographed marked-up print; the notes and clouds are placed on layer MARKUP.'), L('TRACE', 'Trace', 'markup', 'Opens a translucent Trace overlay to review and sketch notes without changing the drawing.')] },
    ] };
    const order = ['Home', 'Solid', 'Surface', 'Mesh', 'Visualize', 'Insert', 'Annotate', 'Parametric', 'View', 'Manage', 'Output', 'Collaborate', 'Layout', 'Fasteners & Tools', 'Disciplines', 'AI & Automation', 'Reverse Engineering'];
    RIBBON.push(collab);
    const rank = (t) => { const i = order.indexOf(t.tab); return i < 0 ? order.length : i; };
    const sorted = RIBBON.map((t, i) => [rank(t), i, t]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]);
    RIBBON.length = 0; RIBBON.push(...sorted);
  })();
  const WORKSPACES = { '2d': 'Drafting & Annotation', '3d': '3D Modeling' };
  function setWorkspace(tabsEl, bodyEl, ws) {
    const btns = [...tabsEl.querySelectorAll('.rtab')];
    btns.forEach((b) => { const t = RIBBON[+b.dataset.tab]; b.hidden = !!t.ws && !t.ws.includes(ws); });
    const first = btns.find((b) => !b.hidden);
    btns.forEach((b) => b.classList.toggle('active', b === first));
    bodyEl.querySelectorAll('.rpage').forEach((pg) => pg.classList.toggle('active', first && pg.dataset.page === first.dataset.tab));
  }
  function build(tabsEl, bodyEl) {
    tabsEl.innerHTML = RIBBON.map((t, i) => `<button class="rtab ${i === 0 ? 'active' : ''}" data-tab="${i}">${t.tab}</button>`).join('');
    const titleHtml = (p) => p.drawer
      ? `<button type="button" class="rp-title rp-more" data-drawer='${JSON.stringify(p.drawer).replace(/'/g, '&#39;')}' title="More ${p.name} tools">${p.name} <span class="rp-chev">▾</span></button>`
      : `<div class="rp-title">${p.name}</div>`;
    bodyEl.innerHTML = RIBBON.map((t, i) => `<div class="rpage ${i === 0 ? 'active' : ''}" data-page="${i}">` +
      t.panels.map((p) => `<div class="rpanel${p.launch ? ' has-launch' : ''}"><div class="rp-body">${p.items.map(buildItem).join('')}</div>${titleHtml(p)}` +
        (p.launch ? `<button type="button" class="rp-launch" title="${(p.launch.tip || p.launch.label || '').replace(/"/g, '&quot;')}" ${attr(p.launch)}>${svg('launch')}</button>` : '') + '</div>').join('') +
      '</div>').join('');
  }

  return { ICONS: I, svg, RIBBON, build, setWorkspace, WORKSPACES };
})();
