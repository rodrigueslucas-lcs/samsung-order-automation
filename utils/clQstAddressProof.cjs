const {expect}=require('@playwright/test');
const contracts=require('./dstAddressContracts.cjs');

// SAM-24819 requires the changed details on checkout AFTER Edit. Native CL
// renders only its Delivery heading on the initial saved-address Payment view.
// Keep exact persisted identity/Home proof at both checkpoints and the full
// changed-address UI proof at the final checkpoint. DST contracts stay intact.
function createClQstDestinationProof(){
 let completed=0;
 return {
  async edit(page){
   const url=new URL(page.url());
   if(!['https://stg.shop.samsung.com','https://stg2.shop.samsung.com'].includes(url.origin)||url.pathname!=='/cl/checkout/one'||url.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('CL_QST_NATIVE_PAYMENT_CHECKPOINT_REQUIRED');
   // Native CL has separate address and delivery-mode Edit links. This
   // scenario changes the address; never click a saved-profile Edit action.
   const edit=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] .address-details .delivery-item-actions a.actions__edit').filter({hasText:/Editar|Edit/i}).filter({visible:true});
   await expect(edit).toHaveCount(1);
   await edit.click();
   await expect(page).toHaveURL(url=>url.pathname==='/cl/checkout/one'&&url.searchParams.get('step')==='CHECKOUT_STEP_DELIVERY');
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
  await expect(page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"] app-payment-modes')).toBeVisible();
  return createClQstDestinationProof().prove(page, reads, expected);
}
module.exports={createClQstDestinationProof,proveClSavedCheckout};
