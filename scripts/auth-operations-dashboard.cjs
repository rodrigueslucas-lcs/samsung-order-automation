const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readCycles, dataDirectory, activity: safeActivity, SLOTS } = require('../utils/authOperationsStore.cjs');
const { readScheduler } = require('../utils/authOperationsScheduler.cjs');
const { jenkinsBuildsIdle } = require('../utils/authJenkinsActivity.cjs');
const { publisherEnvironment } = require('../utils/jenkinsPublisherConfig.cjs');
const { buildModel, legacyCycles } = require('../reporting/auth-operations/model.cjs');
const { render } = require('../reporting/auth-operations/render.cjs');
const { writeJsonAtomically } = require('../utils/atomicJson');
const {eppView}=require('../reporting/auth-operations/epp.cjs');
const {configuredReport}=require('../utils/authOperationsReport.cjs');

function parseArgs(argv) {
  const result = {environment:'S2',sourceRoot:process.cwd(),output:null,refreshUrl:''};
  for (const arg of argv) {
    if(arg.startsWith('--environment=')) result.environment=arg.slice(14).toUpperCase();
    else if(arg.startsWith('--source-root=')) result.sourceRoot=path.resolve(arg.slice(14));
    else if(arg.startsWith('--output=')) result.output=path.resolve(arg.slice(9));
    else if(arg.startsWith('--refresh-url=')) result.refreshUrl=arg.slice(14);
    else throw new Error('Unsupported dashboard argument.');
  }
  if(!['S1','S2'].includes(result.environment)) throw new Error('Dashboard requires S1 or S2.');
  result.output ||= path.resolve('test-results/auth-operations',result.environment.toLowerCase());
  return result;
}
async function atomicText(file,text) {
  const temporary=file+'.tmp-'+crypto.randomUUID();
  try {
    fs.writeFileSync(temporary,text,{encoding:'utf8',mode:0o600});
    for(let attempt=0;;attempt++) {
      try {fs.renameSync(temporary,file);break;}
      catch(error) {if(!['EBUSY','EPERM','EACCES'].includes(error.code)||attempt===6)throw error;await new Promise(resolve=>setTimeout(resolve,25*(2**attempt)));}
    }
  } finally {fs.rmSync(temporary,{force:true});}
}
function readMetadata(file) {
  try {if(fs.statSync(file).size>1048576)return null;return JSON.parse(fs.readFileSync(file,'utf8'));} catch{return null;}
}
// Standalone verifiers do not write regional summaries. Read only their receipt
// and stat the matching pair. Never load browser storage into the dashboard.
function verificationReceipts(sourceRoot, environment) {
  const hostname = environment === 'S2' ? 'stg2.shop.samsung.com' : 'stg.shop.samsung.com';
  const receipts = [];
  for (const [market, slots] of Object.entries(SLOTS)) for (const slot of slots) {
    const prefix = path.join(sourceRoot, 'playwright/.auth', market+'-'+environment.toLowerCase()+(slot==='second'?'-second':''));
    const marker = readMetadata(prefix+'-verified.json');
    if (marker?.environment !== environment || marker.hostname !== hostname) continue;
    // Legacy PE primary and CO receipts can omit the slot.
    if ((marker.slot !== undefined || market==='mx' || market==='cl' || (market==='pe' && slot==='second')) && marker.slot !== slot) continue;
    const matches = (suffix, mtime) => {
      const stat = fs.lstatSync(prefix+suffix);
      return stat.isFile() && stat.mtimeMs === mtime;
    };
    try {
      if (matches('-user.json',marker.authStateMtimeMs) && matches('-session-storage.json',marker.sessionStorageMtimeMs)
          && typeof marker.verifiedAt === 'string' && Number.isFinite(Date.parse(marker.verifiedAt))) {
        receipts.push({market, slot, environment, at:new Date(marker.verifiedAt).toISOString()});
      }
    } catch { /* Missing or being replaced. A receipt alone proves nothing. */ }
  }
  return receipts;
}
async function main({argv=process.argv.slice(2),env=process.env,read=readCycles,scheduler=readScheduler,activity=jenkinsBuildsIdle,now=Date.now,log=console.log}={}) {
  const args=parseArgs(argv), suffix=args.environment.toLowerCase();
  const stored=read({directory:dataDirectory(env),environment:args.environment});
  const root=path.resolve(args.sourceRoot,'test-results');
  const legacy=legacyCycles({
    keepalive:stored.cycles.length?null:readMetadata(path.join(root,'auth-keepalive',`last-cycle-${suffix}.json`)),
    regional:['primary','second'].map(slot=>readMetadata(path.join(root,'auth-refresh',`regional-${suffix}-${slot}-jenkins-summary.json`))),
  });
  // Display navigation is independent of the credential-bearing API origin.
  // A LAN dashboard must not weaken the publisher's HTTPS/loopback policy.
  const localDisplay=readMetadata(path.resolve(args.sourceRoot,'playwright/.auth/jenkins-publisher.local.json'));
  let buildActivity={known:false,active:[],queued:[]},refreshOrigin=env.AUTH_OPERATIONS_REFRESH_ORIGIN||localDisplay?.dashboardOrigin||'';
  try {
    const configured=publisherEnvironment(env,{readFile:()=>fs.readFileSync(path.resolve(args.sourceRoot,'playwright/.auth/jenkins-publisher.local.json'),'utf8')});
    if(!refreshOrigin&&configured.JENKINS_URL)refreshOrigin=new URL(configured.JENKINS_URL).origin;
    buildActivity=safeActivity(await activity(configured));
  } catch { /* Unavailable metadata is displayed as unknown, never as idle. */ }
  const model=buildModel({cycles:[...stored.cycles,...legacy],verificationReceipts:verificationReceipts(args.sourceRoot,args.environment),scheduler:scheduler(args.environment,{env,now:now()}),activity:buildActivity,corrupt:stored.corrupt,environment:args.environment,now:now()});
  const eppViews=['S1','S2'].map(environment=>{
    const programs=['MX','PE','CO','CL'].flatMap(market=>require('../config/markets/epp').getEppPrograms(market,environment).map(program=>({market,program,key:market+':'+program.id,directory:path.resolve(args.sourceRoot,'playwright/.auth/epp',environment.toLowerCase(),market.toLowerCase(),...(program.legacy?[]:['programs',program.id]))})));
    const metadata=Object.fromEntries(programs.map(p=>[p.key,readMetadata(path.join(p.directory,'identity.json'))]));
    const observations=Object.fromEntries(programs.map(p=>[p.key,readMetadata(path.join(p.directory,'program-observation.json'))]));
    const maintenance=Object.fromEntries(programs.map(p=>{const file=path.join(p.directory,'keepalive.json');const data=readMetadata(file);let observedAt=null;try{observedAt=fs.statSync(file).mtime.toISOString();}catch{}return[p.key,data?{human:data.human===true,blockedReason:typeof data.blockedReason==='string'?data.blockedReason:null,observedAt}:null];}));
    return eppView(readMetadata(path.join(root,'auth-keepalive',`epp-last-cycle-${environment.toLowerCase()}-primary.json`)),environment,now(),metadata,maintenance,observations);
  });
  model.epp={generatedAt:eppViews.map(v=>v.generatedAt).filter(Boolean).sort().at(-1)||null,sessions:eppViews.flatMap(v=>v.sessions.filter(r=>r.environment===args.environment||r.observed))};
  model.eppScheduler=scheduler(args.environment,{env,now:now(),scope:'EPP'});
  // The task exposes regional activity, not a reliable active programme step.
  // Render the regional operation separately rather than marking every programme active.
  const html=render(model,{refreshUrl:args.refreshUrl,refreshOrigin});
  fs.mkdirSync(args.output,{recursive:true});
  await atomicText(path.join(args.output,'styles.css'),fs.readFileSync(path.resolve(__dirname,'../reporting/auth-operations/styles.css'),'utf8'));
  await atomicText(path.join(args.output,'countdown.js'),fs.readFileSync(path.resolve(__dirname,'../reporting/auth-operations/countdown.js'),'utf8'));
  writeJsonAtomically(path.join(args.output,'state.json'),model);
  writeJsonAtomically(path.join(args.output,'metrics.json'),{environment:model.environment,generatedAt:model.generatedAt,metrics:model.metrics});
  writeJsonAtomically(path.join(args.output,'events.json'),{environment:model.environment,generatedAt:model.generatedAt,events:model.timeline});
  await atomicText(path.join(args.output,'index.html'),html);
  const mirror=args.environment==='S2'?configuredReport(args.sourceRoot):null;
  if(mirror){
    // Current job-level report only. Historical build reports are never changed.
    // Refresh only the signed report document; preserve the last good UI on expiry.
    for(const file of ['styles.css','countdown.js'])await atomicText(path.join(mirror,file),fs.readFileSync(path.join(args.output,file),'utf8'));
    await atomicText(path.join(mirror,'index.html'),render(model,{refreshOrigin}));
  }
  log(`[auth:operations] ${args.environment}: Base Store rows=${model.sessions.length}; EPP rows=${model.epp.sessions.length}; scheduler=${model.scheduler.status}; Base Store human gates=${model.attention.length}. Read-only; no auth operation ran.`);
  return model;
}
if(require.main===module)main().catch(()=>{console.error('[auth:operations] Report unavailable; authentication was not changed.');process.exitCode=1;});
module.exports={main,parseArgs,readMetadata,atomicText,verificationReceipts};
