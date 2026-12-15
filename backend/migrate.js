const db = require('./db');

db.migrate()
  .then(migrations => {
    if (migrations.length) console.log(`Applied migrations: ${migrations.join(', ')}`);
    else console.log('Database schema is up to date.');
  })
  .catch(error => {
    console.error('Database migration failed', error.code || 'unknown');
    process.exitCode = 1;
  })
  .finally(() => db.close());
