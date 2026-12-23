#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""무설정(zero-config) 하드웨어 자동 감지 + RAM 프로필 자동 선택 (stdlib 전용).

  * 총 RAM / 가용 RAM / CPU 코어 수를 감지합니다.
      - Linux  : /proc/meminfo (MemTotal, MemAvailable → 없으면 MemFree+Buffers+Cached)
      - Windows: ctypes GlobalMemoryStatusEx → wmic → powershell 순 폴백
      - 기타    : sysconf / os.sysconf 폴백
      - CPU    : os.cpu_count()
  * 감지 결과로 듀얼 서버(Velocity + NeoForge + Paper) 프로필을 자동 선택합니다.
      - low             : 총 RAM <= 8GB 또는 가용 < 4GB → 라이트 모드 + 단일 서버 폴백 권장
      - balanced_gaming : 12~18GB 급에서 게임/무거운 앱 실행 중(가용 < 총량의 55%) → 512M+4G+2G
      - dedicated_16g   : 12~18GB 급에서 가용 RAM 충분 → 1G+6G+3G
      - high            : 총 RAM >= 24GB → 1G+10G+4G
  * 수동 오버라이드(--profile low|balanced_gaming|dedicated_16g|high|1|2|3)는 선택 사항입니다.
  * 배너 예: "감지: RAM 16GB (가용 11.4GB) · CPU 8코어 → 자동 '16GB 전용' 적용"
"""
from __future__ import annotations

import argparse
import ctypes
import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

PROFILE_ORDER = ("low", "balanced_gaming", "dedicated_16g", "high", "max_mods_8g")
AUTO_KEYS = ("low", "balanced_gaming", "dedicated_16g", "high")
MANUAL_ALIASES = {"1": "dedicated_16g", "2": "balanced_gaming", "3": "max_mods_8g", "--max-mods": "max_mods_8g"}

# 총 RAM 16GB = 16384MB, 8GB = 8192MB, 24GB = 24576MB, 12GB = 12288MB
LOW_TOTAL_MB = 8192
LOW_AVAIL_MB = 4096
MID_MIN_MB = 12288
HIGH_TOTAL_MB = 24576
GAMING_AVAIL_RATIO_PCT = 55  # 가용 < 총량의 55% → 게이밍+서버 모드

AUTO_PROFILES: dict[str, dict[str, Any]] = {
    "low": {
        "key": "low",
        "id": "low",
        "label": "저사양 라이트",
        "label_en": "Low auto-light",
        "velocity": "256M",
        "neoforge": "3G",
        "paper": "1.5G",
        "total": "4.75G",
        "headroom": "3.25G@8GB",
        "velocity_mb": 256,
        "neoforge_mb": 3072,
        "paper_mb": 1536,
        "total_mb": 4864,
        "view_distance": 6,
        "simulation_distance": 4,
        "max_players": 5,
        "mode": "auto",
    },
    "balanced_gaming": {
        "key": "balanced_gaming",
        "id": "balanced_gaming",
        "label": "16GB 게이밍+서버",
        "label_en": "16GB Gaming + Server",
        "velocity": "512M",
        "neoforge": "4G",
        "paper": "2G",
        "total": "6.5G",
        "headroom": "9.5G@16GB",
        "velocity_mb": 512,
        "neoforge_mb": 4096,
        "paper_mb": 2048,
        "total_mb": 6656,
        "view_distance": 8,
        "simulation_distance": 6,
        "max_players": 10,
        "mode": "auto",
    },
    "dedicated_16g": {
        "key": "dedicated_16g",
        "id": "dedicated_16g",
        "label": "16GB 전용",
        "label_en": "16GB Dedicated",
        "velocity": "1G",
        "neoforge": "6G",
        "paper": "3G",
        "total": "10G",
        "headroom": "6G@16GB",
        "velocity_mb": 1024,
        "neoforge_mb": 6144,
        "paper_mb": 3072,
        "total_mb": 10240,
        "view_distance": 10,
        "simulation_distance": 6,
        "max_players": 15,
        "mode": "auto",
    },
    "high": {
        "key": "high",
        "id": "high",
        "label": "고사양 24GB+",
        "label_en": "High 24GB+",
        "velocity": "1G",
        "neoforge": "10G",
        "paper": "4G",
        "total": "15G",
        "headroom": "9G@24GB",
        "velocity_mb": 1024,
        "neoforge_mb": 10240,
        "paper_mb": 4096,
        "total_mb": 15360,
        "view_distance": 12,
        "simulation_distance": 8,
        "max_players": 20,
        "mode": "auto",
    },
    "max_mods_8g": {
        "key": "max_mods_8g",
        "id": "3",
        "label": "16GB 전용 + 8G NeoForge",
        "label_en": "16GB Dedicated + 8G NeoForge",
        "velocity": "1G",
        "neoforge": "8G",
        "paper": "3G",
        "total": "12G",
        "headroom": "4G@16GB",
        "velocity_mb": 1024,
        "neoforge_mb": 8192,
        "paper_mb": 3072,
        "total_mb": 12288,
        "view_distance": 10,
        "simulation_distance": 6,
        "max_players": 15,
        "mode": "manual",
    },
}

LOW_WARNING = (
    "RAM {total} (가용 {avail}) — 듀얼 서버에는 빠듯합니다. "
    "Velocity+NeoForge+Paper 3개를 동시에 띄우지 말고 단일 서버(Paper 또는 NeoForge 하나)로 줄이는 폴백을 권장합니다."
)


# ---------------------------------------------------------------------------
# 하드웨어 감지
# ---------------------------------------------------------------------------
@dataclass
class HardwareInfo:
    total_mb: int
    available_mb: int
    cpu_cores: int = 1
    source: str = "unknown"

    def to_dict(self) -> dict[str, Any]:
        return {
            "total_mb": self.total_mb,
            "available_mb": self.available_mb,
            "total_gb": round(self.total_mb / 1024, 2),
            "available_gb": round(self.available_mb / 1024, 2),
            "cpu_cores": self.cpu_cores,
            "source": self.source,
        }


@dataclass
class ProfileDecision:
    requested: str
    auto: bool
    key: str
    label: str
    label_en: str
    banner: str
    warnings: list[str] = field(default_factory=list)
    hardware: HardwareInfo | None = None
    profile: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "requested": self.requested,
            "auto": self.auto,
            "key": self.key,
            "label": self.label,
            "label_en": self.label_en,
            "banner": self.banner,
            "warnings": list(self.warnings),
            "hardware": self.hardware.to_dict() if self.hardware else None,
            "profile": dict(self.profile),
        }


def parse_meminfo_text(text: str) -> tuple[int, int]:
    """'/proc/meminfo' 형식 텍스트에서 (total_mb, available_mb) 를 계산합니다."""
    values: dict[str, int] = {}
    for line in text.splitlines():
        if ":" not in line:
            continue
        key, rest = line.split(":", 1)
        fields = rest.split()
        if not fields:
            continue
        try:
            values[key.strip()] = int(fields[0])
        except ValueError:
            continue
    total_kb = values.get("MemTotal", 0)
    if "MemAvailable" in values:
        avail_kb = values["MemAvailable"]
    else:
        avail_kb = values.get("MemFree", 0) + values.get("Buffers", 0) + values.get("Cached", 0)
    return max(0, total_kb // 1024), max(0, avail_kb // 1024)


def read_linux_memory(meminfo_path: str = "/proc/meminfo") -> tuple[int, int]:
    with open(meminfo_path, "r", encoding="ascii", errors="ignore") as fh:
        return parse_meminfo_text(fh.read())


def detect_windows_memory() -> tuple[int, int, str]:
    """Windows: ctypes GlobalMemoryStatusEx → wmic → powershell 순 폴백. 실패 시 (0, 0, 'failed')."""
    windll = getattr(ctypes, "windll", None)
    if windll is not None:
        try:
            from ctypes import wintypes

            class MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", wintypes.DWORD),
                    ("dwMemoryLoad", wintypes.DWORD),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
            if windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                total_mb = int(stat.ullTotalPhys // (1024 * 1024))
                avail_mb = int(stat.ullAvailPhys // (1024 * 1024))
                if total_mb > 0:
                    return total_mb, avail_mb, "GlobalMemoryStatusEx"
        except Exception:
            pass
    # wmic 폴백 (구형 Windows)
    try:
        proc = subprocess.run(
            ["wmic", "OS", "get", "TotalVisibleMemorySize,FreePhysicalMemory", "/Value"],
            capture_output=True, text=True, timeout=8,
        )
        total_kb = 0
        avail_kb = 0
        for line in proc.stdout.splitlines():
            line = line.strip()
            if line.lower().startswith("totalvisiblememorysize="):
                total_kb = int(line.split("=", 1)[1].strip() or 0)
            elif line.lower().startswith("freephysicalmemory="):
                avail_kb = int(line.split("=", 1)[1].strip() or 0)
        if total_kb > 0:
            return total_kb // 1024, avail_kb // 1024, "wmic"
    except Exception:
        pass
    # powershell 폴백
    try:
        ps = (
            "$o=Get-CimInstance Win32_OperatingSystem;"
            "Write-Output ('TOTAL='+$o.TotalVisibleMemorySize+';FREE='+$o.FreePhysicalMemory)"
        )
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps],
            capture_output=True, text=True, timeout=10,
        )
        m = re.search(r"TOTAL=(\d+);FREE=(\d+)", proc.stdout)
        if m:
            return int(m.group(1)) // 1024, int(m.group(2)) // 1024, "powershell"
    except Exception:
        pass
    return 0, 0, "failed"


def _detect_posix_sysconf() -> tuple[int, int]:
    try:
        page = os.sysconf("SC_PAGE_SIZE")
        pages = os.sysconf("SC_PHYS_PAGES")
        if page > 0 and pages > 0:
            total_mb = (page * pages) // (1024 * 1024)
            # 가용량은 알 수 없으므로 보수적으로 총량의 60% 로 가정
            return total_mb, int(total_mb * 0.6)
    except (ValueError, OSError, AttributeError):
        pass
    return 0, 0


def detect_hardware(meminfo_path: str | None = None) -> HardwareInfo:
    cpu = os.cpu_count() or 1
    if meminfo_path:
        try:
            total_mb, avail_mb = read_linux_memory(meminfo_path)
            if total_mb > 0:
                return HardwareInfo(total_mb, avail_mb, cpu, f"meminfo:{meminfo_path}")
        except OSError:
            pass
    if sys.platform.startswith("win"):
        total_mb, avail_mb, src = detect_windows_memory()
        if total_mb > 0:
            return HardwareInfo(total_mb, avail_mb, cpu, src)
    if sys.platform.startswith("linux") and os.path.exists("/proc/meminfo"):
        try:
            total_mb, avail_mb = read_linux_memory("/proc/meminfo")
            if total_mb > 0:
                return HardwareInfo(total_mb, avail_mb, cpu, "/proc/meminfo")
        except OSError:
            pass
    total_mb, avail_mb = _detect_posix_sysconf()
    return HardwareInfo(total_mb, avail_mb, cpu, "sysconf" if total_mb else "unknown")


# ---------------------------------------------------------------------------
# 프로필 자동 선택
# ---------------------------------------------------------------------------
def format_total_gb(total_mb: int) -> str:
    if total_mb <= 0:
        return "알 수 없음"
    if total_mb % 1024 == 0:
        return f"{total_mb // 1024}GB"
    return f"{total_mb / 1024:.1f}GB"


def format_avail_gb(available_mb: int) -> str:
    if available_mb <= 0:
        return "0.0GB"
    return f"{available_mb / 1024:.1f}GB"


def resolve_requested_profile(requested: str | None) -> str | None:
    """''/'auto'/None → None(자동). 별칭 1/2/3/--max-mods → 프로필 키. 잘못된 값은 ValueError."""
    raw = str(requested or "").strip()
    if not raw or raw.lower() in ("auto", "none", "0"):
        return None
    low = raw.lower()
    if low in MANUAL_ALIASES:
        return MANUAL_ALIASES[low]
    if low in AUTO_PROFILES:
        return low
    raise ValueError(
        f"알 수 없는 프로필입니다: {requested!r} — 사용 가능: auto, {', '.join(PROFILE_ORDER)}, 1, 2, 3, --max-mods"
    )


def select_profile(
    total_mb: int,
    available_mb: int,
    cpu_cores: int | None = None,
    requested: str | None = "auto",
) -> ProfileDecision:
    cpu = int(cpu_cores) if cpu_cores else (os.cpu_count() or 1)
    hw = HardwareInfo(total_mb=int(total_mb), available_mb=int(available_mb), cpu_cores=cpu, source="select_profile")
    key = resolve_requested_profile(requested)
    auto = key is None
    if auto:
        if total_mb <= LOW_TOTAL_MB or available_mb < LOW_AVAIL_MB:
            key = "low"
        elif total_mb >= HIGH_TOTAL_MB:
            key = "high"
        elif total_mb < MID_MIN_MB:
            key = "low"
        elif available_mb * 100 < total_mb * GAMING_AVAIL_RATIO_PCT:
            key = "balanced_gaming"
        else:
            key = "dedicated_16g"
    profile = dict(AUTO_PROFILES[key])
    label = profile["label"]
    total_txt = format_total_gb(total_mb)
    avail_txt = format_avail_gb(available_mb)
    mode_txt = "자동" if auto else "수동"
    banner = f"감지: RAM {total_txt} (가용 {avail_txt}) · CPU {cpu}코어 → {mode_txt} '{label}' 적용"
    warnings: list[str] = []
    if key == "low":
        warnings.append(LOW_WARNING.format(total=total_txt, avail=avail_txt))
    return ProfileDecision(
        requested=str(requested if requested is not None else "auto"),
        auto=auto,
        key=key,
        label=label,
        label_en=profile["label_en"],
        banner=banner,
        warnings=warnings,
        hardware=hw,
        profile=profile,
    )


def decide_from_hardware(hardware: HardwareInfo, requested: str | None = "auto") -> ProfileDecision:
    return select_profile(hardware.total_mb, hardware.available_mb, hardware.cpu_cores, requested)


# ---------------------------------------------------------------------------
# 키트 폴더에 자동 프로필 적용 (선택: start 스크립트의 PS/bash 헬퍼와 동일 규칙)
# ---------------------------------------------------------------------------
def _update_properties(path: Path, updates: dict[str, str]) -> None:
    if not path.is_file():
        return
    lines = path.read_text(encoding="utf-8").splitlines()
    seen: set[str] = set()
    out: list[str] = []
    for line in lines:
        key = line.split("=", 1)[0].strip() if "=" in line and not line.lstrip().startswith("#") else ""
        if key in updates:
            out.append(f"{key}={updates[key]}")
            seen.add(key)
        else:
            out.append(line)
    for key, value in updates.items():
        if key not in seen:
            out.append(f"{key}={value}")
    path.write_text("\n".join(out) + "\n", encoding="utf-8")


def apply_decision_to_velocity_root(root: str | os.PathLike[str], decision: ProfileDecision) -> list[str]:
    root_path = Path(root)
    p = decision.profile
    logs = root_path / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    written: list[str] = []

    banner_lines = [decision.banner] + [f"경고: {w}" for w in decision.warnings]
    (logs / "profile_banner.txt").write_text("\n".join(banner_lines) + "\n", encoding="utf-8")
    written.append("logs/profile_banner.txt")

    env_map = {
        "PROFILE_ID": decision.key,
        "PROFILE_LABEL_EN": decision.label_en,
        "RAM_VELOCITY": p["velocity"],
        "RAM_NEOFORGE": p["neoforge"],
        "RAM_PAPER": p["paper"],
        "RAM_TOTAL": p["total"],
        "VIEW_DISTANCE": str(p["view_distance"]),
        "SIMULATION_DISTANCE": str(p["simulation_distance"]),
        "MAX_PLAYERS": str(p["max_players"]),
        "VELOCITY_MB": str(p["velocity_mb"]),
        "NEOFORGE_MB": str(p["neoforge_mb"]),
        "PAPER_MB": str(p["paper_mb"]),
    }
    sh_lines = ["#!/usr/bin/env bash", "# auto-generated by hardware_autotune.py"]
    bat_lines = ["@echo off", "chcp 65001 >nul", "setlocal EnableExtensions", "rem auto-generated by hardware_autotune.py"]
    env_lines = []
    for k, v in env_map.items():
        sh_lines.append(f"export {k}=\"{v}\"")
        bat_lines.append(f'set "{k}={v}"')
        env_lines.append(f"{k}={v}")
    bat_lines.append("endlocal")
    (logs / "profile.sh").write_text("\n".join(sh_lines) + "\n", encoding="utf-8")
    os.chmod(logs / "profile.sh", 0o755)
    (logs / "profile.env").write_bytes(("\r\n".join(env_lines) + "\r\n").encode("ascii"))
    (logs / "profile.bat").write_bytes(("\r\n".join(bat_lines) + "\r\n").encode("ascii"))
    written += ["logs/profile.sh", "logs/profile.env", "logs/profile.bat"]

    (logs / "profile_last.txt").write_text(
        "\n".join(
            [
                f"profile_id={decision.key}",
                f"profile_label={decision.label}",
                f"auto={'true' if decision.auto else 'false'}",
                f"velocity={p['velocity']}",
                f"neoforge={p['neoforge']}",
                f"paper={p['paper']}",
                f"view_distance={p['view_distance']}",
                f"simulation_distance={p['simulation_distance']}",
                f"max_players={p['max_players']}",
                f"hardware_total_mb={decision.hardware.total_mb if decision.hardware else 0}",
                f"hardware_available_mb={decision.hardware.available_mb if decision.hardware else 0}",
                f"hardware_cpu_cores={decision.hardware.cpu_cores if decision.hardware else 0}",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    written.append("logs/profile_last.txt")

    jvm = root_path / "mods_backend" / "user_jvm_args.txt"
    if jvm.parent.exists():
        jvm.write_text(
            "\n".join(
                [
                    "# Velocity dual-server NeoForge heap - generated by hardware_autotune.py",
                    "-Xms512M",
                    f"-Xmx{p['neoforge_mb']}M",
                ]
            )
            + "\n",
            encoding="utf-8",
        )
        written.append("mods_backend/user_jvm_args.txt")

    updates = {
        "view-distance": str(p["view_distance"]),
        "simulation-distance": str(p["simulation_distance"]),
        "max-players": str(p["max_players"]),
    }
    for rel in ("lobby_backend/server.properties", "mods_backend/server.properties"):
        sp = root_path / rel
        if sp.is_file():
            _update_properties(sp, updates)
            written.append(rel)
    return written


def decide_for_velocity_root(root: str | os.PathLike[str], requested: str | None = "auto", hardware: HardwareInfo | None = None) -> ProfileDecision:
    hw = hardware or detect_hardware()
    return decide_from_hardware(hw, requested)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="하드웨어 자동 감지 + RAM 프로필 자동 선택 (stdlib 전용)")
    parser.add_argument("--profile", default="auto", help="auto(기본) 또는 low|balanced_gaming|dedicated_16g|high|1|2|3|--max-mods")
    parser.add_argument("--meminfo", default=None, help="테스트용 /proc/meminfo 경로")
    parser.add_argument("--banner", action="store_true", help="배너 한 줄만 출력")
    parser.add_argument("--json", action="store_true", help="JSON 으로 출력")
    parser.add_argument("--format", choices=("json", "env", "banner"), default=None, help="출력 형식")
    parser.add_argument("--apply", default=None, metavar="VELOCITY_ROOT", help="velocity_dual_server 폴더에 자동 프로필 적용")
    args = parser.parse_args(argv)

    try:
        hw = detect_hardware(args.meminfo)
        decision = decide_from_hardware(hw, args.profile)
    except ValueError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 2

    if args.apply:
        written = apply_decision_to_velocity_root(args.apply, decision)
        if not args.banner:
            print(f"[OK] {len(written)}개 파일에 프로필 '{decision.key}' 적용: {args.apply}")

    fmt = args.format or ("banner" if args.banner else "json")
    if fmt == "banner":
        print(decision.banner)
        for w in decision.warnings:
            print(f"경고: {w}")
        return 0
    if fmt == "env":
        p = decision.profile
        print(f"PROFILE_ID={decision.key}")
        print(f"RAM_VELOCITY={p['velocity']}")
        print(f"RAM_NEOFORGE={p['neoforge']}")
        print(f"RAM_PAPER={p['paper']}")
        print(f"VIEW_DISTANCE={p['view_distance']}")
        print(f"SIMULATION_DISTANCE={p['simulation_distance']}")
        print(f"MAX_PLAYERS={p['max_players']}")
        print(f"BANNER={decision.banner}")
        return 0
    print(json.dumps(decision.to_dict(), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
