function preventZoom(event) {
  if (event.ctrlKey && event.cancelable) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function apply(enabled) {
  if (enabled) window.addEventListener('wheel', preventZoom, { capture: true, passive: false });
  else window.removeEventListener('wheel', preventZoom, true);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.blockWheelZoom) apply(changes.blockWheelZoom.newValue ?? true);
});
chrome.storage.local.get({ blockWheelZoom: true }).then(({ blockWheelZoom }) => apply(blockWheelZoom));
