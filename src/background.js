import { siteFixes } from './site-fixes.js';
import { defaults } from './preferences.js';
import './setup-reload.js';
import './adblock.js';

const { tabs, tabGroups, runtime } = chrome;
const scheduled = new Map();
let autoUngroup;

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
  if (!autoUngroup || groupId == null || groupId < 0 || scheduled.has(groupId)) return;
  const timer = setTimeout(async () => {
    scheduled.delete(groupId);
    try {
      const members = await tabs.query({ groupId });
      if (!autoUngroup) return;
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
  if (!autoUngroup) return;
  const groups = await tabGroups.query({});
  for (const group of groups) scheduleUngroup(group.id);
}

function setAutoUngroup(enabled) {
  if (autoUngroup === enabled) return;
  autoUngroup = enabled;
  if (enabled) {
    ungroupOpenGroups().catch(console.error);
  } else {
    for (const timer of scheduled.values()) clearTimeout(timer);
    scheduled.clear();
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.autoUngroup) setAutoUngroup(changes.autoUngroup.newValue ?? defaults.autoUngroup);
});
chrome.storage.local.get({ autoUngroup: defaults.autoUngroup }).then(({ autoUngroup: enabled }) => {
  // A storage change may already have supplied a newer value during worker startup.
  if (autoUngroup === undefined) setAutoUngroup(enabled);
}).catch(console.error);

tabGroups.onCreated.addListener((group) => scheduleUngroup(group.id));
tabs.onCreated.addListener((tab) => scheduleUngroup(tab.groupId));
tabs.onUpdated.addListener((_tabId, change) => scheduleUngroup(change.groupId));
tabGroups.onRemoved.addListener(({ id }) => {
  clearTimeout(scheduled.get(id));
  scheduled.delete(id);
});

runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  if (reason === 'update' && ['0.5.3', '0.5.4', '0.5.5'].includes(previousVersion)) {
    indexedDB.deleteDatabase('mbe-toolbar-diagnostics');
  }
  return ungroupOpenGroups();
});
runtime.onStartup.addListener(ungroupOpenGroups);
