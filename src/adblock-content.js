// Dark Reader wraps sendMessage without returning the native response promise.
const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
let generation = 0;
let stopScan;
const sheets = new Set();
const selectors = new Set();
let genericSheet;

// Scan new subtrees in small idle slices. An attribute change only invalidates
// the element itself, even when that element is the root of a very large feed.
function observeFeatures(send) {
  const roots = new Set([document]);
  const changed = new Set();
  const seen = { classes: new Set(), ids: new Set(), hrefs: new Set() };
  let iterator;
  let idle;

  function take(set) {
    const node = set.values().next().value;
    set.delete(node);
    return node;
  }
  function schedule() {
    idle ??= requestIdleCallback(scan, { timeout: 250 });
  }
  function scan(deadline) {
    idle = undefined;
    const batch = { classes: [], ids: [], hrefs: [] };
    const end = performance.now() + Math.min(4, Math.max(1, deadline.timeRemaining()));
    function collect(key, value) {
      if (!value || seen[key].has(value)) return;
      if (seen[key].size >= 4096) seen[key].clear();
      seen[key].add(value);
      batch[key].push(value);
    }
    while (performance.now() < end) {
      let node;
      if (changed.size) {
        node = take(changed);
      } else {
        if (!iterator) {
          if (!roots.size) break;
          const root = take(roots);
          if (!root.isConnected) continue;
          iterator = document.createNodeIterator(root, NodeFilter.SHOW_ELEMENT);
        }
        if (!iterator.root.isConnected) { iterator = null; continue; }
        node = iterator.nextNode();
        if (!node) { iterator = null; continue; }
      }
      if (!node.isConnected) continue;
      collect('ids', node.id);
      if (node.hasAttribute('class')) {
        for (const name of node.classList) collect('classes', name);
      }
      collect('hrefs', node.getAttribute('href'));
    }
    if (batch.classes.length || batch.ids.length || batch.hrefs.length) send(batch);
    if (iterator || roots.size || changed.size) schedule();
  }
  const observer = new MutationObserver(records => {
    if (roots.has(document)) return;
    for (const record of records) {
      if (records.length > 2048 || changed.size + roots.size > 2048) {
        changed.clear();
        roots.clear();
        roots.add(document);
        break;
      }
      if (record.type === 'attributes') {
        changed.add(record.target);
      } else if (record.addedNodes.length > 256) {
        roots.add(record.target);
      } else {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) roots.add(node);
        }
      }
    }
    if (roots.size || changed.size) schedule();
  });
  observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['id', 'class', 'href'] });
  schedule();
  return () => {
    observer.disconnect();
    if (idle !== undefined) cancelIdleCallback(idle);
  };
}

function addSheet() {
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets.push(sheet);
  sheets.add(sheet);
  return sheet;
}

async function requestStyles(features) {
  try {
    const response = await sendMessage({ type: 'adblock-css', features });
    return response?.value;
  } catch {
    // A tab can outlive the extension context that started its scanner.
    if (!chrome.runtime?.id) stopScan?.();
    return null;
  }
}

async function matchFeatures(current, features) {
  const matches = await requestStyles(features);
  if (current !== generation || !matches) return;
  for (const selector of matches) {
    if (selectors.has(selector)) continue;
    selectors.add(selector);
    genericSheet ??= addSheet();
    try {
      genericSheet.insertRule(selector + ' { display: none !important; }');
    } catch (error) {
      if (error.name !== 'SyntaxError') throw error;
    }
  }
}

async function refresh() {
  const current = ++generation;
  stopScan?.();
  stopScan = undefined;
  if (sheets.size) {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => !sheets.has(sheet));
    sheets.clear();
  }
  selectors.clear();
  genericSheet = undefined;
  const result = await requestStyles();
  if (current !== generation || !result) return;
  if (result.styles) addSheet().replaceSync(result.styles);
  if (!result.scan) return;
  function observe() {
    if (current !== generation) return;
    stopScan = observeFeatures(features => matchFeatures(current, features));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observe, { once: true });
  else observe();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.adblock) refresh();
});
refresh();
