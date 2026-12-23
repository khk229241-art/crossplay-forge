"""
bluetooth_bridge.py - 마인크래프트 서버 블루투스 직접 조작 브리지 (Windows 10/11 + Android, v12.5)

지원 방식:
1) RFCOMM / SPP (시리얼 블루투스) 서버
   - PC와 휴대폰을 블루투스로 먼저 페어링한 뒤 이 스크립트를 실행합니다.
   - 안드로이드에서 'Serial Bluetooth Terminal' 같은 SPP 앱으로 PC에 연결하면
     Wi-Fi 없이도 상태 확인, 로그 조회, 월드 백업을 직접 조작할 수 있습니다.
2) 블루투스 테더링(PAN) 안내
   - 아이폰/안드로이드에서 기존 웹 리모컨(mobile_app.html) UI를 그대로 쓰려면
     블루투스 테더링을 켜고 모바일앱_실행.bat을 실행하면 됩니다.
"""

import os
import random
import socket
import struct
import subprocess
import sys
import threading
import time
import zipfile
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
SERVER_DIR = BASE_DIR / "server" if (BASE_DIR / "server").exists() else BASE_DIR
BACKUP_DIR = BASE_DIR / "backups"
BACKUP_DIR.mkdir(exist_ok=True)

MAX_BACKUPS = 5
RFCOMM_CHANNEL = 4
PIN = str(random.randint(100000, 999999))
_backup_lock = threading.Lock()
RAKNET_MAGIC = b"\x00\xff\xff\x00\xfe\xfe\xfe\xfe\xfd\xfd\xfd\xfd\x12\x34\x56\x78"


def check_java_port(port: int = 25565, timeout: float = 0.4) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout):
            return True
    except OSError:
        # 포트가 닫혀 있으면 연결 거부/타임아웃이 나는 것이 정상입니다.
        return False


def check_bedrock_raknet(port: int = 19132, host: str = "127.0.0.1", timeout: float = 0.6) -> bool:
    packet_id = b"\x01"
    timestamp = struct.pack(">q", int(time.time() * 1000))
    client_guid = struct.pack(">q", random.randint(1, (1 << 62) - 1))
    ping_packet = packet_id + timestamp + RAKNET_MAGIC + client_guid
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(timeout)
            s.sendto(ping_packet, (host, port))
            data, _ = s.recvfrom(2048)
            return len(data) >= 35 and data[0] == 0x1C and data[17:33] == RAKNET_MAGIC
    except OSError:
        # 베드락 서버가 꺼져 있으면 응답이 없거나(timeout) 연결 거부 오류가 납니다.
        return False


def check_bedrock_open(port: int = 19132) -> bool:
    """Bedrock 26.60+ NetherNet 은 TCP(시그널링)를 쓰므로 TCP 19132 가 열려 있으면 생존으로 보고,
    구버전 RakNet 만 쓰는 경우를 위해 UDP Unconnected Ping 도 확인합니다."""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        pass
    return check_bedrock_raknet(port=port, host="127.0.0.1", timeout=0.6)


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


def get_log_tail(max_lines: int = 20) -> str:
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
        zip_path = BACKUP_DIR / f"world_bt_{stamp}.zip"
        if zip_path.exists():
            zip_path = BACKUP_DIR / f"world_bt_{stamp}_{datetime.now().strftime('%f')}.zip"
        tmp_path = zip_path.with_name(zip_path.name + ".part")
        try:
            with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as zf:
                for root, _, files in os.walk(world_dir):
                    for fname in files:
                        fpath = Path(root) / fname
                        try:
                            zf.write(fpath, fpath.relative_to(SERVER_DIR))
                        except (OSError, ValueError):
                            # 백업 중 잠긴 파일(session.lock 등)은 건너뛰고 계속 진행합니다.
                            continue
            os.replace(tmp_path, zip_path)
        except (OSError, ValueError, zipfile.BadZipFile) as e:
            try:
                if tmp_path.exists():
                    tmp_path.unlink()
            except OSError:
                pass
            print(f"[오류] 월드 백업에 실패했습니다: {e}", file=sys.stderr)
            return f"백업 실패: {e}"

        old_backups = sorted(
            BACKUP_DIR.glob("world_bt_*.zip"),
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


def handle_command(cmd_line: str, state: dict) -> str:
    raw = cmd_line.strip()
    if not raw:
        return ""
    parts = raw.split()
    cmd = parts[0].upper()

    if cmd == "HELP":
        return (
            "명령어 목록:\n"
            "  PIN <6자리번호> : 인증\n"
            "  STATUS          : 서버 상태 확인\n"
            "  LOG [줄수]      : 최근 로그 보기 (기본 20줄)\n"
            "  BACKUP          : 월드 즉시 백업\n"
            "  QUIT            : 연결 종료"
        )

    if cmd == "PIN":
        if len(parts) >= 2 and parts[1] == PIN:
            state["authed"] = True
            return "[인증 성공] 이제 STATUS / LOG / BACKUP 명령을 쓸 수 있습니다."
        return "[인증 실패] PIN 번호가 틀렸습니다."

    if not state.get("authed"):
        return "[보안] 먼저 'PIN <6자리번호>'를 입력해 인증하세요."

    if cmd == "STATUS":
        java_on = "열림" if check_java_port(25565) else "닫힘"
        bed_on = "열림 (TCP+UDP NetherNet)" if check_bedrock_open(19132) else "닫힘"
        ram = get_ram_text()
        b_cnt = len(list(BACKUP_DIR.glob("world*.zip")))
        return (
            f"=== MC 서버 상태 ===\n"
            f"Java (25565)    : {java_on}\n"
            f"Bedrock (19132) : {bed_on}\n"
            f"PC RAM 사용률   : {ram}\n"
            f"백업 파일 수    : {b_cnt}개"
        )

    if cmd == "LOG":
        n = 20
        if len(parts) >= 2 and parts[1].isdigit():
            n = max(1, min(100, int(parts[1])))
        return get_log_tail(n)

    if cmd == "BACKUP":
        return create_backup()

    return f"[안내] 알 수 없는 명령어입니다: {cmd} (HELP 입력)"


def get_local_bt_mac() -> str:
    """Windows PowerShell로 PC 블루투스 어댑터 MAC 주소를 조회합니다."""
    try:
        ps = (
            "Get-NetAdapter | Where-Object { $_.Name -match 'Bluetooth' -or $_.InterfaceDescription -match 'Bluetooth' } "
            "| Select-Object -First 1 -ExpandProperty MacAddress"
        )
        out = subprocess.check_output(["powershell", "-NoProfile", "-Command", ps], text=True, timeout=5).strip()
        if out:
            return out.replace("-", ":")
    except (OSError, subprocess.SubprocessError) as e:
        print(f"[참고] 블루투스 MAC 자동 조회 실패: {e}", file=sys.stderr)
    return ""


def main():
    print("=" * 56)
    print("  MC 서버 블루투스 리모컨 브리지 (RFCOMM / SPP)")
    print("=" * 56)
    print(f"  보안 PIN 번호 : {PIN}  (이 창을 닫기 전에 휴대폰 앱에 입력하세요)")
    print(f"  RFCOMM 채널   : {RFCOMM_CHANNEL}")
    print("=" * 56)

    if not hasattr(socket, "AF_BLUETOOTH") or not hasattr(socket, "BTPROTO_RFCOMM"):
        print("[안내] 현재 Python 환경에서 네이티브 블루투스 소켓(AF_BLUETOOTH)을 지원하지 않습니다.")
        print("       Windows의 블루투스 RFCOMM 소켓은 Python 3.9 이상에서만 지원됩니다. Python 버전을 확인하세요.")
        print("       대신 아래 [블루투스 테더링] 방식을 사용하세요:")
        print("       1) PC와 휴대폰을 블루투스로 페어링")
        print("       2) 휴대폰 설정 -> 블루투스 테더링 켜기")
        print("       3) PC에서 '모바일앱_실행.bat' 실행 후 안내된 주소로 접속")
        return

    bind_addr = get_local_bt_mac() or "00:00:00:00:00:00"
    if bind_addr == "00:00:00:00:00:00":
        print("[참고] 블루투스 MAC 주소를 자동으로 찾지 못해 기본값으로 대기합니다.")
    else:
        print(f"  PC 블루투스 MAC: {bind_addr}")

    try:
        srv = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM)
        srv.bind((bind_addr, RFCOMM_CHANNEL))
        srv.listen(1)
    except OSError as e:
        print(f"[오류] 블루투스 서버를 열 수 없습니다: {e}")
        print("  - PC 블루투스가 켜져 있는지 확인하세요.")
        print("  - 휴대폰과 PC가 먼저 페어링되어 있는지 확인하세요.")
        print("  - 안 된다면 [블루투스 테더링 + 모바일앱_실행.bat] 방식을 권장합니다.")
        return

    print("\n[대기 중] 휴대폰 블루투스 터미널 앱으로 연결하세요...")
    print("  연결 후 'PIN <6자리번호>' 입력 -> STATUS / LOG / BACKUP")
    print("  [종료] 이 창에서 Ctrl + C\n")

    try:
        while True:
            client, addr = srv.accept()
            print(f"[연결됨] {addr}")
            state = {"authed": False}
            try:
                client.sendall(
                    "MC 서버 블루투스 리모컨에 연결되었습니다.\r\n먼저 'PIN <6자리번호>'를 입력하세요. (HELP: 도움말)\r\n> ".encode("utf-8")
                )
                buf = ""
                while True:
                    chunk = client.recv(1024)
                    if not chunk:
                        break
                    buf += chunk.decode("utf-8", errors="replace")
                    while "\n" in buf:
                        line, buf = buf.split("\n", 1)
                        if line.strip().upper() == "QUIT":
                            client.sendall("연결을 종료합니다.\r\n".encode("utf-8"))
                            raise ConnectionResetError()
                        reply = handle_command(line, state)
                        if reply:
                            client.sendall((reply + "\r\n> ").encode("utf-8"))
            except (ConnectionResetError, OSError):
                pass
            finally:
                client.close()
                print(f"[연결 해제] {addr}")
    except KeyboardInterrupt:
        print("\n[종료] 블루투스 리모컨 서버를 종료했습니다.")
    finally:
        srv.close()


if __name__ == "__main__":
    main()
