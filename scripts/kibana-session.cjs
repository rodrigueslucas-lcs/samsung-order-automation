const session = require('../utils/kibanaSession.cjs');
async function main() {
  const action = process.argv[2];
  if (!['bootstrap','health','keepalive'].includes(action)) throw Error('KIBANA_ACTION_INVALID');
  const config = session.configuration();
  if (action === 'keepalive' && !config.keepAliveAllowed) throw Error('KIBANA_KEEPALIVE_POLICY_NOT_AUTHORIZED: health and explicit bootstrap remain available.');
  const release = session.claimOperation(config); let browser;
  try {
    browser = await session.connect(config, { launchIfMissing: action === 'bootstrap' });
    const context = browser.contexts()[0];
    let page = context.pages().find(p => p.url().startsWith(config.origin)) || context.pages().find(p => /ycloud\.accounts\.ondemand\.com/.test(p.url()));
    if (!page && action === 'bootstrap') {
      page = context.pages().find(p => ['about:blank','chrome://newtab/'].includes(p.url())) || context.pages().find(p => { try { return new URL(p.url()).hostname === 'accounts.sap.com'; } catch { return false; } });
      if (!page) { page = await context.newPage(); await page.goto(config.url, { waitUntil: 'domcontentloaded', timeout: 60000 }); }
    }
    if (!page) throw Error('KIBANA_PAGE_UNAVAILABLE');
    if (action === 'bootstrap') {
      await page.bringToFront();
      if (new URL(page.url()).hostname === 'accounts.sap.com' && config.user) {
        const username = page.locator('input[name="j_username"]');
        const password = page.locator('input[name="j_password"]');
        if (await username.isVisible() && !await password.isVisible()) {
          await username.fill(config.user); await page.getByRole('button', { name: 'Continue', exact: true }).click();
          await Promise.race([password.waitFor({ state: 'visible', timeout: 30000 }), page.waitForURL(u => u.hostname !== 'accounts.sap.com', { timeout: 30000 })]).catch(() => {});
        }
        if (new URL(page.url()).hostname === 'accounts.sap.com' && await password.isVisible()) {
          await password.fill(require('../utils/kibanaCredentials.cjs').loadKibanaPassword());
          await page.getByRole('button', { name: 'Continue', exact: true }).click();
          await page.waitForURL(u => u.hostname !== 'accounts.sap.com', { timeout: 60000 });
        }
      }
      await session.selectTotp(page);
      if (new URL(page.url()).origin === config.origin) {
        if (new URL(page.url()).pathname === '/_opendistro/_security/saml/acs') {
          let failure; try { failure = JSON.parse(await page.locator('body').innerText()); } catch {}
          if (failure?.statusCode === 500) {
            console.log('[kibana] SAML callback HTTP500 preserved; one read-only Discover GET, no SAML replay or new MFA.');
            await page.goto(config.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
          }
        }
        await session.confirmGlobalTenant(page, config);
      }
    }
    const result = await session.inspect(page, config); console.log(JSON.stringify(result));
    if (action === 'bootstrap' && result.status === 'HUMAN_REQUIRED') console.log('[kibana] Dedicated SSO window prepared; MFA code and Continue belong to the operator.');
    if (result.status !== 'READY') process.exitCode = 2;
  } finally { try { await browser?.close(); } finally { release(); } } // CDP disconnect; persistent native Chrome remains available for human MFA.
}
main().catch(error => { const code = /^KIBANA_[A-Z_]+/.exec(error.message)?.[0] || 'KIBANA_OPERATION_FAILED'; console.error('[kibana] ' + code + '; no credentials or MFA values logged.'); process.exitCode = 1; });
