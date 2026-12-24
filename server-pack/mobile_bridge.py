"""
mobile_bridge.py - MC 서버 모바일 리모컨 PC 브리지 (v12.5)

포트 안내:
- 이 브리지는 휴대폰 앱(PaperMC_Remote_v12.5.apk v12.5, 기존 PaperMC_Remote_v11.apk 와 동일 프로토콜)과
  약속된 HTTP 8765 / UDP 8766 을 그대로 사용합니다. (APK 프로토콜 100% 호환을 위해 포트를 바꾸지 않습니다)
- PC 대시보드(viewer.py)는 8787 을 사용하므로 둘을 동시에 켜도 충돌하지 않습니다.

같은 Wi-Fi에 연결된 휴대폰 앱(PaperMC_Remote)과 웹 브라우저에서
마인크래프트 서버 상태 확인, 월드 백업, 최근 로그 조회를 할 수 있게 해 주는
PC 측 HTTP 브리지 서버입니다.

v12.5 변경 사항:
- 오프라인/LAN 전용 환경에서 로컬 IP가 127.0.0.1로 떨어지지 않도록 비루프백 IPv4 폴백 추가
- QR 안내 문구를 현실에 맞게 정정 (APK에 카메라 스캐너 없음 -> 휴대폰 카메라/QR 스캐너로 열기)
- PIN 5회 실패마다 1초 지연 (무제한 속도 시도 완화)
- create_backup 에 락/임시 .part 파일/마이크로초 파일명으로 동시 호출·충돌 방지
- 적응형 자동 조절 브리지 API 추가 (X-PIN 인증 재사용, 기존 엔드포인트 무변경):
  POST /api/adaptive/preview · POST /api/adaptive/apply · POST /api/adaptive/rollback · GET /api/adaptive/backups
  → tools/adaptive_tuner.py 가 없으면 이 엔드포인트만 503 JSON 으로 응답하고 기존 기능은 그대로 동작합니다.

v12 변경 사항:
- 보안 PIN을 mobile_config.json에 저장해 다시 실행해도 유지 (--reset-pin 으로 재발급)
- UDP 8766 포트에서 휴대폰 앱의 'PC 자동 찾기'(MCREMOTE_DISCOVER_V1) 요청에 응답
- 콘솔에 원클릭 딥링크(mcremote://connect?host=...&port=...&pin=...)와
  qrcode 패키지가 설치되어 있으면 터미널 QR 코드를 출력
- 예외 처리를 구체적인 예외 타입으로 좁히고 실패 원인을 출력
"""

import argparse
import json
import os
import random
import socket
import struct
import sys
import threading
import time
import zipfile
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
SERVER_DIR = BASE_DIR / "server" if (BASE_DIR / "server").exists() else BASE_DIR
BACKUP_DIR = BASE_DIR / "backups"
BACKUP_DIR.mkdir(exist_ok=True)
CONFIG_PATH = BASE_DIR / "mobile_config.json"

PORT = 8765
DISCOVERY_PORT = 8766
MAX_BACKUPS = 5
PIN = ""  # main()에서 mobile_config.json 값으로 채웁니다.
PIN_FAIL_DELAY_EVERY = 5      # PIN 5회 실패마다 짧은 지연
PIN_FAIL_DELAY_SECONDS = 1.0

# PIN 인증 상태 (실패 횟수/지연용). 프로세스 내에서만 유지합니다.
_auth_lock = threading.Lock()
_pin_fail_count = 0
_backup_lock = threading.Lock()

# 적응형 튜너 브리지 API (tools/adaptive_tuner.py). 요청 처리 중에만 메모리에서 사용하고
# API 키는 로그·응답·오류 문구·파일 어디에도 남기지 않습니다.
ADAPTIVE_TOOLS_DIR = BASE_DIR / "tools"
ADAPTIVE_MAX_BODY_BYTES = 64 * 1024
_adaptive_lock = threading.Lock()
_adaptive_last_plan = None  # 마지막으로 발급한 검증된 계획(서버 재시작 시 사라짐)


def _load_adaptive_tuner():
    """server-pack/tools/adaptive_tuner.py(또는 같은 폴더)를 지연 import 합니다."""
    for cand in (ADAPTIVE_TOOLS_DIR, BASE_DIR):
        if (cand / "adaptive_tuner.py").is_file():
            path_str = str(cand)
            if path_str not in sys.path:
                sys.path.insert(0, path_str)
            import adaptive_tuner  # 표준 모듈에 재실행 시 캐시 재사용

            return adaptive_tuner
    raise ImportError("tools/adaptive_tuner.py 를 찾을 수 없습니다.")


# 휴대폰 앱의 'PC 자동 찾기'와 맞춘 UDP 프로토콜
DISCOVERY_REQUEST = "MCREMOTE_DISCOVER_V1"
DISCOVERY_REPLY_PREFIX = "MCREMOTE_HERE"
DEEP_LINK_PREFIX = "mcremote://connect"

RAKNET_MAGIC = b"\x00\xff\xff\x00\xfe\xfe\xfe\xfe\xfd\xfd\xfd\xfd\x12\x34\x56\x78"

_local_ip_warned = False


def _fallback_lan_ipv4() -> str:
    """UDP 라우팅이 안 되는 오프라인/LAN 전용 환경에서 비루프백 IPv4를 찾습니다."""
    candidates = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip != "0.0.0.0":
                candidates.append(ip)
    except OSError:
        pass
    try:
        import psutil  # 선택 패키지 (없으면 건너뜀)
        for addrs in psutil.net_if_addrs().values():
            for a in addrs:
                if getattr(a, "family", None) == socket.AF_INET and a.address and not a.address.startswith("127."):
                    candidates.append(a.address)
    except Exception:
        pass
    return candidates[0] if candidates else ""


def get_local_ip() -> str:
    """같은 Wi-Fi에서 휴대폰이 접속할 PC의 IPv4 주소를 구합니다."""
    global _local_ip_warned
    ip = ""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
    except OSError:
        ip = ""
    if ip and not ip.startswith("127."):
        return ip
    # 오프라인/LAN 전용 폴백: 호스트 이름 해석 / 네트워크 인터페이스 열거
    fallback = _fallback_lan_ipv4()
    if fallback:
        return fallback
    if not _local_ip_warned:
        _local_ip_warned = True
        print("[경고] 로컬 IP를 확인하지 못해 127.0.0.1을 사용합니다.", file=sys.stderr)
    return "127.0.0.1"


def get_pc_name() -> str:
    """UDP 자동 탐색 응답에 넣을 PC 이름을 구합니다. '|'는 구분자라 바꿉니다."""
    try:
        name = socket.gethostname().strip()
    except OSError as e:
        print(f"[경고] PC 이름을 읽지 못해 'PC'로 표시합니다: {e}", file=sys.stderr)
        name = ""
    name = name.replace("|", "_").replace("\r", " ").replace("\n", " ").strip()
    return name or "PC"


# ---------------------------------------------------------------------------
# PIN 저장 / 재사용 (mobile_config.json)
# ---------------------------------------------------------------------------

def _is_valid_pin(value) -> bool:
    return isinstance(value, str) and len(value) == 6 and value.isdigit()


def generate_pin() -> str:
    return str(random.SystemRandom().randint(100000, 999999))


def load_config() -> dict:
    if not CONFIG_PATH.exists():
        return {}
    try:
        with CONFIG_PATH.open("r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        print(f"[경고] mobile_config.json을 읽지 못했습니다({e}). 설정을 새로 만듭니다.", file=sys.stderr)
        return {}
    if not isinstance(data, dict):
        print("[경고] mobile_config.json 내용이 올바른 형식이 아닙니다. 설정을 새로 만듭니다.", file=sys.stderr)
        return {}
    return data


def save_config(config: dict) -> bool:
    try:
        with CONFIG_PATH.open("w", encoding="utf-8") as f:
            json.dump(config, f, ensure_ascii=False, indent=2)
            f.write("\n")
        return True
    except OSError as e:
        print(f"[오류] mobile_config.json을 저장하지 못했습니다: {e}", file=sys.stderr)
        return False


def get_or_create_pin(reset: bool = False) -> tuple:
    """PIN을 불러오거나 새로 발급해 mobile_config.json에 저장합니다.

    반환: (pin, status)
      status == "reused"  : 기존에 저장된 PIN을 그대로 사용
      status == "created" : 저장된 PIN이 없거나 형식이 잘못되어 새로 발급
      status == "reset"   : --reset-pin 요청으로 새로 발급
    """
    config = load_config()
    existing = config.get("pin")
    if not reset and _is_valid_pin(existing):
        return existing, "reused"

    pin = generate_pin()
    config["pin"] = pin
    status = "reset" if reset else "created"
    save_config(config)
    return pin, status


def build_deep_link(ip: str, port: int, pin: str) -> str:
    """휴대폰 앱을 바로 여는 원클릭 주소를 만듭니다."""
    return f"{DEEP_LINK_PREFIX}?host={ip}&port={port}&pin={pin}"


def print_deep_link_qr(text: str) -> bool:
    """qrcode 패키지가 설치되어 있으면 터미널용 ASCII QR 코드를 출력합니다.
    설치되어 있지 않으면 아무것도 출력하지 않고 False를 돌려줍니다."""
    try:
        import qrcode
    except ImportError:
        return False

    print("\n  [QR] 휴대폰 카메라나 QR 스캐너로 아래 QR을 찍으면 mcremote:// 링크가 열립니다.\n")
    try:
        qr = qrcode.QRCode(border=1)
        qr.add_data(text)
        qr.make(fit=True)
        qr.print_ascii(invert=True)
        sys.stdout.flush()
        return True
    except (ValueError, OSError) as e:
        print(f"  [안내] QR 코드를 표시하지 못했습니다: {e}", file=sys.stderr)
        return False


# ---------------------------------------------------------------------------
# UDP 자동 탐색 응답기 (0.0.0.0:8766)
# ---------------------------------------------------------------------------

class DiscoveryResponder(threading.Thread):
    """휴대폰 앱이 보내는 UDP 자동 탐색 요청에 응답하는 데몬 스레드.

    요청: MCREMOTE_DISCOVER_V1
    응답: MCREMOTE_HERE|port=<HTTP 포트>|name=<PC 이름>
    """

    def __init__(self, server_port: int, pc_name: str, discovery_port: int = DISCOVERY_PORT):
        super().__init__(name="mcremote-discovery", daemon=True)
        self.server_port = server_port
        self.pc_name = pc_name
        self.discovery_port = discovery_port
        self.ready = threading.Event()
        self.error = None
        self._stop_event = threading.Event()

    def run(self):
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            sock.bind(("0.0.0.0", self.discovery_port))
            sock.settimeout(0.5)
        except OSError as e:
            self.error = str(e)
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
            print(f"[경고] UDP 자동 탐색 포트({self.discovery_port})를 열지 못했습니다: {e}", file=sys.stderr)
            print("       이미 실행 중인 브리지가 있는지 확인하세요. (HTTP 브리지는 계속 동작합니다)", file=sys.stderr)
            self.ready.set()
            return

        self.ready.set()
        try:
            while not self._stop_event.is_set():
                try:
                    data, addr = sock.recvfrom(1024)
                except socket.timeout:
                    continue
                except OSError as e:
                    if self._stop_event.is_set():
                        break
                    print(f"[경고] UDP 자동 탐색 수신 오류: {e}", file=sys.stderr)
                    break

                message = data.decode("utf-8", errors="replace").strip("\x00 \t\r\n")
                if message != DISCOVERY_REQUEST:
                    continue

                reply = f"{DISCOVERY_REPLY_PREFIX}|port={self.server_port}|name={self.pc_name}"
                try:
                    sock.sendto(reply.encode("utf-8"), addr)
                except OSError as e:
                    print(f"[경고] UDP 자동 탐색 응답을 보내지 못했습니다({addr[0]}): {e}", file=sys.stderr)
        finally:
            try:
                sock.close()
            except OSError:
                pass

    def stop(self):
        self._stop_event.set()


# ---------------------------------------------------------------------------
# 서버 상태 확인 / 백업
# ---------------------------------------------------------------------------

def check_bedrock_raknet(port: int = 19132, host: str = "127.0.0.1", timeout: float = 0.6) -> bool:
    """RakNet Unconnected Ping(0x01) 패킷을 보내 Unconnected Pong(0x1c) 응답으로 베드락 서버 생존 여부를 확인합니다."""
    packet_id = b"\x01"
    timestamp = struct.pack(">q", int(time.time() * 1000))
    client_guid = struct.pack(">q", random.randint(1, (1 << 62) - 1))
    ping_packet = packet_id + timestamp + RAKNET_MAGIC + client_guid

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(timeout)
            s.sendto(ping_packet, (host, port))
            data, _ = s.recvfrom(2048)
            # 응답 패킷 ID가 0x1c(Unconnected Pong)이고 최소 길이 및 RakNet Magic이 일치하면 정상 열림
            return len(data) >= 35 and data[0] == 0x1C and data[17:33] == RAKNET_MAGIC
    except OSError:
        # 포트가 닫혀 있으면 응답이 없거나(timeout) 연결 거부 오류가 나는 것이 정상입니다.
        return False


def check_bedrock_open(port: int = 19132) -> bool:
    """Bedrock 26.60+ NetherNet 은 TCP(시그널링) + UDP(게임) 19132 를 쓰므로, TCP 가 열려 있으면 생존으로 보고
    구버전 RakNet 만 쓰는 경우를 위해 UDP Unconnected Ping 도 함께 확인합니다."""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        pass
    return check_bedrock_raknet(port=port, host="127.0.0.1", timeout=0.6)


def is_port_open(port: int, is_udp: bool = False) -> bool:
    if is_udp:
        return check_bedrock_open(port=port)
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        return False


def get_ram_text() -> str:
    try:
        import ctypes

        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        mem = MEMORYSTATUSEX()
        mem.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem)):
            return f"{mem.dwMemoryLoad}%"
    except AttributeError:
        # Windows가 아닌 환경에서는 ctypes.windll이 없습니다.
        return "-"
    except (OSError, ValueError) as e:
        print(f"[경고] RAM 사용률을 확인하지 못했습니다: {e}", file=sys.stderr)
    return "-"


def get_log_tail(max_lines: int = 40) -> str:
    log_file = SERVER_DIR / "logs" / "latest.log"
    if not log_file.exists():
        return "(아직 server/logs/latest.log 파일이 없습니다.)"
    try:
        lines = log_file.read_text(encoding="utf-8", errors="replace").splitlines()
        return "\n".join(lines[-max_lines:])
    except OSError as e:
        return f"(로그 읽기 오류: {e})"


def create_backup() -> str:
    world_dir = SERVER_DIR / "world"
    if not world_dir.exists():
        return "world 폴더가 없습니다."
    with _backup_lock:
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        zip_path = BACKUP_DIR / f"world_mobile_{stamp}.zip"
        if zip_path.exists():
            # 같은 초에 두 번 요청해도 기존 백업을 덮어쓰지 않도록 마이크로초를 붙입니다.
            zip_path = BACKUP_DIR / f"world_mobile_{stamp}_{datetime.now().strftime('%f')}.zip"
        tmp_path = zip_path.with_name(zip_path.name + ".part")
        try:
            with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as zf:
                for root, _, files in os.walk(world_dir):
                    for fname in files:
                        fpath = Path(root) / fname
                        zf.write(fpath, fpath.relative_to(SERVER_DIR))
            os.replace(tmp_path, zip_path)
        except (OSError, ValueError) as e:
            try:
                if tmp_path.exists():
                    tmp_path.unlink()
            except OSError:
                pass
            print(f"[오류] 월드 백업에 실패했습니다: {e}", file=sys.stderr)
            return f"백업 실패: {e}"

        # 오래된 모바일 원격 백업 자동 정리 (world_mobile_* 만 대상, 사용자 zip 은 보존)
        old_backups = sorted(
            BACKUP_DIR.glob("world_mobile_*.zip"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )[MAX_BACKUPS:]
        removed = 0
        for old in old_backups:
            try:
                old.unlink()
                removed += 1
            except OSError as e:
                print(f"[경고] 오래된 백업을 지우지 못했습니다({old.name}): {e}", file=sys.stderr)
        if removed:
            return f"백업 완료: {zip_path.name} (오래된 백업 {removed}개 정리됨)"
        return f"백업 완료: {zip_path.name}"


# ---------------------------------------------------------------------------
# HTTP 브리지 서버
# ---------------------------------------------------------------------------

class BridgeHTTPServer(ThreadingHTTPServer):
    # Windows에서는 SO_REUSEADDR를 켜면 포트가 이미 사용 중이어도 bind가 성공할 수 있어
    # 중복 브리지 실행을 막지 못합니다. 그래서 Windows에서는 끕니다.
    allow_reuse_address = (os.name != "nt")
    daemon_threads = True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def _send_json(self, code: int, data: dict):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except OSError as e:
            # 휴대폰이 응답을 받기 전에 연결을 끊은 경우 등
            print(f"[경고] HTTP 응답을 보내지 못했습니다: {e}", file=sys.stderr)

    def _send_file(self, filename: str, ctype: str):
        fpath = BASE_DIR / filename
        if not fpath.exists():
            self.send_error(404)
            return
        try:
            body = fpath.read_bytes()
        except OSError as e:
            print(f"[오류] {filename} 파일을 읽지 못했습니다: {e}", file=sys.stderr)
            self.send_error(500)
            return
        try:
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except OSError as e:
            print(f"[경고] HTTP 응답을 보내지 못했습니다: {e}", file=sys.stderr)

    def _auth(self) -> bool:
        global _pin_fail_count
        if self.headers.get("X-PIN", "") == PIN:
            with _auth_lock:
                _pin_fail_count = 0
            return True
        with _auth_lock:
            _pin_fail_count += 1
            count = _pin_fail_count
        # PIN 5회 실패마다 1초 지연 (LAN 안에서도 무제한 속도 시도를 완화)
        if count % PIN_FAIL_DELAY_EVERY == 0:
            time.sleep(PIN_FAIL_DELAY_SECONDS)
        return False

    def _read_json_body(self, max_bytes: int = ADAPTIVE_MAX_BODY_BYTES):
        """JSON 객체 본문을 읽습니다(크기 상한). 반환: (dict, None) 또는 (None, 오류메시지)."""
        raw_len = self.headers.get("Content-Length")
        try:
            ln = int(str(raw_len).strip()) if raw_len not in (None, "") else 0
        except ValueError:
            return None, "잘못된 Content-Length 입니다."
        if ln < 0:
            return None, "잘못된 Content-Length 입니다."
        if ln > max_bytes:
            return None, f"요청 본문이 너무 큽니다 (최대 {max_bytes // 1024}KB)."
        try:
            raw = self.rfile.read(ln) if ln else b"{}"
            data = json.loads(raw.decode("utf-8")) if raw else {}
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "잘못된 JSON 요청입니다."
        if not isinstance(data, dict):
            return None, "JSON 객체가 필요합니다."
        return data, None

    def _adaptive_error(self, at, exc, api_key=None):
        extra = [api_key] if isinstance(api_key, str) and api_key else []
        try:
            message = at.mask_secrets(str(exc), extra_secrets=extra)
        except Exception:
            message = "적응형 튜너 요청을 처리하지 못했습니다."
        if isinstance(exc, at.OptInRequiredError):
            self._send_json(403, {"ok": False, "code": "OPT_IN_REQUIRED", "message": message})
        elif isinstance(exc, at.PlanValidationError):
            issues = [i.to_dict() for i in getattr(exc, "issues", [])][:20]
            self._send_json(400, {"ok": False, "code": "PLAN_VALIDATION_ERROR", "message": message, "issues": issues})
        elif isinstance(exc, at.AdaptiveTunerError):
            self._send_json(400, {"ok": False, "code": "ADAPTIVE_TUNER_ERROR", "message": message})
        else:
            # 예소 메시지에 비밀값이 섞일 수 있으므로 타입 이름만 출력합니다.
            print(f"[오류] /api/adaptive 처리 오류: {type(exc).__name__}", file=sys.stderr)
            self._send_json(500, {"ok": False, "code": "INTERNAL_ERROR", "message": message})

    def _handle_adaptive_get(self, path: str) -> bool:
        if path != "/api/adaptive/backups":
            return False
        if not self._auth():
            self._send_json(401, {"error": "unauthorized"})
            return True
        try:
            at = _load_adaptive_tuner()
        except ImportError as e:
            self._send_json(503, {"ok": False, "code": "ADAPTIVE_TUNER_UNAVAILABLE", "message": str(e)})
            return True
        try:
            # 계약: GET /api/adaptive/backups → list_backups(SERVER_DIR) 배열
            self._send_json(200, at.list_backups(SERVER_DIR))
        except Exception as e:
            self._adaptive_error(at, e)
        return True

    def _handle_adaptive_post(self, path: str) -> bool:
        if path not in ("/api/adaptive/preview", "/api/adaptive/apply", "/api/adaptive/rollback"):
            return False
        global _adaptive_last_plan
        if not self._auth():
            self._send_json(401, {"error": "unauthorized"})
            return True
        body, err = self._read_json_body()
        if err:
            self._send_json(400, {"ok": False, "code": "INVALID_BODY", "message": err})
            return True
        try:
            at = _load_adaptive_tuner()
        except ImportError as e:
            self._send_json(503, {"ok": False, "code": "ADAPTIVE_TUNER_UNAVAILABLE", "message": str(e)})
            return True

        api_key = None
        try:
            if path == "/api/adaptive/preview":
                ai = body.get("ai") if isinstance(body.get("ai"), dict) else {}
                raw_key = ai.get("api_key")
                api_key = raw_key if isinstance(raw_key, str) and raw_key.strip() else None
                profile = at.ServerProfile.from_dict(body.get("profile") or {})
                mode = str(body.get("mode") or "rule")
                raw_errors = body.get("errors")
                errors = [str(e) for e in raw_errors][:20] if isinstance(raw_errors, list) else []
                no_cap = ai.get("no_cap") if isinstance(ai.get("no_cap"), bool) else None
                raw_base = ai.get("base_url") if isinstance(ai.get("base_url"), str) else None
                if raw_base and raw_base.strip():
                    checked_base, base_err = at.check_ai_base_url(
                        raw_base, str(ai.get("provider") or "auto"), "ai.base_url")
                    if base_err:
                        self._send_json(400, {"ok": False, "code": "AI_BASE_URL_REJECTED", "message": base_err})
                        return True
                    raw_base = checked_base
                kwargs = dict(
                    ai_provider=str(ai.get("provider") or "auto"),
                    ai_model=ai.get("model") if isinstance(ai.get("model"), str) else None,
                    ai_base_url=raw_base,
                    ai_api_key=api_key,
                    no_cap=no_cap,
                    opt_in_ai_delegate=bool(body.get("opt_in_ai_delegate")),
                    errors=errors,
                    env=os.environ,
                )
                timeout = body.get("ai_timeout")
                if isinstance(timeout, (int, float)) and not isinstance(timeout, bool) and 5 <= int(timeout) <= 1800:
                    kwargs["ai_timeout"] = int(timeout)
                with _adaptive_lock:
                    plan = at.propose_plan(profile, mode, **kwargs)
                    _adaptive_last_plan = plan
                # plan 에는 api_key 가 포함되지 않습니다(응답·로그에 남기지 않음).
                self._send_json(200, plan)
                return True

            if path == "/api/adaptive/apply":
                raw_plan = body.get("plan") if isinstance(body.get("plan"), dict) else None
                if raw_plan is None:
                    # Android 계약(applyRequest): {mode_effective, opt_in_ai_delegate, changes, network}
                    raw_plan = {
                        k: body[k]
                        for k in ("mode", "mode_effective", "changes", "network", "delegation", "profile", "diff_summary", "warnings")
                        if k in body
                    }
                plan = dict(raw_plan)
                opt_in = bool(body.get("opt_in_ai_delegate"))
                with _adaptive_lock:
                    last = _adaptive_last_plan
                    if isinstance(last, dict):
                        same = json.dumps(last.get("changes") or {}, sort_keys=True, ensure_ascii=False) == json.dumps(
                            plan.get("changes") or {}, sort_keys=True, ensure_ascii=False
                        )
                        if not same:
                            self._send_json(
                                409,
                                {
                                    "ok": False,
                                    "code": "PLAN_MISMATCH",
                                    "message": "PC가 발급한 마지막 미리보기 계획과 변경 내용이 달라 적용하지 않았습니다. 다시 미리보기하세요.",
                                },
                            )
                            return True
                        # Android 의 짧은 apply 본문은 PC 가 발급한 계획의 나머지 필드로 보완합니다.
                        merged = dict(last)
                        merged.update({k: v for k, v in plan.items() if k != "changes"})
                        merged["changes"] = last.get("changes") or plan.get("changes") or {}
                        plan = merged
                    res = at.apply_plan(plan, SERVER_DIR, dry_run=False, opt_in_ai_delegate=opt_in)
                    if res.get("applied"):
                        _adaptive_last_plan = None
                self._send_json(200, res)
                return True

            if path == "/api/adaptive/rollback":
                backup_id = body.get("backup_id")
                if backup_id in (None, ""):
                    backup_id = None
                elif not isinstance(backup_id, str):
                    self._send_json(400, {"ok": False, "code": "INVALID_BODY", "message": "backup_id 는 문자열이어야 합니다."})
                    return True
                with _adaptive_lock:
                    res = at.rollback(SERVER_DIR, backup_id)
                self._send_json(200, res)
                return True
        except Exception as e:
            self._adaptive_error(at, e, api_key)
            return True
        return False

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html", "/mobile_app.html"):
            self._send_file("mobile_app.html", "text/html; charset=utf-8")
        elif path == "/manifest.json":
            self._send_file("manifest.json", "application/json; charset=utf-8")
        elif path == "/icon-192.png":
            self._send_file("icon-192.png", "image/png")
        elif path == "/icon-512.png":
            self._send_file("icon-512.png", "image/png")
        elif path == "/favicon.ico":
            self._send_file("icon-192.png", "image/png")
        elif path == "/api/status":
            if not self._auth():
                self._send_json(401, {"error": "unauthorized"})
                return
            backups = len(list(BACKUP_DIR.glob("world*.zip")))
            self._send_json(200, {
                "java_open": is_port_open(25565, False),
                "bedrock_open": is_port_open(19132, True),
                "ram_text": get_ram_text(),
                "backups": backups,
                "local_ip": get_local_ip(),
                "log_tail": get_log_tail(),
            })
        elif self._handle_adaptive_get(path):
            return
        else:
            self.send_error(404)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/backup":
            if not self._auth():
                self._send_json(401, {"error": "unauthorized"})
                return
            msg = create_backup()
            self._send_json(200, {"message": msg})
        elif self._handle_adaptive_post(path):
            return
        else:
            self.send_error(404)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="MC 서버 모바일 리모컨 PC 브리지 (v12.5)")
    parser.add_argument(
        "--reset-pin",
        action="store_true",
        help="새 6자리 PIN을 발급해 mobile_config.json에 저장하고 브리지를 시작합니다.",
    )
    parser.add_argument("--port", type=int, default=PORT, help=f"HTTP 포트 (기본 {PORT})")
    parser.add_argument(
        "--discovery-port",
        type=int,
        default=DISCOVERY_PORT,
        help=f"UDP 자동 탐색 포트 (기본 {DISCOVERY_PORT})",
    )
    parser.add_argument("--no-qr", action="store_true", help="터미널 QR 코드를 출력하지 않습니다.")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    global PIN
    args = parse_args(argv)
    if not (1 <= args.port <= 65535) or not (1 <= args.discovery_port <= 65535):
        print("[오류] 포트 번호는 1~65535 사이여야 합니다.", file=sys.stderr)
        return 2

    pin, pin_status = get_or_create_pin(reset=args.reset_pin)
    PIN = pin

    ip = get_local_ip()
    pc_name = get_pc_name()
    deep_link = build_deep_link(ip, args.port, pin)

    try:
        server = BridgeHTTPServer(("0.0.0.0", args.port), Handler)
    except OSError as e:
        print(f"[오류] HTTP 포트 {args.port}를 열지 못했습니다: {e}", file=sys.stderr)
        print("       이미 실행 중인 모바일 브리지 창이 있는지 확인하세요. (창은 하나만 켜세요)", file=sys.stderr)
        print("       PC 대시보드(8787)와는 포트가 달라 동시에 켜도 됩니다.", file=sys.stderr)
        return 1

    responder = DiscoveryResponder(args.port, pc_name, args.discovery_port)
    responder.start()
    responder.ready.wait(timeout=2.0)

    print("=" * 60)
    print("  MC 서버 모바일 리모컨 PC 브리지 v12.5 (같은 Wi-Fi 전용)")
    print("=" * 60)
    print(f"  PC 이름 / IP              : {pc_name} / {ip}")
    print(f"  휴대폰 앱 원클릭 주소     : {deep_link}")
    print(f"  웹 브라우저 접속 주소     : http://{ip}:{args.port}")
    print(f"  보안 PIN 번호             : {pin} (mobile_config.json에 저장)")
    if responder.error is None:
        print(f"  UDP 자동 탐색             : {args.discovery_port} 포트 응답 대기")
    else:
        print(f"  UDP 자동 탐색             : 사용 불가 ({responder.error})")
    print("=" * 60)
    if pin_status == "reused":
        print("  [PIN] mobile_config.json에 저장된 PIN을 불러왔습니다.")
    elif pin_status == "reset":
        print("  [PIN] --reset-pin 요청으로 새 PIN을 발급해 mobile_config.json에 저장했습니다.")
    else:
        print("  [PIN] 새 PIN을 발급해 mobile_config.json에 저장했습니다.")
    print("  [휴대폰 앱] 'PC 자동 찾기' 버튼, 위 mcremote:// 주소, 또는 휴대폰 카메라로 위 QR 촬영")
    print("  [브라우저] 위 http 주소 접속 -> PIN 입력 -> '홈 화면에 추가'로 앱처럼 사용")
    print("  [방화벽] Windows 방화벽 창이 뜨면 '개인 네트워크'만 허용하세요.")
    print(f"           ({args.port}/{args.discovery_port} 포트는 공유기 포트포워딩으로 열지 마세요)")
    print("  [PIN 재발급] 브리지를 끄고 터미널에서: python mobile_bridge.py --reset-pin")
    print("  [동시 실행] PC 대시보드(8787)와 이 브리지(8765)는 함께 켜도 충돌 없습니다.")
    print("  [종료] 이 창에서 Ctrl + C")
    print()

    if not args.no_qr:
        print_deep_link_qr(deep_link)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[종료] 모바일 리모컨 브리지를 종료했습니다.")
    finally:
        responder.stop()
        responder.join(timeout=2.0)
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
