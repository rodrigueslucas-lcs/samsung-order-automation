const fs=require('node:fs');const path=require('node:path');
const baseline=require('../governance/qst-implementation.json');
const {collectMarketImplementation}=require('./qstS1Implementation');
const states=['IMPLEMENTED','PARTIAL','NOT_IMPLEMENTED','EXCLUDED_LOCAL'];
const runtimeStates=['PASS','FAIL','BLOCKED','NOT_RUN'];
function currentQstIds(market,store,{includeExcluded=false,data=baseline}={}){
 if(!['MX','PE','CO','CL'].includes(market)||!['BASE_STORE','EPP'].includes(store))throw Error('QST_SCOPE_INVALID');
 return data.cases.filter(row=>row.market===market&&row.store===store&&(includeExcluded||row.implementationStatus!=='EXCLUDED_LOCAL')).map(row=>row.id);
}
function validateCurrentQst(data=baseline){
 if(data.officialP1Unique!==143||data.p2Total!==218||data.cases.length!==143)throw Error('QST_CURRENT_SCOPE_DRIFT');
 const ids=new Set();
 for(const row of data.cases){
  if(ids.has(row.id)||!/^SAM-\d+$/.test(row.id))throw Error('QST_DUPLICATE_OFFICIAL_ID');ids.add(row.id);
  if(row.priority!=='P1'||row.sourcePriority!=='Critical'||!states.includes(row.implementationStatus)||!Array.isArray(row.clauseGaps))throw Error('QST_COMPLETENESS_INVALID');
  if(row.implementationStatus==='IMPLEMENTED'&&row.clauseGaps.length)throw Error('QST_INCOMPLETE_CLAUSES_CANNOT_BE_IMPLEMENTED');
  if(row.implementationStatus!=='IMPLEMENTED'&&!row.clauseGaps.length)throw Error('QST_CLAUSE_GAP_REQUIRED');
  const directory=`tests/markets/${row.market.toLowerCase()}/qst/${row.store==='BASE_STORE'?'base-store':'epp'}/`;
  if(!['MX','PE','CO','CL'].includes(row.market)||!['BASE_STORE','EPP'].includes(row.store)||!row.spec.startsWith(directory)||!row.spec.endsWith('.spec.js'))throw Error('QST_CANONICAL_OWNERSHIP_INVALID');
  if(!['steps','expected'].every(key=>/^[a-f0-9]{64}$/.test(row.definitionHashes?.[key])))throw Error('QST_DEFINITION_PROVENANCE_REQUIRED');
  for(const [kind,result]of [['current',row.currentRuntime],['historical',row.historicalRuntime]]){
   if(!runtimeStates.includes(result?.status))throw Error('QST_RUNTIME_STATE_INVALID');
   if(kind==='current'&&result.status!=='NOT_RUN'&&(!result.evidence||!/^[a-f0-9]{40}$/.test(result.commit)))throw Error('QST_CURRENT_RUNTIME_EVIDENCE_REQUIRED');
  }
  if(row.implementationStatus==='EXCLUDED_LOCAL'&&(row.id!=='SAM-25006'||row.applicability!=='PENDING_SOURCE_RECONCILIATION'))throw Error('QST_LOCAL_EXCLUSION_IS_NOT_OFFICIAL_NA');
 }
 if(data.unassigned?.length!==1||data.unassigned[0].id!=='SAM-25030'||ids.has('SAM-25030'))throw Error('QST_UNASSIGNED_PRIORITY_MUST_REMAIN_SEPARATE');
 return true;
}
function buildCurrentQstReport({data=baseline,inspectBindings=true}={}){
 validateCurrentQst(data);
 const bindings=inspectBindings?Object.fromEntries(['MX','PE','CO','CL'].map(m=>[m,collectMarketImplementation(m)])):{};
 const groups=[];
 for(const market of ['MX','PE','CO','CL'])for(const store of ['BASE_STORE','EPP']){
  const rows=data.cases.filter(r=>r.market===market&&r.store===store),staticCounts=Object.fromEntries(states.map(s=>[s,rows.filter(r=>r.implementationStatus===s).length]));
  const cases=rows.map(row=>{
   const owners=inspectBindings?bindings[market].filter(b=>b.id===row.id&&b.spec===row.spec):[];
   if(inspectBindings&&(!fs.existsSync(path.resolve(row.spec))||owners.length!==1))throw Error('QST_SOURCE_BINDING_UNPROVEN: '+row.id);
   return {...row,represented:inspectBindings?true:null,runnerSelected:row.implementationStatus!=='EXCLUDED_LOCAL',selectionProof:'VERSIONED_RUNNER_SCOPE',discoveryStatus:'NOT_CHECKED_BY_THIS_STATIC_COMMAND'};
  });
  const countRuntime=key=>Object.fromEntries(runtimeStates.map(s=>[s,rows.filter(r=>r[key].status===s).length]));
  groups.push({market,store,official:rows.length,active:currentQstIds(market,store,{data}).length,static:staticCounts,historical:countRuntime('historicalRuntime'),current:countRuntime('currentRuntime'),cases});
 }
 return {schemaVersion:1,officialP1Unique:143,p2Total:218,unassigned:data.unassigned,historicalDuplicateOwnership:data.historicalDuplicateOwnership,groups};
}
module.exports={currentQstIds,validateCurrentQst,buildCurrentQstReport};
