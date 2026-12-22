const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require('@playwright/test');

const source = fs.readFileSync('pages/BackOfficePage.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/^export default /gm, '').replace(/^export /gm, '');
const steps = [];
const BackOfficePage = vm.runInNewContext(`${source}\nBackOfficePage;`, {
  BasePage: class {}, process, URL, test: { step: (label, run) => { steps.push(label); return run(); } },
});

for (const scenario of [
  { name: 'initial keystrokes lost during focus changes', dropsPrefix: true, headers: {} },
  { name: 'username prefix lost on blur', changedUser: true, changed: true, headers: {} },
  { name: 'field changed by the page before submission', changed: true, headers: {} },
  { name: 'delayed ZK reset after password blur in S2', delayedReset: true, changed: true, headers: {} },
  { name: 'stalled custom login without a rejection signal', stalled: true, headers: {} },
  { name: 'HTTP 200 rejection Location, even when the login_error URL immediately disappears', headers: { location: '/backoffice/login.zul?login_error=1' }, rejected: true },
  { name: 'HTTP 200 native rejection code', headers: { 'x-bo-login-error-code': '1' }, rejected: true },
  { name: 'successful native response followed by the authenticated perspective', headers: {}, rejected: false },
]) {
  test(`BackOffice login detects ${scenario.name} without resubmitting credentials`, async () => {
    const browser = await chromium.launch({ headless: true });
    let submits = 0;
    steps.length = 0;
    try {
      const page = await browser.newPage();
      const origin = scenario.delayedReset ? 'https://backoffice-s2-public.example' : 'https://backoffice.example';
      await page.route(`${origin}/**`, async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.method() === 'POST') {
          submits++;
          assert.equal(url.pathname, '/backoffice/j_spring_security_check');
          return route.fulfill({ status: 200, headers: scenario.headers, body: '' });
        }
        if (url.pathname.endsWith('/authenticated')) return route.fulfill({ contentType: 'text/html', body: '<div>Administration Cockpit</div>' });
        if (scenario.stalled && url.pathname.endsWith('/custom-login.zul')) {
          return route.fulfill({ contentType: 'text/html', body: '<div>fixture-private-content</div><input type="password" placeholder="Enter password">' });
        }
        if (url.searchParams.has('login_error')) return route.fulfill({ status: 302, headers: { location: '/backoffice/custom-login.zul' }, body: '' });
        return route.fulfill({ contentType: 'text/html', body: `
          <input value="prefilled" placeholder="Enter user name"
            ${scenario.dropsPrefix ? 'onkeydown="if (event.key.length === 1 && (this.lost = (this.lost || 0) + 1) <= 4) event.preventDefault()"' : ''}
            ${scenario.changedUser ? 'onblur="this.value = this.value.slice(4)"' : ''}>
          <input value="prefilled" type="password" placeholder="Enter password"
            ${scenario.delayedReset ? 'onblur="setTimeout(() => this.value = this.value.slice(0, 3), 250)"'
              : scenario.changed && !scenario.changedUser ? 'onblur="this.value = this.value.slice(0, 3)"' : ''}>
          <button onclick="login()">Sign In</button>
          <script>async function login(){const r=await fetch('/backoffice/j_spring_security_check',{method:'POST',body:'fixture-only'});
            location.href=r.headers.get('location')||'/backoffice/${scenario.stalled ? 'custom-login.zul?private=fixture-query'
              : scenario.rejected ? 'custom-login.zul' : 'authenticated'}';}</script>` });
      });
      await page.goto(`${origin}/backoffice/`);
      const bo = Object.create(BackOfficePage.prototype);
      bo.page = page; bo.url = `${origin}/backoffice/`;
      bo.openLoginSurface = async () => ({ surface: 'login',
        usernameInput: page.getByPlaceholder('Enter user name', { exact: true }),
        passwordInput: page.getByPlaceholder('Enter password', { exact: true }),
        directPerspective: bo.adminPerspective(),
      });
      const run = () => bo.login({ username: 'fixture-user', password: 'fixture-password', authority: 'admin' });
      if (scenario.stalled) {
        // Simulate the 60-second outcome deadline once the login shell returns.
        bo.waitForLoginOutcome = async () => {
          await page.waitForURL(/custom-login\.zul/);
          throw Error('fixture-timeout');
        };
        await assert.rejects(run, error => {
          assert.match(error.message, /"status":200/);
          assert.match(error.message, /"customLogin":true/);
          assert.match(error.message, /"passwordVisible":true/);
          assert.match(error.message, /"adminVisible":false/);
          assert.doesNotMatch(error.message, /fixture-|https?:|custom-login\.zul/);
          return true;
        });
      }
      else if (scenario.changed) await assert.rejects(run, /^Error: BackOffice login fields changed before Sign In\. Credentials were not submitted\.$/);
      else if (scenario.rejected) {
        await assert.rejects(run, /native authentication response reported login_error/);
        assert.ok(steps.at(-1).includes(scenario.headers.location ? 'Location login_error' : 'x-bo-login-error-code'));
      }
      else { await run(); assert.equal(await bo.adminPerspective().isVisible(), true); }
      assert.equal(submits, scenario.changed ? 0 : 1);
      assert.doesNotMatch(steps.join(' '), /fixture-user|fixture-password/);
    } finally { await browser.close(); }
  });
}
