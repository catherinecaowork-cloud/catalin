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
