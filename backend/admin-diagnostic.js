const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');

const ROUTE = '/api/internal/admin-account-diagnostic';
const EXPECTED_DATABASE_HOST = 'aws-1-ap-southeast-1.pooler.supabase.com';
const MAX_WINDOW_MS = 15 * 60 * 1000;
const EMAIL = /^\S+@\S+\.\S+$/;
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const SUPABASE_POOLER_USERNAME = /^postgres\.[A-Za-z0-9_-]+$/;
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
    typeof env.ADMIN_EMAIL === 'string' &&
    env.ADMIN_EMAIL.trim().length <= 254 &&
    EMAIL.test(env.ADMIN_EMAIL.trim()) &&
    typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length > 0 &&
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

function registerAdminDiagnostic(app, { db, env = process.env, logger = console, now = Date.now } = {}) {
  const registeredAt = now();
  if (!db || typeof db.readOnly !== 'function' || !hasCompleteConfiguration(env, registeredAt)) return false;

  const token = env.ZYLO_ADMIN_DIAGNOSTIC_TOKEN;
  const targetEmail = env.ADMIN_EMAIL.trim().toLowerCase();
  const configuredPassword = env.ADMIN_PASSWORD;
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
        const [account] = await run(`with matches as (
          select role,is_active,password_hash from public.users where lower(email)=lower($1)
        )
        select count(*)::int match_count,
          case when count(*)=1 then bool_and(role='admin') else false end has_admin,
          case when count(*)=1 then bool_and(is_active) else false end is_active,
          case when count(*)=1 then min(password_hash) else null end password_hash
          from matches`, [targetEmail]);
        if (!account || !Number.isInteger(Number(account.match_count)) || Number(account.match_count) < 0) {
          throw Error('Invalid diagnostic account result');
        }
        const uniqueMatch = Number(account.match_count) === 1;
        const passwordMatches = uniqueMatch && typeof account.password_hash === 'string'
          ? await bcrypt.compare(configuredPassword, account.password_hash)
          : false;
        return {
          matchCount: Number(account.match_count),
          hasAdminRole: uniqueMatch && account.has_admin === true,
          isActive: uniqueMatch && account.is_active === true,
          passwordMatches
        };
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

module.exports = { registerAdminDiagnostic, ROUTE, EXPECTED_DATABASE_HOST, databaseTargetMatches };
