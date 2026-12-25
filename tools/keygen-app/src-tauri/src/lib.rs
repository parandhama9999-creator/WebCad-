// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
//! Cadora Key Generator — OWNER ONLY. Never distribute this app to customers.
//!
//! Signing happens in Rust, in process, using the vendor private key the owner
//! supplies at runtime (file they choose, or pasted for this session only).
//! The private key is never embedded in the binary and never written to disk.
//!
//! Key format (must match webcad/js/licence.js exactly):
//!   WCAD1.<base64url(payload JSON)>.<base64url(Ed25519 signature over "WCAD1.<payload>")>
//! payload = { v:1, kind:"paid", name, email?, plan:"lifetime"|"term", exp?:"YYYY-MM-DD",
//!             seats:1, mid:"XXXX-XXXX-XXXX-XXXX", serial:"WC-XXXXXXXX", iat:"YYYY-MM-DD" }
//!
//! Ed25519 is provided by the audited `ed25519-dalek` crate (signing feature only
//! needs the `rand_core`/`std` set below). No network code is linked in.

use base64::Engine;
use ed25519_dalek::{Signer, SigningKey, VerifyingKey};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

fn b64url_encode(data: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD
        .encode(data)
        .replace('+', "-")
        .replace('/', "_")
        .trim_end_matches('=')
        .to_string()
}

fn b64_decode_lenient(text: &str) -> Result<Vec<u8>, String> {
    let t: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    let mut padded = t.clone();
    while padded.len() % 4 != 0 {
        padded.push('=');
    }
    base64::engine::general_purpose::STANDARD
        .decode(padded.as_bytes())
        .map_err(|e| format!("invalid base64: {e}"))
}

fn today_iso(days_offset: i64) -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400) + days_offset;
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

fn random_serial() -> String {
    let mut buf = [0u8; 4];
    #[cfg(unix)]
    {
        use std::io::Read;
        if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
            let _ = f.read_exact(&mut buf);
        }
    }
    #[cfg(not(unix))]
    {
        let t = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0);
        let mut x = t ^ (std::process::id() as u64).wrapping_mul(0x9E3779B97F4A7C15);
        for b in buf.iter_mut() {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            *b = (x & 0xff) as u8;
        }
    }
    format!("WC-{}", buf.iter().map(|b| format!("{b:02X}")).collect::<String>())
}

/// Extract the 32-byte seed from PKCS8 DER (48 bytes, fixed header).
fn seed_from_pkcs8(der: &[u8]) -> Result<[u8; 32], String> {
    if der.len() != 48 {
        return Err(format!(
            "private key must be 48-byte PKCS8 DER (got {} bytes) — use the file from tools/licence-keygen.js --generate",
            der.len()
        ));
    }
    const HEADER: [u8; 16] = [
        0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
    ];
    if der[..16] != HEADER {
        return Err("not a PKCS8 Ed25519 private key".into());
    }
    let mut seed = [0u8; 32];
    seed.copy_from_slice(&der[16..48]);
    Ok(seed)
}

fn signing_key_from_b64(private_key_b64: &str) -> Result<SigningKey, String> {
    let der = b64_decode_lenient(private_key_b64.trim()).map_err(|e| format!("private key: {e}"))?;
    let seed = seed_from_pkcs8(&der)?;
    Ok(SigningKey::from_bytes(&seed))
}

#[derive(Debug, Deserialize)]
pub struct KeyRequest {
    pub name: String,
    #[serde(default)]
    pub email: String,
    /// "lifetime" or "term"
    pub plan: String,
    #[serde(default)]
    pub days: i64,
    /// The customer's Computer ID (shown in Cadora's activation window), XXXX-XXXX-XXXX-XXXX.
    /// One key works on one computer only.
    #[serde(default)]
    pub machine: String,
}

/// Normalise a typed Computer ID to XXXX-XXXX-XXXX-XXXX, or None when it is not 16 hex digits.
pub fn normalise_machine(raw: &str) -> Option<String> {
    let h: String = raw.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase();
    if h.len() != 16 || !h.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    Some(format!("{}-{}-{}-{}", &h[0..4], &h[4..8], &h[8..12], &h[12..16]))
}

#[derive(Debug, Serialize)]
pub struct KeyResult {
    pub key: String,
    pub serial: String,
    pub payload_json: String,
    pub exp: Option<String>,
}

/// Generate a signed licence key. `private_key_b64` is the PKCS8-DER Ed25519
/// private key (base64), exactly as in tools/vendor-private-key.txt. Used only
/// for this call; never stored, logged, or transmitted.
#[tauri::command]
fn generate_key(request: KeyRequest, private_key_b64: String) -> Result<KeyResult, String> {
    let name = request.name.trim().to_string();
    if name.is_empty() {
        return Err("Customer name is required.".into());
    }
    if request.plan != "lifetime" && request.plan != "term" {
        return Err("Plan must be lifetime or term.".into());
    }
    if request.plan == "term" && request.days <= 0 {
        return Err("Term plan needs a positive number of days.".into());
    }
    let mid = normalise_machine(&request.machine)
        .ok_or("Enter the customer's Computer ID (16 characters, XXXX-XXXX-XXXX-XXXX) from Cadora's activation window.")?;
    let signing = signing_key_from_b64(&private_key_b64)?;

    let serial = random_serial();
    let exp: Option<String> = if request.plan == "lifetime" {
        None
    } else {
        Some(today_iso(request.days))
    };
    let iat = today_iso(0);

    let mut payload = serde_json::Map::new();
    payload.insert("v".into(), serde_json::json!(1));
    payload.insert("kind".into(), serde_json::json!("paid"));
    payload.insert("name".into(), serde_json::json!(name));
    let email = request.email.trim().to_string();
    if !email.is_empty() {
        payload.insert("email".into(), serde_json::json!(email));
    }
    payload.insert("plan".into(), serde_json::json!(request.plan));
    if let Some(e) = &exp {
        payload.insert("exp".into(), serde_json::json!(e));
    }
    payload.insert("seats".into(), serde_json::json!(1));
    payload.insert("mid".into(), serde_json::json!(mid));
    payload.insert("serial".into(), serde_json::json!(serial));
    payload.insert("iat".into(), serde_json::json!(iat));

    let payload_json = serde_json::to_string(&serde_json::Value::Object(payload))
        .map_err(|e| e.to_string())?;
    let body = format!("WCAD1.{}", b64url_encode(payload_json.as_bytes()));
    let sig = signing.sign(body.as_bytes()).to_bytes();
    let key = format!("{}.{}", body, b64url_encode(&sig));
    Ok(KeyResult {
        key,
        serial,
        payload_json,
        exp,
    })
}

/// Derive the SPKI public key (base64) — the value pasted into
/// webcad/js/licence.js as PUBLIC_KEY_B64.
#[tauri::command]
fn public_key_from_private(private_key_b64: String) -> Result<String, String> {
    let signing = signing_key_from_b64(&private_key_b64)?;
    let vk: VerifyingKey = signing.verifying_key();
    // SPKI DER (44 bytes) is what licence.js expects. Built by hand so the
    // keygen needs no extra `pkcs8` feature flag.
    const SPKI_PREFIX: [u8; 12] = [
        0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
    ];
    let mut der = Vec::with_capacity(44);
    der.extend_from_slice(&SPKI_PREFIX);
    der.extend_from_slice(&vk.to_bytes());
    Ok(base64::engine::general_purpose::STANDARD.encode(der))
}

/// Read a vendor private key file the owner picked on their own machine.
/// Returns the trimmed base64 text for use in this session only.
/// The file is never copied or written anywhere by this app.
#[tauri::command]
fn load_key_file(path: String) -> Result<String, String> {
    let p = PathBuf::from(path.trim());
    let text = std::fs::read_to_string(&p).map_err(|e| format!("cannot read key file: {e}"))?;
    let cleaned = text.trim().to_string();
    if cleaned.is_empty() {
        return Err("Key file is empty.".into());
    }
    signing_key_from_b64(&cleaned)?; // validate before handing back
    Ok(cleaned)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            generate_key,
            public_key_from_private,
            load_key_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cadora Key Generator");
}
