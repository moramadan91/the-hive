#[cfg(unix)]
mod platform {
    use std::{os::fd::AsRawFd, os::unix::net::UnixStream, time::Duration};
    pub type Conn = UnixStream;
    pub fn connect() -> Result<Conn, String> { connect_timeout(Duration::from_secs(5)) }
    pub fn connect_timeout(timeout: Duration) -> Result<Conn, String> {
        let stream = UnixStream::connect(crate::socket_path()).map_err(|e| format!("Cannot connect to the Hive runner: {e}"))?;
        let (mut uid, mut gid) = (0, 0);
        if unsafe { libc::getpeereid(stream.as_raw_fd(), &mut uid, &mut gid) } != 0 || uid != unsafe { libc::geteuid() } { return Err("Runner socket peer has a different user".into()); }
        stream.set_read_timeout(Some(timeout)).map_err(|e| e.to_string())?;
        stream.set_write_timeout(Some(timeout)).map_err(|e| e.to_string())?;
        Ok(stream)
    }
    pub fn reachable() -> bool { UnixStream::connect(crate::socket_path()).is_ok() }
}
#[cfg(windows)]
mod platform {
    use std::{fs::{File, OpenOptions}, os::windows::fs::OpenOptionsExt, path::PathBuf, thread, time::{Duration, Instant}};
    use windows_sys::Win32::{Foundation::{HANDLE}, Security::{EqualSid, GetTokenInformation, TokenUser, TOKEN_QUERY, TOKEN_USER}, Storage::FileSystem::{SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT}, System::{Pipes::GetNamedPipeServerProcessId, Threading::{GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION}}};
    use std::os::windows::io::{FromRawHandle, OwnedHandle};
    pub type Conn = File;
    fn pipe_path() -> PathBuf { let user = std::env::var("USERNAME").unwrap_or_else(|_| "user".into()); PathBuf::from(format!(r"\\.\pipe\the-hive-runner-{user}")) }
    fn token_for(handle: HANDLE) -> Result<Vec<usize>, String> {
        let mut needed = 0u32;
        unsafe { GetTokenInformation(handle, TokenUser, std::ptr::null_mut(), 0, &mut needed); }
        if needed == 0 { return Err("GetTokenInformation size failed".into()); }
        let words = (needed as usize + std::mem::size_of::<usize>() - 1) / std::mem::size_of::<usize>();
        let mut buffer = vec![0usize; words];
        if unsafe { GetTokenInformation(handle, TokenUser, buffer.as_mut_ptr().cast(), needed, &mut needed) } == 0 { return Err("GetTokenInformation(TokenUser) failed".into()); }
        Ok(buffer)
    }
    fn verify(file: &File) -> Result<(), String> {
        let mut pid = 0u32;
        if unsafe { GetNamedPipeServerProcessId(std::os::windows::io::AsRawHandle::as_raw_handle(file) as HANDLE, &mut pid) } == 0 { return Err("GetNamedPipeServerProcessId failed".into()); }
        let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if process.is_null() { return Err("OpenProcess failed".into()); }
        let _process = unsafe { OwnedHandle::from_raw_handle(process as _) };
        let mut server_token = std::ptr::null_mut();
        if unsafe { OpenProcessToken(process, TOKEN_QUERY, &mut server_token) } == 0 { return Err("OpenProcessToken(server) failed".into()); }
        let _server_token = unsafe { OwnedHandle::from_raw_handle(server_token as _) };
        let current = unsafe { GetCurrentProcess() };
        let mut current_token = std::ptr::null_mut();
        if unsafe { OpenProcessToken(current, TOKEN_QUERY, &mut current_token) } == 0 { return Err("OpenProcessToken(current) failed".into()); }
        let _current_token = unsafe { OwnedHandle::from_raw_handle(current_token as _) };
        let a = token_for(server_token)?; let b = token_for(current_token)?;
        let sid_a = unsafe { (*(a.as_ptr() as *const TOKEN_USER)).User.Sid }; let sid_b = unsafe { (*(b.as_ptr() as *const TOKEN_USER)).User.Sid };
        if unsafe { EqualSid(sid_a, sid_b) } == 0 { return Err("Runner pipe server has a different user".into()); }
        Ok(())
    }
    pub fn connect() -> Result<Conn, String> { connect_timeout(Duration::from_secs(5)) }
    pub fn connect_timeout(timeout: Duration) -> Result<Conn, String> {
        let until = Instant::now() + Duration::from_secs(2);
        loop {
            match OpenOptions::new().read(true).write(true).security_qos_flags(SECURITY_IDENTIFICATION | SECURITY_SQOS_PRESENT).open(pipe_path()) {
                Ok(file) => { verify(&file)?; let _ = timeout; return Ok(file); }
                Err(e) if e.raw_os_error() == Some(231) && Instant::now() < until => thread::sleep(Duration::from_millis(50)),
                Err(e) => return Err(format!("Cannot connect to the Hive runner: {e}")),
            }
        }
    }
    pub fn reachable() -> bool { connect().is_ok() }
}
pub use platform::{connect, connect_timeout, reachable, Conn};
