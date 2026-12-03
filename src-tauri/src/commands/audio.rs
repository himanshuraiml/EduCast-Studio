use crate::obs::recording::ffmpeg_binary;
use std::io::Read;
use std::process::{Command, Stdio};

const SAMPLE_RATE: u32 = 8000;
const SILENCE_FLOOR_DB: f32 = -100.0;

/// RMS level of `sum_squares / count` samples in dBFS, floored at -100.0.
fn rms_dbfs(sum_squares: f64, count: usize) -> f32 {
    if count == 0 {
        return SILENCE_FLOOR_DB;
    }
    let rms = (sum_squares / count as f64).sqrt();
    if rms <= 0.0 {
        return SILENCE_FLOOR_DB;
    }
    ((20.0 * rms.log10()) as f32).max(SILENCE_FLOOR_DB)
}

/// Streaming per-window RMS accumulator: feed samples in arbitrary chunk
/// sizes, collect one dBFS value per completed window, then `finish` to
/// flush a trailing partial window.
struct WindowRms {
    window_len: usize,
    sum_squares: f64,
    count: usize,
    levels: Vec<f32>,
}

impl WindowRms {
    fn new(window_len: usize) -> Self {
        Self { window_len: window_len.max(1), sum_squares: 0.0, count: 0, levels: Vec::new() }
    }

    fn push(&mut self, samples: &[f32]) {
        for &s in samples {
            self.sum_squares += (s as f64) * (s as f64);
            self.count += 1;
            if self.count == self.window_len {
                self.levels.push(rms_dbfs(self.sum_squares, self.count));
                self.sum_squares = 0.0;
                self.count = 0;
            }
        }
    }

    fn finish(mut self) -> Vec<f32> {
        if self.count > 0 {
            self.levels.push(rms_dbfs(self.sum_squares, self.count));
        }
        self.levels
    }
}

fn analyze_audio_blocking(path: &str, window_ms: u32) -> Result<Vec<f32>, String> {
    if window_ms == 0 {
        return Err("window_ms must be greater than 0".into());
    }
    let window_len = (SAMPLE_RATE as u64 * window_ms as u64 / 1000).max(1) as usize;

    let mut child = Command::new(ffmpeg_binary())
        .args(["-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("failed to start ffmpeg: {e}"))?;

    // Drain stderr on its own thread so a chatty ffmpeg can't block on a full pipe.
    let mut stderr = child.stderr.take().ok_or("ffmpeg stderr unavailable")?;
    let stderr_thread = std::thread::spawn(move || {
        let mut buf = String::new();
        let _ = stderr.read_to_string(&mut buf);
        buf
    });

    let mut stdout = child.stdout.take().ok_or("ffmpeg stdout unavailable")?;
    let mut acc = WindowRms::new(window_len);
    let mut chunk = vec![0u8; 64 * 1024];
    let mut carry: Vec<u8> = Vec::with_capacity(4);
    let mut samples: Vec<f32> = Vec::with_capacity(chunk.len() / 4 + 1);
    loop {
        let n = stdout.read(&mut chunk).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        carry.extend_from_slice(&chunk[..n]);
        let usable = carry.len() - carry.len() % 4;
        samples.clear();
        samples.extend(carry[..usable].chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])));
        carry.drain(..usable);
        acc.push(&samples);
    }

    let status = child.wait().map_err(|e| e.to_string())?;
    let err_text = stderr_thread.join().unwrap_or_default();
    if !status.success() {
        return Err(format!("ffmpeg exited with {:?}: {}", status.code(), err_text.trim()));
    }
    Ok(acc.finish())
}

/// Per-window RMS level (dBFS, floor -100.0) of the file's first audio
/// track, mono-mixed at 8 kHz.
#[tauri::command]
pub async fn analyze_audio(path: String, window_ms: u32) -> Result<Vec<f32>, String> {
    tauri::async_runtime::spawn_blocking(move || analyze_audio_blocking(&path, window_ms))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_is_floored() {
        let mut w = WindowRms::new(4);
        w.push(&[0.0; 8]);
        assert_eq!(w.finish(), vec![-100.0, -100.0]);
    }

    #[test]
    fn full_scale_square_is_zero_db_and_half_scale_is_minus_six() {
        let mut w = WindowRms::new(4);
        w.push(&[1.0, -1.0, 1.0, -1.0, 0.5, -0.5, 0.5, -0.5]);
        let levels = w.finish();
        assert_eq!(levels.len(), 2);
        assert!(levels[0].abs() < 1e-5);
        assert!((levels[1] - (-6.0206)).abs() < 1e-3);
    }

    #[test]
    fn windows_span_chunk_boundaries_and_partial_tail_is_flushed() {
        let mut w = WindowRms::new(4);
        w.push(&[1.0, 1.0, 1.0]);
        w.push(&[1.0, 1.0, 1.0]);
        let levels = w.finish();
        assert_eq!(levels.len(), 2);
        assert!(levels[0].abs() < 1e-5 && levels[1].abs() < 1e-5);
    }

    #[test]
    fn empty_input_yields_no_windows() {
        assert!(WindowRms::new(4).finish().is_empty());
    }

    #[test]
    fn analyzes_a_generated_sine_file() {
        let dir = std::env::temp_dir().join("educast-audio-test");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("sine.wav");
        let gen = Command::new("ffmpeg")
            .args(["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1"])
            .arg(&path)
            .status();
        if !matches!(gen, Ok(s) if s.success()) {
            eprintln!("skipping: ffmpeg unavailable");
            return;
        }
        let levels = analyze_audio_blocking(path.to_str().unwrap(), 100).unwrap();
        assert_eq!(levels.len(), 10);
        // ffmpeg's sine source peaks at 1/8 amplitude: RMS ~ -21 dBFS.
        assert!(levels.iter().all(|l| (l + 21.0).abs() < 1.5), "{levels:?}");
    }

    #[test]
    fn rejects_zero_window() {
        assert!(analyze_audio_blocking("x.mp4", 0).is_err());
    }
}
