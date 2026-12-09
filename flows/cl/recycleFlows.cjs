const {expect}=require('@playwright/test');
const cartServices=require('../smb/cartServices.cjs');

const APPROVED_SKU='SM-S918BZKILTL';
const APPROVED_MODEL='Galaxy Book 3 Ultra 16"';
function assertRecycleScope(config){
 const url=new URL(config.cartUrl);
 if(config.market!=='CL'||config.environment!=='S2'||url.origin!=='https://stg2.shop.samsung.com'||url.pathname!=='/cl/cart'||config.sku!==APPROVED_SKU)throw Error('CL_RECYCLE_APPROVED_S2_FIXTURE_REQUIRED');
}
function filterResponse(response,step){
 const url=new URL(response.url());
 return response.request().method()==='GET'&&url.origin==='https://s2-smb-api-cdn.ecom-stg.samsung.com'&&url.pathname==='/tokocommercewebservices/v2/cl/tradeIn/services/filterDevices'&&url.searchParams.get('mainProductCode')===APPROVED_SKU&&url.searchParams.get('provider')==='PRODUCT-CL'&&url.searchParams.has(step);
}
async function chooseFiltered(page,dialog,text,step){
 const next=page.waitForResponse(r=>filterResponse(r,step),{timeout:30000});next.catch(()=>{});
 const option=dialog.getByText(text,{exact:true}).filter({visible:true});
 await expect(option).toHaveCount(1);await option.click();
 const response=await next;
 if(!response.ok()||await response.finished())throw Error('CL_RECYCLE_NATIVE_FILTER_FAILED');
}
async function prepareClRecycleConfirmation(page,config,{read=cartServices.readServiceCart}={}){
 assertRecycleScope(config);
 const before=await read(page,config);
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
 await chooseFiltered(page,dialog,'Samsung','brand');
 await expect(dialog.getByText(APPROVED_MODEL,{exact:true}).filter({visible:true})).toBeVisible({timeout:30000});
 await chooseFiltered(page,dialog,APPROVED_MODEL,'model');
 const capacity=dialog.getByText('Otro GB',{exact:true}).filter({visible:true});
 await expect(capacity).toBeVisible({timeout:30000});await capacity.click();
 const proceed=dialog.getByRole('button',{name:'Continuar',exact:true});await expect(proceed).toBeEnabled();await proceed.click();
 await expect(dialog.getByRole('heading',{name:'¡Casi listo! Confirma Recicla y Ahorra',exact:true})).toBeVisible({timeout:30000});
 await expect(dialog.getByText('Samsung | Galaxy Book 3 Ultra 16" | Otro GB',{exact:true})).toBeVisible();
 const serial=dialog.getByPlaceholder('Número de Serie',{exact:true});
 await expect(serial).toBeVisible();await expect(serial).toHaveAttribute('minlength','8');await expect(serial).toHaveAttribute('maxlength','15');await expect(serial).toHaveAttribute('required','');
 const terms=dialog.getByRole('checkbox');await expect(terms).toHaveCount(1);await expect(terms).not.toBeChecked();
 await expect(dialog.getByText(/pagarás el precio total de tu nuevo producto/)).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Agregar',exact:true})).toBeDisabled();
 return {sku:APPROVED_SKU,category:'NOTEBOOK',brand:'Samsung',model:APPROVED_MODEL,capacity:'Otro GB',serialRequired:true,serviceApplied:false};
}
module.exports={APPROVED_SKU,APPROVED_MODEL,assertRecycleScope,filterResponse,prepareClRecycleConfirmation};
