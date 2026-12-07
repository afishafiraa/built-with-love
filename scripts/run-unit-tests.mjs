import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

// `dev-full.test.mjs` boots a live Vite SSR server and runs via `npm run test:dev-full`.
const EXCLUDED = new Set(['dev-full.test.mjs']);

const testFiles = readdirSync('scripts')
  .filter(name => name.endsWith('.test.mjs') && !EXCLUDED.has(name))
  .sort()
  .map(name => join('scripts', name));

execFileSync(
  process.execPath,
  ['--experimental-strip-types', '--test', ...testFiles],
  { stdio: 'inherit' }
);
