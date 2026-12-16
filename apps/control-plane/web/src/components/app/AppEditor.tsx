import { Clock, Play } from "lucide-react";

import type { Credential, EditorTab, Worker } from "../../types";
import { MODULES } from "../../types";
import type { useObjects } from "../../hooks/useObjects";
import { portalModuleLabel, type AppView, type PortalModuleId } from "../../portal";
import type { ShellId } from "../../themes";
import { parseRecTabId, parseRunTabId, parseSpyTabId } from "../../utils/tabs";
import { EditorLayout, EditorPlaceholder, EditorView } from "../layout/EditorLayout";
import { BottomPanel } from "../layout/BottomPanel";
import { StartPage } from "../layout/StartPage";
import { WorkbenchHome } from "../layout/WorkbenchHome";
import { ModuleToolbar, ModuleToolbarGroup, ModuleToolbarLabel } from "../patterns/ModuleToolbar";
import { PortalModule } from "../portal/PortalModule";
import { PortalNav, type PortalCrumb } from "../portal/PortalNav";
import { RecordEditorBody } from "../record/RecordEditorBody";
import { ReportWorkspace } from "../report/ReportWorkspace";
import { RunWorkspace } from "../run/RunWorkspace";
import { SpyWorkspace } from "../spy/SpyWorkspace";

type Resume = {
  title: string;
  onOpen: () => void;
};

function ModulePlaceholder({ tab }: { tab: EditorTab }) {
  if (tab.kind === "run") {
    return (
      <EditorView
        toolbar={
          <ModuleToolbar color="var(--c-run)">
            <ModuleToolbarGroup>
              <ModuleToolbarLabel icon={Play}>选择流程并运行</ModuleToolbarLabel>
            </ModuleToolbarGroup>
          </ModuleToolbar>
        }
      >
        <EditorPlaceholder text="在左侧选中脚本，配置选项后启动回放。" />
      </EditorView>
    );
  }

  if (tab.kind === "history") {
    return (
      <EditorView
        toolbar={
          <ModuleToolbar color="var(--c-history)">
            <ModuleToolbarGroup>
              <ModuleToolbarLabel icon={Clock}>点击左侧记录打开详情</ModuleToolbarLabel>
            </ModuleToolbarGroup>
          </ModuleToolbar>
        }
      >
        <EditorPlaceholder text="从列表点一条运行记录，在主区域查看步骤与截图。" />
      </EditorView>
    );
  }

  return (
    <EditorView
      toolbar={
        <ModuleToolbar color={MODULES[tab.kind].color}>
          <ModuleToolbarGroup>
            <ModuleToolbarLabel>
              {MODULES[tab.kind].title} · {tab.title}
            </ModuleToolbarLabel>
          </ModuleToolbarGroup>
        </ModuleToolbar>
      }
    >
      <EditorPlaceholder text={MODULES[tab.kind].description} />
    </EditorView>
  );
}

type Props = {
  shell: ShellId;
  activeTab: EditorTab | null;
  activeRunId: string | null;
  activeRecRunId: string | null;
  view: AppView;
  siteId: string | null;
  siteCredentials: Credential[];
  workersOnline: boolean;
  workers: Worker[];
  lastHeaded: boolean;
  logLines: string[];
  logOpen: boolean;
  onClearLog: () => void;
  onToggleLog: () => void;
  onOpenRecord: () => void;
  onOpenPortal: () => void;
  onOpenModule: (module: PortalModuleId) => void;
  onOpenRunModule: () => void;
  onOpenHistory: () => void;
  onOpenRunRecord: (runId: string, title: string, headed?: boolean) => void;
  onOpenSpy: () => void;
  onOpenSpyTab: (runId: string, title: string) => void;
  onRefreshWorkers: () => void;
  objectsState: ReturnType<typeof useObjects>;
  objectCount: number;
  recordResume: Resume | null;
  onLog: (message: string, level?: "info" | "warn" | "error") => void;
  onFollowBatch: (runId: string, title: string) => void;
  onRunEnd?: () => void;
};

function portalChrome(
  view: AppView,
  onOpenModule: (module: PortalModuleId) => void,
): { crumbs: PortalCrumb[]; current: PortalModuleId | null } | null {
  switch (view.kind) {
    case "portal":
      return null;
    case "module":
      return { crumbs: [{ label: portalModuleLabel(view.module) }], current: view.module };
    case "run":
      return {
        crumbs: [
          { label: "运行记录", onClick: () => onOpenModule("runs") },
          { label: view.title },
        ],
        current: "runs",
      };
    case "report":
      return { crumbs: [{ label: "报告" }], current: null };
    case "record":
      return { crumbs: [{ label: view.title || "录制" }], current: null };
    case "spy":
      return {
        crumbs: [
          { label: "对象库", onClick: () => onOpenModule("objects") },
          { label: view.title || "对象捕获" },
        ],
        current: "objects",
      };
  }
}

export function AppEditor({
  shell,
  activeTab,
  activeRunId,
  activeRecRunId,
  view,
  siteId,
  siteCredentials,
  workersOnline,
  workers,
  lastHeaded,
  logLines,
  logOpen,
  onClearLog,
  onToggleLog,
  onOpenRecord,
  onOpenPortal,
  onOpenModule,
  onOpenRunModule,
  onOpenHistory,
  onOpenRunRecord,
  onOpenSpy,
  onOpenSpyTab,
  onRefreshWorkers,
  objectsState,
  objectCount,
  recordResume,
  onLog,
  onFollowBatch,
  onRunEnd,
}: Props) {
  const footer = (
    <BottomPanel lines={logLines} open={logOpen} onClear={onClearLog} onToggle={onToggleLog} />
  );

  if (shell === "workbench") {
    const runId = activeRunId ?? (activeTab ? parseRunTabId(activeTab.id) : null);
    const body = !activeTab ? (
      <WorkbenchHome
        onOpenRecord={onOpenRecord}
        onOpenRun={onOpenRunModule}
        onOpenHistory={onOpenHistory}
        onOpenRunRecord={onOpenRunRecord}
      />
    ) : runId ? (
      <RunWorkspace
        runId={runId}
        title={activeTab.title}
        workersOnline={workersOnline}
        workers={workers}
        headedRequested={lastHeaded}
        onLog={onLog}
        onFollowBatch={onFollowBatch}
        onRunEnd={onRunEnd}
      />
    ) : activeTab.kind === "record" ? (
      <RecordEditorBody
        activeRecRunId={activeRecRunId ?? parseRecTabId(activeTab.id)}
        workersOnline={workersOnline}
        workers={workers}
        onLog={onLog}
      />
    ) : activeTab.kind === "spy" ? (
      <SpyWorkspace
        siteId={siteId}
        runId={parseSpyTabId(activeTab.id)}
        credentials={siteCredentials}
        onLog={onLog}
        onOpenSpyTab={onOpenSpyTab}
        onObjectsChanged={() => void objectsState.refresh()}
      />
    ) : activeTab.kind === "report" ? (
      <ReportWorkspace onLog={onLog} />
    ) : (
      <ModulePlaceholder tab={activeTab} />
    );

    return <EditorLayout footer={footer}>{body}</EditorLayout>;
  }

  const chrome = portalChrome(view, onOpenModule);

  const body = (() => {
    if (view.kind === "portal") {
      return (
        <StartPage
          objectCount={objectCount}
          onOpenRecord={onOpenRecord}
          onOpenModule={onOpenModule}
          onOpenRunRecord={onOpenRunRecord}
          recordResume={recordResume}
        />
      );
    }

    if (view.kind === "module") {
      return (
        <PortalModule
          key={view.module}
          module={view.module}
          onOpenRun={onOpenRunRecord}
          onRefreshWorkers={onRefreshWorkers}
          onOpenSpy={onOpenSpy}
          objectsState={objectsState}
        />
      );
    }

    if (view.kind === "run") {
      return (
        <RunWorkspace
          runId={view.runId}
          title={view.title}
          workersOnline={workersOnline}
          workers={workers}
          headedRequested={lastHeaded}
          onLog={onLog}
          onFollowBatch={onFollowBatch}
          onRunEnd={onRunEnd}
        />
      );
    }

    if (view.kind === "record") {
      return (
        <RecordEditorBody
          activeRecRunId={view.runId}
          workersOnline={workersOnline}
          workers={workers}
          onLog={onLog}
        />
      );
    }

    if (view.kind === "spy") {
      return (
        <SpyWorkspace
          siteId={siteId}
          runId={view.runId}
          credentials={siteCredentials}
          onLog={onLog}
          onOpenSpyTab={onOpenSpyTab}
          onObjectsChanged={() => void objectsState.refresh()}
        />
      );
    }

    return <ReportWorkspace onLog={onLog} />;
  })();

  return (
    <EditorLayout footer={footer}>
      {chrome ? (
        <div className="portal-frame">
          <PortalNav
            crumbs={chrome.crumbs}
            current={chrome.current}
            onHome={onOpenPortal}
            onModule={onOpenModule}
            recordResume={recordResume}
          />
          <div className="portal-frame-body">{body}</div>
        </div>
      ) : (
        body
      )}
    </EditorLayout>
  );
}
