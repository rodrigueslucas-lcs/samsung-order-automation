const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {checkPublication,withVerifiedPublication} = require('../../utils/jenkinsP1Admission.cjs');
const {sessionContentHash} = require('../../utils/authBundleContent.cjs');

function proof(market) {
  const now = Date.now();
  const slots = ['mx','co'].includes(market) ? ['primary','second'] : ['primary'];
  const current = slot => ({storageState:{slot},sessionStorage:{}});
  const bundle = {market:market.toUpperCase(),environment:'S2',schemaVersion:1,primary:current('primary')};
  if (slots.length === 2) bundle.second = current('second');
  const digest = data => createHash('sha256').update(data).digest('hex');
  const bytes = Buffer.from(JSON.stringify({...bundle,integrity:{sha256:digest(JSON.stringify(bundle))}}));
  return {market,now,current,bytes,cycles:[],state:{publishedFileHash:digest(bytes),publishedContentHash:sessionContentHash(bundle)},
    receipts:slots.map(slot=>({market,slot,environment:'S2',at:new Date(now-3000).toISOString()}))};
}
for (const market of ['mx','cl','co','pe']) test(market + ' requires verified and published current bundle',()=>{
  const x = proof(market);
  assert.equal(checkPublication(x),true);
  assert.throws(()=>checkPublication({...x,receipts:x.receipts.slice(0,-1)}), /STALE/);
  assert.throws(()=>checkPublication({...x,now:x.now+1800000}), /STALE/);
  assert.throws(()=>checkPublication({...x,current:()=>({})}), /REPACKAGE/);
  assert.throws(()=>checkPublication({...x,state:{}}), /NOT_PUBLISHED/);
  assert.throws(()=>checkPublication({...x,state:{...x.state,human:{primary:true}}}), /GATE/);
  x.cycles.push({environment:'S2',events:[],finishedAt:new Date(x.now).toISOString(),identities:[{market,slot:'primary',status:'NEEDS_REFRESH'}]});
  assert.throws(()=>checkPublication(x),/NOT_READY/);
});
test('withhold dispatch on busy, changed or failed proof and always release the lease', async()=>{
  let releases=0, posts=0;
  const ops={acquire:()=>()=>{releases++},activity:async()=>({idle:false}),verify:()=>false};
  const enqueue=async()=>{posts++;assert.equal(releases,2);throw Error('queue unconfirmed')};
  await assert.rejects(withVerifiedPublication('mx',enqueue,ops),/BUSY/);
  ops.activity=async()=>({idle:true});
  await assert.rejects(withVerifiedPublication('mx',enqueue,ops),/UNPROVEN/);
  ops.verify=()=>true;
  await assert.rejects(withVerifiedPublication('mx',enqueue,ops),/queue unconfirmed/);
  assert.equal(posts,1);
  assert.equal(releases,3);
});
