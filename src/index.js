const { chromium } = require('playwright-core');
const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin: input, stdout: output } = require('node:process');
const { DEFAULT_CONFIG, mergeConfig, validateConfig } = require('./config');
const {
  detectInstalledBrowsers,
  findDefaultIndex,
  printDetectedBrowsers,
  resolveProfileDir,
  selectBrowser
} = require('./browsers');
const {
  clickByTexts,
  fillEvaluationForm,
  handleConfirmations,
  inspectPageState,
  openEvaluationTask,
  runConfiguredNavigation,
  settle,
  waitForEvaluationForm,
  waitForFormLeave
} = require('./automation');
const { renderPanel } = require('./panel');

const APP_NAME = 'cnu-teaching-evaluation-automation';
const APP_VERSION = '3.0.0';
const executableName = path.basename(process.execPath).toLowerCase();
const isSingleExecutable = executableName !== 'node.exe' && executableName !== 'node';
const rootDir = process.pkg || isSingleExecutable ? path.dirname(process.execPath) : path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'evaluation.config.json');
const exampleConfigPath = path.join(rootDir, 'evaluation.config.example.json');

async function main() {
  const args = process.argv.slice(2);
  const mode = args.find(arg => !arg.startsWith('--')) || (args.includes('--version') ? '--version' : 'run');
  const cliBrowser = args.find(arg => arg.startsWith('--browser='))?.slice('--browser='.length).trim() || '';
  if (mode === '--version' || mode === 'version') {
    console.log(`${APP_NAME} ${APP_VERSION}`);
    return;
  }

  const config = await loadConfig();
  const errors = validateConfig(config);
  if (errors.length) throw new Error(`配置校验失败：\n- ${errors.join('\n- ')}`);

  if (mode === 'browsers') {
    const detected = detectInstalledBrowsers(config);
    printDetectedBrowsers(detected, findDefaultIndex(detected.supported, config.browser));
    return;
  }
  if (mode === 'check') {
    const detected = detectInstalledBrowsers(config);
    console.log(`配置读取正常：${configPath}`);
    console.log(`导航步骤：${config.workflow.navigationSteps.length}`);
    console.log(`可用浏览器：${detected.supported.length} 个（${detected.supported.map(item => item.name).join(' / ') || '未检测到'}）`);
    console.log(`浏览器策略：${config.browser.promptOnStart ? '启动时终端选择' : `自动使用 ${config.browser.preferred || '首个可用浏览器'}`}`);
    console.log(`打分策略：默认 ${config.scoring.defaultScore} 分（${config.scoring.fixed ? '固定自动填充' : '逐师选择后填充'}）`);
    console.log(`提交策略：${config.submission.autoSubmit ? '自动提交' : '手动提交'}（${config.submission.fixed ? '配置已锁定' : '可在浮窗切换'}）`);
    return;
  }
  if (mode === 'self-test') {
    await runEmbeddedSelfTest(config, cliBrowser);
    return;
  }

  const selectedBrowser = await selectBrowser(config, { cliBrowser });
  let stopRequested = false;
  process.once('SIGINT', () => {
    stopRequested = true;
    console.log('\n收到退出指令，正在停止...');
  });

  const profileDir = resolveProfileDir(rootDir, config, selectedBrowser);
  console.log(`正在启动 ${selectedBrowser.name}（数据目录：${profileDir}）...`);
  const { browser, context, temporary } = await launchBrowserContext(selectedBrowser, profileDir, config);
  if (temporary) {
    console.log(`提示：配置目录 ${profileDir} 正被其他浏览器窗口占用，本次已自动改用临时窗口启动（关闭旧窗口后再次启动即可复用登录目录）。`);
  }

  const dialogControl = { autoAccept: false, messages: [] };
  const attachPageListeners = targetPage => {
    targetPage.on('dialog', async dialog => {
      const message = dialog.message();
      if (!dialogControl.autoAccept) return;
      dialogControl.messages.push(message);
      await dialog.accept().catch(() => {});
    });
  };
  for (const existing of context.pages()) attachPageListeners(existing);
  context.on('page', attachPageListeners);
  context.on('close', () => { stopRequested = true; });
  if (browser) browser.on('disconnected', () => { stopRequested = true; });

  try {
    const firstPage = context.pages()[0] || await context.newPage();
    await firstPage.goto(config.startUrl, { waitUntil: 'domcontentloaded' });

    if (mode === 'diagnose') {
      const rl = readline.createInterface({ input, output });
      try {
        await rl.question(`\n请在 ${selectedBrowser.name} 中登录并停在需要诊断的页面，然后回到这里按回车保存诊断文件...`);
      } finally {
        await rl.close();
      }
      const active = await pickActivePage(context);
      if (active) {
        await saveDiagnostics(active, config);
        console.log(`诊断文件已保存到：${path.resolve(rootDir, config.runtime.diagnosticsDir)}`);
      }
      return;
    }

    console.log(`已启动 ${APP_NAME} ${APP_VERSION}（${selectedBrowser.name}），配置文件：${configPath}`);
    console.log(`打分策略：默认 ${config.scoring.defaultScore} 分（${config.scoring.fixed ? '固定自动填充' : '进入表单后选分填充'}）`);
    console.log(`提交策略：${config.submission.autoSubmit ? '填后自动提交' : '手动检查提交'}（${config.submission.fixed ? '已锁定' : '可在浮窗切换'}）`);
    console.log(`后续操作全部在 ${selectedBrowser.name} 右侧浮窗中完成，无需切回终端。关闭浏览器或按 Ctrl+C 退出。`);

    await runInteractiveSession(context, config, dialogControl, () => stopRequested);
  } finally {
    if (config.closeBrowserOnExit || temporary) {
      await (browser ? browser.close() : context.close()).catch(() => {});
    } else {
      console.log(`\n程序已停止，${selectedBrowser.name} 窗口保持打开（再次启动前请先关闭该窗口，否则将使用临时窗口）。`);
    }
  }
}

async function launchBrowserContext(selectedBrowser, profileDir, config) {
  const baseOptions = {
    executablePath: selectedBrowser.executablePath,
    headless: false,
    slowMo: config.slowMoMs,
    args: ['--start-maximized']
  };
  try {
    const context = await chromium.launchPersistentContext(profileDir, { ...baseOptions, viewport: null });
    return { browser: null, context, temporary: false };
  } catch (error) {
    if (!/ProcessSingleton|Lock file can not be created|already in use/i.test(error.message)) throw error;
    const browser = await chromium.launch(baseOptions);
    const context = await browser.newContext({ viewport: null });
    return { browser, context, temporary: true };
  }
}

async function runInteractiveSession(context, config, dialogControl, shouldStop) {
  const session = {
    selectedScore: config.scoring.defaultScore,
    preferNeutral: config.scoring.preferNeutralForBipolar,
    randomComments: config.evaluation.randomTextAnswers,
    autoSubmit: config.submission.autoSubmit,
    autoOpenNext: config.workflow.autoOpenNextTask,
    batchAuto: false,
    batchScore: config.scoring.defaultScore,
    paused: false,
    busy: false,
    autoNavAttempted: false,
    scorePickedOnList: false,
    lastPendingCount: null,
    countedFormKey: '',
    completedSession: 0,
    lastKind: '',
    currentFormKey: '',
    currentComments: [],
    lastPickedComments: [],
    commentsVersion: 0,
    autoFilledKeys: new Set(),
    filledKeys: new Set(),
    status: { level: '', text: '等待页面就绪...' },
    latestPage: null,
    latestState: null,
    lastPanelError: ''
  };

  const setStatus = (text, level = '') => {
    session.status = { level, text };
    console.log(`[评教助手] ${text}`);
  };

  const reachedLimit = () => config.runtime.maxEvaluations > 0 && session.completedSession >= config.runtime.maxEvaluations;

  const syncPanel = async (page, state) => {
    if (!page || page.isClosed()) return;
    await renderPanel(page, buildPanelSnapshot(config, session, state), error => {
      if (error.message !== session.lastPanelError && !/Execution context was destroyed|Target page, context or browser has been closed/i.test(error.message)) {
        session.lastPanelError = error.message;
        console.error(`[浮窗] 渲染失败：${error.message}`);
      }
    });
  };

  const doGoToList = async (page, force) => {
    setStatus('正在进入量化评教列表...');
    try {
      await runConfiguredNavigation(page, config.workflow, config.timeouts, msg => console.log(`[导航] ${msg}`), { force });
      setStatus('已进入量化评教选择页。', 'ok');
    } catch (error) {
      session.batchAuto = false;
      setStatus(`${error.message}，也可直接在页面顶部菜单点击进入。`, 'warn');
    }
  };

  const doOpenNext = async page => {
    const opened = await openEvaluationTask(page, config.workflow.taskList);
    if (!opened.clicked) {
      session.batchAuto = false;
      setStatus('未找到可进入的待评教师。', 'warn');
      return false;
    }
    setStatus(`正在打开：${opened.task.label}...`);
    await settle(page, 250);
    const active = await pickActivePage(context) || page;
    const ready = await waitForEvaluationForm(active, config.timeouts.formReadyMs, config);
    if (ready.found) {
      setStatus(`已打开 ${ready.teacherName || opened.task.teacherName || opened.task.label} 的评教表。`, 'ok');
      return true;
    }
    session.batchAuto = false;
    setStatus('已点击评教入口，但等待表单超时（已停止自动流程）。', 'warn');
    return false;
  };

  const doSubmit = async (page, form) => {
    dialogControl.autoAccept = true;
    dialogControl.messages = [];
    try {
      const clicked = await clickByTexts(page, config.submission.submitButtonTexts, { targetFrame: form.frame });
      if (!clicked.clicked) {
        session.batchAuto = false;
        setStatus('未找到提交按钮，已停在当前页面。', 'warn');
        return false;
      }
      await handleConfirmations(page, config.submission.confirmButtonTexts, config.timeouts.confirmationMs, form.formKey, config);
      const transition = await waitForFormLeave(page, form.formKey, config.timeouts.formReadyMs, config);
      if (transition.left) {
        session.countedFormKey = form.formKey;
        session.completedSession += 1;
        setStatus(`已提交（${form.teacherName || form.courseName || '当前表单'}），累计 ${session.completedSession} 份。`, 'ok');
        return true;
      }
      const notice = dialogControl.messages.at(-1);
      session.batchAuto = false;
      session.paused = true;
      setStatus(notice ? `页面提示：${notice}（已暂停自动流程）` : '提交后仍停留在当前表单，请检查必填项或提示。', 'err');
      return false;
    } finally {
      dialogControl.autoAccept = false;
    }
  };

  const doFill = async (page, form, options) => {
    const score = clampScore(options.score, config.scoring);
    const preferNeutral = Boolean(options.preferNeutral);
    const result = await fillEvaluationForm(page, { ...config.evaluation, randomTextAnswers: session.randomComments }, {
      targetFrame: form.frame,
      scoring: config.scoring,
      score,
      preferNeutralForBipolar: preferNeutral,
      overwriteExisting: true,
      textAnswers: options.textAnswers,
      scrollToBottom: !options.submit,
      submitButtonTexts: config.submission.submitButtonTexts
    });
    session.filledKeys.add(form.formKey);
    const parts = [`单选 ${result.radioGroups} 组`];
    if (result.bipolarGroups > 0) parts.push(`含 ${result.bipolarGroups} 题选「适中」`);
    if (result.numberInputs > 0) parts.push(`分值框 ${result.numberInputs} 项`);
    if (result.checkboxes > 0) parts.push(`多选 ${result.checkboxes} 项`);
    if (result.selects > 0) parts.push(`下拉 ${result.selects} 项`);
    if (result.textFields > 0) parts.push(`文本 ${result.textFields} 项`);
    setStatus(`已按 ${score} 分填充：${parts.join('，')}。`, 'ok');
    if (options.submit && (!options.requireBatch || (session.batchAuto && !session.paused))) {
      await doSubmit(page, form);
    }
  };

  const runAction = async action => {
    if (shouldStop()) return;
    const page = await pickActivePage(context) || session.latestPage;
    if (!page || page.isClosed()) return;

    if (action.type === 'stopBatchAuto') {
      session.batchAuto = false;
      session.paused = true;
      setStatus('已停止一键全部自动评教。', 'warn');
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'togglePause') {
      session.paused = !session.paused;
      if (session.paused) session.batchAuto = false;
      setStatus(session.paused ? '已暂停自动填充/提交/切题，可手动点击浮窗按钮。' : '已恢复自动流程。', session.paused ? 'warn' : 'ok');
      await syncPanel(page, session.latestState);
      return;
    }
    if (session.busy) return;

    if (action.type === 'refreshPanel') {
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'setScore') {
      session.selectedScore = clampScore(action.score, config.scoring);
      session.scorePickedOnList = session.latestState?.kind === 'list';
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'setPreferNeutral') {
      session.preferNeutral = Boolean(action.value);
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'setRandomComments') {
      session.randomComments = Boolean(action.value);
      if (session.latestState?.kind === 'form') {
        session.currentComments = pickCommentsForForm(session.latestState.form, session.randomComments, session.currentComments);
        session.lastPickedComments = session.currentComments;
        session.commentsVersion += 1;
      }
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'rerollComments') {
      if (session.latestState?.kind === 'form') {
        session.currentComments = pickCommentsForForm(session.latestState.form, true, session.currentComments);
        session.lastPickedComments = session.currentComments;
        session.commentsVersion += 1;
        setStatus('已随机更换候选评语。');
      }
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'setAutoSubmit') {
      if (!config.submission.fixed) session.autoSubmit = Boolean(action.value);
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'setAutoOpenNext') {
      session.autoOpenNext = Boolean(action.value);
      await syncPanel(page, session.latestState);
      return;
    }
    if (action.type === 'startBatchAuto') {
      if (config.submission.fixed && !config.submission.autoSubmit) {
        setStatus('配置已锁定为手动提交（submission.fixed=true），无法启动全部自动提交。', 'warn');
        await syncPanel(page, session.latestState);
        return;
      }
      session.batchScore = config.scoring.fixed
        ? config.scoring.defaultScore
        : clampScore(action.score ?? session.selectedScore, config.scoring);
      session.selectedScore = session.batchScore;
      session.preferNeutral = Boolean(action.preferNeutral ?? session.preferNeutral);
      session.paused = false;
      session.batchAuto = true;
      setStatus(`已启动一键全部自动评教（按 ${session.batchScore} 分），随时可点红按钮停止。`, 'warn');
      await syncPanel(page, session.latestState);
      return;
    }

    session.busy = true;
    await syncPanel(page, session.latestState);
    try {
      const state = await inspectPageState(page, config);
      session.latestState = state;
      if (action.type === 'goToList') {
        await doGoToList(page, state.kind === 'form');
      } else if (action.type === 'openNext') {
        await doOpenNext(page);
      } else if (action.type === 'fillCurrent' && state.kind === 'form') {
        const submit = config.submission.fixed ? config.submission.autoSubmit : Boolean(action.submit);
        await doFill(page, state.form, {
          score: action.score ?? session.selectedScore,
          preferNeutral: action.preferNeutral ?? session.preferNeutral,
          textAnswers: action.textAnswers,
          submit
        });
      } else if (action.type === 'submitCurrent' && state.kind === 'form') {
        await doSubmit(page, state.form);
      } else if (action.type === 'savePrefs') {
        if (!config.scoring.fixed) config.scoring.defaultScore = session.selectedScore;
        config.scoring.preferNeutralForBipolar = session.preferNeutral;
        config.evaluation.randomTextAnswers = session.randomComments;
        if (!config.submission.fixed) config.submission.autoSubmit = session.autoSubmit;
        config.workflow.autoOpenNextTask = session.autoOpenNext;
        await fs.writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
        setStatus('已保存默认设置到 evaluation.config.json。', 'ok');
      }
    } finally {
      session.busy = false;
      const active = await pickActivePage(context);
      if (active && !active.isClosed()) {
        session.latestPage = active;
        session.latestState = await inspectPageState(active, config);
        await syncPanel(active, session.latestState);
      }
    }
  };

  await context.exposeBinding('__cnuEvalAction', (_source, action) => {
    if (action && typeof action.type === 'string') {
      void runAction(action);
    }
  });

  while (!shouldStop()) {
    const pages = context.pages().filter(page => !page.isClosed());
    if (pages.length === 0) break;

    if (!session.busy) {
      const page = await pickActivePage(context);
      if (page && !page.isClosed()) {
        const state = await inspectPageState(page, config);
        const prevKind = session.lastKind;
        const prevFormKey = session.currentFormKey;
        session.latestPage = page;
        session.latestState = state;
        session.lastKind = state.kind;

        if (state.kind !== prevKind || (state.kind === 'form' && state.form.formKey !== prevFormKey)) {
          const detail = state.kind === 'list'
            ? `（待评 ${state.list.pending.length} / 已评 ${state.list.completed.length}）`
            : (state.kind === 'form' ? `（${state.form.courseName} · ${state.form.teacherName || '未知教师'}）` : '');
          console.log(`[状态] ${state.kind}${detail} - ${state.url}`);
        }

        if (state.kind === 'login') {
          session.batchAuto = false;
          session.autoNavAttempted = false;
          session.currentFormKey = '';
          session.currentComments = [];
          session.status = { level: '', text: '等待手动登录...' };
        } else if (state.kind === 'home') {
          session.currentFormKey = '';
          session.currentComments = [];
          if ((config.workflow.autoNavigateAfterLogin && !session.autoNavAttempted || session.batchAuto) && !session.paused) {
            session.autoNavAttempted = true;
            session.busy = true;
            await syncPanel(page, state);
            await doGoToList(page, false);
            session.busy = false;
            continue;
          }
          if (prevKind === 'login') setStatus('登录成功，请进入「量化评教」。', 'ok');
        } else if (state.kind === 'list') {
          session.autoNavAttempted = true;
          session.currentFormKey = '';
          session.currentComments = [];
          if (prevKind === 'form' && prevFormKey) {
            if (prevFormKey !== session.countedFormKey && session.lastPendingCount !== null && state.list.pending.length < session.lastPendingCount) {
              session.completedSession += 1;
            }
            session.filledKeys.delete(prevFormKey);
          }
          session.lastPendingCount = state.list.pending.length;
          if (state.list.pending.length === 0) {
            if (session.batchAuto) {
              session.batchAuto = false;
              setStatus(`一键全部自动评教完成，本次共提交 ${session.completedSession} 份。`, 'ok');
            } else {
              session.status = { level: 'ok', text: '当前列表所有教师均已评教完成。' };
            }
          } else if (session.batchAuto && reachedLimit()) {
            session.batchAuto = false;
            setStatus(`已达到 maxEvaluations 上限（${config.runtime.maxEvaluations} 份），已停止自动评教。`, 'ok');
          } else if (prevKind !== 'list' && !session.autoOpenNext && !session.batchAuto) {
            session.status = { level: '', text: `检测到 ${state.list.pending.length} 位待评教师，请点击任意一位或点「进入下一位待评」。` };
          }
          const shouldOpenNext = (session.batchAuto || (session.autoOpenNext && prevKind === 'form'))
            && !session.paused && !reachedLimit() && state.list.pending.length > 0;
          if (shouldOpenNext) {
            session.busy = true;
            await syncPanel(page, state);
            await doOpenNext(page);
            session.busy = false;
            continue;
          }
        } else if (state.kind === 'form') {
          session.autoNavAttempted = true;
          if (state.form.formKey !== prevFormKey) {
            session.currentFormKey = state.form.formKey;
            session.currentComments = pickCommentsForForm(state.form, session.randomComments, session.lastPickedComments);
            session.lastPickedComments = session.currentComments;
            session.commentsVersion += 1;
            if (session.batchAuto) {
              session.selectedScore = session.batchScore;
            } else if (config.scoring.fixed || !session.scorePickedOnList) {
              session.selectedScore = config.scoring.defaultScore;
            }
            session.scorePickedOnList = false;
            if (!config.scoring.fixed && !session.batchAuto) {
              session.status = { level: '', text: '请先选择给该老师的分数，再点击填充。' };
            }
          }
          if (session.batchAuto && !session.paused) {
            if (reachedLimit()) {
              session.batchAuto = false;
              setStatus(`已达到 maxEvaluations 上限（${config.runtime.maxEvaluations} 份），已停止自动评教。`, 'ok');
            } else {
              session.autoFilledKeys.add(state.form.formKey);
              session.busy = true;
              await syncPanel(page, state);
              await doFill(page, state.form, {
                score: session.batchScore,
                preferNeutral: session.preferNeutral,
                textAnswers: session.currentComments,
                submit: true,
                requireBatch: true
              });
              session.busy = false;
              continue;
            }
          } else if (config.scoring.fixed && !session.paused && !reachedLimit() && !session.autoFilledKeys.has(state.form.formKey)) {
            session.autoFilledKeys.add(state.form.formKey);
            session.busy = true;
            await syncPanel(page, state);
            await doFill(page, state.form, {
              score: config.scoring.defaultScore,
              preferNeutral: session.preferNeutral,
              textAnswers: session.currentComments,
              submit: config.submission.autoSubmit
            });
            session.busy = false;
            continue;
          }
        }
        await syncPanel(page, state);
      }
    }
    await delay(config.runtime.pollIntervalMs);
  }
}

function buildPanelSnapshot(config, session, state) {
  const safeState = state || { kind: 'home' };
  const snapshot = {
    kind: safeState.kind,
    selectedScore: session.selectedScore,
    preferNeutral: session.preferNeutral,
    randomComments: session.randomComments,
    autoSubmit: session.autoSubmit,
    autoOpenNext: session.autoOpenNext,
    batchAuto: session.batchAuto,
    batchScore: session.batchScore,
    paused: session.paused,
    busy: session.busy,
    completedSession: session.completedSession,
    comments: session.currentComments,
    commentsVersion: session.commentsVersion,
    filledCurrent: safeState.kind === 'form' && session.filledKeys.has(safeState.form.formKey),
    status: session.status,
    config: {
      scoreFixed: config.scoring.fixed,
      defaultScore: config.scoring.defaultScore,
      minScore: config.scoring.minScore,
      maxScore: config.scoring.maxScore,
      submitFixed: config.submission.fixed,
      configAutoSubmit: config.submission.autoSubmit
    }
  };
  if (safeState.kind === 'list') {
    snapshot.list = {
      pendingCount: safeState.list.pending.length,
      completedCount: safeState.list.completed.length,
      nextLabel: safeState.list.pending[0]?.label || ''
    };
  } else if (safeState.kind === 'form') {
    const { frame: _frame, ...formSummary } = safeState.form;
    snapshot.form = formSummary;
  }
  return snapshot;
}

async function pickActivePage(context) {
  const pages = context.pages().filter(page => !page.isClosed());
  if (pages.length <= 1) return pages[0] || null;
  for (let index = pages.length - 1; index >= 0; index -= 1) {
    const visible = await pages[index].evaluate(() => document.visibilityState === 'visible').catch(() => false);
    if (visible) return pages[index];
  }
  return pages[pages.length - 1];
}

function pickCommentsForForm(form, random, previous = []) {
  return (form.subjectivePrompts || []).map((item, index) => {
    const pool = item.candidates?.length ? item.candidates : (item.defaultAnswer ? [item.defaultAnswer] : []);
    if (!pool.length) return '';
    if (!random || pool.length === 1) return pool[0];
    const prev = previous[index];
    const filtered = prev ? pool.filter(text => text !== prev) : pool;
    const source = filtered.length ? filtered : pool;
    return source[Math.floor(Math.random() * source.length)];
  });
}

function clampScore(value, scoring) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) return scoring.defaultScore;
  return Math.min(scoring.maxScore, Math.max(scoring.minScore, num));
}

async function loadConfig() {
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(configPath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`无法读取配置 ${configPath}：${error.message}`);
    try {
      await fs.copyFile(exampleConfigPath, configPath);
      raw = JSON.parse(await fs.readFile(configPath, 'utf8'));
    } catch {
      raw = DEFAULT_CONFIG;
      await fs.writeFile(configPath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, 'utf8');
    }
    console.log(`已创建配置文件：${configPath}`);
  }
  return mergeConfig(raw);
}

async function saveDiagnostics(page, config) {
  const dir = path.resolve(rootDir, config.runtime.diagnosticsDir);
  await fs.mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, 'page.png'), fullPage: true }).catch(() => {});
  const summaries = [];
  for (let index = 0; index < page.frames().length; index += 1) {
    const frame = page.frames()[index];
    const html = await frame.content().catch(() => '');
    const text = await frame.locator('body').innerText({ timeout: 1500 }).catch(() => '');
    await fs.writeFile(path.join(dir, `frame-${String(index).padStart(2, '0')}.html`), html, 'utf8');
    summaries.push(`FRAME ${index}\nURL: ${frame.url()}\n\n${text.slice(0, 12000)}`);
  }
  await fs.writeFile(path.join(dir, 'frames-text.txt'), summaries.join('\n\n---\n\n'), 'utf8');
}

async function runEmbeddedSelfTest(config, cliBrowser = '') {
  const selected = await selectBrowser(config, { cliBrowser, interactive: false });
  const browser = await chromium.launch({ executablePath: selected.executablePath, headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <h3>课程质量评估表</h3>
      <p>评教任务：3104107.01 示例课程 被评人：张老师</p>
      <div id="question-list">
        <div class="qBox objective">
          <h4 class="qName">1.1 教学态度</h4>
          <label><input type="radio" name="q1" value="">较差</label>
          <label><input type="radio" name="q1" value="">一般</label>
          <label><input type="radio" name="q1" value="">较好</label>
          <label><input type="radio" name="q1" value="">好</label>
          <label><input type="radio" name="q1" value="">很好</label>
        </div>
        <div class="qBox objective">
          <h4 class="qName">5.1 教学深浅度</h4>
          <label><input type="radio" name="q2" value="">过浅</label>
          <label><input type="radio" name="q2" value="">较浅</label>
          <label><input type="radio" name="q2" value="">适中</label>
          <label><input type="radio" name="q2" value="">较深</label>
          <label><input type="radio" name="q2" value="">过深</label>
        </div>
        <div class="qBox subjective">
          <h4 class="qName">5.3 教学特色是：</h4>
          <textarea></textarea>
        </div>
        <div class="qBox subjective">
          <h4 class="qName">5.4 须改进的地方有：</h4>
          <textarea></textarea>
        </div>
      </div>
      <form id="actionForm"><input type="button" value="提交" id="sub"></form>
    `);
    const result = await fillEvaluationForm(page, config.evaluation, { scoring: config.scoring, score: 4 });
    const q1Checked = await page.locator('input[name="q1"]').nth(3).isChecked();
    const q2Checked = await page.locator('input[name="q2"]').nth(2).isChecked();
    const t0 = await page.locator('textarea').nth(0).inputValue();
    const t1 = await page.locator('textarea').nth(1).inputValue();
    if (!q1Checked || !q2Checked || !t0 || !t1 || result.radioGroups !== 2 || result.bipolarGroups !== 1) {
      throw new Error('内置表单填写结果不符合预期');
    }
    console.log(`内置沙盒测试通过（${selected.name}）：浏览器启动、分档选分、适中题识别与文本匹配均正常。`);
  } finally {
    await browser.close();
  }
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

if (require.main === module) {
  main().catch(error => {
    console.error(`\n运行失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { buildPanelSnapshot, launchBrowserContext, loadConfig, runInteractiveSession };
