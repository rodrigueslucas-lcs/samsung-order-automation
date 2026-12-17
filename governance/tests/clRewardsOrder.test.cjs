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

test('CL net cart price includes exactly the proven fifty CLP once', () => {
  const {verifyCardQuote} = require('../../flows/cl/clRewardsOrder.cjs');
  const before = {balance:49900,remaining:1411480};
  const split = {redeemPoints:'49850.0',splitRemainingAmountInt:'1411430.00'};
  const proof = verifySplit(before,split,before.remaining);
  const cart = {code:'a',entries:[{quantity:1,product:{code:'SKU'}}],
    totalPrice:{currencyIso:'CLP',value:1411430},rewardAmount:'$50'};
  const check = (c=cart,s=split,p=proof) => verifyCardQuote(before,p,c,s,'SKU','a');
  assert.equal(check(),1411430);
  for(const value of [1411480,1411380,1411431])
    assert.throws(()=>check({...cart,totalPrice:{...cart.totalPrice,value}}), /QUOTE/);
  assert.throws(()=>check({...cart,rewardAmount:'$500'}),/QUOTE/);
  assert.throws(()=>check({...cart,code:'b'}),/SINGLE_CART/);
  assert.throws(()=>check(cart,{...split,redeemPoints:'49800'}),/SPLIT/);
  assert.throws(()=>check(cart,split,{...proof,remainingAfter:1411480}),/QUOTE/);
});

test('only a matching redeemed CL local journal can resume before payment', () => {
  const journal = require('../../utils/rewardsOrderAttempt.cjs');
  const {env} = require('../../utils/samRunner.cjs').plan(['sam','SAM-24825','--env=S2','--new-order'],{CL_REWARDS_RESUME_AT:'stale'});
  assert.equal(env.CL_REWARDS_RESUME_AT,undefined);
  const page = {url:()=> 'https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT'};
  let data;
  const io = {existsSync:()=>!!data,readFileSync:()=>data,writeFileSync:(_,s)=>{data=s;}};
  const opts = {env,io,before:{balance:500,remaining:1000},sku:'sku',cartCode:'a',now:()=> 't'};
  const attempt=journal.beginClFollowup(page,opts);
  env.CL_REWARDS_RESUME_AT='t';
  assert.throws(()=>journal.clFollowup({env,io}),/NOT_REDEEMED/);
  attempt.redeemed({balanceBefore:500,balanceAfter:450,remainingBefore:1000,remainingAfter:950});
  assert.throws(()=>journal.beginClFollowup(page,{...opts,cartCode:'b'}),/MISMATCH/);
  assert.throws(()=>journal.clFollowup({io,env:{...env,CL_REWARDS_RESUME_AT:'old'}}),/NOT_REDEEMED/);
  journal.beginClFollowup(page,opts).submitting();
  assert.throws(()=>journal.beginClFollowup(page,opts),/NOT_REDEEMED/);
});
