//! Fixed-origin transport for the same account API used by the planner website.
use reqwest::{redirect::Policy, Client, Method};
use serde_json::{json, Value};
use std::{sync::OnceLock, time::Duration};

const ACCOUNT_API: &str = "https://planner.bueteee.workers.dev/api";
const MAX_JSON: usize = 8 * 1024 * 1024 + 4096;
static CLIENT: OnceLock<Result<Client, reqwest::Error>> = OnceLock::new();

#[tauri::command]
pub async fn planner_account_request(
    method: String,
    path: String,
    body: Option<Value>,
    token: Option<String>,
) -> Result<Value, String> {
    let verb = match (method.as_str(), path.as_str()) {
        ("POST", "/auth/start" | "/auth/verify" | "/auth/logout" | "/auth/logout-all") => Method::POST,
        ("GET", "/me" | "/vault") => Method::GET,
        ("PUT", "/vault") => Method::PUT,
        ("DELETE", "/vault" | "/account") => Method::DELETE,
        _ => return Err("Unsupported planner account operation.".into()),
    };
    if token.as_ref().is_some_and(|token| {
        !(20..=100).contains(&token.len()) ||
            !token.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    }) {
        return Err("Invalid planner session.".into());
    }

    let client = CLIENT.get_or_init(|| {
        crate::install_tls_provider();
        Client::builder().redirect(Policy::none())
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(35))
            .build()
    }).as_ref().map_err(|_| "Could not initialize planner account sync.")?;
    let mut request = client.request(verb.clone(), format!("{ACCOUNT_API}{path}"))
        .header("accept", "application/json");
    if let Some(token) = token { request = request.bearer_auth(token); }
    if let Some(body) = body {
        if verb != Method::POST && verb != Method::PUT {
            return Err("This account operation does not accept a request body.".into());
        }
        let body = serde_json::to_vec(&body).map_err(|_| "Invalid planner sync data.")?;
        if body.len() > MAX_JSON { return Err("The planner sync request is too large.".into()); }
        request = request.header("content-type", "application/json").body(body);
    }
    let mut response = request.send().await.map_err(|_| "Could not reach planner account sync.")?;
    let status = response.status().as_u16();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Could not read the sync reply.")? {
        if bytes.len() + chunk.len() > MAX_JSON { return Err("The planner sync reply is too large.".into()); }
        bytes.extend_from_slice(&chunk);
    }
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| "Account sync returned an unreadable reply.")?;
    Ok(json!({ "status": status, "data": data }))
}
