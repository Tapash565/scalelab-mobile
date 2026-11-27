import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiClient, ApiException, checkedApiUrl, type TokenStore } from './api.ts';
import { Session } from './session.ts';

function memoryStore(initial: Record<string, string> = {}): TokenStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => void data.set(k, v),
    deleteItemAsync: async (k) => void data.delete(k),
  };
}

type Call = { method: string; path: string; headers: Record<string, string>; body: any };
type Handler = (call: Call) => Response | Promise<Response>;

function client(handler: Handler, store = memoryStore({ 'scalelab.accessToken': 'a1', 'scalelab.refreshToken': 'r1' })) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const call = {
      method: init.method!,
      path: url.replace('https://api.test', ''),
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  const api = new ApiClient({ baseUrl: 'https://api.test/', store, release: true, fetch: fakeFetch, sleep: async (ms) => void sleeps.push(ms) });
  return { api, calls, sleeps, store };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

test('release builds refuse plain http', () => {
  assert.throws(() => checkedApiUrl('http://x/api', true));
  assert.equal(checkedApiUrl('http://x/api/', false), 'http://x/api');
});

test('sends the bearer token, and the workspace header only on notes and folders', async () => {
  const { api, calls } = client(() => json(200, []));
  api.workspaceId = 'w1';
  await api.getFolders();
  await api.getWorkspaces();
  assert.equal(calls[0].headers.authorization, 'Bearer a1');
  assert.equal(calls[0].headers['x-workspace-id'], 'w1');
  assert.equal(calls[1].headers['x-workspace-id'], undefined);
});

test('builds the notes query and maps shared notes', async () => {
  const { api, calls } = client(() =>
    json(200, {
      data: [{ id: 'n1', title: 't', content: 'c', createdAt: 'x', updatedAt: 'y', owner: { name: ' ', email: 'o@x.io' }, permission: 'VIEW' }],
      meta: { hasNextPage: true, total: 9 },
    }),
  );
  const page = await api.getNotes({ search: 'a b', folderId: null });
  assert.equal(calls[0].path, '/notes?page=1&limit=20&search=a%20b&sortBy=updatedAt&sortOrder=desc');
  assert.equal(page.notes[0].ownerName, 'o@x.io');
  assert.equal(page.notes[0].folderId, null);
  assert.equal(page.hasNextPage, true);
});

test('concurrent 401s share one refresh, then retry with the new token', async () => {
  const { api, calls, store } = client(({ path, headers }) => {
    if (path === '/auth/refresh') return json(200, { accessToken: 'a2', refreshToken: 'r2' });
    return headers.authorization === 'Bearer a2' ? json(200, { id: 'u', email: 'e', name: null }) : json(401, {});
  });
  await Promise.all([api.getProfile(), api.getProfile()]);
  assert.equal(calls.filter((c) => c.path === '/auth/refresh').length, 1);
  assert.equal(store.data.get('scalelab.refreshToken'), 'r2');
});

test('a rejected refresh token clears tokens and signs out', async () => {
  let signedOut = false;
  const { api, store } = client(({ path }) => (path === '/auth/refresh' ? json(401, {}) : json(401, {})));
  api.onSignedOut = () => (signedOut = true);
  await assert.rejects(api.getProfile(), (e: ApiException) => e.status === 401);
  assert.equal(signedOut, true);
  assert.equal(store.data.size, 0);
});

test('a refresh that fails with 5xx keeps the session for a retry', async () => {
  let signedOut = false;
  const { api, store } = client(({ path }) => (path === '/auth/refresh' ? json(503, {}) : json(401, {})));
  api.onSignedOut = () => (signedOut = true);
  await assert.rejects(api.getProfile(), (e: ApiException) => e.status === 503);
  assert.equal(signedOut, false);
  assert.equal(store.data.get('scalelab.refreshToken'), 'r1');
});

test('429 waits for Retry-After (capped at 15s) and gives up after two retries', async () => {
  const { api, calls, sleeps } = client(() => json(429, { message: 'Slow down' }, { 'retry-after': '60' }));
  await assert.rejects(api.getFolders(), (e: ApiException) => e.status === 429 && e.message === 'Slow down');
  assert.deepEqual(sleeps, [15_000, 15_000]);
  assert.equal(calls.length, 3);
});

test('joins validation messages and reports unreachable servers', async () => {
  const { api } = client(() => json(400, { message: ['email must be an email', 'password too short'] }));
  await assert.rejects(api.login('x', 'y'), { message: 'email must be an email. password too short' });
  const offline = client(() => Promise.reject(new TypeError('Network request failed')));
  await assert.rejects(offline.api.getFolders(), (e: ApiException) => e.status === undefined);
});

function sessionWith(handler: Handler, stored: Record<string, string>) {
  const { api, store } = client(handler, memoryStore(stored));
  return { session: new Session(api, store), store };
}

const signedInRoutes = (legal: boolean): Handler => ({ path }) => {
  if (path === '/user/profile') return json(200, { id: 'u1', email: 'e@x.io', name: null });
  if (path === '/workspaces') return json(200, [{ id: 'w1', name: 'One' }, { id: 'w2', name: 'Two' }]);
  if (path === '/folders') return json(200, [{ id: 'f1', name: 'F', _count: { notes: 2 } }]);
  if (path === '/user/legal-acceptance') return json(200, { current: legal });
  return json(404, {});
};

test('boot without a saved sign-in shows the auth screen', async () => {
  const { session } = sessionWith(() => json(500, {}), {});
  await session.boot();
  assert.equal(session.status, 'signedOut');
});

test('boot restores the saved workspace and asks for outdated legal terms', async () => {
  const { session } = sessionWith(signedInRoutes(false), { 'scalelab.refreshToken': 'r', 'scalelab.workspaceId': 'w2' });
  await session.boot();
  assert.equal(session.status, 'needsLegal');
  assert.equal(session.activeWorkspace?.id, 'w2');
  assert.equal(session.api.workspaceId, 'w2');
  assert.equal(session.folders[0].noteCount, 2);
});

test('boot goes offline when the server is unreachable, and a draft is only offered to its writer', async () => {
  const { session } = sessionWith(() => Promise.reject(new TypeError('down')), { 'scalelab.refreshToken': 'r' });
  await session.boot();
  assert.equal(session.status, 'offline');

  const ready = sessionWith(signedInRoutes(true), { 'scalelab.refreshToken': 'r' }).session;
  await ready.boot();
  assert.equal(ready.status, 'ready');
  ready.keepDraft('someone-else', { title: 't', content: 'c' });
  assert.equal(ready.draft(), null);
  ready.keepDraft('u1', { title: 't', content: 'c' });
  assert.deepEqual(ready.draft(), { userId: 'u1', title: 't', content: 'c' });
});

test('a slow folder list from the previous workspace does not overwrite the new one', async () => {
  const pending: Record<string, () => void> = {};
  const { session } = sessionWith(
    ({ headers }) =>
      new Promise((resolve) => {
        const ws = headers['x-workspace-id'];
        pending[ws] = () => resolve(json(200, [{ id: `${ws}-folder`, name: ws }]));
      }),
    {},
  );
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const first = session.selectWorkspace({ id: 'w1', name: 'One' });
  while (!pending.w1) await tick(); // w1's folder request is in flight...
  const second = session.selectWorkspace({ id: 'w2', name: 'Two' });
  while (!pending.w2) await tick();
  pending.w2(); // ...and answers after w2's.
  await second;
  pending.w1();
  await first;
  assert.deepEqual(session.folders.map((f) => f.id), ['w2-folder']);
});

test('a wrong password on delete account is not mistaken for an expired token', async () => {
  const { api, calls } = client(() => json(401, { message: 'The password did not match. Your account was not deleted.' }));
  await assert.rejects(api.deleteAccount('nope'), { message: 'The password did not match. Your account was not deleted.' });
  assert.deepEqual(calls.map((c) => c.path), ['/user/account']);
});

test('refreshes before sending when the access token is about to expire', async () => {
  const exp = Math.floor(Date.now() / 1000) + 10;
  const soon = `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.y`;
  const { api, calls } = client(
    ({ path }) => (path === '/auth/refresh' ? json(200, { accessToken: 'fresh', refreshToken: 'r2' }) : json(200, [])),
    memoryStore({ 'scalelab.accessToken': soon, 'scalelab.refreshToken': 'r1' }),
  );
  await api.getFolders();
  assert.deepEqual(calls.map((c) => c.path), ['/auth/refresh', '/folders']);
  assert.equal(calls[1].headers.authorization, 'Bearer fresh');
});
