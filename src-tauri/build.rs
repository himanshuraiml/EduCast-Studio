use std::path::{Path, PathBuf};

fn main() {
    #[cfg(target_os = "macos")]
    vendor_obs();

    tauri_build::build();
}

/// Vendors the pieces of libobs this app actually uses out of a
/// system-installed OBS.app and into `src-tauri/vendor/obs/`, so the app
/// links against and (once packaged) ships its own copy rather than
/// depending on OBS.app being installed on the end user's machine.
///
/// See doc/studio_architecture_plan.md Phase 1. `tauri.conf.json`'s
/// `bundle.macOS.frameworks`/`bundle.resources` embed this same vendor
/// directory into the .app bundle's Contents/Frameworks and
/// Contents/PlugIns at package time; at dev/`cargo build` time this
/// function's output is what the binary links and loads against directly.
#[cfg(target_os = "macos")]
fn vendor_obs() {
    let obs_app = Path::new("/Applications/OBS.app/Contents");
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR not set");
    let vendor_root = Path::new(&manifest_dir).join("vendor/obs");

    if !obs_app.exists() {
        // Nothing to vendor from — subsequent obs/ module code will fail at
        // runtime with a clear "OBS.app not found" error rather than here,
        // so `cargo check` still works on a machine without OBS.app installed.
        println!("cargo:warning=OBS.app not found at {obs_app:?} — libobs vendoring skipped, obs/* commands will fail at runtime");
        return;
    }

    let frameworks_dst = vendor_root.join("Frameworks");
    let plugins_dst = vendor_root.join("PlugIns");
    let macos_dst = vendor_root.join("MacOS");

    if !vendor_root.exists() {
        std::fs::create_dir_all(&frameworks_dst).unwrap();
        std::fs::create_dir_all(&plugins_dst).unwrap();
        std::fs::create_dir_all(&macos_dst).unwrap();

        // libobs.framework itself, plus the loose dylibs it and the vendored
        // plugins/output actually load: the ffmpeg family (obs-ffmpeg,
        // ffmpeg_muxer), the two graphics backends libobs picks between
        // (metal/opengl), and freetype (libobs's own text rendering, needed
        // by Phase 3's overlay/lower-third sources). Qt/CEF/Sparkle/Syphon
        // are OBS's own GUI dependencies and are deliberately not vendored —
        // this app has no OBS GUI.
        cp_r(&obs_app.join("Frameworks/libobs.framework"), &frameworks_dst.join("libobs.framework"));
        // The exact transitive @rpath dependency closure of libobs itself
        // plus the plugins/output vendored below (computed with `otool -L`,
        // walked recursively — not guessed): omitting any of these produces
        // a dyld "Library not loaded" abort the moment libobs first tries to
        // load, not a link-time error, so this list must stay exhaustive
        // rather than "whatever seemed likely."
        for dylib in [
            "libavcodec.dylib",
            "libavdevice.dylib",
            "libavfilter.dylib",
            "libavformat.dylib",
            "libavutil.dylib",
            "libswresample.dylib",
            "libswscale.dylib",
            "libx264.dylib",
            "librist.dylib",
            "libsrt.dylib",
            "libmbedcrypto.dylib",
            "libmbedtls.dylib",
            "libmbedx509.dylib",
            "libfreetype.dylib",
            "libobs-metal.dylib",
            "libobs-opengl.dylib",
        ] {
            let src = obs_app.join("Frameworks").join(dylib);
            if src.exists() {
                std::fs::copy(&src, frameworks_dst.join(dylib)).unwrap();
            }
        }

        // Plugins Phase 1/2/3 load explicitly (see obs/mod.rs::load_obs_modules).
        for plugin in ["mac-capture", "obs-x264", "coreaudio-encoder", "obs-ffmpeg", "mac-avcapture", "image-source", "mac-videotoolbox"] {
            let src = obs_app.join("PlugIns").join(format!("{plugin}.plugin"));
            if src.exists() {
                cp_r(&src, &plugins_dst.join(format!("{plugin}.plugin")));
            }
        }

        // ffmpeg_muxer output spawns this helper, resolved relative to *our*
        // executable's directory (os_get_executable_path_ptr), not OBS.app's —
        // see spikes/obs-vertical-slice/FINDINGS.md.
        let mux_src = obs_app.join("MacOS/obs-ffmpeg-mux");
        if mux_src.exists() {
            let mux_dst = macos_dst.join("obs-ffmpeg-mux");
            std::fs::copy(&mux_src, &mux_dst).unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perms = std::fs::metadata(&mux_dst).unwrap().permissions();
                perms.set_mode(0o755);
                std::fs::set_permissions(&mux_dst, perms).unwrap();
            }
        }
    }

    // Link against the vendored copy, not the system install.
    println!("cargo:rustc-link-search=framework={}", frameworks_dst.display());
    println!("cargo:rustc-link-lib=framework=libobs");
    // Absolute rpath so `cargo run`/dev builds (binary living under
    // target/debug, not inside an .app bundle) can still find it directly.
    println!("cargo:rustc-link-arg=-Wl,-rpath,{}", frameworks_dst.display());
    // Relative rpath for the packaged .app, where tauri.conf.json's
    // bundle.macOS.frameworks embeds these same files at Contents/Frameworks.
    println!("cargo:rustc-link-arg=-Wl,-rpath,@executable_path/../Frameworks");

    // Dev-mode convenience mirroring spikes/obs-vertical-slice/build.rs: put
    // obs-ffmpeg-mux and a Frameworks symlink next to the binary in
    // target/<profile>/ so os_get_executable_path_ptr-based resolution and
    // obs-ffmpeg-mux's own @executable_path/../Frameworks rpath both work
    // when running via `cargo run`/`tauri dev`, without waiting for a full
    // `tauri build` package step.
    if let Ok(out_dir) = std::env::var("OUT_DIR") {
        if let Some(target_dir) = PathBuf::from(&out_dir).ancestors().nth(3) {
            let mux_dst = target_dir.join("obs-ffmpeg-mux");
            let mux_vendored = macos_dst.join("obs-ffmpeg-mux");
            if mux_vendored.exists() {
                let _ = std::fs::copy(&mux_vendored, &mux_dst);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    if let Ok(meta) = std::fs::metadata(&mux_dst) {
                        let mut perms = meta.permissions();
                        perms.set_mode(0o755);
                        let _ = std::fs::set_permissions(&mux_dst, perms);
                    }
                }
            }
            #[cfg(unix)]
            if let Some(target_parent) = target_dir.parent() {
                let frameworks_link = target_parent.join("Frameworks");
                if !frameworks_link.exists() {
                    let _ = std::os::unix::fs::symlink(&frameworks_dst, &frameworks_link);
                }
            }
        }
    }

    println!("cargo:rerun-if-changed=build.rs");
}

/// Shells out to `cp -R` rather than walking the tree ourselves — framework
/// and .plugin bundles are full of symlinks (Versions/Current, etc.) that
/// `std::fs` has no built-in recursive-copy-preserving-symlinks primitive for.
#[cfg(target_os = "macos")]
fn cp_r(src: &Path, dst: &Path) {
    let status = std::process::Command::new("cp")
        .args(["-R", "-P"])
        .arg(src)
        .arg(dst)
        .status()
        .unwrap_or_else(|e| panic!("failed to spawn cp -R {src:?} -> {dst:?}: {e}"));
    if !status.success() {
        panic!("cp -R {src:?} -> {dst:?} failed with {status}");
    }
}
