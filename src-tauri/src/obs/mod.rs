//! libobs capture engine — lifecycle, native preview embedding, and (via
//! `recording`) the encode/output pipeline. See
//! doc/studio_architecture_plan.md Phase 1.
//!
//! macOS only for now (Windows capture is untested in every spike this was
//! ported from and is out of scope until a Windows machine is available).

pub mod devices;
#[cfg(target_os = "macos")]
pub mod embed_macos;
pub mod power_macos;
pub mod recording;
pub mod strokes;
pub mod sys;

// Audio mixer bit assignments — the "three tracks in one file" decision from
// doc/studio_architecture_plan.md section 3.1, expressed as libobs mixer
// routing (a source can be sent to more than one mixer by OR-ing bits).
pub const MIXER_MIX: u32 = 1 << 0; // track 1: mic + system, mixed
pub const MIXER_RAW_MIC: u32 = 1 << 1; // track 2: mic alone
pub const MIXER_RAW_SYSTEM: u32 = 1 << 2; // track 3: system alone

/// Extra audio inputs (additional microphones) each get their own mixer —
/// tracks 4..=6 — on top of the shared mix. libobs has 6 mixers in total.
pub const MAX_EXTRA_AUDIO_INPUTS: usize = 3;
/// First libobs output channel used for extra audio inputs (0 = video,
/// 1 = system audio, 3 = mic).
const EXTRA_AUDIO_FIRST_CHANNEL: u32 = 7;
pub const MAX_CAMERAS: usize = 3;

/// Mixer mask for extra audio slot `n`: the shared mix plus a dedicated
/// mixer (bit 3 + n).
pub(crate) const fn extra_mixer_mask(n: usize) -> u32 {
    MIXER_MIX | (1 << (3 + n))
}

/// 1-based track number as written to `session.json`: 1 = mix, 2 = mic,
/// 3 = system, 4..=6 = extra inputs.
pub(crate) const fn extra_track_number(n: usize) -> u8 {
    4 + n as u8
}

pub(crate) const fn extra_output_channel(n: usize) -> u32 {
    EXTRA_AUDIO_FIRST_CHANNEL + n as u32
}

/// Lowest free extra-audio slot given the slots already in use.
pub(crate) fn next_free_slot(used: &[usize], max: usize) -> Option<usize> {
    (0..max).find(|n| !used.contains(n))
}

/// Pre-fader peak (scaled by 1e6) -> (level 0..1, dBFS clamped -90..0),
/// multiplied by the fader's linear volume so the meter reflects what ends
/// up in the file.
pub(crate) fn peak_to_level(scaled: u64, volume: f32) -> (f32, f32) {
    let peak = (scaled as f32) / 1_000_000.0 * volume.max(0.0);
    let level = peak.clamp(0.0, 1.0);
    let db = if level > 0.00001 { 20.0 * level.log10() } else { -90.0 };
    (level, db.clamp(-90.0, 0.0))
}

use serde::{Deserialize, Serialize};
use std::ffi::{c_void, CString};
use std::path::PathBuf;
use std::sync::Mutex;

pub const FPS: u32 = 30; // matches capture.ts's 1920x1080 @30 request
pub const CANVAS_WIDTH: u32 = 1920;
pub const CANVAS_HEIGHT: u32 = 1080;

/// Normalised rectangle [0.0 .. 1.0]
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// A spatial scene item representation in the active layout
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SceneItem {
    pub source: String, // "screen" | "camera"
    #[serde(rename = "srcRect")]
    pub src_rect: Rect,
    #[serde(rename = "dstRect")]
    pub dst_rect: Rect,
}

/// Normalised point [0.0 .. 1.0] for vector drawing
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

/// Retained vector stroke model
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Stroke {
    pub id: String,
    #[serde(rename = "startMs")]
    pub start_ms: f64,
    #[serde(rename = "endMs")]
    pub end_ms: Option<f64>,
    pub color: String,
    pub width: f64,
    pub points: Vec<Point>,
}

/// An audio source in the mixer. The built-ins have ids "mic" and "system";
/// extras are "audio-<slot+1>".
pub(crate) struct AudioInput {
    pub id: String,
    pub kind: &'static str, // "mic" | "system" | "app"
    pub label: String,
    pub device_uid: Option<String>,
    pub source: *mut c_void,
    pub channel: u32,
    pub track: Option<u8>,
    /// Extra-slot index (None for the built-ins).
    pub slot: Option<usize>,
    /// Pre-fader peak x1e6, written by `audio_probe` from the audio thread.
    /// Boxed so its address (handed to libobs as the callback param) is
    /// stable when the Vec reallocates.
    pub peak: Box<std::sync::atomic::AtomicU64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioInputInfo {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub device_uid: Option<String>,
    pub volume: f32,
    pub muted: bool,
    pub track: Option<u8>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioLevel {
    pub id: String,
    pub level: f32,
    pub db: f32,
}

/// One camera in the scene. Exactly one is "live" (visible in the program
/// feed); the others are hidden scene items that keep capturing so a cut is
/// instant and so each can be recorded as its own raw file.
pub(crate) struct CameraSlot {
    pub uid: String,
    pub label: String,
    pub source: *mut c_void,
    pub item: *mut c_void,
}

#[derive(Debug, Clone, Serialize)]
pub struct CameraInputInfo {
    pub id: String,
    pub label: String,
    pub live: bool,
    pub index: usize,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct MicLevel {
    pub level: f32, // normalized 0.0 .. 1.0
    pub db: f32,    // dBFS (clamped -90.0 .. 0.0)
}

/// A screen-space rectangle in logical points — Stage's `onRegionChange`
/// payload, and the shape `init_recording_engine`/`resize_stage` accept.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct StageRegion {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub(crate) fn cstr(s: &str) -> CString {
    CString::new(s).expect("string contains an interior NUL")
}

/// Where libobs's vendored framework/plugins live. In dev (`cargo
/// run`/`tauri dev`) this is `src-tauri/vendor/obs`, populated by build.rs
/// from a local OBS.app install. In a packaged app, `tauri.conf.json`'s
/// `bundle.macOS.frameworks`/`bundle.resources` embed those same files at
/// Contents/Frameworks and Contents/PlugIns, next to the running executable.
fn vendor_root() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        // Contents/MacOS/<bin> -> Contents/
        if let Some(contents) = exe.parent().and_then(|p| p.parent()) {
            if contents.join("PlugIns").exists() {
                return contents.to_path_buf();
            }
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("vendor/obs")
}

fn frameworks_dir() -> PathBuf {
    vendor_root().join("Frameworks")
}

fn plugins_dir() -> PathBuf {
    vendor_root().join("PlugIns")
}

/// See spikes/obs-preview-spike/FINDINGS.md: `obs_load_all_modules()`'s glob
/// discovery did not reliably find OBS.app's plugins in that environment;
/// explicit `obs_open_module` + `obs_init_module` per bundle works.
unsafe fn load_plugin(bundle_name: &str) -> bool {
    let base = plugins_dir().join(format!("{bundle_name}.plugin/Contents"));
    let path = cstr(base.join("MacOS").join(bundle_name).to_str().unwrap());
    let data = cstr(base.join("Resources").to_str().unwrap());
    let mut module: *mut c_void = std::ptr::null_mut();
    let status = sys::obs_open_module(&mut module as *mut _, path.as_ptr(), data.as_ptr());
    if status != 0 || module.is_null() {
        eprintln!("[obs] obs_open_module({bundle_name}) -> {status} (failed)");
        return false;
    }
    sys::obs_init_module(module)
}

fn load_obs_modules() {
    unsafe {
        load_plugin("mac-capture"); // screen_capture
        load_plugin("mac-avcapture"); // camera sources
        load_plugin("obs-x264"); // software H.264 encoder
        load_plugin("coreaudio-encoder"); // AAC
        load_plugin("obs-ffmpeg"); // ffmpeg_muxer output
        load_plugin("image-source"); // overlays, vector strokes & branding
        load_plugin("mac-videotoolbox"); // hardware H.264 (optional; falls back to x264)
        load_plugin("obs-filters"); // noise suppression (RNNoise) & audio compressor / ducking
        sys::obs_post_load_modules();
    }
}

pub(crate) struct EngineState {
    pub display: *mut c_void,
    pub surface: *mut c_void,
    // Presenter-only teleprompter NSView, layered above `surface` — never
    // referenced by libobs' scene/display, so it's never captured or
    // encoded. See embed_macos::prompter_view_class's doc comment.
    pub prompter_surface: *mut c_void,
    pub laser_surface: *mut c_void,
    #[allow(dead_code)]
    pub ns_window: *mut c_void,
    pub cx: u32,
    pub cy: u32,
    pub scene: *mut c_void,
    pub screen_source: *mut c_void,
    pub screen_item: *mut c_void,
    pub audio_inputs: Vec<AudioInput>,
    pub cameras: Vec<CameraSlot>,
    pub live_camera: Option<String>,
    pub overlay_source: Option<*mut c_void>,
    pub overlay_item: Option<*mut c_void>,
    pub overlay_file: Option<PathBuf>,
    // Retained so update_strokes / clear_strokes can re-render the ink PNG.
    pub last_strokes: Vec<Stroke>,
    // Spotlight lives in its own scene item (a pre-rendered 2x-canvas
    // vignette) that is only moved per mouse event, never re-rasterized.
    // Created lazily on first use; `spotlight_dims` is the canvas size the
    // vignette PNG was generated for.
    pub spotlight_source: Option<*mut c_void>,
    pub spotlight_item: Option<*mut c_void>,
    pub spotlight_dims: Option<(u32, u32)>,
    pub active_layout: Option<Vec<SceneItem>>,
    pub camera_shape: String,
    // Phase 3 branding (audit item 4) — logo image_source overlaid on the
    // scene, mirroring the strokes overlay above.
    pub branding_source: Option<*mut c_void>,
    pub branding_item: Option<*mut c_void>,
    pub media_source: Option<*mut c_void>,
    pub media_item: Option<*mut c_void>,
    pub banner_source: Option<*mut c_void>,
    pub banner_item: Option<*mut c_void>,
    pub screen_fit_mode: String,
}
unsafe impl Send for EngineState {}

impl EngineState {
    fn builtin_audio(&self, id: &str) -> *mut c_void {
        self.audio_inputs.iter().find(|a| a.id == id).map_or(std::ptr::null_mut(), |a| a.source)
    }
    /// The built-in microphone (DSP, ducking sidechain and `set_audio_source` target it).
    pub fn mic_source(&self) -> *mut c_void {
        self.builtin_audio("mic")
    }
    pub fn sys_source(&self) -> *mut c_void {
        self.builtin_audio("system")
    }
    pub fn live_camera_slot(&self) -> Option<&CameraSlot> {
        let uid = self.live_camera.as_deref()?;
        self.cameras.iter().find(|c| c.uid == uid)
    }
    pub fn live_camera_item(&self) -> Option<*mut c_void> {
        self.live_camera_slot().map(|c| c.item)
    }
}

static ENGINE: Mutex<Option<EngineState>> = Mutex::new(None);

/// Audio capture probe callback shared by every audio input. `param` is the
/// input's `AtomicU64` peak (see `AudioInput::peak`).
extern "C" fn audio_probe(
    param: *mut c_void,
    _source: *mut c_void,
    audio: *const sys::audio_data,
    _muted: bool,
) {
    use std::sync::atomic::{AtomicU64, Ordering};
    unsafe {
        if audio.is_null() || param.is_null() {
            return;
        }
        let a = &*audio;
        let plane = a.data[0];
        if plane.is_null() || a.frames == 0 {
            return;
        }
        let samples = std::slice::from_raw_parts(plane as *const f32, a.frames as usize);
        let peak = samples.iter().fold(0.0f32, |acc, s| acc.max(s.abs()));
        let scaled = (peak * 1_000_000.0) as u64;
        (&*(param as *const AtomicU64)).fetch_max(scaled, Ordering::Relaxed);
    }
}

/// Returns the built-in mic's peak amplitude [0.0 .. 1.0] and dBFS level
/// (raw, pre-fader). Swap-resets the mic peak: only one poller may use this
/// or `get_audio_levels`.
pub fn get_mic_level() -> MicLevel {
    use std::sync::atomic::Ordering;
    let scaled = with_engine(|e| {
        e.audio_inputs.iter().find(|a| a.id == "mic").map_or(0, |a| a.peak.swap(0, Ordering::Relaxed))
    })
    .unwrap_or(0);
    let (level, db) = peak_to_level(scaled, 1.0);
    MicLevel { level, db }
}

/// Registers the probe and mixer routing for a freshly created audio source
/// and wraps it as an `AudioInput`.
unsafe fn make_audio_input(
    id: &str,
    kind: &'static str,
    label: &str,
    device_uid: Option<String>,
    source: *mut c_void,
    channel: u32,
    track: Option<u8>,
    slot: Option<usize>,
    mixers: u32,
) -> AudioInput {
    let peak = Box::new(std::sync::atomic::AtomicU64::new(0));
    sys::obs_source_set_audio_mixers(source, mixers);
    sys::obs_source_add_audio_capture_callback(
        source,
        audio_probe,
        &*peak as *const std::sync::atomic::AtomicU64 as *mut c_void,
    );
    AudioInput { id: id.to_string(), kind, label: label.to_string(), device_uid, source, channel, track, slot, peak }
}

unsafe fn audio_info(a: &AudioInput) -> AudioInputInfo {
    AudioInputInfo {
        id: a.id.clone(),
        kind: a.kind.to_string(),
        label: a.label.clone(),
        device_uid: a.device_uid.clone(),
        volume: sys::obs_source_get_volume(a.source),
        muted: sys::obs_source_muted(a.source),
        track: a.track,
    }
}

pub fn list_audio_inputs() -> Result<Vec<AudioInputInfo>, String> {
    with_engine(|e| e.audio_inputs.iter().map(|a| unsafe { audio_info(a) }).collect())
}

/// Adds an extra microphone (tracks 4..=6). Rejected while recording because
/// the track layout is fixed when the encoders are created.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn add_audio_input(
    kind: &str,
    device_uid: Option<String>,
    label: Option<String>,
) -> Result<AudioInputInfo, String> {
    if kind != "mic" {
        return Err(format!("audio input kind \"{kind}\" is not supported yet (only \"mic\")"));
    }
    if recording::is_recording() {
        return Err("cannot add an audio input while recording".into());
    }
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    let used: Vec<usize> = state.audio_inputs.iter().filter_map(|a| a.slot).collect();
    let slot = next_free_slot(&used, MAX_EXTRA_AUDIO_INPUTS)
        .ok_or_else(|| format!("at most {MAX_EXTRA_AUDIO_INPUTS} extra audio inputs are supported"))?;

    let id = format!("audio-{}", slot + 1);
    let uid = device_uid.filter(|u| !u.is_empty());
    let settings = sys::obs_data_create();
    sys::obs_data_set_string(
        settings,
        cstr("device_id").as_ptr(),
        cstr(uid.as_deref().unwrap_or("default")).as_ptr(),
    );
    let source = sys::obs_source_create(
        cstr("coreaudio_input_capture").as_ptr(),
        cstr(&format!("educast-{id}")).as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);
    if source.is_null() {
        return Err("coreaudio_input_capture source creation failed".into());
    }
    let channel = extra_output_channel(slot);
    let label = label.filter(|l| !l.is_empty()).unwrap_or_else(|| format!("Microphone {}", slot + 2));
    let input = make_audio_input(
        &id,
        "mic",
        &label,
        uid,
        source,
        channel,
        Some(extra_track_number(slot)),
        Some(slot),
        extra_mixer_mask(slot),
    );
    sys::obs_set_output_source(channel, source);
    let info = audio_info(&input);
    state.audio_inputs.push(input);
    Ok(info)
}

/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn remove_audio_input(id: &str) -> Result<(), String> {
    if id == "mic" || id == "system" {
        return Err(format!("the built-in \"{id}\" input cannot be removed"));
    }
    if recording::is_recording() {
        return Err("cannot remove an audio input while recording".into());
    }
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    let pos = state
        .audio_inputs
        .iter()
        .position(|a| a.id == id)
        .ok_or_else(|| format!("unknown audio input \"{id}\""))?;
    let input = state.audio_inputs.remove(pos);
    sys::obs_set_output_source(input.channel, std::ptr::null_mut());
    sys::obs_source_remove_audio_capture_callback(
        input.source,
        audio_probe,
        &*input.peak as *const std::sync::atomic::AtomicU64 as *mut c_void,
    );
    sys::obs_source_release(input.source);
    Ok(())
}

#[cfg(target_os = "macos")]
fn find_input<'a>(state: &'a EngineState, id: &str) -> Result<&'a AudioInput, String> {
    state.audio_inputs.iter().find(|a| a.id == id).ok_or_else(|| format!("unknown audio input \"{id}\""))
}

/// Linear volume multiplier, clamped to 0..=1.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_audio_input_volume(id: &str, volume: f32) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    let input = find_input(state, id)?;
    sys::obs_source_set_volume(input.source, if volume.is_finite() { volume.clamp(0.0, 1.0) } else { 1.0 });
    Ok(())
}

/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_audio_input_muted(id: &str, muted: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    let input = find_input(state, id)?;
    sys::obs_source_set_muted(input.source, muted);
    Ok(())
}

/// Swap-resets every input's peak. Pre-fader peak is scaled by the input's
/// volume so the meter reflects what is recorded; it is not silenced by mute
/// (so "speaking while muted" still shows).
pub fn get_audio_levels() -> Result<Vec<AudioLevel>, String> {
    use std::sync::atomic::Ordering;
    with_engine(|e| {
        e.audio_inputs
            .iter()
            .map(|a| {
                let scaled = a.peak.swap(0, Ordering::Relaxed);
                let volume = unsafe { sys::obs_source_get_volume(a.source) };
                let (level, db) = peak_to_level(scaled, volume);
                AudioLevel { id: a.id.clone(), level, db }
            })
            .collect()
    })
}

extern "C" fn draw_main_texture(_param: *mut c_void, cx: u32, cy: u32) {
    unsafe {
        if cx == 0 || cy == 0 {
            return;
        }
        let target_aspect = CANVAS_WIDTH as f32 / CANVAS_HEIGHT as f32; // 16.0 / 9.0
        let current_aspect = cx as f32 / cy as f32;

        let (draw_w, draw_h, offset_x, offset_y) = if current_aspect > target_aspect {
            let h = cy as f32;
            let w = h * target_aspect;
            let x = (cx as f32 - w) * 0.5;
            (w, h, x, 0.0)
        } else {
            let w = cx as f32;
            let h = w / target_aspect;
            let y = (cy as f32 - h) * 0.5;
            (w, h, 0.0, y)
        };

        let sx = draw_w / CANVAS_WIDTH as f32;
        let sy = draw_h / CANVAS_HEIGHT as f32;

        sys::gs_matrix_push();
        if offset_x > 0.0 || offset_y > 0.0 {
            sys::gs_matrix_translate3f(offset_x, offset_y, 0.0);
        }
        sys::gs_matrix_scale3f(sx, sy, 1.0);
        sys::obs_render_main_texture();
        sys::gs_matrix_pop();
    }
}

/// Teleprompter rect as a proportion of the stage region: centered near the
/// top, mirroring the old (native-surface-occluded, since removed) CSS
/// overlay's ~47%-width top-center placement.
fn prompter_rect(region: &StageRegion) -> (f64, f64, f64, f64) {
    let w = region.w * 0.5;
    let h = region.h * 0.22;
    let x = region.x + (region.w - w) / 2.0;
    let y = region.y + region.h * 0.03;
    (x, y, w, h)
}

/// Must run on the main thread (AppKit view creation and libobs graphics
/// calls both require it). Idempotent: a second call just re-attaches the
/// native surface at the new region rather than re-initialising libobs.
///
/// # Safety
#[cfg(target_os = "macos")]
pub mod screen_capture_permission {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGPreflightScreenCaptureAccess() -> bool;
        fn CGRequestScreenCaptureAccess() -> bool;
    }

    /// True if granted. Otherwise triggers the system prompt (once per launch) and returns false.
    pub fn ensure() -> bool {
        unsafe { CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() }
    }

    pub fn granted() -> bool {
        unsafe { CGPreflightScreenCaptureAccess() }
    }
}

/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn init_and_attach(ns_window: *mut c_void, region: StageRegion) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();

    if let Some(state) = guard.as_mut() {
        embed_macos::resize_native_surface(state.surface, region.x, region.y, region.w, region.h);
        embed_macos::set_surface_visible(state.surface, true);
        let (px, py, pw, ph) = prompter_rect(&region);
        embed_macos::resize_native_surface(state.prompter_surface, px, py, pw, ph);
        embed_macos::resize_native_surface(state.laser_surface, region.x, region.y, region.w, region.h);
        embed_macos::set_surface_visible(state.laser_surface, true);
        let scale = embed_macos::get_surface_scale(state.surface);
        let dw = ((region.w * scale).round() as u32).max(1);
        let dh = ((region.h * scale).round() as u32).max(1);
        sys::obs_display_resize(state.display, dw, dh);
        return Ok(());
    }

    // ScreenCaptureKit silently finds no displays/windows without Screen Recording
    // permission ("Invalid target display ID"), leaving the slide/screen layer blank.
    // Ask explicitly so macOS shows its prompt instead of failing quietly.
    if !screen_capture_permission::ensure() {
        eprintln!("[init_and_attach] Screen Recording permission not granted; screen capture will be blank until it is enabled in System Settings and the app is relaunched");
    }

    let surface = embed_macos::attach_native_surface(ns_window, region.x, region.y, region.w, region.h);
    let (px, py, pw, ph) = prompter_rect(&region);
    let prompter_surface = embed_macos::attach_prompter_view(ns_window, px, py, pw, ph);
    let laser_surface = embed_macos::attach_laser_view(ns_window, region.x, region.y, region.w, region.h);

    let locale = cstr("en-US");
    let ok = sys::obs_startup(locale.as_ptr(), std::ptr::null(), std::ptr::null_mut());
    if !ok {
        return Err("obs_startup failed".into());
    }

    load_obs_modules();

    let module = cstr(frameworks_dir().join("libobs-metal.dylib").to_str().unwrap());
    let mut ovi = sys::obs_video_info {
        graphics_module: module.as_ptr(),
        fps_num: FPS,
        fps_den: 1,
        base_width: CANVAS_WIDTH,
        base_height: CANVAS_HEIGHT,
        output_width: CANVAS_WIDTH,
        output_height: CANVAS_HEIGHT,
        output_format: sys::VIDEO_FORMAT_NV12,
        adapter: 0,
        gpu_conversion: true,
        colorspace: sys::VIDEO_CS_709,
        range: sys::VIDEO_RANGE_DEFAULT,
        scale_type: sys::OBS_SCALE_BICUBIC,
    };
    let reset = sys::obs_reset_video(&mut ovi as *mut _);
    if reset != 0 {
        return Err(format!("obs_reset_video failed ({reset})"));
    }

    // See sys.rs's obs_audio_info doc comment: must run unconditionally, or
    // screen_capture segfaults the moment the OS hands it a system-audio
    // sample, even with no audio encoder attached.
    let audio_info = sys::obs_audio_info { samples_per_sec: 48000, speakers: sys::SPEAKERS_STEREO };
    sys::obs_reset_audio(&audio_info as *const _);

    let src_settings = sys::obs_data_create();
    sys::obs_data_set_int(src_settings, cstr("type").as_ptr(), 0);
    sys::obs_data_set_int(src_settings, cstr("display").as_ptr(), 0);
    sys::obs_data_set_bool(src_settings, cstr("show_cursor").as_ptr(), true);
    sys::obs_data_set_bool(src_settings, cstr("hide_obs").as_ptr(), true);
    let screen_source = sys::obs_source_create(
        cstr("screen_capture").as_ptr(),
        cstr("educast-screen").as_ptr(),
        src_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(src_settings);
    if screen_source.is_null() {
        return Err("screen_capture source creation failed".into());
    }
    // Every source defaults to audio_mixers = 0xFF (libobs/obs-source.c:260).
    // screen_capture's ScreenCaptureKit backend bundles system audio, which
    // would otherwise land on all three tracks below; the dedicated
    // sys_source is the single, deliberate system-audio path, so exclude
    // this copy entirely rather than let the default stand.
    sys::obs_source_set_audio_mixers(screen_source, 0);

    let scene = sys::obs_scene_create(cstr("educast-scene").as_ptr());
    let screen_item = sys::obs_scene_add(scene, screen_source);
    let bounds = sys::vec2 { x: CANVAS_WIDTH as f32, y: CANVAS_HEIGHT as f32 };
    sys::obs_sceneitem_set_bounds_type(screen_item, sys::OBS_BOUNDS_SCALE_OUTER);
    sys::obs_sceneitem_set_bounds_alignment(screen_item, sys::OBS_ALIGN_CENTER);
    sys::obs_sceneitem_set_bounds(screen_item, &bounds as *const _);
    let pos = sys::vec2 { x: 0.0, y: 0.0 };
    sys::obs_sceneitem_set_pos(screen_item, &pos as *const _);
    sys::obs_sceneitem_set_scale_filter(screen_item, sys::OBS_SCALE_LANCZOS);
    let scene_source = sys::obs_scene_get_source(scene);
    sys::obs_set_output_source(0, scene_source);

    // --- mic + system audio, routed to three mixer tracks ---
    let mic_settings = sys::obs_data_create();
    sys::obs_data_set_string(mic_settings, cstr("device_id").as_ptr(), cstr("default").as_ptr());
    let mic_source = sys::obs_source_create(
        cstr("coreaudio_input_capture").as_ptr(),
        cstr("educast-mic").as_ptr(),
        mic_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(mic_settings);
    if mic_source.is_null() {
        return Err("coreaudio_input_capture source creation failed".into());
    }

    let sys_source = sys::obs_source_create(
        cstr("sck_audio_capture").as_ptr(),
        cstr("educast-system-audio").as_ptr(),
        std::ptr::null_mut(),
        std::ptr::null_mut(),
    );
    if sys_source.is_null() {
        return Err("sck_audio_capture source creation failed".into());
    }

    sys::obs_set_output_source(1, sys_source);
    sys::obs_set_output_source(3, mic_source);
    let audio_inputs = vec![
        make_audio_input("mic", "mic", "Microphone", None, mic_source, 3, Some(2), None, MIXER_MIX | MIXER_RAW_MIC),
        make_audio_input(
            "system",
            "system",
            "System Audio",
            None,
            sys_source,
            1,
            Some(3),
            None,
            MIXER_MIX | MIXER_RAW_SYSTEM,
        ),
    ];

    // Annotation / vector strokes overlay setup
    let overlay_dir = std::env::temp_dir().join("educast_overlay");
    let _ = std::fs::create_dir_all(&overlay_dir);
    let overlay_file = overlay_dir.join("strokes.png");
    let blank_png = strokes::create_blank_png(CANVAS_WIDTH, CANVAS_HEIGHT);
    let _ = std::fs::write(&overlay_file, blank_png);

    let overlay_settings = sys::obs_data_create();
    sys::obs_data_set_string(
        overlay_settings,
        cstr("file").as_ptr(),
        cstr(overlay_file.to_str().unwrap()).as_ptr(),
    );
    sys::obs_data_set_bool(overlay_settings, cstr("unload").as_ptr(), false);
    let overlay_source = sys::obs_source_create(
        cstr("image_source").as_ptr(),
        cstr("educast-strokes-overlay").as_ptr(),
        overlay_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(overlay_settings);
    let overlay_item = if !overlay_source.is_null() {
        sys::obs_source_set_audio_mixers(overlay_source, 0);
        let item = sys::obs_scene_add(scene, overlay_source);
        let pos = sys::vec2 { x: 0.0, y: 0.0 };
        let bounds = sys::vec2 { x: CANVAS_WIDTH as f32, y: CANVAS_HEIGHT as f32 };
        sys::obs_sceneitem_set_bounds_type(item, sys::OBS_BOUNDS_STRETCH);
        sys::obs_sceneitem_set_bounds(item, &bounds as *const _);
        sys::obs_sceneitem_set_pos(item, &pos as *const _);
        sys::obs_sceneitem_set_order(item, sys::OBS_ORDER_MOVE_TOP);
        Some(item)
    } else {
        None
    };

    let scale = embed_macos::get_surface_scale(surface);
    let display_cx = ((region.w * scale).round() as u32).max(1);
    let display_cy = ((region.h * scale).round() as u32).max(1);

    let init_data = sys::gs_init_data {
        window: sys::gs_window { view: surface },
        cx: display_cx,
        cy: display_cy,
        num_backbuffers: 2,
        format: sys::GS_BGRA,
        zsformat: sys::GS_ZS_NONE,
        adapter: 0,
    };
    let display = sys::obs_display_create(&init_data as *const _, 0x00000000);
    if display.is_null() {
        return Err("obs_display_create returned null".into());
    }
    sys::obs_display_add_draw_callback(display, draw_main_texture, std::ptr::null_mut());

    // Connect primary camera feed automatically if hardware is detected
    let mut cameras: Vec<CameraSlot> = Vec::new();
    let mut live_camera: Option<String> = None;
    if let Some(first) = devices::list_cameras().first() {
        match create_camera_slot(scene, &first.unique_id, &first.name, "circle") {
            Ok(slot) => {
                place_camera_item(CANVAS_WIDTH as f32, CANVAS_HEIGHT as f32, None, slot.item, slot.source, "circle");
                sys::obs_sceneitem_set_visible(slot.item, true);
                live_camera = Some(slot.uid.clone());
                cameras.push(slot);
            }
            Err(e) => eprintln!("[obs] primary camera unavailable: {e}"),
        }
    }

    *guard = Some(EngineState {
        display,
        surface,
        prompter_surface,
        laser_surface,
        ns_window,
        cx: CANVAS_WIDTH,
        cy: CANVAS_HEIGHT,
        scene,
        screen_source,
        screen_item,
        audio_inputs,
        cameras,
        live_camera,
        overlay_source: if overlay_source.is_null() { None } else { Some(overlay_source) },
        overlay_item,
        overlay_file: Some(overlay_file),
        last_strokes: Vec::new(),
        spotlight_source: None,
        spotlight_item: None,
        spotlight_dims: None,
        active_layout: None,
        camera_shape: "circle".to_string(),
        branding_source: None,
        branding_item: None,
        media_source: None,
        media_item: None,
        banner_source: None,
        banner_item: None,
        screen_fit_mode: "fill".to_string(),
    });
    Ok(())
}

/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn resize(region: StageRegion) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let Some(state) = guard.as_mut() else {
        return Err("engine not initialised".into());
    };

    embed_macos::resize_native_surface(state.surface, region.x, region.y, region.w, region.h);
    let (px, py, pw, ph) = prompter_rect(&region);
    embed_macos::resize_native_surface(state.prompter_surface, px, py, pw, ph);
    embed_macos::resize_native_surface(state.laser_surface, region.x, region.y, region.w, region.h);
    let scale = embed_macos::get_surface_scale(state.surface);
    let dw = ((region.w * scale).round() as u32).max(1);
    let dh = ((region.h * scale).round() as u32).max(1);
    sys::obs_display_resize(state.display, dw, dh);

    Ok(())
}

/// Sets native preview surface visibility (hidden when modals are open)
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_preview_visible(visible: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    if let Some(state) = guard.as_ref() {
        embed_macos::set_surface_visible(state.surface, visible);
        embed_macos::set_surface_visible(state.laser_surface, visible);
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_preview_visible(_visible: bool) -> Result<(), String> {
    Ok(())
}

/// Shows, updates, or hides the presenter laser pointer dot over the presentation.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_laser_pointer(active: bool, x: f64, y: f64) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    embed_macos::set_laser_pos(state.laser_surface, active, x, y);
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_laser_pointer(_active: bool, _x: f64, _y: f64) -> Result<(), String> {
    let _ = (active, x, y);
    Ok(())
}

/// Shows/hides the presenter-only teleprompter overlay (never captured —
/// see `EngineState::prompter_surface`'s doc comment).
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_prompter_visible(visible: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    if let Some(state) = guard.as_ref() {
        embed_macos::set_surface_visible(state.prompter_surface, visible);
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_prompter_visible(_visible: bool) -> Result<(), String> {
    Ok(())
}

/// Replaces the teleprompter's displayed script text.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_prompter_text(text: String) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    if let Some(state) = guard.as_ref() {
        embed_macos::set_prompter_text(state.prompter_surface, &text);
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_prompter_text(_text: String) -> Result<(), String> {
    Ok(())
}

pub(crate) fn with_engine<T>(f: impl FnOnce(&EngineState) -> T) -> Result<T, String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised — call init_recording_engine first")?;
    Ok(f(state))
}

/// Applies a spatial scene layout to libobs: scales, bounds, crops, and
/// orders screen and camera items.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn apply_scene_layout(items: Vec<SceneItem>) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    state.active_layout = Some(items.clone());

    let cx = state.cx as f32;
    let cy = state.cy as f32;

    let mut screen_found = false;
    let mut camera_found = false;

    for item in &items {
        if item.source == "screen" {
            screen_found = true;
            sys::obs_sceneitem_set_visible(state.screen_item, true);
            let pos = sys::vec2 {
                x: (item.dst_rect.x as f32 * cx).round(),
                y: (item.dst_rect.y as f32 * cy).round(),
            };
            let bounds = sys::vec2 {
                x: (item.dst_rect.w as f32 * cx).round(),
                y: (item.dst_rect.h as f32 * cy).round(),
            };
            let bounds_type = if state.screen_fit_mode == "fit" {
                sys::OBS_BOUNDS_SCALE_INNER
            } else {
                sys::OBS_BOUNDS_SCALE_OUTER
            };
            sys::obs_sceneitem_set_bounds_type(state.screen_item, bounds_type);
            sys::obs_sceneitem_set_bounds_alignment(state.screen_item, sys::OBS_ALIGN_CENTER);
            sys::obs_sceneitem_set_bounds(state.screen_item, &bounds as *const _);
            sys::obs_sceneitem_set_pos(state.screen_item, &pos as *const _);

            let sw = sys::obs_source_get_width(state.screen_source) as f32;
            let sh = sys::obs_source_get_height(state.screen_source) as f32;
            if sw > 0.0 && sh > 0.0 {
                let crop = sys::obs_sceneitem_crop {
                    left: (item.src_rect.x as f32 * sw).max(0.0) as std::os::raw::c_int,
                    top: (item.src_rect.y as f32 * sh).max(0.0) as std::os::raw::c_int,
                    right: ((1.0 - (item.src_rect.x + item.src_rect.w)) as f32 * sw).max(0.0) as std::os::raw::c_int,
                    bottom: ((1.0 - (item.src_rect.y + item.src_rect.h)) as f32 * sh).max(0.0) as std::os::raw::c_int,
                };
                sys::obs_sceneitem_set_crop(state.screen_item, &crop as *const _);
            }
        } else if item.source == "camera" {
            // Lazy-create the first camera if none is instantiated yet
            ensure_first_camera(state);
            if let Some((cam_item, cam_source)) = state.live_camera_slot().map(|c| (c.item, c.source)) {
                camera_found = true;
                sys::obs_sceneitem_set_visible(cam_item, true);
                place_camera_item(cx, cy, Some(item), cam_item, cam_source, &state.camera_shape);
            }
        }
    }

    if !screen_found {
        sys::obs_sceneitem_set_visible(state.screen_item, false);
    }
    if !camera_found {
        if let Some(cam_item) = state.live_camera_item() {
            sys::obs_sceneitem_set_visible(cam_item, false);
        }
    }
    // Non-live cameras never show in the program feed.
    for cam in state.cameras.iter().filter(|c| Some(&c.uid) != state.live_camera.as_ref()) {
        sys::obs_sceneitem_set_visible(cam.item, false);
    }

    raise_top_layers(state);

    Ok(())
}

/// Creates a camera source + (hidden, unplaced) scene item for `uid`. The
/// source is excluded from every audio mixer (camera audio is never wanted).
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn create_camera_slot(scene: *mut c_void, uid: &str, label: &str, shape: &str) -> Result<CameraSlot, String> {
    let cam_settings = sys::obs_data_create();
    sys::obs_data_set_string(cam_settings, cstr("device").as_ptr(), cstr(uid).as_ptr());
    sys::obs_data_set_bool(cam_settings, cstr("enable_audio").as_ptr(), false);
    let source = sys::obs_source_create(
        cstr("macos-avcapture").as_ptr(),
        cstr(&format!("educast-camera-{uid}")).as_ptr(),
        cam_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(cam_settings);
    if source.is_null() {
        return Err(format!("macos-avcapture source creation failed for device {uid}"));
    }
    sys::obs_source_set_audio_mixers(source, 0);
    let item = sys::obs_scene_add(scene, source);
    if item.is_null() {
        sys::obs_source_release(source);
        return Err(format!("adding camera {uid} to the scene failed"));
    }
    sys::obs_sceneitem_set_visible(item, false);
    let _ = apply_camera_mask(source, shape);
    Ok(CameraSlot { uid: uid.to_string(), label: label.to_string(), source, item })
}

/// Positions a camera scene item for the active layout's camera rect, or a
/// default bottom-right PiP when no layout is active. Reapplies the shape mask
/// (it is sized to the source) and puts the item above the screen.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn place_camera_item(cx: f32, cy: f32, layout: Option<&SceneItem>, item: *mut c_void, source: *mut c_void, shape: &str) {
    let (pos, bounds, crop_rect) = match layout {
        Some(l) => (
            sys::vec2 { x: (l.dst_rect.x as f32 * cx).round(), y: (l.dst_rect.y as f32 * cy).round() },
            sys::vec2 { x: (l.dst_rect.w as f32 * cx).round(), y: (l.dst_rect.h as f32 * cy).round() },
            Some(l.src_rect),
        ),
        None => {
            let pip_w = cx * 0.22;
            let pip_h = cy * 0.22;
            (
                sys::vec2 { x: cx - pip_w - 24.0, y: cy - pip_h - 24.0 },
                sys::vec2 { x: pip_w, y: pip_h },
                None,
            )
        }
    };
    sys::obs_sceneitem_set_bounds_type(item, sys::OBS_BOUNDS_SCALE_INNER);
    sys::obs_sceneitem_set_bounds(item, &bounds as *const _);
    sys::obs_sceneitem_set_pos(item, &pos as *const _);
    sys::obs_sceneitem_set_order(item, sys::OBS_ORDER_MOVE_TOP);

    let sw = sys::obs_source_get_width(source) as f32;
    let sh = sys::obs_source_get_height(source) as f32;
    let crop = match crop_rect {
        Some(r) if sw > 0.0 && sh > 0.0 => sys::obs_sceneitem_crop {
            left: (r.x as f32 * sw).max(0.0) as std::os::raw::c_int,
            top: (r.y as f32 * sh).max(0.0) as std::os::raw::c_int,
            right: ((1.0 - (r.x + r.w)) as f32 * sw).max(0.0) as std::os::raw::c_int,
            bottom: ((1.0 - (r.y + r.h)) as f32 * sh).max(0.0) as std::os::raw::c_int,
        },
        _ => sys::obs_sceneitem_crop::default(),
    };
    sys::obs_sceneitem_set_crop(item, &crop as *const _);
    let _ = apply_camera_mask(source, shape);
}

/// If no camera is instantiated, tries to bring up the first physical one and
/// make it live. Silent no-op when none is available.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn ensure_first_camera(state: &mut EngineState) {
    if !state.cameras.is_empty() {
        return;
    }
    if let Some(first) = devices::list_cameras().first() {
        if let Ok(slot) = create_camera_slot(state.scene, &first.unique_id, &first.name, &state.camera_shape) {
            state.live_camera = Some(slot.uid.clone());
            state.cameras.push(slot);
        }
    }
}

/// Re-stacks media, banner and branding above the camera, then the
/// annotation layers above those.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn raise_top_layers(state: &EngineState) {
    if let Some(media) = state.media_item {
        sys::obs_sceneitem_set_order(media, sys::OBS_ORDER_MOVE_TOP);
    }
    if let Some(banner) = state.banner_item {
        sys::obs_sceneitem_set_order(banner, sys::OBS_ORDER_MOVE_TOP);
    }
    if let Some(branding) = state.branding_item {
        sys::obs_sceneitem_set_order(branding, sys::OBS_ORDER_MOVE_TOP);
    }
    raise_overlay_layers(state);
}

/// Re-rasterizes `state.last_strokes` into the overlay PNG and pushes it to
/// the image_source. The spotlight is a separate scene item and never goes
/// through here.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn push_overlay(state: &EngineState) -> Result<(), String> {
    let overlay_source = state.overlay_source.ok_or("overlay source not available")?;
    let overlay_file = state.overlay_file.as_ref().ok_or("overlay file path not available")?;

    let png_bytes = strokes::render_strokes_to_png(state.cx, state.cy, &state.last_strokes)?;
    let tmp_file = overlay_file.with_extension("tmp.png");
    std::fs::write(&tmp_file, png_bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp_file, overlay_file).map_err(|e| e.to_string())?;

    let settings = sys::obs_data_create();
    sys::obs_data_set_string(settings, cstr("file").as_ptr(), cstr(overlay_file.to_str().unwrap()).as_ptr());
    sys::obs_data_set_bool(settings, cstr("unload").as_ptr(), false);
    sys::obs_source_update(overlay_source, settings);
    sys::obs_data_release(settings);

    if let Some(item) = state.overlay_item {
        sys::obs_sceneitem_set_order(item, sys::OBS_ORDER_MOVE_TOP);
    }

    Ok(())
}

/// Updates vector annotation strokes in libobs overlay.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn update_strokes(strokes_list: Vec<Stroke>) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    state.last_strokes = strokes_list;
    push_overlay(state)
}

/// Clears all vector annotation strokes in libobs overlay (spotlight, if
/// active, is left untouched).
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn clear_strokes() -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    state.last_strokes.clear();
    push_overlay(state)
}

/// Keeps the annotation layers on top of the scene: spotlight dim first,
/// then ink strokes above it.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn raise_overlay_layers(state: &EngineState) {
    if let Some(spot) = state.spotlight_item {
        sys::obs_sceneitem_set_order(spot, sys::OBS_ORDER_MOVE_TOP);
    }
    if let Some(overlay) = state.overlay_item {
        sys::obs_sceneitem_set_order(overlay, sys::OBS_ORDER_MOVE_TOP);
    }
}

/// Writes the 2x-canvas spotlight vignette PNG (once per canvas size) and
/// creates or retargets the dedicated image_source + scene item for it.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn ensure_spotlight_item(state: &mut EngineState) -> Result<*mut c_void, String> {
    let dims = (state.cx, state.cy);
    if let (Some(item), Some(_), Some(d)) = (state.spotlight_item, state.spotlight_source, state.spotlight_dims) {
        if d == dims {
            return Ok(item);
        }
    }

    let dir = std::env::temp_dir().join("educast_overlay");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("spotlight_{}_{}.png", dims.0, dims.1));
    if !file.exists() {
        let png_bytes = strokes::render_spotlight_vignette_png(dims.0, dims.1)?;
        let tmp_file = file.with_extension("tmp.png");
        std::fs::write(&tmp_file, png_bytes).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp_file, &file).map_err(|e| e.to_string())?;
    }

    let settings = sys::obs_data_create();
    sys::obs_data_set_string(settings, cstr("file").as_ptr(), cstr(file.to_str().unwrap()).as_ptr());
    sys::obs_data_set_bool(settings, cstr("unload").as_ptr(), false);
    if let Some(source) = state.spotlight_source {
        sys::obs_source_update(source, settings);
        sys::obs_data_release(settings);
        state.spotlight_dims = Some(dims);
        return state.spotlight_item.ok_or_else(|| "spotlight item missing".to_string());
    }
    let source = sys::obs_source_create(
        cstr("image_source").as_ptr(),
        cstr("educast-spotlight-overlay").as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);
    if source.is_null() {
        return Err("spotlight image_source creation failed".into());
    }
    sys::obs_source_set_audio_mixers(source, 0);
    let item = sys::obs_scene_add(state.scene, source);
    sys::obs_sceneitem_set_visible(item, false);
    state.spotlight_source = Some(source);
    state.spotlight_item = Some(item);
    state.spotlight_dims = Some(dims);
    raise_overlay_layers(state);
    Ok(item)
}

/// Toggles the dimmed spotlight mask, feathered around the given point
/// (normalised 0..1). It is its own scene item (a pre-rendered vignette), so
/// a move only repositions the item. `active: false` hides it; x/y are
/// ignored in that case.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_spotlight(active: bool, x: f64, y: f64) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    if !active {
        if let Some(item) = state.spotlight_item {
            sys::obs_sceneitem_set_visible(item, false);
        }
        return Ok(());
    }
    let item = ensure_spotlight_item(state)?;
    // The vignette is 2x the canvas with its hole at the centre, so the hole
    // lands on the cursor when pos = cursor - canvas_size.
    let pos = sys::vec2 {
        x: (x * state.cx as f64 - state.cx as f64) as f32,
        y: (y * state.cy as f64 - state.cy as f64) as f32,
    };
    sys::obs_sceneitem_set_pos(item, &pos as *const _);
    sys::obs_sceneitem_set_visible(item, true);
    Ok(())
}

/// Makes `uid` the live camera: hides the previous one, places the target with
/// the active layout's camera rect and re-stacks the overlays. Returns whether
/// the live camera actually changed. Does not log a cut.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
unsafe fn activate_camera(state: &mut EngineState, uid: &str) -> Result<bool, String> {
    let (item, source) = state
        .cameras
        .iter()
        .find(|c| c.uid == uid)
        .map(|c| (c.item, c.source))
        .ok_or_else(|| format!("camera {uid} is not added"))?;
    if state.live_camera.as_deref() == Some(uid) {
        return Ok(false);
    }
    if let Some(prev) = state.live_camera_item() {
        sys::obs_sceneitem_set_visible(prev, false);
    }
    state.live_camera = Some(uid.to_string());

    // With a layout active, the camera shows only if that layout has a camera
    // rect; with none (pre-layout), fall back to the default PiP.
    let layout_cam = state.active_layout.as_ref().and_then(|l| l.iter().find(|i| i.source == "camera")).cloned();
    if state.active_layout.is_none() || layout_cam.is_some() {
        place_camera_item(state.cx as f32, state.cy as f32, layout_cam.as_ref(), item, source, &state.camera_shape);
        sys::obs_sceneitem_set_visible(item, true);
    }
    raise_top_layers(state);
    Ok(true)
}

/// Cuts the program feed to camera `uid` (must already be added). Logs a cut
/// to the recording's cut log when one is active.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_live_camera(uid: &str) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    if activate_camera(state, uid)? {
        recording::note_camera_cut(uid);
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn camera_infos(state: &EngineState) -> Vec<CameraInputInfo> {
    state
        .cameras
        .iter()
        .enumerate()
        .map(|(index, c)| CameraInputInfo {
            id: c.uid.clone(),
            label: c.label.clone(),
            live: state.live_camera.as_deref() == Some(c.uid.as_str()),
            index,
        })
        .collect()
}

pub fn list_camera_inputs() -> Result<Vec<CameraInputInfo>, String> {
    #[cfg(target_os = "macos")]
    {
        with_engine(camera_infos)
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok(Vec::new())
    }
}

/// Adds a camera (hidden unless it is the first, which becomes live).
/// Idempotent. Rejected while recording because the raw outputs are created
/// at start.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn add_camera_input(uid: &str, label: Option<String>) -> Result<CameraInputInfo, String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    add_camera_locked(state, uid, label)
}

#[cfg(target_os = "macos")]
unsafe fn add_camera_locked(state: &mut EngineState, uid: &str, label: Option<String>) -> Result<CameraInputInfo, String> {
    if uid.is_empty() {
        return Err("camera device uid is empty".into());
    }
    if !state.cameras.iter().any(|c| c.uid == uid) {
        if recording::is_recording() {
            return Err("cannot add a camera while recording".into());
        }
        if state.cameras.len() >= MAX_CAMERAS {
            return Err(format!("at most {MAX_CAMERAS} cameras are supported"));
        }
        let label = label.filter(|l| !l.is_empty()).unwrap_or_else(|| uid.to_string());
        let slot = create_camera_slot(state.scene, uid, &label, &state.camera_shape)?;
        state.cameras.push(slot);
        if state.live_camera.is_none() {
            activate_camera(state, uid)?;
        }
    }
    camera_infos(state).into_iter().find(|c| c.id == uid).ok_or_else(|| "camera vanished".to_string())
}

/// Removes a camera; if it was live, the first remaining camera takes over.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn remove_camera_input(uid: &str) -> Result<(), String> {
    if recording::is_recording() {
        return Err("cannot remove a camera while recording".into());
    }
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    remove_camera_locked(state, uid)
}

#[cfg(target_os = "macos")]
unsafe fn remove_camera_locked(state: &mut EngineState, uid: &str) -> Result<(), String> {
    let Some(pos) = state.cameras.iter().position(|c| c.uid == uid) else {
        return Ok(());
    };
    let slot = state.cameras.remove(pos);
    sys::obs_sceneitem_remove(slot.item);
    sys::obs_source_release(slot.source);
    if state.live_camera.as_deref() == Some(uid) {
        state.live_camera = None;
        if let Some(next) = state.cameras.first().map(|c| c.uid.clone()) {
            activate_camera(state, &next)?;
        }
    }
    Ok(())
}

/// Legacy single-camera entry point: add-if-missing and make live. `None` /
/// empty resolves to the first physical camera; with no camera at all it tears
/// every camera down.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_camera_source(device_uid: Option<String>) -> Result<(), String> {
    // Resolve before taking the engine lock: enumeration shells out to
    // system_profiler and would otherwise stall the meter poller.
    let (uid, label) = match device_uid {
        Some(ref u) if !u.is_empty() => (Some(u.clone()), None),
        _ => match devices::list_cameras().into_iter().next() {
            Some(c) => (Some(c.unique_id), Some(c.name)),
            None => (None, None),
        },
    };

    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;

    let Some(uid) = uid else {
        // Explicitly turning the camera off
        if recording::is_recording() {
            return Err("cannot remove cameras while recording".into());
        }
        let uids: Vec<String> = state.cameras.iter().map(|c| c.uid.clone()).collect();
        for uid in uids {
            remove_camera_locked(state, &uid)?;
        }
        state.live_camera = None;
        return Ok(());
    };

    add_camera_locked(state, &uid, label)?;
    if activate_camera(state, &uid)? {
        recording::note_camera_cut(&uid);
    }
    Ok(())
}

/// Toggles whether the live camera is visible without destroying/recreating
/// it (spikes/obs-phase2-capture/FINDINGS.md verified this doesn't glitch the
/// encoder or drop frames while actively recording).
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_camera_visible(visible: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    let item = state.live_camera_item().ok_or("no camera source is active")?;
    sys::obs_sceneitem_set_visible(item, visible);
    Ok(())
}

/// Dynamically updates the screen capture source between display and window capture.
/// When switching to a window, target_id is the CGWindowID.
/// When switching to a display, target_id is the display index ("0", "1", ...).
#[cfg(target_os = "macos")]
pub unsafe fn set_screen_source(kind: &str, target_id: Option<String>) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;

    eprintln!("[set_screen_source] Switching screen source: kind={}, target_id={:?}", kind, target_id);

    let settings = sys::obs_data_create();
    if kind == "window" {
        sys::obs_data_set_int(settings, cstr("type").as_ptr(), 1); // window capture
        if let Some(ref id_str) = target_id {
            if let Ok(wid) = id_str.parse::<i64>() {
                sys::obs_data_set_int(settings, cstr("window").as_ptr(), wid);
            }
        }
    } else {
        sys::obs_data_set_int(settings, cstr("type").as_ptr(), 0); // display capture
        let disp = target_id.as_deref().and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
        sys::obs_data_set_int(settings, cstr("display").as_ptr(), disp);
    }
    sys::obs_data_set_bool(settings, cstr("show_cursor").as_ptr(), true);
    sys::obs_data_set_bool(settings, cstr("hide_obs").as_ptr(), true);
    sys::obs_data_set_bool(settings, cstr("show_hidden_windows").as_ptr(), true);
    sys::obs_data_set_bool(settings, cstr("show_empty_names").as_ptr(), true);

    // Remove old screen item and release old source so ScreenCaptureKit rebuilds stream with fresh windows
    if !state.screen_item.is_null() {
        sys::obs_sceneitem_remove(state.screen_item);
        state.screen_item = std::ptr::null_mut();
    }
    if !state.screen_source.is_null() {
        sys::obs_source_release(state.screen_source);
        state.screen_source = std::ptr::null_mut();
    }

    let new_source = sys::obs_source_create(
        cstr("screen_capture").as_ptr(),
        cstr("educast-screen").as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);

    if new_source.is_null() {
        return Err("screen_capture source creation failed".into());
    }
    sys::obs_source_set_audio_mixers(new_source, 0);

    let new_item = sys::obs_scene_add(state.scene, new_source);
    if new_item.is_null() {
        sys::obs_source_release(new_source);
        return Err("adding new screen source to scene failed".into());
    }

    // Set bounds and scaling so window or display fills/fits canvas cleanly
    let bounds = sys::vec2 { x: state.cx as f32, y: state.cy as f32 };
    let bounds_type = if state.screen_fit_mode == "fit" {
        sys::OBS_BOUNDS_SCALE_INNER
    } else {
        sys::OBS_BOUNDS_SCALE_OUTER
    };
    sys::obs_sceneitem_set_bounds_type(new_item, bounds_type);
    sys::obs_sceneitem_set_bounds_alignment(new_item, sys::OBS_ALIGN_CENTER);
    sys::obs_sceneitem_set_bounds(new_item, &bounds as *const _);
    let pos = sys::vec2 { x: 0.0, y: 0.0 };
    sys::obs_sceneitem_set_pos(new_item, &pos as *const _);
    sys::obs_sceneitem_set_scale_filter(new_item, sys::OBS_SCALE_LANCZOS);

    // If a custom layout is active, apply its screen item positioning
    if let Some(ref items) = state.active_layout {
        for layout_item in items {
            if layout_item.source == "screen" {
                let pos = sys::vec2 {
                    x: (layout_item.dst_rect.x as f32 * state.cx as f32).round(),
                    y: (layout_item.dst_rect.y as f32 * state.cy as f32).round(),
                };
                let bounds = sys::vec2 {
                    x: (layout_item.dst_rect.w as f32 * state.cx as f32).round(),
                    y: (layout_item.dst_rect.h as f32 * state.cy as f32).round(),
                };
                sys::obs_sceneitem_set_bounds_type(new_item, bounds_type);
                sys::obs_sceneitem_set_bounds_alignment(new_item, sys::OBS_ALIGN_CENTER);
                sys::obs_sceneitem_set_bounds(new_item, &bounds as *const _);
                sys::obs_sceneitem_set_pos(new_item, &pos as *const _);
                break;
            }
        }
    }

    // Ensure layer ordering: Screen is base layer, Camera is above Screen, Branding, Strokes on top
    sys::obs_sceneitem_set_order(new_item, sys::OBS_ORDER_MOVE_BOTTOM);
    if let Some(cam) = state.live_camera_item() {
        sys::obs_sceneitem_set_order(cam, sys::OBS_ORDER_MOVE_TOP);
    }
    if let Some(brand) = state.branding_item {
        sys::obs_sceneitem_set_order(brand, sys::OBS_ORDER_MOVE_TOP);
    }
    raise_overlay_layers(state);

    state.screen_source = new_source;
    state.screen_item = new_item;

    eprintln!("[set_screen_source] Successfully switched screen source to {}", kind);
    Ok(())
}

/// Configures whether screen content fills all available space ("fill", OBS_BOUNDS_SCALE_OUTER)
/// or fits completely inside letterboxing ("fit", OBS_BOUNDS_SCALE_INNER).
/// Both modes preserve aspect ratio and avoid stretching.
#[cfg(target_os = "macos")]
pub unsafe fn set_screen_fit_mode(mode: &str) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    state.screen_fit_mode = mode.to_string();

    let bounds_type = if mode == "fit" {
        sys::OBS_BOUNDS_SCALE_INNER
    } else {
        sys::OBS_BOUNDS_SCALE_OUTER
    };

    if !state.screen_item.is_null() {
        sys::obs_sceneitem_set_bounds_type(state.screen_item, bounds_type);
        sys::obs_sceneitem_set_bounds_alignment(state.screen_item, sys::OBS_ALIGN_CENTER);
    }
    eprintln!("[set_screen_fit_mode] Set screen fit mode to {}", mode);
    Ok(())
}

// ---------------------------------------------------------------------
// Phase 3 branding + Phase 2b source filters (audit items 4, 6, 7, 8)
// ---------------------------------------------------------------------

/// Pure geometry helper (unit-testable without a live libobs engine):
/// returns the (x, y, w, h) libobs scene-item rect, in pixels, for a logo of
/// `logo_w` x `logo_h` px placed at `anchor` within a `cx` x `cy` canvas,
/// scaled to `scale` fraction of canvas width, with a fixed 24px margin.
pub(crate) fn branding_rect(
    anchor: &str,
    cx: f32,
    cy: f32,
    logo_w: f32,
    logo_h: f32,
    scale: f32,
) -> (f32, f32, f32, f32) {
    let margin = 24.0f32;
    let target_w = (cx * scale.max(0.01)).max(1.0);
    let aspect = if logo_w > 0.0 { logo_h / logo_w } else { 1.0 };
    let target_h = (target_w * aspect).max(1.0);

    let (x, y) = match anchor {
        "top-left" => (margin, margin),
        "top-right" => (cx - target_w - margin, margin),
        "center" => ((cx - target_w) / 2.0, (cy - target_h) / 2.0),
        "bottom-left" => (margin, cy - target_h - margin),
        // "bottom-right" and any unrecognised value
        _ => (cx - target_w - margin, cy - target_h - margin),
    };
    (x.max(0.0), y.max(0.0), target_w, target_h)
}

/// Adds, updates, or removes the branding logo `image_source`. `logo_path ==
/// None` removes it. Mirrors the strokes overlay's image_source pattern
/// above. Positioned per `anchor` ("top-left" | "top-right" | "center" |
/// "bottom-left" | "bottom-right"), sized to `scale` fraction of canvas
/// width, opacity applied via the built-in Color Correction filter's
/// `opacity` property (0..100) since libobs image_source has no native
/// per-item alpha.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_branding(
    logo_path: Option<String>,
    anchor: String,
    opacity: f64,
    scale: f64,
) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;

    // Always tear down first — simplest way to handle "logo changed" and
    // "logo removed" the same as "logo added" (recreate from scratch).
    if let Some(item) = state.branding_item.take() {
        sys::obs_sceneitem_remove(item);
    }
    if let Some(source) = state.branding_source.take() {
        sys::obs_source_release(source);
    }

    let Some(path) = logo_path else {
        return Ok(());
    };
    if !std::path::Path::new(&path).exists() {
        return Err(format!("branding logo file not found: {path}"));
    }

    let settings = sys::obs_data_create();
    sys::obs_data_set_string(settings, cstr("file").as_ptr(), cstr(&path).as_ptr());
    sys::obs_data_set_bool(settings, cstr("unload").as_ptr(), false);
    let source = sys::obs_source_create(
        cstr("image_source").as_ptr(),
        cstr("educast-branding-logo").as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);
    if source.is_null() {
        return Err("image_source creation failed for branding logo".into());
    }
    sys::obs_source_set_audio_mixers(source, 0);

    // Opacity via the built-in Color Correction filter.
    let filter_settings = sys::obs_data_create();
    sys::obs_data_set_double(filter_settings, cstr("opacity").as_ptr(), opacity.clamp(0.0, 1.0) * 100.0);
    let filter = sys::obs_source_create(
        cstr("color_filter").as_ptr(),
        cstr("educast-branding-opacity").as_ptr(),
        filter_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(filter_settings);
    if !filter.is_null() {
        sys::obs_source_filter_add(source, filter);
    }

    let item = sys::obs_scene_add(state.scene, source);
    let sw = sys::obs_source_get_width(source) as f32;
    let sh = sys::obs_source_get_height(source) as f32;
    let (x, y, w, h) = branding_rect(&anchor, state.cx as f32, state.cy as f32, sw.max(1.0), sh.max(1.0), scale as f32);
    sys::obs_sceneitem_set_bounds_type(item, sys::OBS_BOUNDS_SCALE_INNER);
    sys::obs_sceneitem_set_bounds(item, &sys::vec2 { x: w, y: h } as *const _);
    sys::obs_sceneitem_set_pos(item, &sys::vec2 { x, y } as *const _);
    sys::obs_sceneitem_set_order(item, sys::OBS_ORDER_MOVE_TOP);

    state.branding_source = Some(source);
    state.branding_item = Some(item);

    // Keep annotation strokes topmost, above the logo.
    raise_overlay_layers(state);

    Ok(())
}

/// Resolves either a data URL (base64) or a local file path into a valid PathBuf.
/// If input is base64, decodes it into a temporary PNG file on disk for libobs.
fn resolve_image_path(input: &str, prefix: &str) -> Result<PathBuf, String> {
    if input.starts_with("data:") || input.contains(";base64,") {
        let b64_data = if let Some(idx) = input.find(',') {
            &input[idx + 1..]
        } else {
            input
        };
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(b64_data.trim())
            .map_err(|e| format!("failed to decode base64 image: {e}"))?;
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let temp_path = std::env::temp_dir().join(format!("{prefix}_{}_{}.png", std::process::id(), now_ms));
        std::fs::write(&temp_path, &bytes)
            .map_err(|e| format!("failed to write temp overlay image {}: {e}", temp_path.display()))?;
        Ok(temp_path)
    } else {
        let p = PathBuf::from(input);
        if p.exists() {
            Ok(p)
        } else {
            Err(format!("overlay image file not found: {input}"))
        }
    }
}

/// Fallback helper to extract pixel dimensions directly from PNG header if
/// obs_source_get_width/height returns 0 before the first display tick.
fn get_image_dimensions(path: &std::path::Path) -> (f32, f32) {
    if let Ok(file) = std::fs::File::open(path) {
        let decoder = png::Decoder::new(file);
        if let Ok(reader) = decoder.read_info() {
            let info = reader.info();
            return (info.width as f32, info.height as f32);
        }
    }
    (0.0, 0.0)
}

/// Adds/replaces/removes the staged media image_source in the OBS scene.
/// Typically positioned in top-right with aspect-ratio preserved scaling.
#[cfg(target_os = "macos")]
pub unsafe fn set_media_overlay(
    image_path: Option<String>,
    anchor: Option<String>,
    scale: Option<f64>,
) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;

    if let Some(item) = state.media_item.take() {
        sys::obs_sceneitem_remove(item);
    }
    if let Some(source) = state.media_source.take() {
        sys::obs_source_release(source);
    }

    let Some(path_input) = image_path else {
        return Ok(());
    };
    let resolved_path = resolve_image_path(&path_input, "educast_media")?;
    let path_str = resolved_path.to_string_lossy().to_string();

    let settings = sys::obs_data_create();
    sys::obs_data_set_string(settings, cstr("file").as_ptr(), cstr(&path_str).as_ptr());
    sys::obs_data_set_bool(settings, cstr("unload").as_ptr(), false);
    let source = sys::obs_source_create(
        cstr("image_source").as_ptr(),
        cstr("educast-staged-media").as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);
    if source.is_null() {
        return Err("image_source creation failed for media overlay".into());
    }
    sys::obs_source_set_audio_mixers(source, 0);

    let item = sys::obs_scene_add(state.scene, source);
    let mut sw = sys::obs_source_get_width(source) as f32;
    let mut sh = sys::obs_source_get_height(source) as f32;
    if sw <= 0.0 || sh <= 0.0 {
        let (dim_w, dim_h) = get_image_dimensions(&resolved_path);
        if dim_w > 0.0 && dim_h > 0.0 {
            sw = dim_w;
            sh = dim_h;
        } else {
            sw = 800.0;
            sh = 600.0;
        }
    }

    let cx = state.cx as f32;
    let cy = state.cy as f32;
    let anchor_str = anchor.unwrap_or_else(|| "top-right".to_string());
    let scale_mult = scale.unwrap_or(1.0).clamp(0.2, 2.5) as f32;

    let (max_w, max_h) = match anchor_str.as_str() {
        "center" => (cx * 0.70 * scale_mult, cy * 0.70 * scale_mult),
        _ => (cx * 0.38 * scale_mult, cy * 0.45 * scale_mult),
    };

    let aspect = if sh > 0.0 { sw / sh } else { 1.0 };
    let (w, h) = if aspect > (max_w / max_h) {
        (max_w, (max_w / aspect).max(1.0))
    } else {
        ((max_h * aspect).max(1.0), max_h)
    };

    let margin = 44.0;
    let (x, y) = match anchor_str.as_str() {
        "center" => ((cx - w) * 0.5, (cy - h) * 0.5),
        "top-left" => (margin, margin),
        "bottom-right" => (cx - w - margin, cy - h - margin),
        "bottom-left" => (margin, cy - h - margin),
        _ /* "top-right" */ => (cx - w - margin, margin),
    };

    sys::obs_sceneitem_set_bounds_type(item, sys::OBS_BOUNDS_SCALE_INNER);
    sys::obs_sceneitem_set_bounds(item, &sys::vec2 { x: w, y: h } as *const _);
    sys::obs_sceneitem_set_pos(item, &sys::vec2 { x, y } as *const _);
    sys::obs_sceneitem_set_order(item, sys::OBS_ORDER_MOVE_TOP);

    state.media_source = Some(source);
    state.media_item = Some(item);

    // Keep banners, branding, and inking on top
    if let Some(banner) = state.banner_item {
        sys::obs_sceneitem_set_order(banner, sys::OBS_ORDER_MOVE_TOP);
    }
    if let Some(branding) = state.branding_item {
        sys::obs_sceneitem_set_order(branding, sys::OBS_ORDER_MOVE_TOP);
    }
    raise_overlay_layers(state);

    Ok(())
}

/// Adds/replaces/removes the broadcast banner image_source in the OBS scene.
/// Typically positioned bottom-left (lower-third) or top-left (formula pill).
#[cfg(target_os = "macos")]
pub unsafe fn set_banner_overlay(
    image_path: Option<String>,
    anchor: Option<String>,
    x: Option<f32>,
    y: Option<f32>,
    w: Option<f32>,
    h: Option<f32>,
) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;

    if let Some(item) = state.banner_item.take() {
        sys::obs_sceneitem_remove(item);
    }
    if let Some(source) = state.banner_source.take() {
        sys::obs_source_release(source);
    }

    let Some(path_input) = image_path else {
        return Ok(());
    };
    let resolved_path = resolve_image_path(&path_input, "educast_banner")?;
    let path_str = resolved_path.to_string_lossy().to_string();

    let settings = sys::obs_data_create();
    sys::obs_data_set_string(settings, cstr("file").as_ptr(), cstr(&path_str).as_ptr());
    sys::obs_data_set_bool(settings, cstr("unload").as_ptr(), false);
    let source = sys::obs_source_create(
        cstr("image_source").as_ptr(),
        cstr("educast-banner-overlay").as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);
    if source.is_null() {
        return Err("image_source creation failed for banner overlay".into());
    }
    sys::obs_source_set_audio_mixers(source, 0);

    let item = sys::obs_scene_add(state.scene, source);
    let mut sw = sys::obs_source_get_width(source) as f32;
    let mut sh = sys::obs_source_get_height(source) as f32;
    if sw <= 0.0 || sh <= 0.0 {
        let (dim_w, dim_h) = get_image_dimensions(&resolved_path);
        if dim_w > 0.0 && dim_h > 0.0 {
            sw = dim_w;
            sh = dim_h;
        } else {
            // Default 2x banner dimensions
            sw = 1400.0;
            sh = 280.0;
        }
    }

    let cx = state.cx as f32;
    let cy = state.cy as f32;
    let anchor_str = anchor.unwrap_or_else(|| "bottom-left".to_string());

    let (final_w, final_h) = if let (Some(custom_w), Some(custom_h)) = (w, h) {
        (custom_w, custom_h)
    } else {
        // Rendered at 2x HiDPI on frontend canvas: 1400x280 -> 700x140
        (sw * 0.5, sh * 0.5)
    };

    let (final_x, final_y) = if let (Some(custom_x), Some(custom_y)) = (x, y) {
        (custom_x, custom_y)
    } else {
        let margin_x = 48.0;
        let margin_y = 36.0;
        match anchor_str.as_str() {
            "top-left" => (margin_x, margin_y),
            "top-right" => (cx - final_w - margin_x, margin_y),
            "bottom-right" => (cx - final_w - margin_x, cy - final_h - margin_y),
            _ /* "bottom-left" */ => (margin_x, cy - final_h - margin_y),
        }
    };

    sys::obs_sceneitem_set_bounds_type(item, sys::OBS_BOUNDS_SCALE_INNER);
    sys::obs_sceneitem_set_bounds(item, &sys::vec2 { x: final_w, y: final_h } as *const _);
    sys::obs_sceneitem_set_pos(item, &sys::vec2 { x: final_x, y: final_y } as *const _);
    sys::obs_sceneitem_set_order(item, sys::OBS_ORDER_MOVE_TOP);

    state.banner_source = Some(source);
    state.banner_item = Some(item);

    // Keep branding and inking on top
    if let Some(branding) = state.branding_item {
        sys::obs_sceneitem_set_order(branding, sys::OBS_ORDER_MOVE_TOP);
    }
    raise_overlay_layers(state);

    Ok(())
}

/// Adds/removes/updates a named filter on `source`, keyed by `filter_name`.
/// `enabled == false` removes it if present and is a no-op otherwise.
/// `build_settings` is called with a fresh (add) or the filter's existing
/// (update) `obs_data_t*` to set its properties.
unsafe fn ensure_filter(
    source: *mut c_void,
    filter_id: &str,
    filter_name: &str,
    enabled: bool,
    build_settings: impl FnOnce(*mut c_void),
) -> Result<(), String> {
    let existing = sys::obs_source_get_filter_by_name(source, cstr(filter_name).as_ptr());

    if !enabled {
        if !existing.is_null() {
            sys::obs_source_filter_remove(source, existing);
        }
        return Ok(());
    }

    if !existing.is_null() {
        let settings = sys::obs_source_get_settings(existing);
        build_settings(settings);
        sys::obs_source_update(existing, settings);
        sys::obs_data_release(settings);
        return Ok(());
    }

    let settings = sys::obs_data_create();
    build_settings(settings);
    let filter = sys::obs_source_create(
        cstr(filter_id).as_ptr(),
        cstr(filter_name).as_ptr(),
        settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(settings);
    if filter.is_null() {
        return Err(format!("filter creation failed: {filter_id}"));
    }
    sys::obs_source_filter_add(source, filter);
    Ok(())
}

pub(crate) unsafe fn apply_camera_mask(camera_source: *mut c_void, shape: &str) -> Result<(), String> {
    if camera_source.is_null() {
        return Ok(());
    }
    let is_circle = shape == "circle";
    let sw = sys::obs_source_get_width(camera_source);
    let sh = sys::obs_source_get_height(camera_source);
    let (mask_w, mask_h) = if sw > 0 && sh > 0 {
        (sw as u32, sh as u32)
    } else {
        (1920, 1080)
    };

    let overlay_dir = std::env::temp_dir().join("educast_overlay");
    let circle_mask_file = overlay_dir.join(format!("circle_mask_{mask_w}_{mask_h}.png"));
    if !circle_mask_file.exists() {
        let _ = std::fs::create_dir_all(&overlay_dir);
        let _ = std::fs::write(&circle_mask_file, strokes::generate_camera_circle_mask_png(mask_w, mask_h));
    }

    ensure_filter(
        camera_source,
        "mask_filter",
        "educast-camera-mask",
        is_circle,
        |settings| {
            sys::obs_data_set_string(
                settings,
                cstr("image_path").as_ptr(),
                cstr(circle_mask_file.to_str().unwrap()).as_ptr(),
            );
            sys::obs_data_set_string(
                settings,
                cstr("type").as_ptr(),
                cstr("mask_alpha_filter.effect").as_ptr(),
            );
            sys::obs_data_set_bool(settings, cstr("stretch").as_ptr(), true);
        },
    )
}

/// Dynamically sets the camera PiP shape ("circle", "square", "rect").
/// When circle, a circular alpha mask is applied via libobs mask_filter.
/// When square/rect, the mask is removed.
#[cfg(target_os = "macos")]
pub unsafe fn set_camera_shape(shape: &str) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    state.camera_shape = shape.to_string();
    for cam in &state.cameras {
        apply_camera_mask(cam.source, shape)?;
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_camera_shape(_shape: &str) -> Result<(), String> {
    Ok(())
}

/// RNNoise noise suppression on the mic source (audit items 6 & 8). libobs's
/// `noise_suppress_filter` `method` property selects the backend; `"rnnoise"`
/// is the built-in RNNoise model. There is no separate macOS AVCapture/
/// CoreAudio echo-cancellation property exposed through
/// `coreaudio_input_capture`, so `echo_cancellation` is accepted (threaded
/// through the command chain per the audit) but is currently a documented
/// no-op — there is no libobs-level AEC filter to attach on macOS.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_mic_dsp(noise_suppression: bool, _echo_cancellation: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    ensure_filter(state.mic_source(), "noise_suppress_filter", "educast-rnnoise", noise_suppression, |settings| {
        sys::obs_data_set_string(settings, cstr("method").as_ptr(), cstr("rnnoise").as_ptr());
    })
}

/// "Voice Clarity" warm-studio EQ on the mic source: libobs's 3-band
/// `basic_eq_filter` (properties `low`/`mid`/`high`, each a dB gain) shipped
/// in the vendored obs-filters plugin. Curve boosts low end for warmth and
/// gently rolls off highs to reduce sibilance/harshness.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_voice_clarity(enabled: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    ensure_filter(state.mic_source(), "basic_eq_filter", "educast-voice-clarity", enabled, |settings| {
        sys::obs_data_set_double(settings, cstr("low").as_ptr(), 4.0);
        sys::obs_data_set_double(settings, cstr("mid").as_ptr(), 1.0);
        sys::obs_data_set_double(settings, cstr("high").as_ptr(), -3.0);
    })
}

/// Sidechain-compressor audio ducking (audit item 8): system audio ducks
/// under the mic. Attached to the system-audio source with `sidechain_source`
/// pointed at the mic source's name.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_audio_ducking(enabled: bool) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    ensure_filter(state.sys_source(), "compressor_filter", "educast-ducking", enabled, |settings| {
        sys::obs_data_set_string(settings, cstr("sidechain_source").as_ptr(), cstr("educast-mic").as_ptr());
        sys::obs_data_set_double(settings, cstr("ratio").as_ptr(), 8.0);
        sys::obs_data_set_double(settings, cstr("threshold").as_ptr(), -24.0);
        sys::obs_data_set_double(settings, cstr("attack_time").as_ptr(), 1.0);
        sys::obs_data_set_double(settings, cstr("release_time").as_ptr(), 300.0);
        sys::obs_data_set_double(settings, cstr("output_gain").as_ptr(), 0.0);
    })
}

/// Chroma-key on the camera source (audit item 8), as an alternative to the
/// JS segmentation virtual-background path — the frontend is responsible for
/// keeping the two mutually exclusive.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_chroma_key(enabled: bool, similarity: f64, smoothness: f64) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    if state.cameras.is_empty() {
        return if enabled { Err("no camera source is active".into()) } else { Ok(()) };
    }
    // Applied to every camera so the look survives a live cut.
    for cam in &state.cameras {
        ensure_filter(cam.source, "chroma_key_filter", "educast-chroma-key", enabled, |settings| {
            sys::obs_data_set_int(settings, cstr("key_color_type").as_ptr(), 0); // 0 = green
            sys::obs_data_set_double(settings, cstr("similarity").as_ptr(), similarity.clamp(0.0, 1000.0));
            sys::obs_data_set_double(settings, cstr("smoothness").as_ptr(), smoothness.clamp(0.0, 1000.0));
        })?;
    }
    Ok(())
}

/// Color grading on the camera source (audit item 8): brightness/contrast/
/// saturation via the built-in Color Correction filter, plus an optional
/// user-provided `.cube` LUT via the CLUT filter.
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_color_grade(
    enabled: bool,
    brightness: f64,
    contrast: f64,
    saturation: f64,
    lut_path: Option<String>,
) -> Result<(), String> {
    let guard = ENGINE.lock().unwrap();
    let state = guard.as_ref().ok_or("engine not initialised")?;
    if state.cameras.is_empty() {
        return if enabled { Err("no camera source is active".into()) } else { Ok(()) };
    }

    // Applied to every camera so the look survives a live cut.
    for cam in &state.cameras {
        ensure_filter(cam.source, "color_filter", "educast-color-grade", enabled, |settings| {
            sys::obs_data_set_double(settings, cstr("brightness").as_ptr(), brightness.clamp(-1.0, 1.0));
            sys::obs_data_set_double(settings, cstr("contrast").as_ptr(), contrast.clamp(-1.0, 1.0));
            sys::obs_data_set_double(settings, cstr("saturation").as_ptr(), saturation.clamp(-1.0, 1.0));
        })?;

        let lut_enabled = enabled && lut_path.is_some();
        ensure_filter(cam.source, "clut_filter", "educast-lut", lut_enabled, |settings| {
            if let Some(p) = &lut_path {
                sys::obs_data_set_string(settings, cstr("image_path").as_ptr(), cstr(p).as_ptr());
            }
        })?;
    }
    Ok(())
}

/// Hot-swaps the mic source's `device_id` on the running engine (audit item
/// 7), mirroring `set_camera_source`'s update-in-place pattern but without
/// tearing the source down (so RNNoise/ducking filters attached above
/// survive the swap).
///
/// # Safety
/// Must be called from the application's main thread.
#[cfg(target_os = "macos")]
pub unsafe fn set_audio_source(device_uid: Option<String>) -> Result<(), String> {
    let mut guard = ENGINE.lock().unwrap();
    let state = guard.as_mut().ok_or("engine not initialised")?;
    let uid = device_uid.as_deref().unwrap_or("default");
    let settings = sys::obs_data_create();
    sys::obs_data_set_string(settings, cstr("device_id").as_ptr(), cstr(uid).as_ptr());
    sys::obs_source_update(state.mic_source(), settings);
    sys::obs_data_release(settings);
    if let Some(mic) = state.audio_inputs.iter_mut().find(|a| a.id == "mic") {
        mic.device_uid = device_uid;
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_branding(_logo_path: Option<String>, _anchor: String, _opacity: f64, _scale: f64) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_media_overlay(_image_path: Option<String>, _anchor: Option<String>, _scale: Option<f64>) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_banner_overlay(
    _image_path: Option<String>,
    _anchor: Option<String>,
    _x: Option<f32>,
    _y: Option<f32>,
    _w: Option<f32>,
    _h: Option<f32>,
) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_mic_dsp(_noise_suppression: bool, _echo_cancellation: bool) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_voice_clarity(_enabled: bool) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_audio_ducking(_enabled: bool) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

/// "Camera Bokeh" (depth blur) has no backing implementation: the vendored
/// obs-filters plugin ships no blur/compositing effect (only sharpen, color
/// correction, chroma/luma key, crop and LUT — confirmed by inspecting its
/// bundled .effect files and exported filter IDs), and there is no
/// person/background segmentation model vendored with the app. A real
/// implementation needs either a vendored background-removal OBS plugin or a
/// hand-written `obs_source_info` filter with a custom blur shader — neither
/// of which exists here yet. This is a deliberate, documented stub so the UI
/// can call a real command instead of faking success.
pub fn set_camera_bokeh(enabled: bool) -> Result<(), String> {
    if enabled {
        Err("Camera Bokeh is not implemented yet — no background-blur filter is available".into())
    } else {
        Ok(())
    }
}

/// "Eye Contact" (gaze redirection) has no backing implementation: it needs a
/// trained gaze-correction model (e.g. NVIDIA Maxine Eye Contact-class
/// tooling), and no ML runtime or model is vendored with the app. Deliberate,
/// documented stub — see `set_camera_bokeh` for the same rationale.
pub fn set_eye_contact(enabled: bool) -> Result<(), String> {
    if enabled {
        Err("Eye Contact is not implemented yet — no gaze-correction model is available".into())
    } else {
        Ok(())
    }
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_chroma_key(_enabled: bool, _similarity: f64, _smoothness: f64) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_color_grade(
    _enabled: bool,
    _brightness: f64,
    _contrast: f64,
    _saturation: f64,
    _lut_path: Option<String>,
) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_audio_source(_device_uid: Option<String>) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn init_and_attach(_ns_window: *mut c_void, _region: StageRegion) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS — see doc/studio_architecture_plan.md risk register".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn resize(_region: StageRegion) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn apply_scene_layout(_items: Vec<SceneItem>) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn update_strokes(_strokes: Vec<Stroke>) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn clear_strokes() -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_spotlight(_active: bool, _x: f64, _y: f64) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_camera_source(_device_uid: Option<String>) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_live_camera(_uid: &str) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn add_camera_input(_uid: &str, _label: Option<String>) -> Result<CameraInputInfo, String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn remove_camera_input(_uid: &str) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn add_audio_input(_kind: &str, _device_uid: Option<String>, _label: Option<String>) -> Result<AudioInputInfo, String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn remove_audio_input(_id: &str) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_audio_input_volume(_id: &str, _volume: f32) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_audio_input_muted(_id: &str, _muted: bool) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_camera_visible(_visible: bool) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_screen_source(_kind: &str, _target_id: Option<String>) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub unsafe fn set_screen_fit_mode(_mode: &str) -> Result<(), String> {
    Err("libobs capture is only implemented on macOS".into())
}

#[cfg(test)]
mod audio_tests {
    use super::*;

    #[test]
    fn extra_slots_get_distinct_mixers_tracks_and_channels() {
        // Built-ins own mixers 0..=2; extras take bits 3..=5 (tracks 4..=6).
        assert_eq!(extra_mixer_mask(0), MIXER_MIX | (1 << 3));
        assert_eq!(extra_mixer_mask(1), MIXER_MIX | (1 << 4));
        assert_eq!(extra_mixer_mask(2), MIXER_MIX | (1 << 5));
        let builtin = MIXER_MIX | MIXER_RAW_MIC | MIXER_RAW_SYSTEM;
        for n in 0..MAX_EXTRA_AUDIO_INPUTS {
            assert_eq!(extra_mixer_mask(n) & builtin & !MIXER_MIX, 0);
            assert_eq!(extra_track_number(n), 4 + n as u8);
            assert_eq!(extra_output_channel(n), 7 + n as u32);
        }
        assert!(extra_mixer_mask(MAX_EXTRA_AUDIO_INPUTS - 1) < (1 << 6)); // libobs has 6 mixers
    }

    #[test]
    fn next_free_slot_reuses_gaps_and_caps() {
        assert_eq!(next_free_slot(&[], 3), Some(0));
        assert_eq!(next_free_slot(&[0, 2], 3), Some(1));
        assert_eq!(next_free_slot(&[0, 1, 2], 3), None);
    }

    #[test]
    fn peak_to_level_scales_by_volume_and_clamps() {
        let (l, db) = peak_to_level(500_000, 1.0);
        assert!((l - 0.5).abs() < 1e-6);
        assert!((db - (-6.0206)).abs() < 0.01);
        let (l, _) = peak_to_level(500_000, 0.5);
        assert!((l - 0.25).abs() < 1e-6);
        assert_eq!(peak_to_level(0, 1.0), (0.0, -90.0));
        assert_eq!(peak_to_level(2_000_000, 1.0).0, 1.0);
        assert_eq!(peak_to_level(500_000, 0.0), (0.0, -90.0));
    }
}

#[cfg(test)]
mod branding_tests {
    use super::branding_rect;

    #[test]
    fn bottom_right_is_default_and_respects_margin() {
        let (x, y, w, h) = branding_rect("bottom-right", 1920.0, 1080.0, 200.0, 100.0, 0.1);
        assert!((w - 192.0).abs() < 0.01); // 1920 * 0.1
        assert!((h - 96.0).abs() < 0.01); // aspect-preserved: 100/200 * 192
        assert!((x - (1920.0 - 192.0 - 24.0)).abs() < 0.01);
        assert!((y - (1080.0 - 96.0 - 24.0)).abs() < 0.01);
    }

    #[test]
    fn top_left_sits_at_margin() {
        let (x, y, _, _) = branding_rect("top-left", 1920.0, 1080.0, 200.0, 100.0, 0.1);
        assert!((x - 24.0).abs() < 0.01);
        assert!((y - 24.0).abs() < 0.01);
    }

    #[test]
    fn center_is_centered() {
        let (x, y, w, h) = branding_rect("center", 1000.0, 1000.0, 100.0, 100.0, 0.2);
        assert!((x - (1000.0 - w) / 2.0).abs() < 0.01);
        assert!((y - (1000.0 - h) / 2.0).abs() < 0.01);
    }

    #[test]
    fn unknown_anchor_falls_back_to_bottom_right() {
        let a = branding_rect("bottom-right", 1920.0, 1080.0, 200.0, 100.0, 0.1);
        let b = branding_rect("nonsense", 1920.0, 1080.0, 200.0, 100.0, 0.1);
        assert_eq!(a, b);
    }

    #[test]
    fn never_produces_negative_position() {
        let (x, y, _, _) = branding_rect("bottom-right", 50.0, 50.0, 200.0, 100.0, 2.0);
        assert!(x >= 0.0 && y >= 0.0);
    }
}

