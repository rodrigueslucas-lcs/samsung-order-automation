const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { getEppConfig } = require('../../config/markets/epp');
const { resolveMxStorefrontScope } = require('../../utils/mxStorefrontScope.cjs');
const { ownedLine, mxCartScope } = require('../../utils/dstMxEppCart.cjs');

const config = { ...getEppConfig('MX', { ENVIRONMENT:'S2' }), sku:'TEST' };
const { apiOrigin, cartPath } = resolveMxStorefrontScope(config.cartUrl, config);
const item = {entryNumber:3, product:{code:'TEST'}, quantity:1, totalPrice:{value:32,currencyIso:'MXN'}};
const req = (path, verb) => ({url:() => apiOrigin + cartPath + path, method:() => verb});

function fixture(initial = []) {
  const page = new EventEmitter();
  const moves = [];
  page.viewportSize = () => ({ width: 1440, height: 1000 });
  page.mouse = { move: async (x, y) => moves.push([x, y]) };
  let entries = initial;
  page.goto = async () => {};
  page.waitForResponse = async filter => {
    const response = {request:() => req('', 'GET'), status:() => 200, json:async () => ({ code:'owned', entries })};
    assert.equal(filter(response), true);
    return response;
  };
  const scope = mxCartScope(page, config);
  async function add() {
    page.emit('response', { request:() => req('/entries', 'POST'), ok:() => true });
    entries = [item];
    return {clearMxCartAndConfirmEmpty: async () => {
      assert.deepEqual(moves, [[1, 998]], 'leave the navigation before cleanup');
      assert.equal(scope.allowDelete(req('/entries/3','DELETE')), true);
      entries = [];
    }};
  }
  return {scope, add, set: next => { entries = next; }};
}

test('existing programme cart is preserved even if the SKU happens to match', async () => {
  const {scope} = fixture([item]);
  await assert.rejects(scope.add(() => assert.fail()), /NONEMPTY_CART_PRESERVED/);
  assert.equal(scope.allowDelete(req('/entries/3','DELETE')), false);
  await scope.restore();
});
test('read-only summary accepts only the approved single MXN cart line and grants no deletion', async () => {
  assert.equal(await fixture().scope.existingSummary({ allowEmpty: true }),null);
  await assert.rejects(fixture([item,item]).scope.existingSummary({ allowEmpty: true }), /SINGLE_APPROVED_PRODUCT_REQUIRED/);
  for (const entries of [[], [item,item], [{...item,quantity:2}], [{...item,product:{code:'NEW'}}],
    [{...item,totalPrice:{value:32,currencyIso:'USD'}}]]) {
    await assert.rejects(fixture(entries).scope.existingSummary(), /SINGLE_APPROVED_PRODUCT_REQUIRED/);
  }
  const {scope} = fixture([item]);
  assert.deepEqual(await scope.existingSummary(), {sku:'TEST',quantity:1});
  assert.equal(scope.allowDelete(req('/entries/3','DELETE')),false);
  await scope.restore();
});
test('one programme entry can be removed once after the controlled add', async () => {
  const {scope,add} = fixture();
  await scope.add(add);
  assert.equal(scope.allowDelete(req('/entries/4','DELETE')), false);
  await scope.restore();
  assert.equal(scope.allowDelete(req('/entries/3','DELETE')), false);
});
test('uncertain add or changed cart stops before cleanup', async () => {
  const {scope,add,set} = fixture();
  await assert.rejects(fixture().scope.add(async () => ({})), /ADD_NOT_CONFIRMED/);
  await scope.add(add);
  set([item,{...item,entryNumber:5}]);
  await assert.rejects(scope.restore(), /OWNERSHIP_CHANGED/);
  assert.throws(() => ownedLine(undefined,'TEST'), /CART_READ_REQUIRED/);
  assert.equal(ownedLine([item,{...item,entryNumber:4,giveAway:true,totalPrice:{value:0}}], 'TEST'), 3);
  assert.throws(() => ownedLine([item], 'OTHER'), /OWNERSHIP_CHANGED/);
});

for (const care of [true,false]) {
  test('restore only the verified MX EPP ' + (care ? 'linked plan' : 'additional product'), async () => {
    const {scope,add,set} = fixture();
    const cart = await scope.add(add);
    const parent = care ? {...item,selectedAddedServices:[{serviceProduct:{code:'EXTRA'}}]} : item;
    const extra = {...item,entryNumber:4,product:{code:'EXTRA'},isServiceEntry:care};
    scope.confirmAddition(await scope.readCart(), 'EXTRA', care ? 'cart-care' : 'cart-addons');
    set([parent,extra]);
    assert.equal(scope.allowDelete(req('/entries/4','DELETE')), false);
    const clear = cart.clearMxCartAndConfirmEmpty;
    cart.clearMxCartAndConfirmEmpty = async () => {
      assert.equal(scope.allowDelete(req('/entries/5','DELETE')), false);
      assert.equal(scope.allowDelete(req('/entries/4','DELETE')), !care);
      assert.equal(scope.allowDelete(req('/entries/4','DELETE')), false);
      await clear();
    };
    await scope.restore();
  });
}

test('a changed cart, mismatched SKU or unlinked care never grants an additional delete', async () => {
  for (const kind of ['cart-care','cart-addons']) {
    const {scope,add,set} = fixture();
    await scope.add(add);
    const before = await scope.readCart();
    assert.throws(()=>scope.confirmAddition(before, 'TEST', kind), /NOT_OWNED/);
    scope.confirmAddition(before, 'EXTRA', kind);
    const extra = {...item,entryNumber:5,product:{code:kind==='cart-care'?'EXTRA':'OTHER'},isServiceEntry:kind==='cart-care'};
    set([item,extra]);
    await assert.rejects(scope.restore(), /OWNERSHIP_CHANGED/);
    assert.equal(scope.allowDelete(req('/entries/5','DELETE')), false);
  }
});
