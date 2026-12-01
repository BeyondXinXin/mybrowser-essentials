import { siteFixes } from './site-fixes.js';
import './setup-reload.js';
import './adblock.js';

const { tabs, tabGroups, runtime } = chrome;
const scheduled = new Map();

// Edge can decline a native popup while another toolbar surface is closing.
// Handle the click here so it can still reach the panel in that case.
const opening = new Set();
chrome.action.onClicked.addListener(async tab => {
  const tabId = tab.id;
  if (tabId == null || opening.has(tabId)) return;
  opening.add(tabId);
  async function sourceStillActive() {
    const [active] = await tabs.query({ active: true, lastFocusedWindow: true });
    return active?.id === tabId;
  }
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) {
        await new Promise(resolve => setTimeout(resolve, 200));
        if (!await sourceStillActive()) return;
      }
      try {
        await chrome.action.setPopup({ tabId, popup: 'popup.html' });
        await chrome.action.openPopup({ windowId: tab.windowId });
        return;
      } catch {
        // Edge may still be dismissing its previous toolbar surface.
      }
    }
    if (await sourceStillActive()) {
      await tabs.create({ windowId: tab.windowId, url: runtime.getURL('popup.html?sourceTab=' + tabId) });
    }
  } catch (error) {
    console.debug('Could not open extension panel:', error);
  } finally {
    await chrome.action.setPopup({ tabId, popup: '' }).catch(() => {});
    opening.delete(tabId);
  }
});
// Before Chromium 127, programmatic popups required a policy installation.
if (Number(navigator.userAgent.match(/Chrom(?:e|ium)\/(\d+)/)?.[1]) < 127) {
  chrome.action.setPopup({ popup: 'popup.html' });
}

runtime.onConnect.addListener(port => {
  if (port.name !== 'open-settings' || port.sender?.url?.split('?')[0] !== runtime.getURL('popup.html')) return;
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
