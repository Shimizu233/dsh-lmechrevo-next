import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  access,
  cp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const release = path.join(root, 'release');
const stage = path.join(release, '.staging');
const verifyDir = path.join(release, '.verify');
const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const assetBase = `${manifest.name}-${manifest.version}-${process.platform}-${process.arch}`;
const asset = `${assetBase}.zip`;
const zipPath = path.join(release, asset);

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} failed (code=${code ?? 'null'}, signal=${signal ?? 'null'})`));
    });
  });
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function verifyPackage(directory) {
  const required = [
    'package.json',
    'package-lock.json',
    'README.md',
    'LICENSE',
    'icon.svg',
    'cordis.patch.yml',
    'locale/zh.json',
    'locale/en.json',
    'docs/DETAIL.md',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/client.js',
    'dist/lib/gcu-controller.js',
    'dist/types/host-contract.d.ts',
    'dist/types/client-globals.d.ts',
    'node_modules/mqtt/package.json',
  ];
  for (const file of required) {
    if (!(await exists(path.join(directory, file)))) {
      throw new Error(`Release package is missing ${file}`);
    }
  }

  const forbidden = [
    'src',
    'test',
    'tools',
    'index.ts',
    'client.ts',
    'build.mjs',
    'package-release.mjs',
    'node_modules/typescript',
    'node_modules/dsh-plugin-toolkit',
    'node_modules/react',
    'node_modules/@deepseek-ai',
  ];
  for (const file of forbidden) {
    if (await exists(path.join(directory, file))) {
      throw new Error(`Release package must not contain ${file}`);
    }
  }

  const packagedManifest = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
  if (packagedManifest.name !== manifest.name || packagedManifest.version !== manifest.version) {
    throw new Error('Release manifest does not match the source package');
  }

  const host = await import(pathToFileURL(path.join(directory, 'dist', 'index.js')).href);
  if (typeof host.apply !== 'function' || host.inject?.length !== 1 || host.inject[0] !== 'webServer') {
    throw new Error('Release Host import does not expose the expected apply/inject contract');
  }

  const client = await readFile(path.join(directory, 'dist', 'client.js'), 'utf8');
  if (/^(?:import|export)\s/m.test(client)) {
    throw new Error('Release Client must remain a classic script');
  }
  let loadedId = '';
  const evaluate = new Function('window', client);
  evaluate({
    __ModuleLoader__: {
      load({ id }) {
        loadedId = id;
      },
    },
  });
  if (loadedId !== manifest.name) {
    throw new Error('Release Client ModuleLoader id does not match the package name');
  }
}

await mkdir(release, { recursive: true });
await rm(stage, { recursive: true, force: true });
await rm(verifyDir, { recursive: true, force: true });
await mkdir(stage, { recursive: true });

const files = [
  'package.json',
  'package-lock.json',
  'README.md',
  'LICENSE',
  'icon.svg',
  'cordis.patch.yml',
  'locale',
  'docs',
  'dist/index.js',
  'dist/index.js.map',
  'dist/index.d.ts',
  'dist/client.js',
  'dist/client.js.map',
  'dist/client.d.ts',
  'dist/lib',
  'dist/types',
];
for (const file of files) {
  await cp(path.join(root, file), path.join(stage, file), { recursive: true });
}

const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run this packaging step through npm run package:release');
await run(process.execPath, [
  npmCli,
  'ci',
  '--omit=dev',
  '--omit=peer',
  '--ignore-scripts',
  '--no-audit',
  '--no-fund',
], { cwd: stage });
await verifyPackage(stage);

await rm(zipPath, { force: true });
if (process.platform === 'win32') {
  await run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    'Compress-Archive -Path "$env:LMR_STAGE\\*" -DestinationPath "$env:LMR_ZIP" -Force',
  ], {
    env: { ...process.env, LMR_STAGE: stage, LMR_ZIP: zipPath },
  });
} else {
  await run('zip', ['-qr', zipPath, '.'], { cwd: stage });
}

await mkdir(verifyDir, { recursive: true });
if (process.platform === 'win32') {
  await run('tar.exe', ['-xf', zipPath, '-C', verifyDir]);
} else {
  await run('unzip', ['-q', zipPath, '-d', verifyDir]);
}
await verifyPackage(verifyDir);

const bytes = (await stat(zipPath)).size;
const sha256 = createHash('sha256').update(await readFile(zipPath)).digest('hex');
await writeFile(`${zipPath}.sha256`, `${sha256}  ${asset}\n`);
await writeFile(path.join(release, `${assetBase}.json`), `${JSON.stringify({
  name: manifest.name,
  version: manifest.version,
  platform: process.platform,
  arch: process.arch,
  asset,
  bytes,
  sha256,
  includesProductionDependencies: true,
  verifiedAfterExtraction: true,
}, null, 2)}\n`);

await rm(stage, { recursive: true, force: true });
await rm(verifyDir, { recursive: true, force: true });
console.log(`Release ready: ${asset} (${bytes} bytes)`);
console.log(`SHA-256: ${sha256}`);
