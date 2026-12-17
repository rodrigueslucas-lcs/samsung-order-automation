const {test}=require('node:test');const assert=require('node:assert/strict');
const data=require('../qst-implementation.json');
const {testTitles}=require('../../utils/qstS1Implementation');
const current=require('../../utils/qstImplementationInventory.cjs');
test('current P1 inventory has 143 unique SAMs, separate P2/unassigned scope and no CO duplicate ownership',()=>{
 assert.equal(current.validateCurrentQst(),true);const report=current.buildCurrentQstReport();
 assert.equal(report.groups.reduce((sum,g)=>sum+g.official,0),143);
 assert.deepEqual(current.currentQstIds('CO','BASE_STORE').length,28);
 assert.ok(!current.currentQstIds('CO','BASE_STORE').includes('SAM-24806'));
 assert.ok(current.currentQstIds('CL','BASE_STORE').includes('SAM-24806'));
 assert.ok(!current.currentQstIds('MX','BASE_STORE').includes('SAM-25006'));
 assert.ok(current.currentQstIds('MX','BASE_STORE',{includeExcluded:true}).includes('SAM-25006'));
 assert.equal(data.baseline.implemented,59);assert.equal(data.baseline.partial,78);assert.equal(data.baseline.notImplemented,5);
 assert.ok(report.groups.reduce((sum,g)=>sum+g.static.IMPLEMENTED,0)>=data.baseline.implemented);
 assert.ok(report.groups.reduce((sum,g)=>sum+g.static.NOT_IMPLEMENTED,0)<=data.baseline.notImplemented);
 for(const row of report.groups.flatMap(g=>g.cases).filter(c=>c.currentRuntime.status==='PASS')){assert.ok(row.currentRuntime.evidence);assert.match(row.currentRuntime.commit,/^[a-f0-9]{40}$/);}
 assert.equal(report.groups.reduce((sum,g)=>sum+g.historical.PASS,0),122);
});
test('literal dynamic CL tables are discovered without executing arbitrary spec code or counting comments',()=>{
 const source='// test("SAM-000 @cl", async()=>{});\nconst u="https://example.com";\nfor (const [id,title,kind] of [["SAM-24822","Card","card"],["SAM-24823","Bank","bank"]]) { test(`${id} @qst @cl - ${title}`, async()=>{ throw Error("MUST NOT EXECUTE"); }); }';
 const titles=testTitles(source);assert.ok(titles.includes('SAM-24822 @qst @cl - Card'));assert.ok(titles.includes('SAM-24823 @qst @cl - Bank'));assert.ok(!titles.some(t=>t.includes('SAM-000')));
 const cl=require('../../utils/qstS1Implementation').collectMarketImplementation('CL');for(const id of ['SAM-24822','SAM-24823','SAM-24824','SAM-24825'])assert.equal(cl.filter(r=>r.id===id).length,1);
});
test('Rewards implementation includes submission and causal confirmation independently of historical controlled evidence',()=>{
 const fs=require('node:fs');
 for(const id of ['SAM-24825','SAM-24915']){
  const row=data.cases.find(r=>r.id===id);
  assert.equal(row.implementationStatus,'IMPLEMENTED');
  assert.deepEqual(row.clauseGaps,[]);
  const [file,fn]=row.implementationEvidence.component.split('#');
  const spec=fs.readFileSync(row.spec,'utf8');
  assert.ok(spec.includes('.'+fn+'('));
  const flow=fs.readFileSync(file,'utf8');
  for(const token of ['attempt.redeemed(', 'attempt.submitting(', 'payment.placeOrderAndCapture(', 'confirmRewardsOrder(', 'attempt.confirm('])
   assert.ok(flow.includes(token),id+' '+token);
  if(row.currentRuntime.verificationType?.startsWith('AUTHORIZED_CONTROLLED'))
   assert.equal(row.currentRuntime.canonicalSpecExecuted,false);
 }
});
test('source presence, review completeness and current runtime evidence cannot substitute for each other',()=>{
 for(const edit of [d=>d.cases.push(d.cases[0]),d=>{d.cases[0].implementationStatus='IMPLEMENTED';d.cases[0].clauseGaps=['Missing causal login']},d=>{d.cases[0].currentRuntime={status:'PASS',evidence:null,commit:null}},d=>{d.cases[0].sourcePriority='High'},d=>{d.cases[0].spec=['tests','legacy','mirror.spec.js'].join('/')}]){const d=structuredClone(data);edit(d);assert.throws(()=>current.validateCurrentQst(d));}
});
test('scope counts are independent of payments, auth, discovery and technical test counts',()=>{
 const report=current.buildCurrentQstReport({inspectBindings:false});
 assert.equal(report.groups.flatMap(g=>g.cases).filter(r=>r.represented!==null).length,0);
 assert.ok(report.groups.flatMap(g=>g.cases).every(r=>r.discoveryStatus==='NOT_CHECKED_BY_THIS_STATIC_COMMAND'));
 assert.equal(report.groups.reduce((sum,g)=>sum+Object.values(g.current).reduce((a,b)=>a+b,0),0),143);
 assert.equal(report.groups.reduce((sum,g)=>sum+g.current.NOT_RUN,0),data.cases.filter(r=>r.currentRuntime.status==='NOT_RUN').length);
});
