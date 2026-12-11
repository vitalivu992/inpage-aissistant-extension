// Upload a Chromium ZIP and submit an existing Chrome or Edge listing for review.
// Usage: node scripts/publish.mjs chrome|edge <zip>
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

function requiredEnv(...names) {
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length) throw new Error(`Missing repository secrets: ${missing.join(', ')}`);
  return names.map((name) => process.env[name]);
}

async function call(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${init?.method || 'GET'} ${new URL(url).pathname}: HTTP ${response.status}. Check the store dashboard and publishing credentials.`);
  const body = await response.text();
  return { response, json: body.trim() ? JSON.parse(body) : {} };
}

async function chromeAccessToken() {
  const [keyJson] = requiredEnv('CWS_SERVICE_ACCOUNT_KEY');
  const key = JSON.parse(keyJson);
  const tokenUri = 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT', kid: key.private_key_id })}.${b64({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/chromewebstore', aud: tokenUri, iat: now, exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const { json } = await call(tokenUri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  if (!json.access_token) throw new Error('Google did not return a Chrome Web Store access token.');
  return json.access_token;
}

export async function publishChrome(zip) {
  const [publisher, item] = requiredEnv('CWS_PUBLISHER_ID', 'CWS_EXTENSION_ID');
  const headers = { Authorization: `Bearer ${await chromeAccessToken()}` };
  const resource = `publishers/${encodeURIComponent(publisher)}/items/${encodeURIComponent(item)}`;
  const base = `https://chromewebstore.googleapis.com/v2/${resource}`;
  const { json } = await call(`https://chromewebstore.googleapis.com/upload/v2/${resource}:upload`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/zip' }, body: zip,
  });
  let state = json.uploadState;
  for (let attempt = 0; state === 'IN_PROGRESS' && attempt < 60; attempt++) {
    await sleep(5000);
    state = (await call(`${base}:fetchStatus`, { headers })).json.lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED') throw new Error(`Chrome upload did not succeed: ${state || 'unknown state'}.`);
  await call(`${base}:publish`, { method: 'POST', headers });
  console.log('Chrome: submitted for store review.');
}

export async function publishEdge(zip) {
  const [client, apiKey, product] = requiredEnv('EDGE_CLIENT_ID', 'EDGE_API_KEY', 'EDGE_PRODUCT_ID');
  const headers = { Authorization: `ApiKey ${apiKey}`, 'X-ClientID': client };
  const base = `https://api.addons.microsoftedge.microsoft.com/v1/products/${encodeURIComponent(product)}/submissions`;
  const operationId = (response) => {
    const location = response.headers.get('location');
    if (!location) throw new Error('Edge did not return an operation ID.');
    const id = location.replace(/\/$/, '').split('/').pop();
    if (!id || !/^[\w-]+$/.test(id)) throw new Error('Edge returned an invalid operation ID.');
    return id;
  };
  async function wait(url, operation) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const { json } = await call(url, { headers });
      if (json.status === 'Succeeded') return;
      if (json.status !== 'InProgress') throw new Error(`Edge ${operation} failed: ${json.status || 'unknown state'}. Check Partner Center.`);
      await sleep(5000);
    }
    throw new Error(`Edge ${operation} timed out. Check Partner Center before retrying.`);
  }
  const upload = await call(`${base}/draft/package`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/zip' }, body: zip,
  });
  await wait(`${base}/draft/package/operations/${operationId(upload.response)}`, 'upload');
  const publish = await call(base, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes: 'Automated InPage AIssistant release.' }),
  });
  await wait(`${base}/operations/${operationId(publish.response)}`, 'submission');
  console.log('Edge: submitted for store review.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [store, filename] = process.argv.slice(2);
  const publish = { chrome: publishChrome, edge: publishEdge }[store];
  if (!publish || !filename) throw new Error('Usage: node scripts/publish.mjs chrome|edge <zip>');
  await publish(readFileSync(filename));
}
