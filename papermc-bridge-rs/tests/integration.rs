//! 실제 TCP/UDP 소켓을 열어 HTTP 브리지와 UDP 자동 탐색을 끝까지 검증하는 통합 테스트.

use std::fs;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpStream, UdpSocket};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use papermc_bridge::discovery::DiscoveryHandle;
use papermc_bridge::discovery;
use papermc_bridge::protocol::AuthState;
use papermc_bridge::server::{self, BridgeContext};

static COUNTER: AtomicU32 = AtomicU32::new(0);
const PIN: &str = "482910";

struct TestServer {
    root: PathBuf,
    base_dir: PathBuf,
    server_dir: PathBuf,
    backup_dir: PathBuf,
    port: u16,
}

impl Drop for TestServer {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn make_temp_root(tag: &str) -> PathBuf {
    let n = COUNTER.fetch_add(1, Ordering::SeqCst);
    let root = std::env::temp_dir().join(format!(
        "papermc-bridge-it-{}-{}-{}",
        std::process::id(),
        tag,
        n
    ));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
}

/// 임시 폴더에 서버 구조를 만들고 127.0.0.1 임의 포트로 실제 HTTP 서버를 띄웁니다.
fn start_server(tag: &str, with_app_html: bool, fail_delay: Duration) -> TestServer {
    let root = make_temp_root(tag);
    let base_dir = root.join("base");
    let server_dir = root.join("server");
    let backup_dir = root.join("backups");
    fs::create_dir_all(&base_dir).unwrap();
    fs::create_dir_all(&server_dir.join("logs")).unwrap();
    fs::create_dir_all(&server_dir.join("world").join("region")).unwrap();

    if with_app_html {
        fs::write(base_dir.join("mobile_app.html"), "<html><body>MC APP</body></html>").unwrap();
        fs::write(base_dir.join("manifest.json"), "{\"name\":\"MC Remote\"}").unwrap();
        fs::write(base_dir.join("icon-192.png"), [0x89u8, b'P', b'N', b'G', 192]).unwrap();
        fs::write(base_dir.join("icon-512.png"), [0x89u8, b'P', b'N', b'G', 5, 12]).unwrap();
    }

    let log: String = (1..=50).map(|i| format!("[{i:03}] server log line\n")).collect();
    fs::write(server_dir.join("logs").join("latest.log"), log).unwrap();
    fs::write(server_dir.join("world").join("level.dat"), b"LEVEL").unwrap();
    fs::write(server_dir.join("world").join("region").join("r.0.0.mca"), b"REGION").unwrap();

    let ctx = Arc::new(BridgeContext {
        base_dir: base_dir.clone(),
        server_dir: server_dir.clone(),
        backup_dir: backup_dir.clone(),
        pin: PIN.to_string(),
        auth: AuthState::with_delay(5, fail_delay),
    });

    let listener = server::bind_listener(0).expect("HTTP 리스너 열기");
    let port = listener.local_addr().unwrap().port();
    let serve_ctx = Arc::clone(&ctx);
    thread::Builder::new()
        .name("test-http".to_string())
        .spawn(move || {
            let _ = server::serve(listener, serve_ctx);
        })
        .unwrap();

    TestServer {
        root,
        base_dir,
        server_dir,
        backup_dir,
        port,
    }
}

struct HttpResult {
    status: u16,
    content_type: String,
    body: String,
}

fn http(port: u16, method: &str, path: &str, headers: &[(&str, &str)]) -> HttpResult {
    let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(15))).unwrap();
    let mut req = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nAccept: application/json\r\n"
    );
    for (k, v) in headers {
        req.push_str(&format!("{k}: {v}\r\n"));
    }
    if method == "POST" {
        req.push_str("Content-Length: 0\r\n");
    }
    req.push_str("\r\n");
    stream.write_all(req.as_bytes()).unwrap();
    let mut raw = Vec::new();
    stream.read_to_end(&mut raw).unwrap();
    let text = String::from_utf8_lossy(&raw).into_owned();
    let (head, body) = text.split_once("\r\n\r\n").expect("응답 헤더 구분자");
    let status: u16 = head
        .lines()
        .next()
        .unwrap()
        .split_whitespace()
        .nth(1)
        .unwrap()
        .parse()
        .unwrap();
    let mut content_type = String::new();
    for line in head.lines().skip(1) {
        if let Some((k, v)) = line.split_once(':') {
            if k.eq_ignore_ascii_case("content-type") {
                content_type = v.trim().to_string();
            }
        }
    }
    HttpResult {
        status,
        content_type,
        body: body.to_string(),
    }
}

#[test]
fn root_serves_mobile_app_and_static_assets() {
    let srv = start_server("static", true, Duration::from_millis(5));

    for path in ["/", "/index.html", "/mobile_app.html", "/?pin=123456"] {
        let r = http(srv.port, "GET", path, &[]);
        assert_eq!(r.status, 200, "path = {path}");
        assert_eq!(r.content_type, "text/html; charset=utf-8");
        assert_eq!(r.body, "<html><body>MC APP</body></html>");
    }

    let manifest = http(srv.port, "GET", "/manifest.json", &[]);
    assert_eq!(manifest.status, 200);
    assert_eq!(manifest.content_type, "application/json; charset=utf-8");
    assert!(manifest.body.contains("MC Remote"));

    let icon192 = http(srv.port, "GET", "/icon-192.png", &[]);
    assert_eq!(icon192.status, 200);
    assert_eq!(icon192.content_type, "image/png");
    let favicon = http(srv.port, "GET", "/favicon.ico", &[]);
    assert_eq!(favicon.status, 200, "favicon.ico 는 icon-192.png 로 응답");
    assert_eq!(favicon.body, icon192.body);

    let icon512 = http(srv.port, "GET", "/icon-512.png", &[]);
    assert_eq!(icon512.status, 200);

    let missing = http(srv.port, "GET", "/does-not-exist", &[]);
    assert_eq!(missing.status, 404);
}

#[test]
fn root_without_mobile_app_html_shows_guide_page() {
    let srv = start_server("guide", false, Duration::from_millis(5));
    let r = http(srv.port, "GET", "/", &[]);
    assert_eq!(r.status, 200);
    assert_eq!(r.content_type, "text/html; charset=utf-8");
    assert!(r.body.contains("mobile_app.html"), "안내 HTML 에 파일 이름이 있어야 함");
    assert!(r.body.contains("mcremote://connect"), "안내 HTML 에 딥링크 안내");
    // 모바일앱과 무관한 정적 파일은 그대로 404
    let manifest = http(srv.port, "GET", "/manifest.json", &[]);
    assert_eq!(manifest.status, 404);
}

#[test]
fn status_requires_pin_and_accepts_case_insensitive_header() {
    let srv = start_server("auth", true, Duration::from_millis(5));

    // 헤더 없음 → 401 + {"error":"unauthorized"}
    let no_pin = http(srv.port, "GET", "/api/status", &[]);
    assert_eq!(no_pin.status, 401);
    assert_eq!(no_pin.content_type, "application/json; charset=utf-8");
    let body: serde_json::Value = serde_json::from_str(&no_pin.body).unwrap();
    assert_eq!(body["error"], "unauthorized");

    // 틀린 PIN → 401
    let wrong = http(srv.port, "GET", "/api/status", &[("X-PIN", "000000")]);
    assert_eq!(wrong.status, 401);

    // 대소문자 다른 헤더 이름 모두 인증 성공
    let upper = http(srv.port, "GET", "/api/status", &[("X-PIN", PIN)]);
    assert_eq!(upper.status, 200);
    let lower = http(srv.port, "GET", "/api/status", &[("x-pin", PIN)]);
    assert_eq!(lower.status, 200);
    let mixed = http(srv.port, "GET", "/api/status", &[("X-Pin", PIN)]);
    assert_eq!(mixed.status, 200);

    // 백업 API 도 같은 인증 규칙
    let backup_no_pin = http(srv.port, "POST", "/api/backup", &[]);
    assert_eq!(backup_no_pin.status, 401);
    let backup_wrong = http(srv.port, "POST", "/api/backup", &[("X-PIN", "111111")]);
    assert_eq!(backup_wrong.status, 401);
    assert!(!srv.backup_dir.exists() || fs::read_dir(&srv.backup_dir).unwrap().count() == 0, "인증 실패 시 백업이 만들어지면 안 됨");

    // 메서드가 다르면 404 (Python 과 동일)
    let get_backup = http(srv.port, "GET", "/api/backup", &[("X-PIN", PIN)]);
    assert_eq!(get_backup.status, 404);
    let post_status = http(srv.port, "POST", "/api/status", &[("X-PIN", PIN)]);
    assert_eq!(post_status.status, 404);
}

#[test]
fn status_json_has_exact_six_fields_and_types() {
    let srv = start_server("status", true, Duration::from_millis(5));
    let r = http(srv.port, "GET", "/api/status", &[("X-PIN", PIN)]);
    assert_eq!(r.status, 200);
    assert_eq!(r.content_type, "application/json; charset=utf-8");

    let value: serde_json::Value = serde_json::from_str(&r.body).expect("JSON 응답");
    let obj = value.as_object().expect("JSON 객체");
    assert_eq!(obj.len(), 6, "정확히 6개 필드: {r:?}", r = r.body);
    let keys: Vec<&str> = obj.keys().map(|k| k.as_str()).collect();
    assert_eq!(
        keys,
        vec!["java_open", "bedrock_open", "ram_text", "backups", "local_ip", "log_tail"]
    );
    assert!(obj["java_open"].is_boolean());
    assert!(obj["bedrock_open"].is_boolean());
    assert!(obj["ram_text"].is_string());
    assert!(!obj["ram_text"].as_str().unwrap().is_empty());
    assert!(obj["backups"].is_u64());
    assert!(obj["local_ip"].is_string());
    assert!(!obj["local_ip"].as_str().unwrap().is_empty());
    let log_tail = obj["log_tail"].as_str().unwrap();
    assert!(log_tail.contains("[050] server log line"), "마지막 줄 포함");
    assert!(log_tail.contains("[011] server log line"), "40줄 전 줄 포함");
    assert!(!log_tail.contains("[010] server log line"), "41번째 줄은 잘림");
    assert_eq!(log_tail.lines().count(), 40);
}

#[test]
fn backup_endpoint_creates_zip_and_reports_message() {
    let srv = start_server("backup", true, Duration::from_millis(5));
    let r = http(srv.port, "POST", "/api/backup", &[("X-PIN", PIN)]);
    assert_eq!(r.status, 200);
    assert_eq!(r.content_type, "application/json; charset=utf-8");
    let value: serde_json::Value = serde_json::from_str(&r.body).unwrap();
    let msg = value["message"].as_str().unwrap();
    assert!(msg.starts_with("백업 완료: world_mobile_"), "msg = {msg}");

    let names: Vec<String> = fs::read_dir(&srv.backup_dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(names.len(), 1, "names = {names:?}");
    assert!(names[0].ends_with(".zip"));
    assert!(msg.contains(&names[0]));
    let zip_path = srv.backup_dir.join(&names[0]);

    let mut archive = zip::ZipArchive::new(fs::File::open(&zip_path).unwrap()).unwrap();
    let mut entry_names = Vec::new();
    for i in 0..archive.len() {
        entry_names.push(archive.by_index(i).unwrap().name().unwrap().to_string());
    }
    entry_names.sort();
    assert_eq!(
        entry_names,
        vec![
            "world/level.dat".to_string(),
            "world/region/r.0.0.mca".to_string()
        ]
    );

    // 상태의 backups 개수에 새 백업이 반영됨
    let status = http(srv.port, "GET", "/api/status", &[("X-PIN", PIN)]);
    let obj: serde_json::Value = serde_json::from_str(&status.body).unwrap();
    assert_eq!(obj["backups"], 1);

    // srv 경로 필드가 실제로 쓰였는지 확인
    assert!(srv.base_dir.join("mobile_app.html").exists());
    assert!(srv.server_dir.join("world").exists());
    assert_eq!(srv.root.join("backups"), srv.backup_dir);
}

#[test]
fn fifth_consecutive_wrong_pin_is_delayed_and_success_resets() {
    let srv = start_server("delay", true, Duration::from_millis(400));

    for attempt in 1..=4 {
        let start = Instant::now();
        let r = http(srv.port, "POST", "/api/backup", &[("X-PIN", "000000")]);
        assert_eq!(r.status, 401);
        assert!(
            start.elapsed() < Duration::from_millis(300),
            "{attempt}번째 실패는 즉시 응답해야 함: {:?}",
            start.elapsed()
        );
    }
    let start = Instant::now();
    let r = http(srv.port, "POST", "/api/backup", &[("X-PIN", "000000")]);
    assert_eq!(r.status, 401);
    assert!(
        start.elapsed() >= Duration::from_millis(350),
        "5번째 연속 실패는 지연되어야 함: {:?}",
        start.elapsed()
    );

    // 올바른 PIN 으로 성공하면 실패 횟수 초기화 → 다음 실패는 즉시
    let ok = http(srv.port, "POST", "/api/backup", &[("X-PIN", PIN)]);
    assert_eq!(ok.status, 200);
    let start = Instant::now();
    let r = http(srv.port, "POST", "/api/backup", &[("X-PIN", "000000")]);
    assert_eq!(r.status, 401);
    assert!(start.elapsed() < Duration::from_millis(300), "성공 후 실패는 지연 없음: {:?}", start.elapsed());
}

#[test]
fn udp_discovery_handle_answers_broadcast_request() {
    // 비어 있는 UDP 포트를 고른 뒤 그 포트로 DiscoveryHandle 시작
    let probe = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
    let discovery_port = probe.local_addr().unwrap().port();
    drop(probe);

    let mut handle = DiscoveryHandle::start(8765, "TEST-PC", discovery_port).expect("UDP 자동 탐색 시작");

    let client = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    client.set_read_timeout(Some(Duration::from_millis(1500))).unwrap();
    let mut buf = [0u8; 256];

    // 엉뚱한 패킷에는 응답 없음
    client.send_to(b"PING", (Ipv4Addr::LOCALHOST, discovery_port)).unwrap();
    assert!(client.recv_from(&mut buf).is_err());

    // 정상 탐색 요청 → MCREMOTE_HERE|port=8765|name=TEST-PC
    client.send_to(b"MCREMOTE_DISCOVER_V1", (Ipv4Addr::LOCALHOST, discovery_port)).unwrap();
    let (n, from) = client.recv_from(&mut buf).unwrap();
    assert_eq!(from.port(), discovery_port);
    assert_eq!(&buf[..n], b"MCREMOTE_HERE|port=8765|name=TEST-PC");

    // 커스텀 HTTP 포트도 그대로 반영
    handle.stop();
    let probe2 = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
    let discovery_port2 = probe2.local_addr().unwrap().port();
    drop(probe2);
    let handle2 = DiscoveryHandle::start(9123, "데스크탑", discovery_port2).unwrap();
    client.send_to(b"MCREMOTE_DISCOVER_V1\0", (Ipv4Addr::LOCALHOST, discovery_port2)).unwrap();
    let (n, _) = client.recv_from(&mut buf).unwrap();
    let reply = String::from_utf8(buf[..n].to_vec()).unwrap();
    assert_eq!(reply, "MCREMOTE_HERE|port=9123|name=데스크탑");
    drop(handle2);
}

#[test]
fn second_http_bind_on_same_port_is_rejected() {
    let first = server::bind_listener(0).unwrap();
    let port = first.local_addr().unwrap().port();
    assert!(server::bind_listener(port).is_err(), "이미 사용 중인 포트에 두 번째 브리지는 실패해야 함");
    drop(first);
}

#[test]
fn discovery_message_helpers_are_exported_for_reuse() {
    assert!(discovery::is_discovery_request(b"MCREMOTE_DISCOVER_V1"));
    assert_eq!(discovery::build_reply(8765, "PC"), "MCREMOTE_HERE|port=8765|name=PC");
}
