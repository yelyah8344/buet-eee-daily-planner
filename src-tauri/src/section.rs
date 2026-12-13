//! Section updates: reads the CR posts for the student's section from the feed Worker
//! (server/section-feed). Only this module talks to the feed; the page never does.
use reqwest::{Client, StatusCode};
use serde_json::Value;
use std::time::Duration;

/// The deployed Worker's address (see server/section-feed/admin.mjs). Empty = not set up yet.
pub const FEED_URL: &str = "https://buet-section-feed.bueteee.workers.dev";

/// Join codes are 8 letters/digits, shown in groups of 4 with dashes.
pub(crate) fn clean_join_code(code: &str) -> Option<String> {
    let code: String = code.chars().filter(|c| !c.is_whitespace() && *c != '-').collect::<String>().to_ascii_uppercase();
    (code.len() >= 6 && code.len() <= 32 && code.chars().all(|c| c.is_ascii_alphanumeric())).then_some(code)
}

#[tauri::command]
pub async fn section_fetch(join_code: String) -> Result<Value, String> {
    if !FEED_URL.starts_with("https://") {
        return Err("Section updates aren't switched on in this version yet.".into());
    }
    let code = clean_join_code(&join_code).ok_or("That join code doesn't look right. Check it with your CR.")?;
    crate::install_tls_provider();
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|_| "The planner couldn't start its network client.")?;
    let response = client
        .get(format!("{FEED_URL}/v1/feed"))
        .header("x-section-code", code)
        .send()
        .await
        .map_err(|_| "Couldn't reach section updates. Check your internet connection.")?;
    let status = response.status();
    let body: Value = response.json().await.map_err(|_| "Section updates sent a reply the planner couldn't read.")?;
    match status {
        s if s.is_success() => Ok(body),
        StatusCode::UNAUTHORIZED => Err("That join code no longer works. Ask your CR for the current one.".into()),
        _ => Err(body["error"].as_str().unwrap_or("Section updates are unavailable right now.").to_owned()),
    }
}

/// A CR shares the section's class routine (from the routine scan). The CR code is used for
/// this one request and never stored. The Worker checks the entries; this only caps the size.
#[tauri::command]
pub async fn section_share_routine(cr_code: String, term: String, entries: Value) -> Result<Value, String> {
    if !FEED_URL.starts_with("https://") {
        return Err("Section updates aren't switched on in this version yet.".into());
    }
    let code = clean_join_code(&cr_code).ok_or("That CR code doesn't look right.")?;
    let body = serde_json::json!({ "term": term, "entries": entries });
    if body.to_string().len() > 60_000 {
        return Err("This routine is too large to share.".into());
    }
    crate::install_tls_provider();
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| "The planner couldn't start its network client.")?;
    let response = client
        .put(format!("{FEED_URL}/v1/routine"))
        .header("x-cr-code", code)
        .json(&body)
        .send()
        .await
        .map_err(|_| "Couldn't reach section updates. Check your internet connection.")?;
    let status = response.status();
    let reply: Value = response.json().await.map_err(|_| "Section updates sent a reply the planner couldn't read.")?;
    match status {
        s if s.is_success() => Ok(reply),
        StatusCode::UNAUTHORIZED => Err("That CR code isn't valid for sharing.".into()),
        _ => Err(reply["error"].as_str().unwrap_or("Section updates are unavailable right now.").to_owned()),
    }
}

#[cfg(test)]
mod tests {
    use super::clean_join_code;

    #[test]
    fn join_codes_are_normalised_and_checked() {
        assert_eq!(clean_join_code(" abcd-ef23 ").as_deref(), Some("ABCDEF23"));
        assert_eq!(clean_join_code("abc"), None);
        assert_eq!(clean_join_code("ABCD-EF2?"), None);
        assert_eq!(clean_join_code("ABCD\r\nX-Evil: 1"), None);
    }
}
