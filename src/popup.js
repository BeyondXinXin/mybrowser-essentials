import { bindDarkControls } from './dark-controls.js';
import { webUrl } from './preferences.js';
import { errorText, observeToolbarPopup } from './toolbar-diagnostics.js';

const mark = observeToolbarPopup();
const status = document.querySelector('.popup > [role="status"]');
document.querySelector('#open-settings').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  mark('settings.click');
  // Let the worker open settings once Edge has disposed of this popup.
  chrome.runtime.connect({ name: 'open-settings' });
  event.preventDefault();
  window.close();
});

async function currentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  mark('site.tab', { tab: tab?.id, window: tab?.windowId, hasUrl: Boolean(tab?.url) });
  if (tab?.url) return webUrl(tab.url)?.hostname ?? '';
  if (tab?.id == null) return '';
  // The content script can still identify the site if the tab has no URL yet.
  return chrome.tabs.sendMessage(tab.id, 'current-site', { frameId: 0 });
}
// The native popup can appear before the worker, the active tab or storage replies.
requestAnimationFrame(() => {
  const site = currentSite().catch(error => { mark('site.error', { error: errorText(error) }); return ''; });
  bindDarkControls(site).then(() => mark('ready'), error => {
    mark('init.error', { error: errorText(error) });
    status.textContent = '无法读取设置。';
  });
});
