const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const catalog = require('../dst-static-expansion.json');
const { executionPlan } = require('../../utils/dstExecution.cjs');

test('every expansion SAM has unique canonical ownership and targeted nonfinancial discovery', () => {
  const ids = new Set();
  for (const row of catalog.cases) {
    assert.ok(!ids.has(row.id)); ids.add(row.id);
    assert.match(row.spec, new RegExp(`^tests/markets/${row.market.toLowerCase()}/dst/${row.store === 'EPP' ? 'epp' : 'base-store'}/`));
    const spec = fs.readFileSync(row.spec, 'utf8');
    assert.ok(spec.includes(row.id));
    const plan = executionPlan([row.market,'--store',row.store,'--priority',row.priority,'--ids',row.id,'--list'], {DST_ENVIRONMENT:'S2'});
    assert.deepEqual(plan.cases.map(c=>c.id),[row.id]);
    assert.equal(plan.childEnv.ALLOW_PAYMENT_SUBMIT,'0');
    assert.equal(plan.childEnv.ALLOW_ORDER_SUBMIT,'0');
    assert.ok(plan.command.includes('--list'));
    assert.ok(plan.command.includes(row.spec));
    assert.equal(row.executionStatus,'NOT_VERIFIED');
  }
});

test('address specs dispatch the exact registered market, store and action for each SAM', () => {
  for (const { id, market, store, kind, spec } of catalog.cases) {
    if (!spec.endsWith('/addresses.spec.js')) continue;
    const source = fs.readFileSync(spec, 'utf8');
    const calls = [...source.matchAll(/runDstStaticCase\(\s*browser,\s*info,\s*(\{[^{}]+\})\s*\)/g)]
      .map(([, data]) => JSON.parse(data))
      .filter(call => call.id === id);
    assert.deepEqual(calls, [{ id, market, store, kind }], id);
  }
});

test('targeted runner rejects wrong market/store/priority and never falls back to QST', () => {
  const row = catalog.cases[0];
  for (const change of [
    { store: row.store === 'BASE_STORE' ? 'EPP' : 'BASE_STORE' },
    { priority: row.priority === 'P1' ? 'P2' : 'P1' },
    { market: row.market === 'PE' ? 'CL' : 'PE' },
  ]) {
    const { market, store, priority } = { ...row, ...change };
    const args = [market, '--store', store, '--priority', priority, '--ids', row.id, '--list'];
    assert.throws(() => executionPlan(args, { DST_ENVIRONMENT: 'S2' }),
      /MISMATCH|NOT_IMPLEMENTED/, row.id + ' must reject a different ' + Object.keys(change)[0]);
  }
});

test('new SAMs have exactly one executable DST title in their market/store, including legacy specs', () => {
  const walk = folder => fs.readdirSync(folder,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(folder+'/'+entry.name):entry.name.endsWith('.spec.js')?[folder+'/'+entry.name]:[]);
  for (const row of catalog.cases) {
    const root=`tests/markets/${row.market.toLowerCase()}/dst/${row.store==='EPP'?'epp':'base-store'}`;
    const owners=[];
    for(const file of walk(root))for(const match of fs.readFileSync(file,'utf8').matchAll(/\btest\(\s*(['"])(.*?)\1/g))if(new RegExp(`\\b${row.id}\\b`).test(match[2]))owners.push(file);
    assert.deepEqual(owners,[row.spec],row.id);
  }
});

function fakeExpect(value) {
  return {
    async toBeVisible(){assert.ok(value?.visible !== false,'required native element missing');},
    async toHaveAttribute(name,expected){assert.equal(await value.getAttribute(name),expected);},
    toBeGreaterThan(n){assert.ok(value>n,'empty required content');},
    toBe(n){assert.equal(value,n);},
    toMatch(pattern){assert.match(value,pattern);},
    async toHaveURL(predicate){assert.ok(predicate(new URL(value.url())));},
  };
}
fakeExpect.poll = fn => ({async toBe(expected){assert.equal(await fn(),expected);}});

function fixture({missing,loaded=true,services=false,market='CO',store='BASE_STORE'}={}) {
  const seen=[];
  const node=label=>({visible:label!==missing,first(){return this;},filter(){return this;},getByRole(role){return node(role);},locator(selector){return node(selector);},
    async innerText(){seen.push(label);return 'Configured product';},async count(){return label===missing?0:1;},async evaluate(){return loaded;},async scrollIntoViewIfNeeded(){seen.push('footer-scroll');}});
  const item=node('item');
  const page={url:()=> 'https://stg2.shop.samsung.com/'+market.toLowerCase()+(store==='EPP'?'/multistore/qa/qa/cart':'/cart'),getByRole:role=>node(role==='main'?'main':role)};
  const main=node('main');main.getByRole=()=>node('information-icon');const offer=node('information-icon');offer.innerText=async()=> 'Compra en cuotas y entrega';offer.all=async()=>[offer];offer.getAttribute=async name=>name==='tabindex'?'0':null;offer.locator=()=>offer;main.locator=()=>offer;page.getByRole=role=>role==='main'?main:node(role);
  const cart={cartUrl:page.url(),sku:'SYNTHETIC-SKU',currencyPattern:/\$/,orderSummaryTitle:node('summary'),totalTitle:node('total'),async validateProductInCart(){seen.push('sku');}};
  const presentation={async findCartItemBySku(p,sku){assert.equal(sku,cart.sku);return item;},async validateCartItemPresentation(){seen.push('price-thumbnail');},async inspectAvailableServices(){seen.push('services');return {visible:services,controlCount:services?1:0,textCount:services?1:0};}};
  const source=fs.readFileSync('flows/smb/dstStaticExpansion.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function|const)/g,'');
  const sharedModule={exports:{}};
  vm.runInNewContext(fs.readFileSync('flows/smb/cartUi.cjs','utf8'),{require:id=>id==='@playwright/test'?{expect:fakeExpect}:presentation,module:sharedModule,URL});
  const cartUiAssertions=sharedModule.exports;
  const api=vm.runInNewContext(source+'\n({cartUi,accountOptions,runDstStaticCase});',{expect:fakeExpect,presentation,cartUiAssertions,URL,catalog});
  return {api,page,cart,seen};
}

test('cart UI proves all seven official clauses and records conditional services',async()=>{
  for(const services of [false,true]){const s=fixture({services});const result=await s.api.cartUi(s.page,s.cart);assert.equal(result.clauses,7);assert.equal(result.services.visible,services);assert.deepEqual(s.seen,['sku','heading','price-thumbnail','services','footer-scroll']);}
});
for(const missing of ['summary','total','information-icon','contentinfo','link'])test(`cart UI cannot pass with missing ${missing}`,async()=>{
  const s=fixture({missing});await assert.rejects(s.api.cartUi(s.page,s.cart));
});
test('broken product image and cross-store cart routes fail',async()=>{
  const s=fixture({loaded:false});await assert.rejects(s.api.cartUi(s.page,s.cart));
  const other=fixture();other.cart.cartUrl='https://stg2.shop.samsung.com/mx/cart';await assert.rejects(other.api.cartUi(other.page,other.cart));
});
for(const market of ['MX','PE','CO','CL']){
 test(market+' EPP reuses all seven Cart UI clauses with conditional services',async()=>{const f=fixture({market,store:'EPP',services:true});const proof=await f.api.cartUi(f.page,f.cart,{market,store:'EPP'});assert.equal(proof.clauses,7);assert.equal(proof.services.visible,true);});
 test(market+' EPP cannot pass without mandatory native information icons',async()=>{const f=fixture({market,store:'EPP',missing:'information-icon'});await assert.rejects(f.api.cartUi(f.page,f.cart,{market,store:'EPP'}));});
}

test('account menu includes all eight source options, including Services and Logout',()=>{
  const {api}=fixture();assert.equal(api.accountOptions.length,8);assert.ok(api.accountOptions.some(pattern=>pattern.test('Services')));assert.ok(api.accountOptions.some(pattern=>pattern.test('Logout')));
});
test('unregistered or reassigned SAM fails before touching a browser/cart',async()=>{
  const {api}=fixture();await assert.rejects(api.runDstStaticCase(null,null,{...catalog.cases[0],kind:'payment'}),/UNREGISTERED/);
});
test('EPP context requires real programme proof and blocks financial/admin writes without QST fixture fallback',()=>{
  const source=fs.readFileSync('flows/smb/dstEppContext.js','utf8');
  assert.match(source,/sessionStore\.loadEppSession/);assert.match(source,/identityProof: proof/);assert.match(source,/!proof\.accepted\(\)/);
  assert.match(source,/isFinancialSubmission/);assert.match(source,/backoffice\|cronjobs/);assert.match(source,/lease\.release\(\)/);
  assert.doesNotMatch(source,/eppTestFixtures|test\.skip|auth-refresh|auth-login|persistVerifiedEppSession/);
});
