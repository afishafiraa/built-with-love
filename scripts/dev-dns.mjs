import dns from 'node:dns';
import { readFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';

export function createLookupFallback(lookup, resolver, onFallback = () => {}) {
  return (hostname, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    const settings = typeof options === 'number' ? { family: options } : options || {};
    return lookup(hostname, settings, (error, address, family) => {
      if (!error || !['ENOTFOUND', 'EAI_AGAIN'].includes(error.code)) {
        callback(error, address, family);
        return;
      }
      const resolve = async () => {
        if (settings.family === 6) return { addresses: await resolver.resolve6(hostname), family: 6 };
        try { return { addresses: await resolver.resolve4(hostname), family: 4 }; }
        catch (failure) {
          if (settings.family === 4) throw failure;
          return { addresses: await resolver.resolve6(hostname), family: 6 };
        }
      };
      resolve().then(result => {
        if (!result.addresses.length) return callback(error);
        onFallback();
        if (settings.all) callback(null, result.addresses.map(address => ({ address, family: result.family })));
        else callback(null, result.addresses[0], result.family);
      }, () => callback(error));
    });
  };
}

export function installDevDnsFallback() {
  let configured = '';
  try { configured = readFileSync('/etc/resolv.conf', 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const fileServers = [...configured.matchAll(/^\s*nameserver\s+(\S+)/gm)].map(match => match[1]);
  const servers = [...new Set([...dns.getServers(), ...fileServers])]
    .filter(server => isIPv4(server) && !server.startsWith('127.'));
  if (!servers.length) return;

  // Keep OS lookup for localhost and normal networks; use configured DNS only on failure.
  const resolver = new dns.promises.Resolver({ timeout: 2000, tries: 1 });
  resolver.setServers(servers);
  let announced = false;
  dns.lookup = createLookupFallback(dns.lookup, resolver, () => {
    if (!announced) console.log('  [dev:full] OS DNS lookup failed; using configured IPv4 DNS for this process.');
    announced = true;
  });
}
