//! Camera/audio device enumeration for Phase 2. Ported from
//! `spikes/obs-phase2-capture/src/devices.rs`, which established that
//! `system_profiler` already reports the exact identifier libobs's
//! `macos-avcapture` plugin wants for cameras (`spcamera_unique-id`), so no
//! second FFI surface is needed just to list hardware.
//!
//! Rewritten against `serde_json` and `system_profiler`'s actual JSON shape
//! (see below) rather than the spike's hand-rolled string scanner, which
//! only worked because the spike never needed to distinguish nesting levels.
//!
//! `resolve_input_device_uid` below closes the gap `system_profiler` leaves:
//! it reports audio device *names*, not the CoreAudio device UID
//! `coreaudio_input_capture` needs to select anything other than
//! `"default"`. Resolving a name to its UID goes straight to the CoreAudio
//! HAL (`AudioObjectGetPropertyData` with `kAudioHardwarePropertyDevices` /
//! `kAudioDevicePropertyDeviceUID`) rather than parsing `system_profiler`
//! text output — see doc/studio_architecture_plan.md Phase 2's noted risk,
//! and `obs::set_audio_source` for the hot-swap that consumes this UID.
#![allow(deprecated)]

use serde::{Deserialize, Serialize};
use std::process::Command;

#[cfg(target_os = "macos")]
pub mod coreaudio {
    //! Minimal raw CoreAudio HAL bindings — just enough to enumerate input
    //! devices and read each one's persistent UID string. No existing crate
    //! in this workspace wraps CoreAudio (cocoa/objc cover AppKit/Foundation
    //! only), so this is hand-rolled against the system `CoreAudio.framework`
    //! rather than pulling in a new dependency for four function calls.
    use std::ffi::c_void;
    use std::os::raw::{c_char, c_uint};

    #[allow(non_camel_case_types)]
    type OSStatus = i32;
    #[allow(non_camel_case_types)]
    type AudioObjectID = c_uint;

    const K_AUDIO_OBJECT_SYSTEM_OBJECT: AudioObjectID = 1;
    const K_AUDIO_OBJECT_PROPERTY_SCOPE_GLOBAL: u32 = fourcc(b"glob");
    const K_AUDIO_OBJECT_PROPERTY_SCOPE_INPUT: u32 = fourcc(b"inpt");
    const K_AUDIO_OBJECT_PROPERTY_ELEMENT_MAIN: u32 = 0;
    const K_AUDIO_HARDWARE_PROPERTY_DEVICES: u32 = fourcc(b"dev#");
    const K_AUDIO_DEVICE_PROPERTY_DEVICE_UID: u32 = fourcc(b"uid ");
    const K_AUDIO_OBJECT_PROPERTY_NAME: u32 = fourcc(b"lnam");
    const K_AUDIO_DEVICE_PROPERTY_STREAM_CONFIGURATION: u32 = fourcc(b"slay");

    const fn fourcc(bytes: &[u8; 4]) -> u32 {
        ((bytes[0] as u32) << 24) | ((bytes[1] as u32) << 16) | ((bytes[2] as u32) << 8) | (bytes[3] as u32)
    }

    #[repr(C)]
    struct AudioObjectPropertyAddress {
        selector: u32,
        scope: u32,
        element: u32,
    }

    #[repr(C)]
    struct AudioBuffer {
        number_channels: u32,
        data_byte_size: u32,
        data: *mut c_void,
    }

    #[repr(C)]
    struct AudioBufferList {
        number_buffers: u32,
        buffers: [AudioBuffer; 1],
    }

    #[link(name = "CoreAudio", kind = "framework")]
    extern "C" {
        fn AudioObjectGetPropertyDataSize(
            object_id: AudioObjectID,
            address: *const AudioObjectPropertyAddress,
            qualifier_data_size: u32,
            qualifier_data: *const c_void,
            data_size: *mut u32,
        ) -> OSStatus;

        fn AudioObjectGetPropertyData(
            object_id: AudioObjectID,
            address: *const AudioObjectPropertyAddress,
            qualifier_data_size: u32,
            qualifier_data: *const c_void,
            data_size: *mut u32,
            data: *mut c_void,
        ) -> OSStatus;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringGetLength(s: *const c_void) -> isize;
        fn CFStringGetCString(s: *const c_void, buffer: *mut c_char, buffer_size: isize, encoding: u32) -> bool;
        fn CFRelease(cf: *const c_void);
    }

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

    unsafe fn cfstring_to_string(cf: *const c_void) -> Option<String> {
        if cf.is_null() {
            return None;
        }
        let len = CFStringGetLength(cf);
        let max_bytes = len * 4 + 1;
        let mut buf = vec![0u8; max_bytes as usize];
        let ok = CFStringGetCString(cf, buf.as_mut_ptr() as *mut c_char, max_bytes, K_CF_STRING_ENCODING_UTF8);
        CFRelease(cf);
        if !ok {
            return None;
        }
        let nul = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
        Some(String::from_utf8_lossy(&buf[..nul]).into_owned())
    }

    unsafe fn all_device_ids() -> Vec<AudioObjectID> {
        let address = AudioObjectPropertyAddress {
            selector: K_AUDIO_HARDWARE_PROPERTY_DEVICES,
            scope: K_AUDIO_OBJECT_PROPERTY_SCOPE_GLOBAL,
            element: K_AUDIO_OBJECT_PROPERTY_ELEMENT_MAIN,
        };
        let mut size: u32 = 0;
        if AudioObjectGetPropertyDataSize(K_AUDIO_OBJECT_SYSTEM_OBJECT, &address, 0, std::ptr::null(), &mut size) != 0 {
            return Vec::new();
        }
        let count = size as usize / std::mem::size_of::<AudioObjectID>();
        let mut ids = vec![0 as AudioObjectID; count];
        let status = AudioObjectGetPropertyData(
            K_AUDIO_OBJECT_SYSTEM_OBJECT,
            &address,
            0,
            std::ptr::null(),
            &mut size,
            ids.as_mut_ptr() as *mut c_void,
        );
        if status != 0 {
            return Vec::new();
        }
        ids
    }

    unsafe fn device_has_input_streams(device_id: AudioObjectID) -> bool {
        let address = AudioObjectPropertyAddress {
            selector: K_AUDIO_DEVICE_PROPERTY_STREAM_CONFIGURATION,
            scope: K_AUDIO_OBJECT_PROPERTY_SCOPE_INPUT,
            element: K_AUDIO_OBJECT_PROPERTY_ELEMENT_MAIN,
        };
        let mut size: u32 = 0;
        if AudioObjectGetPropertyDataSize(device_id, &address, 0, std::ptr::null(), &mut size) != 0 || size == 0 {
            return false;
        }
        let mut buf = vec![0u8; size as usize];
        let status = AudioObjectGetPropertyData(
            device_id,
            &address,
            0,
            std::ptr::null(),
            &mut size,
            buf.as_mut_ptr() as *mut c_void,
        );
        if status != 0 {
            return false;
        }
        let list = &*(buf.as_ptr() as *const AudioBufferList);
        list.number_buffers > 0 && list.buffers[0].number_channels > 0
    }

    unsafe fn device_name(device_id: AudioObjectID) -> Option<String> {
        let address = AudioObjectPropertyAddress {
            selector: K_AUDIO_OBJECT_PROPERTY_NAME,
            scope: K_AUDIO_OBJECT_PROPERTY_SCOPE_GLOBAL,
            element: K_AUDIO_OBJECT_PROPERTY_ELEMENT_MAIN,
        };
        let mut size = std::mem::size_of::<*const c_void>() as u32;
        let mut cf_ref: *const c_void = std::ptr::null();
        let status = AudioObjectGetPropertyData(device_id, &address, 0, std::ptr::null(), &mut size, &mut cf_ref as *mut _ as *mut c_void);
        if status != 0 {
            return None;
        }
        cfstring_to_string(cf_ref)
    }

    unsafe fn device_uid(device_id: AudioObjectID) -> Option<String> {
        let address = AudioObjectPropertyAddress {
            selector: K_AUDIO_DEVICE_PROPERTY_DEVICE_UID,
            scope: K_AUDIO_OBJECT_PROPERTY_SCOPE_GLOBAL,
            element: K_AUDIO_OBJECT_PROPERTY_ELEMENT_MAIN,
        };
        let mut size = std::mem::size_of::<*const c_void>() as u32;
        let mut cf_ref: *const c_void = std::ptr::null();
        let status = AudioObjectGetPropertyData(device_id, &address, 0, std::ptr::null(), &mut size, &mut cf_ref as *mut _ as *mut c_void);
        if status != 0 {
            return None;
        }
        cfstring_to_string(cf_ref)
    }

    /// Every input-capable CoreAudio device as (name, persistent UID).
    pub fn list_input_devices() -> Vec<(String, String)> {
        unsafe {
            all_device_ids()
                .into_iter()
                .filter(|&id| device_has_input_streams(id))
                .filter_map(|id| Some((device_name(id)?, device_uid(id)?)))
                .collect()
        }
    }

    /// Resolves an input device's display name (as `system_profiler` /
    /// `list_audio_devices` reports it) to the CoreAudio UID that
    /// `coreaudio_input_capture`'s `device_id` setting expects. Exact match
    /// first, then a case-insensitive substring match as a fallback for
    /// minor name formatting differences between the two APIs.
    pub fn resolve_uid_by_name(name: &str) -> Option<String> {
        let devices = list_input_devices();
        if let Some((_, uid)) = devices.iter().find(|(n, _)| n == name) {
            return Some(uid.clone());
        }
        let needle = name.to_lowercase();
        devices
            .iter()
            .find(|(n, _)| n.to_lowercase().contains(&needle) || needle.contains(&n.to_lowercase()))
            .map(|(_, uid)| uid.clone())
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn resolving_the_default_input_device_returns_a_real_uid() {
            let devices = list_input_devices();
            assert!(!devices.is_empty(), "expected at least one CoreAudio input device on a macOS test runner");
            let (name, uid) = &devices[0];
            assert!(!uid.is_empty());
            assert_ne!(uid.as_str(), "default");

            let resolved = resolve_uid_by_name(name).expect("resolving the device's own reported name should succeed");
            assert_eq!(&resolved, uid);
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct CameraDevice {
    pub name: String,
    pub unique_id: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioDevice {
    pub name: String,
    pub is_input: bool,
    pub is_output: bool,
    pub is_default: bool,
    /// CoreAudio persistent device UID — what `coreaudio_input_capture`'s
    /// `device_id` setting actually needs to select this device (audit item
    /// 7). `None` when resolution fails (e.g. non-macOS, or a device that
    /// disappeared between listing and resolving).
    pub uid: Option<String>,
}

#[derive(Deserialize)]
struct CameraReport {
    #[serde(rename = "SPCameraDataType")]
    cameras: Vec<CameraEntry>,
}

#[derive(Deserialize)]
struct CameraEntry {
    #[serde(rename = "_name")]
    name: String,
    #[serde(rename = "spcamera_unique-id")]
    unique_id: String,
}

pub fn list_cameras() -> Vec<CameraDevice> {
    let Ok(out) = Command::new("system_profiler").args(["SPCameraDataType", "-json"]).output() else {
        return Vec::new();
    };
    let Ok(report) = serde_json::from_slice::<CameraReport>(&out.stdout) else {
        return Vec::new();
    };
    report
        .cameras
        .into_iter()
        .map(|c| CameraDevice { name: c.name, unique_id: c.unique_id })
        .collect()
}

#[derive(Deserialize)]
struct AudioReport {
    #[serde(rename = "SPAudioDataType")]
    controllers: Vec<AudioController>,
}

#[derive(Deserialize)]
struct AudioController {
    #[serde(rename = "_items", default)]
    items: Vec<AudioEntry>,
}

#[derive(Deserialize)]
struct AudioEntry {
    #[serde(rename = "_name")]
    name: String,
    #[serde(default)]
    coreaudio_device_input: Option<serde_json::Value>,
    #[serde(default)]
    coreaudio_device_output: Option<serde_json::Value>,
    #[serde(default)]
    coreaudio_default_audio_input_device: Option<String>,
    #[serde(default)]
    coreaudio_default_audio_output_device: Option<String>,
}

pub fn list_audio_devices() -> Vec<AudioDevice> {
    let Ok(out) = Command::new("system_profiler").args(["SPAudioDataType", "-json"]).output() else {
        return Vec::new();
    };
    let Ok(report) = serde_json::from_slice::<AudioReport>(&out.stdout) else {
        return Vec::new();
    };
    report
        .controllers
        .into_iter()
        .flat_map(|c| c.items)
        .map(|d| {
            let is_input = d.coreaudio_device_input.is_some();
            #[cfg(target_os = "macos")]
            let uid = if is_input { coreaudio::resolve_uid_by_name(&d.name) } else { None };
            #[cfg(not(target_os = "macos"))]
            let uid = None;
            AudioDevice {
                is_input,
                is_output: d.coreaudio_device_output.is_some(),
                is_default: d.coreaudio_default_audio_input_device.as_deref() == Some("spaudio_yes")
                    || d.coreaudio_default_audio_output_device.as_deref() == Some("spaudio_yes"),
                uid,
                name: d.name,
            }
        })
        .collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CaptureTarget {
    pub id: String,
    pub name: String,
    pub kind: String, // "display" | "window"
    pub app_name: Option<String>,
    pub is_presentation: bool,
}

pub fn list_displays() -> Vec<CaptureTarget> {
    let Ok(out) = Command::new("system_profiler").args(["SPDisplaysDataType", "-json"]).output() else {
        return vec![CaptureTarget {
            id: "0".into(),
            name: "Main Display (Primary)".into(),
            kind: "display".into(),
            app_name: None,
            is_presentation: false,
        }];
    };
    #[derive(Deserialize)]
    struct DisplaysReport {
        #[serde(rename = "SPDisplaysDataType", default)]
        items: Vec<DisplayGpu>,
    }
    #[derive(Deserialize)]
    struct DisplayGpu {
        #[serde(rename = "spdisplays_ndrvs", default)]
        ndrvs: Vec<DisplayEntry>,
    }
    #[derive(Deserialize)]
    struct DisplayEntry {
        #[serde(rename = "_name", default)]
        name: String,
        #[serde(rename = "_spdisplays_displayID", default)]
        display_id: String,
        #[serde(rename = "_spdisplays_resolution", default)]
        resolution: String,
    }

    if let Ok(report) = serde_json::from_slice::<DisplaysReport>(&out.stdout) {
        let mut displays = Vec::new();
        let mut idx = 0;
        for gpu in report.items {
            for d in gpu.ndrvs {
                let name = if !d.resolution.is_empty() {
                    format!("{} ({})", d.name, d.resolution)
                } else if !d.name.is_empty() {
                    d.name
                } else {
                    format!("Display {}", idx + 1)
                };
                displays.push(CaptureTarget {
                    id: if !d.display_id.is_empty() { d.display_id } else { idx.to_string() },
                    name,
                    kind: "display".into(),
                    app_name: None,
                    is_presentation: false,
                });
                idx += 1;
            }
        }
        if !displays.is_empty() {
            return displays;
        }
    }

    vec![CaptureTarget {
        id: "0".into(),
        name: "Main Display (Primary)".into(),
        kind: "display".into(),
        app_name: None,
        is_presentation: false,
    }]
}

#[cfg(target_os = "macos")]
pub fn list_windows() -> Vec<CaptureTarget> {
    use cocoa::base::{id, nil};
    use cocoa::foundation::NSString;
    use objc::{msg_send, sel, sel_impl};
    use std::collections::HashSet;

    extern "C" {
        fn CGWindowListCopyWindowInfo(option: u32, relative: u32) -> id;
    }

    let mut raw_windows: Vec<(i64, String, String, f64, f64)> = Vec::new();
    unsafe {
        // kCGWindowListOptionAll (0) lists all application windows across all spaces/screens
        let list = CGWindowListCopyWindowInfo(0, 0);
        if list != nil {
            let count: usize = msg_send![list, count];
            let owner_key = NSString::alloc(nil).init_str("kCGWindowOwnerName");
            let name_key = NSString::alloc(nil).init_str("kCGWindowName");
            let num_key = NSString::alloc(nil).init_str("kCGWindowNumber");
            let layer_key = NSString::alloc(nil).init_str("kCGWindowLayer");
            let bounds_key = NSString::alloc(nil).init_str("kCGWindowBounds");
            let w_key = NSString::alloc(nil).init_str("Width");
            let h_key = NSString::alloc(nil).init_str("Height");

            for i in 0..count {
                let dict: id = msg_send![list, objectAtIndex: i];
                let layer_obj: id = msg_send![dict, objectForKey: layer_key];
                if layer_obj != nil {
                    let layer: i32 = msg_send![layer_obj, intValue];
                    if layer == 0 {
                        let owner_obj: id = msg_send![dict, objectForKey: owner_key];
                        let name_obj: id = msg_send![dict, objectForKey: name_key];
                        let num_obj: id = msg_send![dict, objectForKey: num_key];
                        let bounds_obj: id = msg_send![dict, objectForKey: bounds_key];

                        if owner_obj != nil && num_obj != nil {
                            let wid: i64 = msg_send![num_obj, longLongValue];
                            let owner_str: *const std::os::raw::c_char = msg_send![owner_obj, UTF8String];
                            let name_str: *const std::os::raw::c_char = if name_obj != nil {
                                msg_send![name_obj, UTF8String]
                            } else {
                                std::ptr::null()
                            };
                            let (w, h) = if bounds_obj != nil {
                                let w_obj: id = msg_send![bounds_obj, objectForKey: w_key];
                                let h_obj: id = msg_send![bounds_obj, objectForKey: h_key];
                                (
                                    if w_obj != nil { msg_send![w_obj, doubleValue] } else { 0.0 },
                                    if h_obj != nil { msg_send![h_obj, doubleValue] } else { 0.0 },
                                )
                            } else {
                                (0.0, 0.0)
                            };

                            let owner = if !owner_str.is_null() {
                                std::ffi::CStr::from_ptr(owner_str).to_string_lossy().trim().to_string()
                            } else {
                                String::new()
                            };
                            let title = if !name_str.is_null() {
                                std::ffi::CStr::from_ptr(name_str).to_string_lossy().trim().to_string()
                            } else {
                                String::new()
                            };

                            // Filter out system daemons, invisible elements, and EduCast Studio self
                            let is_daemon = matches!(
                                owner.as_str(),
                                "Window Server"
                                    | "Dock"
                                    | "Control Center"
                                    | "Control Centre"
                                    | "Notification Center"
                                    | "Spotlight"
                                    | "CursorUIViewService"
                                    | "AutoFill"
                                    | "Open and Save Panel Service"
                                    | "loginwindow"
                                    | "Universal Control"
                                    | "Siri"
                                    | "Apple Media Services"
                                    | "WebThumbnailExte"
                                    | "TextInputMenuAgent"
                                    | "TextInputSwitcher"
                                    | "SystemUIServer"
                                    | "CoreServicesUIAgent"
                                    | "Talagent"
                                    | "EduCast Studio"
                                    | "educast-studio"
                            );

                            if !is_daemon && !owner.is_empty() && (w >= 100.0 && h >= 100.0) {
                                raw_windows.push((wid, owner, title, w, h));
                            }
                        }
                    }
                }
            }
            let _: () = msg_send![owner_key, release];
            let _: () = msg_send![name_key, release];
            let _: () = msg_send![num_key, release];
            let _: () = msg_send![layer_key, release];
            let _: () = msg_send![bounds_key, release];
            let _: () = msg_send![w_key, release];
            let _: () = msg_send![h_key, release];
            let _: () = msg_send![list, release];
        }
    }

    // Check which apps have windows with titles
    let mut apps_with_titles = HashSet::new();
    for (_, owner, title, _, _) in &raw_windows {
        if !title.is_empty() {
            apps_with_titles.insert(owner.clone());
        }
    }

    let mut targets = Vec::new();
    let mut seen_titles = HashSet::new();

    for (wid, owner, title, _, _) in raw_windows {
        // If this app has titled windows, skip untitled helper/palette windows for this app
        if title.is_empty() && apps_with_titles.contains(&owner) {
            continue;
        }

        let dedup_key = format!("{owner}:::{title}");
        if !seen_titles.insert(dedup_key) {
            continue;
        }

        let is_pres = owner.contains("PowerPoint")
            || owner.contains("Keynote")
            || owner.contains("Impress")
            || owner.contains("Preview")
            || owner.contains("Acrobat")
            || owner.contains("Skim")
            || owner.contains("Code")
            || owner.contains("Cursor")
            || owner.contains("Xcode")
            || owner.contains("IntelliJ")
            || owner.contains("PyCharm")
            || owner.contains("Sublime")
            || title.to_lowercase().contains("slide show")
            || title.to_lowercase().contains("slides")
            || title.to_lowercase().contains("presentation")
            || title.to_lowercase().ends_with(".ppt")
            || title.to_lowercase().ends_with(".pptx")
            || title.to_lowercase().ends_with(".key")
            || title.to_lowercase().ends_with(".pdf");

        let display_name = if !title.is_empty() {
            format!("{owner} — {title}")
        } else {
            owner.clone()
        };

        targets.push(CaptureTarget {
            id: wid.to_string(),
            name: display_name,
            kind: "window".into(),
            app_name: Some(owner),
            is_presentation: is_pres,
        });
    }

    // Sort presentation windows first (especially active Slide Shows), then by app name
    targets.sort_by(|a, b| {
        let a_is_slideshow = a.name.to_lowercase().contains("slide show");
        let b_is_slideshow = b.name.to_lowercase().contains("slide show");
        b_is_slideshow
            .cmp(&a_is_slideshow)
            .then_with(|| b.is_presentation.cmp(&a.is_presentation))
            .then_with(|| a.name.cmp(&b.name))
    });

    targets
}

#[cfg(not(target_os = "macos"))]
pub fn list_windows() -> Vec<CaptureTarget> {
    Vec::new()
}

pub fn list_capture_targets() -> Vec<CaptureTarget> {
    let mut targets = list_displays();
    targets.extend(list_windows());
    targets
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(target_os = "macos")]
    fn test_list_windows_via_cocoa() {
        let windows = list_windows();
        println!("list_windows() found {} windows:", windows.len());
        for w in &windows {
            println!("  [{}] {} (app: {:?}, pres: {})", w.id, w.name, w.app_name, w.is_presentation);
        }
    }
}
