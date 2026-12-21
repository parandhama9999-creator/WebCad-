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
/// (trimmed). Returns the number of pairs, or -1 when the input is not valid UTF-8.
static DXF_CODES: Cell<Vec<i32>> = Cell::new(Vec::new());
static DXF_OFFS: Cell<Vec<u32>> = Cell::new(Vec::new());
static DXF_LENS: Cell<Vec<u32>> = Cell::new(Vec::new());

fn trim_range(b: &[u8], mut s: usize, mut e: usize) -> (usize, usize) {
    while s < e && (b[s] == b' ' || b[s] == b'\t' || b[s] == b'\r') { s += 1; }
    while e > s && (b[e - 1] == b' ' || b[e - 1] == b'\t' || b[e - 1] == b'\r') { e -= 1; }
    (s, e)
}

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
        let (vs, ve) = trim_range(b, vs, ve);
        // parseInt semantics: leading integer, otherwise NaN -> use i32::MIN as "NaN"
        let mut k = cs; let mut neg = false; let mut val: i64 = 0; let mut any = false;
        if k < ce && (b[k] == b'-' || b[k] == b'+') { neg = b[k] == b'-'; k += 1; }
        while k < ce && b[k].is_ascii_digit() { val = (val * 10 + (b[k] - b'0') as i64).min(i32::MAX as i64); any = true; k += 1; }
        let code = if any { if neg { -(val as i32) } else { val as i32 } } else { i32::MIN };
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
    fn odd_trailing_line_is_dropped() { assert_eq!(dxf_tokenize_bytes(b"0\nLINE\n8").len(), 1); }
    #[test]
    fn non_numeric_code_is_nan() { assert_eq!(dxf_tokenize_bytes(b"xx\nA\n")[0].0, i32::MIN); }
}
