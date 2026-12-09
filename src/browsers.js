const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const BROWSER_CATALOG = [
  {
    id: 'msedge',
    name: 'Microsoft Edge',
    supported: true,
    exeNames: ['msedge.exe'],
    relativePaths: ['Microsoft\\Edge\\Application\\msedge.exe']
  },
  {
    id: 'chrome',
    name: 'Google Chrome',
    supported: true,
    exeNames: ['chrome.exe'],
    relativePaths: ['Google\\Chrome\\Application\\chrome.exe']
  },
  {
    id: 'brave',
    name: 'Brave',
    supported: true,
    exeNames: ['brave.exe'],
    relativePaths: ['BraveSoftware\\Brave-Browser\\Application\\brave.exe']
  },
  {
    id: 'vivaldi',
    name: 'Vivaldi',
    supported: true,
    exeNames: ['vivaldi.exe'],
    relativePaths: ['Vivaldi\\Application\\vivaldi.exe']
  },
  {
    id: 'opera',
    name: 'Opera',
    supported: true,
    exeNames: ['opera.exe'],
    relativePaths: ['Programs\\Opera\\opera.exe', 'Opera\\opera.exe']
  },
  {
    id: 'chromium',
    name: 'Chromium',
    supported: true,
    exeNames: ['chromium.exe'],
    relativePaths: ['Chromium\\Application\\chrome.exe', 'Chromium\\Application\\chromium.exe']
  },
  {
    id: '360chromex',
    name: '360 极速浏览器 X',
    supported: true,
    exeNames: ['360ChromeX.exe'],
    relativePaths: ['360ChromeX\\Chrome\\Application\\360ChromeX.exe']
  },
  {
    id: '360chrome',
    name: '360 极速浏览器',
    supported: true,
    exeNames: ['360chrome.exe'],
    relativePaths: ['360Chrome\\Chrome\\Application\\360chrome.exe']
  },
  {
    id: 'qqbrowser',
    name: 'QQ 浏览器',
    supported: true,
    exeNames: ['QQBrowser.exe'],
    relativePaths: ['Tencent\\QQBrowser\\QQBrowser.exe']
  },
  {
    id: 'firefox',
    name: 'Mozilla Firefox',
    supported: false,
    exeNames: ['firefox.exe'],
    relativePaths: ['Mozilla Firefox\\firefox.exe']
  }
];

function stripQuotes(value) {
  return String(value || '').trim().replace(/^["']|["']$/g, '').trim();
}

function expandEnvVars(value, env) {
  return value.replace(/%([^%]+)%/g, (_, name) => env[name] ?? `%${name}%`);
}

function queryAppPath(exeName, env) {
  if (process.platform !== 'win32') return '';
  const hives = [
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths',
    'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths'
  ];
  for (const hive of hives) {
    try {
      const output = execFileSync('reg', ['query', `${hive}\\${exeName}`, '/ve'], {
        encoding: 'utf8',
        timeout: 1500,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const match = output.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+)$/im);
      if (!match) continue;
      const candidate = expandEnvVars(stripQuotes(match[1]), env);
      if (candidate && fs.existsSync(candidate)) return path.resolve(candidate);
    } catch {
      // Registry entry absent for this browser; continue probing.
    }
  }
  return '';
}

function detectInstalledBrowsers(config = {}, deps = {}) {
  const env = deps.env || process.env;
  const exists = deps.existsSync || fs.existsSync;
  const lookupRegistry = deps.queryAppPath || (exeName => queryAppPath(exeName, env));
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LocalAppData].filter(Boolean);
  const seen = new Set();
  const supported = [];
  const unsupported = [];

  const register = entry => {
    const resolved = path.resolve(entry.executablePath);
    const key = resolved.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    (entry.supported ? supported : unsupported).push({
      id: entry.id,
      name: entry.name,
      executablePath: resolved
    });
  };

  const configuredPath = stripQuotes(config.browser?.executablePath);
  if (configuredPath && exists(configuredPath)) {
    register({
      id: 'custom',
      name: `自定义浏览器（${path.basename(configuredPath, path.extname(configuredPath))}）`,
      supported: true,
      executablePath: configuredPath
    });
  }

  for (const spec of BROWSER_CATALOG) {
    let foundPath = '';
    for (const rel of spec.relativePaths) {
      for (const root of roots) {
        const candidate = path.join(root, rel);
        if (exists(candidate)) {
          foundPath = candidate;
          break;
        }
      }
      if (foundPath) break;
    }
    if (!foundPath) {
      for (const exeName of spec.exeNames) {
        foundPath = lookupRegistry(exeName);
        if (foundPath && exists(foundPath)) break;
        foundPath = '';
      }
    }
    if (foundPath) {
      register({ id: spec.id, name: spec.name, supported: spec.supported, executablePath: foundPath });
    }
  }

  return { supported, unsupported };
}

function resolveBrowserSpec(spec, supported, exists = fs.existsSync) {
  const cleaned = stripQuotes(spec);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  const byMeta = supported.find(item =>
    item.id.toLowerCase() === lower
    || item.name.toLowerCase() === lower
    || path.basename(item.executablePath).toLowerCase() === lower
  );
  if (byMeta) return byMeta;
  if (exists(cleaned) && !fs.statSync(cleaned).isDirectory()) {
    const resolved = path.resolve(cleaned);
    return supported.find(item => item.executablePath.toLowerCase() === resolved.toLowerCase()) || {
      id: 'custom',
      name: path.basename(resolved, path.extname(resolved)),
      executablePath: resolved
    };
  }
  return null;
}

function findDefaultIndex(supported, browserConfig = {}) {
  if (!supported.length) return -1;
  const configuredPath = stripQuotes(browserConfig.executablePath);
  if (configuredPath) {
    const resolved = path.resolve(configuredPath).toLowerCase();
    const idx = supported.findIndex(item => item.executablePath.toLowerCase() === resolved);
    if (idx >= 0) return idx;
  }
  const preferred = stripQuotes(browserConfig.preferred).toLowerCase();
  if (preferred) {
    const idx = supported.findIndex(item => item.id.toLowerCase() === preferred || item.name.toLowerCase() === preferred);
    if (idx >= 0) return idx;
  }
  return 0;
}

function printDetectedBrowsers(detected, defaultIndex = 0, log = console.log) {
  if (detected.supported.length > 0) {
    log('检测到以下可用浏览器（Chromium 内核）：');
    detected.supported.forEach((item, index) => {
      const tag = index === defaultIndex ? ' [默认]' : '';
      log(`  [${index + 1}] ${item.name} (${item.executablePath})${tag}`);
    });
  } else {
    log('未自动检测到常见的 Chromium 内核浏览器。');
  }
  if (detected.unsupported.length > 0) {
    log(`已跳过暂不支持的非 Chromium 浏览器：${detected.unsupported.map(item => item.name).join('、')}`);
  }
}

async function selectBrowser(config, options = {}) {
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const log = options.log || console.log;
  const interactive = options.interactive ?? Boolean(input.isTTY);
  const detected = options.detected || detectInstalledBrowsers(config);

  if (options.cliBrowser) {
    const matched = resolveBrowserSpec(options.cliBrowser, detected.supported);
    if (!matched) {
      throw new Error(`指定的浏览器不可用或路径不存在：${options.cliBrowser}`);
    }
    return matched;
  }

  const defaultIndex = findDefaultIndex(detected.supported, config.browser);
  const noBrowserMessage = '未检测到可用的 Chromium 内核浏览器，请安装 Microsoft Edge / Google Chrome，或在 evaluation.config.json 的 browser.executablePath 中填写可执行文件路径。';

  if (!config.browser?.promptOnStart || !interactive) {
    if (defaultIndex < 0) throw new Error(noBrowserMessage);
    return detected.supported[defaultIndex];
  }

  printDetectedBrowsers(detected, defaultIndex, log);
  log('也可直接粘贴其他 Chromium 浏览器的 .exe 完整路径。');

  const rl = readline.createInterface({ input, output, crlfDelay: Infinity });
  const writePrompt = () => {
    const prompt = detected.supported.length > 0
      ? `请选择浏览器 [1-${detected.supported.length}]（回车默认 ${defaultIndex + 1}）：`
      : '请输入 Chromium 浏览器 .exe 完整路径（直接回车退出）：';
    output.write(prompt);
  };
  try {
    writePrompt();
    for await (const line of rl) {
      const raw = stripQuotes(line);
      if (!raw) {
        if (defaultIndex >= 0) return detected.supported[defaultIndex];
        throw new Error(noBrowserMessage);
      }
      if (/^\d+$/.test(raw)) {
        const idx = Number(raw) - 1;
        if (idx >= 0 && idx < detected.supported.length) return detected.supported[idx];
      }
      const resolved = resolveBrowserSpec(raw, detected.supported);
      if (resolved) return resolved;
      log('输入无效：请输入列表中的编号，或确认 .exe 文件路径存在。');
      writePrompt();
    }
    throw new Error('已取消浏览器选择。');
  } finally {
    rl.close();
  }
}

function resolveProfileDir(rootDir, config, browser) {
  if (browser.id === 'msedge' && config.edgeProfileDir) {
    return path.resolve(rootDir, config.edgeProfileDir);
  }
  const baseDir = config.browser?.profileBaseDir || '.browser-profiles';
  return path.resolve(rootDir, baseDir, browser.id || 'custom');
}

module.exports = {
  BROWSER_CATALOG,
  detectInstalledBrowsers,
  findDefaultIndex,
  printDetectedBrowsers,
  resolveProfileDir,
  selectBrowser
};
