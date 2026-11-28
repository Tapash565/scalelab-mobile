import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findUpdate, isNewer, latestReleaseUrl } from './update.ts';

test('isNewer compares each part as a number', () => {
  assert.equal(isNewer('v1.0.2', '1.0.1'), true);
  assert.equal(isNewer('1.10.0', '1.9.9'), true);
  assert.equal(isNewer('2.0.0', '1.99.99'), true);
  assert.equal(isNewer('v1.0.1', '1.0.1'), false);
  assert.equal(isNewer('1.0.0', '1.0.1'), false);
});

const respond = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test('findUpdate returns the newer release version without the v', async () => {
  let url = '';
  const fetchFn = (async (input: string) => { url = input; return new Response(JSON.stringify({ tag_name: 'v1.0.2' })); }) as unknown as typeof fetch;
  assert.equal(await findUpdate('1.0.1', fetchFn), '1.0.2');
  assert.equal(url, latestReleaseUrl);
});

test('findUpdate returns null when up to date, on API errors and when offline', async () => {
  assert.equal(await findUpdate('1.0.2', respond(200, { tag_name: 'v1.0.2' })), null);
  assert.equal(await findUpdate('1.0.1', respond(403, { message: 'API rate limit exceeded' })), null);
  assert.equal(await findUpdate('1.0.1', respond(200, {})), null);
  assert.equal(await findUpdate('1.0.1', (async () => { throw new TypeError('Network request failed'); }) as unknown as typeof fetch), null);
});
