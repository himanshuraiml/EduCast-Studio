//! Hand-written FFI surface against libobs — ported from
//! `spikes/obs-vertical-slice/src/obs_sys.rs`, which verified this layout
//! against the headers at obsproject/obs-studio tag 32.2.2 (the version
//! bundled with the installed OBS.app) and against real recorded output.
//!
//! This is deliberately narrow: only the symbols Phase 1/2 call, not a full
//! bindgen pass. See doc/studio_architecture_plan.md's Phase 1 risk note —
//! a proper bindgen regeneration against vendored headers, diffed
//! field-by-field against this file, is follow-up work before this is
//! trusted beyond the symbol set actually exercised and tested here.
#![allow(dead_code, non_camel_case_types)]

use std::os::raw::{c_char, c_int, c_void};

// ---- graphics.h: struct gs_window / gs_init_data --------------------------
// macOS branch of `struct gs_window` is a single Objective-C object pointer
// (an NSView*, graphics.h:480-489 in the vendored header).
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
pub const VIDEO_CS_601: c_int = 1;
pub const VIDEO_CS_709: c_int = 2;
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
    pub colorspace: c_int, // enum video_colorspace
    pub range: c_int,      // enum video_range_type
    pub scale_type: c_int, // enum obs_scale_type
}

pub const OBS_SCALE_DISABLE: c_int = 0;
pub const OBS_SCALE_POINT: c_int = 1;
pub const OBS_SCALE_BICUBIC: c_int = 2;
pub const OBS_SCALE_BILINEAR: c_int = 3;
pub const OBS_SCALE_LANCZOS: c_int = 4;
pub const OBS_SCALE_AREA: c_int = 5;

// ---- graphics/vec2.h --------------------------------------------------
#[repr(C)]
#[derive(Clone, Copy)]
pub struct vec2 {
    pub x: f32,
    pub y: f32,
}

pub const OBS_BOUNDS_SCALE_INNER: c_int = 2; // enum obs_bounds_type — scales to fit inside the bounds, preserving aspect

// ---- obs.h: struct obs_audio_info / obs_reset_audio ------------------------
// screen_capture's ScreenCaptureKit backend pushes system-audio samples into
// the pipeline whenever available, regardless of whether an audio track is
// wanted — obs_source_output_audio dereferences global audio state that only
// exists once obs_reset_audio has been called at least once (confirmed via a
// crash report during the Phase 1 spike). Call this unconditionally at
// startup, not only when audio is actually wired to an output.
#[repr(C)]
pub struct obs_audio_info {
    pub samples_per_sec: u32,
    pub speakers: c_int, // enum speaker_layout
}
pub const SPEAKERS_STEREO: c_int = 2;

#[repr(C)]
#[derive(Clone, Copy, Default, Debug)]
pub struct obs_sceneitem_crop {
    pub left: c_int,
    pub top: c_int,
    pub right: c_int,
    pub bottom: c_int,
}

#[repr(C)]
pub struct audio_data {
    pub data: [*mut u8; 8],
    pub frames: u32,
    pub timestamp: u64,
}

pub const OBS_ORDER_MOVE_UP: c_int = 0;
pub const OBS_ORDER_MOVE_DOWN: c_int = 1;
pub const OBS_ORDER_MOVE_TOP: c_int = 2;
pub const OBS_ORDER_MOVE_BOTTOM: c_int = 3;

pub const OBS_BOUNDS_NONE: c_int = 0;
pub const OBS_BOUNDS_STRETCH: c_int = 1;
pub const OBS_BOUNDS_SCALE_OUTER: c_int = 3;

pub const OBS_ALIGN_CENTER: u32 = 0;
pub const OBS_ALIGN_LEFT: u32 = 1 << 0;
pub const OBS_ALIGN_RIGHT: u32 = 1 << 1;
pub const OBS_ALIGN_TOP: u32 = 1 << 2;
pub const OBS_ALIGN_BOTTOM: u32 = 1 << 3;

#[link(name = "libobs", kind = "framework")]
extern "C" {
    // lifecycle
    pub fn obs_startup(locale: *const c_char, module_config_path: *const c_char, store: *mut c_void) -> bool;
    pub fn obs_shutdown();

    // module loading
    pub fn obs_add_module_path(bin: *const c_char, data: *const c_char);
    pub fn obs_load_all_modules();
    pub fn obs_post_load_modules();
    pub fn obs_open_module(module: *mut *mut c_void, path: *const c_char, data_path: *const c_char) -> c_int;
    pub fn obs_init_module(module: *mut c_void) -> bool;

    // video/audio subsystem
    pub fn obs_reset_video(ovi: *mut obs_video_info) -> c_int;
    pub fn obs_reset_audio(oai: *const obs_audio_info) -> bool;

    // settings
    pub fn obs_data_create() -> *mut c_void;
    pub fn obs_data_set_int(data: *mut c_void, name: *const c_char, val: i64);
    pub fn obs_data_set_bool(data: *mut c_void, name: *const c_char, val: bool);
    pub fn obs_data_set_string(data: *mut c_void, name: *const c_char, val: *const c_char);
    pub fn obs_data_set_double(data: *mut c_void, name: *const c_char, val: f64);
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
    pub fn obs_output_can_pause(output: *const c_void) -> bool;
    pub fn obs_output_pause(output: *mut c_void, pause: bool) -> bool;
    pub fn obs_output_paused(output: *const c_void) -> bool;

    // sources / scenes
    pub fn obs_source_create(
        id: *const c_char,
        name: *const c_char,
        settings: *mut c_void,
        hotkey_data: *mut c_void,
    ) -> *mut c_void;
    pub fn obs_source_release(source: *mut c_void);
    pub fn obs_source_update(source: *mut c_void, settings: *mut c_void);
    pub fn obs_source_get_settings(source: *mut c_void) -> *mut c_void;
    pub fn obs_source_get_name(source: *const c_void) -> *const c_char;
    pub fn obs_source_filter_add(source: *mut c_void, filter: *mut c_void);
    pub fn obs_source_filter_remove(source: *mut c_void, filter: *mut c_void);
    pub fn obs_source_get_filter_by_name(source: *mut c_void, name: *const c_char) -> *mut c_void;
    pub fn obs_source_set_audio_mixers(source: *mut c_void, mixers: u32);
    pub fn obs_source_add_audio_capture_callback(
        source: *mut c_void,
        callback: extern "C" fn(param: *mut c_void, source: *mut c_void, audio: *const audio_data, muted: bool),
        param: *mut c_void,
    );
    pub fn obs_source_remove_audio_capture_callback(
        source: *mut c_void,
        callback: extern "C" fn(param: *mut c_void, source: *mut c_void, audio: *const audio_data, muted: bool),
        param: *mut c_void,
    );
    pub fn obs_source_set_volume(source: *mut c_void, volume: f32);
    pub fn obs_source_get_volume(source: *const c_void) -> f32;
    pub fn obs_source_set_muted(source: *mut c_void, muted: bool);
    pub fn obs_source_muted(source: *const c_void) -> bool;
    pub fn obs_source_get_width(source: *mut c_void) -> u32;
    pub fn obs_source_get_height(source: *mut c_void) -> u32;
    pub fn obs_scene_create(name: *const c_char) -> *mut c_void;
    pub fn obs_scene_add(scene: *mut c_void, source: *mut c_void) -> *mut c_void;
    pub fn obs_scene_get_source(scene: *mut c_void) -> *mut c_void;
    pub fn obs_set_output_source(channel: u32, source: *mut c_void);
    pub fn obs_sceneitem_remove(item: *mut c_void);
    pub fn obs_sceneitem_set_pos(item: *mut c_void, pos: *const vec2);
    pub fn obs_sceneitem_set_bounds_type(item: *mut c_void, bounds_type: c_int);
    pub fn obs_sceneitem_set_bounds(item: *mut c_void, bounds: *const vec2);
    pub fn obs_sceneitem_set_bounds_alignment(item: *mut c_void, alignment: u32);
    pub fn obs_sceneitem_set_visible(item: *mut c_void, visible: bool) -> bool;
    pub fn obs_sceneitem_set_crop(item: *mut c_void, crop: *const obs_sceneitem_crop);
    pub fn obs_sceneitem_get_crop(item: *mut c_void, crop: *mut obs_sceneitem_crop);
    pub fn obs_sceneitem_set_order(item: *mut c_void, movement: c_int);
    pub fn obs_sceneitem_set_scale_filter(item: *mut c_void, filter: c_int);

    // display — the native-preview embed primitive
    pub fn obs_display_create(data: *const gs_init_data, background_color: u32) -> *mut c_void;
    pub fn obs_display_resize(display: *mut c_void, cx: u32, cy: u32);
    pub fn obs_display_destroy(display: *mut c_void);
    pub fn obs_display_add_draw_callback(
        display: *mut c_void,
        draw: extern "C" fn(param: *mut c_void, cx: u32, cy: u32),
        param: *mut c_void,
    );

    // called from inside the draw callback to blit the composited channel-0
    // scene into whatever display/render-target is currently active.
    pub fn obs_render_main_texture();

    // graphics matrix manipulation for display scaling
    pub fn gs_matrix_push();
    pub fn gs_matrix_pop();
    pub fn gs_matrix_scale3f(x: f32, y: f32, z: f32);
    pub fn gs_matrix_translate3f(x: f32, y: f32, z: f32);
    pub fn gs_matrix_identity();

    // view contexts — for rendering isolated sources to dedicated outputs (Phase 4)
    pub fn obs_view_create() -> *mut c_void;
    pub fn obs_view_destroy(view: *mut c_void);
    pub fn obs_view_set_source(view: *mut c_void, channel: u32, source: *mut c_void);
    pub fn obs_view_get_source(view: *mut c_void, channel: u32) -> *mut c_void;
    pub fn obs_view_add2(view: *mut c_void, ovi: *const obs_video_info) -> *mut c_void;
    pub fn obs_view_remove(view: *mut c_void);
    pub fn obs_get_video_info(ovi: *mut obs_video_info) -> bool;
}

