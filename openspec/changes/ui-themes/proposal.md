# Proposal: 控制台 UI 自定义风格（ui-themes）

## 为什么

控制台目前只有一套 Katalon 复古浅色主题。用户要求「UI 自定义模块,整体增加几种风格样式」——让团队成员按自己偏好/环境(暗房、投影、长时间使用)切换整体外观。

## 提案

- 新增 5 套整体风格:**经典浅色**(默认,现状)、**暗夜**、**高对比**(可访问性)、**护眼米色**(低蓝光暖色)、**海蓝**(冷色):
- 入口:主工具栏右侧「外观」下拉(调色板图标),选项带色板预览,即选即生效
- 持久化:localStorage(`atp-theme`),`index.html` 内联脚本首屏应用防闪变
- 零新依赖、零后端改动:theme.css 全量 CSS 变量,风格仅用 `html[data-theme="…"]` 覆盖 token

## 影响面

- `web/index.html`(防闪变内联脚本)
- `web/src/theme.css`(4 套 token 覆盖 + 少量硬编码阴影变量化)
- `web/src/themes.ts`(新,主题元数据)
- `web/src/components/layout/MainToolbar.tsx`(外观下拉)

纯前端 change,不碰协议/执行器/控制面后端。
