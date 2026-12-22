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

test('CL Rewards saves the visible error and scoped response without payment data', async () => {
  const {EventEmitter} = require('node:events');
  const {observeClRewardsSubmit} = require('../../flows/cl/clRewardsOrder.cjs');
  const page = new EventEmitter();
  const attachments = [];
  const info = { attach:async (name,data) => attachments.push({name,...data}) };
  const alert = { filter:()=>alert, first:()=>alert, waitFor:async()=>{}, scrollIntoViewIfNeeded:async()=>{} };
  page.getByText = () => alert;
  page.locator = selector => selector;
  page.screenshot = async ({mask}) => {
    assert.ok(mask[0].includes('iframe'));
    return Buffer.from('alert');
  };
  const finish = observeClRewardsSubmit(page,info);
  const emit = (market,mode,method='POST') => page.emit('response', {
    request:()=>({method:()=>method}),
    url:()=> 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/'+market+'/users/current/carts/current/paymentmodes/'+mode+'/submitOrder?private',
    status:()=>200, json:async()=>({type:'submitOrderDataWsDto',code:601,details:'private'}),
  });
  emit('co','cl-mercadoCC');
  emit('cl','cl-mercadoCC','GET');
  emit('cl','cl-flowKhipu');
  emit('cl','cl-UPPMercadoCC');
  emit('cl','cl-mercadoCC');
  await finish('601');
  assert.equal(page.listenerCount('response'),0);
  assert.equal(attachments.length,2);
  assert.equal(attachments[0].contentType,'image/png');
  const report = JSON.parse(attachments[1].body);
  assert.equal(report.alertVisible,true);
  assert.equal(report.capture,'601');
  assert.equal(attachments[1].body.includes('private'),false);
  assert.deepEqual(report.steps.map(s=>[s.mode,s.http,s.businessCode]),
    [['cl-UPPMercadoCC',200,'601'],['cl-mercadoCC',200,'601']]);
});

test('CL card rejection requires a single scoped submit and the exact matching capture error', () => {
  const {isClRewardsCardRejection:matches} = require('../../flows/cl/clRewardsOrder.cjs');
  const error = Error('The single registered-card submit completed with TIMEOUT, but no order number was observable. Do not retry blindly.');
  const rejected = Error('Payment submit returned submitOrderDataWsDto business code 601 despite HTTP success. Samsung confirmation was not proven. Do not retry blindly.');
  const step = {mode:'cl-mercadoCC',http:200};
  const proof = {steps:[step],alertVisible:true,capture:'TIMEOUT'};
  assert.equal(matches(proof,error),true);
  const direct = {...proof,alertVisible:false,capture:'601',steps:[{...step,businessCode:'601'}]};
  assert.equal(matches(direct,rejected),true);
  assert.equal(matches(direct,error),false);
  assert.equal(matches(proof,rejected),false);
  assert.equal(matches(direct,Error('Payment failed 601')),false);
  for (const change of [{steps:[]},{steps:[step,step]},{steps:[{...step,http:500}]},
    {steps:[{...step,mode:'cl-flowKhipu'}]},{steps:[{...step,businessCode:'501'}]},
    {alertVisible:false},{capture:'CONFIRMATION'}]) assert.equal(matches({...proof,...change},error),false);
  for (const reason of ['CL_REWARDS_ORDER_ID_MISMATCH_NO_RETRY','REWARDS_ORDER_DEBIT_MISMATCH','Timeout'])
    assert.equal(matches(proof,Error(reason)),false);
});
