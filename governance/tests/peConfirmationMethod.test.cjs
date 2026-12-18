const test=require('node:test'),assert=require('node:assert/strict');
const {getPeQstConfig,getPeConfirmationConfig,getPeSummaryConfig}=require('../../config/markets/pe');
const confirmation=require('../../utils/peQstConfirmation.cjs');
test('PE confirmation uses only a matching order displayed by the current registered card run', t => {
 const fs=require('node:fs'), path=require('node:path');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pe-confirm-'));
 const env={SMB_EVIDENCE_DIR:dir,PE_QST_CONFIRMATION_RUN:require('node:crypto').randomUUID()};
 const cfg=getPeConfirmationConfig({PE_QST_ENVIRONMENT:'S2'});
 const proof={sku:cfg.sku,quantity:1,total:1,orderCode:'PE000001-00000001',visibleOrder:'000001-00000001',
   confirmationPath:'/pe/checkout/orderConfirmation',paymentMode:'pe-mercadoCC',causalOrderReadback:true,confirmationValidated:true};
 t.after(()=>{for(const file of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,file));fs.rmdirSync(dir);});
 assert.throws(()=>confirmation.read(cfg,env),/BLOCKED/);
 confirmation.capture(cfg,proof,env);
 const record=confirmation.read(cfg,env);
 assert.equal(record.orderCode,proof.orderCode);
 const upp = {...record, paymentMode:'pe-UPPMercadoCC'};
 assert.equal(confirmation.validate(upp,cfg,env.PE_QST_CONFIRMATION_RUN).paymentMode,upp.paymentMode);
 for(const change of [{paymentMode:'co-UPPMercadoCC'},{confirmationValidated:false},{causalOrderReadback:false}])
   assert.throws(()=>confirmation.validate({...upp,...change},cfg,env.PE_QST_CONFIRMATION_RUN),/MISMATCH/);
 assert.throws(()=>confirmation.capture(cfg,proof,env),/EEXIST/);
 for(const change of [{run:'previous'},{sku:'other'},{visibleOrder:'000001-00000002'},{paymentMode:'pe-Bancapor'},
   {confirmationPath:'/pe/checkout/one'},{environment:'S1'},{causalOrderReadback:false},{confirmationValidated:false}])
   assert.throws(()=>confirmation.validate({...record,...change},cfg,env.PE_QST_CONFIRMATION_RUN),/MISMATCH/);
});
test('only the PE S2 cart summary selects the validated discount variant and honors overrides',()=>{
 const env={PE_QST_ENVIRONMENT:'S2'};
 const summary=getPeSummaryConfig(env);
 assert.equal(summary.sku,'SM-S931BDBMLTP');
 assert.equal(summary.pdpUrl.href,'https://stg2.shop.samsung.com/pe/p/SM-S931BDBMLTP');
 assert.notEqual(summary.sku,getPeQstConfig(env).sku);
 for(const other of [{PE_QST_ENVIRONMENT:'S1'},{...env,PE_QST_SKU:'SM-F741BLBKPEO'},{...env,PE_QST_PDP_URL:'https://stg2.shop.samsung.com/pe/p/SM-F741BLBKPEO'}]){
   assert.deepEqual(getPeSummaryConfig(other),getPeQstConfig(other));
 }
});
test('SAM-25099 uses the proven card and shipping pair only for its S2 fixture',()=>{
 const env={PE_QST_ENVIRONMENT:'S2'};
 const cfg=getPeConfirmationConfig(env);
 assert.equal(cfg.confirmationMethod,'card');
 assert.equal(cfg.guestDeliveryModeCode,'pe-NORMAL2-0to1KG');
 assert.equal(getPeQstConfig(env).guestDeliveryModeCode,null);
 assert.equal(getPeConfirmationConfig({...env,PE_QST_SKU:'SM-S931BDBLLTP'}).guestDeliveryModeCode,null);
 assert.deepEqual(getPeConfirmationConfig({PE_QST_ENVIRONMENT:'S1'}),getPeQstConfig({PE_QST_ENVIRONMENT:'S1'}));
 const banking={...env,PE_QST_CONFIRMATION_METHOD:'internet-banking'};
 assert.deepEqual(getPeConfirmationConfig(banking),getPeQstConfig(banking));
 assert.equal(getPeConfirmationConfig({...env,PE_QST_GUEST_DELIVERY_MODE:'explicit'}).guestDeliveryModeCode,'explicit');
 assert.throws(()=>getPeConfirmationConfig({...env,PE_QST_CONFIRMATION_METHOD:'unknown'}),/Unsupported/);
});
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
