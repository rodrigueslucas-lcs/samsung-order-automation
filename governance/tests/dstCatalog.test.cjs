const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function setup({store='EPP',sameVariant=false}={}) {
  const rootUrl=new URL(store==='EPP'?'https://stg2.shop.samsung.com/pe/multistore/synthetic/synthetic/':'https://stg2.shop.samsung.com/pe/');
  const config={rootUrl,baseUrl:rootUrl,plpUrl:new URL('catalog',rootUrl),pdpUrl:new URL('p/INITIAL',rootUrl),cartUrl:new URL('cart',rootUrl),sku:'INITIAL'};
  const calls=[];let current=rootUrl.href;
  const page={url:()=>current,async goto(value){current=value;calls.push('plp');}};
  const business={assertStoreRoute(value,cfg,route){const url=new URL(value);assert.ok(url.href.startsWith(cfg.rootUrl.href));if(route)assert.match(url.pathname.slice(cfg.rootUrl.pathname.length),route);return url;},async proveFilterEffect(){calls.push('filter-proof');},async chooseConfiguredPdpFromPlp(){current=config.pdpUrl.href;calls.push('configured-plp-link');},async provePdpVariantSelection(){current=new URL('p/'+(sameVariant?'INITIAL':'SELECTED'),rootUrl).href;calls.push('variant-proof');return{beforeSku:'INITIAL',sku:sameVariant?'INITIAL':'SELECTED'};},getEppCartTextPatterns:()=>({})};
  class ProductPage {constructor(p,options){assert.equal(options.sku,'SELECTED');assert.equal(options.reuseLoadedPdp,true);}async addConfiguredPdpToCart(options){assert.equal(options.waitForCartMutation,true);current=config.cartUrl.href;calls.push('native-add');}}
  class CartPage {constructor(p,options){this.sku=options.sku;}async validateProductInCart(){calls.push('selected-sku-proof');}}
  const addConfiguredEppProduct=async(p,cfg)=>{assert.equal(cfg.sku,'SELECTED');assert.equal(cfg.pdpUrl.pathname.split('/').at(-1),'SELECTED');current=cfg.cartUrl.href;calls.push('native-add');return new CartPage(p,{sku:cfg.sku});};
  const source=fs.readFileSync('flows/smb/dstCatalog.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
  const api=vm.runInNewContext(source+'\n({catalogConfiguration,runCatalogCase,addChangedVariant});',{business,ProductPage,CartPage,addConfiguredEppProduct,URL,process:{env:{DST_PE_PLP_URL:config.plpUrl.href}},expect:value=>({toBe:expected=>assert.equal(value,expected)})});
  return{api,page,config,calls,entry:{market:'PE',store,kind:'pdp-add'}};
}
for(const store of ['EPP','BASE_STORE'])test(`${store}: PLP, real changed variant and selected cart SKU remain causal`,async()=>{
  const s=setup({store});await s.api.runCatalogCase(s.page,s.config,s.entry);assert.deepEqual(s.calls,['plp','configured-plp-link','variant-proof','native-add','selected-sku-proof']);
});
test('unchanged variant cannot reach Add to Cart',async()=>{const s=setup({sameVariant:true});await assert.rejects(s.api.runCatalogCase(s.page,s.config,s.entry),/VARIANT_NOT_PROVEN/);assert.ok(!s.calls.includes('native-add'));});
test('facet path invokes actual filtering proof and never adds products',async()=>{const s=setup();await s.api.runCatalogCase(s.page,s.config,{...s.entry,kind:'facets'});assert.deepEqual(s.calls,['plp','filter-proof']);});
test('missing PLP, other programmes, production and missing product data fail closed',()=>{
  const s=setup();assert.throws(()=>s.api.catalogConfiguration({...s.config,plpUrl:null},s.entry),/DATA_REQUIRED/);
  for(const value of ['https://www.samsung.com/pe/catalog','https://stg2.shop.samsung.com/pe/multistore/other/other/catalog'])assert.throws(()=>s.api.catalogConfiguration({...s.config,plpUrl:new URL(value)},s.entry),/SCOPE_MISMATCH/);
  assert.throws(()=>s.api.catalogConfiguration({...s.config,sku:null},s.entry),/PRODUCT_REQUIRED/);
});

test('rejecting the changed variant price or colour prevents a cart mutation', async () => {
  const s=setup({store:'BASE_STORE'});
  await assert.rejects(s.api.addChangedVariant(s.page,s.config,s.entry,true,async selected=>{
    assert.equal(selected.sku,'SELECTED');
    throw Error('Missing PDP evidence');
  }),/Missing PDP evidence/);
  assert.deepEqual(s.calls,['variant-proof']);
});
