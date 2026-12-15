const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { rootCertificates } = require('node:tls');
const postgresSsl = require('../postgres-ssl');

test('PostgreSQL TLS always verifies certificates and loads an optional trusted CA', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zylo-postgres-ca-'));
  const caPath = path.join(directory, 'trusted-ca.pem');
  const ca = rootCertificates[0];
  fs.writeFileSync(caPath, ca);

  try {
    const ssl = postgresSsl(caPath);
    assert.equal(ssl.rejectUnauthorized, true);
    assert.equal(ssl.ca, ca);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('PostgreSQL TLS rejects invalid or unreadable CA configuration', () => {
  assert.throws(() => postgresSsl('relative-ca.pem'), /absolute path/);
  assert.throws(() => postgresSsl(path.join(os.tmpdir(), 'zylo-missing-ca.pem')), /readable PEM-encoded CA/);
});

test('PostgreSQL TLS verifies the provider chain when no custom CA is configured', () => {
  assert.deepEqual(postgresSsl(''), { rejectUnauthorized: true });
});
