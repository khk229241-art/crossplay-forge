#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CrossPlay 서버 '안전 자동 업데이터' (Python 3.8+ 표준 라이브러리 전용).

기존 로컬 CrossPlay 서버 폴더를 GitHub Release v12.5 의
PaperMC_PC_AllInOne_v12.5.zip 으로 안전하게 갱신한다.

안전 원칙
  1) SHA-256 검증을 통과하기 전에는 어떤 파일도 건드리지 않는다.
  2) 보호 경로(world, world_nether, world_the_end, plugins, logs, backups,
     server.properties, ops.json, whitelist.json, banned-players.json,
     banned-ips.json, usercache.json, eula.txt, *.env, *.key, config.local.*)
     는 절대 덮어쓰거나 지우지 않는다. plugins/Geyser-Spigot/config.yml 은
     transport: nethernet 여부만 읽기 전용으로 점검한다.
  3) 허용 목록(최상위 *.bat/*.ps1/*.sh/*.txt/*.html, 최상위 기능 .py 7종,
     Modelfile.crossplay, tools/*, oracle_cloud/*, velocity_dual_server/*의 스크립트·문서·템플릿)의
     평범한 파일만 갱신한다. velocity_dual_server/forwarding.secret · velocity.toml ·
     server.properties · eula.txt · proxy/plugins/*/config.yml · user_jvm_args.txt 같은
     사용자 설정/비밀값은 보호한다.
  4) 경로 순회(../), 절대 경로, 심볼릭 링크 항목, ZIP 폭탄(과도한 크기·압축률)은
     아카이브 전체를 거부한다.
  5) 적용 전 backups/update_YYYYMMDD_HHMMSS/ 에 교체 대상 원본을 백업하고,
     --rollback 으로 바이트 단위 복원한다.

종료 코드
  0 성공(미리보기·최신·적용·롤백 포함)   1 사용법 오류
  2 SHA-256 불일치                       3 안전 검사 거부(경로 순회·심링크·ZIP 폭탄 등)
  4 파일 입출력/적용 오류                5 네트워크·릴리스 API 오류
  6 롤백 오류
"""
from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple

TOOL_VERSION = "1.0.0"
USER_AGENT = "crossplay-safe-updater/1.0 (+https://github.com/khk229241-art/crossplay-forge)"

DEFAULT_REPO = "khk229241-art/crossplay-forge"
# 기본은 'latest' — GitHub 의 최신 Release 를 자동으로 찾아가므로 앞으로의 v12.6+ 업데이트도
# 서버 팩을 다시 받지 않고 이어서 받을 수 있습니다. 특정 태그는 --tag v12.5 로 고정할 수 있습니다.
DEFAULT_TAG = "latest"
DEFAULT_ASSET = "PaperMC_PC_AllInOne_v12.5.zip"
DEFAULT_API_BASE = "https://api.github.com"

STAMP_FILE = ".crossplay_pack_sha256"

# 보호 경로 / 이름 규칙
PROTECTED_DIRS = frozenset({"world", "world_nether", "world_the_end", "plugins", "logs", "backups"})
PROTECTED_FILES = frozenset({
    "server.properties",
    "ops.json",
    "whitelist.json",
    "banned-players.json",
    "banned-ips.json",
    "usercache.json",
    "eula.txt",
})

# 안전 갱신 허용 목록
# - 최상위: 스크립트·설명서 확장자 + 기능에 쓰이는 .py 7종 + 로컬 AI 프리셋 Modelfile
# - tools/ · oracle_cloud/: 서버 보조 스크립트 (보호 경로·비밀 파일은 is_protected_path 가 먼저 차단)
# - velocity_dual_server/: 스크립트·tools/*.py·VELOCITY_* 문서/메타·*.template 만
#   (forwarding.secret · velocity.toml · server.properties · eula.txt · plugins config · user_jvm_args.txt 는 보호)
ALLOWED_TOP_EXTS = frozenset({".bat", ".ps1", ".sh", ".txt", ".html"})
ALLOWED_TOP_PY_FILES = frozenset({
    "viewer.py",
    "mobile_bridge.py",
    "error_advisor.py",
    "mod_converter.py",
    "resource_pack_converter.py",
    "bluetooth_bridge.py",
    "command_assistant.py",
})
ALLOWED_TOP_NAMES = frozenset({"modelfile.crossplay"})
ALLOWED_TOOLS_EXTS = frozenset({".py", ".bat", ".ps1", ".sh", ".txt", ".html"})
ALLOWED_ORACLE_CLOUD_EXTS = frozenset({".py", ".bat", ".ps1", ".sh", ".txt", ".html"})
PROTECTED_VELOCITY_NAMES = frozenset({"forwarding.secret", "velocity.toml", "user_jvm_args.txt"})

# 아카이브 안전 한도 (ZIP 폭탄 차단)
MAX_ENTRIES = 4000
MAX_TOTAL_UNCOMPRESSED = 64 * 1024 * 1024
MAX_SINGLE_UNCOMPRESSED = 16 * 1024 * 1024
MAX_COMPRESSION_RATIO = 200
MAX_DOWNLOAD_BYTES = 128 * 1024 * 1024
MAX_API_BYTES = 2 * 1024 * 1024

EXIT_OK = 0
EXIT_USAGE = 1
EXIT_HASH_MISMATCH = 2
EXIT_UNSAFE = 3
EXIT_IO = 4
EXIT_NETWORK = 5
EXIT_ROLLBACK = 6


class UpdaterError(Exception):
    """일반 입출력/적용 오류."""
    exit_code = EXIT_IO


class UnsafeArchiveError(UpdaterError):
    """안전 검사 거부(경로 순회·심링크·ZIP 폭탄 등)."""
    exit_code = EXIT_UNSAFE


class HashMismatchError(UpdaterError):
    """SHA-256 불일치."""
    exit_code = EXIT_HASH_MISMATCH


class NetworkError(UpdaterError):
    """릴리스 API·다운로드 오류."""
    exit_code = EXIT_NETWORK


class RollbackError(UpdaterError):
    """롤백 오류."""
    exit_code = EXIT_ROLLBACK


@dataclass
class ReleaseAssetInfo:
    name: str
    download_url: str
    sha256: Optional[str]
    size: Optional[int]


@dataclass
class PlannedEntry:
    relpath: str
    info: zipfile.ZipInfo
    data: bytes
    sha256_new: str
    existed: bool
    sha256_before: Optional[str]
    changed: bool


# ---------------------------------------------------------------------------
# 공통 유틸
# ---------------------------------------------------------------------------

def _configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError, OSError):
            pass


def say(message: str = "") -> None:
    print(message)


def _now_local() -> _dt.datetime:
    return _dt.datetime.now()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fp:
        for chunk in iter(lambda: fp.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalize_sha(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    text = str(raw).strip().lower()
    if text.startswith("sha256:"):
        text = text[len("sha256:"):].strip()
    if re.fullmatch(r"[0-9a-f]{64}", text):
        return text
    return None


def stamp_path(server_dir: Path) -> Path:
    return server_dir / STAMP_FILE


def read_stamp(server_dir: Path) -> Optional[str]:
    path = stamp_path(server_dir)
    if path.is_symlink() or not path.is_file():
        return None
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    match = re.search(r"[0-9a-fA-F]{64}", text)
    return match.group(0).lower() if match else None


def atomic_write_bytes(dest: Path, data: bytes, mode: Optional[int] = None) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".cp-update-", suffix=".tmp", dir=str(dest.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fp:
            fp.write(data)
            fp.flush()
            os.fsync(fp.fileno())
        if mode is not None:
            os.chmod(tmp_path, mode)
        os.replace(tmp_path, dest)
    except BaseException:
        try:
            tmp_path.unlink()
        except OSError:
            pass
        raise


def write_stamp(server_dir: Path, hexval: str) -> None:
    path = stamp_path(server_dir)
    if path.is_symlink():
        raise UnsafeArchiveError(f"{STAMP_FILE} 이(가) 심볼릭 링크여서 쓰지 않았습니다.")
    if path.exists() and path.is_dir():
        raise UpdaterError(f"{STAMP_FILE} 이(가) 폴더여서 쓰지 못했습니다.")
    atomic_write_bytes(path, (hexval + "\n").encode("ascii"))


def ensure_real_subdir(server_dir: Path, name: str) -> Path:
    target = server_dir / name
    if target.is_symlink():
        raise UnsafeArchiveError(f"'{name}' 폴더가 심볼릭 링크여서 안전하게 쓰지 않았습니다.")
    if target.exists() and not target.is_dir():
        raise UpdaterError(f"'{name}' 이(가) 폴더가 아닙니다.")
    target.mkdir(parents=True, exist_ok=True)
    if target.resolve().parent != server_dir.resolve():
        raise UnsafeArchiveError(f"'{name}' 폴더가 서버 폴더 밖을 가리킵니다.")
    return target


def check_destination_safe(server_dir: Path, relpath: str) -> Path:
    """대상 경로에 심볼릭 링크가 없고 서버 폴더 안쪽인지 확인한다."""
    cur = server_dir
    for part in relpath.split("/"):
        cur = cur / part
        if cur.is_symlink():
            raise UnsafeArchiveError(f"대상 경로에 심볼릭 링크가 있습니다: {relpath}")
    root_res = server_dir.resolve()
    dest_res = cur.resolve()
    try:
        dest_res.relative_to(root_res)
    except ValueError:
        raise UnsafeArchiveError(f"대상이 서버 폴더 밖을 가리킵니다: {relpath}")
    return cur


# ---------------------------------------------------------------------------
# 경로 분류: 보호 / 허용 목록
# ---------------------------------------------------------------------------

def is_protected_path(relpath: str) -> bool:
    parts = [p.lower() for p in relpath.split("/")]
    if not parts:
        return True
    first = parts[0]
    base = parts[-1]
    if first in PROTECTED_DIRS:
        return True
    if base in PROTECTED_FILES:
        return True
    if any(part.endswith(".env") for part in parts):
        return True
    if any(part.endswith(".key") for part in parts):
        return True
    if any(part.startswith("config.local.") for part in parts):
        return True
    if first == STAMP_FILE.lower():
        return True
    if base in PROTECTED_VELOCITY_NAMES:
        return True
    if first == "velocity_dual_server":
        # 로그·플러그인 설정은 사용자 영역이다 (proxy/plugins/*/config.yml 등)
        if "logs" in parts[1:-1]:
            return True
        if len(parts) >= 4 and parts[1] == "proxy" and parts[2] == "plugins" and base in ("config.yml", "config.yaml"):
            return True
        # kit 메타(VELOCITY_*.json) 외의 JSON 은 사용자 설정으로 간주해 보호
        if base.endswith(".json") and not base.startswith("velocity_"):
            return True
    return False


def _is_velocity_allowlisted(parts: List[str]) -> bool:
    """velocity_dual_server/ 하위 허용 범위: 스크립트·tools/*·VELOCITY_*·README·*.template."""
    base = parts[-1].lower()
    ext = os.path.splitext(base)[1]
    sub = [p.lower() for p in parts[1:-1]]
    if len(parts) == 4 and parts[1].lower() == "proxy" and parts[2].lower() == "plugins" and base == "plugins_pins.txt":
        return True
    if "logs" in sub or "plugins" in sub:
        return False
    if len(parts) == 2:
        if base in ("start_velocity_all.bat", "start_velocity_all.sh"):
            return True
        if base.startswith("velocity_") and ext in (".txt", ".json"):
            return True
        if base.startswith("readme") and ext == ".txt":
            return True
        return False
    if len(parts) == 3 and parts[1].lower() == "tools":
        return ext in (".py", ".sh", ".bat", ".ps1", ".txt")
    if ext == ".template" and "config" in sub:
        return True
    if len(parts) == 3 and base.startswith("velocity_") and ext in (".txt", ".json"):
        return True
    if len(parts) == 3 and base.startswith("readme") and ext == ".txt":
        return True
    return False


def is_allowlisted(relpath: str) -> bool:
    """허용 목록: 최상위 스크립트·설명서·기능 .py 7종·Modelfile.crossplay, tools/*, oracle_cloud/*, velocity_dual_server/*."""
    parts = relpath.split("/")
    if any(part.startswith(".") for part in parts):
        return False
    base = parts[-1].lower()
    ext = os.path.splitext(base)[1]
    if len(parts) == 1:
        if base in ALLOWED_TOP_PY_FILES or base in ALLOWED_TOP_NAMES:
            return True
        return ext in ALLOWED_TOP_EXTS
    if len(parts) == 2 and parts[0].lower() == "tools":
        return ext in ALLOWED_TOOLS_EXTS
    if len(parts) == 2 and parts[0].lower() == "oracle_cloud":
        return ext in ALLOWED_ORACLE_CLOUD_EXTS
    if parts[0].lower() == "velocity_dual_server":
        return _is_velocity_allowlisted(parts)
    return False


# ---------------------------------------------------------------------------
# 아카이브 안전 검사
# ---------------------------------------------------------------------------

def normalize_entry_name(raw: str) -> str:
    """아카이브 항목 이름을 정규화하고 위험한 이름이면 거부한다."""
    if "\x00" in raw:
        raise UnsafeArchiveError("아카이브 항목 이름에 NUL 문자가 있습니다.")
    name = raw.replace("\\", "/")
    if name.startswith("/") or re.match(r"^[A-Za-z]:", name):
        raise UnsafeArchiveError(f"절대 경로 항목이 있습니다: {raw!r}")
    parts = name.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise UnsafeArchiveError(f"경로 순회(../) 또는 비정상 경로 항목이 있습니다: {raw!r}")
    return "/".join(parts)


def validate_archive(zf: zipfile.ZipFile) -> List[Tuple[str, zipfile.ZipInfo]]:
    """아카이브의 모든 항목을 쓰기 전에 검사한다. 하나라도 위험하면 전체 거부."""
    infos = zf.infolist()
    if len(infos) > MAX_ENTRIES:
        raise UnsafeArchiveError(f"아카이브 항목 수가 너무 많습니다: {len(infos)}개 (한도 {MAX_ENTRIES})")
    seen = set()
    files: List[Tuple[str, zipfile.ZipInfo]] = []
    total = 0
    for info in infos:
        raw = info.filename
        if raw.endswith("/"):
            normalize_entry_name(raw.rstrip("/"))
            continue
        if info.flag_bits & 0x1:
            raise UnsafeArchiveError(f"암호화된 아카이브 항목이 있습니다: {raw!r}")
        ftype = (info.external_attr >> 16) & 0o170000
        if ftype == stat.S_IFLNK:
            raise UnsafeArchiveError(f"심볼릭 링크 항목이 있습니다: {raw!r}")
        if ftype not in (0, stat.S_IFREG):
            raise UnsafeArchiveError(f"허용되지 않는 파일 형식 항목이 있습니다: {raw!r}")
        rel = normalize_entry_name(raw)
        key = rel.lower()
        if key in seen:
            raise UnsafeArchiveError(f"중복된 아카이브 항목이 있습니다: {rel!r}")
        seen.add(key)
        size = info.file_size
        if size < 0 or size > MAX_SINGLE_UNCOMPRESSED:
            raise UnsafeArchiveError(
                f"항목 크기가 안전 한도를 넘습니다(ZIP bomb 의심): {rel!r} ({size} bytes)"
            )
        total += size
        if total > MAX_TOTAL_UNCOMPRESSED:
            raise UnsafeArchiveError("압축 해제 총 크기가 안전 한도를 넘습니다(ZIP bomb 의심).")
        if size > 1024 * 1024 and info.compress_size > 0 and (size / info.compress_size) > MAX_COMPRESSION_RATIO:
            raise UnsafeArchiveError(
                f"압축률이 비정상적으로 높습니다(ZIP bomb 의심): {rel!r} "
                f"({size} / {info.compress_size} = {size / info.compress_size:.0f}x)"
            )
        files.append((rel, info))
    return files


def read_entry_checked(zf: zipfile.ZipFile, rel: str, info: zipfile.ZipInfo) -> bytes:
    if info.file_size > MAX_SINGLE_UNCOMPRESSED:
        raise UnsafeArchiveError(f"항목 크기가 안전 한도를 넘습니다: {rel!r}")
    try:
        with zf.open(info) as fp:
            data = fp.read(MAX_SINGLE_UNCOMPRESSED + 1)
    except (zipfile.BadZipFile, RuntimeError, OSError) as exc:
        raise UnsafeArchiveError(f"아카이브 항목을 읽지 못했습니다({rel}): {exc}") from exc
    if len(data) > MAX_SINGLE_UNCOMPRESSED:
        raise UnsafeArchiveError(f"항목이 안전 한도보다 큽니다: {rel!r}")
    if len(data) != info.file_size:
        raise UnsafeArchiveError(f"항목 크기가 헤더와 다릅니다: {rel!r}")
    return data


def analyze_archive(
    zip_path: Path, server_dir: Path
) -> Tuple[List[PlannedEntry], List[str], List[str]]:
    """아카이브를 검증하고 (허용 목록 계획, 보호로 건너뛴 항목, 그 외 건너뛴 항목)을 돌려준다."""
    try:
        zf = zipfile.ZipFile(zip_path, "r")
    except (zipfile.BadZipFile, OSError) as exc:
        raise UnsafeArchiveError(f"ZIP 파일을 열 수 없습니다: {exc}") from exc
    with zf:
        validated = validate_archive(zf)
        planned: List[PlannedEntry] = []
        skipped_protected: List[str] = []
        skipped_other: List[str] = []
        for rel, info in validated:
            if is_protected_path(rel):
                skipped_protected.append(rel)
                continue
            if not is_allowlisted(rel):
                skipped_other.append(rel)
                continue
            dest = check_destination_safe(server_dir, rel)
            data = read_entry_checked(zf, rel, info)
            new_sha = sha256_bytes(data)
            existed = dest.is_file()
            if dest.exists() and not dest.is_file():
                raise UpdaterError(f"대상 경로가 파일이 아닙니다: {rel}")
            if existed:
                old_sha: Optional[str] = sha256_file(dest)
            else:
                old_sha = None
            changed = (not existed) or old_sha != new_sha
            planned.append(
                PlannedEntry(
                    relpath=rel,
                    info=info,
                    data=data,
                    sha256_new=new_sha,
                    existed=existed,
                    sha256_before=old_sha,
                    changed=changed,
                )
            )
        return planned, skipped_protected, skipped_other


# ---------------------------------------------------------------------------
# Geyser 읽기 전용 점검 (절대 수정하지 않음)
# ---------------------------------------------------------------------------

def check_geyser_transport(server_dir: Path) -> Tuple[str, str]:
    """returns (kind, message), kind in {'ok','warn','info'}."""
    path = server_dir / "plugins" / "Geyser-Spigot" / "config.yml"
    if path.is_symlink():
        return ("warn", "plugins/Geyser-Spigot/config.yml 이 심볼릭 링크여서 읽지 않았습니다 (파일 그대로).")
    if not path.is_file():
        return ("info", "Geyser 설정(plugins/Geyser-Spigot/config.yml)이 아직 없습니다 — 서버를 한 번 실행하면 생성됩니다 (건드리지 않음).")
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return ("warn", f"Geyser 설정을 읽지 못했습니다: {exc} (파일 그대로).")
    values: List[str] = []
    for line in text.splitlines():
        body = line.split("#", 1)[0]
        match = re.match(r"^\s*transport\s*:\s*(\S+)\s*$", body)
        if match:
            values.append(match.group(1).strip("'\""))
    if any(v.lower() == "nethernet" for v in values):
        return ("ok", "Geyser transport: nethernet 확인됨 (읽기 전용 · 파일 건드리지 않음).")
    if values:
        joined = ", ".join(values)
        return (
            "warn",
            f"Geyser transport 값이 nethernet 이 아닙니다({joined}) — Bedrock 26.60+ 에서는 nethernet 이 필요합니다. "
            "읽기만 했고 파일은 그대로 두었습니다.",
        )
    return ("warn", "Geyser config.yml 에서 transport 항목을 찾지 못했습니다. 읽기만 했고 파일은 그대로 두었습니다.")


def print_geyser_notice(kind: str, message: str) -> None:
    prefix = {"ok": "[확인] ", "warn": "[주의] ", "info": "[안내] "}.get(kind, "[안내] ")
    say(prefix + message)


# ---------------------------------------------------------------------------
# GitHub Release API / 다운로드
# ---------------------------------------------------------------------------

def _open_url(url: str, timeout: float, accept: Optional[str] = None):
    headers = {"User-Agent": USER_AGENT}
    if accept:
        headers["Accept"] = accept
    req = urllib.request.Request(url, headers=headers)
    try:
        return urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as exc:
        raise NetworkError(f"HTTP {exc.code}: {url}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise NetworkError(f"네트워크 오류: {exc}") from exc


def _download_small_text(url: str, timeout: float) -> str:
    try:
        with _open_url(url, timeout) as resp:
            raw = resp.read(MAX_API_BYTES)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise NetworkError(f"다운로드 오류: {exc}") from exc
    return raw.decode("utf-8", errors="replace")


def fetch_release_asset(repo: str, tag: str, asset_name: str, api_base: str, timeout: float) -> ReleaseAssetInfo:
    if str(tag).strip().lower() == "latest":
        url = f"{api_base.rstrip('/')}/repos/{repo}/releases/latest"
    else:
        url = f"{api_base.rstrip('/')}/repos/{repo}/releases/tags/{urllib.parse.quote(tag, safe='')}"
    try:
        with _open_url(url, timeout, accept="application/vnd.github+json") as resp:
            raw = resp.read(MAX_API_BYTES + 1)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise NetworkError(f"릴리스 API 응답을 읽지 못했습니다: {exc}") from exc
    if len(raw) > MAX_API_BYTES:
        raise NetworkError("릴리스 API 응답이 너무 큽니다.")
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise NetworkError(f"릴리스 API 응답을 해석하지 못했습니다: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("assets"), list):
        raise NetworkError("릴리스 API 응답에 assets 목록이 없습니다.")
    assets = [a for a in data["assets"] if isinstance(a, dict)]

    chosen = None
    for asset in assets:
        if asset.get("name") == asset_name:
            chosen = asset
            break
    if chosen is None:
        for asset in assets:
            name = str(asset.get("name", ""))
            if name.lower().endswith(".zip") and "allinone" in name.lower():
                chosen = asset
                break
    if chosen is None:
        raise NetworkError(f"릴리스 {tag} 에서 자산 '{asset_name}' 을(를) 찾지 못했습니다.")

    download_url = chosen.get("browser_download_url")
    if not isinstance(download_url, str) or not download_url.startswith(("http://", "https://")):
        raise NetworkError("자산의 다운로드 URL이 올바르지 않습니다.")
    name = str(chosen.get("name", asset_name))
    sha = normalize_sha(chosen.get("digest"))

    if sha is None:
        # digest 필드가 없는 오래된 응답: 같은 이름 + .sha256 보조 파일이 있으면 사용
        for suffix in (".sha256", ".sha256.txt"):
            sidecar = next((a for a in assets if a.get("name") == name + suffix), None)
            if sidecar is None:
                continue
            side_url = sidecar.get("browser_download_url")
            if not isinstance(side_url, str) or not side_url.startswith(("http://", "https://")):
                continue
            text = _download_small_text(side_url, timeout)
            match = re.search(r"[0-9a-fA-F]{64}", text)
            if match:
                sha = match.group(0).lower()
                break

    size = chosen.get("size")
    size_val = size if isinstance(size, int) else None
    return ReleaseAssetInfo(name=name, download_url=download_url, sha256=sha, size=size_val)


def download_to_temp(url: str, timeout: float) -> Tuple[Path, str, int]:
    fd, tmp_name = tempfile.mkstemp(prefix="cp-update-", suffix=".zip")
    os.close(fd)
    path = Path(tmp_name)
    digest = hashlib.sha256()
    total = 0
    try:
        with _open_url(url, timeout) as resp, open(path, "wb") as fp:
            while True:
                try:
                    chunk = resp.read(64 * 1024)
                except (urllib.error.URLError, TimeoutError, OSError) as exc:
                    raise NetworkError(f"다운로드 도중 오류: {exc}") from exc
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_DOWNLOAD_BYTES:
                    raise NetworkError("다운로드 크기가 안전 한도(128MB)를 넘었습니다.")
                digest.update(chunk)
                fp.write(chunk)
        if total == 0:
            raise NetworkError("다운로드한 파일이 비어 있습니다.")
    except BaseException:
        try:
            path.unlink()
        except OSError:
            pass
        raise
    return path, digest.hexdigest(), total


# ---------------------------------------------------------------------------
# 미리보기 / 적용
# ---------------------------------------------------------------------------

def desired_mode_for_new_file(relpath: str, info: zipfile.ZipInfo) -> int:
    """새로 추가되는 파일의 권한: ZIP external_attr 의 0755/0644 우선, 없으면 .sh=0755 / 그 외=0644."""
    try:
        raw_mode = (info.external_attr >> 16) & 0o777
        file_type = (info.external_attr >> 16) & 0o170000
    except (AttributeError, TypeError):
        raw_mode, file_type = 0, 0
    if file_type in (0, stat.S_IFREG) and raw_mode in (0o755, 0o644):
        return raw_mode
    if relpath.lower().endswith(".sh"):
        return 0o755
    return 0o644


def _summarize_skipped(planned: List[PlannedEntry], skipped_protected: List[str], skipped_other: List[str]) -> None:
    protected_roots = sorted({p.split("/")[0] for p in skipped_protected})
    say(
        f"보호 항목 {len(skipped_protected)}개는 절대 건드리지 않습니다"
        + (f" ({', '.join(protected_roots)})" if protected_roots else "")
        + "."
    )
    if skipped_other:
        say(f"허용 목록 외 항목 {len(skipped_other)}개는 갱신하지 않습니다.")
    unchanged = [e for e in planned if not e.changed]
    if unchanged:
        say(f"이미 같은 내용인 파일 {len(unchanged)}개는 그대로 둡니다.")


def _print_plan(planned: List[PlannedEntry]) -> None:
    to_write = [e for e in planned if e.changed]
    if not to_write:
        say("갱신할 파일이 없습니다 (허용 목록 파일이 모두 최신과 같습니다).")
        return
    say(f"갱신 예정 파일 {len(to_write)}개:")
    for entry in to_write:
        mark = "교체" if entry.existed else "새 파일"
        say(f"  - {entry.relpath}  [{mark}]  sha256 {entry.sha256_new[:12]}…")


def _unique_dated_dir(server_dir: Path, prefix: str, stamp: str) -> Path:
    root = ensure_real_subdir(server_dir, prefix)
    name = f"update_{stamp}"
    candidate = root / name
    n = 2
    while candidate.exists():
        candidate = root / f"{name}_{n}"
        n += 1
    return candidate


def _write_update_log(server_dir: Path, stamp: str, lines: List[str]) -> Path:
    logs_dir = ensure_real_subdir(server_dir, "logs")
    path = logs_dir / f"update_{stamp}.log"
    n = 2
    while path.exists():
        path = logs_dir / f"update_{stamp}_{n}.log"
        n += 1
    body = "\n".join(lines) + "\n"
    atomic_write_bytes(path, body.encode("utf-8"))
    return path


def apply_update(
    server_dir: Path,
    zip_path: Path,
    asset_name: str,
    expected_sha: str,
    planned: List[PlannedEntry],
    skipped_protected: List[str],
    skipped_other: List[str],
    geyser_message: str,
) -> int:
    now = _now_local()
    stamp = now.strftime("%Y%m%d_%H%M%S")
    to_write = [e for e in planned if e.changed]
    prev_stamp = read_stamp(server_dir)

    backup_dir = _unique_dated_dir(server_dir, "backups", stamp)
    backup_dir.mkdir(parents=True, exist_ok=False)
    backup_files_dir = backup_dir / "files"
    backup_files_dir.mkdir(exist_ok=True)

    # 1) 교체 대상 원본 백업
    manifest_files = []
    for entry in to_write:
        dest = check_destination_safe(server_dir, entry.relpath)
        backup_rel: Optional[str] = None
        if entry.existed:
            old_bytes = dest.read_bytes()
            if sha256_bytes(old_bytes) != entry.sha256_before:
                raise UpdaterError(f"백업 직전 파일이 바뀌었습니다(다른 프로그램이 수정 중?): {entry.relpath}")
            bpath = backup_files_dir / entry.relpath
            bpath.parent.mkdir(parents=True, exist_ok=True)
            bpath.write_bytes(old_bytes)
            backup_rel = "files/" + entry.relpath
        manifest_files.append({
            "path": entry.relpath,
            "existed": entry.existed,
            "sha256_before": entry.sha256_before,
            "sha256_after": entry.sha256_new,
            "backup": backup_rel,
        })

    manifest = {
        "tool": "crossplay_safe_updater",
        "tool_version": TOOL_VERSION,
        "created_at": now.isoformat(timespec="seconds"),
        "tag": DEFAULT_TAG,
        "archive": asset_name,
        "sha256_before": prev_stamp,
        "sha256_after": expected_sha,
        "previous_stamp": prev_stamp,
        "rolled_back": False,
        "files": manifest_files,
    }
    manifest_bytes = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
    atomic_write_bytes(backup_dir / "manifest.json", manifest_bytes)

    say(f"[안전 업데이트 적용] 서버 폴더: {server_dir}")
    say(f"백업 생성: backups/{backup_dir.name}/ ({len(to_write)}개 파일)")

    # 2) 허용 목록 파일만 원자적으로 교체
    try:
        for entry in to_write:
            dest = check_destination_safe(server_dir, entry.relpath)
            if entry.existed:
                mode = stat.S_IMODE(dest.stat().st_mode)
            else:
                mode = desired_mode_for_new_file(entry.relpath, entry.info)
            atomic_write_bytes(dest, entry.data, mode)
            if sha256_file(dest) != entry.sha256_new:
                raise UpdaterError(f"기록 직후 확인 실패: {entry.relpath}")
        write_stamp(server_dir, expected_sha)
    except BaseException as exc:
        say(f"[오류] 적용 중 문제가 생겨 이번 백업으로 자동 롤백합니다: {exc}")
        try:
            _restore_from_backup(server_dir, backup_dir)
            say("자동 롤백 완료 — 원래 상태로 되돌렸습니다.")
        except Exception as rb_exc:  # noqa: BLE001 - 자동 롤백 실패는 그대로 알린다
            raise UpdaterError(f"적용 실패 후 자동 롤백도 실패했습니다: {rb_exc}") from exc
        if isinstance(exc, UpdaterError):
            raise
        raise UpdaterError(f"적용 중 오류: {exc}") from exc

    # 3) 로그
    log_lines = [
        "[CrossPlay 안전 업데이트 로그]",
        f"시각: {now.isoformat(timespec='seconds')}",
        f"도구: safe_updater.py v{TOOL_VERSION}",
        f"아카이브: {asset_name}",
        f"대상 SHA-256: {expected_sha}",
        f"이전 스탬프: {prev_stamp or '(없음)'}",
        f"갱신 파일: {len(to_write)}개 (교체 {sum(1 for e in to_write if e.existed)} · 새 파일 {sum(1 for e in to_write if not e.existed)})",
    ]
    for entry in to_write:
        mark = "교체" if entry.existed else "새 파일"
        log_lines.append(f"  - {entry.relpath} [{mark}] {entry.sha256_new}")
    log_lines.append(f"보호 항목 유지: {len(skipped_protected)}개")
    log_lines.append(f"허용 목록 외 건너뜀: {len(skipped_other)}개")
    log_lines.append(f"백업: backups/{backup_dir.name}/")
    log_lines.append(f"Geyser: {geyser_message}")
    try:
        log_file = _write_update_log(server_dir, stamp, log_lines)
    except OSError as exc:
        say(f"[주의] 업데이트는 완료됐지만 로그 파일을 쓰지 못했습니다: {exc}")
        log_file = None

    say(f"스탬프 기록: {STAMP_FILE} ← {expected_sha}")
    say("")
    say(f"완료: {len(to_write)}개 파일을 안전하게 갱신했습니다.")
    _summarize_skipped(planned, skipped_protected, skipped_other)
    say("보호 경로(world·plugins·server.properties 등)는 바이트 하나 바뀌지 않았습니다.")
    say(f"백업: backups/{backup_dir.name}/  (되돌리기: --rollback)")
    if log_file is not None:
        say(f"로그: logs/{log_file.name}")
    return EXIT_OK


# ---------------------------------------------------------------------------
# 롤백
# ---------------------------------------------------------------------------

def _load_manifest(backup_dir: Path) -> dict:
    mpath = backup_dir / "manifest.json"
    try:
        data = json.loads(mpath.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RollbackError(f"백업 매니페스트를 읽지 못했습니다: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("files"), list):
        raise RollbackError("백업 매니페스트 형식이 올바르지 않습니다.")
    return data


def find_backups(server_dir: Path) -> List[Path]:
    root = server_dir / "backups"
    if not root.is_dir() or root.is_symlink():
        return []
    found = []
    for p in root.iterdir():
        if p.is_symlink() or not p.is_dir() or not p.name.startswith("update_"):
            continue
        if (p / "manifest.json").is_file():
            found.append(p)
    found.sort(key=lambda p: (p / "manifest.json").stat().st_mtime, reverse=True)
    return found


def _restore_from_backup(server_dir: Path, backup_dir: Path) -> dict:
    manifest = _load_manifest(backup_dir)
    files = manifest.get("files", [])
    prepared = []
    for item in files:
        if not isinstance(item, dict):
            raise RollbackError("백업 매니페스트 항목이 올바르지 않습니다.")
        rel = normalize_entry_name(str(item.get("path", "")))
        if is_protected_path(rel) or not is_allowlisted(rel):
            raise RollbackError(f"백업 매니페스트에 허용되지 않는 경로가 있습니다: {rel}")
        existed = bool(item.get("existed"))
        if existed:
            before = normalize_sha(item.get("sha256_before"))
            if before is None:
                raise RollbackError(f"백업 항목의 이전 해시가 없습니다: {rel}")
            bpath = backup_dir / "files" / rel
            if bpath.is_symlink() or not bpath.is_file():
                raise RollbackError(f"백업 파일이 없습니다: {rel}")
            if sha256_file(bpath) != before:
                raise RollbackError(f"백업 파일이 손상되었습니다(해시 불일치): {rel}")
            prepared.append(("restore", rel, bpath, before))
        else:
            prepared.append(("remove", rel, None, None))
    prev_stamp = manifest.get("previous_stamp")
    prev_stamp_norm: Optional[str] = None
    if prev_stamp is not None:
        prev_stamp_norm = normalize_sha(prev_stamp)
        if prev_stamp_norm is None:
            raise RollbackError("백업 매니페스트의 이전 스탬프 값이 올바르지 않습니다.")

    removed_parents: List[Path] = []
    for action, rel, bpath, before in prepared:
        dest = check_destination_safe(server_dir, rel)
        if action == "restore":
            data = bpath.read_bytes()
            mode = stat.S_IMODE(dest.stat().st_mode) if dest.is_file() else None
            atomic_write_bytes(dest, data, mode)
            if sha256_file(dest) != before:
                raise RollbackError(f"복원 직후 확인 실패: {rel}")
        else:
            if dest.is_dir():
                raise RollbackError(f"새로 추가됐던 파일 자리에 폴더가 있습니다: {rel}")
            if dest.exists():
                dest.unlink()
                removed_parents.append(dest.parent)

    # 새로 추가되던 파일을 지워 비게 된 자동 생성 하위 폴더(예: velocity_dual_server/...)를 정리한다.
    # 원래부터 파일이 있던 폴더는 비어 있지 않아 rmdir 가 실패하므로 그대로 남는다.
    for parent in sorted(set(removed_parents), key=lambda p: len(p.parts), reverse=True):
        cur = parent
        while cur != server_dir and cur != cur.parent:
            try:
                rel_parent = cur.relative_to(server_dir)
            except ValueError:
                break
            if rel_parent.parts and rel_parent.parts[0].lower() in PROTECTED_DIRS:
                break
            try:
                cur.rmdir()
            except OSError:
                break
            cur = cur.parent

    if prev_stamp_norm is None:
        sp = stamp_path(server_dir)
        if sp.is_symlink():
            raise RollbackError(f"{STAMP_FILE} 이 심볼릭 링크여서 건드리지 않았습니다.")
        if sp.is_file():
            sp.unlink()
    else:
        write_stamp(server_dir, prev_stamp_norm)

    manifest["rolled_back"] = True
    manifest["rolled_back_at"] = _now_local().isoformat(timespec="seconds")
    atomic_write_bytes(
        backup_dir / "manifest.json",
        json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8"),
    )
    return manifest


def rollback(server_dir: Path, backup_arg: Optional[str], dry_run: bool) -> int:
    target: Optional[Path] = None
    if backup_arg:
        root = server_dir / "backups"
        if "/" in backup_arg or "\\" in backup_arg:
            candidate = Path(backup_arg)
            try:
                candidate.resolve().relative_to((root.resolve()))
            except ValueError:
                raise RollbackError(f"백업 폴더는 backups/ 안에 있어야 합니다: {backup_arg}")
            target = candidate
        else:
            target = root / backup_arg
        if target.is_symlink() or not target.is_dir() or not (target / "manifest.json").is_file():
            raise RollbackError(f"백업을 찾을 수 없습니다: {backup_arg}")
        manifest = _load_manifest(target)
        if manifest.get("rolled_back"):
            raise RollbackError(f"이미 롤백된 백업입니다: {target.name}")
    else:
        for candidate in find_backups(server_dir):
            manifest = _load_manifest(candidate)
            if not manifest.get("rolled_back"):
                target = candidate
                break
    if target is None:
        say("롤백할 백업이 없습니다.")
        return EXIT_OK
    manifest = _load_manifest(target)
    files = manifest.get("files", [])

    if dry_run:
        say(f"[롤백 미리보기 (드라이런)] 백업: backups/{target.name}/ 생성 {manifest.get('created_at')}")
        say(f"되돌리면 스탬프: {manifest.get('previous_stamp') or '(없음)'}")
        count = 0
        for item in files:
            if not isinstance(item, dict):
                raise RollbackError("백업 매니페스트 항목이 올바르지 않습니다.")
            rel = str(item.get("path", ""))
            if bool(item.get("existed")):
                say(f"  - {rel}  [이전 내용으로 복원]")
            else:
                say(f"  - {rel}  [새 파일이었으므로 제거]")
            count += 1
        say(f"총 {count}개 파일을 되돌립니다. 드라이런: 어떤 파일도 변경하지 않았습니다.")
        return EXIT_OK

    now = _now_local()
    _restore_from_backup(server_dir, target)
    log_lines = [
        "[CrossPlay 안전 업데이터 롤백 로그]",
        f"시각: {now.isoformat(timespec='seconds')}",
        f"사용한 백업: backups/{target.name}/",
        f"복원 파일: {len(files)}개",
        f"복원한 스탬프: {manifest.get('previous_stamp') or '(없음)'}",
    ]
    for item in files:
        if isinstance(item, dict):
            log_lines.append(f"  - {item.get('path')}")
    try:
        logs_dir = ensure_real_subdir(server_dir, "logs")
        log_path = logs_dir / f"rollback_{now.strftime('%Y%m%d_%H%M%S')}.log"
        n = 2
        while log_path.exists():
            log_path = logs_dir / f"rollback_{now.strftime('%Y%m%d_%H%M%S')}_{n}.log"
            n += 1
        atomic_write_bytes(log_path, ("\n".join(log_lines) + "\n").encode("utf-8"))
    except OSError as exc:
        log_path = None
        say(f"[주의] 롤백은 완료됐지만 로그를 쓰지 못했습니다: {exc}")
    say(f"롤백 완료: backups/{target.name}/ 백업으로 {len(files)}개 파일을 바이트 단위로 되돌렸습니다.")
    say(f"스탬프: {manifest.get('previous_stamp') or '(없음)'}")
    if log_path is not None:
        say(f"로그: logs/{log_path.name}")
    return EXIT_OK


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def default_server_dir() -> Path:
    here = Path(__file__).resolve().parent
    if here.name.lower() == "tools" and here.parent != here:
        return here.parent
    return here


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="safe_updater.py",
        description="CrossPlay 서버 안전 자동 업데이터 — 보호 경로는 그대로, 허용 목록만 SHA-256 검증 후 갱신",
    )
    parser.add_argument("--server-dir", default=None, help="CrossPlay 로컬 서버 폴더 (기본: 스크립트 위치/상위)")
    parser.add_argument("--zip", dest="zip_path", default=None, help="로컬 ZIP 파일 경로 (오프라인 테스트용)")
    parser.add_argument("--sha256", default=None, help="기대 ZIP SHA-256 (64자리 16진수)")
    parser.add_argument("--repo", default=DEFAULT_REPO, help=f"GitHub 저장소 (기본 {DEFAULT_REPO})")
    parser.add_argument("--tag", default=DEFAULT_TAG, help=f"릴리스 태그 (기본 {DEFAULT_TAG})")
    parser.add_argument("--asset", default=DEFAULT_ASSET, help=f"릴리스 자산 이름 (기본 {DEFAULT_ASSET})")
    parser.add_argument("--api-base", default=DEFAULT_API_BASE, help="GitHub API 기준 주소")
    parser.add_argument("--timeout", type=float, default=30.0, help="네트워크 시간제한(초)")
    parser.add_argument("--dry-run", action="store_true", help="미리보기만 (기본 모드)")
    parser.add_argument("--apply", action="store_true", help="백업 후 실제 안전 업데이트 적용")
    parser.add_argument("--rollback", action="store_true", help="가장 최근 업데이트 백업으로 되돌리기")
    parser.add_argument("--backup", default=None, help="--rollback 과 함께: 특정 백업 폴더 이름 지정")
    return parser


def run_update(args, server_dir: Path, apply: bool) -> int:
    stamp = read_stamp(server_dir)
    zip_path: Optional[Path] = None
    temp_zip: Optional[Path] = None
    asset_name = args.asset
    try:
        if args.zip_path:
            zip_path = Path(args.zip_path)
            if not zip_path.is_file():
                say(f"ZIP 파일이 없습니다: {zip_path}")
                return EXIT_USAGE
            asset_name = zip_path.name
            if args.sha256:
                expected = normalize_sha(args.sha256)
                if expected is None:
                    say("--sha256 값이 올바른 64자리 16진수가 아닙니다.")
                    return EXIT_USAGE
                if stamp and stamp == expected:
                    say("이미 최신 버전입니다")
                    say(f"  현재 스탬프: {stamp}")
                    return EXIT_OK
                computed_zip = sha256_file(zip_path)
                if computed_zip != expected:
                    raise HashMismatchError(
                        f"SHA-256 불일치: 기대 {expected} / 실제 ZIP {computed_zip} — 아무 파일도 건드리지 않았습니다."
                    )
            else:
                expected = sha256_file(zip_path)
                if stamp and stamp == expected:
                    say("이미 최신 버전입니다")
                    say(f"  현재 스탬프: {stamp}")
                    return EXIT_OK
        else:
            say(f"GitHub 릴리스 확인 중: {args.repo} {args.tag} ...")
            info = fetch_release_asset(args.repo, args.tag, args.asset, args.api_base, args.timeout)
            asset_name = info.name
            if args.sha256:
                expected = normalize_sha(args.sha256)
                if expected is None:
                    say("--sha256 값이 올바른 64자리 16진수가 아닙니다.")
                    return EXIT_USAGE
            else:
                expected = info.sha256
            if expected and stamp and stamp == expected:
                say("이미 최신 버전입니다")
                say(f"  현재 스탬프: {stamp}")
                return EXIT_OK
            say(f"다운로드 중: {info.name} ...")
            temp_zip, computed, size = download_to_temp(info.download_url, args.timeout)
            zip_path = temp_zip
            say(f"  받은 크기: {size:,} 바이트 · SHA-256: {computed}")
            if expected is None:
                expected = computed
                say("  (릴리스에 digest 가 없어 내려받은 파일에서 계산한 SHA-256 을 기준으로 사용합니다)")
            elif computed != expected:
                raise HashMismatchError(
                    f"SHA-256 불일치: 기대 {expected} / 실제 다운로드 {computed} — 아무 파일도 건드리지 않았습니다."
                )
            if stamp and stamp == expected:
                say("이미 최신 버전입니다")
                say(f"  현재 스탬프: {stamp}")
                return EXIT_OK

        assert zip_path is not None and expected is not None
        planned, skipped_protected, skipped_other = analyze_archive(zip_path, server_dir)
        geyser_kind, geyser_message = check_geyser_transport(server_dir)

        if not apply:
            say("")
            say("[안전 업데이트 미리보기 (드라이런)]")
            say(f"서버 폴더: {server_dir}")
            say(f"아카이브: {asset_name}")
            say(f"현재 스탬프: {stamp or '(없음)'}")
            say(f"대상 SHA-256: {expected}")
            _print_plan(planned)
            _summarize_skipped(planned, skipped_protected, skipped_other)
            print_geyser_notice(geyser_kind, geyser_message)
            say(f"적용 시 백업: backups/update_{_now_local().strftime('%Y%m%d_%H%M%S')}_*/")
            say("== 드라이런: 어떤 파일도 변경하지 않았습니다. 실제 적용은 --apply (update_pack.bat 2번) ==")
            return EXIT_OK

        say("")
        say(f"대상 SHA-256 검증 통과: {expected}")
        print_geyser_notice(geyser_kind, geyser_message)
        return apply_update(
            server_dir, zip_path, asset_name, expected, planned,
            skipped_protected, skipped_other, geyser_message,
        )
    finally:
        if temp_zip is not None:
            try:
                temp_zip.unlink()
            except OSError:
                pass


def main(argv: Optional[List[str]] = None) -> int:
    _configure_stdio()
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.apply and args.rollback:
        say("--apply 와 --rollback 은 함께 쓸 수 없습니다.")
        return EXIT_USAGE
    if args.backup and not args.rollback:
        say("--backup 은 --rollback 과 함께만 쓸 수 있습니다.")
        return EXIT_USAGE

    raw_dir = args.server_dir or str(default_server_dir())
    server_dir = Path(raw_dir)
    if not server_dir.exists():
        say(f"서버 폴더가 없습니다: {server_dir}")
        return EXIT_USAGE
    if not server_dir.is_dir():
        say(f"서버 폴더가 디렉터리가 아닙니다: {server_dir}")
        return EXIT_USAGE
    server_dir = server_dir.resolve()

    try:
        if args.rollback:
            return rollback(server_dir, args.backup, bool(args.dry_run))
        return run_update(args, server_dir, apply=bool(args.apply))
    except UpdaterError as exc:
        say(f"[오류] {exc}")
        return exc.exit_code
    except OSError as exc:
        say(f"[오류] 파일 작업 실패: {exc}")
        return EXIT_IO
    except KeyboardInterrupt:
        say("중단되었습니다.")
        return EXIT_IO


if __name__ == "__main__":
    sys.exit(main())
