const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('the actual PE PDP consumer cannot report official PASS after only a successful direct-PDP prefix',async()=>{
 const source=fs.readFileSync('tests/markets/pe/qst/base-store/safe-reuse.spec.js','utf8'),start=source.indexOf('test("SAM-25061 '),end=source.indexOf('test("SAM-25062 ',start);
 assert.ok(start>=0&&end>start);let consumer,prefixValidated=false;
 const registration=(title,body)=>{assert.match(title,/^SAM-25061 @partial/);consumer=body};registration.setTimeout=()=>{};registration.step=async(_,body)=>body();
 vm.runInNewContext(source.slice(start,end),{test:registration,requirePeProductConfig:()=>({sku:'SYNTHETIC-PE'}),recordOfficialEvidence:()=>{},addConfiguredProductToPeCart:async()=>({validateProductInCart:async()=>{prefixValidated=true}})});
 await assert.rejects(consumer({page:{}},{annotations:[]}),/QST_OFFICIAL_GAP:.*PLP-to-PDP.*variant/);assert.equal(prefixValidated,true);
});
