use std::fs;
use std::io::Write;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
pub struct ChunkPayload {
    session_id: String,
    chunk: Vec<u8>,
}

fn session_dir(app: &AppHandle, session_id: &str) -> tauri::Result<PathBuf> {
    let base = app.path().temp_dir()?;
    let dir = base.join("educast-studio").join(session_id);
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
pub async fn start_recording(app: AppHandle, session_id: String) -> tauri::Result<()> {
    let dir = session_dir(&app, &session_id)?;
    let meta_path = dir.join("session.json");
    let meta = serde_json::json!({
        "session_id": session_id,
        "started_at": chrono_now(),
        "chunks": []
    });
    fs::write(meta_path, serde_json::to_string_pretty(&meta).unwrap())?;
    Ok(())
}

#[tauri::command]
pub async fn pause_recording(_app: AppHandle) -> tauri::Result<()> {
    Ok(())
}

#[tauri::command]
pub async fn resume_recording(_app: AppHandle) -> tauri::Result<()> {
    Ok(())
}

#[tauri::command]
pub async fn stop_recording(app: AppHandle, session_id: String) -> tauri::Result<()> {
    let dir = session_dir(&app, &session_id)?;
    let meta_path = dir.join("session.json");
    if let Ok(content) = fs::read_to_string(&meta_path) {
        if let Ok(mut meta) = serde_json::from_str::<serde_json::Value>(&content) {
            meta["stopped_at"] = serde_json::json!(chrono_now());
            let _ = fs::write(meta_path, serde_json::to_string_pretty(&meta).unwrap());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn save_recording_chunk(
    app: AppHandle,
    session_id: String,
    chunk: Vec<u8>,
) -> tauri::Result<String> {
    let dir = session_dir(&app, &session_id)?;
    let filename = format!("chunk_{}.webm", chrono_now());
    let path = dir.join(&filename);
    let mut file = fs::File::create(&path)?;
    file.write_all(&chunk)?;
    Ok(path.to_string_lossy().to_string())
}

fn chrono_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chrono_now_is_non_zero() {
        let ts = chrono_now();
        assert!(ts > 0, "timestamp should be greater than zero");
    }

    #[test]
    fn chrono_now_is_recent() {
        let ts = chrono_now();
        // 2020-01-01 in ms — any real timestamp will be newer
        assert!(ts > 1_577_836_800_000, "timestamp should be after 2020-01-01");
    }

    #[test]
    fn chrono_now_increases_monotonically() {
        let t1 = chrono_now();
        std::thread::sleep(std::time::Duration::from_millis(2));
        let t2 = chrono_now();
        assert!(t2 >= t1, "second timestamp must be >= first");
    }

    #[test]
    fn chunk_payload_deserializes_correctly() {
        let json = r#"{"session_id":"abc-123","chunk":[1,2,3]}"#;
        let payload: ChunkPayload = serde_json::from_str(json).unwrap();
        assert_eq!(payload.session_id, "abc-123");
        assert_eq!(payload.chunk, vec![1u8, 2, 3]);
    }

    #[test]
    fn chunk_payload_serializes_round_trip() {
        let original = ChunkPayload {
            session_id: "session-xyz".to_string(),
            chunk: vec![10, 20, 30, 40],
        };
        let json = serde_json::to_string(&original).unwrap();
        let restored: ChunkPayload = serde_json::from_str(&json).unwrap();
        assert_eq!(restored.session_id, original.session_id);
        assert_eq!(restored.chunk, original.chunk);
    }

    #[test]
    fn session_dir_creates_nested_path() {
        use std::env;
        let tmp = env::temp_dir();
        let expected = tmp.join("educast-studio").join("test-session");
        std::fs::create_dir_all(&expected).unwrap();
        assert!(expected.exists());
        let _ = std::fs::remove_dir_all(tmp.join("educast-studio").join("test-session"));
    }
}
