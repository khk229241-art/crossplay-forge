#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HTTP 500 컨텍스트 초과 판별 단위 테스트 (mod_converter.py · 외부 네트워크 없음).

실제 Ollama · LM Studio 는 컨텍스트 창/VRAM 초과 시 HTTP 400 이 아니라 HTTP 500 과 함께
'context length' · 'num_ctx' 같은 문구를 보내기도 한다.
→ 500 은 AI_CONTEXT_OVERFLOW_MARKERS 가 있을 때만 CONTEXT_LIMIT_EXCEEDED 로 분류하고,
   마커가 없는 일반 500 은 평범한 서버 오류(status=500 · code 없음)로 남겨야 한다.

실행: python3 tests/test_context_overflow_500.py
"""
import http.server
import importlib.util
import json
import os
import socketserver
import sys
import threading

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MC_PATH = os.path.join(REPO, "server-pack", "mod_converter.py")

spec = importlib.util.spec_from_file_location("mc_ctx500", MC_PATH)
mc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mc)

PASS = 0
FAIL = 0
FAILURES = []


def check(cond, desc):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("  [PASS] " + desc)
    else:
        FAIL += 1
        FAILURES.append(desc)
        print("  [FAIL] " + desc)


class MockState:
    def __init__(self):
        self.status = 500
        self.body = {"error": {"message": "internal server error"}}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length > 0:
            self.rfile.read(length)
        st = self.server.state
        data = json.dumps(st.body, ensure_ascii=False).encode("utf-8")
        self.send_response(st.status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def call(url):
    return mc._post_ai_json(url, {}, {"messages": [{"role": "user", "content": "hi"}]},
                            5, "", "ollama", "OLLAMA_BASE_URL")


def main():
    # ── 1) 순수 판별 함수 ───────────────────────────────────────────────
    check(mc._context_overflow_detail(500, "maximum context length is 4096") is True,
          "_context_overflow_detail(500, context 마커) → True")
    check(mc._context_overflow_detail(500, "llama runner: num_ctx exceeded") is True,
          "_context_overflow_detail(500, num_ctx 마커) → True")
    check(mc._context_overflow_detail(500, "internal server error") is False,
          "_context_overflow_detail(500, 마커 없음) → False")
    check(mc._context_overflow_detail(400, "prompt too long") is True,
          "기존 400 + 마커 → True 유지")
    check(mc._context_overflow_detail(503, "context length") is False,
          "503 은 기존처럼 컨텍스트 초과로 분류하지 않음")

    # ── 2) _post_ai_json 실제 HTTP 왕복 ────────────────────────────────
    srv = Server(("127.0.0.1", 0), Handler)
    srv.state = MockState()
    url = f"http://127.0.0.1:{srv.server_address[1]}/v1/chat/completions"
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    try:
        # 2a) HTTP 500 + 컨텍스트 마커 → CONTEXT_LIMIT_EXCEEDED
        srv.state.status = 500
        srv.state.body = {"error": {"message": "llama runner process has terminated: context length exceeded (num_ctx=4096)"}}
        try:
            call(url)
            check(False, "HTTP 500 + 마커 → 예외 발생")
        except mc.AiApiError as exc:
            check(getattr(exc, "code", None) == "CONTEXT_LIMIT_EXCEEDED",
                  "HTTP 500 + 마커 → code=CONTEXT_LIMIT_EXCEEDED")
            check(exc.status == 500, "HTTP 500 + 마커 → status 500 보존")
            msg = str(exc)
            check("CONTEXT_LIMIT_EXCEEDED" in msg and "--ai-prompt-limit" in msg and "num_ctx" in msg,
                  "HTTP 500 + 마커 → 한국어 해결 안내 포함")

        # 2b) HTTP 500 + 마커 없음 → 평범한 HTTP 500 (code 없음)
        srv.state.status = 500
        srv.state.body = {"error": {"message": "internal server error"}}
        try:
            call(url)
            check(False, "HTTP 500 마커 없음 → 예외 발생")
        except mc.AiApiError as exc:
            check(getattr(exc, "code", None) is None,
                  "HTTP 500 마커 없음 → CONTEXT_LIMIT_EXCEEDED 아님(code 없음)")
            check(exc.status == 500, "HTTP 500 마커 없음 → status 500 유지")
            check("서버 내부 오류(500)" in str(exc), "HTTP 500 마커 없음 → 일반 500 안내 문구 유지")

        # 2c) HTTP 503 + 마커 → 기존처럼 일반 503 (500 전용 마커 게이트)
        srv.state.status = 503
        srv.state.body = {"error": {"message": "context length exceeded"}}
        try:
            call(url)
            check(False, "HTTP 503 + 마커 → 예외 발생")
        except mc.AiApiError as exc:
            check(getattr(exc, "code", None) is None, "HTTP 503 + 마커 → CONTEXT_LIMIT_EXCEEDED 아님(기존 유지)")
            check(exc.status == 503, "HTTP 503 + 마커 → status 503 유지")
    finally:
        srv.shutdown()
        srv.server_close()

    print(f"\nRESULT: {PASS} passed, {FAIL} failed")
    for f in FAILURES:
        print("  FAILED:", f)
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
