require('../config/env');
if (!process.env.DATABASE_URL) {
  console.error('Schema inspection requires DATABASE_URL; local PGlite inspection is disabled.');
  process.exit(2);
}
let target;
try { target = new URL(process.env.DATABASE_URL); }
catch {
  console.error('Schema inspection requires a valid Supabase PostgreSQL URL.');
  process.exit(2);
}
if (!['postgres:', 'postgresql:'].includes(target.protocol) || !/(^|\.)supabase\.(com|co)$/i.test(target.hostname)) {
  console.error('Schema inspection is restricted to a Supabase PostgreSQL host.');
  process.exit(2);
}
const db = require('../db');

async function inspectSchema() {
  const columns = await db.query(`select c.table_name,c.column_name,c.data_type,c.udt_name,
      c.is_nullable,c.column_default
    from information_schema.columns c
    where c.table_schema='public'
    order by c.table_name,c.ordinal_position`);
  const constraints = await db.query(`select ns.nspname table_schema,local_rel.relname table_name,
      con.conname constraint_name,
      case con.contype when 'p' then 'PRIMARY KEY' when 'f' then 'FOREIGN KEY'
        when 'u' then 'UNIQUE' when 'c' then 'CHECK' when 'x' then 'EXCLUSION' end constraint_type,
      array(select local_att.attname from unnest(con.conkey) with ordinality key(attnum,ord)
        join pg_attribute local_att on local_att.attrelid=con.conrelid and local_att.attnum=key.attnum order by key.ord) columns,
      case when con.confrelid=0 then null else foreign_ns.nspname end foreign_schema,
      case when con.confrelid=0 then null else foreign_rel.relname end foreign_table,
      array(select foreign_att.attname from unnest(con.confkey) with ordinality key(attnum,ord)
        join pg_attribute foreign_att on foreign_att.attrelid=con.confrelid and foreign_att.attnum=key.attnum order by key.ord) foreign_columns,
      pg_get_constraintdef(con.oid) definition
    from pg_constraint con
    join pg_class local_rel on local_rel.oid=con.conrelid
    join pg_namespace ns on ns.oid=local_rel.relnamespace
    left join pg_class foreign_rel on foreign_rel.oid=con.confrelid
    left join pg_namespace foreign_ns on foreign_ns.oid=foreign_rel.relnamespace
    where ns.nspname='public' and con.contype in ('p','f','u','c','x')
    order by local_rel.relname,con.conname`);
  process.stdout.write(`${JSON.stringify({columns,constraints},null,2)}\n`);
}

inspectSchema().catch(error=>{
  console.error('Schema inspection failed:',error.code||'unknown');
  process.exitCode=1;
}).finally(()=>db.close());
