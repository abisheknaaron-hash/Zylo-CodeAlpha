require('./config/env');
const EXPECTED_DATABASE_HOST = 'aws-1-ap-southeast-1.pooler.supabase.com';
if (process.env.NODE_ENV !== 'production') {
  throw Error('Admin provisioning requires NODE_ENV=production.');
}
if (!process.env.DATABASE_URL) {
  throw Error('Admin provisioning requires DATABASE_URL.');
}
let configuredDatabaseHost;
try {
  configuredDatabaseHost = new URL(process.env.DATABASE_URL).hostname.toLowerCase();
} catch {
  throw Error('DATABASE_URL is invalid.');
}
if (configuredDatabaseHost !== EXPECTED_DATABASE_HOST) {
  throw Error('Admin provisioning is restricted to the configured production database host.');
}
let expectedProjectRef;

try {
  const supabaseUrl = new URL(process.env.SUPABASE_URL);
  const projectHostSuffix = '.supabase.co';
  const projectRef = supabaseUrl.hostname.endsWith(projectHostSuffix)
    ? supabaseUrl.hostname.slice(0, -projectHostSuffix.length)
    : '';

  if (supabaseUrl.protocol !== 'https:' ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(projectRef) ||
      supabaseUrl.username || supabaseUrl.password || supabaseUrl.port ||
      supabaseUrl.pathname !== '/' || supabaseUrl.search || supabaseUrl.hash) throw Error();

  expectedProjectRef = projectRef;
} catch {
  throw Error('A valid production SUPABASE_URL is required.');
}

const expectedDatabaseUsername = `postgres.${expectedProjectRef}`;

if (new URL(process.env.DATABASE_URL).username !== expectedDatabaseUsername) {
  throw Error('Admin provisioning stopped: database project identity mismatch.');
}	
const bcrypt = require('bcryptjs');
const db = require('./db');

async function provisionAdmin() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
    throw Error('Set a valid ADMIN_EMAIL before provisioning.');
  }
  const passwordBytes = Buffer.byteLength(password, 'utf8');
  if (passwordBytes < 14 || passwordBytes > 72) {
    throw Error('ADMIN_PASSWORD must be between 14 and 72 UTF-8 bytes.');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  return db.tx(async run => {
    const matches = await run('select id,role from users where lower(email)=lower($1) for update', [email]);
    if (matches.length > 1) {
      throw Error('Multiple accounts match that email; provisioning was stopped.');
    }
    const existing = matches[0];
    if (existing && existing.role !== 'admin') {
      throw Error('That email belongs to a non-admin account; choose a separate admin email.');
    }
    if (existing) {
      await run('update users set password_hash=$1,updated_at=now() where id=$2', [passwordHash, existing.id]);
      return 'updated';
    }
    await run("insert into users(name,email,password_hash,role) values('ZYLO Admin',$1,$2,'admin')", [email, passwordHash]);
    return 'created';
  });
}

if (require.main === module) {
  provisionAdmin()
    .then(action => console.log(`Administrator account ${action}.`))
    .catch(() => {
      console.error('Administrator provisioning failed. Check the sanitized PostgreSQL error log.');
      process.exitCode = 1;
    })
    .finally(() => db.close());
}

module.exports = provisionAdmin;
