import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.endsWith('.js')) {
        return nextResolve(specifier.slice(0, -3) + '.ts', context);
      }
      throw error;
    }
  }
});

const { default: authHandler } = await import('../api/auth.ts');
const { default: adminHandler } = await import('../api/admin.ts');
const { createSession, readSession, verifyCredentials } = await import('../server/auth.ts');
const { SLOTS } = await import('../src/config/slots.ts');
const { parseYoutubeId, youtubeEmbedUrl } = await import('../src/lib/youtube.ts');

function makeHash(password, saltText) {
  const salt = Buffer.from(saltText);
  const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64url');
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${hash}`;
}

function mockRes() {
  const headers = new Map();
  let statusCode = 200;
  let jsonBody = null;
  return {
    get statusCode() { return statusCode; },
    get jsonBody() { return jsonBody; },
    get headers() { return headers; },
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    status(code) { statusCode = code; return this; },
    json(value) { jsonBody = value; },
    end() {}
  };
}

test('P1-1: verifyCredentials distinguishes master admin and scoped usher passwords, and many valid Wi-Fi logins never lock out', () => {
  const prevSecret = process.env.SESSION_SECRET;
  const prevAdmin = process.env.ADMIN_PASSWORD_HASH;
  const prevUsher = process.env.USHER_PASSWORD_HASH;
  process.env.SESSION_SECRET = 'p1-test-session-secret-at-least-32-chars-long';
  process.env.ADMIN_PASSWORD_HASH = makeHash('master-couple-pass', 'admin-salt-1234');
  process.env.USHER_PASSWORD_HASH = makeHash('usher-desk-pin', 'usher-salt-5678');

  try {
    assert.equal(verifyCredentials('master-couple-pass'), 'admin');
    assert.equal(verifyCredentials('usher-desk-pin'), 'usher');
    assert.equal(verifyCredentials('wrong-pass'), null);

    const { session, token } = createSession('usher');
    assert.equal(session.role, 'usher');
    const parsed = readSession({
      headers: { cookie: `wedding_session=${encodeURIComponent(token)}` }
    });
    assert.equal(parsed?.role, 'usher');

    // 12 reception staff logging in successfully from the same venue Wi-Fi IP must never trigger 429
    for (let i = 0; i < 12; i++) {
      const res = mockRes();
      authHandler({
        method: 'POST',
        headers: {
          host: 'hanif-afi.my.id',
          origin: 'https://hanif-afi.my.id',
          'x-forwarded-proto': 'https',
          'x-forwarded-for': '203.0.113.77'
        },
        body: { action: 'login', password: 'usher-desk-pin' }
      }, res);
      assert.equal(res.statusCode, 200, `valid venue login #${i + 1} must succeed`);
      assert.equal(res.jsonBody?.data?.role, 'usher');
    }

    // Brute-force wrong passwords from another IP must still lock out with 429 after 15 failures
    for (let i = 0; i < 16; i++) {
      const res = mockRes();
      authHandler({
        method: 'POST',
        headers: {
          host: 'hanif-afi.my.id',
          origin: 'https://hanif-afi.my.id',
          'x-forwarded-proto': 'https',
          'x-forwarded-for': '198.51.100.99'
        },
        body: { action: 'login', password: 'wrong-password' }
      }, res);
      assert.equal(res.statusCode, i < 15 ? 401 : 429);
    }
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = prevSecret;
    if (prevAdmin === undefined) delete process.env.ADMIN_PASSWORD_HASH; else process.env.ADMIN_PASSWORD_HASH = prevAdmin;
    if (prevUsher === undefined) delete process.env.USHER_PASSWORD_HASH; else process.env.USHER_PASSWORD_HASH = prevUsher;
  }
});

test('P1-1: usher session is blocked (403) from Dashboard and Studio destructive/config actions on /api/admin', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'p1-test-session-secret-at-least-32-chars-long';
  try {
    const { session, token } = createSession('usher');
    const headers = {
      host: 'hanif-afi.my.id',
      origin: 'https://hanif-afi.my.id',
      'x-forwarded-proto': 'https',
      'x-forwarded-for': '203.0.113.88',
      'x-csrf-token': session.csrf,
      cookie: `wedding_session=${encodeURIComponent(token)}; wedding_csrf=${encodeURIComponent(session.csrf)}`
    };

    for (const forbiddenAction of ['dashboardData', 'listGuests', 'deleteGuest', 'saveConfig', 'deleteAudioTrack', 'deleteWish']) {
      const res = mockRes();
      await adminHandler({ method: 'POST', headers, body: { action: forbiddenAction } }, res);
      assert.equal(res.statusCode, 403, `usher must not access ${forbiddenAction}`);
    }
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = prevSecret;
  }
});

test('P1-2 & P1-3: YouTube embed URLs carry origin, iframe & vercel.json use strict-origin-when-cross-origin, and CSP uses *.supabase.co', () => {
  assert.equal(parseYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYoutubeId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(parseYoutubeId('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYoutubeId('/audio/ArianaGrande-POV.mp3'), null);

  const embed = youtubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', 'https://hanif-afi.my.id');
  assert.ok(embed.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?'));
  assert.ok(embed.includes('origin=' + encodeURIComponent('https://hanif-afi.my.id')));

  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const headers = vercel.headers[0].headers;
  const csp = headers.find(h => h.key === 'Content-Security-Policy')?.value || '';
  const referrer = headers.find(h => h.key === 'Referrer-Policy')?.value || '';

  assert.ok(csp.includes('https://*.supabase.co'), 'CSP connect-src must allow any *.supabase.co project');
  assert.equal(csp.includes('immygqswhukepdrxlxvb'), false, 'CSP must not hardcode a single Supabase project subdomain');
  assert.equal(referrer, 'strict-origin-when-cross-origin', 'Referrer-Policy must send bare origin cross-origin so YouTube embeds play without leaking ?ref=');

  const invitationSource = readFileSync('src/pages/Invitation.tsx', 'utf8');
  assert.ok(invitationSource.includes('referrerPolicy="strict-origin-when-cross-origin"'), 'YouTube iframe must declare strict-origin-when-cross-origin');
});

test('P1-4: every asset slot exposed in Studio SLOTS is actively rendered in Invitation.tsx', () => {
  const invitationSource = readFileSync('src/pages/Invitation.tsx', 'utf8');
  const exposedSlots = SLOTS.flatMap(group => group.items.map(item => item.slot));
  assert.ok(exposedSlots.length >= 20);
  const deadSlots = exposedSlots.filter(
    slot => !invitationSource.includes(`'${slot}'`) && !invitationSource.includes(`"${slot}"`)
  );
  assert.deepEqual(deadSlots, [], `Dead unrendered slots found in Studio SLOTS: ${deadSlots.join(', ')}`);
});
