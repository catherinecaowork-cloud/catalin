# Tasks:report-export

- [x] 1. `domain/reports.py`:`build_report()` 聚合(Run + step.end 事件 →
      overview/steps/charts + 确定性总结文案)
- [x] 2. `api/reports.py`:`GET /reports/{run_id}`(JSON)、
      `GET /reports/{run_id}/export`(自包含 HTML 下载);注册 router
- [x] 3. 前端:`ModuleKind` + `MODULES` + icon;`report/ReportWorkspace.tsx`
      (运行选择 / 摘要卡 / SVG 图表 / 步骤表 / 导出按钮);AppEditor 挂载;
      顶栏「报告」入口
- [x] 4. 测试:`tests/test_report_api.py` 3 条(聚合口径 / 自包含断言 / 404);
      真实运行数据端到端验证(导出 HTML 截图核对渲染)
- [x] 5. `tsc` + `npm run build` 通过;待按 change 提交

## Spec delta:report-export

### Requirement: 报告聚合口径

报告 SHALL 以 Run 及其 `step.end` 事件为唯一数据源,SHALL NOT 引入新的持久化。
概述 SHALL 含结论、通过/失败/跳过数、时长;步骤明细 SHALL 含状态、消息、耗时。

### Requirement: 导出自包含

导出物 SHALL 为单文件 HTML,样式与图表(SVG)全部内联,SHALL NOT 引用外部
脚本/样式/字体;离线打开时图表与结论完整(截图 URL 例外,同内网可点开)。

### Requirement: 图表数据可视

控制台报告页与导出 HTML SHALL 呈现同口径图表:通过率、状态分布、步骤耗时。
图表 SHALL 为纯 SVG,不引入图表库依赖。
