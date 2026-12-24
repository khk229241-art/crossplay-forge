"""PC 모드(.jar, Fabric/Quilt/Forge/NeoForge) 분석·자산 추출·호환 리포트 도구 (v12.5).

중요 - 기술적 한계 (정직 고지)
  Java 모드의 JVM 바이트코드(*.class, Mixin, 커스텀 AI/GUI/월드젠/셰이더)를 Bedrock으로
  자동 재빌드·완벽 호환시키는 것은 불가능합니다. 이 도구는 "자동 변환"이 아니라
  아래만 수행합니다.
    · 메타데이터/구조 분석과 변환 불가 코드 리포트
    · 텍스처·언어·사운드·모델/레시피 JSON 같은 "자산"만 초안으로 추출
    · PaperMC(plugins 전용)에서의 대체 플러그인·접근법 안내

공식 참고 문서 (2026-12 조회)
  - Geyser Custom Items (JSON mappings v2, format_version 2):
    https://geysermc.org/wiki/geyser/custom-items/
  - Geyser Custom Content (custom_mappings 경로, gameplay.enable-custom-content):
    https://geysermc.org/wiki/geyser/custom-content/
  - Geyser Resource Packs (packs 폴더 경로):
    https://geysermc.org/wiki/geyser/packs/
  - Geyser 기본 config 키(gameplay.force-resource-packs, gameplay.enable-integrated-pack):
    GeyserMC/Geyser core/src/main/java/org/geysermc/geyser/configuration/GeyserConfig.java
"""
import argparse
import getpass
import hashlib
import json
import os
import platform
import re
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import traceback
import urllib.error
import urllib.request
import uuid
import zipfile
import zlib
from datetime import datetime
from urllib.parse import quote, urlparse

if getattr(sys, "frozen", False):
    # PyInstaller onefile: __file__ 은 임시 _MEIPASS 안을 가리키므로 exe 옆 폴더를 기준으로 사용합니다.
    BASE_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)
try:
    import error_advisor
except ImportError:
    # 선택 모듈(error_advisor.py) 누락 시 자동 진단 없이 기본 분석만 수행합니다.
    error_advisor = None

TOOL_VERSION = "v12.5"
JAVA_MODS_DIRNAME = "java_mods"
ADDONS_OUT_DIRNAME = "bedrock_addons_out"
LOGS_DIRNAME = "logs"
ERROR_REPORT_DIRNAME = os.path.join("logs", "error_reports")
REPORT_TXT_NAME = "mod_conversion_report.txt"
REPORT_JSON_NAME = "mod_conversion_report.json"
GEYSER_REL_DIR = os.path.join("server", "plugins", "Geyser-Spigot")

TEXTURE_EXTS = (".png", ".jpg", ".jpeg", ".tga")
SOUND_EXTS = (".ogg", ".wav", ".fsb", ".mp3")

# ---- 안전 상한 (zip-bomb / 경로 탈출 / 파서 폭주 방어) ----
MAX_ENTRIES = 15_000                    # JAR/ZIP 항목 수 상한
MAX_MEMBER_BYTES = 64 * 1024 * 1024     # 개별 항목 최대 해제 크기(64MB)
MAX_EXTRACT_TOTAL = 256 * 1024 * 1024   # 모드 1개당 누적 해제 총량 상한(256MB)
MAX_TEXT_BYTES = 4 * 1024 * 1024        # 메타데이터/JSON 으로 읽을 항목 상한(4MB)
MAX_JSON_DEPTH = 100                    # JSON 중첩 깊이 상한
MAX_TOML_LINES = 50_000                 # TOML 줄 수 상한
MAX_RATIO_FACTOR = 100.0                # 압축률 이상치 기준(배)
MAX_RATIO_MIN_BYTES = 1024 * 1024       # 압축률 검사 최소 해제 크기(1MB)
MAX_MODEL_FILES = 5_000                 # 모델/블록상태 JSON 검사 상한
MAX_LANG_ENTRIES_PER_LOCALE = 50_000    # 언어 파일 로케일당 항목 상한
MAX_ASSET_LIST = 200                    # 리포트/요약에 담는 목록 길이 상한

# Windows 예약 장치 이름(대소문자 무관, 확장자 유무 무관) — 추출 시 경로 충돌/위험 방지용
WINDOWS_RESERVED_NAMES = frozenset(
    ["CON", "PRN", "AUX", "NUL"]
    + [f"COM{i}" for i in range(1, 10)]
    + [f"LPT{i}" for i in range(1, 10)]
)

# 파일 시그니처(손상/0바이트 자산 감지)
ASSET_MAGIC = {
    ".png": (b"\x89PNG\r\n\x1a\n", "PNG 서명"),
    ".jpg": (b"\xff\xd8\xff", "JPEG 서명"),
    ".jpeg": (b"\xff\xd8\xff", "JPEG 서명"),
    ".ogg": (b"OggS", "OGG 서명"),
    ".wav": (b"RIFF", "RIFF 서명"),
}

# SSRF 주의: AI API 베이스 URL 은 사용자가 환경변수로 직접 지정한 신뢰할 수 있는 https 주소만 써야 합니다.

GRADE_ASSET = "자산 위주(일부 리소스팩/레시피 초안 가능)"
GRADE_MIXED = "혼합(자산 추출 가능, 코드 재구현 필요)"
GRADE_CODE = "코드 중심(자동 변환 거의 불가)"

# 등급 판정에서 "코드 중심"으로 보는 무거운 카테고리
HEAVY_CATEGORIES = ("mixins", "entity", "ai", "blockentity", "worldgen", "shader", "gui")

CATEGORY_LABELS = {
    "mixins": "Mixin(바이트코드 주입/패치)",
    "entity": "엔티티 클래스",
    "ai": "커스텀 AI(Goal/Brain/Pathfinder 등)",
    "blockentity": "블록 엔티티/타일 엔티티",
    "worldgen": "월드젠(바이옴/구조물/지형/특징물)",
    "shader": "셰이더(GLSL/코어 셰이더)",
    "gui": "커스텀 GUI/화면/메뉴",
    "rendering": "렌더링/모델 레이어(클라이언트 전용 가능성)",
    "networking": "네트워킹/패킷",
    "commands": "커맨드",
    "config": "모드 설정",
    "client": "클라이언트 전용 코드",
    "loot": "전리품 테이블(data)",
    "advancements": "진행 과제(data)",
    "tags": "태그(data)",
}

# 카테고리별 PaperMC(plugins 전용) 대체 플러그인·접근법.
# (카테고리 -> [(이름, 설명), ...])
CATEGORY_ALTERNATIVES = {
    "mixins": [
        ("서버 플러그인 재구현", "Mixin으로 바꾸던 바닐라 동작은 Paper API 이벤트/커맨드/데이터팩으로 다시 구현해야 합니다. 바이트코드 패치는 Bedrock에 전달되지 않습니다."),
    ],
    "entity": [
        ("MythicMobs (+ModelEngine)", "커스텀 몹은 MythicMobs로 서버 측에서 재현하고, Bedrock 표시는 ModelEngine/리소스팩·Geyser custom entities로 별도 작업이 필요합니다(완전 호환 아님)."),
        ("Geyser 커스텀 엔티티(제한적)", "Geyser는 일부 커스텀 엔티티 매핑을 지원하지만 Bedrock 리소스팩 정의(entity definition)를 직접 작성해야 합니다."),
    ],
    "ai": [
        ("MythicMobs / Citizens2", "커스텀 AI는 Bedrock 클라이언트가 아니라 서버가 계산합니다. MythicMobs(몹 AI)나 Citizens( NPC ) 같은 서버 플러그인으로 다시 짜면 Bedrock 플레이어도 같은 행동을 보게 됩니다."),
    ],
    "blockentity": [
        ("ItemsAdder / Oraxen / Nexo", "커스텀 블록·기계류는 ItemsAdder·Oraxen·Nexo 같은 서버 플러그인으로 재구현하세요. Bedrock 표시에는 Geyser 블록/아이템 매핑과 Bedrock 리소스팩이 필요합니다."),
    ],
    "worldgen": [
        ("서버 측 월드젠으로 재현", "월드 생성은 서버가 담당합니다. Paper 플러그인(Terra, EpicWorldGenerator 등)이나 데이터팩으로 같은 월드젠을 재현하면 Bedrock 플레이어도 동일한 월드를 보게 됩니다. 모드 전용 바이옴 생물·블록은 함께 재구현해야 합니다."),
    ],
    "shader": [
        ("대체 어려움(클라이언트 전용)", "Java 셰이더(OptiFine/Iris, 코어 셰이더)는 Bedrock에서 동작하지 않습니다. Bedrock은 자체 RTX/비비드 팩만 지원하므로 서버 플러그인으로 대체가 불가능합니다."),
    ],
    "gui": [
        ("DeluxeMenus / ChestCommands / Geyser 폼", "서버 인벤토리 GUI는 DeluxeMenus·ChestCommands 같은 플러그인으로 재구현하고, Bedrock 쪽은 Geyser의 Form UI API나 호환 가능한 플러그인을 쓰세요. 커스텀 HUD는 Bedrock 클라이언트 애드온(UI 팩)이 필요합니다."),
    ],
    "rendering": [
        ("클라이언트 리소스팩/애드온", "엔티티 렌더러·모델 레이어는 클라이언트 전용 코드입니다. Bedrock은 리소스팩(모델·텍스처)과 애드온으로만 대체 가능하며, 자바 렌더링 코드를 자동으로 옮길 수는 없습니다."),
    ],
    "networking": [
        ("서버 플러그인 재구현", "패킷/네트워크 코드는 모드 프로토콜 전용입니다. Paper 플러그인으로 서버에 필요한 기능만 다시 구현하세요(클라이언트 모드 없이 동작하도록 설계 변경 필요)."),
    ],
    "commands": [
        ("Paper 플러그인 커맨드", "커맨드는 서버 플러그인(Brigadier/Paper API)으로 재구현하면 Bedrock 플레이어도 그대로 사용할 수 있습니다."),
    ],
    "config": [
        ("플러그인 설정 파일", "모드 설정은 서버 플러그인의 config.yml 등으로 바꾸면 됩니다. 모드 설정 화면(클라이언트 GUI)은 Bedrock에 없습니다."),
    ],
    "client": [
        ("클라이언트 전용 - 대체 불가/애드온", "클라이언트 전용 기능(F키, 렌더링, HUD, 미니맵 등)은 서버 플러그인으로 옮길 수 없습니다. Bedrock 클라이언트 애드온을 별도로 제작해야 하며, 이 도구는 생성하지 않습니다."),
    ],
    "loot": [
        ("데이터팩/플러그인 전리품", "data/*/loot_tables JSON은 데이터팩이나 서버 플러그인으로 이식 가능성이 있습니다(모드 전용 아이템·함수 참조는 정리 필요). 이 도구는 자동 변환하지 않습니다."),
    ],
    "advancements": [
        ("데이터팩/플러그인", "진행 과제(advancement) JSON은 데이터팩으로 이식 가능성이 있습니다. Bedrock 플레이어에게는 별도 표시되지 않을 수 있습니다."),
    ],
    "tags": [
        ("데이터팩/플러그인", "태그 JSON은 데이터팩으로 이식하거나 플러그인 로직으로 대체하세요."),
    ],
}

GENERAL_ALTERNATIVES = [
    ("최적화/성능 모드(예: Sodium류)", "PaperMC 자체 최적화 + Spark 플러그인(/spark profiler)으로 대체하거나, Paper 서버 설정을 조정하세요."),
    ("가구·커스텀 아이템·블록", "ItemsAdder / Oraxen / Nexo + Geyser 커스텀 아이템(v2) 매핑과 Bedrock 리소스팩이 표준 대안입니다."),
    ("미니맵/HUD", "Bedrock 클라이언트 애드온(UI 팩) 또는 서버 보스바/액션바 표시로 대체하세요."),
    ("권한/백업/경제/채팅", "LuckPerms(권한), CoreProtect(보호·복구), EssentialsX/Vault(기본 명령·경제) 같은 서버 플러그인을 쓰세요. PaperMC 플러그인은 Bedrock 플레이어에게도 그대로 적용됩니다."),
]


class ModArchiveError(ValueError):
    """손상되었거나 안전하지 않은 모드 jar."""


class ExtractBudgetExceeded(ModArchiveError):
    """자산 추출 총량 상한 초과."""


# ---------------------------------------------------------------------------
# 경로/로그 유틸
# ---------------------------------------------------------------------------
def _paths(base_dir):
    logs = os.path.join(base_dir, LOGS_DIRNAME)
    return {
        "base": base_dir,
        "java_mods": os.path.join(base_dir, JAVA_MODS_DIRNAME),
        "out": os.path.join(base_dir, ADDONS_OUT_DIRNAME),
        "logs": logs,
        "errors": os.path.join(base_dir, ERROR_REPORT_DIRNAME),
        "report_txt": os.path.join(base_dir, REPORT_TXT_NAME),
        "report_json": os.path.join(base_dir, REPORT_JSON_NAME),
        "geyser_dir": os.path.join(base_dir, GEYSER_REL_DIR),
        "geyser_packs": os.path.join(base_dir, GEYSER_REL_DIR, "packs"),
        "geyser_config": os.path.join(base_dir, GEYSER_REL_DIR, "config.yml"),
        "geyser_mappings": os.path.join(base_dir, GEYSER_REL_DIR, "custom_mappings"),
    }


def _write_log(base_dir, lines):
    logs = os.path.join(base_dir, LOGS_DIRNAME)
    try:
        os.makedirs(logs, exist_ok=True)
        path = os.path.join(logs, f"mod_converter_{datetime.now().strftime('%Y-%m-%d')}.txt")
        with open(path, "a", encoding="utf-8", errors="replace") as f:
            f.write("\n".join(lines) + "\n\n")
        return path
    except OSError as exc:
        print(f"[경고] 로그 기록 실패: {type(exc).__name__}: {exc}", file=sys.stderr)
        return None


def _save_error_report(base_dir, tag, summary, tb_text=None, extra_lines=None):
    err_dir = os.path.join(base_dir, ERROR_REPORT_DIRNAME)
    try:
        os.makedirs(err_dir, exist_ok=True)
    except OSError as exc:
        print(f"[경고] 오류 리포트 폴더 생성 실패: {type(exc).__name__}: {exc}", file=sys.stderr)
        return None, None
    now = datetime.now()
    base_stem = f"error_{now.strftime('%Y%m%d_%H%M%S_%f')[:19]}_mod_converter_{tag}"
    fname = base_stem + ".txt"
    fpath = os.path.join(err_dir, fname)
    n = 2
    while os.path.exists(fpath):
        fname = f"{base_stem}_{n}.txt"
        fpath = os.path.join(err_dir, fname)
        n += 1
    diag = None
    if error_advisor is not None:
        try:
            diag = error_advisor.diagnose_error(f"{summary}\n{tb_text or ''}", tag=f"mod_converter_{tag}")
        except (KeyError, ValueError, TypeError, AttributeError) as adv_exc:
            print(f"[경고] error_advisor 진단 실패: {type(adv_exc).__name__}: {adv_exc}", file=sys.stderr)
    lines = [
        "====================================================================",
        f"  PC 모드 분석기 (mod_converter.py {TOOL_VERSION}) 자동 오류 리포트",
        "====================================================================",
        f"발생 시각 : {now.strftime('%Y-%m-%d %H:%M:%S')}",
        f"OS / Py   : {platform.platform()} / {sys.version.splitlines()[0]}",
        f"요약 내용 : {summary}",
        "",
    ]
    if diag and error_advisor is not None:
        lines.append(error_advisor.format_diagnosis_text(diag))
        lines.append("")
    if extra_lines:
        lines.append("[상세 내역]")
        lines.extend(extra_lines)
        lines.append("")
    if tb_text:
        lines.append("[Traceback]")
        lines.append(tb_text.rstrip())
        lines.append("")
    try:
        with open(fpath, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
    except OSError as exc:
        print(f"[경고] 오류 리포트 저장 실패: {type(exc).__name__}: {exc}", file=sys.stderr)
        return None, diag
    return fname, diag


# ---------------------------------------------------------------------------
# zip/메타데이터 파싱 유틸
# ---------------------------------------------------------------------------
def _add_warning(bucket, msg, limit=60):
    """경고 목록에 중복 없이 상한까지 추가합니다."""
    try:
        if msg and msg not in bucket and len(bucket) < limit:
            bucket.append(msg)
    except TypeError:
        pass


def _is_windows_reserved(name):
    """경로의 마지막 이름이 Windows 예약 장치 이름인지 검사합니다."""
    base = str(name).rsplit("/", 1)[-1]
    if not base:
        return False
    stem = base.split(".", 1)[0].rstrip(" ").upper()
    return stem in WINDOWS_RESERVED_NAMES


def _unsafe_entry_path_reason(name):
    """엔트리 이름이 안전하지 않으면 사유 문자열, 안전하면 None."""
    if not name:
        return "빈 이름"
    if "\x00" in name:
        return "널 문자(\\0) 포함"
    if name.startswith("/"):
        return "절대경로"
    if re.match(r"^[A-Za-z]:", name):
        return "드라이브 문자 경로(C:\\)"
    segs = name.split("/")
    for seg in segs:
        if seg == "..":
            return "상위 폴더 탈출(..)"
    for seg in segs:
        if not seg:
            continue
        if seg.endswith(" ") or seg.endswith("."):
            return "끝에 공백/점이 붙은 경로(Windows에서 충돌 위험)"
        if _is_windows_reserved(seg):
            return "Windows 예약 이름(CON/PRN/NUL 등)"
    return None


def _index_jar(zf):
    """jar 내부 항목 이름(정규화) -> ZipInfo 매핑과 경고 목록을 반환합니다.

    안전하지 않은 경로는 거부하고, 심볼릭 링크/중복/대소문자 충돌은 건너뛰며 경고를 남깁니다.
    """
    infos = {}
    warnings = []
    try:
        raw_infos = zf.infolist()
    except (zipfile.BadZipFile, OSError, ValueError) as exc:
        raise ModArchiveError(f"ZIP 목록을 읽지 못했습니다: {type(exc).__name__}: {exc}")
    if len(raw_infos) > MAX_ENTRIES:
        raise ModArchiveError(
            f"ZIP 안 항목 수가 안전 상한({MAX_ENTRIES:,}개)을 넘어 분석을 중단했습니다(zip-bomb 의심): {len(raw_infos):,}개"
        )
    lower_map = {}
    for info in raw_infos:
        if info.is_dir():
            continue
        orig = info.filename
        name = orig.replace("\\", "/")
        reason = _unsafe_entry_path_reason(name)
        if reason:
            if reason in ("널 문자(\\0) 포함", "절대경로", "드라이브 문자 경로(C:\\)", "상위 폴더 탈출(..)"):
                raise ModArchiveError(f"안전하지 않은 경로 감지({reason}): {orig!r}")
            # 예약 이름/끝 공백·점은 위험한 쓰기 없이 건너뛰기만 합니다.
            _add_warning(warnings, f"안전상 제외된 항목({reason}): {orig[:120]}")
            continue
        # 심볼릭 링크는 내용 대신 링크 대상 문자열을 담고 있어 추출하면 위험합니다.
        unix_mode = (info.external_attr >> 16) & 0xFFFF
        if stat.S_ISLNK(unix_mode):
            _add_warning(warnings, f"심볼릭 링크 항목 제외: {orig[:120]}")
            continue
        if info.file_size > MAX_MEMBER_BYTES:
            raise ModArchiveError(
                f"항목 하나가 너무 큽니다(해제 {info.file_size:,} bytes > 상한 {MAX_MEMBER_BYTES // (1024 * 1024)}MB): {orig[:120]} "
                "— zip-bomb 의심으로 분석을 중단했습니다."
            )
        if info.compress_size == 0 and info.file_size > 0 and info.compress_type != zipfile.ZIP_STORED:
            raise ModArchiveError(f"손상된 항목(압축 크기 0, 해제 크기 {info.file_size}): {orig[:120]}")
        if (
            info.compress_size > 0
            and info.file_size >= MAX_RATIO_MIN_BYTES
            and (info.file_size / info.compress_size) > MAX_RATIO_FACTOR
        ):
            ratio = info.file_size / info.compress_size
            raise ModArchiveError(
                f"압축률이 비정상적으로 높은 항목이 있어 분석을 중단했습니다(zip-bomb 의심): {orig[:120]} "
                f"(압축 {info.compress_size:,} bytes → 해제 {info.file_size:,} bytes, {ratio:.0f}배)"
            )
        if name in infos:
            _add_warning(warnings, f"중복 엔트리 건너뜀(먼저 나온 항목 유지): {orig[:120]}")
            continue
        low = name.lower()
        if low in lower_map and lower_map[low] != name:
            _add_warning(
                warnings,
                f"대소문자만 다른 경로 충돌 건너뜀: {orig[:100]} (이미 있음: {lower_map[low][:100]})",
            )
            continue
        if low not in lower_map:
            lower_map[low] = name
        infos[name] = info
    if not infos:
        raise ModArchiveError("비어 있는 JAR/ZIP 파일이거나 파일 항목이 하나도 없습니다.")
    return infos, warnings


def _read_bytes(zf, info, limit=None):
    """항목을 최대 limit 바이트까지만 읽습니다(초과 시 None). 전체 메모리 로드 방지."""
    limit = MAX_TEXT_BYTES if limit is None else limit
    if info is None or info.file_size > limit:
        return None
    with zf.open(info) as fp:
        data = fp.read(limit + 1)
    if len(data) > limit:
        return None
    return data


def _decode_utf8(raw):
    """UTF-8(BOM 허용)로 디코드하고 (문자열, 대체문자 발생 여부)를 반환합니다."""
    if raw is None:
        return None, False
    try:
        text = raw.decode("utf-8-sig")
        return text, False
    except UnicodeDecodeError:
        return raw.decode("utf-8-sig", errors="replace"), True


_JSON_STRING_RE = re.compile(r'"(?:\\.|[^"\\])*"')


def _json_depth_ok(text, max_depth=MAX_JSON_DEPTH):
    """문자열 리터럴을 제거한 뒤 괄호 중첩 깊이가 상한 이하인지 검사합니다."""
    if not text:
        return True
    stripped = _JSON_STRING_RE.sub('""', text)
    depth = 0
    for ch in stripped:
        if ch in "{[":
            depth += 1
            if depth > max_depth:
                return False
        elif ch in "}]":
            depth -= 1
    return True


def _parse_json_bytes(raw, max_depth=MAX_JSON_DEPTH):
    """(data, 오류사유|None) 반환. 크기·깊이 상한을 지킵니다."""
    if raw is None:
        return None, "읽기 불가(크기 초과 또는 없음)"
    if len(raw) > MAX_TEXT_BYTES:
        return None, f"크기 상한({MAX_TEXT_BYTES // (1024 * 1024)}MB) 초과"
    text, _invalid = _decode_utf8(raw)
    if text is None:
        return None, "UTF-8 해독 실패"
    if not _json_depth_ok(text, max_depth):
        return None, f"중첩 깊이 상한({max_depth}) 초과"
    try:
        return json.loads(text), None
    except (json.JSONDecodeError, ValueError, RecursionError) as exc:
        return None, type(exc).__name__


def _read_json_ex(zf, infos, name):
    """(data, 오류사유|None). 파일이 없으면 (None, None)."""
    info = infos.get(name)
    if info is None:
        return None, None
    try:
        raw = _read_bytes(zf, info)
    except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
        return None, f"읽기 실패({type(exc).__name__})"
    return _parse_json_bytes(raw)


def _read_json(zf, infos, name):
    data, _err = _read_json_ex(zf, infos, name)
    return data


_TOML_WANTED = ("modId", "displayName", "version", "description", "authors", "license")
_TOML_ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", '"': '"', "\\": "\\"}
_TOML_ESC_RE = re.compile(r"\\(u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)")


def _toml_unescape(s):
    def _rep(m):
        g = m.group(1)
        try:
            if g.startswith("u") and len(g) == 5:
                return chr(int(g[1:], 16))
            if g.startswith("U") and len(g) == 9:
                return chr(int(g[1:], 16))
        except (ValueError, OverflowError):
            return g
        return _TOML_ESCAPES.get(g, g)
    return _TOML_ESC_RE.sub(_rep, s)


def _strip_toml_comment(line):
    """따옴표 바깥의 # 주석을 제거합니다."""
    out = []
    quote = None
    esc = False
    for ch in line:
        if quote:
            out.append(ch)
            if quote == '"' and esc:
                esc = False
            elif quote == '"' and ch == "\\":
                esc = True
            elif ch == quote:
                quote = None
        else:
            if ch in ('"', "'"):
                quote = ch
                out.append(ch)
            elif ch == "#":
                break
            else:
                out.append(ch)
    return "".join(out)


def _parse_toml_mods(text):
    """mods.toml / neoforge.mods.toml 첫 [[mods]] 블록의 주요 값을 안전하게 최소 파싱합니다.

    멀티라인 기본 문자열(삼중 따옴표), 이스케이프, 따옴표 안의 #, 주석을 처리합니다.
    """
    result = {}
    if not isinstance(text, str) or not text:
        return result
    lines = text.splitlines()
    if len(lines) > MAX_TOML_LINES:
        lines = lines[:MAX_TOML_LINES]
    in_mods = False
    i = 0
    n = len(lines)
    while i < n:
        raw = lines[i]
        i += 1
        line = _strip_toml_comment(raw).strip()
        if not line:
            continue
        if line.startswith("[[") and line.endswith("]]"):
            section = line[2:-2].strip()
            if section == "mods":
                if in_mods and result.get("modId"):
                    break
                in_mods = True
                continue
            if in_mods:
                break
            continue
        if line.startswith("[") and line.endswith("]"):
            if in_mods:
                break
            continue
        if not in_mods or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip().strip('"').strip("'")
        if k not in _TOML_WANTED:
            continue
        v = v.strip()
        if v.startswith('"""') or v.startswith("'''"):
            delim = v[:3]
            rest = v[3:]
            end_idx = rest.find(delim)
            if end_idx != -1:
                body = rest[:end_idx]
            else:
                parts = [rest]
                while i < n:
                    ln = lines[i]
                    i += 1
                    idx = ln.find(delim)
                    if idx != -1:
                        parts.append(ln[:idx])
                        break
                    parts.append(ln)
                body = "\n".join(parts)
                if body.startswith("\n"):
                    body = body[1:]
            if delim == '"""':
                body = _toml_unescape(body)
            result.setdefault(k, body.strip())
            continue
        if v.startswith('"'):
            buf = []
            j = 1
            esc = False
            while j < len(v):
                ch = v[j]
                if esc:
                    buf.append(ch)
                    esc = False
                elif ch == "\\":
                    buf.append(ch)
                    esc = True
                elif ch == '"':
                    break
                else:
                    buf.append(ch)
                j += 1
            val = _toml_unescape("".join(buf))
        elif v.startswith("'"):
            end = v.find("'", 1)
            val = v[1:end] if end != -1 else v[1:]
        else:
            val = v.strip()
        result.setdefault(k, str(val).strip())
    return result


def _read_manifest_version(zf, infos):
    """META-INF/MANIFEST.MF 의 Implementation-Version (Forge ${file.jarVersion} 치환용)."""
    info = infos.get("META-INF/MANIFEST.MF")
    if info is None:
        return ""
    try:
        raw = _read_bytes(zf, info, limit=64 * 1024)
    except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError):
        return ""
    if not raw:
        return ""
    text, _ = _decode_utf8(raw)
    joined = re.sub(r"\r?\n ", "", text or "")
    for line in joined.splitlines():
        if line.lower().startswith("implementation-version:"):
            return line.split(":", 1)[1].strip()
    return ""


def _detect_metadata(zf, infos, jar_stem):
    meta = {
        "mod_id": "",
        "name": "",
        "version": "",
        "loaders": [],
        "meta_files": [],
        "description": "",
        "dependencies": [],
        "entrypoint_count": 0,
        "parse_warnings": [],
    }
    fabric, fabric_err = _read_json_ex(zf, infos, "fabric.mod.json")
    if fabric_err:
        _add_warning(meta["parse_warnings"], f"fabric.mod.json 파싱 실패: {fabric_err}")
    if isinstance(fabric, dict):
        meta["loaders"].append("Fabric")
        meta["meta_files"].append("fabric.mod.json")
        meta["mod_id"] = str(fabric.get("id") or "")
        meta["name"] = str(fabric.get("name") or fabric.get("id") or "")
        meta["version"] = str(fabric.get("version") or "")
        if isinstance(fabric.get("description"), str):
            meta["description"] = fabric["description"]
        eps = fabric.get("entrypoints")
        if isinstance(eps, dict):
            meta["entrypoint_count"] += sum(len(v) for v in eps.values() if isinstance(v, list))
        deps = fabric.get("depends")
        if isinstance(deps, dict):
            meta["dependencies"] = [str(k) for k in deps.keys()]
        meta["fabric_mixins"] = fabric.get("mixins")

    # Quilt 모드 메타데이터 (quilt.mod.json)
    quilt, quilt_err = _read_json_ex(zf, infos, "quilt.mod.json")
    if quilt_err:
        _add_warning(meta["parse_warnings"], f"quilt.mod.json 파싱 실패: {quilt_err}")
    if isinstance(quilt, dict):
        ql = quilt.get("quilt_loader") if isinstance(quilt.get("quilt_loader"), dict) else {}
        if ql or "quilt_loader" in quilt or "schema_version" in quilt:
            meta["loaders"].append("Quilt")
            meta["meta_files"].append("quilt.mod.json")
            if not meta["mod_id"]:
                meta["mod_id"] = str(ql.get("id") or "")
            if not meta["version"]:
                meta["version"] = str(ql.get("version") or "")
            qmd = ql.get("metadata") if isinstance(ql.get("metadata"), dict) else {}
            if not meta["name"] and qmd.get("name"):
                meta["name"] = str(qmd.get("name"))
            if not meta["description"] and isinstance(qmd.get("description"), str):
                meta["description"] = qmd["description"]
            qeps = ql.get("entrypoints")
            if isinstance(qeps, dict):
                meta["entrypoint_count"] += sum(len(v) for v in qeps.values() if isinstance(v, list))
            qdeps = ql.get("depends")
            if isinstance(qdeps, list):
                dep_ids = []
                for d in qdeps:
                    if isinstance(d, str):
                        dep_ids.append(d)
                    elif isinstance(d, dict) and d.get("id"):
                        dep_ids.append(str(d.get("id")))
                if dep_ids:
                    meta["dependencies"] = dep_ids
            qmix = ql.get("mixin", quilt.get("mixin"))
            if qmix is not None:
                meta["quilt_mixins"] = qmix

    manifest_version = ""
    for toml_path, loader in (("META-INF/neoforge.mods.toml", "NeoForge"), ("META-INF/mods.toml", "Forge")):
        info = infos.get(toml_path)
        if info is None:
            continue
        try:
            raw = _read_bytes(zf, info)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
            _add_warning(meta["parse_warnings"], f"{toml_path} 읽기 실패: {type(exc).__name__}")
            continue
        if raw is None:
            _add_warning(meta["parse_warnings"], f"{toml_path} 크기 초과로 건너뜀")
            continue
        text, invalid = _decode_utf8(raw)
        if invalid:
            _add_warning(meta["parse_warnings"], f"{toml_path} UTF-8이 아닌 바이트가 있어 대체 문자로 읽음")
        parsed = _parse_toml_mods(text or "")
        if not parsed:
            _add_warning(meta["parse_warnings"], f"{toml_path} 에서 [[mods]] 값을 찾지 못함")
            continue
        meta["loaders"].append(loader)
        meta["meta_files"].append(toml_path)
        if not meta["mod_id"] and parsed.get("modId"):
            meta["mod_id"] = parsed["modId"]
        if not meta["name"] and parsed.get("displayName"):
            meta["name"] = parsed["displayName"]
        if not meta["version"] and parsed.get("version"):
            meta["version"] = parsed["version"]
        if not meta["description"] and parsed.get("description"):
            meta["description"] = parsed["description"]

    if meta["version"] and "${file.jarVersion}" in meta["version"]:
        if not manifest_version:
            manifest_version = _read_manifest_version(zf, infos)
        if manifest_version:
            meta["version"] = meta["version"].replace("${file.jarVersion}", manifest_version)
            if "META-INF/MANIFEST.MF" not in meta["meta_files"]:
                meta["meta_files"].append("META-INF/MANIFEST.MF")
        else:
            _add_warning(meta["parse_warnings"], "version 의 ${file.jarVersion} 을 MANIFEST.MF 에서 찾지 못함")

    pack_meta, pack_err = _read_json_ex(zf, infos, "pack.mcmeta")
    if pack_err:
        _add_warning(meta["parse_warnings"], f"pack.mcmeta 파싱 실패: {pack_err}")
    if isinstance(pack_meta, dict):
        meta["meta_files"].append("pack.mcmeta")
        pack = pack_meta.get("pack")
        if isinstance(pack, dict):
            desc = pack.get("description")
            if not meta["description"] and desc:
                meta["description"] = str(desc) if isinstance(desc, str) else json.dumps(desc, ensure_ascii=False)

    if not meta["mod_id"]:
        meta["mod_id"] = _sanitize_identifier(jar_stem)
        meta["mod_id_source"] = "파일명에서 추정"
    if not meta["name"]:
        meta["name"] = jar_stem
    if not meta["loaders"]:
        meta["loaders"].append("미상(메타데이터 없음)")
    return meta


def _detect_mixins(zf, infos, fabric_mixins, extra_mixins=None):
    """Mixin 설정 파일과 클래스 수를 탐지합니다."""
    candidates = []
    seen = set()

    def _collect(src):
        if isinstance(src, str):
            candidates.append(src)
        elif isinstance(src, list):
            for item in src:
                if isinstance(item, str):
                    candidates.append(item)
                elif isinstance(item, dict) and isinstance(item.get("config"), str):
                    candidates.append(item["config"])

    _collect(fabric_mixins)
    _collect(extra_mixins)
    for name in infos:
        base = name.rsplit("/", 1)[-1].lower()
        if base.endswith(".json") and "mixins" in base and not name.startswith("assets/"):
            candidates.append(name)
    result = []
    for cand in candidates:
        cand_norm = str(cand).replace("\\", "/").lstrip("/")
        match = None
        if cand_norm in infos:
            match = cand_norm
        else:
            for name in infos:
                if name == cand_norm or name.endswith("/" + cand_norm):
                    match = name
                    break
        if match is None or match in seen:
            continue
        seen.add(match)
        data = _read_json(zf, infos, match)
        entry = {"file": match, "package": "", "mixins": [], "client": [], "server": [], "parse_ok": False}
        if isinstance(data, dict):
            entry["parse_ok"] = True
            entry["package"] = str(data.get("package") or "")
            for key in ("mixins", "client", "server"):
                val = data.get(key)
                if isinstance(val, list):
                    entry[key] = [str(x) for x in val if isinstance(x, str)]
        result.append(entry)
    return result


def _sanitize_fs_name(name):
    s = re.sub(r"[^A-Za-z0-9_.-]+", "_", str(name)).strip("._")
    return s or "mod"


def _sanitize_identifier(raw):
    s = re.sub(r"[^a-z0-9_./-]+", "_", str(raw).lower()).strip("._/")
    return s or "mod"


def _sanitize_asset_segment(seg):
    """Bedrock 리소스팩에서 안전한 소문자 경로 조각으로 정규화합니다."""
    s = re.sub(r"[^a-z0-9_.-]+", "_", str(seg).lower()).strip(" .")
    if not s:
        s = "_"
    if _is_windows_reserved(s):
        s = "_" + s
    return s


def _normalize_asset_relpath(rel):
    return "/".join(_sanitize_asset_segment(seg) for seg in str(rel).split("/") if seg not in ("", "."))


def _normalize_java_item_id(ns, stem):
    """Java 아이템 id 후보를 소문자·안전 문자로 정리합니다(공백/기호 → _)."""
    ns_n = re.sub(r"[^a-z0-9_.-]+", "_", str(ns).lower()) or "mod"
    stem_n = re.sub(r"[^a-z0-9_./-]+", "_", str(stem).lower()) or "item"
    return f"{ns_n}:{stem_n}"


def _normalize_bedrock_id(raw):
    """Geyser/Bedrock 식별자 정규화: ^[a-z0-9_.:-]+$ , minecraft 네임스페이스는 사용 불가."""
    if raw is None:
        return ""
    s = str(raw).strip().lower()
    if not s:
        return ""
    s = re.sub(r"[^a-z0-9_.:-]+", "_", s)
    s = re.sub(r"_+", "_", s)
    s = s.strip("_.-")
    if not s:
        return ""
    if ":" in s:
        parts = [p for p in s.split(":") if p]
        if len(parts) >= 2:
            ns = re.sub(r"_+", "_", parts[0]).strip("_.-") or "mod"
            path = re.sub(r"_+", "_", ":".join(parts[1:])).strip("_.-") or "item"
            s = ns + ":" + path
        else:
            s = "mod:" + (parts[0] if parts else "item")
    else:
        s = "mod:" + s
    if s.startswith("minecraft:"):
        return ""
    if not re.match(r"^[a-z0-9_.:-]+$", s):
        return ""
    return s


def _safe_join(root, rel):
    """root 하위의 안전한 절대 경로만 반환합니다(방어적 경로 검증)."""
    parts = [p for p in str(rel).split("/") if p not in ("", ".")]
    if not parts:
        raise ModArchiveError("빈 출력 경로")
    for p in parts:
        if p == ".." or ":" in p or "\x00" in p or _is_windows_reserved(p):
            raise ModArchiveError(f"안전하지 않은 출력 경로: {rel!r}")
    root_abs = os.path.abspath(root)
    dest = os.path.abspath(os.path.join(root_abs, *parts))
    if os.path.commonpath([root_abs, dest]) != root_abs:
        raise ModArchiveError(f"경로 탈출 차단: {rel!r}")
    return dest


def _check_asset_header(zf, info, ext):
    """(ok, 사유) 반환. 0바이트/손상된 파일 헤더를 스트리밍으로(16바이트만) 검사합니다."""
    ext = (ext or "").lower()
    if info is None:
        return False, "항목 없음"
    if int(info.file_size or 0) <= 0:
        return False, "0바이트 파일"
    try:
        with zf.open(info) as fp:
            head = fp.read(16)
    except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
        return False, f"읽기 실패({type(exc).__name__})"
    if not head:
        return False, "0바이트 파일"
    magic = ASSET_MAGIC.get(ext)
    if magic is not None:
        sig, label = magic
        if len(head) < len(sig) or not head.startswith(sig):
            return False, f"{label} 손상(헤더 불일치)"
    if ext == ".wav" and len(head) >= 12 and head[8:12] != b"WAVE":
        return False, "WAV 헤더 손상(WAVE 없음)"
    if ext == ".png" and len(head) >= 16 and head[12:16] != b"IHDR":
        return False, "PNG IHDR 청크 누락(손상)"
    return True, ""


def _sha256_file(path):
    h = hashlib.sha256()
    try:
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                h.update(chunk)
        return h.hexdigest()
    except OSError:
        return ""


def _locale_name(stem):
    low = stem.lower()
    if low == "en_pt":
        return "en_PT"
    parts = low.split("_")
    if len(parts) == 2 and len(parts[0]) == 2 and len(parts[1]) == 2:
        return f"{parts[0]}_{parts[1].upper()}"
    return stem


# ---------------------------------------------------------------------------
# 카테고리/등급 분석
# ---------------------------------------------------------------------------
def _scan_categories(class_names, zip_names):
    cats = {
        "mixins": [], "entity": [], "ai": [], "blockentity": [], "worldgen": [], "shader": [],
        "gui": [], "rendering": [], "networking": [], "commands": [], "config": [], "client": [],
        "loot": [], "advancements": [], "tags": [],
    }

    def add(cat, sample):
        bucket = cats[cat]
        if len(bucket) < 5 and sample not in bucket:
            bucket.append(sample)

    for cname in class_names:
        low = cname.lower()
        base = low.rsplit("/", 1)[-1]
        if "/entity/" in low or base.endswith("entity.class"):
            add("entity", cname)
        if "/ai/" in low or "/goal/" in low or base.endswith("goal.class") or "/brain/" in low \
                or "/pathfind" in low or "/navigation/" in low or base.endswith("sensor.class"):
            add("ai", cname)
        if "blockentity" in low or "tileentity" in low:
            add("blockentity", cname)
        if "worldgen" in low or "biomemodifier" in low or "/feature/" in low or base.endswith("feature.class") \
                or "placedfeature" in low or "structureprocessor" in low or "structurepiece" in low:
            add("worldgen", cname)
        if "/shader" in low or "shader" in base:
            add("shader", cname)
        if "/gui/" in low or "/screen/" in low or base.endswith("screen.class") or base.endswith("menu.class") \
                or "/hud" in low or "/overlay/" in low or "/widget/" in low:
            add("gui", cname)
        if "/render/" in low or "/renderer/" in low or base.endswith("renderer.class") \
                or "entitymodel" in low or "modellayer" in low or "/client/render" in low:
            add("rendering", cname)
        if "/network/" in low or base.endswith("packet.class") or "payload" in low or "networkhandler" in low:
            add("networking", cname)
        if "/command/" in low or base.endswith("command.class"):
            add("commands", cname)
        if "/config/" in low or base.endswith("config.class") or "configscreen" in low or "/modmenu/" in low:
            add("config", cname)
        if "/client/" in low or base.endswith("client.class") or "clientmodinitializer" in low:
            add("client", cname)

    for name in zip_names:
        low = name.lower()
        if low.endswith((".fsh", ".vsh", ".glsl", ".vert", ".frag")) or "/shaders/" in low:
            add("shader", name)
        if low.startswith("data/"):
            if "/worldgen/" in low or "/structures/" in low:
                add("worldgen", name)
            if "/loot_tables/" in low:
                add("loot", name)
            if "/advancements/" in low:
                add("advancements", name)
            if "/tags/" in low:
                add("tags", name)
    return {k: v for k, v in cats.items() if v}


def _classify_grade(class_count, cats):
    heavy = [c for c in HEAVY_CATEGORIES if c in cats]
    reasons = [f"클래스 파일 {class_count}개"]
    if heavy:
        reasons.append("핵심 코드 카테고리 감지: " + ", ".join(CATEGORY_LABELS.get(c, c) for c in heavy))
    if class_count == 0:
        return GRADE_ASSET, reasons + ["*.class 파일이 없어 코드 변환이 필요 없는 자산형 모드/팩입니다."]
    if heavy or class_count >= 40:
        return GRADE_CODE, reasons + ["코드(로직) 재구현 없이는 Bedrock에서 같은 기능을 쓸 수 없습니다."]
    return GRADE_MIXED, reasons + ["자산은 추출 가능하지만 코드 기능은 서버 플러그인 등으로 재구현해야 합니다."]


# ---------------------------------------------------------------------------
# 자산 추출: 텍스처/언어/사운드/모델/레시피
# ---------------------------------------------------------------------------
def _package_stats(class_names, infos):
    pk = {}
    total_bytes = 0
    for c in class_names:
        pkg = c.rsplit("/", 1)[0].replace("/", ".") if "/" in c else "(default)"
        ent = pk.setdefault(pkg, {"package": pkg, "classes": 0, "bytes": 0})
        ent["classes"] += 1
        info = infos.get(c)
        if info is not None:
            size = int(info.file_size or 0)
            ent["bytes"] += size
            total_bytes += size
    out = sorted(pk.values(), key=lambda e: (-e["bytes"], e["package"]))[:25]
    return out, total_bytes


def _extract_class_clues(zf, infos, class_names, max_items=60, limit_chars=2200):
    """*.class 바이트코드 대신, 상수풀에서 보이는 식별자 모양의 짧은 ASCII 문자열만 단서로 뽑습니다."""
    clues = []
    seen = set()
    total = 0
    skip_prefixes = (
        "java/", "javax/", "sun/", "ljav", "org/objectweb", "com/google", "net/minecraft",
        "org/apache", "io/netty", "com/mojang", "org/spongepowered", "org/jetbrains",
    )
    id_re = re.compile(r"^[a-z0-9_.\-]+:[a-z0-9_./\-]+$")
    dotted_re = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+){1,5}$")
    for name in class_names[:80]:
        info = infos.get(name)
        if info is None or info.file_size > 64 * 1024:
            continue
        try:
            raw = _read_bytes(zf, info)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError):
            continue
        if not raw:
            continue
        for m in re.finditer(rb"[\x20-\x7e]{6,60}", raw):
            s = m.group(0).decode("ascii", errors="ignore").strip()
            if not s or s in seen:
                continue
            low = s.lower()
            if low.startswith(skip_prefixes) or s.endswith(".class"):
                continue
            if not (id_re.match(s) or dotted_re.match(s)):
                continue
            seen.add(s)
            clues.append(s)
            total += len(s) + 3
            if len(clues) >= max_items or total >= limit_chars:
                return clues
    return clues


def _collect_structure(zf, infos, class_names):
    packages, class_bytes_total = _package_stats(class_names, infos)
    return {
        "packages": packages,
        "class_samples": sorted(class_names)[:120],
        "class_bytes_total": class_bytes_total,
        "string_clues": _extract_class_clues(zf, infos, sorted(class_names)),
    }


class _Budget:
    def __init__(self, limit):
        self.limit = limit
        self.used = 0

    def take(self, size):
        if self.used + size > self.limit:
            raise ExtractBudgetExceeded(f"자산 추출 총량 상한({self.limit // (1024 * 1024)}MB) 초과")
        self.used += size


def _extract_textures(zf, infos, rp_root, stats, budget, pack_name):
    item_data = {}
    terrain_data = {}
    namespaces = set()
    used_lower = {}
    textures_root = os.path.join(rp_root, "textures")
    for name, info in infos.items():
        m = re.match(r"^assets/([^/]+)/textures/(.+)$", name)
        if not m:
            continue
        ns_raw, rel_raw = m.group(1), m.group(2)
        ext = os.path.splitext(rel_raw)[1].lower()
        if ext not in TEXTURE_EXTS:
            continue
        # 0바이트/손상된 PNG·JPG 헤더는 스트리밍으로 먼저 걸러냅니다.
        ok, reason = _check_asset_header(zf, info, ext)
        if not ok:
            _add_warning(stats["texture_errors"], f"{name}: {reason}")
            continue
        ns = _sanitize_asset_segment(ns_raw)
        rel = _normalize_asset_relpath(rel_raw)
        if not rel:
            _add_warning(stats["texture_errors"], f"{name}: 정규화 후 빈 경로")
            continue
        dst_rel = rel if ns == "minecraft" else f"{ns}/{rel}"
        low_key = dst_rel.lower()
        if low_key in used_lower and used_lower[low_key] != name:
            _add_warning(stats["texture_collisions"], f"{name} → {dst_rel} (먼저 {used_lower[low_key]} 가 사용)")
            stem, e = os.path.splitext(dst_rel)
            n = 2
            while (stem + f"_{n}" + e).lower() in used_lower:
                n += 1
            dst_rel = stem + f"_{n}" + e
        used_lower[dst_rel.lower()] = name
        budget.take(info.file_size)
        dst = _safe_join(textures_root, dst_rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        try:
            with zf.open(info) as src, open(dst, "wb") as out:
                shutil.copyfileobj(src, out, 1024 * 256)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
            _add_warning(stats["texture_errors"], f"{name}: 쓰기 실패({type(exc).__name__})")
            continue
        stats["textures"] += 1
        namespaces.add(ns)
        # 충돌로 접미사(_2 등)가 붙은 dst_rel 기준으로 키를 만들어 아틀라스 키 덮어쓰기를 막습니다.
        rel_final = dst_rel[len(ns) + 1:] if (ns != "minecraft" and dst_rel.startswith(ns + "/")) else dst_rel
        stem = os.path.splitext(rel_final)[0]
        key_stem = os.path.basename(stem)
        first_dir = stem.split("/")[0] if "/" in stem else ""
        tex_key = key_stem if ns == "minecraft" else f"{ns}:{key_stem}"
        tex_path = "textures/" + os.path.splitext(dst_rel)[0]
        if first_dir in ("item", "items"):
            item_data[tex_key] = {"textures": [tex_path]}
        elif first_dir in ("block", "blocks"):
            terrain_data[tex_key] = {"textures": [tex_path]}
    if item_data:
        with open(os.path.join(rp_root, "textures", "item_texture.json"), "w", encoding="utf-8") as f:
            json.dump(
                {"resource_pack_name": pack_name, "texture_name": "atlas.items", "texture_data": item_data},
                f, ensure_ascii=False, indent=2,
            )
    if terrain_data:
        with open(os.path.join(rp_root, "textures", "terrain_texture.json"), "w", encoding="utf-8") as f:
            json.dump(
                {
                    "resource_pack_name": pack_name,
                    "texture_name": "atlas.terrain",
                    "padding": 8,
                    "num_mip_levels": 4,
                    "texture_data": terrain_data,
                },
                f, ensure_ascii=False, indent=2,
            )
    stats["item_textures"] = len(item_data)
    stats["terrain_textures"] = len(terrain_data)
    stats["texture_namespaces"] = sorted(namespaces)
    stats["item_texture_keys"] = sorted(item_data.keys())[:80]
    stats["terrain_texture_keys"] = sorted(terrain_data.keys())[:80]


_LANG_KEY_BAD_RE = re.compile(r"[=\r\n\x00-\x1f]")


def _extract_lang(zf, infos, rp_root, stats):
    merged = {}
    scanned = 0
    for name, info in infos.items():
        m = re.match(r"^assets/([^/]+)/lang/([^/]+)\.json$", name)
        if not m:
            continue
        ns, stem = m.group(1), m.group(2)
        scanned += 1
        try:
            raw = _read_bytes(zf, info)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
            stats["lang_errors"].append(f"{ns}/{stem}.json: 읽기 실패({type(exc).__name__})")
            continue
        if raw is None:
            stats["lang_errors"].append(f"{ns}/{stem}.json: 크기 초과")
            continue
        text, invalid = _decode_utf8(raw)
        if invalid:
            _add_warning(stats["non_utf8_files"], f"{name}: UTF-8이 아닌 바이트를 대체 문자로 읽음")
        data, err = _parse_json_bytes(raw)
        if err:
            stats["lang_errors"].append(f"{ns}/{stem}.json: {err}")
            continue
        if not isinstance(data, dict):
            stats["lang_errors"].append(f"{ns}/{stem}.json: JSON 최상위가 객체가 아님")
            continue
        locale = _locale_name(stem)
        bucket = merged.setdefault(locale, {})
        for k, v in data.items():
            if not isinstance(k, str) or not isinstance(v, str):
                continue
            if not k.strip() or _LANG_KEY_BAD_RE.search(k):
                stats["lang_skipped_keys"] += 1
                continue
            if k not in bucket:
                if len(bucket) >= MAX_LANG_ENTRIES_PER_LOCALE:
                    stats["lang_skipped_keys"] += 1
                    continue
                bucket[k] = v.replace("\r\n", "\\n").replace("\n", "\\n")
    if merged:
        texts_dir = os.path.join(rp_root, "texts")
        os.makedirs(texts_dir, exist_ok=True)
        for locale in sorted(merged):
            entries = merged[locale]
            fname = _sanitize_fs_name(locale) + ".lang"
            with open(os.path.join(texts_dir, fname), "w", encoding="utf-8", newline="\n") as f:
                for k in sorted(entries):
                    f.write(f"{k}={entries[k]}\n")
            stats["lang_files"].append(locale)
            stats["lang_entries"] += len(entries)
    stats["lang_scanned"] = scanned


def _sanitize_sound_event(event):
    s = re.sub(r"[^a-z0-9_.-]+", "_", str(event).lower()).strip("_.-")
    return s


def _extract_sounds(zf, infos, rp_root, stats, budget):
    sound_index = {}
    used_lower = {}
    sounds_root = os.path.join(rp_root, "sounds")
    for name, info in infos.items():
        m = re.match(r"^assets/([^/]+)/sounds/(.+)$", name)
        if not m:
            continue
        ns_raw, rel_raw = m.group(1), m.group(2)
        ext = os.path.splitext(rel_raw)[1].lower()
        if ext not in SOUND_EXTS:
            continue
        ok, reason = _check_asset_header(zf, info, ext)
        if not ok:
            _add_warning(stats["sound_errors"], f"{name}: {reason}")
            continue
        ns = _sanitize_asset_segment(ns_raw)
        rel = _normalize_asset_relpath(rel_raw)
        if not rel:
            _add_warning(stats["sound_errors"], f"{name}: 정규화 후 빈 경로")
            continue
        dst_rel = rel if ns == "minecraft" else f"{ns}/{rel}"
        low_key = dst_rel.lower()
        if low_key in used_lower and used_lower[low_key] != name:
            _add_warning(stats["sound_errors"], f"{name} → {dst_rel} 경로 충돌(먼저 {used_lower[low_key]} 가 사용)")
            stem, e = os.path.splitext(dst_rel)
            n = 2
            while (stem + f"_{n}" + e).lower() in used_lower:
                n += 1
            dst_rel = stem + f"_{n}" + e
        used_lower[dst_rel.lower()] = name
        budget.take(info.file_size)
        dst = _safe_join(sounds_root, dst_rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        try:
            with zf.open(info) as src, open(dst, "wb") as out:
                shutil.copyfileobj(src, out, 1024 * 256)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
            _add_warning(stats["sound_errors"], f"{name}: 쓰기 실패({type(exc).__name__})")
            continue
        stats["sound_files"] += 1
        sound_index["sounds/" + os.path.splitext(dst_rel)[0]] = True

    definitions = {}
    unresolved = []
    for name, info in infos.items():
        m = re.match(r"^assets/([^/]+)/sounds\.json$", name)
        if not m:
            continue
        ns = m.group(1)
        try:
            raw = _read_bytes(zf, info)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
            stats["sound_errors"].append(f"{ns}/sounds.json: 읽기 실패({type(exc).__name__})")
            continue
        if raw is None:
            stats["sound_errors"].append(f"{ns}/sounds.json: 크기 초과")
            continue
        text, invalid = _decode_utf8(raw)
        if invalid:
            _add_warning(stats["non_utf8_files"], f"{name}: UTF-8이 아닌 바이트를 대체 문자로 읽음")
        data, err = _parse_json_bytes(raw)
        if err:
            stats["sound_errors"].append(f"{ns}/sounds.json: {err}")
            continue
        if not isinstance(data, dict):
            continue
        for event, ev_info in data.items():
            if not isinstance(ev_info, dict):
                continue
            ev_key = _sanitize_sound_event(event)
            if not ev_key:
                stats["sound_errors"].append(f"{ns}/sounds.json: 빈 이벤트 이름 건너뜀")
                continue
            cat = ev_info.get("category", "neutral")
            if not isinstance(cat, str) or not cat:
                cat = "neutral"
            sounds = []
            entries = ev_info.get("sounds")
            if not isinstance(entries, list):
                continue
            for entry in entries:
                if isinstance(entry, dict):
                    s_name = entry.get("name")
                elif isinstance(entry, str):
                    s_name = entry
                else:
                    s_name = None
                if not isinstance(s_name, str) or not s_name:
                    continue
                if ":" in s_name:
                    s_ns, s_path = s_name.split(":", 1)
                else:
                    s_ns, s_path = "minecraft", s_name
                s_ns_n = _sanitize_asset_segment(s_ns)
                s_path_n = _normalize_asset_relpath(s_path)
                rel = s_path_n if s_ns_n == "minecraft" else f"{s_ns_n}/{s_path_n}"
                key = "sounds/" + rel
                if key in sound_index:
                    if not any(x.get("name") == key for x in sounds):
                        sounds.append({"name": key})
                else:
                    if len(unresolved) < 30:
                        unresolved.append(f"{ev_key} -> {key}")
            if sounds:
                definitions[ev_key] = {"category": cat, "sounds": sounds}
    if definitions:
        os.makedirs(os.path.join(rp_root, "sounds"), exist_ok=True)
        with open(os.path.join(rp_root, "sounds", "sound_definitions.json"), "w", encoding="utf-8") as f:
            json.dump(
                {"format_version": "1.14.0", "sound_definitions": {k: definitions[k] for k in sorted(definitions)}},
                f, ensure_ascii=False, indent=2,
            )
        stats["sound_events"] = len(definitions)
    stats["sound_unresolved"] = unresolved[:30]
    stats["sound_event_names"] = sorted(definitions.keys())[:40]


def _collect_cmd_values_from_model(data):
    """Java 아이템 모델(overrides) / 아이템 정의(cases) JSON에서 custom_model_data 값을 찾습니다."""
    out = []
    if not isinstance(data, dict):
        return out
    overrides = data.get("overrides")
    if isinstance(overrides, list):
        for o in overrides[:500]:
            if not isinstance(o, dict):
                continue
            pred = o.get("predicate")
            if isinstance(pred, dict) and "custom_model_data" in pred:
                v = pred.get("custom_model_data")
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    out.append(int(v))
    model = data.get("model")
    if isinstance(model, dict):
        prop = str(model.get("property") or "")
        if "custom_model_data" in prop:
            cases = model.get("cases")
            if isinstance(cases, list):
                for c in cases[:500]:
                    if not isinstance(c, dict):
                        continue
                    when = c.get("when")
                    if isinstance(when, (int, float)) and not isinstance(when, bool):
                        out.append(int(when))
                    elif isinstance(when, str) and when.strip().lstrip("-").isdigit():
                        out.append(int(when.strip()))
    return out


def _extract_models(zf, infos, rp_root, mod_folder, meta, stats, mod_id):
    """models/item|block/*.json, items/*.json 을 찾아 Geyser 커스텀 매핑 v2 초안을 만듭니다.

    Bedrock 식별자 정규화(^[a-z0-9_.:-]+$), 이름 충돌 자동 해결, custom_model_data 중복 검사를 함께 합니다.
    """
    item_entries = {}
    block_model_list = []
    skipped_vanilla = []
    model_errors = stats["model_errors"]
    item_file_count = 0
    checked = 0
    for name in sorted(infos.keys()):
        m_item = re.match(r"^assets/([^/]+)/models/item/([^/]+)\.json$", name)
        m_block = re.match(r"^assets/([^/]+)/models/block/([^/]+)\.json$", name)
        m_idef = re.match(r"^assets/([^/]+)/items/([^/]+)\.json$", name)
        if not (m_item or m_idef or m_block):
            continue
        if checked >= MAX_MODEL_FILES:
            _add_warning(model_errors, f"모델 파일 검사 상한({MAX_MODEL_FILES}개) 초과 - 나머지는 생략")
            break
        checked += 1
        m = m_item or m_idef or m_block
        ns, stem = m.group(1), m.group(2)
        java_id = _normalize_java_item_id(ns, stem)
        data, err = _read_json_ex(zf, infos, name)
        if err:
            _add_warning(model_errors, f"{name}: {err}")
        if m_block:
            block_model_list.append(java_id)
            continue
        item_file_count += 1
        ent = item_entries.setdefault(java_id, {"sources": [], "cmd": []})
        ent["sources"].append(name)
        if isinstance(data, dict):
            for v in _collect_cmd_values_from_model(data):
                ent["cmd"].append((v, name))
    stats["item_models"] = item_file_count
    stats["item_ids"] = len(item_entries)
    stats["block_models"] = len(block_model_list)
    stats["model_list"] = sorted(item_entries.keys())[:60]
    stats["block_model_list"] = sorted(set(block_model_list))[:60]

    items_map = {}
    used_bedrock = {}
    cmd_report = {}
    collisions = stats["mapping_collisions"]
    cmd_dups = stats["mapping_cmd_duplicates"]
    for java_id in sorted(item_entries):
        ent = item_entries[java_id]
        srcs = ent["sources"]
        if len(srcs) > 1:
            _add_warning(collisions, f"같은 아이템 모델 중복 정의 통합: {java_id} ← {', '.join(srcs[:4])}")
        if java_id.split(":", 1)[0] == "minecraft":
            skipped_vanilla.append(java_id)
            continue
        ident = _normalize_bedrock_id(java_id)
        if not ident:
            _add_warning(model_errors, f"Bedrock 식별자로 정규화할 수 없어 매핑에서 제외: {java_id}")
            continue
        base = ident
        n = 2
        while ident in used_bedrock and used_bedrock[ident] != java_id:
            ident = f"{base}_{n}"
            n += 1
        if ident != base:
            _add_warning(
                collisions,
                f"이름 충돌 자동 해결: {java_id} → {ident} (원래 {base} 는 {used_bedrock.get(base)} 가 사용)",
            )
        used_bedrock[ident] = java_id
        per_value = {}
        for v, src in ent["cmd"]:
            per_value.setdefault(v, []).append(src)
        cmd_vals = sorted(per_value.keys())
        if cmd_vals:
            cmd_report[ident] = cmd_vals[:100]
            for v in cmd_vals:
                if len(per_value[v]) > 1:
                    _add_warning(
                        cmd_dups,
                        f"{ident} custom_model_data={v} 중복 정의({', '.join(per_value[v][:3])}) - 하나로 통합",
                    )
        items_map[java_id] = [
            {
                "type": "definition",
                "model": ident,
                "bedrock_identifier": ident,
            }
        ]

    stats["mapping_custom_model_data"] = cmd_report
    mapping_path = None
    if items_map:
        mapping = {"format_version": 2, "items": items_map}
        mapping_path = os.path.join(mod_folder, "geyser_custom_mappings_draft.json")
        with open(mapping_path, "w", encoding="utf-8") as f:
            json.dump(mapping, f, ensure_ascii=False, indent=2)
    stats["mapping_entries"] = sum(len(v) for v in items_map.values())
    stats["mapping_skipped_vanilla"] = skipped_vanilla

    # 변환 불가/제한 안내 노트
    notes = [
        "Geyser 커스텀 매핑 초안 (자동 생성) - 반드시 검토 후 사용하세요",
        "=" * 60,
        "",
        "[이 파일이 근거로 삼은 공식 문서]",
        "- Custom Items v2: https://geysermc.org/wiki/geyser/custom-items/",
        "  (root: format_version 2, items: {java item id: [definition...]})",
        "- Custom Content: https://geysermc.org/wiki/geyser/custom-content/",
        "- Resource Packs: https://geysermc.org/wiki/geyser/packs/",
        "",
        "[설치 위치와 조건]",
        "- 매핑 파일은 server/plugins/Geyser-Spigot/custom_mappings/ 폴더에 넣습니다. (이 도구는 자동 복사하지 않음)",
        "- Geyser config.yml 의 gameplay.enable-custom-content 가 true 여야 합니다.",
        "- Bedrock 리소스팩(rp 폴더 / *_RP_draft.mcpack)도 Geyser packs 폴더에 함께 있어야 보입니다.",
        "",
        "[같은 폴더의 초안 파일]",
        f"- geyser_custom_mappings_draft.json : items {stats['mapping_entries']}개 (모델 파일명 기준 추정)",
        "- normalized_assets.json : 텍스처/모델/블록상태/사운드/언어 정규화 요약",
        "",
        "[주의사항]",
        "1. 이 초안의 item 키와 model, bedrock_identifier 는 모드 jar 안의 모델 파일명(assets/<ns>/models/item/*.json,",
        "   assets/<ns>/items/*.json)에서 추정한 것입니다. 실제 Java 아이템 등록 ID·item_model 컴포넌트·custom_model_data 와",
        "   다를 수 있으므로 반드시 모드 소스/문서와 대조하세요.",
        "2. bedrock_identifier 는 minecraft 네임스페이스를 쓸 수 없고 소문자 [a-z0-9_.:-] 만 쓸 수 있어 자동 정규화했습니다.",
        "3. Bedrock 커스텀 아이템은 리소스팩에 items/<id>.json 정의와 텍스처가 필요합니다. 이 도구는 textures/item_texture.json,",
        "   terrain_texture.json 초안까지 만들지만 Bedrock items/*.json(display_name, 아이콘, 컴포넌트 등)은 만들지 않습니다.",
        "4. 초안 JSON에는 주석을 넣지 않기 위해 안내를 이 파일로 분리했습니다. Geyser 로그에 매핑 오류가 나면",
        "   해당 항목을 지우거나 수정해야 하며, 잘못된 매핑을 그대로 넣으면 Bedrock 접속/아이템 표시가 깨질 수 있습니다.",
        "5. minecraft 네임스페이스 모델(바닐라 오버라이드)은 매핑 초안에서 제외했습니다: "
        + (", ".join(skipped_vanilla[:10]) if skipped_vanilla else "없음"),
        "6. custom_model_data 로 나뉘는 변형 모델은 하나의 정의로 합쳐 두었습니다. 변형별 매핑은 수동으로 나눠야 합니다.",
        "",
        "[이름 충돌 자동 해결 기록]"
        ,
    ]
    if collisions:
        notes.extend(f"- {c}" for c in collisions[:30])
    else:
        notes.append("- 없음")
    notes.extend([
        "",
        "[custom_model_data 감지]",
    ])
    if cmd_report:
        for k in sorted(cmd_report)[:30]:
            notes.append(f"- {k}: {', '.join(str(v) for v in cmd_report[k][:20])}")
    else:
        notes.append("- 없음")
    notes.extend([
        "",
        "[블록 모델]",
        "- 발견된 블록 모델: " + (", ".join(block_model_list[:30]) if block_model_list else "없음"),
        "- 블록 상태(blockstates) 파싱: " + str(stats.get("blockstates", 0)) + "개 (정규화 요약 normalized_assets.json 참고)",
        "  Geyser 커스텀 블록 매핑은 별도 스키마가 필요해 초안을 만들지 않았습니다.",
        "",
    ])
    with open(os.path.join(mod_folder, "geyser_custom_mappings_README.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(notes))
    return mapping_path


def _extract_blockstates(zf, infos, stats):
    """assets/*/blockstates/*.json 을 파싱해 정규화 요약을 남깁니다(변환 불가, 참고용)."""
    items = []
    errors = stats["blockstate_errors"]
    checked = 0
    for name in sorted(infos.keys()):
        m = re.match(r"^assets/([^/]+)/blockstates/([^/]+)\.json$", name)
        if not m:
            continue
        if checked >= MAX_MODEL_FILES:
            _add_warning(errors, f"블록상태 파일 검사 상한({MAX_MODEL_FILES}개) 초과 - 나머지는 생략")
            break
        checked += 1
        ns, stem = m.group(1), m.group(2)
        data, err = _read_json_ex(zf, infos, name)
        if err:
            _add_warning(errors, f"{name}: {err}")
            continue
        if not isinstance(data, dict):
            continue
        variants = data.get("variants")
        multipart = data.get("multipart")
        items.append(
            {
                "id": f"{ns.lower()}:{stem.lower()}",
                "variants": len(variants) if isinstance(variants, dict) else 0,
                "multipart": len(multipart) if isinstance(multipart, list) else 0,
            }
        )
    stats["blockstates"] = len(items)
    stats["blockstate_list"] = items[:MAX_ASSET_LIST]
    return items


def _write_normalized_assets(mod_folder, stats):
    """자산 정규화 요약 JSON을 모드 출력 폴더에 기록합니다."""
    doc = {
        "notice": "Java 자산을 Bedrock 초안으로 정리한 목록입니다. 코드/동작은 변환되지 않았고 인게임 검증이 필요합니다.",
        "textures": {
            "copied": stats["textures"],
            "item_atlas": stats["item_textures"],
            "terrain_atlas": stats["terrain_textures"],
            "namespaces": stats["texture_namespaces"],
            "errors": stats["texture_errors"][:MAX_ASSET_LIST],
            "collisions": stats["texture_collisions"][:MAX_ASSET_LIST],
        },
        "models": {
            "item_ids": stats.get("item_ids", 0),
            "item": stats["model_list"],
            "block": stats["block_model_list"],
            "errors": stats["model_errors"][:MAX_ASSET_LIST],
        },
        "blockstates": stats.get("blockstate_list", []),
        "blockstate_errors": stats["blockstate_errors"][:MAX_ASSET_LIST],
        "sounds": {
            "files": stats["sound_files"],
            "events": stats["sound_events"],
            "events_sample": stats["sound_event_names"],
            "unresolved": stats["sound_unresolved"],
            "errors": stats["sound_errors"][:MAX_ASSET_LIST],
        },
        "lang": {
            "locales": stats["lang_files"],
            "entries": stats["lang_entries"],
            "skipped_keys": stats.get("lang_skipped_keys", 0),
            "errors": stats["lang_errors"][:MAX_ASSET_LIST],
        },
        "recipes": {
            "converted": len(stats["recipes_converted"]),
            "skipped": len(stats["recipes_skipped"]),
        },
        "mapping": {
            "entries": stats["mapping_entries"],
            "collisions": stats["mapping_collisions"][:MAX_ASSET_LIST],
            "custom_model_data": stats.get("mapping_custom_model_data", {}),
        },
        "warnings": stats.get("non_utf8_files", [])[:MAX_ASSET_LIST],
    }
    path = os.path.join(mod_folder, "normalized_assets.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
    return path


def _java_result_to_obj(result, count_hint=None):
    """Java 결과(문자열 / {item,count} / {id,count})를 Bedrock 형태로 바꿉니다."""
    if isinstance(result, str):
        item = result
        count = count_hint if count_hint is not None else 1
    elif isinstance(result, dict):
        item = result.get("item") if isinstance(result.get("item"), str) else result.get("id")
        if not isinstance(item, str):
            return None
        count = result.get("count", count_hint if count_hint is not None else 1)
    else:
        return None
    try:
        count = int(count)
    except (TypeError, ValueError):
        count = 1
    return {"item": item, "count": max(1, count)}


def _java_ingredient_to_item(ing):
    """단일 아이템 재료만 변환. 태그/복수 선택지는 None 반환 (최신 버전의 문자열 재료 포함)."""
    if isinstance(ing, str):
        return ing
    if isinstance(ing, dict):
        item = ing.get("item")
        return item if isinstance(item, str) else None
    return None


def _ingredient_skip_reason(ing):
    if isinstance(ing, list):
        return "재료 복수 선택지(배열)는 초안 미지원"
    if isinstance(ing, dict) and "tag" in ing and "item" not in ing:
        return "태그 재료(#tag)는 초안 미지원"
    if _java_ingredient_to_item(ing) is None:
        return "재료 형식이 단일 아이템이 아님"
    return None


def _convert_recipe(ns, stem, data):
    """Java 레시피 JSON 1건 -> (bedrock_recipe_dict | None, skip_reason | None, java_type).

    지원: crafting_shaped, crafting_shapeless, smelting, blasting, smoking, campfire_cooking, stonecutting.
    """
    if not isinstance(data, dict):
        return None, "JSON 최상위가 객체가 아님", "(알 수 없음)"
    jtype = str(data.get("type") or "")
    base_type = jtype[10:] if jtype.startswith("minecraft:") else jtype
    rid = f"{_sanitize_identifier(ns)}:{_sanitize_identifier(stem)}"
    if base_type == "crafting_shaped":
        pattern = data.get("pattern")
        key = data.get("key")
        res = _java_result_to_obj(data.get("result"))
        if not isinstance(pattern, list) or not pattern or not all(isinstance(r, str) for r in pattern):
            return None, "pattern 형식 오류", jtype
        if len(pattern) > 3 or any(len(r) > 3 for r in pattern):
            return None, "pattern 이 3x3을 넘어 Bedrock 제작대에 맞지 않음", jtype
        if not isinstance(key, dict) or not key or res is None:
            return None, "key/result 형식 오류", jtype
        bkey = {}
        for ch, ing in key.items():
            reason = _ingredient_skip_reason(ing)
            if reason:
                return None, reason, jtype
            bkey[str(ch)] = {"item": _java_ingredient_to_item(ing)}
        recipe = {
            "format_version": "1.12",
            "minecraft:recipe_shaped": {
                "description": {"identifier": rid},
                "tags": ["crafting_table"],
                "pattern": list(pattern),
                "key": bkey,
                "result": res,
            },
        }
        return recipe, None, jtype
    if base_type == "crafting_shapeless":
        ings = data.get("ingredients")
        res = _java_result_to_obj(data.get("result"))
        if not isinstance(ings, list) or not ings or res is None:
            return None, "ingredients/result 형식 오류", jtype
        if len(ings) > 9:
            return None, "재료가 9개를 넘어 Bedrock 제작대에 맞지 않음", jtype
        bings = []
        for ing in ings:
            reason = _ingredient_skip_reason(ing)
            if reason:
                return None, reason, jtype
            bings.append({"item": _java_ingredient_to_item(ing)})
        recipe = {
            "format_version": "1.12",
            "minecraft:recipe_shapeless": {
                "description": {"identifier": rid},
                "tags": ["crafting_table"],
                "ingredients": bings,
                "result": res,
            },
        }
        return recipe, None, jtype
    cooking_tags = {
        "smelting": "furnace",
        "blasting": "blast_furnace",
        "smoking": "smoker",
        "campfire_cooking": "campfire",
    }
    if base_type in cooking_tags:
        ing = data.get("ingredient")
        res = _java_result_to_obj(data.get("result"))
        if res is None:
            return None, "result 형식 오류", jtype
        reason = _ingredient_skip_reason(ing)
        if reason:
            return None, reason, jtype
        if res["count"] > 1:
            return None, "제련 결과 개수(>1)는 Bedrock recipe_furnace 가 지원하지 않음", jtype
        recipe = {
            "format_version": "1.12",
            "minecraft:recipe_furnace": {
                "description": {"identifier": rid},
                "tags": [cooking_tags[base_type]],
                "input": _java_ingredient_to_item(ing),
                "output": res["item"],
            },
        }
        return recipe, None, jtype
    if base_type == "stonecutting":
        ing = data.get("ingredient")
        res = _java_result_to_obj(data.get("result"), count_hint=data.get("count", 1))
        if res is None:
            return None, "result 형식 오류", jtype
        reason = _ingredient_skip_reason(ing)
        if reason:
            return None, reason, jtype
        # Bedrock 현재 문서의 stonecutter 레시피는 recipe_shapeless + tags ["stonecutter"] 입니다.
        recipe = {
            "format_version": "1.12",
            "minecraft:recipe_shapeless": {
                "description": {"identifier": rid},
                "tags": ["stonecutter"],
                "ingredients": [{"item": _java_ingredient_to_item(ing)}],
                "result": res,
            },
        }
        return recipe, None, jtype
    if base_type.startswith("crafting_special"):
        return None, "특수 제작(crafting_special)은 데이터 기반 변환 불가", jtype
    if jtype.startswith("minecraft:"):
        return None, f"지원 범위 밖 표준 타입({jtype}) - 수동 변환 필요", jtype
    return None, f"커스텀 serializer(비표준 레시피: {jtype or 'type 없음'})", jtype


def _extract_recipes(zf, infos, bp_root, stats):
    recipes_dir = os.path.join(bp_root, "recipes")
    converted = []
    skipped = []
    used_out = {}
    for name in sorted(infos.keys()):
        m = re.match(r"^data/([^/]+)/(recipes|recipe)/([^/]+)\.json$", name)
        if not m:
            continue
        ns, stem = m.group(1), m.group(3)
        data, err = _read_json_ex(zf, infos, name)
        if data is None or err:
            skipped.append({"file": name, "type": "(알 수 없음)", "reason": "JSON 파싱 실패" + (f": {err}" if err else "")})
            continue
        recipe, reason, jtype = _convert_recipe(ns, stem, data)
        if recipe is None:
            skipped.append({"file": name, "type": jtype or "(없음)", "reason": reason or "변환 불가"})
            continue
        out_name = _sanitize_fs_name(stem) + ".json"
        if out_name in used_out:
            prev_name = used_out[out_name]
            stem_base = _sanitize_fs_name(stem)
            n = 2
            while f"{stem_base}_{n}.json" in used_out:
                n += 1
            out_name = f"{stem_base}_{n}.json"
            _add_warning(stats["recipe_warnings"], f"레시피 출력 파일명 충돌: {name} → {out_name} (먼저 {prev_name})")
        used_out[out_name] = name
        os.makedirs(recipes_dir, exist_ok=True)
        with open(_safe_join(recipes_dir, out_name), "w", encoding="utf-8") as f:
            json.dump(recipe, f, ensure_ascii=False, indent=2)
        rkey = [k for k in recipe.keys() if k.startswith("minecraft:")][0]
        converted.append(
            {
                "source": name,
                "output": f"recipes/{out_name}",
                "java_type": jtype,
                "bedrock_type": rkey,
                "identifier": recipe[rkey]["description"]["identifier"],
            }
        )
    stats["recipes_converted"] = converted
    stats["recipes_skipped"] = skipped
    return converted, skipped


def _build_manifest(kind, name, description):
    return {
        "format_version": 2,
        "header": {
            "name": name,
            "description": description,
            "uuid": str(uuid.uuid4()),
            "version": [1, 0, 0],
            "min_engine_version": [1, 20, 0],
        },
        "modules": [
            {
                "type": kind,
                "uuid": str(uuid.uuid4()),
                "version": [1, 0, 0],
            }
        ],
    }


def _prepare_pack_icon(dst_path):
    for cand in ("pack.png", "icon-512.png", "icon-192.png"):
        src = os.path.join(BASE_DIR, cand)
        if os.path.isfile(src) and os.path.getsize(src) > 0:
            try:
                shutil.copy2(src, dst_path)
                return cand
            except OSError:
                continue
    return None


def _zip_folder(folder, out_mcpack):
    count = 0
    with zipfile.ZipFile(out_mcpack, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(folder):
            dirs.sort()
            for fn in sorted(files):
                full = os.path.join(root, fn)
                if os.path.islink(full) or not os.path.isfile(full):
                    continue
                rel = os.path.relpath(full, folder).replace(os.sep, "/")
                zf.write(full, rel)
                count += 1
    return count


# ---------------------------------------------------------------------------
# 모드 1개 분석
# ---------------------------------------------------------------------------
def analyze_mod(jar_path, out_dir, used_names, base_dir):
    """모드 jar 1개를 분석/추출하고 결과 dict를 반환합니다. 실패 시 예외를 던집니다."""
    jar_name = os.path.basename(jar_path)
    jar_stem = os.path.splitext(jar_name)[0]
    with zipfile.ZipFile(jar_path, "r") as zf:
        infos, archive_warnings = _index_jar(zf)
        zip_names = list(infos.keys())
        meta = _detect_metadata(zf, infos, jar_stem)
        mixin_files = _detect_mixins(zf, infos, meta.get("fabric_mixins"), meta.get("quilt_mixins"))

        class_names = [n for n in zip_names if n.lower().endswith(".class")]
        cats = _scan_categories(class_names, zip_names)
        if mixin_files:
            cats["mixins"] = [m["file"] for m in mixin_files]
        grade, grade_reasons = _classify_grade(len(class_names), cats)
        structure = _collect_structure(zf, infos, class_names)

        mod_id_raw = meta.get("mod_id") or jar_stem
        ns_id = _sanitize_identifier(mod_id_raw).replace("/", "_")
        folder_name = _sanitize_fs_name(ns_id)
        while folder_name in used_names:
            folder_name += "_2"
        used_names.add(folder_name)
        mod_folder = os.path.join(out_dir, folder_name)
        rp_root = os.path.join(mod_folder, "rp")
        bp_root = os.path.join(mod_folder, "bp")
        os.makedirs(rp_root, exist_ok=True)
        os.makedirs(bp_root, exist_ok=True)

        display_name = meta.get("name") or jar_stem
        stats = {
            "textures": 0, "item_textures": 0, "terrain_textures": 0, "texture_namespaces": [],
            "lang_files": [], "lang_entries": 0, "lang_errors": [], "lang_scanned": 0,
            "lang_skipped_keys": 0, "non_utf8_files": [],
            "sound_files": 0, "sound_events": 0, "sound_errors": [], "sound_unresolved": [],
            "item_models": 0, "item_ids": 0, "block_models": 0, "mapping_entries": 0, "mapping_skipped_vanilla": [],
            "mapping_collisions": [], "mapping_cmd_duplicates": [], "mapping_custom_model_data": {},
            "model_errors": [], "blockstate_errors": [], "blockstates": 0, "blockstate_list": [],
            "texture_errors": [], "texture_collisions": [], "recipe_warnings": [],
            "archive_warnings": archive_warnings[:60],
            "recipes_converted": [], "recipes_skipped": [],
            "item_texture_keys": [], "terrain_texture_keys": [], "model_list": [], "block_model_list": [],
            "sound_event_names": [],
        }
        budget = _Budget(MAX_EXTRACT_TOTAL)
        _extract_textures(zf, infos, rp_root, stats, budget, folder_name)
        _extract_lang(zf, infos, rp_root, stats)
        _extract_sounds(zf, infos, rp_root, stats, budget)
        _extract_blockstates(zf, infos, stats)
        mapping_path = _extract_models(zf, infos, rp_root, mod_folder, meta, stats, mod_id_raw)
        converted, skipped = _extract_recipes(zf, infos, bp_root, stats)
        try:
            normalized_path = _write_normalized_assets(mod_folder, stats)
        except OSError as exc:
            _add_warning(stats["model_errors"], f"normalized_assets.json 저장 실패: {type(exc).__name__}")
            normalized_path = None

    # RP 매니페스트
    rp_manifest = _build_manifest(
        "resources",
        f"{display_name} RP Draft",
        f"{display_name} ({mod_id_raw}) Java 자산 추출 초안 - 텍스처/언어/사운드 일부. 코드(엔티티/GUI/월드젠 등)는 미변환.",
    )
    with open(os.path.join(rp_root, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(rp_manifest, f, ensure_ascii=False, indent=2)
    icon_src = _prepare_pack_icon(os.path.join(rp_root, "pack_icon.png"))

    rp_mcpack = os.path.join(out_dir, f"{folder_name}_RP_draft.mcpack")
    rp_mcpack_files = _zip_folder(rp_root, rp_mcpack) if any(os.scandir(rp_root)) else 0
    if rp_mcpack_files == 0:
        rp_mcpack = None

    # BP 매니페스트(레시피가 하나라도 변환된 경우에만 생성)
    bp_mcpack = None
    bp_mcpack_files = 0
    if converted:
        bp_manifest = _build_manifest(
            "data",
            f"{display_name} BP Draft",
            f"{display_name} ({mod_id_raw}) 레시피 초안 {len(converted)}건. 서버 플러그인용이 아니라 월드/애드온용입니다.",
        )
        with open(os.path.join(bp_root, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(bp_manifest, f, ensure_ascii=False, indent=2)
        bp_mcpack = os.path.join(out_dir, f"{folder_name}_BP_draft.mcpack")
        bp_mcpack_files = _zip_folder(bp_root, bp_mcpack)
    else:
        # BP 폴더는 비어 있으면 지워 산출물 혼동을 막습니다(README만 남김).
        try:
            if os.path.isdir(bp_root) and not os.listdir(bp_root):
                os.rmdir(bp_root)
            elif os.path.isdir(bp_root):
                with open(os.path.join(bp_root, "README.txt"), "w", encoding="utf-8") as f:
                    f.write("변환 가능한 표준 레시피가 없어 Behavior Pack 초안(.mcpack)을 만들지 않았습니다.\n")
        except OSError:
            pass

    mixin_class_total = 0
    for mf in mixin_files:
        mixin_class_total += len(mf["mixins"]) + len(mf["client"]) + len(mf["server"])

    return {
        "jar_file": jar_name,
        "jar_sha256": _sha256_file(jar_path),
        "jar_size": os.path.getsize(jar_path) if os.path.isfile(jar_path) else 0,
        "folder_name": folder_name,
        "mod_id": meta.get("mod_id") or "",
        "mod_id_source": meta.get("mod_id_source", "메타데이터"),
        "name": display_name,
        "version": meta.get("version", ""),
        "description": meta.get("description", "")[:200],
        "loaders": meta.get("loaders", []),
        "meta_files": meta.get("meta_files", []),
        "parse_warnings": meta.get("parse_warnings", []),
        "archive_warnings": archive_warnings[:60],
        "entrypoint_count": meta.get("entrypoint_count", 0),
        "grade": grade,
        "grade_reasons": grade_reasons,
        "class_count": len(class_names),
        "mixin_files": mixin_files,
        "mixin_class_total": mixin_class_total,
        "categories": cats,
        "structure": structure,
        "stats": stats,
        "icon": icon_src,
        "mapping_path": mapping_path,
        "outputs": {
            "folder": os.path.relpath(mod_folder, base_dir).replace(os.sep, "/"),
            "rp_folder": os.path.relpath(rp_root, base_dir).replace(os.sep, "/"),
            "rp_mcpack": os.path.relpath(rp_mcpack, base_dir).replace(os.sep, "/") if rp_mcpack else None,
            "bp_mcpack": os.path.relpath(bp_mcpack, base_dir).replace(os.sep, "/") if bp_mcpack else None,
            "mappings_draft": os.path.relpath(mapping_path, base_dir).replace(os.sep, "/") if mapping_path else None,
            "normalized_assets": os.path.relpath(normalized_path, base_dir).replace(os.sep, "/") if normalized_path else None,
        },
        "rp_mcpack_abs": rp_mcpack,
        "bp_mcpack_abs": bp_mcpack,
        "rp_mcpack_files": rp_mcpack_files,
        "bp_mcpack_files": bp_mcpack_files,
        "recipe_converted_count": len(converted),
        "recipe_skipped_count": len(skipped),
    }


# ---------------------------------------------------------------------------
# 리포트 문장 생성
# ---------------------------------------------------------------------------
def _mod_report_lines(mod, index):
    st = mod["stats"]
    loaders = ", ".join(mod["loaders"])
    meta_files = ", ".join(mod["meta_files"]) if mod["meta_files"] else "없음"
    lines = [
        "-" * 64,
        f"[{index}] {mod['jar_file']}",
        f"  모드 ID/이름/버전 : {mod['mod_id'] or '(없음)'} / {mod['name']} / {mod['version'] or '(없음)'}",
        f"  로더              : {loaders} (근거 메타파일: {meta_files})",
        f"  등급              : {mod['grade']}",
        "  등급 사유         : " + " / ".join(mod["grade_reasons"]),
        f"  코드 분석         : *.class {mod['class_count']}개, Mixin 설정 {len(mod['mixin_files'])}개(클래스 {mod['mixin_class_total']}개)",
    ]
    for w in (mod.get("parse_warnings") or [])[:5]:
        lines.append(f"      · [메타 경고] {w}")
    for w in (mod.get("archive_warnings") or [])[:5]:
        lines.append(f"      · [압축 항목 경고] {w}")
    if mod["mixin_files"]:
        for mf in mod["mixin_files"]:
            lines.append(
                f"      · {mf['file']} : mixins {len(mf['mixins'])} / client {len(mf['client'])} / server {len(mf['server'])}"
                + ("" if mf["parse_ok"] else " (JSON 파싱 실패)")
            )
            names = mf["mixins"] + mf["client"] + mf["server"]
            if names:
                lines.append("        클래스: " + ", ".join(names[:6]) + (" ..." if len(names) > 6 else ""))
    if mod["categories"]:
        cats_desc = []
        for cat, samples in mod["categories"].items():
            cats_desc.append(f"{CATEGORY_LABELS.get(cat, cat)}[{len(samples)}{'+' if len(samples) >= 5 else ''}]")
        lines.append("  감지 카테고리     : " + ", ".join(cats_desc))
    else:
        lines.append("  감지 카테고리     : (해당 없음)")

    lines.append(
        "  자산 현황         : 텍스처 {t}개 / 아이템모델 {im} / 블록모델 {bm} / 언어파일 {ls} / 사운드파일 {sf} / 레시피 {rc}건".format(
            t=st["textures"], im=st["item_models"], bm=st["block_models"],
            ls=st["lang_scanned"], sf=st["sound_files"],
            rc=len(st["recipes_converted"]) + len(st["recipes_skipped"]),
        )
    )
    lines.append(
        "  추출 결과         : 텍스처 {t}개 복사(item_texture {it}, terrain_texture {tt}), "
        "texts {lf}개({le}항목), sound_definitions 이벤트 {se}건(사운드 파일 {sf}개), "
        "Geyser 매핑 초안 {me}건, 레시피 변환 {rc}건".format(
            t=st["textures"], it=st["item_textures"], tt=st["terrain_textures"],
            lf=len(st["lang_files"]), le=st["lang_entries"],
            se=st["sound_events"], sf=st["sound_files"], me=st["mapping_entries"],
            rc=len(st["recipes_converted"]),
        )
    )
    if st["lang_entries"]:
        lines.append(
            "      · texts: " + ", ".join(f"{l}.lang" for l in st["lang_files"])
            + " (Java 키 형식 그대로 옮긴 초안 - Bedrock 커스텀 아이템 표시 이름으로 바로 쓰이지 않을 수 있음)"
        )
    if st["lang_errors"]:
        lines.append("      · [경고] 언어 파일 읽기 실패: " + ", ".join(st["lang_errors"][:10]))
    if st["sound_errors"]:
        lines.append("      · [경고] 사운드 JSON 읽기 실패: " + ", ".join(st["sound_errors"][:10]))
    if st["sound_unresolved"]:
        lines.append(
            f"      · [참고] 파일을 찾지 못해 sound_definitions 초안에서 뺀 항목 {len(st['sound_unresolved'])}건: "
            + ", ".join(st["sound_unresolved"][:5])
        )
    if st["recipes_converted"]:
        for r in st["recipes_converted"]:
            lines.append(f"      [변환] {os.path.basename(r['source'])} ({r['java_type']}) -> bp/{r['output']} (id: {r['identifier']})")
        lines.append("      · 참고: 제련 계열의 experience/cookingtime 은 Bedrock 1.12 레시피 초안에 포함되지 않습니다.")
        lines.append("      · 참고: stonecutting 은 Bedrock recipe_shapeless(tags: stonecutter)로 변환됩니다.")
    if st["recipes_skipped"]:
        for r in st["recipes_skipped"]:
            lines.append(f"      [건너뜀] {os.path.basename(r['file'])} ({r['type']}) : {r['reason']}")
    if st.get("texture_errors"):
        lines.append("      · [경고] 손상/0바이트 텍스처 제외: " + ", ".join(st["texture_errors"][:8]))
    if st.get("texture_collisions"):
        lines.append("      · [경고] 텍스처 경로 충돌: " + ", ".join(st["texture_collisions"][:5]))
    if st.get("model_errors"):
        lines.append("      · [경고] 모델/JSON 오류: " + ", ".join(st["model_errors"][:8]))
    if st.get("non_utf8_files"):
        lines.append("      · [참고] UTF-8이 아닌 바이트가 있는 파일: " + ", ".join(st["non_utf8_files"][:5]))
    if st.get("blockstates"):
        lines.append(f"      · 블록 상태(blockstates) {st['blockstates']}개 파싱(정규화 요약만, 변환 안 함)")
    if st.get("mapping_collisions"):
        lines.append("      · [경고] Geyser 매핑 이름 충돌: " + "; ".join(st["mapping_collisions"][:5]))
    if st.get("mapping_cmd_duplicates"):
        lines.append("      · [경고] custom_model_data 중복: " + "; ".join(st["mapping_cmd_duplicates"][:5]))
    if st.get("recipe_warnings"):
        lines.append("      · [경고] 레시피 출력 이름 충돌: " + "; ".join(st["recipe_warnings"][:5]))

    outs = mod["outputs"]
    lines.append(f"  생성 파일         : {outs['folder']}/ (rp 초안, bp 초안)")
    lines.append(f"      · 리소스팩 초안 mcpack : {outs['rp_mcpack'] or '없음'}")
    lines.append(f"      · 행동팩 초안 mcpack   : {outs['bp_mcpack'] or '없음(변환된 레시피 없음)'}")
    lines.append(f"      · Geyser 매핑 초안     : {outs['mappings_draft'] or '없음(모델 json 없음)'}")
    lines.append(f"      · 자산 정규화 요약    : {outs.get('normalized_assets') or '없음'}")
    lines.append("  변환 불가 코드    : JVM 바이트코드(*.class) 로직, Mixin 패치, 커스텀 엔티티/AI/월드젠/GUI/렌더링/셰이더/네트워킹은")
    lines.append("                      Bedrock으로 자동 이식되지 않습니다. 위 등급은 추출된 자산 초안 범위만 보장합니다.")
    alts = []
    for cat in mod["categories"]:
        for name, desc in CATEGORY_ALTERNATIVES.get(cat, []):
            entry = f"· [{name}] {desc}"
            if entry not in alts:
                alts.append(entry)
    lines.append("  대체 플러그인·접근법:")
    if alts:
        for entry in alts[:12]:
            lines.append("      " + entry)
    for name, desc in GENERAL_ALTERNATIVES[:3]:
        lines.append(f"      · [{name}] {desc}")
    ai = mod.get("ai_rebuild")
    if isinstance(ai, dict):
        lines.append("  [AI 재구현 초안]")
        if ai.get("mode") == "pipeline":
            ps = ai.get("pipeline_summary") or {}
            budx = ps.get("budget") or {}
            lines.append(f"      · 모드: 5단계 파이프라인 / 예산 {budx.get('requested')} → {budx.get('effective')}")
            lines.append(f"      · Gate0={ps.get('gate0')} / 청크={ps.get('chunks')} / 통합검증={ps.get('integrated')}")
            lines.append(f"      · parity_score: {ps.get('parity_score')}% → {ps.get('verdict')}")
            if ps.get("guidance"):
                lines.append(f"      · 안내: {ps.get('guidance')}")
            if ps.get("choices"):
                lines.append("      · 선택 안내: [" + " / ".join(ps["choices"]) + "]")
            lines.append(f"      · 상세 리포트: {ai.get('pipeline_report_path')} / {ai.get('text_report_path')}")
        if ai.get("status") in ("ok", "partial"):
            lines.append(f"      · 상태: 생성 완료 (provider={ai.get('provider')}, model={ai.get('model')})")
            if ai.get("model_source"):
                lines.append(f"      · 모델 선택 근거: {ai.get('model_source')}")
            lines.append(f"      · 초안 폴더: {ai.get('draft_dir')}/ (AI_REBUILD_PLAN.md, README_주의사항.txt, files/...)")
            fw = ai.get("files_written") or []
            lines.append("      · 생성 파일: " + ((", ".join(fw[:12]) + (" ..." if len(fw) > 12 else "")) if fw else "없음"))
            if ai.get("files_skipped"):
                lines.append(
                    "      · 건너뜀(안전/형식): "
                    + "; ".join(f"{s.get('path')} ({s.get('reason')})" for s in ai["files_skipped"][:6])
                )
            lines.append("      · 주의: AI가 생성한 초안이며 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다. 직접 검토·컴파일·테스트하세요.")
        else:
            lines.append(f"      · 상태: 실패({ai.get('status')}) - {ai.get('error')}")
            lines.append("      · 기존 자산 추출 결과는 그대로 보존되었습니다.")
    lines.append("")
    return lines


def _report_header_lines(now_str):
    return [
        "=" * 64,
        f"  PC 모드 분석·자산 추출·호환 리포트 ({TOOL_VERSION}) - {now_str}",
        "=" * 64,
        "",
        "[정직 고지 - 반드시 읽어주세요]",
        "· 이 도구는 PC(Java) 모드(.jar)를 Bedrock 애드온으로 '완전 변환'하지 않습니다.",
        "  JVM 바이트코드(*.class), Mixin, 커스텀 AI/GUI/월드젠/셰이더/네트워킹은 자동으로 재빌드할 수 없습니다.",
        "· 실제로 옮길 수 있는 것만 초안으로 추출합니다: 텍스처, 언어(texts), 사운드, 모델 기반 Geyser 매핑 초안,",
        "  단순 제작/제련 레시피 JSON. 추출물은 모두 '초안'이며 인게임 동작 검증이 필요합니다.",
        "· PaperMC는 plugins/ 폴더 전용 서버입니다(plugins/*.jar 플러그인만 로드, mods/ 폴더 없음).",
        "  Fabric/Forge/NeoForge 모드는 PaperMC에 그대로 넣을 수 없습니다. 아래 대체 플러그인·접근법을 참고하세요.",
        "· Fabric/NeoForge 모드를 그대로 쓰려면 그 모드로더 서버(Fabric/NeoForge) + Geyser-Fabric/NeoForge 조합이",
        "  필요하며, 이 패키지의 PaperMC(plugins/) 구성과는 별개의 작업입니다.",
        "· Quilt 모드는 quilt.mod.json 메타데이터를 추가로 읽습니다. 레시피는 제작·제련(용광로/블래스트/훈제/캠프화로)·절단기를 초안으로 변환합니다.",
        "· AI 재구현(--ai-rebuild) 사용 시: API 키는 저장/출력하지 않으며, AI 베이스 URL 환경변수에는 신뢰하는 https 주소만 쓰세요(SSRF 주의).",
        "",
    ]


# ---------------------------------------------------------------------------
# Geyser 점검/동기화 (mod_converter 전용, resource_pack_converter 와 같은 규칙)
# ---------------------------------------------------------------------------
GEYSER_EXPECTED_KEYS = [
    ("enable-integrated-pack", "Geyser 내장 리소스팩 제공 여부(기본 true)"),
    ("force-resource-packs", "Bedrock 클라이언트가 리소스팩을 거부하지 못하도록 강제"),
    ("enable-custom-content", "Geyser 커스텀 아이템/블록/JSON 매핑 사용 여부(모드 아이템 매핑을 쓰려면 true 필요)"),
]


def _strip_yaml_scalar(raw):
    val = raw.strip()
    if "#" in val and not (val.startswith('"') or val.startswith("'")):
        val = val.split("#", 1)[0].strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
        val = val[1:-1]
    return val


def inspect_geyser_config(config_path):
    result = {"exists": False, "values": {}, "lines": []}
    for key, _desc in GEYSER_EXPECTED_KEYS:
        result["values"][key] = None
    if not os.path.isfile(config_path):
        result["lines"].append(
            "config.yml 없음: Geyser를 한 번도 실행하지 않았을 수 있습니다. 서버를 한 번 실행하면 자동 생성됩니다. "
            "(파일이 없어도 packs 폴더 복사는 가능)"
        )
        return result
    result["exists"] = True
    section = None
    try:
        with open(config_path, "r", encoding="utf-8-sig", errors="replace") as f:
            raw_lines = f.read().splitlines()
    except OSError as exc:
        result["lines"].append(f"config.yml 읽기 실패: {type(exc).__name__}: {exc}")
        return result
    for raw in raw_lines:
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        top = re.match(r"^([A-Za-z0-9_-]+):\s*(#.*)?$", raw)
        if top:
            section = top.group(1)
            continue
        m = re.match(r"^\s+([A-Za-z0-9_-]+):\s*(.*)$", raw)
        if m and section == "gameplay" and m.group(1) in result["values"]:
            result["values"][m.group(1)] = _strip_yaml_scalar(m.group(2))
    for key, desc in GEYSER_EXPECTED_KEYS:
        val = result["values"].get(key)
        if val is None:
            result["lines"].append(f"gameplay.{key}: (키 없음 - 기본값 사용) / 의미: {desc}")
        else:
            result["lines"].append(f"gameplay.{key}: {val} / 의미: {desc}")
    if (result["values"].get("enable-custom-content") or "").lower() == "false":
        result["lines"].append(
            "참고: gameplay.enable-custom-content 가 false 입니다. Geyser 커스텀 매핑(모드 아이템)을 쓰려면 직접 true 로 바꾸세요. "
            "(이 도구는 config.yml 을 자동 수정하지 않습니다)"
        )
    return result


def sync_rp_drafts_to_geyser(out_dir, packs_dir):
    report = {"packs_dir": packs_dir, "created_dir": False, "copied": [], "failed": [], "excluded_bp": []}
    try:
        if not os.path.isdir(packs_dir):
            os.makedirs(packs_dir, exist_ok=True)
            report["created_dir"] = True
    except OSError as exc:
        report["failed"].append(f"packs 폴더 생성 실패: {type(exc).__name__}: {exc}")
        return report
    try:
        entries = sorted(e.name for e in os.scandir(out_dir) if e.is_file())
    except OSError as exc:
        report["failed"].append(f"출력 폴더 읽기 실패: {type(exc).__name__}: {exc}")
        return report
    for name in entries:
        full = os.path.join(out_dir, name)
        if not os.path.isfile(full):
            continue
        low = name.lower()
        if low.endswith("_rp_draft.mcpack"):
            try:
                shutil.copy2(full, os.path.join(packs_dir, name))
                report["copied"].append(name)
            except OSError as exc:
                report["failed"].append(f"{name}: {type(exc).__name__}: {exc}")
        elif low.endswith("_bp_draft.mcpack"):
            report["excluded_bp"].append(name)
    return report


# ---------------------------------------------------------------------------
# 선택 기능: AI API 기반 재구현 초안 생성 (--ai-rebuild, 기본 비활성)
#   - 표준 라이브러리 urllib.request 만 사용합니다(추가 pip 의존성 없음).
#   - API 키는 환경변수 또는 대화형 입력(getpass)으로만 받으며, 코드/리포트/로그/zip 에 저장·출력하지 않습니다.
#   - .class 바이트코드 원본은 전송하지 않고, 분석된 구조·메타데이터·문자열 단서만 크기 제한 하에 전송합니다.
# ---------------------------------------------------------------------------
AI_PROVIDERS = {
    "gemini": {
        "env_key": "GEMINI_API_KEY",
        "default_model": "gemini-3.8-flash",
        "fallback_models": ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash", "gemini-2.0-flash"],
        "env_base": "GEMINI_API_BASE",
        "default_base": "https://generativelanguage.googleapis.com",
        "env_model": "GEMINI_MODEL",
    },
    "deepseek": {
        "env_key": "DEEPSEEK_API_KEY",
        "default_model": "deepseek-flash",
        "fallback_models": ["deepseek-flash", "deepseek-chat"],
        "env_base": "DEEPSEEK_API_BASE",
        "default_base": "https://api.deepseek.com",
        "env_model": "DEEPSEEK_MODEL",
    },
    "openai": {
        "env_key": "OPENAI_API_KEY",
        "default_model": "gpt-4o-mini",
        "fallback_models": [],
        "env_base": "OPENAI_BASE_URL",
        "default_base": "https://api.openai.com/v1",
        "env_model": "OPENAI_MODEL",
    },
    "claude": {
        # Anthropic Messages API: https://api.anthropic.com/v1/messages, x-api-key 헤더, ANTHROPIC_API_KEY 환경변수 전용
        "env_key": "ANTHROPIC_API_KEY",
        "default_model": "claude-sonnet-4-5",
        "fallback_models": [],
        "env_base": "ANTHROPIC_BASE_URL",
        "default_base": "https://api.anthropic.com",
        "env_model": "ANTHROPIC_MODEL",
        "anthropic_version": "2023-06-01",
    },
    "ollama": {
        # 로컬 LLM(Ollama, LM Studio 등 OpenAI 호환 엔드포인트). API 키 불필요(비어 있어도 호출).
        "env_key": "OLLAMA_API_KEY",
        "optional_key": True,
        "default_model": "qwen2.5-coder:7b",
        "fallback_models": [],
        "env_base": "OLLAMA_BASE_URL",
        "default_base": "http://localhost:11434/v1",
        "env_model": "OLLAMA_MODEL",
    },
    "lmstudio": {
        # LM Studio 로컬 LLM(OpenAI 호환 /v1). API 키 불필요. 모델은 /api/ps → /api/tags → /v1/models 순 자동 감지.
        "env_key": "LMSTUDIO_API_KEY",
        "optional_key": True,
        "default_model": "",
        "fallback_models": [],
        "env_base": "LMSTUDIO_BASE_URL",
        "default_base": "http://localhost:1234/v1",
        "env_model": "LMSTUDIO_MODEL",
    },
}
AI_PROVIDER_ORDER = ("gemini", "deepseek", "openai", "claude", "ollama", "lmstudio")
AI_MAX_FILES = 40
AI_MAX_FILE_CHARS = 200_000
AI_MAX_TOTAL_CHARS = 1_000_000
AI_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
AI_PROMPT_CHAR_LIMIT = 12_000
AI_MAX_PATH_DEPTH = 8
# ── 로컬 LLM no-cap 모드 (2026-12-23) ─────────────────────────────────────
# 로컬 LLM(ollama/lmstudio 또는 로컬 OpenAI 호환 URL) + unlimited 예산(자동 선택)이면
#  · 출력 토큰 상한을 강제하지 않습니다: OpenAI 호환 엔드포인트는 max_tokens 생략,
#    Ollama 네이티브(/api)는 options.num_predict = -1.
#  · 프롬프트를 12,000자로 조용히 자르지 않습니다(0 = 무제한).
#  · 실제 한계는 모델의 컨텍스트 창(num_ctx)과 RAM/VRAM 입니다.
# 유료/클라우드 API 는 auto 예산(medium)에서 기존처럼 안전한 유한 상한을 유지합니다.
AI_DEFAULT_MAX_TOKENS = {"gemini": 8192, "claude": 8192, "deepseek": 8192, "openai": 8192,
                         "ollama": 8192, "lmstudio": 8192}
AI_TIMEOUT_DEFAULT_SEC = 120
AI_TIMEOUT_UNLIMITED_SEC = 1800
AI_STALL_IDENTICAL_LIMIT = 3
AI_LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1", "0.0.0.0")
AI_CONTEXT_OVERFLOW_MARKERS = (
    "context length", "context window", "context_length", "maximum context", "max context",
    "too many tokens", "token limit", "exceeds the context", "exceeds context", "prompt is too long",
    "prompt too long", "input is too long", "n_ctx", "num_ctx", "context size", "request too large",
    "context exceed", "exceeds maximum",
)
AI_ALLOWED_EXTS = {
    ".java", ".kt", ".kts", ".gradle", ".groovy", ".yml", ".yaml", ".json", ".md", ".txt",
    ".properties", ".toml", ".xml", ".mcfunction", ".lang", ".js", ".ts", ".css", ".html",
    ".sh", ".bat", ".ps1", ".ini", ".cfg", ".conf", ".mcmeta",
}
AI_LANG_EXT = {
    "java": ".java", "kotlin": ".kt", "kt": ".kt", "kts": ".kts", "gradle": ".gradle", "groovy": ".gradle",
    "yaml": ".yml", "yml": ".yml", "json": ".json", "json5": ".json", "mcfunction": ".mcfunction",
    "markdown": ".md", "md": ".md", "properties": ".properties", "toml": ".toml", "xml": ".xml",
    "text": ".txt", "txt": ".txt", "javascript": ".js", "js": ".js", "typescript": ".ts",
    "css": ".css", "html": ".html", "sh": ".sh", "bash": ".sh", "ini": ".ini", "cfg": ".cfg",
}

AI_SYSTEM_PROMPT = """You are a Minecraft server engineer helping port a Java Edition mod (Fabric/Forge/NeoForge) to a PaperMC server that also serves Bedrock players through Geyser.
Hard rules:
- Never claim a full or automatic conversion. Be explicit about what Paper plugins can reproduce and what Bedrock client/engine limits make impossible (shaders, client-only rendering/HUD, custom Java model code, etc.).
- PaperMC loads Bukkit/Paper plugins from plugins/ only. It does not load mods/ (.jar Fabric/Forge/NeoForge mods). Anything must be re-implemented as a Paper plugin or replaced by an existing plugin.
- Prefer well-known plugins such as ItemsAdder, Oraxen, Nexo, MythicMobs, ModelEngine, DeluxeMenus, LuckPerms, CoreProtect, Terra, Spark, and Geyser + Floodgate, and state required Geyser settings (gameplay.enable-custom-content, gameplay.force-resource-packs, packs folder, custom_mappings folder).
- Reply with ONLY one fenced ```json code block, no text before or after, matching this schema:
{
  "summary": "short Korean summary of feasible vs impossible parts",
  "paper_plugin_plan": "Korean bullet plan for the Paper plugin implementation",
  "bedrock_limits": "Korean description of things impossible on Bedrock clients",
  "plugins_needed": ["plugin or config names"],
  "geyser_settings": ["specific Geyser config keys/values"],
  "verification_checklist": ["manual checks"],
  "files": [{"path": "relative/safe/path.ext", "content": "file text"}]
}
- Every file path must be relative, without '..' and without a leading slash. Allowed extensions include .java .kts .yml .json .md .txt .properties .toml .xml .mcfunction .lang.
- Keep the whole response under about 6000 words. Produce skeleton code only; mark TODOs instead of inventing APIs you are not sure exist. Never include secrets or API keys.
"""


class AiApiError(RuntimeError):
    def __init__(self, message, status=None, provider=None, code=None):
        super().__init__(message)
        self.status = status
        self.provider = provider
        self.code = code  # 예: CONTEXT_LIMIT_EXCEEDED


def _ai_url_is_local(base):
    try:
        h = (urlparse(str(base or "")).hostname or "").lower()
    except ValueError:
        return False
    return h in AI_LOCAL_HOSTS or h.startswith("127.")


def _is_local_ai(provider, base=None):
    """로컬 LLM 여부: ollama/lmstudio, 또는 loopback OpenAI 호환 URL 을 쓰는 openai/deepseek."""
    p = (provider or "").strip().lower()
    if p in ("ollama", "lmstudio"):
        return True
    if p in ("openai", "deepseek") and base and _ai_url_is_local(base):
        return True
    return False


def _ai_no_cap(provider, effective_budget, base=None):
    """로컬 LLM + unlimited 예산 → 진짜 no-cap(출력 토큰 상한 생략, 프롬프트 무제한)."""
    return _is_local_ai(provider, base) and (effective_budget or "").strip().lower() == "unlimited"


def _cfg_no_cap(cfg):
    if not isinstance(cfg, dict):
        return False
    if cfg.get("nocap") is not None:
        return bool(cfg.get("nocap"))
    eff = cfg.get("budget_effective")
    if not eff:
        eff, _reason = _resolve_budget_mode(cfg.get("budget") or "auto", cfg.get("provider"), cfg.get("base"))
    return _ai_no_cap(cfg.get("provider"), eff, cfg.get("base"))


def _cfg_max_tokens(cfg):
    """요청당 출력 토큰 상한. None=상한 생략(로컬 no-cap 또는 명시 0), int=유한 상한."""
    try:
        mt = int((cfg or {}).get("max_tokens", -1))
    except (TypeError, ValueError):
        mt = -1
    if mt == 0:
        return None
    if mt > 0:
        return mt
    if _cfg_no_cap(cfg):
        return None
    return AI_DEFAULT_MAX_TOKENS.get((cfg or {}).get("provider"), 8192)


def _cfg_prompt_limit(cfg):
    """프롬프트 글자 상한. 0=무제한."""
    if not isinstance(cfg, dict):
        return AI_PROMPT_CHAR_LIMIT
    try:
        pl = int(cfg.get("prompt_limit", -1))
    except (TypeError, ValueError):
        pl = -1
    if pl >= 0:
        return pl
    if _cfg_no_cap(cfg):
        return 0
    eff = cfg.get("budget_effective")
    if not eff:
        eff, _reason = _resolve_budget_mode(cfg.get("budget") or "auto", cfg.get("provider"), cfg.get("base"))
    prof = AI_BUDGET_PROFILES.get(eff) if eff else None
    if prof is None:
        return AI_PROMPT_CHAR_LIMIT
    return int(prof.get("prompt_chars", AI_PROMPT_CHAR_LIMIT))


def _resolve_ai_timeout(timeout, nocap):
    """AI 타임아웃(초). 미지정 시 일반 120초, 로컬 LLM no-cap 1800초(긴 생성 대비)."""
    if timeout is None:
        return AI_TIMEOUT_UNLIMITED_SEC if nocap else AI_TIMEOUT_DEFAULT_SEC
    return max(5, int(timeout))


def _retry_cap_reached(attempts, max_retries):
    """max_retries<=0 이면 무제한(끝나지 않음)."""
    try:
        mr = int(max_retries)
    except (TypeError, ValueError):
        mr = 0
    return mr > 0 and attempts >= mr


def _context_overflow_detail(status, snippet):
    """HTTP 400/413/422/500 응답 본문이 컨텍스트(토큰) 한도 초과인지 판별.

    실제 Ollama · LM Studio 는 컨텍스트 창/VRAM 초과 시 HTTP 500 과 함께
    'context length' · 'num_ctx' 같은 문구를 보내기도 한다. → 500 은 마커가 있을 때만
    컨텍스트 초과로 인정하고, 마커가 없는 일반 500 은 일반 서버 오류로 그대로 둔다.
    """
    if status not in (400, 413, 422, 500):
        return False
    low = (snippet or "").lower()
    return any(m in low for m in AI_CONTEXT_OVERFLOW_MARKERS)


def _stall_fingerprint(parts):
    """같은 오류가 연속 반복되는지 비교하기 위한 안정 해시."""
    raw = "\n".join(sorted(str(p) for p in (parts or [])))
    return hashlib.sha256(raw.encode("utf-8", errors="replace")).hexdigest()[:24]


def _redact_secret(text, secret):
    out = "" if text is None else str(text)
    if secret:
        out = out.replace(secret, "***REDACTED***")
    out = re.sub(r"(?i)(x-goog-api-key|x-api-key|anthropic-version|authorization|api[_-]?key)\s*[:=]\s*\S+", r"\1: ***REDACTED***", out)
    return out


def _http_error_guidance(status, provider, env_key):
    if 300 <= status < 400:
        return (
            f"[{provider}] AI API가 다른 주소로 리다이렉트(HTTP {status})했습니다. "
            "보안을 위해 리다이렉트를 따르지 않았으며 API 키를 전달하지 않았습니다. "
            f"리다이렉트되지 않는 최종 API 주소를 환경변수({env_key})로 직접 설정하세요."
        )
    table = {
        400: "AI API 요청 형식이 거부되었습니다(400). 모델 이름/요청 설정/컨텍스트 길이를 확인하세요.",
        413: "AI API 요청이 너무 큽니다(413). 프롬프트를 줄이거나 더 큰 컨텍스트 모델을 쓰세요.",
        401: "API 키가 올바르지 않거나 만료되었습니다(401). 키 설정을 확인하세요.",
        402: "API 크레딧/결제가 필요합니다(402). 제공자 콘솔의 결제·크레딧 상태를 확인하세요.",
        403: "API 접근이 거부되었습니다(403). 키 권한/지역 제한/프로젝트 설정을 확인하세요.",
        404: "요청한 모델 또는 경로를 찾을 수 없습니다(404). 모델 이름/베이스 URL을 확인하세요.",
        429: "요청 한도 또는 쿼터를 초과했습니다(429). 잠시 후 다시 시도하거나 다른 모델/제공자를 사용하세요.",
        500: "제공자 서버 내부 오류(500). 잠시 후 다시 시도하세요.",
        502: "제공자 게이트웨이 오류(502). 잠시 후 다시 시도하세요.",
        503: "제공자 서버가 일시적으로 사용할 수 없습니다(503). 잠시 후 다시 시도하세요.",
        504: "제공자 응답 시간 초과(504). 잠시 후 다시 시도하세요.",
    }
    msg = table.get(status, f"AI API 호출이 실패했습니다(HTTP {status}).")
    return f"[{provider}] {msg} (환경변수: {env_key})"


def _check_ai_base_url(url, provider, env_name):
    """AI API 베이스 URL 검증(SSRF 주의). (정상 URL, None) 또는 (None, 경고문) 반환."""
    u = (url or "").strip()
    if not u:
        return None, f"[{provider}] AI API 주소({env_name})가 비어 있습니다."
    try:
        parsed = urlparse(u)
    except ValueError:
        return None, f"[{provider}] AI API 주소({env_name})를 해석하지 못했습니다."
    if parsed.scheme not in ("http", "https"):
        return None, f"[{provider}] AI API 주소({env_name})는 http:// 또는 https:// 만 허용됩니다(SSRF 주의)."
    if not parsed.netloc or not parsed.hostname:
        return None, f"[{provider}] AI API 주소({env_name})에 호스트가 없습니다."
    if parsed.username or parsed.password:
        return None, f"[{provider}] AI API 주소({env_name})에 아이디/비밀번호를 넣지 마세요. API 키는 환경변수로만 쓰세요."
    if parsed.scheme == "http" and parsed.hostname not in ("localhost", "127.0.0.1", "::1"):
        return None, (
            f"[{provider}] AI API 주소({env_name})가 암호화되지 않은 http:// 이고 로컬 주소가 아닙니다. "
            "신뢰할 수 있는 서버가 아니라면 https:// 를 쓰세요(SSRF/유출 주의)."
        )
    return u.rstrip("/"), None


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """3xx 리다이렉트를 따라가지 않는다 (Authorization/x-api-key 헤더가 다른 호스트로 새는 것을 차단)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _open_no_redirect(req, timeout):
    opener = urllib.request.build_opener(_NoRedirectHandler())
    return opener.open(req, timeout=timeout)


def _post_ai_json(url, headers, payload, timeout, api_key, provider, env_key):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    hdrs = dict(headers)
    hdrs["Content-Type"] = "application/json"
    hdrs.setdefault("Accept", "application/json")
    req = urllib.request.Request(url, data=body, headers=hdrs, method="POST")
    try:
        with _open_no_redirect(req, timeout) as resp:
            raw = resp.read(AI_MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as he:
        status = int(getattr(he, "code", 0) or 0)
        try:
            detail = he.read(2048)
        except OSError:
            detail = b""
        except ValueError:
            detail = b""
        snippet = _redact_secret(detail.decode("utf-8", errors="replace").strip(), api_key)[:400]
        if _context_overflow_detail(status, snippet):
            raise AiApiError(
                f"[{provider}] 모델 컨텍스트 한도를 초과했습니다(CONTEXT_LIMIT_EXCEEDED). "
                "프롬프트가 모델의 최대 컨텍스트보다 큽니다. 해결: ① --ai-prompt-limit 로 프롬프트 글자 수를 줄이거나 "
                "② 더 큰 컨텍스트의 모델을 --ai-model 로 지정하거나 ③ Ollama 라면 OLLAMA_CONTEXT_LENGTH(또는 모델 num_ctx)를 늘리세요. "
                "(같은 프롬프트로 다시 시도해도 해결되지 않습니다) "
                f"| 응답: {snippet[:240]}",
                status=status, provider=provider, code="CONTEXT_LIMIT_EXCEEDED",
            )
        msg = _http_error_guidance(status, provider, env_key)
        if snippet:
            msg += f" | 응답: {snippet[:240]}"
        raise AiApiError(msg, status=status, provider=provider)
    except (urllib.error.URLError, TimeoutError, socket.timeout, OSError) as ue:
        reason = getattr(ue, "reason", ue)
        if provider == "ollama":
            raise AiApiError(
                "[ollama] 로컬 LLM 서버(예: Ollama)가 실행 중인지 확인하세요: "
                f"{type(reason).__name__}: {_redact_secret(str(reason), api_key)[:200]} "
                "(OLLAMA_BASE_URL 확인 - Ollama 기본 http://localhost:11434/v1, LM Studio 기본 http://localhost:1234/v1. "
                "Ollama 라면 'ollama serve' 실행 및 'ollama pull qwen2.5-coder:7b' 로 모델 준비)",
                status=None,
                provider=provider,
            )
        raise AiApiError(
            f"[{provider}] AI API에 연결하지 못했습니다: {type(reason).__name__}: "
            f"{_redact_secret(str(reason), api_key)[:200]} (네트워크/방화벽/프록시 확인, 환경변수 {env_key})",
            status=None,
            provider=provider,
        )
    if len(raw) > AI_MAX_RESPONSE_BYTES:
        raise AiApiError(f"[{provider}] AI 응답이 너무 큽니다({AI_MAX_RESPONSE_BYTES} bytes 초과).", provider=provider)
    try:
        return json.loads(raw.decode("utf-8", errors="replace"))
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
        raise AiApiError(f"[{provider}] AI 응답 JSON을 해석하지 못했습니다: {type(exc).__name__}", provider=provider)


def _extract_gemini_text(data, model):
    if not isinstance(data, dict):
        raise AiApiError("[gemini] AI 응답 형식이 예상과 다릅니다(JSON 객체 아님).", provider="gemini")
    if isinstance(data.get("error"), dict):
        emsg = _redact_secret(str(data["error"].get("message", ""))[:200], "")
        raise AiApiError(f"[gemini] API 오류 응답: {emsg}", provider="gemini")
    parts_text = []
    cands = data.get("candidates")
    if isinstance(cands, list):
        for c in cands[:2]:
            if not isinstance(c, dict):
                continue
            content = c.get("content")
            if isinstance(content, dict) and isinstance(content.get("parts"), list):
                for part in content["parts"]:
                    if isinstance(part, dict) and isinstance(part.get("text"), str):
                        parts_text.append(part["text"])
            if parts_text:
                break
    text = "".join(parts_text).strip()
    if not text:
        fb = data.get("promptFeedback") if isinstance(data.get("promptFeedback"), dict) else {}
        reason = str(fb.get("blockReason") or "")
        raise AiApiError(
            f"[gemini] 응답에 텍스트가 없습니다(모델 {model}" + (f", 차단 사유: {reason}" if reason else "")
            + "). 프롬프트/안전 필터/모델 상태를 확인하세요.",
            provider="gemini",
        )
    return text


def _extract_chat_text(data, provider, model):
    if not isinstance(data, dict):
        raise AiApiError(f"[{provider}] AI 응답 형식이 예상과 다릅니다(JSON 객체 아님).", provider=provider)
    if isinstance(data.get("error"), dict):
        emsg = _redact_secret(str(data["error"].get("message", ""))[:200], "")
        raise AiApiError(f"[{provider}] API 오류 응답: {emsg}", provider=provider)
    if isinstance(data.get("error"), str) and data["error"].strip():
        raise AiApiError(f"[{provider}] API 오류 응답: {_redact_secret(data['error'][:200], '')}", provider=provider)
    choices = data.get("choices")
    text = ""
    if isinstance(choices, list) and choices:
        first = choices[0]
        if isinstance(first, dict):
            msg = first.get("message")
            if isinstance(msg, dict):
                content = msg.get("content")
                if isinstance(content, str):
                    text = content
                elif isinstance(content, list):
                    text = "".join(
                        p.get("text", "") for p in content if isinstance(p, dict) and isinstance(p.get("text"), str)
                    )
    # Ollama 네이티브 /api/chat 응답: {"message": {"role": "assistant", "content": "..."}}
    if not text and isinstance(data.get("message"), dict) and isinstance(data["message"].get("content"), str):
        text = data["message"]["content"]
    text = (text or "").strip()
    if not text:
        raise AiApiError(
            f"[{provider}] 응답에 텍스트가 없습니다(모델 {model}). 응답 형식/모델 이름을 확인하세요.", provider=provider
        )
    return text


def _call_gemini(api_key, prompt, model, base, timeout, max_tokens=None):
    cfg = AI_PROVIDERS["gemini"]
    base = (base or cfg["default_base"]).rstrip("/")
    root = base if base.endswith("/v1beta") else base + "/v1beta"
    candidates = []
    for m in [model] + cfg["fallback_models"]:
        if m and m not in candidates:
            candidates.append(m)
    attempts = []
    last_err = None
    # Gemini 는 유료/클라우드 API: 안전한 유한 maxOutputTokens 기본값(8192) 유지.
    # 명시 --ai-max-tokens 0 이면 상한을 생략한다.
    try:
        mt = int(max_tokens) if max_tokens is not None else AI_DEFAULT_MAX_TOKENS["gemini"]
    except (TypeError, ValueError):
        mt = AI_DEFAULT_MAX_TOKENS["gemini"]
    for idx, m in enumerate(candidates):
        if not isinstance(m, str) or not re.match(r"^[A-Za-z0-9._:/@-]+$", m):
            attempts.append({"model": str(m)[:60], "status": "invalid"})
            last_err = AiApiError(f"[gemini] 모델 이름에 허용되지 않은 문자가 있습니다: {str(m)[:60]}", provider="gemini")
            continue
        url = f"{root}/models/{quote(m, safe='')}:generateContent"
        gen_cfg = {"temperature": 0.2}
        if mt > 0:
            gen_cfg["maxOutputTokens"] = mt
        payload = {
            "systemInstruction": {"parts": [{"text": AI_SYSTEM_PROMPT}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": gen_cfg,
        }
        headers = {"x-goog-api-key": api_key}
        try:
            data = _post_ai_json(url, headers, payload, timeout, api_key, "gemini", cfg["env_key"])
        except AiApiError as exc:
            attempts.append({"model": m, "status": exc.status})
            last_err = exc
            if exc.status in (404, 429, 503) and idx + 1 < len(candidates):
                continue
            exc.attempts = attempts
            raise
        text = _extract_gemini_text(data, m)
        attempts.append({"model": m, "status": "ok"})
        return text, m, attempts
    if last_err is not None:
        last_err.attempts = attempts
        raise last_err
    raise AiApiError("[gemini] 사용 가능한 모델이 없습니다.", provider="gemini")


def _extract_claude_text(data, model):
    """Anthropic Messages API 응답({content:[{type:"text", text:...}]})에서 텍스트를 추출합니다."""
    if not isinstance(data, dict):
        raise AiApiError("[claude] AI 응답 형식이 예상과 다릅니다(JSON 객체 아님).", provider="claude")
    if isinstance(data.get("error"), dict):
        emsg = _redact_secret(str(data["error"].get("message", ""))[:200], "")
        raise AiApiError(f"[claude] API 오류 응답: {emsg}", provider="claude")
    parts = []
    content = data.get("content")
    if isinstance(content, list):
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text" and isinstance(item.get("text"), str):
                parts.append(item["text"])
    text = "".join(parts).strip()
    if not text:
        stop = str(data.get("stop_reason") or "")
        raise AiApiError(
            f"[claude] 응답에 텍스트가 없습니다(모델 {model}" + (f", stop_reason={stop}" if stop else "") + ").",
            provider="claude",
        )
    return text


def _call_claude(api_key, prompt, model, base, timeout, system_prompt=None, max_tokens=None):
    """Anthropic Messages API 호출: POST {base}/v1/messages, x-api-key 헤더, anthropic-version 고정."""
    cfg = AI_PROVIDERS["claude"]
    base = (base or cfg["default_base"]).rstrip("/")
    root = base if base.endswith("/v1") else base + "/v1"
    url = root + "/messages"
    # Anthropic Messages API 는 max_tokens 가 필수라서 유한 기본값(8192)을 유지한다.
    try:
        mt = int(max_tokens) if max_tokens is not None else 0
    except (TypeError, ValueError):
        mt = 0
    if mt <= 0:
        mt = AI_DEFAULT_MAX_TOKENS["claude"]
    payload = {
        "model": model,
        "max_tokens": mt,
        "system": system_prompt or AI_SYSTEM_PROMPT,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
    }
    headers = {"x-api-key": api_key, "anthropic-version": cfg.get("anthropic_version", "2023-06-01")}
    data = _post_ai_json(url, headers, payload, timeout, api_key, "claude", cfg["env_key"])
    text = _extract_claude_text(data, model)
    return text, model, [{"model": model, "status": "ok"}]


def _ollama_native_base(base):
    """Ollama 네이티브 API(/api/chat) 주소인지: 예 http://localhost:11434/api"""
    try:
        u = urlparse(str(base or ""))
    except ValueError:
        return False
    return (u.path or "").rstrip("/").lower().endswith("/api")


def _chat_completions_url(provider, base):
    """OpenAI 호환 /chat/completions 주소 보정(로컬 루트만 적은 경우 /v1 자동 보충)."""
    b = (base or "").rstrip("/")
    if b.endswith("/chat/completions"):
        return b
    if b.endswith("/v1"):
        return b + "/chat/completions"
    if provider in ("ollama", "lmstudio"):
        return b + "/v1/chat/completions"
    return b + "/chat/completions"


def _call_ollama_native(api_key, prompt, model, base, timeout, system_prompt=None, max_tokens=None):
    """Ollama 네이티브 /api/chat. no-cap 이면 options.num_predict = -1(출력 토큰 무제한)."""
    url = (base or "").rstrip("/") + "/chat"
    options = {"temperature": 0.2}
    if max_tokens is None:
        options["num_predict"] = -1  # 로컬 LLM no-cap: 상한 없음
    else:
        try:
            mt = int(max_tokens)
        except (TypeError, ValueError):
            mt = 0
        options["num_predict"] = mt if mt > 0 else -1
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt or AI_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "stream": False,
        "options": options,
    }
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    cfg = AI_PROVIDERS["ollama"]
    data = _post_ai_json(url, headers, payload, timeout, api_key, "ollama", cfg["env_key"])
    text = _extract_chat_text(data, "ollama", model)
    return text, model, [{"model": model, "status": "ok"}]


def _call_chat_provider(provider, api_key, prompt, model, base, timeout, system_prompt=None, max_tokens=None):
    cfg = AI_PROVIDERS[provider]
    base = (base or cfg["default_base"]).rstrip("/")
    if provider == "ollama" and _ollama_native_base(base):
        return _call_ollama_native(api_key, prompt, model, base, timeout, system_prompt, max_tokens)
    url = _chat_completions_url(provider, base)
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt or AI_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "stream": False,
    }
    # max_tokens=None(로컬 LLM no-cap 또는 명시 0) 이면 필드를 아예 보내지 않아 상한을 두지 않는다.
    # 유료 API 는 안전한 유한 상한(기본 8192)을 유지한다.
    if max_tokens is not None:
        try:
            mt = int(max_tokens)
        except (TypeError, ValueError):
            mt = 0
        if mt > 0:
            payload["max_tokens"] = mt
    if provider == "deepseek":
        payload["thinking"] = {"type": "disabled"}
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    data = _post_ai_json(url, headers, payload, timeout, api_key, provider, cfg["env_key"])
    text = _extract_chat_text(data, provider, model)
    return text, model, [{"model": model, "status": "ok"}]


def _call_ai_provider(ai_cfg, prompt, system_prompt=None):
    provider = ai_cfg["provider"]
    mt = _cfg_max_tokens(ai_cfg)
    if provider == "gemini":
        return _call_gemini(ai_cfg["api_key"], prompt, ai_cfg["model"], ai_cfg.get("base"), ai_cfg["timeout"], mt)
    if provider == "claude":
        return _call_claude(ai_cfg["api_key"], prompt, ai_cfg["model"], ai_cfg.get("base"), ai_cfg["timeout"], system_prompt, mt)
    if provider in ("deepseek", "openai", "ollama", "lmstudio"):
        return _call_chat_provider(provider, ai_cfg["api_key"], prompt, ai_cfg["model"], ai_cfg.get("base"), ai_cfg["timeout"], system_prompt, mt)
    raise AiApiError(
        f"지원하지 않는 AI 제공자: {provider} (지원: gemini, deepseek, openai, claude, ollama, lmstudio)", provider=provider
    )


def _detect_provider_from_env():
    # ollama/lmstudio 는 키가 필요 없어 자동 감지 대상에서 제외합니다(실수로 로컬 호출하지 않도록 명시 선택).
    for p in ("gemini", "deepseek", "openai", "claude"):
        if os.environ.get(AI_PROVIDERS[p]["env_key"], "").strip():
            return p
    return None


def _find_ollama_env():
    if os.environ.get("OLLAMA_BASE_URL", "").strip() or os.environ.get("OLLAMA_MODEL", "").strip():
        return "ollama"
    if os.environ.get("LMSTUDIO_BASE_URL", "").strip() or os.environ.get("LMSTUDIO_MODEL", "").strip():
        return "lmstudio"
    return None


def _http_get_json(url, timeout):
    """로컬 LLM 모델 목록 조회용 GET (실패해도 예외 대신 (None, 오류문자열) 반환)."""
    req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        with _open_no_redirect(req, timeout) as resp:
            raw = resp.read(1024 * 1024)
    except urllib.error.HTTPError as he:
        return None, f"HTTP {int(getattr(he, 'code', 0) or 0)}"
    except (urllib.error.URLError, TimeoutError, socket.timeout, OSError) as ue:
        reason = getattr(ue, "reason", ue)
        return None, f"{type(reason).__name__}: {str(reason)[:120]}"
    try:
        return json.loads(raw.decode("utf-8", errors="replace")), None
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
        return None, f"JSON {type(exc).__name__}"


def _extract_model_names(data, kind):
    """모델 목록 JSON에서 모델명을 원형 그대로(슬래시·콜론 보존) 추출합니다."""
    names = []
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        if kind == "openai" and isinstance(data.get("data"), list):
            items = data["data"]
        elif isinstance(data.get("models"), list):
            items = data["models"]
        elif isinstance(data.get("data"), list):
            items = data["data"]
        else:
            items = []
    else:
        items = []
    for it in items:
        name = None
        if isinstance(it, str):
            name = it
        elif isinstance(it, dict):
            for key in ("name", "model", "id"):
                val = it.get(key)
                if isinstance(val, str) and val.strip():
                    name = val.strip()
                    break
        if name and name not in names:
            names.append(name)
    return names


def _discover_local_models(base_url, timeout):
    """로컬 LLM 모델 자동 감지.
    1) GET {host}/api/ps (Ollama, 현재 메모리에 올라온 실행 중 모델)
    2) 없으면 GET {host}/api/tags (Ollama, 설치된 모델)
    3) 없으면 GET {base_url}/models (OpenAI 호환: LM Studio / vLLM / llama.cpp)
    """
    result = {"running": [], "installed": [], "all": [], "source": None, "errors": [],
              "checked": []}
    base = (base_url or "").rstrip("/")
    host = base[:-3] if base.endswith("/v1") else base
    t = max(3, min(10, timeout))

    url = host + "/api/ps"
    result["checked"].append(url)
    data, err = _http_get_json(url, t)
    if data is None:
        if err:
            result["errors"].append(f"/api/ps: {err}")
    else:
        names = _extract_model_names(data, "ollama")
        if names:
            result["running"] = names
            result["all"] = list(names)
            result["source"] = "실행 중(/api/ps)"
            return result

    url = host + "/api/tags"
    result["checked"].append(url)
    data, err = _http_get_json(url, t)
    if data is None:
        if err:
            result["errors"].append(f"/api/tags: {err}")
    else:
        names = _extract_model_names(data, "ollama")
        if names:
            result["installed"] = names
            result["all"] = list(names)
            result["source"] = "설치됨(/api/tags)"
            return result

    url = base + "/models"
    result["checked"].append(url)
    data, err = _http_get_json(url, t)
    if data is None:
        if err:
            result["errors"].append(f"/models: {err}")
    else:
        names = _extract_model_names(data, "openai")
        if names:
            result["installed"] = names
            result["all"] = list(names)
            result["source"] = "OpenAI 호환(/models)"
    return result


def _pick_local_model_auto(models):
    """--no-prompt/자동 선택용 우선순위: 임베딩류 제외, 코딩/Qwen 우선, 동점이면 첫 번째."""
    def score(m):
        low = m.lower()
        sc = 0
        if any(k in low for k in ("embed", "whisper", "tts", "rerank")):
            sc -= 100
        if "qwen" in low:
            sc += 30
        if "coder" in low:
            sc += 20
        if "code" in low:
            sc += 10
        if "deepseek" in low:
            sc += 8
        if "devstral" in low or "codestral" in low:
            sc += 8
        if "llama" in low:
            sc += 4
        if "mistral" in low:
            sc += 3
        return sc

    best = None
    best_score = None
    for m in models:
        sc = score(m)
        if best is None or sc > best_score:
            best, best_score = m, sc
    return best


def _resolve_local_model(base_url, timeout, interactive, explicit_model, default_model=None):
    """로컬 모델명 결정: 직접 지정 > 실행 중(/api/ps) > 설치됨(/api/tags) > OpenAI /models > 기본값."""
    info = {"model": None, "source": None, "running": [], "installed": [], "candidates": [], "errors": []}
    if explicit_model:
        info["model"] = explicit_model.strip()
        info["source"] = "직접 지정(--ai-model 또는 OLLAMA_MODEL)"
        return info
    disc = _discover_local_models(base_url, timeout)
    info["running"] = disc["running"]
    info["installed"] = disc["installed"]
    info["candidates"] = disc["all"]
    info["errors"] = disc["errors"]
    cands = disc["all"]
    if not cands:
        info["model"] = AI_PROVIDERS["ollama"]["default_model"] if default_model is None else default_model
        info["source"] = "기본값(모델 목록 감지 실패" + (": " + "; ".join(disc["errors"])[:160] if disc["errors"] else "") + ")"
        return info
    auto = _pick_local_model_auto(cands)
    if interactive and len(cands) > 1:
        print(f"[AI] {disc['source']} 로컬 LLM 모델 {len(cands)}개를 찾았습니다:")
        for i, m in enumerate(cands, 1):
            print(f"    [{i}] {m}" + ("  (자동 추천)" if m == auto else ""))
        try:
            ans = input(f"사용할 모델 번호 선택 [Enter=자동: {auto}]: ").strip()
        except (EOFError, KeyboardInterrupt, OSError):
            ans = ""
        chosen = None
        if ans.isdigit():
            idx = int(ans)
            if 1 <= idx <= len(cands):
                chosen = cands[idx - 1]
        if chosen is None:
            chosen = auto
            info["source"] = f"{disc['source']} / 자동 선택"
        else:
            info["source"] = f"{disc['source']} / 사용자 선택 [{ans}]"
        info["model"] = chosen
    else:
        info["model"] = auto
        info["source"] = f"{disc['source']} / " + ("자동 선택(Qwen/코딩 우선)" if len(cands) > 1 else "1개 자동")
    return info


def _prompt_api_key(provider):
    env_name = AI_PROVIDERS[provider]["env_key"]
    try:
        key = getpass.getpass(f"{provider} API 키 입력 (환경변수 {env_name}, 화면에 표시되지 않음): ").strip()
    except (EOFError, KeyboardInterrupt, OSError):
        return ""
    return key


def _build_mod_ai_summary(mod):
    st = mod["stats"]
    structure = mod.get("structure", {})
    return {
        "mod": {
            "jar_file": mod["jar_file"],
            "mod_id": mod["mod_id"],
            "name": mod["name"],
            "version": mod["version"],
            "loaders": mod["loaders"],
            "description": (mod.get("description") or "")[:300],
            "grade": mod["grade"],
            "grade_reasons": mod["grade_reasons"],
        },
        "code_structure": {
            "class_count": mod["class_count"],
            "class_bytes_total": structure.get("class_bytes_total", 0),
            "mixin_files": [
                {
                    "file": mf["file"],
                    "package": mf["package"],
                    "mixins": len(mf["mixins"]),
                    "client": len(mf["client"]),
                    "server": len(mf["server"]),
                    "class_names": (mf["mixins"] + mf["client"] + mf["server"])[:20],
                }
                for mf in mod["mixin_files"]
            ][:10],
            "categories": {k: v[:5] for k, v in mod["categories"].items()},
            "packages": structure.get("packages", [])[:25],
            "class_samples": structure.get("class_samples", [])[:120],
            "class_string_clues": structure.get("string_clues", [])[:60],
        },
        "assets_extracted": {
            "textures": st["textures"],
            "item_models": st["item_models"],
            "block_models": st["block_models"],
            "texture_namespaces": st.get("texture_namespaces", []),
            "item_texture_keys": st.get("item_texture_keys", [])[:60],
            "terrain_texture_keys": st.get("terrain_texture_keys", [])[:60],
            "model_list": st.get("model_list", [])[:60],
            "block_model_list": st.get("block_model_list", [])[:60],
            "lang_files": st["lang_files"],
            "lang_entries": st["lang_entries"],
            "sound_files": st["sound_files"],
            "sound_events": st["sound_events"],
            "sound_event_names": st.get("sound_event_names", [])[:40],
        },
        "recipes": {
            "converted": [
                {"source": r["source"], "java_type": r["java_type"], "identifier": r["identifier"]}
                for r in st["recipes_converted"]
            ][:40],
            "skipped": [
                {"source": r["file"], "type": r["type"], "reason": r["reason"]} for r in st["recipes_skipped"]
            ][:40],
        },
    }


def _build_ai_prompt(summary, char_limit=None):
    """char_limit: None=기본 12,000자, 0=무제한(자르지 않음), >0=지정 글자 수."""
    import copy as _copy
    data = _copy.deepcopy(summary)
    limit = AI_PROMPT_CHAR_LIMIT if char_limit is None else int(char_limit)
    drop_order = ["class_string_clues", "class_samples", "packages"]

    def _size(obj):
        return len(json.dumps(obj, ensure_ascii=False, indent=1))

    if limit > 0:
        # 1) 단서 제거 순서로 크기 줄이기
        for key in drop_order:
            if _size(data) <= limit:
                break
            data["code_structure"].pop(key, None)
        # 2) 목록 절반씩 줄이기
        list_paths = [
            ("code_structure", "class_samples"), ("code_structure", "packages"), ("code_structure", "class_string_clues"),
            ("assets_extracted", "item_texture_keys"), ("assets_extracted", "terrain_texture_keys"),
            ("assets_extracted", "model_list"), ("assets_extracted", "block_model_list"),
            ("assets_extracted", "sound_event_names"), ("recipes", "converted"), ("recipes", "skipped"),
        ]
        guard = 0
        while _size(data) > limit and guard < 40:
            guard += 1
            shrunk = False
            for sect, key in list_paths:
                val = data.get(sect, {}).get(key)
                if isinstance(val, list) and len(val) > 1:
                    data[sect][key] = val[: max(1, len(val) // 2)]
                    shrunk = True
                    if _size(data) <= limit:
                        break
            if not shrunk:
                break
        summary_json = json.dumps(data, ensure_ascii=False, indent=1)
        if len(summary_json) > limit:
            summary_json = summary_json[:limit]
    else:
        # 0 = 무제한: 어떤 목록도 줄이거나 자르지 않고 전체 분석 요약을 그대로 쓰낸다.
        summary_json = json.dumps(data, ensure_ascii=False, indent=1)
    prompt = (
        "아래는 PC 모드(.jar)를 분석한 구조·메타데이터·추출 자산 요약입니다. "
        "(*.class 바이트코드 원본은 전송하지 않았고, 문자열 단서 일부만 포함됩니다.)\n"
        "이 모드를 PaperMC 서버(plugins/, Geyser 크로스플레이)에서 재구현하기 위한 '초안'을 "
        "위 시스템 지시의 스키마에 맞는 fenced ```json 코드 블록 하나로만 반환하세요.\n\n"
        "=== 모드 분석 요약 (JSON) ===\n" + summary_json + "\n=== 끝 ===\n"
    )
    if limit <= 0:
        return prompt
    return prompt[: limit + 1500]


_AI_FENCE_RE = re.compile(r"```([A-Za-z0-9_+\-]*)[ \t]*([^\n]*)\n(.*?)```", re.DOTALL)


def _try_json(text):
    try:
        return json.loads(text)
    except (json.JSONDecodeError, ValueError, TypeError):
        return None


def _extract_fence_path(meta):
    if not meta:
        return None
    m = re.search(r"(?:path|file|filename|name|title)\s*[=:]\s*[\"']?([^\s\"']+)", meta, re.IGNORECASE)
    if m:
        return m.group(1)
    for tok in meta.replace(",", " ").split():
        if "." in tok or "/" in tok:
            return tok.strip("\"'")
    return None


def _absorb_structured(obj, result):
    if not isinstance(obj, dict):
        return False
    absorbed = False
    files = obj.get("files")
    if isinstance(files, list):
        for it in files:
            if isinstance(it, dict) and isinstance(it.get("path"), str) and isinstance(it.get("content"), str):
                result["files"].append({"path": it["path"], "content": it["content"], "origin": "json"})
                absorbed = True
    elif isinstance(files, dict):
        for p, c in files.items():
            if isinstance(p, str) and isinstance(c, str):
                result["files"].append({"path": p, "content": c, "origin": "json"})
                absorbed = True
    for key in ("summary", "paper_plugin_plan", "bedrock_limits", "notes"):
        val = obj.get(key)
        if isinstance(val, str) and val.strip():
            result["notes"][key] = val.strip()
            absorbed = True
    for key in ("plugins_needed", "geyser_settings", "verification_checklist", "steps", "limitations"):
        val = obj.get(key)
        if isinstance(val, list):
            items = [str(x).strip() for x in val if isinstance(x, (str, int, float)) and str(x).strip()]
            if items:
                result["notes"][key] = items[:40]
                absorbed = True
    return absorbed


def _parse_ai_response(text):
    """AI 응답에서 JSON 구조와 코드 블록 파일들을 분리합니다."""
    result = {"structured": False, "files": [], "notes": {}, "unparsed_blocks": 0}
    stripped = (text or "").strip()
    if stripped.startswith("{"):
        obj = _try_json(stripped)
        if isinstance(obj, dict) and _absorb_structured(obj, result):
            result["structured"] = True
    for lang, meta, content in _AI_FENCE_RE.findall(text or ""):
        lang_l = (lang or "").strip().lower()
        meta = (meta or "").strip()
        content = content.strip("\n")
        if content.startswith("{") and (lang_l in ("json", "", "jsonc", "json5")):
            obj = _try_json(content)
            if isinstance(obj, dict) and _absorb_structured(obj, result):
                result["structured"] = True
                continue
        path_hint = _extract_fence_path(meta)
        if path_hint:
            result["files"].append({"path": path_hint, "content": content, "origin": "fence"})
        elif lang_l in AI_LANG_EXT:
            result["files"].append({"path": None, "content": content, "origin": "fence", "lang": lang_l})
        else:
            result["unparsed_blocks"] += 1
    return result


def _safe_ai_relpath(raw):
    if not isinstance(raw, str):
        return None
    p = raw.strip().strip("\"'`").replace("\\", "/")
    if not p or len(p) > 240:
        return None
    if any(ord(ch) < 32 for ch in p):
        return None
    if p.startswith("/") or p.startswith("~") or re.match(r"^[A-Za-z]:", p):
        return None
    segs = p.split("/")
    if len(segs) > AI_MAX_PATH_DEPTH:
        return None
    clean = []
    for seg in segs:
        seg = seg.strip()
        if seg in ("", ".", ".."):
            return None
        if seg.endswith(".") or seg.endswith(" "):
            return None
        seg = re.sub(r'[<>:"|?*]', "_", seg)
        if len(seg) > 80 or _is_windows_reserved(seg):
            return None
        clean.append(seg)
    rel = "/".join(clean)
    ext = os.path.splitext(rel)[1].lower()
    if ext not in AI_ALLOWED_EXTS:
        return None
    return rel


def _write_ai_files(draft_dir, entries):
    files_root = os.path.join(draft_dir, "files")
    written = []
    skipped = []
    total_chars = 0
    written_set = set()
    snippet_idx = 0
    try:
        os.makedirs(files_root, exist_ok=True)
    except OSError as exc:
        return [], [{"path": "(files 폴더)", "reason": f"폴더 생성 실패: {type(exc).__name__}"}]
    root_abs = os.path.abspath(files_root)
    for entry in entries:
        raw_path = entry.get("path")
        label = str(raw_path) if raw_path is not None else "(이름 없는 코드 블록)"
        if len(written) >= AI_MAX_FILES:
            skipped.append({"path": label[:120], "reason": f"파일 수 상한({AI_MAX_FILES}) 초과"})
            continue
        content = entry.get("content")
        if not isinstance(content, str) or not content.strip():
            skipped.append({"path": label[:120], "reason": "내용이 비어 있음"})
            continue
        if len(content) > AI_MAX_FILE_CHARS:
            skipped.append({"path": label[:120], "reason": f"파일당 크기 상한({AI_MAX_FILE_CHARS}자) 초과"})
            continue
        if total_chars + len(content) > AI_MAX_TOTAL_CHARS:
            skipped.append({"path": label[:120], "reason": f"전체 크기 상한({AI_MAX_TOTAL_CHARS}자) 초과"})
            continue
        if raw_path is None:
            snippet_idx += 1
            ext = AI_LANG_EXT.get((entry.get("lang") or "").lower(), ".txt")
            rel = f"snippets/ai_snippet_{snippet_idx}{ext}"
        else:
            rel = _safe_ai_relpath(raw_path)
            if rel is None:
                skipped.append({"path": label[:120], "reason": "안전하지 않은 경로(.. / 절대경로 / 허용되지 않은 확장자) — 차단"})
                continue
        # 중복 경로는 덮어쓰지 않고 번호를 붙임
        base_rel = rel
        n = 2
        while rel in written_set:
            stem, ext = os.path.splitext(base_rel)
            rel = f"{stem}_{n}{ext}"
            n += 1
        dest = os.path.abspath(os.path.join(files_root, *rel.split("/")))
        try:
            if os.path.commonpath([root_abs, dest]) != root_abs:
                skipped.append({"path": rel, "reason": "경로 탈출 차단(commonpath)"})
                continue
        except ValueError:
            skipped.append({"path": rel, "reason": "경로 검증 실패"})
            continue
        try:
            parent = os.path.dirname(dest)
            if parent:
                os.makedirs(parent, exist_ok=True)
            with open(dest, "w", encoding="utf-8", newline="\n") as f:
                f.write(content if content.endswith("\n") else content + "\n")
        except OSError as exc:
            skipped.append({"path": rel, "reason": f"저장 실패: {type(exc).__name__}"})
            continue
        written.append(rel)
        written_set.add(rel)
        total_chars += len(content)
    return written, skipped


_AI_CAPABILITY = {
    "paper": {
        "commands": "커맨드는 Paper 플러그인 커맨드로 재구현하면 Bedrock 플레이어도 그대로 사용할 수 있습니다.",
        "config": "모드 설정은 플러그인 config.yml 등으로 옮길 수 있습니다.",
        "networking": "서버 측 패킷 처리는 플러그인으로 다시 구현해야 합니다(클라이언트 모드 프로토콜은 사용 불가).",
        "worldgen": "월드 생성은 서버가 담당하므로 Paper 플러그인/데이터팩(Terra 등)으로 재현하면 Bedrock도 같은 월드를 봅니다.",
        "loot": "전리품 테이블은 데이터팩/플러그인으로 이식 가능성이 있습니다(모드 아이템 참조 정리 필요).",
        "advancements": "진행 과제는 데이터팩으로 이식 가능성이 있습니다.",
        "tags": "태그는 데이터팩/플러그인 로직으로 대체할 수 있습니다.",
    },
    "partial": {
        "entity": "커스텀 엔티티는 MythicMobs(+ModelEngine) 등으로 일부 재현 가능하며 Bedrock 표시용 애드온이 별도로 필요합니다.",
        "ai": "커스텀 AI는 서버가 계산하므로 MythicMobs 등으로 재구현 가능합니다.",
        "blockentity": "커스텀 블록/기계는 ItemsAdder·Oraxen·Nexo 등으로 일부 재현 가능하며 Geyser 블록/아이템 매핑이 필요합니다.",
        "gui": "서버 인벤토리 GUI는 DeluxeMenus 등으로, Bedrock Form UI는 Geyser 폼 API로 일부 재현 가능합니다.",
        "mixins": "Mixin은 바이트코드 패치라 Bedrock으로 전달되지 않습니다. 동작을 Paper API 이벤트/커맨드로 다시 구현해야 합니다.",
    },
    "bedrock_limit": {
        "shader": "Java 셰이더(OptiFine/Iris·코어 셰이더)는 Bedrock에서 동작하지 않습니다.",
        "client": "클라이언트 전용 기능(F키, 렌더링, HUD, 미니맵 등)은 서버 플러그인으로 옮길 수 없고 Bedrock 클라이언트 애드온이 별도로 필요합니다.",
        "rendering": "엔티티 렌더러/모델 레이어 코드는 Bedrock 애드온/리소스팩으로만 대체 가능하며 자동 이식 불가입니다.",
    },
}


def _write_ai_plan(draft_dir, mod, ai_result, parsed):
    notes = parsed.get("notes") or {}
    cats = mod.get("categories", {})
    feasible = [c for c in cats if c in _AI_CAPABILITY["paper"]]
    partial = [c for c in cats if c in _AI_CAPABILITY["partial"]]
    limits = [c for c in cats if c in _AI_CAPABILITY["bedrock_limit"]]
    st = mod["stats"]
    lines = [
        f"# AI 재구현 초안 계획 - {mod['name']} ({mod['mod_id']}) {mod['version']}",
        "",
        f"- 생성 시각: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        f"- 원본 jar: {mod['jar_file']} (등급: {mod['grade']})",
        f"- AI 제공자/모델: {ai_result.get('provider')} / {ai_result.get('model')}",
        f"- 초안 파일 수: {len(ai_result.get('files_written') or [])}개",
        "",
        "> ⚠️ 이 계획과 파일은 AI가 생성한 재구현 **초안**이며, 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.",
        "> 서버에 넣기 전에 직접 검토·컴파일·테스트하세요. (자세한 내용은 README_주의사항.txt)",
        "",
        "## 1. 원본 모드 요약",
        f"- 로더: {', '.join(mod['loaders'])} / 클래스 {mod['class_count']}개 / Mixin 클래스 {mod['mixin_class_total']}개",
        f"- 감지 카테고리: {', '.join(f'{CATEGORY_LABELS.get(k, k)}({len(v)})' for k, v in cats.items()) or '없음'}",
        f"- 추출 자산: 텍스처 {st['textures']}개, 언어 파일 {len(st['lang_files'])}개({st['lang_entries']}항목), "
        f"사운드 파일 {st['sound_files']}개(이벤트 {st['sound_events']}건), 모델 매핑 초안 {st['mapping_entries']}건, "
        f"레시피 변환 {len(st['recipes_converted'])}건/건너뜀 {len(st['recipes_skipped'])}건",
        "- 분석 리포트: mod_conversion_report.txt / mod_conversion_report.json",
        "",
        "## 2. PaperMC 플러그인으로 구현 가능한 부분",
    ]
    if feasible:
        for c in feasible:
            alts = CATEGORY_ALTERNATIVES.get(c) or []
            hint = alts[0][0] if alts else ""
            lines.append(f"- **{CATEGORY_LABELS.get(c, c)}**: {_AI_CAPABILITY['paper'][c]}" + (f" (권장: {hint})" if hint else ""))
    else:
        lines.append("- 이 모드에서 서버 플러그인으로 바로 옮길 수 있는 범주는 감지되지 않았습니다.")
    if notes.get("paper_plugin_plan"):
        lines += ["", "### AI 제안 구현 계획", "", str(notes["paper_plugin_plan"])[:6000]]
    lines += ["", "## 3. 일부만 가능 / 별도 플러그인·애드온이 필요한 부분"]
    if partial:
        for c in partial:
            lines.append(f"- **{CATEGORY_LABELS.get(c, c)}**: {_AI_CAPABILITY['partial'][c]}")
    else:
        lines.append("- 해당 항목 없음.")
    if feasible or partial:
        lines.append("")
        lines.append("참고: 추출된 리소스팩 초안(rp/, *_RP_draft.mcpack)과 매핑 초안(geyser_custom_mappings_draft.json)은")
        lines.append("Geyser packs/ 와 custom_mappings/ 에 검토 후 배치해야 Bedrock에서 보입니다.")
    lines += ["", "## 4. Bedrock 클라이언트/엔진 한계로 재현 불가한 부분"]
    if limits:
        for c in limits:
            lines.append(f"- **{CATEGORY_LABELS.get(c, c)}**: {_AI_CAPABILITY['bedrock_limit'][c]}")
    else:
        lines.append("- 감지된 카테고리 중 Bedrock 엔진 한계로 명확히 불가능한 항목은 없습니다. 단, 커스텀 렌더링/애니메이션/UI는 별도 검증이 필요합니다.")
    if notes.get("bedrock_limits"):
        lines += ["", str(notes["bedrock_limits"])[:4000]]
    lines += [
        "",
        "## 5. 필요한 플러그인 / Geyser 설정",
        "- Geyser-Spigot.jar + Floodgate-Spigot.jar 를 server/plugins/ 에 배치",
        "- Geyser config.yml gameplay.enable-custom-content: true (커스텀 아이템/매핑 사용 시)",
        "- Geyser config.yml gameplay.force-resource-packs / enable-integrated-pack 점검(자동 수정 안 함)",
        "- server/plugins/Geyser-Spigot/packs/ 에 리소스팩 초안(*_RP_draft.mcpack) 배치",
        "- server/plugins/Geyser-Spigot/custom_mappings/ 에 매핑 초안(검토 후) 배치",
    ]
    for p in notes.get("plugins_needed") or []:
        lines.append(f"- AI 제안 플러그인: {p}")
    for g in notes.get("geyser_settings") or []:
        lines.append(f"- AI 제안 Geyser 설정: {g}")
    lines += [
        "",
        "## 6. 수동 검증 체크리스트",
        "- [ ] AI가 만든 모든 파일을 직접 읽고 위험한 코드(임의 명령 실행, 네트워크 호출, 파일 삭제)가 없는지 확인",
        "- [ ] PaperMC 버전(서버 jar)에 맞는 API인지 확인하고 직접 컴파일 (예: gradle build)",
        "- [ ] 서버 테스트 월드(백업 필수)에서 먼저 실행하고 콘솔 오류 확인",
        "- [ ] Java 클라이언트와 Bedrock 클라이언트 양쪽에서 동작 확인",
        "- [ ] Geyser 로그에 매핑/리소스팩 오류가 없는지 확인",
        "- [ ] 원본 모드의 라이선스·재배포 조건 준수",
    ]
    for c in notes.get("verification_checklist") or []:
        lines.append(f"- [ ] {c}")
    lines += ["", "## 7. AI 생성 파일 목록 (files/)"]
    fw = ai_result.get("files_written") or []
    if fw:
        for f in fw:
            lines.append(f"- files/{f}")
    else:
        lines.append("- 생성된 파일 없음")
    if ai_result.get("files_skipped"):
        lines.append("")
        lines.append("### 저장하지 않은 항목 (안전/형식)")
        for s in ai_result["files_skipped"]:
            lines.append(f"- `{s.get('path')}` : {s.get('reason')}")
    if notes.get("summary"):
        lines += ["", "## 8. AI 요약", "", str(notes["summary"])[:4000]]
    lines += [
        "",
        "---",
        "이 문서는 mod_converter.py 의 선택 기능(--ai-rebuild)으로 생성된 초안입니다. 자동 완전 변환이 아닙니다.",
    ]
    with open(os.path.join(draft_dir, "AI_REBUILD_PLAN.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


AI_README_TEXT = """================================================================
 AI 재구현 초안 - 주의사항 (반드시 읽어주세요)
================================================================

이 결과물은 AI가 생성한 재구현 초안이며, 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다. 서버에 넣기 전 직접 검토·컴파일·테스트하세요.

[추가 안내]
1. AI가 생성한 Java/설정 파일은 검증되지 않은 코드입니다. 임의의 명령 실행, 네트워크 접근, 파일 삭제 코드가
   들어 있을 수 있으니 서버에 넣기 전에 반드시 파일을 하나씩 직접 읽어보세요.
2. PaperMC 버전과 모드 버전이 다르면 존재하지 않는 API 때문에 컴파일이 실패할 수 있습니다.
3. Bedrock 클라이언트는 Java 모드 코드를 실행하지 않습니다. Geyser 매핑/리소스팩이 함께 준비되지 않으면
   Bedrock에서 보이지 않을 수 있습니다.
4. 원본 모드의 라이선스·배포 조건을 확인하고, 재배포가 허용되지 않은 자산을 그대로 올리지 마세요.
5. API 키는 환경변수 또는 실행 중 입력으로만 쓰이며, 이 폴더/리포트/로그에 저장되지 않습니다.
6. AI 호출에 전송된 것은 분석 요약(구조·메타데이터·문자열 단서·자산 목록)뿐이며, *.class 바이트코드 원본은
   전송하지 않았습니다. 다만 모드 내부 문자열 일부가 요약에 포함될 수 있으니 민감한 정보가 있는 모드는 전송을 피하세요.
7. [SSRF 주의] AI 베이스 URL 환경변수(GEMINI_API_BASE, DEEPSEEK_API_BASE, OPENAI_BASE_URL, OLLAMA_BASE_URL)는
   본인이 신뢰하는 서버의 http(s) 주소로만 설정하세요. 신뢰할 수 없는 주소를 넣으면 모드 분석 요약이 그 서버로 전송됩니다.
"""


def _run_ai_for_mod(base, mod, ai_cfg):
    """--ai-rebuild 진입점. 기본은 5단계 파이프라인, ai_cfg['pipeline']==False 면 기존 단일 호출(레거시) 호환."""
    if ai_cfg.get("pipeline", True):
        return _run_pipeline_for_mod(base, mod, ai_cfg)
    return _run_ai_for_mod_legacy(base, mod, ai_cfg)


def _run_ai_for_mod_legacy(base, mod, ai_cfg):
    draft_rel = (mod["outputs"]["folder"].rstrip("/") + "/ai_rebuild_draft")
    draft_dir = os.path.join(base, *draft_rel.split("/"))
    summary = _build_mod_ai_summary(mod)
    prompt = _build_ai_prompt(summary, _cfg_prompt_limit(ai_cfg))
    api_key = ai_cfg.get("api_key") or ""
    result = {
        "status": "error",
        "provider": ai_cfg.get("provider"),
        "model": ai_cfg.get("model"),
        "error": None,
        "draft_dir": draft_rel,
        "files_written": [],
        "files_skipped": [],
        "prompt_chars": len(prompt),
    }
    try:
        text, model_used, attempts = _call_ai_provider(ai_cfg, prompt)
    except AiApiError as exc:
        msg = _redact_secret(str(exc), api_key)
        result["error"] = msg
        result["attempts"] = getattr(exc, "attempts", [])
        try:
            os.makedirs(draft_dir, exist_ok=True)
            with open(os.path.join(draft_dir, "AI_ERROR.txt"), "w", encoding="utf-8", newline="\n") as f:
                f.write(
                    "AI 재구현 초안 생성 실패\n"
                    + "=" * 50 + "\n\n[안내]\n" + msg + "\n\n"
                    + "[보존된 결과]\n"
                    + f"- 기존 자산 추출 결과({mod['outputs']['folder']}/rp, bp, *.mcpack)는 그대로 보존되었습니다.\n"
                    + "- API 키는 어디에도 저장/출력되지 않았습니다.\n"
                    + "- 키·모델·제공자를 바꿔 다시 실행하거나, --ai-rebuild 없이 기본 분석만 사용해도 됩니다.\n"
                )
        except OSError:
            pass
        return result

    result["model"] = model_used
    result["attempts"] = attempts
    parsed = _parse_ai_response(text)
    # AI 노트도 키 문자열이 섞일 수 있으니 마스킹
    result["has_structured_plan"] = bool(parsed["structured"])
    if not parsed["files"] and not parsed["structured"] and not parsed["notes"]:
        result["status"] = "parse_error"
        result["error"] = (
            "AI 응답에서 JSON/코드 블록을 찾지 못했습니다. 원문을 ai_response_raw.txt 로 저장했으니 확인해 주세요. "
            "(기존 자산 추출 결과는 보존됨)"
        )
        try:
            os.makedirs(draft_dir, exist_ok=True)
            with open(os.path.join(draft_dir, "ai_response_raw.txt"), "w", encoding="utf-8", newline="\n") as f:
                f.write(_redact_secret(text, api_key)[:AI_MAX_FILE_CHARS])
            with open(os.path.join(draft_dir, "README_주의사항.txt"), "w", encoding="utf-8", newline="\n") as f:
                f.write(AI_README_TEXT)
        except OSError:
            pass
        return result

    try:
        os.makedirs(draft_dir, exist_ok=True)
        written, skipped = _write_ai_files(draft_dir, parsed["files"])
        result["files_written"] = written
        result["files_skipped"] = skipped
        result["notes"] = {
            k: (_redact_secret(v, api_key) if isinstance(v, str) else [_redact_secret(x, api_key) for x in v])
            for k, v in parsed["notes"].items()
        }
        parsed["notes"] = result["notes"]
        _write_ai_plan(draft_dir, mod, result, parsed)
        with open(os.path.join(draft_dir, "README_주의사항.txt"), "w", encoding="utf-8", newline="\n") as f:
            f.write(AI_README_TEXT)
        result["status"] = "ok"
    except OSError as exc:
        result["status"] = "error"
        result["error"] = f"초안 파일 저장 실패: {type(exc).__name__}: {_redact_secret(str(exc), api_key)}"
    return result


# ---------------------------------------------------------------------------
# 5단계 AI 재구현 파이프라인 (Stage 1~5)
#   Gate 0: 사전 AI 역량/포맷 체크(짧은 JSON 스키마 핑)
#   Stage 1: 정밀 분해/분석 -> analysis_blueprint.json + 게이트 검증
#   Stage 2: 파일/기능별 분리 생성 (Chunk A~D) + 청크별 통과 게이트(검사->수정->재검사)
#   Stage 3: 통합 조립 (파일 안전 기록 + UUID/의존성/텍스처 경로 자동 연결)
#   Stage 4: 통합 2회 연속 교차 검증 + 문제 파일만 재수정(최대 2회/예산별) 루프
#   Stage 5: 최종 종합 리포트 (pipeline_report.json + 파이프라인_검증리포트.txt)
#   토큰 예산/탐색 강도 모드: auto|low|medium|high|adaptive|unlimited
# ---------------------------------------------------------------------------
AI_PIPELINE_PROMPT_VERSION = "mod-rebuild-pipeline-v1"
AI_BUDGET_MODES = ("auto", "low", "medium", "high", "adaptive", "unlimited")
AI_BUDGET_PROFILES = {
    "low": {
        "max_retries": 1, "prompt_chars": 3500, "gate_checks": 1,
        "integrated_required": 2, "integrated_max_repairs": 1, "detail": "brief", "max_full_rounds": 1,
        "label": "low(절약: 요약 축소, max_retries=1, 최소 재검사)",
    },
    "medium": {
        "max_retries": 2, "prompt_chars": 6000, "gate_checks": 2,
        "integrated_required": 2, "integrated_max_repairs": 2, "detail": "normal", "max_full_rounds": 2,
        "label": "medium(균형: 핵심 분석, max_retries=2, 단계별 게이트+통합 2회 검사)",
    },
    "high": {
        "max_retries": 3, "prompt_chars": 9000, "gate_checks": 2,
        "integrated_required": 2, "integrated_max_repairs": 3, "detail": "detailed", "max_full_rounds": 3,
        "label": "high(정밀: 상세 분석, max_retries=3, 강화 검증)",
    },
    "unlimited": {
        "max_retries": 5, "prompt_chars": 0, "gate_checks": 2,
        "integrated_required": 2, "integrated_max_repairs": 5, "detail": "full", "max_full_rounds": 4,
        "label": "unlimited(무제한: 최대 상세도, max_retries=5, 프롬프트 무제한(0), 로컬 LLM은 출력 토큰 상한 생략)",
    },
}
AI_BUDGET_ADAPTIVE_ORDER = ("low", "medium", "high")

AI_GATE0_PROMPT = (
    "[GATE0] AI 역량/포맷 사전 점검입니다. 설명·코드블록 없이 아래 JSON 객체 하나만 정확히 출력하세요.\n"
    "{\"ok\": true, \"skill\": \"mod-rebuild-v1\"}"
)
AI_GATE0_SKILL = "mod-rebuild-v1"

AI_CHUNK_SPECS = (
    {
        "id": "A", "key": "rp_manifest", "title": "Bedrock Resource Pack 보완 메타/설명", "role": "light",
        "prefixes": ("rp/",), "required": ("rp/rp_manifest.json",),
        "schema_hint": (
            "files 배열에 rp/rp_manifest.json 을 넣으세요. content 는 다음 스키마의 JSON 문자열이어야 합니다:\n"
            "{\"format_version\":2,\"header\":{\"name\":\"...\",\"description\":\"...\",\"uuid\":\"<UUID>\",\"version\":[1,0,0],"
            "\"min_engine_version\":[1,20,0]},\"modules\":[{\"type\":\"resources\",\"uuid\":\"<UUID>\",\"version\":[1,0,0]}],"
            "\"textures\":{\"item\":{\"<아틀라스 키>\":\"textures/...\"},\"terrain\":{...}},\"icon\":\"pack_icon.png\"}\n"
            "규칙: textures 의 모든 경로는 블루프린트의 실제 텍스처 파일 목록(textures.files)에 있는 'textures/...' 경로만 쓰세요. "
            "UUID 는 8-4-4-4-12 형식. 아이콘은 pack_icon=true 일 때만 \"pack_icon.png\" 를 쓰세요. 설명은 한국어로."
        ),
    },
    {
        "id": "B", "key": "geyser_mapping", "title": "Geyser v2 커스텀 아이템/블록 매핑 JSON", "role": "light",
        "prefixes": ("geyser/",), "required": ("geyser/geyser_custom_mappings.json",),
        "schema_hint": (
            "files 배열에 geyser/geyser_custom_mappings.json 을 넣으세요. content 는 다음 스키마의 JSON 문자열이어야 합니다:\n"
            "{\"format_version\":2,\"items\":{\"<java:item>\":[{\"type\":\"definition\",\"model\":\"<bedrock_id>\","
            "\"bedrock_identifier\":\"<bedrock_id>\"}]},\"blocks\":{}}\n"
            "규칙: model/bedrock_identifier 는 소문자 [a-z0-9_.:-] 만 사용하고, 블루프린트 items 의 표시 이름/키와 연결하세요. "
            "아이템이 없으면 items 를 {} 로 두세요. 블록은 확실한 것만 blocks(객체)에 넣고 불확실하면 비워 두세요. 주석 금지."
        ),
    },
    {
        "id": "C", "key": "bedrock_script", "title": "Bedrock @minecraft/server JavaScript Script API 모듈", "role": "strong",
        "prefixes": ("bp/",), "required": ("bp/manifest.json", "bp/scripts/main.js"),
        "schema_hint": (
            "files 배열에 bp/manifest.json 과 bp/scripts/main.js 를 넣으세요.\n"
            "bp/manifest.json content(JSON 문자열): {\"format_version\":2,\"header\":{\"name\":\"...\",\"description\":\"...\","
            "\"uuid\":\"<UUID>\",\"version\":[1,0,0],\"min_engine_version\":[1,20,0]},\"modules\":[{\"type\":\"script\","
            "\"language\":\"javascript\",\"entry\":\"scripts/main.js\",\"uuid\":\"<UUID>\",\"version\":[1,0,0]}],"
            "\"dependencies\":[{\"module_name\":\"@minecraft/server\",\"version\":\"1.13.0\"}]}\n"
            "bp/scripts/main.js content: 공식 @minecraft/server ES 모듈. `import { world, system } from \"@minecraft/server\";` 를 쓰고, "
            "원본 모드의 아이템 사용/이벤트를 흉내내는 기본 이벤트 리스너와 TODO 주석을 작성하세요. 문법 오류(괄호/따옴표/export) 금지."
        ),
    },
    {
        "id": "D", "key": "paper_bridge", "title": "Paper 크로스플레이 연동 플러그인 초안", "role": "strong",
        "prefixes": ("paper_bridge/",), "required": ("paper_bridge/plugin.yml",),
        "schema_hint": (
            "files 배열에 paper_bridge/plugin.yml 과 paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java 를 넣으세요.\n"
            "plugin.yml(content): name, version, main: com.geonhu.bridge.BridgePlugin, api-version: '1.20', commands: modbridge ...\n"
            "BridgePlugin.java(content): package com.geonhu.bridge; import org.bukkit.plugin.java.JavaPlugin; "
            "public final class BridgePlugin extends JavaPlugin { onEnable/onDisable + 커맨드/이벤트 스텁(TODO) }. "
            "Paper API 1.20.4 기준으로 존재하는 클래스만 쓰고, 불확실한 API 는 TODO 주석으로 남기세요. 중괄호/세미콜론 문법을 지키세요."
        ),
    },
    {
        "id": "E", "key": "geyser_extension", "title": "Geyser Extension 스캐폴드 (비-바닐라 아이템 등록)", "role": "strong",
        "prefixes": ("geyser_ext/",), "required": ("geyser_ext/extension.yml",),
        "schema_hint": (
            "files 배열에 geyser_ext/extension.yml 과 geyser_ext/src/main/java/com/geonhu/geyserext/<클래스>.java 를 넣으세요.\n"
            "extension.yml(content): id(소문자로 시작하는 [a-z0-9-_] 64자 이하, 예: modbridge_aimod), name(영문/숫자/_.- 만, 예: ModBridgeAimod), "
            "main: com.geonhu.geyserext.<클래스>, api: 2.9.3, version: 1.0.0, authors: [ModConverter].\n"
            "Java(content): package com.geonhu.geyserext; ... public class <클래스> implements Extension { "
            "@Subscribe public void onDefineCustomItems(GeyserDefineCustomItemsEvent event) { "
            "event.register(NonVanillaCustomItemDefinition.builder(Identifier.of(\"<java:item>\"), Identifier.of(\"<bedrock_id>\"), <javaId>)"
            ".displayName(\"...\").translationString(\"item.<ns>.<id>\").build()); } }\n"
            "규칙: 비-바닐라(모드) 아이템은 JSON 매핑이 아니라 Geyser API(NonVanillaCustomItemDefinition, Geyser 2.9.3+ / 권장 2.11.0+)로만 등록됩니다. "
            "import 는 org.geysermc.event.subscribe.Subscribe, org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent, "
            "org.geysermc.geyser.api.extension.Extension, org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition, org.geysermc.geyser.api.util.Identifier 를 쓰세요. "
            "블루프린트 items 의 모든 아이템(java_id)을 Identifier.of(\"<java_id>\") 로 등록하고, javaId 는 TODO 주석으로 남기세요. 실제 컴파일에는 Geyser API 의존성이 필요합니다."
        ),
    },
)

# ---------------------------------------------------------------------------
# 출력 모드 선택 (Chunk E = Geyser Extension 스캐폴드 포함)
# ---------------------------------------------------------------------------
AI_OUTPUT_MODES = {
    "full": {"label": "전체 통합", "chunks": ("A", "B", "C", "D", "E")},
    "rp-mapping": {"label": "리소스팩+매핑만", "chunks": ("A", "B")},
    "bedrock-addon": {"label": "Bedrock JS 애드온", "chunks": ("C",)},
    "paper-plugin": {"label": "Paper 플러그인 초안", "chunks": ("D",)},
    "geyser-extension": {"label": "Geyser Extension", "chunks": ("E",)},
}
AI_DEFAULT_OUTPUT_MODE = "full"
AI_OUTPUT_MODE_ALIASES = {
    "all": "full", "full": "full", "전체": "full", "전체통합": "full", "전체 통합": "full",
    "rp-mapping": "rp-mapping", "rp_mapping": "rp-mapping", "rp": "rp-mapping", "resourcepack": "rp-mapping",
    "bedrock-addon": "bedrock-addon", "bedrock_addon": "bedrock-addon", "addon": "bedrock-addon", "bp": "bedrock-addon",
    "paper-plugin": "paper-plugin", "paper_plugin": "paper-plugin", "plugin": "paper-plugin", "paper": "paper-plugin",
    "geyser-extension": "geyser-extension", "geyser_extension": "geyser-extension", "geyser-ext": "geyser-extension",
    "extension": "geyser-extension", "geyser": "geyser-extension",
}


# BedrockBundler (Nexo / ItemsAdder 사용 시 선택 연동) 공식 요구사항 안내 문구
BEDROCKBUNDLER_GUIDE = {
    "name": "BedrockBundler",
    "for": "Nexo / ItemsAdder 로 커스텀 아이템·블록·가구·GUI 를 만드는 서버",
    "requires": {"java": "21+", "server": "Paper 1.21.4+ (또는 Purpur/Leaf/Folia 포크)", "geyser": "2.11.0+",
                 "content_plugin": "Nexo 1.29+ 또는 ItemsAdder 4.0.x", "floodgate": "권장(프록시 Geyser 에서 가구 사용 시 필수)"},
    "steps": [
        "1) plugins/ 폴더에 BedrockBundler.jar 를 Nexo/ItemsAdder·Geyser-Spigot 과 나란히 넣습니다.",
        "2) plugins/Geyser-Spigot/config.yml 에 enable-custom-content: true 가 켜져 있는지 확인합니다.",
        "3) 서버를 시작하면 BedrockBundler 가 확장을 plugins/Geyser-Spigot/extensions/ 에 자동 설치합니다.",
        "4) /iazip(ItemsAdder) 또는 Nexo 팩 생성(/nexo reload) 후 서버를 한 번 더 재시작합니다. (Geyser 는 시작할 때만 커스텀 콘텐츠를 읽습니다)",
        "명령어: /bedrockbundler (/bb) · 권한: bedrockbundler.admin · 베타 버전이므로 서버 백업 후 시도하세요. (구 BedrockAdder jar 는 삭제)",
    ],
    "note": "BedrockBundler 는 Nexo·ItemsAdder 의 Java 리소스팩을 Bedrock 리소스팩(.mcpack)과 Geyser 커스텀 아이템/블록 정의로 서버 안에서 자체 변환합니다(외부 업로드 없음).",
}


def _resolve_output_mode(requested):
    """출력 모드 문자열 → (mode_id, label, chunk_ids). 미지정/미인식은 full 로 폴백."""
    raw = (requested or "").strip().lower()
    mode = AI_OUTPUT_MODE_ALIASES.get(raw, AI_DEFAULT_OUTPUT_MODE) if raw else AI_DEFAULT_OUTPUT_MODE
    if mode not in AI_OUTPUT_MODES:
        mode = AI_DEFAULT_OUTPUT_MODE
    spec = AI_OUTPUT_MODES[mode]
    return mode, spec["label"], tuple(spec["chunks"])


AI_PIPELINE_SYSTEM_PROMPT = """You are a Minecraft crossplay engineer building a DRAFT re-implementation of a Java Edition mod for a PaperMC server that also serves Bedrock players through Geyser.
Hard rules:
- Never claim a full or automatic conversion. Outputs are drafts that must be reviewed, built and tested.
- Reply with ONLY one JSON object (optionally inside a ```json code fence) of the form:
  {"summary":"한국어 요약","warnings":["..."],"files":[{"path":"relative/safe/path.ext","content":"full file text"}]}
- Every path is relative, inside the chunk's allowed folder, without '..' or a leading slash. Never include secrets or API keys.
- JSON content must be valid JSON text (a string), not JavaScript objects.
- Explain limitations in Korean inside summary/warnings; mark uncertain APIs as TODO comments.
"""


def _resolve_budget_mode(requested, provider, base=None):
    """(effective_mode, reason) 반환. auto: 로컬 LLM 은 unlimited, 유료 API 는 medium."""
    r = (requested or "auto").strip().lower()
    if r in ("", "auto"):
        if _is_local_ai(provider, base):
            return "unlimited", "auto 규칙: 로컬 LLM(" + str(provider) + ") → unlimited"
        return "medium", "auto 규칙: 유료 API(" + str(provider) + ") → medium"
    if r in AI_BUDGET_PROFILES or r == "adaptive":
        return r, "직접 지정"
    return None, f"알 수 없는 예산 모드 '{r}' (지원: auto, low, medium, high, adaptive, unlimited)"


def _budget_state(requested, provider, base=None):
    eff, reason = _resolve_budget_mode(requested, provider, base)
    state = {
        "requested": (requested or "auto").strip().lower() or "auto",
        "effective": eff,
        "reason": reason,
        "adaptive": eff == "adaptive",
        "level": "low" if eff == "adaptive" else None,
        "history": [],
        "consecutive_passes": 0,
        "max_retries_used": 0,
    }
    return state


def _budget_profile_for(state, mode=None):
    """현재 유효 프로필(딕셔너리 복사본). mode 를 주면 그 모드를 강제로 사용합니다."""
    if mode is not None:
        return dict(AI_BUDGET_PROFILES.get(mode, AI_BUDGET_PROFILES["medium"]))
    if state is None:
        return dict(AI_BUDGET_PROFILES["medium"])
    if state.get("adaptive"):
        lvl = state.get("level") or "low"
        return dict(AI_BUDGET_PROFILES.get(lvl, AI_BUDGET_PROFILES["low"]))
    eff = state.get("effective") or "medium"
    if eff == "adaptive":
        return dict(AI_BUDGET_PROFILES["low"])
    return dict(AI_BUDGET_PROFILES.get(eff, AI_BUDGET_PROFILES["medium"]))


def _adaptive_escalate(state, where, reason):
    """adaptive 모드: low→medium→high 로 한 단계 격상하고 이력을 기록합니다."""
    if not state or not state.get("adaptive"):
        return None
    lvl = state.get("level") or "low"
    try:
        idx = AI_BUDGET_ADAPTIVE_ORDER.index(lvl)
    except ValueError:
        idx = 0
    nxt = AI_BUDGET_ADAPTIVE_ORDER[min(idx + 1, len(AI_BUDGET_ADAPTIVE_ORDER) - 1)]
    state["consecutive_passes"] = 0
    if nxt != lvl:
        state["level"] = nxt
        state["history"].append({"step": where, "from": lvl, "to": nxt, "direction": "up", "reason": reason})
    return nxt


def _adaptive_relax(state, where):
    """adaptive 모드: 연속 통과가 2회 이상이면 한 단계 낮춥니다(low 아래로는 내리지 않음)."""
    if not state or not state.get("adaptive"):
        return None
    state["consecutive_passes"] = int(state.get("consecutive_passes") or 0) + 1
    if state["consecutive_passes"] < 2:
        return None
    lvl = state.get("level") or "low"
    try:
        idx = AI_BUDGET_ADAPTIVE_ORDER.index(lvl)
    except ValueError:
        idx = 0
    nxt = AI_BUDGET_ADAPTIVE_ORDER[max(idx - 1, 0)]
    state["consecutive_passes"] = 0
    if nxt != lvl:
        state["level"] = nxt
        state["history"].append({"step": where, "from": lvl, "to": nxt, "direction": "down", "reason": "연속 통과 2회 → 토큰 절약"})
    return nxt


def _read_json_file(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f), None
    except (OSError, ValueError, UnicodeDecodeError) as exc:
        return None, f"{type(exc).__name__}"


def _pipeline_collect_assets(base, mod):
    """모드 출력 폴더의 RP 아틀라스/텍스처/언어/매핑 초안을 읽어 블루프린트 재료를 모읍니다."""
    folder = os.path.join(base, *mod["outputs"]["folder"].split("/"))
    rp_dir = os.path.join(folder, "rp")
    info = {
        "folder": folder, "rp_dir": rp_dir, "item_atlas": {}, "terrain_atlas": {},
        "texture_files": [], "texture_file_set": set(), "lang_files": [], "lang_entries": {},
        "mapping": None, "mapping_rel": None,
        "pack_icon": os.path.isfile(os.path.join(rp_dir, "pack_icon.png")),
        "rp_manifest": None,
    }
    for kind, fname in (("item", "item_texture.json"), ("terrain", "terrain_texture.json")):
        data, _err = _read_json_file(os.path.join(rp_dir, "textures", fname))
        if isinstance(data, dict) and isinstance(data.get("texture_data"), dict):
            out = {}
            for k, v in list(data["texture_data"].items())[:300]:
                paths = v.get("textures") if isinstance(v, dict) else None
                if isinstance(paths, list) and paths and isinstance(paths[0], str):
                    out[str(k)] = paths[0]
                elif isinstance(paths, str):
                    out[str(k)] = paths
            info["item_atlas" if kind == "item" else "terrain_atlas"] = out
    tex_root = os.path.join(rp_dir, "textures")
    if os.path.isdir(tex_root):
        for root, dirs, files in os.walk(tex_root):
            dirs.sort()
            files.sort()
            for fn in files:
                if not fn.lower().endswith((".png", ".jpg", ".jpeg", ".tga")):
                    continue
                rel = os.path.relpath(os.path.join(root, fn), rp_dir).replace(os.sep, "/")
                rel_noext = os.path.splitext(rel)[0]
                if rel_noext not in info["texture_file_set"]:
                    info["texture_file_set"].add(rel_noext)
                    if len(info["texture_files"]) < 400:
                        info["texture_files"].append(rel_noext)
    texts_dir = os.path.join(rp_dir, "texts")
    if os.path.isdir(texts_dir):
        for fn in sorted(os.listdir(texts_dir)):
            if not fn.lower().endswith(".lang"):
                continue
            loc = os.path.splitext(fn)[0]
            info["lang_files"].append(loc)
            entries = {}
            try:
                with open(os.path.join(texts_dir, fn), "r", encoding="utf-8", errors="replace") as f:
                    for ln in f:
                        if "=" in ln and len(entries) < 120:
                            k, v = ln.rstrip("\n").split("=", 1)
                            entries[k] = v
            except OSError:
                pass
            info["lang_entries"][loc] = entries
    for cand in ("geyser_mappings/geyser_custom_mappings_draft.json", "geyser_custom_mappings_draft.json"):
        p = os.path.join(folder, *cand.split("/"))
        data, _err = _read_json_file(p)
        if isinstance(data, dict):
            info["mapping"] = data
            info["mapping_rel"] = cand
            break
    rp_man, _err = _read_json_file(os.path.join(rp_dir, "manifest.json"))
    if isinstance(rp_man, dict):
        info["rp_manifest"] = rp_man
    return info


def _blueprint_texture_for_item(java_id, atlas, file_set):
    jid = str(java_id)
    if jid in atlas:
        return atlas[jid]
    for k, v in atlas.items():
        if str(k).lower() == jid.lower():
            return v
    ns, _sep, stem = jid.partition(":")
    if not stem:
        ns, stem = "minecraft", jid
    for cand in (f"textures/{ns}/item/{stem}", f"textures/{ns}/block/{stem}", f"textures/{ns}/items/{stem}"):
        if cand in file_set:
            return cand
    return ""


def _build_analysis_blueprint(base, mod, tool_label):
    """Stage 1: 정밀 분해/분석 -> 구조화된 블루프린트(dict) + 검증 경고."""
    info = _pipeline_collect_assets(base, mod)
    st = mod["stats"]
    mapping_items = {}
    if isinstance(info["mapping"], dict) and isinstance(info["mapping"].get("items"), dict):
        mapping_items = info["mapping"]["items"]
    items = []
    seen = set()
    candidates = list(st.get("model_list") or []) + list(mapping_items.keys()) + list(info["item_atlas"].keys())
    for java_id in candidates:
        jid = str(java_id)
        if jid in seen:
            continue
        seen.add(jid)
        if len(items) >= 120:
            break
        ident = ""
        defs = mapping_items.get(jid)
        if isinstance(defs, list) and defs and isinstance(defs[0], dict):
            ident = str(defs[0].get("bedrock_identifier") or defs[0].get("model") or "")
        if not ident:
            ident = _normalize_bedrock_id(jid) or jid
        icon = _blueprint_texture_for_item(jid, info["item_atlas"], info["texture_file_set"])
        display = ""
        for loc in ("ko_kr", "en_us", "ko_KR", "en_US"):
            ent = info["lang_entries"].get(loc) or {}
            for key in (f"item.{jid}", f"block.{jid}", "item." + jid.replace(":", ".")):
                if key in ent:
                    display = ent[key]
                    break
            if display:
                break
        items.append({
            "java_id": jid,
            "bedrock_identifier": ident,
            "model": ident,
            "icon_texture": icon,
            "icon_exists": bool(icon and icon in info["texture_file_set"]),
            "display_name": display,
            "custom_model_data": (st.get("mapping_custom_model_data") or {}).get(ident, [])[:20],
        })
    blocks = []
    for bid in list(st.get("block_model_list") or [])[:80]:
        icon = _blueprint_texture_for_item(bid, info["terrain_atlas"], info["texture_file_set"])
        blocks.append({
            "java_id": bid,
            "bedrock_identifier": _normalize_bedrock_id(bid) or bid,
            "icon_texture": icon,
            "icon_exists": bool(icon and icon in info["texture_file_set"]),
        })
    recipes_converted = [
        {"source": r.get("source"), "java_type": r.get("java_type"), "identifier": r.get("identifier"),
         "output": r.get("output", ""), "bedrock_type": r.get("bedrock_type", "")}
        for r in st.get("recipes_converted", [])[:60]
    ]
    recipes_skipped = [
        {"file": r.get("file"), "type": r.get("type"), "reason": r.get("reason")}
        for r in st.get("recipes_skipped", [])[:30]
    ]
    structure = mod.get("structure", {}) or {}
    hay = " ".join(
        [str(x) for x in (structure.get("packages") or [])]
        + [str(x) for x in (structure.get("class_samples") or [])]
        + [str(x) for x in (structure.get("string_clues") or [])]
    ).lower()
    bb_detected = any(k in hay for k in ("nexo", "itemsadder", "items_adder"))
    class_samples = list(structure.get("class_samples") or [])[:80]
    event_clues = [
        c for c in class_samples
        if re.search(r"(Listener|Event|Handler|Command|Tick|Interact|Use|Mixin|Block|Item)", str(c))
    ][:30]
    bp = {
        "schema_version": 1,
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "tool": tool_label,
        "source_jar": {"file": mod["jar_file"], "sha256": mod.get("jar_sha256", ""), "size": mod.get("jar_size", 0)},
        "mod": {
            "id": mod.get("mod_id") or mod.get("folder_name", ""),
            "folder_name": mod.get("folder_name", ""),
            "name": mod.get("name", ""),
            "version": mod.get("version", ""),
            "loaders": mod.get("loaders", []),
            "description": mod.get("description", ""),
            "grade": mod.get("grade", ""),
            "grade_reasons": mod.get("grade_reasons", []),
        },
        "metadata": {
            "meta_files": mod.get("meta_files", []),
            "entrypoint_count": mod.get("entrypoint_count", 0),
            "mixin_files": [mf.get("file") for mf in mod.get("mixin_files", []) if isinstance(mf, dict)],
            "mixin_class_total": mod.get("mixin_class_total", 0),
        },
        "items": items,
        "blocks": blocks,
        "recipes": {"converted": recipes_converted, "skipped": recipes_skipped},
        "textures": {
            "count": st.get("textures", 0),
            "item_atlas": info["item_atlas"],
            "terrain_atlas": info["terrain_atlas"],
            "files": info["texture_files"],
        },
        "lang": {"locales": info["lang_files"], "entries": info["lang_entries"]},
        "classes": {
            "count": mod.get("class_count", 0),
            "categories": {k: list(v)[:12] for k, v in (mod.get("categories") or {}).items()},
            "packages": list(structure.get("packages") or [])[:15],
            "class_samples": class_samples,
            "string_clues": list(structure.get("string_clues") or [])[:60],
            "event_clues": event_clues,
        },
        "assets": {
            "rp_folder_present": os.path.isdir(info["rp_dir"]),
            "pack_icon": bool(info["pack_icon"]),
            "mapping_draft_present": bool(info["mapping"]),
        },
        "integrations": {
            "bedrockbundler": {
                "detected_nexo_or_itemsadder": bb_detected,
                "name": BEDROCKBUNDLER_GUIDE["name"],
                "for": BEDROCKBUNDLER_GUIDE["for"],
                "requires": dict(BEDROCKBUNDLER_GUIDE["requires"]),
                "steps": list(BEDROCKBUNDLER_GUIDE["steps"]),
                "note": BEDROCKBUNDLER_GUIDE["note"],
            }
        },
    }
    warnings = _validate_blueprint_content(bp)
    bp["validation"] = {"ok": True, "errors": [], "warnings": warnings, "gate": "Stage 1 blueprint"}
    return bp, info, warnings


def _validate_blueprint_content(bp):
    """블루프린트 내용 검증. 치명 오류가 있으면 errors 를 bp['validation'] 에 넣도록 반환 목록은 경고만."""
    warnings = []
    if not isinstance(bp, dict):
        return ["블루프린트가 JSON 객체가 아닙니다"]
    items = bp.get("items") if isinstance(bp.get("items"), list) else []
    blocks = bp.get("blocks") if isinstance(bp.get("blocks"), list) else []
    textures = bp.get("textures") if isinstance(bp.get("textures"), dict) else {}
    recipes = bp.get("recipes") if isinstance(bp.get("recipes"), dict) else {}
    classes = bp.get("classes") if isinstance(bp.get("classes"), dict) else {}
    lang = bp.get("lang") if isinstance(bp.get("lang"), dict) else {}
    if not items and not blocks and not textures.get("count") and not recipes.get("converted") and not classes.get("count"):
        warnings.append("빈 모드 jar 로 보입니다: 아이템·블록·텍스처·클래스·레시피가 모두 없습니다.")
    if not items:
        warnings.append("아이템 모델을 찾지 못했습니다(블록/자원 전용 모드일 수 있음).")
    missing_icon = [it.get("java_id") for it in items if isinstance(it, dict) and not it.get("icon_exists")]
    if missing_icon:
        warnings.append(f"아이콘 텍스처를 찾지 못한 아이템 {len(missing_icon)}개: " + ", ".join(str(x) for x in missing_icon[:8]))
    if items and not bp.get("assets", {}).get("mapping_draft_present"):
        warnings.append("Geyser 매핑 초안이 없어 기본 스캐폴드로 생성합니다.")
    if not lang.get("entries"):
        warnings.append("언어 파일 항목이 없습니다.")
    if not recipes.get("converted") and recipes.get("skipped"):
        warnings.append(f"변환된 레시피 0건(건너뜀 {len(recipes.get('skipped'))}건).")
    return warnings


def _validate_blueprint_file(path):
    """Stage 1 게이트: 디스크의 analysis_blueprint.json 재검증(JSON 유효성 + 필수 키 + 누락 경고)."""
    errors = []
    data, err = _read_json_file(path)
    if err:
        return [f"analysis_blueprint.json JSON 파싱 오류: {err}"], []
    if not isinstance(data, dict):
        return ["analysis_blueprint.json 최상위가 JSON 객체가 아닙니다"], []
    for key in ("schema_version", "mod", "items", "blocks", "recipes", "textures", "lang", "classes"):
        if key not in data:
            errors.append(f"필수 키 누락: {key}")
    if not isinstance(data.get("mod"), dict) or not data["mod"].get("id"):
        errors.append("mod.id 가 비어 있습니다.")
    for key, typ in (("items", list), ("blocks", list), ("recipes", dict), ("textures", dict), ("lang", dict), ("classes", dict)):
        if key in data and not isinstance(data.get(key), typ):
            errors.append(f"'{key}' 형식이 올바르지 않습니다({type(data.get(key)).__name__}).")
    warnings = _validate_blueprint_content(data) if not errors else []
    return errors, warnings


def _blueprint_prompt_json(bp, max_chars):
    """프롬프트용 축약 블루프린트 JSON. max_chars<=0 이면 자르지 않고 전체를 그대로 쓴다."""
    import copy as _copy
    data = _copy.deepcopy(bp)
    data.pop("validation", None)
    try:
        max_chars = int(max_chars)
    except (TypeError, ValueError):
        max_chars = AI_PROMPT_CHAR_LIMIT
    if max_chars <= 0:
        return json.dumps(data, ensure_ascii=False, separators=(",", ":"))

    def size():
        return len(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    def shrink_lists(limit_scale):
        t = data.get("textures")
        if isinstance(t, dict):
            if isinstance(t.get("files"), list):
                t["files"] = t["files"][:max(8, int(len(t["files"]) * limit_scale))]
            for k in ("item_atlas", "terrain_atlas"):
                if isinstance(t.get(k), dict) and len(t[k]) > 30:
                    t[k] = dict(list(t[k].items())[:30])
        lg = data.get("lang")
        if isinstance(lg, dict) and isinstance(lg.get("entries"), dict):
            for loc in list(lg["entries"].keys()):
                ent = lg["entries"][loc]
                if isinstance(ent, dict) and len(ent) > 25:
                    lg["entries"][loc] = dict(list(ent.items())[:25])
        cl = data.get("classes")
        if isinstance(cl, dict):
            for k in ("packages", "class_samples", "string_clues", "event_clues"):
                if isinstance(cl.get(k), list):
                    cl[k] = cl[k][: max(4, int(len(cl[k]) * limit_scale))]
        rc = data.get("recipes")
        if isinstance(rc, dict) and isinstance(rc.get("converted"), list):
            rc["converted"] = rc["converted"][: max(4, int(len(rc["converted"]) * limit_scale))]
        if isinstance(data.get("items"), list):
            data["items"] = data["items"][: max(4, int(len(data["items"]) * limit_scale))]

    scale = 1.0
    while size() > max_chars and scale > 0.05:
        scale *= 0.7
        shrink_lists(0.7)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if len(text) > max_chars:
        text = text[:max_chars]
    return text


def _blueprint_context(bp):
    """UUID 자동 연결/스캐폴드용 최소 문맥."""
    return {
        "mod_id": str(bp.get("mod", {}).get("id") or "mod"),
        "name": str(bp.get("mod", {}).get("name") or "mod"),
        "version": str(bp.get("mod", {}).get("version") or ""),
        "sha": str(bp.get("source_jar", {}).get("sha256") or ""),
        "items": bp.get("items") or [],
        "blocks": bp.get("blocks") or [],
        "textures": bp.get("textures") or {},
        "lang": bp.get("lang") or {},
        "recipes": bp.get("recipes") or {},
    }


def _build_chunk_prompt(bp, chunk, prompt_chars):
    # prompt_chars == 0 이면 무제한: 블루프린트를 줄이거나 자르지 않는다.
    try:
        pchars = int(prompt_chars)
    except (TypeError, ValueError):
        pchars = AI_PROMPT_CHAR_LIMIT
    bp_limit = 0 if pchars <= 0 else max(1200, pchars - 1200)
    bp_json = _blueprint_prompt_json(bp, bp_limit)
    return (
        f"[STAGE2-CHUNK-{chunk['id']}] Bedrock/Paper 재구현 초안 생성 — {chunk['title']}\n"
        "아래 analysis_blueprint.json 요약을 근거로 이 청크가 담당하는 파일만 생성하세요.\n"
        "응답은 반드시 ```json 코드 블록 하나(또는 순수 JSON 객체)로, "
        '{"summary":"한국어 요약","warnings":["..."],"files":[{"path":"...","content":"..."}]} 형식이어야 합니다.\n'
        f"허용 경로 접두사: {', '.join(chunk['prefixes'])} (그 밖의 경로는 차단됩니다).\n"
        f"필수 파일: {', '.join(chunk['required'])}\n"
        "규칙: 파일 content 안에는 비밀값/API 키를 넣지 마세요. 초안이며 자동 완전 변환이 아님을 summary/warnings 에 밝히세요.\n"
        f"[청크 스키마 안내]\n{chunk['schema_hint']}\n"
        f"=== analysis_blueprint.json 요약 ===\n{bp_json}\n=== 끝 ===\n"
    )


def _parse_chunk_files(text):
    """AI 응답에서 files 배열을 추출합니다. ({summary, warnings, files}, error_or_none) 반환."""
    notes = {"summary": "", "warnings": []}
    stripped = (text or "").strip()
    obj = None
    if stripped.startswith("{"):
        obj = _try_json(stripped)
    if not isinstance(obj, dict):
        for _lang, _meta, content in _AI_FENCE_RE.findall(text or ""):
            cand = _try_json(content.strip())
            if isinstance(cand, dict) and ("files" in cand or "summary" in cand):
                obj = cand
                break
    if not isinstance(obj, dict):
        first, last = stripped.find("{"), stripped.rfind("}")
        if first >= 0 and last > first:
            obj = _try_json(stripped[first:last + 1])
    if not isinstance(obj, dict):
        return None, "AI 응답에서 JSON 객체(files 배열)를 찾지 못했습니다."
    if isinstance(obj.get("summary"), str):
        notes["summary"] = obj["summary"].strip()[:2000]
    if isinstance(obj.get("warnings"), list):
        notes["warnings"] = [str(w)[:300] for w in obj["warnings"][:30]]
    files = []
    raw_files = obj.get("files")
    if isinstance(raw_files, list):
        for it in raw_files:
            if isinstance(it, dict) and isinstance(it.get("path"), str) and isinstance(it.get("content"), str):
                files.append({"path": it["path"].strip(), "content": it["content"]})
    elif isinstance(raw_files, dict):
        for p, c in raw_files.items():
            if isinstance(p, str) and isinstance(c, str):
                files.append({"path": p.strip(), "content": c})
    if not files:
        return None, "AI 응답 JSON에 files 배열(경로+내용)이 없습니다."
    return {"notes": notes, "files": files}, None


def _uuid4_det(sha, kind):
    """결정론적 UUID(테스트 재현성). 형식은 8-4-4-4-12."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"modconverter:{sha}:{kind}"))


def _minify_json(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2)


def _scaffold_chunk_a(bp, info):
    ctx = _blueprint_context(bp)
    sha = ctx["sha"]
    header_uuid = _uuid4_det(sha, "rp_header")
    module_uuid = _uuid4_det(sha, "rp_module")
    doc = {
        "format_version": 2,
        "header": {
            "name": (ctx["name"] or ctx["mod_id"]) + " RP 보완",
            "description": (ctx["name"] or ctx["mod_id"]) + " Bedrock 리소스팩 보완 메타 초안. 비-AI 기본 스캐폴드이며 검토 후 사용하세요.",
            "uuid": header_uuid,
            "version": [1, 0, 0],
            "min_engine_version": [1, 20, 0],
        },
        "modules": [{"type": "resources", "uuid": module_uuid, "version": [1, 0, 0]}],
        "textures": {"item": dict(info.get("item_atlas") or {}), "terrain": dict(info.get("terrain_atlas") or {})},
    }
    if info.get("pack_icon"):
        doc["icon"] = "pack_icon.png"
    return {"rp/rp_manifest.json": _minify_json(doc)}


def _scaffold_chunk_b(bp, info):
    items = {}
    mapping = info.get("mapping")
    if isinstance(mapping, dict) and isinstance(mapping.get("items"), dict):
        items = mapping["items"]
    else:
        for it in bp.get("items") or []:
            jid = it.get("java_id")
            ident = it.get("bedrock_identifier") or it.get("model")
            if jid and ident:
                items[jid] = [{"type": "definition", "model": ident, "bedrock_identifier": ident}]
    doc = {"format_version": 2, "items": items, "blocks": {}}
    return {"geyser/geyser_custom_mappings.json": _minify_json(doc)}


def _scaffold_chunk_c(bp):
    ctx = _blueprint_context(bp)
    sha = ctx["sha"]
    manifest = {
        "format_version": 2,
        "header": {
            "name": (ctx["name"] or ctx["mod_id"]) + " BP Script 초안",
            "description": (ctx["name"] or ctx["mod_id"]) + " Bedrock @minecraft/server 기본 스캐폴드 초안(비-AI). 검토 후 사용하세요.",
            "uuid": _uuid4_det(sha, "bp_header"),
            "version": [1, 0, 0],
            "min_engine_version": [1, 20, 0],
        },
        "modules": [{
            "type": "script", "language": "javascript", "entry": "scripts/main.js",
            "uuid": _uuid4_det(sha, "bp_script_module"), "version": [1, 0, 0],
        }],
        "dependencies": [{"module_name": "@minecraft/server", "version": "1.13.0"}],
    }
    item_ids = [it.get("bedrock_identifier") or it.get("java_id") for it in (bp.get("items") or []) if isinstance(it, dict)]
    item_ids = [x for x in item_ids if x][:40]
    js = (
        "// ModConverter 비-AI 기본 스캐폴드 (초안) - 원본 모드: " + (ctx["name"] or ctx["mod_id"]) + " (" + ctx["mod_id"] + ")\n"
        "// Bedrock 정식 Script API(@minecraft/server)용 기본 뼈대이며, 모드 로직을 자동 변환한 것이 아닙니다.\n"
        "// 검토 후 world.afterEvents / system.afterEvents 에 실제 기능을 직접 구현하세요.\n"
        "import { world, system } from \"@minecraft/server\";\n\n"
        "const MOD_ID = \"" + re.sub(r"[^a-zA-Z0-9_]", "_", ctx["mod_id"]) + "\";\n"
        "const ITEM_IDS = " + json.dumps(item_ids, ensure_ascii=False) + ";\n\n"
        "system.afterEvents.scriptEventReceive.subscribe((event) => {\n"
        "  if (event.id === `mc:${MOD_ID}_status`) {\n"
        "    const player = event.sourceEntity;\n"
        "    if (player && typeof player.sendMessage === \"function\") {\n"
        "      player.sendMessage(`[${MOD_ID}] 아이템 ${ITEM_IDS.length}개 / 초안 스캐폴드 동작 중`);\n"
        "    }\n"
        "  }\n"
        "});\n\n"
        "world.afterEvents.itemUse.subscribe((event) => {\n"
        "  const item = event.itemStack;\n"
        "  if (!item) {\n"
        "    return;\n"
        "  }\n"
        "  // TODO: 원본 모드의 아이템 사용 로직을 Paper 브리지 명령/스코어보드 연동으로 구현하세요.\n"
        "  if (ITEM_IDS.includes(item.typeId)) {\n"
        "    event.source.sendMessage(`[${MOD_ID}] ${item.typeId} 사용 (기본 스캐폴드)`);\n"
        "  }\n"
        "});\n"
    )
    return {"bp/manifest.json": _minify_json(manifest), "bp/scripts/main.js": js}


def _scaffold_chunk_d(bp):
    ctx = _blueprint_context(bp)
    plugin_yml = (
        "name: ModBridgeDraft\n"
        "version: 0.1.0\n"
        "main: com.geonhu.bridge.BridgePlugin\n"
        "api-version: '1.20'\n"
        "author: ModConverter\n"
        "description: ModConverter 재구현 초안용 Paper 크로스플레이 브리지 플러그인 (비-AI 기본 스캐폴드, 미검증)\n"
        "commands:\n"
        "  modbridge:\n"
        "    description: 모드 재구현 브리지 상태 확인 (초안)\n"
        "    usage: /modbridge\n"
        "    permission: modconverter.admin\n"
        "permissions:\n"
        "  modconverter.admin:\n"
        "    description: ModConverter 브리지 명령 사용\n"
        "    default: op\n"
    )
    java = (
        "package com.geonhu.bridge;\n\n"
        "import org.bukkit.plugin.java.JavaPlugin;\n\n"
        "/**\n"
        " * ModConverter 비-AI 기본 스캐폴드 (초안) - 원본 모드: " + (ctx["name"] or ctx["mod_id"]).replace("*/", "*") + " (" + ctx["mod_id"].replace("*/", "*") + ")\n"
        " * PaperMC 서버에서 Bedrock(Geyser) 플레이어와 연동하기 위한 브리지 플러그인 뼈대입니다.\n"
        " * 원본 모드 로직을 자동 변환한 것이 아니므로 반드시 직접 검토·구현하세요.\n"
        " */\n"
        "public final class BridgePlugin extends JavaPlugin {\n"
        "    @Override\n"
        "    public void onEnable() {\n"
        "        getLogger().info(\"ModBridgeDraft 초안 활성화 - TODO: 원본 모드 로직을 Paper API 이벤트/커맨드로 재구현하세요.\");\n"
        "    }\n\n"
        "    @Override\n"
        "    public void onDisable() {\n"
        "        getLogger().info(\"ModBridgeDraft 초안 비활성화\");\n"
        "    }\n"
        "}\n"
    )
    return {
        "paper_bridge/plugin.yml": plugin_yml,
        "paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java": java,
    }


def _scaffold_chunk_e(bp):
    """Chunk E — Geyser Extension 스캐폴드 (extension.yml + Extension 구현 Java).

    공식 Geyser API 기준: 비-바닐라(모드) 아이템은 JSON 매핑이 아니라 GeyserDefineCustomItemsEvent 에서
    NonVanillaCustomItemDefinition 으로만 등록할 수 있습니다(Geyser API 2.9.3+, 권장 2.11.0+).
    """
    ctx = _blueprint_context(bp)
    raw_id = str(ctx["mod_id"] or "mod")
    ext_id = ("modbridge_" + re.sub(r"[^a-z0-9_]", "_", raw_id.lower()))[:64]
    if not ext_id or not ext_id[0].isalpha():
        ext_id = "modbridge_mod"
    name_field = "ModBridge" + (re.sub(r"[^A-Za-z0-9_.-]", "", raw_id) or "Mod")
    class_name = (re.sub(r"[^A-Za-z0-9]", "", raw_id.title()) or "Mod") + "BridgeExtension"
    pkg = "com.geonhu.geyserext"
    yml = (
        "# Geyser Extension 메타데이터 (Geyser 가 extensions/ 폴더의 jar 에서 extension.yml 을 찾아 로드합니다)\n"
        f"id: {ext_id}\n"
        f"name: {name_field}\n"
        f"main: {pkg}.{class_name}\n"
        "api: 2.9.3\n"
        "version: 1.0.0\n"
        "authors:\n"
        "  - ModConverter\n"
    )
    regs = []
    for idx, it in enumerate((bp.get("items") or [])[:64]):
        if not isinstance(it, dict):
            continue
        jid = str(it.get("java_id") or "").strip()
        if not jid:
            continue
        bid = str(it.get("bedrock_identifier") or it.get("model") or "").strip() or (_normalize_bedrock_id(jid) or "")
        if not bid:
            bid = re.sub(r"[^a-z0-9_]", "_", jid.lower()) or "custom_item"
        disp = str(it.get("display_name") or jid).replace("\\", "\\\\").replace('"', '\\"')
        safe_jid = jid.replace("\\", "\\\\").replace('"', '\\"')
        safe_bid = bid.replace("\\", "\\\\").replace('"', '\\"')
        trans = ("item." + jid.replace(":", ".")).replace("\\", "\\\\").replace('"', '\\"')
        regs.append(
            "        // TODO: javaId(%d)는 모드 아이템 등록 ID(BuiltInRegistries.ITEM.getId)로 맞추세요.\n"
            "        event.register(NonVanillaCustomItemDefinition.builder(\n"
            "                Identifier.of(\"%s\"),\n"
            "                Identifier.of(\"%s\"),\n"
            "                %d)\n"
            "                .displayName(\"%s\")\n"
            "                .translationString(\"%s\")\n"
            "                .build());" % (idx, safe_jid, safe_bid, idx, disp, trans)
        )
    if not regs:
        regs.append(
            "        // TODO: 블루프린트에 아이템이 없어 예시 등록만 넣었습니다. 실제 아이템으로 바꾸세요.\n"
            "        event.register(NonVanillaCustomItemDefinition.builder(\n"
            "                Identifier.of(\"%s:example_item\"),\n"
            "                Identifier.of(\"%s_example_item\"),\n"
            "                0)\n"
            "                .displayName(\"Example Item\")\n"
            "                .translationString(\"item.%s.example_item\")\n"
            "                .build());" % (ext_id, ext_id, ext_id)
        )
    java = (
        "package " + pkg + ";\n\n"
        "import org.geysermc.event.subscribe.Subscribe;\n"
        "import org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent;\n"
        "import org.geysermc.geyser.api.extension.Extension;\n"
        "import org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition;\n"
        "import org.geysermc.geyser.api.util.Identifier;\n\n"
        "/**\n"
        " * ModConverter 비-AI 기본 스캐폴드 (초안) — Geyser Extension.\n"
        " * 원본 모드: " + str(ctx["name"] or raw_id).replace("*/", "*") + " (" + raw_id.replace("*/", "*") + ")\n"
        " * 비-바닐라(모드) 아이템은 JSON custom_mappings 가 아니라 이 이벤트(GeyserDefineCustomItemsEvent)에서\n"
        " * NonVanillaCustomItemDefinition 으로 등록합니다(공식 Geyser API 2.9.3+ / 권장 Geyser 2.11.0+).\n"
        " * 빌드에는 Geyser API 의존성(org.geysermc.geyser:api)이 필요하며, 완성 jar 를\n"
        " * plugins/Geyser-Spigot/extensions/ 폴더에 넣으면 Geyser 시작 시 로드됩니다.\n"
        " */\n"
        "public class " + class_name + " implements Extension {\n\n"
        "    @Subscribe\n"
        "    public void onDefineCustomItems(GeyserDefineCustomItemsEvent event) {\n"
        + "\n".join(regs) + "\n"
        "    }\n"
        "}\n"
    )
    return {
        "geyser_ext/extension.yml": yml,
        "geyser_ext/src/main/java/com/geonhu/geyserext/" + class_name + ".java": java,
    }


def _scaffold_for_chunk(chunk_id, bp, info):
    if chunk_id == "A":
        return _scaffold_chunk_a(bp, info)
    if chunk_id == "B":
        return _scaffold_chunk_b(bp, info)
    if chunk_id == "C":
        return _scaffold_chunk_c(bp)
    if chunk_id == "E":
        return _scaffold_chunk_e(bp)
    return _scaffold_chunk_d(bp)


_JSON_TEXTURE_EXTS = (".png", ".jpg", ".jpeg", ".tga")
_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_BEDROCK_ID_RE = re.compile(r"^[a-z0-9_.:-]+$")


def _texture_exists_in_rp(rp_dir, tex_path):
    """rp 폴더 실제 파일 존재 여부. tex_path 는 'textures/...' (확장자 없음/있음 모두 허용)."""
    rel = tex_path.replace("\\", "/").lstrip("/")
    base = os.path.splitext(rel)[0]
    for ext in _JSON_TEXTURE_EXTS:
        if os.path.isfile(os.path.join(rp_dir, *(base + ext).split("/"))):
            return True
    return False


def _version_list_ok(v):
    return isinstance(v, list) and len(v) == 3 and all(isinstance(x, int) and not isinstance(x, bool) and x >= 0 for x in v)


def _validate_rp_manifest_content(content, bp, info, files_root):
    errs = []
    try:
        doc = json.loads(content)
    except (ValueError, TypeError) as exc:
        return [f"JSON 파싱 오류: {exc}"], "json"
    if not isinstance(doc, dict):
        return ["rp_manifest.json 최상위가 JSON 객체가 아닙니다"], "json"
    if doc.get("format_version") != 2:
        errs.append("format_version 은 2 여야 합니다.")
    header = doc.get("header")
    if not isinstance(header, dict):
        errs.append("header 객체가 없습니다.")
    else:
        if not isinstance(header.get("name"), str) or not header.get("name", "").strip():
            errs.append("header.name 이 비어 있습니다.")
        if not isinstance(header.get("description"), str) or not header.get("description", "").strip():
            errs.append("header.description 이 비어 있습니다.")
        if not isinstance(header.get("uuid"), str) or not _UUID_RE.match(str(header.get("uuid"))):
            errs.append("header.uuid 가 UUID 형식이 아닙니다.")
        if header.get("version") is not None and not _version_list_ok(header.get("version")):
            errs.append("header.version 이 [정수,정수,정수] 형식이 아닙니다.")
    modules = doc.get("modules")
    if not isinstance(modules, list) or not modules:
        errs.append("modules 배열이 비어 있습니다.")
    else:
        seen_res = False
        for m in modules:
            if not isinstance(m, dict):
                errs.append("modules 항목이 객체가 아닙니다.")
                continue
            if m.get("type") == "resources":
                seen_res = True
            if not isinstance(m.get("uuid"), str) or not _UUID_RE.match(str(m.get("uuid"))):
                errs.append("modules[].uuid 가 UUID 형식이 아닙니다.")
            if m.get("version") is not None and not _version_list_ok(m.get("version")):
                errs.append("modules[].version 이 [정수,정수,정수] 형식이 아닙니다.")
        if not seen_res:
            errs.append("modules 에 type=resources 모듈이 없습니다.")
    textures = doc.get("textures")
    if not isinstance(textures, dict):
        errs.append("textures 객체(item/terrain 매핑)가 없습니다.")
    else:
        rp_dir = info.get("rp_dir", "")
        rp_files = info.get("texture_file_set") or set()
        for group in ("item", "terrain"):
            g = textures.get(group)
            if g is None:
                continue
            if not isinstance(g, dict):
                errs.append(f"textures.{group} 는 객체여야 합니다.")
                continue
            for key, path in list(g.items())[:200]:
                if not isinstance(path, str) or not path.startswith("textures/") or ".." in path.split("/") or path.startswith("/"):
                    errs.append(f"textures.{group}.{key} 경로가 안전한 'textures/...' 형식이 아닙니다: {str(path)[:80]}")
                    continue
                norm = os.path.splitext(path)[0]
                if norm not in rp_files and not _texture_exists_in_rp(rp_dir, path):
                    errs.append(f"텍스처 경로가 존재하지 않습니다: {path} (키 {key})")
    icon = doc.get("icon")
    if icon is not None:
        if not isinstance(icon, str) or ".." in icon or icon.startswith("/"):
            errs.append("icon 경로가 안전하지 않습니다.")
        elif not (os.path.isfile(os.path.join(info.get("rp_dir", ""), icon.replace("/", os.sep)))
                  or os.path.isfile(os.path.join(files_root, "rp", icon.replace("/", os.sep)))):
            errs.append(f"icon 파일이 rp 폴더에 없습니다: {icon}")
    return errs, "json+schema+texture"


def _normalize_key_for_match(raw):
    return re.sub(r"[^a-z0-9_.:-]+", "_", str(raw).lower())


def _validate_geyser_mapping_content(content, bp, info, files_root):
    try:
        doc = json.loads(content)
    except (ValueError, TypeError) as exc:
        return [f"JSON 파싱 오류: {exc}"], "json"
    if not isinstance(doc, dict):
        return ["geyser_custom_mappings.json 최상위가 JSON 객체가 아닙니다"], "json"
    errs = []
    if doc.get("format_version") != 2:
        errs.append("format_version 은 2 (Geyser v2 매핑)여야 합니다.")
    items = doc.get("items")
    if not isinstance(items, dict):
        errs.append("items 객체가 없습니다.")
        items = {}
    atlas_keys = {_normalize_key_for_match(k) for k in (info.get("item_atlas") or {})}
    bp_idents = {_normalize_key_for_match(it.get("bedrock_identifier") or "") for it in (bp.get("items") or [])}
    bp_icons = {str(it.get("icon_texture") or "") for it in (bp.get("items") or [])}
    for java_id, defs in list(items.items())[:200]:
        if not isinstance(java_id, str) or ":" not in java_id:
            errs.append(f"items 키가 'namespace:id' 형식이 아닙니다: {str(java_id)[:60]}")
        if not isinstance(defs, list) or not defs:
            errs.append(f"items['{str(java_id)[:60]}'] 정의 목록이 비어 있습니다.")
            continue
        for d in defs[:5]:
            if not isinstance(d, dict):
                errs.append(f"items['{str(java_id)[:60]}'] 정의가 객체가 아닙니다.")
                continue
            model = d.get("model") or d.get("bedrock_identifier")
            if not isinstance(model, str) or not _BEDROCK_ID_RE.match(model):
                errs.append(f"items['{str(java_id)[:60]}'] model/bedrock_identifier 가 비었거나 허용 문자([a-z0-9_.:-])가 아닙니다: {str(model)[:60]}")
                continue
            norm = _normalize_key_for_match(model)
            linked = norm in atlas_keys or norm in bp_idents or any(norm in _normalize_key_for_match(p) for p in bp_icons) or bool(
                norm in {_normalize_key_for_match(x.split("/")[-1]) for x in (info.get("texture_file_set") or set())}
            )
            if not linked and (atlas_keys or bp_idents):
                errs.append(f"매핑 모델 '{model}' 에 대응하는 텍스처/아이템을 찾을 수 없습니다.")
    blocks = doc.get("blocks")
    if blocks is not None and not isinstance(blocks, dict):
        errs.append("blocks 는 객체여야 합니다.")
    return errs, "json+schema+texture"


def _validate_bp_manifest_content(content, bp, info, files_root):
    try:
        doc = json.loads(content)
    except (ValueError, TypeError) as exc:
        return [f"JSON 파싱 오류: {exc}"], "json"
    if not isinstance(doc, dict):
        return ["bp/manifest.json 최상위가 JSON 객체가 아닙니다"], "json"
    errs = []
    if doc.get("format_version") != 2:
        errs.append("format_version 은 2 여야 합니다.")
    header = doc.get("header")
    header_uuid = None
    if not isinstance(header, dict):
        errs.append("header 객체가 없습니다.")
    else:
        header_uuid = header.get("uuid")
        if not isinstance(header_uuid, str) or not _UUID_RE.match(str(header_uuid)):
            errs.append("header.uuid 가 UUID 형식이 아닙니다.")
        if not isinstance(header.get("name"), str) or not header.get("name", "").strip():
            errs.append("header.name 이 비어 있습니다.")
        if not isinstance(header.get("description"), str) or not header.get("description", "").strip():
            errs.append("header.description 이 비어 있습니다.")
        if header.get("version") is not None and not _version_list_ok(header.get("version")):
            errs.append("header.version 이 [정수,정수,정수] 형식이 아닙니다.")
    modules = doc.get("modules")
    script_entry = None
    script_uuid = None
    if not isinstance(modules, list) or not modules:
        errs.append("modules 배열이 비어 있습니다.")
    else:
        for m in modules:
            if not isinstance(m, dict):
                errs.append("modules 항목이 객체가 아닙니다.")
                continue
            if m.get("uuid") is not None and (not isinstance(m.get("uuid"), str) or not _UUID_RE.match(str(m.get("uuid")))):
                errs.append("modules[].uuid 가 UUID 형식이 아닙니다.")
            if m.get("type") == "script":
                script_entry = m.get("entry")
                script_uuid = m.get("uuid")
                if m.get("language") != "javascript":
                    errs.append("script 모듈의 language 는 javascript 여야 합니다.")
                if not isinstance(script_entry, str) or not script_entry.endswith(".js") or ".." in script_entry:
                    errs.append("script 모듈의 entry 가 안전한 .js 경로가 아닙니다.")
        if script_entry is None:
            errs.append("type=script 모듈이 없습니다.")
    if script_uuid is not None and header_uuid is not None and script_uuid == header_uuid:
        errs.append("header.uuid 와 script 모듈 uuid 가 같습니다(달라야 합니다).")
    deps = doc.get("dependencies")
    if not isinstance(deps, list) or not any(
        isinstance(d, dict) and d.get("module_name") == "@minecraft/server" and isinstance(d.get("version"), str) and d.get("version")
        for d in deps or []
    ):
        errs.append("dependencies 에 @minecraft/server 모듈(version 포함)이 없습니다.")
    if isinstance(script_entry, str) and script_entry:
        candidate = os.path.join(files_root, "bp", script_entry.replace("/", os.sep))
        if not os.path.isfile(candidate):
            errs.append(f"script entry 파일이 없습니다: bp/{script_entry}")
    return errs, "json+manifest+uuid+dependency"


def _strip_js_lexical(text):
    """JS 에서 주석과 문자열/템플릿 내용을 공백으로 치환한 코드 본문을 반환(문자열 이탈 오류도 함께)."""
    out = []
    errors = []
    i, n, line = 0, len(text), 1
    state = None
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if ch == "\n":
            line += 1
        if state in ("'", '"', "`"):
            if ch == "\\":
                if i + 1 >= n:
                    errors.append(f"줄 {line}: 문자열 끝의 이스케이프가 잘렸습니다.")
                    break
                out.append("  ")
                i += 2
                continue
            if ch == state:
                state = None
                out.append(ch)
            elif ch == "\n" and state != "`":
                errors.append(f"줄 {line}: 문자열이 닫히지 않았습니다.")
                out.append("\n")
                state = None
                i += 1
                continue
            else:
                out.append(" " if ch != "\n" else "\n")
            i += 1
            continue
        if state == "//":
            if ch == "\n":
                state = None
                out.append("\n")
            else:
                out.append(" ")
            i += 1
            continue
        if state == "/*":
            if ch == "*" and nxt == "/":
                state = None
                out.append("  ")
                i += 2
                continue
            out.append("\n" if ch == "\n" else " ")
            i += 1
            continue
        if ch in ("'", '"', "`"):
            state = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and nxt == "/":
            state = "//"
            out.append("  ")
            i += 2
            continue
        if ch == "/" and nxt == "*":
            state = "/*"
            out.append("  ")
            i += 2
            continue
        out.append(ch)
        i += 1
    if state in ("'", '"', "`"):
        errors.append("파일 끝까지 문자열이 닫히지 않았습니다.")
    if state == "/*":
        errors.append("블록 주석이 닫히지 않았습니다.")
    return "".join(out), errors


def _static_js_check(text):
    """node 가 없을 때 쓰는 정적 JS 검사(괄호/문자열/주석/import/export 밸런스)."""
    code, errors = _strip_js_lexical(text)
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    line = 1
    for ch in code:
        if ch == "\n":
            line += 1
        elif ch in "([{":
            stack.append((ch, line))
        elif ch in ")]}":
            if not stack or stack[-1][0] != pairs[ch]:
                errors.append(f"괄호 불일치: '{ch}' (줄 {line})")
            else:
                stack.pop()
    for ch, ln in stack[:5]:
        errors.append(f"괄호 '{ch}' 가 닫히지 않았습니다(줄 {ln})")
    exports = re.findall(r"\bexport\b", code)
    valid_exports = re.findall(
        r"\bexport\s+(?:default\s+|async\s+)?(?:function|class|const|let|var|\{|\*)", code
    )
    if len(exports) != len(valid_exports):
        errors.append(f"export 구문 형식 오류({len(exports)}개 중 {len(valid_exports)}개만 유효한 export 문)")
    for m in re.finditer(r"^[ \t]*import\s+([^\n]+)$", code, re.MULTILINE):
        stmt = m.group(1).strip()
        if re.match(r"^['\"][^'\"]+['\"]\s*;?$", stmt):
            continue
        if not re.search(r"\bfrom\s+['\"][^'\"]+['\"]\s*;?$", stmt):
            errors.append("import 구문 형식 오류: " + stmt[:60])
    return errors


def _js_syntax_check(text):
    """(errors, validator_label). node --check 가 가능하면 사용하고, 없으면 정적 검사로 폴백."""
    node = shutil.which("node")
    if node:
        tmp_path = None
        try:
            fd, tmp_path = tempfile.mkstemp(suffix=".mjs", prefix="mc_js_check_")
            with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
            proc = subprocess.run([node, "--check", tmp_path], capture_output=True, timeout=20)
            if proc.returncode == 0:
                return [], "js:node-check"
            err_text = (proc.stderr or b"").decode("utf-8", errors="replace").strip().splitlines()
            short = " / ".join(x.strip() for x in err_text[:4])[:600]
            return [f"node --check 구문 오류: {short}"], "js:node-check"
        except (OSError, subprocess.SubprocessError):
            pass
        finally:
            if tmp_path:
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
    return _static_js_check(text), "js:static"


def _static_java_check(text, path):
    errors = []
    code, lex_err = _strip_js_lexical(text)
    errors.extend("Java " + e for e in lex_err)
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    line = 1
    for ch in code:
        if ch == "\n":
            line += 1
        elif ch in "([{":
            stack.append((ch, line))
        elif ch in ")]}":
            if not stack or stack[-1][0] != pairs[ch]:
                errors.append(f"Java 괄호 불일치: '{ch}' (줄 {line})")
            else:
                stack.pop()
    for ch, ln in stack[:5]:
        errors.append(f"Java 괄호 '{ch}' 가 닫히지 않았습니다(줄 {ln})")
    base = os.path.splitext(os.path.basename(path))[0]
    if not re.search(r"^\s*package\s+[A-Za-z0-9_.]+\s*;", text, re.MULTILINE):
        errors.append("Java package 선언이 없습니다.")
    if not re.search(r"\b(class|interface|enum|record)\s+" + re.escape(base) + r"\b", code):
        errors.append(f"파일 이름({base}.java)과 같은 클래스 선언이 없습니다.")
    return errors


def _validate_plugin_yml(content, files_root):
    errs = []
    lines = content.splitlines()
    kv = {}
    for ln in lines:
        m = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.+?)\s*$", ln)
        if m and m.group(1) not in kv:
            kv[m.group(1)] = m.group(2).strip().strip("'\"")
    for req in ("name", "version", "main", "api-version"):
        if not kv.get(req):
            errs.append(f"plugin.yml 필수 키 누락: {req}")
    main = kv.get("main", "")
    if main:
        pkg, _dot, cls = main.rpartition(".")
        if not pkg or not cls:
            errs.append("plugin.yml main 은 '패키지.클래스' 형식이어야 합니다.")
        else:
            java_rel = os.path.join("paper_bridge", "src", "main", "java", *pkg.split("."), cls + ".java")
            jp = os.path.join(files_root, java_rel)
            if not os.path.isfile(jp):
                errs.append(f"plugin.yml main 클래스 파일이 없습니다: {java_rel.replace(os.sep, '/')}")
            else:
                try:
                    with open(jp, "r", encoding="utf-8", errors="replace") as f:
                        jt = f.read()
                    if f"package {pkg};" not in jt:
                        errs.append("Java 파일 package 가 plugin.yml main 과 일치하지 않습니다.")
                except OSError:
                    errs.append("Java 파일을 읽지 못했습니다.")
    return errs


def _parse_simple_yaml_kv(content):
    """최상위 'key: value' 만 읽는 아주 얇은 YAML 파서(확장 메타검증용)."""
    kv = {}
    for ln in (content or "").splitlines():
        if ln.startswith((" ", "\t", "#")):
            continue
        m = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.+?)\s*$", ln)
        if m and m.group(1) not in kv:
            v = m.group(2).strip()
            if len(v) >= 2 and ((v[0] == v[-1] == '"') or (v[0] == v[-1] == "'")):
                v = v[1:-1]
            kv[m.group(1)] = v
    return kv


_GEYSER_EXT_ID_RE = re.compile(r"^[a-z][a-z0-9-_]{0,63}$")
_GEYSER_EXT_NAME_RE = re.compile(r"^[A-Za-z_.-]+$")
_GEYSER_EXT_API_RE = re.compile(r"^\d+\.\d+\.\d+$")


def _validate_extension_yml(content, files_root):
    """Geyser Extension extension.yml 스키마 검증(공식: id/name/main/api + main 클래스 존재)."""
    errs = []
    if "\t" in content:
        errs.append("YAML 에 탭 문자가 있습니다(공백으로 바꾸세요).")
    kv = _parse_simple_yaml_kv(content)
    for req in ("id", "name", "main", "api", "version"):
        if not kv.get(req):
            errs.append("extension.yml 필수 키 누락: " + req)
    if kv.get("id") and not _GEYSER_EXT_ID_RE.match(kv["id"]):
        errs.append("extension.yml id 형식 오류: 소문자로 시작하는 [a-z0-9-_] 64자 이하 (예: modbridge_aimod)")
    if kv.get("name") and not _GEYSER_EXT_NAME_RE.match(kv["name"]):
        errs.append("extension.yml name 형식 오류: 영문/숫자/_.- 만 사용 (예: ModBridgeAimod)")
    if kv.get("api") and not _GEYSER_EXT_API_RE.match(kv["api"]):
        errs.append("extension.yml api 형식 오류: x.y.z (예: 2.9.3)")
    main = kv.get("main") or ""
    if main:
        dot = main.rfind(".")
        if dot <= 0 or dot == len(main) - 1:
            errs.append("extension.yml main 은 '패키지.클래스' 형식이어야 합니다.")
        else:
            pkg, cls = main[:dot], main[dot + 1:]
            java_rel = "geyser_ext/src/main/java/" + pkg.replace(".", "/") + "/" + cls + ".java"
            jp = os.path.join(files_root, *java_rel.split("/"))
            if not os.path.isfile(jp):
                errs.append("extension.yml main 클래스 파일이 없습니다: " + java_rel)
            else:
                try:
                    with open(jp, "r", encoding="utf-8", errors="replace") as fh:
                        jt = fh.read()
                    if ("package " + pkg + ";") not in jt:
                        errs.append("Java 파일 package 가 extension.yml main 과 일치하지 않습니다.")
                    if not re.search(r"\bclass\s+" + re.escape(cls) + r"\b", jt):
                        errs.append("Java 파일에 클래스 선언 " + cls + " 이 없습니다.")
                except OSError:
                    pass
    return errs


def _validate_geyser_ext_java(content, rel_path):
    """Geyser Extension 본체 Java 검증(정적 구문 + 공식 Geyser API 사용 여부)."""
    errs = list(_static_java_check(content, rel_path))
    flat = re.sub(r"\s+", " ", content or "")
    if "implements Extension" not in flat:
        errs.append("Geyser Extension 클래스는 'implements Extension' 이어야 합니다.")
    if "GeyserDefineCustomItemsEvent" not in content or "org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent" not in content:
        errs.append("GeyserDefineCustomItemsEvent import/사용이 필요합니다(아이템 등록은 Geyser 시작 시 이 이벤트에서 수행).")
    if "@Subscribe" not in content or "org.geysermc.event.subscribe.Subscribe" not in content:
        errs.append("이벤트 메서드에는 @Subscribe (org.geysermc.event.subscribe.Subscribe) 가 필요합니다.")
    if "NonVanillaCustomItemDefinition" not in content or "org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition" not in content:
        errs.append("비-바닐라(모드) 아이템은 NonVanillaCustomItemDefinition 으로 등록해야 합니다.")
    if "Identifier.of(" not in content or "org.geysermc.geyser.api.util.Identifier" not in content:
        errs.append("아이템 식별자에 Identifier.of(\"namespace:item\") 를 사용하고 Identifier 를 import 하세요.")
    if "event.register(" not in content:
        errs.append("event.register(...) 호출이 없습니다.")
    return errs


def _validate_chunk_file(chunk_id, rel_path, content, bp, info, files_root):
    """(errors list, validator label) 반환. 파일 내용 검증(경로 안전은 별도)."""
    ext = os.path.splitext(rel_path)[1].lower()
    if not isinstance(content, str) or not content.strip():
        return ["파일 내용이 비어 있습니다."], "content"
    if rel_path == "rp/rp_manifest.json":
        return _validate_rp_manifest_content(content, bp, info, files_root)
    if rel_path == "geyser/geyser_custom_mappings.json":
        return _validate_geyser_mapping_content(content, bp, info, files_root)
    if rel_path == "geyser_ext/extension.yml":
        return _validate_extension_yml(content, files_root), "yaml+extension-schema+main-class"
    if rel_path.startswith("geyser_ext/") and ext == ".java":
        return _validate_geyser_ext_java(content, rel_path), "java:geyser-extension"
    if rel_path == "bp/manifest.json":
        return _validate_bp_manifest_content(content, bp, info, files_root)
    if rel_path == "paper_bridge/plugin.yml":
        return _validate_plugin_yml(content, files_root), "yaml+schema+main-class"
    if ext == ".json":
        try:
            data = json.loads(content)
        except (ValueError, TypeError) as exc:
            return [f"JSON 파싱 오류: {exc}"], "json"
        if not isinstance(data, dict):
            return ["JSON 최상위가 객체가 아닙니다."], "json"
        return [], "json"
    if ext in (".js", ".mjs"):
        errs, label = _js_syntax_check(content)
        return errs, label
    if ext == ".java":
        return _static_java_check(content, rel_path), "java:static"
    if ext in (".yml", ".yaml"):
        if "\t" in content:
            return ["YAML 에 탭 문자가 있습니다(공백으로 바꾸세요)."], "yaml"
        return [], "yaml"
    return [], "text"


def _chunk_path_ok(chunk, rel_path):
    if not isinstance(rel_path, str) or not rel_path:
        return False
    np = rel_path.replace("\\", "/")
    if np.startswith("/") or ".." in np.split("/"):
        return False
    return any(np.startswith(pref) for pref in chunk["prefixes"])


def _write_pipeline_file(files_root, rel_path, content):
    """공통 경로 검증(_safe_ai_relpath) 후 files_root 아래에 기록. (written_path|None, reason|None)."""
    safe = _safe_ai_relpath(rel_path)
    if safe is None:
        return None, "안전하지 않은 경로(.. / 절대경로 / 허용되지 않은 확장자) — 차단"
    root_abs = os.path.abspath(files_root)
    dest = os.path.abspath(os.path.join(root_abs, *safe.split("/")))
    try:
        if os.path.commonpath([root_abs, dest]) != root_abs:
            return None, "경로 탈출 차단(commonpath)"
    except ValueError:
        return None, "경로 검증 실패"
    try:
        parent = os.path.dirname(dest)
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(dest, "w", encoding="utf-8", newline="\n") as f:
            f.write(content if content.endswith("\n") else content + "\n")
    except OSError as exc:
        return None, f"저장 실패: {type(exc).__name__}"
    return safe, None


def _build_repair_prompt(chunk, failing, errors_by_path, prompt_chars):
    """해당 파일 + 정확한 오류 로그만 담은 재수정 프롬프트."""
    parts = [
        f"[REPAIR-CHUNK-{chunk['id']}] 이전 응답에서 다음 파일들이 검증을 통과하지 못했습니다. "
        "오류를 고친 '전체 파일'을 다시 제시하세요.",
        "응답은 ```json 코드 블록 하나(또는 순수 JSON 객체): "
        '{"summary":"수정 요약","warnings":[],"files":[{"path":"...","content":"..."}]}',
        f"허용 경로 접두사: {', '.join(chunk['prefixes'])}",
    ]
    budget = None if (not prompt_chars or int(prompt_chars) <= 0) else max(1500, int(prompt_chars) - 500)
    for item in errors_by_path:
        path = item["path"]
        content = item.get("content", "")
        parts.append(f"\n--- 파일: {path} ---\n[정확한 오류 로그]\n" + "\n".join("- " + e for e in item["errors"][:12]))
        if budget is None:
            snippet = content
        else:
            snippet = content[:budget] + ("\n...(생략)" if len(content) > budget else "")
        parts.append("--- 현재 파일 내용 ---\n" + snippet)
    parts.append("\n규칙: 오류가 지적된 파일만 같은 경로로 반환하세요. content 는 파일 전체 내용이어야 합니다.")
    return "\n".join(parts)


def _run_chunk_gate(chunk, files_root, bp, info, chunk_files, max_checks=2):
    """청크 파일들을 1~2회 검증. (results list[{path, content, errors, validator}], total_errors)."""
    results = []
    total = 0
    for rel_path, content in chunk_files:
        errs_total = []
        validator = "content"
        for _i in range(max(1, min(2, max_checks))):
            errs, validator = _validate_chunk_file(chunk["id"], rel_path, content, bp, info, files_root)
            errs_total = errs
            if not errs:
                break
        total += len(errs_total)
        results.append({"path": rel_path, "content": content, "errors": errs_total, "validator": validator})
    return results, total


def _integrated_cross_check(files_root, bp, info):
    """Stage 4 통합 2회 교차 검증용: 전체 파일 구문 + UUID/의존성/텍스처/참조 교차 검사."""
    errors = []
    files_present = []
    for root, dirs, files in os.walk(files_root):
        dirs.sort()
        files.sort()
        for fn in files:
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, files_root).replace(os.sep, "/")
            files_present.append(rel)
    files_present.sort()
    json_docs = {}
    for rel in files_present:
        chunk_id = ("A" if rel.startswith("rp/") else "B" if rel.startswith("geyser/") else "C" if rel.startswith("bp/")
                    else "D" if rel.startswith("paper_bridge/") else "E" if rel.startswith("geyser_ext/") else None)
        if chunk_id is None:
            errors.append({"path": rel, "errors": ["허용된 청크 폴더(rp/, geyser/, bp/, paper_bridge/, geyser_ext/) 밖의 파일입니다."]})
            continue
        try:
            with open(os.path.join(files_root, *rel.split("/")), "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
        except OSError:
            errors.append({"path": rel, "errors": ["파일을 읽지 못했습니다."]})
            continue
        errs, label = _validate_chunk_file(chunk_id, rel, content, bp, info, files_root)
        if errs:
            errors.append({"path": rel, "errors": errs, "content": content, "validator": label})
        if rel.endswith(".json"):
            try:
                json_docs[rel] = json.loads(content)
            except ValueError:
                pass
    # UUID 유일성/형식 교차 검사
    seen_uuids = {}
    for rel, doc in json_docs.items():
        if not isinstance(doc, dict):
            continue
        header = doc.get("header")
        if isinstance(header, dict) and isinstance(header.get("uuid"), str):
            u = header["uuid"].lower()
            if not _UUID_RE.match(u):
                errors.append({"path": rel, "errors": [f"header.uuid 형식 오류: {u[:60]}"]})
            elif u in seen_uuids:
                errors.append({"path": rel, "errors": [f"UUID 중복: {u} (다른 파일 {seen_uuids[u]} 와 겹침)"]})
            else:
                seen_uuids[u] = rel
        mods = doc.get("modules")
        if isinstance(mods, list):
            for m in mods:
                if isinstance(m, dict) and isinstance(m.get("uuid"), str):
                    u = m["uuid"].lower()
                    if not _UUID_RE.match(u):
                        errors.append({"path": rel, "errors": [f"modules[].uuid 형식 오류: {u[:60]}"]})
                    elif u in seen_uuids:
                        errors.append({"path": rel, "errors": [f"UUID 중복: {u} (다른 파일/module {seen_uuids[u]} 와 겹침)"]})
                    else:
                        seen_uuids[u] = rel
    # 매니페스트 의존성/스크립트 진입점 교차 검사
    bp_man = json_docs.get("bp/manifest.json")
    if isinstance(bp_man, dict):
        deps = bp_man.get("dependencies")
        if not (isinstance(deps, list) and any(isinstance(d, dict) and d.get("module_name") == "@minecraft/server" for d in deps or [])):
            errors.append({"path": "bp/manifest.json", "errors": ["dependencies 에 @minecraft/server 가 없습니다."]})
        mods = bp_man.get("modules") if isinstance(bp_man.get("modules"), list) else []
        for m in mods:
            if isinstance(m, dict) and m.get("type") == "script":
                entry = str(m.get("entry") or "")
                target = os.path.join(files_root, "bp", *entry.split("/")) if entry else None
                if not entry or not os.path.isfile(target or ""):
                    errors.append({"path": "bp/manifest.json", "errors": [f"script entry 파일이 없습니다: bp/{entry}"]})
    if "bp/manifest.json" in json_docs and "bp/scripts/main.js" not in files_present:
        errors.append({"path": "bp/scripts/main.js", "errors": ["main.js 파일이 누락되었습니다."]})
    if "rp/rp_manifest.json" in json_docs:
        rpman = json_docs["rp/rp_manifest.json"]
        textures = rpman.get("textures") if isinstance(rpman, dict) else None
        rp_files = info.get("texture_file_set") or set()
        rp_dir = info.get("rp_dir", "")
        if isinstance(textures, dict):
            for group in ("item", "terrain"):
                g = textures.get(group)
                if isinstance(g, dict):
                    for key, path in g.items():
                        if isinstance(path, str) and path.startswith("textures/"):
                            norm = os.path.splitext(path)[0]
                            if norm not in rp_files and not _texture_exists_in_rp(rp_dir, path):
                                errors.append({"path": "rp/rp_manifest.json", "errors": [f"텍스처 경로가 실제 rp 폴더에 없습니다: {path} ({key})"]})
    # Geyser 매핑 ↔ RP 매니페스트/아틀라스 교차 참조
    geyser = json_docs.get("geyser/geyser_custom_mappings.json")
    if isinstance(geyser, dict) and isinstance(geyser.get("items"), dict):
        rpman = json_docs.get("rp/rp_manifest.json") if isinstance(json_docs.get("rp/rp_manifest.json"), dict) else {}
        rp_item_keys = set()
        if isinstance(rpman.get("textures"), dict) and isinstance(rpman["textures"].get("item"), dict):
            rp_item_keys = {_normalize_key_for_match(k) for k in rpman["textures"]["item"].keys()}
        atlas = {_normalize_key_for_match(k) for k in (info.get("item_atlas") or {})}
        known = rp_item_keys | atlas
        for java_id, defs in geyser["items"].items():
            if not isinstance(defs, list):
                continue
            for d in defs:
                if isinstance(d, dict) and isinstance(d.get("model"), str):
                    if known and _normalize_key_for_match(d["model"]) not in known:
                        # 모델이 아틀라스 키와 직접 같지 않으면 최소한 bedrock_identifier 정규화가 같아야 함
                        if _normalize_key_for_match(d.get("bedrock_identifier") or "") not in known:
                            errors.append({"path": "geyser/geyser_custom_mappings.json", "errors": [f"매핑 모델 '{d['model']}' 이 rp_manifest/아틀라스 텍스처 키와 연결되지 않습니다."]})
    # plugin.yml main ↔ Java 파일
    if "paper_bridge/plugin.yml" in files_present:
        try:
            with open(os.path.join(files_root, "paper_bridge", "plugin.yml"), "r", encoding="utf-8", errors="replace") as f:
                perrs = _validate_plugin_yml(f.read(), files_root)
            if perrs:
                errors.append({"path": "paper_bridge/plugin.yml", "errors": perrs})
        except OSError:
            pass
    # Geyser Extension: extension.yml ↔ Java 클래스 교차 + 블루프린트 아이템 등록 여부
    if "geyser_ext/extension.yml" in files_present:
        try:
            with open(os.path.join(files_root, "geyser_ext", "extension.yml"), "r", encoding="utf-8", errors="replace") as f:
                eerrs = _validate_extension_yml(f.read(), files_root)
            if eerrs:
                errors.append({"path": "geyser_ext/extension.yml", "errors": eerrs})
        except OSError:
            pass
        ext_java_rels = [r for r in files_present if r.startswith("geyser_ext/") and r.endswith(".java")]
        if ext_java_rels:
            joined = ""
            for jr in ext_java_rels:
                try:
                    with open(os.path.join(files_root, *jr.split("/")), "r", encoding="utf-8", errors="replace") as f:
                        joined += f.read() + "\n"
                except OSError:
                    pass
            bp_items = [it for it in (bp.get("items") or []) if isinstance(it, dict) and it.get("java_id")]
            if 0 < len(bp_items) <= 64:
                missing = []
                for it in bp_items:
                    jid = str(it.get("java_id"))
                    if ('Identifier.of("' + jid + '")') not in joined and ("Identifier.of('" + jid + "')") not in joined:
                        missing.append(jid)
                if missing:
                    errors.append({"path": ext_java_rels[0],
                                   "errors": ["Geyser Extension 에 등록되지 않은 블루프린트 아이템 " + str(len(missing)) + "개: " + ", ".join(missing[:8])]})
    # 중복 오류 정리
    dedup = []
    seen = set()
    for e in errors:
        key = (e["path"], tuple(e["errors"]))
        if key not in seen:
            seen.add(key)
            dedup.append(e)
    return dedup


def _pipeline_write_reports(draft_dir, result, report):
    """pipeline_report.json + 파이프라인_검증리포트.txt + AI_REBUILD_PLAN.md + README_주의사항.txt 기록."""
    report_path = os.path.join(draft_dir, "pipeline_report.json")
    with open(report_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    lines = []
    ap = lines.append
    ap("=" * 70)
    ap(f"  모드 재구현 5단계 AI 파이프라인 검증 리포트 ({TOOL_VERSION})")
    ap("=" * 70)
    ap(f"생성 시각        : {report.get('generated_at')}")
    ap(f"대상 jar         : {report.get('jar')}")
    ap(f"AI 제공자/모델   : {report.get('provider') or '(없음)'} / {report.get('model') or '(없음)'}")
    om = report.get("output_mode") or {}
    ap(f"출력 모드        : {om.get('label')} ({om.get('id')}) — 청크 {', '.join(om.get('chunks') or [])}")
    bud = report.get("budget") or {}
    ap(f"토큰 예산 모드   : 요청={bud.get('requested')} → 적용={bud.get('effective')} ({bud.get('reason')})")
    _mr_txt = "무제한(--ai-max-retries 0)" if bud.get("max_retries") == 0 else str(bud.get("max_retries"))
    _pc_txt = "무제한(자르지 않음)" if not bud.get("prompt_chars") else f"{bud.get('prompt_chars')}자"
    ap(f"  · 최대 재시도(max_retries): {_mr_txt} / 프롬프트 한도: {_pc_txt}")
    if bud.get("no_cap"):
        ap("  · 로컬 LLM no-cap: 켜짐 — 출력 토큰 상한 생략(OpenAI 호환 max_tokens 미전송 / Ollama 네이티브 options.num_predict=-1), "
           "프롬프트 미절단. 실제 한계는 모델 컨텍스트 창(num_ctx)과 RAM/VRAM 입니다.")
    else:
        _mt = bud.get("max_tokens")
        ap("  · 출력 토큰 상한: " + ("상한 생략(명시 0)" if _mt is None else str(_mt)))
    if bud.get("uncapped_retries"):
        ap("  · 재시도: 무제한(--ai-max-retries 0) — 오류가 바뀌면 계속"
           + (" · 동일 오류 3회 연속 → STALLED_IDENTICAL_ERROR 안전 정지"
              if bud.get("stall_breaker") else " · 안전 정지장치 꺼짐(--no-stall-stop)"))
    if bud.get("adaptive_history"):
        ap("  · adaptive 전환 이력:")
        for h in bud["adaptive_history"]:
            ap(f"      - {h.get('step')}: {h.get('from')} → {h.get('to')} ({h.get('direction')}, {h.get('reason')})")
    ap("")
    ap("[고지]")
    ap("· 이 결과물은 AI와 비-AI 스캐폴드가 만든 '초안'이며 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.")
    ap("· 직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요. 라이선스가 불명확한 모드의 코드를 복제·배포하지 마세요.")
    ap("· API 키는 환경변수/실행 중 입력으로만 받으며 이 리포트·폴더·로그에 저장하지 않습니다.")
    ap("")
    g0 = report.get("gate0") or {}
    ap("-" * 70)
    ap("Gate 0 — 사전 AI 역량/포맷 체크 (짧은 JSON 스키마 핑)")
    ap(f"  상태     : {g0.get('status')}")
    ap(f"  시도 횟수: {g0.get('attempts')} / 기대 스킬 태그: {g0.get('expected')}")
    if g0.get("note"):
        ap(f"  메모     : {g0.get('note')}")
    if g0.get("response_excerpt"):
        ap(f"  응답 요약: {str(g0.get('response_excerpt'))[:200]}")
    ap("")
    for stage in report.get("stages", []):
        ap("-" * 70)
        ap(f"Stage {stage.get('stage')} — {stage.get('name')} : {stage.get('status')}")
        if stage.get("stage") == 1:
            gate = stage.get("gate") or {}
            ap(f"  · 게이트 검사: {gate.get('checks')}회 / 오류 {gate.get('errors')}건 / 경고 {len(gate.get('warnings') or [])}건")
            for w in (gate.get("warnings") or [])[:12]:
                ap(f"      - 경고: {w}")
            c = stage.get("counts") or {}
            ap(f"  · 설계도: 아이템 {c.get('items')} / 블록 {c.get('blocks')} / 레시피(변환) {c.get('recipes')} / 텍스처 {c.get('textures')} / 클래스 {c.get('classes')} / 언어 {c.get('lang_entries')}")
            ap(f"  · 파일: {stage.get('file')}")
        elif stage.get("stage") == 2:
            for ch in stage.get("chunks") or []:
                gate = ch.get("gate") or {}
                ap(f"  · Chunk {ch.get('id')} [{ch.get('title')}] : {ch.get('status')} (검사 {len(gate.get('checks') or [])}회, 재시도 {gate.get('retries')}회)")
                for fe in ch.get("files") or []:
                    ap(f"      - {fe.get('path')} : {fe.get('status')} [{fe.get('source')}] ({fe.get('validator')})")
                    for e in (fe.get("errors") or [])[:5]:
                        ap(f"          ! {e}")
                for b in ch.get("blocked_paths") or []:
                    ap(f"      - 차단된 경로: {b.get('path')} ({b.get('reason')})")
                if ch.get("error"):
                    ap(f"      - 오류: {ch.get('error')}")
        elif stage.get("stage") == 3:
            ap(f"  · 조립 위치: {stage.get('files_root')} / 디렉토리: {', '.join(stage.get('directories') or [])}")
            ap(f"  · 조립 파일 {len(stage.get('files') or [])}개: " + ", ".join(stage.get("files") or []))
            if stage.get("blocked_paths"):
                for b in stage["blocked_paths"]:
                    ap(f"      - 차단된 경로: {b.get('path')} ({b.get('reason')})")
        elif stage.get("stage") == 4:
            ic = stage.get("integrated_cross_check") or {}
            ap(f"  · 통합 교차 검증: {ic.get('status')} (연속 통과 {ic.get('consecutive_clean')}/{ic.get('required_consecutive_clean')}, 재수정 {ic.get('repairs')}회)")
            for c in ic.get("checks") or []:
                ap(f"      - 검사 #{c.get('check')}: 오류 {c.get('errors')}건" + (f" ({c.get('note')})" if c.get("note") else ""))
                for e in (c.get("detail") or [])[:8]:
                    ap(f"          ! {e.get('path')}: {', '.join(e.get('errors') or [])[:3]}")
        ap("")
    ap("-" * 70)
    ap("Stage 5 — 최종 종합 분류")
    files_summary = report.get("files") or {}
    ap(f"  · 통과한 파일 ({len(files_summary.get('passed') or [])}개): " + (", ".join(files_summary.get("passed") or []) or "없음"))
    ap(f"  · 자동 수정으로 복구된 파일 ({len(files_summary.get('repaired') or [])}개): " + (", ".join(files_summary.get("repaired") or []) or "없음"))
    ap(f"  · 수동 확인 필요 파일 ({len(files_summary.get('manual_check') or [])}개): " + (", ".join(files_summary.get("manual_check") or []) or "없음"))
    ap(f"  · 차단된 경로 ({len(files_summary.get('blocked') or [])}개): " + (", ".join(files_summary.get("blocked") or []) or "없음"))
    calls = report.get("calls") or {}
    ap(f"  · AI 호출 추정/실측: 총 {calls.get('total')}회 (Gate0 {calls.get('gate0')}, Stage2 생성 {calls.get('stage2')}, 파일 수정 {calls.get('repair')}, 통합 수정 {calls.get('integrated_repair')})")
    ap(f"  · 재시도 횟수 합계: {calls.get('retries_total')}회")
    ap("")
    rt = report.get("routing") or {}
    ap("-" * 70)
    ap("복합 AI 라우팅 (light=가벼운 단계 / strong=어려운 단계)")
    ap(f"  · 단일 제공자 폴백 여부: {rt.get('fallback_single')}")
    lp = rt.get("light") or {}
    sp = rt.get("strong") or {}
    ap(f"  · light : {lp.get('provider') or '(없음)'} / {lp.get('model') or '(없음)'}")
    ap(f"  · strong: {sp.get('provider') or '(없음)'} / {sp.get('model') or '(없음)'}")
    ap("  · 역할 배정: Gate0·Chunk A/B=light, Chunk C/D·모든 재수정=strong")
    for c in (rt.get("calls") or [])[:40]:
        ap(f"      - {c.get('step')}: {c.get('role')} → {c.get('provider')}/{c.get('model')}")
    ap("")
    ps = report.get("parity_score") or {}
    ap("-" * 70)
    ap(f"Java↔Bedrock 일치율/완성도 점수(parity_score): {ps.get('score')}% (기준선 {ps.get('threshold')}%)")
    ap(f"  · 판정: {ps.get('verdict')} / 최대 재시도 라운드 {ps.get('max_full_rounds')} (사용 {ps.get('full_rounds_used')})")
    ap(f"  · 안내: {ps.get('guidance')}")
    for c in ps.get("components") or []:
        ap(f"      - {c.get('name')}: {c.get('earned')}/{c.get('weight')} · {c.get('evidence')}")
    for p in ps.get("penalties") or []:
        ap(f"      - 감점 {p.get('name')}: -{p.get('points')} ({p.get('evidence')})")
    if ps.get("choices"):
        ap("  · 선택 안내: [" + " / ".join(ps["choices"]) + "]")
    ap("")
    # Geyser Extension / BedrockBundler 연동 안내 (선택 기능)
    ap("-" * 70)
    ap("[선택] Geyser Extension 스캐폴드 사용 방법 (비-바닐라 모드 아이템 등록)")
    ap("  · Geyser Extension 은 plugins/Geyser-Spigot/extensions/ 폴더에 넣는 확장 jar 입니다.")
    ap("  · 비-바닐라(모드) 아이템은 JSON custom_mappings 로는 등록할 수 없고,")
    ap("    GeyserDefineCustomItemsEvent + NonVanillaCustomItemDefinition (Geyser API 2.9.3+, 권장 Geyser 2.11.0+) 로만 등록됩니다.")
    ap("  · 생성 파일: files/geyser_ext/extension.yml + files/geyser_ext/src/main/java/.../*.java (초안 스캐폴드)")
    ap("  · 빌드: Geyser API 의존성(org.geysermc.geyser:api:2.9.3+)을 추가해 컴파일 → jar 생성 → extensions/ 에 배치 → 서버 재시작")
    ap("  · 서버 설정: plugins/Geyser-Spigot/config.yml 의 enable-custom-content: true 필요")
    ap("")
    ap("-" * 70)
    ap("[선택] BedrockBundler 자동 연동 안내 — Nexo / ItemsAdder 사용 서버")
    bb = report.get("bedrockbundler_guide") or BEDROCKBUNDLER_GUIDE
    ap("  · " + str(bb.get("note")))
    req = bb.get("requires") or {}
    ap(f"  · 요구 사항: Java {req.get('java')} / {req.get('server')} / Geyser {req.get('geyser')} / {req.get('content_plugin')}")
    for stp in (bb.get("steps") or []):
        ap("  " + str(stp))
    ap("")
    ap("· 이 리포트는 파이프라인이 실제로 실행한 검증 결과만 기록합니다. 실패/수동 확인 항목은 숨기지 않았습니다.")
    ap("=" * 70)
    text_path = os.path.join(draft_dir, "파이프라인_검증리포트.txt")
    with open(text_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    # AI_REBUILD_PLAN.md (기존 사용자 흐름 호환)
    plan_lines = [
        f"# AI 재구현 초안 계획 (5단계 파이프라인) - {report.get('mod_name')} ({report.get('mod_id')})",
        "",
        f"- 생성 시각: {report.get('generated_at')}",
        f"- 원본 jar: {report.get('jar')}",
        f"- AI 제공자/모델: {report.get('provider') or '(없음)'} / {report.get('model') or '(없음)'}",
        f"- 토큰 예산 모드: {bud.get('requested')} → {bud.get('effective')} ({bud.get('reason')})",
        f"- 파이프라인 상태: {report.get('pipeline_status')}",
        f"- Gate 0 사전 점검: {(report.get('gate0') or {}).get('status')}",
        f"- Stage 4 통합 교차 검증: {((report.get('stages') or [{}, {}, {}, {}])[3].get('integrated_cross_check') or {}).get('status') if len(report.get('stages') or []) > 3 else ''}",
        "",
        "> ⚠️ 이 계획과 파일은 AI/비-AI 스캐폴드가 만든 재구현 **초안**이며, 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.",
        "> 서버에 넣기 전에 직접 검토·컴파일·테스트하세요. 라이선스가 허용된 모드만 사용하세요.",
        "",
        "## 생성 파일 (files/)",
    ]
    for fw in result.get("files_written") or []:
        plan_lines.append(f"- files/{fw}")
    if result.get("files_skipped"):
        plan_lines += ["", "## 저장하지 않은 항목 (안전/형식)"]
        for s in result["files_skipped"]:
            plan_lines.append(f"- `{s.get('path')}` : {s.get('reason')}")
    plan_lines += [
        "",
        "## 상세 검증 결과",
        "- pipeline_report.json / 파이프라인_검증리포트.txt 를 확인하세요.",
        "",
        "---",
        "이 문서는 mod_converter.py 의 5단계 AI 재구현 파이프라인(--ai-rebuild)으로 생성된 초안입니다. 자동 완전 변환이 아닙니다.",
    ]
    with open(os.path.join(draft_dir, "AI_REBUILD_PLAN.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(plan_lines) + "\n")
    with open(os.path.join(draft_dir, "README_주의사항.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(AI_README_TEXT)
    return report_path, text_path


def _role_cfg(ai_cfg, role):
    """light/strong 역할 설정. 미지정이면 단일 --ai-provider 설정으로 폴백합니다."""
    if not ai_cfg:
        return None
    sub = ai_cfg.get(role)
    if isinstance(sub, dict) and sub.get("provider"):
        return sub
    return ai_cfg


def _ai_call(ai_cfg, role, prompt, system_prompt, calls, routing, step):
    """역할(light/strong)별 AI 호출 + 호출/라우팅 기록."""
    cfg = _role_cfg(ai_cfg, role)
    calls["total"] += 1
    calls.setdefault("by_role", {"light": 0, "strong": 0})
    calls["by_role"][role] = calls["by_role"].get(role, 0) + 1
    routing.append({
        "step": step, "role": role, "provider": cfg.get("provider"), "model": cfg.get("model"),
        "fallback_single": cfg is ai_cfg,
    })
    return _call_ai_provider(cfg, prompt, system_prompt)


def _compute_parity_score(bp, info, files_root, assembled_files, files_passed, files_repaired,
                          files_manual, stage1_status, gate0, int_status, budget_state, full_rounds_used,
                          active_chunks=None):
    """실제 검증 근거로 0~100% 일치율/완성도 점수(parity_score)와 판정을 계산합니다.

    active_chunks(선택): 출력 모드에 포함된 청크 ID 목록. 일부 모드(예: rp-mapping)에서는
    해당 모드가 만들 수 없는 구성요소를 분모에서 빼고 100점 만점으로 정규화합니다.
    """
    threshold = 90
    components = []
    penalties = []
    active = set(active_chunks) if active_chunks else {"A", "B", "C", "D", "E"}
    include_asset = ("A" in active) or ("B" in active)
    items = bp.get("items") or []
    items_with_icon = sum(1 for it in items if isinstance(it, dict) and it.get("icon_exists"))
    item_ratio = (items_with_icon / len(items)) if items else 1.0
    # rp_manifest 실제 매핑 유효 수
    rp_mapped_valid = 0
    rp_mapped_total = 0
    rp_path = os.path.join(files_root, "rp", "rp_manifest.json")
    try:
        with open(rp_path, "r", encoding="utf-8") as f:
            rp_doc = json.load(f)
        tex = rp_doc.get("textures") if isinstance(rp_doc, dict) else None
        if isinstance(tex, dict):
            for group in ("item", "terrain"):
                g = tex.get(group)
                if isinstance(g, dict):
                    for _k, v in g.items():
                        rp_mapped_total += 1
                        if isinstance(v, str) and os.path.splitext(v)[0] in (info.get("texture_file_set") or set()):
                            rp_mapped_valid += 1
    except (OSError, ValueError):
        pass
    atlas_total = len(info.get("item_atlas") or {}) + len(info.get("terrain_atlas") or {})
    if atlas_total > 0:
        atlas_ratio = min(1.0, rp_mapped_valid / atlas_total)
    else:
        atlas_ratio = 1.0 if rp_mapped_total == 0 else (rp_mapped_valid / max(1, rp_mapped_total))
    rc = bp.get("recipes") or {}
    conv_n = len(rc.get("converted") or [])
    skip_n = len(rc.get("skipped") or [])
    recipe_ratio = (conv_n / (conv_n + skip_n)) if (conv_n + skip_n) > 0 else 1.0
    asset_earned = round(35.0 * (0.5 * item_ratio + 0.25 * atlas_ratio + 0.25 * recipe_ratio), 1)
    asset_earned_eff = asset_earned if include_asset else 0.0
    components.append({
        "name": "자산 변환 커버리지", "weight": (35 if include_asset else 0), "earned": asset_earned_eff,
        "evidence": {
            "items_with_icon": f"{items_with_icon}/{len(items)}",
            "rp_manifest_textures_valid": f"{rp_mapped_valid}/{rp_mapped_total} (아틀라스 {atlas_total}개)",
            "recipes_converted": f"{conv_n}/{conv_n + skip_n}",
        },
    })
    total_files = len(assembled_files)
    ok_files = [x for x in assembled_files if x not in files_manual]
    file_ratio = (len(ok_files) / total_files) if total_files else 0.0
    struct_earned = round(30.0 * file_ratio, 1)
    components.append({
        "name": "구조 검증 통과율(manifest/매핑/JS/JSON/plugin.yml)", "weight": 30, "earned": struct_earned,
        "evidence": {"validated_files": f"{len(ok_files)}/{total_files}",
                       "passed": len(files_passed), "repaired": len(files_repaired), "manual_check": len(files_manual)},
    })
    int_earned = 0.0
    int_ev = {}
    if gate0.get("status") == "PASSED":
        int_earned += 5
    int_ev["gate0"] = gate0.get("status")
    if stage1_status == "PASSED":
        int_earned += 5
    int_ev["stage1_gate"] = stage1_status
    if int_status == "PASSED_2X":
        int_earned += 10
    elif int_status == "PASSED_AFTER_REPAIR_2X":
        int_earned += 7
    int_ev["integrated_cross_check"] = int_status
    components.append({"name": "게이트/통합 2회 교차 검증", "weight": 20, "earned": int_earned, "evidence": int_ev})
    bridge_earned = 0.0
    bp_ok = "bp/manifest.json" in assembled_files and "bp/scripts/main.js" in assembled_files \
        and "bp/scripts/main.js" not in files_manual and "bp/manifest.json" not in files_manual
    pb_ok = "paper_bridge/plugin.yml" in assembled_files \
        and any(x.startswith("paper_bridge/src/main/java/") and x.endswith(".java") for x in assembled_files) \
        and "paper_bridge/plugin.yml" not in files_manual
    has_ext_java = any(x.startswith("geyser_ext/src/main/java/") and x.endswith(".java") for x in assembled_files)
    ge_ok = "geyser_ext/extension.yml" in assembled_files and has_ext_java \
        and "geyser_ext/extension.yml" not in files_manual \
        and not any(x.startswith("geyser_ext/") and x in files_manual for x in assembled_files)
    bridge_parts = [(cid, ok) for cid, ok in (("C", bp_ok), ("D", pb_ok), ("E", ge_ok)) if cid in active]
    if bridge_parts:
        per = 15.0 / len(bridge_parts)
        bridge_earned = round(per * sum(1 for _cid, ok in bridge_parts if ok), 2)
    components.append({"name": "Bedrock Script / Paper 브리지 / Geyser Extension 산출", "weight": (15 if bridge_parts else 0),
                       "earned": bridge_earned,
                       "evidence": {"bedrock_script_files_ok": bp_ok, "paper_bridge_files_ok": pb_ok,
                                    "geyser_extension_files_ok": ge_ok, "mode_chunks": sorted(active)}})
    mixin_total = int((bp.get("metadata") or {}).get("mixin_class_total") or 0)
    heavy_keys = [k for k in (bp.get("classes") or {}).get("categories", {}) if k in HEAVY_CATEGORIES]
    if mixin_total > 0:
        penalties.append({"name": "Mixin 코드 감점", "points": round(min(25.0, 8.0 + mixin_total * 2.0), 1),
                          "evidence": f"Mixin 클래스 {mixin_total}개 - Bedrock으로 자동 이식 불가"})
    if heavy_keys:
        penalties.append({"name": "무거운 Java 코드 카테고리 감점", "points": round(min(15.0, len(heavy_keys) * 4.0), 1),
                          "evidence": "감지 카테고리: " + ", ".join(heavy_keys)})
    if gate0.get("status") != "PASSED":
        penalties.append({"name": "AI 생성 미실행", "points": 30.0,
                          "evidence": f"Gate0={gate0.get('status')} — AI 파일 생성이 실행되지 않아 비-AI 기본 스캐폴드만 반영"})
    penalty = min(55.0, sum(p["points"] for p in penalties))
    # 출력 모드별 정규화: 이 모드가 만들 수 없는 구성요소는 분모에서 제외합니다.
    applicable = []
    if include_asset:
        applicable.append((35.0, asset_earned))
    applicable.append((30.0, struct_earned))
    applicable.append((20.0, int_earned))
    if bridge_parts:
        applicable.append((15.0, bridge_earned))
    total_weight = sum(w for w, _e in applicable) or 100.0
    earned_sum = sum(e for _w, e in applicable)
    raw_score = (earned_sum / total_weight * 100.0) - (penalty * total_weight / 100.0)
    score = max(0.0, min(100.0, round(raw_score, 1)))
    prof = _budget_profile_for(budget_state)
    max_full_rounds = int(prof.get("max_full_rounds", 2))
    heavy_count = len(heavy_keys)
    unconvertible = (mixin_total >= 6) or (heavy_count >= 4) or (mixin_total > 0 and len(items) == 0)
    if score >= threshold:
        verdict = "PASS"
        guidance = "90% 기준선 이상입니다. 다만 초안이므로 직접 검토·빌드·테스트 후 사용하세요."
        weakest = None
    else:
        weakest_entry = min(components, key=lambda c: (c["earned"] / c["weight"]) if c["weight"] else 0)
        weakest = weakest_entry["name"]
        if unconvertible or full_rounds_used >= max_full_rounds:
            verdict = "UNCONVERTIBLE_STOP"
            guidance = ("도저히 자동 변환이 어려운 모드입니다. "
                        f"(parity_score {score}% < {threshold}% / 사유: "
                        + ("Mixin/무거운 Java 코드 과다" if unconvertible else f"재시도 상한선 max_full_rounds={max_full_rounds} 도달")
                        + ") 선택: [다시 시도 / 수동 전환 / 포기]")
        else:
            verdict = "BELOW_THRESHOLD"
            guidance = (f"parity_score {score}% < {threshold}% — '{weakest}' 단계가 가장 약합니다. "
                        f"상한선(max_full_rounds={max_full_rounds}, 사용 {full_rounds_used}) 이내이므로 "
                        "부족한 단계부터 예산 모드를 올리거나 더 강한 모델로 재시도 권장.")
    return {
        "score": score, "threshold": threshold, "verdict": verdict, "guidance": guidance,
        "components": components, "penalties": penalties, "penalty_total": round(penalty, 1),
        "max_full_rounds": max_full_rounds, "full_rounds_used": full_rounds_used,
        "weakest_stage": weakest,
        "choices": (["다시 시도", "수동 전환", "포기"] if verdict == "UNCONVERTIBLE_STOP" else []),
    }


def _run_pipeline_for_mod(base, mod, ai_cfg, skip_reason=None, requested_budget_override=None,
                          requested_output_mode=None):
    """5단계 파이프라인 실행. ai_cfg 가 None 이면 Stage 1 + 비-AI 기본 스캐폴드만 생성(정직한 오류 기록)."""
    mode_req = requested_output_mode if requested_output_mode is not None else ((ai_cfg or {}).get("output_mode"))
    output_mode_id, output_mode_label, active_ids = _resolve_output_mode(mode_req)
    active_specs = [c for c in AI_CHUNK_SPECS if c["id"] in active_ids]
    draft_rel = (mod["outputs"]["folder"].rstrip("/") + "/ai_rebuild_draft")
    draft_dir = os.path.join(base, *draft_rel.split("/"))
    files_root = os.path.join(draft_dir, "files")
    result = {
        "status": "error", "mode": "pipeline", "provider": ai_cfg.get("provider") if ai_cfg else None,
        "model": ai_cfg.get("model") if ai_cfg else None, "error": None, "draft_dir": draft_rel,
        "files_written": [], "files_skipped": [], "prompt_chars": 0, "attempts": [],
    }
    api_key = (ai_cfg or {}).get("api_key") or ""
    requested_budget = (requested_budget_override or (ai_cfg or {}).get("budget") or "auto")
    started = datetime.now()
    calls = {"total": 0, "gate0": 0, "stage2": 0, "repair": 0, "integrated_repair": 0, "retries_total": 0,
             "by_role": {"light": 0, "strong": 0}}
    routing = []

    # 초안 폴더 초기화(이전 파이프라인 산출물만 안전하게 비움)
    try:
        if os.path.isdir(draft_dir):
            shutil.rmtree(draft_dir)
        os.makedirs(files_root, exist_ok=True)
    except OSError as exc:
        result["error"] = f"초안 폴더 생성 실패: {type(exc).__name__}"
        return result

    # ---------- Stage 1: 정밀 분해/분석 ----------
    bp, info, bp_warnings = _build_analysis_blueprint(base, mod, f"mod_converter.py {TOOL_VERSION}")
    bp_path = os.path.join(draft_dir, "analysis_blueprint.json")
    with open(bp_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(bp, f, ensure_ascii=False, indent=2)
    stage1_checks = []
    s1_errors, s1_warnings = _validate_blueprint_file(bp_path)
    stage1_checks.append({"check": 1, "errors": len(s1_errors), "warnings": len(s1_warnings)})
    if s1_errors:
        # 비-AI 게이트: 블루프린트를 다시 생성해 1회 복구 시도 후 재검사
        bp, info, bp_warnings = _build_analysis_blueprint(base, mod, f"mod_converter.py {TOOL_VERSION}")
        with open(bp_path, "w", encoding="utf-8", newline="\n") as f:
            json.dump(bp, f, ensure_ascii=False, indent=2)
        s1_errors, s1_warnings = _validate_blueprint_file(bp_path)
        stage1_checks.append({"check": 2, "errors": len(s1_errors), "warnings": len(s1_warnings)})
    stage1_status = "PASSED" if not s1_errors else "FAILED_NEEDS_MANUAL_REVIEW"
    stage1 = {
        "stage": 1, "name": "정밀 분해/분석", "status": stage1_status, "file": "analysis_blueprint.json",
        "gate": {"checks": len(stage1_checks), "errors": len(s1_errors), "warnings": s1_warnings, "history": stage1_checks},
        "counts": {
            "items": len(bp.get("items") or []), "blocks": len(bp.get("blocks") or []),
            "recipes": len((bp.get("recipes") or {}).get("converted") or []),
            "textures": (bp.get("textures") or {}).get("count", 0),
            "classes": (bp.get("classes") or {}).get("count", 0),
            "lang_entries": sum(len(v) for v in ((bp.get("lang") or {}).get("entries") or {}).values() if isinstance(v, dict)),
        },
        "errors": s1_errors,
    }

    # ---------- AI 사용 가능 여부 + 예산 모드 ----------
    ai_ok = ai_cfg is not None
    provider_eff = (ai_cfg or {}).get("provider")
    base_eff = (ai_cfg or {}).get("base")
    budget_state = _budget_state(requested_budget, provider_eff, base_eff)
    nocap = _ai_no_cap(provider_eff, budget_state.get("effective"), base_eff) if ai_ok else False
    if ai_ok and isinstance(ai_cfg, dict):
        ai_cfg["budget_effective"] = budget_state.get("effective")
        ai_cfg["nocap"] = nocap

    def _profile_limits():
        """현재 예산 프로필 + CLI 오버라이드(--ai-prompt-limit / --ai-max-retries)."""
        p = _budget_profile_for(budget_state)
        try:
            pl_ov = int((ai_cfg or {}).get("prompt_limit", -1))
        except (TypeError, ValueError):
            pl_ov = -1
        p["prompt_chars"] = pl_ov if pl_ov >= 0 else int(p.get("prompt_chars", 0))
        try:
            mr_ov = int((ai_cfg or {}).get("max_retries", -1))
        except (TypeError, ValueError):
            mr_ov = -1
        if mr_ov == 0:
            p["max_retries"] = 0  # 0 = 무제한(동일 오류 3회 연속 안전 정지장치 동반)
        elif mr_ov > 0:
            p["max_retries"] = mr_ov
        if int(p.get("max_retries", 0)) == 0:
            p["integrated_max_repairs"] = 10 ** 6
            p["max_full_rounds"] = 10 ** 6
        p["_uncapped_retries"] = int(p.get("max_retries", 0)) == 0
        return p

    def _stall_breaker_on(prof_now):
        return bool(prof_now.get("_uncapped_retries")) and not bool((ai_cfg or {}).get("no_stall_stop"))

    if not ai_ok:
        budget_reason = "AI 미사용(키/제공자 없음): 예산 모드와 무관하게 비-AI 기본 스캐폴드만 생성"
        ai_skip_note = result.get("error") or (ai_cfg or {}).get("skip_reason") or skip_reason or "AI 제공자/키 없음"
    else:
        budget_reason = budget_state["reason"]
        ai_skip_note = None
    # ---------- Gate 0: 사전 AI 역량/포맷 체크 ----------
    gate0 = {"status": "SKIPPED_NO_KEY", "attempts": 0, "expected": AI_GATE0_SKILL, "response_excerpt": "", "note": ""}
    if ai_ok:
        gate0["status"] = "FAILED_NEEDS_MANUAL_REVIEW"
        gate0["note"] = "아직 점검하지 않음"
        gate_prompt = AI_GATE0_PROMPT
        for attempt in range(1, 3):  # 최초 1회 + 안내 재시도 1회
            gate0["attempts"] = attempt
            calls["gate0"] += 1
            try:
                text, _mu, _att = _ai_call(ai_cfg, "light", gate_prompt, AI_PIPELINE_SYSTEM_PROMPT, calls, routing, "gate0")
            except AiApiError as exc:
                gate0["note"] = _redact_secret(str(exc), api_key)[:300]
                if getattr(exc, "code", None) == "CONTEXT_LIMIT_EXCEEDED":
                    gate0["note"] = "CONTEXT_LIMIT_EXCEEDED: " + gate0["note"]
                    break
                if attempt == 1:
                    gate_prompt = (AI_GATE0_PROMPT + "\n중요: 이전 응답이 실패했습니다. 오직 JSON 객체 {\"ok\": true, \"skill\": \"mod-rebuild-v1\"} 만 출력하세요.")
                    continue
                break
            gate0["response_excerpt"] = _redact_secret(text, api_key)[:200].replace("\n", " ")
            ok = False
            obj = None
            stripped = text.strip()
            if stripped.startswith("{"):
                obj = _try_json(stripped)
            if not isinstance(obj, dict):
                for _l, _m, c in _AI_FENCE_RE.findall(text):
                    cand = _try_json(c.strip())
                    if isinstance(cand, dict):
                        obj = cand
                        break
            if isinstance(obj, dict) and obj.get("ok") is True and obj.get("skill") == AI_GATE0_SKILL:
                ok = True
            if ok:
                gate0["status"] = "PASSED"
                gate0["note"] = f"{attempt}회 만에 유효한 JSON/지시 준수 확인"
                break
            gate0["note"] = "응답이 기대 JSON 스키마와 다릅니다(ok=true, skill=mod-rebuild-v1 필요)"
            if attempt == 1:
                gate_prompt = (AI_GATE0_PROMPT + "\n중요: 이전 응답이 형식과 달랐습니다. 다른 문장 없이 {\"ok\": true, \"skill\": \"mod-rebuild-v1\"} 만 출력하세요.")
        if gate0["status"] != "PASSED":
            gate0["note"] = (gate0.get("note") or "") + " → 1회 안내 재시도 후에도 실패: Stage 2 AI 생성을 중단하고 비-AI 기본 스캐폴드만 유지합니다."
    else:
        gate0["note"] = "AI 키/제공자가 없어 사전 점검을 건너뛰었습니다. 비-AI 기본 스캐폴드만 생성합니다."

    # ---------- Stage 2 + 청크별 통과 게이트 ----------
    chunks_report = []
    blocked_all = []
    all_files_meta = {}
    # 먼저 모든 청크의 비-AI 기본 스캐폴드를 조립(키 없이도 Stage 1~3 기본 산출 보장)
    scaffolds = {ch["id"]: _scaffold_for_chunk(ch["id"], bp, info) for ch in active_specs}
    for ch in active_specs:
        for rel, content in scaffolds[ch["id"]].items():
            if not _chunk_path_ok(ch, rel):
                blocked_all.append({"path": rel, "reason": "청크 허용 접두사 밖"})
                continue
            wp, reason = _write_pipeline_file(files_root, rel, content)
            if wp is None:
                blocked_all.append({"path": rel, "reason": reason})
            else:
                all_files_meta[wp] = {"source": "base_scaffold", "chunk": ch["id"], "status": "passed", "validator": ""}

    for ch in active_specs:
        chunk_rec = {
            "id": ch["id"], "key": ch["key"], "title": ch["title"], "status": "",
            "gate": {"checks": [], "passed": False, "retries": 0}, "files": [], "blocked_paths": [], "error": None,
        }
        chunk_files = [(rel, scaffolds[ch["id"]][rel]) for rel in scaffolds[ch["id"]] if _chunk_path_ok(ch, rel)]
        if not ai_ok:
            chunk_rec["status"] = "SKIPPED_NO_KEY"
            chunk_rec["error"] = ai_skip_note
        elif gate0["status"] != "PASSED":
            chunk_rec["status"] = "SKIPPED_GATE0_FAILED"
            chunk_rec["error"] = "Gate 0 사전 AI 역량/포맷 체크 실패로 Stage 2 AI 생성을 중단했습니다."
        else:
            prof = _profile_limits()
            result["prompt_chars"] = max(result["prompt_chars"], len(_build_chunk_prompt(bp, ch, prof["prompt_chars"])))
            prompt = _build_chunk_prompt(bp, ch, prof["prompt_chars"])
            attempts = 0
            chunk_ai_map = {}
            stall_fp = None
            stall_count = 0
            while True:
                calls["stage2" if attempts == 0 else "repair"] += 1
                call_role = ch["role"] if attempts == 0 else "strong"
                call_step = f"chunk-{ch['id']}.generate" if attempts == 0 else f"chunk-{ch['id']}.repair-{attempts}"
                try:
                    text, _mu, _att = _ai_call(ai_cfg, call_role, prompt, AI_PIPELINE_SYSTEM_PROMPT, calls, routing, call_step)
                except AiApiError as exc:
                    chunk_rec["error"] = _redact_secret(str(exc), api_key)[:400]
                    budget_state["consecutive_passes"] = 0
                    if getattr(exc, "code", None) == "CONTEXT_LIMIT_EXCEEDED":
                        chunk_rec["status"] = "CONTEXT_LIMIT_EXCEEDED"
                    elif attempts == 0:
                        chunk_rec["status"] = "API_ERROR"
                    break
                parsed, perr = _parse_chunk_files(text)
                if parsed is None:
                    check = {"attempt": attempts, "errors": 1, "validator": "json-response", "error": perr}
                    chunk_rec["gate"]["checks"].append(check)
                    if _stall_breaker_on(prof):
                        fp_now = _stall_fingerprint(["json-response", perr])
                        if fp_now == stall_fp:
                            stall_count += 1
                        else:
                            stall_fp, stall_count = fp_now, 1
                        if stall_count >= AI_STALL_IDENTICAL_LIMIT:
                            budget_state["consecutive_passes"] = 0
                            chunk_rec["status"] = "STALLED_IDENTICAL_ERROR"
                            chunk_rec["error"] = (
                                f"동일한 오류가 {AI_STALL_IDENTICAL_LIMIT}회 연속 반복되어 무제한 재시도를 안전하게 중단했습니다"
                                f"(STALLED_IDENTICAL_ERROR): {perr} — 모델/프롬프트를 바꾸거나 수동 검토가 필요합니다."
                            )
                            break
                    if _retry_cap_reached(attempts, prof["max_retries"]):
                        chunk_rec["status"] = "FAILED_NEEDS_MANUAL_REVIEW"
                        chunk_rec["error"] = perr
                        break
                    attempts += 1
                    calls["retries_total"] += 1
                    _adaptive_escalate(budget_state, f"chunk-{ch['id']}", "AI 응답 JSON 파싱 실패")
                    prof = _profile_limits()
                    chunk_rec["gate"]["retries"] += 1
                    prompt = (f"[REPAIR-CHUNK-{ch['id']}] 이전 응답에서 JSON 파일 배열을 찾지 못했습니다.\n"
                              f"[정확한 오류 로그]\n- {perr}\n응답 원문 일부: {str(text)[:300]}\n"
                              "다시 ```json 코드 블록 하나로 {\"summary\":\"...\",\"warnings\":[],\"files\":[{\"path\":\"...\",\"content\":\"...\"}]} 를 반환하세요.")
                    continue
                chunk_rec["ai_summary"] = parsed["notes"].get("summary", "")
                # 파일 경로/안전 검사 + 기록
                written_this = []
                blocked_this = []
                for f in parsed["files"]:
                    rel = f["path"].replace("\\", "/")
                    if not _chunk_path_ok(ch, rel):
                        blocked_this.append({"path": rel[:120], "reason": f"청크 {ch['id']} 허용 접두사({', '.join(ch['prefixes'])}) 밖 — 차단"})
                        continue
                    wp, reason = _write_pipeline_file(files_root, rel, f["content"])
                    if wp is None:
                        blocked_this.append({"path": rel[:120], "reason": reason})
                        continue
                    written_this.append(wp)
                    chunk_ai_map[wp] = f["content"]
                chunk_files = [(p, c) for p, c in chunk_ai_map.items() if os.path.isfile(os.path.join(files_root, *p.split("/")))]
                for p in written_this:
                    all_files_meta[p] = {"source": "ai", "chunk": ch["id"], "status": "passed", "validator": ""}
                # 게이트 검증(1~2회)
                results, total_errs = _run_chunk_gate(ch, files_root, bp, info, chunk_files, max_checks=prof["gate_checks"])
                chunk_rec["gate"]["checks"].append({"attempt": attempts, "errors": total_errs, "validator": results[0]["validator"] if results else "none"})
                failing = [r for r in results if r["errors"]]
                if blocked_this:
                    chunk_rec["blocked_paths"].extend(blocked_this)
                    for b in blocked_this:
                        blocked_all.append(b)
                if not failing and not blocked_this:
                    if attempts == 0:
                        chunk_rec["status"] = "PASSED"
                        result["files_written"] = sorted(set(result["files_written"]) | set(written_this))
                    else:
                        for p in written_this:
                            all_files_meta[p]["status"] = "repaired"
                            all_files_meta[p]["source"] = "ai_repaired"
                        chunk_rec["status"] = "PASSED_AFTER_REPAIR"
                    _adaptive_relax(budget_state, f"chunk-{ch['id']}")
                    break
                # 오류 -> 재수정 요청 (해당 파일 + 정확한 오류 로그만)
                if _stall_breaker_on(prof):
                    fp_now = _stall_fingerprint(
                        [f"cfg_path_out:{b.get('path')}" for b in blocked_this if not failing]
                        + [f"{r['path']}:{e}" for r in failing for e in (r.get("errors") or [])]
                    )
                    if fp_now == stall_fp:
                        stall_count += 1
                    else:
                        stall_fp, stall_count = fp_now, 1
                    if stall_count >= AI_STALL_IDENTICAL_LIMIT:
                        budget_state["consecutive_passes"] = 0
                        chunk_rec["status"] = "STALLED_IDENTICAL_ERROR"
                        chunk_rec["error"] = (
                            f"동일한 검증 오류가 {AI_STALL_IDENTICAL_LIMIT}회 연속 반복되어 무제한 재시도를 안전하게 중단했습니다"
                            "(STALLED_IDENTICAL_ERROR). 다른 모델/프롬프트 또는 수동 검토가 필요합니다."
                        )
                        for r in failing:
                            if r.get("path") in all_files_meta:
                                all_files_meta[r["path"]]["status"] = "manual_check"
                            chunk_rec["files"].append({"path": r["path"], "status": "manual_check", "source": all_files_meta.get(r["path"], {}).get("source", "ai"),
                                                       "validator": r["validator"], "errors": r["errors"][:10]})
                        break
                if _retry_cap_reached(attempts, prof["max_retries"]):
                    budget_state["consecutive_passes"] = 0
                    chunk_rec["status"] = "FAILED_NEEDS_MANUAL_REVIEW"
                    chunk_rec["error"] = f"검증 오류가 재시도 한도(max_retries={prof['max_retries']}) 안에 해결되지 않았습니다."
                    for r in failing:
                        if r.get("path") in all_files_meta:
                            all_files_meta[r["path"]]["status"] = "manual_check"
                        chunk_rec["files"].append({"path": r["path"], "status": "manual_check", "source": all_files_meta.get(r["path"], {}).get("source", "ai"),
                                                   "validator": r["validator"], "errors": r["errors"][:10]})
                    break
                attempts += 1
                calls["retries_total"] += 1
                _adaptive_escalate(budget_state, f"chunk-{ch['id']}", f"검증 오류 {total_errs}건 → 수정/재검사")
                prof = _profile_limits()
                chunk_rec["gate"]["retries"] += 1
                prompt = _build_repair_prompt(ch, None, failing, prof["prompt_chars"])
            chunk_rec["gate"]["passed"] = chunk_rec["status"] in ("PASSED", "PASSED_AFTER_REPAIR")
        # 청크 기본 스캐폴드/최종 파일 검증 요약(비-AI 포함)
        if chunk_rec["status"] in ("SKIPPED_NO_KEY", "SKIPPED_GATE0_FAILED", "API_ERROR"):
            results, total_errs = _run_chunk_gate(ch, files_root, bp, info, chunk_files, max_checks=1)
            chunk_rec["gate"]["checks"].append({"attempt": 0, "errors": total_errs, "validator": results[0]["validator"] if results else "none", "source": "base_scaffold"})
            for r in results:
                chunk_rec["files"].append({"path": r["path"], "status": "passed" if not r["errors"] else "manual_check",
                                           "source": all_files_meta.get(r["path"], {}).get("source", "base_scaffold"),
                                           "validator": r["validator"], "errors": r["errors"][:10]})
                if r["path"] in all_files_meta and r["errors"]:
                    all_files_meta[r["path"]]["status"] = "manual_check"
            chunk_rec["gate"]["passed"] = not any(r["errors"] for r in results)
            if chunk_rec["status"] == "API_ERROR":
                chunk_rec["gate"]["passed"] = chunk_rec["gate"]["passed"] and False
        else:
            # 이미 검증된 결과로 chunk_rec["files"] 채우기
            for r in results if 'results' in dir() else []:
                pass
            # final validation snapshot for records
            final_pairs = []
            for rel in list(scaffolds[ch["id"]].keys()):
                fp = os.path.join(files_root, *rel.split("/"))
                if os.path.isfile(fp):
                    with open(fp, "r", encoding="utf-8", errors="replace") as fh:
                        final_pairs.append((rel, fh.read()))
            final_res, _te = _run_chunk_gate(ch, files_root, bp, info, final_pairs, max_checks=1)
            chunk_rec["files"] = [
                {"path": r["path"], "status": ("passed" if all_files_meta.get(r["path"], {}).get("status") == "passed"
                                                else "repaired" if all_files_meta.get(r["path"], {}).get("status") == "repaired"
                                                else "manual_check" if r["errors"] or all_files_meta.get(r["path"], {}).get("status") == "manual_check"
                                                else "passed"),
                 "source": all_files_meta.get(r["path"], {}).get("source", "ai"),
                 "validator": r["validator"], "errors": r["errors"][:10]}
                for r in final_res
            ]
        chunks_report.append(chunk_rec)

    # ---------- Stage 3: 통합 조립 ----------
    assembled_files = []
    for root, dirs, files in os.walk(files_root):
        dirs.sort()
        files.sort()
        for fn in files:
            rel = os.path.relpath(os.path.join(root, fn), files_root).replace(os.sep, "/")
            assembled_files.append(rel)
    assembled_files.sort()
    directories = sorted({rel.split("/")[0] for rel in assembled_files if "/" in rel})
    stage3 = {
        "stage": 3, "name": "통합 조립", "status": "PASSED", "files_root": "files",
        "directories": directories, "files": assembled_files,
        "blocked_paths": blocked_all,
        "linking": {
            "uuid_linked": any(r in ("rp/rp_manifest.json", "bp/manifest.json") for r in assembled_files),
            "dependency_linked": "bp/manifest.json" in assembled_files,
            "texture_paths": sum(len(v) for v in (info.get("item_atlas") or {}).values() if v) + sum(len(v) for v in (info.get("terrain_atlas") or {}).values() if v),
        },
    }

    # ---------- Stage 4: 통합 2회 연속 교차 검증 + 재수정 루프 ----------
    prof = _profile_limits() if ai_ok else _budget_profile_for(None, "low")
    required_clean = 2
    max_int_repairs = prof["integrated_max_repairs"] if ai_ok else 0
    int_history = []
    int_repairs = 0
    consecutive = 0
    check_no = 0
    int_abort_status = None
    int_stall_fp = None
    int_stall_count = 0
    int_max_checks = 60 if int(prof.get("max_retries", 0)) == 0 else 12
    while check_no < int_max_checks:
        check_no += 1
        errs = _integrated_cross_check(files_root, bp, info)
        detail = [{"path": e["path"], "errors": e["errors"][:6]} for e in errs[:20]]
        int_history.append({"check": check_no, "errors": len(errs), "detail": detail,
                            "note": "통합 교차 검증(구문+UUID+의존성+텍스처+참조)"})
        if not errs:
            consecutive += 1
            int_stall_fp, int_stall_count = None, 0
            if consecutive >= required_clean:
                break
            continue
        consecutive = 0
        int_fp = _stall_fingerprint([f"{e['path']}:{'|'.join(str(x) for x in (e.get('errors') or []))}" for e in errs])
        if _stall_breaker_on(prof):
            if int_fp == int_stall_fp:
                int_stall_count += 1
            else:
                int_stall_fp, int_stall_count = int_fp, 1
            if int_stall_count >= AI_STALL_IDENTICAL_LIMIT:
                int_abort_status = "STALLED_IDENTICAL_ERROR"
                int_history[-1]["note"] += (
                    f" / 동일한 통합 오류 {AI_STALL_IDENTICAL_LIMIT}회 연속 → STALLED_IDENTICAL_ERROR 안전 중단"
                )
                break
        else:
            int_stall_fp, int_stall_count = int_fp, 1
        if not ai_ok or gate0["status"] != "PASSED" or int_repairs >= max_int_repairs:
            break
        int_repairs += 1
        calls["integrated_repair"] += 1
        calls["retries_total"] += 1
        _adaptive_escalate(budget_state, f"integrated-check-{check_no}", f"통합 교차 검증 오류 {len(errs)}건 → 문제 파일 재수정")
        prof = _profile_limits()
        max_int_repairs = prof["integrated_max_repairs"]
        # 문제 파일만 재수정 요청
        failing = []
        for e in errs[:8]:
            p = e["path"]
            fpath = os.path.join(files_root, *p.split("/"))
            content = e.get("content")
            if content is None and os.path.isfile(fpath):
                try:
                    with open(fpath, "r", encoding="utf-8", errors="replace") as fh:
                        content = fh.read()
                except OSError:
                    content = ""
            failing.append({"path": p, "errors": e["errors"], "content": content or ""})
        chunk_for_path = None
        first_path = failing[0]["path"] if failing else ""
        if first_path.startswith("rp/"):
            chunk_for_path = next(c for c in AI_CHUNK_SPECS if c["id"] == "A")
        elif first_path.startswith("geyser_ext/"):
            chunk_for_path = next(c for c in AI_CHUNK_SPECS if c["id"] == "E")
        elif first_path.startswith("geyser/"):
            chunk_for_path = next(c for c in AI_CHUNK_SPECS if c["id"] == "B")
        elif first_path.startswith("bp/"):
            chunk_for_path = next(c for c in AI_CHUNK_SPECS if c["id"] == "C")
        else:
            chunk_for_path = next(c for c in AI_CHUNK_SPECS if c["id"] == "D")
        prompt = (f"[INTEGRATED-REPAIR attempt={int_repairs}] 통합 교차 검증에서 아래 파일들이 실패했습니다. "
                  "오류를 고친 '전체 파일'을 같은 경로로 반환하세요.\n"
                  "응답: ```json 코드 블록 하나 {\"summary\":\"...\",\"warnings\":[],\"files\":[{\"path\":\"...\",\"content\":\"...\"}]}\n"
                  + _build_repair_prompt(chunk_for_path, None, failing, prof["prompt_chars"]))
        try:
            text, _mu, _att = _ai_call(ai_cfg, "strong", prompt, AI_PIPELINE_SYSTEM_PROMPT, calls, routing, f"integrated.repair-{int_repairs}")
        except AiApiError as exc:
            int_history[-1]["note"] += " / 수정 호출 오류: " + _redact_secret(str(exc), api_key)[:160]
            if getattr(exc, "code", None) == "CONTEXT_LIMIT_EXCEEDED":
                int_abort_status = "CONTEXT_LIMIT_EXCEEDED"
                int_history[-1]["note"] += " (CONTEXT_LIMIT_EXCEEDED)"
            break
        parsed, perr = _parse_chunk_files(text)
        if parsed is None:
            int_history[-1]["note"] += " / 수정 응답 파싱 실패: " + str(perr)[:120]
            continue
        for f in parsed["files"]:
            rel = f["path"].replace("\\", "/")
            if not (rel.startswith(("rp/", "geyser/", "bp/", "paper_bridge/", "geyser_ext/"))):
                blocked_all.append({"path": rel[:120], "reason": "통합 수정 응답이 허용 디렉토리 밖 — 차단"})
                continue
            wp, reason = _write_pipeline_file(files_root, rel, f["content"])
            if wp is None:
                blocked_all.append({"path": rel[:120], "reason": reason})
                continue
            all_files_meta.setdefault(wp, {"source": "ai", "chunk": "?", "validator": ""})
            all_files_meta[wp]["source"] = "ai_repaired"
            all_files_meta[wp]["status"] = "repaired"
    if consecutive >= required_clean:
        int_status = "PASSED_2X" if int_repairs == 0 else "PASSED_AFTER_REPAIR_2X"
    elif int_abort_status:
        int_status = int_abort_status
    else:
        int_status = "FAILED_NEEDS_MANUAL_REVIEW"
    # 최종 상태 기준 파일 분류
    final_err_paths = set()
    final_check = _integrated_cross_check(files_root, bp, info)
    for e in final_check:
        final_err_paths.add(e["path"])
    files_passed, files_repaired, files_manual = [], [], []
    for rel in assembled_files:
        meta = all_files_meta.get(rel, {"source": "unknown", "status": "passed"})
        if rel in final_err_paths or meta.get("status") == "manual_check":
            files_manual.append(rel)
        elif meta.get("status") == "repaired" or meta.get("source") == "ai_repaired":
            files_repaired.append(rel)
        else:
            files_passed.append(rel)
    for ch in chunks_report:
        for fe in ch.get("files") or []:
            if fe.get("status") == "manual_check" and fe["path"] not in files_manual:
                files_manual.append(fe["path"])
    result["files_written"] = assembled_files
    result["files_skipped"] = [{"path": b["path"], "reason": b["reason"]} for b in blocked_all]
    stage4 = {
        "stage": 4, "name": "단계별 자동 검증 & 오류 재수정 루프",
        "status": int_status + (" (단계별 게이트 포함)" if any(c["gate"]["passed"] for c in chunks_report) else ""),
        "integrated_cross_check": {
            "required_consecutive_clean": required_clean,
            "consecutive_clean": consecutive,
            "repairs": int_repairs,
            "max_repairs": prof["integrated_max_repairs"] if ai_ok else 0,
            "status": int_status,
            "checks": int_history,
        },
        "chunk_gates": [{"id": c["id"], "status": c["status"], "gate_passed": c["gate"]["passed"],
                         "checks": len(c["gate"]["checks"]), "retries": c["gate"]["retries"]} for c in chunks_report],
    }
    stage5 = {"stage": 5, "name": "최종 종합 리포트", "status": "PASSED",
              "text_report": "파이프라인_검증리포트.txt", "json_report": "pipeline_report.json"}

    # 전체 상태
    any_chunk_ai_ok = any(c["status"] in ("PASSED", "PASSED_AFTER_REPAIR") for c in chunks_report)
    if not ai_ok:
        overall = "error"
        result["error"] = ai_skip_note
    elif gate0["status"] != "PASSED":
        overall = "error"
        result["error"] = "Gate 0 사전 AI 역량/포맷 체크 실패: " + (gate0.get("note") or "")
    elif int_status.startswith("PASSED") and all(c["status"] in ("PASSED", "PASSED_AFTER_REPAIR") for c in chunks_report) and stage1_status == "PASSED":
        overall = "ok"
    elif any_chunk_ai_ok or int_status.startswith("PASSED"):
        overall = "partial"
        failed = [c["id"] for c in chunks_report if c["status"] not in ("PASSED", "PASSED_AFTER_REPAIR")]
        special = [f"{c['id']}={c['status']}" for c in chunks_report
                   if c["status"] in ("STALLED_IDENTICAL_ERROR", "CONTEXT_LIMIT_EXCEEDED")]
        result["error"] = (f"일부 청크/검증이 재시도 한도 내 통과하지 못했습니다(수동 확인 필요): 청크 {','.join(failed) or '-'} / 통합 {int_status}"
                           + (f" [{' '.join(special)}]" if special else ""))
    else:
        overall = "error"
        result["error"] = "모든 AI 청크가 실패했습니다: " + (chunks_report[0].get("error") or "원인 미상")
    result["status"] = overall
    result["blueprint_path"] = f"{draft_rel}/analysis_blueprint.json"
    result["pipeline_report_path"] = f"{draft_rel}/pipeline_report.json"
    result["text_report_path"] = f"{draft_rel}/파이프라인_검증리포트.txt"

    chunk_retries = sum(c["gate"]["retries"] for c in chunks_report)
    full_rounds_used = int(chunk_retries + int_repairs)
    parity = _compute_parity_score(
        bp, info, files_root, assembled_files, files_passed, files_repaired, files_manual,
        stage1_status, gate0, int_status, budget_state, full_rounds_used, active_chunks=active_ids,
    )
    light_cfg = _role_cfg(ai_cfg, "light") if ai_cfg else None
    strong_cfg = _role_cfg(ai_cfg, "strong") if ai_cfg else None
    routing_report = {
        "fallback_single": bool(
            not (ai_cfg or {}).get("light") and not (ai_cfg or {}).get("strong")
        ),
        "light": ({"provider": light_cfg.get("provider"), "model": light_cfg.get("model")} if light_cfg else None),
        "strong": ({"provider": strong_cfg.get("provider"), "model": strong_cfg.get("model")} if strong_cfg else None),
        "role_map": {c["id"]: c["role"] for c in active_specs},
        "calls": routing,
        "output_mode": output_mode_id,
    }
    result["parity_score"] = parity["score"]
    result["verdict"] = parity["verdict"]
    result["parity"] = parity
    result["routing"] = routing_report
    if ai_ok:
        prof = _profile_limits()
    budget_report = {
        "requested": budget_state["requested"],
        "effective": (budget_state["effective"] if ai_ok else "unused(no_ai_key)"),
        "reason": budget_reason, "max_retries": prof["max_retries"], "prompt_chars": prof["prompt_chars"],
        "adaptive_history": budget_state.get("history") or [],
        "label": prof.get("label", ""), "max_full_rounds": parity["max_full_rounds"],
        "full_rounds_used": full_rounds_used,
        "no_cap": bool(nocap),
        "uncapped_retries": bool(int(prof.get("max_retries", 0)) == 0),
        "stall_breaker": bool(int(prof.get("max_retries", 0)) == 0 and not bool((ai_cfg or {}).get("no_stall_stop"))),
        "max_tokens": (_cfg_max_tokens(ai_cfg) if ai_cfg else None),
        "prompt_limit_flag": (ai_cfg or {}).get("prompt_limit", -1),
        "max_retries_flag": (ai_cfg or {}).get("max_retries", -1),
    }
    if budget_state.get("adaptive"):
        budget_report["adaptive_final_level"] = budget_state.get("level")
    report = {
        "schema_version": 1, "prompt_version": AI_PIPELINE_PROMPT_VERSION, "pipeline": "5-stage",
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "tool": f"mod_converter.py {TOOL_VERSION}",
        "jar": mod["jar_file"], "jar_sha256": mod.get("jar_sha256", ""),
        "mod_id": mod.get("mod_id") or mod.get("folder_name"), "mod_name": mod.get("name", ""),
        "provider": (ai_cfg or {}).get("provider"), "model": (ai_cfg or {}).get("model"),
        "ai_available": ai_ok, "pipeline_status": overall,
        "output_mode": {"id": output_mode_id, "label": output_mode_label, "chunks": list(active_ids)},
        "bedrockbundler_guide": BEDROCKBUNDLER_GUIDE,
        "budget": budget_report, "gate0": gate0, "routing": routing_report,
        "parity_score": parity,
        "stages": [stage1, {"stage": 2, "name": "파일/기능별 분리 생성 (Chunk-by-chunk)",
                             "status": ("PASSED" if all(c["status"] in ("PASSED", "PASSED_AFTER_REPAIR") for c in chunks_report)
                                        else "PARTIAL" if any(c["status"] in ("PASSED", "PASSED_AFTER_REPAIR") for c in chunks_report)
                                        else "SKIPPED_NO_KEY" if not ai_ok else "FAILED_NEEDS_MANUAL_REVIEW"),
                             "chunks": chunks_report}, stage3, stage4, stage5],
        "files": {"passed": files_passed, "repaired": files_repaired, "manual_check": files_manual,
                  "blocked": [b["path"] for b in blocked_all]},
        "calls": calls,
        "elapsed_ms": int((datetime.now() - started).total_seconds() * 1000),
        "notices": [
            "이 결과물은 AI/비-AI 스캐폴드가 만든 초안이며 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.",
            "직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요. 라이선스가 불명확한 모드의 코드를 복제·배포하지 마세요.",
            "API 키는 환경변수/실행 중 입력으로만 받으며 리포트/로그/파일에 저장·출력하지 않습니다.",
            "AI 생성 코드는 서버에 넣기 전에 모두 직접 검토하세요(임의 명령 실행/네트워크 접근 여부 확인).",
        ],
    }
    report_path, text_path = _pipeline_write_reports(draft_dir, result, report)
    result["pipeline_summary"] = {
        "gate0": gate0["status"], "budget": budget_report, "integrated": int_status,
        "output_mode": {"id": output_mode_id, "label": output_mode_label, "chunks": list(active_ids)},
        "chunks": {c["id"]: c["status"] for c in chunks_report},
        "passed_files": len(files_passed), "repaired_files": len(files_repaired),
        "manual_check_files": len(files_manual), "blocked": len(blocked_all),
        "calls": calls, "parity_score": parity["score"], "verdict": parity["verdict"],
        "guidance": parity["guidance"], "choices": parity["choices"],
        "routing": routing_report,
    }
    if api_key:
        api_key = ""
    return result


def _resolve_ai_role_cfg(role_label, provider, model, timeout=120, interactive=False):
    """복합 라우팅용 light/strong 역할 설정 해석. 실패 시 (None, 사유) 반환 → 단일 설정으로 폴백."""
    p = (provider or "").strip().lower()
    if not p:
        return None, f"{role_label}: provider 미지정 → 단일 제공자로 폴백"
    if p not in AI_PROVIDERS:
        return None, f"{role_label}: 알 수 없는 AI 제공자 '{p}' → 단일 제공자로 폴백"
    cfg_p = AI_PROVIDERS[p]
    optional = bool(cfg_p.get("optional_key"))
    key = os.environ.get(cfg_p["env_key"], "").strip()
    if not key and interactive and not optional:
        key = _prompt_api_key(p)
    if not key and not optional:
        return None, f"{role_label}: {p} API 키 없음(환경변수 {cfg_p['env_key']}) → 단일 제공자로 폴백"
    explicit_model = (model or os.environ.get(cfg_p["env_model"], "")).strip()
    base_url = os.environ.get(cfg_p["env_base"], "").strip() or cfg_p["default_base"]
    base_url, problem = _check_ai_base_url(base_url, p, cfg_p["env_base"])
    if problem:
        return None, f"{role_label}: {problem} → 단일 제공자로 폴백"
    if p in ("ollama", "lmstudio"):
        local = _resolve_local_model(base_url, timeout, interactive, explicit_model, default_model=cfg_p["default_model"])
        m = local["model"]
    else:
        m = explicit_model or cfg_p["default_model"]
    return {"provider": p, "api_key": key, "model": m, "base": base_url, "timeout": timeout}, None


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------
def main(base_dir=None, sync_geyser=False, interactive=False, ai_rebuild=False,
         ai_provider=None, ai_model=None, ai_api_key=None, ai_timeout=None,
         ai_pipeline=True, ai_budget="auto", ai_light_provider=None, ai_light_model=None,
         ai_strong_provider=None, ai_strong_model=None, ai_output_mode="full",
         ai_prompt_limit=-1, ai_max_retries=-1, ai_max_tokens=-1, no_stall_stop=False):
    base = base_dir or BASE_DIR
    p = _paths(base)
    try:
        os.makedirs(p["java_mods"], exist_ok=True)
        os.makedirs(p["out"], exist_ok=True)
    except OSError as exc:
        fname, _ = _save_error_report(base, "dir", f"폴더 생성 실패: {exc}", traceback.format_exc())
        print(f"[치명적 오류] 작업 폴더를 만들지 못했습니다: {exc} (리포트: {fname})")
        return "failed"

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = _report_header_lines(now_str)

    jar_files = []
    try:
        entries = sorted(os.scandir(p["java_mods"]), key=lambda e: e.name)
        for entry in entries:
            name = entry.name
            if name == ".keep":
                continue
            try:
                is_file = entry.is_file()
            except OSError:
                continue
            full = entry.path
            if is_file and name.lower().endswith(".jar"):
                jar_files.append(full)
            elif is_file and not name.startswith("."):
                lines.append(f"[건너뜀] {name} : .jar 파일만 분석합니다.")
    except OSError as exc:
        lines.append(f"[오류] java_mods 폴더를 읽지 못했습니다: {type(exc).__name__}: {exc}")

    mods = []
    failures = []
    used_names = set()
    for jar in jar_files:
        try:
            info = analyze_mod(jar, p["out"], used_names, base)
            mods.append(info)
        except (
            zipfile.BadZipFile,
            ModArchiveError,
            OSError,
            ValueError,
            KeyError,
            RuntimeError,
            UnicodeError,
        ) as exc:
            msg = f"[분석 실패] {os.path.basename(jar)} : {type(exc).__name__}: {exc}"
            lines.append(msg)
            fname, diag = _save_error_report(
                base, "jar_fail", f"{os.path.basename(jar)} 분석 실패: {exc}",
                tb_text=traceback.format_exc(), extra_lines=[f"원본 파일: {jar}"],
            )
            hint = ""
            if diag and error_advisor is not None:
                hint = f" / 자동 진단: {diag.get('title', '')}"
            failures.append({"jar_file": os.path.basename(jar), "error": f"{type(exc).__name__}: {exc}", "report": fname, "diagnosis_hint": hint})
            lines.append(f"    -> logs/error_reports/{fname or '(저장 실패)'}{hint}")

    if not jar_files:
        lines.append(f"java_mods 폴더({JAVA_MODS_DIRNAME}/)에 분석할 .jar 모드가 없습니다.")
        lines.append("PC용 모드(.jar) 파일을 java_mods 폴더에 넣고 다시 실행하세요.")
        lines.append("")

    if jar_files and not mods and not failures:
        lines.append("분석된 모드가 없습니다.")

    # ---- 선택 기능: AI API 기반 재구현 초안 (--ai-rebuild, 기본 비활성) ----
    ai_requested = bool(ai_rebuild)
    ai_provider_used = None
    ai_model_used = None
    ai_notice = None
    ai_results = []
    ai_ok = 0
    ai_partial = 0
    ai_failed = 0
    ai_model_source = None
    ai_local_info = None
    if ai_requested and mods:
        provider = (ai_provider or "").strip().lower() or _detect_provider_from_env() or _find_ollama_env()
        pipeline_enabled = bool(ai_pipeline)
        ai_cfg = None
        no_key_reason = None
        if not provider:
            no_key_reason = (
                "AI 제공자/API 키를 찾지 못했습니다. 환경변수 GEMINI_API_KEY, DEEPSEEK_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY 중 "
                "하나를 설정하거나 대화형 실행에서 키를 입력하세요. 로컬 LLM은 --ai-provider ollama 또는 lmstudio 로 선택할 수 있습니다(키 불필요)."
            )
        elif provider not in AI_PROVIDERS:
            no_key_reason = f"알 수 없는 AI 제공자 '{provider}'. 지원: gemini, deepseek, openai, claude, ollama, lmstudio"
        else:
            cfg_p = AI_PROVIDERS[provider]
            optional_key = bool(cfg_p.get("optional_key"))
            api_key = (ai_api_key or os.environ.get(cfg_p["env_key"], "")).strip()
            if not api_key and interactive and not optional_key:
                api_key = _prompt_api_key(provider)
            if not api_key and not optional_key:
                no_key_reason = (
                    f"{provider} API 키가 없습니다. 환경변수 {cfg_p['env_key']} 를 설정하거나 대화형 실행에서 키를 입력하세요."
                )
            else:
                explicit_model = (ai_model or os.environ.get(cfg_p["env_model"], "")).strip()
                base_url = os.environ.get(cfg_p["env_base"], "").strip() or cfg_p["default_base"]
                base_url, base_url_problem = _check_ai_base_url(base_url, provider, cfg_p["env_base"])
                if base_url_problem:
                    no_key_reason = base_url_problem
                else:
                    # 로컬 LLM + unlimited(auto 가 선택) → 진짜 no-cap 모드.
                    #  · 출력 토큰 상한 생략 / 프롬프트 미절단 / 타임아웃 기본 1800초.
                    eff_budget, _eff_reason = _resolve_budget_mode(ai_budget or "auto", provider, base_url)
                    nocap = _ai_no_cap(provider, eff_budget, base_url)
                    timeout_val = _resolve_ai_timeout(ai_timeout, nocap)
                    try:
                        pl_flag = int(ai_prompt_limit)
                    except (TypeError, ValueError):
                        pl_flag = -1
                    try:
                        mr_flag = int(ai_max_retries)
                    except (TypeError, ValueError):
                        mr_flag = -1
                    try:
                        mt_flag = int(ai_max_tokens)
                    except (TypeError, ValueError):
                        mt_flag = -1
                    if provider in ("ollama", "lmstudio"):
                        local = _resolve_local_model(base_url, timeout_val, interactive, explicit_model,
                                                     default_model=cfg_p["default_model"])
                        model = local["model"]
                        ai_model_source = local["source"]
                        ai_local_info = {
                            "running": local["running"],
                            "installed": local["installed"],
                            "candidates_count": len(local["candidates"]),
                            "errors": local["errors"][:5],
                        }
                        print(f"[AI] 사용할 로컬 LLM 모델: {model} (선택 근거: {ai_model_source})")
                    else:
                        model = explicit_model or cfg_p["default_model"]
                        ai_model_source = "직접 지정(--ai-model/환경변수)" if explicit_model else "제공자 기본 모델"
                    ai_cfg = {"provider": provider, "api_key": api_key, "model": model, "base": base_url,
                              "timeout": timeout_val, "pipeline": pipeline_enabled, "budget": (ai_budget or "auto"),
                              "output_mode": (ai_output_mode or "full"),
                              "budget_effective": eff_budget, "nocap": nocap,
                              "prompt_limit": pl_flag, "max_retries": mr_flag, "max_tokens": mt_flag,
                              "no_stall_stop": bool(no_stall_stop)}
                    if nocap:
                        print(f"[AI] 로컬 LLM no-cap 모드: 출력 토큰 상한 생략 · 프롬프트 무제한 · 타임아웃 기본 {timeout_val}초 "
                              "(실제 한계는 모델 컨텍스트 창/VRAM)")
                    # 복합 라우팅: light(가벼운 단계) / strong(어려운 단계). 미지정 시 위 단일 설정으로 폴백합니다.
                    def _role_policy(rcfg):
                        r_eff, _r_reason = _resolve_budget_mode(ai_budget or "auto", rcfg["provider"], rcfg.get("base"))
                        rcfg.update({"budget_effective": r_eff,
                                     "nocap": _ai_no_cap(rcfg["provider"], r_eff, rcfg.get("base")),
                                     "prompt_limit": pl_flag, "max_retries": mr_flag,
                                     "max_tokens": mt_flag, "no_stall_stop": bool(no_stall_stop)})
                        return rcfg
                    if ai_light_provider or ai_light_model:
                        lcfg, lnote = _resolve_ai_role_cfg(
                            "light", ai_light_provider or provider,
                            ai_light_model if ai_light_model else (model if not ai_light_provider else ""),
                            timeout=timeout_val, interactive=interactive)
                        if lcfg is not None:
                            ai_cfg["light"] = _role_policy(lcfg)
                            print(f"[AI] light 모델: {lcfg['provider']} / {lcfg['model']}")
                        else:
                            print("[AI] " + lnote)
                    if ai_strong_provider or ai_strong_model:
                        scfg, snote = _resolve_ai_role_cfg(
                            "strong", ai_strong_provider or provider,
                            ai_strong_model if ai_strong_model else (model if not ai_strong_provider else ""),
                            timeout=timeout_val, interactive=interactive)
                        if scfg is not None:
                            ai_cfg["strong"] = _role_policy(scfg)
                            print(f"[AI] strong 모델: {scfg['provider']} / {scfg['model']}")
                        else:
                            print("[AI] " + snote)
                    ai_provider_used = provider
                    ai_model_used = model
        if ai_cfg is None and pipeline_enabled:
            ai_notice = no_key_reason + (
                " (기존 자산 추출 결과는 보존되고, 5단계 파이프라인의 Stage 1 설계도 + 비-AI 기본 스캐폴드만 생성됩니다)"
            )
        elif ai_cfg is None:
            ai_notice = no_key_reason + " (기존 자산 추출 결과는 그대로 보존됩니다)"
        for m in mods:
            if ai_cfg is not None:
                ai_res = _run_ai_for_mod(base, m, ai_cfg)
                ai_res["model_source"] = ai_model_source
            elif pipeline_enabled:
                ai_res = _run_pipeline_for_mod(base, m, None, skip_reason=no_key_reason, requested_budget_override=ai_budget,
                                               requested_output_mode=ai_output_mode)
                ai_res["model_source"] = None
            else:
                continue
            m["ai_rebuild"] = ai_res
            st = ai_res.get("status")
            if st == "ok":
                ai_ok += 1
            elif st == "partial":
                ai_partial += 1
            else:
                ai_failed += 1
            ai_results.append({
                "mod_id": m["mod_id"],
                "folder_name": m["folder_name"],
                "status": st,
                "mode": ai_res.get("mode"),
                "provider": ai_res.get("provider"),
                "model": ai_res.get("model"),
                "files_written": ai_res.get("files_written", []),
                "files_skipped": [s.get("path") for s in ai_res.get("files_skipped", [])],
                "error": ai_res.get("error"),
                "parity_score": ai_res.get("parity_score"),
                "verdict": ai_res.get("verdict"),
                "pipeline_summary": ai_res.get("pipeline_summary"),
            })
        api_key = ""
    for m in mods:
        m.setdefault("ai_rebuild", None)

    for idx, mod in enumerate(mods, 1):
        try:
            with open(os.path.join(p["out"], mod["folder_name"], "report.txt"), "w", encoding="utf-8") as f:
                f.write("\n".join(_mod_report_lines(mod, idx)) + "\n")
        except OSError as exc:
            lines.append(f"[경고] {mod['jar_file']} 모드별 report.txt 저장 실패: {type(exc).__name__}: {exc}")
        lines.extend(_mod_report_lines(mod, idx))

    if ai_requested:
        lines.append("-" * 64)
        lines.append("[AI 재구현 초안 요약]")
        lines.append("· --ai-rebuild 는 선택 실행에서만 동작합니다(기본 실행은 외부로 아무것도 보내지 않음).")
        if ai_notice:
            lines.append("· [건너뜀] " + ai_notice)
        else:
            lines.append(f"· 제공자/모델: {ai_provider_used} / {ai_model_used}")
            if ai_model_source:
                lines.append(f"· 모델 선택 근거: {ai_model_source}")
            if ai_local_info is not None:
                lines.append(
                    "· 로컬 LLM 모델 감지: 실행 중 "
                    + (", ".join(ai_local_info.get("running") or []) or "없음")
                    + " / 설치됨 "
                    + (", ".join(ai_local_info.get("installed") or [])[:300] or "없음")
                )
            lines.append("· API 키 없음(로컬 LLM)" if ai_provider_used in ("ollama", "lmstudio") else "· API 키는 리포트/로그/파일에 저장되지 않습니다.")
            lines.append(f"· 결과: 생성 완료 {ai_ok}개, 부분(수동 확인 필요) {ai_partial}개, 실패 {ai_failed}개")
            for m in mods:
                ar = m.get("ai_rebuild")
                if isinstance(ar, dict) and ar.get("mode") == "pipeline":
                    ps = ar.get("pipeline_summary") or {}
                    budx = ps.get("budget") or {}
                    omv = ps.get("output_mode") or {}
                    lines.append(f"· [{m['folder_name']}] 5단계 파이프라인: Gate0={ps.get('gate0')} / 통합={ps.get('integrated')} / 청크={ps.get('chunks')}")
                    lines.append(f"    - 출력 모드: {omv.get('label')} ({omv.get('id')})")
                    lines.append(f"    - 예산 모드: {budx.get('requested')} → {budx.get('effective')} ({budx.get('reason')})")
                    if budx.get("no_cap"):
                        lines.append("    - 로컬 LLM no-cap: 출력 토큰 상한 생략(OpenAI 호환 max_tokens 미전송 / Ollama 네이티브 options.num_predict=-1) · 프롬프트 미절단 — 실제 한계는 모델 컨텍스트 창/VRAM")
                    else:
                        _mtx = budx.get("max_tokens")
                        _pcx = budx.get("prompt_chars")
                        lines.append("    - 출력 토큰 상한: " + ("상한 생략(명시 0)" if _mtx is None else str(_mtx))
                                     + " / 프롬프트 한도: " + ("무제한" if not _pcx else f"{_pcx}자"))
                    if budx.get("uncapped_retries"):
                        lines.append("    - 재시도: 무제한(--ai-max-retries 0)"
                                     + (" · 동일 오류 3회 연속 → STALLED_IDENTICAL_ERROR 안전 중단"
                                        if budx.get("stall_breaker") else " · 안전 정지장치 꺼짐(--no-stall-stop)"))
                    lines.append(f"    - parity_score: {ps.get('parity_score')}% → 판정 {ps.get('verdict')}")
                    if ps.get("guidance"):
                        lines.append(f"    - 안내: {ps.get('guidance')}")
                    if ps.get("choices"):
                        lines.append("    - 선택 안내: [" + " / ".join(ps["choices"]) + "]")
            lines.append("· AI 생성 초안은 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다. 서버에 넣기 전 직접 검토·컴파일·테스트하세요.")
        lines.append("· API 키는 리포트/로그/파일에 저장되지 않습니다.")
        lines.append("")

    # Geyser 실행
    config_info = inspect_geyser_config(p["geyser_config"])
    sync_report = sync_rp_drafts_to_geyser(p["out"], p["geyser_packs"]) if sync_geyser else None
    glines = ["-" * 64, "[Geyser packs 연동 안내]"]
    glines.append(f"Geyser 플러그인 폴더: {GEYSER_REL_DIR.replace(os.sep, '/')}")
    glines.append(f"packs 폴더(공식 경로: plugins/Geyser-<platform>/packs/): {os.path.relpath(p['geyser_packs'], base).replace(os.sep, '/')}")
    if sync_report is not None:
        if sync_report["created_dir"]:
            glines.append("· packs 폴더가 없어 새로 만들었습니다.")
        for n in sync_report["copied"]:
            glines.append(f"· [복사 완료] {n} (리소스팩 초안만 복사)")
        for f in sync_report["failed"]:
            glines.append(f"· [복사 실패] {f}")
        if not sync_report["copied"] and not sync_report["failed"]:
            glines.append("· 복사할 *_RP_draft.mcpack 이 없습니다.")
        if sync_report["excluded_bp"]:
            glines.append(
                "· [복사 제외] Behavior Pack 초안은 서버(Geyser packs)용이 아니므로 복사하지 않았습니다: "
                + ", ".join(sync_report["excluded_bp"])
            )
        glines.append("· 서버를 재시작(또는 Geyser 리로드)하면 Bedrock 접속 클라이언트로 이 초안 팩이 전송됩니다.")
        glines.append("· Geyser 매핑 초안(geyser_custom_mappings_draft.json)은 자동 복사하지 않습니다. 내용을 검토한 뒤")
        glines.append(f"  {os.path.relpath(p['geyser_mappings'], base).replace(os.sep, '/')} 폴더에 직접 넣으세요. (검토 없이 넣으면 Geyser 로드 오류 가능)")
    else:
        glines.append("· --sync-geyser 옵션(또는 실행 시 y 입력)을 쓰면 생성된 *_RP_draft.mcpack 만 packs 폴더로 복사합니다.")
        glines.append("· Behavior Pack 초안(*_BP_draft.mcpack)은 서버용이 아니므로 --sync-geyser 에서도 복사하지 않습니다.")
    glines.append("[Geyser config.yml 점검 (자동 수정하지 않음)]")
    glines.append(f"config 경로: {os.path.relpath(p['geyser_config'], base).replace(os.sep, '/')}")
    glines.extend(config_info["lines"])
    glines.append("")
    glines.append("공식 문서 출처:")
    glines.append("· Geyser Custom Items(v2 매핑): https://geysermc.org/wiki/geyser/custom-items/")
    glines.append("· Geyser Custom Content(custom_mappings, gameplay.enable-custom-content): https://geysermc.org/wiki/geyser/custom-content/")
    glines.append("· Geyser Resource Packs(packs 폴더): https://geysermc.org/wiki/geyser/packs/")
    lines.extend(glines)

    lines.append("=" * 64)
    lines.append("[요약]")
    grade_counts = {}
    for m in mods:
        grade_counts[m["grade"]] = grade_counts.get(m["grade"], 0) + 1
    lines.append(f"· 분석한 모드 {len(mods)}개, 분석 실패 {len(failures)}개")
    for g in (GRADE_ASSET, GRADE_MIXED, GRADE_CODE):
        if g in grade_counts:
            lines.append(f"  - {g}: {grade_counts[g]}개")
    if sync_report is not None:
        lines.append(f"· Geyser packs 복사 {len(sync_report['copied'])}건, 복사 실패 {len(sync_report['failed'])}건, BP 복사 제외 {len(sync_report['excluded_bp'])}건")
    if ai_requested:
        if ai_notice:
            lines.append("· AI 재구현 초안: AI 호출 없음(키/제공자 없음 또는 오류 안내 확인) — 비-AI 기본 스캐폴드만 생성"
                         if any(m.get("ai_rebuild") for m in mods) else "· AI 재구현 초안: 건너뜀(제공자/키 없음 또는 오류 안내 확인)")
        else:
            lines.append(f"· AI 재구현 초안: 제공자 {ai_provider_used}, 생성 완료 {ai_ok}개, 부분 {ai_partial}개, 실패 {ai_failed}개")
    lines.append("· 다시 강조: 추출된 것은 '초안'이며, 코드 로직은 변환되지 않았습니다. 인게임 동작은 미검증입니다.")
    lines.append("")

    report_text = "\n".join(lines) + "\n"
    try:
        with open(p["report_txt"], "w", encoding="utf-8") as f:
            f.write(report_text)
    except OSError as exc:
        print(f"[경고] 리포트 저장 실패: {type(exc).__name__}: {exc}", file=sys.stderr)

    json_report = {
        "tool": "mod_converter.py",
        "version": TOOL_VERSION,
        "generated_at": now_str,
        "limitations": [
            "Java 모드(.jar)의 *.class/Mixin 코드는 Bedrock으로 자동 재빌드할 수 없음",
            "추출물은 텍스처/언어/사운드/모델 매핑/단순 레시피의 초안이며 인게임 동작 미검증",
            "PaperMC는 plugins/ 전용이며 mods/ 폴더의 모드 jar를 로드하지 않음",
        ],
        "summary": {
            "total_mods": len(mods),
            "failed_mods": len(failures),
            "grades": grade_counts,
            "rp_mcpack_written": sum(1 for m in mods if m["outputs"]["rp_mcpack"]),
            "bp_mcpack_written": sum(1 for m in mods if m["outputs"]["bp_mcpack"]),
        },
        "mods": mods,
        "failures": failures,
        "ai_rebuild": {
            "requested": ai_requested,
            "provider": ai_provider_used,
            "model": ai_model_used,
            "model_source": ai_model_source,
            "local_model_discovery": ai_local_info,
            "notice": ai_notice,
            "ok": ai_ok,
            "partial": ai_partial,
            "failed": ai_failed,
            "pipeline": bool(ai_pipeline),
            "budget_requested": (ai_budget or "auto"),
            "output_mode": (ai_output_mode or "full"),
            "results": ai_results,
            "note": "AI 생성 초안은 컴파일·동작·원본 모드 100% 동일성을 보장하지 않음. API 키는 저장하지 않음.",
        },
        "geyser": {
            "sync_requested": bool(sync_geyser),
            "sync": sync_report,
            "config_path": os.path.relpath(p["geyser_config"], base).replace(os.sep, "/"),
            "config_values": config_info["values"],
            "config_lines": config_info["lines"],
            "packs_dir": os.path.relpath(p["geyser_packs"], base).replace(os.sep, "/"),
        },
        "references": [
            "https://geysermc.org/wiki/geyser/custom-items/",
            "https://geysermc.org/wiki/geyser/custom-content/",
            "https://geysermc.org/wiki/geyser/packs/",
            "https://github.com/GeyserMC/Geyser/blob/master/core/src/main/java/org/geysermc/geyser/configuration/GeyserConfig.java",
        ],
    }
    try:
        with open(p["report_json"], "w", encoding="utf-8") as f:
            json.dump(json_report, f, ensure_ascii=False, indent=2)
    except OSError as exc:
        print(f"[경고] JSON 리포트 저장 실패: {type(exc).__name__}: {exc}", file=sys.stderr)

    _write_log(base, lines)
    print(report_text)

    summary = f"PC 모드 분석 {len(mods)}개(실패 {len(failures)}개)"
    if ai_requested:
        if ai_notice:
            summary += ", AI 초안 건너뜀(키/제공자 없음)"
        else:
            summary += f", AI 초안 {ai_ok}개 생성/실패 {ai_failed}개"
    if sync_report is not None:
        summary += f", Geyser packs 복사 {len(sync_report['copied'])}건"
        if sync_report["excluded_bp"]:
            summary += f", BP 복사 제외 {len(sync_report['excluded_bp'])}건"
    if interactive and not sync_geyser and mods:
        print("[안내] --sync-geyser 옵션(또는 y 입력)을 쓰면 *_RP_draft.mcpack 만 Geyser packs 폴더로 자동 복사됩니다.")
    # verdict UNCONVERTIBLE_STOP: 비대화형은 안내 출력만, 대화형은 선택 안내 표시(자동 재실행은 하지 않음)
    stop_mods = [m for m in mods if (m.get("ai_rebuild") or {}).get("verdict") == "UNCONVERTIBLE_STOP"]
    for m in stop_mods:
        ps = (m.get("ai_rebuild") or {}).get("pipeline_summary") or {}
        print(f"[판정] {m['folder_name']}: UNCONVERTIBLE_STOP — 도저히 자동 변환이 어려운 모드입니다. (parity_score {ps.get('parity_score')}%)")
        print("  선택 안내: [다시 시도 / 수동 전환 / 포기]")
        print("  · 다시 시도: 예산 모드를 high/unlimited 로 올리거나 --ai-strong-provider/--ai-strong-model 로 더 강한 모델을 지정해 재실행")
        print("  · 수동 전환: 파이프라인_검증리포트.txt 의 '수동 확인 필요 파일'을 직접 구현")
        print("  · 포기: 자동 변환을 중단하고 기존 자산 추출 결과만 사용")
        if interactive:
            try:
                ans = input("선택 [1] 다시 시도 [2] 수동 전환 [3] 포기 (Enter=나중에): ").strip()
            except (EOFError, KeyboardInterrupt, OSError):
                ans = ""
            if ans in ("1", "다시 시도"):
                print("[안내] 예산/모델을 올려 같은 명령을 다시 실행해 주세요. (이번 실행은 결과를 보존했습니다)")
            elif ans in ("2", "수동 전환"):
                print("[안내] 파이프라인_검증리포트.txt 를 열어 수동 확인 필요 파일 목록을 확인하세요.")
            elif ans in ("3", "포기"):
                print("[안내] 자동 변환을 중단했습니다. 기존 자산 추출 결과는 그대로 남아 있습니다.")
    print(f"[요약] {summary}")
    return summary


# ===========================================================================
# StagedModPipeline v2 — 초고속 사전 판별(precheck) + 5단계 청크 파이프라인
#  1) scan(사전 판별 포함)  2) classify  3) chunk  4) process(체크포인트/이어하기)
#  5) merge_verify
# 기존 analyze_mod()/main()/CLI(_cli) 동작은 그대로 두고, --staged 옵션으로만 실행됩니다.
# ===========================================================================
import math
import time

STAGED_PIPELINE_VERSION = "v2.0"
STAGED_CHUNK_MAX_BYTES_DEFAULT = 48 * 1024
STAGED_CHUNK_MAX_FILES_DEFAULT = 40
STAGED_HEAVY_FILE_THRESHOLD = 150
STAGED_HEAVY_SIZE_THRESHOLD = 8 * 1024 * 1024
STAGED_HEAVY_CLASS_THRESHOLD = 120
STAGED_MAX_TOTAL_UNCOMPRESSED = 512 * 1024 * 1024
STAGED_MAX_TOTAL_RATIO = 150.0
STAGED_MAX_EMBED_FILE_BYTES = 512 * 1024
STAGED_MAX_CLASS_REF_FILES = 400
STAGED_MAX_CLASS_REF_BYTES = 8 * 1024 * 1024
STAGED_STALL_LIMIT = 5
STAGED_AI_MAX_SPLIT_DEPTH = 3
STAGED_MIN_CONVERTIBLE_FOR_PARTIAL = 3
STAGED_EST_SECONDS_PER_AI_CALL = 3
STAGED_COPY_BUDGET_BYTES = 128 * 1024 * 1024
STAGED_AI_PROMPT_MAX_CHARS = 24000

STAGED_3D_EXTS = (".obj", ".mtl", ".gltf", ".glb", ".bbmodel")
STAGED_NATIVE_EXTS = (".dll", ".so", ".dylib", ".jnilib")
STAGED_SHADER_EXTS = (".fsh", ".vsh", ".glsl", ".vert", ".frag")
STAGED_CHUNKABLE_KINDS = ("lang", "model", "texture", "sound", "recipe", "data_json", "asset_json")
STAGED_JSON_KINDS = ("lang", "model", "recipe", "data_json", "asset_json")
STAGED_META_NAMES = ("fabric.mod.json", "quilt.mod.json", "pack.mcmeta", "META-INF/mods.toml",
                     "META-INF/neoforge.mods.toml", "META-INF/MANIFEST.MF")
STAGED_VERDICT_KO = {
    "SUPPORTED": "완전 자동 변환 가능",
    "PARTIAL_BEST_EFFORT": "부분 최대 변환(불가 항목 분리)",
    "UNSUPPORTED_SKIP": "즉시 건너뜀(자동 변환 불가)",
    "ERROR": "분석 오류",
}


class StagedPipelineError(ValueError):
    """StagedModPipeline 설정/상태 오류."""


def _staged_now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _staged_write_json(path, obj):
    parent = os.path.dirname(os.path.abspath(path))
    if parent and not os.path.isdir(parent):
        os.makedirs(parent, exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def _staged_json_len(obj):
    return len(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _staged_token_in_path(low_path, token):
    t = token.lower()
    return re.search(r"(?:^|[/._-])" + re.escape(t) + r"(?:[/._-]|$)", low_path) is not None


def _staged_3d_label(low):
    if low.endswith(".geo.json"):
        return "GeckoLib 3D 모델(.geo.json)"
    if low.endswith(".animation.json"):
        return "GeckoLib 애니메이션(.animation.json)"
    if low.endswith(".bbmodel"):
        return "Blockbench 모델(.bbmodel)"
    if low.endswith(".obj"):
        return "OBJ 3D 모델(.obj)"
    if low.endswith(".mtl"):
        return "MTL 재질(.mtl)"
    if low.endswith(".gltf") or low.endswith(".glb"):
        return "glTF 3D 모델(.gltf/.glb)"
    if not low.endswith(".class"):
        if _staged_token_in_path(low, "geckolib"):
            return "GeckoLib 참조"
        if _staged_token_in_path(low, "blockbench"):
            return "Blockbench 참조"
        if "entity_model" in low:
            return "엔티티 모델(entity_model) 참조"
    return None


def _staged_shader_label(low):
    if low.endswith(".fsh"):
        return "GLSL 프래그먼트 셰이더(.fsh)"
    if low.endswith(".vsh"):
        return "GLSL 버텍스 셰이더(.vsh)"
    if low.endswith(".glsl"):
        return "GLSL 셰이더(.glsl)"
    if low.endswith(".vert"):
        return "GLSL 버텍스 셰이더(.vert)"
    if low.endswith(".frag"):
        return "GLSL 프래그먼트 셰이더(.frag)"
    if "/shaders/" in low or low.startswith("shaders/") or "/core_shaders" in low:
        return "shaders 폴더"
    for tok in ("iris", "sodium", "embeddium", "optifine"):
        if not low.endswith(".class") and _staged_token_in_path(low, tok):
            return f"{tok} 참조"
    return None


def staged_file_kind(name):
    """jar 엔트리 1개의 분류(리소스/에셋/데이터/코드/셰이더/3D/네이티브)."""
    low = name.lower().replace("\\", "/")
    if low.endswith(".class"):
        return "java_class"
    if low in STAGED_META_NAMES or low.startswith("meta-inf/"):
        return "metadata"
    if not low.endswith(".class") and (_staged_token_in_path(low, "geckolib") or _staged_token_in_path(low, "blockbench")):
        if low.endswith((".json", ".bbmodel", ".png")):
            return "model_3d"
    if low.endswith(STAGED_NATIVE_EXTS):
        return "native"
    if low.endswith(STAGED_SHADER_EXTS) or "/shaders/" in low or low.startswith("shaders/") or "/core_shaders" in low:
        return "shader"
    if low.endswith(".geo.json") or low.endswith(".animation.json") or low.endswith(STAGED_3D_EXTS):
        return "model_3d"
    if low.endswith(".json") and "entity_model" in low:
        return "model_3d"
    if re.match(r"^assets/[^/]+/lang/[^/]+\.json$", low):
        return "lang"
    if re.match(r"^assets/[^/]+/models/.+\.json$", low) or re.match(r"^assets/[^/]+/blockstates/.+\.json$", low):
        return "model"
    if re.match(r"^assets/[^/]+/textures/.+", low) and low.endswith(TEXTURE_EXTS):
        return "texture"
    if re.match(r"^assets/[^/]+/sounds/.+", low) and low.endswith(SOUND_EXTS):
        return "sound"
    if re.match(r"^assets/.+\.json$", low):
        return "asset_json"
    if re.match(r"^data/[^/]+/recipes?/[^/]+\.json$", low):
        return "recipe"
    if re.match(r"^data/.+\.json$", low):
        return "data_json"
    if low.endswith(".json"):
        return "json_other"
    return "other"


def _staged_find_mixin_client(zf, infos, names):
    """mixins*.json 설정에서 client 섹션 클래스 수를 센다."""
    client_classes = 0
    samples = []
    for name in names:
        base = name.rsplit("/", 1)[-1].lower()
        if not base.endswith(".json") or "mixin" not in base:
            continue
        data, err = _read_json_ex(zf, infos, name)
        if err or not isinstance(data, dict):
            continue
        cli = data.get("client")
        if isinstance(cli, list):
            for item in cli:
                if isinstance(item, str):
                    client_classes += 1
                    if len(samples) < 5:
                        samples.append(item)
                elif isinstance(item, dict) and item.get("name"):
                    client_classes += len(item.get("name") or [])
                    if len(samples) < 5:
                        samples.append(str(item.get("name"))[:80])
    return client_classes, samples


def _staged_precheck_scan(zf, infos, names, meta):
    """전체 압축 해제 없이 엔트리 목록/메타데이터/소량의 mixin·class 단서만으로 초고속 사전 판별."""
    findings = {
        "models_3d": {"count": 0, "labels": {}, "samples": []},
        "shader": {"count": 0, "labels": {}, "samples": []},
        "native": {"count": 0, "labels": {}, "samples": []},
        "client_gui_mixin": {"client_mixin_classes": 0, "gui_ref_files": 0, "shader_ref_files": 0,
                              "samples": [], "suspected": False},
    }
    kind_counts = {}
    for name in names:
        low = name.lower().replace("\\", "/")
        kind = staged_file_kind(name)
        kind_counts[kind] = kind_counts.get(kind, 0) + 1
        label3d = _staged_3d_label(low)
        if label3d:
            f = findings["models_3d"]
            f["count"] += 1
            f["labels"][label3d] = f["labels"].get(label3d, 0) + 1
            if len(f["samples"]) < 5:
                f["samples"].append(name)
        slabel = _staged_shader_label(low)
        if slabel:
            f = findings["shader"]
            f["count"] += 1
            f["labels"][slabel] = f["labels"].get(slabel, 0) + 1
            if len(f["samples"]) < 5:
                f["samples"].append(name)
        if low.endswith(STAGED_NATIVE_EXTS):
            f = findings["native"]
            f["count"] += 1
            ext = low.rsplit(".", 1)[-1]
            f["labels"][ext] = f["labels"].get(ext, 0) + 1
            if len(f["samples"]) < 5:
                f["samples"].append(name)

    class_names = [n for n in names if n.lower().endswith(".class")]
    client_mixin_classes, mixin_samples = _staged_find_mixin_client(zf, infos, names)
    gui_names = []
    for cname in class_names:
        cl = cname.lower()
        if "/client/gui/" in cl or "/client/render/" in cl or cl.endswith("screen.class") or cl.endswith("renderer.class"):
            gui_names.append(cname)
    gui_byte_files = 0
    shader_byte_files = 0
    byte_refs = (b"ShaderInstance", b"net/minecraft/client/gui")
    scanned_bytes = 0
    for cname in class_names[:STAGED_MAX_CLASS_REF_FILES]:
        info = infos.get(cname)
        if info is None:
            continue
        size = int(info.file_size or 0)
        if scanned_bytes + size > STAGED_MAX_CLASS_REF_BYTES:
            break
        try:
            raw = _read_bytes(zf, info, limit=STAGED_MAX_CLASS_REF_BYTES)
        except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError):
            continue
        if raw is None:
            continue
        scanned_bytes += len(raw)
        if byte_refs[0] in raw:
            shader_byte_files += 1
        if byte_refs[1] in raw:
            gui_byte_files += 1
    f = findings["client_gui_mixin"]
    f["client_mixin_classes"] = client_mixin_classes
    f["gui_ref_files"] = len(gui_names) + gui_byte_files
    f["shader_ref_files"] = shader_byte_files
    f["samples"] = (mixin_samples + gui_names[:3])[:5]
    f["suspected"] = bool(client_mixin_classes >= 3 or f["gui_ref_files"] >= 3 or f["shader_ref_files"] >= 1)

    conv = {
        "textures": kind_counts.get("texture", 0),
        "lang_files": kind_counts.get("lang", 0),
        "recipes": kind_counts.get("recipe", 0),
        "models_json": kind_counts.get("model", 0),
        "sounds": kind_counts.get("sound", 0),
        "data_files": kind_counts.get("data_json", 0),
        "asset_json": kind_counts.get("asset_json", 0),
    }
    conv["total_convertible"] = sum(conv.values())

    class_names_all = class_names
    cats = _scan_categories(class_names_all, names)
    heavy_cats = [c for c in HEAVY_CATEGORIES if c in cats]
    grade, grade_reasons = _classify_grade(len(class_names_all), cats)

    blocking = []
    if findings["models_3d"]["count"] > 0:
        top = sorted(findings["models_3d"]["labels"].items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        blocking.append(f"{top} {findings['models_3d']['count']}개 감지 → 3D 모델/애니메이션은 Bedrock 자동 이식 불가")
    if findings["shader"]["count"] > 0:
        top = sorted(findings["shader"]["labels"].items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        blocking.append(f"셰이더 {findings['shader']['count']}개 감지(예: {top}) → Bedrock 셰이더 자동 변환 불가")
    if f["suspected"]:
        blocking.append(
            f"클라이언트 Mixin {f['client_mixin_classes']}개·GUI/렌더 참조 {f['gui_ref_files']}건·셰이더 코드 참조 {f['shader_ref_files']}건 감지 "
            "→ 커스텀 GUI/렌더링 자동 변환 불가"
        )
    if findings["native"]["count"] > 0:
        exts = "/".join(sorted(findings["native"]["labels"].keys()))
        blocking.append(f"네이티브 바이너리 {findings['native']['count']}개 감지({exts}) → Bedrock에서 실행 불가")
    if class_names_all:
        if heavy_cats:
            labels = ", ".join(CATEGORY_LABELS.get(c, c) for c in heavy_cats[:5])
            blocking.append(f"Java 코드 클래스 {len(class_names_all)}개 감지(핵심 로직: {labels}) → 코드 로직은 자동 변환 불가")
        else:
            blocking.append(f"Java 코드 클래스 {len(class_names_all)}개 감지 → 코드 로직은 자동 변환 불가")

    conv_bits = []
    if conv["textures"]:
        conv_bits.append(f"텍스처 {conv['textures']}개")
    if conv["lang_files"]:
        conv_bits.append(f"언어 파일 {conv['lang_files']}개")
    if conv["recipes"]:
        conv_bits.append(f"레시피 {conv['recipes']}개")
    if conv["models_json"]:
        conv_bits.append(f"모델 JSON {conv['models_json']}개")
    if conv["data_files"]:
        conv_bits.append(f"데이터 JSON {conv['data_files']}개")
    if conv["sounds"]:
        conv_bits.append(f"사운드 {conv['sounds']}개")
    if conv["asset_json"]:
        conv_bits.append(f"에셋 JSON {conv['asset_json']}개")
    conv_str = "·".join(conv_bits) if conv_bits else "변환 가능한 리소스 없음"

    if not blocking:
        verdict = "SUPPORTED"
        reasons = [f"자동 변환 가능한 리소스/데이터 위주({conv_str}) → 전체 자동 변환 진행"]
    elif conv["total_convertible"] >= STAGED_MIN_CONVERTIBLE_FOR_PARTIAL:
        verdict = "PARTIAL_BEST_EFFORT"
        reasons = list(blocking) + [f"안 되는 항목은 제외하고 변환 가능한 {conv_str}만 끝까지 최대한 변환합니다"]
    else:
        verdict = "UNSUPPORTED_SKIP"
        reasons = list(blocking) + [
            f"변환 가능한 리소스/데이터가 사실상 없어(텍스처 {conv['textures']} · 언어 {conv['lang_files']} · "
            f"레시피 {conv['recipes']} · 모델 {conv['models_json']} · 데이터 {conv['data_files']}) "
            "AI 호출·청크 처리 전에 즉시 건너뜁니다(EARLY_SKIP)"
        ]

    return {
        "verdict": verdict,
        "verdict_ko": STAGED_VERDICT_KO[verdict],
        "reasons": reasons,
        "reason_summary": " / ".join(reasons),
        "findings": findings,
        "convertible": conv,
        "kind_counts": kind_counts,
        "class_count": len(class_names_all),
        "heavy_categories": heavy_cats,
        "legacy_grade": grade,
        "legacy_grade_reasons": grade_reasons,
        "meta": {
            "mod_id": meta.get("mod_id", ""),
            "name": meta.get("name", ""),
            "version": meta.get("version", ""),
            "loaders": meta.get("loaders", []),
            "entrypoint_count": meta.get("entrypoint_count", 0),
        },
    }


def _staged_is_context_overflow(exc):
    code = str(getattr(exc, "code", "") or "").upper()
    if code in ("CONTEXT_LIMIT_EXCEEDED", "CONTEXT_OVERFLOW", "TOKEN_LIMIT"):
        return True
    text = str(exc).lower()
    if "invalid token" in text or "unauthorized" in text or "api key" in text:
        return False
    needles = (
        "context length", "context_length", "maximum context", "too many tokens", "token limit",
        "prompt is too long", "prompt too long", "exceeds the context", "context window",
        "payload too large", "request entity too large", "max_tokens", "too large",
    )
    if any(n in text for n in needles):
        return True
    status = getattr(exc, "status", None)
    if status == 413:
        return True
    return bool(status == 400 and ("context" in text or "token" in text))


def _staged_split_json_value(data, max_bytes):
    """dict/list 를 항목 단위로 묶어 각 부분 직렬화 크기 <= max_bytes 로 분할. (parts | None, ok)."""
    if isinstance(data, dict):
        items = list(data.items())
        is_dict = True
    elif isinstance(data, list):
        items = list(data)
        is_dict = False
    else:
        return None, False
    parts = []
    cur = {} if is_dict else []
    cur_size = 2
    for item in items:
        if is_dict:
            k, v = item
            key_cost = _staged_json_len(str(k)) + 2
            item_cost = key_cost + _staged_json_len(v) + 1
        else:
            v = item
            item_cost = _staged_json_len(v) + 1
        if item_cost > max_bytes - 2:
            return None, False
        if cur_size + item_cost > max_bytes and (len(cur) > 0):
            parts.append(cur)
            cur = {} if is_dict else []
            cur_size = 2
        if is_dict:
            cur[k] = v
        else:
            cur.append(v)
        cur_size += item_cost
    if len(cur) > 0:
        parts.append(cur)
    for p in parts:
        if _staged_json_len(p) > max_bytes:
            return None, False
    return parts, True


class StagedModPipeline:
    """PC 모드(.jar) 단계별 변환 파이프라인 v2.

    단계: scan(초고속 precheck 포함) -> classify -> chunk -> process -> merge_verify.
    - precheck 판정: SUPPORTED / PARTIAL_BEST_EFFORT / UNSUPPORTED_SKIP(EARLY_SKIP).
    - 무거운 모드는 에셋/언어/레시피/모델 JSON 을 ordered chunk_XXXX.json 로 분할.
    - 청크마다 checkpoint.json 저장, resume=True(CLI --resume)로 이어하기.
    - AI 실패(토큰/컨텍스트 초과) 시 청크 절반 재분할, 그 외 실패는 규칙 폴백,
      진행 없는 실패가 stall_limit 회 연속이면 STALLED_NO_PROGRESS 로 안전 정지.
    """

    def __init__(self, base_dir, jar_paths=None, work_dir=None, out_dir=None,
                 chunk_max_bytes=STAGED_CHUNK_MAX_BYTES_DEFAULT,
                 chunk_max_files=STAGED_CHUNK_MAX_FILES_DEFAULT,
                 ai_fn=None, resume=False, stop_after_chunks=None,
                 stall_limit=STAGED_STALL_LIMIT, ai_max_retries=1,
                 rule_processor=None, heavy_file_threshold=STAGED_HEAVY_FILE_THRESHOLD,
                 heavy_size_threshold=STAGED_HEAVY_SIZE_THRESHOLD,
                 heavy_class_threshold=STAGED_HEAVY_CLASS_THRESHOLD,
                 copy_budget_bytes=STAGED_COPY_BUDGET_BYTES):
        self.base = base_dir or BASE_DIR
        self.out_dir = out_dir or os.path.join(self.base, ADDONS_OUT_DIRNAME)
        self.work_root = work_dir or os.path.join(self.out_dir, "_staged_pipeline")
        self.chunk_max_bytes = max(256, int(chunk_max_bytes))
        self.chunk_max_files = max(1, int(chunk_max_files))
        self.heavy_file_threshold = int(heavy_file_threshold)
        self.heavy_size_threshold = int(heavy_size_threshold)
        self.heavy_class_threshold = int(heavy_class_threshold)
        self.copy_budget_bytes = int(copy_budget_bytes)
        self.ai_fn = ai_fn
        self.resume = bool(resume)
        self.stop_after_chunks = stop_after_chunks
        self.stall_limit = max(1, int(stall_limit))
        self.ai_max_retries = max(0, int(ai_max_retries))
        self.rule_processor = rule_processor or _staged_default_rule_process
        if jar_paths:
            self.jar_paths = [os.path.abspath(p) for p in jar_paths]
        else:
            self.jar_paths = self._discover_jars()
        self.mods = []
        self.stage_timings = {}
        self.final_report = None

    # ----- 공통 -----
    def _discover_jars(self):
        java_mods = os.path.join(self.base, JAVA_MODS_DIRNAME)
        out = []
        if os.path.isdir(java_mods):
            for entry in sorted(os.scandir(java_mods), key=lambda e: e.name):
                try:
                    if entry.is_file() and entry.name.lower().endswith(".jar") and not entry.name.startswith("."):
                        out.append(entry.path)
                except OSError:
                    continue
        return out

    def _mod_dir(self, jar_path):
        jar_file = os.path.basename(jar_path)
        sha = _sha256_file(jar_path)
        mod_key = _sanitize_fs_name(os.path.splitext(jar_file)[0]) + "_" + sha[:8]
        return mod_key, os.path.join(self.work_root, mod_key), jar_file, sha

    # ----- 1단계: scan (+ 초고속 사전 판별 precheck) -----
    def stage_scan(self):
        t0 = time.perf_counter()
        self.mods = []
        os.makedirs(self.work_root, exist_ok=True)
        for jar_path in self.jar_paths:
            jar_file = os.path.basename(jar_path)
            mod_key, mod_dir, _jar_file, sha = self._mod_dir(jar_path)
            mod = {"jar_path": os.path.abspath(jar_path), "jar_file": jar_file, "mod_key": mod_key,
                   "dir": mod_dir, "error": None, "status": "pending"}
            os.makedirs(mod_dir, exist_ok=True)
            s0 = time.perf_counter()
            try:
                jar_size = os.path.getsize(jar_path)
                with zipfile.ZipFile(jar_path, "r") as zf:
                    infos, archive_warnings = _index_jar(zf)
                    names = list(infos.keys())
                    total_uncompressed = sum(int(i.file_size or 0) for i in infos.values())
                    total_compressed = sum(int(i.compress_size or 0) for i in infos.values())
                    if total_uncompressed > STAGED_MAX_TOTAL_UNCOMPRESSED:
                        raise ModArchiveError(
                            f"전체 해제 크기 {total_uncompressed:,} bytes 가 상한({STAGED_MAX_TOTAL_UNCOMPRESSED // (1024 * 1024)}MB)을 "
                            "넘어 zip-bomb 으로 보고 분석을 중단했습니다."
                        )
                    if total_compressed > 0 and total_uncompressed > 64 * 1024 * 1024 \
                            and (total_uncompressed / total_compressed) > STAGED_MAX_TOTAL_RATIO:
                        raise ModArchiveError(
                            f"전체 압축률이 비정상적입니다(zip-bomb 의심): 해제 {total_uncompressed:,} / 압축 {total_compressed:,} bytes"
                        )
                    meta = _detect_metadata(zf, infos, os.path.splitext(jar_file)[0])
                    precheck = _staged_precheck_scan(zf, infos, names, meta)
                files = []
                kind_counts = {}
                for n in names:
                    info = infos[n]
                    kind = staged_file_kind(n)
                    kind_counts[kind] = kind_counts.get(kind, 0) + 1
                    files.append({"path": n, "size": int(info.file_size or 0),
                                  "compress_size": int(info.compress_size or 0), "kind": kind})
                file_count = len(files)
                scan_ms = round((time.perf_counter() - s0) * 1000.0, 2)
                if precheck["verdict"] == "UNSUPPORTED_SKIP":
                    saved_n = max(1, math.ceil(file_count / self.chunk_max_files))
                elif precheck["verdict"] == "PARTIAL_BEST_EFFORT":
                    fd = precheck["findings"]
                    excluded_n = fd["models_3d"]["count"] + fd["shader"]["count"] + fd["native"]["count"]
                    saved_n = math.ceil(excluded_n / self.chunk_max_files) if excluded_n else 0
                else:
                    saved_n = 0
                precheck["saved_ai_calls_estimate"] = saved_n
                precheck["saved_time_sec_estimate"] = saved_n * STAGED_EST_SECONDS_PER_AI_CALL
                precheck["scan_ms"] = scan_ms
                scan = {
                    "jar_file": jar_file, "jar_path": os.path.abspath(jar_path), "jar_size": jar_size,
                    "jar_sha256": sha, "mod_key": mod_key, "entry_count": len(names), "file_count": file_count,
                    "total_uncompressed": total_uncompressed, "total_compressed": total_compressed,
                    "kind_counts": kind_counts, "archive_warnings": archive_warnings[:60],
                    "meta": precheck["meta"], "scan_ms": scan_ms,
                    "files": files,
                }
                mod["scan"] = scan
                mod["precheck"] = precheck
                mod["status"] = "scanned"
                _staged_write_json(os.path.join(mod_dir, "scan.json"), scan)
                _staged_write_json(os.path.join(mod_dir, "precheck.json"), precheck)
            except (zipfile.BadZipFile, ModArchiveError, OSError, ValueError, KeyError, RuntimeError, UnicodeError) as exc:
                mod["error"] = f"{type(exc).__name__}: {exc}"
                mod["status"] = "error"
                mod["precheck"] = {
                    "verdict": "ERROR", "verdict_ko": STAGED_VERDICT_KO["ERROR"],
                    "reasons": [f"스캔 실패: {type(exc).__name__}: {exc}"], "reason_summary": f"스캔 실패: {exc}",
                    "findings": {}, "convertible": {"total_convertible": 0}, "kind_counts": {}, "class_count": 0,
                    "saved_ai_calls_estimate": 0, "saved_time_sec_estimate": 0, "scan_ms": 0.0,
                }
            self.mods.append(mod)
        self.stage_timings["scan_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        return self.mods

    # ----- 2단계: classify -----
    def stage_classify(self):
        t0 = time.perf_counter()
        for mod in self.mods:
            if mod.get("error"):
                mod["classify"] = {"conversion_class": "error", "heavy": False, "heavy_reasons": [], "error": mod["error"]}
                continue
            scan = mod["scan"]
            pre = mod["precheck"]
            heavy_reasons = []
            if scan["file_count"] >= self.heavy_file_threshold:
                heavy_reasons.append(f"파일 수 {scan['file_count']}개 ≥ 임계값 {self.heavy_file_threshold}개")
            if scan["total_uncompressed"] >= self.heavy_size_threshold:
                heavy_reasons.append(
                    f"총 용량 {scan['total_uncompressed'] / (1024 * 1024):.1f}MB ≥ 임계값 {self.heavy_size_threshold // (1024 * 1024)}MB"
                )
            if pre["class_count"] >= self.heavy_class_threshold:
                heavy_reasons.append(f"클래스 {pre['class_count']}개 ≥ 임계값 {self.heavy_class_threshold}개")
            fd = pre["findings"]
            if fd["models_3d"]["count"]:
                heavy_reasons.append(f"3D 모델/애니메이션 {fd['models_3d']['count']}개")
            if fd["shader"]["count"]:
                heavy_reasons.append(f"셰이더 {fd['shader']['count']}개")
            if fd["client_gui_mixin"]["suspected"]:
                heavy_reasons.append("클라이언트 Mixin/GUI 렌더 참조")
            if fd["native"]["count"]:
                heavy_reasons.append(f"네이티브 바이너리 {fd['native']['count']}개")
            verdict = pre["verdict"]
            conversion_class = {
                "SUPPORTED": "auto_convertible",
                "PARTIAL_BEST_EFFORT": "partial_resource",
                "UNSUPPORTED_SKIP": "manual_required",
            }.get(verdict, "manual_required")
            kind_counts = scan["kind_counts"]
            excluded = {k: v for k, v in kind_counts.items() if k not in STAGED_CHUNKABLE_KINDS}
            classify = {
                "verdict": verdict,
                "verdict_ko": pre["verdict_ko"],
                "conversion_class": conversion_class,
                "auto_convertible": verdict == "SUPPORTED",
                "partial_resource": verdict == "PARTIAL_BEST_EFFORT",
                "manual_required": verdict == "UNSUPPORTED_SKIP",
                "heavy": bool(heavy_reasons),
                "heavy_reasons": heavy_reasons,
                "reasons": pre["reasons"],
                "categories": {k: v for k, v in kind_counts.items()},
                "convertible": pre["convertible"],
                "excluded_kinds": excluded,
                "legacy_grade": pre.get("legacy_grade"),
                "class_count": pre["class_count"],
                "file_count": scan["file_count"],
                "total_uncompressed": scan["total_uncompressed"],
            }
            mod["classify"] = classify
            _staged_write_json(os.path.join(mod["dir"], "classify.json"), classify)
        self.stage_timings["classify_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        return [m.get("classify") for m in self.mods]

    # ----- 3단계: chunk -----
    def _chunkable_files(self, scan):
        return [f for f in scan["files"] if f["kind"] in STAGED_CHUNKABLE_KINDS]

    def _build_units(self, zf, infos, scan):
        """청크에 넣을 unit 목록 생성(JSON 은 내용 포함, 텍스처/사운드는 메타만)."""
        units = []
        warnings = []
        margin = 300
        max_content = max(128, self.chunk_max_bytes - margin)
        for f in self._chunkable_files(scan):
            path = f["path"]
            kind = f["kind"]
            if kind in ("texture", "sound"):
                units.append({"path": path, "kind": kind, "size": f["size"]})
                continue
            info = infos.get(path)
            if info is None:
                continue
            if f["size"] > STAGED_MAX_EMBED_FILE_BYTES:
                units.append({"path": path, "kind": kind, "size": f["size"], "oversized": True,
                              "reason": f"파일 크기 상한({STAGED_MAX_EMBED_FILE_BYTES // 1024}KB) 초과"})
                warnings.append(f"내용 생략(크기 초과): {path} ({f['size']:,} bytes)")
                continue
            try:
                raw = _read_bytes(zf, info, limit=STAGED_MAX_EMBED_FILE_BYTES)
            except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
                units.append({"path": path, "kind": kind, "parse_error": f"읽기 실패({type(exc).__name__})"})
                continue
            if raw is None:
                units.append({"path": path, "kind": kind, "size": f["size"], "oversized": True,
                              "reason": "크기 상한으로 읽지 못함"})
                continue
            data, err = _parse_json_bytes(raw)
            if err:
                units.append({"path": path, "kind": kind, "parse_error": err})
                warnings.append(f"깨진 JSON: {path} ({err})")
                continue
            if _staged_json_len(data) + len(path) + 120 <= self.chunk_max_bytes:
                units.append({"path": path, "kind": kind, "content": data})
                continue
            parts, ok = _staged_split_json_value(data, max_content)
            if ok and parts and len(parts) > 1:
                total = len(parts)
                for idx, part_content in enumerate(parts, 1):
                    units.append({"path": path, "kind": kind, "content": part_content,
                                  "part": {"index": idx, "total": total}})
            else:
                units.append({"path": path, "kind": kind, "size": f["size"], "oversized": True,
                              "reason": "단일 항목이 청크 한도보다 커서 분할 불가"})
                warnings.append(f"분할 불가로 내용 생략: {path}")
        return units, warnings

    def _write_chunk_file(self, chunks_dir, chunk):
        _staged_write_json(os.path.join(chunks_dir, chunk["chunk_id"] + ".json"), chunk)

    def stage_chunk(self):
        t0 = time.perf_counter()
        for mod in self.mods:
            if mod.get("error"):
                mod["chunk_manifest"] = {"chunks": []}
                mod["chunk_info"] = {"chunk_count": 0, "early_skip": False, "error": mod["error"]}
                continue
            pre = mod["precheck"]
            mod_dir = mod["dir"]
            chunks_dir = os.path.join(mod_dir, "chunks")
            manifest_path = os.path.join(chunks_dir, "manifest.json")
            checkpoint_path = os.path.join(mod_dir, "checkpoint.json")
            if pre["verdict"] == "UNSUPPORTED_SKIP":
                mod["chunk_manifest"] = {"chunks": []}
                mod["chunk_info"] = {"chunk_count": 0, "early_skip": True,
                                     "excluded_kinds": mod.get("classify", {}).get("excluded_kinds", {})}
                continue
            if self.resume and os.path.isfile(manifest_path) and os.path.isfile(checkpoint_path):
                try:
                    with open(manifest_path, "r", encoding="utf-8") as f:
                        manifest = json.load(f)
                    with open(checkpoint_path, "r", encoding="utf-8") as f:
                        ckpt_peek = json.load(f)
                    if (manifest.get("jar_sha256") == mod["scan"]["jar_sha256"]
                            and ckpt_peek.get("jar_sha256") == mod["scan"]["jar_sha256"]
                            and manifest.get("chunk_max_bytes") == self.chunk_max_bytes
                            and manifest.get("chunk_max_files") == self.chunk_max_files):
                        mod["chunk_manifest"] = manifest
                        mod["chunk_info"] = {"chunk_count": len(manifest.get("chunks", [])),
                                             "early_skip": False, "resumed_manifest": True,
                                             "excluded_kinds": manifest.get("excluded_kinds", {}),
                                             "warnings": manifest.get("warnings", [])}
                        continue
                except (OSError, ValueError):
                    pass
            for d in (chunks_dir, os.path.join(mod_dir, "results"), os.path.join(mod_dir, "merged")):
                if os.path.isdir(d):
                    shutil.rmtree(d, ignore_errors=True)
            os.makedirs(chunks_dir, exist_ok=True)
            if os.path.isfile(checkpoint_path):
                try:
                    os.remove(checkpoint_path)
                except OSError:
                    pass
            units = []
            warnings = []
            try:
                with zipfile.ZipFile(mod["jar_path"], "r") as zf:
                    infos, _w = _index_jar(zf)
                    units, warnings = self._build_units(zf, infos, mod["scan"])
            except (zipfile.BadZipFile, ModArchiveError, OSError, ValueError, RuntimeError) as exc:
                mod["error"] = f"청크 생성 실패: {type(exc).__name__}: {exc}"
                mod["status"] = "error"
                mod["chunk_manifest"] = {"chunks": []}
                mod["chunk_info"] = {"chunk_count": 0, "error": mod["error"]}
                continue
            chunk_groups = []
            cur = []
            cur_bytes = 0
            for unit in units:
                ub = _staged_json_len(unit)
                if cur and (len(cur) >= self.chunk_max_files or cur_bytes + ub > self.chunk_max_bytes):
                    chunk_groups.append(cur)
                    cur = []
                    cur_bytes = 0
                cur.append(unit)
                cur_bytes += ub
            if cur:
                chunk_groups.append(cur)
            manifest_chunks = []
            for idx, group in enumerate(chunk_groups, 1):
                cid = f"chunk_{idx:04d}"
                chunk = {
                    "chunk_id": cid, "index": idx, "mod_key": mod["mod_key"], "jar_file": mod["jar_file"],
                    "jar_sha256": mod["scan"]["jar_sha256"], "parent": None, "depth": 0,
                    "files": group, "file_count": len(group), "total_bytes": sum(_staged_json_len(u) for u in group),
                }
                self._write_chunk_file(chunks_dir, chunk)
                manifest_chunks.append({"chunk_id": cid, "file": f"chunks/{cid}.json", "bytes": chunk["total_bytes"],
                                        "file_count": len(group), "parent": None, "depth": 0})
            kind_counts = mod["scan"]["kind_counts"]
            excluded_kinds = {k: v for k, v in kind_counts.items() if k not in STAGED_CHUNKABLE_KINDS}
            chunkable_count = sum(1 for f in mod["scan"]["files"] if f["kind"] in STAGED_CHUNKABLE_KINDS)
            manifest = {
                "version": 2, "pipeline_version": STAGED_PIPELINE_VERSION, "jar_file": mod["jar_file"],
                "jar_sha256": mod["scan"]["jar_sha256"], "mod_key": mod["mod_key"],
                "chunk_max_bytes": self.chunk_max_bytes, "chunk_max_files": self.chunk_max_files,
                "chunk_count": len(manifest_chunks), "chunkable_files": chunkable_count,
                "excluded_kinds": excluded_kinds, "warnings": warnings[:60], "chunks": manifest_chunks,
            }
            _staged_write_json(manifest_path, manifest)
            mod["chunk_manifest"] = manifest
            mod["chunk_info"] = {"chunk_count": len(manifest_chunks), "early_skip": False,
                                 "excluded_kinds": excluded_kinds, "warnings": warnings[:60],
                                 "chunkable_files": chunkable_count, "resumed_manifest": False}
        self.stage_timings["chunk_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        return [m.get("chunk_info") for m in self.mods]

    # ----- 4단계: process -----
    def _build_chunk_prompt(self, mod, chunk):
        header = (
            f"[StagedModPipeline {STAGED_PIPELINE_VERSION}] chunk={chunk['chunk_id']} mod={mod['scan']['meta'].get('mod_id', '')} "
            f"jar={mod['jar_file']}\n"
            "Convert the following Minecraft Java mod resource chunk into Bedrock add-on friendly JSON.\n"
            "Reply with ONLY JSON: {\"files\":[{\"path\":\"<same path>\",\"content\":<object or string>}]}\n"
        )
        body = json.dumps(chunk, ensure_ascii=False, separators=(",", ":"))
        if len(body) > STAGED_AI_PROMPT_MAX_CHARS:
            body = body[:STAGED_AI_PROMPT_MAX_CHARS] + "\n...(truncated)"
        return header + body

    def _normalize_ai_result(self, chunk, text):
        parsed = _try_json(text)
        files_out = []
        if isinstance(parsed, dict) and isinstance(parsed.get("files"), list):
            seen_paths = set()
            for entry in parsed["files"][:len(chunk["files"]) + 5]:
                if not isinstance(entry, dict):
                    continue
                path = str(entry.get("path") or "")
                if not path or path not in seen_paths:
                    seen_paths.add(path)
                files_out.append({"path": path, "kind": staged_file_kind(path) if path else "unknown",
                                  "status": "ai_assisted", "content": entry.get("content"),
                                  "part": entry.get("part")})
        if not files_out:
            for f in chunk["files"]:
                files_out.append({"path": f["path"], "kind": f["kind"], "status": "ai_assisted",
                                  "ai_note": text[:500], "part": f.get("part")})
        return {"ok": True, "chunk_id": chunk["chunk_id"], "ai_used": True, "files": files_out,
                "ai_excerpt": text[:1000]}

    def _split_chunk(self, mod, chunk):
        files = chunk["files"]
        mid = len(files) // 2
        if mid <= 0 or len(files) - mid <= 0:
            return []
        children = []
        for suffix, group in (("s1", files[:mid]), ("s2", files[mid:])):
            cid = f"{chunk['chunk_id']}_{suffix}"
            child = {
                "chunk_id": cid, "index": chunk.get("index"), "mod_key": chunk["mod_key"],
                "jar_file": chunk["jar_file"], "jar_sha256": chunk["jar_sha256"],
                "parent": chunk["chunk_id"], "depth": int(chunk.get("depth", 0)) + 1,
                "files": group, "file_count": len(group),
                "total_bytes": sum(_staged_json_len(u) for u in group),
            }
            self._write_chunk_file(os.path.join(mod["dir"], "chunks"), child)
            children.append(child)
            # manifest 갱신: 부모 항목 뒤에 자식 항목 추가(부모가 없으면 맨 끝에)
            manifest = mod["chunk_manifest"]
            entry = {"chunk_id": cid, "file": f"chunks/{cid}.json", "bytes": child["total_bytes"],
                     "file_count": len(group), "parent": chunk["chunk_id"], "depth": child["depth"]}
            ids = [c["chunk_id"] for c in manifest["chunks"]]
            if cid not in ids:
                if chunk["chunk_id"] in ids:
                    pos = ids.index(chunk["chunk_id"]) + (2 if suffix == "s2" else 1)
                    manifest["chunks"].insert(min(pos, len(manifest["chunks"])), entry)
                else:
                    manifest["chunks"].append(entry)
        _staged_write_json(os.path.join(mod["dir"], "chunks", "manifest.json"), mod["chunk_manifest"])
        return children

    def _process_one_chunk(self, mod, chunk, ckpt, run_stats):
        chunk_id = chunk["chunk_id"]
        ai_error = None
        if self.ai_fn is not None:
            last_err = None
            overflow = False
            for _attempt in range(1 + self.ai_max_retries):
                ckpt["ai_calls"] = int(ckpt.get("ai_calls", 0)) + 1
                try:
                    prompt = self._build_chunk_prompt(mod, chunk)
                    text = self.ai_fn(prompt)
                    if not isinstance(text, str) or not text.strip():
                        raise RuntimeError("빈 AI 응답")
                    result = self._normalize_ai_result(chunk, text)
                    result["chunk_id"] = chunk_id
                    return {"action": "done", "result": result, "ai_used": True, "fallback": False}
                except Exception as exc:  # noqa: BLE001 - AI 호출/파싱 실패는 폴백으로 처리
                    last_err = exc
                    overflow = _staged_is_context_overflow(exc)
                    if overflow:
                        break
            ckpt["ai_failures"] = int(ckpt.get("ai_failures", 0)) + 1
            ai_error = f"{type(last_err).__name__}: {str(last_err)[:200]}"
            if overflow and int(chunk.get("depth", 0)) < STAGED_AI_MAX_SPLIT_DEPTH and len(chunk.get("files", [])) >= 2:
                children = self._split_chunk(mod, chunk)
                if children:
                    ckpt["resplit_count"] = int(ckpt.get("resplit_count", 0)) + 1
                    for child in children:
                        ckpt["split_depth"][child["chunk_id"]] = child["depth"]
                    return {"action": "resplit", "children": [c["chunk_id"] for c in children], "ai_error": ai_error}
        # 규칙 폴백
        try:
            res = self.rule_processor(chunk, mod)
        except Exception as exc:  # noqa: BLE001 - 규칙 처리 실패는 진행 없음으로 집계
            res = {"ok": False, "error": f"{type(exc).__name__}: {str(exc)[:200]}"}
        if not isinstance(res, dict) or not res.get("ok", True):
            err = (res or {}).get("error") if isinstance(res, dict) else "규칙 처리 결과 형식 오류"
            return {"action": "no_progress", "error": f"규칙 폴백 실패: {err}" + (f" (AI 오류: {ai_error})" if ai_error else "")}
        res = dict(res)
        res["chunk_id"] = chunk_id
        res["ai_used"] = False
        res["fallback"] = self.ai_fn is not None
        res["ai_error"] = ai_error
        res.setdefault("files", [])
        return {"action": "done", "result": res, "ai_used": False, "fallback": self.ai_fn is not None}

    def _process_mod(self, mod, resume, stop_after):
        res = {"jar_file": mod["jar_file"], "mod_key": mod["mod_key"], "processed_chunks": 0, "skipped_completed": 0,
               "ai_calls": 0, "ai_failures": 0, "resplit_count": 0, "fallback_chunks": 0,
               "status": "complete", "early_skip": False, "errors": []}
        if mod.get("error"):
            res["status"] = "error"
            res["errors"].append(mod["error"])
            return res
        pre = mod["precheck"]
        if pre["verdict"] == "UNSUPPORTED_SKIP":
            res["status"] = "skipped_early"
            res["early_skip"] = True
            res["processed_chunks"] = 0
            res["ai_calls"] = 0
            mod["status"] = "skipped_early"
            return res
        manifest = mod.get("chunk_manifest") or {"chunks": []}
        mod_dir = mod["dir"]
        chunks_dir = os.path.join(mod_dir, "chunks")
        results_dir = os.path.join(mod_dir, "results")
        os.makedirs(results_dir, exist_ok=True)
        ckpt_path = os.path.join(mod_dir, "checkpoint.json")
        ckpt = None
        if resume and os.path.isfile(ckpt_path):
            try:
                with open(ckpt_path, "r", encoding="utf-8") as f:
                    ckpt = json.load(f)
            except (OSError, ValueError):
                ckpt = None
            if ckpt is not None and ckpt.get("jar_sha256") != mod["scan"]["jar_sha256"]:
                msg = "체크포인트의 JAR SHA-256 이 현재 파일과 달라 이어할 수 없습니다. --resume 없이 새로 실행하세요."
                mod["error"] = msg
                mod["status"] = "error"
                res["status"] = "error"
                res["errors"].append(msg)
                return res
        if ckpt is None:
            order = [c["chunk_id"] for c in manifest.get("chunks", [])]
            ckpt = {
                "version": 2, "pipeline_version": STAGED_PIPELINE_VERSION, "jar_file": mod["jar_file"],
                "jar_sha256": mod["scan"]["jar_sha256"], "mod_key": mod["mod_key"],
                "chunk_max_bytes": self.chunk_max_bytes, "chunk_max_files": self.chunk_max_files,
                "queue": order, "completed": {}, "attempts": {}, "split_depth": {},
                "resplit_count": 0, "ai_calls": 0, "ai_failures": 0,
                "status": "in_progress", "updated_at": _staged_now(),
            }
        else:
            res["skipped_completed"] = sum(
                1 for cid in ckpt.get("completed", {})
                if cid not in ckpt.get("queue", []) and os.path.isfile(os.path.join(results_dir, cid + ".json"))
            )
            for cid in list(ckpt.get("completed", {}).keys()):
                if not os.path.isfile(os.path.join(results_dir, cid + ".json")):
                    ckpt["completed"].pop(cid, None)
                    if cid not in ckpt["queue"]:
                        ckpt["queue"].insert(0, cid)
        mod["checkpoint"] = ckpt
        stall_count = 0
        status = "in_progress"
        try:
            while ckpt["queue"]:
                if stop_after is not None and res["processed_chunks"] >= stop_after:
                    status = "interrupted"
                    res["errors"].append(f"--staged-stop-after {stop_after}: 처리 후 중단(체크포인트 저장됨)")
                    break
                chunk_id = ckpt["queue"].pop(0)
                if chunk_id in ckpt["completed"] and os.path.isfile(os.path.join(results_dir, chunk_id + ".json")):
                    res["skipped_completed"] += 1
                    continue
                chunk_path = os.path.join(chunks_dir, chunk_id + ".json")
                if not os.path.isfile(chunk_path):
                    res["errors"].append(f"청크 파일 누락: {chunk_id}")
                    stall_count += 1
                    if stall_count >= self.stall_limit:
                        status = "STALLED_NO_PROGRESS"
                        break
                    continue
                try:
                    with open(chunk_path, "r", encoding="utf-8") as f:
                        chunk = json.load(f)
                except (OSError, ValueError) as exc:
                    res["errors"].append(f"청크 읽기 실패 {chunk_id}: {type(exc).__name__}")
                    stall_count += 1
                    if stall_count >= self.stall_limit:
                        status = "STALLED_NO_PROGRESS"
                        break
                    continue
                ckpt["attempts"][chunk_id] = int(ckpt["attempts"].get(chunk_id, 0)) + 1
                outcome = self._process_one_chunk(mod, chunk, ckpt, res)
                action = outcome["action"]
                if action == "resplit":
                    for cid in reversed(outcome["children"]):
                        if cid not in ckpt["queue"]:
                            ckpt["queue"].insert(0, cid)
                elif action == "done":
                    result = outcome["result"]
                    _staged_write_json(os.path.join(results_dir, chunk_id + ".json"), result)
                    ckpt["completed"][chunk_id] = {
                        "status": "done", "ai_used": bool(outcome.get("ai_used")),
                        "fallback": bool(outcome.get("fallback")), "result_file": f"results/{chunk_id}.json",
                        "attempts": ckpt["attempts"][chunk_id], "ts": _staged_now(),
                    }
                    if outcome.get("fallback"):
                        res["fallback_chunks"] += 1
                    res["processed_chunks"] += 1
                    stall_count = 0
                else:
                    stall_count += 1
                    res["errors"].append(f"{chunk_id}: {outcome.get('error', '진행 없음')}")
                    failed = ckpt.setdefault("failed", {})
                    failed[chunk_id] = {"attempts": ckpt["attempts"][chunk_id], "error": outcome.get("error")}
                    ckpt["queue"].append(chunk_id)
                    if stall_count >= self.stall_limit:
                        status = "STALLED_NO_PROGRESS"
                        break
                ckpt["status"] = "in_progress"
                ckpt["updated_at"] = _staged_now()
                _staged_write_json(ckpt_path, ckpt)
            if status == "in_progress":
                status = "complete" if not ckpt["queue"] else "interrupted"
        except KeyboardInterrupt:
            status = "interrupted"
            res["errors"].append("사용자 중단(KeyboardInterrupt) — 체크포인트를 저장했습니다. --resume 로 이어하기 가능")
        ckpt["status"] = status
        ckpt["updated_at"] = _staged_now()
        _staged_write_json(ckpt_path, ckpt)
        res["ai_calls"] = int(ckpt.get("ai_calls", 0))
        res["ai_failures"] = int(ckpt.get("ai_failures", 0))
        res["resplit_count"] = int(ckpt.get("resplit_count", 0))
        res["completed_chunks"] = len(ckpt.get("completed", {}))
        res["queue_remaining"] = len(ckpt.get("queue", []))
        res["status"] = status
        mod["status"] = status
        return res

    def stage_process(self, resume=None, stop_after_chunks=None):
        t0 = time.perf_counter()
        resume = self.resume if resume is None else resume
        stop_after = self.stop_after_chunks if stop_after_chunks is None else stop_after_chunks
        mod_runs = []
        for mod in self.mods:
            run = self._process_mod(mod, resume, stop_after)
            mod["process"] = run
            mod_runs.append(run)
        self.stage_timings["process_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        statuses = [r["status"] for r in mod_runs]
        if "STALLED_NO_PROGRESS" in statuses:
            overall = "STALLED_NO_PROGRESS"
        elif "interrupted" in statuses:
            overall = "interrupted"
        else:
            overall = "complete"
        return {"status": overall, "mods": mod_runs,
                "processed_chunks": sum(r["processed_chunks"] for r in mod_runs),
                "skipped_completed": sum(r["skipped_completed"] for r in mod_runs),
                "ai_calls": sum(r["ai_calls"] for r in mod_runs),
                "ai_failures": sum(r["ai_failures"] for r in mod_runs),
                "resplit_count": sum(r["resplit_count"] for r in mod_runs),
                "fallback_chunks": sum(r["fallback_chunks"] for r in mod_runs)}

    # ----- 5단계: merge_verify -----
    def _merge_mod(self, mod):
        pre = mod.get("precheck") or {}
        base = {"jar_file": mod["jar_file"], "mod_key": mod["mod_key"], "verdict": pre.get("verdict"),
                "verdict_ko": pre.get("verdict_ko"), "reasons": pre.get("reasons", [])}
        if mod.get("error"):
            return dict(base, status="error", error=mod["error"], files_merged=0, duplicate_keys=[],
                        broken_json=[], issues=[mod["error"]], ok=False)
        if pre.get("verdict") == "UNSUPPORTED_SKIP":
            return dict(base, status="skipped_early", skipped=True, early_skip=True, files_merged=0,
                        duplicate_keys=[], broken_json=[], issues=[], ok=True,
                        note="EARLY_SKIP: 청크 처리/AI 호출 없이 건너뜀")
        manifest = mod.get("chunk_manifest") or {"chunks": []}
        ckpt = mod.get("checkpoint") or {}
        completed = ckpt.get("completed", {}) if isinstance(ckpt, dict) else {}
        mod_dir = mod["dir"]
        results_dir = os.path.join(mod_dir, "results")
        merged_dir = os.path.join(mod_dir, "merged")
        if os.path.isdir(merged_dir):
            shutil.rmtree(merged_dir, ignore_errors=True)
        os.makedirs(merged_dir, exist_ok=True)
        duplicate_keys = []
        broken_json = []
        issues = []
        lang_files = {}
        json_collect = {}
        recipes_written = 0
        recipes_skipped = 0
        recipe_names_used = set()
        textures_copied = 0
        textures_skipped_budget = 0
        sounds_listed = []
        skipped_chunks = []
        budget_remaining = self.copy_budget_bytes
        zip_handle = None
        try:
            zip_handle = zipfile.ZipFile(mod["jar_path"], "r")
            infos, _index_warnings = _index_jar(zip_handle)
        except (OSError, zipfile.BadZipFile, ModArchiveError, ValueError, RuntimeError):
            zip_handle = None
            infos = {}

        def _read_texture(path):
            nonlocal budget_remaining, textures_copied, textures_skipped_budget
            info = infos.get(path)
            if info is None:
                issues.append(f"텍스처가 JAR 에 없음: {path}")
                return
            size = int(info.file_size or 0)
            if size > budget_remaining:
                textures_skipped_budget += 1
                return
            try:
                with zip_handle.open(info) as fp:
                    data = fp.read(size + 1)
            except (OSError, zipfile.BadZipFile, RuntimeError, ValueError, zlib.error, EOFError) as exc:
                issues.append(f"텍스처 읽기 실패 {path}: {type(exc).__name__}")
                return
            if len(data) > budget_remaining:
                textures_skipped_budget += 1
                return
            out = _safe_join(os.path.join(merged_dir, "textures"), path)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "wb") as f:
                f.write(data)
            budget_remaining -= len(data)
            textures_copied += 1

        try:
            for entry in manifest.get("chunks", []):
                cid = entry["chunk_id"]
                if cid not in completed:
                    continue
                rpath = os.path.join(results_dir, cid + ".json")
                if not os.path.isfile(rpath):
                    skipped_chunks.append(cid)
                    broken_json.append({"path": f"results/{cid}.json", "error": "결과 파일 없음"})
                    continue
                try:
                    with open(rpath, "r", encoding="utf-8") as f:
                        result = json.load(f)
                except (OSError, ValueError) as exc:
                    broken_json.append({"path": f"results/{cid}.json", "error": f"{type(exc).__name__}"})
                    continue
                for item in result.get("files", []) or []:
                    if not isinstance(item, dict):
                        continue
                    path = str(item.get("path") or "")
                    kind = item.get("kind") or staged_file_kind(path)
                    status = item.get("status")
                    if status in ("broken_json", "skipped", "oversized_skipped"):
                        if status == "broken_json":
                            broken_json.append({"path": path, "error": item.get("reason")})
                        continue
                    part = item.get("part") if isinstance(item.get("part"), dict) else None
                    if kind == "lang" and status in ("converted", "ai_assisted"):
                        entries_src = item.get("entries")
                        if entries_src is None and isinstance(item.get("content"), dict):
                            entries_src = [[str(k), str(v)] for k, v in item["content"].items()
                                           if isinstance(v, (str, int, float, bool))]
                        if entries_src is None:
                            continue
                        out_rel = item.get("out_rel") or ("lang/" + _sanitize_fs_name(path) + ".lang")
                        bucket = lang_files.setdefault(out_rel, {"entries": {}, "order": []})
                        for pair in entries_src or []:
                            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                                continue
                            k, v = str(pair[0]), str(pair[1])
                            if k in bucket["entries"]:
                                duplicate_keys.append({"path": path, "key": k, "kept": bucket["entries"][k],
                                                       "dropped": v, "chunk": cid})
                                continue
                            bucket["entries"][k] = v
                            bucket["order"].append(k)
                    elif kind == "recipe":
                        if status == "converted" and isinstance(item.get("bedrock_recipe"), dict):
                            base_name = os.path.basename(item.get("out_rel") or (_sanitize_fs_name(path.rsplit("/", 1)[-1][:-5]) + ".json"))
                            out_name = base_name
                            n = 2
                            while out_name in recipe_names_used:
                                out_name = base_name[:-5] + f"_{n}.json"
                                n += 1
                            recipe_names_used.add(out_name)
                            out_path = _safe_join(os.path.join(merged_dir, "recipes"), out_name)
                            os.makedirs(os.path.dirname(out_path), exist_ok=True)
                            try:
                                with open(out_path, "w", encoding="utf-8") as f:
                                    json.dump(item["bedrock_recipe"], f, ensure_ascii=False, indent=2)
                                recipes_written += 1
                            except (OSError, TypeError, ValueError) as exc:
                                broken_json.append({"path": path, "error": f"레시피 저장 실패: {type(exc).__name__}"})
                        else:
                            recipes_skipped += 1
                    elif kind in ("model", "data_json", "asset_json"):
                        content = item.get("content")
                        if content is None and part is None:
                            if item.get("status") in ("normalized", "copied_for_review"):
                                broken_json.append({"path": path, "error": "내용 없음(분할 조각 누락)"})
                            continue
                        seg = json_collect.setdefault(path, {"kind": kind, "parts": {}, "total": None})
                        part_idx = int(part.get("index", 1)) if part else 1
                        seg["parts"][part_idx] = content
                        if part:
                            seg["total"] = int(part.get("total", seg["total"] or 0) or 0)
                    elif kind == "texture" and status == "converted":
                        if zip_handle is not None:
                            _read_texture(path)
                    elif kind == "sound":
                        sounds_listed.append(path)
        finally:
            if zip_handle is not None:
                try:
                    zip_handle.close()
                except OSError:
                    pass

        # 언어 .lang 파일 저장
        lang_entry_total = 0
        for out_rel, bucket in lang_files.items():
            out_path = _safe_join(os.path.join(merged_dir, "lang"), out_rel)
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            with open(out_path, "w", encoding="utf-8") as f:
                for k in bucket["order"]:
                    f.write(f"{k}={bucket['entries'][k]}\n")
            lang_entry_total += len(bucket["order"])

        # JSON 병합 + 중복 키/깨진 JSON 검증
        models_written = 0
        data_written = 0
        asset_json_written = 0
        verified_json_files = 0
        for path, seg in json_collect.items():
            parts = seg["parts"]
            expected_total = seg.get("total") or (max(parts.keys()) if parts else 0)
            if expected_total and len(parts) < expected_total:
                issues.append(f"분할 조각 누락: {path} ({len(parts)}/{expected_total})")
            ordered = [parts[i] for i in sorted(parts.keys())]
            combined = None
            if ordered and all(isinstance(p, dict) for p in ordered):
                combined = {}
                for p in ordered:
                    for k, v in p.items():
                        if k in combined:
                            duplicate_keys.append({"path": path, "key": str(k), "kept": combined[k], "dropped": v})
                            continue
                        combined[k] = v
            elif ordered and all(isinstance(p, list) for p in ordered):
                combined = []
                for p in ordered:
                    combined.extend(p)
            elif len(ordered) == 1:
                combined = ordered[0]
            elif ordered:
                issues.append(f"분할 조각 형식이 섞여 병합 불가: {path}")
                combined = ordered[0]
            if combined is None:
                continue
            out_path = _safe_join(os.path.join(merged_dir, seg["kind"]), path)
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            try:
                with open(out_path, "w", encoding="utf-8") as f:
                    json.dump(combined, f, ensure_ascii=False, indent=2, allow_nan=False)
                with open(out_path, "r", encoding="utf-8") as f:
                    json.load(f)
                verified_json_files += 1
            except (OSError, TypeError, ValueError) as exc:
                broken_json.append({"path": path, "error": f"병합 JSON 저장/재검증 실패: {type(exc).__name__}"})
                continue
            if seg["kind"] == "model":
                models_written += 1
            elif seg["kind"] == "data_json":
                data_written += 1
            else:
                asset_json_written += 1

        if sounds_listed:
            _staged_write_json(os.path.join(merged_dir, "sounds_index.json"), {"sounds": sounds_listed})
        merged_files = (len(lang_files) + recipes_written + models_written + data_written + asset_json_written + textures_copied)
        index = {
            "pipeline_version": STAGED_PIPELINE_VERSION, "jar_file": mod["jar_file"], "mod_key": mod["mod_key"],
            "verdict": pre.get("verdict"), "lang_files": list(lang_files.keys()),
            "recipes": recipes_written, "models": models_written, "data": data_written,
            "asset_json": asset_json_written, "textures_copied": textures_copied,
            "textures_skipped_budget": textures_skipped_budget, "sounds": len(sounds_listed),
            "duplicate_keys": len(duplicate_keys), "broken_json": len(broken_json), "issues": issues[:50],
        }
        _staged_write_json(os.path.join(merged_dir, "index.json"), index)
        return dict(base, status=mod.get("status", "complete"), skipped=False,
                    partial=mod.get("status") != "complete",
                    files_merged=merged_files, lang_files=len(lang_files), lang_entries=lang_entry_total,
                    recipes_written=recipes_written, recipes_skipped=recipes_skipped,
                    models_written=models_written, data_written=data_written, asset_json_written=asset_json_written,
                    verified_json_files=verified_json_files, textures_copied=textures_copied,
                    textures_skipped_budget=textures_skipped_budget, sounds_listed=len(sounds_listed),
                    duplicate_keys=duplicate_keys[:100], broken_json=broken_json[:100], issues=issues[:100],
                    missing_result_chunks=skipped_chunks[:20],
                    ok=not (duplicate_keys or broken_json or issues))

    def _prefilter_summary(self):
        summary = {"total": len(self.mods), "supported": 0, "partial": 0, "skipped_early": 0,
                   "errors": 0, "ai_calls_saved_estimate": 0, "time_saved_sec_estimate": 0, "mods": []}
        for mod in self.mods:
            pre = mod.get("precheck") or {}
            verdict = pre.get("verdict", "ERROR")
            saved_n = int(pre.get("saved_ai_calls_estimate", 0) or 0)
            saved_t = int(pre.get("saved_time_sec_estimate", 0) or 0)
            if verdict == "SUPPORTED":
                summary["supported"] += 1
            elif verdict == "PARTIAL_BEST_EFFORT":
                summary["partial"] += 1
            elif verdict == "UNSUPPORTED_SKIP":
                summary["skipped_early"] += 1
            else:
                summary["errors"] += 1
            summary["ai_calls_saved_estimate"] += saved_n
            summary["time_saved_sec_estimate"] += saved_t
            summary["mods"].append({
                "jar_file": mod["jar_file"], "verdict": verdict, "verdict_ko": pre.get("verdict_ko"),
                "early_skip": verdict == "UNSUPPORTED_SKIP",
                "reasons": pre.get("reasons", []), "reason_summary": pre.get("reason_summary", ""),
                "saved_ai_calls_estimate": saved_n, "saved_time_sec_estimate": saved_t,
            })
        return summary

    def stage_merge_verify(self):
        t0 = time.perf_counter()
        mod_reports = []
        for mod in self.mods:
            rep = self._merge_mod(mod)
            mod["merge"] = rep
            mod_reports.append(rep)
        self.stage_timings["merge_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        prefilter = self._prefilter_summary()
        statuses = [m.get("status") for m in self.mods] + [m.get("merge", {}).get("status") for m in self.mods]
        if "STALLED_NO_PROGRESS" in statuses:
            overall = "STALLED_NO_PROGRESS"
        elif "interrupted" in statuses:
            overall = "interrupted"
        elif any(s == "error" for s in statuses):
            overall = "complete_with_errors"
        else:
            overall = "complete"
        detailed = []
        for mod in self.mods:
            pre = mod.get("precheck") or {}
            scan = mod.get("scan") or {}
            cls = mod.get("classify") or {}
            ci = mod.get("chunk_info") or {}
            proc = mod.get("process") or {}
            rp = mod.get("merge") or {}
            ckpt = mod.get("checkpoint") or {}
            detailed.append({
                "jar_file": mod["jar_file"], "mod_key": mod["mod_key"],
                "jar_sha256": scan.get("jar_sha256"), "mod_id": (pre.get("meta") or {}).get("mod_id", ""),
                "name": (pre.get("meta") or {}).get("name", ""),
                "verdict": pre.get("verdict"), "verdict_ko": pre.get("verdict_ko"),
                "early_skip": pre.get("verdict") == "UNSUPPORTED_SKIP",
                "reasons": pre.get("reasons", []),
                "findings": pre.get("findings", {}), "convertible": pre.get("convertible", {}),
                "scan_ms": scan.get("scan_ms"), "file_count": scan.get("file_count"),
                "total_uncompressed": scan.get("total_uncompressed"),
                "class_count": pre.get("class_count"),
                "heavy": cls.get("heavy"), "heavy_reasons": cls.get("heavy_reasons", []),
                "conversion_class": cls.get("conversion_class"),
                "excluded_kinds": ci.get("excluded_kinds", {}),
                "chunk_count": ci.get("chunk_count", 0),
                "saved_ai_calls_estimate": pre.get("saved_ai_calls_estimate", 0),
                "saved_time_sec_estimate": pre.get("saved_time_sec_estimate", 0),
                "status": mod.get("status"),
                "processed_chunks": proc.get("processed_chunks", 0),
                "skipped_completed_chunks": proc.get("skipped_completed", 0),
                "completed_chunks": proc.get("completed_chunks", len(ckpt.get("completed", {}))),
                "ai_calls": proc.get("ai_calls", 0), "ai_failures": proc.get("ai_failures", 0),
                "resplit_count": proc.get("resplit_count", 0),
                "fallback_chunks": proc.get("fallback_chunks", 0),
                "queue_remaining": proc.get("queue_remaining", 0),
                "process_errors": proc.get("errors", [])[:20],
                "merge": rp,
            })
        final = {
            "version": STAGED_PIPELINE_VERSION, "tool": f"mod_converter {TOOL_VERSION}",
            "generated_at": _staged_now(), "pipeline_version": STAGED_PIPELINE_VERSION,
            "prefilter_summary": prefilter,
            "status": overall,
            "config": {"chunk_max_bytes": self.chunk_max_bytes, "chunk_max_files": self.chunk_max_files,
                       "heavy_file_threshold": self.heavy_file_threshold,
                       "heavy_size_threshold": self.heavy_size_threshold,
                       "heavy_class_threshold": self.heavy_class_threshold,
                       "stall_limit": self.stall_limit, "ai_enabled": self.ai_fn is not None},
            "stage_timings_ms": dict(self.stage_timings),
            "totals": {
                "mods": len(self.mods),
                "processed_chunks": sum(d["processed_chunks"] for d in detailed),
                "completed_chunks": sum(d["completed_chunks"] for d in detailed),
                "ai_calls": sum(d["ai_calls"] for d in detailed),
                "ai_failures": sum(d["ai_failures"] for d in detailed),
                "resplit_count": sum(d["resplit_count"] for d in detailed),
                "files_merged": sum((d["merge"] or {}).get("files_merged", 0) for d in detailed),
                "merge_ok": all((d["merge"] or {}).get("ok", False) for d in detailed),
            },
            "mods": detailed,
        }
        self.final_report = final
        self._write_final_reports(final)
        return final

    def _write_final_reports(self, final):
        os.makedirs(self.work_root, exist_ok=True)
        _staged_write_json(os.path.join(self.work_root, "parity_report.json"), final)
        with open(os.path.join(self.work_root, "parity_report_ko.txt"), "w", encoding="utf-8") as f:
            f.write(_staged_report_text_ko(final))
        with open(os.path.join(self.work_root, "parity_report_ko.txt"), "a", encoding="utf-8") as f:
            f.write("\n")

    # ----- 전체 실행 -----
    def run(self, resume=None):
        self.stage_scan()
        self.stage_classify()
        self.stage_chunk()
        proc = self.stage_process(resume=resume)
        final = self.stage_merge_verify()
        final["process_summary"] = proc
        _staged_write_json(os.path.join(self.work_root, "parity_report.json"), final)
        with open(os.path.join(self.work_root, "parity_report_ko.txt"), "w", encoding="utf-8") as f:
            f.write(_staged_report_text_ko(final))
            f.write("\n")
        self.final_report = final
        return final


# ---------------------------------------------------------------------------
# 기본 규칙 처리기 (AI 없이/실패 시 폴백)
# ---------------------------------------------------------------------------
def _staged_default_rule_process(chunk, mod):
    """청크 1개를 규칙 기반으로 처리한 결과 dict 반환. ok=False 면 진행 없음."""
    files_out = []
    for f in chunk.get("files", []) or []:
        if not isinstance(f, dict):
            continue
        path = str(f.get("path") or "")
        kind = f.get("kind") or staged_file_kind(path)
        part = f.get("part")
        if f.get("oversized"):
            files_out.append({"path": path, "kind": kind, "status": "oversized_skipped",
                              "reason": f.get("reason") or "청크 한도 초과", "part": part})
            continue
        if f.get("parse_error"):
            files_out.append({"path": path, "kind": kind, "status": "broken_json",
                              "reason": f.get("parse_error"), "part": part})
            continue
        if kind == "lang":
            data = f.get("content")
            if not isinstance(data, dict):
                files_out.append({"path": path, "kind": kind, "status": "skipped", "reason": "언어 JSON 형식 아님"})
                continue
            entries = []
            for k, v in data.items():
                if isinstance(v, (str, int, float, bool)):
                    entries.append([str(k), str(v)])
            m = re.match(r"^assets/([^/]+)/lang/([^/]+)\.json$", path.lower())
            ns = m.group(1) if m else "mod"
            stem = re.sub(r"[^A-Za-z0-9_\-]", "_", path.rsplit("/", 1)[-1][:-5] if path.lower().endswith(".json") else path.rsplit("/", 1)[-1])
            out_rel = f"{_sanitize_fs_name(ns)}_{_sanitize_fs_name(stem)}.lang"
            files_out.append({"path": path, "kind": "lang", "status": "converted", "out_rel": out_rel,
                              "format": "bedrock_lang", "entries": entries, "part": part})
            continue
        if kind == "recipe":
            data = f.get("content")
            m = re.match(r"^data/([^/]+)/recipes?/([^/]+)\.json$", path.lower())
            ns = m.group(1) if m else "mod"
            stem = m.group(2) if m else path.rsplit("/", 1)[-1][:-5]
            recipe, reason, jtype = _convert_recipe(ns, stem, data)
            if recipe is None:
                files_out.append({"path": path, "kind": "recipe", "status": "skipped",
                                  "reason": reason or "변환 불가", "java_type": jtype, "part": part})
            else:
                files_out.append({"path": path, "kind": "recipe", "status": "converted", "java_type": jtype,
                                  "out_rel": f"recipes/{_sanitize_fs_name(stem)}.json",
                                  "bedrock_recipe": recipe, "part": part})
            continue
        if kind in ("model", "data_json", "asset_json"):
            content = f.get("content")
            if content is None and part is None:
                files_out.append({"path": path, "kind": kind, "status": "skipped", "reason": "내용 없음"})
                continue
            status = "normalized" if kind == "model" else "copied_for_review"
            files_out.append({"path": path, "kind": kind, "status": status, "content": content, "part": part})
            continue
        if kind == "texture":
            files_out.append({"path": path, "kind": "texture", "status": "converted",
                              "size": f.get("size", 0), "part": part})
            continue
        if kind == "sound":
            files_out.append({"path": path, "kind": "sound", "status": "listed",
                              "size": f.get("size", 0), "part": part})
            continue
        files_out.append({"path": path, "kind": kind, "status": "skipped", "reason": "변환 대상 아님", "part": part})
    return {"ok": True, "chunk_id": chunk.get("chunk_id"), "files": files_out,
            "chunk_bytes": chunk.get("total_bytes", 0), "rule": "default"}


# ---------------------------------------------------------------------------
# 한국어 요약/콘솔 출력
# ---------------------------------------------------------------------------
def _staged_report_text_ko(final):
    pre = final.get("prefilter_summary") or {}
    lines = []
    lines.append("=" * 68)
    lines.append(f"  PC 모드 단계별 변환 리포트 (StagedModPipeline {final.get('version')}) — {final.get('generated_at')}")
    lines.append("=" * 68)
    lines.append("")
    lines.append("■ 미리 걸러낸 모드 요약")
    lines.append(
        f"  전체 {pre.get('total', 0)}개 | 완전 가능(SUPPORTED) {pre.get('supported', 0)}개 | "
        f"부분 변환(PARTIAL_BEST_EFFORT) {pre.get('partial', 0)}개 | "
        f"즉시 건너뜀(UNSUPPORTED_SKIP) {pre.get('skipped_early', 0)}개 | 오류 {pre.get('errors', 0)}개"
    )
    lines.append(
        f"  절약한 예상 AI 호출: {pre.get('ai_calls_saved_estimate', 0)}회 · "
        f"절약한 예상 시간: {pre.get('time_saved_sec_estimate', 0)}초"
    )
    for m in pre.get("mods", []):
        tag = " (EARLY_SKIP)" if m.get("early_skip") else ""
        lines.append(f"  · {m.get('jar_file')}: {m.get('verdict')}{tag} — {m.get('reason_summary', '')}")
    lines.append("")
    lines.append("■ 모드별 상세")
    for d in final.get("mods", []):
        lines.append("-" * 68)
        lines.append(f"[{d.get('jar_file')}]  판정: {d.get('verdict')} ({d.get('verdict_ko')})")
        lines.append(f"  · 상태: {d.get('status')} | 파일 {d.get('file_count')}개 / 클래스 {d.get('class_count')}개 / "
                     f"해제 용량 {(d.get('total_uncompressed') or 0) / (1024 * 1024):.2f}MB | 스캔 {d.get('scan_ms')}ms")
        lines.append(f"  · 무거운 모드: {'예' if d.get('heavy') else '아니오'}"
                     + (f" ({', '.join(d.get('heavy_reasons', []))})" if d.get('heavy_reasons') else ""))
        if d.get("early_skip"):
            lines.append("  · EARLY_SKIP: 청크 분할/AI 호출/자산 추출을 하지 않고 즉시 건너뛰었습니다.")
        else:
            lines.append(f"  · 청크: 총 {d.get('chunk_count')}개 | 이번 실행 처리 {d.get('processed_chunks')}개 | "
                         f"완료 누적 {d.get('completed_chunks')}개 | 이어하기로 건너뜀 {d.get('skipped_completed_chunks')}개 | 남음 {d.get('queue_remaining')}개")
            lines.append(f"  · AI 호출 {d.get('ai_calls')}회 / 실패 {d.get('ai_failures')}회 / 청크 재분할 {d.get('resplit_count')}회 / 규칙 폴백 {d.get('fallback_chunks')}개")
        rp = d.get("merge") or {}
        if rp.get("skipped"):
            lines.append("  · 병합: 건너뜀(EARLY_SKIP)")
        elif rp:
            lines.append(f"  · 병합: 파일 {rp.get('files_merged', 0)}개 (언어 {rp.get('lang_files', 0)} · 레시피 {rp.get('recipes_written', 0)} · "
                         f"모델 {rp.get('models_written', 0)} · 데이터 {rp.get('data_written', 0)} · 텍스처 {rp.get('textures_copied', 0)}) | "
                         f"중복 키 {len(rp.get('duplicate_keys', []))} · 깨진 JSON {len(rp.get('broken_json', []))}")
            for issue in (rp.get("issues") or [])[:5]:
                lines.append("    ! " + str(issue))
        for reason in d.get("reasons", []):
            lines.append("  · 사유: " + reason)
        for err in d.get("process_errors", [])[:5]:
            lines.append("  · 처리 메모: " + str(err))
    lines.append("")
    lines.append("■ 다음 단계")
    lines.append("  · 중단/안전 정지된 모드는 같은 명령에 --resume 을 붙여 완료된 청크를 건너뛰고 이어서 처리합니다.")
    lines.append("  · UNSUPPORTED_SKIP 모드는 Bedrock 자동 변환이 불가능한 항목이 대부분이므로 시간을 더 쓰지 않습니다.")
    lines.append("  · PARTIAL_BEST_EFFORT 모드는 불가 항목(3D/셰이더/네이티브/코드)을 제외한 리소스만 최대한 변환한 결과입니다.")
    lines.append(f"  · 상태: {final.get('status')}")
    return "\n".join(lines)


def _staged_format_cli_summary(final):
    pre = final.get("prefilter_summary") or {}
    lines = []
    lines.append("=" * 68)
    lines.append(f"[StagedModPipeline {final.get('version')}] 상태: {final.get('status')} · 모드 {pre.get('total', 0)}개")
    lines.append(
        f"■ 미리 걸러낸 모드 요약: 완전 가능 {pre.get('supported', 0)} | 부분 변환 {pre.get('partial', 0)} | "
        f"즉시 건너뜀 {pre.get('skipped_early', 0)} | 오류 {pre.get('errors', 0)}"
    )
    lines.append(
        f"  절약한 예상 AI 호출 {pre.get('ai_calls_saved_estimate', 0)}회 · 예상 시간 {pre.get('time_saved_sec_estimate', 0)}초"
    )
    for m in pre.get("mods", []):
        tag = " (EARLY_SKIP)" if m.get("early_skip") else ""
        lines.append(f"  - {m.get('jar_file')}: {m.get('verdict')}{tag} — {m.get('reason_summary', '')}")
    lines.append("■ 처리 현황")
    for d in final.get("mods", []):
        lines.append(
            f"  - {d.get('jar_file')}: {d.get('status')} | 청크 {d.get('completed_chunks')}/{d.get('chunk_count')} 완료"
            f" (이번 처리 {d.get('processed_chunks')} · 건너뜀 {d.get('skipped_completed_chunks')}) | "
            f"AI {d.get('ai_calls')}회 · 재분할 {d.get('resplit_count')} · 폴백 {d.get('fallback_chunks')}"
        )
    totals = final.get("totals") or {}
    lines.append(
        f"■ 합계: 처리 청크 {totals.get('processed_chunks', 0)} · 완료 청크 {totals.get('completed_chunks', 0)} · "
        f"병합 파일 {totals.get('files_merged', 0)} · 병합 검증 {'통과' if totals.get('merge_ok') else '문제 있음'}"
    )
    lines.append("리포트: " + os.path.join(final.get("_work_root", ""), "parity_report.json") if final.get("_work_root") else "")
    return "\n".join(l for l in lines if l != "")


# ---------------------------------------------------------------------------
# CLI(--staged) 용 AI 함수 구성 + 실행 진입점
# ---------------------------------------------------------------------------
def _staged_cli_build_ai_fn(args):
    """--staged-ai 일 때 기존 제공자 설정(--ai-provider/--ai-model/환경변수)으로 AI 호출 함수를 만든다."""
    provider = (getattr(args, "ai_provider", None) or "").strip().lower() or _detect_provider_from_env() or _find_ollama_env()
    if not provider or provider not in AI_PROVIDERS:
        return None, "AI 제공자/키를 찾지 못해 규칙 기반 처리만 합니다."
    cfg_p = AI_PROVIDERS[provider]
    api_key = os.environ.get(cfg_p["env_key"], "").strip()
    if not api_key and not cfg_p.get("optional_key"):
        return None, f"{provider} API 키({cfg_p['env_key']})가 없어 규칙 기반 처리만 합니다."
    base_url = os.environ.get(cfg_p["env_base"], "").strip() or cfg_p["default_base"]
    base_url, problem = _check_ai_base_url(base_url, provider, cfg_p["env_base"])
    if problem:
        return None, problem
    model = (getattr(args, "ai_model", None) or os.environ.get(cfg_p["env_model"], "")).strip() or cfg_p["default_model"]
    timeout_val = _resolve_ai_timeout(getattr(args, "ai_timeout", None), False)
    ai_cfg = {
        "provider": provider, "api_key": api_key, "model": model, "base": base_url, "timeout": timeout_val,
        "max_tokens": getattr(args, "ai_max_tokens", -1), "prompt_limit": getattr(args, "ai_prompt_limit", -1),
        "max_retries": getattr(args, "ai_max_retries", -1), "budget": getattr(args, "ai_budget", "auto") or "auto",
        "output_mode": getattr(args, "ai_output_mode", "full") or "full", "budget_effective": "medium",
        "nocap": False, "no_stall_stop": bool(getattr(args, "no_stall_stop", False)), "pipeline": True,
    }

    def _ai_fn(prompt):
        return _call_ai_provider(ai_cfg, prompt)

    return _ai_fn, f"{provider} / {model}"


def run_staged_cli(args):
    """_cli 에서 --staged 일 때 호출하는 진입점."""
    base = BASE_DIR
    jar_paths = list(getattr(args, "staged_jar", None) or []) or None
    ai_fn = None
    ai_notice = None
    if getattr(args, "staged_ai", False):
        ai_fn, ai_notice = _staged_cli_build_ai_fn(args)
    else:
        ai_notice = "--staged-ai 미지정 → AI API 없이 규칙 기반 처리만 합니다."
    pipe = StagedModPipeline(
        base_dir=base, jar_paths=jar_paths, work_dir=getattr(args, "staged_work_dir", None),
        chunk_max_bytes=(getattr(args, "staged_chunk_bytes", None) or STAGED_CHUNK_MAX_BYTES_DEFAULT),
        chunk_max_files=(getattr(args, "staged_chunk_files", None) or STAGED_CHUNK_MAX_FILES_DEFAULT),
        ai_fn=ai_fn, resume=bool(getattr(args, "resume", False)),
        stop_after_chunks=getattr(args, "staged_stop_after", None),
    )
    final = pipe.run(resume=bool(getattr(args, "resume", False)))
    final["_work_root"] = pipe.work_root
    print(_staged_format_cli_summary(final))
    if ai_notice:
        print("[AI] " + ai_notice)
    return final


def _cli(argv=None):
    parser = argparse.ArgumentParser(
        description="PC 모드(.jar)를 분석해 변환 가능한 자산만 초안으로 추출하고 호환/대체 방안 리포트를 만듭니다. "
                    "--ai-rebuild 를 주면 AI API로 Paper 플러그인/애드온 재구현 초안도 생성합니다(선택)."
    )
    parser.add_argument(
        "--sync-geyser",
        action="store_true",
        help="생성된 *_RP_draft.mcpack 만 server/plugins/Geyser-Spigot/packs/ 로 복사 (BP 초안은 제외)",
    )
    parser.add_argument("--no-prompt", action="store_true", help="대화형 질문 없이 실행")
    parser.add_argument(
        "--ai-rebuild",
        action="store_true",
        help="선택: AI API(gemini/deepseek/openai/claude/ollama/lmstudio)로 5단계 재구현 파이프라인 초안 생성. 기본 비활성",
    )
    parser.add_argument("--ai-provider", choices=["gemini", "deepseek", "openai", "claude", "ollama", "lmstudio"], default=None,
                        help="AI 제공자 (ollama/lmstudio: 로컬 LLM, 키 불필요 / claude: ANTHROPIC_API_KEY)")
    parser.add_argument("--ai-model", default=None, help="AI 모델 이름 (기본값은 제공자별 기본 모델)")
    parser.add_argument("--ai-timeout", type=int, default=None,
                        help="AI API 타임아웃(초). 미지정 시 일반 120초, 로컬 LLM no-cap 1800초(긴 생성 대비)")
    parser.add_argument("--ai-prompt-limit", type=int, default=-1,
                        help="AI 프롬프트 최대 글자 수. 0=무제한(자르지 않음), -1=자동(로컬 LLM no-cap=무제한 · 유료=예산별)")
    parser.add_argument("--ai-max-retries", type=int, default=-1,
                        help="검증 실패 재시도 상한. 0=무제한(오류가 바뀌면 계속, 동일 오류 3회 연속이면 STALLED_IDENTICAL_ERROR 로 안전 중단), -1=예산별 기본")
    parser.add_argument("--ai-max-tokens", type=int, default=-1,
                        help="출력 토큰 상한. 0=상한 생략(로컬 OpenAI 호환 권장), -1=자동(로컬 no-cap=생략 · 유료=8192)")
    parser.add_argument("--no-stall-stop", action="store_true",
                        help="무제한 재시도의 동일 오류 3회 연속 안전 정지(STALLED_IDENTICAL_ERROR)를 끔(권장하지 않음)")
    parser.add_argument("--ai-pipeline", dest="ai_pipeline", action="store_true", default=True,
                        help="5단계 분할 파이프라인 실행 (기본값: 켜짐)")
    parser.add_argument("--no-ai-pipeline", dest="ai_pipeline", action="store_false",
                        help="5단계 파이프라인 대신 기존 단일 호출(레거시) 사용")
    parser.add_argument("--ai-budget", choices=["auto", "low", "medium", "high", "adaptive", "unlimited"], default="auto",
                        help="토큰 예산/탐색 강도 모드 (auto: 로컬 LLM=unlimited, 유료 API=medium)")
    parser.add_argument("--ai-light-provider", default=None, help="복합 라우팅: 가벼운 단계(Gate0/Stage1 요약/RP·Geyser JSON)용 AI 제공자")
    parser.add_argument("--ai-light-model", default=None, help="복합 라우팅: light 모델 이름")
    parser.add_argument("--ai-strong-provider", default=None, help="복합 라우팅: 어려운 단계(JS/Paper Java/재수정)용 AI 제공자")
    parser.add_argument("--ai-strong-model", default=None, help="복합 라우팅: strong 모델 이름")
    parser.add_argument("--ai-output-mode", choices=["full", "rp-mapping", "paper-plugin", "bedrock-addon", "geyser-extension"],
                        default="full", help="출력 모드: full(전체 통합 A~E) | rp-mapping(리소스팩+매핑) | paper-plugin(Paper 플러그인) | "
                                             "bedrock-addon(Bedrock JS) | geyser-extension(Geyser Extension 스캐폴드)")
    parser.add_argument("--staged", action="store_true",
                        help="v2 단계별 청크 파이프라인 실행(초고속 사전 판별 + 청크/체크포인트/--resume + 병합 검증). "
                             "UNSUPPORTED_SKIP 모드는 AI 호출 전에 즉시 건너뜁니다.")
    parser.add_argument("--resume", action="store_true",
                        help="--staged: checkpoint.json 에서 완료된 청크를 건너뛰고 이어하기")
    parser.add_argument("--staged-jar", action="append", default=None,
                        help="--staged: 분석할 .jar 경로(여러 번 지정 가능). 미지정 시 java_mods/*.jar")
    parser.add_argument("--staged-chunk-bytes", type=int, default=None,
                        help="--staged: 청크 1개 최대 바이트(기본 49152)")
    parser.add_argument("--staged-chunk-files", type=int, default=None,
                        help="--staged: 청크 1개 최대 파일 수(기본 40)")
    parser.add_argument("--staged-stop-after", type=int, default=None,
                        help="--staged: N개 청크 처리 후 중단(체크포인트 저장, 테스트/부분 실행용)")
    parser.add_argument("--staged-work-dir", default=None, help="--staged: 작업/리포트 폴더(기본 bedrock_addons_out/_staged_pipeline)")
    parser.add_argument("--staged-ai", action="store_true",
                        help="--staged: AI API(--ai-provider/--ai-model/키 환경변수)로 청크 보강")
    args = parser.parse_args(argv)
    if getattr(args, "staged", False):
        return run_staged_cli(args)
    interactive = (not args.no_prompt) and bool(getattr(sys.stdin, "isatty", lambda: False)())
    sync = bool(args.sync_geyser)
    ai = bool(args.ai_rebuild)
    provider = args.ai_provider
    if interactive and not sync:
        try:
            ans = input(
                "생성된 리소스팩 초안(*_RP_draft.mcpack)을 Geyser packs 폴더(server/plugins/Geyser-Spigot/packs)로 복사할까요? [y/N]: "
            ).strip().lower()
            if ans in ("y", "yes", "ㅛ"):
                sync = True
        except (EOFError, KeyboardInterrupt, OSError):
            pass
    if interactive and not ai:
        try:
            ans = input(
                "AI API로 재구현 초안(Paper 플러그인 뼈대·계획)도 생성할까요? API 키가 필요하며 초안은 미검증입니다. [y/N]: "
            ).strip().lower()
            if ans in ("y", "yes", "ㅛ"):
                ai = True
        except (EOFError, KeyboardInterrupt, OSError):
            pass
    if ai and not provider and interactive:
        detected = _detect_provider_from_env() or _find_ollama_env()
        try:
            ans = input(
                "AI 제공자를 고르세요 [1] gemini [2] deepseek [3] openai [4] ollama [5] claude [6] lmstudio"
                + (f" (Enter={detected})" if detected else " (Enter=gemini)") + ": "
            ).strip().lower()
        except (EOFError, KeyboardInterrupt, OSError):
            ans = ""
        mapping = {
            "1": "gemini", "2": "deepseek", "3": "openai", "4": "ollama", "5": "claude", "6": "lmstudio",
            "gemini": "gemini", "deepseek": "deepseek", "openai": "openai", "ollama": "ollama",
            "claude": "claude", "lmstudio": "lmstudio", "local": "ollama",
        }
        provider = mapping.get(ans) or detected or "gemini"
    return main(
        sync_geyser=sync,
        interactive=interactive,
        ai_rebuild=ai,
        ai_provider=provider,
        ai_model=args.ai_model,
        ai_timeout=args.ai_timeout,
        ai_pipeline=bool(args.ai_pipeline),
        ai_budget=args.ai_budget,
        ai_light_provider=args.ai_light_provider,
        ai_light_model=args.ai_light_model,
        ai_strong_provider=args.ai_strong_provider,
        ai_strong_model=args.ai_strong_model,
        ai_output_mode=args.ai_output_mode,
        ai_prompt_limit=args.ai_prompt_limit,
        ai_max_retries=args.ai_max_retries,
        ai_max_tokens=args.ai_max_tokens,
        no_stall_stop=bool(args.no_stall_stop),
    )


if __name__ == "__main__":
    try:
        _cli()
    except (
        OSError,
        ValueError,
        KeyError,
        zipfile.BadZipFile,
        UnicodeError,
        RuntimeError,
        TypeError,
        AttributeError,
        ImportError,
    ) as exc:
        err_file, diag = _save_error_report(BASE_DIR, "fatal", str(exc), tb_text=traceback.format_exc())
        print(f"[치명적 오류] 리포트 저장됨: logs/error_reports/{err_file or '(저장 실패)'}")
        if diag and error_advisor is not None:
            print(error_advisor.format_diagnosis_text(diag))
        sys.exit(1)
