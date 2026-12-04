const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const {executionPlan}=require('../../utils/dstExecution.cjs');
const registry=require('../dst-static-expansion.json');
const ids=['SAM-24973','SAM-24989','SAM-24990','SAM-25082','SAM-25083','SAM-25092','SAM-25108','SAM-24899','SAM-24900','SAM-24793','SAM-24810'];
test('all eleven existing Quick Wins have explicit nonfinancial targeted bindings without depending on local drivers',()=>{
 const bindings=registry.cases.filter(r=>r.bindingOnly&&r.block==='quick-wins-targeted-binding');
 assert.deepEqual(bindings.map(r=>r.id).sort(),[...ids].sort());
 for(const row of bindings){
  const plan=executionPlan([row.market,'--store',row.store,'--priority',row.priority,'--ids',row.id,'--list'],{DST_ENVIRONMENT:'S2',ALLOW_PAYMENT_SUBMIT:'1',ALLOW_ORDER_SUBMIT:'1'});
  assert.deepEqual(plan.cases.map(r=>r.id),[row.id]);assert.ok(plan.command.includes(row.spec));assert.ok(plan.command.includes('--list'));
  assert.equal(plan.childEnv.ALLOW_PAYMENT_SUBMIT,'0');assert.equal(plan.childEnv.ALLOW_ORDER_SUBMIT,'0');assert.equal(plan.childEnv[row.market+'_AUTH_AUTO_RENEW'],'0');
  assert.match(row.spec,/^tests\/markets\/[a-z]{2}\/dst\/base-store\/quick-wins\.spec\.js$/);
  const title=new RegExp('test\\(["\x27]'+row.id+' ');assert.match(fs.readFileSync(row.spec,'utf8'),title);
  assert.equal(row.executionStatus,'NOT_VERIFIED');assert.match(row.stepsSha256,/^[a-f0-9]{64}$/);assert.match(row.expectedSha256,/^[a-f0-9]{64}$/);
 }
});
test('reviewed detailed priorities and market ownership cannot be bypassed by targeting a Quick Win',()=>{
 for(const row of registry.cases.filter(r=>r.bindingOnly)){
  assert.throws(()=>executionPlan([row.market,'--store','EPP','--priority',row.priority,'--ids',row.id,'--list'],{DST_ENVIRONMENT:'S2'}),/MISMATCH|NOT_IMPLEMENTED/);
  assert.throws(()=>executionPlan([row.market,'--store',row.store,'--priority',row.priority==='P1'?'P2':'P1','--ids',row.id,'--list'],{DST_ENVIRONMENT:'S2'}),/MISMATCH/);
 }
});
