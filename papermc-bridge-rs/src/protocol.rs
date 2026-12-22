//! APK(PaperMC_Remote)와 약속된 프로토콜 상수, 경로 라우팅, `X-PIN` 인증 상태.

use std::sync::{Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

// --- mobile_bridge.py v12.2 와 같은 값 ---
pub const DEFAULT_PORT: u16 = 8765;
pub const DISCOVERY_PORT: u16 = 8766;
pub const DISCOVERY_REQUEST: &str = "MCREMOTE_DISCOVER_V1";
pub const DISCOVERY_REPLY_PREFIX: &str = "MCREMOTE_HERE";
pub const DEEP_LINK_PREFIX: &str = "mcremote://connect";
pub const PIN_FAIL_DELAY_EVERY: u32 = 5;
pub const PIN_FAIL_DELAY_MILLIS: u64 = 1000;
pub const MAX_BACKUPS: usize = 5;
pub const LOG_TAIL_LINES: usize = 40;
pub const JAVA_PORT: u16 = 25565;
pub const BEDROCK_PORT: u16 = 19132;
pub const RAKNET_MAGIC: [u8; 16] = [
    0x00, 0xff, 0xff, 0x00, 0xfe, 0xfe, 0xfe, 0xfe, 0xfd, 0xfd, 0xfd, 0xfd, 0x12, 0x34, 0x56, 0x78,
];

/// 휴대폰 앱을 바로 여는 원클릭 주소.
pub fn build_deep_link(ip: &str, port: u16, pin: &str) -> String {
    format!("{DEEP_LINK_PREFIX}?host={ip}&port={port}&pin={pin}")
}

/// 요청 대상에서 `?쿼리` 를 떼어낸 경로.
pub fn split_path(target: &str) -> &str {
    match target.split_once('?') {
        Some((path, _)) => path,
        None => target,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Route {
    AppHtml,
    ManifestJson,
    Icon192,
    Icon512,
    Favicon,
    ApiStatus,
    ApiBackup,
    NotFound,
}

/// mobile_bridge.py 의 do_GET / do_POST 분기와 같은 규칙.
pub fn route(method: &str, target: &str) -> Route {
    let path = split_path(target);
    match method {
        "GET" => match path {
            "/" | "/index.html" | "/mobile_app.html" => Route::AppHtml,
            "/manifest.json" => Route::ManifestJson,
            "/icon-192.png" => Route::Icon192,
            "/icon-512.png" => Route::Icon512,
            "/favicon.ico" => Route::Favicon,
            "/api/status" => Route::ApiStatus,
            _ => Route::NotFound,
        },
        "POST" => match path {
            "/api/backup" => Route::ApiBackup,
            _ => Route::NotFound,
        },
        _ => Route::NotFound,
    }
}

/// HTTP 요청 머리(메서드 줄 + 헤더). 헤더 이름은 대소문자를 구분하지 않습니다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RequestHead {
    pub method: String,
    pub target: String,
    pub version: String,
    pub headers: Vec<(String, String)>,
}

impl RequestHead {
    /// `\r\n\r\n` 까지 읽은 요청 머리 문자열을 해석합니다.
    pub fn parse(raw: &str) -> Option<RequestHead> {
        let mut lines = raw.split("\r\n").flat_map(|line| line.split('\n'));
        let first = lines.next()?;
        let mut parts = first.split_whitespace();
        let method = parts.next()?.to_string();
        let target = parts.next()?.to_string();
        let version = parts.next().unwrap_or("HTTP/1.0").to_string();

        let mut headers = Vec::new();
        for line in lines {
            if line.is_empty() {
                break;
            }
            if let Some((name, value)) = line.split_once(':') {
                let name = name.trim();
                if !name.is_empty() {
                    headers.push((name.to_string(), value.trim().to_string()));
                }
            }
        }
        Some(RequestHead {
            method,
            target,
            version,
            headers,
        })
    }

    /// 헤더 이름을 대소문자 구분 없이 찾습니다(`x-pin`, `X-PIN`, `X-Pin` 모두 동일).
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
}

/// `X-PIN` 인증 상태. 연속 실패 5회마다 1초 지연합니다(성공하면 실패 횟수 0으로 초기화).
#[derive(Debug)]
pub struct AuthState {
    fails: Mutex<u32>,
    fail_delay_every: u32,
    fail_delay: Duration,
}

impl AuthState {
    pub fn new() -> Self {
        Self::with_delay(
            PIN_FAIL_DELAY_EVERY,
            Duration::from_millis(PIN_FAIL_DELAY_MILLIS),
        )
    }

    pub fn with_delay(fail_delay_every: u32, fail_delay: Duration) -> Self {
        Self {
            fails: Mutex::new(0),
            fail_delay_every,
            fail_delay,
        }
    }

    /// PIN 이 정확히 같으면 true. 틀리면 실패 횟수를 늘리고, 5의 배수 번째 실패에서 지연합니다.
    pub fn check(&self, expected: &str, provided: Option<&str>) -> bool {
        if !expected.is_empty() && provided == Some(expected) {
            *self.lock_fails() = 0;
            return true;
        }
        let count = {
            let mut fails = self.lock_fails();
            *fails = fails.saturating_add(1);
            *fails
        };
        if self.fail_delay_every > 0 && count % self.fail_delay_every == 0 {
            thread::sleep(self.fail_delay);
        }
        false
    }

    pub fn fail_count(&self) -> u32 {
        *self.lock_fails()
    }

    fn lock_fails(&self) -> MutexGuard<'_, u32> {
        self.fails.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Default for AuthState {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn deep_link_format_matches_python() {
        assert_eq!(
            build_deep_link("192.168.0.10", 8765, "482910"),
            "mcremote://connect?host=192.168.0.10&port=8765&pin=482910"
        );
    }

    #[test]
    fn routes_match_mobile_bridge_py() {
        for target in ["/", "/index.html", "/mobile_app.html", "/?x=1", "/mobile_app.html?pin=1"] {
            assert_eq!(route("GET", target), Route::AppHtml, "target = {target}");
        }
        assert_eq!(route("GET", "/manifest.json"), Route::ManifestJson);
        assert_eq!(route("GET", "/icon-192.png"), Route::Icon192);
        assert_eq!(route("GET", "/icon-512.png"), Route::Icon512);
        assert_eq!(route("GET", "/favicon.ico"), Route::Favicon);
        assert_eq!(route("GET", "/api/status"), Route::ApiStatus);
        assert_eq!(route("GET", "/api/status?cache=1"), Route::ApiStatus);
        assert_eq!(route("GET", "/api/backup"), Route::NotFound, "백업은 POST 전용");
        assert_eq!(route("POST", "/api/backup"), Route::ApiBackup);
        assert_eq!(route("POST", "/api/backup?x=1"), Route::ApiBackup);
        assert_eq!(route("POST", "/api/status"), Route::NotFound);
        assert_eq!(route("GET", "/api/status/"), Route::NotFound);
        assert_eq!(route("GET", "/secret"), Route::NotFound);
        assert_eq!(route("PUT", "/api/backup"), Route::NotFound);
        assert_eq!(split_path("/api/status?x=1"), "/api/status");
        assert_eq!(split_path("/api/status"), "/api/status");
    }

    #[test]
    fn request_head_parses_and_reads_headers_case_insensitively() {
        let raw = "GET /api/status HTTP/1.1\r\nHost: 192.168.0.10:8765\r\nX-PIN: 482910\r\nAccept: application/json\r\n\r\n";
        let head = RequestHead::parse(raw).unwrap();
        assert_eq!(head.method, "GET");
        assert_eq!(head.target, "/api/status");
        assert_eq!(head.version, "HTTP/1.1");
        assert_eq!(head.header("X-PIN"), Some("482910"));
        assert_eq!(head.header("x-pin"), Some("482910"));
        assert_eq!(head.header("X-Pin"), Some("482910"));
        assert_eq!(head.header("missing"), None);
        assert_eq!(head.headers.len(), 3);

        // HTTP/1.0 + 헤더 없음 (PC 자동 찾기 스캔 요청)
        let scan = RequestHead::parse("GET /api/status HTTP/1.0\r\nHost: 10.0.0.5\r\nConnection: close\r\n\r\n").unwrap();
        assert_eq!(scan.version, "HTTP/1.0");
        assert_eq!(scan.header("x-pin"), None);

        // 잘못된 요청
        assert!(RequestHead::parse("").is_none());
        assert!(RequestHead::parse("GET\r\n\r\n").is_none());
    }

    #[test]
    fn auth_accepts_only_exact_pin_and_resets_on_success() {
        let auth = AuthState::with_delay(5, Duration::from_millis(5));
        assert!(auth.check("482910", Some("482910")));
        assert_eq!(auth.fail_count(), 0);
        // 틀린 값 / 앞뒤 공백 / 빈 값 / 헤더 없음 모두 실패
        assert!(!auth.check("482910", Some("482911")));
        assert!(!auth.check("482910", Some("482910 ")));
        assert!(!auth.check("482910", Some("")));
        assert!(!auth.check("482910", None));
        assert_eq!(auth.fail_count(), 4);
        // 성공하면 실패 횟수 초기화
        assert!(auth.check("482910", Some("482910")));
        assert_eq!(auth.fail_count(), 0);
        // PIN 이 비어 있으면 어떤 값으로도 통과하지 않음
        assert!(!auth.check("", Some("")));
        assert!(!auth.check("", None));
    }

    #[test]
    fn auth_delays_every_fifth_failure_only() {
        let auth = AuthState::with_delay(5, Duration::from_millis(120));

        for attempt in 1..=4 {
            let start = Instant::now();
            assert!(!auth.check("123456", Some("000000")));
            assert!(
                start.elapsed() < Duration::from_millis(60),
                "{attempt}번째 실패는 지연되면 안 됨: {:?}",
                start.elapsed()
            );
        }
        // 5번째 실패는 지연
        let start = Instant::now();
        assert!(!auth.check("123456", Some("000000")));
        assert!(start.elapsed() >= Duration::from_millis(100), "5번째 실패는 지연되어야 함: {:?}", start.elapsed());
        assert_eq!(auth.fail_count(), 5);

        // 6~9번째는 다시 즉시, 10번째는 지연
        for _ in 0..4 {
            let start = Instant::now();
            assert!(!auth.check("123456", Some("000000")));
            assert!(start.elapsed() < Duration::from_millis(60));
        }
        let start = Instant::now();
        assert!(!auth.check("123456", Some("000000")));
        assert!(start.elapsed() >= Duration::from_millis(100));

        // 성공으로 초기화되면 다음 실패는 지연되지 않음
        assert!(auth.check("123456", Some("123456")));
        let start = Instant::now();
        assert!(!auth.check("123456", Some("000000")));
        assert!(start.elapsed() < Duration::from_millis(60));
    }

    #[test]
    fn default_delay_constants_match_python() {
        assert_eq!(PIN_FAIL_DELAY_EVERY, 5);
        assert_eq!(PIN_FAIL_DELAY_MILLIS, 1000);
        let auth = AuthState::new();
        assert_eq!(auth.fail_delay, Duration::from_secs(1));
    }
}
