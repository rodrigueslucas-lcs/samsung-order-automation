const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { journal } = require('../../utils/localSamOrder.cjs');
const rewards = require('../../utils/rewardsOrderAttempt.cjs');
const fresh = (id, env={}) => plan(['sam',id,'--env=S2','--new-order','--headed'],env).env;

test('local S2 order authorization is single-case and process scoped',()=>{
  const id='SAM-25004';
  for(const args of [['sam',id],['sam',id,'--env=S1'],['sam','SAM-25021','--env=S2'],
    ['qst','--market=mx','--env=S2'],['sam','SAM-24924','--env=S2']])
    assert.throws(()=>plan([...args,'--new-order'],{}),/New order/);
  assert.throws(()=>fresh(id,{BUILD_TAG:'jenkins-ci'}),/New order/);
  const first=fresh(id,{ALLOW_PROFILE_WRITE:'1',ALLOW_REWARDS_REDEEM:'1'});
  assert.equal(first.ALLOW_PROFILE_WRITE,'0');
  assert.equal(first.ALLOW_REWARDS_REDEEM,'0');
  const list=plan(['sam',id,'--env=S2','--new-order','--list'],first);
  assert.equal(list.env.ALLOW_PAYMENT_SUBMIT,'0');
  assert.equal(list.env.LOCAL_SAM_ORDER_RUN,undefined);
  assert.equal(plan(['sam',id],{LOCAL_SAM_ORDER_RUN:first.LOCAL_SAM_ORDER_RUN}).env.LOCAL_SAM_ORDER_RUN,undefined);
  assert.throws(()=>journal('hold.json','PE','S2',id,first),/SCOPE/);
  assert.throws(()=>journal('hold.json','MX','S2','SAM-25005',first),/SCOPE/);
  for (const key of ['JENKINS_URL','BUILD_TAG','JENKINS_HOME']) assert.throws(()=>fresh(id,{[key]:'ci'}));
});

test('separate commands preserve retained PE, MX, CO and CL journals. Same execution keeps one path',()=>{
  for(const [market,id] of [['PE','SAM-25096'],['PE','SAM-25097'],['CO','SAM-24912'],['MX','SAM-25004'],['CL','SAM-24823'],['CO','SAM-24913']]){
    const a=fresh(id), b=fresh(id);
    const file=env=>journal('hold.json',market,'S2',id,env);
    assert.equal(file({}),'hold.json');
    assert.equal(file(a),file({...a}));
    assert.notEqual(file(a),file(b));
    assert.match(file(a),/^hold-local-.*\.json$/);
    const cfg={environment:'S2',baseUrl:'https://stg2.shop.samsung.com/'+market.toLowerCase()+'/'};
    if(market==='PE')assert.ok(require('../../utils/peCardOrderAttempt.cjs').scope(cfg,id,a).includes(a.LOCAL_SAM_ORDER_RUN));
    if(market==='MX')assert.ok(require('../../utils/mxPaypalOrderAttempt.cjs').attemptPath(cfg,a).includes(a.LOCAL_SAM_ORDER_RUN));
  }
});
test('each Rewards order gets its own journal and cannot start twice or reuse resume credentials',()=>{
  for(const [id,follow,points] of [['SAM-24915',rewards.coFollowup,1],['SAM-24825',rewards.clFollowup,50]]){
    const env=fresh(id,{CO_REWARDS_RESUME_AT:'old'});
    assert.equal(env.CO_REWARDS_RESUME_AT,undefined);
    const first=follow({env});
    assert.equal(first.s.amount,points);
    assert.notEqual(first.file,follow({env:fresh(id)}).file);
    assert.throws(()=>follow({env,io:{existsSync:file=>file===first.file}}),/ALREADY_STARTED/);
    assert.throws(()=>follow({env:{...env,ALLOW_REWARDS_REDEEM:'0'}}));
  }
});
