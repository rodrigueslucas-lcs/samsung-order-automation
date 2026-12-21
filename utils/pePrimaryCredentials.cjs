const fs = require('node:fs');
const path = require('node:path');
const authDir = path.resolve('playwright/.auth');
const localCredentialsFile = [
  path.join(authDir, "samsung-storefront-user.json"),
  path.join(authDir, "mx-storefront-user.json"),
  path.join(authDir, "pe-storefront-user.json"),
].find((candidate) => fs.existsSync(candidate)) || path.join(authDir, "samsung-storefront-user.json");

function readLocalCredentials() {
  if (!fs.existsSync(localCredentialsFile)) return {};
  const credentials = JSON.parse(fs.readFileSync(localCredentialsFile, "utf8"));
  return {
    email: String(credentials.email || "").trim(),
    password: String(credentials.password || ""),
  };
}

function resolveRuntimeCredentials() {
  const local = readLocalCredentials();
  const email = process.env.SAMSUNG_ACCOUNT_EMAIL?.trim() || process.env.PE_SAMSUNG_EMAIL?.trim() || local.email;
  const password = process.env.SAMSUNG_ACCOUNT_PASSWORD || process.env.PE_SAMSUNG_PASSWORD || local.password;
  if (!email || !password) {
    throw new Error(
      "Global Samsung Account credentials were not found. Configure SAMSUNG_ACCOUNT_EMAIL/SAMSUNG_ACCOUNT_PASSWORD or the ignored playwright/.auth/samsung-storefront-user.json once."
    );
  }
  return { email, password };
}

module.exports = { resolveRuntimeCredentials };
