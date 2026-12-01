import { writeFile } from 'node:fs/promises';
import { filterLists } from './src/adblock-lists.js';

// Fetch and validate the whole set before replacing any local snapshot.
const snapshots = await Promise.all(filterLists.map(async ({ id, name, url }) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const source = (await response.text()).replaceAll('\r\n', '\n');
  if (!source.startsWith('[Adblock Plus ') || !source.split('\n').includes('! Title: ' + name) ||
      !/^! Version: \d+$/m.test(source) || !/^\|\|/m.test(source)) {
    throw new Error(`${name} 规则文件无效。`);
  }
  return { id, source };
}));
for (const { id, source } of snapshots) {
  await writeFile(new URL(`./vendor/easylist/${id}.txt`, import.meta.url), source);
}
