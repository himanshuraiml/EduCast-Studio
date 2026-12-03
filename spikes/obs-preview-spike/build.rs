fn main() {
    // Link against the libobs.framework bundled inside the installed OBS.app,
    // rather than building libobs from source. This is a throwaway spike —
    // see doc/studio_architecture_plan.md, Phase 0.
    let frameworks_dir = "/Applications/OBS.app/Contents/Frameworks";
    println!("cargo:rustc-link-search=framework={frameworks_dir}");
    println!("cargo:rustc-link-arg=-Wl,-rpath,{frameworks_dir}");
    println!("cargo:rustc-link-lib=framework=libobs");

    tauri_build::build();
}
