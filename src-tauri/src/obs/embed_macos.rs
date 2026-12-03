//! Creates a plain NSView, adds it as a subview of the Tauri window's
//! content view at a given rect, and hands the raw pointer back so the obs
//! side can point a `gs_window` at it. Ported from
//! `spikes/obs-preview-spike/src/embed_macos.rs`, which proved this
//! mechanism: a native surface living inside the same NSWindow as the
//! Tauri/WKWebView, laid out by the app rather than fighting it.
//!
//! Unlike the spike, `detach_native_surface` exists here — the spike
//! deliberately leaked its one NSView for the process lifetime; production
//! recording sessions start and stop repeatedly within one long-lived app
//! process, so the view must be removed from its superview on teardown or
//! every session leaks one.
#![allow(unexpected_cfgs, deprecated)]

use cocoa::base::id;
use cocoa::foundation::NSRect;
use objc::declare::ClassDecl;
use objc::runtime::{Class, Object, Sel};
use objc::{msg_send, sel, sel_impl};
use std::os::raw::c_void;

static REGISTER_VIEW: std::sync::Once = std::sync::Once::new();

// A prior version of this file hid the system cursor whenever the pointer
// was anywhere over this NSView, on the theory that libobs already bakes a
// cursor into the captured *frame* (`show_cursor: true` in obs/mod.rs) and
// showing the real one too would double up. That assumption doesn't hold:
// the preview shows composited program output (slides + camera PiP), a
// different picture than whatever is physically under the pointer on
// screen, so there's nothing to double up on — the pointer just vanished
// anywhere over the live preview instead. So this view no longer touches
// NSCursor at all.
fn passive_view_class() -> &'static Class {
    REGISTER_VIEW.call_once(|| {
        let superclass = Class::get("NSView").expect("NSView class not found");
        let mut decl = ClassDecl::new("EduCastPassiveView", superclass).expect("Failed to declare EduCastPassiveView");
        extern "C" fn hit_test(_this: &Object, _cmd: Sel, _point: cocoa::foundation::NSPoint) -> id {
            std::ptr::null_mut()
        }
        unsafe {
            decl.add_method(sel!(hitTest:), hit_test as extern "C" fn(&Object, Sel, cocoa::foundation::NSPoint) -> id);
        }
        decl.register();
    });
    Class::get("EduCastPassiveView").unwrap()
}

/// Adds an NSView (hit-test transparent to pass events to webview) as a child of
/// `ns_window`'s content view, at `rect`.
pub fn attach_native_surface(ns_window: *mut c_void, x: f64, y_from_top: f64, w: f64, h: f64) -> *mut c_void {
    unsafe {
        let ns_window = ns_window as id;
        let content_view: id = msg_send![ns_window, contentView];
        let content_bounds: NSRect = msg_send![content_view, bounds];

        let y = content_bounds.size.height - y_from_top - h;
        let frame = NSRect::new(
            cocoa::foundation::NSPoint::new(x, y),
            cocoa::foundation::NSSize::new(w, h),
        );

        let cls = passive_view_class();
        let surface: id = msg_send![cls, alloc];
        let surface: id = msg_send![surface, initWithFrame: frame];
        // Autoresize with the window's content view. resize_native_surface
        // is still called explicitly on the Tauri resize event, but this
        // keeps the view itself from lagging a frame behind during a live
        // drag-resize.
        let _: () = msg_send![surface, setAutoresizingMask: (2u64 | 8u64)]; // WidthSizable | HeightSizable
        let _: () = msg_send![content_view, addSubview: surface];

        surface as *mut c_void
    }
}

pub fn resize_native_surface(surface: *mut c_void, x: f64, y_from_top: f64, w: f64, h: f64) {
    unsafe {
        let surface = surface as id;
        let superview: id = msg_send![surface, superview];
        let content_height = if superview != std::ptr::null_mut() {
            let bounds: NSRect = msg_send![superview, bounds];
            bounds.size.height
        } else {
            y_from_top + h
        };
        let y = content_height - y_from_top - h;
        let frame = NSRect::new(
            cocoa::foundation::NSPoint::new(x, y),
            cocoa::foundation::NSSize::new(w, h),
        );
        let _: () = msg_send![surface, setFrame: frame];
    }
}

pub fn set_surface_visible(surface: *mut c_void, visible: bool) {
    unsafe {
        let surface = surface as id;
        if surface != std::ptr::null_mut() {
            let _: () = msg_send![surface, setHidden: !visible];
        }
    }
}

pub fn get_surface_scale(surface: *mut c_void) -> f64 {
    unsafe {
        let surface = surface as id;
        if surface == std::ptr::null_mut() {
            return 2.0;
        }
        let window: id = msg_send![surface, window];
        if window != std::ptr::null_mut() {
            let scale: f64 = msg_send![window, backingScaleFactor];
            if scale >= 1.0 {
                return scale;
            }
        }
        2.0
    }
}

// AppKit attribute-name constants for building the NSDictionary passed to
// -[NSString drawInRect:withAttributes:]. Exported as plain `id` globals by
// the AppKit framework (already linked transitively via Tauri's windowing),
// not Objective-C classes, so they're declared as `extern "C" statics
// rather than looked up with `Class::get`.
#[link(name = "AppKit", kind = "framework")]
extern "C" {
    static NSFontAttributeName: id;
    static NSForegroundColorAttributeName: id;
    static NSParagraphStyleAttributeName: id;
}

static REGISTER_PROMPTER_VIEW: std::sync::Once = std::sync::Once::new();

/// Presenter-only teleprompter overlay, drawn natively so it can sit above
/// the camera preview NSView (plain webview content can't — see
/// `passive_view_class`'s doc comment). It's a sibling NSView added to the
/// window's content view, never a source libobs' `display` renders from, so
/// unlike the composited ink/spotlight overlay this text is never part of
/// the recorded output — exactly the confidence-monitor behaviour a
/// teleprompter needs.
fn prompter_view_class() -> &'static Class {
    REGISTER_PROMPTER_VIEW.call_once(|| {
        let superclass = Class::get("NSView").expect("NSView class not found");
        let mut decl = ClassDecl::new("EduCastPrompterView", superclass).expect("Failed to declare EduCastPrompterView");

        extern "C" fn hit_test(_this: &Object, _cmd: Sel, _point: cocoa::foundation::NSPoint) -> id {
            std::ptr::null_mut()
        }

        extern "C" fn draw_rect(this: &Object, _cmd: Sel, _dirty_rect: NSRect) {
            unsafe {
                let bounds: NSRect = msg_send![this, bounds];

                let bg: id = msg_send![Class::get("NSColor").unwrap(), colorWithCalibratedWhite:0.06 alpha:0.82];
                let _: () = msg_send![bg, set];
                let _: () = msg_send![Class::get("NSBezierPath").unwrap(), fillRect: bounds];

                let text_ptr: *mut c_void = *this.get_ivar("promptText");
                if text_ptr.is_null() {
                    return;
                }
                let text = text_ptr as id;

                let style: id = msg_send![Class::get("NSMutableParagraphStyle").unwrap(), alloc];
                let style: id = msg_send![style, init];
                let _: () = msg_send![style, setAlignment: 2u64]; // NSTextAlignmentCenter
                let _: () = msg_send![style, setLineBreakMode: 0u64]; // NSLineBreakByWordWrapping

                let font: id = msg_send![Class::get("NSFont").unwrap(), systemFontOfSize: 22.0];
                let color: id = msg_send![Class::get("NSColor").unwrap(), whiteColor];

                let attrs: id = msg_send![Class::get("NSMutableDictionary").unwrap(), dictionaryWithCapacity: 3u64];
                let _: () = msg_send![attrs, setObject:font forKey: NSFontAttributeName];
                let _: () = msg_send![attrs, setObject:color forKey: NSForegroundColorAttributeName];
                let _: () = msg_send![attrs, setObject:style forKey: NSParagraphStyleAttributeName];

                let padded = NSRect::new(
                    cocoa::foundation::NSPoint::new(bounds.origin.x + 24.0, bounds.origin.y + 16.0),
                    cocoa::foundation::NSSize::new((bounds.size.width - 48.0).max(0.0), (bounds.size.height - 32.0).max(0.0)),
                );
                let _: () = msg_send![text, drawInRect: padded withAttributes: attrs];
                let _: () = msg_send![style, release];
            }
        }

        unsafe {
            decl.add_ivar::<*mut c_void>("promptText");
            decl.add_method(sel!(hitTest:), hit_test as extern "C" fn(&Object, Sel, cocoa::foundation::NSPoint) -> id);
            decl.add_method(sel!(drawRect:), draw_rect as extern "C" fn(&Object, Sel, NSRect));
        }
        decl.register();
    });
    Class::get("EduCastPrompterView").unwrap()
}

/// Adds the teleprompter overlay NSView as a child of `ns_window`'s content
/// view, at `rect`, hidden until `set_prompter_visible(true)`. Call this
/// *after* `attach_native_surface` so it lands later in the subviews array
/// (AppKit paints later subviews on top) and sits above the camera preview.
pub fn attach_prompter_view(ns_window: *mut c_void, x: f64, y_from_top: f64, w: f64, h: f64) -> *mut c_void {
    unsafe {
        let ns_window = ns_window as id;
        let content_view: id = msg_send![ns_window, contentView];
        let content_bounds: NSRect = msg_send![content_view, bounds];

        let y = content_bounds.size.height - y_from_top - h;
        let frame = NSRect::new(
            cocoa::foundation::NSPoint::new(x, y),
            cocoa::foundation::NSSize::new(w, h),
        );

        let cls = prompter_view_class();
        let view: id = msg_send![cls, alloc];
        let view: id = msg_send![view, initWithFrame: frame];
        let obj = &mut *(view as *mut Object);
        obj.set_ivar::<*mut c_void>("promptText", std::ptr::null_mut());
        let _: () = msg_send![view, setAutoresizingMask: (2u64 | 8u64)];
        let _: () = msg_send![view, setHidden: true];
        let _: () = msg_send![content_view, addSubview: view];

        view as *mut c_void
    }
}

/// Replaces the displayed script text (an empty string clears it) and
/// triggers a redraw. Releases the previously retained NSString — this view
/// isn't ARC-managed, so every `set_prompter_text` call must balance the
/// retain implied by `initWithUTF8String:` on the string it's replacing.
pub fn set_prompter_text(view: *mut c_void, text: &str) {
    unsafe {
        if view.is_null() {
            return;
        }
        let view_id = view as id;
        let obj = &mut *(view as *mut Object);
        let old_ptr: *mut c_void = *obj.get_ivar("promptText");
        if !old_ptr.is_null() {
            let _: () = msg_send![old_ptr as id, release];
        }

        let cls = Class::get("NSString").unwrap();
        let ns_string: id = msg_send![cls, alloc];
        let cstr = std::ffi::CString::new(text).unwrap_or_default();
        let ns_string: id = msg_send![ns_string, initWithUTF8String: cstr.as_ptr()];

        obj.set_ivar::<*mut c_void>("promptText", ns_string as *mut c_void);
        let _: () = msg_send![view_id, setNeedsDisplay: true];
    }
}

/// Removes the view from its superview and releases it. Must be called when
/// a recording/preview session ends (or the hosting window closes) — the
/// throwaway spike this was ported from never needed this because it lived
/// for exactly one session per process.
#[allow(dead_code)]
pub fn detach_native_surface(surface: *mut c_void) {
    unsafe {
        let surface = surface as id;
        let _: () = msg_send![surface, removeFromSuperview];
        let _: () = msg_send![surface, release];
    }
}

static REGISTER_LASER_VIEW: std::sync::Once = std::sync::Once::new();

fn laser_view_class() -> &'static Class {
    REGISTER_LASER_VIEW.call_once(|| {
        let superclass = Class::get("NSView").expect("NSView class not found");
        let mut decl = ClassDecl::new("EduCastLaserView", superclass).expect("Failed to declare EduCastLaserView");

        extern "C" fn hit_test(_this: &Object, _cmd: Sel, _point: cocoa::foundation::NSPoint) -> id {
            std::ptr::null_mut()
        }

        extern "C" fn draw_rect(this: &Object, _cmd: Sel, _dirty_rect: NSRect) {
            unsafe {
                let active: bool = *this.get_ivar("laserActive");
                if !active {
                    return;
                }
                let lx: f64 = *this.get_ivar("laserX");
                let ly: f64 = *this.get_ivar("laserY");
                let bounds: NSRect = msg_send![this, bounds];

                let cx = lx * bounds.size.width;
                let cy = bounds.size.height - (ly * bounds.size.height);

                let ns_color = Class::get("NSColor").unwrap();
                let bezier = Class::get("NSBezierPath").unwrap();

                // Outer soft glow (r = 16)
                let glow: id = msg_send![ns_color, colorWithCalibratedRed:1.0f64 green:0.2f64 blue:0.2f64 alpha:0.35f64];
                let _: () = msg_send![glow, set];
                let glow_rect = NSRect::new(
                    cocoa::foundation::NSPoint::new(cx - 16.0, cy - 16.0),
                    cocoa::foundation::NSSize::new(32.0, 32.0),
                );
                let path: id = msg_send![bezier, bezierPathWithOvalInRect: glow_rect];
                let _: () = msg_send![path, fill];

                // Middle bright glow (r = 9)
                let mid: id = msg_send![ns_color, colorWithCalibratedRed:1.0f64 green:0.15f64 blue:0.15f64 alpha:0.85f64];
                let _: () = msg_send![mid, set];
                let mid_rect = NSRect::new(
                    cocoa::foundation::NSPoint::new(cx - 9.0, cy - 9.0),
                    cocoa::foundation::NSSize::new(18.0, 18.0),
                );
                let path: id = msg_send![bezier, bezierPathWithOvalInRect: mid_rect];
                let _: () = msg_send![path, fill];

                // Center intense white core (r = 4)
                let core: id = msg_send![ns_color, colorWithCalibratedRed:1.0f64 green:0.92f64 blue:0.92f64 alpha:1.0f64];
                let _: () = msg_send![core, set];
                let core_rect = NSRect::new(
                    cocoa::foundation::NSPoint::new(cx - 4.0, cy - 4.0),
                    cocoa::foundation::NSSize::new(8.0, 8.0),
                );
                let path: id = msg_send![bezier, bezierPathWithOvalInRect: core_rect];
                let _: () = msg_send![path, fill];
            }
        }

        unsafe {
            decl.add_ivar::<bool>("laserActive");
            decl.add_ivar::<f64>("laserX");
            decl.add_ivar::<f64>("laserY");
            decl.add_method(sel!(hitTest:), hit_test as extern "C" fn(&Object, Sel, cocoa::foundation::NSPoint) -> id);
            decl.add_method(sel!(drawRect:), draw_rect as extern "C" fn(&Object, Sel, NSRect));
        }
        decl.register();
    });
    Class::get("EduCastLaserView").unwrap()
}

/// Adds the native laser pointer overlay NSView as a child of `ns_window`'s content
/// view, layered above both the camera preview and presentation video so it is never occluded.
pub fn attach_laser_view(ns_window: *mut c_void, x: f64, y_from_top: f64, w: f64, h: f64) -> *mut c_void {
    unsafe {
        let ns_window = ns_window as id;
        let content_view: id = msg_send![ns_window, contentView];
        let content_bounds: NSRect = msg_send![content_view, bounds];

        let y = content_bounds.size.height - y_from_top - h;
        let frame = NSRect::new(
            cocoa::foundation::NSPoint::new(x, y),
            cocoa::foundation::NSSize::new(w, h),
        );

        let cls = laser_view_class();
        let view: id = msg_send![cls, alloc];
        let view: id = msg_send![view, initWithFrame: frame];
        let obj = &mut *(view as *mut Object);
        obj.set_ivar::<bool>("laserActive", false);
        obj.set_ivar::<f64>("laserX", 0.0);
        obj.set_ivar::<f64>("laserY", 0.0);
        let _: () = msg_send![view, setAutoresizingMask: (2u64 | 8u64)];
        let _: () = msg_send![content_view, addSubview: view];

        view as *mut c_void
    }
}

/// Updates the laser pointer dot position and active status.
pub fn set_laser_pos(view: *mut c_void, active: bool, x: f64, y: f64) {
    unsafe {
        if view.is_null() {
            return;
        }
        let view_id = view as id;
        let obj = &mut *(view as *mut Object);
        obj.set_ivar::<bool>("laserActive", active);
        obj.set_ivar::<f64>("laserX", x);
        obj.set_ivar::<f64>("laserY", y);
        let _: () = msg_send![view_id, setNeedsDisplay: true];
    }
}
