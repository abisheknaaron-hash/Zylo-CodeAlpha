const fs = require('fs');
const path = require('path');

const source = __dirname;
const output = path.join(source, 'dist');
const apiBase = String(process.env.ZYLO_API_BASE_URL || '').trim().replace(/\/+$/, '');

if (process.env.VERCEL === '1' && !apiBase) {
  throw Error('Set ZYLO_API_BASE_URL in the Vercel project environment.');
}

if (apiBase) {
  let url;
  try {
    url = new URL(apiBase);
  } catch {
    throw Error('ZYLO_API_BASE_URL must be an absolute HTTPS origin.');
  }
  if (url.protocol !== 'https:' || url.origin !== apiBase || url.pathname !== '/' || url.search || url.hash) {
    throw Error('ZYLO_API_BASE_URL must be an HTTPS origin without a path.');
  }
}

if (path.resolve(output) !== path.join(source, 'dist')) {
  throw Error('Unexpected frontend build output path.');
}
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
  if (['dist', 'node_modules', 'package.json', 'package-lock.json', 'build.js'].includes(entry.name)) continue;
  fs.cpSync(path.join(source, entry.name), path.join(output, entry.name), { recursive: true });
}
const indexPath = path.join(output, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
const cspConnectDirective = "connect-src 'self';";
if (apiBase) {
  if (!index.includes(cspConnectDirective)) throw Error('Could not configure the frontend Content Security Policy.');
  index = index.replace(cspConnectDirective, `connect-src 'self' ${new URL(apiBase).origin};`);
  fs.writeFileSync(indexPath, index);
}
fs.writeFileSync(
  path.join(output, 'api-config.js'),
  `globalThis.ZYLO_API_BASE_URL = ${JSON.stringify(apiBase)};\n`
);
console.log(`Frontend built to dist; API origin ${apiBase ? 'configured' : 'same-origin'}.`);
