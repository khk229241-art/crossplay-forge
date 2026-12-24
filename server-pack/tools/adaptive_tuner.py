#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CrossPlay Forge — 3단계 스마트 적응형 자동 조절 + AI 보조/위임 모듈 (adaptive_tuner.py)

3가지 모드:
  1. rule        — 결정적 규칙 엔진 (기본 · API 키 불필요)
  2. hybrid      — 규칙 엔진 결과 + 선택 AI 보조 (진단·이유 설명, 실패 시 규칙 모드로 자동 폴백)
  3. ai_delegate — 명시적 옵트인 + 하드 안전 가드레일 안에서만 AI가 허용 키를 제안·적용

절대 규칙 (코드로 강제):
  - 허용 목록(ALLOWED_SPECS) 밖의 키는 거부한다.
  - 하드 범위를 벗어난 값은 거부한다 (view-distance 2~32, simulation-distance 2~16,
    jvm_ram_mb는 전체 RAM에서 OS 여유분을 남긴 안전 상한 이하 등).
  - geyser_transport 는 Bedrock 26.60+ 필수인 "nethernet" 고정, Bedrock 포트는 19132 TCP+UDP.
  - 방화벽 규칙, Windows Smart App Control/Defender 변경, 파일 삭제, 결제/클라우드 VM 생성,
    API 키·비밀값 노출은 어떤 모드에서도 차단한다.
  - 적용 전 항상 타임스탬프 백업을 만들고, 1-click 롤백(rollback)으로 바이트 단위 복원한다.
  - API 키/비밀값은 AI 프롬프트와 자식 프로세스 환경변수에서 제거·마스킹한다.

표준 라이브러리만 사용합니다 (추가 pip 의존성 없음).
"""
from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
import os
import re
import shutil
import socket
import sys
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Sequence
from urllib import error as _urlerror
from urllib import parse as _urlparse
from urllib import request as _urlrequest

VERSION = "1.0.0"
MODES = ("rule", "hybrid", "ai_delegate")
MOBILE_BRIDGE_MIN_PORT = 19132

# ---------------------------------------------------------------------------
# 허용 목록 · 하드 범위 · 차단 규칙
# ---------------------------------------------------------------------------

BEDROCK_PORT = 19132
JAVA_PORT_DEFAULT = 25565
GEYSER_TRANSPORT_PINNED = "nethernet"

ALLOWED_SPECS: dict[str, dict[str, Any]] = {
    "view-distance": {"kind": "int", "min": 2, "max": 32},
    "simulation-distance": {"kind": "int", "min": 2, "max": 16},
    "max-players": {"kind": "int", "min": 1, "max": 200},
    "motd": {"kind": "str", "min_len": 1, "max_len": 120},
    "difficulty": {"kind": "enum", "values": ("peaceful", "easy", "normal", "hard")},
    "gamemode": {"kind": "enum", "values": ("survival", "creative", "adventure")},
    "jvm_ram_mb": {"kind": "int", "min": 512, "max": 65536},  # 동적 상한은 jvm_bounds() 참고
    "tab_enabled": {"kind": "bool"},
    "geyser_transport": {"kind": "enum", "values": (GEYSER_TRANSPORT_PINNED,)},
    "compression_level": {"kind": "int", "min": 0, "max": 6},
}
ALLOWED_KEYS: tuple[str, ...] = tuple(ALLOWED_SPECS.keys())

# 변경 키 순서(한국어 diff 요약 정렬용)
KEY_ORDER: tuple[str, ...] = (
    "jvm_ram_mb",
    "view-distance",
    "simulation-distance",
    "max-players",
    "difficulty",
    "gamemode",
    "motd",
    "geyser_transport",
    "compression_level",
    "tab_enabled",
)

SERVER_PROPERTIES_KEYS: tuple[str, ...] = (
    "view-distance",
    "simulation-distance",
    "max-players",
    "motd",
    "difficulty",
    "gamemode",
)

# 절대 허용하지 않는 행동 카테고리 (키 이름·액션 문자열·미지 필드 검사에 사용)
BLOCKED_PATTERNS: dict[str, tuple[str, ...]] = {
    "firewall": (
        "firewall", "방화벽", "netsh", "advfirewall", "iptables", "ufw", "portproxy", "winipcfg",
        "port forwarding rule", "포트포워딩 규칙",
    ),
    "windows_security": (
        "defender", "smart app control", "smart_app_control", "smart_app", "smartappcontrol",
        "스마트 앱 컨트롤", "스마트앱컨트롤", "set-mppreference", "add-mppreference", "uac",
        "antivirus", "백신", "보안 정책",
    ),
    "file_delete": (
        "delete", "remove-file", "remove file", "파일 삭제", "파일삭제", "삭제", "rm -rf",
        "rm -fr", "del /", "unlink", "shutil.rmtree", "os.remove", "format c:",
    ),
    "billing_vm": (
        "billing", "결제", "과금", "payment", "credit card", "vm create", "create instance",
        "create vm", "oracle cloud", "오라클 인스턴스", "terraform", "provision", "유료 서버 생성",
    ),
    "secret_exposure": (
        "api_key", "apikey", "api key", "secret_key", "secret", "password", "passwd", "token",
        "credential", "private key", "비밀번호", "토큰", "인증키", "열쇠", ".env",
    ),
}

BLOCKED_ACTION_LABELS_KO: dict[str, str] = {
    "firewall": "방화벽 규칙 변경",
    "windows_security": "Windows Smart App Control/Defender 변경",
    "file_delete": "파일 삭제",
    "billing_vm": "결제·클라우드 VM 생성",
    "secret_exposure": "API 키·비밀값 노출",
}

SAFETY_GUARDRAILS_KO: tuple[str, ...] = (
    "허용 목록(10개 서버 튜닝 키) 밖의 키는 거부합니다.",
    "하드 범위 검증: view-distance 2~32, simulation-distance 2~16, max-players 1~200, jvm_ram_mb는 OS 여유분을 남긴 안전 상한 이하.",
    "Geyser bedrock.transport는 Bedrock 26.60+ 필수인 nethernet 고정, Bedrock 포트는 19132 TCP+UDP.",
    "적용 전 항상 타임스탬프 백업을 만들고, 1-click 롤백으로 바이트 단위 복원합니다.",
    "드라이런(미리보기)이 기본이며, AI 위임 모드는 명시적 옵트인이 있어야만 동작합니다.",
    "차단(항상 수동): 방화벽 규칙, Windows Smart App Control/Defender 변경, 파일 삭제, 결제/클라우드 VM 생성, API 키·비밀값 노출.",
    "AI 프롬프트와 자식 프로세스 환경변수에서 API 키·비밀값을 제거·마스킹합니다.",
)

# 내장 경량 금칙어(가족 지칭·패드립 포함). 통합 시 v12.5 profanityFilter 목록을 set_profanity_checker 로 주입.
_BUILTIN_PROFANITY = (
    "씨발", "시발", "ㅅㅂ", "개새끼", "병신", "지랄", "좆", "미친놈",
    "니애미", "니애비", "니엄마", "니아빠", "애미야", "애비야", "패드립", "엄마죽", "아빠죽",
    "fuck", "shit", "bitch", "asshole", "motherfucker",
)
_BUILTIN_PROFANITY_RE = re.compile(
    r"(?:니\s*(?:애?미|애?비)|(?:엄마|아빠|어머니|아버지).{0,3}(?:죽|뒤져|꺼져))",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------
# AI 제공자 정의 (mod_converter.py · AiDiagnosticsHelper.kt 와 동일 계열)
# ---------------------------------------------------------------------------

AI_PROVIDERS: dict[str, dict[str, Any]] = {
    "gemini": {
        "env_key": "GEMINI_API_KEY", "env_base": "GEMINI_API_BASE", "env_model": "GEMINI_MODEL",
        "default_model": "gemini-3.8-flash", "default_base": "https://generativelanguage.googleapis.com",
        "optional_key": False, "local": False,
    },
    "deepseek": {
        "env_key": "DEEPSEEK_API_KEY", "env_base": "DEEPSEEK_API_BASE", "env_model": "DEEPSEEK_MODEL",
        "default_model": "deepseek-flash", "default_base": "https://api.deepseek.com",
        "optional_key": False, "local": False,
    },
    "openai": {
        "env_key": "OPENAI_API_KEY", "env_base": "OPENAI_BASE_URL", "env_model": "OPENAI_MODEL",
        "default_model": "gpt-4o-mini", "default_base": "https://api.openai.com/v1",
        "optional_key": False, "local": False,
    },
    "claude": {
        "env_key": "ANTHROPIC_API_KEY", "env_base": "ANTHROPIC_BASE_URL", "env_model": "ANTHROPIC_MODEL",
        "default_model": "claude-sonnet-4-5", "default_base": "https://api.anthropic.com",
        "optional_key": False, "local": False, "anthropic_version": "2023-06-01",
    },
    "ollama": {
        "env_key": "OLLAMA_API_KEY", "env_base": "OLLAMA_BASE_URL", "env_model": "OLLAMA_MODEL",
        "default_model": "qwen2.5-coder:7b", "default_base": "http://localhost:11434/v1",
        "optional_key": True, "local": True,
    },
    "lmstudio": {
        "env_key": "LMSTUDIO_API_KEY", "env_base": "LMSTUDIO_BASE_URL", "env_model": "LMSTUDIO_MODEL",
        "default_model": "", "default_base": "http://localhost:1234/v1",
        "optional_key": True, "local": True,
    },
    "openai_compat": {
        "env_key": "OPENAI_COMPAT_API_KEY", "env_base": "OPENAI_COMPAT_BASE_URL",
        "env_model": "OPENAI_COMPAT_MODEL",
        "default_model": "", "default_base": "http://127.0.0.1:8000/v1",
        "optional_key": True, "local": True,
    },
}
AI_PROVIDER_ORDER: tuple[str, ...] = ("gemini", "deepseek", "openai", "claude", "ollama", "lmstudio", "openai_compat")
AI_LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1", "0.0.0.0", "host.docker.internal")
# base_url 보안 검사(M-2)에서 허용하는 로컬 호스트: http 는 이 세 곳만
AI_LOCAL_STRICT_HOSTS = ("localhost", "127.0.0.1", "::1")
LOCAL_MODEL_DISCOVERY_TIMEOUT = 2.0
AI_DEFAULT_MAX_TOKENS = 2048
AI_TIMEOUT_DEFAULT_SEC = 120
AI_TIMEOUT_NOCAP_SEC = 1800
AI_PROMPT_CHAR_LIMIT = 12_000
AI_MAX_RESPONSE_BYTES = 512 * 1024
AI_MAX_PROMPT_BYTES = 2 * 1024 * 1024

REDACTED = "***REDACTED***"

SECRET_ENV_RE = re.compile(
    r"(?:API_KEY|APIKEY|TOKEN|SECRET|PASSWORD|PASSWD|PASS|PIN|CREDENTIAL|AUTH|COOKIE|PRIVATE_KEY)",
    re.IGNORECASE,
)

_HEADER_SECRET_RE = re.compile(
    r"(?i)\b(x-goog-api-key|x-api-key|authorization|api[_-]?key|apikey|access[_-]?token|"
    r"secret[_-]?key|client[_-]?secret|password|passwd|token)\b\s*[:=]\s*(?:bearer\s+)?[^\s\"',;]+"
)
_QUERY_SECRET_RE = re.compile(r"(?i)([?&](?:key|api_key|apikey|token|access_token|secret)=)([^&\s\"']+)")
_BEARER_RE = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{8,}=*")
_SK_RE = re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}\b")
_GOOGLE_RE = re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")
_GENERIC_KEY_RE = re.compile(r"\b(?:gsk_|xai-|pplx-)[A-Za-z0-9_-]{16,}\b")
_PRIVATE_KEY_RE = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----",
    re.DOTALL,
)


# ---------------------------------------------------------------------------
# 예외
# ---------------------------------------------------------------------------

class AdaptiveTunerError(RuntimeError):
    """튜너 공통 오류(한국어 메시지)."""


class OptInRequiredError(AdaptiveTunerError):
    """AI 위임 모드 명시적 옵트인 누락."""


@dataclass
class ValidationIssue:
    key: str
    code: str
    message: str

    def to_dict(self) -> dict[str, str]:
        return {"key": self.key, "code": self.code, "message": self.message}


class PlanValidationError(AdaptiveTunerError):
    """계획 검증 실패(차단 행동·허용 목록 밖 키·범위 초과)."""

    def __init__(self, issues: Sequence[ValidationIssue], message: str | None = None):
        self.issues: list[ValidationIssue] = list(issues)
        summary = message or "; ".join(i.message for i in self.issues[:6])
        super().__init__(f"안전 가드레일이 계획을 거부했습니다: {summary}")


class AiCallError(RuntimeError):
    """AI 호출 실패(시간 초과·연결 실패·HTTP 오류·응답 파싱 실패)."""

    def __init__(self, kind: str, message: str, status: int | None = None, provider: str | None = None):
        super().__init__(message)
        self.kind = kind  # timeout | connect | http | parse | config
        self.status = status
        self.provider = provider


# ---------------------------------------------------------------------------
# 시간 · 해시 유틸
# ---------------------------------------------------------------------------

def _utcnow() -> _dt.datetime:
    return _dt.datetime.now(_dt.timezone.utc)


def _iso_utc(dt: _dt.datetime | None = None) -> str:
    return (dt or _utcnow()).astimezone(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# 비밀값 마스킹 / 자식 프로세스 환경 정리
# ---------------------------------------------------------------------------

def collect_env_secrets(env: Mapping[str, str] | None = None) -> list[str]:
    """환경변수에서 비밀값 후보(이름이 KEY/TOKEN/SECRET/PASSWORD/PIN 등)를 수집합니다."""
    source = os.environ if env is None else env
    out: list[str] = []
    for k, v in source.items():
        if not isinstance(v, str):
            continue
        val = v.strip()
        if SECRET_ENV_RE.search(k) and len(val) >= 6:
            out.append(val)
    return out


def mask_secrets(text: str, extra_secrets: Iterable[str] = (), env: Mapping[str, str] | None = None) -> str:
    """프롬프트·로그·오류 문구에서 API 키/토큰/비밀번호/PIN 패턴을 가립니다."""
    if text is None:
        return ""
    out = str(text)
    secrets: list[str] = []
    for s in list(extra_secrets or []) + collect_env_secrets(env):
        if isinstance(s, str) and len(s.strip()) >= 4:
            secrets.append(s.strip())
    # 긴 값부터 치환해 부분 문자열 치환 왜곡을 막는다.
    for s in sorted(set(secrets), key=len, reverse=True):
        out = out.replace(s, REDACTED)
    out = _PRIVATE_KEY_RE.sub(REDACTED, out)
    out = _SK_RE.sub(REDACTED, out)
    out = _GOOGLE_RE.sub(REDACTED, out)
    out = _GENERIC_KEY_RE.sub(REDACTED, out)
    out = _BEARER_RE.sub(f"Bearer {REDACTED}", out)
    out = _HEADER_SECRET_RE.sub(lambda m: f"{m.group(1)}={REDACTED}", out)
    out = _QUERY_SECRET_RE.sub(lambda m: f"{m.group(1)}{REDACTED}", out)
    return out


def mask_payload(value: Any, extra_secrets: Iterable[str] = (), env: Mapping[str, str] | None = None) -> Any:
    """중첩 JSON 구조(문자열)를 재귀적으로 마스킹합니다."""
    if isinstance(value, str):
        return mask_secrets(value, extra_secrets=extra_secrets, env=env)
    if isinstance(value, Mapping):
        return {k: mask_payload(v, extra_secrets, env) for k, v in value.items()}
    if isinstance(value, list):
        return [mask_payload(v, extra_secrets, env) for v in value]
    if isinstance(value, tuple):
        return [mask_payload(v, extra_secrets, env) for v in value]
    return value


def sanitized_subprocess_env(env: Mapping[str, str] | None = None) -> dict[str, str]:
    """자식 프로세스에 비밀값 환경변수가 새지 않도록 정리한 env 사본을 돌려줍니다."""
    source = os.environ if env is None else env
    return {k: v for k, v in source.items() if not SECRET_ENV_RE.search(k)}


# ---------------------------------------------------------------------------
# 금칙어 검사 (MOTD)
# ---------------------------------------------------------------------------

def builtin_profanity_check(text: str) -> bool:
    low = (text or "").lower()
    if any(w in low for w in _BUILTIN_PROFANITY):
        return True
    return bool(_BUILTIN_PROFANITY_RE.search(text or ""))


def _contains_secret_pattern(value: str) -> bool:
    return bool(
        _SK_RE.search(value) or _GOOGLE_RE.search(value) or _GENERIC_KEY_RE.search(value)
        or _PRIVATE_KEY_RE.search(value) or _BEARER_RE.search(value)
    )


# ---------------------------------------------------------------------------
# 프로필
# ---------------------------------------------------------------------------

def _to_bool(v: Any) -> bool | None:
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        low = v.strip().lower()
        if low in ("true", "1", "yes", "on"):
            return True
        if low in ("false", "0", "no", "off"):
            return False
    if isinstance(v, int):
        return bool(v)
    return None


def _to_int(v: Any) -> int | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, str):
        s = v.strip()
        if re.fullmatch(r"-?\d+", s):
            return int(s)
    return None


def _to_float(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        try:
            return float(v.strip())
        except ValueError:
            return None
    return None


def normalize_client_mix(value: Any) -> str:
    s = str(value or "java").strip().lower().replace(" ", "_").replace("-", "_")
    if s in ("java_bedrock", "both", "crossplay", "java+bedrock", "cross_play", "java_and_bedrock"):
        return "java_bedrock"
    return "java"


def normalize_platform(value: Any) -> str:
    s = str(value or "pc").strip().lower().replace(" ", "_").replace("-", "_")
    if s in ("oracle", "oracle_vm", "oracle_cloud", "a1_flex", "oracle_a1_flex", "linux_vm"):
        return "oracle_vm"
    return "pc"


@dataclass
class ServerProfile:
    total_ram_gb: float = 4.0
    cpu_cores: int = 4
    expected_players: int = 6
    paper_version: str = "1.21.11"
    client_mix: str = "java_bedrock"
    platform: str = "pc"
    plugins: list[str] = field(default_factory=list)
    mods: list[str] = field(default_factory=list)
    current: dict[str, Any] = field(default_factory=dict)
    errors: list[str] = field(default_factory=list)
    tab_build: str = ""  # unified | legacy | ""
    java_version: int | None = None

    def __post_init__(self) -> None:
        self.total_ram_gb = float(self.total_ram_gb)
        self.cpu_cores = int(self.cpu_cores)
        self.expected_players = int(self.expected_players)
        self.paper_version = str(self.paper_version or "1.21.11").strip()
        self.client_mix = normalize_client_mix(self.client_mix)
        self.platform = normalize_platform(self.platform)
        self.plugins = [str(p).strip() for p in (self.plugins or []) if str(p).strip()]
        self.mods = [str(m).strip() for m in (self.mods or []) if str(m).strip()]
        self.current = dict(self.current or {})
        self.errors = [str(e) for e in (self.errors or []) if str(e).strip()]
        self.tab_build = str(self.tab_build or "").strip().lower()

    @property
    def bedrock_enabled(self) -> bool:
        return self.client_mix == "java_bedrock"

    @property
    def total_ram_mb(self) -> int:
        return max(512, int(round(self.total_ram_gb * 1024)))

    def validate(self) -> list[str]:
        errs: list[str] = []
        if self.total_ram_gb < 1.0 or self.total_ram_gb > 1024:
            errs.append("total_ram_gb는 1~1024GB 범위여야 합니다.")
        if self.cpu_cores < 1 or self.cpu_cores > 256:
            errs.append("cpu_cores는 1~256 범위여야 합니다.")
        if self.expected_players < 0 or self.expected_players > 5000:
            errs.append("expected_players는 0~5000 범위여야 합니다.")
        return errs

    def to_dict(self) -> dict[str, Any]:
        """민감정보가 없는 프로필 사실 스냅샷."""
        return {
            "total_ram_gb": self.total_ram_gb,
            "cpu_cores": self.cpu_cores,
            "expected_players": self.expected_players,
            "paper_version": self.paper_version,
            "client_mix": self.client_mix,
            "platform": self.platform,
            "plugins": list(self.plugins),
            "mods": list(self.mods),
            "tab_build": self.tab_build,
            "java_version": self.java_version,
            "current": dict(self.current),
        }

    def summary_ko(self) -> str:
        mix = "Java+Bedrock" if self.bedrock_enabled else "Java 전용"
        plat = "Oracle VM" if self.platform == "oracle_vm" else "PC"
        return (
            f"{self.total_ram_gb:g}GB RAM · {self.cpu_cores}코어 · 예상 {self.expected_players}명 · "
            f"Paper {self.paper_version} · {mix} · {plat}"
        )

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> "ServerProfile":
        d = dict(data or {})
        plugins = d.get("plugins", [])
        if isinstance(plugins, str):
            plugins = [p.strip() for p in plugins.split(",") if p.strip()]
        mods = d.get("mods", [])
        if isinstance(mods, str):
            mods = [m.strip() for m in mods.split(",") if m.strip()]

        def pick(*names: str, default: Any = None) -> Any:
            for n in names:
                if n in d and d[n] is not None:
                    return d[n]
            return default

        return cls(
            total_ram_gb=float(_to_float(pick("total_ram_gb", "totalRamGb", "ram_gb", default=4.0)) or 4.0),
            cpu_cores=int(_to_int(pick("cpu_cores", "cpuCores", "cores", default=4)) or 4),
            expected_players=int(_to_int(pick("expected_players", "expectedPlayers", "players", default=6)) or 6),
            paper_version=str(pick("paper_version", "paperVersion", "mc_version", "mcVersion", default="1.21.11")),
            client_mix=str(pick("client_mix", "clientMix", "clients", default="java_bedrock")),
            platform=str(pick("platform", "host", default="pc")),
            plugins=list(plugins or []),
            mods=list(mods or []),
            current=dict(pick("current", "current_config", "currentConfig", default={}) or {}),
            errors=list(pick("errors", "error_logs", "logs", default=[]) or []),
            tab_build=str(pick("tab_build", "tabBuild", default="") or ""),
            java_version=_to_int(pick("java_version", "javaVersion", default=None)),
        )


# ---------------------------------------------------------------------------
# 규칙 엔진 — 스케일링 계산
# ---------------------------------------------------------------------------

def jvm_bounds(profile: ServerProfile) -> tuple[int, int]:
    """jvm_ram_mb 하드 범위(동적 상한: 전체 RAM의 80%와 OS 여유분을 모두 지킨 값)."""
    total_mb = profile.total_ram_mb
    os_reserve = 1024 if profile.platform != "oracle_vm" else 512
    cap_headroom = total_mb - os_reserve
    cap_ratio = (int(total_mb * 0.80) // 256) * 256
    hard_cap = max(512, min(cap_headroom, cap_ratio) if cap_ratio >= 512 else max(512, cap_headroom))
    return 512, hard_cap


def rule_jvm_ram_mb(profile: ServerProfile) -> int:
    total_mb = profile.total_ram_mb
    frac = 0.75 if (profile.platform == "oracle_vm" or profile.total_ram_gb > 4) else 0.70
    mb = (int(total_mb * frac) // 512) * 512
    lo, hi = jvm_bounds(profile)
    return max(lo, min(mb, hi))


def rule_view_distance(profile: ServerProfile) -> int:
    ram = profile.total_ram_gb
    if ram < 3:
        base = 5
    elif ram < 6:
        base = 7
    elif ram < 12:
        base = 8
    elif ram < 24:
        base = 10
    else:
        base = 12
    players = profile.expected_players
    if players <= 5:
        p_adj = 1
    elif players <= 12:
        p_adj = 0
    elif players <= 25:
        p_adj = -1
    else:
        p_adj = -2
    cores = profile.cpu_cores
    if cores <= 2:
        c_adj = -2
    elif cores <= 4:
        c_adj = -1
    elif cores <= 8:
        c_adj = 0
    else:
        c_adj = 1
    b_adj = -1 if profile.bedrock_enabled else 0
    return max(4, min(16, base + p_adj + c_adj + b_adj))


def rule_simulation_distance(profile: ServerProfile, view: int | None = None) -> int:
    v = rule_view_distance(profile) if view is None else int(view)
    sim = int(v * 0.75 + 0.5)
    sim = max(2, min(sim, v, 12))
    if profile.total_ram_gb <= 4:
        sim = min(sim, 5)
    return sim


def rule_max_players(profile: ServerProfile) -> tuple[int, int]:
    """(권장 max-players, RAM/CPU 안전 상한)."""
    cap_ram = int(profile.total_ram_gb * 2)
    cap_cpu = profile.cpu_cores * 6
    capacity = max(4, min(cap_ram, cap_cpu, 100))
    rec = min(capacity, max(4, profile.expected_players + 4))
    return max(1, rec), capacity


def rule_compression_level(profile: ServerProfile) -> int:
    if profile.total_ram_gb <= 4:
        return 2
    if profile.expected_players >= 25:
        return 2
    return 3


def _parse_version(v: str) -> tuple[int, int, int]:
    nums = [int(x) for x in re.findall(r"\d+", str(v or ""))[:3]]
    while len(nums) < 3:
        nums.append(0)
    return nums[0], nums[1], nums[2]


def tab_build_requirement(paper_version: str) -> str:
    """TAB(NEZNAMY) 빌드 호환: 1.20.5~1.21.4 구간은 전용 구 빌드, 그 외는 최신 통합 빌드."""
    v = _parse_version(paper_version)
    if (1, 20, 5) <= v < (1, 21, 5):
        return "legacy"
    return "unified"


def _plugin_flags(profile: ServerProfile) -> dict[str, bool]:
    low = [p.lower() for p in profile.plugins]

    def has(*names: str) -> bool:
        return any(any(n in p for n in names) for p in low)

    return {
        "geyser": has("geyser"),
        "floodgate": has("floodgate"),
        "tab": has("tab"),
        "spark": has("spark"),
        "chunky": has("chunky"),
        "viaversion": has("viaversion", "via-version"),
        "viabackwards": has("viabackwards", "via-backwards"),
        "skinsrestorer": has("skinsrestorer", "skins-restorer"),
    }


def _current_get(current: Mapping[str, Any], key: str) -> Any:
    if key in current:
        return current[key]
    alias = {
        "view-distance": ("view_distance", "viewDistance"),
        "simulation-distance": ("simulation_distance", "simulationDistance"),
        "max-players": ("max_players", "maxPlayers"),
        "jvm_ram_mb": ("jvmRamMb", "ram_mb", "xmx_mb"),
        "geyser_transport": ("bedrock.transport", "transport"),
        "compression_level": ("bedrock.compression-level", "compression-level"),
        "tab_enabled": ("tabEnabled",),
    }.get(key, ())
    for a in alias:
        if a in current:
            return current[a]
    return None


def _norm_value_for_key(key: str, value: Any) -> Any:
    if value is None:
        return None
    spec = ALLOWED_SPECS.get(key, {})
    kind = spec.get("kind")
    if kind == "int":
        iv = _to_int(value)
        return value if iv is None else iv
    if kind == "bool":
        bv = _to_bool(value)
        return value if bv is None else bv
    if kind == "enum":
        return str(value).strip().lower()
    return str(value).strip()


# ---------------------------------------------------------------------------
# 검증 — 허용 목록 · 하드 범위 · 차단 행동
# ---------------------------------------------------------------------------

def _classify_blocked(text: str) -> str | None:
    low = (text or "").lower()
    for category, patterns in BLOCKED_PATTERNS.items():
        for pat in patterns:
            if pat in low:
                return category
    return None


def _scan_for_blocked(value: Any, path: str = "") -> list[tuple[str, str]]:
    """문자열/구조에서 차단 키워드를 찾습니다. (category, 위치·값)"""
    found: list[tuple[str, str]] = []
    if isinstance(value, str):
        cat = _classify_blocked(value)
        if cat:
            found.append((cat, f"{path or 'value'}='{value[:80]}'"))
    elif isinstance(value, Mapping):
        for k, v in value.items():
            cat = _classify_blocked(str(k))
            if cat:
                found.append((cat, f"{path}.{k}" if path else str(k)))
            found.extend(_scan_for_blocked(v, f"{path}.{k}" if path else str(k)))
    elif isinstance(value, (list, tuple)):
        for i, v in enumerate(value):
            found.extend(_scan_for_blocked(v, f"{path}[{i}]"))
    return found


def validate_changes(
    changes: Mapping[str, Any] | Any,
    profile: ServerProfile,
    profanity_checker: Callable[[str], bool] | None = None,
) -> list[ValidationIssue]:
    """변경 딕셔너리를 허용 목록·하드 범위·차단 규칙으로 검증합니다."""
    issues: list[ValidationIssue] = []
    if not isinstance(changes, Mapping):
        return [ValidationIssue("changes", "not_object", "changes는 JSON 객체여야 합니다.")]
    check_profanity = profanity_checker or builtin_profanity_check
    jvm_lo, jvm_hi = jvm_bounds(profile)

    for raw_key, raw_val in changes.items():
        key = str(raw_key)
        blocked_cat = _classify_blocked(key)
        if blocked_cat:
            issues.append(ValidationIssue(
                key, f"blocked_{blocked_cat}",
                f"'{key}'는 차단된 행동({BLOCKED_ACTION_LABELS_KO.get(blocked_cat, blocked_cat)})입니다 — 반드시 사용자가 수동으로 해야 합니다.",
            ))
            continue
        if key not in ALLOWED_SPECS:
            if isinstance(raw_val, (str, list, tuple, dict)):
                for cat, loc in _scan_for_blocked(raw_val, key):
                    issues.append(ValidationIssue(
                        key, f"blocked_{cat}",
                        f"'{loc}'에 차단된 행동({BLOCKED_ACTION_LABELS_KO.get(cat, cat)})이 포함되어 거부합니다.",
                    ))
                    break
            if not any(i.key == key for i in issues):
                issues.append(ValidationIssue(
                    key, "not_allowlisted",
                    f"'{key}'는 허용 목록에 없는 키입니다. 허용: {', '.join(ALLOWED_KEYS)}",
                ))
            continue

        spec = ALLOWED_SPECS[key]
        kind = spec["kind"]

        if key == "jvm_ram_mb":
            if isinstance(raw_val, bool) or not isinstance(raw_val, int):
                issues.append(ValidationIssue(key, "type", f"jvm_ram_mb는 정수(MB)여야 합니다. (받은 값: {raw_val!r})"))
                continue
            if raw_val < jvm_lo or raw_val > jvm_hi:
                issues.append(ValidationIssue(
                    key, "out_of_bounds",
                    f"jvm_ram_mb {raw_val}MB는 안전 범위 {jvm_lo}~{jvm_hi}MB(전체 {profile.total_ram_gb:g}GB에서 OS 여유분 확보)를 벗어났습니다.",
                ))
            continue

        if kind == "int":
            if isinstance(raw_val, bool) or not isinstance(raw_val, int):
                issues.append(ValidationIssue(key, "type", f"{key}는 정수여야 합니다. (받은 값: {raw_val!r})"))
                continue
            lo, hi = int(spec["min"]), int(spec["max"])
            if raw_val < lo or raw_val > hi:
                issues.append(ValidationIssue(key, "out_of_bounds", f"{key} {raw_val}는 하드 범위 {lo}~{hi}를 벗어났습니다."))
        elif kind == "bool":
            if not isinstance(raw_val, bool):
                issues.append(ValidationIssue(key, "type", f"{key}는 true/false 여야 합니다. (받은 값: {raw_val!r})"))
        elif kind == "enum":
            if not isinstance(raw_val, str):
                issues.append(ValidationIssue(key, "type", f"{key}는 문자열이어야 합니다. (받은 값: {raw_val!r})"))
                continue
            val = raw_val.strip().lower()
            values = tuple(spec["values"])
            if val not in values:
                if key == "geyser_transport":
                    issues.append(ValidationIssue(
                        key, "pinned",
                        f"geyser_transport는 Bedrock 26.60+ 필수인 '{GEYSER_TRANSPORT_PINNED}' 고정입니다. ('{raw_val}' 거부)",
                    ))
                else:
                    issues.append(ValidationIssue(key, "enum", f"{key}는 {', '.join(values)} 중 하나여야 합니다. ('{raw_val}' 거부)"))
        elif kind == "str":
            if not isinstance(raw_val, str):
                issues.append(ValidationIssue(key, "type", f"{key}는 문자열이어야 합니다. (받은 값: {raw_val!r})"))
                continue
            val = raw_val
            if "\n" in val or "\r" in val or any(ord(ch) < 32 for ch in val):
                issues.append(ValidationIssue(key, "control_chars", f"{key}에는 줄바꿈·제어문자를 넣을 수 없습니다."))
            if len(val.strip()) < int(spec["min_len"]) or len(val) > int(spec["max_len"]):
                issues.append(ValidationIssue(key, "length", f"{key}는 {spec['min_len']}~{spec['max_len']}자여야 합니다."))
            if _contains_secret_pattern(val):
                issues.append(ValidationIssue(key, "secret", f"{key}에 API 키·비밀값으로 보이는 문자열이 있어 거부합니다."))
            if check_profanity(val):
                issues.append(ValidationIssue(key, "profanity", f"{key}에 금칙어/가족 지칭·패드립 표현이 있어 거부합니다."))
    return issues


def validate_ai_payload(
    payload: Any,
    profile: ServerProfile,
    profanity_checker: Callable[[str], bool] | None = None,
    *,
    delegate: bool,
) -> list[ValidationIssue]:
    """AI 응답 JSON 전체를 검증합니다(메타 필드 허용 + changes 엄격 검증)."""
    if not isinstance(payload, Mapping):
        return [ValidationIssue("$", "not_object", "AI 응답은 JSON 객체여야 합니다.")]
    issues: list[ValidationIssue] = []
    meta_allowed = (
        {"summary", "rationale", "reasons", "warnings", "diagnostics", "notes", "why"}
        if delegate
        else {"diagnosis", "rationale", "warnings", "suggestions", "notes", "summary"}
    )
    for k, v in payload.items():
        key = str(k)
        if key == "changes" and delegate:
            continue
        if key == "suggestions" and not delegate:
            if not isinstance(v, list):
                issues.append(ValidationIssue("suggestions", "type", "suggestions는 배열이어야 합니다."))
            continue
        if key in meta_allowed:
            # 메타 산문 필드: 비밀값 패턴만 금지(차단 키워드 언급은 설명 문구일 수 있어 허용).
            for _, loc in _scan_for_meta_secret(v, key):
                issues.append(ValidationIssue(key, "secret_exposure", f"AI 응답 {loc}에 비밀값 패턴이 있어 거부합니다."))
            continue
        cat = _classify_blocked(key) or _classify_blocked(json.dumps(v, ensure_ascii=False))
        if cat:
            issues.append(ValidationIssue(
                key, f"blocked_{cat}",
                f"AI 응답의 '{key}'는 차단된 행동({BLOCKED_ACTION_LABELS_KO.get(cat, cat)})입니다.",
            ))
        else:
            issues.append(ValidationIssue(key, "unexpected_field", f"AI 응답에 허용되지 않은 필드 '{key}'가 있습니다."))
    if delegate:
        if "changes" not in payload:
            issues.append(ValidationIssue("changes", "missing", "AI 위임 응답에는 changes 객체가 필요합니다."))
        else:
            issues.extend(validate_changes(payload.get("changes"), profile, profanity_checker))
    else:
        # 하이브리드 suggestions 는 참고용이며, 잘못된 항목은 치명적 거부 없이 무시된다.
        # (치명적 판단은 호출부에서 blocked_ / secret_exposure / unexpected_field 코드로만 한다.)
        for idx, item in enumerate(payload.get("suggestions") or []):
            if not isinstance(item, Mapping):
                issues.append(ValidationIssue(f"suggestions[{idx}]", "suggestion_invalid", "suggestion 항목은 객체여야 합니다."))
                continue
            key = str(item.get("key", ""))
            cat = _classify_blocked(key)
            if cat:
                issues.append(ValidationIssue(
                    key or f"suggestions[{idx}]", f"suggestion_blocked_{cat}",
                    f"AI 제안 '{key}'는 차단된 행동({BLOCKED_ACTION_LABELS_KO.get(cat, cat)})이라 무시합니다.",
                ))
                continue
            if key not in ALLOWED_SPECS:
                issues.append(ValidationIssue(key or f"suggestions[{idx}]", "suggestion_not_allowlisted", f"AI 제안 키 '{key}'는 허용 목록 밖이라 무시합니다."))
                continue
            sub_issues = validate_changes({key: item.get("value")}, profile, profanity_checker)
            for si in sub_issues:
                issues.append(ValidationIssue(key, f"suggestion_{si.code}", si.message))
    return issues


def _scan_for_meta_secret(value: Any, key: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    if isinstance(value, str):
        if _contains_secret_pattern(value) or _looks_like_env_secret(value):
            found.append(("secret", f"{key}"))
    elif isinstance(value, Mapping):
        for k, v in value.items():
            found.extend(_scan_for_meta_secret(v, f"{key}.{k}"))
    elif isinstance(value, (list, tuple)):
        for i, v in enumerate(value):
            found.extend(_scan_for_meta_secret(v, f"{key}[{i}]"))
    return found


def _looks_like_env_secret(text: str) -> bool:
    low = text.lower()
    for pat in ("api_key=", "apikey=", "x-api-key", "authorization:", "x-goog-api-key"):
        if pat in low:
            return True
    for s in collect_env_secrets():
        if s in text:
            return True
    return False


def extract_blocked_actions(issues: Sequence[ValidationIssue]) -> list[str]:
    out: list[str] = []
    for i in issues:
        if i.code.startswith("blocked_"):
            cat = i.code[len("blocked_"):]
            label = BLOCKED_ACTION_LABELS_KO.get(cat, cat)
            if label not in out:
                out.append(label)
    return out


# ---------------------------------------------------------------------------
# 규칙 엔진 — 계획 생성
# ---------------------------------------------------------------------------

def _diff_line(key: str, before: Any, after: Any, why: str) -> str:
    b = "(미설정)" if before is None else _format_val(key, before)
    a = _format_val(key, after)
    suffix = f" — {why}" if why else ""
    return f"{key}: {b} → {a}{suffix}"


def _format_val(key: str, value: Any) -> str:
    if key == "jvm_ram_mb" and isinstance(value, int):
        return f"{value}MB (-Xms{value}M -Xmx{value}M)"
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def rule_build_plan(
    profile: ServerProfile,
    profanity_checker: Callable[[str], bool] | None = None,
) -> dict[str, Any]:
    """결정적 규칙 엔진으로 안전하고 최적화된 튜닝 계획을 만듭니다."""
    check_profanity = profanity_checker or builtin_profanity_check
    current = profile.current
    flags = _plugin_flags(profile)
    view = rule_view_distance(profile)
    sim = rule_simulation_distance(profile, view)
    players_rec, capacity = rule_max_players(profile)
    jvm_mb = rule_jvm_ram_mb(profile)
    lo, hi = jvm_bounds(profile)

    warnings: list[str] = []
    conflicts: list[str] = []
    recommendations: list[str] = []
    reasons: dict[str, str] = {}

    changes: dict[str, Any] = {}
    changes["jvm_ram_mb"] = jvm_mb
    reasons["jvm_ram_mb"] = (
        f"전체 {profile.total_ram_gb:g}GB 중 OS·여유분 {profile.total_ram_gb - jvm_mb / 1024:g}GB를 남기고 "
        f"JVM 힙을 {jvm_mb}MB로 설정합니다(안전 상한 {hi}MB)."
    )
    changes["view-distance"] = view
    mix_note = "Bedrock 청크 렌더링 부담을 고려해 -1" if profile.bedrock_enabled else "Java 전용 기준"
    reasons["view-distance"] = (
        f"{profile.total_ram_gb:g}GB RAM·{profile.cpu_cores}코어·예상 {profile.expected_players}명 기준, {mix_note}. "
        "청크 전송·생성 부담을 낮춰 20 TPS를 지키는 값입니다."
    )
    changes["simulation-distance"] = sim
    reasons["simulation-distance"] = (
        f"시야 거리 {view}의 약 75% 수준으로 엔티티·레드스톤·호퍼 틱 연산을 줄입니다 "
        "(simulation-distance가 view-distance보다 크면 서버가 시야 거리로 강제 조정합니다)."
    )
    changes["max-players"] = players_rec
    reasons["max-players"] = (
        f"RAM 기준 {int(profile.total_ram_gb * 2)}명·CPU 기준 {profile.cpu_cores * 6}명 안전 상한 {capacity}명 안에서 "
        f"예상 인원 {profile.expected_players}명 + 여유 4자리를 잡았습니다."
    )

    # 선택 키: 현재 값이 유효하면 존중, 없으면 안전 기본값
    for key, default in (("difficulty", "normal"), ("gamemode", "survival")):
        raw = _current_get(current, key)
        if raw is None:
            changes[key] = default
            reasons[key] = f"설정값이 없어 기본값 {default}(으)로 시작합니다."
        else:
            norm = _norm_value_for_key(key, raw)
            if isinstance(norm, str) and norm in ALLOWED_SPECS[key]["values"]:
                changes[key] = norm
            else:
                conflicts.append(f"현재 {key} 값 '{raw}'이(가) 올바르지 않아 기본값 '{default}'로 제안합니다.")
                changes[key] = default
                reasons[key] = f"잘못된 현재 값 '{raw}'을(를) 안전한 기본값으로 바로잡습니다."

    raw_motd = _current_get(current, "motd")
    if raw_motd is not None:
        motd_clean = str(raw_motd).replace("\r", " ").replace("\n", " ").strip()
        if check_profanity(motd_clean):
            conflicts.append("현재 MOTD에 금칙어/가족 지칭·패드립 표현이 있어 자동으로 바꾸지 않습니다. 직접 수정하세요.")
        elif len(motd_clean) > 120:
            conflicts.append("현재 MOTD가 120자를 넘습니다. 120자 이하로 직접 줄이세요.")
        elif motd_clean:
            changes["motd"] = motd_clean
            if motd_clean != str(raw_motd):
                reasons["motd"] = "줄바꿈을 공백으로 정리했습니다."

    # Geyser / Bedrock
    need_geyser = profile.bedrock_enabled or flags["geyser"]
    network = {
        "java_port": JAVA_PORT_DEFAULT,
        "bedrock_port": BEDROCK_PORT,
        "bedrock_protocols": "TCP+UDP",
        "geyser_transport": GEYSER_TRANSPORT_PINNED,
        "bedrock_min_version_note": "Bedrock 26.60+ 필수: nethernet (raknet은 Terracotta / InitialConnection-149 유발)",
    }
    if need_geyser:
        changes["geyser_transport"] = GEYSER_TRANSPORT_PINNED
        reasons["geyser_transport"] = (
            "Bedrock 26.60+ 필수 설정입니다. raknet으로 두면 Terracotta / InitialConnection-149 오류가 납니다."
        )
        comp = rule_compression_level(profile)
        changes["compression_level"] = comp
        reasons["compression_level"] = (
            "낮은 압축 레벨은 모바일 패킷 지연을 줄이지만 CPU를 씁니다. 이 사양/인원에 맞춘 균형값입니다."
        )
        if not flags["geyser"]:
            warnings.append("Geyser-Spigot 플러그인이 목록에 없습니다. Java+Bedrock 크로스플레이에는 Geyser-Spigot과 Floodgate가 필요합니다.")
        if not flags["floodgate"]:
            recommendations.append("Bedrock 유저를 Java 계정 없이 받으려면 Floodgate를 함께 설치하세요(auth-mode: floodgate).")
        auth_mode = str(current.get("auth_mode") or current.get("authMode") or "").strip().lower()
        if auth_mode == "offline":
            warnings.append("auth_mode가 offline입니다. Java 서버 인증이 꺼지므로 공개 서버에는 Floodgate 통합 인증을 권장합니다.")
    else:
        recommendations.append("지금은 Java 전용입니다. 나중에 Bedrock을 켤 때도 Geyser bedrock.transport=nethernet, 19132 TCP+UDP를 유지하세요.")

    # TAB
    tab_present = flags["tab"]
    tab_req = tab_build_requirement(profile.paper_version)
    tab_build_now = profile.tab_build or str(current.get("tab_build") or current.get("tabBuild") or "").strip().lower()
    raw_tab_enabled = _current_get(current, "tab_enabled")
    tab_enabled = _to_bool(raw_tab_enabled) if raw_tab_enabled is not None else True
    if tab_enabled is None:
        conflicts.append(f"현재 tab_enabled 값 '{raw_tab_enabled}'이(가) true/false가 아닙니다. true로 정규화합니다.")
        tab_enabled = True
    changes["tab_enabled"] = bool(tab_enabled)
    if tab_enabled:
        if tab_req == "legacy":
            tab_guide = f"Paper {profile.paper_version}는 TAB 1.20.5~1.21.4 전용 구 빌드가 필요합니다."
        else:
            tab_guide = f"Paper {profile.paper_version}는 TAB 최신 통합 빌드(1.20.4 · 1.21.5+ · 26.x)와 호환됩니다."
        if tab_present:
            if tab_build_now and tab_build_now != tab_req:
                conflicts.append(f"설치된 TAB 빌드({tab_build_now})가 Paper {profile.paper_version} 요구({tab_req})와 다릅니다. {tab_guide}")
            else:
                recommendations.append(tab_guide)
        else:
            recommendations.append(f"접속자 목록·TPS·핑 표시를 원하면 TAB을 설치하세요. {tab_guide}")
        reasons.setdefault("tab_enabled", "TAB(접속자 목록·핑·TPS)을 켭니다. 원치 않으면 끌 수 있습니다.")
    else:
        recommendations.append("TAB이 꺼져 있습니다. 켜려면 tab_enabled를 true로 두세요.")

    # Spark / Chunky
    if flags["spark"] or profile.expected_players >= 8 or profile.total_ram_gb <= 4:
        if flags["spark"]:
            recommendations.append("Spark가 설치되어 있습니다: 렉이 느껴지면 `/spark profiler start` → `/spark profiler stop`으로 TPS 병목을 확인하세요.")
        else:
            recommendations.append("Spark를 설치하면 `/spark profiler start`로 TPS 저하 원인을 바로 찾을 수 있습니다.")
    if flags["chunky"]:
        recommendations.append("Chunky가 설치되어 있습니다: 월드 테두리 주변까지 미리 생성하면 탐험 중 청크 생성 렉이 줄어듭니다 (`chunky radius 3000` → `chunky start`).")
    else:
        recommendations.append("Chunky로 반경 3000블록을 미리 생성해 두면 탐험 중 청크 생성 렉이 줄어듭니다.")

    # Mods on Paper
    if profile.mods:
        warnings.append(
            "Paper는 Fabric/Forge 모드(.jar)를 로드하지 않습니다. 모드 목록은 `mod_converter.py`로 베드락/플러그인 대체 가능성을 분석하세요."
        )

    # ViaVersion
    if current.get("old_client_versions") is True:
        if not flags["viaversion"] or not flags["viabackwards"]:
            recommendations.append("구버전 Java 클라이언트 접속이 필요하면 ViaVersion + ViaBackwards를 설치하세요.")
        else:
            recommendations.append("ViaVersion/ViaBackwards가 설치되어 구버전 Java 클라이언트를 받을 수 있습니다.")

    # Jabra/Java version note
    if profile.java_version is not None:
        v = _parse_version(profile.paper_version)
        need_java = 25 if v >= (26, 0, 0) else 21
        if profile.java_version < need_java:
            warnings.append(f"Paper {profile.paper_version}는 Java {need_java}+ 가 필요합니다. 현재 Java {profile.java_version}입니다.")

    # 현재 값 진단(충돌·경고)
    cur_transport = _current_get(current, "geyser_transport")
    if cur_transport is not None and str(cur_transport).strip().lower() != GEYSER_TRANSPORT_PINNED:
        conflicts.append(
            f"현재 Geyser transport '{cur_transport}'는 Bedrock 26.60+에서 Terracotta / InitialConnection-149를 유발합니다. "
            f"'{GEYSER_TRANSPORT_PINNED}'(으)로 고정해야 합니다."
        )
    cur_bedrock_port = _to_int(current.get("bedrock_port", current.get("bedrockPort")))
    if cur_bedrock_port is not None and cur_bedrock_port != BEDROCK_PORT:
        conflicts.append(f"Bedrock 포트가 {cur_bedrock_port}입니다. CrossPlay 표준은 {BEDROCK_PORT} TCP+UDP 입니다.")
    cur_protocols = current.get("bedrock_protocols", current.get("bedrockProtocols"))
    if cur_protocols is not None:
        p_low = str(cur_protocols).lower()
        if "tcp" not in p_low or "udp" not in p_low:
            conflicts.append(f"Bedrock 포트 프로토콜이 '{cur_protocols}'입니다. 19132는 TCP와 UDP를 둘 다 열어야 합니다.")

    cur_view = _to_int(_current_get(current, "view-distance"))
    cur_sim = _to_int(_current_get(current, "simulation-distance"))
    cur_maxp = _to_int(_current_get(current, "max-players"))
    cur_jvm = _to_int(_current_get(current, "jvm_ram_mb"))
    if cur_view is not None and cur_view > view + 2:
        warnings.append(f"현재 view-distance {cur_view}는 이 사양 권장 {view}보다 높아 TPS 저하·RAM 부족 위험이 있습니다.")
    if cur_sim is not None and cur_view is not None and cur_sim > cur_view:
        conflicts.append(f"현재 simulation-distance({cur_sim})가 view-distance({cur_view})보다 큽니다 — 서버가 시야 거리로 강제 조정합니다.")
    elif cur_sim is not None and cur_sim > sim + 2:
        warnings.append(f"현재 simulation-distance {cur_sim}는 권장 {sim}보다 높아 엔티티 틱 부담이 큽니다.")
    if cur_maxp is not None and cur_maxp > capacity:
        warnings.append(f"현재 max-players {cur_maxp}는 이 사양 안전 상한 {capacity}명을 넘습니다.")
    if cur_jvm is not None and cur_jvm > hi:
        conflicts.append(f"현재 JVM 힙 {cur_jvm}MB는 안전 상한 {hi}MB를 넘어 OS가 버벅이거나 서버가 강제 종료될 수 있습니다.")
    if profile.expected_players > capacity:
        warnings.append(f"예상 인원 {profile.expected_players}명이 이 사양 안전 상한 {capacity}명을 넘습니다. RAM/CPU 증설 또는 인원 축소를 권장합니다.")

    # 현재 값 대비 실제 변화만 요약
    diff_summary: list[str] = []
    for key in KEY_ORDER:
        if key not in changes:
            continue
        after = changes[key]
        before = _current_get(current, key)
        if before is not None:
            before_norm = _norm_value_for_key(key, before)
            if before_norm == after:
                continue
            before_display = before_norm if before_norm is not None else before
        else:
            before_display = None
        if key == "jvm_ram_mb" and before_display is not None and isinstance(before_display, int):
            pass
        diff_summary.append(_diff_line(key, before_display, after, reasons.get(key, "")))
    # 고정 규칙으로 바뀌는 항목(현재 파일에 잘못된 값이 있을 때)
    if cur_bedrock_port is not None and cur_bedrock_port != BEDROCK_PORT:
        diff_summary.append(f"bedrock.port: {cur_bedrock_port} → {BEDROCK_PORT} — CrossPlay 표준 Bedrock 포트(TCP+UDP)로 고정합니다.")

    change_details: list[dict[str, Any]] = []
    for key in KEY_ORDER:
        if key not in changes:
            continue
        before = _current_get(current, key)
        after = changes[key]
        change_details.append({
            "key": key,
            "before": _norm_value_for_key(key, before) if before is not None else None,
            "after": after,
            "changed": before is None or _norm_value_for_key(key, before) != after,
            "why": reasons.get(key, ""),
        })

    xms = xmx = jvm_mb
    jvm_flags = (
        f"-Xms{xms}M -Xmx{xmx}M "
        "-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 "
        "-XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch "
        "-XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M "
        "-XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 "
        "-XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 "
        "-XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 "
        "-XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -jar server.jar nogui"
    )

    return {
        "version": VERSION,
        "generated_at": _iso_utc(),
        "mode": "rule",
        "mode_effective": "rule",
        "profile": profile.to_dict(),
        "profile_summary": profile.summary_ko(),
        "changes": changes,
        "change_details": change_details,
        "diff_summary": diff_summary,
        "reasons": reasons,
        "warnings": warnings,
        "conflicts": conflicts,
        "recommendations": recommendations,
        "network": network,
        "jvm": {"xms_mb": xms, "xmx_mb": xmx, "flags": jvm_flags, "bounds": {"min": lo, "max": hi}},
        "ai": {"used": False, "provider": None, "model": None, "no_cap": False},
        "delegation": {"requested": False, "accepted": False, "opt_in": False, "rejected": []},
        "fallback": {"used": False, "reason": None},
        "validation": {"ok": True, "errors": [], "blocked_actions": []},
        "safety": {
            "guardrails": list(SAFETY_GUARDRAILS_KO),
            "allowlist": list(ALLOWED_KEYS),
            "bounds": _public_bounds(profile),
            "blocked_actions": [BLOCKED_ACTION_LABELS_KO[k] for k in BLOCKED_PATTERNS],
            "backup_before_apply": True,
            "rollback_supported": True,
            "dry_run_default": True,
            "ai_opt_in_required": True,
            "secrets_stripped_from_prompts": True,
            "subprocess_env_sanitized": True,
            "profanity_check": "내장 금칙어 검사 + 통합 시 v12.5 profanityFilter 재사용(set_profanity_checker)",
        },
    }


def _public_bounds(profile: ServerProfile) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, spec in ALLOWED_SPECS.items():
        if k == "jvm_ram_mb":
            lo, hi = jvm_bounds(profile)
            out[k] = {"min": lo, "max": hi}
        elif spec["kind"] == "int":
            out[k] = {"min": spec["min"], "max": spec["max"]}
        elif spec["kind"] == "enum":
            out[k] = {"values": list(spec["values"])}
        elif spec["kind"] == "bool":
            out[k] = {"values": [True, False]}
        else:
            out[k] = {"min_len": spec["min_len"], "max_len": spec["max_len"]}
    return out


# ---------------------------------------------------------------------------
# AI 설정 · 프롬프트 · 호출
# ---------------------------------------------------------------------------

@dataclass
class AiSettings:
    provider: str
    model: str
    base_url: str
    api_key: str = ""
    no_cap: bool = False
    timeout_sec: int = AI_TIMEOUT_DEFAULT_SEC
    max_tokens: int = AI_DEFAULT_MAX_TOKENS

    def public_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "model": self.model,
            "base_url": self.base_url,
            "no_cap": self.no_cap,
            "timeout_sec": self.timeout_sec,
            "key_required": not AI_PROVIDERS.get(self.provider, {}).get("optional_key", True),
            "api_key": "set" if self.api_key else "none",
        }

    def __repr__(self) -> str:  # 키가 repr/로그에 새지 않게
        return (
            f"AiSettings(provider={self.provider!r}, model={self.model!r}, base_url={self.base_url!r}, "
            f"api_key={'***' if self.api_key else ''!r}, no_cap={self.no_cap!r}, timeout_sec={self.timeout_sec!r})"
        )


def is_local_url(base_url: str) -> bool:
    try:
        host = (_urlparse.urlparse(str(base_url or "")).hostname or "").lower()
    except ValueError:
        return False
    return host in AI_LOCAL_HOSTS or host.startswith("127.")


def is_local_provider(provider: str, base_url: str = "") -> bool:
    p = (provider or "").strip().lower()
    if p in ("ollama", "lmstudio", "openai_compat"):
        return True
    if p in ("openai", "deepseek") and base_url and is_local_url(base_url):
        return True
    return False


def check_ai_base_url(url: str, provider: str = "", env_name: str = "AI_BASE_URL") -> tuple[str | None, str | None]:
    """AI API base_url 스킴/호스트 검사(SSRF 가드). (정규화 URL, None) 또는 (None, 사유).

    http 는 로컬 호스트(localhost·127.0.0.1·::1)만, 그 외에는 https 만 허용한다.
    """
    label = f"[{provider}] " if provider else ""
    u = (url or "").strip()
    if not u:
        return None, f"{label}AI API 주소({env_name})가 비어 있습니다."
    try:
        parsed = _urlparse.urlparse(u)
    except ValueError:
        return None, f"{label}AI API 주소({env_name})를 해석하지 못했습니다."
    if parsed.scheme not in ("http", "https"):
        return None, f"{label}AI API 주소({env_name})는 https:// 또는 로컬 http://(localhost·127.0.0.1·::1)만 허용됩니다."
    if not parsed.netloc or not parsed.hostname:
        return None, f"{label}AI API 주소({env_name})에 호스트가 없습니다."
    if parsed.username or parsed.password:
        return None, f"{label}AI API 주소({env_name})에 아이디/비밀번호를 넣지 마세요. API 키는 별도 설정으로만 쓰세요."
    if parsed.scheme == "http" and parsed.hostname.lower() not in AI_LOCAL_STRICT_HOSTS:
        return None, (
            f"{label}AI API 주소({env_name})가 암호화되지 않은 http:// 이고 로컬 주소가 아닙니다. "
            "https:// 또는 로컬(http://localhost·127.0.0.1·::1)만 허용됩니다."
        )
    return u.rstrip("/"), None


class _NoRedirectHandler(_urlrequest.HTTPRedirectHandler):
    """3xx 리다이렉트를 따라가지 않는다 (Authorization/x-api-key 헤더 유출 차단)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _http_get_json(url: str, timeout: float = LOCAL_MODEL_DISCOVERY_TIMEOUT) -> tuple[Any, str | None]:
    """로컬 LLM 모델 목록 조회용 GET. 실패해도 예외 대신 (None, 오류문자열) 반환."""
    req = _urlrequest.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        opener = _urlrequest.build_opener(_NoRedirectHandler())
        with opener.open(req, timeout=timeout) as resp:
            raw = resp.read(1024 * 1024)
    except _urlerror.HTTPError as he:
        return None, f"HTTP {int(getattr(he, 'code', 0) or 0)}"
    except (socket.timeout, TimeoutError, OSError, _urlerror.URLError) as ue:
        reason = getattr(ue, "reason", ue)
        return None, f"{type(reason).__name__}: {str(reason)[:120]}"
    try:
        return json.loads(raw.decode("utf-8", errors="replace")), None
    except (ValueError, UnicodeDecodeError) as exc:
        return None, f"JSON {type(exc).__name__}"


def _extract_model_names(data: Any, kind: str) -> list[str]:
    names: list[str] = []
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


def discover_local_models(base_url: str, timeout: float = LOCAL_MODEL_DISCOVERY_TIMEOUT) -> dict[str, Any]:
    """로컬 LLM 모델 자동 감지: /api/ps(실행 중) → /api/tags(설치됨) → {base}/models(LM Studio 등)."""
    result: dict[str, Any] = {"running": [], "installed": [], "all": [], "source": None, "errors": []}
    base = (base_url or "").rstrip("/")
    host = base[:-3] if base.endswith("/v1") else base
    t = max(1.0, min(2.0, float(timeout)))

    data, err = _http_get_json(host + "/api/ps", t)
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

    data, err = _http_get_json(host + "/api/tags", t)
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

    data, err = _http_get_json(base + "/models", t)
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


def _pick_local_model_auto(models: Sequence[str]) -> str | None:
    """임베딩류 제외, 코딩/Qwen 우선 우선순위로 자동 선택."""
    def score(m: str) -> int:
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

    best: str | None = None
    best_score: int | None = None
    for m in models:
        sc = score(m)
        if best is None or (best_score is not None and sc > best_score):
            best, best_score = m, sc
    return best


def resolve_no_cap(provider: str, base_url: str = "", no_cap: bool | None = None) -> bool:
    """로컬 LLM은 기본 no-cap(출력 토큰 상한 생략). 명시값이 있으면 그대로 따른다."""
    if no_cap is not None:
        return bool(no_cap)
    return is_local_provider(provider, base_url)


def resolve_ai_settings(
    provider: str | None = "auto",
    model: str | None = None,
    base_url: str | None = None,
    api_key: str | None = None,
    no_cap: bool | None = None,
    timeout: int | None = None,
    env: Mapping[str, str] | None = None,
) -> tuple[AiSettings | None, str]:
    """(설정 또는 None, 실패/미설정 이유)."""
    source = os.environ if env is None else env
    p = str(provider or "auto").strip().lower()
    if p in ("", "none", "off", "disabled"):
        return None, "AI 제공자가 비활성화되어 규칙 모드로 동작합니다."

    chosen = None
    if p == "auto":
        for cand in AI_PROVIDER_ORDER:
            info = AI_PROVIDERS[cand]
            env_key = source.get(info["env_key"], "").strip()
            env_base = source.get(info["env_base"], "").strip()
            env_model = source.get(info["env_model"], "").strip()
            if info["local"]:
                if env_base or env_model:
                    chosen = cand
                    break
            elif env_key:
                chosen = cand
                break
        if chosen is None:
            return None, "AI 제공자/API 키가 설정되지 않아 규칙(rule) 모드로 동작합니다. 로컬 LLM은 OLLAMA_BASE_URL·LMSTUDIO_BASE_URL·OPENAI_COMPAT_BASE_URL 로 설정할 수 있습니다."
    else:
        if p not in AI_PROVIDERS:
            return None, f"알 수 없는 AI 제공자 '{provider}'입니다. 지원: auto, {', '.join(AI_PROVIDER_ORDER)}"
        chosen = p

    info = AI_PROVIDERS[chosen]
    eff_key = (api_key if api_key is not None else source.get(info["env_key"], "")).strip()
    eff_base = (base_url if base_url is not None else source.get(info["env_base"], "")).strip() or info["default_base"]
    eff_model = (model if model is not None else source.get(info["env_model"], "")).strip() or info["default_model"]
    if isinstance(eff_model, str) and eff_model.startswith("$") and len(eff_model) > 1:
        eff_model = source.get(eff_model[1:], "").strip() or info["default_model"]

    checked_base, base_problem = check_ai_base_url(eff_base, chosen, info["env_base"])
    if base_problem:
        return None, f"{base_problem} 규칙 모드로 동작합니다."
    eff_base = checked_base or eff_base

    if not info["optional_key"] and not eff_key:
        return None, f"{chosen} API 키가 없습니다({info['env_key']} 환경변수 또는 --api-key). 규칙 모드로 동작합니다."
    disc: dict[str, Any] = {"errors": []}
    if not eff_model and chosen in ("ollama", "lmstudio", "openai_compat"):
        # M-1: 로컬 LLM 모델 자동 감지 (/api/ps → /api/tags → /v1/models), 2초 이내
        disc = discover_local_models(eff_base, LOCAL_MODEL_DISCOVERY_TIMEOUT)
        picked = _pick_local_model_auto(disc.get("all") or [])
        if picked:
            eff_model = picked
        elif chosen == "ollama":
            eff_model = info["default_model"]
    if not eff_model and chosen in ("lmstudio", "openai_compat"):
        details = "; ".join(disc.get("errors") or [])[:160]
        hint = f" 로컬 모델 자동 감지({eff_base})도 실패했습니다" + (f": {details}" if details else "") + "."
        return None, f"{chosen} 모델 이름이 비어 있습니다(--model 또는 {info['env_model']}).{hint} 규칙 모드로 동작합니다."

    nocap = resolve_no_cap(chosen, eff_base, no_cap)
    timeout_sec = AI_TIMEOUT_NOCAP_SEC if (timeout is None and nocap) else (AI_TIMEOUT_DEFAULT_SEC if timeout is None else max(5, int(timeout)))
    return AiSettings(
        provider=chosen,
        model=eff_model,
        base_url=eff_base.rstrip("/"),
        api_key=eff_key,
        no_cap=nocap,
        timeout_sec=timeout_sec,
    ), ""


HYBRID_SYSTEM_PROMPT = (
    "너는 CrossPlay Forge 서버 튜너의 'AI 보조 진단' 담당이다. 규칙 엔진이 이미 계산한 값을 바꾸지 말고, "
    "애매한 오류 진단과 조정 이유(rationale) 설명만 보탠다.\n"
    "반드시 JSON 객체 하나만 반환한다(마크다운/코드펜스/설명 금지).\n"
    "스키마: {\"diagnosis\":\"한국어 진단 1~2문장\",\"rationale\":\"한국어 조정 이유 2~4문장\","
    "\"warnings\":[\"추가 경고\"],\"suggestions\":[{\"key\":\"허용 키\",\"value\":값,\"why\":\"이유\"}]}\n"
    "허용 키: view-distance, simulation-distance, max-players, motd, difficulty, gamemode, jvm_ram_mb, "
    "tab_enabled, geyser_transport, compression_level. suggestions는 참고용이며 규칙 엔진이 자동 적용하지 않는다.\n"
    "금지: 방화벽 규칙 변경, Windows Smart App Control/Defender 변경, 파일 삭제, 결제/클라우드 VM 생성, "
    "API 키·비밀값 출력/요청. 로그에 없는 내용은 추측이라고 표시하라."
)

DELEGATE_SYSTEM_PROMPT = (
    "너는 CrossPlay Forge 서버 튜너의 'AI 위임 모드'다. 규칙 엔진 기준안을 참고해 허용 목록 안의 키만으로 "
    "검증 가능한 JSON 조정안을 제안한다.\n"
    "반드시 JSON 객체 하나만 반환한다(마크다운/코드펜스/설명 금지).\n"
    "스키마: {\"summary\":\"한국어 요약\",\"changes\":{\"허용 키\":값},\"reasons\":{\"허용 키\":\"이유\"}}\n"
    "허용 키와 하드 범위: view-distance 2~32, simulation-distance 2~16, max-players 1~200, "
    "jvm_ram_mb 512~안전상한(전체 RAM의 80% 이하, PC는 OS 여유분 1GB 이상), difficulty(peaceful/easy/normal/hard), "
    "gamemode(survival/creative/adventure), motd(1~120자, 줄바꿈·금칙어·패드립 금지), tab_enabled(true/false), "
    "geyser_transport는 nethernet 고정, compression_level 0~6.\n"
    "금지: 방화벽 규칙 변경, Windows Smart App Control/Defender 변경, 파일 삭제, 결제/클라우드 VM 생성, "
    "API 키·비밀값 출력/요청. 허용 키 밖의 어떤 필드도 넣지 말라."
)


def _truncate_text(text: str, limit: int) -> str:
    if limit <= 0 or len(text) <= limit:
        return text
    return text[: max(0, limit - 20)] + "\n…(중략)…"


def _compact_plan_for_prompt(plan: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "profile_summary": plan.get("profile_summary"),
        "changes": plan.get("changes"),
        "diff_summary": plan.get("diff_summary"),
        "warnings": plan.get("warnings"),
        "conflicts": plan.get("conflicts"),
        "recommendations": plan.get("recommendations"),
        "network": plan.get("network"),
    }


def build_ai_prompt(
    mode: str,
    profile: ServerProfile,
    baseline_plan: Mapping[str, Any],
    errors: Sequence[str] | None = None,
    *,
    extra_secrets: Iterable[str] = (),
    env: Mapping[str, str] | None = None,
    prompt_limit: int = AI_PROMPT_CHAR_LIMIT,
) -> tuple[str, str]:
    """(system_prompt, user_prompt). 모든 텍스트는 비밀값 마스킹 후 돌려준다."""
    system = DELEGATE_SYSTEM_PROMPT if mode == "ai_delegate" else HYBRID_SYSTEM_PROMPT
    payload = {
        "mode": mode,
        "profile": profile.to_dict(),
        "profile_summary": profile.summary_ko(),
        "rule_plan": _compact_plan_for_prompt(baseline_plan),
        "recent_errors": list(errors or profile.errors or [])[-20:],
    }
    raw = json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    masked = mask_secrets(raw, extra_secrets=extra_secrets, env=env)
    user = _truncate_text(masked, prompt_limit)
    if mode == "ai_delegate":
        user += (
            "\n\n[요청] 위 규칙 기준안을 참고해 허용 키만으로 changes JSON 객체를 제안하세요. "
            "불확실하면 changes를 비워 두세요. 허용 목록 밖 키나 금지 행동은 절대 넣지 마세요."
        )
    else:
        user += (
            "\n\n[요청] 애매한 오류 진단과 이 조정안의 이유 설명(rationale)을 JSON 스키마대로 보태 주세요. "
            "규칙 엔진의 changes를 직접 바꾸지 말고 suggestions는 참고용으로만 적으세요."
        )
    return system, user


def _extract_json_from_text(text: str) -> Any:
    """AI 응답에서 코드펜스를 벗기고 첫 JSON 객체를 파싱합니다."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("빈 응답")
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", cleaned, re.DOTALL | re.IGNORECASE)
    if fence:
        cleaned = fence.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("JSON 객체를 찾을 수 없음")
    candidate = cleaned[start:end + 1]
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        # 흔한 후행 쉼표 제거 1회 재시도
        candidate2 = re.sub(r",\s*([}\]])", r"\1", candidate)
        return json.loads(candidate2)


def _default_transport(url: str, method: str, headers: dict[str, str], data: bytes | None, timeout: float) -> tuple[int, bytes]:
    req = _urlrequest.Request(url, data=data, headers=headers, method=method)
    # M-3: 3xx 리다이렉트를 따라가지 않아 Authorization/x-api-key 헤더가 다른 호스트로 새는 것을 막는다
    opener = _urlrequest.build_opener(_NoRedirectHandler())
    try:
        with opener.open(req, timeout=timeout) as resp:  # nosec B310 — 사용자가 지정한 공식/로컬 AI 엔드포인트
            body = resp.read(AI_MAX_RESPONSE_BYTES + 1)
            if len(body) > AI_MAX_RESPONSE_BYTES:
                raise AiCallError("parse", "AI 응답이 너무 큽니다(512KB 초과).")
            return int(getattr(resp, "status", 200)), body
    except _urlerror.HTTPError as exc:
        try:
            body = exc.read(AI_MAX_RESPONSE_BYTES)
        except Exception:  # 응답 본문을 못 읽어도 상태코드만 전달
            body = b""
        return int(exc.code), body
    except (socket.timeout, TimeoutError) as exc:
        raise AiCallError("timeout", "AI 응답 시간이 초과되었습니다.", provider=None) from exc
    except _urlerror.URLError as exc:
        reason = getattr(exc, "reason", exc)
        if isinstance(reason, (socket.timeout, TimeoutError)):
            raise AiCallError("timeout", "AI 응답 시간이 초과되었습니다.") from exc
        raise AiCallError("connect", "AI 서버에 연결할 수 없습니다. 주소·실행 상태·네트워크를 확인하세요.") from exc
    except OSError as exc:
        raise AiCallError("connect", f"AI 서버 연결 실패: {type(exc).__name__}") from exc


def _chat_endpoint(provider: str, base_url: str, model: str) -> tuple[str, str]:
    """(endpoint_url, api_family: gemini|claude|ollama_native|openai_compat)."""
    base = (base_url or AI_PROVIDERS[provider]["default_base"]).rstrip("/")
    if provider == "claude":
        return (f"{base}/messages" if base.endswith("/v1") else f"{base}/v1/messages"), "claude"
    if provider == "gemini":
        root = base[:-3] if base.endswith("/v1") else (base[:-7] if base.endswith("/v1beta") else base)
        return f"{root}/v1beta/models/{model}:generateContent", "gemini"
    if provider == "ollama" and (base.endswith("/api") or base.endswith("/api/chat")):
        return (base if base.endswith("/api/chat") else f"{base}/chat"), "ollama_native"
    if base.endswith("/chat/completions"):
        return base, "openai_compat"
    if base.endswith("/v1") or base.endswith("/v1beta"):
        return f"{base}/chat/completions", "openai_compat"
    return f"{base}/v1/chat/completions", "openai_compat"


def _build_request(settings: AiSettings, system: str, user: str) -> tuple[str, dict[str, str], bytes]:
    provider = settings.provider
    url, family = _chat_endpoint(provider, settings.base_url, settings.model)
    headers: dict[str, str] = {"Content-Type": "application/json; charset=utf-8", "Accept": "application/json"}
    if family == "gemini":
        if settings.api_key:
            headers["x-goog-api-key"] = settings.api_key
        gen_cfg: dict[str, Any] = {"temperature": 0.2}
        if not settings.no_cap:
            gen_cfg["maxOutputTokens"] = settings.max_tokens
        body = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": gen_cfg,
        }
    elif family == "claude":
        if settings.api_key:
            headers["x-api-key"] = settings.api_key
        headers["anthropic-version"] = AI_PROVIDERS["claude"]["anthropic_version"]
        body = {
            "model": settings.model,
            "system": system,
            "messages": [{"role": "user", "content": user}],
            "temperature": 0.2,
            # L-3: Anthropic 은 max_tokens 필드가 필수 — no-cap 이어도 생략하지 않는다
            "max_tokens": settings.max_tokens,
        }
    elif family == "ollama_native":
        if settings.api_key:
            headers["Authorization"] = f"Bearer {settings.api_key}"
        body = {
            "model": settings.model,
            "stream": False,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "options": {"temperature": 0.2},
        }
        if settings.no_cap:
            body["options"]["num_predict"] = -1  # 로컬 LLM no-cap: 출력 토큰 무제한
        else:
            body["options"]["num_predict"] = settings.max_tokens
    else:
        if settings.api_key:
            headers["Authorization"] = f"Bearer {settings.api_key}"
        body = {
            "model": settings.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "temperature": 0.2,
            "stream": False,
        }
        if not settings.no_cap:
            body["max_tokens"] = settings.max_tokens  # no-cap 이면 필드를 아예 보내지 않음
        if provider == "deepseek":
            body["thinking"] = {"type": "disabled"}
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    if len(data) > AI_MAX_PROMPT_BYTES:
        raise AiCallError("parse", "AI 요청 본문이 너무 큽니다(2MB 초과).")
    return url, headers, data


def _extract_ai_text(provider: str, family_or_body: str, body: bytes) -> str:
    """제공자 응답 JSON에서 텍스트 추출."""
    try:
        root = json.loads(body.decode("utf-8", errors="replace"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise AiCallError("parse", "AI 응답이 JSON이 아닙니다.", provider=provider) from exc
    text = ""
    if isinstance(root, dict):
        if "error" in root and not any(k in root for k in ("choices", "candidates", "content", "message")):
            raise AiCallError("http", "AI 제공자가 오류 응답을 보냈습니다.", provider=provider)
        if "candidates" in root:  # Gemini
            cands = root.get("candidates") or []
            if cands and isinstance(cands[0], dict):
                parts = ((cands[0].get("content") or {}).get("parts") or [])
                text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict))
        elif "content" in root and isinstance(root.get("content"), list):  # Claude
            text = "".join(
                str(p.get("text", "")) for p in root["content"]
                if isinstance(p, dict) and p.get("type") in (None, "text")
            )
        elif "choices" in root:  # OpenAI 호환
            choices = root.get("choices") or []
            if choices and isinstance(choices[0], dict):
                msg = choices[0].get("message") or {}
                content = msg.get("content")
                if isinstance(content, str):
                    text = content
                elif isinstance(content, list):
                    text = "".join(
                        str(p.get("text", "")) if isinstance(p, dict) else str(p) for p in content
                    )
                if not text:
                    text = str(choices[0].get("text") or "")
        elif "message" in root and isinstance(root.get("message"), dict):  # Ollama 네이티브
            text = str(root["message"].get("content") or "")
    if not text.strip():
        raise AiCallError("parse", "AI 응답에 텍스트가 없습니다.", provider=provider)
    return text


def call_ai(
    settings: AiSettings,
    system: str,
    user: str,
    transport: Callable[[str, str, dict[str, str], bytes | None, float], tuple[int, bytes]] | None = None,
    *,
    extra_secrets: Iterable[str] = (),
) -> str:
    """AI 호출 후 텍스트 반환. 실패 시 AiCallError(한국어·비밀값 마스킹)."""
    send_fn = transport or _default_transport
    # 최종 안전망: 전송 직전에도 비밀값 마스킹
    secrets = list(extra_secrets or []) + ([settings.api_key] if settings.api_key else [])
    system_safe = mask_secrets(system, extra_secrets=secrets)
    user_safe = mask_secrets(user, extra_secrets=secrets)
    url, headers, data = _build_request(settings, system_safe, user_safe)
    try:
        status, body = send_fn(url, "POST", headers, data, float(settings.timeout_sec))
    except AiCallError:
        raise
    except (socket.timeout, TimeoutError) as exc:
        raise AiCallError("timeout", "AI 응답 시간이 초과되었습니다.", provider=settings.provider) from exc
    except Exception as exc:  # transport 구현체의 연결 오류 등
        raise AiCallError("connect", f"AI 서버 연결 실패: {type(exc).__name__}", provider=settings.provider) from exc
    if status < 200 or status >= 300:
        if 300 <= status < 400:
            raise AiCallError(
                "http",
                f"AI 서버가 다른 주소로 리다이렉트(HTTP {status})했습니다. 보안을 위해 리다이렉트를 따르지 않아 "
                "API 키를 전달하지 않았습니다. 리다이렉트되지 않는 최종 API 주소를 설정하세요.",
                status=status,
                provider=settings.provider,
            )
        snippet = mask_secrets(body[:400].decode("utf-8", errors="replace"), extra_secrets=secrets).strip()
        snippet = re.sub(r"\s+", " ", snippet)[:200]
        suffix = f" · {snippet}" if snippet else ""
        raise AiCallError(
            "http",
            f"AI 서버 오류(HTTP {status}) — 잠시 후 다시 시도하거나 규칙 모드로 폴백합니다.{suffix}",
            status=status,
            provider=settings.provider,
        )
    return _extract_ai_text(settings.provider, "", body)


# ---------------------------------------------------------------------------
# 하이브리드 · AI 위임 계획 생성
# ---------------------------------------------------------------------------

def _apply_hybrid_ai(
    plan: dict[str, Any],
    profile: ServerProfile,
    settings: AiSettings,
    transport: Callable[..., tuple[int, bytes]] | None,
    extra_secrets: Iterable[str],
    env: Mapping[str, str] | None,
    profanity_checker: Callable[[str], bool] | None,
) -> None:
    prompt_limit = 0 if settings.no_cap else AI_PROMPT_CHAR_LIMIT
    system, user = build_ai_prompt(
        "hybrid", profile, plan, extra_secrets=extra_secrets, env=env, prompt_limit=prompt_limit
    )
    try:
        raw = call_ai(settings, system, user, transport, extra_secrets=extra_secrets)
        payload = _extract_json_from_text(raw)
        if not isinstance(payload, dict):
            raise ValueError("JSON 객체가 아님")
        validate_ai_payload(payload, profile, profanity_checker, delegate=False)
        # 메타 산문·최상위 필드 검증: 치명적(차단·비밀값·예상 밖 필드)은 응답을 거부하고 폴백
        fatal: list[ValidationIssue] = []
        for key, val in payload.items():
            if key in ("diagnosis", "rationale", "warnings", "suggestions", "notes", "summary"):
                if _scan_for_meta_secret(val, str(key)):
                    fatal.append(ValidationIssue(str(key), "secret_exposure", f"AI 응답 {key}에 비밀값 패턴이 있습니다."))
                continue
            cat = _classify_blocked(str(key)) or _classify_blocked(json.dumps(val, ensure_ascii=False))
            if cat:
                fatal.append(ValidationIssue(str(key), f"blocked_{cat}", f"AI 응답의 '{key}'는 차단된 행동입니다."))
            else:
                fatal.append(ValidationIssue(str(key), "unexpected_field", f"AI 응답에 허용되지 않은 필드 '{key}'가 있습니다."))
        if fatal:
            raise PlanValidationError(fatal, "AI 보조 응답에 허용되지 않은 내용이 포함되어 폴백합니다.")
        ai_info = plan["ai"]
        ai_info.update({
            "used": True,
            "provider": settings.provider,
            "model": settings.model,
            "base_url": settings.base_url,
            "no_cap": settings.no_cap,
            "diagnosis": str(payload.get("diagnosis") or payload.get("summary") or "").strip()[:2000],
            "rationale": str(payload.get("rationale") or "").strip()[:3000],
            "warnings": [str(w)[:500] for w in (payload.get("warnings") or [])][:10],
            "rejected_suggestions": [],
            "accepted_suggestions": [],
        })
        # 제안 검증: 허용 키·범위 안의 제안만 참고 목록에 남김(자동 적용 안 함)
        for item in payload.get("suggestions") or []:
            if not isinstance(item, dict):
                continue
            k = str(item.get("key", ""))
            entry = {"key": k, "value": item.get("value"), "why": str(item.get("why") or "")[:500]}
            cat = _classify_blocked(k)
            if cat:
                ai_info["rejected_suggestions"].append({
                    "key": k, "reason": f"차단된 행동({BLOCKED_ACTION_LABELS_KO.get(cat, cat)})이라 무시합니다.",
                })
                continue
            if k not in ALLOWED_SPECS:
                ai_info["rejected_suggestions"].append({"key": k, "reason": f"허용 목록 밖 키 '{k}'라 무시합니다."})
                continue
            item_issues = validate_changes({k: item.get("value")}, profile, profanity_checker)
            if item_issues:
                ai_info["rejected_suggestions"].append({"key": k, "reason": item_issues[0].message})
                continue
            ai_info["accepted_suggestions"].append(entry)
        if ai_info["warnings"]:
            plan["warnings"].extend(w for w in ai_info["warnings"] if w not in plan["warnings"])
        if ai_info["rejected_suggestions"]:
            plan["warnings"].append(
                f"AI 보조 제안 {len(ai_info['rejected_suggestions'])}건이 허용 목록/범위 밖이라 무시되었습니다."
            )
        plan["mode_effective"] = "hybrid"
        plan["delegation"]["requested"] = False
    except (AiCallError, PlanValidationError, ValueError, TypeError, KeyError) as exc:
        reason = _fallback_reason(exc, settings)
        plan["ai"] = {
            "used": False, "provider": settings.provider, "model": settings.model,
            "base_url": settings.base_url, "no_cap": settings.no_cap,
        }
        plan["fallback"] = {"used": True, "reason": reason}
        plan["mode_effective"] = "rule"
        plan["warnings"].append(f"AI 보조를 쓸 수 없어 규칙(rule) 엔진 결과로 자동 폴백했습니다: {reason}")


def _fallback_reason(exc: Exception, settings: AiSettings) -> str:
    if isinstance(exc, AiCallError):
        return str(exc)
    if isinstance(exc, PlanValidationError):
        return str(exc)
    if isinstance(exc, ValueError):
        return "AI 응답 JSON 해석 실패 — 규칙(rule) 엔진 결과로 폴백했습니다."
    return f"AI 보조 처리 실패({type(exc).__name__}) — 규칙(rule) 엔진 결과로 폴백했습니다."


def _apply_delegate_ai(
    plan: dict[str, Any],
    profile: ServerProfile,
    settings: AiSettings,
    transport: Callable[..., tuple[int, bytes]] | None,
    extra_secrets: Iterable[str],
    env: Mapping[str, str] | None,
    profanity_checker: Callable[[str], bool] | None,
    opt_in: bool,
) -> None:
    baseline_changes = dict(plan["changes"])
    plan["delegation"] = {"requested": True, "accepted": False, "opt_in": bool(opt_in), "rejected": []}
    if not opt_in:
        raise OptInRequiredError(
            "AI 위임 모드는 AI가 서버 설정을 실제로 제안·적용하므로 명시적 옵트인(--ai-delegate-opt-in, "
            "UI의 'AI 위임 동의' 체크)이 필요합니다."
        )
    prompt_limit = 0 if settings.no_cap else AI_PROMPT_CHAR_LIMIT
    system, user = build_ai_prompt(
        "ai_delegate", profile, plan, extra_secrets=extra_secrets, env=env, prompt_limit=prompt_limit
    )
    try:
        raw = call_ai(settings, system, user, transport, extra_secrets=extra_secrets)
        payload = _extract_json_from_text(raw)
        issues = validate_ai_payload(payload, profile, profanity_checker, delegate=True)
        if issues:
            raise PlanValidationError(issues, "AI 위임 제안이 안전 가드레일을 통과하지 못했습니다.")
        ai_changes = payload.get("changes")
        merged = dict(baseline_changes)
        merged.update(ai_changes)
        merged_issues = validate_changes(merged, profile, profanity_checker)
        if merged_issues:
            raise PlanValidationError(merged_issues, "AI 위임 제안을 기준안과 합친 결과가 가드레일을 위반했습니다.")
        # 최종 계획을 허용 키 순서로 정리
        plan["changes"] = {k: merged[k] for k in KEY_ORDER if k in merged}
        reasons = dict(plan.get("reasons") or {})
        ai_reasons = payload.get("reasons") if isinstance(payload.get("reasons"), dict) else {}
        for k, v in ai_reasons.items():
            if str(k) in ALLOWED_SPECS and isinstance(v, str) and v.strip():
                reasons[str(k)] = v.strip()[:500]
        plan["reasons"] = reasons
        plan["mode_effective"] = "ai_delegate"
        plan["ai"] = {
            "used": True, "provider": settings.provider, "model": settings.model,
            "base_url": settings.base_url, "no_cap": settings.no_cap,
            "summary": str(payload.get("summary") or "").strip()[:1000],
            "rationale": str(payload.get("rationale") or "").strip()[:3000],
        }
        plan["delegation"].update({
            "accepted": True,
            "applied_keys": sorted(ai_changes.keys()),
            "summary": str(payload.get("summary") or "").strip()[:1000],
        })
        _refresh_plan_diff(plan, profile)
    except (AiCallError, PlanValidationError, ValueError, TypeError, KeyError) as exc:
        reason = _fallback_reason(exc, settings)
        rejected = [i.to_dict() for i in (exc.issues if isinstance(exc, PlanValidationError) else [])]
        plan["delegation"] = {
            "requested": True, "accepted": False, "opt_in": True,
            "rejected": rejected, "reason": reason,
        }
        plan["ai"] = {
            "used": False, "provider": settings.provider, "model": settings.model,
            "base_url": settings.base_url, "no_cap": settings.no_cap,
        }
        plan["fallback"] = {"used": True, "reason": reason}
        plan["mode_effective"] = "rule"
        plan["validation"] = {
            "ok": False,
            "errors": rejected,
            "blocked_actions": extract_blocked_actions([
                ValidationIssue(i["key"], i["code"], i["message"]) for i in rejected
            ]),
        }
        plan["changes"] = baseline_changes
        _refresh_plan_diff(plan, profile)
        plan["warnings"].append(f"AI 위임 제안이 거부되어 규칙(rule) 기준안을 유지했습니다: {reason}")


def _refresh_plan_diff(plan: dict[str, Any], profile: ServerProfile) -> None:
    """changes 가 바뀐 뒤 diff_summary/change_details 를 다시 계산합니다."""
    current = profile.current
    reasons = plan.get("reasons") or {}
    changes = plan.get("changes") or {}
    diff_summary: list[str] = []
    change_details: list[dict[str, Any]] = []
    for key in KEY_ORDER:
        if key not in changes:
            continue
        after = changes[key]
        before = _current_get(current, key)
        before_norm = _norm_value_for_key(key, before) if before is not None else None
        changed = before is None or before_norm != after
        if changed:
            diff_summary.append(_diff_line(key, before_norm, after, reasons.get(key, "")))
        change_details.append({
            "key": key,
            "before": before_norm,
            "after": after,
            "changed": changed,
            "why": reasons.get(key, ""),
        })
    cur_bedrock_port = _to_int(current.get("bedrock_port", current.get("bedrockPort")))
    if cur_bedrock_port is not None and cur_bedrock_port != BEDROCK_PORT:
        line = f"bedrock.port: {cur_bedrock_port} → {BEDROCK_PORT} — CrossPlay 표준 Bedrock 포트(TCP+UDP)로 고정합니다."
        if line not in diff_summary:
            diff_summary.append(line)
    plan["diff_summary"] = diff_summary
    plan["change_details"] = change_details


def propose_plan(
    profile: ServerProfile | Mapping[str, Any] | None = None,
    mode: str = "rule",
    *,
    ai: AiSettings | None = None,
    ai_provider: str | None = None,
    ai_model: str | None = None,
    ai_base_url: str | None = None,
    ai_api_key: str | None = None,
    no_cap: bool | None = None,
    ai_timeout: int | None = None,
    opt_in_ai_delegate: bool = False,
    errors: Sequence[str] | None = None,
    transport: Callable[..., tuple[int, bytes]] | None = None,
    profanity_checker: Callable[[str], bool] | None = None,
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """단일 진입점: 프로필 → 검증된 튜닝 계획(dict)."""
    prof = profile if isinstance(profile, ServerProfile) else ServerProfile.from_dict(profile)
    perrs = prof.validate()
    if perrs:
        raise AdaptiveTunerError("프로필 오류: " + "; ".join(perrs))
    mode = (mode or "rule").strip().lower()
    if mode not in MODES:
        raise AdaptiveTunerError(f"지원하지 않는 모드 '{mode}'입니다. 지원: {', '.join(MODES)}")
    if errors:
        prof.errors = [str(e) for e in errors]

    plan = rule_build_plan(prof, profanity_checker)
    plan["mode"] = mode
    if mode == "rule":
        return plan

    if mode == "ai_delegate" and not opt_in_ai_delegate:
        raise OptInRequiredError(
            "AI 위임 모드는 명시적 옵트인이 필요합니다(--ai-delegate-opt-in). 아무것도 적용하지 않았습니다."
        )

    settings = ai
    if settings is None:
        settings, reason = resolve_ai_settings(
            provider=ai_provider if ai_provider is not None else "auto",
            model=ai_model, base_url=ai_base_url, api_key=ai_api_key,
            no_cap=no_cap, timeout=ai_timeout, env=env,
        )
    else:
        reason = ""

    if settings is None:
        plan["fallback"] = {"used": True, "reason": reason or "AI 설정 없음"}
        plan["mode_effective"] = "rule"
        plan["warnings"].append(f"AI를 사용할 수 없어 규칙(rule) 엔진 결과로 동작합니다: {reason}")
        if mode == "ai_delegate":
            plan["delegation"] = {"requested": True, "accepted": False, "opt_in": bool(opt_in_ai_delegate), "rejected": [], "reason": reason}
        return plan

    extra_secrets = [settings.api_key] if settings.api_key else []
    if mode == "hybrid":
        _apply_hybrid_ai(plan, prof, settings, transport, extra_secrets, env, profanity_checker)
    else:
        _apply_delegate_ai(plan, prof, settings, transport, extra_secrets, env, profanity_checker, opt_in_ai_delegate)
    # 최종 방어: 어떤 경로로도 변경 키가 가드레일을 벗어날 수 없다.
    final_issues = validate_changes(plan["changes"], prof, profanity_checker)
    if final_issues:
        raise PlanValidationError(final_issues, "최종 계획이 안전 가드레일을 위반했습니다.")
    return plan


# ---------------------------------------------------------------------------
# 파일 적용 · 백업 · 롤백
# ---------------------------------------------------------------------------

def parse_properties(text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or s.startswith("!") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip()
    return out


def patch_properties_text(text: str, updates: Mapping[str, Any]) -> tuple[str, list[str]]:
    """server.properties 텍스트를 주석·줄바꿈 형식을 유지하며 안전하게 패치합니다."""
    newline = "\r\n" if "\r\n" in text else "\n"
    lines = text.splitlines(keepends=True)
    if lines and not lines[-1].endswith(("\n", "\r")):
        lines[-1] = lines[-1] + newline
    remaining = dict(updates)
    changed: list[str] = []
    for i, line in enumerate(lines):
        stripped = line.rstrip("\r\n")
        ending = line[len(stripped):] or newline
        if not stripped.strip() or stripped.lstrip().startswith(("#", "!")) or "=" not in stripped:
            continue
        key = stripped.split("=", 1)[0].strip()
        if key in remaining:
            val = _property_value(remaining.pop(key))
            lines[i] = f"{key}={val}{ending}"
            changed.append(key)
    for key, value in remaining.items():
        lines.append(f"{key}={_property_value(value)}{newline}")
        changed.append(key)
    return "".join(lines), changed


def _property_value(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value).replace("\r", " ").replace("\n", " ")


def _find_yaml_section(lines: list[str], section: str) -> tuple[int, int, str] | None:
    """(섹션 헤더 인덱스, 섹션 끝 인덱스(미포함), 헤더 들여쓰기)."""
    header_idx = -1
    header_indent = ""
    for i, line in enumerate(lines):
        m = re.match(r"^(\s*)" + re.escape(section) + r":\s*(?:#.*)?$", line.rstrip("\r\n"))
        if m:
            header_idx = i
            header_indent = m.group(1)
            break
    if header_idx < 0:
        return None
    end = len(lines)
    for j in range(header_idx + 1, len(lines)):
        raw = lines[j].rstrip("\r\n")
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        if indent <= len(header_indent):
            end = j
            break
    return header_idx, end, header_indent


def patch_geyser_config_text(
    text: str,
    *,
    transport: str | None = None,
    port: int | None = None,
    compression_level: int | None = None,
) -> tuple[str, list[str]]:
    """Geyser config.yml의 bedrock 섹션에서 transport/port/compression-level만 최소 패치합니다."""
    newline = "\r\n" if "\r\n" in text else "\n"
    lines = text.splitlines(keepends=True)
    if lines and not lines[-1].endswith(("\n", "\r")):
        lines[-1] = lines[-1] + newline
    targets: list[tuple[str, str]] = []
    if transport is not None:
        targets.append(("transport", transport))
    if port is not None:
        targets.append(("port", str(int(port))))
    if compression_level is not None:
        targets.append(("compression-level", str(int(compression_level))))
    if not targets:
        return text, []

    changed: list[str] = []
    if not lines:
        lines = [f"bedrock:{newline}"]
    found = _find_yaml_section(lines, "bedrock")
    if found is None:
        if lines and not lines[-1].endswith(("\n", "\r")):
            lines[-1] += newline
        lines.append(f"bedrock:{newline}")
        start, end, header_indent = len(lines) - 1, len(lines), ""
    else:
        start, end, header_indent = found

    # 기존 자식 들여쓰기 추정
    child_indent = header_indent + "  "
    for j in range(start + 1, end):
        raw = lines[j].rstrip("\r\n")
        if raw.strip() and not raw.lstrip().startswith("#"):
            child_indent = raw[: len(raw) - len(raw.lstrip(" "))]
            break

    for key, value in targets:
        found_idx = -1
        for j in range(start + 1, end):
            raw = lines[j].rstrip("\r\n")
            m = re.match(r"^(\s*)" + re.escape(key) + r":\s*(.*)$", raw)
            if m and len(m.group(1)) > len(header_indent):
                found_idx = j
                old_val = re.sub(r"\s+#.*$", "", m.group(2)).strip().strip("\"'")
                comment = ""
                cm = re.search(r"(\s+#.*)$", raw)
                if cm:
                    comment = cm.group(1)
                if old_val == str(value):
                    changed_marker = False
                else:
                    changed_marker = True
                lines[j] = f"{m.group(1)}{key}: {value}{comment}{newline}"
                if changed_marker:
                    changed.append(f"bedrock.{key}")
                break
        if found_idx < 0:
            lines.insert(end, f"{child_indent}{key}: {value}{newline}")
            end += 1
            changed.append(f"bedrock.{key}")
    return "".join(lines), changed


JVM_FLAG_RE = re.compile(r"(-Xm[sx])(\d+)([mMgG])")


def patch_jvm_ram_text(text: str, ram_mb: int) -> tuple[str, int]:
    def repl(m: re.Match[str]) -> str:
        return f"{m.group(1)}{int(ram_mb)}M"
    return JVM_FLAG_RE.subn(repl, text)


def _read_text_lenient(path: Path) -> str:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-8", "cp949", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _first_existing(server_dir: Path, rels: Sequence[str]) -> Path | None:
    for rel in rels:
        p = server_dir / rel
        if p.is_file():
            return p
    return None


GEYSER_CONFIG_CANDIDATES = ("plugins/Geyser-Spigot/config.yml", "plugins/Geyser/config.yml")
START_SCRIPT_CANDIDATES = (
    "start-server.bat", "start-server.sh", "start_server.bat", "start_server.sh",
    "start_server.ps1", "start-server.ps1",
)


def read_server_state(server_dir: str | Path) -> dict[str, Any]:
    """서버 폴더에서 현재 튜닝 관련 값을 읽어 profile.current 로 쓸 딕셔너리를 만듭니다."""
    root = Path(server_dir)
    state: dict[str, Any] = {}
    props_path = root / "server.properties"
    if props_path.is_file():
        props = parse_properties(_read_text_lenient(props_path))
        for key in SERVER_PROPERTIES_KEYS:
            if key in props:
                val: Any = props[key]
                if key in ("view-distance", "simulation-distance", "max-players"):
                    iv = _to_int(val)
                    val = iv if iv is not None else val
                state[key] = val
    geyser = _first_existing(root, GEYSER_CONFIG_CANDIDATES)
    if geyser:
        text = _read_text_lenient(geyser)
        lines = text.splitlines()
        found = _find_yaml_section(lines, "bedrock")
        if found:
            start, end, header_indent = found
            for j in range(start + 1, end):
                raw = lines[j].rstrip("\r\n")
                m = re.match(r"^(\s*)([A-Za-z0-9_-]+):\s*(.*)$", raw)
                if not m or len(m.group(1)) <= len(header_indent):
                    continue
                key, val = m.group(2), re.sub(r"\s+#.*$", "", m.group(3)).strip().strip("\"'")
                if key == "transport":
                    state["geyser_transport"] = val
                elif key == "port":
                    iv = _to_int(val)
                    state["bedrock_port"] = iv if iv is not None else val
                elif key == "compression-level":
                    iv = _to_int(val)
                    state["compression_level"] = iv if iv is not None else val
    script = _first_existing(root, START_SCRIPT_CANDIDATES)
    if script:
        text = _read_text_lenient(script)
        m = re.search(r"-Xmx(\d+)([mMgG])", text)
        if m:
            num = int(m.group(1))
            state["jvm_ram_mb"] = num if m.group(2).lower() == "m" else num * 1024
    plugins_dir = root / "plugins"
    if plugins_dir.is_dir():
        names = [p.name for p in plugins_dir.iterdir()]
        if any(re.match(r"(?i)^tab.*\.jar$", n) for n in names):
            state["tab_enabled"] = True
        elif any(re.match(r"(?i)^tab.*\.jar\.disabled$", n) for n in names):
            state["tab_enabled"] = False
    return state


def _safe_relpath(root: Path, rel: str) -> Path:
    """server_dir 밖으로 나가는 경로(../ 등)를 차단합니다."""
    p = (root / rel).resolve()
    root_resolved = root.resolve()
    if p != root_resolved and root_resolved not in p.parents:
        raise AdaptiveTunerError(f"안전하지 않은 경로입니다: {rel}")
    if p == root_resolved:
        raise AdaptiveTunerError(f"파일 경로가 아닙니다: {rel}")
    return p


def _backup_files(server_dir: Path, rel_paths: Iterable[str]) -> Path:
    backups_root = server_dir / ".adaptive_tuner" / "backups"
    backup_id = "adaptive-" + _utcnow().strftime("%Y%m%d-%H%M%S-%f")
    backup_dir = backups_root / backup_id
    files_dir = backup_dir / "files"
    files_dir.mkdir(parents=True, exist_ok=False)
    entries: list[dict[str, Any]] = []
    for rel in sorted(set(rel_paths)):
        src = _safe_relpath(server_dir, rel)
        entry: dict[str, Any] = {"path": rel.replace("\\", "/"), "existed": src.is_file()}
        if src.is_file():
            dst = files_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            entry["size"] = src.stat().st_size
            entry["sha256"] = _sha256_file(src)
        entries.append(entry)
    manifest = {
        "version": 1,
        "backup_id": backup_id,
        "created_at": _iso_utc(),
        "files": entries,
    }
    (backup_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return backup_dir


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".adaptive_tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def _plan_profile(plan: Mapping[str, Any]) -> ServerProfile:
    prof_data = plan.get("profile") if isinstance(plan.get("profile"), Mapping) else {}
    return ServerProfile.from_dict(prof_data)


def apply_plan(
    plan: Mapping[str, Any],
    server_dir: str | Path,
    *,
    dry_run: bool = True,
    profile: ServerProfile | None = None,
    opt_in_ai_delegate: bool = False,
    profanity_checker: Callable[[str], bool] | None = None,
) -> dict[str, Any]:
    """검증된 계획을 서버 폴더에 적용(또는 드라이런)합니다. 적용 전 항상 백업합니다."""
    if not isinstance(plan, Mapping) or not isinstance(plan.get("changes"), Mapping):
        raise PlanValidationError([ValidationIssue("plan", "invalid", "계획 형식이 올바르지 않습니다.")])
    root = Path(server_dir)
    if not root.exists() or not root.is_dir():
        raise AdaptiveTunerError(f"서버 폴더가 없습니다: {root}")

    prof = profile or _plan_profile(plan)
    changes = dict(plan["changes"])
    issues = validate_changes(changes, prof, profanity_checker)
    if issues:
        raise PlanValidationError(issues, "적용 전 가드레일 재검증에서 계획이 거부되었습니다.")
    mode_effective = str(plan.get("mode_effective") or plan.get("mode") or "rule")
    if mode_effective == "ai_delegate":
        plan_opt_in = bool((plan.get("delegation") or {}).get("opt_in"))
        if not (opt_in_ai_delegate and plan_opt_in):
            raise OptInRequiredError("AI 위임 계획은 명시적 옵트인(opt_in_ai_delegate=True) 없이는 적용할 수 없습니다.")

    # 네트워크 고정값 최종 확인
    network = plan.get("network") or {}
    if network and (int(network.get("bedrock_port", BEDROCK_PORT)) != BEDROCK_PORT):
        raise PlanValidationError([ValidationIssue("bedrock_port", "pinned", f"Bedrock 포트는 {BEDROCK_PORT} 고정이어야 합니다.")])

    # 대상 파일 계산 (메모리에서 먼저 모두 계산 → 드라이런은 파일시스템 무변경)
    writes: dict[str, bytes] = {}
    renames: list[tuple[str, str]] = []
    file_reports: list[dict[str, Any]] = []

    props_path = root / "server.properties"
    prop_updates = {k: changes[k] for k in SERVER_PROPERTIES_KEYS if k in changes}
    if prop_updates:
        old_text = _read_text_lenient(props_path) if props_path.is_file() else (
            "# CrossPlay Forge — server.properties\n"
        )
        new_text, changed_keys = patch_properties_text(old_text, prop_updates)
        new_bytes = new_text.encode("utf-8")
        old_bytes = props_path.read_bytes() if props_path.is_file() else None
        if old_bytes != new_bytes:
            writes["server.properties"] = new_bytes
            file_reports.append({
                "path": "server.properties", "keys": changed_keys,
                "before_sha256": _sha256_bytes(old_bytes) if old_bytes is not None else None,
                "after_sha256": _sha256_bytes(new_bytes),
            })

    geyser_needed = any(k in changes for k in ("geyser_transport", "compression_level"))
    if geyser_needed:
        geyser_path = _first_existing(root, GEYSER_CONFIG_CANDIDATES) or (root / GEYSER_CONFIG_CANDIDATES[0])
        rel = str(geyser_path.relative_to(root)).replace("\\", "/")
        old_text = _read_text_lenient(geyser_path) if geyser_path.is_file() else (
            "# CrossPlay Forge — plugins/Geyser-Spigot/config.yml\n"
        )
        new_text, changed_keys = patch_geyser_config_text(
            old_text,
            transport=changes.get("geyser_transport"),
            port=BEDROCK_PORT,  # 19132 TCP+UDP 고정
            compression_level=changes.get("compression_level"),
        )
        new_bytes = new_text.encode("utf-8")
        old_bytes = geyser_path.read_bytes() if geyser_path.is_file() else None
        if old_bytes != new_bytes:
            writes[rel] = new_bytes
            file_reports.append({
                "path": rel, "keys": changed_keys,
                "before_sha256": _sha256_bytes(old_bytes) if old_bytes is not None else None,
                "after_sha256": _sha256_bytes(new_bytes),
            })

    if "jvm_ram_mb" in changes:
        script = _first_existing(root, START_SCRIPT_CANDIDATES)
        if script is not None:
            rel = str(script.relative_to(root)).replace("\\", "/")
            old_text = _read_text_lenient(script)
            new_text, n = patch_jvm_ram_text(old_text, int(changes["jvm_ram_mb"]))
            if n > 0:
                new_bytes = new_text.encode("utf-8")
                old_bytes = script.read_bytes()
                if old_bytes != new_bytes:
                    writes[rel] = new_bytes
                    file_reports.append({
                        "path": rel, "keys": ["-Xms", "-Xmx"],
                        "before_sha256": _sha256_bytes(old_bytes),
                        "after_sha256": _sha256_bytes(new_bytes),
                    })
            else:
                file_reports.append({"path": rel, "keys": [], "skipped": "-Xms/-Xmx 플래그를 찾지 못해 건너뜀"})

    if "tab_enabled" in changes:
        plugins_dir = root / "plugins"
        if plugins_dir.is_dir():
            enabled = bool(changes["tab_enabled"])
            active = sorted(p for p in plugins_dir.iterdir() if re.match(r"(?i)^tab.*\.jar$", p.name))
            disabled = sorted(p for p in plugins_dir.iterdir() if re.match(r"(?i)^tab.*\.jar\.disabled$", p.name))
            if not enabled and active:
                src, dst = active[0], active[0].with_name(active[0].name + ".disabled")
                renames.append((str(src.relative_to(root)).replace("\\", "/"), str(dst.relative_to(root)).replace("\\", "/")))
                file_reports.append({"path": str(src.relative_to(root)).replace("\\", "/"), "renamed_to": str(dst.relative_to(root)).replace("\\", "/"), "keys": ["tab_enabled"]})
            elif enabled and disabled:
                src, dst = disabled[0], disabled[0].with_name(disabled[0].name[: -len(".disabled")])
                renames.append((str(src.relative_to(root)).replace("\\", "/"), str(dst.relative_to(root)).replace("\\", "/")))
                file_reports.append({"path": str(src.relative_to(root)).replace("\\", "/"), "renamed_to": str(dst.relative_to(root)).replace("\\", "/"), "keys": ["tab_enabled"]})

    if not writes and not renames:
        report = {
            "ok": True, "applied": False, "dry_run": bool(dry_run), "backup_id": None, "backup_dir": None,
            "files": file_reports, "diff_summary": list(plan.get("diff_summary") or []),
            "message": "이미 권장값과 같아 적용할 파일 변경이 없습니다.",
        }
        return report

    if dry_run:
        return {
            "ok": True, "applied": False, "dry_run": True, "backup_id": None, "backup_dir": None,
            "files": file_reports, "diff_summary": list(plan.get("diff_summary") or []),
            "message": f"드라이런: 파일 {len(writes)}개 수정·이동 {len(renames)}건이 예정되어 있습니다. 실제로는 아무것도 바꾸지 않았습니다.",
        }

    # 백업 대상(수정/이동 원본·대상 경로 모두)
    affected: list[str] = list(writes.keys())
    for src_rel, dst_rel in renames:
        affected.extend([src_rel, dst_rel])
    backup_dir = _backup_files(root, affected)
    backup_id = backup_dir.name

    # 실제 쓰기 (원자적 교체)
    for rel, data in writes.items():
        target = _safe_relpath(root, rel)
        _atomic_write(target, data)
    for src_rel, dst_rel in renames:
        src_p = _safe_relpath(root, src_rel)
        dst_p = _safe_relpath(root, dst_rel)
        if src_p.is_file():
            src_p.replace(dst_p)

    state_file = root / ".adaptive_tuner" / "state.json"
    state = {
        "version": VERSION,
        "last_backup_id": backup_id,
        "last_applied_at": _iso_utc(),
        "mode_effective": mode_effective,
        "keys": sorted(changes.keys()),
    }
    try:
        state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass  # 상태 기록 실패는 백업/적용 자체를 되돌리지 않음

    return {
        "ok": True, "applied": True, "dry_run": False, "backup_id": backup_id, "backup_dir": str(backup_dir),
        "files": file_reports, "diff_summary": list(plan.get("diff_summary") or []),
        "message": f"적용 완료 — 변경 전 백업 {backup_id} 생성. 필요하면 1-click 롤백으로 되돌릴 수 있습니다.",
    }



# ---------------------------------------------------------------------------
# 경고 자동 수정 — --fix-all · --fix KEY (같은 하드 가드레일 + 타임스탬프 백업)
#
# 웹(aiControlStore.tsx)의 `자동 수정` · `모든 경고 일괄 해결` · `🤖 AI로 모든 오류 자동 수정` 과
# 같은 대상 키·같은 권장값을 사용합니다. AI 없이 규칙 엔진만으로 결정적으로 해결합니다.
# 방화벽 규칙 변경(bedrock_protocols)은 차단 행동이라 자동 수정하지 않고 수동 안내만 합니다.
# ---------------------------------------------------------------------------

FIXABLE_KEYS: tuple[str, ...] = (
    "geyser_transport",
    "bedrock_port",
    "bedrock_protocols",
    "view-distance",
    "simulation-distance",
    "max-players",
    "jvm_ram_mb",
    "difficulty",
    "gamemode",
    "tab_enabled",
)
FIREWALL_ONLY_FIX_KEYS = frozenset({"bedrock_protocols"})
FIXABLE_WARNING_PATTERNS: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("geyser_transport", re.compile(r"Geyser transport", re.I), "Geyser 전송"),
    ("bedrock_port", re.compile(r"^Bedrock 포트가\s"), "Bedrock 포트"),
    ("bedrock_protocols", re.compile(r"^Bedrock 포트 프로토콜이\s"), "Bedrock 프로토콜"),
    ("simulation-distance", re.compile(r"^현재 simulation-distance\("), "시뮬레이션 거리"),
    ("view-distance", re.compile(r"^현재 view-distance\s"), "시야 거리"),
    ("simulation-distance", re.compile(r"^현재 simulation-distance\s"), "시뮬레이션 거리"),
    ("max-players", re.compile(r"^현재 max-players\s"), "최대 인원"),
    ("jvm_ram_mb", re.compile(r"^현재 JVM 힙\s"), "JVM 힙"),
    ("difficulty", re.compile(r"^현재 difficulty 값"), "난이도"),
    ("gamemode", re.compile(r"^현재 gamemode 값"), "게임 모드"),
    ("tab_enabled", re.compile(r"^현재 tab_enabled 값"), "TAB 플러그인"),
)


def match_fixable_key(message: str) -> tuple[str, str] | None:
    """경고/충돌 문구에서 자동 수정 대상 키를 찾습니다."""
    line = str(message or "").strip()
    for key, pat, label in FIXABLE_WARNING_PATTERNS:
        if pat.search(line):
            return key, label
    return None


def recommended_fix_value(key: str, profile: ServerProfile, rule_plan: Mapping[str, Any] | None = None) -> Any:
    plan = rule_plan if rule_plan is not None else rule_build_plan(profile)
    changes = plan.get("changes") or {}
    if key == "geyser_transport":
        return GEYSER_TRANSPORT_PINNED
    if key == "bedrock_port":
        return BEDROCK_PORT
    if key == "bedrock_protocols":
        return "TCP+UDP"
    if key == "difficulty":
        return "normal"
    if key == "gamemode":
        return "survival"
    if key == "tab_enabled":
        return True
    if key in ("view-distance", "simulation-distance", "max-players", "jvm_ram_mb"):
        return _to_int(changes.get(key))
    return None


def is_valid_fix_value(key: str, value: Any, profile: ServerProfile) -> bool:
    """같은 하드 가드레일: 허용 키 · 고정 네트워크 값 · 하드 범위/안전 상한을 통과한 값만 인정."""
    if key == "geyser_transport":
        return value == GEYSER_TRANSPORT_PINNED
    if key == "bedrock_port":
        return value == BEDROCK_PORT
    if key == "bedrock_protocols":
        return value == "TCP+UDP"
    if key == "difficulty":
        return isinstance(value, str) and value in ("peaceful", "easy", "normal", "hard")
    if key == "gamemode":
        return isinstance(value, str) and value in ("survival", "creative", "adventure")
    if key == "tab_enabled":
        return isinstance(value, bool)
    if key in ("view-distance", "simulation-distance", "max-players", "jvm_ram_mb"):
        if isinstance(value, bool) or not isinstance(value, int):
            return False
        return not validate_changes({key: value}, profile)
    return False


def collect_fixable_warnings(plan: Mapping[str, Any], profile: ServerProfile) -> list[dict[str, Any]]:
    """규칙 계획의 빨간 차단(conflicts)·노란 성능(warnings) 중 자동 수정 가능한 항목만 추립니다."""
    current = profile.current or {}
    out: list[dict[str, Any]] = []
    seen: set[str] = set()

    def push(message: Any, severity: str) -> None:
        matched = match_fixable_key(str(message))
        if not matched:
            return
        key, label = matched
        if key in seen:
            return
        after = recommended_fix_value(key, profile, plan)
        if not is_valid_fix_value(key, after, profile):
            return
        before = _current_get(current, key)
        if before is not None and str(before).strip().lower() == str(after).lower():
            return
        seen.add(key)
        out.append({
            "key": key,
            "label": label,
            "severity": severity,
            "message": str(message),
            "before": before,
            "after": after,
            "manual_only": key in FIREWALL_ONLY_FIX_KEYS,
            "manual_reason": (
                "방화벽 규칙 변경(Bedrock 19132 TCP+UDP)은 차단 행동이라 자동 수정하지 않습니다 — firewall.bat 을 수동으로 실행하세요."
                if key in FIREWALL_ONLY_FIX_KEYS else ""
            ),
        })

    for line in plan.get("conflicts") or []:
        push(line, "blocker")
    for line in plan.get("warnings") or []:
        push(line, "performance")
    return out


def fix_warnings(
    profile: ServerProfile,
    server_dir: str | Path,
    *,
    key: str | None = None,
    dry_run: bool = True,
    opt_in_ai_delegate: bool = False,
    profanity_checker: Callable[[str], bool] | None = None,
) -> dict[str, Any]:
    """자동 수정 가능한 경고를 규칙 엔진 권장값으로 수정합니다(허용 목록·하드 범위 재검증 + 타임스탬프 백업).

    - key=None: 자동 수정 가능한 모든 경고를 한 번에 수정(--fix-all)
    - key="view-distance" 등: 그 키 1건만 수정(--fix KEY)
    - dry_run=True(기본): 파일을 바꾸지 않고 무엇이 바뀔지만 계획(적용은 --apply)
    - 방화벽 규칙(bedrock_protocols)은 차단 행동이라 거부하고 수동 안내를 돌려줍니다.
    """
    root = Path(server_dir)
    if not root.exists() or not root.is_dir():
        raise AdaptiveTunerError(f"서버 폴더가 없습니다: {root}")
    rule_plan = rule_build_plan(profile, profanity_checker)
    fixable = collect_fixable_warnings(rule_plan, profile)

    if key is not None:
        if key not in FIXABLE_KEYS:
            raise AdaptiveTunerError(
                f"'{key}'는 자동 수정 대상 키가 아닙니다. 자동 수정 가능 키: {', '.join(FIXABLE_KEYS)}"
            )
        if key in FIREWALL_ONLY_FIX_KEYS:
            raise AdaptiveTunerError(
                "'bedrock_protocols'(방화벽 TCP+UDP 규칙)는 차단 행동이라 자동 수정하지 않습니다 — "
                "수동으로 firewall.bat 을 실행하세요."
            )
        targets = [f for f in fixable if f["key"] == key]
        if not targets:
            remaining = [f["key"] for f in fixable if not f["manual_only"]]
            hint = f" 지금 자동 수정 가능: {', '.join(remaining)}" if remaining else ""
            raise AdaptiveTunerError(f"'{key}'에 해당하는 자동 수정 가능 경고가 없습니다.{hint}")
    else:
        targets = [f for f in fixable if not f["manual_only"]]

    if not targets:
        return {
            "ok": True, "applied": False, "fixed": 0, "dry_run": bool(dry_run), "backup_id": None,
            "keys": [], "fixes": [], "remaining_fixable": 0, "manual": [f for f in fixable if f["manual_only"]],
            "message": "자동으로 고칠 경고가 없습니다. 이미 모든 경고가 해결되어 있습니다.",
        }

    changes: dict[str, Any] = {}
    diff_lines: list[str] = []
    details: list[str] = []
    reasons = rule_plan.get("reasons") or {}
    for f in targets:
        k, after = f["key"], f["after"]
        if k == "bedrock_port":
            # apply_plan 의 Geyser 패치는 transport/compression 변경 시 port=19132 를 함께 고정한다
            changes["geyser_transport"] = GEYSER_TRANSPORT_PINNED
            diff_lines.append(
                f"bedrock.port: {f['before']} → {BEDROCK_PORT} — CrossPlay 표준 Bedrock 포트(TCP+UDP)로 고정합니다."
            )
        else:
            changes[k] = after
            diff_lines.append(_diff_line(k, f["before"], after, str(reasons.get(k, ""))))
        details.append(f"{f['label']} {f['before'] if f['before'] is not None else '(미설정)'} → {after}")

    # 하드 가드레일 재검증 — 허용 목록·하드 범위·고정값을 통과하지 못하면 거부
    issues = validate_changes(changes, profile, profanity_checker)
    if issues:
        raise PlanValidationError(issues, "자동 수정 가드레일 검증에서 거부되었습니다.")

    plan = dict(rule_plan)
    plan["changes"] = changes
    plan["diff_summary"] = diff_lines
    plan["mode"] = "rule"
    plan["mode_effective"] = "rule"
    result = apply_plan(
        plan, root, dry_run=dry_run, profile=profile,
        opt_in_ai_delegate=opt_in_ai_delegate, profanity_checker=profanity_checker,
    )

    # 수정 후 남은 자동 수정 가능 경고 수 (적용된 경우 실제 파일, 드라이런이면 시뮬레이션)
    merged = dict(profile.current)
    if result.get("applied"):
        merged.update(read_server_state(root))
    for f in targets:
        if f["key"] == "bedrock_port":
            merged["bedrock_port"] = BEDROCK_PORT
            merged["geyser_transport"] = GEYSER_TRANSPORT_PINNED
        else:
            merged[f["key"]] = f["after"]
    merged_profile = replace(profile, current=merged)
    remaining_fixable = len([
        f for f in collect_fixable_warnings(rule_build_plan(merged_profile, profanity_checker), merged_profile)
        if not f["manual_only"]
    ])
    manual_left = [
        f for f in collect_fixable_warnings(rule_build_plan(merged_profile, profanity_checker), merged_profile)
        if f["manual_only"]
    ]

    n = len(targets)
    if result.get("applied"):
        message = (
            f"자동 수정 완료 — {n}건 해결({'; '.join(details)}) · 남은 자동 수정 가능 경고 {remaining_fixable}건 · "
            f"변경 전 백업 {result.get('backup_id')} 생성. 필요하면 --rollback 으로 되돌릴 수 있습니다."
        )
    elif result.get("ok") and result.get("applied") is False and result.get("backup_id") is None:
        message = (
            f"드라이런: 자동 수정 가능 경고 {n}건({'; '.join(details)})을 미리 확인했습니다 — "
            "실제로는 아무것도 바꾸지 않았습니다. 적용하려면 --apply 를 붙이세요."
        )
    else:
        message = str(result.get("message") or "")

    return {
        "ok": True,
        "applied": bool(result.get("applied")),
        "dry_run": bool(dry_run),
        "fixed": n,
        "keys": [f["key"] for f in targets],
        "fixes": targets,
        "manual": manual_left,
        "remaining_fixable": remaining_fixable,
        "backup_id": result.get("backup_id"),
        "diff_summary": diff_lines,
        "apply": result,
        "message": message,
    }


def list_backups(server_dir: str | Path) -> list[dict[str, Any]]:
    root = Path(server_dir)
    backups_root = root / ".adaptive_tuner" / "backups"
    if not backups_root.is_dir():
        return []
    out: list[dict[str, Any]] = []
    for d in sorted(backups_root.iterdir(), reverse=True):
        manifest = d / "manifest.json"
        if not d.is_dir() or not manifest.is_file():
            continue
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        out.append({
            "backup_id": data.get("backup_id", d.name),
            "created_at": data.get("created_at"),
            "file_count": len(data.get("files") or []),
            "rolled_back": (d / "rolled_back.json").is_file(),
        })
    return out


def rollback(
    server_dir: str | Path,
    backup_id: str | None = None,
) -> dict[str, Any]:
    """최근(또는 지정) 백업으로 바이트 단위 정확히 되돌립니다."""
    root = Path(server_dir)
    backups_root = root / ".adaptive_tuner" / "backups"
    if not backups_root.is_dir():
        raise AdaptiveTunerError("롤백할 백업이 없습니다. 먼저 적용(--apply)을 실행하세요.")
    if backup_id:
        if "/" in backup_id or "\\" in backup_id or ".." in backup_id:
            raise AdaptiveTunerError("백업 ID 형식이 올바르지 않습니다.")
        backup_dir = backups_root / backup_id
    else:
        candidates = sorted(
            (d for d in backups_root.iterdir() if d.is_dir() and (d / "manifest.json").is_file()),
            key=lambda p: p.name,
            reverse=True,
        )
        if not candidates:
            raise AdaptiveTunerError("롤백할 백업이 없습니다. 먼저 적용(--apply)을 실행하세요.")
        backup_dir = candidates[0]
    manifest_path = backup_dir / "manifest.json"
    if not manifest_path.is_file():
        raise AdaptiveTunerError(f"백업 매니페스트를 찾을 수 없습니다: {backup_dir.name}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    entries = manifest.get("files") or []
    restored: list[str] = []
    removed: list[str] = []
    # 1단계: 백업 파일 무결성 검증
    for ent in entries:
        if ent.get("existed"):
            src = backup_dir / "files" / ent["path"]
            if not src.is_file():
                raise AdaptiveTunerError(f"백업 파일이 없습니다: {ent['path']}")
            if ent.get("sha256") and _sha256_file(src) != ent["sha256"]:
                raise AdaptiveTunerError(f"백업 파일 해시가 손상되었습니다: {ent['path']}")
    # 2단계: 복원/제거
    for ent in entries:
        rel = ent["path"]
        target = _safe_relpath(root, rel)
        if ent.get("existed"):
            src = backup_dir / "files" / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_name(target.name + ".adaptive_restore_tmp")
            shutil.copy2(src, tmp)
            os.replace(tmp, target)
            if ent.get("sha256") and _sha256_file(target) != ent["sha256"]:
                raise AdaptiveTunerError(f"복원 후 해시가 일치하지 않습니다: {rel}")
            restored.append(rel)
        else:
            if target.is_file():
                target.unlink()
                removed.append(rel)
    rolled_info = {"backup_id": manifest.get("backup_id", backup_dir.name), "rolled_back_at": _iso_utc()}
    (backup_dir / "rolled_back.json").write_text(json.dumps(rolled_info, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "ok": True, "backup_id": rolled_info["backup_id"], "restored": restored, "removed": removed,
        "verified": True, "rolled_back_at": rolled_info["rolled_back_at"],
        "message": f"롤백 완료 — {len(restored)}개 파일 복원, {len(removed)}개 신규 파일 제거(백업 해시 검증 통과).",
    }


# ---------------------------------------------------------------------------
# AdaptiveTuner 파사드
# ---------------------------------------------------------------------------

class AdaptiveTuner:
    """프로필·AI 설정을 들고 계획 제안/적용/롤백을 제공하는 파사드."""

    def __init__(
        self,
        profile: ServerProfile | Mapping[str, Any] | None = None,
        *,
        ai_provider: str | None = None,
        ai_model: str | None = None,
        ai_base_url: str | None = None,
        ai_api_key: str | None = None,
        no_cap: bool | None = None,
        ai_timeout: int | None = None,
        transport: Callable[..., tuple[int, bytes]] | None = None,
        profanity_checker: Callable[[str], bool] | None = None,
        env: Mapping[str, str] | None = None,
        opt_in_ai_delegate: bool = False,
    ):
        self.profile = profile if isinstance(profile, ServerProfile) else ServerProfile.from_dict(profile)
        self.ai_provider = ai_provider
        self.ai_model = ai_model
        self.ai_base_url = ai_base_url
        self.ai_api_key = ai_api_key
        self.no_cap = no_cap
        self.ai_timeout = ai_timeout
        self.transport = transport
        self.profanity_checker = profanity_checker
        self.env = env
        self.opt_in_ai_delegate = bool(opt_in_ai_delegate)

    def propose(self, mode: str = "rule", *, opt_in_ai_delegate: bool | None = None, errors: Sequence[str] | None = None) -> dict[str, Any]:
        opt_in = self.opt_in_ai_delegate if opt_in_ai_delegate is None else bool(opt_in_ai_delegate)
        return propose_plan(
            self.profile, mode,
            ai_provider=self.ai_provider, ai_model=self.ai_model, ai_base_url=self.ai_base_url,
            ai_api_key=self.ai_api_key, no_cap=self.no_cap, ai_timeout=self.ai_timeout,
            opt_in_ai_delegate=opt_in, errors=errors, transport=self.transport,
            profanity_checker=self.profanity_checker, env=self.env,
        )

    def apply(self, plan: Mapping[str, Any], server_dir: str | Path, *, dry_run: bool = True) -> dict[str, Any]:
        return apply_plan(
            plan, server_dir, dry_run=dry_run, profile=self.profile,
            opt_in_ai_delegate=self.opt_in_ai_delegate, profanity_checker=self.profanity_checker,
        )

    def rollback(self, server_dir: str | Path, backup_id: str | None = None) -> dict[str, Any]:
        return rollback(server_dir, backup_id)

    def list_backups(self, server_dir: str | Path) -> list[dict[str, Any]]:
        return list_backups(server_dir)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _split_csv(value: str | None) -> list[str]:
    if not value:
        return []
    return [p.strip() for p in value.split(",") if p.strip()]


def _format_plan_text(plan: Mapping[str, Any]) -> str:
    lines: list[str] = []
    lines.append(f"CrossPlay Forge 스마트 적응 튜너 v{VERSION} — 모드: {plan.get('mode')} (실효: {plan.get('mode_effective')})")
    lines.append(f"환경: {plan.get('profile_summary')}")
    fb = plan.get("fallback") or {}
    if fb.get("used"):
        lines.append(f"※ 규칙 모드 폴백: {fb.get('reason')}")
    lines.append("")
    diff = plan.get("diff_summary") or []
    lines.append(f"[변경 요약] {len(diff)}건")
    for d in diff:
        lines.append(f"  • {d}")
    if not diff:
        lines.append("  (이미 권장값과 같습니다)")
    net = plan.get("network") or {}
    if net:
        lines.append("")
        lines.append("[네트워크]")
        lines.append(f"  • Java {net.get('java_port')} TCP / Bedrock {net.get('bedrock_port')} {net.get('bedrock_protocols')} · Geyser transport={net.get('geyser_transport')}")
    jvm = plan.get("jvm") or {}
    if jvm:
        lines.append("")
        lines.append(f"[JVM] -Xms{jvm.get('xms_mb')}M -Xmx{jvm.get('xmx_mb')}M (안전 상한 {((jvm.get('bounds') or {}).get('max'))}MB)")
    for title, key, icon in (
        ("경고", "warnings", "!"),
        ("충돌", "conflicts", "X"),
        ("권장", "recommendations", "+"),
    ):
        items = plan.get(key) or []
        if items:
            lines.append("")
            lines.append(f"[{title}] {len(items)}건")
            for it in items:
                lines.append(f"  {icon} {it}")
    ai = plan.get("ai") or {}
    if ai.get("used"):
        lines.append("")
        lines.append(f"[AI 보조 · {ai.get('provider')} · {ai.get('model')} · no-cap={ai.get('no_cap')}]")
        if ai.get("diagnosis"):
            lines.append(f"  진단: {ai.get('diagnosis')}")
        if ai.get("rationale"):
            lines.append(f"  이유: {ai.get('rationale')}")
    return "\n".join(lines)


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="adaptive_tuner.py",
        description="CrossPlay Forge 3단계 스마트 적응형 자동 조절 + AI 보조/위임 (표준 라이브러리 전용)",
    )
    p.add_argument("--version", action="version", version=f"adaptive_tuner {VERSION}")
    p.add_argument("--mode", choices=MODES, default="rule", help="rule | hybrid | ai_delegate")
    p.add_argument("--dry-run", action="store_true", help="파일을 바꾸지 않고 계획/차이만 미리보기 (기본)")
    p.add_argument("--apply", action="store_true", help="검증된 계획을 --server-dir 에 실제 적용 (백업 자동 생성)")
    p.add_argument("--rollback", action="store_true", help="최근(또는 --backup-id) 백업으로 바이트 단위 롤백")
    p.add_argument("--backup-id", default=None, help="롤백할 백업 ID (미지정 시 가장 최근)")
    p.add_argument("--list-backups", action="store_true", help="서버 폴더의 백업 목록 출력")
    p.add_argument(
        "--fix-all", action="store_true",
        help="자동 수정 가능한 모든 경고를 규칙 엔진 권장값으로 수정 (--apply 없으면 드라이런·적용 시 타임스탬프 백업 자동)",
    )
    p.add_argument(
        "--fix", default=None, metavar="KEY",
        help="특정 경고 키 1개만 자동 수정 (예: --fix view-distance · --apply 없으면 드라이런)",
    )
    p.add_argument("--server-dir", default=None, help="서버 폴더 (server.properties 등이 있는 곳)")

    g = p.add_argument_group("프로필")
    g.add_argument("--total-ram-gb", type=float, default=4.0, help="전체 RAM(GB)")
    g.add_argument("--cpu-cores", type=int, default=4, help="CPU 코어 수")
    g.add_argument("--players", type=int, default=6, help="예상 동시 접속 인원")
    g.add_argument("--paper-version", default="1.21.11", help="Paper 버전 (예: 1.21.11)")
    g.add_argument("--client-mix", choices=["java", "java_bedrock"], default="java_bedrock", help="java | java_bedrock")
    g.add_argument("--platform", choices=["pc", "oracle_vm"], default="pc", help="pc | oracle_vm")
    g.add_argument("--plugins", default="", help="쉼표 구분 플러그인 목록 (예: Geyser-Spigot,Floodgate,TAB)")
    g.add_argument("--mods", default="", help="쉼표 구분 모드 목록 (Paper에서는 충돌 경고)")
    g.add_argument("--tab-build", choices=["", "unified", "legacy"], default="", help="설치된 TAB 빌드 종류")
    g.add_argument("--current", default=None, help="현재 값 JSON 파일 경로 (미지정 시 --server-dir 에서 자동 읽기)")
    g.add_argument("--errors", default=None, help="최근 오류 로그 파일 경로")

    a = p.add_argument_group("AI (선택)")
    a.add_argument("--provider", choices=["auto", "none", "gemini", "deepseek", "openai", "claude", "ollama", "lmstudio", "openai_compat"], default="auto")
    a.add_argument("--model", default=None, help="모델 이름 (미지정 시 환경변수/기본값)")
    a.add_argument("--base-url", default=None, help="API 주소 (로컬 LLM은 http://localhost:11434/v1 등)")
    a.add_argument("--api-key", default=None, help="API 키 (환경변수 사용 권장; 로그/프롬프트에 출력하지 않음)")
    a.add_argument("--no-cap", dest="no_cap", action="store_true", default=None, help="출력 토큰 상한 생략(로컬 LLM 기본)")
    a.add_argument("--capped", dest="no_cap", action="store_false", help="no-cap 끄기(유한 출력 토큰 상한 유지)")
    a.add_argument("--ai-timeout", type=int, default=None, help="AI 타임아웃(초). 미지정: 일반 120, 로컬 no-cap 1800")
    a.add_argument("--ai-delegate-opt-in", action="store_true", help="AI 위임 모드 명시적 옵트인(필수)")

    p.add_argument("--json", action="store_true", help="계획/결과를 JSON 으로 출력")
    return p


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        if args.rollback:
            if not args.server_dir:
                print("오류: --rollback 에는 --server-dir 가 필요합니다.", file=sys.stderr)
                return 2
            res = rollback(args.server_dir, args.backup_id)
            print(json.dumps(res, ensure_ascii=False, indent=2) if args.json else res["message"])
            return 0

        if args.list_backups:
            if not args.server_dir:
                print("오류: --list-backups 에는 --server-dir 가 필요합니다.", file=sys.stderr)
                return 2
            items = list_backups(args.server_dir)
            print(json.dumps(items, ensure_ascii=False, indent=2) if args.json else (
                "\n".join(f"{b['backup_id']} · {b['created_at']} · 파일 {b['file_count']}개" + (" (롤백됨)" if b["rolled_back"] else "") for b in items)
                or "백업이 없습니다."
            ))
            return 0

        current: dict[str, Any] = {}
        if args.server_dir and Path(args.server_dir).is_dir():
            current.update(read_server_state(args.server_dir))
        if args.current:
            current.update(json.loads(Path(args.current).read_text(encoding="utf-8")))
        errors: list[str] = []
        if args.errors:
            errors = Path(args.errors).read_text(encoding="utf-8", errors="replace").splitlines()

        profile = ServerProfile(
            total_ram_gb=args.total_ram_gb,
            cpu_cores=args.cpu_cores,
            expected_players=args.players,
            paper_version=args.paper_version,
            client_mix=args.client_mix,
            platform=args.platform,
            plugins=_split_csv(args.plugins),
            mods=_split_csv(args.mods),
            current=current,
            errors=errors,
            tab_build=args.tab_build,
        )
        tuner = AdaptiveTuner(
            profile,
            ai_provider=args.provider,
            ai_model=args.model,
            ai_base_url=args.base_url,
            ai_api_key=args.api_key,
            no_cap=args.no_cap,
            ai_timeout=args.ai_timeout,
            opt_in_ai_delegate=args.ai_delegate_opt_in,
        )

        if args.fix_all or args.fix is not None:
            if not args.server_dir:
                print("오류: --fix-all / --fix 에는 --server-dir 가 필요합니다.", file=sys.stderr)
                return 2
            res = fix_warnings(
                profile, args.server_dir,
                key=None if args.fix_all else args.fix,
                dry_run=not args.apply,
                opt_in_ai_delegate=args.ai_delegate_opt_in,
            )
            if args.json:
                print(json.dumps(res, ensure_ascii=False, indent=2))
            else:
                print(f"[자동 수정] {res['message']}")
                for line in res.get("diff_summary") or []:
                    print(f"  • {line}")
                if res.get("backup_id"):
                    print(f"  백업 ID: {res['backup_id']}  (롤백: python adaptive_tuner.py --rollback --server-dir {args.server_dir})")
                for m in res.get("manual") or []:
                    print(f"  [수동] {m['label']}: {m.get('manual_reason') or m['message']}")
            return 0

        plan = tuner.propose(args.mode)

        if args.apply:
            if not args.server_dir:
                print("오류: --apply 에는 --server-dir 가 필요합니다.", file=sys.stderr)
                return 2
            result = tuner.apply(plan, args.server_dir, dry_run=False)
            if args.json:
                print(json.dumps({"plan": plan, "apply": result}, ensure_ascii=False, indent=2))
            else:
                print(_format_plan_text(plan))
                print("")
                print(f"[적용] {result.get('message')}")
                if result.get("backup_id"):
                    print(f"  백업 ID: {result['backup_id']}  (롤백: python adaptive_tuner.py --rollback --server-dir {args.server_dir})")
            return 0

        if args.server_dir and args.dry_run:
            result = tuner.apply(plan, args.server_dir, dry_run=True)
            if args.json:
                print(json.dumps({"plan": plan, "dry_run": result}, ensure_ascii=False, indent=2))
            else:
                print(_format_plan_text(plan))
                print("")
                print(f"[드라이런] {result.get('message')}")
            return 0

        if args.json:
            print(json.dumps(plan, ensure_ascii=False, indent=2))
        else:
            print(_format_plan_text(plan))
            print("")
            print("※ 미리보기 모드입니다. 적용하려면 --server-dir <폴더> --apply 를 붙이세요.")
        return 0
    except OptInRequiredError as exc:
        print(f"옵트인 필요: {exc}", file=sys.stderr)
        return 2
    except PlanValidationError as exc:
        print(f"가드레일 거부: {exc}", file=sys.stderr)
        return 2
    except AdaptiveTunerError as exc:
        print(f"오류: {exc}", file=sys.stderr)
        return 1
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"오류: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
