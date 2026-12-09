const PANEL_ATTR = 'data-cnu-eval-panel';
const CHROME_SELECTOR = `[${PANEL_ATTR}], nav, header, .top-nav, .second-ul, [class*="breadcrumb"]`;
const NON_EVAL_FORM_PATTERN = /(search|query|filter|semester|term|year|page|size|login|sort)/i;

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function getOrderedFrames(page, contentFirst = false) {
  const frames = page.frames().filter(frame => !frame.isDetached());
  if (!contentFirst || frames.length <= 1) return frames;
  return [...frames.slice(1), frames[0]];
}

async function settle(page, waitMs = 300) {
  await page.waitForLoadState('domcontentloaded', { timeout: 2500 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(waitMs);
}

async function getPageText(page) {
  const texts = [];
  for (const frame of getOrderedFrames(page)) {
    const text = await frame.evaluate(() => {
      if (!document.body) return '';
      return (document.body.innerText || '').replace(/\s+/g, ' ').trim();
    }).catch(() => '');
    if (text) texts.push(text);
  }
  return texts.join('\n');
}

async function pageHasKeywords(page, keywords, mode = 'any') {
  const wanted = (keywords || []).map(normalizeText).filter(Boolean);
  if (wanted.length === 0) return true;
  const text = await getPageText(page);
  return mode === 'all' ? wanted.every(keyword => text.includes(keyword)) : wanted.some(keyword => text.includes(keyword));
}

async function waitForKeywords(page, keywords, timeoutMs) {
  if (!keywords || keywords.length === 0) return true;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await pageHasKeywords(page, keywords)) return true;
    await page.waitForTimeout(250);
  }
  return false;
}

async function hoverByTexts(page, texts) {
  const wanted = (texts || []).map(normalizeText).filter(Boolean);
  for (const frame of getOrderedFrames(page)) {
    for (const searchText of wanted) {
      const locator = frame.locator('a, button, li, span').filter({ hasText: searchText });
      const count = await locator.count().catch(() => 0);
      for (let index = 0; index < Math.min(count, 12); index += 1) {
        const item = locator.nth(index);
        const matched = await item.evaluate((element, { searchText, panelAttr }) => {
          if (element.closest(`[${panelAttr}]`)) return false;
          const style = window.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          if (style.visibility === 'hidden' || style.display === 'none' || rect.width <= 0 || rect.height <= 0) return false;
          const own = (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();
          return own === searchText || (own.includes(searchText) && own.length <= searchText.length + 12);
        }, { searchText, panelAttr: PANEL_ATTR }).catch(() => false);
        if (!matched) continue;
        await item.hover({ timeout: 1500 }).catch(() => {});
        await page.waitForTimeout(180);
        return true;
      }
    }
  }
  return false;
}

async function clickByTexts(page, texts, options = {}) {
  const wanted = (texts || []).map(normalizeText).filter(Boolean);
  const frames = options.targetFrame
    ? [options.targetFrame]
    : getOrderedFrames(page, Boolean(options.contentFirst));

  for (const frame of frames) {
    if (frame.isDetached()) continue;
    for (const searchText of wanted) {
      const clicked = await frame.evaluate(({ searchText, panelAttr, chromeSelector, skipChrome, preferRealLink, includeHiddenLinks }) => {
        const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
        const visible = element => {
          const style = window.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
        };
        const isPlaceholderHref = element => {
          if (element.tagName !== 'A') return false;
          const raw = (element.getAttribute('href') || '').trim().toLowerCase();
          return !raw || raw === '#' || raw.startsWith('javascript:');
        };
        const textOf = element => normalize([
          element.innerText,
          element.value,
          element.title,
          element.getAttribute?.('aria-label'),
          element.textContent
        ].filter(Boolean)[0] || '');
        const clickableSelector = 'a, button, input[type="button"], input[type="submit"], [role="button"], [onclick], label';
        const resolveTarget = element => element.closest(clickableSelector) || element.querySelector?.(clickableSelector) || null;

        const seen = new Set();
        const targets = [];
        for (const element of document.querySelectorAll(`${clickableSelector}, td, li, span`)) {
          if (element.closest(`[${panelAttr}]`)) continue;
          if (skipChrome && element.closest(chromeSelector)) continue;
          const target = resolveTarget(element);
          if (!target || seen.has(target) || target.disabled) continue;
          const isVis = visible(target);
          const realAnchor = target.tagName === 'A' && !isPlaceholderHref(target);
          if (!isVis && !(includeHiddenLinks && realAnchor)) continue;
          const text = textOf(target);
          const match = searchText.length <= 1
            ? text === searchText
            : (text === searchText || (text.includes(searchText) && text.length <= searchText.length + 60));
          if (!match) continue;
          seen.add(target);
          const placeholder = isPlaceholderHref(target);
          const linkRank = preferRealLink
            ? (realAnchor ? 0 : (target.hasAttribute('onclick') && !placeholder ? 1 : (placeholder ? 3 : 2)))
            : 0;
          const visRank = isVis ? 0 : 4;
          const exactRank = text === searchText ? 0 : 1;
          targets.push({ target, rank: visRank * 10 + linkRank * 2 + exactRank, length: text.length, text, isPlaceholder: placeholder });
        }

        targets.sort((a, b) => a.rank - b.rank || a.length - b.length);
        const best = targets[0];
        if (!best) return null;
        if (visible(best.target)) best.target.scrollIntoView({ block: 'center', inline: 'center' });
        best.target.click();
        return { text: best.text, isPlaceholder: best.isPlaceholder };
      }, {
        searchText,
        panelAttr: PANEL_ATTR,
        chromeSelector: CHROME_SELECTOR,
        skipChrome: Boolean(options.skipChrome),
        preferRealLink: Boolean(options.preferRealLink),
        includeHiddenLinks: Boolean(options.includeHiddenLinks)
      }).catch(() => null);

      if (clicked) return { clicked: true, text: clicked.text, isPlaceholder: clicked.isPlaceholder, frameUrl: frame.url() };
    }
  }
  return { clicked: false };
}

async function runConfiguredNavigation(page, workflow, timeouts, log = console.log, options = {}) {
  for (const step of workflow.navigationSteps || []) {
    if (!options.force && step.nextPageKeywords?.length && await pageHasKeywords(page, step.nextPageKeywords)) {
      log(`导航步骤“${step.name}”已处于目标页面，跳过。`);
      continue;
    }
    if (step.pageKeywords?.length) {
      let matched = await pageHasKeywords(page, step.pageKeywords);
      if (!matched) matched = await waitForKeywords(page, step.pageKeywords, timeouts.pageReadyMs);
      if (!matched) {
        if (step.optional) {
          log(`未匹配可选步骤“${step.name}”的页面关键字，跳过。`);
          continue;
        }
        throw new Error(`未找到“${step.name}”所在页面关键字：${step.pageKeywords.join(' / ')}`);
      }
    }

    const hoverTargets = step.hoverTexts?.length ? step.hoverTexts : [];
    if (hoverTargets.length) await hoverByTexts(page, hoverTargets);

    let result = await clickByTexts(page, step.clickTexts, { preferRealLink: true });
    if (!result.clicked || result.isPlaceholder || (step.nextPageKeywords?.length && !await waitForKeywords(page, step.nextPageKeywords, 1500))) {
      const hiddenLink = await clickByTexts(page, step.clickTexts, { preferRealLink: true, includeHiddenLinks: true });
      if (hiddenLink.clicked) result = hiddenLink;
    }

    if (!result.clicked) {
      if (step.optional) {
        log(`未找到可选步骤“${step.name}”的入口，跳过。`);
        continue;
      }
      throw new Error(`未找到“${step.name}”的可点击入口：${step.clickTexts.join(' / ')}`);
    }

    log(`已执行导航步骤：${step.name}（${result.text}）`);
    await settle(page);

    if (step.nextPageKeywords?.length) {
      const reached = await waitForKeywords(page, step.nextPageKeywords, timeouts.pageReadyMs);
      if (!reached && !step.optional) {
        throw new Error(`点击“${step.name}”后未检测到目标页面：${step.nextPageKeywords.join(' / ')}`);
      }
    }
  }
}

async function listEvaluationTasks(page, taskList) {
  for (const frame of getOrderedFrames(page, true)) {
    const found = await frame.evaluate(({ taskList, panelAttr, chromeSelector }) => {
      const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
      const visible = element => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      };
      const hasAny = (text, keywords) => (keywords || []).some(keyword => keyword && text.includes(keyword));
      const clickableSelector = 'a, button, input[type="button"], input[type="submit"], [role="button"], [onclick]';
      const rowSelector = (taskList.rowSelectors || ['tr']).join(',');

      const headerIndex = table => {
        const map = {};
        if (!table) return map;
        const cells = Array.from(table.querySelectorAll('thead th, thead td, tr:first-child th'));
        cells.forEach((cell, idx) => {
          const text = normalize(cell.innerText || cell.textContent);
          if (text.includes('课程名称') || (text.includes('课程') && !text.includes('序号') && !text.includes('类别') && map.course === undefined)) {
            map.course = idx;
          } else if (text.includes('课程序号') || text.includes('课程代码')) {
            map.code = idx;
          } else if (text.includes('教师') || text.includes('被评人')) {
            map.teacher = idx;
          } else if (text.includes('问卷')) {
            map.questionnaire = idx;
          }
        });
        return map;
      };

      const tasks = [];
      const seen = new Set();
      let taskSeq = 0;

      for (const element of document.querySelectorAll(clickableSelector)) {
        if (element.closest(`[${panelAttr}]`) || element.closest(chromeSelector)) continue;
        if (element.closest('thead, th') || !visible(element) || element.disabled) continue;
        if (seen.has(element)) continue;

        const ownText = normalize(element.innerText || element.value || element.textContent);
        const isEntry = hasAny(ownText, taskList.entryTexts);
        const isDoneLink = hasAny(ownText, taskList.completedKeywords) && Boolean(element.closest('tbody, tr'));
        if (!ownText || ownText.length > 60 || (!isEntry && !isDoneLink)) continue;
        seen.add(element);

        const row = rowSelector ? element.closest(rowSelector) : null;
        const rowText = normalize(row ? row.innerText || row.textContent : ownText);
        const ownCompleted = hasAny(ownText, taskList.completedKeywords);
        const ownIncomplete = hasAny(ownText, taskList.incompleteKeywords);
        const rowCompleted = hasAny(rowText, taskList.completedKeywords);
        const rowIncomplete = hasAny(rowText, taskList.incompleteKeywords);
        const completed = (ownCompleted && !ownIncomplete) || (!ownIncomplete && rowCompleted && !rowIncomplete);

        const table = row?.closest('table');
        const cols = headerIndex(table);
        const cells = row ? Array.from(row.children).map(cell => normalize(cell.innerText || cell.textContent)) : [];
        const courseName = cols.course !== undefined ? (cells[cols.course] || '') : '';
        const teacherFromLink = ownText.match(/^([^()（）\s]{1,20})\s*[（(]/)?.[1] || '';
        const teacherName = teacherFromLink || (cols.teacher !== undefined ? (cells[cols.teacher] || '') : '');
        const key = element.getAttribute('href') || `${courseName}|${teacherName}|${ownText}|${taskSeq}`;
        const label = [courseName, teacherName].filter(Boolean).join(' · ') || ownText;

        tasks.push({ index: taskSeq, key, text: ownText, courseName, teacherName, label, completed });
        taskSeq += 1;
      }

      const bodyText = normalize(document.body?.innerText || '');
      const hasListKeywords = (taskList.pageKeywords || []).length > 0
        && taskList.pageKeywords.every(keyword => bodyText.includes(keyword));
      const isEmpty = hasAny(bodyText, taskList.emptyKeywords);
      return { tasks, hasListKeywords, isEmpty };
    }, { taskList, panelAttr: PANEL_ATTR, chromeSelector: CHROME_SELECTOR }).catch(() => null);

    if (found && (found.tasks.length > 0 || found.hasListKeywords)) {
      return {
        found: true,
        frame,
        frameUrl: frame.url(),
        tasks: found.tasks,
        pending: found.tasks.filter(task => !task.completed),
        completed: found.tasks.filter(task => task.completed),
        isEmpty: found.isEmpty
      };
    }
  }
  return { found: false, frame: null, frameUrl: '', tasks: [], pending: [], completed: [], isEmpty: false };
}

async function openEvaluationTask(page, taskList, taskKey = '') {
  const list = await listEvaluationTasks(page, taskList);
  if (!list.found) return { clicked: false };
  const targetTask = taskKey
    ? list.pending.find(task => task.key === taskKey)
    : list.pending[0];
  if (!targetTask) return { clicked: false };

  const clicked = await list.frame.evaluate(({ targetIndex, taskList, panelAttr, chromeSelector }) => {
    const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
    const visible = element => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
    };
    const hasAny = (text, keywords) => (keywords || []).some(keyword => keyword && text.includes(keyword));
    const clickableSelector = 'a, button, input[type="button"], input[type="submit"], [role="button"], [onclick]';
    let seq = 0;
    for (const element of document.querySelectorAll(clickableSelector)) {
      if (element.closest(`[${panelAttr}]`) || element.closest(chromeSelector)) continue;
      if (element.closest('thead, th') || !visible(element) || element.disabled) continue;
      const ownText = normalize(element.innerText || element.value || element.textContent);
      const isEntry = hasAny(ownText, taskList.entryTexts);
      const isDoneLink = hasAny(ownText, taskList.completedKeywords) && Boolean(element.closest('tbody, tr'));
      if (!ownText || ownText.length > 60 || (!isEntry && !isDoneLink)) continue;
      if (seq === targetIndex) {
        element.scrollIntoView({ block: 'center', inline: 'center' });
        element.click();
        return true;
      }
      seq += 1;
    }
    return false;
  }, { targetIndex: targetTask.index, taskList, panelAttr: PANEL_ATTR, chromeSelector: CHROME_SELECTOR }).catch(() => false);

  return clicked ? { clicked: true, text: targetTask.text, task: targetTask } : { clicked: false };
}

async function clickNextEvaluationTask(page, taskList) {
  return openEvaluationTask(page, taskList);
}

async function inspectEvaluationForm(page, config = {}) {
  const scoring = config.scoring || { minScore: 1, maxScore: 5, preferNeutralForBipolar: true, neutralOptionTexts: [] };
  const evaluation = config.evaluation || { scaleKeywords: [], fallbackOrder: 'ascending', subjectiveRules: [], textAnswers: [] };
  const submitButtonTexts = config.submission?.submitButtonTexts || ['提交', '保存并提交', '完成评价'];

  for (const frame of getOrderedFrames(page, true)) {
    const info = await frame.evaluate(({ scoring, evaluation, submitButtonTexts, panelAttr, chromeSelector, nonEvalSource }) => {
      const nonEvalRe = new RegExp(nonEvalSource, 'i');
      const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
      const visible = element => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      };
      const isExcluded = element => {
        if (element.closest(`[${panelAttr}]`) || element.closest(chromeSelector)) return true;
        const form = element.closest('form');
        if (form && nonEvalRe.test(`${form.id} ${form.name} ${form.className}`)) return true;
        return false;
      };
      const directLabel = input => {
        if (input.id) {
          const forLabel = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
          if (forLabel) {
            const text = normalize(forLabel.innerText || forLabel.textContent);
            if (text) return text;
          }
        }
        const wrap = input.closest('label');
        if (wrap) {
          const text = normalize(wrap.innerText || wrap.textContent);
          if (text) return text;
        }
        const cell = input.closest('td, th');
        if (cell) {
          const own = normalize(cell.innerText || cell.textContent);
          if (own) return own;
          const index = Array.from(cell.parentElement?.children || []).indexOf(cell);
          const table = cell.closest('table');
          for (const row of Array.from(table?.querySelectorAll('tr') || []).slice(0, 4)) {
            const header = row.children[index];
            if (header && header !== cell) {
              const text = normalize(header.innerText || header.textContent);
              if (text) return text;
            }
          }
        }
        return normalize(input.value || input.title || input.getAttribute('aria-label') || '');
      };
      const isBipolar = labels => {
        if (labels.length < 3 || !scoring.neutralOptionTexts?.length) return false;
        return labels.slice(1, -1).some(label => scoring.neutralOptionTexts.some(kw => kw && label.includes(kw)));
      };
      const keywordTier = label => {
        const clean = normalize(label);
        const tiers = evaluation.scaleKeywords || [];
        for (let tier = 0; tier < tiers.length; tier += 1) {
          if (tiers[tier].some(kw => clean === kw)) return tier;
        }
        let best = { tier: -1, len: 0 };
        for (let tier = 0; tier < tiers.length; tier += 1) {
          for (const kw of tiers[tier]) {
            if (!kw || kw.length <= 1 || kw.length <= best.len) continue;
            const idx = clean.indexOf(kw);
            if (idx < 0) continue;
            if (idx > 0 && clean[idx - 1] === '不' && !kw.startsWith('不')) continue;
            best = { tier, len: kw.length };
          }
        }
        return best.tier;
      };
      const isDescending = (group, labels) => {
        const matched = labels.map((label, idx) => ({ idx, tier: keywordTier(label) })).filter(item => item.tier >= 0);
        if (matched.length >= 2) {
          const first = matched[0];
          const last = matched[matched.length - 1];
          if (first.tier !== last.tier) return first.tier > last.tier;
        }
        const nums = group.map(input => (input.value === '' ? Number.NaN : Number(input.value)));
        if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[nums.length - 1]) && nums[0] !== nums[nums.length - 1]) {
          return nums[0] > nums[nums.length - 1];
        }
        return evaluation.fallbackOrder === 'descending';
      };

      const radios = Array.from(document.querySelectorAll('input[type="radio"]:not([disabled])')).filter(el => visible(el) && !isExcluded(el));
      const radioMap = new Map();
      radios.forEach((radio, index) => {
        const key = radio.name || radio.getAttribute('q') || radio.getAttribute('data-question') || `unnamed-${index}`;
        if (!radioMap.has(key)) radioMap.set(key, []);
        radioMap.get(key).push(radio);
      });
      const radioGroups = Array.from(radioMap.values()).filter(group => group.length >= 2);
      const answeredRadioGroups = radioGroups.filter(group => group.some(radio => radio.checked)).length;

      let bipolarGroups = 0;
      const labelSetCounts = new Map();
      for (const group of radioGroups) {
        const labels = group.map(directLabel);
        if (isBipolar(labels)) {
          bipolarGroups += 1;
          continue;
        }
        const ordered = isDescending(group, labels) ? [...labels].reverse() : labels;
        const sig = ordered.join('\u0001');
        labelSetCounts.set(sig, (labelSetCounts.get(sig) || 0) + 1);
      }
      const primaryLabels = Array.from(labelSetCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0]?.split('\u0001') || [];
      const span = scoring.maxScore - scoring.minScore;
      const scaleLabels = [];
      for (let score = scoring.minScore; score <= scoring.maxScore; score += 1) {
        const ratio = span > 0 ? (score - scoring.minScore) / span : 1;
        const label = primaryLabels.length ? primaryLabels[Math.round(ratio * (primaryLabels.length - 1))] || '' : '';
        scaleLabels.push({ score, label });
      }

      const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]:not([disabled])'))
        .filter(el => visible(el) && !isExcluded(el) && !el.closest('thead, th'));
      const selects = Array.from(document.querySelectorAll('select:not([disabled])'))
        .filter(el => visible(el) && !isExcluded(el) && !nonEvalRe.test(`${el.name} ${el.id} ${el.className}`));
      const numberInputs = Array.from(document.querySelectorAll('input[type="number"]:not([disabled])'))
        .filter(el => visible(el) && !isExcluded(el) && !nonEvalRe.test(`${el.name} ${el.id} ${el.className}`));
      const textareas = Array.from(document.querySelectorAll('textarea:not([disabled]), [contenteditable="true"]'))
        .filter(el => visible(el) && !isExcluded(el));

      const submitButtons = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button'))
        .filter(el => visible(el) && !el.disabled && !el.closest(`[${panelAttr}]`))
        .filter(el => {
          const text = normalize(el.value || el.innerText || el.textContent);
          return submitButtonTexts.some(kw => text === kw);
        });
      const hasSubmitButton = submitButtons.length > 0;
      const hasQuestionList = Boolean(document.querySelector('#question-list .qBox'));

      const controls = radios.length + checkboxes.length + selects.length + numberInputs.length + textareas.length;
      const found = hasQuestionList && controls > 0
        || radioGroups.length >= 2
        || (radioGroups.length >= 1 && (textareas.length >= 1 || selects.length >= 1 || numberInputs.length >= 1 || hasSubmitButton))
        || (numberInputs.length >= 1 && hasSubmitButton)
        || (textareas.length >= 1 && hasSubmitButton);

      if (!found) return null;

      const bodyText = normalize(document.body?.innerText || '');
      const title = normalize(document.querySelector('h3, h2, h1')?.innerText || '');
      const courseMatch = bodyText.match(/评教任务[:：]\s*(.+?)(?=\s+被评人[:：]|\s+教师[:：]|$)/)
        || bodyText.match(/课程名称[:：]\s*([^\s]+)/);
      const teacherMatch = bodyText.match(/被评人[:：]\s*([^\s]+)/)
        || bodyText.match(/(?:授课)?教师[:：]\s*([^\s]+)/);
      const courseName = normalize(courseMatch?.[1] || title);
      const teacherName = normalize(teacherMatch?.[1] || '');

      const getCandidates = (prompt, index) => {
        for (const rule of evaluation.subjectiveRules || []) {
          if (!(rule.keywords || []).some(kw => kw && prompt.includes(kw))) continue;
          const list = Array.isArray(rule.answers) ? rule.answers.filter(Boolean) : (rule.answer ? [rule.answer] : []);
          if (list.length) return list;
        }
        const fallback = (evaluation.textAnswers || []).filter(Boolean);
        if (!fallback.length) return [];
        return evaluation.randomTextAnswers ? fallback : [fallback[index] ?? fallback[0]];
      };

      const subjectivePrompts = textareas.map((field, index) => {
        const container = field.closest('.qBox, fieldset, tr, .question, div');
        const heading = container?.querySelector('.qName, legend, label, h4, h3, th');
        const prompt = normalize((heading?.innerText || heading?.textContent || '').replace(/^\*\s*/, '')) || `文本题 ${index + 1}`;
        const currentValue = field.isContentEditable ? (field.textContent || '') : (field.value || '');
        const maxLength = field.maxLength > 0 ? field.maxLength : 0;
        const candidates = getCandidates(prompt, index).map(text => (maxLength ? text.slice(0, maxLength) : text));
        const defaultAnswer = candidates[0] || '';
        return { index, prompt, currentValue, defaultAnswer, candidates, maxLength };
      });

      return {
        found: true,
        controls,
        questions: radioGroups.length + checkboxes.length + selects.length + numberInputs.length + textareas.length,
        radioGroups: radioGroups.length,
        answeredRadioGroups,
        bipolarGroups,
        checkboxes: checkboxes.length,
        selects: selects.length,
        numberInputs: numberInputs.length,
        textareas: textareas.length,
        answeredTextareas: subjectivePrompts.filter(item => normalize(item.currentValue)).length,
        hasSubmitButton,
        title,
        courseName,
        teacherName,
        scaleLabels,
        subjectivePrompts
      };
    }, {
      scoring,
      evaluation,
      submitButtonTexts,
      panelAttr: PANEL_ATTR,
      chromeSelector: CHROME_SELECTOR,
      nonEvalSource: NON_EVAL_FORM_PATTERN.source
    }).catch(() => null);

    if (info) {
      const formKey = `${frame.url()}|${info.courseName}|${info.teacherName}|${info.radioGroups}|${info.textareas}`;
      return { ...info, frame, frameUrl: frame.url(), formKey };
    }
  }
  return { found: false, frame: null, frameUrl: '', formKey: '', controls: 0, questions: 0 };
}

async function detectEvaluationForm(page, config) {
  return inspectEvaluationForm(page, config);
}

async function waitForEvaluationForm(page, timeoutMs, config) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await inspectEvaluationForm(page, config);
    if (result.found) return result;
    await page.waitForTimeout(250);
  }
  return { found: false, frame: null, frameUrl: '', formKey: '', controls: 0, questions: 0 };
}

async function inspectPageState(page, config) {
  for (const frame of getOrderedFrames(page)) {
    const isLogin = await frame.evaluate(url => {
      if (/\/login(ext)?\.action/i.test(url)) return true;
      return Array.from(document.querySelectorAll('input[type="password"]')).some(input => {
        const style = window.getComputedStyle(input);
        const rect = input.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      });
    }, frame.url()).catch(() => false);
    if (isLogin) return { kind: 'login', url: page.url() };
  }

  const form = await inspectEvaluationForm(page, config);
  if (form.found) return { kind: 'form', url: page.url(), form };

  const list = await listEvaluationTasks(page, config.workflow.taskList);
  if (list.found) return { kind: 'list', url: page.url(), list };

  return { kind: 'home', url: page.url() };
}

async function fillEvaluationForm(page, evaluation, options = {}) {
  const scoring = {
    minScore: 1,
    maxScore: 5,
    defaultScore: 5,
    preferNeutralForBipolar: true,
    neutralOptionTexts: ['适中', '合适', '正好', '恰当', '刚好'],
    ...(options.scoring || {})
  };
  const targetScore = Number.isFinite(options.score) ? options.score : scoring.defaultScore;
  const preferNeutral = options.preferNeutralForBipolar ?? scoring.preferNeutralForBipolar;
  const overwriteExisting = options.overwriteExisting ?? evaluation.overwriteExisting ?? true;
  const textOverrides = Array.isArray(options.textAnswers) ? options.textAnswers : null;
  const frames = options.targetFrame ? [options.targetFrame] : getOrderedFrames(page, true);
  const totals = { radioGroups: 0, bipolarGroups: 0, numberInputs: 0, checkboxes: 0, selects: 0, textFields: 0, questions: 0, hasForm: false };

  for (const frame of frames) {
    if (frame.isDetached()) continue;
    const result = await frame.evaluate(({ config, scoring, targetScore, preferNeutral, overwriteExisting, textOverrides, panelAttr, chromeSelector, nonEvalSource }) => {
      const nonEvalRe = new RegExp(nonEvalSource, 'i');
      const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
      const visible = element => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      };
      const isExcluded = element => {
        if (element.closest(`[${panelAttr}]`) || element.closest(chromeSelector)) return true;
        const form = element.closest('form');
        if (form && nonEvalRe.test(`${form.id} ${form.name} ${form.className}`)) return true;
        return false;
      };
      const dispatch = element => {
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const directLabel = input => {
        if (input.id) {
          const forLabel = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
          if (forLabel) {
            const text = normalize(forLabel.innerText || forLabel.textContent);
            if (text) return text;
          }
        }
        const wrap = input.closest('label');
        if (wrap) {
          const text = normalize(wrap.innerText || wrap.textContent);
          if (text) return text;
        }
        const cell = input.closest('td, th');
        if (cell) {
          const own = normalize(cell.innerText || cell.textContent);
          if (own) return own;
          const index = Array.from(cell.parentElement?.children || []).indexOf(cell);
          const table = cell.closest('table');
          for (const row of Array.from(table?.querySelectorAll('tr') || []).slice(0, 4)) {
            const header = row.children[index];
            if (header && header !== cell) {
              const text = normalize(header.innerText || header.textContent);
              if (text) return text;
            }
          }
        }
        return normalize(input.value || input.title || input.getAttribute('aria-label') || '');
      };
      const keywordTier = label => {
        const clean = normalize(label);
        const tiers = config.scaleKeywords || [];
        for (let tier = 0; tier < tiers.length; tier += 1) {
          if (tiers[tier].some(kw => clean === kw)) return tier;
        }
        let best = { tier: -1, len: 0 };
        for (let tier = 0; tier < tiers.length; tier += 1) {
          for (const kw of tiers[tier]) {
            if (!kw || kw.length <= 1 || kw.length <= best.len) continue;
            const idx = clean.indexOf(kw);
            if (idx < 0) continue;
            if (idx > 0 && clean[idx - 1] === '不' && !kw.startsWith('不')) continue;
            best = { tier, len: kw.length };
          }
        }
        return best.tier;
      };
      const isDescending = (group, labels) => {
        const matched = labels.map((label, idx) => ({ idx, tier: keywordTier(label) })).filter(item => item.tier >= 0);
        if (matched.length >= 2) {
          const first = matched[0];
          const last = matched[matched.length - 1];
          if (first.tier !== last.tier) return first.tier > last.tier;
        }
        const nums = group.map(input => (input.value === '' ? Number.NaN : Number(input.value)));
        if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[nums.length - 1]) && nums[0] !== nums[nums.length - 1]) {
          return nums[0] > nums[nums.length - 1];
        }
        return config.fallbackOrder === 'descending';
      };

      const span = scoring.maxScore - scoring.minScore;
      const ratio = span > 0 ? Math.min(1, Math.max(0, (targetScore - scoring.minScore) / span)) : 1;

      const radios = Array.from(document.querySelectorAll('input[type="radio"]:not([disabled])')).filter(el => visible(el) && !isExcluded(el));
      const groups = new Map();
      radios.forEach((radio, index) => {
        const key = radio.name || radio.getAttribute('q') || radio.getAttribute('data-question') || `unnamed-${index}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(radio);
      });

      let radioGroups = 0;
      let bipolarGroups = 0;
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        if (!overwriteExisting && group.some(radio => radio.checked)) continue;
        const labels = group.map(directLabel);
        let chosen = null;

        if (preferNeutral && group.length >= 3 && scoring.neutralOptionTexts?.length) {
          const neutralIndex = labels.findIndex((label, idx) =>
            idx > 0 && idx < labels.length - 1 && scoring.neutralOptionTexts.some(kw => kw && label.includes(kw))
          );
          if (neutralIndex >= 0) {
            chosen = group[neutralIndex];
            bipolarGroups += 1;
          }
        }
        if (!chosen) {
          const ordered = isDescending(group, labels) ? [...group].reverse() : group;
          const pos = Math.round(ratio * (ordered.length - 1));
          chosen = ordered[pos];
        }
        if (chosen && !chosen.checked) {
          chosen.click();
          if (!chosen.checked) {
            chosen.checked = true;
            dispatch(chosen);
          }
        }
        radioGroups += 1;
      }

      const numberInputs = Array.from(document.querySelectorAll('input[type="number"]:not([disabled])'))
        .filter(el => visible(el) && !isExcluded(el) && !nonEvalRe.test(`${el.name} ${el.id} ${el.className}`));
      let numberCount = 0;
      for (const input of numberInputs) {
        if (!overwriteExisting && normalize(input.value)) continue;
        const min = input.min !== '' && Number.isFinite(Number(input.min)) ? Number(input.min) : scoring.minScore;
        const max = input.max !== '' && Number.isFinite(Number(input.max)) ? Number(input.max) : scoring.maxScore;
        const value = Math.round(min + ratio * (max - min));
        input.value = String(value);
        dispatch(input);
        numberCount += 1;
      }

      const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]:not([disabled])'))
        .filter(el => visible(el) && !isExcluded(el) && !el.closest('thead, th'));
      let checkboxCount = 0;
      if (config.checkboxMode !== 'none') {
        const groupsByName = new Map();
        checkboxes.forEach((checkbox, index) => {
          const key = checkbox.name || checkbox.getAttribute('data-question') || `checkbox-${index}`;
          if (!groupsByName.has(key)) groupsByName.set(key, []);
          groupsByName.get(key).push(checkbox);
        });
        for (const group of groupsByName.values()) {
          if (group.some(checkbox => checkbox.checked)) continue;
          const targets = config.checkboxMode === 'all' ? group : [group[0]];
          for (const checkbox of targets.filter(Boolean)) {
            checkbox.click();
            if (!checkbox.checked) {
              checkbox.checked = true;
              dispatch(checkbox);
            }
            checkboxCount += 1;
          }
        }
      }

      const selects = Array.from(document.querySelectorAll('select:not([disabled])'))
        .filter(el => visible(el) && !isExcluded(el) && !nonEvalRe.test(`${el.name} ${el.id} ${el.className}`));
      let selectCount = 0;
      const targetTier = (config.scaleKeywords?.length || 1) > 1
        ? Math.round(ratio * (config.scaleKeywords.length - 1))
        : 0;
      for (const select of config.selectMode === 'none' ? [] : selects) {
        if (!overwriteExisting && select.value && select.selectedIndex > 0) continue;
        const validOptions = Array.from(select.options).filter(option => !option.disabled && normalize(option.textContent) && (option.index > 0 || !/请选择/.test(option.textContent)));
        if (!validOptions.length) continue;
        const tierKeywords = config.scaleKeywords?.[targetTier] || config.preferredOptionTexts || [];
        let chosen = validOptions.find(option => tierKeywords.some(kw => normalize(option.textContent) === kw))
          || validOptions.find(option => tierKeywords.some(kw => kw.length > 1 && normalize(option.textContent).includes(kw)));
        if (!chosen && config.selectMode !== 'preferred-only') {
          const scored = validOptions.filter(option => keywordTier(option.textContent) >= 0);
          if (scored.length >= 2) {
            scored.sort((a, b) => keywordTier(a.textContent) - keywordTier(b.textContent));
            chosen = scored[Math.round(ratio * (scored.length - 1))];
          } else {
            chosen = validOptions[0];
          }
        }
        if (!chosen) continue;
        select.value = chosen.value;
        dispatch(select);
        selectCount += 1;
      }

      const pickFromPool = (pool, previous) => {
        if (!pool.length) return '';
        if (!config.randomTextAnswers || pool.length === 1) return pool[0];
        const filtered = previous ? pool.filter(item => item !== previous) : pool;
        const source = filtered.length ? filtered : pool;
        return source[Math.floor(Math.random() * source.length)];
      };
      const matchAnswer = (prompt, index, previous) => {
        if (textOverrides && typeof textOverrides[index] === 'string') return textOverrides[index];
        for (const rule of config.subjectiveRules || []) {
          if (!(rule.keywords || []).some(kw => kw && prompt.includes(kw))) continue;
          const list = Array.isArray(rule.answers) ? rule.answers.filter(Boolean) : (rule.answer ? [rule.answer] : []);
          if (list.length) return pickFromPool(list, previous);
        }
        const fallback = (config.textAnswers || []).filter(Boolean);
        if (!fallback.length) return '';
        return config.randomTextAnswers ? pickFromPool(fallback, previous) : (fallback[index] ?? fallback[0]);
      };

      const textareas = Array.from(document.querySelectorAll('textarea:not([disabled]), [contenteditable="true"]'))
        .filter(el => visible(el) && !isExcluded(el));
      const blockedName = /(search|query|filter|course|teacher|student|number|code|id|semester)/i;
      const textInputs = config.fillOptionalTextInputs
        ? Array.from(document.querySelectorAll('input[type="text"]:not([disabled]):not([readonly])'))
            .filter(el => visible(el) && !isExcluded(el) && !blockedName.test(`${el.name} ${el.id} ${el.placeholder}`))
        : [];
      let textFields = 0;
      [...textareas, ...textInputs].forEach((field, index) => {
        const current = normalize(field.value ?? field.textContent);
        if (!overwriteExisting && current) return;
        const container = field.closest('.qBox, fieldset, tr, .question, div');
        const heading = container?.querySelector('.qName, legend, label, h4, h3, th');
        const prompt = normalize(heading?.innerText || heading?.textContent || '');
        let answer = matchAnswer(prompt, index, current);
        if (!answer) return;
        if (field.maxLength > 0) answer = answer.slice(0, field.maxLength);
        if (field.isContentEditable) field.textContent = answer;
        else field.value = answer;
        dispatch(field);
        field.dispatchEvent(new Event('keyup', { bubbles: true }));
        field.dispatchEvent(new Event('blur', { bubbles: true }));
        textFields += 1;
      });

      const hasForm = radioGroups + numberInputs.length + checkboxes.length + selects.length + textareas.length > 0;
      return {
        radioGroups,
        bipolarGroups,
        numberInputs: numberCount,
        checkboxes: checkboxCount,
        selects: selectCount,
        textFields,
        questions: radioGroups + numberInputs.length + checkboxes.length + selects.length + textareas.length,
        hasForm
      };
    }, {
      config: evaluation,
      scoring,
      targetScore,
      preferNeutral,
      overwriteExisting,
      textOverrides,
      panelAttr: PANEL_ATTR,
      chromeSelector: CHROME_SELECTOR,
      nonEvalSource: NON_EVAL_FORM_PATTERN.source
    }).catch(() => ({ radioGroups: 0, bipolarGroups: 0, numberInputs: 0, checkboxes: 0, selects: 0, textFields: 0, questions: 0, hasForm: false }));

    for (const key of ['radioGroups', 'bipolarGroups', 'numberInputs', 'checkboxes', 'selects', 'textFields', 'questions']) {
      totals[key] += result[key];
    }
    totals.hasForm ||= result.hasForm;
    if (options.scrollToBottom && result.hasForm) {
      await frame.evaluate(texts => {
        const normalize = v => String(v || '').replace(/\s+/g, ' ').trim();
        const btn = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button'))
          .find(el => texts.includes(normalize(el.value || el.innerText || el.textContent)));
        if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, options.submitButtonTexts || ['提交']).catch(() => {});
    }
  }
  return totals;
}

async function waitForFormLeave(page, previousFormKey, timeoutMs, config) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const form = await inspectEvaluationForm(page, config);
    if (!form.found || form.formKey !== previousFormKey) return { left: true, form };
    await page.waitForTimeout(250);
  }
  return { left: false };
}

async function handleConfirmations(page, texts, timeoutMs, previousFormKey = '', config = null) {
  const deadline = Date.now() + timeoutMs;
  let clicked = 0;
  while (Date.now() < deadline) {
    if (previousFormKey && config) {
      const form = await inspectEvaluationForm(page, config);
      if (!form.found || form.formKey !== previousFormKey) break;
    }
    const result = await clickByTexts(page, texts, { contentFirst: true, skipChrome: true });
    if (result.clicked) {
      clicked += 1;
      await page.waitForTimeout(400);
    } else {
      await page.waitForTimeout(200);
    }
  }
  return clicked;
}

module.exports = {
  PANEL_ATTR,
  clickByTexts,
  clickNextEvaluationTask,
  detectEvaluationForm,
  fillEvaluationForm,
  getPageText,
  handleConfirmations,
  inspectEvaluationForm,
  inspectPageState,
  listEvaluationTasks,
  openEvaluationTask,
  pageHasKeywords,
  runConfiguredNavigation,
  settle,
  waitForEvaluationForm,
  waitForFormLeave,
  waitForKeywords
};
