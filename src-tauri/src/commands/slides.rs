use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;

#[tauri::command]
pub async fn slide_next(app: AppHandle, app_id: String) -> Result<(), String> {
    send_slide_key(&app, &app_id, "next").await
}

#[tauri::command]
pub async fn slide_prev(app: AppHandle, app_id: String) -> Result<(), String> {
    send_slide_key(&app, &app_id, "prev").await
}

/// Returns IDs of currently running presentation apps (e.g. ["keynote", "powerpoint"]).
#[tauri::command]
pub async fn detect_presentation_apps(app: AppHandle) -> Result<Vec<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let candidates: &[(&str, &str)] = &[
            ("Keynote", "keynote"),
            ("Microsoft PowerPoint", "powerpoint"),
            ("soffice", "impress"),
        ];
        let mut running = Vec::new();
        for (process, id) in candidates {
            let result = app
                .shell()
                .command("pgrep")
                .args(["-x", process])
                .output()
                .await;
            if let Ok(out) = result {
                if out.status.success() {
                    running.push(id.to_string());
                }
            }
        }
        return Ok(running);
    }

    #[cfg(target_os = "windows")]
    {
        // Single PowerShell invocation: print one app_id per line if process is running
        let script = r#"
            $apps = @()
            if (Get-Process POWERPNT -ErrorAction SilentlyContinue) { $apps += 'powerpoint' }
            if (Get-Process soffice  -ErrorAction SilentlyContinue) { $apps += 'impress'    }
            $apps
        "#;
        let out = app
            .shell()
            .command("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .output()
            .await
            .map_err(|e| e.to_string())?;
        let stdout = String::from_utf8_lossy(&out.stdout);
        let running = stdout
            .lines()
            .map(|l| l.trim().to_lowercase())
            .filter(|l| !l.is_empty())
            .collect();
        return Ok(running);
    }

    #[allow(unreachable_code)]
    Ok(vec![])
}

async fn send_slide_key(app: &AppHandle, app_id: &str, direction: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let script = macos_script(app_id, direction);
        let out = app
            .shell()
            .command("osascript")
            .args(["-e", &script])
            .output()
            .await
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(stderr.trim().to_string());
        }
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        let script = windows_script(app_id, direction);
        let out = app
            .shell()
            .command("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .output()
            .await
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(stderr.trim().to_string());
        }
        return Ok(());
    }

    #[allow(unreachable_code)]
    {
        let _ = (app_id, direction);
        Err("Slide control is not supported on this platform.".to_string())
    }
}

// ── macOS helpers ────────────────────────────────────────────────────────────

#[cfg(target_os = "macos")]
fn macos_script(app_id: &str, direction: &str) -> String {
    match app_id {
        "keynote" => {
            // Works whether Keynote is in slideshow mode or normal editing mode.
            // "show next" / "show previous" are the correct Keynote AppleScript commands.
            if direction == "next" {
                r#"tell application "Keynote"
    if playing then
        show next
    else
        tell front document
            set n to slide number of current slide
            if n < count of slides then set current slide to slide (n + 1)
        end tell
    end if
end tell"#.to_string()
            } else {
                r#"tell application "Keynote"
    if playing then
        show previous
    else
        tell front document
            set n to slide number of current slide
            if n > 1 then set current slide to slide (n - 1)
        end tell
    end if
end tell"#.to_string()
            }
        }
        "powerpoint" => {
            // Uses PowerPoint's own AppleScript API — no Accessibility permission needed.
            if direction == "next" {
                r#"tell application "Microsoft PowerPoint"
    if (count of slide show windows) > 0 then
        go to next slide slide show view of slide show window 1
    else
        set theView to view of document window 1
        set n to slide index of (slide of theView)
        set total to count of slides of active presentation
        if n < total then go to slide theView number (n + 1)
    end if
end tell"#.to_string()
            } else {
                r#"tell application "Microsoft PowerPoint"
    if (count of slide show windows) > 0 then
        go to previous slide slide show view of slide show window 1
    else
        set theView to view of document window 1
        set n to slide index of (slide of theView)
        if n > 1 then go to slide theView number (n - 1)
    end if
end tell"#.to_string()
            }
        }
        _ => {
            // LibreOffice and any other app: System Events key codes (needs Accessibility).
            // key code 124 = Right arrow (next), 123 = Left arrow (prev)
            let process = process_name_for(app_id);
            let key_code = if direction == "next" { 124 } else { 123 };
            format!(
                r#"tell application "System Events" to tell process "{}" to key code {}"#,
                process, key_code
            )
        }
    }
}

// ── Windows helpers ──────────────────────────────────────────────────────────

#[cfg(target_os = "windows")]
fn windows_script(app_id: &str, direction: &str) -> String {
    match app_id {
        // PowerPoint: use COM automation — no focus switch needed
        "powerpoint" => {
            let method = if direction == "next" { "Next" } else { "Previous" };
            format!(
                r#"
                $ppt = $null
                try {{ $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') }} catch {{}}
                if ($ppt) {{
                    try {{ $ppt.SlideShowWindows(1).View.{method}() }} catch {{
                        $ppt.ActivePresentation.SlideShowWindow.View.{method}()
                    }}
                }} else {{ exit 1 }}
                "#,
                method = method
            )
        }
        // LibreOffice + generic: PostMessage WM_KEYDOWN to main window (no focus switch)
        _ => {
            let proc = process_name_for(app_id);
            // VK_RIGHT = 0x27, VK_LEFT = 0x25
            let vk = if direction == "next" { "0x27" } else { "0x25" };
            format!(
                r#"
                Add-Type -TypeDefinition @'
                using System;
                using System.Runtime.InteropServices;
                public class Win32 {{
                    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
                }}
'@
                $proc = Get-Process {proc} -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($proc -and $proc.MainWindowHandle -ne 0) {{
                    [Win32]::PostMessage($proc.MainWindowHandle, 0x100, [IntPtr]{vk}, [IntPtr]0)
                    [Win32]::PostMessage($proc.MainWindowHandle, 0x101, [IntPtr]{vk}, [IntPtr]0)
                }} else {{ exit 1 }}
                "#,
                proc = proc,
                vk = vk
            )
        }
    }
}

fn process_name_for(app_id: &str) -> &str {
    match app_id {
        "powerpoint" => "Microsoft PowerPoint",
        "impress" => "soffice",
        other => other,
    }
}
