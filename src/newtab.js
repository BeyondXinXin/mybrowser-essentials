import { defaults, webUrl } from './preferences.js';

const searchForm = document.querySelector('form');
const feedback = document.querySelector('[role="status"]');

searchForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = searchForm.elements.query.value.trim();
  if (!text) return;

  try {
    await chrome.search.query({ text, disposition: 'CURRENT_TAB' });
  } catch {
    feedback.textContent = '搜索失败，请使用地址栏。';
  }
});

try {
  const { newtabUrl } = await chrome.storage.local.get({ newtabUrl: defaults.newtabUrl });
  const destination = webUrl(newtabUrl);
  if (destination) location.replace(destination.href);
  else searchForm.hidden = false;
} catch {
  searchForm.hidden = false;
}
