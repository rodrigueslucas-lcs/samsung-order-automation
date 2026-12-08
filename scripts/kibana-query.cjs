const fs=require('node:fs');const path=require('node:path');
const session=require('../utils/kibanaSession.cjs');const query=require('../utils/kibanaQuery.cjs');
async function main(){
  const keys={'--market':'market','--from':'from','--to':'to','--order':'order','--log-id':'logId','--correlation':'correlation','--payment-mode':'paymentMode','--logger':'logger','--message':'message','--exception':'exception','--level':'level','--build':'build','--site':'site'};
  const options={};const args=process.argv.slice(2);
  for(let i=0;i<args.length;i++){const key=keys[args[i]];if(!key||options[key]!==undefined||!args[i+1]||args[i+1].startsWith('--'))throw Error('KIBANA_QUERY_ARGUMENT_INVALID');options[key]=args[++i];}
  const config=session.configuration();options.environment=config.environment;
  // Validate before connecting; actual field availability is proved below.
  query.queryPlan({...options,fieldsAvailable:['@timestamp',...Object.values(query.fields)]});
  const release=session.claimOperation(config);let browser;
  try{
    browser=await session.connect(config);const context=browser.contexts()[0];
    const page=context.pages().find(p=>new URL(p.url()).origin===config.origin);
    if(!page||(await session.inspect(page,config)).status!=='READY')throw Error('KIBANA_SESSION_NOT_READY');
    const pending=page.waitForRequest(r=>new URL(r.url()).origin===config.origin&&new URL(r.url()).pathname===query.endpoint&&r.method()==='POST',{timeout:30000});pending.catch(()=>{});
    await page.locator('[data-test-subj="querySubmitButton"]').click();const native=await pending;
    const sample=await query.executeRead(page,config,native,native.postDataJSON().params);
    options.fieldsAvailable=query.observedFields(sample);
    const result=await query.queryExecution(page,config,native,options);
    console.log(JSON.stringify(result));
    if(process.env.SMB_EVIDENCE_DIR){fs.mkdirSync(process.env.SMB_EVIDENCE_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SMB_EVIDENCE_DIR,`kibana-query-${Date.now()}.json`),JSON.stringify({...result,observedAt:new Date().toISOString()},null,2));}
    if(result.status==='NO_EXECUTION_LOGS')process.exitCode=2;
    if(result.status==='MATCHING_EXCEPTION_OBSERVED')process.exitCode=3;
  }finally{try{await browser?.close()}finally{release()}}
}
main().catch(error=>{console.error(/^KIBANA_[A-Z_]+/.exec(error.message)?.[0]||'KIBANA_QUERY_UNPROVEN');process.exitCode=1});
