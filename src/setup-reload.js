// The installer's temporary loopback tab is the only caller. The private
// package file binds its random URL and port to this particular installation.
const workerInstance = crypto.randomUUID();
let requests = Promise.resolve();

chrome.runtime.onMessageExternal.addListener((action, sender, reply) => {
  if (!['reload', 'close'].includes(action) || sender.frameId !== 0 || sender.tab?.id == null ||
      !/^http:\/\/127\.0\.0\.1:\d+\/mybrowser-essentials\/reload\/[a-f0-9]{32}$/.test(sender.url)) return;

  requests = requests.then(async () => {
    const response = await fetch(chrome.runtime.getURL('setup-reload.json'), { cache: 'no-store' });
    const request = response.ok && await response.json();
    if (request?.url !== sender.url || !(request.expires > Date.now())) { reply(null); return; }
    const { setupReload } = await chrome.storage.local.get('setupReload');
    const sameRequest = setupReload?.url === sender.url;
    if (sameRequest && setupReload.instance !== workerInstance) {
      reply({ loaded: chrome.runtime.getManifest().version });
      if (action === 'close') await chrome.tabs.remove(sender.tab.id);
      return;
    }
    if (action !== 'reload' || sameRequest) { reply(null); return; }
    await chrome.storage.local.set({ setupReload: { url: sender.url, instance: workerInstance } });
    reply(null);
    chrome.runtime.reload();
  }).catch(() => reply(null));
  return true;
});
