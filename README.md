# CNU Teaching Evaluation Automation

[![Build](https://github.com/zzz0620/cnu-teaching-evaluation-automation/actions/workflows/ci.yml/badge.svg)](https://github.com/zzz0620/cnu-teaching-evaluation-automation/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/zzz0620/cnu-teaching-evaluation-automation)](https://github.com/zzz0620/cnu-teaching-evaluation-automation/releases)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

面向 Windows 的首都师范大学（树维 EAMS）量化评教辅助填写工具。启动时自动探测本机已安装的 Chromium 内核浏览器（Microsoft Edge、Google Chrome、Brave、Vivaldi、Opera、360 极速浏览器、QQ 浏览器等）并在终端选择；打开浏览器后全程在**右侧 Shadow DOM 悬浮面板**中操作，**无需在浏览器和终端之间来回切换**。

默认安全边界：人工完成登录与验证码、进表后先手动选分再填充、默认手动最终提交；不保存账号密码，也不绕过验证码。

## 主要特性

- **自动探测与选择浏览器（`v3.0.0` 新增）**：启动时只读扫描常见安装目录与 Windows `App Paths` 注册表，列出可用 Chromium 浏览器供编号选择（支持直接粘贴自定义 `.exe` 路径，或用 `--browser=chrome` 单次指定）；非 Chromium 内核浏览器（如系统原版 Firefox）会明确提示跳过。不同浏览器自动隔离用户数据目录（Edge 沿用 `.edge-profile/`，其余保存于 `.browser-profiles/<id>/`）。
- **无终端切换交互**：选定浏览器后，右侧悬浮面板支持拖拽、收起/展开，与教务页面样式及表单 DOM 完全隔离。
- **适配真实菜单与多教师列表**：支持顶部悬停二级菜单（默认「量化评教 → 量化评教」），优先扫描内容 iframe，按单个教师入口识别同行多教师课程的待评/已评状态。
- **逐师选分与重填覆盖**：进表后读取当前问卷的真实分档文案（默认 `5` 分为满分），选分后一键填充，换分可再次点击覆盖；双向深浅度题（如 `过浅 / 较浅 / 适中 / 较深 / 过深`）默认优先选「适中」。
- **随机评语池**：按题干关键字区分「教学特色/优点」与「改进/不足/建议」，默认各内置 6 条候选评语并随机抽取，自动避免相邻两位教师连重；支持浮窗内「换一批」与临时编辑。
- **一键全部自动评教**：选择页与表单页均提供一键全自动按钮（5 秒内二次点击确认防误触），执行中随时可点红色「停止全部自动」即时中止；遇到弹窗拦截未跳转或加载超时自动暂停并显示提示。
- **固定配置与兼容迁移**：支持 `schemaVersion: 3` 配置（自动迁移旧版 v1 / v2），可在 `evaluation.config.json` 中预设默认浏览器、关闭启动询问，或锁定固定分数与固定提交模式。
- **防配置目录占用**：退出时默认关闭本次启动的浏览器窗口（`closeBrowserOnExit: true`）；若数据目录仍被占用，自动改用独立临时窗口启动并提示。

## 使用流程

1. 直接双击根目录 `start.bat`、执行 `npm start`，或从 [Releases](https://github.com/zzz0620/cnu-teaching-evaluation-automation/releases) 下载独立 `cnu-teaching-evaluation-automation.exe` 放到单独目录运行（无需安装 Node.js）。
2. 程序在终端列出探测到的本机可用浏览器，输入编号（直接回车选默认，或粘贴其他 Chromium `.exe` 完整路径）。
3. 在弹出的浏览器窗口中手动完成登录和验证码（后续无需再切回终端）。
4. 登录后自动悬停展开顶部「量化评教」并进入评教选择页（也可点浮窗「进入量化评教」或手动点击页面菜单）。
5. 在评教选择页可直接点击左侧表格中任意老师的「进行评教」，或点浮窗「进入下一位待评」。
6. 进入评教表后，在右侧浮窗查看课程名、被评教师与真实分档文案：
   - 选择分数（默认 `5` 分为满分；`过浅~过深` 类题默认选「适中」），按需勾选「随机抽取评语」、点「换一批」或展开修改本次评语。
   - 点击 **「按 X 分填充」**；改分时切换分数后再次点击即可覆盖重填。
   - 也可点击 **「一键全部自动评教（按 X 分）」**（二次点击确认）自动连续完成剩余待评教师，过程中随时可点 **「停止全部自动」** 中止。
7. 手动模式下核对无误后点击网页底部「提交」（或浮窗「提交当前」）；也可点「返回列表」跳过当前教师。

> 独立 exe 未签名，Windows SmartScreen 可能提示未知发布者；请仅从官方 Release 下载并核对 `SHA256SUMS.txt`。

## 浏览器、固定分数与固定提交配置

首次运行会在项目根目录（源码/`start.bat` 模式）或 `.exe` 同级目录自动生成 `evaluation.config.json`，完整字段见 [docs/CONFIGURATION.md](docs/CONFIGURATION.md)。常用配置：

```json
{
  "browser": {
    "preferred": "",
    "promptOnStart": true,
    "executablePath": "",
    "profileBaseDir": ".browser-profiles"
  },
  "closeBrowserOnExit": true,
  "workflow": {
    "autoNavigateAfterLogin": true,
    "autoOpenNextTask": false
  },
  "scoring": {
    "fixed": false,
    "defaultScore": 5,
    "preferNeutralForBipolar": true
  },
  "evaluation": {
    "randomTextAnswers": true
  },
  "submission": {
    "fixed": false,
    "autoSubmit": false
  }
}
```

- `browser.promptOnStart`：设为 `true`（默认）每次启动在终端选择浏览器；设为 `false` 则直接启动 `browser.preferred`（如 `chrome`、`msedge`）或首个探测到的浏览器。
- `scoring.fixed`：设为 `true` 后，进入评教表自动按 `defaultScore` 填充一次。
- `submission.autoSubmit`：设为 `true` 后，填充完自动点击提交并接受确认弹窗。
- `submission.fixed`：设为 `true` 后，锁定 `autoSubmit` 配置，禁止在浮窗中切换（锁定手动提交时也会禁用「一键全部自动评教」）。
- 浮窗右下角提供 **「暂停自动 / 恢复自动」** 与 **「存为默认」**（仅回写未被 `fixed` 锁定的选项）。

## 从源码运行与命令

运行要求：Windows 10/11、至少安装一个 Chromium 内核浏览器（推荐 Edge 或 Chrome）；源码模式需 Node.js 22+。

```powershell
npm ci
npm run browsers
npm run check
npm test
npm run self-test
npm start
```

常用参数与子命令（同样可通过 `start.bat` 或 `.exe` 透传）：

- `start.bat browsers`：仅探测并打印本机浏览器列表。
- `start.bat --browser=chrome`：跳过交互菜单，直接用 Chrome 启动。
- `start.bat self-test --browser=chrome`：使用指定浏览器运行内置无头沙盒测试。
- `start.bat check`：校验配置并显示已探测到的浏览器数量。
- `start.bat diagnose`：将当前页面截图与各 frame 文本/HTML 保存到本地 `diagnostics/`（可能含个人信息，切勿公开上传）。

## 构建独立 EXE

```powershell
npm run build:exe
```

输出位于 `release/`：

- `cnu-teaching-evaluation-automation.exe`
- `evaluation.config.example.json`
- `SHA256SUMS.txt`
- `LICENSE.txt` / `NOTICE.md` / `THIRD_PARTY_NOTICES.md` / `third-party-licenses.zip`

## 项目结构

```text
src/
  browsers.js                   Windows 浏览器只读探测、终端选择与独立数据目录解析
  config.js                     默认配置、旧版 v1/v2 迁移与入口校验
  automation.js                 页面状态机、悬停导航、任务列表解析与表单填写
  panel.js                      注入主文档的 Shadow DOM 悬浮面板
  index.js                      浏览器启动、目录占用兜底与交互会话主循环
tests/mock-flow.test.js         本地模拟教务流程与浏览器选择端到端测试
scripts/                        SEA 独立 exe 打包与补丁脚本
docs/
  CONFIGURATION.md              完整配置说明
  PROJECT_SUMMARY.md            版本特性与验证状态摘要
.github/workflows/              CI 检查与 tag 自动打包 Release 工作流
start.bat                       Windows 一键启动脚本
evaluation.config.example.json  公开配置模板
```

## 安全与许可

- 不在配置、日志或仓库中保存账号、密码、Token、Cookie；`evaluation.config.json`、`.edge-profile/`、`.browser-profiles/`、`diagnostics/` 已加入 `.gitignore`。
- 安全与隐私约定见 [SECURITY.md](SECURITY.md)，贡献规范见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 项目由 **zzz** 发起并维护，权属与第三方许可见 [COPYRIGHT.md](COPYRIGHT.md) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。源码按 [MIT License](LICENSE) 开源。
