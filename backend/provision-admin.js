require('dotenv').config();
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
    const [existing] = await run('select id,role from users where email=$1 for update', [email]);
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
    .catch(error => {
      console.error('Administrator provisioning failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => db.close());
}

module.exports = provisionAdmin;
