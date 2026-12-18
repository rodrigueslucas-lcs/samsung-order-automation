const {expect}=require('@playwright/test');
const presentation=require('./cartPresentation');
const {clCareEvidence}=require('../cl/careFlows.cjs');
const {watchAddressReads}=require('../../utils/dstAddressContracts.cjs');

function serviceScope(config){
 const url=new URL(config.cartUrl),host={S1:'stg.shop.samsung.com',S2:'stg2.shop.samsung.com'}[config.environment];
 if(!['CO','CL'].includes(config.market)||!host||url.origin!=='https://'+host||url.pathname!=='/'+config.market.toLowerCase()+'/cart'||!config.sku||!config.scPlusPlanSku)throw Error('CART_SERVICE_APPROVED_SCOPE_REQUIRED');
 return {market:config.market,currency:config.market==='CO'?'COP':'CLP',api:'https://'+config.environment.toLowerCase()+'-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/'+config.market.toLowerCase()+'/users/current/'};
}
function requireServiceWrite(config,env=process.env){
 serviceScope(config);
 // Selecting and removing this cart-only service is the scenario itself.
 // Orders, payments and Rewards remain guarded by their existing contracts.
}
function servicePrice(text){
 const matches=[...String(text).matchAll(/\$\s*([\d.,]+)/g)];
 if(matches.length!==1||!/^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(matches[0][1]))throw Error('CART_SERVICE_PRICE_FORMAT_UNPROVEN');
 const price=Number(matches[0][1].replace(/[.,]/g,''));
 if(!Number.isSafeInteger(price)||price<=0)throw Error('CART_SERVICE_QUOTE_INVALID');return price;
}
// CO #24: Commerce proportionally reallocates the same order discount
// between the phone and Care+. Require both line totals to reconcile exactly.
function coDiscountReallocated(before, after, config, service, quote) {
 if(config.market!=='CO'||config.environment!=='S2'||before.entries.length!==1||after.entries.length!==2)return false;
 const original=before.entries[0], phone=after.entries.find(e=>!e.isServiceEntry&&e.product?.code===config.sku);
 if(!phone||!Number.isSafeInteger(quote)||quote<=0)return false;
 const cop=money=>money?.currencyIso==='COP'&&Number.isSafeInteger(money.value)&&money.value>=0;
 const promotion=cart=>cart.appliedOrderPromotions?.length===1&&cart.appliedOrderPromotions[0]?.promotion?.code;
 const code=promotion(before);
 if(typeof code!=='string'||!code||code!==promotion(after))return false;
 // The discount aggregate omits currencyIso on CO. All priced lines and
 // both cart totals carry it; reject an explicit contradictory currency.
 if(![before.totalDiscounts,after.totalDiscounts].every(d=>Number.isSafeInteger(d?.value)&&
    (d.currencyIso==null||d.currencyIso==='COP'))||before.totalDiscounts.value!==after.totalDiscounts.value)return false;
 for(const row of [original,phone,service]){
  if(!cop(row.totalBasePrice)||!cop(row.totalPrice)||!Number.isSafeInteger(row.discountValue)||row.discountValue<0||
     row.totalBasePrice.value-row.discountValue!==row.totalPrice.value)return false;
 }
 return original.totalBasePrice.value===phone.totalBasePrice.value&&service.totalBasePrice.value===quote&&
  service.discountValue>0&&original.discountValue===before.totalDiscounts.value&&
  phone.discountValue+service.discountValue===original.discountValue&&
  phone.totalPrice.value-original.totalPrice.value===service.discountValue&&
  before.totalPrice.value===original.totalPrice.value&&after.totalPrice.value===phone.totalPrice.value+service.totalPrice.value;
}
function serviceEvidence(before,after,config,quote){
 return verifyServiceTotals(before,after,config,quote,serviceScope(config));
}
function verifyServiceTotals(before,after,config,quote,scope){
 const source=before.entries?.filter(e=>!e.isServiceEntry&&e.product?.code===config.sku);
 if(source?.length!==1||source[0].quantity!==1||source[0].selectedAddedServices?.length||before.entries.some(e=>e.isServiceEntry))throw Error('CART_SERVICE_CLEAN_SOURCE_REQUIRED');
 const companions=cart=>cart.entries.filter(e=>!e.isServiceEntry&&e.product?.code!==config.sku).map(e=>({sku:e.product?.code,quantity:e.quantity,total:e.totalPrice,services:e.selectedAddedServices||[]}));
 if(JSON.stringify(companions(before))!==JSON.stringify(companions(after)))throw Error('CART_SERVICE_UNRELATED_PRODUCT_CHANGED');
 const proof=clCareEvidence(after,{sku:config.sku,planSku:config.scPlusPlanSku});
 const entry=after.entries.find(e=>e.isServiceEntry&&e.product?.code===config.scPlusPlanSku);
 if(entry.totalPrice.currencyIso!==scope.currency||before.totalPrice?.currencyIso!==scope.currency||after.totalPrice?.currencyIso!==scope.currency||
    !Number.isFinite(before.totalPrice.value)||!Number.isFinite(proof.total)||!Number.isFinite(quote)||Math.abs(proof.total-before.totalPrice.value-quote)>0.01||
    (proof.servicePrice!==quote&&!coDiscountReallocated(before,after,config,entry,quote)))throw Error('CART_SERVICE_PRICE_COMPOSITION_MISMATCH');
 return {...proof,market:scope.market,currency:scope.currency,quotedPrice:quote,allocatedDiscount:quote-proof.servicePrice};
}
async function readServiceCart(page,config){
 serviceScope(config);
 // Reuse the captured native GET through the established read-only API helper.
 // The browser may evict its response body while the cart rehydrates; replaying
 // this exact GET is safe, unlike repeating a service mutation.
 const reads=watchAddressReads(page,config,{market:config.market,store:'BASE_STORE'});
 try{await page.goto(config.cartUrl.href,{waitUntil:'domcontentloaded',timeout:60000});return await reads.read('cart');}
 finally{reads.stop();}
}
async function prepareCoCareSource(page,config,add,{read=readServiceCart}={}){
 serviceScope(config);
 const before=await read(page,config);
 if(!Array.isArray(before.entries))throw Error('CO_CARE_CART_ENTRIES_UNPROVEN');
 const sources=before.entries.filter(e=>!e.isServiceEntry&&e.product?.code===config.sku);
 if(sources.length>1)throw Error('CO_CARE_SOURCE_AMBIGUOUS');
 if(sources.length===1)return before;
 if(typeof add!=='function')throw Error('CO_CARE_SOURCE_ADD_REQUIRED');
 await add();
 const after=await read(page,config);
 if(after.entries?.filter(e=>!e.isServiceEntry&&e.product?.code===config.sku).length!==1)throw Error('CO_CARE_SOURCE_ADD_NOT_PERSISTED_NO_RETRY');
 return after;
}
function coCareRemoveControl(page){
 return page.getByRole('main').getByRole('button',{name:'Remove Servicios Especiales',exact:true});
}
async function confirmCoCareRemoval(page){
 const remove=coCareRemoveControl(page);await expect(remove).toHaveCount(1);await expect(remove).toBeVisible();await remove.click();
 const confirmation=page.getByRole('dialog');
 await expect(confirmation.getByText(/Seguro que quieres eliminar este produ(?:c)?to del carrito/i)).toBeVisible();
 await confirmation.getByRole('button',{name:/^S[ií], eliminar$/i}).click();
 await expect(confirmation).toBeHidden();
}
async function openCoCareQuote(page,config){
 const scope=serviceScope(config);
 return openScopedCoQuote(page,config,new URL(scope.api).origin+'/tokocommercewebservices/v2/co/servicesv2/externalService/'+config.sku);
}
function coProgrammeCare(config,info,env=process.env){
 const contract=require('../../utils/coDstEppCart.cjs');
 const scoped=contract.assertScope(config,info,'SAM-24938',env);
 const api='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co_epp_agre/';
 return {
  open:page=>openScopedCoQuote(page,scoped,api+'servicesv2/externalService/'+scoped.sku),
  verify:(before,after,quote)=>verifyServiceTotals(before,after,scoped,quote,{market:'CO',currency:'COP'}),
 };
}
async function openScopedCoQuote(page,config,endpoint){
 const item=await presentation.findCartItemBySku(page,config.sku);
 const add=item.getByRole('button',{name:/Servicios Especiales/});await expect(add).toHaveCount(1);
 // The native dialog initially renders only its loading state. Wait for the
 // actual CO quote GET observed in the trace, not an arbitrary delay/reload.
 const quoteRead=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).origin+new URL(r.url()).pathname===endpoint,{timeout:60000});quoteRead.catch(()=>{});
 await add.click();const response=await quoteRead;
 if(!response.ok()||await response.finished())throw Error('CO_CARE_NATIVE_QUOTE_READ_FAILED');
 const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:'Servicios Adicionales',exact:true})).toBeVisible();
 const plan=dialog.locator('mat-radio-button').filter({hasText:config.scPlusPlanSku});await expect(plan).toHaveCount(1);await plan.click();await expect(plan.locator('input[type="radio"]')).toBeChecked();
 const quote=servicePrice(await plan.innerText());const confirm=dialog.getByRole('button',{name:'Confirmar',exact:true});
 const terms=dialog.getByRole('checkbox',{name:/t[eé]rminos|condiciones|he le[ií]do|acepto/i});
 await expect(terms).toHaveCount(1);await expect(terms).not.toBeChecked();await expect(confirm).toBeDisabled();
 await terms.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();await expect(terms).toBeChecked();await expect(confirm).toBeEnabled();
 return {quote,confirm,dialog};
}
async function runCoCareJourney(page,config,{read=readServiceCart,open=openCoCareQuote,env=process.env}={}){
 requireServiceWrite(config,env);if(config.market!=='CO')throw Error('CO_CARE_ADAPTER_SCOPE_REQUIRED');
 const scope=serviceScope(config),before=await read(page,config);
 // Reconcile before an Add. Existing/ambiguous services are never removed or retried.
 const sources=before.entries?.filter(e=>e.product?.code===config.sku&&!e.isServiceEntry);
 if(sources?.length!==1||sources[0].quantity!==1||sources[0].selectedAddedServices?.length||before.entries.some(e=>e.isServiceEntry))throw Error('CART_SERVICE_CLEAN_SOURCE_REQUIRED');
 const {quote,confirm,dialog}=await open(page,config);
 const pending=page.waitForResponse(r=>{const u=new URL(r.url());return r.request().method()==='POST'&&u.origin===new URL(scope.api).origin&&new RegExp('^/tokocommercewebservices/v2/co/users/current/carts/[^/]+/entries/\\d+/services$').test(u.pathname)},{timeout:60000});pending.catch(()=>{});
 await confirm.click();const acknowledged=await pending;if(!acknowledged.ok()||await acknowledged.finished())throw Error('CART_SERVICE_ADD_UNCONFIRMED_NO_RETRY');await expect(dialog).toBeHidden();
 const persisted=await read(page,config),proof=serviceEvidence(before,persisted,config,quote);
 const remove=coCareRemoveControl(page);await expect(remove).toHaveCount(1);await expect(remove).toBeVisible();
 // A separate reload proves persistence beyond optimistic service UI.
 serviceEvidence(before,await read(page,config),config,quote);await expect(remove).toBeVisible();
 const deletion=page.waitForResponse(r=>{const u=new URL(r.url());return r.request().method()==='DELETE'&&u.origin===new URL(scope.api).origin&&/^\/tokocommercewebservices\/v2\/co\/users\/current\/carts\/[^/]+\/entries\/\d+\/services(?:\/|$)/.test(u.pathname)},{timeout:60000});deletion.catch(()=>{});
 await confirmCoCareRemoval(page);const deleted=await deletion;if(!deleted.ok()||await deleted.finished())throw Error('CART_SERVICE_REMOVE_UNCONFIRMED_NO_RETRY');
 const after=await read(page,config),source=after.entries?.find(e=>e.product?.code===config.sku&&!e.isServiceEntry);
 const products=cart=>cart.entries.filter(e=>!e.isServiceEntry).map(e=>({sku:e.product?.code,quantity:e.quantity,total:e.totalPrice}));
 if(!source||source.quantity!==1||source.selectedAddedServices?.length||after.entries.some(e=>e.isServiceEntry)||after.totalPrice?.currencyIso!==scope.currency||after.totalPrice.value!==before.totalPrice.value||JSON.stringify(products(after))!==JSON.stringify(products(before)))throw Error('CART_SERVICE_REMOVAL_NOT_PERSISTED');
 await expect(remove).toHaveCount(0);return {...proof,persisted:true,removed:true,restoredCartTotal:after.totalPrice.value};
}
module.exports={serviceScope,requireServiceWrite,servicePrice,serviceEvidence,readServiceCart,prepareCoCareSource,coCareRemoveControl,confirmCoCareRemoval,openCoCareQuote,runCoCareJourney,coProgrammeCare};
