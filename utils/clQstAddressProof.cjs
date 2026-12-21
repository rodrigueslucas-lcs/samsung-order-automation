const {expect}=require('@playwright/test');
const contracts=require('./dstAddressContracts.cjs');

// CL #26 showed a second cart campaign over the shipping Save checkbox
// after Cart had already dismissed the first one. Only close the reminder.
async function watchClDeliveryReminder(page) {
  const target = new URL(page.url());
  if (target.origin !== 'https://stg2.shop.samsung.com' || target.pathname !== '/cl/checkout/one') return;
  const close = page.locator('[class*="ins-custom-cart-reminder-container"]')
    .filter({hasText:/tienes productos en tu carrito/i})
    .locator('[class*="ins-close-button-"]').filter({visible:true}).first();
  await page.addLocatorHandler(close, async button => {
    await button.click({timeout:5000});
  }, {noWaitAfter:true,times:2});
}

// Both cases reopen Delivery from Payment. Only SAM-24819 selects a new address.
async function openClDeliveryAddress(page, { editTimeout = 5000, alianzas = false } = {}) {
  const url = new URL(page.url());
  const store = alianzas
    ? url.origin + url.pathname === 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/checkout/one'
    : ['https://stg.shop.samsung.com','https://stg2.shop.samsung.com'].includes(url.origin) &&
      url.pathname === '/cl/checkout/one';
  if (!store || url.searchParams.get('step') !== 'CHECKOUT_STEP_PAYMENT') {
    throw Error('CL_QST_NATIVE_PAYMENT_CHECKPOINT_REQUIRED');
  }
  // Native CL has separate address and delivery-mode Edit links.
  const edit = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] .address-details .delivery-item-actions a.actions__edit')
    .filter({ hasText:/Editar|Edit/i }).filter({ visible:true });
  await expect(edit).toHaveCount(1, { timeout: editTimeout });
  // On CL S2 the URL changes before the options request even starts.
  if (url.origin === 'https://stg2.shop.samsung.com') {
    const options = page.waitForResponse(response => {
      const target = new URL(response.url());
      return response.request().method() === 'GET' &&
        target.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
        target.pathname === '/tokocommercewebservices/v2/' + (alianzas ? 'alianzas' : 'cl') +
          '/users/current/carts/current/deliverymodes/options';
    });
    const [response] = await Promise.all([options, edit.click()]);
    if (!response.ok() || await response.finished()) throw Error('CL_DELIVERY_OPTIONS_RELOAD_FAILED');
  } else await edit.click();
  await expect(page).toHaveURL(u => u.origin === url.origin && u.pathname === url.pathname &&
    u.searchParams.get('step') === 'CHECKOUT_STEP_DELIVERY');
  return url;
}

// SAM-24819 requires the changed details on checkout AFTER Edit. Native CL
// renders only its Delivery heading on the initial saved-address Payment view.
// Keep exact persisted identity/Home proof at both checkpoints and the full
// changed-address UI proof at the final checkpoint. DST contracts stay intact.
function createClQstDestinationProof(){
 let completed=0;
 return {
  withDeliveryRefresh(enterShipping) {
   return async (page, ...args) => {
    if (new URL(page.url()).origin !== 'https://stg2.shop.samsung.com') return enterShipping(page, ...args);
    // The previous delivery choices remain visible while the commune reloads.
    const modes = page.waitForResponse(response => {
     const target = new URL(response.url());
     return response.request().method() === 'GET' &&
      target.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
      target.pathname === '/tokocommercewebservices/v2/cl/users/current/carts/current/deliverymodes' &&
      target.searchParams.has('postCode');
    });
    const [response] = await Promise.all([modes, enterShipping(page, ...args)]);
    if (!response.ok() || await response.finished()) throw Error('CL_CHANGED_DELIVERY_MODES_RELOAD_FAILED');
   };
  },
  async edit(page){
   const url = await openClDeliveryAddress(page);
   if (url.origin === 'https://stg2.shop.samsung.com') {
    // Start the new form without profile persistence before changing the
    // commune triggers another asynchronous refresh of delivery modes.
    const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] app-customer-address-v2');
    const fresh = page.getByRole('radio', {name:/A[n\u00f1]adir nueva direcci[o\u00f3]n/i});
    await expect(fresh).toBeVisible();
    if (!await fresh.isChecked()) await fresh.locator('xpath=ancestor::mat-radio-button[1]').click();
    await expect(fresh).toBeChecked();
    const save = shipping.locator('input[name="saveInAddressBook"]');
    await expect(save).toBeEnabled();
    if (await save.isChecked()) {
     await save.locator('xpath=ancestor::mat-checkbox[1]').getByText(/Guardar direcci[o\u00f3]n para una pr[o\u00f3]xima compra/i).click();
    }
    await expect(save).not.toBeChecked();
   }
  },
  async prove(page,reads,expected){
   const url=new URL(page.url());
   if(!['https://stg.shop.samsung.com','https://stg2.shop.samsung.com'].includes(url.origin)||url.pathname!=='/cl/checkout/one'||url.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('CL_QST_NATIVE_PAYMENT_CHECKPOINT_REQUIRED');
   if(completed>=2)throw Error('CL_QST_DESTINATION_CHECKPOINT_AMBIGUOUS');
   const cart=await reads.read('cart');contracts.verifyCartDestination(cart,expected);
   const summary=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
   await expect(summary).toBeVisible();
   if(completed===1){
    const parts=contracts.addressParts(expected);
    await expect.poll(async()=>{
     const text=contracts.normalized(await summary.innerText());
     return parts.every(part=>text.includes(part));
    },{message:'Changed CL address must be reflected in the checkout summary'}).toBe(true);
   }
   completed++;
   return cart.deliveryAddress;
  },
  assertCompleted(){expect(completed,'Saved and changed destinations must both be proved').toBe(2)},
 };
}
// SAM-24812 ends at checkout with the selected saved address. CL can
// collapse Delivery to its heading. Require a real payment panel plus
// the exact persisted address ID, lines and home delivery after selection.
async function proveClSavedCheckout(page, reads, expected) {
  if (!expected?.id) throw Error('CL_SAVED_ADDRESS_ID_REQUIRED');
  // CL #30 rendered the shell while the payment request was still pending.
  const panel = page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"] app-payment-modes');
  const s2 = new URL(page.url()).origin === 'https://stg2.shop.samsung.com';
  await expect(panel).toBeVisible(s2 ? { timeout: 30_000 } : {});
  return createClQstDestinationProof().prove(page, reads, expected);
}
module.exports={createClQstDestinationProof,proveClSavedCheckout,watchClDeliveryReminder,openClDeliveryAddress};
