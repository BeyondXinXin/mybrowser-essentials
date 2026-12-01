import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { buildFilters } from './build-filters.mjs';

async function buildControlPages(outdir) {
  const [controls, styles, sprite] = await Promise.all(
    ['src/dark-controls.html', 'extension/style.css', 'extension/icons/controls.svg'].map(file => readFile(file, 'utf8'))
  );
  for (const page of ['popup', 'settings']) {
    const file = join(outdir, page + '.html');
    let html = (await readFile(file, 'utf8')).replace('<!-- dark controls -->', () => controls);
    if (page === 'popup') {
      // The toolbar can size and paint the complete panel from its initial document.
      html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>${styles}</style>`)
        .replace('<!-- toolbar icons -->', () => sprite.replace('<svg ', '<svg width="0" height="0" style="position:absolute" aria-hidden="true" '));
    }
    await writeFile(file, html);
  }
}

async function buildExtension(output, version) {
  if (!/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(version) || version.split('.').some(n => +n > 65535)) throw new Error('无效的插件版本。');
  const destination = join(output, 'MyBrowser-Essentials');
  const staging = join(output, '.build-MyBrowser-Essentials');
  const outdir = join(staging, 'next');
  const previous = join(staging, 'previous');
  // Only one build may replace the published directory at a time.
  await mkdir(staging);
  let needsRestore = false;
  try {
    const options = { outdir, bundle: true, minify: true, target: 'chrome120' };
    const { metafile } = await build({ ...options, metafile: true, entryPoints: ['src/background.js', 'src/adblock-content.js', 'src/dark.js', 'src/settings.js', 'src/popup.js', 'src/zoom.js', 'src/shortcuts.js'] });
    await build({ ...options, format: 'esm', entryPoints: ['src/dark-engine.js', 'src/newtab.js'] });
    await copyFile('node_modules/darkreader/LICENSE', join(outdir, 'LICENSE-DarkReader.txt'));
    await copyFile('vendor/darkreader/dynamic-theme-fixes.config', join(outdir, 'dynamic-theme-fixes.config'));
    await cp('extension', outdir, { recursive: true });
    await buildControlPages(outdir);
    await buildFilters(outdir, metafile);

    const entries = {};
    for (const file of (await readdir(outdir, { recursive: true })).sort()) {
      if ((await lstat(join(outdir, file))).isFile()) entries[file.replaceAll('\\', '/')] = await readFile(join(outdir, file));
    }
    await writeFile(join(staging, 'release.zip'), zipSync(entries, { mtime: new Date(1980, 0, 1) }));
    const exe = 'MyBrowser-Essentials-Setup.exe';
    await promisify(execFile)('go', ['build', '-trimpath', '-buildvcs=false', '-ldflags',
      `-s -w -X main.publicKey=${manifest.key} -X main.setupVersion=${version}`, '-o', join(staging, exe), '.'],
      { cwd: 'updater', env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' }, windowsHide: true });
    await rename(join(staging, 'release.zip'), destination + '-' + version + '.zip');
    await rename(join(staging, exe), join(output, exe));

    const existing = await lstat(destination).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (existing) {
      if (!existing.isDirectory() || await realpath(destination) !== destination) throw new Error('构建目录路径异常。');
      await rename(destination, previous);
      needsRestore = true;
    }
    try {
      await rename(outdir, destination);
    } catch (error) {
      if (needsRestore) {
        await rename(previous, destination);
        needsRestore = false;
      }
      throw error;
    }
    needsRestore = false;
    return destination;
  } finally {
    // Keep the backup if Windows also refused to restore it.
    if (!needsRestore) {
      if (await realpath(staging) !== staging) throw new Error('构建临时目录路径异常。');
      await rm(staging, { recursive: true, force: true, maxRetries: 4 });
    }
  }
}

async function findEdge() {
  for (const root of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
    if (!root) continue;
    const executable = join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    if (await access(executable).then(() => true, () => false)) return executable;
  }
  throw new Error('生成 CRX 需要 Windows 版 Microsoft Edge。');
}

async function packExtension(directory) {
  const edge = await findEdge();
  const keyDir = join(process.env.LOCALAPPDATA, 'MyBrowserEssentials', 'Signing');
  const keyFile = join(keyDir, 'extension.pem');
  await mkdir(keyDir, { recursive: true });
  const existingKey = await access(keyFile).then(() => true, (error) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });

  const output = dirname(directory);
  const staging = await mkdtemp(join(output, '.pack-'));
  const source = join(staging, 'extension');
  try {
    await cp(directory, source, { recursive: true });
    const args = [`--user-data-dir=${join(staging, 'profile')}`, `--pack-extension=${source}`];
    if (existingKey) args.push(`--pack-extension-key=${keyFile}`);
    await promisify(execFile)(edge, args, { windowsHide: true, timeout: 30000 });
    if (!existingKey) await copyFile(`${source}.pem`, keyFile, constants.COPYFILE_EXCL);
    const destination = `${directory}.crx`;
    await rename(`${source}.crx`, destination);
    console.log(destination);
  } finally {
    if (dirname(await realpath(staging)) !== output) throw new Error('打包临时目录路径异常。');
    await rm(staging, { recursive: true, force: true, maxRetries: 4 });
  }
}

const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
const { version } = manifest;
if ((JSON.parse(await readFile('package.json', 'utf8'))).version !== version) throw new Error('npm 与插件版本不一致。');
await mkdir('dist', { recursive: true });
const directory = await buildExtension(await realpath('dist'), version);
console.log(directory);
if (process.argv.includes('--crx')) await packExtension(directory);
