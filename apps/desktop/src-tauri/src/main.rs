use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, io::{BufRead, BufReader, Read, Write}, path::PathBuf, process::{Child, ChildStdin, Command, Stdio}, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, thread, time::{Duration, Instant}};
use tauri::{Manager, menu::{Menu, MenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};
use std::os::unix::net::UnixStream;
use std::os::fd::AsRawFd;

const PROTOCOL: u32 = 1;
const MAX_FRAME: usize = 1024 * 1024;
#[derive(Clone, Serialize)] struct Status { state: String, version: String, data_location: String }
#[derive(Clone, Deserialize, Serialize)] struct Project { id: String, name: String, root_path: String, default_branch: String, remote_enabled: i64 }
struct Runner { child: Option<Child>, stdin: Option<ChildStdin>, owned: bool, launching: bool, status: Status, restart_times: Vec<Instant> }
type Shared = Arc<Mutex<Runner>>;
static QUITTING: AtomicBool = AtomicBool::new(false);

fn data_dir() -> PathBuf { std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/tmp")).join("Library/Application Support/HIVE") }
fn socket_path() -> PathBuf { data_dir().join("runner.sock") }
fn hello(token: &str) -> Value { json!({"method":"hello","id":"hive-shell-hello","token":token,"hello":{"surface":"desktop","app_version":env!("CARGO_PKG_VERSION"),"min_protocol":PROTOCOL,"max_protocol":PROTOCOL}}) }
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
    let v: Value = serde_json::from_str(line).map_err(|_| "Invalid response from HIVE runner".to_string())?;
    if v.get("id").and_then(Value::as_str) != Some(id) { return Err("Runner response id did not match request".into()); }
    if let Some(e) = v.get("error") { return Err(e.get("message").and_then(Value::as_str).unwrap_or("Runner request failed").to_string()); }
    v.get("result").cloned().ok_or_else(|| "Runner response has no result".into())
}
fn exchange(stream: &mut UnixStream, reader: &mut BufReader<UnixStream>, id: &str, msg: &Value) -> Result<Value, String> {
    writeln!(stream, "{msg}").map_err(|e| e.to_string())?;
    checked_reply(&read_frame(reader)?, id)
}
fn request(method: &str, fields: Value) -> Result<Value, String> {
    let mut stream = UnixStream::connect(socket_path()).map_err(|e| format!("Cannot connect to HIVE runner: {e}"))?;
    let mut uid: libc::uid_t = 0;
    let mut gid: libc::gid_t = 0;
    if unsafe { libc::getpeereid(stream.as_raw_fd(), &mut uid, &mut gid) } != 0 || uid != unsafe { libc::geteuid() } { return Err("Runner socket peer has a different user".into()); }
    stream.set_read_timeout(Some(Duration::from_secs(5))).map_err(|e| e.to_string())?;
    stream.set_write_timeout(Some(Duration::from_secs(5))).map_err(|e| e.to_string())?;
    let token = fs::read_to_string(data_dir().join("runner.token")).map_err(|e| format!("Cannot read runner token: {e}"))?;
    let mut reader = BufReader::new(stream.try_clone().map_err(|e| e.to_string())?);
    let reply = exchange(&mut stream, &mut reader, "hive-shell-hello", &hello(token.trim()))?;
    if reply.is_null() { return Err("Runner hello returned no result".into()); }
    let id = format!("hive-{method}"); let mut req = json!({"method":method,"id":id});
    if let (Some(dst), Some(src)) = (req.as_object_mut(), fields.as_object()) { for (k,v) in src { dst.insert(k.clone(),v.clone()); } }
    exchange(&mut stream, &mut reader, &id, &req)
}
fn restart_allowed(times: &mut Vec<Instant>, now: Instant) -> bool { times.retain(|t| now.duration_since(*t) < Duration::from_secs(60)); if times.len() >= 3 { return false; } times.push(now); true }
fn start(app: &tauri::AppHandle) -> Result<(Child, ChildStdin, String), String> {
    let node = app.path().resource_dir().map_err(|e| e.to_string())?.join("resources/runner/node"); let main = app.path().resource_dir().map_err(|e| e.to_string())?.join("resources/runner/main.mjs");
    let home = std::env::var("HOME").unwrap_or_default();
    let mut child = Command::new(node).arg(main).arg("--parent-stdin").env_clear().env("HOME", &home).env("PATH", std::env::var("PATH").unwrap_or_default()).env("TMPDIR", std::env::var("TMPDIR").unwrap_or_else(|_| "/tmp".into())).env("LANG", std::env::var("LANG").unwrap_or_else(|_| "en_US.UTF-8".into())).env("USER", std::env::var("USER").unwrap_or_default()).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("Could not start HIVE runner: {e}"))?;
    let stdin = child.stdin.take().ok_or("Runner stdin unavailable")?; let mut stdout = child.stdout.take().ok_or("Runner stdout unavailable")?;
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || { let mut pending = Vec::new(); let mut reported = false; let mut buf = [0; 4096]; loop { match stdout.read(&mut buf) { Ok(0) | Err(_) => break, Ok(n) => { if reported { continue; } pending.extend_from_slice(&buf[..n]); if let Some(end) = pending.iter().position(|b| *b == b'\n') { let ready = pending[..end].strip_suffix(b"\r").unwrap_or(&pending[..end]) == b"ready"; let _ = tx.send(ready); reported = true; pending.clear(); } } } } });
    match rx.recv_timeout(Duration::from_secs(10)) { Ok(true) => { match request("status", json!({})) { Ok(status) => Ok((child, stdin, status.get("version").and_then(Value::as_str).unwrap_or("0.0.0").into())), Err(error) => { drop(stdin); let mut child = child; let _ = child.kill(); let _ = child.wait(); Err(error) } } }, Ok(false) => { drop(stdin); let mut child = child; let _ = child.kill(); let _ = child.wait(); Err("HIVE runner exited before becoming ready".into()) }, Err(_) => { drop(stdin); let mut child = child; let _ = child.kill(); let _ = child.wait(); Err("HIVE runner did not become ready within 10 seconds".into()) } }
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
fn stop_once(app: &tauri::AppHandle) { if QUITTING.swap(true, Ordering::SeqCst) { return; } if let Some(state) = app.try_state::<Shared>() { let mut owned = None; if let Ok(mut r) = state.lock() { if r.owned { owned = r.child.take(); r.stdin.take(); r.owned = false; } } if owned.is_some() { let _ = request("shutdown", json!({})); if let Some(mut child) = owned { let until = Instant::now() + Duration::from_secs(3); while Instant::now() < until { if child.try_wait().ok().flatten().is_some() { return; } thread::sleep(Duration::from_millis(50)); } let _ = child.kill(); let _ = child.wait(); } } } }
#[tauri::command] fn runner_status(state: tauri::State<Shared>) -> Status { let mut r = state.lock().unwrap(); if !r.owned && r.status.state == "running" && UnixStream::connect(socket_path()).is_err() { r.status.state = "stopped".into(); r.status.version = "—".into(); } r.status.clone() }
#[tauri::command] fn projects_list() -> Result<Vec<Project>, String> { let value = request("projects.list", json!({}))?; let rows = value.as_array().ok_or("Invalid projects response")?; serde_json::from_value(Value::Array(rows.clone())).map_err(|_| "Invalid projects response".into()) }
#[tauri::command] fn projects_add(path: String) -> Result<Project, String> { serde_json::from_value(request("projects.add", json!({"path":path}))?).map_err(|_| "Invalid project response".into()) }
#[tauri::command] fn projects_remove(id: String) -> Result<(), String> { let v = request("projects.remove", json!({"projectId":id}))?; if v.get("removed").and_then(Value::as_bool) == Some(true) { Ok(()) } else { Err("Project was not registered".into()) } }
fn show(app: &tauri::AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.set_focus(); } }
fn main() {
 tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app,_,_| show(app))).setup(|app| {
  let state = Arc::new(Mutex::new(Runner { child: None, stdin: None, owned: false, launching: false, status: Status { state:"starting".into(), version:"—".into(), data_location:data_dir().display().to_string() }, restart_times:Vec::new() })); app.manage(state.clone()); launch(state.clone(), app.handle().clone(), false);
  let monitor = state; let handle = app.handle().clone(); thread::spawn(move || loop { thread::sleep(Duration::from_millis(500)); if QUITTING.load(Ordering::SeqCst) { break; }
    let dead = { let mut r = monitor.lock().unwrap(); r.child.as_mut().map(|c| c.try_wait().ok().flatten().is_some()).unwrap_or(false) };
    if dead { if let Ok(mut r) = monitor.lock() { r.child = None; r.stdin = None; r.owned = false; if !restart_allowed(&mut r.restart_times, Instant::now()) { r.status.state = "error: runner stopped repeatedly".into(); continue; } r.status.state = "starting".into(); } launch(monitor.clone(), handle.clone(), true); }
  });
  let open = MenuItem::with_id(app,"open","Open",true,None::<&str>)?; let quit = MenuItem::with_id(app,"quit","Quit",true,None::<&str>)?; let menu = Menu::with_items(app,&[&open,&quit])?;
  TrayIconBuilder::new().menu(&menu).on_menu_event(|app,event| match event.id().as_ref() { "open" => show(app), "quit" => { stop_once(app); app.exit(0); }, _ => {} }).on_tray_icon_event(|tray,event| if let TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}=event { show(tray.app_handle()); }).build(app)?; Ok(())
 }).on_window_event(|window,event| if let tauri::WindowEvent::CloseRequested{api,..}=event { api.prevent_close(); let _ = window.hide(); }).invoke_handler(tauri::generate_handler![runner_status,projects_list,projects_add,projects_remove]).build(tauri::generate_context!()).expect("HIVE desktop failed").run(|app,event| match event { tauri::RunEvent::Exit => stop_once(app), #[cfg(target_os="macos")] tauri::RunEvent::Reopen { .. } => show(app), _ => {} });
}
#[cfg(test)] mod tests { use super::*; #[test] fn hello_has_exact_strict_contract_keys() { let h = hello("secret"); assert_eq!(h.as_object().unwrap().keys().map(String::as_str).collect::<Vec<_>>(), vec!["hello","id","method","token"]); assert_eq!(h["hello"].as_object().unwrap().keys().map(String::as_str).collect::<Vec<_>>(), vec!["app_version","max_protocol","min_protocol","surface"]); assert_eq!(h["hello"]["surface"],"desktop"); } #[test] fn reply_requires_matching_id_and_result() { assert!(checked_reply(r#"{"id":"x","result":{}}"#, "x").is_ok()); assert!(checked_reply(r#"{"id":"y","result":{}}"#, "x").is_err()); assert!(checked_reply(r#"{"id":"x","error":{}}"#, "x").is_err()); } #[test] fn restart_limit_is_three_in_sixty_seconds() { let now=Instant::now(); let mut t=Vec::new(); assert!(restart_allowed(&mut t,now)); assert!(restart_allowed(&mut t,now+Duration::from_secs(1))); assert!(restart_allowed(&mut t,now+Duration::from_secs(2))); assert!(!restart_allowed(&mut t,now+Duration::from_secs(3))); assert!(restart_allowed(&mut t,now+Duration::from_secs(62))); } #[test] fn frame_reader_is_bounded() { let mut r=BufReader::new(&b"{}\n"[..]); assert_eq!(read_frame(&mut r).unwrap(),"{}\n"); let b=vec![b'x';MAX_FRAME+1]; assert!(read_frame(&mut BufReader::new(b.as_slice())).is_err()); } }
