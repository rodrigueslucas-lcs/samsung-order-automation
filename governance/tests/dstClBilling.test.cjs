const{test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const text=fs.readFileSync('flows/smb/dstClBilling.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function|const)/g,'');
function fixture({mismatch=false,hidden=false}={}){
 const calls=[],fields=new Map();const node=name=>{if(fields.has(name))return fields.get(name);const n={value:'',visible:!hidden,checked:true,async isChecked(){return this.checked},async uncheck(){this.checked=false;calls.push('unsaved')},async fill(value){this.value=mismatch?'WRONG':value;calls.push(name)},async inputValue(){return name.includes('companyId')?this.value.replace('12345678','12.345.678'):this.value}};fields.set(name,n);return n;};
 const billing={visible:!hidden,locator:name=>name==='input[name="saveInAddressBook"]'?{count:async()=>2,nth:i=>node('save-'+i)}:node(name)};
 const shipping={getByText:pattern=>{assert.ok(pattern.test('Factura'));return{filter(){return this},first(){return this},click:async()=>calls.push('invoice')}},locator:name=>{assert.equal(name,'app-billing-address-v2');return billing}};
 const expect=value=>({async toBeVisible(){assert.equal(value.visible,true)},async toHaveValue(x){assert.equal(value.value,x)},async toContainText(re){assert.ok(re.test(value.value))},not:{async toBeChecked(){assert.equal(value.checked,false)}}});expect.poll=fn=>({toBe:async v=>assert.equal(await fn(),v)});
 const api=vm.runInNewContext(text+'\n({enterClBilling,clBillingFixture});',{expect,selectClCheckoutOption:async(page,control,re)=>{control.value=re.test('Metropolitana')?'Metropolitana':'Alhué'}});
 return {calls,fields,node,run:options=>api.enterClBilling({},shipping,undefined,options)};
}
test('native CL invoice fills and reads back every existing QST identity/address field, unsaving both native controls',async()=>{const f=fixture();const proof=await f.run();assert.equal(proof.street,'QA AUTOMATION BILLING');for(const field of ['companyId','companyName','commercializeTxt','phone','line2','line1'])assert.ok(f.calls.some(s=>s.includes(`name="${field}"`)));assert.equal(f.calls.filter(x=>x==='unsaved').length,3);});
test('hidden invoice or mismatched field value cannot pass as completed Billing',async()=>{for(const options of [{hidden:true},{mismatch:true}])await assert.rejects(fixture(options).run());});

test('explicit FACTURA preserves entered invoice fields; invalid policy cannot reach Delivery or Payment',async()=>{
 const full=fs.readFileSync('flows/cl/paymentFlows.js','utf8');const code=full.slice(full.indexOf('export async function continueClRegisteredDeliveryToPayment'),full.indexOf('export async function selectClInterestFreeInstallments')).replace('export ','');
 for(const invoiceVisible of [true,false]){
  const calls=[];let url='https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_DELIVERY';
  const shipping={locator:selector=>({count:invoiceVisible?1:0,locator:()=>({count:invoiceVisible?1:0})}),getByText:()=>({filter(){return this},first(){return this},click:async()=>calls.push('delivery-save')}),getByRole:(role,options)=>{assert.ok(!options.name.test('Boleta'),'FACTURA cannot be switched back to Boleta');return{isChecked:async()=>true}}};
  const response={url:()=> 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/carts/current/deliverymodes/update',request:()=>({method:()=> 'POST'}),ok:()=>true,finished:async()=>null};
  const page={url:()=>url,locator:()=>shipping,waitForResponse:async predicate=>{assert.ok(predicate(response));return response},getByRole:()=>({click:async()=>{calls.push('payment-navigation-only');url=url.replace('DELIVERY','PAYMENT')}})};
  const run=vm.runInNewContext(code+'\ncontinueClRegisteredDeliveryToPayment;',{URL,expect:value=>({async toBeVisible(){},async toHaveCount(n){assert.equal(value.count,n)},async toHaveURL(re){assert.match(url,re)}})});
  if(invoiceVisible){await run(page,{addressReady:true,receipt:'FACTURA'});assert.deepEqual(calls,['delivery-save','payment-navigation-only'])}else{await assert.rejects(run(page,{addressReady:true,receipt:'FACTURA'}));assert.ok(!calls.includes('payment-navigation-only'))}
  await assert.rejects(run(undefined,{receipt:'FACTURA'}),/READY_ADDRESS/);await assert.rejects(run(undefined,{addressReady:true,receipt:'UNREVIEWED'}),/READY_ADDRESS/);
 }
});

test('CL explicit save scenario leaves disabled billing controls untouched and never forces sameAsShipping', async () => {
  const f = fixture();
  await assert.rejects(f.run({ preserveSave:true }));
  assert.ok(!f.calls.includes('unsaved'));
  f.node('input[name="sameAsShipping"]').checked = false;
  const fresh = f.node('input[name="addressOptionBilling"][value="NEW_ADDRESS"]');
  fresh.isVisible = async () => true;
  fresh.isEnabled = async () => false;
  fresh.checked = false;
  await f.run({ preserveSave:true });
  assert.ok(!f.calls.includes('unsaved'));
  assert.equal(fresh.checked, false);
  assert.equal(f.fields.has('save-0'), false);
});
