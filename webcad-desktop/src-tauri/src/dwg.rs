//! DWG support through external converters.
//!
//! WebCAD works with DXF internally. To open or save DWG files the desktop app drives one of
//! two free converters, whichever is installed:
//!
//! * **LibreDWG** (GPL, open source, NOT bundled): `dwg2dxf` / `dxf2dwg` command-line tools.
//! * **ODA File Converter** (free download from the Open Design Alliance).
//!
//! Running the converters as separate programs keeps WebCAD's own licence independent of them.

use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, PartialEq)]
pub enum Converter {
    LibreDwg { dwg2dxf: PathBuf, dxf2dwg: Option<PathBuf> },
    Oda(PathBuf),
}

impl Converter {
    pub fn describe(&self) -> String {
        match self {
            Converter::LibreDwg { dwg2dxf, dxf2dwg } => format!(
                "LibreDWG ({}{})",
                dwg2dxf.display(),
                if dxf2dwg.is_some() { ", DWG saving available" } else { ", read-only: dxf2dwg not found" }
            ),
            Converter::Oda(p) => format!("ODA File Converter ({})", p.display()),
        }
    }
    pub fn can_write(&self) -> bool {
        match self {
            Converter::LibreDwg { dxf2dwg, .. } => dxf2dwg.is_some(),
            Converter::Oda(_) => true,
        }
    }
}

/// Typical install locations of the ODA File Converter.
fn oda_candidates() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    if let Ok(p) = which::which("ODAFileConverter") { v.push(p); }
    if cfg!(target_os = "windows") {
        for root in ["C:\\Program Files\\ODA", "C:\\Program Files (x86)\\ODA"] {
            if let Ok(rd) = std::fs::read_dir(root) {
                for e in rd.flatten() {
                    let exe = e.path().join("ODAFileConverter.exe");
                    if exe.exists() { v.push(exe); }
                }
            }
        }
    } else if cfg!(target_os = "macos") {
        v.push(PathBuf::from("/Applications/ODAFileConverter.app/Contents/MacOS/ODAFileConverter"));
    } else {
        v.push(PathBuf::from("/usr/bin/ODAFileConverter"));
        v.push(PathBuf::from("/opt/ODAFileConverter/ODAFileConverter"));
    }
    v.into_iter().filter(|p| p.exists()).collect()
}

/// Find a converter. A user-configured ODA path wins, then LibreDWG on PATH, then ODA in its usual places.
pub fn detect(custom: Option<&Path>) -> Option<Converter> {
    if let Some(p) = custom {
        if p.exists() {
            let name = p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            if name.starts_with("dwg2dxf") {
                let sib = p.with_file_name(if cfg!(windows) { "dxf2dwg.exe" } else { "dxf2dwg" });
                return Some(Converter::LibreDwg { dwg2dxf: p.to_path_buf(), dxf2dwg: sib.exists().then_some(sib) });
            }
            return Some(Converter::Oda(p.to_path_buf()));
        }
    }
    if let Ok(d) = which::which("dwg2dxf") {
        return Some(Converter::LibreDwg { dwg2dxf: d, dxf2dwg: which::which("dxf2dwg").ok() });
    }
    oda_candidates().into_iter().next().map(Converter::Oda)
}

fn run(mut cmd: Command) -> Result<(), String> {
    let out = cmd.output().map_err(|e| format!("could not start converter: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!(
            "converter failed ({}): {}{}",
            out.status,
            String::from_utf8_lossy(&out.stderr).trim(),
            String::from_utf8_lossy(&out.stdout).trim()
        ))
    }
}

/// On Linux the ODA converter is a GUI program; run it under xvfb when there is no display.
fn oda_command(exe: &Path) -> Command {
    if cfg!(target_os = "linux") && std::env::var_os("DISPLAY").is_none() {
        if let Ok(x) = which::which("xvfb-run") {
            let mut c = Command::new(x);
            c.arg("-a").arg(exe);
            return c;
        }
    }
    Command::new(exe)
}

/// Read DXF bytes as text. DXF files are often Windows-1252, so decode leniently.
pub fn read_text_lossy(path: &Path) -> Result<String, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(e) => e.into_bytes().iter().map(|&b| b as char).collect(), // Latin-1 / CP1252 fallback
    })
}

/// Convert a DWG file to DXF text.
pub fn dwg_to_dxf(conv: &Converter, input: &Path) -> Result<String, String> {
    let tmp = tempfile::tempdir().map_err(|e| e.to_string())?;
    match conv {
        Converter::LibreDwg { dwg2dxf, .. } => {
            let out = tmp.path().join("out.dxf");
            let mut c = Command::new(dwg2dxf);
            c.arg("-y").arg("-o").arg(&out).arg(input);
            run(c)?;
            read_text_lossy(&out)
        }
        Converter::Oda(exe) => {
            let (din, dout) = (tmp.path().join("in"), tmp.path().join("out"));
            std::fs::create_dir_all(&din).map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&dout).map_err(|e| e.to_string())?;
            let name = input.file_name().ok_or("bad file name")?;
            std::fs::copy(input, din.join(name)).map_err(|e| e.to_string())?;
            let mut c = oda_command(exe);
            c.arg(&din).arg(&dout).arg("ACAD2018").arg("DXF").arg("0").arg("1").arg("*.DWG");
            run(c)?;
            let stem = input.file_stem().ok_or("bad file name")?.to_string_lossy().to_string();
            let found = std::fs::read_dir(&dout).map_err(|e| e.to_string())?.flatten().map(|e| e.path())
                .find(|p| p.extension().map(|x| x.eq_ignore_ascii_case("dxf")).unwrap_or(false)
                    && p.file_stem().map(|s| s.to_string_lossy().eq_ignore_ascii_case(&stem)).unwrap_or(false))
                .ok_or("ODA File Converter produced no DXF file")?;
            read_text_lossy(&found)
        }
    }
}

/// Write DXF text and convert it to a DWG file at `output`.
pub fn dxf_to_dwg(conv: &Converter, dxf: &str, output: &Path) -> Result<(), String> {
    let tmp = tempfile::tempdir().map_err(|e| e.to_string())?;
    let stem = output.file_stem().ok_or("bad file name")?.to_string_lossy().to_string();
    match conv {
        Converter::LibreDwg { dxf2dwg, .. } => {
            let exe = dxf2dwg.as_ref().ok_or("LibreDWG's dxf2dwg was not found, so DWG files can only be opened. Install it, or the ODA File Converter, to save DWG.")?;
            let inp = tmp.path().join(format!("{stem}.dxf"));
            std::fs::write(&inp, dxf).map_err(|e| e.to_string())?;
            let mut c = Command::new(exe);
            c.arg("-y").arg("-o").arg(output).arg(&inp);
            run(c)
        }
        Converter::Oda(exe) => {
            let (din, dout) = (tmp.path().join("in"), tmp.path().join("out"));
            std::fs::create_dir_all(&din).map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&dout).map_err(|e| e.to_string())?;
            std::fs::write(din.join(format!("{stem}.dxf")), dxf).map_err(|e| e.to_string())?;
            let mut c = oda_command(exe);
            c.arg(&din).arg(&dout).arg("ACAD2018").arg("DWG").arg("0").arg("1").arg("*.DXF");
            run(c)?;
            let produced = dout.join(format!("{stem}.dwg"));
            let produced = if produced.exists() { produced } else {
                std::fs::read_dir(&dout).map_err(|e| e.to_string())?.flatten().map(|e| e.path())
                    .find(|p| p.extension().map(|x| x.eq_ignore_ascii_case("dwg")).unwrap_or(false))
                    .ok_or("ODA File Converter produced no DWG file")?
            };
            std::fs::copy(&produced, output).map(|_| ()).map_err(|e| e.to_string())
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// A stand-in for dwg2dxf/dxf2dwg: `fake -y -o OUT IN` copies IN to OUT.
    fn fake_tool(dir: &Path, name: &str) -> PathBuf {
        let p = dir.join(name);
        std::fs::write(&p, "#!/bin/sh\n# args: -y -o OUT IN\ncp \"$4\" \"$3\"\n").unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }
    /// A stand-in for ODAFileConverter: IN_DIR OUT_DIR VER TYPE REC AUDIT FILTER.
    fn fake_oda(dir: &Path) -> PathBuf {
        let p = dir.join("ODAFileConverter");
        std::fs::write(&p, "#!/bin/sh\next=$(echo \"$4\" | tr 'A-Z' 'a-z')\nfor f in \"$1\"/*; do b=$(basename \"$f\"); cp \"$f\" \"$2/${b%.*}.$ext\"; done\n").unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }

    #[test]
    fn libredwg_roundtrip() {
        let t = tempfile::tempdir().unwrap();
        let conv = Converter::LibreDwg { dwg2dxf: fake_tool(t.path(), "dwg2dxf"), dxf2dwg: Some(fake_tool(t.path(), "dxf2dwg")) };
        let dwg = t.path().join("part.dwg");
        dxf_to_dwg(&conv, "0\nSECTION\n0\nEOF\n", &dwg).unwrap();
        assert!(dwg.exists());
        let back = dwg_to_dxf(&conv, &dwg).unwrap();
        assert!(back.contains("SECTION"));
    }

    #[test]
    fn oda_roundtrip() {
        let t = tempfile::tempdir().unwrap();
        let conv = Converter::Oda(fake_oda(t.path()));
        let dwg = t.path().join("Plan A.dwg");
        dxf_to_dwg(&conv, "0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n", &dwg).unwrap();
        let back = dwg_to_dxf(&conv, &dwg).unwrap();
        assert!(back.contains("ENTITIES"));
    }

    #[test]
    fn readonly_libredwg_refuses_to_save() {
        let t = tempfile::tempdir().unwrap();
        let conv = Converter::LibreDwg { dwg2dxf: fake_tool(t.path(), "dwg2dxf"), dxf2dwg: None };
        assert!(!conv.can_write());
        assert!(dxf_to_dwg(&conv, "x", &t.path().join("a.dwg")).is_err());
    }

    #[test]
    fn custom_path_detection() {
        let t = tempfile::tempdir().unwrap();
        let oda = fake_oda(t.path());
        assert_eq!(detect(Some(&oda)), Some(Converter::Oda(oda.clone())));
        let d = fake_tool(t.path(), "dwg2dxf");
        let w = fake_tool(t.path(), "dxf2dwg");
        assert_eq!(detect(Some(&d)), Some(Converter::LibreDwg { dwg2dxf: d, dxf2dwg: Some(w) }));
    }

    #[test]
    fn latin1_fallback() {
        let t = tempfile::tempdir().unwrap();
        let p = t.path().join("a.dxf");
        std::fs::write(&p, [b'1', b'\n', 0xD8, b'2', b'5']).unwrap(); // Ø25 in CP1252
        assert_eq!(read_text_lossy(&p).unwrap(), "1\n\u{d8}25");
    }
}
