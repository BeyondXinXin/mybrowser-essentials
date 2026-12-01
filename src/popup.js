import { bindDarkControls } from './dark-controls.js';
import { webUrl } from './preferences.js';
import { bindAdblockControls } from './adblock-controls.js';

const status = document.querySelector('[role="status"]');
async function currentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url) return webUrl(tab.url)?.hostname ?? '';
  if (tab?.id == null) return '';
  // Programmatically opened popups may not have received an activeTab grant.
  return chrome.tabs.sendMessage(tab.id, 'current-site', { frameId: 0 }).catch(() => '');
}
currentSite().then(host => bindDarkControls(host || '')).catch(() => { status.textContent = '无法读取设置。'; });
bindAdblockControls();
document.querySelector('#open-settings').addEventListener('click', async () => {
  try {
    await chrome.runtime.openOptionsPage();
    window.close();
  } catch {
    status.textContent = '无法打开设置。';
  }
});
