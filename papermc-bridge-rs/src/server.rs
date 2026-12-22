//! HTTP 브리지 서버 (0.0.0.0:8765) — mobile_bridge.py v12.2 의 Handler 와 같은 동작.

use std::fs;
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, Shutdown, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::path::PathBuf;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use socket2::{Domain, Protocol, Socket, Type};

use crate::backup;
use crate::netinfo;
use crate::protocol::{self, AuthState, RequestHead, Route, JAVA_PORT, BEDROCK_PORT, LOG_TAIL_LINES, RAKNET_MAGIC};
use crate::sysutil;

pub const APP_HTML_FILE: &str = "mobile_app.html";
const MAX_HEAD_BYTES: usize = 16 * 1024;
const MAX_DRAIN_BYTES: u64 = 64 * 1024;

/// 요청 처리에 필요한 값들. 스레드 사이에서 `Arc` 로 공유합니다.
pub struct BridgeContext {
    /// `mobile_app.html`, `manifest.json`, 아이콘 등 정적 파일이 있는 폴더 (실행 파일 위치).
    pub base_dir: PathBuf,
    /// `logs/latest.log`, `world/` 가 있는 서버 폴더.
    pub server_dir: PathBuf,
    /// 백업 zip 을 저장하는 폴더 (`backups/`).
    pub backup_dir: PathBuf,
    /// `mobile_config.json` 에 저장된 6자리 PIN.
    pub pin: String,
    /// X-PIN 인증 실패 횟수/지연 상태.
    pub auth: AuthState,
}

impl BridgeContext {
    pub fn new(base_dir: PathBuf, server_dir: PathBuf, backup_dir: PathBuf, pin: String) -> Self {
        Self {
            base_dir,
            server_dir,
            backup_dir,
            pin,
            auth: AuthState::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Response {
    pub status: u16,
    pub content_type: String,
    pub body: Vec<u8>,
}

impl Response {
    pub fn json(status: u16, body: String) -> Self {
        Self {
            status,
            content_type: "application/json; charset=utf-8".to_string(),
            body: body.into_bytes(),
        }
    }

    pub fn text(status: u16, content_type: &str, body: &str) -> Self {
        Self {
            status,
            content_type: content_type.to_string(),
            body: body.as_bytes().to_vec(),
        }
    }
}

fn reason_phrase(status: u16) -> &'static str {
    match status {
        200 => "OK",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        405 => "Method Not Allowed",
        500 => "Internal Server Error",
        _ => "OK",
    }
}

/// mobile_app.html 이 없을 때 브라우저에 보여 줄 안내 페이지.
pub const GUIDE_HTML: &str = r#"<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PaperMC 모바일 브리지 (Rust)</title>
<style>
  body { font-family: system-ui, -apple-system, "Malgun Gothic", sans-serif; background:#101418; color:#e6e6e6; margin:0; padding:24px; line-height:1.6; }
  .card { max-width: 640px; margin: 0 auto; background:#1b2229; border:1px solid #2c3640; border-radius:14px; padding:22px 24px; }
  h1 { font-size: 20px; margin: 0 0 12px; color:#8fd3ff; }
  code { background:#0d1115; padding:2px 6px; border-radius:6px; color:#ffd479; word-break: break-all; }
  li { margin: 6px 0; }
  .ok { color:#7ee787; }
  .dim { color:#9aa7b4; font-size: 14px; }
</style>
</head>
<body>
<div class="card">
  <h1>🦀 PaperMC 모바일 브리지 (Rust) — 실행 중</h1>
  <p class="ok">브리지 서버가 정상적으로 동작하고 있습니다.</p>
  <p>같은 폴더에 <code>mobile_app.html</code> 파일이 없어서 웹 화면을 대신 보여 드립니다.</p>
  <ul>
    <li><code>mobile_app.html</code> (그리고 <code>manifest.json</code>, <code>icon-192.png</code>, <code>icon-512.png</code>) 파일을 이 실행 파일(<code>papermc-bridge</code>)이 있는 폴더에 복사한 뒤 새로고침하세요. 기존 PaperMC PC 폴더에 실행 파일만 복사해 넣으면 바로 사용할 수 있습니다.</li>
    <li>휴대폰 앱(<b>PaperMC_Remote</b>)은 이 화면 없이도 <b>'PC 자동 찾기'</b> 또는 콘솔에 표시된 <code>mcremote://connect?...</code> 주소로 바로 연결할 수 있습니다.</li>
    <li>상태 API: <code>GET /api/status</code> · 백업 API: <code>POST /api/backup</code> (둘 다 <code>X-PIN</code> 헤더 필요)</li>
  </ul>
  <p class="dim">이 안내는 <code>mobile_app.html</code> 이 생기면 자동으로 사라집니다.</p>
</div>
</body>
</html>
"#;

/// HTTP 리스너를 `0.0.0.0:<port>` 에 엽니다.
///
/// Windows 에서는 SO_REUSEADDR 를 켜면 이미 사용 중인 포트에도 bind 가 성공해 중복 실행을
/// 막지 못하므로 끕니다(mobile_bridge.py v12.2 의 `allow_reuse_address = (os.name != "nt")` 와 동일).
pub fn bind_listener(port: u16) -> io::Result<TcpListener> {
    let socket = Socket::new(Domain::IPV4, Type::STREAM, Some(Protocol::TCP))?;
    #[cfg(not(windows))]
    socket.set_reuse_address(true)?;
    #[cfg(windows)]
    socket.set_reuse_address(false)?;
    let addr: SocketAddr = SocketAddr::from((Ipv4Addr::UNSPECIFIED, port));
    socket.bind(&addr.into())?;
    socket.listen(128)?;
    Ok(socket.into())
}

/// 리스너에 들어오는 연결을 스레드마다 하나씩 처리합니다(무한 루프, Ctrl+C 로 종료).
pub fn serve(listener: TcpListener, ctx: Arc<BridgeContext>) -> io::Result<()> {
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let ctx = Arc::clone(&ctx);
                let spawned = thread::Builder::new()
                    .name("mcremote-http".to_string())
                    .spawn(move || {
                        if let Err(e) = handle_connection(stream, &ctx) {
                            eprintln!("[경고] HTTP 응답을 보내지 못했습니다: {e}");
                        }
                    });
                if let Err(e) = spawned {
                    eprintln!("[경고] 연결 처리 스레드를 만들지 못했습니다: {e}");
                }
            }
            Err(e) => {
                if e.kind() == io::ErrorKind::Interrupted {
                    continue;
                }
                eprintln!("[경고] HTTP 연결 수락 오류: {e}");
                thread::sleep(Duration::from_millis(50));
            }
        }
    }
    Ok(())
}

/// TCP 연결 하나를 읽고 응답한 뒤 닫습니다(HTTP/1.x, Connection: close).
pub fn handle_connection(mut stream: TcpStream, ctx: &BridgeContext) -> io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let (raw_head, leftover) = match read_request_head(&mut stream)? {
        Some(v) => v,
        None => return Ok(()), // 빈 연결
    };
    let head = match RequestHead::parse(&raw_head) {
        Some(h) => h,
        None => {
            let resp = Response::text(400, "text/plain; charset=utf-8", "400 Bad Request");
            return write_response(&mut stream, &resp);
        }
    };
    drain_body(&mut stream, &head, leftover);
    let resp = build_response(&head, ctx);
    write_response(&mut stream, &resp)
}

/// 헤더 블록 끝(`\r\n\r\n` 또는 `\n\n`) 위치와 구분자 길이.
fn find_header_end(buf: &[u8]) -> Option<(usize, usize)> {
    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
        return Some((pos, 4));
    }
    if let Some(pos) = buf.windows(2).position(|w| w == b"\n\n") {
        return Some((pos, 2));
    }
    None
}

/// 요청 머리를 읽어 `(머리 문자열, 머리 뒤에 함께 읽혀 버린 본문 바이트 수)` 를 돌려줍니다.
fn read_request_head(stream: &mut TcpStream) -> io::Result<Option<(String, usize)>> {
    let mut buf: Vec<u8> = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    loop {
        let n = match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => n,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        buf.extend_from_slice(&chunk[..n]);
        if let Some((pos, sep_len)) = find_header_end(&buf) {
            let head = String::from_utf8_lossy(&buf[..pos]).into_owned();
            let leftover = buf.len() - (pos + sep_len);
            return Ok(Some((head, leftover)));
        }
        if buf.len() > MAX_HEAD_BYTES {
            return Ok(None);
        }
    }
    if buf.is_empty() {
        return Ok(None);
    }
    // 헤더 구분자 없이 연결이 끝난 경우(비정상 요청)
    Ok(Some((String::from_utf8_lossy(&buf).into_owned(), 0)))
}

/// POST 본문(Content-Length)을 최대 64KB 까지만 읽어 버립니다. 응답 후 연결을 닫을 때 RST 를 피하기 위함.
fn drain_body(stream: &mut TcpStream, head: &RequestHead, already_read: usize) {
    let len = match head
        .header("content-length")
        .and_then(|v| v.trim().parse::<u64>().ok())
    {
        Some(l) => l,
        None => return,
    };
    let mut remaining = len.saturating_sub(already_read as u64).min(MAX_DRAIN_BYTES);
    if remaining == 0 {
        return;
    }
    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
    let mut buf = [0u8; 4096];
    while remaining > 0 {
        let want = remaining.min(buf.len() as u64) as usize;
        match stream.read(&mut buf[..want]) {
            Ok(0) => break,
            Ok(n) => remaining -= n as u64,
            Err(_) => break,
        }
    }
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
}

fn write_response(stream: &mut TcpStream, resp: &Response) -> io::Result<()> {
    let head = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\nServer: papermc-bridge-rust/{}\r\n\r\n",
        resp.status,
        reason_phrase(resp.status),
        resp.content_type,
        resp.body.len(),
        env!("CARGO_PKG_VERSION"),
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(&resp.body)?;
    stream.flush()?;
    let _ = stream.shutdown(Shutdown::Both);
    Ok(())
}

fn unauthorized() -> Response {
    Response::json(401, json!({ "error": "unauthorized" }).to_string())
}

fn serve_base_file(ctx: &BridgeContext, filename: &str, content_type: &str, guide_if_missing: bool) -> Response {
    let path = ctx.base_dir.join(filename);
    match fs::read(&path) {
        Ok(body) => Response {
            status: 200,
            content_type: content_type.to_string(),
            body,
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            if guide_if_missing {
                Response::text(200, content_type, GUIDE_HTML)
            } else {
                Response::text(404, "text/plain; charset=utf-8", "404 Not Found")
            }
        }
        Err(e) => {
            eprintln!("[오류] {filename} 파일을 읽지 못했습니다: {e}");
            Response::text(500, "text/plain; charset=utf-8", "500 Internal Server Error")
        }
    }
}

/// 메서드/경로에 맞는 응답을 만듭니다(mobile_bridge.py 의 do_GET/do_POST 와 같은 분기).
pub fn build_response(head: &RequestHead, ctx: &BridgeContext) -> Response {
    match protocol::route(&head.method, &head.target) {
        Route::AppHtml => serve_base_file(ctx, APP_HTML_FILE, "text/html; charset=utf-8", true),
        Route::ManifestJson => serve_base_file(ctx, "manifest.json", "application/json; charset=utf-8", false),
        Route::Icon192 | Route::Favicon => serve_base_file(ctx, "icon-192.png", "image/png", false),
        Route::Icon512 => serve_base_file(ctx, "icon-512.png", "image/png", false),
        Route::ApiStatus => {
            if !ctx.auth.check(&ctx.pin, head.header("x-pin")) {
                return unauthorized();
            }
            Response::json(200, status_json(ctx))
        }
        Route::ApiBackup => {
            if !ctx.auth.check(&ctx.pin, head.header("x-pin")) {
                return unauthorized();
            }
            let message = backup::create_backup(&ctx.server_dir, &ctx.backup_dir);
            Response::json(200, json!({ "message": message }).to_string())
        }
        Route::NotFound => Response::text(404, "text/plain; charset=utf-8", "404 Not Found"),
    }
}

/// `/api/status` 응답 JSON — 정확히 6개 필드, mobile_bridge.py 와 같은 순서.
pub fn status_json(ctx: &BridgeContext) -> String {
    let mut map = serde_json::Map::new();
    map.insert(
        "java_open".to_string(),
        Value::Bool(is_tcp_port_open("127.0.0.1", JAVA_PORT, Duration::from_millis(400))),
    );
    map.insert(
        "bedrock_open".to_string(),
        Value::Bool(check_bedrock_raknet("127.0.0.1", BEDROCK_PORT, Duration::from_millis(600))),
    );
    map.insert("ram_text".to_string(), Value::String(sysutil::ram_text()));
    map.insert(
        "backups".to_string(),
        Value::Number(serde_json::Number::from(backup::count_backups(&ctx.backup_dir) as u64)),
    );
    map.insert("local_ip".to_string(), Value::String(netinfo::get_local_ip()));
    map.insert(
        "log_tail".to_string(),
        Value::String(sysutil::log_tail(&ctx.server_dir, LOG_TAIL_LINES)),
    );
    Value::Object(map).to_string()
}

/// Java 서버(25565) 생존 확인: 127.0.0.1:<port> 에 TCP 연결 (timeout 0.4초).
pub fn is_tcp_port_open(host: &str, port: u16, timeout: Duration) -> bool {
    match netinfo::socket_addr_v4(host, port) {
        Some(addr) => TcpStream::connect_timeout(&addr, timeout).is_ok(),
        None => false,
    }
}

/// Bedrock 서버(19132) 생존 확인: RakNet Unconnected Ping(0x01) → Unconnected Pong(0x1c).
pub fn check_bedrock_raknet(host: &str, port: u16, timeout: Duration) -> bool {
    match netinfo::socket_addr_v4(host, port) {
        Some(addr) => check_bedrock_raknet_at(addr, timeout),
        None => false,
    }
}

/// RakNet Ping 패킷을 만들어 보내고 Pong 응답(0x1c + RakNet Magic)을 확인합니다.
pub fn check_bedrock_raknet_at(addr: SocketAddr, timeout: Duration) -> bool {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let guid = (sysutil::random_u64() % ((1u64 << 62) - 1) + 1) as i64;

    let mut ping = Vec::with_capacity(33);
    ping.push(0x01); // Unconnected Ping
    ping.extend_from_slice(&now_ms.to_be_bytes());
    ping.extend_from_slice(&RAKNET_MAGIC);
    ping.extend_from_slice(&guid.to_be_bytes());

    let socket = match UdpSocket::bind("0.0.0.0:0") {
        Ok(s) => s,
        Err(_) => return false,
    };
    if socket.set_read_timeout(Some(timeout)).is_err() {
        return false;
    }
    if socket.send_to(&ping, addr).is_err() {
        return false;
    }
    let mut buf = [0u8; 2048];
    match socket.recv_from(&mut buf) {
        Ok((n, _)) => is_raknet_pong(&buf[..n]),
        Err(_) => false, // 포트가 닫혀 있으면 응답이 없거나 오류 — 서버 없음
    }
}

/// Unconnected Pong 판정: 길이 35 이상, 패킷 ID 0x1C, 17..33 바이트가 RakNet Magic.
pub fn is_raknet_pong(data: &[u8]) -> bool {
    data.len() >= 35 && data[0] == 0x1C && data[17..33] == RAKNET_MAGIC
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn raknet_pong_validation_matches_python_rule() {
        let mut pong = vec![0u8; 40];
        pong[0] = 0x1C;
        pong[17..33].copy_from_slice(&RAKNET_MAGIC);
        assert!(is_raknet_pong(&pong));

        // 정확히 35바이트도 허용
        let mut min_len = vec![0u8; 35];
        min_len[0] = 0x1C;
        min_len[17..33].copy_from_slice(&RAKNET_MAGIC);
        assert!(is_raknet_pong(&min_len));

        // 34바이트는 거부
        assert!(!is_raknet_pong(&min_len[..34]));
        // 패킷 ID 다름
        let mut wrong_id = pong.clone();
        wrong_id[0] = 0x00;
        assert!(!is_raknet_pong(&wrong_id));
        // Magic 다름
        let mut wrong_magic = pong.clone();
        wrong_magic[17] = 0x99;
        assert!(!is_raknet_pong(&wrong_magic));
        assert!(!is_raknet_pong(&[]));
    }

    #[test]
    fn bedrock_raknet_check_talks_to_fake_pong_server() {
        let fake = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let addr = fake.local_addr().unwrap();
        fake.set_read_timeout(Some(Duration::from_secs(2))).unwrap();

        let responder = thread::spawn(move || {
            let mut buf = [0u8; 256];
            let (n, from) = fake.recv_from(&mut buf).unwrap();
            // Ping 패킷 구조 확인: 0x01 + timestamp(8) + magic(16) + guid(8) = 33바이트
            assert_eq!(n, 33);
            assert_eq!(buf[0], 0x01);
            assert_eq!(&buf[9..25], &RAKNET_MAGIC);
            // Unconnected Pong 응답
            let mut pong = vec![0u8; 60];
            pong[0] = 0x1C;
            pong[17..33].copy_from_slice(&RAKNET_MAGIC);
            fake.send_to(&pong, from).unwrap();
        });

        assert!(check_bedrock_raknet_at(addr, Duration::from_millis(800)));
        responder.join().unwrap();
    }

    #[test]
    fn bedrock_raknet_check_false_when_nothing_listening() {
        // 소켓을 잠깐 열었다가 닫아 비어 있는 포트를 확보
        let probe = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let addr = probe.local_addr().unwrap();
        drop(probe);
        // 응답이 없거나(timeout) OS 가 곧바로 오류를 돌려주면 false
        assert!(!check_bedrock_raknet_at(addr, Duration::from_millis(150)));
    }

    #[test]
    fn bedrock_raknet_check_rejects_wrong_reply() {
        let fake = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let addr = fake.local_addr().unwrap();
        fake.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        let responder = thread::spawn(move || {
            let mut buf = [0u8; 256];
            let (_n, from) = fake.recv_from(&mut buf).unwrap();
            fake.send_to(b"NOT-A-PONG-PACKET", from).unwrap();
        });
        assert!(!check_bedrock_raknet_at(addr, Duration::from_millis(300)));
        responder.join().unwrap();
    }

    #[test]
    fn tcp_port_check_detects_listener_and_closed_port() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let open_port = listener.local_addr().unwrap().port();
        assert!(is_tcp_port_open("127.0.0.1", open_port, Duration::from_millis(500)));

        let closed = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let closed_port = closed.local_addr().unwrap().port();
        drop(closed);
        assert!(!is_tcp_port_open("127.0.0.1", closed_port, Duration::from_millis(300)));
        assert!(!is_tcp_port_open("not-an-ip", 25565, Duration::from_millis(100)));
    }

    #[test]
    fn find_header_end_handles_crlf_and_lf() {
        assert_eq!(find_header_end(b"GET / HTTP/1.1\r\nA: b\r\n\r\nBODY"), Some((20, 4)));
        assert_eq!(find_header_end(b"GET / HTTP/1.0\nA: b\n\nBODY"), Some((19, 2)));
        assert_eq!(find_header_end(b"GET / HTTP/1.1\r\nA: b\r\n"), None);
        assert_eq!(find_header_end(b""), None);
    }

    #[test]
    fn status_json_has_exact_six_fields_in_python_order() {
        let root = std::env::temp_dir().join(format!("papermc-bridge-status-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("server").join("logs")).unwrap();
        fs::write(root.join("server").join("logs").join("latest.log"), "hello-log\n").unwrap();
        let ctx = BridgeContext::new(root.clone(), root.join("server"), root.join("backups"), "123456".into());

        let raw = status_json(&ctx);
        let value: Value = serde_json::from_str(&raw).unwrap();
        let obj = value.as_object().unwrap();
        assert_eq!(obj.len(), 6);
        let keys: Vec<&str> = obj.keys().map(|k| k.as_str()).collect();
        assert_eq!(
            keys,
            vec!["java_open", "bedrock_open", "ram_text", "backups", "local_ip", "log_tail"]
        );
        assert!(obj["java_open"].is_boolean());
        assert!(obj["bedrock_open"].is_boolean());
        assert!(obj["ram_text"].is_string());
        assert!(obj["backups"].is_u64());
        assert!(obj["local_ip"].is_string());
        assert_eq!(obj["log_tail"], "hello-log");

        let _ = fs::remove_dir_all(&root);
    }
}
