import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, mock, test } from 'node:test';
import { unzipSync } from 'fflate';
import { packageExtension } from '../scripts/package.mjs';
import { publishChrome, publishEdge } from '../scripts/publish.mjs';
import { nextVersion, setVersion, validateVersion } from '../scripts/version.mjs';

const secrets = ['CWS_SERVICE_ACCOUNT_KEY', 'CWS_PUBLISHER_ID', 'CWS_EXTENSION_ID', 'EDGE_CLIENT_ID', 'EDGE_API_KEY', 'EDGE_PRODUCT_ID'];
const originalEnv = Object.fromEntries(secrets.map((name) => [name, process.env[name]]));
const directories = [];
afterEach(() => {
  mock.restoreAll();
  for (const name of secrets) {
    if (originalEnv[name] === undefined) delete process.env[name];
    else process.env[name] = originalEnv[name];
  }
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));
});

function temporary() {
  const directory = mkdtempSync(join(tmpdir(), 'inpage-release-'));
  directories.push(directory);
  return directory;
}
function jsonFile(directory, name, value) { writeFileSync(join(directory, name), `${JSON.stringify(value)}\n`); }
function mockResponses(responses) {
  const calls = [];
  mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, ...init });
    assert(responses.length, 'Unexpected external request');
    const { status = 200, body = {}, headers = {} } = responses.shift();
    return new Response(JSON.stringify(body), { status, headers });
  });
  return calls;
}
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' },
});
function chromeCredentials() {
  process.env.CWS_SERVICE_ACCOUNT_KEY = JSON.stringify({ client_email: 'ci@example.test', private_key_id: 'test-key-id', private_key: privateKey });
  process.env.CWS_PUBLISHER_ID = 'test-publisher'; process.env.CWS_EXTENSION_ID = 'test-item';
}
function edgeCredentials() {
  process.env.EDGE_CLIENT_ID = 'test-client'; process.env.EDGE_API_KEY = 'test-api-key'; process.env.EDGE_PRODUCT_ID = 'test-product';
}

test('release versions use the highest numeric stable tag, with patch and minor bumps', () => {
  const tags = ['v0.9.9', 'v0.10.1', 'v0.10.2-beta.1', 'other', 'v0.8.0'];
  assert.equal(nextVersion(tags, '0.1.0', 'patch'), '0.10.2');
  assert.equal(nextVersion(tags, '0.1.0', 'minor'), '0.11.0');
  assert.equal(nextVersion([], '0.1.0', 'patch'), '0.1.1');
  assert.equal(nextVersion([], '0.1.0', 'minor'), '0.2.0');
});

test('rejects malformed and out-of-range store versions before changing files', () => {
  for (const version of ['0.0.0', '01.2.3', '1.2.3-beta', '1.2.3\n', '1.2.65536', '1.2', '$(echo dangerous)']) {
    assert.throws(() => validateVersion(version));
  }
  assert.throws(() => nextVersion(['v1.2.65535'], '0.1.0', 'patch'));
});

test('stamps the manifest and both lockfile versions together', () => {
  const directory = temporary(); mkdirSync(join(directory, 'public'));
  jsonFile(directory, 'package.json', { name: 'inpage', version: '0.1.0' });
  jsonFile(directory, 'package-lock.json', { version: '0.1.0', packages: { '': { version: '0.1.0' } } });
  jsonFile(directory, 'public/manifest.json', { version: '0.1.0' });
  setVersion('0.2.3', directory);
  for (const name of ['package.json', 'package-lock.json', 'public/manifest.json']) {
    assert.equal(JSON.parse(readFileSync(join(directory, name))).version, '0.2.3');
  }
  assert.equal(JSON.parse(readFileSync(join(directory, 'package-lock.json'))).packages[''].version, '0.2.3');
});

test('store ZIP contains production files at the root and excludes files outside dist', () => {
  const directory = temporary(); mkdirSync(join(directory, 'dist/assets'), { recursive: true });
  jsonFile(directory, 'package.json', { version: '0.1.2' });
  jsonFile(directory, 'dist/manifest.json', { version: '0.1.2', side_panel: { default_path: 'index.html' }, background: { service_worker: 'background.js' } });
  for (const name of ['index.html', 'background.js', 'content.js', 'assets/panel.js']) writeFileSync(join(directory, 'dist', name), 'production content');
  writeFileSync(join(directory, '.env'), 'DO_NOT_PACKAGE');
  const archive = packageExtension(directory);
  const files = unzipSync(readFileSync(archive));
  assert(archive.endsWith('inpage-aissistant-0.1.2-chromium.zip'));
  assert.deepEqual(Object.keys(files).sort(), ['assets/panel.js', 'background.js', 'content.js', 'index.html', 'manifest.json']);
  jsonFile(directory, 'package.json', { version: '0.1.3' });
  assert.throws(() => packageExtension(directory), /version differs/);
});

test('Chrome signs a service-account JWT, uploads the ZIP, and submits only after upload succeeds', async () => {
  chromeCredentials();
  const calls = mockResponses([{ body: { access_token: 'test-access-token' } }, { body: { uploadState: 'SUCCEEDED' } }, { body: { itemId: 'test-item' } }]);
  const zip = Buffer.from('test ZIP');
  await publishChrome(zip);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token');
  const [header, payload, signature] = calls[0].body.get('assertion').split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url'));
  assert.equal(claims.iss, 'ci@example.test');
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/chromewebstore');
  assert(verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')));
  assert(calls[1].url.endsWith('/upload/v2/publishers/test-publisher/items/test-item:upload'));
  assert.equal(calls[1].body, zip);
  assert.equal(calls[1].headers.Authorization, 'Bearer test-access-token');
  assert(calls[2].url.endsWith('/v2/publishers/test-publisher/items/test-item:publish'));
});

test('Chrome never submits a failed upload', async () => {
  chromeCredentials();
  const calls = mockResponses([{ body: { access_token: 'test-token' } }, { body: { uploadState: 'FAILED' } }]);
  await assert.rejects(publishChrome(Buffer.from('ZIP')), /upload did not succeed/);
  assert.equal(calls.length, 2);
});

test('Edge uses API-key authentication and checks both upload and submission operations', async () => {
  edgeCredentials();
  const calls = mockResponses([
    { status: 202, headers: { Location: '/operations/upload-123' } }, { body: { status: 'Succeeded' } },
    { status: 202, headers: { Location: '/operations/publish-456' } }, { body: { status: 'Succeeded' } },
  ]);
  await publishEdge(Buffer.from('ZIP'));
  assert.equal(calls.length, 4);
  assert.equal(calls[0].headers.Authorization, 'ApiKey test-api-key');
  assert.equal(calls[0].headers['X-ClientID'], 'test-client');
  assert(calls[1].url.endsWith('/draft/package/operations/upload-123'));
  assert(calls[3].url.endsWith('/submissions/operations/publish-456'));
});

test('Edge never submits after a failed upload operation', async () => {
  edgeCredentials();
  const calls = mockResponses([{ status: 202, headers: { Location: '/operations/upload-123' } }, { body: { status: 'Failed' } }]);
  await assert.rejects(publishEdge(Buffer.from('ZIP')), /Edge upload failed/);
  assert.equal(calls.length, 2);
});

test('missing secrets fail locally before any store request', async () => {
  secrets.forEach((name) => delete process.env[name]);
  const calls = mockResponses([]);
  await assert.rejects(publishChrome(Buffer.from('ZIP')), /Missing repository secrets/);
  await assert.rejects(publishEdge(Buffer.from('ZIP')), /Missing repository secrets/);
  assert.equal(calls.length, 0);
});
