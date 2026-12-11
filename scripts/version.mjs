// Versions live in git tags. CI stamps the selected version into its working copy only.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export function validateVersion(version) {
  if (typeof version !== 'string' || version.trim() !== version || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
      version.split('.').some((part) => Number(part) > 65535) || version === '0.0.0') {
    throw new Error('Version must be X.Y.Z, with components from 0 to 65535, no leading zeros, and at least one nonzero component.');
  }
  return version;
}

export function nextVersion(tags, fallback, bump) {
  if (!['patch', 'minor'].includes(bump)) throw new Error('Version bump must be patch or minor.');
  const versions = tags.filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).map((tag) => tag.slice(1));
  versions.forEach(validateVersion);
  versions.sort((a, b) => {
    const left = a.split('.').map(Number); const right = b.split('.').map(Number);
    return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
  });
  const [major, minor, patch] = validateVersion(versions.at(-1) || fallback).split('.').map(Number);
  return validateVersion(bump === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`);
}

export function setVersion(version, directory = root) {
  validateVersion(version);
  const files = ['package.json', 'package-lock.json', 'public/manifest.json'].map((name) => {
    const filename = resolve(directory, name);
    const json = JSON.parse(readFileSync(filename, 'utf8'));
    json.version = version;
    if (name === 'package-lock.json') json.packages[''].version = version;
    return { filename, json };
  });
  for (const { filename, json } of files) writeFileSync(filename, `${JSON.stringify(json, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, value] = process.argv.slice(2);
  if (command === 'next') {
    const tags = execFileSync('git', ['tag', '--list'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    console.log(nextVersion(tags, pkg.version, value));
  } else if (command === 'set') setVersion(value);
  else throw new Error('Usage: node scripts/version.mjs next patch|minor OR set X.Y.Z');
}
