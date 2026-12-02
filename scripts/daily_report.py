"""日报:汇总当天日闸结果,输出文字摘要(供定时任务推送)。

- 从当天(或最近 24h)的 replay 运行里取每条 active 流程的最近一次结论
- 输出:总条数/通过/失败/失败明细(run id + 失败步骤)
- 退出码语义与日闸一致(有失败非零),但摘要总会打印
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta
from pathlib import Path

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

from atp_http import control_client  # noqa: E402

SERVER = "http://127.0.0.1:8910"


def main() -> int:
    client = control_client(SERVER, timeout=30)
    flows = client.get("/api/v1/flows").raise_for_status().json()
    active = {f["id"]: f["name"] for f in flows if f["status"] == "active"}

    runs = client.get("/api/v1/runs?limit=200").raise_for_status().json()
    cutoff = datetime.utcnow() - timedelta(hours=24)
    latest: dict[str, dict] = {}
    for run in runs:  # 列表按时间倒序,先见即最新
        flow_id = run.get("flow_id")
        if not flow_id or flow_id not in active or flow_id in latest:
            continue
        try:
            created = datetime.fromisoformat(run["created_at"].replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:  # noqa: BLE001
            continue
        if created < cutoff:
            continue
        latest[flow_id] = run

    today = datetime.now().strftime("%Y-%m-%d")
    lines = [f"【自动回归日报 {today}】"]
    if not latest:
        lines.append("今天还没有回归运行。")
        print("\n".join(lines))
        return 1

    passed = [r for r in latest.values() if r["status"] == "passed"]
    failed = [r for r in latest.values() if r["status"] != "passed"]
    lines.append(f"回归集 {len(active)} 条,已跑 {len(latest)} 条:通过 {len(passed)},失败 {len(failed)}。")

    if failed:
        lines.append("失败明细:")
        for run in failed:
            name = active[run["flow_id"]]
            summary = run.get("summary") or {}
            failed_steps = [
                s
                for s in summary.get("steps", [])
                if isinstance(s, dict) and s.get("status") not in ("passed", None)
            ]
            step_hint = failed_steps[0].get("label") if failed_steps else "运行级失败"
            lines.append(f"  × {name}(run {run['id'][:8]}):{step_hint}")
        lines.append(f"控制台 {SERVER},失败详情看步骤表与截图;单条报告可导出 HTML。")
    else:
        lines.append("全部通过,无需处理。")

    print("\n".join(lines))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
