import fs from 'node:fs';
import path from 'node:path';

const rawBackend = (process.env.BACKEND_URL || process.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const target = path.resolve('src/app/core/config/runtime-env.ts');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(
  target,
  `// Auto-generated at build time by scripts/set-env.mjs\nexport const RUNTIME_BACKEND_ORIGIN = ${JSON.stringify(rawBackend)};\n`,
  'utf8'
);
console.log('Configured RUNTIME_BACKEND_ORIGIN:', rawBackend || '(same-origin / dev default)');
