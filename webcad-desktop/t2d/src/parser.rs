// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Line parser: DSL text -> commands. Mirrors `parseLine`/`parse` in the JS engine.

use crate::ast::{BoolMode, Command, HSub, Kv, PSub};
use crate::error::T2dError;
use crate::lexer::parse_kv;

#[derive(Clone, Copy)]
pub struct TemplateDef {
    pub keys: &'static [&'static str],
    pub required: &'static [&'static str],
}

pub fn template_def(name: &str) -> Option<TemplateDef> {
    let (keys, required): (&'static [&'static str], &'static [&'static str]) = match name {
        "flange" => (&["od", "bore", "n", "d", "pcd"], &["od", "bore", "n", "d", "pcd"]),
        "plate" => (&["w", "h", "n", "d", "m"], &["w", "h", "n", "d"]),
        "lbracket" => (&["w", "h", "t", "n", "d"], &["w", "h", "t"]),
        "shaft" => (&["d1", "l1", "d2", "l2"], &["d1", "l1", "d2", "l2"]),
        "gasket" => (&["od", "id", "t", "n", "d", "pcd"], &["od", "id", "t"]),
        "room" => (&["w", "d", "wall", "door", "window"], &["w", "d"]),
        _ => return None,
    };
    Some(TemplateDef { keys, required })
}

pub const TEMPLATE_NAMES: [&str; 6] = ["flange", "plate", "lbracket", "shaft", "gasket", "room"];

fn allowed_keys(op: char) -> Option<&'static [&'static str]> {
    match op {
        'F' => Some(&["r"]),
        'C' => Some(&["d"]),
        'M' => Some(&["axis"]),
        'O' => Some(&["d"]),
        'E' => Some(&["h"]),
        'R' => Some(&["a", "axis"]),
        'B' => Some(&["a", "b"]),
        _ => None,
    }
}

fn sub_keys_p(sub: PSub) -> &'static [&'static str] {
    match sub {
        PSub::Line => &["x1", "y1", "x2", "y2"],
        PSub::Rect => &["w", "h", "at", "r"],
        PSub::Circle => &["d", "r", "at"],
        PSub::Slot => &["l", "w", "at", "a"],
        PSub::Poly => &["n", "r", "at", "a"],
    }
}

fn sub_keys_h(sub: HSub) -> &'static [&'static str] {
    match sub {
        HSub::Polar => &["n", "d", "pcd", "at", "a"],
        HSub::Grid => &["rows", "cols", "d", "dx", "dy", "at"],
        HSub::Linear => &["n", "d", "dx", "at", "a"],
    }
}

pub fn unknown_keys(kv: &Kv, allowed: &[&str], what: &str) -> Result<(), T2dError> {
    for k in kv.keys() {
        if !allowed.contains(&k) {
            return Err(T2dError::new(format!("{}: unknown key \"{}\"", what, k)));
        }
    }
    Ok(())
}

/// One parsed line. `Err` carries the bare message (the caller prefixes `line N:`).
pub fn parse_line(raw: &str, line_no: usize) -> Result<Option<Command>, T2dError> {
    let line = raw.trim();
    if line.is_empty() || line.starts_with(';') || line.starts_with('#') {
        return Ok(None);
    }
    let b = line.as_bytes();

    // A "text" / Q 'text'  (uppercase only, like the JS regex without the i flag)
    if b[0] == b'A' || b[0] == b'Q' {
        let mut i = 1;
        let ws = i;
        while i < b.len() && (b[i] as char).is_whitespace() {
            i += 1;
        }
        if i > ws {
            let quote = b.get(i).copied();
            if quote == Some(b'"') || quote == Some(b'\'') {
                let q = quote.unwrap();
                let start = i + 1;
                let mut j = start;
                while j < b.len() && b[j] != q {
                    j += 1;
                }
                if j < b.len() && line[j + 1..].trim().is_empty() {
                    let text = line[start..j].to_string();
                    return Ok(Some(if b[0] == b'A' {
                        Command::A { text, line: line_no }
                    } else {
                        Command::Q { text, line: line_no }
                    }));
                }
            }
        }
    }

    // U mm|m|in
    {
        let mut i = 0;
        if b[i].eq_ignore_ascii_case(&b'U') {
            i += 1;
            let ws = i;
            while i < b.len() && (b[i] as char).is_whitespace() {
                i += 1;
            }
            if i > ws {
                let rest = line[i..].trim();
                let low = rest.to_ascii_lowercase();
                if low == "mm" || low == "m" || low == "in" {
                    return Ok(Some(Command::U { units: low, line: line_no }));
                }
            }
        }
    }

    // X
    if b[0].eq_ignore_ascii_case(&b'X') && line[1..].trim().is_empty() {
        return Ok(Some(Command::X { line: line_no }));
    }

    // P <sub> ...
    if b[0].eq_ignore_ascii_case(&b'P') {
        if let Some((word, rest)) = word_after(b, 1) {
            let sub_low = word.to_ascii_lowercase();
            match PSub::parse(&sub_low) {
                Some(sub) => {
                    let kv = parse_kv(rest)?;
                    unknown_keys(&kv, sub_keys_p(sub), &format!("P {}", sub.as_str()))?;
                    return Ok(Some(Command::P { sub, kv, line: line_no }));
                }
                None => return Err(T2dError::new(format!("P: unknown profile \"{}\" (use {})", word, PSub::ALL.join(", ")))),
            }
        }
    }

    // H <sub> ...
    if b[0].eq_ignore_ascii_case(&b'H') {
        if let Some((word, rest)) = word_after(b, 1) {
            let sub_low = word.to_ascii_lowercase();
            match HSub::parse(&sub_low) {
                Some(sub) => {
                    let kv = parse_kv(rest)?;
                    unknown_keys(&kv, sub_keys_h(sub), &format!("H {}", sub.as_str()))?;
                    return Ok(Some(Command::H { sub, kv, line: line_no }));
                }
                None => return Err(T2dError::new(format!("H: unknown pattern \"{}\" (use {})", word, HSub::ALL.join(", ")))),
            }
        }
    }

    // B union|subtract|intersect
    if b[0].eq_ignore_ascii_case(&b'B') {
        if let Some((word, rest)) = word_after(b, 1) {
            if let Some(mode) = BoolMode::parse(&word.to_ascii_lowercase()) {
                let kv = parse_kv(rest)?;
                unknown_keys(&kv, allowed_keys('B').unwrap_or(&[]), "B")?;
                return Ok(Some(Command::B { mode, kv, line: line_no }));
            }
        }
    }

    // T <name> ...
    if b[0].eq_ignore_ascii_case(&b'T') {
        if let Some((word, rest)) = template_name_after(b, 1) {
            let name = word.to_ascii_lowercase();
            if template_def(&name).is_some() {
                let kv = parse_kv(rest)?;
                unknown_keys(&kv, template_def(&name).map(|d| d.keys).unwrap_or(&[]), &format!("T {}", name))?;
                return Ok(Some(Command::T { name, kv, line: line_no }));
            }
            return Err(T2dError::new(format!("T: unknown template \"{}\" (use {})", word, TEMPLATE_NAMES.join(", "))));
        }
    }

    // F C M O E R
    let first = b[0].to_ascii_uppercase();
    if [b'F', b'C', b'M', b'O', b'E', b'R'].contains(&first) {
        if word_boundary(b, 1) {
            let op = first as char;
            let kv = parse_kv(&line[1..])?;
            unknown_keys(&kv, allowed_keys(op).unwrap_or(&[]), &op.to_string())?;
            return Ok(Some(Command::Edit { op, kv, line: line_no }));
        }
    }

    Err(T2dError::new(format!("unknown feature \"{}\"", prefix40(line))))
}

fn prefix40(s: &str) -> String {
    s.chars().take(40).collect()
}

fn word_boundary(b: &[u8], i: usize) -> bool {
    i >= b.len() || !(b[i].is_ascii_alphanumeric() || b[i] == b'_')
}

/// Skip whitespace after `pos` and read ASCII letters (the `[a-z]+` of the P/H regexes).
/// Returns the word and the rest of the line, or None when there is no word or no boundary.
fn word_after<'a>(b: &'a [u8], pos: usize) -> Option<(&'a str, &'a str)> {
    let s = std::str::from_utf8(b).ok()?;
    let mut i = pos;
    while i < b.len() && (b[i] as char).is_whitespace() {
        i += 1;
    }
    if i == pos || i >= b.len() || !b[i].is_ascii_alphabetic() {
        return None;
    }
    let start = i;
    while i < b.len() && b[i].is_ascii_alphabetic() {
        i += 1;
    }
    if !word_boundary(b, i) {
        return None;
    }
    Some((&s[start..i], &s[i..]))
}

/// Template names: `[a-z][a-z0-9_-]*`.
fn template_name_after<'a>(b: &'a [u8], pos: usize) -> Option<(&'a str, &'a str)> {
    let s = std::str::from_utf8(b).ok()?;
    let mut i = pos;
    while i < b.len() && (b[i] as char).is_whitespace() {
        i += 1;
    }
    if i == pos || i >= b.len() || !b[i].is_ascii_alphabetic() {
        return None;
    }
    let start = i;
    i += 1;
    while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == b'_' || b[i] == b'-') {
        i += 1;
    }
    if !word_boundary(b, i) {
        return None;
    }
    Some((&s[start..i], &s[i..]))
}

/// Result of parsing a whole DSL text.
#[derive(Clone, Debug)]
pub struct Parsed {
    pub ok: bool,
    pub commands: Vec<Command>,
    pub errors: Vec<String>,
    pub lines: Vec<String>,
}

pub fn parse(text: &str) -> Parsed {
    let normalized = text.replace('\r', "");
    let lines: Vec<String> = normalized.split('\n').map(|s| s.to_string()).collect();
    let mut commands = Vec::new();
    let mut errors = Vec::new();
    for (i, line) in lines.iter().enumerate() {
        match parse_line(line, i + 1) {
            Ok(Some(c)) => commands.push(c),
            Ok(None) => {}
            Err(e) => errors.push(format!("line {}: {}", i + 1, e.message)),
        }
    }
    if commands.is_empty() && errors.is_empty() {
        errors.push("the reply contained no DSL features".to_string());
    }
    Parsed { ok: errors.is_empty(), commands, errors, lines }
}
