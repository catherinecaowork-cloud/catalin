"""运行事件。

成败结论由执行器在事件里直接给出，平台不从日志文本里用正则猜——
那条路会随每个新接入的站点而破。
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

EventType = Literal[
    "run.start",
    "step.start",
    "step.end",
    "request",
    "probe.alert",
    "assert",
    "artifact",
    "log",
    "record.progress",
    "record.action",
    "spy.element",
    "spy.unsupported",
    "observe.snapshot",
    "run.end",
]


class Event(BaseModel):
    type: EventType
    ts: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    # 由控制面接收时赋值，用于断线重连后补齐
    seq: int | None = None
    data: dict[str, Any] = {}


def new_event(type_: EventType, **data: Any) -> Event:
    return Event(type=type_, data=data)


def new_observe_snapshot_event(**data: Any) -> Event:
    """Worker 上报脱敏页面观察快照（字段库存，不是 HTML）。"""
    return new_event("observe.snapshot", **data)


def new_record_action_event(**data: Any) -> Event:
    """Worker 上报单条浏览器录制动作（click/fill/choose）。"""
    return new_event("record.action", **data)


def new_spy_element_event(**data: Any) -> Event:
    """Worker 上报一次对象捕获：候选定位 + 语义指纹 + 所在浮层。"""
    return new_event("spy.element", **data)


def new_spy_unsupported_event(**data: Any) -> Event:
    """Worker 上报一次无法捕获的元素（iframe / canvas），附原因。"""
    return new_event("spy.unsupported", **data)
