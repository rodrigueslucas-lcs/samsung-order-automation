const test = require('node:test');
const assert = require('node:assert/strict');
const {cashQuote,verifyBuyer} = require('../../utils/mxCashOrder.cjs');
const sku = 'controlled';
const cart = {totalPrice:{currencyIso:'MXN',value:10001},entries:[{product:{code:sku},quantity:1}]};
test('MX Cash allows the official boundary and free gifts',()=>{
  const entries = [...cart.entries, {giveAway:true,quantity:1,totalPrice:{value:0}}];
  assert.equal(cashQuote({...cart,entries},sku).total,10001);
});
test('MX Cash requires a known positive amount in MXN',()=>{
  for(const value of [10001.01,0,-1,NaN,undefined,'5000']) {
    assert.throws(()=>cashQuote({...cart,totalPrice:{currencyIso:'MXN',value}},sku));
  }
  assert.throws(()=>cashQuote({...cart,totalPrice:{currencyIso:'USD',value:1}},sku));
});
test('MX Cash rejects a wrong SKU, extra products and charged gifts',()=>{
  assert.throws(()=>cashQuote(cart,'other'));
  assert.throws(()=>cashQuote({...cart,entries:cart.entries.concat(cart.entries)},sku));
  assert.throws(()=>cashQuote({...cart,entries:[...cart.entries,{giveAway:true,quantity:1,totalPrice:{value:1}}]},sku));
});
test('MX Cash requires a sandbox buyer before submission',()=>{
  const params=[{key:'testUserEmailId',value:{value:'fixture@testuser.com'}}];
  verifyBuyer({params,submitOrderEnabled:true,totalChanged:false});
  for (const details of [{},{params,totalChanged:true},{params,submitOrderEnabled:false},
    {params:[{key:'testUserEmailId',value:'fixture@example.org'}]}]) assert.throws(()=>verifyBuyer(details));
});
