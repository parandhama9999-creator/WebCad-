use std::fs;
use std::path::Path;

/// Top-level entries of `webcad/` that are not part of the app: the test suite and developer files.
const NOT_SHIPPED: &[&str] = &["tests", "README.md", "package.json", "package-lock.json", "node_modules"];

/// The installer ships only the app itself: copy `../../webcad` to `../dist-web` without the
/// test suite and developer files (`frontendDist` in tauri.conf.json points at dist-web).
/// Runs for every cargo build/check/test and `tauri build`/`tauri dev`, so dist-web is always fresh.
fn stage_web() {
    let manifest = std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR");
    let src = Path::new(&manifest).join("../../webcad");
    let dst = Path::new(&manifest).join("../dist-web");
    println!("cargo:rerun-if-changed={}", src.display());
    if dst.exists() {
        fs::remove_dir_all(&dst).expect("clear dist-web");
    }
    copy_dir(&src, &dst, true).expect("copy webcad into dist-web");
}

fn copy_dir(src: &Path, dst: &Path, top: bool) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let name = entry.file_name();
        let n = name.to_string_lossy();
        if n.starts_with('.') || (top && NOT_SHIPPED.contains(&n.as_ref())) {
            continue;
        }
        let to = dst.join(&name);
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &to, false)?;
        } else {
            fs::copy(entry.path(), &to)?;
        }
    }
    Ok(())
}

fn main() {
    stage_web();
    #[cfg(target_os = "windows")]
    {
        let wa = tauri_build::WindowsAttributes::new()
            .app_manifest(include_str!("webcad.exe.manifest"));
        tauri_build::try_build(
            tauri_build::Attributes::new().windows_attributes(wa),
        )
        .expect("failed to run tauri build");
    }
    #[cfg(not(target_os = "windows"))]
    {
        tauri_build::build();
    }
}
