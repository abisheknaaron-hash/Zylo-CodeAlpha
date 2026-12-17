const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');

const ROUTE = '/api/internal/admin-account-diagnostic';
const EXPECTED_DATABASE_HOST = 'aws-1-ap-southeast-1.pooler.supabase.com';
const MAX_WINDOW_MS = 15 * 60 * 1000;
const EMAIL = /^\S+@\S+\.\S+$/;
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const SUPABASE_POOLER_USERNAME = /^postgres\.[A-Za-z0-9_-]+$/;
const UUID_DEFAULT = /(?:gen_random_uuid|uuid_generate_v[1-8]|uuidv[47])\s*\(/i;
const CURRENT_TIMESTAMP_DEFAULT = /(?:now\s*\(\)|current_timestamp|transaction_timestamp\s*\(\)|statement_timestamp\s*\(\)|clock_timestamp\s*\(\))/i;

function hasCompleteConfiguration(env, registeredAt) {
  const expiresAt = typeof env.ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT === 'string'
    ? Date.parse(env.ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT)
    : NaN;
  return env.NODE_ENV === 'production' &&
    typeof env.DATABASE_URL === 'string' && env.DATABASE_URL.length > 0 &&
    typeof env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN === 'string' &&
    Buffer.byteLength(env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN, 'utf8') >= 32 &&
    Buffer.byteLength(env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN, 'utf8') <= 256 &&
    /^[A-Za-z0-9_-]+$/.test(env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN) &&
    typeof env.JWT_SECRET === 'string' && env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN !== env.JWT_SECRET &&
    typeof env.ZYLO_ADMIN_DIAGNOSTIC_EMAIL === 'string' &&
    env.ZYLO_ADMIN_DIAGNOSTIC_EMAIL.trim().length <= 254 &&
    EMAIL.test(env.ZYLO_ADMIN_DIAGNOSTIC_EMAIL.trim()) &&
    typeof env.ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME === 'string' &&
    SUPABASE_POOLER_USERNAME.test(env.ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME) &&
    typeof env.ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT === 'string' &&
    UTC_TIMESTAMP.test(env.ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT) &&
    Number.isFinite(expiresAt) && expiresAt > registeredAt && expiresAt - registeredAt <= MAX_WINDOW_MS;
}

function databaseTargetMatches(connectionString, expectedUsername) {
  try {
    const url = new URL(connectionString);
    const actualUsername = decodeURIComponent(url.username);
    return ['postgres:', 'postgresql:'].includes(url.protocol) &&
      url.hostname.toLowerCase() === EXPECTED_DATABASE_HOST &&
      typeof expectedUsername === 'string' && SUPABASE_POOLER_USERNAME.test(expectedUsername) &&
      actualUsername === expectedUsername;
  } catch {
    return false;
  }
}

function suppliedTokenMatches(expected, supplied) {
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const suppliedDigest = crypto.createHash('sha256')
    .update(typeof supplied === 'string' ? supplied : '', 'utf8')
    .digest();
  return crypto.timingSafeEqual(expectedDigest, suppliedDigest);
}

function parseBooleanDefault(value) {
  return typeof value === 'string' && value
    .replace(/[()]/g, '')
    .replace(/::(?:pg_catalog\.)?boolean/ig, '')
    .replace(/'/g, '')
    .trim()
    .toLowerCase() === 'true';
}

function schemaDefaults(rows) {
  const columns = new Map(rows.map(row => [row.column_name, row]));
  const id = columns.get('id');
  const active = columns.get('is_active');
  const created = columns.get('created_at');
  const updated = columns.get('updated_at');
  if (!id || !active || !created || !updated || id.data_type !== 'uuid' || active.data_type !== 'boolean' ||
      !String(created.data_type).startsWith('timestamp') || !String(updated.data_type).startsWith('timestamp')) {
    throw Error('Invalid diagnostic schema');
  }
  return {
    uuidGenerationDefault: typeof id.column_default === 'string' && UUID_DEFAULT.test(id.column_default),
    isActiveDefaultsTrue: parseBooleanDefault(active.column_default),
    createdAtTimestampDefault: typeof created.column_default === 'string' && CURRENT_TIMESTAMP_DEFAULT.test(created.column_default),
    updatedAtTimestampDefault: typeof updated.column_default === 'string' && CURRENT_TIMESTAMP_DEFAULT.test(updated.column_default)
  };
}

function accountType(row) {
  if (!row || !Number.isInteger(Number(row.match_count)) || Number(row.match_count) < 0) {
    throw Error('Invalid diagnostic account result');
  }
  if (Number(row.match_count) > 1) throw Error('Ambiguous diagnostic account result');
  if (Number(row.match_count) === 0 && row.has_admin === false && row.has_customer === false) return 'no account';
  if (Number(row.match_count) === 1 && row.has_admin === true && row.has_customer === false) return 'admin';
  if (Number(row.match_count) === 1 && row.has_admin === false && row.has_customer === true) return 'customer';
  throw Error('Invalid diagnostic account result');
}

function registerAdminDiagnostic(app, { db, env = process.env, logger = console, now = Date.now } = {}) {
  const registeredAt = now();
  if (!db || typeof db.readOnly !== 'function' || !hasCompleteConfiguration(env, registeredAt)) return false;

  const token = env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN;
  const targetEmail = env.ZYLO_ADMIN_DIAGNOSTIC_EMAIL.trim().toLowerCase();
  const expiresAt = Date.parse(env.ZYLO_ADMIN_DIAGNOSTIC_EXPIRES_AT);
  const expectedUsername = env.ZYLO_ADMIN_DIAGNOSTIC_DB_USERNAME;
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ success: false, message: 'Diagnostic unavailable' })
  });

  app.post(ROUTE, limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!suppliedTokenMatches(token, req.get('x-zylo-admin-diagnostic-token'))) {
      return res.status(401).json({ success: false, message: 'Diagnostic unavailable' });
    }
    const remaining = expiresAt - now();
    if (remaining <= 0 || remaining > MAX_WINDOW_MS) {
      return res.status(410).json({ success: false, message: 'Diagnostic unavailable' });
    }
    if (!databaseTargetMatches(env.DATABASE_URL, expectedUsername)) {
      return res.status(503).json({ success: false, message: 'Diagnostic unavailable' });
    }

    try {
      const result = await db.readOnly(async run => {
        const [account] = await run(`select count(*)::int match_count,
          coalesce(bool_or(role='admin'),false) has_admin,
          coalesce(bool_or(role='customer'),false) has_customer
          from public.users where lower(email)=lower($1)`, [targetEmail]);
        const columns = await run(`select column_name,data_type,column_default
          from information_schema.columns
          where table_schema='public' and table_name='users' and column_name=any($1::text[])`,
        [['id', 'is_active', 'created_at', 'updated_at']]);
        return { accountType: accountType(account), defaults: schemaDefaults(columns) };
      });
      return res.status(200).json({ success: true, data: result });
    } catch (error) {
      const code = typeof error?.code === 'string' && /^[A-Z0-9_]+$/.test(error.code) ? error.code : 'unknown';
      logger.error(`Admin diagnostic failed code=${code}`);
      return res.status(503).json({ success: false, message: 'Diagnostic unavailable' });
    }
  });
  return true;
}

module.exports = { registerAdminDiagnostic, ROUTE, EXPECTED_DATABASE_HOST, databaseTargetMatches, schemaDefaults, accountType };
