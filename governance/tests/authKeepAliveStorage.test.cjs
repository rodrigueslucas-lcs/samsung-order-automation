const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { createAuthState } = require('../../utils/authState');
const { verificationExitCode, reportVerificationIssue } = require('../../utils/authVerificationResult.cjs');

const hostname = 'stg2.shop.samsung.com';
const origin = 'https://' + hostname;
const setupUrl = origin + '/getcookie.html';

test('S2 verifier preserves storefront changes after seeding a fresh tab', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-seed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());

  for (const market of ['mx', 'pe', 'co', 'cl']) {
    await t.test(market, async t => {
      const authStatePath = path.join(root, market + '.json');
      const sessionStoragePath = path.join(root, market + '-session.json');
      fs.writeFileSync(authStatePath, '{"cookies":[],"origins":[]}');
      fs.writeFileSync(sessionStoragePath, '{"revision":"initial","removed":"initial"}');
      const auth = createAuthState({
        authStatePath, sessionStoragePath, hostname, setupUrl, keepAlive: true,
        validationUrl: origin + '/' + market + '/', label: market,
      });
      const context = await browser.newContext({ storageState: authStatePath, serviceWorkers: 'block' });
      t.after(() => context.close());
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        const content = url.href === setupUrl
          ? `You can access pages now
             <script>
               if (sessionStorage.revision === 'initial' && sessionStorage.removed === 'initial') {
                 document.cookie = 'fixture=1; path=/; secure';
                 sessionStorage.revision = 'rotated';
                 sessionStorage.removeItem('removed');
               }
             </script>`
          : '<button>My Profile</button><span>Cerrar sesión</span>';
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html><body>' + content + '</body></html>' });
      });
      await auth.applyAuthSessionStorage(context);
      const page = await context.newPage();
      await auth.validateAuthenticatedSession(page);
      await auth.refreshAuthenticatedState(context, page);
      assert.deepEqual(JSON.parse(fs.readFileSync(sessionStoragePath, 'utf8')), { revision: 'rotated' });
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();
      assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    });
  }
});

test('S2 verifier reports a missing profile due to a timeout as transient', async () => {
  const auth = createAuthState({
    authStatePath: 'unused', sessionStoragePath: 'unused', hostname, setupUrl, keepAlive: true,
    validationUrl: origin + '/cl/', label: 'CL',
  });
  const page = {
    url: () => origin + '/cl/',
    getByRole: () => ({ waitFor: async () => { throw Object.assign(new Error('slow profile'), { name: 'TimeoutError' }); } }),
  };
  const env = { AUTH_KEEPALIVE: '1' };
  await assert.rejects(auth.validateCurrentPageAuthenticated(page), error => {
    assert.equal(verificationExitCode(error, env), 21);
    const messages = [];
    reportVerificationIssue(error, { env, log: line => messages.push(line) });
    assert.match(messages[0], /VERIFICATION_TIMEOUT/);
    return true;
  });
});
