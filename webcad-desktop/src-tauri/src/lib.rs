// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! Cadora desktop: the Cadora interface in a native window, with native file dialogs,
//! DWG open/save (the built-in acad-ts codec is primary; LibreDWG or the ODA File Converter
//! can be used as an optional external converter), recent files and file associations.

mod ai;
mod csg;
mod dwg;
mod fea;
mod forming_solver;
mod licence;
mod safe_write;
mod tet_forming_solver;

use base64::Engine;
use licence::{
    licence_activate, licence_remove_key, licence_status, licence_machine_id, licence_verify_key,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult};

#[derive(Default, Serialize, Deserialize, Clone)]
struct Settings {
    recent: Vec<String>,
    converter_path: Option<String>,
    /// Optional user-selected paths for external FEA tools (Gmsh / CalculiX ccx).
    #[serde(default)]
    gmsh_path: Option<String>,
    #[serde(default)]
    ccx_path: Option<String>,
    /// Legacy plaintext Anthropic key — kept only so startup can migrate it into the OS
    /// keychain (see migrate_keys_to_keyring); new keys are never written here.
    #[serde(default)]
    ai_key: Option<String>,
    /// Legacy plaintext per-provider keys — migration source only, as above.
    #[serde(default)]
    ai_keys: std::collections::BTreeMap<String, String>,
    /// Extra AI servers (host names) the user saved as Custom servers.
    #[serde(default)]
    ai_hosts: Vec<String>,
}

struct AppState {
    settings: Mutex<Settings>,
    startup_file: Mutex<Option<String>>,
    dirty: Mutex<bool>,
    /// Paths the user chose in a native dialog during this session. Writes supplied by the
    /// frontend are only accepted for these paths (or for recent files from settings).
    known_paths: Mutex<HashSet<String>>,
    /// Pictures, PDF and STEP files dropped on the window: each may be read once.
    dropped: Mutex<HashSet<String>>,
    /// How each drawing looked on the disk when it was opened or saved here last.
    stamps: Mutex<HashMap<String, safe_write::Stamp>>,
    session_dir: Option<PathBuf>,
    fea_jobs: fea::FeaJobs,
}

#[derive(Serialize)]
struct RecoveryItem {
    path: String,
    name: String,
}

#[derive(Serialize, Deserialize)]
struct BackupFile {
    name: String,
    doc: String,
}

fn backups_root(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("backups"))
}

#[derive(Serialize)]
struct OpenedFile {
    path: String,
    name: String,
    ext: String,
    text: String,
    data_b64: Option<String>,
}

#[derive(Serialize)]
struct ConverterInfo {
    found: bool,
    description: String,
    can_write: bool,
    /// True when the built-in Cadora/acad-ts codec is active (no external program).
    builtin: bool,
}

fn settings_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}
fn load_settings(app: &AppHandle) -> Settings {
    settings_file(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}
fn save_settings(app: &AppHandle, s: &Settings) {
    if let Some(p) = settings_file(app) {
        if let Some(dir) = p.parent() { let _ = std::fs::create_dir_all(dir); }
        let _ = std::fs::write(p, serde_json::to_string_pretty(s).unwrap_or_default());
    }
}
fn remember(app: &AppHandle, state: &State<AppState>, path: &Path) {
    let mut s = state.settings.lock().unwrap();
    let p = path.to_string_lossy().to_string();
    s.recent.retain(|x| x != &p);
    s.recent.insert(0, p);
    s.recent.truncate(12);
    save_settings(app, &s);
}

/// Stable key for a path, resolving symlinks and relative components when possible.
/// Works for files that do not exist yet by canonicalising the parent folder.
fn path_key(path: &Path) -> String {
    if let Ok(c) = path.canonicalize() { return c.to_string_lossy().to_string(); }
    if let (Some(parent), Some(name)) = (path.parent(), path.file_name()) {
        if let Ok(cp) = parent.canonicalize() { return cp.join(name).to_string_lossy().to_string(); }
    }
    path.to_string_lossy().to_string()
}

/// A frontend-supplied save path is trusted only if the user picked it in a native dialog
/// this session, or if it is one of the remembered recent files.
fn is_known_path(state: &State<'_, AppState>, path: &Path) -> bool {
    let key = path_key(path);
    if state.known_paths.lock().unwrap().contains(&key) { return true; }
    let s = state.settings.lock().unwrap();
    s.recent.iter().any(|r| path_key(Path::new(r)) == key)
}

/// A drawing the user handed to Cadora through the operating system (drag and drop, "Open with")
/// is as much their choice as one picked in a dialog.
fn trust_dropped(app: &AppHandle, path: &Path) {
    if let Some(state) = app.try_state::<AppState>() {
        if is_drawing_ext(path) {
            state.known_paths.lock().unwrap().insert(path_key(path));
        } else if is_import_ext(path) {
            state.dropped.lock().unwrap().insert(path_key(path));
        }
    }
}

/// Remember the file as it is now, to notice later that another program wrote it.
fn seen(state: &State<AppState>, path: &Path) {
    if let Some(s) = safe_write::stamp(path) {
        state.stamps.lock().unwrap().insert(path_key(path), s);
    }
}

fn converter(state: &State<AppState>) -> Option<dwg::Converter> {
    let custom = state.settings.lock().unwrap().converter_path.clone();
    dwg::detect(custom.as_deref().map(Path::new))
}
const NO_CONVERTER: &str = "No DWG converter was found. Install one of:\n  • dwg2dxf from LibreDWG (Linux: install the libredwg-tools package; Windows/macOS: build or download from https://www.gnu.org/software/libredwg/)\n  • ODA File Converter from https://www.opendesign.com/guestfiles/oda_file_converter\nThen try again, or choose the converter program in Settings (DWGSETUP).";

fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

/// Only drawing formats Cadora can read may be opened from a frontend-supplied path.
fn is_drawing_ext(p: &Path) -> bool {
    matches!(ext_of(p).as_str(), "dwg" | "dxf" | "json")
}
/// Files that are read into a drawing when they are dropped on the window.
fn is_import_ext(p: &Path) -> bool {
    matches!(ext_of(p).as_str(), "step" | "stp" | "pdf" | "png" | "jpg" | "jpeg" | "webp" | "bmp")
}

fn read_drawing(state: &State<AppState>, path: &Path) -> Result<OpenedFile, String> {
    let ext = ext_of(path);
    let mut text = String::new();
    let mut data_b64 = None;
    if ext == "dwg" {
        if let Some(conv) = converter(state) {
            if let Ok(dxf) = dwg::dwg_to_dxf(&conv, path) {
                text = dxf;
            }
        }
        if text.is_empty() {
            let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
            data_b64 = Some(base64::engine::general_purpose::STANDARD.encode(bytes));
        }
    } else {
        text = dwg::read_text_lossy(path)?;
    }
    Ok(OpenedFile {
        path: path.to_string_lossy().to_string(),
        name: path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
        ext,
        text,
        data_b64,
    })
}

/// Open a drawing (.dwg/.dxf/.json). Shows the Open dialog when `path` is not given.
/// A path supplied by the frontend is only trusted when the user picked it in a native
/// dialog earlier this session, when it is a recent file, or when it is the startup file.
#[tauri::command]
async fn open_drawing(app: AppHandle, state: State<'_, AppState>, path: Option<String>) -> Result<Option<OpenedFile>, String> {
    let path = match path {
        Some(p) => {
            let target = PathBuf::from(p);
            if !is_drawing_ext(&target) {
                return Err(format!(
                    "Refusing to open \"{}\": only .dwg, .dxf and .json drawings are accepted.",
                    target.display()
                ));
            }
            let is_startup = {
                let startup = state.startup_file.lock().unwrap();
                startup.as_deref()
                    .map(|s| path_key(Path::new(s)) == path_key(&target))
                    .unwrap_or(false)
            };
            if !is_startup && !is_known_path(&state, &target) {
                return Err(format!(
                    "Refusing to open \"{}\": this path was not chosen in a file dialog.",
                    target.display()
                ));
            }
            target
        }
        None => match app.dialog().file()
            .add_filter("Drawings", &["dwg", "dxf", "json"])
            .add_filter("DWG drawing", &["dwg"])
            .add_filter("DXF", &["dxf"])
            .add_filter("Cadora drawing", &["json"])
            .blocking_pick_file()
        {
            Some(fp) => {
                let chosen = fp.into_path().map_err(|e| e.to_string())?;
                if !is_drawing_ext(&chosen) {
                    return Err(format!(
                        "Refusing to open \"{}\": only .dwg, .dxf and .json drawings are accepted.",
                        chosen.display()
                    ));
                }
                chosen
            }
            None => return Ok(None),
        },
    };
    let f = read_drawing(&state, &path)?;
    seen(&state, &path);
    state.known_paths.lock().unwrap().insert(path_key(&path));
    remember(&app, &state, &path);
    Ok(Some(f))
}

/// The content of a picture, PDF or STEP file that was dropped on the window. Any other path is refused.
#[tauri::command]
async fn read_dropped(state: State<'_, AppState>, path: String) -> Result<String, String> {
    let p = PathBuf::from(path);
    if !is_import_ext(&p) || !state.dropped.lock().unwrap().remove(&path_key(&p)) {
        return Err(format!("Refusing to read \"{}\": it was not dropped on the window.", p.display()));
    }
    let len = std::fs::metadata(&p).map_err(|e| format!("{}: {e}", p.display()))?.len();
    if len > 300 * 1024 * 1024 { return Err(format!("{} is larger than 300 MB.", p.display())); }
    let bytes = std::fs::read(&p).map_err(|e| format!("{}: {e}", p.display()))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

fn overwrite_question(app: &AppHandle, message: String) -> bool {
    app.dialog()
        .message(message)
        .title("Cadora")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Overwrite".into(), "Cancel".into()))
        .blocking_show()
}

fn ask_save_path(app: &AppHandle, suggested: &str, ext: &str, label: &str) -> Result<Option<PathBuf>, String> {
    match app.dialog().file().add_filter(label, &[ext]).set_file_name(suggested).blocking_save_file() {
        Some(fp) => {
            let chosen = fp.into_path().map_err(|e| e.to_string())?;
            let p = safe_write::with_ending(&chosen, ext);
            // the dialog asked about the name as it was typed, not about the one with its ending
            if p != chosen && p.exists() && !overwrite_question(app, format!("{} already exists. Overwrite it?", p.display())) { return Ok(None); }
            Ok(Some(p))
        }
        None => Ok(None),
    }
}

/// Choose the destination for a save. A path supplied by the frontend is accepted only
/// when it is already trusted; otherwise the user must pick one in the native dialog.
fn save_target(app: &AppHandle, state: &State<'_, AppState>, path: Option<String>, suggested: &str, ext: &str, label: &str) -> Result<Option<PathBuf>, String> {
    if let Some(p) = path {
        let target = PathBuf::from(p);
        if !is_known_path(state, &target) {
            return Err(format!(
                "Refusing to write to \"{}\": this path was not chosen in a file dialog. Use Save As to pick a location.",
                target.display()
            ));
        }
        let changed = safe_write::changed_since(&target, state.stamps.lock().unwrap().get(&path_key(&target)));
        if changed && !overwrite_question(app, format!("{} was changed by another program or computer after it was opened or saved here.\n\nOverwrite it with this drawing? The other version is kept in {}.\nCancel keeps the file; use Save As to save this drawing under another name.", target.display(), safe_write::backup_path(&target).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default())) {
            return Ok(None);
        }
        return Ok(Some(target));
    }
    let chosen = ask_save_path(app, suggested, ext, label)?;
    if let Some(p) = &chosen {
        state.known_paths.lock().unwrap().insert(path_key(p));
    }
    Ok(chosen)
}

/// Save text (Cadora .json, .dxf, .svg). Shows the Save dialog unless `path` is given.
#[tauri::command]
async fn save_text(app: AppHandle, state: State<'_, AppState>, path: Option<String>, suggested: String, ext: String, content: String) -> Result<Option<String>, String> {
    licence::require_active(&app)?;
    let label = match ext.as_str() { "dxf" => "DXF", "svg" => "SVG image", "json" => "Cadora drawing", _ => "File" };
    let target = match save_target(&app, &state, path, &suggested, &ext, label)? { Some(p) => p, None => return Ok(None) };
    let written = if matches!(ext.as_str(), "dwg" | "dxf" | "json") {
        safe_write::write_drawing(&target, content.as_bytes())
    } else {
        std::fs::write(&target, content)
    };
    written.map_err(|e| format!("{}: {e}", target.display()))?;
    if ext == "json" || ext == "dxf" { seen(&state, &target); remember(&app, &state, &target); }
    Ok(Some(target.to_string_lossy().to_string()))
}

/// Save a DWG file: uses built-in encoded DWG bytes when supplied, or external converter fallback.
#[tauri::command]
async fn save_dwg(app: AppHandle, state: State<'_, AppState>, path: Option<String>, suggested: String, dxf: Option<String>, bytes_b64: Option<String>) -> Result<Option<String>, String> {
    licence::require_active(&app)?;
    let target = match save_target(&app, &state, path, &suggested, "dwg", "DWG drawing")? { Some(p) => p, None => return Ok(None) };
    if let Some(b64) = bytes_b64 {
        let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
        safe_write::write_drawing(&target, &bytes).map_err(|e| format!("{}: {e}", target.display()))?;
    } else {
        let c = converter(&state).ok_or(NO_CONVERTER)?;
        if !c.can_write() { return Err(format!("{} can only open DWG files.", c.describe())); }
        safe_write::keep_backup(&target);
        dwg::dxf_to_dwg(&c, dxf.as_deref().unwrap_or_default(), &target)?;
    }
    seen(&state, &target);
    remember(&app, &state, &target);
    Ok(Some(target.to_string_lossy().to_string()))
}

/// Save binary data (PDF, PNG, DWG) passed as base64.
#[tauri::command]
async fn save_binary(app: AppHandle, suggested: String, ext: String, data_b64: String) -> Result<Option<String>, String> {
    licence::require_active(&app)?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data_b64).map_err(|e| e.to_string())?;
    let label = match ext.as_str() { "pdf" => "PDF", "png" => "PNG image", "dwg" => "DWG drawing", _ => "File" };
    let target = match ask_save_path(&app, &suggested, &ext, label)? { Some(p) => p, None => return Ok(None) };
    std::fs::write(&target, bytes).map_err(|e| format!("{}: {e}", target.display()))?;
    Ok(Some(target.to_string_lossy().to_string()))
}

/// Called by the frontend after "close and save" has saved every drawing.
#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn converter_status(state: State<AppState>) -> ConverterInfo {
    match converter(&state) {
        Some(c) => ConverterInfo { found: true, description: c.describe(), can_write: c.can_write(), builtin: false },
        None => ConverterInfo { found: true, description: "Built-in Cadora DWG converter (DWG R2000–2018+)".into(), can_write: true, builtin: true },
    }
}

/// Let the user point Cadora at ODAFileConverter or dwg2dxf.
#[tauri::command]
async fn choose_converter(app: AppHandle, state: State<'_, AppState>) -> Result<ConverterInfo, String> {
    if let Some(fp) = app.dialog().file().set_title("Select ODAFileConverter or dwg2dxf").blocking_pick_file() {
        let p = fp.into_path().map_err(|e| e.to_string())?;
        let mut s = state.settings.lock().unwrap();
        s.converter_path = Some(p.to_string_lossy().to_string());
        save_settings(&app, &s);
    }
    Ok(converter_status(state))
}

#[tauri::command]
fn fea_detect_tools(state: State<AppState>) -> fea::FeaTools {
    let s = state.settings.lock().unwrap();
    fea::detect_tools(s.gmsh_path.as_deref(), s.ccx_path.as_deref())
}

#[tauri::command]
async fn fea_choose_tool(app: AppHandle, state: State<'_, AppState>, tool: String) -> Result<fea::FeaTools, String> {
    let title = if tool == "gmsh" { "Select Gmsh executable (gmsh / gmsh.exe)" } else { "Select CalculiX executable (ccx / ccx.exe)" };
    if let Some(fp) = app.dialog().file().set_title(title).blocking_pick_file() {
        let p = fp.into_path().map_err(|e| e.to_string())?;
        let mut s = state.settings.lock().unwrap();
        let val = Some(p.to_string_lossy().to_string());
        if tool == "gmsh" { s.gmsh_path = val; } else { s.ccx_path = val; }
        save_settings(&app, &s);
    }
    Ok(fea_detect_tools(state))
}

#[tauri::command]
fn forming_solve_native(req: forming_solver::NativeSolveRequest) -> Result<forming_solver::NativeSolveResult, String> {
    forming_solver::solve_parallel_3d(&req)
}

#[tauri::command]
fn forming_solve_tet3d(req: tet_forming_solver::TetSolveRequest) -> Result<tet_forming_solver::TetSolveResult, String> {
    tet_forming_solver::solve_tet_3d(&req)
}

#[tauri::command]
async fn fea_run_ccx(app: AppHandle, state: State<'_, AppState>, job_id: String, inp_text: String, timeout_secs: Option<u64>) -> Result<fea::FrdResult, String> {
    if inp_text.len() > 25 * 1024 * 1024 {
        return Err("Input deck exceeds 25 MB safety limit.".into());
    }
    let tools = {
        let s = state.settings.lock().unwrap();
        fea::detect_tools(s.gmsh_path.as_deref(), s.ccx_path.as_deref())
    };
    let ccx_path = tools.ccx.path.ok_or_else(|| "CalculiX (ccx) not found. Install CalculiX or set its path in Forming Studio.".to_string())?;
    let flag = state.fea_jobs.register(&job_id);
    let jid = job_id.clone();
    let app_ev = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        fea::run_ccx_deck(Path::new(&ccx_path), &inp_text, tools.threads, timeout_secs.unwrap_or(300), flag, |line| {
            let _ = app_ev.emit("fea://log", serde_json::json!({ "jobId": jid, "line": line }));
        })
    })
    .await
    .map_err(|e| format!("FEA task failed: {e}"))?;
    state.fea_jobs.finish(&job_id);
    res
}

/// Meshes the solids of the drawing with the user's gmsh; the solver file is made from the meshes in the window
#[tauri::command]
async fn fea_mesh_3d(state: State<'_, AppState>, job_id: String, step_text: String, geo_texts: Vec<String>) -> Result<Vec<String>, String> {
    if step_text.len() > 50 * 1024 * 1024 || geo_texts.len() > 4 || geo_texts.iter().any(|g| g.len() > 100_000) {
        return Err("The solids are too large for the mesh program.".into());
    }
    let tools = {
        let s = state.settings.lock().unwrap();
        fea::detect_tools(s.gmsh_path.as_deref(), s.ccx_path.as_deref())
    };
    let gmsh_path = tools.gmsh.path.ok_or_else(|| "Gmsh not found. Install Gmsh or set its path in Forming Studio.".to_string())?;
    let flag = state.fea_jobs.register(&job_id);
    let res = tauri::async_runtime::spawn_blocking(move || fea::run_gmsh_meshes(Path::new(&gmsh_path), &step_text, &geo_texts, 600, flag))
        .await
        .map_err(|e| format!("gmsh task failed: {e}"))?;
    state.fea_jobs.finish(&job_id);
    res
}

#[tauri::command]
fn fea_cancel_job(state: State<AppState>, job_id: String) -> bool {
    state.fea_jobs.cancel(&job_id)
}

#[tauri::command]
fn recent_files(state: State<AppState>) -> Vec<String> {
    state.settings.lock().unwrap().recent.iter().filter(|p| Path::new(p).exists()).cloned().collect()
}

/// Native yes/no question (used instead of the webview's confirm(), which behaves differently per platform).
#[tauri::command]
async fn ask_user(app: AppHandle, message: String, ok_label: String) -> bool {
    app.dialog()
        .message(message)
        .title("Cadora")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(ok_label, "Cancel".into()))
        .blocking_show()
}

/// Deterministic Text-to-Drawing DSL engine (pure Rust crate `webcad-t2d`).
/// The JS engine stays as the fallback; see docs/t2d-dsl-spec.md.
/// Path to a bundled, user-replaceable OCCT/replicad WebAssembly resource (LGPL-2.1 relinking).
/// Only the three vendor/occ files are exposed. The frontend loads these on-disk copies so a
/// user can replace them without recompiling the executable.
#[tauri::command]
fn occ_resource_path(app: AppHandle, name: String) -> Option<String> {
    let allowed = ["replicad_single.js", "replicad_single.wasm", "replicad.bundle.js"];
    if !allowed.contains(&name.as_str()) {
        return None;
    }
    app.path()
        .resolve(format!("vendor/occ/{}", name), tauri::path::BaseDirectory::Resource)
        .ok()
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn t2d_execute(app: AppHandle, dsl: String) -> Result<webcad_t2d::T2dResult, String> {
    licence::require_active(&app)?;
    webcad_t2d::execute_dsl(&dsl).map_err(|e| e.to_string())
}

/// The three answers of the AutoCAD-style unsaved-changes question.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuitAnswer { Yes, No, Cancel }

/// Build a three-button Yes / No / Cancel question with the exact AutoCAD-style wording.
/// Kept as a pure function so it can be unit-tested without a dialog backend.
pub fn quit_question() -> (&'static str, &'static str, &'static str, &'static str, &'static str) {
    (
        "Some drawings have unsaved changes.\n\nDo you want to save your changes?",
        "Cadora",
        "Yes",
        "No",
        "Cancel",
    )
}

/// Map a native dialog result to a quit answer (pure, unit-testable).
pub fn answer_for(result: MessageDialogResult) -> QuitAnswer {
    match result {
        MessageDialogResult::Yes => QuitAnswer::Yes,
        MessageDialogResult::No => QuitAnswer::No,
        MessageDialogResult::Custom(ref s) if s == "Yes" => QuitAnswer::Yes,
        MessageDialogResult::Custom(ref s) if s == "No" => QuitAnswer::No,
        _ => QuitAnswer::Cancel,
    }
}

/// Show the quit question and map the native dialog result to an answer.
pub fn quit_save_answer(app: &AppHandle) -> QuitAnswer {
    let (message, title, yes, no, cancel) = quit_question();
    let result = app.dialog()
        .message(message)
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(yes.into(), no.into(), cancel.into()))
        .blocking_show_with_result();
    answer_for(result)
}

const KEYRING_SERVICE: &str = "WebCAD";

fn keyring_entry(provider: &str) -> Option<keyring::Entry> {
    keyring::Entry::new(KEYRING_SERVICE, &format!("ai-key-{provider}")).ok()
}
fn keyring_get(provider: &str) -> Option<String> {
    keyring_entry(provider)?.get_password().ok().filter(|k| !k.is_empty())
}
fn keyring_set(provider: &str, key: &str) -> Result<(), String> {
    let entry = keyring_entry(provider).ok_or_else(|| "OS keychain unavailable".to_string())?;
    entry.set_password(key).map_err(|e| format!("Could not save the key to the OS keychain: {e}"))
}

/// One-time migration: move any plaintext keys left in settings.json into the OS keychain
/// and clear them from the settings struct (then persist). Keys whose provider cannot be
/// written to the keychain stay in settings (with a warning) so the user keeps access.
fn migrate_keys_to_keyring(app: &AppHandle, s: &mut Settings) {
    let mut pending: Vec<(String, String)> = Vec::new();
    if let Some(k) = s.ai_key.take() { if !k.trim().is_empty() { pending.push(("anthropic".into(), k)); } }
    for (p, k) in std::mem::take(&mut s.ai_keys) { if !k.trim().is_empty() { pending.push((p, k)); } }
    if pending.is_empty() { return; }
    for (provider, key) in pending {
        match keyring_set(&provider, &key) {
            Ok(()) => {}
            Err(e) => {
                eprintln!("Cadora: keychain migration failed for {provider} ({e}); keeping the key in settings.json for now.");
                if provider == "anthropic" { s.ai_key = Some(key); } else { s.ai_keys.insert(provider, key); }
            }
        }
    }
    save_settings(app, s);
}

/// Store the API key for an AI provider in the OS keychain (`provider` omitted = Anthropic, for older frontends).
#[tauri::command]
fn ai_set_key(key: String, provider: Option<String>) -> Result<(), String> {
    let key = key.trim().to_string();
    if key.is_empty() { return Err("empty key".into()); }
    let provider = provider.unwrap_or_else(|| "anthropic".into());
    keyring_set(&provider, &key)
}

/// Whether a key is saved (or set in the environment) for a provider; the key itself never leaves Rust.
#[tauri::command]
fn ai_key_status(state: State<AppState>, provider: String) -> bool {
    ai_key_for(&state.settings.lock().unwrap(), &provider).is_some()
}

/// Allow AI requests to a custom server (OpenAI-compatible) the user entered in AI settings.
/// A new server is confirmed in a native dialog, so a script in the page cannot add one silently
/// (and then send the Custom-server key and drawing data there).
#[tauri::command]
async fn ai_allow_host(app: AppHandle, state: State<'_, AppState>, url: String) -> Result<(), String> {
    let host = ai::host_of(&url).ok_or("Enter an http:// or https:// address.")?;
    if ai::is_local(&host) || ai::KNOWN_HOSTS.contains(&host.as_str()) { return Ok(()); }
    if state.settings.lock().unwrap().ai_hosts.contains(&host) { return Ok(()); }
    if !confirm_ai_host(&app, &host) { return Err(format!("{host} was not allowed.")); }
    let mut s = state.settings.lock().unwrap();
    if !s.ai_hosts.contains(&host) { s.ai_hosts.push(host); save_settings(&app, &s); }
    Ok(())
}

/// Native confirmation before a new AI server is allowed.
fn confirm_ai_host(app: &AppHandle, host: &str) -> bool {
    app.dialog()
        .message(format!(
            "Allow Cadora to send AI requests to {host}?\n\nYour Custom-server API key and the drawing data in each AI request will be sent to this server. Only allow servers you trust."
        ))
        .title("Cadora — AI server")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Allow".into(), "Cancel".into()))
        .blocking_show()
}

fn ai_key_for(s: &Settings, provider: &str) -> Option<String> {
    let env = |name: &str| std::env::var(name).ok().filter(|k| !k.is_empty());
    let env_name = match provider {
        "anthropic" => "ANTHROPIC_API_KEY", "openai" => "OPENAI_API_KEY", "gemini" => "GEMINI_API_KEY",
        "openrouter" => "OPENROUTER_API_KEY", "mistral" => "MISTRAL_API_KEY", "groq" => "GROQ_API_KEY",
        "deepseek" => "DEEPSEEK_API_KEY", "xai" => "XAI_API_KEY", _ => "",
    };
    /* OS keychain first; the settings fields are only a pre-migration fallback for one startup. */
    let saved = keyring_get(provider).or_else(|| {
        let legacy = if provider == "anthropic" { s.ai_key.clone() } else { s.ai_keys.get(provider).cloned() };
        legacy.filter(|k| !k.is_empty())
    });
    saved.or_else(|| if env_name.is_empty() { None } else { env(env_name) })
}

/// Send a request body to an AI provider; the key is added here and never exposed to the page.
#[tauri::command]
async fn ai_call(app: AppHandle, state: State<'_, AppState>, provider: String, url: String, body: serde_json::Value) -> Result<serde_json::Value, String> {
    licence::require_active(&app)?;
    let (key, hosts) = {
        let s = state.settings.lock().unwrap();
        (ai_key_for(&s, &provider), s.ai_hosts.clone())
    };
    ai::check_provider_url(&provider, &url, &hosts)?;
    let key = match key {
        Some(k) => k,
        None if ai::needs_key(&provider) => return Err(format!("No API key for {provider} yet. Open AI settings (⚙) and enter it.")),
        None => String::new(),
    };
    ai::call(&provider, &url, &key, &body).await
}

/// Send a Messages API request body to Claude (kept for older frontends; ai_call is the general form).
#[tauri::command]
async fn ai_request(app: AppHandle, state: State<'_, AppState>, body: serde_json::Value) -> Result<serde_json::Value, String> {
    licence::require_active(&app)?;
    let key = ai_key_for(&state.settings.lock().unwrap(), "anthropic")
        .ok_or("No API key yet. Open AI settings (⚙) and enter your Anthropic API key (console.anthropic.com).")?;
    ai::send(&key, &body).await
}

/// 3D solid boolean (union / subtract / intersect) on a worker thread; returns the result polygons.
#[tauri::command]
async fn mesh_boolean(app: AppHandle, op: String, a: csg::Mesh, b: csg::Mesh) -> Result<csg::Polys, String> {
    licence::require_active(&app)?;
    tauri::async_runtime::spawn_blocking(move || csg::boolean(&op, &a, &b))
        .await
        .map_err(|e| e.to_string())?
}

/// The frontend reports whether any open drawing has unsaved changes (used by the quit warning).
#[tauri::command]
fn set_dirty(state: State<AppState>, dirty: bool) {
    *state.dirty.lock().unwrap() = dirty;
}

/// Back up an unsaved drawing into this session's backup folder.
#[tauri::command]
fn backup_write(state: State<AppState>, id: u64, name: String, content: String) -> Result<(), String> {
    let dir = state.session_dir.as_ref().ok_or("no backup folder")?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let body = serde_json::to_string(&BackupFile { name, doc: content }).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!("{id}.tmp"));
    std::fs::write(&tmp, body).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join(format!("{id}.json"))).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_delete(state: State<AppState>, id: u64) {
    if let Some(dir) = &state.session_dir { let _ = std::fs::remove_file(dir.join(format!("{id}.json"))); }
}

/// Backups left behind by earlier sessions that did not exit normally.
#[tauri::command]
fn recover_list(app: AppHandle, state: State<AppState>) -> Vec<RecoveryItem> {
    let mut out = Vec::new();
    let Some(root) = backups_root(&app) else { return out };
    let Ok(rd) = std::fs::read_dir(&root) else { return out };
    for sess in rd.flatten() {
        let sp = sess.path();
        if Some(&sp) == state.session_dir.as_ref() || !sp.is_dir() { continue; }
        if let Ok(files) = std::fs::read_dir(&sp) {
            for f in files.flatten() {
                let fp = f.path();
                if fp.extension().map(|e| e == "json").unwrap_or(false) {
                    if let Some(b) = std::fs::read_to_string(&fp).ok().and_then(|s| serde_json::from_str::<BackupFile>(&s).ok()) {
                        out.push(RecoveryItem { path: fp.to_string_lossy().to_string(), name: b.name });
                    }
                }
            }
        }
    }
    out
}

#[tauri::command]
fn recover_read(app: AppHandle, path: String) -> Result<String, String> {
    // only files inside the backups folder may be read (the page must not be able to read arbitrary files)
    let root = backups_root(&app).ok_or("no backup folder")?;
    let root = std::fs::canonicalize(&root).map_err(|e| e.to_string())?;
    let p = std::fs::canonicalize(&path).map_err(|e| e.to_string())?;
    if !p.starts_with(&root) || p.extension().map(|e| e != "json").unwrap_or(true) {
        return Err("Refusing to read a file outside the backup folder.".into());
    }
    let s = std::fs::read_to_string(&p).map_err(|e| e.to_string())?;
    let b: BackupFile = serde_json::from_str(&s).map_err(|e| e.to_string())?;
    Ok(b.doc)
}

/// Remove backups from earlier sessions (after recovery was offered).
#[tauri::command]
fn recover_discard(app: AppHandle, state: State<AppState>) {
    if let Some(root) = backups_root(&app) {
        if let Ok(rd) = std::fs::read_dir(&root) {
            for sess in rd.flatten() {
                let sp = sess.path();
                if Some(&sp) != state.session_dir.as_ref() { let _ = std::fs::remove_dir_all(sp); }
            }
        }
    }
}

/// A drawing passed on the command line (e.g. double-clicking a .dxf/.dwg file).
#[tauri::command]
fn startup_file(state: State<AppState>) -> Option<String> {
    /* Peek instead of take so open_drawing can verify that a frontend-supplied path
       is the startup file. The frontend only calls this once per launch. */
    state.startup_file.lock().unwrap().clone()
}

/// The first drawing file among command-line arguments, resolved against `cwd`.
fn drawing_arg(args: impl IntoIterator<Item = String>, cwd: &Path) -> Option<String> {
    args.into_iter().skip(1).find_map(|a| {
        let l = a.to_lowercase();
        if !(l.ends_with(".dxf") || l.ends_with(".dwg") || l.ends_with(".json")) { return None; }
        let p = cwd.join(&a);
        p.exists().then(|| p.to_string_lossy().to_string())
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup = drawing_arg(std::env::args(), &std::env::current_dir().unwrap_or_default());
    let app = tauri::Builder::default()
        // One Cadora window: opening another file ("Open with", double-click) sends it to the running window
        // instead of starting a second copy that would mistake the first one's backups for a crash.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(f) = drawing_arg(args, Path::new(&cwd)) {
                trust_dropped(app, Path::new(&f));
                let _ = app.emit("webcad://open-file", f);
            }
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let mut settings = load_settings(app.handle());
            migrate_keys_to_keyring(app.handle(), &mut settings);
            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
            let session_dir = backups_root(app.handle()).map(|r| r.join(format!("{stamp}-{}", std::process::id())));
            app.manage(AppState {
                settings: Mutex::new(settings),
                startup_file: Mutex::new(startup.clone()),
                dirty: Mutex::new(false),
                known_paths: Mutex::new(HashSet::new()),
                dropped: Mutex::new(HashSet::new()),
                stamps: Mutex::new(HashMap::new()),
                session_dir,
                fea_jobs: fea::FeaJobs::default(),
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            // AutoCAD-style warning before quitting with unsaved drawings:
            // Yes = save all dirty drawings then quit, No = quit without saving, Cancel = stay.
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                for p in paths { trust_dropped(window.app_handle(), p); }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle().clone();
                if *app.state::<AppState>().dirty.lock().unwrap() {
                    api.prevent_close();
                    std::thread::spawn(move || {
                        let answer = quit_save_answer(&app);
                        match answer {
                            QuitAnswer::No => app.exit(0),
                            QuitAnswer::Yes => {
                                // The frontend saves every unsaved drawing (asking for names where
                                // needed) and calls quit_app only when all of them were saved.
                                let _ = app.emit("webcad://quit-save-all", ());
                            }
                            QuitAnswer::Cancel => { /* the window stays open */ }
                        }
                    });
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            open_drawing, read_dropped, save_text, save_dwg, save_binary, quit_app, converter_status, choose_converter, recent_files, startup_file,
            set_dirty, ask_user, occ_resource_path, t2d_execute, ai_set_key, ai_key_status, ai_allow_host, ai_call, ai_request, mesh_boolean, backup_write, backup_delete, recover_list, recover_read, recover_discard,
            licence_status, licence_machine_id, licence_verify_key, licence_activate, licence_remove_key,
            fea_detect_tools, fea_choose_tool, fea_run_ccx, fea_mesh_3d, fea_cancel_job, forming_solve_native, forming_solve_tet3d
        ])
        .build(tauri::generate_context!())
        .expect("error while building Cadora");
    app.run(|app, event| {
        // A normal exit removes this session's backups; after a crash they stay for recovery.
        if let RunEvent::Exit = event {
            if let Some(dir) = &app.state::<AppState>().session_dir { let _ = std::fs::remove_dir_all(dir); }
        }
    });
}
