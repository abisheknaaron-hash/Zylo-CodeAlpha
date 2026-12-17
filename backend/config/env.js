const path = require('path');
const dotenv = require('dotenv');

const backendDir = path.resolve(__dirname, '..');
const configuredPath = process.env.ZYLO_ENV_FILE;
const envPath = configuredPath
  ? (path.isAbsolute(configuredPath) ? configuredPath : path.resolve(backendDir, configuredPath))
  : path.join(backendDir, '.env');

dotenv.config({ path: envPath });

module.exports = { envPath };
