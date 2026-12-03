fn main() {
    // Link against the libobs.framework bundled inside the installed OBS.app,
    // rather than building libobs from source. This is a throwaway spike —
    // see doc/studio_architecture_plan.md, Phase 0/1.
    let frameworks_dir = "/Applications/OBS.app/Contents/Frameworks";
    println!("cargo:rustc-link-search=framework={frameworks_dir}");
    println!("cargo:rustc-link-arg=-Wl,-rpath,{frameworks_dir}");
    println!("cargo:rustc-link-lib=framework=libobs");

    // The ffmpeg_muxer output type spawns a helper process it locates via
    // os_get_executable_path_ptr("obs-ffmpeg-mux") — i.e. relative to
    // *our* executable's own directory, not OBS.app's. Copy it alongside
    // every build output so obs_output_start() can find it.
    if let Ok(out_dir) = std::env::var("OUT_DIR") {
        // OUT_DIR is .../target/<profile>/build/<crate>-<hash>/out — the
        // actual binary directory is three levels up.
        if let Some(target_dir) = std::path::Path::new(&out_dir).ancestors().nth(3) {
            let dest = target_dir.join("obs-ffmpeg-mux");
            let src = "/Applications/OBS.app/Contents/MacOS/obs-ffmpeg-mux";
            if std::path::Path::new(src).exists() {
                let _ = std::fs::copy(src, &dest);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    if let Ok(meta) = std::fs::metadata(&dest) {
                        let mut perms = meta.permissions();
                        perms.set_mode(0o755);
                        let _ = std::fs::set_permissions(&dest, perms);
                    }
                }
            }
            // obs-ffmpeg-mux's own LC_RPATH is @executable_path/../Frameworks
            // (confirmed via `otool -l`) — it expects to run from inside
            // OBS.app/Contents/MacOS, so a sibling "../Frameworks" symlink
            // pointing at OBS.app's real one satisfies that lookup for
            // libavcodec.dylib etc. without copying the whole framework set.
            #[cfg(unix)]
            if let Some(target_parent) = target_dir.parent() {
                let frameworks_link = target_parent.join("Frameworks");
                if !frameworks_link.exists() {
                    let _ = std::os::unix::fs::symlink(
                        "/Applications/OBS.app/Contents/Frameworks",
                        &frameworks_link,
                    );
                }
            }
        }
    }

    tauri_build::build();
}
