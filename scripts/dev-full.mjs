import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { installDevDnsFallback } from './dev-dns.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const endpoints = new Set(['auth', 'public', 'admin', 'invitation', 'keep-alive']);
const maxBodyBytes = 4_200_000;

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export async function startFullDev({ port = 3000, loadEnvironment = true } = {}) {
  if (loadEnvironment) {
    // Shell variables take precedence; local overrides precede shared defaults.
    for (const name of ['.env.local', '.env']) {
      try { process.loadEnvFile(fileURLToPath(new URL('../' + name, import.meta.url))); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  process.env.VERCEL_ENV = 'development';

  const vite = await createServer({
    root,
    server: { host: 'localhost', port, strictPort: true },
    plugins: [{
      name: 'local-invitation-api',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const pathname = new URL(req.url || '/', 'http://localhost').pathname;
          if (pathname === '/invitation-shell.html') {
            try {
              const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
              const html = await server.transformIndexHtml('/index.html', source);
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.end(req.method === 'HEAD' ? undefined : html);
            } catch (error) { next(error); }
            return;
          }
          const endpoint = pathname === '/' || pathname === '/index.html'
            ? 'invitation' : pathname.startsWith('/api/') ? pathname.slice(5) : null;
          if (endpoint === null) return next();
          if (!endpoints.has(endpoint)) return json(res, 404, { error: 'API endpoint not found.' });

          try {
            let size = 0;
            const chunks = [];
            for await (const chunk of req) {
              const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              size += bytes.length;
              if (size <= maxBodyBytes) chunks.push(bytes);
            }
            if (size > maxBodyBytes) return json(res, 413, { error: 'Request terlalu besar.' });
            req.body = Buffer.concat(chunks).toString('utf8');
            req.headers['x-forwarded-host'] = req.headers.host;
            req.headers['x-forwarded-proto'] = 'http';
            res.status = code => { res.statusCode = code; return res; };
            res.json = body => json(res, res.statusCode, body);

            const { default: handler } = await server.ssrLoadModule(`/api/${endpoint}.ts`);
            await handler(req, res);
          } catch (error) {
            server.ssrFixStacktrace(error);
            console.error(error);
            if (!res.headersSent) json(res, 500, { error: 'Local API failed. Check the terminal.' });
            else res.end();
          }
        });
      }
    }]
  });
  try { await vite.listen(); }
  catch (error) { await vite.close(); throw error; }
  return vite;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    installDevDnsFallback();
    const server = await startFullDev();
    server.printUrls();
    console.log('  Dashboard: http://localhost:3000/dashboard');
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, async () => { await server.close(); process.exit(0); });
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
