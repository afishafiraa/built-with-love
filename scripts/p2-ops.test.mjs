import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, beforeEach, test } from 'node:test';
import { encodeInviteRef } from '../shared/invite-ref.mjs';
import { filterGuests } from '../src/lib/dashboard-guests.ts';
import { formatReminderMessage } from '../src/lib/whatsapp-message.ts';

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

const originalFetch = globalThis.fetch;
const originalUrl = process.env.SUPABASE_URL;
const originalKey = process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_URL = 'https://p2-ops-test.supabase.co';
process.env.SUPABASE_SECRET_KEY = 'sb_secret_p2_ops_test';

let responses = [];
let requests = [];
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'p2-ops-test.supabase.co');
  requests.push({
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    method: options?.method,
    body: options?.body ? JSON.parse(options.body) : null
  });
  const response = responses.shift();
  assert.ok(response, 'Unexpected Supabase request');
  return new Response(response.status === 204 ? null : JSON.stringify(response.body), {
    status: response.status,
    headers: { 'content-type': 'application/json' }
  });
};

const { callSupabase } = await import('../server/supabase.ts');
const { createSession } = await import('../server/auth.ts');
const { default: adminHandler } = await import('../api/admin.ts');

beforeEach(() => { responses = []; requests = []; });
after(() => {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = originalUrl;
  if (originalKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = originalKey;
});

test('searchGuestsForCheckIn finds guests by name or 6-char ref and returns only check-in-safe fields', async () => {
  const ref = encodeInviteRef('87654321');
  responses.push({
    status: 200,
    body: [{
      id: 'budi-santoso',
      invite_token: '87654321',
      name: 'Budi Santoso',
      category: 'Pihak CPP',
      invited: 2,
      rsvp: 'yes',
      guest_count: 2,
      checked_in_at: null
    }]
  });
  const byName = await callSupabase('searchGuestsForCheckIn', { query: 'budi' });
  assert.equal(byName.length, 1);
  assert.equal(byName[0].name, 'Budi Santoso');
  assert.equal(byName[0].ref, ref);
  assert.equal('phone' in byName[0], false, 'usher search must never leak guest phone numbers');

  responses.push({
    status: 200,
    body: [{
      id: 'budi-santoso',
      invite_token: '87654321',
      name: 'Budi Santoso',
      category: 'Pihak CPP',
      invited: 2,
      rsvp: 'yes',
      guest_count: 2,
      checked_in_at: '2027-01-03T02:15:00Z'
    }]
  });
  const byRef = await callSupabase('searchGuestsForCheckIn', { query: ref });
  assert.equal(byRef.length, 1);
  assert.equal(requests[1].query.invite_token, 'eq.87654321');
});

test('undoCheckIn clears checked_in_at and is allowed for usher sessions on /api/admin', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'p2-ops-session-secret-at-least-32-chars-long';
  try {
    const ref = encodeInviteRef('12345678');
    responses.push(
      { status: 200, body: { id: 'siti-aminah', invite_token: '12345678' } },
      { status: 200, body: { id: 'siti-aminah' } }
    );
    const { session, token } = createSession('usher');
    let statusCode = 200;
    let jsonBody = null;
    const res = {
      setHeader() {},
      status(code) { statusCode = code; return this; },
      json(value) { jsonBody = value; },
      end() {}
    };
    await adminHandler({
      method: 'POST',
      headers: {
        host: 'hanif-afi.my.id',
        origin: 'https://hanif-afi.my.id',
        'x-forwarded-proto': 'https',
        'x-forwarded-for': '203.0.113.55',
        'x-csrf-token': session.csrf,
        cookie: `wedding_session=${encodeURIComponent(token)}; wedding_csrf=${encodeURIComponent(session.csrf)}`
      },
      body: { action: 'undoCheckIn', guestId: 'ref:' + ref }
    }, res);
    assert.equal(statusCode, 200);
    assert.deepEqual(jsonBody?.data, { ok: true, id: 'siti-aminah' });
    assert.equal(requests[1].method, 'PATCH');
    assert.deepEqual(requests[1].body, { checked_in_at: null });
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = prevSecret;
  }
});

test('Dashboard filter sent-pending-rsvp isolates guests who received invitation but have not RSVPed', () => {
  const guests = [
    { id: 'a', inviteToken: '11111111', name: 'A', category: 'Pihak CPP', phone: '081', rsvp: '', waSentAt: '2026-12-01T00:00:00Z', checkedInAt: '' },
    { id: 'b', inviteToken: '22222222', name: 'B', category: 'Pihak CPP', phone: '082', rsvp: 'yes', waSentAt: '2026-12-01T00:00:00Z', checkedInAt: '' },
    { id: 'c', inviteToken: '33333333', name: 'C', category: 'Pihak CPW', phone: '083', rsvp: '', waSentAt: '', checkedInAt: '' }
  ];
  const result = filterGuests(guests, { query: '', side: 'all', status: 'sent-pending-rsvp' });
  assert.deepEqual(result.map(g => g.id), ['a']);
});

test('formatReminderMessage produces polite ID and EN RSVP follow-up messages with personal link', () => {
  const cfg = { groomName: 'Hanif', brideName: 'Afi', dateLabel: 'Minggu, 3 Januari 2027', dateLabelEn: 'Sunday, 3 January 2027' };
  const link = 'https://hanif-afi.my.id/?to=Budi&ref=ABCDEF';
  const idMsg = formatReminderMessage('Budi', link, cfg, 'id');
  const enMsg = formatReminderMessage('Budi', link, cfg, 'en');
  assert.ok(idMsg.includes('Budi') && idMsg.includes(link) && idMsg.includes('Hanif & Afi'));
  assert.ok(/konfirmasi|RSVP/i.test(idMsg));
  assert.ok(enMsg.includes('Budi') && enMsg.includes(link) && enMsg.includes('Hanif & Afi'));
  assert.ok(/RSVP|confirm/i.test(enMsg));
});

test('P2-3: public addWish IP rate limit accommodates office Wi-Fi groups (>= 20 per 10 min)', () => {
  const source = readFileSync('api/public.ts', 'utf8');
  const match = source.match(/addWish:\s*\[(\d+),/);
  assert.ok(match, 'addWish rate limit must be configured');
  assert.ok(Number(match[1]) >= 20, `expected addWish IP limit >= 20, got ${match[1]}`);
});
