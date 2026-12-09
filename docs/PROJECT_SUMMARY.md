# 项目总结

版本：`v2.0.0`（2026-12-09）

## 核心成果

- 适配首都师范大学教务系统（`urp.cnu.edu.cn`）真实页面结构：首页顶部悬停二级菜单「量化评教 → 量化评教」、`iframe#iframeMain` 列表页同行多教师入口（`教师名(进行评教)`），以及位于 `div#question-list`（`form#actionForm` 外）的评教表单控件。
- 移除运行期终端回车阻塞，新增注入在主文档 Shadow DOM 中的 Edge 悬浮面板（[src/panel.js](../src/panel.js)），支持拖拽、收起/展开、选分、改分覆盖重填、随机评语「换一批」、折叠编辑评语、暂停/恢复自动与「存为默认」。
- 导航引擎支持悬停展开二级菜单（`hoverTexts`）、优先点击真实链接（跳过 `href="#"` 占位锚点）与单字确认词精确匹配。
- 页面状态机区分 `login / home / list / form`，排除导航栏、面包屑与学期筛选表单，避免把登录页语言单选或筛选控件误判为评教表。
- 打分引擎支持按目标分数映射升/降序量表（默认 `5` 分为满分，读取空 `value` 单选框 `<label>` 文案），双向深浅度题（如 `过浅~过深`）默认优先选「适中」。
- 新增主观题候选评语池与随机抽取（`evaluation.randomTextAnswers` 默认 `true`），支持 `subjectiveRules[].answers` 数组并兼容旧版单条 `answer` 字符串，自动避免相邻两位教师连重。
- 浮窗列表页与表单页新增「一键全部自动评教（按当前分数）」（需 5 秒内二次点击确认；执行中可随时点红色「停止全部自动」即时中止；若 `submission.fixed: true` 且 `autoSubmit: false` 则自动禁用）。
- 配置升级为 `schemaVersion: 3`（兼容 v1 / v2 自动迁移），默认保持人工登录/验证码、逐师选分与手动最终提交；未新增运行时依赖。
- 新增根目录 Windows 一键启动脚本 `start.bat`（支持双击启动及透传 `check` / `self-test` / `diagnose` 参数）。
- 默认 `closeBrowserOnExit` 设为 `true`，并在 `launchEdgeContext()` 捕获 `ProcessSingleton` / `Error code: 32` 占用冲突后自动改用独立临时 Edge 窗口并提示；终端补充状态切换日志与浮窗渲染失败去重日志。
- 清理仓库根目录及 `docs/` 下的内部工作流与对齐日志文档，同步公开说明文档。

## 验证状态

- 真实教务系统只读检查与单份无提交试填：已核对首页、列表页与实验实践类评估表（4 分填充、5 分覆盖重填、双向题选「适中」、双主观题匹配；`POST` 提交请求为 `0`）。
- 公开仓残留复扫（内部工作流标识、本地绝对路径与隐私关键字）：通过。
- 配置校验（`npm run check`）：通过。
- 本地模拟教务系统测试（`npm test`）：通过（12 项场景，覆盖登录页防误判、悬停二级菜单、同行多教师跳过已评、升/降序量表选分与覆盖、双向题开关、随机评语池防连重、Shadow DOM 浮窗隔离与单字精确匹配、强制返回列表、通用控件、逐师选分、固定分数自动填充，以及双教师「一键全部自动评教」连续提交闭环）。
- 内置沙盒自测（`npm run self-test`）：通过。
- 本地独立 `.exe` 构建与空目录冒烟（`--version` / `check` / `self-test`）：通过，体积 `92,961,792` 字节，本地构建 SHA-256 为 `5bac34686ae375046a94d545bcd4aacf341ea3aa4cf5f37f0ece3636856320dc`（GitHub Release 产物由 Actions 重新构建，请以对应 Release 的 `SHA256SUMS.txt` 为准）。
- 真实账号提交写入测试：未执行。

## 风险

- 其他课程类别问卷若出现非标准自绘控件或未覆盖的双向题词表，可在 `evaluation.config.json` 中补充 `scoring.neutralOptionTexts`、`evaluation.scaleKeywords` 或 `evaluation.subjectiveRules`。
- 若提交后页面触发前端校验弹窗且表单未跳转，程序会自动停止自动流程并在浮窗显示弹窗文案。
- 独立 `.exe` 未使用商业代码签名证书，Windows SmartScreen 可能提示未知发布者；请从官方 Release 下载并核对 `SHA256SUMS.txt`。
- 从 `v1.0.0` 升级时若目录内保留旧版 `evaluation.config.json`（导航为 `教学评价` 或旧单条评语），建议删除由程序重新生成或对照 `evaluation.config.example.json` 更新。
