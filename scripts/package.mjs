// Package the production build:
//   artifacts/packages/inpage-aissistant-<version>-chromium.zip  Chrome Web Store and Edge Add-ons
//   artifacts/packages/inpage-aissistant-<version>-firefox.zip   Firefox Add-ons (artifacts/firefox/ is the unpacked copy)
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipSync } from 'fflate';
import { validateVersion } from './version.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// Permanent once the add-on exists on addons.mozilla.org.
export const GECKO_ID = 'inpage-aissistant@lvsoftwares';

// Firefox MV3 has no extension service workers or chrome.sidePanel: run the background as an
// event page and open index.html as a sidebar (src/background.ts toggles it from the toolbar icon).
export function firefoxManifest(manifest) {
  const { minimum_chrome_version, side_panel, background, ...rest } = manifest;
  return {
    ...rest,
    permissions: manifest.permissions.filter((permission) => permission !== 'sidePanel'),
    background: { scripts: [background.service_worker], type: background.type },
    sidebar_action: { default_panel: side_panel.default_path, default_title: manifest.name, default_icon: manifest.action.default_icon },
    browser_specific_settings: {
      gecko: {
        id: GECKO_ID,
        strict_min_version: '142.0',
        // The panel sends the page URL, title, and text to the AI provider the user configures.
        data_collection_permissions: { required: ['websiteContent', 'browsingActivity'] },
      },
    },
  };
}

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
  const chromium = resolve(output, `inpage-aissistant-${version}-chromium.zip`);
  writeFileSync(chromium, zipSync(files, { level: 9 }));

  const firefoxFiles = { ...files, 'manifest.json': Buffer.from(`${JSON.stringify(firefoxManifest(manifest), null, 2)}\n`) };
  const unpacked = resolve(directory, 'artifacts/firefox');
  rmSync(unpacked, { recursive: true, force: true });
  for (const [name, content] of Object.entries(firefoxFiles)) {
    mkdirSync(dirname(resolve(unpacked, name)), { recursive: true });
    writeFileSync(resolve(unpacked, name), content);
  }
  const firefox = resolve(output, `inpage-aissistant-${version}-firefox.zip`);
  writeFileSync(firefox, zipSync(firefoxFiles, { level: 9 }));
  return { chromium, firefox };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { chromium, firefox } = packageExtension();
  console.log(`${chromium}\n${firefox}`);
}
