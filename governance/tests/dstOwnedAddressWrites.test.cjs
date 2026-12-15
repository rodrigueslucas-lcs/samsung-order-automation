const {test}=require('node:test');const assert=require('node:assert/strict');
const {ownedAddressSession,addressMutationHeaders}=require('../../utils/dstOwnedAddressWrites.cjs');
function fixture({missingBilling=false,ambiguous=false,deleteStatus=204,keepDeleted=false}={}){
 const baseline=[{id:'EXISTING',line1:'QA STREET S',line2:'123'},{id:'LEGACY',line1:''}];
 let current=[...baseline,{id:'NEW-S',line1:'QA STREET S',line2:'123'},...missingBilling?[]:[{id:'NEW-B',line1:'QA STREET B',line2:'124'}],...ambiguous?[{id:'OTHER-S',line1:'QA STREET S',line2:'123'}]:[]];
 const calls=[];const reads={scope:{api:'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/qa_program/users/current/'},read:async()=>({addresses:current}),addressRequest:()=>({method:()=> 'GET',url:()=>reads.scope.api+'addresses',allHeaders:async()=>({':authority':'synthetic.invalid',':method':'GET',Accept:'application/json',Authorization:'SYNTHETIC QA IDENTITY'})})};
 const page={context:()=>({request:{delete:async(url,options)=>{assert.ok(Object.keys(options.headers).every(name=>!name.startsWith(':')));assert.equal(options.headers.Authorization,'SYNTHETIC QA IDENTITY');const id=url.split('/').at(-1);calls.push({id,options});if(deleteStatus<300&&!keepDeleted)current=current.filter(r=>r.id!==id);return{ok:()=>deleteStatus<300}}}})};
 const session=ownedAddressSession(page,reads,{addresses:baseline},[{line1:'QA STREET S',line2:'123'},{line1:'QA STREET B',line2:'124'}],(a,b)=>a.line1===b.line1&&a.line2===b.line2,{ALLOW_PROFILE_WRITE:'1'},{timeoutMs:100});
 return{session,calls,baseline,get:()=>current,replace:rows=>current=rows};
}

test('native HTTP2 pseudo-headers never reach address DELETE; identity and business headers remain intact',()=>{
 const native={':authority':'synthetic.invalid',':method':'GET',':scheme':'https',':path':'/addresses',Host:'synthetic.invalid','Content-Length':'0',Connection:'keep-alive','transfer-encoding':'chunked',Accept:'application/json',Authorization:'SYNTHETIC QA IDENTITY','x-site-uid':'pe'};
 assert.deepEqual(addressMutationHeaders(native),{Accept:'application/json',Authorization:'SYNTHETIC QA IDENTITY','x-site-uid':'pe'});
 assert.equal(native[':method'],'GET');
});
test('owned cleanup preserves matching existing/legacy records and deletes only newly witnessed IDs',async()=>{
 const f=fixture();assert.equal((await f.session.proveSaved()).length,2);await f.session.cleanup();assert.deepEqual(f.get(),f.baseline);assert.deepEqual(f.calls.map(c=>c.id).sort(),['NEW-B','NEW-S']);assert.ok(f.calls.every(c=>c.options.maxRedirects===0));
});
test('one saved address cannot satisfy dual Shipping/Billing persistence, but partial own Save is safely cleaned',async()=>{
 const f=fixture({missingBilling:true});await assert.rejects(f.session.proveSaved());await f.session.cleanup();assert.deepEqual(f.calls.map(c=>c.id),['NEW-S']);assert.deepEqual(f.get(),f.baseline);
});
test('ambiguous fixture ownership or a failed DELETE stops without retry or touching old account records',async()=>{
 const ambiguous=fixture({ambiguous:true});await assert.rejects(ambiguous.session.cleanup(),/AMBIGUOUS/);assert.equal(ambiguous.calls.length,0);
 const rejected=fixture({deleteStatus:403});await rejected.session.proveSaved();await assert.rejects(rejected.session.cleanup(),/REJECTED/);assert.equal(rejected.calls.length,1);assert.ok(rejected.get().some(r=>r.id==='EXISTING'));
});
test('UI-only removal and an address that changed ownership cannot be accepted',async()=>{
 const stale=fixture({keepDeleted:true});await stale.session.proveSaved();await assert.rejects(stale.session.cleanup());
 const changed=fixture();await changed.session.proveSaved();changed.replace(changed.get().map(r=>r.id==='NEW-S'?{...r,line1:'SOMEONE ELSE'}:r));await assert.rejects(changed.session.cleanup(),/CHANGED_OWNER/);assert.equal(changed.calls.length,0);
});
test('profile permission is required before any persistence/cleanup action',()=>{
 assert.throws(()=>ownedAddressSession({}, {}, [],[],()=>true,{ALLOW_PROFILE_WRITE:'0'}),/AUTHORIZATION_REQUIRED/);
});
test('authorized cleanup still rejects an external or credential-bearing API before handling native headers',()=>{
 for(const api of ['https://foreign.example/tokocommercewebservices/v2/pe/users/current/','https://user:secret@s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/'])assert.throws(()=>ownedAddressSession({}, {scope:{api}},[],[],()=>true,{ALLOW_PROFILE_WRITE:'1'}),/SCOPE_INVALID/);
});
