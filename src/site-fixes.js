import { matchesDomain } from './preferences.js';

const commands = new Map([
  ['INVERT', 'invert'], ['CSS', 'css'], ['IGNORE INLINE STYLE', 'ignoreInlineStyle'],
  ['IGNORE IMAGE ANALYSIS', 'ignoreImageAnalysis'], ['IGNORE CSS URL', 'ignoreCSSUrl'],
]);
let database;

function parseURLPattern(pattern) {
  const slash = pattern.indexOf('/');
  if (slash < 0) return { domain: pattern, length: pattern.length };
  // Paths and queries are literal prefixes, with '*' as the only wildcard.
  const parts = pattern.slice(slash).split('*').map(part => part.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'));
  return { domain: pattern.slice(0, slash), path: new RegExp('^' + parts.join('.*')), length: pattern.length };
}

function parseRules(text) {
  return text.trim().split(/^={5,}\s*$/m).map(block => {
    const urls = [];
    const fixes = {};
    let lines = urls;
    for (const line of block.trim().split(/\r?\n/)) {
      const key = commands.get(line.trim());
      if (key) lines = fixes[key] = [];
      else if (line.trim()) lines.push(line);
    }
    return { urls: urls.map(parseURLPattern), fixes };
  });
}

export async function siteFixes(href) {
  database ??= fetch(chrome.runtime.getURL('dynamic-theme-fixes.config'))
    .then(response => response.text()).then(parseRules).catch(error => { database = null; throw error; });
  const [common, ...sites] = await database;
  const url = new URL(href);
  const pathAndQuery = url.pathname + url.search;
  let best;
  let length = 0;
  for (const site of sites) {
    for (const pattern of site.urls) {
      if (pattern.length <= length) continue;
      if (matchesDomain(url.hostname, pattern.domain) && (!pattern.path || pattern.path.test(pathAndQuery))) {
        best = site.fixes;
        length = pattern.length;
      }
    }
  }
  const result = {};
  for (const key of commands.values()) {
    const lines = [...(common.fixes[key] ?? []), ...(best?.[key] ?? [])];
    result[key] = key === 'css' ? lines.join('\n') : lines;
  }
  return result;
}
