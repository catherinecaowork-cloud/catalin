# Spec Delta：object-spy

## Purpose

定义「站点对象的可视化捕捉与入库」的对外行为：捕获会话怎么开、捕获到什么、
入库约束是什么、不支持的元素怎么报。对象 CRUD 与 `object_id` 解析的既有行为不变。

## ADDED Requirements

### Requirement: 捕获会话由执行器执行且必须开窗

Spy 会话 SHALL 作为 `kind="spy"` 的 job 派给执行器，SHALL NOT 由控制面直接打开页面。
会话 SHALL 使用带登录态的浏览器（复用站点凭证），且 SHALL 以开窗模式运行。

#### Scenario: 控制面不碰浏览器

- **WHEN** 用户在控制台发起 Spy
- **THEN** 控制面创建 `kind="spy"` 的 Run 并入队，页面打开与元素捕获全部发生在执行器

#### Scenario: 无可开窗执行器

- **WHEN** 在线执行器全部声明不能开窗
- **THEN** 任务不被领取，控制台提示缺什么，SHALL NOT 静默改为无头

### Requirement: 捕获动作与上报内容

捕获 SHALL 以页面内右键触发。每次捕获 SHALL 上报一条 `spy.element` 事件，
包含候选定位（按稳定性排序）、语义指纹、所在浮层（scope/section）与控件识别。
正常操作 SHALL 不被捕获。

#### Scenario: 右键捕获一个输入框

- **WHEN** spy 会话中用户右键某个输入框
- **THEN** 控制台捕获篮新增一行，能看到候选定位清单与建议 key

#### Scenario: 重复捕获同一元素

- **WHEN** 同一元素被右键两次
- **THEN** 捕获篮两行并存但指纹一致可见，入库前由用户决定去留；平台不静默合并

### Requirement: 捕获数据即 Target

一条捕获 SHALL 可无损映射为 `Target`（candidates + fingerprint + scope）。
入库 SHALL 走既有对象 API，对象 key 在站点内唯一，冲突 SHALL 定位到具体行。

#### Scenario: 入库

- **WHEN** 用户在捕获篮补齐 key 后点批量入库
- **THEN** 对象出现在该站点的对象列表中，target 与捕获时一致（含指纹）

#### Scenario: key 冲突

- **WHEN** 捕获篮某行 key 与库中已有对象重复
- **THEN** 仅该行报冲突，其余行照常入库，SHALL NOT 整批失败

### Requirement: 不支持的元素明确报错

iframe 内元素与 canvas SHALL NOT 入捕获篮，SHALL 以 `spy.unsupported` 事件上报
并附原因，控制台行内可见。

#### Scenario: 右键落在 iframe 内

- **WHEN** 捕获目标位于子 frame
- **THEN** 控制台提示「iframe 元素暂不支持」，捕获篮不变，不产出坏对象

### Requirement: 会话停止与数据归宿

用户 SHALL 能从控制台停止会话；停止后捕获篮 SHALL 仍可编辑与入库（数据在控制台内存）。
刷新控制台页面后未入库的捕获 SHALL 视为放弃，平台不持久化捕获草稿。

#### Scenario: 停止后保存

- **WHEN** 用户停止会话后补齐 key 并入库
- **THEN** 入库成功，与在线时保存行为一致

#### Scenario: 未入库即刷新

- **WHEN** 捕获篮有未保存内容且控制台页面被刷新
- **THEN** 捕获篮为空，对象库不变

