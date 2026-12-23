#!/usr/bin/env bash
# Zero-config hardware detection + profile selection for Velocity dual-server kit.
# Usage: apply_profile.sh <velocity_root> [requested_profile]
#   requested_profile: auto (default) | low | balanced_gaming | dedicated_16g | high | 1 | 2 | 3 | --max-mods
# Also generates forwarding.secret randomly on first run (never hardcoded) and syncs templates.
set -euo pipefail

ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
REQUESTED="${2:-auto}"

# ---- hardware detection (Linux /proc/meminfo; env overrides for tests) ----
TOTAL_MB="${VELOCITY_TEST_TOTAL_MB:-}"
AVAIL_MB="${VELOCITY_TEST_AVAIL_MB:-}"
CPU_CORES="${VELOCITY_TEST_CPU:-}"
if [ -z "$TOTAL_MB" ]; then
  if [ -r /proc/meminfo ]; then
    TOTAL_KB="$(awk '/^MemTotal:/{print $2}' /proc/meminfo)"
    AVAIL_KB="$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)"
    if [ -z "$AVAIL_KB" ]; then
      AVAIL_KB="$(awk '/^MemFree:|^Buffers:|^Cached:/{s+=$2} END{print s+0}' /proc/meminfo)"
    fi
    TOTAL_MB=$(( ${TOTAL_KB:-0} / 1024 ))
    AVAIL_MB=$(( ${AVAIL_KB:-0} / 1024 ))
  elif [ "$(uname -s 2>/dev/null || echo unknown)" = "Darwin" ]; then
    TOTAL_BYTES="$(sysctl -n hw.memsize 2>/dev/null || echo 0)"
    TOTAL_MB=$(( TOTAL_BYTES / 1024 / 1024 ))
    AVAIL_MB=$(( TOTAL_MB * 60 / 100 ))
  else
    TOTAL_MB=0
    AVAIL_MB=0
  fi
fi
if [ -z "$AVAIL_MB" ]; then AVAIL_MB=0; fi
if [ -z "$CPU_CORES" ]; then
  CPU_CORES="$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null || echo 1)"
fi

REQ="$(printf '%s' "$REQUESTED" | tr '[:upper:]' '[:lower:]')"
AUTO=0
KEY=""
case "$REQ" in
  ""|auto|none|0)
    AUTO=1
    if [ "$TOTAL_MB" -le 8192 ] || [ "$AVAIL_MB" -lt 4096 ]; then
      KEY="low"
    elif [ "$TOTAL_MB" -ge 24576 ]; then
      KEY="high"
    elif [ "$TOTAL_MB" -lt 12288 ]; then
      KEY="low"
    elif [ $(( AVAIL_MB * 100 )) -lt $(( TOTAL_MB * 55 )) ]; then
      KEY="balanced_gaming"
    else
      KEY="dedicated_16g"
    fi
    ;;
  1|dedicated_16g) KEY="dedicated_16g" ;;
  2|balanced_gaming) KEY="balanced_gaming" ;;
  3|max_mods_8g|--max-mods) KEY="max_mods_8g" ;;
  low) KEY="low" ;;
  high) KEY="high" ;;
  *)
    echo "[ERROR] Unknown profile: $REQUESTED - use auto, low, balanced_gaming, dedicated_16g, high, 1, 2, 3, --max-mods"
    exit 2
    ;;
esac

case "$KEY" in
  low)
    LABEL="저사양 라이트"; LABEL_EN="Low auto-light"
    RAM_VELOCITY="256M"; RAM_NEOFORGE="3G"; RAM_PAPER="1.5G"
    VELOCITY_MB=256; NEOFORGE_MB=3072; PAPER_MB=1536
    RAM_TOTAL="4.75G"; VIEW_DISTANCE=6; SIM_DISTANCE=4; MAX_PLAYERS=5
    ;;
  balanced_gaming)
    LABEL="16GB 게이밍+서버"; LABEL_EN="16GB Gaming + Server"
    RAM_VELOCITY="512M"; RAM_NEOFORGE="4G"; RAM_PAPER="2G"
    VELOCITY_MB=512; NEOFORGE_MB=4096; PAPER_MB=2048
    RAM_TOTAL="6.5G"; VIEW_DISTANCE=8; SIM_DISTANCE=6; MAX_PLAYERS=10
    ;;
  dedicated_16g)
    LABEL="16GB 전용"; LABEL_EN="16GB Dedicated"
    RAM_VELOCITY="1G"; RAM_NEOFORGE="6G"; RAM_PAPER="3G"
    VELOCITY_MB=1024; NEOFORGE_MB=6144; PAPER_MB=3072
    RAM_TOTAL="10G"; VIEW_DISTANCE=10; SIM_DISTANCE=6; MAX_PLAYERS=15
    ;;
  high)
    LABEL="고사양 24GB+"; LABEL_EN="High 24GB+"
    RAM_VELOCITY="1G"; RAM_NEOFORGE="10G"; RAM_PAPER="4G"
    VELOCITY_MB=1024; NEOFORGE_MB=10240; PAPER_MB=4096
    RAM_TOTAL="15G"; VIEW_DISTANCE=12; SIM_DISTANCE=8; MAX_PLAYERS=20
    ;;
  max_mods_8g)
    LABEL="16GB 전용 + 8G NeoForge"; LABEL_EN="16GB Dedicated + 8G NeoForge"
    RAM_VELOCITY="1G"; RAM_NEOFORGE="8G"; RAM_PAPER="3G"
    VELOCITY_MB=1024; NEOFORGE_MB=8192; PAPER_MB=3072
    RAM_TOTAL="12G"; VIEW_DISTANCE=10; SIM_DISTANCE=6; MAX_PLAYERS=15
    ;;
esac

if [ $(( TOTAL_MB % 1024 )) -eq 0 ]; then
  TOTAL_TXT="$(( TOTAL_MB / 1024 ))GB"
else
  TOTAL_TXT="$(awk -v m="$TOTAL_MB" 'BEGIN{printf "%.1fGB", m/1024}')"
fi
AVAIL_TXT="$(awk -v m="$AVAIL_MB" 'BEGIN{printf "%.1fGB", m/1024}')"
if [ "$AUTO" = "1" ]; then MODE_TXT="자동"; else MODE_TXT="수동"; fi
BANNER="감지: RAM $TOTAL_TXT (가용 $AVAIL_TXT) · CPU ${CPU_CORES}코어 → ${MODE_TXT} '$LABEL' 적용"

# ---- forwarding.secret: random on first run, never hardcoded ----
SECRET_FILE="$ROOT/forwarding.secret"
needs_secret=0
if [ ! -s "$SECRET_FILE" ]; then needs_secret=1; fi
if [ -s "$SECRET_FILE" ]; then
  cur="$(tr -d '\r\n' < "$SECRET_FILE")"
  case "$cur" in
    REPLACE_*|PLACEHOLDER*|__*__|"") needs_secret=1 ;;
  esac
fi
if [ "$needs_secret" = "1" ]; then
  secret="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf '%s' "$secret" > "$SECRET_FILE"
  chmod 600 "$SECRET_FILE" 2>/dev/null || true
  echo "[OK] forwarding.secret generated randomly - value not printed"
fi
secret="$(tr -d '\r\n' < "$SECRET_FILE")"

replace_secret() {
  src="$1"
  dst="$2"
  if [ -f "$src" ]; then
    mkdir -p "$(dirname "$dst")"
    tmp="$dst.tmp.$$"
    sed "s/__VELOCITY_FORWARDING_SECRET__/$secret/g" "$src" > "$tmp"
    mv "$tmp" "$dst"
  fi
}
replace_secret "$ROOT/lobby_backend/config/paper-global.yml.template" "$ROOT/lobby_backend/config/paper-global.yml"
replace_secret "$ROOT/mods_backend/config/neovelocity-common.toml.template" "$ROOT/mods_backend/config/neovelocity-common.toml"
replace_secret "$ROOT/mods_backend/config/neoforwarding-server.toml.template" "$ROOT/mods_backend/config/neoforwarding-server.toml"

# ---- apply profile: logs + server.properties + user_jvm_args ----
mkdir -p "$ROOT/logs" "$ROOT/mods_backend" "$ROOT/lobby_backend"

{
  echo "$BANNER"
  if [ "$KEY" = "low" ]; then
    echo "경고: RAM $TOTAL_TXT (가용 $AVAIL_TXT) — 듀얼 서버에는 빠듯합니다. Velocity+NeoForge+Paper 3개를 동시에 띄우지 말고 단일 서버(Paper 또는 NeoForge 하나)로 줄이는 폴백을 권장합니다."
  fi
} > "$ROOT/logs/profile_banner.txt"

{
  echo "#!/usr/bin/env bash"
  echo "# auto-generated by tools/apply_profile.sh"
  echo "export PROFILE_ID=\"$KEY\""
  echo "export PROFILE_LABEL_EN=\"$LABEL_EN\""
  echo "export RAM_VELOCITY=\"$RAM_VELOCITY\""
  echo "export RAM_NEOFORGE=\"$RAM_NEOFORGE\""
  echo "export RAM_PAPER=\"$RAM_PAPER\""
  echo "export RAM_TOTAL=\"$RAM_TOTAL\""
  echo "export VELOCITY_MB=\"$VELOCITY_MB\""
  echo "export NEOFORGE_MB=\"$NEOFORGE_MB\""
  echo "export PAPER_MB=\"$PAPER_MB\""
  echo "export VIEW_DISTANCE=\"$VIEW_DISTANCE\""
  echo "export SIM_DISTANCE=\"$SIM_DISTANCE\""
  echo "export MAX_PLAYERS=\"$MAX_PLAYERS\""
} > "$ROOT/logs/profile.sh"
chmod +x "$ROOT/logs/profile.sh"

{
  printf 'PROFILE_ID=%s\r\n' "$KEY"
  printf 'PROFILE_LABEL_EN=%s\r\n' "$LABEL_EN"
  printf 'RAM_VELOCITY=%s\r\n' "$RAM_VELOCITY"
  printf 'RAM_NEOFORGE=%s\r\n' "$RAM_NEOFORGE"
  printf 'RAM_PAPER=%s\r\n' "$RAM_PAPER"
  printf 'RAM_TOTAL=%s\r\n' "$RAM_TOTAL"
  printf 'VELOCITY_MB=%s\r\n' "$VELOCITY_MB"
  printf 'NEOFORGE_MB=%s\r\n' "$NEOFORGE_MB"
  printf 'PAPER_MB=%s\r\n' "$PAPER_MB"
  printf 'VIEW_DISTANCE=%s\r\n' "$VIEW_DISTANCE"
  printf 'SIM_DISTANCE=%s\r\n' "$SIM_DISTANCE"
  printf 'MAX_PLAYERS=%s\r\n' "$MAX_PLAYERS"
} > "$ROOT/logs/profile.env"

{
  printf '@echo off\r\n'
  printf 'chcp 65001 >nul\r\n'
  printf 'setlocal EnableExtensions\r\n'
  printf 'rem auto-generated by tools/apply_profile.sh\r\n'
  printf 'set "PROFILE_ID=%s"\r\n' "$KEY"
  printf 'set "PROFILE_LABEL_EN=%s"\r\n' "$LABEL_EN"
  printf 'set "RAM_VELOCITY=%s"\r\n' "$RAM_VELOCITY"
  printf 'set "RAM_NEOFORGE=%s"\r\n' "$RAM_NEOFORGE"
  printf 'set "RAM_PAPER=%s"\r\n' "$RAM_PAPER"
  printf 'set "RAM_TOTAL=%s"\r\n' "$RAM_TOTAL"
  printf 'set "VELOCITY_MB=%s"\r\n' "$VELOCITY_MB"
  printf 'set "NEOFORGE_MB=%s"\r\n' "$NEOFORGE_MB"
  printf 'set "PAPER_MB=%s"\r\n' "$PAPER_MB"
  printf 'set "VIEW_DISTANCE=%s"\r\n' "$VIEW_DISTANCE"
  printf 'set "SIM_DISTANCE=%s"\r\n' "$SIM_DISTANCE"
  printf 'set "MAX_PLAYERS=%s"\r\n' "$MAX_PLAYERS"
  printf 'endlocal\r\n'
} > "$ROOT/logs/profile.bat"

set_prop() {
  file="$1"
  key="$2"
  val="$3"
  if [ -f "$file" ]; then
    tmp="$file.tmp.$$"
    grep -v "^${key}=" "$file" > "$tmp" || true
    printf '%s=%s\n' "$key" "$val" >> "$tmp"
    mv "$tmp" "$file"
  fi
}
set_prop "$ROOT/lobby_backend/server.properties" view-distance "$VIEW_DISTANCE"
set_prop "$ROOT/lobby_backend/server.properties" simulation-distance "$SIM_DISTANCE"
set_prop "$ROOT/lobby_backend/server.properties" max-players "$MAX_PLAYERS"
set_prop "$ROOT/mods_backend/server.properties" view-distance "$VIEW_DISTANCE"
set_prop "$ROOT/mods_backend/server.properties" simulation-distance "$SIM_DISTANCE"
set_prop "$ROOT/mods_backend/server.properties" max-players "$MAX_PLAYERS"

{
  echo "# Velocity dual-server NeoForge heap - generated by tools/apply_profile.sh"
  echo "-Xms512M"
  echo "-Xmx${NEOFORGE_MB}M"
} > "$ROOT/mods_backend/user_jvm_args.txt"

{
  echo "profile_id=$KEY"
  echo "profile_label=$LABEL"
  echo "auto=$AUTO"
  echo "velocity=$RAM_VELOCITY"
  echo "neoforge=$RAM_NEOFORGE"
  echo "paper=$RAM_PAPER"
  echo "view_distance=$VIEW_DISTANCE"
  echo "simulation_distance=$SIM_DISTANCE"
  echo "max_players=$MAX_PLAYERS"
  echo "hardware_total_mb=$TOTAL_MB"
  echo "hardware_available_mb=$AVAIL_MB"
  echo "hardware_cpu_cores=$CPU_CORES"
} > "$ROOT/logs/profile_last.txt"

echo "[OK] $BANNER"
if [ "$KEY" = "low" ]; then
  echo "경고: RAM $TOTAL_TXT (가용 $AVAIL_TXT) — 듀얼 서버에는 빠듯합니다. 단일 서버(Paper 또는 NeoForge 하나) 폴백을 권장합니다."
fi
