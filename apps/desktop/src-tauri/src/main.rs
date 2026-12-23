#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod speech;
mod transport;
mod updater;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, io::{BufRead, BufReader, Read, Write}, path::PathBuf, process::{Child, ChildStdin, Command, Stdio}, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, thread, time::{Duration, Instant}};
use tauri::{Manager, menu::{Menu, MenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};

const PROTOCOL: u32 = 1;
const MAX_FRAME: usize = 1024 * 1024;
const RUNNER_METHODS: &[&str] = &["terminal.open", "terminal.list", "terminal.read", "terminal.write", "terminal.resize", "terminal.close", "runs.start", "runs.list", "runs.log", "runs.cancel", "runs.remove", "git.status", "git.diff", "worktrees.list", "worktrees.remove", "agents.list", "agents.check", "agents.sign_in", "agents.test", "agents.test_result", "agents.connect", "agents.disconnect", "tasks.start", "checks.list", "checks.start", "checks.get", "checks.cancel", "checks.remove", "search.status", "search.cancel", "search.disconnect", "search.sites", "search.report", "ads.status", "ads.cancel", "ads.disconnect", "ads.accounts", "ads.report", "skills.list", "skills.read", "skills.find", "skills.preview", "skills.add", "skills.remove", "skills.start", "skills.result", "plans.list", "plans.create", "plans.approve", "plans.retry", "plans.skip", "plans.resume", "plans.cancel", "plans.review", "plans.apply", "plans.remove", "usage.list", "renders.list", "renders.tools", "renders.compositions", "renders.start", "renders.again", "renders.cancel", "renders.remove", "renders.picture", "settings.get", "settings.set", "remote.status", "remote.pair_start", "remote.pair_answer", "remote.pair_cancel", "remote.remove_phone", "remote.set_policy", "remote.set_project"];
#[derive(Clone, Serialize)] struct Status { state: String, version: String, data_location: String }
#[derive(Clone, Deserialize, Serialize)] struct Project { id: String, name: String, root_path: String, default_branch: String, remote_enabled: i64, #[serde(default)] git: bool }
struct Runner { child: Option<Child>, stdin: Option<ChildStdin>, owned: bool, launching: bool, status: Status, restart_times: Vec<Instant> }
type Shared = Arc<Mutex<Runner>>;
static QUITTING: AtomicBool = AtomicBool::new(false);

#[cfg(not(windows))] pub(crate) fn data_dir() -> PathBuf { std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/tmp")).join("Library/Application Support/The Hive") }
#[cfg(windows)] pub(crate) fn data_dir() -> PathBuf { std::env::var_os("LOCALAPPDATA").map(PathBuf::from).or_else(|| std::env::var_os("USERPROFILE").map(|p| PathBuf::from(p).join("AppData/Local"))).unwrap_or_default().join("The Hive Data") }
fn strip_verbatim_prefix(path: &str) -> &str { path.strip_prefix(r"\\?\").unwrap_or(path) }
fn socket_path() -> PathBuf { data_dir().join("runner.sock") }
fn hello(token: &str) -> Value { json!({"method":"hello","id":"the-hive-shell-hello","token":token,"hello":{"surface":"desktop","app_version":env!("CARGO_PKG_VERSION"),"min_protocol":PROTOCOL,"max_protocol":PROTOCOL}}) }
fn authenticate(stream: &mut transport::Conn, reader: &mut BufReader<transport::Conn>) -> Result<(), String> {
    let token = fs::read_to_string(data_dir().join("runner.token")).map_err(|e| format!("Cannot read runner token: {e}"))?;
    let reply = exchange(stream, reader, "the-hive-shell-hello", &hello(token.trim()))?;
    if reply.is_null() { return Err("Runner hello returned no result".into()); }
    Ok(())
}
fn request_message(method: &str, id: String, fields: &Value) -> Value {
    let mut req = json!({"method":method,"id":id});
    if let (Some(dst), Some(src)) = (req.as_object_mut(), fields.as_object()) { for (k,v) in src { if k != "method" && k != "id" { dst.insert(k.clone(),v.clone()); } } }
    req
}
fn read_frame(reader: &mut impl BufRead) -> Result<String, String> {
    let mut bytes = Vec::new();
    loop { let available = reader.fill_buf().map_err(|e| e.to_string())?; if available.is_empty() { return Err("Runner closed the connection".into()); }
        let take = available.iter().position(|b| *b == b'\n').map(|i| i + 1).unwrap_or(available.len());
        if bytes.len() + take > MAX_FRAME { return Err("Runner frame exceeds 1 MiB".into()); }
        let done = available.get(take - 1) == Some(&b'\n'); bytes.extend_from_slice(&available[..take]); reader.consume(take);
        if done { return String::from_utf8(bytes).map_err(|_| "Runner frame is not UTF-8".into()); }
    }
}
fn checked_reply(line: &str, id: &str) -> Result<Value, String> {
    let v: Value = serde_json::from_str(line).map_err(|_| "Invalid response from the Hive runner".to_string())?;
    if v.get("id").and_then(Value::as_str) != Some(id) { return Err("Runner response id did not match request".into()); }
    if let Some(e) = v.get("error") { return Err(e.get("message").and_then(Value::as_str).unwrap_or("Runner request failed").to_string()); }
    v.get("result").cloned().ok_or_else(|| "Runner response has no result".into())
}
fn exchange(stream: &mut impl Write, reader: &mut impl BufRead, id: &str, msg: &Value) -> Result<Value, String> {
    writeln!(stream, "{msg}").map_err(|e| e.to_string())?;
    checked_reply(&read_frame(reader)?, id)
}
fn request_inner(method: &str, fields: Value) -> Result<Value, String> {
    let mut stream: transport::Conn = transport::connect()?;
    let mut reader = BufReader::new(stream.try_clone().map_err(|e| e.to_string())?);
    authenticate(&mut stream, &mut reader)?;
    let id = format!("the-hive-{method}"); let req = request_message(method, id.clone(), &fields);
    exchange(&mut stream, &mut reader, &id, &req)
}
fn runner_request_inner(method: &str, fields: Value) -> Result<Value, Value> {
    if !RUNNER_METHODS.contains(&method) { return Err(json!({"code":"METHOD_NOT_ALLOWED","message":"This runner method is not available to the desktop."})); }
    let mut stream: transport::Conn = transport::connect_timeout(Duration::from_secs(30)).map_err(|e|json!({"code":"RUNNER_UNAVAILABLE","message":e}))?;
    let mut reader=BufReader::new(stream.try_clone().map_err(|e|json!({"code":"RUNNER_UNAVAILABLE","message":e.to_string()}))?);
    authenticate(&mut stream,&mut reader).map_err(|e|json!({"code":"RUNNER_ERROR","message":e}))?;
    static NEXT: std::sync::atomic::AtomicU64=std::sync::atomic::AtomicU64::new(1);
    let id=format!("the-hive-{}-{}",std::process::id(),NEXT.fetch_add(1,Ordering::Relaxed));
    let req=request_message(method,id.clone(),&fields);
    writeln!(stream,"{req}").map_err(|e|json!({"code":"RUNNER_UNAVAILABLE","message":e.to_string()}))?;
    let line=read_frame(&mut reader).map_err(|e|json!({"code":"RUNNER_UNAVAILABLE","message":e}))?;
    let v:Value=serde_json::from_str(&line).map_err(|_|json!({"code":"INVALID_REPLY","message":"Invalid response from the Hive runner."}))?;
    if v.get("id").and_then(Value::as_str)!=Some(&id){return Err(json!({"code":"INVALID_REPLY","message":"Runner response id did not match request."}));}
    if let Some(e)=v.get("error"){return Err(json!({"code":e.get("code").and_then(Value::as_str).unwrap_or("RUNNER_ERROR"),"message":e.get("message").and_then(Value::as_str).unwrap_or("Runner request failed")}));}
    v.get("result").cloned().ok_or_else(||json!({"code":"INVALID_REPLY","message":"Runner response has no result."}))
}
#[tauri::command]
async fn runner_request(method:String,fields:Value)->Result<Value,Value>{ tauri::async_runtime::spawn_blocking(move||{
    #[cfg(windows)] { let (tx,rx)=std::sync::mpsc::channel(); thread::spawn(move||{let _=tx.send(runner_request_inner(&method,fields));}); return rx.recv_timeout(Duration::from_secs(30)).unwrap_or_else(|_|Err(json!({"code":"RUNNER_TIMEOUT","message":"The Hive runner did not answer within 30 seconds."}))); }
    #[cfg(not(windows))] { runner_request_inner(&method,fields) }
}).await.map_err(|e|json!({"code":"RUNNER_UNAVAILABLE","message":e.to_string()}))? }
#[tauri::command]
async fn pick_folder(app:tauri::AppHandle)->Option<String>{use tauri_plugin_dialog::DialogExt;app.dialog().file().blocking_pick_folder().map(|p|p.to_string())}
/// Asks for one file to render from. Null: the person closed the window.
#[tauri::command]
async fn pick_file(app: tauri::AppHandle, kind: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let (name, extensions): (&str, &[&str]) = match kind.as_str() {
        "blend" => ("Blender", &["blend"]),
        "media" => ("Video and sound", &["mp4", "mov", "m4v", "webm", "mkv", "avi", "mpg", "mpeg", "gif", "mp3", "wav", "m4a", "aac", "flac", "ogg"]),
        _ => return Err("Invalid file kind".into()),
    };
    Ok(app.dialog().file().add_filter(name, extensions).blocking_pick_file().map(|p| p.to_string()))
}
/// The pictures the person showed The Hive since it opened. The page may read these and no others.
#[derive(Default)] struct Shown(Mutex<std::collections::HashSet<PathBuf>>);
#[derive(serde::Serialize)] struct Folder { name: String, pictures: Vec<String>, more: bool }
const MAX_PICTURE: u64 = 50_000_000;
fn is_reference(path: &std::path::Path) -> bool { path.extension().and_then(|x| x.to_str()).is_some_and(|x| ["png", "jpg", "jpeg", "webp"].contains(&x.to_ascii_lowercase().as_str())) }
/// The newest pictures of a folder. Skips links, hidden folders and folders that programs fill.
fn find_pictures(root: &std::path::Path, limit: usize) -> (Vec<PathBuf>, bool) {
    let (mut found, mut folders, mut left) = (Vec::new(), vec![(root.to_path_buf(), 0)], 20_000);
    while let Some((folder, depth)) = folders.pop() {
        let Ok(entries) = fs::read_dir(folder) else { continue };
        for entry in entries.flatten() {
            if left == 0 { break; }
            left -= 1;
            let Ok(kind) = entry.file_type() else { continue };
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') { continue; }
            if kind.is_dir() { if depth < 6 && !["node_modules", "target", "dist", "build", "Library", "AppData"].contains(&name.as_str()) { folders.push((path, depth + 1)); } }
            else if kind.is_file() && is_reference(&path) { if let Ok(m) = entry.metadata() { if m.len() <= MAX_PICTURE { found.push((m.modified().ok(), path)); } } }
        }
    }
    found.sort_by(|a, b| b.cmp(a));
    let more = left == 0 || found.len() > limit;
    (found.into_iter().take(limit).map(|x| x.1).collect(), more)
}
fn remember(shown: &Shown, paths: &[PathBuf]) -> Vec<String> { if let Ok(mut s) = shown.0.lock() { s.extend(paths.iter().cloned()); } paths.iter().map(|p| p.display().to_string()).collect() }
/// Several pictures at once. Empty: the person closed the window.
#[tauri::command]
async fn pick_pictures(app: tauri::AppHandle) -> Vec<String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().add_filter("Pictures", &["png", "jpg", "jpeg", "webp"]).blocking_pick_files().unwrap_or_default();
    let paths: Vec<PathBuf> = picked.into_iter().filter_map(|p| p.into_path().ok()).filter(|p| is_reference(p)).collect();
    remember(&app.state::<Shown>(), &paths)
}
/// The pictures of a project, or of a folder the person picks. None: they closed the window.
#[tauri::command]
async fn folder_pictures(app: tauri::AppHandle, project: Option<String>) -> Result<Option<Folder>, String> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        let root = match project {
            Some(id) => PathBuf::from(projects_list()?.into_iter().find(|p| p.id == id).ok_or("Project not found")?.root_path),
            None => match app.dialog().file().blocking_pick_folder().and_then(|p| p.into_path().ok()) { Some(p) => p, None => return Ok(None) },
        };
        let (paths, more) = find_pictures(&root, 200);
        let name = root.file_name().map_or_else(|| root.display().to_string(), |n| n.to_string_lossy().into_owned());
        Ok(Some(Folder { name, pictures: remember(&app.state::<Shown>(), &paths), more }))
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn read_reference(shown: tauri::State<'_, Shown>, path: String) -> Result<tauri::ipc::Response, String> {
    let path = PathBuf::from(path);
    if !shown.0.lock().is_ok_and(|s| s.contains(&path)) || fs::metadata(&path).map_or(true, |m| m.len() > MAX_PICTURE) { return Err("This picture cannot be shown".into()); }
    tauri::async_runtime::spawn_blocking(move || fs::read(path)).await.map_err(|e| e.to_string())?.map(tauri::ipc::Response::new).map_err(|_| "This picture cannot be read".into())
}
/// Saves the picture as it is in the Downloads folder.
#[tauri::command]
async fn download_picture(app: tauri::AppHandle, id: String) -> Result<Value, String> {
    let folder = app.path().download_dir().map_err(|_| "The Downloads folder was not found".to_string())?;
    tauri::async_runtime::spawn_blocking(move || request("renders.download", json!({ "renderId": id, "folder": folder }))).await.map_err(|e| e.to_string())?
}
/// Only files that a player or a picture viewer opens, never a program.
fn is_media(path: &std::path::Path) -> bool {
    path.is_absolute() && path.extension().and_then(|x| x.to_str()).is_some_and(|x| ["mp4", "mov", "webm", "mkv", "gif", "png", "jpg", "jpeg", "webp", "m4a", "mp3", "wav"].contains(&x.to_ascii_lowercase().as_str()))
}
/// Opens the file of a finished render, or shows it in its folder. The path comes from the runner, not from the page.
#[tauri::command]
async fn open_render(id: String, show: bool) -> Result<(), String> {
    let reply = tauri::async_runtime::spawn_blocking(move || request("renders.file", json!({ "renderId": id }))).await.map_err(|e| e.to_string())??;
    // A downloaded picture is shown where the person has it, not in the folder of The Hive.
    let path = reply.get("saved").filter(|_| show).and_then(Value::as_str).or_else(|| reply.get("path").and_then(Value::as_str)).unwrap_or_default();
    if !is_media(std::path::Path::new(path)) { return Err("This file cannot be opened from here".into()); }
    if show { show_file(path) } else { open_url(path) }
}
fn is_picture(path: &std::path::Path) -> bool {
    is_media(path) && path.extension().and_then(|x| x.to_str()).is_some_and(|x| ["png", "jpg", "jpeg"].contains(&x.to_ascii_lowercase().as_str()))
}
/// The bytes of a finished picture. The runner's replies are too small for them.
#[tauri::command]
async fn read_picture(id: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let reply = request("renders.file", json!({ "renderId": id }))?;
        let path = std::path::Path::new(reply.get("path").and_then(Value::as_str).unwrap_or_default());
        if !is_picture(path) || fs::metadata(path).map_or(true, |m| m.len() > MAX_PICTURE) { return Err("This picture cannot be shown".to_string()); }
        fs::read(path).map(tauri::ipc::Response::new).map_err(|_| "This picture cannot be read".to_string())
    }).await.map_err(|e| e.to_string())?
}
#[cfg(target_os = "macos")] fn show_file(path: &str) -> Result<(), String> { Command::new("open").arg("-R").arg(path).spawn().map(|_| ()).map_err(|_| "Could not open the folder".into()) }
#[cfg(target_os = "windows")] fn show_file(path: &str) -> Result<(), String> { use std::os::windows::process::CommandExt; Command::new("explorer.exe").raw_arg(format!("/select,\"{path}\"")).spawn().map(|_| ()).map_err(|_| "Could not open the folder".into()) }
#[cfg(not(any(target_os = "macos", target_os = "windows")))] fn show_file(_path: &str) -> Result<(), String> { Err("Folders cannot be opened here".into()) }
/// Whether macOS lets The Hive read every folder. None where there is no such setting.
/// Opening this file is the usual way to ask: only Full Disk Access allows it. Nothing is read.
/// The copy in the home folder is gone since macOS 27, so ask for the one of the system.
#[tauri::command]
fn disk_access() -> Option<bool> { if cfg!(target_os = "macos") { access_from(fs::File::open("/Library/Application Support/com.apple.TCC/TCC.db").map(drop)) } else { None } }
/// Only a refusal means "no access". A missing file says nothing.
fn access_from(opened: std::io::Result<()>) -> Option<bool> { match opened { Ok(()) => Some(true), Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => Some(false), Err(_) => None } }
#[tauri::command]
fn open_privacy(page: String) -> Result<(), String> {
    let mac = match page.as_str() { "files" => "Privacy_AllFiles", "microphone" => "Privacy_Microphone", _ => return Err("Invalid page".into()) };
    if cfg!(target_os = "windows") { open_url("ms-settings:privacy-microphone") } else { open_url(&format!("x-apple.systempreferences:com.apple.preference.security?{mac}")) }
}
#[cfg(unix)] fn request(method: &str, fields: Value) -> Result<Value, String> { request_inner(method, fields) }
#[cfg(windows)] fn request(method: &str, fields: Value) -> Result<Value, String> {
    let method = method.to_string();
    let (tx, rx) = std::sync::mpsc::channel();
    // shortcut: a hung exchange leaks one thread until the pipe closes, use overlapped I/O if that ever happens
    thread::spawn(move || { let _ = tx.send(request_inner(&method, fields)); });
    rx.recv_timeout(Duration::from_secs(5)).map_err(|_| "The Hive runner did not answer".to_string())?
}
fn restart_allowed(times: &mut Vec<Instant>, now: Instant) -> bool { times.retain(|t| now.duration_since(*t) < Duration::from_secs(60)); if times.len() >= 3 { return false; } times.push(now); true }
fn start(app: &tauri::AppHandle) -> Result<(Child, ChildStdin, String), String> {
    let resource = app.path().resource_dir().map_err(|e| e.to_string())?; let node = PathBuf::from(strip_verbatim_prefix(&resource.join("resources/runner/node").display().to_string())); let main = PathBuf::from(strip_verbatim_prefix(&resource.join("resources/runner/main.mjs").display().to_string()));
    #[cfg(unix)] let home = std::env::var("HOME").unwrap_or_default();
    #[cfg(windows)] let node = node.with_file_name("node.exe");
    let mut command = Command::new(node);
    command.arg(main).arg("--parent-stdin").env_clear();
    #[cfg(unix)] command.env("HOME", &home).env("PATH", std::env::var("PATH").unwrap_or_default()).env("TMPDIR", std::env::var("TMPDIR").unwrap_or_else(|_| "/tmp".into())).env("LANG", std::env::var("LANG").unwrap_or_else(|_| "en_US.UTF-8".into())).env("USER", std::env::var("USER").unwrap_or_default());
    #[cfg(windows)] { use std::os::windows::process::CommandExt; command.envs(["PATH","PATHEXT","SystemRoot","windir","ComSpec","TEMP","TMP","USERPROFILE","HOMEDRIVE","HOMEPATH","USERNAME","LOCALAPPDATA","APPDATA"].into_iter().filter_map(|k| std::env::var_os(k).map(|v| (k,v)))).creation_flags(0x08000000); }
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("Could not start the Hive runner: {e}"))?;
    let stdin = child.stdin.take().ok_or("Runner stdin unavailable")?; let mut stdout = child.stdout.take().ok_or("Runner stdout unavailable")?;
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || { let mut pending = Vec::new(); let mut reported = false; let mut buf = [0; 4096]; loop { match stdout.read(&mut buf) { Ok(0) | Err(_) => break, Ok(n) => { if reported { continue; } pending.extend_from_slice(&buf[..n]); if let Some(end) = pending.iter().position(|b| *b == b'\n') { let ready = pending[..end].strip_suffix(b"\r").unwrap_or(&pending[..end]) == b"ready"; let _ = tx.send(ready); reported = true; pending.clear(); } } } } });
    match rx.recv_timeout(Duration::from_secs(10)) { Ok(true) => { match request("status", json!({})) { Ok(status) => Ok((child, stdin, status.get("version").and_then(Value::as_str).unwrap_or("0.0.0").into())), Err(error) => { drop(stdin); let mut child = child; let _ = child.kill(); let _ = child.wait(); Err(error) } } }, Ok(false) => { drop(stdin); let mut child = child; let _ = child.kill(); let _ = child.wait(); Err("The Hive runner exited before becoming ready".into()) }, Err(_) => { drop(stdin); let mut child = child; let _ = child.kill(); let _ = child.wait(); Err("The Hive runner did not become ready within 10 seconds".into()) } }
}
fn publish_status(state: &Shared, value: &str, version: &str) { if let Ok(mut r) = state.lock() { r.status.state = value.into(); r.status.version = version.into(); } }
fn launch(state: Shared, app: tauri::AppHandle, retry_failures: bool) {
    { let Ok(mut r) = state.lock() else { return }; if r.launching || QUITTING.load(Ordering::SeqCst) { return; } r.launching = true; }
    thread::spawn(move || match start(&app) {
        Ok((child, stdin, version)) => {
            if QUITTING.load(Ordering::SeqCst) { let mut child = child; drop(stdin); let _ = child.kill(); let _ = child.wait(); }
            else if let Ok(mut r) = state.lock() { r.launching = false; r.child = Some(child); r.stdin = Some(stdin); r.owned = true; r.status.state = "running".into(); r.status.version = version; }
        }
        Err(e) => {
            if let Ok(mut r) = state.lock() { r.launching = false; }
            let attached = request("status", json!({}));
            if let Ok(s) = attached { publish_status(&state, "running", s.get("version").and_then(Value::as_str).unwrap_or("0.0.0")); }
            else {
                publish_status(&state, &format!("error: {e}"), "—");
                if retry_failures && !QUITTING.load(Ordering::SeqCst) {
                    let allowed = state.lock().map(|mut r| restart_allowed(&mut r.restart_times, Instant::now())).unwrap_or(false);
                    if allowed { publish_status(&state, "starting", "—"); launch(state, app, true); }
                }
            }
        }
    });
}
pub(crate) fn stop_once<R: tauri::Runtime>(app: &tauri::AppHandle<R>) { if QUITTING.swap(true, Ordering::SeqCst) { return; } if let Some(state) = app.try_state::<Shared>() { let mut owned = None; if let Ok(mut r) = state.lock() { if r.owned { owned = r.child.take(); r.stdin.take(); r.owned = false; } } if owned.is_some() { let _ = request("shutdown", json!({})); if let Some(mut child) = owned { let until = Instant::now() + Duration::from_secs(8); while Instant::now() < until { if child.try_wait().ok().flatten().is_some() { return; } thread::sleep(Duration::from_millis(50)); } let _ = child.kill(); let _ = child.wait(); } } } }
#[cfg(windows)]
pub(crate) fn resume_runner_after_update_failure(app: &tauri::AppHandle) { QUITTING.store(false, Ordering::SeqCst); if let Some(state) = app.try_state::<Shared>() { publish_status(&state, "starting", "—"); launch(state.inner().clone(), app.clone(), true); } }
#[tauri::command] fn runner_status(state: tauri::State<Shared>) -> Status { let mut r = state.lock().unwrap(); if !r.owned && r.status.state == "running" && !transport::reachable() { r.status.state = "stopped".into(); r.status.version = "—".into(); } r.status.clone() }
#[tauri::command] fn projects_list() -> Result<Vec<Project>, String> { let value = request("projects.list", json!({}))?; let rows = value.as_array().ok_or("Invalid projects response")?; serde_json::from_value(Value::Array(rows.clone())).map_err(|_| "Invalid projects response".into()) }
#[tauri::command] fn projects_add(path: String) -> Result<Project, String> { serde_json::from_value(request("projects.add", json!({"path":path}))?).map_err(|_| "Invalid project response".into()) }
#[tauri::command] fn projects_remove(id: String) -> Result<(), String> { let v = request("projects.remove", json!({"projectId":id}))?; if v.get("removed").and_then(Value::as_bool) == Some(true) { Ok(()) } else { Err("Project was not registered".into()) } }
#[tauri::command] fn account_status() -> Result<Value,String> { request("account.status",json!({})) }
#[tauri::command] fn account_sign_in(email:String,password:String) -> Result<Value,String> { request("account.sign_in",json!({"email":email,"password":password})) }
#[tauri::command] fn account_google() -> Result<Value,String> { let mut v=request("account.google",json!({}))?; let url=v.get("url").and_then(Value::as_str).ok_or("Runner did not return a sign-in URL")?.to_string(); if !url.starts_with("https://") { let _=request("account.cancel",json!({})); return Err("Invalid sign-in URL".into()); } open_url(&url)?; if let Some(o)=v.as_object_mut(){o.remove("url");} Ok(v) }
#[tauri::command] fn account_cancel() -> Result<Value,String> { request("account.cancel",json!({})) }
#[tauri::command] fn account_sign_out() -> Result<Value,String> { request("account.sign_out",json!({})) }
fn google_connect(connect: &str, cancel: &str) -> Result<Value,String> { let mut v=request(connect,json!({}))?; let url=v.get("url").and_then(Value::as_str).unwrap_or_default().to_string(); if !url.starts_with("https://accounts.google.com/") { let _=request(cancel,json!({})); return Err("Invalid sign-in URL".into()); } if let Err(e)=open_url(&url) { let _=request(cancel,json!({})); return Err(e); } if let Some(o)=v.as_object_mut(){o.remove("url");} Ok(v) }
#[tauri::command] fn search_connect() -> Result<Value,String> { google_connect("search.connect", "search.cancel") }
#[tauri::command] fn ads_connect() -> Result<Value,String> { google_connect("ads.connect", "ads.cancel") }
fn install_page(agent: &str) -> Option<&'static str> {
    match agent { "claude" => Some("https://code.claude.com/docs/en/setup"), "codex" => Some("https://learn.chatgpt.com/docs/codex/cli"), "muse" => Some("https://dev.meta.ai/docs/muse-code"), "agy" => Some("https://antigravity.google/download"),
        "ffmpeg" => Some("https://ffmpeg.org/download.html"), "blender" => Some("https://www.blender.org/download/"), "remotion" => Some("https://www.remotion.dev/docs/brownfield"), "remotion_license" => Some("https://www.remotion.dev/license"), _ => None }
}
#[tauri::command] fn open_install(agent: String) -> Result<(), String> { open_url(install_page(&agent).ok_or("Invalid agent")?) }
#[tauri::command] fn open_site(page:String) -> Result<(),String> { if !["signup","reset","account"].contains(&page.as_str()) { return Err("Invalid page".into()); } open_url(&format!("https://thehive-app.vercel.app/{page}")) }
#[cfg(target_os="macos")] fn open_url(url:&str)->Result<(),String>{ Command::new("open").arg(url).spawn().map(|_|()).map_err(|_|"Could not open the browser".into()) }
#[cfg(target_os="windows")] fn open_url(url:&str)->Result<(),String>{ use std::os::windows::ffi::OsStrExt; let u=std::ffi::OsStr::new(url).encode_wide().chain(Some(0)).collect::<Vec<_>>(); let verb="open".encode_utf16().chain(Some(0)).collect::<Vec<_>>(); let r=unsafe{windows_sys::Win32::UI::Shell::ShellExecuteW(std::ptr::null_mut(),verb.as_ptr(),u.as_ptr(),std::ptr::null(),std::ptr::null(),0)}; if r as isize <=32 {Err("Could not open the browser".into())}else{Ok(())} }
#[cfg(not(any(target_os="macos",target_os="windows")))] fn open_url(_url:&str)->Result<(),String>{Err("Browser opening is unavailable".into())}
#[tauri::command] fn splash_show(app:tauri::AppHandle){if let Some(w)=app.get_webview_window("splash"){let _=w.show();}}
#[tauri::command] fn splash_reveal(app:tauri::AppHandle){show(&app);}
#[tauri::command] fn splash_done(app:tauri::AppHandle){if let Some(w)=app.get_webview_window("splash"){show(&app);let _=w.destroy();}}
fn show(app: &tauri::AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.set_focus(); } }
fn main() {
 tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app,_,_| show(app))).plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_dialog::init()).setup(|app| {
  updater::setup(app)?;
  app.manage(speech::Speech::default());
  app.manage(Shown::default());
  let state = Arc::new(Mutex::new(Runner { child: None, stdin: None, owned: false, launching: false, status: Status { state:"starting".into(), version:"—".into(), data_location:data_dir().display().to_string() }, restart_times:Vec::new() })); app.manage(state.clone()); launch(state.clone(), app.handle().clone(), false); let splash=app.handle().clone(); thread::spawn(move||{thread::sleep(Duration::from_secs(6));let callback=splash.clone();let _=splash.run_on_main_thread(move||{splash_done(callback);});});
  let monitor = state; let handle = app.handle().clone(); thread::spawn(move || loop { thread::sleep(Duration::from_millis(500)); if QUITTING.load(Ordering::SeqCst) { continue; }
    let dead = { let mut r = monitor.lock().unwrap(); r.child.as_mut().map(|c| c.try_wait().ok().flatten().is_some()).unwrap_or(false) };
    if dead { if let Ok(mut r) = monitor.lock() { r.child = None; r.stdin = None; r.owned = false; if !restart_allowed(&mut r.restart_times, Instant::now()) { r.status.state = "error: runner stopped repeatedly".into(); continue; } r.status.state = "starting".into(); } launch(monitor.clone(), handle.clone(), true); }
  });
  // The default Help menu is empty, and a closed window had no way back from the menu bar.
  #[cfg(target_os="macos")] {
    let bar = Menu::default(app.handle())?;
    if let Some(m) = bar.get(tauri::menu::WINDOW_SUBMENU_ID).and_then(|m| m.as_submenu().cloned()) { m.append(&MenuItem::with_id(app,"open","Show The Hive",true,Some("CmdOrCtrl+0"))?)?; }
    if let Some(m) = bar.get(tauri::menu::HELP_SUBMENU_ID).and_then(|m| m.as_submenu().cloned()) { m.append_items(&[&MenuItem::with_id(app,"site","The Hive Website",true,None::<&str>)?,&MenuItem::with_id(app,"support","Get Support",true,None::<&str>)?])?; }
    app.set_menu(bar)?;
  }
  let open = MenuItem::with_id(app,"open","Open",true,None::<&str>)?; let quit = MenuItem::with_id(app,"quit","Quit",true,None::<&str>)?; let menu = Menu::with_items(app,&[&open,&quit])?;
  TrayIconBuilder::new().menu(&menu).on_menu_event(|app,event| match event.id().as_ref() { "open" => show(app), "site" => { let _ = open_url("https://thehive-app.vercel.app/"); }, "support" => { let _ = open_url("https://thehive-app.vercel.app/support"); }, "quit" => { stop_once(app); app.exit(0); }, _ => {} }).on_tray_icon_event(|tray,event| if let TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}=event { show(tray.app_handle()); }).build(app)?; Ok(())
 }).on_window_event(|window,event| if window.label()=="main" { if let tauri::WindowEvent::CloseRequested{api,..}=event { api.prevent_close(); let _ = window.hide(); } }).invoke_handler(tauri::generate_handler![runner_status,projects_list,projects_add,projects_remove,runner_request,pick_folder,pick_file,pick_pictures,folder_pictures,read_reference,download_picture,open_render,read_picture,disk_access,open_privacy,speech::speech_status,speech::speech_download,speech::speech_stop,speech::speech_remove,speech::speech_text,account_status,account_sign_in,account_google,account_cancel,account_sign_out,search_connect,ads_connect,open_site,open_install,splash_show,splash_reveal,splash_done,updater::update_status,updater::update_check,updater::update_install,updater::update_set_auto]).build(tauri::generate_context!()).expect("The Hive desktop failed").run(|app,event| match event { tauri::RunEvent::Exit => { updater::install_on_exit(app); stop_once(app); }, #[cfg(target_os="macos")] tauri::RunEvent::Reopen { .. } => show(app), _ => {} });
}
#[cfg(test)] mod tests { use super::*; #[cfg(unix)] #[test] fn only_media_opens() { for x in ["/a/b.mp4","/a/B.PNG"] { assert!(is_media(std::path::Path::new(x))); } for x in ["b.mp4","/a/b.app","/a/b.command","/a/mp4","","https://x.dev/a.mp4"] { assert!(!is_media(std::path::Path::new(x))); } } #[cfg(unix)] #[test] fn only_pictures_are_read() { assert!(is_picture(std::path::Path::new("/a/B.JPG"))); for x in ["/a/b.mp4","b.png","/a/b.txt",""] { assert!(!is_picture(std::path::Path::new(x))); } } #[cfg(unix)] #[test] fn folder_pictures_are_newest_first_and_skip_the_rest() {
    let root = std::env::temp_dir().join(format!("hive-pictures-{}", std::process::id()));
    for f in ["public/a.png", "b.JPG", "node_modules/x/c.png", ".git/d.png", "notes.txt"] { let p = root.join(f); fs::create_dir_all(p.parent().unwrap()).unwrap(); fs::write(&p, "x").unwrap(); fs::File::open(&p).unwrap().set_modified(std::time::UNIX_EPOCH + Duration::from_secs(if f == "b.JPG" { 9 } else { 5 })).unwrap(); }
    std::os::unix::fs::symlink("/etc", root.join("link")).unwrap();
    let names = |limit| { let (p, more) = find_pictures(&root, limit); (p.iter().map(|p| p.strip_prefix(&root).unwrap().display().to_string()).collect::<Vec<_>>(), more) };
    let (all, first) = (names(9), names(1));
    fs::remove_dir_all(&root).unwrap();
    assert_eq!(all, (vec!["b.JPG".to_string(), "public/a.png".to_string()], false));
    assert_eq!(first, (vec!["b.JPG".to_string()], true));
} #[test] fn only_a_refusal_means_no_disk_access() { use std::io::{Error, ErrorKind}; assert_eq!(access_from(Ok(())), Some(true)); assert_eq!(access_from(Err(Error::from(ErrorKind::PermissionDenied))), Some(false)); #[cfg(unix)] assert_eq!(access_from(Err(Error::from_raw_os_error(1))), Some(false)); assert_eq!(access_from(Err(Error::from(ErrorKind::NotFound))), None); } #[test] fn verbatim_prefix_is_removed() { assert_eq!(strip_verbatim_prefix(r"\\?\C:\Users\The Hive"), r"C:\Users\The Hive"); assert_eq!(strip_verbatim_prefix("/tmp/hive"), "/tmp/hive"); } #[test] fn hello_has_exact_strict_contract_keys() { let h = hello("secret"); assert_eq!(h.as_object().unwrap().keys().map(String::as_str).collect::<Vec<_>>(), vec!["hello","id","method","token"]); assert_eq!(h["hello"].as_object().unwrap().keys().map(String::as_str).collect::<Vec<_>>(), vec!["app_version","max_protocol","min_protocol","surface"]); assert_eq!(h["hello"]["surface"],"desktop"); } #[test] fn reply_requires_matching_id_and_result() { assert!(checked_reply(r#"{"id":"x","result":{}}"#, "x").is_ok()); assert!(checked_reply(r#"{"id":"y","result":{}}"#, "x").is_err()); assert!(checked_reply(r#"{"id":"x","error":{}}"#, "x").is_err()); } #[test] fn only_known_agents_have_an_install_page() { for id in ["claude","codex","muse","agy","ffmpeg","blender","remotion","remotion_license"] { assert!(install_page(id).unwrap().starts_with("https://")); } assert!(install_page("https://example.com").is_none()); } #[test] fn restart_limit_is_three_in_sixty_seconds() { let now=Instant::now(); let mut t=Vec::new(); assert!(restart_allowed(&mut t,now)); assert!(restart_allowed(&mut t,now+Duration::from_secs(1))); assert!(restart_allowed(&mut t,now+Duration::from_secs(2))); assert!(!restart_allowed(&mut t,now+Duration::from_secs(3))); assert!(restart_allowed(&mut t,now+Duration::from_secs(62))); } #[test] fn frame_reader_is_bounded() { let mut r=BufReader::new(&b"{}\n"[..]); assert_eq!(read_frame(&mut r).unwrap(),"{}\n"); let b=vec![b'x';MAX_FRAME+1]; assert!(read_frame(&mut BufReader::new(b.as_slice())).is_err()); } #[test] fn runner_allow_list_is_explicit(){assert!(RUNNER_METHODS.contains(&"terminal.read"));assert!(RUNNER_METHODS.contains(&"settings.set"));assert!(RUNNER_METHODS.contains(&"agents.connect"));assert!(RUNNER_METHODS.contains(&"tasks.start"));assert!(RUNNER_METHODS.contains(&"remote.status"));assert!(RUNNER_METHODS.contains(&"plans.apply"));assert!(RUNNER_METHODS.contains(&"usage.list"));assert!(!RUNNER_METHODS.contains(&"mcp.delegate"));assert!(!RUNNER_METHODS.contains(&"projects.add"));assert!(!RUNNER_METHODS.contains(&"terminal.open_url"));} #[test] fn caller_cannot_override_method_or_id(){let req=request_message("terminal.read","unique".into(),&json!({"method":"projects.remove","id":"fixed","terminalId":"t"}));assert_eq!(req["method"],"terminal.read");assert_eq!(req["id"],"unique");assert_eq!(req["terminalId"],"t");} }
