use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::ShellExt;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ExportProgress {
    pub percentage: f32,
    pub eta_seconds: u32,
    pub current_frame: u64,
    pub total_frames: u64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportRequest {
    pub input_path: String,
    pub output_path: String,
    pub resolution: String,
    pub fps: u32,
    pub format: String,
    pub watermark_path: Option<String>,
    pub captions_path: Option<String>,
}

fn ffmpeg_path(app: &AppHandle) -> tauri::Result<PathBuf> {
    let base = app.path().resource_dir()?;
    let binary = if cfg!(target_os = "windows") {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    Ok(base.join("sidecars").join("ffmpeg").join(binary))
}

#[tauri::command]
pub async fn start_export(app: AppHandle, request: ExportRequest) -> tauri::Result<()> {
    let (width, height) = match request.resolution.as_str() {
        "1080p" => (1920u32, 1080u32),
        _ => (1280, 720),
    };

    let mut args = vec![
        "-y".to_string(),
        "-i".to_string(),
        request.input_path.clone(),
    ];

    if let Some(wm) = &request.watermark_path {
        args.extend(["-i".to_string(), wm.clone()]);
        args.extend(["-filter_complex".to_string(), "[1:v]scale=120:-1[wm];[0:v][wm]overlay=W-w-20:H-h-20".to_string()]);
    }

    if let Some(subs) = &request.captions_path {
        args.extend(["-vf".to_string(), format!("subtitles={}", subs)]);
    }

    args.extend([
        "-vf".to_string(),
        format!("scale={}:{}", width, height),
        "-r".to_string(),
        request.fps.to_string(),
        "-c:v".to_string(),
        "libx264".to_string(),
        "-preset".to_string(),
        "fast".to_string(),
        "-c:a".to_string(),
        "aac".to_string(),
        request.output_path.clone(),
    ]);

    let shell = app.shell();
    let (mut rx, _child) = shell
        .sidecar("ffmpeg")
        .map_err(|e| tauri::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?
        .args(args)
        .spawn()
        .map_err(|e| tauri::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            use tauri_plugin_shell::process::CommandEvent;
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                    let text = String::from_utf8_lossy(&line);
                    if let Some(progress) = parse_ffmpeg_progress(&text) {
                        let _ = app_clone.emit("export://progress", &progress);
                    }
                }
                CommandEvent::Terminated(status) => {
                    if status.code == Some(0) {
                        let _ = app_clone.emit("export://complete", ());
                    } else {
                        let _ = app_clone.emit("export://error", status.code.unwrap_or(-1));
                    }
                    break;
                }
                _ => {}
            }
        }
    });

    Ok(())
}

fn parse_ffmpeg_progress(line: &str) -> Option<ExportProgress> {
    if !line.contains("frame=") {
        return None;
    }
    let frame = extract_value(line, "frame=")?;
    Some(ExportProgress {
        percentage: 0.0,
        eta_seconds: 0,
        current_frame: frame,
        total_frames: 0,
    })
}

fn extract_value(line: &str, key: &str) -> Option<u64> {
    let start = line.find(key)? + key.len();
    let rest = line[start..].trim_start();
    rest.split_whitespace().next()?.parse().ok()
}

#[tauri::command]
pub async fn cancel_export() -> tauri::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_ffmpeg_progress_returns_none_for_non_frame_line() {
        assert!(parse_ffmpeg_progress("size=   1024kB time=00:00:05.00 bitrate=1677.7kbits/s").is_none());
        assert!(parse_ffmpeg_progress("").is_none());
        assert!(parse_ffmpeg_progress("Input #0, mp4").is_none());
    }

    #[test]
    fn parse_ffmpeg_progress_returns_some_for_frame_line() {
        let line = "frame=  120 fps= 30 q=28.0 size=    1024kB time=00:00:04.00 bitrate=2097.2kbits/s";
        let result = parse_ffmpeg_progress(line);
        assert!(result.is_some());
        assert_eq!(result.unwrap().current_frame, 120);
    }

    #[test]
    fn extract_value_parses_correctly() {
        let line = "frame=  240 fps= 60 q=28.0";
        assert_eq!(extract_value(line, "frame="), Some(240));
    }

    #[test]
    fn extract_value_returns_none_for_missing_key() {
        assert!(extract_value("no matching key here", "frame=").is_none());
    }

    #[test]
    fn extract_value_returns_none_for_non_numeric() {
        assert!(extract_value("frame=abc def", "frame=").is_none());
    }

    #[test]
    fn export_request_deserializes() {
        let json = r#"{
            "input_path": "/tmp/in.webm",
            "output_path": "/tmp/out.mp4",
            "resolution": "1080p",
            "fps": 30,
            "format": "mp4",
            "watermark_path": null,
            "captions_path": null
        }"#;
        let req: ExportRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.resolution, "1080p");
        assert_eq!(req.fps, 30);
        assert!(req.watermark_path.is_none());
    }

    #[test]
    fn export_progress_serializes() {
        let p = ExportProgress { percentage: 55.5, eta_seconds: 10, current_frame: 300, total_frames: 600 };
        let json = serde_json::to_string(&p).unwrap();
        assert!(json.contains("55.5"));
        assert!(json.contains("300"));
    }
}
