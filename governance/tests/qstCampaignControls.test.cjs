const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { submissionHold } = require('../../utils/qstSubmissionHold.cjs');

test('a fresh workspace cannot resubmit or confirm an ambiguous order', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qst-hold-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { AUTH_COORDINATION_DIR: path.join(dir, 'AuthLeases') };
  const create = () => submissionHold('CO', 'S2', 'SAM-24912', env);
  const first = create();
  const other = create();
  first.assertClear();
  other.assertClear();
  first.begin();
  assert.throws(other.begin, /reconciliation/);
  assert.throws(create().assertClear, /reconciliation/);
  assert.throws(() => other.confirmed('CO261216-00000001'), /OWNERSHIP/);
  assert.throws(() => first.confirmed('PE261216-00000001'), /OWNERSHIP/);
  submissionHold('CO', 'S1', 'SAM-24912', env).assertClear();
  submissionHold('PE', 'S2', 'SAM-25097', env).assertClear();
  first.confirmed('CO261216-00000001');
  other.assertClear();
  other.begin();
  assert.throws(() => first.confirmed('CO261216-00000001'), /OWNERSHIP/);
  assert.throws(() => submissionHold('CO', 'S2', '../file', env), /SCOPE/);
});

test('Jenkins full P1 labels match the active Base Store IDs in each market', () => {
  const { currentQstIds } = require('../../utils/qstImplementationInventory.cjs');
  const pipeline = fs.readFileSync(path.resolve(__dirname, '../../Jenkinsfile'), 'utf8');
  const counts = pipeline.split('def p1Count = ')[1].split('\n')[0];
  for (const market of ['MX', 'PE', 'CO', 'CL']) {
    const expected = currentQstIds(market, 'BASE_STORE').length;
    assert.ok(counts.includes("params.MARKET == '" + market + "' ? '" + expected + "'"), market);
  }
});

test('MX S2 bundle always verifies FIRST and binds SECOND to full P1 or its logout case on both agents', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../Jenkinsfile'), 'utf8');
  const runner = fs.readFileSync(path.resolve(__dirname, '../../scripts/run-mx-qst-safe.cjs'), 'utf8');
  const id = runner.match(/selectedP1Set\.has\("(SAM-\d+)"\)/)[1];
  assert.equal(id, 'SAM-24986');
  assert.ok(source.includes("(!mxTargets || mxTargets.contains('" + id + "')) ? '1' : '0'"));
  assert.match(source, /CI=1 npm run auth:doctor:mx\s+if \[ "\$MX_VERIFY_SECOND" = "1" \]; then\s+CI=1 MX_AUTH_SLOT=second npm run auth:doctor:mx/);
  assert.match(source, /call npm run auth:doctor:mx \|\| exit \/b 20\s+if "%MX_VERIFY_SECOND%"=="1" \(\s+set MX_AUTH_SLOT=second\s+call npm run auth:doctor:mx/);
});
