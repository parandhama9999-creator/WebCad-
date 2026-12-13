//! Solid booleans (union / subtract / intersect) for WebCAD's 3D solids.
//!
//! Same BSP-tree CSG algorithm as `webcad/js/csg.js` (the browser fallback), written iteratively
//! so large meshes don't overflow the stack. The BSP algorithm follows csg.js by Evan Wallace
//! (MIT); see THIRD_PARTY_LICENSES.md. Input: two closed triangle meshes. Output: the result
//! as planar convex polygons; the frontend welds, repairs T-junctions and re-triangulates them.

use serde::{Deserialize, Serialize};

const EPS: f64 = 1e-5;
type V3 = [f64; 3];

#[derive(Deserialize, Serialize, Clone, Debug, Default)]
pub struct Mesh {
    pub v: Vec<f64>,
    pub t: Vec<u32>,
}

#[derive(Serialize, Debug, Default)]
pub struct Polys {
    /// x,y,z of every polygon vertex, polygon after polygon
    pub v: Vec<f64>,
    /// vertex count of each polygon
    pub n: Vec<u32>,
}

fn sub(a: V3, b: V3) -> V3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn dot(a: V3, b: V3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: V3, b: V3) -> V3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn lerp(a: V3, b: V3, t: f64) -> V3 { [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }

#[derive(Clone, Copy, Debug)]
struct Plane { n: V3, w: f64 }

impl Plane {
    fn from_points(p: &[V3]) -> Option<Plane> {
        let (mut nx, mut ny, mut nz) = (0.0, 0.0, 0.0);
        for i in 0..p.len() {
            let a = p[i];
            let b = p[(i + 1) % p.len()];
            nx += (a[1] - b[1]) * (a[2] + b[2]);
            ny += (a[2] - b[2]) * (a[0] + b[0]);
            nz += (a[0] - b[0]) * (a[1] + b[1]);
        }
        let l = (nx * nx + ny * ny + nz * nz).sqrt();
        if l < 1e-14 { return None; }
        let n = [nx / l, ny / l, nz / l];
        let mut c = [0.0; 3];
        for q in p { c[0] += q[0]; c[1] += q[1]; c[2] += q[2]; }
        let k = p.len() as f64;
        Some(Plane { n, w: dot(n, [c[0] / k, c[1] / k, c[2] / k]) })
    }
    fn flip(&mut self) { self.n = [-self.n[0], -self.n[1], -self.n[2]]; self.w = -self.w; }
}

#[derive(Clone, Debug)]
struct Poly { v: Vec<V3>, p: Plane }

impl Poly {
    fn flip(&mut self) { self.v.reverse(); self.p.flip(); }
}

/// Splits `poly` by `plane`. Coplanar polygons go to `cf`/`cb` by facing; returns nothing.
fn split(plane: &Plane, poly: Poly, cf: &mut Vec<Poly>, cb: &mut Vec<Poly>, front: &mut Vec<Poly>, back: &mut Vec<Poly>) {
    let mut kind = 0u8;
    let types: Vec<u8> = poly.v.iter().map(|v| {
        let t = dot(plane.n, *v) - plane.w;
        let ty = if t < -EPS { 2 } else if t > EPS { 1 } else { 0 };
        kind |= ty;
        ty
    }).collect();
    match kind {
        0 => if dot(plane.n, poly.p.n) > 0.0 { cf.push(poly) } else { cb.push(poly) },
        1 => front.push(poly),
        2 => back.push(poly),
        _ => {
            let (mut f, mut b) = (Vec::new(), Vec::new());
            let n = poly.v.len();
            for i in 0..n {
                let j = (i + 1) % n;
                let (ti, tj, vi, vj) = (types[i], types[j], poly.v[i], poly.v[j]);
                if ti != 2 { f.push(vi); }
                if ti != 1 { b.push(vi); }
                if (ti | tj) == 3 {
                    let t = (plane.w - dot(plane.n, vi)) / dot(plane.n, sub(vj, vi));
                    let v = lerp(vi, vj, t);
                    f.push(v);
                    b.push(v);
                }
            }
            if f.len() >= 3 { front.push(Poly { v: f, p: poly.p }); }
            if b.len() >= 3 { back.push(Poly { v: b, p: poly.p }); }
        }
    }
}

#[derive(Default)]
struct NodeData { plane: Option<Plane>, front: Option<usize>, back: Option<usize>, polys: Vec<Poly> }

/// BSP tree stored in an arena (indices instead of boxes), all operations iterative.
#[derive(Default)]
struct Bsp { nodes: Vec<NodeData> }

impl Bsp {
    fn new(polys: Vec<Poly>) -> Bsp {
        let mut b = Bsp { nodes: vec![NodeData::default()] };
        b.build(0, polys);
        b
    }
    fn alloc(&mut self) -> usize { self.nodes.push(NodeData::default()); self.nodes.len() - 1 }
    fn build(&mut self, root: usize, polys: Vec<Poly>) {
        let mut stack = vec![(root, polys)];
        while let Some((ni, ps)) = stack.pop() {
            if ps.is_empty() { continue; }
            if self.nodes[ni].plane.is_none() { self.nodes[ni].plane = Some(ps[0].p); }
            let plane = self.nodes[ni].plane.unwrap();
            let (mut f, mut b) = (Vec::new(), Vec::new());
            let mut own = std::mem::take(&mut self.nodes[ni].polys);
            let mut own_b = Vec::new();
            for p in ps { split(&plane, p, &mut own, &mut own_b, &mut f, &mut b); }
            own.extend(own_b);
            self.nodes[ni].polys = own;
            if !f.is_empty() {
                let c = match self.nodes[ni].front { Some(c) => c, None => { let c = self.alloc(); self.nodes[ni].front = Some(c); c } };
                stack.push((c, f));
            }
            if !b.is_empty() {
                let c = match self.nodes[ni].back { Some(c) => c, None => { let c = self.alloc(); self.nodes[ni].back = Some(c); c } };
                stack.push((c, b));
            }
        }
    }
    fn invert(&mut self) {
        for n in self.nodes.iter_mut() {
            for p in n.polys.iter_mut() { p.flip(); }
            if let Some(pl) = n.plane.as_mut() { pl.flip(); }
            std::mem::swap(&mut n.front, &mut n.back);
        }
    }
    fn clip_polygons(&self, polys: Vec<Poly>) -> Vec<Poly> {
        let mut out = Vec::new();
        let mut stack = vec![(0usize, polys)];
        while let Some((ni, ps)) = stack.pop() {
            let n = &self.nodes[ni];
            let plane = match n.plane { Some(p) => p, None => { out.extend(ps); continue; } };
            let (mut f, mut b) = (Vec::new(), Vec::new());
            let (mut cf, mut cb) = (Vec::new(), Vec::new());
            for p in ps { split(&plane, p, &mut cf, &mut cb, &mut f, &mut b); }
            f.extend(cf);
            b.extend(cb);
            match n.front { Some(c) => stack.push((c, f)), None => out.extend(f) }
            if let Some(c) = n.back { stack.push((c, b)); }
        }
        out
    }
    fn clip_to(&mut self, other: &Bsp) {
        for i in 0..self.nodes.len() {
            let ps = std::mem::take(&mut self.nodes[i].polys);
            self.nodes[i].polys = other.clip_polygons(ps);
        }
    }
    fn all(&self) -> Vec<Poly> { self.nodes.iter().flat_map(|n| n.polys.iter().cloned()).collect() }
}

fn to_polys(m: &Mesh) -> Vec<Poly> {
    let mut out = Vec::new();
    let p = |i: u32| -> V3 { let k = 3 * i as usize; [m.v[k], m.v[k + 1], m.v[k + 2]] };
    for t in m.t.chunks_exact(3) {
        let (a, b, c) = (p(t[0]), p(t[1]), p(t[2]));
        let cr = cross(sub(b, a), sub(c, a));
        if dot(cr, cr).sqrt() < 1e-12 { continue; }
        if let Some(pl) = Plane::from_points(&[a, b, c]) { out.push(Poly { v: vec![a, b, c], p: pl }); }
    }
    out
}

pub fn boolean(op: &str, a: &Mesh, b: &Mesh) -> Result<Polys, String> {
    if a.v.len() % 3 != 0 || b.v.len() % 3 != 0 || a.t.len() % 3 != 0 || b.t.len() % 3 != 0 { return Err("malformed mesh".into()); }
    let maxa = (a.v.len() / 3) as u32;
    let maxb = (b.v.len() / 3) as u32;
    if a.t.iter().any(|&i| i >= maxa) || b.t.iter().any(|&i| i >= maxb) { return Err("mesh index out of range".into()); }
    let mut ta = Bsp::new(to_polys(a));
    let mut tb = Bsp::new(to_polys(b));
    let res = match op {
        "union" => {
            ta.clip_to(&tb); tb.clip_to(&ta); tb.invert(); tb.clip_to(&ta); tb.invert();
            let extra = tb.all(); ta.build(0, extra); ta.all()
        }
        "subtract" => {
            ta.invert(); ta.clip_to(&tb); tb.clip_to(&ta); tb.invert(); tb.clip_to(&ta); tb.invert();
            let extra = tb.all(); ta.build(0, extra); ta.invert(); ta.all()
        }
        "intersect" => {
            ta.invert(); tb.clip_to(&ta); tb.invert(); ta.clip_to(&tb); tb.clip_to(&ta);
            let extra = tb.all(); ta.build(0, extra); ta.invert(); ta.all()
        }
        _ => return Err(format!("unknown boolean operation {op}")),
    };
    let mut out = Polys::default();
    for p in res {
        out.n.push(p.v.len() as u32);
        for v in p.v { out.v.extend_from_slice(&v); }
    }
    Ok(out)
}

/// Signed volume of a polygon soup (for tests and checks).
pub fn polys_volume(p: &Polys) -> f64 {
    let mut vol = 0.0;
    let mut k = 0usize;
    for &n in &p.n {
        let n = n as usize;
        let at = |i: usize| -> V3 { let j = 3 * (k + i); [p.v[j], p.v[j + 1], p.v[j + 2]] };
        let a = at(0);
        for i in 1..n - 1 { vol += dot(a, cross(at(i), at(i + 1))) / 6.0; }
        k += n;
    }
    vol
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cube(x0: f64, y0: f64, z0: f64, s: f64) -> Mesh {
        let (x1, y1, z1) = (x0 + s, y0 + s, z0 + s);
        let v = vec![x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
        let t = vec![0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
        Mesh { v, t }
    }

    #[test]
    fn cube_volume_sign() {
        let c = cube(0.0, 0.0, 0.0, 10.0);
        let p = boolean("union", &c, &cube(100.0, 0.0, 0.0, 1.0)).unwrap();
        assert!((polys_volume(&p) - 1001.0).abs() < 1e-6, "{}", polys_volume(&p));
    }

    #[test]
    fn booleans_of_overlapping_cubes() {
        let (a, b) = (cube(0.0, 0.0, 0.0, 10.0), cube(5.0, 5.0, 5.0, 10.0));
        let u = polys_volume(&boolean("union", &a, &b).unwrap());
        let s = polys_volume(&boolean("subtract", &a, &b).unwrap());
        let i = polys_volume(&boolean("intersect", &a, &b).unwrap());
        assert!((u - 1875.0).abs() < 1e-6, "union {u}");
        assert!((s - 875.0).abs() < 1e-6, "subtract {s}");
        assert!((i - 125.0).abs() < 1e-6, "intersect {i}");
    }

    #[test]
    fn rejects_bad_input() {
        let bad = Mesh { v: vec![0.0; 9], t: vec![0, 1, 7] };
        assert!(boolean("union", &bad, &cube(0.0, 0.0, 0.0, 1.0)).is_err());
        assert!(boolean("explode", &cube(0.0, 0.0, 0.0, 1.0), &cube(0.0, 0.0, 0.0, 1.0)).is_err());
    }

    #[test]
    fn many_polygons_do_not_overflow_the_stack() {
        // a 2000-sided prism subtracted from a big cube: deep BSP trees
        let n = 2000;
        let mut v = Vec::new();
        let mut t = Vec::new();
        for i in 0..n {
            let a = i as f64 / n as f64 * std::f64::consts::TAU;
            v.extend_from_slice(&[3.0 * a.cos(), 3.0 * a.sin(), -1.0]);
            v.extend_from_slice(&[3.0 * a.cos(), 3.0 * a.sin(), 11.0]);
        }
        let c0 = (2 * n) as u32;
        v.extend_from_slice(&[0.0, 0.0, -1.0, 0.0, 0.0, 11.0]);
        for i in 0..n as u32 {
            let j = (i + 1) % n as u32;
            t.extend_from_slice(&[2 * i, 2 * j, 2 * j + 1, 2 * i, 2 * j + 1, 2 * i + 1]);
            t.extend_from_slice(&[c0, 2 * j, 2 * i, c0 + 1, 2 * i + 1, 2 * j + 1]);
        }
        let prism = Mesh { v, t };
        let r = boolean("subtract", &cube(-5.0, -5.0, 0.0, 10.0), &prism).unwrap();
        let vol = polys_volume(&r);
        let hole = 0.5 * n as f64 * 9.0 * (std::f64::consts::TAU / n as f64).sin() * 10.0;
        assert!((vol - (1000.0 - hole)).abs() < 1e-3, "{vol}");
    }
}
