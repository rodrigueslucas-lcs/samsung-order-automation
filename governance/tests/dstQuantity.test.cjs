const { test }=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function setup({mixed=false,rejected=false}={}){
 const calls=[];let persisted=1;
 const item={getByRole(role,options){if(role==='textbox'){assert.equal(options.name,'Quantity');return{};}return{async click(){calls.push(options.name);if(!rejected)persisted=options.name==='+'?2:1;}};}};
 const cart={sku:'SYNTHETIC-SKU',storefront:{market:'MX'},async validateControlledSingleSku(){if(mixed)throw Error('controlled product required');calls.push('controlled');},async waitForQuantityValue(node,value){calls.push('ui-'+value);},async loadMxCartState(){calls.push('read-'+persisted);return{productEntries:[{product:{code:this.sku},quantity:persisted}]};},async clearMxCartAndConfirmEmpty(){calls.push('native-confirm-delete-readback');}};
 const source=fs.readFileSync('flows/smb/dstQuantity.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export async function','async function');
 const run=vm.runInNewContext(source+'\nrunMxEppQuantity;',{business:{assertStoreRoute:()=>calls.push('programme-route')},presentation:{findCartItemBySku:async()=>item},expect:{poll:fn=>({async toBe(value){assert.equal(await fn(),value);}})}});
 return{run,cart,calls};
}
test('quantity proves UI and persisted 1→2→1 before native confirmation/deletion',async()=>{const s=setup();await s.run({url:()=>''},s.cart,{market:'MX',store:'EPP'});assert.deepEqual(s.calls,['programme-route','controlled','+','ui-2','read-2','-','ui-1','read-1','controlled','native-confirm-delete-readback']);});
test('mixed cart and optimistic-only quantity update cannot reach deletion',async()=>{for(const options of [{mixed:true},{rejected:true}]){const s=setup(options);await assert.rejects(s.run({url:()=>''},s.cart,{market:'MX',store:'EPP'}));assert.ok(!s.calls.includes('native-confirm-delete-readback'));}});
test('other markets and Base Store cannot borrow MX EPP deletion semantics',async()=>{for(const entry of [{market:'PE',store:'EPP'},{market:'MX',store:'BASE_STORE'}]){const s=setup();await assert.rejects(s.run({},s.cart,entry),/SCOPE_NOT_REVIEWED/);assert.deepEqual(s.calls,[]);}});
