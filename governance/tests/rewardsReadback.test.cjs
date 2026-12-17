const {test} = require('node:test');
const assert = require('node:assert/strict');
const {rewardsOrder,matchReceipt} = require('../../flows/smb/rewardsReadback.cjs');
test('CO Rewards gross with tax and burned points must explain the entire card remainder',()=>{
  const order = {totalPriceWithTax:{value:15199900,currencyIso:'COP'},burnedRewardPoints:'1'};
  const amount = 15199899;
  assert.deepEqual(rewardsOrder(order,'CO',amount).totalPrice,{value:amount,currencyIso:'COP'});
  assert.equal(order.totalPrice,undefined);
  for(const burnedRewardPoints of [undefined,'0',2,'1.1'])
    assert.throws(()=>rewardsOrder({...order,burnedRewardPoints},'CO',amount));
  for(const totalPriceWithTax of [undefined,{value:15199900,currencyIso:'CLP'},{value:amount,currencyIso:'COP'}])
    assert.throws(()=>rewardsOrder({...order,totalPriceWithTax},'CO',amount));
  assert.throws(()=>rewardsOrder(order,'CL',amount));
  assert.throws(()=>rewardsOrder(order,'MX',amount));
});
test('CL order must match the CLP remainder. A public ID can omit a suffix but cannot change one',()=>{
  const order={totalPrice:{currencyIso:'CLP',value:1411430},burnedRewardPoints:50,status:'TEMPORARY'};
  for(const burnedRewardPoints of [undefined,0,1,'49',51])
    assert.throws(()=>rewardsOrder({...order,burnedRewardPoints},'CL',1411430),/DEBIT_MISMATCH/);
  assert.equal(rewardsOrder(order,'CL',1411430),order);
  assert.throws(()=>rewardsOrder(order,'CL',1411480));
  assert.throws(()=>rewardsOrder(order,'CO',1411430));
  assert.equal(matchReceipt('CL','CL261210-12345678','CL261210-12345678_7'),true);
  assert.equal(matchReceipt('CL','CL261210-12345678_8','CL261210-12345678_7'),false);
  assert.equal(matchReceipt('CL','CL261210-12345679','CL261210-12345678_7'),false);
  assert.equal(matchReceipt('CO','CO261210-12345678','CO261210-12345678_7'),false);
});
