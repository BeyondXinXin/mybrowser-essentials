import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, cp, mkdir, mkdtemp, readFile, realpath, rename, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';

async function buildExtension(output, version) {
  if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error('扩展版本号无效。');
  const base = join(output, `MyBrowser-Essentials-${version}`);
  for (let attempt = 1; ; attempt++) {
    const outdir = attempt === 1 ? base : `${base}-${attempt}`;
    try {
      await mkdir(outdir);
    } catch (error) {
      if (error.code === 'EEXIST') continue;
      throw error;
    }
    try {
      const options = { outdir, bundle: true, minify: true, target: 'chrome120' };
      await build({ ...options, entryPoints: ['src/background.js', 'src/dark.js', 'src/settings.js', 'src/popup.js', 'src/zoom.js', 'src/save-shortcut.js'] });
      await build({ ...options, format: 'esm', entryPoints: ['src/dark-engine.js', 'src/newtab.js'] });
      await copyFile('node_modules/darkreader/LICENSE', join(outdir, 'LICENSE-DarkReader.txt'));
      await copyFile('vendor/darkreader/dynamic-theme-fixes.config', join(outdir, 'dynamic-theme-fixes.config'));
      await cp('extension', outdir, { recursive: true });
      return outdir;
    } catch (error) {
      if (dirname(await realpath(outdir)) !== output) throw new Error('构建目录路径异常。');
      await rm(outdir, { recursive: true, force: true, maxRetries: 4 });
      throw error;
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

const { version } = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
await mkdir('dist', { recursive: true });
const directory = await buildExtension(await realpath('dist'), version);
console.log(directory);
if (process.argv.includes('--crx')) await packExtension(directory);
