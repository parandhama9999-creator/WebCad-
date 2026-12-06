// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Geometry primitives and profile edits. Mirrors the geometry section of the JS engine.

use std::f64::consts::PI;

use crate::entity::{Entity, Point, Profile};
use crate::error::T2dError;
use crate::lexer::r6;

pub const TAU: f64 = PI * 2.0;
pub const EPS: f64 = 1e-7;
pub const TOL: f64 = 1e-6;
pub const DEG: f64 = PI / 180.0;

pub fn p(x: f64, y: f64) -> Point {
    Point::new(x, y)
}
pub fn sub(a: Point, b: Point) -> Point {
    p(a.x - b.x, a.y - b.y)
}
pub fn add(a: Point, b: Point) -> Point {
    p(a.x + b.x, a.y + b.y)
}
pub fn mul(a: Point, s: f64) -> Point {
    p(a.x * s, a.y * s)
}
pub fn len(a: Point) -> f64 {
    a.x.hypot(a.y)
}
pub fn unit(a: Point) -> Point {
    let l = len(a);
    let l = if l == 0.0 { 1.0 } else { l };
    p(a.x / l, a.y / l)
}
pub fn rot(p0: Point, a: f64) -> Point {
    p(p0.x * a.cos() - p0.y * a.sin(), p0.x * a.sin() + p0.y * a.cos())
}
pub fn dist(a: Point, b: Point) -> f64 {
    (a.x - b.x).hypot(a.y - b.y)
}
pub fn mid(a: Point, b: Point) -> Point {
    p((a.x + b.x) / 2.0, (a.y + b.y) / 2.0)
}
pub fn cross(a: Point, b: Point) -> f64 {
    a.x * b.y - a.y * b.x
}
pub fn dot(a: Point, b: Point) -> f64 {
    a.x * b.x + a.y * b.y
}

pub fn clean_layer(s: &str) -> String {
    let mut out = String::new();
    for ch in s.chars() {
        if matches!(ch, '<' | '>' | '/' | '\\' | '"' | ':' | ';' | '?' | '*' | '|' | '=' | ',') {
            out.push('_');
        } else {
            out.push(ch);
        }
    }
    let trimmed = out.trim();
    let cut: String = trimmed.chars().take(60).collect();
    if cut.is_empty() {
        "0".to_string()
    } else {
        cut
    }
}

/* ---------------- entity constructors ---------------- */
pub fn closed_pline(pts: &[Point], bulges: Option<&[f64]>, layer: &str) -> Entity {
    let pts6: Vec<Point> = pts.iter().map(|q| p(r6(q.x), r6(q.y))).collect();
    let b = bulges.filter(|b| b.iter().any(|v| v.abs() > 1e-12)).map(|b| b.iter().map(|v| r6(*v)).collect());
    Entity::Pline { layer: clean_layer(if layer.is_empty() { "OUTLINE" } else { layer }), closed: true, pts: pts6, bulges: b }
}
pub fn line_ent(a: Point, b: Point, layer: &str) -> Entity {
    Entity::Line {
        layer: clean_layer(if layer.is_empty() { "OUTLINE" } else { layer }),
        x1: r6(a.x),
        y1: r6(a.y),
        x2: r6(b.x),
        y2: r6(b.y),
    }
}
pub fn circle_ent(c: Point, r: f64, layer: &str) -> Entity {
    Entity::Circle {
        layer: clean_layer(if layer.is_empty() { "OUTLINE" } else { layer }),
        cx: r6(c.x),
        cy: r6(c.y),
        r: r6(r),
    }
}
pub fn arc_ent(c: Point, r: f64, a1: f64, a2: f64, layer: &str) -> Entity {
    Entity::Arc {
        layer: clean_layer(if layer.is_empty() { "OUTLINE" } else { layer }),
        cx: r6(c.x),
        cy: r6(c.y),
        r: r6(r),
        a1,
        a2,
    }
}

/// A built shape: entities plus the profile descriptor that later edits use.
#[derive(Clone, Debug)]
pub struct Part {
    pub entities: Vec<Entity>,
    pub profile: Option<Profile>,
}

/// Drop zero-length segments of a closed loop, carrying their bulge forward.
pub fn dedupe_closed(pts: &[Point], bulges: Option<&[f64]>) -> (Vec<Point>, Vec<f64>) {
    let n = pts.len();
    if n < 2 {
        return (pts.to_vec(), bulges.map(|b| b.to_vec()).unwrap_or_default());
    }
    let mut out: Vec<(Point, Point, f64)> = Vec::new();
    let mut carry = 0.0f64;
    for i in 0..n {
        let a = pts[i];
        let b = pts[(i + 1) % n];
        let bulge = bulges.map(|b| b[i]).unwrap_or(0.0);
        if dist(a, b) < EPS {
            carry += bulge;
            continue;
        }
        out.push((a, b, bulge + carry));
        carry = 0.0;
    }
    if carry != 0.0 {
        if let Some(last) = out.last_mut() {
            last.2 += carry;
        }
    }
    if out.len() < 2 {
        return (pts.to_vec(), bulges.map(|b| b.to_vec()).unwrap_or_default());
    }
    let mut np = vec![out[0].0];
    let mut nb = Vec::new();
    for s in &out {
        np.push(s.1);
        nb.push(s.2);
    }
    np.pop();
    (np, nb)
}

pub fn rect_part(x: f64, y: f64, w: f64, h: f64, radius: f64, layer: &str) -> Part {
    if radius > EPS {
        let r = radius.min(w / 2.0).min(h / 2.0);
        let raw = [
            p(x + r, y),
            p(x + w - r, y),
            p(x + w, y + r),
            p(x + w, y + h - r),
            p(x + w - r, y + h),
            p(x + r, y + h),
            p(x, y + h - r),
            p(x, y + r),
        ];
        let b = (PI / 8.0).tan();
        let (cp, cb) = dedupe_closed(&raw, Some(&[0.0, b, 0.0, b, 0.0, b, 0.0, b]));
        Part {
            entities: vec![closed_pline(&cp, Some(&cb), layer)],
            profile: Some(Profile::Rect { x, y, w, h, r: radius }),
        }
    } else {
        let pts = [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)];
        Part {
            entities: vec![closed_pline(&pts, None, layer)],
            profile: Some(Profile::Rect { x, y, w, h, r: 0.0 }),
        }
    }
}

pub fn circle_part(c: Point, r: f64, layer: &str) -> Part {
    Part {
        entities: vec![circle_ent(c, r, layer)],
        profile: Some(Profile::Circle { cx: c.x, cy: c.y, r }),
    }
}

pub fn slot_part(c: Point, l: f64, w: f64, angle_deg: f64, layer: &str) -> Part {
    if l <= w + EPS {
        return circle_part(c, w / 2.0, layer);
    }
    let s = (l - w) / 2.0;
    let hw = w / 2.0;
    let a = angle_deg * DEG;
    let local = [p(-s, -hw), p(s, -hw), p(s, hw), p(-s, hw)];
    let pts: Vec<Point> = local.iter().map(|q| add(c, rot(*q, a))).collect();
    Part {
        entities: vec![closed_pline(&pts, Some(&[0.0, 1.0, 0.0, 1.0]), layer)],
        profile: Some(Profile::Slot { cx: c.x, cy: c.y, l, w, a: angle_deg }),
    }
}

pub fn polygon_part(c: Point, n: usize, r: f64, start_deg: f64, layer: &str) -> Part {
    let mut pts = Vec::with_capacity(n);
    for i in 0..n {
        pts.push(add(c, rot(p(r, 0.0), start_deg * DEG + i as f64 * TAU / n as f64)));
    }
    Part {
        entities: vec![closed_pline(&pts, None, layer)],
        profile: Some(Profile::Poly {
            cx: Some(c.x),
            cy: Some(c.y),
            n: Some(n as f64),
            r: Some(r),
            a: Some(start_deg),
            pts: None,
        }),
    }
}

pub fn hole_entities(centres: &[Point], d: f64, layer: &str) -> Vec<Entity> {
    let lay = if layer.is_empty() { "HOLES" } else { layer };
    centres.iter().map(|c| circle_ent(*c, d / 2.0, lay)).collect()
}

pub fn polar_centres(n: usize, pcd: f64, c: Point, start_deg: f64) -> Vec<Point> {
    let r = pcd / 2.0;
    (0..n)
        .map(|i| add(c, rot(p(r, 0.0), (start_deg + (i as f64 * 360.0) / n as f64) * DEG)))
        .collect()
}
pub fn grid_centres(rows: usize, cols: usize, dx: f64, dy: f64, c: Point) -> Vec<Point> {
    let mut out = Vec::with_capacity(rows * cols);
    for j in 0..rows {
        for i in 0..cols {
            out.push(p(c.x + i as f64 * dx, c.y + j as f64 * dy));
        }
    }
    out
}
pub fn linear_centres(n: usize, dx: f64, c: Point, angle_deg: f64) -> Vec<Point> {
    let u = rot(p(dx, 0.0), angle_deg * DEG);
    (0..n).map(|i| add(c, mul(u, i as f64))).collect()
}

/* ---------------- profile helpers ---------------- */
pub fn poly_points(e: &Entity) -> Vec<Point> {
    match e {
        Entity::Pline { pts, .. } => pts.clone(),
        _ => Vec::new(),
    }
}

pub fn is_closed(e: &Entity) -> bool {
    matches!(e, Entity::Circle { .. }) || matches!(e, Entity::Pline { closed, .. } if *closed)
}

pub fn area_of_ent(e: &Entity) -> f64 {
    match e {
        Entity::Circle { r, .. } => PI * r * r,
        Entity::Pline { .. } => {
            let pts = poly_points(e);
            if pts.len() < 3 {
                return 0.0;
            }
            let mut a = 0.0;
            for i in 0..pts.len() {
                let q = pts[i];
                let r = pts[(i + 1) % pts.len()];
                a += q.x * r.y - r.x * q.y;
            }
            a.abs() / 2.0
        }
        _ => 0.0,
    }
}

fn signed_area(pts: &[Point]) -> f64 {
    let mut a = 0.0;
    for i in 0..pts.len() {
        let q = pts[i];
        let r = pts[(i + 1) % pts.len()];
        a += q.x * r.y - r.x * q.y;
    }
    a
}

pub fn fillet_profile(e: &Entity, r: f64) -> Result<Entity, T2dError> {
    let Entity::Pline { closed, layer, .. } = e else {
        return Err(T2dError::new("F: the previous profile must be a closed polyline (rect, slot or poly)"));
    };
    if !closed {
        return Err(T2dError::new("F: the previous profile must be a closed polyline (rect, slot or poly)"));
    }
    let pts = poly_points(e);
    let n = pts.len();
    if n < 3 {
        return Err(T2dError::new("F: the previous profile has too few vertices"));
    }
    let loop_pts: Vec<Point> = if signed_area(&pts) >= 0.0 { pts.clone() } else { pts.iter().rev().copied().collect() };
    let mut out_pts: Vec<Point> = Vec::new();
    let mut out_b: Vec<f64> = Vec::new();
    let ln = loop_pts.len();
    for i in 0..ln {
        let q = loop_pts[i];
        let a = loop_pts[(i + ln - 1) % ln];
        let b = loop_pts[(i + 1) % ln];
        let u = unit(sub(q, a));
        let v = unit(sub(b, q));
        let theta = dot(u, v).clamp(-1.0, 1.0).acos();
        if theta < 1e-6 || (theta - PI).abs() < 1e-6 {
            out_pts.push(q);
            out_b.push(0.0);
            continue;
        }
        let turn = PI - theta;
        let mut t = r / (theta / 2.0).tan();
        let max_t = dist(a, q).min(dist(q, b)) / 2.0;
        t = t.min(max_t);
        let p_in = sub(q, mul(u, t));
        let p_out = add(q, mul(v, t));
        out_pts.push(p_in);
        out_b.push((turn / 4.0).tan());
        out_pts.push(p_out);
        out_b.push(0.0);
    }
    Ok(closed_pline(&out_pts, Some(&out_b), layer))
}

pub fn chamfer_profile(e: &Entity, d: f64) -> Result<Entity, T2dError> {
    let Entity::Pline { closed, layer, .. } = e else {
        return Err(T2dError::new("C: the previous profile must be a closed polyline (rect, slot or poly)"));
    };
    if !closed {
        return Err(T2dError::new("C: the previous profile must be a closed polyline (rect, slot or poly)"));
    }
    let pts = poly_points(e);
    let n = pts.len();
    let loop_pts: Vec<Point> = if signed_area(&pts) >= 0.0 { pts.clone() } else { pts.iter().rev().copied().collect() };
    let mut out: Vec<Point> = Vec::new();
    let ln = loop_pts.len();
    for i in 0..ln {
        let q = loop_pts[i];
        let a = loop_pts[(i + ln - 1) % ln];
        let b = loop_pts[(i + 1) % ln];
        let u = unit(sub(q, a));
        let v = unit(sub(b, q));
        let t = d.min(dist(a, q) / 2.0).min(dist(q, b) / 2.0);
        out.push(sub(q, mul(u, t)));
        out.push(add(q, mul(v, t)));
    }
    Ok(closed_pline(&out, None, layer))
}

pub fn offset_profile(e: &Entity, d: f64) -> Result<Entity, T2dError> {
    match e {
        Entity::Circle { cx, cy, r, layer } => {
            let nr = *r + d;
            if !(nr > 0.0) {
                return Err(T2dError::new("O: the offset would remove the circle"));
            }
            Ok(circle_ent(p(*cx, *cy), nr, layer))
        }
        Entity::Pline { .. } => {
            let closed = matches!(e, Entity::Pline { closed: true, .. });
            if !closed {
                return Err(T2dError::new("O: the previous profile must be closed"));
            }
            let layer = match e {
                Entity::Pline { layer, .. } => layer.clone(),
                _ => String::from("OUTLINE"),
            };
            let mut pts = poly_points(e);
            let n = pts.len();
            let ccw = signed_area(&pts) >= 0.0;
            if !ccw {
                pts.reverse();
            }
            let mut lines: Vec<(Point, Point)> = Vec::with_capacity(n);
            for i in 0..n {
                let a = pts[i];
                let b = pts[(i + 1) % n];
                let u = unit(sub(b, a));
                let nrm = p(u.y, -u.x);
                lines.push((add(a, mul(nrm, d)), add(b, mul(nrm, d))));
            }
            let mut out: Vec<Point> = Vec::with_capacity(n);
            for i in 0..n {
                let l1 = lines[(i + n - 1) % n];
                let l2 = lines[i];
                let d1 = sub(l1.1, l1.0);
                let d2 = sub(l2.1, l2.0);
                let den = cross(d1, d2);
                if den.abs() < 1e-12 {
                    out.push(l2.0);
                } else {
                    let t = ((l2.0.x - l1.0.x) * d2.y - (l2.0.y - l1.0.y) * d2.x) / den;
                    out.push(add(l1.0, mul(d1, t)));
                }
            }
            if !ccw {
                out.reverse();
            }
            Ok(closed_pline(&out, None, &layer))
        }
        _ => Err(T2dError::new("O: the previous profile must be closed")),
    }
}

pub fn mirror_entity(e: &Entity, axis: &str) -> Entity {
    let mx = if axis == "y" { -1.0 } else { 1.0 };
    let my = if axis == "x" { -1.0 } else { 1.0 };
    match e {
        Entity::Line { layer, x1, y1, x2, y2 } => Entity::Line {
            layer: layer.clone(),
            x1: x1 * mx,
            y1: y1 * my,
            x2: x2 * mx,
            y2: y2 * my,
        },
        Entity::Circle { layer, cx, cy, r } => Entity::Circle { layer: layer.clone(), cx: cx * mx, cy: cy * my, r: *r },
        Entity::Arc { layer, cx, cy, r, a1, a2 } => {
            let (na1, na2) = if axis == "x" { (-a1, -a2) } else { (PI - a1, PI - a2) };
            Entity::Arc { layer: layer.clone(), cx: cx * mx, cy: cy * my, r: *r, a1: na1, a2: na2 }
        }
        Entity::Pline { layer, closed, pts, bulges } => {
            let mut npts: Vec<Point> = pts.iter().map(|q| p(q.x * mx, q.y * my)).collect();
            npts.reverse();
            let nbul = bulges.as_ref().map(|b| b.iter().rev().map(|x| -x).collect());
            Entity::Pline { layer: layer.clone(), closed: *closed, pts: npts, bulges: nbul }
        }
    }
}

pub fn mirror_profile(p: &Profile, axis: &str) -> Profile {
    let mut q = p.clone();
    if axis == "x" {
        match &mut q {
            Profile::Rect { y, h, .. } => *y = -(*y + *h),
            Profile::Circle { cy, .. } | Profile::Slot { cy, .. } => *cy = -*cy,
            Profile::Poly { cy, .. } => {
                if let Some(v) = cy {
                    *v = -*v;
                }
            }
            _ => {}
        }
        if let Profile::Slot { a, .. } = &mut q {
            *a = -*a;
        }
        if let Profile::Poly { pts: Some(v), .. } = &mut q {
            *v = v.iter().map(|q| p(q.x, -q.y)).collect();
            v.reverse();
        }
    } else {
        match &mut q {
            Profile::Rect { x, w, .. } => *x = -(*x + *w),
            Profile::Circle { cx, .. } | Profile::Slot { cx, .. } => *cx = -*cx,
            Profile::Poly { cx, .. } => {
                if let Some(v) = cx {
                    *v = -*v;
                }
            }
            _ => {}
        }
        if let Profile::Slot { a, .. } = &mut q {
            *a = PI - *a;
        }
        if let Profile::Poly { pts: Some(v), .. } = &mut q {
            *v = v.iter().map(|q| p(-q.x, q.y)).collect();
            v.reverse();
        }
    }
    q
}

pub fn flatten_pline(e: &Entity, arc_segments: f64) -> Vec<Point> {
    let pts = poly_points(e);
    let bulges = match e {
        Entity::Pline { bulges, .. } => bulges.clone().unwrap_or_default(),
        _ => Vec::new(),
    };
    if bulges.is_empty() || !bulges.iter().any(|b| b.abs() > 1e-12) {
        return pts;
    }
    let mut out = Vec::new();
    let n = pts.len();
    for i in 0..n {
        let a = pts[i];
        let b = pts[(i + 1) % n];
        let bul = bulges.get(i).copied().unwrap_or(0.0);
        out.push(a);
        if bul.abs() < 1e-12 || dist(a, b) < 1e-9 {
            continue;
        }
        let sweep = 4.0 * bul.atan();
        let chord = dist(a, b);
        let rr = chord / (2.0 * (sweep.abs() / 2.0).sin());
        let m = mid(a, b);
        let u = unit(sub(b, a));
        let nrm = p(-u.y, u.x);
        let h = (rr * rr - (chord / 2.0) * (chord / 2.0)).max(0.0).sqrt();
        let sign = if sweep > 0.0 { 1.0 } else { -1.0 };
        let c = add(m, mul(nrm, sign * h));
        let a0 = (a.y - c.y).atan2(a.x - c.x);
        let steps = (2.0f64).max((sweep.abs() / (PI / arc_segments)).ceil());
        let steps = steps as usize;
        for k in 1..steps {
            let ang = a0 + (sweep * k as f64) / steps as f64;
            out.push(p(c.x + rr * ang.cos(), c.y + rr * ang.sin()));
        }
    }
    out
}

pub fn profile_area(prof: &Profile) -> f64 {
    match prof {
        Profile::Circle { r, .. } => PI * r * r,
        Profile::Rect { w, h, r, .. } => {
            let base = w * h;
            if *r > 0.0 {
                base - (4.0 - PI) * r * r
            } else {
                base
            }
        }
        Profile::Slot { l, w, .. } => (l - w).max(0.0) * w + PI * (w / 2.0) * (w / 2.0),
        Profile::Poly { n: Some(n), r: Some(r), .. } => (n / 2.0) * r * r * (TAU / n).sin(),
        Profile::Poly { pts: Some(pts), .. } => {
            let mut a = 0.0;
            for i in 0..pts.len() {
                let q = pts[i];
                let r = pts[(i + 1) % pts.len()];
                a += q.x * r.y - r.x * q.y;
            }
            a.abs() / 2.0
        }
        _ => 0.0,
    }
}

pub fn centroid_of(prof: Option<&Profile>) -> Point {
    let Some(prof) = prof else { return p(0.0, 0.0) };
    match prof {
        Profile::Circle { cx, cy, .. } => p(*cx, *cy),
        Profile::Rect { x, y, w, h, .. } => p(x + w / 2.0, y + h / 2.0),
        Profile::Slot { cx, cy, .. } => p(*cx, *cy),
        Profile::Poly { cx: Some(cx), cy: Some(cy), .. } => p(*cx, *cy),
        Profile::Poly { pts: Some(pts), .. } => {
            let mut a = 0.0;
            let mut cx = 0.0;
            let mut cy = 0.0;
            for i in 0..pts.len() {
                let q = pts[i];
                let r = pts[(i + 1) % pts.len()];
                let cr = q.x * r.y - r.x * q.y;
                a += cr;
                cx += (q.x + r.x) * cr;
                cy += (q.y + r.y) * cr;
            }
            if a.abs() < 1e-12 {
                p(0.0, 0.0)
            } else {
                p(cx / (3.0 * a), cy / (3.0 * a))
            }
        }
        _ => p(0.0, 0.0),
    }
}
