"""对象捕获（Spy）注入链路自测：右键捕获、iframe/canvas 拒绝、正常操作不产生事件。

不需要控制面与真站：本地起一个带 iframe / canvas / 表单的 fixture 页，
直接注入 locator + spy 前缀 + recorder 脚本，用桩 __atpEmit 收事件，
再按 _ingest_spy_event 的转发口径验证载荷能落成合法 Target。

用法：python scripts/selftest_object_spy.py
"""

from __future__ import annotations

import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from playwright.sync_api import sync_playwright

from autotest_executor.browser.locator_script import locator_init_script
from autotest_protocol import Target

_LOCATOR_JS = locator_init_script()
_RECORDER_JS = (
    Path(__file__).resolve().parents[1]
    / "packages"
    / "executor"
    / "autotest_executor"
    / "browser"
    / "recorder.js"
).read_text(encoding="utf-8")
_SPY_PREFIX = "window.__atpSpyMode = true;\n"

# 桩 __atpEmit：把页面里的事件攒进数组（真正的执行器走 expose_binding 推给 Python）。
# 必须是显式 IIFE：裸语句串会被 Playwright 的 evaluate 当成函数体调用，自己产出一条 null。
_STUB_EMIT = """
(() => {
  window.__atpEvents = [];
  window.__atpEmit = (payload) => { window.__atpEvents.push(payload); };
})();
"""

# 子 frame 里的桩：转发到主 frame 的事件数组（生产链路里 expose_binding 是 context 级的）
_STUB_EMIT_FRAME = """
(() => {
  window.__atpEmit = (payload) => { window.top.__atpEmit(payload); };
})();
"""

# 帧内页面：只放一个按钮，用来验证「右键落在 iframe 里 → 明确拒绝」。
FRAME = """<!doctype html>
<html><body>
<button id="frame-btn">frame button</button>
</body></html>
"""

PAGE = """<!doctype html>
<html><head><meta charset="utf-8"><style>
  .form-item { margin: 8px 0; }
  label { display: inline-block; width: 80px; }
</style></head><body>
<div class="form-item">
  <label for="style-code">款式编码</label>
  <input id="style-code" name="styleCode" placeholder="请输入款式编码">
</div>
<div class="form-item">
  <button id="save" type="button">保存</button>
</div>
<canvas id="board" width="200" height="100"></canvas>
<iframe src="/frame" id="child"></iframe>
</body></html>
"""


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        body = FRAME.encode("utf-8") if self.path == "/frame" else PAGE.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args: object) -> None:
        return


def _assert(condition: bool, message: str) -> None:
    if not condition:
        raise SystemExit(f"自测失败：{message}")
    print(f"通过：{message}")


def main() -> int:
    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    url = f"http://127.0.0.1:{port}/"

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_context().new_page()
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_timeout(300)

        page.evaluate(_STUB_EMIT)
        # 与 _arm_recorder 同序：locator → spy 前缀 → recorder
        page.evaluate(_LOCATOR_JS)
        page.evaluate(_SPY_PREFIX)
        page.evaluate(_RECORDER_JS)
        # 生产链路里 add_init_script 会覆盖所有 frame；自测手动给子 frame 注入同套脚本
        for frame in page.frames:
            if frame is page.main_frame:
                continue
            try:
                frame.evaluate(_STUB_EMIT_FRAME)
                frame.evaluate(_LOCATOR_JS)
                frame.evaluate(_SPY_PREFIX)
                frame.evaluate(_RECORDER_JS)
            except Exception:
                pass
        page.wait_for_timeout(200)

        # 1. 右键输入框 → spy.element，载荷含候选 + 指纹
        page.locator("#style-code").click(button="right")
        page.wait_for_timeout(200)
        events = page.evaluate("() => window.__atpEvents")
        element_events = [e for e in events if e["type"] == "spy.element"]
        _assert(len(element_events) == 1, f"右键输入框应捕获 1 条，实际 {len(element_events)}")
        capture = element_events[0]
        _assert(capture["capture_index"] == 1, "capture_index 应从 1 递增")
        target = capture["target"]
        _assert(bool(target.get("candidates")), "捕获载荷必须带候选定位")
        _assert(target.get("fingerprint") is not None, "捕获载荷应带语义指纹")
        # 与控制台入库同一份校验：载荷必须能落成合法 Target
        validated = Target.model_validate(target)
        _assert(validated.fingerprint is not None, "载荷 → Target 映射应保留指纹")

        # 2. 正常操作（点击保存按钮、输入文本）不产生任何事件
        page.locator("#save").click()
        page.locator("#style-code").fill("AT_SPY_1")
        page.wait_for_timeout(300)
        events = page.evaluate("() => window.__atpEvents")
        _assert(
            [e["type"] for e in events] == ["spy.element"],
            f"正常操作不应被捕获，实际事件 {[e['type'] for e in events]}",
        )

        # 3. 右键 canvas → spy.unsupported
        page.locator("#board").click(button="right")
        page.wait_for_timeout(200)
        events = page.evaluate("() => window.__atpEvents")
        unsupported = [e for e in events if e["type"] == "spy.unsupported"]
        _assert(len(unsupported) == 1, f"右键 canvas 应报 1 条 unsupported，实际 {len(unsupported)}")
        _assert("canvas" in unsupported[0]["reason"], "canvas 拒绝要写明原因")

        # 4. iframe 内右键 → spy.unsupported（reason 含 iframe）
        frame = page.frame_locator("#child")
        frame.locator("#frame-btn").click(button="right")
        page.wait_for_timeout(200)
        events = page.evaluate("() => window.__atpEvents")
        unsupported = [e for e in events if e["type"] == "spy.unsupported"]
        _assert(
            any("iframe" in e["reason"] for e in unsupported),
            f"iframe 内右键应报含 iframe 的拒绝原因，实际 {[e['reason'] for e in unsupported]}",
        )

        # 5. 悬停高亮：mouseover 后目标带 data-atp-spy-hover
        page.locator("#save").hover()
        page.wait_for_timeout(150)
        marked = page.evaluate(
            "() => document.querySelectorAll('[data-atp-spy-hover]').length"
        )
        _assert(marked == 1, f"悬停应有 1 个高亮元素，实际 {marked}")

        # 6. 右键原生菜单被拦截：我们在 capture 阶段 preventDefault + stopPropagation，
        #    事件不会再回到冒泡阶段，所以检查器也挂在 capture（同节点按注册顺序后跑）
        default_prevented = page.evaluate(
            """() => {
              let prevented = false;
              document.addEventListener('contextmenu', (e) => {
                prevented = e.defaultPrevented;
              }, { capture: true });
              const el = document.getElementById('save');
              el.dispatchEvent(new MouseEvent('contextmenu', {
                bubbles: true, cancelable: true, button: 2,
              }));
              return prevented;
            }"""
        )
        _assert(default_prevented, "spy 模式下右键原生菜单应被拦截")

        browser.close()
    server.server_close()

    print("\n对象捕获自测全部通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
