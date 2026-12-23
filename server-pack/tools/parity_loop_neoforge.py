#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NeoForge/Java 모드 → Paper/Bedrock 반복 패리티 비교·정제 루프 (stdlib 전용).

기존 mod_converter.py 의 '반복 패리티(parity_score)' 철학을 NeoForge 모드 어댑터용으로 확장했습니다.

  Stage 1 (Analyze & Split)
    .jar(또는 구조화 stage manifest .json)을 조사해 각 조각을 정직하게 분류합니다.
      · portable        : items, blocks, recipes, commands, events, configs
      · manual_required : shaders, client_3d_render, custom_gui, coremixin
    manual_required 는 절대 점수에 넣지 않고, AI 가 패치하려 해도 거부합니다(가짜 구현 금지).

  Stage 2 (Initial Draft)
    Paper/Bedrock 호환 초안 스캐폴드(draft/behavior_pack, draft/paper_datapack)와
    초기 draft_state.json 을 만듭니다.

  Stage 3 (Iterative Compare -> Refine -> Re-score Loop)
    매 라운드 원본 PC spec 과 현재 초안을 비교해 결정적 parity_score(0~100%)를 계산하고
    설정된 AI 제공자(gemini/deepseek/openai/claude/ollama/lmstudio, 로컬 Ollama 기본 모델
    crossplay-admin)에게 부족분 패치를 요청합니다. AI 는 content 만 제안하고 경로/ID 는
    allowlist 로만 받습니다. clean stop 조건:
      · parity_score >= target_score (기본 90%)
      · max_rounds 도달 (--unlimited 로컬 LLM 모드가 아니면)
      · 3회 연속 동일 오류 / 진행 정체 → STALLED_NO_PROGRESS 안전 중단

  결과: parity_report.json, PARITY_DIFF_REPORT.md(한국어, 라운드별 점수 추이/수정 내역/
        남은 manual_required 항목), spec.json, draft/.
  * API 키는 환경변수로만 받고 리포트/초안/로그에 절대 기록하지 않습니다(자동 마스킹).

사용 예
  python parity_loop_neoforge.py ./ruby_mod.jar --out ./parity_ruby --target-score 90
  python parity_loop_neoforge.py ./ruby_mod.jar --out ./parity_test --ai-provider mock --mock-ai-file mock.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote, urlparse

GENERATOR = "parity_loop_neoforge.py"
GENERATOR_VERSION = "1.0.0"

DEFAULT_TARGET_SCORE = 90
DEFAULT_MAX_ROUNDS = 6
STALL_LIMIT = 3

PORTABLE_KINDS = ("items", "blocks", "recipes", "commands", "events", "configs")
SINGULAR_KIND = {
    "items": "item",
    "blocks": "block",
    "recipes": "recipe",
    "commands": "command",
    "events": "event",
    "configs": "config",
}
REQ_KINDS = ("item", "block", "recipe", "command", "event", "config")
MANUAL_CATEGORIES = ("shader", "client_3d_render", "custom_gui", "coremixin")
MANUAL_NOTES = {
    "shader": "셰이더(.vsh/.fsh/.glsl)는 Bedrock/Paper로 자동 변환하지 않습니다. 원본 리소스팩/클라이언트 모드로 남습니다.",
    "client_3d_render": "클라이언트 3D 렌더러/모델/애니메이션은 서버 사이드 변환 대상이 아닙니다. 수동 구현 또는 클라이언트 리소스팩이 필요합니다.",
    "custom_gui": "커스텀 GUI/스크린/메뉴는 플랫폼 종속입니다. 수동 구현이 필요합니다.",
    "coremixin": "코어믹신(@Mixin)은 바이트코드 레벨 개조로 자동 변환하지 않습니다. 수동 재구현 대상입니다.",
}

BEDROCK_FORMAT_VERSION = "1.21.60"
MAX_ENTRIES = 20000
MAX_FILE_BYTES = 512 * 1024
MAX_TOTAL_BYTES = 16 * 1024 * 1024
MAX_CLASSES = 600
MAX_PATCH_CHARS = 16384
MAX_COMMAND_LINES = 20
MAX_COMMAND_LINE_LEN = 256
MAX_PATCHES_PER_ROUND = 200

AI_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
AI_DEFAULT_MAX_TOKENS = 8192
AI_SYSTEM_PROMPT = (
    "You are the parity patch AI for a NeoForge/Java mod -> Paper/Bedrock adapter kit. "
    "Return ONLY a JSON object of the form {\"patches\":[{\"id\":\"<requirement id>\",\"content\":...}]}. "
    "Only patch ids from the portable list you are given. NEVER patch manual_required ids "
    "(shader, client_3d_render, custom_gui, coremixin). Do not invent ids. Keep content small and valid."
)

AI_PROVIDERS: dict[str, dict[str, Any]] = {
    "gemini": {
        "env_key": "GEMINI_API_KEY",
        "default_model": "gemini-3.8-flash",
        "fallback_models": ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash"],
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
        "env_key": "ANTHROPIC_API_KEY",
        "default_model": "claude-sonnet-4-5",
        "fallback_models": [],
        "env_base": "ANTHROPIC_BASE_URL",
        "default_base": "https://api.anthropic.com",
        "env_model": "ANTHROPIC_MODEL",
        "anthropic_version": "2023-06-01",
    },
    "ollama": {
        "env_key": "OLLAMA_API_KEY",
        "optional_key": True,
        "default_model": "crossplay-admin",
        "fallback_models": [],
        "env_base": "OLLAMA_BASE_URL",
        "default_base": "http://localhost:11434/v1",
        "env_model": "OLLAMA_MODEL",
    },
    "lmstudio": {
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


# ---------------------------------------------------------------------------
# 비밀값 마스킹
# ---------------------------------------------------------------------------
_SECRET_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z_\-]{12,}"),
    re.compile(r"sk-[A-Za-z0-9_\-]{10,}"),
    re.compile(r"(?i)(authorization|api[_-]?key|access[_-]?token|bearer)\s*[:=]\s*\S+"),
)


def redact_secret(text: Any, secret: str | None = None) -> str:
    s = "" if text is None else str(text)
    if secret:
        s = s.replace(secret, "***REDACTED***")
    for pat in _SECRET_PATTERNS:
        s = pat.sub("***REDACTED***", s)
    return s


def sanitize_error(exc: Any, secret: str | None = None, limit: int = 400) -> str:
    msg = exc.message if isinstance(exc, AiApiError) else f"{type(exc).__name__}: {exc}"
    msg = " ".join(redact_secret(msg, secret).split())
    return msg[:limit]


def _redact_obj(obj: Any, secret: str | None) -> Any:
    if isinstance(obj, str):
        return redact_secret(obj, secret)
    if isinstance(obj, list):
        return [_redact_obj(x, secret) for x in obj]
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            out[k] = _redact_obj(v, secret)
        return out
    return obj


def _contains_secret(obj: Any, secret: str | None) -> bool:
    if not secret:
        return False
    if isinstance(obj, str):
        return secret in obj
    if isinstance(obj, list):
        return any(_contains_secret(x, secret) for x in obj)
    if isinstance(obj, dict):
        return any(_contains_secret(v, secret) for v in obj.values())
    return False


# ---------------------------------------------------------------------------
# 유틸
# ---------------------------------------------------------------------------
def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", str(text).lower()).strip("_")
    return s or "x"


def _truncate(text: str, limit: int) -> str:
    text = str(text or "")
    if len(text) <= limit:
        return text
    return text[:limit] + "…[truncated]"


def _is_unsafe_entry_path(name: str) -> bool:
    if not name or name.startswith("/") or "\\" in name:
        return True
    parts = name.split("/")
    return any(p in ("..", "") for p in parts)


def _decode_text(raw: bytes) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("utf-8", errors="replace")


def _parse_scalar(raw: str) -> Any:
    s = str(raw).strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in ("'", '"'):
        return s[1:-1]
    low = s.lower()
    if low == "true":
        return True
    if low == "false":
        return False
    try:
        if re.match(r"^[+-]?\d+$", s):
            return int(s)
    except ValueError:
        pass
    try:
        if re.match(r"^[+-]?\d+\.\d+$", s):
            return float(s)
    except ValueError:
        pass
    return s


# ---------------------------------------------------------------------------
# Stage 1: Analyze & Split
# ---------------------------------------------------------------------------
def _parse_toml_configs(text: str) -> list[tuple[str, Any]]:
    section = ""
    out: list[tuple[str, Any]] = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line.strip("[]").strip()
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            key = f"{section}.{k.strip()}" if section else k.strip()
            out.append((key, _parse_scalar(v.strip())))
    return out


def _manual_entry(category: str, source: str) -> dict[str, Any]:
    slug = _slug(source)
    return {
        "id": f"manual_required:{category}:{slug}",
        "category": category,
        "source": source,
        "note": MANUAL_NOTES.get(category, "자동 변환 대상이 아닙니다."),
        "status": "manual_required",
    }


def _new_portable_entry(kind: str, modid: str, name: str, source: str, detail: str = "", **extra: Any) -> dict[str, Any]:
    singular = SINGULAR_KIND[kind]
    ident = f"{modid}:{name}"
    eid = f"{singular}:{ident}" if kind in ("items", "blocks", "recipes") else f"{singular}:{name}"
    entry: dict[str, Any] = {"id": eid, "name": name, "source": source, "detail": _truncate(detail, 4000)}
    entry.update(extra)
    return entry


def _classify_class(name: str, text: str) -> tuple[str | None, str]:
    """(manual_category | None, 'manual'|'portable') — 수동 분류가 최우선."""
    low = name.lower()
    if "/mixin/" in low or low.rsplit("/", 1)[-1].startswith("mixin") or "org/spongepowered/asm/mixin" in text or "@Mixin" in text:
        return "coremixin", "manual"
    render_markers = (
        "net/minecraft/client/renderer",
        "BlockEntityRenderer",
        "EntityRenderer",
        "RenderLayer",
        "PoseStack",
        "VertexConsumer",
        "ShaderInstance",
        "BakedModel",
        "ModelPart",
    )
    if any(m in text for m in render_markers) or ("/client/" in low and "render" in low.rsplit("/", 1)[-1]):
        return "client_3d_render", "manual"
    gui_markers = (
        "net/minecraft/client/gui/screens/Screen",
        "AbstractContainerScreen",
        "ScreenEvent",
        "GuiGraphics",
        "MenuType",
    )
    if any(m in text for m in gui_markers):
        return "custom_gui", "manual"
    return None, "portable"


def analyze_jar(jar_path: str | os.PathLike[str], mc_version_hint: str | None = None) -> dict[str, Any]:
    jar = Path(jar_path)
    if not jar.is_file():
        raise ValueError(f"jar 파일을 찾을 수 없습니다: {jar_path}")
    portable: dict[str, list[dict[str, Any]]] = {k: [] for k in PORTABLE_KINDS}
    seen_ids: dict[str, set[str]] = {k: set() for k in PORTABLE_KINDS}
    manual: list[dict[str, Any]] = []
    manual_seen: set[str] = set()
    notes: list[str] = []

    def add_portable(kind: str, entry: dict[str, Any]) -> None:
        eid = entry["id"]
        if eid in seen_ids[kind]:
            return
        seen_ids[kind].add(eid)
        portable[kind].append(entry)

    def add_manual(category: str, source: str) -> None:
        entry = _manual_entry(category, source)
        if entry["id"] in manual_seen:
            return
        manual_seen.add(entry["id"])
        manual.append(entry)

    modid = ""
    mod_name = ""
    mod_version = ""
    items_from_lang: list[str] = []
    blocks_from_lang: list[str] = []
    commands_seen: dict[str, str] = {}
    events_seen: set[str] = set()
    configs_seen: set[str] = set()
    class_count = 0
    total_read = 0

    with zipfile.ZipFile(jar) as zf:
        infos = [i for i in zf.infolist() if not i.is_dir()][:MAX_ENTRIES]
        names = [i.filename for i in infos]
        all_names = set(names)

        # 1) 메타데이터
        for meta_name in ("META-INF/neoforge.mods.toml", "META-INF/mods.toml"):
            if meta_name in all_names:
                raw = zf.read(meta_name)[:8192]
                text = _decode_text(raw)
                m = re.search(r'modId\s*=\s*"([^"]+)"', text)
                if m:
                    modid = m.group(1)
                m = re.search(r'displayName\s*=\s*"([^"]+)"', text)
                if m:
                    mod_name = m.group(1)
                m = re.search(r'version\s*=\s*"([^"]+)"', text)
                if m:
                    mod_version = m.group(1)
                break

        # 2) 네임스페이스 추정
        ns_candidates = []
        for n in names:
            m = re.match(r"^(?:data|assets)/([^/]+)/", n)
            if m and m.group(1) not in ("minecraft", "neoforge", "forge"):
                ns_candidates.append(m.group(1))
        if not modid:
            modid = ns_candidates[0] if ns_candidates else _slug(jar.stem)
        if not mod_name:
            mod_name = modid
        if not mod_version:
            mod_version = "0.0.0"

        # 3) lang 파일 → 아이템/블록
        lang_names = sorted(n for n in names if re.match(r"^assets/[^/]+/lang/[^/]+\.json$", n))
        lang_names.sort(key=lambda n: (0 if n.endswith("en_us.json") else 1, n))
        for ln in lang_names:
            try:
                info = zf.getinfo(ln)
                if info.file_size > MAX_FILE_BYTES or total_read + info.file_size > MAX_TOTAL_BYTES:
                    continue
                data = json.loads(_decode_text(zf.read(ln)))
            except (json.JSONDecodeError, KeyError, zipfile.BadZipFile):
                continue
            total_read += zf.getinfo(ln).file_size
            if not isinstance(data, dict):
                continue
            for key, val in data.items():
                parts = key.split(".")
                if len(parts) >= 3 and parts[0] == "item":
                    ns, nm = parts[1], parts[2]
                    items_from_lang.append(f"{ns}:{nm}")
                elif len(parts) >= 3 and parts[0] == "block":
                    ns, nm = parts[1], parts[2]
                    blocks_from_lang.append(f"{ns}:{nm}")
        for ident in sorted(set(items_from_lang)):
            ns, nm = ident.split(":", 1)
            add_portable("items", _new_portable_entry("items", ns, nm, "assets lang", "", identifier=ident))
        for ident in sorted(set(blocks_from_lang)):
            ns, nm = ident.split(":", 1)
            add_portable("blocks", _new_portable_entry("blocks", ns, nm, "assets lang", "", identifier=ident))

        # 4) 파일 경로 기반 분류
        for n in names:
            low = n.lower()
            # manual: 셰이더 / 3D 모델 / 믹신 json
            if "/shaders/" in low or low.endswith((".vsh", ".fsh", ".glsl", ".vert", ".frag", ".comp")):
                add_manual("shader", n)
                continue
            if low.endswith((".obj", ".bbmodel")) or (low.endswith("geo.json") and "/models/" in low):
                add_manual("client_3d_render", n)
                continue
            if low.endswith(".json") and "mixin" in low.rsplit("/", 1)[-1]:
                add_manual("coremixin", n)
                continue
            # 모델/블록스테이트 fallback
            m = re.match(r"^assets/([^/]+)/models/item/([^/]+)\.json$", n)
            if m:
                ns, nm = m.group(1), m.group(2)
                if f"{ns}:{nm}" not in {e["identifier"] for e in portable["items"]}:
                    add_portable("items", _new_portable_entry("items", ns, nm, n, "item model", identifier=f"{ns}:{nm}"))
                continue
            m = re.match(r"^assets/([^/]+)/blockstates/([^/]+)\.json$", n)
            if m:
                ns, nm = m.group(1), m.group(2)
                if f"{ns}:{nm}" not in {e["identifier"] for e in portable["blocks"]}:
                    add_portable("blocks", _new_portable_entry("blocks", ns, nm, n, "blockstate", identifier=f"{ns}:{nm}"))
                continue
            # 레시피
            m = re.match(r"^data/([^/]+)/recipes?/(.+)\.json$", n)
            if m:
                ns, stem = m.group(1), m.group(2)
                detail = ""
                try:
                    info = zf.getinfo(n)
                    if info.file_size <= MAX_FILE_BYTES:
                        detail = _decode_text(zf.read(n))
                except KeyError:
                    pass
                add_portable("recipes", _new_portable_entry("recipes", ns, stem, n, detail, identifier=f"{ns}:{stem}"))
                continue
            # advancements → events
            m = re.match(r"^data/([^/]+)/advancements?/(.+)\.json$", n)
            if m:
                ns, stem = m.group(1), m.group(2)
                ev_name = f"advancement_{ns}_{stem}".replace("/", "_")
                if ev_name not in events_seen:
                    events_seen.add(ev_name)
                    add_portable("events", _new_portable_entry("events", modid, ev_name, n, "advancement trigger"))
                continue
            # 함수 → commands
            m = re.match(r"^data/([^/]+)/functions?/(.+)\.mcfunction$", n)
            if m:
                try:
                    info = zf.getinfo(n)
                    if info.file_size > MAX_FILE_BYTES:
                        continue
                    text = _decode_text(zf.read(n))
                except KeyError:
                    continue
                for raw_line in text.splitlines():
                    line = raw_line.strip()
                    if not line or line.startswith("#"):
                        continue
                    if line.startswith("/"):
                        line = line[1:].strip()
                    tok = line.split()[0] if line.split() else ""
                    tok = tok.split(":", 1)[-1]
                    if not re.match(r"^[a-z][a-z0-9_]*$", tok):
                        continue
                    if tok not in commands_seen:
                        commands_seen[tok] = line
                        add_portable("commands", _new_portable_entry("commands", modid, tok, n, line))

        # 5) 클래스 파일 스캔 (수동 분류 최우선 + portable 단서)
        for n in names:
            if class_count >= MAX_CLASSES:
                notes.append(f"클래스 스캔 상한({MAX_CLASSES})에 도달해 나머지 .class 는 건너뜀")
                break
            if not n.endswith(".class"):
                continue
            try:
                info = zf.getinfo(n)
                if info.file_size > MAX_FILE_BYTES or total_read + info.file_size > MAX_TOTAL_BYTES:
                    continue
                raw = zf.read(n)
            except KeyError:
                continue
            class_count += 1
            total_read += len(raw)
            text = raw.decode("latin-1", errors="ignore")
            cat, _kind = _classify_class(n, text)
            if cat is not None:
                add_manual(cat, n)
                continue
            low = n.lower()
            # events
            if "@SubscribeEvent" in text or "EventBusSubscriber" in text or "/event/" in low or "@Mod.EventBusSubscriber" in text:
                methods = sorted(set(re.findall(r"on[A-Z][A-Za-z0-9_]{2,}", text)))
                if methods:
                    for meth in methods[:12]:
                        if meth not in events_seen:
                            events_seen.add(meth)
                            add_portable("events", _new_portable_entry("events", modid, meth.lower(), n, f"event handler {meth}"))
                else:
                    simple = _slug(n.rsplit("/", 1)[-1].rsplit(".", 1)[0])
                    if simple not in events_seen:
                        events_seen.add(simple)
                        add_portable("events", _new_portable_entry("events", modid, simple, n, "event bus subscriber"))
            # items/blocks from DeferredRegister
            if "DeferredRegister" in text or ".register(" in text:
                names_found = sorted(set(re.findall(r"\.register\(\s*\"([a-z0-9_]+)\"", text)))
                if names_found:
                    simple = low.rsplit("/", 1)[-1]
                    is_block = "block" in simple and "item" not in simple
                    kind = "blocks" if is_block else "items"
                    for nm in names_found[:40]:
                        add_portable(kind, _new_portable_entry(kind, modid, nm, n, "deferred register", identifier=f"{modid}:{nm}"))
            # configs from ModConfigSpec
            if "ModConfigSpec" in text:
                keys_found = sorted(set(re.findall(r"\.define\w*\(\s*\"([a-z0-9_.\-]+)\"", text)))
                for key in keys_found[:40]:
                    if key not in configs_seen:
                        configs_seen.add(key)
                        add_portable("configs", _new_portable_entry("configs", modid, key, n, f"{key}=?", key=key, value=True))

    # 6) .toml 설정 파일 (mods.toml 제외)
    with zipfile.ZipFile(jar) as zf:
        for n in sorted(zf.namelist()):
            low = n.lower()
            if not low.endswith((".toml", ".properties")):
                continue
            if low.startswith("meta-inf/"):
                continue
            if "config" not in low:
                continue
            try:
                info = zf.getinfo(n)
                if info.file_size > MAX_FILE_BYTES:
                    continue
                text = _decode_text(zf.read(n))
            except KeyError:
                continue
            if low.endswith(".toml"):
                pairs = _parse_toml_configs(text)
            else:
                pairs = []
                for raw_line in text.splitlines():
                    line = raw_line.split("#", 1)[0].strip()
                    if "=" in line:
                        k, v = line.split("=", 1)
                        pairs.append((k.strip(), _parse_scalar(v.strip())))
            for key, val in pairs:
                if not re.match(r"^[a-z0-9_.\-]+$", key):
                    continue
                if key in configs_seen:
                    # 클래스 스캔에서 값이 ?(True)였던 항목을 실제 값으로 갱신
                    for e in portable["configs"]:
                        if e.get("key") == key:
                            e["value"] = val
                            e["detail"] = f"{key}={val}"
                            e["source"] = n
                    continue
                configs_seen.add(key)
                add_portable("configs", _new_portable_entry("configs", modid, key, n, f"{key}={val}", key=key, value=val))

    for kind in PORTABLE_KINDS:
        portable[kind].sort(key=lambda e: e["id"])
    manual.sort(key=lambda e: e["id"])

    return {
        "mod_id": modid,
        "mod_name": mod_name,
        "mod_version": mod_version,
        "mc_version": mc_version_hint or "",
        "input": {"kind": "jar", "path": str(jar), "sha256": _sha256_file(jar), "entry_count": len(names)},
        "portable": portable,
        "manual_required": manual,
        "notes": notes,
        "stats": {
            "classes_scanned": class_count,
            "portable_total": sum(len(v) for v in portable.values()),
            "manual_total": len(manual),
        },
    }


def _normalize_manifest_entry(kind: str, raw: Any, modid: str) -> dict[str, Any]:
    source = "manifest"
    if isinstance(raw, dict):
        name = str(raw.get("name") or raw.get("id") or "")
        source = str(raw.get("source") or source)
        detail = str(raw.get("detail") or "")
        if kind == "configs":
            key = str(raw.get("key") or name)
            if "=" in key and raw.get("value") is None:
                key, val = key.split("=", 1)
                return _new_portable_entry("configs", modid, key, source, detail or f"{key}={val}", key=key, value=_parse_scalar(val))
            return _new_portable_entry("configs", modid, key, source, detail or f"{key}={raw.get('value')}", key=key, value=raw.get("value"))
        if kind in ("items", "blocks", "recipes"):
            ident = name
            if ":" not in ident:
                ident = f"{modid}:{ident}"
            ns, nm = ident.split(":", 1)
            return _new_portable_entry(kind, ns, nm, source, detail, identifier=ident)
        # commands/events
        nm = name
        if kind == "commands":
            nm = nm.split(":", 1)[-1]
            detail = detail or name
        return _new_portable_entry(kind, modid, nm, source, detail)
    text = str(raw).strip()
    if kind == "configs":
        if "=" in text:
            key, val = text.split("=", 1)
            key = key.strip()
            return _new_portable_entry("configs", modid, key, source, text, key=key, value=_parse_scalar(val))
        return _new_portable_entry("configs", modid, text, source, text, key=text, value=True)
    if kind == "commands":
        line = text[1:].strip() if text.startswith("/") else text
        tok = line.split()[0] if line.split() else "command"
        tok = tok.split(":", 1)[-1]
        return _new_portable_entry("commands", modid, tok, source, line)
    if kind == "events":
        nm = text.split(":", 1)[-1].replace("on_", "on", 1) if text.startswith("event:") else text
        return _new_portable_entry("events", modid, nm, source, text)
    ident = text if ":" in text else f"{modid}:{text}"
    if ":" not in ident:
        ident = f"{modid}:{ident}"
    ns, nm = ident.split(":", 1)
    return _new_portable_entry(kind, ns, nm, source, "", identifier=ident)


def load_spec(path: str | os.PathLike[str], mc_version_hint: str | None = None) -> dict[str, Any]:
    p = Path(path)
    if not p.is_file():
        raise ValueError(f"입력 파일을 찾을 수 없습니다: {path}")
    suffix = p.suffix.lower()
    if suffix == ".jar":
        return analyze_jar(p, mc_version_hint)
    if suffix != ".json":
        raise ValueError(f"지원하지 않는 입력 형식입니다(.jar 또는 .json stage manifest): {p.name}")
    try:
        raw_text = p.read_text(encoding="utf-8")
        data = json.loads(raw_text)
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"manifest JSON 을 읽을 수 없습니다: {exc}") from exc
    if not isinstance(data, dict):
        raise ValueError("manifest JSON 최상위는 객체여야 합니다.")
    modid = str(data.get("mod_id") or data.get("modId") or _slug(p.stem))
    portable_src = data.get("portable")
    if portable_src is None:
        portable_src = {k: data.get(k, []) for k in PORTABLE_KINDS}
    portable: dict[str, list[dict[str, Any]]] = {}
    for kind in PORTABLE_KINDS:
        raw_list = portable_src.get(kind, []) if isinstance(portable_src, dict) else []
        entries = []
        seen: set[str] = set()
        for raw in (raw_list or []):
            e = _normalize_manifest_entry(kind, raw, modid)
            if e["id"] in seen:
                continue
            seen.add(e["id"])
            entries.append(e)
        entries.sort(key=lambda e: e["id"])
        portable[kind] = entries
    manual: list[dict[str, Any]] = []
    manual_seen: set[str] = set()
    for raw in data.get("manual_required", []) or []:
        if isinstance(raw, dict):
            src = str(raw.get("source") or raw.get("id") or "manifest")
            cat = str(raw.get("category") or "coremixin").lower()
            entry = _manual_entry(cat, src)
            if raw.get("note"):
                entry["note"] = str(raw["note"])
            if raw.get("id"):
                entry["id"] = str(raw["id"])
        else:
            text = str(raw)
            if ":" in text:
                cat, src = text.split(":", 1)
                cat = cat.strip().lower()
            else:
                cat, src = "coremixin", text
            entry = _manual_entry(cat, src)
        if entry["id"] in manual_seen:
            continue
        manual_seen.add(entry["id"])
        manual.append(entry)
    manual.sort(key=lambda e: e["id"])
    return {
        "mod_id": modid,
        "mod_name": str(data.get("mod_name") or modid),
        "mod_version": str(data.get("mod_version") or data.get("version") or "0.0.0"),
        "mc_version": mc_version_hint or str(data.get("mc_version") or ""),
        "input": {"kind": "manifest", "path": str(p), "sha256": _sha256_bytes(raw_text.encode("utf-8")), "entry_count": len(raw_text)},
        "portable": portable,
        "manual_required": manual,
        "notes": ["stage manifest 입력을 사용했습니다."],
        "stats": {
            "portable_total": sum(len(v) for v in portable.values()),
            "manual_total": len(manual),
        },
    }


# ---------------------------------------------------------------------------
# 요구사항 / 초안 / 점수
# ---------------------------------------------------------------------------
def build_requirements(spec: dict[str, Any]) -> list[dict[str, Any]]:
    reqs: list[dict[str, Any]] = []
    for kind in PORTABLE_KINDS:
        singular = SINGULAR_KIND[kind]
        for e in spec["portable"].get(kind, []):
            req: dict[str, Any] = {
                "id": e["id"],
                "kind": singular,
                "name": e.get("name", ""),
                "source": e.get("source", ""),
                "detail": e.get("detail", ""),
                "identifier": e.get("identifier", ""),
            }
            if singular in ("item", "block"):
                req["identifier"] = e.get("identifier") or e["id"].split(":", 1)[1]
            if singular == "config":
                req["config_key"] = e.get("key", e.get("name", ""))
                req["config_value"] = e.get("value")
            reqs.append(req)
    return reqs


def target_relpath(req: dict[str, Any]) -> str:
    kind = req["kind"]
    rest = req["id"].split(":", 1)[1] if ":" in req["id"] else req["id"]
    slug = f"{kind}__{_slug(rest)}"
    if kind == "item":
        return f"behavior_pack/items/{slug}.json"
    if kind == "block":
        return f"behavior_pack/blocks/{slug}.json"
    if kind == "recipe":
        return f"behavior_pack/recipes/{slug}.json"
    if kind == "command":
        return f"behavior_pack/functions/{slug}.mcfunction"
    if kind == "event":
        return f"behavior_pack/scripts/{slug}.json"
    return f"behavior_pack/config/{slug}.json"


def _scaffold_item(req: dict[str, Any]) -> dict[str, Any]:
    ident = req.get("identifier") or req["id"].split(":", 1)[1]
    return {
        "format_version": BEDROCK_FORMAT_VERSION,
        "minecraft:item": {
            "description": {"identifier": ident, "menu_category": {"category": "items"}},
            "components": {"minecraft:display_name": {"value": req.get("name") or ident}},
        },
    }


def _scaffold_block(req: dict[str, Any]) -> dict[str, Any]:
    ident = req.get("identifier") or req["id"].split(":", 1)[1]
    return {
        "format_version": BEDROCK_FORMAT_VERSION,
        "minecraft:block": {
            "description": {"identifier": ident, "menu_category": {"category": "construction"}},
            "components": {
                "minecraft:material_instances": {"*": {"texture": req.get("name") or ident.split(":")[-1], "render_method": "opaque"}}
            },
        },
    }


def make_initial_draft(spec: dict[str, Any], requirements: list[dict[str, Any]]) -> dict[str, Any]:
    implemented: dict[str, Any] = {}
    for req in requirements:
        kind = req["kind"]
        if kind == "item":
            content: Any = _scaffold_item(req)
        elif kind == "block":
            content = _scaffold_block(req)
        elif kind == "config":
            value = req.get("config_value")
            content = {"key": req.get("config_key", req["name"]), "value": True if value is None else value, "source": req.get("source", "")}
        else:
            # recipe / command / event 는 AI 반복 패치 대상으로 남겨 둡니다.
            continue
        implemented[req["id"]] = {
            "status": "implemented",
            "kind": kind,
            "target": target_relpath(req),
            "content": content,
            "round": 0,
        }
    return {
        "draft_version": 1,
        "mod_id": spec["mod_id"],
        "mc_version": spec.get("mc_version", ""),
        "implemented": implemented,
        "manual_required": [m["id"] for m in spec.get("manual_required", [])],
        "history": [],
    }


def score_draft(requirements: list[dict[str, Any]], draft: dict[str, Any]) -> dict[str, Any]:
    implemented = draft.get("implemented", {})
    total = len(requirements)
    valid = 0
    missing: list[str] = []
    per_kind: dict[str, dict[str, int]] = {}
    for req in requirements:
        k = req["kind"]
        bucket = per_kind.setdefault(k, {"total": 0, "implemented": 0})
        bucket["total"] += 1
        entry = implemented.get(req["id"])
        if isinstance(entry, dict) and entry.get("status") == "implemented":
            valid += 1
            bucket["implemented"] += 1
        else:
            missing.append(req["id"])
    score = 100 if total == 0 else int(round(100.0 * valid / total))
    return {"score": score, "valid": valid, "total": total, "missing": missing, "per_kind": per_kind}


def diff_fingerprint(score_info: dict[str, Any], rejected: list[dict[str, Any]] | None = None) -> str:
    rejected_sig = sorted(f"{r.get('id', '')}:{r.get('reason', '')}" for r in (rejected or []))
    payload = json.dumps({"missing": sorted(score_info.get("missing", [])), "rejected": rejected_sig}, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# Patch allowlist 검증
# ---------------------------------------------------------------------------
_FORBIDDEN_JSON_KEYS = {"__proto__", "constructor", "prototype"}
_CMD_LINE_RE = re.compile(r"^[a-z][a-z0-9_:-]*(?: [A-Za-z0-9_@~.:\-\[\]={},\"'/+*%]+)*$")


def _json_depth_ok(obj: Any, max_depth: int = 8, depth: int = 0) -> bool:
    if depth > max_depth:
        return False
    if isinstance(obj, dict):
        for k, v in obj.items():
            if not isinstance(k, str) or k in _FORBIDDEN_JSON_KEYS:
                return False
            if not _json_depth_ok(v, max_depth, depth + 1):
                return False
    elif isinstance(obj, list):
        return all(_json_depth_ok(v, max_depth, depth + 1) for v in obj)
    return True


def validate_patch(patch: Any, req_by_id: dict[str, dict[str, Any]], manual_ids: set[str]) -> tuple[bool, Any, str]:
    if not isinstance(patch, dict):
        return False, None, "invalid_patch_object"
    pid = patch.get("id")
    if not isinstance(pid, str) or not pid.strip():
        return False, None, "missing_id"
    pid = pid.strip()
    if pid.startswith("manual_required:") or pid in manual_ids:
        return False, None, "manual_required_not_faked"
    if pid not in req_by_id:
        return False, None, "unknown_id"
    if "content" not in patch:
        return False, None, "missing_content"
    content = patch["content"]
    kind = req_by_id[pid]["kind"]
    if kind in ("item", "block", "recipe", "event"):
        if not isinstance(content, dict) or not content:
            return False, None, "content_must_be_nonempty_object"
        if not _json_depth_ok(content):
            return False, None, "invalid_json_keys_or_depth"
        if len(json.dumps(content, ensure_ascii=False)) > MAX_PATCH_CHARS:
            return False, None, "content_too_large"
        if kind == "item" and not isinstance(content.get("minecraft:item"), dict):
            return False, None, "item_missing_minecraft:item"
        if kind == "block" and not isinstance(content.get("minecraft:block"), dict):
            return False, None, "block_missing_minecraft:block"
        if kind == "recipe" and not any(k.startswith("minecraft:recipe_") for k in content.keys()):
            return False, None, "recipe_missing_minecraft:recipe_*"
        if kind == "event" and not any(isinstance(v, (str, bool, int, float)) for v in content.values()):
            return False, None, "event_needs_scalar_field"
        return True, content, ""
    if kind == "config":
        if not isinstance(content, dict):
            return False, None, "config_must_be_object"
        key = content.get("key")
        expected_key = req_by_id[pid].get("config_key", "")
        if not isinstance(key, str) or (expected_key and key != expected_key):
            return False, None, "config_key_mismatch"
        val = content.get("value")
        if not isinstance(val, (bool, int, float, str)):
            return False, None, "config_value_must_be_scalar"
        if len(json.dumps(content, ensure_ascii=False)) > MAX_PATCH_CHARS:
            return False, None, "content_too_large"
        return True, {"key": key, "value": val}, ""
    if kind == "command":
        if isinstance(content, list):
            if not all(isinstance(x, str) for x in content):
                return False, None, "command_list_must_be_strings"
            text = "\n".join(content)
        elif isinstance(content, str):
            text = content
        else:
            return False, None, "command_must_be_string_or_list"
        lines = [ln.strip() for ln in text.replace("\r\n", "\n").split("\n") if ln.strip()]
        if not lines:
            return False, None, "command_empty"
        if len(lines) > MAX_COMMAND_LINES:
            return False, None, "command_too_many_lines"
        cleaned: list[str] = []
        for ln in lines:
            if ln.startswith("/"):
                ln = ln[1:].strip()
            if not ln or len(ln) > MAX_COMMAND_LINE_LEN:
                return False, None, "command_line_too_long_or_empty"
            if any(ch in ln for ch in (";", "|", "&", "<", ">", "`", "$", "\\")):
                return False, None, "command_disallowed_character"
            if not _CMD_LINE_RE.match(ln):
                return False, None, "command_not_allowlisted"
            cleaned.append(ln)
        return True, "\n".join(cleaned), ""
    return False, None, "unknown_kind"


def apply_patches(
    patches: list[dict[str, Any]],
    req_by_id: dict[str, dict[str, Any]],
    manual_ids: set[str],
    draft: dict[str, Any],
    round_no: int,
) -> tuple[list[str], list[dict[str, Any]]]:
    applied: list[str] = []
    rejected: list[dict[str, Any]] = []
    for idx, patch in enumerate(patches):
        pid_raw = patch.get("id") if isinstance(patch, dict) else ""
        ok, norm, reason = validate_patch(patch, req_by_id, manual_ids)
        if not ok:
            rejected.append({"index": idx, "id": str(pid_raw or "")[:120], "reason": reason})
            continue
        pid = str(patch["id"]).strip()
        if pid in draft["implemented"]:
            rejected.append({"index": idx, "id": pid, "reason": "already_implemented"})
            continue
        req = req_by_id[pid]
        draft["implemented"][pid] = {
            "status": "implemented",
            "kind": req["kind"],
            "target": target_relpath(req),
            "content": norm,
            "round": round_no,
        }
        applied.append(pid)
    return applied, rejected


def parse_ai_response(text: str) -> list[dict[str, Any]]:
    if not isinstance(text, str) or not text.strip():
        raise ValueError("AI 응답이 비어 있습니다")
    s = text.strip()
    if s.startswith("```"):
        s = re.sub(r"^```[A-Za-z0-9_-]*\s*", "", s)
        s = re.sub(r"\s*```\s*$", "", s).strip()
    start = s.find("{")
    if start < 0:
        raise ValueError("AI 응답에서 JSON 객체를 찾지 못했습니다")
    try:
        obj, _end = json.JSONDecoder().raw_decode(s[start:])
    except json.JSONDecodeError as exc:
        raise ValueError(f"AI 응답 JSON 파싱 실패: {exc}") from exc
    if isinstance(obj, dict):
        if isinstance(obj.get("patches"), list):
            patches = obj["patches"]
        elif "id" in obj and "content" in obj:
            patches = [obj]
        else:
            raise ValueError("AI JSON 에 patches 배열이 없습니다")
    elif isinstance(obj, list):
        patches = obj
    else:
        raise ValueError("AI JSON 형식이 예상과 다릅니다")
    return [p for p in patches if isinstance(p, (dict, str))][:MAX_PATCHES_PER_ROUND]


# ---------------------------------------------------------------------------
# AI 제공자 호출
# ---------------------------------------------------------------------------
class AiApiError(Exception):
    def __init__(self, message: str, status: int | None = None, provider: str | None = None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.provider = provider


def _is_local_base(base: str | None) -> bool:
    if not base:
        return False
    try:
        host = (urlparse(base).hostname or "").lower()
    except ValueError:
        return False
    return host in ("localhost", "127.0.0.1", "::1", "0.0.0.0")


def _provider_is_local(provider: str, base: str | None = None) -> bool:
    return provider in ("ollama", "lmstudio", "mock") or _is_local_base(base)


def _post_ai_json(url: str, headers: dict[str, str], payload: dict[str, Any], timeout: int, api_key: str, provider: str) -> dict[str, Any]:
    data = json.dumps(payload).encode("utf-8")
    req_headers = dict(headers)
    req_headers.setdefault("Content-Type", "application/json")
    req_headers.setdefault("Accept", "application/json")
    request = urllib.request.Request(url, data=data, headers=req_headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            raw = resp.read(AI_MAX_RESPONSE_BYTES)
    except urllib.error.HTTPError as exc:
        try:
            body = exc.read(2000).decode("utf-8", errors="replace")
        except Exception:
            body = ""
        snippet = redact_secret(" ".join(body.split()), api_key)[:300]
        raise AiApiError(f"[{provider}] HTTP {exc.code}: {snippet}", status=exc.code, provider=provider) from exc
    except urllib.error.URLError as exc:
        reason = redact_secret(str(exc.reason), api_key)[:200]
        raise AiApiError(f"[{provider}] 연결 실패: {reason}", provider=provider) from exc
    except Exception as exc:
        raise AiApiError(f"[{provider}] 요청 실패: {redact_secret(str(exc), api_key)[:200]}", provider=provider) from exc
    try:
        parsed = json.loads(_decode_text(raw))
    except json.JSONDecodeError as exc:
        raise AiApiError(f"[{provider}] 응답 JSON 파싱 실패", provider=provider) from exc
    if not isinstance(parsed, dict):
        raise AiApiError(f"[{provider}] 응답이 JSON 객체가 아닙니다", provider=provider)
    return parsed


def _extract_gemini_text(data: dict[str, Any]) -> str:
    parts: list[str] = []
    for cand in (data.get("candidates") or [])[:3]:
        if isinstance(cand, dict) and isinstance(cand.get("content"), dict):
            for part in cand["content"].get("parts") or []:
                if isinstance(part, dict) and isinstance(part.get("text"), str):
                    parts.append(part["text"])
        if parts:
            break
    return "".join(parts).strip()


def _extract_chat_text(data: dict[str, Any]) -> str:
    choices = data.get("choices")
    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
        msg = choices[0].get("message")
        if isinstance(msg, dict):
            content = msg.get("content")
            if isinstance(content, str):
                return content.strip()
            if isinstance(content, list):
                return "".join(p.get("text", "") for p in content if isinstance(p, dict)).strip()
    msg = data.get("message")
    if isinstance(msg, dict) and isinstance(msg.get("content"), str):
        return msg["content"].strip()
    return ""


def _call_gemini(api_key: str, prompt: str, model: str, base: str, timeout: int, max_tokens: int) -> tuple[str, str]:
    cfg = AI_PROVIDERS["gemini"]
    root = (base or cfg["default_base"]).rstrip("/")
    if not root.endswith("/v1beta"):
        root += "/v1beta"
    candidates = [m for m in [model] + cfg["fallback_models"] if m]
    last_err: AiApiError | None = None
    for m in dict.fromkeys(candidates):
        if not re.match(r"^[A-Za-z0-9._:/@-]+$", m):
            continue
        url = f"{root}/models/{quote(m, safe='')}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": AI_SYSTEM_PROMPT}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": max_tokens},
        }
        try:
            data = _post_ai_json(url, {"x-goog-api-key": api_key}, payload, timeout, api_key, "gemini")
        except AiApiError as exc:
            last_err = exc
            if exc.status in (404, 429, 503):
                continue
            raise
        text = _extract_gemini_text(data)
        if text:
            return text, m
        last_err = AiApiError("[gemini] 응답에 텍스트가 없습니다", provider="gemini")
    raise last_err or AiApiError("[gemini] 사용 가능한 모델이 없습니다", provider="gemini")


def _call_claude(api_key: str, prompt: str, model: str, base: str, timeout: int, max_tokens: int) -> tuple[str, str]:
    cfg = AI_PROVIDERS["claude"]
    root = (base or cfg["default_base"]).rstrip("/")
    if not root.endswith("/v1"):
        root += "/v1"
    url = root + "/messages"
    payload = {
        "model": model,
        "max_tokens": max_tokens,
        "system": AI_SYSTEM_PROMPT,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
    }
    headers = {"x-api-key": api_key, "anthropic-version": cfg.get("anthropic_version", "2023-06-01")}
    data = _post_ai_json(url, headers, payload, timeout, api_key, "claude")
    parts = [it.get("text", "") for it in (data.get("content") or []) if isinstance(it, dict) and it.get("type") == "text"]
    text = "".join(parts).strip()
    if not text:
        raise AiApiError("[claude] 응답에 텍스트가 없습니다", provider="claude")
    return text, model


def _chat_completions_url(provider: str, base: str) -> str:
    b = (base or "").rstrip("/")
    if b.endswith("/chat/completions"):
        return b
    if b.endswith("/v1"):
        return b + "/chat/completions"
    if provider in ("ollama", "lmstudio"):
        return b + "/v1/chat/completions"
    return b + "/chat/completions"


def _call_openai_compatible(provider: str, api_key: str, prompt: str, model: str, base: str, timeout: int, max_tokens: int) -> tuple[str, str]:
    cfg = AI_PROVIDERS[provider]
    url = _chat_completions_url(provider, base or cfg["default_base"])
    payload: dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": AI_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "stream": False,
        "max_tokens": max_tokens,
    }
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    data = _post_ai_json(url, headers, payload, timeout, api_key, provider)
    text = _extract_chat_text(data)
    if not text:
        raise AiApiError(f"[{provider}] 응답에 텍스트가 없습니다", provider=provider)
    return text, model


def call_ai_provider(cfg: dict[str, Any], prompt: str) -> tuple[str, str]:
    provider = cfg["provider"]
    api_key = cfg.get("api_key") or ""
    model = cfg.get("model") or ""
    base = cfg.get("base") or ""
    timeout = int(cfg.get("timeout") or 120)
    max_tokens = int(cfg.get("max_tokens") or AI_DEFAULT_MAX_TOKENS)
    if provider == "gemini":
        return _call_gemini(api_key, prompt, model, base, timeout, max_tokens)
    if provider == "claude":
        return _call_claude(api_key, prompt, model, base, timeout, max_tokens)
    if provider in ("deepseek", "openai", "ollama", "lmstudio"):
        return _call_openai_compatible(provider, api_key, prompt, model, base, timeout, max_tokens)
    raise AiApiError(f"지원하지 않는 AI 제공자입니다: {provider}", provider=provider)


def resolve_ai_config(
    provider: str = "auto",
    model: str | None = None,
    base: str | None = None,
    api_key: str | None = None,
    timeout: int = 120,
    unlimited: bool = False,
    env: dict[str, str] | None = None,
) -> dict[str, Any]:
    env = dict(os.environ if env is None else env)
    prov = (provider or "auto").strip().lower()
    if prov == "mock":
        cfg = {"provider": "mock", "model": model or "mock", "base": "", "api_key": api_key or "", "timeout": timeout, "max_tokens": AI_DEFAULT_MAX_TOKENS, "key_present": bool(api_key)}
        return cfg
    if prov == "auto":
        chosen = None
        for cand in AI_PROVIDER_ORDER:
            meta = AI_PROVIDERS[cand]
            if env.get(meta["env_key"]):
                chosen = cand
                break
        prov = chosen or "ollama"
    if prov not in AI_PROVIDERS:
        raise ValueError(f"알 수 없는 AI 제공자입니다: {provider!r} (gemini, deepseek, openai, claude, ollama, lmstudio, mock)")
    meta = AI_PROVIDERS[prov]
    key = api_key if api_key is not None else env.get(meta["env_key"], "")
    if not key and not meta.get("optional_key"):
        raise ValueError(
            f"{prov} API 키가 없습니다. 환경변수 {meta['env_key']} 를 설정하거나 "
            f"로컬 LLM(--ai-provider ollama, 기본 모델 crossplay-admin) 또는 --ai-provider mock 을 사용하세요."
        )
    mdl = model or env.get(meta["env_model"]) or meta["default_model"]
    if prov == "lmstudio" and not mdl:
        mdl = "local-model"
    bse = base or env.get(meta["env_base"]) or meta["default_base"]
    if unlimited and not _provider_is_local(prov, bse):
        raise ValueError("--unlimited 는 로컬 LLM(ollama/lmstudio/mock 또는 로컬 URL) 전용입니다.")
    return {
        "provider": prov,
        "model": mdl,
        "base": bse,
        "api_key": key,
        "timeout": timeout,
        "max_tokens": AI_DEFAULT_MAX_TOKENS,
        "key_present": bool(key),
        "env_key": meta["env_key"],
    }


class MockAiRunner:
    """zero-key 테스트용 mock AI 러너. 응답 리스트: {"patches":[...]} / {"text": "..."} / {"error": "..."}."""

    def __init__(self, responses: list[Any], model: str = "mock-1"):
        self.responses = list(responses or [])
        self.model = model
        self.calls = 0
        self.prompts: list[str] = []

    def __call__(self, prompt: str, round_no: int, _context: dict[str, Any]) -> str:
        self.calls += 1
        self.prompts.append(prompt)
        idx = round_no - 1
        if idx < len(self.responses):
            item = self.responses[idx]
        else:
            item = {"patches": []}
        if isinstance(item, str):
            return item
        if isinstance(item, dict):
            if "error" in item:
                raise AiApiError(str(item["error"]), provider="mock")
            if "text" in item and "patches" not in item:
                return str(item["text"])
            return json.dumps(item, ensure_ascii=False)
        return json.dumps({"patches": []})


# ---------------------------------------------------------------------------
# 프롬프트
# ---------------------------------------------------------------------------
def build_prompt(
    spec: dict[str, Any],
    requirements: list[dict[str, Any]],
    draft: dict[str, Any],
    score_info: dict[str, Any],
    manual: list[dict[str, Any]],
    round_no: int,
    target_score: int,
    last_rejected: list[dict[str, Any]],
) -> str:
    by_kind: dict[str, list[str]] = {}
    for req in requirements:
        by_kind.setdefault(req["kind"], []).append(req["id"])
    lines = [
        f"[ROUND {round_no}] NeoForge parity patch request",
        f"mod: {spec.get('mod_id')} {spec.get('mod_version')} | mc: {spec.get('mc_version') or 'unknown'} | current score: {score_info['score']}% | target: {target_score}%",
        f"portable total: {score_info['total']} | implemented: {score_info['valid']} | missing: {len(score_info['missing'])}",
        "kinds: " + ", ".join(f"{k}={len(v)}" for k, v in sorted(by_kind.items())),
        "",
        "PORTABLE REQUIREMENTS (id | kind | status | source | original excerpt):",
    ]
    implemented = draft.get("implemented", {})
    budget = 16000
    for req in requirements:
        status = "implemented" if req["id"] in implemented else "MISSING"
        excerpt = _truncate(req.get("detail", ""), 300).replace("\n", " ")
        line = f"- {req['id']} | {req['kind']} | {status} | {req.get('source', '')} | {excerpt}"
        if budget - len(line) < 0:
            lines.append("- ...[truncated]")
            break
        lines.append(line)
        budget -= len(line) + 1
    lines.append("")
    lines.append("MANUAL_REQUIRED (NEVER patch these ids; they are intentionally not auto-converted):")
    for m in manual[:60]:
        lines.append(f"- {m['id']} | {m['category']} | {m.get('source', '')}")
    if not manual:
        lines.append("- (none)")
    lines.append("")
    lines.append("MISSING IDS TO FIX NOW (only these ids may be patched):")
    for mid in score_info["missing"][:80]:
        lines.append(f"- {mid}")
    if last_rejected:
        lines.append("")
        lines.append("PREVIOUSLY REJECTED PATCHES (do not repeat the same mistake):")
        for r in last_rejected[:20]:
            lines.append(f"- id={r.get('id')} reason={r.get('reason')}")
    lines += [
        "",
        "CONTENT RULES (allowlist validation will reject anything else):",
        "- item: JSON object containing top-level \"minecraft:item\" (Bedrock behavior pack item).",
        "- block: JSON object containing top-level \"minecraft:block\".",
        "- recipe: JSON object with a key starting \"minecraft:recipe_\" (shaped/shapeless/etc).",
        "- event: JSON object with at least one scalar field (e.g. {\"trigger\":\"...\",\"handler\":\"...\"}).",
        "- config: JSON object exactly {\"key\":\"<same key>\",\"value\": <bool|number|string>}.",
        "- command: string or array of Bedrock-shape mcfunction lines (e.g. \"effect @s speed 10 1\"). No shell characters.",
        "- Never use keys __proto__, constructor, prototype. Max 16KB per patch.",
        "Return ONLY JSON: {\"patches\":[{\"id\":\"...\",\"content\": ...}]}",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# 초안/리포트 쓰기
# ---------------------------------------------------------------------------
def _deterministic_uuid(seed: str) -> str:
    return str(uuid.UUID(hashlib.sha256(seed.encode("utf-8")).hexdigest()[:32]))


def write_draft(draft_dir: Path, spec: dict[str, Any], draft: dict[str, Any], requirements: list[dict[str, Any]]) -> list[str]:
    draft_dir.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    req_by_id = {r["id"]: r for r in requirements}
    modid = spec["mod_id"]

    bp = draft_dir / "behavior_pack"
    bp.mkdir(parents=True, exist_ok=True)
    manifest = {
        "format_version": 2,
        "header": {
            "name": f"{spec.get('mod_name') or modid} Parity Draft",
            "description": f"Bedrock-compatible draft scaffold for {modid} (generated by {GENERATOR})",
            "uuid": _deterministic_uuid(f"{modid}:behavior_pack:header"),
            "version": [1, 0, 0],
        },
        "modules": [
            {
                "type": "data",
                "uuid": _deterministic_uuid(f"{modid}:behavior_pack:module:data"),
                "version": [1, 0, 0],
            }
        ],
    }
    (bp / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    written.append("behavior_pack/manifest.json")

    pd = draft_dir / "paper_datapack"
    pd.mkdir(parents=True, exist_ok=True)
    (pd / "pack.mcmeta").write_text(
        json.dumps({"pack": {"pack_format": 61, "description": "Parity draft Paper datapack mirror"}}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    written.append("paper_datapack/pack.mcmeta")

    for pid, entry in sorted(draft.get("implemented", {}).items()):
        req = req_by_id.get(pid)
        if not req:
            continue
        rel = entry["target"]
        target = draft_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        kind = entry["kind"]
        content = entry["content"]
        if kind == "command":
            text = str(content)
            target.write_text(text + "\n", encoding="utf-8")
            mirror = pd / "data" / _slug(modid) / "functions" / (Path(rel).stem + ".mcfunction")
            mirror.parent.mkdir(parents=True, exist_ok=True)
            mirror.write_text(text + "\n", encoding="utf-8")
            written.append(rel)
            written.append(str(mirror.relative_to(draft_dir)))
        else:
            target.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            written.append(rel)

    manual_entries = spec.get("manual_required", [])
    (draft_dir / "manual_required.json").write_text(
        json.dumps(
            {
                "note": "이 항목들은 manual_required 입니다. 자동 변환/가짜 구현하지 않습니다.",
                "manual_required": manual_entries,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    written.append("manual_required.json")
    (draft_dir / "draft_state.json").write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    written.append("draft_state.json")
    readme = "\n".join(
        [
            "[Parity Draft 초안 — 자동 생성]",
            f"- 모드: {modid} ({spec.get('mod_name', '')})",
            "- behavior_pack/: Bedrock 호환 초안(items, blocks, recipes, functions, scripts, config)",
            "- paper_datapack/: Paper 데이터팩 미러(commands)",
            "- manual_required.json: 자동 변환하지 않는 수동 구현 항목(셰이더/3D 렌더/GUI/코어믹신)",
            "- draft_state.json: 구현 상태 원본. PARITY_DIFF_REPORT.md 와 parity_report.json 을 함께 보세요.",
        ]
    )
    (draft_dir / "README_KO.txt").write_text(readme + "\n", encoding="utf-8")
    written.append("README_KO.txt")
    return written


STOP_REASON_KO = {
    "TARGET_REACHED": "목표 점수 도달 — 반복 루프 정상 종료",
    "MAX_ROUNDS": "최대 라운드 도달 — 남은 항목은 수동/AI 추가 실행 필요",
    "STALLED_NO_PROGRESS": "3회 연속 동일 오류 또는 진행 정체 — 안전 중단",
    "PREPARE_ONLY": "초안 준비만 수행(AI 호출 없음)",
}


def build_markdown_report(report: dict[str, Any]) -> str:
    cfg = report["config"]
    progression = [report["initial_score"]] + [r["score"] for r in report["rounds"]]
    prog_text = " → ".join(f"{s}%" for s in progression)
    lines = [
        "# NeoForge → Paper/Bedrock Parity Diff Report",
        "",
        f"- 생성기: `{GENERATOR}` v{GENERATOR_VERSION}",
        f"- 입력: `{report['input']['path']}` ({report['input']['kind']}, sha256 `{report['input']['sha256'][:16]}…`)",
        f"- 모드: `{report['mod']['id']}` v{report['mod']['version']} — {report['mod'].get('name', '')}",
        f"- AI: provider `{report['ai']['provider']}` / model `{report['ai']['model']}` / key_present `{str(report['ai']['key_present']).lower()}` / env_key `{report['ai'].get('env_key')}`",
        "- 보안: API 키 값은 이 리포트·초안·로그 어디에도 기록하지 않습니다(자동 마스킹).",
        "",
        "## 요약",
        f"- 시작 점수: **{report['initial_score']}%** → 최종 점수: **{report['final_score']}%** (목표 {cfg['target_score']}%)",
        f"- 중단 사유: `{report['stop_reason']}` — {STOP_REASON_KO.get(report['stop_reason'], '')}",
        f"- 라운드 수: {len(report['rounds'])} (max_rounds={cfg['max_rounds']}, unlimited={str(cfg['unlimited']).lower()}, stall_limit={cfg['stall_limit']})",
        f"- portable 항목: {report['portable_total']}개 (구현 {report['portable_implemented']}개, 남음 {len(report['remaining_missing'])}개)",
        f"- manual_required 항목: {len(report['manual_required'])}개 — 자동 변환/가짜 구현 안 함",
        "",
        "## 점수 추이 (round-by-round)",
        "",
        prog_text,
        "",
        "| 라운드 | 점수 | 증감 | 적용 | 거부 | 상태 |",
        "| --- | --- | --- | --- | --- | --- |",
        f"| 0 (초안) | {report['initial_score']}% | - | {report['initial_implemented']}개 스캐폴드 | - | initial_draft |",
    ]
    for r in report["rounds"]:
        delta = r["delta"]
        delta_txt = f"+{delta}" if delta > 0 else str(delta)
        lines.append(
            f"| {r['round']} | {r['score']}% | {delta_txt} | {len(r['applied'])}개 | {len(r['rejected'])}개 | {r['ai_status']} |"
        )
    lines += ["", "## 라운드별 수정 내역"]
    if not report["rounds"]:
        lines.append("- 라운드가 실행되지 않았습니다(이미 목표 달성 또는 prepare-only).")
    for r in report["rounds"]:
        lines.append(f"### 라운드 {r['round']} — {r['score']}% ({'+' if r['delta'] >= 0 else ''}{r['delta']})")
        lines.append(f"- AI 상태: `{r['ai_status']}`" + (f" / 오류: `{r['error']}`" if r.get("error") else ""))
        if r["applied"]:
            lines.append("- 적용된 항목:")
            for pid in r["applied"]:
                lines.append(f"  - `{pid}`")
        else:
            lines.append("- 적용된 항목: 없음")
        if r["rejected"]:
            lines.append("- 거부된 패치(allowlist):")
            for rej in r["rejected"]:
                lines.append(f"  - `{rej.get('id')}` → `{rej.get('reason')}`")
        lines.append("")
    lines.append("## 남은 portable 항목")
    if report["remaining_missing"]:
        for mid in report["remaining_missing"]:
            lines.append(f"- [ ] `{mid}`")
    else:
        lines.append("- 없음 (모든 portable 항목이 초안에 구현됨)")
    lines += ["", "## 수동 구현 필요 (manual_required) — 가짜 구현 금지"]
    if report["manual_required"]:
        lines.append("아래 항목은 클라이언트 3D 렌더링·셰이더·커스텀 GUI·코어믹신 등으로 자동 변환하지 않았습니다. 정직하게 분리된 수동 작업입니다.")
        lines.append("")
        for m in report["manual_required"]:
            lines.append(f"- `{m['id']}` — category `{m['category']}` | source `{m.get('source', '')}`")
            if m.get("note"):
                lines.append(f"  - {m['note']}")
    else:
        lines.append("- 없음")
    lines += [
        "",
        "## Allowlist 검증 요약",
        f"- 누적 거부 패치: {report['rejected_total']}개",
        "- AI 는 content 만 제안하며, 대상 경로는 ID 에서 결정적으로 매핑됩니다(경로 임의 지정 불가).",
        "- manual_required ID 또는 셰이더/렌더/GUI/믹신 종류는 `manual_required_not_faked` 로 거부합니다.",
    ]
    if report["rejected_examples"]:
        for rej in report["rejected_examples"][:30]:
            lines.append(f"  - round {rej.get('round')} · `{rej.get('id')}` → `{rej.get('reason')}`")
    lines += [
        "",
        "## 한계 고지",
        "- 이 초안은 Bedrock behavior pack/Paper 데이터팩 호환 스캐폴드 수준이며, 실제 서버·클라이언트에서의 런타임 검증은 별도입니다.",
        "- .class 바이트코드 원본은 외부 AI 로 전송하지 않습니다. 구조·문자열 단서와 데이터 파일만 사용합니다.",
        "- manual_required 항목은 점수(parity_score)에 포함되지 않으며, 자동으로 '구현됨' 처리되지 않습니다.",
    ]
    return "\n".join(lines) + "\n"


def _write_report_files(out_dir: Path, report: dict[str, Any], secret: str | None) -> None:
    report = _redact_obj(report, secret)
    md = redact_secret(build_markdown_report(report), secret)
    json_text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if secret:
        if secret in json_text or secret in md:
            json_text = json_text.replace(secret, "***REDACTED***")
            md = md.replace(secret, "***REDACTED***")
        assert secret not in json_text and secret not in md, "secret leakage detected"
    (out_dir / "parity_report.json").write_text(json_text, encoding="utf-8")
    (out_dir / "PARITY_DIFF_REPORT.md").write_text(md, encoding="utf-8")


# ---------------------------------------------------------------------------
# 메인 루프
# ---------------------------------------------------------------------------
def run_parity_loop(
    input_path: str | os.PathLike[str],
    out_dir: str | os.PathLike[str],
    *,
    target_score: int = DEFAULT_TARGET_SCORE,
    max_rounds: int = DEFAULT_MAX_ROUNDS,
    unlimited: bool = False,
    provider: str = "auto",
    model: str | None = None,
    base: str | None = None,
    api_key: str | None = None,
    timeout: int = 120,
    mock_responses: list[Any] | None = None,
    ai_callable: Callable[[str, int, dict[str, Any]], str] | None = None,
    env: dict[str, str] | None = None,
    mc_version_hint: str | None = None,
    prepare_only: bool = False,
) -> dict[str, Any]:
    if not isinstance(target_score, int) or not (0 <= target_score <= 100):
        raise ValueError("target_score 는 0~100 정수여야 합니다.")
    if not isinstance(max_rounds, int) or max_rounds < 1:
        raise ValueError("max_rounds 는 1 이상 정수여야 합니다.")

    cfg: dict[str, Any]
    runner: Callable[[str, int, dict[str, Any]], str] | None = ai_callable
    if provider == "mock" or (ai_callable is not None and provider == "auto"):
        cfg = resolve_ai_config("mock", model=model, api_key=api_key, timeout=timeout, unlimited=unlimited, env=env)
        if isinstance(ai_callable, MockAiRunner):
            runner = ai_callable
        elif ai_callable is None:
            runner = MockAiRunner(mock_responses or [], model=model or "mock-1")
    elif ai_callable is not None:
        cfg = resolve_ai_config(provider, model=model, base=base, api_key=api_key, timeout=timeout, unlimited=unlimited, env=env)
    elif prepare_only:
        cfg = {"provider": "none", "model": "-", "base": "", "api_key": api_key or "", "timeout": timeout, "max_tokens": 0, "key_present": bool(api_key), "env_key": None}
    else:
        cfg = resolve_ai_config(provider, model=model, base=base, api_key=api_key, timeout=timeout, unlimited=unlimited, env=env)
        runner = None

    secret = cfg.get("api_key") or api_key or ""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    # Stage 1
    spec = load_spec(input_path, mc_version_hint)
    requirements = build_requirements(spec)
    req_by_id = {r["id"]: r for r in requirements}
    manual = spec.get("manual_required", [])
    manual_ids = {m["id"] for m in manual}
    (out / "spec.json").write_text(json.dumps(_redact_obj(spec, secret), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Stage 2
    draft = make_initial_draft(spec, requirements)
    draft_dir = out / "draft"
    write_draft(draft_dir, spec, draft, requirements)

    score_info = score_draft(requirements, draft)
    initial_score = score_info["score"]
    initial_implemented = score_info["valid"]
    prev_score = initial_score
    prev_fp = diff_fingerprint(score_info, [])
    prev_err_sig: str | None = None
    flat_streak = 0
    error_streak = 0
    last_rejected: list[dict[str, Any]] = []

    stop_reason: str | None = None
    if prepare_only:
        stop_reason = "PREPARE_ONLY"
    elif initial_score >= target_score:
        stop_reason = "TARGET_REACHED"

    history: list[dict[str, Any]] = []
    rejected_total = 0
    rejected_examples: list[dict[str, Any]] = []
    round_no = 0
    provider_label = cfg.get("provider", "mock") if runner is not None or cfg.get("provider") != "none" else "none"
    model_label = cfg.get("model", "-") if cfg.get("provider") != "none" else "-"

    while stop_reason is None:
        if not unlimited and round_no >= max_rounds:
            stop_reason = "MAX_ROUNDS"
            break
        round_no += 1
        t0 = time.monotonic()
        missing_now = score_info["missing"]
        prompt = build_prompt(spec, requirements, draft, score_info, manual, round_no, target_score, last_rejected)
        applied: list[str] = []
        rejected: list[dict[str, Any]] = []
        ai_error: str | None = None
        round_provider = provider_label
        round_model = model_label
        try:
            if runner is not None:
                raw_text = runner(prompt, round_no, {"score": score_info["score"], "missing": missing_now})
                round_provider = "mock"
                round_model = getattr(runner, "model", None) or model_label
            else:
                raw_text, used_model = call_ai_provider(cfg, prompt)
                round_provider = cfg["provider"]
                round_model = used_model
            try:
                patches = parse_ai_response(raw_text)
            except ValueError as exc:
                raise ValueError(str(exc)) from exc
            applied, rejected = apply_patches(patches, req_by_id, manual_ids, draft, round_no)
        except Exception as exc:  # noqa: BLE001 - 모든 AI/파싱 오류를 리포트에 안전 기록
            ai_error = sanitize_error(exc, secret=secret)
            applied, rejected = [], []

        write_draft(draft_dir, spec, draft, requirements)
        score_info = score_draft(requirements, draft)
        new_score = score_info["score"]
        delta = new_score - prev_score
        fp = diff_fingerprint(score_info, rejected)
        if fp == prev_fp and new_score <= prev_score:
            flat_streak += 1
        else:
            flat_streak = 0
        err_sig = hashlib.sha256(ai_error.encode("utf-8")).hexdigest()[:16] if ai_error else None
        if err_sig is not None:
            error_streak = error_streak + 1 if err_sig == prev_err_sig else 1
        else:
            error_streak = 0
        prev_err_sig = err_sig

        rejected_total += len(rejected)
        for rej in rejected:
            if len(rejected_examples) < 100:
                rejected_examples.append({"round": round_no, **rej})

        entry = {
            "round": round_no,
            "score": new_score,
            "delta": delta,
            "applied": applied,
            "rejected": rejected,
            "missing_count": len(score_info["missing"]),
            "ai_status": "ok" if ai_error is None else "error",
            "error": ai_error,
            "provider": round_provider,
            "model": round_model,
            "stall_streak": flat_streak,
            "error_streak": error_streak,
            "duration_ms": int((time.monotonic() - t0) * 1000),
        }
        history.append(entry)
        draft.setdefault("history", []).append(
            {"round": round_no, "score": new_score, "delta": delta, "applied": applied, "rejected_count": len(rejected), "ai_status": entry["ai_status"]}
        )
        prev_score = new_score
        prev_fp = fp
        last_rejected = rejected

        if new_score >= target_score:
            stop_reason = "TARGET_REACHED"
        elif flat_streak >= STALL_LIMIT or error_streak >= STALL_LIMIT:
            stop_reason = "STALLED_NO_PROGRESS"
        elif not unlimited and round_no >= max_rounds:
            stop_reason = "MAX_ROUNDS"

    # 마지막 초안 상태 저장
    write_draft(draft_dir, spec, draft, requirements)

    report: dict[str, Any] = {
        "generator": GENERATOR,
        "generator_version": GENERATOR_VERSION,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "input": spec["input"],
        "mod": {"id": spec["mod_id"], "name": spec.get("mod_name", ""), "version": spec.get("mod_version", ""), "mc_version": spec.get("mc_version", "")},
        "ai": {
            "provider": provider_label if history else cfg.get("provider", "none"),
            "model": model_label if history else cfg.get("model", "-"),
            "key_present": bool(cfg.get("key_present")) or bool(api_key),
            "env_key": cfg.get("env_key"),
            "hardcoded_key": False,
        },
        "config": {
            "target_score": target_score,
            "max_rounds": max_rounds,
            "unlimited": bool(unlimited),
            "stall_limit": STALL_LIMIT,
        },
        "stats": spec.get("stats", {}),
        "portable_total": len(requirements),
        "portable_implemented": score_info["valid"],
        "initial_score": initial_score,
        "initial_implemented": initial_implemented,
        "final_score": score_info["score"],
        "score_progression": [initial_score] + [r["score"] for r in history],
        "stop_reason": stop_reason,
        "rounds": history,
        "per_kind": score_info["per_kind"],
        "remaining_missing": score_info["missing"],
        "manual_required": manual,
        "manual_required_count": len(manual),
        "rejected_total": rejected_total,
        "rejected_examples": rejected_examples,
        "notes": spec.get("notes", []),
        "draft_dir": str(draft_dir),
        "artifacts": {
            "report_json": str(out / "parity_report.json"),
            "report_md": str(out / "PARITY_DIFF_REPORT.md"),
            "spec_json": str(out / "spec.json"),
            "draft_state": str(draft_dir / "draft_state.json"),
        },
    }
    _write_report_files(out, report, secret)
    return report


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="NeoForge/Java 모드 → Paper/Bedrock 반복 패리티 비교·정제 루프 (stdlib 전용)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("input", help="입력 .jar 또는 구조화 stage manifest .json")
    parser.add_argument("--out", default="parity_out", help="출력 폴더 (기본 ./parity_out)")
    parser.add_argument("--target-score", type=int, default=DEFAULT_TARGET_SCORE, help="목표 parity_score %% (기본 90)")
    parser.add_argument("--max-rounds", type=int, default=DEFAULT_MAX_ROUNDS, help="최대 라운드 (기본 6)")
    parser.add_argument("--unlimited", action="store_true", help="로컬 LLM 전용: max_rounds 무시(정체 안전 중단은 유지)")
    parser.add_argument("--ai-provider", default="auto", choices=["auto", "gemini", "deepseek", "openai", "claude", "ollama", "lmstudio", "mock"], help="AI 제공자 (기본 auto)")
    parser.add_argument("--ai-model", default=None, help="AI 모델 (Ollama 기본: crossplay-admin)")
    parser.add_argument("--ai-base", default=None, help="API base URL override")
    parser.add_argument("--ai-timeout", type=int, default=120, help="HTTP timeout 초 (기본 120)")
    parser.add_argument("--mock-ai-file", default=None, help="mock 응답 JSON 배열 파일 (zero-key 테스트)")
    parser.add_argument("--mc-version", default=None, help="선택: 대상 Minecraft 버전 힌트")
    parser.add_argument("--prepare-only", action="store_true", help="Stage 1~2 초안만 만들고 AI 호출 없이 종료")
    args = parser.parse_args(argv)

    mock_responses = None
    if args.mock_ai_file:
        try:
            mock_responses = json.loads(Path(args.mock_ai_file).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"[ERROR] mock 파일을 읽을 수 없습니다: {exc}", file=sys.stderr)
            return 2
        if not isinstance(mock_responses, list):
            print("[ERROR] --mock-ai-file 은 JSON 배열이어야 합니다.", file=sys.stderr)
            return 2
    prov = args.ai_provider
    if prov == "mock" and mock_responses is None:
        print("[ERROR] --ai-provider mock 에는 --mock-ai-file 이 필요합니다.", file=sys.stderr)
        return 2
    if mock_responses is not None and prov == "auto":
        prov = "mock"

    try:
        report = run_parity_loop(
            args.input,
            args.out,
            target_score=args.target_score,
            max_rounds=args.max_rounds,
            unlimited=args.unlimited,
            provider=prov,
            model=args.ai_model,
            base=args.ai_base,
            timeout=args.ai_timeout,
            mock_responses=mock_responses,
            mc_version_hint=args.mc_version,
            prepare_only=args.prepare_only,
        )
    except ValueError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 2

    prog = " → ".join(f"{s}%" for s in report["score_progression"])
    print(f"[요약] {report['mod']['id']} v{report['mod']['version']} — 점수 추이: {prog}")
    print(f"[요약] 최종 {report['final_score']}% / 목표 {report['config']['target_score']}% / 중단: {report['stop_reason']} / 라운드 {len(report['rounds'])}")
    print(f"[요약] portable {report['portable_total']}개 (남음 {len(report['remaining_missing'])}개) · manual_required {report['manual_required_count']}개 (자동 변환 안 함)")
    print(f"[리포트] {Path(args.out) / 'PARITY_DIFF_REPORT.md'}")
    if report["stop_reason"] == "TARGET_REACHED":
        return 0
    if report["stop_reason"] == "STALLED_NO_PROGRESS":
        return 3
    if report["stop_reason"] == "MAX_ROUNDS":
        return 4
    return 0


if __name__ == "__main__":
    sys.exit(main())
