//! UDP 8766 자동 탐색 응답기 (휴대폰 앱의 'PC 자동 찾기').
//!
//! 요청: `MCREMOTE_DISCOVER_V1`
//! 응답: `MCREMOTE_HERE|port=<HTTP 포트>|name=<PC 이름>`

use std::io::ErrorKind;
use std::net::{SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use socket2::{Domain, Protocol, Socket, Type};

use crate::protocol::{DISCOVERY_REPLY_PREFIX, DISCOVERY_REQUEST};

/// UDP 자동 탐색 응답 문구.
pub fn build_reply(server_port: u16, pc_name: &str) -> String {
    format!("{DISCOVERY_REPLY_PREFIX}|port={server_port}|name={pc_name}")
}

/// Python 의 `data.decode("utf-8", errors="replace").strip("\x00 \t\r\n")` 와 같습니다.
pub fn decode_message(data: &[u8]) -> String {
    let text = String::from_utf8_lossy(data);
    text.trim_matches(|c: char| matches!(c, '\0' | ' ' | '\t' | '\r' | '\n'))
        .to_string()
}

pub fn is_discovery_request(data: &[u8]) -> bool {
    decode_message(data) == DISCOVERY_REQUEST
}

/// `0.0.0.0:<port>` 에 UDP 소켓을 만들고 SO_REUSEADDR / SO_BROADCAST 를 켭니다.
/// (mobile_bridge.py 의 DiscoveryResponder 와 같은 소켓 옵션)
pub fn bind_udp(discovery_port: u16) -> std::io::Result<UdpSocket> {
    let socket = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    socket.set_reuse_address(true)?;
    socket.set_broadcast(true)?;
    let addr: SocketAddr = format!("0.0.0.0:{discovery_port}").parse().unwrap();
    socket.bind(&addr.into())?;
    socket.set_read_timeout(Some(Duration::from_millis(500)))?;
    Ok(socket.into())
}

/// 이미 준비된 UDP 소켓 위에서 응답 루프를 스레드로 돌립니다(테스트용으로도 사용).
pub fn spawn_on_socket(
    socket: UdpSocket,
    server_port: u16,
    pc_name: String,
    stop: Arc<AtomicBool>,
) -> JoinHandle<()> {
    thread::Builder::new()
        .name("mcremote-discovery".to_string())
        .spawn(move || {
            let reply = build_reply(server_port, &pc_name);
            let mut buf = [0u8; 1024];
            while !stop.load(Ordering::SeqCst) {
                match socket.recv_from(&mut buf) {
                    Ok((n, from)) => {
                        if !is_discovery_request(&buf[..n]) {
                            continue;
                        }
                        if let Err(e) = socket.send_to(reply.as_bytes(), from) {
                            eprintln!(
                                "[경고] UDP 자동 탐색 응답을 보내지 못했습니다({}): {e}",
                                from.ip()
                            );
                        }
                    }
                    Err(e)
                        if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) =>
                    {
                        continue;
                    }
                    Err(e) => {
                        if stop.load(Ordering::SeqCst) {
                            break;
                        }
                        eprintln!("[경고] UDP 자동 탐색 수신 오류: {e}");
                        break;
                    }
                }
            }
        })
        .expect("UDP 자동 탐색 스레드를 만들지 못했습니다")
}

/// 실행 중인 UDP 자동 탐색 응답기.
pub struct DiscoveryHandle {
    stop: Arc<AtomicBool>,
    join: Option<JoinHandle<()>>,
}

impl DiscoveryHandle {
    /// `0.0.0.0:<discovery_port>` 에서 응답을 시작합니다. 포트를 열지 못하면 Err(이유).
    pub fn start(server_port: u16, pc_name: &str, discovery_port: u16) -> Result<Self, String> {
        let socket = bind_udp(discovery_port).map_err(|e| e.to_string())?;
        let stop = Arc::new(AtomicBool::new(false));
        let join = spawn_on_socket(socket, server_port, pc_name.to_string(), Arc::clone(&stop));
        Ok(Self {
            stop,
            join: Some(join),
        })
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(handle) = self.join.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for DiscoveryHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn reply_format_matches_apk_parser() {
        assert_eq!(
            build_reply(8765, "GEONHU-PC"),
            "MCREMOTE_HERE|port=8765|name=GEONHU-PC"
        );
        assert_eq!(
            build_reply(9000, "My PC"),
            "MCREMOTE_HERE|port=9000|name=My PC"
        );
    }

    #[test]
    fn message_decoding_matches_python_strip_semantics() {
        assert_eq!(decode_message(b"MCREMOTE_DISCOVER_V1"), "MCREMOTE_DISCOVER_V1");
        assert_eq!(decode_message(b"MCREMOTE_DISCOVER_V1\x00\r\n"), "MCREMOTE_DISCOVER_V1");
        assert_eq!(decode_message(b"  \tMCREMOTE_DISCOVER_V1 \t"), "MCREMOTE_DISCOVER_V1");
        // 내부 공백은 유지
        assert_eq!(decode_message(b" MC REMOTE "), "MC REMOTE");
        // 잘못된 UTF-8 바이트는 대체 문자로
        assert_eq!(decode_message(&[0xff, 0xfe, b'A']), "\u{fffd}\u{fffd}A");
    }

    #[test]
    fn discovery_request_detection() {
        assert!(is_discovery_request(b"MCREMOTE_DISCOVER_V1"));
        assert!(is_discovery_request(b"MCREMOTE_DISCOVER_V1\0"));
        assert!(is_discovery_request(b"MCREMOTE_DISCOVER_V1\r\n"));
        assert!(!is_discovery_request(b"MCREMOTE_DISCOVER_V2"));
        assert!(!is_discovery_request(b"mcremote_discover_v1"));
        assert!(!is_discovery_request(b""));
        assert!(!is_discovery_request(b"MCREMOTE_DISCOVER_V1 extra"));
        assert!(!is_discovery_request(b"\xff\xff\xff"));
    }

    #[test]
    fn udp_roundtrip_replies_to_discover_and_ignores_other_packets() {
        let server = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = server.local_addr().unwrap().port();
        server.set_read_timeout(Some(Duration::from_millis(200))).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let join = spawn_on_socket(server, 8765, "TEST-PC".to_string(), Arc::clone(&stop));

        let client = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        client.set_read_timeout(Some(Duration::from_millis(1000))).unwrap();
        let target: SocketAddr = (Ipv4Addr::LOCALHOST, port).into();

        // 잘못된 패킷에는 응답하지 않음
        client.send_to(b"HELLO", target).unwrap();
        let mut buf = [0u8; 256];
        assert!(client.recv_from(&mut buf).is_err(), "잘못된 패킷에 응답하면 안 됨");

        // 정상 탐색 요청에는 정해진 형식으로 응답
        client.send_to(b"MCREMOTE_DISCOVER_V1", target).unwrap();
        let (n, from) = client.recv_from(&mut buf).unwrap();
        assert_eq!(from.port(), port);
        assert_eq!(&buf[..n], b"MCREMOTE_HERE|port=8765|name=TEST-PC");

        // NUL 이 붙어도 응답
        client.send_to(b"MCREMOTE_DISCOVER_V1\0", target).unwrap();
        let (n, _) = client.recv_from(&mut buf).unwrap();
        assert_eq!(&buf[..n], b"MCREMOTE_HERE|port=8765|name=TEST-PC");

        stop.store(true, Ordering::SeqCst);
        join.join().unwrap();
    }

    #[test]
    fn bind_udp_opens_ephemeral_port_and_handle_stops() {
        let socket = bind_udp(0).expect("UDP 소켓 열기");
        let port = socket.local_addr().unwrap().port();
        assert!(port > 0);

        let stop = Arc::new(AtomicBool::new(false));
        let join = spawn_on_socket(socket, 8765, "STOP-PC".to_string(), Arc::clone(&stop));
        stop.store(true, Ordering::SeqCst);
        // read timeout(500ms) 안에 스스로 끝나야 함
        join.join().unwrap();
    }
}
