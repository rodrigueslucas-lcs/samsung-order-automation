const test=require('node:test'),assert=require('node:assert/strict');
const {getPeQstConfig}=require('../../config/markets/pe');
test('existing PE confirmation defaults remain card on S1 and Internet Banking on S2',()=>{
 assert.equal(getPeQstConfig({PE_QST_ENVIRONMENT:'S1'}).confirmationMethod,'card');
 assert.equal(getPeQstConfig({PE_QST_ENVIRONMENT:'S2'}).confirmationMethod,'internet-banking');
});
test('explicit card enables the existing guest confirmation journey on S2 without changing its market or SKU',()=>{
 const before=getPeQstConfig({PE_QST_ENVIRONMENT:'S2'}),after=getPeQstConfig({PE_QST_ENVIRONMENT:'S2',PE_QST_CONFIRMATION_METHOD:'card'});
 assert.equal(after.confirmationMethod,'card');assert.equal(after.market,before.market);assert.equal(after.sku,before.sku);assert.equal(after.baseUrl.href,before.baseUrl.href);
});
test('an unsupported provider selection fails before a financial journey can start',()=>{
 assert.throws(()=>getPeQstConfig({PE_QST_ENVIRONMENT:'S2',PE_QST_CONFIRMATION_METHOD:'unknown'}),/Unsupported PE_QST_CONFIRMATION_METHOD/);
});
test('Guest delivery preference is explicit and defaults remain unchanged',()=>{
 assert.equal(getPeQstConfig({PE_QST_ENVIRONMENT:'S2'}).guestDeliveryModeCode,null);
 assert.equal(getPeQstConfig({PE_QST_ENVIRONMENT:'S2',PE_QST_GUEST_DELIVERY_MODE:'pe-NORMAL2-0to1KG'}).guestDeliveryModeCode,'pe-NORMAL2-0to1KG');
 assert.throws(()=>getPeQstConfig({PE_QST_GUEST_DELIVERY_MODE:'invalid"]'}),/Invalid PE_QST_GUEST_DELIVERY_MODE/);
});
