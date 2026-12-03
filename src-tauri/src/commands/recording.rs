use crate::obs::{self, recording as obs_recording, StageRegion};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

/// libobs graphics/window calls must run on the application's main thread.
/// Tauri commands run on the async runtime's worker pool, so every call into
/// `obs::*` is marshalled through `run_on_main_thread` and awaited via a
/// channel, off the async executor thread (`spawn_blocking`) so it doesn't
/// block other commands while it waits.
pub(crate) async fn on_main<T: Send + 'static>(app: &AppHandle, f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(f());
    })
    .map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || rx.recv().map_err(|_| "main-thread task dropped its result".to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "macos")]
fn ns_window_ptr(app: &AppHandle) -> Result<*mut std::ffi::c_void, String> {
    let window = app.get_webview_window("main").ok_or("main window not found")?;
    window.ns_window().map_err(|e| e.to_string())
}

/// Raw pointers aren't `Send`, but this one only ever crosses from the
/// command's calling thread to the main thread via `run_on_main_thread`,
/// which is exactly the hand-off `unsafe impl Send` here vouches for.
#[cfg(target_os = "macos")]
struct SendPtr(*mut std::ffi::c_void);
#[cfg(target_os = "macos")]
unsafe impl Send for SendPtr {}
#[cfg(target_os = "macos")]
impl SendPtr {
    // A real method call (rather than a bare field access) forces the
    // closure below to capture the whole `SendPtr` by move — Rust 2021's
    // disjoint closure captures would otherwise capture only the `.0` field,
    // whose raw-pointer type isn't `Send`, defeating this wrapper entirely.
    fn take(self) -> *mut std::ffi::c_void {
        self.0
    }
}

#[tauri::command]
pub async fn init_recording_engine(app: AppHandle, stage_region: StageRegion) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let ns_view = SendPtr(ns_window_ptr(&app)?);
        on_main(&app, move || unsafe { obs::init_and_attach(ns_view.take(), stage_region) }).await?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, stage_region);
        Err("libobs capture is only implemented on macOS".into())
    }
}

#[tauri::command]
pub async fn resize_stage(app: AppHandle, stage_region: StageRegion) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::resize(stage_region) }).await?
}

fn session_output_dir(app: &AppHandle, output_dir: &str) -> tauri::Result<PathBuf> {
    let dir = if output_dir.is_empty() {
        app.path().app_data_dir()?.join("recordings")
    } else {
        PathBuf::from(output_dir)
    };
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    session_id: String,
    output_dir: String,
    capture_raw: Option<bool>,
    echo_cancellation: Option<bool>,
    noise_suppression: Option<bool>,
) -> Result<(), String> {
    let base_dir = session_output_dir(&app, &output_dir).map_err(|e| e.to_string())?;
    let session_dir = base_dir.join(&session_id);
    let capture_raw_val = capture_raw.unwrap_or(true);
    let echo_val = echo_cancellation.unwrap_or(false);
    let noise_val = noise_suppression.unwrap_or(true);
    let sid = session_id.clone();
    on_main(&app, move || -> Result<(), String> {
        // Apply mic DSP before the encoder starts consuming from it, so the
        // filter is in the chain from frame zero (audit item 6).
        unsafe { obs::set_mic_dsp(noise_val, echo_val)? };
        let res = unsafe { obs_recording::start(&session_dir, &sid, capture_raw_val) };
        if let Err(ref e) = res {
            eprintln!("[start_recording command] Error: {e}");
        }
        res
    })
    .await?
}

#[tauri::command]
pub async fn get_storage_stats(app: AppHandle, output_dir: String) -> Result<obs_recording::StorageStats, String> {
    let dir = session_output_dir(&app, &output_dir).map_err(|e| e.to_string())?;
    obs_recording::get_storage_stats(&dir)
}

#[tauri::command]
pub async fn stop_recording(app: AppHandle) -> Result<obs_recording::RecordingResult, String> {
    // Only the stop signal needs the main thread; the flush wait, release and
    // ffprobe passes run on a blocking worker so the UI thread isn't frozen.
    let (rec, wall_clock_secs) = on_main(&app, move || unsafe { obs_recording::begin_stop() }).await??;
    tauri::async_runtime::spawn_blocking(move || unsafe { obs_recording::finalize(rec, wall_clock_secs) })
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pause_recording(app: AppHandle) -> Result<(), String> {
    on_main(&app, move || unsafe { obs_recording::set_paused(true) }).await?
}

#[tauri::command]
pub async fn resume_recording(app: AppHandle) -> Result<(), String> {
    on_main(&app, move || unsafe { obs_recording::set_paused(false) }).await?
}
