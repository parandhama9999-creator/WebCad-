fn main() {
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
