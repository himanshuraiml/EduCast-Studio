mod commands;

use commands::recording::*;
use commands::captions::*;
use commands::export::*;
use commands::models::*;
use commands::slides::*;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            // Recording
            start_recording,
            pause_recording,
            resume_recording,
            stop_recording,
            save_recording_chunk,
            // Captions
            list_whisper_models,
            start_caption_sidecar,
            stop_caption_sidecar,
            // Export
            start_export,
            cancel_export,
            // Models (Phase 2)
            download_whisper_model,
            delete_whisper_model,
            // Slide control
            slide_next,
            slide_prev,
            detect_presentation_apps,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
