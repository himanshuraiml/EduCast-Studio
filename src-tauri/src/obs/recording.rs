//! Encoder/output pipeline — Phase 4 multi-output capture.
//!
//! Outputs:
//! 1. Program output: `program.mp4` (main scene composite, audio tracks: mix, raw mic, raw system,
//!    then one per extra audio input)
//! 2. Raw screen output: `screen_raw.mp4` (clean screen capture via dedicated `obs_view`)
//! 3. Raw camera outputs: `camera_raw_<n>.mp4`, one per camera (clean capture via dedicated
//!    `obs_view`s), plus a cut log of live-camera switches in `session.json`
//!
//! All outputs share the exact same libobs engine frame clock and timestamps.
//! Writes a `session.json` manifest into the session directory on completion.

use super::{cstr, sys, with_engine};
use serde::{Deserialize, Serialize};
use std::ffi::c_void;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

struct SingleOutput {
    output: *mut c_void,
    encoder: *mut c_void,
    audio_encoders: Vec<*mut c_void>,
    view: Option<*mut c_void>,
    path: String,
}

/// One camera's raw output.
struct CameraRaw {
    uid: String,
    file: String,
    out: SingleOutput,
}

pub struct ActiveRecording {
    session_id: String,
    session_dir: String,
    program: SingleOutput,
    screen_raw: Option<SingleOutput>,
    camera_raws: Vec<CameraRaw>,
    /// (uid, label) of every camera in the scene at start, in scene order.
    cameras: Vec<(String, String)>,
    /// Live-camera switches: (seconds of recorded (unpaused) time, uid). The
    /// first entry is the camera live at start, at 0.0.
    camera_cuts: Vec<(f64, String)>,
    audio_tracks: Vec<AudioTrackEntry>,
    raw_capture_requested: bool,
    started_at: std::time::Instant,
    paused_at: Option<std::time::Instant>,
    paused_total: std::time::Duration,
    power_assertion_id: Option<u32>,
}
unsafe impl Send for ActiveRecording {}

static ACTIVE: Mutex<Option<ActiveRecording>> = Mutex::new(None);

/// Above this, a raw output's measured duration is considered drifted from
/// the program feed rather than ordinary stop-sequencing jitter between outputs.
const RAW_SYNC_DRIFT_WARN_MS: f64 = 200.0;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RecordingResult {
    pub session_id: String,
    pub session_dir: String,
    pub program_path: String,
    pub screen_raw_path: Option<String>,
    /// Raw file of the camera that was live at start (kept for older consumers).
    pub camera_raw_path: Option<String>,
    /// Raw files of every camera, in scene order.
    #[serde(default)]
    pub camera_raw_paths: Vec<String>,
    pub duration_ms: f64,
    pub frame_count: u64,
    /// Raw capture was requested by the caller AND at least one raw output
    /// actually started. False either means raw capture was off, or it was
    /// requested but setup failed (see stderr for the `[obs]` failure logs).
    pub has_raw_sources: bool,
    /// Whether the caller asked for raw capture at all, independent of
    /// whether it succeeded — lets the frontend distinguish "off on purpose"
    /// from "requested but failed" when `has_raw_sources` is false.
    pub raw_capture_requested: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct StorageStats {
    pub free_bytes: u64,
    pub total_bytes: u64,
    pub program_rate_bps: u64,
    pub raw_screen_rate_bps: u64,
    pub raw_camera_rate_bps: u64,
    pub estimated_hours_with_raw: f64,
    pub estimated_hours_program_only: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct AudioTrackEntry {
    pub track: u8,
    pub id: String,
    pub label: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct CameraEntry {
    pub uid: String,
    pub label: String,
    /// `None` when raw capture was off or this camera's raw output failed.
    pub raw_file: Option<String>,
    pub drift_ms: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct CameraCutEntry {
    pub t_ms: u64,
    pub uid: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct SessionManifest {
    pub session_id: String,
    pub created_at: String,
    pub duration_ms: f64,
    pub frame_count: u64,
    pub capture_raw: bool,
    pub program_file: String,
    pub screen_raw_file: Option<String>,
    /// Raw file of the camera live at start (older single-camera field).
    pub camera_raw_file: Option<String>,
    /// Raw output duration minus program duration, in ms, as measured
    /// independently by ffprobe — the same cross-check Phase 1/2 used to
    /// confirm program.mp4 itself didn't drift from wall clock. `None` when
    /// the corresponding raw output wasn't produced or couldn't be probed.
    pub screen_raw_drift_ms: Option<f64>,
    pub camera_raw_drift_ms: Option<f64>,
    /// Track layout of program.mp4: audio stream `track - 1`.
    #[serde(default)]
    pub audio_tracks: Vec<AudioTrackEntry>,
    #[serde(default)]
    pub cameras: Vec<CameraEntry>,
    #[serde(default)]
    pub camera_cuts: Vec<CameraCutEntry>,
}

/// Program-file track layout: track 1 is the mix; every audio input that owns
/// a track follows, ordered by track number. `inputs` is (id, label, track).
fn audio_track_entries(inputs: &[(String, String, Option<u8>)]) -> Vec<AudioTrackEntry> {
    let mut tracks = vec![AudioTrackEntry { track: 1, id: "mix".into(), label: "Mix".into() }];
    let mut owned: Vec<AudioTrackEntry> = inputs
        .iter()
        .filter_map(|(id, label, t)| t.map(|track| AudioTrackEntry { track, id: id.clone(), label: label.clone() }))
        .collect();
    owned.sort_by_key(|t| t.track);
    tracks.extend(owned);
    tracks
}

/// Seconds of recorded (unpaused) time at `now`.
fn active_secs(
    started_at: std::time::Instant,
    now: std::time::Instant,
    paused_total: std::time::Duration,
    paused_at: Option<std::time::Instant>,
) -> f64 {
    let in_pause = paused_at.map_or(std::time::Duration::ZERO, |p| now.saturating_duration_since(p));
    now.saturating_duration_since(started_at)
        .saturating_sub(paused_total)
        .saturating_sub(in_pause)
        .as_secs_f64()
}

/// Whether a recording is in progress (audio/camera topology is locked then).
pub fn is_recording() -> bool {
    ACTIVE.lock().unwrap().is_some()
}

/// Appends a camera cut to the active recording's log; no-op when idle or
/// when `uid` is already the latest live camera.
pub fn note_camera_cut(uid: &str) {
    let mut guard = ACTIVE.lock().unwrap();
    let Some(rec) = guard.as_mut() else { return };
    if rec.camera_cuts.last().map(|(_, u)| u.as_str()) == Some(uid) {
        return;
    }
    let t = active_secs(rec.started_at, std::time::Instant::now(), rec.paused_total, rec.paused_at);
    rec.camera_cuts.push((t, uid.to_string()));
}

/// Apple VideoToolbox hardware H.264 encoder id (mac-videotoolbox plugin).
const VT_H264_ENCODER_ID: &str = "com.apple.videotoolbox.videoencoder.ave.avc";

/// VideoToolbox target bitrate in kbps: 12 Mbps at 1080p30, scaled by pixel
/// rate relative to that, never below 4 Mbps.
fn videotoolbox_bitrate_kbps(width: u32, height: u32, fps: f64) -> i64 {
    let base_pixel_rate = 1920.0 * 1080.0 * 30.0;
    let scaled = 12000.0 * (width as f64 * height as f64 * fps.max(1.0)) / base_pixel_rate;
    (scaled.round() as i64).max(4000)
}

/// Single video encoder factory for every output. Prefers the hardware
/// VideoToolbox encoder on macOS and falls back to software obs_x264 when the
/// plugin is absent or the encoder can't be created.
unsafe fn create_video_encoder(name: &str, bitrate_kbps: i64) -> Result<*mut c_void, String> {
    #[cfg(target_os = "macos")]
    {
        let mut ovi: sys::obs_video_info = std::mem::zeroed();
        let (w, h, fps) = if sys::obs_get_video_info(&mut ovi as *mut _) && ovi.fps_den > 0 {
            (ovi.output_width, ovi.output_height, ovi.fps_num as f64 / ovi.fps_den as f64)
        } else {
            (1920, 1080, 30.0)
        };
        let vt_settings = sys::obs_data_create();
        sys::obs_data_set_string(vt_settings, cstr("rate_control").as_ptr(), cstr("ABR").as_ptr());
        sys::obs_data_set_int(vt_settings, cstr("bitrate").as_ptr(), videotoolbox_bitrate_kbps(w, h, fps));
        sys::obs_data_set_int(vt_settings, cstr("keyint_sec").as_ptr(), 2);
        sys::obs_data_set_string(vt_settings, cstr("profile").as_ptr(), cstr("high").as_ptr());
        let vt = sys::obs_video_encoder_create(
            cstr(VT_H264_ENCODER_ID).as_ptr(),
            cstr(name).as_ptr(),
            vt_settings,
            std::ptr::null_mut(),
        );
        sys::obs_data_release(vt_settings);
        if !vt.is_null() {
            return Ok(vt);
        }
        eprintln!("[obs] VideoToolbox encoder unavailable for {name}; falling back to obs_x264");
    }

    let enc_settings = sys::obs_data_create();
    sys::obs_data_set_string(enc_settings, cstr("rate_control").as_ptr(), cstr("CRF").as_ptr());
    sys::obs_data_set_int(enc_settings, cstr("crf").as_ptr(), 18);
    sys::obs_data_set_int(enc_settings, cstr("bitrate").as_ptr(), bitrate_kbps.max(20000));
    sys::obs_data_set_int(enc_settings, cstr("keyint_sec").as_ptr(), 2);
    sys::obs_data_set_string(enc_settings, cstr("preset").as_ptr(), cstr("veryfast").as_ptr());
    sys::obs_data_set_string(enc_settings, cstr("profile").as_ptr(), cstr("high").as_ptr());
    let encoder = sys::obs_video_encoder_create(
        cstr("obs_x264").as_ptr(),
        cstr(name).as_ptr(),
        enc_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(enc_settings);
    if encoder.is_null() {
        return Err(format!("obs_x264 encoder creation failed for {name}"));
    }
    Ok(encoder)
}

unsafe fn create_audio_encoder(name: &str, mixer_idx: usize) -> Result<*mut c_void, String> {
    let aud_settings = sys::obs_data_create();
    let enc = sys::obs_audio_encoder_create(
        cstr("CoreAudio_AAC").as_ptr(),
        cstr(name).as_ptr(),
        aud_settings,
        mixer_idx,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(aud_settings);
    if enc.is_null() {
        return Err(format!("CoreAudio_AAC encoder creation failed for {name}"));
    }
    sys::obs_encoder_set_audio(enc, sys::obs_get_audio());
    Ok(enc)
}

/// Builds one raw-source output (view + encoder + muxer) for `source`, logging
/// and returning `None` on any failure instead of propagating — a raw output
/// is a best-effort extra, never fatal to the program-feed recording.
unsafe fn build_raw_output(
    label: &str,
    source: *mut c_void,
    dest_path: &Path,
    video_bitrate_kbps: i64,
    audio_mixer_idx: usize,
) -> Option<SingleOutput> {
    let view = sys::obs_view_create();
    if view.is_null() {
        eprintln!("[obs] raw {label} output: obs_view_create failed");
        return None;
    }
    sys::obs_view_set_source(view, 0, source);

    let mut ovi = sys::obs_video_info {
        graphics_module: std::ptr::null(),
        fps_num: 30,
        fps_den: 1,
        base_width: 1920,
        base_height: 1080,
        output_width: 1920,
        output_height: 1080,
        output_format: sys::VIDEO_FORMAT_NV12,
        adapter: 0,
        gpu_conversion: true,
        colorspace: sys::VIDEO_CS_709,
        range: sys::VIDEO_RANGE_DEFAULT,
        scale_type: sys::OBS_SCALE_BICUBIC,
    };
    sys::obs_get_video_info(&mut ovi as *mut _);
    let sw = sys::obs_source_get_width(source);
    let sh = sys::obs_source_get_height(source);
    if sw > 0 && sh > 0 {
        ovi.base_width = sw;
        ovi.base_height = sh;
        ovi.output_width = sw;
        ovi.output_height = sh;
        // Cap the encoded size at 1080p-wide; base stays native and the GPU
        // scales on conversion. Height stays even for NV12.
        let max_w = 1920u32;
        if sw > max_w {
            ovi.output_width = max_w;
            ovi.output_height = ((sh as u64 * max_w as u64 / sw as u64) as u32) & !1;
        }
    }

    let video_out = sys::obs_view_add2(view, &ovi as *const _);
    if video_out.is_null() {
        eprintln!("[obs] raw {label} output: obs_view_add2 failed");
        sys::obs_view_destroy(view);
        return None;
    }

    let build = || -> Result<SingleOutput, String> {
        let encoder = create_video_encoder(&format!("educast-{label}-raw-encoder"), video_bitrate_kbps)?;
        sys::obs_encoder_set_video(encoder, video_out);
        let aud_enc = match create_audio_encoder(&format!("educast-{label}-raw-audio"), audio_mixer_idx) {
            Ok(e) => e,
            Err(err) => {
                sys::obs_encoder_release(encoder);
                return Err(err);
            }
        };
        match create_muxer_output(&format!("educast-{label}-raw-output"), dest_path, encoder, &[aud_enc]) {
            Ok(out) => Ok(SingleOutput {
                output: out,
                encoder,
                audio_encoders: vec![aud_enc],
                view: Some(view),
                path: dest_path.to_str().unwrap().to_string(),
            }),
            Err(err) => {
                sys::obs_encoder_release(aud_enc);
                sys::obs_encoder_release(encoder);
                Err(err)
            }
        }
    };

    match build() {
        Ok(so) => Some(so),
        Err(err) => {
            eprintln!("[obs] raw {label} output setup failed: {err}");
            sys::obs_view_set_source(view, 0, std::ptr::null_mut());
            sys::obs_view_remove(view);
            sys::obs_view_destroy(view);
            None
        }
    }
}

unsafe fn create_muxer_output(
    name: &str,
    file_path: &Path,
    video_encoder: *mut c_void,
    audio_encoders: &[*mut c_void],
) -> Result<*mut c_void, String> {
    let path_str = file_path.to_str().ok_or("output path is not valid UTF-8")?.to_string();
    let out_settings = sys::obs_data_create();
    sys::obs_data_set_string(out_settings, cstr("path").as_ptr(), cstr(&path_str).as_ptr());
    // Configure fragmented MP4 (fMP4) with keyframe-bound fragments and empty initial moov atom.
    // This guarantees that every segment written to disk is immediately valid and recoverable,
    // protecting against power loss, unexpected termination, or OS sleep.
    sys::obs_data_set_string(
        out_settings,
        cstr("muxer_settings").as_ptr(),
        cstr("movflags=frag_keyframe+empty_moov+default_base_moof").as_ptr(),
    );
    let output = sys::obs_output_create(
        cstr("ffmpeg_muxer").as_ptr(),
        cstr(name).as_ptr(),
        out_settings,
        std::ptr::null_mut(),
    );
    sys::obs_data_release(out_settings);
    if output.is_null() {
        return Err(format!("ffmpeg_muxer output creation failed for {name}"));
    }
    sys::obs_output_set_video_encoder(output, video_encoder);
    for (idx, enc) in audio_encoders.iter().enumerate() {
        sys::obs_output_set_audio_encoder(output, *enc, idx);
    }
    if !sys::obs_output_start(output) {
        let err = sys::obs_output_get_last_error(output);
        let msg = if err.is_null() {
            "(no error string)".to_string()
        } else {
            std::ffi::CStr::from_ptr(err).to_string_lossy().to_string()
        };
        eprintln!("[obs] obs_output_start failed for {name}: {msg}");
        sys::obs_output_release(output);
        return Err(format!("obs_output_start failed for {name}: {msg}"));
    }
    Ok(output)
}

/// # Safety
/// Must run on the application's main thread, and only while the engine
/// (`super::init_and_attach`) is initialised.
pub unsafe fn start(
    session_dir: &Path,
    session_id: &str,
    capture_raw: bool,
) -> Result<(), String> {
    if ACTIVE.lock().unwrap().is_some() {
        return Err("a recording is already active".into());
    }

    std::fs::create_dir_all(session_dir).map_err(|e| {
        let err = format!("failed to create session dir {}: {e}", session_dir.display());
        eprintln!("[obs] {err}");
        err
    })?;

    // Pre-flight check: ensure at least 1 GB of free disk space before starting capture
    if let Ok(stats) = get_storage_stats(session_dir) {
        const MIN_REQUIRED_FREE_BYTES: u64 = 1_073_741_824; // 1 GB
        if stats.free_bytes < MIN_REQUIRED_FREE_BYTES {
            let free_mb = stats.free_bytes / (1024 * 1024);
            let err = format!(
                "Insufficient disk space to record: only {free_mb} MB available, minimum 1024 MB required."
            );
            eprintln!("[obs] {err}");
            return Err(err);
        }
    }

    // Snapshot the engine's topology (also fails fast if it was never initialised)
    let (screen_source, cameras, live_uid, audio_tracks) = with_engine(|e| {
        (
            e.screen_source,
            e.cameras.iter().map(|c| (c.uid.clone(), c.label.clone(), c.source)).collect::<Vec<_>>(),
            e.live_camera.clone(),
            audio_track_entries(
                &e.audio_inputs.iter().map(|a| (a.id.clone(), a.label.clone(), a.track)).collect::<Vec<_>>(),
            ),
        )
    })?;

    // 1. Program Output (composite scene + 3 audio tracks)
    let program_path = session_dir.join("program.mp4");
    let program_encoder = create_video_encoder("educast-program-encoder", 14000)?;
    sys::obs_encoder_set_video(program_encoder, sys::obs_get_video());

    let mut program_audio_encoders = Vec::with_capacity(audio_tracks.len());
    for entry in &audio_tracks {
        // libobs mixer index = track number - 1; encoders are added in track
        // order so audio stream N of the file is track N+1.
        let enc = match create_audio_encoder(&format!("educast-program-audio-{}", entry.id), entry.track as usize - 1) {
            Ok(e) => e,
            Err(err) => {
                sys::obs_encoder_release(program_encoder);
                for prior in &program_audio_encoders {
                    sys::obs_encoder_release(*prior);
                }
                return Err(err);
            }
        };
        program_audio_encoders.push(enc);
    }

    let program_output = match create_muxer_output(
        "educast-program-output",
        &program_path,
        program_encoder,
        &program_audio_encoders,
    ) {
        Ok(out) => out,
        Err(err) => {
            sys::obs_encoder_release(program_encoder);
            for enc in &program_audio_encoders {
                sys::obs_encoder_release(*enc);
            }
            return Err(err);
        }
    };

    let program = SingleOutput {
        output: program_output,
        encoder: program_encoder,
        audio_encoders: program_audio_encoders,
        view: None,
        path: program_path.to_str().unwrap().to_string(),
    };

    let mut screen_raw: Option<SingleOutput> = None;
    let mut camera_raws: Vec<CameraRaw> = Vec::new();

    if capture_raw {
        // 2. Raw Screen Output — ffmpeg_muxer requires at least one audio
        // encoder, so route raw system audio (track 2).
        if !screen_source.is_null() {
            let screen_path = session_dir.join("screen_raw.mp4");
            screen_raw = build_raw_output("screen", screen_source, &screen_path, 12000, 2);
            if screen_raw.is_none() {
                eprintln!("[obs] raw capture requested but screen raw output is unavailable for this session");
            }
        } else {
            eprintln!("[obs] raw capture requested but no screen source is configured");
        }

        // 3. Raw Camera Outputs — one per camera, each with raw mic audio (track 1).
        for (i, (uid, _, cam_source)) in cameras.iter().enumerate() {
            if cam_source.is_null() {
                continue;
            }
            let file = camera_raw_file_name(i);
            let camera_path = session_dir.join(&file);
            match build_raw_output(&format!("camera-{}", i + 1), *cam_source, &camera_path, 2500, 1) {
                Some(out) => camera_raws.push(CameraRaw { uid: uid.clone(), file, out }),
                None => eprintln!("[obs] raw capture requested but camera raw output for {uid} is unavailable"),
            }
        }
    }

    let power_assertion_id = super::power_macos::acquire_recording_power_assertion(
        "EduCast Studio Lecture Recording Active",
    );

    *ACTIVE.lock().unwrap() = Some(ActiveRecording {
        session_id: session_id.to_string(),
        session_dir: session_dir.to_str().unwrap().to_string(),
        program,
        screen_raw,
        camera_raws,
        cameras: cameras.iter().map(|(u, l, _)| (u.clone(), l.clone())).collect(),
        camera_cuts: live_uid.into_iter().map(|u| (0.0, u)).collect(),
        audio_tracks,
        raw_capture_requested: capture_raw,
        started_at: std::time::Instant::now(),
        paused_at: None,
        paused_total: std::time::Duration::ZERO,
        power_assertion_id,
    });

    Ok(())
}

/// First half of stopping: takes the recording out of global state and
/// signals every output to stop. Returns immediately; pass the result to
/// `finalize` (off the main thread) to wait for the flush and write the manifest.
///
/// # Safety
/// Must run on the application's main thread.
pub unsafe fn begin_stop() -> Result<(ActiveRecording, f64), String> {
    let Some(rec) = ACTIVE.lock().unwrap().take() else {
        return Err("no recording is active".into());
    };

    let wall_clock_secs = rec.started_at.elapsed().as_secs_f64();

    // 1. Signal stop to all outputs
    sys::obs_output_stop(rec.program.output);
    if let Some(ref sr) = rec.screen_raw {
        sys::obs_output_stop(sr.output);
    }
    for cr in &rec.camera_raws {
        sys::obs_output_stop(cr.out.output);
    }

    Ok((rec, wall_clock_secs))
}

/// Second half of stopping: waits for outputs to flush, releases them, probes
/// the files and writes session.json. Safe to run on a worker thread:
/// obs_output_active / obs_output_release are thread-safe in libobs.
///
/// # Safety
/// `rec` must come from `begin_stop`.
pub unsafe fn finalize(rec: ActiveRecording, wall_clock_secs: f64) -> Result<RecordingResult, String> {
    // 2. Poll until all outputs flush and stop
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    while std::time::Instant::now() < deadline {
        let p_active = sys::obs_output_active(rec.program.output);
        let sr_active = rec.screen_raw.as_ref().map_or(false, |s| sys::obs_output_active(s.output));
        let cr_active = rec.camera_raws.iter().any(|c| sys::obs_output_active(c.out.output));
        if !p_active && !sr_active && !cr_active {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }

    // 3. Helper to tear down a single output pipeline
    let cleanup_output = |so: SingleOutput| {
        sys::obs_output_release(so.output);
        sys::obs_encoder_release(so.encoder);
        for enc in so.audio_encoders {
            sys::obs_encoder_release(enc);
        }
        if let Some(view) = so.view {
            sys::obs_view_set_source(view, 0, std::ptr::null_mut());
            sys::obs_view_remove(view);
            sys::obs_view_destroy(view);
        }
    };

    let raw_capture_requested = rec.raw_capture_requested;

    let program_path = rec.program.path.clone();
    cleanup_output(rec.program);

    let screen_raw_path = rec.screen_raw.map(|sr| {
        let p = sr.path.clone();
        cleanup_output(sr);
        p
    });

    // (uid, file name, full path) per camera raw, in scene order
    let camera_raw_files: Vec<(String, String, String)> = rec
        .camera_raws
        .into_iter()
        .map(|cr| {
            let p = cr.out.path.clone();
            cleanup_output(cr.out);
            (cr.uid, cr.file, p)
        })
        .collect();

    // 4. Remux the fragmented MP4s to standard faststart MP4s (non-fatal)
    remux_to_faststart(&program_path);
    for path in screen_raw_path.iter().chain(camera_raw_files.iter().map(|(_, _, p)| p)) {
        remux_to_faststart(path);
    }

    // 4b. Probe the program output file
    let probe = probe_file(&program_path);
    let (duration_ms, frame_count) = match probe {
        Some(p) => (p.duration_secs * 1000.0, p.nb_frames),
        None => (wall_clock_secs * 1000.0, 0),
    };

    let has_raw = screen_raw_path.is_some() || !camera_raw_files.is_empty();

    if raw_capture_requested && !has_raw {
        eprintln!("[obs] raw capture was requested but no raw output was produced for session {}", rec.session_id);
    }

    // Sync check: raw outputs share the program feed's engine clock (see
    // module doc), but nothing else in this pipeline independently confirms
    // that at runtime, and drift here is exactly the class of bug this
    // capture pipeline replaced MediaRecorder to fix. Cross-check with
    // ffprobe the same way Phase 1/2 validated program.mp4 against wall clock.
    let measure_drift = |path: Option<&String>, label: &str| -> Option<f64> {
        let path = path?;
        let raw_probe = probe_file(path)?;
        let drift_ms = raw_probe.duration_secs * 1000.0 - duration_ms;
        if drift_ms.abs() > RAW_SYNC_DRIFT_WARN_MS {
            eprintln!(
                "[obs] raw {label} output drifted {drift_ms:.1}ms from program feed ({path}); program={duration_ms:.1}ms raw={:.1}ms",
                raw_probe.duration_secs * 1000.0
            );
        }
        Some(drift_ms)
    };
    let screen_raw_drift_ms = measure_drift(screen_raw_path.as_ref(), "screen");

    let cameras: Vec<CameraEntry> = rec
        .cameras
        .iter()
        .map(|(uid, label)| {
            let raw = camera_raw_files.iter().find(|(u, _, _)| u == uid);
            CameraEntry {
                uid: uid.clone(),
                label: label.clone(),
                raw_file: raw.map(|(_, f, _)| f.clone()),
                drift_ms: measure_drift(raw.map(|(_, _, p)| p), &format!("camera {uid}")),
            }
        })
        .collect();

    // Back-compat single-camera fields describe the camera live at start.
    let start_uid = rec.camera_cuts.first().map(|(_, u)| u.as_str());
    let start_cam = start_uid.and_then(|u| cameras.iter().find(|c| c.uid == u && c.raw_file.is_some()));
    let camera_raw_path = start_uid
        .and_then(|u| camera_raw_files.iter().find(|(cu, _, _)| cu == u))
        .map(|(_, _, p)| p.clone());
    let camera_raw_file = start_cam.and_then(|c| c.raw_file.clone());
    let camera_raw_drift_ms = start_cam.and_then(|c| c.drift_ms);
    let camera_raw_paths: Vec<String> = camera_raw_files.iter().map(|(_, _, p)| p.clone()).collect();
    let camera_cuts: Vec<CameraCutEntry> = rec
        .camera_cuts
        .iter()
        .map(|(t, uid)| CameraCutEntry { t_ms: (t * 1000.0).round() as u64, uid: uid.clone() })
        .collect();

    // 5. Write session manifest
    let manifest = SessionManifest {
        session_id: rec.session_id.clone(),
        created_at: chrono_now_iso(),
        duration_ms,
        frame_count,
        capture_raw: has_raw,
        program_file: "program.mp4".into(),
        screen_raw_file: screen_raw_path.as_ref().map(|_| "screen_raw.mp4".into()),
        camera_raw_file,
        screen_raw_drift_ms,
        camera_raw_drift_ms,
        audio_tracks: rec.audio_tracks.clone(),
        cameras,
        camera_cuts,
    };
    let manifest_path = Path::new(&rec.session_dir).join("session.json");
    if let Ok(json) = serde_json::to_string_pretty(&manifest) {
        let _ = std::fs::write(manifest_path, json);
    }

    // Release the power assertion now that all outputs have stopped and finalized
    if let Some(assertion_id) = rec.power_assertion_id {
        super::power_macos::release_recording_power_assertion(assertion_id);
    }

    Ok(RecordingResult {
        session_id: rec.session_id,
        session_dir: rec.session_dir,
        program_path,
        screen_raw_path,
        camera_raw_path,
        camera_raw_paths,
        duration_ms,
        frame_count,
        has_raw_sources: has_raw,
        raw_capture_requested,
    })
}

/// Resolves the ffmpeg binary: the bundled sidecar next to our executable
/// (how tauri places `externalBin` in both dev and packaged builds), else
/// whatever `ffmpeg` is on PATH.
pub fn ffmpeg_binary() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sidecar = dir.join(if cfg!(target_os = "windows") { "ffmpeg.exe" } else { "ffmpeg" });
            if sidecar.is_file() {
                return sidecar;
            }
        }
    }
    PathBuf::from("ffmpeg")
}

/// Rewrites a fragmented (crash-safe) MP4 as a standard faststart MP4 in
/// place via a stream copy. Any failure is logged, the partial temp file is
/// removed, and the original is kept untouched.
fn remux_to_faststart(path: &str) {
    let src = Path::new(path);
    let tmp = src.with_extension("remux.mp4");
    let status = std::process::Command::new(ffmpeg_binary())
        .args(["-v", "error", "-y", "-i", path, "-map", "0", "-c", "copy", "-movflags", "+faststart"])
        .arg(&tmp)
        .stdin(std::process::Stdio::null())
        .output();
    let result = match status {
        Ok(out) if out.status.success() => std::fs::rename(&tmp, src).map_err(|e| e.to_string()),
        Ok(out) => Err(format!("ffmpeg exited with {:?}: {}", out.status.code(), String::from_utf8_lossy(&out.stderr))),
        Err(e) => Err(e.to_string()),
    };
    if let Err(err) = result {
        eprintln!("[obs] remux of {path} failed, keeping original: {err}");
        let _ = std::fs::remove_file(&tmp);
    }
}

fn chrono_now_iso() -> String {
    // Standard UTC timestamp format
    let now = std::time::SystemTime::now();
    let dur = now.duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    format!("{}.{:03}Z", dur.as_secs(), dur.subsec_millis())
}

/// # Safety
/// Must run on the application's main thread.
pub unsafe fn set_paused(paused: bool) -> Result<(), String> {
    let mut guard = ACTIVE.lock().unwrap();
    let rec = guard.as_mut().ok_or("no recording is active")?;
    if !sys::obs_output_can_pause(rec.program.output) {
        return Err("ffmpeg_muxer output does not support pause".into());
    }
    if !sys::obs_output_pause(rec.program.output, paused) {
        return Err(format!("obs_output_pause({paused}) failed on program output"));
    }
    if let Some(ref sr) = rec.screen_raw {
        let _ = sys::obs_output_pause(sr.output, paused);
    }
    for cr in &rec.camera_raws {
        let _ = sys::obs_output_pause(cr.out.output, paused);
    }
    // Track paused time so cut timestamps stay on the (pause-free) file timeline.
    let now = std::time::Instant::now();
    if paused {
        rec.paused_at.get_or_insert(now);
    } else if let Some(p) = rec.paused_at.take() {
        rec.paused_total += now.saturating_duration_since(p);
    }
    Ok(())
}

const RAW_CAMERA_RATE_BPS: u64 = 2_660_000;

/// Number of raw camera streams a recording would write (at least 1 so the
/// estimate stays meaningful before a camera is added).
fn camera_count_for_stats() -> u64 {
    with_engine(|e| e.cameras.len()).unwrap_or(1).max(1) as u64
}

/// File name of the raw output for the camera at 0-based scene index `i`.
fn camera_raw_file_name(i: usize) -> String {
    format!("camera_raw_{}.mp4", i + 1)
}

/// Queries available disk space using statvfs and calculates recording hours.
pub fn get_storage_stats(dir: &Path) -> Result<StorageStats, String> {
    #[cfg(unix)]
    {
        use std::ffi::CString;
        use std::mem::MaybeUninit;
        use std::os::unix::ffi::OsStrExt;

        let path_c = CString::new(dir.as_os_str().as_bytes())
            .map_err(|e| format!("invalid path: {e}"))?;
        let mut stat = MaybeUninit::<libc::statvfs>::uninit();
        let (free_bytes, total_bytes) = unsafe {
            if libc::statvfs(path_c.as_ptr(), stat.as_mut_ptr()) == 0 {
                let s = stat.assume_init();
                let frsize = s.f_frsize as u64;
                let free = s.f_bavail as u64 * frsize;
                let total = s.f_blocks as u64 * frsize;
                (free, total)
            } else {
                (0, 0)
            }
        };

        // Bitrate calculation
        let program_rate_bps = 6_480_000u64; // ~6 Mbps video + 3x 160kbps audio = ~810 KB/s
        let raw_screen_rate_bps = 4_660_000u64; // ~4.5 Mbps video + 160kbps audio = ~582.5 KB/s
        // ~2.5 Mbps video + 160kbps audio = ~332.5 KB/s per camera
        let raw_camera_rate_bps = RAW_CAMERA_RATE_BPS * camera_count_for_stats();

        let total_rate_with_raw_bytes_sec = (program_rate_bps + raw_screen_rate_bps + raw_camera_rate_bps) / 8;
        let program_only_bytes_sec = program_rate_bps / 8;

        let hours_with_raw = if total_rate_with_raw_bytes_sec > 0 {
            (free_bytes as f64) / (total_rate_with_raw_bytes_sec as f64 * 3600.0)
        } else {
            0.0
        };
        let hours_program_only = if program_only_bytes_sec > 0 {
            (free_bytes as f64) / (program_only_bytes_sec as f64 * 3600.0)
        } else {
            0.0
        };

        Ok(StorageStats {
            free_bytes,
            total_bytes,
            program_rate_bps,
            raw_screen_rate_bps,
            raw_camera_rate_bps,
            estimated_hours_with_raw: (hours_with_raw * 10.0).round() / 10.0,
            estimated_hours_program_only: (hours_program_only * 10.0).round() / 10.0,
        })
    }
    #[cfg(not(unix))]
    {
        Ok(StorageStats {
            free_bytes: 100_000_000_000,
            total_bytes: 500_000_000_000,
            program_rate_bps: 6_480_000,
            raw_screen_rate_bps: 4_660_000,
            raw_camera_rate_bps: RAW_CAMERA_RATE_BPS,
            estimated_hours_with_raw: 16.0,
            estimated_hours_program_only: 34.0,
        })
    }
}

/// What ffprobe actually measured about a written file — the file's own
/// timebase, as opposed to what the app believes it asked for.
#[derive(Debug)]
pub struct ProbeResult {
    pub duration_secs: f64,
    pub nb_frames: u64,
    #[allow(dead_code)]
    pub fps: f64,
}

pub fn probe_file(path: &str) -> Option<ProbeResult> {
    let out = std::process::Command::new("ffprobe")
        .args([
            "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=r_frame_rate,nb_read_packets",
            "-show_entries", "format=duration",
            "-count_packets",
            "-of", "default=noprint_wrappers=1",
            path,
        ])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut duration_secs = 0.0;
    let mut nb_frames = 0u64;
    let mut fps = 0.0;
    for line in text.lines() {
        let Some((key, val)) = line.split_once('=') else { continue };
        match key {
            "duration" => duration_secs = val.parse().unwrap_or(0.0),
            "nb_read_packets" => nb_frames = val.parse().unwrap_or(0),
            "r_frame_rate" => {
                if let Some((n, d)) = val.split_once('/') {
                    let n: f64 = n.parse().unwrap_or(0.0);
                    let d: f64 = d.parse().unwrap_or(1.0);
                    if d > 0.0 {
                        fps = n / d;
                    }
                }
            }
            _ => {}
        }
    }
    Some(ProbeResult { duration_secs, nb_frames, fps })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remux_converts_fragmented_mp4_to_faststart_and_keeps_original_on_failure() {
        let dir = std::env::temp_dir().join("educast-obs-remux-test");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("frag.mp4");
        let gen = std::process::Command::new("ffmpeg")
            .args(["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=duration=1:size=64x64:rate=10",
                   "-f", "lavfi", "-i", "sine=duration=1", "-c:v", "libx264", "-c:a", "aac", "-shortest",
                   "-movflags", "frag_keyframe+empty_moov+default_base_moof"])
            .arg(&path)
            .status();
        if !matches!(gen, Ok(s) if s.success()) {
            eprintln!("skipping: ffmpeg unavailable");
            return;
        }
        remux_to_faststart(path.to_str().unwrap());
        assert!(!dir.join("frag.remux.mp4").exists());
        // Standard MP4: moov precedes mdat and there are no moof fragments.
        let bytes = std::fs::read(&path).unwrap();
        let find = |tag: &[u8]| bytes.windows(4).position(|w| w == tag);
        assert!(find(b"moov").unwrap() < find(b"mdat").unwrap());
        assert!(find(b"moof").is_none());
        assert!(probe_file(path.to_str().unwrap()).is_some());

        // Failure path: nonexistent input leaves nothing behind.
        let missing = dir.join("missing.mp4");
        remux_to_faststart(missing.to_str().unwrap());
        assert!(!missing.exists() && !dir.join("missing.remux.mp4").exists());
    }

    fn t(base: std::time::Instant, ms: u64) -> std::time::Instant {
        base + std::time::Duration::from_millis(ms)
    }

    #[test]
    fn cut_timestamp_excludes_completed_and_in_progress_pauses() {
        let b = std::time::Instant::now();
        let none = std::time::Duration::ZERO;
        assert!((active_secs(b, t(b, 5000), none, None) - 5.0).abs() < 1e-9);
        // 2s completed pause
        let done = std::time::Duration::from_millis(2000);
        assert!((active_secs(b, t(b, 10_000), done, None) - 8.0).abs() < 1e-9);
        // currently paused since t=6s: time stops advancing
        assert!((active_secs(b, t(b, 9000), none, Some(t(b, 6000))) - 6.0).abs() < 1e-9);
        // never goes negative
        assert_eq!(active_secs(b, t(b, 100), done, None), 0.0);
    }

    #[test]
    fn audio_tracks_put_mix_first_then_inputs_by_track() {
        let inputs = vec![
            ("audio-2".to_string(), "Lav".to_string(), Some(5)),
            ("system".to_string(), "System Audio".to_string(), Some(3)),
            ("mic".to_string(), "Microphone".to_string(), Some(2)),
            ("audio-1".to_string(), "USB".to_string(), Some(4)),
            ("untracked".to_string(), "x".to_string(), None),
        ];
        let tracks = audio_track_entries(&inputs);
        let ids: Vec<&str> = tracks.iter().map(|t| t.id.as_str()).collect();
        assert_eq!(ids, ["mix", "mic", "system", "audio-1", "audio-2"]);
        let nums: Vec<u8> = tracks.iter().map(|t| t.track).collect();
        assert_eq!(nums, [1, 2, 3, 4, 5]);
    }

    #[test]
    fn camera_raw_files_are_numbered_from_one() {
        assert_eq!(camera_raw_file_name(0), "camera_raw_1.mp4");
        assert_eq!(camera_raw_file_name(2), "camera_raw_3.mp4");
    }

    #[test]
    fn manifest_round_trips_and_old_manifests_get_serde_defaults() {
        let m = SessionManifest {
            session_id: "s".into(),
            created_at: "0.000Z".into(),
            duration_ms: 1000.0,
            frame_count: 30,
            capture_raw: true,
            program_file: "program.mp4".into(),
            screen_raw_file: None,
            camera_raw_file: Some("camera_raw_1.mp4".into()),
            screen_raw_drift_ms: None,
            camera_raw_drift_ms: Some(3.0),
            audio_tracks: vec![AudioTrackEntry { track: 1, id: "mix".into(), label: "Mix".into() }],
            cameras: vec![CameraEntry {
                uid: "cam-a".into(),
                label: "A".into(),
                raw_file: Some("camera_raw_1.mp4".into()),
                drift_ms: Some(3.0),
            }],
            camera_cuts: vec![CameraCutEntry { t_ms: 0, uid: "cam-a".into() }],
        };
        let json = serde_json::to_string(&m).unwrap();
        assert!(json.contains("\"audio_tracks\"") && json.contains("\"camera_cuts\"") && json.contains("\"t_ms\":0"));
        let back: SessionManifest = serde_json::from_str(&json).unwrap();
        assert_eq!(back.cameras, m.cameras);
        assert_eq!(back.camera_cuts, m.camera_cuts);

        // A manifest written before multi-camera / mixer support.
        let old = r#"{"session_id":"s","created_at":"x","duration_ms":1.0,"frame_count":1,"capture_raw":false,
            "program_file":"program.mp4","screen_raw_file":null,"camera_raw_file":"camera_raw.mp4",
            "screen_raw_drift_ms":null,"camera_raw_drift_ms":null}"#;
        let old: SessionManifest = serde_json::from_str(old).unwrap();
        assert!(old.audio_tracks.is_empty() && old.cameras.is_empty() && old.camera_cuts.is_empty());
    }

    #[test]
    fn recording_result_without_camera_raw_paths_still_deserializes() {
        let old = r#"{"session_id":"s","session_dir":"d","program_path":"p","screen_raw_path":null,
            "camera_raw_path":"c","duration_ms":1.0,"frame_count":1,"has_raw_sources":true,
            "raw_capture_requested":true}"#;
        let r: RecordingResult = serde_json::from_str(old).unwrap();
        assert!(r.camera_raw_paths.is_empty());
        assert_eq!(r.camera_raw_path.as_deref(), Some("c"));
    }

    #[test]
    fn videotoolbox_bitrate_scales_with_pixel_rate_and_has_a_floor() {
        assert_eq!(videotoolbox_bitrate_kbps(1920, 1080, 30.0), 12000);
        assert_eq!(videotoolbox_bitrate_kbps(1920, 1080, 60.0), 24000);
        assert_eq!(videotoolbox_bitrate_kbps(640, 360, 30.0), 4000);
    }

    #[test]
    fn probe_file_reads_a_real_files_duration_and_frame_count() {
        let dir = std::env::temp_dir().join("educast-obs-probe-test");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("sample.mp4");

        let status = std::process::Command::new("ffmpeg")
            .args([
                "-y", "-f", "lavfi", "-i", "testsrc=duration=2:size=64x64:rate=10",
                "-c:v", "libx264", "-pix_fmt", "yuv420p",
                path.to_str().unwrap(),
            ])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .expect("failed to spawn ffmpeg — required on PATH for this test");
        assert!(status.success(), "ffmpeg sample generation failed");

        let probe = probe_file(path.to_str().unwrap()).expect("probe_file returned None for a real file");
        assert!(
            (probe.duration_secs - 2.0).abs() < 0.2,
            "expected ~2.0s duration, got {}",
            probe.duration_secs
        );
        assert_eq!(probe.nb_frames, 20, "10fps * 2s should be exactly 20 frames");
        assert!((probe.fps - 10.0).abs() < 0.01, "expected 10fps, got {}", probe.fps);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn probe_file_returns_none_for_a_nonexistent_path() {
        assert!(probe_file("/nonexistent/path/does-not-exist.mp4").is_none());
    }

    #[test]
    fn storage_stats_measures_valid_disk_space() {
        let tmp = std::env::temp_dir();
        let stats = get_storage_stats(&tmp).expect("storage stats query failed");
        assert!(stats.total_bytes > 0);
        assert!(stats.free_bytes > 0);
        assert!(stats.estimated_hours_program_only > 0.0);
        assert!(stats.estimated_hours_with_raw > 0.0);
    }
}
