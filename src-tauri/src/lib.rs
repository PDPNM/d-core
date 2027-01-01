use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use serde::Serialize;
use std::process::Command;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Shortcut, ShortcutState};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct PilotGuardState {
    last_cursor: Mutex<Option<(i32, i32)>>,
}

#[derive(Serialize)]
struct NativeStatusPayload {
    autostart_enabled: bool,
    screen_width: i32,
    screen_height: i32,
}

#[derive(Serialize)]
struct ScreenCapturePayload {
    width: i32,
    height: i32,
    #[serde(rename = "dataUrl")]
    data_url: String,
    #[serde(rename = "activeWindowTitle")]
    active_window_title: String,
}

#[tauri::command]
fn native_get_status(app: AppHandle) -> Result<NativeStatusPayload, String> {
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let (w, h) = Enigo::new(&Settings::default())
        .ok()
        .and_then(|e| e.main_display().ok())
        .unwrap_or((1920, 1080));

    Ok(NativeStatusPayload {
        autostart_enabled,
        screen_width: w,
        screen_height: h,
    })
}

#[tauri::command]
fn native_set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable().map_err(|e| e.to_string())?;
    } else {
        mgr.disable().map_err(|e| e.to_string())?;
    }
    Ok(true)
}

#[tauri::command]
fn native_hide_to_tray(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn native_reset_pilot_guard(state: tauri::State<'_, PilotGuardState>) -> Result<(), String> {
    if let Ok(mut guard) = state.last_cursor.lock() {
        *guard = None;
    }
    Ok(())
}

#[tauri::command]
fn native_open_settings(section: String) -> Result<String, String> {
    let uri = match section.trim().to_lowercase().as_str() {
        "startup" => "ms-settings:startupapps",
        "background" | "battery" => "ms-settings:appsfeatures",
        "microphone" => "ms-settings:privacy-microphone",
        _ => "ms-settings:appsfeatures",
    };

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "start", "", uri]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn().map_err(|e| e.to_string())?;
    }
    Ok(format!("Opened Windows Settings ({})", uri))
}

#[tauri::command]
fn native_open_app(app_name: String) -> Result<String, String> {
    let clean = app_name.trim().to_lowercase();
    if clean.is_empty() {
        return Err("App name is empty".into());
    }

    // Fixed list only: the name comes from a web page or an AI model and must never
    // reach the Windows shell as free text.
    let target: &str = match clean.as_str() {
        "chrome" | "google chrome" => "chrome",
        "edge" | "microsoft edge" => "msedge",
        "vs code" | "vscode" | "visual studio code" | "code" => "code",
        "notepad" => "notepad",
        "calculator" | "calc" => "calc",
        "paint" => "mspaint",
        "explorer" | "file explorer" | "files" => "explorer",
        "settings" => "ms-settings:",
        "camera" => "microsoft.windows.camera:",
        "spotify" => "spotify:",
        "whatsapp" => "whatsapp:",
        "youtube" => "https://www.youtube.com",
        "gmail" | "mail" => "https://mail.google.com",
        _ => return Err(format!("{} is not on Leander's list of apps it may open", clean)),
    };

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "start", "", target]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Failed to open {}: {}", app_name, e))?;
        return Ok(format!("Launched {}", app_name));
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(format!("Requested launch of {}", target))
    }
}

#[tauri::command]
fn native_system_action(action: String) -> Result<String, String> {
    let act = action.trim().to_lowercase();
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;

    if act.contains("lock") {
        #[cfg(target_os = "windows")]
        {
            let mut cmd = Command::new("rundll32.exe");
            cmd.args(["user32.dll,LockWorkStation"]);
            cmd.creation_flags(CREATE_NO_WINDOW);
            cmd.spawn().map_err(|e| e.to_string())?;
            return Ok("Locked Windows screen".into());
        }
    } else if act.contains("volume up") {
        for _ in 0..4 {
            let _ = enigo.key(Key::VolumeUp, Direction::Click);
        }
        return Ok("Increased system volume".into());
    } else if act.contains("volume down") {
        for _ in 0..4 {
            let _ = enigo.key(Key::VolumeDown, Direction::Click);
        }
        return Ok("Decreased system volume".into());
    } else if act.contains("mute") {
        let _ = enigo.key(Key::VolumeMute, Direction::Click);
        return Ok("Toggled system mute".into());
    }

    Err("Unknown system action".into())
}

#[tauri::command]
fn native_capture_screen(
    app: AppHandle,
    hide_window_first: Option<bool>,
) -> Result<ScreenCapturePayload, String> {
    let should_hide = hide_window_first.unwrap_or(true);
    let was_visible = if should_hide {
        if let Some(win) = app.get_webview_window("main") {
            let vis = win.is_visible().unwrap_or(false);
            if vis {
                let _ = win.hide();
                std::thread::sleep(std::time::Duration::from_millis(160));
            }
            vis
        } else {
            false
        }
    } else {
        false
    };

    #[cfg(target_os = "windows")]
    let result = {
        let ps_script = r#"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WinTitleHelper {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    public static string GetActive() {
        StringBuilder sb = new StringBuilder(256);
        IntPtr h = GetForegroundWindow();
        if (GetWindowText(h, sb, 256) > 0) return sb.ToString();
        return "";
    }
}
"@
$title = [WinTitleHelper]::GetActive() -replace '\|', ' '
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$g.Dispose()
$tw = [Math]::Min(1280, $bounds.Width)
$th = [int]($bounds.Height * ($tw / [double]$bounds.Width))
$resized = New-Object System.Drawing.Bitmap($bmp, $tw, $th)
$bmp.Dispose()
$ms = New-Object System.IO.MemoryStream
$resized.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
$resized.Dispose()
$b64 = [Convert]::ToBase64String($ms.ToArray())
$ms.Dispose()
Write-Output "$($bounds.Width)|$($bounds.Height)|$title|$b64"
"#;

        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", ps_script]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let output = cmd.output().map_err(|e| format!("Screen capture failed: {}", e));

        match output {
            Ok(out) if out.status.success() => {
                let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
                let parts: Vec<&str> = stdout.splitn(4, '|').collect();
                if parts.len() != 4 {
                    Err("Invalid screenshot payload".into())
                } else {
                    let width: i32 = parts[0].parse().unwrap_or(1920);
                    let height: i32 = parts[1].parse().unwrap_or(1080);
                    let title = parts[2].trim().to_string();
                    let b64 = parts[3].trim();
                    Ok(ScreenCapturePayload {
                        width,
                        height,
                        data_url: format!("data:image/jpeg;base64,{}", b64),
                        active_window_title: title,
                    })
                }
            }
            Ok(_) => Err("Screen capture returned non-zero exit code".into()),
            Err(e) => Err(e),
        }
    };

    #[cfg(not(target_os = "windows"))]
    let result: Result<ScreenCapturePayload, String> =
        Err("Screen capture is supported on Windows builds.".into());

    if was_visible {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.show();
        }
    }

    result
}

#[tauri::command]
fn native_mouse_action(
    state: tauri::State<'_, PilotGuardState>,
    action: String,
    norm_x: i32,
    norm_y: i32,
) -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    let (w, h) = enigo.main_display().unwrap_or((1920, 1080));
    let target_x = ((norm_x.clamp(0, 1000) as f64 / 1000.0) * (w as f64)).round() as i32;
    let target_y = ((norm_y.clamp(0, 1000) as f64 / 1000.0) * (h as f64)).round() as i32;

    // Physical mouse-move kill-switch: if the human moved their mouse > 45px away, abort immediately!
    let (cur_x, cur_y) = enigo.location().unwrap_or((target_x, target_y));
    if let Ok(guard) = state.last_cursor.lock() {
        if let Some((lx, ly)) = *guard {
            let dx = (cur_x - lx).abs();
            let dy = (cur_y - ly).abs();
            if dx > 45 || dy > 45 {
                return Err("Pilot halted immediately: user moved the physical mouse.".into());
            }
        }
    }

    // Smooth interpolated glide (10 steps) so user clearly sees cursor motion
    let steps = 10;
    for s in 1..=steps {
        let t = s as f64 / steps as f64;
        let ix = (cur_x as f64 + (target_x - cur_x) as f64 * t).round() as i32;
        let iy = (cur_y as f64 + (target_y - cur_y) as f64 * t).round() as i32;
        enigo
            .move_mouse(ix, iy, Coordinate::Abs)
            .map_err(|e| e.to_string())?;
        std::thread::sleep(std::time::Duration::from_millis(8));
    }

    if let Ok(mut guard) = state.last_cursor.lock() {
        *guard = Some((target_x, target_y));
    }

    match action.as_str() {
        "click" => {
            enigo
                .button(Button::Left, Direction::Click)
                .map_err(|e| e.to_string())?;
        }
        "double_click" => {
            enigo
                .button(Button::Left, Direction::Click)
                .map_err(|e| e.to_string())?;
            std::thread::sleep(std::time::Duration::from_millis(75));
            enigo
                .button(Button::Left, Direction::Click)
                .map_err(|e| e.to_string())?;
        }
        "right_click" => {
            enigo
                .button(Button::Right, Direction::Click)
                .map_err(|e| e.to_string())?;
        }
        _ => {}
    }

    Ok(())
}

#[tauri::command]
fn native_type_text(text: String) -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    enigo.text(&text).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn native_press_key(key: String) -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    let k = key.trim().to_lowercase();

    if k.starts_with("ctrl+") {
        if let Some(ch) = k.strip_prefix("ctrl+").and_then(|s| s.chars().next()) {
            let _ = enigo.key(Key::Control, Direction::Press);
            let _ = enigo.key(Key::Unicode(ch), Direction::Click);
            let _ = enigo.key(Key::Control, Direction::Release);
            return Ok(());
        }
    }

    if k == "alt+f4" {
        let _ = enigo.key(Key::Alt, Direction::Press);
        let _ = enigo.key(Key::F4, Direction::Click);
        let _ = enigo.key(Key::Alt, Direction::Release);
        return Ok(());
    }

    let mapped = match k.as_str() {
        "enter" | "return" => Key::Return,
        "escape" | "esc" => Key::Escape,
        "tab" => Key::Tab,
        "backspace" => Key::Backspace,
        "space" => Key::Space,
        "up" => Key::UpArrow,
        "down" => Key::DownArrow,
        "left" => Key::LeftArrow,
        "right" => Key::RightArrow,
        "win" | "meta" | "super" => Key::Meta,
        _ => {
            if let Some(ch) = k.chars().next() {
                Key::Unicode(ch)
            } else {
                return Ok(());
            }
        }
    };

    enigo
        .key(mapped, Direction::Click)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn native_scroll(delta: i32) -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    enigo
        .scroll(delta, Axis::Vertical)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn reveal_main_window(app: &AppHandle, emit_wake: bool) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        if emit_wake {
            let _ = app.emit("doom-wake", ());
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PilotGuardState {
            last_cursor: Mutex::new(None),
        })
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--background"]),
        ))
        .invoke_handler(tauri::generate_handler![
            native_get_status,
            native_set_autostart,
            native_hide_to_tray,
            native_reset_pilot_guard,
            native_open_settings,
            native_open_app,
            native_system_action,
            native_capture_screen,
            native_mouse_action,
            native_type_text,
            native_press_key,
            native_scroll,
        ])
        .setup(|app| {
            // Enable Windows Boot Autostart on startup
            let _ = app.autolaunch().enable();

            let show_item = MenuItem::with_id(app, "show", "Open Leander", true, None::<&str>)?;
            let wake_item =
                MenuItem::with_id(app, "wake", "Leander Voice (Alt+Space)", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Leander", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &wake_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Leander is running (Alt+Space to wake)")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => reveal_main_window(app, false),
                    "wake" => reveal_main_window(app, true),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        reveal_main_window(tray.app_handle(), false);
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            let wake_shortcut: Shortcut = "Alt+Space".parse()?;
            let abort_shortcut: Shortcut = "Control+Shift+X".parse()?;
            let _ = app.handle().plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_shortcuts([wake_shortcut, abort_shortcut])?
                    .with_handler(move |app, shortcut, event| {
                        if event.state != ShortcutState::Pressed {
                            return;
                        }
                        if shortcut == &wake_shortcut {
                            reveal_main_window(app, true);
                        } else if shortcut == &abort_shortcut {
                            let _ = app.emit("doom-pilot-abort", ());
                        }
                    })
                    .build(),
            );

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing window minimizes Leander to System Tray so it stays alive in background like a pedometer
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Leander native application");
}
