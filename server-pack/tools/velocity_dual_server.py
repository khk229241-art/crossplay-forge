#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Velocity 듀얼 서버(lobby=Paper + mods=NeoForge) + 무설정 하드웨어 자동 튜닝 키트 생성기.

구조
  플레이어(인터넷)
    ├─ Java    TCP 25565 ─┐
    └─ Bedrock TCP+UDP 19132 (NetherNet) ─┤
                                         ▼
                 Velocity 4.4.1 프론트 프록시 (proxy/)
                   plugins: Geyser-Velocity 2.12.2 + floodgate-velocity 2.2.5
                   velocity.toml: bind 0.0.0.0:25565, modern forwarding
                     ├─ lobby = 127.0.0.1:25566  (Paper 26.3, plugins 서버)
                     └─ mods  = 127.0.0.1:25567  (NeoForge 26.3, 모드 서버)
  * 25566/25567 은 127.0.0.1 루프백 전용입니다. 공유기/방화벽에서 절대 열지 마세요.
  * forwarding.secret 은 하드코딩하지 않습니다. 첫 실행 때 tools/apply_profile 이
    무작위 32자 값을 생성해 forwarding.secret 에 쓰고 Paper 설정에 반영합니다.
  * 시작 스크립트는 기본이 auto 입니다: 총 RAM / 가용 RAM / CPU 코어를 감지해
    low / balanced_gaming / dedicated_16g / high 프로필을 자동 적용하고
    server.properties(view-distance, simulation-distance, max-players)와
    user_jvm_args.txt(NeoForge 힙)를 자동으로 맞춥니다.
    수동 지정은 --profile low|balanced_gaming|dedicated_16g|high|1|2|3 (선택).

사용 예
  python velocity_dual_server.py --out ./velocity_dual_server
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from hardware_autotune import AUTO_PROFILES, MANUAL_ALIASES, PROFILE_ORDER

GENERATOR = "velocity_dual_server.py"
GENERATOR_VERSION = "1.1.0"

# 포트
JAVA_FRONT_PORT = 25565      # Velocity bind (공개 TCP)
BEDROCK_PORT = 19132         # Geyser-Velocity (공개 TCP+UDP, NetherNet)
PAPER_PORT = 25566           # Paper lobby backend (127.0.0.1 전용)
NEOFORGE_PORT = 25567        # NeoForge mods backend (127.0.0.1 전용)
TRANSPORT = "nethernet"
BEDROCK_PROTOCOLS = "TCP+UDP"

ALL_PROFILES = AUTO_PROFILES
P1 = ALL_PROFILES["dedicated_16g"]   # legacy [1]
P2 = ALL_PROFILES["balanced_gaming"]  # legacy [2]
P3 = ALL_PROFILES["max_mods_8g"]      # legacy [3] / --max-mods
PLOW = ALL_PROFILES["low"]
PHIGH = ALL_PROFILES["high"]

# 핀 고정 (2026-12-23 KST 확인)
VELOCITY_PIN: dict[str, Any] = {
    "file": "velocity-4.4.1-1.jar",
    "version": "4.4.1",
    "build": 1,
    "url": "https://fill-data.papermc.io/v1/objects/b42e65870c967e066c4ec464fcebfa115658facb676e0cce6077116b094e0b78/velocity-4.4.1-1.jar",
    "sha256": "b42e65870c967e066c4ec464fcebfa115658facb676e0cce6077116b094e0b78",
    "java_min": 25,
    "place": "proxy/",
}

PAPER_PIN: dict[str, Any] = {
    "file": "paper-26.3-277.jar",
    "version": "26.3",
    "build": 277,
    "url": "https://fill-data.papermc.io/v1/objects/7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425/paper-26.3-277.jar",
    "java_min": 25,
    "place": "lobby_backend/",
    "note": "paper-26.3-277.jar / paper-26.3.jar / paper.jar 중 아무 이름으로나 넣으면 됩니다.",
}

GEYSER_VELOCITY_PIN: dict[str, Any] = {
    "file": "Geyser-Velocity.jar",
    "version": "2.12.2",
    "build": 1351,
    "url": "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/velocity",
    "sha256": "36071cc7bbb654b0d1e49f2d2259b58eeba418b2341aa4c180a0297c7605441b",
    "place": "proxy/plugins/",
    "note": "Geyser 는 프록시(Velocity)에만 설치합니다. 백엔드 lobby/mods 에는 넣지 마세요.",
}

FLOODGATE_VELOCITY_PIN: dict[str, Any] = {
    "file": "floodgate-velocity.jar",
    "version": "2.2.5",
    "build": 143,
    "url": "https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/velocity",
    "sha256": "6f07bb5e0c7ba31c91cc24e7bbf83b1b6b48105fd23ac54f7b5190edd7720113",
    "place": "proxy/plugins/",
    "note": "proxy/plugins/floodgate-velocity.jar 로 넣으면 Bedrock 계정이 Java 정품 없이 접속합니다.",
}

SECRET_PLACEHOLDER = "REPLACE_WITH_RANDOM_SECRET__RUN_start_velocity_all"
NEED_GENERATE_SECRET_PLACEHOLDER = "__VELOCITY_FORWARDING_SECRET__"


# ---------------------------------------------------------------------------
# 안전한 파일 쓰기 (.bat: ASCII+CRLF+BOM 없음 / .sh: LF+0755 / .ps1: UTF-8 BOM+CRLF)
# ---------------------------------------------------------------------------
def _ascii_crlf(text: str) -> bytes:
    if text.startswith("\ufeff"):
        text = text.lstrip("\ufeff")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    for idx, ch in enumerate(text):
        if ord(ch) >= 128:
            raise ValueError(f".bat 에 비ASCII 문자가 있습니다(위치 {idx}): {ch!r}")
    if not text.endswith("\n"):
        text += "\n"
    return text.replace("\n", "\r\n").encode("ascii")


def write_bat(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(_ascii_crlf(text))


def write_sh(path: Path, text: str) -> None:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if not text.endswith("\n"):
        text += "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))
    os.chmod(path, 0o755)


def write_ps1(path: Path, text: str) -> None:
    text = text.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff")
    if not text.endswith("\n"):
        text += "\n"
    data = b"\xef\xbb\xbf" + text.replace("\n", "\r\n").encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def write_text(path: Path, text: str) -> None:
    text = text.replace("\r\n", "\n")
    if not text.endswith("\n"):
        text += "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))


# ---------------------------------------------------------------------------
# 템플릿
# ---------------------------------------------------------------------------
def velocity_toml_text() -> str:
    return f"""# Velocity {VELOCITY_PIN['version']} 듀얼 서버 프론트 프록시 설정 (generated by {GENERATOR})
# Java 입구: 0.0.0.0:{JAVA_FRONT_PORT} TCP (이 파일의 bind)
# Bedrock 입구: {BEDROCK_PORT} TCP+UDP (Geyser-Velocity 플러그인, transport {TRANSPORT})
# 백엔드 25566/25567 은 루프백(127.0.0.1) 전용 — 공유기/방화벽에서 절대 열지 마세요.
config-version = "2.9"

bind = "0.0.0.0:{JAVA_FRONT_PORT}"
motd = "<#09add3>Dual Server</#09add3> <gray>lobby + mods</gray>"
show-max-players = 100
online-mode = true
force-key-authentication = true
prevent-client-proxy-connections = false
# Velocity modern forwarding: forwarding.secret 파일의 무작위 비밀값을 백엔드와 공유합니다.
player-info-forwarding-mode = "modern"
forwarding-secret-file = "forwarding.secret"
announce-forge = false
kick-existing-players = false
ping-passthrough = "disabled"
enable-player-address-logging = true

[servers]
# Paper 26.3 lobby/plugins 백엔드 — 루프백 전용
lobby = "127.0.0.1:{PAPER_PORT}"
# NeoForge 26.3 mods 백엔드 — 루프백 전용
mods = "127.0.0.1:{NEOFORGE_PORT}"
try = ["lobby"]

[forced-hosts]

[advanced]
compression-threshold = 256
compression-level = -1
login-ratelimit = 3000
connection-timeout = 5000
read-timeout = 30000

[advanced.proxy-protocol]
[advanced.tcp-fast-open]
[advanced.bungee-plugin-message-channel]
enabled = true
[advanced.show-ping-requests]
enabled = false
[advanced.respond-with-connection-request]
enabled = true
[advanced.announce-proxy-commands]
enabled = true
[advanced.log-command-executions]
enabled = false
[advanced.log-player-connections]
enabled = true

[query]
enabled = false
port = 25577
map = "Velocity"
show-plugins = false
"""


def geyser_velocity_yaml_text() -> str:
    return f"""# Geyser-Velocity ({GEYSER_VELOCITY_PIN['version']} build {GEYSER_VELOCITY_PIN['build']}) — proxy/plugins/Geyser-Velocity/config.yml
# generated by {GENERATOR}
# Geyser 는 프록시에만 설치합니다. Bedrock {BEDROCK_PORT} TCP+UDP 로 받아 Velocity 로 넘깁니다.
bedrock:
  address: 0.0.0.0
  port: {BEDROCK_PORT}
  clone-remote-port: false
  # Bedrock 26.60+ 필수: NetherNet. raknet 이면 Terracotta / InitialConnection-149 원인
  transport: {TRANSPORT}
  webrtc-port: 0
  signaling:
    mode: builtin
    stun-discovery: true
    # 공유기(NAT) 뒤 Door / InitialConnection-83 이 나오면 공인 IP 를 적으세요: ["내공인IP:{BEDROCK_PORT}"]
    advertise-addresses: []
  motd1: "Dual Server"
  motd2: "Java {JAVA_FRONT_PORT} TCP / Bedrock {BEDROCK_PORT} TCP+UDP"
  server-name: "Dual Server"
  compression-level: 2
  enable-proxy-protocol: false

advanced:
  mtu: 1400
  use-direct-byte-buffers: true
  cache-chunks: true

java:
  # Velocity 프론트 프록시 내부 주소 (Geyser-Velocity 는 프록시 자신에게 연결)
  address: auto
  port: {JAVA_FRONT_PORT}
  auth-type: floodgate
  allow-password-authentication: true
  use-proxy-protocol: false
  forward-hostname: false

floodgate-key-file: key.pem
command-suggestions: true
passthrough-motd: true
passthrough-player-counts: true
forward-player-ping: true
max-players: 100
allow-third-party-capes: true
show-cooldown: actionbar
show-coordinates: true
above-bedrock-nether-building: true
force-resource-packs: false
xbox-achievements-enabled: false
config-version: 4
"""


def floodgate_velocity_yaml_text() -> str:
    return f"""# Floodgate-Velocity — proxy/plugins/floodgate-velocity/config.yml (generated by {GENERATOR})
# 프록시에서 Bedrock 계정을 Java 계정 없이 통과시킵니다. key.pem 은 절대 공유하지 마세요.
key-file-name: key.pem
username-prefix: "."
replace-spaces: true
default-locale: ko_KR
player-link:
  enabled: true
  require-linking: false
  enable-own-linking: true
  allowed-linking-methods:
    - GLOBAL_LINKING
debug: false
config-version: 3
"""


def paper_server_properties_text() -> str:
    return "\n".join(
        [
            f"# Paper 26.3 lobby backend — 127.0.0.1:{PAPER_PORT} 루프백 전용 (Velocity 뒤)",
            f"# generated by {GENERATOR} — view-distance/simulation-distance/max-players 는 시작 스크립트가 자동 튜닝",
            "motd=Velocity Lobby - Paper 26.3",
            "server-ip=127.0.0.1",
            f"server-port={PAPER_PORT}",
            "# Velocity modern forwarding 이 인증을 대신하므로 반드시 false",
            "online-mode=false",
            "enforce-secure-profile=false",
            "allow-flight=true",
            "max-players=15",
            "difficulty=normal",
            "gamemode=adventure",
            "view-distance=10",
            "simulation-distance=6",
            "enable-command-block=true",
            "spawn-protection=0",
            "pvp=true",
            "white-list=false",
            "enforce-whitelist=false",
            "sync-chunk-writes=true",
            "prevent-proxy-connections=false",
            "enable-query=false",
        ]
    )


def neoforge_server_properties_text() -> str:
    return "\n".join(
        [
            f"# NeoForge 26.3 mods backend — 127.0.0.1:{NEOFORGE_PORT} 루프백 전용 (Velocity 뒤)",
            f"# generated by {GENERATOR} — view-distance/simulation-distance/max-players 는 시작 스크립트가 자동 튜닝",
            "motd=Velocity Mods - NeoForge 26.3",
            "server-ip=127.0.0.1",
            f"server-port={NEOFORGE_PORT}",
            "# Velocity modern forwarding 이 인증을 대신하므로 반드시 false",
            "online-mode=false",
            "enforce-secure-profile=false",
            "allow-flight=true",
            "max-players=15",
            "difficulty=normal",
            "gamemode=survival",
            "view-distance=10",
            "simulation-distance=6",
            "enable-command-block=true",
            "spawn-protection=0",
            "pvp=true",
            "white-list=false",
            "enforce-whitelist=false",
            "sync-chunk-writes=true",
            "prevent-proxy-connections=false",
            "enable-query=false",
        ]
    )


def eula_text() -> str:
    return "\n".join(
        [
            "# Mojang EULA: https://aka.ms/MinecraftEULA",
            "# 생성기는 EULA 를 자동으로 동의하지 않습니다. 확인 후 직접 true 로 바꾸세요.",
            "eula=false",
        ]
    )


def paper_global_template_text() -> str:
    return f"""# Paper 26.3 lobby backend — config/paper-global.yml 템플릿 (generated by {GENERATOR})
# start_velocity_all 스크립트가 아래 secret 자리표시자를 forwarding.secret 값으로 바꿔
# config/paper-global.yml 을 만듭니다. 직접 붙여넣지 마세요.
proxies:
  velocity:
    enabled: true
    online-mode: true
    secret: "{NEED_GENERATE_SECRET_PLACEHOLDER}"
"""


def neovelocity_template_text() -> str:
    return f"""# NeoVelocity modern forwarding 템플릿 — NeoForge mods backend (generated by {GENERATOR})
# mods_backend/mods 에 NeoVelocity(또는 NeoForwarding)를 넣으면 config/neovelocity-common.toml 이 생성됩니다.
# 이 템플릿은 시작 스크립트가 forwarding.secret 값으로 채워 복사합니다. 키 이름이 다르면 생성된 파일을 확인해 맞추세요.
forwarding-secret = "{NEED_GENERATE_SECRET_PLACEHOLDER}"
login-custom-packet-catchall = false
"""


def neoforwarding_template_text() -> str:
    return f"""# NeoForwarding modern forwarding 템플릿 — NeoForge mods backend (generated by {GENERATOR})
# NeoForwarding 사용 시 config/neoforwarding-server.toml 의 키에 비밀값을 넣고 enableForwarding = true 로 바꾸세요.
enableForwarding = true
forwardingSecret = "{NEED_GENERATE_SECRET_PLACEHOLDER}"
"""


def start_velocity_bat_text() -> str:
    return "\n".join(
        [
            "@echo off",
            "chcp 65001 >nul",
            "setlocal EnableExtensions",
            "title Velocity Dual-Server Starter - Auto Hardware Tune",
            'cd /d "%~dp0"',
            "",
            'set "ARG1=%~1"',
            'set "ARG2=%~2"',
            'set "REQUESTED=auto"',
            'if "%ARG1%"=="--profile" set "REQUESTED=%ARG2%"',
            'if not "%ARG1%"=="" if not "%ARG1%"=="--profile" set "REQUESTED=%ARG1%"',
            "",
            "echo [INFO] Velocity Dual-Server Starter: zero-config hardware detection",
            "echo [INFO] Optional override: start_velocity_all.bat --profile low",
            "echo [INFO] Profiles: auto, low, balanced_gaming, dedicated_16g, high, 1, 2, 3, --max-mods",
            'powershell -NoProfile -ExecutionPolicy Bypass -File "tools\\apply_profile.ps1" -Root "%CD%" -Requested "%REQUESTED%"',
            "if errorlevel 1 goto :profile_failed",
            'if not exist "logs\\profile.env" goto :profile_failed',
            'for /f "usebackq tokens=1,* delims==" %%A in ("logs\\profile.env") do set "%%A=%%B"',
            'if exist "logs\\profile_banner.txt" type "logs\\profile_banner.txt"',
            "echo [INFO] Profile: %PROFILE_ID% - RAM Velocity %RAM_VELOCITY% + NeoForge %RAM_NEOFORGE% + Paper %RAM_PAPER%",
            "echo [INFO] view-distance %VIEW_DISTANCE% / simulation-distance %SIM_DISTANCE% / max-players %MAX_PLAYERS%",
            "echo [INFO] Public ports: Java 25565 TCP, Bedrock 19132 TCP+UDP nethernet",
            "echo [INFO] Loopback only: Paper 127.0.0.1:25566, NeoForge 127.0.0.1:25567",
            "",
            "java -version >nul 2>nul",
            "if errorlevel 1 goto :no_java",
            "",
            "rem --- Paper lobby backend: 127.0.0.1:25566 ---",
            'set "PAPER_JAR="',
            'if exist "lobby_backend\\paper-26.3-277.jar" set "PAPER_JAR=paper-26.3-277.jar"',
            'if not defined PAPER_JAR if exist "lobby_backend\\paper-26.3.jar" set "PAPER_JAR=paper-26.3.jar"',
            'if not defined PAPER_JAR if exist "lobby_backend\\paper.jar" set "PAPER_JAR=paper.jar"',
            "if not defined PAPER_JAR goto :missing_paper",
            "echo [INFO] Starting Paper lobby on 127.0.0.1:25566 ...",
            'start "Paper Lobby 25566" cmd /k "cd /d lobby_backend && java -Xms512M -Xmx%PAPER_MB%M -jar %PAPER_JAR% nogui"',
            "timeout /t 2 /nobreak >nul",
            "goto :launch_neoforge",
            ":missing_paper",
            "echo [WARN] Paper jar not found in lobby_backend. Expected paper-26.3-277.jar, paper-26.3.jar or paper.jar",
            "echo [WARN] Download: https://papermc.io/downloads/paper",
            ":launch_neoforge",
            "rem --- NeoForge mods backend: 127.0.0.1:25567 ---",
            'if not exist "mods_backend\\run.bat" goto :no_neoforge',
            "echo [INFO] Starting NeoForge mods server on 127.0.0.1:25567 ...",
            'start "NeoForge Mods 25567" cmd /k "cd /d mods_backend && call run.bat nogui"',
            "goto :launch_proxy",
            ":no_neoforge",
            "echo [WARN] mods_backend\\run.bat not found. Install NeoForge 26.3 server files into mods_backend first.",
            "echo [WARN] Continuing without mods backend. Lobby still works.",
            ":launch_proxy",
            "timeout /t 3 /nobreak >nul",
            "rem --- Velocity front proxy: 0.0.0.0:25565 TCP + Geyser Bedrock 19132 TCP+UDP ---",
            'if not exist "proxy\\velocity-4.4.1-1.jar" goto :missing_velocity',
            "echo [INFO] Starting Velocity proxy on 0.0.0.0:25565 TCP + Bedrock 19132 TCP+UDP ...",
            'start "Velocity Proxy 25565" cmd /k "cd /d proxy && java -Xms128M -Xmx%VELOCITY_MB%M -jar velocity-4.4.1-1.jar"',
            "echo [INFO] All processes launched.",
            "echo [INFO] Java: connect to this PC IP port 25565",
            "echo [INFO] Bedrock: connect to this PC IP port 19132 - TCP+UDP - NetherNet",
            "echo [INFO] In game: /server mods  or  /server lobby",
            "echo [INFO] Keep 25566 and 25567 loopback only. Do not port-forward them.",
            "goto :end",
            ":missing_velocity",
            "echo [ERROR] proxy\\velocity-4.4.1-1.jar not found. See proxy\\VELOCITY_PINS.txt",
            "goto :end",
            ":profile_failed",
            "echo [ERROR] tools\\apply_profile.ps1 failed. Check PowerShell and tools\\apply_profile.ps1",
            "goto :end",
            ":no_java",
            "echo [ERROR] Java was not found in PATH. Install Java 25 or newer.",
            ":end",
            "echo [INFO] Velocity starter finished.",
            "endlocal",
            "pause",
        ]
    ) + "\n"


def start_velocity_sh_text() -> str:
    return f"""#!/usr/bin/env bash
# Velocity dual-server starter with zero-config hardware auto tuning - generated by {GENERATOR}
set -euo pipefail
cd "$(dirname "$0")"

REQUESTED="auto"
if [ "${{1:-}}" = "--profile" ]; then
  REQUESTED="${{2:-auto}}"
elif [ -n "${{1:-}}" ]; then
  REQUESTED="$1"
fi

echo "[INFO] Velocity Dual-Server Starter: zero-config hardware detection"
echo "[INFO] Optional override: ./start_velocity_all.sh --profile low"
echo "[INFO] Profiles: auto, low, balanced_gaming, dedicated_16g, high, 1, 2, 3, --max-mods"

bash tools/apply_profile.sh "$PWD" "$REQUESTED"
# shellcheck disable=SC1091
source logs/profile.sh
cat logs/profile_banner.txt

echo "[INFO] Profile: $PROFILE_ID - RAM Velocity $RAM_VELOCITY + NeoForge $RAM_NEOFORGE + Paper $RAM_PAPER"
echo "[INFO] view-distance $VIEW_DISTANCE / simulation-distance $SIM_DISTANCE / max-players $MAX_PLAYERS"
echo "[INFO] Public ports: Java {JAVA_FRONT_PORT} TCP, Bedrock {BEDROCK_PORT} TCP+UDP {TRANSPORT}"
echo "[INFO] Loopback only: Paper 127.0.0.1:{PAPER_PORT}, NeoForge 127.0.0.1:{NEOFORGE_PORT}"

if ! command -v java >/dev/null 2>&1; then echo "[ERROR] Java not found in PATH. Install Java 25 or newer."; exit 1; fi
mkdir -p logs lobby_backend/logs mods_backend/logs proxy/logs

# Paper lobby backend (127.0.0.1:{PAPER_PORT})
PAPER_JAR=""
if [ -f lobby_backend/paper-26.3-277.jar ]; then PAPER_JAR="paper-26.3-277.jar"
elif [ -f lobby_backend/paper-26.3.jar ]; then PAPER_JAR="paper-26.3.jar"
elif [ -f lobby_backend/paper.jar ]; then PAPER_JAR="paper.jar"
fi
if [ -n "$PAPER_JAR" ]; then
  echo "[INFO] Starting Paper lobby on 127.0.0.1:{PAPER_PORT} ..."
  ( cd lobby_backend && nohup java -Xms512M -Xmx"${{PAPER_MB}}"M -jar "$PAPER_JAR" nogui > logs/paper.log 2>&1 & echo $! > logs/paper.pid )
else
  echo "[WARN] Paper jar not found in lobby_backend. Expected paper-26.3-277.jar, paper-26.3.jar or paper.jar"
  echo "[WARN] Download: https://papermc.io/downloads/paper"
fi

# NeoForge mods backend (127.0.0.1:{NEOFORGE_PORT}) - reads mods_backend/user_jvm_args.txt
if [ -f mods_backend/run.sh ]; then
  echo "[INFO] Starting NeoForge mods server on 127.0.0.1:{NEOFORGE_PORT} ..."
  ( cd mods_backend && nohup bash ./run.sh nogui > logs/neoforge.log 2>&1 & echo $! > logs/neoforge.pid )
else
  echo "[WARN] mods_backend/run.sh not found. Install NeoForge 26.3 server files into mods_backend first."
  echo "[WARN] Continuing without mods backend. Lobby still works."
fi

sleep 3

# Velocity front proxy (0.0.0.0:{JAVA_FRONT_PORT} TCP + Geyser Bedrock {BEDROCK_PORT} TCP+UDP)
if [ ! -f proxy/velocity-4.4.1-1.jar ]; then echo "[ERROR] proxy/velocity-4.4.1-1.jar not found. See proxy/VELOCITY_PINS.txt"; exit 1; fi
echo "[INFO] Starting Velocity proxy on 0.0.0.0:{JAVA_FRONT_PORT} TCP + Bedrock {BEDROCK_PORT} TCP+UDP ..."
( cd proxy && nohup java -Xms128M -Xmx"${{VELOCITY_MB}}"M -jar velocity-4.4.1-1.jar > logs/velocity.log 2>&1 & echo $! > logs/velocity.pid )

echo "[INFO] All processes launched."
echo "[INFO] Java: connect to this PC IP port {JAVA_FRONT_PORT}"
echo "[INFO] Bedrock: connect to this PC IP port {BEDROCK_PORT} - TCP+UDP - NetherNet"
echo "[INFO] In game: /server mods  or  /server lobby"
echo "[INFO] Keep {PAPER_PORT} and {NEOFORGE_PORT} loopback only. Do not port-forward them."
echo "[INFO] Logs: logs/paper.log, logs/neoforge.log, logs/velocity.log"
echo "[INFO] Stop: kill \\$(cat logs/paper.pid logs/neoforge.pid logs/velocity.pid)"
"""


def apply_profile_sh_text() -> str:
    return r"""#!/usr/bin/env bash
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
"""


def apply_profile_ps1_text() -> str:
    return r"""param(
  [string]$Root = ".",
  [string]$Requested = "auto",
  [int]$TestTotalMb = 0,
  [int]$TestAvailMb = 0,
  [int]$TestCpu = 0
)
# Zero-config hardware detection + profile selection for Velocity dual-server kit.
# Generates forwarding.secret randomly on first run (never hardcoded) and syncs templates.
$ErrorActionPreference = "Stop"
$rootPath = (Resolve-Path $Root).Path

# ---- hardware detection ----
$cpuCores = if ($TestCpu -gt 0) { $TestCpu } else { [Environment]::ProcessorCount }
$totalMb = $TestTotalMb
$availMb = $TestAvailMb
if ($totalMb -le 0) {
  try {
    $osInfo = Get-CimInstance Win32_OperatingSystem
    $totalMb = [int]([double]$osInfo.TotalVisibleMemorySize / 1024)
    $availMb = [int]([double]$osInfo.FreePhysicalMemory / 1024)
  } catch {
    try {
      $osInfo = Get-WmiObject Win32_OperatingSystem
      $totalMb = [int]([double]$osInfo.TotalVisibleMemorySize / 1024)
      $availMb = [int]([double]$osInfo.FreePhysicalMemory / 1024)
    } catch {
      $totalMb = 0
      $availMb = 0
    }
  }
}
if ($availMb -lt 0) { $availMb = 0 }

$profiles = @{
  low = @{ label = "저사양 라이트"; label_en = "Low auto-light"; rv = "256M"; rn = "3G"; rp = "1.5G"; velocity_mb = 256; neoforge_mb = 3072; paper_mb = 1536; total = "4.75G"; view = 6; sim = 4; maxp = 5 }
  balanced_gaming = @{ label = "16GB 게이밍+서버"; label_en = "16GB Gaming + Server"; rv = "512M"; rn = "4G"; rp = "2G"; velocity_mb = 512; neoforge_mb = 4096; paper_mb = 2048; total = "6.5G"; view = 8; sim = 6; maxp = 10 }
  dedicated_16g = @{ label = "16GB 전용"; label_en = "16GB Dedicated"; rv = "1G"; rn = "6G"; rp = "3G"; velocity_mb = 1024; neoforge_mb = 6144; paper_mb = 3072; total = "10G"; view = 10; sim = 6; maxp = 15 }
  high = @{ label = "고사양 24GB+"; label_en = "High 24GB+"; rv = "1G"; rn = "10G"; rp = "4G"; velocity_mb = 1024; neoforge_mb = 10240; paper_mb = 4096; total = "15G"; view = 12; sim = 8; maxp = 20 }
  max_mods_8g = @{ label = "16GB 전용 + 8G NeoForge"; label_en = "16GB Dedicated + 8G NeoForge"; rv = "1G"; rn = "8G"; rp = "3G"; velocity_mb = 1024; neoforge_mb = 8192; paper_mb = 3072; total = "12G"; view = 10; sim = 6; maxp = 15 }
}

$req = "$Requested".Trim().ToLower()
$auto = 0
$key = ""
if ($req -eq "" -or $req -eq "auto" -or $req -eq "none" -or $req -eq "0") {
  $auto = 1
  if ($totalMb -le 8192 -or $availMb -lt 4096) { $key = "low" }
  elseif ($totalMb -ge 24576) { $key = "high" }
  elseif ($totalMb -lt 12288) { $key = "low" }
  elseif (($availMb * 100) -lt ($totalMb * 55)) { $key = "balanced_gaming" }
  else { $key = "dedicated_16g" }
} elseif ($req -eq "1" -or $req -eq "dedicated_16g") { $key = "dedicated_16g" }
elseif ($req -eq "2" -or $req -eq "balanced_gaming") { $key = "balanced_gaming" }
elseif ($req -eq "3" -or $req -eq "max_mods_8g" -or $req -eq "--max-mods") { $key = "max_mods_8g" }
elseif ($req -eq "low") { $key = "low" }
elseif ($req -eq "high") { $key = "high" }
else {
  Write-Host "[ERROR] Unknown profile: $Requested - use auto, low, balanced_gaming, dedicated_16g, high, 1, 2, 3, --max-mods"
  exit 2
}

$pf = $profiles[$key]
if (($totalMb % 1024) -eq 0) { $totalTxt = "" + [int]($totalMb / 1024) + "GB" } else { $totalTxt = "{0:F1}GB" -f ($totalMb / 1024.0) }
$availTxt = "{0:F1}GB" -f ($availMb / 1024.0)
$modeTxt = if ($auto -eq 1) { "자동" } else { "수동" }
$banner = "감지: RAM $totalTxt (가용 $availTxt) · CPU ${cpuCores}코어 → $modeTxt '$($pf.label)' 적용"

# ---- forwarding.secret: random on first run, never hardcoded ----
$secretPath = Join-Path $rootPath "forwarding.secret"
$need = $true
if (Test-Path $secretPath) {
  $cur = (Get-Content -Path $secretPath -Raw).Trim()
  if ($cur.Length -ge 16 -and $cur -notlike "REPLACE_*" -and $cur -notlike "PLACEHOLDER*" -and $cur -notlike "__*__") { $need = $false }
}
if ($need) {
  $alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
  $bytes = New-Object byte[] 40
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $chars = -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
  $secret = $chars.Substring(0, 32)
  Set-Content -Path $secretPath -Value $secret -NoNewline -Encoding ascii
  Write-Host "[OK] forwarding.secret generated randomly - value not printed"
}
$secret = (Get-Content -Path $secretPath -Raw).Trim()
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Update-FromTemplate([string]$templateRel, [string]$outRel) {
  $t = Join-Path $rootPath $templateRel
  $o = Join-Path $rootPath $outRel
  if (Test-Path $t) {
    $dir = Split-Path -Parent $o
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $text = [System.IO.File]::ReadAllText($t)
    $text = $text.Replace("__VELOCITY_FORWARDING_SECRET__", $secret)
    [System.IO.File]::WriteAllText($o, $text, $utf8NoBom)
  }
}
Update-FromTemplate "lobby_backend\config\paper-global.yml.template" "lobby_backend\config\paper-global.yml"
Update-FromTemplate "mods_backend\config\neovelocity-common.toml.template" "mods_backend\config\neovelocity-common.toml"
Update-FromTemplate "mods_backend\config\neoforwarding-server.toml.template" "mods_backend\config\neoforwarding-server.toml"

# ---- apply profile: logs + server.properties + user_jvm_args ----
$logDir = Join-Path $rootPath "logs"
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }

$bannerLines = @($banner)
if ($key -eq "low") {
  $bannerLines += "경고: RAM $totalTxt (가용 $availTxt) — 듀얼 서버에는 빠듯합니다. Velocity+NeoForge+Paper 3개를 동시에 띄우지 말고 단일 서버(Paper 또는 NeoForge 하나)로 줄이는 폴백을 권장합니다."
}
[System.IO.File]::WriteAllText((Join-Path $logDir "profile_banner.txt"), ($bannerLines -join "`n") + "`n", $utf8NoBom)

$shLines = @("#!/usr/bin/env bash", "# auto-generated by tools/apply_profile.ps1")
$batLines = @("@echo off", "chcp 65001 >nul", "setlocal EnableExtensions", "rem auto-generated by tools/apply_profile.ps1")
$envLines = @()
$envPairs = [ordered]@{
  PROFILE_ID = $key
  PROFILE_LABEL_EN = $pf.label_en
  RAM_VELOCITY = $pf.rv
  RAM_NEOFORGE = $pf.rn
  RAM_PAPER = $pf.rp
  RAM_TOTAL = $pf.total
  VELOCITY_MB = "" + $pf.velocity_mb
  NEOFORGE_MB = "" + $pf.neoforge_mb
  PAPER_MB = "" + $pf.paper_mb
  VIEW_DISTANCE = "" + $pf.view
  SIM_DISTANCE = "" + $pf.sim
  MAX_PLAYERS = "" + $pf.maxp
}
foreach ($k in $envPairs.Keys) {
  $shLines += "export $k=`"$($envPairs[$k])`""
  $batLines += "set `"$k=$($envPairs[$k])`""
  $envLines += "$k=$($envPairs[$k])"
}
$batLines += "endlocal"
[System.IO.File]::WriteAllText((Join-Path $logDir "profile.sh"), ($shLines -join "`n") + "`n", $utf8NoBom)
[System.IO.File]::WriteAllText((Join-Path $logDir "profile.env"), ($envLines -join "`r`n") + "`r`n", [System.Text.Encoding]::ASCII)
[System.IO.File]::WriteAllText((Join-Path $logDir "profile.bat"), ($batLines -join "`r`n") + "`r`n", [System.Text.Encoding]::ASCII)

function Set-Prop([string]$file, [string]$keyName, [string]$val) {
  if (-not (Test-Path $file)) { return }
  $lines = [System.IO.File]::ReadAllLines($file)
  $out = New-Object System.Collections.Generic.List[string]
  $seen = $false
  foreach ($ln in $lines) {
    if ($ln.StartsWith("$keyName=")) { $out.Add("$keyName=$val"); $seen = $true } else { $out.Add($ln) }
  }
  if (-not $seen) { $out.Add("$keyName=$val") }
  [System.IO.File]::WriteAllLines($file, $out, $utf8NoBom)
}
foreach ($rel in @("lobby_backend\server.properties", "mods_backend\server.properties")) {
  $sp = Join-Path $rootPath $rel
  Set-Prop $sp "view-distance" ("" + $pf.view)
  Set-Prop $sp "simulation-distance" ("" + $pf.sim)
  Set-Prop $sp "max-players" ("" + $pf.maxp)
}

$jvmPath = Join-Path $rootPath "mods_backend\user_jvm_args.txt"
[System.IO.File]::WriteAllText($jvmPath, ("# Velocity dual-server NeoForge heap - generated by tools/apply_profile.ps1`n-Xms512M`n-Xmx$($pf.neoforge_mb)M`n"), $utf8NoBom)

$lastLines = @(
  "profile_id=$key",
  "profile_label=$($pf.label)",
  "auto=$auto",
  "velocity=$($pf.rv)",
  "neoforge=$($pf.rn)",
  "paper=$($pf.rp)",
  "view_distance=$($pf.view)",
  "simulation_distance=$($pf.sim)",
  "max_players=$($pf.maxp)",
  "hardware_total_mb=$totalMb",
  "hardware_available_mb=$availMb",
  "hardware_cpu_cores=$cpuCores"
)
[System.IO.File]::WriteAllText((Join-Path $logDir "profile_last.txt"), ($lastLines -join "`n") + "`n", $utf8NoBom)

Write-Host "[OK] $banner"
if ($key -eq "low") {
  Write-Host "경고: RAM $totalTxt (가용 $availTxt) — 듀얼 서버에는 빠듯합니다. 단일 서버(Paper 또는 NeoForge 하나) 폴백을 권장합니다."
}
"""


def pins_json() -> dict[str, Any]:
    return {
        "generated_by": GENERATOR,
        "generator_version": GENERATOR_VERSION,
        "topology": {
            "front_proxy": f"Velocity {VELOCITY_PIN['version']} — Java 0.0.0.0:{JAVA_FRONT_PORT} TCP / Bedrock {BEDROCK_PORT} {BEDROCK_PROTOCOLS} ({TRANSPORT})",
            "lobby": f"Paper {PAPER_PIN['version']} — 127.0.0.1:{PAPER_PORT} (loopback only)",
            "mods": f"NeoForge {PAPER_PIN['version']} — 127.0.0.1:{NEOFORGE_PORT} (loopback only)",
            "forwarding": "modern (forwarding.secret is generated at first run, never hardcoded)",
        },
        "pins": {
            "velocity": VELOCITY_PIN,
            "paper": PAPER_PIN,
            "geyser_velocity": GEYSER_VELOCITY_PIN,
            "floodgate_velocity": FLOODGATE_VELOCITY_PIN,
        },
        "profiles": {k: dict(ALL_PROFILES[k]) for k in PROFILE_ORDER},
        "manual_aliases": MANUAL_ALIASES,
        "auto_detection": {
            "rules": {
                "low": "total_mb <= 8192 OR available_mb < 4096 (or total_mb < 12288)",
                "high": "total_mb >= 24576",
                "balanced_gaming": "12288 <= total_mb < 24576 AND available_mb < 55% of total_mb",
                "dedicated_16g": "12288 <= total_mb < 24576 AND available_mb >= 55% of total_mb",
            },
            "banner_example": "감지: RAM 16GB (가용 11.4GB) · CPU 8코어 → 자동 '16GB 전용' 적용",
            "override_flag": "--profile low|balanced_gaming|dedicated_16g|high|1|2|3",
        },
    }


def velocity_pins_txt() -> str:
    return "\n".join(
        [
            f"[Velocity 듀얼 서버 핀 목록 — generated by {GENERATOR}]",
            "",
            "■ proxy/ 에 넣을 파일",
            f"- {VELOCITY_PIN['file']}  (Velocity {VELOCITY_PIN['version']} build {VELOCITY_PIN['build']}, Java {VELOCITY_PIN['java_min']}+)",
            f"  url: {VELOCITY_PIN['url']}",
            f"  sha256: {VELOCITY_PIN['sha256']}",
            "",
            "■ proxy/plugins/ 에 넣을 파일",
            f"- {GEYSER_VELOCITY_PIN['file']}  (Geyser {GEYSER_VELOCITY_PIN['version']} build {GEYSER_VELOCITY_PIN['build']})",
            f"  url: {GEYSER_VELOCITY_PIN['url']}",
            f"  sha256: {GEYSER_VELOCITY_PIN['sha256']}",
            f"- {FLOODGATE_VELOCITY_PIN['file']}  (Floodgate {FLOODGATE_VELOCITY_PIN['version']} build {FLOODGATE_VELOCITY_PIN['build']})",
            f"  url: {FLOODGATE_VELOCITY_PIN['url']}",
            f"  sha256: {FLOODGATE_VELOCITY_PIN['sha256']}",
            "  note: Geyser/Floodgate 는 프록시에만 설치합니다. 백엔드 lobby/mods 에는 넣지 마세요.",
            "",
            "■ lobby_backend/ 에 넣을 파일 (Paper, 127.0.0.1:25566)",
            f"- {PAPER_PIN['file']}  (Paper {PAPER_PIN['version']} build {PAPER_PIN['build']}, Java {PAPER_PIN['java_min']}+)",
            f"  url: {PAPER_PIN['url']}",
            "  note: paper-26.3-277.jar / paper-26.3.jar / paper.jar 중 아무 이름이나 인식합니다.",
            "",
            "■ mods_backend/ (NeoForge 26.3, 127.0.0.1:25567)",
            "- NeoForge 26.3 서버 설치 프로그램을 mods_backend 폴더에 설치해 run.bat/run.sh/libraries 를 만드세요. (https://neoforged.net/)",
            "- 모드 서버가 Velocity modern forwarding 을 받으려면 VELOCITY_FORWARDING_KO.txt 안내를 따르세요.",
            "",
            "■ forwarding.secret",
            "- 하드코딩된 비밀값은 없습니다. 첫 실행 때 tools/apply_profile 이 무작위 32자 값을 생성합니다.",
            "- forwarding.secret 값은 절대 공유/커밋하지 마세요.",
        ]
    )


def quickstart_text() -> str:
    return f"""[Velocity 듀얼 서버 스타터 — 무설정 하드웨어 자동 튜닝 + 16GB/24GB 프로필 빠른 설명서]
generated by {GENERATOR}

■ 한눈에 보는 구조
  친구들(인터넷)
    ├─ Java    → <공인IP>:{JAVA_FRONT_PORT} TCP
    └─ Bedrock → <공인IP>:{BEDROCK_PORT} TCP+UDP (NetherNet, transport {TRANSPORT})
                       │
                       ▼
          Velocity {VELOCITY_PIN['version']} 프론트 프록시 (proxy/)
            plugins: Geyser-Velocity {GEYSER_VELOCITY_PIN['version']} ({BEDROCK_PORT}) + floodgate-velocity {FLOODGATE_VELOCITY_PIN['version']}
            velocity.toml: bind 0.0.0.0:{JAVA_FRONT_PORT}, online-mode=true, modern forwarding
                       ├─ lobby (plugins) → Paper 26.3  127.0.0.1:{PAPER_PORT}  (online-mode=false)
                       └─ mods  (모드)    → NeoForge 26.3 127.0.0.1:{NEOFORGE_PORT} (online-mode=false)

■ 왜 25566 / 25567 은 127.0.0.1 로만 묶나요?
  - 25566(Paper)과 25567(NeoForge)은 Velocity 뒤에 숨는 내부 서버입니다.
  - 이 포트를 공유기/방화벽에서 외부에 열면, 누구든 프록시 인증을 건너뛰고 백엔드에 직접 붙어
    forwarding 헤더를 위조할 수 있습니다(계정 사칭/밴 우회).
  - 그래서 velocity.toml 의 [servers] 와 각 server.properties 의 server-ip 가 모두 127.0.0.1 이고,
    친구들에게 알려 줄 포트는 오직 25565/TCP(Java) 와 19132/TCP+UDP(Bedrock) 뿐입니다.
  - 공유기 포트포워딩/방화벽: TCP 25565, TCP 19132, UDP 19132 만 엽니다. 25566/25567 은 열지 않습니다.

■ 무설정 자동 감지 — 안전모드 수동 토글 없음
  start_velocity_all.bat (또는 .sh) 을 그냥 실행하면 총 RAM / 가용 RAM / CPU 코어를 읽어
  프로필을 자동으로 고르고, JVM 힙·user_jvm_args.txt·server.properties 를 한 번에 맞춥니다.
  배너 예: 감지: RAM 16GB (가용 11.4GB) · CPU 8코어 → 자동 '16GB 전용' 적용

  자동 규칙 (총 RAM / 가용 RAM):
  - low ('저사양 라이트') : 총 RAM <= 8GB 또는 가용 < 4GB (또는 총 RAM < 12GB)
        Velocity 256M + NeoForge 3G + Paper 1.5G · view 6 / sim 4 / max-players 5
        ⚠ 듀얼 서버에는 빠듯합니다 — 단일 서버(Paper 또는 NeoForge 하나) 폴백을 권장합니다.
  - balanced_gaming ('16GB 게이밍+서버') : 12~18GB 급 + 게임/무거운 앱 실행 중 (가용 < 총량의 55%)
        Velocity 512M + NeoForge 4G + Paper 2G · view 8 / sim 6 / max-players 10 · 여유 9.5G급
  - dedicated_16g ('16GB 전용') : 12~18GB 급 + 가용 RAM 충분 (가용 >= 총량의 55%)
        Velocity 1G + NeoForge 6G + Paper 3G · view 10 / sim 6 / max-players 15 · 여유 6G급
  - high ('고사양 24GB+') : 총 RAM >= 24GB
        Velocity 1G + NeoForge 10G + Paper 4G · view 12 / sim 8 / max-players 20

  수동 오버라이드(파워유저용, 선택):
    Windows: start_velocity_all.bat --profile low
             start_velocity_all.bat --profile 1        (16GB 전용)
             start_velocity_all.bat --profile 2        (16GB 게이밍+서버)
             start_velocity_all.bat --max-mods         (1G+8G+3G=12G, NeoForge 8G)
    Linux:   ./start_velocity_all.sh --profile high
             ./start_velocity_all.sh 1 --max-mods 대신 ./start_velocity_all.sh --profile 3
  ※ 감지는 Linux /proc/meminfo, Windows ctypes GlobalMemoryStatusEx(폴백 wmic/powershell), os.cpu_count() 를 씁니다.

■ 수동 준비물 (자동 다운로드하지 않음 — 핀은 proxy/VELOCITY_PINS.txt, VELOCITY_PINS.json)
  1) proxy/velocity-4.4.1-1.jar                         (Velocity {VELOCITY_PIN['version']})
  2) proxy/plugins/Geyser-Velocity.jar                  (Geyser {GEYSER_VELOCITY_PIN['version']})
  3) proxy/plugins/floodgate-velocity.jar               (Floodgate {FLOODGATE_VELOCITY_PIN['version']})
  4) lobby_backend/paper-26.3-277.jar                   (Paper {PAPER_PIN['version']})
  5) mods_backend/ 에 NeoForge {PAPER_PIN['version']} 서버 설치(run.bat/run.sh, libraries) + 모드 jar
  6) lobby_backend/eula.txt 와 mods_backend/eula.txt 의 eula=false → true (Mojang EULA 확인 후 직접)
  7) Java {VELOCITY_PIN['java_min']}+ 필요 (권장 Java 25)

■ forwarding.secret (하드코딩 없음, 첫 실행 때 무작위 생성)
  - velocity.toml 은 forwarding-secret-file = "forwarding.secret" 만 가리킵니다. 실제 비밀값은 파일에만 있습니다.
  - 배포본의 forwarding.secret 은 자리표시자(REPLACE_... )이며, start 스크립트가 처음 실행될 때
    tools/apply_profile.ps1 (또는 .sh)로 32자 난수를 만들어 교체합니다. 같은 PC에서 두 번 실행해도 유지됩니다.
  - Paper: lobby_backend/config/paper-global.yml 이 템플릿에서 비밀값으로 자동 채워집니다
    (proxies.velocity.enabled: true, online-mode: true, secret: <forwarding.secret>).
  - NeoForge: modern forwarding 모드(NeoVelocity 또는 NeoForwarding — 26.3 지원 빌드 확인)를 mods_backend/mods 에 넣고,
    mods_backend/VELOCITY_FORWARDING_KO.txt 안내대로 같은 비밀값을 Backend 설정에 넣으세요.
  - forwarding.secret 값은 절대 공유·스크린샷·깃 커밋하지 마세요.

■ 실행 후 접속
  1) start_velocity_all.bat 실행 (기본 auto: 하드웨어 감지 후 프로필 자동 적용) → Paper·NeoForge·Velocity 창이 차례로 뜹니다.
  2) Java 플레이어: <공인IP 또는 로컬IP>:{JAVA_FRONT_PORT} 접속 (프록시가 인증)
  3) Bedrock 플레이어: <공인IP 또는 로컬IP>:{BEDROCK_PORT} 접속 (TCP+UDP {BEDROCK_PORT}, transport {TRANSPORT})
  4) 게임 안에서 서버 이동:
       /server mods    → NeoForge 모드 서버 (127.0.0.1:{NEOFORGE_PORT})
       /server lobby   → Paper 로비/플러그인 서버 (127.0.0.1:{PAPER_PORT})
  5) 기본 진입 서버는 lobby 이고, try = ["lobby"] 이므로 접속하면 로비부터 시작합니다.

■ 자주 나는 오류
  - "This server requires you to connect with Velocity" / "Unable to verify player details":
      forwarding.secret 불일치, 백엔드 직접 접속, 또는 백엔드 online-mode=true. 25566/25567 로 직접 붙지 말고 25565 로 접속하세요.
  - Bedrock "Unable to connect to world":
      19132 TCP와 UDP 중 하나가 막힘. NetherNet 은 TCP 시그널링 + UDP 게임 둘 다 필요합니다.
      또한 19132 포트는 음성채팅 모드/Query 등 다른 프로그램이 TCP+UDP 로 동시에 쓸 수 없습니다.
  - Geyser 가 백엔드에 못 붙음:
      Geyser-Velocity 는 프록시에만 둡니다. 게다가 Geyser 는 26.3 Java 클라이언트를 흉내 내므로 lobby(Paper 26.3)와 mods(NeoForge 26.3) 모두 26.3 이어야 합니다.
  - Bedrock 계정이 Java 정품 없이 접속:
      proxy/plugins/floodgate-velocity.jar 와 Geyser java.auth-type: floodgate 가 켜져 있어야 합니다. key.pem 은 절대 공유하지 마세요.
  - 저사양(low) 경고가 뜨면:
      RAM 이 8GB 이하이거나 가용이 4GB 미만입니다. 3개 서버 동시 실행 대신 단일 서버(Paper 또는 NeoForge 하나)로 줄이세요.
"""


def mods_forwarding_guide_text() -> str:
    return f"""[NeoForge mods 백엔드 — Velocity modern forwarding 안내]
generated by {GENERATOR}

NeoForge 는 Paper 와 달리 modern forwarding 이 기본 내장이 아닙니다. 아래 중 하나를 mods_backend/mods 에 넣으세요.
  - NeoVelocity (Modrinth, NeoForge 26.3 지원 빌드 확인) → 설정 config/neovelocity-common.toml
  - NeoForwarding (Modrinth/GitHub) → 설정 config/neoforwarding-server.toml (enableForwarding=true)

1) 서버를 한 번 실행해 설정 파일을 만듭니다(또는 이 키트의 템플릿이 start 스크립트에 의해 복사됩니다).
2) proxy/forwarding.secret 파일의 값을 복사해 NeoForge 설정의 secret 항목에 붙여넣습니다.
   - 이 키트는 템플릿(mods_backend/config/*.template)의 __VELOCITY_FORWARDING_SECRET__ 를
     start 스크립트가 자동으로 채워 넣습니다. 모드가 만든 실제 설정 키 이름/위치에 같은 값만 맞춰 주세요.
3) server.properties 는 이미 아래처럼 설정되어 있습니다.
     server-ip=127.0.0.1
     server-port={NEOFORGE_PORT}
     online-mode=false
4) firewall / 공유기에서 {NEOFORGE_PORT} 는 절대 열지 마세요. 127.0.0.1 루프백 전용입니다.

확인: Java 플레이어가 <공인IP>:{JAVA_FRONT_PORT} 로 접속 → /server mods → 모드 서버에 들어가면 성공입니다.
접속이 끊기며 "This server requires you to connect with Velocity" 가 보이면 secret 불일치 또는 직접 접속입니다.
"""


def backend_readme_text(kind: str) -> str:
    if kind == "lobby":
        return "\n".join(
            [
                "[lobby_backend — Paper 26.3]",
                f"- 127.0.0.1:{PAPER_PORT} 루프백 전용 (Velocity 뒤). 이 포트를 외부에 열지 마세요.",
                "- Paper jar(paper-26.3-277.jar / paper-26.3.jar / paper.jar)를 이 폴더에 넣으세요.",
                "- server.properties: online-mode=false, server-ip=127.0.0.1, server-port=25566 로 생성됨.",
                "- view-distance/simulation-distance/max-players 는 시작 스크립트가 자동 감지 프로필로 갱신합니다.",
                "- eula.txt: eula=false → Mojang EULA 확인 후 직접 true 로 변경.",
                "- config/paper-global.yml: start 스크립트가 forwarding.secret 값으로 자동 생성합니다.",
                "- 플러그인/Velocity 명령: 게임에서 /server mods, /server lobby 로 이동.",
            ]
        )
    return "\n".join(
        [
            "[mods_backend — NeoForge 26.3]",
            f"- 127.0.0.1:{NEOFORGE_PORT} 루프백 전용 (Velocity 뒤). 이 포트를 외부에 열지 마세요.",
            "- NeoForge 26.3 서버 설치 프로그램을 이 폴더에 설치해 run.bat/run.sh/libraries 를 만드세요.",
            "- server.properties: online-mode=false, server-ip=127.0.0.1, server-port=25567 로 생성됨.",
            "- view-distance/simulation-distance/max-players 와 user_jvm_args.txt 힙은 시작 스크립트가 자동 감지 프로필로 갱신합니다.",
            "- eula.txt: eula=false → Mojang EULA 확인 후 직접 true 로 변경.",
            "- modern forwarding 은 VELOCITY_FORWARDING_KO.txt 안내를 따르세요(NeoVelocity/NeoForwarding).",
            "- Geyser 는 프록시(proxy/plugins)에만 설치합니다. 이 mods 폴더에 Geyser 를 넣지 마세요.",
        ]
    )


def user_jvm_args_text(ram_mb: int) -> str:
    return "\n".join(
        [
            "# Velocity dual-server NeoForge heap - default dedicated_16g 6G (rewritten by start script per auto profile)",
            "-Xms512M",
            f"-Xmx{ram_mb}M",
        ]
    )


def _read_hardware_module_source() -> str:
    here = Path(__file__).resolve().parent / "hardware_autotune.py"
    if here.is_file():
        return here.read_text(encoding="utf-8")
    return "#!/usr/bin/env python3\n# hardware_autotune.py not found next to generator\n"


def build_velocity_kit(out_dir: str | os.PathLike[str], dry_run: bool = False) -> dict[str, Any]:
    root = Path(out_dir)
    files: dict[str, str] = {
        "velocity.toml": velocity_toml_text(),
        "forwarding.secret": SECRET_PLACEHOLDER,
        "VELOCITY_QUICKSTART.txt": quickstart_text(),
        "VELOCITY_PINS.json": json.dumps(pins_json(), ensure_ascii=False, indent=2),
        "proxy/VELOCITY_PINS.txt": velocity_pins_txt(),
        "proxy/plugins/Geyser-Velocity/config.yml": geyser_velocity_yaml_text(),
        "proxy/plugins/floodgate-velocity/config.yml": floodgate_velocity_yaml_text(),
        "proxy/plugins/PLUGINS_PINS.txt": velocity_pins_txt(),
        "lobby_backend/server.properties": paper_server_properties_text(),
        "lobby_backend/eula.txt": eula_text(),
        "lobby_backend/config/paper-global.yml.template": paper_global_template_text(),
        "lobby_backend/README_BACKEND.txt": backend_readme_text("lobby"),
        "mods_backend/server.properties": neoforge_server_properties_text(),
        "mods_backend/eula.txt": eula_text(),
        "mods_backend/user_jvm_args.txt": user_jvm_args_text(P1["neoforge_mb"]),
        "mods_backend/config/neovelocity-common.toml.template": neovelocity_template_text(),
        "mods_backend/config/neoforwarding-server.toml.template": neoforwarding_template_text(),
        "mods_backend/VELOCITY_FORWARDING_KO.txt": mods_forwarding_guide_text(),
        "mods_backend/README_BACKEND.txt": backend_readme_text("mods"),
        "tools/apply_profile.sh": apply_profile_sh_text(),
        "tools/hardware_autotune.py": _read_hardware_module_source(),
    }
    generated = {
        "start_velocity_all.bat": (start_velocity_bat_text(), "bat"),
        "start_velocity_all.sh": (start_velocity_sh_text(), "sh"),
        "tools/apply_profile.ps1": (apply_profile_ps1_text(), "ps1"),
    }
    plan_files = sorted(set(files) | set(generated) | {"VELOCITY_KIT_MANIFEST.json"})
    manifest = {
        "generator": GENERATOR,
        "generator_version": GENERATOR_VERSION,
        "generated_at": None if dry_run else datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "ports": {
            "java_front": {"bind": f"0.0.0.0:{JAVA_FRONT_PORT}", "exposure": "public", "protocol": "TCP"},
            "bedrock": {"bind": f"0.0.0.0:{BEDROCK_PORT}", "exposure": "public", "protocol": BEDROCK_PROTOCOLS, "transport": TRANSPORT},
            "paper_lobby": {"bind": f"127.0.0.1:{PAPER_PORT}", "exposure": "loopback-only", "protocol": "TCP"},
            "neoforge_mods": {"bind": f"127.0.0.1:{NEOFORGE_PORT}", "exposure": "loopback-only", "protocol": "TCP"},
        },
        "forwarding": {"mode": "modern", "secret_file": "forwarding.secret", "hardcoded_secret": False, "generated_on_first_run": True},
        "profiles": {k: dict(ALL_PROFILES[k]) for k in PROFILE_ORDER},
        "manual_aliases": MANUAL_ALIASES,
        "auto_detection": pins_json()["auto_detection"],
        "files": plan_files,
    }
    result = {"out_dir": str(root), "dry_run": dry_run, "files": plan_files, "manifest": manifest}
    if dry_run:
        return result

    root.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    for rel, text in files.items():
        p = root / rel
        if rel.endswith(".sh"):
            write_sh(p, text)
        elif rel.endswith(".bat"):
            write_bat(p, text)
        else:
            write_text(p, text)
        written.append(rel)
    for rel, (text, kind) in generated.items():
        p = root / rel
        if kind == "bat":
            write_bat(p, text)
        elif kind == "sh":
            write_sh(p, text)
        elif kind == "ps1":
            write_ps1(p, text)
        written.append(rel)

    manifest["generated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    _w = root / "VELOCITY_KIT_MANIFEST.json"
    write_text(_w, json.dumps(manifest, ensure_ascii=False, indent=2))
    written.append("VELOCITY_KIT_MANIFEST.json")
    (root / "logs").mkdir(parents=True, exist_ok=True)
    result["files_written"] = sorted(written)
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Velocity 듀얼 서버(lobby=Paper + mods=NeoForge) + 자동 하드웨어 튜닝 키트 생성기")
    parser.add_argument("--out", default=str(Path(__file__).resolve().parent / "velocity_dual_server"), help="출력 폴더")
    parser.add_argument("--dry-run", action="store_true", help="파일 없이 계획만 출력")
    args = parser.parse_args(argv)
    result = build_velocity_kit(args.out, dry_run=args.dry_run)
    if args.dry_run:
        print(json.dumps(result["manifest"], ensure_ascii=False, indent=2))
    else:
        print(json.dumps({"out_dir": result["out_dir"], "files_written": result["files_written"]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
