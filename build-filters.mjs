import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Filter, FilterConverter, isSafeRule } from '@adguard/dnr-converter';
import { RE2 } from '@adguard/re2-wasm';
import { FiltersEngine, NetworkFilter, parseFilters } from '@ghostery/adblocker';
import { filterLists } from './src/adblock-lists.js';

// Use the converter's Node CLI validator without its filesystem-based CLI,
// which interprets Windows drive letters as extension resource paths.
const validatorURL = new URL('re2-regexp/re2-validator.js', import.meta.resolve('@adguard/dnr-converter'));
const { re2Validator } = await import(validatorURL);
re2Validator.setValidator(pattern => {
  new RE2(pattern, 'u', 1979);
  return true;
});

// Both ||hostname^ and requestDomains match subdomains. Only combine rules
// with identical actions, priorities and remaining conditions.
function compactDomains(rules) {
  const result = [];
  const groups = new Map();
  for (const rule of rules.filter(isSafeRule)) {
    const { urlFilter, ...condition } = rule.condition;
    const match = /^\|\|(([a-z0-9-]+\.)+[a-z0-9-]+)\^$/.exec(urlFilter);
    if (!match || condition.requestDomains) {
      result.push(rule);
      continue;
    }
    const key = JSON.stringify([rule.action, rule.priority, condition]);
    let domains = groups.get(key);
    if (!domains || domains.length === 1000) {
      domains = [];
      groups.set(key, domains);
      result.push({ ...rule, condition: { ...condition, requestDomains: domains } });
    }
    domains.push(match[1]);
  }
  return result;
}

function cosmeticIndex(source) {
  const { cosmeticFilters, networkFilters } = parseFilters(source);
  const selectors = cosmeticFilters.filter(rule => !rule.isExtended() && !rule.isScriptInject() && !rule.hasCustomStyle());
  const exceptions = networkFilters.filter(rule => rule.isGenericHide() || rule.isSpecificHide());
  // ABP document allowlisting also exempts the document from element hiding.
  for (const line of source.split('\n')) {
    if (line.startsWith('@@') && /\$(?:[^$]*,)?(?:doc|document)(?:,|$)/.test(line)) {
      const exception = NetworkFilter.parse(line + ',elemhide');
      if (exception) exceptions.push(exception);
    }
  }
  if (!selectors.length && !exceptions.length) return null;
  return new FiltersEngine({ cosmeticFilters: selectors, networkFilters: exceptions });
}

export async function buildFilters(outdir, metafile) {
  const output = join(outdir, 'rules');
  await mkdir(output);
  let total = 0;
  const indexes = [];
  for (const [index, { id }] of filterLists.entries()) {
    const source = (await readFile(`vendor/easylist/${id}.txt`, 'utf8')).replaceAll('\r\n', '\n');
    const [{ ruleset, errors }] = await new FilterConverter().convert([new Filter(index + 1, source)]);
    const rules = compactDomains(ruleset.getDeclarativeRules());
    if (!rules.length) throw new Error(`${id} 没有可用的网络规则。`);
    total += rules.length;
    await writeFile(join(output, id + '.json'), JSON.stringify(rules));
    const cosmetics = cosmeticIndex(source);
    if (cosmetics) indexes.push(cosmetics);
    await writeFile(join(output, id + '.bin'), cosmetics?.serialize() ?? new Uint8Array());
    console.log(`${id}: ${rules.length} 条网络规则，${errors.length} 条网络过滤器未能转换。`);
  }
  // The default selection needs one deserialization when the worker wakes.
  const combined = indexes.length > 1 ? FiltersEngine.merge(indexes) : indexes[0];
  await writeFile(join(output, 'combined.bin'), combined?.serialize() ?? new Uint8Array());
  // Stay within Chromium's guaranteed static quota even with other blockers installed.
  if (total > 30000) throw new Error(`静态规则超出保留配额（${total}/30000）。`);
  await copyFile('vendor/easylist/NOTICE.txt', join(output, 'NOTICE.txt'));
  const packages = new Set(Object.keys(metafile.inputs)
    .map(path => path.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]).filter(Boolean));
  const notices = [];
  for (const path of [...packages].sort()) {
    notices.push(path.slice('node_modules/'.length) + '\n' + await readFile(join(path, 'LICENSE'), 'utf8'));
  }
  await writeFile(join(outdir, 'LICENSE-AdBlock.txt'), notices.join('\n\n'));
}
