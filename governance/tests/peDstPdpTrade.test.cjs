const test = require('node:test');
const assert = require('node:assert/strict');
const trade = require('../../utils/peDstPdpTrade.cjs');

test('PE PDP Trade-in requires a fresh guest S2 run without financial or profile grants', () => {
  const info = { title: 'SAM-25072 @dst', retry: 0 };
  const env = { DST_ENVIRONMENT: 'S2' };
  const config = { environment: 'S2', baseUrl: new URL('/pe/', trade.shop),
    setupUrl: new URL('/getcookie.html', trade.shop), cartUrl: new URL('/pe/cart', trade.shop) };
  trade.scope(info, config, env);
  for (const key of ['ALLOW_ORDER_SUBMIT', 'ALLOW_PAYMENT_SUBMIT', 'ALLOW_PROFILE_WRITE']) {
    assert.throws(() => trade.scope(info, config, { ...env, [key]: '1' }), /NON_FINANCIAL/);
  }
  assert.throws(() => trade.scope({ ...info, retry: 1 }, config, env), /NON_FINANCIAL/);
  assert.throws(() => trade.scope(info, { ...config, environment: 'S1' }, env), /NON_FINANCIAL/);
  assert.throws(() => trade.scope(info, { ...config, cartUrl: new URL('/mx/cart', trade.shop) }, env), /NON_FINANCIAL/);
});

test('PE PDP Trade-in allows only the observed S2 questionnaire, assessment and add operations', () => {
  for (const [operation, url] of [
    ['questions', trade.api + trade.site + 'example/assessment/TRADE_IN'],
    ['assessment', trade.shop + trade.site + 'users/current/carts/current/assessment/TRADE_IN/json'],
    ['add', trade.smbApi + trade.site + 'addToCart/multi/'],
  ]) {
    assert.equal(trade.operation('POST', url), operation);
    assert.equal(trade.operation('GET', url), null);
    assert.equal(trade.operation('POST', url.replace('/pe/', '/cl/')), null);
    assert.equal(trade.operation('POST', url + 'submitOrder'), null);
    assert.equal(trade.operation('POST', url.replace('https:', 'http:')), null);
  }
});

test('PE PDP Trade-in preserves pre-existing carts and requires one linked SKU even with BOGO gifts', () => {
  const item = { product: { code: trade.sku }, quantity: 1 };
  trade.cartSnapshot({ entries: [] }, 'before');
  assert.throws(() => trade.cartSnapshot({ entries: [item] }, 'before'), /PRESERVED/);
  trade.cartSnapshot({ entries: [item, { ...item, giveAway: true }] }, 'after');
  for (const entries of [[], [{ ...item, quantity: 2 }], [{ ...item, giveAway: true }], [{ ...item, product: { code: 'other' } }]]) {
    assert.throws(() => trade.cartSnapshot({ entries }, 'after'), /NOT_PERSISTED/);
  }
});
