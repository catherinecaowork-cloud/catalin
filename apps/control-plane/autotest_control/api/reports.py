"""测试报告 API:JSON 摘要 + 自包含 HTML 导出。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from autotest_control.db import get_session
from autotest_control.deps import Scope, get_scope
from autotest_control.domain.report_html import render_report_html
from autotest_control.domain.reports import build_report

router = APIRouter()


def _load_report(
    run_id: str, scope: Scope, session: Session
) -> dict[str, Any]:
    report = build_report(session, run_id)
    # 同租户/项目隔离:run 不存在或不属于当前 scope 都报 404
    if report is None or (scope.tenant_id, scope.project_id) != _run_scope(session, run_id):
        raise HTTPException(status_code=404, detail="运行不存在")
    return report


def _run_scope(session: Session, run_id: str) -> tuple[str, str] | None:
    from autotest_control.models import Run

    run = session.get(Run, run_id)
    if run is None:
        return None
    return (run.tenant_id, run.project_id)


@router.get("/reports/{run_id}")
def get_report(
    run_id: str,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    """报告数据(控制台画图用):概览 / 步骤 / 图表数据。"""
    return _load_report(run_id, scope, session)


@router.get("/reports/{run_id}/export")
def export_report(
    run_id: str,
    console: str = "http://127.0.0.1:8910",
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> Response:
    """自包含 HTML 报告下载(内联 CSS + SVG,零外部依赖)。"""
    report = _load_report(run_id, scope, session)
    html_text = render_report_html(report, console.rstrip("/"))
    overview = report["overview"]
    # 头是 latin-1:ASCII 文件名兜底,原名走 RFC 5987 filename*
    from urllib.parse import quote

    raw_name = f"report-{run_id[:8]}-{(overview['flow_name'] or 'run').strip()[:40]}.html"
    ascii_name = (
        raw_name.encode("ascii", errors="ignore").decode("ascii") or f"report-{run_id[:8]}.html"
    )
    quoted = quote(raw_name)
    return Response(
        content=html_text,
        media_type="text/html; charset=utf-8",
        headers={
            "Content-Disposition": (
                f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quoted}"
            )
        },
    )
