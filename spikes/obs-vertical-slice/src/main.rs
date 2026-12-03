// Phase 1 vertical slice. See doc/studio_architecture_plan.md.
//
// Screen source only, no camera, no audio. One narrow path end to end:
// native preview embedded in the Tauri window (reusing the Phase 0
// mechanism), record the screen to an MP4 via libobs's real output
// pipeline, stop, then verify with an external tool (ffprobe) that the
// file's actual duration and frame timing match what the app believes —
// which is exactly the property that was broken in the current app's
// MediaRecorder-over-canvas pipeline (see doc/studio_architecture_plan.md
// section 1). Finally, play the result back inside the app.
//
// Not shipped code. Real error handling belongs in Phase 2+; here, a
// failure prints to stderr and the run stops so the cause is visible.

mod embed_macos;
mod obs_sys;

use std::ffi::{c_void, CString};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, WebviewWindow};

const HEADER_H: f64 = 60.0;
const FOOTER_H: f64 = 40.0;
const RECORD_SECS: f64 = 6.0;
const FPS: u32 = 30; // matches the plan's screen-capture target (capture.ts requests 1920x1080 @30)

struct ObsState {
    display: *mut c_void,
    surface: *mut c_void,
}
unsafe impl Send for ObsState {}

static STATE: Mutex<Option<ObsState>> = Mutex::new(None);

fn cstr(s: &str) -> CString {
    CString::new(s).unwrap()
}

extern "C" fn draw_main_texture(_param: *mut c_void, _cx: u32, _cy: u32) {
    unsafe { obs_sys::obs_render_main_texture() };
}

/// See Phase 0's FINDINGS.md: obs_load_all_modules()'s glob discovery did
/// not find OBS.app's plugins in this environment; explicit
/// obs_open_module + obs_init_module per bundle works reliably.
unsafe fn load_plugin(bundle_name: &str) -> bool {
    let base = format!("/Applications/OBS.app/Contents/PlugIns/{bundle_name}.plugin/Contents");
    let path = cstr(&format!("{base}/MacOS/{bundle_name}"));
    let data = cstr(&format!("{base}/Resources"));
    let mut module: *mut c_void = std::ptr::null_mut();
    let status = obs_sys::obs_open_module(&mut module as *mut _, path.as_ptr(), data.as_ptr());
    if status != 0 || module.is_null() {
        eprintln!("[vslice] obs_open_module({bundle_name}) -> {status} (failed)");
        return false;
    }
    let ok = obs_sys::obs_init_module(module);
    println!("[vslice] loaded {bundle_name}: init={ok}");
    ok
}

fn load_obs_modules() {
    unsafe {
        load_plugin("mac-capture"); // screen_capture
        load_plugin("obs-x264"); // software H.264 encoder
        load_plugin("coreaudio-encoder"); // AAC — ffmpeg_muxer is OBS_OUTPUT_AV and needs one even for a silent track
        load_plugin("obs-ffmpeg"); // ffmpeg_muxer output
        obs_sys::obs_post_load_modules();
    }
}

/// ffprobe's parsed report on a recorded file: what actually got written,
/// as opposed to what the app believes it asked for.
#[derive(Debug)]
struct ProbeResult {
    duration_secs: f64,
    nb_frames: u64,
    fps: f64,
}

fn ffprobe(path: &str) -> Option<ProbeResult> {
    let out = std::process::Command::new("ffprobe")
        .args([
            "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=r_frame_rate,nb_read_frames",
            "-show_entries", "format=duration",
            "-count_frames",
            "-of", "default=noprint_wrappers=1",
            path,
        ])
        .output()
        .ok()?;
    if !out.status.success() {
        eprintln!("[vslice] ffprobe failed: {}", String::from_utf8_lossy(&out.stderr));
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
            "nb_read_frames" => nb_frames = val.parse().unwrap_or(0),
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

fn init_obs_and_embed(window: &WebviewWindow, out_dir: &std::path::Path) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let inner_size = window.inner_size().unwrap();
    let logical_w = inner_size.width as f64 / scale;
    let logical_h = inner_size.height as f64 / scale;

    let region_x = 0.0;
    let region_y = HEADER_H;
    let region_w = logical_w;
    let region_h = (logical_h - HEADER_H - FOOTER_H).max(1.0);

    let ns_window = window.ns_window().expect("ns_window() failed — not on macOS?");
    let surface = embed_macos::attach_native_surface(ns_window, region_x, region_y, region_w, region_h);
    println!("[vslice] native NSView attached at ({region_x}, {region_y}) {region_w}x{region_h}");

    unsafe {
        let locale = cstr("en-US");
        let ok = obs_sys::obs_startup(locale.as_ptr(), std::ptr::null(), std::ptr::null_mut());
        assert!(ok, "obs_startup failed");

        load_obs_modules();

        let module = cstr("/Applications/OBS.app/Contents/Frameworks/libobs-metal.dylib");
        let cx = (region_w * scale) as u32;
        let cy = (region_h * scale) as u32;
        let mut ovi = obs_sys::obs_video_info {
            graphics_module: module.as_ptr(),
            fps_num: FPS,
            fps_den: 1,
            base_width: cx,
            base_height: cy,
            output_width: cx,
            output_height: cy,
            output_format: obs_sys::VIDEO_FORMAT_NV12,
            adapter: 0,
            gpu_conversion: true,
            colorspace: obs_sys::VIDEO_CS_DEFAULT,
            range: obs_sys::VIDEO_RANGE_DEFAULT,
            scale_type: obs_sys::OBS_SCALE_BICUBIC,
        };
        let reset = obs_sys::obs_reset_video(&mut ovi as *mut _);
        assert_eq!(reset, 0, "obs_reset_video failed");
        println!("[vslice] video reset: {cx}x{cy} @ {FPS}fps");

        // screen_capture's ScreenCaptureKit backend pushes system-audio
        // samples into the pipeline whenever the OS makes them available —
        // it has no setting to turn that off — and obs_source_output_audio
        // segfaults (confirmed via a crash report, not guessed) if the
        // global audio subsystem was never initialized. Phase 1 attaches
        // no audio encoder and writes no audio track; this call exists
        // purely so the source doesn't crash the process on arrival of a
        // system-audio sample it was never asked to emit anywhere.
        let audio_info = obs_sys::obs_audio_info { samples_per_sec: 48000, speakers: obs_sys::SPEAKERS_STEREO };
        let audio_ok = obs_sys::obs_reset_audio(&audio_info as *const _);
        println!("[vslice] obs_reset_audio -> {audio_ok}");

        // --- real screen capture, not a placeholder colour ---
        let src_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_int(src_settings, cstr("display").as_ptr(), 0);
        obs_sys::obs_data_set_bool(src_settings, cstr("show_cursor").as_ptr(), true);
        let source = obs_sys::obs_source_create(
            cstr("screen_capture").as_ptr(),
            cstr("vslice-screen").as_ptr(),
            src_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(src_settings);
        assert!(!source.is_null(), "screen_capture source creation failed");

        let scene = obs_sys::obs_scene_create(cstr("vslice-scene").as_ptr());
        obs_sys::obs_scene_add(scene, source);
        let scene_source = obs_sys::obs_scene_get_source(scene);
        obs_sys::obs_set_output_source(0, scene_source);
        println!("[vslice] screen_capture source live on channel 0");

        // --- preview: same mechanism Phase 0 proved ---
        let init_data = obs_sys::gs_init_data {
            window: obs_sys::gs_window { view: surface },
            cx,
            cy,
            num_backbuffers: 2,
            format: obs_sys::GS_BGRA,
            zsformat: obs_sys::GS_ZS_NONE,
            adapter: 0,
        };
        let display = obs_sys::obs_display_create(&init_data as *const _, 0x000000FF);
        assert!(!display.is_null(), "obs_display_create returned null");
        obs_sys::obs_display_add_draw_callback(display, draw_main_texture, std::ptr::null_mut());
        println!("[vslice] preview live");

        *STATE.lock().unwrap() = Some(ObsState { display, surface });

        // --- encoder + output: the part Phase 0 never touched ---
        let enc_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_string(enc_settings, cstr("rate_control").as_ptr(), cstr("CBR").as_ptr());
        obs_sys::obs_data_set_int(enc_settings, cstr("bitrate").as_ptr(), 6000);
        obs_sys::obs_data_set_int(enc_settings, cstr("keyint_sec").as_ptr(), 2);
        obs_sys::obs_data_set_string(enc_settings, cstr("preset").as_ptr(), cstr("veryfast").as_ptr());
        let encoder = obs_sys::obs_video_encoder_create(
            cstr("obs_x264").as_ptr(),
            cstr("vslice-encoder").as_ptr(),
            enc_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(enc_settings);
        assert!(!encoder.is_null(), "obs_x264 encoder creation failed");
        obs_sys::obs_encoder_set_video(encoder, obs_sys::obs_get_video());

        // ffmpeg_muxer is registered with OBS_OUTPUT_AV (confirmed by
        // reading plugins/obs-ffmpeg/obs-ffmpeg-mux.c:866) — it structurally
        // requires both a video AND an audio encoder to start at all, even
        // for what should be a video-only recording. No source is routed
        // onto the audio mixer, so this produces a silent track rather than
        // pulling in a real audio path, honoring Phase 1's "no audio" scope
        // for what's actually captured — it's a container-format tax, not
        // a design choice.
        let aud_settings = obs_sys::obs_data_create();
        let audio_encoder = obs_sys::obs_audio_encoder_create(
            cstr("CoreAudio_AAC").as_ptr(),
            cstr("vslice-audio").as_ptr(),
            aud_settings,
            0,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(aud_settings);
        assert!(!audio_encoder.is_null(), "CoreAudio_AAC encoder creation failed");
        obs_sys::obs_encoder_set_audio(audio_encoder, obs_sys::obs_get_audio());

        let out_path = out_dir.join("vslice_recording.mp4");
        let out_path_str = out_path.to_str().unwrap().to_string();
        let out_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_string(out_settings, cstr("path").as_ptr(), cstr(&out_path_str).as_ptr());
        let output = obs_sys::obs_output_create(
            cstr("ffmpeg_muxer").as_ptr(),
            cstr("vslice-output").as_ptr(),
            out_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(out_settings);
        assert!(!output.is_null(), "ffmpeg_muxer output creation failed");
        obs_sys::obs_output_set_video_encoder(output, encoder);
        obs_sys::obs_output_set_audio_encoder(output, audio_encoder, 0);

        // --- record for a precisely wall-clock-measured window ---
        let started = obs_sys::obs_output_start(output);
        if !started {
            let err = obs_sys::obs_output_get_last_error(output);
            let msg = if err.is_null() {
                "(no error string)".to_string()
            } else {
                std::ffi::CStr::from_ptr(err).to_string_lossy().to_string()
            };
            panic!("obs_output_start failed: {msg}");
        }
        println!("[vslice] recording started -> {out_path_str}");
        let record_start = Instant::now();

        std::thread::sleep(Duration::from_secs_f64(RECORD_SECS));
        // This is the number we actually hold the recording to: wall-clock
        // time from obs_output_start to the moment we asked it to stop —
        // not including however long the muxer then takes to flush.
        let wall_clock_secs = record_start.elapsed().as_secs_f64();

        obs_sys::obs_output_stop(output);
        // obs_output_stop is asynchronous (the muxer needs to flush and
        // close the file); poll obs_output_active rather than assume it's
        // done the instant this call returns.
        let stop_deadline = Instant::now() + Duration::from_secs(5);
        while obs_sys::obs_output_active(output) && Instant::now() < stop_deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        println!("[vslice] recording stopped. requested={RECORD_SECS:.3}s wall_clock={wall_clock_secs:.3}s");

        obs_sys::obs_output_release(output);
        obs_sys::obs_encoder_release(encoder);
        obs_sys::obs_encoder_release(audio_encoder);

        // --- verify: does the file's own timebase agree with wall clock? ---
        let probe = ffprobe(&out_path_str);
        let report = match &probe {
            Some(p) => {
                let delta_ms = (p.duration_secs - wall_clock_secs) * 1000.0;
                format!(
                    "ffprobe: duration={:.3}s (wall_clock={wall_clock_secs:.3}s, Δ={delta_ms:+.1}ms) frames={} fps={:.2}",
                    p.duration_secs, p.nb_frames, p.fps
                )
            }
            None => "ffprobe failed — see stderr".to_string(),
        };
        println!("[vslice] {report}");

        // --- trim test: a UI-style cut computed in wall-clock terms,
        // applied with -c copy, then re-probed. If the container's
        // timebase is honest (which the current app's WebM/MediaRecorder
        // pipeline is not — see doc/studio_architecture_plan.md section 1),
        // this trim lands within a frame or two of the intended duration.
        let mut trim_report = String::new();
        if let Some(p) = &probe {
            let trim_start = p.duration_secs * 0.25;
            let trim_end = p.duration_secs * 0.75;
            let expected = trim_end - trim_start;
            let trimmed_path = out_dir.join("vslice_trimmed.mp4");
            let trim_ok = std::process::Command::new("ffmpeg")
                .args([
                    "-y", "-i", &out_path_str,
                    "-ss", &trim_start.to_string(),
                    "-to", &trim_end.to_string(),
                    "-c", "copy",
                    trimmed_path.to_str().unwrap(),
                ])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false);
            if trim_ok {
                if let Some(tp) = ffprobe(trimmed_path.to_str().unwrap()) {
                    let delta_ms = (tp.duration_secs - expected) * 1000.0;
                    trim_report = format!(
                        "trim [{trim_start:.3}s, {trim_end:.3}s] -> expected {expected:.3}s, got {:.3}s (Δ={delta_ms:+.1}ms)",
                        tp.duration_secs
                    );
                } else {
                    trim_report = "trim applied but re-probe failed".to_string();
                }
            } else {
                trim_report = "ffmpeg trim command failed".to_string();
            }
        }
        println!("[vslice] {trim_report}");

        // --- hand the numbers and the file to the frontend for playback ---
        let bytes = std::fs::read(&out_path_str).unwrap_or_default();
        let data_url = format!("data:video/mp4;base64,{}", base64_encode(&bytes));
        let _ = window.emit(
            "vslice-result",
            serde_json::json!({
                "requestedSecs": RECORD_SECS,
                "probe": report,
                "trim": trim_report,
                "videoDataUrl": data_url,
            }),
        );
    }
}

/// Minimal base64 encoder — avoids pulling in a crate for a throwaway
/// spike's one call site.
fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0];
        let b1 = *chunk.get(1).unwrap_or(&0);
        let b2 = *chunk.get(2).unwrap_or(&0);
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(b2 & 0x3f) as usize] as char } else { '=' });
    }
    out
}

fn main() {
    let out_dir = std::env::temp_dir().join("obs-vertical-slice");
    std::fs::create_dir_all(&out_dir).expect("failed to create output dir");
    println!("[vslice] output dir: {}", out_dir.display());

    tauri::Builder::default()
        .setup(move |app| {
            let window = app.get_webview_window("main").unwrap();
            let w2 = window.clone();
            let out_dir = out_dir.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                let w3 = w2.clone();
                w2.run_on_main_thread(move || init_obs_and_embed(&w3, &out_dir)).ok();
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
