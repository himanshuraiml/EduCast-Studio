//! macOS power management assertion to prevent system and display sleep during active recording.

#[cfg(target_os = "macos")]
pub mod sys_power {
    use std::ffi::{c_char, c_void, CString};

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const K_IOPM_ASSERTION_LEVEL_ON: u32 = 255;
    const K_IO_RETURN_SUCCESS: i32 = 0;

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IOPMAssertionCreateWithName(
            assertion_type: *const c_void,
            assertion_level: u32,
            assertion_name: *const c_void,
            assertion_id: *mut u32,
        ) -> i32;

        fn IOPMAssertionRelease(assertion_id: u32) -> i32;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringCreateWithCString(
            alloc: *const c_void,
            c_str: *const c_char,
            encoding: u32,
        ) -> *const c_void;

        fn CFRelease(cf: *const c_void);
    }

    /// Acquires a display sleep prevention assertion for active recording.
    /// Returns the assertion ID if successful, which must be released when recording stops.
    pub fn acquire_recording_power_assertion(reason: &str) -> Option<u32> {
        let type_cstr = CString::new("PreventUserIdleDisplaySleep").ok()?;
        let name_cstr = CString::new(reason).ok()?;

        unsafe {
            let cf_type = CFStringCreateWithCString(
                std::ptr::null(),
                type_cstr.as_ptr(),
                K_CF_STRING_ENCODING_UTF8,
            );
            if cf_type.is_null() {
                return None;
            }

            let cf_name = CFStringCreateWithCString(
                std::ptr::null(),
                name_cstr.as_ptr(),
                K_CF_STRING_ENCODING_UTF8,
            );
            if cf_name.is_null() {
                CFRelease(cf_type);
                return None;
            }

            let mut assertion_id: u32 = 0;
            let result = IOPMAssertionCreateWithName(
                cf_type,
                K_IOPM_ASSERTION_LEVEL_ON,
                cf_name,
                &mut assertion_id,
            );

            CFRelease(cf_name);
            CFRelease(cf_type);

            if result == K_IO_RETURN_SUCCESS {
                eprintln!("[obs:power] acquired display sleep prevention assertion (id: {assertion_id})");
                Some(assertion_id)
            } else {
                eprintln!("[obs:power] failed to acquire display sleep assertion: error code {result}");
                None
            }
        }
    }

    /// Releases a previously acquired sleep assertion.
    pub fn release_recording_power_assertion(assertion_id: u32) {
        unsafe {
            let res = IOPMAssertionRelease(assertion_id);
            if res == K_IO_RETURN_SUCCESS {
                eprintln!("[obs:power] released display sleep assertion (id: {assertion_id})");
            } else {
                eprintln!("[obs:power] failed to release display sleep assertion {assertion_id}: {res}");
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
pub mod sys_power {
    pub fn acquire_recording_power_assertion(_reason: &str) -> Option<u32> {
        None
    }
    pub fn release_recording_power_assertion(_assertion_id: u32) {}
}

pub use sys_power::*;
