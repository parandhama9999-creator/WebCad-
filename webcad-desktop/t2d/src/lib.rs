// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! WebCAD T2D DSL engine (pure Rust). See docs/t2d-dsl-spec.md.
//!
//! The JS engine in `webcad/js/t2d-dsl.js` remains the reference implementation and
//! fallback; this crate reproduces its deterministic parser and geometry builder.

pub mod ast;
pub mod build;
pub mod entity;
pub mod error;
pub mod geom;
pub mod lexer;
pub mod parser;

use serde::Serialize;

use build::{build, BuildOutcome, Solid};
use entity::{Entity, FeatureOut, Layer};
use error::T2dError;

/// Flat result returned by the `t2d_execute` Tauri command.
#[derive(Serialize, Clone, Debug)]
pub struct T2dResult {
    pub ok: bool,
    pub dsl: String,
    pub units: String,
    pub layers: Vec<Layer>,
    pub entities: Vec<Entity>,
    pub expected: Vec<serde_json::Value>,
    pub assumptions: Vec<String>,
    pub questions: Vec<String>,
    pub warnings: Vec<String>,
    pub solids: Vec<Solid>,
    pub features: Vec<FeatureOut>,
    #[serde(rename = "check")]
    pub check: bool,
}

/// Build a DSL text, flattening the outcome for the Tauri command.
pub fn execute_dsl(dsl: &str) -> Result<T2dResult, T2dError> {
    match build(dsl) {
        BuildOutcome::Ok(o) => Ok(T2dResult {
            ok: true,
            dsl: o.dsl,
            units: o.spec.units,
            layers: o.spec.layers,
            entities: o.spec.entities,
            expected: o.spec.expected,
            assumptions: o.assumptions,
            questions: o.questions,
            warnings: o.warnings,
            solids: o.spec.solids,
            features: o.spec.features,
            check: o.spec.check,
        }),
        BuildOutcome::Err(e) => Err(T2dError::new(e.errors.join("; "))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slot_is_one_closed_pline() {
        let r = execute_dsl("P slot l=100 w=20").expect("slot builds");
        assert_eq!(r.entities.len(), 1);
        match &r.entities[0] {
            Entity::Pline { closed, pts, bulges, .. } => {
                assert!(*closed);
                assert_eq!(pts.len(), 4);
                assert_eq!(bulges.as_deref(), Some(&[0.0, 1.0, 0.0, 1.0][..]));
            }
            other => panic!("expected pline, got {:?}", other),
        }
    }

    #[test]
    fn rejects_empty_input() {
        assert!(execute_dsl("").is_err());
    }
}
