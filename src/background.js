import { siteFixes } from './site-fixes.js';
import './setup-reload.js';
import './adblock.js';
import { errorText, record, toolbarState } from './toolbar-diagnostics.js';

const { tabs, tabGroups, runtime } = chrome;
const scheduled = new Map();

const worker = crypto.randomUUID().slice(0, 8);
let clickNumber = 0;
record('worker.start', { worker });
const opening = new Map();
chrome.action.onClicked.addListener(async tab => {
  const tabId = tab.id;
  const click = worker + '-' + ++clickNumber;
  const mark = (event, details) => record(event, { click, ...details });
  mark('click', { tab: tabId, window: tab.windowId, active: tab.active, status: tab.status });
  if (tabId == null || opening.has(tabId)) {
    mark('click.skipped', { reason: tabId == null ? 'missing tab' : 'already opening', pending: opening.get(tabId) });
    return;
  }
  opening.set(tabId, click);
  const snapshot = phase => toolbarState(tabId, tab.windowId).then(
    state => mark('state', { phase, ...state }), error => mark('state.error', { phase, error: errorText(error) }));
  snapshot('click');
  const slow = setTimeout(() => snapshot('pending-1500ms'), 1500);
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (attempt > 1) {
        await new Promise(resolve => setTimeout(resolve, 200));
        const [active] = await tabs.query({ active: true, lastFocusedWindow: true });
        if (active?.id !== tabId) {
          mark('retry.cancelled', { activeTab: active?.id, activeWindow: active?.windowId });
          return;
        }
      }
      let operation = 'setPopup';
      try {
        mark('setPopup.begin', { attempt });
        await chrome.action.setPopup({ tabId, popup: 'popup.html?click=' + click + '&attempt=' + attempt });
        operation = 'openPopup';
        mark('openPopup.begin', { attempt });
        await chrome.action.openPopup({ windowId: tab.windowId });
        mark('openPopup.resolved', { attempt });
        snapshot('resolved');
        return;
      } catch (error) {
        mark(operation + '.rejected', { attempt, error: errorText(error) });
        snapshot('rejected-' + attempt);
      }
    }
    mark('attempts.exhausted');
  } catch (error) {
    mark('click.error', { error: errorText(error) });
  } finally {
    mark('reset.begin');
    try {
      await chrome.action.setPopup({ tabId, popup: '' });
      mark('reset.done');
    } catch (error) { mark('reset.error', { error: errorText(error) }); }
    clearTimeout(slow);
    opening.delete(tabId);
  }
});
// Before Chromium 127, programmatic popups required a policy installation.
if (Number(navigator.userAgent.match(/Chrom(?:e|ium)\/(\d+)/)?.[1]) < 127) {
  chrome.action.setPopup({ popup: 'popup.html' });
}

runtime.onConnect.addListener(port => {
  if (port.sender?.url?.split('?')[0] !== runtime.getURL('popup.html')) return;
  if (port.name === 'toolbar-lifetime') {
    const params = new URL(port.sender.url).searchParams;
    const context = { worker, click: params.get('click'), attempt: params.get('attempt'), document: port.sender.documentId };
    record('panel.connected', context);
    port.onMessage.addListener(message => record('panel.' + message.event, { ...context, ...message.details }));
    port.onDisconnect.addListener(() => {
      const error = runtime.lastError;
      record('panel.disconnected', { ...context, error: error && errorText(error) });
    });
    return;
  }
  if (port.name !== 'open-settings') return;
  port.onDisconnect.addListener(() => {
    runtime.openOptionsPage().catch(() => tabs.create({ url: runtime.getURL('settings.html') }));
  });
});

let toggleQueue = Promise.resolve();
function toggleDark() {
  const update = toggleQueue.then(async () => {
    const { darkMode } = await chrome.storage.local.get({ darkMode: 'on' });
    await chrome.storage.local.set({ darkMode: darkMode === 'off' ? 'on' : 'off' });
  });
  toggleQueue = update.catch(console.error);
  return update;
}
chrome.commands.onCommand.addListener(command => {
  if (command === 'toggle-dark') toggleDark();
});

runtime.onMessage.addListener((message, sender, reply) => {
  if (message === 'unassigned-shortcuts') {
    chrome.commands.getAll().then(commands => {
      reply(commands.filter(command => !command.shortcut).map(command => command.name));
    }, () => reply([]));
    return true;
  }
  if (message === 'toggle-dark' && sender.tab) {
    toggleDark().then(() => reply(true), () => reply(false));
    return true;
  }
  if (message !== 'site-fixes' || !sender.url || !sender.tab) return;
  siteFixes(sender.url).then(reply, () => reply(null));
  return true;
});

function scheduleUngroup(groupId, delay = 0) {
  if (groupId == null || groupId < 0 || scheduled.has(groupId)) return;
  const timer = setTimeout(async () => {
    scheduled.delete(groupId);
    try {
      const members = await tabs.query({ groupId });
      if (members.length) {
        await tabs.ungroup(members.map((tab) => tab.id));
      } else if (delay === 0) {
        // A new group can be announced before its first tab is attached.
        scheduleUngroup(groupId, 100);
      }
    } catch {
      // The tab strip can temporarily reject edits during a drag.
      scheduleUngroup(groupId, Math.min(2000, Math.max(100, delay * 2)));
    }
  }, delay);
  scheduled.set(groupId, timer);
}

async function ungroupOpenGroups() {
  const groups = await tabGroups.query({});
  for (const group of groups) scheduleUngroup(group.id);
}

tabGroups.onCreated.addListener((group) => scheduleUngroup(group.id));
tabs.onCreated.addListener((tab) => scheduleUngroup(tab.groupId));
tabs.onUpdated.addListener((_tabId, change) => scheduleUngroup(change.groupId));
tabGroups.onRemoved.addListener(({ id }) => {
  clearTimeout(scheduled.get(id));
  scheduled.delete(id);
});

runtime.onInstalled.addListener(ungroupOpenGroups);
runtime.onStartup.addListener(ungroupOpenGroups);
ungroupOpenGroups();
