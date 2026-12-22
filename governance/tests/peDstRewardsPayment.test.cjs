const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../../utils/peDstRewardsPayment.cjs');
const { getPeQstConfig } = require('../../config/markets/pe');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { rewardsPaymentScope, prepareRewardsPayment, activeRewardsForm, redemptionReceipt } = require('../../flows/smb/rewardsPayment.cjs');
const { chromium } = require('@playwright/test');
const config = getPeQstConfig({ PE_QST_ENVIRONMENT: 'S2' });
const id = 'SAM-25098';
const info = { title: id + ' @dst' };
const opts = { DST_ENVIRONMENT: 'S2', ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1', ALLOW_REWARDS_REDEEM: '1' };
const args = ['PE', '--store', 'BASE_STORE', '--priority', 'P2', '--ids', id];
const direct = { directId: id };

test('PE Rewards direct S2 requires three independent explicit opt-ins and prevents discovery or suite writes', () => {
  const plan = executionPlan(args, opts, direct);
  assert.equal(plan.submit, true);
  contract.assertScope(config, info, plan.childEnv);
  const denied = [
    executionPlan(args, opts),
    executionPlan([...args, '--list'], opts, direct),
    executionPlan(args, { ...opts, DST_ENVIRONMENT: 'S1' }, direct),
    ...['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'ALLOW_REWARDS_REDEEM'].map(key =>
      executionPlan(args, { ...opts, [key]: '0' }, direct)),
  ];
  for (const run of denied) {
    assert.equal(run.submit, false);
    assert.equal(run.childEnv.ALLOW_REWARDS_REDEEM, '0');
    assert.throws(() => contract.assertScope(config, info, run.childEnv));
  }
  for (const changes of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25095 @qst' }]) {
    assert.throws(() => contract.assertScope(config, { ...info, ...changes }, plan.childEnv));
  }
  for (const changes of [{ TEST_STORE: 'EPP' }, { TEST_MARKET: 'CO' }, { ALLOW_PROFILE_WRITE: '1' }]) {
    assert.throws(() => contract.assertScope(config, info, { ...plan.childEnv, ...changes }));
  }
});

const mode = { code: 'pe-rewardsPaymentMode', params: Object.entries({
  minRewardAmount: 10, exchangeRate: 1, redeemPoints: '100.0',
}).map(([key, value]) => ({ key, value: { value } })) };
const cart = { code: 'qa', entries: [{ product: { code: config.sku }, quantity: 1 }],
  totalPrice: { value: 5528.50, currencyIso: 'PEN' } };
const initial = () => contract.beforeRedemption(cart, config.sku, mode, { maxCartRewardPoints: 90 });
test('PE Rewards accepts only the selected single unsplit QA line before and after delivery', () => {
  const time = '1797943479407';
  const line = { ...cart.entries[0], addToCartTime: new Date(Number(time)).toISOString() };
  const current = { ...cart, type: 'cartWsDTO', entries: [line] };
  const verify = (changes = {}, state = {}, at = time) =>
    contract.verifyExistingCart({ ...current, ...changes }, config.sku, at, state, cart.code);
  assert.equal(verify(), cart.code);
  for (const change of [{ code: 'other' }, { entries: [line, line] }, { paymentInfo: {} },
    { appliedVouchers: [{}] }, { burnedRewardPoints: 10 }, { orderCode: 'old' }, { hasTradeIn: true }]) {
    assert.throws(() => verify(change));
  }
  assert.throws(() => verify({}, { splitRemainingAmountInt: 100 }));
  assert.throws(() => verify({}, { redeemPoints: 1 }));
  assert.throws(() => verify({}, {}, '1797943479408'));
});
const split = { redeemPoints: '90.0', splitRemainingAmountInt: '5518.50' };

test('PE Rewards preserves a pre-existing account cart, vouchers and prior payments', () => {
  const empty = { type: 'cartWsDTO', entries: [] };
  contract.requireEmpty(empty);
  for (const change of [{ entries: cart.entries }, { entries: null }, { paymentInfo: {} },
    { appliedVouchers: ['v'] }, { burnedRewardPoints: 10 }]) {
    assert.throws(() => contract.requireEmpty({ ...empty, ...change }), /EXISTING_CART/);
  }
  for (const change of [{ paymentInfo: {} }, { entries: [...cart.entries, ...cart.entries] },
    { totalPrice: { currencyIso: 'COP', value: 1000 } }]) {
    assert.throws(() => contract.beforeRedemption({ ...cart, ...change }, config.sku, mode, {}));
  }
  assert.throws(() => contract.beforeRedemption(cart, config.sku, mode, split));
});

test('PE minimum and 1:1 rate must be re-proven on every checkout', () => {
  assert.equal(initial().remaining, 551850);
  for (const change of [{ code: 'co-rewardsPaymentMode' }, { params: mode.params.slice(1) },
    { params: [...mode.params, mode.params[0]] }]) {
    assert.throws(() => contract.beforeRedemption(cart, config.sku, { ...mode, ...change }, {}));
  }
  for (const [i, val] of [[0, 1], [1, 10], [2, 10], [2, 0]]) {
    const changed = structuredClone(mode);
    changed.params[i].value.value = val;
    assert.throws(() => contract.beforeRedemption(cart, config.sku, changed, {}));
  }
});

test('PE residual PEN cents, balance delta, cart identity and persisted order debit must agree', () => {
  const before = initial();
  const order = { burnedRewardPoints: '10.0', totalPrice: { value: 5518.50, currencyIso: 'PEN' }, status: 'TEMPORARY' };
  assert.equal(contract.verifySplit(before, cart, split), 5518.50);
  assert.equal(contract.verifySplit(before, { ...cart, totalPrice: order.totalPrice }, split), 5518.50);
  assert.equal(contract.verifyDebit(order, before), order);
  for (const change of [{ redeemPoints: '89' }, { splitRemainingAmountInt: '5518.51' },
    { splitRemainingAmountInt: '5518.501' }, { splitRemainingAmountInt: null }]) {
    assert.throws(() => contract.verifySplit(before, cart, { ...split, ...change }));
  }
  assert.throws(() => contract.verifySplit(before, { ...cart, code: 'foreign' }, split));
  for (const change of [{ burnedRewardPoints: null }, { burnedRewardPoints: '9' },
    { totalPrice: { value: 5518.50, currencyIso: 'CLP' } }, { totalPrice: cart.totalPrice }]) {
    assert.throws(() => contract.verifyDebit({ ...order, ...change }, before));
  }
});

test('PE native form prepares ten points without ever clicking redemption', async () => {
  const url = 'https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_PAYMENT';
  assert.throws(() => rewardsPaymentScope({ url: () => url.replace('stg2.', '') }, 'PE'));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: `
      <section data-activestepname="CHECKOUT_STEP_PAYMENT"><app-payment-mode-rewards>
      <span class="rewards-amount"><b class="bold-text">100</b></span>
      <input id="rewards-input-field" aria-invalid="false">
      <button onclick="window.clicked=true">Canjear Puntos Rewards</button>
      </app-payment-mode-rewards></section>` }));
    await page.goto(url);
    const result = await prepareRewardsPayment(page, 'PE');
    assert.equal(result.amount, contract.points);
    assert.equal(await page.locator('input').inputValue(), '10');
    assert.equal(await page.evaluate(() => window.clicked), undefined);
    await page.locator('section').evaluate(el => el.innerHTML = '<span>Puntos canjeados</span>');
    await assert.rejects(prepareRewardsPayment(page, 'PE'), /PRIOR_SPLIT/);
    await page.locator('section').evaluate(el => {
      el.innerHTML = '<h3>Canje exitoso. Tiene S/ 5,518.50 pendiente de pago.<br>Su nuevo saldo es: 100 puntos.</h3>';
    });
    assert.equal(await redemptionReceipt(page, 'PE').count(), 1);
    assert.equal(await redemptionReceipt(page, 'CL').count(), 0);
    await assert.rejects(prepareRewardsPayment(page, 'PE'), /PRIOR_SPLIT/);
    await page.locator('h3').evaluate(el => { el.textContent = 'Canje exitoso. Tiene S/ NaN pendiente de pago.'; });
    assert.equal(await redemptionReceipt(page, 'PE').count(), 0);
  } finally { await browser.close(); }
});

test('PE selects the funded Rewards form, and fails closed if both balances settle', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const form = (name, balance, cap) => `<app-payment-mode-rewards class="${name}">
      <div class="rewards-amount"><p class="bold-text">${balance} puntos</p></div>
      <div class="rewards-amount"><p class="bold-text">${cap} puntos</p></div>
      <input id="rewards-input-field" aria-invalid="false" oninput="this.nextElementSibling.disabled=false">
      <button disabled onclick="window.clicked=true">Confirmar puntos</button>
    </app-payment-mode-rewards>`;
    const stale = form('stale', '', 'NaN');
    const funded = form('funded', '1,000.00', '500.00');
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto('https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_PAYMENT');
    for (const body of [stale + funded, funded + stale]) {
      await page.setContent(`<section data-activestepname="CHECKOUT_STEP_PAYMENT">${body}</section>`);
      const result = await prepareRewardsPayment(page, 'PE');
      assert.equal(result.action, 'Confirmar puntos');
      assert.equal(await page.locator('.funded input').inputValue(), '10');
      assert.equal(await page.locator('.stale input').inputValue(), '');
      const active = activeRewardsForm(page, 'PE');
      assert.equal(await active.getByRole('button', { name: result.action, exact: true }).isEnabled(), true);
      await page.locator('.stale .bold-text').first().evaluate(el => el.textContent = '400 puntos');
      assert.equal(await active.count(), 1);
      await page.locator('.stale .bold-text').last().evaluate(el => el.textContent = '200 puntos');
      assert.equal(await active.count(), 2);
      assert.equal(await page.evaluate(() => window.clicked), undefined);
    }
  } finally { await browser.close(); }
});

function journey(fault) {
  const events = [];
  const orderCode = 'PE261218-12345678';
  const read = async path => {
    if (path.includes('/paymentmodes/')) return mode;
    if (path.includes('/rewards/')) {
      if (!events.includes('redeem')) return {};
      return fault === 'wrongSplit' ? { ...split, redeemPoints: 89 } : split;
    }
    assert.ok(!path.startsWith('/users/current/orders'), 'No order history dependency for SAM-25098');
    return events.includes('add') || fault === 'occupied' ? cart : { type: 'cartWsDTO', entries: [] };
  };
  const expect = value => ({
    toBeEnabled() {}, toHaveValue() {}, toHaveCount() {},
    toContain: needle => assert.ok(value.includes(needle)),
  });
  expect.poll = fn => ({ toBe: async value => assert.equal(await fn(), value) });
  const ctx = {
    URL,
    process: { env: fault === 'resume' ? { PE_REWARDS_RESUME_RUN: 'prior' } : {} },
    resumeProof: { recovery: () => ({
      before: initial(),
      verify() { events.push('verify'); return 5518.5; },
      begin() { return ctx.attempts.begin(); },
    }) },
    contract: { ...contract, assertScope: (cfg, info) => contract.assertScope(cfg, info, executionPlan(args, opts, direct).childEnv) },
    pe: { getPeQstConfig: () => config }, test: { step: (_, fn) => fn() }, expect,
    holds: { submissionHold: () => ({
      assertClear() { if (fault === 'hold') throw Error('hold'); },
      begin() { events.push('hold'); }, confirmed() { events.push('release'); },
    }) },
    attempts: { assertAvailable() {}, begin() {
      events.push('journal');
      return { candidate() {}, observe() {}, confirm() { events.push('confirm'); } };
    } },
    verifyExistingPeIdentity() { events.push('identity'); },
    readback: { observeCheckout: () => ({ read, stop() { events.push('stop'); } }) },
    async reachPeRegisteredPayment(_, __, options) { await options.requireEmptyCart(); events.push('add'); },
    rewards: {
      redemptionReceipt,
      prepareRewardsPayment: () => ({ action: 'Canjear Puntos Rewards' }),
      activeRewardsForm: () => ({ locator: () => ({ count: () => 0 }),
        getByRole: () => ({ click() { events.push('redeem'); } }) }),
    },
    MarketPaymentPage: class {
      selectCreditCard() { this.selectedPeCreditMode = 'pe-UPPMercadoCC'; }
      fillCardData() {}
      validateCreditCardReady() {}
      placeOrderAndCapture() {
        events.push('submit');
        if (fault === 'ambiguous') throw Error('ambiguous');
        return { orderCode };
      }
    },
    testData: { card: {} },
    OrderConfirmationPage: class {
      validateOrderCreated({ orderPattern }) {
        if (fault === 'noReceipt') throw Error('No confirmation');
        const text = fault === 'wrongReceipt' ? 'Pedido PE261218-12345679' : 'Pedido confirmado. Número de pedido: 261218-12345678';
        return text.match(orderPattern)?.[2];
      }
    },
    evidence: { recordBusinessEvidence() { events.push('evidence'); } },
  };
  const source = require('node:fs').readFileSync('flows/pe/dstRewardsPayment.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');
  require('node:vm').runInNewContext(source, ctx);
  const page = { keyboard: { press() {} }, goto() {}, getByText: () => ({ filter() {} }),
    url: () => new URL(fault === 'foreign' ? '/cl/orderConfirmation' : '/pe/orderConfirmation', config.baseUrl).href };
  return { events, run: () => ctx.runPeRewardsPayment(page, info) };
}

test('PE Rewards recovery rechecks before card input and submit without adding or redeeming again', async () => {
  const { run, events } = journey('resume');
  await run();
  assert.deepEqual(events, ['identity', 'verify', 'verify', 'journal', 'submit', 'confirm', 'evidence', 'stop']);
});

test('PE Rewards accepts a matching storefront receipt without history and retains holds for ambiguous outcomes', async () => {
  for (const fault of ['hold', 'occupied', 'wrongSplit', 'ambiguous', 'wrongReceipt', 'noReceipt', 'foreign']) {
    const { run, events } = journey(fault);
    await assert.rejects(run());
    assert.equal(events.includes('release'), false);
    assert.equal(events.includes('evidence'), false);
    assert.equal(events.filter(e => e === 'submit').length, ['hold', 'occupied', 'wrongSplit'].includes(fault) ? 0 : 1);
    assert.equal(events.includes('add'), !['hold', 'occupied'].includes(fault));
  }
  const { run, events } = journey();
  await run();
  assert.deepEqual(events, ['identity', 'add', 'hold', 'redeem', 'journal', 'submit', 'confirm', 'release', 'evidence', 'stop']);
});
