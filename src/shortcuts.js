// Handle a default on the page only when Edge has left its command unassigned.
const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
const isMac = navigator.platform.startsWith('Mac');
let unassigned = [];

async function refresh() {
  try {
    unassigned = await sendMessage('unassigned-shortcuts') ?? [];
  } catch {
    unassigned = [];
  }
}

window.addEventListener('keydown', event => {
  if (!event.isTrusted || event.shiftKey) return;
  const key = event.key.toLowerCase();
  const saveModifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const save = key === 's' && saveModifier && !event.altKey && unassigned.includes('trap-1');
  const toggle = (key === 'w' || (isMac && event.code === 'KeyW')) && event.altKey &&
    !event.ctrlKey && !event.metaKey && unassigned.includes('toggle-dark');
  if (!save && !toggle) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (toggle && !event.repeat) sendMessage('toggle-dark').catch(() => {});
}, true);

window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();
