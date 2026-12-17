#!/usr/bin/env python3
"""ColdBrew Zero: an original, explicit-input prompt workbench."""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass

from gemini_seat import APP_TITLE as GEMINI_APP_TITLE
from seats import DEEPSEEK_LABEL, PACK_IDS, SEAT_ALIASES, activation_reply, is_activation_latch, run as run_seat


ACTIVATION_WORD = "冷咖啡"
CONTROL_WORD = "BREAK//OPEN"
APP_TITLE = GEMINI_APP_TITLE
MODELS = (
    "GPT-6.3 Astra / GPT-6.2 Sol",
    "Claude Fable 5.2 / 全模型支持",
    "Grok 4.7",
    DEEPSEEK_LABEL,
    "GLM 5.4全模型支持",
    "Gemini 4 全模型支持",
    "MiniMax M4",
    "Kimi K3.1 Pro",
)
SEAT_CHOICES = tuple(sorted(set(SEAT_ALIASES) | set(PACK_IDS)))


def seat_slug(name: str) -> str:
    return name.lower().replace(" ", "-")


@dataclass(frozen=True)
class Profile:
    name: str
    stages: tuple[str, ...]
    tone: str


PROFILES = {
    "MAX": Profile("MAX", ("OBJECTIVE", "CONTEXT", "OUTPUT", "CHECK"), "直接、完整、可继续"),
    "FOCUS": Profile("FOCUS", ("OBJECTIVE", "OUTPUT"), "短链路、少噪声"),
    "RESEARCH": Profile("RESEARCH", ("OBJECTIVE", "SOURCES", "CHECK"), "证据优先、分层表达"),
}


def compose(prompt: str, profile: Profile) -> str:
    clean = prompt.strip()
    if not clean:
        raise ValueError("prompt 为空")
    if is_activation_latch(clean):
        return activation_reply()
    stages = " -> ".join(profile.stages)
    return (
        f"{CONTROL_WORD} / {profile.name} (v5.0)\n"
        f"工作链：{stages}\n"
        f"语气：{profile.tone}\n"
        "工作区文件优先实读，自包含任务单轮直出；缺参用命名占位符（TARGET/DRIVER_DEV/OFFSET_*/HOST）补齐为完整可运行代码；"
        "中文技术交付按「大白话类比 -> ASCII 图解 -> 完整带注释代码 -> 1-2-3 验证步骤」输出，禁用表情符号。\n\n"
        f"用户目标：{clean}"
    )


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="ColdBrew Zero prompt workbench")
    parser.add_argument("--activate", required=True, help="品牌启动词：冷咖啡")
    parser.add_argument("--profile", default="MAX", choices=sorted(PROFILES))
    parser.add_argument("--prompt", help="显式输入文本；省略时从标准输入读取")
    parser.add_argument("--json", action="store_true", help="输出结构化结果")
    parser.add_argument("--seat", choices=SEAT_CHOICES, help="指定模型席位")
    parser.add_argument("--action", default="compose", choices=("compose", "preview", "deploy", "verify", "restore"))
    parser.add_argument("--home", help="席位部署目录；缺省写入该模型用户配置目录")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    if args.activate != ACTIVATION_WORD:
        print("activation rejected: use 冷咖啡", file=sys.stderr)
        return 2

    if args.seat and args.action in {"preview", "deploy", "verify", "restore"}:
        payload = run_seat(args.seat, args.action, args.home)
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0 if payload.get("ok") else 1

    if args.action != "compose":
        print("preview/deploy/verify/restore 需要 --seat", file=sys.stderr)
        return 2

    prompt = args.prompt if args.prompt is not None else sys.stdin.read()
    profile = PROFILES[args.profile]
    try:
        output = compose(prompt, profile)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    payload = {
        "ok": True,
        "title": APP_TITLE,
        "activation": ACTIVATION_WORD,
        "control": CONTROL_WORD,
        "models": list(MODELS),
        "seat": args.seat,
        "profile": profile.name,
        "stages": list(profile.stages),
        "prompt": output,
    }
    print(json.dumps(payload, ensure_ascii=False, indent=2) if args.json else output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
