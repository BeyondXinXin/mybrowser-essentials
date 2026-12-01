import { bindDarkControls } from './dark-controls.js';
import { webUrl } from './preferences.js';

const status = document.querySelector('.popup > [role="status"]');
document.querySelector('#open-settings').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  // Let the worker open settings once Edge has disposed of this popup.
  chrome.runtime.connect({ name: 'open-settings' });
  event.preventDefault();
  window.close();
});

async function currentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url) return webUrl(tab.url)?.hostname ?? '';
  if (tab?.id == null) return '';
  // The content script can still identify the site if the tab has no URL yet.
  return chrome.tabs.sendMessage(tab.id, 'current-site', { frameId: 0 });
}
// The native popup can appear before the worker, the active tab or storage replies.
requestAnimationFrame(() => {
  const site = currentSite().catch(() => '');
  bindDarkControls(site).catch(() => {
    status.textContent = '无法读取设置。';
  });
});
