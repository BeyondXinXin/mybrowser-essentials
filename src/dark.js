import { defaults, isDarkException } from './preferences.js';

const scheme = matchMedia('(prefers-color-scheme: dark)');
let engine;
let revision = 0;

async function applyTheme() {
  const current = ++revision;
  const { darkMode, darkExceptions } = await chrome.storage.local.get({
    darkMode: defaults.darkMode,
    darkExceptions: defaults.darkExceptions,
  });
  if (current !== revision) return;

  const enabled = (darkMode === 'on' || (darkMode === 'system' && scheme.matches))
    && !isDarkException(location.hostname, darkExceptions);
  if (!enabled) {
    if (engine?.isEnabled()) engine.disable();
    return;
  }

  if (!engine) {
    // The build emits a local, lazy-loaded bundle, so disabled pages skip the engine.
    engine = await import(chrome.runtime.getURL('dark-engine.js'));
    engine.setFetchMethod((url) => fetch(url));
  }
  if (current === revision && !engine.isEnabled()) engine.enable({});
}

function refresh() {
  applyTheme().catch((error) => console.debug('Could not apply dark mode:', error));
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.darkMode || changes.darkExceptions)) refresh();
});
scheme.addEventListener('change', refresh);
refresh();
