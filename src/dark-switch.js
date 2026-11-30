export async function bindDarkSwitch() {
  const control = document.querySelector('#dark-switch');
  const status = document.querySelector('[role="status"]');
  const update = mode => { control.checked = mode !== 'off'; };
  const { darkMode } = await chrome.storage.local.get({ darkMode: 'on' });
  update(darkMode);
  control.disabled = false;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.darkMode) update(changes.darkMode.newValue);
  });
  control.addEventListener('change', async () => {
    const enabled = control.checked;
    try {
      await chrome.storage.local.set({ darkMode: enabled ? 'on' : 'off' });
      status.textContent = '';
    } catch {
      control.checked = !enabled;
      status.textContent = '切换失败，请重试。';
    }
  });
}
