const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const source=fs.readFileSync('flows/smb/dstGuestRewards.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
const config=market=>({environment:'S2',baseUrl:new URL(`https://stg2.shop.samsung.com/${market.toLowerCase()}/`),bootstrapUrl:new URL('https://stg2.shop.samsung.com/getcookie.html')});
function expect(value){return{toBe:x=>assert.equal(value,x),toEqual:x=>assert.deepEqual(Array.from(value),Array.from(x)),async toBeVisible(){assert.notEqual(value.visible,false);},async toHaveURL(want){const url=new URL(value.url());assert.ok(typeof want==='function'?want(url):want.test(url.href));}};}
const desktopViewport = require('../../utils/desktopViewport.cjs');
function api(overrides={},suffix=''){return vm.runInNewContext(source+suffix+'\n({verifyDstGuestIdentity,runGuestRewardsJourney,withDstGuestRewards,withDstGuestScenario});',{URL,expect,desktopViewport,mxConfig:{getMxConfig:()=>config('MX')},peConfig:{getPeQstConfig:()=>config('PE')},...overrides});}
for(const market of ['MX','PE'])test(`${market} guest Rewards requires text and hovered tooltip on every causal stage`,async()=>{
 const calls=[],page={url:()=>`https://stg2.shop.samsung.com/${market.toLowerCase()}/checkout/one?step=CHECKOUT_STEP_PAYMENT`};
 const journey=async(p,c,...args)=>{assert.equal(p,page);const options=args.at(-1);for(const stage of ['cart','checkout','payment'])await options.observeStage(stage,page);};
 const s=api({reachMxGuestPayment:journey,reachPeGuestPayment:journey,assertions:{validateRewardsText:async(p,stage)=>{calls.push(stage);return{stage};}},evidence:{recordBusinessEvidence:(i,e)=>{assert.equal(e.identity,'guest');calls.push('evidence-'+e.stage);}}});
 await s.runGuestRewardsJourney(page,config(market),market,{});assert.deepEqual(calls,['cart','evidence-cart','checkout','evidence-checkout','payment','evidence-payment']);
});
test('missing or reordered stage and missing tooltip fail without importing another case approval',async()=>{
 for(const stages of [['cart','checkout'],['checkout','cart','payment'],['cart','checkout','payment']]){
  const s=api({reachMxGuestPayment:async(p,c,email,{observeStage})=>{for(const stage of stages)await observeStage(stage);},assertions:{validateRewardsText:async(p,stage)=>{if(stage==='payment')throw Error('native tooltip missing');return{stage};}},evidence:{recordBusinessEvidence(){}}});
  await assert.rejects(s.runGuestRewardsJourney({url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'},config('MX'),'MX',{}));
 }
});
function identityPage(uid='anonymous',status=200){const requests=[];return{requests,url:()=>config('MX').baseUrl.href,getByText:()=>({visible:true}),goto:async url=>requests.push(url),waitForResponse:async predicate=>{
 const response=(host,path,method='GET')=>({url:()=>`https://${host}${path}`,request:()=>({method:()=>method}),status:()=>status,json:async()=>({uid})});
 const path='/tokocommercewebservices/v2/mx/users/current';assert.equal(predicate(response('other.example',path)),false);assert.equal(predicate(response('s2-smb-api-cdn.ecom-stg.samsung.com',path.replace('/mx/','/co/'))),false);assert.equal(predicate(response('s2-smb-api-cdn.ecom-stg.samsung.com',path,'POST')),false);
 const r=response('s2-smb-api-cdn.ecom-stg.samsung.com',path);assert.equal(predicate(r),true);return r;
}};}
test('guest identity requires native exact-market anonymous response, not merely an empty state',async()=>{
 const s=api();await s.verifyDstGuestIdentity(identityPage(),config('MX'),'MX');
 for(const [uid,status]of [['registered-synthetic',200],['anonymous',503],['',200]])await assert.rejects(s.verifyDstGuestIdentity(identityPage(uid,status),config('MX'),'MX'),/GUEST_IDENTITY_NOT_PROVEN/);
});
test('guest context closes on failure and blocks financial, profile, administrative and Account navigation while permitting cart addresses',async()=>{
 let closed=false,guard;const context={route:async(pattern,fn)=>{guard=fn;},newPage:async()=>({screenshot:()=>{},}),close:async()=>{closed=true;}};
 const browser={newContext:async options=>{assert.deepEqual(JSON.parse(JSON.stringify(options.storageState)),{cookies:[],origins:[]});return context;}};
 const s=api({assertDstCommerceAvailable:async()=>{},pilot:require('../../utils/dstPilot.cjs'),screenshotSafety:{pilotScreenshotOptions:x=>x},journeyStub:async()=>{
  for(const [path,method,nav,blocked]of [['/tokocommercewebservices/v2/mx/users/current/carts/current/addresses/delivery','POST',false,false],['/mx/placeOrder','POST',false,true],['/tokocommercewebservices/v2/mx/users/current/addresses','POST',false,true],['/backoffice/cronjob','POST',false,true],['https://account.samsung.com/iam/authorize','GET',true,true]]){
   let action='';await guard({request:()=>({url:()=>path.startsWith('https:')?path:'https://stg2.shop.samsung.com'+path,method:()=>method,isNavigationRequest:()=>nav}),abort:async()=>{action='abort';},fallback:async()=>{action='fallback';}});assert.equal(action,blocked?'abort':'fallback');
  }
 }},'\nverifyDstGuestIdentity=async()=>{};runGuestRewardsJourney=journeyStub;');
 await assert.rejects(s.withDstGuestRewards(browser,{},'MX','SAM-24975'));assert.equal(closed,true);
});
test('maintenance and unreviewed SAM/store scope cannot create or renew a guest browser context',async()=>{
 const browser={newContext:()=>assert.fail('context must not open')};const s=api({assertDstCommerceAvailable:async()=>{throw Error('DST_ENVIRONMENT_BLOCKED');}});
 await assert.rejects(s.withDstGuestRewards(browser,{},'MX','SAM-24975'),/ENVIRONMENT_BLOCKED/);
 for(const [market,id]of [['CO','SAM-24975'],['MX','SAM-25066'],['MX','SAM-25045']])await assert.rejects(s.withDstGuestRewards(browser,{},market,id),/SCOPE_NOT_REVIEWED/);
});

for (const native of [false, true]) test('CO guest notification handler follows mobile and ' +
  (native ? 'native' : 'headless') + ' desktop contexts', async () => {
  const screens = [], handlers = [];
  const s = api({
    assertDstCommerceAvailable: async () => {},
    desktopViewport: { desktopOptions: viewport => desktopViewport.desktopOptions(viewport, native) },
    coConfig: { getCoQstConfig: () => config('CO') },
    dstContextOptions: ({ mobile }) => ({ viewport: { width: mobile ? 390 : 1440 } }),
    coReminder: { installCoNotificationReminder: async (page, options) => handlers.push(options.mobile) },
  }, '\nverifyDstGuestIdentity=async()=>{};');
  const browser = { newContext: async options => {
    screens.push(options.viewport === null ? null : options.viewport.width);
    return { route: async () => {}, newPage: async () => ({ screenshot() {} }), close: async () => {} };
  }};
  for (const id of ['SAM-24924', 'SAM-24887']) {
    await s.withDstGuestScenario(browser, {}, 'CO', id, async () => {});
  }
  assert.deepEqual(screens, [390, native ? null : 1440]);
  assert.deepEqual(handlers, [true, false]);
});
