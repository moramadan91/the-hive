use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, Runtime};
use tauri_plugin_updater::{Update, UpdaterExt};

const CHECK_TIMEOUT: Duration = Duration::from_secs(15);
const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const INITIAL_DELAY: Duration = Duration::from_secs(15);

#[derive(Clone, Serialize)]
pub struct UpdateStatus {
    state: String,
    current: String,
    version: Option<String>,
    progress: Option<f64>,
    checked_at: Option<u64>,
    auto: bool,
    /// The Microsoft Store installs the updates, so the app never does.
    store: bool,
    error: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct Settings {
    auto: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { auto: true }
    }
}

pub struct Inner {
    status: UpdateStatus,
    update: Option<Update>,
    bytes: Option<Vec<u8>>,
}

type Shared = Arc<Mutex<Inner>>;

fn settings_path() -> std::path::PathBuf {
    crate::data_dir().join("app-settings.json")
}

fn load_auto(path: &Path) -> bool {
    fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Settings>(&bytes).ok())
        .map(|settings| settings.auto)
        .unwrap_or(true)
}

fn save_auto(path: &Path, auto: bool) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temporary = path.with_extension("json.tmp");
    fs::write(
        &temporary,
        serde_json::to_vec(&Settings { auto }).map_err(std::io::Error::other)?,
    )?;
    fs::rename(temporary, path)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[derive(Clone, Copy)]
enum Event {
    Check,
    Found,
    Empty,
    Downloaded,
    Install,
    Failed,
}

fn transition(state: &str, event: Event) -> String {
    match (state, event) {
        (_, Event::Failed) => "error".into(),
        ("idle" | "error", Event::Check) => "checking".into(),
        ("checking", Event::Found) => "downloading".into(),
        ("checking", Event::Empty) => "idle".into(),
        ("downloading", Event::Downloaded) => "ready".into(),
        ("ready", Event::Install) => "installing".into(),
        _ => state.into(),
    }
}

fn progress_ratio(received: u64, total: Option<u64>) -> Option<f64> {
    total
        .filter(|total| *total > 0)
        .map(|total| (received as f64 / total as f64).clamp(0.0, 1.0))
}

/// True for the copy from the Microsoft Store, the only one that Windows runs as a package.
fn from_store() -> bool {
    #[cfg(windows)]
    {
        let mut length = 0;
        let code = unsafe {
            windows_sys::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName(
                &mut length,
                std::ptr::null_mut(),
            )
        };
        code != windows_sys::Win32::Foundation::APPMODEL_ERROR_NO_PACKAGE
    }
    #[cfg(not(windows))]
    {
        false
    }
}

fn replaceable() -> bool {
    #[cfg(target_os = "macos")]
    {
        let path = std::env::current_exe()
            .unwrap_or_default()
            .display()
            .to_string();
        !path.starts_with("/Volumes/") && !path.contains("/AppTranslocation/")
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

fn set_error(shared: &Shared, message: &str) {
    if let Ok(mut inner) = shared.lock() {
        inner.status.state = transition(&inner.status.state, Event::Failed);
        inner.status.error = Some(message.into());
        inner.status.progress = None;
        inner.update = None;
        inner.bytes = None;
    }
}

fn begin_check<R: Runtime>(app: tauri::AppHandle<R>, shared: Shared, manual: bool) {
    {
        let Ok(mut inner) = shared.lock() else {
            return;
        };
        if inner.status.store {
            return;
        }
        if matches!(
            inner.status.state.as_str(),
            "checking" | "downloading" | "installing" | "ready"
        ) {
            return;
        }
        if !manual && !inner.status.auto {
            return;
        }
        if !replaceable() {
            inner.status.state = transition(&inner.status.state, Event::Failed);
            inner.status.error =
                Some("Move The Hive to the Applications folder to get updates".into());
            return;
        }
        inner.status.state = transition(&inner.status.state, Event::Check);
        inner.status.error = None;
        inner.status.progress = None;
        inner.status.version = None;
        inner.update = None;
        inner.bytes = None;
    }

    tauri::async_runtime::spawn(async move {
        let updater = match app.updater_builder().timeout(CHECK_TIMEOUT).build() {
            Ok(updater) => updater,
            Err(_) => {
                set_error(&shared, "Could not check for updates");
                return;
            }
        };
        match updater.check().await {
            Ok(Some(mut update)) => {
                if !manual && !shared.lock().map(|inner| inner.status.auto).unwrap_or(false) {
                    if let Ok(mut inner) = shared.lock() {
                        inner.status.state = "idle".into();
                    }
                    return;
                }
                update.timeout = None;
                let version = update.version.clone();
                if let Ok(mut inner) = shared.lock() {
                    inner.status.state = transition(&inner.status.state, Event::Found);
                    inner.status.version = Some(version);
                }
                let progress = shared.clone();
                let received = std::sync::atomic::AtomicU64::new(0);
                match update
                    .download(
                        |chunk, total| {
                            let current = received.fetch_add(
                                chunk as u64,
                                std::sync::atomic::Ordering::Relaxed,
                            ) + chunk as u64;
                            if let Ok(mut inner) = progress.lock() {
                                inner.status.progress = progress_ratio(current, total);
                            }
                        },
                        || {},
                    )
                    .await
                {
                    Ok(bytes) => {
                        if let Ok(mut inner) = shared.lock() {
                            inner.status.state =
                                transition(&inner.status.state, Event::Downloaded);
                            inner.status.progress = Some(1.0);
                            inner.status.checked_at = Some(now_ms());
                            inner.status.error = None;
                            inner.update = Some(update);
                            inner.bytes = Some(bytes);
                        }
                    }
                    Err(_) => set_error(&shared, "Could not download the update"),
                }
            }
            Ok(None) => {
                if let Ok(mut inner) = shared.lock() {
                    inner.status.state = transition(&inner.status.state, Event::Empty);
                    inner.status.version = None;
                    inner.status.progress = None;
                    inner.status.checked_at = Some(now_ms());
                    inner.status.error = None;
                    inner.update = None;
                    inner.bytes = None;
                }
            }
            Err(_) => set_error(&shared, "Could not check for updates"),
        }
    });
}

#[tauri::command]
pub fn update_status(state: tauri::State<Shared>) -> UpdateStatus {
    state.lock().unwrap().status.clone()
}

#[tauri::command]
pub fn update_check(app: tauri::AppHandle, state: tauri::State<Shared>) {
    begin_check(app, state.inner().clone(), true);
}

#[tauri::command]
pub fn update_set_auto(
    state: tauri::State<Shared>,
    enabled: bool,
) -> Result<UpdateStatus, String> {
    save_auto(&settings_path(), enabled).map_err(|_| "Could not save update settings".to_string())?;
    let mut inner = state.lock().map_err(|_| "Update settings unavailable")?;
    inner.status.auto = enabled;
    Ok(inner.status.clone())
}

#[tauri::command]
pub fn update_install(app: tauri::AppHandle, state: tauri::State<Shared>) {
    install(app, state.inner().clone());
}

pub fn install_on_exit<R: Runtime>(app: &tauri::AppHandle<R>) {
    let Some(shared) = app.try_state::<Shared>().map(|state| state.inner().clone()) else {
        return;
    };
    let ready = shared
        .lock()
        .map(|inner| inner.status.state == "ready" && inner.status.auto)
        .unwrap_or(false);
    if !ready {
        return;
    }

    crate::stop_once(app);
    let Some((update, bytes)) = take_ready(&shared) else {
        return;
    };
    #[cfg(target_os = "windows")]
    let update = update.restart_after_install(false);
    let _ = update.install(bytes);
}

fn take_ready(shared: &Shared) -> Option<(Update, Vec<u8>)> {
    let mut inner = shared.lock().ok()?;
    if inner.status.state != "ready" {
        return None;
    }
    let update = inner.update.take()?;
    let Some(bytes) = inner.bytes.take() else {
        inner.update = Some(update);
        inner.status.state = "error".into();
        inner.status.error = Some("Could not install the update".into());
        return None;
    };
    inner.status.state = transition(&inner.status.state, Event::Install);
    Some((update, bytes))
}

fn install(app: tauri::AppHandle, shared: Shared) {
    let Some((update, bytes)) = take_ready(&shared) else {
        return;
    };
    tauri::async_runtime::spawn(async move {
        #[cfg(target_os = "windows")]
        crate::stop_once(&app); // The installer cannot replace node.exe while it runs.
        let result = update.install(bytes);
        if result.is_err() {
            #[cfg(target_os = "windows")]
            crate::resume_runner_after_update_failure(&app);
            set_error(&shared, "Could not install the update");
            return;
        }
        #[cfg(target_os = "macos")]
        {
            tauri_plugin_single_instance::destroy(&app);
            crate::stop_once(&app);
            app.restart();
        }
    });
}

pub fn setup<R: Runtime>(app: &tauri::App<R>) -> Result<(), Box<dyn std::error::Error>> {
    let auto = load_auto(&settings_path());
    let shared = Arc::new(Mutex::new(Inner {
        status: UpdateStatus {
            state: "idle".into(),
            current: app.package_info().version.to_string(),
            version: None,
            progress: None,
            checked_at: None,
            auto,
            store: from_store(),
            error: None,
        },
        update: None,
        bytes: None,
    }));
    app.manage(shared.clone());
    let handle = app.handle().clone();
    std::thread::spawn(move || {
        std::thread::sleep(INITIAL_DELAY);
        begin_check(handle.clone(), shared.clone(), false);
        loop {
            std::thread::sleep(CHECK_INTERVAL);
            begin_check(handle.clone(), shared.clone(), false);
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn absent_or_broken_settings_default_on() {
        let path = std::env::temp_dir().join(format!("hive-settings-{}", now_ms()));
        assert!(load_auto(&path));
        fs::write(&path, b"broken").unwrap();
        assert!(load_auto(&path));
        let _ = fs::remove_file(path);
    }

    #[test]
    fn settings_round_trip() {
        let path = std::env::temp_dir().join(format!("hive-settings-{}.json", now_ms()));
        save_auto(&path, false).unwrap();
        assert!(!load_auto(&path));
        save_auto(&path, true).unwrap();
        assert!(load_auto(&path));
        let _ = fs::remove_file(path);
    }

    #[test]
    fn ready_updates_ignore_checks_and_keep_the_install_transition() {
        assert_eq!(transition("idle", Event::Check), "checking");
        assert_eq!(transition("error", Event::Check), "checking");
        assert_eq!(transition("ready", Event::Check), "ready");
        assert_eq!(transition("checking", Event::Found), "downloading");
        assert_eq!(transition("downloading", Event::Downloaded), "ready");
        assert_eq!(transition("ready", Event::Install), "installing");
        assert_eq!(transition("checking", Event::Empty), "idle");
        assert_eq!(transition("downloading", Event::Failed), "error");
    }

    #[test]
    fn an_unpackaged_copy_updates_itself() {
        assert!(!from_store());
    }

    #[test]
    fn state_progress_is_bounded() {
        assert_eq!(progress_ratio(5, Some(10)), Some(0.5));
        assert_eq!(progress_ratio(11, Some(10)), Some(1.0));
        assert_eq!(progress_ratio(0, Some(0)), None);
    }
}
