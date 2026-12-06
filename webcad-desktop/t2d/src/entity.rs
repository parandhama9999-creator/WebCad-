// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Drawing entities and profile descriptors, serialized exactly like the JS engine.

use serde::{Deserialize, Serialize};

/// A 2D point `{x, y}`.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

/// A drawing entity. Field order matches the JS output; the tag is `type`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Entity {
    Line {
        layer: String,
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
    },
    Circle {
        layer: String,
        cx: f64,
        cy: f64,
        r: f64,
    },
    Arc {
        layer: String,
        cx: f64,
        cy: f64,
        r: f64,
        a1: f64,
        a2: f64,
    },
    Pline {
        layer: String,
        closed: bool,
        pts: Vec<Point>,
        #[serde(skip_serializing_if = "Option::is_none")]
        bulges: Option<Vec<f64>>,
    },
}

impl Entity {
    pub fn layer(&self) -> Option<&str> {
        match self {
            Entity::Line { layer, .. }
            | Entity::Circle { layer, .. }
            | Entity::Arc { layer, .. }
            | Entity::Pline { layer, .. } => Some(layer),
        }
    }

    pub fn as_pline_pts(&self) -> Option<&[Point]> {
        match self {
            Entity::Pline { pts, .. } => Some(pts),
            _ => None,
        }
    }
}

/// A profile descriptor used by profile edits (`F`, `C`, `M`, `O`, `E`, `R`).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Profile {
    Circle {
        cx: f64,
        cy: f64,
        r: f64,
    },
    Rect {
        x: f64,
        y: f64,
        w: f64,
        h: f64,
        r: f64,
    },
    Slot {
        cx: f64,
        cy: f64,
        l: f64,
        w: f64,
        a: f64,
    },
    Poly {
        #[serde(skip_serializing_if = "Option::is_none")]
        cx: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        cy: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        n: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        r: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        a: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        pts: Option<Vec<Point>>,
    },
}

/// One built feature as reported in the final spec.
#[derive(Serialize, Clone, Debug)]
pub struct FeatureOut {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile: Option<Profile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layer: Option<String>,
}

/// A layer entry `{name, color}`.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Layer {
    pub name: String,
    pub color: i64,
}
