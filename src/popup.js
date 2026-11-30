import { bindDarkControls } from './dark-controls.js';

const status = document.querySelector('[role="status"]');
bindDarkControls().catch(() => { status.textContent = '无法读取设置。'; });
document.querySelector('#open-settings').addEventListener('click', async () => {
  try {
    await chrome.runtime.openOptionsPage();
    window.close();
  } catch {
    status.textContent = '无法打开设置。';
  }
});
