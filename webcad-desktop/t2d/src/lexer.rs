// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Token helpers: numbers, `key=value` pairs and `at=x,y`.

use crate::ast::Kv;
use crate::entity::Point;
use crate::error::T2dError;

/// Finite number check (JS `isFinite`).
pub fn is_num(v: f64) -> bool {
    v.is_finite()
}

/// Parse a numeric string exactly like the JS engine (`Number(v)` with a finite check).
pub fn num_str(v: &str) -> Option<f64> {
    let s = v.trim();
    if s.is_empty() {
        return None;
    }
    if !valid_num(s) {
        return None;
    }
    s.parse::<f64>().ok().filter(|n| n.is_finite())
}

/// Strictly matches the JS number shape accepted by the DSL:
/// `[-+]?((\d+\.?\d*)|(\.\d+))([eE][-+]?\d+)?`.
fn valid_num(s: &str) -> bool {
    let b = s.as_bytes();
    let mut i = 0;
    if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
        i += 1;
    }
    let mut digits = 0;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
        digits += 1;
    }
    if i < b.len() && b[i] == b'.' {
        i += 1;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
            digits += 1;
        }
    }
    if digits == 0 {
        return false;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        i += 1;
        if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
            i += 1;
        }
        let mut ed = 0;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
            ed += 1;
        }
        if ed == 0 {
            return false;
        }
    }
    i == b.len()
}

/// Round to 6 decimals, like the JS `r6`.
pub fn r6(v: f64) -> f64 {
    let x = v * 1e6;
    // JS Math.round rounds half toward +Infinity.
    let r = if x.fract() == 0.5 { x.floor() + 1.0 } else { x.round() };
    r / 1e6
}

/// Parse `key=value` pairs. Mirrors the JS `parseKV` (ordered, later duplicates overwrite).
pub fn parse_kv(rest: &str) -> Result<Kv, T2dError> {
    let mut out = Kv::new();
    let s = rest.trim();
    let b = s.as_bytes();
    let mut i = 0usize;
    while i < b.len() {
        while i < b.len() && (b[i] as char).is_whitespace() {
            i += 1;
        }
        if i >= b.len() {
            break;
        }
        let tok_start = i;
        if !b[i].is_ascii_alphabetic() {
            return Err(unexpected(s, i));
        }
        i += 1;
        while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == b'_') {
            i += 1;
        }
        let key = s[tok_start..i].to_ascii_lowercase();
        if i >= b.len() || b[i] != b'=' {
            return Err(unexpected(s, tok_start));
        }
        i += 1;
        let value: String;
        if i < b.len() && (b[i] == b'"' || b[i] == b'\'') {
            let quote = b[i];
            let inner = i + 1;
            let mut j = inner;
            while j < b.len() && b[j] != quote {
                j += 1;
            }
            if j < b.len() {
                value = s[inner..j].to_string();
                i = j + 1;
            } else {
                /* unterminated quote: the JS regex falls back to the unquoted alternative */
                let vstart = i;
                while i < b.len() && !(b[i] as char).is_whitespace() {
                    i += 1;
                }
                value = s[vstart..i].to_string();
            }
        } else {
            let vstart = i;
            while i < b.len() && !(b[i] as char).is_whitespace() {
                i += 1;
            }
            value = s[vstart..i].to_string();
        }
        out.set(key, value);
    }
    Ok(out)
}

fn unexpected(s: &str, i: usize) -> T2dError {
    let mut end = s.len().min(i + 16);
    while end < s.len() && !s.is_char_boundary(end) {
        end += 1;
    }
    let start = if s.is_char_boundary(i) { i } else { 0 };
    T2dError::new(format!("unexpected token near \"{}\"", &s[start..end]))
}

/// Parse `at=x,y` (optional). Mirrors the JS `parseAt`.
pub fn parse_at(v: Option<&str>) -> Result<Point, T2dError> {
    let Some(v) = v else { return Ok(Point::new(0.0, 0.0)) };
    let s = v.trim();
    let parts: Vec<&str> = s.split(',').collect();
    if parts.len() == 2 {
        if let (Some(x), Some(y)) = (num_str(parts[0]), num_str(parts[1])) {
            return Ok(Point::new(x, y));
        }
    }
    Err(T2dError::new(format!("at= must be x,y (got \"{}\")", v)))
}
