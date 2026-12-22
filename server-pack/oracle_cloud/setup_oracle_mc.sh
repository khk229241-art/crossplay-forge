#!/usr/bin/env bash
# ============================================================================
# setup_oracle_mc.sh - PaperMC 24시간 서버 설치 도우미 (Oracle Cloud Always Free Ubuntu)
#
# 대상: Oracle Cloud Always Free Ubuntu 22.04 / 24.04 (ARM64 aarch64 / x86_64 자동 감지)
# 역할:
#   1) openjdk-21-jre-headless, curl, jq, screen, python3, ca-certificates 설치
#      (저장소에 openjdk-25-jre-headless 가 있으면 함께 설치 - 최신 Paper 26.x 용)
#   2) ~/papermc/ 에 PaperMC 공식 Fill v3 API 로 서버 jar 다운로드
#      - 설치된 Java 에 맞는 최신 STABLE 빌드 자동 선택, 실패 시 수동 배치 안내
#   3) eula.txt 는 --accept-eula 또는 대화형 y/N 동의 시에만 eula=true 로 작성
#   4) 전체 RAM 의 약 70% (최소 1G, 최대 16G) + PaperMC 권장(Aikar) JVM 플래그로 start.sh 생성
#   5) --open-ports: Oracle Ubuntu 의 /etc/iptables/rules.v4 에서 REJECT 규칙 위에
#      TCP 25565(Java), UDP 19132 + TCP 19132(Bedrock/Geyser) ACCEPT 삽입
#      (ufw 는 이미 활성일 때만 규칙 추가. 새로 켜지 않음 - OCI 알려진 문제)
#      8765 브리지 포트는 기본 닫힘. --open-bridge-port 로만 개방(비권장, SSH 터널 권장)
#   6) --install-service: systemd papermc.service 생성 + 활성화
#      (부팅 시 자동 시작, stop 시 서버 콘솔에 stop 을 보내 안전 종료)
#   7) start_bridge.sh 생성: mobile_bridge.py --no-qr
#      (휴대폰 PaperMC_Remote_v12.2.apk 와 HTTP 8765 / X-PIN 프로토콜 그대로 호환)
#   8) --dry-run: 아무것도 설치/변경하지 않고 실행 계획만 출력
#
# 참고한 공식 문서/공개 관례 (2026-12-21 직접 확인):
#   - PaperMC Fill v3 API: https://fill.papermc.io/v3/projects/paper
#     (구 api.papermc.io/v2 는 410 sunset, User-Agent 헤더 필수)
#   - PaperMC Docs - Getting started (1.20~1.21.11 = Java 21, 26.1+ = Java 25)
#   - PaperMC Docs - Aikar's flags / 버전별 권장 플래그(API flags.recommended)
#   - PaperMC Docs - Vanilla data files (eula.txt 형식)
#   - Oracle Cloud Known Issues / Best Practices (Ubuntu 에서 UFW 로 규칙 편집 금지,
#     /etc/iptables/rules.v4 를 iptables-restore 로 적용)
#   - GeyserMC Wiki - Setup (plugins 폴더, Bedrock 19132 TCP+UDP)
#   - minecraft.wiki - Server startup script (systemd + screen -DmS, ExecStop stop)
# ============================================================================
set -euo pipefail

SCRIPT_VERSION="1.0.0"
UA="PaperMC-Oracle-Setup/1.0 (https://papermc.io/downloads/paper)"
API_BASE="https://fill.papermc.io/v3/projects/paper"
BRIDGE_PORT="8765"
SESSION_NAME="papermc"

DRY_RUN=0
ACCEPT_EULA=0
OPEN_PORTS=0
OPEN_BRIDGE_PORT=0
INSTALL_SERVICE=0
SKIP_DOWNLOAD=0
NO_PROMPT=0
MC_VERSION_REQ=""

die() { echo "[오류] $*" >&2; exit 1; }
info() { echo "$*"; }

usage() {
  cat <<'EOF'
사용법: bash setup_oracle_mc.sh [옵션]

옵션 없이 실행하면 패키지 설치, PaperMC 최신 안정 빌드 다운로드,
start.sh / start_bridge.sh 생성을 진행합니다. EULA 동의와 방화벽 개방은
아래 옵션으로 명시적으로 선택합니다.

  --accept-eula        Minecraft EULA(https://aka.ms/MinecraftEULA)에 동의하고 eula.txt 작성
  --open-ports         호스트 방화벽(iptables)에 TCP 25565, UDP 19132, TCP 19132 허용
  --open-bridge-port   (보안상 비권장) TCP 8765 브리지 포트까지 허용. SSH 터널을 권장합니다
  --install-service    systemd 서비스(/etc/systemd/system/papermc.service) 설치 + 부팅 시 자동 시작
  --skip-download      PaperMC server.jar 자동 다운로드 생략 (수동으로 server.jar 배치)
  --mc-version <버전>   PaperMC 버전 직접 지정 (예: 26.3, 1.21.11)
  --no-prompt          대화형 질문 없이 진행 (비대화형 SSH 실행용)
  --dry-run            실제로 설치/변경하지 않고 실행 계획만 출력
  -h, --help           이 도움말
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --accept-eula) ACCEPT_EULA=1 ;;
    --open-ports) OPEN_PORTS=1 ;;
    --open-bridge-port) OPEN_BRIDGE_PORT=1; OPEN_PORTS=1 ;;
    --install-service) INSTALL_SERVICE=1 ;;
    --skip-download) SKIP_DOWNLOAD=1 ;;
    --no-prompt) NO_PROMPT=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --mc-version)
      shift || true
      [ $# -gt 0 ] && [ -n "$1" ] || die "--mc-version 뒤에 버전을 적어 주세요."
      MC_VERSION_REQ="$1"
      ;;
    --mc-version=*) MC_VERSION_REQ="${1#*=}" ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[오류] 알 수 없는 옵션: $1" >&2; usage; exit 2 ;;
  esac
  shift
done

# ---------------------------------------------------------------------------
# 실행 환경 감지 (root / sudo 자동 판별, 사용자 홈의 ~/papermc 사용)
# ---------------------------------------------------------------------------
if [ "$(id -u)" -eq 0 ]; then
  SUDO=""
elif command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
elif [ "$DRY_RUN" -eq 1 ]; then
  # dry-run 은 실제 권한 상승이 필요 없으므로 sudo 가 없어도 계획만 출력합니다.
  SUDO=""
else
  die "sudo 가 없습니다. root 로 실행하거나 sudo 를 설치하세요."
fi

CURRENT_USER="$(id -un 2>/dev/null || true)"
# 일부 컨테이너처럼 uid 에 이름이 없으면 숫자만 나오므로 환경변수/기본값으로 대체
case "${CURRENT_USER:-}" in
  ""|*[!0-9]*) ;;
  *) CURRENT_USER="${USER:-ubuntu}" ;;
esac
if [ -z "${CURRENT_USER:-}" ]; then CURRENT_USER="${USER:-ubuntu}"; fi
if [ "$CURRENT_USER" = "root" ] && [ -n "${SUDO_USER:-}" ]; then CURRENT_USER="$SUDO_USER"; fi
TARGET_USER="${SUDO_USER:-$CURRENT_USER}"
TARGET_GROUP="$(id -gn "$TARGET_USER" 2>/dev/null || printf '%s' "$TARGET_USER")"
TARGET_HOME="$(getent passwd "$TARGET_USER" 2>/dev/null | cut -d: -f6 || true)"
if [ -z "${TARGET_HOME:-}" ]; then TARGET_HOME="${HOME:-/home/${TARGET_USER}}"; fi
MC_DIR="${TARGET_HOME}/papermc"

OS_NAME="(알 수 없음)"
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  OS_NAME="$(. /etc/os-release 2>/dev/null && printf '%s' "${PRETTY_NAME:-${NAME:-Ubuntu}}")"
fi

RAW_ARCH="$(uname -m)"
case "$RAW_ARCH" in
  aarch64|arm64) ARCH_LABEL="ARM64 (${RAW_ARCH})" ;;
  x86_64|amd64)  ARCH_LABEL="x86_64 (${RAW_ARCH})" ;;
  *)             ARCH_LABEL="기타 (${RAW_ARCH})" ;;
esac

TOTAL_MB=0
if [ -r /proc/meminfo ]; then
  TOTAL_KB="$(awk '/^MemTotal:/ {print $2; exit}' /proc/meminfo || true)"
  if [ -n "${TOTAL_KB:-}" ]; then
    TOTAL_MB=$((TOTAL_KB / 1024))
  fi
fi
if [ "$TOTAL_MB" -gt 0 ]; then
  HEAP_MB=$((TOTAL_MB * 70 / 100))
else
  HEAP_MB=2048
fi
if [ "$HEAP_MB" -lt 1024 ]; then HEAP_MB=1024; fi
if [ "$HEAP_MB" -gt 16384 ]; then HEAP_MB=16384; fi
HEAP_MB=$(( (HEAP_MB / 128) * 128 ))

echo "============================================================"
echo "  PaperMC 오라클 클라우드 24시간 서버 설치 도우미 v${SCRIPT_VERSION}"
echo "============================================================"
echo "  OS            : ${OS_NAME}"
echo "  아키텍처      : ${ARCH_LABEL}"
if [ "$(id -u)" -eq 0 ]; then
  echo "  실행 사용자   : ${TARGET_USER}  (root 권한: root)"
elif [ -n "$SUDO" ]; then
  echo "  실행 사용자   : ${TARGET_USER}  (root 권한: sudo 사용)"
else
  echo "  실행 사용자   : ${TARGET_USER}  (root 권한: dry-run 이라 확인 생략)"
fi
echo "  설치 폴더     : ${MC_DIR}"
if [ "$TOTAL_MB" -gt 0 ]; then
  echo "  전체 RAM      : ${TOTAL_MB} MB  ->  서버 힙(Xmx) ${HEAP_MB} MB (약 70%, 1G~16G 제한)"
else
  echo "  전체 RAM      : 확인 불가  ->  서버 힙(Xmx) ${HEAP_MB} MB"
fi
if [ "${RAW_ARCH}" != "aarch64" ] && [ "${RAW_ARCH}" != "arm64" ] && [ "${RAW_ARCH}" != "x86_64" ] && [ "${RAW_ARCH}" != "amd64" ]; then
  echo "  [경고] 공식 지원 아키텍처(ARM64/x86_64)가 아닙니다: ${RAW_ARCH}"
fi
echo ""

# ---------------------------------------------------------------------------
# Java 감지 (설치된 JVM 중 가장 높은 major 버전 선택)
# ---------------------------------------------------------------------------
find_java() {
  local best_major=0 best_path="" j maj ver_line
  for j in /usr/lib/jvm/*/bin/java /usr/bin/java; do
    [ -x "$j" ] || continue
    ver_line="$("$j" -version 2>&1 | head -n 1 || true)"
    maj="$(printf '%s' "$ver_line" | sed -n 's/.*version "\([0-9][0-9]*\).*/\1/p')"
    [ -n "$maj" ] || continue
    if [ "$maj" -gt "$best_major" ]; then
      best_major="$maj"
      best_path="$j"
    fi
  done
  printf '%s|%s\n' "$best_major" "$best_path"
}

JAVA_INFO="$(find_java)"
JAVA_MAJOR="${JAVA_INFO%%|*}"
JAVA_PATH="${JAVA_INFO#*|}"
JAVA_MAJOR="${JAVA_MAJOR:-0}"

# PaperMC API 응답/수동 배치 경로 모두에서 안전하게 참조하기 위해 미리 비워 둡니다.
PAPER_VERSION=""
PAPER_BUILD=""
PAPER_CHANNEL=""
PAPER_JAVA_MIN=""
PAPER_STATUS=""
PAPER_URL=""
PAPER_SHA256=""
PAPER_SIZE=""
PAPER_FLAGS=""

# ---------------------------------------------------------------------------
# PaperMC Fill v3 API 로 설치된 Java 에 맞는 최신 STABLE 빌드 선택
#   $1: 요청 버전(빈 문자열이면 자동), $2: Java major (0이면 제한 없음)
#   stdout: eval 가능한 PAPER_* 셸 변수들
# ---------------------------------------------------------------------------
select_paper() {
  local req="$1" jm="$2" out=""
  command -v python3 >/dev/null 2>&1 || { echo "[안내] python3 가 없어 PaperMC 버전 자동 선택을 건너뜁니다." >&2; return 1; }
  if ! out="$(
    MC_VERSION_REQ="$req" JAVA_MAJOR="$jm" UA="$UA" API_BASE="$API_BASE" python3 - <<'PY'
import json
import os
import shlex
import sys
from urllib.request import Request, urlopen

UA = os.environ["UA"]
API = os.environ["API_BASE"].rstrip("/")
req = os.environ.get("MC_VERSION_REQ", "").strip()
try:
    java_major = int(os.environ.get("JAVA_MAJOR", "0") or 0)
except ValueError:
    java_major = 0


def get_json(url):
    request = Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urlopen(request, timeout=25) as response:
        return json.load(response)


def vkey(version):
    core = version.split("-")[0]
    nums = tuple(int(part) for part in core.split(".") if part.isdigit())
    # 같은 번호면 정식 릴리스('-') 없음)가 rc/pre 보다 높도록
    return (nums, 0 if "-" in version else 1)


try:
    if req:
        candidates = [req]
    else:
        project = get_json(API)
        seen = set()
        releases = []
        for _family, items in (project.get("versions") or {}).items():
            for version in items or []:
                if version in seen or "-" in version:
                    continue
                seen.add(version)
                releases.append(version)
        candidates = sorted(releases, key=vkey, reverse=True)
except Exception as exc:  # noqa: BLE001 - 사용자에게 원인을 그대로 보여줍니다.
    print(f"[API 오류] PaperMC 버전 목록을 가져오지 못했습니다: {exc}", file=sys.stderr)
    sys.exit(1)

if not candidates:
    print("[API 오류] PaperMC 버전 목록이 비어 있습니다.", file=sys.stderr)
    sys.exit(1)

chosen = None
fallback = None

for version in candidates:
    try:
        vinfo = get_json(f"{API}/versions/{version}")
    except Exception:
        continue
    ver = vinfo.get("version") or {}
    java_info = ver.get("java") or {}
    java_min = (java_info.get("version") or {}).get("minimum") or 0
    flags = (java_info.get("flags") or {}).get("recommended") or []
    status = (ver.get("support") or {}).get("status") or ""

    if not req and java_major and java_min and java_min > java_major:
        # 이 Java 로는 실행할 수 없는 버전 (UnsupportedClassVersionError 방지)
        continue

    try:
        builds = get_json(f"{API}/versions/{version}/builds")
    except Exception:
        continue
    if not isinstance(builds, list) or not builds:
        continue

    # PaperMC 공식 문서: 운영 서버에는 STABLE 채널 빌드를 사용
    stable = next((b for b in builds if b.get("channel") == "STABLE"), None)
    if stable is None and not req:
        if fallback is None:
            fallback = (version, builds[0], java_min, flags, status)
        continue

    picked = stable or builds[0]
    chosen = (version, picked, java_min, flags, status)
    break

if chosen is None:
    chosen = fallback
if chosen is None:
    print("[API 오류] 설치된 Java 와 호환되는 PaperMC 빌드를 찾지 못했습니다.", file=sys.stderr)
    sys.exit(2)

version, build, java_min, flags, status = chosen
download = ((build.get("downloads") or {}).get("server:default") or {})
url = download.get("url") or ""
sha256 = (download.get("checksums") or {}).get("sha256") or ""
size = download.get("size") or ""
if not url:
    print("[API 오류] 다운로드 주소가 응답에 없습니다.", file=sys.stderr)
    sys.exit(3)

values = {
    "PAPER_VERSION": version,
    "PAPER_BUILD": str(build.get("id", "")),
    "PAPER_CHANNEL": str(build.get("channel", "")),
    "PAPER_JAVA_MIN": str(java_min),
    "PAPER_STATUS": str(status),
    "PAPER_URL": url,
    "PAPER_SHA256": sha256,
    "PAPER_SIZE": str(size),
    "PAPER_FLAGS": "|".join(flags),
}
for key, value in values.items():
    print(f"{key}={shlex.quote(value)}")
PY
  )"; then
    return 1
  fi
  eval "$out"
  return 0
}

# API 를 못 쓸 때 쓰는 내장 Aikar 플래그 (PaperMC 공식 문서 기준)
fallback_aikar_flags() {
  JVM_FLAGS=(
    -XX:+AlwaysPreTouch
    -XX:+DisableExplicitGC
    -XX:+PerfDisableSharedMem
    -XX:+UnlockExperimentalVMOptions
    -XX:+UseG1GC
    -XX:G1HeapRegionSize=8M
    -XX:G1MaxNewSizePercent=40
    -XX:G1MixedGCCountTarget=4
    -XX:G1MixedGCLiveThresholdPercent=90
    -XX:G1NewSizePercent=30
    -XX:G1RSetUpdatingPauseTimePercent=5
    -XX:G1ReservePercent=20
    -XX:InitiatingHeapOccupancyPercent=15
    -XX:MaxTenuringThreshold=1
    -XX:SurvivorRatio=32
  )
  # -XX:+UseCompactObjectHeaders 는 Java 25+ 전용 (Java 21 에서는 JVM 이 거부)
  if [ "${JAVA_MAJOR:-0}" -ge 25 ]; then
    JVM_FLAGS=(-XX:+UseCompactObjectHeaders "${JVM_FLAGS[@]}")
  fi
}

build_jvm_args_string() {
  JVM_ARGS_STRING="-Xms${HEAP_MB}M -Xmx${HEAP_MB}M"
  local flag
  for flag in "${JVM_FLAGS[@]}"; do
    JVM_ARGS_STRING="${JVM_ARGS_STRING} ${flag}"
  done
  JVM_ARGS_STRING="${JVM_ARGS_STRING} -Dusing.aikars.flags=https://mcflags.emc.gs -Daikars.new.flags=true"
}

print_manual_jar_help() {
  cat <<EOF
  [수동 배치 안내] 자동 다운로드가 되지 않았습니다. 아래 방법 중 하나로 server.jar 를 준비하세요.
    1) PC 브라우저에서 https://papermc.io/downloads/paper 에서 원하는 빌드의 .jar 를 내려받습니다.
    2) 파일 이름을 server.jar 로 바꿉니다.
    3) 이 PC에서 oracle_connect.bat [2] 로 업로드하거나, 아래처럼 직접 복사합니다.
         scp -i "<키파일>" ubuntu@<공인IP>:~/papermc/server.jar
    4) 배치 후 다시 실행:  bash ~/papermc/setup_oracle_mc.sh --skip-download
EOF
}

# ---------------------------------------------------------------------------
# --dry-run: 계획만 출력하고 아무것도 변경하지 않음
# ---------------------------------------------------------------------------
if [ "$DRY_RUN" -eq 1 ]; then
  echo "==================== [DRY-RUN] 실행 계획 ===================="
  echo "(아무것도 설치·다운로드·방화벽 변경·파일 작성 하지 않습니다)"
  echo ""
  echo "[1] 패키지 설치 (apt-get)"
  echo "    - openjdk-21-jre-headless curl jq screen python3 ca-certificates"
  if command -v apt-cache >/dev/null 2>&1 && apt-cache show openjdk-25-jre-headless >/dev/null 2>&1; then
    echo "    - openjdk-25-jre-headless 도 저장소에 있어 함께 설치 예정 (Paper 26.x 최신 빌드용)"
  else
    echo "    - openjdk-25-jre-headless 는 저장소에서 확인되지 않음(또는 apt 목록 없음) -> Java 21 호환 빌드 자동 선택"
  fi
  echo "[2] 작업 폴더: ${MC_DIR}  (server.jar, eula.txt, start.sh, start_bridge.sh, mc_stop.sh, server.properties…)"
  echo "    - 현재 Java: ${JAVA_MAJOR:-없음} ${JAVA_PATH:+( ${JAVA_PATH} )}"
  echo "[3] PaperMC server.jar 다운로드: 공식 Fill v3 API (${API_BASE})"
  if [ "$SKIP_DOWNLOAD" -eq 1 ]; then
    echo "    - --skip-download 옵션: 다운로드 생략"
  else
    PREVIEW_JAVA="${PREVIEW_JAVA:-${JAVA_MAJOR:-0}}"
    if [ "$PREVIEW_JAVA" -eq 0 ]; then
      # Java 가 아직 없을 때: 실제 설치 시 openjdk-25 가 있으면 25, 없으면 21 이 됩니다.
      PREVIEW_JAVA=25
      echo "    - 현재 Java 미설치 -> dry-run 미리보기는 Java ${PREVIEW_JAVA} 설치를 가정합니다."
    fi
    if [ -n "$MC_VERSION_REQ" ]; then
      echo "    - 요청 버전: ${MC_VERSION_REQ}"
    fi
    if select_paper "$MC_VERSION_REQ" "$PREVIEW_JAVA"; then
      echo "    - 선택될 버전: PaperMC ${PAPER_VERSION} 빌드 ${PAPER_BUILD} (${PAPER_CHANNEL}, 지원상태: ${PAPER_STATUS:-?}, 최소 Java ${PAPER_JAVA_MIN:-?})"
      echo "    - 다운로드 주소: ${PAPER_URL}"
      echo "    - SHA-256: ${PAPER_SHA256:-제공 안 됨} / 크기: ${PAPER_SIZE:-?} bytes"
      if [ -n "$PAPER_FLAGS" ]; then
        echo "    - 권장 JVM 플래그(API 제공) ${PAPER_FLAGS//|/ }"
      fi
    else
      echo "    - [경고] API 조회 실패: 실행 시에도 실패하면 수동 server.jar 배치 안내가 출력됩니다."
      print_manual_jar_help
    fi
  fi
  echo "[4] EULA: $([ "$ACCEPT_EULA" -eq 1 ] && echo "--accept-eula -> eula.txt 에 eula=true 작성" || echo "동의 옵션 없음 -> eula.txt 작성 안 함 (대화형 y/N 또는 --accept-eula 필요)")"
  echo "[5] start.sh: JAVA_BIN=${JAVA_PATH:-<설치 후 감지>}, -Xms${HEAP_MB}M -Xmx${HEAP_MB}M, Aikar 플래그"
  echo "    start_bridge.sh: python3 mobile_bridge.py --no-qr   (HTTP ${BRIDGE_PORT}, 기본 방화벽 닫힘)"
  echo "    mc_stop.sh: screen 세션 '${SESSION_NAME}' 에 save-all flush + stop 전송 후 종료 대기"
  echo "[6] 방화벽: (OCI 콘솔 VCN Ingress Rules 는 별도로 직접 추가해야 함)"
  if [ "$OPEN_PORTS" -eq 1 ]; then
    echo "    --open-ports -> /etc/iptables/rules.v4 의 INPUT REJECT 위에 삽입:"
    echo "      -A INPUT -p tcp -m state --state NEW -m tcp --dport 25565 -j ACCEPT"
    echo "      -A INPUT -p udp -m state --state NEW -m udp --dport 19132 -j ACCEPT"
    echo "      -A INPUT -p tcp -m state --state NEW -m tcp --dport 19132 -j ACCEPT"
    if [ "$OPEN_BRIDGE_PORT" -eq 1 ]; then
      echo "      -A INPUT -p tcp -m state --state NEW -m tcp --dport 8765 -j ACCEPT   [--open-bridge-port: 비권장]"
    else
      echo "    (8765 브리지 포트는 닫힌 상태 유지. SSH 터널 권장)"
    fi
    echo "    적용: iptables-restore < /etc/iptables/rules.v4, ufw 는 이미 활성일 때만 allow 추가(새로 켜지 않음)"
  else
    echo "    --open-ports 미지정 -> 방화벽은 변경하지 않음 (안내 문구만 출력)"
  fi
  echo "[7] systemd 서비스: $([ "$INSTALL_SERVICE" -eq 1 ] && echo "--install-service -> /etc/systemd/system/papermc.service 생성 + enable" || echo "미지정 -> 서비스 파일 만들지 않음")"
  echo ""
  echo "==================== [DRY-RUN] 계획 끝 ===================="
  exit 0
fi

# ---------------------------------------------------------------------------
# 여기부터 실제 설치
# ---------------------------------------------------------------------------
if grep -qi ubuntu /etc/os-release 2>/dev/null; then
  :
else
  echo "[경고] Ubuntu 가 아닌 환경입니다(${OS_NAME}). Debian 계열이면 대부분 동작하지만, 방화벽 규칙 위치는 직접 확인하세요."
fi

# [1/7] 패키지 설치 ---------------------------------------------------------
echo "[1/7] 패키지 설치 중... (최초 1회 몇 분 걸릴 수 있습니다)"
$SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -y -qq
$SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
  openjdk-21-jre-headless curl jq screen python3 ca-certificates

if apt-cache show openjdk-25-jre-headless >/dev/null 2>&1; then
  echo "  - openjdk-25-jre-headless 도 설치합니다. (PaperMC 26.x 최신 빌드용)"
  if ! $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends openjdk-25-jre-headless; then
    echo "  [경고] openjdk-25 설치에 실패했습니다. Java 21 호환 버전으로 진행합니다."
  fi
else
  echo "  - 이 저장소에는 openjdk-25-jre-headless 가 없어 Java 21 호환 버전을 사용합니다."
fi

for cmd in curl python3 screen java; do
  command -v "$cmd" >/dev/null 2>&1 || die "필수 명령(${cmd})을 설치하지 못했습니다."
done

JAVA_INFO="$(find_java)"
JAVA_MAJOR="${JAVA_INFO%%|*}"
JAVA_PATH="${JAVA_INFO#*|}"
JAVA_MAJOR="${JAVA_MAJOR:-0}"
[ "$JAVA_MAJOR" -gt 0 ] || die "Java 를 찾지 못했습니다."
echo "  - 사용할 Java: ${JAVA_MAJOR} (${JAVA_PATH:-java})"

# [2/7] 폴더 준비 -----------------------------------------------------------
echo "[2/7] 작업 폴더 준비: ${MC_DIR}"
mkdir -p "$MC_DIR" "$MC_DIR/logs" "$MC_DIR/backups"
if [ -d "$MC_DIR/server" ]; then
  echo "  [경고] ${MC_DIR}/server 폴더가 있습니다. 휴대폰 브리지(mobile_bridge.py)는 server 폴더가 있으면"
  echo "         그 안의 world/logs 를 찾습니다. 이 패키지 구성은 ${MC_DIR}/world, ${MC_DIR}/logs 를 사용합니다."
  echo "         기존 server 폴더가 있다면 이름을 바꾸거나 지운 뒤 다시 실행하세요."
fi

# [3/7] PaperMC server.jar --------------------------------------------------
echo "[3/7] PaperMC 서버 준비"
JVM_FLAGS=()
if [ "$SKIP_DOWNLOAD" -eq 1 ]; then
  echo "  - --skip-download: 자동 다운로드를 생략합니다."
  if [ -f "$MC_DIR/server.jar" ]; then
    echo "  - 기존 server.jar 사용: $(stat -c %s "$MC_DIR/server.jar" 2>/dev/null || echo '?') bytes"
  else
    echo "  [안내] server.jar 가 아직 없습니다. 아래 방법으로 준비하세요."
    print_manual_jar_help
  fi
elif [ -f "$MC_DIR/server.jar" ]; then
  echo "  - 이미 server.jar 가 있어 다운로드를 건너뜁니다. (새로 받으려면 삭제 후 다시 실행)"
else
  if select_paper "$MC_VERSION_REQ" "$JAVA_MAJOR"; then
    echo "  - 선택: PaperMC ${PAPER_VERSION} 빌드 ${PAPER_BUILD} (${PAPER_CHANNEL}, 최소 Java ${PAPER_JAVA_MIN:-?})"
    TMP_JAR="$MC_DIR/server.jar.part"
    DOWNLOAD_OK=0
    if curl -fL --retry 3 --retry-delay 2 --connect-timeout 20 -A "$UA" -o "$TMP_JAR" "$PAPER_URL"; then
      GOT_SIZE="$(stat -c %s "$TMP_JAR" 2>/dev/null || echo 0)"
      if [ -n "$PAPER_SIZE" ] && [ "$PAPER_SIZE" != "None" ] && [ "$GOT_SIZE" != "$PAPER_SIZE" ]; then
        echo "  [경고] 파일 크기가 API 응답(${PAPER_SIZE})과 다릅니다: ${GOT_SIZE} bytes"
      elif [ "$GOT_SIZE" -lt 1000000 ]; then
        echo "  [경고] 받은 파일이 너무 작습니다(${GOT_SIZE} bytes). 오류 페이지일 수 있습니다."
      elif [ -n "$PAPER_SHA256" ]; then
        GOT_SHA="$(sha256sum "$TMP_JAR" | awk '{print $1}')"
        if [ "$GOT_SHA" = "$PAPER_SHA256" ]; then
          echo "  - SHA-256 검증 통과: ${GOT_SHA}"
          DOWNLOAD_OK=1
        else
          echo "  [경고] SHA-256 불일치: 받음 ${GOT_SHA}, 기대 ${PAPER_SHA256}"
        fi
      else
        DOWNLOAD_OK=1
      fi
    else
      echo "  [경고] curl 다운로드에 실패했습니다."
    fi
    if [ "$DOWNLOAD_OK" -eq 1 ]; then
      mv -f "$TMP_JAR" "$MC_DIR/server.jar"
      chmod 644 "$MC_DIR/server.jar"
      echo "  - 저장 완료: ${MC_DIR}/server.jar"
    else
      rm -f "$TMP_JAR"
      print_manual_jar_help
    fi
  else
    echo "  [경고] PaperMC 버전 자동 선택에 실패했습니다. (네트워크 또는 API 오류)"
    print_manual_jar_help
  fi
fi

if [ -n "${PAPER_FLAGS:-}" ]; then
  IFS='|' read -r -a JVM_FLAGS <<< "$PAPER_FLAGS"
fi
if [ "${#JVM_FLAGS[@]}" -eq 0 ]; then
  fallback_aikar_flags
fi
build_jvm_args_string

# [4/7] EULA ----------------------------------------------------------------
echo "[4/7] Minecraft EULA"
EULA_OK=0
if [ "$ACCEPT_EULA" -eq 1 ]; then
  EULA_OK=1
elif [ "$NO_PROMPT" -eq 0 ] && [ -t 0 ]; then
  echo "  Minecraft EULA 문서: https://aka.ms/MinecraftEULA"
  echo "  서버를 실행하려면 이 약관에 동의(eula=true)해야 합니다."
  ANSWER=""
  read -r -p "  EULA 에 동의하고 eula.txt 를 작성할까요? [y/N]: " ANSWER || true
  case "$ANSWER" in
    y|Y|yes|YES) EULA_OK=1 ;;
  esac
else
  echo "  --accept-eula 가 없어 EULA 에 동의하지 않았습니다. 나중에 --accept-eula 로 다시 실행하세요."
fi
if [ "$EULA_OK" -eq 1 ]; then
  {
    echo "#By changing the setting below to TRUE you are indicating your agreement to our EULA (https://aka.ms/MinecraftEULA)."
    echo "#"
    echo "eula=true"
  } > "$MC_DIR/eula.txt"
  echo "  - 작성: ${MC_DIR}/eula.txt (eula=true)"
else
  echo "  - eula.txt 를 작성하지 않았습니다. 서버는 EULA 동의 전까지 시작되지 않습니다."
fi

# [5/7] 실행 스크립트 생성 ---------------------------------------------------
echo "[5/7] 실행 스크립트 생성"

cat > "$MC_DIR/start.sh" <<EOF
#!/usr/bin/env bash
# PaperMC 서버 실행 스크립트 (setup_oracle_mc.sh v${SCRIPT_VERSION} 자동 생성)
# - 서버: ${PAPER_VERSION:-server.jar 수동 배치} (build ${PAPER_BUILD:-?}, channel ${PAPER_CHANNEL:-?})
# - Java: ${JAVA_MAJOR} (${JAVA_PATH:-java})
# - 메모리: 전체 ${TOTAL_MB:-?} MB 의 약 70% -> -Xms${HEAP_MB}M -Xmx${HEAP_MB}M (최소 1G, 최대 16G)
# - JVM 플래그: PaperMC 권장(Aikar) 플래그 + API 권장 목록
set -uo pipefail
DIR="\$(cd "\$(dirname "\$0")" && pwd)"
cd "\$DIR"
JAVA_BIN="\${JAVA_BIN:-${JAVA_PATH:-java}}"
if [ ! -f "\$DIR/server.jar" ]; then
  echo "[오류] \$DIR/server.jar 가 없습니다. oracle_connect.bat [2] 업로드 또는 수동 배치 후 다시 실행하세요."
  exit 1
fi
exec "\$JAVA_BIN" ${JVM_ARGS_STRING} -jar server.jar --nogui
EOF
chmod 755 "$MC_DIR/start.sh"
echo "  - ${MC_DIR}/start.sh"

cat > "$MC_DIR/mc_stop.sh" <<EOF
#!/usr/bin/env bash
# 서버를 안전하게 종료합니다. (systemd ExecStop 에서도 사용)
# 1) screen 세션 '${SESSION_NAME}' 이 있으면 서버 콘솔에 save-all flush, stop 을 보내고 끝날 때까지 기다립니다.
# 2) 세션이 없으면 java 프로세스에 SIGTERM 을 보냅니다.
set -uo pipefail
SESSION="${SESSION_NAME}"
SCREEN_BIN="/usr/bin/screen"
[ -x "\$SCREEN_BIN" ] || SCREEN_BIN="\$(command -v screen || true)"

has_session() {
  [ -n "\$SCREEN_BIN" ] || return 1
  "\$SCREEN_BIN" -list 2>/dev/null | grep -q "[.]\${SESSION}[[:space:]]"
}

if has_session; then
  "\$SCREEN_BIN" -S "\$SESSION" -p 0 -X stuff "\$(printf 'save-all flush\r')" 2>/dev/null || true
  sleep 2
  "\$SCREEN_BIN" -S "\$SESSION" -p 0 -X stuff "\$(printf 'stop\r')" 2>/dev/null || true
  for _ in \$(seq 1 90); do
    has_session || exit 0
    sleep 1
  done
  echo "[경고] 90초 안에 서버가 종료되지 않았습니다. 'screen -r \${SESSION}' 로 상태를 확인하세요." >&2
  exit 1
fi

if pgrep -f "java .*server\\.jar" >/dev/null 2>&1; then
  pkill -TERM -f "java .*server\\.jar" || true
fi
exit 0
EOF
chmod 755 "$MC_DIR/mc_stop.sh"
echo "  - ${MC_DIR}/mc_stop.sh"

cat > "$MC_DIR/start_bridge.sh" <<EOF
#!/usr/bin/env bash
# 휴대폰 PaperMC_Remote_v12.2.apk 용 브리지 실행 스크립트 (setup_oracle_mc.sh v${SCRIPT_VERSION} 자동 생성)
# - mobile_bridge.py 의 HTTP ${BRIDGE_PORT} / X-PIN / /api/status / /api/backup 프로토콜을 그대로 사용합니다.
# - 헤드리스 Linux 이므로 --no-qr 옵션으로 QR 출력을 끕니다.
# - 사용법: ./start_bridge.sh            (처음 실행 시 6자리 PIN 발급, ~/papermc/mobile_config.json 저장)
#           ./start_bridge.sh --reset-pin  (새 PIN 발급)
# - 오라클 방화벽에 ${BRIDGE_PORT} 를 열지 말고 SSH 터널로 연결하세요: oracle_connect.bat [5]
set -euo pipefail
DIR="\$(cd "\$(dirname "\$0")" && pwd)"
cd "\$DIR"
if [ ! -f "\$DIR/mobile_bridge.py" ]; then
  echo "[오류] \$DIR/mobile_bridge.py 가 없습니다. oracle_connect.bat [2] 로 업로드하세요." >&2
  exit 1
fi
exec python3 "\$DIR/mobile_bridge.py" --no-qr "\$@"
EOF
chmod 755 "$MC_DIR/start_bridge.sh"
echo "  - ${MC_DIR}/start_bridge.sh (python3 mobile_bridge.py --no-qr)"

if [ -f "$MC_DIR/mobile_bridge.py" ]; then
  if grep -q -- "--no-qr" "$MC_DIR/mobile_bridge.py" && grep -q -- "--port" "$MC_DIR/mobile_bridge.py"; then
    echo "  - mobile_bridge.py 확인: --no-qr / --port 옵션 존재"
  else
    echo "  [경고] mobile_bridge.py 에서 --no-qr 또는 --port 옵션을 찾지 못했습니다. 최신 v12.2 파일을 올렸는지 확인하세요."
  fi
else
  echo "  [안내] ${MC_DIR}/mobile_bridge.py 가 아직 없습니다. oracle_connect.bat [2] 로 업로드한 뒤 ./start_bridge.sh 를 실행하세요."
fi

# [6/7] 방화벽 --------------------------------------------------------------
echo "[6/7] 방화벽"

open_ports_iptables_rules() {
  # /etc/iptables/rules.v4 의 *filter INPUT 에서 첫 REJECT 규칙 앞에 ACCEPT 를 삽입합니다.
  local rules="$1" tcp_ports="$2" udp_ports="$3"
  $SUDO python3 - "$rules" "$tcp_ports" "$udp_ports" <<'PY'
import os
import sys

path = sys.argv[1]
tcp_ports = [p for p in sys.argv[2].split() if p]
udp_ports = [p for p in sys.argv[3].split() if p]

wanted = []
for port in tcp_ports:
    wanted.append((f"-A INPUT -p tcp -m state --state NEW -m tcp --dport {port} -j ACCEPT", port, "tcp"))
for port in udp_ports:
    wanted.append((f"-A INPUT -p udp -m state --state NEW -m udp --dport {port} -j ACCEPT", port, "udp"))

with open(path, "r", encoding="utf-8", errors="replace") as handle:
    lines = handle.read().splitlines()


def already_open(line, port, proto):
    stripped = line.strip()
    if not stripped.startswith("-A INPUT"):
        return False
    if f"--dport {port}" not in stripped:
        return False
    if f"-p {proto}" not in stripped and f"--protocol {proto}" not in stripped:
        return False
    return "-j ACCEPT" in stripped


additions = []
for rule_line, port, proto in wanted:
    if any(already_open(line, port, proto) for line in lines):
        print(f"  [이미 허용됨] {proto.upper()} {port}")
    else:
        additions.append(rule_line)

if not additions:
    sys.exit(0)

# *filter 섹션 안에서 첫 번째 INPUT REJECT 줄 앞(없으면 COMMIT 앞)에 삽입
insert_at = None
in_filter = False
for index, line in enumerate(lines):
    stripped = line.strip()
    if stripped == "*filter":
        in_filter = True
        continue
    if in_filter and stripped.startswith("-A INPUT") and "-j REJECT" in stripped:
        insert_at = index
        break
    if in_filter and stripped == "COMMIT":
        insert_at = index
        break

if insert_at is None:
    print("  [경고] *filter INPUT 규칙을 찾지 못해 rules.v4 끝에 추가합니다.", file=sys.stderr)
    insert_at = len(lines)

new_lines = lines[:insert_at] + additions + lines[insert_at:]
tmp_path = path + ".tmp"
with open(tmp_path, "w", encoding="utf-8", newline="\n") as handle:
    handle.write("\n".join(new_lines) + "\n")
os.replace(tmp_path, path)
for rule_line in additions:
    print(f"  [추가] {rule_line.strip()}")
PY
}

iptables_insert_live() {
  # rules.v4 파일이 없을 때: 현재 iptables INPUT 의 첫 REJECT 앞에 삽입
  local proto="$1" port="$2"
  if $SUDO iptables -C INPUT -p "$proto" -m state --state NEW -m "$proto" --dport "$port" -j ACCEPT 2>/dev/null; then
    echo "  [이미 허용됨] ${proto^^} ${port}"
    return 0
  fi
  local line_no
  line_no="$($SUDO iptables -L INPUT --line-numbers -n 2>/dev/null | awk '$2 == "REJECT" {print $1; exit}' || true)"
  if [ -n "$line_no" ]; then
    $SUDO iptables -I INPUT "$line_no" -p "$proto" -m state --state NEW -m "$proto" --dport "$port" -j ACCEPT
  else
    $SUDO iptables -A INPUT -p "$proto" -m state --state NEW -m "$proto" --dport "$port" -j ACCEPT
  fi
  echo "  [추가] iptables INPUT ${proto^^} ${port}"
}

if [ "$OPEN_PORTS" -eq 1 ]; then
  TCP_PORTS="25565"
  UDP_PORTS="19132"
  # GeyserMC 공식 문서(2026): Bedrock/Geyser 는 UDP 19132 와 함께 TCP 19132 도 사용(NetherNet)
  TCP_PORTS="${TCP_PORTS} 19132"
  if [ "$OPEN_BRIDGE_PORT" -eq 1 ]; then
    TCP_PORTS="${TCP_PORTS} ${BRIDGE_PORT}"
    echo "  [경고] --open-bridge-port: TCP ${BRIDGE_PORT} 브리지 포트를 인터넷에 엽니다. PIN 평문 HTTP 이므로 비권장입니다. SSH 터널([5])을 권장합니다."
  fi

  # (1) ufw: Oracle Cloud Ubuntu 는 UFW 로 규칙을 편집하지 말라고 공식 안내(재부팅 실패 사례).
  #     이미 활성화된 경우에만 허용 규칙을 추가하고, 새로 enable 하지 않습니다.
  if command -v ufw >/dev/null 2>&1; then
    if $SUDO ufw status 2>/dev/null | grep -q "Status: active"; then
      echo "  - ufw 가 이미 활성 상태입니다. 허용 규칙만 추가합니다. (ufw enable 는 하지 않음)"
      for p in $TCP_PORTS; do $SUDO ufw allow "${p}/tcp" >/dev/null || true; done
      for p in $UDP_PORTS; do $SUDO ufw allow "${p}/udp" >/dev/null || true; done
    else
      echo "  - ufw 비활성: Oracle Ubuntu 는 ufw 를 새로 켜면 재부팅 문제가 있어 사용하지 않고 iptables 를 수정합니다."
    fi
  fi

  # (2) iptables: Oracle 공식 권장대로 /etc/iptables/rules.v4 를 수정하고 iptables-restore
  RULES_FILE="/etc/iptables/rules.v4"
  if [ -f "$RULES_FILE" ]; then
    BACKUP_FILE="${RULES_FILE}.bak.$(date +%Y%m%d_%H%M%S)"
    $SUDO cp -a "$RULES_FILE" "$BACKUP_FILE"
    echo "  - 백업: ${BACKUP_FILE}"
    open_ports_iptables_rules "$RULES_FILE" "$TCP_PORTS" "$UDP_PORTS"
    if $SUDO sh -c "iptables-restore < '${RULES_FILE}'"; then
      echo "  - iptables-restore 적용 완료 (/etc/iptables/rules.v4)"
    else
      echo "  [오류] iptables-restore 실패. 백업(${BACKUP_FILE})을 확인하세요." >&2
    fi
  else
    echo "  - /etc/iptables/rules.v4 파일이 없어 현재 iptables 규칙에 직접 삽입합니다."
    for p in $TCP_PORTS; do iptables_insert_live tcp "$p"; done
    for p in $UDP_PORTS; do iptables_insert_live udp "$p"; done
    if command -v netfilter-persistent >/dev/null 2>&1; then
      $SUDO netfilter-persistent save || echo "  [경고] netfilter-persistent save 실패"
    elif [ -d /etc/iptables ]; then
      $SUDO sh -c 'iptables-save > /etc/iptables/rules.v4' || echo "  [경고] iptables-save 저장 실패"
    else
      echo "  [안내] 재부팅 후에도 유지하려면 'iptables-persistent' 패키지 설치를 권장합니다."
    fi
  fi

  echo "  [중요] Oracle Cloud 콘솔의 VCN Security List > Ingress Rules 도 열어야 외부에서 접속됩니다:"
  echo "     - TCP ${TCP_PORTS// /, }  /  UDP ${UDP_PORTS// /, }   (Source CIDR 0.0.0.0/0)"
  echo "     - ${BRIDGE_PORT} 포트는 $([ "$OPEN_BRIDGE_PORT" -eq 1 ] && echo '지금 열려 있습니다. 보안 설정을 확인하세요.' || echo '닫힌 상태입니다. SSH 터널로 사용하세요.')"
  echo "  [보안] 인터넷에 공개되므로 server.properties 에 white-list=true, online-mode=true 를 권장합니다."
else
  echo "  - --open-ports 옵션이 없어 방화벽을 변경하지 않았습니다. (기본: 8765 브리지 포트도 닫힘)"
  echo "    나중에 열려면: bash ~/papermc/setup_oracle_mc.sh --accept-eula --open-ports"
  echo "    수동으로 /etc/iptables/rules.v4 의 INPUT REJECT 줄 위에 아래 두 줄을 추가하세요:"
  echo "      -A INPUT -p tcp -m state --state NEW -m tcp --dport 25565 -j ACCEPT"
  echo "      -A INPUT -p udp -m state --state NEW -m udp --dport 19132 -j ACCEPT"
  echo "      -A INPUT -p tcp -m state --state NEW -m tcp --dport 19132 -j ACCEPT"
  echo "    적용: sudo iptables-restore < /etc/iptables/rules.v4   (UFW 는 새로 켜지 마세요)"
fi

# [7/7] systemd 서비스 -------------------------------------------------------
echo "[7/7] systemd 서비스"
if [ "$INSTALL_SERVICE" -eq 1 ]; then
  UNIT_PATH="/etc/systemd/system/papermc.service"
  $SUDO tee "$UNIT_PATH" >/dev/null <<EOF
# PaperMC Minecraft Server (setup_oracle_mc.sh v${SCRIPT_VERSION} 자동 생성)
# - Ubuntu(Oracle Cloud) systemd 서비스
# - screen 세션 '${SESSION_NAME}' 에서 실행하며, stop 시 콘솔에 save-all flush + stop 을 보내 안전 종료합니다.
[Unit]
Description=PaperMC Minecraft Server (${MC_DIR})
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${TARGET_USER}
Group=${TARGET_GROUP}
WorkingDirectory=${MC_DIR}
ExecStart=/usr/bin/screen -DmS ${SESSION_NAME} "${MC_DIR}/start.sh"
ExecStop="${MC_DIR}/mc_stop.sh"
TimeoutStopSec=120
SuccessExitStatus=143
Restart=on-failure
RestartSec=15

[Install]
WantedBy=multi-user.target
EOF
  $SUDO chmod 644 "$UNIT_PATH"
  $SUDO systemctl daemon-reload
  if $SUDO systemctl enable papermc.service; then
    echo "  - ${UNIT_PATH} 생성 및 부팅 시 자동 시작 활성화 완료"
  else
    echo "  [경고] systemctl enable 실패. 'sudo systemctl enable papermc.service' 를 직접 실행하세요."
  fi
  echo "  - 서버 시작  : sudo systemctl start papermc"
  echo "  - 상태 확인  : sudo systemctl status papermc --no-pager"
  echo "  - 안전 종료  : sudo systemctl stop papermc   (콘솔에 stop 전송 후 종료 대기)"
  echo "  - 콘솔 보기  : screen -r ${SESSION_NAME}     (나가기: Ctrl+A 다음 D)"
  echo "  - 로그       : tail -f ${MC_DIR}/logs/latest.log"
else
  echo "  - --install-service 미지정: systemd 서비스를 만들지 않았습니다."
  echo "    부팅 시 자동 시작을 원하면: bash ~/papermc/setup_oracle_mc.sh --accept-eula --install-service"
  echo "    수동 실행: cd ${MC_DIR} && screen -S ${SESSION_NAME} ./start.sh"
  echo "    안전 종료: bash ${MC_DIR}/mc_stop.sh"
fi

# 소유권 정리 (root 로 실행한 경우 파일이 root 소유가 되지 않도록)
if [ "$(id -u)" -eq 0 ]; then
  chown -R "${TARGET_USER}:${TARGET_GROUP}" "$MC_DIR" 2>/dev/null || true
fi

echo ""
echo "============================================================"
echo "  설치 완료"
echo "============================================================"
echo "  작업 폴더 : ${MC_DIR}"
echo "  서버       : ${PAPER_VERSION:-수동 배치 필요}${PAPER_BUILD:+ (build ${PAPER_BUILD}, ${PAPER_CHANNEL})} / Java ${JAVA_MAJOR}"
echo "  메모리     : -Xms${HEAP_MB}M -Xmx${HEAP_MB}M"
echo "  EULA       : $([ "$EULA_OK" -eq 1 ] && echo 'eula=true 작성됨' || echo '미동의 (--accept-eula 필요)')"
echo ""
echo "다음 단계:"
echo "  1) 서버 시작        : sudo systemctl start papermc   (또는 screen -S ${SESSION_NAME} ${MC_DIR}/start.sh)"
echo "  2) 월드 올리기      : PC 에서 oracle_connect.bat [3] 실행 (server\\world -> ~/papermc/world)"
echo "  3) 휴대폰 브리지    : cd ${MC_DIR} && ./start_bridge.sh   (PIN 발급, SSH 터널 oracle_connect.bat [5] 권장)"
echo "  4) OCI 콘솔 Ingress : Security List 에 TCP 25565, UDP 19132, TCP 19132 추가"
echo "     (전체 안내: oracle_cloud\\오라클_클라우드_24시간_가이드.txt)"
echo "  * ${BRIDGE_PORT} 브리지 포트는 방화벽에 열지 말고 SSH 터널(-L ${BRIDGE_PORT}:127.0.0.1:${BRIDGE_PORT})을 사용하세요."
echo "============================================================"
