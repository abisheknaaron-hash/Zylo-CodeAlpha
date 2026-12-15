const fs = require('fs');
const { X509Certificate } = require('crypto');
const path = require('path');

module.exports = (caPath = process.env.PGSSLROOTCERT) => {
  const ssl = { rejectUnauthorized: true };
  if (!caPath) return ssl;
  if (!path.isAbsolute(caPath)) {
    throw Error('PGSSLROOTCERT must be an absolute path to a trusted CA certificate.');
  }

  try {
    const ca = fs.readFileSync(caPath, 'utf8');
    if (!new X509Certificate(ca).ca) throw Error();
    return { ...ssl, ca };
  } catch {
    throw Error('PGSSLROOTCERT must point to a readable PEM-encoded CA certificate.');
  }
};
