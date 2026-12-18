const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
test('CO S2 preflights WMC for the full lane and only the two dependent targeted cases',()=>{
 const pipeline=fs.readFileSync('Jenkinsfile','utf8');
 const stage=pipeline.slice(pipeline.indexOf("stage('07 · PreQA2 CDP Preflight')"),pipeline.indexOf("stage('08 · Official P1')"));
 assert.ok(stage.includes("params.ENVIRONMENT != 'S2' || params.TEST_SUITE != 'official-p1'"));
 assert.ok(stage.includes("if (params.MARKET == 'MX') return true"));
 assert.ok(stage.includes("params.MARKET == 'CO' && (!params.P1_TARGET_IDS?.trim() ||"));
 assert.ok(stage.includes("any { it in ['SAM-24875', 'SAM-24879'] }"));
 assert.ok(stage.includes('PREQA2_MARKET = "${params.MARKET}"'));
 assert.equal(stage.match(/node scripts\/preqa2-cdp-preflight\.cjs/g)?.length,2);
 assert.ok(stage.includes("env.PREQA2_PREFLIGHT_FAILED = '1'"));
});
test('CL, CO and MX full S2 P1 campaigns have reporting time without extending targeted or EPP runs',()=>{
 const pipeline=fs.readFileSync('Jenkinsfile','utf8');
 assert.ok(pipeline.includes("timeout(time: (params.MARKET == 'MX' || params.MARKET == 'CO' || params.MARKET == 'CL') && params.ENVIRONMENT == 'S2' && params.TEST_SUITE == 'official-p1' && !params.P1_TARGET_IDS?.trim() ? 120 : 75, unit: 'MINUTES')"));
 assert.ok(fs.readFileSync('Jenkinsfile.epp','utf8').includes("timeout(time: 75, unit: 'MINUTES')"));
});
