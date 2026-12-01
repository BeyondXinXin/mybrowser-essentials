import { bindDarkControls } from './dark-controls.js';
import { webUrl } from './preferences.js';

const status = document.querySelector('[role="status"]');
document.querySelector('#open-settings').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  // Let the worker open settings once Edge has disposed of this popup.
  chrome.runtime.connect({ name: 'open-settings' });
  event.preventDefault();
  window.close();
});

async function currentSite() {
  const sourceTab = new URLSearchParams(location.search).get('sourceTab');
  const tab = sourceTab === null
    ? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
    : await chrome.tabs.get(Number(sourceTab));
  if (tab?.url) return webUrl(tab.url)?.hostname ?? '';
  if (tab?.id == null) return '';
  // Programmatically opened popups may not have received an activeTab grant.
  return chrome.tabs.sendMessage(tab.id, 'current-site', { frameId: 0 }).catch(() => '');
}
bindDarkControls(currentSite().catch(() => '')).catch(() => { status.textContent = '无法读取设置。'; });
