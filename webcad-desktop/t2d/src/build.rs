// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Build pipeline: commands -> features, entities, expected checks, assumptions.
//! Mirrors `build()` and the template builders of the JS engine.

use std::collections::{HashMap, HashSet};
use std::f64::consts::PI;

use serde::Serialize;
use serde_json::{json, Value};

use crate::ast::{BoolMode, Command, HSub, Kv, PSub};
use crate::entity::{Entity, FeatureOut, Layer, Point, Profile};
use crate::error::T2dError;
use crate::geom::{
    add, area_of_ent, centroid_of, chamfer_profile, circle_ent, circle_part, closed_pline, dist, fillet_profile,
    flatten_pline, hole_entities, grid_centres, is_closed, line_ent, linear_centres, mirror_entity, mirror_profile,
    mul, offset_profile, p, polar_centres, poly_points, polygon_part, profile_area, rect_part, rot, slot_part, unit,
    sub, DEG, EPS, TAU, TOL,
};
use crate::lexer::{num_str, parse_at, r6};
use crate::parser::{parse, template_def};

/* ================================ solids ================================ */

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Solid {
    pub kind: String,
    pub sid: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile: Option<Entity>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_meta: Option<Profile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub h: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub holes: Option<Vec<Entity>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub angle: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub axis: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub a: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub b: Option<usize>,
}

impl Solid {
    fn extrude(profile: Entity, meta: Option<Profile>, h: f64, holes: Vec<Entity>) -> Self {
        Self {
            kind: "extrude".into(),
            sid: 0,
            profile: Some(profile),
            profile_meta: meta,
            h: Some(h),
            holes: Some(holes),
            layer: Some("SOLID".into()),
            angle: None,
            axis: None,
            mode: None,
            a: None,
            b: None,
        }
    }
    fn revolve(profile: Entity, meta: Option<Profile>, angle: f64, axis: String) -> Self {
        Self {
            kind: "revolve".into(),
            sid: 0,
            profile: Some(profile),
            profile_meta: meta,
            h: None,
            holes: None,
            layer: Some("SOLID".into()),
            angle: Some(angle),
            axis: Some(axis),
            mode: None,
            a: None,
            b: None,
        }
    }
    fn boolean(mode: BoolMode, a: usize, b: usize) -> Self {
        Self {
            kind: "boolean".into(),
            sid: 0,
            profile: None,
            profile_meta: None,
            h: None,
            holes: None,
            layer: Some("SOLID".into()),
            angle: None,
            axis: None,
            mode: Some(mode.as_str().into()),
            a: Some(a),
            b: Some(b),
        }
    }
}

fn profile_area_opt(prof: Option<&Profile>) -> f64 {
    prof.map(profile_area).unwrap_or(0.0)
}

fn solid_volume(s: &Solid, by_id: &HashMap<usize, f64>) -> f64 {
    match s.kind.as_str() {
        "boolean" => {
            let a = s.a.and_then(|x| by_id.get(&x)).copied().unwrap_or(0.0);
            let b = s.b.and_then(|x| by_id.get(&x)).copied().unwrap_or(0.0);
            match s.mode.as_deref() {
                Some("union") => a + b,
                Some("subtract") => (a - b).max(0.0),
                _ => a.min(b),
            }
        }
        "extrude" => {
            let mut a = profile_area_opt(s.profile_meta.as_ref());
            if a == 0.0 {
                if let Some(pr) = &s.profile {
                    match pr {
                        Entity::Circle { r, .. } => a = PI * r * r,
                        Entity::Pline { .. } => a = area_of_ent(pr),
                        _ => {}
                    }
                }
            }
            for h in s.holes.as_deref().unwrap_or(&[]) {
                if let Entity::Circle { r, .. } = h {
                    a -= PI * r * r;
                }
            }
            a.max(0.0) * s.h.unwrap_or(0.0).abs()
        }
        "revolve" => {
            let meta = s.profile_meta.as_ref();
            let ctr = centroid_of(meta);
            let rad = if s.axis.as_deref() == Some("y") { ctr.x.abs() } else { ctr.y.abs() };
            2.0 * PI * rad * profile_area_opt(meta) * (s.angle.unwrap_or(360.0).abs() / 360.0)
        }
        _ => 0.0,
    }
}

/* ================================ features ================================ */

#[derive(Clone, Debug)]
pub struct Feature {
    pub id: usize,
    pub kind: String,
    pub entities: Vec<Entity>,
    pub profile: Option<Profile>,
    pub layer: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildSpec {
    pub units: String,
    pub layers: Vec<Layer>,
    pub entities: Vec<Entity>,
    pub dimensions: Vec<Value>,
    pub expected: Vec<Value>,
    pub assumptions: Vec<String>,
    pub questions: Vec<String>,
    pub solids: Vec<Solid>,
    pub t2d: bool,
    #[serde(rename = "check")]
    pub check: bool,
    pub features: Vec<FeatureOut>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildOk {
    pub ok: bool,
    pub dsl: String,
    pub spec: BuildSpec,
    pub assumptions: Vec<String>,
    pub questions: Vec<String>,
    pub has_x: bool,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct BuildErr {
    pub ok: bool,
    pub dsl: String,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug)]
pub enum BuildOutcome {
    Ok(BuildOk),
    Err(BuildErr),
}

impl BuildOutcome {
    pub fn is_ok(&self) -> bool {
        matches!(self, BuildOutcome::Ok(_))
    }
    pub fn errors(&self) -> Vec<String> {
        match self {
            BuildOutcome::Ok(_) => Vec::new(),
            BuildOutcome::Err(e) => e.errors.clone(),
        }
    }
    pub fn to_json(&self) -> Value {
        match self {
            BuildOutcome::Ok(o) => serde_json::to_value(o).unwrap_or(Value::Null),
            BuildOutcome::Err(e) => serde_json::to_value(e).unwrap_or(Value::Null),
        }
    }
}

/* ================================ templates ================================ */

#[derive(Clone, Debug)]
struct PartOut {
    kind: String,
    entities: Vec<Entity>,
    profile: Option<Profile>,
}

#[derive(Clone, Debug, Default)]
struct TemplateOut {
    parts: Vec<PartOut>,
    solids: Vec<Solid>,
    expected: Vec<Value>,
    assumptions: Vec<String>,
}

fn kv_num(kv: &Kv, key: &str) -> Option<f64> {
    kv.get(key).and_then(num_str)
}

/// JS-like `for (i = 0; i < n; i++)` count for a possibly fractional n.
fn js_loop_count(n: f64) -> usize {
    if !(n > 0.0) {
        return 0;
    }
    let mut c = 0usize;
    let mut i = 0.0f64;
    while i < n {
        c += 1;
        i += 1.0;
    }
    c
}

fn fmt_num(v: f64) -> String {
    // JS number interpolation: shortest round-trip form, integers without a decimal part.
    if v == 0.0 {
        return "0".to_string();
    }
    format!("{}", v)
}

fn template_flange(kv: &Kv) -> TemplateOut {
    let od = kv_num(kv, "od").unwrap_or(0.0);
    let bore = kv_num(kv, "bore").unwrap_or(0.0);
    let n = kv_num(kv, "n").unwrap_or(0.0);
    let d = kv_num(kv, "d").unwrap_or(0.0);
    let pcd = kv_num(kv, "pcd").unwrap_or(0.0);
    let o = circle_part(p(0.0, 0.0), od / 2.0, "OUTLINE");
    let mut parts = vec![PartOut { kind: "outline".into(), entities: o.entities, profile: o.profile }];
    parts.push(PartOut { kind: "bore".into(), entities: vec![circle_ent(p(0.0, 0.0), bore / 2.0, "BORE")], profile: None });
    let centres = polar_centres(js_loop_count(n), pcd, p(0.0, 0.0), 0.0);
    parts.push(PartOut { kind: "holes".into(), entities: hole_entities(&centres, d, "HOLES"), profile: None });
    TemplateOut {
        parts,
        solids: Vec::new(),
        expected: vec![
            json!({"what": "bbox", "w": od, "h": od}),
            json!({"what": "holes", "count": n, "d": d}),
            json!({"what": "pcd", "value": pcd}),
        ],
        assumptions: vec![
            format!("{} × Ø{} holes on a Ø{} pitch circle", fmt_num(n), fmt_num(d), fmt_num(pcd)),
            format!("bore Ø{}", fmt_num(bore)),
        ],
    }
}

fn template_plate(kv: &Kv) -> TemplateOut {
    let w = kv_num(kv, "w").unwrap_or(0.0);
    let h = kv_num(kv, "h").unwrap_or(0.0);
    let n = kv_num(kv, "n").unwrap_or(0.0).round();
    let d = kv_num(kv, "d").unwrap_or(0.0);
    let m = if kv.get("m").is_none() { 15.0 } else { kv_num(kv, "m").unwrap_or(0.0) };
    let cols = (n.sqrt().ceil()).max(1.0);
    let rows = ((n / cols).ceil()).max(1.0);
    let dx = if cols > 1.0 { (w - 2.0 * m) / (cols - 1.0) } else { 0.0 };
    let dy = if rows > 1.0 { (h - 2.0 * m) / (rows - 1.0) } else { 0.0 };
    let mut centres = Vec::new();
    let mut i = 0.0;
    while i < n {
        let c = (i % cols) as f64;
        let rr = (i / cols).floor();
        centres.push(p(m + c * dx, m + rr * dy));
        i += 1.0;
    }
    let rect = rect_part(0.0, 0.0, w, h, 0.0, "OUTLINE");
    let parts = vec![
        PartOut { kind: "outline".into(), entities: rect.entities, profile: rect.profile },
        PartOut { kind: "holes".into(), entities: hole_entities(&centres, d, "HOLES"), profile: None },
    ];
    TemplateOut {
        parts,
        solids: Vec::new(),
        expected: vec![json!({"what": "bbox", "w": w, "h": h}), json!({"what": "holes", "count": n, "d": d})],
        assumptions: vec![format!("{} × Ø{} holes, {} from the edges", fmt_num(n), fmt_num(d), fmt_num(m))],
    }
}

fn template_lbracket(kv: &Kv) -> Result<TemplateOut, T2dError> {
    let w = kv_num(kv, "w").unwrap_or(0.0);
    let h = kv_num(kv, "h").unwrap_or(0.0);
    let t = kv_num(kv, "t").unwrap_or(0.0);
    let n = if kv.get("n").is_none() { 0.0 } else { kv_num(kv, "n").unwrap_or(0.0).round() };
    let d = if kv.get("d").is_none() { 0.0 } else { kv_num(kv, "d").unwrap_or(0.0) };
    if !(t < w.min(h)) {
        return Err(T2dError::new("T lbracket: t= must be smaller than both w= and h="));
    }
    let pts = [p(0.0, 0.0), p(w, 0.0), p(w, t), p(t, t), p(t, h), p(0.0, h)];
    let mut parts = vec![PartOut {
        kind: "outline".into(),
        entities: vec![closed_pline(&pts, None, "OUTLINE")],
        profile: Some(Profile::Poly { cx: None, cy: None, n: None, r: None, a: None, pts: Some(pts.to_vec()) }),
    }];
    let mut centres = Vec::new();
    if n > 0.0 && d > 0.0 {
        let half = (n / 2.0).ceil();
        let usable_x = w - t - 2.0 * d;
        let usable_y = h - t - 2.0 * d;
        let mut i = 0.0;
        while i < half {
            let x = t + d + (if usable_x > 0.0 { usable_x * (if half == 1.0 { 0.5 } else { i / (half - 1.0) }) } else { 0.0 });
            centres.push(p(x, t / 2.0));
            i += 1.0;
        }
        let cnt = n - half;
        let mut i = half;
        while i < n {
            let j = i - half;
            let y = t + d + (if usable_y > 0.0 { usable_y * (if cnt == 1.0 { 0.5 } else { j / (cnt - 1.0) }) } else { 0.0 });
            centres.push(p(t / 2.0, y));
            i += 1.0;
        }
        parts.push(PartOut { kind: "holes".into(), entities: hole_entities(&centres, d, "HOLES"), profile: None });
    }
    let mut expected = vec![json!({"what": "bbox", "w": w, "h": h})];
    if n > 0.0 {
        expected.push(json!({"what": "holes", "count": n, "d": d}));
    }
    Ok(TemplateOut {
        parts,
        solids: Vec::new(),
        expected,
        assumptions: vec![format!("L profile {} × {}, leg thickness {}", fmt_num(w), fmt_num(h), fmt_num(t))],
    })
}

fn template_shaft(kv: &Kv) -> TemplateOut {
    let d1 = kv_num(kv, "d1").unwrap_or(0.0);
    let l1 = kv_num(kv, "l1").unwrap_or(0.0);
    let d2 = kv_num(kv, "d2").unwrap_or(0.0);
    let l2 = kv_num(kv, "l2").unwrap_or(0.0);
    let pts = vec![p(0.0, 0.0), p(0.0, d1 / 2.0), p(l1, d1 / 2.0), p(l1, d2 / 2.0), p(l1 + l2, d2 / 2.0), p(l1 + l2, 0.0)];
    let prof = closed_pline(&pts, None, "PROFILE");
    let profile = Profile::Poly { cx: None, cy: None, n: None, r: None, a: None, pts: Some(pts.clone()) };
    let length = l1 + l2;
    let v1 = PI * (d1 / 2.0).powi(2) * l1;
    let v2 = PI * (d2 / 2.0).powi(2) * l2;
    TemplateOut {
        parts: vec![PartOut { kind: "outline".into(), entities: vec![prof.clone()], profile: Some(profile) }],
        solids: vec![Solid::revolve(prof, Some(Profile::Poly { cx: None, cy: None, n: None, r: None, a: None, pts: Some(pts) }), 360.0, "x".into())],
        expected: vec![
            json!({"what": "length", "value": length}),
            json!({"what": "diameters", "max": d1.max(d2)}),
            json!({"what": "volume", "value": v1 + v2, "tol": 0.01}),
        ],
        assumptions: vec![format!("stepped shaft Ø{} × {} and Ø{} × {}, revolved 360°", fmt_num(d1), fmt_num(l1), fmt_num(d2), fmt_num(l2))],
    }
}

fn template_gasket(kv: &Kv) -> TemplateOut {
    let od = kv_num(kv, "od").unwrap_or(0.0);
    let id = kv_num(kv, "id").unwrap_or(0.0);
    let t = kv_num(kv, "t").unwrap_or(0.0);
    let n = if kv.get("n").is_none() { 0.0 } else { kv_num(kv, "n").unwrap_or(0.0).round() };
    let d = if kv.get("d").is_none() { 0.0 } else { kv_num(kv, "d").unwrap_or(0.0) };
    let pcd = if kv.get("pcd").is_none() { 0.0 } else { kv_num(kv, "pcd").unwrap_or(0.0) };
    let outline = circle_part(p(0.0, 0.0), od / 2.0, "OUTLINE");
    let mut parts = vec![PartOut { kind: "outline".into(), entities: outline.entities, profile: outline.profile }];
    parts.push(PartOut { kind: "bore".into(), entities: vec![circle_ent(p(0.0, 0.0), id / 2.0, "BORE")], profile: None });
    let centres = if n > 0.0 { polar_centres(js_loop_count(n), pcd, p(0.0, 0.0), 0.0) } else { Vec::new() };
    if n > 0.0 {
        parts.push(PartOut { kind: "holes".into(), entities: hole_entities(&centres, d, "HOLES"), profile: None });
    }
    let outer = circle_ent(p(0.0, 0.0), od / 2.0, "OUTLINE");
    let volume = PI / 4.0 * (od * od - id * id) * t - (if n > 0.0 { PI / 4.0 * d * d * t * n } else { 0.0 });
    let mut holes = vec![circle_ent(p(0.0, 0.0), id / 2.0, "BORE")];
    holes.extend(hole_entities(&centres, d, "HOLES"));
    let mut expected = vec![json!({"what": "bbox", "w": od, "h": od}), json!({"what": "holes", "count": n, "d": d})];
    if n > 0.0 && pcd > 0.0 {
        expected.push(json!({"what": "pcd", "value": pcd}));
    }
    expected.push(json!({"what": "volume", "value": volume, "tol": 0.01}));
    TemplateOut {
        parts,
        solids: vec![Solid::extrude(outer, None, t, holes)],
        expected,
        assumptions: vec![format!("gasket {} thick, Ø{} outside, Ø{} inside", fmt_num(t), fmt_num(od), fmt_num(id))],
    }
}

fn push_wall(parts: &mut Vec<PartOut>, x: f64, y: f64, pw: f64, ph: f64) {
    let r = rect_part(x, y, pw, ph, 0.0, "WALLS");
    parts.push(PartOut { kind: "wall".into(), entities: r.entities, profile: r.profile });
}

fn template_room(kv: &Kv) -> Result<TemplateOut, T2dError> {
    let w = kv_num(kv, "w").unwrap_or(0.0);
    let d = kv_num(kv, "d").unwrap_or(0.0);
    let wall = if kv.get("wall").is_none() { 100.0 } else { kv_num(kv, "wall").unwrap_or(0.0) };
    let door = if kv.get("door").is_none() { 900.0 } else { kv_num(kv, "door").unwrap_or(0.0) };
    let win = if kv.get("window").is_none() { 1200.0 } else { kv_num(kv, "window").unwrap_or(0.0) };
    if !(2.0 * wall < w.min(d)) {
        return Err(T2dError::new("T room: wall= must be less than half the room"));
    }
    if !(door > 0.0 && door < w - 2.0 * wall) {
        return Err(T2dError::new("T room: door= must fit in the bottom wall"));
    }
    if !(win > 0.0 && win < w - 2.0 * wall) {
        return Err(T2dError::new("T room: window= must fit in the top wall"));
    }
    let mut parts: Vec<PartOut> = Vec::new();
    let x0 = (w - door) / 2.0;
    let x1 = x0 + door;
    let wx0 = (w - win) / 2.0;
    let wx1 = wx0 + win;
    if x0 > 0.0 {
        push_wall(&mut parts, 0.0, 0.0, x0, wall);
    }
    if x1 < w {
        push_wall(&mut parts, x1, 0.0, w - x1, wall);
    }
    if wx0 > 0.0 {
        push_wall(&mut parts, 0.0, d - wall, wx0, wall);
    }
    if wx1 < w {
        push_wall(&mut parts, wx1, d - wall, w - wx1, wall);
    }
    push_wall(&mut parts, 0.0, wall, wall, d - 2.0 * wall);
    push_wall(&mut parts, w - wall, wall, wall, d - 2.0 * wall);
    parts.push(PartOut { kind: "door".into(), entities: vec![line_ent(p(x0, wall), p(x0, wall + door), "DOORS")], profile: None });
    parts.push(PartOut { kind: "door".into(), entities: vec![Entity::Arc { layer: "DOORS".into(), cx: r6(x0), cy: r6(wall), r: r6(door), a1: 0.0, a2: PI / 2.0 }], profile: None });
    parts.push(PartOut {
        kind: "window".into(),
        entities: vec![line_ent(p(wx0, d - wall), p(wx0, d), "WINDOWS"), line_ent(p(wx1, d - wall), p(wx1, d), "WINDOWS")],
        profile: None,
    });
    Ok(TemplateOut {
        parts,
        solids: Vec::new(),
        expected: vec![json!({"what": "bbox", "w": w, "h": d})],
        assumptions: vec![format!("{} walls, {} door and {} window centred", fmt_num(wall), fmt_num(door), fmt_num(win))],
    })
}

/* ================================ builder ================================ */

struct State {
    units: String,
    features: Vec<Feature>,
    solids: Vec<Solid>,
    assumptions: Vec<String>,
    questions: Vec<String>,
    has_x: bool,
    expected: Vec<Value>,
    last_profile: Option<usize>,
    warnings: Vec<String>,
    hole_count: usize,
}

impl State {
    fn new() -> Self {
        Self {
            units: "mm".into(),
            features: Vec::new(),
            solids: Vec::new(),
            assumptions: Vec::new(),
            questions: Vec::new(),
            has_x: false,
            expected: Vec::new(),
            last_profile: None,
            warnings: Vec::new(),
            hole_count: 0,
        }
    }

    fn add_feature(&mut self, kind: &str, entities: Vec<Entity>, profile: Option<Profile>, layer: Option<String>) -> usize {
        let id = self.features.len() + 1;
        self.features.push(Feature { id, kind: kind.into(), entities, profile, layer });
        self.features.len() - 1
    }

    fn set_profile(&mut self, idx: usize) {
        self.last_profile = Some(idx);
    }

    fn update_expected(&mut self, what: &str, patch: Value) {
        let Value::Object(patch_obj) = patch else { return };
        for i in (0..self.expected.len()).rev() {
            if self.expected[i].get("what").and_then(|v| v.as_str()) == Some(what) {
                if let Value::Object(map) = &mut self.expected[i] {
                    for (k, v) in patch_obj {
                        map.insert(k, v);
                    }
                }
                return;
            }
        }
    }

    fn recalc_volume(&mut self) {
        if self.solids.is_empty() {
            return;
        }
        let mut by_id: HashMap<usize, f64> = HashMap::new();
        let mut vals = Vec::with_capacity(self.solids.len());
        for s in &self.solids {
            vals.push(solid_volume(s, &by_id));
            by_id.insert(s.sid, *vals.last().unwrap_or(&0.0));
        }
        let mut refs: HashSet<usize> = HashSet::new();
        for s in &self.solids {
            if s.kind == "boolean" {
                if let Some(a) = s.a {
                    refs.insert(a);
                }
                if let Some(b) = s.b {
                    refs.insert(b);
                }
            }
        }
        let mut total = 0.0;
        for s in &self.solids {
            if !refs.contains(&s.sid) {
                total += by_id.get(&s.sid).copied().unwrap_or(0.0);
            }
        }
        self.expected.retain(|e| e.get("what").and_then(|v| v.as_str()) != Some("volume"));
        self.expected.push(json!({"what": "volume", "value": total, "tol": 0.01}));
    }

    fn add_solid(&mut self, mut s: Solid) {
        s.sid = self.solids.len() + 1;
        self.solids.push(s);
        self.recalc_volume();
    }

    fn count_holes(&self) -> usize {
        self.features
            .iter()
            .flat_map(|f| f.entities.iter())
            .filter(|e| matches!(e, Entity::Circle { layer, .. } if layer.as_str() == "HOLES"))
            .count()
    }
}

fn req_num(kv: &Kv, key: &str, what: &str, positive: bool) -> Result<f64, T2dError> {
    let Some(raw) = kv.get(key) else {
        return Err(T2dError::new(format!("{}: missing {}=", what, key)));
    };
    let v = num_str(raw).ok_or_else(|| T2dError::new(format!("{}: {}= must be a number (got \"{}\")", what, key, raw)))?;
    if positive && !(v > 0.0) {
        return Err(T2dError::new(format!("{}: {}= must be greater than 0 (got {})", what, key, v)));
    }
    Ok(v)
}

fn opt_num(kv: &Kv, key: &str, what: &str) -> Result<Option<f64>, T2dError> {
    let Some(raw) = kv.get(key) else { return Ok(None) };
    let v = num_str(raw).ok_or_else(|| T2dError::new(format!("{}: {}= must be a number (got \"{}\")", what, key, raw)))?;
    Ok(Some(v))
}

fn merge_profile(prof: &Profile, extra: Value) -> Profile {
    let mut v = serde_json::to_value(prof).unwrap_or(Value::Null);
    if let (Value::Object(map), Value::Object(extra)) = (&mut v, extra) {
        for (k, val) in extra {
            map.insert(k, val);
        }
    }
    serde_json::from_value(v).unwrap_or_else(|_| prof.clone())
}

fn build_template(name: &str, kv: &Kv) -> Result<TemplateOut, T2dError> {
    match name {
        "flange" => Ok(template_flange(kv)),
        "plate" => Ok(template_plate(kv)),
        "lbracket" => template_lbracket(kv),
        "shaft" => Ok(template_shaft(kv)),
        "gasket" => Ok(template_gasket(kv)),
        "room" => template_room(kv),
        _ => Err(T2dError::new(format!("T: unknown template \"{}\"", name))),
    }
}

fn add_pattern_limit(st: &State, cmd_line: usize) -> Result<(), T2dError> {
    let holes = st.count_holes();
    if holes > 64 {
        return Err(T2dError::at(cmd_line, "too many holes (max 64)"));
    }
    Ok(())
}

fn first_entity(st: &State, idx: usize) -> Result<Entity, T2dError> {
    st.features
        .get(idx)
        .and_then(|f| f.entities.first())
        .cloned()
        .ok_or_else(|| T2dError::new("the previous profile has no geometry"))
}

fn no_previous(op: char) -> T2dError {
    let what = match op {
        'F' => "fillet",
        'C' => "chamfer",
        'M' => "mirror",
        'O' => "offset",
        'E' => "closed profile to extrude",
        'R' => "closed profile to revolve",
        _ => "profile",
    };
    T2dError::new(format!("{}: no previous {}", op, what))
}

fn run_command(st: &mut State, c: &Command) -> Result<(), T2dError> {
    match c {
        Command::U { units, .. } => st.units = units.clone(),
        Command::X { .. } => st.has_x = true,
        Command::A { text, .. } => st.assumptions.push(text.clone()),
        Command::Q { text, .. } => st.questions.push(text.clone()),
        Command::P { sub, kv, .. } => {
            let sub = *sub;
            let at = parse_at(kv.get("at"))?;
            match sub {
                PSub::Line => {
                    let a = p(req_num(kv, "x1", "P line", false)?, req_num(kv, "y1", "P line", false)?);
                    let b = p(req_num(kv, "x2", "P line", false)?, req_num(kv, "y2", "P line", false)?);
                    st.add_feature("line", vec![line_ent(a, b, "OUTLINE")], None, None);
                }
                PSub::Rect => {
                    let w = req_num(kv, "w", "P rect", true)?;
                    let h = req_num(kv, "h", "P rect", true)?;
                    let r = opt_num(kv, "r", "P rect")?.unwrap_or(0.0);
                    if r < 0.0 {
                        return Err(T2dError::new("P rect: r= must not be negative"));
                    }
                    if r > w.min(h) / 2.0 + TOL {
                        return Err(T2dError::new(format!("P rect: r= ({}) is larger than half the smaller side", r)));
                    }
                    let part = rect_part(at.x, at.y, w, h, r, "OUTLINE");
                    let idx = st.add_feature("outline", part.entities, part.profile, None);
                    st.set_profile(idx);
                    st.expected.push(json!({"what": "partRect", "w": w, "h": h}));
                }
                PSub::Circle => {
                    let d = opt_num(kv, "d", "P circle")?;
                    let r0 = opt_num(kv, "r", "P circle")?;
                    let r = match d {
                        Some(d) => d / 2.0,
                        None => r0.ok_or_else(|| T2dError::new("P circle: missing d= or r="))?,
                    };
                    if !(r > 0.0) {
                        return Err(T2dError::new("P circle: d=/r= must be greater than 0"));
                    }
                    let part = circle_part(at, r, "OUTLINE");
                    let idx = st.add_feature("outline", part.entities, part.profile, None);
                    st.set_profile(idx);
                    st.expected.push(json!({"what": "partCircle", "d": r * 2.0}));
                }
                PSub::Slot => {
                    let l = req_num(kv, "l", "P slot", true)?;
                    let w = req_num(kv, "w", "P slot", true)?;
                    if l < w {
                        return Err(T2dError::new("P slot: l= must be at least w="));
                    }
                    let a = opt_num(kv, "a", "P slot")?.unwrap_or(0.0);
                    let part = slot_part(at, l, w, a, "OUTLINE");
                    let idx = st.add_feature("outline", part.entities, part.profile, None);
                    st.set_profile(idx);
                    st.expected.push(json!({"what": "partSlot", "l": l, "w": w}));
                }
                PSub::Poly => {
                    let n = req_num(kv, "n", "P poly", true)?;
                    if n.fract() != 0.0 || n < 3.0 {
                        return Err(T2dError::new("P poly: n= must be an integer of at least 3"));
                    }
                    if n > 64.0 {
                        return Err(T2dError::new("P poly: n= must be between 3 and 64"));
                    }
                    let r = req_num(kv, "r", "P poly", true)?;
                    let a = opt_num(kv, "a", "P poly")?.unwrap_or(0.0);
                    let part = polygon_part(at, n as usize, r, a, "OUTLINE");
                    let idx = st.add_feature("outline", part.entities, part.profile, None);
                    st.set_profile(idx);
                    st.expected.push(json!({"what": "partPoly", "n": n}));
                }
            }
        }
        Command::H { sub, kv, .. } => {
            let sub = *sub;
            let at = parse_at(kv.get("at"))?;
            let d = req_num(kv, "d", &format!("H {}", sub.as_str()), true)?;
            match sub {
                HSub::Polar => {
                    let n = req_num(kv, "n", "H polar", true)?;
                    let pcd = req_num(kv, "pcd", "H polar", true)?;
                    if n.fract() != 0.0 || n < 1.0 {
                        return Err(T2dError::new("H polar: n= must be a positive integer"));
                    }
                    let a = opt_num(kv, "a", "H polar")?.unwrap_or(0.0);
                    let centres = polar_centres(n as usize, pcd, at, a);
                    st.add_feature("holes", hole_entities(&centres, d, "HOLES"), None, None);
                    st.expected.push(json!({"what": "holes", "count": n, "d": d, "min": true}));
                    st.expected.push(json!({"what": "pcd", "value": pcd}));
                }
                HSub::Grid => {
                    let rows = req_num(kv, "rows", "H grid", true)?;
                    let cols = req_num(kv, "cols", "H grid", true)?;
                    if rows.fract() != 0.0 || cols.fract() != 0.0 || rows < 1.0 || cols < 1.0 {
                        return Err(T2dError::new("H grid: rows= and cols= must be positive integers"));
                    }
                    let dx = req_num(kv, "dx", "H grid", true)?;
                    let dy = req_num(kv, "dy", "H grid", true)?;
                    if dx <= 0.0 || dy <= 0.0 {
                        return Err(T2dError::new("H grid: dx= and dy= must be greater than 0"));
                    }
                    let centres = grid_centres(rows as usize, cols as usize, dx, dy, at);
                    st.add_feature("holes", hole_entities(&centres, d, "HOLES"), None, None);
                    st.expected.push(json!({"what": "holes", "count": rows * cols, "d": d, "min": true}));
                }
                HSub::Linear => {
                    let n = req_num(kv, "n", "H linear", true)?;
                    let dx = req_num(kv, "dx", "H linear", true)?;
                    if n.fract() != 0.0 || n < 1.0 {
                        return Err(T2dError::new("H linear: n= must be a positive integer"));
                    }
                    let a = opt_num(kv, "a", "H linear")?.unwrap_or(0.0);
                    let centres = linear_centres(n as usize, dx, at, a);
                    st.add_feature("holes", hole_entities(&centres, d, "HOLES"), None, None);
                    st.expected.push(json!({"what": "holes", "count": n, "d": d, "min": true}));
                }
            }
        }
        Command::Edit { op, kv, .. } => {
            let op = *op;
            let idx = st.last_profile.ok_or_else(|| no_previous(op))?;
            match op {
                'F' => {
                    let r = req_num(kv, "r", "F", true)?;
                    let first = first_entity(st, idx)?;
                    let next = fillet_profile(&first, r)?;
                    st.features[idx].entities = vec![next];
                    let prof = st.features[idx].profile.clone().unwrap_or(Profile::Rect { x: 0.0, y: 0.0, w: 0.0, h: 0.0, r: 0.0 });
                    let ty = if matches!(prof, Profile::Slot { .. }) { "poly" } else { profile_type_name(&prof) };
                    st.features[idx].profile = Some(merge_profile(&prof, json!({"r": r, "type": ty})));
                }
                'C' => {
                    let d = req_num(kv, "d", "C", true)?;
                    let first = first_entity(st, idx)?;
                    let next = chamfer_profile(&first, d)?;
                    st.features[idx].entities = vec![next];
                    let prof = st.features[idx].profile.clone().unwrap_or(Profile::Rect { x: 0.0, y: 0.0, w: 0.0, h: 0.0, r: 0.0 });
                    let ty = if matches!(prof, Profile::Slot { .. }) { "poly" } else { profile_type_name(&prof) };
                    st.features[idx].profile = Some(merge_profile(&prof, json!({"type": ty})));
                }
                'M' => {
                    let axis = kv.get("axis").unwrap_or("").to_lowercase();
                    if axis != "x" && axis != "y" {
                        return Err(T2dError::new("M: axis= must be x or y"));
                    }
                    let ents: Vec<Entity> = st.features[idx].entities.iter().map(|e| mirror_entity(e, &axis)).collect();
                    st.features[idx].entities = ents;
                    if let Some(prof) = st.features[idx].profile.clone() {
                        st.features[idx].profile = Some(mirror_profile(&prof, &axis));
                    }
                }
                'O' => {
                    let d = req_num(kv, "d", "O", true)?;
                    let first = first_entity(st, idx)?;
                    let next = offset_profile(&first, d)?;
                    st.features[idx].entities = vec![next.clone()];
                    let prof = st.features[idx].profile.clone();
                    match prof {
                        Some(Profile::Circle { cx, cy, r }) => {
                            st.features[idx].profile = Some(Profile::Circle { cx, cy, r: r + d });
                            st.update_expected("partCircle", json!({"d": (r + d) * 2.0}));
                        }
                        Some(Profile::Rect { x, y, w, h, r }) => {
                            st.features[idx].profile = Some(Profile::Rect { x: x - d, y: y - d, w: w + 2.0 * d, h: h + 2.0 * d, r });
                            st.update_expected("partRect", json!({"w": w + 2.0 * d, "h": h + 2.0 * d}));
                        }
                        Some(Profile::Poly { cx, cy, n, r, a, .. }) => {
                            st.features[idx].profile = Some(Profile::Poly { cx, cy, n, r, a, pts: Some(poly_points(&next)) });
                        }
                        _ => {}
                    }
                }
                'E' => {
                    let first = first_entity(st, idx)?;
                    if !is_closed(&first) {
                        return Err(T2dError::new("E: the previous profile is not closed"));
                    }
                    let h = req_num(kv, "h", "E", true)?;
                    let meta = st.features[idx].profile.clone();
                    st.add_solid(Solid::extrude(first, meta, h, Vec::new()));
                }
                'R' => {
                    let first = first_entity(st, idx)?;
                    if !is_closed(&first) {
                        return Err(T2dError::new("R: the previous profile is not closed"));
                    }
                    let a = req_num(kv, "a", "R", true)?;
                    if a > 360.0 {
                        return Err(T2dError::new("R: a= must be 360 or less"));
                    }
                    let axis = kv.get("axis").unwrap_or("x").to_lowercase();
                    if axis != "x" && axis != "y" {
                        return Err(T2dError::new("R: axis= must be x or y"));
                    }
                    let meta = st.features[idx].profile.clone();
                    st.add_solid(Solid::revolve(first, meta, a, axis));
                }
                _ => return Err(T2dError::new(format!("unsupported feature {}", op))),
            }
        }
        Command::B { mode, kv, .. } => {
            let a = kv.get("a").and_then(num_str);
            let b = kv.get("b").and_then(num_str);
            let (Some(a), Some(b)) = (a, b) else {
                return Err(T2dError::new("B: a= and b= are required solid references"));
            };
            if a.fract() != 0.0 || b.fract() != 0.0 || a < 1.0 || b < 1.0 {
                return Err(T2dError::new("B: a= and b= must be positive solid ids"));
            }
            let (ai, bi) = (a as usize, b as usize);
            if !st.solids.iter().any(|s| s.sid == ai) {
                return Err(T2dError::new(format!("B: solid a={} does not exist", ai)));
            }
            if !st.solids.iter().any(|s| s.sid == bi) {
                return Err(T2dError::new(format!("B: solid b={} does not exist", bi)));
            }
            st.add_solid(Solid::boolean(*mode, ai, bi));
        }
        Command::T { name, kv, .. } => {
            let def = template_def(name).ok_or_else(|| T2dError::new(format!("T: unknown template \"{}\"", name)))?;
            for k in def.required {
                if !kv.contains(*k) {
                    return Err(T2dError::new(format!("T {}: missing {}=", name, k)));
                }
            }
            for k in kv.keys() {
                let v = kv_num(kv, k).ok_or_else(|| T2dError::new(format!("T {}: {}= must be a number", name, k)))?;
                let allowed_zero = (name == "plate" && k == "m") || (name == "lbracket" && (k == "n" || k == "d"));
                if v <= 0.0 && !allowed_zero {
                    return Err(T2dError::new(format!("T {}: {}= must be greater than 0", name, k)));
                }
            }
            let out = build_template(name, kv)?;
            for part in out.parts {
                let idx = st.add_feature(&part.kind, part.entities, part.profile, part.layer());
                if st.features[idx].profile.is_some() {
                    st.set_profile(idx);
                }
            }
            for s in out.solids {
                st.add_solid(s);
            }
            st.expected.extend(out.expected);
            st.assumptions.extend(out.assumptions);
        }
    }
    Ok(())
}

impl PartOut {
    fn layer(&self) -> Option<String> {
        self.entities.first().and_then(|e| e.layer().map(|s| s.to_string()))
    }
}

fn profile_type_name(prof: &Profile) -> &'static str {
    match prof {
        Profile::Circle { .. } => "circle",
        Profile::Rect { .. } => "rect",
        Profile::Slot { .. } => "slot",
        Profile::Poly { .. } => "poly",
    }
}

/// Build a DSL text into a drawing spec. Never panics on user input.
pub fn build(text: &str) -> BuildOutcome {
    let dsl = text.trim().to_string();
    if text.len() > 64 * 1024 {
        return BuildOutcome::Err(BuildErr { ok: false, dsl, errors: vec!["the DSL is larger than 64 KB".into()], warnings: Vec::new() });
    }
    let parsed = parse(text);
    if !parsed.ok {
        return BuildOutcome::Err(BuildErr { ok: false, dsl, errors: parsed.errors, warnings: Vec::new() });
    }
    let mut st = State::new();
    for c in &parsed.commands {
        let line = c.line();
        if let Err(e) = run_command(&mut st, c) {
            let e = T2dError::at(line, e.message);
            return BuildOutcome::Err(BuildErr { ok: false, dsl, errors: vec![e.to_string()], warnings: st.warnings });
        }
        // new limits (Rust engine only, see docs/t2d-dsl-spec.md §9)
        if matches!(c, Command::H { .. } | Command::T { .. }) {
            if let Err(e) = add_pattern_limit(&st, line) {
                return BuildOutcome::Err(BuildErr { ok: false, dsl, errors: vec![e.to_string()], warnings: st.warnings });
            }
        }
    }
    if st.features.is_empty() && st.questions.is_empty() {
        return BuildOutcome::Err(BuildErr { ok: false, dsl, errors: vec!["the DSL produced no geometry".into()], warnings: st.warnings });
    }
    let entities: Vec<Entity> = st.features.iter().flat_map(|f| f.entities.clone()).collect();
    if entities.len() > 5000 {
        return BuildOutcome::Err(BuildErr { ok: false, dsl, errors: vec!["too many entities (max 5000)".into()], warnings: st.warnings });
    }
    let mut used: Vec<String> = Vec::new();
    for e in &entities {
        let name = e.layer().unwrap_or("0").to_string();
        if !used.contains(&name) {
            used.push(name);
        }
    }
    for s in &st.solids {
        let name = s.layer.clone().unwrap_or_else(|| "SOLID".into());
        if !used.contains(&name) {
            used.push(name);
        }
    }
    let color = |name: &str| -> i64 {
        match name {
            "HOLES" => 1,
            "BORE" => 5,
            "WALLS" => 8,
            "DOORS" => 3,
            "WINDOWS" => 4,
            "PROFILE" => 6,
            _ => 7,
        }
    };
    let layers: Vec<Layer> = used
        .iter()
        .map(|n| Layer { name: crate::geom::clean_layer(n), color: color(n) })
        .collect();
    let features: Vec<FeatureOut> = st
        .features
        .iter()
        .map(|f| FeatureOut { kind: f.kind.clone(), profile: f.profile.clone(), layer: f.layer.clone() })
        .collect();
    let spec = BuildSpec {
        units: st.units.clone(),
        layers,
        entities,
        dimensions: Vec::new(),
        expected: st.expected.clone(),
        assumptions: st.assumptions.clone(),
        questions: st.questions.clone(),
        solids: st.solids.clone(),
        t2d: true,
        check: st.has_x,
        features,
    };
    BuildOutcome::Ok(BuildOk {
        ok: true,
        dsl,
        spec,
        assumptions: st.assumptions,
        questions: st.questions,
        has_x: st.has_x,
        warnings: st.warnings,
    })
}
