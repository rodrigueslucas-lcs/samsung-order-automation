import {test,expect} from '@playwright/test';
import {reachMxGuestDelivery} from '../../tests/markets/mx/dst/base-store/mxFlows';

export async function reachMxGuestStandardPayment(page,config,email,options={}) {
  const {checkout}=await reachMxGuestDelivery(page,config,email);
  const entered={postalCode:'01000',street:'Avenida Revolucion',exteriorNumber:'1000'};
  const address=await checkout.fillDelivery(entered);
  await selectMxStandardDeliveryAndContinue(page,checkout,options);
  return {checkout,address,entered};
}

export async function selectMxStandardDeliveryAndContinue(page,checkout,{delivery='STANDARD',acceptProductConditions=false,verifyDelivery,waitForGroupDefaults=false}={}) {
  const scope=new URL(page.url());
  if(scope.origin!=='https://stg2.shop.samsung.com'||scope.pathname!=='/mx/checkout/one'||scope.searchParams.get('step')!=='CHECKOUT_STEP_DELIVERY')throw Error('MX_STANDARD_S2_DELIVERY_REQUIRED');
  // A phone can offer Scheduled delivery without the appliance-only One Stop
  // Service. Use the observed Standard option; never fabricate a service/slot.
  const names={STANDARD:/Entrega Estándar/,NEXT_DAY:/Entrega Día Siguiente/};
  if(delivery==='STANDARD_OR_NEXT_DAY'){
    const offered=page.locator('label.delivery-mode-tab-label')
      .filter({hasText:/Entrega (?:Estándar|Día Siguiente)/}).filter({visible:true});
    await expect(offered.first()).toBeVisible({timeout:30000});
    if(waitForGroupDefaults){
      // The second deliverymodes GET can replace an optimistic click. Read
      // the final radio groups before selecting a mode or retaining a default.
      const modes=page.locator('label.delivery-mode-tab-label:visible input[type="radio"]');
      await expect.poll(()=>modes.evaluateAll(nodes=>{
        const groups=new Set(nodes.map(n=>n.name));
        return groups.size>0 && [...groups].every(group=>group &&
          nodes.filter(n=>n.name===group && n.checked).length===1);
      }),{timeout:30000,message:'MX checkout must load every delivery default'}).toBe(true);
      const selectedNext=await modes.evaluateAll(nodes=>{
        const selected=nodes.filter(n=>n.checked);
        return selected.length>0 && selected.every(n=>/Entrega Día Siguiente/.test(n.closest('label')?.textContent));
      });
      if(selectedNext)delivery='NEXT_DAY';
    }
    if(delivery==='STANDARD_OR_NEXT_DAY')delivery=await offered.filter({hasText:names.STANDARD}).count() ? 'STANDARD' : 'NEXT_DAY';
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
    groups.add(group);choices.push({label,radio,group});
  }
  // The S2 phone + gift cart renders enabled labels before its initial
  // selections. Reading "unchecked" during that frame can cause a click on
  // a choice that is already active by the time the click lands (no POST).
  if(waitForGroupDefaults) {
    const modes=page.locator('label.delivery-mode-tab-label:visible input[type="radio"]');
    await expect.poll(async()=>{
      const defaults=await modes.evaluateAll(nodes=>nodes.filter(n=>n.checked).map(n=>n.name));
      return defaults.sort();
    },{timeout:30000,message:'Each MX home delivery group must finish loading its own default'}).toEqual([...groups].sort());
  }
  // Native promotional gifts can form a second delivery group. Each distinct
  // group must have its own selected/acknowledged Standard option.
  for(const {label,radio,group} of choices) {
   // The preceding update can temporarily block every other group's label.
   // Wait for it to become interactive before deciding whether a click is due.
   await expect(label).not.toHaveCSS('pointer-events','none');
   await expect(radio).toHaveAttribute('name',group);
   if(!await radio.isChecked()) {
    const [updated]=await Promise.all([page.waitForResponse(response=>{
      const url=new URL(response.url());
      return response.request().method()==='POST'&&url.origin==='https://s2-smb-api-cdn.ecom-stg.samsung.com'&&
        url.pathname==='/tokocommercewebservices/v2/mx/users/current/carts/current/deliverymodes/update';
    }),label.click()]);
    expect(updated.ok()).toBe(true);
    expect(await updated.finished()).toBeNull();
    await expect(label).not.toHaveCSS('pointer-events','none');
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
  if(waitForGroupDefaults) {
    for(const {radio,group} of choices){
      await expect(radio).toHaveAttribute('name',group);
      await expect(radio).toBeChecked();
    }
  }
  await checkout.selectNoInvoice();
  await verifyDelivery?.({delivery,choices,conditions});
  await Promise.all([
    page.waitForURL(/CHECKOUT_STEP_PAYMENT/,{waitUntil:'domcontentloaded',timeout:60000}),
    page.getByRole('button',{name:'Continuar',exact:true}).click(),
  ]);
}
