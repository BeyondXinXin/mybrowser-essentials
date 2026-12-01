import { defaults, webUrl } from './preferences.js';
import { bindDarkControls } from './dark-controls.js';
import { bindAdblockControls } from './adblock-controls.js';

const form = document.querySelector('form');
const fields = form.elements;
const status = form.querySelector(':scope > [role="status"]');

async function load() {
  const settings = await chrome.storage.local.get({
    newtabUrl: defaults.newtabUrl, blockWheelZoom: defaults.blockWheelZoom, autoUngroup: defaults.autoUngroup,
  });
  fields.newtabUrl.value = settings.newtabUrl;
  fields.blockWheelZoom.checked = settings.blockWheelZoom;
  fields.autoUngroup.checked = settings.autoUngroup;
  await bindDarkControls();
  form.querySelector('fieldset').disabled = false;
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', async ({ target }) => {
  if (![fields.newtabUrl, fields.blockWheelZoom, fields.autoUngroup].includes(target)) return;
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
    target.disabled = true;
  }
  status.textContent = '';
  try {
    await chrome.storage.local.set({ [target.name]: value });
  } catch {
    if (target.type === 'checkbox') target.checked = !value;
    status.textContent = '更改未保存，请重试。';
  } finally {
    if (target.type === 'checkbox') target.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.autoUngroup) fields.autoUngroup.checked = changes.autoUngroup.newValue ?? defaults.autoUngroup;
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
