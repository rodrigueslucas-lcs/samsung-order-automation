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
