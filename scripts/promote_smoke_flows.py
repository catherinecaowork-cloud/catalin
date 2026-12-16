"""批量推进冒烟流程到 active:逐条跑,通过即采纳基线并推 active。

- 只处理「冒烟 · 」前缀的 draft 流程
- 跑通过的:reviewed → golden(采纳本次运行)→ active
- 跑失败的:留在 draft,记录原因,最后汇总
- 登录偶发失败(用户未登录/aTrust 窗口)自动重试一次

用法: python scripts/promote_smoke_flows.py [--limit N]
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

from atp_http import control_client  # noqa: E402

SERVER = "http://127.0.0.1:8910"
SMOKE_PREFIX = "冒烟 · "
TERMINAL = {"passed", "failed", "error"}


def main() -> int:
    limit = None
    if "--limit" in sys.argv:
        limit = int(sys.argv[sys.argv.index("--limit") + 1])

    client = control_client(SERVER, timeout=60)
    flows = client.get("/api/v1/flows").raise_for_status().json()
    smoke = [
        f
        for f in flows
        if f["name"].startswith(SMOKE_PREFIX)
        and f["site_id"] == "657a977a-04e4-4741-abad-6303e4fffc57"
    ]
    pending = [f for f in smoke if f["status"] == "draft"]
    active = [f for f in smoke if f["status"] == "active"]
    print(f"冒烟共 {len(smoke)} 条:active={len(active)} draft={len(pending)}")
    if limit:
        pending = pending[:limit]
        print(f"--limit {limit}:本轮只处理前 {len(pending)} 条")

    promoted: list[str] = []
    failed: list[dict] = []

    for index, flow in enumerate(pending, start=1):
        name = flow["name"]
        flow_id = flow["id"]
        run_id, status = _run_flow(client, flow_id, retries=2)
        summary = _summary(client, run_id)
        mark = "PASS" if status == "passed" else "FAIL"
        print(
            f"[{index}/{len(pending)}] [{mark}] {name} "
            f"({summary.get('passed')}/{summary.get('failed')}) run={run_id[:8]}"
        )
        if status == "passed":
            try:
                for next_status, body in (
                    ("reviewed", {"status": "reviewed"}),
                    ("golden", {"status": "golden", "baseline_run_id": run_id}),
                    ("active", {"status": "active"}),
                ):
                    client.post(f"/api/v1/flows/{flow_id}/status", json=body).raise_for_status()
                promoted.append(name)
            except Exception as exc:  # noqa: BLE001
                print(f"    推进失败: {exc}")
                failed.append({"name": name, "reason": f"状态推进失败: {exc}"})
        else:
            failed.append(
                {"name": name, "run_id": run_id, "status": status, "summary": summary}
            )

    print(f"\n=== 汇总 ===")
    print(f"推进 active: {len(promoted)} 条")
    print(f"未推进: {len(failed)} 条")
    for item in failed:
        print(f"  FAIL {item['name']}: {item.get('status')} {str(item.get('summary'))[:120]}")
    out = Path("var") / "promote_smoke_result.json"
    out.write_text(
        json.dumps({"promoted": promoted, "failed": failed}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    print(f"明细: {out}")
    return 0


def _run_flow(client, flow_id: str, retries: int = 1) -> tuple[str, str]:
    for attempt in range(retries + 1):
        run = client.post(
            "/api/v1/runs", json={"flow_id": flow_id, "headless": True, "dry_run": False}
        ).raise_for_status().json()
        run_id = run["id"]
        status = run["status"]
        while status not in TERMINAL:
            time.sleep(3)
            run = client.get(f"/api/v1/runs/{run_id}").raise_for_status().json()
            status = run["status"]
        # 登录偶发(用户未登录/拒连)重试
        if status == "passed" or attempt == retries:
            return run_id, status
        summary = run.get("summary") or {}
        if "登录" not in str(summary)[:200] and status != "failed":
            return run_id, status
    return run_id, status


def _summary(client, run_id: str) -> dict:
    try:
        run = client.get(f"/api/v1/runs/{run_id}").raise_for_status().json()
        return run.get("summary") or {}
    except Exception:  # noqa: BLE001
        return {}


if __name__ == "__main__":
    raise SystemExit(main())
