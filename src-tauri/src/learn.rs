// Learn workspace (Study tab): one generic chat call. Prompts, schemas and the teaching flow
// live in the frontend (learn-store.js) so the learner can edit the prompts.
// Cloud models only: the learner's ChatGPT or Claude plan ("chatgpt:…", "claude:…", see
// learn_cli.rs), a provider with their own key ("openai:…", "anthropic:…", "gemini:…",
// "openrouter:…"), or Ollama Cloud ("gpt-oss:120b-cloud").
// Keys live in learn-keys.bin in the app data folder, outside planner data and backups, encrypted
// with Windows DPAPI for this Windows user only. They never go back to the webview, into errors,
// into prompts or to any program the tutor starts.
use crate::assistant::{main_window, ollama_models, response_json, Assistant, OLLAMA};
use crate::learn_cli;
use reqwest::{Client, RequestBuilder};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;
use std::collections::HashSet;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Manager, State, WebviewWindow};

const PROVIDERS: [&str; 4] = ["openai", "anthropic", "gemini", "openrouter"];
const CLI_PROVIDERS: [&str; 2] = ["chatgpt", "claude"];
// Room for the reply and the model's own thinking.
const NO_MODEL: &str = "Connect ChatGPT, Claude, Gemini or another cloud model in Study settings first.";
const REPLY_TOKENS: u32 = 16_000;
const KEYS_FILE: &str = "learn-keys.bin";
// Plain-text file from 1.10 and 1.11; encrypted and removed on first read.
const OLD_KEYS_FILE: &str = "learn-keys.json";
const MAX_KEY: usize = 400;

const MAX_SYSTEM: usize = 40_000;
const MAX_MESSAGES: usize = 80;
// Bytes. Save to knowledge sends up to 40,000 characters of transcript, attachments up to 72,000.
const MAX_CONTENT: usize = 160_000;
const MAX_TOTAL: usize = 240_000;
const MAX_IMAGES: usize = 4;
const MAX_IMAGE_BASE64: usize = 4_000_000;

/// Tickets the frontend has stopped (the running call with that ticket returns early), and the HTTPS client for provider APIs.
pub struct LearnState {
    cancel: Mutex<HashSet<u64>>,
    cloud: Result<Client, String>,
    models: Mutex<Option<Value>>,
}

impl LearnState {
    pub fn new() -> Self {
        let cloud = Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(300))
            .https_only(true)
            .build()
            .map_err(|_| "The cloud model client could not start.".to_owned());
        Self { cancel: Mutex::new(HashSet::new()), cloud, models: Mutex::new(None) }
    }
}

fn keys_path(window: &WebviewWindow) -> Result<PathBuf, String> {
    let dir = window.app_handle().path().app_data_dir().map_err(|_| "The app data folder is unavailable.".to_owned())?;
    Ok(dir.join(KEYS_FILE))
}

/// Windows DPAPI: only this Windows user on this PC can decrypt, so a copied app data folder or
/// backup of it does not carry usable keys.
mod dpapi {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};

    const ENTROPY: &[u8] = b"buet-eee-workspace study tutor keys";

    fn run(data: &[u8], protect: bool) -> Option<Vec<u8>> {
        let input = CRYPT_INTEGER_BLOB { cbData: u32::try_from(data.len()).ok()?, pbData: data.as_ptr().cast_mut() };
        let entropy = CRYPT_INTEGER_BLOB { cbData: ENTROPY.len() as u32, pbData: ENTROPY.as_ptr().cast_mut() };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        // SAFETY: the blobs point at live buffers; the output is copied, then freed with LocalFree as documented.
        unsafe {
            let ok = if protect {
                CryptProtectData(&input, std::ptr::null(), &entropy, std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            } else {
                CryptUnprotectData(&input, std::ptr::null_mut(), &entropy, std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            };
            if ok == 0 || out.pbData.is_null() {
                return None;
            }
            let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            std::ptr::write_bytes(out.pbData, 0, out.cbData as usize);
            LocalFree(out.pbData.cast());
            Some(bytes)
        }
    }

    pub fn protect(data: &[u8]) -> Option<Vec<u8>> {
        run(data, true)
    }

    pub fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
        run(data, false)
    }
}

fn parse_keys(bytes: &[u8]) -> Option<Map<String, Value>> {
    serde_json::from_slice::<Value>(bytes).ok()?.as_object().cloned()
}

fn write_keys(path: &PathBuf, keys: Map<String, Value>) -> Result<(), String> {
    let failed = |_| "Could not save the key.".to_owned();
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(failed)?;
    }
    let sealed = dpapi::protect(Value::Object(keys).to_string().as_bytes()).ok_or("Could not save the key.")?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, sealed).map_err(failed)?;
    fs::rename(&tmp, path).map_err(failed)
}

fn read_keys(window: &WebviewWindow) -> Map<String, Value> {
    let Ok(path) = keys_path(window) else { return Map::new() };
    if let Some(keys) = fs::read(&path).ok().and_then(|b| dpapi::unprotect(&b)).and_then(|b| parse_keys(&b)) {
        return keys;
    }
    // Move a plain-text file from an older version into the encrypted one.
    let old = path.with_file_name(OLD_KEYS_FILE);
    let Some(keys) = fs::read(&old).ok().and_then(|b| parse_keys(&b)) else { return Map::new() };
    if write_keys(&path, keys.clone()).is_ok() {
        let _ = fs::write(&old, b"{}");
        let _ = fs::remove_file(&old);
    }
    keys
}

/// Hides any saved key, and anything shaped like one, in text that came back from a provider.
pub(crate) fn scrub(text: &str, secrets: &[&str]) -> String {
    let mut text = text.to_owned();
    for s in secrets.iter().filter(|s| s.len() >= 8) {
        text = text.replace(s, "[hidden]");
    }
    let looks_secret = |w: &str| {
        let w = w.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '_' && c != '-');
        (w.len() >= 24 && w.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') && w.bytes().any(|b| b.is_ascii_digit()))
            || ["sk-", "AIza", "ya29.", "ghp_", "Bearer"].iter().any(|p| w.starts_with(p) && w.len() > 10)
    };
    text.split(' ').map(|w| if looks_secret(w) { "[hidden]" } else { w }).collect::<Vec<_>>().join(" ")
}

fn valid_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= MAX_KEY && key.bytes().all(|b| b.is_ascii_graphic())
}

/// Which providers have a saved key: `{"openai": true, ...}`. Never returns the keys.
#[tauri::command]
pub fn learn_keys_status(window: WebviewWindow) -> Result<Value, String> {
    main_window(&window)?;
    let keys = read_keys(&window);
    Ok(Value::Object(PROVIDERS.iter().map(|p| (p.to_string(), json!(keys.get(*p).is_some()))).collect()))
}

/// Saves (or with an empty key removes) one provider key.
#[tauri::command]
pub fn learn_key_set(window: WebviewWindow, provider: String, key: String) -> Result<(), String> {
    main_window(&window)?;
    if !PROVIDERS.contains(&provider.as_str()) {
        return Err("Unknown provider.".into());
    }
    let key = key.trim();
    let mut keys = read_keys(&window);
    if key.is_empty() {
        keys.remove(&provider);
    } else if valid_key(key) {
        keys.insert(provider, json!(key));
    } else {
        return Err("That does not look like an API key.".into());
    }
    write_keys(&keys_path(&window)?, keys)
}

/// Splits "openai:gpt-5" into ("openai", "gpt-5"); anything else is an Ollama model.
fn split_model(model: &str) -> (&str, &str) {
    match model.split_once(':') {
        Some((p, rest)) if PROVIDERS.contains(&p) || CLI_PROVIDERS.contains(&p) => (p, rest),
        _ => ("ollama", model),
    }
}

/// Ollama Cloud models end in ":cloud" or "-cloud". Others would run on this PC.
fn is_ollama_cloud(name: &str) -> bool {
    name.ends_with(":cloud") || name.ends_with("-cloud")
}

pub(crate) fn mime_of(image: &str) -> &'static str {
    if image.starts_with("/9j/") { "image/jpeg" } else { "image/png" }
}

/// Request URL, headers and body for one provider call.
fn provider_request(provider: &str, model: &str, key: &str, system: &str, messages: &[LearnMessage], json_reply: bool, max_tokens: u32)
    -> (String, Vec<(&'static str, String)>, Value) {
    match provider {
        "anthropic" => {
            let msgs: Vec<Value> = messages.iter().map(|m| {
                let mut parts: Vec<Value> = m.images.iter().map(|i| json!({"type": "image", "source": {"type": "base64", "media_type": mime_of(i), "data": i}})).collect();
                parts.push(json!({"type": "text", "text": m.content}));
                json!({"role": m.role, "content": parts})
            }).collect();
            ("https://api.anthropic.com/v1/messages".into(),
             vec![("x-api-key", key.into()), ("anthropic-version", "2023-06-01".into())],
             json!({"model": model, "system": system, "messages": msgs, "max_tokens": max_tokens}))
        }
        "gemini" => {
            let contents: Vec<Value> = messages.iter().map(|m| {
                let mut parts: Vec<Value> = m.images.iter().map(|i| json!({"inline_data": {"mime_type": mime_of(i), "data": i}})).collect();
                parts.push(json!({"text": m.content}));
                json!({"role": if m.role == "assistant" { "model" } else { "user" }, "parts": parts})
            }).collect();
            let mut config = json!({"maxOutputTokens": max_tokens});
            if json_reply {
                config["responseMimeType"] = json!("application/json");
            }
            (format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"),
             vec![("x-goog-api-key", key.into())],
             json!({"systemInstruction": {"parts": [{"text": system}]}, "contents": contents, "generationConfig": config}))
        }
        _ => {
            let mut msgs = vec![json!({"role": "system", "content": system})];
            for m in messages {
                if m.images.is_empty() {
                    msgs.push(json!({"role": m.role, "content": m.content}));
                } else {
                    let mut parts = vec![json!({"type": "text", "text": m.content})];
                    parts.extend(m.images.iter().map(|i| json!({"type": "image_url", "image_url": {"url": format!("data:{};base64,{}", mime_of(i), i)}})));
                    msgs.push(json!({"role": m.role, "content": parts}));
                }
            }
            let url = if provider == "openrouter" { "https://openrouter.ai/api/v1/chat/completions" } else { "https://api.openai.com/v1/chat/completions" };
            let mut body = json!({"model": model, "messages": msgs, "max_completion_tokens": max_tokens});
            if provider == "openrouter" {
                body = json!({"model": model, "messages": body["messages"].take(), "max_tokens": max_tokens});
            }
            if json_reply && provider == "openai" {
                body["response_format"] = json!({"type": "json_object"});
            }
            (url.into(), vec![("authorization", format!("Bearer {key}"))], body)
        }
    }
}

/// Where a provider lists its models, with the headers for the learner's key.
fn models_request(provider: &str, key: &str) -> (&'static str, Vec<(&'static str, String)>) {
    match provider {
        "anthropic" => ("https://api.anthropic.com/v1/models?limit=100", vec![("x-api-key", key.into()), ("anthropic-version", "2023-06-01".into())]),
        "gemini" => ("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", vec![("x-goog-api-key", key.into())]),
        "openrouter" => ("https://openrouter.ai/api/v1/models", vec![("authorization", format!("Bearer {key}"))]),
        _ => ("https://api.openai.com/v1/models", vec![("authorization", format!("Bearer {key}"))]),
    }
}

/// Chat models from a provider's list, newest first where the provider dates them.
fn chat_models(provider: &str, data: &Value) -> Vec<String> {
    const NOT_CHAT: [&str; 13] = ["audio", "realtime", "image", "embedding", "tts", "transcribe", "search", "instruct", "live", "codex", "moderation", "robotics", "computer"];
    let mut list: Vec<(i64, String)> = data[if provider == "gemini" { "models" } else { "data" }].as_array().into_iter().flatten().filter_map(|m| {
        let id = m["id"].as_str().or(m["name"].as_str())?.trim_start_matches("models/");
        let wanted = match provider {
            "openai" => id.starts_with("gpt-") || (id.starts_with('o') && id.as_bytes().get(1).is_some_and(u8::is_ascii_digit)),
            "gemini" => id.starts_with("gemini-") && m["supportedGenerationMethods"].as_array().is_some_and(|a| a.iter().any(|x| x == "generateContent")),
            "openrouter" => ["openai/", "anthropic/", "google/"].iter().any(|p| id.starts_with(p)),
            _ => true,
        };
        (wanted && valid_model_name(id) && !NOT_CHAT.iter().any(|w| id.contains(w))).then(|| (m["created"].as_i64().unwrap_or(0), id.to_owned()))
    }).collect();
    list.sort_by_key(|m| std::cmp::Reverse(m.0));
    list.into_iter().take(30).map(|m| m.1).collect()
}

/// The first model the learner can use, in this order. Never a model on this PC.
fn default_model(groups: &Value) -> Option<String> {
    ["chatgpt", "claude", "anthropic", "openai", "gemini", "openrouter"].iter()
        .find_map(|p| Some(format!("{p}:{}", groups[p].as_array()?.first()?.as_str()?)))
}

/// The reply text from a provider response body.
fn provider_text(provider: &str, data: &Value) -> String {
    let parts = match provider {
        "anthropic" => data["content"].as_array().map(|a| a.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("")),
        "gemini" => data["candidates"][0]["content"]["parts"].as_array().map(|a| a.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("")),
        _ => data["choices"][0]["message"]["content"].as_str().map(str::to_owned),
    };
    parts.unwrap_or_default().trim().to_owned()
}

async fn provider_call(client: &Client, provider: &str, url: String, headers: Vec<(&'static str, String)>, body: Value) -> Result<Value, String> {
    provider_send(client.post(url).json(&body), provider, headers).await
}

async fn provider_send(mut request: RequestBuilder, provider: &str, headers: Vec<(&'static str, String)>) -> Result<Value, String> {
    let secrets: Vec<String> = headers.iter().filter(|(n, _)| *n != "anthropic-version").map(|(_, v)| v.trim_start_matches("Bearer ").to_owned()).collect();
    for (name, value) in headers {
        let mut value = reqwest::header::HeaderValue::from_str(&value).map_err(|_| format!("The saved {provider} key is not valid. Save it again in Study settings."))?;
        value.set_sensitive(true);
        request = request.header(name, value);
    }
    let mut response = request.send().await.map_err(|e| {
        if e.is_timeout() { format!("{provider} timed out. Please retry.") } else { format!("Could not reach {provider}. Check the internet connection.") }
    })?;
    let status = response.status();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| format!("The {provider} reply was interrupted."))? {
        if bytes.len() + chunk.len() > 4 * 1_048_576 {
            return Err(format!("The {provider} reply was too large."));
        }
        bytes.extend(chunk);
    }
    let data: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    if !status.is_success() {
        let detail = data["error"]["message"].as_str().or(data["error"].as_str()).unwrap_or("");
        let secrets: Vec<&str> = secrets.iter().map(String::as_str).collect();
        let detail: String = scrub(detail, &secrets).chars().take(300).collect();
        return Err(format!("{provider} returned HTTP {}{}{}", status.as_u16(), if detail.is_empty() { "" } else { ": " }, detail));
    }
    Ok(data)
}

#[derive(Deserialize)]
pub struct LearnMessage {
    pub(crate) role: String,
    pub(crate) content: String,
    #[serde(default)]
    pub(crate) images: Vec<String>,
}

/// Bare base64 PNG or JPEG (no data: prefix): checks the signature and alphabet only.
pub(crate) fn valid_image_base64(data: &str) -> bool {
    data.len() <= MAX_IMAGE_BASE64
        && data.len() % 4 == 0
        && (data.starts_with("iVBORw0KGgo") || data.starts_with("/9j/"))
        && data.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
}

pub(crate) fn valid_model_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b':' | b'/' | b'-' | b'_'))
}

fn check_request(system: &str, messages: &[LearnMessage], format: &Option<Value>) -> Result<(), String> {
    if system.trim().is_empty() || system.len() > MAX_SYSTEM {
        return Err("The tutor instructions are empty or too long.".into());
    }
    if messages.is_empty() || messages.len() > MAX_MESSAGES {
        return Err("This session is too long to send. Summarise it or start a new one.".into());
    }
    if messages.last().map(|m| m.role.as_str()) != Some("user") {
        return Err("The last message must be yours.".into());
    }
    let mut total = system.len();
    for m in messages {
        if !matches!(m.role.as_str(), "user" | "assistant") || m.content.len() > MAX_CONTENT {
            return Err("A message is too long. Shorten it or start a new session.".into());
        }
        if m.images.len() > MAX_IMAGES || !m.images.iter().all(|i| valid_image_base64(i)) {
            return Err("Attach at most four PNG or JPEG images under 3 MB each.".into());
        }
        if !m.images.is_empty() && m.role != "user" {
            return Err("Only your messages can carry images.".into());
        }
        total += m.content.len();
    }
    if total > MAX_TOTAL {
        return Err("This session is too long to send. Summarise it or start a new one.".into());
    }
    if let Some(format) = format {
        if !(format.is_object() || format == "json") || format.to_string().len() > 8_000 {
            return Err("Invalid reply format.".into());
        }
    }
    Ok(())
}

/// What the learner can pick: `{groups: {provider: [model]}, ollama: [cloud model], default, chatgpt, claude}`.
/// Kept after the first look; `refresh` looks again.
#[tauri::command]
pub async fn learn_models(window: WebviewWindow, state: State<'_, Result<Assistant, String>>, learn: State<'_, LearnState>, refresh: bool) -> Result<Value, String> {
    main_window(&window)?;
    if !refresh {
        if let Some(known) = learn.models.lock().ok().and_then(|m| m.clone()) {
            return Ok(known);
        }
    }
    let state = state.inner().as_ref().map_err(Clone::clone)?;
    let keys = read_keys(&window);
    let client = learn.cloud.as_ref().map_err(Clone::clone)?;
    let listed = |provider: &'static str| {
        let key = keys.get(provider).and_then(Value::as_str).map(str::to_owned);
        async move {
            let (url, headers) = models_request(provider, &key?);
            let data = provider_send(client.get(url).timeout(Duration::from_secs(15)), provider, headers).await;
            // With a key but no list, the learner can still type a model id.
            Some(data.map(|d| chat_models(provider, &d)).unwrap_or_default())
        }
    };
    let (chatgpt, claude, ollama, openai, anthropic, gemini, openrouter) = tokio::join!(
        learn_cli::chatgpt_status(), learn_cli::claude_status(), ollama_models(&state.local),
        listed("openai"), listed("anthropic"), listed("gemini"), listed("openrouter"));
    let mut groups = Map::new();
    for (name, status) in [("chatgpt", &chatgpt), ("claude", &claude)] {
        if status["signedIn"] == true {
            groups.insert(name.into(), status["models"].clone());
        }
    }
    for (name, list) in [("openai", openai), ("anthropic", anthropic), ("gemini", gemini), ("openrouter", openrouter)] {
        if let Some(list) = list {
            groups.insert(name.into(), json!(list));
        }
    }
    let groups = Value::Object(groups);
    let ollama: Vec<String> = ollama.unwrap_or_default().into_iter().filter(|m| is_ollama_cloud(m)).collect();
    let found = json!({"default": default_model(&groups), "groups": groups, "ollama": ollama, "chatgpt": chatgpt, "claude": claude});
    if let Ok(mut known) = learn.models.lock() {
        *known = Some(found.clone());
    }
    Ok(found)
}

/// Opens an approved external page in the default browser.
#[tauri::command]
pub fn learn_open_link(window: WebviewWindow, link: String) -> Result<(), String> {
    use crate::assistant::wide;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    main_window(&window)?;
    let drive_url;
    let url = match link.as_str() {
        "gemini-key" => "https://aistudio.google.com/apikey",
        "ollama" => "https://ollama.com/",
        // Sign-in codes are sent from the website when it asks for the "I'm human" check.
        "send-code" => "https://workspace.bueteee.workers.dev/#send-code",
        "programming" => "https://workspace.bueteee.workers.dev",
        link if link.starts_with("drive-folder:") => {
            let id = &link["drive-folder:".len()..];
            if !(1..=128).contains(&id.len()) ||
                !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            {
                return Err("Invalid Drive folder.".into());
            }
            drive_url = format!("https://drive.google.com/drive/folders/{id}");
            drive_url.as_str()
        }
        _ => return Err("Unknown link.".into()),
    };
    let operation = wide("open");
    let target = wide(url);
    let result = unsafe {
        ShellExecuteW(std::ptr::null_mut(), operation.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), 1)
    } as isize;
    if result <= 32 {
        return Err("Windows could not open your browser. Go to ".to_string() + url + " yourself.");
    }
    Ok(())
}

/// Installs a plan program ("install") or opens its own sign-in window ("signin") for ChatGPT
/// or Claude. The sign-in stays with that program; nothing about it reaches the planner.
#[tauri::command]
pub async fn learn_cli_setup(window: WebviewWindow, learn: State<'_, LearnState>, provider: String, action: String) -> Result<(), String> {
    main_window(&window)?;
    if !CLI_PROVIDERS.contains(&provider.as_str()) {
        return Err("Unknown program.".into());
    }
    let result = match action.as_str() {
        "install" => learn_cli::install(&provider).await,
        "signin" => learn_cli::sign_in(&provider),
        _ => Err("Unknown action.".into()),
    };
    if let Ok(mut known) = learn.models.lock() {
        *known = None;
    }
    result
}

/// Stops the running learn_chat call with this ticket; other sessions keep going.
#[tauri::command]
pub fn learn_cancel(window: WebviewWindow, learn: State<'_, LearnState>, ticket: u64) -> Result<(), String> {
    main_window(&window)?;
    learn.cancel.lock().map_err(|_| "Could not stop the model.".to_owned())?.insert(ticket);
    Ok(())
}

/// One chat call to a cloud model. `format`: "json" or a JSON schema for structured replies.
/// Returns the reply text. Dropping the request (Stop) closes the connection or ends the program.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn learn_chat(
    window: WebviewWindow,
    state: State<'_, Result<Assistant, String>>,
    learn: State<'_, LearnState>,
    system: String,
    messages: Vec<LearnMessage>,
    format: Option<Value>,
    model: Option<String>,
    effort: Option<String>,
    ticket: u64,
) -> Result<String, String> {
    main_window(&window)?;
    check_request(&system, &messages, &format)?;
    let model = model.filter(|m| !m.trim().is_empty()).ok_or(NO_MODEL)?;
    if !valid_model_name(&model) {
        return Err("Choose a model in Study settings.".into());
    }
    let (provider, name) = split_model(&model);
    let json_reply = format.is_some();
    if provider == "ollama" && !is_ollama_cloud(name) {
        return Err("The tutor uses cloud models only. Choose one in Study settings.".into());
    }
    let effort = effort.filter(|e| matches!(e.as_str(), "low" | "medium" | "high")).unwrap_or_else(|| "low".into());
    let request: std::pin::Pin<Box<dyn std::future::Future<Output = Result<String, String>> + Send>> = if CLI_PROVIDERS.contains(&provider) {
        Box::pin(learn_cli::ask(provider.to_owned(), name.to_owned(), effort, system, messages, ticket))
    } else if provider == "ollama" {
        let state = state.inner().as_ref().map_err(Clone::clone)?;
        let mut input = vec![json!({ "role": "system", "content": system })];
        for m in &messages {
            let mut entry = json!({ "role": m.role, "content": m.content });
            if !m.images.is_empty() {
                entry["images"] = json!(m.images);
            }
            input.push(entry);
        }
        let mut body = json!({
            "model": name,
            "messages": input,
            "stream": false,
            "think": false,
            "options": {"num_ctx": 16384, "num_predict": REPLY_TOKENS}
        });
        if let Some(format) = format {
            body["format"] = format;
        }
        let send = state.local.post(format!("{OLLAMA}/api/chat")).timeout(Duration::from_secs(300)).json(&body).send();
        Box::pin(async move {
            let data = response_json(send.await).await?;
            let text = data["message"]["content"].as_str().unwrap_or("").trim().to_owned();
            if text.is_empty() && data["done_reason"] == "length" {
                return Err("The model ran out of room before it answered. Retry, or pick another model.".into());
            }
            Ok(text)
        })
    } else {
        let key = read_keys(&window).get(provider).and_then(Value::as_str).map(str::to_owned)
            .ok_or_else(|| format!("Add your {provider} key in Study settings first."))?;
        let client = learn.cloud.as_ref().map_err(Clone::clone)?.clone();
        let (url, headers, body) = provider_request(provider, name, &key, &system, &messages, json_reply, if provider == "openrouter" { 8_000 } else { REPLY_TOKENS });
        let provider = provider.to_owned();
        Box::pin(async move {
            let data = provider_call(&client, &provider, url, headers, body).await?;
            let text = provider_text(&provider, &data);
            if data["stop_reason"] == "refusal" {
                return Err("The model declined to answer this. Rephrase it, or pick another model.".into());
            }
            if text.is_empty() && (data["stop_reason"] == "max_tokens" || data["choices"][0]["finish_reason"] == "length") {
                return Err("The model ran out of room before it answered. Retry, or pick another model.".into());
            }
            Ok(text)
        })
    };
    let mut request = request;
    let text = loop {
        if learn.cancel.lock().is_ok_and(|mut stopped| stopped.remove(&ticket)) {
            return Err("Stopped.".into());
        }
        if let Ok(result) = tokio::time::timeout(Duration::from_millis(200), &mut request).await {
            break result?;
        }
    };
    if text.is_empty() {
        return Err("The model returned no text. Try again.".into());
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(role: &str, content: &str) -> LearnMessage {
        LearnMessage { role: role.into(), content: content.into(), images: vec![] }
    }

    #[test]
    fn requests_must_end_with_the_learner_and_stay_small() {
        assert!(check_request("sys", &[msg("user", "hi")], &None).is_ok());
        assert!(check_request("sys", &[msg("assistant", "hi")], &None).is_err());
        assert!(check_request("", &[msg("user", "hi")], &None).is_err());
        assert!(check_request("sys", &[msg("system", "x"), msg("user", "hi")], &None).is_err());
        assert!(check_request("sys", &[msg("user", &"x".repeat(MAX_CONTENT + 1))], &None).is_err());
        assert!(check_request("sys", &[msg("user", &"é".repeat(72_000))], &None).is_ok());
        assert!(check_request("sys", &[msg("user", "hi")], &Some(json!(42))).is_err());
        assert!(check_request("sys", &[msg("user", "hi")], &Some(json!({"type": "object"}))).is_ok());
    }

    #[test]
    fn reply_schemas_keep_their_field_order() {
        let schema: Value = serde_json::from_str(r#"{"prompt":1,"explanation":2,"answer":3}"#).unwrap();
        assert_eq!(json!({"format": schema}).to_string(), r#"{"format":{"prompt":1,"explanation":2,"answer":3}}"#);
    }

    #[test]
    fn images_and_model_names_are_checked() {
        assert!(valid_image_base64("iVBORw0KGgoA"));
        assert!(valid_image_base64("/9j/4AAQ"));
        assert!(!valid_image_base64("R0lGODlh"));
        assert!(valid_model_name("qwen3.5:9b"));
        assert!(valid_model_name("library/llava:7b-v1.6"));
        assert!(!valid_model_name("a b"));
        assert!(!valid_model_name(""));
        assert_eq!(split_model("openai:gpt-5.1"), ("openai", "gpt-5.1"));
        assert_eq!(split_model("openrouter:anthropic/claude-x"), ("openrouter", "anthropic/claude-x"));
        assert_eq!(split_model("gpt-oss:120b-cloud"), ("ollama", "gpt-oss:120b-cloud"));
        assert_eq!(split_model("chatgpt:gpt-6.2-sol"), ("chatgpt", "gpt-6.2-sol"));
        assert_eq!(split_model("claude:opus"), ("claude", "opus"));
        assert!(is_ollama_cloud("gpt-oss:120b-cloud") && is_ollama_cloud("glm-5.3:cloud") && !is_ollama_cloud("qwen3.5:9b"));
    }

    #[test]
    fn model_lists_keep_chat_models_and_the_default_is_a_cloud_model() {
        let openai = json!({"data": [{"id": "gpt-5", "created": 1}, {"id": "gpt-6", "created": 2}, {"id": "gpt-audio", "created": 3}, {"id": "whisper-1", "created": 4}]});
        assert_eq!(chat_models("openai", &openai), ["gpt-6", "gpt-5"]);
        let gemini = json!({"models": [{"name": "models/gemini-x", "supportedGenerationMethods": ["generateContent"]}, {"name": "models/gemini-embedding", "supportedGenerationMethods": ["embedContent"]}]});
        assert_eq!(chat_models("gemini", &gemini), ["gemini-x"]);
        assert_eq!(chat_models("anthropic", &json!({"data": [{"id": "claude-b"}, {"id": "claude-a"}]})), ["claude-b", "claude-a"]);
        assert_eq!(default_model(&json!({"claude": ["opus"], "openai": ["gpt-6"]})).as_deref(), Some("claude:opus"));
        assert_eq!(default_model(&json!({"openai": []})), None);
    }

    #[test]
    fn provider_bodies_carry_system_images_and_reply_text() {
        let msgs = vec![LearnMessage { role: "user".into(), content: "hi".into(), images: vec!["iVBORw0KGgoA".into()] }];
        let (url, headers, body) = provider_request("anthropic", "claude-x", "k", "sys", &msgs, true, 100);
        assert!(url.ends_with("/v1/messages") && headers[0].0 == "x-api-key");
        assert_eq!(body["system"], "sys");
        assert_eq!(body["messages"][0]["content"][0]["source"]["media_type"], "image/png");
        let (_, _, body) = provider_request("openai", "gpt", "k", "sys", &msgs, true, 100);
        assert_eq!(body["messages"][0]["role"], "system");
        assert_eq!(body["response_format"]["type"], "json_object");
        assert!(body["messages"][1]["content"][1]["image_url"]["url"].as_str().unwrap().starts_with("data:image/png;base64,"));
        let (url, _, body) = provider_request("gemini", "gemini-x", "k", "sys", &msgs, true, 100);
        assert!(url.contains("gemini-x:generateContent"));
        assert_eq!(body["generationConfig"]["responseMimeType"], "application/json");
        let (_, _, body) = provider_request("openrouter", "a/b", "k", "sys", &msgs, false, 100);
        assert_eq!(body["max_tokens"], 100);
        assert_eq!(provider_text("anthropic", &json!({"content": [{"type": "text", "text": " ok "}]})), "ok");
        assert_eq!(provider_text("gemini", &json!({"candidates": [{"content": {"parts": [{"text": "a"}, {"text": "b"}]}}]})), "ab");
        assert_eq!(provider_text("openai", &json!({"choices": [{"message": {"content": "x"}}]})), "x");
    }

    #[test]
    fn provider_errors_never_show_a_key() {
        let key = "sk-proj-abcDEF1234567890abcDEF1234567890";
        let said = format!("Incorrect API key provided: {key}. You can find your key at platform.openai.com.");
        let shown = scrub(&said, &[key]);
        assert!(!shown.contains("abcDEF1234"), "{shown}");
        assert!(shown.starts_with("Incorrect API key provided: [hidden]"));
        assert!(!scrub("Invalid key AIzaSyA1234567890abcdefghijklmnopqrstu", &[]).contains("AIzaSy"));
        assert!(!scrub("token ya29.a0AfH6SMBx", &[]).contains("ya29"));
        assert_eq!(scrub("The model gemini-3.8-flash is overloaded.", &[]), "The model gemini-3.8-flash is overloaded.");
    }
}
