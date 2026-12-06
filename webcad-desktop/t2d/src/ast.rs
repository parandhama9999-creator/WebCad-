// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Parsed DSL commands.

/// Ordered key/value map. Later duplicates overwrite the value in place, like a JS object.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Kv {
    entries: Vec<(String, String)>,
}

impl Kv {
    pub fn new() -> Self {
        Self { entries: Vec::new() }
    }

    pub fn set(&mut self, key: impl Into<String>, value: impl Into<String>) {
        let key = key.into();
        let value = value.into();
        if let Some(e) = self.entries.iter_mut().find(|(k, _)| *k == key) {
            e.1 = value;
        } else {
            self.entries.push((key, value));
        }
    }

    pub fn get(&self, key: &str) -> Option<&str> {
        self.entries.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
    }

    pub fn contains(&self, key: &str) -> bool {
        self.entries.iter().any(|(k, _)| k == key)
    }

    pub fn keys(&self) -> impl Iterator<Item = &str> {
        self.entries.iter().map(|(k, _)| k.as_str())
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PSub {
    Line,
    Rect,
    Circle,
    Slot,
    Poly,
}

impl PSub {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "line" => Some(Self::Line),
            "rect" => Some(Self::Rect),
            "circle" => Some(Self::Circle),
            "slot" => Some(Self::Slot),
            "poly" => Some(Self::Poly),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Line => "line",
            Self::Rect => "rect",
            Self::Circle => "circle",
            Self::Slot => "slot",
            Self::Poly => "poly",
        }
    }

    pub const ALL: [&'static str; 5] = ["line", "rect", "circle", "slot", "poly"];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HSub {
    Polar,
    Grid,
    Linear,
}

impl HSub {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "polar" => Some(Self::Polar),
            "grid" => Some(Self::Grid),
            "linear" => Some(Self::Linear),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Polar => "polar",
            Self::Grid => "grid",
            Self::Linear => "linear",
        }
    }

    pub const ALL: [&'static str; 3] = ["polar", "grid", "linear"];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BoolMode {
    Union,
    Subtract,
    Intersect,
}

impl BoolMode {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "union" => Some(Self::Union),
            "subtract" => Some(Self::Subtract),
            "intersect" => Some(Self::Intersect),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Union => "union",
            Self::Subtract => "subtract",
            Self::Intersect => "intersect",
        }
    }
}

#[derive(Clone, Debug)]
pub enum Command {
    U { units: String, line: usize },
    X { line: usize },
    A { text: String, line: usize },
    Q { text: String, line: usize },
    P { sub: PSub, kv: Kv, line: usize },
    H { sub: HSub, kv: Kv, line: usize },
    B { mode: BoolMode, kv: Kv, line: usize },
    T { name: String, kv: Kv, line: usize },
    /// `F`, `C`, `M`, `O`, `E`, `R`
    Edit { op: char, kv: Kv, line: usize },
}

impl Command {
    pub fn line(&self) -> usize {
        match self {
            Command::U { line, .. }
            | Command::X { line }
            | Command::A { line, .. }
            | Command::Q { line, .. }
            | Command::P { line, .. }
            | Command::H { line, .. }
            | Command::B { line, .. }
            | Command::T { line, .. }
            | Command::Edit { line, .. } => *line,
        }
    }
}
