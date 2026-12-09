const DEFAULT_CONFIG = {
  schemaVersion: 3,
  startUrl: 'https://urp.cnu.edu.cn/eams/homeExt.action#',
  edgeProfileDir: '.edge-profile',
  browser: {
    preferred: '',
    promptOnStart: true,
    executablePath: '',
    profileBaseDir: '.browser-profiles'
  },
  closeBrowserOnExit: true,
  slowMoMs: 60,
  timeouts: {
    pageReadyMs: 15000,
    formReadyMs: 12000,
    confirmationMs: 4000
  },
  workflow: {
    autoNavigateAfterLogin: true,
    autoOpenNextTask: false,
    navigationSteps: [
      {
        name: '展开并进入量化评教',
        pageKeywords: ['首页', '量化评教'],
        hoverTexts: ['量化评教'],
        clickTexts: ['量化评教'],
        nextPageKeywords: ['进行评教', '课程序号', '问卷名称'],
        optional: false
      }
    ],
    taskList: {
      pageKeywords: ['课程序号', '问卷名称'],
      entryTexts: ['进行评教', '进入评价', '开始评价', '评价', '评教', '未评'],
      incompleteKeywords: ['进行评教', '未评', '未提交', '待评价', '进行中'],
      completedKeywords: ['已评', '已提交', '已完成', '完成评价', '查看'],
      emptyKeywords: ['暂无数据', '没有未评', '全部完成'],
      rowSelectors: ['tr', 'li', '[role="row"]', '.item', '.list-group-item']
    }
  },
  scoring: {
    fixed: false,
    defaultScore: 5,
    minScore: 1,
    maxScore: 5,
    preferNeutralForBipolar: true,
    neutralOptionTexts: ['适中', '合适', '正好', '恰当', '刚好']
  },
  evaluation: {
    preferredOptionTexts: ['很好', '很满意', '非常满意', '优秀', '完全同意', '非常同意', 'A', '5'],
    rejectedOptionTexts: ['较差', '很差', '很不满意', '不满意', '完全不同意', '不同意'],
    scaleKeywords: [
      ['较差', '很差', '很不满意', '非常不满意', '完全不同意', 'E', '1'],
      ['一般', '较不满意', '不满意', '不同意', 'D', '2'],
      ['较好', '基本满意', '中立', '一般同意', 'C', '3'],
      ['好', '满意', '比较满意', '同意', '良好', 'B', '4'],
      ['很好', '很满意', '非常满意', '优秀', '完全同意', '非常同意', 'A', '5']
    ],
    fallbackOrder: 'ascending',
    overwriteExisting: true,
    checkboxMode: 'first',
    selectMode: 'preferred-or-first',
    randomTextAnswers: true,
    subjectiveRules: [
      {
        keywords: ['改进', '不足', '建议', '意见', '缺点', '问题'],
        answers: [
          '暂无明显不足，希望继续保持当前的教学节奏与课堂互动。',
          '整体教学安排合理，暂无特别需要改进的地方。',
          '目前授课效果较好，建议后续适当增加课堂示例或习题讲解。',
          '课程整体推进顺畅，希望继续保留清晰的重点梳理方式。',
          '暂无明显问题，若能补充更多拓展参考资料会更有帮助。',
          '教学过程比较细致，暂无额外意见，建议维持现有风格。'
        ]
      },
      {
        keywords: ['特色', '优点', '亮点', '满意', '收获', '好评'],
        answers: [
          '老师授课认真负责，课程内容清晰，课堂组织有序，学习收获较大。',
          '讲解条理分明、重点突出，能够结合实例帮助理解核心概念。',
          '备课充分，表达清晰流畅，课堂氛围良好，注重引导学生思考。',
          '治学严谨，对学生提问耐心解答，课程节奏把握得比较恰当。',
          '教学思路清晰，知识衔接自然，能有效调动课堂学习积极性。',
          '讲课生动扎实，理论与实践结合紧密，作业和答疑反馈及时。'
        ]
      }
    ],
    textAnswers: [
      '老师授课认真负责，课程内容清晰，课堂组织有序，学习收获较大。',
      '暂无明显不足，希望继续保持当前的教学节奏与课堂互动。',
      '备课充分，讲解条理清晰，重点突出，学习体验较好。',
      '整体教学安排合理，课堂氛围积极，收获较多。'
    ],
    fillOptionalTextInputs: false
  },
  submission: {
    fixed: false,
    autoSubmit: false,
    submitButtonTexts: ['提交', '保存并提交', '完成评价'],
    confirmButtonTexts: ['确定', '确认', '是', 'OK']
  },
  runtime: {
    pollIntervalMs: 600,
    maxEvaluations: 0,
    diagnosticsDir: 'diagnostics'
  }
};

function mergeConfig(userConfig = {}) {
  return deepMerge(DEFAULT_CONFIG, migrateLegacyConfig(userConfig));
}

function deepMerge(base, override) {
  if (Array.isArray(base)) return Array.isArray(override) ? override : base;
  if (!base || typeof base !== 'object') return override === undefined ? base : override;

  const result = { ...base };
  if (!override || typeof override !== 'object') return result;
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    result[key] = key in base ? deepMerge(base[key], value) : value;
  }
  return result;
}

function migrateLegacyConfig(config) {
  if (!config || typeof config !== 'object') return {};
  if (config.schemaVersion === 3) return config;

  const base = config.schemaVersion === 2
    ? { ...config }
    : {
        ...config,
        timeouts: {
          pageReadyMs: config.formReadyTimeoutMs,
          formReadyMs: config.formReadyTimeoutMs,
          confirmationMs: config.confirmWaitMs
        },
        evaluation: {
          preferredOptionTexts: config.preferredOptionTexts,
          fallbackRadioChoice: config.fallbackRadioChoice,
          textAnswers: config.textareaAnswers,
          fillOptionalTextInputs: config.fillTextInputs
        },
        submission: {
          mode: config.submitMode || (config.submit ? 'auto' : 'manual'),
          submitButtonTexts: config.submitButtonTexts,
          confirmButtonTexts: config.confirmButtonTexts
        },
        runtime: {
          maxEvaluations: config.maxForms,
          diagnosticsDir: config.diagnosticsDir
        }
      };

  const migrated = { ...base, schemaVersion: 3 };
  if (base.evaluation && base.evaluation.fallbackOrder === undefined && base.evaluation.fallbackRadioChoice) {
    migrated.evaluation = {
      ...base.evaluation,
      fallbackOrder: base.evaluation.fallbackRadioChoice === 'first' ? 'descending' : 'ascending'
    };
  }
  if (base.submission && base.submission.autoSubmit === undefined && base.submission.mode !== undefined) {
    migrated.submission = {
      ...base.submission,
      autoSubmit: base.submission.mode === 'auto'
    };
  }
  return migrated;
}

function validateConfig(config) {
  const errors = [];
  if (!/^https?:\/\//i.test(config.startUrl)) errors.push('startUrl 必须是 http 或 https 地址');
  if (!Array.isArray(config.workflow.navigationSteps)) errors.push('workflow.navigationSteps 必须是数组');
  for (const [index, step] of (config.workflow.navigationSteps || []).entries()) {
    if (!step.name) errors.push(`navigationSteps[${index}] 缺少 name`);
    if (!Array.isArray(step.clickTexts) || step.clickTexts.length === 0) {
      errors.push(`navigationSteps[${index}] 至少需要一个 clickTexts 关键字`);
    }
  }
  const { fixed: scoreFixed, defaultScore, minScore, maxScore } = config.scoring;
  if (typeof scoreFixed !== 'boolean') errors.push('scoring.fixed 必须是布尔值');
  if (!Number.isInteger(minScore) || !Number.isInteger(maxScore) || minScore < 1 || minScore >= maxScore || maxScore - minScore > 10) {
    errors.push('scoring.minScore / maxScore 必须是合法整数范围（min >= 1，跨度不超过 10）');
  } else if (!Number.isInteger(defaultScore) || defaultScore < minScore || defaultScore > maxScore) {
    errors.push(`scoring.defaultScore 必须是 ${minScore} 到 ${maxScore} 之间的整数`);
  }
  if (!['ascending', 'descending'].includes(config.evaluation.fallbackOrder)) {
    errors.push('evaluation.fallbackOrder 只能是 ascending 或 descending');
  }
  if (!['first', 'all', 'none'].includes(config.evaluation.checkboxMode)) {
    errors.push('evaluation.checkboxMode 只能是 first、all 或 none');
  }
  if (!['preferred-or-first', 'first-non-empty', 'preferred-only', 'none'].includes(config.evaluation.selectMode)) {
    errors.push('evaluation.selectMode 只能是 preferred-or-first、first-non-empty、preferred-only 或 none');
  }
  if (typeof config.evaluation.randomTextAnswers !== 'boolean') {
    errors.push('evaluation.randomTextAnswers 必须是布尔值');
  }
  if (typeof config.browser.promptOnStart !== 'boolean') errors.push('browser.promptOnStart 必须是布尔值');
  if (typeof config.browser.preferred !== 'string') errors.push('browser.preferred 必须是字符串');
  if (typeof config.browser.executablePath !== 'string') errors.push('browser.executablePath 必须是字符串');
  if (typeof config.submission.fixed !== 'boolean') errors.push('submission.fixed 必须是布尔值');
  if (typeof config.submission.autoSubmit !== 'boolean') errors.push('submission.autoSubmit 必须是布尔值');
  if (typeof config.runtime.pollIntervalMs !== 'number' || config.runtime.pollIntervalMs < 200) {
    errors.push('runtime.pollIntervalMs 必须是 >= 200 的数字');
  }
  return errors;
}

module.exports = { DEFAULT_CONFIG, mergeConfig, validateConfig };
