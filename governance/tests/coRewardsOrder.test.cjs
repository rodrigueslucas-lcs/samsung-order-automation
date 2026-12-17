const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validateRemainder,initialProof,splitProof,checkCart}=require('../../flows/co/coRewardsOrder.cjs');
test('CO Rewards amounts must be positive whole points and pesos',()=>{
  const split={redeemPoints:'99999.0',splitRemainingAmountInt:'15199899.00'};
  assert.deepEqual(splitProof(split),{balance:99999,remaining:15199899});
  for(const key of Object.keys(split)) for(const value of [undefined,0,-1,0.1,'NaN',null])
    assert.throws(()=>splitProof({...split,[key]:value}),/SPLIT/);
});
test('CO Rewards requires one unit of the selected SKU in COP',()=>{
  const item={product:{code:'A'},quantity:1}, valid={entries:[item],totalPrice:{currencyIso:'COP',value:8500}};
  checkCart(valid,'A');
  assert.throws(()=>checkCart(valid,'B'),/SINGLE_CART/);
  for(const entries of [[],[item,item],[{...item,quantity:8}]])
    assert.throws(()=>checkCart({...valid,entries},'A'),/SINGLE_CART/);
  for(const totalPrice of [{value:1,currencyIso:'COP'},{value:8500,currencyIso:'USD'}])
    assert.throws(()=>checkCart({...valid,totalPrice},'A'),/SINGLE_CART/);
});

test('CO reads the one-point contract from Rewards details only before redemption',()=>{
  const cart={code:'test',totalPrice:{value:2000}};
  const mode={code:'co-rewardsPaymentMode',params:Object.entries({
    minRewardAmount:1,exchangeRate:1,redeemPoints:20,
  }).map(([key,value])=>({key,value:{value}}))};
  assert.deepEqual(initialProof(mode,cart),{balance:20,remaining:2000});
  assert.throws(()=>initialProof({...mode,code:'cl-rewardsPaymentMode'},cart),/DETAILS/);
  for(const item of mode.params) {
    assert.throws(()=>initialProof({...mode,params:mode.params.filter(x=>x!==item)},cart),/BASELINE/);
    assert.throws(()=>initialProof({...mode,params:[...mode.params,item]},cart),/BASELINE/);
  }
  assert.throws(()=>splitProof({maxCartRewardPoints:100}),/SPLIT/);
});

test('CO card quote must reflect one redeemed point after a native price reduction',()=>{
  const proof={balanceBefore:100,balanceAfter:99,remainingBefore:1000,remainingAfter:999};
  assert.equal(validateRemainder(proof,{balance:99,remaining:899},900),899);
  assert.equal(validateRemainder(proof,{balance:99,remaining:999},1000),999);
  for(const [balance,remaining,total] of [[99,999,900],[98,899,900],[99,900,900],[99,1100,1101],[99,0,1]])
    assert.throws(()=>validateRemainder(proof,{balance,remaining},total),/RECONCILIATION/);
});
