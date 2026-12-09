const PANEL_HOST_ID = '__cnu_eval_assistant_host__';

async function renderPanel(page, snapshot, onError) {
  await page.evaluate(({ hostId, snapshot }) => {
    const mountRoot = document.body || document.documentElement;
    if (!mountRoot) return;

    let host = document.getElementById(hostId);
    if (!host) {
      host = document.createElement('div');
      host.id = hostId;
      host.setAttribute('data-cnu-eval-panel', 'true');
      host.style.cssText = 'position:fixed;top:104px;right:18px;z-index:2147483647;font-family:"Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif;';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          * { box-sizing: border-box; }
          .card { width: 300px; background: #fff; color: #1f2937; border: 1px solid #cbd5e1; border-radius: 10px; box-shadow: 0 10px 28px rgba(15, 23, 42, .18); overflow: hidden; font-size: 13px; line-height: 1.45; }
          .card.collapsed { width: 176px; }
          .head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 9px 12px; background: #1f5fa8; color: #fff; cursor: move; user-select: none; }
          .head-title { font-weight: 600; font-size: 13px; white-space: nowrap; }
          .head-right { display: flex; align-items: center; gap: 6px; }
          .badge { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: rgba(255,255,255,.22); white-space: nowrap; }
          .badge.paused { background: #d97706; }
          .icon-btn { border: 0; background: transparent; color: #fff; cursor: pointer; font-size: 12px; padding: 2px 4px; border-radius: 4px; }
          .icon-btn:hover { background: rgba(255,255,255,.18); }
          .body { padding: 11px 12px; display: flex; flex-direction: column; gap: 9px; max-height: 78vh; overflow-y: auto; }
          .card.collapsed .body { display: none; }
          .target { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 7px; padding: 8px 10px; }
          .course { font-weight: 600; color: #0f172a; word-break: break-word; }
          .meta { font-size: 12px; color: #475569; margin-top: 2px; }
          .label-row { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #334155; font-weight: 600; }
          .hint { font-size: 11px; color: #64748b; font-weight: 400; }
          .scores { display: grid; grid-template-columns: repeat(auto-fit, minmax(48px, 1fr)); gap: 5px; }
          .score-btn { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6px 3px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; color: #1e293b; cursor: pointer; transition: .12s; }
          .score-btn:hover { border-color: #1f5fa8; background: #eff6ff; }
          .score-btn.active { border-color: #1f5fa8; background: #1f5fa8; color: #fff; }
          .score-num { font-size: 15px; font-weight: 700; line-height: 1.1; }
          .score-txt { font-size: 10px; margin-top: 2px; opacity: .9; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .checks { display: flex; flex-direction: column; gap: 5px; }
          .chk { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #334155; cursor: pointer; }
          .chk.locked { color: #64748b; cursor: not-allowed; }
          .chk input { margin: 0; }
          details { border: 1px solid #e2e8f0; border-radius: 6px; padding: 5px 8px; background: #f8fafc; }
          summary { font-size: 12px; color: #334155; cursor: pointer; user-select: none; }
          .comment-item { margin-top: 6px; }
          .comment-label { font-size: 11px; color: #475569; margin-bottom: 2px; }
          .comment-box { width: 100%; min-height: 46px; resize: vertical; border: 1px solid #cbd5e1; border-radius: 5px; padding: 5px 6px; font: inherit; font-size: 12px; }
          .actions { display: flex; flex-direction: column; gap: 6px; }
          .row { display: flex; gap: 6px; }
          .btn { flex: 1; padding: 8px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #1e293b; font-size: 13px; font-weight: 600; cursor: pointer; }
          .btn:hover:not(:disabled) { background: #f1f5f9; }
          .btn.primary { background: #1f5fa8; border-color: #1f5fa8; color: #fff; }
          .btn.primary:hover:not(:disabled) { background: #184e8b; }
          .btn.warn { background: #b45309; border-color: #b45309; color: #fff; }
          .btn.warn:hover:not(:disabled) { background: #92400e; }
          .btn.danger { background: #dc2626; border-color: #dc2626; color: #fff; }
          .btn.danger:hover:not(:disabled) { background: #b91c1c; }
          .btn:disabled { opacity: .55; cursor: not-allowed; }
          .summary-row { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
          .status { font-size: 12px; padding: 6px 8px; border-radius: 6px; background: #f8fafc; border-left: 3px solid #94a3b8; color: #334155; word-break: break-word; }
          .status.ok { background: #f0fdf4; border-left-color: #16a34a; color: #166534; }
          .status.warn { background: #fffbeb; border-left-color: #d97706; color: #92400e; }
          .status.err { background: #fef2f2; border-left-color: #dc2626; color: #991b1b; }
          .foot { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #e2e8f0; padding-top: 7px; font-size: 11px; color: #64748b; }
          .link-btn { border: 0; background: none; color: #1f5fa8; cursor: pointer; padding: 0; font-size: 11px; }
          .link-btn:hover { text-decoration: underline; }
        </style>
        <div class="card" id="card">
          <div class="head" id="head">
            <span class="head-title">CNU 评教助手</span>
            <div class="head-right">
              <span class="badge" id="badge"></span>
              <button type="button" class="icon-btn" id="toggleBtn">收起</button>
            </div>
          </div>
          <div class="body" id="body"></div>
        </div>
      `;
      mountRoot.appendChild(host);

      const state = { collapsed: false, formKey: '', commentsVersion: -1, draftComments: [], commentsOpen: false, confirmBatchUntil: 0, confirmTimer: null, renderKey: '' };
      host.__state = state;

      const card = shadow.getElementById('card');
      const head = shadow.getElementById('head');
      const toggleBtn = shadow.getElementById('toggleBtn');
      toggleBtn.addEventListener('click', event => {
        event.stopPropagation();
        state.collapsed = !state.collapsed;
        card.classList.toggle('collapsed', state.collapsed);
        toggleBtn.textContent = state.collapsed ? '展开' : '收起';
      });

      let drag = null;
      head.addEventListener('mousedown', event => {
        if (event.target === toggleBtn) return;
        const rect = host.getBoundingClientRect();
        drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
      });
      window.addEventListener('mousemove', event => {
        if (!drag) return;
        const left = Math.min(Math.max(4, event.clientX - drag.dx), Math.max(4, window.innerWidth - host.offsetWidth - 4));
        const top = Math.min(Math.max(4, event.clientY - drag.dy), Math.max(4, window.innerHeight - 40));
        host.style.left = `${left}px`;
        host.style.top = `${top}px`;
        host.style.right = 'auto';
      });
      window.addEventListener('mouseup', () => { drag = null; });
    }

    const shadow = host.shadowRoot;
    const state = host.__state;
    const incomingFormKey = snapshot.kind === 'form' ? snapshot.form.formKey : '';
    const incomingCommentsVersion = snapshot.commentsVersion ?? 0;
    if (incomingFormKey !== state.formKey || incomingCommentsVersion !== state.commentsVersion) {
      if (incomingFormKey !== state.formKey) {
        state.commentsOpen = false;
        state.confirmBatchUntil = 0;
      }
      state.formKey = incomingFormKey;
      state.commentsVersion = incomingCommentsVersion;
      state.draftComments = snapshot.kind === 'form'
        ? snapshot.form.subjectivePrompts.map((item, idx) => snapshot.comments?.[idx] ?? (item.currentValue || item.defaultAnswer))
        : [];
    }
    if (snapshot.batchAuto) state.confirmBatchUntil = 0;

    const confirmingBatch = state.confirmBatchUntil > Date.now();
    const renderKey = JSON.stringify({
      ...snapshot,
      confirmingBatch,
      draftCommentsLen: state.draftComments.length
    });
    if (renderKey === state.renderKey) return;
    state.renderKey = renderKey;

    const send = payload => window.__cnuEvalAction?.(payload);
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const badge = shadow.getElementById('badge');
    const badgeLabels = { login: '待登录', home: '已登录', list: '选择页', form: '评教表' };
    badge.textContent = snapshot.batchAuto
      ? '全自动中'
      : (snapshot.paused ? '已暂停' : (badgeLabels[snapshot.kind] || '运行中'));
    badge.className = (snapshot.paused || snapshot.batchAuto) ? 'badge paused' : 'badge';

    const body = shadow.getElementById('body');
    body.textContent = '';

    const appendCheckbox = (parent, label, checked, locked, onChange) => {
      const wrap = el('label', locked ? 'chk locked' : 'chk');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(checked);
      input.disabled = Boolean(locked || snapshot.busy);
      input.addEventListener('change', () => onChange(input.checked));
      wrap.append(input, document.createTextNode(locked ? `${label}（配置已锁定）` : label));
      parent.appendChild(wrap);
    };

    const appendScorePicker = (parent, title, hint, scaleLabels) => {
      const row = el('div', 'label-row');
      row.append(el('span', '', title), el('span', 'hint', hint));
      parent.appendChild(row);
      const grid = el('div', 'scores');
      for (const item of [...scaleLabels].reverse()) {
        const btn = el('button', item.score === snapshot.selectedScore ? 'score-btn active' : 'score-btn');
        btn.type = 'button';
        btn.disabled = Boolean(snapshot.busy);
        btn.append(el('span', 'score-num', String(item.score)));
        if (item.label) btn.append(el('span', 'score-txt', item.label));
        btn.addEventListener('click', () => send({ type: 'setScore', score: item.score }));
        grid.appendChild(btn);
      }
      parent.appendChild(grid);
    };

    const appendBatchButton = (parent, disabledReason) => {
      if (snapshot.batchAuto) {
        const stopBtn = el('button', 'btn danger', `停止全部自动（按 ${snapshot.batchScore} 分进行中）`);
        stopBtn.type = 'button';
        stopBtn.addEventListener('click', () => send({ type: 'stopBatchAuto' }));
        parent.appendChild(stopBtn);
        return;
      }
      const lockedManual = snapshot.config.submitFixed && !snapshot.config.configAutoSubmit;
      const score = snapshot.config.scoreFixed ? snapshot.config.defaultScore : snapshot.selectedScore;
      const label = lockedManual
        ? '一键全部自动（配置已锁定手动提交）'
        : (confirmingBatch ? `再点一次确认：按 ${score} 分自动提交全部` : `一键全部自动评教（按 ${score} 分）`);
      const batchBtn = el('button', confirmingBatch ? 'btn danger' : 'btn warn', label);
      batchBtn.type = 'button';
      batchBtn.disabled = Boolean(lockedManual || disabledReason || snapshot.busy);
      batchBtn.addEventListener('click', () => {
        if (state.confirmBatchUntil > Date.now()) {
          state.confirmBatchUntil = 0;
          if (state.confirmTimer) clearTimeout(state.confirmTimer);
          send({ type: 'startBatchAuto', score, preferNeutral: snapshot.preferNeutral });
          return;
        }
        state.confirmBatchUntil = Date.now() + 5000;
        if (state.confirmTimer) clearTimeout(state.confirmTimer);
        state.confirmTimer = setTimeout(() => {
          state.confirmBatchUntil = 0;
          state.renderKey = '';
          send({ type: 'refreshPanel' });
        }, 5100);
        batchBtn.className = 'btn danger';
        batchBtn.textContent = `再点一次确认：按 ${score} 分自动提交全部`;
      });
      parent.appendChild(batchBtn);
    };

    const defaultScale = [];
    for (let s = snapshot.config.minScore; s <= snapshot.config.maxScore; s += 1) {
      defaultScale.push({ score: s, label: `${s}分` });
    }

    if (snapshot.kind === 'login') {
      body.appendChild(el('div', 'hint', '请在左侧页面手动完成登录和验证码，登录成功后无需切回终端。'));
    } else if (snapshot.kind === 'home') {
      const box = el('div', 'target');
      box.append(
        el('div', 'course', '已登录教务系统'),
        el('div', 'meta', '点击下方按钮自动进入「量化评教」，也可在页面顶部菜单手动打开。')
      );
      body.appendChild(box);
      const navBtn = el('button', 'btn primary', snapshot.busy ? '正在进入...' : '进入量化评教');
      navBtn.type = 'button';
      navBtn.disabled = Boolean(snapshot.busy);
      navBtn.addEventListener('click', () => send({ type: 'goToList' }));
      body.appendChild(navBtn);
    } else if (snapshot.kind === 'list') {
      const box = el('div', 'target');
      const countText = snapshot.list.completedCount > 0
        ? `待评 ${snapshot.list.pendingCount} 位 · 已评 ${snapshot.list.completedCount} 位`
        : `待评 ${snapshot.list.pendingCount} 位`;
      box.append(
        el('div', 'course', countText),
        el('div', 'meta', snapshot.list.nextLabel ? `下一位：${snapshot.list.nextLabel}` : '当前列表没有待评任务。')
      );
      body.appendChild(box);

      appendScorePicker(
        body,
        '预设打分',
        snapshot.config.scoreFixed ? `已锁定 ${snapshot.config.defaultScore} 分` : '进表后仍可修改',
        defaultScale
      );

      const checks = el('div', 'checks');
      appendCheckbox(checks, '适中类题优先选「适中」', snapshot.preferNeutral, false, value => send({ type: 'setPreferNeutral', value }));
      appendCheckbox(checks, '随机抽取评语', snapshot.randomComments, false, value => send({ type: 'setRandomComments', value }));
      appendCheckbox(checks, '填后自动提交', snapshot.autoSubmit, snapshot.config.submitFixed, value => send({ type: 'setAutoSubmit', value }));
      appendCheckbox(checks, '返回列表后自动进下一位', snapshot.autoOpenNext, false, value => send({ type: 'setAutoOpenNext', value }));
      body.appendChild(checks);

      const listActions = el('div', 'actions');
      const nextBtn = el('button', 'btn primary', snapshot.busy ? '正在打开...' : '进入下一位待评');
      nextBtn.type = 'button';
      nextBtn.disabled = Boolean(snapshot.busy || snapshot.batchAuto || snapshot.list.pendingCount === 0);
      nextBtn.addEventListener('click', () => send({ type: 'openNext' }));
      listActions.appendChild(nextBtn);
      appendBatchButton(listActions, snapshot.list.pendingCount === 0);
      body.appendChild(listActions);
      body.appendChild(el('div', 'hint', '提示：默认 5 分为满分（双向深浅度题默认选「适中」）；也可直接点左侧表格任意教师。'));
    } else if (snapshot.kind === 'form') {
      const form = snapshot.form;
      const box = el('div', 'target');
      box.append(
        el('div', 'course', form.courseName || '当前评教表'),
        el('div', 'meta', [
          form.teacherName ? `被评教师：${form.teacherName}` : '',
          `单选 ${form.answeredRadioGroups}/${form.radioGroups}`,
          form.textareas > 0 ? `文本 ${form.answeredTextareas}/${form.textareas}` : ''
        ].filter(Boolean).join(' · '))
      );
      body.appendChild(box);

      appendScorePicker(
        body,
        '给该老师打分',
        snapshot.config.scoreFixed ? `默认锁定 ${snapshot.config.defaultScore} 分` : '选分后点击填充',
        form.scaleLabels?.length ? form.scaleLabels : defaultScale
      );

      const checks = el('div', 'checks');
      const bipolarLabel = form.bipolarGroups > 0
        ? `适中类题优先选「适中」（${form.bipolarGroups} 题）`
        : '适中类题优先选「适中」';
      appendCheckbox(checks, bipolarLabel, snapshot.preferNeutral, false, value => send({ type: 'setPreferNeutral', value }));
      appendCheckbox(checks, '随机抽取评语', snapshot.randomComments, false, value => send({ type: 'setRandomComments', value }));
      appendCheckbox(checks, '填后自动提交', snapshot.autoSubmit, snapshot.config.submitFixed, value => send({ type: 'setAutoSubmit', value }));
      body.appendChild(checks);

      if (form.subjectivePrompts.length > 0) {
        const details = document.createElement('details');
        details.open = state.commentsOpen;
        details.addEventListener('toggle', () => { state.commentsOpen = details.open; });
        const summary = document.createElement('summary');
        const summaryRow = el('span', 'summary-row');
        summaryRow.appendChild(el('span', '', `查看 / 修改本次评语（${form.subjectivePrompts.length}）`));
        const rerollBtn = el('button', 'link-btn', '换一批');
        rerollBtn.type = 'button';
        rerollBtn.disabled = Boolean(snapshot.busy || snapshot.batchAuto);
        rerollBtn.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          state.commentsOpen = true;
          send({ type: 'rerollComments' });
        });
        summaryRow.appendChild(rerollBtn);
        summary.appendChild(summaryRow);
        details.appendChild(summary);
        form.subjectivePrompts.forEach((item, index) => {
          const wrap = el('div', 'comment-item');
          wrap.appendChild(el('div', 'comment-label', item.prompt));
          const textarea = el('textarea', 'comment-box');
          if (item.maxLength > 0) textarea.maxLength = item.maxLength;
          textarea.value = state.draftComments[index] ?? item.defaultAnswer;
          textarea.addEventListener('input', () => { state.draftComments[index] = textarea.value; });
          wrap.appendChild(textarea);
          details.appendChild(wrap);
        });
        body.appendChild(details);
      }

      const actions = el('div', 'actions');
      const verb = snapshot.filledCurrent ? '重新填充' : '填充';
      const primaryText = snapshot.busy
        ? '正在处理...'
        : (snapshot.autoSubmit ? `按 ${snapshot.selectedScore} 分${verb}并提交` : `按 ${snapshot.selectedScore} 分${verb}`);
      const primaryBtn = el('button', snapshot.autoSubmit ? 'btn warn' : 'btn primary', primaryText);
      primaryBtn.type = 'button';
      primaryBtn.disabled = Boolean(snapshot.busy);
      primaryBtn.addEventListener('click', () => send({
        type: 'fillCurrent',
        score: snapshot.selectedScore,
        submit: snapshot.autoSubmit,
        preferNeutral: snapshot.preferNeutral,
        textAnswers: state.draftComments
      }));
      actions.appendChild(primaryBtn);

      const subRow = el('div', 'row');
      if (snapshot.autoSubmit) {
        const onlyFillBtn = el('button', 'btn', '仅填充');
        onlyFillBtn.type = 'button';
        onlyFillBtn.disabled = Boolean(snapshot.busy);
        onlyFillBtn.addEventListener('click', () => send({
          type: 'fillCurrent',
          score: snapshot.selectedScore,
          submit: false,
          preferNeutral: snapshot.preferNeutral,
          textAnswers: state.draftComments
        }));
        subRow.appendChild(onlyFillBtn);
      } else if (form.hasSubmitButton) {
        const submitBtn = el('button', 'btn', '提交当前');
        submitBtn.type = 'button';
        submitBtn.disabled = Boolean(snapshot.busy);
        submitBtn.addEventListener('click', () => send({ type: 'submitCurrent' }));
        subRow.appendChild(submitBtn);
      }
      const backBtn = el('button', 'btn', '返回列表');
      backBtn.type = 'button';
      backBtn.disabled = Boolean(snapshot.busy);
      backBtn.addEventListener('click', () => send({ type: 'goToList' }));
      subRow.appendChild(backBtn);
      actions.appendChild(subRow);
      appendBatchButton(actions, false);
      body.appendChild(actions);
    }

    if (snapshot.status?.text) {
      body.appendChild(el('div', `status ${snapshot.status.level || ''}`, snapshot.status.text));
    }

    const foot = el('div', 'foot');
    foot.appendChild(el('span', '', `本次已提交 ${snapshot.completedSession} 份`));
    const footActions = el('div', 'row');
    if (snapshot.config.scoreFixed || snapshot.autoSubmit || snapshot.autoOpenNext) {
      const pauseBtn = el('button', 'link-btn', snapshot.paused ? '恢复自动' : '暂停自动');
      pauseBtn.type = 'button';
      pauseBtn.addEventListener('click', () => send({ type: 'togglePause' }));
      footActions.appendChild(pauseBtn);
    }
    if (snapshot.kind !== 'login') {
      const saveBtn = el('button', 'link-btn', '存为默认');
      saveBtn.type = 'button';
      saveBtn.disabled = Boolean(snapshot.busy);
      saveBtn.addEventListener('click', () => send({ type: 'savePrefs' }));
      footActions.appendChild(saveBtn);
    }
    foot.appendChild(footActions);
    body.appendChild(foot);
  }, { hostId: PANEL_HOST_ID, snapshot }).catch(error => {
    if (onError) onError(error);
  });
}

module.exports = { PANEL_HOST_ID, renderPanel };
