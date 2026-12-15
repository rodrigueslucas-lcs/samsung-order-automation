const path=require('node:path'),{spawn}=require('node:child_process');

function ensurePaypalSandboxBuyer({launch=spawn,environment=process.env,onProgress=message=>console.log(message)}={}){
 return new Promise((resolve,reject)=>{
  // Passwords, buyer identity and session URLs are never process arguments.
  const child=launch(process.execPath,[path.resolve('scripts/paypal-sandbox-session.cjs')],{env:{...environment,DEBUG:'',PWDEBUG:'0'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let ready=false,buffer='';
  child.stdout.on('data',chunk=>{
   buffer+=chunk.toString();const lines=buffer.split(/\r?\n/);buffer=lines.pop();
   for(const line of lines){
    if(line==='PAYPAL_BUYER_AUTH_READY')ready=true;
    if(['PAYPAL_BUYER_AUTH_READY','PAYPAL_BUYER_HUMAN_REQUIRED'].includes(line))onProgress(line);
   }
  });
  // Never forward raw browser errors: locator errors can contain input data.
  child.stderr.resume();
  child.once('error',()=>reject(Error('PAYPAL_BUYER_AUTH_PROCESS_UNAVAILABLE')));
  child.once('close',code=>code===0&&ready?resolve({provider:'PAYPAL_SANDBOX',ready:true}):reject(Error('PAYPAL_BUYER_AUTH_NOT_READY_NO_ORDER_SUBMITTED')));
 });
}
module.exports={ensurePaypalSandboxBuyer};
