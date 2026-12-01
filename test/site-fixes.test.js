import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';
import { siteFixes } from '../src/site-fixes.js';

before(() => {
  globalThis.chrome = { runtime: { getURL: file => new URL('../vendor/darkreader/' + file, import.meta.url) } };
  globalThis.fetch = async url => new Response(await readFile(url));
});

test('GoToMeeting applies its image fix only under /join/', async () => {
  const fixes = await siteFixes('https://global.gotomeeting.com/join/12345?source=email');
  assert.ok(fixes.ignoreImageAnalysis.includes('body'));
  for (const path of ['/', '/join-other/12345', '/?next=/join/12345']) {
    const other = await siteFixes('https://global.gotomeeting.com' + path);
    assert.ok(!other.ignoreImageAnalysis.includes('body'), path);
  }
});

test('EndNote applies its canvas fix to the viewer with a DOI query', async () => {
  const fixes = await siteFixes('https://click.endnote.com/viewer?doi=10.1234%2Fpaper&lang=en');
  assert.ok(fixes.invert.includes('canvas'));
  for (const path of ['/viewer', '/viewer?document=123', '/viewer#?doi=123', '/other?doi=123']) {
    const other = await siteFixes('https://click.endnote.com' + path);
    assert.ok(!other.invert.includes('canvas'), path);
  }
});
