"""自包含 HTML 报告渲染:同一份报告 dict,拼单文件 HTML。

样式与图表(SVG)全部内联,零外部依赖——离线打开图表/表格/结论完整;
截图以控制台 URL 引用(同内网可点开)。
"""

from __future__ import annotations

import html
from typing import Any

from autotest_control.domain.reports import STATUS_COLORS


def _esc(value: Any) -> str:
    return html.escape(str(value if value is not None else ""))


def _donut_svg(counts: dict[str, int]) -> str:
    total = counts.get("total") or (counts["passed"] + counts["failed"] + counts["skipped"]) or 1
    radius, stroke = 54, 16
    circumference = 2 * 3.141592653589793 * radius
    passed_ratio = counts["passed"] / total
    failed_ratio = counts["failed"] / total
    skipped_ratio = counts["skipped"] / total
    # 从 12 点方向顺时针:passed -> failed -> skipped -> 余量(非终态/未知)
    offset = 0.0
    arcs = []
    for ratio, color in (
        (passed_ratio, STATUS_COLORS["passed"]),
        (failed_ratio, STATUS_COLORS["failed"]),
        (skipped_ratio, STATUS_COLORS["skipped"]),
    ):
        if ratio <= 0:
            continue
        length = circumference * ratio
        arcs.append(
            f'<circle r="{radius}" cx="70" cy="70" fill="none" stroke="{color}" '
            f'stroke-width="{stroke}" stroke-dasharray="{length:.1f} {circumference - length:.1f}" '
            f'stroke-dashoffset="{-offset:.1f}" transform="rotate(-90 70 70)"/>'
        )
        offset += length
    center = (
        f'<text x="70" y="66" text-anchor="middle" font-size="18" fill="#1c2333">'
        f"{counts['passed']}/{total}</text>"
        '<text x="70" y="84" text-anchor="middle" font-size="10" fill="#8a93a6">通过</text>'
    )
    return (
        f'<svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="通过率">'
        f'<circle r="{radius}" cx="70" cy="70" fill="none" stroke="#eef1f6" stroke-width="{stroke}"/>'
        + "".join(arcs)
        + center
        + "</svg>"
    )


def _status_bar_svg(counts: dict[str, int]) -> str:
    total = counts.get("total") or 1
    width, height = 460, 26
    legend = []
    x = 0.0
    segments = []
    for key, color in (("passed", STATUS_COLORS["passed"]), ("failed", STATUS_COLORS["failed"]), ("skipped", STATUS_COLORS["skipped"])):
        value = counts.get(key) or 0
        if value <= 0:
            continue
        seg_w = width * value / total
        segments.append(f'<rect x="{x:.1f}" y="0" width="{seg_w:.1f}" height="{height}" fill="{color}" rx="4"/>')
        legend.append(f'<span class="lg"><i style="background:{color}"></i>{_esc(key)} {value}</span>')
        x += seg_w
    body = f'<svg viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-label="状态分布">{"".join(segments)}</svg>'
    return f'<div class="bar-block">{body}<div class="legend">{"".join(legend)}</div></div>'


def _durations_svg(durations: list[dict[str, Any]]) -> str:
    if not durations:
        return '<p class="muted">无步骤数据</p>'
    top = [d for d in durations if d.get("ms")]
    if not top:
        top = durations
    # 全部步骤画,按耗时排序取前 15,避免长流程图过高
    items = sorted(durations, key=lambda d: -(d.get("ms") or 0))[:15]
    max_ms = max((d.get("ms") or 0) for d in items) or 1
    row_h, bar_h, label_w, value_w = 24, 12, 150, 64
    width = 460
    rows = []
    for index, item in enumerate(items):
        y = index * row_h
        ms = item.get("ms") or 0
        bar_w = max(2.0, width - label_w - value_w - 16) * ms / max_ms
        color = STATUS_COLORS.get(item.get("status") or "", "#4c8bf5")
        rows.append(
            f'<text x="0" y="{y + 13}" class="dlabel">{_esc(item.get("label", "")[:18])}</text>'
            f'<rect x="{label_w}" y="{y + row_h / 2 - bar_h / 2}" width="{bar_w:.1f}" height="{bar_h}" fill="{color}" rx="3"/>'
            f'<text x="{label_w + bar_w + 6:.1f}" y="{y + 13}" class="dvalue">{ms / 1000:.1f}s</text>'
        )
    height = len(items) * row_h
    return (
        f'<svg viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" '
        f'aria-label="步骤耗时">{"".join(rows)}</svg>'
    )


_CSS = """
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; padding: 32px 40px; font: 14px/1.6 -apple-system, "Segoe UI",
  "Microsoft YaHei", sans-serif; color: #1c2333; background: #f6f8fb; }
.sheet { max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #e4e9f2;
  border-radius: 12px; padding: 28px 32px; box-shadow: 0 2px 12px rgba(28,35,51,.06); }
h1 { font-size: 20px; margin: 0 0 4px; }
h2 { font-size: 15px; margin: 28px 0 12px; color: #45506b; }
.muted { color: #8a93a6; font-size: 12px; margin: 4px 0 0; }
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px;
  font-weight: 600; color: #fff; vertical-align: 2px; }
.verdict { margin: 12px 0 0; padding: 10px 14px; border-radius: 8px;
  background: #f0f4fa; font-size: 14px; }
.cards { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 16px; }
.card { flex: 1; min-width: 120px; border: 1px solid #e4e9f2; border-radius: 10px;
  padding: 10px 14px; }
.card b { font-size: 20px; display: block; }
.card span { color: #8a93a6; font-size: 12px; }
.charts { display: flex; gap: 24px; flex-wrap: wrap; align-items: flex-start; }
.donut-block { text-align: center; }
.legend { margin-top: 6px; }
.lg { display: inline-flex; align-items: center; gap: 5px; margin-right: 12px;
  font-size: 12px; color: #45506b; }
.lg i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; }
th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #eef1f6;
  font-size: 13px; vertical-align: top; }
th { color: #8a93a6; font-weight: 600; font-size: 12px; }
td.mono { font-family: Consolas, monospace; font-size: 12px; }
.passed { color: #2f9e57; font-weight: 600; }
.failed { color: #d04545; font-weight: 600; }
.skipped { color: #c98d2f; font-weight: 600; }
a { color: #3d6fd8; text-decoration: none; }
a:hover { text-decoration: underline; }
.dlabel { font-size: 11px; fill: #45506b; }
.dvalue { font-size: 11px; fill: #8a93a6; }
footer { margin-top: 28px; color: #a6adbd; font-size: 11px; }
"""


def render_report_html(report: dict[str, Any], console_base: str) -> str:
    overview = report["overview"]
    steps = report["steps"]
    charts = report["charts"]
    status = overview["status"]
    color = STATUS_COLORS.get(status, "#8a93a6")
    counts = charts["status_counts"]
    if "total" not in counts:
        counts = {**counts, "total": overview["total_steps"]}

    step_rows = []
    for step in steps:
        shot = step.get("screenshot")
        shot_html = (
            f'<a href="{_esc(console_base)}/{_esc(shot)}" target="_blank">截图</a>' if shot else "—"
        )
        message = _esc(step["message"][:200]) if step["message"] else ""
        step_rows.append(
            f'<tr><td class="mono">{step["seq"]}</td>'
            f'<td>{_esc(step["label"])}</td>'
            f'<td class="mono">{_esc(step["action"])}</td>'
            f'<td class="{_esc(step["status"])}">{_esc(step["status"])}</td>'
            f'<td class="mono">{step["elapsed_ms"] / 1000:.1f}s</td>'
            f'<td>{message}</td><td>{shot_html}</td></tr>'
        )
    steps_table = (
        '<table><thead><tr><th>#</th><th>步骤</th><th>动作</th><th>结果</th>'
        f'<th>耗时</th><th>消息</th><th>证据</th></tr></thead><tbody>{"".join(step_rows)}</tbody></table>'
        if step_rows
        else '<p class="muted">无步骤数据</p>'
    )

    started = _esc(overview["started_at"].replace("T", " ")[:19]) if overview["started_at"] else "—"
    title = _esc(overview["flow_name"] or overview["run_id"])
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>测试报告 · {title}</title><style>{_CSS}</style></head>
<body><div class="sheet">
<h1>测试报告 · {title}
  <span class="badge" style="background:{color}">{_esc(status)}</span></h1>
<p class="muted">{_esc(overview["site_name"])} · {_esc(overview["run_kind"])} ·
  开始 {_esc(started)} · 总耗时 {_esc(overview["duration_seconds"])}s ·
  run {_esc(overview["run_id"][:8])}</p>
<p class="verdict">{_esc(overview["verdict"])}</p>

<div class="cards">
  <div class="card"><b style="color:#2f9e57">{counts.get("passed", 0)}</b><span>通过</span></div>
  <div class="card"><b style="color:#d04545">{counts.get("failed", 0)}</b><span>失败</span></div>
  <div class="card"><b style="color:#c98d2f">{counts.get("skipped", 0)}</b><span>跳过</span></div>
  <div class="card"><b>{overview["total_steps"]}</b><span>步骤总数</span></div>
</div>

<h2>图表</h2>
<div class="charts">
  <div class="donut-block">{_donut_svg(counts)}<div class="muted">通过率</div></div>
  <div>{_status_bar_svg(counts)}<div class="muted" style="margin-top:2px">状态分布</div>
    <div style="margin-top:14px">{_durations_svg(charts["step_durations"])}
    <div class="muted">步骤耗时(前 15,失败步红色)</div></div>
  </div>
</div>

<h2>步骤明细</h2>
{steps_table}

<footer>autotest-platform 自动生成 ·
  控制台 {_esc(console_base)}/runs/{_esc(overview["run_id"])} ·
  截图链接需与平台同网访问</footer>
</div></body></html>"""
