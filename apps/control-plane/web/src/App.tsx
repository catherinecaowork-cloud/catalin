import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { AppEditor } from "./components/app/AppEditor";
import { ExplorerSidebar } from "./components/app/ExplorerSidebar";
import { AiConfigModal } from "./components/AiConfigModal";
import { RecordWebModal } from "./components/record/RecordWebModal";
import { MainToolbar } from "./components/layout/MainToolbar";
import { TitleBar } from "./components/layout/TitleBar";
import { Workbench } from "./components/layout/Workbench";
import { TabStrip } from "./components/TabStrip";
import { WorkerBar } from "./components/WorkerBar";
import { HistoryProvider, useHistoryContext } from "./context/HistoryContext";
import { RecordProvider } from "./context/RecordContext";
import { RunProvider, useRunContext } from "./context/RunContext";
import { useAiConfig } from "./hooks/useAiConfig";
import { useLog } from "./hooks/useLog";
import { useObjects } from "./hooks/useObjects";
import { useSites } from "./hooks/useSites";
import { useWorker } from "./hooks/useWorker";
import type { AppView, PortalModuleId } from "./portal";
import {
  applyLayout,
  applyShell,
  isLayoutId,
  isShellId,
  LAYOUT_STORAGE_KEY,
  SHELL_STORAGE_KEY,
  type LayoutId,
  type ShellId,
} from "./themes";
import type { EditorTab, ModuleKind } from "./types";
import {
  isModuleTab,
  newTabId,
  openTabTitle,
  parseRecTabId,
  parseRunTabId,
  recTabId,
  runTabId,
  spyTabId,
} from "./utils/tabs";

type WorkbenchProps = {
  logOpen: boolean;
  onToggleLog: () => void;
  onClearLog: () => void;
  logLines: string[];
  onLog: (message: string, level?: "info" | "warn" | "error") => void;
};

function RecordProviderWithFlowSync({
  sitesState,
  children,
  ...recordProps
}: {
  sitesState: ReturnType<typeof useSites>;
  children: ReactNode;
  siteId: string | null;
  siteCredentials: ReturnType<typeof useSites>["credentials"];
  workers: ReturnType<typeof useWorker>["workers"];
  onLog: WorkbenchProps["onLog"];
  onOpenRecordTab: (runId: string, title: string) => void;
  onRequestAiConfig: () => void;
}) {
  const { refresh, setSelectedFlowId } = useRunContext();

  const onFlowSaved = useCallback(
    ({ siteId: savedSiteId, flowId }: { siteId: string; flowId: string; flowName: string }) => {
      if (savedSiteId !== sitesState.selectedSiteId) {
        sitesState.setSelectedSiteId(savedSiteId);
      } else {
        void refresh();
      }
      setSelectedFlowId(flowId);
    },
    [refresh, setSelectedFlowId, sitesState.selectedSiteId, sitesState.setSelectedSiteId],
  );

  return (
    <RecordProvider {...recordProps} onFlowSaved={onFlowSaved}>
      {children}
    </RecordProvider>
  );
}

function AppWorkbenchBody({
  logOpen,
  onToggleLog,
  onClearLog,
  logLines,
  onLog,
  sitesState,
}: WorkbenchProps & { sitesState: ReturnType<typeof useSites> }) {
  const worker = useWorker(onLog);
  const ai = useAiConfig(onLog);
  const objectsState = useObjects(sitesState.selectedSiteId, onLog);
  const { notifyRunFinished } = useHistoryContext();
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [shell, setShell] = useState<ShellId>(() => {
    const stored = localStorage.getItem(SHELL_STORAGE_KEY);
    return isShellId(stored) ? stored : "workbench";
  });
  const [layout, setLayout] = useState<LayoutId>(() => {
    const stored = localStorage.getItem(LAYOUT_STORAGE_KEY);
    return isLayoutId(stored) ? stored : "ide";
  });
  const [editorTabs, setEditorTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [view, setView] = useState<AppView>({ kind: "portal" });
  const [recordPlace, setRecordPlace] = useState<{ runId: string; title: string } | null>(null);
  const [spyPlace, setSpyPlace] = useState<{ runId: string | null; title: string }>({
    runId: null,
    title: "对象捕获",
  });
  const [lastHeaded, setLastHeaded] = useState(false);

  const pickShell = useCallback(
    (id: ShellId) => {
      setShell(id);
      applyShell(id);
      if (id === "workbench") applyLayout(layout);
    },
    [layout],
  );

  const pickLayout = useCallback((id: LayoutId) => {
    setLayout(id);
    applyLayout(id);
  }, []);

  useEffect(() => {
    applyShell(shell);
    if (shell === "workbench") applyLayout(layout);
  }, [shell, layout]);

  useEffect(() => {
    if (sitesState.error) onLog(`站点加载失败：${sitesState.error}`, "error");
  }, [sitesState.error, onLog]);

  const activeTab = useMemo(
    () => editorTabs.find((tab) => tab.id === activeTabId) ?? null,
    [editorTabs, activeTabId],
  );
  const activeRunId = activeTab ? parseRunTabId(activeTab.id) : null;
  const activeRecRunId = activeTab ? parseRecTabId(activeTab.id) : null;

  const openEditorModule = useCallback(
    (kind: ModuleKind) => {
      const existing = editorTabs.find((tab) => tab.kind === kind && isModuleTab(tab.id));
      if (existing) {
        setActiveTabId(existing.id);
        if (kind === "log") onToggleLog();
        return;
      }
      const tab: EditorTab = { id: newTabId(kind), kind, title: openTabTitle(kind) };
      setEditorTabs((prev) => [...prev, tab]);
      setActiveTabId(tab.id);
      if (kind === "log") onToggleLog();
    },
    [editorTabs, onToggleLog],
  );

  const openPortal = useCallback(() => {
    setView({ kind: "portal" });
  }, []);

  const openPortalModule = useCallback((module: PortalModuleId) => {
    setView({ kind: "module", module });
  }, []);

  const openRun = useCallback(
    (runId: string, title: string, headed = false) => {
      setLastHeaded(headed);
      if (shell === "portal") {
        setView({ kind: "run", runId, title });
        return;
      }
      const tabId = runTabId(runId);
      setEditorTabs((prev) => {
        if (prev.some((tab) => tab.id === tabId)) return prev;
        return [...prev, { id: tabId, kind: "run", title }];
      });
      setActiveTabId(tabId);
    },
    [shell],
  );

  const openRecordTab = useCallback(
    (runId: string, title: string) => {
      setLastHeaded(true);
      setRecordPlace({ runId, title });
      if (shell === "portal") {
        setView({ kind: "record", runId, title });
        return;
      }
      const tabId = recTabId(runId);
      setEditorTabs((prev) => {
        if (prev.some((tab) => tab.id === tabId)) return prev;
        return [...prev, { id: tabId, kind: "record", title }];
      });
      setActiveTabId(tabId);
    },
    [shell],
  );

  const openSpy = useCallback(() => {
    if (shell === "portal") {
      setView({ kind: "spy", runId: spyPlace.runId, title: spyPlace.title });
      return;
    }
    openEditorModule("spy");
  }, [openEditorModule, shell, spyPlace.runId, spyPlace.title]);

  const openSpyTab = useCallback(
    (runId: string, title: string) => {
      setLastHeaded(true);
      setSpyPlace({ runId, title });
      if (shell === "portal") {
        setView({ kind: "spy", runId, title });
        return;
      }
      const tabId = spyTabId(runId);
      setEditorTabs((prev) => {
        if (prev.some((tab) => tab.id === tabId)) return prev;
        return [...prev, { id: tabId, kind: "spy", title }];
      });
      setActiveTabId(tabId);
    },
    [shell],
  );

  const closeTab = useCallback(
    (tabId: string) => {
      setEditorTabs((prev) => {
        const next = prev.filter((tab) => tab.id !== tabId);
        if (activeTabId === tabId) {
          setActiveTabId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeTabId],
  );

  const recordResume =
    recordPlace && view.kind !== "record"
      ? {
          title: recordPlace.title,
          onOpen: () =>
            setView({ kind: "record", runId: recordPlace.runId, title: recordPlace.title }),
        }
      : null;

  const editor = (
    <AppEditor
      shell={shell}
      activeTab={activeTab}
      activeRunId={activeRunId}
      activeRecRunId={activeRecRunId}
      view={view}
      siteId={sitesState.selectedSiteId}
      siteCredentials={sitesState.credentials}
      workersOnline={worker.online}
      workers={worker.workers}
      lastHeaded={lastHeaded}
      logLines={logLines}
      logOpen={logOpen}
      onClearLog={onClearLog}
      onToggleLog={onToggleLog}
      onOpenRecord={() => setRecordModalOpen(true)}
      onOpenPortal={openPortal}
      onOpenModule={openPortalModule}
      onOpenRunModule={() => openEditorModule("run")}
      onOpenHistory={() => openEditorModule("history")}
      onOpenRunRecord={openRun}
      onOpenSpy={openSpy}
      onOpenSpyTab={openSpyTab}
      onRefreshWorkers={() => void worker.refresh()}
      objectsState={objectsState}
      objectCount={objectsState.objects.length}
      recordResume={recordResume}
      onLog={onLog}
      onFollowBatch={(runId, title) => openRun(runId, title, lastHeaded)}
      onRunEnd={notifyRunFinished}
    />
  );

  const explorer =
    shell === "workbench" ? (
      <ExplorerSidebar
        siteName={sitesState.selectedSite?.name ?? null}
        onOpenRun={openRun}
        onOpenRunModule={() => openEditorModule("run")}
        onRefreshWorkers={() => void worker.refresh()}
        onOpenSpy={() => openEditorModule("spy")}
        objectsState={objectsState}
        layout={layout}
        runInspectorActive={activeRunId != null}
      />
    ) : null;

  return (
    <RunProvider siteId={sitesState.selectedSiteId} sites={sitesState.sites} onLog={onLog}>
      <RecordProviderWithFlowSync
        sitesState={sitesState}
        siteId={sitesState.selectedSiteId}
        siteCredentials={sitesState.credentials}
        workers={worker.workers}
        onLog={onLog}
        onOpenRecordTab={openRecordTab}
        onRequestAiConfig={() => void ai.openModal()}
      >
        <TitleBar
          tabs={
            shell === "workbench" ? (
              <TabStrip
                tabs={editorTabs}
                activeTabId={activeTabId}
                onSelect={setActiveTabId}
                onClose={closeTab}
              />
            ) : null
          }
          toolbar={
            <MainToolbar
              sitesState={sitesState}
              onLog={onLog}
              onLaunchRecord={() => setRecordModalOpen(true)}
              onOpenRun={() =>
                shell === "portal" ? openPortalModule("flows") : openEditorModule("run")
              }
              onOpenReport={() =>
                shell === "portal" ? setView({ kind: "report" }) : openEditorModule("report")
              }
              shell={shell}
              onPickShell={pickShell}
              layout={layout}
              onPickLayout={pickLayout}
            />
          }
          status={
            <WorkerBar
              badge={worker.badge}
              phase={worker.phase}
              online={worker.online}
              busy={worker.busy}
              aiBadge={ai.badge}
              onStart={() => void worker.start()}
              onStop={() => void worker.stop()}
              onOpenAiConfig={() => void ai.openModal()}
              onToggleLog={onToggleLog}
              logOpen={logOpen}
            />
          }
        />

        {shell === "workbench" && layout === "topnav" ? (
          <>
            {explorer}
            <Workbench editor={editor} />
          </>
        ) : (
          <Workbench sidebar={explorer ?? undefined} editor={editor} />
        )}

        <RecordWebModal
          open={recordModalOpen}
          onClose={() => setRecordModalOpen(false)}
          sites={sitesState.sites}
          selectedSiteId={sitesState.selectedSiteId}
          onSelectSite={sitesState.setSelectedSiteId}
          onCreateSite={sitesState.createSite}
          onUpdateSite={sitesState.updateSite}
          onDeleteSite={sitesState.deleteSite}
          onSaveFormLogin={(site, path, username, password) =>
            sitesState.saveFormLogin(site, path, username, password, onLog)
          }
          onDeleteCredential={sitesState.deleteCredential}
          onLog={onLog}
        />

        <AiConfigModal ai={ai} />
      </RecordProviderWithFlowSync>
    </RunProvider>
  );
}

function AppWorkbench(props: WorkbenchProps) {
  const sitesState = useSites();
  return (
    <HistoryProvider siteId={sitesState.selectedSiteId} onLog={props.onLog}>
      <AppWorkbenchBody {...props} sitesState={sitesState} />
    </HistoryProvider>
  );
}

export default function App() {
  const { lines, open, append, clear, toggle } = useLog();

  const onLog = useCallback(
    (message: string, level?: "info" | "warn" | "error") => {
      append(message, level);
    },
    [append],
  );

  const onToggleLog = useCallback(() => {
    toggle();
  }, [toggle]);

  return (
    <AppWorkbench
      logOpen={open}
      onToggleLog={onToggleLog}
      onClearLog={clear}
      logLines={lines}
      onLog={onLog}
    />
  );
}
