# 设计：对象库 Spy Web UI

复用三条已验证的链路，不新造机制：

| 要什么 | 复用什么 |
| --- | --- |
| 开浏览器、登录、等渲染 | 录制链路（`Recorder` / `BrowserSession` / `wait_for_app_ready`） |
| 描述一个元素（候选 / 指纹 / 浮层） | `recorder.js` 的 `__atpDescribe` / `fingerprintOf` / `contextOf` 注入件 |
| 从控制台停掉会话 | `Run.stop_requested` + `GET /runs/{run_id}/control` 轮询 |

## 决策 1：新 job kind `spy`，不塞进 record

`JobKind` 加 `"spy"`。不复用 `record`，因为两件事的生命周期不同：
录制的产物是「编译成流程」，Spy 的产物是「控制台侧的捕获篮 → 调对象 API 入库」。
执行器对 spy 会话**不编译任何步骤**，`run.end` 的 summary 只带捕获计数，落库由控制台
在保存时完成——控制面不替用户决定 key。

`record_start_path` 字段直接复用（语义一致：登录后从哪个页面开始），
`auth` / `environment` / `RunOptions` 照抄录制。协议不新增字段。

## 决策 2：捕获交互 = 页面内右键

`recorder.js` 增加 `window.__atpSpyMode`。spy 模式下：

- **悬停高亮**：`mouseover` 时给目标画描边（`data-atp-spy-hover` 属性 + 注入样式），
  让「即将捕获的是它」可见
- **右键捕获**：`contextmenu` preventDefault，对命中元素 emit 一条
  `type: 'spy.element'` 事件，载荷 = `__atpDescribe(el)` 候选 + `fingerprintOf(el)` +
  `contextOf(el)`（scope / section）+ `widget` / `panel` 识别 + 递增 `capture_index`
- 不装选择器浮层、不做「点选模式切换」——右键天然不会误触正常操作，
  和录制面板「右键可扩展验证类操作」的心智一致

**为什么不用悬浮按钮**：录制 badge（`__atp_recorder_badge`）在 spy 模式保留一个「结束」
入口即可；捕获动作放右键，避免常驻浮层挡住被测 UI。

`SpyExecutor`（或 `Recorder` 加 mode 分支，倾向后者——共享登录、预检、停止轮询，
只分叉事件转发逻辑）：转发 `spy.element` 到控制面事件流，其余录制事件一概丢弃。
**站点放行预检（`_wait_for_site_open`）对 spy 必须生效**——它目前只覆盖录制，
spy 与录制同源，顺手带上；回放是否接预检不在本 change。

## 决策 3：事件即数据，不落新表

`spy.element` 走现有 run 事件流（SSE 直播 + 快照补齐），控制台**从事件流里攒捕获篮**。
会话结束（用户点停止 → control.stop → run 终态）后捕获篮仍在内存里可编辑、可保存；
刷新页面丢掉就重捕（对象库的入库是显式动作，不是会话状态，无需持久化捕获草稿）。

不新增表、不新增「spy 草稿」模型。`Target.fingerprint` 字段已存在（10-27），
捕获载荷直接映射 `Target`，保存校验路径与录制保存共用。

## 决策 4：控制台复用 Explorer 树 + 录制面板骨架

```
┌──────────────┬─────────────────────────────────────┐
│ Explorer     │ Spy 工作台（复用 record-live 骨架）   │
│ ─ 站点        │ ┌─────────────────────────────────┐ │
│   ├ 流程      │ │ URL 行 / 状态徽标 / 停止按钮      │ │
│   ├ 套件      │ ├─────────────────────────────────┤ │
│   └ 对象(新)  │ │ 捕获篮四列网格                    │ │
│              │ │ # / 元素(首选候选) / key / 出处    │ │
│              │ ├─────────────────────────────────┤ │
│              │ │ 行编辑：key*、name、候选勾选      │ │
│              │ │ [批量入库]（409 → 行内报 key 冲突）│ │
│              │ └─────────────────────────────────┘ │
└──────────────┴─────────────────────────────────────┘
```

- **Explorer**：`ExplorerNodeKind` 加 `"object"`；站点节点下加「对象」folder，
  子节点 `label=name`、`sub=key`，右键菜单复用 `FlowExplorerContextMenu` 模式
  （编辑 / 删除）。对象编辑 v1 只改 key / name / 勾选候选；target 修正 = 重新捕获
- **捕获篮**：克隆 `RecordLivePanel` 的 `record-live-grid` 四列结构与自动滚动/选中行
  行为，列改为「# / 元素 / 建议 key / Description（section·scope·指纹相似度占位）」。
  选中行展开候选清单（kind=value 全列出，勾选进 target.candidates）
- **key 建议**：`section·label/text/placeholder` 归一成 `login.用户名` 式短 key，
  可改；重复 key 保存时按现有 409 语义行内标错，不整单失败
- 新 `useObjects` hook（list/create/patch/delete 包装现有 API）+
  `client.ts` 五个端点；`SpyWorkspace` 挂进 App 的 tab 体系（与录制同级的新 tab，
  入口在选中站点 + 凭证后激活）

## 决策 5：边界口径（与既有口径对齐）

- **iframe 内元素**：捕获到子 frame 目标时 emit
  `type: 'spy.unsupported', reason: 'iframe'`，控制台行内提示「iframe 元素暂不支持」，
  不入捕获篮——与回放 `IframeNotSupported` 同一口径，不产出坏对象
- **canvas / 拖拽**：右键落在 canvas 上同样走 `spy.unsupported`，reason 标注
- **悬停高亮不改变页面行为**：高亮只用 outline + 属性标记，不修改布局；
  `__atpDockPanelActive` 之类的注入隔离逻辑照旧生效
- **无指纹的元素**（`is_empty()` 为真）：候选仍在、照常入篮，但面板标
  「无指纹——自愈退路不可用」，不静默降级

## 决策 6：验证路径

1. 单测扩展 `tests/test_object_repository.py`：`spy.element` 载荷 → `Target`
   模型映射（候选去重排序、fingerprint 保留、iframe 拒绝）
2. `scripts/selftest_object_spy.py`：本地 fixture 页（复用 Ant overlay fixture）起
   SpyExecutor，断言右键 → 事件 → 捕获篮数据闭环；worker 无需重启的纯逻辑部分
   单测覆盖（常驻 worker 重启坑照旧：改 `autotest_executor` 必须重启）
3. 控制台 `tsc --noEmit` + `npm run build`；fixture 页手工走一遍
   「开 Spy → 右键三个元素 → 入库 → Explorer 出现 → PATCH 改名」
4. 真站验收（福瑞丝/141，待环境）：捕获 4 个 PO 卡片控件入库，回放流程把其中
   一步改绑 `object_id`，确认解析路径生效——这条同时喂指纹阈值校准

