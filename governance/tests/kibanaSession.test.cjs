const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const session = require('../../utils/kibanaSession.cjs');
const { loadKibanaPassword } = require('../../utils/kibanaCredentials.cjs');
const url = 'https://dashboards-sf-synthetic.cls-10.cloud.logs.services.eu10.hana.ondemand.com/app/discover';
const config = () => session.configuration({ KIBANA_URL: url, KIBANA_ENVIRONMENT: 'S2' });

test('Kibana binds an explicit staging identity to its own loopback endpoint/profile, never PreQA2', () => {
  const c = config(); assert.equal(c.environment, 'S2'); assert.equal(c.endpoint, 'http://127.0.0.1:9224');
  assert.match(c.profileDir, /kibana-profile$/); assert.equal(c.keepAliveAllowed, false);
  for (const value of ['http://example.com',url.replace('https://','https://user:secret@'),url.replace('.hana.', '.hana.attacker.')]) {
    assert.throws(() => session.configuration({ KIBANA_URL: value, KIBANA_ENVIRONMENT: 'S2' }));
  }
  assert.throws(() => session.configuration({ KIBANA_URL: url, KIBANA_ENVIRONMENT: 'PROD' }));
});

function page({ host = new URL(url).hostname, query = true, table = true, hits = true, tenant = false } = {}) {
  return { url: () => 'https://' + host + '/app/data-explorer/discover',
    locator: value => ({ isVisible: async () => value.includes('queryInput') ? query : value.includes('discoverTable') ? table : hits }),
    getByRole: () => ({ isVisible: async () => tenant }) };
}
test('READY needs the exact approved tenant and three native Discover controls; matching URL or login alone is insufficient', async () => {
  assert.equal((await session.inspect(page(),config())).status,'READY');
  for (const options of [{query:false},{table:false},{hits:false},{tenant:true}]) assert.notEqual((await session.inspect(page(options),config())).status,'READY');
  assert.equal((await session.inspect(page({host:'ycloud.accounts.ondemand.com'}),config())).status,'HUMAN_REQUIRED');
  assert.equal((await session.inspect(page({host:new URL(url).hostname.replace('synthetic','other')}),config())).status,'UNPROVEN_REDIRECT');
});
test('TOTP selection is confined to the observed SAP provider and never reads or submits an MFA code', async () => {
  let clicks = 0;
  const p = { url: () => 'https://ycloud.accounts.ondemand.com/saml2/idp/acs', getByText: expression => {
    assert.ok(expression.test('TOTP Two-Factor Authentication')); assert.ok(expression.test('Autenticação de dois fatores TOTP'));
    assert.ok(!expression.test('WEB Two-Factor Authentication'));
    return { isVisible: async () => true, click: async () => clicks++ };
  } };
  assert.equal(await session.selectTotp(p),true); assert.equal(clicks,1);
  p.url = () => 'https://foreign.example/'; assert.equal(await session.selectTotp(p),false); assert.equal(clicks,1);
});
test('CDP browser reuse needs exact profile and both explicit loopback/port flags', async () => {
  const c = config(); let detached = 0;
  const valid = ['--user-data-dir='+c.profileDir,'--remote-debugging-port=9224','--remote-debugging-address=127.0.0.1'];
  const browser = args => ({ newBrowserCDPSession: async () => ({ send: async () => ({ arguments: args }), detach: async () => detached++ }) });
  await session.verifyOwnership(browser(valid),c);
  for (const args of [valid.slice(1),valid.slice(0,2),valid.map(a=>a.replace('9224','9223'))]) await assert.rejects(session.verifyOwnership(browser(args),c),/OWNER_UNPROVEN/);
  assert.equal(detached,4);
});
test('live Kibana operation ownership prevents duplicates and token replacement prevents foreign release', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'smb-kibana-lease-'));
  assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep));
  try {
    const c = {profileDir:dir}, release = session.claimOperation(c);
    assert.throws(()=>session.claimOperation(c),/BUSY/); release();
    const next = session.claimOperation(c), ownerFile=path.join(dir,'.operation.lock','owner.json');
    const original=fs.readFileSync(ownerFile,'utf8'), owner=JSON.parse(original); owner.token='foreign';fs.writeFileSync(ownerFile,JSON.stringify(owner));
    assert.throws(next,/OWNER_CHANGED/); assert.ok(fs.existsSync(ownerFile));
    fs.writeFileSync(ownerFile,original); next();
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test('protected credential loader is local-only, wipes its temporary buffer and sanitizes failures', () => {
  assert.equal(loadKibanaPassword({env:{KIBANA_PASSWORD:'synthetic'},platform:'linux'}),'synthetic');
  assert.throws(()=>loadKibanaPassword({env:{},platform:'linux'}),/SECRET_REQUIRED/);
  assert.throws(()=>loadKibanaPassword({env:{},platform:'win32',exists:()=>false}),/SECRET_REQUIRED/);
  const buffer=Buffer.from('synthetic'); assert.equal(loadKibanaPassword({env:{},platform:'win32',exists:()=>true,decrypt:()=>buffer}),'synthetic');
  assert.ok(buffer.every(byte=>byte===0));
  assert.throws(()=>loadKibanaPassword({env:{},platform:'win32',exists:()=>true,decrypt:()=>{throw Error('private credential detail')}}),error=>error.message==='KIBANA_CORPORATE_SECRET_UNAVAILABLE');
});
