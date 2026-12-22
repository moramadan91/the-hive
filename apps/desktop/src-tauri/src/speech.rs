//! Speech to text on this computer. The model is not part of the app: it is
//! downloaded once, after the person asks for it, and checked before use.
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Write},
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::Duration,
};
use tauri::Manager;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

// Whisper large-v3-turbo, MIT licence, at a fixed revision.
const URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin";
const SIZE: u64 = 574_041_195;
const SHA256: &str = "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2";
const RATE: usize = 16_000;
const MAX_SECONDS: usize = 600;

#[derive(Default)]
pub struct Speech {
    downloading: AtomicBool,
    stop: AtomicBool,
    received: AtomicU64,
    error: Mutex<Option<String>>,
    busy: Mutex<()>,
}
#[derive(Serialize)]
pub struct Status {
    ready: bool,
    downloading: bool,
    received: u64,
    size: u64,
    error: Option<String>,
}

fn folder() -> PathBuf {
    crate::data_dir().join("speech")
}
fn model() -> PathBuf {
    folder().join("whisper-large-v3-turbo-q5.bin")
}
fn part() -> PathBuf {
    folder().join("whisper-large-v3-turbo-q5.part")
}
fn length(path: &Path) -> u64 {
    fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}
fn disk_error(e: std::io::Error) -> String {
    if e.kind() == ErrorKind::StorageFull {
        "There is not enough free space on this computer.".into()
    } else {
        "The speech model could not be saved.".into()
    }
}

#[tauri::command]
pub fn speech_status(state: tauri::State<Speech>) -> Status {
    let downloading = state.downloading.load(Ordering::SeqCst);
    Status {
        // Only a checked file gets this name.
        ready: length(&model()) == SIZE,
        downloading,
        received: if downloading {
            state.received.load(Ordering::SeqCst)
        } else {
            length(&part())
        },
        size: SIZE,
        error: state.error.lock().unwrap().clone(),
    }
}

#[tauri::command]
pub fn speech_download(app: tauri::AppHandle) {
    let state = app.state::<Speech>();
    if state.downloading.swap(true, Ordering::SeqCst) {
        return;
    }
    state.stop.store(false, Ordering::SeqCst);
    *state.error.lock().unwrap() = None;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = app.state::<Speech>();
        if let Err(message) = download(&state).await {
            *state.error.lock().unwrap() = Some(message);
        }
        state.downloading.store(false, Ordering::SeqCst);
    });
}
#[tauri::command]
pub fn speech_stop(state: tauri::State<Speech>) {
    state.stop.store(true, Ordering::SeqCst);
}
#[tauri::command]
pub fn speech_remove(state: tauri::State<Speech>) -> Result<(), String> {
    if state.downloading.load(Ordering::SeqCst) {
        return Err("Stop the download first.".into());
    }
    let _idle = state
        .busy
        .try_lock()
        .map_err(|_| "Speech is being turned into text. Try again in a moment.")?;
    *state.error.lock().unwrap() = None;
    for file in [model(), part()] {
        match fs::remove_file(file) {
            Err(e) if e.kind() != ErrorKind::NotFound => {
                return Err("The speech model could not be removed.".into());
            }
            _ => {}
        }
    }
    Ok(())
}

async fn download(state: &Speech) -> Result<(), String> {
    const OFFLINE: &str = "The download stopped. Check your connection and continue.";
    fs::create_dir_all(folder()).map_err(disk_error)?;
    let mut have = length(&part());
    if have > SIZE {
        have = 0;
    }
    state.received.store(have, Ordering::SeqCst);
    if have < SIZE {
        // Fails when the updater has already set the same provider.
        #[allow(deprecated)] // The updater uses the same one.
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = reqwest::Client::builder()
            .https_only(true)
            .connect_timeout(Duration::from_secs(20))
            .read_timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| OFFLINE)?;
        let mut request = client.get(URL);
        if have > 0 {
            request = request.header("Range", format!("bytes={have}-"));
        }
        let mut reply = request.send().await.map_err(|_| OFFLINE)?;
        let resumed = have > 0 && reply.status().as_u16() == 206;
        if !resumed {
            if reply.status().as_u16() != 200 {
                return Err("The speech model is not available right now. Try again later.".into());
            }
            have = 0;
        }
        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .append(resumed)
            .truncate(!resumed)
            .open(part())
            .map_err(disk_error)?;
        while let Some(bytes) = reply.chunk().await.map_err(|_| OFFLINE)? {
            if state.stop.load(Ordering::SeqCst) {
                return Ok(());
            }
            have += bytes.len() as u64;
            if have > SIZE {
                break;
            }
            file.write_all(&bytes).map_err(disk_error)?;
            state.received.store(have, Ordering::SeqCst);
        }
        file.sync_all().map_err(disk_error)?;
        if have < SIZE {
            return Err(OFFLINE.into());
        }
    }
    let good = tauri::async_runtime::spawn_blocking(|| matches(&part(), SIZE, SHA256))
        .await
        .unwrap_or(false);
    if !good {
        let _ = fs::remove_file(part());
        return Err("The downloaded file was damaged. Download it again.".into());
    }
    fs::rename(part(), model()).map_err(disk_error)
}
fn matches(path: &Path, size: u64, sha256: &str) -> bool {
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let mut hash = Sha256::new();
    let mut buffer = vec![0u8; 1 << 20];
    loop {
        match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(n) => hash.update(&buffer[..n]),
            Err(_) => return false,
        }
    }
    let found: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    length(path) == size && found == sha256
}

/// The body is 16 kHz mono sound as little-endian f32 samples.
#[tauri::command]
pub async fn speech_text(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("No sound was recorded.".into());
    };
    let sound = samples(bytes)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Speech>();
        let _one = state
            .busy
            .try_lock()
            .map_err(|_| "The last recording is still being turned into text.")?;
        if length(&model()) != SIZE {
            return Err("The speech model is not on this computer yet.".into());
        }
        listen(&model(), &sound)
    })
    .await
    .map_err(|_| "The recording could not be turned into text.")?
}
fn samples(bytes: &[u8]) -> Result<Vec<f32>, String> {
    if bytes.is_empty() || !bytes.len().is_multiple_of(4) {
        return Err("No sound was recorded.".into());
    }
    if bytes.len() / 4 > (MAX_SECONDS + 5) * RATE {
        return Err("The recording is longer than 10 minutes.".into());
    }
    Ok(bytes
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect())
}
/// Whisper invents a sentence when it hears nothing, so silence never reaches it.
fn silent(sound: &[f32]) -> bool {
    !sound.chunks(RATE / 10).any(|part| {
        (part.iter().map(|x| x * x).sum::<f32>() / part.len() as f32).sqrt() > 0.004
    })
}
fn listen(model: &Path, sound: &[f32]) -> Result<String, String> {
    const FAILED: &str = "The recording could not be turned into text.";
    if silent(sound) {
        return Ok(String::new());
    }
    // It refuses less than a second of sound.
    let mut sound = sound.to_vec();
    if sound.len() < RATE * 3 / 2 {
        sound.resize(RATE * 3 / 2, 0.0);
    }
    whisper_rs::install_logging_hooks();
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get().clamp(2, 8));
    // Loaded for each recording: keeping it would hold 600 MB of memory.
    let context = WhisperContext::new_with_params(model, WhisperContextParameters::default())
        .map_err(|_| FAILED)?;
    let mut state = context.create_state().map_err(|_| FAILED)?;
    state.pcm_to_mel(&sound, threads).map_err(|_| FAILED)?;
    let (language, _) = state.lang_detect(0, threads).map_err(|_| FAILED)?;
    let language = whisper_rs::get_lang_str(language).unwrap_or("en");
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some(language));
    // Shows Whisper that English product words stay in English letters.
    params.set_initial_prompt(if language == "ar" {
        "عايزك تصلح الـ login في الـ dashboard وتشغل الـ tests على الـ database، وبعدها اعمل commit للـ README والـ API."
    } else {
        "README, login, dashboard, API, database, tests, commit."
    });
    params.set_suppress_nst(true);
    params.set_n_threads(threads as i32);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_special(false);
    params.set_print_timestamps(false);
    state.full(params, &sound).map_err(|_| FAILED)?;
    let mut text = String::new();
    for i in 0..state.full_n_segments() {
        if let Some(segment) = state.get_segment(i)
            && segment.no_speech_probability() < 0.8
        {
            text.push_str(&segment.to_str_lossy().map_err(|_| FAILED)?);
        }
    }
    // A breath or a click can come out as a lone full stop.
    Ok(if text.chars().any(char::is_alphanumeric) {
        text.trim().to_string()
    } else {
        String::new()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn silence_is_not_speech() {
        assert!(silent(&vec![0.001; RATE]));
        assert!(silent(&[]));
        let mut sound = vec![0.0; RATE];
        sound.extend((0..RATE).map(|i| (i as f32 * 0.1).sin() * 0.1));
        assert!(!silent(&sound));
    }
    #[test]
    fn sound_is_checked_before_use() {
        assert!(samples(&[]).is_err());
        assert!(samples(&[0; 6]).is_err());
        assert_eq!(samples(&1.5f32.to_le_bytes()).unwrap(), vec![1.5]);
        assert!(samples(&vec![0; (MAX_SECONDS + 6) * RATE * 4]).is_err());
    }
    #[test]
    fn only_the_right_file_is_a_model() {
        let path = std::env::temp_dir().join(format!("hive-speech-{}", std::process::id()));
        fs::write(&path, "abc").unwrap();
        let hash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert!(matches(&path, 3, hash));
        assert!(!matches(&path, 4, hash));
        assert!(!matches(&path, 3, SHA256));
        fs::remove_file(path).unwrap();
    }
    /// HIVE_SPEECH_MODEL=… HIVE_SPEECH_SOUND=a.wav cargo test real_speech -- --ignored --nocapture
    #[test]
    #[ignore = "needs the model and a 16 kHz mono WAV file"]
    fn real_speech() {
        let model = std::env::var("HIVE_SPEECH_MODEL").unwrap();
        for file in std::env::var("HIVE_SPEECH_SOUND").unwrap().split(',') {
            let bytes = fs::read(file).unwrap();
            let sound: Vec<f32> = bytes[44..]
                .chunks_exact(2)
                .map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0)
                .collect();
            println!("{file}: {:?}", listen(Path::new(&model), &sound).unwrap());
        }
    }
}
