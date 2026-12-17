const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('Jenkinsfile', 'utf8');
const stage = source.slice(source.indexOf("stage('08 · Official P1')"));
const cl = stage.slice(stage.indexOf("if (params.MARKET == 'CL') {"), stage.indexOf("} else if (params.MARKET == 'CO')"));

test('CL Jenkins Base Store supports S1/S2 and discovers exactly its BS scope', () => {
  assert.match(source, /choice\(name: 'ENVIRONMENT', choices: [^\r\n]+\? \['S2', 'S1'\] : \['S1', 'S2'\]/);
  assert.doesNotMatch(source, /params\.MARKET == 'CL' && params\.ENVIRONMENT != 'S2'/);
  assert.match(source, /env\.CL_QST_ENVIRONMENT = params\.ENVIRONMENT/);
  assert.match(source, /env\.CL_QST_STORE = 'BS'/);
  assert.match(source, /params\.MARKET == 'CL' \? '31'/);
  assert.match(source, /env\.CL_QST_TARGET_IDS = params\.P1_TARGET_IDS/);
  assert.match(source, /string\(name: 'CL_ORDER_CODE', defaultValue: ''/);
  assert.match(source, /env\.CL_QST_ORDER_CODE = params\.CL_ORDER_CODE\?\.trim\(\) \?: ''/);
});

test('CL Jenkins consumes the selected environment bundle and existing shared BackOffice credential', () => {
  assert.ok(cl.includes('samsung-cl-${params.ENVIRONMENT.toLowerCase()}-session-bundle'));
  assert.ok(cl.includes("env.CL_BACKOFFICE_ADMIN_CREDENTIAL = params.ENVIRONMENT == 'S1' ? 'samsung-mx-s1-backoffice-admin' : 'samsung-mx-s2-backoffice-admin'"));
  assert.ok(cl.includes('backoffice-admin-${BACKOFFICE_ENV}.json'));
  assert.ok(cl.includes('backoffice-admin-%BACKOFFICE_ENV%.json'));
  assert.doesNotMatch(cl, /samsung-cl-s2-session-bundle|backoffice-admin-s2\.json/);
});

test('CL Jenkins installs and verifies auth before runtime on both shell paths', () => {
  const unix = cl.slice(cl.indexOf("authSh '''"), cl.indexOf('} else {'));
  const windows = cl.slice(cl.indexOf("authBat '''"));
  for (const script of [unix, windows]) {
    const install = script.indexOf('npm run auth:install:cl');
    const verify = script.indexOf('node scripts/verify-jenkins-storefront-auth.cjs cl');
    const run = script.indexOf('npx -y node@22 scripts/run-cl-qst-p1.cjs');
    assert.ok(install >= 0 && verify > install && run > verify);
  }
  assert.match(source, /CL_AUTH_AUTO_RENEW = '0'/);
});

test('CL checkout login receives legitimate PRIMARY credentials through Jenkins masking rather than committed files', () => {
  assert.ok(cl.includes("usernamePassword(credentialsId: 'samsung-storefront-primary-user', usernameVariable: 'SAMSUNG_ACCOUNT_EMAIL', passwordVariable: 'SAMSUNG_ACCOUNT_PASSWORD')"));
  assert.doesNotMatch(cl,/SAMSUNG_ACCOUNT_PASSWORD\s*=|samsung-storefront-user\.json/);
});

test('CL Jenkins derives mutation opt-ins from the explicit execution mode', () => {
  assert.ok(cl.includes("env.ALLOW_PAYMENT_SUBMIT = params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'"));
  assert.ok(cl.includes("env.ALLOW_ORDER_SUBMIT = params.ENVIRONMENT == 'S2' && params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'"));
  assert.ok(cl.includes("env.ALLOW_PROFILE_WRITE = params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'"));
  assert.match(source, /params\.TEST_SUITE == 'official-p1' && params\.EXECUTION_MODE != 'authorized-destructive'/);
});

test('CL uses repository reporting without archiving auth bundles', () => {
  const archive = source.match(/archiveArtifacts artifacts: '([^']+)'/)[1];
  assert.equal(archive, 'test-results/**/*, playwright-report/**/*');
  assert.doesNotMatch(archive, /\.auth|session-packages|session-bundle/);
});
test('the full CL S2 lane runs all saved identities before checkout login, once per official ID', { timeout: 150000 }, () => {
  const { execFileSync } = require('node:child_process');
  const path = require('node:path');
  const root = path.resolve(__dirname, '../..');
  const output = execFileSync(process.execPath, ['scripts/run-cl-qst-p1.cjs', '--list'], {
    cwd: root, encoding: 'utf8', timeout: 140000,
    env: { ...process.env, CL_QST_ENVIRONMENT: 'S2', CL_QST_STORE: 'BS', CL_QST_TARGET_IDS: '',
      ENABLE_ALLURE: '0', ALLOW_PAYMENT_SUBMIT: '0', ALLOW_PROFILE_WRITE: '0' },
  });
  const lines = output.split(/\r?\n/).filter(line => /\] .*SAM-\d{5} @/.test(line));
  const ids = lines.map(line => line.match(/SAM-\d{5}/)[0]);
  const plan = require('../cl-qst-plan.json').cases;
  assert.deepEqual([...ids].sort(), Object.keys(plan).filter(id => plan[id].store === 'BS').sort());
  const login = ids.indexOf('SAM-24807');
  assert.ok(login > 0);
  for (const id of ['SAM-24794', 'SAM-24803', 'SAM-24811', 'SAM-24826']) {
    assert.ok(ids.includes(id) && ids.indexOf(id) < login, id);
  }
  lines.forEach((line, index) => {
    const saved = ids[index] === 'SAM-24803' || (/@registered\b/.test(line) && ids[index] !== 'SAM-24807');
    assert.equal(line.includes('[CL · Saved session]'), saved, ids[index]);
    assert.equal(index < login, saved, ids[index]);
  });
});
