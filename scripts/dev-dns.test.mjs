import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLookupFallback } from './dev-dns.mjs';

const dnsError = Object.assign(new Error('OS lookup failed'), { code: 'ENOTFOUND' });
const failedLookup = (_host, _options, callback) => callback(dnsError);
const lookupResult = (lookup, options = {}) => new Promise((resolve, reject) => {
  lookup('test.example', options, (error, address, family) => error ? reject(error) : resolve({ address, family }));
});

test('working OS resolution is preserved without consulting fallback DNS', async () => {
  const lookup = createLookupFallback((_host, _options, callback) => callback(null, '127.0.0.1', 4), {
    resolve4: () => assert.fail('Fallback must not run')
  });
  assert.deepEqual(await lookupResult(lookup), { address: '127.0.0.1', family: 4 });
});

test('failed OS lookup returns all IPv4 answers in the format native fetch expects', async () => {
  let fallbacks = 0;
  const lookup = createLookupFallback(failedLookup, { resolve4: async () => ['192.0.2.1', '192.0.2.2'] }, () => fallbacks++);
  assert.deepEqual(await lookupResult(lookup, { all: true }), {
    address: [{ address: '192.0.2.1', family: 4 }, { address: '192.0.2.2', family: 4 }], family: undefined
  });
  assert.equal(fallbacks, 1);
});

test('explicit IPv6 requests and IPv6-only hosts retain their address family', async () => {
  const lookup = createLookupFallback(failedLookup, {
    resolve4: async () => { throw Object.assign(new Error('No IPv4'), { code: 'ENODATA' }); },
    resolve6: async () => ['2001:db8::1']
  });
  for (const options of [6, { family: 6 }, {}]) {
    assert.deepEqual(await lookupResult(lookup, options), { address: '2001:db8::1', family: 6 });
  }
});

test('resolver failure and errors unrelated to DNS are propagated without fabricating an address', async () => {
  const resolver = { resolve4: async () => { throw new Error('Unavailable'); } };
  await assert.rejects(lookupResult(createLookupFallback(failedLookup, resolver), { family: 4 }), error => error === dnsError);
  const otherError = Object.assign(new Error('Invalid options'), { code: 'EINVAL' });
  const lookup = createLookupFallback((_host, _options, callback) => callback(otherError), {
    resolve4: () => assert.fail('Fallback must not run')
  });
  await assert.rejects(lookupResult(lookup), error => error === otherError);
});
