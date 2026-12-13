// Study tutor through the learner's own subscriptions: ChatGPT via the installed Codex CLI
// ("chatgpt:gpt-…") and Claude via the installed Claude Code CLI ("claude:opus").
// Each program does its own sign-in; the planner never reads or stores those credentials. One hidden
// process per reply, in an empty temporary folder, with tools, MCP servers and hooks switched off.
use crate::learn::LearnMessage;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const CALL_TIMEOUT: Duration = Duration::from_secs(300);
const CLAUDE_MODELS: [&str; 4] = ["opus", "sonnet", "haiku", "fable"];
// Codex is a coding agent; a tutor needs none of these.
const CODEX_OFF: [&str; 15] = [
    "shell_tool", "unified_exec", "code_mode_host", "apps", "plugins", "hooks", "multi_agent", "image_generation", "goals",
    "memories", "browser_use", "computer_use", "in_app_browser", "view_image", "tool_suggest",
];

/// An installed command-line program, from PATH or its usual install folders. Only a real .exe.
fn find_exe(name: &str, usual: &[(&str, &str)]) -> Option<PathBuf> {
    let on_path = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).map(|d| d.join(name)).collect::<Vec<_>>()).unwrap_or_default();
    let usual = usual.iter().filter_map(|(var, rest)| Some(PathBuf::from(std::env::var_os(var)?).join(rest)));
    on_path.into_iter().chain(usual).find(|p| p.is_absolute() && p.is_file())
}

fn codex_exe() -> Option<PathBuf> {
    find_exe("codex.exe", &[("LOCALAPPDATA", r"Programs\OpenAI\Codex\bin\codex.exe"), ("LOCALAPPDATA", r"Microsoft\WinGet\Links\codex.exe")])
}

fn claude_exe() -> Option<PathBuf> {
    find_exe("claude.exe", &[
        ("USERPROFILE", r".local\bin\claude.exe"),
        ("LOCALAPPDATA", r"Microsoft\WinGet\Links\claude.exe"),
        ("APPDATA", r"npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe"),
    ])
}

// API keys a learner may have set system-wide. The programs must use their own plan sign-in, and
// a key must never reach a model's context or its logs through the environment.
const KEY_VARS: [&str; 9] = [
    "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "GEMINI_API_KEY", "GOOGLE_API_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS", "OPENROUTER_API_KEY", "CODEX_API_KEY", "GITHUB_TOKEN",
];

fn hidden(exe: &Path) -> Command {
    let mut cmd = Command::new(exe);
    for var in KEY_VARS {
        cmd.env_remove(var);
    }
    cmd.creation_flags(CREATE_NO_WINDOW).kill_on_drop(true).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    cmd
}

async fn quick(exe: &Path, args: &[&str]) -> Option<(bool, String)> {
    let out = tokio::time::timeout(Duration::from_secs(15), hidden(exe).args(args).output()).await.ok()?.ok()?;
    Some((out.status.success(), String::from_utf8_lossy(&out.stdout).into_owned()))
}

/// Models the Codex catalog shows to the learner, in its own order.
fn codex_models(catalog: &str) -> Vec<String> {
    let data: Value = serde_json::from_str(catalog).unwrap_or(Value::Null);
    let mut models: Vec<(i64, String)> = data["models"].as_array().into_iter().flatten()
        .filter(|m| m["visibility"] == "list")
        .filter_map(|m| Some((m["priority"].as_i64().unwrap_or(i64::MAX), m["slug"].as_str()?.to_owned())))
        .collect();
    models.sort_by_key(|m| m.0);
    models.into_iter().map(|m| m.1).collect()
}

/// `{installed, signedIn, models}` for ChatGPT.
pub async fn chatgpt_status() -> Value {
    let Some(exe) = codex_exe() else { return json!({"installed": false, "signedIn": false, "models": []}) };
    let signed_in = quick(&exe, &["login", "status"]).await.is_some_and(|r| r.0);
    let models = if signed_in { quick(&exe, &["debug", "models"]).await.map(|r| codex_models(&r.1)).unwrap_or_default() } else { vec![] };
    json!({"installed": true, "signedIn": signed_in, "models": models})
}

/// `{installed, signedIn, models}` for Claude. The names are aliases for the newest version of each model.
pub async fn claude_status() -> Value {
    let Some(exe) = claude_exe() else { return json!({"installed": false, "signedIn": false, "models": []}) };
    let signed_in = quick(&exe, &["auth", "status"]).await
        .and_then(|r| serde_json::from_str::<Value>(&r.1).ok())
        .is_some_and(|v| v["loggedIn"] == true);
    json!({"installed": true, "signedIn": signed_in, "models": if signed_in { CLAUDE_MODELS.to_vec() } else { vec![] }})
}

// Setup from Study settings, so a learner never has to open a terminal: the program's own installer
// (winget, from the vendor's package) and the program's own sign-in, each in a visible window where
// the learner can watch it. The planner never sees or stores the sign-in; it stays with the program.
const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

/// (winget package id, product name) for each plan program.
fn package(provider: &str) -> Option<(&'static str, &'static str)> {
    match provider {
        "chatgpt" => Some(("OpenAI.Codex", "Codex (ChatGPT)")),
        "claude" => Some(("Anthropic.ClaudeCode", "Claude Code")),
        _ => None,
    }
}

fn exe_for(provider: &str) -> Option<PathBuf> {
    match provider {
        "chatgpt" => codex_exe(),
        "claude" => claude_exe(),
        _ => None,
    }
}

/// The program's own sign-in command.
fn signin_args(provider: &str) -> &'static [&'static str] {
    match provider {
        "chatgpt" => &["login"],
        _ => &["auth", "login"],
    }
}

fn console(exe: &Path) -> Command {
    let mut cmd = Command::new(exe);
    for var in KEY_VARS {
        cmd.env_remove(var);
    }
    cmd.creation_flags(CREATE_NEW_CONSOLE).stdin(Stdio::null());
    cmd
}

/// Installs one plan program with winget, in a window the learner can watch. Returns when it ends.
pub async fn install(provider: &str) -> Result<(), String> {
    let (id, name) = package(provider).ok_or("Unknown program.")?;
    if exe_for(provider).is_some() {
        return Ok(());
    }
    let winget = find_exe("winget.exe", &[("LOCALAPPDATA", r"Microsoft\WindowsApps\winget.exe")])
        .ok_or("Windows Package Manager (winget) is missing. Install App Installer from the Microsoft Store, then try again.")?;
    let status = console(&winget)
        .args(["install", "--id", id, "--exact", "--source", "winget", "--accept-source-agreements", "--accept-package-agreements", "--disable-interactivity"])
        .status().await.map_err(|_| format!("Windows could not start the {name} installer."))?;
    if exe_for(provider).is_some() {
        Ok(())
    } else if status.success() {
        Err(format!("{name} was installed but the planner cannot find it yet. Restart the planner, then press Check again."))
    } else {
        Err(format!("Installing {name} did not finish. Check the internet connection and try again."))
    }
}

/// Opens the program's own sign-in in a new window. Returns once the window is open.
pub fn sign_in(provider: &str) -> Result<(), String> {
    let (_, name) = package(provider).ok_or("Unknown program.")?;
    let exe = exe_for(provider).ok_or(format!("{name} is not installed yet. Press Install first."))?;
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    console(&exe).args(signin_args(provider)).current_dir(home).spawn()
        .map(|_| ()).map_err(|_| format!("Windows could not start {name}."))
}

/// Temporary folder for one call, removed when the call ends or is stopped.
struct WorkDir(PathBuf);
impl WorkDir {
    fn new(ticket: u64) -> Result<Self, String> {
        let dir = std::env::temp_dir().join(format!("bsd-tutor-{}-{ticket}", std::process::id()));
        fs::create_dir_all(&dir).map_err(|_| "Could not prepare the question for the model.".to_owned())?;
        Ok(Self(dir))
    }
}
impl Drop for WorkDir {
    fn drop(&mut self) {
        let dir = self.0.clone();
        // A stopped program can hold the folder for a moment.
        std::thread::spawn(move || for _ in 0..10 {
            if fs::remove_dir_all(&dir).is_ok() || !dir.exists() { break; }
            std::thread::sleep(Duration::from_millis(300));
        });
    }
}

/// The conversation as one labelled text; these programs take a single prompt per run.
fn transcript(messages: &[LearnMessage]) -> String {
    if let [only] = messages {
        return only.content.clone();
    }
    let mut text = String::from("The conversation so far. Reply to the last learner message as the tutor.\n");
    let mut image = 0;
    for m in messages {
        text.push_str(if m.role == "assistant" { "\n<tutor>\n" } else { "\n<learner>\n" });
        for _ in &m.images {
            image += 1;
            text.push_str(&format!("[attached image {image}]\n"));
        }
        text.push_str(&m.content);
        text.push_str(if m.role == "assistant" { "\n</tutor>\n" } else { "\n</learner>\n" });
    }
    text
}

fn decode_base64(data: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(data.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0);
    for b in data.bytes() {
        let v = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => break,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    out
}

fn codex_args(dir: &Path, model: &str, effort: &str, images: &[PathBuf]) -> Vec<String> {
    let mut args: Vec<String> = ["exec", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "--color", "never", "--json", "-s", "read-only"]
        .map(str::to_owned).to_vec();
    args.extend(images.iter().map(|p| format!("--image={}", p.display())));
    args.extend(["-C".into(), dir.join("empty").display().to_string(), "-m".into(), model.into()]);
    // JSON string escapes are valid in TOML basic strings.
    let instructions = json!(dir.join("system.txt").display().to_string());
    let mut config = vec![
        format!("model_reasoning_effort=\"{effort}\""),
        "approval_policy=\"never\"".into(),
        "web_search=\"disabled\"".into(),
        "project_doc_max_bytes=0".into(),
        format!("model_instructions_file={instructions}"),
    ];
    config.extend(CODEX_OFF.iter().map(|f| format!("features.{f}=false")));
    for c in config {
        args.extend(["-c".into(), c]);
    }
    args.push("-".into());
    args
}

fn claude_args(dir: &Path, model: &str, effort: &str) -> Vec<String> {
    let system = dir.join("system.txt").display().to_string();
    ["-p", "--safe-mode", "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config", "--tools", "",
        "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--model", model, "--effort", effort, "--system-prompt-file", &system]
        .map(str::to_owned).to_vec()
}

fn claude_input(messages: &[LearnMessage]) -> String {
    let mut content: Vec<Value> = messages.iter().flat_map(|m| &m.images)
        .map(|i| json!({"type": "image", "source": {"type": "base64", "media_type": crate::learn::mime_of(i), "data": i}})).collect();
    content.push(json!({"type": "text", "text": transcript(messages)}));
    json!({"type": "user", "message": {"role": "user", "content": content}}).to_string() + "\n"
}

fn events(out: &str) -> impl DoubleEndedIterator<Item = Value> + '_ {
    out.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok())
}

/// Codex wraps the API's JSON error in its message; show only the sentence.
fn plain_error(text: &str) -> String {
    let inner = serde_json::from_str::<Value>(text).ok();
    let text = inner.as_ref().and_then(|v| v["error"]["message"].as_str().or(v["message"].as_str()).or(v["detail"].as_str())).unwrap_or(text);
    text.trim().chars().take(300).collect()
}

fn codex_reply(out: &str) -> Result<String, String> {
    let last = events(out).filter(|e| e["type"] == "item.completed" && e["item"]["type"] == "agent_message").last();
    let failed = events(out).rev().find_map(|e| match e["type"].as_str() {
        Some("turn.failed") => e["error"]["message"].as_str().map(str::to_owned),
        Some("error") => e["message"].as_str().map(str::to_owned),
        _ => None,
    });
    let done = events(out).any(|e| e["type"] == "turn.completed");
    match (last.as_ref().and_then(|e| e["item"]["text"].as_str()), failed) {
        (Some(text), _) if done && !text.trim().is_empty() => Ok(text.trim().to_owned()),
        (_, Some(error)) => Err(format!("ChatGPT: {}", plain_error(&error))),
        _ => Err("ChatGPT did not answer. Check the connection in Study settings and retry.".into()),
    }
}

fn claude_reply(out: &str) -> Result<String, String> {
    let Some(end) = events(out).rev().find(|e| e["type"] == "result") else {
        return Err("Claude did not answer. Check the connection in Study settings and retry.".into());
    };
    let text = end["result"].as_str().unwrap_or("").trim();
    if end["is_error"] == true || text.is_empty() {
        if text.contains("/login") {
            return Err("Claude Code is not signed in. Open a terminal, run claude, sign in, then retry.".into());
        }
        return Err(if text.is_empty() { "Claude did not answer. Please retry.".into() } else { format!("Claude: {}", plain_error(text)) });
    }
    Ok(text.to_owned())
}

/// One reply. Dropping the future (Stop) ends the program.
pub async fn ask(provider: String, model: String, effort: String, system: String, messages: Vec<LearnMessage>, ticket: u64) -> Result<String, String> {
    let (_, program) = package(&provider).ok_or("Unknown program.")?;
    let name = if provider == "chatgpt" { "ChatGPT" } else { "Claude" };
    let exe = exe_for(&provider).ok_or_else(|| format!("{program} is not installed. See Connections in Study settings."))?;
    let work = WorkDir::new(ticket)?;
    let dir = &work.0;
    let failed = |_| "Could not prepare the question for the model.".to_owned();
    fs::create_dir_all(dir.join("empty")).map_err(failed)?;
    let (args, input) = match provider.as_str() {
        "chatgpt" => {
            fs::write(dir.join("system.txt"), &system).map_err(failed)?;
            let mut images = Vec::new();
            for (n, data) in messages.iter().flat_map(|m| &m.images).enumerate() {
                let path = dir.join(format!("image{}.{}", n + 1, if data.starts_with("/9j/") { "jpg" } else { "png" }));
                fs::write(&path, decode_base64(data)).map_err(failed)?;
                images.push(path);
            }
            (codex_args(dir, &model, &effort, &images), transcript(&messages))
        }
        _ => {
            fs::write(dir.join("system.txt"), &system).map_err(failed)?;
            (claude_args(dir, &model, &effort), claude_input(&messages))
        }
    };
    let mut child = hidden(&exe).args(&args).current_dir(dir.join("empty")).stdin(Stdio::piped()).spawn()
        .map_err(|_| format!("Windows could not start the {name} program."))?;
    let mut stdin = child.stdin.take().ok_or("Could not send the question to the model.")?;
    // Written alongside reading, so a full pipe cannot block both sides.
    let write = async move {
        let _ = stdin.write_all(input.as_bytes()).await;
        let _ = stdin.shutdown().await;
    };
    let (_, out) = tokio::time::timeout(CALL_TIMEOUT, async { tokio::join!(write, child.wait_with_output()) }).await
        .map_err(|_| format!("{name} timed out. Please retry."))?;
    let out = String::from_utf8_lossy(&out.map_err(|_| format!("The {name} reply was interrupted."))?.stdout).into_owned();
    match provider.as_str() {
        "chatgpt" => codex_reply(&out),
        _ => claude_reply(&out),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(role: &str, content: &str, images: &[&str]) -> LearnMessage {
        LearnMessage { role: role.into(), content: content.into(), images: images.iter().map(|i| i.to_string()).collect() }
    }

    #[test]
    fn programs_run_without_tools_and_read_the_prompt_from_stdin() {
        let args = codex_args(Path::new(r"C:\t\it's"), "gpt-x", "low", &[PathBuf::from(r"C:\t\image1.png")]);
        assert_eq!(args.last().unwrap(), "-");
        for want in ["--ephemeral", "--ignore-user-config", "read-only", "features.shell_tool=false", "features.code_mode_host=false", r"--image=C:\t\image1.png"] {
            assert!(args.iter().any(|a| a == want), "{want}");
        }
        assert!(args.contains(&r#"model_instructions_file="C:\\t\\it's\\system.txt""#.to_owned()));
        let args = claude_args(Path::new(r"C:\t"), "opus", "low");
        let tools = args.iter().position(|a| a == "--tools").unwrap();
        assert_eq!(args[tools + 1], "");
        assert!(args.contains(&"--safe-mode".to_owned()) && args.contains(&"--no-session-persistence".to_owned()));
    }

    #[test]
    fn conversations_keep_roles_and_images() {
        assert_eq!(transcript(&[msg("user", "hi", &[])]), "hi");
        let talk = [msg("user", "look", &["iVBORw0KGgoA"]), msg("assistant", "ok", &[]), msg("user", "next", &[])];
        let text = transcript(&talk);
        assert!(text.contains("<learner>\n[attached image 1]\nlook\n</learner>") && text.contains("<tutor>\nok\n</tutor>"));
        let sent: Value = serde_json::from_str(claude_input(&talk).trim()).unwrap();
        assert_eq!(sent["message"]["content"][0]["source"]["media_type"], "image/png");
        assert_eq!(decode_base64("aGk="), b"hi");
        assert_eq!(decode_base64("iVBORw0KGgoA")[..4], [0x89, b'P', b'N', b'G']);
    }

    #[test]
    fn replies_and_errors_are_read_from_the_event_streams() {
        let ok = "noise\n{\"type\":\"item.completed\",\"item\":{\"type\":\"error\",\"message\":\"Code Mode\"}}\n{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"text\":\"{}\"}}\n{\"type\":\"turn.completed\"}";
        assert_eq!(codex_reply(ok).unwrap(), "{}");
        let bad = r#"{"type":"turn.failed","error":{"message":"{\"error\":{\"message\":\"No such model\"}}"}}"#;
        assert_eq!(codex_reply(bad).unwrap_err(), "ChatGPT: No such model");
        assert!(codex_reply("").is_err());
        assert_eq!(claude_reply(r#"{"type":"result","is_error":false,"result":" hi "}"#).unwrap(), "hi");
        assert!(claude_reply(r#"{"type":"result","is_error":true,"result":"Not logged in · Please run /login"}"#).unwrap_err().contains("not signed in"));
        assert!(claude_reply("").is_err());
    }

    #[test]
    fn the_chatgpt_list_keeps_visible_models_in_order() {
        let list = r#"{"models":[{"slug":"b","visibility":"list","priority":2},{"slug":"h","visibility":"hide","priority":0},{"slug":"a","visibility":"list","priority":1}]}"#;
        assert_eq!(codex_models(list), ["a", "b"]);
    }

}
