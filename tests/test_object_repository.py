"""阶段 C：最小对象库 — 登记、步骤引用、改定义修多流程（无浏览器 / 无内网）。"""

from __future__ import annotations

import tempfile
from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from autotest_control.deps import Scope
from autotest_control.domain.objects import (
    ObjectNotFound,
    load_site_object_map,
    resolve_steps_objects,
)
from autotest_control.models import Base, Flow, Site, UiObject
from autotest_control.replay_bind import ReplayBindError, bind_flow_steps
from autotest_protocol import Candidate, Step, Target

SCOPE = Scope(tenant_id="default", project_id="default")


@pytest.fixture()
def session() -> Session:
    temp = tempfile.mkdtemp()
    db_path = Path(temp) / "test.db"
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    db = factory()
    db.add(
        Site(
            id="site-1",
            tenant_id="default",
            project_id="default",
            name="自测站",
            base_url="http://example.test",
            env="test",
            adapter="generic",
            probe_error_url_patterns=[],
        )
    )
    db.commit()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()
        db_path.unlink(missing_ok=True)
        Path(temp).rmdir()


def _target(css: str) -> dict:
    return Target(candidates=[Candidate(kind="css", value=css)]).model_dump(mode="json")


def test_step_accepts_object_id_without_inline_target() -> None:
    step = Step(id="s1", action="click", object_id="obj-1", label="保存")
    assert step.object_id == "obj-1"
    assert step.target is None


def test_resolve_object_id_fills_target(session: Session) -> None:
    session.add(
        UiObject(
            id="obj-save",
            tenant_id="default",
            project_id="default",
            site_id="site-1",
            key="style.save",
            name="保存按钮",
            target=_target("#save"),
        )
    )
    session.commit()
    objects = load_site_object_map(session, SCOPE, "site-1")
    steps = [
        Step(id="click_save", action="click", object_id="obj-save", label="点保存"),
        Step(id="goto_home", action="goto", value="/home"),
    ]
    resolved = resolve_steps_objects(steps, objects)
    assert resolved[0].target is not None
    assert resolved[0].target.candidates[0].value == "#save"
    assert resolved[0].object_id == "obj-save"
    assert resolved[1].target is None


def test_updating_object_repairs_multiple_flows(session: Session) -> None:
    session.add(
        UiObject(
            id="obj-save",
            tenant_id="default",
            project_id="default",
            site_id="site-1",
            key="style.save",
            name="保存按钮",
            target=_target("#old-save"),
        )
    )
    steps = [
        {
            "id": "click_save",
            "action": "click",
            "object_id": "obj-save",
            "label": "点保存",
        }
    ]
    for flow_id, name in (("flow-a", "流程 A"), ("flow-b", "流程 B")):
        session.add(
            Flow(
                id=flow_id,
                tenant_id="default",
                project_id="default",
                site_id="site-1",
                name=name,
                version=1,
                status="draft",
                steps=steps,
                auth_type="none",
            )
        )
    session.commit()
    site = session.get(Site, "site-1")
    assert site is not None

    before_a = bind_flow_steps(session, session.get(Flow, "flow-a"), site)
    before_b = bind_flow_steps(session, session.get(Flow, "flow-b"), site)
    assert before_a[0].target.candidates[0].value == "#old-save"
    assert before_b[0].target.candidates[0].value == "#old-save"

    obj = session.get(UiObject, "obj-save")
    assert obj is not None
    obj.target = _target("#new-save")
    session.commit()

    after_a = bind_flow_steps(session, session.get(Flow, "flow-a"), site)
    after_b = bind_flow_steps(session, session.get(Flow, "flow-b"), site)
    assert after_a[0].target.candidates[0].value == "#new-save"
    assert after_b[0].target.candidates[0].value == "#new-save"


def test_missing_object_ref_fails_bind(session: Session) -> None:
    session.add(
        Flow(
            id="flow-x",
            tenant_id="default",
            project_id="default",
            site_id="site-1",
            name="缺对象",
            version=1,
            status="draft",
            steps=[
                {
                    "id": "click_missing",
                    "action": "click",
                    "object_id": "no-such",
                    "label": "幽灵",
                }
            ],
            auth_type="none",
        )
    )
    session.commit()
    site = session.get(Site, "site-1")
    assert site is not None
    with pytest.raises(ReplayBindError) as caught:
        bind_flow_steps(session, session.get(Flow, "flow-x"), site)
    assert "不存在的对象" in str(caught.value)


def test_resolve_unknown_object_raises() -> None:
    step = Step(id="s1", action="click", object_id="ghost")
    with pytest.raises(ObjectNotFound):
        resolve_steps_objects([step], {})


# ---------------------------------------------------------------- Spy 捕获载荷


def _spy_capture(target: dict) -> dict:
    """构造一条 spy.element 事件载荷（与执行器 _ingest_spy_event 转发口径一致）。"""
    return {
        "capture_index": 1,
        "text": "保存",
        "label": "保存",
        "target": target,
        "context": {"label": "保存", "scope": {"kind": "modal", "name": "新建款式"}},
    }


def test_spy_capture_target_validates_with_fingerprint() -> None:
    """捕获载荷的 target 部分必须能无损映射为 Target（含指纹退路）。"""
    payload = _spy_capture(
        {
            "candidates": [
                {"kind": "text", "value": "保存"},
                {"kind": "css", "value": ".modal button.save"},
            ],
            "scope": {"kind": "modal", "name": "新建款式", "css": ".modal"},
            "widget": "button",
            "panel": None,
            "trigger_css": None,
            "fingerprint": {
                "tag": "button",
                "role": "button",
                "name": "保存",
                "text": "保存",
                "section": "新建款式",
                "index": 1,
            },
        }
    )
    target = Target.model_validate(payload["target"])
    assert [c.kind for c in target.candidates] == ["text", "css"]
    assert target.fingerprint is not None
    assert target.fingerprint.name == "保存"
    assert target.fingerprint.section == "新建款式"
    assert target.scope is not None and target.scope.name == "新建款式"


def test_spy_capture_without_fingerprint_still_valid() -> None:
    """指纹可为空（元素没有语义特征）；入库仍合法，自愈退路不可用由控制台标注。"""
    payload = _spy_capture(
        {"candidates": [{"kind": "css", "value": "#submit"}], "fingerprint": None}
    )
    target = Target.model_validate(payload["target"])
    assert target.fingerprint is None


def test_spy_capture_requires_candidates() -> None:
    """没有候选的捕获不是合法对象——右键在无候选元素上应报 unsupported 而不是入库。"""
    payload = _spy_capture({"candidates": []})
    with pytest.raises(ValidationError):
        Target.model_validate(payload["target"])


def test_spy_event_types_are_known() -> None:
    """spy 事件必须落在协议 EventType 里，否则 post_events 会被 Literal 拒掉。"""
    from autotest_protocol import EventType, new_spy_element_event, new_spy_unsupported_event

    assert "spy.element" in EventType.__args__
    assert "spy.unsupported" in EventType.__args__
    event = new_spy_element_event(capture_index=1, target={"candidates": [{"kind": "css", "value": "#x"}]})
    assert event.type == "spy.element"
    event = new_spy_unsupported_event(reason="iframe 内的元素暂不支持")
    assert event.type == "spy.unsupported"
