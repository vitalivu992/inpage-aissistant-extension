// Package the production build for both Chrome Web Store and Edge Add-ons.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipSync } from 'fflate';
import { validateVersion } from './version.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

export function packageExtension(directory = root) {
  const dist = resolve(directory, 'dist');
  const pkg = JSON.parse(readFileSync(resolve(directory, 'package.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(resolve(dist, 'manifest.json'), 'utf8'));
  const version = validateVersion(manifest.version);
  if (pkg.version !== version) throw new Error('Build version differs from package.json. Rebuild before packaging.');
  const files = {};
  function collect(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const filename = resolve(folder, entry.name);
      if (entry.isDirectory()) collect(filename);
      else if (entry.isFile()) files[relative(dist, filename).split(sep).join('/')] = readFileSync(filename);
      else throw new Error('The production build must contain only regular files and directories.');
    }
  }
  collect(dist);
  for (const required of [manifest.side_panel.default_path, manifest.background.service_worker, 'content.js']) {
    if (!files[required]) throw new Error(`Missing production entry point: ${required}`);
  }
  const output = resolve(directory, 'artifacts/packages');
  mkdirSync(output, { recursive: true });
  const filename = resolve(output, `inpage-aissistant-${version}-chromium.zip`);
  writeFileSync(filename, zipSync(files, { level: 9 }));
  return filename;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(packageExtension());
}
