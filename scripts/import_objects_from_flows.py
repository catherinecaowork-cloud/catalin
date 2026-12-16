"""从现有流程批量导入对象库。

扫站点的流程步骤,把带 target 的步骤(候选 + 语义指纹已在录制时保存)
去重后自动生成对象——把「采集」和「入库」之间的手动断点接上。

- 只导入业务流程(默认跳过「冒烟 ·」导航流程,--include-smoke 带上)
- 去重:首选候选 (kind, value) 相同视为同一元素
- key:按 label 提取「弹窗名.字段名」,非法字符归一
- 重复 key 加序号;已存在的对象(同 key)跳过

用法: python scripts/import_objects_from_flows.py [--include-smoke] [--dry-run]
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

from atp_http import control_client  # noqa: E402

SERVER = "http://127.0.0.1:8910"
SMOKE_PREFIX = "冒烟 · "


def suggest_key(label: str, fallback: str) -> str:
    """label 形如 点击「新增」 / 在「新增」弹窗：点击「款名」/ 填写「款式编码」。"""
    text = label or fallback or "element"
    section = None
    m = re.search(r"在「([^」]+)」(?:弹窗|抽屉|下拉)", text)
    if m:
        section = m.group(1)
    leafs = re.findall(r"「([^」]+)」", text)
    leaf = leafs[-1] if leafs else text
    key = f"{section}.{leaf}" if section and section != leaf else leaf
    key = re.sub(r"[^\w.\u4e00-\u9fff-]+", "_", key).strip("_")
    return key[:60] or "element"


def primary_of(target: dict) -> tuple[str, str]:
    cands = target.get("candidates") or []
    if cands:
        first = cands[0]
        return (str(first.get("kind")), str(first.get("value")))
    return ("none", "")


def main() -> int:
    include_smoke = "--include-smoke" in sys.argv
    dry_run = "--dry-run" in sys.argv

    client = control_client(SERVER, timeout=30)
    sites = client.get("/api/v1/sites").raise_for_status().json()
    flows = client.get("/api/v1/flows").raise_for_status().json()

    for site in sites:
        site_flows = [f for f in flows if f["site_id"] == site["id"]]
        business = [f for f in site_flows if not f["name"].startswith(SMOKE_PREFIX)]
        smoke = [f for f in site_flows if f["name"].startswith(SMOKE_PREFIX)]
        picked = business + (smoke if include_smoke else [])
        if not picked:
            continue

        existing = {
            o["key"]
            for o in client.get(f"/api/v1/sites/{site['id']}/objects").raise_for_status().json()
        }
        seen_primaries: set[tuple[str, str]] = set()
        proposals: list[dict] = []

        for flow in picked:
            for step in flow.get("steps") or []:
                target = step.get("target")
                if not target or not target.get("candidates"):
                    continue
                if step.get("action") in ("goto", "waitFor", "assert", "screenshot", "pageHealth"):
                    continue
                primary = primary_of(target)
                if primary in seen_primaries:
                    continue
                seen_primaries.add(primary)
                label = str(step.get("label") or "")
                key = suggest_key(label, primary[1])
                base, index = key, 2
                while key in existing or any(p["key"] == key for p in proposals):
                    key = f"{base}_{index}"
                    index += 1
                proposals.append(
                    {
                        "key": key,
                        "name": label or key,
                        "target": target,
                        "from_flow": flow["name"],
                    }
                )

        print(f"{site['name']}: 扫 {len(picked)} 条流程,提议 {len(proposals)} 个对象")
        if dry_run:
            for p in proposals[:20]:
                fp = "有" if p["target"].get("fingerprint") else "无"
                print(f"  {p['key']} <- {p['from_flow']} (指纹:{fp})")
            continue
        created = 0
        for p in proposals:
            try:
                client.post(
                    f"/api/v1/sites/{site['id']}/objects",
                    json={"key": p["key"], "name": p["name"], "target": p["target"]},
                ).raise_for_status()
                created += 1
            except Exception as exc:  # noqa: BLE001
                print(f"  跳过 {p['key']}: {exc}")
        print(f"  已入库 {created} 个")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
