import { siteFixes } from './site-fixes.js';
import './setup-reload.js';
import './adblock.js';
import { errorText, record } from './toolbar-diagnostics.js';

const { tabs, tabGroups, runtime } = chrome;
const scheduled = new Map();

const worker = crypto.randomUUID().slice(0, 8);
record('worker.start', { worker });

runtime.onConnect.addListener(port => {
  if (port.sender?.url?.split('?')[0] !== runtime.getURL('popup.html')) return;
  if (port.name.startsWith('toolbar-lifetime:')) {
    const context = { worker, panel: port.name.slice('toolbar-lifetime:'.length) };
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
