// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! External nonlinear FEA bridge (Gmsh + CalculiX `ccx`).
//!
//! Runs user-installed `gmsh` and `ccx` as separate child processes inside an isolated temporary
//! folder, matching the commercial-licence-safe pattern used in `dwg.rs`.
//! No GPL solver code is linked or bundled into Cadora.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolStatus {
    pub found: bool,
    pub path: Option<String>,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeaTools {
    pub gmsh: ToolStatus,
    pub ccx: ToolStatus,
    pub ready_axisym: bool,
    pub ready_3d: bool,
    pub threads: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ForcePoint {
    pub time: f64,
    pub force_kn: f64,
    /// part of it along Z: a tool pressed on a sector also gets a sideways force
    pub fz_kn: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrdNode {
    pub id: i64,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub ux: f64,
    pub uy: f64,
    pub uz: f64,
    pub mises: f64,
    pub peeq: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeaSurfaceMesh {
    /// Flattened base vertex positions [x0, y0, z0, ...]
    pub positions: Vec<f32>,
    /// Flattened vertex displacements [ux0, uy0, uz0, ...]
    pub displacements: Vec<f32>,
    /// Exterior boundary triangle indices [a0, b0, c0, ...]
    pub indices: Vec<u32>,
    /// Per-vertex von Mises stress (MPa)
    pub mises: Vec<f32>,
    /// Per-vertex equivalent plastic strain (PEEQ)
    pub peeq: Vec<f32>,
    /// Per-vertex displacement magnitude (mm)
    pub disp_mag: Vec<f32>,
    pub element_count: usize,
    pub tri_count: usize,
    /// Solver node number of every vertex
    pub node_ids: Vec<i64>,
}

/// One time step: ux, uy, uz, von Mises stress, plastic strain of every node, in the order of `FrdResult::nodes`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeaFrame {
    pub time: f64,
    pub data: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrdResult {
    pub nodes: Vec<FrdNode>,
    pub max_mises: f64,
    pub max_peeq: f64,
    pub max_disp: f64,
    pub forces: Vec<ForcePoint>,
    pub last_time: f64,
    pub elapsed_ms: u64,
    pub log_tail: String,
    pub surface: Option<FeaSurfaceMesh>,
    /// Time steps, the last one is the result itself. Thinned out evenly when a model is large.
    pub frames: Vec<FeaFrame>,
}

/// Numbers kept for all time steps together, so that a large 3D model does not fill the memory of the window
const MAX_FRAME_VALUES: usize = 1_500_000;

#[derive(Default)]
pub struct FeaJobs {
    pub cancel_flags: Mutex<HashMap<String, Arc<Mutex<bool>>>>,
}

impl FeaJobs {
    pub fn register(&self, id: &str) -> Arc<Mutex<bool>> {
        let flag = Arc::new(Mutex::new(false));
        self.cancel_flags.lock().unwrap().insert(id.to_string(), flag.clone());
        flag
    }
    pub fn cancel(&self, id: &str) -> bool {
        if let Some(flag) = self.cancel_flags.lock().unwrap().get(id) {
            *flag.lock().unwrap() = true;
            true
        } else {
            false
        }
    }
    pub fn finish(&self, id: &str) {
        self.cancel_flags.lock().unwrap().remove(id);
    }
}

fn candidate_paths(names: &[&str], custom: Option<&str>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(c) = custom {
        let p = PathBuf::from(c.trim());
        if !c.trim().is_empty() && p.exists() {
            out.push(p);
        }
    }
    for n in names {
        if let Ok(p) = which::which(n) {
            out.push(p);
        }
    }
    if cfg!(target_os = "windows") {
        let prefix = if names.iter().any(|n| n.starts_with("gmsh")) { "gmsh" } else { "ccx" };
        let mut dirs: Vec<PathBuf> = [
            "C:\\Program Files\\Gmsh",
            "C:\\Program Files\\CalculiX",
            "C:\\CalculiX",
            "C:\\gmsh",
        ]
        .into_iter()
        .map(PathBuf::from)
        .collect();
        let mut roots: Vec<PathBuf> = ["C:\\", "C:\\Program Files", "C:\\Program Files (x86)"]
            .into_iter()
            .map(PathBuf::from)
            .collect();
        if let Ok(home) = std::env::var("USERPROFILE") {
            roots.push(PathBuf::from(&home).join("Downloads"));
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            roots.push(PathBuf::from(local));
        }
        for root in roots {
            if let Ok(entries) = std::fs::read_dir(&root) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() {
                        let lo = entry.file_name().to_string_lossy().to_ascii_lowercase();
                        if lo.starts_with("gmsh") || lo.starts_with("calculix") || lo.starts_with("ccx") {
                            dirs.push(p);
                        }
                    }
                }
            }
        }
        let mut subdirs = Vec::new();
        for d in &dirs {
            if let Ok(entries) = std::fs::read_dir(d) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() {
                        subdirs.push(p);
                    }
                }
            }
        }
        dirs.extend(subdirs);
        for base in &dirs {
            for n in names {
                let p = base.join(n);
                if p.exists() {
                    out.push(p);
                }
                let p_exe = base.join(format!("{n}.exe"));
                if p_exe.exists() {
                    out.push(p_exe);
                }
            }
        }
        for base in &dirs {
            if let Ok(entries) = std::fs::read_dir(base) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    let lo = entry.file_name().to_string_lossy().to_ascii_lowercase();
                    if p.is_file() && lo.starts_with(prefix) && lo.ends_with(".exe") {
                        out.push(p);
                    }
                }
            }
        }
    } else {
        for dir in ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin", "/opt/calculix/bin"] {
            for n in names {
                let p = PathBuf::from(dir).join(n);
                if p.exists() {
                    out.push(p);
                }
            }
        }
    }
    out
}

fn probe_version(path: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(path);
    cmd.args(args).stdout(Stdio::piped()).stderr(Stdio::piped());
    let out = cmd.output().ok()?;
    let txt = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    txt.lines()
        .map(|l| l.trim())
        .find(|l| !l.is_empty())
        .map(|s| s.chars().take(100).collect())
}

pub fn detect_tools(custom_gmsh: Option<&str>, custom_ccx: Option<&str>) -> FeaTools {
    let gmsh_path = candidate_paths(&["gmsh", "gmsh.exe"], custom_gmsh).into_iter().next();
    let ccx_path = candidate_paths(&["ccx", "ccx.exe", "ccx_static", "ccx_dynamic"], custom_ccx)
        .into_iter()
        .next();

    let gmsh = match gmsh_path {
        Some(p) => ToolStatus {
            found: true,
            version: probe_version(&p, &["--version"]),
            path: Some(p.to_string_lossy().to_string()),
        },
        None => ToolStatus { found: false, path: None, version: None },
    };
    let ccx = match ccx_path {
        Some(p) => ToolStatus {
            found: true,
            version: probe_version(&p, &["-v"]),
            path: Some(p.to_string_lossy().to_string()),
        },
        None => ToolStatus { found: false, path: None, version: None },
    };
    let threads = std::thread::available_parallelism()
        .map(|n| n.get().clamp(1, 16))
        .unwrap_or(2);
    let ready_axisym = ccx.found;
    let ready_3d = ccx.found && gmsh.found;
    FeaTools { gmsh, ccx, ready_axisym, ready_3d, threads }
}

pub fn von_mises(s: [f64; 6]) -> f64 {
    let [sx, sy, sz, sxy, syz, szx] = s;
    let v = 0.5
        * ((sx - sy).powi(2)
            + (sy - sz).powi(2)
            + (sz - sx).powi(2)
            + 6.0 * (sxy.powi(2) + syz.powi(2) + szx.powi(2)));
    v.max(0.0).sqrt()
}

/// Extract whitespace-separated floating-point tokens from a CalculiX output line.
fn parse_floats(s: &str) -> Vec<f64> {
    s.split_whitespace().filter_map(|t| t.parse::<f64>().ok()).collect()
}

/// Parse CalculiX `.dat` TOTALS=ONLY reaction force blocks. Axisymmetric: the part along the axis (Y); solids: the whole force, whatever its direction.
pub fn parse_dat_forces(dat_text: &str, axisym: bool) -> Vec<ForcePoint> {
    let mut out = Vec::new();
    let mut cur_time: Option<f64> = None;
    let mut expect_total = false;
    for raw in dat_text.lines() {
        let lower = raw.to_ascii_lowercase();
        if lower.contains("total") && lower.contains("force") && lower.contains("time") {
            let nums = parse_floats(raw);
            cur_time = nums.last().copied();
            expect_total = true;
            continue;
        }
        if expect_total && !raw.trim().is_empty() {
            let nums = parse_floats(raw);
            if nums.len() >= 2 {
                let fy = if axisym || nums.len() < 3 { nums[1].abs() } else { (nums[0].powi(2) + nums[1].powi(2) + nums[2].powi(2)).sqrt() };
                if fy.is_finite() {
                    out.push(ForcePoint {
                        time: cur_time.unwrap_or((out.len() + 1) as f64),
                        force_kn: fy / 1000.0,
                        fz_kn: nums.get(2).map_or(0.0, |z| z.abs() / 1000.0),
                    });
                }
                expect_total = false;
            }
        }
    }
    out
}

/// Numbers of a result line from byte 13 on: 12 characters each. Some Windows builds write exponents with three digits (1.0E-001),
/// which makes every number wider, so each one is read up to the end of its exponent. "NaN" and the like count as 0.
fn parse_frd_chunks(line: &str) -> Vec<f64> {
    let b = line.as_bytes();
    let mut vals = Vec::new();
    let mut i = 13usize;
    while i < b.len() {
        while i < b.len() && b[i].is_ascii_whitespace() {
            i += 1;
        }
        let start = i;
        while i < b.len() && !b[i].is_ascii_whitespace() && b[i] != b'E' && b[i] != b'e' && !(i > start && (b[i] == b'-' || b[i] == b'+')) {
            i += 1;
        }
        if i < b.len() && (b[i] == b'E' || b[i] == b'e') {
            i += 1;
            if i < b.len() && (b[i] == b'-' || b[i] == b'+') {
                i += 1;
            }
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            // "1.00000E-0012.50000E+000": no blank before a positive number, its first digit is not part of the exponent
            if i < b.len() && b[i] == b'.' {
                i -= 1;
            }
        }
        if i == start {
            break;
        }
        vals.push(std::str::from_utf8(&b[start..i]).ok().and_then(|t| t.parse::<f64>().ok()).filter(|v| v.is_finite()).unwrap_or(0.0));
    }
    vals
}

/// Add a triangle face keyed by sorted vertex IDs so interior shared faces cancel out.
fn push_tri_face(faces: &mut HashMap<[i64; 3], [i64; 3]>, counts: &mut HashMap<[i64; 3], usize>, tri: [i64; 3]) {
    let mut key = tri;
    key.sort_unstable();
    let c = counts.entry(key).or_insert(0);
    *c += 1;
    if *c == 1 {
        faces.insert(key, tri);
    } else {
        faces.remove(&key);
    }
}

/// Build an exterior-only indexed triangle mesh from parsed nodes + solid elements.
fn build_surface_mesh(nodes: &[FrdNode], tets: &[[i64; 4]], hexes: &[[i64; 8]], quads: &[[i64; 4]]) -> Option<FeaSurfaceMesh> {
    if tets.is_empty() && hexes.is_empty() && quads.is_empty() {
        return None;
    }
    let mut faces: HashMap<[i64; 3], [i64; 3]> = HashMap::new();
    let mut counts: HashMap<[i64; 3], usize> = HashMap::new();
    for t in tets {
        let [a, b, c, d] = *t;
        push_tri_face(&mut faces, &mut counts, [a, c, b]);
        push_tri_face(&mut faces, &mut counts, [a, b, d]);
        push_tri_face(&mut faces, &mut counts, [b, c, d]);
        push_tri_face(&mut faces, &mut counts, [a, d, c]);
    }
    for h in hexes {
        let [n0, n1, n2, n3, n4, n5, n6, n7] = *h;
        let qfaces = [
            [n0, n3, n2, n1], [n4, n5, n6, n7],
            [n0, n1, n5, n4], [n2, n3, n7, n6],
            [n0, n4, n7, n3], [n1, n2, n6, n5],
        ];
        for [a, b, c, d] in qfaces {
            push_tri_face(&mut faces, &mut counts, [a, b, c]);
            push_tri_face(&mut faces, &mut counts, [a, c, d]);
        }
    }
    if tets.is_empty() && hexes.is_empty() {
        for q in quads {
            let [a, b, c, d] = *q;
            faces.insert([a, b, c], [a, b, c]);
            faces.insert([a, c, d], [a, c, d]);
        }
    }
    if faces.is_empty() {
        return None;
    }
    let node_by_id: HashMap<i64, &FrdNode> = nodes.iter().map(|n| (n.id, n)).collect();
    let mut remap: HashMap<i64, u32> = HashMap::new();
    let mut positions = Vec::new();
    let mut displacements = Vec::new();
    let mut mises = Vec::new();
    let mut peeq = Vec::new();
    let mut disp_mag = Vec::new();
    let mut indices = Vec::with_capacity(faces.len() * 3);
    let mut node_ids = Vec::new();

    for tri in faces.values() {
        if !tri.iter().all(|id| node_by_id.contains_key(id)) {
            continue;
        }
        for &id in tri {
            let idx = *remap.entry(id).or_insert_with(|| {
                let n = node_by_id[&id];
                let k = (positions.len() / 3) as u32;
                node_ids.push(id);
                positions.push(n.x as f32);
                positions.push(n.y as f32);
                positions.push(n.z as f32);
                displacements.push(n.ux as f32);
                displacements.push(n.uy as f32);
                displacements.push(n.uz as f32);
                mises.push(n.mises as f32);
                peeq.push(n.peeq as f32);
                disp_mag.push((n.ux * n.ux + n.uy * n.uy + n.uz * n.uz).sqrt() as f32);
                k
            });
            indices.push(idx);
        }
    }
    let tri_count = indices.len() / 3;
    if tri_count == 0 {
        return None;
    }
    Some(FeaSurfaceMesh {
        positions,
        displacements,
        indices,
        mises,
        peeq,
        disp_mag,
        element_count: tets.len() + hexes.len() + quads.len(),
        tri_count,
        node_ids,
    })
}

/// Adds the state of all nodes as a time step; every other step goes when there are too many numbers.
fn push_frame(frames: &mut Vec<FeaFrame>, ids: &mut Vec<i64>, nodes: &HashMap<i64, FrdNode>, time: f64) {
    if ids.len() != nodes.len() {
        *ids = nodes.keys().copied().collect();
        ids.sort_unstable();
    }
    let mut data = Vec::with_capacity(ids.len() * 5);
    for n in ids.iter().map(|id| &nodes[id]) {
        data.extend([n.ux as f32, n.uy as f32, n.uz as f32, n.mises as f32, n.peeq as f32]);
    }
    frames.push(FeaFrame { time, data });
    if frames.len() > 2 && frames.len() * ids.len() * 5 > MAX_FRAME_VALUES {
        let mut i = 0;
        let last = frames.len() - 1;
        frames.retain(|_| {
            i += 1;
            (i - 1) % 2 == 0 || i - 1 == last
        });
    }
}

/// Parse CalculiX ASCII `.frd` result file keeping the latest converged step and exterior surface.
pub fn parse_frd(frd_text: &str) -> FrdResult {
    let mut nodes_map: HashMap<i64, FrdNode> = HashMap::new();
    let mut tets: Vec<[i64; 4]> = Vec::new();
    let mut hexes: Vec<[i64; 8]> = Vec::new();
    let mut quads: Vec<[i64; 4]> = Vec::new();
    let mut mode = ""; // "nodes" | "elems" | "disp" | "stress" | "peeq"
    let mut cur_etype: i64 = 0;
    let mut last_time = 0.0f64;
    let mut frames: Vec<FeaFrame> = Vec::new();
    let mut ids: Vec<i64> = Vec::new();

    for line in frd_text.lines() {
        let trimmed = line.trim_start();
        if line.starts_with("    2C") {
            mode = "nodes";
            continue;
        }
        if line.starts_with("    3C") {
            mode = "elems";
            continue;
        }
        if line.starts_with("  100C") {
            // fixed columns: set number in 7..12, time in 12..24; node count, step and more follow
            if let Some(t) = line.get(12..24).and_then(|t| t.trim().parse::<f64>().ok()) {
                if t != last_time && last_time > 0.0 {
                    push_frame(&mut frames, &mut ids, &nodes_map, last_time);
                }
                last_time = t;
            }
            mode = "";
            continue;
        }
        if line.starts_with(" -4") {
            let toks: Vec<&str> = line.split_whitespace().collect();
            let has = |k: &str| toks.iter().any(|t| t.eq_ignore_ascii_case(k));
            mode = if has("DISP") {
                "disp"
            } else if has("STRESS") {
                "stress"
            } else if has("PEEQ") || has("PE") {
                "peeq"
            } else {
                ""
            };
            continue;
        }
        if line.starts_with(" -3") {
            mode = "";
            continue;
        }
        if mode == "elems" {
            if trimmed.starts_with("-1") {
                let toks: Vec<i64> = trimmed.split_whitespace().filter_map(|s| s.parse::<i64>().ok()).collect();
                cur_etype = if toks.len() >= 3 { toks[2] } else { 0 };
            } else if trimmed.starts_with("-2") {
                let ids: Vec<i64> = trimmed.split_whitespace().skip(1).filter_map(|s| s.parse::<i64>().ok()).collect();
                match cur_etype {
                    3 | 6 if ids.len() >= 4 => tets.push([ids[0], ids[1], ids[2], ids[3]]), // C3D4 / C3D10 corner nodes
                    1 if ids.len() >= 8 => hexes.push([ids[0], ids[1], ids[2], ids[3], ids[4], ids[5], ids[6], ids[7]]), // C3D8
                    9 if ids.len() >= 4 => quads.push([ids[0], ids[1], ids[2], ids[3]]), // CAX4/S4
                    _ => {}
                }
            }
            continue;
        }
        if !trimmed.starts_with("-1") {
            continue;
        }
        let id_str = line.get(3..13).map(str::trim).unwrap_or("");
        let Ok(id) = id_str.parse::<i64>() else { continue };
        let vals = parse_frd_chunks(line);
        match mode {
            "nodes" if vals.len() >= 3 => {
                nodes_map.entry(id).or_insert(FrdNode {
                    id,
                    x: vals[0],
                    y: vals[1],
                    z: vals[2],
                    ux: 0.0,
                    uy: 0.0,
                    uz: 0.0,
                    mises: 0.0,
                    peeq: 0.0,
                });
            }
            "disp" if vals.len() >= 3 => {
                if let Some(n) = nodes_map.get_mut(&id) {
                    n.ux = vals[0];
                    n.uy = vals[1];
                    n.uz = vals[2];
                }
            }
            "stress" if vals.len() >= 6 => {
                if let Some(n) = nodes_map.get_mut(&id) {
                    n.mises = von_mises([vals[0], vals[1], vals[2], vals[3], vals[4], vals[5]]);
                }
            }
            "peeq" if !vals.is_empty() => {
                if let Some(n) = nodes_map.get_mut(&id) {
                    n.peeq = vals[0].max(0.0);
                }
            }
            _ => {}
        }
    }

    if last_time > 0.0 && !nodes_map.is_empty() {
        push_frame(&mut frames, &mut ids, &nodes_map, last_time);
    }
    let mut nodes: Vec<FrdNode> = nodes_map.into_values().collect();
    nodes.sort_by_key(|n| n.id);
    let mut max_mises = 0.0f64;
    let mut max_peeq = 0.0f64;
    let mut max_disp = 0.0f64;
    for n in &nodes {
        max_mises = max_mises.max(n.mises);
        max_peeq = max_peeq.max(n.peeq);
        let d = (n.ux * n.ux + n.uy * n.uy + n.uz * n.uz).sqrt();
        max_disp = max_disp.max(d);
    }
    let surface = build_surface_mesh(&nodes, &tets, &hexes, &quads);

    FrdResult {
        nodes,
        max_mises,
        max_peeq,
        max_disp,
        forces: Vec::new(),
        last_time,
        elapsed_ms: 0,
        log_tail: String::new(),
        surface,
        frames,
    }
}

/// Lets the user's gmsh mesh one STEP file, once for every script in `geo_texts`, in a temporary folder of its own.
/// Gives back the mesh files as text. The scripts read `assembly.step`; the file names are fixed here, nothing goes through a shell.
pub fn run_gmsh_meshes(gmsh_path: &Path, step_text: &str, geo_texts: &[String], timeout_secs: u64, cancel_flag: Arc<Mutex<bool>>) -> Result<Vec<String>, String> {
    let limit = Instant::now() + Duration::from_secs(timeout_secs.clamp(5, 3600));
    let dir = tempfile::tempdir().map_err(|e| format!("tempdir failed: {e}"))?;
    std::fs::write(dir.path().join("assembly.step"), step_text).map_err(|e| format!("failed to write assembly.step: {e}"))?;
    let mut meshes = Vec::new();
    for (k, geo) in geo_texts.iter().enumerate() {
        let (script, mesh, log) = (format!("job{k}.geo"), format!("mesh{k}.inp"), dir.path().join(format!("gmsh{k}.log")));
        std::fs::write(dir.path().join(&script), geo).map_err(|e| format!("failed to write {script}: {e}"))?;
        let out = std::fs::File::create(&log).map_err(|e| format!("gmsh log: {e}"))?;
        let err = out.try_clone().map_err(|e| format!("gmsh log: {e}"))?;
        let mut cmd = Command::new(gmsh_path);
        cmd.current_dir(dir.path())
            .args(["-3", script.as_str(), "-o", mesh.as_str(), "-format", "inp"])
            .stdin(Stdio::null())
            .stdout(out)
            .stderr(err);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = cmd.spawn().map_err(|e| format!("failed to launch gmsh: {e}"))?;
        let status = loop {
            if let Some(s) = child.try_wait().map_err(|e| format!("gmsh wait failed: {e}"))? {
                break s;
            }
            let stop = if *cancel_flag.lock().unwrap() { "FEA job cancelled by user." } else if Instant::now() > limit { "gmsh took too long and was stopped." } else { "" };
            if !stop.is_empty() {
                let _ = child.kill();
                let _ = child.wait();
                return Err(stop.into());
            }
            std::thread::sleep(Duration::from_millis(40));
        };
        match std::fs::read_to_string(dir.path().join(&mesh)) {
            Ok(text) if status.success() => meshes.push(text),
            _ => {
                let said = std::fs::read(&log).map(|b| String::from_utf8_lossy(&b).to_string()).unwrap_or_default();
                let errors: Vec<&str> = said.lines().filter(|l| l.starts_with("Error")).take(6).collect();
                return Err(format!("gmsh could not mesh the solids ({status}). {}", errors.join(" ")));
            }
        }
    }
    Ok(meshes)
}

/// Factor from the forces CalculiX prints to the forces of the whole part. An axisymmetric model is
/// expanded to a 2 degree slice and its forces are those of the slice: 360 / 2 = 180 times too small.
pub fn force_scale(inp_text: &str) -> f64 {
    let axisym = inp_text.lines().any(|l| {
        let l = l.to_ascii_uppercase().replace(' ', "");
        l.starts_with("*ELEMENT,") && l.contains("TYPE=CAX")
    });
    if axisym { 180.0 } else { 1.0 }
}

/// Run CalculiX `ccx` inside an isolated temp dir on `inp_text` (no shell strings).
pub fn run_ccx_deck<F>(
    ccx_path: &Path,
    inp_text: &str,
    threads: usize,
    timeout_secs: u64,
    cancel_flag: Arc<Mutex<bool>>,
    mut on_log: F,
) -> Result<FrdResult, String>
where
    F: FnMut(&str),
{
    let started = Instant::now();
    let dir = tempfile::tempdir().map_err(|e| format!("tempdir failed: {e}"))?;
    let inp_file = dir.path().join("job.inp");
    std::fs::write(&inp_file, inp_text).map_err(|e| format!("failed to write job.inp: {e}"))?;

    let mut cmd = Command::new(ccx_path);
    cmd.current_dir(dir.path())
        .arg("-i")
        .arg("job")
        .env("OMP_NUM_THREADS", threads.clamp(1, 16).to_string())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }

    let mut child = cmd.spawn().map_err(|e| format!("failed to launch ccx: {e}"))?;
    let stdout = child.stdout.take();
    let mut tail: Vec<String> = Vec::new();
    let mut solver = String::new(); // which equation solver this build uses
    let limit = Duration::from_secs(timeout_secs.clamp(10, 4 * 3600));

    if let Some(out) = stdout {
        let reader = BufReader::new(out);
        for line_res in reader.lines() {
            if *cancel_flag.lock().unwrap() {
                let _ = child.kill();
                let _ = child.wait();
                return Err("FEA job cancelled by user.".into());
            }
            if started.elapsed() > limit {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("FEA job timed out after {} s.", limit.as_secs()));
            }
            if let Ok(line) = line_res {
                let t = line.trim();
                if !t.is_empty() {
                    if solver.is_empty() && t.starts_with("Factoring the system") {
                        solver = t.to_string();
                    }
                    on_log(t);
                    tail.push(t.to_string());
                    if tail.len() > 25 {
                        tail.remove(0);
                    }
                }
            }
        }
    }

    let status = child.wait().map_err(|e| format!("ccx wait failed: {e}"))?;
    let frd_path = dir.path().join("job.frd");
    if !frd_path.exists() {
        return Err(format!(
            "CalculiX exited ({status}) without producing job.frd.\n{}",
            tail.join("\n")
        ));
    }
    let frd_text = std::fs::read_to_string(&frd_path).map_err(|e| format!("read job.frd: {e}"))?;
    let mut result = parse_frd(&frd_text);
    let dat_path = dir.path().join("job.dat");
    if dat_path.exists() {
        if let Ok(dat_text) = std::fs::read_to_string(&dat_path) {
            let scale = force_scale(inp_text);
            result.forces = parse_dat_forces(&dat_text, scale > 1.0);
            for f in &mut result.forces {
                f.force_kn *= scale;
            }
        }
    }
    result.elapsed_ms = started.elapsed().as_millis() as u64;
    if !solver.is_empty() {
        tail.push(solver);
    }
    result.log_tail = tail.join("\n");
    Ok(result)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    #[test]
    fn von_mises_uniaxial() {
        let vm = von_mises([250.0, 0.0, 0.0, 0.0, 0.0, 0.0]);
        assert!((vm - 250.0).abs() < 1e-6);
    }

    #[test]
    fn parses_dat_reaction_forces() {
        let dat = r#"
 total force (fx,fy,fz) for set NTOP and time  0.5000000E+00
        0.000000E+00 -1.250000E+05  0.000000E+00

 total force (fx,fy,fz) for set NTOP and time  0.1000000E+01
        0.000000E+00 -2.500000E+05  0.000000E+00
"#;
        let pts = parse_dat_forces(dat, true);
        assert_eq!(pts.len(), 2);
        assert!((pts[0].time - 0.5).abs() < 1e-6);
        assert!((pts[0].force_kn - 125.0).abs() < 1e-4);
        assert!((pts[1].force_kn - 250.0).abs() < 1e-4);
    }

    #[test]
    fn meshes_come_back_and_faults_are_told() {
        use std::os::unix::fs::PermissionsExt;
        // a stand-in for gmsh: copies the script and the STEP file into the mesh, or fails when the script says so
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("gmsh");
        std::fs::write(&exe, "#!/bin/sh\nif grep -q bad \"$2\"; then echo 'Error   : no volume'; exit 1; fi\nif grep -q slow \"$2\"; then sleep 30; fi\ncat \"$2\" assembly.step > \"$4\"\n").unwrap();
        std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o755)).unwrap();
        let run = |g: &[&str], stop: bool| run_gmsh_meshes(&exe, "STEP", &g.iter().map(|s| s.to_string()).collect::<Vec<_>>(), 60, Arc::new(Mutex::new(stop)));
        assert_eq!(run(&["a", "b"], false).unwrap(), vec!["aSTEP", "bSTEP"]);
        assert!(run(&["a", "bad"], false).unwrap_err().contains("no volume"));
        let t = Instant::now();
        assert!(run(&["slow"], true).unwrap_err().contains("cancelled"));
        assert!(t.elapsed().as_secs() < 10);
    }

    #[test]
    fn numbers_with_three_digit_exponents_are_read() {
        assert_eq!(parse_frd_chunks(" -1         1 0.00000E+00-1.49896E-04 2.50000E+00"), vec![0.0, -1.49896e-4, 2.5]);
        assert_eq!(parse_frd_chunks(" -1         1 0.00000E+000-1.49896E-004 2.50000E+000"), vec![0.0, -1.49896e-4, 2.5]);
        // older Windows builds: positive numbers stand side by side, also right behind the node number
        assert_eq!(parse_frd_chunks(" -1         21.00000E-0012.50000E+000-3.00000E+0026.12323E-017"), vec![0.1, 2.5, -300.0, 6.12323e-17]);
        assert_eq!(parse_frd_chunks(" -1         1 1.00000E+00         NaN 2.00000E+00"), vec![1.0, 0.0, 2.0]);
    }

    #[test]
    fn time_is_read_from_its_own_column() {
        // lines as CalculiX 2.21 writes them: more numbers follow the time
        let a = "  100CL  101 5.00000E-03          82                     0    1           1";
        let b = "  100CL  164 2.000000000          82                     0   64           1";
        assert_eq!(parse_frd(a).last_time, 0.005);
        assert_eq!(parse_frd(&format!("{a}\n{b}")).last_time, 2.0);
    }

    #[test]
    fn every_time_step_is_kept_and_thinned_when_large() {
        let step = |t: &str, u: &str| format!("  100CL  101 {t}           2                     0    1           1\n -4  DISP        4    1\n -1         1 0.00000E+00{u} 0.00000E+00\n -1         2 0.00000E+00{u} 0.00000E+00\n -3\n");
        let txt = format!("    2C                             2                                     1\n -1         2 1.00000E+00 0.00000E+00 0.00000E+00\n -1         1 0.00000E+00 0.00000E+00 0.00000E+00\n -3\n{}{}", step("5.00000E-01", "-1.00000E+00"), step("1.000000000", "-2.00000E+00"));
        let r = parse_frd(&txt);
        assert_eq!(r.frames.iter().map(|f| (f.time, f.data[1], f.data[6])).collect::<Vec<_>>(), vec![(0.5, -1.0, -1.0), (1.0, -2.0, -2.0)]);
        let nodes: HashMap<i64, FrdNode> = (0..50_000).map(|id| (id, FrdNode { id, x: 0.0, y: 0.0, z: 0.0, ux: 0.0, uy: 0.0, uz: 0.0, mises: 0.0, peeq: 0.0 })).collect();
        let (mut frames, mut ids) = (Vec::new(), Vec::new());
        for k in 1..=40 {
            push_frame(&mut frames, &mut ids, &nodes, k as f64);
            assert!(frames.len() <= 7);
        }
        assert_eq!(frames.last().unwrap().time, 40.0);
    }

    #[test]
    fn axisymmetric_forces_are_for_the_whole_part() {
        assert_eq!(force_scale("*HEADING\n*Element, type=CAX4, ELSET=E\n1, 1, 2, 3, 4\n"), 180.0);
        assert_eq!(force_scale("*ELEMENT, TYPE=C3D4, ELSET=E\n** TYPE=CAX4 only in a comment\n"), 1.0);
    }

    #[test]
    fn parses_frd_nodes_disp_stress_peeq() {
        let frd = [
            "    2C                              2                                     1",
            " -1         1 0.00000E+00 0.00000E+00 0.00000E+00",
            " -1         2 5.00000E+00 1.00000E+01 0.00000E+00",
            " -3",
            "  100CL  101 1.00000E+00",
            " -4  DISP        4    1",
            " -1         1 0.00000E+00 0.00000E+00 0.00000E+00",
            " -1         2 1.25000E+00-3.00000E+00 0.00000E+00",
            " -3",
            " -4  STRESS      6    1",
            " -1         2 0.00000E+00 3.20000E+02 0.00000E+00 0.00000E+00 0.00000E+00 0.00000E+00",
            " -3",
            " -4  PEEQ        1    1",
            " -1         2 4.10000E-01",
            " -3",
        ]
        .join("\n");
        let res = parse_frd(&frd);
        assert_eq!(res.nodes.len(), 2);
        assert!((res.max_mises - 320.0).abs() < 1e-3);
        assert!((res.max_peeq - 0.41).abs() < 1e-4);
        assert!((res.last_time - 1.0).abs() < 1e-6);
        assert!(res.max_disp > 3.2);
    }

    #[test]
    fn extracts_exterior_surface_for_two_tets() {
        let nodes = vec![
            FrdNode { id: 1, x: 0.0, y: 0.0, z: 0.0, ux: 0.0, uy: 0.0, uz: 0.0, mises: 100.0, peeq: 0.1 },
            FrdNode { id: 2, x: 1.0, y: 0.0, z: 0.0, ux: 0.0, uy: 0.0, uz: 0.0, mises: 200.0, peeq: 0.2 },
            FrdNode { id: 3, x: 0.0, y: 1.0, z: 0.0, ux: 0.0, uy: 0.0, uz: 0.0, mises: 150.0, peeq: 0.15 },
            FrdNode { id: 4, x: 0.0, y: 0.0, z: 1.0, ux: 0.0, uy: 0.0, uz: 0.5, mises: 300.0, peeq: 0.3 },
            FrdNode { id: 5, x: 0.0, y: 0.0, z: -1.0, ux: 0.0, uy: 0.0, uz: -0.5, mises: 120.0, peeq: 0.05 },
        ];
        // Two tetrahedra sharing interior face (1,2,3): 4 + 4 - 2 = 6 exterior triangles
        let surf = build_surface_mesh(&nodes, &[[1, 2, 3, 4], [1, 2, 3, 5]], &[], &[]).unwrap();
        assert_eq!(surf.tri_count, 6);
        assert_eq!(surf.element_count, 2);
        assert_eq!(surf.positions.len(), surf.mises.len() * 3);
    }

    #[test]
    fn custom_tool_detection() {
        let dir = tempfile::tempdir().unwrap();
        let fake_ccx = dir.path().join("ccx");
        std::fs::write(&fake_ccx, "#!/bin/sh\necho 'CalculiX Version 2.21'\n").unwrap();
        std::fs::set_permissions(&fake_ccx, std::fs::Permissions::from_mode(0o755)).unwrap();
        let info = detect_tools(None, Some(fake_ccx.to_str().unwrap()));
        assert!(info.ccx.found);
        assert!(info.ready_axisym);
        assert!(info.ccx.version.unwrap_or_default().contains("2.21"));
    }
}
