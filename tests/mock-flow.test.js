const assert = require('node:assert/strict');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { chromium } = require('playwright-core');
const { mergeConfig, validateConfig } = require('../src/config');
const {
  detectInstalledBrowsers,
  findDefaultIndex,
  resolveProfileDir,
  selectBrowser
} = require('../src/browsers');
const {
  clickByTexts,
  fillEvaluationForm,
  inspectPageState,
  listEvaluationTasks,
  openEvaluationTask,
  runConfiguredNavigation,
  waitForEvaluationForm
} = require('../src/automation');
const { PANEL_HOST_ID, renderPanel } = require('../src/panel');
const { buildPanelSnapshot, runInteractiveSession } = require('../src/index');

const LIST_HTML = `
  <h3>量化评教</h3>
  <form id="semesterForm">
    <input type="text" readonly value="2026-2027学年1学期">
    <select style="display:none"><option value="1">1</option></select>
    <input type="submit" value="切换学期">
  </form>
  <table class="gridtable">
    <thead>
      <tr><th>课程序号</th><th>课程名称</th><th>课程类别</th><th>教师</th><th>问卷名称</th><th>操作</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>3104107.01</td>
        <td>电子技术课程设计</td>
        <td>实践必修</td>
        <td>教师甲,教师乙</td>
        <td>实验实践类课程教学质量评估表</td>
        <td>
          <a href="#done" onclick="return false"><span class="eval">教师甲(已评)</span></a>
          <a href="#eval-2" onclick="parent.loadForm();return false"><span class="eval">教师乙(进行评教)</span></a>
        </td>
      </tr>
    </tbody>
  </table>
`;

const FORM_HTML = `
  <h3>实验实践类课程教学质量评估表</h3>
  <p><b>评教任务</b>：3104107.01 电子技术课程设计 <b>被评人</b>：教师乙</p>
  <div id="question-list">
    <div class="qBox objective required" id="question_1">
      <h4 class="qName"><em>*</em> 1.1 教学态度认真</h4>
      <ul class="option-list">
        <li><input type="radio" name="option1" id="o1_0" value=""><label for="o1_0">较差</label></li>
        <li><input type="radio" name="option1" id="o1_1" value=""><label for="o1_1">一般</label></li>
        <li><input type="radio" name="option1" id="o1_2" value=""><label for="o1_2">较好</label></li>
        <li><input type="radio" name="option1" id="o1_3" value=""><label for="o1_3">好</label></li>
        <li><input type="radio" name="option1" id="o1_4" value=""><label for="o1_4">很好</label></li>
      </ul>
    </div>
    <div class="qBox objective required" id="question_2">
      <h4 class="qName"><em>*</em> 5.1 课程内容深浅度</h4>
      <ul class="option-list">
        <li><input type="radio" name="option2" id="o2_0" value=""><label for="o2_0">过浅</label></li>
        <li><input type="radio" name="option2" id="o2_1" value=""><label for="o2_1">较浅</label></li>
        <li><input type="radio" name="option2" id="o2_2" value=""><label for="o2_2">适中</label></li>
        <li><input type="radio" name="option2" id="o2_3" value=""><label for="o2_3">较深</label></li>
        <li><input type="radio" name="option2" id="o2_4" value=""><label for="o2_4">过深</label></li>
      </ul>
    </div>
    <div class="qBox objective required" id="question_3">
      <h4 class="qName"><em>*</em> 5.2 总体满意度</h4>
      <ul class="option-list">
        <li><input type="radio" name="option3" id="o3_0" value=""><label for="o3_0">很不满意</label></li>
        <li><input type="radio" name="option3" id="o3_1" value=""><label for="o3_1">不满意</label></li>
        <li><input type="radio" name="option3" id="o3_2" value=""><label for="o3_2">基本满意</label></li>
        <li><input type="radio" name="option3" id="o3_3" value=""><label for="o3_3">满意</label></li>
        <li><input type="radio" name="option3" id="o3_4" value=""><label for="o3_4">很满意</label></li>
      </ul>
    </div>
    <div class="qBox subjective required" id="question_4">
      <h4 class="qName"><em>*</em> 5.3 你认为本课程教师的教学特色是：</h4>
      <textarea class="answer-textarea" maxlength="500"></textarea>
    </div>
    <div class="qBox subjective required" id="question_5">
      <h4 class="qName"><em>*</em> 5.4 你认为本课程教师教学须改进的地方有：</h4>
      <textarea class="answer-textarea" maxlength="500"></textarea>
    </div>
  </div>
  <form id="actionForm"><input type="button" value="提交" id="sub"></form>
`;

async function run() {
  const defaultConfig = mergeConfig({});
  assert.deepEqual(validateConfig(defaultConfig), []);

  const migratedV2 = mergeConfig({
    schemaVersion: 2,
    evaluation: { fallbackRadioChoice: 'first' },
    submission: { mode: 'auto' }
  });
  assert.equal(migratedV2.schemaVersion, 3);
  assert.equal(migratedV2.evaluation.fallbackOrder, 'descending');
  assert.equal(migratedV2.submission.autoSubmit, true);

  const invalid = mergeConfig({ scoring: { defaultScore: 9, minScore: 1, maxScore: 5 } });
  assert.ok(validateConfig(invalid).length > 0);

  // 0. Browser detection, deduplication, unsupported filtering, interactive CLI selection, and profile separation
  const fakeEdge = path.resolve('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
  const fakeChrome = path.resolve('D:\\CustomApps\\Chrome\\chrome.exe');
  const fakeFirefox = path.resolve('C:\\Program Files\\Mozilla Firefox\\firefox.exe');
  const fakeFiles = new Set([fakeEdge.toLowerCase(), fakeChrome.toLowerCase(), fakeFirefox.toLowerCase()]);
  const fakeDetected = detectInstalledBrowsers({}, {
    env: { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LocalAppData: 'C:\\Local' },
    existsSync: target => fakeFiles.has(path.resolve(target).toLowerCase()),
    queryAppPath: exe => (exe === 'chrome.exe' ? fakeChrome : (exe === 'msedge.exe' ? fakeEdge : ''))
  });
  assert.deepEqual(fakeDetected.supported.map(item => item.id), ['msedge', 'chrome']);
  assert.deepEqual(fakeDetected.unsupported.map(item => item.id), ['firefox']);
  assert.equal(findDefaultIndex(fakeDetected.supported, { preferred: 'chrome' }), 1);
  assert.equal(resolveProfileDir('C:\\app', defaultConfig, fakeDetected.supported[0]), path.resolve('C:\\app\\.edge-profile'));
  assert.equal(resolveProfileDir('C:\\app', defaultConfig, fakeDetected.supported[1]), path.resolve('C:\\app\\.browser-profiles\\chrome'));

  const mockIn = new PassThrough();
  const mockOut = new PassThrough();
  const logs = [];
  mockIn.end('99\n2\n');
  const pickedInteractive = await selectBrowser(defaultConfig, {
    detected: fakeDetected,
    input: mockIn,
    output: mockOut,
    interactive: true,
    log: line => logs.push(line)
  });
  assert.equal(pickedInteractive.id, 'chrome');
  assert.ok(logs.some(line => line.includes('输入无效')));

  const defaultIn = new PassThrough();
  defaultIn.end('\n');
  const pickedDefault = await selectBrowser(mergeConfig({ browser: { preferred: 'chrome' } }), {
    detected: fakeDetected,
    input: defaultIn,
    output: new PassThrough(),
    interactive: true,
    log: () => {}
  });
  assert.equal(pickedDefault.id, 'chrome');

  const pickedSilent = await selectBrowser(mergeConfig({ browser: { promptOnStart: false, preferred: 'msedge' } }), {
    detected: fakeDetected,
    interactive: true,
    log: () => {}
  });
  assert.equal(pickedSilent.id, 'msedge');

  const pickedCli = await selectBrowser(defaultConfig, {
    detected: fakeDetected,
    cliBrowser: 'chrome',
    interactive: true,
    log: () => {}
  });
  assert.equal(pickedCli.id, 'chrome');

  const localBrowsers = detectInstalledBrowsers(defaultConfig);
  const launchOpts = localBrowsers.supported.length
    ? { executablePath: localBrowsers.supported[0].executablePath, headless: true }
    : { channel: 'msedge', headless: true };
  const browser = await chromium.launch(launchOpts);
  try {
    const page = await browser.newPage();

    // 1. Login page with language radios must be classified as login, never form
    await page.setContent(`
      <form>
        <input type="text" name="username">
        <input type="password" name="password">
        <label><input type="radio" name="lang" value="zh" checked>中文</label>
        <label><input type="radio" name="lang" value="en">ENGLISH</label>
        <button type="submit">登录</button>
      </form>
    `);
    assert.equal((await inspectPageState(page, defaultConfig)).kind, 'login');

    // 2. CNU shell: hover-only menu + iframeMain (no breadcrumb shortcut initially)
    await page.setContent(`
      <style>
        .second-ul { display: none; }
        .top-nav > li:hover .second-ul { display: block; }
      </style>
      <ul class="top-nav">
        <li><a href="#">首页</a></li>
        <li>
          <a href="#">量化评教</a>
          <ul class="second-ul">
            <li><a href="/eams/quality/stdEvaluate.action" onclick="loadList();return false">量化评教</a></li>
          </ul>
        </li>
      </ul>
      <div class="breadcrumb" id="bc">您当前位置：首页</div>
      <iframe id="iframeMain" name="iframeMain" style="width:100%;height:700px" srcdoc="<h2>欢迎使用教务系统</h2>"></iframe>
      <script>
        window.loadList = () => {
          document.getElementById('bc').innerHTML = '您当前位置：量化评教 &gt; <a href="/eams/quality/stdEvaluate.action" onclick="loadList();return false">量化评教</a>';
          document.getElementById('iframeMain').srcdoc = ${JSON.stringify(LIST_HTML)};
        };
        window.loadForm = () => {
          document.getElementById('iframeMain').srcdoc = ${JSON.stringify(FORM_HTML)};
        };
      </script>
    `);
    await page.waitForTimeout(150);
    assert.equal((await inspectPageState(page, defaultConfig)).kind, 'home');

    const config = mergeConfig({ timeouts: { pageReadyMs: 3000, formReadyMs: 3000 } });
    await runConfiguredNavigation(page, config.workflow, config.timeouts, () => {});
    const listState = await inspectPageState(page, config);
    assert.equal(listState.kind, 'list');
    assert.equal(listState.list.completed.length, 1);
    assert.equal(listState.list.pending.length, 1);
    assert.equal(listState.list.pending[0].teacherName, '教师乙');
    assert.equal(listState.list.pending[0].courseName, '电子技术课程设计');

    // 3. Open pending teacher inside iframeMain (skipping completed sibling teacher in same row)
    const opened = await openEvaluationTask(page, config.workflow.taskList);
    assert.equal(opened.clicked, true);
    assert.equal(opened.task.teacherName, '教师乙');
    const ready = await waitForEvaluationForm(page, 3000, config);
    assert.equal(ready.found, true);
    assert.equal(ready.teacherName, '教师乙');
    assert.equal(ready.bipolarGroups, 1);
    assert.deepEqual(ready.scaleLabels.map(item => item.label), ['较差', '一般', '较好', '好', '很好']);

    // 4. Overlay panel rendered in main frame stays isolated from form controls
    const formState = await inspectPageState(page, config);
    const snapshot = buildPanelSnapshot(config, {
      selectedScore: 4,
      preferNeutral: true,
      autoSubmit: false,
      autoOpenNext: false,
      paused: false,
      busy: false,
      completedSession: 0,
      filledKeys: new Set(),
      status: { level: '', text: 'ready' }
    }, formState);
    await renderPanel(page, snapshot);
    assert.equal(await page.locator(`#${PANEL_HOST_ID}`).count(), 1);
    assert.equal((await inspectPageState(page, config)).form.radioGroups, 3);
    assert.equal((await clickByTexts(page, ['是'], { skipChrome: true })).clicked, false);

    // 5. Fill score 4 with bipolar neutral enabled -> 好 / 适中 / 满意 + distinct subjective answers
    const frame = page.frame({ name: 'iframeMain' });
    const fill4 = await fillEvaluationForm(page, config.evaluation, { targetFrame: frame, scoring: config.scoring, score: 4 });
    assert.equal(fill4.radioGroups, 3);
    assert.equal(fill4.bipolarGroups, 1);
    assert.equal(fill4.textFields, 2);
    assert.equal(await frame.locator('#o1_3').isChecked(), true);
    assert.equal(await frame.locator('#o2_2').isChecked(), true);
    assert.equal(await frame.locator('#o3_3').isChecked(), true);
    const improvePool = config.evaluation.subjectiveRules[0].answers;
    const featurePool = config.evaluation.subjectiveRules[1].answers;
    const firstFeature = await frame.locator('textarea').nth(0).inputValue();
    const firstImprove = await frame.locator('textarea').nth(1).inputValue();
    assert.ok(featurePool.includes(firstFeature));
    assert.ok(improvePool.includes(firstImprove));

    // 6. Re-fill score 5 overwrites previous selection and rolls different random comments
    await fillEvaluationForm(page, config.evaluation, { targetFrame: frame, scoring: config.scoring, score: 5, overwriteExisting: true });
    assert.equal(await frame.locator('#o1_4').isChecked(), true);
    assert.equal(await frame.locator('#o2_2').isChecked(), true);
    assert.equal(await frame.locator('#o3_4').isChecked(), true);
    const secondFeature = await frame.locator('textarea').nth(0).inputValue();
    const secondImprove = await frame.locator('textarea').nth(1).inputValue();
    assert.ok(featurePool.includes(secondFeature) && secondFeature !== firstFeature);
    assert.ok(improvePool.includes(secondImprove) && secondImprove !== firstImprove);

    // 7. Re-fill score 2 with preferNeutralForBipolar disabled maps bipolar question too
    await fillEvaluationForm(page, config.evaluation, {
      targetFrame: frame,
      scoring: config.scoring,
      score: 2,
      preferNeutralForBipolar: false,
      overwriteExisting: true
    });
    assert.equal(await frame.locator('#o1_1').isChecked(), true);
    assert.equal(await frame.locator('#o2_1').isChecked(), true);
    assert.equal(await frame.locator('#o3_1').isChecked(), true);

    // 8. Force navigation returns from form back to task list
    await runConfiguredNavigation(page, config.workflow, config.timeouts, () => {}, { force: true });
    const backList = await listEvaluationTasks(page, config.workflow.taskList);
    assert.equal(backList.found, true);

    // 9. Descending radios + table-header radios + checkbox + select + number input
    await page.setContent(`
      <h1>通用问卷</h1>
      <fieldset>
        <label><input type="radio" name="desc" value="a">完全同意</label>
        <label><input type="radio" name="desc" value="b">同意</label>
        <label><input type="radio" name="desc" value="c">一般</label>
        <label><input type="radio" name="desc" value="d">不同意</label>
        <label><input type="radio" name="desc" value="e">完全不同意</label>
      </fieldset>
      <table>
        <tr><th>项目</th><th>不同意</th><th>完全同意</th></tr>
        <tr><td>内容清晰</td><td><input type="radio" name="tbl" value="1"></td><td><input type="radio" name="tbl" value="5"></td></tr>
      </table>
      <input type="checkbox" name="cb" value="1">
      <select name="grade"><option value="">请选择</option><option>一般</option><option>优秀</option></select>
      <input type="number" name="pts" min="0" max="100">
    `);
    await fillEvaluationForm(page, config.evaluation, { scoring: config.scoring, score: 5 });
    assert.equal(await page.locator('input[name="desc"][value="a"]').isChecked(), true);
    assert.equal(await page.locator('input[name="tbl"][value="5"]').isChecked(), true);
    assert.equal(await page.locator('input[name="cb"]').isChecked(), true);
    assert.equal(await page.locator('select[name="grade"]').inputValue(), '优秀');
    assert.equal(await page.locator('input[name="pts"]').inputValue(), '100');

    await fillEvaluationForm(page, config.evaluation, { scoring: config.scoring, score: 1 });
    assert.equal(await page.locator('input[name="desc"][value="e"]').isChecked(), true);
    assert.equal(await page.locator('input[name="tbl"][value="1"]').isChecked(), true);
    assert.equal(await page.locator('select[name="grade"]').inputValue(), '一般');
    assert.equal(await page.locator('input[name="pts"]').inputValue(), '0');

    // 10. Interactive overlay session: manual score pick (no auto-fill), fill without submit
    const interactiveContext = await browser.newContext();
    const interactivePage = await interactiveContext.newPage();
    await interactivePage.setContent(FORM_HTML);
    let submitted = false;
    await interactivePage.locator('#sub').evaluate(btn => {
      btn.addEventListener('click', () => { window.__submitted = true; });
    });
    let stop = false;
    const interactiveConfig = mergeConfig({ runtime: { pollIntervalMs: 200 } });
    const loopPromise = runInteractiveSession(interactiveContext, interactiveConfig, { autoAccept: false, messages: [] }, () => stop);
    await interactivePage.waitForSelector(`#${PANEL_HOST_ID}`, { timeout: 3000 });
    await interactivePage.waitForTimeout(350);
    assert.equal(await interactivePage.locator('input[name="option1"]:checked').count(), 0);
    await interactivePage.evaluate(hostId => {
      const shadow = document.getElementById(hostId).shadowRoot;
      const score4 = Array.from(shadow.querySelectorAll('.score-btn')).find(btn => btn.textContent.startsWith('4'));
      score4.click();
    }, PANEL_HOST_ID);
    await interactivePage.waitForTimeout(250);
    await interactivePage.evaluate(hostId => {
      const shadow = document.getElementById(hostId).shadowRoot;
      shadow.querySelector('.btn.primary').click();
    }, PANEL_HOST_ID);
    await interactivePage.waitForTimeout(450);
    assert.equal(await interactivePage.locator('#o1_3').isChecked(), true);
    assert.equal(await interactivePage.locator('#o2_2').isChecked(), true);
    submitted = await interactivePage.evaluate(() => Boolean(window.__submitted));
    assert.equal(submitted, false);
    stop = true;
    await loopPromise;
    await interactiveContext.close();

    // 11. Fixed score mode auto-fills defaultScore once without submitting when autoSubmit=false
    const fixedContext = await browser.newContext();
    const fixedPage = await fixedContext.newPage();
    await fixedPage.setContent(FORM_HTML);
    let stopFixed = false;
    const fixedConfig = mergeConfig({
      scoring: { fixed: true, defaultScore: 3 },
      submission: { fixed: true, autoSubmit: false },
      runtime: { pollIntervalMs: 200 }
    });
    const fixedLoop = runInteractiveSession(fixedContext, fixedConfig, { autoAccept: false, messages: [] }, () => stopFixed);
    await fixedPage.waitForFunction(() => document.querySelector('#o1_2')?.checked === true, { timeout: 3000 });
    assert.equal(await fixedPage.locator('#o2_2').isChecked(), true);
    assert.equal(await fixedPage.locator('#o3_2').isChecked(), true);
    stopFixed = true;
    await fixedLoop;
    await fixedContext.close();

    // 12. One-click batch auto-evaluation completes 2 teachers consecutively with non-repeating random comments
    const batchContext = await browser.newContext();
    const batchPage = await batchContext.newPage();
    const dialogControl = { autoAccept: false, messages: [] };
    batchPage.on('dialog', async dialog => {
      if (dialogControl.autoAccept) await dialog.accept();
    });
    await batchPage.setContent(`
      <iframe id="iframeMain" name="iframeMain" style="width:100%;height:700px"></iframe>
      <script>
        window.__records = [];
        window.__done = {};
        window.renderList = () => {
          const link = name => window.__done[name]
            ? '<a href="#done" onclick="return false">' + name + '(已评)</a>'
            : '<a href="#eval-' + name + '" onclick="parent.openForm(\\'' + name + '\\');return false">' + name + '(进行评教)</a>';
          document.getElementById('iframeMain').srcdoc =
            '<h3>量化评教</h3><table class="gridtable"><thead><tr><th>课程序号</th><th>课程名称</th><th>教师</th><th>问卷名称</th><th>操作</th></tr></thead>' +
            '<tbody><tr><td>C1</td><td>测试课程</td><td>甲,乙</td><td>质量表</td><td>' + link('甲') + ' ' + link('乙') + '</td></tr></tbody></table>';
        };
        window.openForm = name => {
          const html = ${JSON.stringify(FORM_HTML)}.replace('教师乙', name) +
            '<script>document.getElementById("sub").addEventListener("click", () => { if (!confirm("确认提交？")) return; const r1 = Array.from(document.querySelectorAll("input[name=option1]")).findIndex(x => x.checked); const r2 = Array.from(document.querySelectorAll("input[name=option2]")).findIndex(x => x.checked); const ts = Array.from(document.querySelectorAll("textarea")).map(t => t.value); parent.__records.push({ name: ' + JSON.stringify('__NAME__') + ', r1, r2, ts }); parent.__done[' + JSON.stringify('__NAME__') + '] = true; parent.renderList(); });<\\/script>';
          document.getElementById('iframeMain').srcdoc = html.replaceAll('__NAME__', name);
        };
        window.renderList();
      </script>
    `);
    let stopBatch = false;
    const batchConfig = mergeConfig({ timeouts: { formReadyMs: 3000, confirmationMs: 600 }, runtime: { pollIntervalMs: 150 } });
    const batchLoop = runInteractiveSession(batchContext, batchConfig, dialogControl, () => stopBatch);
    await batchPage.waitForSelector(`#${PANEL_HOST_ID}`, { timeout: 3000 });
    await batchPage.waitForTimeout(300);
    // Double-click confirmation on batch button (first click arms, second click starts)
    for (let click = 0; click < 2; click += 1) {
      await batchPage.evaluate(hostId => {
        const shadow = document.getElementById(hostId).shadowRoot;
        const btn = shadow.querySelector('.btn.warn, .btn.danger');
        btn.click();
      }, PANEL_HOST_ID);
      await batchPage.waitForTimeout(150);
    }
    await batchPage.waitForFunction(() => window.__records?.length === 2, { timeout: 10000 });
    const records = await batchPage.evaluate(() => window.__records);
    assert.deepEqual(records.map(r => r.name), ['甲', '乙']);
    assert.equal(records[0].r1, 4);
    assert.equal(records[0].r2, 2);
    assert.equal(records[1].r1, 4);
    assert.equal(records[1].r2, 2);
    assert.notEqual(records[0].ts[0], records[1].ts[0]);
    assert.notEqual(records[0].ts[1], records[1].ts[1]);
    stopBatch = true;
    await batchLoop;
    await batchContext.close();

    console.log('Mock workflow tests passed.');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
