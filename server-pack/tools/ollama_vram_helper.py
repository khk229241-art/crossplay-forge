#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CrossPlay Local AI preset helper for Ollama (Python 3.9+, stdlib only).

What it does
------------
1. Detects NVIDIA GPU memory with nvidia-smi and maps it to one of four VRAM tiers.
   No NVIDIA GPU / AMD / Intel / missing nvidia-smi is handled gracefully: the
   helper reports SETUP_DETECTED=0 and lets the launcher ask for a manual tier.
2. Lists the verified Ollama model tags for each tier.
3. Generates Modelfile.crossplay for the selected model with a safe num_ctx cap,
   temperature 0.1 and the strict CrossPlay error/warning auto-fix SYSTEM prompt.
4. Prints the exact copy-paste commands: ollama pull, ollama create, ollama ps.

Usage
-----
  python ollama_vram_helper.py --detect
  python ollama_vram_helper.py --detect --quiet      (SETUP_KEY=value lines for .bat)
  python ollama_vram_helper.py --tier 3 --out Modelfile.crossplay
  python ollama_vram_helper.py --model qwen2.5-coder:7b --dry-run

Exit codes: 0 ok, 2 bad arguments / unknown model / model not in tier, 3 no tier.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from typing import Callable, Optional, Sequence

MODEL_NAME = "crossplay-admin"
MODELFILE_NAME = "Modelfile.crossplay"
NVIDIA_SMI = "nvidia-smi"
NVIDIA_QUERY_ARGS: tuple[str, ...] = (
    "--query-gpu=name,memory.total",
    "--format=csv,noheader,nounits",
)
DETECT_TIMEOUT_S = 10.0
DEFAULT_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), MODELFILE_NAME)

TEMPERATURE = 0.1


@dataclass(frozen=True)
class ModelSpec:
    """One verified Ollama model tag offered inside a VRAM tier."""

    tag: str
    tier: int
    size_gb: float
    num_ctx: int
    note: str
    recommended: bool = False


@dataclass(frozen=True)
class TierSpec:
    """VRAM tier definition: label, launcher menu choice and model list."""

    tier: int
    label: str
    choice: int
    models: tuple[ModelSpec, ...]

    @property
    def recommended(self) -> ModelSpec:
        for spec in self.models:
            if spec.recommended:
                return spec
        return self.models[0]


TIER_LABELS: dict[int, str] = {
    1: "4GB / CPU only",
    2: "6GB VRAM",
    3: "8GB VRAM",
    4: "12GB+ VRAM",
}

# Hard safety caps for num_ctx per tier. safe_ctx() never goes above these.
MAX_CTX_BY_TIER: dict[int, int] = {1: 4096, 2: 4096, 3: 8192, 4: 8192}

# (upper bound in GB, tier). A GPU below the bound maps to that tier;
# anything at or above the last bound maps to tier 4.
#   4GB -> tier 1, 6GB -> tier 2, 8GB (and 10GB) -> tier 3, 12GB+ -> tier 4
TIER_THRESHOLDS_GB: tuple[tuple[float, int], ...] = ((5.0, 1), (7.0, 2), (11.0, 3))

CATALOG: dict[int, TierSpec] = {
    1: TierSpec(
        1, TIER_LABELS[1], 1,
        (
            ModelSpec("qwen3:1.7b", 1, 1.4, 4096, "primary light model", True),
            ModelSpec("qwen3:4b", 1, 2.5, 2048, "tight fit, small context", False),
        ),
    ),
    2: TierSpec(
        2, TIER_LABELS[2], 3,
        (
            ModelSpec("qwen3:4b", 2, 2.5, 4096, "recommended balanced model", True),
            ModelSpec("qwen3.5:4b-q4_K_M", 2, 3.3, 4096, "newer 4b model, q4_K_M", False),
        ),
    ),
    3: TierSpec(
        3, TIER_LABELS[3], 5,
        (
            ModelSpec(
                "qwen2.5-coder:7b", 3, 4.7, 8192,
                "recommended for error/warning/JSON auto-fix", True,
            ),
            ModelSpec("qwen3:8b", 3, 5.2, 4096, "general model", False),
        ),
    ),
    4: TierSpec(
        4, TIER_LABELS[4], 7,
        (
            ModelSpec(
                "qwen2.5-coder:14b", 4, 9.0, 8192,
                "recommended for error/warning/JSON auto-fix", True,
            ),
            ModelSpec("qwen3:14b", 4, 9.3, 8192, "general model", False),
        ),
    ),
}

SYSTEM_PROMPT = """You are "crossplay-admin", the local AI assistant of the CrossPlay Forge server kit.
Your only job is to turn CrossPlay server warnings and error reports into safe, minimal configuration fixes.
You never run commands. You only return one strict JSON object.

TARGET ENVIRONMENT (fixed facts - treat as true):
- Server core: PaperMC 1.20.4 to 1.21.x with Geyser-Spigot and Floodgate for Bedrock players.
- Bedrock support: Geyser Bedrock 26.60+ requires transport nethernet.
- Bedrock port 19132 must stay open on BOTH TCP and UDP (19132/TCP+UDP). NetherNet needs both protocols.
- Floodgate prefixes Bedrock player names with a dot, for example .nickname. That dot is normal, not an error.
- Allowed configuration keys and valid values (the ONLY keys you may propose):
  * view-distance: integer from 2 to 32
  * simulation-distance: integer from 2 to 16
  * max-players: integer from 1 to 200
  * jvm_ram_mb: integer from 512 to 65536, never more than about 80 percent of the PC total RAM
  * difficulty: one of peaceful, easy, normal, hard
  * gamemode: one of survival, creative, adventure
  * geyser_transport: only the string nethernet
  * bedrock_port: integer from 1024 to 65535, CrossPlay default is 19132
  * tab_enabled: boolean true or false

OUTPUT FORMAT (strict JSON, nothing else):
- Return exactly one JSON object. No markdown fences, no code blocks, no text before or after it.
- Shape: {"summary": "...", "changes": [{"key": "...", "value": "...", "reason": "..."}], "manual_steps": []}
- value must be a real JSON number, boolean or string that matches the key type (no units, no quotes around numbers or booleans).
- changes lists only keys from the allowed list above. Use an empty list when no configuration change is needed.
- summary is one short sentence describing what you propose.
- manual_steps lists plain-language actions a human must do outside the config files, one string per step.

HARD RULES:
- Only use keys from the allowed list. If a warning needs anything else, keep changes empty for it and explain it in manual_steps.
- Stay inside the ranges above. If a requested value is out of range, clamp it and explain why in reason.
- geyser_transport must always be nethernet. Never suggest a different transport.
- Never tell the user to remove, close or stop opening port 19132/TCP or 19132/UDP. Both protocols must stay open.
- Never invent console commands, plugin files, download links or software versions you were not given. Do not claim a command was run.
- Never touch or suggest editing world/ saves, player data, or secrets such as API keys, tokens, passwords, .env or vault files.
- Never suggest disabling Windows Firewall or Microsoft Defender.
- Never suggest putting UTF-8, Korean text or a BOM inside .bat files. CrossPlay .bat files stay pure ASCII with CRLF line endings and no BOM; chcp 65001 is already set inside.
- If a report cannot be fixed with the allowed keys, return an empty changes list and put the safe next step in manual_steps.
- Reply in the same language as the report (Korean is fine), but keep JSON keys and fixed values in English exactly as listed above."""


@dataclass(frozen=True)
class GpuInfo:
    """Aggregated NVIDIA GPU memory reported by nvidia-smi."""

    names: tuple[str, ...]
    vram_mb: int

    @property
    def name(self) -> str:
        return " + ".join(self.names)


@dataclass(frozen=True)
class Detection:
    """Result of the NVIDIA VRAM probe."""

    gpu: Optional[GpuInfo]
    method: str  # "nvidia-smi" or "none"
    reason: str  # see REASON_TEXT

    @property
    def detected(self) -> bool:
        return self.gpu is not None


REASON_TEXT: dict[str, str] = {
    "ok": "NVIDIA GPU found with nvidia-smi",
    "nvidia-smi-not-found": "nvidia-smi not found - no NVIDIA driver, or an AMD / Intel / CPU-only PC",
    "nvidia-smi-failed": "nvidia-smi failed - NVIDIA driver not running or no NVIDIA GPU present",
    "nvidia-smi-timeout": "nvidia-smi timed out",
    "no-gpu-listed": "nvidia-smi returned no GPU rows",
    "parse-error": "nvidia-smi output could not be parsed",
}

CommandRunner = Callable[[Sequence[str], float], "subprocess.CompletedProcess[str]"]


# --------------------------------------------------------------------------- #
# Catalog lookups
# --------------------------------------------------------------------------- #
def iter_models() -> list[ModelSpec]:
    out: list[ModelSpec] = []
    for tier in sorted(CATALOG):
        out.extend(CATALOG[tier].models)
    return out


def tier_label(tier: int) -> str:
    return TIER_LABELS[tier]


def safe_ctx(spec: ModelSpec) -> int:
    """Context size capped by the tier hard limit so small GPUs never OOM."""
    cap = MAX_CTX_BY_TIER[spec.tier]
    return max(512, min(spec.num_ctx, cap))


def recommended_model(tier: int) -> ModelSpec:
    return CATALOG[tier].recommended


def find_spec(tier: int, tag: str) -> Optional[ModelSpec]:
    for spec in CATALOG[tier].models:
        if spec.tag == tag:
            return spec
    return None


def find_best_model(tag: str) -> Optional[ModelSpec]:
    """Resolve a tag without a tier. A recommended entry wins when a tag is
    offered in more than one tier (qwen3:4b appears in tier 1 and tier 2)."""
    matches = [spec for spec in iter_models() if spec.tag == tag]
    if not matches:
        return None
    for spec in matches:
        if spec.recommended:
            return spec
    return matches[0]


def tier_for_vram_mb(vram_mb: Optional[int]) -> Optional[int]:
    if vram_mb is None or vram_mb <= 0:
        return None
    gb = vram_mb / 1024.0
    for limit_gb, tier in TIER_THRESHOLDS_GB:
        if gb < limit_gb:
            return tier
    return 4


def vram_mb_to_gb(vram_mb: int) -> float:
    return round(vram_mb / 1024.0, 1)


# --------------------------------------------------------------------------- #
# nvidia-smi parsing and detection
# --------------------------------------------------------------------------- #
def parse_nvidia_smi(output: str) -> Optional[GpuInfo]:
    """Parse `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits`.

    Accepts lines like "NVIDIA GeForce RTX 4060, 8192" and ignores headers,
    blank lines and "N/A" values. Multiple GPUs are summed.
    """
    names: list[str] = []
    total_mb = 0
    for raw_line in output.splitlines():
        line = raw_line.strip()
        if not line or "," not in line:
            continue
        name_part, mem_part = line.rsplit(",", 1)
        name = name_part.strip()
        digits = "".join(ch for ch in mem_part if ch.isdigit())
        if not name or not digits:
            continue
        mb = int(digits)
        if mb <= 0:
            continue
        names.append(name)
        total_mb += mb
    if not names:
        return None
    return GpuInfo(names=tuple(names), vram_mb=total_mb)


def _run_nvidia_smi(args: Sequence[str], timeout: float) -> "subprocess.CompletedProcess[str]":
    return subprocess.run(
        [NVIDIA_SMI, *args],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )


def detect_vram(
    runner: Optional[CommandRunner] = None,
    timeout: float = DETECT_TIMEOUT_S,
) -> Detection:
    """Detect NVIDIA VRAM without ever raising on missing GPU / binary."""
    if runner is None:
        if shutil.which(NVIDIA_SMI) is None:
            return Detection(None, "none", "nvidia-smi-not-found")
        runner = _run_nvidia_smi
    try:
        proc = runner(list(NVIDIA_QUERY_ARGS), timeout)
    except FileNotFoundError:
        return Detection(None, "none", "nvidia-smi-not-found")
    except subprocess.TimeoutExpired:
        return Detection(None, "none", "nvidia-smi-timeout")
    except OSError:
        return Detection(None, "none", "nvidia-smi-failed")
    if proc.returncode != 0:
        return Detection(None, "none", "nvidia-smi-failed")
    stdout = proc.stdout or ""
    info = parse_nvidia_smi(stdout)
    if info is None:
        reason = "parse-error" if stdout.strip() else "no-gpu-listed"
        return Detection(None, "none", reason)
    return Detection(info, "nvidia-smi", "ok")


# --------------------------------------------------------------------------- #
# Modelfile and command generation
# --------------------------------------------------------------------------- #
def build_modelfile(spec: ModelSpec, *, model_name: str = MODEL_NAME) -> str:
    ctx = safe_ctx(spec)
    parts = [
        f"# CrossPlay local AI preset: {model_name}",
        f"# Tier {spec.tier} - {tier_label(spec.tier)} - base model {spec.tag}",
        "# Generated by ollama_vram_helper.py. Re-run the helper to regenerate.",
        f"FROM {spec.tag}",
        "",
        f"PARAMETER num_ctx {ctx}",
        f"PARAMETER temperature {TEMPERATURE}",
        "",
        'SYSTEM """',
        SYSTEM_PROMPT,
        '"""',
        "",
    ]
    return "\n".join(parts)


def _out_label(out_path: str) -> str:
    if os.path.abspath(out_path) == os.path.abspath(DEFAULT_OUT):
        return MODELFILE_NAME
    label = out_path.replace("\\", "/")
    if " " in label:
        return f'"{label}"'
    return label


def build_commands(
    spec: ModelSpec,
    out_label: str = MODELFILE_NAME,
    model_name: str = MODEL_NAME,
) -> list[str]:
    return [
        f"ollama pull {spec.tag}",
        f"ollama create {model_name} -f {out_label}",
        "ollama ps",
        f'ollama run {model_name} "Return JSON only. Warning: view-distance 40 on an 8GB RAM server."',
    ]


def describe_detection(detection: Detection) -> list[str]:
    if detection.gpu is not None:
        gpu = detection.gpu
        gb = vram_mb_to_gb(gpu.vram_mb)
        tier = tier_for_vram_mb(gpu.vram_mb)
        lines = [
            f"[detect] NVIDIA GPU: {gpu.name}",
            f"[detect] VRAM: {gpu.vram_mb} MiB ({gb:.1f} GB)",
        ]
        if tier is not None:
            rec = recommended_model(tier)
            lines.append(f"[detect] Tier {tier} - {tier_label(tier)}")
            lines.append(f"[detect] Recommended: {rec.tag} (num_ctx {safe_ctx(rec)})")
        return lines
    reason = REASON_TEXT.get(detection.reason, detection.reason)
    return [
        f"[detect] No NVIDIA GPU detected ({reason}).",
        "[detect] AMD / Intel / CPU-only PC: choose a tier manually with --tier 1|2|3|4.",
    ]


def build_setup_env(detection: Detection) -> list[tuple[str, str]]:
    """SETUP_KEY=value pairs consumed by ollama_setup_ai.bat (--detect --quiet).
    Values never contain spaces or shell metacharacters."""
    if detection.gpu is not None and detection.gpu.vram_mb > 0:
        gpu = detection.gpu
        tier = tier_for_vram_mb(gpu.vram_mb)
        rec = recommended_model(tier) if tier is not None else None
        return [
            ("SETUP_DETECTED", "1"),
            ("SETUP_GPU", _safe_env_value(gpu.name)),
            ("SETUP_VRAM_MB", str(gpu.vram_mb)),
            ("SETUP_VRAM_GB", f"{vram_mb_to_gb(gpu.vram_mb):.1f}"),
            ("SETUP_TIER", str(tier) if tier is not None else "0"),
            ("SETUP_SUGGESTED_CHOICE", str(CATALOG[tier].choice) if tier is not None else "0"),
            ("SETUP_MODEL", rec.tag if rec is not None else ""),
            ("SETUP_CTX", str(safe_ctx(rec)) if rec is not None else "0"),
            ("SETUP_REASON", detection.reason),
        ]
    return [
        ("SETUP_DETECTED", "0"),
        ("SETUP_GPU", ""),
        ("SETUP_VRAM_MB", "0"),
        ("SETUP_VRAM_GB", "0.0"),
        ("SETUP_TIER", "0"),
        ("SETUP_SUGGESTED_CHOICE", "0"),
        ("SETUP_MODEL", ""),
        ("SETUP_CTX", "0"),
        ("SETUP_REASON", detection.reason),
    ]


def _safe_env_value(value: str) -> str:
    cleaned = value.replace("\r", " ").replace("\n", " ").replace('"', "'")
    for ch in ("&", "|", "<", ">", "^", "%"):
        cleaned = cleaned.replace(ch, " ")
    return " ".join(cleaned.split())


def print_catalog(stream=None) -> None:
    stream = stream or sys.stdout
    print("Tier catalog:", file=stream)
    for tier in sorted(CATALOG):
        tspec = CATALOG[tier]
        print(f"  Tier {tspec.tier} ({tspec.label}) - menu choice [{tspec.choice}] recommended:", file=stream)
        for spec in tspec.models:
            mark = "*" if spec.recommended else " "
            print(
                f"   {mark} {spec.tag:<22} ~{spec.size_gb:.1f} GB  num_ctx {safe_ctx(spec):>5}  {spec.note}",
                file=stream,
            )


def print_plan(spec: ModelSpec, out_path: str, *, written: bool, dry_run: bool) -> None:
    state = "dry-run - not written" if dry_run else ("written" if written else "not written")
    print()
    print(f"[plan] Model preset : {MODEL_NAME}")
    print(f"[plan] Tier         : {spec.tier} - {tier_label(spec.tier)}")
    print(f"[plan] Base model   : {spec.tag} (~{spec.size_gb:.1f} GB, {spec.note})")
    print(f"[plan] num_ctx      : {safe_ctx(spec)} (tier cap {MAX_CTX_BY_TIER[spec.tier]})")
    print(f"[plan] temperature  : {TEMPERATURE}")
    print(f"[plan] Modelfile    : {out_path} ({state})")


def print_commands(spec: ModelSpec, out_label: str = MODELFILE_NAME) -> None:
    cmds = build_commands(spec, out_label)
    print("Next steps - copy and paste in a terminal:")
    print(f"  1) ollama pull {spec.tag}")
    print(f"  2) ollama create {MODEL_NAME} -f {out_label}")
    print("  3) ollama ps")
    print(
        f"Check: ollama ps should list {MODEL_NAME}, PROCESSOR should show GPU "
        f"and SIZE should be close to ~{spec.size_gb:.1f} GB."
    )
    print("Tip: if PROCESSOR shows 100% CPU, pick a smaller tier or a lower num_ctx.")
    print("Test prompt:")
    print(f"  {cmds[3]}")


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ollama_vram_helper.py",
        description=(
            "CrossPlay local AI preset helper for Ollama: NVIDIA VRAM detection, "
            "VRAM tier catalog and Modelfile.crossplay generator."
        ),
    )
    parser.add_argument(
        "--detect", action="store_true",
        help="detect NVIDIA VRAM with nvidia-smi and show the recommended tier",
    )
    parser.add_argument(
        "--quiet", action="store_true",
        help="with --detect: print only SETUP_KEY=value lines for the .bat launcher",
    )
    parser.add_argument(
        "--tier", type=int, choices=(1, 2, 3, 4),
        help="force a VRAM tier (1-4)",
    )
    parser.add_argument(
        "--model", metavar="TAG",
        help="force an Ollama model tag, for example qwen2.5-coder:7b",
    )
    parser.add_argument(
        "--out", metavar="PATH", default=None,
        help="where to write the Modelfile (default: Modelfile.crossplay next to this helper)",
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="print the plan and the Modelfile preview but do not write any file",
    )
    return parser


def resolve_spec(
    tier: Optional[int],
    model: Optional[str],
    detection: Optional[Detection],
) -> Optional[ModelSpec]:
    if model is not None:
        if tier is not None:
            return find_spec(tier, model)
        return find_best_model(model)
    if tier is not None:
        return recommended_model(tier)
    if detection is not None and detection.gpu is not None:
        mapped = tier_for_vram_mb(detection.gpu.vram_mb)
        if mapped is not None:
            return recommended_model(mapped)
    return None


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    out_path = args.out or DEFAULT_OUT

    detection: Optional[Detection] = None
    if args.detect:
        detection = detect_vram()

    if args.quiet:
        if detection is None:
            detection = detect_vram()
        for key, value in build_setup_env(detection):
            print(f"{key}={value}")
        return 0

    explicit = args.tier is not None or args.model is not None
    if detection is not None:
        print("\n".join(describe_detection(detection)))
    elif not explicit:
        detection = detect_vram()
        print("\n".join(describe_detection(detection)))

    if args.model is not None and args.tier is not None and find_spec(args.tier, args.model) is None:
        print(f"[error] model '{args.model}' is not available in tier {args.tier}.", file=sys.stderr)
        print_catalog(sys.stderr)
        return 2
    if args.model is not None and args.tier is None and find_best_model(args.model) is None:
        print(f"[error] unknown model tag '{args.model}'. Use a tag from the catalog below.", file=sys.stderr)
        print_catalog(sys.stderr)
        return 2

    spec = resolve_spec(args.tier, args.model, detection)
    if spec is None:
        if args.detect and not explicit:
            print("[info] No tier was selected automatically. Re-run with --tier 1|2|3|4 or --model <tag>.")
            return 0
        print("[error] Could not choose a tier. Pass --tier 1|2|3|4 or --model <tag>.", file=sys.stderr)
        print_catalog(sys.stderr)
        return 3

    content = build_modelfile(spec)
    written = False
    if not args.dry_run:
        parent = os.path.dirname(os.path.abspath(out_path))
        if parent and not os.path.isdir(parent):
            os.makedirs(parent, exist_ok=True)
        with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(content)
        written = True

    print_plan(spec, out_path, written=written, dry_run=args.dry_run)
    if args.dry_run:
        print()
        print("----- Modelfile.crossplay preview -----")
        print(content, end="" if content.endswith("\n") else "\n")
        print("----- end of Modelfile -----")
    print()
    print_commands(spec, out_label=_out_label(out_path))
    return 0


if __name__ == "__main__":
    sys.exit(main())
