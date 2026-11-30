// Edge can leave its built-in Save shortcut unassigned to the extension.
// Keep the first slot's page default only while it has no browser binding.
const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
const isMac = navigator.platform.startsWith('Mac');
let useDefault = false;

async function refresh() {
  try {
    useDefault = await sendMessage('use-default-save-shortcut');
  } catch {
    useDefault = false;
  }
}

window.addEventListener('keydown', event => {
  const saveModifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (useDefault && saveModifier && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();
