const fs = require('node:fs');
const path = require('node:path');

// Use only the primary sources supported by auth-login-mx. Do not combine
// an email override with an unrelated password or a different market file.
function resolvePrimary(env = process.env, read = fs.readFileSync) {
  function pair(email, password) {
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      throw Error('BLOCKED: MX_HOME_PRIMARY_CREDENTIALS_REQUIRED');
    }
    return { email: email.trim(), password };
  }
  for (const prefix of ['SAMSUNG_ACCOUNT', 'MX_SAMSUNG']) {
    const email = env[prefix + '_EMAIL'];
    const password = env[prefix + '_PASSWORD'];
    if (email || password) return pair(email, password);
  }
  for (const name of ['samsung-storefront-user.json', 'mx-storefront-user.json']) {
    try {
      const data = JSON.parse(read(path.resolve('playwright/.auth', name), 'utf8'));
      return pair(data.email, data.password);
    } catch (error) {
      if (error.code !== 'ENOENT') throw Error('BLOCKED: MX_HOME_PRIMARY_CREDENTIALS_REQUIRED');
    }
  }
  throw Error('BLOCKED: MX_HOME_PRIMARY_CREDENTIALS_REQUIRED');
}
module.exports = { resolvePrimary };
