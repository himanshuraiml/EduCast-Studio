use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tauri_plugin_shell::ShellExt;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub size_mb: u32,
    pub languages: Vec<String>,
    pub downloaded: bool,
}

fn models_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    let base = app.path().app_data_dir()?;
    let dir = base.join("whisper-models");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
pub async fn list_whisper_models(app: AppHandle) -> tauri::Result<Vec<ModelInfo>> {
    let dir = models_dir(&app)?;
    let available = vec![
        ModelInfo {
            id: "tiny.en".into(),
            name: "Tiny English".into(),
            size_mb: 75,
            languages: vec!["en".into()],
            downloaded: dir.join("ggml-tiny.en.bin").exists(),
        },
        ModelInfo {
            id: "base".into(),
            name: "Base Multilingual".into(),
            size_mb: 142,
            languages: vec!["en".into(), "es".into(), "fr".into(), "de".into(), "zh".into(), "ja".into(), "ko".into(), "pt".into(), "ru".into(), "ar".into()],
            downloaded: dir.join("ggml-base.bin").exists(),
        },
        ModelInfo {
            id: "small".into(),
            name: "Small Multilingual".into(),
            size_mb: 466,
            languages: vec!["en".into(), "es".into(), "fr".into(), "de".into(), "zh".into(), "ja".into(), "ko".into(), "pt".into(), "ru".into(), "ar".into()],
            downloaded: dir.join("ggml-small.bin").exists(),
        },
        ModelInfo {
            id: "medium".into(),
            name: "Medium Multilingual".into(),
            size_mb: 1500,
            languages: vec!["en".into(), "es".into(), "fr".into(), "de".into(), "zh".into(), "ja".into(), "ko".into(), "pt".into(), "ru".into(), "ar".into()],
            downloaded: dir.join("ggml-medium.bin").exists(),
        },
    ];
    Ok(available)
}

#[tauri::command]
pub async fn start_caption_sidecar(
    app: AppHandle,
    model_id: String,
    audio_device: Option<String>,
) -> tauri::Result<()> {
    let dir = models_dir(&app)?;
    let model_file = dir.join(format!("ggml-{}.bin", model_id));

    if !model_file.exists() {
        return Err(tauri::Error::Io(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!("Whisper model '{}' not downloaded", model_id),
        )));
    }

    let shell = app.shell();
    let device_arg = audio_device.unwrap_or_else(|| "default".to_string());

    let (_rx, _child) = shell
        .sidecar("whisper")
        .map_err(|e| tauri::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?
        .args(["--model", model_file.to_str().unwrap_or(""), "--device", &device_arg, "--stream"])
        .spawn()
        .map_err(|e| tauri::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

    Ok(())
}

#[tauri::command]
pub async fn stop_caption_sidecar() -> tauri::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_info_serializes_correctly() {
        let model = ModelInfo {
            id: "tiny.en".to_string(),
            name: "Tiny English".to_string(),
            size_mb: 75,
            languages: vec!["en".to_string()],
            downloaded: false,
        };
        let json = serde_json::to_string(&model).unwrap();
        assert!(json.contains("tiny.en"));
        assert!(json.contains("75"));
        assert!(json.contains("false"));
    }

    #[test]
    fn model_info_deserializes_correctly() {
        let json = r#"{"id":"base","name":"Base","size_mb":142,"languages":["en","es"],"downloaded":true}"#;
        let model: ModelInfo = serde_json::from_str(json).unwrap();
        assert_eq!(model.id, "base");
        assert_eq!(model.size_mb, 142);
        assert_eq!(model.languages.len(), 2);
        assert!(model.downloaded);
    }

    #[test]
    fn model_info_clone_works() {
        let model = ModelInfo {
            id: "small".to_string(),
            name: "Small".to_string(),
            size_mb: 466,
            languages: vec!["en".to_string(), "fr".to_string()],
            downloaded: false,
        };
        let cloned = model.clone();
        assert_eq!(cloned.id, model.id);
        assert_eq!(cloned.languages, model.languages);
    }
}
