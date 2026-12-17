const {test} = require('node:test');
const assert = require('node:assert/strict');
const {verifyCart, initialProof, verifySplit} = require('../../flows/cl/clRewardsOrder.cjs');

test('CL payment requires exactly one controlled CLP line and the same cart', () => {
  const item = {quantity:1,product:{code:'SKU'}};
  const cart = {code:'a', entries:[item], totalPrice:{currencyIso:'CLP',value:1000}};
  assert.equal(verifyCart(cart, 'SKU', 'a'), 1000);
  for (const change of [{code:'b'}, {entries:[item,item]}, {entries:[{...item,quantity:2}]},
    {entries:[{...item,giveAway:true}]}, {totalPrice:{currencyIso:'COP',value:1000}}])
    assert.throws(() => verifyCart({...cart,...change},'SKU','a'), /SINGLE_CART/);
  assert.throws(() => verifyCart(cart,'other'), /SINGLE_CART/);
});

test('CL minimum conversion and exact balance and quote deltas are mandatory', () => {
  const mode = {code:'cl-rewardsPaymentMode',params:Object.entries({
    minRewardAmount:'50.0',exchangeRate:'1.0',redeemPoints:'49950.0',
  }).map(([key,value]) => ({key,value:{value}}))};
  const before = initialProof(mode,1411480);
  const split = {redeemPoints:'49900.0',splitRemainingAmountInt:'1411430.00'};
  assert.deepEqual(verifySplit(before,split,1411480),
    {balanceBefore:49950,balanceAfter:49900,remainingBefore:1411480,remainingAfter:1411430});
  assert.throws(() => initialProof({...mode,code:'co-rewardsPaymentMode'},1411480), /MODE/);
  for (const entry of mode.params)
    assert.throws(() => initialProof({...mode,params:[...mode.params,entry]},1411480), /MINIMUM/);
  for (const change of [{redeemPoints:'49899'}, {splitRemainingAmountInt:null}, {splitRemainingAmountInt:1411480}])
    assert.throws(() => verifySplit(before,{...split,...change},1411480),/SPLIT/);
  assert.throws(() => verifySplit(before,split,1411479),/SPLIT/);
});
