import { filterLists } from './adblock-lists.js';

export async function bindAdblockControls() {
  const panel = document.querySelector('[data-adblock-controls]');
  const choices = panel.hasAttribute('data-lists') ? `
    <fieldset class="filter-lists" aria-label="过滤列表">
      ${filterLists.map(({ id, name, label }) =>
        `<label><input type="checkbox" value="${id}">${label || name}</label>`).join('')}
    </fieldset>` : '';
  panel.innerHTML = `
    <label class="switch-row">广告拦截
      <input class="switch" type="checkbox" role="switch" value="enabled">
    </label>${choices}
    <span role="status"></span>`;
  const status = panel.querySelector('[role="status"]');
  const lists = panel.querySelector('.filter-lists');
  let state;
  function render(next) {
    state = next;
    for (const input of panel.querySelectorAll('input')) {
      input.checked = input.value === 'enabled' ? state.enabled : state.lists.includes(input.value);
    }
    if (lists) lists.disabled = !state.enabled && state.lists.length > 0;
  }
  async function configure(change) {
    const response = await chrome.runtime.sendMessage({ type: 'adblock-config', change });
    if (!response?.value) throw new Error(response?.error);
    render(response.value);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.adblock?.newValue) render(changes.adblock.newValue);
  });
  panel.addEventListener('change', async ({ target }) => {
    panel.disabled = true;
    status.textContent = '';
    try {
      await configure({ id: target.value, checked: target.checked });
    } catch {
      render(state);
      status.textContent = '广告拦截设置未保存，请重试。';
    } finally {
      panel.disabled = false;
    }
  });
  try {
    await configure();
    panel.disabled = false;
  } catch {
    status.textContent = '无法读取广告拦截设置，请重新打开。';
  }
}
