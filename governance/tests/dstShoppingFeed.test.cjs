const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const {shoppingFeedUrl,shoppingFeedProof}=require('../../utils/dstShoppingFeed.cjs');
test('feed URL needs explicitly approved current-market staging operation; no guessed route or credential URL',()=>{
 for(const market of ['MX','PE','CO','CL'])assert.match(shoppingFeedUrl(market,'S2',{[`DST_${market}_GOOGLE_FEED_URL`]:`https://stg2.shop.samsung.com/${market.toLowerCase()}/googleShoppingFeed.xml`}),/googleShoppingFeed/);
 for(const market of ['MX','PE','CO','CL']){
   const template=fs.readFileSync(`docs/smb_priority_templates/STG-${market}-Smoke-Test-Template.md`,'utf8');
   const url=shoppingFeedUrl(market,'S2',{});
   assert.ok(template.includes('('+url+')'));
   assert.throws(()=>shoppingFeedUrl(market,'S1',{}),/APPROVED_GOOGLE_FEED_URL_REQUIRED/);
 }
 for(const value of ['https://www.samsung.com/mx/googleShoppingFeed.xml','https://stg2.shop.samsung.com/co/googleShoppingFeed.xml','https://stg2.shop.samsung.com/mx/something.xml','https://user:secret@stg2.shop.samsung.com/mx/googleShoppingFeed.xml','https://stg2.shop.samsung.com/mx/googleShoppingFeed.xml?token=synthetic'])assert.throws(()=>shoppingFeedUrl('MX','S2',{DST_MX_GOOGLE_FEED_URL:value}),/SCOPE_NOT_APPROVED/);
});
const rss=(items)=>`<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>${items}</channel></rss>`;
const item=(image='https://images.example.test/item.png',description='Synthetic product description')=>`<item><g:image_link>${image}</g:image_link><description>${description}</description></item>`;
test('native XML parser verifies every product, namespace, usable image link and nonempty description',async()=>{
 const {chromium}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();const valid=await page.evaluate(shoppingFeedProof,rss(item()+item('http://images.example.test/two.png')));assert.deepEqual(valid,{products:2,imageLinks:2,descriptions:2});
  for(const xml of ['<html><body>Maintenance</body></html>','<rss><channel></rss>',rss(''),rss(item().replace('g:image_link','wrong:image_link')),rss(item('javascript:alert(1)')),rss(item('https://images.example.test/x',' ')),rss(item()+item('https://images.example.test/x','')),`<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///ignored">]>${rss(item())}`])await assert.rejects(page.evaluate(shoppingFeedProof,xml));
  const report = await page.evaluate(shoppingFeedProof, {
    xml: rss(item() + item('not-an-image', '')), reportErrors: true,
  });
  assert.deepEqual(report, {
    products: 2, imageLinks: 1, descriptions: 1,
    errors: {
      DST_FEED_IMAGE_LINK_INVALID: { count: 1, examples: [] },
      DST_FEED_DESCRIPTION_REQUIRED: { count: 1, examples: [] },
    },
  });
  await assert.rejects(page.evaluate(shoppingFeedProof, { xml: '<rss>', reportErrors: true }), /DST_FEED_XML_INVALID/);
 }finally{await browser.close();}
});
test('PE invalid product counts are attached before failure and never recorded as success', async () => {
  const source = fs.readFileSync('flows/smb/dstShoppingFeed.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
  const report = {
    products: 3, imageLinks: 3, descriptions: 2,
    errors: { DST_FEED_DESCRIPTION_REQUIRED: { count: 1, examples: ['ABC-123'] } },
  };
  const calls = [];
  const run = vm.runInNewContext(source + '\nrunShoppingFeed;', {
    process: { env: { DST_ENVIRONMENT: 'S2' } },
    feed: { shoppingFeedUrl, shoppingFeedProof },
    expect: value => ({ toBe: expected => assert.equal(value, expected) }),
    evidence: { recordBusinessEvidence: () => calls.push('success') },
  });
  const request = {
    get: async url => ({
      status: () => 200,
      text: async () => url.endsWith('getcookie.html') ? 'You can access pages now' : 'opaque feed data',
    }),
    dispose: async () => calls.push('dispose'),
  };
  const page = { evaluate: async (parser, payload) => {
    assert.equal(parser, shoppingFeedProof);
    assert.equal(payload.reportErrors, true);
    assert.equal(payload.xml, 'opaque feed data');
    return report;
  } };
  const browser = { newContext: async () => ({
    newPage: async () => page, close: async () => calls.push('close'),
  }) };
  const info = { attach: async (name, attachment) => {
    assert.equal(attachment.contentType, 'application/json');
    assert.deepEqual(JSON.parse(attachment.body), {
      market: 'PE', environment: 'S2', id: 'SAM-25054', status: 200, ...report,
    });
    calls.push(name);
  } };
  await assert.rejects(run({ newContext: async () => request }, browser, info, 'PE', 'SAM-25054'),
    /DST_FEED_DESCRIPTION_REQUIRED/);
  assert.deepEqual(calls, ['shopping-feed-counts', 'close', 'dispose']);
});
test('feed requests do not redirect/login and owned API/browser resources close even on rejected content',async()=>{
 const source=fs.readFileSync('flows/smb/dstShoppingFeed.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 for(const mode of ['ok','parking','redirect','server','parser']){
  const calls=[];const req={get:async(u,options)=>{
   assert.equal(options.maxRedirects,0);
   if(u==='https://stg2.shop.samsung.com/getcookie.html'){
    calls.push('bootstrap'); return {status:()=>200,text:async()=>mode==='parking'?'Access denied':'You can access pages now'};
   }
   assert.deepEqual(calls,['bootstrap']);
   calls.push('get');return{status:()=>mode==='redirect'?302:mode==='server'?503:200,text:async()=>'<rss/>'};
  },dispose:async()=>calls.push('api-close')};
  const run=vm.runInNewContext(source+'\nrunShoppingFeed;',{feed:{shoppingFeedUrl:()=> 'https://stg2.shop.samsung.com/mx/googleShoppingFeed.xml',shoppingFeedProof:()=>{}},process:{env:{DST_ENVIRONMENT:'S2'}},expect:value=>({toBe:expected=>assert.equal(value,expected)}),evidence:{recordBusinessEvidence:()=>calls.push('evidence')}});
  const browser={newContext:async options=>{assert.deepEqual(JSON.parse(JSON.stringify(options.storageState)),{cookies:[],origins:[]});calls.push('empty-context');return{newPage:async()=>({evaluate:async()=>{if(mode==='parser')throw Error('invalid XML');return{products:1}}}),close:async()=>calls.push('browser-close')}}};
  const info={attach:async(name,{body})=>{assert.equal(name,'shopping-feed-counts');assert.equal(JSON.parse(body).products,1);}};
  if(mode==='ok')await run({newContext:async()=>req},browser,info,'MX','SAM-24961');else await assert.rejects(run({newContext:async()=>req},browser,info,'MX','SAM-24961'));
  if(mode==='parking')assert.ok(!calls.includes('get'));
  assert.equal(calls.at(-1),'api-close');if(['ok','parser'].includes(mode))assert.ok(calls.includes('browser-close'));if(mode!=='ok')assert.ok(!calls.includes('evidence'));
 }
});

test('Only the official CO S2 feed extends its GET deadline after setup, with no redirect or retry', async () => {
  const source = fs.readFileSync('flows/smb/dstShoppingFeed.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
  for (const [market, id, url, timeout] of [
    ['CO', 'SAM-24872', 'https://stg2.shop.samsung.com/co/googleShoppingFeed', 90000],
    ['CO', 'SAM-24872', 'https://stg2.shop.samsung.com/co/googleShoppingFeed.xml', 30000],
    ['CL', 'SAM-24783', 'https://stg2.shop.samsung.com/cl/googleShoppingFeed', 30000],
    ['PE', 'SAM-25054', 'https://stg2.shop.samsung.com/pe/googleShoppingFeed', 30000],
  ]) {
    const calls = [];
    const run = vm.runInNewContext(source + '\nrunShoppingFeed', {
      process: { env: { DST_ENVIRONMENT: 'S2' } }, feed: { shoppingFeedUrl: () => url },
    });
    const request = {
      async get(target, options) {
        calls.push([target, options.timeout, options.maxRedirects]);
        if (target === url) throw Error('read timeout');
        return { status: () => 200, text: async () => 'You can access pages now' };
      },
      async dispose() { calls.push('dispose'); },
    };
    await assert.rejects(run({ newContext: async () => request }, {}, {}, market, id), /read timeout/);
    assert.deepEqual(calls, [['https://stg2.shop.samsung.com/getcookie.html', 30000, 0],
      [url, timeout, 0], 'dispose']);
  }
});

test('MX native S2 feed requires an anonymous storefront and reads XML once in that same context', async () => {
  const source = fs.readFileSync('flows/smb/dstShoppingFeed.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
  for (const mode of ['anonymous', 'identity-failure', 'server-failure']) {
    const calls = [];
    const page = { close: async () => calls.push('page-close'), evaluate: async () => ({ products: 1 }) };
    const context = {
      newPage: async () => page,
      request: { get: async (url, options) => {
        assert.equal(url, 'https://stg2.shop.samsung.com/mx/googleShoppingFeed');
        assert.equal(options.maxRedirects, 0);
        assert.deepEqual(calls, ['anonymous', 'page-close']);
        calls.push('get');
        return { status: () => mode === 'server-failure' ? 502 : 200, text: async () => '<rss/>' };
      } },
      close: async () => calls.push('context-close'),
    };
    const run = vm.runInNewContext(source + '\nrunShoppingFeed;', {
      process: { env: { DST_ENVIRONMENT: 'S2' } },
      feed: { shoppingFeedUrl: () => 'https://stg2.shop.samsung.com/mx/googleShoppingFeed' },
      mx: { getMxConfig: env => env },
      verifyDstGuestIdentity: async (guest, config, market) => {
        assert.equal(guest, page);
        assert.equal(market, 'MX');
        assert.equal(config.MX_QST_ENVIRONMENT, 'S2');
        if (mode === 'identity-failure') throw Error('identity');
        calls.push('anonymous');
      },
      expect: value => ({ toBe: expected => assert.equal(value, expected) }),
      evidence: { recordBusinessEvidence: () => calls.push('evidence') },
    });
    const attempt = run(null, { newContext: async () => context }, { attach: async () => {} }, 'MX', 'SAM-24961');
    if (mode === 'anonymous') await attempt;
    else await assert.rejects(attempt, mode === 'identity-failure' ? /identity/ : /HTTP_502/);
    assert.equal(calls.filter(c => c === 'get').length, mode === 'identity-failure' ? 0 : 1);
    assert.equal(calls.includes('evidence'), mode === 'anonymous');
    assert.equal(calls.at(-1), 'context-close');
  }
});
