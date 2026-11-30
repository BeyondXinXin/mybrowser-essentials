import { defaults, matchesDomain } from './preferences.js';

let engine;
let fixes;
let revision = 0;

async function applyTheme() {
  const current = ++revision;
  const { darkMode, darkExceptions, listMode } = await chrome.storage.local.get({
    darkMode: defaults.darkMode,
    darkExceptions: defaults.darkExceptions,
    listMode: defaults.listMode,
  });
  if (current !== revision) return;

  const ancestors = location.ancestorOrigins;
  const topOrigin = ancestors?.length && ancestors[ancestors.length - 1];
  const host = topOrigin && topOrigin !== 'null' ? new URL(topOrigin).hostname : location.hostname;
  const listed = darkExceptions.some(pattern => matchesDomain(host, pattern));
  const root = document.documentElement;
  const nativeDark = root?.matches('.dark, [data-theme="dark" i], [data-color-mode="dark" i]') ||
    (!engine?.isEnabled() && root && getComputedStyle(root).colorScheme === 'dark');
  const enabled = darkMode !== 'off' && !nativeDark && (listMode === 'include' ? listed : !listed);
  if (!enabled) {
    if (engine?.isEnabled()) engine.disable();
    return;
  }

  // The Dark Reader API wraps runtime.sendMessage when it is imported.
  fixes ??= chrome.runtime.sendMessage('site-fixes').catch(() => null);
  if (!engine) {
    // The build emits a local, lazy-loaded bundle, so disabled pages skip the engine.
    engine = await import(chrome.runtime.getURL('dark-engine.js'));
    engine.setFetchMethod((url) => fetch(url));
  }
  const rules = await fixes;
  if (current === revision && !engine.isEnabled()) engine.enable({ styleSystemControls: false }, rules);
}

function refresh() {
  applyTheme().catch((error) => console.debug('Could not apply dark mode:', error));
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.darkMode || changes.darkExceptions || changes.listMode)) refresh();
});
function watchSiteTheme() {
  new MutationObserver(refresh).observe(document.documentElement, {
    attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-mode'],
  });
  refresh();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchSiteTheme, { once: true });
else watchSiteTheme();
refresh();
