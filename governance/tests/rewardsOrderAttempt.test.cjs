const {test}=require('node:test'),assert=require('node:assert/strict');const api=require('../../utils/rewardsOrderAttempt.cjs');
function memory(){const files=new Map();return{files,existsSync:p=>files.has(p),readFileSync:p=>files.get(p),mkdirSync(){},writeFileSync(p,v,o){if(o?.flag==='wx'&&files.has(p))throw Object.assign(Error(),{code:'EEXIST'});files.set(p,v);}};}
const page=m=>({url:()=>`https://stg2.shop.samsung.com/${m.toLowerCase()}/checkout/one?step=CHECKOUT_STEP_PAYMENT`});const env={ALLOW_PAYMENT_SUBMIT:'1',ALLOW_REWARDS_REDEEM:'1'};
for(const [market,amount]of [['CO',1],['CL',50]])test(market+' keeps one durable minimum-only attempt through redemption, card submit, own order and confirmation',()=>{const io=memory(),a=api.beginRewardsOrderAttempt(page(market),market,{io,env});assert.throws(()=>api.assertRewardsOrderAvailable(market,'S2',{io}),/AMBIGUOUS/);assert.throws(()=>a.submitting(),/REDEMPTION_MUST/);a.redeemed({balanceBefore:1000,balanceAfter:1000-amount,remainingBefore:2000,remainingAfter:2000-amount});a.submitting();assert.throws(()=>a.observe('MX261209-12345678'),/CAUSAL_ORDER/);const code=market+'261209-12345678';a.observe(code);a.confirm(code);assert.throws(()=>api.assertRewardsOrderAvailable(market,'S2',{io}),/ALREADY_CONSUMED/);assert.equal(io.files.size,1);assert.equal(JSON.parse([...io.files.values()][0]).status,'CONFIRMED');});
test('Production, other scope and either missing financial opt-in cannot write an attempt',()=>{for(const options of [{env:{}},{env:{ALLOW_PAYMENT_SUBMIT:'1'}},{env:{ALLOW_REWARDS_REDEEM:'1'}}]){const io=memory();assert.throws(()=>api.beginRewardsOrderAttempt(page('CL'),'CL',{io,...options}));assert.equal(io.files.size,0);}assert.throws(()=>api.assertRewardsOrderAvailable('MX','S2'),/APPROVED/);assert.throws(()=>api.assertRewardsOrderAvailable('CO','S1'),/APPROVED/);const io=memory();assert.throws(()=>api.beginRewardsOrderAttempt({url:()=>page('CL').url().replace('stg2.shop','www')},'CL',{io,env}),/APPROVED/);assert.equal(io.files.size,0);});
test('all-points, wrong remainder or balance proof is rejected and an unresolved attempt remains blocked',()=>{for(const proof of [{balanceBefore:50,balanceAfter:0,remainingBefore:100,remainingAfter:50},{balanceBefore:100,balanceAfter:50,remainingBefore:100,remainingAfter:49},{balanceBefore:100,balanceAfter:49,remainingBefore:100,remainingAfter:50}]){const io=memory(),a=api.beginRewardsOrderAttempt(page('CL'),'CL',{io,env});assert.throws(()=>a.redeemed(proof),/PROOF_REQUIRED/);assert.throws(()=>a.submitting(),/REDEMPTION_MUST/);assert.throws(()=>api.beginRewardsOrderAttempt(page('CL'),'CL',{io,env}),/AMBIGUOUS/);}});
for(const [market,amount]of [['CO',1],['CL',50]])test(market+' resumes only a proven pre-card redemption without another journal or financial write',()=>{const io=memory(),a=api.beginRewardsOrderAttempt(page(market),market,{io,env});const proof={balanceBefore:1000,balanceAfter:1000-amount,remainingBefore:2000,remainingAfter:2000-amount};a.redeemed(proof);const before=[...io.files.values()][0];const resumed=api.resumeRedeemedRewardsAttempt(page(market),market,proof,{io,env});assert.equal([...io.files.values()][0],before);assert.equal(io.files.size,1);assert.throws(()=>resumed.redeemed(proof),/PROOF_REQUIRED/);resumed.submitting();assert.throws(()=>api.resumeRedeemedRewardsAttempt(page(market),market,proof,{io,env}),/RESUME_PROOF/);assert.throws(()=>api.beginRewardsOrderAttempt(page(market),market,{io,env}),/AMBIGUOUS/);});
test('resume refuses changed balances, no opt-in, another route and an observed order without modifying the journal',()=>{const io=memory(),a=api.beginRewardsOrderAttempt(page('CO'),'CO',{io,env});const proof={balanceBefore:100,balanceAfter:99,remainingBefore:200,remainingAfter:199};a.redeemed(proof);const before=[...io.files.values()][0];for(const next of [{...proof,balanceAfter:98},{...proof,remainingAfter:198},{}])assert.throws(()=>api.resumeRedeemedRewardsAttempt(page('CO'),'CO',next,{io,env}),/RESUME_PROOF/);assert.throws(()=>api.resumeRedeemedRewardsAttempt(page('CO'),'CO',proof,{io,env:{}}));assert.throws(()=>api.resumeRedeemedRewardsAttempt({url:()=> 'https://stg2.shop.samsung.com/co/cart'},'CO',proof,{io,env}),/APPROVED/);assert.equal([...io.files.values()][0],before);a.submitting();a.observe('CO261210-12345678');assert.throws(()=>api.resumeRedeemedRewardsAttempt(page('CO'),'CO',proof,{io,env}),/RESUME_PROOF/);});
test('confirmed attempts stop before cart, unresolved ones still throw, a fresh runner checks opt-in',()=>{
 const io=memory();
 assert.equal(api.confirmedAttempt('CO','S2',{io}),false);
 const a=api.beginRewardsOrderAttempt(page('CO'),'CO',{io,env});
 assert.throws(()=>api.confirmedAttempt('CO','S2',{io}),/AMBIGUOUS/);
 a.redeemed({balanceBefore:20,balanceAfter:19,remainingBefore:200,remainingAfter:199});
 a.submitting();a.observe('CO261210-12345678');a.confirm('CO261210-12345678');
 assert.equal(api.confirmedAttempt('CO','S2',{io}),true);
 assert.equal(api.previousControlledOrder('CO','S2',env),null);
 assert.throws(()=>api.previousControlledOrder('CL','S1',{}),/SCOPE/);
});

test('CO follow-up requires the exact consumed grant, isolated target and all three opt-ins',()=>{
 const io=memory(),approved={...env,ALLOW_ORDER_SUBMIT:'1',TEST_MARKET:'CO',TEST_STORE:'BASE_STORE',CO_QST_TARGET_IDS:'SAM-24915',CO_QST_ENVIRONMENT:'S2',CO_REWARDS_AFTER_ORDER:'CO261210-12345678'};
 const attempt=()=>api.beginCoFollowup(page('CO'),{io,env:approved});
 assert.throws(attempt,/PRIOR_CONFIRMATION/);
 const original=api.beginRewardsOrderAttempt(page('CO'),'CO',{io,env});
 assert.throws(attempt,/AMBIGUOUS/);
 original.redeemed({balanceBefore:10,balanceAfter:9,remainingBefore:200,remainingAfter:199});
 original.submitting();original.observe(approved.CO_REWARDS_AFTER_ORDER);original.confirm(approved.CO_REWARDS_AFTER_ORDER);
 const first=[...io.files.values()][0];
 for(const key of Object.keys(approved))assert.throws(()=>api.coFollowup({io,env:{...approved,[key]:''}}));
 assert.throws(()=>api.coFollowup({io,env:{...approved,CO_REWARDS_AFTER_ORDER:'CO261210-12345679'}}),/PRIOR_CONFIRMATION/);
 assert.throws(()=>api.beginCoFollowup(page('CL'),{io,env:approved}),/APPROVED/);
 const next=attempt();assert.throws(attempt,/NO_RETRY/);
 next.redeemed({balanceBefore:10,balanceAfter:9,remainingBefore:200,remainingAfter:199});
 const at=JSON.parse([...io.files.values()][1]).at;
 const resume={balanceBefore:10,balanceAfter:9,remainingBefore:200,remainingAfter:199};
 const resumeEnv={...approved,CO_REWARDS_RESUME_AT:at};
 const resumeOnce=()=>api.beginCoFollowup(page('CO'),{io,env:resumeEnv,resume});
 assert.throws(()=>api.beginCoFollowup(page('CO'),{io,env:resumeEnv}),/RESUME_MISMATCH/);
 assert.throws(()=>api.beginCoFollowup(page('CO'),{io,env:resumeEnv,resume:{...resume,balanceAfter:8}}),/RESUME_MISMATCH/);
 const resumed=resumeOnce();
 resumed.submitting();assert.throws(resumeOnce,/NO_RETRY/);
 resumed.observe('CO261217-12345679');resumed.confirm('CO261217-12345679');
 assert.throws(resumeOnce,/NO_RETRY/);
 assert.throws(attempt,/NO_RETRY/);
 assert.equal(io.files.size,2);assert.equal([...io.files.values()][0],first);
});

test('CL grants only one 50 CLP redemption after a confirmed exact prior order',()=>{
 const io=memory(), prior='CL261210-12345678_7';
 const scoped={...env,ALLOW_ORDER_SUBMIT:'1',CL_QST_TARGET_IDS:'SAM-24825',CL_QST_ENVIRONMENT:'S2',
   TEST_MARKET:'CL',TEST_STORE:'BASE_STORE',CL_REWARDS_AFTER_ORDER:prior};
 const run=(override={},site='CL')=>api.beginClFollowup(page(site),{io,env:{...scoped,...override},sku:'SKU',cartCode:'cart',before:{balance:500,remaining:2000}});
 assert.throws(()=>run(),/PRIOR_CONFIRMATION/);
 const first=api.beginRewardsOrderAttempt(page('CL'),'CL',{io,env});
 const proof={balanceBefore:500,balanceAfter:450,remainingBefore:2000,remainingAfter:1950};
 first.redeemed(proof);first.submitting();first.observe(prior);
 assert.throws(()=>run(),/AMBIGUOUS/);
 first.confirm(prior);
 const original=[...io.files.values()][0];
 for(const key of Object.keys(scoped))assert.throws(()=>run({[key]:'0'}));
 assert.throws(()=>run({CL_REWARDS_AFTER_ORDER:prior+'_8'}));
 assert.throws(()=>run({CL_REWARDS_AFTER_ORDER:prior.slice(0,-1)+'8'}),/PRIOR_CONFIRMATION/);
 assert.throws(()=>run({},'CO'),/APPROVED_S2/);
 assert.equal(io.files.size,1);
 const attempt=run();
 assert.throws(()=>run(),/NO_RETRY/);
 assert.throws(()=>attempt.redeemed({...proof,balanceAfter:449}),/MINIMUM/);
 attempt.redeemed(proof);attempt.submitting();
 assert.throws(()=>run(),/NO_RETRY/);
 assert.equal(io.files.size,2);assert.equal([...io.files.values()][0],original);
});
