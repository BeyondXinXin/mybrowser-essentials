export const defaults = {
  newtabUrl: 'https://navigation.beyondxin.com/',
  darkMode: 'on',
  darkExceptions: [],
  listMode: 'exclude',
  blockWheelZoom: true,
  autoUngroup: true,
};

export function listKey(mode) {
  return mode === 'include' ? 'includedSites' : 'excludedSites';
}

export async function readDarkSettings() {
  const state = await chrome.storage.local.get({
    darkMode: defaults.darkMode, listMode: defaults.listMode, darkExceptions: [],
    includedSites: null, excludedSites: null,
  });
  return {
    darkMode: state.darkMode, listMode: state.listMode,
    includedSites: state.includedSites ?? (state.listMode === 'include' ? state.darkExceptions : []),
    excludedSites: state.excludedSites ?? (state.listMode === 'exclude' ? state.darkExceptions : []),
  };
}

export function webUrl(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      return url;
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeDomain(value) {
  const input = value.trim().replace(/\.$/, '');
  if (!input || /[/\\@?#%\s]/.test(input)) return null;
  if (input.includes('*')) {
    return input.split('.').every(part => /^[a-z0-9*_-]+$/i.test(part)) ? input.toLowerCase() : null;
  }
  const parsed = webUrl(`https://${input}`);
  if (!parsed || (input.includes(':') && !/^\[[\da-f:]+\]$/i.test(input))) return null;
  const domain = parsed.hostname;
  return domain.startsWith('[') || domain.split('.').every(part => /^[a-z0-9*_-]+$/i.test(part)) ? domain : null;
}

export function matchesDomain(host, pattern) {
  const hostname = host.toLowerCase().replace(/\.$/, '');
  if (!pattern.includes('*')) return hostname === pattern || hostname.endsWith(`.${pattern}`);
  if (pattern.startsWith('*.') && hostname === pattern.slice(2)) return true;
  const parts = pattern.split('*');
  const first = parts.shift();
  const last = parts.pop();
  if (!hostname.startsWith(first) || !hostname.endsWith(last)) return false;
  let offset = first.length;
  for (const part of parts) {
    const index = hostname.indexOf(part, offset);
    if (index < 0) return false;
    offset = index + part.length;
  }
  return offset <= hostname.length - last.length;
}

export function siteThemePolicy(host, settings) {
  if (settings.darkMode === 'off') return 'keep';
  const hostname = host.toLowerCase().replace(/\.$/, '');
  function bestMatch(patterns) {
    let score = -1;
    for (const pattern of patterns) {
      if (pattern === hostname) return Infinity;
      if (matchesDomain(hostname, pattern)) score = Math.max(score, pattern.replace(/\*/g, '').length);
    }
    return score;
  }
  const invert = bestMatch(settings.includedSites);
  const keep = bestMatch(settings.excludedSites);
  if (invert < 0 && keep < 0) return 'auto';
  return invert > keep ? 'invert' : 'keep';
}
