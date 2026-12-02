const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {probeOwnedProfile}=require('./authBrowserEndpoint.cjs');
function stopOwnedProfile(profileDir,owner){
  const fs=require('node:fs');
  const canonical=fs.realpathSync.native(profileDir),root=fs.realpathSync.native(path.resolve('playwright/profiles'))+path.sep;
  if(!canonical.toLowerCase().startsWith(root.toLowerCase())&&!require('./authVerifierRegistry.cjs').verifierProfile(profileDir))throw Error('Unapproved owned process profile.');
  const shell=path.join(process.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const raw=execFileSync(shell,['-NoProfile','-NonInteractive','-File',path.resolve(__dirname,'../scripts/auth-stop-owned-profile.ps1'),'-ProfileDirectory',profileDir,'-ExpectedPid',String(owner.pid),'-ExpectedCreation',owner.createdAt],{encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:32768});
  return JSON.parse(raw).closed===true;
}
async function closeOwnedAuthBrowser(browser,{profileDir,timeoutMs=15000,canClose=()=>true}={}, {platform=process.platform,probe=probeOwnedProfile,stop=stopOwnedProfile}={}){
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>60000)throw Error('Invalid auth close deadline.');
  const connected=()=>typeof browser.isConnected==='function'?browser.isConnected():true;
  if(!connected())return true;
  if(!await canClose())throw Object.assign(new Error('Active or unrelated browser page must be preserved.'),{code:'AUTH_BROWSER_HUMAN_PENDING'});
  let owner;
  if(profileDir&&platform==='win32'&&path.resolve(profileDir).toLowerCase().startsWith((path.resolve('playwright/profiles')+path.sep).toLowerCase())){
    const state=await probe(profileDir,{includeListeners:false});
    if((state?.known===true||state?.targetKnown===true)&&state.browsers?.length===1)owner=state.browsers[0];
  }
  let timer,disconnected;
  const closed=new Promise(resolve=>{disconnected=()=>resolve(true);browser.once?.('disconnected',disconnected);});
  try{
    const graceful=(async()=>{
      const session=await browser.newBrowserCDPSession();
      if(!await canClose()){await session.detach?.();throw Object.assign(new Error('Browser changed before close.'),{code:'AUTH_BROWSER_HUMAN_PENDING'});}
      try{await session.send('Browser.close');}catch(error){if(connected())throw error;}
      // Real Playwright supports the event; small dependency-injected adapters
      // may expose only the acknowledged protocol operation.
      if(!browser.once||!connected())return true;
      return closed;
    })();
    const result=await Promise.race([graceful.catch(error=>{if(error.code==='AUTH_BROWSER_HUMAN_PENDING')throw error;return false;}),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);})]);
    if(result)return true;
    // A timeout is not ownership. Revalidate the exact dedicated profile,
    // PID AND creation time before terminating its browser process family.
    if(owner&&Number.isInteger(owner.pid)&&typeof owner.createdAt==='string'){
      const current=await probe(profileDir,{includeListeners:false});
      const same=(current?.known===true||current?.targetKnown===true)&&current.browsers?.length===1&&current.browsers[0];
      if(same&&same.pid===owner.pid&&same.createdAt===owner.createdAt&&await canClose()&&await stop(profileDir,owner)){
        clearTimeout(timer);await Promise.race([closed,new Promise(resolve=>{timer=setTimeout(resolve,1000);})]);return true;
      }
    }
    throw Object.assign(new Error('Owned auth browser closure was not proven.'),{code:'AUTH_BROWSER_CLOSE_TIMEOUT'});
  }finally{clearTimeout(timer);browser.removeListener?.('disconnected',disconnected);}
}
async function disconnectAuthBrowser(browser,timeoutMs=5000){
  let timer;try{await Promise.race([Promise.resolve().then(()=>browser?.close()),new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs);})]);}finally{clearTimeout(timer);}
}
async function launchAuthVerifier(chromium,options){
  const server=await chromium.launchServer(options);
  const registration=require('./authVerifierRegistry.cjs').registerVerifier(server);
  let browser;
  try{browser=await chromium.connect(server.wsEndpoint(),{timeout:15000});}
  catch(error){try{await require('./eppSessionVerification.cjs').terminateOwnedVerifier(server);}finally{registration.release();}throw error;}
  return {browser,async close(){
    try{await disconnectAuthBrowser(browser);}finally{try{await require('./eppSessionVerification.cjs').terminateOwnedVerifier(server);}finally{registration.release();}}
  }};
}
async function boundedAuthCleanup(operation,timeoutMs=5000){
  let timer;try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('Auth cleanup deadline exceeded.'),{code:'AUTH_CLEANUP_TIMEOUT'})),timeoutMs);})]);}finally{clearTimeout(timer);}
}
module.exports={closeOwnedAuthBrowser,disconnectAuthBrowser,launchAuthVerifier,stopOwnedProfile,boundedAuthCleanup};
