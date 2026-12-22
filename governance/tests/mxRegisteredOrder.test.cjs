const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { directRun, cartAction } = require('../../utils/mxRegisteredOrder.cjs');
const sku = 'SM-F956BDBMLTM';

test('MX registered order preserves unexpected cart lines and reuses only the single QA Fold6', () => {
  const entry = { product: { code: sku }, quantity: 1 };
  const cart = { entries: [entry], totalPrice: { currencyIso: 'MXN', value: 650 } };
  assert.equal(cartAction({entries:[]}, sku), 'ADD');
  assert.equal(cartAction(cart, sku), 'REUSE');
  for (const patch of [{ entries: [entry, entry] }, { entries: [{ ...entry, quantity: 2 }] },
    { appliedVouchers: [{}] }, { hasTradeIn: true }, { externalServiceEntries: [{}] },
    { totalPrice: { currencyIso: 'MXN', value: 699 } }, { totalPrice: undefined }, { entries: undefined }]) {
    assert.throws(() => cartAction({ ...cart, ...patch }, sku), /PRESERVED/);
  }
  assert.throws(() => cartAction(cart, 'other'), /PRESERVED/);
});

test('MX registered card enforces direct scope and a hold shared by fresh local runs', t => {
  const fs = require('node:fs'), path = require('node:path');
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mx-credit-'));
  t.after(() => fs.rmSync(tmp, {recursive:true,force:true}));
  const selection = () => plan(['sam','SAM-25002','--env=S2','--headed','--new-order'],
    { AUTH_COORDINATION_DIR: path.join(tmp,'lease') }).env;
  const cfg = { environment:'S2', sku, cartUrl:new URL('https://stg2.shop.samsung.com/mx/cart'),
    pdpUrl:new URL('https://stg2.shop.samsung.com/mx/p/'+sku) };
  const info = { title:'SAM-25002 @qst', retry:0, repeatEachIndex:0 };
  const env = selection();
  assert.equal(directRun(cfg, info, {}), null);
  for (const patch of [{ MX_AUTH_SLOT:'second' },{ ALLOW_ORDER_SUBMIT:'0' },{ MX_QST_TARGET_IDS:'SAM-25003' }]) {
    assert.throws(() => directRun(cfg, info, { ...env, ...patch }), /SCOPE/);
  }
  assert.throws(() => directRun(cfg, { ...info, retry:1 }, env), /SCOPE/);
  const hold = directRun(cfg, info, env);
  hold.begin();
  assert.throws(() => directRun(cfg, info, selection()), /reconciliation/);
  hold.confirmed('MX261221-00000000');
  directRun(cfg, info, selection()).assertClear();
});
