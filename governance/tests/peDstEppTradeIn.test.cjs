const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const vip = require('../../utils/peDstEppCart.cjs');

const sku = 'SM-F741BLBKPEO';
const rootUrl = new URL('https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/');
const config = { market: 'PE', program: 'pe_membership_vip', authSlot: 'primary', environment: 'S2',
  sku, rootUrl, pdpUrl: new URL('p/' + sku, rootUrl), cartUrl: new URL('cart', rootUrl) };
const id = 'SAM-25119';
const price = { currencyIso: 'PEN', value: 4200 };
const phone = { product: { code: sku }, entryNumber: 3, quantity: 1, totalPrice: price,
  availableServices: [{ serviceCategory: { code: 'tradein' } }] };
const source = { code: 'fixture', entries: [phone], totalPrice: price, hasTradeIn: false };
const service = { serviceType: 'TRADE_IN', quantity: 1, serviceProduct: { code: 'TEST-PLAN' } };
const external = { ...service, orderEntry: { entryNumber: phone.entryNumber, product: phone.product } };
const after = { ...source, hasTradeIn: true, externalServiceEntries: [external],
  entries: [{ ...phone, selectedAddedServices: [service] }] };

test('SAM-25119 requires a primary non-financial PE VIP phone cart with an unused native Trade-in offer', () => {
  const check = (cfg, env = {}, info = {}) => vip.assertScope(cfg, { title: id + ' @dst', ...info },
    id, { DST_ENVIRONMENT: 'S2', ...env });
  check(config);
  for (const change of [{ program: 'other' }, { market: 'CO' }, { authSlot: 'second' }, { apiSite: 'pe' },
    { environment: 'S1' }, { sku: 'UN65DU8200GXPE', pdpUrl: new URL('p/UN65DU8200GXPE', rootUrl) }]) {
    assert.throws(() => check({ ...config, ...change }), /NON_FINANCIAL|PHONE_REQUIRED/);
  }
  for (const key of ['ALLOW_PROFILE_WRITE', 'ALLOW_REWARDS_REDEEM', 'ALLOW_PAYMENT_SUBMIT',
    'ALLOW_ORDER_SUBMIT', 'ALLOW_CRONJOB_RUN', 'DST_DIRECT_ORDER_ID']) {
    assert.throws(() => check(config, { [key]: '1' }), /NON_FINANCIAL/);
  }
  assert.throws(() => check(config, {}, { retry: 1 }), /NON_FINANCIAL/);
  assert.equal(vip.requireTradeInOffer(source, sku), phone);
  for (const change of [{ hasTradeIn: true }, { hasTradeUp: true },
    { entries: [{ ...phone, availableServices: [{ serviceCategory: { code: 'tradeup' } }] }] }]) {
    assert.throws(() => vip.requireTradeInOffer({ ...source, ...change }, sku), /OFFER_REQUIRED/);
  }
});

test('PE VIP Trade-in must survive reload on the exact phone, cart, entry and service SKU', () => {
  assert.deepEqual(vip.proveTradeIn(source, after, sku),
    { sku, service: 'TRADE_IN', serviceSku: 'TEST-PLAN', currency: 'PEN', quantity: 1, persisted: true });
  for (const change of [{ code: 'other' }, { hasTradeIn: false }, { hasTradeUp: true },
    { externalServiceEntries: [] }, { externalServiceEntries: [external, external] },
    { entries: [phone] }, { entries: [{ ...after.entries[0], entryNumber: 0 }] },
    { entries: [{ ...phone, selectedAddedServices: [service, service] }] }]) {
    assert.throws(() => vip.proveTradeIn(source, { ...after, ...change }, sku), /LINKAGE_REQUIRED/);
  }
  for (const change of [{ serviceType: 'TRADE_UP' }, { serviceProduct: { code: 'OTHER' } }, { quantity: 2 },
    { orderEntry: { ...external.orderEntry, entryNumber: 0 } },
    { orderEntry: { ...external.orderEntry, product: { code: 'OTHER' } } }]) {
    assert.throws(() => vip.proveTradeIn(source, { ...after, externalServiceEntries: [{ ...external, ...change }] }, sku),
      /LINKAGE_REQUIRED/);
  }
});

test('PE VIP accepts only the rendered Plan Canje delete icon, never Care+, cart or edit controls', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    const { remove, icon } = vip.tradeInRemoval(page.getByRole('main'));
    const button = (name, action = 'remove') => '<button aria-label="' + name +
      '"><mat-icon svgicon="icon-regular-action-' + action + '"><svg width="12" height="12"></svg></mat-icon></button>';
    const other = button('Remove Servicios Adicionales') + button('Eliminar producto') + button('Remove Ecocanje');
    await page.setContent('<main>' + other + '</main>');
    assert.equal(await remove.count(), 0);
    await page.setContent('<main>' + other + button('Remove Plan Canje Galaxy', 'edit') + '</main>');
    assert.equal(await icon.count(), 0);
    for (const label of ['Remove Plan Canje Galaxy', 'Eliminar Plan Canje Galaxy']) {
      await page.setContent('<main>' + other + button(label) + '</main>');
      assert.equal(await remove.count(), 1);
      assert.equal(await icon.count(), 1);
      await page.addStyleTag({ content: 'svg { display:none }' });
      assert.equal(await icon.count(), 0);
    }
  } finally { await browser.close(); }
});
