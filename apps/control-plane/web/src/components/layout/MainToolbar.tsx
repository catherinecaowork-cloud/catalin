import {
  BarChart3,
  CircleDot,
  Check,
  LayoutGrid,
  Palette,
  Pause,
  PanelsTopLeft,
  Maximize2,
  Play,
  Square,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useRecordContext } from "../../context/RecordContext";
import type { useSites } from "../../hooks/useSites";
import {
  LAYOUTS,
  LAYOUT_STORAGE_KEY,
  THEMES,
  THEME_STORAGE_KEY,
  applyLayout,
  applyTheme,
  isLayoutId,
  isThemeId,
  type LayoutId,
  type ThemeId,
} from "../../themes";
import { RecordEnvironmentsModal } from "../record/RecordEnvironmentsModal";
import { RecordEnvPicker } from "../record/RecordEnvPicker";
import { cn } from "../ui";

type SitesState = ReturnType<typeof useSites>;

type Props = {
  sitesState: SitesState;
  onLog: (message: string, level?: "info" | "warn" | "error") => void;
  onLaunchRecord: () => void;
  onOpenRun: () => void;
  onOpenReport: () => void;
};

export function MainToolbar({ sitesState, onLog, onLaunchRecord, onOpenRun, onOpenReport }: Props) {
  const record = useRecordContext();
  const recording = record.stage === "busy";
  // 「当前环境」是工作区级状态：explorer / 执行 / 历史 / 录制默认值都跟着它走。
  const [envManageOpen, setEnvManageOpen] = useState(false);
  // 外观风格 + 布局模式(UI 自定义模块)
  const [theme, setTheme] = useState<ThemeId>(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : "classic";
  });
  const [layout, setLayout] = useState<LayoutId>(() => {
    const stored = localStorage.getItem(LAYOUT_STORAGE_KEY);
    return isLayoutId(stored) ? stored : "ide";
  });
  const [themeOpen, setThemeOpen] = useState(false);
  const themeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!themeOpen) return;
    const onDown = (e: MouseEvent) => {
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setThemeOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [themeOpen]);

  const pickTheme = (id: ThemeId) => {
    setTheme(id);
    applyTheme(id);
  };

  const pickLayout = (id: LayoutId) => {
    setLayout(id);
    applyLayout(id);
  };

  const LAYOUT_ICONS: Record<LayoutId, typeof PanelsTopLeft> = {
    ide: PanelsTopLeft,
    web: LayoutGrid,
    focus: Maximize2,
  };

  return (
    <div className="main-toolbar titlebar-toolbar" role="toolbar" aria-label="主操作">
      <div className="main-toolbar-group primary">
        <div className="main-toolbar-env">
          <RecordEnvPicker
            sites={sitesState.sites}
            value={sitesState.selectedSiteId ?? ""}
            onChange={sitesState.setSelectedSiteId}
            onManageEnvironments={() => setEnvManageOpen(true)}
          />
        </div>

        <span className="main-toolbar-sep" aria-hidden />

        <button
          type="button"
          className={cn("main-toolbar-action", "record", recording && "busy")}
          title={recording ? "结束录制" : "录制 Web"}
          aria-label={recording ? "结束录制" : "录制 Web"}
          onClick={() => {
            if (recording) {
              void record.stopRecord();
              return;
            }
            onLaunchRecord();
          }}
        >
          <span className="main-toolbar-icon">
            {recording ? (
              <Square size={13} strokeWidth={2} aria-hidden />
            ) : (
              <CircleDot size={14} strokeWidth={2} aria-hidden />
            )}
            {!recording ? <span className="main-toolbar-rec-dot" aria-hidden /> : null}
          </span>
          <span className="main-toolbar-label">{recording ? "结束" : "录制"}</span>
        </button>

        {recording ? (
          <button
            type="button"
            className={cn("main-toolbar-action", "ghost", record.recordPaused && "active")}
            title={record.recordPaused ? "继续录制" : "暂停录制"}
            aria-label={record.recordPaused ? "继续录制" : "暂停录制"}
            onClick={() => void record.toggleRecordPause()}
          >
            <span className="main-toolbar-icon">
              {record.recordPaused ? (
                <Play size={13} strokeWidth={2} aria-hidden />
              ) : (
                <Pause size={13} strokeWidth={2} aria-hidden />
              )}
            </span>
            <span className="main-toolbar-label">{record.recordPaused ? "继续" : "暂停"}</span>
          </button>
        ) : null}

        <button
          type="button"
          className="main-toolbar-action run"
          title="运行"
          aria-label="运行"
          onClick={onOpenRun}
        >
          <span className="main-toolbar-icon">
            <Play size={13} strokeWidth={2} aria-hidden />
          </span>
          <span className="main-toolbar-label">运行</span>
        </button>

        <button
          type="button"
          className="main-toolbar-action run"
          title="报告"
          aria-label="报告"
          onClick={onOpenReport}
        >
          <span className="main-toolbar-icon">
            <BarChart3 size={13} strokeWidth={2} aria-hidden />
          </span>
          <span className="main-toolbar-label">报告</span>
        </button>

        <div className="theme-picker" ref={themeRef}>
          <button
            type="button"
            className="theme-picker-btn"
            title="外观风格"
            aria-label="外观风格"
            aria-haspopup="listbox"
            aria-expanded={themeOpen}
            onClick={() => setThemeOpen((v) => !v)}
          >
            <Palette size={13} strokeWidth={2} aria-hidden />
            <span>外观</span>
          </button>
          {themeOpen ? (
            <div className="theme-picker-pop" role="dialog" aria-label="外观设置">
              <div className="theme-picker-section">风格</div>
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  aria-selected={theme === t.id}
                  className={cn("theme-picker-item", theme === t.id && "active")}
                  onClick={() => pickTheme(t.id)}
                >
                  <span className="theme-picker-swatches" aria-hidden>
                    {t.swatches.map((c) => (
                      <span key={c} className="theme-picker-swatch" style={{ background: c }} />
                    ))}
                  </span>
                  <span className="theme-picker-meta">
                    <span className="theme-picker-name">{t.name}</span>
                    <span className="theme-picker-desc">{t.desc}</span>
                  </span>
                  {theme === t.id ? <Check size={13} strokeWidth={2.2} aria-hidden /> : null}
                </button>
              ))}
              <div className="theme-picker-section">布局</div>
              {LAYOUTS.map((l) => {
                const Icon = LAYOUT_ICONS[l.id];
                return (
                  <button
                    key={l.id}
                    type="button"
                    role="option"
                    aria-selected={layout === l.id}
                    className={cn("theme-picker-item", layout === l.id && "active")}
                    onClick={() => pickLayout(l.id)}
                  >
                    <span className="theme-picker-icon" aria-hidden>
                      <Icon size={15} strokeWidth={2} />
                    </span>
                    <span className="theme-picker-meta">
                      <span className="theme-picker-name">{l.name}</span>
                      <span className="theme-picker-desc">{l.desc}</span>
                    </span>
                    {layout === l.id ? <Check size={13} strokeWidth={2.2} aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      <RecordEnvironmentsModal
        open={envManageOpen}
        sites={sitesState.sites}
        onClose={() => setEnvManageOpen(false)}
        onCreateSite={async (name, baseUrl, env) =>
          await sitesState.createSite(name, baseUrl, env)
        }
        onUpdateSite={sitesState.updateSite}
        onDeleteSite={sitesState.deleteSite}
        onSaveFormLogin={(site, path, username, password) =>
          sitesState.saveFormLogin(site, path, username, password, onLog)
        }
        onDeleteCredential={sitesState.deleteCredential}
        onLog={onLog}
      />
    </div>
  );
}
