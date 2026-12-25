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

/// Compile-time check: ensure the shipped JS verifier carries the exact same vendor Ed25519
/// public key as the authoritative Rust verifier (prevents accidental drift or key swap).
fn verify_public_key_sync() {
    let manifest = std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR");
    let rs_path = Path::new(&manifest).join("src/licence.rs");
    let js_path = Path::new(&manifest).join("../../webcad/js/licence.js");
    println!("cargo:rerun-if-changed={}", rs_path.display());
    println!("cargo:rerun-if-changed={}", js_path.display());
    let rs = fs::read_to_string(&rs_path).expect("read src/licence.rs");
    let js = fs::read_to_string(&js_path).expect("read webcad/js/licence.js");
    let extract = |text: &str, marker: &str, quote: char| -> Option<String> {
        let rest = text.split(marker).nth(1)?;
        let start = rest.find(quote)? + 1;
        let tail = &rest[start..];
        let end = tail.find(quote)?;
        Some(tail[..end].to_string())
    };
    let rs_key = extract(&rs, "pub const PUBLIC_KEY_B64: &str =", '"')
        .expect("PUBLIC_KEY_B64 missing in src/licence.rs");
    let js_key = extract(&js, "const PUBLIC_KEY_B64 =", '\'')
        .expect("PUBLIC_KEY_B64 missing in webcad/js/licence.js");
    if rs_key != js_key {
        panic!("Vendor PUBLIC_KEY_B64 mismatch between src/licence.rs and webcad/js/licence.js!");
    }
}

fn main() {
    verify_public_key_sync();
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
