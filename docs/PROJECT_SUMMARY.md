# 项目总结

版本：`v3.0.0`（2026-12-09）

## 核心成果

- **浏览器自动探测与终端选择（`v3.0.0`）**：新增 [src/browsers.js](../src/browsers.js)，只读扫描常见 Windows 安装目录与 `App Paths` 注册表，启动时在终端列出可用 Chromium 内核浏览器（Edge、Chrome、Brave、Vivaldi、Opera、Chromium、360 极速浏览器 X/普通版、QQ 浏览器）供编号选择，支持粘贴自定义 `.exe` 路径、`browsers` 子命令查看列表与 `--browser=` 单次指定；非 Chromium 内核浏览器（如系统原版 Firefox）会明确提示跳过。不同浏览器按独立目录隔离会话数据（Edge 沿用 `.edge-profile/`，其余保存于 `.browser-profiles/<id>/`）。
- 适配首都师范大学教务系统（`urp.cnu.edu.cn`）真实页面结构：首页顶部悬停二级菜单「量化评教 → 量化评教」、`iframe#iframeMain` 列表页同行多教师入口（`教师名(进行评教)`），以及位于 `div#question-list`（`form#actionForm` 外）的评教表单控件。
- 选定浏览器后全程在注入主文档 Shadow DOM 的右侧悬浮面板（[src/panel.js](../src/panel.js)）中操作，无需来回切回终端；支持拖拽、收起/展开、选分、改分覆盖重填、随机评语「换一批」、折叠编辑评语、暂停/恢复自动与「存为默认」。
- 导航引擎支持悬停展开二级菜单（`hoverTexts`）、优先点击真实链接（跳过 `href="#"` 占位锚点）与单字确认词精确匹配；页面状态机区分 `login / home / list / form`，排除导航栏、面包屑与学期筛选表单。
- 打分引擎支持按目标分数映射升/降序量表（默认 `5` 分为满分，读取空 `value` 单选框 `<label>` 文案），双向深浅度题（如 `过浅~过深`）默认优先选「适中」。
- 主观题支持候选评语池与随机抽取（`evaluation.randomTextAnswers` 默认 `true`、`subjectiveRules[].answers` 数组，兼容旧版单条 `answer` 字符串），自动避免相邻两位教师连重。
- 浮窗列表页与表单页支持「一键全部自动评教（按当前分数）」（5 秒内二次点击确认；执行中可随时点红色「停止全部自动」即时中止；若 `submission.fixed: true` 且 `autoSubmit: false` 则自动禁用）。
- 配置 `schemaVersion: 3` 新增可选 `browser` 字段（兼容旧版自动合并与 v1 / v2 迁移），默认保持人工登录/验证码、逐师选分与手动最终提交；未新增运行时依赖。
- 提供 Windows 一键启动脚本 `start.bat`；默认 `closeBrowserOnExit` 为 `true`，遇 `ProcessSingleton` / `Error code: 32` 目录占用自动改用独立临时窗口并提示。

## 验证状态

- 公开仓残留复扫（内部工作流标识、本地绝对路径与隐私关键字）：通过。
- 本机只读探测（`start.bat browsers` / `start.bat check`）：通过，识别 Microsoft Edge 与 Google Chrome，跳过 Mozilla Firefox。
- 本地模拟与浏览器选择测试（`npm test`）：通过（覆盖目录 + 注册表探测、去重、非 Chromium 过滤、终端交互选择含非法输入重问、默认值/静默/`--browser` 分支、独立数据目录隔离，以及 12 项教务流程与双教师一键全自动闭环）。
- 双浏览器无头沙盒实测（`self-test --browser=msedge`、`self-test --browser=chrome`）及 Chrome 独立持久数据目录启动：均通过。
- 本地独立 `.exe` 构建与空目录冒烟（`--version` / `browsers` / `check` / Edge & Chrome 双 `self-test`）：通过，输出 `cnu-teaching-evaluation-automation 3.0.0`，体积 `92,975,616` 字节，本地构建 SHA-256 为 `457ce8a7a9960c4f141f0f1f73935e2dfcbe36d85c6e439a7fd8f4c55bb0a690`（GitHub Release 产物由 Actions 重新构建，请以对应 Release 的 `SHA256SUMS.txt` 为准）。
- 真实账号提交写入测试：未执行。

## 风险

- 仅支持 Chromium 内核浏览器；未在 360 极速、QQ 浏览器、Brave、Vivaldi、Opera 上做实机验证，若厂商魔改启动参数导致不兼容，建议切回 Edge 或 Chrome。
- 其他课程类别问卷若出现非标准自绘控件或未覆盖的双向题词表，可在 `evaluation.config.json` 中补充 `scoring.neutralOptionTexts`、`evaluation.scaleKeywords` 或 `evaluation.subjectiveRules`。
- 若提交后页面触发前端校验弹窗且表单未跳转，程序会自动停止自动流程并在浮窗显示弹窗文案。
- 独立 `.exe` 未使用商业代码签名证书，Windows SmartScreen 可能提示未知发布者；请从官方 Release 下载并核对 `SHA256SUMS.txt`。
