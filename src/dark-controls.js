import { listKey, matchesDomain, normalizeDomain, readDarkSettings } from './preferences.js';

export async function bindDarkControls(host = null) {
  const panel = document.querySelector('[data-dark-controls]');
  panel.innerHTML = `
    <div class="dark-header">
      ${host === null ? '<strong>网页暗色</strong>' : '<button class="site-button" type="button"><b aria-hidden="true"></b><span></span></button>'}
      <label class="power-button">
        <input type="checkbox" role="switch" id="dark-switch" aria-label="网页暗色">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M12 3v9M6.35 6.35a8 8 0 1 0 11.3 0"/>
        </svg>
      </label>
    </div>
    <div class="list-modes" role="radiogroup" aria-label="编辑网站列表">
      <label><input type="radio" name="site-mode" value="include">反色列表</label>
      <label><input type="radio" name="site-mode" value="exclude">不反色列表</label>
    </div>
    <textarea rows="3" aria-label="网站域名，每行一个，支持星号" spellcheck="false"></textarea>
    <span role="status"></span>`;
  const toggle = panel.querySelector('#dark-switch');
  const list = panel.querySelector('textarea');
  const radios = [...panel.querySelectorAll('[type="radio"]')];
  const site = panel.querySelector('.site-button');
  const status = panel.querySelector('[role="status"]');
  // Migrate the legacy single list before the user switches editor tabs.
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
    const otherKey = key === 'includedSites' ? 'excludedSites' : 'includedSites';
    try {
      await navigator.locks.request('mbe-site-lists', async () => {
        const stored = await chrome.storage.local.get({ [key]: [], [otherKey]: [] });
        const entries = stored[key];
        if (entries.includes(host)) {
          await save({ [key]: entries.filter(rule => rule !== host) });
          return;
        }
        const patch = { [key]: [...entries, host] };
        if (stored[otherKey].includes(host)) patch[otherKey] = stored[otherKey].filter(rule => rule !== host);
        await save(patch);
      });
    } catch {
      status.textContent = '网站列表未更新，请重试。';
    }
  });
}
