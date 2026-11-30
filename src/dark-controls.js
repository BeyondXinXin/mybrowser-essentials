import { defaults, normalizeDomain } from './preferences.js';

export async function bindDarkControls() {
  const panel = document.querySelector('[data-dark-controls]');
  panel.innerHTML = `
    <label class="switch-row" for="dark-switch">网页暗色
      <input class="switch" type="checkbox" role="switch" id="dark-switch">
    </label>
    <label class="secondary-label" for="list-mode">网站列表</label>
    <select id="list-mode" name="listMode">
      <option value="exclude">仅列表外的网站变暗</option>
      <option value="include">仅列表内的网站变暗</option>
    </select>
    <textarea name="darkExceptions" rows="3" aria-label="网站域名，每行一个，支持星号"
      spellcheck="false" placeholder="每行一个域名，例如 *.example.com"></textarea>
    <span role="status"></span>`;
  const toggle = panel.querySelector('#dark-switch');
  const mode = panel.querySelector('select');
  const list = panel.querySelector('textarea');
  const status = panel.querySelector('[role="status"]');
  const settings = await chrome.storage.local.get({
    darkMode: defaults.darkMode, listMode: defaults.listMode, darkExceptions: defaults.darkExceptions,
  });
  toggle.checked = settings.darkMode !== 'off';
  mode.value = settings.listMode;
  list.value = settings.darkExceptions.join('\n');
  panel.disabled = false;

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.darkMode) toggle.checked = changes.darkMode.newValue !== 'off';
    if (changes.listMode) mode.value = changes.listMode.newValue ?? defaults.listMode;
    if (changes.darkExceptions && document.activeElement !== list) {
      list.value = (changes.darkExceptions.newValue ?? []).join('\n');
    }
  });
  panel.addEventListener('input', async ({ target }) => {
    let patch;
    if (target === list) {
      const entries = list.value.trim().split(/[\s,，]+/).filter(Boolean).map(normalizeDomain);
      if (entries.includes(null)) {
        status.textContent = '列表未保存，请输入域名或通配符。';
        return;
      }
      patch = { darkExceptions: [...new Set(entries)] };
    } else if (target === mode) {
      patch = { listMode: mode.value };
    } else {
      patch = { darkMode: toggle.checked ? 'on' : 'off' };
    }
    status.textContent = '';
    try {
      await chrome.storage.local.set(patch);
    } catch {
      status.textContent = '更改未保存，请重试。';
    }
  });
}
