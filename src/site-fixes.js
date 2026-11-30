import { matchesDomain } from './preferences.js';

const commands = new Map([
  ['INVERT', 'invert'], ['CSS', 'css'], ['IGNORE INLINE STYLE', 'ignoreInlineStyle'],
  ['IGNORE IMAGE ANALYSIS', 'ignoreImageAnalysis'], ['IGNORE CSS URL', 'ignoreCSSUrl'],
]);
let database;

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
    return { urls, fixes };
  });
}

export async function siteFixes(href) {
  database ??= fetch(chrome.runtime.getURL('dynamic-theme-fixes.config'))
    .then(response => response.text()).then(parseRules).catch(error => { database = null; throw error; });
  const [common, ...sites] = await database;
  const url = new URL(href);
  let best;
  let length = 0;
  for (const site of sites) {
    for (const pattern of site.urls) {
      if (pattern.length <= length) continue;
      const [domain, ...path] = pattern.split('/');
      if (matchesDomain(url.hostname, domain) && url.pathname.startsWith('/' + path.join('/'))) {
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
