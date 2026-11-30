import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = path.join(root, 'dist');
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

await rm(dist, { recursive: true, force: true });

await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [tsc, '-p', 'tsconfig.build.json'], {
    cwd: root,
    stdio: 'inherit',
  });
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (code === 0) resolve();
    else reject(new Error(`TypeScript build failed (code=${code ?? 'null'}, signal=${signal ?? 'null'})`));
  });
});

const declarations = ['host-contract.d.ts', 'client-globals.d.ts'];
await mkdir(path.join(dist, 'types'), { recursive: true });
for (const file of declarations) {
  await copyFile(path.join(root, 'types', file), path.join(dist, 'types', file));
}

const client = await readFile(path.join(dist, 'client.js'), 'utf8');
if (!client.includes('window.__ModuleLoader__.load(') || !client.includes('id: "dsh-lmechrevo-next"')) {
  throw new Error('Built client is not the expected DSH ModuleLoader bundle');
}
if (/^(?:import|export)\s/m.test(client)) {
  throw new Error('Built client must remain a classic script without import/export declarations');
}

const host = await import(pathToFileURL(path.join(dist, 'index.js')).href);
if (typeof host.apply !== 'function' || !Array.isArray(host.inject)) {
  throw new Error('Built host does not expose the DSH apply/inject contract');
}

console.log('Built dist and verified the Host import and Client ModuleLoader shell.');
