"""PC 모드(.jar, Fabric/Quilt/Forge/NeoForge) 분석·자산 추출·호환 리포트 도구 (v12.3).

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
import sys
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

TOOL_VERSION = "v12.3"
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
        if ai.get("status") == "ok":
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
}
AI_PROVIDER_ORDER = ("gemini", "deepseek", "openai", "ollama")
AI_MAX_FILES = 40
AI_MAX_FILE_CHARS = 200_000
AI_MAX_TOTAL_CHARS = 1_000_000
AI_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
AI_PROMPT_CHAR_LIMIT = 12_000
AI_MAX_PATH_DEPTH = 8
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
    def __init__(self, message, status=None, provider=None):
        super().__init__(message)
        self.status = status
        self.provider = provider


def _redact_secret(text, secret):
    out = "" if text is None else str(text)
    if secret:
        out = out.replace(secret, "***REDACTED***")
    out = re.sub(r"(?i)(x-goog-api-key|authorization|api[_-]?key)\s*[:=]\s*\S+", r"\1: ***REDACTED***", out)
    return out


def _http_error_guidance(status, provider, env_key):
    table = {
        400: "AI API 요청 형식이 거부되었습니다(400). 모델 이름/요청 설정을 확인하세요.",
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


def _post_ai_json(url, headers, payload, timeout, api_key, provider, env_key):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    hdrs = dict(headers)
    hdrs["Content-Type"] = "application/json"
    hdrs.setdefault("Accept", "application/json")
    req = urllib.request.Request(url, data=body, headers=hdrs, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read(AI_MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as he:
        status = int(getattr(he, "code", 0) or 0)
        try:
            detail = he.read(2048)
        except OSError:
            detail = b""
        except ValueError:
            detail = b""
        snippet = _redact_secret(detail.decode("utf-8", errors="replace").strip(), api_key)[:240]
        msg = _http_error_guidance(status, provider, env_key)
        if snippet:
            msg += f" | 응답: {snippet}"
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
    text = (text or "").strip()
    if not text:
        raise AiApiError(
            f"[{provider}] 응답에 텍스트가 없습니다(모델 {model}). 응답 형식/모델 이름을 확인하세요.", provider=provider
        )
    return text


def _call_gemini(api_key, prompt, model, base, timeout):
    cfg = AI_PROVIDERS["gemini"]
    base = (base or cfg["default_base"]).rstrip("/")
    root = base if base.endswith("/v1beta") else base + "/v1beta"
    candidates = []
    for m in [model] + cfg["fallback_models"]:
        if m and m not in candidates:
            candidates.append(m)
    attempts = []
    last_err = None
    for idx, m in enumerate(candidates):
        if not isinstance(m, str) or not re.match(r"^[A-Za-z0-9._:/@-]+$", m):
            attempts.append({"model": str(m)[:60], "status": "invalid"})
            last_err = AiApiError(f"[gemini] 모델 이름에 허용되지 않은 문자가 있습니다: {str(m)[:60]}", provider="gemini")
            continue
        url = f"{root}/models/{quote(m, safe='')}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": AI_SYSTEM_PROMPT}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 8192},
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


def _call_chat_provider(provider, api_key, prompt, model, base, timeout):
    cfg = AI_PROVIDERS[provider]
    base = (base or cfg["default_base"]).rstrip("/")
    url = base + "/chat/completions"
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": AI_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "stream": False,
    }
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    data = _post_ai_json(url, headers, payload, timeout, api_key, provider, cfg["env_key"])
    text = _extract_chat_text(data, provider, model)
    return text, model, [{"model": model, "status": "ok"}]


def _call_ai_provider(ai_cfg, prompt):
    provider = ai_cfg["provider"]
    if provider == "gemini":
        return _call_gemini(ai_cfg["api_key"], prompt, ai_cfg["model"], ai_cfg.get("base"), ai_cfg["timeout"])
    if provider in ("deepseek", "openai", "ollama"):
        return _call_chat_provider(provider, ai_cfg["api_key"], prompt, ai_cfg["model"], ai_cfg.get("base"), ai_cfg["timeout"])
    raise AiApiError(f"지원하지 않는 AI 제공자: {provider} (지원: gemini, deepseek, openai, ollama)", provider=provider)


def _detect_provider_from_env():
    # ollama 는 키가 필요 없어 자동 감지 대상에서 제외합니다(실수로 로컬 호출하지 않도록 명시 선택).
    for p in ("gemini", "deepseek", "openai"):
        if os.environ.get(AI_PROVIDERS[p]["env_key"], "").strip():
            return p
    return None


def _find_ollama_env():
    if os.environ.get("OLLAMA_BASE_URL", "").strip() or os.environ.get("OLLAMA_MODEL", "").strip():
        return "ollama"
    return None


def _http_get_json(url, timeout):
    """로컬 LLM 모델 목록 조회용 GET (실패해도 예외 대신 (None, 오류문자열) 반환)."""
    req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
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


def _resolve_local_model(base_url, timeout, interactive, explicit_model):
    """ollama 모델명 결정: 직접 지정 > 실행 중(/api/ps) > 설치됨(/api/tags) > OpenAI /models > 기본값."""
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
        info["model"] = AI_PROVIDERS["ollama"]["default_model"]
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


def _build_ai_prompt(summary):
    import copy as _copy
    data = _copy.deepcopy(summary)
    drop_order = ["class_string_clues", "class_samples", "packages"]

    def _size(obj):
        return len(json.dumps(obj, ensure_ascii=False, indent=1))

    # 1) 단서 제거 순서로 크기 줄이기
    for key in drop_order:
        if _size(data) <= AI_PROMPT_CHAR_LIMIT:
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
    while _size(data) > AI_PROMPT_CHAR_LIMIT and guard < 40:
        guard += 1
        shrunk = False
        for sect, key in list_paths:
            val = data.get(sect, {}).get(key)
            if isinstance(val, list) and len(val) > 1:
                data[sect][key] = val[: max(1, len(val) // 2)]
                shrunk = True
                if _size(data) <= AI_PROMPT_CHAR_LIMIT:
                    break
        if not shrunk:
            break
    summary_json = json.dumps(data, ensure_ascii=False, indent=1)
    if len(summary_json) > AI_PROMPT_CHAR_LIMIT:
        summary_json = summary_json[:AI_PROMPT_CHAR_LIMIT]
    prompt = (
        "아래는 PC 모드(.jar)를 분석한 구조·메타데이터·추출 자산 요약입니다. "
        "(*.class 바이트코드 원본은 전송하지 않았고, 문자열 단서 일부만 포함됩니다.)\n"
        "이 모드를 PaperMC 서버(plugins/, Geyser 크로스플레이)에서 재구현하기 위한 '초안'을 "
        "위 시스템 지시의 스키마에 맞는 fenced ```json 코드 블록 하나로만 반환하세요.\n\n"
        "=== 모드 분석 요약 (JSON) ===\n" + summary_json + "\n=== 끝 ===\n"
    )
    return prompt[: AI_PROMPT_CHAR_LIMIT + 1500]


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
    draft_rel = (mod["outputs"]["folder"].rstrip("/") + "/ai_rebuild_draft")
    draft_dir = os.path.join(base, *draft_rel.split("/"))
    summary = _build_mod_ai_summary(mod)
    prompt = _build_ai_prompt(summary)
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
# main
# ---------------------------------------------------------------------------
def main(base_dir=None, sync_geyser=False, interactive=False, ai_rebuild=False,
         ai_provider=None, ai_model=None, ai_api_key=None, ai_timeout=120):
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
    ai_failed = 0
    ai_model_source = None
    ai_local_info = None
    if ai_requested and mods:
        provider = (ai_provider or "").strip().lower() or _detect_provider_from_env() or _find_ollama_env()
        if not provider:
            ai_notice = (
                "AI 제공자/API 키를 찾지 못했습니다. 환경변수 GEMINI_API_KEY, DEEPSEEK_API_KEY, OPENAI_API_KEY 중 "
                "하나를 설정하거나 대화형 실행에서 키를 입력하세요. 로컬 LLM은 --ai-provider ollama 로 선택할 수 있습니다(키 불필요). (기존 자산 추출 결과는 그대로 보존됩니다)"
            )
        elif provider not in AI_PROVIDERS:
            ai_notice = f"알 수 없는 AI 제공자 '{provider}'. 지원: gemini, deepseek, openai, ollama (기존 자산 추출 결과는 보존됩니다)"
        else:
            cfg_p = AI_PROVIDERS[provider]
            optional_key = bool(cfg_p.get("optional_key"))
            api_key = (ai_api_key or os.environ.get(cfg_p["env_key"], "")).strip()
            if not api_key and interactive and not optional_key:
                api_key = _prompt_api_key(provider)
            if not api_key and not optional_key:
                ai_notice = (
                    f"{provider} API 키가 없습니다. 환경변수 {cfg_p['env_key']} 를 설정하거나 대화형 실행에서 키를 입력하세요. "
                    "(기존 자산 추출 결과는 그대로 보존됩니다)"
                )
            else:
                explicit_model = (ai_model or os.environ.get(cfg_p["env_model"], "")).strip()
                base_url = os.environ.get(cfg_p["env_base"], "").strip() or cfg_p["default_base"]
                base_url, base_url_problem = _check_ai_base_url(base_url, provider, cfg_p["env_base"])
                if base_url_problem:
                    ai_notice = base_url_problem + " (기존 자산 추출 결과는 그대로 보존됩니다)"
                else:
                    if provider == "ollama":
                        local = _resolve_local_model(base_url, ai_timeout, interactive, explicit_model)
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
                    ai_cfg = {"provider": provider, "api_key": api_key, "model": model, "base": base_url, "timeout": ai_timeout}
                    ai_provider_used = provider
                    ai_model_used = model
                    for m in mods:
                        ai_res = _run_ai_for_mod(base, m, ai_cfg)
                        ai_res["model_source"] = ai_model_source
                        m["ai_rebuild"] = ai_res
                        if ai_res.get("status") == "ok":
                            ai_ok += 1
                        else:
                            ai_failed += 1
                        ai_results.append({
                            "mod_id": m["mod_id"],
                            "folder_name": m["folder_name"],
                            "status": ai_res.get("status"),
                            "model": ai_res.get("model"),
                            "files_written": ai_res.get("files_written", []),
                            "files_skipped": [s.get("path") for s in ai_res.get("files_skipped", [])],
                            "error": ai_res.get("error"),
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
            lines.append("· API 키 없음(로컬 LLM)" if ai_provider_used == "ollama" else "· API 키는 리포트/로그/파일에 저장되지 않습니다.")
            lines.append(f"· 결과: 생성 완료 {ai_ok}개, 실패 {ai_failed}개")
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
            lines.append("· AI 재구현 초안: 건너뜀(제공자/키 없음 또는 오류 안내 확인)")
        else:
            lines.append(f"· AI 재구현 초안: 제공자 {ai_provider_used}, 생성 완료 {ai_ok}개, 실패 {ai_failed}개")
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
            "failed": ai_failed,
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
    print(f"[요약] {summary}")
    return summary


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
        help="선택: AI API(gemini/deepseek/openai/ollama 로컬 LLM)로 재구현 초안 생성. 기본 비활성",
    )
    parser.add_argument("--ai-provider", choices=["gemini", "deepseek", "openai", "ollama"], default=None,
                        help="AI 제공자 (ollama: 로컬 LLM OpenAI 호환 엔드포인트, 키 불필요)")
    parser.add_argument("--ai-model", default=None, help="AI 모델 이름 (기본값은 제공자별 기본 모델)")
    parser.add_argument("--ai-timeout", type=int, default=120, help="AI API 타임아웃(초)")
    args = parser.parse_args(argv)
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
                "AI 제공자를 고르세요 [1] gemini [2] deepseek [3] openai [4] ollama(로컬 LLM, 키 불필요)"
                + (f" (Enter={detected})" if detected else " (Enter=gemini)") + ": "
            ).strip().lower()
        except (EOFError, KeyboardInterrupt, OSError):
            ans = ""
        mapping = {
            "1": "gemini", "2": "deepseek", "3": "openai", "4": "ollama",
            "gemini": "gemini", "deepseek": "deepseek", "openai": "openai", "ollama": "ollama",
            "local": "ollama", "lmstudio": "ollama",
        }
        provider = mapping.get(ans) or detected or "gemini"
    return main(
        sync_geyser=sync,
        interactive=interactive,
        ai_rebuild=ai,
        ai_provider=provider,
        ai_model=args.ai_model,
        ai_timeout=max(5, int(args.ai_timeout or 120)),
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
