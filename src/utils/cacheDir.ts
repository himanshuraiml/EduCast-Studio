/**
 * Utility to reliably retrieve the application cache directory in Tauri,
 * ensuring the directory exists on disk before returning.
 */
export async function getOrCreateCacheDir(): Promise<string> {
  const [{ appCacheDir }, { mkdir }] = await Promise.all([
    import("@tauri-apps/api/path"),
    import("@tauri-apps/plugin-fs"),
  ]);

  const dir = await appCacheDir();
  try {
    await mkdir(dir, { recursive: true });
  } catch {
    // Already exists or parent directory creation succeeded
  }

  return dir;
}
