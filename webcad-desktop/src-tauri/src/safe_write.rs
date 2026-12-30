// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! Saving a drawing: the new content is written beside the target and renamed over it, so a crash
//! or full disk cannot leave a half-written drawing, and the previous version is kept as
//! a `.bak` file beside it.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// `plan.dwg` -> `plan.bak`, the others keep their ending (`plan.dxf` -> `plan.dxf.bak`), so that
/// two formats of one drawing do not share a backup
pub fn backup_path(target: &Path) -> PathBuf {
    if target.extension().map(|e| e.eq_ignore_ascii_case("dwg")).unwrap_or(false) {
        return target.with_extension("bak");
    }
    let mut n = target.as_os_str().to_owned();
    n.push(".bak");
    PathBuf::from(n)
}

/// Endings that a name typed in the Save dialog may already have.
const ENDINGS: [&str; 14] = ["dwg", "dxf", "json", "pdf", "png", "jpg", "jpeg", "svg", "step", "stp", "stl", "csv", "txt", "html"];

/// The chosen name with the ending of the format. A dot inside the name is not an ending:
/// `SHAFT 1.5` becomes `SHAFT 1.5.dwg`, `plan.dxf` saved as a DWG becomes `plan.dwg`.
pub fn with_ending(path: &Path, ext: &str) -> PathBuf {
    let now = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if now == ext { return path.to_path_buf(); }
    if ENDINGS.contains(&now.as_str()) { return path.with_extension(ext); }
    let mut n = path.as_os_str().to_owned();
    n.push(".");
    n.push(ext);
    PathBuf::from(n)
}

/// Size and time of a file, to notice that another program or computer wrote it in the meantime.
pub type Stamp = (u64, Option<std::time::SystemTime>);
pub fn stamp(path: &Path) -> Option<Stamp> {
    fs::metadata(path).ok().map(|m| (m.len(), m.modified().ok()))
}
/// True when the file is there and is not the one that was read or written here last.
pub fn changed_since(path: &Path, seen: Option<&Stamp>) -> bool {
    match (seen, stamp(path)) {
        (Some(a), Some(b)) => *a != b,
        _ => false,
    }
}

/// Copy the current version of `target` to its `.bak`. Best effort: a missing file or a folder
/// that refuses the copy must not stop the save itself.
pub fn keep_backup(target: &Path) {
    let bak = backup_path(target);
    if target.is_file() && bak != target {
        let _ = fs::copy(target, bak);
    }
}

pub fn write_drawing(target: &Path, data: &[u8]) -> io::Result<()> {
    // write through a symbolic link instead of replacing the link with a file
    let target = if fs::symlink_metadata(target).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
        fs::canonicalize(target)?
    } else {
        target.to_path_buf()
    };
    // renaming over a read-only file succeeds on some systems; respect the protection
    if fs::metadata(&target).map(|m| m.permissions().readonly()).unwrap_or(false) {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "the file is read-only"));
    }
    let mut tmp = target.as_os_str().to_owned();
    tmp.push(".saving");
    let tmp = PathBuf::from(tmp);
    let written = fs::File::create(&tmp).and_then(|mut f| {
        f.write_all(data)?;
        f.sync_all()
    });
    if let Err(e) = written {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    keep_backup(&target);
    fs::rename(&tmp, &target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("webcad-safe-write-{}-{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn first_save_writes_the_file_and_no_backup() {
        let d = dir("first");
        let f = d.join("plan.dwg");
        write_drawing(&f, b"one").unwrap();
        assert_eq!(fs::read(&f).unwrap(), b"one");
        assert!(!d.join("plan.bak").exists());
        assert!(!d.join("plan.dwg.saving").exists());
    }

    #[test]
    fn saving_again_keeps_the_previous_version_as_bak() {
        let d = dir("again");
        let f = d.join("plan.dwg");
        write_drawing(&f, b"one").unwrap();
        write_drawing(&f, b"two").unwrap();
        write_drawing(&f, b"three").unwrap();
        assert_eq!(fs::read(&f).unwrap(), b"three");
        assert_eq!(fs::read(d.join("plan.bak")).unwrap(), b"two");
    }

    #[test]
    fn a_dxf_and_a_dwg_of_one_name_have_their_own_backups() {
        let d = dir("two");
        for n in ["plan.dwg", "plan.dxf", "plan.wcad.json"] {
            write_drawing(&d.join(n), format!("old {n}").as_bytes()).unwrap();
            write_drawing(&d.join(n), b"new").unwrap();
        }
        for (b, n) in [("plan.bak", "plan.dwg"), ("plan.dxf.bak", "plan.dxf"), ("plan.wcad.json.bak", "plan.wcad.json")] {
            assert_eq!(fs::read(d.join(b)).unwrap(), format!("old {n}").as_bytes());
        }
    }

    #[test]
    fn a_dot_in_the_name_is_not_an_ending() {
        for (a, ext, b) in [("SHAFT 1.5", "dwg", "SHAFT 1.5.dwg"), ("plan", "dwg", "plan.dwg"), ("plan.dxf", "dwg", "plan.dwg"),
            ("plan.DWG", "dwg", "plan.DWG"), ("Rev.A", "pdf", "Rev.A.pdf"), ("plan.wcad", "json", "plan.wcad.json"), ("a.b.png", "png", "a.b.png")] {
            assert_eq!(with_ending(Path::new(a), ext), PathBuf::from(b), "{a}");
        }
    }

    #[test]
    fn a_file_written_by_another_program_is_noticed() {
        let d = dir("changed");
        let f = d.join("plan.dwg");
        write_drawing(&f, b"one").unwrap();
        let seen = stamp(&f);
        assert!(!changed_since(&f, seen.as_ref()));
        fs::write(&f, b"longer than before").unwrap();
        assert!(changed_since(&f, seen.as_ref()));
        assert!(!changed_since(&f, None));
        fs::remove_file(&f).unwrap();
        assert!(!changed_since(&f, seen.as_ref()));
    }

    #[test]
    fn a_read_only_drawing_is_not_replaced() {
        let d = dir("readonly");
        let f = d.join("plan.dxf");
        fs::write(&f, b"keep").unwrap();
        let mut p = fs::metadata(&f).unwrap().permissions();
        p.set_readonly(true);
        fs::set_permissions(&f, p.clone()).unwrap();
        assert!(write_drawing(&f, b"new").is_err());
        assert_eq!(fs::read(&f).unwrap(), b"keep");
        #[allow(clippy::permissions_set_readonly_false)]
        p.set_readonly(false);
        fs::set_permissions(&f, p).unwrap();
    }

    #[test]
    fn a_failed_write_leaves_no_temporary_file() {
        let d = dir("missing");
        assert!(write_drawing(&d.join("no-such-folder").join("plan.dwg"), b"x").is_err());
        assert!(fs::read_dir(&d).unwrap().next().is_none());
    }
}
