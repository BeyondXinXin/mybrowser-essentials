import { defaults, webUrl } from './preferences.js';

const form = document.querySelector('form');
const { newtabUrl, groupMode, darkMode, darkExceptions } = form.elements;
const status = document.querySelector('[role="status"]');
const shortcutButton = document.querySelector('#shortcuts');

async function load() {
  const settings = await chrome.storage.local.get(defaults);
  newtabUrl.value = settings.newtabUrl;
  groupMode.value = settings.groupMode;
  darkMode.value = settings.darkMode;
  darkExceptions.value = settings.darkExceptions.join('\n');
  form.querySelector('fieldset').disabled = false;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const destination = newtabUrl.value.trim();
  const url = destination ? webUrl(destination) : null;
  if (destination && !url) {
    status.textContent = '请输入以 http:// 或 https:// 开头的网址。';
    newtabUrl.focus();
    return;
  }

  const domains = new Set();
  for (const entry of darkExceptions.value.split(/[\s,，]+/).filter(Boolean)) {
    const domain = entry.toLowerCase().replace(/\.$/, '');
    const parsed = webUrl(`https://${domain}`);
    if (!parsed || /[/\\@?#%]/.test(domain) || parsed.port) {
      status.textContent = '站点例外请输入域名，例如 example.com。';
      darkExceptions.focus();
      return;
    }
    domains.add(parsed.hostname);
  }

  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    await chrome.storage.local.set({
      newtabUrl: url?.href ?? '',
      groupMode: groupMode.value,
      darkMode: darkMode.value,
      darkExceptions: [...domains],
    });
    status.textContent = '已保存';
  } catch {
    status.textContent = '保存失败，请重试。';
  } finally {
    if (button) button.disabled = false;
  }
});

form.addEventListener('input', () => { status.textContent = ''; });

shortcutButton.addEventListener('click', async () => {
  const isEdge = /\bEdg\//.test(navigator.userAgent);
  const shortcutPage = `${isEdge ? 'edge' : 'chrome'}://extensions/shortcuts`;
  try {
    await chrome.tabs.create({ url: shortcutPage });
  } catch {
    status.textContent = `请在地址栏打开 ${shortcutPage}`;
  }
});

load().catch(() => { status.textContent = '无法读取设置，请刷新。'; });
