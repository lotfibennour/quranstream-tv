// The Android build links the lib directly; this exists so the same app can be
// run on a desktop during development with `tauri dev`.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    quranstream_tv_lib::run()
}
