import { listKey, matchesDomain, normalizeDomain, readDarkSettings } from './preferences.js';

export async function bindDarkControls(host = null) {
  const panel = document.querySelector('[data-dark-controls]');
  panel.innerHTML = `
    <div class="dark-header">
      ${host === null ? '<strong>网页暗色</strong>' : '<button class="site-button" type="button"><b aria-hidden="true"></b><span></span></button>'}
      <label class="switch-row dark-toggle"><span></span>
        <input class="switch" type="checkbox" role="switch" id="dark-switch" aria-label="网页暗色">
      </label>
    </div>
    <div class="list-modes" role="radiogroup" aria-label="网站列表">
      <label><input type="radio" name="site-mode" value="include">仅列表内变暗</label>
      <label><input type="radio" name="site-mode" value="exclude">列表内不变暗</label>
    </div>
    <textarea rows="3" aria-label="网站域名，每行一个，支持星号"
      spellcheck="false" placeholder="每行一个域名，例如 *.example.com"></textarea>
    <span role="status"></span>`;
  const toggle = panel.querySelector('#dark-switch');
  const list = panel.querySelector('textarea');
  const radios = [...panel.querySelectorAll('[type="radio"]')];
  const site = panel.querySelector('.site-button');
  const status = panel.querySelector('[role="status"]');
  // Freeze the old single list into its original mode before the first mode switch.
  const state = await navigator.locks.request('mbe-site-lists', async () => {
    const settings = await readDarkSettings();
    const stored = await chrome.storage.local.get(['includedSites', 'excludedSites']);
    if (!stored.includedSites || !stored.excludedSites) {
      await chrome.storage.local.set({ includedSites: settings.includedSites, excludedSites: settings.excludedSites });
    }
    return settings;
  });
  if (site) {
    site.querySelector('span').textContent = host || '当前页不可添加';
    site.disabled = !host;
  }
  function render(updateText) {
    const entries = state[listKey(state.listMode)];
    toggle.checked = state.darkMode !== 'off';
    panel.querySelector('.dark-toggle span').textContent = toggle.checked ? '开启' : '关闭';
    for (const radio of radios) radio.checked = radio.value === state.listMode;
    if (updateText) list.value = entries.join('\n');
    if (site && host) {
      const added = entries.includes(host);
      const action = added ? '移出当前列表' : '加入当前列表';
      site.querySelector('b').textContent = added ? '−' : '+';
      site.setAttribute('aria-pressed', String(added));
      site.setAttribute('aria-label', `${action}：${host}`);
      const inherited = entries.find(rule => rule !== host && matchesDomain(host, rule));
      site.title = inherited ? `${host} · ${action}（已匹配 ${inherited}）` : `${host} · ${action}`;
    }
  }
  render(true);
  panel.disabled = false;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of Object.keys(state)) {
      if (changes[key]?.newValue !== undefined) state[key] = changes[key].newValue;
    }
    render(Boolean(changes.listMode) || (changes[listKey(state.listMode)] && document.activeElement !== list));
  });
  async function save(patch) {
    try {
      status.textContent = '';
      await chrome.storage.local.set(patch);
    } catch {
      status.textContent = '更改未保存，请重试。';
    }
  }
  toggle.addEventListener('change', () => save({ darkMode: toggle.checked ? 'on' : 'off' }));
  for (const radio of radios) {
    radio.addEventListener('change', () => {
      state.listMode = radio.value;
      render(true);
      save({ listMode: radio.value });
    });
  }
  list.addEventListener('input', () => {
    const entries = list.value.trim().split(/[\s,，]+/).filter(Boolean).map(normalizeDomain);
    if (entries.includes(null)) {
      status.textContent = '列表未保存，请输入域名或通配符。';
      return;
    }
    save({ [listKey(state.listMode)]: [...new Set(entries)] });
  });
  site?.addEventListener('click', async () => {
    const key = listKey(state.listMode);
    try {
      await navigator.locks.request('mbe-site-lists', async () => {
        const stored = await chrome.storage.local.get({ [key]: [] });
        const entries = stored[key];
        await save({ [key]: entries.includes(host) ? entries.filter(rule => rule !== host) : [...entries, host] });
      });
    } catch {
      status.textContent = '网站列表未更新，请重试。';
    }
  });
}
