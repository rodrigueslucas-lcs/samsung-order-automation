const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { plan } = require('../../utils/samRunner.cjs');
const policy = require('../../utils/boShippingWindow.cjs');
const id = 'SAM-24831';
const source = fs.readFileSync('flows/smb/boShippingWindow.js', 'utf8')
  .replace(/^import .*$/gm, '').replace('export async function', 'async function');

test('SAM-24831 can place a new order only on explicit S2 opt-in and never in discovery', () => {
  const args = ['sam', id, '--env=S2', '--new-order'];
  const { env } = plan(args, {});
  assert.equal(env.ALLOW_ORDER_SUBMIT, '1');
  assert.equal(env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(env.ALLOW_REWARDS_REDEEM, '0');
  assert.equal(env.BACKOFFICE_ENV, 's2');
  assert.equal(env.CL_QST_TARGET_IDS, id);
  assert.equal(plan([...args, '--list'], {}).env.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(plan(args.slice(0, 3), {}).env.ALLOW_ORDER_SUBMIT, '0');
  assert.throws(() => plan(['sam', id, '--env=S1', '--new-order'], {}), /New order/);
  assert.throws(() => plan(args, { JENKINS_URL: 'ci' }), /New order/);
});

function fixture(env, permit = true, loginError, stall = false) {
  const calls = [];
  const code = 'CL261218-12345678_1';
  const browser = { newContext: async options => {
    assert.equal(options.storageState.cookies.length, 0);
    let pages = 0;
    return { route:async () => {}, newPage:async () => {
      const index = pages++;
      return {
        url: () => policy.s2,
        async goto(url, options) {
          assert.ok(index > 0, 'never navigate the login page during polling');
          assert.equal(url, policy.s2);
          assert.equal(options.waitUntil, 'domcontentloaded');
          calls.push('fresh lookup');
        },
        async close() { calls.push('lookup closed'); },
      };
    },
      close:async () => calls.push('closed') };
  } };
  class BackOfficeSearchPage {
    async login() { calls.push('login'); if (loginError) throw Error(loginError); }
    async expectPerspective(role) { assert.equal(role, 'admin'); }
    async openAdminOrders() {}
    async ensureAdminBasicSearch() { if (!permit) throw Error('no access'); calls.push('search ready'); }
    async searchAdminOrder(value) { assert.equal(value, code); return 'matched row'; }
    async openAdminOrderByCode(value, row) { assert.equal(value, code); assert.equal(row, 'matched row'); }
    async readOpenAdminOrderStatus(value) {
      calls.push(value);
      if (stall && calls.filter(call => call === value).length === 1) return new Promise(() => {});
      return 'Shipping Requested';
    }
  }
  const check = vm.runInNewContext(source + '\nwithShippingCheck;', {
    process:{ env }, test:{ step:(_, run) => run() }, URL, policy, clearTimeout, setTimeout: stall ? fn => setTimeout(fn, 5) : setTimeout,
    desktop:{ desktopOptions:() => ({}) }, BackOfficeSearchPage,
  });
  const info = { timeout:0,
    attach:(_, attachment) => {
      const payload = JSON.parse(attachment.body);
      calls.push(payload.status || payload.response || (payload.at && "stalled read"));
    } };
  const run = () => check(browser, info, { username:'qa', password:'fixture', environment:'s2' }, async verify => {
    calls.push('checkout');
    const now = Date.now();
    return verify(policy.statusWindow(code, now - 311000, now - 310000));
  });
  return { calls, run, code };
}

test('No guest order starts on a mismatched BO endpoint or unavailable search', async () => {
  for (const env of [{}, { BACKOFFICE_ENV:'s1' }, { BACKOFFICE_ENV:'s2', BACKOFFICE_URL:policy.s2 + '?other' }]) {
    const { run, calls } = fixture(env);
    await assert.rejects(run(), /BLOCKED/);
    assert.deepEqual(calls, []);
  }
  const { run, calls } = fixture({ BACKOFFICE_ENV:'s2' }, false);
  await assert.rejects(run(), /no access/);
  assert.deepEqual(calls, ['login', 'closed']);
});

test('A fresh BO lookup reads the exact confirmed code and attaches status once', async () => {
  const { run, calls, code } = fixture({ BACKOFFICE_ENV:'s2' });
  assert.equal(await run(), 'Shipping Requested');
  assert.deepEqual(calls, ['login', 'search ready', 'checkout', 'fresh lookup', code, 'lookup closed', 'Shipping Requested', 'closed']);
  assert.throws(() => policy.statusWindow(code, undefined, 1200), /TIMESTAMPS_REQUIRED/);
  assert.throws(() => policy.statusWindow(code, 1201, 1200), /TIMESTAMPS_REQUIRED/);
});

test('Only the native S2 login rejection is a prerequisite block before checkout', async () => {
  const env = { BACKOFFICE_ENV:'s2' };
  const rejected = fixture(env, true, 'BackOffice rejected this login attempt; the native authentication response reported login_error. No automatic credential retry.');
  await assert.rejects(rejected.run(), /BLOCKED: S2 BackOffice login_error before checkout/);
  assert.deepEqual(rejected.calls, ['login', 'login_error', 'closed']);
  const timeout = fixture(env, true, 'login_error locator timeout');
  await assert.rejects(timeout.run(), /locator timeout/);
  assert.deepEqual(timeout.calls, ['login', 'closed']);
});

test('A stalled ZK read closes its view before a single fresh lookup without a second checkout', async () => {
  const { run, calls, code } = fixture({ BACKOFFICE_ENV:'s2' }, true, undefined, true);
  assert.equal(await run(), 'Shipping Requested');
  assert.deepEqual(calls, ['login', 'search ready', 'checkout', 'fresh lookup', code, 'stalled read',
    'lookup closed', 'fresh lookup', code, 'lookup closed', 'Shipping Requested', 'closed']);
});
