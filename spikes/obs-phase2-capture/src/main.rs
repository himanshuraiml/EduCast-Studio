// Phase 2 capture completeness. See doc/studio_architecture_plan.md.
//
// Builds on Phase 1's vertical slice (screen source, native preview,
// record-and-verify). Adds: a real camera source composited as a
// picture-in-picture over the screen, real mic and system-audio sources,
// three audio tracks in one file (mix / raw mic / raw system) rather than
// one mixed-down track, device enumeration, and a live scene-item
// visibility toggle standing in for multi-camera switching.
//
// Not shipped code. A failure prints to stderr / panics so the cause is
// visible; no production error handling.

mod devices;
mod embed_macos;
mod obs_sys;

use std::ffi::{c_void, CString};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, WebviewWindow};

const HEADER_H: f64 = 60.0;
const FOOTER_H: f64 = 40.0;
const RECORD_SECS: f64 = 8.0;
const FPS: u32 = 30;

// Audio mixer bit assignments — this is the "three tracks in one file"
// decision from doc/studio_architecture_plan.md section 3.1, expressed as
// libobs mixer routing: a source can be sent to more than one mixer at
// once by OR-ing bits together.
const MIXER_MIX: u32 = 1 << 0; // track 1: mic + system, mixed
const MIXER_RAW_MIC: u32 = 1 << 1; // track 2: mic alone
const MIXER_RAW_SYSTEM: u32 = 1 << 2; // track 3: system alone

struct ObsState {
    display: *mut c_void,
    surface: *mut c_void,
    camera_item: *mut c_void,
}
unsafe impl Send for ObsState {}

static STATE: Mutex<Option<ObsState>> = Mutex::new(None);

fn cstr(s: &str) -> CString {
    CString::new(s).unwrap()
}

extern "C" fn draw_main_texture(_param: *mut c_void, _cx: u32, _cy: u32) {
    unsafe { obs_sys::obs_render_main_texture() };
}

/// Peak amplitude seen on the mic source, scaled by 1e6 so it can live in
/// an AtomicU64 without floats. Written by the audio callback (on libobs's
/// audio thread), read when the recording finishes.
static MIC_PEAK_X1E6: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static MIC_CALLBACK_HITS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Taps the mic source's raw samples before mixing. libobs delivers source
/// audio as planar 32-bit float, so plane 0 is read directly as f32.
extern "C" fn mic_probe(
    _param: *mut c_void,
    _source: *mut c_void,
    audio: *const obs_sys::audio_data,
    _muted: bool,
) {
    use std::sync::atomic::Ordering;
    unsafe {
        if audio.is_null() {
            return;
        }
        let a = &*audio;
        MIC_CALLBACK_HITS.fetch_add(1, Ordering::Relaxed);
        let plane = a.data[0];
        if plane.is_null() || a.frames == 0 {
            return;
        }
        let samples = std::slice::from_raw_parts(plane as *const f32, a.frames as usize);
        let peak = samples.iter().fold(0.0f32, |acc, s| acc.max(s.abs()));
        let scaled = (peak * 1_000_000.0) as u64;
        MIC_PEAK_X1E6.fetch_max(scaled, Ordering::Relaxed);
    }
}

unsafe fn load_plugin(bundle_name: &str) -> bool {
    let base = format!("/Applications/OBS.app/Contents/PlugIns/{bundle_name}.plugin/Contents");
    let path = cstr(&format!("{base}/MacOS/{bundle_name}"));
    let data = cstr(&format!("{base}/Resources"));
    let mut module: *mut c_void = std::ptr::null_mut();
    let status = obs_sys::obs_open_module(&mut module as *mut _, path.as_ptr(), data.as_ptr());
    if status != 0 || module.is_null() {
        eprintln!("[p2] obs_open_module({bundle_name}) -> {status} (failed)");
        return false;
    }
    let ok = obs_sys::obs_init_module(module);
    println!("[p2] loaded {bundle_name}: init={ok}");
    ok
}

fn load_obs_modules() {
    unsafe {
        load_plugin("mac-capture"); // screen_capture, coreaudio_input_capture, coreaudio_output_capture
        load_plugin("mac-avcapture"); // camera (macos-avcapture)
        load_plugin("obs-x264");
        load_plugin("coreaudio-encoder"); // AAC, needed 3x now — one per track
        load_plugin("obs-ffmpeg");
        obs_sys::obs_post_load_modules();
    }
}

#[derive(Debug)]
struct StreamInfo {
    codec_type: String,
    codec_name: String,
}

#[derive(Debug, Default)]
struct ProbeResult {
    duration_secs: f64,
    nb_frames: u64,
    fps: f64,
    streams: Vec<StreamInfo>,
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
        eprintln!("[p2] ffprobe (format) failed: {}", String::from_utf8_lossy(&out.stderr));
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut result = ProbeResult::default();
    for line in text.lines() {
        let Some((key, val)) = line.split_once('=') else { continue };
        match key {
            "duration" => result.duration_secs = val.parse().unwrap_or(0.0),
            "nb_read_frames" => result.nb_frames = val.parse().unwrap_or(0),
            "r_frame_rate" => {
                if let Some((n, d)) = val.split_once('/') {
                    let n: f64 = n.parse().unwrap_or(0.0);
                    let d: f64 = d.parse().unwrap_or(1.0);
                    if d > 0.0 {
                        result.fps = n / d;
                    }
                }
            }
            _ => {}
        }
    }

    // Separate call: stream codec_type/codec_name for every stream, so we
    // can count audio tracks. Kept apart from the call above because mixing
    // -select_streams v:0 with an all-streams listing in one invocation is
    // more ffprobe-output-format fragility than this throwaway code needs.
    let out2 = std::process::Command::new("ffprobe")
        .args(["-v", "error", "-show_entries", "stream=codec_type,codec_name", "-of", "csv=p=0", path])
        .output()
        .ok()?;
    for line in String::from_utf8_lossy(&out2.stdout).lines() {
        // Don't assume field order — ffprobe's csv writer follows its own
        // canonical field ordering, not necessarily the order given to
        // -show_entries. Whichever token is literally "video" or "audio"
        // is the type; the other is the codec name.
        let parts: Vec<&str> = line.split(',').collect();
        if parts.len() != 2 {
            continue;
        }
        let (ctype, cname) = if parts[0] == "video" || parts[0] == "audio" {
            (parts[0], parts[1])
        } else {
            (parts[1], parts[0])
        };
        result.streams.push(StreamInfo { codec_type: ctype.to_string(), codec_name: cname.to_string() });
    }

    Some(result)
}

fn init_obs_and_embed(window: &WebviewWindow, out_dir: &std::path::Path) {
    // --- device enumeration (doc/studio_architecture_plan.md Phase 2: "device enumeration and hot-swap") ---
    let cameras = devices::list_cameras();
    let audio_devices = devices::list_audio_devices();
    println!("[p2] cameras found: {:?}", cameras.iter().map(|c| &c.name).collect::<Vec<_>>());
    println!("[p2] audio devices found: {:?}", audio_devices.iter().map(|a| &a.name).collect::<Vec<_>>());
    let camera_uid = cameras.first().map(|c| c.unique_id.clone());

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
    println!("[p2] native NSView attached at ({region_x}, {region_y}) {region_w}x{region_h}");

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
        println!("[p2] video reset: {cx}x{cy} @ {FPS}fps");

        // Phase 1 finding: obs_reset_audio must happen before any source
        // that might push audio samples exists, or screen_capture's system
        // audio segfaults the process on arrival of its first sample.
        let audio_info = obs_sys::obs_audio_info { samples_per_sec: 48000, speakers: obs_sys::SPEAKERS_STEREO };
        let audio_ok = obs_sys::obs_reset_audio(&audio_info as *const _);
        println!("[p2] obs_reset_audio -> {audio_ok}");

        // --- screen (unchanged from Phase 1) ---
        let src_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_int(src_settings, cstr("display").as_ptr(), 0);
        obs_sys::obs_data_set_bool(src_settings, cstr("show_cursor").as_ptr(), true);
        let screen_source = obs_sys::obs_source_create(
            cstr("screen_capture").as_ptr(),
            cstr("p2-screen").as_ptr(),
            src_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(src_settings);
        assert!(!screen_source.is_null(), "screen_capture source creation failed");

        // Every new source defaults to audio_mixers = 0xFF (libobs/obs-
        // source.c:260), so screen_capture's bundled system audio would
        // otherwise land on all three tracks. The dedicated system-audio
        // source below owns that job, so this copy is excluded entirely.
        obs_sys::obs_source_set_audio_mixers(screen_source, 0);

        let scene = obs_sys::obs_scene_create(cstr("p2-scene").as_ptr());
        obs_sys::obs_scene_add(scene, screen_source);

        // --- camera, composited as a picture-in-picture rectangle ---
        // enable_audio=false: the camera's own mic channel (if it has one)
        // is not what we want feeding the audio graph — coreaudio_input_
        // capture below is the single, deliberate mic path, matching the
        // architecture's "raw mic" track rather than whatever a webcam's
        // built-in element happens to pick up.
        let cam_settings = obs_sys::obs_data_create();
        if let Some(uid) = &camera_uid {
            obs_sys::obs_data_set_string(cam_settings, cstr("device").as_ptr(), cstr(uid).as_ptr());
        }
        obs_sys::obs_data_set_bool(cam_settings, cstr("enable_audio").as_ptr(), false);
        let camera_source = obs_sys::obs_source_create(
            cstr("macos-avcapture").as_ptr(),
            cstr("p2-camera").as_ptr(),
            cam_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(cam_settings);
        let camera_item = if !camera_source.is_null() {
            // Same 0xFF-default issue as screen_source above — belt and
            // braces alongside enable_audio=false in its settings, since
            // that setting's exact effect on the underlying audio_mixers
            // default was not independently confirmed.
            obs_sys::obs_source_set_audio_mixers(camera_source, 0);
            let item = obs_sys::obs_scene_add(scene, camera_source);
            // Bottom-right corner, ~22% of canvas width, aspect preserved —
            // the same picture-in-picture placement the app's own layout
            // presets already use (PreviewCanvas.tsx's `case 1`).
            let pip_w = cx as f32 * 0.22;
            let pip_h = cy as f32 * 0.22;
            let pos = obs_sys::vec2 { x: cx as f32 - pip_w - 24.0, y: cy as f32 - pip_h - 24.0 };
            let bounds = obs_sys::vec2 { x: pip_w, y: pip_h };
            obs_sys::obs_sceneitem_set_bounds_type(item, obs_sys::OBS_BOUNDS_SCALE_INNER);
            obs_sys::obs_sceneitem_set_bounds(item, &bounds as *const _);
            obs_sys::obs_sceneitem_set_pos(item, &pos as *const _);
            println!("[p2] camera live as picture-in-picture (device: {:?})", camera_uid);
            item
        } else {
            eprintln!("[p2] camera_source creation failed — continuing screen-only (device list was {:?})", cameras);
            std::ptr::null_mut()
        };

        let scene_source = obs_sys::obs_scene_get_source(scene);
        obs_sys::obs_set_output_source(0, scene_source);

        // --- mic + system audio, routed to three mixer tracks ---
        // Track 1 (MIXER_MIX) gets both — that's the single "what the
        // viewer hears" mix. Tracks 2 and 3 each get exactly one source
        // raw, unmixed, so Refine mode (doc/studio_architecture_plan.md
        // section 5, Phase 6) can rebalance or mute either after the fact
        // without having recorded them pre-mixed and unrecoverable.
        let mic_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_string(mic_settings, cstr("device_id").as_ptr(), cstr("default").as_ptr());
        let mic_source = obs_sys::obs_source_create(
            cstr("coreaudio_input_capture").as_ptr(),
            cstr("p2-mic").as_ptr(),
            mic_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(mic_settings);
        assert!(!mic_source.is_null(), "coreaudio_input_capture creation failed");
        obs_sys::obs_source_set_audio_mixers(mic_source, MIXER_MIX | MIXER_RAW_MIC);
        obs_sys::obs_source_add_audio_capture_callback(mic_source, mic_probe, std::ptr::null_mut());

        // Dedicated system audio via ScreenCaptureKit (macOS 13+, no
        // device_id needed).
        let sys_source = obs_sys::obs_source_create(
            cstr("sck_audio_capture").as_ptr(),
            cstr("p2-system").as_ptr(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        );
        assert!(!sys_source.is_null(), "sck_audio_capture creation failed");
        obs_sys::obs_source_set_audio_mixers(sys_source, MIXER_MIX | MIXER_RAW_SYSTEM);

        // THE MIC FIX. Creating an audio source is not enough for it to be
        // heard. libobs's audio_callback (libobs/obs-audio.c) renders every
        // audio source, but the mix step only iterates `root_nodes`, which
        // are filled exclusively from output channels. A source that is
        // neither in the scene nor on a channel is captured and then
        // silently discarded — confirmed with a probe showing the mic
        // source receiving -12 dBFS while every mix track read -91 dB.
        //
        // This same omission is why coreaudio_output_capture and a
        // standalone sck_audio_capture "produced silence" earlier. They
        // were never broken; they were never mixed.
        //
        // Channel numbers follow OBS's own convention: 0 is the scene,
        // 1-2 are desktop audio, 3-5 are mic/aux.
        obs_sys::obs_set_output_source(1, sys_source);
        obs_sys::obs_set_output_source(3, mic_source);

        println!("[p2] mic (ch3) + system (ch1) routed: track1=mix track2=raw-mic track3=raw-system");

        // --- preview: unchanged mechanism from Phase 0 ---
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
        println!("[p2] preview live");

        *STATE.lock().unwrap() = Some(ObsState { display, surface, camera_item });

        // --- video encoder (unchanged) ---
        let enc_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_string(enc_settings, cstr("rate_control").as_ptr(), cstr("CBR").as_ptr());
        obs_sys::obs_data_set_int(enc_settings, cstr("bitrate").as_ptr(), 6000);
        obs_sys::obs_data_set_int(enc_settings, cstr("keyint_sec").as_ptr(), 2);
        obs_sys::obs_data_set_string(enc_settings, cstr("preset").as_ptr(), cstr("veryfast").as_ptr());
        let video_encoder = obs_sys::obs_video_encoder_create(
            cstr("obs_x264").as_ptr(),
            cstr("p2-video-enc").as_ptr(),
            enc_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(enc_settings);
        assert!(!video_encoder.is_null(), "obs_x264 encoder creation failed");
        obs_sys::obs_encoder_set_video(video_encoder, obs_sys::obs_get_video());

        // --- three audio encoders, one per mixer track ---
        let mut audio_encoders = Vec::new();
        for (idx, label) in [(0usize, "mix"), (1, "raw-mic"), (2, "raw-system")] {
            let settings = obs_sys::obs_data_create();
            let enc = obs_sys::obs_audio_encoder_create(
                cstr("CoreAudio_AAC").as_ptr(),
                cstr(&format!("p2-audio-{label}")).as_ptr(),
                settings,
                idx,
                std::ptr::null_mut(),
            );
            obs_sys::obs_data_release(settings);
            assert!(!enc.is_null(), "CoreAudio_AAC encoder creation failed for track {idx} ({label})");
            obs_sys::obs_encoder_set_audio(enc, obs_sys::obs_get_audio());
            audio_encoders.push(enc);
        }

        let out_path = out_dir.join("p2_recording.mp4");
        let out_path_str = out_path.to_str().unwrap().to_string();
        let out_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_string(out_settings, cstr("path").as_ptr(), cstr(&out_path_str).as_ptr());
        let output = obs_sys::obs_output_create(
            cstr("ffmpeg_muxer").as_ptr(),
            cstr("p2-output").as_ptr(),
            out_settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(out_settings);
        assert!(!output.is_null(), "ffmpeg_muxer output creation failed");
        obs_sys::obs_output_set_video_encoder(output, video_encoder);
        for (idx, enc) in audio_encoders.iter().enumerate() {
            obs_sys::obs_output_set_audio_encoder(output, *enc, idx);
        }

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
        println!("[p2] recording started ({RECORD_SECS}s) -> {out_path_str}");
        let record_start = Instant::now();

        // --- multi-camera switch mechanism, exercised mid-recording ---
        // Only one physical camera exists on this machine (confirmed via
        // system_profiler), so this cannot prove switching *between two
        // real devices*. What it does prove: toggling which scene item is
        // visible while actively recording doesn't glitch the encoder or
        // crash the process — the actual mechanism a device switch would
        // use. See FINDINGS.md.
        if !camera_item.is_null() {
            std::thread::sleep(Duration::from_secs_f64(RECORD_SECS * 0.33));
            obs_sys::obs_sceneitem_set_visible(camera_item, false);
            println!("[p2] camera hidden (switch mechanism, t={:.2}s)", record_start.elapsed().as_secs_f64());
            std::thread::sleep(Duration::from_secs_f64(RECORD_SECS * 0.34));
            obs_sys::obs_sceneitem_set_visible(camera_item, true);
            println!("[p2] camera shown again (t={:.2}s)", record_start.elapsed().as_secs_f64());
            let remaining = RECORD_SECS - record_start.elapsed().as_secs_f64();
            if remaining > 0.0 {
                std::thread::sleep(Duration::from_secs_f64(remaining));
            }
        } else {
            std::thread::sleep(Duration::from_secs_f64(RECORD_SECS));
        }
        let wall_clock_secs = record_start.elapsed().as_secs_f64();

        obs_sys::obs_output_stop(output);
        let stop_deadline = Instant::now() + Duration::from_secs(5);
        while obs_sys::obs_output_active(output) && Instant::now() < stop_deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        println!("[p2] recording stopped. requested={RECORD_SECS:.3}s wall_clock={wall_clock_secs:.3}s");

        // Did the mic source itself ever see a non-zero sample? This
        // distinguishes a device delivering silence (TCC, wrong device,
        // muted input) from our own routing dropping real audio.
        {
            use std::sync::atomic::Ordering;
            let hits = MIC_CALLBACK_HITS.load(Ordering::Relaxed);
            let peak = MIC_PEAK_X1E6.load(Ordering::Relaxed) as f64 / 1_000_000.0;
            let dbfs = if peak > 0.0 { 20.0 * peak.log10() } else { f64::NEG_INFINITY };
            println!("[p2] mic source probe: {hits} audio callbacks, peak={peak:.6} ({dbfs:.1} dBFS)");
        }

        obs_sys::obs_output_release(output);
        obs_sys::obs_encoder_release(video_encoder);
        for enc in audio_encoders {
            obs_sys::obs_encoder_release(enc);
        }

        // --- verify: timebase, and the thing Phase 1 couldn't test — track count ---
        let probe = ffprobe(&out_path_str);
        match &probe {
            Some(p) => {
                let delta_ms = (p.duration_secs - wall_clock_secs) * 1000.0;
                let audio_count = p.streams.iter().filter(|s| s.codec_type == "audio").count();
                let video_count = p.streams.iter().filter(|s| s.codec_type == "video").count();
                println!(
                    "[p2] ffprobe: duration={:.3}s (wall_clock={wall_clock_secs:.3}s, Δ={delta_ms:+.1}ms) frames={} fps={:.2}",
                    p.duration_secs, p.nb_frames, p.fps
                );
                println!(
                    "[p2] streams: {video_count} video, {audio_count} audio (expected 1 video, 3 audio) — {:?}",
                    p.streams.iter().map(|s| format!("{}:{}", s.codec_type, s.codec_name)).collect::<Vec<_>>()
                );
                if audio_count == 3 {
                    println!("[p2] PASS: three independent audio tracks confirmed in the container");
                } else {
                    println!("[p2] FAIL: expected 3 audio streams, ffprobe found {audio_count}");
                }
            }
            None => println!("[p2] ffprobe failed — see stderr"),
        }
    }
}

fn main() {
    let out_dir = std::env::temp_dir().join("obs-phase2-capture");
    std::fs::create_dir_all(&out_dir).expect("failed to create output dir");
    println!("[p2] output dir: {}", out_dir.display());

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
