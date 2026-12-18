const {expect}=require('@playwright/test');
const cartServices=require('../smb/cartServices.cjs');

const APPROVED_SKU='SM-S918BZKILTL';
const APPROVED_MODEL='Galaxy Book 3 Ultra 16"';
function assertRecycleScope(config){
 const url=new URL(config.cartUrl);
 if(config.market!=='CL'||config.environment!=='S2'||url.origin!=='https://stg2.shop.samsung.com'||url.pathname!=='/cl/cart'||config.sku!==APPROVED_SKU)throw Error('CL_RECYCLE_APPROVED_S2_FIXTURE_REQUIRED');
}
function filterResponse(response,step,site='cl'){
 const url=new URL(response.url());
 return response.request().method()==='GET'&&url.origin==='https://s2-smb-api-cdn.ecom-stg.samsung.com'&&url.pathname==='/tokocommercewebservices/v2/'+site+'/tradeIn/services/filterDevices'&&url.searchParams.get('mainProductCode')===APPROVED_SKU&&url.searchParams.get('provider')==='PRODUCT-CL'&&url.searchParams.has(step);
}
async function chooseFiltered(page,dialog,text,step,site){
 const next=page.waitForResponse(r=>filterResponse(r,step,site),{timeout:30000});next.catch(()=>{});
 const option=dialog.getByText(text,{exact:true}).filter({visible:true});
 await expect(option).toHaveCount(1);await option.click();
 const response=await next;
 if(!response.ok()||await response.finished())throw Error('CL_RECYCLE_NATIVE_FILTER_FAILED');
}
async function prepareClRecycleConfirmation(page,config,{read=cartServices.readServiceCart}={}){
 assertRecycleScope(config);
 return prepareWizard(page,await read(page,config),'cl');
}
async function prepareWizard(page,before,site){
 const source=before.entries?.filter(e=>!e.isServiceEntry&&e.product?.code===APPROVED_SKU);
 if(source?.length!==1||source[0].quantity!==1)throw Error('CL_RECYCLE_SINGLE_APPROVED_PRODUCT_REQUIRED');
 if(source[0].selectedAddedServices?.length||before.entries.some(e=>e.isServiceEntry))throw Error('CL_RECYCLE_EXISTING_SERVICE_REQUIRES_RECONCILIATION');
 const add=page.getByRole('main').locator('button[data-an-la="add service:trade-in"]');
 await expect(add).toHaveCount(1);await expect(add).toBeVisible();await add.click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByRole('heading',{name:'¿Cómo funciona Recicla y Ahorra?',exact:true})).toBeVisible({timeout:30000});
 await dialog.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(dialog.getByRole('heading',{name:'Evalúa tu dispositivo',exact:true})).toBeVisible({timeout:30000});
 await dialog.getByRole('button',{name:/^SI$/i,exact:true}).click();
 await dialog.getByRole('button',{name:'Continuar',exact:true}).click();
 const notebook=dialog.locator('mat-radio-button[data-an-la="trade-in:select device:NOTEBOOK"] input[type="radio"]');
 await expect(notebook).toHaveCount(1);
 if(!await notebook.isChecked())await notebook.locator('xpath=ancestor::mat-radio-button[1]').click();
 await expect(notebook).toBeChecked();
 await expect(dialog.getByText('Samsung',{exact:true}).filter({visible:true})).toBeVisible({timeout:30000});
 await chooseFiltered(page,dialog,'Samsung','brand',site);
 await expect(dialog.getByText(APPROVED_MODEL,{exact:true}).filter({visible:true})).toBeVisible({timeout:30000});
 await chooseFiltered(page,dialog,APPROVED_MODEL,'model',site);
 const capacity=dialog.getByText('Otro GB',{exact:true}).filter({visible:true});
 await expect(capacity).toBeVisible({timeout:30000});await capacity.click();
 const proceed=dialog.getByRole('button',{name:'Continuar',exact:true});await expect(proceed).toBeEnabled();
 // CL #25 exposed the serial form before the first valuation finished. Adding
 // at that point started a second assessment while the first was still pending.
 const [valuation]=await Promise.all([
  page.waitForResponse(r=>r.request().method()==='POST'&&
    r.url().split('?')[0]==='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/'+site+'/users/current/carts/current/assessment/TRADE_IN/json',
    {timeout:30000}),
  proceed.click()
 ]);
 if(!valuation.ok()||await valuation.finished())throw Error('CL_RECYCLE_ASSESSMENT_FAILED');
 const assessment=await valuation.json();
 if(!assessment?.product?.code||!assessment?.result?.code||assessment.result.errorMessages?.length)throw Error('CL_RECYCLE_ASSESSMENT_UNPROVEN');
 await expect(dialog.getByRole('heading',{name:'¡Casi listo! Confirma Recicla y Ahorra',exact:true})).toBeVisible({timeout:30000});
 await expect(dialog.getByText('Samsung | Galaxy Book 3 Ultra 16" | Otro GB',{exact:true})).toBeVisible();
 const serial=dialog.getByPlaceholder('Número de Serie',{exact:true});
 await expect(serial).toBeVisible();await expect(serial).toHaveAttribute('minlength','8');await expect(serial).toHaveAttribute('maxlength','15');await expect(serial).toHaveAttribute('required','');
 const terms=dialog.getByRole('checkbox');await expect(terms).toHaveCount(1);await expect(terms).not.toBeChecked();
 await expect(dialog.getByText(/pagarás el precio total de tu nuevo producto/)).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Agregar',exact:true})).toBeDisabled();
 return {sku:APPROVED_SKU,category:'NOTEBOOK',brand:'Samsung',model:APPROVED_MODEL,capacity:'Otro GB',serialRequired:true,serviceApplied:false};
}
function recycleEvidence(before,after){
 const source=after.entries?.filter(e=>!e.isServiceEntry&&e.product?.code===APPROVED_SKU);
 const previous=before.entries?.filter(e=>!e.isServiceEntry&&e.product?.code===APPROVED_SKU);
 if(previous?.length!==1||previous[0].quantity!==1||previous[0].selectedAddedServices?.length||source?.length!==1||source[0].quantity!==1)throw Error('CL_RECYCLE_SOURCE_IDENTITY_UNPROVEN');
 const services=source[0].selectedAddedServices||[];
 const external=(after.externalServiceEntries||[]).filter(s=>s.serviceType==='TRADE_IN'&&s.provider==='PRODUCT-CL');
 if(services.length!==1||services[0].serviceType!=='TRADE_IN'||services[0].serviceProduct?.code!=='T-DEFAULT-TRADEIN'||services[0].quantity!==1||external.length!==1||external[0].quantity!==1||external[0].serviceProduct?.code!=='T-DEFAULT-TRADEIN'||external[0].orderEntry?.entryNumber!==source[0].entryNumber||external[0].orderEntry?.product?.code!==APPROVED_SKU||after.hasTradeIn!==true)throw Error('CL_RECYCLE_LINKED_SERVICE_UNPROVEN');
 const companions=cart=>cart.entries.filter(e=>!e.isServiceEntry&&e.product?.code!==APPROVED_SKU).map(e=>({sku:e.product?.code,quantity:e.quantity,total:e.totalPrice,services:e.selectedAddedServices||[]}));
 if(JSON.stringify(companions(before))!==JSON.stringify(companions(after)))throw Error('CL_RECYCLE_COMPANION_CHANGED');
 const discount=external[0].discountAmount;
 if(discount?.currencyIso!=='CLP'||!Number.isFinite(discount.value)||discount.value<0||before.totalPrice?.currencyIso!=='CLP'||after.totalPrice?.currencyIso!=='CLP'||!Number.isFinite(before.totalPrice.value)||!Number.isFinite(after.totalPrice.value)||Math.abs(before.totalPrice.value-discount.value-after.totalPrice.value)>0.01)throw Error('CL_RECYCLE_PRICE_COMPOSITION_UNPROVEN');
 return {sku:APPROVED_SKU,serviceType:'TRADE_IN',quantity:1,discount:discount.value,total:after.totalPrice.value,currency:'CLP'};
}
async function removeClRecycle(page){
 const remove=page.getByRole('main').getByRole('button',{name:'Eliminar Recicla y Ahorra',exact:true});
 await expect(remove).toHaveCount(1);await expect(remove).toBeVisible();await remove.click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toContainText(/Estas a punto eliminar\s+Recicla y Ahorra\s+el servicio adicional/);
 const pending=page.waitForResponse(r=>r.request().method()==='DELETE'&&new URL(r.url()).origin==='https://s2-smb-api-cdn.ecom-stg.samsung.com'&&/^\/tokocommercewebservices\/v2\/cl\/users\/current\/carts\/[^/]+\/entries\/\d+\/services$/.test(new URL(r.url()).pathname),{timeout:30000});pending.catch(()=>{});await dialog.getByRole('button',{name:'Si',exact:true}).click();const ack=await pending;if(!ack.ok()||await ack.finished())throw Error('CL_RECYCLE_REMOVAL_UNCONFIRMED_NO_RETRY');await expect(dialog).toBeHidden();
}
async function applyAndVerify(page,config,site,before,serial,read){
 const dialog=page.getByRole('dialog');
 await dialog.getByPlaceholder('Número de Serie',{exact:true}).fill(serial);
 await dialog.getByRole('checkbox').check();await expect(dialog.getByRole('checkbox')).toBeChecked();
 const add=dialog.getByRole('button',{name:'Agregar',exact:true});await expect(add).toBeEnabled();
 const [ack]=await Promise.all([
  page.waitForResponse(r=>{
   const url=new URL(r.url());
   const path=/^\/tokocommercewebservices\/v2\/([^/]+)\/users\/current\/carts\/([^/]+)\/entries\/(\d+)\/services$/.exec(url.pathname);
   return r.request().method()==='POST'&&url.origin==='https://s2-smb-api-cdn.ecom-stg.samsung.com'&&
     path?.[1]===site&&(site==='cl'||(['current',before.code].includes(path[2])&&Number(path[3])===before.entries[0].entryNumber));
  },{timeout:30000}),
  add.click()
 ]);
 if(!ack.ok()||await ack.finished())throw Error('CL_RECYCLE_APPLICATION_UNCONFIRMED_NO_RETRY');
 await expect(dialog).toBeHidden({timeout:30000});
 // Never repeat Add after an ambiguous response. A fresh native cart read
 // must prove the new exact linked service, and a separate reload persistence.
 const proof=recycleEvidence(before,await read(page,config));
 const service=page.getByRole('main').locator('.service-item__trade-in');
 await expect(service).toHaveCount(1);
 await expect(service).toBeVisible();
 await expect(service).toContainText('Otro GB');
 await expect(service).toContainText(APPROVED_MODEL).catch(async error=>{
  if(error.matcherResult?.name!=='toContainText'||!await service.isVisible()||
     !(await service.innerText()).includes('Otro GB')||(await service.innerText()).includes(APPROVED_MODEL))throw error;
  throw Error('CL_RECYCLE_CART_MODEL_MISSING_AFTER_APPLICATION',{cause:error});
 });
 const remove=page.getByRole('main').getByRole('button',{name:'Eliminar Recicla y Ahorra',exact:true});
 await expect(remove).toBeVisible();
 recycleEvidence(before,await read(page,config));await expect(remove).toBeVisible();
 return proof;
}
async function applyAlianzasTradeIn(page,config,before,readCart){
 const cart='https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/cart';
 if(config.market!=='CL'||config.environment!=='S2'||config.program!=='alianzas'||config.authSlot!=='primary'||
    config.cartUrl.href!==cart||page.url()!==cart||config.sku!==APPROVED_SKU)throw Error('CL_RECYCLE_ALIANZAS_SCOPE_REQUIRED');
 if(!before.code||before.entries?.length!==1||!Number.isInteger(before.entries[0].entryNumber)||
    before.hasTradeIn||before.externalServiceEntries?.length)throw Error('CL_RECYCLE_ALIANZAS_CLEAN_CART_REQUIRED');
 const read=async()=>{
  const model=await readCart();
  if(model.code!==before.code||page.url()!==cart)throw Error('CL_RECYCLE_ALIANZAS_CART_CHANGED');
  return model;
 };
 const preparation=await prepareWizard(page,before,'alianzas');
 const proof=await applyAndVerify(page,config,'alianzas',before,'QATESTCL0001',read);
 // Zephyr requires the removal control, not an actual deletion on the programme.
 return {...preparation,...proof,serviceApplied:true,persisted:true,deleteControlProven:true,
   serialStrategy:'SYNTHETIC_QA_FORMAT',physicalDeviceEligibilityProven:false};
}
async function runClRecycleJourney(page,config,{serial='QATESTCL0001',read=cartServices.readServiceCart,prepare=prepareClRecycleConfirmation}={}){
 assertRecycleScope(config);
 // Operator authorised a format-valid synthetic QA serial. This is not proof
 // of physical device eligibility or a guaranteed reimbursement.
 if(typeof serial!=='string'||!/^[A-Za-z0-9]{8,15}$/.test(serial))throw Error('CL_RECYCLE_TEST_SERIAL_FORMAT_INVALID');
 const before=await read(page,config);
 const preparation=await prepare(page,config,{read});
 const proof=await applyAndVerify(page,config,'cl',before,serial,read);
 await removeClRecycle(page);
 const after=await read(page,config);
 const products=cart=>cart.entries.filter(e=>!e.isServiceEntry).map(e=>({sku:e.product?.code,quantity:e.quantity,total:e.totalPrice,services:e.selectedAddedServices||[]}));
 if(after.hasTradeIn!==false||after.externalServiceEntries?.some(s=>s.serviceType==='TRADE_IN')||JSON.stringify(products(before))!==JSON.stringify(products(after))||after.totalPrice?.currencyIso!=='CLP'||after.totalPrice.value!==before.totalPrice.value)throw Error('CL_RECYCLE_REMOVAL_NOT_PERSISTED');
 await expect(page.getByRole('main').getByRole('button',{name:'Eliminar Recicla y Ahorra',exact:true})).toHaveCount(0);
 return {...preparation,...proof,serviceApplied:true,persisted:true,deleteControlProven:true,removed:true,restoredCartTotal:after.totalPrice.value,serialStrategy:'SYNTHETIC_QA_FORMAT',physicalDeviceEligibilityProven:false};
}
module.exports={APPROVED_SKU,APPROVED_MODEL,assertRecycleScope,filterResponse,prepareClRecycleConfirmation,recycleEvidence,removeClRecycle,runClRecycleJourney,applyAlianzasTradeIn};
