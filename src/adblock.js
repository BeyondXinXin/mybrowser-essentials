import { FiltersEngine, Request } from '@ghostery/adblocker';
import { filterLists } from './adblock-lists.js';

const ids = filterLists.map(list => list.id);
const defaults = { enabled: true, lists: ids };
const dnr = chrome.declarativeNetRequest;
let state;
let operations = Promise.resolve();
let engine;

async function applyRules(settings) {
  const active = await dnr.getEnabledRulesets();
  const wanted = settings.enabled ? settings.lists : [];
  const enableRulesetIds = wanted.filter(id => !active.includes(id));
  const disableRulesetIds = ids.filter(id => active.includes(id) && !wanted.includes(id));
  if (enableRulesetIds.length || disableRulesetIds.length) {
    await dnr.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  }
}

async function configure(change) {
  const { adblock: previous } = await chrome.storage.local.get({ adblock: defaults });
  let next = previous;
  if (change) {
    if (typeof change.checked !== 'boolean') throw new Error('无效的开关状态。');
    if (change.id === 'enabled') {
      next = { enabled: change.checked, lists: previous.lists.length ? previous.lists : ids };
    } else {
      if (!ids.includes(change.id)) throw new Error('未知的过滤列表。');
      const lists = ids.filter(id => id === change.id ? change.checked : previous.lists.includes(id));
      next = { enabled: lists.length > 0, lists };
    }
  }
  await applyRules(next);
  if (change) {
    try {
      await chrome.storage.local.set({ adblock: next });
    } catch (error) {
      await applyRules(previous);
      throw error;
    }
  }
  state = next;
  if (!state.enabled || engine?.key !== state.lists.join(',')) engine = null;
  return state;
}

function schedule(change) {
  const result = operations.then(() => configure(change));
  operations = result.catch(console.error);
  return result;
}

async function loadIndex(id) {
  const response = await fetch(chrome.runtime.getURL(`rules/${id}.bin`));
  if (!response.ok) throw new Error('无法读取过滤列表。');
  const data = new Uint8Array(await response.arrayBuffer());
  return data.length ? FiltersEngine.deserialize(data) : null;
}

async function cosmetics(url, features) {
  await operations;
  if (!state) await schedule();
  if (!state.enabled || !state.lists.length) return null;
  if (!engine) {
    const pending = state.lists.length === ids.length ? loadIndex('combined') : Promise.all(state.lists.map(loadIndex)).then(loaded => {
      const indexes = loaded.filter(Boolean);
      return indexes.length > 1 ? FiltersEngine.merge(indexes, { useBinaryMerge: true }) : indexes[0];
    });
    engine = { key: state.lists.join(','), pending };
    pending.catch(() => { if (engine?.pending === pending) engine = null; });
  }
  const index = await engine.pending;
  if (!index) return null;
  const { hostname, domain } = Request.fromRawDetails({ url });
  const { matches, allowGenericHides } = index.matchCosmeticFilters({
    url, hostname, domain, classes: features?.classes, ids: features?.ids, hrefs: features?.hrefs,
    getRulesFromHostname: !features, getRulesFromDOM: Boolean(features),
    getInjectionRules: false, getExtendedRules: false,
  });
  const filters = matches.filter(match => match.filter && !match.exception).map(match => match.filter);
  if (features) return filters.map(filter => filter.getSelector());
  const { styles } = index.injectCosmeticFilters(filters, {
    url, allowGenericHides, getBaseRules: true, injectScriptlets: false, injectExtended: false,
  });
  return { styles, scan: allowGenericHides };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  let result;
  if (message?.type === 'adblock-config' && sender.url?.startsWith(chrome.runtime.getURL(''))) {
    result = schedule(message.change);
  } else if (message?.type === 'adblock-css' && sender.tab && /^https?:\/\//.test(sender.url)) {
    result = cosmetics(sender.url, message.features);
  } else return;
  result.then(value => reply({ value }), error => reply({ error: error.message }));
  return true;
});

// Chromium resets static ruleset choices on extension update. Reconcile
// persisted preferences on worker startup, including install and update.
schedule();
