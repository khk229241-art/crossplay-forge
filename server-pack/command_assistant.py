#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""마인크래프트 Java(1.20.5+ / 1.21.x) 명령어 자연어 변환기 - command_assistant.py

기능 요약
  · 한국어/영문 자연어 -> 마인크래프트 Java 명령어(슬래시 포함) 변환 (표준 라이브러리만 사용)
  · 25종 이상 상태 효과(레벨 -> 0-indexed amplifier, 로마숫자 I~V, 초/분/시간/무한, 파티클 숨김)
  · 대상 선택: @a / @p / @r / @e / .닉네임(점 + 영문 닉네임)
  · kill(반경 distance=..N) / summon / give / time / weather / gamemode / difficulty / tp /
    title·actionbar / say / op·deop / command_block 지급 / clear / xp / gamerule 등
  · 기능 ON/OFF 선택: config JSON 의 command_assistant_enabled (--enable / --disable)
  · AI API 연동(선택형): --api-url/--api-key/--model 또는 환경변수(COMMAND_ASSISTANT_*)가 있을 때만 호출.
    OpenAI 호환 /chat/completions 및 Ollama(/v1/chat/completions) 호환. 미연결·실패 시 규칙 엔진/폴백.
    API 키는 절대 출력/로그하지 않고 마스킹한다.
  · AI 미연결 + 규칙 엔진 미인식 시 Google 검색 직링크(https://www.google.com/search?q=...) 생성.
    --open-google 이면 PC 브라우저로 안전하게(https://www.google.com/search 만) 연다.
  · extract_commands_from_text(text): 복사해 붙여넣은 검색 결과/웹 텍스트에서 Java 명령어 후보 추출.
    인젝션(;, 널바이트, 백틱, 명령 치환) 차단 + 위험 명령(stop, ban, 필터 없는 kill @e 등) 경고.

CLI 예시
  python command_assistant.py "나에게 속도 2 30초 적용해줘"
  python command_assistant.py --disable
  python command_assistant.py --enable "속도 2 30초"
  python command_assistant.py --google "특정 좌표에 파티클 띄우는 명령어"
  python command_assistant.py --extract pasted.txt
  python command_assistant.py --command-block
  python command_assistant.py --menu-banner
"""
import argparse
import getpass
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

TOOL_VERSION = "1.0.0"
MC_TARGET_VERSION = "Java 1.20.5+ / 1.21.x"
CONFIG_FILENAME = "command_assistant_config.json"
CONFIG_DEFAULTS = {
    "command_assistant_enabled": True,
    "api_url": "",
    "api_key": "",
    "model": "",
    "default_target": "@p",
}
ENV_API_URL = "COMMAND_ASSISTANT_API_URL"
ENV_API_KEY = "COMMAND_ASSISTANT_API_KEY"
ENV_MODEL = "COMMAND_ASSISTANT_MODEL"
AI_TIMEOUT_SEC = 30
AI_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
MAX_INPUT_CHARS = 2000
MAX_COMMAND_CHARS = 1000
MAX_EXTRACT_LINES = 5000

GOOGLE_SEARCH_ENDPOINT = "https://www.google.com/search"


# ---------------------------------------------------------------------------
# 설정 (ON/OFF + AI API 설정)
# ---------------------------------------------------------------------------
def default_config_path():
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), CONFIG_FILENAME)


def _coerce_config(raw):
    cfg = dict(CONFIG_DEFAULTS)
    if isinstance(raw, dict):
        for key in CONFIG_DEFAULTS:
            if key in raw and raw[key] is not None:
                if key == "command_assistant_enabled":
                    cfg[key] = bool(raw[key])
                else:
                    cfg[key] = str(raw[key])
    if not re.match(r"^(@[apre](?:\[[^\[\]]*\])?|[A-Za-z0-9_]{3,16})$", cfg.get("default_target", "")):
        cfg["default_target"] = "@p"
    return cfg


def load_config(path=None, warnings=None):
    path = path or default_config_path()
    warnings = warnings if warnings is not None else []
    if not os.path.isfile(path):
        return _coerce_config({})
    try:
        with open(path, "r", encoding="utf-8") as f:
            raw = json.load(f)
        return _coerce_config(raw)
    except (OSError, ValueError, TypeError) as exc:
        warnings.append(f"설정 파일을 읽지 못해 기본값을 사용합니다: {type(exc).__name__}")
        return _coerce_config({})


def save_config(config, path=None):
    path = path or default_config_path()
    cfg = _coerce_config(config)
    parent = os.path.dirname(os.path.abspath(path))
    if parent and not os.path.isdir(parent):
        os.makedirs(parent, exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return cfg


def set_enabled(enabled, config=None, path=None):
    cfg = dict(config) if isinstance(config, dict) else load_config(path)
    cfg["command_assistant_enabled"] = bool(enabled)
    return save_config(cfg, path)


def is_enabled(config=None, path=None):
    cfg = config if isinstance(config, dict) else load_config(path)
    return bool(cfg.get("command_assistant_enabled", True))


# ---------------------------------------------------------------------------
# 비밀값 마스킹 (API 키는 어디에도 원문으로 남기지 않는다)
# ---------------------------------------------------------------------------
def mask_secret(secret):
    if not secret:
        return "(없음)"
    s = str(secret)
    if len(s) <= 6:
        return "****"
    return f"{s[:3]}****{s[-2:]}"


def redact_secret(text, secret):
    if not text:
        return ""
    s = "" if secret is None else str(secret)
    out = str(text)
    if s:
        out = out.replace(s, mask_secret(s))
    return out


# ---------------------------------------------------------------------------
# AI API 설정 해석 (명시 설정이 있을 때만 활성)
# ---------------------------------------------------------------------------
def resolve_ai_config(args=None, config=None):
    """인자/환경변수/설정 파일에서 AI API 설정을 해석한다.

    활성 조건: api_url 이 명시되어 있으면 활성. (키는 로컬 Ollama 에서는 비어도 됨)
    """
    cfg = config if isinstance(config, dict) else {}
    args = args or {}
    url = (args.get("api_url") or os.environ.get(ENV_API_URL) or cfg.get("api_url") or "").strip()
    key = (args.get("api_key") or os.environ.get(ENV_API_KEY) or cfg.get("api_key") or "").strip()
    model = (args.get("model") or os.environ.get(ENV_MODEL) or cfg.get("model") or "").strip()
    if not url:
        return None
    return {"url": url, "key": key, "model": model or "gpt-4o-mini"}


def _is_local_host(host):
    host = (host or "").lower().strip("[]")
    return host in ("localhost", "127.0.0.1", "::1")


def check_ai_url(url):
    """AI API 베이스 URL 안전 검사. 문제가 있으면 사유 문자열, 없으면 None."""
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return "AI API 주소 형식이 올바르지 않습니다."
    if parsed.scheme == "https" and parsed.hostname:
        return None
    if parsed.scheme == "http" and parsed.hostname and _is_local_host(parsed.hostname):
        return None
    return "AI API 주소는 https(로컬 Ollama 는 http://localhost/127.0.0.1)만 허용합니다."


def normalize_ai_endpoint(url):
    base = (url or "").strip().rstrip("/")
    if not base:
        return ""
    if base.endswith("/chat/completions"):
        return base
    parsed = urllib.parse.urlparse(base)
    path = parsed.path.rstrip("/")
    if path.endswith("/v1"):
        return base + "/chat/completions"
    if path in ("", "/"):
        return base + "/v1/chat/completions"
    return base + "/chat/completions"


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _post_ai(url, api_key, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    opener = urllib.request.build_opener(_NoRedirectHandler())
    with opener.open(req, timeout=AI_TIMEOUT_SEC) as resp:
        raw = resp.read(AI_MAX_RESPONSE_BYTES + 1)
    if len(raw) > AI_MAX_RESPONSE_BYTES:
        raise ValueError("AI 응답이 너무 큽니다.")
    return json.loads(raw.decode("utf-8", errors="replace"))


AI_SYSTEM_PROMPT = (
    "You convert a user's Korean or English Minecraft request into ONE Minecraft Java Edition "
    "(1.20.5+ / 1.21.x) command starting with '/'. Reply with the command only, no explanation. "
    "Use 0-indexed amplifier for /effect give and 'infinite' for infinite duration. "
    "Never output shell commands, newlines, semicolons, or multiple commands."
)


def call_ai_api(question, ai_cfg):
    """OpenAI 호환 /chat/completions 호출. (텍스트, 오류문) 반환. 키는 절대 노출하지 않는다."""
    key = (ai_cfg or {}).get("key") or ""
    try:
        url = (ai_cfg or {}).get("url") or ""
        problem = check_ai_url(url)
        if problem:
            return None, problem
        endpoint = normalize_ai_endpoint(url)
        payload = {
            "model": ai_cfg.get("model") or "gpt-4o-mini",
            "messages": [
                {"role": "system", "content": AI_SYSTEM_PROMPT},
                {"role": "user", "content": str(question)[:MAX_INPUT_CHARS]},
            ],
            "temperature": 0,
            "max_tokens": 200,
            "stream": False,
        }
        data = _post_ai(endpoint, key, payload)
        choices = data.get("choices") if isinstance(data, dict) else None
        if not isinstance(choices, list) or not choices:
            return None, "AI 응답 형식이 올바르지 않습니다."
        msg = choices[0].get("message") if isinstance(choices[0], dict) else None
        content = msg.get("content") if isinstance(msg, dict) else None
        if not isinstance(content, str) or not content.strip():
            return None, "AI 응답이 비어 있습니다."
        return content.strip(), None
    except urllib.error.HTTPError as exc:
        return None, redact_secret(f"AI API HTTP 오류 {exc.code}", key)
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, TypeError) as exc:
        return None, redact_secret(f"AI API 호출 실패: {type(exc).__name__}: {exc}", key)


def _parse_ai_command(text):
    """AI 응답에서 명령어 1개를 꺼내 검증. 실패 시 (None, 사유)."""
    if not text:
        return None, "AI 응답 없음"
    cleaned = text.strip().strip("`").strip()
    fence = re.search(r"```[a-zA-Z0-9_-]*\s*\n?(.*?)```", text, re.S)
    if fence:
        cleaned = fence.group(1).strip()
    line = ""
    for cand in cleaned.splitlines():
        c = cand.strip()
        if c.startswith("/") or re.match(r"^[a-z][a-z0-9_-]*\s+", c):
            line = c
            break
    if not line:
        return None, "AI 응답에서 명령어를 찾지 못했습니다."
    ok, reason = validate_command_text(line)
    if not ok:
        return None, f"AI 응답 명령어가 안전 검사를 통과하지 못했습니다: {reason}"
    return "/" + line.lstrip("/").strip(), None


# ---------------------------------------------------------------------------
# Google 검색 폴백
# ---------------------------------------------------------------------------
def _clean_question(question):
    q = re.sub(r"[\r\n\t\x00-\x1f]+", " ", str(question or ""))
    return re.sub(r"\s+", " ", q).strip()


def build_google_search_url(question):
    q = _clean_question(question)
    query = f"{q} 마인크래프트 자바 명령어 1.20.5 1.21"
    return f"{GOOGLE_SEARCH_ENDPOINT}?q={urllib.parse.quote_plus(query)}"


def is_safe_google_url(url):
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return False
    return (
        parsed.scheme == "https"
        and (parsed.hostname or "").lower() == "www.google.com"
        and parsed.path == "/search"
        and bool(parsed.query)
    )


def open_google_search(question, opener=None):
    """PC 브라우저에서 Google 검색을 연다. google.com/search https 주소만 허용."""
    url = build_google_search_url(question)
    if not is_safe_google_url(url):
        return False, url, "안전 검사를 통과하지 못한 주소라 브라우저를 열지 않았습니다."
    fn = opener or webbrowser.open
    try:
        opened = fn(url)
    except Exception as exc:  # noqa: BLE001 - 브라우저 실행 실패는 안내로 처리
        return False, url, f"브라우저를 열지 못했습니다: {type(exc).__name__}"
    return bool(opened), url, None


# ---------------------------------------------------------------------------
# 명령어 검증 / 위험 경고 (추출·AI 응답 공용)
# ---------------------------------------------------------------------------
ALLOWED_ROOTS = frozenset({
    "advancement", "attribute", "ban", "ban-ip", "banlist", "bossbar", "clear", "clone", "damage",
    "data", "datapack", "debug", "defaultgamemode", "deop", "dialog", "difficulty", "effect",
    "enchant", "execute", "experience", "fill", "fillbiome", "forceload", "function", "gamemode",
    "gamerule", "give", "help", "item", "jfr", "kick", "kill", "list", "locate", "loot", "me",
    "msg", "op", "pardon", "particle", "perf", "place", "playsound", "publish", "raid", "random",
    "recipe", "reload", "return", "ride", "save-all", "save-off", "save-on", "say", "schedule",
    "scoreboard", "seed", "setblock", "setidletimeout", "setworldspawn", "spawnpoint", "spectate",
    "spreadplayers", "stop", "stopsound", "summon", "tag", "team", "teammsg", "teleport", "tell",
    "tellraw", "tick", "time", "title", "tm", "tp", "transfer", "trigger", "waypoint", "weather",
    "whitelist", "worldborder", "xp",
})

_DANGER_ROOTS = {
    "stop": "서버를 즉시 종료합니다",
    "ban": "플레이어를 서버에서 차단합니다",
    "ban-ip": "IP 주소를 서버에서 차단합니다",
    "kick": "플레이어를 서버에서 추방합니다",
    "pardon": "차단을 해제합니다",
    "whitelist": "서버 화이트리스트를 바꿉니다",
    "op": "운영자(OP) 권한을 부여합니다",
    "deop": "운영자 권한을 회수합니다",
    "save-off": "월드 자동 저장을 끕니다",
    "reload": "서버 설정/데이터팩을 다시 불러옵니다",
    "datapack": "데이터팩을 설치/제거합니다",
}


def _selector_has_filter(selector_args):
    low = (selector_args or "").lower()
    keys = ("type=", "name=", "tag=", "predicate=", "team=", "scores=", "nbt=", "advancements=")
    return any(k in low for k in keys)


def assess_command_risk(command):
    """명령어 위험 경고 목록(빈 목록 = 안전)."""
    warnings = []
    text = (command or "").strip().lstrip("/").strip()
    if not text:
        return warnings
    root = text.split(None, 1)[0].lower()
    if root in _DANGER_ROOTS:
        warnings.append(f"위험 명령: /{root} — {_DANGER_ROOTS[root]}")
    rest = text.split(None, 1)[1] if len(text.split(None, 1)) > 1 else ""
    if root == "kill" and rest:
        target = rest.split()[0]
        if target == "@e" or target.startswith("@e["):
            args = target[2:] if target.startswith("@e[") else ""
            if not args.startswith("[") or not _selector_has_filter(args):
                warnings.append(
                    "위험 명령: 필터 없는 kill @e — 플레이어를 포함한 모든 엔티티를 죽입니다(반드시 type=/name=/tag= 필터를 넣으세요)."
                )
        elif target in ("@a", "@p", "@r") or re.match(r"^[A-Za-z0-9_]{3,16}$", target):
            warnings.append("위험 명령: 플레이어를 직접 죽입니다.")
    if root == "execute" and re.search(r"\brun\s+(stop|ban|ban-ip|op|deop|kick|whitelist)\b", text):
        warnings.append("위험 명령: execute ... run 뒤에 서버를 종료/차단하는 명령이 있습니다.")
    return warnings


def validate_command_text(candidate):
    """명령어 후보 1개 검증. (정규화된 슬래시 없는 명령, 오류 사유 or None)."""
    raw = str(candidate or "")
    if "\x00" in raw or any(ord(ch) < 32 and ch not in "\t" for ch in raw):
        return None, "제어 문자(널바이트/개행) 포함"
    if ";" in raw:
        return None, "명령 구분자(;) 포함 — 한 줄에 여러 명령을 붙이는 인젝션 차단"
    if "`" in raw:
        return None, "백틱(`) 포함 — 명령 치환 인젝션 차단"
    if "$(" in raw or "${" in raw:
        return None, "셸 명령 치환($() / ${}) 차단"
    if "|" in raw:
        return None, "파이프(|) 포함 차단"
    cmd = re.sub(r"\s+", " ", raw.strip())
    if not cmd:
        return None, "빈 명령"
    if len(cmd) > MAX_COMMAND_CHARS:
        return None, f"명령이 너무 깁니다(>{MAX_COMMAND_CHARS}자)"
    body = cmd[1:].strip() if cmd.startswith("/") else cmd
    if not body:
        return None, "빈 명령"
    root = body.split(" ", 1)[0].lower()
    if root not in ALLOWED_ROOTS:
        return None, f"알 수 없는 명령어 루트 '{root}'"
    if '"' in body and body.count('"') % 2 != 0:
        return None, "따옴표 짝이 맞지 않음"
    for open_ch, close_ch in (("[", "]"), ("{", "}")):
        depth = 0
        in_quote = False
        escaped = False
        for ch in body:
            if escaped:
                escaped = False
                continue
            if ch == "\\" and in_quote:
                escaped = True
                continue
            if ch == '"':
                in_quote = not in_quote
                continue
            if in_quote:
                continue
            if ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth < 0:
                    return None, f"괄호 {close_ch} 짝이 맞지 않음"
        if depth != 0:
            return None, f"괄호 {open_ch}{close_ch} 짝이 맞지 않음"
    for tok in body.split():
        if tok.startswith("@") and not re.match(r"^@[apres](?:\[[^\[\]]*\])?$", tok):
            return None, f"선택자 형식 오류: {tok[:40]}"
    return body, None


def extract_commands_from_text(text):
    """복사해 붙여넣은 검색 결과/웹 텍스트에서 Java 명령어 후보를 추출한다.

    반환: {
      "commands": ["/...", ...],          # 안전 검사 통과(위험 경고 포함 가능)
      "details": [{"command", "line", "risk", "warnings"}],
      "blocked": [{"text", "line", "reason"}],
      "warnings": ["...위험 명령 경고 모아보기..."]
    }
    """
    result = {"commands": [], "details": [], "blocked": [], "warnings": []}
    if not isinstance(text, str):
        return result
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")[:MAX_EXTRACT_LINES]
    seen = set()
    # 명령어 시작 위치: 줄 맨 앞(장식 문자 제거 후) 또는 앞이 공백/콜론/따옴표/백틱/세미콜론이 아닌 일반문 뒤
    lead_strip = re.compile(r"^\s*(?:[-*>\u2022]+\s*|\d+[.)]\s*)?")
    for lineno, line in enumerate(lines, 1):
        if len(line) > 4000:
            line = line[:4000]
        stripped = lead_strip.sub("", line).strip()
        if not stripped:
            continue
        candidates = []
        if stripped.startswith("/"):
            candidates.append(stripped)
        else:
            # 줄 중간에 있는 "/명령" 형태 탐색 (앞이 공백/따옴표/콜론/여는 괄호)
            for m in re.finditer(r"(?:^|[\s:>(\"'`])(/[a-z][a-z0-9_-]*(?:\s[^/`\n]*)?)", stripped):
                candidates.append(m.group(1).strip())
            if not candidates:
                # 슬래시 없는 명령(예: "effect give @p speed 30 1") - 루트가 허용 목록이고 인자가 있어야 함
                m = re.match(r"([a-z][a-z0-9_-]+)\s+(\S.*)$", stripped)
                if m and m.group(1) in ALLOWED_ROOTS:
                    candidates.append(stripped)
        for cand in candidates:
            # 줄 끝의 설명 문장은 제거하지 않고 그대로 검증(인젝션 문자 포함 시 차단)
            ok_body, reason = validate_command_text(cand)
            if not ok_body:
                result["blocked"].append({"text": cand[:200], "line": lineno, "reason": reason})
                continue
            command = "/" + ok_body
            if command in seen:
                continue
            seen.add(command)
            warns = assess_command_risk(command)
            result["commands"].append(command)
            result["details"].append({
                "command": command, "line": lineno,
                "risk": "warning" if warns else "ok", "warnings": warns,
            })
            for w in warns:
                if w not in result["warnings"]:
                    result["warnings"].append(w)
    return result


# ---------------------------------------------------------------------------
# 사전 데이터: 상태 효과 / 엔티티 / 아이템
# ---------------------------------------------------------------------------
# (마인크래프트 effect id, [한국어/영어 별칭...])
EFFECTS = [
    ("speed", ["속도", "신속", "스피드", "speed"]),
    ("slowness", ["구속", "느려짐", "슬로우", "감속", "slowness"]),
    ("haste", ["성급함", "급함", "헤이스트", "haste"]),
    ("mining_fatigue", ["채굴 피로", "채굴피로", "굴착 피로", "mining_fatigue"]),
    ("strength", ["힘", "공격력", "스트렝스", "strength"]),
    ("instant_health", ["즉시 회복", "즉시 치유", "즉시 힐", "instant_health"]),
    ("instant_damage", ["즉시 피해", "즉시 데미지", "instant_damage"]),
    ("jump_boost", ["점프 강화", "점프 부스트", "점프력", "jump_boost"]),
    ("nausea", ["멀미", "메스꺼움", "구역질", "nausea"]),
    ("regeneration", ["재생", "체력 회복", "리제네레이션", "regeneration"]),
    ("resistance", ["저항", "내성", "데미지 저항", "resistance"]),
    ("fire_resistance", ["화염 저항", "불 저항", "화저", "fire_resistance"]),
    ("water_breathing", ["물속 호흡", "수중 호흡", "물호흡", "water_breathing"]),
    ("invisibility", ["투명", "투명화", "인비지블", "invisibility"]),
    ("blindness", ["실명", "눈멂", "blindness"]),
    ("night_vision", ["야간 투시", "야시", "나이트 비전", "night_vision"]),
    ("hunger", ["배고픔", "허기", "굶주림", "hunger"]),
    ("weakness", ["약화", "나약함", "weakness"]),
    ("poison", ["중독", "독 효과", "독을", "독이", "독에", "독", "poison"]),
    ("wither", ["위더", "시듦", "wither"]),
    ("health_boost", ["체력 증가", "생명력", "health_boost"]),
    ("absorption", ["흡수", "보호막", "absorption"]),
    ("saturation", ["포화", "배부름", "saturation"]),
    ("glowing", ["발광", "빛남", "글로우", "glowing"]),
    ("levitation", ["공중 부양", "공중부양", "부양", "levitation"]),
    ("luck", ["행운", "luck"]),
    ("unlucky", ["불운", "불행", "unlucky"]),
    ("slow_falling", ["느린 낙하", "천천히 낙하", "slow_falling"]),
    ("conduit_power", ["전도력", "전도", "컨듀잇", "conduit_power"]),
    ("dolphins_grace", ["돌고래의 우아함", "돌고래 우아함", "돌고래", "dolphins_grace"]),
    ("bad_omen", ["흉조", "나쁜 징조", "bad_omen"]),
    ("hero_of_the_village", ["마을의 영웅", "마을 영웅", "hero_of_the_village"]),
    ("darkness", ["어둠", "암흑", "darkness"]),
    ("trial_omen", ["시련 흉조", "trial_omen"]),
    ("raid_omen", ["습격 흉조", "raid_omen"]),
    ("wind_charged", ["바람 충전", "풍력 충전", "wind_charged"]),
    ("weaving", ["직조", "섬유", "weaving"]),
    ("oozing", ["스며듦", "점액", "oozing"]),
    ("infested", ["좀먹음", "감염", "벌레", "infested"]),
]

ENTITIES = [
    ("zombie", ["좀비", "zombie"]),
    ("skeleton", ["스켈레톤", "해골", "skeleton"]),
    ("creeper", ["크리퍼", "creeper"]),
    ("enderman", ["엔더맨", "enderman"]),
    ("slime", ["슬라임", "slime"]),
    ("blaze", ["블레이즈", "blaze"]),
    ("wither_skeleton", ["위더 스켈레톤", "wither_skeleton"]),
    ("wither", ["위더", "wither"]),
    ("ender_dragon", ["엔더 드래곤", "엔더드래곤", "ender_dragon"]),
    ("spider", ["동굴 거미", "거미", "spider"]),
    ("cave_spider", ["동굴 거미", "cave_spider"]),
    ("zombified_piglin", ["좀비 피그맨", "좀비피그맨", "zombified_piglin"]),
    ("piglin", ["피글린", "piglin"]),
    ("piglin_brute", ["피글린 브루트", "piglin_brute"]),
    ("villager", ["마을 주민", "주민", "빌리저", "villager"]),
    ("iron_golem", ["철 골렘", "철골렘", "iron_golem"]),
    ("snow_golem", ["눈 골렘", "눈골렘", "snow_golem"]),
    ("wolf", ["늑대", "강아지", "wolf"]),
    ("cat", ["고양이", "cat"]),
    ("chicken", ["닭", "chicken"]),
    ("cow", ["소", "젖소", "cow"]),
    ("pig", ["돼지", "pig"]),
    ("sheep", ["양", "sheep"]),
    ("horse", ["말", "horse"]),
    ("lightning_bolt", ["번개", "낙뢰", "lightning_bolt", "lightning"]),
    ("item", ["아이템", "item"]),
    ("arrow", ["화살", "arrow"]),
    ("experience_orb", ["경험치 구슬", "experience_orb"]),
    ("tnt", ["tnt", "티엔티"]),
    ("armor_stand", ["갑옷 거치대", "armor_stand"]),
    ("zombie_villager", ["좀비 주민", "zombie_villager"]),
    ("husk", ["허스크", "husk"]),
    ("drowned", ["드라운드", "drowned"]),
    ("phantom", ["팬텀", "phantom"]),
    ("witch", ["마녀", "witch"]),
    ("ghast", ["가스트", "ghast"]),
    ("magma_cube", ["마그마 큐브", "magma_cube"]),
    ("shulker", ["셜커", "shulker"]),
    ("endermite", ["엔더 마이트", "endermite"]),
    ("silverfish", ["실버피시", "silverfish"]),
    ("guardian", ["가디언", "guardian"]),
    ("elder_guardian", ["엘더 가디언", "elder_guardian"]),
    ("llama", ["라마", "llama"]),
    ("fox", ["여우", "fox"]),
    ("panda", ["판다", "panda"]),
    ("bee", ["벌", "꿀벌", "bee"]),
    ("dolphin", ["돌고래", "dolphin"]),
    ("squid", ["오징어", "squid"]),
    ("glow_squid", ["발광 오징어", "glow_squid"]),
    ("axolotl", ["아홀로틀", "axolotl"]),
    ("goat", ["염소", "goat"]),
    ("frog", ["개구리", "frog"]),
    ("allay", ["알레이", "allay"]),
    ("warden", ["워든", "warden"]),
    ("breeze", ["브리즈", "breeze"]),
    ("bogged", ["보그드", "bogged"]),
]

ITEMS = [
    ("diamond_sword", ["다이아몬드 검", "다이아 검", "diamond_sword"]),
    ("diamond_pickaxe", ["다이아몬드 곡괭이", "다이아 곡괭이", "diamond_pickaxe"]),
    ("diamond_axe", ["다이아몬드 도끼", "diamond_axe"]),
    ("diamond_shovel", ["다이아몬드 삽", "diamond_shovel"]),
    ("diamond_hoe", ["다이아몬드 괭이", "diamond_hoe"]),
    ("diamond_helmet", ["다이아몬드 투구", "diamond_helmet"]),
    ("diamond_chestplate", ["다이아몬드 흉갑", "diamond_chestplate"]),
    ("diamond_leggings", ["다이아몬드 레깅스", "diamond_leggings"]),
    ("diamond_boots", ["다이아몬드 부츠", "diamond_boots"]),
    ("netherite_sword", ["네더라이트 검", "netherite_sword"]),
    ("netherite_pickaxe", ["네더라이트 곡괭이", "netherite_pickaxe"]),
    ("netherite_chestplate", ["네더라이트 흉갑", "netherite_chestplate"]),
    ("netherite_ingot", ["네더라이트 주괴", "네더라이트", "netherite_ingot"]),
    ("enchanted_golden_apple", ["마법이 부여된 황금 사과", "인챈트 황금 사과", "enchanted_golden_apple"]),
    ("golden_apple", ["황금 사과", "golden_apple"]),
    ("diamond", ["다이아몬드", "다이아", "diamond", "diamonds"]),
    ("iron_ingot", ["철 주괴", "철괴", "철", "iron_ingot", "iron"]),
    ("gold_ingot", ["금 주괴", "금괴", "금", "gold_ingot"]),
    ("emerald", ["에메랄드", "emerald", "emeralds"]),
    ("redstone_block", ["레드스톤 블록", "redstone_block"]),
    ("redstone", ["레드스톤 가루", "레드스톤", "redstone"]),
    ("cobblestone", ["조약돌", "cobblestone"]),
    ("stone", ["돌", "stone"]),
    ("oak_log", ["참나무 원목", "원목", "oak_log"]),
    ("bow", ["활", "bow"]),
    ("crossbow", ["석궁", "crossbow"]),
    ("arrow", ["화살", "arrow"]),
    ("shield", ["방패", "shield"]),
    ("trident", ["삼지창", "trident"]),
    ("experience_bottle", ["경험치 병", "경험치병", "experience_bottle"]),
    ("ender_pearl", ["엔더 진주", "엔더진주", "ender_pearl"]),
    ("ender_eye", ["엔더의 눈", "엔더 눈", "ender_eye"]),
    ("blaze_rod", ["블레이즈 막대", "blaze_rod"]),
    ("apple", ["사과", "apple"]),
    ("bread", ["빵", "bread"]),
    ("cooked_beef", ["익힌 소고기", "스테이크", "cooked_beef"]),
    ("potato", ["감자", "potato"]),
    ("carrot", ["당근", "carrot"]),
    ("torch", ["횃불", "torch"]),
    ("bed", ["침대", "bed"]),
    ("tnt", ["티엔티", "tnt"]),
    ("potion", ["물약", "potion"]),
    ("milk_bucket", ["우유", "milk_bucket"]),
    ("water_bucket", ["물 양동이", "water_bucket"]),
    ("lava_bucket", ["용암 양동이", "lava_bucket"]),
    ("bucket", ["양동이", "bucket"]),
    ("map", ["지도", "map"]),
    ("compass", ["나침반", "compass"]),
    ("clock", ["시계", "clock"]),
    ("saddle", ["안장", "saddle"]),
    ("name_tag", ["이름표", "name_tag"]),
    ("command_block", ["커맨드 블록", "커맨드블록", "command_block"]),
    ("repeating_command_block", ["반복 커맨드 블록", "반복 커맨드블록", "repeating_command_block"]),
    ("chain_command_block", ["연쇄 커맨드 블록", "연쇄 커맨드블록", "chain_command_block"]),
    ("structure_block", ["구조 블록", "structure_block"]),
    ("barrier", ["배리어", "베리어", "barrier"]),
    ("beacon", ["신호기", "비컨", "beacon"]),
    ("glowstone", ["발광석", "glowstone"]),
    ("glass", ["유리", "glass"]),
    ("white_wool", ["흰 양털", "양털", "white_wool"]),
    ("observer", ["관측기", "observer"]),
    ("piston", ["피스톤", "piston"]),
    ("enchanting_table", ["마법 부여대", "인챈트 테이블", "enchanting_table"]),
    ("anvil", ["모루", "anvil"]),
    ("ladder", ["사다리", "ladder"]),
    ("flint_and_steel", ["부싯돌과 강철", "라이터", "flint_and_steel"]),
    ("fishing_rod", ["낚싯대", "fishing_rod"]),
    ("diamond_block", ["다이아몬드 블록", "diamond_block"]),
    ("iron_block", ["철 블록", "iron_block"]),
    ("gold_block", ["금 블록", "gold_block"]),
    ("emerald_block", ["에메랄드 블록", "emerald_block"]),
    ("netherite_block", ["네더라이트 블록", "netherite_block"]),
    ("elytra", ["겉날개", "엘리트라", "elytra"]),
    ("totem_of_undying", ["불사의 토템", "토템", "totem_of_undying"]),
    ("obsidian", ["흑요석", "obsidian"]),
    ("oak_planks", ["참나무 판자", "나무 판자", "oak_planks"]),
]

ROMAN_MAP = {"i": 1, "ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6, "vii": 7, "viii": 8, "ix": 9, "x": 10}


def _is_ascii(text):
    return all(ord(ch) < 128 for ch in text)


def _alias_in_text(alias, text_lower):
    """별칭이 텍스트에 있는지 판정. 한글 1글자/영문은 단어 경계를 확인한다."""
    a = alias.lower()
    if not a:
        return False
    if _is_ascii(a):
        pattern = r"(?<![a-z0-9_])" + re.escape(a) + r"(?:s|es)?(?![a-z0-9_])"
        return re.search(pattern, text_lower) is not None
    if len(a) == 1:
        return re.search(r"(?<![가-힣])" + re.escape(a) + r"(?![가-힣])", text_lower) is not None
    if len(a) == 2 and a[-1] in "의을이에를로":
        # 두 글자 별칭(예: 속도)은 부분일치 허용
        return a in text_lower
    return a in text_lower


def _find_by_alias(table, text):
    """(id, matched_alias) 반환. 가장 긴 별칭 우선."""
    low = text.lower()
    best = None
    for item_id, aliases in table:
        for alias in aliases:
            if _alias_in_text(alias, low):
                alen = len(alias)
                if best is None or alen > best[2]:
                    best = (item_id, alias, alen)
    return (best[0], best[1]) if best else (None, None)


def _find_effect(text):
    return _find_by_alias(EFFECTS, text)


def _find_entity(text):
    return _find_by_alias(ENTITIES, text)


def _find_item(text):
    return _find_by_alias(ITEMS, text)


# ---------------------------------------------------------------------------
# 대상 선택자 파싱
# ---------------------------------------------------------------------------
class TargetError(ValueError):
    """대상 표기가 올바르지 않음."""


def _parse_target(text, default="@p"):
    """자연어에서 대상 선택자(@a/@p/@r/@e/닉네임)를 판정한다."""
    m = re.search(r"(@[apre](?:\[[^\[\]]*\])?)", text)
    if m:
        sel = m.group(1)
        if "[" in sel:
            inner = sel[sel.index("[") + 1: -1]
            if not re.match(r"^[A-Za-z0-9_=,.!~\-:+ ]*$", inner):
                raise TargetError(f"선택자 인자에 허용되지 않는 문자가 있습니다: {sel[:40]}")
        return sel
    m = re.search(r"\.([^\s,.:]+)", text)
    if m:
        name = m.group(1)
        # 조사(에게/한테/로/을/를/이/가/와/과) 꼬리 제거
        name = re.sub(r"(에게|한테|으로|로|을|를|이|가|와|과|도|만)$", "", name)
        if not re.match(r"^[A-Za-z0-9_]{3,16}$", name):
            raise TargetError(
                f"'.{name}' 대상 표기가 올바르지 않습니다. Minecraft Java 닉네임은 영문·숫자·밑줄(_) 3~16자입니다(예: .Steve)."
            )
        return name
    low = text.lower()
    if re.search(r"모든\s*엔티티|전체\s*엔티티|모든\s*개체|엔티티\s*전부|all\s+entities", low):
        return "@e"
    if re.search(r"모든\s*플레이어|전체\s*플레이어|플레이어\s*전원|전원|모두|다들|all\s+players|everyone", low):
        return "@a"
    if re.search(r"랜덤|무작위|아무나|아무\s*플레이어|random\s+player", low):
        return "@r"
    if re.search(r"나에게|나한테|나를|내게|내\s*위치|본인|제게|제가|저에게|저한테|(?<![가-힣])나(?![가-힣])|\bme\b|\bmy\b", low):
        return "@p"
    return default


# ---------------------------------------------------------------------------
# 숫자/시간 파싱 도우미
# ---------------------------------------------------------------------------
def _parse_level(text):
    """레벨(1 이상) -> amplifier(0부터). 명시 없으면 1."""
    low = text.lower()
    m = re.search(r"(?:레벨|lv\.?|level)\s*(\d+)", low)
    if not m:
        m = re.search(r"(\d+)\s*(?:레벨|단계|lv\.?|level)", low)
    if m:
        try:
            return max(1, int(m.group(1)))
        except ValueError:
            return 1
    m = re.search(r"(?:레벨|lv\.?|level)\s*(i{1,3}|iv|vi{0,3}|ix|x)(?![a-z])", low)
    if m:
        return ROMAN_MAP.get(m.group(1), 1)
    # "2 30초" 처럼 지속시간 앞에 오는 숫자 = 레벨, 로마숫자 단독(대문자 I~V)
    m = re.search(r"(\d+)\s+\d+\s*(?:초|분|시간|sec|seconds?|s\b|min|minutes?|m\b|hour|hours?|h\b)", low)
    if m:
        try:
            return max(1, int(m.group(1)))
        except ValueError:
            return 1
    m = re.search(r"(?<![A-Za-z])(I{1,3}|IV|V)(?![A-Za-z])", text)
    if m:
        return ROMAN_MAP.get(m.group(1).lower(), 1)
    return 1


def _parse_duration_seconds(text, default=30):
    """지속시간(초) 반환. 'infinite' 문자열 또는 None(미지정) 가능."""
    low = text.lower()
    if re.search(r"무한|영구|영원|계속|끝까지|사라질\s*때까지|infinite|forever|permanent", low):
        return "infinite"
    m = re.search(r"(\d+)\s*(시간|초간|초|분간|분|시간간|hours?|hrs?|h\b|minutes?|mins?|min|m\b|seconds?|secs?|sec|s\b)", low)
    if not m:
        return default
    n = int(m.group(1))
    unit = m.group(2)
    if unit.startswith(("시간", "hour", "hr")) or unit == "h":
        return n * 3600
    if unit.startswith(("분", "min")) or unit == "m":
        return n * 60
    return n


def _parse_coords(text):
    """'10 64 20' 또는 '~ ~ ~' 좌표 3개. 없으면 None."""
    m = re.search(r"(?<![\d.\-])(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)(?![\d.])", text)
    if m:
        return f"{m.group(1)} {m.group(2)} {m.group(3)}"
    m = re.search(r"(~(?:\d+)?)\s+(~(?:\d+)?)\s+(~(?:\d+)?)", text)
    if m:
        return f"{m.group(1)} {m.group(2)} {m.group(3)}"
    return None


def _escape_say(text):
    return re.sub(r"[\r\n\t]+", " ", text).strip()


def _extract_quoted(text):
    for pat in (r'"([^"]+)"', r"'([^']+)'", r"\u201c([^\u201d]+)\u201d"):
        m = re.search(pat, text)
        if m:
            return m.group(1).strip()
    return None


# ---------------------------------------------------------------------------
# 규칙 엔진
# ---------------------------------------------------------------------------
def _result_ok(command, rule, explanation, commands=None, warnings=None, note=None):
    cmds = commands if commands else [command]
    return {
        "ok": True,
        "status": "ok",
        "command": command,
        "commands": cmds,
        "rule": rule,
        "explanation": explanation,
        "warnings": warnings or [],
        "note": note,
    }


def _rule_raw_command(text):
    if not text.startswith("/"):
        return None
    ok_body, reason = validate_command_text(text)
    if not ok_body:
        return {"ok": False, "status": "error", "rule": "raw_command",
                "message": f"입력한 명령어가 안전/형식 검사를 통과하지 못했습니다: {reason}"}
    command = "/" + ok_body
    return _result_ok(command, "raw_command", "입력한 명령어를 그대로 검증해 돌려드립니다.",
                      warnings=assess_command_risk(command))


def _rule_command_block(text):
    low = text.lower()
    if not re.search(r"커맨드\s*블록|커맨드블록|command_block|명령\s*블록", low):
        return None
    if re.search(r"반복|repeating", low):
        block = "repeating_command_block"
    elif re.search(r"연쇄|chain", low):
        block = "chain_command_block"
    else:
        block = "command_block"
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "command_block", "message": str(exc)}
    command = f"give {target} {block} 1"
    return _result_ok("/" + command, "command_block",
                      f"{block} 지급 명령입니다. 크리에이티브 모드에서는 E(인벤토리)에서 꺼낼 수도 있습니다.",
                      commands=["/give " + target + " command_block 1",
                                "/give " + target + " repeating_command_block 1",
                                "/give " + target + " chain_command_block 1"],
                      note="반복·연쇄 커맨드 블록은 함께 쓰는 경우가 많아 3종을 같이 안내합니다.")


def _rule_effect(text):
    effect_id, alias = _find_effect(text)
    if not effect_id:
        return None
    low = text.lower()
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "effect", "message": str(exc)}
    clear = re.search(r"제거|지워|없애|풀어|해제|끝내|clear", low)
    if clear and not re.search(r"걸어|부여|적용|give", low):
        command = f"effect clear {target} {effect_id}"
        return _result_ok("/" + command, "effect_clear",
                          f"{effect_id} 효과를 {target} 에서 제거합니다.", warnings=[])
    level = _parse_level(text)
    amplifier = max(0, min(255, level - 1))
    duration = _parse_duration_seconds(text, default=30)
    hide = bool(re.search(r"파티클\s*(숨|없|안\s*보|숨김|off)|파티클\s*없이|조용히|보이지\s*않게|hideparticles|hide particles", low))
    command = f"effect give {target} {effect_id} {duration} {amplifier}"
    if hide:
        command += " true"
    detail = f"{effect_id} 레벨 {level}(로마숫자 기준) → amplifier {amplifier}(0부터 시작), 지속 {duration}"
    if hide:
        detail += ", 파티클 숨김(true)"
    return _result_ok("/" + command, "effect_give", detail)


def _rule_weather(text):
    low = text.lower()
    if not re.search(r"날씨|weather|천둥|뇌우|폭풍우|맑게|맑음|화창|흐리게|(?<![가-힣])비(?![가-힣])|비\s*(?:오게|오|내리|내려|와)", low):
        return None
    if re.search(r"천둥|뇌우|폭풍우|thunder", low):
        kind = "thunder"
    elif re.search(r"맑게|맑음|화창|갬|clear|sunny", low):
        kind = "clear"
    elif re.search(r"(?<![가-힣])비(?![가-힣])|비\s*(?:오게|오|내리|내려|와)|rain", low):
        kind = "rain"
    else:
        return None
    m = re.search(r"(\d+)\s*(초|분|시간|seconds?|sec|s\b|minutes?|min|m\b)", low)
    duration = None
    if m:
        n = int(m.group(1))
        unit = m.group(2)
        if unit.startswith("분") or unit.startswith("min") or unit == "m":
            duration = n * 60
        elif unit.startswith("시간"):
            duration = n * 3600
        else:
            duration = n
    command = f"weather {kind}" + (f" {duration}" if duration else "")
    ko = {"clear": "맑음", "rain": "비", "thunder": "천둥(뇌우)"}[kind]
    return _result_ok("/" + command, "weather", f"날씨를 {ko}으로 바꿉니다.")


def _rule_time(text):
    low = text.lower()
    arrow_time = re.search(
        r"(밤|낮|아침|저녁|정오|자정)\s*(?:→|->|=>|에서)\s*(밤|낮|아침|저녁|정오|자정)", low)
    if not re.search(r"시간|time|정오|한낮|자정|한밤|일출|일몰|해\s*뜨|해\s*지|동틀|낮으로|밤으로|doDaylightCycle", low):
        if not re.search(r"(밤|낮)\s*(으로|에\s*하|만들|바꿔|고정)", low) and not arrow_time:
            return None
    if re.search(r"시간\s*(을\s*)?(멈|정지|멈춰|멈추|고정)|시간\s*안\s*흐르|doDaylightCycle\s*false", low):
        return _result_ok("/gamerule doDaylightCycle false", "time_stop",
                          "낮/밤 순환(시간)을 멈춥니다. 다시 흐르게 하려면 doDaylightCycle true 로 되돌리세요.")
    if re.search(r"시간\s*(을\s*)?(다시\s*)?(흐르|재개|진행|움직)|doDaylightCycle\s*true", low):
        return _result_ok("/gamerule doDaylightCycle true", "time_resume", "낮/밤 순환(시간)을 다시 흐르게 합니다.")
    add = re.search(r"추가|더해|더하|늘려|add", low) and re.search(r"(시간|time)", low)
    if add:
        m = re.search(r"(\d+)\s*(틱|tick|초|분|초간|분간)?", low)
        if not m:
            return None
        n = int(m.group(1))
        unit = m.group(2) or ""
        if unit.startswith("초"):
            n *= 20
        elif unit.startswith("분"):
            n *= 1200
        return _result_ok(f"/time add {n}", "time_add", f"시간을 {n}틱(20틱=1초) 더 진행합니다.")
    if re.search(r"낮으로|낮으로\s*바꿔|낮에\s*(하|만들|바꿔)|대낮|day\b", low) and not re.search(r"오늘|매일|하루", low):
        if re.search(r"낮으로|낮에\s*(하|만들|바꿔)|낮\s*(으로|에\s*하|로\s*바꿔)|\bday\b|아침으로", low):
            return _result_ok("/time set day", "time_set", "시간을 낮(day, 1000틱)으로 설정합니다.")
    # M-4: 축약 화살표 표현 (밤→낮 / 낮→밤 / 밤 -> 낮 / 밤=>낮 / 밤에서 낮)
    if arrow_time and not re.search(r"오늘|매일|하루", low):
        target = arrow_time.group(2)
        time_map = {
            "낮": ("day", "낮(day, 1000틱)"),
            "아침": ("day", "낮(day, 1000틱)"),
            "밤": ("night", "밤(night, 13000틱)"),
            "저녁": ("night", "밤(night, 13000틱)"),
            "정오": ("noon", "정오(noon, 6000틱)"),
            "자정": ("midnight", "자정(midnight, 18000틱)"),
        }
        code, label = time_map[target]
        return _result_ok(f"/time set {code}", "time_set", f"시간을 {label}로 설정합니다.")
    if re.search(r"정오|한낮|noon", low):
        return _result_ok("/time set noon", "time_set", "시간을 정오(noon, 6000틱)로 설정합니다.")
    if re.search(r"자정|한밤|midnight", low):
        return _result_ok("/time set midnight", "time_set", "시간을 자정(midnight, 18000틱)로 설정합니다.")
    if re.search(r"일출|해\s*뜨|동틀|sunrise", low):
        return _result_ok("/time set 0", "time_set", "시간을 일출(0틱)로 설정합니다.")
    if re.search(r"일몰|해\s*지|노을|sunset", low):
        return _result_ok("/time set 12000", "time_set", "시간을 일몰(12000틱)로 설정합니다.")
    if re.search(r"밤으로|밤에\s*(하|만들|바꿔)|밤\s*(으로|에\s*하|로\s*바꿔)|\bnight\b|저녁으로", low):
        return _result_ok("/time set night", "time_set", "시간을 밤(night, 13000틱)으로 설정합니다.")
    num = re.search(r"(?:시간|time)[^\d]{0,10}(\d+)", low)
    if num:
        return _result_ok(f"/time set {int(num.group(1))}", "time_set",
                          f"시간을 {int(num.group(1))}틱으로 설정합니다.")
    return None


def _rule_gamemode(text):
    low = text.lower()
    m = re.search(r"(서바이벌|생존|survival|크리에이티브|창작|창조|creative|모험|어드벤처|adventure|관전|스펙테이터|spectator)", low)
    if not m:
        return None
    if not re.search(r"게임\s*모드|gamemode|모드|바꿔|전환|설정", low):
        return None
    word = m.group(1)
    if word in ("서바이벌", "생존", "survival"):
        mode = "survival"
    elif word in ("크리에이티브", "창작", "창조", "creative"):
        mode = "creative"
    elif word in ("모험", "어드벤처", "adventure"):
        mode = "adventure"
    else:
        mode = "spectator"
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "gamemode", "message": str(exc)}
    return _result_ok(f"/gamemode {mode} {target}", "gamemode", f"게임 모드를 {mode} 로 바꿉니다.")


def _rule_difficulty(text):
    low = text.lower()
    if not re.search(r"난이도|difficulty", low):
        return None
    if re.search(r"평화|peaceful", low):
        level = "peaceful"
    elif re.search(r"쉬움|이지|easy", low):
        level = "easy"
    elif re.search(r"어려움|하드|hard", low):
        level = "hard"
    elif re.search(r"보통|노말|normal", low):
        level = "normal"
    else:
        return None
    return _result_ok(f"/difficulty {level}", "difficulty", f"서버 난이도를 {level} 로 설정합니다.")


def _rule_tp(text):
    low = text.lower()
    if not re.search(r"순간이동|텔레포트|이동시켜|이동시켜\s*줘|\btp\b|데려가|옮겨|보내줘|teleport", low):
        return None
    coords = _parse_coords(text)
    try:
        dest_player = None
        m = re.search(r"\.([^\s,.:]+?)(?:에게로|한테로|에게|한테|로|으로)", text)
        if m:
            name = m.group(1)
            if not re.match(r"^[A-Za-z0-9_]{3,16}$", name):
                raise TargetError(f"'.{name}' 닉네임은 영문·숫자·밑줄 3~16자여야 합니다.")
            dest_player = name
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "tp", "message": str(exc)}
    entity_id, _alias = _find_entity(text)
    target = None
    if entity_id:
        target = f"@e[type={entity_id},limit=1]"
    else:
        try:
            target = _parse_target(text, default="@p")
        except TargetError as exc:
            return {"ok": False, "status": "error", "rule": "tp", "message": str(exc)}
    if coords:
        dest = coords
    elif dest_player:
        dest = dest_player
    elif re.search(r"나에게로|나한테로|내\s*위치로|내게로|나에게|나한테|to\s+me", low):
        dest = "@p"
    elif re.search(r"여기로|현재\s*위치로", low):
        dest = "~ ~ ~"
    else:
        return None
    if target == dest:
        return None
    return _result_ok(f"/tp {target} {dest}", "tp", f"{target} 를 {dest} 로 순간이동시킵니다.")


def _rule_summon(text):
    low = text.lower()
    lightning = re.search(r"번개\s*(쳐|떨어|내려|소환|불러)|낙뢰\s*(쳐|떨어)", low)
    if not lightning and not re.search(r"소환|summon|스폰|불러내|불러와|나타나게", low):
        return None
    entity_id, _alias = _find_entity(text)
    if lightning and not entity_id:
        entity_id = "lightning_bolt"
    if not entity_id:
        return None
    coords = _parse_coords(text)
    if not coords:
        if re.search(r"내\s*위치|여기|현재\s*위치|제자리", low):
            coords = "~ ~ ~"
        elif re.search(r"머리\s*위|바로\s*위|내\s*위로", low):
            coords = "~ ~2 ~"
        else:
            coords = "~ ~ ~"
    count_m = re.search(r"(\d+)\s*(?:마리|개체|개)", low)
    count = int(count_m.group(1)) if count_m else 1
    count = max(1, min(count, 10))
    command = f"summon {entity_id} {coords}"
    commands = ["/" + command] * count
    extra = f" {count}마리는 각각 1줄씩 총 {count}회 실행해야 합니다." if count > 1 else ""
    return _result_ok("/" + command, "summon",
                      f"{entity_id} 를 {coords} 위치에 소환합니다.{extra}", commands=commands)


def _rule_kill(text):
    low = text.lower()
    if not re.search(r"죽여|죽이|죽여줘|\bkill\b|제거|없애", low):
        return None
    radius = None
    m = re.search(r"(?:반경|반지름|거리|범위|radius)?\s*(\d+)\s*(?:칸|블록|블럭|미터|m\b|blocks?)", low)
    if m:
        radius = int(m.group(1))
    else:
        m = re.search(r"(?:반경|반지름|radius)\s*(\d+)", low)
        if m:
            radius = int(m.group(1))
    entity_id, _alias = _find_entity(text)
    one = bool(re.search(r"한\s*마리|하나만|1\s*마리|한\s*개|딱\s*하나", low))
    try:
        target = _parse_target(text, default="")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "kill", "message": str(exc)}
    warning_list = []
    if entity_id:
        args = [f"type={entity_id}"]
        if radius:
            args.append(f"distance=..{radius}")
        if one:
            args.append("limit=1")
        sel = "@e[" + ",".join(args) + "]"
    elif target in ("@a", "@p", "@r") or (target and not target.startswith("@")):
        sel = target
    elif re.search(r"모든\s*엔티티|전체\s*엔티티|모든\s*개체|all\s+entities", low) or target == "@e":
        sel = "@e[distance=..{}]".format(radius) if radius else "@e"
    elif radius:
        sel = f"@e[distance=..{radius}]"
    else:
        return None
    command = f"kill {sel}"
    warnings = assess_command_risk("/" + command)
    if not warnings:
        warnings = warning_list
    explain = f"{sel} 대상을 죽입니다."
    if radius:
        explain += f" (반경 {radius}칸: distance=..{radius})"
    return _result_ok("/" + command, "kill", explain, warnings=warnings)


def _rule_give(text):
    low = text.lower()
    item_id, _alias = _find_item(text)
    trigger = re.search(r"줘|지급|give|받아|꺼내|얻|주라|줄래|줘라|꺼내줘|가져", low)
    if not item_id:
        # minecraft:xxx 직접 입력 지원
        m = re.search(r"minecraft:([a-z0-9_]+)", text)
        if m and trigger:
            item_id = m.group(1)
        else:
            return None
    if not trigger:
        return None
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "give", "message": str(exc)}
    count_m = re.search(r"(\d+)\s*(?:개|개수|ea|개씩)", low)
    if not count_m:
        count_m = re.search(r"(?:x|×)\s*(\d+)", low)
    if not count_m:
        count_m = re.search(r"(?:^|\s)(\d+)\s+(?=\S)", low)
    count = int(count_m.group(1)) if count_m else 1
    count = max(1, min(count, 6400))
    return _result_ok(f"/give {target} {item_id} {count}", "give",
                      f"{target} 에게 {item_id} {count}개를 지급합니다.")


def _rule_title(text):
    low = text.lower()
    if not re.search(r"타이틀|title|액션바|actionbar|부제|subtitle|화면\s*위|화면에\s*(띄|보여|크게)", low):
        return None
    if re.search(r"액션바|actionbar", low):
        mode = "actionbar"
    elif re.search(r"부제|subtitle", low):
        mode = "subtitle"
    else:
        mode = "title"
    msg = _extract_quoted(text)
    if not msg:
        m = re.search(r"[:：]\s*(.+)$", text)
        if m:
            msg = m.group(1).strip()
    if not msg:
        m = re.search(r"(?:타이틀|title|액션바|actionbar|부제|subtitle)\s*(?:로|으로)?\s*(.+)$", text, re.I)
        if m:
            msg = re.sub(r"\s*(띄워줘|띄워|보여줘|보여|표시해줘|표시|출력해줘|출력)\s*$", "", m.group(1)).strip()
            msg = re.sub(r"^(?:를|을|로|으로)\s*", "", msg)
    if not msg:
        return None
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "title", "message": str(exc)}
    component = json.dumps({"text": msg}, ensure_ascii=False)
    return _result_ok(f"/title {target} {mode} {component}", "title",
                      f"{target} 화면에 {mode} 메시지 '{msg}' 를 띄웁니다.")


def _rule_say(text):
    low = text.lower()
    m = re.search(r"\bsay\b|말해|말해줘|외쳐|공지|채팅으로|채팅에|알려줘|방송", low)
    if not m:
        return None
    msg = _extract_quoted(text)
    if not msg:
        m2 = re.search(r"[:：]\s*(.+)$", text)
        if m2:
            msg = m2.group(1).strip()
    if not msg:
        m2 = re.search(r"(.+?)(?:이라고|라고)\s*(?:말해|외쳐|공지|알려)", text)
        if m2:
            msg = re.sub(r"^(?:모두에게|전원에게|모든\s*플레이어에게|\.\S+에게)\s*", "", m2.group(1)).strip()
    if not msg:
        m2 = re.search(r"(?:말해|외쳐|공지|알려줘|방송)\s*:?\s*(.+)$", text)
        if m2:
            msg = m2.group(1).strip()
    if not msg:
        m2 = re.search(r"(?:say)\s+(.+)$", text, re.I)
        if m2:
            msg = m2.group(1).strip()
    msg = _escape_say(msg)
    if not msg:
        return None
    return _result_ok(f"/say {msg}", "say", f"채팅에 '{msg}' 를 출력합니다.")


def _rule_op(text):
    low = text.lower()
    if not re.search(r"(?<![가-힣])(?:op|오피)(?:로|를|에게|한테|가|는|도|권한)?(?![가-힣])|관리자\s*권한|운영자\s*(?:권한|권한을|로)?", low):
        return None
    deop = re.search(r"해제|풀어|빼|취소|없애|deop|아니", low)
    try:
        target = _parse_target(text, default="")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "op", "message": str(exc)}
    if not target:
        m = re.search(r"\b([A-Za-z0-9_]{3,16})\b", re.sub(r"\b(?:op|deop)\b", " ", text, flags=re.I))
        target = m.group(1) if m else "@p"
    if deop:
        command = f"deop {target}"
        return _result_ok("/" + command, "deop", f"{target} 의 운영자 권한을 회수합니다.",
                          warnings=assess_command_risk("/" + command))
    command = f"op {target}"
    return _result_ok("/" + command, "op", f"{target} 에게 운영자(OP) 권한을 줍니다.",
                      warnings=assess_command_risk("/" + command))


def _rule_clear_inventory(text):
    low = text.lower()
    if not re.search(r"(?:인벤토리|인벤|소지품|가방).*(?:비워|비우|지워|제거|초기화)|(?:^|\s)clear(?:\s|$)", low):
        return None
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "clear", "message": str(exc)}
    item_id, _alias = _find_item(text)
    command = f"clear {target}" + (f" {item_id}" if item_id else "")
    return _result_ok("/" + command, "clear", f"{target} 의 인벤토리{'에서 ' + item_id + ' 를' if item_id else '를'} 비웁니다.")


def _rule_xp(text):
    low = text.lower()
    if not re.search(r"경험치|\bxp\b|experience", low):
        return None
    m = re.search(r"(\d+)\s*(?:레벨|level|lv)", low) or re.search(r"(?:레벨|level|lv)\s*(\d+)", low)
    if m:
        amount, unit = int(m.group(1)), "levels"
    else:
        m = re.search(r"(\d+)", low)
        if not m:
            return None
        amount, unit = int(m.group(1)), "points"
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "xp", "message": str(exc)}
    return _result_ok(f"/xp add {target} {amount} {unit}", "xp",
                      f"{target} 에게 경험치 {amount} {'레벨' if unit == 'levels' else '포인트'}를 지급합니다.")


def _rule_gamerule(text):
    low = text.lower()
    if re.search(r"채팅\s*알림\s*(?:끄|끄기|꺼|off|없애|비활성)|커맨드\s*알림\s*(?:끄|끄기|꺼|off|없애|비활성)|명령어\s*알림\s*(?:끄|끄기|꺼|off|없애)|sendCommandFeedback|commandBlockOutput|조용하게|조용히\s*해", low):
        cmd = "gamerule sendCommandFeedback false"
        return _result_ok("/" + cmd, "gamerule",
                          "명령 실행 결과가 채팅에 도배되지 않게 합니다. 커맨드 블록 출력까지 끄려면 /gamerule commandBlockOutput false 도 함께 쓰세요.",
                          commands=["/gamerule sendCommandFeedback false", "/gamerule commandBlockOutput false"],
                          note="인게임 채팅 알림이 시끄러울 때만 쓰세요(서버 콘솔 로그는 그대로 남습니다).")
    if re.search(r"(?:죽어도|사망|죽을\s*때).*(?:아이템|템).*(?:유지|잃지|떨구지|안\s*잃)|keepInventory", low):
        return _result_ok("/gamerule keepInventory true", "gamerule", "죽어도 인벤토리 아이템을 잃지 않게 합니다.")
    if re.search(r"(?:몹|몬스터)\s*스폰.*(?:안|끄|꺼|중지|막)|doMobSpawning", low):
        return _result_ok("/gamerule doMobSpawning false", "gamerule", "자연 몹 스폰을 끕니다.")
    if re.search(r"낙하\s*데미지\s*(?:없|안|끄|꺼)|fallDamage", low):
        return _result_ok("/gamerule fallDamage false", "gamerule", "낙하 피해를 끕니다(1.21.2+).")
    return None


def _rule_spawnpoint(text):
    low = text.lower()
    if not re.search(r"(?:스폰|리스폰).*(?:위치|지점|설정)", low):
        return None
    try:
        target = _parse_target(text, default="@p")
    except TargetError as exc:
        return {"ok": False, "status": "error", "rule": "spawnpoint", "message": str(exc)}
    coords = _parse_coords(text)
    command = f"spawnpoint {target}" + (f" {coords}" if coords else "")
    return _result_ok("/" + command, "spawnpoint", f"{target} 의 스폰 지점을 설정합니다.")


def _rule_setblock(text):
    low = text.lower()
    if not re.search(r"setblock", low):
        return None
    coords = _parse_coords(text)
    block_id, _alias = _find_item(text)
    if not coords or not block_id:
        return None
    return _result_ok(f"/setblock {coords} {block_id}", "setblock", f"{coords} 위치에 {block_id} 블록을 놓습니다.")


RULES = (
    _rule_raw_command,
    _rule_command_block,
    _rule_gamerule,
    _rule_effect,
    _rule_weather,
    _rule_time,
    _rule_gamemode,
    _rule_difficulty,
    _rule_tp,
    _rule_summon,
    _rule_kill,
    _rule_give,
    _rule_title,
    _rule_say,
    _rule_op,
    _rule_clear_inventory,
    _rule_xp,
    _rule_spawnpoint,
    _rule_setblock,
)


def convert_with_rules(text, default_target="@p"):
    """규칙 엔진만으로 변환 시도. 매칭 없으면 None."""
    if not isinstance(text, str):
        return None
    cleaned = _clean_question(text)
    if not cleaned:
        return None
    if len(cleaned) > MAX_INPUT_CHARS:
        cleaned = cleaned[:MAX_INPUT_CHARS]
    for rule in RULES:
        try:
            res = rule(cleaned)
        except (ValueError, TypeError, KeyError, IndexError):
            continue
        if res:
            if res.get("ok"):
                res.setdefault("engine", "rule")
            else:
                res.setdefault("engine", "rule")
            return res
    return None


# ---------------------------------------------------------------------------
# 공개 API: 자연어 -> 명령어
# ---------------------------------------------------------------------------
def convert_natural_language(text, config=None, config_path=None, ai_cfg=None,
                             use_ai=True, open_google=False):
    """자연어 1건을 변환한다.

    반환 dict 주요 키: ok, status(ok/disabled/unrecognized/error), command, commands, engine,
    rule, explanation/message, google_url, ai_used, warnings, input
    """
    cfg = config if isinstance(config, dict) else load_config(config_path)
    raw_input = str(text or "")
    base = {
        "ok": False, "status": "unrecognized", "input": raw_input, "command": None, "commands": [],
        "engine": "none", "rule": None, "message": "", "explanation": "", "google_url": None,
        "ai_used": False, "warnings": [],
    }
    if not _clean_question(raw_input):
        base["status"] = "error"
        base["message"] = "변환할 문장이 비어 있습니다."
        return base
    if not bool(cfg.get("command_assistant_enabled", True)):
        base["status"] = "disabled"
        base["message"] = ("명령어 도우미 기능이 꺼져 있습니다. --enable 로 켜거나 "
                           "메뉴 [4] 기능 ON/OFF 전환에서 켤 수 있습니다.")
        return base
    rule_res = convert_with_rules(raw_input, default_target=cfg.get("default_target", "@p"))
    if rule_res:
        base.update(rule_res)
        base["ok"] = bool(rule_res.get("ok"))
        base["status"] = "ok" if rule_res.get("ok") else "error"
        base["explanation"] = rule_res.get("explanation") or rule_res.get("message") or ""
        if not rule_res.get("ok"):
            base["message"] = rule_res.get("message") or "변환하지 못했습니다."
        return base

    if use_ai and ai_cfg and (ai_cfg.get("url") or "").strip():
        answer, err = call_ai_api(raw_input, ai_cfg)
        if answer is not None:
            command, parse_err = _parse_ai_command(answer)
            if command:
                base.update({
                    "ok": True, "status": "ok", "command": command, "commands": [command],
                    "engine": "ai", "rule": "ai_api", "ai_used": True,
                    "explanation": "AI API가 변환한 명령어입니다. 실행 전에 인게임 동작을 확인하세요.",
                    "warnings": assess_command_risk(command),
                })
                return base
            err = parse_err
        base["ai_error"] = err or "AI 변환 실패"
        base["message"] = "AI API 변환에 실패해 규칙 결과/Google 검색 안내로 넘어갑니다."

    url = build_google_search_url(raw_input)
    base["status"] = "unrecognized"
    base["google_url"] = url
    base["message"] = (
        "규칙 엔진이 이 문장을 인식하지 못했고 AI API도 연결되지 않았거나 실패했습니다. "
        "아래 Google 검색 직링크에서 명령어를 확인한 뒤, 복사한 내용을 --extract(또는 메뉴 [3])에 붙여넣어 주세요."
    )
    if open_google:
        opened, _url, open_err = open_google_search(raw_input)
        base["google_opened"] = opened
        if open_err:
            base["google_open_error"] = open_err
    return base


def format_result_ko(result):
    lines = []
    status = result.get("status")
    if status == "disabled":
        return "[" + result.get("message", "기능이 꺼져 있습니다.") + "]"
    if status == "error":
        return "[오류] " + (result.get("message") or result.get("explanation") or "변환하지 못했습니다.")
    if result.get("ok"):
        engine = {"rule": "규칙 엔진", "ai": "AI API"}.get(result.get("engine"), result.get("engine", ""))
        lines.append(f"[{engine}] {result.get('command')}")
        if result.get("explanation"):
            lines.append("설명: " + result["explanation"])
        extra = [c for c in result.get("commands") or [] if c != result.get("command")]
        if extra:
            lines.append("함께 쓸 수 있는 명령:")
            lines.extend("  " + c for c in extra)
        if result.get("note"):
            lines.append("참고: " + result["note"])
        for w in result.get("warnings") or []:
            lines.append("⚠ " + w)
        return "\n".join(lines)
    lines.append("[인식하지 못한 문장] " + result.get("input", ""))
    if result.get("message"):
        lines.append(result["message"])
    if result.get("google_url"):
        lines.append("Google 검색 직링크: " + result["google_url"])
    if result.get("google_opened"):
        lines.append("(PC 기본 브라우저에서 열었습니다.)")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# 커맨드 블록 지급 명령 안내
# ---------------------------------------------------------------------------
def command_block_help_lines(target="@p"):
    return [
        "커맨드 블록 지급 명령 (Java 1.20.5+ / 1.21.x)",
        f"  /give {target} command_block 1            (일반 커맨드 블록)",
        f"  /give {target} repeating_command_block 1  (반복 커맨드 블록)",
        f"  /give {target} chain_command_block 1      (연쇄 커맨드 블록)",
        "참고: 크리에이티브 모드 인벤토리(E)에서도 꺼낼 수 있고, 서버 콘솔에서는 대상에 플레이어 이름을 넣습니다.",
        "참고: 커맨드 블록을 설치한 뒤 안에 자연어 변환 결과(슬래시 포함)를 붙여넣고 활성화하세요.",
    ]


# ---------------------------------------------------------------------------
# 대화형 메뉴 (bat 파일이 호출)
# ---------------------------------------------------------------------------
def _menu_banner_lines():
    cfg = load_config()
    state = "켜짐" if cfg.get("command_assistant_enabled", True) else "꺼짐"
    ai_url = (cfg.get("api_url") or os.environ.get(ENV_API_URL) or "").strip()
    return [
        "=" * 64,
        f"  마인크래프트 명령어 도우미 v{TOOL_VERSION}  [기능: {state}]  ({MC_TARGET_VERSION})",
        "=" * 64,
        "  [1] 자연어 -> 커맨드 변환",
        "  [2] AI API 연결 설정 (OpenAI/Ollama 호환, 선택)",
        "  [3] Google 검색 직링크 생성 + 결과에서 커맨드 추출",
        "  [4] 기능 ON/OFF 전환",
        "  [5] 커맨드 블록 지급 명령 보기",
        "  [6] 조용한 서버 도움말 (팬 소음 / 콘솔 로그 도배)",
        "  [0] 종료",
        f"  AI API: {'연결됨 ' + mask_secret(cfg.get('api_key') or os.environ.get(ENV_API_KEY, '')) if ai_url else '미연결 (규칙 엔진만 사용)'}",
    ]


def _interactive_convert(cfg, config_path):
    print("자연어로 원하는 명령을 입력하세요(빈 줄이면 취소). 예: 나에게 속도 2 30초 적용해줘")
    try:
        text = input("명령 요청> ").strip()
    except (EOFError, KeyboardInterrupt, OSError):
        return
    if not text:
        return
    ai_cfg = resolve_ai_config(None, cfg)
    result = convert_natural_language(text, config=cfg, ai_cfg=ai_cfg)
    print(format_result_ko(result))


def _interactive_explain():
    print("=" * 64)
    print("  조용한 서버 도움말 (팬 소음 / 콘솔 로그 도배)")
    print("=" * 64)
    print("[1] 본체 팬 소리 - CPU/RAM 풀 로드")
    print("    시야 거리가 높아서 그렇습니다.")
    print("    server.properties 에서 view-distance=6~8, simulation-distance=4~5 로 낮추세요.")
    print("    또는 대시보드의 저전력 Eco 모드로 낮추면 조용해집니다.")
    print()
    print("[2] 콘솔 창에 빨강/노랑 글씨 도배")
    print("    Can't keep up! 또는 Geyser/NetherNet 경고가 계속 올라오는 경우,")
    print("    전체 로그 대신 server/logs/latest.log 의 마지막 30줄만 보내거나 캡처 1장이면 충분합니다.")
    print()
    print("참고: 이 안내는 진단용입니다. 비밀번호·토큰이 로그에 섞여 있으면 가리고 보내세요.")


def _setup_ai(cfg, config_path):
    print("AI API 연결 설정 (OpenAI 호환 / Ollama 호환)")
    print("  현재 주소:", (cfg.get("api_url") or "(없음)"))
    print("  현재 모델:", (cfg.get("model") or "(기본값)"))
    print("  현재 키  :", mask_secret(cfg.get("api_key") or ""))
    print("  예시(로컬 Ollama): http://localhost:11434/v1  · 모델 qwen2.5-coder:7b  · 키 불필요")
    print("  예시(OpenAI 호환): https://api.openai.com/v1  · 모델 gpt-4o-mini  · 키 필요")
    try:
        url = input("API 주소(빈 줄이면 기존 유지, '-' 면 미연결로 설정): ").strip()
        model = input("모델 이름(빈 줄이면 기존 유지): ").strip()
        try:
            key = getpass.getpass("API 키(입력이 보이지 않습니다. 빈 줄이면 기존 유지): ").strip()
        except (EOFError, OSError):
            key = ""
    except (EOFError, KeyboardInterrupt, OSError):
        print("취소했습니다.")
        return
    if url == "-":
        cfg["api_url"] = ""
    elif url:
        problem = check_ai_url(url)
        if problem:
            print("[오류] " + problem)
            return
        cfg["api_url"] = url
    if model:
        cfg["model"] = model
    if key:
        cfg["api_key"] = key
    save_config(cfg, config_path)
    print("저장했습니다. 키는 마스킹 표시만 하며 로그에 남기지 않습니다:", mask_secret(cfg.get("api_key") or ""))


def _toggle_interactive(config_path, enable=None, disable=None):
    cfg = load_config(config_path)
    if enable is not None or disable is not None:
        wanted = bool(enable)
        set_enabled(wanted, cfg, config_path)
        print("명령어 도우미 기능을 " + ("켰습니다(ON)." if wanted else "껐습니다(OFF)."))
        return bool(wanted)
    print("현재 상태:", "켜짐(ON)" if cfg.get("command_assistant_enabled", True) else "꺼짐(OFF)")
    try:
        ans = input("전환 [1] 켜기 [2] 끄기 [0] 취소: ").strip()
    except (EOFError, KeyboardInterrupt, OSError):
        return bool(cfg.get("command_assistant_enabled", True))
    if ans == "1":
        set_enabled(True, cfg, config_path)
        print("명령어 도우미 기능을 켰습니다(ON).")
        return True
    if ans == "2":
        set_enabled(False, cfg, config_path)
        print("명령어 도우미 기능을 껐습니다(OFF).")
        return False
    print("변경하지 않았습니다.")
    return bool(cfg.get("command_assistant_enabled", True))


def _google_menu(cfg, open_browser=False):
    print("Google 검색 직링크 생성 + 결과에서 커맨드 추출")
    try:
        question = input("어떤 명령어가 필요하세요? (예: 특정 좌표에 파티클 띄우기): ").strip()
    except (EOFError, KeyboardInterrupt, OSError):
        return
    if not question:
        return
    rule_res = convert_with_rules(question, default_target=cfg.get("default_target", "@p"))
    if rule_res and rule_res.get("ok"):
        print("[참고] 규칙 엔진으로 이미 변환됩니다: " + rule_res["command"])
    url = build_google_search_url(question)
    print("Google 검색 직링크: " + url)
    try:
        ans = input("PC 브라우저에서 열까요? [y/N]: ").strip().lower()
    except (EOFError, KeyboardInterrupt, OSError):
        ans = ""
    if open_browser or ans in ("y", "yes", "ㅛ"):
        opened, _u, err = open_google_search(question)
        print("브라우저에서 열었습니다." if opened else ("[안내] " + (err or "브라우저를 열지 못했습니다.")))
    print("검색 결과에서 명령어가 포함된 부분을 복사해 붙여넣으세요. 끝나면 빈 줄(또는 END)을 입력합니다.")
    buf = []
    while True:
        try:
            line = input("> ")
        except (EOFError, KeyboardInterrupt, OSError):
            break
        if line.strip() == "" or line.strip().upper() == "END":
            break
        buf.append(line)
    text = "\n".join(buf)
    res = extract_commands_from_text(text)
    _print_extract_result(res)


def _print_extract_result(res):
    if not res["commands"]:
        print("[추출 결과] 안전 검사를 통과한 명령어가 없습니다.")
    else:
        print(f"[추출 결과] 명령어 {len(res['commands'])}개:")
        for d in res["details"]:
            mark = " ⚠" if d["risk"] == "warning" else ""
            print(f"  {d['command']}{mark}")
            for w in d["warnings"]:
                print("     - " + w)
    for b in res["blocked"]:
        print(f"  [차단] {b['line']}행: {b['reason']} — {b['text'][:80]}")
    if res["warnings"]:
        print("[위험 명령 경고]")
        for w in res["warnings"]:
            print("  ⚠ " + w)


def _interactive_menu(cfg, config_path):
    while True:
        print("\n".join(_menu_banner_lines()))
        try:
            choice = input("선택 [0-6]: ").strip()
        except (EOFError, KeyboardInterrupt, OSError):
            break
        if choice == "1":
            _interactive_convert(cfg, config_path)
        elif choice == "2":
            _setup_ai(cfg, config_path)
            cfg = load_config(config_path)
        elif choice == "3":
            _google_menu(cfg)
        elif choice == "4":
            _toggle_interactive(config_path)
            cfg = load_config(config_path)
        elif choice == "5":
            print("\n".join(command_block_help_lines(cfg.get("default_target", "@p"))))
        elif choice == "6":
            _interactive_explain()
        elif choice == "0":
            break
        else:
            print("0~6 사이 번호를 입력하세요.")


def _status_lines(cfg):
    ai_cfg = resolve_ai_config(None, cfg)
    return [
        f"기능 상태: {'켜짐(ON)' if cfg.get('command_assistant_enabled', True) else '꺼짐(OFF)'}",
        f"기본 대상: {cfg.get('default_target', '@p')}",
        f"AI API   : {'연결됨 ' + ai_cfg['url'] + ' / 모델 ' + ai_cfg['model'] + ' / 키 ' + mask_secret(ai_cfg['key']) if ai_cfg else '미연결'}",
    ]


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def _build_parser():
    parser = argparse.ArgumentParser(
        description="마인크래프트 Java 명령어 자연어 변환기 (규칙 엔진 + 선택형 AI API + Google 검색 폴백)"
    )
    parser.add_argument("query", nargs="*", help="자연어 요청 (예: \"나에게 속도 2 30초 적용해줘\")")
    parser.add_argument("--config", default=None, help="설정 JSON 경로 (기본: command_assistant_config.json)")
    parser.add_argument("--enable", action="store_true", help="기능을 켜고 설정에 저장")
    parser.add_argument("--disable", action="store_true", help="기능을 끄고 설정에 저장")
    parser.add_argument("--status", action="store_true", help="현재 설정 상태 보기")
    parser.add_argument("--api-url", default=None, help="선택: OpenAI/Ollama 호환 API 베이스 URL")
    parser.add_argument("--api-key", default=None, help="선택: AI API 키 (출력하지 않음)")
    parser.add_argument("--model", default=None, help="선택: AI 모델 이름")
    parser.add_argument("--no-ai", action="store_true", help="AI API를 쓰지 않고 규칙 엔진만 사용")
    parser.add_argument("--open-google", action="store_true", help="미인식 시 PC 브라우저에서 Google 검색 열기")
    parser.add_argument("--google", default=None, help="Google 검색 직링크만 생성")
    parser.add_argument("--extract", default=None, help="텍스트 파일(또는 '-' 표준입력)에서 명령어 후보 추출")
    parser.add_argument("--command-block", action="store_true", help="커맨드 블록 지급 명령 보기")
    parser.add_argument("--json", action="store_true", help="결과를 JSON으로 출력")
    parser.add_argument("--menu-banner", action="store_true", help="대화형 메뉴 화면 출력(한국어)")
    parser.add_argument("--menu", action="store_true", help="파이썬 대화형 메뉴 실행")
    parser.add_argument("--interactive", action="store_true", help="자연어 한 줄 입력 받아 변환")
    parser.add_argument("--setup-ai", action="store_true", help="AI API 연결 설정 대화형 마법사")
    parser.add_argument("--toggle", action="store_true", help="ON/OFF 대화형 전환")
    parser.add_argument("--google-menu", action="store_true", help="Google 링크 + 결과 추출 대화형 메뉴")
    parser.add_argument("--quiet-help", action="store_true", help="조용한 서버 도움말(팬 소음/로그 도배) 보기")
    return parser


def main(argv=None):
    parser = _build_parser()
    args = parser.parse_args(argv)
    config_path = args.config
    warnings = []
    cfg = load_config(config_path, warnings=warnings)
    for w in warnings:
        print("[경고] " + w, file=sys.stderr)

    if args.enable and args.disable:
        print("[오류] --enable 과 --disable 을 동시에 쓸 수 없습니다.", file=sys.stderr)
        return 2
    if args.enable:
        cfg = set_enabled(True, cfg, config_path)
        print("명령어 도우미 기능을 켰습니다(ON).")
    if args.disable:
        cfg = set_enabled(False, cfg, config_path)
        print("명령어 도우미 기능을 껐습니다(OFF).")

    if args.menu_banner:
        print("\n".join(_menu_banner_lines()))
        return 0
    if args.menu:
        _interactive_menu(cfg, config_path)
        return 0
    if args.status:
        print("\n".join(_status_lines(cfg)))
        return 0
    if args.command_block:
        print("\n".join(command_block_help_lines(cfg.get("default_target", "@p"))))
        return 0
    if args.quiet_help:
        _interactive_explain()
        return 0
    if args.setup_ai:
        _setup_ai(cfg, config_path)
        return 0
    if args.toggle:
        _toggle_interactive(config_path, enable=True if args.enable else None, disable=True if args.disable else None)
        return 0
    if args.google is not None:
        url = build_google_search_url(args.google)
        if args.open_google:
            opened, _u, err = open_google_search(args.google)
            if err:
                print("[안내] " + err)
            elif opened:
                print("PC 기본 브라우저에서 열었습니다.")
        print(url)
        return 0
    if args.google_menu:
        _google_menu(cfg, open_browser=args.open_google)
        return 0
    if args.extract is not None:
        try:
            if args.extract == "-":
                text = sys.stdin.read()
            else:
                with open(args.extract, "r", encoding="utf-8", errors="replace") as f:
                    text = f.read()
        except OSError as exc:
            print(f"[오류] 텍스트를 읽지 못했습니다: {type(exc).__name__}: {exc}", file=sys.stderr)
            return 1
        res = extract_commands_from_text(text)
        if args.json:
            print(json.dumps(res, ensure_ascii=False, indent=2))
        else:
            _print_extract_result(res)
        return 0
    if args.interactive:
        _interactive_convert(cfg, config_path)
        return 0

    query = " ".join(args.query).strip()
    if not query:
        # L-9: --enable/--disable 단독 실행은 토글 결과만 보여 주고 도움말을 붙이지 않는다
        if args.enable or args.disable:
            return 0
        parser.print_help()
        return 0
    ai_cfg = None if args.no_ai else resolve_ai_config(
        {"api_url": args.api_url, "api_key": args.api_key, "model": args.model}, cfg)
    result = convert_natural_language(query, config=cfg, ai_cfg=ai_cfg, use_ai=not args.no_ai,
                                      open_google=args.open_google)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(format_result_ko(result))
    if result.get("status") == "disabled":
        return 3
    if result.get("ok"):
        return 0
    if result.get("status") == "error":
        return 1
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\n취소했습니다.")
        sys.exit(130)
