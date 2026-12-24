#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NeoForge 26.3 + ViaProxy 자동 연결 크로스플레이 키트 생성기 (stdlib 전용).

하는 일
  * NeoForge 26.3(또는 --engine paper) 서버용 크로스플레이 설정과 시작 스크립트를 생성합니다.
    - start_neoforge.bat  : 순수 ASCII + CRLF + UTF-8 BOM 없음 (CP949 cmd.exe 안전)
    - start_neoforge.sh   : LF + 실행권한 0755 + bash -n 통과
    - config/Geyser-NeoForge/config.yml : bedrock.port 19132, transport nethernet, java.auth-type floodgate
    - config/floodgate/config.yml, server.properties, eula.txt(미동의), user_jvm_args.txt
    - mods/MODS_PINS.txt, mods_pins.json : Geyser-NeoForge + Floodgate-NeoForge 핀 고정
  * 선택한 Java/모드팩 버전이 26.3 미만(예: 1.21.1, 1.20.4, 1.20.1)이면
    ViaProxy + Geyser-ViaProxy 브리지를 자동으로 함께 생성합니다.
      viaproxy_bridge/viaproxy.yml
      viaproxy_bridge/start_viaproxy.bat / .sh
      viaproxy_bridge/plugins/Geyser/config.yml (19132 TCP+UDP, nethernet, remote 127.0.0.1:25568)
  * 조용히 넘어가는 항목은 없습니다. 자동 생성하지 않은 것은 warnings / manual_steps 에 적습니다.
  * Mojang EULA 는 자동으로 동의하지 않습니다(eula.txt 는 eula=false).

사용 예
  python neoforge_config.py --mc-version 26.3 --engine neoforge --ram-mb 6144 --out ./neoforge_kit
  python neoforge_config.py --mc-version 1.21.1 --engine neoforge --out ./kit_1211
  python neoforge_config.py --mc-version 1.21.1 --dry-run
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import hardware_autotune

GENERATOR = "neoforge_config.py"
GENERATOR_VERSION = "1.0.0"
TARGET_MC_VERSION = "26.3"
DEFAULT_RAM_MB = 4096
MIN_RAM_MB = 512
MAX_RAM_MB = 65536
JAVA_PORT = 25565
BEDROCK_PORT = 19132
VIAPROXY_PORT = 25568
TRANSPORT = "nethernet"
BEDROCK_PROTOCOLS = "TCP+UDP"
ENGINES = ("neoforge", "paper")

# ---------------------------------------------------------------------------
# 핀 고정(2026-12-23 KST 확인 값)
# ---------------------------------------------------------------------------
GEYSER_VERSION = "2.12.2"
GEYSER_BUILD = 1351
VIA_PROXY_VERSION = "3.5.1"

GEYSER_NEOFORGE_PIN: dict[str, Any] = {
    "file": "Geyser-NeoForge.jar",
    "project": "geyser",
    "platform": "neoforge",
    "version": GEYSER_VERSION,
    "build": GEYSER_BUILD,
    "url": "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/neoforge",
    "sha256": "616d023e99bef153025fb2ece310309cf239a68d0c403568132151d865f52a05",
    "target_mc": "26.3",
    "note": "Geyser-NeoForge는 26.3 서버 전용(서버 사이드 모드와만 동작)입니다.",
}

FLOODGATE_NEOFORGE_PIN: dict[str, Any] = {
    "file": "Floodgate-Neoforge-2.2.7-b69.jar",
    "project": "floodgate",
    "platform": "neoforge",
    "version": "2.2.7-b69",
    "url": "https://cdn.modrinth.com/data/bWrNNfkb/versions/9mryDssz/Floodgate-Neoforge-2.2.7-b69.jar",
    "size": 2602490,
    "sha1": "295eca44f546f425f1ecf10541a70e3b612d8b2a",
    "sha512": (
        "6375d230ebdb937727e4f0b3afcd2d6eb75f530ceb4f87948591cbf646608252"
        "82e0311eaf9c874e46e18f2bbb923fefcf071a660882512bea75d95de58c3f73"
    ),
    "target_mc": "26.3",
    "note": "Modrinth floodgate 프로젝트의 26.3 NeoForge 빌드입니다.",
}

GEYSER_SPIGOT_PIN: dict[str, Any] = {
    "file": "Geyser-Spigot.jar",
    "project": "geyser",
    "platform": "spigot",
    "version": GEYSER_VERSION,
    "build": GEYSER_BUILD,
    "url": "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot",
    "sha256": "302b347622749147abbce5741e550a72cbd52801c529a6d0f56ba10665b0da55",
    "target_mc": "26.3+",
}

FLOODGATE_SPIGOT_PIN: dict[str, Any] = {
    "file": "floodgate-spigot.jar",
    "project": "floodgate",
    "platform": "spigot",
    "version": "2.2.5",
    "build": 143,
    "url": "https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot",
    "sha256": "139e2cf7fbe5cc58f2533c1fc560395cbf1b7cd304667c6b19537e1486c628f1",
    "target_mc": "26.4 기준 최신(latest) — 26.3 이하는 floodgate 프로젝트 페이지에서 빌드 확인",
}

GEYSER_VIAPROXY_PIN: dict[str, Any] = {
    "file": "Geyser-ViaProxy.jar",
    "project": "geyser",
    "platform": "viaproxy",
    "version": GEYSER_VERSION,
    "build": GEYSER_BUILD,
    "url": "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/viaproxy",
    "sha256": "e7e5543cfae70e0ddaa1e6d552d99768ae2263783a3bfbff34cc347bcd24dc3f",
    "place": "viaproxy_bridge/plugins/Geyser-ViaProxy.jar",
    "note": "ViaProxy의 plugins/ 폴더에 넣습니다. 서버 mods/plugins 폴더에 넣지 마세요.",
}

VIA_PROXY_PIN: dict[str, Any] = {
    "file": f"ViaProxy-{VIA_PROXY_VERSION}.jar",
    "version": VIA_PROXY_VERSION,
    "url": f"https://github.com/ViaVersion/ViaProxy/releases/download/v{VIA_PROXY_VERSION}/ViaProxy-{VIA_PROXY_VERSION}.jar",
    "release_page": f"https://github.com/ViaVersion/ViaProxy/releases/tag/v{VIA_PROXY_VERSION}",
    "place": "viaproxy_bridge/",
    "note": "ViaProxy는 독립 실행 프로그램입니다. 서버 mods/plugins 폴더에 넣지 마세요.",
}

_VALID_VERSION_RE = re.compile(r"^[vV]?(\d+)\.(\d+)(?:\.(\d+))?(?:[-+][A-Za-z0-9._-]+)?$")


# ---------------------------------------------------------------------------
# 버전 비교
# ---------------------------------------------------------------------------
def parse_version(raw: str) -> tuple[int, int, int]:
    """'26.3' / '1.21.1' / 'v1.20.4-forge' 같은 문자열을 (major, minor, patch)로 바꿉니다."""
    text = str(raw or "").strip()
    m = _VALID_VERSION_RE.match(text)
    if not m:
        raise ValueError(f"해석할 수 없는 Minecraft/모드팩 버전입니다: {raw!r} (예: 26.3, 1.21.1, 1.20.4)")
    return int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)


def normalize_mc_version(raw: str) -> str:
    major, minor, patch = parse_version(raw)
    if patch:
        return f"{major}.{minor}.{patch}"
    return f"{major}.{minor}"


def requires_viaproxy(mc_version: str) -> bool:
    """선택한 Java/모드팩 버전이 26.3 미만이면 ViaProxy + Geyser-ViaProxy 브리지가 필요합니다."""
    return parse_version(mc_version) < (26, 3, 0)


def is_above_26_3(mc_version: str) -> bool:
    return parse_version(mc_version) > (26, 3, 0)


def resolve_recommended_java(mc_version: str) -> int:
    """선택한 마인크래프트 버전의 권장 Java 버전 (8 / 11 / 16 / 17 / 21).

    26.x / 1.20.5+ (1.21.x 포함) → 21 · 1.18~1.20.4 → 17 · 1.17/1.17.1 → 16
    1.12~1.16.5 → 11 (구형 모드팩은 Java 8 권장) · 1.8~1.11.x (1.7.10 포함) → 8
    """
    major, minor, patch = parse_version(mc_version)
    if major >= 26:
        return 21
    if major != 1:
        return 21
    if minor >= 21:
        return 21
    if minor == 20:
        return 21 if patch >= 5 else 17
    if minor in (18, 19):
        return 17
    if minor == 17:
        return 16
    if minor >= 12:
        return 11
    return 8


def describe_recommended_java(mc_version: str) -> str:
    java = resolve_recommended_java(mc_version)
    major, minor, _patch = parse_version(mc_version)
    if java == 21:
        return "Java 21 이상"
    if java == 17:
        return "Java 17 이상"
    if java == 16:
        return "Java 16 (Java 17도 호환)"
    if java == 11:
        if major == 1 and minor <= 16:
            return "Java 11 이상 (구형 모드팩은 Java 8 권장)"
        return "Java 11 이상"
    return "Java 8"


def is_legacy_java8_era(mc_version: str) -> bool:
    """1.12 ~ 1.16.5 구간 — 구형 모드팩은 Java 8 을 요구하는 경우가 많다."""
    major, minor, _patch = parse_version(mc_version)
    return major == 1 and 12 <= minor <= 16


def is_legacy_geyser_bridge_required(mc_version: str) -> bool:
    """1.16.5 이하 구버전 — 최신 Geyser 직결은 제한적이라 ViaProxy + Geyser-ViaProxy 브리지가 필요하다."""
    major, minor, patch = parse_version(mc_version)
    if major != 1:
        return False
    if minor < 16:
        return True
    return minor == 16 and patch <= 5


# ---------------------------------------------------------------------------
# 계획(plan)
# ---------------------------------------------------------------------------
@dataclass
class KitPlan:
    mc_version: str
    engine: str
    ram_mb: int
    out_dir: str
    java_port: int = JAVA_PORT
    bedrock_port: int = BEDROCK_PORT
    viaproxy_port: int = VIAPROXY_PORT
    needs_viaproxy: bool = False
    mode: str = "direct_26_3"
    recommended_java: int = 21
    java_label: str = "Java 21 이상"
    auto_profile: str = "auto"
    auto_profile_label: str = ""
    auto_banner: str = ""
    hardware: dict[str, Any] = field(default_factory=dict)
    view_distance: int = 10
    simulation_distance: int = 6
    max_players: int = 15
    files: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    manual_steps: list[str] = field(default_factory=list)
    startup_order: list[str] = field(default_factory=list)
    pins: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "generator": GENERATOR,
            "generator_version": GENERATOR_VERSION,
            "mc_version": self.mc_version,
            "engine": self.engine,
            "ram_mb": self.ram_mb,
            "out_dir": self.out_dir,
            "mode": self.mode,
            "needs_viaproxy": self.needs_viaproxy,
            "direct_geyser": not self.needs_viaproxy,
            "recommended_java": self.recommended_java,
            "java_label": self.java_label,
            "java_port": self.java_port,
            "bedrock_port": self.bedrock_port,
            "viaproxy_port": self.viaproxy_port,
            "transport": TRANSPORT,
            "bedrock_protocols": BEDROCK_PROTOCOLS,
            "auto_profile": self.auto_profile,
            "auto_profile_label": self.auto_profile_label,
            "auto_banner": self.auto_banner,
            "hardware": self.hardware,
            "view_distance": self.view_distance,
            "simulation_distance": self.simulation_distance,
            "max_players": self.max_players,
            "files": list(self.files),
            "warnings": list(self.warnings),
            "manual_steps": list(self.manual_steps),
            "startup_order": list(self.startup_order),
            "pins": self.pins,
        }


def _server_script_base(engine: str) -> str:
    return "start_neoforge" if engine == "neoforge" else "start_paper"


def _validate_inputs(mc_version: str, engine: str, ram_mb: int) -> tuple[str, int]:
    version = normalize_mc_version(mc_version)
    if engine not in ENGINES:
        raise ValueError(f"지원하지 않는 engine 입니다: {engine!r} (neoforge 또는 paper)")
    if not isinstance(ram_mb, int) or ram_mb < MIN_RAM_MB or ram_mb > MAX_RAM_MB:
        raise ValueError(f"ram_mb 는 {MIN_RAM_MB}~{MAX_RAM_MB} 사이 정수여야 합니다: {ram_mb!r}")
    return version, ram_mb


def build_plan(
    mc_version: str = TARGET_MC_VERSION,
    engine: str = "neoforge",
    ram_mb: int | None = None,
    out_dir: str = ".",
    java_port: int = JAVA_PORT,
    bedrock_port: int = BEDROCK_PORT,
    viaproxy_port: int = VIAPROXY_PORT,
    profile: str = "auto",
    hardware: hardware_autotune.HardwareInfo | None = None,
) -> KitPlan:
    version = normalize_mc_version(mc_version)
    if engine not in ENGINES:
        raise ValueError(f"지원하지 않는 engine 입니다: {engine!r} (neoforge 또는 paper)")
    hw = hardware if hardware is not None else hardware_autotune.detect_hardware()
    decision = hardware_autotune.decide_from_hardware(hw, profile)
    selected_ram = int(ram_mb) if ram_mb is not None else int(decision.profile["neoforge_mb"])
    if ram_mb is not None:
        version, selected_ram = _validate_inputs(version, engine, selected_ram)
    elif not (MIN_RAM_MB <= selected_ram <= MAX_RAM_MB):
        raise ValueError(f"자동 프로필 RAM 이 허용 범위를 벗어났습니다: {selected_ram}")
    ram = selected_ram
    if java_port == bedrock_port:
        raise ValueError("java_port 와 bedrock_port 는 같을 수 없습니다(Geyser가 같은 포트를 TCP+UDP로 묶으면 충돌).")
    if viaproxy_port in (java_port, bedrock_port):
        raise ValueError("viaproxy_port 는 java_port/bedrock_port 와 달라야 합니다.")

    via = requires_viaproxy(version)
    base = _server_script_base(engine)
    plan = KitPlan(
        mc_version=version,
        engine=engine,
        ram_mb=ram,
        out_dir=str(out_dir),
        java_port=java_port,
        bedrock_port=bedrock_port,
        viaproxy_port=viaproxy_port,
        needs_viaproxy=via,
        mode="viaproxy_bridge" if via else "direct_26_3",
        recommended_java=resolve_recommended_java(version),
        java_label=describe_recommended_java(version),
        auto_profile=decision.key,
        auto_profile_label=decision.label,
        auto_banner=decision.banner,
        hardware=decision.hardware.to_dict() if decision.hardware else {},
        view_distance=int(decision.profile["view_distance"]),
        simulation_distance=int(decision.profile["simulation_distance"]),
        max_players=int(decision.profile["max_players"]),
    )

    files: list[str] = [
        f"{base}.bat",
        f"{base}.sh",
        "server.properties",
        "eula.txt",
        "STARTUP_ORDER_KO.txt",
        "kit_plan.json",
    ]
    if engine == "neoforge":
        files += ["user_jvm_args.txt", "mods/MODS_PINS.txt", "mods_pins.json"]
    else:
        files += ["plugins_pins.json", "plugins/PLUGINS_PINS.txt"]

    if via:
        files += [
            "viaproxy_bridge/viaproxy.yml",
            "viaproxy_bridge/start_viaproxy.bat",
            "viaproxy_bridge/start_viaproxy.sh",
            "viaproxy_bridge/plugins/Geyser/config.yml",
            "viaproxy_bridge/plugins/PLUGINS_PINS.txt",
            "viaproxy_bridge/VIAPROXY_PINS.txt",
        ]
        if engine == "paper":
            files += ["plugins/floodgate/config.yml"]
        else:
            files += ["config/floodgate/config.yml"]
    else:
        if engine == "neoforge":
            files += [
                "config/Geyser-NeoForge/config.yml",
                "config/floodgate/config.yml",
            ]
        else:
            files += [
                "plugins/Geyser-Spigot/config.yml",
                "plugins/floodgate/config.yml",
            ]

    plan.files = sorted(dict.fromkeys(files))

    # 핀
    if engine == "neoforge" and not via:
        plan.pins = {
            "server": f"neoforge-{version}",
            "mods": [GEYSER_NEOFORGE_PIN, FLOODGATE_NEOFORGE_PIN],
            "viaproxy": None,
            "viaproxy_note": "26.3 직접 연결이므로 ViaProxy 브리지를 생성하지 않았습니다.",
        }
    elif engine == "neoforge" and via:
        plan.pins = {
            "server": f"neoforge-{version}",
            "mods": [
                {
                    "file": "Floodgate-Neoforge-<version>.jar",
                    "project": "floodgate",
                    "platform": "neoforge",
                    "manual_version_selection": True,
                    "target_mc": version,
                    "url": f"https://modrinth.com/mod/floodgate/versions?g={version}&l=neoforge",
                    "note": f"{version} NeoForge용 Floodgate jar는 수동으로 버전을 골라야 합니다.",
                }
            ],
            "blocked_mods": [GEYSER_NEOFORGE_PIN],
            "blocked_reason": "Geyser-NeoForge는 26.3 서버 전용이므로 구버전 NeoForge에서는 사용할 수 없습니다. Geyser-ViaProxy를 ViaProxy에서 실행하세요.",
            "viaproxy": {
                "viaproxy": VIA_PROXY_PIN,
                "geyser_viaproxy": GEYSER_VIAPROXY_PIN,
            },
        }
    elif engine == "paper" and not via:
        plan.pins = {
            "server": f"paper-{version}",
            "plugins": [GEYSER_SPIGOT_PIN, FLOODGATE_SPIGOT_PIN],
            "viaproxy": None,
            "viaproxy_note": "26.3 이상 직접 연결이므로 ViaProxy 브리지를 생성하지 않았습니다.",
        }
    else:  # paper + via
        plan.pins = {
            "server": f"paper-{version}",
            "plugins": [
                {
                    "file": "floodgate-spigot.jar",
                    "project": "floodgate",
                    "platform": "spigot",
                    "manual_version_selection": True,
                    "target_mc": version,
                    "url": f"https://modrinth.com/mod/floodgate/versions?g={version}&l=spigot",
                    "note": f"{version} Paper용 Floodgate jar는 수동으로 버전을 골라야 합니다.",
                }
            ],
            "viaproxy": {
                "viaproxy": VIA_PROXY_PIN,
                "geyser_viaproxy": GEYSER_VIAPROXY_PIN,
            },
        }

    # 경고 / 수동 작업 / 시작 순서
    plan.warnings.append(
        "EULA는 자동 동의하지 않았습니다(eula.txt eula=false). 서버 소유자가 https://aka.ms/MinecraftEULA 를 확인하고 직접 true 로 바꿔야 합니다."
    )
    plan.warnings.append(
        f"권장 Java: {plan.java_label} (Java {plan.recommended_java}+) — start_neoforge/start_paper, start_viaproxy 스크립트가 이 값을 확인합니다."
    )
    if is_legacy_java8_era(version):
        plan.warnings.append(
            f"{version} 은(는) 1.12~1.16.5 구형 모드팩 구간입니다. 모드팩이 Java 8 을 요구하는 경우가 많으니 모드팩 런처의 권장 Java 를 우선 확인하세요."
        )
    if is_legacy_geyser_bridge_required(version):
        plan.warnings.append(
            f"{version} 은(는) 1.16.5 이하 구버전입니다. 최신 Geyser 직접 연결은 제한적이라 ViaProxy + Geyser-ViaProxy 브리지가 필수이며, 클라이언트 모드·렌더링·커스텀 GUI 는 자동 변환되지 않습니다(PC 모드 클라이언트 필요)."
        )
    for hw_warn in decision.warnings:
        plan.warnings.append(hw_warn)

    if engine == "neoforge":
        plan.manual_steps.append(
            f"NeoForge {version} 서버 설치 프로그램을 내려받아 실행해 run.bat/run.sh/libraries 를 만든 뒤, 이 키트 파일을 그 폴더에 덮어쓰세요. (https://neoforged.net/)"
        )
        plan.manual_steps.append(
            f"eula.txt 의 eula=false 를 eula=true 로 변경하세요. user_jvm_args.txt 의 -Xmx{ram}M 도 설치 프로그램이 덮어썼다면 다시 확인하세요."
        )
    else:
        plan.manual_steps.append(
            f"Paper {version} 서버 jar(paper-{version}.jar 또는 paper.jar)를 내려받아 이 폴더에 넣으세요. (https://papermc.io/downloads/paper)"
        )
        plan.manual_steps.append("eula.txt 의 eula=false 를 eula=true 로 변경하세요.")

    plan.manual_steps.append(
        f"방화벽/공유기: Java TCP {java_port}, Bedrock TCP {bedrock_port} + UDP {bedrock_port} (NetherNet: TCP 시그널링 + UDP 게임, 둘 다 필요). {bedrock_port} TCP는 음성채팅 모드 등 다른 프로그램과 동시에 쓸 수 없습니다."
    )

    if not via and engine == "neoforge":
        plan.warnings.append(
            "ViaProxy 브리지는 생성하지 않습니다 — Geyser-NeoForge는 26.3 서버에서 직접 동작하며 ViaProxy가 필요 없습니다."
        )
        plan.manual_steps.append(
            f"mods 폴더에 {GEYSER_NEOFORGE_PIN['file']} 와 {FLOODGATE_NEOFORGE_PIN['file']} 를 내려받아 넣으세요(mods/MODS_PINS.txt 의 URL/SHA-256 확인)."
        )
        plan.startup_order = [
            "1) (수동) NeoForge 26.3 서버 설치 + EULA 동의 + mods 폴더에 Geyser-NeoForge.jar, Floodgate-Neoforge-2.2.7-b69.jar 넣기",
            f"2) {base}.bat (Windows) 또는 ./{base}.sh (Linux) 실행 → 콘솔에 Done 확인",
            f"3) Java 플레이어: <서버IP>:{java_port} 접속",
            f"4) Bedrock 플레이어: <서버IP>:{bedrock_port} 접속 (TCP+UDP {bedrock_port} 열림, transport nethernet)",
            "5) Floodgate key.pem 은 서버 밖으로 공유하지 마세요.",
        ]
    elif not via and engine == "paper":
        plan.warnings.append(
            "ViaProxy 브리지는 생성하지 않습니다 — Paper 26.3에서는 Geyser-Spigot 플러그인이 직접 동작합니다."
        )
        plan.manual_steps.append(
            f"plugins 폴더에 {GEYSER_SPIGOT_PIN['file']} 와 {FLOODGATE_SPIGOT_PIN['file']} 를 넣으세요(plugins/PLUGINS_PINS.txt)."
        )
        plan.startup_order = [
            f"1) (수동) Paper {version} jar 넣기 + EULA 동의 + plugins 폴더에 Geyser-Spigot.jar, floodgate-spigot.jar 넣기",
            f"2) {base}.bat (Windows) 또는 ./{base}.sh (Linux) 실행 → 콘솔에 Done 확인",
            f"3) Java 플레이어: <서버IP>:{java_port} 접속",
            f"4) Bedrock 플레이어: <서버IP>:{bedrock_port} 접속 (TCP+UDP {bedrock_port} 열림, transport nethernet)",
            "5) Floodgate key.pem 은 서버 밖으로 공유하지 마세요.",
        ]
    else:
        plan.warnings.append(
            f"Java/모드팩 버전 {version} 은 26.3 미만이므로 ViaProxy + Geyser-ViaProxy 브리지를 자동 생성했습니다 — Geyser-NeoForge는 26.3 전용이라 {version} 에서는 쓸 수 없습니다."
        )
        if engine == "paper":
            plan.warnings.append(
                f"Paper {version} 규칙(<26.3 → ViaProxy)에 따라 ViaProxy 브리지를 생성했습니다. Geyser-Spigot 플러그인만으로 직접 연결하는 대안은 수동 선택입니다(동시에 켜면 {bedrock_port} 충돌)."
            )
        plan.warnings.append(
            "브리지 경로에서 수동으로 남는 것: NeoForge/Paper 서버 설치, 구버전용 Floodgate jar 버전 선택, ViaProxy-3.5.1.jar 및 Geyser-ViaProxy.jar 다운로드, Floodgate key.pem 복사."
        )
        plan.manual_steps.append(
            f"구버전({version}) Floodgate jar는 자동 고정하지 않았습니다 — {plan.pins.get('mods', plan.pins.get('plugins', [{}]))[0].get('url', '')} 에서 {version} 용 빌드를 직접 고르세요."
        )
        plan.manual_steps.append(
            f"viaproxy_bridge/ 에 {VIA_PROXY_PIN['file']} 와 plugins/Geyser-ViaProxy.jar ({GEYSER_VIAPROXY_PIN['file']}) 를 내려받아 넣으세요(VIAPROXY_PINS.txt, plugins/PLUGINS_PINS.txt)."
        )
        plan.manual_steps.append(
            "첫 서버 실행 후 생성되는 Floodgate key.pem 을 viaproxy_bridge/plugins/Geyser/key.pem 으로 복사하세요. key.pem 은 절대 공유하지 마세요."
        )
        plan.startup_order = [
            f"1) (수동) {'NeoForge' if engine == 'neoforge' else 'Paper'} {version} 서버 설치 + EULA 동의 + 구버전용 Floodgate jar 넣기",
            f"2) {base}.bat 또는 ./{base}.sh 실행 → 콘솔에 Done 확인 → Floodgate key.pem 을 viaproxy_bridge/plugins/Geyser/key.pem 으로 복사",
            f"3) viaproxy_bridge/start_viaproxy.bat 또는 .sh 실행 (ViaProxy {VIAPROXY_PORT} → 서버 {JAVA_PORT}, target-version {version})",
            f"4) Geyser-ViaProxy 가 Bedrock {bedrock_port} TCP+UDP (transport nethernet) 를 엽니다 — Geyser 설정은 viaproxy_bridge/plugins/Geyser/config.yml",
            f"5) Java 플레이어: <서버IP>:{java_port} 직접 접속 / Bedrock 플레이어: <서버IP>:{bedrock_port} 접속",
        ]

    if is_above_26_3(version):
        plan.warnings.append(
            f"{version} 은 26.3보다 높은 버전입니다. 직접 모드로 생성했지만 Geyser-NeoForge/Geyser-Spigot 은 26.3 기준으로 검증된 핀입니다 — 호환 여부를 수동으로 확인하세요."
        )

    return plan


# ---------------------------------------------------------------------------
# 안전한 파일 쓰기 도우미
# ---------------------------------------------------------------------------
def _ensure_ascii_bat_text(text: str) -> str:
    if text.startswith("\ufeff"):
        text = text.lstrip("\ufeff")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    for idx, ch in enumerate(text):
        if ord(ch) >= 128:
            raise ValueError(f".bat 에 비ASCII 문자가 있습니다(위치 {idx}): {ch!r}")
    if not text.endswith("\n"):
        text += "\n"
    return text.replace("\n", "\r\n")


def write_bat(path: Path, text: str) -> None:
    data = _ensure_ascii_bat_text(text).encode("ascii")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def write_sh(path: Path, text: str) -> None:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if not text.endswith("\n"):
        text += "\n"
    data = text.encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    os.chmod(path, 0o755)


def write_text(path: Path, text: str) -> None:
    text = text.replace("\r\n", "\n")
    if not text.endswith("\n"):
        text += "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))


# ---------------------------------------------------------------------------
# 스크립트 템플릿 (.bat: ASCII only, 괄호/특수문자 echo 금지)
# ---------------------------------------------------------------------------
def bat_neoforge(plan: KitPlan) -> str:
    v = plan.mc_version
    lines = [
        "@echo off",
        "chcp 65001 >nul",
        "setlocal EnableExtensions",
        f"title NeoForge {v} Crossplay Server",
        'cd /d "%~dp0"',
        f'set "RAM_MB={plan.ram_mb}"',
        f"echo [INFO] NeoForge {v} Crossplay Server launcher",
        f"echo [INFO] Recommended Java: {plan.recommended_java}+",
        f"echo [INFO] Java port: {plan.java_port} / Bedrock port: {plan.bedrock_port} {BEDROCK_PROTOCOLS}",
        f"echo [INFO] Bedrock transport: {TRANSPORT}",
        'if not exist "eula.txt" echo [WARN] eula.txt not found. Create it with eula=true after reading https://aka.ms/MinecraftEULA',
    ]
    mods = plan.pins.get("mods") or []
    for pin in mods:
        fname = pin.get("file", "")
        if "<version>" in fname:
            continue
        lines.append(f'if not exist "mods\\{fname}" echo [WARN] mods\\{fname} is missing. See mods\\MODS_PINS.txt')
    if plan.needs_viaproxy:
        lines += [
            'if not exist "config\\floodgate\\config.yml" echo [WARN] config\\floodgate\\config.yml is missing. Re-run neoforge_config.py',
            "echo [INFO] ViaProxy bridge is generated under viaproxy_bridge. Start order: 1 server, 2 ViaProxy, 3 Bedrock",
        ]
    else:
        lines.append('if not exist "config\\Geyser-NeoForge\\config.yml" echo [WARN] config\\Geyser-NeoForge\\config.yml is missing. Re-run neoforge_config.py')
    lines += [
        "java -version >nul 2>nul",
        "if errorlevel 1 goto :no_java",
        'if exist "run.bat" goto :run_installed',
        f"echo [ERROR] run.bat not found. Install the NeoForge {v} server first from https://neoforged.net/",
        "echo [INFO] After installing, copy this kit into the server folder and run this file again. See STARTUP_ORDER_KO.txt",
        "goto :end",
        ":run_installed",
        f"echo [INFO] Starting NeoForge {v} server. First run may take a few minutes.",
        "call run.bat nogui",
        "goto :end",
        ":no_java",
        f"echo [ERROR] Java was not found in PATH. Install Java {plan.recommended_java} or newer.",
        ":end",
        "echo [INFO] Server launcher finished.",
        "endlocal",
        "pause",
    ]
    return "\n".join(lines) + "\n"


def bat_paper(plan: KitPlan) -> str:
    v = plan.mc_version
    lines = [
        "@echo off",
        "chcp 65001 >nul",
        "setlocal EnableExtensions",
        f"title Paper {v} Crossplay Server",
        'cd /d "%~dp0"',
        f'set "RAM_MB={plan.ram_mb}"',
        f"echo [INFO] Paper {v} Crossplay Server launcher",
        f"echo [INFO] Recommended Java: {plan.recommended_java}+",
        f"echo [INFO] Java port: {plan.java_port} / Bedrock port: {plan.bedrock_port} {BEDROCK_PROTOCOLS}",
        f"echo [INFO] Bedrock transport: {TRANSPORT}",
        'if not exist "eula.txt" echo [WARN] eula.txt not found. Create it with eula=true after reading https://aka.ms/MinecraftEULA',
    ]
    if plan.needs_viaproxy:
        lines += [
            "echo [INFO] ViaProxy bridge is generated under viaproxy_bridge. Start order: 1 server, 2 ViaProxy, 3 Bedrock",
            'if not exist "plugins\\floodgate\\config.yml" echo [WARN] plugins\\floodgate\\config.yml is missing. Re-run neoforge_config.py',
        ]
    else:
        lines += [
            'if not exist "plugins\\Geyser-Spigot.jar" echo [WARN] plugins\\Geyser-Spigot.jar is missing. See plugins\\PLUGINS_PINS.txt',
            'if not exist "plugins\\Geyser-Spigot\\config.yml" echo [WARN] plugins\\Geyser-Spigot\\config.yml is missing. Re-run neoforge_config.py',
        ]
    lines += [
        "java -version >nul 2>nul",
        "if errorlevel 1 goto :no_java",
        f'if exist "paper-{v}.jar" goto :run_versioned',
        'if exist "paper.jar" goto :run_plain',
        f"echo [ERROR] Paper jar not found. Download Paper {v} from https://papermc.io/downloads/paper",
        "goto :end",
        ":run_versioned",
        f'java -Xms512M -Xmx%RAM_MB%M -jar "paper-{v}.jar" nogui',
        "goto :end",
        ":run_plain",
        'java -Xms512M -Xmx%RAM_MB%M -jar "paper.jar" nogui',
        "goto :end",
        ":no_java",
        f"echo [ERROR] Java was not found in PATH. Install Java {plan.recommended_java} or newer.",
        ":end",
        "echo [INFO] Server launcher finished.",
        "endlocal",
        "pause",
    ]
    return "\n".join(lines) + "\n"


def bat_viaproxy(plan: KitPlan) -> str:
    v = plan.mc_version
    target_name = "NeoForge" if plan.engine == "neoforge" else "Paper"
    lines = [
        "@echo off",
        "chcp 65001 >nul",
        "setlocal EnableExtensions",
        f"title ViaProxy Bridge Geyser-ViaProxy to {target_name} {v}",
        'cd /d "%~dp0"',
        'set "RAM_MB=1024"',
        f"echo [INFO] ViaProxy bridge for Java/modpack {v} on {target_name}",
        f"echo [INFO] Order: 1 {target_name} server, 2 ViaProxy, 3 Bedrock client to port {plan.bedrock_port}",
        f"echo [INFO] ViaProxy listens 127.0.0.1:{plan.viaproxy_port} and forwards to 127.0.0.1:{plan.java_port}",
        f"echo [INFO] Geyser-ViaProxy opens Bedrock {plan.bedrock_port} {BEDROCK_PROTOCOLS} transport {TRANSPORT}",
        f'if not exist "{VIA_PROXY_PIN["file"]}" goto :missing_jar',
        'if not exist "plugins\\Geyser-ViaProxy.jar" echo [WARN] plugins\\Geyser-ViaProxy.jar is missing. See plugins\\PLUGINS_PINS.txt',
        'if not exist "plugins\\Geyser\\key.pem" echo [WARN] plugins\\Geyser\\key.pem is missing. Copy key.pem from the Floodgate config folder.',
        "java -version >nul 2>nul",
        "if errorlevel 1 goto :no_java",
        f"echo [INFO] Starting ViaProxy {VIA_PROXY_VERSION}",
        f'java -Xms256M -Xmx%RAM_MB%M -jar "{VIA_PROXY_PIN["file"]}"',
        "goto :end",
        ":missing_jar",
        f"echo [ERROR] {VIA_PROXY_PIN['file']} not found in viaproxy_bridge.",
        f"echo [ERROR] Download: {VIA_PROXY_PIN['url']}",
        "goto :end",
        ":no_java",
        "echo [ERROR] Java was not found in PATH. Install Java 21 or newer.",
        ":end",
        "echo [INFO] ViaProxy launcher finished.",
        "endlocal",
        "pause",
    ]
    return "\n".join(lines) + "\n"


def sh_neoforge(plan: KitPlan) -> str:
    v = plan.mc_version
    lines = [
        "#!/usr/bin/env bash",
        f"# NeoForge {v} crossplay server launcher (generated by {GENERATOR})",
        "set -euo pipefail",
        'cd "$(dirname "$0")"',
        f'RAM_MB="${{RAM_MB:-{plan.ram_mb}}}"',
        f'echo "[INFO] NeoForge {v} Crossplay Server launcher"',
        f'echo "[INFO] Recommended Java: {plan.recommended_java}+ ({plan.java_label})"',
        f'echo "[INFO] Java port: {plan.java_port} / Bedrock port: {plan.bedrock_port} {BEDROCK_PROTOCOLS} (transport: {TRANSPORT})"',
    ]
    if plan.needs_viaproxy:
        lines += [
            'if [ ! -f "config/floodgate/config.yml" ]; then echo "[WARN] config/floodgate/config.yml is missing. Re-run neoforge_config.py"; fi',
            'echo "[INFO] ViaProxy bridge is under viaproxy_bridge. Start order: 1 server, 2 ViaProxy, 3 Bedrock"',
        ]
    else:
        lines += [
            'if [ ! -f "mods/Geyser-NeoForge.jar" ]; then echo "[WARN] mods/Geyser-NeoForge.jar is missing. See mods/MODS_PINS.txt"; fi',
            f'if [ ! -f "mods/{FLOODGATE_NEOFORGE_PIN["file"]}" ]; then echo "[WARN] mods/{FLOODGATE_NEOFORGE_PIN["file"]} is missing. See mods/MODS_PINS.txt"; fi',
            'if [ ! -f "config/Geyser-NeoForge/config.yml" ]; then echo "[WARN] config/Geyser-NeoForge/config.yml is missing. Re-run neoforge_config.py"; fi',
        ]
    lines += [
        f'if ! command -v java >/dev/null 2>&1; then echo "[ERROR] Java not found in PATH. Install Java {plan.recommended_java} or newer."; exit 1; fi',
        'if [ -f "run.sh" ]; then exec bash ./run.sh nogui; fi',
        f'echo "[ERROR] run.sh not found. Install the NeoForge {v} server first from https://neoforged.net/"',
        "exit 1",
    ]
    return "\n".join(lines) + "\n"


def sh_paper(plan: KitPlan) -> str:
    v = plan.mc_version
    lines = [
        "#!/usr/bin/env bash",
        f"# Paper {v} crossplay server launcher (generated by {GENERATOR})",
        "set -euo pipefail",
        'cd "$(dirname "$0")"',
        f'RAM_MB="${{RAM_MB:-{plan.ram_mb}}}"',
        f'echo "[INFO] Paper {v} Crossplay Server launcher"',
        f'echo "[INFO] Recommended Java: {plan.recommended_java}+ ({plan.java_label})"',
        f'echo "[INFO] Java port: {plan.java_port} / Bedrock port: {plan.bedrock_port} {BEDROCK_PROTOCOLS} (transport: {TRANSPORT})"',
    ]
    if plan.needs_viaproxy:
        lines.append('if [ ! -f "plugins/floodgate/config.yml" ]; then echo "[WARN] plugins/floodgate/config.yml is missing. Re-run neoforge_config.py"; fi')
    else:
        lines += [
            'if [ ! -f "plugins/Geyser-Spigot.jar" ]; then echo "[WARN] plugins/Geyser-Spigot.jar is missing. See plugins/PLUGINS_PINS.txt"; fi',
            'if [ ! -f "plugins/Geyser-Spigot/config.yml" ]; then echo "[WARN] plugins/Geyser-Spigot/config.yml is missing. Re-run neoforge_config.py"; fi',
        ]
    lines += [
        f'if ! command -v java >/dev/null 2>&1; then echo "[ERROR] Java not found in PATH. Install Java {plan.recommended_java} or newer."; exit 1; fi',
        f'if [ -f "paper-{v}.jar" ]; then exec java -Xms512M -Xmx"${{RAM_MB}}"M -jar "paper-{v}.jar" nogui; fi',
        'if [ -f "paper.jar" ]; then exec java -Xms512M -Xmx"${RAM_MB}"M -jar "paper.jar" nogui; fi',
        f'echo "[ERROR] Paper jar not found. Download Paper {v} from https://papermc.io/downloads/paper"',
        "exit 1",
    ]
    return "\n".join(lines) + "\n"


def sh_viaproxy(plan: KitPlan) -> str:
    v = plan.mc_version
    target_name = "NeoForge" if plan.engine == "neoforge" else "Paper"
    jar = VIA_PROXY_PIN["file"]
    lines = [
        "#!/usr/bin/env bash",
        f"# ViaProxy bridge launcher (generated by {GENERATOR})",
        "set -euo pipefail",
        'cd "$(dirname "$0")"',
        'RAM_MB="${RAM_MB:-1024}"',
        f'echo "[INFO] ViaProxy bridge for Java/modpack {v} on {target_name}"',
        f'echo "[INFO] Order: 1 {target_name} server, 2 ViaProxy, 3 Bedrock client to port {plan.bedrock_port}"',
        f'echo "[INFO] ViaProxy listens 127.0.0.1:{plan.viaproxy_port} and forwards to 127.0.0.1:{plan.java_port}"',
        f'echo "[INFO] Geyser-ViaProxy opens Bedrock {plan.bedrock_port} {BEDROCK_PROTOCOLS} transport {TRANSPORT}"',
        f'if [ ! -f "{jar}" ]; then echo "[ERROR] {jar} missing. Download: {VIA_PROXY_PIN["url"]}"; exit 1; fi',
        'if [ ! -f "plugins/Geyser-ViaProxy.jar" ]; then echo "[WARN] plugins/Geyser-ViaProxy.jar is missing. See plugins/PLUGINS_PINS.txt"; fi',
        'if [ ! -f "plugins/Geyser/key.pem" ]; then echo "[WARN] plugins/Geyser/key.pem is missing. Copy it from the Floodgate config folder."; fi',
        'if ! command -v java >/dev/null 2>&1; then echo "[ERROR] Java not found in PATH. Install Java 21 or newer."; exit 1; fi',
        f'exec java -Xms256M -Xmx"${{RAM_MB}}"M -jar "{jar}"',
    ]
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------------------
# 설정 파일 템플릿
# ---------------------------------------------------------------------------
def server_properties_text(plan: KitPlan) -> str:
    return "\n".join(
        [
            f"# {plan.engine} {plan.mc_version} crossplay server.properties (generated by {GENERATOR})",
            f"# auto profile {plan.auto_profile}: view-distance {plan.view_distance} / simulation-distance {plan.simulation_distance} / max-players {plan.max_players}",
            f"motd=NeoForge {plan.mc_version} Crossplay Server" if plan.engine == "neoforge" else f"motd=Paper {plan.mc_version} Crossplay Server",
            f"server-port={plan.java_port}",
            "server-ip=",
            "online-mode=true",
            "enforce-secure-profile=false",
            "allow-flight=true",
            f"max-players={plan.max_players}",
            "difficulty=normal",
            "gamemode=survival",
            f"view-distance={plan.view_distance}",
            f"simulation-distance={plan.simulation_distance}",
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
            "# neoforge_config.py 는 EULA 를 자동으로 동의하지 않습니다.",
            "# 내용을 확인한 서버 소유자가 직접 아래 값을 true 로 바꾸세요.",
            "eula=false",
        ]
    )


def user_jvm_args_text(plan: KitPlan) -> str:
    xms = min(512, plan.ram_mb)
    return "\n".join(
        [
            f"# NeoForge JVM args (generated by {GENERATOR})",
            f"# RAM_MB={plan.ram_mb}",
            f"-Xms{xms}M",
            f"-Xmx{plan.ram_mb}M",
        ]
    )


def geyser_yaml_text(plan: KitPlan, *, target_address: str, target_port: int, comment: str) -> str:
    motd1 = f"{'NeoForge' if plan.engine == 'neoforge' else 'Paper'} {plan.mc_version} Crossplay"
    return "\n".join(
        [
            f"# {comment}",
            f"# generated by {GENERATOR}",
            "bedrock:",
            "  address: 0.0.0.0",
            f"  port: {plan.bedrock_port}",
            "  clone-remote-port: false",
            "  # Bedrock 26.60+ 필수: NetherNet. raknet 이면 Terracotta / InitialConnection-149 원인",
            f"  transport: {TRANSPORT}",
            "  webrtc-port: 0",
            "  signaling:",
            "    mode: builtin",
            "    stun-discovery: true",
            f"    # 공유기(NAT) 뒤에서 Door / InitialConnection-83 이 나오면 공인 IP 를 적으세요: [\"내공인IP:{plan.bedrock_port}\"]",
            "    advertise-addresses: []",
            "  motd1: \"" + motd1 + "\"",
            "  motd2: \"Java + Bedrock crossplay (TCP+UDP " + str(plan.bedrock_port) + ")\"",
            "  server-name: \"" + motd1 + "\"",
            "  compression-level: 2",
            "  enable-proxy-protocol: false",
            "",
            "advanced:",
            "  mtu: 1400",
            "  use-direct-byte-buffers: true",
            "  cache-chunks: true",
            "",
            "java:",
            f"  address: {target_address}",
            f"  port: {target_port}",
            "  auth-type: floodgate",
            "  allow-password-authentication: true",
            "  use-proxy-protocol: false",
            "  forward-hostname: false",
            "",
            "floodgate-key-file: key.pem",
            "command-suggestions: true",
            "passthrough-motd: true",
            "passthrough-player-counts: true",
            "forward-player-ping: true",
            "max-players: 20",
            "allow-third-party-capes: true",
            "show-cooldown: actionbar",
            "show-coordinates: true",
            "above-bedrock-nether-building: true",
            "force-resource-packs: false",
            "xbox-achievements-enabled: false",
            "config-version: 4",
        ]
    )


def floodgate_yaml_text(engine: str) -> str:
    return "\n".join(
        [
            f"# Floodgate config ({engine}) - generated by {GENERATOR}",
            "key-file-name: key.pem",
            "username-prefix: \".\"",
            "replace-spaces: true",
            "default-locale: ko_KR",
            "player-link:",
            "  enabled: true",
            "  require-linking: false",
            "  enable-own-linking: true",
            "  allowed-linking-methods:",
            "    - GLOBAL_LINKING",
            "debug: false",
            "config-version: 3",
        ]
    )


def viaproxy_yml_text(plan: KitPlan) -> str:
    return "\n".join(
        [
            f"# ViaProxy {VIA_PROXY_VERSION} configuration (generated by {GENERATOR})",
            f"# Bedrock -> Geyser-ViaProxy ({plan.bedrock_port} TCP+UDP, {TRANSPORT}) -> ViaProxy (127.0.0.1:{plan.viaproxy_port}) -> {'NeoForge' if plan.engine == 'neoforge' else 'Paper'} {plan.mc_version} (127.0.0.1:{plan.java_port})",
            "# ViaProxy 는 독립 실행 프로그램입니다. 서버 mods/plugins 폴더에 넣지 마세요.",
            f"bind-address: 127.0.0.1:{plan.viaproxy_port}",
            f"target-address: 127.0.0.1:{plan.java_port}",
            f"target-version: {plan.mc_version}",
            "connect-timeout: 8000",
            "# Floodgate 를 쓰면 ViaProxy 가 auth-type 를 자동 관리합니다. 아래 값은 기본값입니다.",
            "proxy-online-mode: false",
            "auth-method: NONE",
            "minecraft-account-index: 0",
            "betacraft-auth: false",
            "backend-proxy-url: ''",
            "wildcard-domain-handling: NONE",
        ]
    )


def _pins_txt(lines: list[str]) -> str:
    return "\n".join(lines)


def mods_pins_txt(plan: KitPlan) -> str:
    lines = [f"[{plan.engine} {plan.mc_version} mods/ 핀 목록 — generated by {GENERATOR}]", ""]
    if plan.needs_viaproxy and plan.engine == "neoforge":
        lines += [
            "■ mods 폴더에 Geyser-NeoForge.jar 를 넣지 마세요.",
            "  Geyser-NeoForge 는 26.3 서버 전용입니다. 구버전 서버에서는 ViaProxy + Geyser-ViaProxy 를 사용합니다.",
            "  Geyser-ViaProxy.jar 위치: viaproxy_bridge/plugins/Geyser-ViaProxy.jar",
            "",
            "■ Floodgate (구버전 NeoForge용) — 버전 수동 선택 필요",
            f"  - 대상: {plan.mc_version} / NeoForge",
            f"  - 버전 목록: https://modrinth.com/mod/floodgate/versions?g={plan.mc_version}&l=neoforge",
            "  - 파일명 예: Floodgate-Neoforge-<version>.jar → mods 폴더에 넣기",
            "  - 첫 실행 후 config/floodgate/key.pem 을 viaproxy_bridge/plugins/Geyser/key.pem 으로 복사",
        ]
    elif plan.engine == "neoforge":
        lines += ["■ mods 폴더에 넣을 파일 (26.3 직접 연결)"]
        for pin in (GEYSER_NEOFORGE_PIN, FLOODGATE_NEOFORGE_PIN):
            lines += [
                f"- {pin['file']}",
                f"  version: {pin['version']}" + (f" (build {pin['build']})" if "build" in pin else ""),
                f"  url: {pin['url']}",
            ]
            if "sha256" in pin:
                lines.append(f"  sha256: {pin['sha256']}")
            if "sha512" in pin:
                lines.append(f"  sha512: {pin['sha512']}")
            lines.append(f"  note: {pin['note']}")
    else:
        lines += ["이 키트는 Paper 엔진입니다. jar 는 plugins 폴더에 넣으세요(plugins/PLUGINS_PINS.txt)."]
    return _pins_txt(lines)


def plugins_pins_txt(plan: KitPlan) -> str:
    lines = [f"[{plan.engine} {plan.mc_version} plugins/ 핀 목록 — generated by {GENERATOR}]", ""]
    if plan.engine == "paper":
        if plan.needs_viaproxy:
            lines += [
                "■ Paper + ViaProxy 경로: Geyser-Spigot.jar 는 여기 plugins/ 에 넣지 마세요.",
                "  Geyser-ViaProxy.jar 위치: viaproxy_bridge/plugins/Geyser-ViaProxy.jar",
                "■ Floodgate (구버전 Paper용) — 버전 수동 선택 필요",
                f"  - 대상: {plan.mc_version} / Paper",
                f"  - 버전 목록: https://modrinth.com/mod/floodgate/versions?g={plan.mc_version}&l=spigot",
                "  - 첫 실행 후 plugins/floodgate/key.pem 을 viaproxy_bridge/plugins/Geyser/key.pem 으로 복사",
            ]
        else:
            lines += ["■ plugins 폴더에 넣을 파일 (Paper 26.3 direct)"]
            for pin in (GEYSER_SPIGOT_PIN, FLOODGATE_SPIGOT_PIN):
                lines += [
                    f"- {pin['file']}",
                    f"  version: {pin['version']} (build {pin['build']})",
                    f"  url: {pin['url']}",
                    f"  sha256: {pin['sha256']}",
                ]
                if pin.get("note"):
                    lines.append(f"  note: {pin['note']}")
    else:
        lines += ["이 키트는 NeoForge 엔진입니다. jar 는 mods 폴더에 넣으세요(mods/MODS_PINS.txt)."]
    return _pins_txt(lines)


def viaproxy_pins_txt(plan: KitPlan) -> str:
    lines = [
        f"[ViaProxy 브리지 핀 목록 — {plan.engine} {plan.mc_version} — generated by {GENERATOR}]",
        "",
        "■ viaproxy_bridge/ 에 넣을 파일",
        f"- {VIA_PROXY_PIN['file']}",
        f"  url: {VIA_PROXY_PIN['url']}",
        f"  release page: {VIA_PROXY_PIN['release_page']}",
        "  note: ViaProxy 는 독립 실행 프로그램입니다. 서버 mods/plugins 폴더에 넣지 마세요.",
        "- plugins/Geyser-ViaProxy.jar",
        f"  version: {GEYSER_VIAPROXY_PIN['version']} (build {GEYSER_VIAPROXY_PIN['build']})",
        f"  url: {GEYSER_VIAPROXY_PIN['url']}",
        f"  sha256: {GEYSER_VIAPROXY_PIN['sha256']}",
        f"  note: {GEYSER_VIAPROXY_PIN['note']}",
        "",
        "■ 수동 복사",
        "- Floodgate 첫 실행 후 생성되는 key.pem → viaproxy_bridge/plugins/Geyser/key.pem",
        "- key.pem 은 Bedrock 계정이 Java 인증을 우회하게 하는 열쇠입니다. 절대 공유하지 마세요.",
        "",
        f"■ 경로: Bedrock 클라이언트 → Geyser-ViaProxy {plan.bedrock_port} TCP+UDP ({TRANSPORT}) → ViaProxy 127.0.0.1:{plan.viaproxy_port} → 서버 127.0.0.1:{plan.java_port} (target-version {plan.mc_version})",
    ]
    return _pins_txt(lines)


def startup_order_text(plan: KitPlan) -> str:
    header = f"[{'NeoForge' if plan.engine == 'neoforge' else 'Paper'} {plan.mc_version} 크로스플레이 시작 순서 — generated by {GENERATOR}]"
    title = "26.3 직접 연결 (Geyser-NeoForge/Geyser-Spigot)" if not plan.needs_viaproxy else f"ViaProxy 자동 브리지 ({plan.mc_version} < 26.3)"
    lines = [header, f"■ 모드: {title}", ""]
    lines.append("■ 시작 순서")
    lines += plan.startup_order
    lines += ["", "■ 수동으로 남은 작업"]
    lines += [f"- {step}" for step in plan.manual_steps]
    lines += ["", "■ 경고 / 확인"]
    lines += [f"- {w}" for w in plan.warnings]
    lines += [
        "",
        "■ 포트 정리",
        f"- Java: TCP {plan.java_port} (권장 Java {plan.recommended_java}+ · {plan.java_label})",
        f"- Bedrock: TCP {plan.bedrock_port} + UDP {plan.bedrock_port} (NetherNet: TCP 시그널링 + UDP 게임)",
    ]
    if plan.needs_viaproxy:
        lines.append(f"- ViaProxy: 127.0.0.1:{plan.viaproxy_port} (로컬 전용, 외부에 열지 마세요)")
    lines += [
        "",
        "■ EULA",
        "- eula.txt 는 eula=false 로 생성되었습니다. https://aka.ms/MinecraftEULA 확인 후 서버 소유자가 직접 true 로 바꾸세요.",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# 키트 생성
# ---------------------------------------------------------------------------
def generate_kit(
    out_dir: str | os.PathLike[str],
    mc_version: str = TARGET_MC_VERSION,
    engine: str = "neoforge",
    ram_mb: int | None = None,
    dry_run: bool = False,
    java_port: int = JAVA_PORT,
    bedrock_port: int = BEDROCK_PORT,
    viaproxy_port: int = VIAPROXY_PORT,
    profile: str = "auto",
    hardware: hardware_autotune.HardwareInfo | None = None,
) -> dict[str, Any]:
    plan = build_plan(
        mc_version=mc_version,
        engine=engine,
        ram_mb=ram_mb,
        out_dir=str(out_dir),
        java_port=java_port,
        bedrock_port=bedrock_port,
        viaproxy_port=viaproxy_port,
        profile=profile,
        hardware=hardware,
    )
    result = plan.to_dict()
    result["dry_run"] = bool(dry_run)
    result["files_written"] = []
    if dry_run:
        return result

    root = Path(out_dir)
    root.mkdir(parents=True, exist_ok=True)
    base = _server_script_base(plan.engine)
    written: list[str] = []

    def _w(rel: str, text: str, kind: str = "text") -> None:
        p = root / rel
        if kind == "bat":
            write_bat(p, text)
        elif kind == "sh":
            write_sh(p, text)
        else:
            write_text(p, text)
        written.append(rel)

    if plan.engine == "neoforge":
        _w(f"{base}.bat", bat_neoforge(plan), "bat")
        _w(f"{base}.sh", sh_neoforge(plan), "sh")
        _w("user_jvm_args.txt", user_jvm_args_text(plan))
        _w("mods/MODS_PINS.txt", mods_pins_txt(plan))
    else:
        _w(f"{base}.bat", bat_paper(plan), "bat")
        _w(f"{base}.sh", sh_paper(plan), "sh")
        _w("plugins/PLUGINS_PINS.txt", plugins_pins_txt(plan))

    _w("server.properties", server_properties_text(plan))
    _w("eula.txt", eula_text())
    _w("STARTUP_ORDER_KO.txt", startup_order_text(plan))

    if plan.needs_viaproxy:
        _w(
            "viaproxy_bridge/viaproxy.yml",
            viaproxy_yml_text(plan),
        )
        _w("viaproxy_bridge/start_viaproxy.bat", bat_viaproxy(plan), "bat")
        _w("viaproxy_bridge/start_viaproxy.sh", sh_viaproxy(plan), "sh")
        _w(
            "viaproxy_bridge/plugins/Geyser/config.yml",
            geyser_yaml_text(
                plan,
                target_address="127.0.0.1",
                target_port=plan.viaproxy_port,
                comment=f"Geyser-ViaProxy ({plan.mc_version}) plugins/Geyser/config.yml — ViaProxy {plan.viaproxy_port} 경유",
            ),
        )
        _w("viaproxy_bridge/plugins/PLUGINS_PINS.txt", viaproxy_pins_txt(plan))
        _w("viaproxy_bridge/VIAPROXY_PINS.txt", viaproxy_pins_txt(plan))
        if plan.engine == "paper":
            _w("plugins/floodgate/config.yml", floodgate_yaml_text("paper"))
        else:
            _w("config/floodgate/config.yml", floodgate_yaml_text("neoforge"))
    else:
        if plan.engine == "neoforge":
            _w(
                "config/Geyser-NeoForge/config.yml",
                geyser_yaml_text(
                    plan,
                    target_address="auto",
                    target_port=plan.java_port,
                    comment=f"NeoForge {plan.mc_version} config/Geyser-NeoForge/config.yml — 26.3 direct, ViaProxy 불필요",
                ),
            )
            _w("config/floodgate/config.yml", floodgate_yaml_text("neoforge"))
        else:
            _w(
                "plugins/Geyser-Spigot/config.yml",
                geyser_yaml_text(
                    plan,
                    target_address="auto",
                    target_port=plan.java_port,
                    comment=f"Paper {plan.mc_version} plugins/Geyser-Spigot/config.yml — direct",
                ),
            )
            _w("plugins/floodgate/config.yml", floodgate_yaml_text("paper"))

    pins_payload = {
        "generator": GENERATOR,
        "generator_version": GENERATOR_VERSION,
        "target_mc_version": plan.mc_version,
        "engine": plan.engine,
        "pins": plan.pins,
    }
    _w("mods_pins.json" if plan.engine == "neoforge" else "plugins_pins.json", json.dumps(pins_payload, ensure_ascii=False, indent=2))

    plan_payload = plan.to_dict()
    plan_payload["generated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    _w("kit_plan.json", json.dumps(plan_payload, ensure_ascii=False, indent=2))

    result["files_written"] = sorted(written)
    result["missing_from_plan"] = sorted(set(plan.files) - set(written))
    result["unexpected_files"] = sorted(set(written) - set(plan.files))
    return result


def format_plan_human(result: dict[str, Any]) -> str:
    p = result
    lines = [
        f"[{'dry-run' if p.get('dry_run') else '완료'}] {p['engine']} {p['mc_version']} 크로스플레이 키트 — mode={p['mode']}",
        f"  - 권장 Java: Java {p.get('recommended_java', 21)}+ ({p.get('java_label', 'Java 21 이상')})",
        f"  - {p.get('auto_banner', '')}",
        f"  - RAM: {p['ram_mb']} MB / view {p.get('view_distance')} / sim {p.get('simulation_distance')} / max-players {p.get('max_players')}",
        f"  - Java TCP {p['java_port']} / Bedrock {p['bedrock_port']} {p['bedrock_protocols']} (transport {p['transport']})",
        f"  - ViaProxy 브리지: {'생성' if p['needs_viaproxy'] else '생성 안 함'} (대상 폴더: {p['out_dir']})",
        f"  - 파일 {len(p['files'])}개:",
    ]
    lines += [f"      · {f}" for f in p["files"]]
    lines.append("  - 시작 순서:")
    lines += [f"      {s}" for s in p["startup_order"]]
    lines.append("  - 경고:")
    lines += [f"      ! {w}" for w in p["warnings"]]
    lines.append("  - 수동 작업:")
    lines += [f"      * {m}" for m in p["manual_steps"]]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="NeoForge 26.3 + ViaProxy 자동 연결 크로스플레이 키트 생성기",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--mc-version", default=TARGET_MC_VERSION, help="대상 Minecraft/모드팩 버전 (기본 26.3, 1.8.8~26.3+ 임의 버전 예: 1.21.1, 1.20.1, 1.12.2, 1.8.8)")
    parser.add_argument("--engine", choices=list(ENGINES), default="neoforge", help="서버 엔진 (기본 neoforge)")
    parser.add_argument("--ram-mb", type=int, default=None, help="JVM 힙 MB (미지정 시 하드웨어 자동 감지 프로필 사용)")
    parser.add_argument("--profile", default="auto", help="auto(기본) 또는 low|balanced_gaming|dedicated_16g|high|1|2|3|--max-mods")
    parser.add_argument("--out", default="neoforge_kit", help="출력 폴더 (기본 ./neoforge_kit)")
    parser.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 생성 계획만 출력")
    parser.add_argument("--java-port", type=int, default=JAVA_PORT, help=f"Java 포트 (기본 {JAVA_PORT})")
    parser.add_argument("--bedrock-port", type=int, default=BEDROCK_PORT, help=f"Bedrock 포트 (기본 {BEDROCK_PORT})")
    parser.add_argument("--viaproxy-port", type=int, default=VIAPROXY_PORT, help=f"ViaProxy 로컬 포트 (기본 {VIAPROXY_PORT})")
    parser.add_argument("--json", action="store_true", help="기계가 읽는 JSON 형식으로 출력")
    args = parser.parse_args(argv)

    try:
        result = generate_kit(
            out_dir=args.out,
            mc_version=args.mc_version,
            engine=args.engine,
            ram_mb=args.ram_mb,
            dry_run=args.dry_run,
            java_port=args.java_port,
            bedrock_port=args.bedrock_port,
            viaproxy_port=args.viaproxy_port,
            profile=args.profile,
        )
    except ValueError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 2

    if args.dry_run:
        result["files_written"] = []
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(format_plan_human(result))
        if not args.dry_run:
            print(f"\n[OK] {len(result['files_written'])}개 파일을 {args.out} 에 생성했습니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
