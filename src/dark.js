import { readDarkSettings, siteThemePolicy } from './preferences.js';
import { releaseNativeTheme, themeAttributes, useNativeTheme } from './native-theme.js';

const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
let engine;
let fixes;
let revision = 0;
let timer;
let settings = readDarkSettings();
let starting = true;
let loadingSheet;
const paintHint = 'mybrowser-essentials:dark-first-paint';

// A reload can paint before extension storage replies. Use the last verified
// color for this tab and origin until the current rules arrive.
try {
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload' && sessionStorage.getItem(paintHint) === '1') {
    setLoadingTheme(true);
  }
} catch { /* Storage may be unavailable in sandboxed frames. */ }

function setLoadingTheme(show) {
  if (show && !loadingSheet) {
    loadingSheet = new CSSStyleSheet();
    loadingSheet.replaceSync(':root, body, body :not(iframe):not(svg *) { background-color: #181a1b !important; color: #e8e6e3 !important; } :root { color-scheme: dark !important; }');
    document.adoptedStyleSheets.push(loadingSheet);
  } else if (!show && loadingSheet) {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== loadingSheet);
    loadingSheet = null;
  }
}

function pagePolicy(state) {
  const ancestors = location.ancestorOrigins;
  const top = ancestors?.length && ancestors[ancestors.length - 1];
  return siteThemePolicy(top && top !== 'null' ? new URL(top).hostname : location.hostname, state);
}

function prepareFirstPaint() {
  const pending = settings;
  pending.then(state => {
    if (starting && pending === settings) setLoadingTheme(pagePolicy(state) !== 'keep');
  }).catch(error => {
    if (starting && pending === settings) setLoadingTheme(false);
    console.debug(error);
  });
}
prepareFirstPaint();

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
  const state = await settings;
  if (current !== revision || !document.body) return;
  starting = false;
  const policy = pagePolicy(state);
  try {
    if (policy === 'keep') sessionStorage.removeItem(paintHint);
    else sessionStorage.setItem(paintHint, '1');
  } catch { /* The live settings still apply without a paint hint. */ }

  // Sample the page's own colors. Restore the loading colors in the same
  // task if the dynamic engine still needs to load.
  setLoadingTheme(false);
  try {
    if (policy !== 'invert' && engine?.isEnabled()) engine.disable();
    releaseNativeTheme();
    if (policy === 'keep' || (policy === 'auto' && useNativeTheme())) return;
    if (engine?.isEnabled()) return;
  } finally {
    themeObserver.takeRecords();
  }
  setLoadingTheme(true);
  let rules;
  try {
    fixes ??= sendMessage('site-fixes').catch(() => null);
    if (!engine) {
      engine = await import(chrome.runtime.getURL('dark-engine.js'));
      engine.setFetchMethod(url => fetch(url));
    }
    rules = await fixes;
  } finally {
    if (current === revision) setLoadingTheme(false);
  }
  if (current === revision) engine.enable({ styleSystemControls: false }, rules);
}

function refresh() {
  const current = ++revision;
  clearTimeout(timer);
  timer = setTimeout(() => applyTheme(current).catch(error => console.debug('Could not apply dark mode:', error)), 0);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !['darkMode', 'listMode', 'includedSites', 'excludedSites', 'darkExceptions'].some(key => key in changes)) return;
  settings = readDarkSettings();
  if (starting) prepareFirstPaint();
  refresh();
});
function start() {
  const options = { attributes: true, attributeOldValue: true, attributeFilter: ['class', ...themeAttributes] };
  themeObserver.observe(document.documentElement, options);
  if (document.body) themeObserver.observe(document.body, options);
  const authoredStyle = 'style:not(.darkreader), link[rel~="stylesheet"]:not(.darkreader)';
  const baidu = ['www.baidu.com', 'baidu.com', 'm.baidu.com'].includes(location.hostname);
  function contentChanged() {
    // Baidu search streams styles alongside the answer. The dynamic engine
    // already handles those edits. Re-probing would remove its live sheets.
    // Read the path here because Baidu can navigate to results in place.
    if (baidu && /^\/s\/?$/.test(location.pathname) && (engine?.isEnabled() || loadingSheet)) return;
    // Dark Reader already processes the dialog's styles. Keep it active while
    // the page underneath is covered.
    if (engine?.isEnabled()) {
      const dialogs = document.querySelectorAll(':modal, [aria-modal="true"], [role="dialog"]');
      if ([...dialogs].some(dialog => dialog.getClientRects().length)) return;
    }
    refresh();
  }
  document.addEventListener('load', event => { if (event.target.matches?.(authoredStyle)) contentChanged(); }, true);
  if (document.head) new MutationObserver(records => {
    if (records.some(record => record.target.matches?.(authoredStyle) ||
      [...record.addedNodes, ...record.removedNodes].some(node => node.matches?.(authoredStyle)))) contentChanged();
  }).observe(document.head, { childList: true, subtree: true });
  // A single-page app can mount its first visible content after DOMContentLoaded.
  if (document.body && !document.body.innerText.trim()) {
    const firstContent = new MutationObserver(() => {
      if (!document.body.innerText.trim() && !document.body.querySelector('img, svg, canvas, video, iframe')) return;
      firstContent.disconnect();
      contentChanged();
    });
    firstContent.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh);
  refresh();
}
if (document.body) start();
else {
  const bodyObserver = new MutationObserver(() => {
    if (!document.body) return;
    bodyObserver.disconnect();
    start();
  });
  bodyObserver.observe(document, { childList: true, subtree: true });
}
