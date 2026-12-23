import json
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import zipfile
from datetime import datetime

if getattr(sys, "frozen", False):
    # PyInstaller onefile: __file__ points inside the temporary _MEIPASS extraction dir.
    # Keep all runtime data (logs/, server/, backups/, HTML, config) next to the .exe.
    BASE_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

APP_VERSION = "v12.5"
PANEL_PORT = 8787   # viewer.py PC 대시보드 기본 포트 (실제 포트는 run_health_check(panel_port=...)로 전달)
BRIDGE_PORT = 8765  # mobile_bridge.py 휴대폰 리모컨 브리지 (APK 호환 고정)

CLASS_VERSION_TO_JAVA = {
    52: "Java 8",
    53: "Java 9",
    54: "Java 10",
    55: "Java 11",
    56: "Java 12",
    57: "Java 13",
    58: "Java 14",
    59: "Java 15",
    60: "Java 16",
    61: "Java 17",
    62: "Java 18",
    63: "Java 19",
    64: "Java 20",
    65: "Java 21",
    66: "Java 22",
    67: "Java 23",
    68: "Java 24",
    69: "Java 25",
}

WEBHOOK_REDACT_RE = re.compile(r"https://discord(?:app)?\.com/api/webhooks/\S+", re.IGNORECASE)


def redact_secrets(text):
    if not text:
        return ""
    return WEBHOOK_REDACT_RE.sub("[REDACTED_DISCORD_WEBHOOK]", str(text))


def _log_warning(context, exc):
    """치명적이지 않아 계속 진행한 예외의 타입과 메시지를 stderr에 남깁니다."""
    try:
        sys.stderr.write(f"[error_advisor 경고] {context}: {type(exc).__name__}: {exc}\n")
    except (OSError, ValueError, AttributeError):
        # stderr를 사용할 수 없는 환경에서는 기록할 곳이 없어 무시합니다.
        pass


def _make_result(
    code,
    title,
    severity,
    cause,
    steps,
    clues=None,
    quick_action=None,
    quick_label=None,
    matched=True,
    raw_summary="",
):
    return {
        "code": code,
        "title": redact_secrets(title),
        "severity": severity,  # CRITICAL | ERROR | WARN | INFO
        "cause": redact_secrets(cause),
        "steps": [redact_secrets(s) for s in list(steps)],
        "clues": [redact_secrets(c) for c in list(clues or [])],
        "quick_action": quick_action,
        "quick_label": quick_label,
        "matched": matched,
        "raw_summary": redact_secrets(raw_summary or "")[:240],
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


def parse_java_major(version_text):
    """java -version 출력 문자열에서 메이저 버전 정수를 추출합니다."""
    if not version_text:
        return None
    m = re.search(r'version\s+"(\d+)(?:\.(\d+))?', version_text)
    if not m:
        m = re.search(r"\b(?:openjdk|java)\s+(\d+)(?:\.(\d+))?", version_text, re.IGNORECASE)
    if not m:
        return None
    major = int(m.group(1))
    if major == 1 and m.group(2):
        return int(m.group(2))
    return major


def is_java_64bit(version_text):
    """java -version 출력에서 64비트 JVM 여부를 추정합니다. (불명확하면 None)"""
    if not version_text:
        return None
    low = version_text.lower()
    if "64-bit" in low or "x86_64" in low or "amd64" in low or "aarch64" in low:
        return True
    if "client vm" in low or "32-bit" in low or "x86 " in low:
        return False
    return None


def _read_server_port(props_path):
    port_num = 25565
    if os.path.exists(props_path):
        try:
            with open(props_path, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    s = line.strip()
                    if s.startswith("server-port="):
                        val = s.split("=", 1)[1].strip()
                        if val.isdigit():
                            port_num = int(val)
                        break
        except Exception as exc:
            _log_warning(f"server.properties 포트 읽기 실패 ({os.path.basename(props_path)}), 기본값 {port_num} 사용", exc)
    return port_num


def _read_geyser_ports(geyser_cfg):
    """Geyser config.yml에서 bedrock.port와 remote.port를 간단히 파싱합니다."""
    bedrock_port = 19132
    remote_port = "auto"
    if not os.path.exists(geyser_cfg):
        return bedrock_port, remote_port
    section = None
    try:
        with open(geyser_cfg, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if line.strip().startswith("#") or not line.strip():
                    continue
                indent = len(line) - len(line.lstrip())
                stripped = line.strip()
                if indent == 0 and stripped.endswith(":"):
                    section = stripped[:-1].strip().lower()
                    continue
                if section == "bedrock" and stripped.startswith("port:"):
                    val = stripped.split(":", 1)[1].strip().strip('"\'')
                    if val.isdigit():
                        bedrock_port = int(val)
                elif section == "remote" and stripped.startswith("port:"):
                    remote_port = stripped.split(":", 1)[1].strip().strip('"\'').lower()
    except Exception as exc:
        _log_warning(f"Geyser config.yml 포트 읽기 실패 ({os.path.basename(geyser_cfg)})", exc)
    return bedrock_port, remote_port


def _read_geyser_transport(geyser_cfg):
    """Geyser config.yml 의 bedrock.transport 값을 돌려줍니다. 없으면 '' (구버전 기본값 raknet)."""
    transport = ""
    if not os.path.exists(geyser_cfg):
        return transport
    section = None
    try:
        with open(geyser_cfg, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if line.strip().startswith("#") or not line.strip():
                    continue
                indent = len(line) - len(line.lstrip())
                stripped = line.strip()
                if indent == 0 and stripped.endswith(":"):
                    section = stripped[:-1].strip().lower()
                    continue
                if section == "bedrock" and stripped.startswith("transport:"):
                    val = stripped.split(":", 1)[1].strip().strip('"\'').lower()
                    transport = val
    except Exception as exc:
        _log_warning(f"Geyser config.yml transport 읽기 실패 ({os.path.basename(geyser_cfg)})", exc)
    return transport


def _inspect_jar_contents(jar_path):
    """JAR 내부 헤더를 가볍게 검사해 서버 코어 / Paper 플러그인 / Forge·Fabric 모드를 판별합니다."""
    info = {
        "valid_zip": False,
        "has_manifest_main": False,
        "is_paper_plugin": False,
        "is_forge_or_fabric": False,
        "mod_type": None,
        "error": None,
    }
    try:
        if not zipfile.is_zipfile(jar_path):
            return info
        info["valid_zip"] = True
        with zipfile.ZipFile(jar_path, "r") as zf:
            names = set(zf.namelist())
            if "META-INF/MANIFEST.MF" in names:
                mf = zf.read("META-INF/MANIFEST.MF").decode("utf-8", errors="ignore")
                if re.search(r"(?im)^Main-Class\s*:\s*\S+", mf):
                    info["has_manifest_main"] = True
            if any(k in names for k in ("plugin.yml", "paper-plugin.yml", "bungee.yml")):
                info["is_paper_plugin"] = True
            if "fabric.mod.json" in names:
                info["is_forge_or_fabric"] = True
                info["mod_type"] = "Fabric"
            elif "META-INF/neoforge.mods.toml" in names:
                info["is_forge_or_fabric"] = True
                info["mod_type"] = "NeoForge"
            elif "META-INF/mods.toml" in names or "mcmod.info" in names:
                info["is_forge_or_fabric"] = True
                info["mod_type"] = "Forge"
    except Exception as e:
        info["error"] = str(e)
    return info


def _normalize_plugin_key(filename):
    """버전 번호·중복 표시를 제거해 플러그인 중복 설치를 탐지합니다."""
    stem = os.path.splitext(filename)[0].lower()
    stem = re.sub(r"\s*\(\d+\)\s*$", "", stem)
    stem = re.sub(r"[-_ ]+v?\d+(?:\.\d+)*(?:[-_a-z0-9]*)?$", "", stem)
    stem = re.sub(r"[-_ ]+(?:spigot|paper|bukkit|release|snapshot|dev|build)\d*$", "", stem)
    return stem.strip(" -_")


def diagnose_error(text, tag="", exit_code=None, context=None):
    """
    오류 메시지, 콘솔 줄, Traceback, 종료 코드, 분류 태그를 분석해
    한글 원인 설명, 추출된 단서, 단계별 해결법, 안전한 빠른 조치 버튼을 반환합니다.
    """
    blob = "\n".join(
        str(x)
        for x in (tag or "", f"exit_code={exit_code}" if exit_code is not None else "", text or "")
        if x
    )
    low = blob.lower()
    tag_low = (tag or "").lower()
    clean_first = ""
    for ln in (text or "").splitlines():
        if ln.strip():
            clean_first = ln.strip()
            break
    summary_line = redact_secrets(clean_first or tag or "알 수 없는 오류")

    # 1. Manual test report
    if tag_low == "manual_test" or "자동 저장 테스트 리포트" in blob:
        return _make_result(
            "manual_test",
            "정상 테스트 리포트 (실제 오류 아님)",
            "INFO",
            "대시보드의 [테스트 오류 리포트 생성] 버튼으로 정상 작동을 확인한 기록입니다.",
            [
                "실제 문제가 아니므로 별도 조치가 필요 없습니다.",
                "logs/error_reports/ 폴더에 .txt 파일이 자동 생성되고 진단 문구가 함께 들어가는지 확인하세요.",
            ],
            raw_summary=summary_line,
        )

    # 2. Windows Microsoft Store fake Python alias (exit code 9009)
    if (
        exit_code == 9009
        or "python was not found" in low
        or ("microsoft store" in low and "python" in low)
        or "windowsapps\\python.exe" in low
    ):
        return _make_result(
            "python_store_alias",
            "Windows 가짜 Python 바로가기(Microsoft Store) 실행됨 (코드 9009)",
            "CRITICAL",
            "실제 Python이 설치되어 있지 않거나 PATH에 없어서 Windows 기본 앱 실행 별칭(Microsoft Store 안내)이 대신 호출되었습니다.",
            [
                "https://www.python.org/downloads/ 에서 Python 3.10 이상 설치 파일을 내려받으세요.",
                "설치 첫 화면 맨 아래 [Add python.exe to PATH] 체크박스를 반드시 선택하세요.",
                "Windows 설정 → 앱 → 고급 앱 설정 → 앱 실행 별칭에서 'python.exe / python3.exe'를 끄고, 새 cmd 창에서 'python --version'을 확인하세요.",
                "이미 설치되어 있는데도 안 되면 cmd에서 'py -3 viewer.py'로 실행되는지 확인하세요.",
            ],
            clues=[f"종료 코드: {exit_code}"] if exit_code is not None else [],
            quick_action="open_guide",
            quick_label="준비물 가이드 보기",
            raw_summary=summary_line,
        )

    # 3. Java version mismatch (UnsupportedClassVersionError)
    if "unsupportedclassversionerror" in low or "class file version" in low or "compiled by a more recent version" in low:
        clues = []
        req_java = "Java 21 이상"
        m = re.search(r"class file version\s+(\d+)", blob, re.IGNORECASE)
        if m:
            cv = int(m.group(1))
            req_java = CLASS_VERSION_TO_JAVA.get(cv, f"더 최신 Java (class version {cv})")
            clues.append(f"감지된 클래스 파일 버전: {cv} → 최소 {req_java} 필요")
        return _make_result(
            "java_version_mismatch",
            f"Java 버전 불일치 ({req_java} 필요)",
            "CRITICAL",
            f"현재 PC의 Java 버전이 낮아 server.jar 또는 플러그인을 실행할 수 없습니다. ({req_java} 요구)",
            [
                f"Eclipse Temurin(Adoptium) 등 공식 배포처에서 {req_java} (64비트 Windows MSI)를 설치하세요.",
                "구버전 Java가 여러 개 설치되어 있다면 PATH 환경 변수에서 새 Java의 bin 폴더가 위로 오게 설정하거나 구버전을 제거하세요.",
                "설치 후 PC를 재부팅(또는 모든 cmd 창을 닫고 재실행)한 뒤 cmd에서 'java -version'으로 버전을 확인하세요.",
                "대시보드 [7. 자동 진단 & 해결 도우미]에서 Java 상태가 정상으로 바뀌었는지 다시 점검하세요.",
            ],
            clues=clues,
            quick_action="open_diag_tab",
            quick_label="환경 자동 진단 다시 실행",
            raw_summary=summary_line,
        )

    # 4. Java missing
    if (
        tag_low == "java_missing"
        or "java가 설치되어 있지 않" in low
        or ("filenotfounderror" in low and "java" in low)
        or "'java'은(는) 내부 또는 외부 명령" in blob
        or "'java' is not recognized" in low
    ):
        return _make_result(
            "java_missing",
            "Java 미설치 또는 PATH 미등록",
            "CRITICAL",
            "마인크래프트 서버를 실행할 Java(권장: 64비트 Java 21)를 찾을 수 없습니다.",
            [
                "Adoptium(https://adoptium.net)에서 OpenJDK 21 (Windows x64 MSI)을 내려받아 설치하세요.",
                "설치 화면에서 'Add to PATH' 및 'Set JAVA_HOME variable' 옵션을 활성화하세요.",
                "설치가 끝나면 PC를 재부팅하거나 start_all.bat을 새로 실행해 반영하세요.",
                "확인이 필요하면 cmd에 'java -version'을 입력해 64-Bit 문구와 21 이상 숫자가 나오는지 체크하세요.",
            ],
            quick_action="open_guide",
            quick_label="필수 준비물 가이드(.txt) 보기",
            raw_summary=summary_line,
        )

    # 5. 32-bit JVM / Invalid maximum heap size (BEFORE generic OOM)
    if (
        "invalid maximum heap size" in low
        or "could not reserve enough space for" in low
        or "not enough space for object heap" in low
        or "specified size exceeds the maximum representable size" in low
    ):
        return _make_result(
            "jvm_32bit_heap",
            "Java 32비트 한계 또는 힙 메모리 설정 오류",
            "CRITICAL",
            "32비트 Java는 보통 1.5~2GB 이상의 메모리(-Xmx3G/-Xmx4G/-Xmx6G)를 할당할 수 없거나, PC의 연속 메모리 여유가 부족합니다.",
            [
                "cmd에서 'java -version'을 입력해 '64-Bit' 문구가 있는지 확인하세요. 없으면 32비트 Java입니다.",
                "32비트 Java를 삭제하고 Adoptium 등에서 반드시 'Windows x64 (64비트)' Java 21을 설치한 뒤 PC를 재부팅하세요.",
                "이미 64비트라면 다른 무거운 프로그램을 닫고 대시보드에서 [저전력 모드 (Eco)]로 전환해 보세요.",
            ],
            quick_action="switch_eco",
            quick_label="저전력(Eco) 모드로 전환",
            raw_summary=summary_line,
        )

    # 6. server.jar missing
    if tag_low == "server_jar_missing" or "unable to access jarfile server.jar" in low or "server/server.jar 파일이 없습니다" in low:
        return _make_result(
            "server_jar_missing",
            "server/server.jar 파일 누락",
            "CRITICAL",
            "이 폴더 안의 server/ 폴더에 PaperMC 실행 파일(server.jar)이 아직 들어있지 않습니다.",
            [
                "PaperMC 공식 사이트(https://papermc.io/downloads/paper)에서 원하는 버전의 Paper .jar 파일을 내려받으세요.",
                "내려받은 파일의 이름을 정확히 'server.jar'로 바꿉니다 (확장자가 server.jar.jar가 되지 않게 주의!).",
                "이 앱 폴더 안의 'server/' 폴더로 옮깁니다. (올바른 경로: server/server.jar)",
                "크로스플레이를 위해 Geyser-Spigot.jar와 Floodgate-Spigot.jar도 'server/plugins/'에 함께 넣어주세요.",
            ],
            quick_action="open_guide",
            quick_label="필수 준비물 가이드(.txt) 보기",
            raw_summary=summary_line,
        )

    # 7. Wrong JAR type / Forge or Fabric mod placed improperly
    if (
        tag_low == "wrong_jar_type"
        or "no main manifest attribute" in low
        or "fabric.mod.json" in low
        or "mods.toml" in low
        or "플러그인 파일을 server.jar로" in low
    ):
        return _make_result(
            "wrong_jar_type",
            "잘못된 .jar 파일 배치 (플러그인/모드 혼동)",
            "CRITICAL",
            "실행용 PaperMC server.jar 자리에 플러그인/모드 파일이 들어갔거나, Forge/Fabric 모드를 server/plugins/에 잘못 넣었습니다.",
            [
                "server/server.jar 자리에는 반드시 PaperMC 공식 사이트에서 받은 서버 코어 파일만 넣어야 합니다 (보통 수십 MB).",
                "Geyser-Spigot.jar, Floodgate-Spigot.jar 등 플러그인은 'server/plugins/' 폴더 안에 넣으세요.",
                "Forge/Fabric/NeoForge용 클라이언트 모드(.jar)는 Paper 서버와 호환되지 않으므로 server/plugins/에서 제거하세요.",
            ],
            quick_action="open_guide",
            quick_label="준비물 가이드 확인",
            raw_summary=summary_line,
        )

    # 8. server.jar corrupt / invalid jarfile
    if "invalid or corrupt jarfile" in low or "corrupt_jar" in tag_low:
        return _make_result(
            "server_jar_corrupt",
            "server.jar 손상 또는 잘못된 파일",
            "CRITICAL",
            "server/server.jar 파일이 다운로드 도중 깨졌거나, 실행용 서버 코어 대신 HTML 오류 페이지가 저장되어 있습니다.",
            [
                "server/server.jar의 파일 크기를 확인하세요. 정상 PaperMC 파일은 보통 수십 MB 이상입니다.",
                "기존 server/server.jar를 삭제하고 PaperMC 공식 사이트에서 다시 다운로드하세요.",
                "파일명이 'server.jar'인지, 압축을 푼 상태가 아닌 .jar 원본 그대로인지 확인하세요.",
            ],
            quick_action="open_guide",
            quick_label="준비물 가이드 확인",
            raw_summary=summary_line,
        )

    # 9. EULA not accepted
    if "you need to agree to the eula" in low or "eula_update" in tag_low or "eula=false" in low:
        return _make_result(
            "eula_not_agreed",
            "마인크래프트 EULA 동의 필요",
            "WARN",
            "server/eula.txt 파일이 없거나 eula=false로 되어 있어 서버가 실행을 거부했습니다.",
            [
                "아래 [EULA 자동 동의] 버튼을 누르면 server/eula.txt를 자동으로 eula=true로 변경합니다.",
                "직접 수정하려면 server/eula.txt를 메모장으로 열고 eula=false 를 eula=true 로 바꾼 뒤 저장하세요.",
                "수정 후 대시보드에서 [▶ 서버 시작]을 다시 클릭하세요. (약관: https://aka.ms/MinecraftEULA)",
            ],
            quick_action="fix_eula",
            quick_label="EULA 자동 동의 (eula=true)",
            raw_summary=summary_line,
        )

    # 10. Bedrock / Geyser UDP port conflict or bind failure
    if ("19132" in low or "unable to start geyser" in low or "failed to bind to udp" in low) and (
        "bind" in low or "address already in use" in low or "in use" in low or "unable to start" in low or "10048" in low
    ):
        return _make_result(
            "bedrock_port_in_use",
            "모바일(Bedrock) 포트 UDP 19132 충돌",
            "ERROR",
            "모바일 접속용 UDP 19132 포트를 다른 프로그램(중복 실행된 마크 서버/Geyser 등)이 이미 사용 중입니다.",
            [
                "작업 관리자(Ctrl+Shift+Esc)에서 실행 중인 다른 java.exe나 마인크래프트 서버 창이 있다면 모두 안전 종료하세요.",
                "firewall.bat을 우클릭 → [관리자 권한으로 실행]으로 UDP 19132 · TCP 19132 허용 규칙을 다시 등록하세요.",
                "VPN/보안 프로그램이나 Hyper-V가 19132 포트를 점유하고 있지 않은지 확인하세요.",
                "필요 시 server/plugins/Geyser-Spigot/config.yml의 bedrock.port를 다른 포트(예: 19133)로 변경할 수 있습니다.",
            ],
            quick_action="open_diag_tab",
            quick_label="포트·환경 자동 진단",
            raw_summary=summary_line,
        )

    # 11. Panel port 8787 / mobile bridge port 8765 conflict
    if "8787" in low and ("사용 중" in low or "already in use" in low or "10048" in low or "oserror" in low or "winerror" in low):
        return _make_result(
            "panel_port_in_use",
            "제어 패널 포트(8787) 사용 중",
            "WARN",
            "PC 대시보드(viewer.py)가 쓰는 8787 포트를 다른 프로그램이 이미 쓰고 있습니다.",
            [
                f"브라우저 주소창에 http://127.0.0.1:{PANEL_PORT}/dashboard.html 을 열어 이미 실행 중인 패널이 있는지 먼저 확인하세요.",
                "이미 패널이 떠 있다면 새로 켤 필요 없이 그 창을 쓰면 됩니다.",
                "다른 프로그램이 8787을 쓰고 있다면 viewer.py가 다음 빈 포트(8788~)로 자동으로 열거나, --port 8790 처럼 빈 포트를 직접 지정하세요.",
            ],
            raw_summary=summary_line,
        )

    if "8765" in low and ("사용 중" in low or "already in use" in low or "10048" in low or "oserror" in low or "winerror" in low):
        return _make_result(
            "bridge_port_in_use",
            "모바일 브리지 포트(8765) 사용 중",
            "WARN",
            "휴대폰 리모컨 브리지(mobile_bridge.py)가 쓰는 8765 포트를 이미 다른 창(브리지)이 사용하고 있습니다.",
            [
                "이미 모바일앱_실행.bat(브리지) 창이 하나 떠 있다면 그 창의 주소와 PIN을 그대로 사용하세요. 창은 하나만 남기세요.",
                f"PC 대시보드(viewer.py)는 이제 {PANEL_PORT} 포트를 쓰므로 브리지와 동시에 켜도 충돌하지 않습니다.",
                "기존 브리지 창을 닫은 뒤 다시 실행하세요. (작업 관리자에서 남은 python.exe 확인)",
            ],
            raw_summary=summary_line,
        )

    # 12. Java server TCP port already in use
    if (
        tag_low == "port_in_use"
        or "failed to bind to port" in low
        or "address already in use" in low
        or ("이미 사용 중입니다" in low and "포트" in low)
        or "errno 10048" in low
    ):
        clues = []
        pm = re.search(r"(?:port|포트)\s*:?\s*(\d{2,5})", blob, re.IGNORECASE)
        port_num = pm.group(1) if pm else "25565"
        clues.append(f"충돌 의심 포트: {port_num}")
        return _make_result(
            "port_in_use",
            f"서버 포트 {port_num} 중복 사용 (이미 실행 중)",
            "ERROR",
            f"이미 다른 마인크래프트 서버(java.exe)나 프로그램이 포트 {port_num}을 사용 중이어서 새 서버를 열 수 없습니다.",
            [
                "먼저 이미 열려 있는 다른 서버 콘솔 창에 'stop'을 입력해 정상 종료하세요.",
                f"남아 있는 프로세스를 찾으려면 cmd에서  netstat -ano | findstr {port_num}  를 입력해 맨 오른쪽 PID 번호를 확인하세요.",
                "작업 관리자 [세부 정보] 탭에서 해당 PID의 java.exe를 종료하거나, 꼭 필요한 경우에만  taskkill /PID 번호 /F  로 정리하세요.",
                "다른 서버를 동시에 돌려야 한다면 server/server.properties의 server-port 값을 25566 등으로 변경하세요.",
            ],
            clues=clues,
            quick_action="open_diag_tab",
            quick_label="포트 상태 다시 진단",
            raw_summary=summary_line,
        )

    # 12-1. Bedrock 26.60+ NetherNet 접속 오류 (Terracotta / Door / NetherNet)
    code_m = re.search(r"initialconnection\s*[-_ ]?\s*(\d+)", low)
    conn_code = code_m.group(1) if code_m else ""
    if (
        "terracotta" in low
        or "door" in low and ("initialconnection" in low or "nethernet" in low)
        or "initialconnection" in low
        or "unsupportedtransport" in low
        or "nethernetice" in low
        or "nethernetdatachannelclosed" in low
        or "legacydisconnect" in low
        or "nethernet" in low
        or "raknet-only transport has now been removed" in low
    ):
        clues = [f"InitialConnection-{conn_code}"] if conn_code else []
        if "raknet-only" in low or "raknet 전용" in low:
            clues.append("Geyser 로그: RakNet-only transport removed")
        if conn_code == "83" or "nethernetice" in low or ("door" in low and "initialconnection-149" not in low):
            return _make_result(
                "nethernet_door",
                "모바일 Door 오류 (InitialConnection-83 · UDP 막힘/공유기 NAT)",
                "ERROR",
                "Bedrock 26.60+ NetherNet 의 서버 찾기(TCP 19132)는 통과했지만, 게임 통신(UDP 19132)이 서버까지 닿지 못했습니다. UDP 차단 또는 공유기(NAT) 뒤에서 주소를 잘못 알려주는 경우입니다.",
                [
                    "firewall.bat 을 [관리자 권한으로 실행]해 TCP 19132 와 UDP 19132 를 둘 다 허용하세요. (remove_firewall.bat 후 다시 실행 권장)",
                    "공유기 포트포워딩에서 TCP 19132 와 UDP 19132 를 모두 같은 번호로 열고, playit.gg Bedrock 터널도 TCP+UDP 를 함께 쓰세요.",
                    "공유기(NAT) 뒤라면 server\\plugins\\Geyser-Spigot\\config.yml 의 bedrock.signaling.advertise-addresses 에 \"내 공인 IP:19132\" 를 적고 재시작하세요 (stun-discovery: true 유지).",
                    "서버 재시작 후 콘솔에 'Built-in signaling started on http://0.0.0.0:19132' 가 나오는지 확인하고, 모바일은 모바일 데이터(LTE/5G)로도 한 번 시험해 보세요.",
                ],
                clues=clues,
                quick_action="fix_geyser",
                quick_label="Geyser NetherNet 자동 수정",
                raw_summary=summary_line,
            )
        if conn_code == "122" or "nethernetdatachannelclosed" in low:
            return _make_result(
                "nethernet_122",
                "모바일 NetherNet 연결 끊김 (InitialConnection-122)",
                "ERROR",
                "시그널링으로 연결이 열렸다가 데이터 채널이 끊겼습니다. 구버전 Geyser(빌드 1273 미만, 특히 Alpine/musl 환경) 또는 서버 측 타임아웃·방화벽 문제입니다.",
                [
                    "Geyser-Spigot.jar 를 최신 빌드로 교체하세요 (Bedrock 26.60+ → 빌드 1273 이상, 26.70+ → 빌드 1326 이상).",
                    "server\\plugins\\Geyser-Spigot\\config.yml 의 bedrock.transport 가 nethernet 인지 확인하고 서버를 재시작하세요.",
                    "Docker/Alpine 이미지라면 glibc 기반 이미지(예: java25)로 바꾸거나 최신 Geyser 로그를 확인하세요.",
                    "latest.log 에서 'NetherNetServerChannel' · 'timed out during handshake' · 'disconnect' 메시지가 반복되는지 확인하세요.",
                ],
                clues=clues,
                quick_action="fix_geyser",
                quick_label="Geyser NetherNet 자동 수정",
                raw_summary=summary_line,
            )
        if conn_code == "13" or "legacydisconnect" in low or ("nethernet" in low and "응답 없음" in blob):
            return _make_result(
                "nethernet_13",
                "모바일 NetherNet 응답 없음 (InitialConnection-13)",
                "ERROR",
                "NetherNet 과 RakNet 모두 서버에서 응답이 없었습니다. 주소/포트가 틀렸거나, 서버가 꺼져 있거나, TCP·UDP 19132 가 둘 다 막혀 있는 경우입니다.",
                [
                    "모바일 서버 주소를 다시 확인하세요: https:// 나 앞뒤 공백 없이 'IP 또는 도메인'과 포트 19132만 입력합니다.",
                    "PC에서 서버가 실행 중이고 콘솔에 Geyser(NetherNet) 가 켜졌는지(latest.log) 확인하세요.",
                    "firewall.bat 관리자 실행 + 공유기 포트포워딩에서 TCP 19132 와 UDP 19132 를 둘 다 열었는지 확인하세요.",
                    "Geyser 를 최신 빌드로 올리고 config.yml 의 bedrock.transport 가 nethernet 인지 확인하세요.",
                    "iPhone/iPad 에서만 이 오류가 나면 HTTPS 시그널링이 필요한 환경일 수 있습니다(같은 네트워크의 안드로이드/PC 로 먼저 시험).",
                ],
                clues=clues,
                quick_action="open_diag_tab",
                quick_label="포트·환경 자동 진단",
                raw_summary=summary_line,
            )
        if "raknet-only" in low and "removed" in low:
            return _make_result(
                "raknet_transport_removed",
                "Geyser RakNet 전송 제거됨 — transport: nethernet 필요",
                "ERROR",
                "최신 Geyser 는 RakNet 전용 전송을 제거했습니다. config.yml 이 여전히 raknet 이면 Bedrock 26.60+ 접속이 거부됩니다.",
                [
                    "아래 [Geyser floodgate 자동 수정] 버튼을 누르거나 config.yml 의 bedrock.transport 를 nethernet 으로 바꾸세요.",
                    "같은 번호의 TCP 19132(NetherNet 시그널링) 와 UDP 19132(게임) 를 방화벽·공유기에서 둘 다 여세요.",
                    "서버를 [안전 재시작]하고 콘솔에 'Built-in signaling started on http://0.0.0.0:19132' 가 나오는지 확인하세요.",
                ],
                clues=clues,
                quick_action="fix_geyser",
                quick_label="Geyser NetherNet 자동 수정",
                raw_summary=summary_line,
            )
        return _make_result(
            "nethernet_terracotta",
            "모바일 Terracotta 오류 (InitialConnection-149 · NetherNet 미지원/TCP 차단)",
            "CRITICAL",
            "Bedrock 26.60+ 는 NetherNet 으로만 접속합니다. Geyser 가 구버전이거나(구버전 raknet 설정) bedrock.transport 가 nethernet 이 아니거나, TCP 19132 시그널링 포트가 막혀 있으면 이 오류가 납니다.",
            [
                "Geyser-Spigot.jar 를 최신 빌드로 교체하세요. (Bedrock 26.60+는 빌드 1273 이상, 26.70+는 빌드 1326 이상 필요)",
                "server\\plugins\\Geyser-Spigot\\config.yml 의 bedrock: 아래에 transport: nethernet · webrtc-port: 0 · signaling(mode: builtin, stun-discovery: true) 를 넣으세요. 아래 [Geyser floodgate 자동 수정] 버튼도 transport 를 nethernet 으로 고칩니다.",
                "firewall.bat 을 [관리자 권한으로 실행]해 TCP 19132 와 UDP 19132 를 둘 다 허용하고, 공유기·클라우드 방화벽에서도 TCP 19132 와 UDP 19132 를 모두 열세요.",
                "서버를 [안전 재시작]한 뒤 콘솔에 'Built-in signaling started on http://0.0.0.0:19132' 가 뜨는지 확인하세요.",
                "플레이어는 서버 주소를 IP/도메인과 포트 19132 로 다시 입력하고(https://·공백 금지), 계속되면 Show details 의 InitialConnection 번호(83·13·122)를 확인하세요.",
            ],
            clues=clues,
            quick_action="fix_geyser",
            quick_label="Geyser NetherNet 자동 수정",
            raw_summary=summary_line,
        )

    # 13. Out of Memory (OOM)
    if (
        "outofmemoryerror" in low
        or "java heap space" in low
        or "gc overhead limit exceeded" in low
        or "cannot allocate memory" in low
        or exit_code in (137, -9)
    ):
        return _make_result(
            "oom_memory",
            "메모리(RAM) 부족으로 서버 중단",
            "CRITICAL",
            "서버에 할당한 JVM 힙 메모리가 부족하거나 PC 전체 물리 RAM이 한계에 도달했습니다.",
            [
                "아래 [저전력 모드 (Eco)로 전환] 버튼을 눌러 RAM 사용량(-Xmx3G)과 시야 거리(view-distance=6)를 즉시 줄이세요.",
                "크롬 탭, 다른 게임, 동영상 편집기 등 메모리를 많이 쓰는 프로그램을 닫아 여유 RAM을 확보하세요.",
                "청크를 과도하게 생성하는 플러그인이나 몹 농장/엔티티가 많으면 엔티티 제한 설정을 확인하세요.",
                "서버를 [안전 재시작]해야 변경된 모드(RAM/시야)가 JVM에 반영됩니다.",
            ],
            quick_action="switch_eco",
            quick_label="저전력(Eco) 모드로 전환",
            raw_summary=summary_line,
        )

    # 14. World session.lock
    if "session.lock" in low or "already locked by another process" in low:
        return _make_result(
            "world_session_lock",
            "월드 잠금(session.lock) 충돌",
            "ERROR",
            "이전 서버 프로세스가 아직 꺼지지 않았거나 비정상 종료되어 월드 잠금 파일이 남아 있습니다.",
            [
                "작업 관리자에서 실행 중인 java.exe가 없는지 먼저 확인하세요. (두 서버가 같은 월드를 동시에 열면 월드가 망가집니다!)",
                "java.exe가 완전히 종료된 상태에서 server/world/session.lock (및 world_nether, world_the_end 안의 session.lock)을 삭제하세요.",
                "그 다음 대시보드에서 [▶ 서버 시작]을 누르세요.",
            ],
            raw_summary=summary_line,
        )

    # 15. Mojang / Microsoft session auth failure
    if (
        "failed to verify username" in low
        or "authentication servers are down" in low
        or "invalid session" in low
    ):
        return _make_result(
            "mojang_auth",
            "정품 계정 인증(Mojang/Microsoft 세션) 실패",
            "WARN",
            "접속자의 정품 로그인 세션이 만료되었거나, 서버 PC가 Mojang 인증 서버에 연결하지 못했습니다.",
            [
                "PC 접속자라면 마인크래프트 런처를 완전히 껐다 켜고 다시 로그인하세요.",
                "모바일(Bedrock) 유저라면 Geyser auth-type이 floodgate인지 확인하고 Floodgate-Spigot.jar 설치 여부를 점검하세요.",
                "서버 PC의 인터넷 연결과 방화벽/보안 프로그램 차단 여부도 확인하세요.",
            ],
            quick_action="fix_geyser",
            quick_label="Geyser floodgate 자동 수정",
            raw_summary=summary_line,
        )

    # 16. Geyser / Floodgate auth error
    if (
        ("geyser" in low and ("auth-type" in low or "floodgate" in low or "key.pem" in low or "authenticate" in low or "invalid login" in low))
        or "geyser_config" in tag_low
    ):
        return _make_result(
            "geyser_auth",
            "Geyser / Floodgate 모바일 인증 설정 오류",
            "ERROR",
            "Geyser의 auth-type이 floodgate가 아니거나 Floodgate 플러그인/인증 키(key.pem)가 누락·불일치합니다.",
            [
                "server/plugins/ 폴더에 Geyser-Spigot.jar 와 Floodgate-Spigot.jar 두 파일이 모두 있는지 확인하세요.",
                "아래 [Geyser floodgate 자동 수정] 버튼을 눌러 config.yml의 auth-type을 floodgate로 고치세요.",
                "수정 후 서버를 반드시 [안전 재시작]하세요.",
                "key.pem 오류가 나면 Floodgate 폴더의 key.pem을 확인하고 두 플러그인을 모두 최신 버전으로 업데이트하세요.",
            ],
            quick_action="fix_geyser",
            quick_label="Geyser floodgate 자동 수정",
            raw_summary=summary_line,
        )

    # 17. Client/Server version mismatch
    if (
        "outdated client" in low
        or "outdated server" in low
        or "unsupported protocol" in low
        or "bedrock client version" in low
        or "incompatible client" in low
        or "not supported by geyser" in low
    ):
        return _make_result(
            "version_mismatch",
            "마인크래프트 게임 버전 불일치",
            "WARN",
            "접속하려는 PC 또는 모바일 마인크래프트 버전과 서버(또는 Geyser) 지원 버전이 다릅니다.",
            [
                "모바일 마크가 자동 업데이트된 경우: Geyser-Spigot.jar 와 Floodgate-Spigot.jar 를 최신 빌드로 교체하세요.",
                "PC 버전이 다른 경우: server/plugins/ 폴더에 ViaVersion (및 구버전 허용 시 ViaBackwards)을 추가하세요.",
                "플러그인 교체 후에는 반드시 서버를 [안전 재시작]하세요.",
            ],
            quick_action="open_mods_tab",
            quick_label="플러그인 안내 탭 열기",
            raw_summary=summary_line,
        )

    # 18. Plugin load / dependency / class error
    if (
        "could not load 'plugins" in low
        or "unknowndependencyexception" in low
        or "invalidpluginexception" in low
        or "ambiguous plugin name" in low
        or "noclassdeffounderror" in low
        or "classnotfoundexception" in low
    ):
        clues = []
        pm = re.search(r"plugins[\\/]+([^'\"\s]+\.jar)", blob, re.IGNORECASE)
        if pm:
            clues.append(f"문제 의심 플러그인: {pm.group(1)}")
        dm = re.search(r"Unknown dependency:\s*([A-Za-z0-9_.-]+)", blob, re.IGNORECASE)
        if dm:
            clues.append(f"누락된 선행(의존) 플러그인: {dm.group(1)}")
        return _make_result(
            "plugin_error",
            "플러그인 로딩 실패 / 의존성 또는 호환 문제",
            "ERROR",
            "server/plugins/ 폴더 안의 플러그인에 선행 플러그인이 빠졌거나, Paper 서버 버전과 맞지 않거나, 중복/모드 파일이 들어갔습니다.",
            [
                "Forge/Fabric용 모드(.jar)는 Paper 서버에서 실행되지 않습니다. 해당 파일이라면 server/plugins/에서 제거하세요.",
                "누락된 선행 플러그인(예: Vault, ProtocolLib, Floodgate 등)이 안내되면 함께 설치하세요.",
                "같은 플러그인의 구버전+신버전이 동시에 있으면 구버전을 삭제하세요.",
                "대시보드 [7. 자동 진단 & 해결 도우미]를 실행하면 손상/중복/모드 혼입 .jar를 자동 검사합니다.",
            ],
            clues=clues,
            quick_action="open_diag_tab",
            quick_label="플러그인 정밀 진단",
            raw_summary=summary_line,
        )

    # 19. World corruption / chunk IO
    if (
        "failed to load chunk" in low
        or "chunk io" in low
        or "corrupt chunk" in low
        or "failed to read level.dat" in low
        or "datafixer" in low
        or "world_corrupt" in tag_low
    ):
        return _make_result(
            "world_corrupt",
            "월드 데이터(청크/level.dat) 손상 의심",
            "CRITICAL",
            "강제 종료(X 버튼), 전원 차단, 디스크 오류 등으로 월드 파일 일부가 손상되었을 수 있습니다.",
            [
                "먼저 대시보드에서 [■ 안전 종료 (stop)]로 서버를 완전히 멈추세요.",
                "[4. 백업·복원 & 웹훅] 탭으로 이동해 가장 최근의 정상 월드 백업을 복원하세요.",
                "복원 시 기존 월드는 'server/world_before_restore'에 안전하게 따로 보관됩니다.",
                "백업이 없다면 server/world/level.dat_old를 확인하거나 문제 청크 복구 도구 사용을 검토하세요.",
            ],
            quick_action="open_backup_tab",
            quick_label="백업·복원 탭 열기",
            raw_summary=summary_line,
        )

    # 20. Watchdog / Lag / Freeze
    if (
        "watchdog_circuit_open" in tag_low
        or "server has not responded for" in low
        or "can't keep up!" in low
        or "ticking entity" in low
        or "restart_timeout" in tag_low
        or "30초 내 종료되지 않아" in low
    ):
        return _make_result(
            "lag_watchdog",
            "서버 과부하·응답 지연 또는 반복 크래시",
            "WARN" if "can't keep up!" in low else "CRITICAL",
            "CPU/RAM 부하, 무거운 플러그인, 과도한 엔티티/청크 생성 때문에 서버가 제때 응답하지 못하거나 반복 크래시되었습니다.",
            [
                "아래 [저전력 모드 (Eco)로 전환] 버튼으로 시야 거리·연산 거리를 낮춰 부하를 줄이세요.",
                "콘솔에서 'tps'를 입력해 틱 속도(20.0이 정상)가 떨어졌는지 확인하세요.",
                "최근 추가한 플러그인이 있다면 잠시 server/plugins/ 밖으로 빼고 다시 테스트하세요.",
                "반복 크래시(Watchdog 중단) 상태라면 [6. 로그 & 오류 리포트]에서 직전 서버 오류 리포트를 먼저 확인하세요.",
            ],
            quick_action="switch_eco",
            quick_label="저전력(Eco) 모드로 전환",
            raw_summary=summary_line,
        )

    # 21. Disk full
    if "no space left on device" in low or "errno 28" in low or "not enough space on the disk" in low or "디스크 공간" in low:
        return _make_result(
            "disk_full",
            "저장공간(디스크) 부족",
            "CRITICAL",
            "PC 드라이브 여유 공간이 가득 차서 월드 저장, 백업 생성, 로그 기록을 할 수 없습니다.",
            [
                "불필요한 대용량 파일이나 휴지통을 비워 최소 2GB 이상의 여유 공간을 확보하세요.",
                "backups/ 폴더에 오래된 대형 백업이 많다면 일부를 다른 드라이브로 이동하거나 정리하세요.",
                "공간을 확보한 뒤 서버를 재시작하고 수동 백업이 정상 생성되는지 확인하세요.",
            ],
            raw_summary=summary_line,
        )

    # 22. Read-only / Permission / access denied / OneDrive lock
    if (
        "permissionerror" in low
        or "access is denied" in low
        or "errno 13" in low
        or "액세스가 거부" in blob
        or "read-only file system" in low
        or "filesystemexception" in low
    ):
        return _make_result(
            "permission_denied",
            "파일 쓰기 권한 거부 / 읽기 전용 또는 파일 잠김",
            "ERROR",
            "폴더가 Program Files/OneDrive 안에 있거나, 읽기 전용 속성이 걸렸거나, 백신·메모장이 파일을 붙잡고 있습니다.",
            [
                "이 폴더를 C:\\mc_server\\ 처럼 권한 제한과 동기화가 없는 경로로 옮기세요.",
                "server.properties, eula.txt, config.yml 등을 열어둔 메모장/편집기가 있다면 닫으세요.",
                "OneDrive 동기화 중이라면 일시 중지하거나 동기화 제외 폴더로 옮기고, 폴더 속성의 '읽기 전용' 체크를 확인하세요.",
                "백신이 차단한 경우 해당 폴더를 백신 예외 목록에 추가하세요.",
            ],
            raw_summary=summary_line,
        )

    # 23. Discord Webhook failure
    if "discord_webhook" in tag_low or ("discord" in low and ("실패" in low or "401" in low or "403" in low or "404" in low or "urlerror" in low)):
        clues = []
        hm = re.search(r"\b(400|401|403|404|429|5\d\d)\b", blob)
        if hm:
            status = hm.group(1)
            hint_map = {
                "400": "요청 형식 오류",
                "401": "잘못된 웹훅 토큰",
                "403": "웹훅 접근 차단",
                "404": "삭제되었거나 잘못된 웹훅 URL",
                "429": "요청 과다(잠시 후 재시도)",
            }
            clues.append(f"HTTP 상태 코드 {status}: {hint_map.get(status, 'Discord 서버 오류')}")
        return _make_result(
            "discord_webhook",
            "Discord 웹훅 알림 전송 실패",
            "WARN",
            "Discord 웹훅 URL이 잘못되었거나, 채널에서 웹훅이 삭제되었거나, 인터넷 연결이 막혀 있습니다.",
            [
                "Discord 채널 설정 → 연동 → 웹훅에서 URL을 새로 복사해 [4. 백업·복원 & 웹훅]에 다시 저장하세요.",
                "URL이 https://discord.com/api/webhooks/ 로 시작하는지 확인하세요 (앞뒤 공백 제거).",
                "서버가 인터넷에 정상 연결되어 있는지, 보안 프로그램이 HTTPS 연결을 막지 않는지 확인하세요.",
            ],
            clues=clues,
            quick_action="open_backup_tab",
            quick_label="웹훅 설정 탭 열기",
            raw_summary=summary_line,
        )

    # 24. Resource pack converter errors
    if "converter" in tag_low or "file is not a zip file" in low or "badzipfile" in low or "안전하지 않은 경로 감지" in blob:
        if "안전하지 않은 경로" in blob:
            return _make_result(
                "zip_slip_blocked",
                "위험한 압축 경로(Zip Slip) 차단됨",
                "ERROR",
                "리소스팩 또는 백업 .zip 내부에 상위 폴더(../)로 빠져나가는 비정상 경로가 있어 보안상 차단했습니다.",
                [
                    "출처가 확실하지 않은 .zip 파일을 즉시 삭제하세요.",
                    "정상적인 공식 배포 리소스팩 .zip 파일만 java_packs/에 넣어 다시 변환하세요.",
                ],
                raw_summary=summary_line,
            )
        return _make_result(
            "converter_error",
            "리소스팩(.zip) 변환 실패",
            "WARN",
            "java_packs/ 안의 파일이 손상되었거나 실제 ZIP 포맷이 아니며, .jar 모드는 변환할 수 없습니다.",
            [
                "파일이 정상적으로 압축이 풀리는 Minecraft Java 리소스팩(.zip)인지 윈도우 탐색기에서 먼저 열어 확인하세요.",
                "확장자만 .zip으로 바꾼 파일이나 .rar/.7z 파일은 압축을 푼 뒤 다시 표준 .zip으로 묶어야 합니다.",
                "Forge/Fabric 모드(.jar)는 모바일 애드온(.mcaddon)으로 자동 변환할 수 없습니다.",
            ],
            quick_action="open_mods_tab",
            quick_label="리소스팩 변환 탭 열기",
            raw_summary=summary_line,
        )

    # 25. JSON config parse failure
    if "config_load" in tag_low or "jsondecodeerror" in low or ("panel_config.json" in low and ("읽기 실패" in low or "파싱 실패" in low)):
        return _make_result(
            "config_corrupt",
            "패널 설정 파일(panel_config.json) 손상",
            "WARN",
            "panel_config.json 파일 내용이 잘못 수정되었거나 비정상 종료 중 깨졌습니다.",
            [
                "메모장으로 열어 수정했다면 쉼표(,)와 따옴표(\")가 올바른지 확인하세요.",
                "가장 간단한 해결법: panel_config.json을 삭제하고 제어 패널을 다시 실행한 뒤 설정을 저장하면 새 파일이 자동 생성됩니다.",
            ],
            raw_summary=summary_line,
        )

    # 26. Backup / restore failures
    if "backup_restore" in tag_low or "backup_create" in tag_low:
        return _make_result(
            "backup_error",
            "월드 백업 또는 복원 실패",
            "ERROR",
            "백업 파일(.zip)이 손상되었거나, 서버가 켜진 상태에서 파일이 잠겨 있거나, 디스크 공간이 부족할 수 있습니다.",
            [
                "복원할 때는 반드시 먼저 [■ 안전 종료 (stop)]로 서버를 완전히 종료하세요.",
                "드라이브 여유 공간이 충분한지 확인하세요.",
                "문제가 된 백업 파일 대신 바로 이전 날짜의 정상 백업으로 복원을 시도하세요.",
            ],
            quick_action="open_backup_tab",
            quick_label="백업·복원 탭 열기",
            raw_summary=summary_line,
        )

    # 27. Encoding / Unicode errors
    if "unicodedecodeerror" in low or "unicodeencodeerror" in low or "'cp949'" in low or "'charmap'" in low:
        return _make_result(
            "encoding_error",
            "문자 인코딩(한글/UTF-8) 오류",
            "WARN",
            "Windows 기본 인코딩(CP949)과 파일/콘솔의 UTF-8 인코딩이 충돌했습니다.",
            [
                "start_all.bat으로 실행해 chcp 65001(UTF-8) 환경이 적용되도록 하세요.",
                "폴더 경로나 플러그인 설정 파일명에 특수 기호나 이모지가 있다면 영문/숫자로 단순화하세요.",
                "계속 발생하면 폴더를 C:\\mc_server\\ 같은 영문 경로로 옮기는 것을 권장합니다.",
            ],
            raw_summary=summary_line,
        )

    # 28. Python missing module
    if "modulenotfounderror" in low or "no module named" in low:
        clues = []
        mm = re.search(r"No module named ['\"]([^'\"]+)['\"]", blob, re.IGNORECASE)
        mod = mm.group(1) if mm else ""
        if mod:
            clues.append(f"누락된 Python 모듈: {mod}")
        pip_pkg = "pillow" if mod == "PIL" else ("pywebview" if mod == "webview" else mod)
        opt = mod in ("psutil", "qrcode", "PIL", "webview")
        return _make_result(
            "python_module_missing",
            f"Python 부가 모듈 누락 ({mod or '확인 필요'})",
            "WARN",
            "선택 기능(CPU/RAM 측정, 자체 QR 코드, 독립 창)에 쓰이는 Python 패키지가 설치되어 있지 않습니다." if opt else "앱 실행에 필요한 내부 Python 파일 또는 모듈을 찾을 수 없습니다.",
            [
                "이 패키지는 선택 사항이며, 없어도 핵심 기능은 작동합니다." if opt else "압축(.zip) 안의 error_advisor.py 등 모든 .py 파일이 같은 폴더에 풀렸는지 확인하세요.",
                f"필요하다면 cmd에서  pip install {pip_pkg}  명령어를 실행해 설치하세요." if (pip_pkg and opt) else "Python이 정상 설치되어 있는지 'python --version'으로 확인하세요.",
            ],
            clues=clues,
            raw_summary=summary_line,
        )

    # 29. Network timeout / DNS / offline
    if any(k in low for k in ("timed out", "connection refused", "gaierror", "10060", "10061", "name or service not known", "network is unreachable")):
        return _make_result(
            "network_error",
            "네트워크 연결 또는 시간 초과 오류",
            "WARN",
            "인터넷 연결이 끊어졌거나, 방화벽/공유기/DNS가 요청을 차단해 응답이 오지 않았습니다.",
            [
                "PC의 인터넷 연결 상태를 확인하세요.",
                "외부 접속 문제라면 firewall.bat을 [관리자 권한으로 실행]하고 공유기 포트포워딩(TCP 25565 / UDP 19132 / TCP 19132)을 점검하세요.",
                "이중 공유기 환경이거나 포트포워딩이 막혀 있다면 Playit.gg 무료 터널링을 사용하세요.",
            ],
            raw_summary=summary_line,
        )

    # 30. Generic MC server crash
    if tag_low == "mc_server_crash" or (exit_code is not None and exit_code != 0 and "launcher" not in tag_low):
        clues = [f"서버 종료 코드: {exit_code}"] if exit_code is not None else []
        if exit_code == 1:
            clues.append("코드 1: 보통 EULA 미동의, 포트 충돌, 설정 문법 오류, 플러그인 치명 오류에서 발생합니다.")
        elif exit_code in (-1073740791, 3221226505):
            clues.append("코드 -1073740791: 그래픽/네이티브 충돌 또는 메모리 한계 가능성이 있습니다.")
        return _make_result(
            "mc_server_crash",
            f"마인크래프트 서버 비정상 종료 (코드 {exit_code if exit_code is not None else '?'})",
            "CRITICAL",
            "서버가 안전 종료(stop) 명령 없이 도중에 강제 종료되었습니다.",
            [
                "[6. 로그 & 오류 리포트] 탭에서 이 리포트 하단의 [오류 직전 마인크래프트 서버 로그] 마지막 10~20줄을 확인하세요.",
                "server/crash-reports/ 폴더에 새로 생긴 최신 .txt 파일에도 Java 스택트레이스가 남아 있습니다.",
                "최근 추가/수정한 플러그인이나 server.properties 변경 사항이 있다면 되돌린 뒤 다시 시작하세요.",
                "[7. 자동 진단 & 해결 도우미] 탭에서 [전체 환경 자동 진단 실행]을 눌러 환경 문제를 먼저 걸러내세요.",
            ],
            clues=clues,
            quick_action="open_logs_tab",
            quick_label="로그·오류 리포트 확인",
            raw_summary=summary_line,
        )

    # 31. Launcher exit error
    if "launcher" in tag_low:
        clues = [f"종료 코드: {exit_code}"] if exit_code is not None else []
        return _make_result(
            "launcher_crash",
            "런처(viewer.py) 비정상 종료",
            "CRITICAL",
            "제어 패널(viewer.py)이 실행 도중 오류로 종료되었습니다.",
            [
                "logs/app_activity_오늘날짜.txt 의 맨 마지막 줄과 logs/error_reports/의 최신 리포트를 열어 원인을 확인하세요.",
                "cmd에서  python viewer.py  (또는  py -3 viewer.py )를 직접 실행해 화면에 뜨는 영문 오류 메시지를 확인하세요.",
                "압축(.zip) 파일 안에서 바로 실행했거나 파일 일부가 빠지지 않았는지 확인하세요.",
            ],
            clues=clues,
            quick_action="open_diag_tab",
            quick_label="환경 자동 진단",
            raw_summary=summary_line,
        )

    # 32. Frontend JS error
    if tag_low == "frontend_js":
        return _make_result(
            "frontend_js_error",
            "웹 대시보드 화면(JavaScript) 오류",
            "WARN",
            "브라우저에서 dashboard.html을 표시하는 도중 스크립트 오류가 감지되었습니다.",
            [
                "브라우저에서 Ctrl + F5 (강력 새로고침)를 눌러 캐시를 비우고 다시 불러오세요.",
                "브라우저 확장 프로그램(광고 차단기 등)이 127.0.0.1 로컬 스크립트를 막지 않는지 확인하세요.",
                "계속 반복되면 [6. 로그 & 오류 리포트]에서 error_*_frontend_js.txt 내용을 확인하세요.",
            ],
            quick_action="open_logs_tab",
            quick_label="오류 리포트 보기",
            raw_summary=summary_line,
        )

    # 33. Fallback for unknown errors
    return _make_result(
        "unknown_error",
        "세부 원인 확인 필요 (자동 분석 일반 안내)",
        "ERROR",
        "정확히 일치하는 알려진 오류 패턴은 아니지만, 오류 상세 정보와 직전 로그가 함께 저장되었습니다.",
        [
            "이 리포트의 [상세 트레이스백]과 [오류 직전 로그]에서 'Caused by:', 'ERROR', 'Exception'이 붙은 첫 줄을 확인하세요.",
            "방금 바꾼 설정(server.properties, 플러그인 추가, 모드 변경)이 있다면 되돌리고 다시 시도하세요.",
            "[7. 자동 진단 & 해결 도우미]에서 [전체 환경 자동 진단 실행]을 눌러 기본 준비물 누락 여부를 점검하세요.",
            "도움이 필요하면 저장된 error_*.txt 파일 내용을 그대로 복사해 질문하세요 (Discord 웹훅은 자동 가림 처리됨).",
        ],
        clues=[f"감지 분류: {tag}"] if tag else [],
        quick_action="open_logs_tab",
        quick_label="오류 리포트 열기",
        matched=False,
        raw_summary=summary_line,
    )


def format_diagnosis_text(diag):
    """자동 진단 결과를 .txt 파일에 넣기 좋은 읽기 쉬운 텍스트 블록으로 변환합니다."""
    if not diag:
        return ""
    lines = [
        "[자동 오류 진단 및 해결 방법]",
        f"- 진단 제목 : {diag.get('title', '확인 필요')} ({diag.get('code', 'unknown')})",
        f"- 심각도    : {diag.get('severity', 'ERROR')}",
        f"- 추정 원인 : {diag.get('cause', '')}",
    ]
    clues = diag.get("clues") or []
    if clues:
        lines.append("- 감지 단서 :")
        for c in clues:
            lines.append(f"    * {c}")
    steps = diag.get("steps") or []
    if steps:
        lines.append("- 해결 방법 :")
        for idx, s in enumerate(steps, 1):
            lines.append(f"    {idx}. {s}")
    if diag.get("quick_label"):
        lines.append(f"- 권장 버튼 : 대시보드 [{diag['quick_label']}]")
    return redact_secrets("\n".join(lines))


def _check_tcp_port_in_use(port, host="127.0.0.1"):
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.4)
            return s.connect_ex((host, int(port))) == 0
    except (OSError, ValueError):
        # 포트 체크 실패는 정상적인 결과(사용 중 아님)로 처리 (의도된 폴백, 로그 없음)
        return False


def _check_udp_port_in_use(port, host="0.0.0.0"):
    """UDP 포트가 이미 바인딩되어 있는지 확인합니다. (서버 중지 상태 전용)"""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(0.3)
            s.bind((host, int(port)))
        return False
    except OSError:
        return True
    except (ValueError, TypeError):
        # 잘못된 포트 형식(의도된 포트 체크 폴백): '사용 중 아님'으로 처리하고 로그를 남기지 않습니다.
        return False


def run_health_check(base_dir=None, server_running=False, applied_profile="balanced", panel_port=None):
    base = os.path.abspath(base_dir or BASE_DIR)
    # viewer.py 가 --port / PAPERMC_PANEL_PORT 로 바꿔 실행 중이면 그 실제 포트를 점검합니다.
    try:
        check_panel_port = int(panel_port) if panel_port is not None else PANEL_PORT
    except (TypeError, ValueError):
        check_panel_port = PANEL_PORT
    if not (1 <= check_panel_port <= 65535):
        check_panel_port = PANEL_PORT
    server_dir = os.path.join(base, "server")
    plugins_dir = os.path.join(server_dir, "plugins")
    jar_path = os.path.join(server_dir, "server.jar")
    eula_path = os.path.join(server_dir, "eula.txt")
    props_path = os.path.join(server_dir, "server.properties")
    geyser_cfg = os.path.join(plugins_dir, "Geyser-Spigot", "config.yml")
    config_path = os.path.join(base, "panel_config.json")
    error_dir = os.path.join(base, "logs", "error_reports")
    crash_dir = os.path.join(server_dir, "crash-reports")

    checks = []

    def add(check_id, name, status, message, steps=None, quick_action=None, quick_label=None):
        checks.append({
            "id": check_id,
            "name": name,
            "status": status,  # ok | warn | error
            "message": redact_secrets(message),
            "steps": [redact_secrets(s) for s in list(steps or [])],
            "quick_action": quick_action,
            "quick_label": quick_label,
        })

    # 1. Folder path safety
    low_base = base.lower()
    if "\\temp\\" in low_base or "/temp/" in low_base or "appdata\\local\\temp" in low_base:
        add(
            "folder_path",
            "실행 폴더 위치 점검",
            "error",
            f"임시 폴더({base})에서 실행 중입니다! 압축을 완전히 풀지 않았을 수 있습니다.",
            [
                "zip 파일 안의 임시 실행을 중단하고, 탐색기에서 압축을 'C:\\mc_server\\' 같은 일반 폴더에 완전히 푸세요.",
                "압축 해제한 폴더 안의 start_all.bat을 다시 실행하세요.",
            ],
        )
    elif "onedrive" in low_base or "program files" in low_base:
        add(
            "folder_path",
            "실행 폴더 위치 점검",
            "warn",
            f"권한/동기화 충돌 위험 경로({base})에서 실행 중입니다.",
            [
                "OneDrive 동기화나 Program Files 쓰기 제한으로 월드 잠김·PermissionError가 날 수 있습니다.",
                "가능하면 폴더 전체를 'C:\\mc_server\\' 경로로 옮겨 사용하세요.",
            ],
        )
    elif len(base) > 160:
        add(
            "folder_path",
            "실행 폴더 위치 점검",
            "warn",
            f"폴더 경로가 너무 깁니다 ({len(base)}자). Windows에서 파일 오류가 날 수 있습니다.",
            ["폴더를 'C:\\mc_server\\' 같은 짧은 경로로 이동하세요."],
        )
    elif any(ord(ch) > 127 for ch in base):
        add(
            "folder_path",
            "실행 폴더 위치 점검",
            "warn",
            f"폴더 경로에 한글/특수문자가 포함되어 있습니다 ({base}).",
            [
                "이 앱은 UTF-8 모드로 작동하지만, 일부 오래된 플러그인은 한글 경로에서 오류를 낼 수 있습니다.",
                "문제가 생기면 'C:\\mc_server\\' 같은 영문 경로로 이동하세요.",
            ],
        )
    else:
        add("folder_path", "실행 폴더 위치 점검", "ok", f"정상 경로: {base}")

    # 2. Python & optional packages
    py_ver = sys.version.splitlines()[0]
    py_major, py_minor = sys.version_info[:2]
    if (py_major, py_minor) < (3, 8):
        add(
            "python_env",
            "Python 환경",
            "error",
            f"Python 버전이 너무 낮습니다 ({py_ver}). Python 3.10 이상을 권장합니다.",
            ["https://www.python.org/downloads/ 에서 최신 Python 3을 설치하세요 (Add to PATH 체크)."],
        )
    else:
        missing_opt = []
        for mod, pkg in (("psutil", "psutil"), ("qrcode", "qrcode"), ("PIL", "pillow"), ("webview", "pywebview")):
            try:
                __import__(mod)
            except ImportError:
                # 선택 패키지 미설치 폴백 (Windows DLL 로드 실패도 ImportError로 잡힘)
                missing_opt.append(pkg)
        if missing_opt:
            add(
                "python_env",
                "Python 환경",
                "warn",
                f"Python {py_major}.{py_minor} 정상 (선택 패키지 미설치: {', '.join(missing_opt)})",
                [
                    "없어도 기본 서버 실행/로그/진단 기능은 모두 작동합니다.",
                    f"CPU·RAM 측정/QR/독립 창이 필요하면 cmd에서  pip install {' '.join(missing_opt)}  실행하세요.",
                ],
            )
        else:
            add("python_env", "Python 환경", "ok", f"Python {py_major}.{py_minor} 및 모든 선택 패키지 설치 완료")

    # 3. Java installation, major version & 64-bit check
    try:
        jres = subprocess.run(
            ["java", "-version"], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=5
        )
        jout = (jres.stderr or jres.stdout or "").strip()
        jfirst = jout.splitlines()[0] if jout else "알 수 없음"
        jmajor = parse_java_major(jout)
        j64 = is_java_64bit(jout)
        if jres.returncode != 0:
            add(
                "java_check",
                "Java 버전·비트 점검",
                "error",
                f"java 실행 실패 (종료 코드 {jres.returncode}): {jfirst}",
                ["Adoptium(https://adoptium.net)에서 Java 21 (Windows x64 MSI)을 다시 설치하세요."],
            )
        elif j64 is False:
            add(
                "java_check",
                "Java 버전·비트 점검",
                "error",
                f"32비트 Java 감지됨: {jfirst} — 2GB 이상 RAM 할당(-Xmx3G/-Xmx4G/-Xmx6G)이 실패합니다!",
                ["32비트 Java를 제거하고 Adoptium에서 반드시 '64비트(x64)' Java 21을 설치한 뒤 PC를 재부팅하세요."],
            )
        elif jmajor is not None and jmajor < 21:
            add(
                "java_check",
                "Java 버전·비트 점검",
                "warn",
                f"감지됨: {jfirst} (메이저 {jmajor}) — 최신 PaperMC(1.20.5~1.21+)에는 Java 21 이상이 필요합니다.",
                [
                    "최신 PaperMC를 쓰려면 Adoptium 등에서 Java 21(64비트)을 설치하고 PC를 재부팅하세요.",
                    "구버전 마인크래프트 서버 전용이라면 현재 버전이 맞을 수도 있습니다.",
                ],
            )
        else:
            bit_txt = "64비트" if j64 is True else "비트 미표시"
            add("java_check", "Java 버전·비트 점검", "ok", f"설치됨 ({bit_txt}): {jfirst}")
    except FileNotFoundError:
        add(
            "java_check",
            "Java 버전·비트 점검",
            "error",
            "Java가 설치되어 있지 않거나 PATH에 등록되지 않았습니다.",
            [
                "Adoptium(https://adoptium.net)에서 Java 21 (Windows x64 MSI)을 설치하세요.",
                "설치 시 'Add to PATH'를 켜고 설치 후 PC를 재부팅하세요.",
            ],
            quick_action="open_guide",
            quick_label="준비물 가이드 보기",
        )
    except Exception as e:
        add("java_check", "Java 버전·비트 점검", "warn", f"Java 확인 중 예외: {e}")

    # 4. server.jar existence, integrity & manifest type check
    if not os.path.exists(jar_path):
        add(
            "server_jar",
            "PaperMC (server/server.jar)",
            "error",
            "server/server.jar 파일이 없습니다.",
            [
                "PaperMC 공식 사이트(https://papermc.io/downloads/paper)에서 .jar를 내려받으세요.",
                "파일 이름을 정확히 'server.jar'로 바꿔 server/ 폴더 안에 넣으세요.",
            ],
            quick_action="open_guide",
            quick_label="준비물 가이드 보기",
        )
    else:
        try:
            sz = os.path.getsize(jar_path)
            if sz < 512 * 1024:
                add(
                    "server_jar",
                    "PaperMC (server/server.jar)",
                    "error",
                    f"server.jar 크기가 비정상적으로 작습니다 ({round(sz / 1024, 1)} KB). 손상/HTML 오류 페이지일 수 있습니다.",
                    ["기존 server.jar를 삭제하고 PaperMC 공식 사이트에서 다시 다운로드하세요."],
                )
            else:
                jinfo = _inspect_jar_contents(jar_path)
                if not jinfo["valid_zip"]:
                    add(
                        "server_jar",
                        "PaperMC (server/server.jar)",
                        "error",
                        "server.jar가 유효한 JAR(ZIP) 아카이브가 아닙니다.",
                        ["다운로드가 중단되었거나 다른 파일일 수 있습니다. PaperMC에서 다시 내려받으세요."],
                    )
                elif jinfo["is_paper_plugin"] and not jinfo["has_manifest_main"]:
                    add(
                        "server_jar",
                        "PaperMC (server/server.jar)",
                        "error",
                        "플러그인 파일(plugin.yml 포함)이 server/server.jar 자리에 잘못 들어가 있습니다!",
                        [
                            "이 파일은 'server/plugins/' 폴더로 옮기세요.",
                            "server/server.jar에는 PaperMC 공식 사이트에서 받은 서버 코어 파일을 넣으세요.",
                        ],
                    )
                elif jinfo["is_forge_or_fabric"] and not jinfo["has_manifest_main"]:
                    add(
                        "server_jar",
                        "PaperMC (server/server.jar)",
                        "error",
                        f"{jinfo['mod_type']} 모드 파일이 server.jar 자리에 잘못 들어가 있습니다!",
                        ["server/server.jar에는 PaperMC 공식 서버 코어만 넣어야 합니다."],
                    )
                elif not jinfo["has_manifest_main"]:
                    add(
                        "server_jar",
                        "PaperMC (server/server.jar)",
                        "warn",
                        f"server.jar ({round(sz / (1024 * 1024), 1)} MB)에 META-INF/MANIFEST.MF Main-Class 항목이 보이지 않습니다.",
                        ["실행 시 'no main manifest attribute' 오류가 나면 PaperMC 공식 사이트에서 다시 받으세요."],
                    )
                else:
                    add("server_jar", "PaperMC (server/server.jar)", "ok", f"준비됨 ({round(sz / (1024 * 1024), 1)} MB, 무결성·매니페스트 OK)")
        except Exception as e:
            add("server_jar", "PaperMC (server/server.jar)", "warn", f"파일 검사 실패: {e}")

    # 5. EULA state
    if not os.path.exists(eula_path):
        add(
            "eula",
            "EULA 동의 (server/eula.txt)",
            "warn",
            "eula.txt가 아직 없습니다. 서버 시작 시 자동 생성 및 동의 처리됩니다.",
            ["지금 바로 생성하려면 [EULA 자동 동의] 버튼을 누르세요."],
            quick_action="fix_eula",
            quick_label="EULA 자동 동의",
        )
    else:
        try:
            with open(eula_path, "r", encoding="utf-8", errors="ignore") as f:
                ec = f.read()
            if re.search(r"(?im)^\s*eula\s*=\s*true\s*$", ec):
                add("eula", "EULA 동의 (server/eula.txt)", "ok", "eula=true 확인됨")
            else:
                add(
                    "eula",
                    "EULA 동의 (server/eula.txt)",
                    "error",
                    "server/eula.txt가 아직 eula=true로 설정되지 않았습니다.",
                    ["[EULA 자동 동의] 버튼을 누르면 즉시 eula=true로 바뀝니다."],
                    quick_action="fix_eula",
                    quick_label="EULA 자동 동의",
                )
        except Exception as e:
            add("eula", "EULA 동의 (server/eula.txt)", "warn", f"읽기 실패: {e}")

    # 6. Deep plugins inspection
    jars = []
    if os.path.exists(plugins_dir):
        jars = sorted([f for f in os.listdir(plugins_dir) if f.lower().endswith(".jar")])
    has_geyser = any("geyser" in f.lower() for f in jars)
    has_floodgate = any("floodgate" in f.lower() for f in jars)
    bad_jars = []
    mod_jars = []
    key_map = {}

    for fn in jars:
        fp = os.path.join(plugins_dir, fn)
        try:
            if os.path.getsize(fp) < 1024:
                bad_jars.append(f"{fn} (크기 비정상)")
                continue
            pinfo = _inspect_jar_contents(fp)
            if not pinfo["valid_zip"]:
                bad_jars.append(f"{fn} (손상/HTML)")
                continue
            if pinfo["is_forge_or_fabric"] and not pinfo["is_paper_plugin"]:
                mod_jars.append(f"{fn} ({pinfo['mod_type']})")
        except Exception as exc:
            _log_warning(f"플러그인 JAR 검사 실패 ({fn})", exc)
            bad_jars.append(f"{fn} (읽기 실패)")
        pkey = _normalize_plugin_key(fn)
        if pkey:
            key_map.setdefault(pkey, []).append(fn)

    dup_groups = [v for v in key_map.values() if len(v) > 1]

    if not jars:
        add(
            "plugins",
            "크로스플레이 플러그인 (Geyser/Floodgate)",
            "warn",
            "server/plugins/ 폴더가 비어 있습니다. 모바일 유저가 접속하려면 Geyser와 Floodgate가 필요합니다.",
            [
                "https://geysermc.org/download 에서 Geyser-Spigot.jar, Floodgate-Spigot.jar를 모두 내려받으세요.",
                "두 파일을 server/plugins/ 폴더 안에 넣고 서버를 시작하세요.",
            ],
            quick_action="open_mods_tab",
            quick_label="플러그인 탭 열기",
        )
    elif bad_jars or mod_jars:
        msgs = []
        steps = []
        if bad_jars:
            msgs.append(f"손상 의심: {', '.join(bad_jars)}")
            steps.append("손상된 .jar 파일(다운로드 실패 HTML 등)을 삭제하고 공식 사이트에서 다시 받으세요.")
        if mod_jars:
            msgs.append(f"Forge/Fabric 모드 혼입: {', '.join(mod_jars)}")
            steps.append("Paper 서버는 Forge/Fabric 모드를 실행할 수 없으므로 해당 파일을 server/plugins/에서 제거하세요.")
        add("plugins", "플러그인 파일 정밀 검사", "error", " | ".join(msgs), steps, quick_action="open_mods_tab", quick_label="플러그인 탭 열기")
    elif dup_groups:
        dup_desc = "; ".join(", ".join(g) for g in dup_groups)
        add(
            "plugins",
            "플러그인 중복 설치 점검",
            "warn",
            f"같은 플러그인의 중복 파일이 의심됩니다: {dup_desc}",
            ["구버전이나 중복 다운로드 파일((1) 등)을 삭제해 한 버전만 남긴 뒤 서버를 재시작하세요."],
        )
    elif has_geyser and not has_floodgate:
        add(
            "plugins",
            "크로스플레이 플러그인 (Geyser/Floodgate)",
            "warn",
            "Geyser는 있지만 Floodgate가 없습니다. 모바일 유저가 Java 계정 없이 접속하려면 Floodgate가 필요합니다.",
            ["Floodgate-Spigot.jar를 server/plugins/에 추가한 뒤 서버를 재시작하세요."],
            quick_action="open_mods_tab",
            quick_label="플러그인 탭 열기",
        )
    elif has_floodgate and not has_geyser:
        add(
            "plugins",
            "크로스플레이 플러그인 (Geyser/Floodgate)",
            "warn",
            "Floodgate는 있지만 Geyser가 없습니다. 모바일(Bedrock) 접속 번역이 작동하지 않습니다.",
            ["Geyser-Spigot.jar를 server/plugins/에 추가한 뒤 서버를 재시작하세요."],
            quick_action="open_mods_tab",
            quick_label="플러그인 탭 열기",
        )
    else:
        add("plugins", "크로스플레이 플러그인 (Geyser/Floodgate)", "ok", f"정상 ({len(jars)}개 검사 통과): {', '.join(jars[:6])}{' ...' if len(jars) > 6 else ''}")

    # 7. Geyser auth-type & remote.port & NetherNet transport check
    port_num = _read_server_port(props_path)
    bedrock_port, geyser_remote_port = _read_geyser_ports(geyser_cfg)
    geyser_transport = _read_geyser_transport(geyser_cfg) if os.path.exists(geyser_cfg) else ""
    if os.path.exists(geyser_cfg):
        try:
            with open(geyser_cfg, "r", encoding="utf-8", errors="ignore") as f:
                gc = f.read()
            if re.search(r"(?m)^\s*auth-type\s*:\s*online\b", gc):
                add(
                    "geyser_cfg",
                    "Geyser 인증 설정 (config.yml)",
                    "error",
                    "Geyser auth-type이 'online'으로 되어 있어 Floodgate 모바일 접속이 실패합니다.",
                    ["[Geyser floodgate 자동 수정] 버튼을 눌러 auth-type: floodgate로 고친 뒤 재시작하세요."],
                    quick_action="fix_geyser",
                    quick_label="Geyser floodgate 자동 수정",
                )
            elif geyser_remote_port.isdigit() and int(geyser_remote_port) != port_num:
                add(
                    "geyser_cfg",
                    "Geyser 포트 연동 설정 (config.yml)",
                    "warn",
                    f"Geyser remote.port({geyser_remote_port})가 server.properties의 server-port({port_num})와 다릅니다.",
                    ["server/plugins/Geyser-Spigot/config.yml의 remote.port를 'auto' 또는 server-port와 같은 번호로 맞추세요."],
                )
            elif geyser_transport in ("nethernet", "both"):
                add("geyser_cfg", "Geyser 인증·연동 설정 (config.yml)", "ok", f"정상 (Bedrock TCP+UDP {bedrock_port} · transport={geyser_transport} / remote={geyser_remote_port})")
            else:
                add(
                    "geyser_cfg",
                    "Geyser NetherNet 전송 설정 (config.yml)",
                    "error",
                    f"bedrock.transport 가 '{geyser_transport or '미설정(구버전 기본 raknet)'}' 입니다. Bedrock 26.60+ 는 NetherNet 전용이라 Terracotta / InitialConnection-149 오류가 납니다.",
                    [
                        "[Geyser floodgate 자동 수정] 버튼을 눌러 transport: nethernet 으로 고치고 서버를 재시작하세요.",
                        "server/plugins/Geyser-Spigot/config.yml 의 bedrock: 아래에 transport: nethernet · webrtc-port: 0 · signaling: {mode: builtin, stun-discovery: true} 를 두세요.",
                        "Geyser-Spigot.jar 도 최신 빌드인지 확인하세요 (Bedrock 26.60+ 는 1273 이상, 26.70+ 는 1326 이상).",
                        f"같은 번호의 TCP {bedrock_port} 와 UDP {bedrock_port} 를 방화벽·공유기에서 둘 다 여세요.",
                    ],
                    quick_action="fix_geyser",
                    quick_label="Geyser NetherNet 자동 수정",
                )
            if geyser_transport in ("nethernet", "both") and not re.search(r"(?m)^\s*auth-type\s*:\s*online\b", gc):
                add("geyser_transport", "Geyser NetherNet 전송 설정 (bedrock.transport)", "ok", f"정상 (transport: {geyser_transport} · Bedrock TCP+UDP {bedrock_port})")
        except Exception as e:
            add("geyser_cfg", "Geyser 인증 설정 (config.yml)", "warn", f"읽기 실패: {e}")

    # 8. server.properties security check
    if os.path.exists(props_path):
        try:
            with open(props_path, "r", encoding="utf-8", errors="ignore") as f:
                ptxt = f.read()
            if re.search(r"(?im)^\s*online-mode\s*=\s*false\s*$", ptxt):
                add(
                    "security_online_mode",
                    "보안 설정 (online-mode)",
                    "warn",
                    "server.properties의 online-mode=false로 되어 있어 정품 인증 없이 아무 닉네임이나 접속할 수 있습니다.",
                    [
                        "모바일(Bedrock) 유저는 Floodgate만 있으면 online-mode=true 상태에서도 정상 접속됩니다.",
                        "외부에 공개하는 서버라면 online-mode=true 및 white-list=true 사용을 권장합니다.",
                    ],
                )
        except Exception as exc:
            _log_warning("server.properties 보안 설정 확인 실패", exc)

    # 9. World session.lock check
    lock_file = os.path.join(server_dir, "world", "session.lock")
    if (not server_running) and os.path.exists(lock_file):
        add(
            "session_lock",
            "월드 잠금 파일 (session.lock)",
            "warn",
            "서버가 중지 상태인데 server/world/session.lock 파일이 남아 있습니다. (이전 비정상 종료 흔적 또는 다른 서버 실행 중)",
            [
                "작업 관리자에서 다른 java.exe가 켜져 있지 않은지 먼저 확인하세요.",
                "다른 서버가 없다면 다음 실행 시 문제가 생길 경우에만 server/world/session.lock을 수동 삭제하세요.",
            ],
        )

    # 10. TCP server-port conflict check
    if not server_running and _check_tcp_port_in_use(port_num):
        add(
            "port_tcp",
            f"PC 서버 포트 ({port_num}/TCP)",
            "error",
            f"서버가 중지됨 상태인데 TCP 포트 {port_num}이 이미 다른 프로그램에서 사용 중입니다!",
            [
                "다른 창에서 이미 마크 서버(java.exe)가 켜져 있는지 작업 관리자에서 확인하세요.",
                f"필요 시 cmd에서  netstat -ano | findstr {port_num}  명령으로 점유 PID를 찾으세요.",
            ],
        )
    else:
        add("port_tcp", f"PC 서버 포트 ({port_num}/TCP)", "ok", "실행 중(정상)" if server_running else "사용 가능 (비어 있음)")

    # 11. Real Bedrock UDP + TCP(NetherNet) port bind check
    if not server_running and _check_udp_port_in_use(bedrock_port):
        add(
            "port_udp",
            f"모바일 서버 포트 ({bedrock_port}/UDP)",
            "error",
            f"서버가 중지됨 상태인데 UDP 포트 {bedrock_port}가 이미 다른 프로그램에서 사용 중입니다!",
            [
                "다른 창에서 이미 켜진 마크 서버(java.exe)/Geyser나 VPN·가상화 프로그램이 포트를 점유하고 있는지 확인하세요.",
                f"cmd에서  netstat -ano -p UDP | findstr {bedrock_port}  로 점유 PID를 확인하세요.",
            ],
        )
    else:
        add("port_udp", f"모바일 서버 포트 ({bedrock_port}/UDP)", "ok", "실행 중(정상)" if server_running else "사용 가능 (비어 있음)")

    if not server_running and _check_tcp_port_in_use(bedrock_port):
        add(
            "port_bedrock_tcp",
            f"모바일 서버 포트 ({bedrock_port}/TCP · NetherNet 시그널링)",
            "error",
            f"서버가 중지됨 상태인데 TCP 포트 {bedrock_port}가 이미 다른 프로그램에서 사용 중입니다! Bedrock 26.60+ NetherNet 은 같은 번호의 TCP 와 UDP 를 둘 다 씁니다.",
            [
                "다른 창에서 이미 켜진 마크 서버/Geyser 나 19132 TCP 를 쓰는 다른 프로그램을 종료하세요.",
                f"cmd에서  netstat -ano | findstr {bedrock_port}  로 점유 PID를 확인하세요.",
            ],
        )
    else:
        add("port_bedrock_tcp", f"모바일 서버 포트 ({bedrock_port}/TCP · NetherNet 시그널링)", "ok", "실행 중(정상)" if server_running else "사용 가능 (비어 있음)")

    # 11-1. PC 대시보드(8787) / 모바일 브리지(8765) 포트 상태 안내
    panel_busy = _check_tcp_port_in_use(check_panel_port)
    bridge_busy = _check_tcp_port_in_use(BRIDGE_PORT)
    panel_txt = (
        f"{check_panel_port} 포트 사용 중 (대시보드가 이미 실행 중일 수 있음 - 브라우저에서 확인)"
        if panel_busy else f"{check_panel_port} 포트 사용 가능 (PC 대시보드 포트)"
    )
    bridge_txt = (
        f"{BRIDGE_PORT} 포트 사용 중 (모바일 브리지 실행 중)"
        if bridge_busy else f"{BRIDGE_PORT} 포트 비어 있음 (모바일앱_실행.bat 으로 실행)"
    )
    add(
        "port_panel_bridge",
        f"제어 패널 포트({check_panel_port}) / 모바일 브리지({BRIDGE_PORT})",
        "ok",
        f"{panel_txt} / {bridge_txt}. 두 포트가 분리되어 동시 실행에 충돌이 없습니다.",
    )

    # 12. Disk free space
    try:
        usage = shutil.disk_usage(base)
        free_gb = usage.free / (1024 ** 3)
        if free_gb < 1.0:
            add(
                "disk_space",
                "디스크 여유 공간",
                "error",
                f"여유 공간이 매우 부족합니다 ({free_gb:.2f} GB).",
                ["불필요한 파일이나 오래된 백업/로그를 정리해 최소 2GB 이상을 확보하세요."],
            )
        elif free_gb < 2.5:
            add(
                "disk_space",
                "디스크 여유 공간",
                "warn",
                f"여유 공간이 다소 적습니다 ({free_gb:.2f} GB).",
                ["월드 백업(최대 7개)과 로그를 위해 2.5GB 이상 여유를 권장합니다."],
            )
        else:
            add("disk_space", "디스크 여유 공간", "ok", f"충분함 ({free_gb:.1f} GB 남음)")
    except Exception as e:
        add("disk_space", "디스크 여유 공간", "warn", f"확인 실패: {e}")

    # 13. System RAM vs Profile
    try:
        import psutil
        total_gb = psutil.virtual_memory().total / (1024 ** 3)
        if applied_profile == "lowlat" and total_gb < 7.5:
            add(
                "ram_profile",
                "RAM 용량 & 프로파일 궁합",
                "warn",
                f"PC RAM({total_gb:.1f} GB) 대비 LOW-LATENCY 프로파일이 무거울 수 있습니다 (실행 시 힙 자동 하향).",
                ["안정적인 운영을 위해 ECO 또는 BALANCED 모드로 전환하는 것을 권장합니다."],
                quick_action="switch_eco",
                quick_label="저전력(Eco) 모드로 전환",
            )
        else:
            add("ram_profile", "RAM 용량 & 프로파일 궁합", "ok", f"총 RAM {total_gb:.1f} GB (현재 프로파일: {applied_profile.upper()})")
    except Exception as exc:
        if not isinstance(exc, ImportError):
            _log_warning("RAM 용량 측정 실패", exc)
        add("ram_profile", "RAM 용량 & 프로파일 궁합", "ok", f"현재 프로파일: {applied_profile.upper()} (정밀 측정은 pip install psutil)")

    # 14. panel_config.json validity
    if os.path.exists(config_path):
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                json.load(f)
            add("panel_config", "패널 설정 파일 (panel_config.json)", "ok", "JSON 구문 정상")
        except Exception as e:
            add(
                "panel_config",
                "패널 설정 파일 (panel_config.json)",
                "error",
                f"panel_config.json이 손상되었습니다: {e}",
                ["파일을 삭제하고 제어 패널을 다시 실행하면 기본값으로 깨끗하게 재생성됩니다."],
            )

    # 15. Internet / Ping check
    try:
        with socket.create_connection(("8.8.8.8", 53), timeout=1.5):
            add("network", "인터넷 연결 상태", "ok", "외부 통신 정상")
    except OSError:
        # 오프라인/방화벽 환경의 정상적인 연결 실패 (아래 warn 체크 결과로 충분하므로 별도 로그 없음)
        add(
            "network",
            "인터넷 연결 상태",
            "warn",
            "외부 인터넷(8.8.8.8:53) 연결 확인 실패 (오프라인 또는 방화벽 차단 가능성)",
            [
                "같은 집 내부망(Wi-Fi)만 쓸 때는 괜찮지만, 정품 인증 및 외부 친구 접속에는 인터넷이 필요합니다.",
                "PC 네트워크 연결과 공유기 상태를 확인하세요.",
            ],
        )

    # 16. Recent saved error reports & MC crash-reports
    recent_errs = []
    if os.path.exists(error_dir):
        for fn in os.listdir(error_dir):
            if fn.lower().endswith(".txt") and "manual_test" not in fn.lower() and "diagnosis_report" not in fn.lower():
                p = os.path.join(error_dir, fn)
                try:
                    recent_errs.append((os.stat(p).st_mtime, fn, p))
                except OSError:
                    pass
    recent_errs.sort(key=lambda x: x[0], reverse=True)
    if recent_errs:
        latest_fn = recent_errs[0][1]
        add(
            "error_reports",
            "최근 자동 저장된 오류 리포트",
            "warn",
            f"과거 오류 리포트 {len(recent_errs)}건 발견 (최신: {latest_fn})",
            ["[6. 로그 & 오류 리포트] 탭에서 [진단하기] 버튼을 누르면 원인과 해결법을 바로 확인할 수 있습니다."],
            quick_action="open_logs_tab",
            quick_label="오류 리포트 확인",
        )
    else:
        add("error_reports", "최근 자동 저장된 오류 리포트", "ok", "감지된 오류 리포트 없음")

    if os.path.exists(crash_dir):
        crashes = sorted([f for f in os.listdir(crash_dir) if f.endswith(".txt")], reverse=True)
        if crashes:
            add(
                "mc_crashes",
                "PaperMC 크래시 리포트 (server/crash-reports/)",
                "warn",
                f"서버 크래시 파일 {len(crashes)}건 발견 (최신: {crashes[0]})",
                ["server/crash-reports/ 폴더의 최신 .txt 내용을 복사해 [오류 문구 직접 진단기]에 붙여넣으면 해결법을 바로 안내합니다."],
                quick_action="open_diag_tab",
                quick_label="오류 문구 진단기 사용",
            )

    err_cnt = sum(1 for c in checks if c["status"] == "error")
    warn_cnt = sum(1 for c in checks if c["status"] == "warn")
    ok_cnt = sum(1 for c in checks if c["status"] == "ok")
    overall = "error" if err_cnt > 0 else ("warn" if warn_cnt > 0 else "ok")
    summary_msg = (
        f"오류 {err_cnt}건 · 주의 {warn_cnt}건 · 정상 {ok_cnt}건"
        + (" — 빨간색(오류) 항목부터 해결하세요!" if err_cnt else (" — 노란색(주의) 항목을 점검하면 더 안정적입니다." if warn_cnt else " — 서버를 열 준비가 완료되었습니다!"))
    )

    return {
        "checked_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "os": platform.platform(),
        "overall": overall,
        "summary": summary_msg,
        "counts": {"error": err_cnt, "warn": warn_cnt, "ok": ok_cnt},
        "checks": checks,
    }


def save_diagnosis_report(health, base_dir=None, extra_diag=None):
    base = os.path.abspath(base_dir or BASE_DIR)
    out_dir = os.path.join(base, "logs", "error_reports")
    os.makedirs(out_dir, exist_ok=True)
    fname = f"diagnosis_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.txt"
    fpath = os.path.join(out_dir, fname)

    lines = [
        "====================================================================",
        f"  마크 크로스플레이 서버 패널 {APP_VERSION} - 자동 환경·오류 진단 리포트",
        "====================================================================",
        f"진단 시각 : {health['checked_at']}",
        f"실행 환경 : {health['os']}",
        f"종합 결과 : {health['summary']}",
        "",
    ]
    if extra_diag:
        lines.append(format_diagnosis_text(extra_diag))
        lines.append("")

    lines.append("[세부 점검 결과 및 해결 가이드]")
    status_ko = {"ok": "정상", "warn": "주의", "error": "오류"}
    for c in health["checks"]:
        lines.append(f"- [{status_ko.get(c['status'], c['status'])}] {c['name']}: {c['message']}")
        for idx, step in enumerate(c.get("steps") or [], 1):
            lines.append(f"    {idx}. {step}")
    lines.append("")

    with open(fpath, "w", encoding="utf-8") as f:
        f.write(redact_secrets("\n".join(lines)))
    return fpath


def _cli():
    base = BASE_DIR
    exit_code = None
    if "--exit-code" in sys.argv:
        idx = sys.argv.index("--exit-code")
        if idx + 1 < len(sys.argv):
            try:
                exit_code = int(sys.argv[idx + 1])
            except ValueError:
                exit_code = -1

    extra_diag = None
    if exit_code is not None:
        tail_text = ""
        logs_dir = os.path.join(base, "logs")
        if os.path.exists(logs_dir):
            app_logs = sorted(
                [f for f in os.listdir(logs_dir) if f.startswith("app_activity_") and f.endswith(".txt")],
                reverse=True,
            )
            if app_logs:
                try:
                    with open(os.path.join(logs_dir, app_logs[0]), "r", encoding="utf-8", errors="ignore") as f:
                        tail_text = "".join(f.readlines()[-30:])
                except Exception as exc:
                    _log_warning(f"최근 앱 로그 읽기 실패 ({app_logs[0]})", exc)
        extra_diag = diagnose_error(tail_text, tag="launcher_exit", exit_code=exit_code)
        print(format_diagnosis_text(extra_diag))
        print()

    health = run_health_check(base_dir=base)
    print("====================================================================")
    print(f"  마크 크로스플레이 서버 자동 진단 결과 ({APP_VERSION})")
    print("====================================================================")
    print(f"종합 요약: {health['summary']}")
    print()
    status_icon = {"ok": "[정상]", "warn": "[주의]", "error": "[오류]"}
    for c in health["checks"]:
        print(f"{status_icon.get(c['status'], '[?]')} {c['name']} - {c['message']}")
        for idx, s in enumerate(c.get("steps") or [], 1):
            print(f"   {idx}) {s}")
    saved_path = save_diagnosis_report(health, base_dir=base, extra_diag=extra_diag)
    print()
    print(f"[저장 완료] 진단 리포트: {saved_path}")

    if exit_code is not None and extra_diag:
        launcher_err = os.path.join(base, "logs", "error_reports", "error_launcher_exit.txt")
        os.makedirs(os.path.dirname(launcher_err), exist_ok=True)
        with open(launcher_err, "a", encoding="utf-8") as f:
            f.write(format_diagnosis_text(extra_diag) + "\n\n")


if __name__ == "__main__":
    _cli()
