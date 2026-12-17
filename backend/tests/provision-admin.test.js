const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Module = require('node:module');

const backendDir = path.resolve(__dirname, '..');
const poolerHost = 'aws-1-ap-southeast-1.pooler.supabase.com';
const projectRef = 'fixture-ref';

function runConfiguration(databaseUsername, supabaseUrl) {
  return spawnSync(process.execPath, ['-e', "require('./provision-admin')"], {
    cwd: backendDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DATABASE_URL: `postgresql://${databaseUsername}@${poolerHost}/testdb`,
      SUPABASE_URL: supabaseUrl,
      ADMIN_EMAIL: 'admin@fixture.invalid',
      ADMIN_PASSWORD: 'test-only-fixture-password'
    }
  });
}

test('admin provisioning accepts only a clean HTTPS Supabase project URL', () => {
  for (const url of [
    'http://fixture-ref.supabase.co',
    'https://fixture-ref.example.invalid',
    'https://fixture-ref.supabase.co/path',
    'https://user@fixture-ref.supabase.co'
  ]) {
    const result = runConfiguration('postgres.fixture-ref', url);
    assert.notEqual(result.status, 0, `Unexpectedly accepted ${url}`);
    assert.match(result.stderr, /A valid production SUPABASE_URL is required/);
  }
});

test('admin provisioning stops when the database username project ref does not match', () => {
  const result = runConfiguration('postgres.other-ref', 'https://fixture-ref.supabase.co');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /database project identity mismatch/);
});

test('provisioning refuses customer accounts without update or insert queries', async t => {
  Object.assign(process.env, {
    NODE_ENV: 'production',
    DATABASE_URL: `postgresql://postgres.${projectRef}@${poolerHost}/testdb`,
    SUPABASE_URL: `https://${projectRef}.supabase.co`,
    ADMIN_EMAIL: 'admin@fixture.invalid',
    ADMIN_PASSWORD: 'test-only-fixture-password'
  });

  const dbPath = require.resolve('../db');
  const provisionPath = require.resolve('../provision-admin');
  const originalDbModule = require.cache[dbPath];
  const dbModule = new Module(dbPath);
  const queries = [];
  dbModule.filename = dbPath;
  dbModule.loaded = true;
  dbModule.exports = {
    tx: async callback => callback(async (sql, params) => {
      queries.push({ sql, params });
      return [{ id: 'fixture-customer-id', role: 'customer' }];
    })
  };
  require.cache[dbPath] = dbModule;
  delete require.cache[provisionPath];
  const bcrypt = require('bcryptjs');
  const originalHash = bcrypt.hash;
  bcrypt.hash = async () => 'test-only-password-hash';

  try {
    const provisionAdmin = require('../provision-admin');
    await assert.rejects(provisionAdmin(), /non-admin account/);
    assert.equal(queries.length, 1);
    assert.match(queries[0].sql, /^select id,role from users/);
    assert.doesNotMatch(queries[0].sql, /^\s*(update|insert)\b/i);
  } finally {
    bcrypt.hash = originalHash;
    delete require.cache[provisionPath];
    if (originalDbModule) require.cache[dbPath] = originalDbModule;
    else delete require.cache[dbPath];
  }
});
