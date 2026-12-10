# Tasks: ui-themes

## 1. 样式层

- [x] 1.1 theme.css:`.titlebar` 等硬编码 inset 白色阴影变量化为 `--inset-hi`(另收编 2 处半透明白底为 `--veil`)
- [x] 1.2 theme.css 追加 `dark / contrast / sepia / ocean` 四套 `html[data-theme]` token 覆盖,含 `color-scheme` 跟随
- [x] 1.3 状态色(pass/fail/warn)每套校准,保证对比可读

## 2. 前端接线

- [x] 2.1 新增 `web/src/themes.ts`:主题元数据(id/名称/描述/预览色板)
- [x] 2.2 MainToolbar 右端「外观」下拉(色板预览 + 即选即生效),localStorage 持久化(`atp-theme`)
- [x] 2.3 `index.html` 内联防闪变脚本(首屏前设 data-theme)

## 3. 验证

- [x] 3.1 `tsc --noEmit`、`npm run build` 干净
- [x] 3.2 Playwright 逐风格实测:5 套 data-theme 应用链路全对(classic/dark/contrast/sepia/ocean);视觉核对因用户拒绝浏览器验证改为人工刷新确认
