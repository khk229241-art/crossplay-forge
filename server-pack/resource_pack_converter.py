"""Java 리소스팩(.zip) -> Bedrock 리소스팩(.mcpack) 변환기 (v12.2).

v12 변경점
- 패키지 v12.2에 맞춰 버전 표기를 정리하고 오류 안내 문구를 다듬었습니다. (변환 로직·옵션 호환 유지)

v11 기능
- textures / lang(*.json -> texts/*.lang) / sounds(sounds.json -> sounds/sound_definitions.json 초안) 변환 추가
- pack_icon.png 자동 준비(pack.png 우선, 없으면 icon 파일 사용)
- --sync-geyser 옵션: 생성된 .mcpack 을 server/plugins/Geyser-Spigot/packs/ 로 복사
- Geyser config.yml 은 자동 수정하지 않고 필요한 키만 점검해 리포트에 안내
  (공식 문서: https://geysermc.org/wiki/geyser/packs/ , GeyserConfig.java gameplay.*)
"""
import argparse
import json
import os
import platform
import re
import shutil
import sys
import tempfile
import traceback
import uuid
import zipfile
from datetime import datetime

if getattr(sys, "frozen", False):
    # PyInstaller onefile: __file__ points inside the temporary _MEIPASS extraction dir.
    # Keep all runtime data (logs/, server/, backups/, HTML, config) next to the .exe.
    BASE_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)
try:
    import error_advisor
except ImportError:
    # 선택 모듈(error_advisor.py) 누락 시 자동 진단 없이 기본 변환만 수행합니다.
    error_advisor = None

JAVA_DIR = os.path.join(BASE_DIR, "java_packs")
BEDROCK_DIR = os.path.join(BASE_DIR, "bedrock_packs")
LOGS_DIR = os.path.join(BASE_DIR, "logs")
ERROR_REPORT_DIR = os.path.join(LOGS_DIR, "error_reports")
REPORT_FILE = os.path.join(BASE_DIR, "conversion_report.txt")
GEYSER_DIR = os.path.join(BASE_DIR, "server", "plugins", "Geyser-Spigot")
GEYSER_PACKS_DIR = os.path.join(GEYSER_DIR, "packs")
GEYSER_CONFIG_YML = os.path.join(GEYSER_DIR, "config.yml")

# Geyser 공식 문서/기본 config.yml 기준 gameplay 섹션 키 (자동 수정하지 않고 점검만 함)
GEYSER_EXPECTED_KEYS = [
    ("enable-integrated-pack", "Geyser 내장 리소스팩(GeyserIntegratedPack) 제공 여부. 기본값 true"),
    ("force-resource-packs", "Bedrock 클라이언트가 리소스팩을 거부하지 못하도록 강제. 기본값 true(최신 기본 config 기준)"),
    ("enable-custom-content", "Geyser 커스텀 아이템/블록/매핑 사용 여부. 모드 아이템 매핑을 쓰려면 true 필요"),
]

TEXTURE_EXTS = (".png", ".jpg", ".jpeg", ".tga")
SOUND_EXTS = (".ogg", ".wav", ".fsb", ".mp3")
MAX_MEMBER_BYTES = 64 * 1024 * 1024  # 단일 파일 안전 상한(압축 폭탄 방지)


class UnsafeArchiveError(ValueError):
    """압축 내부에 상위 경로(../) 등 안전하지 않은 항목이 있을 때."""


def _write_converter_log(lines, log_name=None):
    os.makedirs(LOGS_DIR, exist_ok=True)
    fname = log_name or f"converter_{datetime.now().strftime('%Y-%m-%d')}.txt"
    log_path = os.path.join(LOGS_DIR, fname)
    with open(log_path, "a", encoding="utf-8", errors="replace") as f:
        f.write("\n".join(lines) + "\n\n")
    return log_path


def _warn_log(message):
    """치명적이지 않은 경고를 변환 로그에 남기고, 로그 기록마저 실패하면 stderr로 알립니다."""
    try:
        _write_converter_log([f"[경고] {message}"])
    except OSError as log_err:
        print(f"[경고] {message} (로그 기록 실패: {type(log_err).__name__}: {log_err})", file=sys.stderr)


def _save_converter_error(tag, summary, tb_text=None, extra_lines=None):
    os.makedirs(ERROR_REPORT_DIR, exist_ok=True)
    now = datetime.now()
    base_stem = f"error_{now.strftime('%Y%m%d_%H%M%S_%f')[:19]}_converter_{tag}"
    fname = base_stem + ".txt"
    fpath = os.path.join(ERROR_REPORT_DIR, fname)
    n = 2
    while os.path.exists(fpath):
        fname = f"{base_stem}_{n}.txt"
        fpath = os.path.join(ERROR_REPORT_DIR, fname)
        n += 1

    diag = None
    if error_advisor is not None:
        diag = error_advisor.diagnose_error(
            f"{summary}\n{tb_text or ''}", tag=f"converter_{tag}"
        )

    lines = [
        "====================================================================",
        "  리소스팩 변환기 (resource_pack_converter.py v12.2) 자동 오류 리포트",
        "====================================================================",
        f"발생 시각 : {now.strftime('%Y-%m-%d %H:%M:%S')}",
        f"OS / Py   : {platform.platform()} / {sys.version.splitlines()[0]}",
        f"요약 내용 : {summary}",
        "",
    ]
    if diag:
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
    with open(fpath, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    return fname, diag


def safe_extract(zf, dst_dir):
    for member in zf.namelist():
        norm = os.path.normpath(member)
        if norm.startswith("..") or os.path.isabs(norm):
            raise UnsafeArchiveError(f"안전하지 않은 경로 감지: {member}")
    zf.extractall(dst_dir)


def _locale_name(stem):
    """ko_kr -> ko_KR, en_us -> en_US (Bedrock texts 파일 이름 규칙)."""
    low = stem.lower()
    if low == "en_pt":
        return "en_PT"
    parts = low.split("_")
    if len(parts) == 2 and len(parts[0]) == 2 and len(parts[1]) == 2:
        return f"{parts[0]}_{parts[1].upper()}"
    return stem


def _build_manifest(pack_name, desc):
    return {
        "format_version": 2,
        "header": {
            "name": pack_name,
            "description": desc,
            "uuid": str(uuid.uuid4()),
            "version": [1, 0, 0],
            "min_engine_version": [1, 20, 0],
        },
        "modules": [
            {
                "type": "resources",
                "uuid": str(uuid.uuid4()),
                "version": [1, 0, 0],
            }
        ],
    }


def _prepare_pack_icon(pack_dir, bedrock_root):
    """pack.png -> pack_icon.png. 없으면 패키지 아이콘을 256x256(가능하면)으로 만들어 씁니다."""
    pack_icon = os.path.join(pack_dir, "pack.png")
    dst = os.path.join(bedrock_root, "pack_icon.png")
    if os.path.isfile(pack_icon) and os.path.getsize(pack_icon) > 0:
        shutil.copy2(pack_icon, dst)
        return "pack.png 복사"
    src = os.path.join(BASE_DIR, "icon-512.png")
    if not os.path.isfile(src):
        src = os.path.join(BASE_DIR, "icon-192.png")
    if not os.path.isfile(src):
        return "없음(아이콘 파일을 찾지 못함)"
    try:
        from PIL import Image  # type: ignore  # 선택 패키지(pillow)
        with Image.open(src) as img:
            img.convert("RGBA").resize((256, 256)).save(dst, format="PNG")
        return f"{os.path.basename(src)} -> 256x256 리사이즈"
    except ImportError:
        shutil.copy2(src, dst)
        return f"{os.path.basename(src)} 원본 복사(pillow 미설치)"
    except (OSError, ValueError) as exc:
        _warn_log(f"pack_icon 생성 실패, 원본 복사로 대체: {type(exc).__name__}: {exc}")
        try:
            shutil.copy2(src, dst)
            return f"{os.path.basename(src)} 원본 복사(리사이즈 실패)"
        except OSError:
            return "없음(아이콘 복사 실패)"


def _convert_textures(pack_dir, bedrock_root, stats, pack_name):
    """assets/*/textures/** 복사 + item_texture.json / terrain_texture.json 초안 생성."""
    assets_dir = os.path.join(pack_dir, "assets")
    if not os.path.isdir(assets_dir):
        return
    item_data = {}
    terrain_data = {}
    for ns in sorted(os.listdir(assets_dir)):
        tex_root = os.path.join(assets_dir, ns, "textures")
        if not os.path.isdir(tex_root):
            continue
        for root, _, files in os.walk(tex_root):
            for fn in sorted(files):
                low = fn.lower()
                if not low.endswith(TEXTURE_EXTS):
                    continue
                src = os.path.join(root, fn)
                rel = os.path.relpath(src, tex_root).replace(os.sep, "/")
                if ns == "minecraft":
                    dst_rel = rel
                else:
                    dst_rel = f"{ns}/{rel}"
                dst = os.path.join(bedrock_root, "textures", *dst_rel.split("/"))
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copy2(src, dst)
                stats["textures"] += 1
                key_stem = os.path.splitext(rel)[0].replace("\\", "/")
                tex_path = "textures/" + os.path.splitext(dst_rel)[0]
                stem_name = os.path.basename(key_stem)
                first_dir = key_stem.split("/")[0] if "/" in key_stem else ""
                tex_key = stem_name if ns == "minecraft" else f"{ns}:{stem_name}"
                if first_dir in ("item", "items"):
                    item_data[tex_key] = {"textures": [tex_path]}
                elif first_dir in ("block", "blocks"):
                    terrain_data[tex_key] = {"textures": [tex_path]}
    if item_data:
        with open(os.path.join(bedrock_root, "textures", "item_texture.json"), "w", encoding="utf-8") as f:
            json.dump(
                {
                    "resource_pack_name": pack_name,
                    "texture_name": "atlas.items",
                    "texture_data": item_data,
                },
                f,
                ensure_ascii=False,
                indent=2,
            )
    if terrain_data:
        with open(os.path.join(bedrock_root, "textures", "terrain_texture.json"), "w", encoding="utf-8") as f:
            json.dump(
                {
                    "resource_pack_name": pack_name,
                    "texture_name": "atlas.terrain",
                    "padding": 8,
                    "num_mip_levels": 4,
                    "texture_data": terrain_data,
                },
                f,
                ensure_ascii=False,
                indent=2,
            )
    stats["item_textures"] = len(item_data)
    stats["terrain_textures"] = len(terrain_data)


def _convert_lang(pack_dir, bedrock_root, stats):
    """assets/*/lang/*.json -> texts/<Locale>.lang (Java 'key': 'value' -> Bedrock key=value)."""
    assets_dir = os.path.join(pack_dir, "assets")
    if not os.path.isdir(assets_dir):
        return
    merged = {}
    for ns in sorted(os.listdir(assets_dir)):
        lang_dir = os.path.join(assets_dir, ns, "lang")
        if not os.path.isdir(lang_dir):
            continue
        for fn in sorted(os.listdir(lang_dir)):
            if not fn.lower().endswith(".json"):
                continue
            stem = os.path.splitext(fn)[0]
            locale = _locale_name(stem)
            src = os.path.join(lang_dir, fn)
            try:
                with open(src, "r", encoding="utf-8-sig", errors="replace") as f:
                    data = json.load(f)
            except (json.JSONDecodeError, UnicodeDecodeError, OSError, ValueError) as exc:
                _warn_log(f"lang 파일 읽기 실패({ns}/{fn}): {type(exc).__name__}: {exc}")
                stats["lang_errors"].append(f"{ns}/{fn}: {type(exc).__name__}")
                continue
            if not isinstance(data, dict):
                continue
            bucket = merged.setdefault(locale, {})
            for k, v in data.items():
                if isinstance(v, str) and isinstance(k, str):
                    bucket[str(k)] = v.replace("\r\n", "\\n").replace("\n", "\\n")
    texts_dir = os.path.join(bedrock_root, "texts")
    os.makedirs(texts_dir, exist_ok=True)
    for locale, entries in merged.items():
        out = os.path.join(texts_dir, f"{locale}.lang")
        with open(out, "w", encoding="utf-8", newline="\n") as f:
            for k, v in entries.items():
                f.write(f"{k}={v}\n")
        stats["lang_files"].append(locale)
        stats["lang_entries"] += len(entries)


def _convert_sounds(pack_dir, bedrock_root, stats):
    """assets/*/sounds/** 복사 + assets/*/sounds.json -> sounds/sound_definitions.json 초안."""
    assets_dir = os.path.join(pack_dir, "assets")
    if not os.path.isdir(assets_dir):
        return
    sound_index = {}  # "sounds/<ns>/<path-no-ext>" -> True
    for ns in sorted(os.listdir(assets_dir)):
        snd_root = os.path.join(assets_dir, ns, "sounds")
        if not os.path.isdir(snd_root):
            continue
        for root, _, files in os.walk(snd_root):
            for fn in sorted(files):
                if not fn.lower().endswith(SOUND_EXTS):
                    continue
                src = os.path.join(root, fn)
                rel = os.path.relpath(src, snd_root).replace(os.sep, "/")
                dst_rel = rel if ns == "minecraft" else f"{ns}/{rel}"
                dst = os.path.join(bedrock_root, "sounds", *dst_rel.split("/"))
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copy2(src, dst)
                stats["sound_files"] += 1
                no_ext = os.path.splitext(dst_rel)[0]
                sound_index["sounds/" + no_ext] = True

    definitions = {}
    unresolved = []
    for ns in sorted(os.listdir(assets_dir)):
        sjson = os.path.join(assets_dir, ns, "sounds.json")
        if not os.path.isfile(sjson):
            continue
        try:
            with open(sjson, "r", encoding="utf-8-sig", errors="replace") as f:
                data = json.load(f)
        except (json.JSONDecodeError, UnicodeDecodeError, OSError, ValueError) as exc:
            _warn_log(f"sounds.json 읽기 실패({ns}): {type(exc).__name__}: {exc}")
            stats["sound_errors"].append(ns)
            continue
        if not isinstance(data, dict):
            continue
        for event, info in data.items():
            if not isinstance(info, dict):
                continue
            category = info.get("category", "neutral")
            if not isinstance(category, str):
                category = "neutral"
            sounds = []
            for entry in info.get("sounds", []) or []:
                if isinstance(entry, dict):
                    name = entry.get("name")
                elif isinstance(entry, str):
                    name = entry
                else:
                    name = None
                if not isinstance(name, str) or not name:
                    continue
                if ":" in name:
                    s_ns, s_path = name.split(":", 1)
                else:
                    s_ns, s_path = "minecraft", name
                rel = s_path if s_ns == "minecraft" else f"{s_ns}/{s_path}"
                key = "sounds/" + rel
                if key in sound_index:
                    sounds.append({"name": key})
                else:
                    unresolved.append(f"{event} -> {key}")
            if sounds:
                definitions[str(event)] = {"category": category, "sounds": sounds}
    if definitions:
        os.makedirs(os.path.join(bedrock_root, "sounds"), exist_ok=True)
        with open(os.path.join(bedrock_root, "sounds", "sound_definitions.json"), "w", encoding="utf-8") as f:
            json.dump(
                {"format_version": "1.14.0", "sound_definitions": definitions},
                f,
                ensure_ascii=False,
                indent=2,
            )
        stats["sound_events"] = len(definitions)
    stats["sound_unresolved"] = unresolved[:30]


def convert_zip_resource_pack(zip_path, out_mcpack_path, stats=None):
    """Java 리소스팩 zip을 Bedrock .mcpack 파일로 변환하고 세부 통계 dict를 반환합니다."""
    if stats is None:
        stats = {}
    stats.setdefault("textures", 0)
    stats.setdefault("item_textures", 0)
    stats.setdefault("terrain_textures", 0)
    stats.setdefault("lang_files", [])
    stats.setdefault("lang_entries", 0)
    stats.setdefault("lang_errors", [])
    stats.setdefault("sound_files", 0)
    stats.setdefault("sound_events", 0)
    stats.setdefault("sound_errors", [])
    stats.setdefault("sound_unresolved", [])

    temp_dir = tempfile.mkdtemp(prefix="pack_convert_", dir=BASE_DIR)
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            for info in zf.infolist():
                if info.file_size > MAX_MEMBER_BYTES:
                    raise UnsafeArchiveError(
                        f"항목이 너무 큽니다({info.file_size} bytes): {info.filename}"
                    )
            safe_extract(zf, temp_dir)

        stem = os.path.splitext(os.path.basename(zip_path))[0]
        meta_path = os.path.join(temp_dir, "pack.mcmeta")
        desc = stem
        if os.path.exists(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8-sig", errors="replace") as f:
                    meta = json.load(f)
                d = meta.get("pack", {}).get("description", desc)
                if isinstance(d, str):
                    desc = d
                elif isinstance(d, dict):
                    desc = str(d.get("text", desc)) or desc
            except (OSError, json.JSONDecodeError, UnicodeDecodeError, ValueError, KeyError, AttributeError) as e:
                # pack.mcmeta가 손상돼도 변환은 계속하고, 원인만 변환 로그에 남깁니다.
                _warn_log(f"{os.path.basename(zip_path)} pack.mcmeta 읽기 실패, 파일명을 설명으로 사용: {type(e).__name__}: {e}")

        bedrock_root = os.path.join(temp_dir, "_bedrock")
        os.makedirs(bedrock_root, exist_ok=True)
        manifest = _build_manifest(stem, desc)
        with open(os.path.join(bedrock_root, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
        stats["pack_uuid"] = manifest["header"]["uuid"]
        stats["description"] = desc

        stats["icon"] = _prepare_pack_icon(temp_dir, bedrock_root)
        _convert_textures(temp_dir, bedrock_root, stats, stem)
        _convert_lang(temp_dir, bedrock_root, stats)
        _convert_sounds(temp_dir, bedrock_root, stats)

        file_count = 0
        with zipfile.ZipFile(out_mcpack_path, "w", zipfile.ZIP_DEFLATED) as out_zf:
            for root, _, files in os.walk(bedrock_root):
                for fn in files:
                    full = os.path.join(root, fn)
                    out_zf.write(full, os.path.relpath(full, bedrock_root))
                    file_count += 1
        stats["packed_files"] = file_count
        return stats
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def _strip_yaml_scalar(raw):
    val = raw.strip()
    if "#" in val:
        # 값 앞쪽 공백 후 주석만 제거(따옴표 안 #은 단순 처리 대상에서 제외)
        if not (val.startswith('"') or val.startswith("'")):
            val = val.split("#", 1)[0].strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
        val = val[1:-1]
    return val


def inspect_geyser_config(config_path):
    """Geyser config.yml의 gameplay 섹션에서 리소스팩/커스텀 콘텐츠 관련 키만 읽어 점검합니다.

    파일은 절대 수정하지 않습니다.
    반환: {"exists": bool, "values": {key: value or None}, "lines": [안내 문장...]}
    """
    result = {"exists": False, "values": {}, "lines": []}
    for key, _desc in GEYSER_EXPECTED_KEYS:
        result["values"][key] = None
    if not os.path.isfile(config_path):
        result["lines"].append(
            "config.yml 없음: Geyser가 아직 한 번도 실행되지 않았을 수 있습니다. 서버를 한 번 실행하면 "
            "server/plugins/Geyser-Spigot/config.yml 이 자동 생성됩니다. (파일 없이도 packs 폴더 복사는 정상 동작)"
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
        if m and section == "gameplay":
            k = m.group(1)
            if k in result["values"]:
                result["values"][k] = _strip_yaml_scalar(m.group(2))
    for key, desc in GEYSER_EXPECTED_KEYS:
        val = result["values"].get(key)
        if val is None:
            result["lines"].append(f"gameplay.{key}: (키 없음 - Geyser가 기본값을 사용합니다) / 의미: {desc}")
        else:
            result["lines"].append(f"gameplay.{key}: {val} / 의미: {desc}")
    iap = result["values"].get("enable-integrated-pack")
    if iap is not None and iap.lower() == "false":
        result["lines"].append(
            "참고: enable-integrated-pack 가 false 입니다. Geyser 내장 팩을 끈 상태에서도 packs 폴더의 "
            "사용자 리소스팩은 전송됩니다. 내장 팩 기능(방어구 거치대 자세, 부재석 손 등)을 원하면 "
            "직접 true 로 바꾸세요. (이 도구는 config.yml을 자동 수정하지 않습니다)"
        )
    frp = result["values"].get("force-resource-packs")
    if frp is not None and frp.lower() == "false":
        result["lines"].append(
            "참고: force-resource-packs 가 false 입니다. Bedrock 플레이어가 리소스팩 다운로드를 거부할 수 있습니다. "
            "항상 적용을 원하면 config.yml에서 true로 직접 바꾸세요. (자동 수정 안 함)"
        )
    return result


def sync_packs_to_geyser(mcpack_paths, packs_dir):
    """생성된 .mcpack 파일들을 Geyser packs 폴더로 복사합니다(폴더가 없으면 생성)."""
    report = {"packs_dir": packs_dir, "created_dir": False, "copied": [], "failed": []}
    try:
        if not os.path.isdir(packs_dir):
            os.makedirs(packs_dir, exist_ok=True)
            report["created_dir"] = True
    except OSError as exc:
        report["failed"].append(f"packs 폴더 생성 실패: {type(exc).__name__}: {exc}")
        return report
    for src in mcpack_paths:
        name = os.path.basename(src)
        dst = os.path.join(packs_dir, name)
        try:
            shutil.copy2(src, dst)
            report["copied"].append(name)
        except OSError as exc:
            report["failed"].append(f"{name}: {type(exc).__name__}: {exc}")
    return report


def _build_geyser_lines(sync_report, config_info, sync_requested):
    lines = ["-" * 64, "[Geyser packs 연동 안내]"]
    packs_dir = (sync_report or {}).get("packs_dir") or GEYSER_PACKS_DIR
    lines.append(f"대상 폴더: {os.path.relpath(packs_dir, BASE_DIR)} (Geyser-Spigot 플러그인 기준 공식 경로)")
    if sync_report:
        if sync_report.get("created_dir"):
            lines.append("· packs 폴더가 없어 새로 만들었습니다.")
        for n in sync_report.get("copied", []):
            lines.append(f"· [복사 완료] {n}")
        for f in sync_report.get("failed", []):
            lines.append(f"· [복사 실패] {f}")
        if not sync_report.get("copied") and not sync_report.get("failed"):
            lines.append("· 복사할 .mcpack 이 없습니다.")
        lines.append("· 서버를 재시작(또는 Geyser 리로드)하면 Bedrock 접속 시 이 팩이 전송됩니다.")
    elif not sync_requested:
        lines.append("· 아직 packs 폴더로 복사하지 않았습니다. 다음 실행 때 --sync-geyser 옵션을 붙이거나")
        lines.append("  대화형 질문에서 y 를 입력하면 자동 복사됩니다. 수동으로 옮길 곳도 위 폴더입니다.")
    lines.append("[Geyser config.yml 점검 (자동 수정하지 않음 - 필요한 항목만 안내)]")
    lines.append(f"config 경로: {os.path.relpath(GEYSER_CONFIG_YML, BASE_DIR)}")
    lines.extend(config_info.get("lines", []))
    lines.append("안내: Geyser 자체는 Java 리소스팩을 자동 변환하지 않습니다. 이 도구가 만든 .mcpack은")
    lines.append("텍스처/언어/사운드 초안이며, 커스텀 아이템 모델·UI·셰이더는 완벽히 옮겨지지 않을 수 있습니다.")
    return lines


def main(sync_geyser=False, interactive=False):
    os.makedirs(JAVA_DIR, exist_ok=True)
    os.makedirs(BEDROCK_DIR, exist_ok=True)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [
        f"리소스팩 변환 리포트 v12.2 ({now_str})",
        "=" * 64,
    ]
    converted = 0
    skipped = 0
    error_details = []
    last_diag = None
    generated = []

    for name in sorted(os.listdir(JAVA_DIR)):
        if name == ".keep":
            continue
        src = os.path.join(JAVA_DIR, name)
        if not os.path.isfile(src):
            continue
        if name.lower().endswith(".zip"):
            out_name = os.path.splitext(name)[0] + ".mcpack"
            out_path = os.path.join(BEDROCK_DIR, out_name)
            stats = {}
            try:
                convert_zip_resource_pack(src, out_path, stats=stats)
                lines.append(f"[변환 완료] {name} -> bedrock_packs/{out_name}")
                lines.append(
                    f"    텍스처 {stats.get('textures', 0)}개 (item_texture {stats.get('item_textures', 0)}, "
                    f"terrain_texture {stats.get('terrain_textures', 0)}), 언어 {len(stats.get('lang_files', []))}개 파일/"
                    f"{stats.get('lang_entries', 0)}항목, 사운드 파일 {stats.get('sound_files', 0)}개/"
                    f"이벤트 {stats.get('sound_events', 0)}건, 아이콘: {stats.get('icon', '')}"
                )
                if stats.get("sound_unresolved"):
                    lines.append(
                        f"    [참고] 파일을 찾지 못해 sound_definitions 초안에서 뺀 사운드 항목 {len(stats['sound_unresolved'])}건: "
                        + ", ".join(stats["sound_unresolved"][:5])
                    )
                if stats.get("lang_errors") or stats.get("sound_errors"):
                    lines.append(
                        f"    [경고] 읽기 실패한 언어/사운드 파일: lang={stats.get('lang_errors', [])}, sounds={stats.get('sound_errors', [])}"
                    )
                generated.append(out_path)
                converted += 1
            except (
                zipfile.BadZipFile,
                UnsafeArchiveError,
                OSError,
                ValueError,
                KeyError,
                RuntimeError,
                UnicodeError,
            ) as e:
                err_msg = f"[변환 실패] {name} : {e}"
                lines.append(err_msg)
                error_details.append(err_msg)
                _, diag = _save_converter_error(
                    "pack_fail",
                    f"{name} 변환 실패: {e}",
                    tb_text=traceback.format_exc(),
                    extra_lines=[f"원본 파일: {src}"],
                )
                last_diag = diag
                if diag:
                    lines.append(f"  -> [자동 진단] {diag['title']} / 해결: {diag['steps'][0]}")
                skipped += 1
        elif name.lower().endswith(".jar"):
            lines.append(
                f"[자동 재빌드 불가] {name} : Java 모드(.jar)는 엔진 구조가 달라 "
                "모바일 애드온(.mcaddon)으로 자동 변환할 수 없습니다. "
                "PC모드_베드락변환_분석기.bat(mod_converter.py)으로 분석·자산 추출만 가능합니다."
            )
            skipped += 1

    if converted == 0 and skipped == 0:
        lines.append("java_packs 폴더가 비어 있습니다. 변환할 .zip 리소스팩을 넣어주세요.")
        lines.append("(Java 모드 .jar 는 PC모드_베드락변환_분석기.bat / java_mods 폴더를 사용하세요.)")

    config_info = inspect_geyser_config(GEYSER_CONFIG_YML)
    sync_report = None
    if sync_geyser and generated:
        sync_report = sync_packs_to_geyser(generated, GEYSER_PACKS_DIR)
    elif sync_geyser and not generated:
        sync_report = {"packs_dir": GEYSER_PACKS_DIR, "created_dir": False, "copied": [], "failed": []}
    lines.append("")
    lines.extend(_build_geyser_lines(sync_report, config_info, bool(sync_geyser)))

    with open(REPORT_FILE, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    _write_converter_log(lines)

    summary = f"변환 완료 {converted}건, 건너뜀/실패 {skipped}건"
    if sync_report and sync_report.get("copied"):
        summary += f", Geyser packs 복사 {len(sync_report['copied'])}건"
    if error_details:
        summary += " (자동 진단 및 오류 리포트 logs/error_reports/ 저장됨)"
    if last_diag:
        summary += f" | 해결 팁: {last_diag['steps'][0]}"
    print("\n".join(lines))
    print()
    print(f"[요약] {summary}")
    if sync_report is not None:
        for n in sync_report.get("copied", []):
            print(f"[Geyser 연동] {n} -> {os.path.relpath(GEYSER_PACKS_DIR, BASE_DIR)}")
        for f in sync_report.get("failed", []):
            print(f"[Geyser 연동 실패] {f}")
    if interactive and not sync_geyser and generated:
        print(
            "[안내] --sync-geyser 옵션을 붙이거나 리소스팩_자동변환.bat 에서 y 를 입력하면 "
            "생성된 .mcpack 을 Geyser packs 폴더로 자동 복사할 수 있습니다."
        )
    return summary


def _cli(argv=None):
    parser = argparse.ArgumentParser(
        description="Java 리소스팩(.zip)을 Bedrock (.mcpack)으로 변환하고 Geyser packs 폴더로 복사할 수 있습니다."
    )
    parser.add_argument(
        "--sync-geyser",
        action="store_true",
        help="생성된 .mcpack 을 server/plugins/Geyser-Spigot/packs/ 로 복사",
    )
    parser.add_argument(
        "--no-prompt",
        action="store_true",
        help="Geyser 연동을 대화형으로 묻지 않고 바로 실행",
    )
    args = parser.parse_args(argv)
    interactive = (not args.no_prompt) and bool(getattr(sys.stdin, "isatty", lambda: False)())
    sync = bool(args.sync_geyser)
    if interactive and not sync:
        try:
            ans = input(
                "생성된 .mcpack 을 Geyser packs 폴더(server/plugins/Geyser-Spigot/packs)로도 복사할까요? [y/N]: "
            ).strip().lower()
            if ans in ("y", "yes", "ㅛ"):
                sync = True
        except (EOFError, KeyboardInterrupt, OSError):
            sync = False
    return main(sync_geyser=sync, interactive=interactive)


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
        err_file, diag = _save_converter_error("fatal", str(exc), tb_text=traceback.format_exc())
        print(f"[치명적 오류] 리포트 저장됨: logs/error_reports/{err_file}")
        if diag and error_advisor is not None:
            print(error_advisor.format_diagnosis_text(diag))
        sys.exit(1)
