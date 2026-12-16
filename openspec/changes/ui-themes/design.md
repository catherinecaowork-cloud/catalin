# Design: ui-themes

## 机制

theme.css 的所有颜色均收敛在 `:root` token(83 处 hex 基本都是 token 定义)。风格切换 = 在 `<html>` 上设 `data-theme`,CSS 按 `html[data-theme="x"]` 覆盖同名 token——组件零改动。

### 需顺手变量化的硬编码

- `.titlebar` 的 `inset 0 1px 0 rgba(255,255,255,0.55)` → `--inset-hi`(暗色下调为透明白/黑)
- 其余 rgba 阴影走既有 `--shadow`

### 防闪变(FOUC)

`index.html` `<head>` 内联:读 `localStorage.atp-theme` → `document.documentElement.dataset.theme`。默认缺省 `classic` 不设属性,少一条选择器。

## 五套风格的 token 取向

| id | 名称 | 取向 |
| --- | --- | --- |
| classic | 经典浅色 | 现状 Katalon 复古灰白(默认,不设 data-theme) |
| dark | 暗夜 | VSCode 式深灰(#1e1e1e 系),状态色提亮保对比 |
| contrast | 高对比 | 纯黑底纯白字,边框/状态色加强,可访问性 |
| sepia | 护眼米色 | 暖米底(#f5ecd9 系)低蓝光,文字深棕 |
| ocean | 海蓝 | 冷蓝灰底,accent 深海蓝 |

状态语义色(pass/fail/warn)每套单独校准,保证红绿不因底色翻转而失读。

## UI

MainToolbar 右端新增「外观」按钮(lucide `Palette` 图标),点击弹出浮层(复用现有自定义 listbox 弹层模式):
- 每项:三个色块预览(底色/面板色/accent)+ 名称
- 当前项打勾;点击即切换并写 localStorage
- 不做自定义取色器(v1 范围外,按需再议)

## 验证

- `tsc --noEmit` + `npm run build` 干净
- Playwright 无头逐风格打开控制台截图,多模态核对:底色生效、文字可读、状态色不翻转、无白底残留块
