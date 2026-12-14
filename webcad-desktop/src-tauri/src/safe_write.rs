// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! Saving a drawing: the new content is written beside the target and renamed over it, so a crash
//! or full disk cannot leave a half-written drawing, and the previous version is kept as
//! `<name>.bak`, as AutoCAD does.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// `plan.dwg` -> `plan.bak`
pub fn backup_path(target: &Path) -> PathBuf {
    target.with_extension("bak")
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
