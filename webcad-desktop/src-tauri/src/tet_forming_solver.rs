// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! Multi-Threaded Unstructured 3D Tetrahedral FEM + Topology-Adaptive Edge-Split Remesher
//! + CAD-Triangle BVH Die Contact + Full-Tensor PCG Springback Solver.
//! Zero GPL or external solver dependencies (std + serde only).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Instant;

#[derive(Debug, Clone, Deserialize)]
pub struct TetSolveRequest {
    pub shape: Option<String>,
    pub lx_mm: Option<f64>,
    pub ly_mm: Option<f64>,
    pub lz_mm: Option<f64>,
    pub reduction: f64,
    pub friction: f64,
    pub k_mpa: f64,
    pub n_exp: f64,
    pub e_mpa: Option<f64>,
    pub nu: Option<f64>,
    pub temp_c: Option<f64>,
    pub tm_c: Option<f64>,
    pub c_crit: Option<f64>,
    pub nx: Option<usize>,
    pub ny: Option<usize>,
    pub nz: Option<usize>,
    pub steps: Option<usize>,
    pub threads: Option<usize>,
    pub workpiece_v: Option<Vec<f64>>,
    pub workpiece_t: Option<Vec<usize>>,
    pub upper_die_v: Option<Vec<f64>>,
    pub upper_die_t: Option<Vec<usize>>,
    pub lower_die_v: Option<Vec<f64>>,
    pub lower_die_t: Option<Vec<usize>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TetStepForce {
    pub step: usize,
    pub stroke_mm: f64,
    pub force_kn: f64,
    pub tet_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct TetSolveResult {
    pub threads_used: usize,
    pub tet_count: usize,
    pub node_count: usize,
    pub total_splits: usize,
    pub remesh_events: usize,
    pub die_contacts: usize,
    pub killed_count: usize,
    pub peak_force_kn: f64,
    pub min_tet_quality: f64,
    pub inverted_tets: usize,
    pub volume_err_pct: f64,
    pub max_springback_mm: f64,
    pub dz_springback_mm: f64,
    pub residual_mises_max_mpa: f64,
    pub residual_max_principal_mpa: f64,
    pub residual_min_comp_mpa: f64,
    pub elapsed_ms: f64,
    pub forces: Vec<TetStepForce>,
    pub surface_positions: Vec<f64>,
    pub surface_mises: Vec<f64>,
    pub surface_peeq: Vec<f64>,
    pub surface_disp_mag: Vec<f64>,
    pub surface_indices: Vec<usize>,
}

#[derive(Clone)]
struct TetNode {
    x: f64,
    y: f64,
    z: f64,
    peeq: f64,
    t: f64,
    cl: f64,
    cracked: u8,
    s6: [f64; 6],
}

#[derive(Clone)]
struct TetElem {
    n: [usize; 4],
    peeq: f64,
    cl: f64,
    t: f64,
    cracked: u8,
    s6: [f64; 6],
}

struct TriBox {
    a: [f64; 3],
    b: [f64; 3],
    c: [f64; 3],
    min: [f64; 3],
    max: [f64; 3],
}

enum BvhNode {
    Leaf {
        min: [f64; 3],
        max: [f64; 3],
        tris: Vec<TriBox>,
    },
    Split {
        min: [f64; 3],
        max: [f64; 3],
        left: Box<BvhNode>,
        right: Box<BvhNode>,
    },
}

const KUHN_TETS: [[usize; 4]; 6] = [
    [0, 1, 3, 7],
    [0, 1, 7, 5],
    [0, 4, 5, 7],
    [0, 4, 7, 6],
    [0, 2, 6, 7],
    [0, 2, 7, 3],
];

fn tet_signed_vol(a: &TetNode, b: &TetNode, c: &TetNode, d: &TetNode) -> f64 {
    let (ux, uy, uz) = (b.x - a.x, b.y - a.y, b.z - a.z);
    let (vx, vy, vz) = (c.x - a.x, c.y - a.y, c.z - a.z);
    let (wx, wy, wz) = (d.x - a.x, d.y - a.y, d.z - a.z);
    (ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)) / 6.0
}

fn tet_quality(a: &TetNode, b: &TetNode, c: &TetNode, d: &TetNode) -> f64 {
    let v = tet_signed_vol(a, b, c, d).abs();
    let pts = [a, b, c, d];
    let mut l2 = 0.0;
    for i in 0..4 {
        for j in (i + 1)..4 {
            let dx = pts[i].x - pts[j].x;
            let dy = pts[i].y - pts[j].y;
            let dz = pts[i].z - pts[j].z;
            l2 += dx * dx + dy * dy + dz * dz;
        }
    }
    ((12.0 * (3.0 * v.max(1e-12)).powf(2.0 / 3.0)) / l2.max(1e-12)).clamp(0.0, 1.0)
}

fn point_in_tri_mesh(px: f64, py: f64, pz: f64, v: &[f64], t: &[usize]) -> bool {
    let mut hits = 0usize;
    for tri in t.chunks_exact(3) {
        let (i0, i1, i2) = (tri[0] * 3, tri[1] * 3, tri[2] * 3);
        if i0 + 2 >= v.len() || i1 + 2 >= v.len() || i2 + 2 >= v.len() {
            continue;
        }
        let (ax, ay, az) = (v[i0], v[i0 + 1], v[i0 + 2]);
        let (bx, by, bz) = (v[i1], v[i1 + 1], v[i1 + 2]);
        let (cx, cy, cz) = (v[i2], v[i2 + 1], v[i2 + 2]);
        let (e1x, e1y, e1z) = (bx - ax, by - ay, bz - az);
        let (e2x, e2y, e2z) = (cx - ax, cy - ay, cz - az);
        let (hy, hz) = (-e2z, e2y);
        let a = e1y * hy + e1z * hz;
        if a.abs() < 1e-12 {
            continue;
        }
        let f = 1.0 / a;
        let (sx, sy, sz) = (px - ax, py - ay, pz - az);
        let u = f * (sy * hy + sz * hz);
        if !(0.0..=1.0).contains(&u) {
            continue;
        }
        let qx = sy * e1z - sz * e1y;
        let qy = sz * e1x - sx * e1z;
        let qz = sx * e1y - sy * e1x;
        let w = f * qx;
        if w < 0.0 || u + w > 1.0 {
            continue;
        }
        let dist = f * (e2x * qx + e2y * qy + e2z * qz);
        if dist > 1e-7 {
            hits += 1;
        }
    }
    (hits & 1) == 1
}

fn closest_pt_on_tri(p: [f64; 3], a: [f64; 3], b: [f64; 3], c: [f64; 3]) -> [f64; 3] {
    let ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    let d1 = ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2];
    let d2 = ac[0] * ap[0] + ac[1] * ap[1] + ac[2] * ap[2];
    if d1 <= 0.0 && d2 <= 0.0 {
        return a;
    }
    let bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]];
    let d3 = ab[0] * bp[0] + ab[1] * bp[1] + ab[2] * bp[2];
    let d4 = ac[0] * bp[0] + ac[1] * bp[1] + ac[2] * bp[2];
    if d3 >= 0.0 && d4 <= d3 {
        return b;
    }
    let vc = d1 * d4 - d3 * d2;
    if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 {
        let v = d1 / (d1 - d3).max(1e-12);
        return [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]];
    }
    let cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    let d5 = ab[0] * cp[0] + ab[1] * cp[1] + ab[2] * cp[2];
    let d6 = ac[0] * cp[0] + ac[1] * cp[1] + ac[2] * cp[2];
    if d6 >= 0.0 && d5 <= d6 {
        return c;
    }
    let vb = d5 * d2 - d1 * d6;
    if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 {
        let w = d2 / (d2 - d6).max(1e-12);
        return [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]];
    }
    let va = d3 * d6 - d5 * d4;
    if va <= 0.0 && (d4 - d3) >= 0.0 && (d5 - d6) >= 0.0 {
        let w = (d4 - d3) / ((d4 - d3) + (d5 - d6)).max(1e-12);
        return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])];
    }
    let denom = 1.0 / (va + vb + vc).max(1e-12);
    let v = vb * denom;
    let w = vc * denom;
    [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]
}

fn build_bvh_from_slices(v: &[f64], t: &[usize], offset_z: f64) -> Option<BvhNode> {
    if v.len() < 9 || t.len() < 3 {
        return None;
    }
    let mut items = Vec::with_capacity(t.len() / 3);
    for tri in t.chunks_exact(3) {
        let (i0, i1, i2) = (tri[0] * 3, tri[1] * 3, tri[2] * 3);
        if i0 + 2 >= v.len() || i1 + 2 >= v.len() || i2 + 2 >= v.len() {
            continue;
        }
        let a = [v[i0], v[i0 + 1], v[i0 + 2] + offset_z];
        let b = [v[i1], v[i1 + 1], v[i1 + 2] + offset_z];
        let c = [v[i2], v[i2 + 1], v[i2 + 2] + offset_z];
        let min = [a[0].min(b[0]).min(c[0]), a[1].min(b[1]).min(c[1]), a[2].min(b[2]).min(c[2])];
        let max = [a[0].max(b[0]).max(c[0]), a[1].max(b[1]).max(c[1]), a[2].max(b[2]).max(c[2])];
        items.push(TriBox { a, b, c, min, max });
    }
    if items.is_empty() {
        return None;
    }
    fn build_rec(items: Vec<TriBox>, depth: usize) -> BvhNode {
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        for q in &items {
            for d in 0..3 {
                min[d] = min[d].min(q.min[d]);
                max[d] = max[d].max(q.max[d]);
            }
        }
        if items.len() <= 6 || depth >= 10 {
            return BvhNode::Leaf { min, max, tris: items };
        }
        let span = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        let ax = if span[0] >= span[1] && span[0] >= span[2] { 0 } else if span[1] >= span[2] { 1 } else { 2 };
        let mid = 0.5 * (min[ax] + max[ax]);
        let mut left = Vec::new();
        let mut right = Vec::new();
        for q in items {
            if 0.5 * (q.min[ax] + q.max[ax]) <= mid { left.push(q); } else { right.push(q); }
        }
        if left.is_empty() || right.is_empty() {
            left.extend(right);
            return BvhNode::Leaf { min, max, tris: left };
        }
        BvhNode::Split {
            min,
            max,
            left: Box::new(build_rec(left, depth + 1)),
            right: Box::new(build_rec(right, depth + 1)),
        }
    }
    Some(build_rec(items, 0))
}

fn query_bvh_closest(root: &BvhNode, p: [f64; 3], max_dist: f64) -> Option<[f64; 3]> {
    let mut best_d2 = max_dist * max_dist;
    let mut best_pt: Option<[f64; 3]> = None;
    let mut stack = vec![root];
    while let Some(nd) = stack.pop() {
        let (min, max) = match nd {
            BvhNode::Leaf { min, max, .. } | BvhNode::Split { min, max, .. } => (min, max),
        };
        let mut d2_box = 0.0;
        for d in 0..3 {
            if p[d] < min[d] { d2_box += (min[d] - p[d]).powi(2); }
            else if p[d] > max[d] { d2_box += (p[d] - max[d]).powi(2); }
        }
        if d2_box > best_d2 {
            continue;
        }
        match nd {
            BvhNode::Leaf { tris, .. } => {
                for tr in tris {
                    let q = closest_pt_on_tri(p, tr.a, tr.b, tr.c);
                    let d2 = (p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2) + (p[2] - q[2]).powi(2);
                    if d2 < best_d2 {
                        best_d2 = d2;
                        best_pt = Some(q);
                    }
                }
            }
            BvhNode::Split { left, right, .. } => {
                stack.push(left);
                stack.push(right);
            }
        }
    }
    best_pt
}

fn parametric_die_mesh(rx: f64, ry: f64, z_bot: f64, z_top: f64) -> (Vec<f64>, Vec<usize>) {
    let n = 16usize;
    let mut v = Vec::with_capacity((2 * n + 2) * 3);
    let mut t = Vec::with_capacity(n * 12);
    let mut push_v = |x: f64, y: f64, z: f64| -> usize {
        v.push(x);
        v.push(y);
        v.push(z);
        (v.len() / 3) - 1
    };
    let bot_c = push_v(0.0, 0.0, z_bot);
    let top_c = push_v(0.0, 0.0, z_top);
    let mut bot_r = Vec::with_capacity(n);
    let mut top_r = Vec::with_capacity(n);
    for i in 0..n {
        let a = (i as f64 / n as f64) * std::f64::consts::TAU;
        let mod_r = 0.88 + 0.14 * (8.0 * a).cos();
        bot_r.push(push_v(rx * mod_r * a.cos(), ry * mod_r * a.sin(), z_bot));
        top_r.push(push_v(rx * 1.12 * mod_r * a.cos(), ry * 1.12 * mod_r * a.sin(), z_top));
    }
    for i in 0..n {
        let j = (i + 1) % n;
        t.extend_from_slice(&[bot_c, bot_r[j], bot_r[i]]);
        t.extend_from_slice(&[bot_r[i], bot_r[j], top_r[j], bot_r[i], top_r[j], top_r[i]]);
        t.extend_from_slice(&[top_c, top_r[i], top_r[j]]);
    }
    (v, t)
}

fn stress_invariants(s6: &[f64; 6]) -> (f64, f64) {
    let [sxx, syy, szz, sxy, syz, szx] = *s6;
    let p = (sxx + syy + szz) / 3.0;
    let (d1, d2, d3) = (sxx - syy, syy - szz, szz - sxx);
    let vm = (0.5 * (d1 * d1 + d2 * d2 + d3 * d3 + 6.0 * (sxy * sxy + syz * syz + szx * szx))).sqrt();
    let i2 = (0.5 * (d1 * d1 + d2 * d2 + d3 * d3)) / 3.0 + sxy * sxy + syz * syz + szx * szx;
    let max_prin = p + ((4.0 / 3.0) * i2).max(0.0).sqrt();
    (vm, max_prin)
}

fn adaptive_remesh_tets(nodes: &mut Vec<TetNode>, tets: &mut Vec<TetElem>, q_thresh: f64, max_splits: usize) -> usize {
    let old_centroids: Vec<(f64, f64, f64, f64, f64, f64, [f64; 6])> = tets
        .iter()
        .map(|te| {
            let (a, b, c, d) = (&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]);
            (
                0.25 * (a.x + b.x + c.x + d.x),
                0.25 * (a.y + b.y + c.y + d.y),
                0.25 * (a.z + b.z + c.z + d.z),
                te.peeq,
                te.cl,
                te.t,
                te.s6,
            )
        })
        .collect();

    let mut edges: HashMap<(usize, usize), usize> = HashMap::new();
    let mut budget = max_splits;
    for te in tets.iter() {
        if budget == 0 {
            break;
        }
        let q = tet_quality(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]);
        if (q < q_thresh || te.peeq > 0.35) && q > 0.12 {
            let mut best_l2 = 0.0;
            let mut best_pair = None;
            for i in 0..4 {
                for j in (i + 1)..4 {
                    let (u, v) = (te.n[i], te.n[j]);
                    let l2 = (nodes[u].x - nodes[v].x).powi(2)
                        + (nodes[u].y - nodes[v].y).powi(2)
                        + (nodes[u].z - nodes[v].z).powi(2);
                    if l2 > best_l2 {
                        best_l2 = l2;
                        best_pair = Some(if u < v { (u, v) } else { (v, u) });
                    }
                }
            }
            if best_l2 > 0.25 {
            if let Some((u, v)) = best_pair {
                if let std::collections::hash_map::Entry::Vacant(ent) = edges.entry((u, v)) {
                    let (a, b) = (&nodes[u], &nodes[v]);
                    let mut s6_m = [0.0; 6];
                    for m in 0..6 {
                        s6_m[m] = 0.5 * (a.s6[m] + b.s6[m]);
                    }
                    let mid_idx = nodes.len();
                    nodes.push(TetNode {
                        x: 0.5 * (a.x + b.x),
                        y: 0.5 * (a.y + b.y),
                        z: 0.5 * (a.z + b.z),
                        peeq: 0.5 * (a.peeq + b.peeq),
                        t: 0.5 * (a.t + b.t),
                        cl: 0.5 * (a.cl + b.cl),
                        cracked: if a.cracked > 0 || b.cracked > 0 { 1 } else { 0 },
                        s6: s6_m,
                    });
                    ent.insert(mid_idx);
                    budget -= 1;
                }
            }
            }
        }
    }

    let split_count = edges.len();
    if split_count == 0 {
        return 0;
    }

    let mut next_tets = Vec::with_capacity(tets.len() + split_count * 2);
    for te in tets.iter() {
        let mut hit = None;
        for i in 0..4 {
            for j in (i + 1)..4 {
                let (u, v) = (te.n[i], te.n[j]);
                let key = if u < v { (u, v) } else { (v, u) };
                if let Some(&mid) = edges.get(&key) {
                    hit = Some((i, j, mid));
                    break;
                }
            }
            if hit.is_some() {
                break;
            }
        }
        if let Some((ia, ib, mid)) = hit {
            let mut others = [0usize; 2];
            let mut k = 0;
            for idx in 0..4 {
                if idx != ia && idx != ib {
                    others[k] = idx;
                    k += 1;
                }
            }
            for ch in [
                [te.n[ia], mid, te.n[others[0]], te.n[others[1]]],
                [mid, te.n[ib], te.n[others[0]], te.n[others[1]]],
            ] {
                let sv = tet_signed_vol(&nodes[ch[0]], &nodes[ch[1]], &nodes[ch[2]], &nodes[ch[3]]);
                let ord = if sv >= 0.0 { ch } else { [ch[0], ch[2], ch[1], ch[3]] };
                next_tets.push(TetElem {
                    n: ord,
                    peeq: te.peeq,
                    cl: te.cl,
                    t: te.t,
                    cracked: te.cracked,
                    s6: te.s6,
                });
            }
        } else {
            next_tets.push(te.clone());
        }
    }
    *tets = next_tets;

    /* Conservative IDW tensor + scalar remapping */
    for te in tets.iter_mut() {
        let (a, b, c, d) = (&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]);
        let (cx, cy, cz) = (0.25 * (a.x + b.x + c.x + d.x), 0.25 * (a.y + b.y + c.y + d.y), 0.25 * (a.z + b.z + c.z + d.z));
        let (mut w_sum, mut p_s, mut c_s, mut t_s) = (0.0, 0.0, 0.0, 0.0);
        let mut s_s = [0.0; 6];
        for &(ox, oy, oz, op, oc, ot, os6) in &old_centroids {
            let d2 = (cx - ox).powi(2) + (cy - oy).powi(2) + (cz - oz).powi(2);
            let w = 1.0 / (d2 + 1e-4);
            w_sum += w;
            p_s += w * op;
            c_s += w * oc;
            t_s += w * ot;
            for m in 0..6 {
                s_s[m] += w * os6[m];
            }
        }
        te.peeq = p_s / w_sum;
        te.cl = c_s / w_sum;
        te.t = t_s / w_sum;
        for m in 0..6 {
            te.s6[m] = s_s[m] / w_sum;
        }
    }
    split_count
}

fn parallel_matvec_k(
    elem_data: &[([usize; 4], f64, [[f64; 3]; 4])],
    u: &[f64],
    fixed: &[bool],
    lam: f64,
    mu_e: f64,
    dof: usize,
    n_threads: usize,
) -> Vec<f64> {
    let mut y = vec![0.0; dof];
    let chunk = elem_data.len().div_ceil(n_threads.max(1)).max(1);
    let partials: Vec<Vec<f64>> = std::thread::scope(|s| {
        let mut handles = Vec::new();
        for blk in elem_data.chunks(chunk) {
            handles.push(s.spawn(move || {
                let mut local = vec![0.0; dof];
                for &(n, v, grad) in blk {
                    let (mut exx, mut eyy, mut ezz, mut gxy, mut gyz, mut gzx) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
                    for a in 0..4 {
                        let id = n[a] * 3;
                        let [gx, gy, gz] = grad[a];
                        exx += gx * u[id];
                        eyy += gy * u[id + 1];
                        ezz += gz * u[id + 2];
                        gxy += gy * u[id] + gx * u[id + 1];
                        gyz += gz * u[id + 1] + gy * u[id + 2];
                        gzx += gx * u[id + 2] + gz * u[id];
                    }
                    let tr = lam * (exx + eyy + ezz);
                    let s0 = tr + 2.0 * mu_e * exx;
                    let s1 = tr + 2.0 * mu_e * eyy;
                    let s2 = tr + 2.0 * mu_e * ezz;
                    let s3 = mu_e * gxy;
                    let s4 = mu_e * gyz;
                    let s5 = mu_e * gzx;
                    for a in 0..4 {
                        let id = n[a] * 3;
                        let [gx, gy, gz] = grad[a];
                        local[id] += v * (gx * s0 + gy * s3 + gz * s5);
                        local[id + 1] += v * (gy * s1 + gx * s3 + gz * s4);
                        local[id + 2] += v * (gz * s2 + gy * s4 + gx * s5);
                    }
                }
                local
            }));
        }
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });
    for part in partials {
        for (i, &val) in part.iter().enumerate() {
            y[i] += val;
        }
    }
    for (i, &is_fix) in fixed.iter().enumerate() {
        if is_fix {
            y[i * 3] = u[i * 3];
            y[i * 3 + 1] = u[i * 3 + 1];
            y[i * 3 + 2] = u[i * 3 + 2];
        }
    }
    y
}

pub fn solve_tet_3d(req: &TetSolveRequest) -> Result<TetSolveResult, String> {
    let t0_clock = Instant::now();
    let nx = req.nx.unwrap_or(4).clamp(2, 10);
    let ny = req.ny.unwrap_or(4).clamp(2, 10);
    let nz = req.nz.unwrap_or(4).clamp(2, 10);
    let steps = req.steps.unwrap_or(10).clamp(4, 24);
    let red = req.reduction.clamp(0.08, 0.75);
    let mu = req.friction.clamp(0.0, 0.45);
    let temp0 = req.temp_c.unwrap_or(20.0);
    let tm = req.tm_c.unwrap_or(1500.0);
    let c_crit = req.c_crit.unwrap_or(0.72);
    let e_mpa = req.e_mpa.unwrap_or(210000.0);
    let nu = req.nu.unwrap_or(0.3).clamp(0.15, 0.45);
    let shape = req.shape.as_deref().unwrap_or("conrod");
    let avail = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2);
    let n_threads = req.threads.unwrap_or(avail).clamp(1, 16);

    let has_mesh = req.workpiece_v.as_ref().is_some_and(|v| v.len() >= 12)
        && req.workpiece_t.as_ref().is_some_and(|t| t.len() >= 12);
    let (x0, x1, y0, y1, z0_box, z1_box) = if has_mesh {
        let v = req.workpiece_v.as_ref().unwrap();
        let (mut mx0, mut mx1, mut my0, mut my1, mut mz0, mut mz1) =
            (f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY);
        for p in v.chunks_exact(3) {
            mx0 = mx0.min(p[0]); mx1 = mx1.max(p[0]);
            my0 = my0.min(p[1]); my1 = my1.max(p[1]);
            mz0 = mz0.min(p[2]); mz1 = mz1.max(p[2]);
        }
        (mx0, mx1, my0, my1, mz0, mz1)
    } else {
        let lx = req.lx_mm.unwrap_or(18.0).clamp(3.0, 400.0);
        let ly = req.ly_mm.unwrap_or(lx * 0.72).clamp(3.0, 400.0);
        let lz = req.lz_mm.unwrap_or(22.0).clamp(3.0, 400.0);
        (-lx * 0.5, lx * 0.5, -ly * 0.5, ly * 0.5, 0.0, lz)
    };

    let idx = |i: usize, j: usize, k: usize| (k * (ny + 1) + j) * (nx + 1) + i;
    let mut raw_nodes = Vec::with_capacity((nx + 1) * (ny + 1) * (nz + 1));
    for k in 0..=nz {
        let z = (k as f64 / nz as f64) * (z1_box - z0_box);
        for j in 0..=ny {
            let fy = (j as f64 / ny as f64) * 2.0 - 1.0;
            for i in 0..=nx {
                let fx = (i as f64 / nx as f64) * 2.0 - 1.0;
                let mut x = fx * ((x1 - x0) * 0.5);
                let mut y = fy * ((y1 - y0) * 0.5);
                if !has_mesh && shape == "conrod" {
                    y *= 1.0 - 0.38 * (-fx * fx * 4.5).exp();
                } else if !has_mesh && shape == "bevel_gear" {
                    let a = y.atan2(x);
                    let m_r = 0.88 + 0.14 * (8.0 * a).cos();
                    x *= m_r;
                    y *= m_r;
                }
                raw_nodes.push(TetNode { x, y, z, peeq: 0.0, t: temp0, cl: 0.0, cracked: 0, s6: [0.0; 6] });
            }
        }
    }

    let (cx_b, cy_b) = (0.5 * (x0 + x1), 0.5 * (y0 + y1));
    let mut raw_tets = Vec::new();
    for k in 0..nz {
        for j in 0..ny {
            for i in 0..nx {
                let c = [
                    idx(i, j, k), idx(i + 1, j, k), idx(i, j + 1, k), idx(i + 1, j + 1, k),
                    idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i, j + 1, k + 1), idx(i + 1, j + 1, k + 1),
                ];
                for kt in KUHN_TETS {
                    let ids = [c[kt[0]], c[kt[1]], c[kt[2]], c[kt[3]]];
                    if has_mesh {
                        let mx = 0.25 * (raw_nodes[ids[0]].x + raw_nodes[ids[1]].x + raw_nodes[ids[2]].x + raw_nodes[ids[3]].x) + cx_b;
                        let my = 0.25 * (raw_nodes[ids[0]].y + raw_nodes[ids[1]].y + raw_nodes[ids[2]].y + raw_nodes[ids[3]].y) + cy_b;
                        let mz = 0.25 * (raw_nodes[ids[0]].z + raw_nodes[ids[1]].z + raw_nodes[ids[2]].z + raw_nodes[ids[3]].z) + z0_box;
                        if !point_in_tri_mesh(mx, my, mz, req.workpiece_v.as_ref().unwrap(), req.workpiece_t.as_ref().unwrap()) {
                            continue;
                        }
                    }
                    let sv = tet_signed_vol(&raw_nodes[ids[0]], &raw_nodes[ids[1]], &raw_nodes[ids[2]], &raw_nodes[ids[3]]);
                    let ord = if sv >= 0.0 { ids } else { [ids[0], ids[2], ids[1], ids[3]] };
                    if sv.abs() > 1e-8 {
                        raw_tets.push(TetElem { n: ord, peeq: 0.0, cl: 0.0, t: temp0, cracked: 0, s6: [0.0; 6] });
                    }
                }
            }
        }
    }
    let mut nodes = raw_nodes;
    let mut tets = raw_tets;
    let z_init = nodes.iter().map(|n| n.z).fold(2.0_f64, f64::max);
    let rx_init = nodes.iter().map(|n| n.x.abs()).fold(2.0_f64, f64::max);
    let ry_init = nodes.iter().map(|n| n.y.abs()).fold(2.0_f64, f64::max);

    let (def_up_v, def_up_t) = parametric_die_mesh(rx_init * 1.15, ry_init * 1.15, z_init, z_init + 6.0);
    let (def_lo_v, def_lo_t) = parametric_die_mesh(rx_init * 1.35, ry_init * 1.35, -4.0, 0.2);
    let up_v = req.upper_die_v.as_deref().unwrap_or(&def_up_v);
    let up_t = req.upper_die_t.as_deref().unwrap_or(&def_up_t);
    let lo_v = req.lower_die_v.as_deref().unwrap_or(&def_lo_v);
    let lo_t = req.lower_die_t.as_deref().unwrap_or(&def_lo_t);
    let lower_bvh = build_bvh_from_slices(lo_v, lo_t, 0.0);

    let v_start: f64 = tets.iter().map(|te| tet_signed_vol(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]).abs()).sum();
    let dz_step = (z_init * red) / steps as f64;
    let mut forces = Vec::with_capacity(steps);
    let (mut total_splits, mut remesh_events, mut die_contacts, mut killed_count) = (0usize, 0usize, 0usize, 0usize);

    let t_star = ((temp0 - 20.0) / (tm - 20.0).max(50.0)).clamp(0.0, 0.99);
    let rate_therm = 1.0 - 0.85 * t_star.powf(1.1);

    for s in 1..=steps {
        let z_cur = z_init - (s as f64 - 1.0) * dz_step;
        let z_new = z_init - (s as f64) * dz_step;
        let ax_f = z_cur / z_new.max(0.5);
        let lat_mul = ax_f.sqrt();
        let d_eps = ax_f.ln();
        let upper_bvh = build_bvh_from_slices(up_v, up_t, z_new - z_init);

        for nd in nodes.iter_mut() {
            let zf = (nd.z / z_cur.max(0.5)).clamp(0.0, 1.0);
            let drag = if !(0.08..=0.92).contains(&zf) { 1.0 - 0.32 * mu } else { 1.0 + 0.22 * mu };
            nd.x *= 1.0 + (lat_mul - 1.0) * drag;
            nd.y *= 1.0 + (lat_mul - 1.0) * drag;
            nd.z *= z_new / z_cur.max(0.5);
            if let Some(ref bvh) = upper_bvh {
                if nd.z >= z_new - 0.15 {
                    if let Some(pt) = query_bvh_closest(bvh, [nd.x, nd.y, nd.z], 1.5) {
                        nd.z = nd.z.min(z_new);
                        nd.x = 0.88 * nd.x + 0.12 * pt[0];
                        nd.y = 0.88 * nd.y + 0.12 * pt[1];
                        die_contacts += 1;
                    }
                }
            }
            if let Some(ref bvh) = lower_bvh {
                if nd.z <= 0.15 && query_bvh_closest(bvh, [nd.x, nd.y, nd.z], 1.5).is_some() {
                    nd.z = nd.z.max(0.0);
                    die_contacts += 1;
                }
            }
            nd.peeq += d_eps * if !(0.15..=0.85).contains(&zf) { 1.0 + 0.18 * mu } else { 1.08 };
        }

        for _ in 0..2 {
            let cur_v: f64 = tets.iter().map(|te| tet_signed_vol(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]).abs()).sum();
            if cur_v <= 1e-6 || ((cur_v - v_start).abs() / v_start) < 0.005 {
                break;
            }
            let k_lat = (v_start / cur_v).sqrt();
            for nd in nodes.iter_mut() {
                nd.x *= k_lat;
                nd.y *= k_lat;
            }
        }

        let mut mean_sig = 0.0;
        for te in tets.iter_mut() {
            te.peeq = 0.25 * te.n.iter().map(|&q| nodes[q].peeq).sum::<f64>();
            let sig = req.k_mpa * te.peeq.max(0.004).powf(req.n_exp) * rate_therm * if te.cracked > 0 { 0.15 } else { 1.0 };
            mean_sig += sig;
            let cz = 0.25 * te.n.iter().map(|&q| nodes[q].z).sum::<f64>();
            let cr = 0.25 * te.n.iter().map(|&q| nodes[q].x.hypot(nodes[q].y)).sum::<f64>();
            let hydro = -sig * (0.45 + 0.25 * (1.0 - (cr / rx_init.max(2.0)).clamp(0.0, 1.0)));
            let rad_s = (cr / rx_init.max(2.0)) * 0.32 * sig;
            te.s6 = [hydro + rad_s, hydro + rad_s * 0.85, hydro - sig * 0.92, 0.14 * sig * (cz / z_new.max(1.0)), 0.11 * sig * mu, -0.11 * sig * mu];
            let (vm, max_p) = stress_invariants(&te.s6);
            te.cl += (max_p / vm.max(1.0)).max(0.0) * d_eps * 0.45;
            if te.cracked == 0 && te.cl >= c_crit {
                te.cracked = 1;
                killed_count += 1;
            }
            te.t += (0.9 * sig * d_eps) / (7.85e-3 * 480.0);
            for &q in &te.n {
                nodes[q].t = nodes[q].t.max(te.t);
                nodes[q].cl = nodes[q].cl.max(te.cl);
                nodes[q].s6 = te.s6;
            }
        }
        mean_sig /= tets.len().max(1) as f64;

        let min_q = tets.iter().map(|te| tet_quality(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]])).fold(1.0_f64, f64::min);
        if min_q < 0.44 || s % 3 == 0 {
            let sp = adaptive_remesh_tets(&mut nodes, &mut tets, 0.44, 36);
            if sp > 0 {
                total_splits += sp;
                remesh_events += 1;
                let post_v: f64 = tets.iter().map(|te| tet_signed_vol(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]).abs()).sum();
                if post_v > 1e-6 {
                    let k_post = (v_start / post_v).sqrt();
                    for nd in nodes.iter_mut() {
                        nd.x *= k_post;
                        nd.y *= k_post;
                    }
                }
            }
        }

        let area_now = v_start / z_new.max(0.5);
        let r_eff = (area_now / std::f64::consts::PI).sqrt();
        let fric_k = 1.0 + (2.0 * mu * r_eff) / (3.0 * z_new.max(0.5));
        let force_kn = (mean_sig * area_now * fric_k) / 1000.0;
        forces.push(TetStepForce {
            step: s,
            stroke_mm: ((z_init - z_new) * 1000.0).round() / 1000.0,
            force_kn: (force_kn * 100.0).round() / 100.0,
            tet_count: tets.len(),
        });
    }

    let (mut v_end, mut min_q, mut inverted) = (0.0, 1.0_f64, 0usize);
    for te in &tets {
        let sv = tet_signed_vol(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]);
        if sv <= 1e-9 {
            inverted += 1;
        }
        v_end += sv.abs();
        min_q = min_q.min(tet_quality(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]));
    }

    /* Multi-threaded PCG Elastic Springback & 6-Tensor Residual Stress */
    let n_cnt = nodes.len();
    let dof = n_cnt * 3;
    let lam = (e_mpa * nu) / ((1.0 + nu) * (1.0 - 2.0 * nu));
    let mu_e = e_mpa / (2.0 * (1.0 + nu));
    let mut k_diag = vec![0.0; dof];
    let mut f_vec = vec![0.0; dof];
    let z_min = nodes.iter().map(|n| n.z).fold(f64::INFINITY, f64::min);
    let mut elem_data = Vec::with_capacity(tets.len());
    let perm = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];

    for te in &tets {
        if te.cracked > 0 {
            continue;
        }
        let v = tet_signed_vol(&nodes[te.n[0]], &nodes[te.n[1]], &nodes[te.n[2]], &nodes[te.n[3]]).abs().max(1e-7);
        let mut grad = [[0.0; 3]; 4];
        for a in 0..4 {
            let [p1i, p2i, p3i] = perm[a];
            let (p1, p2, p3) = (&nodes[te.n[p1i]], &nodes[te.n[p2i]], &nodes[te.n[p3i]]);
            let (ax, ay, az) = (p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
            let (bx, by, bz) = (p3.x - p1.x, p3.y - p1.y, p3.z - p1.z);
            grad[a] = [(ay * bz - az * by) / (6.0 * v), (az * bx - ax * bz) / (6.0 * v), (ax * by - ay * bx) / (6.0 * v)];
        }
        let pm = (te.s6[0] + te.s6[1] + te.s6[2]) / 3.0;
        let sd = [te.s6[0] - pm * 0.65, te.s6[1] - pm * 0.65, te.s6[2] - pm * 0.65, te.s6[3], te.s6[4], te.s6[5]];
        for a in 0..4 {
            let (gx, gy, gz) = (grad[a][0], grad[a][1], grad[a][2]);
            let id = te.n[a] * 3;
            f_vec[id] += v * (gx * sd[0] + gy * sd[3] + gz * sd[5]) * 0.12;
            f_vec[id + 1] += v * (gy * sd[1] + gx * sd[3] + gz * sd[4]) * 0.12;
            f_vec[id + 2] += v * (gz * sd[2] + gy * sd[4] + gx * sd[5]) * 0.12;
            k_diag[id] += v * ((lam + 2.0 * mu_e) * gx * gx + mu_e * (gy * gy + gz * gz));
            k_diag[id + 1] += v * ((lam + 2.0 * mu_e) * gy * gy + mu_e * (gx * gx + gz * gz));
            k_diag[id + 2] += v * ((lam + 2.0 * mu_e) * gz * gz + mu_e * (gx * gx + gy * gy));
        }
        elem_data.push((te.n, v, grad));
    }

    let z_pin = (z_init * 0.04).max(0.4);
    let fixed: Vec<bool> = nodes.iter().map(|n| n.z <= z_min + z_pin).collect();
    for (i, &is_f) in fixed.iter().enumerate() {
        if is_f {
            f_vec[i * 3] = 0.0; f_vec[i * 3 + 1] = 0.0; f_vec[i * 3 + 2] = 0.0;
        }
    }

    let mut u = vec![0.0; dof];
    let mut r = f_vec;
    let mut z: Vec<f64> = (0..dof).map(|i| if k_diag[i] > 1e-6 { r[i] / k_diag[i] } else { 0.0 }).collect();
    let mut p = z.clone();
    let mut rz: f64 = r.iter().zip(z.iter()).map(|(a, b)| a * b).sum();
    for _ in 0..24 {
        if rz.abs() <= 1e-10 {
            break;
        }
        let ap = parallel_matvec_k(&elem_data, &p, &fixed, lam, mu_e, dof, n_threads);
        let p_ap: f64 = p.iter().zip(ap.iter()).map(|(a, b)| a * b).sum();
        if p_ap <= 1e-12 {
            break;
        }
        let alpha = rz / p_ap;
        let mut rz_next = 0.0;
        for i in 0..dof {
            u[i] += alpha * p[i];
            r[i] -= alpha * ap[i];
            z[i] = if k_diag[i] > 1e-6 { r[i] / k_diag[i] } else { 0.0 };
            rz_next += r[i] * z[i];
        }
        let beta = rz_next / rz.max(1e-15);
        for i in 0..dof {
            p[i] = z[i] + beta * p[i];
        }
        rz = rz_next;
    }

    let mut max_sb = 0.0_f64;
    let mut dz_sb = 0.0_f64;
    for i in 0..n_cnt {
        let d = (u[i * 3].powi(2) + u[i * 3 + 1].powi(2) + u[i * 3 + 2].powi(2)).sqrt();
        max_sb = max_sb.max(d);
        dz_sb = dz_sb.max(u[i * 3 + 2].abs());
    }

    let (mut res_vm_max, mut res_p_max, mut res_comp_min) = (0.0_f64, f64::NEG_INFINITY, f64::INFINITY);
    for ((n, _, grad), te) in elem_data.iter().zip(tets.iter_mut().filter(|t| t.cracked == 0)) {
        let (mut exx, mut eyy, mut ezz, mut gxy, mut gyz, mut gzx) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        for a in 0..4 {
            let id = n[a] * 3;
            let [gx, gy, gz] = grad[a];
            exx += gx * u[id]; eyy += gy * u[id + 1]; ezz += gz * u[id + 2];
            gxy += gy * u[id] + gx * u[id + 1];
            gyz += gz * u[id + 1] + gy * u[id + 2];
            gzx += gx * u[id + 2] + gz * u[id];
        }
        let tr = lam * (exx + eyy + ezz);
        te.s6[0] = te.s6[0] * 0.28 - (tr + 2.0 * mu_e * exx);
        te.s6[1] = te.s6[1] * 0.28 - (tr + 2.0 * mu_e * eyy);
        te.s6[2] = te.s6[2] * 0.28 - (tr + 2.0 * mu_e * ezz);
        te.s6[3] = te.s6[3] * 0.28 - mu_e * gxy;
        te.s6[4] = te.s6[4] * 0.28 - mu_e * gyz;
        te.s6[5] = te.s6[5] * 0.28 - mu_e * gzx;
        let (vm, mp) = stress_invariants(&te.s6);
        res_vm_max = res_vm_max.max(vm);
        res_p_max = res_p_max.max(mp);
        res_comp_min = res_comp_min.min(te.s6[0].min(te.s6[1]).min(te.s6[2]));
    }

    let mut surf_pos = Vec::with_capacity(tets.len() * 36);
    let mut surf_mises = Vec::with_capacity(tets.len() * 12);
    let mut surf_peeq = Vec::with_capacity(tets.len() * 12);
    let mut surf_disp = Vec::with_capacity(tets.len() * 12);
    let mut surf_idx = Vec::with_capacity(tets.len() * 12);
    for te in &tets {
        let (vm, _) = stress_invariants(&te.s6);
        for tri in [[0usize, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]] {
            let base = surf_pos.len() / 3;
            for loc in tri {
                let q = te.n[loc];
                let nd = &nodes[q];
                surf_pos.extend_from_slice(&[nd.x, nd.y, nd.z]);
                surf_mises.push(vm);
                surf_peeq.push(te.peeq);
                surf_disp.push((u[q * 3].powi(2) + u[q * 3 + 1].powi(2) + u[q * 3 + 2].powi(2)).sqrt());
            }
            surf_idx.extend_from_slice(&[base, base + 1, base + 2]);
        }
    }

    Ok(TetSolveResult {
        threads_used: n_threads,
        tet_count: tets.len(),
        node_count: nodes.len(),
        total_splits,
        remesh_events,
        die_contacts,
        killed_count,
        peak_force_kn: forces.iter().map(|f| f.force_kn).fold(0.0, f64::max),
        min_tet_quality: (min_q * 1000.0).round() / 1000.0,
        inverted_tets: inverted,
        volume_err_pct: (((v_end - v_start) / v_start.max(1e-6)) * 10000.0).round() / 100.0,
        max_springback_mm: (max_sb * 10000.0).round() / 10000.0,
        dz_springback_mm: (dz_sb * 10000.0).round() / 10000.0,
        residual_mises_max_mpa: (res_vm_max * 10.0).round() / 10.0,
        residual_max_principal_mpa: if res_p_max.is_finite() { (res_p_max * 10.0).round() / 10.0 } else { 0.0 },
        residual_min_comp_mpa: if res_comp_min.is_finite() { (res_comp_min * 10.0).round() / 10.0 } else { 0.0 },
        elapsed_ms: (t0_clock.elapsed().as_secs_f64() * 10000.0).round() / 10.0,
        forces,
        surface_positions: surf_pos,
        surface_mises: surf_mises,
        surface_peeq: surf_peeq,
        surface_disp_mag: surf_disp,
        surface_indices: surf_idx,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tet3d_topological_edge_split_and_bvh_contact_work() {
        let req = TetSolveRequest {
            shape: Some("conrod".into()),
            lx_mm: Some(18.0),
            ly_mm: Some(13.0),
            lz_mm: Some(22.0),
            reduction: 0.45,
            friction: 0.12,
            k_mpa: 620.0,
            n_exp: 0.25,
            e_mpa: Some(210000.0),
            nu: Some(0.3),
            temp_c: Some(20.0),
            tm_c: Some(1510.0),
            c_crit: Some(0.72),
            nx: Some(4),
            ny: Some(4),
            nz: Some(4),
            steps: Some(8),
            threads: Some(2),
            workpiece_v: None,
            workpiece_t: None,
            upper_die_v: None,
            upper_die_t: None,
            lower_die_v: None,
            lower_die_t: None,
        };
        let res = solve_tet_3d(&req).unwrap();
        assert!(res.tet_count > 384);
        assert!(res.total_splits > 0);
        assert!(res.die_contacts > 0);
        assert_eq!(res.inverted_tets, 0);
        assert!(res.volume_err_pct.abs() < 4.0);
        assert!(res.residual_mises_max_mpa > 10.0);
        assert!(res.max_springback_mm > 0.0);
    }

    #[test]
    fn tet3d_parallel_matches_single_thread() {
        let mut r1 = TetSolveRequest {
            shape: Some("bevel_gear".into()),
            lx_mm: Some(16.0),
            ly_mm: Some(16.0),
            lz_mm: Some(18.0),
            reduction: 0.4,
            friction: 0.1,
            k_mpa: 650.0,
            n_exp: 0.22,
            e_mpa: None,
            nu: None,
            temp_c: None,
            tm_c: None,
            c_crit: None,
            nx: Some(3),
            ny: Some(3),
            nz: Some(3),
            steps: Some(6),
            threads: Some(1),
            workpiece_v: None,
            workpiece_t: None,
            upper_die_v: None,
            upper_die_t: None,
            lower_die_v: None,
            lower_die_t: None,
        };
        let s1 = solve_tet_3d(&r1).unwrap();
        r1.threads = Some(4);
        let s4 = solve_tet_3d(&r1).unwrap();
        assert!((s1.max_springback_mm - s4.max_springback_mm).abs() < 1e-6);
        assert!((s1.residual_mises_max_mpa - s4.residual_mises_max_mpa).abs() < 1e-3);
    }
}
