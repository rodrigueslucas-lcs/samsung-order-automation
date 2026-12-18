const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {probeOwnedProfile}=require('./authBrowserEndpoint.cjs');
const directory=()=>path.resolve('playwright/.auth/.owned-verifiers');
function verifierProfile(value){
  if(typeof value!=='string')return false;
  const canonical=p=>{try{return fs.realpathSync.native(p);}catch{return path.join(fs.realpathSync.native(path.dirname(p)),path.basename(p));}};
  let p,base;try{p=canonical(path.resolve(value));base=canonical(path.resolve(os.tmpdir()))+path.sep;}catch{return false;}
  return p.toLowerCase().startsWith(base.toLowerCase())&&/^playwright_chromiumdev_profile-[a-zA-Z0-9]+$/.test(path.basename(p));
}
function registerVerifier(server,{platform=process.platform,probe=probeOwnedProfile,folder=directory(),pid=process.pid}={}){
  try {
  const child=server.process?.();
  const profile=child?.spawnargs?.find(x=>x.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length);
  if(platform!=='win32'||!child||!verifierProfile(profile))return{registered:false,release(){}};
  const state=probe(profile,{includeListeners:false,ownerPid:pid});
  const owned=(state?.known===true||state?.targetKnown===true)&&state.browsers?.length===1&&state.browsers[0];
  if(!owned||owned.pid!==child.pid||!state.owner?.createdAt)return{registered:false,release(){}};
  fs.mkdirSync(folder,{recursive:true});const file=path.join(folder,crypto.randomUUID()+'.json');
  fs.writeFileSync(file,JSON.stringify({schema:1,profile,pid:owned.pid,createdAt:owned.createdAt,ownerPid:pid,ownerCreatedAt:state.owner.createdAt}),{flag:'wx',mode:0o600});
  return{registered:true,release(){if(child.exitCode!=null||child.signalCode!=null)fs.rmSync(file,{force:true});}};
  } catch {return{registered:false,release(){}};}
}
async function reapOrphanedVerifiers({platform=process.platform,folder=directory(),probe=probeOwnedProfile,stop=(...args)=>require('./authBrowserTermination.cjs').stopOwnedProfile(...args)}={}){
  const result={tracked:0,active:0,closed:0,absent:0,unproven:0};
  if(platform!=='win32'||!fs.existsSync(folder))return result;
  for(const name of fs.readdirSync(folder).filter(n=>/^[a-f0-9-]+\.json$/.test(n))){
    const file=path.join(folder,name);let release;
    try{release=require('./authMarketLease.cjs').acquireMarketLease('mx','S1',{directory:path.join(folder,'.cleanup',name),env:{}});}catch{continue;}
    try{
      let journal;
      try { journal=fs.readFileSync(file,'utf8'); }
      catch(error) {
        // The owning verifier releases its journal on exit, independently of
        // this directory scan. Only a missing entry at read time is benign.
        if(error.code!=='ENOENT')throw error;
        result.absent++;
        continue;
      }
      const item=JSON.parse(journal);result.tracked++;
      if(item.schema!==1||!verifierProfile(item.profile)||!Number.isInteger(item.pid)||!Number.isInteger(item.ownerPid)||item.pid<1||item.ownerPid<1||!Number.isFinite(Date.parse(item.createdAt))||!Number.isFinite(Date.parse(item.ownerCreatedAt))){result.unproven++;continue;}
      const state=await probe(item.profile,{includeListeners:false,ownerPid:item.ownerPid});
      if((state?.known!==true&&!(state?.targetKnown===true&&state.browsers?.length===1))||!Array.isArray(state.browsers)){result.unproven++;continue;}
      // A living controller with the same OS creation time owns its verifier.
      if(state.owner?.createdAt===item.ownerCreatedAt){result.active++;continue;}
      if(!state.browsers.length){fs.rmSync(file,{force:true});result.absent++;continue;}
      const current=state.browsers.length===1&&state.browsers[0];
      if(!current||current.pid!==item.pid||current.createdAt!==item.createdAt){result.unproven++;continue;}
      if(await stop(item.profile,current)){fs.rmSync(file,{force:true});result.closed++;}else result.unproven++;
    }catch{result.unproven++;}
    finally{release();}
  }
  return result;
}
module.exports={registerVerifier,reapOrphanedVerifiers,verifierProfile};
