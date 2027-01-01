fn main() {
    // Declaring the commands creates an "allow-..." permission for each one. Without this,
    // the hosted Leander page is refused every native command.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "native_get_status",
            "native_set_autostart",
            "native_hide_to_tray",
            "native_reset_pilot_guard",
            "native_open_settings",
            "native_open_app",
            "native_system_action",
            "native_capture_screen",
            "native_mouse_action",
            "native_type_text",
            "native_press_key",
            "native_scroll",
        ]),
    ))
    .expect("failed to run tauri-build");
}
