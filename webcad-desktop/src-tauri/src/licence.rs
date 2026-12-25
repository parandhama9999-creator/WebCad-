// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! Cadora licence verification — Rust authoritative backend (desktop build).
//!
//! The frontend (webcad/js/licence.js) is UI ONLY. Every decision that matters
//! — signature verification, trial clock, expiry — is made here in compiled Rust:
//!   * Ed25519 verification with `ed25519-dalek` against the embedded vendor
//!     public key (SPKI). No private key is ever present in this binary.
//!   * Trial state lives in the OS app-data directory (a file the webview
//!     sandbox cannot reach), integrity-protected with a keyed MAC and
//!     mirrored to a second file in the app-config directory. Clearing the
//!     webview storage does not reset the trial.
//!   * Fail-closed: any error (bad signature, expired, tampered/absent trial
//!     state that cannot be initialised) reports a blocked status.
//!
//! Key format (identical to the JS verifier and tools/keygen-app):
//!   WCAD1.<base64url(payload JSON)>.<base64url(Ed25519 signature over "WCAD1.<payload>")>
//! payload = { v:1, kind:"paid", name, email?, plan, exp?, seats, serial, iat }
//!
//! The browser build (no Tauri) still uses the JS verifier in licence.js;
//! this module is the authoritative path whenever the desktop bridge exists.

use base64::Engine;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

/// Vendor Ed25519 public key (SPKI DER, base64) — must match licence.js PUBLIC_KEY_B64.
pub const PUBLIC_KEY_B64: &str = "MCowBQYDK2VwAyEASPwzjzMS4jFm5nO2BE4ny6+uYmn9E954qgegeoC8sQI=";
pub const TRIAL_DAYS: i64 = 14;
const DAY_MS: i64 = 86_400_000;
const MAX_SKEW_MS: i64 = 2 * DAY_MS;
/// Clock rollback larger than this (DST / NTP drift) flags the trial clock as tampered.
const MAX_ROLLBACK_MS: i64 = 6 * 3_600_000;
const TRIAL_KEYRING_SERVICE: &str = "app.webcad.desktop";
const TRIAL_KEYRING_USER: &str = "trial-state-v2";

/// Licence payload as minted by tools/licence-keygen.js / keygen-app.
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Payload {
    pub v: u64,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub plan: String,
    #[serde(default)]
    pub exp: Option<String>,
    #[serde(default)]
    pub seats: u64,
    pub serial: String,
    #[serde(default)]
    pub iat: Option<String>,
    #[serde(default)]
    pub kind: String,
    /// Computer ID this key is bound to (XXXX-XXXX-XXXX-XXXX). A key without one is refused.
    #[serde(default)]
    pub mid: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct LicenceStatus {
    /// This computer's ID, shown to the customer so the author can issue a key for it
    pub machine_id: String,
    /// licensed | trial | expired | invalid
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub serial: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plan: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exp: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason_text: Option<String>,
    pub days_left: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_on: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_run: Option<String>,
    pub tampered: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TrialStateFile {
    pub first: i64,
    pub last: i64,
    pub mac: String,
}

fn b64url_decode(s: &str) -> Result<Vec<u8>, String> {
    let mut t = s.replace('-', "+").replace('_', "/");
    while t.len() % 4 != 0 {
        t.push('=');
    }
    base64::engine::general_purpose::STANDARD
        .decode(t.as_bytes())
        .map_err(|e| format!("base64url: {e}"))
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn today_iso(ms: i64) -> String {
    // Civil-from-days (Howard Hinnant), identical to the JS todayISO().
    let days = ms.div_euclid(DAY_MS);
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

/// Pure-Rust RFC 2104 HMAC-SHA256 using the existing `sha2` dependency.
fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    let mut k_block = [0u8; 64];
    if key.len() > 64 {
        let digest = Sha256::digest(key);
        k_block[..32].copy_from_slice(&digest);
    } else {
        k_block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5cu8; 64];
    for i in 0..64 {
        ipad[i] ^= k_block[i];
        opad[i] ^= k_block[i];
    }
    let mut inner = Sha256::new();
    inner.update(ipad);
    inner.update(msg);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner_hash);
    let out = outer.finalize();
    let mut res = [0u8; 32];
    res.copy_from_slice(&out);
    res
}

/// Constant-time slice equality check to avoid timing side-channels.
fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Cryptographic HMAC-SHA256 trial MAC bound to this computer's ID (v2).
pub fn trial_mac_v2(first: i64, last: i64, mid: &str) -> String {
    let key = format!("cadora-trial-hmac-v2:{PUBLIC_KEY_B64}");
    let msg = format!("{first}|{last}|{}", norm_id(mid));
    format!("v2:{}", to_hex(&hmac_sha256(key.as_bytes(), msg.as_bytes())))
}

/// Legacy v1 FNV-1a trial MAC — accepted solely to migrate pre-v1.2.136 trial files cleanly.
fn trial_mac_v1(first: i64, last: i64) -> String {
    let s = format!("{first}|{last}|{}", &PUBLIC_KEY_B64[..16]);
    let mut h: u32 = 2166136261;
    for b in s.bytes() {
        h ^= b as u32;
        h = h.wrapping_mul(16777619);
    }
    if h == 0 {
        return "0".into();
    }
    let mut n = h;
    let mut out = String::new();
    while n > 0 {
        let d = n % 36;
        out.push(if d < 10 {
            (b'0' + d as u8) as char
        } else {
            (b'a' + (d - 10) as u8) as char
        });
        n /= 36;
    }
    out.chars().rev().collect()
}

fn verifying_key() -> Result<VerifyingKey, String> {
    let der = b64url_decode(PUBLIC_KEY_B64)?;
    let raw: &[u8; 32] = der
        .get(12..44)
        .ok_or_else(|| "vendor public key too short".to_string())?
        .try_into()
        .map_err(|_| "vendor public key".to_string())?;
    VerifyingKey::from_bytes(raw).map_err(|e| format!("vendor public key: {e}"))
}

pub fn parse_key(raw: &str) -> Result<(Payload, String, Vec<u8>), String> {
    let text: String = raw.trim().chars().filter(|c| !c.is_whitespace()).collect();
    if text.is_empty() {
        return Err("empty".into());
    }
    let parts: Vec<&str> = text.split('.').collect();
    if parts.len() != 3 || parts[0] != "WCAD1" || parts[1].is_empty() || parts[2].is_empty() {
        return Err("format".into());
    }
    let payload_bytes = b64url_decode(parts[1]).map_err(|_| "decode".to_string())?;
    let payload: Payload =
        serde_json::from_slice(&payload_bytes).map_err(|_| "decode".to_string())?;
    if payload.v != 1 || payload.serial.trim().is_empty() {
        return Err("payload".into());
    }
    let sig = b64url_decode(parts[2]).map_err(|_| "decode".to_string())?;
    Ok((payload, format!("WCAD1.{}", parts[1]), sig))
}


// ---------------------------------------------------------------------------
// Computer ID: one licence key works on one computer only
// ---------------------------------------------------------------------------

#[cfg(target_os = "windows")]
fn os_machine_guid() -> Option<String> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("reg")
        .args(["query", r"HKLM\SOFTWARE\Microsoft\Cryptography", "/v", "MachineGuid"])
        .creation_flags(0x0800_0000) // no console window
        .output()
        .ok()?;
    let t = String::from_utf8_lossy(&out.stdout).to_string();
    t.lines().find(|l| l.contains("MachineGuid")).and_then(|l| l.split_whitespace().last().map(|s| s.to_string()))
}
#[cfg(target_os = "macos")]
fn os_machine_guid() -> Option<String> {
    let out = std::process::Command::new("ioreg").args(["-rd1", "-c", "IOPlatformExpertDevice"]).output().ok()?;
    let t = String::from_utf8_lossy(&out.stdout).to_string();
    t.lines().find(|l| l.contains("IOPlatformUUID")).and_then(|l| l.split('"').nth(3).map(|s| s.to_string()))
}
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn os_machine_guid() -> Option<String> {
    for p in ["/etc/machine-id", "/var/lib/dbus/machine-id"] {
        if let Ok(s) = std::fs::read_to_string(p) {
            let s = s.trim().to_string();
            if !s.is_empty() { return Some(s); }
        }
    }
    None
}

/// Format the operating system's machine GUID as the Computer ID shown to the customer.
pub fn computer_id_from(guid: &str) -> String {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    h.update(b"cadora-computer-id-v1:");
    h.update(guid.trim().to_lowercase().as_bytes());
    let d = h.finalize();
    let hex: String = d.iter().take(8).map(|b| format!("{b:02X}")).collect();
    format!("{}-{}-{}-{}", &hex[0..4], &hex[4..8], &hex[8..12], &hex[12..16])
}

/// This computer's ID, or None when the system gives no machine identity.
pub fn computer_id() -> Option<String> {
    os_machine_guid().filter(|g| !g.trim().is_empty()).map(|g| computer_id_from(&g))
}

fn norm_id(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase()
}

/// A key is valid only on the computer whose ID it carries.
pub fn check_machine(payload: &Payload, this_id: Option<&str>) -> Result<(), String> {
    let Some(want) = payload.mid.as_deref().filter(|m| !m.trim().is_empty()) else {
        return Err("no-machine".into());
    };
    let Some(have) = this_id else { return Err("machine-unknown".into()) };
    if norm_id(want) == norm_id(have) { Ok(()) } else { Err("machine".into()) }
}

/// Full verification: structure + Ed25519 signature + date checks.
pub fn verify_key(raw: &str) -> Result<Payload, String> {
    let (payload, signing_input, sig_bytes) = parse_key(raw)?;
    let vk = verifying_key()?;
    let sig = Signature::from_bytes(
        sig_bytes
            .get(..64)
            .ok_or_else(|| "signature".to_string())?
            .try_into()
            .map_err(|_| "signature".to_string())?,
    );
    vk.verify(signing_input.as_bytes(), &sig)
        .map_err(|_| "signature".to_string())?;
    let now = now_ms();
    let today = today_iso(now);
    if let Some(exp) = &payload.exp {
        if exp.as_str() < today.as_str() {
            return Err("expired".into());
        }
    }
    if let Some(iat) = &payload.iat {
        if iat.as_str() > today_iso(now + MAX_SKEW_MS).as_str() {
            return Err("issued-in-future".into());
        }
    }
    check_machine(&payload, computer_id().as_deref())?;
    Ok(payload)
}

pub fn reason_text(reason: &str) -> &'static str {
    match reason {
        "empty" => "Paste your licence key to activate.",
        "format" => "That does not look like a Cadora licence key (it should start with WCAD1.).",
        "decode" => "That licence key could not be read. Copy the whole key again.",
        "payload" => "That licence key is incomplete. Copy the whole key again.",
        "signature" => "This licence key is not valid for Cadora (signature check failed).",
        "expired" => "This licence key has expired.",
        "no-machine" => "This is an older licence key that is not tied to a computer. Send your Computer ID to the software author to get a new key.",
        "machine" => "This licence key was issued for a different computer. Send this computer's Computer ID to the software author to get a key for it.",
        "machine-unknown" => "This computer gives no machine identity, so a licence key cannot be checked here.",
        "issued-in-future" => {
            "This licence key is dated in the future. Check the computer clock and try again."
        }
        _ => "This licence key is not valid.",
    }
}

// ---------------------------------------------------------------------------
// Trial storage (app-data + app-config mirror files)
// ---------------------------------------------------------------------------

fn trial_files(app: &AppHandle) -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(d) = app.path().app_data_dir() {
        v.push(d.join("licence-trial.json"));
    }
    if let Ok(d) = app.path().app_config_dir() {
        v.push(d.join("licence-trial.json"));
    }
    v
}

fn key_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("licence-key.txt"))
}

/// A copy of the licence key outside the application data folder, so uninstalling
/// (also with "Delete the application data" ticked) does not lose the licence.
fn key_backup_file() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
        .or_else(|| std::env::var_os("XDG_DATA_HOME").map(PathBuf::from))
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
        .or_else(|| std::env::var_os("APPDATA").map(PathBuf::from))?;
    Some(base.join("Cadora").join("licence-key.txt"))
}

/// The stored key: the app config copy, or the backup (which is then restored).
fn read_stored_key(app: &AppHandle) -> Option<String> {
    if let Some(kf) = key_file(app) {
        if let Ok(s) = std::fs::read_to_string(&kf) {
            let s = s.trim();
            if !s.is_empty() { return Some(s.to_string()); }
        }
    }
    let bf = key_backup_file()?;
    let s = std::fs::read_to_string(&bf).ok()?;
    let s = s.trim();
    if s.is_empty() { return None; }
    if let Some(kf) = key_file(app) {
        if let Some(p) = kf.parent() { let _ = std::fs::create_dir_all(p); }
        let _ = std::fs::write(&kf, s);
    }
    Some(s.to_string())
}

fn verify_trial_mac(st: &TrialStateFile, mid: &str) -> bool {
    if st.mac.starts_with("v2:") {
        let want = trial_mac_v2(st.first, st.last, mid);
        ct_eq(st.mac.as_bytes(), want.as_bytes())
    } else {
        // Legacy v1 trial record: accept only to upgrade it immediately to HMAC-SHA256 v2.
        let want_v1 = trial_mac_v1(st.first, st.last);
        ct_eq(st.mac.as_bytes(), want_v1.as_bytes())
    }
}

fn read_trial_text(text: &str, mid: &str) -> Option<(TrialStateFile, bool)> {
    match serde_json::from_str::<TrialStateFile>(text) {
        Ok(st) => {
            let ok = verify_trial_mac(&st, mid);
            Some((st, ok))
        }
        Err(_) => Some((TrialStateFile { first: 0, last: 0, mac: String::new() }, false)),
    }
}

fn read_trial_file(path: &PathBuf, mid: &str) -> Option<(TrialStateFile, bool)> {
    let text = std::fs::read_to_string(path).ok()?;
    read_trial_text(&text, mid)
}

fn keyring_read_trial(mid: &str) -> Option<(TrialStateFile, bool)> {
    let entry = keyring::Entry::new(TRIAL_KEYRING_SERVICE, TRIAL_KEYRING_USER).ok()?;
    let text = entry.get_password().ok()?;
    read_trial_text(&text, mid)
}

fn keyring_write_trial(text: &str) {
    if let Ok(entry) = keyring::Entry::new(TRIAL_KEYRING_SERVICE, TRIAL_KEYRING_USER) {
        let _ = entry.set_password(text);
    }
}

fn write_trial_slots(files: &[PathBuf], first: i64, last: i64, mid: &str) {
    let st = TrialStateFile {
        first,
        last,
        mac: trial_mac_v2(first, last, mid),
    };
    if let Ok(text) = serde_json::to_string(&st) {
        for f in files {
            if let Some(parent) = f.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(f, &text);
        }
        keyring_write_trial(&text);
    }
}

fn clock_rolled_back(now: i64, last: i64) -> bool {
    now < last.saturating_sub(MAX_ROLLBACK_MS)
}

fn evaluate_trial_slots(slots: &[(TrialStateFile, bool)], now: i64) -> (i64, bool, i64, i64, bool) {
    if slots.is_empty() {
        return (TRIAL_DAYS, false, now, now, true);
    }
    let mac_tampered = slots.iter().any(|(_, ok)| !ok);
    let valid: Vec<&TrialStateFile> = slots.iter().filter(|(_, ok)| *ok).map(|(s, _)| s).collect();
    if valid.is_empty() {
        // Every present record failed integrity verification: fail closed and never re-sign forged data.
        return (0, true, now, now, false);
    }
    let mut first = valid.iter().map(|s| s.first).min().unwrap_or(now);
    let mut last = valid.iter().map(|s| s.last).max().unwrap_or(now);
    let rollback_tampered = clock_rolled_back(now, last);
    let tampered = mac_tampered || rollback_tampered;
    let effective = now.max(last);
    if effective != last {
        last = effective;
    }
    if first > effective {
        first = effective;
    }
    let elapsed_days = (effective - first).div_euclid(DAY_MS);
    let days_left = (TRIAL_DAYS - elapsed_days).max(0);
    // Do not overwrite/re-sign while a tampered record is detected.
    (days_left, days_left <= 0 || tampered, first, effective, !mac_tampered)
}

/// Advance/read the trial clock. Mirrors state across app-data, app-config, and OS Keychain,
/// protected by machine-bound HMAC-SHA256. Any bad MAC or large clock rollback fails closed.
pub fn trial_status(app: &AppHandle) -> (i64, bool, i64, i64) {
    // returns (days_left, expired, first, effective_now)
    let mid = computer_id().unwrap_or_default();
    let files = trial_files(app);
    let mut slots: Vec<(TrialStateFile, bool)> = files.iter().filter_map(|p| read_trial_file(p, &mid)).collect();
    if let Some(kr) = keyring_read_trial(&mid) {
        slots.push(kr);
    }
    let now = now_ms();
    let (days_left, expired, first, effective, should_write) = evaluate_trial_slots(&slots, now);
    if should_write {
        write_trial_slots(&files, first, effective, &mid);
    }
    (days_left, expired, first, effective)
}

/// Enforce an active licence (or valid non-tampered trial) in Rust before executing core/paid commands.
pub fn require_active(app: &AppHandle) -> Result<(), String> {
    let st = status_inner(app);
    if st.mode == "licensed" || (st.mode == "trial" && !st.tampered && st.days_left > 0) {
        Ok(())
    } else if let Some(msg) = st.reason_text {
        Err(format!("Licence required: {msg}"))
    } else if st.tampered {
        Err("Licence required: trial state integrity or clock check failed. Activate a valid Cadora licence key.".into())
    } else {
        Err("Licence required: your Cadora trial has ended. Activate a valid licence key to continue.".into())
    }
}

fn status_inner(app: &AppHandle) -> LicenceStatus {
    // Stored key wins when valid; otherwise trial/invalid reporting.
    if let Some(stored) = read_stored_key(app) {
        let stored = stored.as_str();
        if !stored.is_empty() {
            return match verify_key(stored) {
                    Ok(p) => LicenceStatus {
                        machine_id: computer_id().unwrap_or_default(),
                        mode: "licensed".into(),
                        name: Some(p.name.clone()),
                        serial: Some(p.serial.clone()),
                        plan: Some(p.plan.clone()),
                        exp: p.exp.clone(),
                        reason: None,
                        reason_text: None,
                        days_left: 0,
                        expires_on: None,
                        first_run: None,
                        tampered: false,
                    },
                    Err(reason) => LicenceStatus {
                        machine_id: computer_id().unwrap_or_default(),
                        mode: "invalid".into(),
                        name: None,
                        serial: None,
                        plan: None,
                        exp: None,
                        reason_text: Some(reason_text(&reason).to_string()),
                        reason: Some(reason),
                        days_left: 0,
                        expires_on: None,
                        first_run: None,
                        tampered: false,
                    },
                };
            }
    }
    let (days_left, expired, first, _) = trial_status(app);
    let tampered = expired && days_left > 0; // days_left>0 but expired ⇒ MAC tamper
    if expired {
        LicenceStatus {
            machine_id: computer_id().unwrap_or_default(),
            mode: "expired".into(),
            name: None,
            serial: None,
            plan: None,
            exp: None,
            reason: None,
            reason_text: None,
            days_left,
            expires_on: Some(today_iso(first + TRIAL_DAYS * DAY_MS)),
            first_run: Some(today_iso(first)),
            tampered,
        }
    } else {
        LicenceStatus {
            machine_id: computer_id().unwrap_or_default(),
            mode: "trial".into(),
            name: None,
            serial: None,
            plan: None,
            exp: None,
            reason: None,
            reason_text: None,
            days_left,
            expires_on: Some(today_iso(first + TRIAL_DAYS * DAY_MS)),
            first_run: Some(today_iso(first)),
            tampered: false,
        }
    }
}

// ---------------------------------------------------------------------------
// Tauri commands (invoked from licence.js when the desktop bridge exists)
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn licence_machine_id() -> String {
    computer_id().unwrap_or_default()
}

#[tauri::command]
pub fn licence_status(app: AppHandle) -> LicenceStatus {
    status_inner(&app)
}

#[tauri::command]
pub fn licence_verify_key(key: String) -> Result<Payload, String> {
    verify_key(&key)
}

#[tauri::command]
pub fn licence_activate(app: AppHandle, key: String) -> Result<Payload, String> {
    let payload = verify_key(&key)?;
    let cleaned: String = key.trim().chars().filter(|c| !c.is_whitespace()).collect();
    if let Some(kf) = key_file(&app) {
        if let Some(parent) = kf.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        std::fs::write(&kf, &cleaned).map_err(|e| format!("cannot save licence key: {e}"))?;
    }
    // Keep a copy outside the application data folder so uninstalling does not lose the licence.
    if let Some(bf) = key_backup_file() {
        if let Some(parent) = bf.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&bf, &cleaned);
    }
    Ok(payload)
}

#[tauri::command]
pub fn licence_remove_key(app: AppHandle) {
    if let Some(kf) = key_file(&app) {
        let _ = std::fs::remove_file(kf);
    }
    if let Some(bf) = key_backup_file() {
        let _ = std::fs::remove_file(bf);
    }
    // Trial files are deliberately NOT touched: removing a key never resets the trial.
}

#[cfg(test)]
mod machine_tests {
    use super::*;

    fn payload(mid: Option<&str>) -> Payload {
        Payload { v: 1, name: "t".into(), email: None, plan: "lifetime".into(), exp: None, seats: 1, serial: "WC-1".into(), iat: None, kind: "paid".into(), mid: mid.map(|s| s.to_string()) }
    }

    #[test]
    fn id_is_stable_and_formatted() {
        let a = computer_id_from("ABC-123");
        assert_eq!(a, computer_id_from("  abc-123 "));
        assert_ne!(a, computer_id_from("abc-124"));
        assert_eq!(a.len(), 19);
        assert_eq!(a.matches('-').count(), 3);
    }

    #[test]
    fn key_works_only_on_its_computer() {
        let mine = computer_id_from("machine-one");
        let other = computer_id_from("machine-two");
        assert!(check_machine(&payload(Some(&mine)), Some(&mine)).is_ok());
        // typed in lower case, without dashes: still the same computer
        assert!(check_machine(&payload(Some(&mine.to_lowercase().replace('-', ""))), Some(&mine)).is_ok());
        assert_eq!(check_machine(&payload(Some(&other)), Some(&mine)), Err("machine".into()));
        assert_eq!(check_machine(&payload(None), Some(&mine)), Err("no-machine".into()));
        assert_eq!(check_machine(&payload(Some("")), Some(&mine)), Err("no-machine".into()));
        assert_eq!(check_machine(&payload(Some(&mine)), None), Err("machine-unknown".into()));
    }

    #[test]
    fn hmac_sha256_matches_rfc4231_vector_1() {
        let key = [0x0bu8; 20];
        let mac = hmac_sha256(&key, b"Hi There");
        assert_eq!(to_hex(&mac), "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
    }

    #[test]
    fn trial_mac_v2_binds_machine_and_detects_tamper() {
        let mine = computer_id_from("machine-one");
        let other = computer_id_from("machine-two");
        let st = TrialStateFile { first: 1_700_000_000_000, last: 1_700_086_400_000, mac: trial_mac_v2(1_700_000_000_000, 1_700_086_400_000, &mine) };
        assert!(verify_trial_mac(&st, &mine));
        assert!(!verify_trial_mac(&st, &other));
        let forged = TrialStateFile { first: st.first + DAY_MS, last: st.last, mac: st.mac.clone() };
        assert!(!verify_trial_mac(&forged, &mine));
        assert!(ct_eq(b"abc123", b"abc123"));
        assert!(!ct_eq(b"abc123", b"abc124"));
        assert!(!ct_eq(b"abc", b"abcd"));
    }

    #[test]
    fn clock_rollback_triggers_tamper_flag() {
        let last = 1_700_000_000_000;
        assert!(!clock_rolled_back(last - 3_600_000, last));
        assert!(clock_rolled_back(last - 7 * 3_600_000, last));
    }

    #[test]
    fn tampered_trial_slot_fails_closed_without_resign() {
        let now = 1_700_100_000_000;
        let forged = TrialStateFile { first: now, last: now, mac: "v2:bad".into() };
        let (days, expired, _, _, should_write) = evaluate_trial_slots(&[(forged.clone(), false)], now);
        assert_eq!(days, 0);
        assert!(expired);
        assert!(!should_write);
        let good = TrialStateFile { first: now - DAY_MS, last: now - 1000, mac: "v2:ok".into() };
        let (days2, expired2, _, _, should_write2) = evaluate_trial_slots(&[(good, true), (forged, false)], now);
        assert!(days2 > 0);
        assert!(expired2);
        assert!(!should_write2);
    }
}
