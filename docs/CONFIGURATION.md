# 配置指南

程序只读取 exe 或项目根目录旁边的 `evaluation.config.json`（首次运行自动从模板生成，兼容旧版 v1 / v2 配置自动迁移）。

## 浏览器探测与选择（`browser`）

```json
"browser": {
  "preferred": "",
  "promptOnStart": true,
  "executablePath": "",
  "profileBaseDir": ".browser-profiles"
}
```

| 字段 | 含义 |
| --- | --- |
| `preferred` | 默认高亮浏览器标识或名称（如 `msedge`、`chrome`、`brave`、`vivaldi`、`opera`、`360chromex`、`360chrome`、`qqbrowser`）；留空时默认排在第一位的已探测浏览器 |
| `promptOnStart` | `true`（默认）：启动时在终端列出探测到的本机 Chromium 内核浏览器供编号选择（也可直接粘贴 `.exe` 路径）；`false`：跳过询问直接启动默认浏览器 |
| `executablePath` | 可选，显式指定自定义 Chromium 浏览器 `.exe` 完整路径（优先作为默认项） |
| `profileBaseDir` | 非 Edge 浏览器的独立用户数据根目录（默认 `.browser-profiles`，按浏览器分目录保存以防配置串用；Edge 继续复用 `edgeProfileDir` 即 `.edge-profile`） |

> 命令行可用 `npm run browsers`（或 `start.bat browsers` / `exe browsers`）查看本机探测结果，也可用 `--browser=chrome` 或 `--browser="完整路径.exe"` 单次跳过终端选择。非 Chromium 内核浏览器（如系统原版 Firefox）会被识别并在列表中提示跳过。

## 打分与固定分数（`scoring`）

```json
"scoring": {
  "fixed": false,
  "defaultScore": 5,
  "minScore": 1,
  "maxScore": 5,
  "preferNeutralForBipolar": true,
  "neutralOptionTexts": ["适中", "合适", "正好", "恰当", "刚好"]
}
```

| 字段 | 含义 |
| --- | --- |
| `fixed` | `false`（默认）：进入每位教师评教表后先等待在 Edge 右侧浮窗选分再点填充；`true`：进表后自动按 `defaultScore` 填充一次（仍可在浮窗点「暂停自动」或改分重填） |
| `defaultScore` | 默认高亮分数（以及 `fixed: true` 时自动使用的分数） |
| `minScore` / `maxScore` | 打分区间（整数，跨度不超过 10），按比例映射到表单实际选项档位 |
| `preferNeutralForBipolar` | `true` 时，遇到 `过浅 / 较浅 / 适中 / 较深 / 过深` 这类双向题优先选中间的「适中」，不随满分拉到极端项 |
| `neutralOptionTexts` | 用于识别双向题中间选项的关键字列表 |

## 提交策略与固定提交（`submission`）

```json
"submission": {
  "fixed": false,
  "autoSubmit": false,
  "submitButtonTexts": ["提交", "保存并提交", "完成评价"],
  "confirmButtonTexts": ["确定", "确认", "是", "OK"]
}
```

| 字段 | 含义 |
| --- | --- |
| `fixed` | `false`（默认）：可在浮窗内随时勾选/取消「填后自动提交」；`true`：锁定为配置文件里的 `autoSubmit` 值，浮窗中禁止误切 |
| `autoSubmit` | `false`（默认）：只填充并滚动到底部提交按钮附近，由用户核对后手动提交；`true`：填充后自动点击提交并接受确认弹窗 |
| `submitButtonTexts` | 提交按钮可见文字或 `value` |
| `confirmButtonTexts` | 页面内确认弹窗按钮文字（单字如 `是` 仅精确匹配） |

> 组合示例：
> - **逐师选分 + 手动提交（默认）**：`scoring.fixed: false`，`submission.autoSubmit: false`
> - **逐师选分 + 选完一点即提交**：`scoring.fixed: false`，`submission.autoSubmit: true`
> - **固定 5 分自动填 + 人工核对提交**：`scoring.fixed: true`，`scoring.defaultScore: 5`，`submission.autoSubmit: false`
> - **固定 5 分 + 固定自动提交 + 自动下一位**：`scoring.fixed: true`，`submission.fixed: true`，`submission.autoSubmit: true`，`workflow.autoOpenNextTask: true`（运行中随时可在浮窗点「暂停自动」）

## 页面导航与任务列表（`workflow`）

- `autoNavigateAfterLogin`：登录完成后自动尝试执行一次导航（默认 `true`；仅触发一次，不抢占手动切页）。
- `autoOpenNextTask`：从评教表返回列表后是否自动打开下一位待评教师（默认 `false`）。
- `navigationSteps`：支持悬停菜单与普通点击：
  - `name`：日志名称。
  - `pageKeywords`：点击前页面应包含的任意关键字。
  - `hoverTexts`：点击前需要先鼠标悬停展开子菜单的文字（如首师大顶部菜单 `["量化评教"]`）。
  - `clickTexts`：实际点击的入口文字，优先匹配真实链接（跳过 `href="#"` 占位节点）。
  - `nextPageKeywords`：到达目标页后应出现的任意关键字。
  - `optional`：匹配不到时是否跳过。
- `taskList`：优先在内容 iframe 中按单个入口链接提取待评/已评任务，排除顶部导航与面包屑，支持同一课程行包含多名教师（如 `教师A(进行评教) 教师B(进行评教)`）。

## 答案映射与评语（`evaluation`）

- `scaleKeywords`：从低分到高分的 5 档语义词表，用于自动判断表单选项是升序还是降序。
- `fallbackOrder`：无法从文字或 `value` 判断顺序时的默认方向（首师大表单为 `ascending`，即从低到高）。
- `overwriteExisting`：重新选分点击填充时是否覆盖已选/已填项（默认 `true`）。
- `randomTextAnswers`：是否从候选评语池中随机抽取评语（默认 `true`，并自动避免连续两位教师抽到同一条）。
- `subjectiveRules`：按题干关键字匹配候选评语池（支持 `answers` 数组随机抽取，兼容旧版单条 `answer` 字符串；默认区分「教学特色/优点」与「改进/不足/建议」各 6 条）。
- `textAnswers`：未命中 `subjectiveRules` 时使用的回退评语池。
- `checkboxMode`：`first` / `all` / `none`；`selectMode`：`preferred-or-first` / `preferred-only` / `none`。
- `fillOptionalTextInputs`：是否填写非只读、非搜索/学号/学期类的普通文本输入框（默认 `false`）。

## 运行参数（`runtime` 与浏览器）

- `closeBrowserOnExit`：程序退出时是否关闭本次启动的浏览器窗口（默认 `true`，避免残留进程锁住数据目录；若目录仍被占用会自动改用独立临时窗口并提示）。
- `runtime.pollIntervalMs`：检测页面状态与刷新浮窗的间隔毫秒数（默认 `600`，最小 `200`）。
- `runtime.maxEvaluations`：单次自动运行最多提交份数，`0` 表示不限制。
- `runtime.diagnosticsDir`：`diagnose` 模式导出截图与各 frame HTML/文本的目录。
