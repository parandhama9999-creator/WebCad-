// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — Clean-room single-stroke vector fonts (ISOCP, SIMPLEX, ROMANS, TXT style)
 * Draws authentic thin CAD single-stroke lettering on 2D Canvas, 3D SVG overlay, PDF & SVG plots,
 * and supplies SHX-calibrated character advance widths for layout, MTEXT wrapping and dimensions.
 * Original vector glyph definitions; contains no Autodesk font files or proprietary SHX binaries. */
'use strict';

const SHXFonts = (() => {
  const CAP = 21; // glyph vertical reference: baseline = 0, cap height = 21, descender = -7

  // Smooth circular/elliptical arc polyline helper (angles in degrees, CCW from +X)
  const arc = (cx, cy, rx, ry, a1, a2, n = 10) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = (a1 + (a2 - a1) * i / n) * Math.PI / 180;
      out.push([+(cx + rx * Math.cos(a)).toFixed(2), +(cy + ry * Math.sin(a)).toFixed(2)]);
    }
    return out;
  };
  const seg = (...pts) => pts;
  const circ = (cx, cy, rx, ry, n = 16) => arc(cx, cy, rx, ry, 0, 360, n);

  // Base single-stroke engineering glyphs (in 0..21 height units, tight left bearing 0..w)
  // Format: [advanceWidth, strokes] where each stroke is an array of [x, y] points.
  const BASE = {
    ' ': [10, []],
    '!': [6, [seg([3, 21], [3, 6]), seg([3, 2], [3, 0])]],
    '"': [10, [seg([3, 21], [3, 15]), seg([7, 21], [7, 15])]],
    '#': [16, [seg([4, 3], [7, 18]), seg([10, 3], [13, 18]), seg([1, 13], [15, 13]), seg([0, 8], [14, 8])]],
    '$': [14, [seg([7, 23], [7, -2]), arc(7, 15.75, 5.5, 4.25, 25, 270, 10), arc(7, 6.25, 5.5, 4.75, 90, -155, 10)]],
    '%': [18, [circ(4.5, 16.5, 3, 3, 12), seg([2, 0], [15, 21]), circ(12.5, 4.5, 3, 3, 12)]],
    '&': [16, [seg([14, 7], [9, 0], [4, 0], [1, 3], [1, 7], [4, 10], [10, 14], [11, 17], [9, 21], [5, 21], [3, 18], [3, 14], [6, 10], [15, 0])]],
    "'": [5, [seg([2.5, 21], [2.5, 15])]],
    '(': [8, [arc(9, 10.5, 6.5, 13, 125, 235, 10)]],
    ')': [8, [arc(-1, 10.5, 6.5, 13, -55, 55, 10)]],
    '*': [12, [seg([6, 17], [6, 5]), seg([1, 14], [11, 8]), seg([1, 8], [11, 14])]],
    '+': [15, [seg([7.5, 16], [7.5, 2]), seg([1, 9], [14, 9])]],
    ',': [6, [seg([3, 2], [3, 0], [1.5, -3])]],
    '-': [12, [seg([1, 9], [11, 9])]],
    '.': [6, [seg([2.5, 1], [3.5, 1], [3.5, 0], [2.5, 0], [2.5, 1])]],
    '/': [12, [seg([1, 0], [11, 21])]],
    '0': [13, [arc(6.5, 14.5, 5.5, 6.5, 0, 180, 8), seg([1, 14.5], [1, 6.5]), arc(6.5, 6.5, 5.5, 6.5, 180, 360, 8), seg([12, 6.5], [12, 14.5])]],
    '1': [10, [seg([2.5, 17], [6.5, 21], [6.5, 0])]],
    '2': [13, [arc(6.5, 15.5, 5.5, 5.5, 165, -20, 10), seg([11.6, 13.6], [1, 0], [12, 0])]],
    '3': [13, [arc(6.5, 16, 5.5, 5, 165, -90, 10), arc(6.5, 5.5, 5.5, 5.5, 90, -165, 10)]],
    '4': [14, [seg([10, 0], [10, 21], [1, 6], [13, 6])]],
    '5': [13, [seg([11, 21], [2, 21], [1.5, 12]), arc(6.5, 6.5, 5.5, 6.5, 135, -155, 10)]],
    '6': [13, [arc(7, 15, 5, 6, 15, 180, 8), seg([2, 15], [2, 6]), arc(6.5, 6, 5.5, 6, 180, 540, 12)]],
    '7': [13, [seg([1, 21], [12, 21], [4.5, 0])]],
    '8': [13, [circ(6.5, 16, 4.8, 5, 12), circ(6.5, 5.5, 5.5, 5.5, 14)]],
    '9': [13, [circ(6.5, 15, 5.5, 6, 12), seg([12, 15], [12, 6]), arc(6.5, 6, 5.5, 6, 0, -165, 8)]],
    ':': [6, [seg([2.5, 13], [3.5, 13], [3.5, 12], [2.5, 12], [2.5, 13]), seg([2.5, 1], [3.5, 1], [3.5, 0], [2.5, 0], [2.5, 1])]],
    ';': [6, [seg([2.5, 13], [3.5, 13], [3.5, 12], [2.5, 12], [2.5, 13]), seg([3, 2], [3, 0], [1.5, -3])]],
    '<': [14, [seg([12, 16], [2, 9], [12, 2])]],
    '=': [14, [seg([1, 12], [13, 12]), seg([1, 6], [13, 6])]],
    '>': [14, [seg([2, 16], [12, 9], [2, 2])]],
    '?': [13, [arc(6.5, 16, 5.2, 5, 175, -25, 10), seg([11.2, 13.8], [6.5, 9], [6.5, 6]), seg([6.5, 1.5], [6.5, 0])]],
    '@': [19, [arc(10, 10.5, 3.8, 4.5, 25, 340, 12), seg([13.8, 15], [13.8, 6]), arc(9.5, 10.5, 8.5, 10.5, -45, 295, 16)]],
    'A': [14, [seg([0.5, 0], [7, 21], [13.5, 0]), seg([2.8, 7], [11.2, 7])]],
    'B': [14, [seg([1.5, 0], [1.5, 21], [8.5, 21]), arc(8.5, 16, 4, 5, 90, -90, 8), seg([8.5, 11], [1.5, 11]), arc(8.5, 5.5, 4.5, 5.5, 90, -90, 8), seg([8.5, 0], [1.5, 0])]],
    'C': [14, [arc(8, 10.5, 6.5, 10.5, 35, 325, 14)]],
    'D': [15, [seg([1.5, 0], [1.5, 21], [7, 21]), arc(7, 10.5, 6.5, 10.5, 90, -90, 10), seg([7, 0], [1.5, 0])]],
    'E': [13, [seg([12, 21], [1.5, 21], [1.5, 0], [12, 0]), seg([1.5, 11], [9.5, 11])]],
    'F': [12, [seg([11, 21], [1.5, 21], [1.5, 0]), seg([1.5, 11], [9, 11])]],
    'G': [15, [arc(8, 10.5, 6.5, 10.5, 35, 360, 14), seg([14.5, 10.5], [14.5, 9], [9, 9])]],
    'H': [15, [seg([1.5, 21], [1.5, 0]), seg([13.5, 21], [13.5, 0]), seg([1.5, 11], [13.5, 11])]],
    'I': [6, [seg([3, 21], [3, 0])]],
    'J': [11, [seg([9.5, 21], [9.5, 5.5]), arc(5, 5.5, 4.5, 5.5, 0, -165, 8)]],
    'K': [14, [seg([1.5, 21], [1.5, 0]), seg([13, 21], [1.5, 8.5]), seg([5.5, 12.8], [13.5, 0])]],
    'L': [12, [seg([1.5, 21], [1.5, 0], [11.5, 0])]],
    'M': [18, [seg([1.5, 0], [1.5, 21], [9, 0], [16.5, 21], [16.5, 0])]],
    'N': [15, [seg([1.5, 0], [1.5, 21], [13.5, 0], [13.5, 21])]],
    'O': [16, [arc(8, 14, 6.5, 7, 0, 180, 10), seg([1.5, 14], [1.5, 7]), arc(8, 7, 6.5, 7, 180, 360, 10), seg([14.5, 7], [14.5, 14])]],
    'P': [14, [seg([1.5, 0], [1.5, 21], [8.5, 21]), arc(8.5, 15.75, 4.5, 5.25, 90, -90, 9), seg([8.5, 10.5], [1.5, 10.5])]],
    'Q': [16, [arc(8, 14, 6.5, 7, 0, 180, 10), seg([1.5, 14], [1.5, 7]), arc(8, 7, 6.5, 7, 180, 360, 10), seg([14.5, 7], [14.5, 14]), seg([9.5, 4.5], [15, -1.5])]],
    'R': [14, [seg([1.5, 0], [1.5, 21], [8.5, 21]), arc(8.5, 15.75, 4.5, 5.25, 90, -90, 9), seg([8.5, 10.5], [1.5, 10.5]), seg([7.5, 10.5], [13, 0])]],
    'S': [14, [arc(7, 16, 5.5, 5, 25, 270, 10), arc(7, 5.5, 5.8, 5.5, 90, -155, 10)]],
    'T': [14, [seg([0.5, 21], [13.5, 21]), seg([7, 21], [7, 0])]],
    'U': [15, [seg([1.5, 21], [1.5, 6.5]), arc(7.5, 6.5, 6, 6.5, 180, 360, 10), seg([13.5, 6.5], [13.5, 21])]],
    'V': [14, [seg([0.5, 21], [7, 0], [13.5, 21])]],
    'W': [20, [seg([1, 21], [5.5, 0], [10, 21], [14.5, 0], [19, 21])]],
    'X': [14, [seg([1, 21], [13, 0]), seg([13, 21], [1, 0])]],
    'Y': [14, [seg([1, 21], [7, 10.5], [13, 21]), seg([7, 10.5], [7, 0])]],
    'Z': [13, [seg([1, 21], [12, 21], [1, 0], [12, 0])]],
    '[': [7, [seg([5.5, 23], [2, 23], [2, -3], [5.5, -3])]],
    '\\': [12, [seg([1, 21], [11, 0])]],
    ']': [7, [seg([1.5, 23], [5, 23], [5, -3], [1.5, -3])]],
    '^': [12, [seg([2, 13], [6, 20], [10, 13])]],
    '_': [13, [seg([0, -2], [13, -2])]],
    '`': [7, [seg([2, 21], [5, 17])]],
    'a': [12, [arc(6.5, 11.5, 4, 2.5, 150, 0, 6), seg([10.5, 11.5], [10.5, 0]), arc(5.5, 4.5, 4.5, 4.5, 0, 360, 10)]],
    'b': [13, [seg([1.5, 21], [1.5, 0]), arc(6.5, 7, 5, 7, 180, -180, 12)]],
    'c': [11, [arc(6.5, 7, 5, 7, 35, 325, 12)]],
    'd': [13, [seg([11.5, 21], [11.5, 0]), arc(6.5, 7, 5, 7, 0, 360, 12)]],
    'e': [12, [seg([1, 7.5], [11, 7.5]), arc(6, 7, 5, 7, 0, 325, 12)]],
    'f': [8, [arc(6.5, 17.5, 3.5, 3.5, 25, 180, 6), seg([3, 17.5], [3, 0]), seg([0.5, 14], [6.5, 14])]],
    'g': [13, [seg([11.5, 14], [11.5, -2.5]), arc(6.5, -2.5, 5, 4.5, 0, -165, 8), circ(6.5, 7, 5, 7, 12)]],
    'h': [12, [seg([1.5, 21], [1.5, 0]), arc(6, 9, 4.5, 5, 180, 0, 8), seg([10.5, 9], [10.5, 0])]],
    'i': [5, [seg([2.5, 14], [2.5, 0]), seg([2.5, 19], [2.5, 17.5])]],
    'j': [6, [seg([4, 14], [4, -3]), arc(1.5, -3, 2.5, 3, 0, -160, 6), seg([4, 19], [4, 17.5])]],
    'k': [11, [seg([1.5, 21], [1.5, 0]), seg([10, 14], [1.5, 5.5]), seg([4.5, 8.7], [10.5, 0])]],
    'l': [5, [seg([2.5, 21], [2.5, 2]), arc(4.5, 2, 2, 2, 180, 290, 4)]],
    'm': [18, [seg([1.5, 14], [1.5, 0]), arc(5.25, 10, 3.75, 4, 180, 0, 7), seg([9, 10], [9, 0]), arc(12.75, 10, 3.75, 4, 180, 0, 7), seg([16.5, 10], [16.5, 0])]],
    'n': [12, [seg([1.5, 14], [1.5, 0]), arc(6, 9, 4.5, 5, 180, 0, 8), seg([10.5, 9], [10.5, 0])]],
    'o': [13, [arc(6.5, 9, 5, 5, 0, 180, 8), seg([1.5, 9], [1.5, 5]), arc(6.5, 5, 5, 5, 180, 360, 8), seg([11.5, 5], [11.5, 9])]],
    'p': [13, [seg([1.5, 14], [1.5, -7]), circ(6.5, 7, 5, 7, 12)]],
    'q': [13, [seg([11.5, 14], [11.5, -7]), circ(6.5, 7, 5, 7, 12)]],
    'r': [8, [seg([1.5, 14], [1.5, 0]), arc(5, 10, 3.5, 4, 180, 35, 6)]],
    's': [11, [arc(5.5, 10.75, 4.2, 3.25, 25, 270, 8), arc(5.5, 3.75, 4.5, 3.75, 90, -155, 8)]],
    't': [8, [seg([3, 19], [3, 2.5]), arc(5.5, 2.5, 2.5, 2.5, 180, 310, 5), seg([0.5, 14], [6.5, 14])]],
    'u': [12, [seg([1.5, 14], [1.5, 4.5]), arc(6, 4.5, 4.5, 4.5, 180, 360, 8), seg([10.5, 0], [10.5, 14])]],
    'v': [11, [seg([0.5, 14], [5.5, 0], [10.5, 14])]],
    'w': [16, [seg([0.5, 14], [4.2, 0], [8, 13], [11.8, 0], [15.5, 14])]],
    'x': [11, [seg([0.5, 14], [10.5, 0]), seg([10.5, 14], [0.5, 0])]],
    'y': [11, [seg([0.5, 14], [5.5, 0]), seg([10.5, 14], [3.5, -5.5], [1.5, -6.5])]],
    'z': [11, [seg([0.5, 14], [10.5, 14], [0.5, 0], [10.5, 0])]],
    '{': [9, [seg([6.5, 23], [4, 21.5], [4, 12], [1.5, 10], [4, 8], [4, -1.5], [6.5, -3])]],
    '|': [6, [seg([3, 23], [3, -4])]],
    '}': [9, [seg([2.5, 23], [5, 21.5], [5, 12], [7.5, 10], [5, 8], [5, -1.5], [2.5, -3])]],
    '~': [14, [arc(4.25, 10, 3.25, 2.5, 165, 0, 5), arc(9.75, 10, 3.25, 2.5, 180, 345, 5)]],

    // Common CAD symbols
    '°': [8, [circ(4, 18, 2.4, 2.4, 10)]],
    'Ø': [16, [arc(8, 14, 6.2, 7, 0, 180, 10), seg([1.8, 14], [1.8, 7]), arc(8, 7, 6.2, 7, 180, 360, 10), seg([14.2, 7], [14.2, 14]), seg([2, -1], [14, 22])]],
    'ø': [13, [circ(6.5, 7, 5, 6, 12), seg([1.5, -1], [11.5, 16])]],
    '±': [14, [seg([7, 18], [7, 6]), seg([1, 12], [13, 12]), seg([1, 2], [13, 2])]],
    '×': [14, [seg([2.5, 14.5], [11.5, 5.5]), seg([11.5, 14.5], [2.5, 5.5])]],
    '÷': [14, [seg([1, 9.5], [13, 9.5]), circ(7, 14.5, 1, 1, 6), circ(7, 4.5, 1, 1, 6)]],
    '²': [9, [arc(4.5, 18.5, 3, 2.5, 165, -20, 7), seg([7.2, 17.5], [1.5, 12], [7.5, 12])]],
    '³': [9, [arc(4.5, 19, 2.8, 2, 165, -90, 6), arc(4.5, 14.5, 2.8, 2.5, 90, -165, 6)]],
    'µ': [13, [seg([2, 14], [2, -6]), seg([2, 4.5]), arc(6, 4.5, 4, 4.5, 180, 360, 7), seg([10, 0], [10, 14])]],
    '•': [9, [circ(4.5, 9.5, 1.5, 1.5, 8), circ(4.5, 9.5, 0.5, 0.5, 4)]],
    '–': [14, [seg([1, 9], [13, 9])]],
    '—': [18, [seg([1, 9], [17, 9])]],
    '′': [6, [seg([3, 21], [2, 15])]],
    '″': [9, [seg([2.5, 21], [1.5, 15]), seg([6.5, 21], [5.5, 15])]],
    'Δ': [15, [seg([1, 0], [7.5, 20], [14, 0], [1, 0])]],
    'Ω': [16, [seg([1, 0], [5, 0]), arc(8, 12, 6, 9, 235, -55, 12), seg([11, 0], [15, 0])]],
    'Φ': [15, [seg([7.5, 21], [7.5, 0]), circ(7.5, 10.5, 5.5, 5.5, 12)]],
    'α': [13, [arc(5.5, 7, 4, 6, 30, 330, 10), seg([9.5, 12], [11.5, 0]), seg([9.5, 2], [11.5, 14])]],
    'β': [13, [seg([2, -5], [2, 16]), arc(6, 16, 4, 4.5, 180, -90, 8), arc(6.5, 5.5, 4.5, 5.5, 90, -150, 8)]],
    'θ': [13, [circ(6.5, 10.5, 5, 10.5, 12), seg([1.5, 10.5], [11.5, 10.5])]],
    'π': [14, [seg([1, 13], [13, 13]), seg([4.5, 13], [4.5, 0]), seg([9.5, 13], [9.5, 2], [11, 0])]],
    'φ': [13, [seg([6.5, 16], [6.5, -5]), circ(6.5, 7, 5, 6, 12)]],
    '≤': [14, [seg([12, 17], [2, 11], [12, 5]), seg([2, 1.5], [12, 1.5])]],
    '≥': [14, [seg([2, 17], [12, 11], [2, 5]), seg([2, 1.5], [12, 1.5])]],
    '≠': [14, [seg([1, 12], [13, 12]), seg([1, 6], [13, 6]), seg([3.5, 1.5], [10.5, 16.5])]],
    '≈': [14, [arc(4.25, 12.5, 3.25, 2, 165, 0, 5), arc(9.75, 12.5, 3.25, 2, 180, 345, 5), arc(4.25, 6.5, 3.25, 2, 165, 0, 5), arc(9.75, 6.5, 3.25, 2, 180, 345, 5)]],
  };

  // Fix tiny typo on µ above (ensure valid segments)
  BASE['µ'] = [13, [seg([2, 14], [2, -6]), seg([2, 4.5], [2, 4.5]), arc(6, 4.5, 4, 4.5, 180, 360, 7), seg([10, 0], [10, 14])]];

  // Profile-specific overrides for romans (serifs), isocp (ISO 3098 proportions), and txt (faceted/mono)
  const ROMAN_SERIFS = {
    'A': [seg([-1, 0], [2, 0]), seg([12, 0], [15, 0])],
    'B': [seg([0, 21], [1.5, 21]), seg([0, 0], [1.5, 0])],
    'D': [seg([0, 21], [1.5, 21]), seg([0, 0], [1.5, 0])],
    'E': [seg([0, 21], [1.5, 21]), seg([0, 0], [1.5, 0]), seg([12, 21], [12, 18]), seg([12, 0], [12, 3]), seg([9.5, 13], [9.5, 9])],
    'F': [seg([0, 21], [1.5, 21]), seg([0, 0], [3.5, 0]), seg([11, 21], [11, 18]), seg([9, 13], [9, 9])],
    'H': [seg([0, 21], [3, 21]), seg([12, 21], [15, 21]), seg([0, 0], [3, 0]), seg([12, 0], [15, 0])],
    'I': [seg([1, 21], [7, 21]), seg([4, 21], [4, 0]), seg([1, 0], [7, 0])],
    'K': [seg([0, 21], [3, 21]), seg([0, 0], [3, 0]), seg([11.5, 21], [14.5, 21]), seg([11.5, 0], [15, 0])],
    'L': [seg([0, 21], [3, 21]), seg([0, 0], [1.5, 0]), seg([11.5, 0], [11.5, 3])],
    'M': [seg([0, 21], [1.5, 21]), seg([16.5, 21], [18, 21]), seg([0, 0], [3, 0]), seg([15, 0], [18, 0])],
    'N': [seg([0, 21], [1.5, 21]), seg([12, 21], [15, 21]), seg([0, 0], [3, 0])],
    'P': [seg([0, 21], [1.5, 21]), seg([0, 0], [3.5, 0])],
    'R': [seg([0, 21], [1.5, 21]), seg([0, 0], [3.5, 0]), seg([12, 0], [14.5, 0])],
    'T': [seg([0.5, 21], [0.5, 18]), seg([13.5, 21], [13.5, 18]), seg([5, 0], [9, 0])],
    'X': [seg([0, 21], [3, 21]), seg([11, 21], [14, 21]), seg([0, 0], [3, 0]), seg([11, 0], [14, 0])],
    'Y': [seg([0, 21], [3, 21]), seg([11, 21], [14, 21]), seg([5, 0], [9, 0])],
    'Z': [seg([1, 21], [1, 18]), seg([12, 0], [12, 3])],
    '1': [seg([3, 0], [10, 0])],
    'i': [seg([1, 14], [2.5, 14]), seg([1, 0], [4, 0])],
    'l': [seg([1, 21], [2.5, 21]), seg([1, 0], [4, 0])],
  };

  // Profile metrics & rules:
  // xScale compresses/expands horizontal advance + x coords cleanly to match AutoCAD SHX text widths
  const PROFILES = {
    isocp: { scale: 0.94, slant: 0, widthMul: 0.066, mono: 0, facets: 0, serifs: false },
    isoct: { scale: 0.94, slant: 0.25, widthMul: 0.066, mono: 0, facets: 0, serifs: false },
    simplex: { scale: 0.98, slant: 0, widthMul: 0.068, mono: 0, facets: 0, serifs: false },
    romans: { scale: 1.00, slant: 0, widthMul: 0.062, mono: 0, facets: 0, serifs: true },
    italic: { scale: 0.98, slant: 0.26, widthMul: 0.064, mono: 0, facets: 0, serifs: true },
    txt: { scale: 0.96, slant: 0, widthMul: 0.072, mono: 0, facets: 1, serifs: false },
    monotxt: { scale: 0.96, slant: 0, widthMul: 0.072, mono: 15.5, facets: 1, serifs: false },
  };

  const CACHE = new Map();
  function glyphOf(ch, profileName) {
    const key = profileName + ':' + ch;
    let cached = CACHE.get(key);
    if (cached) return cached;
    const base = BASE[ch];
    if (!base) return null;
    const prof = PROFILES[profileName] || PROFILES.simplex;
    let adv = base[0];
    let strokes = base[1];
    if (prof.serifs && ROMAN_SERIFS[ch]) {
      if (ch === 'I') { adv = 8; strokes = ROMAN_SERIFS.I; }
      else strokes = [...strokes, ...ROMAN_SERIFS[ch]];
    }
    if (prof.facets && ch === '0') {
      strokes = [seg([1, 4], [1, 17], [4, 21], [9, 21], [12, 17], [12, 4], [9, 0], [4, 0], [1, 4])];
    }
    let sx = prof.scale;
    let ox = 0;
    if (prof.mono > 0) {
      sx = Math.min(prof.scale, (prof.mono - 2) / Math.max(adv, 1));
      ox = (prof.mono - adv * sx) / 2;
      adv = prof.mono;
    } else {
      adv = adv * sx;
    }
    if (prof.slant) {
      strokes = strokes.map((st) => st.map(([x, y]) => [x * sx + ox + y * prof.slant, y]));
    } else if (sx !== 1 || ox !== 0) {
      strokes = strokes.map((st) => st.map(([x, y]) => [x * sx + ox, y]));
    }
    cached = { adv, strokes };
    CACHE.set(key, cached);
    return cached;
  }

  const NAME_TO_PROFILE = {
    isocp: 'isocp', isocp2: 'isocp', isocp3: 'isocp', isocpeur: 'isocp', isoct: 'isoct', isoct2: 'isoct', isoct3: 'isoct',
    cadisocp: 'isocp',
    simplex: 'simplex', simplex8: 'simplex', complex: 'simplex', gothic: 'simplex', gothice: 'simplex', gothicg: 'simplex', gothici: 'simplex', gdt: 'simplex',
    cadsimplex: 'simplex',
    romans: 'romans', romand: 'romans', romant: 'romans', romanc: 'romans',
    cadromans: 'romans',
    italic: 'italic', italicc: 'italic', italict: 'italic', scriptc: 'italic', scripts: 'italic',
    txt: 'txt', monotxt: 'monotxt', cadtxt: 'txt',
  };

  function match(fontName, fontFile) {
    for (const raw0 of [fontName, fontFile]) {
      if (!raw0) continue;
      const raw = String(raw0).trim();
      if (!raw) continue;
      const norm = raw.replace(/^.*[\\/]/, '').replace(/\.(shx|ttf|otf|ttc)$/i, '').replace(/[\s_-]+/g, '').toLowerCase();
      if (NAME_TO_PROFILE[norm]) return NAME_TO_PROFILE[norm];
      if (/\.shx$/i.test(raw)) return 'simplex';
    }
    return null;
  }

  function canDraw(text) {
    const s = String(text == null ? '' : text);
    for (let i = 0; i < s.length; i++) {
      if (!BASE[s[i]]) return false;
    }
    return true;
  }

  function measure(text, h, profileName = 'simplex', wf = 1, fallbackCharMeasure = null) {
    const s = String(text == null ? '' : text);
    const sc = (h || 2.5) / CAP;
    const wMul = wf > 0 ? wf : 1;
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      const g = glyphOf(s[i], profileName);
      if (g) total += g.adv * sc * wMul;
      else if (fallbackCharMeasure) total += fallbackCharMeasure(s[i], h) * wMul;
      else total += 0.6 * (h || 2.5) * wMul;
    }
    return total;
  }

  // Emit transformed 2D polylines in the text primitive's baseline space (origin = pr.p, baseline rotated by rot)
  function layout(text, h, profileName = 'simplex', opt = {}) {
    const s = String(text == null ? '' : text);
    const H = h || 2.5;
    const sc = H / CAP;
    const wf = opt.wf > 0 ? opt.wf : 1;
    const prof = PROFILES[profileName] || PROFILES.simplex;
    const italicSkew = (opt.italic && !prof.slant) ? 0.22 : 0;
    const total = measure(s, H, profileName, wf);
    let xCur = opt.align === 'center' ? -total / 2 : opt.align === 'right' ? -total : 0;
    const rot = opt.rot || 0;
    const co = Math.cos(rot), si = Math.sin(rot);
    const ox = opt.x || 0, oy = opt.y || 0;
    const polylines = [];
    for (let i = 0; i < s.length; i++) {
      const g = glyphOf(s[i], profileName);
      if (!g) { xCur += 0.6 * H * wf; continue; }
      for (const st of g.strokes) {
        if (!st.length) continue;
        const pts = [];
        for (let j = 0; j < st.length; j++) {
          const lx = xCur + (st[j][0] + st[j][1] * italicSkew) * sc * wf;
          const ly = st[j][1] * sc;
          pts.push({ x: ox + lx * co - ly * si, y: oy + lx * si + ly * co });
        }
        polylines.push(pts);
      }
      xCur += g.adv * sc * wf;
    }
    return { polylines, width: total, strokeRatio: prof.widthMul };
  }

  const UI_NAMES = ['CAD ISOCP', 'CAD Romans', 'CAD Simplex', 'CAD Txt'];

  return { match, canDraw, measure, layout, UI_NAMES, CAP };
})();

if (typeof window !== 'undefined') window.SHXFonts = SHXFonts;
