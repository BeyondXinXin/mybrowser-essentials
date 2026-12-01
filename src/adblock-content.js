import { DOMMonitor } from '@ghostery/adblocker-content';

let generation = 0;
let monitor;
const sheets = new Set();

async function requestStyles(current, features) {
  const response = await chrome.runtime.sendMessage({ type: 'adblock-css', features });
  if (current !== generation || response?.value == null) return false;
  if (response.value) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(response.value);
    document.adoptedStyleSheets.push(sheet);
    sheets.add(sheet);
  }
  return true;
}

async function refresh() {
  const current = ++generation;
  monitor?.stop();
  if (sheets.size) {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => !sheets.has(sheet));
    sheets.clear();
  }
  if (!await requestStyles(current)) return;
  function observe() {
    if (current !== generation || !document.documentElement) return;
    monitor = new DOMMonitor(update => {
      if (current === generation && update.type === 'features') {
        requestStyles(current, update).catch(console.debug);
      }
    });
    monitor.start(window);
    monitor.queryAll(window);
  }
  if (document.documentElement) observe();
  else document.addEventListener('DOMContentLoaded', observe, { once: true });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.adblock) refresh().catch(console.debug);
});
refresh().catch(console.debug);
