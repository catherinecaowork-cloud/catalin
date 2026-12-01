"""站点对象库 CRUD 与 Spy 捕获会话。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from autotest_control.db import get_session
from autotest_control.deps import Scope, get_scope, get_site, new_id
from autotest_control.domain.objects import ObjectNotFound, find_object, object_out
from autotest_control.hub import hub
from autotest_control.models import Credential, Run, RunEvent, UiObject
from autotest_control.schemas import (
    SpyStartIn,
    UiObjectCreate,
    UiObjectOut,
    UiObjectUpdate,
)
from autotest_protocol import AuthRef, Job, RunOptions, SiteRef, Target
from autotest_protocol.job import ProbeConfig

router = APIRouter()


def _normalize_key(raw: str) -> str:
    key = raw.strip()
    if not key:
        raise HTTPException(status_code=400, detail="对象 key 不能为空")
    if len(key) > 200:
        raise HTTPException(status_code=400, detail="对象 key 过长")
    return key


def _ensure_unique_key(
    session: Session, site_id: str, key: str, *, exclude_id: str | None = None
) -> None:
    rows = session.scalars(
        select(UiObject).where(UiObject.site_id == site_id, UiObject.key == key)
    ).all()
    for row in rows:
        if exclude_id is None or row.id != exclude_id:
            raise HTTPException(status_code=409, detail=f"对象 key 已存在：{key}")


def _validate_target(target: Target) -> dict[str, Any]:
    return target.model_dump(mode="json")


@router.get("/sites/{site_id}/objects", response_model=list[UiObjectOut])
def list_ui_objects(
    site_id: str,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> list[UiObjectOut]:
    get_site(session, scope, site_id)
    rows = session.scalars(
        select(UiObject)
        .where(
            UiObject.site_id == site_id,
            UiObject.tenant_id == scope.tenant_id,
            UiObject.project_id == scope.project_id,
        )
        .order_by(UiObject.key.asc(), UiObject.created_at.asc())
    ).all()
    return [UiObjectOut.model_validate(object_out(row)) for row in rows]


@router.post("/sites/{site_id}/objects", response_model=UiObjectOut)
def create_ui_object(
    site_id: str,
    payload: UiObjectCreate,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> UiObjectOut:
    site = get_site(session, scope, site_id)
    key = _normalize_key(payload.key)
    name = payload.name.strip() or key
    _ensure_unique_key(session, site.id, key)
    row = UiObject(
        id=new_id(),
        tenant_id=scope.tenant_id,
        project_id=scope.project_id,
        site_id=site.id,
        key=key,
        name=name,
        target=_validate_target(payload.target),
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return UiObjectOut.model_validate(object_out(row))


@router.get("/sites/{site_id}/objects/{object_id}", response_model=UiObjectOut)
def get_ui_object(
    site_id: str,
    object_id: str,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> UiObjectOut:
    get_site(session, scope, site_id)
    try:
        row = find_object(session, scope, site_id, object_id)
    except ObjectNotFound as exc:
        raise HTTPException(status_code=404, detail="对象不存在") from exc
    return UiObjectOut.model_validate(object_out(row))


@router.patch("/sites/{site_id}/objects/{object_id}", response_model=UiObjectOut)
def update_ui_object(
    site_id: str,
    object_id: str,
    payload: UiObjectUpdate,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> UiObjectOut:
    get_site(session, scope, site_id)
    try:
        row = find_object(session, scope, site_id, object_id)
    except ObjectNotFound as exc:
        raise HTTPException(status_code=404, detail="对象不存在") from exc
    if payload.key is not None:
        key = _normalize_key(payload.key)
        _ensure_unique_key(session, site_id, key, exclude_id=row.id)
        row.key = key
    if payload.name is not None:
        name = payload.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="对象名称不能为空")
        row.name = name
    if payload.target is not None:
        row.target = _validate_target(payload.target)
    session.commit()
    session.refresh(row)
    return UiObjectOut.model_validate(object_out(row))


@router.delete("/sites/{site_id}/objects/{object_id}")
def delete_ui_object(
    site_id: str,
    object_id: str,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    get_site(session, scope, site_id)
    try:
        row = find_object(session, scope, site_id, object_id)
    except ObjectNotFound as exc:
        raise HTTPException(status_code=404, detail="对象不存在") from exc
    session.delete(row)
    session.commit()
    return {"ok": True}


@router.post("/sites/{site_id}/spy/start")
def start_spy(
    site_id: str,
    payload: SpyStartIn,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    """派一个对象捕获会话：开窗 + 登录，用户在页面里右键捕获元素。

    与录制同源（必须 headed，标签门禁沿用），但产物是捕获事件而不是步骤。
    捕获篮在控制台内存里，入库走对象 API，会话本身不落任何新表。
    """
    site = get_site(session, scope, site_id)
    auth = AuthRef()
    if payload.credential_id:
        credential = session.get(Credential, payload.credential_id)
        if (
            credential is None
            or credential.site_id != site.id
            or credential.tenant_id != scope.tenant_id
            or credential.project_id != scope.project_id
        ):
            raise HTTPException(status_code=404, detail="凭证不存在")
        auth = AuthRef(type=credential.type, ref=credential.id)  # type: ignore[arg-type]

    run_id = new_id()
    job = Job(
        run_id=run_id,
        kind="spy",
        site=SiteRef(
            id=site.id,
            base_url=site.base_url,
            env=site.env,
            adapter=site.adapter,
            probe=ProbeConfig(enabled=False, error_url_patterns=site.probe_error_url_patterns),
        ),
        auth=auth,
        record_start_path=payload.start_path or None,
        options=RunOptions(headless=False, screenshot_each_step=False, video="off", trace="off"),
    )
    run = Run(
        id=run_id,
        tenant_id=scope.tenant_id,
        project_id=scope.project_id,
        site_id=site.id,
        kind="spy",
        status="queued",
        job=job.model_dump(mode="json"),
        required_labels=["headed"],
        stop_requested=False,
        pause_requested=False,
    )
    session.add(run)
    session.commit()
    hub.notify_new_job()
    return {"run_id": run_id}


@router.get("/sites/{site_id}/spy/{run_id}")
def get_spy(
    site_id: str,
    run_id: str,
    scope: Scope = Depends(get_scope),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    """按事件重建捕获篮：控制台断线重连 / 手动刷新后补齐。

    会话内存里的捕获篮不持久化；这里只是回放 run 事件流里已发生的捕获。"""
    get_site(session, scope, site_id)
    run = session.get(Run, run_id)
    if (
        run is None
        or run.tenant_id != scope.tenant_id
        or run.project_id != scope.project_id
        or run.kind != "spy"
    ):
        raise HTTPException(status_code=404, detail="捕获会话不存在")
    rows = session.scalars(
        select(RunEvent)
        .where(
            RunEvent.run_id == run_id,
            RunEvent.type.in_(["spy.element", "spy.unsupported"]),
        )
        .order_by(RunEvent.seq.asc())
    ).all()
    captures = [row.data or {} for row in rows if isinstance(row.data, dict)]
    return {"status": run.status, "captures": captures}
