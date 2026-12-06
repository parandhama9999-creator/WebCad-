// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Error type shared by the parser, builder and Tauri command.

/// An engine error. `line` is 1-based when the error belongs to a DSL line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct T2dError {
    pub line: Option<usize>,
    pub message: String,
}

impl T2dError {
    pub fn new(message: impl Into<String>) -> Self {
        Self { line: None, message: message.into() }
    }

    pub fn at(line: usize, message: impl Into<String>) -> Self {
        Self { line: Some(line), message: message.into() }
    }
}

impl std::fmt::Display for T2dError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.line {
            Some(n) => write!(f, "line {}: {}", n, self.message),
            None => write!(f, "{}", self.message),
        }
    }
}

impl std::error::Error for T2dError {}

impl From<std::io::Error> for T2dError {
    fn from(e: std::io::Error) -> Self {
        Self::new(e.to_string())
    }
}

impl From<serde_json::Error> for T2dError {
    fn from(e: serde_json::Error) -> Self {
        Self::new(e.to_string())
    }
}
