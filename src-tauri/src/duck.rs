//! Turns other programs down during a call, as smart speakers do, or she takes their music for you talking.

use std::{collections::HashMap, sync::Mutex};

use windows::{
    core::Interface,
    Win32::{
        Media::Audio::{
            eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2,
            IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
        },
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
        },
    },
};

use crate::{screen, settings};

const QUIET: f32 = 0.15; // of what it was
const FILE: &str = "turned-down.json";

/// Every program's own volume before, by the name Windows has for its sound. Also in a file: Windows remembers these
/// volumes, so they have to be put back even if she crashed.
static BEFORE: Mutex<Option<HashMap<String, f32>>> = Mutex::new(None);

/// Calls `f` with the name of the sound, the program and its volume, for everything that has one now.
fn each(mut f: impl FnMut(String, &str, &ISimpleAudioVolume)) -> windows::core::Result<()> {
    // SAFETY: ordinary use of COM objects; the one text that Windows hands over is freed.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let manager: IAudioSessionManager2 = devices
            .GetDefaultAudioEndpoint(eRender, eMultimedia)?
            .Activate(CLSCTX_ALL, None)?;
        let list = manager.GetSessionEnumerator()?;
        for i in 0..list.GetCount()? {
            let Ok(s) = list
                .GetSession(i)
                .and_then(|s| s.cast::<IAudioSessionControl2>())
            else {
                continue;
            };
            let Some(program) = s.GetProcessId().ok().and_then(screen::program_of) else {
                continue; // Windows' own sounds
            };
            let Ok(name) = s.GetSessionInstanceIdentifier() else {
                continue;
            };
            let id = name.to_string().unwrap_or_default();
            CoTaskMemFree(Some(name.0.cast()));
            f(id, &program, &s.cast()?);
        }
    }
    Ok(())
}

fn down(only: Option<&str>) {
    let mut before = BEFORE.lock().expect("not poisoned");
    if before.is_some() {
        return;
    }
    let mut was = HashMap::new();
    let _ = each(|id, program, volume| {
        // Her own voice comes from WebView2.
        if program.eq_ignore_ascii_case("msedgewebview2") || only.is_some_and(|o| o != program) {
            return;
        }
        // SAFETY: plain calls on a live object.
        if let Ok(v) = unsafe { volume.GetMasterVolume() } {
            was.insert(id, v);
        }
    });
    // First on disk, then for the ears.
    if let (Some(path), Ok(text)) = (settings::file(FILE), serde_json::to_string(&was)) {
        if was.is_empty() || std::fs::write(path, text).is_err() {
            return;
        }
    }
    let _ = each(|id, _, volume| {
        if let Some(v) = was.get(&id) {
            // SAFETY: as above.
            let _ = unsafe { volume.SetMasterVolume(v * QUIET, std::ptr::null()) };
        }
    });
    *before = Some(was);
}

pub fn up() {
    let mut before = BEFORE.lock().expect("not poisoned");
    let path = settings::file(FILE);
    let saved = || serde_json::from_str(&std::fs::read_to_string(path.as_ref()?).ok()?).ok();
    let Some(was): Option<HashMap<String, f32>> = before.take().or_else(saved) else {
        return;
    };
    let done = each(|id, _, volume| {
        if let Some(v) = was.get(&id) {
            // SAFETY: as above.
            let _ = unsafe { volume.SetMasterVolume(*v, std::ptr::null()) };
        }
    });
    if let (Ok(()), Some(path)) = (done, path) {
        let _ = std::fs::remove_file(path);
    }
}

#[tauri::command]
pub async fn others_quiet(yes: bool) {
    let run = move || if yes { down(None) } else { up() };
    let _ = tauri::async_runtime::spawn_blocking(run).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    /// By hand, while ffplay plays something: MIKU_HOME=folder cargo test ffplay_goes_down -- --ignored --nocapture
    #[test]
    #[ignore]
    fn ffplay_goes_down_and_up_again() {
        let level = || {
            let mut v = None;
            each(|_, p, volume| {
                if p == "ffplay" {
                    v = unsafe { volume.GetMasterVolume() }.ok();
                }
            })
            .unwrap();
            v.expect("ffplay is playing")
        };
        let first = level();
        down(Some("ffplay"));
        assert!((level() - first * QUIET).abs() < 0.01, "down");
        *BEFORE.lock().unwrap() = None; // as after a crash
        up();
        assert!((level() - first).abs() < 0.01, "up");
    }
}
