/// QuranStream for Android TV.
///
/// There is deliberately nothing here.
///
/// The desktop app's Rust manages a Node server process, a tray icon and
/// browser launches, because that app is an operator console driving a
/// separate display. This one is a viewer: it shows a setup screen, then plays
/// a recitation over a design. All of that is HTML reading files bundled into
/// the APK, so Rust has no work to do beyond opening the webview.
///
/// Keeping it empty is the point — no commands means no IPC surface, and no
/// plugins means no permissions to get wrong.
///
/// One thing worth knowing if this ever grows: the desktop app refuses to
/// render scripture in its own webview because WebKitGTK misplaces the Arabic
/// combining marks (see ../../../src-tauri/src/lib.rs). That is a Linux/GTK
/// bug; Android's webview is Chromium, which renders them correctly.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running QuranStream TV");
}
