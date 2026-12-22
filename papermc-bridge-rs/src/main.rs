//! papermc-bridge — PaperMC 모바일 리모컨 PC 브리지 (Rust 단일 바이너리)
//!
//! 기존 `mobile_bridge.py` (PaperMC PC AllInOne v12.2)와 같은 프로토콜:
//! - HTTP `0.0.0.0:8765` (X-PIN 인증, `/api/status`, `/api/backup`, 정적 파일)
//! - UDP `0.0.0.0:8766` 자동 탐색(`MCREMOTE_DISCOVER_V1` → `MCREMOTE_HERE|port=..|name=..`)
//! - `mobile_config.json` 고정 PIN, 콘솔 `mcremote://connect?...` 딥링크

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use papermc_bridge::config::{self, PinStatus};
use papermc_bridge::discovery::DiscoveryHandle;
use papermc_bridge::netinfo;
use papermc_bridge::protocol::{self, DEFAULT_PORT, DISCOVERY_PORT};
use papermc_bridge::server::{self, BridgeContext};

const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, PartialEq, Eq)]
struct Args {
    port: u16,
    discovery_port: u16,
    reset_pin: bool,
    no_udp: bool,
    no_qr: bool,
    server_dir: Option<PathBuf>,
    backup_dir: Option<PathBuf>,
    show_help: bool,
    show_version: bool,
}

impl Default for Args {
    fn default() -> Self {
        Self {
            port: DEFAULT_PORT,
            discovery_port: DISCOVERY_PORT,
            reset_pin: false,
            no_udp: false,
            no_qr: false,
            server_dir: None,
            backup_dir: None,
            show_help: false,
            show_version: false,
        }
    }
}

fn parse_port(value: &str) -> Result<u16, String> {
    let n: u32 = value
        .trim()
        .parse()
        .map_err(|_| format!("포트 번호가 숫자가 아닙니다: {value}"))?;
    if !(1..=65535).contains(&n) {
        return Err("포트 번호는 1~65535 사이여야 합니다.".to_string());
    }
    Ok(n as u16)
}

fn parse_args<I: IntoIterator<Item = String>>(arguments: I) -> Result<Args, String> {
    let mut parsed = Args::default();
    let mut iter = arguments.into_iter();
    while let Some(arg) = iter.next() {
        let (name, inline_value) = match arg.split_once('=') {
            Some((n, v)) if n.starts_with("--") => (n.to_string(), Some(v.to_string())),
            _ => (arg.clone(), None),
        };
        match name.as_str() {
            "--port" | "--discovery-port" | "--server-dir" | "--backup-dir" => {
                let value = match inline_value {
                    Some(v) => v,
                    None => iter
                        .next()
                        .ok_or_else(|| format!("{name} 옵션에 값이 필요합니다."))?,
                };
                match name.as_str() {
                    "--port" => parsed.port = parse_port(&value)?,
                    "--discovery-port" => parsed.discovery_port = parse_port(&value)?,
                    "--server-dir" => parsed.server_dir = Some(PathBuf::from(value)),
                    "--backup-dir" => parsed.backup_dir = Some(PathBuf::from(value)),
                    _ => unreachable!(),
                }
            }
            "--reset-pin" | "--no-udp" | "--no-qr" | "-h" | "--help" | "-V" | "--version" => {
                if inline_value.is_some() {
                    return Err(format!("{name} 옵션은 값을 받지 않습니다."));
                }
                match name.as_str() {
                    "--reset-pin" => parsed.reset_pin = true,
                    "--no-udp" => parsed.no_udp = true,
                    "--no-qr" => parsed.no_qr = true,
                    "-h" | "--help" => parsed.show_help = true,
                    "-V" | "--version" => parsed.show_version = true,
                    _ => unreachable!(),
                }
            }
            other => return Err(format!("알 수 없는 옵션: {other}")),
        }
    }
    Ok(parsed)
}

fn print_help() {
    println!(
        "\
{V} (Rust) — PaperMC 모바일 리모컨 PC 브리지

사용법: papermc-bridge [옵션]

옵션:
  --port <번호>            HTTP 브리지 포트 (기본 8765, 1~65535)
  --discovery-port <번호>  UDP 자동 탐색 포트 (기본 8766, 1~65535)
  --reset-pin              새 6자리 PIN 을 발급해 mobile_config.json 에 저장
  --server-dir <폴더>      서버 폴더 (world/, logs/ 가 있는 곳). 기본: 실행 파일 폴더의 server (없으면 실행 파일 폴더)
  --backup-dir <폴더>      백업 zip 저장 폴더. 기본: 실행 파일 폴더의 backups
  --no-udp                 UDP 자동 탐색 응답기(8766)를 켜지 않음
  --no-qr                  (호환용) QR 출력 안 함 — 이 Rust 버전은 원래 터미널 QR 을 출력하지 않음
  -h, --help               이 도움말
  -V, --version            버전 출력

예시:
  papermc-bridge
  papermc-bridge --port 8765 --reset-pin
  papermc-bridge --server-dir D:\\PaperMC\\server --backup-dir D:\\PaperMC\\backups",
        V = format_args!("papermc-bridge {VERSION}")
    );
}

fn executable_dir() -> PathBuf {
    match env::current_exe() {
        Ok(exe) => exe
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from(".")),
        Err(_) => env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
    }
}

/// 기본 서버 폴더: `<base>/server` 가 있으면 그곳, 없으면 `<base>` (mobile_bridge.py 와 동일).
fn default_server_dir(base_dir: &Path) -> PathBuf {
    let candidate = base_dir.join("server");
    if candidate.exists() {
        candidate
    } else {
        base_dir.to_path_buf()
    }
}

fn pin_status_message(status: PinStatus) -> &'static str {
    match status {
        PinStatus::Reused => "  [PIN] mobile_config.json에 저장된 PIN을 불러왔습니다.",
        PinStatus::Reset => {
            "  [PIN] --reset-pin 요청으로 새 PIN을 발급해 mobile_config.json에 저장했습니다."
        }
        PinStatus::Created => "  [PIN] 새 PIN을 발급해 mobile_config.json에 저장했습니다.",
    }
}

#[allow(clippy::too_many_arguments)]
fn print_banner(
    port: u16,
    discovery_port: u16,
    pc_name: &str,
    ip: &str,
    deep_link: &str,
    pin: &str,
    discovery_line: &str,
    pin_status: PinStatus,
    server_dir: &Path,
    backup_dir: &Path,
) {
    let line = "=".repeat(60);
    println!("{line}");
    println!("  MC 서버 모바일 리모컨 PC 브리지 v{VERSION} (Rust 단일 바이너리 · 같은 Wi-Fi 전용)");
    println!("{line}");
    println!("  PC 이름 / IP              : {pc_name} / {ip}");
    println!("  휴대폰 앱 원클릭 주소     : {deep_link}");
    println!("  웹 브라우저 접속 주소     : http://{ip}:{port}");
    println!("  보안 PIN 번호             : {pin} (mobile_config.json에 저장)");
    println!("  UDP 자동 탐색             : {discovery_line}");
    println!("  서버 폴더                 : {}", server_dir.display());
    println!("  백업 폴더                 : {}", backup_dir.display());
    println!("{line}");
    println!("{}", pin_status_message(pin_status));
    println!("  [휴대폰 앱] 'PC 자동 찾기' 버튼, 위 mcremote:// 주소, 또는 휴대폰 카메라로 QR 촬영");
    println!("  [브라우저] 위 http 주소 접속 -> PIN 입력 -> '홈 화면에 추가'로 앱처럼 사용");
    println!("  [방화벽] Windows 방화벽 창이 뜨면 '개인 네트워크'만 허용하세요.");
    println!("           ({port}/{discovery_port} 포트는 공유기 포트포워딩으로 열지 마세요)");
    println!("  [PIN 재발급] 브리지를 끄고 터미널에서: papermc-bridge --reset-pin");
    println!("  [동시 실행] PC 대시보드(8787)와 이 브리지(8765)는 함께 켜도 충돌 없습니다.");
    println!("  [종료] 이 창에서 Ctrl + C");
    println!();
}

fn run() -> ExitCode {
    let parsed = match parse_args(env::args().skip(1)) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("[오류] {e}");
            eprintln!("사용법은 --help 로 확인하세요.");
            return ExitCode::from(2);
        }
    };
    if parsed.show_help {
        print_help();
        return ExitCode::SUCCESS;
    }
    if parsed.show_version {
        println!("papermc-bridge {VERSION}");
        return ExitCode::SUCCESS;
    }

    let base_dir = executable_dir();
    let server_dir = parsed
        .server_dir
        .clone()
        .unwrap_or_else(|| default_server_dir(&base_dir));
    let backup_dir = parsed
        .backup_dir
        .clone()
        .unwrap_or_else(|| base_dir.join("backups"));
    let config_path = base_dir.join(config::CONFIG_FILE_NAME);

    // 1) PIN 불러오기/발급 (mobile_config.json)
    let (pin, pin_status) = config::get_or_create_pin(&config_path, parsed.reset_pin);

    // 2) PC 이름 / LAN IP / 딥링크
    let ip = netinfo::get_local_ip();
    let pc_name = netinfo::get_pc_name();
    let deep_link = protocol::build_deep_link(&ip, parsed.port, &pin);

    // 3) HTTP 리스너 (실패 시 안내 후 종료 — mobile_bridge.py 와 같은 문구)
    let listener = match server::bind_listener(parsed.port) {
        Ok(listener) => listener,
        Err(e) => {
            eprintln!("[오류] HTTP 포트 {}를 열지 못했습니다: {e}", parsed.port);
            eprintln!("       이미 실행 중인 모바일 브리지 창이 있는지 확인하세요. (창은 하나만 켜세요)");
            eprintln!("       PC 대시보드(8787)와는 포트가 달라 동시에 켜도 됩니다.");
            return ExitCode::from(1);
        }
    };

    let _ = fs::create_dir_all(&backup_dir);

    // 4) UDP 자동 탐색 응답기
    let discovery_line: String;
    let mut discovery: Option<DiscoveryHandle> = None;
    if parsed.no_udp {
        discovery_line = "꺼짐 (--no-udp)".to_string();
    } else {
        match DiscoveryHandle::start(parsed.port, &pc_name, parsed.discovery_port) {
            Ok(handle) => {
                discovery_line = format!("{} 포트 응답 대기", parsed.discovery_port);
                discovery = Some(handle);
            }
            Err(err) => {
                eprintln!(
                    "[경고] UDP 자동 탐색 포트({})를 열지 못했습니다: {err}",
                    parsed.discovery_port
                );
                eprintln!("       이미 실행 중인 브리지가 있는지 확인하세요. (HTTP 브리지는 계속 동작합니다)");
                discovery_line = format!("사용 불가 ({err})");
            }
        }
    }

    print_banner(
        parsed.port,
        parsed.discovery_port,
        &pc_name,
        &ip,
        &deep_link,
        &pin,
        &discovery_line,
        pin_status,
        &server_dir,
        &backup_dir,
    );

    // 5) HTTP 서버 루프 (Ctrl+C 로 종료)
    let ctx = Arc::new(BridgeContext::new(base_dir, server_dir, backup_dir, pin));
    let result = server::serve(listener, ctx);

    if let Some(mut handle) = discovery {
        handle.stop();
    }
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("[오류] 브리지 서버가 멈췄습니다: {e}");
            ExitCode::from(1)
        }
    }
}

fn main() -> ExitCode {
    run()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn defaults_match_python() {
        let a = parse_args(args(&[])).unwrap();
        assert_eq!(a.port, 8765);
        assert_eq!(a.discovery_port, 8766);
        assert!(!a.reset_pin && !a.no_udp && !a.no_qr);
        assert!(a.server_dir.is_none() && a.backup_dir.is_none());
        assert!(!a.show_help && !a.show_version);
    }

    #[test]
    fn flags_and_values_parse_in_both_forms() {
        let a = parse_args(args(&[
            "--port", "9000",
            "--discovery-port=9001",
            "--reset-pin",
            "--no-udp",
            "--server-dir", "/tmp/srv",
            "--backup-dir=/tmp/bak",
        ]))
        .unwrap();
        assert_eq!(a.port, 9000);
        assert_eq!(a.discovery_port, 9001);
        assert!(a.reset_pin);
        assert!(a.no_udp);
        assert_eq!(a.server_dir, Some(PathBuf::from("/tmp/srv")));
        assert_eq!(a.backup_dir, Some(PathBuf::from("/tmp/bak")));

        let b = parse_args(args(&["--port=65535", "-h"])).unwrap();
        assert_eq!(b.port, 65535);
        assert!(b.show_help);

        let c = parse_args(args(&["-V", "--no-qr"])).unwrap();
        assert!(c.show_version);
        assert!(c.no_qr);
    }

    #[test]
    fn invalid_arguments_are_rejected() {
        assert!(parse_args(args(&["--port"])).is_err(), "값 누락");
        assert!(parse_args(args(&["--port", "abc"])).is_err());
        assert!(parse_args(args(&["--port", "0"])).is_err());
        assert!(parse_args(args(&["--port", "70000"])).is_err());
        assert!(parse_args(args(&["--port", "-1"])).is_err());
        assert!(parse_args(args(&["--discovery-port", "99999"])).is_err());
        assert!(parse_args(args(&["--unknown"])).is_err());
        assert!(parse_args(args(&["--reset-pin=1"])).is_err());
        assert!(parse_args(args(&["--server-dir"])).is_err());
    }

    #[test]
    fn default_server_dir_prefers_existing_server_subfolder() {
        let root = env::temp_dir().join(format!("papermc-bridge-main-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        assert_eq!(default_server_dir(&root), root, "server 폴더가 없으면 실행 파일 폴더");
        fs::create_dir_all(root.join("server")).unwrap();
        assert_eq!(default_server_dir(&root), root.join("server"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn pin_status_messages_match_python() {
        assert!(pin_status_message(PinStatus::Reused).contains("저장된 PIN을 불러왔습니다"));
        assert!(pin_status_message(PinStatus::Reset).contains("--reset-pin"));
        assert!(pin_status_message(PinStatus::Created).contains("새 PIN을 발급"));
    }
}
