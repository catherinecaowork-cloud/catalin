"""对象捕获（Spy）控制面接口：派单、鉴权、停止与捕获篮重建。"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def spy_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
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
    app = FastAPI(title="spy-test")
    app.add_middleware(ApiTokenMiddleware)
    app.include_router(router)
    with TestClient(app) as client:
        yield client


def _auth_headers() -> dict[str, str]:
    return {"X-API-Token": "test-api-token"}


def _create_site(client: TestClient) -> str:
    response = client.post(
        "/api/v1/sites",
        headers=_auth_headers(),
        json={"name": "捕获站", "base_url": "https://example.com", "env": "test"},
    )
    assert response.status_code == 200
    return response.json()["id"]


def test_spy_start_requires_token(spy_env: TestClient) -> None:
    site_id = _create_site(spy_env)
    denied = spy_env.post(f"/api/v1/sites/{site_id}/spy/start", json={})
    assert denied.status_code == 401


def test_spy_start_creates_headed_queued_run(spy_env: TestClient) -> None:
    site_id = _create_site(spy_env)
    started = spy_env.post(
        f"/api/v1/sites/{site_id}/spy/start",
        headers=_auth_headers(),
        json={"start_path": "/home"},
    )
    assert started.status_code == 200
    run_id = started.json()["run_id"]

    state = spy_env.get(f"/api/v1/sites/{site_id}/spy/{run_id}")
    assert state.status_code == 200
    body = state.json()
    assert body["status"] == "queued"
    assert body["captures"] == []

    # job 必须是 kind=spy 且必须开窗（标签门禁沿用录制口径）
    from autotest_control.db import session_scope
    from autotest_control.models import Run

    with session_scope() as session:
        run = session.get(Run, run_id)
        assert run is not None
        assert run.kind == "spy"
        assert run.required_labels == ["headed"]
        assert run.job["kind"] == "spy"
        assert run.job["options"]["headless"] is False


def test_spy_start_rejects_unknown_credential(spy_env: TestClient) -> None:
    site_id = _create_site(spy_env)
    started = spy_env.post(
        f"/api/v1/sites/{site_id}/spy/start",
        headers=_auth_headers(),
        json={"credential_id": "no-such-cred"},
    )
    assert started.status_code == 404


def test_spy_stop_via_recording_control(spy_env: TestClient) -> None:
    site_id = _create_site(spy_env)
    run_id = spy_env.post(
        f"/api/v1/sites/{site_id}/spy/start", headers=_auth_headers(), json={}
    ).json()["run_id"]
    stopped = spy_env.post(f"/api/v1/recordings/{run_id}/stop", headers=_auth_headers())
    assert stopped.status_code == 200
    assert stopped.json()["ok"] is True


def test_spy_get_rebuilds_capture_basket(spy_env: TestClient) -> None:
    """捕获篮按 RunEvent 重建：断线重连 / 刷新后不丢已发生的捕获。"""
    site_id = _create_site(spy_env)
    run_id = spy_env.post(
        f"/api/v1/sites/{site_id}/spy/start", headers=_auth_headers(), json={}
    ).json()["run_id"]

    from autotest_control.db import session_scope
    from autotest_control.deps import now
    from autotest_control.models import Run, RunEvent

    target = {
        "candidates": [{"kind": "css", "value": "#save"}],
        "fingerprint": {"tag": "button", "role": "button", "name": "保存"},
    }
    with session_scope() as session:
        run = session.get(Run, run_id)
        run.status = "running"
        session.add_all(
            [
                RunEvent(
                    run_id=run_id,
                    seq=1,
                    type="spy.element",
                    data={"capture_index": 1, "target": target, "text": "保存"},
                    ts=now(),
                ),
                RunEvent(
                    run_id=run_id,
                    seq=2,
                    type="spy.unsupported",
                    data={"capture_index": 2, "reason": "iframe 内的元素暂不支持"},
                    ts=now(),
                ),
            ]
        )
        session.commit()

    state = spy_env.get(f"/api/v1/sites/{site_id}/spy/{run_id}")
    body = state.json()
    assert body["status"] == "running"
    assert len(body["captures"]) == 2
    assert body["captures"][0]["target"]["candidates"][0]["value"] == "#save"
    assert "iframe" in body["captures"][1]["reason"]


def test_spy_get_rejects_other_kind(spy_env: TestClient) -> None:
    """普通 record run 不能当 spy 会话查询。"""
    site_id = _create_site(spy_env)
    from autotest_control.db import session_scope
    from autotest_control.deps import new_id, now
    from autotest_control.models import Run

    run_id = new_id()
    with session_scope() as session:
        session.add(
            Run(
                id=run_id,
                tenant_id="default",
                project_id="default",
                site_id=site_id,
                kind="record",
                status="running",
                job={},
                created_at=now(),
            )
        )
        session.commit()

    denied = spy_env.get(f"/api/v1/sites/{site_id}/spy/{run_id}")
    assert denied.status_code == 404
