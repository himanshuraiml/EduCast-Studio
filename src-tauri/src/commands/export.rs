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

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct VideoSegment {
    pub start_ms: f64,
    pub end_ms: f64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportRequest {
    pub input_path: String,
    pub output_path: String,
    pub resolution: String,
    pub fps: u32,
    pub format: String,
    pub preset: Option<String>,
    pub watermark_path: Option<String>,
    pub captions_path: Option<String>,
    pub active_segments: Option<Vec<VideoSegment>>,
    pub normalize_audio: Option<bool>,
    pub export_mode: Option<String>,
    pub mic_volume: Option<f64>,
    pub system_volume: Option<f64>,
}

#[allow(dead_code)]
fn ffmpeg_path(app: &AppHandle) -> tauri::Result<PathBuf> {
    let base = app.path().resource_dir()?;
    let binary = if cfg!(target_os = "windows") {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    Ok(base.join("sidecars").join("ffmpeg").join(binary))
}

fn build_segment_filter(segments: &[VideoSegment]) -> (String, String, String) {
    // Single decode pass: select the kept ranges and re-stamp timestamps so
    // the gaps close up, instead of N trim chains feeding a concat.
    let expr = segments
        .iter()
        .map(|seg| format!("between(t,{:.3},{:.3})", seg.start_ms / 1000.0, seg.end_ms / 1000.0))
        .collect::<Vec<_>>()
        .join("+");
    let filter = format!(
        "[0:v]select='{expr}',setpts=N/FRAME_RATE/TB[outv];[0:a]aselect='{expr}',asetpts=N/SR/TB[outa]"
    );

    (filter, "[outv]".to_string(), "[outa]".to_string())
}

/// True when the request describes a pure "Quick mode" trim: no audio
/// normalization, no watermark overlay, no caption burn-in, and no volume
/// rebalance. Only in this case can we skip decode/re-encode entirely and
/// use the concat-demuxer `-c copy` path. Any Refine-mode feature (audio
/// normalization, watermark, captions, volume rebalance) forces the
/// filter_complex re-encode path below because those all require touching
/// pixel/sample data.
fn will_stream_copy(request: &ExportRequest) -> bool {
    let no_volume_rebalance = request.mic_volume.map_or(true, |v| v.abs() <= 0.01)
        && request.system_volume.map_or(true, |v| v.abs() <= 0.01);

    let input_ext = std::path::Path::new(&request.input_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let output_ext = std::path::Path::new(&request.output_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let compatible_containers = !input_ext.is_empty() && input_ext == output_ext;

    compatible_containers
        && request.export_mode.as_deref() == Some("quick")
        && !request.normalize_audio.unwrap_or(false)
        && request.watermark_path.is_none()
        && request.captions_path.is_none()
        && no_volume_rebalance
}

#[tauri::command]
pub fn export_will_stream_copy(request: ExportRequest) -> bool {
    will_stream_copy(&request)
}

async fn run_ffmpeg_to_completion(app: &AppHandle, args: Vec<String>) -> Result<(), String> {
    let shell = app.shell();
    let sidecar = shell.sidecar("ffmpeg").map_err(|e| e.to_string())?;
    let output = sidecar
        .args(args)
        .output()
        .await
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(format!(
            "ffmpeg exited with {:?}: {}",
            output.status.code(),
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(())
}

fn concat_list_line(path: &std::path::Path) -> String {
    // The ffmpeg concat demuxer requires single-quoted, POSIX-escaped paths.
    let s = path.to_string_lossy().replace('\'', "'\\''");
    format!("file '{}'", s)
}

/// True stream-copy export: extracts each kept segment with `-ss/-to -c copy`
/// (no decode/re-encode), then stitches them with the concat demuxer, also
/// `-c copy`. Falls back to a single whole-file `-c copy` when there are no
/// segments to trim at all.
async fn run_stream_copy_export_inner(
    app: &AppHandle,
    request: &ExportRequest,
) -> Result<(), String> {
    let segments = request.active_segments.clone().unwrap_or_default();

    if segments.is_empty() {
        return run_ffmpeg_to_completion(
            app,
            vec![
                "-y".to_string(),
                "-i".to_string(),
                request.input_path.clone(),
                "-c".to_string(),
                "copy".to_string(),
                request.output_path.clone(),
            ],
        )
        .await;
    }

    let ext = std::path::Path::new(&request.output_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp4")
        .to_string();

    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_dir = std::env::temp_dir().join(format!("educast_export_{}", nanos));
    std::fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;

    let run = async {
        let mut list_lines = Vec::with_capacity(segments.len());
        for (i, seg) in segments.iter().enumerate() {
            let seg_path = tmp_dir.join(format!("seg_{:03}.{}", i, ext));
            let start_s = seg.start_ms / 1000.0;
            let end_s = seg.end_ms / 1000.0;
            run_ffmpeg_to_completion(
                app,
                vec![
                    "-y".to_string(),
                    "-ss".to_string(),
                    format!("{:.3}", start_s),
                    "-to".to_string(),
                    format!("{:.3}", end_s),
                    "-i".to_string(),
                    request.input_path.clone(),
                    "-c".to_string(),
                    "copy".to_string(),
                    "-avoid_negative_ts".to_string(),
                    "make_zero".to_string(),
                    seg_path.to_string_lossy().to_string(),
                ],
            )
            .await?;
            list_lines.push(concat_list_line(&seg_path));

            let _ = app.emit(
                "export://progress",
                &ExportProgress {
                    percentage: 50.0 * ((i + 1) as f32 / segments.len() as f32),
                    eta_seconds: 0,
                    current_frame: 0,
                    total_frames: 0,
                },
            );
        }

        let list_path = tmp_dir.join("concat_list.txt");
        std::fs::write(&list_path, list_lines.join("\n")).map_err(|e| e.to_string())?;

        run_ffmpeg_to_completion(
            app,
            vec![
                "-y".to_string(),
                "-f".to_string(),
                "concat".to_string(),
                "-safe".to_string(),
                "0".to_string(),
                "-i".to_string(),
                list_path.to_string_lossy().to_string(),
                "-c".to_string(),
                "copy".to_string(),
                request.output_path.clone(),
            ],
        )
        .await
    }
    .await;

    let _ = std::fs::remove_dir_all(&tmp_dir);
    run
}

async fn run_stream_copy_export(app: AppHandle, request: ExportRequest) {
    match run_stream_copy_export_inner(&app, &request).await {
        Ok(()) => {
            let _ = app.emit(
                "export://complete",
                serde_json::json!({ "stream_copy": true }),
            );
        }
        Err(e) => {
            eprintln!("stream-copy export failed ({e}), falling back to full transcode...");
            if let Err(err) = run_transcode_export(app.clone(), request).await {
                eprintln!("transcode fallback also failed: {err}");
                let _ = app.emit("export://error", -1);
            }
        }
    }
}

#[tauri::command]
pub async fn start_export(app: AppHandle, request: ExportRequest) -> tauri::Result<()> {
    if will_stream_copy(&request) {
        tauri::async_runtime::spawn(run_stream_copy_export(app, request));
        return Ok(());
    }

    run_transcode_export(app, request).await
}

pub async fn run_transcode_export(app: AppHandle, request: ExportRequest) -> tauri::Result<()> {
    let width = match request.resolution.as_str() {
        "2160p" => 3840u32,
        "1080p" => 1920u32,
        "720p"  => 1280u32,
        _       => 1280u32,
    };
    let preset = request.preset.as_deref().unwrap_or("veryfast");

    let mut args = vec![
        "-y".to_string(),
        "-i".to_string(),
        request.input_path.clone(),
    ];

    let mut has_filter_complex = false;
    let mut filter_complex_parts: Vec<String> = Vec::new();
    let mut video_output = "[0:v]".to_string();
    let mut audio_output = "[0:a]".to_string();

    // Handle segment trimming
    if let Some(segments) = &request.active_segments {
        if !segments.is_empty() {
            let (filter_str, v_out, a_out) = build_segment_filter(segments);
            filter_complex_parts.push(filter_str);
            video_output = v_out;
            audio_output = a_out;
            has_filter_complex = true;
        }
    }

    // Handle audio rebalance volume adjustments
    if let Some(vol) = request.mic_volume {
        if (vol - 0.0).abs() > 0.01 {
            let in_a = audio_output.clone();
            filter_complex_parts.push(format!("{}volume={:.2}dB[vol_a]", in_a, vol));
            audio_output = "[vol_a]".to_string();
            has_filter_complex = true;
        }
    }

    // Handle audio normalization (-16 LUFS educational standard)
    if request.normalize_audio.unwrap_or(false) {
        let in_a = audio_output.clone();
        filter_complex_parts.push(format!("{}loudnorm=I=-16:TP=-1.5:LRA=11[norma]", in_a));
        audio_output = "[norma]".to_string();
        has_filter_complex = true;
    }

    // Handle watermark
    if let Some(wm) = &request.watermark_path {
        args.extend(["-i".to_string(), wm.clone()]);
        filter_complex_parts.push(format!(
            "[1:v]scale=120:-1[wm];{video_output}[wm]overlay=W-w-20:H-h-20[vid_wm]",
            video_output = video_output
        ));
        video_output = "[vid_wm]".to_string();
        has_filter_complex = true;
    }

    // Apply filter_complex if we have any
    if has_filter_complex {
        let final_filter = format!(
            "{};{}scale=w='min(iw,{})':h=-2:flags=bicubic[fv]",
            filter_complex_parts.join(";"),
            video_output,
            width
        );
        args.extend(["-filter_complex".to_string(), final_filter]);
        args.extend(["-map".to_string(), "[fv]".to_string()]);
        args.extend(["-map".to_string(), audio_output.to_string()]);
    } else {
        args.extend([
            "-vf".to_string(),
            format!("scale=w='min(iw,{})':h=-2:flags=bicubic", width),
        ]);
    }

    if let Some(subs) = &request.captions_path {
        args.extend(["-vf".to_string(), format!("subtitles={}", subs)]);
    }

    let (codec, crf) = match request.format.as_str() {
        "hevc" | "h265" => ("libx265", "22"),
        _ => ("libx264", "20"),
    };
    args.extend([
        "-r".to_string(),
        request.fps.to_string(),
        "-c:v".to_string(),
        codec.to_string(),
        "-crf".to_string(),
        crf.to_string(),
        "-preset".to_string(),
        preset.to_string(),
        "-pix_fmt".to_string(),
        "yuv420p".to_string(),
        "-c:a".to_string(),
        "aac".to_string(),
        "-b:a".to_string(),
        "192k".to_string(),
    ]);
    if request.output_path.to_lowercase().ends_with(".mp4") {
        args.extend(["-movflags".to_string(), "+faststart".to_string()]);
    }

    args.push(request.output_path.clone());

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
                        let _ = app_clone.emit(
                            "export://complete",
                            serde_json::json!({ "stream_copy": false }),
                        );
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
            "captions_path": null,
            "active_segments": null
        }"#;
        let req: ExportRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.resolution, "1080p");
        assert_eq!(req.fps, 30);
        assert!(req.watermark_path.is_none());
        assert!(req.active_segments.is_none());
    }

    #[test]
    fn build_segment_filter_two_segments() {
        let segments = vec![
            VideoSegment { start_ms: 0.0, end_ms: 10000.0 },
            VideoSegment { start_ms: 20000.0, end_ms: 30000.0 },
        ];
        let (filter, v_out, a_out) = build_segment_filter(&segments);
        assert!(filter.contains(
            "select='between(t,0.000,10.000)+between(t,20.000,30.000)',setpts=N/FRAME_RATE/TB[outv]"
        ));
        assert!(filter.contains(
            "aselect='between(t,0.000,10.000)+between(t,20.000,30.000)',asetpts=N/SR/TB[outa]"
        ));
        assert!(!filter.contains("concat"));
        assert_eq!(v_out, "[outv]");
        assert_eq!(a_out, "[outa]");
    }

    #[test]
    fn build_segment_filter_single_segment() {
        let segments = vec![
            VideoSegment { start_ms: 5000.0, end_ms: 15000.0 },
        ];
        let (filter, v_out, a_out) = build_segment_filter(&segments);
        assert!(filter.contains("select='between(t,5.000,15.000)',setpts=N/FRAME_RATE/TB[outv]"));
        assert!(filter.contains("aselect='between(t,5.000,15.000)',asetpts=N/SR/TB[outa]"));
        assert_eq!(v_out, "[outv]");
        assert_eq!(a_out, "[outa]");
    }

    fn base_request() -> ExportRequest {
        ExportRequest {
            input_path: "/tmp/in.mp4".to_string(),
            output_path: "/tmp/out.mp4".to_string(),
            resolution: "1080p".to_string(),
            fps: 30,
            format: "mp4".to_string(),
            preset: None,
            watermark_path: None,
            captions_path: None,
            active_segments: Some(vec![VideoSegment { start_ms: 0.0, end_ms: 10_000.0 }]),
            normalize_audio: None,
            export_mode: Some("quick".to_string()),
            mic_volume: None,
            system_volume: None,
        }
    }

    #[test]
    fn pure_trim_quick_export_takes_stream_copy_path() {
        let req = base_request();
        assert!(will_stream_copy(&req));
    }

    #[test]
    fn pure_trim_quick_export_with_no_segments_still_stream_copies() {
        let mut req = base_request();
        req.active_segments = None;
        assert!(will_stream_copy(&req));
    }

    #[test]
    fn refine_mode_forces_reencode_path() {
        let mut req = base_request();
        req.export_mode = Some("refine".to_string());
        assert!(!will_stream_copy(&req));
    }

    #[test]
    fn normalize_audio_forces_reencode_path() {
        let mut req = base_request();
        req.normalize_audio = Some(true);
        assert!(!will_stream_copy(&req));
    }

    #[test]
    fn watermark_forces_reencode_path() {
        let mut req = base_request();
        req.watermark_path = Some("/tmp/logo.png".to_string());
        assert!(!will_stream_copy(&req));
    }

    #[test]
    fn captions_force_reencode_path() {
        let mut req = base_request();
        req.captions_path = Some("/tmp/subs.srt".to_string());
        assert!(!will_stream_copy(&req));
    }

    #[test]
    fn volume_rebalance_forces_reencode_path() {
        let mut req = base_request();
        req.mic_volume = Some(3.0);
        assert!(!will_stream_copy(&req));

        let mut req2 = base_request();
        req2.system_volume = Some(-2.0);
        assert!(!will_stream_copy(&req2));
    }

    #[test]
    fn mismatched_container_forces_reencode_path() {
        let mut req = base_request();
        req.input_path = "/tmp/in.webm".to_string();
        req.output_path = "/tmp/out.mp4".to_string();
        assert!(!will_stream_copy(&req));
    }

    #[test]
    fn concat_list_line_escapes_single_quotes() {
        let path = std::path::Path::new("/tmp/it's a test/seg_000.mp4");
        let line = concat_list_line(path);
        assert!(line.starts_with("file '"));
        assert!(line.contains("it'\\''s"));
    }

    #[test]
    fn export_progress_serializes() {
        let p = ExportProgress { percentage: 55.5, eta_seconds: 10, current_frame: 300, total_frames: 600 };
        let json = serde_json::to_string(&p).unwrap();
        assert!(json.contains("55.5"));
        assert!(json.contains("300"));
    }
}
