// Temporary local trace for the intermittent Edge toolbar failure.
const limit = 200;
let database;

function openLog() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('mbe-toolbar-diagnostics', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('events', { autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { database = null; throw error; });
  return database;
}

export function errorText(error) {
  return String(error?.message ?? error).replace(/\b(?:https?|file|chrome(?:-extension)?|edge):\/\/[^\s"']+/gi, '[URL]').slice(0, 500);
}

export function record(event, details = {}) {
  const row = { time: new Date().toISOString(), event, ...details };
  console.debug('[扳手]', row);
  // Never wait for disk on the click path. A single transaction both appends
  // and trims, including when two extension contexts write concurrently.
  openLog().then(db => {
    const store = db.transaction('events', 'readwrite').objectStore('events');
    const write = store.add(row);
    write.onsuccess = () => {
      if (write.result > limit) store.delete(IDBKeyRange.upperBound(write.result - limit));
    };
  }).catch(console.debug);
}

export async function toolbarState(tabId, windowId) {
  const [tabs, popup, enabled, contexts, source] = await Promise.all([
    chrome.tabs.query({ active: true, lastFocusedWindow: true }),
    chrome.action.getPopup({ tabId }),
    chrome.action.isEnabled(tabId),
    chrome.runtime.getContexts({ contextTypes: ['POPUP'] }),
    chrome.windows.get(windowId),
  ]);
  return {
    activeTab: tabs[0]?.id, activeWindow: tabs[0]?.windowId,
    sourceFocused: source.focused, sourceWindowState: source.state,
    configuredPopup: popup ? new URL(popup).pathname : '', enabled, popupCount: contexts.length,
  };
}

export function observeToolbarPopup() {
  let port;
  const panel = crypto.randomUUID().slice(0, 8);
  try {
    port = chrome.runtime.connect({ name: 'toolbar-lifetime:' + panel });
    port.onDisconnect.addListener(() => { port = null; });
  } catch (error) { record('panel.connect.error', { panel, error: errorText(error) }); }
  function mark(event, details = {}) {
    details = { ...details, elapsedMs: Math.round(performance.now()) };
    try {
      if (port) { port.postMessage({ event, details }); return; }
    } catch { port = null; }
    record('panel.' + event, { panel, ...details });
  }
  const appearance = () => ({ visibility: document.visibilityState, focused: document.hasFocus() });
  mark('script', appearance());
  window.addEventListener('load', () => mark('load', appearance()), { once: true });
  window.addEventListener('focus', () => mark('focus', appearance()));
  window.addEventListener('blur', () => mark('blur', appearance()));
  window.addEventListener('pagehide', () => mark('pagehide'));
  document.addEventListener('visibilitychange', () => mark('visibility', appearance()));
  requestAnimationFrame(() => mark('firstFrame', { ...appearance(), width: innerWidth, height: innerHeight }));
  window.addEventListener('error', event => mark('error', { error: errorText(event.error ?? event.message) }));
  window.addEventListener('unhandledrejection', event => mark('rejection', { error: errorText(event.reason) }));
  return mark;
}

export async function toolbarReport() {
  const db = await openLog();
  const rows = await new Promise((resolve, reject) => {
    const read = db.transaction('events').objectStore('events').getAll();
    read.onsuccess = () => resolve(read.result);
    read.onerror = () => reject(read.error);
  });
  const browser = navigator.userAgent.match(/(?:Edg|Chrome)\/[\d.]+/g)?.join(' ') ?? 'unknown';
  const lines = [
    'MyBrowser Essentials ' + chrome.runtime.getManifest().version + ' | ' + browser,
    '导出时间 ' + new Date().toISOString() + ' | 最近 ' + rows.length + ' 条记录',
    ...rows.map(row => JSON.stringify(row)),
  ];
  // A click that Edge never delivers has no trace. Include the action state
  // for recent tabs at export time, without storing tab titles or addresses.
  try {
    const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
    const recent = tabs.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0)).slice(0, 4);
    for (const tab of recent) {
      lines.push('导出时 ' + JSON.stringify({ tab: tab.id, window: tab.windowId, ...await toolbarState(tab.id, tab.windowId) }));
    }
  } catch (error) { lines.push('导出时状态查询失败 ' + errorText(error)); }
  return lines.join('\n');
}
