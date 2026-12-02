# 设计:report-export

数据全部来自已有 Run + RunEvent(`step.end` 事件带 label/status/message/elapsed/
screenshot),不落新表。

## 决策 1:聚合在控制面,渲染两份共用同一口径

`domain/reports.py` 的 `build_report(session, run_id)` 产出结构化报告 dict:

```
overview:   run_id / flow 名 / status / 起止 / 时长 / passed / failed / skipped
steps:      [{seq, label, action, status, message, elapsed_ms, screenshot}]
charts:     pass_rate / status_counts / step_durations(纯数据)
```

- `GET /api/v1/reports/{run_id}` 直接回这个 dict(控制台画图用)
- `GET /api/v1/reports/{run_id}/export` 用同一份 dict 渲染自包含 HTML
  (Python 拼字符串 + 内联 SVG),`Content-Disposition: attachment` 下载

两份渲染(SVG 前端一份 / 导出一份)不共享代码,但**数据同源**——报告口径永远一致。

## 决策 2:HTML 自包含、零外部依赖

导出物是单个 `.html`:内联 CSS、内联 SVG 图表、截图以**控制台 URL** 形式引用
(收报告的人与平台同内网,可点开;离线打开则图不显示但表格/图表/结论完整)。
文件名 `report-<run_id前8>-<flow名>.html`。

## 决策 3:图表纯 SVG,不引库

- 通过率:环形(donut)——总步数为环,通过段绿色
- 状态分布:水平堆叠条(passed/failed/skipped)
- 步骤耗时:水平条形,失败步红色标出

控制台与导出 HTML 图表形态一致,同一套配色变量。

## 决策 4:总结文案是确定性规则,不调模型

「N 步通过 / M 步失败 / K 跳过,失败集中在 X」——由聚合数据直接生成,
符合「日常回归零模型调用」的平台原则;将来要 AI 解读,加在同一条链路上。
