//! Device enumeration for Phase 2. Uses `system_profiler` rather than
//! calling AVFoundation/CoreAudio directly — it already reports the exact
//! identifiers libobs's plugins want (`spcamera_unique-id` is the same
//! string `macos-avcapture`'s "device" setting expects), so there is no
//! need for a second FFI surface just to list hardware.

use std::process::Command;

#[derive(Debug)]
pub struct CameraDevice {
    pub name: String,
    pub unique_id: String,
}

/// Cheap, dependency-free JSON string extraction for one field, given
/// `system_profiler -json`'s well-known flat shape. Not a general parser —
/// fine for a throwaway spike reading its own trusted subprocess output.
fn extract_field<'a>(json: &'a str, key: &str) -> Vec<&'a str> {
    let needle = format!("\"{key}\" : \"");
    let mut out = Vec::new();
    let mut rest = json;
    while let Some(pos) = rest.find(&needle) {
        let after = &rest[pos + needle.len()..];
        if let Some(end) = after.find('"') {
            out.push(&after[..end]);
            rest = &after[end..];
        } else {
            break;
        }
    }
    out
}

pub fn list_cameras() -> Vec<CameraDevice> {
    let Ok(out) = Command::new("system_profiler").args(["SPCameraDataType", "-json"]).output() else {
        return Vec::new();
    };
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    let names = extract_field(&text, "_name");
    let ids = extract_field(&text, "spcamera_unique-id");
    names
        .into_iter()
        .zip(ids)
        .map(|(n, i)| CameraDevice { name: n.to_string(), unique_id: i.to_string() })
        .collect()
}

#[derive(Debug)]
pub struct AudioDevice {
    pub name: String,
}

/// Audio device *names* only — `coreaudio_input_capture` /
/// `coreaudio_output_capture` both accept `"default"` for "use the
/// system default", which is what Phase 2 actually drives, per
/// plugins/mac-capture/mac-audio.c:836. This listing exists to prove
/// enumeration is possible for a future device picker, not because this
/// spike needs to select a non-default device.
pub fn list_audio_devices() -> Vec<AudioDevice> {
    let Ok(out) = Command::new("system_profiler").args(["SPAudioDataType", "-json"]).output() else {
        return Vec::new();
    };
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    // "coreaudio_device" is the outer container's own "_name", not a
    // device — system_profiler's JSON nests real devices one level under
    // it and this extractor doesn't distinguish levels, so filter the one
    // known wrapper name out rather than write a real JSON parser for it.
    extract_field(&text, "_name")
        .into_iter()
        .filter(|n| *n != "coreaudio_device")
        .map(|n| AudioDevice { name: n.to_string() })
        .collect()
}
