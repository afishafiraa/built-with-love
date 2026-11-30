import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createInvitationPage } from '../server/invitation-page.ts';

const html = '<html><head><title>Wedding Invitation</title><meta property="og:title" content="Wedding Invitation" /></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>';
function response() {
  return {
    headers: {}, code: 0, body: undefined,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body; }
  };
}

test('published names update both titles without a rebuild and private config is omitted', async () => {
  let config = { groomName: 'Groom One', brideName: 'Bride One', bank1Acct: 'PRIVATE_ACCOUNT', guestName: 'PRIVATE_GUEST' };
  const handler = createInvitationPage({ loadHtml: async () => html, loadConfig: async () => config });
  for (const names of [['Groom One', 'Bride One'], ['Groom Two', 'Bride Two']]) {
    config = { ...config, groomName: names[0], brideName: names[1] };
    const res = response();
    await handler({ method: 'GET', headers: {} }, res);
    const title = `Wedding Invitation ${names[0]} &amp; ${names[1]}`;
    assert.equal(res.code, 200);
    assert.ok(res.body.includes(`<title>${title}</title>`));
    assert.ok(res.body.includes(`content="${title}"`));
    assert.ok(res.body.includes('/assets/app.js'));
    assert.ok(res.body.includes('<meta name="twitter:title" content="' + title + '" />'));
    assert.ok(res.body.includes('<meta property="og:image" content="https://hanif-afi.my.id/share-logo-small-v2.png" />'));
    assert.doesNotMatch(res.body, /PRIVATE_|og:description|og\.jpg/);
    assert.equal(res.headers['Cache-Control'], 'no-store, max-age=0');
  }
});

test('share crawlers receive an absolute logo URL on custom, preview and local domains', async () => {
  const handler = createInvitationPage({ loadHtml: async () => html, loadConfig: async () => ({ groomName: 'Groom', brideName: 'Bride' }) });
  for (const [host, origin] of [
    ['hanif-afi.my.id', 'https://hanif-afi.my.id'],
    ['invitation-test.vercel.app', 'https://invitation-test.vercel.app'],
    ['localhost:3001', 'http://localhost:3001'],
    ['bad.host/" onload="', 'https://hanif-afi.my.id']
  ]) {
    const res = response();
    await handler({ method: 'GET', headers: { host, 'user-agent': 'WhatsApp/2.24.5' } }, res);
    assert.ok(res.body.includes('<meta property="og:image" content="' + origin + '/share-logo-small-v2.png" />'));
    assert.ok(res.body.includes('<meta name="twitter:card" content="summary" />'));
    assert.doesNotMatch(res.body, /onload=/);
  }
});

test('names cannot inject HTML, attributes, or replacement patterns', async () => {
  const handler = createInvitationPage({ loadHtml: async () => html, loadConfig: async () => ({ groomName: '<script>"$&', brideName: "O'Neil" }) });
  const res = response();
  await handler({ method: 'GET', headers: {} }, res);
  assert.ok(res.body.includes('Wedding Invitation &lt;script&gt;&quot;$&amp; &amp; O&#39;Neil'));
  assert.doesNotMatch(res.body, /<script>"/);
});

test('preview description follows the published date and invitation language without a rebuild', async () => {
  let config;
  const handler = createInvitationPage({ loadHtml: async () => html, loadConfig: async () => config });
  for (const [dateISO, lang, expected] of [
    ['2027-01-03T00:30:00+07:00', 'en', 'Sunday, January 3rd, 2027'],
    ['2027-01-03T00:30:00+07:00', 'id', 'Minggu, 3 Januari 2027'],
    ['2026-01-03T09:00:00+07:00', 'en', 'Saturday, January 3rd, 2026'],
    ['2027-01-01', 'en', 'Friday, January 1st, 2027'],
    ['2027-01-02', 'en', 'Saturday, January 2nd, 2027'],
    ['2027-01-11', 'en', 'Monday, January 11th, 2027'],
    ['2027-01-12', 'en', 'Tuesday, January 12th, 2027'],
    ['2027-01-13', 'en', 'Wednesday, January 13th, 2027'],
    ['2027-01-21', 'en', 'Thursday, January 21st, 2027'],
    ['2027-01-03', undefined, 'Minggu, 3 Januari 2027']
  ]) {
    config = { groomName: 'Groom', brideName: 'Bride', dateISO, lang, dateLabel: 'Stale label', dateLabelEn: 'Stale label' };
    const res = response();
    await handler({ method: 'GET', headers: {} }, res);
    assert.ok(res.body.includes('<meta property="og:title" content="Wedding Invitation Groom &amp; Bride" />'));
    for (const attribute of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      assert.ok(res.body.includes(`<meta ${attribute} content="${expected}" />`), expected);
    }
    assert.doesNotMatch(res.body, /Stale label/);
  }
});

test('missing or invalid wedding dates omit descriptions and cannot inject metadata', async () => {
  for (const dateISO of [undefined, '', 'invalid', '2027-02-30', '2027-13-01', '"><script>alert(1)</script>']) {
    const res = response();
    await createInvitationPage({ loadHtml: async () => html, loadConfig: async () => ({ groomName: 'Groom', brideName: 'Bride', dateISO }) })({ method: 'GET', headers: {} }, res);
    assert.equal(res.code, 200);
    assert.doesNotMatch(res.body, /description|alert\(1\)/);
    assert.ok(res.body.includes('Wedding Invitation Groom &amp; Bride'));
  }
});

test('compact preview advertises the actual small square PNG dimensions', async () => {
  const logo = await readFile(new URL('../public/share-logo-small-v2.png', import.meta.url));
  assert.equal(logo.subarray(1, 4).toString(), 'PNG');
  const width = logo.readUInt32BE(16);
  const height = logo.readUInt32BE(20);
  assert.equal(width, 256);
  assert.equal(height, 256);
  const res = response();
  await createInvitationPage({ loadHtml: async () => html, loadConfig: async () => null })({ method: 'GET', headers: {} }, res);
  assert.ok(res.body.includes(`<meta property="og:image:width" content="${width}" />`));
  assert.ok(res.body.includes(`<meta property="og:image:height" content="${height}" />`));
  assert.doesNotMatch(res.body, /summary_large_image|share-logo-v1\.png/);
});

test('missing names or unavailable database still serve the working app with a generic title', async () => {
  for (const loadConfig of [async () => null, async () => ({ groomName: ' ', brideName: 'Bride' }), async () => { throw Error('database unavailable'); }]) {
    const res = response();
    await createInvitationPage({ loadHtml: async () => html, loadConfig })({ method: 'GET', headers: {} }, res);
    assert.equal(res.code, 200);
    assert.ok(res.body.includes('<title>Wedding Invitation</title>'));
    assert.ok(res.body.includes('/assets/app.js'));
  }
});

test('HEAD has no response body and unsupported methods do not query the database', async () => {
  let reads = 0;
  const handler = createInvitationPage({ loadHtml: async () => html, loadConfig: async () => { reads++; return null; } });
  const head = response();
  await handler({ method: 'HEAD', headers: {} }, head);
  assert.equal(head.code, 200);
  assert.equal(head.body, undefined);
  const post = response();
  await handler({ method: 'POST', headers: {} }, post);
  assert.equal(post.code, 405);
  assert.equal(post.headers.Allow, 'GET, HEAD');
  assert.equal(reads, 1);
});
