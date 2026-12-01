import { defaults, webUrl } from './preferences.js';
import { bindDarkControls } from './dark-controls.js';
import { bindAdblockControls } from './adblock-controls.js';
import { toolbarReport } from './toolbar-diagnostics.js';

const form = document.querySelector('form');
const fields = form.elements;
const status = form.querySelector(':scope > [role="status"]');

async function load() {
  const settings = await chrome.storage.local.get({ newtabUrl: defaults.newtabUrl, blockWheelZoom: defaults.blockWheelZoom });
  fields.newtabUrl.value = settings.newtabUrl;
  fields.blockWheelZoom.checked = settings.blockWheelZoom;
  await bindDarkControls();
  form.querySelector('fieldset').disabled = false;
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', async ({ target }) => {
  if (target !== fields.newtabUrl && target !== fields.blockWheelZoom) return;
  let value = target.value;
  if (target.name === 'newtabUrl') {
    const url = webUrl(value.trim());
    if (value.trim() && !url) {
      status.textContent = '网址未保存，请输入完整的 http 或 https 地址。';
      return;
    }
    value = url?.href ?? '';
  } else {
    value = target.checked;
  }
  status.textContent = '';
  try {
    await chrome.storage.local.set({ [target.name]: value });
  } catch {
    status.textContent = '更改未保存，请重试。';
  }
});

document.querySelector('#shortcuts').addEventListener('click', async () => {
  const scheme = /\bEdg\//.test(navigator.userAgent) ? 'edge' : 'chrome';
  const url = `${scheme}://extensions/shortcuts`;
  try {
    await chrome.tabs.create({ url });
  } catch {
    status.textContent = `请在地址栏打开 ${url}`;
  }
});

load().catch(() => { status.textContent = '无法读取设置，请刷新。'; });
bindAdblockControls();

document.querySelector('#copy-toolbar-log').addEventListener('click', async () => {
  const feedback = document.querySelector('#log-status');
  const output = document.querySelector('#log-output');
  feedback.textContent = '';
  output.hidden = true;
  try {
    output.value = await toolbarReport();
    try {
      await navigator.clipboard.writeText(output.value);
      feedback.textContent = '已复制';
    } catch {
      output.hidden = false;
      output.focus();
      output.select();
      feedback.textContent = '请复制下方日志。';
    }
  } catch { feedback.textContent = '读取日志失败，请重试。'; }
});
