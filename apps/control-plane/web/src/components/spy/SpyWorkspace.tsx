import { Crosshair, Save, Square } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";

import { api } from "../../api/client";
import type { Credential, SpyCapture, SpyTarget } from "../../types";
import { Button, EmptyState } from "../ui";
import { SpyStartModal } from "./SpyStartModal";

type LogFn = (message: string, level?: "info" | "warn" | "error") => void;

type Props = {
  siteId: string | null;
  runId: string | null;
  credentials: Credential[];
  onLog: LogFn;
  onOpenSpyTab: (runId: string, title: string) => void;
  onObjectsChanged: () => void;
};

type EditRow = {
  capture: SpyCapture;
  key: string;
  name: string;
  /** 选中的候选下标；默认全选（按执行器给的顺序） */
  picked: Set<number>;
  saved: boolean;
  error: string;
};

const TERMINAL = new Set(["passed", "failed", "error", "cancelled"]);

function suggestKey(capture: SpyCapture): string {
  const target = capture.target;
  const section =
    target?.fingerprint?.section ||
    (target?.scope?.name ?? null) ||
    ((capture.context as { scope?: { name?: string } } | null)?.scope?.name ?? "");
  const base =
    capture.label ||
    capture.text ||
    target?.fingerprint?.label ||
    target?.fingerprint?.placeholder ||
    target?.fingerprint?.name ||
    target?.candidates?.[0]?.value ||
    "element";
  const key = section ? `${section}.${base}` : String(base);
  return key.trim().slice(0, 60) || "element";
}

function displayElement(capture: SpyCapture): string {
  const target = capture.target;
  if (target?.candidates?.length) {
    const first = target.candidates[0];
    return `${first.kind}=${first.value}`;
  }
  return capture.text || capture.label || "—";
}

function describeTarget(capture: SpyCapture): string {
  const target = capture.target;
  if (!target) return "";
  const scope = target.scope?.name;
  const hasFingerprint = target.fingerprint && Object.values(target.fingerprint).some(Boolean);
  return [scope, hasFingerprint ? "含指纹" : "无指纹（自愈退路不可用）"]
    .filter(Boolean)
    .join(" · ");
}

function toTarget(capture: SpyCapture, picked: Set<number>): SpyTarget | null {
  const target = capture.target;
  if (!target?.candidates?.length) return null;
  const candidates = target.candidates.filter((_, index) => picked.has(index));
  if (!candidates.length) return null;
  return { ...target, candidates };
}

/** Spy 工作台：轮询捕获事件攒「捕获篮」，编辑 key 后批量入库。 */
export function SpyWorkspace({
  siteId,
  runId,
  credentials,
  onLog,
  onOpenSpyTab,
  onObjectsChanged,
}: Props) {
  const [startOpen, setStartOpen] = useState(false);
  const [status, setStatus] = useState("idle");
  const [captures, setCaptures] = useState<SpyCapture[]>([]);
  const [rows, setRows] = useState<EditRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // 轮询：会话运行中每 1.5s 拉一次捕获（快照式补齐，不依赖 SSE）；
  // 到达终态后停止轮询，捕获篮保留在内存里供编辑入库。
  useEffect(() => {
    if (!siteId || !runId) return;
    let stopped = false;
    let timer = 0;
    const poll = async () => {
      let terminal = false;
      try {
        const state = await api<{ status: string; captures: SpyCapture[] }>(
          `/api/v1/sites/${siteId}/spy/${runId}`,
        );
        if (stopped) return;
        setStatus(state.status);
        setCaptures(state.captures ?? []);
        terminal = TERMINAL.has(state.status);
      } catch (err) {
        if (!stopped) {
          onLog(`同步捕获状态失败：${err instanceof Error ? err.message : String(err)}`, "error");
        }
      }
      if (!stopped && !terminal) {
        timer = window.setTimeout(poll, 1500);
      }
    };
    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [siteId, runId, onLog]);

  // 捕获 → 可编辑行：只追加新到的 capture_index，保留用户已编辑的 key/勾选
  useEffect(() => {
    setRows((prev) => {
      const seen = new Set(prev.map((row) => row.capture.capture_index));
      const added = captures
        .filter((capture) => !seen.has(capture.capture_index))
        .map<EditRow>((capture) => ({
          capture,
          key: capture.target ? suggestKey(capture) : "",
          name: capture.label || capture.text || "",
          picked: new Set((capture.target?.candidates ?? []).map((_, index) => index)),
          saved: false,
          error: "",
        }));
      return added.length ? [...prev, ...added] : prev;
    });
  }, [captures]);

  const running = !TERMINAL.has(status);

  const stopSpy = useCallback(async () => {
    if (!runId) return;
    try {
      await api(`/api/v1/recordings/${runId}/stop`, { method: "POST" });
      onLog("正在结束捕获会话…");
    } catch (err) {
      onLog(`结束捕获失败：${err instanceof Error ? err.message : String(err)}`, "error");
    }
  }, [runId, onLog]);

  const saveRows = useCallback(async () => {
    if (!siteId) return;
    const pending = rows.filter((row) => row.capture.target && !row.saved);
    const invalid = pending.filter((row) => !row.key.trim() || !toTarget(row.capture, row.picked));
    if (invalid.length) {
      setRows((prev) =>
        prev.map((row) =>
          invalid.includes(row)
            ? { ...row, error: !row.key.trim() ? "key 不能为空" : "至少勾选一个候选" }
            : row,
        ),
      );
      return;
    }
    setSaving(true);
    let savedCount = 0;
    try {
      for (const row of pending) {
        const target = toTarget(row.capture, row.picked);
        if (!target) continue;
        try {
          await api(`/api/v1/sites/${siteId}/objects`, {
            method: "POST",
            body: JSON.stringify({
              key: row.key.trim(),
              name: row.name.trim() || row.key.trim(),
              target,
            }),
          });
          savedCount += 1;
          setRows((prev) =>
            prev.map((item) =>
              item.capture.capture_index === row.capture.capture_index
                ? { ...item, saved: true, error: "" }
                : item,
            ),
          );
        } catch (err) {
          // 409 key 冲突等：行内标错，不整批失败
          const message = err instanceof Error ? err.message : String(err);
          setRows((prev) =>
            prev.map((item) =>
              item.capture.capture_index === row.capture.capture_index
                ? { ...item, error: message }
                : item,
            ),
          );
        }
      }
      if (savedCount) {
        onLog(`已入库 ${savedCount} 个对象`);
        onObjectsChanged();
      }
    } finally {
      setSaving(false);
    }
  }, [siteId, rows, onLog, onObjectsChanged]);

  const captureCount = rows.filter((row) => row.capture.target).length;
  const pendingCount = rows.filter((row) => row.capture.target && !row.saved).length;

  const statusText = useMemo(() => {
    if (!runId) return "未开始";
    if (status === "queued") return "等待执行器领取…";
    if (status === "leased") return "执行器已领取，正在启动浏览器…";
    if (status === "running") return "捕获中：在浏览器里右键元素";
    if (status === "passed") return "会话已结束";
    if (status === "failed") return "会话失败";
    return status;
  }, [runId, status]);

  const updateRow = (index: number, patch: Partial<EditRow>) => {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const toggleCandidate = (index: number, candidateIndex: number, checked: boolean) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const next = new Set(row.picked);
        if (checked) next.add(candidateIndex);
        else next.delete(candidateIndex);
        return { ...row, picked: next };
      }),
    );
  };

  if (!siteId) {
    return <EmptyState>先在顶栏选择站点，再开始对象捕获。</EmptyState>;
  }

  if (!runId) {
    return (
      <div className="spy-empty">
        <EmptyState>对象捕获尚未开始。点下面按钮，浏览器打开后在页面里右键捕获元素。</EmptyState>
        <div className="spy-empty-actions">
          <Button variant="go" onClick={() => setStartOpen(true)}>
            <Crosshair size={13} strokeWidth={2} aria-hidden />
            开始捕获
          </Button>
        </div>
        <SpyStartModal
          open={startOpen}
          onClose={() => setStartOpen(false)}
          siteId={siteId}
          credentials={credentials}
          onLog={onLog}
          onStarted={(startedRunId) => onOpenSpyTab(startedRunId, "对象捕获")}
        />
      </div>
    );
  }

  return (
    <div className="spy-workspace">
      <header className="record-live-header spy-header">
        <div className="record-live-title">
          <Crosshair size={15} strokeWidth={2} aria-hidden />
          <span>对象捕获</span>
          <span className="record-live-badge">{statusText}</span>
        </div>
        <div className="record-live-actions">
          {running ? (
            <Button variant="warn" onClick={() => void stopSpy()}>
              <Square size={12} strokeWidth={2} aria-hidden />
              停止
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setStartOpen(true)}>
              再来一次
            </Button>
          )}
        </div>
      </header>

      <p className="record-live-hint muted">
        悬停查看高亮，右键捕获元素；捕获篮在停止后仍可编辑。刷新页面会丢掉未入库的捕获。
      </p>

      <div className="record-live-section-head">
        <span className="record-live-section-title">捕获篮</span>
        <span className="record-live-count">{captureCount} 个元素</span>
      </div>

      <div className="record-live-grid-wrap spy-grid-wrap">
        {rows.length === 0 ? (
          <EmptyState>还没有捕获。在浏览器里右键页面元素试试。</EmptyState>
        ) : (
          <table className="record-live-grid">
            <thead>
              <tr>
                <th className="col-item">#</th>
                <th className="col-object">元素</th>
                <th className="col-input">key</th>
                <th className="col-desc">说明</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const capture = row.capture;
                const unsupported = !capture.target;
                return (
                  <Fragment key={capture.capture_index}>
                    <tr
                      className={`record-live-row${selectedRow === index ? " selected" : ""}`}
                      onClick={() => setSelectedRow(selectedRow === index ? null : index)}
                    >
                      <td className="col-item mono">{capture.capture_index}</td>
                      <td className="col-object mono" title={displayElement(capture)}>
                        {unsupported ? "（不可捕获）" : displayElement(capture)}
                      </td>
                      <td className="col-input mono" title={row.key}>
                        {row.saved ? "已入库" : unsupported ? "—" : row.key}
                      </td>
                      <td className="col-desc" title={row.error || describeTarget(capture)}>
                        {row.error ? (
                          <span className="spy-row-error">{row.error}</span>
                        ) : unsupported ? (
                          capture.reason || "不支持"
                        ) : (
                          describeTarget(capture)
                        )}
                      </td>
                    </tr>
                    {selectedRow === index && !unsupported && !row.saved ? (
                      <tr className="spy-editor-row">
                        <td colSpan={4}>
                          <div className="spy-editor">
                            <div className="spy-editor-fields">
                              <label className="field">
                                <span>key（站点内唯一）</span>
                                <input
                                  className="spy-input"
                                  value={row.key}
                                  onChange={(event) => updateRow(index, { key: event.target.value, error: "" })}
                                />
                              </label>
                              <label className="field">
                                <span>名称</span>
                                <input
                                  className="spy-input"
                                  value={row.name}
                                  onChange={(event) => updateRow(index, { name: event.target.value })}
                                />
                              </label>
                            </div>
                            <div className="spy-candidates">
                              {(capture.target?.candidates ?? []).map((candidate, ci) => (
                                <label key={ci} className="check">
                                  <input
                                    type="checkbox"
                                    checked={row.picked.has(ci)}
                                    onChange={(event) => toggleCandidate(index, ci, event.target.checked)}
                                  />
                                  <span className="mono">
                                    {candidate.kind}={candidate.value}
                                    {candidate.name ? ` name=${candidate.name}` : ""}
                                  </span>
                                </label>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <footer className="record-live-foot">
        <Button variant="go" disabled={saving || pendingCount === 0} onClick={() => void saveRows()}>
          <Save size={13} strokeWidth={2} aria-hidden />
          {saving ? "正在入库…" : `批量入库（${pendingCount}）`}
        </Button>
        <span className="muted">key 冲突或校验失败的行会单独标错，不影响其余入库。</span>
      </footer>

      <SpyStartModal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        siteId={siteId}
        credentials={credentials}
        onLog={onLog}
        onStarted={(startedRunId) => onOpenSpyTab(startedRunId, "对象捕获")}
      />
    </div>
  );
}
