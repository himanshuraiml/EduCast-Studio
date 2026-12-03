use crate::obs::{self, devices};
use tauri::{AppHandle, Manager};

// Shares recording.rs's main-thread marshalling helper.
use super::recording::on_main;

#[tauri::command]
pub async fn list_camera_devices() -> Result<Vec<devices::CameraDevice>, String> {
    tauri::async_runtime::spawn_blocking(devices::list_cameras)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_audio_devices() -> Result<Vec<devices::AudioDevice>, String> {
    tauri::async_runtime::spawn_blocking(devices::list_audio_devices)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_camera_source(app: AppHandle, device_uid: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        on_main(&app, move || unsafe { obs::set_camera_source(device_uid) }).await?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, device_uid);
        Err("libobs capture is only implemented on macOS".into())
    }
}

#[tauri::command]
pub async fn set_camera_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_camera_visible(visible) }).await?
}

#[tauri::command]
pub async fn set_preview_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_preview_visible(visible) }).await?
}

#[tauri::command]
pub async fn set_prompter_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_prompter_visible(visible) }).await?
}

#[tauri::command]
pub async fn set_prompter_text(app: AppHandle, text: String) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_prompter_text(text) }).await?
}

#[tauri::command]
pub async fn get_mic_level() -> Result<obs::MicLevel, String> {
    Ok(obs::get_mic_level())
}

/// Mixer inputs: the built-in mic + system audio and any extras.
#[tauri::command]
pub async fn list_audio_inputs() -> Result<Vec<obs::AudioInputInfo>, String> {
    obs::list_audio_inputs()
}

/// Adds an extra microphone (max 3). `kind` "app" is not supported yet.
#[tauri::command]
pub async fn add_audio_input(
    app: AppHandle,
    kind: String,
    device_uid: Option<String>,
    label: Option<String>,
) -> Result<obs::AudioInputInfo, String> {
    // Resolve a display name off the main thread (device enumeration shells out).
    let label = match (label.filter(|l| !l.is_empty()), device_uid.clone()) {
        (Some(l), _) => Some(l),
        (None, Some(uid)) if !uid.is_empty() => tauri::async_runtime::spawn_blocking(move || {
            devices::list_audio_devices()
                .into_iter()
                .find(|d| d.is_input && d.uid.as_deref() == Some(uid.as_str()))
                .map(|d| d.name)
        })
        .await
        .map_err(|e| e.to_string())?,
        _ => None,
    };
    on_main(&app, move || unsafe { obs::add_audio_input(&kind, device_uid, label) }).await?
}

#[tauri::command]
pub async fn remove_audio_input(app: AppHandle, id: String) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::remove_audio_input(&id) }).await?
}

/// `volume` is a linear multiplier, 0..=1.
#[tauri::command]
pub async fn set_audio_input_volume(app: AppHandle, id: String, volume: f32) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_audio_input_volume(&id, volume) }).await?
}

#[tauri::command]
pub async fn set_audio_input_muted(app: AppHandle, id: String, muted: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_audio_input_muted(&id, muted) }).await?
}

/// Per-input peak levels; each call resets the peaks, so exactly one poller
/// may use it (and none may use `get_mic_level` alongside it).
#[tauri::command]
pub async fn get_audio_levels() -> Result<Vec<obs::AudioLevel>, String> {
    obs::get_audio_levels()
}

#[tauri::command]
pub async fn list_camera_inputs() -> Result<Vec<obs::CameraInputInfo>, String> {
    obs::list_camera_inputs()
}

/// Idempotent; the first camera added becomes live. Max 3, not while recording.
#[tauri::command]
pub async fn add_camera_input(app: AppHandle, device_uid: String) -> Result<obs::CameraInputInfo, String> {
    let uid = device_uid.clone();
    let label = tauri::async_runtime::spawn_blocking(move || {
        devices::list_cameras().into_iter().find(|c| c.unique_id == uid).map(|c| c.name)
    })
    .await
    .map_err(|e| e.to_string())?;
    on_main(&app, move || unsafe { obs::add_camera_input(&device_uid, label) }).await?
}

#[tauri::command]
pub async fn remove_camera_input(app: AppHandle, device_uid: String) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::remove_camera_input(&device_uid) }).await?
}

/// Hard cut of the program feed to an already-added camera.
#[tauri::command]
pub async fn set_live_camera(app: AppHandle, device_uid: String) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_live_camera(&device_uid) }).await?
}

/// Opens (or focuses) the detached, always-on-top teleprompter window.
#[tauri::command]
pub async fn open_prompter_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("prompter") {
        win.show().map_err(|e| e.to_string())?;
        win.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }
    tauri::WebviewWindowBuilder::new(&app, "prompter", tauri::WebviewUrl::App("index.html?view=prompter".into()))
        .title("Prompter")
        .inner_size(720.0, 220.0)
        .always_on_top(true)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn close_prompter_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("prompter") {
        win.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn apply_scene_layout(app: AppHandle, items: Vec<obs::SceneItem>) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::apply_scene_layout(items) }).await?
}

#[tauri::command]
pub async fn update_strokes(app: AppHandle, strokes: Vec<obs::Stroke>) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::update_strokes(strokes) }).await?
}

#[tauri::command]
pub async fn clear_strokes(app: AppHandle) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::clear_strokes() }).await?
}

#[tauri::command]
pub async fn set_spotlight(app: AppHandle, active: bool, x: f64, y: f64) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_spotlight(active, x, y) }).await?
}

#[tauri::command]
pub async fn set_laser_pointer(app: AppHandle, active: bool, x: f64, y: f64) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_laser_pointer(active, x, y) }).await?
}

#[tauri::command]
pub async fn list_capture_targets() -> Result<Vec<devices::CaptureTarget>, String> {
    Ok(devices::list_capture_targets())
}

#[tauri::command]
pub async fn set_screen_source(app: AppHandle, kind: String, target_id: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        on_main(&app, move || unsafe { obs::set_screen_source(&kind, target_id) }).await?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, kind, target_id);
        Err("libobs capture is only implemented on macOS".into())
    }
}

/// Creates/updates/removes the branding logo image_source (audit item 4).
#[tauri::command]
pub async fn set_branding(
    app: AppHandle,
    logo_path: Option<String>,
    anchor: String,
    opacity: f64,
    scale: f64,
) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_branding(logo_path, anchor, opacity, scale) }).await?
}

/// Creates/updates/removes the staged media asset image_source overlay.
#[tauri::command]
pub async fn set_media_overlay(
    app: AppHandle,
    image_path: Option<String>,
    anchor: Option<String>,
    scale: Option<f64>,
) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_media_overlay(image_path, anchor, scale) }).await?
}

/// Creates/updates/removes the broadcast banner image_source overlay.
#[tauri::command]
pub async fn set_banner_overlay(
    app: AppHandle,
    image_path: Option<String>,
    anchor: Option<String>,
    x: Option<f32>,
    y: Option<f32>,
    w: Option<f32>,
    h: Option<f32>,
) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_banner_overlay(image_path, anchor, x, y, w, h) }).await?
}

/// Live-applies RNNoise noise suppression to the mic source (audit items 6, 8).
/// `echo_cancellation` is threaded through but is currently a documented
/// no-op — see `obs::set_mic_dsp`'s doc comment.
#[tauri::command]
pub async fn set_audio_dsp(app: AppHandle, noise_suppression: bool, echo_cancellation: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_mic_dsp(noise_suppression, echo_cancellation) }).await?
}

/// Live-applies/removes sidechain-compressor ducking of system audio under
/// the mic (audit item 8).
#[tauri::command]
pub async fn set_audio_ducking(app: AppHandle, enabled: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_audio_ducking(enabled) }).await?
}

/// Live-applies/removes the "Voice Clarity" warm-studio EQ on the mic source.
#[tauri::command]
pub async fn set_voice_clarity(app: AppHandle, enabled: bool) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_voice_clarity(enabled) }).await?
}

/// "Camera Bokeh" backend stub — see `obs::set_camera_bokeh`'s doc comment
/// for why this deliberately returns an error rather than faking success.
#[tauri::command]
pub async fn set_camera_bokeh(enabled: bool) -> Result<(), String> {
    obs::set_camera_bokeh(enabled)
}

/// "Eye Contact" backend stub — see `obs::set_eye_contact`'s doc comment for
/// why this deliberately returns an error rather than faking success.
#[tauri::command]
pub async fn set_eye_contact(enabled: bool) -> Result<(), String> {
    obs::set_eye_contact(enabled)
}

/// Live-applies/removes chroma-key on the camera source (audit item 8).
#[tauri::command]
pub async fn set_chroma_key(app: AppHandle, enabled: bool, similarity: f64, smoothness: f64) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_chroma_key(enabled, similarity, smoothness) }).await?
}

/// Live-applies/removes color grading (+ optional .cube LUT) on the camera
/// source (audit item 8).
#[tauri::command]
pub async fn set_color_grade(
    app: AppHandle,
    enabled: bool,
    brightness: f64,
    contrast: f64,
    saturation: f64,
    lut_path: Option<String>,
) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_color_grade(enabled, brightness, contrast, saturation, lut_path) }).await?
}

/// Hot-swaps the mic source to a resolved CoreAudio device UID, or back to
/// the system default when `device_uid` is `None` (audit item 7).
#[tauri::command]
pub async fn set_audio_source(app: AppHandle, device_uid: Option<String>) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_audio_source(device_uid) }).await?
}

#[tauri::command]
pub async fn set_camera_shape(app: AppHandle, shape: String) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_camera_shape(&shape) }).await?
}

#[tauri::command]
pub async fn set_screen_fit_mode(app: AppHandle, mode: String) -> Result<(), String> {
    on_main(&app, move || unsafe { obs::set_screen_fit_mode(&mode) }).await?
}

#[tauri::command]
pub fn get_local_ip() -> Result<String, String> {
    let socket = std::net::UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
    if socket.connect("8.8.8.8:80").is_ok() {
        if let Ok(local_addr) = socket.local_addr() {
            let ip = local_addr.ip().to_string();
            if !ip.starts_with("127.") {
                return Ok(ip);
            }
        }
    }
    if socket.connect("192.168.1.1:80").is_ok() {
        if let Ok(local_addr) = socket.local_addr() {
            let ip = local_addr.ip().to_string();
            if !ip.starts_with("127.") {
                return Ok(ip);
            }
        }
    }
    Ok("127.0.0.1".into())
}

#[tauri::command]
pub async fn capture_slide_frame(target_id: Option<String>) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        // 1. If an explicit window target_id was passed, check if it's a numeric window ID (not display "0")
        let resolved_wid: Option<String> = if let Some(ref tid) = target_id {
            if tid != "0" && !tid.is_empty() && tid.chars().all(|c| c.is_ascii_digit()) {
                Some(tid.clone())
            } else {
                None
            }
        } else {
            None
        };

        // 2. If no valid window ID was provided, search for active presentation / editor content windows
        let resolved_wid = resolved_wid.or_else(|| {
            let windows = obs::devices::list_windows();
            // Look for presentation / content windows first (PowerPoint Slide Show, Keynote, PDF, VS Code, etc.)
            windows.into_iter().find(|w| w.is_presentation).map(|w| w.id)
        });

        let mut cmd = std::process::Command::new("/usr/sbin/screencapture");
        if let Some(wid) = resolved_wid {
            cmd.args(["-l", &wid, "-o", "-x", "-t", "jpg", "/tmp/educast_live_slide.jpg"]);
        } else {
            cmd.args(["-x", "-t", "jpg", "/tmp/educast_live_slide.jpg"]);
        }

        let output = cmd.output().map_err(|e| e.to_string())?;
        Ok(output.status.success())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = target_id;
        Ok(false)
    }
}

