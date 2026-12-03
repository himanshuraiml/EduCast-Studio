//! Hand-written, minimal FFI surface against libobs, matched against the
//! headers at obsproject/obs-studio tag 32.2.2 (the version bundled with
//! the installed OBS.app — see /tmp/obs-headers/libobs during the spike).
//!
//! This is deliberately NOT a full bindgen pass. It declares only the
//! handful of functions and structs this throwaway spike calls, with
//! field layout matching libobs/graphics/graphics.h and libobs/obs.h
//! exactly enough to be ABI-compatible for these calls. Production use
//! of libobs should generate real bindings from the vendored headers.
#![allow(dead_code, non_camel_case_types)]

use std::os::raw::{c_char, c_int, c_void};

// ---- graphics.h: struct gs_window / gs_init_data --------------------------
// macOS branch of `struct gs_window` is a single Objective-C object pointer
// (an NSView*, confirmed at graphics.h:480-489 in the vendored header).
#[repr(C)]
pub struct gs_window {
    pub view: *mut c_void, // __unsafe_unretained id view;
}

#[repr(C)]
pub struct gs_init_data {
    pub window: gs_window,
    pub cx: u32,
    pub cy: u32,
    pub num_backbuffers: u32,
    pub format: c_int,   // enum gs_color_format
    pub zsformat: c_int, // enum gs_zstencil_format
    pub adapter: u32,
}

pub const GS_BGRA: c_int = 5; // graphics.h enum gs_color_format
pub const GS_ZS_NONE: c_int = 0; // graphics.h enum gs_zstencil_format

// ---- media-io/video-io.h ---------------------------------------------------
pub const VIDEO_FORMAT_NV12: c_int = 2;
pub const VIDEO_CS_DEFAULT: c_int = 0;
pub const VIDEO_RANGE_DEFAULT: c_int = 0;

// ---- obs.h: struct obs_video_info ------------------------------------------
#[repr(C)]
pub struct obs_video_info {
    pub graphics_module: *const c_char,
    pub fps_num: u32,
    pub fps_den: u32,
    pub base_width: u32,
    pub base_height: u32,
    pub output_width: u32,
    pub output_height: u32,
    pub output_format: c_int, // enum video_format
    pub adapter: u32,
    pub gpu_conversion: bool,
    pub colorspace: c_int,  // enum video_colorspace
    pub range: c_int,       // enum video_range_type
    pub scale_type: c_int,  // enum obs_scale_type
}

pub const OBS_SCALE_BICUBIC: c_int = 2;

// ---- obs.h: struct obs_audio_info / obs_reset_audio ------------------------
// screen_capture's ScreenCaptureKit backend pushes system-audio samples into
// the pipeline whenever it is available, regardless of whether the app
// wants an audio track — obs_source_output_audio then dereferences global
// audio state that only exists once obs_reset_audio has been called, even
// though Phase 1 attaches no audio encoder to the output.
#[repr(C)]
pub struct obs_audio_info {
    pub samples_per_sec: u32,
    pub speakers: c_int, // enum speaker_layout
}
pub const SPEAKERS_STEREO: c_int = 2;

#[repr(C)]
pub struct vec2 {
    pub x: f32,
    pub y: f32,
}

// media-io-defs.h: MAX_AV_PLANES 8
#[repr(C)]
pub struct audio_data {
    pub data: [*mut u8; 8],
    pub frames: u32,
    pub timestamp: u64,
}

pub const OBS_BOUNDS_SCALE_INNER: c_int = 2; // enum obs_bounds_type — scales to fit inside the bounds, preserving aspect

#[link(name = "libobs", kind = "framework")]
extern "C" {
    // lifecycle
    pub fn obs_startup(locale: *const c_char, module_config_path: *const c_char, store: *mut c_void) -> bool;
    pub fn obs_shutdown();

    // module loading — points libobs at OBS.app's own PlugIns directory so
    // real capture sources (display_capture, color_source) are available.
    pub fn obs_add_module_path(bin: *const c_char, data: *const c_char);
    pub fn obs_load_all_modules();
    pub fn obs_post_load_modules();
    pub fn obs_open_module(module: *mut *mut c_void, path: *const c_char, data_path: *const c_char) -> c_int;
    pub fn obs_init_module(module: *mut c_void) -> bool;

    // video subsystem
    pub fn obs_reset_video(ovi: *mut obs_video_info) -> c_int;
    pub fn obs_reset_audio(oai: *const obs_audio_info) -> bool;

    // settings
    pub fn obs_data_create() -> *mut c_void;
    pub fn obs_data_set_int(data: *mut c_void, name: *const c_char, val: i64);
    pub fn obs_data_set_bool(data: *mut c_void, name: *const c_char, val: bool);
    pub fn obs_data_set_string(data: *mut c_void, name: *const c_char, val: *const c_char);
    pub fn obs_data_release(data: *mut c_void);

    // encoders
    pub fn obs_video_encoder_create(
        id: *const c_char,
        name: *const c_char,
        settings: *mut c_void,
        hotkey_data: *mut c_void,
    ) -> *mut c_void;
    pub fn obs_encoder_set_video(encoder: *mut c_void, video: *mut c_void);
    pub fn obs_encoder_release(encoder: *mut c_void);
    pub fn obs_get_video() -> *mut c_void;

    // outputs
    pub fn obs_output_create(
        id: *const c_char,
        name: *const c_char,
        settings: *mut c_void,
        hotkey_data: *mut c_void,
    ) -> *mut c_void;
    pub fn obs_output_set_video_encoder(output: *mut c_void, encoder: *mut c_void);
    pub fn obs_output_set_audio_encoder(output: *mut c_void, encoder: *mut c_void, idx: usize);
    pub fn obs_audio_encoder_create(
        id: *const c_char,
        name: *const c_char,
        settings: *mut c_void,
        mixer_idx: usize,
        hotkey_data: *mut c_void,
    ) -> *mut c_void;
    pub fn obs_encoder_set_audio(encoder: *mut c_void, audio: *mut c_void);
    pub fn obs_get_audio() -> *mut c_void;
    pub fn obs_output_start(output: *mut c_void) -> bool;
    pub fn obs_output_stop(output: *mut c_void);
    pub fn obs_output_active(output: *const c_void) -> bool;
    pub fn obs_output_release(output: *mut c_void);
    pub fn obs_output_get_last_error(output: *mut c_void) -> *const c_char;

    // sources / scenes
    pub fn obs_source_create(
        id: *const c_char,
        name: *const c_char,
        settings: *mut c_void,
        hotkey_data: *mut c_void,
    ) -> *mut c_void;
    pub fn obs_source_release(source: *mut c_void);
    pub fn obs_source_update(source: *mut c_void, settings: *mut c_void);
    pub fn obs_scene_create(name: *const c_char) -> *mut c_void;
    pub fn obs_scene_add(scene: *mut c_void, source: *mut c_void) -> *mut c_void;
    pub fn obs_scene_get_source(scene: *mut c_void) -> *mut c_void;
    pub fn obs_set_output_source(channel: u32, source: *mut c_void);
    pub fn obs_source_set_enabled(source: *mut c_void, enabled: bool);
    pub fn obs_source_set_audio_mixers(source: *mut c_void, mixers: u32);

    // Taps raw samples as they arrive at a single source, before any
    // mixing — lets us tell "the device is delivering silence" apart from
    // "the device is fine and our routing loses it downstream".
    pub fn obs_source_add_audio_capture_callback(
        source: *mut c_void,
        callback: extern "C" fn(*mut c_void, *mut c_void, *const audio_data, bool),
        param: *mut c_void,
    );

    // scene item transform — used to place the camera as a picture-in-
    // picture rectangle over the screen capture, and to toggle between
    // two scene items for the multi-camera switch mechanism.
    pub fn obs_sceneitem_set_pos(item: *mut c_void, pos: *const vec2);
    pub fn obs_sceneitem_set_bounds_type(item: *mut c_void, bounds_type: c_int);
    pub fn obs_sceneitem_set_bounds(item: *mut c_void, bounds: *const vec2);
    pub fn obs_sceneitem_set_visible(item: *mut c_void, visible: bool) -> bool;
    pub fn obs_sceneitem_set_order_position(item: *mut c_void, position: c_int);

    // display — the actual embed primitive this spike is validating
    pub fn obs_display_create(data: *const gs_init_data, background_color: u32) -> *mut c_void;
    pub fn obs_display_resize(display: *mut c_void, cx: u32, cy: u32);
    pub fn obs_display_destroy(display: *mut c_void);
    pub fn obs_display_add_draw_callback(
        display: *mut c_void,
        draw: extern "C" fn(param: *mut c_void, cx: u32, cy: u32),
        param: *mut c_void,
    );

    // called from inside the draw callback to blit the composited channel-0
    // scene into whatever display/render-target is currently active —
    // obs_display_create alone does not render anything on its own.
    pub fn obs_render_main_texture();
}
