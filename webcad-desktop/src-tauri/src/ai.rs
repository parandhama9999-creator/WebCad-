//! AI provider access for the AI Assistant, Markup Assist and Text to Drawing.
//!
//! The frontend builds the request body for the chosen provider (Anthropic, OpenAI-compatible or
//! Google Gemini). This module checks that the address is a known AI service, localhost, or a
//! server the user added in AI settings, adds the provider's API key and sends the request.
//! Keys never reach the web page.

use reqwest::Url;
use serde_json::Value;

pub const API_URL: &str = "https://api.anthropic.com/v1/messages";
pub const API_VERSION: &str = "2026-10-21";
/// Server-side refusal fallback (`"fallbacks": "default"` in the body).
pub const BETA: &str = "server-side-fallback-2026-07-01";
pub const USER_AGENT: &str = concat!("WebCAD/", env!("CARGO_PKG_VERSION"));

/// Hosts the app may send AI requests to without the user adding them.
pub const KNOWN_HOSTS: &[&str] = &[
    "api.anthropic.com", "api.openai.com", "generativelanguage.googleapis.com", "openrouter.ai",
    "api.mistral.ai", "api.groq.com", "api.deepseek.com", "api.x.ai",
];

pub fn is_local(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "[::1]" | "::1")
}

/// Host of an http(s) URL, lower-cased (None if the URL is not http/https).
pub fn host_of(url: &str) -> Option<String> {
    let u = Url::parse(url).ok()?;
    if u.scheme() != "https" && u.scheme() != "http" { return None; }
    u.host_str().map(|h| h.to_ascii_lowercase())
}

/// Check the address before sending: https to a known or user-allowed host, or http(s) to localhost.
pub fn check_url(url: &str, allowed: &[String]) -> Result<(), String> {
    let u = Url::parse(url).map_err(|_| format!("Invalid server address: {url}"))?;
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    if is_local(&host) {
        return if matches!(u.scheme(), "http" | "https") { Ok(()) } else { Err("Use an http:// or https:// address.".into()) };
    }
    if u.scheme() != "https" { return Err(format!("{host}: only https:// is allowed for servers other than localhost.")); }
    if KNOWN_HOSTS.contains(&host.as_str()) || allowed.iter().any(|a| a == &host) { return Ok(()); }
    Err(format!("{host} is not a known AI service. Save it in AI settings (⚙) as a Custom server first."))
}

/// The one host each built-in provider's API key may be sent to.
pub fn provider_host(provider: &str) -> Option<&'static str> {
    Some(match provider {
        "anthropic" => "api.anthropic.com",
        "openai" => "api.openai.com",
        "gemini" => "generativelanguage.googleapis.com",
        "openrouter" => "openrouter.ai",
        "mistral" => "api.mistral.ai",
        "groq" => "api.groq.com",
        "deepseek" => "api.deepseek.com",
        "xai" => "api.x.ai",
        _ => return None,
    })
}

/// `check_url`, and a built-in provider's key only ever goes to that provider's own host — so a
/// changed address (or a script in the page) cannot send, say, the Anthropic key to another server.
/// Custom / local providers use their own key with the servers the user allowed.
pub fn check_provider_url(provider: &str, url: &str, allowed: &[String]) -> Result<(), String> {
    check_url(url, allowed)?;
    let host = host_of(url).unwrap_or_default();
    match provider_host(provider) {
        Some(own) if own != host => Err(format!(
            "The {provider} API key is only sent to {own}, not {host}. To use another server, choose the Custom (OpenAI-compatible) provider."
        )),
        _ => Ok(()),
    }
}

/// Headers for a provider. `key` may be empty for local servers.
pub fn provider_headers(provider: &str, key: &str) -> Vec<(&'static str, String)> {
    let mut h = vec![("content-type", "application/json".to_string())];
    match provider {
        "anthropic" => {
            h.push(("x-api-key", key.to_string()));
            h.push(("anthropic-version", API_VERSION.to_string()));
            h.push(("anthropic-beta", BETA.to_string()));
        }
        "gemini" => h.push(("x-goog-api-key", key.to_string())),
        "openrouter" => {
            h.push(("authorization", format!("Bearer {key}")));
            h.push(("x-title", "WebCAD".to_string()));
        }
        _ if !key.is_empty() => h.push(("authorization", format!("Bearer {key}"))),
        _ => {}
    }
    h
}

/// Kept for compatibility with older callers (Anthropic only).
pub fn headers(key: &str) -> Vec<(&'static str, String)> {
    let mut h = provider_headers("anthropic", key);
    h.rotate_left(1);
    h
}

pub fn needs_key(provider: &str) -> bool {
    !matches!(provider, "ollama" | "lmstudio" | "custom")
}

/// Turn an API error response into a short message for the user.
pub fn error_message(status: u16, body: &str) -> String {
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| {
            let e = v.get("error")?;
            e.get("message").and_then(|m| m.as_str()).map(String::from).or_else(|| e.as_str().map(String::from))
        })
        .unwrap_or_else(|| body.chars().take(300).collect());
    match status {
        401 => format!("The API key was rejected (401): it is wrong, expired or revoked. Paste a new key in AI settings (⚙). {detail}"),
        402 => format!("Billing problem (402): add credit or a payment method in your AI provider's console. {detail}"),
        403 => format!("Access denied (403): the key works, but this account may not use this model or service. Check the account's billing, workspace/organization permissions, identity verification and whether the service is available in your country, in the provider's console. {detail}"),
        404 => format!("Not found (404) — the model name may be retired or wrong. Providers retire model names; pick a current one in AI settings (⚙). {detail}"),
        429 => format!("Rate limited or out of credit (429) — wait a moment and try again. {detail}"),
        s if s >= 500 => format!("The AI service had a temporary problem ({s}). Try again. {detail}"),
        400 => format!("The provider rejected the request (400) — usually the model name or an unsupported parameter. Use the model's API id (lower-case, hyphens), not the display name. {detail}"),
        s => format!("AI service error {s}: {detail}"),
    }
}

pub async fn call(provider: &str, url: &str, key: &str, body: &Value) -> Result<Value, String> {
    // Without a User-Agent, Cloudflare-fronted APIs (Groq, OpenRouter, …) can answer 403
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(std::time::Duration::from_secs(900))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.post(url);
    for (k, v) in provider_headers(provider, key) { req = req.header(k, v); }
    let res = req.json(body).send().await.map_err(|e| {
        if host_of(url).map(|h| is_local(&h)).unwrap_or(false) {
            format!("Could not reach the local AI server at {url}. Is Ollama / LM Studio running? ({e})")
        } else {
            format!("Could not reach the AI service: {e}")
        }
    })?;
    let status = res.status().as_u16();
    let text = res.text().await.map_err(|e| e.to_string())?;
    if !(200..300).contains(&status) { return Err(error_message(status, &text)); }
    serde_json::from_str(&text).map_err(|e| format!("Unexpected response from the AI service: {e}"))
}

pub async fn send(key: &str, body: &Value) -> Result<Value, String> {
    call("anthropic", API_URL, key, body).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn headers_have_version_beta_and_key() {
        let h = headers("sk-test");
        assert!(h.contains(&("x-api-key", "sk-test".into())));
        assert!(h.contains(&("anthropic-version", "2026-10-21".into())));
        assert!(h.iter().any(|(k, v)| *k == "anthropic-beta" && v.starts_with("server-side-fallback")));
    }

    #[test]
    fn provider_keys_stay_on_their_own_host() {
        let none: Vec<String> = vec![];
        let allowed = vec!["llm.example.com".to_string()];
        assert!(check_provider_url("anthropic", "https://api.anthropic.com/v1/messages", &none).is_ok());
        assert!(check_provider_url("openai", "https://api.openai.com/v1/chat/completions", &none).is_ok());
        // a built-in provider's key never goes to another known service, a user-allowed server or localhost
        assert!(check_provider_url("anthropic", "https://api.openai.com/v1/chat/completions", &none).is_err());
        assert!(check_provider_url("openai", "https://llm.example.com/v1/chat/completions", &allowed).is_err());
        assert!(check_provider_url("anthropic", "http://localhost:8080/v1/messages", &none).is_err());
        assert!(check_provider_url("gemini", "https://evil.example/v1", &none).is_err());
        // custom / local providers: the servers the user allowed, and localhost
        assert!(check_provider_url("custom", "https://llm.example.com/v1/chat/completions", &allowed).is_ok());
        assert!(check_provider_url("custom", "https://other.example/v1/chat/completions", &allowed).is_err());
        assert!(check_provider_url("ollama", "http://localhost:11434/v1/chat/completions", &none).is_ok());
        assert_eq!(provider_host("groq"), Some("api.groq.com"));
        assert_eq!(provider_host("custom"), None);
    }

    #[test]
    fn provider_auth_headers() {
        assert!(provider_headers("openai", "k1").contains(&("authorization", "Bearer k1".into())));
        assert!(provider_headers("gemini", "g1").contains(&("x-goog-api-key", "g1".into())));
        assert!(!provider_headers("ollama", "").iter().any(|(k, _)| *k == "authorization"));
        assert!(!provider_headers("openai", "k").iter().any(|(k, _)| *k == "x-api-key"));
        let or = provider_headers("openrouter", "o1");
        assert!(or.contains(&("authorization", "Bearer o1".into())) && or.iter().any(|(k, _)| *k == "x-title"));
        assert!(USER_AGENT.starts_with("WebCAD/"));
    }

    #[test]
    fn url_allowlist() {
        let none: Vec<String> = vec![];
        assert!(check_url("https://api.openai.com/v1/chat/completions", &none).is_ok());
        assert!(check_url("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent", &none).is_ok());
        assert!(check_url("http://localhost:11434/v1/chat/completions", &none).is_ok());
        assert!(check_url("http://127.0.0.1:1234/v1/chat/completions", &none).is_ok());
        assert!(check_url("http://api.openai.com/v1/chat/completions", &none).is_err(), "plain http to a remote host");
        assert!(check_url("https://evil.example.com/v1", &none).is_err());
        assert!(check_url("https://api.openai.com.evil.example/v1", &none).is_err());
        assert!(check_url("file:///etc/passwd", &none).is_err());
        assert!(check_url("https://llm.mycompany.net/v1/chat/completions", &["llm.mycompany.net".to_string()]).is_ok());
        assert_eq!(host_of("https://LLM.MyCompany.net:8443/v1").as_deref(), Some("llm.mycompany.net"));
    }

    #[test]
    fn error_messages_are_readable() {
        let m = error_message(401, r#"{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"#);
        assert!(m.contains("401") && m.contains("invalid x-api-key"));
        let f = error_message(403, r#"{"type":"error","error":{"type":"permission_error","message":"not allowed"}}"#);
        assert!(f.contains("403") && f.contains("key works") && f.contains("not allowed"));
        assert!(error_message(529, "overloaded").contains("temporary"));
        assert!(error_message(400, "{}").starts_with("The provider rejected the request (400)"));
        assert!(error_message(400, r#"{"error":"bad model"}"#).contains("bad model"));
    }
}
