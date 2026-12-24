import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

interface CompatibilityManifest {
  engines: { dsh: string };
}

interface HostCompatibilityChecker {
  (manifest: CompatibilityManifest, hostVersion: string): 'compatible' | 'incompatible' | 'unknown';
}

const toolkitDoctor = pathToFileURL(
  path.join(process.cwd(), 'node_modules', 'dsh-plugin-toolkit', 'lib', 'doctor.mjs'),
).href;
const { checkHostCompatibility } = await import(toolkitDoctor) as {
  checkHostCompatibility: HostCompatibilityChecker;
};
const manifest = JSON.parse(
  await readFile(path.join(process.cwd(), 'package.json'), 'utf8'),
) as CompatibilityManifest;

test('DSH range accepts stable 0.2.x and the declared 0.3.x / 0.4.x lines', () => {
  for (const version of [
    '0.2.0',
    '0.2.3-alpha.3',
    '0.2.3-alpha.4',
    '0.2.9',
    '0.3.0-rc.1',
    '0.3.0-rc.5',
    '0.3.0',
    '0.3.1',
    '0.4.0-alpha.1',
    '0.4.0-alpha.2',
    '0.4.0-rc.1',
    '0.4.0',
    '0.4.1',
  ]) {
    assert.equal(checkHostCompatibility(manifest, version), 'compatible', version);
  }
});

test('DSH range leaves undeclared prereleases and future minor lines closed', () => {
  for (const version of [
    '0.2.3-alpha.2',
    '0.3.0-alpha.1',
    '0.3.1-alpha.1',
    '0.4.0-alpha.0',
    '0.4.1-alpha.1',
    '0.5.0-alpha.1',
  ]) {
    assert.equal(checkHostCompatibility(manifest, version), 'incompatible', version);
  }
});
