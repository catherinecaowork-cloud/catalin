import { Crosshair, FolderInput, RefreshCw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { useHistoryContext } from "../../context/HistoryContext";
import { useRunContext } from "../../context/RunContext";
import type { useObjects } from "../../hooks/useObjects";
import { PORTAL_MODULES, portalModuleLabel, type PortalModuleId } from "../../portal";
import type { Flow, Suite, UiObject } from "../../types";
import { flowListSub, isConfirmedFlow } from "../../utils/flow";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { ConfirmModal } from "../patterns/ConfirmModal";
import { FlowExplorerContextMenu } from "../patterns/FlowExplorerContextMenu";
import { FlowSetupModal } from "../patterns/FlowSetupModal";
import { ExplorerTree, type ExplorerNode } from "../patterns/ExplorerTree";
import { PromptModal } from "../patterns/PromptModal";
import { EmptyState } from "../ui";
import { DeleteFlowModal } from "../run/DeleteFlowModal";
import { ImportFlowsModal } from "../run/ImportFlowsModal";
import { RunSidebarFootActions } from "../run/RunSidebar";

type Props = {
  module: PortalModuleId;
  onOpenRun: (runId: string, title: string, headed: boolean) => void;
  onRefreshWorkers: () => void;
  onOpenSpy: () => void;
  objectsState: ReturnType<typeof useObjects>;
};

export function PortalModule({ module, onOpenRun, onRefreshWorkers, onOpenSpy, objectsState }: Props) {
  const ctx = useRunContext();
  const history = useHistoryContext();
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Flow | null>(null);
  const [filter, setFilter] = useState("");
  const [contextMenu, setContextMenu] = useState<
    | { kind: "flow"; flow: Flow; x: number; y: number }
    | { kind: "suite"; suite: Suite; x: number; y: number }
    | { kind: "object"; object: UiObject; x: number; y: number }
    | null
  >(null);
  const [setupModalFlow, setSetupModalFlow] = useState<Flow | null>(null);
  const [renameTarget, setRenameTarget] = useState<
    { kind: "flow"; flow: Flow } | { kind: "suite"; suite: Suite } | { kind: "object"; object: UiObject } | null
  >(null);
  const { ask, confirmProps } = useConfirmDialog();

  const picked = history.selected.size;
  const label = portalModuleLabel(module);

  const nodes = useMemo((): ExplorerNode[] => {
    const SMOKE_PREFIX = "冒烟 · ";
    const plainFlows: Flow[] = [];
    const smokeRoot = new Map<string, Map<string, Flow[]>>();
    for (const flow of ctx.flows) {
      if (!flow.name.startsWith(SMOKE_PREFIX)) {
        plainFlows.push(flow);
        continue;
      }
      const segments = flow.name.slice(SMOKE_PREFIX.length).split(/\s*>\s*/);
      if (segments.length < 2) {
        plainFlows.push(flow);
        continue;
      }
      const moduleName = segments[0];
      const rest = segments.slice(1);
      const sub = rest.length > 1 ? rest.slice(0, -1).join(" > ") : "";
      const leafName = rest[rest.length - 1];
      if (!smokeRoot.has(moduleName)) smokeRoot.set(moduleName, new Map());
      const subMap = smokeRoot.get(moduleName)!;
      const key = sub || "";
      if (!subMap.has(key)) subMap.set(key, []);
      subMap.get(key)!.push({ ...flow, name: leafName });
    }

    const flowNode = (flow: Flow): ExplorerNode => ({
      id: flow.id,
      kind: "flow",
      label: flow.name,
      sub: flowListSub(flow, ctx.flows),
      selected: flow.id === ctx.selectedFlowId,
      markColor: "var(--c-run)",
      pick: isConfirmedFlow(flow) ? (
        <input
          type="checkbox"
          className="pick"
          checked={ctx.selectedPicks.has(flow.id)}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => ctx.togglePick(flow.id, event.target.checked)}
        />
      ) : undefined,
      onSelect: () => {
        ctx.setSelectedFlowId(flow.id);
        ctx.onLog(`选中流程 ${flow.name}`);
      },
      onContextMenu: (event) => {
        ctx.setSelectedFlowId(flow.id);
        setContextMenu({ kind: "flow", flow, x: event.clientX, y: event.clientY });
      },
    });

    const flowNodes: ExplorerNode[] = plainFlows.map(flowNode);

    const smokeFolder: ExplorerNode | null = smokeRoot.size
      ? {
          id: "folder-smoke",
          kind: "folder",
          label: "冒烟",
          sub: `${ctx.flows.filter((f) => f.name.startsWith(SMOKE_PREFIX)).length} 条`,
          children: Array.from(smokeRoot.entries()).map(([moduleName, subMap]) => {
            const direct = subMap.get("") ?? [];
            const nested = Array.from(subMap.entries())
              .filter(([subName]) => subName !== "")
              .map(([subName, flows]) => ({
                id: `smoke-${moduleName}-${subName}`,
                kind: "folder" as const,
                label: subName,
                sub: `${flows.length} 条`,
                children: flows.map(flowNode),
              }));
            return {
              id: `smoke-${moduleName}`,
              kind: "folder" as const,
              label: moduleName,
              sub: direct.length
                ? `${direct.length + nested.reduce((n, f) => n + f.children.length, 0)} 条`
                : `${nested.reduce((n, f) => n + f.children.length, 0)} 条`,
              children: [
                ...(direct.length
                  ? [
                      {
                        id: `smoke-${moduleName}-direct`,
                        kind: "folder" as const,
                        label: moduleName,
                        children: direct.map(flowNode),
                      },
                    ]
                  : []),
                ...nested,
              ],
            };
          }),
        }
      : null;

    const suiteNodes: ExplorerNode[] = ctx.suites.map((suite) => ({
      id: suite.id,
      kind: "suite",
      label: suite.name,
      sub: `${(suite.flow_ids ?? []).length} 条`,
      selected: ctx.selectedSuiteId === suite.id,
      markColor: "var(--c-record)",
      onSelect: () => {
        ctx.selectSuite(suite.id);
      },
      onContextMenu: (event) => {
        ctx.selectSuite(suite.id);
        setContextMenu({ kind: "suite", suite, x: event.clientX, y: event.clientY });
      },
    }));

    const runNodes: ExplorerNode[] = history.runs.map((run) => {
      const busy = history.isBusy(run);
      const time = new Date(run.created_at).toLocaleString("zh-CN", { hour12: false });
      const dur = run.duration_seconds ? `${run.duration_seconds.toFixed(1)}s` : "";
      return {
        id: run.id,
        kind: "run" as const,
        label: `${history.kindText(run.kind)} · ${history.statusText(run.status)}`,
        sub: `${time} ${dur}`.trim(),
        markColor: "var(--c-history)",
        selected: history.selected.has(run.id),
        disabled: busy,
        onSelect: (event) => {
          const additive = Boolean(event?.ctrlKey || event?.metaKey);
          const range = Boolean(event?.shiftKey);
          history.selectRun(run.id, { additive, range });
          if (!additive && !range) {
            onOpenRun(run.id, `运行 ${run.id.slice(0, 8)}`, false);
          }
        },
      };
    });

    const objectNodes: ExplorerNode[] = objectsState.objects.map((object) => ({
      id: object.id,
      kind: "object",
      label: object.name,
      sub: object.key,
      markColor: "var(--c-site)",
      onContextMenu: (event) => {
        setContextMenu({ kind: "object", object, x: event.clientX, y: event.clientY });
      },
    }));

    return [
      {
        id: "folder-flows",
        kind: "folder",
        label: "测试用例",
        children: smokeFolder ? [...flowNodes, smokeFolder] : flowNodes,
      },
      { id: "folder-suites", kind: "folder", label: "套件", children: suiteNodes },
      {
        id: "folder-objects",
        kind: "folder",
        label: "对象库",
        sub: objectNodes.length ? String(objectNodes.length) : undefined,
        children: objectNodes,
      },
      {
        id: "folder-runs",
        kind: "folder",
        label: "运行记录",
        sub: picked ? `${runNodes.length} · 已选 ${picked}` : String(runNodes.length),
        children: runNodes,
      },
    ];
  }, [ctx, history, objectsState.objects, onOpenRun, picked]);

  const folderId = PORTAL_MODULES.find((item) => item.id === module)?.folderId ?? "";
  const categoryNodes = nodes.find((node) => node.id === folderId)?.children ?? [];

  const filterActions =
    module === "flows" ? (
      <button
        type="button"
        className="explorer-icon-btn"
        title="从其他环境导入"
        aria-label="从其他环境导入"
        onClick={() => setImportOpen(true)}
      >
        <FolderInput size={14} strokeWidth={2} aria-hidden />
      </button>
    ) : module === "objects" ? (
      <button
        type="button"
        className="explorer-icon-btn"
        title="捕获对象入库（开窗右键捕获）"
        aria-label="捕获对象入库"
        onClick={onOpenSpy}
      >
        <Crosshair size={14} strokeWidth={2} aria-hidden />
      </button>
    ) : module === "runs" ? (
      <>
        <button
          type="button"
          className="explorer-icon-btn"
          title="刷新运行记录"
          aria-label="刷新运行记录"
          onClick={() => {
            onRefreshWorkers();
            void history.refresh();
          }}
        >
          <RefreshCw size={13} strokeWidth={2} aria-hidden />
        </button>
        {history.runs.length > 0 ? (
          <button
            type="button"
            className="explorer-icon-btn"
            title={
              picked === 0
                ? "删除运行记录：单击选中，Ctrl 单击加选，Shift 单击选区间，Ctrl+A 全选"
                : `删除所选运行记录（${picked} 条）`
            }
            aria-label="删除所选运行记录"
            disabled={picked === 0}
            onClick={() => void history.deleteSelected()}
          >
            <Trash2 size={13} strokeWidth={2} aria-hidden />
          </button>
        ) : null}
      </>
    ) : null;

  const emptyMessage = ctx.loading
    ? "加载中…"
    : filter.trim()
      ? "没有匹配项"
      : module === "flows"
        ? "当前环境还没有脚本。"
        : module === "suites"
          ? "还没有套件。"
          : module === "objects"
            ? "还没有对象。"
            : "还没有运行记录。";

  const showRunActions = module === "flows" || module === "suites";

  return (
    <div className="portal-module" aria-label={label}>
      {showRunActions ? (
        <div className="portal-module-actions">
          {ctx.siteId ? (
            <RunSidebarFootActions onOpenRun={onOpenRun} />
          ) : (
            <p className="side-actions-hint">在顶栏选择环境后，可在此运行用例。</p>
          )}
        </div>
      ) : null}
      <div className="portal-module-list">
        {!ctx.siteId ? (
          <EmptyState>先在顶栏选择或添加站点。</EmptyState>
        ) : (
          <ExplorerTree
            nodes={categoryNodes}
            filter={filter}
            onFilterChange={setFilter}
            filterPlaceholder={`搜索${label}…`}
            emptyMessage={emptyMessage}
            filterActions={filterActions}
            onSelectAll={module === "runs" ? history.selectAll : undefined}
          />
        )}
      </div>
      <ImportFlowsModal open={importOpen} onClose={() => setImportOpen(false)} />
      <DeleteFlowModal flow={deleteTarget} onClose={() => setDeleteTarget(null)} />
      <ConfirmModal {...confirmProps} />
      {contextMenu?.kind === "flow" ? (
        <FlowExplorerContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onRename={() => setRenameTarget({ kind: "flow", flow: contextMenu.flow })}
          onConfigureSetup={() => setSetupModalFlow(contextMenu.flow)}
          onDelete={
            contextMenu.flow.status === "draft"
              ? () => setDeleteTarget(contextMenu.flow)
              : undefined
          }
          deleteLabel="删除草稿"
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      {contextMenu?.kind === "suite" ? (
        <FlowExplorerContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onRename={() => setRenameTarget({ kind: "suite", suite: contextMenu.suite })}
          onDelete={() =>
            ask({
              title: "删除套件",
              message: `删除套件「${contextMenu.suite.name}」？用例本身不会删。`,
              variant: "danger",
              onConfirm: () => ctx.deleteSuite(contextMenu.suite.id),
            })
          }
          deleteLabel="删除套件"
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      {contextMenu?.kind === "object" ? (
        <FlowExplorerContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onRename={() => setRenameTarget({ kind: "object", object: contextMenu.object })}
          onDelete={() =>
            ask({
              title: "删除对象",
              message: `删除对象「${contextMenu.object.name}」？引用它的步骤将无法解析。`,
              variant: "danger",
              onConfirm: () => {
                void objectsState
                  .deleteObject(contextMenu.object.id)
                  .then(() => objectsState.refresh())
                  .catch((err) =>
                    ctx.onLog(
                      `删除对象失败：${err instanceof Error ? err.message : String(err)}`,
                      "error",
                    ),
                  );
              },
            })
          }
          deleteLabel="删除对象"
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      <PromptModal
        open={renameTarget != null}
        title="修改名称"
        label="名称"
        defaultValue={
          renameTarget?.kind === "flow"
            ? renameTarget.flow.name
            : renameTarget?.kind === "suite"
              ? renameTarget.suite.name
              : renameTarget?.kind === "object"
                ? renameTarget.object.name
                : ""
        }
        confirmLabel="保存"
        onCancel={() => setRenameTarget(null)}
        onConfirm={async (name) => {
          if (!renameTarget) return;
          if (renameTarget.kind === "flow") {
            await ctx.renameFlow(renameTarget.flow, name);
          } else if (renameTarget.kind === "suite") {
            await ctx.renameSuite(renameTarget.suite, name);
          } else {
            await objectsState
              .updateObject(renameTarget.object.id, { name })
              .then(() => objectsState.refresh())
              .catch((err) =>
                ctx.onLog(
                  `修改对象失败：${err instanceof Error ? err.message : String(err)}`,
                  "error",
                ),
              );
          }
          setRenameTarget(null);
        }}
      />
      <FlowSetupModal flow={setupModalFlow} onClose={() => setSetupModalFlow(null)} />
    </div>
  );
}
