import {test,expect} from '@playwright/test';
import {reachMxGuestDelivery} from '../../tests/markets/mx/dst/base-store/mxFlows';

export async function reachMxGuestStandardPayment(page,config,email,options={}) {
  const {checkout}=await reachMxGuestDelivery(page,config,email);
  const address=await checkout.fillDelivery({postalCode:'01000',street:'Avenida Revolucion',exteriorNumber:'1000'});
  await selectMxStandardDeliveryAndContinue(page,checkout,options);
  return {checkout,address};
}

export async function selectMxStandardDeliveryAndContinue(page,checkout,{delivery='STANDARD',acceptProductConditions=false}={}) {
  const scope=new URL(page.url());
  if(scope.origin!=='https://stg2.shop.samsung.com'||scope.pathname!=='/mx/checkout/one'||scope.searchParams.get('step')!=='CHECKOUT_STEP_DELIVERY')throw Error('MX_STANDARD_S2_DELIVERY_REQUIRED');
  // A phone can offer Scheduled delivery without the appliance-only One Stop
  // Service. Use the observed Standard option; never fabricate a service/slot.
  const names={STANDARD:/Entrega Estándar/,NEXT_DAY:/Entrega Día Siguiente/};
  if(delivery==='STANDARD_OR_NEXT_DAY'){
    const offered=page.locator('label.delivery-mode-tab-label')
      .filter({hasText:/Entrega (?:Estándar|Día Siguiente)/}).filter({visible:true});
    await expect(offered.first()).toBeVisible({timeout:30000});
    delivery=await offered.filter({hasText:names.STANDARD}).count() ? 'STANDARD' : 'NEXT_DAY';
    console.log('[mx-delivery] Selected available home delivery: '+delivery);
  }
  if(!names[delivery])throw Error('MX_DELIVERY_MODE_NOT_APPROVED');
  const labels=page.locator('label.delivery-mode-tab-label').filter({hasText:names[delivery]}).filter({visible:true});
  await expect(labels.first()).toBeVisible();
  const groups=new Set(),choices=[];
  for(const label of await labels.all()) {
    const radio=label.locator('input[type="radio"]');
    await expect(radio).toHaveCount(1);
    const group=await radio.getAttribute('name');
    if(!group||groups.has(group))throw Error('MX_STANDARD_DELIVERY_GROUP_AMBIGUOUS');
    groups.add(group);choices.push({label,radio});
  }
  // Native promotional gifts can form a second delivery group. Each distinct
  // group must have its own selected/acknowledged Standard option.
  for(const {label,radio} of choices) {
   if(!await radio.isChecked()) {
    const updated=page.waitForResponse(response=>{
      const url=new URL(response.url());
      return response.request().method()==='POST'&&url.origin==='https://s2-smb-api-cdn.ecom-stg.samsung.com'&&
        url.pathname==='/tokocommercewebservices/v2/mx/users/current/carts/current/deliverymodes/update';
    });
    await label.click();
    expect((await updated).ok()).toBe(true);
   }
   await expect(radio).toBeChecked();
  }
  const conditions=page.getByRole('checkbox',{name:/^Reconozco y acepto que el producto puede incluir detalles estéticos/i}).filter({visible:true});
  const conditionCount=await conditions.count();
  if(conditionCount){
    if(!acceptProductConditions)throw Error('MX_PRODUCT_CONDITION_ACCEPTANCE_REQUIRED');
    if(conditionCount!==choices.length)throw Error('MX_PRODUCT_CONDITION_GROUP_AMBIGUOUS');
    for(const condition of await conditions.all()){
      if(!await condition.isChecked())await condition.check();
      await expect(condition).toBeChecked();
    }
  }
  await checkout.selectNoInvoice();
  await Promise.all([
    page.waitForURL(/CHECKOUT_STEP_PAYMENT/,{waitUntil:'domcontentloaded',timeout:60000}),
    page.getByRole('button',{name:'Continuar',exact:true}).click(),
  ]);
}
