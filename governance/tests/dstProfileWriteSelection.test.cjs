const {test}=require('node:test');const assert=require('node:assert/strict');
const {executionPlan}=require('../../utils/dstExecution.cjs');
const selection=['PE','--store','BASE_STORE','--priority','P1','--ids','SAM-25086'];
test('new Save defaults to no profile write; explicit single-contract authorization still forbids all finance',()=>{
 for(const allowed of [undefined,'0','1']){
  const plan=executionPlan(selection,{DST_ENVIRONMENT:'S2',ALLOW_PROFILE_WRITE:allowed,ALLOW_PAYMENT_SUBMIT:'1',ALLOW_ORDER_SUBMIT:'1'});
  assert.equal(plan.childEnv.ALLOW_PROFILE_WRITE,allowed==='1'?'1':'0');assert.equal(plan.childEnv.ALLOW_PAYMENT_SUBMIT,'0');assert.equal(plan.childEnv.ALLOW_ORDER_SUBMIT,'0');
 }
});
test('discovery remains read-only even when a profile permission was exported',()=>{
 const plan=executionPlan([...selection,'--list'],{DST_ENVIRONMENT:'S2',ALLOW_PROFILE_WRITE:'1'});assert.equal(plan.childEnv.ALLOW_PROFILE_WRITE,'0');
});
test('profile writes cannot be enabled for a mixed selection or borrowed by another DST case',()=>{
 assert.throws(()=>executionPlan(selection.map(x=>x==='SAM-25086'?'SAM-25086,SAM-25085':x),{DST_ENVIRONMENT:'S2',ALLOW_PROFILE_WRITE:'1'}),/SELECTION_MUST_BE_EXPLICIT/);
 const read=executionPlan(selection.map(x=>x==='SAM-25086'?'SAM-25085':x),{DST_ENVIRONMENT:'S2',ALLOW_PROFILE_WRITE:'1'});assert.equal(read.childEnv.ALLOW_PROFILE_WRITE,'0');
});
