//! Fixed-origin transport for the same account API used by the planner website.
use reqwest::{redirect::Policy, Client, Method};
use serde_json::{json, Value};
use std::{sync::OnceLock, time::Duration};

const ACCOUNT_API: &str = "https://workspace.bueteee.workers.dev/api";
const MAX_JSON: usize = 8 * 1024 * 1024 + 4096;
static CLIENT: OnceLock<Result<Client, reqwest::Error>> = OnceLock::new();

fn valid_token(token: &str) -> bool {
    (20..=100).contains(&token.len()) &&
        token.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn account_client() -> Result<&'static Client, String> {
    CLIENT.get_or_init(|| {
        crate::install_tls_provider();
        Client::builder().redirect(Policy::none())
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(35))
            .build()
    }).as_ref().map_err(|_| "Could not initialize planner account sync.".into())
}

#[tauri::command]
pub async fn planner_account_request(
    method: String,
    path: String,
    body: Option<Value>,
    token: Option<String>,
) -> Result<Value, String> {
    let verb = match (method.as_str(), path.as_str()) {
        ("POST", "/auth/start" | "/auth/verify" | "/auth/logout" | "/auth/logout-all") => Method::POST,
        ("GET", "/me" | "/vault" | "/config" | "/drive-folders" | "/lab-sheets" | "/books") => Method::GET,
        ("PUT", "/vault") => Method::PUT,
        ("DELETE", "/vault" | "/account") => Method::DELETE,
        _ => return Err("Unsupported planner account operation.".into()),
    };
    if token.as_deref().is_some_and(|token| !valid_token(token)) {
        return Err("Invalid planner session.".into());
    }

    let client = account_client()?;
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

#[tauri::command]
pub async fn planner_lab_sheet(file: String, token: String) -> Result<tauri::ipc::Response, String> {
    if !valid_token(&token) || file.len() > 256 || !file.starts_with("handbooks/lab-sheets/") {
        return Err("Invalid lab sheet request.".into());
    }
    let mut url = reqwest::Url::parse(&format!("{ACCOUNT_API}/lab-sheets/file")).expect("fixed lab sheet URL");
    url.query_pairs_mut().append_pair("file", &file);
    let mut response = account_client()?.get(url).bearer_auth(token).send().await
        .map_err(|_| "Could not reach the lab sheets service.")?;
    if !response.status().is_success() {
        return Err("Could not access this lab sheet. Check your BUET EEE sign-in.".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Could not read the lab sheet.")? {
        if bytes.len() + chunk.len() > 24 * 1024 * 1024 { return Err("The lab sheet is too large.".into()); }
        bytes.extend_from_slice(&chunk);
    }
    if !bytes.starts_with(b"%PDF-") { return Err("The lab sheet is unreadable.".into()); }
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub async fn planner_course_book(book_key: String, token: String) -> Result<tauri::ipc::Response, Value> {
    const MAX_BOOK: usize = 128 * 1024 * 1024;
    if !valid_token(&token) || book_key.is_empty() || book_key.len() > 1024 {
        return Err(json!({ "status": 400 }));
    }

    let mut url = reqwest::Url::parse(&format!("{ACCOUNT_API}/books/file")).expect("fixed book URL");
    url.query_pairs_mut().append_pair("key", &book_key);
    let unavailable = || json!({ "status": 502 });
    let mut response = account_client().map_err(|_| unavailable())?
        .get(url).bearer_auth(token).send().await.map_err(|_| unavailable())?;
    if !response.status().is_success() {
        return Err(json!({ "status": response.status().as_u16() }));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| unavailable())? {
        if bytes.len() + chunk.len() > MAX_BOOK { return Err(json!({ "status": 413 })); }
        bytes.extend_from_slice(&chunk);
    }
    if !bytes.starts_with(b"%PDF-") { return Err(unavailable()); }
    Ok(tauri::ipc::Response::new(bytes))
}

const SIGN_IN_WINDOW: &str = "account-challenge";
const SIGN_IN_PAGE: &str = "https://workspace.bueteee.workers.dev/desktop-sign-in";

fn is_sign_in_page(url: &reqwest::Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("workspace.bueteee.workers.dev")
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.path() == "/desktop-sign-in"
        && matches!(url.query(), None | Some("sent=1"))
}

#[tauri::command]
pub async fn planner_account_challenge(window: tauri::WebviewWindow, email: String) -> Result<(), String> {
    use tauri::Manager;
    let invalid_email = || "Use your BUET EEE email address.".to_owned();
    let local = email.strip_suffix("@eee.buet.ac.bd").ok_or_else(invalid_email)?;
    if !(1..=64).contains(&local.len()) || !local.bytes().all(|b|
        b.is_ascii_lowercase() || b.is_ascii_digit() || b"._%+-".contains(&b)) {
        return Err(invalid_email());
    }

    let mut url = reqwest::Url::parse(SIGN_IN_PAGE).expect("fixed sign-in page");
    url.query_pairs_mut().append_pair("email", &email);
    let fragment = url.query().expect("email parameter").to_owned();
    url.set_query(None);
    url.set_fragment(Some(&fragment));
    let failed = |_: tauri::Error| "Could not open the sign-in verification window.".to_owned();
    if let Some(challenge) = window.app_handle().get_webview_window(SIGN_IN_WINDOW) {
        if challenge.url().map_err(failed)? != url {
            challenge.navigate(url).map_err(failed)?;
        }
        return challenge.set_focus().map_err(failed);
    }

    tauri::WebviewWindowBuilder::new(window.app_handle(), SIGN_IN_WINDOW, tauri::WebviewUrl::External(url))
        .title("BUET EEE Workspace sign-in")
        .owner(&window).map_err(failed)?
        .inner_size(460.0, 480.0)
        .min_inner_size(340.0, 400.0)
        .skip_taskbar(true)
        .incognito(true)
        .on_navigation(is_sign_in_page)
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_page_load(|challenge, page| {
            if page.event() == tauri::webview::PageLoadEvent::Finished
                && is_sign_in_page(page.url()) && page.url().query() == Some("sent=1")
            {
                tauri::async_runtime::spawn(async move { let _ = challenge.close(); });
            }
        })
        .build().map_err(failed)?;
    Ok(())
}
