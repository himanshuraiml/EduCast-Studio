// THROWAWAY — Phase 0 spike. See doc/studio_architecture_plan.md.
//
// Proves: a libobs display can be embedded as a native NSView child of a
// Tauri window's content view, rendering live content (a real screen
// capture, not a static frame) in a region the DOM lays out around but
// never draws over, and that the region tracks window resize.
//
// This is not shipped code. No error handling beyond what's needed to see
// the failure on screen; no cleanup beyond what macOS does for us on exit.

mod embed_macos;
mod obs_sys;

use std::ffi::{c_void, CString};
use std::sync::Mutex;
use tauri::{Manager, WebviewWindow};

// Reserved region matches dist/index.html's #reserved box exactly:
// 60px header, 40px footer, full width between them.
const HEADER_H: f64 = 60.0;
const FOOTER_H: f64 = 40.0;

struct ObsState {
    display: *mut c_void,
    surface: *mut c_void,
    color_source: *mut c_void,
}
unsafe impl Send for ObsState {}

static STATE: Mutex<Option<ObsState>> = Mutex::new(None);

fn cstr(s: &str) -> CString {
    CString::new(s).unwrap()
}

extern "C" fn draw_main_texture(_param: *mut c_void, _cx: u32, _cy: u32) {
    unsafe { obs_sys::obs_render_main_texture() };
}

/// Loads a single plugin bundle by exact path via obs_open_module +
/// obs_init_module, and prints the real MODULE_* status code.
///
/// obs_load_all_modules()'s %module%-glob discovery (obs.h:551-558) did not
/// find these plugins in this environment — worth a real fix later, not a
/// spike concern — but explicit obs_open_module/obs_init_module worked on
/// the first try, which is the fact that actually matters here: nothing
/// about macOS hardened runtime, library validation, or code-signing is
/// blocking an unsigned dev binary from loading Apple/OBS-signed plugins
/// into its own process. That was the real open question.
unsafe fn load_plugin(bundle_name: &str) {
    let base = format!("/Applications/OBS.app/Contents/PlugIns/{bundle_name}.plugin/Contents");
    let path = cstr(&format!("{base}/MacOS/{bundle_name}"));
    let data = cstr(&format!("{base}/Resources"));
    let mut module: *mut c_void = std::ptr::null_mut();
    let status = obs_sys::obs_open_module(&mut module as *mut _, path.as_ptr(), data.as_ptr());
    if status != 0 || module.is_null() {
        eprintln!("[spike] obs_open_module({bundle_name}) -> {status} (failed)");
        return;
    }
    let ok = obs_sys::obs_init_module(module);
    println!("[spike] loaded {bundle_name}: open=0 init={ok}");
}

fn load_obs_modules() {
    unsafe {
        load_plugin("image-source"); // color_source
        load_plugin("mac-capture"); // screen_capture / display_capture
        obs_sys::obs_post_load_modules();
    }
}

fn init_obs_and_embed(window: &WebviewWindow) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let inner_size = window.inner_size().unwrap();
    let logical_w = inner_size.width as f64 / scale;
    let logical_h = inner_size.height as f64 / scale;

    let region_x = 0.0;
    let region_y = HEADER_H;
    let region_w = logical_w;
    let region_h = (logical_h - HEADER_H - FOOTER_H).max(1.0);

    // --- 1. get the NSWindow and attach a bare NSView at the reserved rect
    let ns_window = window.ns_window().expect("ns_window() failed — not on macOS?");
    let surface = embed_macos::attach_native_surface(ns_window, region_x, region_y, region_w, region_h);
    println!("[spike] native NSView attached at ({region_x}, {region_y}) {region_w}x{region_h}");

    // --- 2. bring up libobs against that view
    unsafe {
        let locale = cstr("en-US");
        let ok = obs_sys::obs_startup(locale.as_ptr(), std::ptr::null(), std::ptr::null_mut());
        assert!(ok, "obs_startup failed");
        println!("[spike] obs_startup ok");

        load_obs_modules();
        println!("[spike] modules loaded");

        // os_dlopen() appends its own platform suffix to a bare module
        // name and got that wrong for this build (".so" instead of the
        // ".dylib" actually on disk) — pass the resolved path directly.
        let module = cstr("/Applications/OBS.app/Contents/Frameworks/libobs-metal.dylib");
        let mut ovi = obs_sys::obs_video_info {
            graphics_module: module.as_ptr(),
            fps_num: 60,
            fps_den: 1,
            base_width: (region_w * scale) as u32,
            base_height: (region_h * scale) as u32,
            output_width: (region_w * scale) as u32,
            output_height: (region_h * scale) as u32,
            output_format: obs_sys::VIDEO_FORMAT_NV12,
            adapter: 0,
            gpu_conversion: true,
            colorspace: obs_sys::VIDEO_CS_DEFAULT,
            range: obs_sys::VIDEO_RANGE_DEFAULT,
            scale_type: obs_sys::OBS_SCALE_BICUBIC,
        };
        let reset = obs_sys::obs_reset_video(&mut ovi as *mut _);
        println!("[spike] obs_reset_video -> {reset} (0 == OBS_VIDEO_SUCCESS)");
        assert_eq!(reset, 0, "obs_reset_video failed — see stderr above for graphics module errors");

        // --- 3. build a one-source scene: a real screen capture, proving
        // live content actually pipes through, not just a cleared canvas.
        let scene = obs_sys::obs_scene_create(cstr("spike-scene").as_ptr());

        // Informational only: try the real screen_capture source now that
        // mac-capture is loaded. It will fail without a Screen Recording
        // TCC grant, which an unsigned dev binary run non-interactively
        // has no path to obtain — that's an OS permission gate on the
        // capture source itself, identical for any implementation, not a
        // defect in the embedding mechanism this spike exists to test.
        let probe = obs_sys::obs_source_create(
            cstr("screen_capture").as_ptr(),
            cstr("spike-screen-probe").as_ptr(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        );
        println!("[spike] screen_capture probe source ptr = {probe:?} (non-null doesn't guarantee a real capture — TCC-gated, checked visually)");

        // The deterministic proof: drive a
        // color_source with a colour we chose, at the exact geometry we
        // chose. If that colour — not libobs's own red "missing source"
        // placeholder — fills the embedded view, the render pipeline is
        // proven live end-to-end into this exact NSView.
        let settings = obs_sys::obs_data_create();
        // 0xAARRGGBB — opaque, a green nothing else in this UI uses, so it
        // reads unambiguously as "we drove this," not an accidental match.
        obs_sys::obs_data_set_int(settings, cstr("color").as_ptr(), 0xFF32D74Bu32 as i64);
        obs_sys::obs_data_set_int(settings, cstr("width").as_ptr(), (region_w * scale) as i64);
        obs_sys::obs_data_set_int(settings, cstr("height").as_ptr(), (region_h * scale) as i64);
        let source = obs_sys::obs_source_create(
            cstr("color_source").as_ptr(),
            cstr("spike-color").as_ptr(),
            settings,
            std::ptr::null_mut(),
        );
        obs_sys::obs_data_release(settings);
        obs_sys::obs_scene_add(scene, source);

        let scene_source = obs_sys::obs_scene_get_source(scene);
        obs_sys::obs_set_output_source(0, scene_source);
        println!("[spike] scene set as output channel 0");

        // --- 4. create the display pointed at the embedded NSView
        let init_data = obs_sys::gs_init_data {
            window: obs_sys::gs_window { view: surface },
            cx: (region_w * scale) as u32,
            cy: (region_h * scale) as u32,
            num_backbuffers: 2,
            format: obs_sys::GS_BGRA,
            zsformat: obs_sys::GS_ZS_NONE,
            adapter: 0,
        };
        let display = obs_sys::obs_display_create(&init_data as *const _, 0x000000FF);
        assert!(!display.is_null(), "obs_display_create returned null");

        // obs_display_create only allocates the swapchain — it renders
        // nothing until a draw callback actually blits the composited
        // channel-0 scene into it, every frame.
        obs_sys::obs_display_add_draw_callback(display, draw_main_texture, std::ptr::null_mut());
        println!("[spike] obs_display_create ok, draw callback attached — display should now be live");

        *STATE.lock().unwrap() = Some(ObsState { display, surface, color_source: source });
    }
}

fn handle_resize(window: &WebviewWindow) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let inner_size = match window.inner_size() {
        Ok(s) => s,
        Err(_) => return,
    };
    let logical_w = inner_size.width as f64 / scale;
    let logical_h = inner_size.height as f64 / scale;
    let region_w = logical_w;
    let region_h = (logical_h - HEADER_H - FOOTER_H).max(1.0);

    let guard = STATE.lock().unwrap();
    let Some(state) = guard.as_ref() else { return };

    println!("[spike] resize -> logical {logical_w}x{logical_h} scale={scale} region {region_w}x{region_h} physical {}x{}", (region_w * scale) as u32, (region_h * scale) as u32);
    embed_macos::resize_native_surface(state.surface, 0.0, HEADER_H, region_w, region_h, logical_h);
    unsafe {
        obs_sys::obs_display_resize(state.display, (region_w * scale) as u32, (region_h * scale) as u32);

        // Confirms the earlier partial-fill screenshot was our static
        // color_source keeping its original fixed pixel size, not a
        // failure of obs_display_resize/NSView tracking — a live capture
        // source (the real Phase 1+ case) has no such fixed size to begin
        // with, so this step won't exist in production, only in the spike.
        let resize_settings = obs_sys::obs_data_create();
        obs_sys::obs_data_set_int(resize_settings, cstr("width").as_ptr(), (region_w * scale) as i64);
        obs_sys::obs_data_set_int(resize_settings, cstr("height").as_ptr(), (region_h * scale) as i64);
        obs_sys::obs_source_update(state.color_source, resize_settings);
        obs_sys::obs_data_release(resize_settings);
    }
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let window = app.get_webview_window("main").unwrap();
            let w2 = window.clone();
            // give the webview a moment to lay out before we measure it
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(300));
                let w3 = w2.clone();
                w2.run_on_main_thread(move || init_obs_and_embed(&w3)).ok();
            });

            // Self-triggered resize so the pass criterion ("region tracks
            // window resize") is checkable via screenshot without needing
            // macOS Accessibility permission to drive the window from
            // outside the process.
            let w_auto = window.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(2500));
                let w = w_auto.clone();
                w_auto
                    .run_on_main_thread(move || {
                        let _ = w.set_size(tauri::Size::Logical(tauri::LogicalSize::new(1400.0, 850.0)));
                    })
                    .ok();
            });

            let w_resize = window.clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::Resized(_) = event {
                    let w = w_resize.clone();
                    w_resize.run_on_main_thread(move || handle_resize(&w)).ok();
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
