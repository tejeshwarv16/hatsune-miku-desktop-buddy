//! What she can do on the PC when asked. A short list on purpose: she opens things, searches and plays music. Typing
//! and pressing things in a window comes only after the user clicked Yes to exactly that (see doAll in src/main.js).
//! She can't run commands and doesn't touch a terminal, whatever her brain comes up with.

use std::{os::windows::process::CommandExt, process::Command, thread::sleep, time::Duration};

use tokio::sync::OnceCell;
use windows::{
    core::{w, BOOL, HSTRING, PCWSTR},
    Media::Control::GlobalSystemMediaTransportControlsSessionManager as Media,
    Win32::{
        Foundation::{HANDLE, HGLOBAL, HWND, LPARAM},
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
            DataExchange::{
                CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE},
        },
        UI::{
            Accessibility::{
                CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationInvokePattern,
                IUIAutomationSelectionItemPattern, IUIAutomationTogglePattern,
                TreeScope_Descendants, UIA_ButtonControlTypeId, UIA_ControlTypePropertyId,
                UIA_InvokePatternId, UIA_SelectionItemPatternId, UIA_TogglePatternId,
            },
            Input::KeyboardAndMouse::{
                keybd_event, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
                KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_VOLUME_DOWN, VK_VOLUME_MUTE,
                VK_VOLUME_UP,
            },
            Shell::ShellExecuteW,
            WindowsAndMessaging::{
                EnumWindows, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
                IsWindowVisible, SetForegroundWindow, SW_SHOWNORMAL,
            },
        },
    },
};

/// Opens an address or an app of the Start menu, as if it had been clicked.
fn open(what: &str) -> Result<(), String> {
    // SAFETY: both texts end in a zero and live until the call is over.
    let code = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(what),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    if code.0 as isize > 32 {
        Ok(())
    } else {
        Err("Windows wouldn't open that for me.".into())
    }
}

fn encoded(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// A web address, or nothing. What follows a "?" is dropped: nothing about you should leave in an address.
fn website(s: &str) -> Option<String> {
    let s = s.trim().trim_end_matches('.');
    let rest = s
        .strip_prefix("https://")
        .or(s.strip_prefix("http://"))
        .unwrap_or(s);
    let rest = rest.split(['?', '#']).next()?;
    let host = rest.split('/').next()?;
    let good = host.contains('.')
        && !host.starts_with('.')
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
        && rest
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-._~/%@+=,".contains(c));
    good.then(|| format!("https://{rest}"))
}

/// (name, id) of everything in the Start menu. Asking Windows takes a second, so only once.
async fn apps() -> &'static Vec<(String, String)> {
    static APPS: OnceCell<Vec<(String, String)>> = OnceCell::const_new();
    APPS.get_or_init(|| async {
        let list = tauri::async_runtime::spawn_blocking(|| {
            Command::new("powershell")
                .args(["-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }"])
                .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
                .output()
        });
        let Ok(Ok(out)) = list.await else { return vec![] };
        String::from_utf8_lossy(&out.stdout)
            .lines()
            .filter_map(|l| l.trim().split_once('\t'))
            .filter(|(n, _)| !n.to_lowercase().contains("uninstall"))
            .map(|(n, id)| (n.into(), id.into()))
            .collect()
    })
    .await
}

/// The app meant by a name: the same one, else the shortest that has all the words.
fn pick<'a>(apps: &'a [(String, String)], name: &str) -> Option<&'a (String, String)> {
    let want = name.to_lowercase();
    let want = want
        .trim()
        .trim_start_matches("the ")
        .trim_end_matches(" app");
    let want = match want {
        "vs code" | "vscode" => "visual studio code",
        "files" | "explorer" => "file explorer",
        w => w,
    };
    if want.is_empty() {
        return None;
    }
    apps.iter()
        .find(|(n, _)| n.to_lowercase() == want)
        .or_else(|| {
            apps.iter()
                .filter(|(n, _)| {
                    let n = n.to_lowercase();
                    want.split_whitespace().all(|w| {
                        n.split(|c: char| !c.is_alphanumeric())
                            .any(|part| part.starts_with(w))
                    })
                })
                .min_by_key(|(n, _)| n.len())
        })
}

/// Spotify's window and its title, which is the song while one plays.
fn spotify() -> Option<(HWND, String)> {
    unsafe extern "system" fn look(h: HWND, found: LPARAM) -> BOOL {
        // SAFETY: `found` is the Option below, alive during EnumWindows.
        unsafe {
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            let mut text = [0u16; 300];
            let n = GetWindowTextW(h, &mut text) as usize;
            if n == 0 || !IsWindowVisible(h).as_bool() || !is_spotify(h) {
                return true.into();
            }
            *(found.0 as *mut Option<(HWND, String)>) =
                Some((h, String::from_utf16_lossy(&text[..n])));
            false.into()
        }
    }
    let mut found: Option<(HWND, String)> = None;
    // SAFETY: see above. It reports an error when stopped early, which is how a find ends.
    unsafe {
        let _ = EnumWindows(Some(look), LPARAM(&raw mut found as isize));
    }
    found
}
fn is_spotify(h: HWND) -> bool {
    crate::screen::program(h).is_some_and(|(_, name)| name.eq_ignore_ascii_case("spotify"))
}

/// Searches in Spotify and presses play on the first result. Spotify has no way to do that without a developer
/// account, but its buttons can be read and pressed like a screen reader does.
fn play(song: &str) -> Result<String, String> {
    let before = spotify().map(|(_, title)| title);
    open(&format!("spotify:search:{}", encoded(song)))
        .map_err(|_| "I can't find Spotify on this PC.")?;
    // SAFETY: ordinary use of COM objects, which release themselves.
    let pressed = unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let ui: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let buttons = ui
            .CreatePropertyCondition(UIA_ControlTypePropertyId, &UIA_ButtonControlTypeId.0.into())
            .map_err(|e| e.to_string())?;
        let mut pressed = false;
        let (mut last, mut same) = (String::new(), 0);
        for _ in 0..40 {
            sleep(Duration::from_millis(400)); // it may be starting
            let Some((h, _)) = spotify() else { continue };
            let Ok(all) = ui
                .ElementFromHandle(h)
                .and_then(|w| w.FindAll(TreeScope_Descendants, &buttons))
            else {
                continue;
            };
            let first = (0..all.Length().unwrap_or(0))
                .filter_map(|i| all.GetElement(i).ok())
                .find_map(|b| {
                    let name = b.CurrentName().ok()?.to_string();
                    name.strip_prefix("Play ")
                        .filter(|n| !n.is_empty())
                        .map(|n| (n.to_string(), b.clone()))
                });
            let Some((name, button)) = first else {
                continue;
            };
            // The old page is still there at first: take a result that stays.
            same = if name == last { same + 1 } else { 0 };
            last = name;
            if same < 3 {
                continue;
            }
            let press =
                button.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId);
            pressed = press.and_then(|p| p.Invoke()).is_ok();
            break;
        }
        pressed
    };
    if !pressed {
        return Err(
            "I found it in Spotify but couldn't press play. Can you click it for me?".into(),
        );
    }
    for _ in 0..10 {
        sleep(Duration::from_millis(300));
        if let Some((_, title)) = spotify() {
            if title.contains(" - ") && Some(&title) != before.as_ref() {
                return Ok(title);
            }
        }
    }
    Ok(String::new())
}

/// The player Windows shows in its volume panel: Spotify, a video in the browser...
fn media(what: &str) -> Result<(), String> {
    let run = || -> windows::core::Result<bool> {
        let s = Media::RequestAsync()?.join()?.GetCurrentSession()?;
        match what {
            "pause" => s.TryPauseAsync(),
            "resume" => s.TryPlayAsync(),
            "next" => s.TrySkipNextAsync(),
            _ => s.TrySkipPreviousAsync(),
        }?
        .join()
    };
    match run() {
        Ok(true) => Ok(()),
        _ => Err("Nothing is playing that I could do that to.".into()),
    }
}

fn volume(what: &str) {
    let (key, times) = match what {
        "louder" => (VK_VOLUME_UP, 5), // 2% each
        "quieter" => (VK_VOLUME_DOWN, 5),
        _ => (VK_VOLUME_MUTE, 1),
    };
    for _ in 0..times {
        // SAFETY: presses and releases a volume key.
        unsafe {
            keybd_event(key.0 as u8, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(key.0 as u8, 0, KEYEVENTF_KEYUP, 0);
        }
    }
}

/// Documents, pictures, music and films; never a program or a script.
const FILES: &str = "doc docx odt rtf txt md pdf xls xlsx ods csv ppt pptx odp jpg jpeg png gif webp mp3 wav flac m4a mp4 mkv mov";

/// The newest file whose name has all the words, in the usual folders.
fn find_file(name: &str) -> Option<std::path::PathBuf> {
    let want: Vec<String> = name
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty() && !["the", "my", "file", "document"].contains(w))
        .map(String::from)
        .collect();
    if want.is_empty() {
        return None;
    }
    let mut folders = vec![];
    for root in ["USERPROFILE", "OneDrive"]
        .iter()
        .filter_map(std::env::var_os)
    {
        for folder in [
            "Desktop",
            "Documents",
            "Downloads",
            "Pictures",
            "Music",
            "Videos",
        ] {
            folders.push((std::path::Path::new(&root).join(folder), 0));
        }
    }
    let mut best: Option<(std::time::SystemTime, std::path::PathBuf)> = None;
    while let Some((folder, depth)) = folders.pop() {
        for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
            let (path, file) = (
                entry.path(),
                entry.file_name().to_string_lossy().to_lowercase(),
            );
            let Ok(about) = entry.metadata() else {
                continue;
            };
            if about.is_dir() {
                if depth < 3 && !file.starts_with('.') && file != "node_modules" {
                    folders.push((path, depth + 1));
                }
                continue;
            }
            let Some((_, kind)) = file.rsplit_once('.') else {
                continue;
            };
            if !FILES.split(' ').any(|k| k == kind)
                || !want.iter().all(|w| file.contains(w.as_str()))
            {
                continue;
            }
            let when = about.modified().unwrap_or(std::time::UNIX_EPOCH);
            if best.as_ref().is_none_or(|(b, _)| when > *b) {
                best = Some((when, path));
            }
        }
    }
    best.map(|(_, path)| path)
}

/// Brings a window to the front, or says why she won't touch it.
fn focus(id: Option<isize>) -> Result<HWND, String> {
    let h = HWND(id.ok_or("There's no window in front for me to do that in.")? as *mut _);
    let (_, app) = crate::screen::program(h).ok_or("That window is gone.")?;
    let terminals = [
        "cmd",
        "powershell",
        "pwsh",
        "windowsterminal",
        "conhost",
        "openconsole",
        "wt",
        "bash",
        "mintty",
        "wsl",
        "regedit",
    ];
    if terminals.contains(&app.to_lowercase().as_str()) {
        return Err("I keep my hands off terminals. That's too dangerous for me!".into());
    }
    if crate::screen::is_private(h, &app) {
        return Err("That looks private, so I won't touch it.".into());
    }
    // SAFETY: plain calls; a window that is gone only makes them fail.
    unsafe {
        let _ = SetForegroundWindow(h);
        sleep(Duration::from_millis(300));
        if GetForegroundWindow() != h {
            return Err("I couldn't get that window to the front.".into());
        }
    }
    Ok(h)
}

fn key(code: u16, up: bool) -> INPUT {
    let flags = if up {
        KEYEVENTF_KEYUP
    } else {
        KEYBD_EVENT_FLAGS(0)
    };
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(code),
                dwFlags: flags,
                ..Default::default()
            },
        },
    }
}
fn send(h: HWND, keys: &[INPUT]) -> Result<(), String> {
    // SAFETY: the list is as long as it says. Checked every time: the user may have gone elsewhere meanwhile.
    unsafe {
        if GetForegroundWindow() != h {
            return Err("You switched windows, so I stopped.".into());
        }
        SendInput(keys, size_of::<INPUT>() as i32);
    }
    sleep(Duration::from_millis(12));
    Ok(())
}
/// Presses keys together, the last one last.
fn chord(h: HWND, codes: &[u16]) -> Result<(), String> {
    let down = codes.iter().map(|&c| key(c, false));
    let up = codes.iter().rev().map(|&c| key(c, true));
    send(h, &down.chain(up).collect::<Vec<_>>())
}

const CTRL: u16 = 0x11;
const ENTER: u16 = 0x0D;

const TEXT: u32 = 13; // CF_UNICODETEXT

/// Opens the clipboard, which another program may be using just now.
fn with_clipboard<T>(f: impl FnOnce() -> T) -> Option<T> {
    for _ in 0..20 {
        // SAFETY: closed again in any case.
        if unsafe { OpenClipboard(None) }.is_ok() {
            let out = f();
            let _ = unsafe { CloseClipboard() };
            return Some(out);
        }
        sleep(Duration::from_millis(50));
    }
    None
}
fn copied() -> Option<String> {
    with_clipboard(|| {
        // SAFETY: Windows keeps the memory while the clipboard is open, and the text ends in a zero.
        unsafe {
            let data = GetClipboardData(TEXT).ok()?;
            let memory = HGLOBAL(data.0);
            let text = PCWSTR(GlobalLock(memory) as *const u16);
            let out = (!text.is_null()).then(|| String::from_utf16_lossy(text.as_wide()));
            let _ = GlobalUnlock(memory);
            out
        }
    })?
}
fn copy(text: &str) -> bool {
    let units: Vec<u16> = text.encode_utf16().chain([0]).collect();
    with_clipboard(|| {
        // SAFETY: the memory is as large as the text and belongs to Windows once the clipboard has taken it.
        unsafe {
            let Ok(memory) = GlobalAlloc(GMEM_MOVEABLE, units.len() * 2) else {
                return false;
            };
            let to = GlobalLock(memory) as *mut u16;
            if to.is_null() {
                return false;
            }
            std::ptr::copy_nonoverlapping(units.as_ptr(), to, units.len());
            let _ = GlobalUnlock(memory);
            EmptyClipboard().is_ok() && SetClipboardData(TEXT, Some(HANDLE(memory.0))).is_ok()
        }
    })
    .unwrap_or(false)
}

/// Writes at the cursor of a window by pasting: single key presses arrive jumbled in the new Notepad.
/// ponytail: a text on the clipboard is put back afterwards, a picture is lost.
fn type_text(id: Option<isize>, text: &str) -> Result<(), String> {
    let h = focus(id)?;
    let text: String = text
        .replace("\\n", "\n")
        .chars()
        .filter(|c| *c == '\n' || !c.is_control())
        .take(8000)
        .collect();
    let before = copied();
    if !copy(&text.replace('\n', "\r\n")) {
        return Err("The clipboard is busy, so I couldn't write that.".into());
    }
    let done = chord(h, &[CTRL, b'V'.into()]);
    sleep(Duration::from_millis(600)); // until it has been read
    if let Some(before) = before {
        copy(&before);
    }
    done
}

/// The keyboard shortcuts she knows, by what they do.
fn shortcut(name: &str) -> Option<Vec<u16>> {
    let letter = match name.trim().to_lowercase().as_str() {
        "enter" => return Some(vec![ENTER]),
        "save" => b'S',
        "undo" => b'Z',
        "redo" => b'Y',
        "select all" => b'A',
        "bold" => b'B',
        "italic" => b'I',
        "underline" => b'U',
        "copy" => b'C',
        "paste" => b'V',
        "new" => b'N',
        "find" => b'F',
        _ => return None,
    };
    Some(vec![CTRL, letter.into()])
}

/// Presses a button, menu or tab of a window by its name, as a screen reader does.
fn press(id: Option<isize>, name: &str) -> Result<(), String> {
    let h = focus(id)?;
    let want = name.trim().to_lowercase();
    let missing = || format!("I can't find anything called {name} there.");
    // SAFETY: ordinary use of COM objects, which release themselves.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let ui: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let root = ui.ElementFromHandle(h).map_err(|_| missing())?;
        let all = ui
            .ControlViewCondition()
            .and_then(|c| root.FindAll(TreeScope_Descendants, &c))
            .map_err(|_| missing())?;
        let mut best: Option<(usize, IUIAutomationElement)> = None;
        for e in (0..all.Length().unwrap_or(0)).filter_map(|i| all.GetElement(i).ok()) {
            let Ok(called) = e.CurrentName().map(|n| n.to_string().to_lowercase()) else {
                continue;
            };
            let can = e.GetCurrentPattern(UIA_InvokePatternId).is_ok()
                || e.GetCurrentPattern(UIA_SelectionItemPatternId).is_ok()
                || e.GetCurrentPattern(UIA_TogglePatternId).is_ok();
            if can && called.contains(&want) && best.as_ref().is_none_or(|(n, _)| called.len() < *n)
            {
                best = Some((called.len(), e));
            }
        }
        let (_, e) = best.ok_or_else(missing)?;
        let done = e
            .GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)
            .and_then(|p| p.Invoke())
            .or_else(|_| {
                e.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(
                    UIA_SelectionItemPatternId,
                )
                .and_then(|p| p.Select())
            })
            .or_else(|_| {
                e.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId)
                    .and_then(|p| p.Toggle())
            });
        done.map_err(|_| format!("{name} didn't let itself be pressed."))
    }
}

/// One thing she was asked to do: a verb and what it is about, for some of them in which window. Returns what came of it, if there is more to say.
#[tauri::command]
pub async fn act(verb: String, about: String, window: Option<isize>) -> Result<String, String> {
    let about = about.trim().to_string();
    let nothing = |()| String::new();
    if about.is_empty()
        && [
            "open", "file", "search", "youtube", "website", "play", "type", "press", "keys",
        ]
        .contains(&verb.as_str())
    {
        return Err("I didn't catch what exactly. Say it again?".into());
    }
    match verb.as_str() {
        "open"
            if ["browser", "my browser", "web browser", "the browser"]
                .contains(&about.to_lowercase().as_str()) =>
        {
            open("https://www.google.com").map(nothing)
        }
        "open" => {
            let (_, id) = pick(apps().await, &about)
                .ok_or_else(|| format!("I can't find an app called {about} on this PC."))?;
            open(&format!("shell:AppsFolder\\{id}")).map(nothing)
        }
        "file" => {
            let about2 = about.clone();
            let found = tauri::async_runtime::spawn_blocking(move || find_file(&about2))
                .await
                .map_err(|e| e.to_string())?;
            let path = found
                .ok_or_else(|| format!("I can't find a file called {about} in your folders."))?;
            open(&path.to_string_lossy()).map(nothing)
        }
        "type" | "press" | "keys" => {
            tauri::async_runtime::spawn_blocking(move || match verb.as_str() {
                "type" => type_text(window, &about),
                "press" => press(window, &about),
                _ => {
                    let keys = shortcut(&about)
                        .ok_or_else(|| format!("I don't know the keys for {about}."))?;
                    chord(focus(window)?, &keys)
                }
            })
            .await
            .map_err(|e| e.to_string())?
            .map(nothing)
        }
        "search" => open(&format!(
            "https://www.google.com/search?q={}",
            encoded(&about)
        ))
        .map(nothing),
        "youtube" => open(&format!(
            "https://www.youtube.com/results?search_query={}",
            encoded(&about)
        ))
        .map(nothing),
        "website" => open(&website(&about).ok_or("That doesn't look like a web address to me.")?)
            .map(nothing),
        "play" => tauri::async_runtime::spawn_blocking(move || play(&about))
            .await
            .map_err(|e| e.to_string())?,
        "pause" | "resume" | "next" | "previous" => {
            tauri::async_runtime::spawn_blocking(move || media(&verb))
                .await
                .map_err(|e| e.to_string())?
                .map(nothing)
        }
        "louder" | "quieter" | "mute" => {
            volume(&verb);
            Ok(String::new())
        }
        _ => Err("I don't know how to do that one.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_web_addresses() {
        assert_eq!(website("github.com/a/b").unwrap(), "https://github.com/a/b");
        assert_eq!(
            website("http://example.org/x?secret=1#y").unwrap(),
            "https://example.org/x"
        );
        for bad in [
            "file:///C:/x",
            "C:\\Windows",
            "javascript:alert(1)",
            "localhost",
            "calc.exe & x",
            "",
            "ms-settings:x",
        ] {
            assert_eq!(website(bad), None, "{bad}");
        }
    }

    #[test]
    fn finds_the_app_that_is_meant() {
        let apps: Vec<(String, String)> = [
            "Visual Studio Code",
            "Visual Studio Installer",
            "Spotify",
            "Microsoft Edge",
            "File Explorer",
        ]
        .iter()
        .map(|n| (n.to_string(), n.to_string()))
        .collect();
        for (say, get) in [
            ("vs code", "Visual Studio Code"),
            ("the Spotify app", "Spotify"),
            ("edge", "Microsoft Edge"),
            ("explorer", "File Explorer"),
        ] {
            assert_eq!(pick(&apps, say).unwrap().0, get);
        }
        assert!(pick(&apps, "photoshop").is_none() && pick(&apps, " ").is_none());
    }

    #[test]
    fn shortcuts_are_a_short_list() {
        assert_eq!(shortcut("Select all"), Some(vec![CTRL, 0x41]));
        for no in ["delete", "win+r", "alt+f4", "ctrl+w", ""] {
            assert_eq!(shortcut(no), None, "{no}");
        }
        assert!(!FILES
            .split(' ')
            .any(|k| ["exe", "bat", "cmd", "ps1", "lnk", "js", "vbs", "msi", "html"].contains(&k)));
    }

    /// By hand, with a Notepad window called "miku-typing-test" in front:
    /// cargo test types_into_notepad -- --ignored
    #[test]
    #[ignore]
    fn types_into_notepad() {
        let f = crate::screen::front().unwrap();
        assert!(
            f.title.contains("miku-typing-test"),
            "never somebody's own window"
        );
        type_text(Some(f.id), "Hello from Miku! ミク 🎤\nSecond line.").unwrap();
        chord(focus(Some(f.id)).unwrap(), &shortcut("save").unwrap()).unwrap();
        sleep(Duration::from_millis(800));
        assert_ne!(
            copied().as_deref(),
            Some("Hello from Miku! ミク 🎤\r\nSecond line."),
            "the clipboard is as before"
        );
    }

    #[test]
    fn searches_are_encoded() {
        assert_eq!(encoded("a&b ミ"), "a%26b%20%E3%83%9F");
    }
}
