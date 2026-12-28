// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! Cadora core: dependency-free Rust compiled to WebAssembly with a plain C ABI
//! (no wasm-bindgen, no build tool beyond `cargo build --target wasm32-unknown-unknown`).
//! Every function works on buffers that JavaScript allocates with `cc_alloc` and fills through the
//! module's linear memory. Results are read back from static buffers through `*_ptr()` accessors.

use std::cell::UnsafeCell;

struct Cell<T>(UnsafeCell<T>);
// SAFETY: WebAssembly modules here are single-threaded.
unsafe impl<T> Sync for Cell<T> {}
impl<T> Cell<T> {
    const fn new(v: T) -> Self { Cell(UnsafeCell::new(v)) }
    #[allow(clippy::mut_from_ref)]
    fn get(&self) -> &mut T { unsafe { &mut *self.0.get() } }
}

#[no_mangle]
pub extern "C" fn cc_alloc(n: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(n.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}
#[no_mangle]
pub unsafe extern "C" fn cc_free(p: *mut u8, n: usize) { drop(Vec::from_raw_parts(p, 0, n.max(1))); }
#[no_mangle]
pub extern "C" fn cc_version() -> u32 { 1 }

/* ------------------------------ DXF tokenizer ------------------------------ */
/// Splits DXF text into (group code, value) pairs: codes as i32, values as UTF-8 byte ranges into the input
/// (trimmed; the values of text codes keep their spaces). Returns the number of pairs, or -1 when the input is
/// not valid UTF-8.
static DXF_CODES: Cell<Vec<i32>> = Cell::new(Vec::new());
static DXF_OFFS: Cell<Vec<u32>> = Cell::new(Vec::new());
static DXF_LENS: Cell<Vec<u32>> = Cell::new(Vec::new());

fn trim_range(b: &[u8], mut s: usize, mut e: usize) -> (usize, usize) {
    while s < e && (b[s] == b' ' || b[s] == b'\t' || b[s] == b'\r') { s += 1; }
    while e > s && (b[e - 1] == b' ' || b[e - 1] == b'\t' || b[e - 1] == b'\r') { e -= 1; }
    (s, e)
}

/// A text keeps its spaces, also at its start and end: only the carriage return of the line end is taken off.
fn text_range(b: &[u8], s: usize, e: usize) -> (usize, usize) { if e > s && b[e - 1] == b'\r' { (s, e - 1) } else { (s, e) } }
fn is_text_code(c: i32) -> bool { c == 1 || c == 3 || c == 1000 }

pub fn dxf_tokenize_bytes(b: &[u8]) -> Vec<(i32, u32, u32)> {
    // line starts
    let mut out = Vec::with_capacity(b.len() / 12);
    let mut pos = 0usize;
    let n = b.len();
    let next_line = |pos: &mut usize| -> Option<(usize, usize)> {
        if *pos > n { return None; }
        let s = *pos;
        let mut i = s;
        while i < n && b[i] != b'\n' { i += 1; }
        let e = i;
        *pos = i + 1;
        if s == n && e == n && *pos > n + 1 { return None; }
        Some((s, e))
    };
    loop {
        let Some((cs, ce)) = next_line(&mut pos) else { break };
        let Some((vs, ve)) = next_line(&mut pos) else { break };
        if pos > n + 1 { break; }
        let (cs, ce) = trim_range(b, cs, ce);
        // parseInt semantics: leading integer, otherwise NaN -> use i32::MIN as "NaN"
        let mut k = cs; let mut neg = false; let mut val: i64 = 0; let mut any = false;
        if k < ce && (b[k] == b'-' || b[k] == b'+') { neg = b[k] == b'-'; k += 1; }
        while k < ce && b[k].is_ascii_digit() { val = (val * 10 + (b[k] - b'0') as i64).min(i32::MAX as i64); any = true; k += 1; }
        let code = if any { if neg { -(val as i32) } else { val as i32 } } else { i32::MIN };
        let (vs, ve) = if is_text_code(code) { text_range(b, vs, ve) } else { trim_range(b, vs, ve) };
        out.push((code, vs as u32, (ve - vs) as u32));
    }
    out
}

#[no_mangle]
pub unsafe extern "C" fn dxf_tokenize(ptr: *const u8, len: usize) -> i32 {
    let b = std::slice::from_raw_parts(ptr, len);
    if std::str::from_utf8(b).is_err() { return -1; }
    let toks = dxf_tokenize_bytes(b);
    let (c, o, l) = (DXF_CODES.get(), DXF_OFFS.get(), DXF_LENS.get());
    c.clear(); o.clear(); l.clear();
    for (code, off, ln) in &toks { c.push(*code); o.push(*off); l.push(*ln); }
    toks.len() as i32
}
#[no_mangle]
pub extern "C" fn dxf_codes_ptr() -> *const i32 { DXF_CODES.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_offs_ptr() -> *const u32 { DXF_OFFS.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_lens_ptr() -> *const u32 { DXF_LENS.get().as_ptr() }

/* ------------------------- DXF entity fast lane ---------------------------- */
/// Entities that carry only a known set of group codes (LINE, CIRCLE, ARC, POINT, LWPOLYLINE) are parsed here,
/// straight from the tokens, so JavaScript never has to build string pairs for them. A group with any code,
/// value or shape this lane does not handle exactly like the JavaScript parser is left alone ("slow lane").
pub const T_LINE: u32 = 1;
pub const T_CIRCLE: u32 = 2;
pub const T_ARC: u32 = 3;
pub const T_POINT: u32 = 4;
pub const T_LWPOLY: u32 = 5;
pub const T_TEXT: u32 = 6;
pub const T_MTEXT: u32 = 7;
pub const T_INSERT: u32 = 8;
pub const NONE: u32 = u32::MAX;
pub const NSTRIDE: usize = 16; // f64 per record: color, trueColor, ltScale, lw, v0..v11
pub const USTRIDE: usize = 12; // u32 per record: start, end, type, layerId, ltId, handleOff, handleLen, extraId, segStart, segCount, byteStart, byteEnd

static R_NUM: Cell<Vec<f64>> = Cell::new(Vec::new());
static R_U32: Cell<Vec<u32>> = Cell::new(Vec::new());
static V_X: Cell<Vec<f64>> = Cell::new(Vec::new());
static V_Y: Cell<Vec<f64>> = Cell::new(Vec::new());
static V_B: Cell<Vec<f64>> = Cell::new(Vec::new());
static SEG_O: Cell<Vec<u32>> = Cell::new(Vec::new());
static SEG_L: Cell<Vec<u32>> = Cell::new(Vec::new());
static S_OFFS: Cell<Vec<u32>> = Cell::new(Vec::new());
static S_LENS: Cell<Vec<u32>> = Cell::new(Vec::new());

/// Strict decimal number: [+-]digits[.digits][e[+-]digits] (also ".5" and "5."). Anything else -> None.
pub fn strict_f64(b: &[u8]) -> Option<f64> {
    let n = b.len();
    if n == 0 { return None; }
    let mut i = 0;
    if b[i] == b'+' || b[i] == b'-' { i += 1; }
    let ds = i;
    while i < n && b[i].is_ascii_digit() { i += 1; }
    let mut digits = i - ds;
    if i < n && b[i] == b'.' { i += 1; let fs = i; while i < n && b[i].is_ascii_digit() { i += 1; } digits += i - fs; }
    if digits == 0 { return None; }
    if i < n && (b[i] == b'e' || b[i] == b'E') {
        i += 1;
        if i < n && (b[i] == b'+' || b[i] == b'-') { i += 1; }
        let es = i;
        while i < n && b[i].is_ascii_digit() { i += 1; }
        if i == es { return None; }
    }
    if i != n { return None; }
    std::str::from_utf8(b).ok()?.parse::<f64>().ok().filter(|v| v.is_finite())
}
fn strict_int(b: &[u8]) -> Option<i64> {
    let n = b.len();
    if n == 0 || n > 10 { return None; }
    let (neg, s) = if b[0] == b'-' { (true, 1) } else if b[0] == b'+' { (false, 1) } else { (false, 0) };
    if s == n { return None; }
    let mut v: i64 = 0;
    for &c in &b[s..] { if !c.is_ascii_digit() { return None; } v = v * 10 + (c - b'0') as i64; }
    Some(if neg { -v } else { v })
}

struct Interner<'a> { map: std::collections::HashMap<&'a [u8], u32>, offs: Vec<u32>, lens: Vec<u32>, base: *const u8 }
impl<'a> Interner<'a> {
    fn id(&mut self, s: &'a [u8]) -> u32 {
        if let Some(&i) = self.map.get(s) { return i; }
        let i = self.offs.len() as u32;
        self.map.insert(s, i);
        self.offs.push((s.as_ptr() as usize - self.base as usize) as u32);
        self.lens.push(s.len() as u32);
        i
    }
}

fn type_of(v: &[u8]) -> u32 {
    match v { b"LINE" => T_LINE, b"CIRCLE" => T_CIRCLE, b"ARC" => T_ARC, b"POINT" => T_POINT, b"LWPOLYLINE" => T_LWPOLY, b"TEXT" => T_TEXT, b"MTEXT" => T_MTEXT, b"INSERT" => T_INSERT, _ => 0 }
}

struct Spec { floats: &'static [i32], ints: &'static [i32], ignore: &'static [i32] }
fn spec_of(t: u32) -> Spec {
    match t {
        T_LINE => Spec { floats: &[10, 20, 30, 11, 21, 31], ints: &[], ignore: &[100, 39, 38] },
        T_CIRCLE => Spec { floats: &[10, 20, 30, 40], ints: &[], ignore: &[100, 39, 38] },
        T_ARC => Spec { floats: &[10, 20, 30, 40, 50, 51], ints: &[], ignore: &[100, 39, 38] },
        T_POINT => Spec { floats: &[10, 20, 30], ints: &[], ignore: &[100, 39, 38] },
        T_LWPOLY => Spec { floats: &[10, 20, 42, 40, 41, 43], ints: &[70, 90], ignore: &[100, 39, 38] },
        T_TEXT => Spec { floats: &[10, 20, 30, 11, 21, 31, 40, 41, 50, 51], ints: &[72, 73], ignore: &[100, 39, 38, 71] },
        T_MTEXT => Spec { floats: &[10, 20, 30, 40, 41, 42, 43, 44, 45, 46, 50, 11, 21, 31], ints: &[71, 72, 73, 63, 90], ignore: &[100, 39, 38] },
        _ => Spec { floats: &[10, 20, 30, 41, 42, 43, 44, 45, 50], ints: &[66, 70, 71], ignore: &[100, 39, 38] }, // INSERT
    }
}

/// Parses one group body (pairs p0..p1). Returns false when it must go to the slow lane.
#[allow(clippy::too_many_arguments)]
fn fast_group<'a>(b: &'a [u8], toks: &[(i32, u32, u32)], p0: usize, p1: usize, t: u32, it: &mut Interner<'a>, rec_n: &mut [f64; NSTRIDE], rec_u: &mut [u32; USTRIDE], vx: &mut Vec<f64>, vy: &mut Vec<f64>, vb: &mut Vec<f64>, seg_o: &mut Vec<u32>, seg_l: &mut Vec<u32>) -> bool {
    let val = |k: usize| -> &'a [u8] { let (_, o, l) = toks[k]; &b[o as usize..(o + l) as usize] };
    let sp = spec_of(t);
    let mut seen = [false; 6]; // 8, 6, 62, 420, 48, 370
    let mut have5 = false;
    let mut first = [0f64; 64];
    let mut have = [false; 64];
    let mut ifirst = [0i64; 40];
    let mut ihave = [false; 40];
    let (mut have7, mut have2, mut have1) = (false, false, false);
    let nv0 = vx.len();
    let sg0 = seg_o.len();
    let mut first1: Option<(u32, u32)> = None;
    for x in rec_n.iter_mut() { *x = f64::NAN; }
    rec_u[3] = NONE; rec_u[4] = NONE; rec_u[5] = 0; rec_u[6] = 0; rec_u[7] = NONE; rec_u[8] = sg0 as u32; rec_u[9] = 0;
    let mut ok = true;
    let mut elevation = 0f64; // code 38 of a polyline
    for k in p0..p1 {
        let code = toks[k].0;
        let v = val(k);
        if code == 38 && t == T_LWPOLY { match strict_f64(v) { Some(x) => { elevation = x; continue; } None => { ok = false; break; } } }
        if sp.ignore.contains(&code) { continue; }
        match code {
            5 => { if !have5 { if v.contains(&b'^') { ok = false; break; } have5 = true; rec_u[5] = toks[k].1; rec_u[6] = toks[k].2; } }
            8 => { if !seen[0] { if v.contains(&b'^') { ok = false; break; } seen[0] = true; rec_u[3] = it.id(v); } }
            6 => { if !seen[1] { if v.contains(&b'^') { ok = false; break; } seen[1] = true; rec_u[4] = it.id(v); } }
            7 if t == T_TEXT || t == T_MTEXT => { if !have7 { if v.contains(&b'^') { ok = false; break; } have7 = true; rec_u[7] = it.id(v); } }
            2 if t == T_INSERT => { if !have2 { if v.contains(&b'^') || v.is_empty() { ok = false; break; } have2 = true; rec_u[7] = it.id(v); } }
            1 if t == T_TEXT || t == T_MTEXT => { if !have1 { if v.contains(&b'^') { ok = false; break; } have1 = true; first1 = Some((toks[k].1, toks[k].2)); } }
            3 if t == T_MTEXT => { if v.contains(&b'^') { ok = false; break; } seg_o.push(toks[k].1); seg_l.push(toks[k].2); }
            62 | 420 | 48 | 370 => {
                let (slot, idx) = match code { 62 => (0usize, 2usize), 420 => (1, 3), 48 => (2, 4), _ => (3, 5) };
                if !seen[idx] { seen[idx] = true; match strict_f64(v) { Some(x) => rec_n[slot] = x, None => { ok = false; break; } } }
            }
            c if t == T_LWPOLY && (c == 10 || c == 20 || c == 42) => {
                match c {
                    10 => match strict_f64(v) { Some(x) => { vx.push(x); vy.push(0.0); vb.push(0.0); } None => { ok = false; break; } },
                    20 => { if vx.len() > nv0 { match strict_f64(v) { Some(x) => { let l = vy.len() - 1; vy[l] = x; } None => { ok = false; break; } } } }
                    _ => { if vx.len() > nv0 { match strict_f64(v) { Some(x) => { let l = vb.len() - 1; vb[l] = x; } None => { ok = false; break; } } } }
                }
            }
            c if sp.floats.contains(&c) => {
                let idx = (c - 10) as usize;
                if !have[idx] { have[idx] = true; match strict_f64(v) { Some(x) => first[idx] = x, None => { ok = false; break; } } }
            }
            c if sp.ints.contains(&c) => {
                let idx = (c - 60) as usize;
                if idx < 40 && !ihave[idx] { ihave[idx] = true; match strict_int(v) { Some(x) => ifirst[idx] = x, None => { ok = false; break; } } }
            }
            _ => { ok = false; break; }
        }
    }
    if !ok { vx.truncate(nv0); vy.truncate(nv0); vb.truncate(nv0); seg_o.truncate(sg0); seg_l.truncate(sg0); return false; }
    let g = |c: usize| -> f64 { let i = c - 10; if have[i] { first[i] } else { 0.0 } };
    let gi = |c: usize, d: i64| -> i64 { let i = c - 60; if ihave[i] { ifirst[i] } else { d } };
    let fail = |vx: &mut Vec<f64>, vy: &mut Vec<f64>, vb: &mut Vec<f64>, so: &mut Vec<u32>, sl: &mut Vec<u32>| { vx.truncate(nv0); vy.truncate(nv0); vb.truncate(nv0); so.truncate(sg0); sl.truncate(sg0); false };
    rec_n[14] = if t == T_LWPOLY { elevation } else { g(30) }; // how high the object lies (its first point); [15]: the second point of a line, the z scale of a reference
    match t {
        T_LINE => { rec_n[4] = g(10); rec_n[5] = g(20); rec_n[6] = g(11); rec_n[7] = g(21); rec_n[15] = g(31); }
        T_CIRCLE => { rec_n[4] = g(10); rec_n[5] = g(20); rec_n[6] = g(40); }
        T_ARC => { rec_n[4] = g(10); rec_n[5] = g(20); rec_n[6] = g(40); rec_n[7] = g(50); rec_n[8] = g(51); }
        T_POINT => { rec_n[4] = g(10); rec_n[5] = g(20); }
        T_LWPOLY => {
            let n = vx.len() - nv0;
            if n < 2 { return fail(vx, vy, vb, seg_o, seg_l); }
            rec_n[4] = nv0 as f64; rec_n[5] = n as f64; rec_n[6] = if gi(70, 0) & 1 == 1 { 1.0 } else { 0.0 };
        }
        T_TEXT => {
            if !have1 { /* get(g, 1, '') -> empty text */ } else if let Some((o, l)) = first1 { seg_o.push(o); seg_l.push(l); }
            rec_n[4] = g(10); rec_n[5] = g(20); rec_n[6] = g(11); rec_n[7] = g(21);
            rec_n[8] = if have[30] { first[30] } else { f64::NAN }; // code 40 -> h (NaN when absent)
            rec_n[9] = g(50);
            rec_n[10] = if have[31] { first[31] } else { f64::NAN }; // code 41 -> wf
            rec_n[11] = if have[1] { 1.0 } else { 0.0 }; // has11
            rec_n[12] = gi(72, 0) as f64; rec_n[13] = gi(73, 0) as f64;
        }
        T_MTEXT => {
            if let Some((o, l)) = first1 { seg_o.push(o); seg_l.push(l); }
            rec_n[4] = g(10); rec_n[5] = g(20);
            rec_n[6] = if have[30] { first[30] } else { f64::NAN }; // 40 -> h
            rec_n[7] = if have[31] { first[31] } else { 0.0 };     // 41 -> w
            rec_n[8] = g(50);
            rec_n[9] = if have[1] { 1.0 } else { 0.0 };            // has11
            rec_n[10] = g(11); rec_n[11] = g(21);
            rec_n[12] = gi(71, 1) as f64;
        }
        T_INSERT => {
            if have2 && gi(66, 0) != 0 { return fail(vx, vy, vb, seg_o, seg_l); }
            if !have2 { return fail(vx, vy, vb, seg_o, seg_l); }
            if gi(70, 1) > 1 || gi(71, 1) > 1 { return fail(vx, vy, vb, seg_o, seg_l); } // repeated in columns and rows
            rec_n[4] = g(10); rec_n[5] = g(20); rec_n[6] = g(30);
            rec_n[7] = if have[31] { first[31] } else { 1.0 }; // 41
            rec_n[8] = if have[32] { first[32] } else { 1.0 }; // 42
            rec_n[9] = g(50);
            rec_n[15] = if have[33] { first[33] } else { f64::NAN }; // 43
        }
        _ => return fail(vx, vy, vb, seg_o, seg_l),
    }
    rec_u[9] = (seg_o.len() - sg0) as u32;
    true
}

/// Tokenizes `ptr..len` and finds the fast-lane groups. Returns the token count (or -1 for invalid UTF-8).
#[no_mangle]
pub unsafe extern "C" fn dxf_parse(ptr: *const u8, len: usize) -> i32 {
    let b = std::slice::from_raw_parts(ptr, len);
    if std::str::from_utf8(b).is_err() { return -1; }
    let toks = dxf_tokenize_bytes(b);
    let (c, o, l) = (DXF_CODES.get(), DXF_OFFS.get(), DXF_LENS.get());
    c.clear(); o.clear(); l.clear();
    for (code, off, ln) in &toks { c.push(*code); o.push(*off); l.push(*ln); }
    let (rn, ru, vx, vy, vb) = (R_NUM.get(), R_U32.get(), V_X.get(), V_Y.get(), V_B.get());
    let (sgo, sgl) = (SEG_O.get(), SEG_L.get());
    rn.clear(); ru.clear(); vx.clear(); vy.clear(); vb.clear(); sgo.clear(); sgl.clear();
    let mut it = Interner { map: std::collections::HashMap::new(), offs: Vec::new(), lens: Vec::new(), base: b.as_ptr() };
    let n = toks.len();
    let mut p = 0usize;
    while p < n {
        if toks[p].0 != 0 { p += 1; continue; }
        let mut e = p + 1;
        while e < n && toks[e].0 != 0 { e += 1; }
        let tv = &b[toks[p].1 as usize..(toks[p].1 + toks[p].2) as usize];
        let t = type_of(tv);
        if t != 0 {
            let mut rn_ = [0f64; NSTRIDE];
            let mut ru_ = [0u32; USTRIDE];
            if fast_group(b, &toks, p + 1, e, t, &mut it, &mut rn_, &mut ru_, vx, vy, vb, sgo, sgl) {
                ru_[0] = p as u32; ru_[1] = e as u32; ru_[2] = t; ru_[10] = toks[p].1; ru_[11] = { let (_, o, l) = toks[e - 1]; o + l };
                rn.extend_from_slice(&rn_); ru.extend_from_slice(&ru_);
            }
        }
        p = e;
    }
    // interned layer and linetype strings: ids in the records index these tables
    let (so, sl) = (S_OFFS.get(), S_LENS.get());
    so.clear(); sl.clear(); so.extend_from_slice(&it.offs); sl.extend_from_slice(&it.lens);
    n as i32
}
#[no_mangle]
pub extern "C" fn dxf_rec_count() -> u32 { (R_U32.get().len() / USTRIDE) as u32 }
#[no_mangle]
pub extern "C" fn dxf_rec_num_ptr() -> *const f64 { R_NUM.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_rec_u32_ptr() -> *const u32 { R_U32.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_vx_ptr() -> *const f64 { V_X.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_vy_ptr() -> *const f64 { V_Y.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_vb_ptr() -> *const f64 { V_B.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_seg_count() -> u32 { SEG_O.get().len() as u32 }
#[no_mangle]
pub extern "C" fn dxf_seg_offs_ptr() -> *const u32 { SEG_O.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_seg_lens_ptr() -> *const u32 { SEG_L.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_str_count() -> u32 { S_OFFS.get().len() as u32 }
#[no_mangle]
pub extern "C" fn dxf_str_offs_ptr() -> *const u32 { S_OFFS.get().as_ptr() }
#[no_mangle]
pub extern "C" fn dxf_str_lens_ptr() -> *const u32 { S_LENS.get().as_ptr() }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tokenizes_pairs() {
        let t = dxf_tokenize_bytes(b"0\r\nSECTION\r\n  2 \r\nENTITIES\r\n0\nEOF\n");
        assert_eq!(t.len(), 3);
        assert_eq!(t[0].0, 0); assert_eq!(t[1].0, 2); assert_eq!(t[2].0, 0);
    }
    #[test]
    fn texts_keep_their_spaces() {
        let b = b"  3\r\n  one \r\n1\n two  \n1000\r\n \r\n  8\r\n  LAY  \r\n";
        let v: Vec<&[u8]> = dxf_tokenize_bytes(b).iter().map(|t| &b[t.1 as usize..(t.1 + t.2) as usize]).collect();
        assert_eq!(v, vec![&b"  one "[..], &b" two  "[..], &b" "[..], &b"LAY"[..]]);
    }
    #[test]
    fn odd_trailing_line_is_dropped() { assert_eq!(dxf_tokenize_bytes(b"0\nLINE\n8").len(), 1); }
    #[test]
    fn non_numeric_code_is_nan() { assert_eq!(dxf_tokenize_bytes(b"xx\nA\n")[0].0, i32::MIN); }

    #[test]
    fn strict_numbers() {
        for (t, v) in [("1.5", 1.5), ("-.5", -0.5), ("5.", 5.0), ("+2", 2.0), ("1e3", 1000.0), ("1.5E-2", 0.015), ("0", 0.0)] { assert_eq!(strict_f64(t.as_bytes()), Some(v), "{}", t); }
        for t in ["", "abc", "1.5abc", "1e", "0x10", "inf", "nan", "--1", "."] { assert_eq!(strict_f64(t.as_bytes()), None, "{}", t); }
    }
    fn run(txt: &str) -> (u32, Vec<f64>, Vec<u32>) {
        // The static Cell buffers are single-threaded for WebAssembly; serialize native unit tests.
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let n = unsafe { dxf_parse(txt.as_ptr(), txt.len()) };
        assert!(n >= 0);
        (dxf_rec_count(), R_NUM.get().clone(), R_U32.get().clone())
    }
    #[test]
    fn fast_line_and_slow_extrusion() {
        let (n, num, u) = run("0\nLINE\n8\nA\n10\n1\n20\n2\n11\n3\n21\n4\n0\nLINE\n8\nA\n210\n1\n0\nCIRCLE\n10\n5\n20\n6\n40\n7\n");
        assert_eq!(n, 2);
        assert_eq!(&num[4..8], &[1.0, 2.0, 3.0, 4.0]);
        assert_eq!(u[2], T_LINE); assert_eq!(u[USTRIDE + 2], T_CIRCLE);
        assert_eq!(&num[NSTRIDE + 4..NSTRIDE + 7], &[5.0, 6.0, 7.0]);
    }
    #[test]
    fn heights() {
        let (n, num, _) = run("0\nLINE\n10\n1\n20\n2\n30\n7\n11\n3\n21\n4\n31\n9\n0\nCIRCLE\n10\n5\n20\n6\n30\n-3\n40\n7\n0\nLWPOLYLINE\n38\n12.5\n10\n0\n20\n0\n10\n5\n20\n5\n0\nINSERT\n2\nB\n10\n1\n20\n1\n30\n4\n43\n2\n");
        assert_eq!(n, 4);
        assert_eq!(&num[14..16], &[7.0, 9.0]);
        assert_eq!(num[NSTRIDE + 14], -3.0);
        assert_eq!(num[2 * NSTRIDE + 14], 12.5);
        assert_eq!((num[3 * NSTRIDE + 6], num[3 * NSTRIDE + 15]), (4.0, 2.0));
    }
    #[test]
    fn repeated_reference_is_read_by_the_slow_lane() {
        let (n, _, _) = run("0\nINSERT\n2\nB\n70\n1\n71\n1\n0\nINSERT\n2\nB\n70\n3\n71\n2\n44\n10\n45\n20\n0\nINSERT\n2\nB\n71\n2\n");
        assert_eq!(n, 1);
    }
    #[test]
    fn lwpolyline_needs_two_vertices() {
        let (n, _, _) = run("0\nLWPOLYLINE\n90\n1\n10\n0\n20\n0\n0\nLWPOLYLINE\n70\n1\n10\n0\n20\n0\n10\n5\n20\n5\n42\n0.5\n");
        assert_eq!(n, 1);
    }
}
