use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use serde::Serialize;
use std::process::Command;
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
fn native_open_app(app_name: String) -> Result<String, String> {
    let clean = app_name.trim().to_lowercase();
    if clean.is_empty() {
        return Err("App name is empty".into());
    }

    let target: &str = match clean.as_str() {
        "chrome" | "google chrome" => "chrome",
        "edge" | "microsoft edge" => "msedge",
        "vs code" | "vscode" | "visual studio code" | "code" => "code",
        "notepad" => "notepad",
        "calculator" | "calc" => "calc",
        "paint" => "mspaint",
        "explorer" | "file explorer" | "files" => "explorer",
        "cmd" | "terminal" | "powershell" => "powershell",
        "settings" => "ms-settings:",
        "spotify" => "spotify:",
        "whatsapp" => "whatsapp:",
        "youtube" => "https://www.youtube.com",
        "gmail" | "mail" => "https://mail.google.com",
        "chatgpt" => "https://chatgpt.com",
        _ => clean.as_str(),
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

    Ok(format!("Executed {}", act))
}

#[tauri::command]
fn native_capture_screen() -> Result<ScreenCapturePayload, String> {
    #[cfg(target_os = "windows")]
    {
        let ps_script = r#"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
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
Write-Output "$($bounds.Width)|$($bounds.Height)|$b64"
"#;

        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", ps_script]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let output = cmd.output().map_err(|e| format!("Screen capture failed: {}", e))?;

        if !output.status.success() {
            return Err("PowerShell screen capture returned error".into());
        }

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let parts: Vec<&str> = stdout.splitn(3, '|').collect();
        if parts.len() != 3 {
            return Err("Invalid screenshot payload".into());
        }
        let width: i32 = parts[0].parse().unwrap_or(1920);
        let height: i32 = parts[1].parse().unwrap_or(1080);
        let b64 = parts[2].trim();

        return Ok(ScreenCapturePayload {
            width,
            height,
            data_url: format!("data:image/jpeg;base64,{}", b64),
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Screen capture is supported on Windows builds.".into())
    }
}

#[tauri::command]
fn native_mouse_action(action: String, norm_x: i32, norm_y: i32) -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    let (w, h) = enigo.main_display().unwrap_or((1920, 1080));
    let px = ((norm_x.clamp(0, 1000) as f64 / 1000.0) * (w as f64)).round() as i32;
    let py = ((norm_y.clamp(0, 1000) as f64 / 1000.0) * (h as f64)).round() as i32;

    enigo
        .move_mouse(px, py, Coordinate::Abs)
        .map_err(|e| e.to_string())?;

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
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--background"]),
        ))
        .invoke_handler(tauri::generate_handler![
            native_get_status,
            native_set_autostart,
            native_open_app,
            native_system_action,
            native_capture_screen,
            native_mouse_action,
            native_type_text,
            native_press_key,
            native_scroll,
        ])
        .setup(|app| {
            // Enable Windows Boot Autostart on first launch so DOOM wakes after restart
            let _ = app.autolaunch().enable();

            // System Tray with Show, Voice Wake & Quit
            let show_item = MenuItem::with_id(app, "show", "Open DOOM", true, None::<&str>)?;
            let wake_item =
                MenuItem::with_id(app, "wake", "Jarvis Voice (Alt+Space)", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit DOOM", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &wake_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("DOOM — Apex AI Studio (Alt+Space to wake)")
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

            // Global Hotkeys: Alt+Space wakes DOOM + Jarvis Voice; Ctrl+Shift+X aborts OS Pilot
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
            // Closing window minimizes DOOM to System Tray so voice & Alt+Space keep running
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running DOOM native application");
}
