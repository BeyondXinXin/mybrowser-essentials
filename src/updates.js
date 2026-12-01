const alarm = 'check-extension-update';
const host = 'com.beyondxinxin.mybrowser_essentials';
let pending;

async function update() {
  const current = chrome.runtime.getManifest().version;
  const result = await chrome.runtime.sendNativeMessage(host, { action: 'update' });
  if (!result?.ok) throw new Error(result?.error || '更新器没有返回结果。');
  const versionNumber = v => v.split('.').reduce((n, part) => n * 65536 + Number(part), 0);
  if (versionNumber(result.version) <= versionNumber(current)) return;
  // Another Edge profile may already have updated the shared installation.
  // Reload once per release, even if a development copy uses the same ID.
  const transition = current + '>' + result.version;
  const { lastUpdateReload } = await chrome.storage.local.get('lastUpdateReload');
  if (lastUpdateReload === transition) return;
  await chrome.storage.local.set({ lastUpdateReload: transition });
  chrome.runtime.reload();
}

function check() {
  pending ??= update().catch(error => console.debug('扩展更新检查：', error.message))
    .finally(() => { pending = null; });
  return pending;
}

async function schedule() {
  if (!await chrome.alarms.get(alarm)) await chrome.alarms.create(alarm, { periodInMinutes: 360 });
}

chrome.runtime.onStartup.addListener(() => { schedule(); check(); });
chrome.runtime.onInstalled.addListener(() => { schedule(); check(); });
chrome.alarms.onAlarm.addListener(event => { if (event.name === alarm) check(); });
