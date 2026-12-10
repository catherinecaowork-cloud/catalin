export type ThemeId = "classic" | "dark" | "contrast" | "sepia" | "ocean";

export type ThemeMeta = {
  id: ThemeId;
  name: string;
  desc: string;
  /** 预览色板:底色 / 面板色 / accent */
  swatches: [string, string, string];
};

export const THEMES: ThemeMeta[] = [
  { id: "classic", name: "经典浅色", desc: "默认 · Katalon 复古灰白", swatches: ["#f3f3f3", "#ececec", "#1565c0"] },
  { id: "dark", name: "暗夜", desc: "深灰底,夜间与暗房友好", swatches: ["#1e1e1e", "#2d2d30", "#4aa3e8"] },
  { id: "contrast", name: "高对比", desc: "纯黑白强化,可访问性优先", swatches: ["#000000", "#141414", "#4dabf7"] },
  { id: "sepia", name: "护眼米色", desc: "暖米底低蓝光,长时间使用", swatches: ["#f8f2df", "#efe4c8", "#946b2d"] },
  { id: "ocean", name: "海蓝", desc: "冷蓝灰底,清爽冷静", swatches: ["#f4f8fb", "#e6edf3", "#0f5e8c"] },
];

export const THEME_STORAGE_KEY = "atp-theme";

export function isThemeId(value: string | null): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function applyTheme(id: ThemeId): void {
  const root = document.documentElement;
  if (id === "classic") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = id;
  }
  localStorage.setItem(THEME_STORAGE_KEY, id);
}

/* ---------- 布局模式(ui-themes 2) ---------- */

export type LayoutId = "ide" | "web" | "focus";

export type LayoutMeta = {
  id: LayoutId;
  name: string;
  desc: string;
};

export const LAYOUTS: LayoutMeta[] = [
  { id: "ide", name: "IDE 工作台", desc: "紧凑单条顶栏 + 左侧资源树(现状)" },
  { id: "web", name: "Web 网页风", desc: "双行顶栏、胶囊标签、圆角卡片" },
  { id: "focus", name: "专注极简", desc: "隐藏资源树,内容全宽" },
];

export const LAYOUT_STORAGE_KEY = "atp-layout";

export function isLayoutId(value: string | null): value is LayoutId {
  return LAYOUTS.some((l) => l.id === value);
}

export function applyLayout(id: LayoutId): void {
  const root = document.documentElement;
  if (id === "ide") {
    delete root.dataset.layout;
  } else {
    root.dataset.layout = id;
  }
  localStorage.setItem(LAYOUT_STORAGE_KEY, id);
}
