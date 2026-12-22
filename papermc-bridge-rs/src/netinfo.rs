//! LAN IPv4 주소 선택(오프라인 폴백 포함)과 PC 이름.

use std::net::{IpAddr, Ipv4Addr, SocketAddr, ToSocketAddrs, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};

/// 휴대폰이 접속할 수 있는 LAN IPv4 인지 — 루프백(127.0.0.0/8)과 0.0.0.0 만 거릅니다.
/// (Python v12.2 의 `not ip.startswith("127.") and ip != "0.0.0.0"` 과 같은 기준)
pub fn is_usable_lan_ipv4(ip: Ipv4Addr) -> bool {
    !ip.is_loopback() && !ip.is_unspecified()
}

/// 후보 목록에서 첫 번째 비루프백 IPv4 를 고릅니다.
pub fn pick_lan_ipv4<I: IntoIterator<Item = Ipv4Addr>>(candidates: I) -> Option<Ipv4Addr> {
    candidates.into_iter().find(|ip| is_usable_lan_ipv4(*ip))
}

/// UDP 소켓을 8.8.8.8:80 에 "connect" 해 라우팅에 쓰일 로컬 주소를 얻습니다.
/// UDP connect 는 실제로 패킷을 보내지 않습니다. 오프라인/LAN 전용이면 None.
fn udp_route_ipv4() -> Option<Ipv4Addr> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("8.8.8.8:80").ok()?;
    match sock.local_addr().ok()?.ip() {
        IpAddr::V4(v4) if is_usable_lan_ipv4(v4) => Some(v4),
        _ => None,
    }
}

/// 호스트 이름을 IPv4 로 해석한 후보들 (Python 의 socket.getaddrinfo(gethostname()) 폴백).
fn hostname_resolved_ipv4() -> Vec<Ipv4Addr> {
    let mut out = Vec::new();
    if let Ok(name) = hostname::get() {
        let name = name.to_string_lossy().into_owned();
        if let Ok(addrs) = (name.as_str(), 0u16).to_socket_addrs() {
            for addr in addrs {
                if let IpAddr::V4(v4) = addr.ip() {
                    out.push(v4);
                }
            }
        }
    }
    out
}

/// 네트워크 인터페이스에서 IPv4 주소를 모읍니다 (Python 의 psutil.net_if_addrs() 폴백).
fn interface_ipv4s() -> Vec<Ipv4Addr> {
    let mut out = Vec::new();
    if let Ok(ifaces) = if_addrs::get_if_addrs() {
        for iface in ifaces {
            if let if_addrs::IfAddr::V4(v4) = iface.addr {
                out.push(v4.ip);
            }
        }
    }
    out
}

/// 같은 Wi-Fi 에서 휴대폰이 접속할 PC 의 IPv4 주소를 구합니다.
/// 오프라인/LAN 전용 환경에서도 비루프백 주소를 찾고, 정말 없을 때만 127.0.0.1 을 돌려줍니다.
pub fn local_ipv4() -> Ipv4Addr {
    if let Some(ip) = udp_route_ipv4() {
        return ip;
    }
    let mut candidates = hostname_resolved_ipv4();
    candidates.extend(interface_ipv4s());
    if let Some(ip) = pick_lan_ipv4(candidates) {
        return ip;
    }
    static WARNED: AtomicBool = AtomicBool::new(false);
    if !WARNED.swap(true, Ordering::SeqCst) {
        eprintln!("[경고] 로컬 IP를 확인하지 못해 127.0.0.1을 사용합니다.");
    }
    Ipv4Addr::LOCALHOST
}

pub fn get_local_ip() -> String {
    local_ipv4().to_string()
}

/// UDP 자동 탐색 응답에 넣을 PC 이름. `|`, CR, LF 는 구분자를 깨뜨리므로 바꿉니다.
pub fn sanitize_pc_name(raw: &str) -> String {
    let replaced: String = raw
        .trim()
        .chars()
        .map(|c| match c {
            '|' => '_',
            '\r' | '\n' => ' ',
            other => other,
        })
        .collect();
    let name = replaced.trim().to_string();
    if name.is_empty() {
        "PC".to_string()
    } else {
        name
    }
}

pub fn get_pc_name() -> String {
    match hostname::get() {
        Ok(name) => sanitize_pc_name(&name.to_string_lossy()),
        Err(e) => {
            eprintln!("[경고] PC 이름을 읽지 못해 'PC'로 표시합니다: {e}");
            "PC".to_string()
        }
    }
}

/// IPv4 문자열을 `SocketAddr(ip, port)` 로.
pub fn socket_addr_v4(ip: &str, port: u16) -> Option<SocketAddr> {
    ip.parse::<Ipv4Addr>().ok().map(|v4| SocketAddr::from((v4, port)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usable_lan_ipv4_filters_loopback_and_unspecified() {
        assert!(!is_usable_lan_ipv4(Ipv4Addr::new(127, 0, 0, 1)));
        assert!(!is_usable_lan_ipv4(Ipv4Addr::new(127, 12, 34, 56)));
        assert!(!is_usable_lan_ipv4(Ipv4Addr::UNSPECIFIED));
        assert!(is_usable_lan_ipv4(Ipv4Addr::new(192, 168, 0, 10)));
        assert!(is_usable_lan_ipv4(Ipv4Addr::new(10, 0, 0, 5)));
        assert!(is_usable_lan_ipv4(Ipv4Addr::new(172, 16, 1, 2)));
        assert!(is_usable_lan_ipv4(Ipv4Addr::new(169, 254, 1, 1)));
    }

    #[test]
    fn pick_lan_ipv4_skips_loopback_until_first_real_address() {
        let picked = pick_lan_ipv4([
            Ipv4Addr::new(127, 0, 0, 1),
            Ipv4Addr::UNSPECIFIED,
            Ipv4Addr::new(192, 168, 1, 5),
            Ipv4Addr::new(10, 0, 0, 9),
        ]);
        assert_eq!(picked, Some(Ipv4Addr::new(192, 168, 1, 5)));
        assert_eq!(pick_lan_ipv4([]), None);
        assert_eq!(pick_lan_ipv4([Ipv4Addr::LOCALHOST, Ipv4Addr::UNSPECIFIED]), None);
    }

    #[test]
    fn local_ipv4_never_empty_and_parseable() {
        let ip = local_ipv4();
        assert!(!ip.is_unspecified());
        let text = get_local_ip();
        assert!(text.parse::<Ipv4Addr>().is_ok(), "text = {text}");
    }

    #[test]
    fn pc_name_sanitization() {
        assert_eq!(sanitize_pc_name("GEONHU-PC"), "GEONHU-PC");
        assert_eq!(sanitize_pc_name("MY|PC\r\n"), "MY_PC");
        assert_eq!(sanitize_pc_name("  A|B  "), "A_B");
        assert_eq!(sanitize_pc_name(""), "PC");
        assert_eq!(sanitize_pc_name("   "), "PC");
        assert_eq!(sanitize_pc_name("line1\nline2"), "line1 line2");
        assert_eq!(sanitize_pc_name("데스크탑"), "데스크탑");
    }

    #[test]
    fn socket_addr_v4_parses() {
        let addr = socket_addr_v4("192.168.0.10", 8765).unwrap();
        assert_eq!(addr.to_string(), "192.168.0.10:8765");
        assert!(socket_addr_v4("not-an-ip", 8765).is_none());
        assert!(socket_addr_v4("::1", 8765).is_none());
    }
}
