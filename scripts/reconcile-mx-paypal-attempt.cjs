const guard=require('../utils/mxPaypalOrderAttempt.cjs');
const config={environment:'S2',baseUrl:new URL('https://stg2.shop.samsung.com/mx/')};
const args=process.argv.slice(2);
const value=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
try{
 if(args.length===1&&args[0]==='--status'){
  console.log(JSON.stringify(guard.attemptStatus(config),null,2));
 }else if(args[0]==='--reconcile-unapproved'){
  const outcome=guard.reconcileUnapproved(config,{
   at:value('--attempt-at'),providerEvidence:value('--provider-evidence'),commerceEvidence:value('--commerce-evidence'),
   noActiveRun:args.includes('--confirm-no-active-run'),providerTerminalUnpaid:args.includes('--confirm-provider-terminal-unpaid'),
   commerceNoFinalOrder:args.includes('--confirm-commerce-no-final-order')
  });
  console.log(JSON.stringify(outcome,null,2));
 }else{
  console.error('Use --status. Reconciliation requires independently verified evidence, the exact attempt timestamp and explicit operator attestations. See docs/QST_CONTINUATION_2026-12-15.md.');
  process.exitCode=2;
 }
}catch(error){
 console.error(guard.isAttemptBlocked(error)?error.message:/^PAYPAL_[A-Z_]+$/.test(error.message)?error.message:'PAYPAL_JOURNAL_OPERATION_FAILED');
 process.exitCode=2;
}
