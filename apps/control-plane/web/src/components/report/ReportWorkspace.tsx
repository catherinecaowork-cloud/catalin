import { BarChart3, Download } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "../../api/client";
import type { ReportData, ReportStep, RunRecord } from "../../types";
import { Button, EmptyState, Select } from "../ui";

const STATUS_COLORS: Record<string, string> = {
  passed: "#3fb96f",
  failed: "#e05252",
  error: "#e05252",
  timeout: "#e05252",
  skipped: "#f0ad4e",
};

type LogFn = (message: string, level?: "info" | "warn" | "error") => void;

type Props = {
  onLog: LogFn;
};

function kindText(kind: string) {
  return (
    { replay: "回放", record: "录制", inspect: "踩点", spy: "对象捕获", api: "接口" }[kind] ?? kind
  );
}

function statusText(status: string) {
  return (
    {
      passed: "通过",
      failed: "失败",
      error: "异常",
      queued: "排队",
      leased: "已领取",
      running: "运行中",
      skipped: "跳过",
    }[status] ?? status
  );
}

function Donut({ counts }: { counts: ReportData["charts"]["status_counts"] }) {
  const total = counts.total ?? counts.passed + counts.failed + counts.skipped;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = total || 1;
  const segments: Array<{ ratio: number; color: string }> = [
    { ratio: counts.passed / safeTotal, color: STATUS_COLORS.passed },
    { ratio: counts.failed / safeTotal, color: STATUS_COLORS.failed },
    { ratio: counts.skipped / safeTotal, color: STATUS_COLORS.skipped },
  ];
  let offset = 0;
  const arcs = segments
    .filter((s) => s.ratio > 0)
    .map((s) => {
      const length = circumference * s.ratio;
      const dashOffset = -offset;
      offset += length;
      return (
        <circle
          key={s.color}
          r={radius}
          cx={70}
          cy={70}
          fill="none"
          stroke={s.color}
          strokeWidth={16}
          strokeDasharray={`${length.toFixed(1)} ${(circumference - length).toFixed(1)}`}
          strokeDashoffset={dashOffset.toFixed(1)}
          transform="rotate(-90 70 70)"
        />
      );
    });
  return (
    <div className="report-donut">
      <svg viewBox="0 0 140 140" width={140} height={140} role="img" aria-label="通过率">
        <circle r={radius} cx={70} cy={70} fill="none" stroke="var(--border)" strokeWidth={16} />
        {arcs}
        <text x={70} y={66} textAnchor="middle" fontSize={18} fill="var(--text)">
          {counts.passed}/{total}
        </text>
        <text x={70} y={84} textAnchor="middle" fontSize={10} fill="var(--muted)">
          通过
        </text>
      </svg>
      <p className="report-chart-cap muted">通过率</p>
    </div>
  );
}

function StatusBar({ counts }: { counts: ReportData["charts"]["status_counts"] }) {
  const total = counts.total ?? counts.passed + counts.failed + counts.skipped;
  const safeTotal = total || 1;
  const items = [
    { key: "passed", value: counts.passed, color: STATUS_COLORS.passed, text: "通过" },
    { key: "failed", value: counts.failed, color: STATUS_COLORS.failed, text: "失败" },
    { key: "skipped", value: counts.skipped, color: STATUS_COLORS.skipped, text: "跳过" },
  ];
  return (
    <div className="report-block">
      <svg viewBox="0 0 460 26" width="100%" height={26} preserveAspectRatio="none" role="img" aria-label="状态分布">
        {(() => {
          let x = 0;
          return items
            .filter((i) => i.value > 0)
            .map((i) => {
              const w = (460 * i.value) / safeTotal;
              const rect = (
                <rect key={i.key} x={x.toFixed(1)} y={0} width={w.toFixed(1)} height={26} fill={i.color} rx={4} />
              );
              x += w;
              return rect;
            });
        })()}
      </svg>
      <div className="report-legend">
        {items.map((i) => (
          <span key={i.key} className="lg">
            <i style={{ background: i.color }} />
            {i.text} {i.value}
          </span>
        ))}
      </div>
      <p className="report-chart-cap muted">状态分布</p>
    </div>
  );
}

function Durations({ items }: { items: ReportData["charts"]["step_durations"] }) {
  const top = useMemo(
    () => [...items].sort((a, b) => b.ms - a.ms).slice(0, 15),
    [items],
  );
  if (!top.length) return null;
  const maxMs = Math.max(...top.map((i) => i.ms), 1);
  const rowH = 22;
  const labelW = 150;
  const valueW = 52;
  const width = 460;
  return (
    <div className="report-block">
      <svg
        viewBox={`0 0 ${width} ${top.length * rowH}`}
        width="100%"
        height={top.length * rowH}
        role="img"
        aria-label="步骤耗时"
      >
        {top.map((item, index) => {
          const y = index * rowH;
          const barW = Math.max(2, (width - labelW - valueW - 12) * (item.ms / maxMs));
          const color = STATUS_COLORS[item.status] ?? "var(--c-run)";
          return (
            <g key={`${item.label}-${index}`}>
              <text x={0} y={y + 14} className="report-dlabel" fontSize={11}>
                {item.label.slice(0, 18)}
              </text>
              <rect
                x={labelW}
                y={y + rowH / 2 - 6}
                width={barW}
                height={12}
                fill={color}
                rx={3}
              />
              <text x={labelW + barW + 6} y={y + 14} className="report-dvalue" fontSize={11}>
                {(item.ms / 1000).toFixed(1)}s
              </text>
            </g>
          );
        })}
      </svg>
      <p className="report-chart-cap muted">步骤耗时(前 15,失败步红色)</p>
    </div>
  );
}

function StepTable({ steps }: { steps: ReportStep[] }) {
  if (!steps.length) return <EmptyState>无步骤数据</EmptyState>;
  return (
    <div className="report-grid-wrap">
      <table className="record-live-grid report-grid">
        <thead>
          <tr>
            <th className="col-item">#</th>
            <th className="col-object">步骤</th>
            <th className="col-input">动作</th>
            <th className="col-desc">结果</th>
            <th className="col-input">耗时</th>
            <th className="col-desc">消息</th>
            <th className="col-item">证据</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step) => (
            <tr key={step.seq} className="record-live-row">
              <td className="col-item mono">{step.seq}</td>
              <td className="col-object mono" title={step.label}>
                {step.label}
              </td>
              <td className="col-input mono">{step.action}</td>
              <td className="col-desc">
                <span className={`report-status ${step.status}`}>{statusText(step.status)}</span>
              </td>
              <td className="col-input mono">{(step.elapsed_ms / 1000).toFixed(1)}s</td>
              <td className="col-desc" title={step.message}>
                {step.message.slice(0, 120)}
              </td>
              <td className="col-item">
                {step.screenshot ? (
                  <a href={step.screenshot} target="_blank" rel="noreferrer">
                    截图
                  </a>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 报告模块:选一次运行 → 摘要 + 图表 + 步骤表 + 导出自包含 HTML。 */
export function ReportWorkspace({ onLog }: Props) {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void api<RunRecord[]>("/api/v1/runs?limit=100")
      .then((rows) => {
        const usable = rows.filter((r) => ["passed", "failed", "error"].includes(r.status));
        setRuns(usable);
        if (usable.length && !selectedRunId) setSelectedRunId(usable[0].id);
      })
      .catch((err) => onLog(`加载运行列表失败:${err instanceof Error ? err.message : String(err)}`, "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedRunId) {
      setReport(null);
      return;
    }
    setLoading(true);
    void api<ReportData>(`/api/v1/reports/${selectedRunId}`)
      .then(setReport)
      .catch((err) => {
        setReport(null);
        onLog(`加载报告失败:${err instanceof Error ? err.message : String(err)}`, "error");
      })
      .finally(() => setLoading(false));
  }, [selectedRunId, onLog]);

  const exportReport = useCallback(() => {
    if (!selectedRunId) return;
    window.open(`/api/v1/reports/${selectedRunId}/export`, "_blank");
  }, [selectedRunId]);

  if (!runs.length) {
    return <EmptyState>还没有已结束的运行,先跑一条流程再来生成报告。</EmptyState>;
  }

  const overview = report?.overview;

  return (
    <div className="report-workspace">
      <header className="report-toolbar">
        <BarChart3 size={15} strokeWidth={2} aria-hidden className="report-title-icon" />
        <span className="report-title">测试报告</span>
        <Select
          className="report-run-select"
          value={selectedRunId}
          onChange={(event) => setSelectedRunId(event.target.value)}
          aria-label="选择运行"
        >
          {runs.map((run) => (
            <option key={run.id} value={run.id}>
              {new Date(run.created_at).toLocaleString("zh-CN", { hour12: false })} ·{" "}
              {kindText(run.kind)} · {statusText(run.status)}
            </option>
          ))}
        </Select>
        <Button variant="go" disabled={!report} onClick={exportReport}>
          <Download size={13} strokeWidth={2} aria-hidden />
          导出 HTML
        </Button>
      </header>

      {loading || !overview ? (
        <EmptyState>{loading ? "生成报告中…" : "选择一次运行查看报告"}</EmptyState>
      ) : (
        <>
          <p className="report-verdict">
            <span className={`report-status-badge ${overview.status}`}>
              {statusText(overview.status)}
            </span>
            {overview.verdict}
          </p>
          <p className="muted report-meta">
            {overview.site_name} · {overview.run_kind} ·{" "}
            {overview.started_at.replace("T", " ").slice(0, 19)} · 总耗时{" "}
            {overview.duration_seconds}s · run {overview.run_id.slice(0, 8)}
          </p>

          <div className="report-cards">
            <div className="report-card">
              <b style={{ color: "#2f9e57" }}>{overview.counts.passed}</b>
              <span>通过</span>
            </div>
            <div className="report-card">
              <b style={{ color: "#d04545" }}>{overview.counts.failed}</b>
              <span>失败</span>
            </div>
            <div className="report-card">
              <b style={{ color: "#c98d2f" }}>{overview.counts.skipped}</b>
              <span>跳过</span>
            </div>
            <div className="report-card">
              <b>{overview.total_steps}</b>
              <span>步骤总数</span>
            </div>
          </div>

          <div className="report-charts">
            <Donut counts={report.charts.status_counts} />
            <div className="report-charts-col">
              <StatusBar counts={report.charts.status_counts} />
              <Durations items={report.charts.step_durations} />
            </div>
          </div>

          <h3 className="report-section-title">步骤明细</h3>
          <StepTable steps={report.steps} />
        </>
      )}
    </div>
  );
}
