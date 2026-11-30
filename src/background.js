import { defaults } from './preferences.js';

const { tabs, tabGroups, storage, runtime } = chrome;
const latestActivation = new Map();

chrome.action.onClicked.addListener(() => runtime.openOptionsPage());

// The browser consumes shortcuts assigned to these commands.
chrome.commands.onCommand.addListener(() => {});

tabGroups.onCreated.addListener(async ({ id }) => {
  try {
    const { groupMode } = await storage.local.get({ groupMode: defaults.groupMode });
    if (groupMode !== 'ungroup') return;

    const members = await tabs.query({ groupId: id });
    if (members.length) await tabs.ungroup(members.map((tab) => tab.id));
  } catch (error) {
    console.debug('Could not ungroup tabs:', error);
  }
});

tabs.onActivated.addListener(async ({ windowId }) => {
  const activation = Symbol();
  latestActivation.set(windowId, activation);

  try {
    const { groupMode } = await storage.local.get({ groupMode: defaults.groupMode });
    if (groupMode !== 'collapse') return;

    const groups = await tabGroups.query({ windowId, collapsed: false });
    const [activeTab] = await tabs.query({ windowId, active: true });
    if (!activeTab || latestActivation.get(windowId) !== activation) return;

    await Promise.allSettled(groups
      .filter((group) => group.id !== activeTab.groupId)
      .map((group) => tabGroups.update(group.id, { collapsed: true })));
  } catch (error) {
    console.debug('Could not collapse groups:', error);
  } finally {
    if (latestActivation.get(windowId) === activation) latestActivation.delete(windowId);
  }
});
