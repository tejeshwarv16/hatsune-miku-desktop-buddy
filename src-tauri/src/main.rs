#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod antigravity;
mod brain;
mod duck;
mod hands;
mod memory;
mod screen;
mod settings;

use settings::{Brain, Settings};

use msedge_tts::tts::{client::connect, SpeechConfig};
use tauri::{
    ipc::Response,
    menu::{CheckMenuItem, Menu, MenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// Your own avatar, or nothing. Kept out of the app: many may be used but not passed on.
#[tauri::command]
async fn own_avatar() -> Response {
    let bytes = settings::file("avatar.vrm").and_then(|f| std::fs::read(f).ok());
    Response::new(bytes.unwrap_or_default())
}

/// Everything the settings panel and the voice need. Keys are only reported as present.
#[tauri::command]
fn status() -> serde_json::Value {
    let s = settings::load();
    let p = settings::persona();
    serde_json::json!({
        "settings": s,
        "gemini_key": settings::key("gemini").is_some(),
        "other_key": settings::key("other").is_some(),
        "size": p.size,
        "sheen": p.sheen,
    })
}

#[tauri::command]
async fn antigravity_status() -> (bool, bool) {
    antigravity::status().await
}

#[tauri::command]
fn antigravity_set_up() {
    antigravity::set_up();
}

/// `key` is left out to keep the stored one; an empty one removes it.
#[tauri::command]
async fn save(settings: Settings, key: Option<String>) -> Result<(), String> {
    let url = settings.other_url.trim();
    if settings.brain == Brain::Other && !url.starts_with("http://") && !url.starts_with("https://")
    {
        return Err("The address has to start with https:// or http://".into());
    }
    let service = match settings.brain {
        Brain::Gemini => Some("gemini"),
        Brain::Other => Some("other"),
        _ => None,
    };
    if let (Some(service), Some(key)) = (service, key) {
        if service == "gemini" && !key.is_empty() {
            brain::check_gemini(&key).await?;
        }
        settings::save_key(service, &key)?;
    }
    settings::save(&settings)
}

#[tauri::command]
fn open_key_page() {
    let _ = std::process::Command::new("explorer")
        .arg("https://aistudio.google.com/api-keys")
        .spawn();
}

/// One sentence as MP3, from Microsoft Edge's read-aloud voices (needs internet). `pitch` and `rate` are her mood,
/// on top of the persona's own.
#[tauri::command]
async fn speak(text: String, pitch: i32, rate: i32) -> Result<Response, String> {
    let p = settings::persona();
    let config = SpeechConfig {
        voice_name: p.voice,
        audio_format: "audio-24khz-48kbitrate-mono-mp3".into(),
        pitch: p.pitch + pitch,
        rate: p.rate + rate,
        volume: 0,
    };
    // The library puts the text into XML as it is.
    let text = text
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    let made = tauri::async_runtime::spawn_blocking(move || connect()?.synthesize(&text, &config));
    let audio = made
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    Ok(Response::new(audio.audio_bytes))
}

/// What the menu offers; the moves are in src/moves.js.
const MOVES: &[&str] = &[
    "dance",
    "floss",
    "twist",
    "shuffle",
    "swing",
    "cute",
    "high five",
    "take hands",
    "hug",
    "wave",
    "heart",
    "cheer",
    "happy hops",
    "victory jump",
    "scold",
    "tantrum",
    "sulk",
    "cry",
    "facepalm",
    "yawn",
    "spin",
    "walk",
    "come here",
    "sit",
    "stand up",
];

/// How long the keyboard and mouse have been still, in seconds, and whether Windows would hold back notifications
/// now (a game, a presentation, full screen). Never what was typed.
#[tauri::command]
fn activity() -> (u32, bool) {
    #[repr(C)]
    struct LastInput {
        size: u32,
        time: u32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetLastInputInfo(info: *mut LastInput) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetTickCount() -> u32;
    }
    #[link(name = "shell32")]
    extern "system" {
        fn SHQueryUserNotificationState(state: *mut i32) -> i32;
    }
    const ACCEPTS_NOTIFICATIONS: i32 = 5;
    let mut last = LastInput { size: 8, time: 0 };
    let mut state = ACCEPTS_NOTIFICATIONS;
    // SAFETY: plain calls that only fill in the value they are given, which has the size they expect.
    let now = unsafe {
        GetLastInputInfo(&mut last);
        SHQueryUserNotificationState(&mut state);
        GetTickCount()
    };
    (
        now.wrapping_sub(last.time) / 1000,
        state != ACCEPTS_NOTIFICATIONS,
    )
}

fn tell(app: &AppHandle, what: &str) {
    if let Some(window) = app.get_webview_window("main") {
        if !what.starts_with("move:") {
            let _ = window.set_focus();
        }
        let _ = window.emit("menu", what);
    }
}

fn main() {
    // Two crypto libraries come with the dependencies, and the voice panics unless one is picked.
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            tell(app, "chat")
        }))
        .plugin(tauri_plugin_autostart::init(Default::default(), None))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(antigravity::Antigravity::default())
        .invoke_handler(tauri::generate_handler![
            own_avatar,
            status,
            save,
            antigravity_status,
            antigravity_set_up,
            open_key_page,
            activity,
            duck::others_quiet,
            hands::act,
            screen::window_in_front,
            screen::window_place,
            speak,
            brain::chat,
            brain::wake,
            memory::memory,
            memory::memory_add,
            memory::open_memory
        ])
        .setup(|app| {
            // Another program may own the shortcut: then only the button and the menu talk.
            let _ = app
                .global_shortcut()
                .on_shortcut("ctrl+alt+m", |app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        tell(app, "talk");
                    }
                });
            let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
            let on = app.autolaunch().is_enabled().unwrap_or(false);
            let start =
                CheckMenuItem::with_id(app, "start", "Start with Windows", true, on, None::<&str>)?;
            let moves = Submenu::new(app, "Do this", true)?;
            for name in MOVES {
                moves.append(&item(&format!("move:{name}"), name)?)?;
            }
            let menu = Menu::with_items(
                app,
                &[
                    &item("chat", "Chat")?,
                    &item("talk", "Talk (Ctrl+Alt+M)")?,
                    &moves,
                    &item("settings", "Settings")?,
                    &item("memory", "Open her memory")?,
                    &start,
                    &item("quit", "Quit")?,
                ],
            )?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Miku")
                .menu(&menu)
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    // Closing the last window ends the app and lets WebView2 save her place first.
                    "quit" => {
                        duck::up();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.close();
                        }
                    }
                    "start" => {
                        let auto = app.autolaunch();
                        let was = auto.is_enabled().unwrap_or(false);
                        let _ = if was { auto.disable() } else { auto.enable() };
                        let _ = start.set_checked(auto.is_enabled().unwrap_or(was));
                    }
                    "memory" => memory::open_memory(),
                    other => tell(app, other),
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Miku could not start");
}
