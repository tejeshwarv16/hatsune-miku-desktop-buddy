//! What is on the screen: the window in front, for her remarks and for her to sit on, and a picture of it when asked.
//! Nothing here is stored, and windows that look private are never reported.

use base64::{prelude::BASE64_STANDARD, Engine};
use serde::Serialize;
use windows::{
    core::PWSTR,
    Win32::{
        Foundation::{CloseHandle, HWND, RECT},
        Graphics::{
            Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS},
            Gdi::{
                CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
                GetDIBits, ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO,
                BITMAPINFOHEADER, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
            },
        },
        System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
            PROCESS_QUERY_LIMITED_INFORMATION,
        },
        UI::WindowsAndMessaging::{
            GetClassNameW, GetForegroundWindow, GetTopWindow, GetWindow, GetWindowLongW,
            GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible,
            IsZoomed, GWL_EXSTYLE, GW_HWNDNEXT, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            WS_EX_TRANSPARENT,
        },
    },
};

use crate::settings;

#[derive(Serialize, Clone)]
pub struct Front {
    /// Which window, to ask for its place again.
    pub id: isize,
    pub app: String,
    /// Empty when it may not be told.
    pub title: String,
    /// It looks like something private: nothing about it is told, only its place.
    pub private: bool,
    place: Place,
}

#[derive(Serialize, Clone, Copy)]
pub struct Place {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
    /// Fills the screen, so there is no room on top of it.
    full: bool,
}

/// Words in a title or a program's name that mean: look away.
fn looks_private(app: &str, title: &str) -> bool {
    const WORDS: [&str; 27] = [
        "incognito",
        "inprivate",
        "private brows",
        "private tab",
        "private window",
        "(private)",
        "tor browser",
        "password",
        "passcode",
        "1password",
        "bitwarden",
        "keepass",
        "lastpass",
        "dashlane",
        "authenticator",
        "credential",
        "sign in",
        "log in",
        "login",
        "netbanking",
        "net banking",
        "bank",
        "payment",
        "checkout",
        "otp",
        "wallet",
        "upi",
    ];
    let all = format!("{app} {title}").to_lowercase();
    WORDS.iter().any(|w| {
        all.match_indices(w).any(|(i, _)| {
            // Short ones only as words of their own: "otp", not "hotpot".
            w.len() > 4
                || (!all[..i].ends_with(char::is_alphanumeric)
                    && !all[i + w.len()..].starts_with(char::is_alphanumeric))
        })
    })
}

fn place(h: HWND) -> Option<Place> {
    let mut r = RECT::default();
    // SAFETY: the calls only read the window and fill in values of the size given.
    unsafe {
        if !IsWindow(Some(h)).as_bool() || !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() {
            return None;
        }
        let mut cloaked = 0u32; // on another virtual desktop
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, (&raw mut cloaked).cast(), 4);
        if cloaked != 0 {
            return None;
        }
        DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, (&raw mut r).cast(), 16).ok()?;
        Some(Place {
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            full: IsZoomed(h).as_bool(),
        })
    }
}

pub fn program(h: HWND) -> Option<(u32, String)> {
    let mut pid = 0;
    // SAFETY: as above.
    unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
    Some((pid, program_of(pid)?))
}

/// The name of a running program's file, without ".exe".
pub fn program_of(pid: u32) -> Option<String> {
    let mut name = [0u16; 1024];
    let mut len = name.len() as u32;
    // SAFETY: as above; the handle is closed again.
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let got =
            QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut len);
        let _ = CloseHandle(p);
        got.ok()?;
    }
    let path = String::from_utf16_lossy(&name[..len as usize]);
    let stem = std::path::Path::new(&path).file_stem()?;
    Some(stem.to_string_lossy().into_owned())
}

/// Whether a window looks private, by its title and its program.
pub fn is_private(h: HWND, app: &str) -> bool {
    let mut text = [0u16; 300];
    // SAFETY: as above.
    let n = unsafe { GetWindowTextW(h, &mut text) } as usize;
    looks_private(app, &String::from_utf16_lossy(&text[..n]))
}

/// An ordinary window that isn't hers, with its title and program.
fn ordinary(h: HWND) -> Option<(String, String)> {
    // SAFETY: as above.
    let (title, class, style) = unsafe {
        let mut text = [0u16; 300];
        let n = GetWindowTextW(h, &mut text) as usize;
        let mut class = [0u16; 100];
        let m = GetClassNameW(h, &mut class) as usize;
        (
            String::from_utf16_lossy(&text[..n]),
            String::from_utf16_lossy(&class[..m]),
            GetWindowLongW(h, GWL_EXSTYLE) as u32,
        )
    };
    // The desktop, the taskbar, overlays and the like are no windows to remark on or to sit on.
    let system = [
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "XamlExplorerHostIslandWindow",
    ];
    if title.is_empty()
        || system.contains(&class.as_str())
        || style & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0) != 0
    {
        return None;
    }
    let (pid, app) = program(h)?;
    (pid != std::process::id()).then_some((title, app))
}

/// The window being used. While the user talks to her she has the keyboard herself: then it is the one behind her.
pub fn front() -> Option<Front> {
    // SAFETY: as above. The list of windows can change meanwhile, so it ends after a while in any case.
    let mut h = unsafe { GetForegroundWindow() };
    let mut found = ordinary(h).zip(place(h));
    if found.is_none() {
        h = unsafe { GetTopWindow(None) }.ok()?;
        for _ in 0..500 {
            found = place(h).and_then(|p| Some((ordinary(h)?, p)));
            if found.is_some() {
                break;
            }
            h = unsafe { GetWindow(h, GW_HWNDNEXT) }.ok()?;
        }
    }
    let ((title, app), place) = found?;
    let private = looks_private(&app, &title);
    Some(Front {
        id: h.0 as isize,
        app: if private { String::new() } else { app },
        title: if private { String::new() } else { title },
        private,
        place,
    })
}

/// The window in front. What it shows is left out while she may not watch.
#[tauri::command]
pub async fn window_in_front() -> Option<Front> {
    let mut f = front()?;
    if settings::load().watch == settings::Watch::Nothing {
        f.app.clear();
        f.title.clear();
    }
    Some(f)
}

/// Where a window is now; nothing if it is closed, minimised or on another desktop.
#[tauri::command]
pub async fn window_place(id: isize) -> Option<Place> {
    place(HWND(id as *mut _))
}

/// The window in front as a PNG in base64, at most 1280 pixels wide.
pub fn picture() -> Result<String, String> {
    if settings::load().watch == settings::Watch::Nothing {
        return Err(
            "I'm not allowed to look at your screen. You can change that in my settings!".into(),
        );
    }
    let f = front().ok_or("There's no window in front for me to look at.")?;
    if f.private {
        return Err("That looks private, so I'm covering my eyes!".into());
    }
    let (w, h) = (f.place.right - f.place.left, f.place.bottom - f.place.top);
    if w < 1 || h < 1 {
        return Err("I can't see that window.".into());
    }
    let scale = (1280.0 / f64::from(w)).min(1.0);
    let (tw, th) = ((f64::from(w) * scale) as i32, (f64::from(h) * scale) as i32);
    let mut pixels = vec![0u8; tw as usize * th as usize * 4];
    // SAFETY: every object made here is released here, and the buffer is as large as the header says.
    let lines = unsafe {
        let screen = GetDC(None);
        let dc = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, tw, th);
        let old = SelectObject(dc, bitmap.into());
        SetStretchBltMode(dc, HALFTONE);
        let _ = StretchBlt(
            dc,
            0,
            0,
            tw,
            th,
            Some(screen),
            f.place.left,
            f.place.top,
            w,
            h,
            SRCCOPY,
        );
        SelectObject(dc, old);
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: tw,
                biHeight: -th, // top line first
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let lines = GetDIBits(
            dc,
            bitmap,
            0,
            th as u32,
            Some(pixels.as_mut_ptr().cast()),
            &mut info,
            DIB_RGB_COLORS,
        );
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(dc);
        ReleaseDC(None, screen);
        lines
    };
    if lines != th {
        return Err("I couldn't get a look at your screen.".into());
    }
    let (colours, _) = pixels.as_chunks::<4>();
    let rgb: Vec<u8> = colours.iter().flat_map(|p| [p[2], p[1], p[0]]).collect();
    let mut file = vec![];
    let mut png = png::Encoder::new(&mut file, tw as u32, th as u32);
    png.set_color(png::ColorType::Rgb);
    png.write_header()
        .and_then(|mut w| w.write_image_data(&rgb))
        .map_err(|e| e.to_string())?;
    Ok(BASE64_STANDARD.encode(file))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// By hand, with a window called "Miku test window" in front: MIKU_SHOT=file.png cargo test takes_a_picture -- --ignored
    #[test]
    #[ignore]
    fn takes_a_picture() {
        assert_eq!(front().unwrap().title, "Miku test window"); // never somebody's own window
        let png = BASE64_STANDARD.decode(picture().unwrap()).unwrap();
        std::fs::write(std::env::var("MIKU_SHOT").unwrap(), png).unwrap();
    }

    #[test]
    fn she_looks_away_from_private_things() {
        for (app, title) in [
            ("brave", "New Private Tab - Brave"),
            ("chrome", "HDFC Bank NetBanking - Google Chrome"),
            ("Bitwarden", "Vault"),
            ("msedge", "Enter OTP - Edge"),
            ("chrome", "Sign in - Google Accounts"),
        ] {
            assert!(looks_private(app, title), "{title}");
        }
        for title in [
            "main.js - miku-desktop - Visual Studio Code",
            "Hotpot recipes - YouTube",
            "Pupil dilation",
        ] {
            assert!(!looks_private("brave", title), "{title}");
        }
    }
}
