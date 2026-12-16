# Tasks: ui-themes

## 1. 样式层

- [x] 1.1 theme.css:`.titlebar` 等硬编码 inset 白色阴影变量化为 `--inset-hi`(另收编 2 处半透明白底为 `--veil`)
- [x] 1.2 theme.css 追加 `dark / contrast / sepia / ocean` 四套 `html[data-theme]` token 覆盖,含 `color-scheme` 跟随
- [x] 1.3 状态色(pass/fail/warn)每套校准,保证对比可读

## 2. 前端接线

- [x] 2.1 新增 `web/src/themes.ts`:主题元数据(id/名称/描述/预览色板)
- [x] 2.2 MainToolbar 右端「外观」下拉(色板预览 + 即选即生效),localStorage 持久化(`atp-theme`)
- [x] 2.3 `index.html` 内联防闪变脚本(首屏前设 data-theme)

## 4. 布局模式(同 change 扩展)

- [x] 4.1 themes.ts 增加 LayoutId/LAYOUTS/applyLayout,localStorage(`atp-layout`)
- [x] 4.2 MainToolbar 外观弹层加「布局」分组(IDE 工作台/Web 网页风/专注极简),即选即生效
- [x] 4.3 theme.css 追加 `html[data-layout="web"|"focus"]` 变换:web=双行顶栏/胶囊标签/圆角卡片/13px 字号;focus=隐藏资源树全宽
- [x] 4.4 index.html 防闪变脚本同步应用 data-layout
- [x] 4.5 tsc + build 干净,与主题可自由组合

## 5. 风格整套差异化(用户反馈「变化太小」)

- [x] 5.1 暗夜:等宽代码感字体(标题/侧栏头)、锐利零圆角、2px 粗边、顶栏 40px
- [x] 5.2 高对比:14px 加粗、2-3px 边框、顶栏 46px 白描边,控件全直角
- [x] 5.3 护眼米色:衬线/斜体标题、1.5 行距、大圆角(9px)、纸质标签圆角帽
- [x] 5.4 海蓝:SaaS 仪表盘感——渐变顶栏、浮动圆角内容卡(带阴影)、6px 中圆角、发丝边框
- [x] 5.5 build 干净,四套形态与颜色叠加生效

## 6. 整站布局外壳重做(2026-12-10 用户规格)

- [x] 6.1 themes.ts 布局定义为 ide(左侧资源树,默认)/topnav(顶部导航)/rail(紧凑侧栏)/right(右侧资源树),替换旧 web/focus
- [x] 6.2 布局状态提升到 App(受控传给 MainToolbar 外观弹层与 ExplorerSidebar);index.html 防闪变白名单同步
- [x] 6.3 ExplorerSidebar 重构:四种外壳共享同一份树/右键菜单/弹窗状态——ide 现状;topnav 分类行+分类下拉;rail 64px 图标轨+浮层(点空白收起);right 整块右移+「资源树/画面」标签
- [x] 6.4 right 布局与运行详情画面检查器互斥:资源树模式隐藏 .split-inspect,画面模式右栏收窄条——右侧永不并排两列
- [x] 6.5 classic 顶栏色对齐用户口径 #DBDBDB;主按钮绿/白底面板沿用
- [x] 6.6 tsc + build 干净

## 3. 验证

- [x] 3.1 `tsc --noEmit`、`npm run build` 干净
- [x] 3.2 Playwright 逐风格实测:5 套 data-theme 应用链路全对(classic/dark/contrast/sepia/ocean);视觉核对因用户拒绝浏览器验证改为人工刷新确认
