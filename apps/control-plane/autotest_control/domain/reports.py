"""测试报告聚合:一次运行 → 结构化报告 dict。

数据源只有 Run 与其 RunEvent(step.end),不落新表。总结文案是确定性规则,
不调模型——符合「日常回归零模型调用」的平台原则。
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from autotest_control.models import Flow, Run, RunEvent, Site

# 与平台/控制台一致的状态色
STATUS_COLORS: dict[str, str] = {
    "passed": "#3fb96f",
    "failed": "#e05252",
    "error": "#e05252",
    "skipped": "#f0ad4e",
    "timeout": "#e05252",
    "queued": "#8a93a6",
    "running": "#4c8bf5",
    "leased": "#4c8bf5",
}

_KIND_LABEL = {
    "replay": "回放",
    "record": "录制",
    "inspect": "踩点",
    "spy": "对象捕获",
    "api": "接口",
}

_TERMINAL = {"passed", "failed", "error"}


def _step_rows(events: list[RunEvent]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for event in events:
        if event.type != "step.end":
            continue
        data = event.data or {}
        status = str(data.get("status") or "unknown")
        rows.append(
            {
                "seq": len(rows) + 1,
                "step_id": data.get("step_id") or "",
                "label": str(data.get("label") or data.get("step_id") or "-"),
                "action": str(data.get("action") or ""),
                "status": status,
                "message": str(data.get("message") or ""),
                "elapsed_ms": int(data.get("elapsed") or data.get("elapsed_ms") or 0),
                "screenshot": data.get("screenshot"),
            }
        )
    return rows


def build_report(session: Session, run_id: str) -> dict[str, Any] | None:
    run = session.get(Run, run_id)
    if run is None:
        return None
    events = list(
        session.scalars(select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.seq))
    )

    flow_name = ""
    if run.flow_id:
        flow = session.get(Flow, run.flow_id)
        flow_name = flow.name if flow else ""
    site = session.get(Site, run.site_id) if run.site_id else None

    summary = run.summary or {}
    steps = _step_rows(events)
    counts = {
        "passed": int(summary.get("passed") or sum(1 for s in steps if s["status"] == "passed")),
        "failed": int(
            summary.get("failed")
            or sum(1 for s in steps if s["status"] in ("failed", "error", "timeout"))
        ),
        "skipped": int(summary.get("skipped") or sum(1 for s in steps if s["status"] == "skipped")),
    }

    failed_labels = [s["label"] for s in steps if s["status"] in ("failed", "error", "timeout")]
    duration = run.duration_seconds or 0.0

    if run.status == "passed":
        verdict = f"全部通过:{counts['passed']} 步绿,耗时 {duration:.1f}s"
    elif run.status in _TERMINAL:
        head = f"未通过:{counts['failed']} 步失败"
        if counts["skipped"]:
            head += f",{counts['skipped']} 步跳过"
        head += f",耗时 {duration:.1f}s"
        detail = (
            f"失败集中在「{failed_labels[0]}」" + (f" 等 {len(failed_labels)} 处" if len(failed_labels) > 1 else "")
            if failed_labels
            else "无步骤级失败信息(运行级异常)"
        )
        verdict = f"{head}。{detail}。"
    else:
        verdict = f"运行进行中({run.status})"

    return {
        "overview": {
            "run_id": run.id,
            "run_kind": _KIND_LABEL.get(run.kind, run.kind),
            "flow_name": flow_name,
            "site_name": site.name if site else "",
            "status": run.status,
            "verdict": verdict,
            "started_at": run.created_at.isoformat() if run.created_at else "",
            "finished_at": run.finished_at.isoformat() if run.finished_at else "",
            "duration_seconds": round(duration, 1),
            "counts": counts,
            "total_steps": len(steps),
        },
        "steps": steps,
        "charts": {
            "status_counts": {**counts, "total": len(steps)},
            "step_durations": [
                {"label": s["label"], "ms": s["elapsed_ms"], "status": s["status"]} for s in steps
            ],
        },
    }
