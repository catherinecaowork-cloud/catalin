import { Boxes, Crosshair, FolderInput, History, Layers, ListChecks, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useHistoryContext } from "../../context/HistoryContext";
import { useRunContext } from "../../context/RunContext";
import type { useObjects } from "../../hooks/useObjects";
import type { LayoutId } from "../../themes";
import type { Flow, Suite, UiObject } from "../../types";
import { flowListSub, isConfirmedFlow } from "../../utils/flow";
import { ConfirmModal } from "../patterns/ConfirmModal";
import { FlowExplorerContextMenu } from "../patterns/FlowExplorerContextMenu";
import { FlowSetupModal } from "../patterns/FlowSetupModal";
import { ExplorerTree, type ExplorerNode } from "../patterns/ExplorerTree";
import { PromptModal } from "../patterns/PromptModal";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { Sidebar, SidebarBody, SidebarFoot } from "../layout/Sidebar";
import { EmptyState, cn } from "../ui";
import { DeleteFlowModal } from "../run/DeleteFlowModal";
import { ImportFlowsModal } from "../run/ImportFlowsModal";
import { RunSidebarFootActions } from "../run/RunSidebar";

type Props = {
  siteName: string | null;
  onOpenRun: (runId: string, title: string, headed: boolean) => void;
  onOpenRunModule: () => void;
  onRefreshWorkers: () => void;
  onOpenSpy: () => void;
  objectsState: ReturnType<typeof useObjects>;
  layout: LayoutId;
  /** 当前激活标签是否为运行详情(右侧布局需要 资源树/画面 标签互斥) */
  runInspectorActive: boolean;
};

type CategoryId = "flows" | "suites" | "objects" | "runs";

const CATEGORIES: { id: CategoryId; folderId: string; label: string; icon: typeof ListChecks }[] = [
  { id: "flows", folderId: "folder-flows", label: "测试用例", icon: ListChecks },
  { id: "suites", folderId: "folder-suites", label: "套件", icon: Layers },
  { id: "objects", folderId: "folder-objects", label: "对象库", icon: Boxes },
  { id: "runs", folderId: "folder-runs", label: "运行记录", icon: History },
];

export function ExplorerSidebar({
  siteName,
  onOpenRun,
  onOpenRunModule,
  onRefreshWorkers,
  onOpenSpy,
  objectsState,
  layout,
  runInspectorActive,
}: Props) {
  const ctx = useRunContext();
  const history = useHistoryContext();
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Flow | null>(null);
  const [filter, setFilter] = useState("");
  // 外壳状态:topnav/rail 当前展开的分类;right 布局的 资源树/画面 标签
  const [openCategory, setOpenCategory] = useState<CategoryId | null>(null);
  const [rightPane, setRightPane] = useState<"tree" | "inspect">("tree");
  const shellRef = useRef<HTMLDivElement>(null);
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

  const nodes = useMemo((): ExplorerNode[] => {
    // 冒烟流程按「冒烟 · A > B > C」分层成真树形;其余流程保持平铺。
    // 名字里的 > 只是字符,树形折叠在 ExplorerTree 已有,这里只做组装。
    const SMOKE_PREFIX = "冒烟 · ";
    const plainFlows: Flow[] = [];
    const smokeRoot = new Map<string, Map<string, Flow[]>>();
    // 两层结构:模块 → 子模块(可为空) → 流程;三层以上的尾段并入子模块名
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
      const module = segments[0];
      const rest = segments.slice(1);
      const sub = rest.length > 1 ? rest.slice(0, -1).join(" > ") : "";
      const leafName = rest[rest.length - 1];
      if (!smokeRoot.has(module)) smokeRoot.set(module, new Map());
      const subMap = smokeRoot.get(module)!;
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
        onOpenRunModule();
      },
      onContextMenu: (event) => {
        ctx.setSelectedFlowId(flow.id);
        setContextMenu({ kind: "flow", flow, x: event.clientX, y: event.clientY });
      },
    });

    const flowNodes: ExplorerNode[] = plainFlows.map(flowNode);

    // 「冒烟」总文件夹:模块 → 子模块 → 流程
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
            // 直接挂在模块下的叶子(如 款式 > 款式工序):并入一个与模块同名的子文件夹,
            // 避免叶子和文件夹混在一层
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
        onOpenRunModule();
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
  }, [
    ctx,
    history,
    objectsState.objects,
    onOpenRun,
    onOpenRunModule,
    picked,
  ]);

  const filterActions = (
    <>
      <button
        type="button"
        className="explorer-icon-btn"
        title="捕获对象入库（开窗右键捕获）"
        aria-label="捕获对象入库"
        onClick={onOpenSpy}
      >
        <Crosshair size={14} strokeWidth={2} aria-hidden />
      </button>
      <button
        type="button"
        className="explorer-icon-btn"
        title="从其他环境导入"
        aria-label="从其他环境导入"
        onClick={() => setImportOpen(true)}
      >
        <FolderInput size={14} strokeWidth={2} aria-hidden />
      </button>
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
  );

  // topnav/rail:点空白收起浮层
  useEffect(() => {
    if (openCategory == null) return;
    const onDown = (event: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(event.target as Node)) {
        setOpenCategory(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [openCategory]);

  // right:画面标签只在运行详情标签存在时可用;离开运行详情时自动回资源树
  useEffect(() => {
    if (!runInspectorActive && rightPane === "inspect") setRightPane("tree");
  }, [runInspectorActive, rightPane]);

  // right:把当前标签暴露给 CSS(资源树与运行详情的画面检查器互斥,右侧不并排两列)
  useEffect(() => {
    const root = document.documentElement;
    if (layout === "right") root.dataset.rightpane = rightPane;
    else delete root.dataset.rightpane;
  }, [layout, rightPane]);

  const fullTreeBody = !ctx.siteId ? (
    <EmptyState>等待环境…</EmptyState>
  ) : (
    <ExplorerTree
      nodes={nodes}
      filter={filter}
      onFilterChange={setFilter}
      filterPlaceholder="搜索用例、套件或记录…"
      emptyMessage={ctx.loading ? "加载中…" : "没有匹配项"}
      filterActions={filterActions}
      onSelectAll={history.selectAll}
    />
  );

  const footActions = ctx.siteId ? (
    <RunSidebarFootActions onOpenRun={onOpenRun} />
  ) : (
    <p className="side-actions-hint">在顶栏选择环境后，可在此运行用例。</p>
  );

  // 顶导航下拉 / 紧凑侧栏浮层共用:某一分类的资源树面板
  const scopedPanel = (cat: (typeof CATEGORIES)[number]) => {
    const folder = nodes.find((n) => n.id === cat.folderId);
    return (
      <div className="cat-panel">
        <div className="cat-panel-head">
          <b>{cat.label}</b>
          <span className="side-head-sub">{siteName ?? "未选站点"}</span>
        </div>
        <div className="cat-panel-body">
          {!ctx.siteId ? (
            <EmptyState>等待环境…</EmptyState>
          ) : (
            <ExplorerTree
              nodes={folder?.children ?? []}
              filter={filter}
              onFilterChange={setFilter}
              filterPlaceholder={`搜索${cat.label}…`}
              emptyMessage={ctx.loading ? "加载中…" : "没有匹配项"}
              filterActions={filterActions}
              onSelectAll={history.selectAll}
            />
          )}
        </div>
        <div className="cat-panel-foot">{footActions}</div>
      </div>
    );
  };

  let shell: ReactNode;

  if (layout === "topnav") {
    shell = (
      <div className="topnav-wrap" ref={shellRef}>
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = openCategory === cat.id;
          return (
            <div key={cat.id} className="topnav-cat">
              <button
                type="button"
                className={cn("topnav-cat-btn", active && "active")}
                aria-expanded={active}
                onClick={() => setOpenCategory(active ? null : cat.id)}
              >
                <Icon size={14} strokeWidth={2} aria-hidden />
                <span>{cat.label}</span>
              </button>
              {active ? <div className="topnav-drop">{scopedPanel(cat)}</div> : null}
            </div>
          );
        })}
      </div>
    );
  } else if (layout === "rail") {
    shell = (
      <div className="explorer-rail-wrap" ref={shellRef}>
        <aside className="explorer-rail">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = openCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={cn("rail-btn", active && "active")}
                aria-expanded={active}
                title={cat.label}
                onClick={() => setOpenCategory(active ? null : cat.id)}
              >
                <Icon size={18} strokeWidth={2} aria-hidden />
                <span className="rail-btn-label">{cat.label}</span>
              </button>
            );
          })}
        </aside>
        {openCategory ? (
          <div className="rail-flyout">
            {scopedPanel(CATEGORIES.find((c) => c.id === openCategory)!)}
          </div>
        ) : null}
      </div>
    );
  } else if (layout === "right") {
    shell = (
      <aside className={cn("sidebar", "open", "explorer", "right-shell", rightPane === "inspect" && "inspect")}>
        <div className="side-head">
          <b>资源树</b>
          <span className="side-head-sub">{siteName ?? "未选站点"}</span>
        </div>
        <div className="right-pane-tabs" role="tablist" aria-label="右侧面板">
          <button
            type="button"
            role="tab"
            aria-selected={rightPane === "tree"}
            className={rightPane === "tree" ? "active" : undefined}
            onClick={() => setRightPane("tree")}
          >
            资源树
          </button>
          {runInspectorActive ? (
            <button
              type="button"
              role="tab"
              aria-selected={rightPane === "inspect"}
              className={rightPane === "inspect" ? "active" : undefined}
              onClick={() => setRightPane("inspect")}
              title="在运行详情右侧显示画面检查器"
            >
              画面
            </button>
          ) : null}
        </div>
        {rightPane === "tree" ? (
          <>
            <SidebarBody explorer>{fullTreeBody}</SidebarBody>
            <SidebarFoot>{footActions}</SidebarFoot>
          </>
        ) : null}
      </aside>
    );
  } else {
    shell = (
      <Sidebar
        open
        explorer
        title={siteName ?? "未选站点"}
        body={<SidebarBody explorer>{fullTreeBody}</SidebarBody>}
        foot={<SidebarFoot>{footActions}</SidebarFoot>}
      />
    );
  }

  return (
    <>
      {shell}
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
    </>
  );
}
