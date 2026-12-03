mod commands;
mod obs;

use commands::audio::*;
use commands::recording::*;
use commands::devices::*;
use commands::captions::*;
use commands::export::*;
use commands::models::*;
use commands::slides::*;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            use tauri::Manager;
            if let Ok(cache_dir) = app.path().app_cache_dir() {
                let _ = std::fs::create_dir_all(cache_dir);
            }
            if let Ok(data_dir) = app.path().app_data_dir() {
                let _ = std::fs::create_dir_all(data_dir);
            }
            Ok(())
        })
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            // Recording
            init_recording_engine,
            resize_stage,
            start_recording,
            pause_recording,
            resume_recording,
            stop_recording,
            get_storage_stats,
            // Devices & Scene (Phase 2/3)
            list_camera_devices,
            list_audio_devices,
            set_camera_source,
            set_camera_visible,
            set_preview_visible,
            set_prompter_visible,
            set_prompter_text,
            get_mic_level,
            apply_scene_layout,
            update_strokes,
            clear_strokes,
            set_spotlight,
            analyze_audio,
            set_laser_pointer,
            set_branding,
            set_media_overlay,
            set_banner_overlay,
            set_audio_dsp,
            set_audio_ducking,
            set_voice_clarity,
            set_camera_bokeh,
            set_eye_contact,
            set_chroma_key,
            set_color_grade,
            set_audio_source,
            set_camera_shape,
            // Audio mixer
            list_audio_inputs,
            add_audio_input,
            remove_audio_input,
            set_audio_input_volume,
            set_audio_input_muted,
            get_audio_levels,
            // Multi-camera
            list_camera_inputs,
            add_camera_input,
            remove_camera_input,
            set_live_camera,
            // Detached teleprompter window
            open_prompter_window,
            close_prompter_window,
            // Captions
            list_whisper_models,
            start_caption_sidecar,
            stop_caption_sidecar,
            // Export
            start_export,
            cancel_export,
            export_will_stream_copy,
            // Models (Phase 2)
            download_whisper_model,
            delete_whisper_model,
            // Slide control
            slide_next,
            slide_prev,
            detect_presentation_apps,
            get_ppt_slides,
            // Screen & Window capture targets
            list_capture_targets,
            set_screen_source,
            set_screen_fit_mode,
            get_local_ip,
            capture_slide_frame,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
