import { Boxes, CircleDot, Clock, History, Layers, ListChecks, Play } from "lucide-react";

import { useHistoryContext } from "../../context/HistoryContext";
import { useRecordContext } from "../../context/RecordContext";
import { useRunContext } from "../../context/RunContext";
import { PORTAL_MODULES, type PortalModuleId } from "../../portal";
import type { Flow } from "../../types";

type Resume = {
  title: string;
  onOpen: () => void;
};

type Props = {
  objectCount: number;
  onOpenRecord: () => void;
  onOpenModule: (module: PortalModuleId) => void;
  onOpenRunRecord: (runId: string, title: string) => void;
  recordResume: Resume | null;
};

const MODULE_ICONS = {
  flows: ListChecks,
  suites: Layers,
  objects: Boxes,
  runs: History,
} as const;

function draftHint(flows: Flow[]): string | null {
  const drafts = flows.filter((flow) => flow.status === "draft");
  if (drafts.length === 0) return null;
  if (drafts.length === 1) return `含 ${drafts[0].name} 草稿`;
  const shown = drafts
    .slice(0, 2)
    .map((flow) => flow.name)
    .join("、");
  if (drafts.length === 2) return `含 ${shown} 草稿`;
  return `含 ${shown} 等 ${drafts.length} 条草稿`;
}

export function StartPage({
  objectCount,
  onOpenRecord,
  onOpenModule,
  onOpenRunRecord,
  recordResume,
}: Props) {
  const history = useHistoryContext();
  const run = useRunContext();
  const record = useRecordContext();
  const recent = history.runs.slice(0, 8);
  const hasSite = Boolean(run.siteId);
  const flowCount = run.flows.length;
  const showResume = Boolean(recordResume && record.stage !== "idle");

  const counts: Record<PortalModuleId, number> = {
    flows: flowCount,
    suites: run.suites.length,
    objects: objectCount,
    runs: history.runs.length,
  };
  const flowDetail = draftHint(run.flows);

  const nextStep = !hasSite
    ? {
        title: "先选环境",
        desc: "在顶栏选择或添加站点后，才能看到用例。",
        primary: { label: "管理环境", onClick: onOpenRecord },
        secondary: null as { label: string; onClick: () => void } | null,
      }
    : flowCount === 0
      ? {
          title: "录一条用例",
          desc: "当前环境还没有脚本。用顶栏「录制」抓取步骤，保存后会出现在测试用例。",
          primary: { label: "开始录制", onClick: onOpenRecord },
          secondary: { label: "查看运行记录", onClick: () => onOpenModule("runs") },
        }
      : {
          title: "运行或继续录制",
          desc: `已有 ${flowCount} 条流程。进入测试用例后选中，再点「运行所选」，或继续录新脚本。`,
          primary: { label: "打开运行", onClick: () => onOpenModule("flows") },
          secondary: { label: "录制", onClick: onOpenRecord },
        };

  return (
    <div className="editor-empty start-page portal-home">
      <div className="start-page-hero">
        <div className="start-page-brand">
          <img className="start-page-brand-mark" src="/favicon.svg" width={28} height={28} alt="" />
          <div className="portal-title-line">
            <h2>Catalin</h2>
            <span className="portal-title-slash" aria-hidden>
              /
            </span>
            <p className="muted">自动化测试工作台</p>
            <span className="portal-mark">模块门户</span>
          </div>
        </div>
      </div>

      <div className="portal-cards">
        {PORTAL_MODULES.map((item) => {
          const Icon = MODULE_ICONS[item.id];
          const detail = item.id === "flows" ? flowDetail : null;
          return (
            <button
              key={item.id}
              type="button"
              className="portal-card"
              onClick={() => onOpenModule(item.id)}
            >
              <span className="portal-card-name">
                <Icon size={14} strokeWidth={2} aria-hidden />
                {item.label}
              </span>
              <span className="portal-card-count">{counts[item.id]}</span>
              {detail ? <span className="portal-card-detail">{detail}</span> : null}
              <span className="portal-card-enter">进入 →</span>
            </button>
          );
        })}
      </div>

      <div className="portal-home-split">
        <section className="start-next" aria-label="下一步">
          <div className="start-next-copy">
            <h3>{nextStep.title}</h3>
            <p>{nextStep.desc}</p>
          </div>
          <div className="start-next-actions">
            <button type="button" className="start-cta primary" onClick={nextStep.primary.onClick}>
              {nextStep.primary.label === "开始录制" || nextStep.primary.label === "管理环境" ? (
                <CircleDot size={14} strokeWidth={2} aria-hidden />
              ) : (
                <Play size={14} strokeWidth={2} aria-hidden />
              )}
              {nextStep.primary.label}
            </button>
            {nextStep.secondary ? (
              <button type="button" className="start-cta ghost" onClick={nextStep.secondary.onClick}>
                {nextStep.secondary.label === "录制" ? (
                  <CircleDot size={14} strokeWidth={2} aria-hidden />
                ) : (
                  <Clock size={14} strokeWidth={2} aria-hidden />
                )}
                {nextStep.secondary.label}
              </button>
            ) : null}
            {showResume && recordResume ? (
              <button type="button" className="start-cta ghost" onClick={recordResume.onOpen}>
                {recordResume.title}
              </button>
            ) : null}
          </div>
        </section>

        <section className="start-recent" aria-label="最近运行">
          <div className="start-recent-head">
            <h4>最近运行</h4>
            <button type="button" className="start-recent-more" onClick={() => onOpenModule("runs")}>
              全部记录
            </button>
          </div>

          {!hasSite ? (
            <p className="start-recent-empty">选择环境后显示本站点最近运行。</p>
          ) : history.loading && recent.length === 0 ? (
            <p className="start-recent-empty">加载中…</p>
          ) : recent.length === 0 ? (
            <p className="start-recent-empty">还没有运行记录。进入测试用例，从执行区启动回放。</p>
          ) : (
            <div className="start-recent-list">
              <div className="start-recent-cols" aria-hidden>
                <span>状态</span>
                <span>类型</span>
                <span>时间</span>
                <span>耗时</span>
              </div>
              <ul>
                {recent.map((item) => {
                  const time = new Date(item.created_at).toLocaleString("zh-CN", { hour12: false });
                  const dur = item.duration_seconds ? `${item.duration_seconds.toFixed(1)}s` : "—";
                  const busy = history.isBusy(item);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="start-recent-row"
                        disabled={busy}
                        onClick={() => onOpenRunRecord(item.id, `运行 ${item.id.slice(0, 8)}`)}
                      >
                        <span className={`start-recent-status status-${item.status}`}>
                          {history.statusText(item.status)}
                        </span>
                        <span className="start-recent-kind">{history.kindText(item.kind)}</span>
                        <span className="start-recent-time">{time}</span>
                        <span className="start-recent-dur">{dur}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
