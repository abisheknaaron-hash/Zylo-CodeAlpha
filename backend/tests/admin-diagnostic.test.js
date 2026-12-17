const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { registerAdminDiagnostic, ROUTE, EXPECTED_DATABASE_HOST } = require('../admin-diagnostic');
const createReadOnlyRunner = require('../db-read-only');

const token = 'test-only-diagnostic-token-that-is-not-a-secret-0123456789';
const email = 'proposed-admin@local-test.invalid';
const poolerUsername = 'postgres.zylo-production-ref';

function settings(overrides = {}) {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: `postgresql://${encodeURIComponent(poolerUsername)}@${EXPECTED_DATABASE_HOST}/testdb`,
    JWT_SECRET: 'separate-test-jwt-secret-not-used-as-diagnostic-token',
    ZYLO_ADMIN_DIAGNOSTIC_TOKEN: token,
    ZYLO_ADMIN_DIAGNOSTIC_EMAIL: email,
    ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME: poolerUsername,
    ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    ...overrides
  };
}

function defaultRows() {
  return [
    { column_name: 'id', data_type: 'uuid', column_default: 'gen_random_uuid()' },
    { column_name: 'is_active', data_type: 'boolean', column_default: 'true' },
    { column_name: 'created_at', data_type: 'timestamp with time zone', column_default: 'now()' },
    { column_name: 'updated_at', data_type: 'timestamp with time zone', column_default: 'CURRENT_TIMESTAMP' }
  ];
}

function makeDb({ role = null, matchCount = role ? 1 : 0, columns = defaultRows(), failWith = null } = {}) {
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
          has_customer: role === 'customer'
        }];
      }
      return columns;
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

test('classification uses configured email only and returns sanitized booleans', async t => {
  for (const [role, expected] of [[null, 'no account'], ['admin', 'admin'], ['customer', 'customer']]) {
    const db = makeDb({ role });
    const app = await makeServer({ db });
    t.after(() => new Promise(resolve => app.server.close(resolve)));
    const response = await app.call(
      { 'x-zylo-admin-diagnostic-token': token },
      { email: 'attacker-chosen@elsewhere.invalid' }
    );
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.data.accountType, expected);
    assert.deepEqual(payload.data.defaults, {
      uuidGenerationDefault: true,
      isActiveDefaultsTrue: true,
      createdAtTimestampDefault: true,
      updatedAtTimestampDefault: true
    });
    assert.ok(Object.values(payload.data.defaults).every(value => typeof value === 'boolean'));
    assert.equal(JSON.stringify(payload).includes(email), false);
    assert.equal(JSON.stringify(payload).includes(token), false);
    assert.equal(db.calls.length, 2);
    assert.match(db.calls[0].sql, /where lower\(email\)=lower\(\$1\)/i);
    assert.deepEqual(db.calls[0].params, [email]);
    assert.deepEqual(db.calls[1].params, [['id', 'is_active', 'created_at', 'updated_at']]);
    assert.ok(db.calls.every(call => /^\s*select\b/i.test(call.sql)));
  }
});

test('multiple case-insensitive account matches fail closed without returning records', async t => {
  const db = makeDb({ role: 'admin', matchCount: 2 });
  const logs = [];
  const app = await makeServer({ db, logger: { error: message => logs.push(message) } });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  assert.equal(response.status, 503);
  const text = JSON.stringify(await response.json());
  assert.deepEqual(JSON.parse(text), { success: false, message: 'Diagnostic unavailable' });
  assert.equal(text.includes(email), false);
  assert.deepEqual(logs, ['Admin diagnostic failed code=unknown']);
});

test('schema defaults that do not meet the expected values are reported as false booleans', async t => {
  const columns = defaultRows().map(row => row.column_name === 'is_active' ? { ...row, column_default: 'false' } : row);
  const app = await makeServer({ db: makeDb({ columns }) });
  t.after(() => new Promise(resolve => app.server.close(resolve)));
  const response = await app.call({ 'x-zylo-admin-diagnostic-token': token });
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.equal(data.defaults.isActiveDefaultsTrue, false);
  assert.ok(Object.values(data.defaults).every(value => typeof value === 'boolean'));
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
