import { listKey, matchesDomain, readDarkSettings } from './preferences.js';
import { releaseNativeTheme, themeAttributes, useNativeTheme } from './native-theme.js';

const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
let engine;
let fixes;
let revision = 0;
let timer;

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message === 'current-site') reply(location.hostname);
});

const themeObserver = new MutationObserver(records => {
  const changed = records.some(record => {
    if (record.attributeName !== 'class') return record.oldValue !== record.target.getAttribute(record.attributeName);
    const before = (record.oldValue || '').split(/\s+/);
    return ['dark', 'light', 'theme-dark', 'theme-light', 'dark-theme', 'light-theme']
      .some(name => before.includes(name) !== record.target.classList.contains(name));
  });
  if (changed) refresh();
});

async function applyTheme(current) {
  const settings = await readDarkSettings();
  if (current !== revision || !document.body) return;
  const ancestors = location.ancestorOrigins;
  const top = ancestors?.length && ancestors[ancestors.length - 1];
  const host = top && top !== 'null' ? new URL(top).hostname : location.hostname;
  const listed = settings[listKey(settings.listMode)].some(pattern => matchesDomain(host, pattern));
  const enabled = settings.darkMode !== 'off' && (settings.listMode === 'include' ? listed : !listed);

  // Inspect the page's own colors, including after a site theme or stylesheet changes.
  if (engine?.isEnabled()) engine.disable();
  releaseNativeTheme();
  try {
    if (!enabled || useNativeTheme()) return;
  } finally {
    themeObserver.takeRecords();
  }
  fixes ??= sendMessage('site-fixes').catch(() => null);
  if (!engine) {
    engine = await import(chrome.runtime.getURL('dark-engine.js'));
    engine.setFetchMethod(url => fetch(url));
  }
  const rules = await fixes;
  if (current === revision) engine.enable({ styleSystemControls: false }, rules);
}

function refresh() {
  const current = ++revision;
  clearTimeout(timer);
  timer = setTimeout(() => applyTheme(current).catch(error => console.debug('Could not apply dark mode:', error)), 0);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ['darkMode', 'listMode', 'includedSites', 'excludedSites', 'darkExceptions'].some(key => key in changes)) refresh();
});
function start() {
  const options = { attributes: true, attributeOldValue: true, attributeFilter: ['class', ...themeAttributes] };
  themeObserver.observe(document.documentElement, options);
  if (document.body) themeObserver.observe(document.body, options);
  const authoredStyle = 'style:not(.darkreader), link[rel~="stylesheet"]:not(.darkreader)';
  document.addEventListener('load', event => { if (event.target.matches?.(authoredStyle)) refresh(); }, true);
  if (document.head) new MutationObserver(records => {
    if (records.some(record => record.target.matches?.(authoredStyle) ||
      [...record.addedNodes, ...record.removedNodes].some(node => node.matches?.(authoredStyle)))) refresh();
  }).observe(document.head, { childList: true, subtree: true });
  // A single-page app can mount its first visible content after DOMContentLoaded.
  if (document.body && !document.body.innerText.trim()) {
    const firstContent = new MutationObserver(() => {
      if (!document.body.innerText.trim() && !document.body.querySelector('img, svg, canvas, video, iframe')) return;
      firstContent.disconnect();
      refresh();
    });
    firstContent.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh);
  refresh();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
