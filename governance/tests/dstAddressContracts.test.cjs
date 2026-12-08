const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const api = require('../../utils/dstAddressContracts.cjs');

function fixture(market='CO',store='EPP') {
  const site=store==='EPP'?'qa_program':market.toLowerCase();
  const root=new URL(`https://stg2.shop.samsung.com/${market.toLowerCase()}/${store==='EPP'?`multistore/${site}/${site}/`:''}`);
  const config={market,environment:'S2',program:site,rootUrl:root,baseUrl:root};
  const entry={market,store};return {config,entry,scope:api.addressScope(config,entry)};
}
test('address scopes reject Production, foreign programme, market and environment before a read',()=>{
  for(const market of ['MX','PE','CO','CL'])for(const store of ['BASE_STORE','EPP']){
    const f=fixture(market,store);assert.match(f.scope.api,/users\/current\/$/);
    for(const url of ['https://www.samsung.com/co/','https://stg2.shop.samsung.com/other/']){
      assert.throws(()=>api.addressScope({...f.config,rootUrl:new URL(url),baseUrl:new URL(url)},f.entry),/SCOPE_INVALID/);
    }
    assert.throws(()=>api.addressScope({...f.config,environment:'PROD'},f.entry),/SCOPE_INVALID/);
  }
});
test('native reads replay only an observed same-site GET with redirects disabled and detach listeners',async()=>{
  const f=fixture(), page=new EventEmitter(),sent=[];
  page.context=()=>({request:{fetch:async(request,options)=>{sent.push({request,options});return {status:()=>200,url:()=>request.url(),json:async()=>({addresses:[]})}}}});
  const watch=api.watchAddressReads(page,f.config,f.entry);
  const native={method:()=> 'GET',url:()=>f.scope.api+'addresses?fields=FULL'};
  page.emit('request',{method:()=> 'POST',url:native.url});
  page.emit('request',{method:()=> 'GET',url:()=>f.scope.api.replace('qa_program','foreign')+'addresses'});
  page.emit('request',native);
  assert.deepEqual(await watch.read('addresses'),{addresses:[]});
  assert.equal(sent.length,1);assert.equal(sent[0].request,native);assert.equal(sent[0].options.method,'GET');assert.equal(sent[0].options.maxRedirects,0);
  await assert.rejects(watch.read('orders'),/KIND_INVALID/);watch.stop();assert.equal(page.listenerCount('request'),0);
});
test('readback never treats HTTP errors, redirected payloads or duplicate IDs as persistence proof',async()=>{
  for(const status of [401,403,500]){
    const f=fixture(),page=new EventEmitter();page.context=()=>({request:{fetch:async()=>({status:()=>status})}});
    const watch=api.watchAddressReads(page,f.config,f.entry);page.emit('request',{method:()=> 'GET',url:()=>f.scope.api+'addresses'});
    await assert.rejects(watch.read('addresses'),/READ_REJECTED/);watch.stop();
  }
  assert.throws(()=>api.addresses({addresses:[{id:'same'},{id:'same'}]}),/AMBIGUOUS/);
  assert.throws(()=>api.addresses({orders:[]}),/CONTRACT_INVALID/);
});
test('saved checkout must persist the same address ID/street and an actual home delivery mode',()=>{
  const expected={id:'OWNED',line1:'QA STREET',line2:'123'};
  assert.equal(api.verifyCartDestination({deliveryAddress:{...expected},deliveryMode:{code:'standard'}},expected),true);
  for(const changed of [{deliveryAddress:{...expected,id:'OTHER'}},{deliveryAddress:{...expected,line2:'999'}},{pickupStore:{name:'STORE'}},{deliveryMode:{code:'pickup',pickup:true}},{deliveryMode:{code:'co-pickup-9-11'}},{deliveryMode:null}]){
    assert.throws(()=>api.verifyCartDestination({deliveryAddress:expected,deliveryMode:{code:'standard'},...changed},expected),/NOT_PERSISTED|NOT_PROVEN/);
  }
});
test('dual persistence requires two distinct newly created records, never a pre-existing or ambiguous match',()=>{
  const before={addresses:[{id:'OLD',line1:'QA SHIPPING',line2:'123'}]};
  const a={id:'NEW-S',line1:'QA SHIPPING',line2:'123'},b={id:'NEW-B',line1:'QA BILLING',line2:'124'};
  assert.deepEqual(api.matchOwnedAddresses(before,{addresses:[...before.addresses,a,b]},[a,b]).map(r=>r.id),['NEW-S','NEW-B']);
  assert.throws(()=>api.matchOwnedAddresses(before,{addresses:[...before.addresses,b]},[a,b]),/NOT_PROVEN/);
  assert.throws(()=>api.matchOwnedAddresses(before,{addresses:[a,{...a,id:'AMBIGUOUS'},b]},[a,b]),/NOT_PROVEN/);
  assert.throws(()=>api.requireProfileWrite({ALLOW_PROFILE_WRITE:'0'}),/AUTHORIZATION_REQUIRED/);
  api.requireProfileWrite({ALLOW_PROFILE_WRITE:'1'});
});
test('native one-line CO records retain strict street and ID proof without an invented line-2 requirement',()=>{
  const expected={id:'OWNED',line1:'QA Calle 7 #123'};
  assert.equal(api.verifyCartDestination({deliveryAddress:{...expected},deliveryMode:{code:'standard'}},expected),true);
  assert.throws(()=>api.verifyCartDestination({deliveryAddress:{...expected,line1:'OTHER STREET'},deliveryMode:{code:'standard'}},expected),/NOT_PERSISTED/);
  assert.throws(()=>api.addressParts({id:'NO-STREET',line1:' '}),/STREET_READBACK_REQUIRED/);
});
test('native grouped PE delivery is accepted only when every selected group is Home and no pickup is present',()=>{
 const expected={id:'OWNED',line1:'QA STREET',line2:'123'};
 const cart={deliveryAddress:expected,pickupItemsQuantity:0,deliveryOrderGroups:[{deliveryMode:{code:'pe-NORMAL2-0to1KG'}}]};
 assert.equal(api.verifyCartDestination(cart,expected),true);
 for(const change of [{pickupItemsQuantity:1},{deliveryOrderGroups:[{deliveryMode:{code:'pe-NORMAL'}},{deliveryMode:{code:'pe-pickup'}}]},{deliveryOrderGroups:[{}]},{deliveryOrderGroups:{}},{deliveryMode:{code:'pickup'}}])assert.throws(()=>api.verifyCartDestination({...cart,...change},expected),/NOT_PROVEN/);
});
