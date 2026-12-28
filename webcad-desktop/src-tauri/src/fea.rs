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
pub struct FrdResult {
    pub nodes: Vec<FrdNode>,
    pub max_mises: f64,
    pub max_peeq: f64,
    pub max_disp: f64,
    pub forces: Vec<ForcePoint>,
    pub last_time: f64,
    pub elapsed_ms: u64,
    pub log_tail: String,
}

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
        for base in [
            "C:\\Program Files\\Gmsh",
            "C:\\Program Files\\CalculiX",
            "C:\\CalculiX",
            "C:\\gmsh",
        ] {
            for n in names {
                let p = PathBuf::from(base).join(n);
                if p.exists() {
                    out.push(p);
                }
                let p_exe = PathBuf::from(base).join(format!("{n}.exe"));
                if p_exe.exists() {
                    out.push(p_exe);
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

/// Parse CalculiX `.dat` TOTALS=ONLY reaction force blocks.
pub fn parse_dat_forces(dat_text: &str) -> Vec<ForcePoint> {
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
                let fy = nums[1].abs();
                if fy.is_finite() {
                    out.push(ForcePoint {
                        time: cur_time.unwrap_or((out.len() + 1) as f64),
                        force_kn: fy / 1000.0,
                    });
                }
                expect_total = false;
            }
        }
    }
    out
}

/// Parse CalculiX fixed-width 12-char floating point chunks starting at byte offset 13.
fn parse_frd_chunks(line: &str) -> Vec<f64> {
    let bytes = line.as_bytes();
    if bytes.len() <= 13 {
        return Vec::new();
    }
    let mut vals = Vec::new();
    let mut i = 13usize;
    while i < bytes.len() {
        let end = (i + 12).min(bytes.len());
        if let Ok(slice) = std::str::from_utf8(&bytes[i..end]) {
            if let Ok(v) = slice.trim().parse::<f64>() {
                vals.push(v);
            }
        }
        i += 12;
    }
    vals
}

/// Parse CalculiX ASCII `.frd` result file keeping only the latest converged step.
pub fn parse_frd(frd_text: &str) -> FrdResult {
    let mut nodes_map: HashMap<i64, FrdNode> = HashMap::new();
    let mut mode = ""; // "nodes" | "disp" | "stress" | "peeq"
    let mut last_time = 0.0f64;

    for line in frd_text.lines() {
        let trimmed = line.trim_start();
        if line.starts_with("    2C") {
            mode = "nodes";
            continue;
        }
        if line.starts_with("  100C") {
            if let Some(rest) = line.get(6..) {
                if let Some(t) = parse_floats(rest).first() {
                    last_time = *t;
                }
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

    FrdResult {
        nodes,
        max_mises,
        max_peeq,
        max_disp,
        forces: Vec::new(),
        last_time,
        elapsed_ms: 0,
        log_tail: String::new(),
    }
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
    let limit = Duration::from_secs(timeout_secs.clamp(10, 1800));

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
            result.forces = parse_dat_forces(&dat_text);
        }
    }
    result.elapsed_ms = started.elapsed().as_millis() as u64;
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
        let pts = parse_dat_forces(dat);
        assert_eq!(pts.len(), 2);
        assert!((pts[0].time - 0.5).abs() < 1e-6);
        assert!((pts[0].force_kn - 125.0).abs() < 1e-4);
        assert!((pts[1].force_kn - 250.0).abs() < 1e-4);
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
