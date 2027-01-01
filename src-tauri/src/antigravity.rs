//! Google Antigravity as her brain. Google's terms allow a third-party interface around the
//! unmodified CLI, and custom agents; they forbid using its login anywhere
//! else (https://antigravity.google/terms, section 6). So this only ever runs `agy` itself and
//! never reads its credentials.

use std::{
    collections::VecDeque,
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
    time::Duration,
};

use futures_util::future::join;
use serde_json::{json, Value};
use tauri::ipc::Channel;
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::Mutex,
    time::timeout,
};

use crate::{
    brain::{Ask, Reply},
    settings::{self, Persona, HEARD},
};

const AGENT: &str = "miku";
/// She has no tools; should one turn up anyway, everything that needs a yes is refused.
const LOCKED: &str =
    r#"{"agentMode":"","toolPermission":"request-review","allowNonWorkspaceAccess":false}"#;
const GONE: &str = "Antigravity stopped answering. Ask me again?";

pub struct Session {
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
    complaints: Arc<Mutex<VecDeque<String>>>,
    agent: String,
    id: String,
    /// How many requests so far; the last one's id.
    asked: u64,
    /// Whether she looked something up for the latest answer.
    searched: bool,
    /// Nothing said yet, so it doesn't know the chat so far.
    fresh: bool,
}

/// One conversation stays open: starting `agy` for every message would cost seconds.
#[derive(Default)]
pub struct Antigravity(Mutex<Option<Session>>);

/// Its installer's folder first: a program started before the installation has the old PATH.
fn program() -> Option<PathBuf> {
    let local = std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("agy").join("bin"));
    let path = std::env::var_os("PATH").unwrap_or_default();
    local
        .into_iter()
        .chain(std::env::split_paths(&path))
        .map(|d| d.join("agy.exe"))
        .find(|f| f.is_file())
}

fn command(program: PathBuf) -> Command {
    let mut c = Command::new(program);
    c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    c.kill_on_drop(true);
    c
}

/// (installed, signed in)
pub async fn status() -> (bool, bool) {
    let Some(program) = program() else {
        return (false, false);
    };
    let mut c = command(program);
    c.args(["login", "--status"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let done = timeout(Duration::from_secs(15), c.status()).await;
    (true, matches!(done, Ok(Ok(s)) if s.success()))
}

/// Opens a visible window that installs the CLI if it's missing, then signs in.
pub fn set_up() {
    const CREATE_NEW_CONSOLE: u32 = 0x10;
    let script = "$agy = \"$env:LOCALAPPDATA\\agy\\bin\\agy.exe\"; \
        if (-not (Test-Path $agy) -and -not (Get-Command agy -ErrorAction SilentlyContinue)) { \
        Write-Host 'Installing Antigravity CLI from antigravity.google...'; \
        irm https://antigravity.google/cli/install.ps1 | iex }; \
        if (-not (Test-Path $agy)) { $agy = 'agy' }; \
        & $agy login --status; if ($LASTEXITCODE) { & $agy login }; \
        Write-Host 'Done. You can close this window and go back to Miku.'";
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NoExit", "-Command", script])
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn();
}

/// Her as an Antigravity custom agent, without its coding prompt and with no tool but the web search.
fn agent_file(p: &Persona) -> String {
    format!(
        "---\nname: {AGENT}\ndescription: A desktop companion who only chats.\ntools: [search_web]\n\
         excludeDefaultComponents: true\nmainAgent: true\nsubagent: false\nmodel: flash\n\
         commandExecutionPolicy: \"off\"\n---\n\n{}",
        p.script()
    )
}

/// The next thing of interest in a line of the Agent Client Protocol.
enum Event {
    Text(String),
    /// She uses a tool: the web search, as she has no other.
    Tool,
    /// It wants something from us: its id, and whether that is a permission.
    Wants(Value, bool),
    Done(u64, Result<Value, String>),
    Other,
}

fn event(line: &str) -> Event {
    let Ok(mut v) = serde_json::from_str::<Value>(line) else {
        return Event::Other;
    };
    if let Some(method) = v["method"].as_str() {
        if !v["id"].is_null() {
            return Event::Wants(v["id"].clone(), method == "session/request_permission");
        }
        let update = &v["params"]["update"];
        return match (
            update["sessionUpdate"].as_str(),
            update["content"]["text"].as_str(),
        ) {
            (Some("agent_message_chunk"), Some(text)) => Event::Text(text.into()),
            (Some("tool_call"), _) => Event::Tool,
            _ => Event::Other,
        };
    }
    let Some(id) = v["id"].as_u64() else {
        return Event::Other;
    };
    Event::Done(
        id,
        match v["error"]["message"].as_str() {
            Some(e) => Err(e.into()),
            None => Ok(v["result"].take()),
        },
    )
}

/// What went wrong, in words for the bubble.
fn trouble(raw: &str) -> String {
    let low = raw.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| low.contains(w));
    if has(&["quota", "rate limit", "resource_exhausted", "429"]) {
        return "I've used up your Antigravity limit for now. It refills in a few hours!".into();
    }
    if has(&["login", "sign in", "signed in", "authenticat", "credential"]) {
        return "Antigravity wants you to sign in. Use the button in my settings!".into();
    }
    let short: String = raw.trim().chars().take(160).collect();
    if short.is_empty() {
        GONE.into()
    } else {
        format!("Antigravity says: {short}")
    }
}

/// Whether `agy` finds her agent file. Its protocol for apps silently falls back to the coding agent, which may
/// write files; this way of starting it names the agent it loaded. Without input it ends before asking the model.
async fn is_her(program: &Path, home: &Path) -> bool {
    let mut c = command(program.into());
    c.current_dir(home)
        .args(["--agent", AGENT, "--input-format", "stream-json"])
        .args(["--output-format", "stream-json"])
        .stdin(Stdio::null());
    let Ok(Ok(out)) = timeout(Duration::from_secs(40), c.output()).await else {
        return false;
    };
    let Some((agent, id)) = loaded(&String::from_utf8_lossy(&out.stdout)) else {
        return false;
    };
    // It leaves an empty conversation behind.
    let _ = command(program.into())
        .args(["conversations", "clean", "--yes", &id])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|mut c| tauri::async_runtime::spawn(async move { c.wait().await }));
    agent == AGENT
}

/// The agent and the conversation id from its first message.
fn loaded(output: &str) -> Option<(String, String)> {
    let init = output
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .find(|v| v["event"] == "init")?;
    Some((
        init["init"]["agent"].as_str()?.into(),
        plain_id(&init["conversation_id"])?,
    ))
}

/// An id that is safe as an argument and as a folder name.
fn plain_id(v: &Value) -> Option<String> {
    let id = v.as_str()?;
    let plain = id.starts_with(|c: char| c.is_ascii_alphanumeric())
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    plain.then(|| id.into())
}

async fn start(agent: String) -> Result<Session, String> {
    let program = program().ok_or(
        "Antigravity's command line isn't installed yet. There's a button in my settings!",
    )?;
    let home = settings::file("antigravity").ok_or("I can't find your home folder.")?;
    let agents = home.join(".agents").join("agents");
    std::fs::create_dir_all(&agents)
        .and_then(|()| std::fs::write(agents.join(format!("{AGENT}.md")), &agent))
        .map_err(|e| format!("I couldn't write my Antigravity file: {e}"))?;
    let mut child = command(program.clone())
        .current_dir(&home)
        .args(["--settings", LOCKED, "acp", "--agent", AGENT])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Antigravity didn't start: {e}"))?;
    let complaints = Arc::new(Mutex::new(VecDeque::new()));
    let mut errors = BufReader::new(child.stderr.take().expect("piped")).lines();
    let kept = complaints.clone();
    tauri::async_runtime::spawn(async move {
        while let Ok(Some(line)) = errors.next_line().await {
            let mut kept = kept.lock().await;
            kept.push_back(line);
            if kept.len() > 5 {
                kept.pop_front();
            }
        }
    });
    let mut s = Session {
        stdin: child.stdin.take().expect("piped"),
        lines: BufReader::new(child.stdout.take().expect("piped")).lines(),
        child,
        complaints,
        agent,
        id: String::new(),
        asked: 0,
        searched: false,
        fresh: true,
    };
    let opened = async {
        let hello = json!({"protocolVersion": 1, "clientCapabilities": {}});
        request(&mut s, "initialize", hello, &mut |_| {}).await?;
        let new = json!({"cwd": home, "mcpServers": []});
        let made = request(&mut s, "session/new", new, &mut |_| {}).await?;
        s.id = plain_id(&made["sessionId"]).ok_or_else(|| GONE.to_string())?;
        // Chat needs quick answers. "default" asks before it does anything, and the answer here is always no.
        let low = json!({"sessionId": s.id, "configId": "thought_level", "value": "low"});
        request(&mut s, "session/set_config_option", low, &mut |_| {}).await?;
        let ask = json!({"sessionId": s.id, "modeId": "default"});
        request(&mut s, "session/set_mode", ask, &mut |_| {}).await?;
        Ok::<_, String>(s)
    };
    let (session, her) = join(opened, is_her(&program, &home)).await;
    let session = session?; // first, because it knows more about what went wrong
    if !her {
        return Err("Antigravity didn't load my personality, so I stopped it.".into());
    }
    Ok(session)
}

async fn write(s: &mut Session, message: Value) {
    // A broken pipe shows when reading.
    let _ = s.stdin.write_all(format!("{message}\n").as_bytes()).await;
    let _ = s.stdin.flush().await;
}

/// One question to `agy` and its answer. Whatever it asks for meanwhile is refused.
async fn request(
    s: &mut Session,
    method: &str,
    params: Value,
    on_text: &mut (dyn FnMut(String) + Send),
) -> Result<Value, String> {
    s.asked += 1;
    let id = s.asked;
    write(
        s,
        json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}),
    )
    .await;
    loop {
        match timeout(Duration::from_secs(90), s.lines.next_line()).await {
            Ok(Ok(Some(line))) => match event(&line) {
                Event::Text(t) => on_text(t),
                Event::Tool => s.searched = true,
                Event::Wants(what, true) => {
                    let no = json!({"outcome": {"outcome": "cancelled"}});
                    write(s, json!({"jsonrpc": "2.0", "id": what, "result": no})).await;
                }
                Event::Wants(what, false) => {
                    let no = json!({"code": -32601, "message": "not available"});
                    write(s, json!({"jsonrpc": "2.0", "id": what, "error": no})).await;
                }
                Event::Done(of, result) if of == id => return result.map_err(|e| trouble(&e)),
                _ => {}
            },
            Ok(_) => {
                tokio::time::sleep(Duration::from_millis(200)).await; // its last words
                let said: Vec<String> = s.complaints.lock().await.iter().cloned().collect();
                return Err(trouble(&said.join(" ")));
            }
            Err(_) => return Err(GONE.into()),
        }
    }
}

/// `agy` keeps every recording and picture it gets. Once answered, her own conversation's are deleted.
fn forget_recordings(id: &str) {
    if let Some(home) = std::env::home_dir() {
        let brain = home.join(".gemini").join("antigravity-cli").join("brain");
        let _ = std::fs::remove_dir_all(brain.join(id).join(".user_uploaded"));
    }
}

/// Makes sure her session runs: starting it takes seconds.
async fn ready(slot: &mut Option<Session>, persona: &Persona) -> Result<(), String> {
    let agent = agent_file(persona);
    if let Some(s) = slot.as_mut() {
        if s.agent == agent && matches!(s.child.try_wait(), Ok(None)) {
            return Ok(());
        }
    }
    *slot = None;
    *slot = Some(start(agent).await?);
    Ok(())
}

pub async fn wake(state: &Antigravity, persona: &Persona) -> Result<(), String> {
    ready(&mut *state.0.lock().await, persona).await
}

/// Only a new session is told what she remembers and what was said so far; an open one knows. `picture` is a PNG
/// in base64.
pub async fn chat(
    state: &Antigravity,
    persona: &Persona,
    ask: &Ask,
    picture: Option<&str>,
    on_text: &Channel<String>,
) -> Result<Reply, String> {
    let mut slot = state.0.lock().await; // one turn at a time, as its protocol wants
    ready(&mut slot, persona).await?;
    let s = slot.as_mut().expect("just made ready");
    let mut prompt = vec![];
    if std::mem::take(&mut s.fresh) {
        let mut start = ask.memory.clone();
        for (i, l) in ask.history.iter().enumerate() {
            let who = if l.role == "model" { "You" } else { "User" };
            start += if i == 0 { "\n\nOur chat so far:" } else { "" };
            start += &format!("\n{who}: {}", l.text);
        }
        prompt.push(json!({"type": "text", "text": format!("({start})")}));
    }
    if let Some(data) = &ask.audio {
        prompt.push(json!({"type": "audio", "mimeType": "audio/wav", "data": data}));
    }
    if let Some(data) = picture {
        prompt.push(json!({"type": "image", "mimeType": "image/png", "data": data}));
    }
    let words = if ask.audio.is_some() {
        HEARD
    } else {
        &ask.text
    };
    let words = format!("{}\n\n{words}", ask.around);
    prompt.push(json!({"type": "text", "text": words.trim()}));
    let params = json!({"sessionId": s.id, "prompt": prompt});
    s.searched = false;
    let mut full = String::new();
    let result = request(s, "session/prompt", params, &mut |t| {
        full.push_str(&t);
        let _ = on_text.send(t);
    })
    .await;
    if ask.audio.is_some() || picture.is_some() {
        forget_recordings(&s.id);
    }
    let searched = s.searched;
    if let Err(e) = result {
        *slot = None; // start afresh next time
        return Err(e);
    }
    if full.trim().is_empty() {
        return Err("Hm, my mind went blank. Ask me again?".into());
    }
    Ok(Reply {
        text: full,
        searched,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn her_agent_can_only_search_and_has_no_coding_prompt() {
        let p: Persona = serde_json::from_str(settings::MIKU).unwrap();
        let file = agent_file(&p);
        let front = file.split("---").nth(1).unwrap();
        for line in [
            "name: miku",
            "tools: [search_web]",
            "excludeDefaultComponents: true",
            "commandExecutionPolicy: \"off\"",
        ] {
            assert!(front.contains(line), "{line}");
        }
        assert!(file.contains("You are Miku") && file.contains("You're an idiot."));
        assert!(serde_json::from_str::<Value>(LOCKED).is_ok());
    }

    #[test]
    fn events_of_the_protocol() {
        let e = event(
            r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"apple"}}}}"#,
        );
        assert!(matches!(e, Event::Text(t) if t == "apple"));
        let e = event(
            r#"{"jsonrpc":"2.0","method":"session/update","params":{"update":{"sessionUpdate":"tool_call","name":"search_web","kind":"search"}}}"#,
        );
        assert!(matches!(e, Event::Tool));
        // her thoughts are not for speaking
        let e = event(
            r#"{"jsonrpc":"2.0","method":"session/update","params":{"update":{"sessionUpdate":"agent_thought_chunk","content":{"type":"text","text":"hmm"}}}}"#,
        );
        assert!(matches!(e, Event::Other));
        let e = event(
            r#"{"jsonrpc":"2.0","method":"session/request_permission","params":{},"id":"r1"}"#,
        );
        assert!(matches!(e, Event::Wants(id, true) if id == "r1"));
        let e = event(r#"{"jsonrpc":"2.0","method":"fs/read_text_file","params":{},"id":0}"#);
        assert!(matches!(e, Event::Wants(id, false) if id == 0));
        let e = event(r#"{"jsonrpc":"2.0","result":{"stopReason":"end_turn"},"id":3}"#);
        assert!(matches!(e, Event::Done(3, Ok(v)) if v["stopReason"] == "end_turn"));
        let e = event(r#"{"jsonrpc":"2.0","error":{"code":-32000,"message":"boom"},"id":4}"#);
        assert!(matches!(e, Event::Done(4, Err(t)) if t == "boom"));
    }

    #[test]
    fn only_her_own_agent_will_do() {
        let init = r#"{"event":"init","conversation_id":"c-1","init":{"cwd":"/x","agent":"miku"}}"#;
        assert_eq!(loaded(init), Some(("miku".into(), "c-1".into())));
        let other = r#"{"event":"init","conversation_id":"c-1","init":{"tools":["run_command"]}}"#;
        assert_eq!(loaded(other), None);
        assert_eq!(loaded("error: unknown agent \"miku\""), None);
        for bad in ["../x", "--all", "", "a b"] {
            assert_eq!(plain_id(&json!(bad)), None, "{bad}");
        }
    }

    #[test]
    fn trouble_says_what_to_do() {
        assert!(trouble("RESOURCE_EXHAUSTED: quota").contains("limit"));
        assert!(trouble("Please run agy login").contains("sign in"));
        assert_eq!(trouble(""), GONE);
    }
}
