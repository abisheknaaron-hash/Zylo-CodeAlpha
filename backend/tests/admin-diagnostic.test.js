const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcryptjs');
const { registerAdminDiagnostic, ROUTE, EXPECTED_DATABASE_HOST } = require('../admin-diagnostic');
const createReadOnlyRunner = require('../db-read-only');

const token = 'test-only-diagnostic-token-that-is-not-a-secret-0123456789';
const email = 'proposed-admin@local-test.invalid';
const password = 'test-only-admin-password';
const passwordHash = bcrypt.hashSync(password, 4);
const poolerUsername = 'postgres.zylo-production-ref';

function settings(overrides = {}) {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: `postgresql://${encodeURIComponent(poolerUsername)}@${EXPECTED_DATABASE_HOST}/testdb`,
    JWT_SECRET: 'separate-test-jwt-secret-not-used-as-diagnostic-token',
    ZYLO_ADMIN_DIAGNOSTIC_TOKEN: token,
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD: password,
    ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME: poolerUsername,
    ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    ...overrides
  };
}

function makeDb({ role = null, matchCount = role ? 1 : 0, isActive = true, hash = passwordHash, failWith = null } = {}) {
  const calls = [];
  return {
    calls,
    readOnly: async fn => fn(async (sql, params) => {
      calls.push({ sql, params });
      if (failWith) throw failWith;
      if (sql.includes('from public.users')) {
        return [{
          match_count: matchCount,
          has_admin: role === 'admin',
          is_active: isActive,
          password_hash: matchCount === 1 ? hash : null
        }];
      }
      throw Error('Unexpected diagnostic query');
    })
  };
}

async function makeServer({ env = settings(), db = makeDb(), logger = { error() {} }, now = Date.now } = {}) {
  const app = express();
  const registered = registerAdminDiagnostic(app, { db, env, logger, now });
  app.use('/api', (_req, res) => res.status(404).json({ success: false, message: 'API route not found' }));
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    registered,
    server,
    db,
    call: (headers = {}, body) => fetch(`${base}${ROUTE}`, {
      method: 'POST',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {})
    })
  };
}

test('diagnostic route is disabled when any required environment setting is missing', async t => {
  const env = settings();
  delete env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN;
  const app = await makeServer({ env });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, false);
  assert.equal((await app.call()).status, 404);
});

test('diagnostic route is disabled if existing admin credentials are missing', async t => {
  for (const key of ['ADMIN_EMAIL', 'ADMIN_PASSWORD']) {
    const env = settings();
    delete env[key];
    const app = await makeServer({ env });
    t.after(() => new Promise(resolve => app.server.close(resolve)));
    assert.equal(app.registered, false);
    assert.equal((await app.call()).status, 404);
  }
});

test('diagnostic route is disabled if its token reuses JWT_SECRET', async t => {
  const shared = 'same-test-value-for-both-secrets-not-allowed-123456';
  const env = settings({ JWT_SECRET: shared, ZYLO_ADMIN_DIAGNOSTIC_TOKEN: shared });
  const app = await makeServer({ env });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, false);
  assert.equal((await app.call()).status, 404);
});

test('invalid diagnostic token is rejected without a database query', async t => {
  const db = makeDb();
  const app = await makeServer({ db });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': 'invalid-token' });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { success: false, message: 'Diagnostic unavailable' });
  assert.equal(db.calls.length, 0);
});

test('missing diagnostic token is rejected without querying or returning sensitive information', async t => {
  const db = makeDb();
  const app = await makeServer({ db });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call();
  const body = await response.text();
  assert.equal(response.status, 401);
  assert.deepEqual(JSON.parse(body), { success: false, message: 'Diagnostic unavailable' });
  for (const sensitiveValue of [email, password, passwordHash, token]) {
    assert.equal(body.includes(sensitiveValue), false);
  }
  assert.equal(db.calls.length, 0);
});

test('expired diagnostic is rejected without a database query', async t => {
  const db = makeDb();
  const app = await makeServer({ env: settings({ ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT: new Date(Date.now() - 1000).toISOString() }), db });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, false);
  assert.equal((await app.call({ 'x-zylo-admin-diagnostic-token': token })).status, 404);
  assert.equal(db.calls.length, 0);
});

test('expiry window over fifteen minutes is disabled at registration and cannot activate later', async t => {
  const db = makeDb();
  let clock = Date.now();
  const env = settings({ ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT: new Date(clock + 16 * 60 * 1000).toISOString() });
  const app = await makeServer({ env, db, now: () => clock });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, false);
  clock += 2 * 60 * 1000;
  assert.equal((await app.call({ 'x-zylo-admin-diagnostic-token': token })).status, 404);
  assert.equal(db.calls.length, 0);
});

test('diagnostic expires after a valid registration window elapses', async t => {
  const db = makeDb();
  const registeredAt = Date.now();
  const expiry = registeredAt + 60 * 1000;
  let clock = registeredAt;
  const app = await makeServer({ env: settings({ ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT: new Date(expiry).toISOString() }), db, now: () => clock });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, true);
  clock = expiry;
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  assert.equal(response.status, 410);
  assert.equal(db.calls.length, 0);
});

test('unexpected database hostname is rejected before querying', async t => {
  const db = makeDb();
  const env = settings({ DATABASE_URL: `postgresql://${encodeURIComponent(poolerUsername)}@wrong.example.test/db` });
  const app = await makeServer({ env, db });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { success: false, message: 'Diagnostic unavailable' });
  assert.equal(db.calls.length, 0);
});

test('missing expected project identity configuration disables the route', async t => {
  const env = settings();
  delete env.ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME;
  const app = await makeServer({ env });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, false);
  assert.equal((await app.call()).status, 404);
});

test('another Supabase project on the same regional pooler hostname is rejected', async t => {
  const db = makeDb();
  const otherProjectUsername = 'postgres.different-project-ref';
  const env = settings({
    DATABASE_URL: `postgresql://${encodeURIComponent(otherProjectUsername)}@${EXPECTED_DATABASE_HOST}/testdb`
  });
  const app = await makeServer({ env, db });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { success: false, message: 'Diagnostic unavailable' });
  assert.equal(db.calls.length, 0);
});

test('invalid project identity is rejected without exposing connection details', async t => {
  const db = makeDb();
  const env = settings({ ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME: 'unqualified-user' });
  const app = await makeServer({ env, db });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  assert.equal(app.registered, false);
  assert.equal((await app.call()).status, 404);
  assert.equal(db.calls.length, 0);
});

test('diagnostic uses configured email and password only and returns four safe fields', async t => {
  for (const [role, matchCount, isActive, expectedAdmin, expectedActive, expectedPassword] of [
    [null, 0, false, false, false, false],
    ['admin', 1, true, true, true, true],
    ['customer', 1, true, false, true, true],
    ['admin', 1, false, true, false, true],
    ['admin', 1, true, true, true, false]
  ]) {
    const db = makeDb({ role, matchCount, isActive, hash: expectedPassword ? passwordHash : bcrypt.hashSync('different-test-password', 4) });
    const app = await makeServer({ db });
    t.after(() => new Promise(resolve => app.server.close(resolve)));
    const response = await app.call(
      { 'x-zylo-admin-diagnostic-token': token },
      { email: 'attacker-chosen@elsewhere.invalid', password: 'attacker-chosen-password' }
    );
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.deepEqual(payload.data, {
      matchCount,
      hasAdminRole: expectedAdmin,
      isActive: expectedActive,
      passwordMatches: expectedPassword
    });
    assert.deepEqual(Object.keys(payload.data).sort(), ['hasAdminRole', 'isActive', 'matchCount', 'passwordMatches']);
    assert.equal(JSON.stringify(payload).includes(email), false);
    assert.equal(JSON.stringify(payload).includes(token), false);
    assert.equal(JSON.stringify(payload).includes(password), false);
    assert.equal(JSON.stringify(payload).includes(passwordHash), false);
    assert.equal(db.calls.length, 1);
    assert.match(db.calls[0].sql, /where lower\(email\)=lower\(\$1\)/i);
    assert.deepEqual(db.calls[0].params, [email]);
    assert.match(db.calls[0].sql, /^\s*with\s+matches\s+as\s*\(\s*select\b/i);
    assert.doesNotMatch(db.calls[0].sql, /\b(insert|update|delete|merge|alter|drop|truncate)\b/i);
  }
});

test('multiple case-insensitive account matches report only the count and fail closed on account checks', async t => {
  const db = makeDb({ role: 'admin', matchCount: 2 });
  const logs = [];
  const app = await makeServer({ db, logger: { error: message => logs.push(message) } });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  assert.equal(response.status, 200);
  const text = JSON.stringify(await response.json());
  assert.deepEqual(JSON.parse(text).data, { matchCount: 2, hasAdminRole: false, isActive: false, passwordMatches: false });
  assert.equal(text.includes(email), false);
  assert.deepEqual(logs, []);
});

test('sensitive database failures return generic output and sanitized logs', async t => {
  const logs = [];
  const db = makeDb({ failWith: Object.assign(new Error(`${email} password_hash=private host=private`), { code: '23505' }) });
  const app = await makeServer({ db, logger: { error: message => logs.push(message) } });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  const responseText = JSON.stringify(await response.json());
  assert.equal(response.status, 503);
  assert.equal(responseText.includes(email), false);
  assert.equal(responseText.includes('private'), false);
  assert.deepEqual(logs, ['Admin diagnostic failed code=23505']);
});

test('diagnostic is rate limited after five requests in the window', async t => {
  const app = await makeServer();
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    statuses.push((await app.call({ 'x-zylo-admin-diagnostic-token': token })).status);
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
});

test('PostgreSQL diagnostic transaction begins read-only and always rolls back', async () => {
  const statements = [];
  let released = 0;
  const client = {
    query: async (sql, params) => {
      statements.push({ sql, params });
      return { rows: [] };
    },
    release: () => { released += 1; }
  };
  const readOnly = createReadOnlyRunner({ connect: async () => client });
  await readOnly(async run => {
    await run('select $1::text value', ['safe']);
    return 'complete';
  });
  assert.deepEqual(statements.map(item => item.sql), ['BEGIN READ ONLY', 'select $1::text value', 'ROLLBACK']);
  assert.deepEqual(statements[1].params, ['safe']);
  assert.equal(released, 1);

  statements.length = 0;
  await assert.rejects(readOnly(async () => { throw Object.assign(new Error('private failure'), { code: 'XX000' }); }), /private failure/);
  assert.deepEqual(statements.map(item => item.sql), ['BEGIN READ ONLY', 'ROLLBACK']);
  assert.equal(released, 2);
});
