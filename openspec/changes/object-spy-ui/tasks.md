# Tasks：对象库 Spy Web UI

按依赖顺序；每节完成后跑对应验证再进下一节。

## 1. 协议与执行器（捕获端）

- [x] 1.1 `JobKind` 增加 `"spy"`（`packages/protocol/autotest_protocol/job.py`）；
      确认 `Job` 复用 `record_start_path` / `auth` / `RunOptions`，不新增字段
- [x] 1.2 `recorder.js` 增加 spy 模式分支：`window.__atpSpyMode` 悬停高亮
      （outline + 属性标记，不碰布局）、`contextmenu` 捕获 emit
      `spy.element`（describe + fingerprint + context + widget/panel + capture_index）、
      canvas / iframe 走 `spy.unsupported`
- [x] 1.3 `recorder.py` 识别 spy 模式：共享登录 / 站点放行预检 / 停止轮询，
      只转发 `spy.element` / `spy.unsupported`，丢弃步骤类事件；
      `run.end` summary 带捕获计数
- [x] 1.4 单测：`spy.element` 载荷 → `Target` 映射（候选排序去重、fingerprint
      保留、`is_empty` 指纹、iframe 拒绝）扩展进 `tests/test_object_repository.py`

## 2. 控制面（派单与事件）

- [x] 2.1 `POST /sites/{site_id}/spy/start`：校验站点 + 凭证，构造
      `kind="spy"` 的 Job 与 Run（headless 必须 False，标签门禁沿用开窗口径）；
      另加 `GET /sites/{site_id}/spy/{run_id}` 按 RunEvent 重建捕获篮
- [x] 2.2 复用 `GET /runs/{run_id}/control` 停止链路；捕获事件经
      `POST /runs/{run_id}/events` 落 RunEvent（seq 排序，SSE 快照补齐同链路）；
      控制台轮询 `GET spy/{run_id}` 快照式补齐
- [x] 2.3 事件接口鉴权核对：`spy.element` 载荷不含凭证明文（redact 口径复查，
      载荷键为 target/context/text，均不命中敏感键）

## 3. 控制台（Explorer + Spy 工作台）

- [x] 3.1 `useObjects` hook（list/create/patch/delete 走现有 API，`client.ts` 复用 `api()`）
- [x] 3.2 `ExplorerTree`：`ExplorerNodeKind` 加 `"object"`；站点下「对象库」分组
      （label=name、sub=key）；右键菜单编辑/删除（复用 PromptModal / ConfirmModal）
- [x] 3.3 `SpyWorkspace`：空态起 `SpyStartModal`（凭证 + 起始路径）→ 轮询捕获攒篮；
      复用 `record-live-grid` 四列网格（行选中展开候选勾选）；
      入口：Explorer 搜索栏「捕获」按钮 + `openModule("spy")` 模块 tab
- [x] 3.4 捕获篮编辑：key 建议（section·label 归一）、name、候选勾选；
      批量入库调现有 `POST /sites/{site_id}/objects`，409 行内标错不整批失败；
      `spy.unsupported` 行内提示
- [x] 3.5 `tsc --noEmit` 干净 + `npm run build` 成功

## 4. 自测与验收

- [x] 4.1 `scripts/selftest_object_spy.py`：本地 fixture 页（含 iframe / canvas），
      断言右键捕获 → 事件 → Target 映射闭环、正常操作不产生事件、悬停高亮、
      右键菜单被拦截；已收编进 `tests/test_selftests.py`（browser 标记）
- [ ] 4.2 手工链路：开 Spy → 捕获三个元素 → 入库 → Explorer 出现 → PATCH 改名 →
      重新打开捕获篮为空（会话态不持久）——需要带桌面的本机跑控制台 + worker，
      代码侧已由 API 测试覆盖大半（`tests/test_spy_api.py` 6 条）
- [ ] 4.3 真站验收（待内网环境，不假装完成）：捕获 4 个 PO 卡片控件入库；
      一条流程步骤改绑 `object_id` 回放通过（同时喂指纹阈值样本）

## 5. 文档

- [x] 5.1 `README.md`：「还没做」移除 Spy UI 一条；「接入一个真实站点」补
      Spy 用法一段
- [x] 5.2 `docs/platform-restructure-plan.md` 排期表勾掉「对象库 + Spy」的对象库 UI 部分
- [x] 5.3 `openspec/PROGRESS.md` 记录本轮

