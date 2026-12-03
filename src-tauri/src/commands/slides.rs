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

/// Uses AppleScript via osascript to check if each presentation app is running.
/// This is the most reliable detection method on macOS — no pgrep quirks.
#[tauri::command]
pub async fn detect_presentation_apps(app: AppHandle) -> Result<Vec<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let mut running = Vec::new();

        // Single osascript call: returns a comma-separated list of which apps are running
        // System Events returns the process name list — we check each app.
        let script = r#"
set appList to {}
tell application "System Events"
    set procNames to name of every process
    if procNames contains "Microsoft PowerPoint" then set end of appList to "powerpoint"
    if procNames contains "Keynote" then set end of appList to "keynote"
    if procNames contains "soffice" then set end of appList to "impress"
end tell
set AppleScript's text item delimiters to ","
return appList as text
"#;

        let out = app
            .shell()
            .command("osascript")
            .args(["-e", script])
            .output()
            .await
            .map_err(|e| e.to_string())?;

        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            for token in stdout.trim().split(',') {
                let t = token.trim();
                if !t.is_empty() {
                    running.push(t.to_string());
                }
            }
        }
        // If osascript fails (e.g. no Automation permission) fall back to pgrep
        else {
            let checks: &[(&str, &str)] = &[
                ("Keynote", "keynote"),
                ("Microsoft PowerPoint", "powerpoint"),
                ("soffice", "impress"),
            ];
            for (pattern, id) in checks {
                let found = app
                    .shell()
                    .command("pgrep")
                    .args(["-f", pattern])
                    .output()
                    .await
                    .map(|o| o.status.success())
                    .unwrap_or(false);
                if found {
                    running.push(id.to_string());
                }
            }
        }

        return Ok(running);
    }

    #[cfg(target_os = "windows")]
    {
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

/// Fetch slide titles from the currently open presentation.
/// Returns a list of slide titles (one per slide).
/// On macOS uses AppleScript; each entry is "Slide N: <title>" or just the slide name.
#[tauri::command]
pub async fn get_ppt_slides(app: AppHandle, app_id: String) -> Result<Vec<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let script = match app_id.as_str() {
            "keynote" => r#"
tell application "Keynote"
    if not (exists front document) then return ""
    set titles to {}
    set doc to front document
    set n to count slides of doc
    repeat with i from 1 to n
        set s to slide i of doc
        try
            set t to object text of default title item of s
            set end of titles to t
        on error
            set end of titles to "Slide " & i
        end try
    end repeat
    set AppleScript's text item delimiters to "|||"
    return titles as text
end tell
"#,
            "powerpoint" => r#"
tell application "Microsoft PowerPoint"
    if not (exists active presentation) then return ""
    set titles to {}
    set n to count of slides of active presentation
    repeat with i from 1 to n
        set s to slide i of active presentation
        set slideTitle to ""
        set sc to count of shapes of s
        repeat with j from 1 to sc
            try
                set t to (content of text range of text frame of shape j of s) as text
                if (count of paragraphs of t) > 0 then
                    set t to paragraph 1 of t
                end if
                if t is not "" and t is not " " and (length of t) > 1 then
                    set slideTitle to t
                    exit repeat
                end if
            end try
        end repeat
        if slideTitle is "" then
            set end of titles to ("Slide " & i)
        else
            set end of titles to slideTitle
        end if
    end repeat
    set AppleScript's text item delimiters to "|||"
    return titles as text
end tell
"#,
            _ => return Err("Slide import not supported for this app".to_string()),
        };

        let out = app
            .shell()
            .command("osascript")
            .args(["-e", script])
            .output()
            .await
            .map_err(|e| e.to_string())?;

        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(stderr.trim().to_string());
        }

        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if stdout.is_empty() {
            return Ok(vec![]);
        }

        let slides: Vec<String> = stdout
            .split("|||")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        return Ok(slides);
    }

    #[allow(unreachable_code)]
    {
        let _ = app_id;
        Err("Slide import not supported on this platform".to_string())
    }
}

// ── Key sending ──────────────────────────────────────────────────────────────

async fn send_slide_key(app: &AppHandle, app_id: &str, direction: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let target_app = if app_id.is_empty() || app_id == "auto" {
            let running = detect_presentation_apps(app.clone()).await.unwrap_or_default();
            running.into_iter().next().unwrap_or_else(|| "powerpoint".to_string())
        } else {
            app_id.to_string()
        };

        let script = macos_script(&target_app, direction);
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

// ── macOS AppleScript helpers ────────────────────────────────────────────────

#[cfg(target_os = "macos")]
fn macos_script(app_id: &str, direction: &str) -> String {
    match app_id {
        "keynote" => {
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
        _ => {
            let proc = process_name_for(app_id);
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
