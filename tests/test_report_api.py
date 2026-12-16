"""测试报告 API:聚合口径、导出头与自包含内容。"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def report_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ATP_VAR_DIR", str(tmp_path))
    monkeypatch.setenv("ATP_DATABASE_URL", f"sqlite:///{tmp_path / 'control.db'}")
    monkeypatch.setenv("ATP_API_TOKEN", "test-api-token")
    monkeypatch.setenv("ATP_WORKER_REGISTER_CODE", "test-register-code")
    monkeypatch.setenv("ATP_SECRET_KEY_PATH", str(tmp_path / "secret.key"))

    from autotest_control import db
    from autotest_control.settings import settings

    settings.__init__()
    db.configure_engine()

    from autotest_control.api_auth import ApiTokenMiddleware
    from autotest_control.api.router import router
    from fastapi import FastAPI

    db.init_db()
    app = FastAPI(title="report-test")
    app.add_middleware(ApiTokenMiddleware)
    app.include_router(router)
    with TestClient(app) as client:
        yield client


def _seed_run(client: TestClient) -> str:
    """建站点 + 流程 + 一次带步骤事件的失败运行。"""
    headers = {"X-API-Token": "test-api-token"}
    site = client.post(
        "/api/v1/sites",
        headers=headers,
        json={"name": "报告站", "base_url": "https://example.com", "env": "test"},
    ).raise_for_status().json()
    flow = client.post(
        "/api/v1/flows",
        headers=headers,
        json={
            "site_id": site["id"],
            "name": "冒烟流程",
            "steps": [
                {"id": "s1", "action": "goto", "value": "/"},
                {"id": "s2", "action": "assert", "assert_kind": "text_contains", "expected": "x"},
            ],
        },
    ).raise_for_status().json()

    from autotest_control.db import session_scope
    from autotest_control.deps import new_id, now
    from autotest_control.models import Run, RunEvent

    run_id = new_id()
    with session_scope() as session:
        session.add(
            Run(
                id=run_id,
                tenant_id="default",
                project_id="default",
                site_id=site["id"],
                flow_id=flow["id"],
                kind="replay",
                status="failed",
                summary={"passed": 1, "failed": 1, "skipped": 0},
                duration_seconds=12.5,
                created_at=now(),
                finished_at=now(),
            )
        )
        session.add_all(
            [
                RunEvent(
                    run_id=run_id,
                    seq=1,
                    type="step.end",
                    data={
                        "step_id": "s1",
                        "label": "打开首页",
                        "action": "goto",
                        "status": "passed",
                        "message": "",
                        "elapsed": 830,
                    },
                    ts=now(),
                ),
                RunEvent(
                    run_id=run_id,
                    seq=2,
                    type="step.end",
                    data={
                        "step_id": "s2",
                        "label": "断言文本",
                        "action": "assert",
                        "status": "failed",
                        "message": "页面文本不包含期望内容",
                        "elapsed": 405,
                        "screenshot": "artifacts/x/03.png",
                    },
                    ts=now(),
                ),
            ]
        )
        session.commit()
    return run_id


def test_report_json_aggregation(report_env: TestClient) -> None:
    run_id = _seed_run(report_env)
    body = report_env.get(f"/api/v1/reports/{run_id}").raise_for_status().json()
    overview = body["overview"]
    assert overview["status"] == "failed"
    assert overview["flow_name"] == "冒烟流程"
    assert overview["counts"] == {"passed": 1, "failed": 1, "skipped": 0}
    assert overview["total_steps"] == 2
    assert "失败" in overview["verdict"] and "断言文本" in overview["verdict"]
    assert [s["status"] for s in body["steps"]] == ["passed", "failed"]
    assert body["steps"][1]["screenshot"].endswith("03.png")


def test_report_export_self_contained(report_env: TestClient) -> None:
    run_id = _seed_run(report_env)
    response = report_env.get(f"/api/v1/reports/{run_id}/export")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "attachment" in response.headers["content-disposition"]
    text = response.text
    # 自包含:内联样式与 SVG,零外部引用
    assert "<style>" in text and "<svg" in text
    assert "http://" not in text.replace("http://127.0.0.1:8910", "")  # 除截图基址外无外链
    assert "冒烟流程" in text and "failed" in text
    assert "断言文本" in text and "页面文本不包含期望内容" in text


def test_report_not_found(report_env: TestClient) -> None:
    assert report_env.get("/api/v1/reports/no-such-run").status_code == 404
