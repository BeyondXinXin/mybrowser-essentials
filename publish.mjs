import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, sign } from 'node:crypto';
import { closeSync, openSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

const changes = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' });
if (changes.trim()) throw new Error('部署前请先提交工作区改动。');

const product = 'MyBrowser-Essentials';
const base = 'https://codex.beyondxin.com:62897/downloads/';
const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
const version = manifest.version;
if (!/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(version)) throw new Error('无效的版本号。');
const zip = product + '-' + version + '.zip';
const exe = product + '-Setup.exe';
const latest = product + '-latest.json';
const digest = data => createHash('sha256').update(data).digest('hex');
const archive = await readFile(join('dist', zip));
const packed = JSON.parse(strFromU8(unzipSync(archive, { filter: f => f.name === 'manifest.json' })['manifest.json']));
if (packed.version !== version || packed.key !== manifest.key) throw new Error('发行包与源码不一致，请重新构建。');
const key = await readFile(process.env.MBE_SIGNING_KEY || join(process.env.LOCALAPPDATA, 'MyBrowserEssentials', 'Signing', 'extension.pem'));
if (createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64') !== manifest.key) throw new Error('签名密钥不匹配。');
const sha256 = digest(archive);
const signature = sign('sha256', Buffer.from(product + '\n' + version + '\n' + sha256 + '\n'), key).toString('base64');
const metadata = Buffer.from(JSON.stringify({ version, sha256, signature }) + '\n');
await writeFile(join('dist', latest), metadata);
const hashes = { [zip]: sha256, [exe]: digest(await readFile(join('dist', exe))), [latest]: digest(metadata) };

// The public /downloads/ handler serves regular files directly under this directory.
// Publish immutable ZIPs first; switch the signed pointer only after both files exist.
const install = `set -eu
cd /opt/codexport/downloads
stage=$(mktemp -d .mybrowser-upload.XXXXXXXX)
trap 'rm -f -- "$stage/${zip}" "$stage/${exe}" "$stage/${latest}"; rmdir -- "$stage"' EXIT
tar -xf - -C "$stage" -- ${zip} ${exe} ${latest}
(cd "$stage" && echo '${Object.entries(hashes).map(([name, hash]) => hash + '  ' + name).join('\n')}' | sha256sum -c -)
exec 9<.
flock -w 60 9
if [ -f ${latest} ]; then
  old=$(python3 -c 'import json; print(json.load(open("${latest}"))["version"])')
  printf '%s\\n' "$old" '${version}' | sort -V -C || { echo 'Refusing to publish older version' >&2; exit 1; }
fi
if [ -e ${zip} ]; then
  cmp -s "$stage/${zip}" ${zip} || { echo 'Version already published with different content' >&2; exit 1; }
else
  chmod 644 "$stage/${zip}"
  mv -T -- "$stage/${zip}" ${zip}
fi
chmod 644 "$stage/${exe}" "$stage/${latest}"
mv -fT -- "$stage/${exe}" ${exe}
mv -fT -- "$stage/${latest}" ${latest}`;

const temp = await mkdtemp(join(tmpdir(), 'mybrowser-publish-'));
try {
  const tar = join(temp, 'release.tar');
  execFileSync('tar.exe', ['-cf', tar, '-C', 'dist', zip, exe, latest]);
  const fd = openSync(tar, 'r');
  try {
    execFileSync('ssh', ['-F', join(homedir(), '.ssh', 'codexport-deploy.conf'), '-T',
      '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10', 'codexport-server', install],
      { stdio: [fd, 'inherit', 'inherit'] });
  } finally { closeSync(fd); }
} finally {
  await rm(temp, { recursive: true, force: true });
}
for (const [file, hash] of Object.entries(hashes)) {
  const r = await fetch(base + file, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60000) });
  if (!r.ok || digest(Buffer.from(await r.arrayBuffer())) !== hash) throw new Error('线上校验失败：' + file);
}
console.log('已发布并校验 ' + version + '：' + base + exe);
