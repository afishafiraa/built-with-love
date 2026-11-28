import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { after, before, test } from 'node:test';
import { startFullDev } from './dev-full.mjs';

let server;
let origin;
const password = 'local-test-password';
const salt = Buffer.from('local-test-salt');
const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64url');
const fixtureEnv = {
  ADMIN_PASSWORD_HASH: `scrypt$16384$8$1$${salt.toString('base64url')}$${hash}`,
  SESSION_SECRET: 'local-test-session-secret-at-least-32-characters',
  SUPABASE_URL: '', SUPABASE_SECRET_KEY: '', VERCEL_ENV: 'development'
};
const previousEnv = Object.fromEntries(Object.keys(fixtureEnv).map(key => [key, process.env[key]]));

before(async () => {
  Object.assign(process.env, fixtureEnv);
  server = await startFullDev({ port: 0, loadEnvironment: false });
  origin = `http://localhost:${server.httpServer.address().port}`;
});

after(async () => {
  await server?.close();
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

const post = (path, body, headers = {}) => fetch(origin + path, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body)
});

test('dashboard, Studio and check-in load directly without a production build or Vercel connection', async () => {
  for (const path of ['/dashboard', '/studio', '/checkin', '/invitation-shell.html']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /text\/html/);
    const html = await response.text();
    assert.match(html, /\/@vite\/client/);
    assert.match(html, /\/src\/main.tsx/);
  }
});

test('invitation root uses the existing metadata handler and loads even without a configured database', async () => {
  const response = await fetch(origin + '/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const html = await response.text();
  assert.match(html, /<title>Wedding Invitation<\/title>/);
  assert.match(html, /\/@vite\/client/);
});

test('API routes return JSON and retain origin checks and admin authentication', async () => {
  const session = await fetch(origin + '/api/auth');
  assert.equal(session.status, 200);
  assert.equal((await session.json()).data.authenticated, false);
  assert.equal((await post('/api/admin', { action: 'dashboardData' })).status, 401);
  assert.equal((await post('/api/public', { action: 'bootstrap', inviteKey: 'invalid' })).status, 400);
  assert.equal((await post('/api/public', { action: 'bootstrap' }, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await post('/api/not-an-endpoint', {})).status, 404);
});

test('login, session cookies and CSRF work through the local HTTP adapter', async () => {
  const login = await post('/api/auth', { action: 'login', password });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).data.authenticated, true);
  const setCookies = login.headers.getSetCookie();
  assert.equal(setCookies.length, 2);
  assert.ok(setCookies.some(value => value.startsWith('wedding_session=') && value.includes('HttpOnly')));
  const cookie = setCookies.map(value => value.split(';')[0]).join('; ');
  const csrf = decodeURIComponent(setCookies.find(value => value.startsWith('wedding_csrf=')).split(';')[0].slice('wedding_csrf='.length));
  const session = await fetch(origin + '/api/auth', { headers: { Cookie: cookie } });
  assert.equal((await session.json()).data.authenticated, true);
  assert.equal((await post('/api/admin', { action: 'unknown' }, { Cookie: cookie })).status, 403);
  assert.equal((await post('/api/admin', { action: 'unknown' }, { Cookie: cookie, 'X-CSRF-Token': csrf })).status, 400);
  assert.equal((await post('/api/auth', { action: 'logout' }, { Cookie: cookie })).status, 403);
  const logout = await post('/api/auth', { action: 'logout' }, { Cookie: cookie, 'X-CSRF-Token': csrf });
  assert.equal(logout.status, 200);
  assert.ok(logout.headers.getSetCookie().every(value => value.includes('Max-Age=0')));
});

test('malformed and oversized API bodies are rejected', async () => {
  const invalid = await fetch(origin + '/api/public', { method: 'POST', headers: { Origin: origin }, body: '{' });
  assert.equal(invalid.status, 400);
  const oversized = await post('/api/admin', { data: 'x'.repeat(4_200_001) });
  assert.equal(oversized.status, 413);
});

test('authenticated dashboard reads Supabase through the local SSR adapter with server environment credentials', async () => {
  const nativeFetch = globalThis.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  const databaseHost = 'dev-full-fixture.supabase.co';
  const requests = [];
  process.env.SUPABASE_URL = `https://${databaseHost}`;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_local_database_fixture';
  globalThis.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.host !== databaseHost) return nativeFetch(input, options);
    const headers = new Headers(input instanceof Request ? input.headers : options?.headers);
    assert.equal(headers.get('apikey'), 'sb_secret_local_database_fixture');
    requests.push(url.pathname);
    const fixtures = {
      '/rest/v1/guests': [{ id: 'qa-guest', invite_token: '12345678', name: 'QA Guest', show_wedding_gift: false }],
      '/rest/v1/wishes': [],
      '/rest/v1/invitation_config': { data: { groomName: 'QA Groom', brideName: 'QA Bride' } }
    };
    assert.ok(Object.hasOwn(fixtures, url.pathname), 'Unexpected database request');
    return new Response(JSON.stringify(fixtures[url.pathname]), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const login = await post('/api/auth', { action: 'login', password });
    assert.equal(login.status, 200);
    const setCookies = login.headers.getSetCookie();
    const cookie = setCookies.map(value => value.split(';')[0]).join('; ');
    const csrf = decodeURIComponent(setCookies.find(value => value.startsWith('wedding_csrf=')).split(';')[0].slice('wedding_csrf='.length));
    const response = await post('/api/admin', { action: 'dashboardData' }, { Cookie: cookie, 'X-CSRF-Token': csrf });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.guests[0].name, 'QA Guest');
    assert.equal(data.guests[0].showWeddingGift, false);
    assert.equal(data.config.groomName, 'QA Groom');
    assert.deepEqual(requests.sort(), ['/rest/v1/guests', '/rest/v1/invitation_config', '/rest/v1/wishes']);
  } finally {
    globalThis.fetch = nativeFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousKey;
  }
});
