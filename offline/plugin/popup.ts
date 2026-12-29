interface Connection {
  ok: boolean;
  term?: string;
  courseCount?: number;
  needsAccess?: boolean;
  duplicate?: boolean;
  error?: string;
}

const statusEl = document.querySelector<HTMLElement>('#status')!;
const summary = document.querySelector<HTMLElement>('#summary')!;
const warning = document.querySelector<HTMLElement>('#warning')!;
const access = document.querySelector<HTMLElement>('#access')!;
const details = document.querySelector<HTMLAnchorElement>('#details')!;
const refresh = document.querySelector<HTMLButtonElement>('#refresh')!;
const openApp = document.querySelector<HTMLButtonElement>('#open')!;
const scheme = /\bEdg\//.test(navigator.userAgent) ? 'edge' : 'chrome';
details.href = scheme + '://extensions/?id=' + chrome.runtime.id;

function display(result: Connection) {
  access.hidden = !result.needsAccess;
  if (result.needsAccess) {
    statusEl.dataset.state = 'access';
    statusEl.textContent = '需要文件访问权限';
    summary.textContent = '';
  } else if (result.duplicate) {
    statusEl.dataset.state = 'duplicate';
    statusEl.textContent = '打开了多个选课助手页面';
    summary.textContent = '请只保留要同步的那个页面，然后重新检测。';
  } else if (result.ok) {
    statusEl.dataset.state = 'ready';
    statusEl.textContent = '已连接';
    const count = result.courseCount == null ? '' : ' · ' + result.courseCount + ' 门课';
    summary.textContent = (result.term || '当前存档') + count;
  } else {
    statusEl.dataset.state = 'error';
    statusEl.textContent = '未连接';
    summary.textContent = result.error || '请打开选课助手，并在同步期间保持页面开启。';
  }
}

async function connect(type: 'PING' | 'OPEN_APP') {
  refresh.disabled = openApp.disabled = true;
  warning.textContent = '';
  access.hidden = true;
  statusEl.dataset.state = 'pending';
  statusEl.textContent = type === 'PING' ? '正在检查连接…' : '正在打开选课助手…';
  summary.textContent = '';
  try {
    const result: Connection | undefined = await chrome.runtime.sendMessage({ type });
    if (!result) throw new Error('Missing extension response');
    display(result);
    if (type === 'OPEN_APP' && result.ok && !result.needsAccess && !result.duplicate) window.close();
  } catch {
    display({ ok: false, error: '插件没有响应，请重新检测或重新加载扩展。' });
  } finally {
    refresh.disabled = openApp.disabled = false;
  }
}

refresh.addEventListener('click', () => connect('PING'));
openApp.addEventListener('click', () => connect('OPEN_APP'));
details.addEventListener('click', async event => {
  event.preventDefault();
  try {
    await chrome.tabs.create({ url: details.href });
  } catch {
    warning.textContent = '请从浏览器的“管理扩展”页面进入本插件的详情。';
  }
});
document.querySelector('#options')!.addEventListener('click', async () => {
  try {
    await chrome.runtime.openOptionsPage();
  } catch {
    warning.textContent = '未能打开插件设置，请重新加载扩展。';
  }
});
void connect('PING');
