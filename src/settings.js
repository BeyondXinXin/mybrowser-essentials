import { defaults, normalizeDomain, webUrl } from './preferences.js';
import { bindDarkSwitch } from './dark-switch.js';

const form = document.querySelector('form');
const fields = form.elements;
const status = document.querySelector('[role="status"]');

async function load() {
  const settings = await chrome.storage.local.get(defaults);
  fields.newtabUrl.value = settings.newtabUrl;
  fields.listMode.value = settings.listMode;
  fields.darkExceptions.value = settings.darkExceptions.join('\n');
  fields.blockWheelZoom.checked = settings.blockWheelZoom;
  await bindDarkSwitch();
  form.querySelector('fieldset').disabled = false;
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', async ({ target }) => {
  if (!target.name) return;
  let value = target.value;
  if (target.name === 'newtabUrl') {
    const url = webUrl(value.trim());
    if (value.trim() && !url) {
      status.textContent = '网址未保存，请输入完整的 http 或 https 地址。';
      return;
    }
    value = url?.href ?? '';
  } else if (target.name === 'darkExceptions') {
    const entries = value.trim().split(/[\s,，]+/).filter(Boolean).map(normalizeDomain);
    if (entries.includes(null)) {
      status.textContent = '列表未保存，请输入域名或通配符。';
      return;
    }
    value = [...new Set(entries)];
  } else if (target.type === 'checkbox') {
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
