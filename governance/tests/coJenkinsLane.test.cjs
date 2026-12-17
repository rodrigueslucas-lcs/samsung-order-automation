const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
test('CO and MX full S2 P1 campaigns have reporting time without extending targeted or EPP runs',()=>{
 const pipeline=fs.readFileSync('Jenkinsfile','utf8');
 assert.ok(pipeline.includes("timeout(time: (params.MARKET == 'MX' || params.MARKET == 'CO') && params.ENVIRONMENT == 'S2' && params.TEST_SUITE == 'official-p1' && !params.P1_TARGET_IDS?.trim() ? 120 : 75, unit: 'MINUTES')"));
 assert.ok(fs.readFileSync('Jenkinsfile.epp','utf8').includes("timeout(time: 75, unit: 'MINUTES')"));
});
