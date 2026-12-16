# 对象库 Spy Web UI

## Why

对象库的承诺是「控件登记一次，步骤引用，改对象定义即修多流程」。现状是：CRUD API
（`/sites/{site_id}/objects`）与派 job 时的 `object_id` → target 解析都已落地，但
**对象只能靠手工扒 DOM 或录制流程间接落库**——`scripts/inspect_page.py` 能列元素候选，
可那是命令行输出，抄进流程配置全靠人肉。没有可视化捕捉，「登记一次」的入口就不存在，
对象库等于只有一半。

同时，10-27 引入的语义指纹阈值（0.62 / 0.12）只在 PO 卡片和单测里校准过；
Spy 每次捕捉都产出一份 `Fingerprint` 样本，是免费积累校准数据的通道。

## What Changes

- 新增 job kind `spy`：登录后开着带注入的浏览器，用户在页面里**右键捕获元素**，
  执行器实时上报候选定位 + 指纹 + 所在浮层
- 控制台新增 **Spy 工作台**：左侧 Explorer 树加「对象」分组，右侧复用录制面板的
  实时四列网格做「捕获篮」，编辑 key/name 后批量入库
- 入库走**现有** `POST /sites/{site_id}/objects`，不新增后端表、不改对象 schema
- 捕获的 `Target` 带 `fingerprint`，与录制链路同源

**最小版**：不做流程步骤批量改绑 `object_id`、不做跨环境对象对齐、不做对象引用统计、
不做视觉 diff。iframe 捕获沿用 `IframeNotSupported` 口径明确报不支持。

## Capabilities

### New Capabilities

- `object-spy`：站点对象的可视化捕捉与入库——捕获会话的交互、上报内容、
  入库约束、不支持场景的报错口径

### Modified Capabilities

（无。对象 CRUD 与 job 解析行为不变。）

## Impact

- **协议**（`packages/protocol`）：`JobKind` 增加 `spy`；复用 `record_start_path`、
  auth、`RunOptions`，不新增 Job 字段
- **执行器**（`packages/executor`）：`recorder.js` 加 spy 模式分支（右键捕获、悬停高亮），
  `recorder.py` 识别 spy 模式只转发捕获事件；站点放行预检对 spy 生效
- **控制面**（`apps/control-plane`）：新增 `POST /sites/{site_id}/spy/start` 派 job；
  复用 run control（stop）与 SSE 事件流；对象 API 零改动
- **控制台**（`web/src`）：`ExplorerTree` 加 `object` 节点；新 `SpyWorkspace`
  + `useObjects` hook + `client.ts` 对象端点；复用 `record-live-*` 样式
- **前置依赖**：无硬依赖；建议在真站「现录」验收之后做，但本地 fixture 可先开发自测
- **未纳入**：步骤改绑、对象版本历史、跨环境同步、引用计数

