const test = require('node:test');
const assert = require('node:assert/strict');

Object.assign(process.env, {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://zylo:test@127.0.0.1:1/zylo',
  JWT_SECRET: 'production-config-test-secret-0123456789',
  FRONTEND_ORIGIN: 'https://store.example.test',
  TRUST_PROXY: '1'
});

const app = require('../server');
const db = require('../db');
let productionServer;
let poolClosed=false;
test.after(async () => {
  if(productionServer?.listening)await new Promise(resolve=>productionServer.close(resolve));
  if(!poolClosed){poolClosed=true;await db.close();}
});

test('production migration entry point refuses the local integer migration set', async () => {
  await assert.rejects(db.migrate(), /Production migrations are disabled/);
});

test('production CORS allows only configured frontend origin', async t => {
  const server = productionServer = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const preflight = await fetch(`${base}/api/orders`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://store.example.test',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type'
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://store.example.test');
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/i);

  const allowed = await fetch(`${base}/api/not-a-route`, {
    headers: { Origin: 'https://store.example.test' }
  });
  assert.equal(allowed.status, 404);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://store.example.test');

  const rejected = await fetch(`${base}/api/not-a-route`, {
    headers: { Origin: 'https://untrusted.example.test' }
  });
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get('access-control-allow-origin'), null);

  const malformedId = await fetch(`${base}/api/products/not-a-uuid`);
  assert.equal(malformedId.status, 400);
  assert.equal((await malformedId.json()).message, 'Invalid id');
});
