const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getEppConfig } = require('../../config/markets/epp');
const { assertScope, assertSource, matchesService } = require('../../utils/coDstEppCart.cjs');
const { programmeAddonSku, verifyAddonLines } = require('../../utils/cartAddons.cjs');
const care = require('../../flows/smb/cartServices.cjs');

const env = { DST_ENVIRONMENT: 'S2', CO_EPP_ENVIRONMENT: 'S2' };
const config = getEppConfig('CO', env);
const id = 'SAM-24935';
const info = { title: id + ' @dst', retry: 0 };

test('CO Care+ keeps Base and EPP separate and verifies only the approved linked plan at the quoted price', () => {
  const device = 'SM-TEST';
  const plan = 'P-GT-TEST';
  const approved = { ...env, DST_CO_EPP_CARE_PLAN_SKU:plan };
  const title = { title:'SAM-24938 @dst' };
  const cfg = { ...config, sku:device, pdpUrl:new URL('p/' + device, config.rootUrl) };
  assert.throws(() => care.serviceScope({ ...cfg, scPlusPlanSku:plan }));
  assert.throws(() => care.coProgrammeCare(cfg, title, env), /COMPATIBLE_DEVICE/);
  assert.throws(() => care.coProgrammeCare(config, title, approved), /COMPATIBLE_DEVICE/);
  assert.throws(() => care.coProgrammeCare(cfg, title, { ...env, DST_CO_CARE_PLAN_SKU:plan }));
  assert.throws(() => care.coProgrammeCare({ ...cfg, cartUrl:new URL('/co/cart', cfg.rootUrl) }, title, approved));
  const service = care.coProgrammeCare(cfg, title, approved);
  const price = value => ({ currencyIso:'COP', value });
  const phone = { product:{code:device}, quantity:1, totalPrice:price(1000) };
  const before = { entries:[phone], totalPrice:price(1000) };
  const selectedAddedServices = [{serviceProduct:{code:plan}, quantity:1}];
  const item = { product:{code:plan}, quantity:1, isServiceEntry:true, totalPrice:price(200) };
  const after = { entries:[{ ...phone, selectedAddedServices }, item], totalPrice:price(1200) };
  assert.equal(service.verify(before, after, 200).servicePrice, 200);
  assert.throws(() => service.verify(before, after, 201));
  assert.throws(() => service.verify(before, { ...after, entries:[phone, item] }, 200));
  assert.throws(() => service.verify(before, { ...after, totalPrice:{ currencyIso:'USD', value:1200 } }, 200));
});

test('CO EPP Trade-up requires a Colombian TV and matches only its cart and entry', () => {
  const trade = 'SAM-24936';
  const target = { title:trade + ' @dst' };
  assertScope(config, target, trade, env);
  for (const sku of ['SM-A346MLVELTC','QN85QN85DBKXZS','QN85QN85DBKXZX']) {
    assert.throws(() => assertScope({ ...config, sku, pdpUrl:new URL('p/' + sku, config.rootUrl) }, target, trade, env), /TV_REQUIRED/);
  }
  assert.throws(() => assertScope(config, info, trade, env));
  const source = { entryNumber:0 };
  const cart = { code:'cartA' };
  for (const code of ['current',cart.code]) assert.equal(matchesService(code,'0',cart,source), true);
  assert.equal(matchesService('cartB','0',cart,source), false);
  assert.equal(matchesService('current','1',cart,source), false);
  assert.equal(matchesService('current','0',{},source), false);
});

test('CO programme cart requires its exact S2 entry, product, identity and a non-financial run', () => {
  assertScope(config, info, id, env);
  for (const delta of [{ market:'CL' }, { environment:'S1' }, { program:'other' }, { authSlot:'second' },
    { apiSite:'co' }, { rootUrl:config.cartUrl }, { cartUrl:config.rootUrl }, { pdpUrl:config.cartUrl }, { sku:'' }]) {
    assert.throws(() => assertScope({ ...config, ...delta }, info, id, env));
  }
  for (const delta of [{ ALLOW_ORDER_SUBMIT:'1' }, { ALLOW_PAYMENT_SUBMIT:'1' }, { DST_ENVIRONMENT:'S1' }]) {
    assert.throws(() => assertScope(config, info, id, { ...env, ...delta }));
  }
  assert.throws(() => assertScope(config, { ...info, retry:1 }, id, env));
  assert.throws(() => assertScope(config, info, 'SAM-24890', env));
});

test('CO preserves existing carts and verifies paid source and add-on lines in COP', () => {
  const totalPrice = { currencyIso:'COP', value:100 };
  const line = code => ({ product:{ code }, quantity:1, totalPrice });
  const empty = { entries:[], totalUnitCount:0, code:'cartA' };
  const cart = { entries:[line(config.sku)], totalUnitCount:1, code:empty.code, totalPrice };
  const addon = programmeAddonSku(config.rootUrl.href + 'p/ADD-ON', config);
  assertSource(cart, config.sku, empty);
  assert.throws(() => assertSource(cart, config.sku, cart));
  assert.throws(() => assertSource(cart, config.sku, { ...empty, code:'cartB' }));
  assert.throws(() => assertSource(cart, addon, empty));
  assert.throws(() => programmeAddonSku('/co/p/ADD-ON', config));
  assert.throws(() => programmeAddonSku(config.pdpUrl.href, config));
  const after = { ...cart, entries:[...cart.entries, line(addon)], totalUnitCount:2 };
  verifyAddonLines(after, config.sku, addon, 'CO');
  for (const delta of [{ quantity:2 }, { giveAway:true }, { isServiceEntry:true }, { totalPrice:{ currencyIso:'USD', value:1 } }]) {
    assert.throws(() => verifyAddonLines({ ...after, entries:[line(config.sku), { ...line(addon), ...delta }] }, config.sku, addon, 'CO'));
  }
});
