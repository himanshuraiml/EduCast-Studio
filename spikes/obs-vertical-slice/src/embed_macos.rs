//! Creates a plain NSView, adds it as a subview of the Tauri window's
//! content view at a given rect, and hands the raw pointer back so the
//! obs side can point a `gs_window` at it.
//!
//! This is the actual mechanism Phase 0 of doc/studio_architecture_plan.md
//! needs to prove: a native surface living inside the same NSWindow as the
//! Tauri/WKWebView, laid out by the app rather than fighting it.
#![allow(unexpected_cfgs, dead_code)]

use cocoa::appkit::NSView;
use cocoa::base::{id, nil};
use cocoa::foundation::NSRect;
use objc::{msg_send, sel, sel_impl};
use std::os::raw::c_void;

/// Adds a bare NSView as a child of `ns_window`'s content view, at `rect`
/// (in the content view's own coordinate space, top-left origin as passed
/// in from the JS/Rust side — flipped to AppKit's bottom-left origin here).
///
/// Returns the raw NSView pointer, valid for the lifetime of the window.
pub fn attach_native_surface(ns_window: *mut c_void, x: f64, y_from_top: f64, w: f64, h: f64) -> *mut c_void {
    unsafe {
        let ns_window = ns_window as id;
        let content_view: id = msg_send![ns_window, contentView];
        let content_bounds: NSRect = msg_send![content_view, bounds];

        // AppKit is bottom-left origin; the caller thinks in top-left,
        // matching CSS / the DOM layout it needs to match.
        let y = content_bounds.size.height - y_from_top - h;
        let frame = NSRect::new(
            cocoa::foundation::NSPoint::new(x, y),
            cocoa::foundation::NSSize::new(w, h),
        );

        let surface: id = msg_send![objc::class!(NSView), alloc];
        let surface: id = msg_send![surface, initWithFrame: frame];
        // Autoresize with the window's content view. We still call
        // obs_display_resize explicitly on the Tauri resize event, but this
        // keeps the view itself from lagging a frame behind during a live
        // drag-resize.
        let _: () = msg_send![surface, setAutoresizingMask: (2u64 | 8u64)]; // WidthSizable | HeightSizable
        let _: () = msg_send![content_view, addSubview: surface];

        // Leaked deliberately — this is a single-window throwaway spike
        // that lives for the process lifetime.
        surface as *mut c_void
    }
}

pub fn resize_native_surface(surface: *mut c_void, x: f64, y_from_top: f64, w: f64, h: f64, window_content_view_height: f64) {
    unsafe {
        let surface = surface as id;
        let y = window_content_view_height - y_from_top - h;
        let frame = NSRect::new(
            cocoa::foundation::NSPoint::new(x, y),
            cocoa::foundation::NSSize::new(w, h),
        );
        let _: () = msg_send![surface, setFrame: frame];
        let _ = nil; // silence unused import on non-mac cfgs elsewhere
    }
}
