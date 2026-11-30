import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, cp, mkdir, mkdtemp, readFile, realpath, rename, rm } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';

async function buildExtension(outdir) {
  await mkdir(outdir, { recursive: true });
  const options = { outdir, bundle: true, minify: true, target: 'chrome120' };
  await Promise.all([
    cp('extension', outdir, { recursive: true }),
    copyFile('node_modules/darkreader/LICENSE', join(outdir, 'LICENSE-DarkReader.txt')),
    build({ ...options, entryPoints: ['src/background.js', 'src/dark.js', 'src/settings.js'] }),
    build({ ...options, format: 'esm', entryPoints: ['src/dark-engine.js', 'src/newtab.js'] }),
  ]);
}

async function findEdge() {
  for (const root of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
    if (!root) continue;
    const executable = join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    if (await access(executable).then(() => true, () => false)) return executable;
  }
  throw new Error('生成 CRX 需要 Windows 版 Microsoft Edge。');
}

async function packExtension() {
  const edge = await findEdge();
  const { version } = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
  const keyDir = join(process.env.LOCALAPPDATA, 'MyBrowserEssentials', 'Signing');
  const keyFile = join(keyDir, 'extension.pem');
  await mkdir(keyDir, { recursive: true });
  const existingKey = await access(keyFile).then(() => true, (error) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });

  await mkdir('dist', { recursive: true });
  const output = await realpath('dist');
  const staging = await mkdtemp(join(output, '.pack-'));
  const source = join(staging, 'extension');
  try {
    await buildExtension(source);
    const args = [`--user-data-dir=${join(staging, 'profile')}`, `--pack-extension=${source}`];
    if (existingKey) args.push(`--pack-extension-key=${keyFile}`);
    await promisify(execFile)(edge, args, { windowsHide: true, timeout: 30000 });
    if (!existingKey) await copyFile(`${source}.pem`, keyFile, constants.COPYFILE_EXCL);
    const destination = join(output, `MyBrowser-Essentials-${version}.crx`);
    await rename(`${source}.crx`, destination);
    console.log(destination);
  } finally {
    if (dirname(await realpath(staging)) !== output) throw new Error('打包临时目录路径异常。');
    await rm(staging, { recursive: true, force: true, maxRetries: 4 });
  }
}

if (process.argv.includes('--crx')) await packExtension();
else await buildExtension(resolve('dist/unpacked'));
