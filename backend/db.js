require('./config/env');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const postgresSsl = require('./postgres-ssl');

const migrationDir = path.join(__dirname, 'database');
let query;
let tx;
let migrate;
let close;

const migrationFiles = () => fs.readdirSync(migrationDir)
  .filter(file => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
  .sort();

if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  let connectionUrl;
  try {
    connectionUrl = new URL(process.env.DATABASE_URL);
  } catch {
    throw Error('DATABASE_URL must be a PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(connectionUrl.protocol)) {
    throw Error('DATABASE_URL must use the PostgreSQL protocol.');
  }
  const sslMode = connectionUrl.searchParams.get('sslmode')?.toLowerCase();
  if (sslMode && !['require', 'verify-ca', 'verify-full'].includes(sslMode)) {
    throw Error('DATABASE_URL must require TLS; use sslmode=require or stronger.');
  }
  for (const key of connectionUrl.searchParams.keys()) {
    if (/^ssl/i.test(key) && key.toLowerCase() !== 'sslmode') {
      throw Error('Configure TLS using sslmode only; custom SSL URL options are unsupported.');
    }
  }
  connectionUrl.searchParams.delete('sslmode');
  const databaseHost = connectionUrl.hostname;
  const logDatabaseError = error => {
    console.error(`PostgreSQL request failed host=${databaseHost} code=${error.code || 'unknown'}`);
  };
  const pool = new Pool({
    connectionString: connectionUrl.toString(),
    ssl: postgresSsl(),
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });
  pool.on('error', logDatabaseError);
  query = async (sql, params) => {
    try {
      return (await pool.query(sql, params)).rows;
    } catch (error) {
      logDatabaseError(error);
      throw error;
    }
  };
  tx = async fn => {
    let client;
    try {
      client = await pool.connect();
      await client.query('begin');
      const result = await fn(async (sql, params) => (await client.query(sql, params)).rows);
      await client.query('commit');
      return result;
    } catch (error) {
      logDatabaseError(error);
      if (client) {
        try {
          await client.query('rollback');
        } catch {
          // Preserve the original transaction error.
        }
      }
      throw error;
    } finally {
      client?.release();
    }
  };
  migrate = async () => {
    if (process.env.NODE_ENV === 'production') {
      throw Error('Production migrations are disabled in this application. Inspect the live schema and use an approved, reviewed migration plan.');
    }
    await pool.query(`create table if not exists schema_migrations (
      filename text primary key,
      checksum char(64) not null,
      applied_at timestamptz not null default now()
    )`);
    const appliedNow = [];
    for (const filename of migrationFiles()) {
      const sql = fs.readFileSync(path.join(migrationDir, filename), 'utf8').replace(/\r\n/g, '\n');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      await tx(async run => {
        const [record] = await run('select checksum from schema_migrations where filename=$1', [filename]);
        if (record) {
          if (record.checksum.trim() !== checksum) throw Error(`Applied migration was changed: ${filename}`);
          return;
        }
        await run(sql);
        await run('insert into schema_migrations(filename,checksum) values($1,$2)', [filename, checksum]);
        appliedNow.push(filename);
      });
    }
    return appliedNow;
  };
  close = () => pool.end();
} else {
  if (process.env.NODE_ENV === 'production') throw Error('DATABASE_URL is required in production');
  const { PGlite } = require('@electric-sql/pglite');
  const database = new PGlite(process.env.PGLITE_DIR);
  query = async (sql, params) => (await database.query(sql, params)).rows;
  tx = fn => database.transaction(t => fn(async (sql, params) => (await t.query(sql, params)).rows));
  migrate = async () => {
    await database.exec(`create table if not exists schema_migrations (
      filename text primary key,
      checksum char(64) not null,
      applied_at timestamptz not null default now()
    )`);
    const appliedNow = [];
    for (const filename of migrationFiles()) {
      const sql = fs.readFileSync(path.join(migrationDir, filename), 'utf8').replace(/\r\n/g, '\n');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      const [record] = await query('select checksum from schema_migrations where filename=$1', [filename]);
      if (record) {
        if (record.checksum.trim() !== checksum) throw Error(`Applied migration was changed: ${filename}`);
        continue;
      }
      await database.exec('begin');
      try {
        await database.exec(sql);
        await query('insert into schema_migrations(filename,checksum) values($1,$2)', [filename, checksum]);
        await database.exec('commit');
        appliedNow.push(filename);
      } catch (error) {
        await database.exec('rollback');
        throw error;
      }
    }
    return appliedNow;
  };
  close = () => database.close();
}

module.exports = { query, tx, migrate, close };
