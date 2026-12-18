const {expect}=require('@playwright/test');
const contracts=require('./dstAddressContracts.cjs');

async function selectDistinctSavedAddress(page,reads,fixture,selectSaved){
 const url=new URL(page.url()),environment={'stg.shop.samsung.com':'s1','stg2.shop.samsung.com':'s2'}[url.hostname];
 if(url.protocol!=='https:'||url.username||url.password||url.port||!environment||url.pathname!=='/co/checkout/one'||url.searchParams.get('step')!=='CHECKOUT_STEP_DELIVERY'||reads.scope.api!==`https://${environment}-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/current/`)throw Error('CO_QST_SAVED_SELECTION_SCOPE_REQUIRED');
 const parts=[fixture.street,fixture.number].map(contracts.normalized);if(parts.some(p=>!p))throw Error('CO_QST_APPROVED_NEW_ADDRESS_REQUIRED');
 const equalsNew=row=>parts.every(part=>contracts.normalized([row.line1,row.line2].join(' ')).includes(part));
 const selected=await selectSaved(page,reads);
 if(!equalsNew(selected))return selected;
 const rows=contracts.addresses(await reads.read('addresses'));
 const list=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] app-customer-address-v2 app-address-list-v2');
 await expect(list).toBeVisible();
 const radios=await list.getByRole('radio').all(),ids=await Promise.all(radios.map(r=>r.getAttribute('value')));
 if(new Set(ids).size!==ids.length)throw Error('CO_QST_NATIVE_SAVED_IDS_AMBIGUOUS');
 for(let index=0;index<radios.length;index++){
  const radio=radios[index],row=rows.find(r=>r.id===ids[index]);
  if(!row?.line1||equalsNew(row)||!await radio.isEnabled())continue;
  const card=radio.locator('xpath=ancestor::mat-radio-button[1]');
  const text=contracts.normalized(await card.innerText());
  if(!contracts.addressParts(row).every(part=>text.includes(part)))continue;
  await expect(card).toBeVisible();await card.click();await expect(radio).toBeChecked();
  return row;
 }
 throw Error('CO_QST_DISTINCT_SAVED_DESTINATION_REQUIRED');
}
async function editSavedDestination(page){
 const url=new URL(page.url());
 if(!['https://stg.shop.samsung.com','https://stg2.shop.samsung.com'].includes(url.origin)||url.username||url.password||url.pathname!=='/co/checkout/one'||url.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('CO_QST_NATIVE_PAYMENT_CHECKPOINT_REQUIRED');
 // Observed native header has one address Edit plus a carrier Edit per group.
 const edit=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] .address-details .delivery-item-actions a.actions__edit').filter({hasText:/Editar|Edit/i}).filter({visible:true});
 await expect(edit).toHaveCount(1);await edit.click();
 await expect(page).toHaveURL(u=>u.origin===url.origin&&u.pathname==='/co/checkout/one'&&u.searchParams.get('step')==='CHECKOUT_STEP_DELIVERY');
}
async function selectHomeDeliveryGroups(page,delivery,click,{allowSameDay=false}={}){
 const url=new URL(page.url());
 if(!['https://stg.shop.samsung.com','https://stg2.shop.samsung.com'].includes(url.origin)||url.pathname!=='/co/checkout/one'||url.searchParams.get('step')!=='CHECKOUT_STEP_DELIVERY')throw Error('CO_QST_NATIVE_DELIVERY_CHECKPOINT_REQUIRED');
 const groups=delivery.locator('ul.delivery_list').filter({visible:true});
 const count=await groups.count();expect(count,'Every native delivery group must be selected').toBeGreaterThan(0);
 const seen=new Set();
 for(let index=0;index<count;index++){
  const group=groups.nth(index),names=await group.locator('input[type="radio"]').evaluateAll(inputs=>[...new Set(inputs.map(input=>input.name))]);
  if(names.length!==1||!/^group\d+delivery_mode_option$/.test(names[0])||seen.has(names[0]))throw Error('CO_QST_NATIVE_DELIVERY_GROUP_AMBIGUOUS');seen.add(names[0]);
  // Both labels are native Home-delivery options captured for these groups.
  // A group without either option fails; pickup/unknown modes are not chosen.
  const candidates=[];
  for(const option of await group.locator(':scope > li').all()){
   const label=option.locator('.delivery-mode-name-text');
   const text=await label.count()===1?(await label.innerText()).trim():'';
   // S2 mobile can offer only scheduled shipping and an explicit home delivery.
   // Scheduling requires a slot and must never be selected as a generic fallback.
   // Mobile renders the supporting sentence and price in the same tab.
   // Bind the whole offer; matching the price or a nested text alone is unsafe.
   const tab=option.locator('.delivery-mode-tab');
   const sameDay=allowSameDay && url.hostname==='stg2.shop.samsung.com' &&
     await tab.count()===1 && await tab.isVisible() &&
     /^Llega hoy a tu domicilio(?:\s*\(Gratis\))?(?:\s+Recibe tu producto en d[ií]as h[aá]biles)?(?:\s+Gratis)?$/i
       .test((await tab.innerText()).trim().replace(/\s+/g,' '));
   const rank=/Eco Renueva/i.test(text)?0:/Env[ií]o regular/i.test(text)?1:sameDay?2:null;
   if(rank===null)continue;
   const radio=option.locator('input[type="radio"]');await expect(radio).toHaveCount(1);await expect(radio).toHaveAttribute('name',names[0]);
   if(await radio.isEnabled())candidates.push({option,radio,rank,checked:await radio.isChecked()});
  }
  if(!candidates.length)throw Error('CO_QST_NATIVE_HOME_DELIVERY_REQUIRED');
  const selected=candidates.filter(candidate=>candidate.checked);
  if(selected.length>1)throw Error('CO_QST_NATIVE_DELIVERY_SELECTION_AMBIGUOUS');
  // Multiple native Home offers are valid. Preserve a selected eligible offer;
  // otherwise choose the first enabled offer in the explicit Home preference.
  const {option,radio,checked}=selected[0]||candidates.sort((a,b)=>a.rank-b.rank)[0];
  if(!checked)await click(page,option.locator('.delivery-mode-tab'));
  await expect(radio).toBeChecked();await expect(option.locator('.delivery-mode-tab')).toHaveClass(/\bselected-mode\b/);
 }
 return{groups:count};
}
module.exports={selectDistinctSavedAddress,editSavedDestination,selectHomeDeliveryGroups};
