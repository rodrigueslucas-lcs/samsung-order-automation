// A local recovery can finish one interrupted checkout. Never redeem again or
// infer a submission outcome from an old screenshot or an empty cart.
const fs = require('node:fs');
const path = require('node:path');
const contract = require('./peDstRewardsPayment.cjs');
const attempts = require('./peCardOrderAttempt.cjs');
const { leaseDirectory } = require('./authMarketLease.cjs');
const { id, points } = contract;
function check(ok, reason) {
  if (!ok) throw Error('PE_REWARDS_RECOVERY_' + reason);
}

function proofOfRedemption(old, snapshot, sku) {
  const amount = pattern => Number(snapshot.match(pattern)?.[1]?.replaceAll(',', ''));
  const paid = amount(/Pagó S\/ ([\d,.]+) utilizando puntos Samsung Rewards/);
  const left = amount(/Canje exitoso\. Tiene S\/ ([\d,.]+) pendiente de pago\./);
  const balance = amount(/Su nuevo saldo es: ([\d,.]+) puntos/);
  const gross = contract.cartTotal(old, sku);
  const remaining = gross - points * 100;
  const uid = old.user?.uid?.trim().toLowerCase();
  const line = old.entries[0];
  const time = Date.parse(line.addToCartTime);
  check(old.type === 'cartWsDTO' && /^[^@*\s]+@[^@*\s]+\.[^@*\s]+$/.test(uid || '') &&
    Number.isFinite(time) && !old.paymentInfo && !old.burnedRewardPoints && !old.orderCode &&
    paid === points && remaining > 0 && remaining / 100 === left &&
    Number.isSafeInteger(balance) && balance > 0, 'RECEIPT');
  const before = { sku, code: old.code, gross, remaining, balance: balance + points };
  return {
    before,
    verify(cart, split) {
      const item = cart?.entries?.[0];
      check(cart?.user?.uid?.trim().toLowerCase() === uid && cart.type === 'cartWsDTO' &&
        item && item.entryNumber === line.entryNumber && Date.parse(item.addToCartTime) === time &&
        !cart.paymentInfo && !cart.orderCode && !cart.appliedVouchers?.length && !cart.hasTradeIn &&
        !cart.externalServiceEntries?.length && !item.selectedAddedServices?.length, 'CART_CHANGED');
      return contract.verifySplit(before, cart, split);
    },
  };
}

function recovery(config, run, env = process.env) {
  check(/^\d{13}-\d+$/.test(run) && !env.CI && !env.PE_REWARDS_CART_ADDED_AT &&
    require('./localSamOrder.cjs').runId('PE', 'S2', id, env), 'LOCAL_RUN_REQUIRED');
  const dir = path.resolve('test-results/dst/pe/base_store/p2', run);
  const read = file => fs.readFileSync(file, 'utf8');
  const report = JSON.parse(read(path.join(dir, 'results.json')));
  const spec = report.suites[0]?.specs?.[0];
  const result = spec?.tests?.[0]?.results?.[0];
  check(report.suites.length === 1 && report.suites[0].specs.length === 1 &&
    spec.title.startsWith(id + ' ') && spec.tests.length === 1 && spec.tests[0].results.length === 1 &&
    result.status === 'failed' && /strict mode violation:.*input-checkout__cardholderName/.test(result.error?.message) &&
    result.steps?.at(-1)?.title === 'Redeem exactly the native PE minimum and prove the remaining PEN amount' &&
    result.steps.every(step => !step.error), 'PRE_CARD_FAILURE_REQUIRED');
  const context = result.attachments.filter(a => a.path?.endsWith('error-context.md'));
  const checkout = result.attachments.filter(a => a.name.startsWith('Registered Checkout to Payment'));
  check(context.length === 1 && checkout.length === 1 &&
    fs.realpathSync(context[0].path).startsWith(fs.realpathSync(dir) + path.sep), 'ARTIFACT');
  const rows = JSON.parse(Buffer.from(checkout[0].body, 'base64').toString('utf8')).filter(x =>
    x.method === 'GET' && x.status === 200 && /\/v2\/pe\/users\/current\/carts\/current(?:\?|$)/.test(x.endpoint) &&
    x.response?.body?.entries?.length === 1);
  check(rows.length === 1, 'BASELINE');
  const proof = proofOfRedemption(rows[0].response.body, read(context[0].path), config.sku);
  const root = path.resolve(leaseDirectory(env), '..', 'QstSubmissionHolds');
  const start = Date.parse(result.startTime);
  const holds = fs.readdirSync(root).filter(name => /^S2-PE-SAM-25098-local-[a-f0-9-]+\.json$/.test(name))
    .filter(name => {
      const record = JSON.parse(read(path.join(root, name)));
      const at = Date.parse(record.startedAt);
      return record.id === id && record.market === 'PE' && record.environment === 'S2' &&
        record.attempt && !record.source && at >= start && at <= start + result.duration;
    });
  check(holds.length === 1, 'HOLD_REQUIRED');
  const file = path.join(root, holds[0]);
  const marker = read(file);
  const original = { ...env, LOCAL_SAM_ORDER_RUN: holds[0].split('-local-')[1].slice(0, -5) };
  const card = attempts.scope(config, id, original);
  function assertUnsubmitted() {
    check(read(file) === marker && !fs.existsSync(card) && !fs.readdirSync(path.dirname(card))
      .some(name => name.startsWith(path.basename(card, '.json') + '-confirmed-')), 'RECONCILE_REQUIRED');
  }
  assertUnsubmitted();
  return { ...proof, begin(page) {
    assertUnsubmitted();
    // Keep the original redemption marker for audit. Its own card journal
    // uses exclusive creation and permanently prevents another recovery.
    return attempts.begin(page, config, { id, env: original });
  } };
}
module.exports = { recovery, proofOfRedemption };
