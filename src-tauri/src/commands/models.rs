use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DownloadProgress {
    pub model_id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percentage: f32,
}

const WHISPER_MODEL_URLS: &[(&str, &str)] = &[
    ("tiny.en", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin"),
    ("base",    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin"),
    ("small",   "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin"),
    ("medium",  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin"),
];

fn models_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    let base = app.path().app_data_dir()?;
    let dir = base.join("whisper-models");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
pub async fn download_whisper_model(app: AppHandle, model_id: String) -> tauri::Result<()> {
    let url = WHISPER_MODEL_URLS
        .iter()
        .find(|(id, _)| *id == model_id)
        .map(|(_, url)| *url)
        .ok_or_else(|| tauri::Error::Io(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!("Unknown model: {}", model_id),
        )))?;

    let dir = models_dir(&app)?;
    let dest = dir.join(format!("ggml-{}.bin", model_id));
    let app_clone = app.clone();
    let model_id_clone = model_id.clone();

    tauri::async_runtime::spawn(async move {
        match download_file(url, &dest, &app_clone, &model_id_clone).await {
            Ok(_) => {
                let _ = app_clone.emit("model://downloaded", &model_id_clone);
            }
            Err(e) => {
                let _ = app_clone.emit("model://error", e.to_string());
            }
        }
    });

    Ok(())
}

async fn download_file(
    url: &str,
    dest: &PathBuf,
    app: &AppHandle,
    model_id: &str,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let response = reqwest::get(url).await?;
    let total = response.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut file = std::fs::File::create(dest)?;

    let mut stream = response.bytes_stream();
    use futures_util::StreamExt;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        use std::io::Write;
        file.write_all(&chunk)?;
        downloaded += chunk.len() as u64;
        let progress = DownloadProgress {
            model_id: model_id.to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total,
            percentage: if total > 0 { downloaded as f32 / total as f32 * 100.0 } else { 0.0 },
        };
        let _ = app.emit("model://progress", &progress);
    }

    Ok(())
}

#[tauri::command]
pub async fn delete_whisper_model(app: AppHandle, model_id: String) -> tauri::Result<()> {
    let dir = models_dir(&app)?;
    let path = dir.join(format!("ggml-{}.bin", model_id));
    if path.exists() {
        std::fs::remove_file(path)?;
    }
    Ok(())
}
