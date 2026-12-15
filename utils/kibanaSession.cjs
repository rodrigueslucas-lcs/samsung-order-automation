const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const os = require('node:os');
const crypto = require('node:crypto');
const { launchConfiguration } = require('./preqa2Browser.cjs');

const ENDPOINT = 'http://127.0.0.1:9224';
const TOTP_CHOICE = /^(?:Autenticação de dois fatores TOTP|TOTP Two-Factor Authentication)$/;
function configuration(env = process.env) {
  let local = {};
  if (!env.KIBANA_URL) {
    try { local = JSON.parse(fs.readFileSync(path.resolve('playwright/.auth/kibana.local.json'), 'utf8')); }
    catch { throw Error('KIBANA_CONFIGURATION_REQUIRED'); }
  }
  const url = new URL(env.KIBANA_URL || local.url);
  const environment = env.KIBANA_ENVIRONMENT || local.environment;
  if (!['S1','S2','S3'].includes(environment) || url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^dashboards-[a-z0-9-]+\.cls-\d+\.cloud\.logs\.services\.[a-z0-9]+\.hana\.ondemand\.com$/.test(url.hostname)) throw Error('KIBANA_APPROVED_ENVIRONMENT_URL_REQUIRED');
  return { environment, origin: url.origin, url: url.origin + '/app/discover', endpoint: ENDPOINT,
    profileDir: path.resolve('playwright/.auth/kibana-profile'), user: env.KIBANA_USER || local.user,
    keepAliveAllowed: local.keepAliveAllowed === true };
}
function claimOperation(config) {
  fs.mkdirSync(config.profileDir, { recursive: true });
  const lock = path.join(config.profileDir, '.operation.lock');
  const ownerFile = path.join(lock, 'owner.json');
  try { fs.mkdirSync(lock); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    let owner;
    try { owner = JSON.parse(fs.readFileSync(ownerFile, 'utf8')); } catch { throw Error('KIBANA_BUSY'); }
    if (owner.hostname !== os.hostname() || !Number.isSafeInteger(owner.pid) || owner.pid < 1) throw Error('KIBANA_BUSY');
    try { process.kill(owner.pid, 0); throw Error('KIBANA_BUSY'); } catch (e) { if (e.code !== 'ESRCH') throw Error('KIBANA_BUSY'); }
    // Exclusive reaper + unchanged token + proven dead process, never age alone.
    const reaper = lock + '.reap';
    try { fs.mkdirSync(reaper); } catch { throw Error('KIBANA_BUSY'); }
    try {
      if (JSON.parse(fs.readFileSync(ownerFile, 'utf8')).token !== owner.token) throw Error('KIBANA_BUSY');
      fs.unlinkSync(ownerFile); fs.rmdirSync(lock); fs.mkdirSync(lock);
    } finally { fs.rmdirSync(reaper); }
  }
  const token = crypto.randomUUID();
  fs.writeFileSync(ownerFile, JSON.stringify({ pid: process.pid, hostname: os.hostname(), token, at: new Date().toISOString() }));
  return () => { if (JSON.parse(fs.readFileSync(ownerFile, 'utf8')).token !== token) throw Error('KIBANA_LOCK_OWNER_CHANGED'); fs.unlinkSync(ownerFile); fs.rmdirSync(lock); };
}
function isListening() {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: 9224 });
    let done = false;
    const finish = result => { if (done) return; done = true; socket.destroy(); resolve(result); };
    socket.setTimeout(1000, () => finish(true)); // Unknown occupancy is never permission to launch.
    socket.once('connect', () => finish(true)); socket.once('error', e => finish(e.code !== 'ECONNREFUSED'));
  });
}
async function verifyOwnership(browser, config) {
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { arguments: args } = await cdp.send('Browser.getBrowserCommandLine');
    if (!args.includes('--user-data-dir=' + config.profileDir) || !args.includes('--remote-debugging-port=9224') ||
        !args.includes('--remote-debugging-address=127.0.0.1')) throw Error('KIBANA_BROWSER_OWNER_UNPROVEN');
  } finally { await cdp.detach(); }
}
async function connect(config, { launchIfMissing = false } = {}) {
  const { chromium } = require('playwright');
  if (!await isListening()) {
    if (!launchIfMissing) throw Error('KIBANA_BROWSER_UNAVAILABLE');
    const launch = launchConfiguration(config.profileDir);
    const args = launch.args.map(arg => arg === '--remote-debugging-port=9223' ? '--remote-debugging-port=9224' : arg === 'https://wds.samsung.com' ? config.url : arg);
    args.push('--enable-automation');
    const child = spawn(launch.executable, args, { detached: true, stdio: 'ignore', windowsHide: true });
    let failed = false; child.once('error', () => { failed = true; }); child.unref();
    const deadline = Date.now() + 30000;
    while (!await isListening()) {
      if (failed || Date.now() > deadline) throw Error('KIBANA_DEDICATED_BROWSER_START_FAILED');
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  let browser;
  try { browser = await chromium.connectOverCDP(config.endpoint, { timeout: 7000 }); await verifyOwnership(browser, config); return browser; }
  catch { await browser?.close(); throw Error('KIBANA_BROWSER_OWNER_UNPROVEN: port occupied; no browser was closed or replaced.'); }
}
async function inspect(page, config) {
  const url = new URL(page.url());
  if (url.origin !== config.origin) {
    if (['accounts.sap.com','ycloud.accounts.ondemand.com'].includes(url.hostname) || /(?:^|\.)microsoftonline\.com$/.test(url.hostname)) return { status: 'HUMAN_REQUIRED', environment: config.environment };
    return { status: 'UNPROVEN_REDIRECT', environment: config.environment };
  }
  // Positive app evidence, not merely HTTP200, a cookie or a matching URL.
  const discover = page.locator('[data-test-subj="discoverTable"]');
  const query = page.locator('[data-test-subj="queryInput"]');
  const hits = page.locator('[data-test-subj="discoverQueryHits"]');
  const tenant = page.getByRole('heading', { name: 'Select your tenant', exact: true });
  if (!await tenant.isVisible().catch(() => false) && await discover.isVisible().catch(() => false) && await query.isVisible().catch(() => false) && await hits.isVisible().catch(() => false)) return { status: 'READY', environment: config.environment, app: 'Discover' };
  return { status: 'APP_NOT_PROVEN', environment: config.environment };
}
async function selectTotp(page) {
  if (new URL(page.url()).hostname !== 'ycloud.accounts.ondemand.com') return false;
  const choice = page.getByText(TOTP_CHOICE);
  if (!await choice.isVisible().catch(() => false)) return false;
  await choice.click(); return true; // Never read code inputs or submit MFA.
}
async function prepareLoginToTotp(page, config, { loadPassword = () => require('./kibanaCredentials.cjs').loadKibanaPassword() } = {}) {
  if (['about:blank','chrome://newtab/'].includes(page.url())) {
    await page.goto(config.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  }
  let current = new URL(page.url());
  if (current.origin === config.origin) return; // Preserve an existing app/SSO callback.
  if (!['accounts.sap.com','ycloud.accounts.ondemand.com'].includes(current.hostname)) throw Error('KIBANA_LOGIN_ORIGIN_UNAPPROVED');
  if (current.hostname === 'accounts.sap.com') {
    const username = page.locator('input[name="j_username"]');
    const password = page.locator('input[name="j_password"]');
    await page.locator('input[name="j_username"], input[name="j_password"]').filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 30000 });
    if (await username.isVisible()) {
      if (!config.user) throw Error('KIBANA_USER_REQUIRED');
      // SAP can render both fields at once. Fill email even when Password is
      // already visible; otherwise the previous bootstrap submitted a blank user.
      await username.fill(config.user);
      if (!await password.isVisible()) {
        await page.getByRole('button', { name: /^(?:Continue|Continuar)$/ }).click();
        await Promise.race([
          password.waitFor({ state: 'visible', timeout: 30000 }),
          page.waitForURL(u => u.hostname !== 'accounts.sap.com', { timeout: 30000 }),
        ]);
      }
    }
    if (new URL(page.url()).hostname === 'accounts.sap.com' && await password.isVisible()) {
      await password.fill(await loadPassword());
      await page.getByRole('button', { name: /^(?:Continue|Continuar)$/ }).click();
      await page.waitForURL(u => u.hostname !== 'accounts.sap.com', { timeout: 60000 });
    }
  }
  current = new URL(page.url());
  if (current.origin === config.origin) return;
  if (current.hostname !== 'ycloud.accounts.ondemand.com') throw Error('KIBANA_LOGIN_ORIGIN_UNAPPROVED');
  const choice = page.getByText(TOTP_CHOICE);
  const code = page.getByLabel(/^(?:Código|Code|Passcode)(?:\s*\*)?$/i);
  await Promise.race([
    choice.waitFor({ state: 'visible', timeout: 30000 }),
    code.waitFor({ state: 'visible', timeout: 30000 }),
  ]);
  await selectTotp(page);
  await code.waitFor({ state: 'visible', timeout: 30000 });
  // The operator supplies and submits the code. Never inspect its value.
}
async function confirmGlobalTenant(page, config) {
  if (new URL(page.url()).origin !== config.origin) return false;
  const heading = page.getByRole('heading', { name: 'Select your tenant', exact: true });
  if (!await heading.isVisible().catch(() => false)) return false;
  const modal = page.locator('.euiModal__flex').filter({ has: heading });
  if (!await modal.locator('#global').isChecked()) throw Error('KIBANA_GLOBAL_TENANT_NOT_SELECTED');
  await modal.getByRole('button', { name: 'Confirm', exact: true }).click();
  await heading.waitFor({ state: 'hidden', timeout: 30000 });
  return true;
}
module.exports = { configuration, claimOperation, isListening, verifyOwnership, connect, inspect, selectTotp, prepareLoginToTotp, confirmGlobalTenant, ENDPOINT };
