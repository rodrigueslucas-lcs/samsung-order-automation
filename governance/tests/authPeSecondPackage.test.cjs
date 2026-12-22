const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

test('PE SECOND uses separate files and verification receipts through package and install', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-slots-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const auth = path.join(cwd, 'playwright/.auth');
  const bundle = path.join(cwd, 'playwright/.session-packages/pe-s2-session-bundle.json');
  const run = (slot, ...args) => spawnSync(process.execPath, args, {
    cwd, encoding: 'utf8',
    env: { ...process.env, PE_AUTH_SLOT: slot, PE_QST_ENVIRONMENT: 'S2', PE_SESSION_BUNDLE: bundle },
  });
  const pack = require.resolve('../../scripts/auth-package-pe.cjs');
  const install = require.resolve('../../scripts/auth-install-pe-package.cjs');
  const state = require.resolve('../../utils/peAuthState.js');
  const write = (name, value) => fs.writeFileSync(path.join(auth, name), JSON.stringify(value));
  const read = name => JSON.parse(fs.readFileSync(path.join(auth, name), 'utf8'));
  fs.mkdirSync(auth, { recursive: true });
  write('pe-s2-user.json', { id: 1 });
  write('pe-s2-session-storage.json', { id: 11 });
  assert.equal(run('primary', pack).status, 0);
  assert.equal(run('primary', install).status, 0);
  assert.equal(fs.existsSync(path.join(auth, 'pe-s2-second-user.json')), false);
  write('pe-s2-second-user.json', { id: 2 });
  assert.match(run('second', pack).stderr, /PE SECOND requires both/);
  write('pe-s2-second-session-storage.json', { id: 22 });
  assert.equal(run('second', pack).status, 0);
  for (const file of fs.readdirSync(auth)) fs.unlinkSync(path.join(auth, file));
  assert.equal(run('second', install).status, 0);
  for (const [slot, infix, id] of [['primary', '', 1], ['second', '-second', 2]]) {
    const prefix = 'pe-s2' + infix;
    assert.equal(read(prefix + '-user.json').id, id);
    assert.equal(read(prefix + '-session-storage.json').id, id * 11);
    const result = run(slot, '-e', `
      const s = require(process.argv[1]);
      const assert = require('node:assert/strict');
      const base = require('node:path').basename;
      assert.equal(base(s.PE_AUTH_STATE_PATH), process.argv[2] + '-user.json');
      assert.equal(base(s.PE_AUTH_SESSION_STORAGE_PATH), process.argv[2] + '-session-storage.json');
      assert.equal(base(s.PE_VERIFIED_STATE_PATH), process.argv[2] + '-verified.json');
      s.markPeAuthStateVerified();
      assert.ok(s.hasVerifiedPeAuthState());
    `, state, prefix);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(prefix + '-verified.json').slot, slot);
  }
  const marker = 'pe-s2-second-verified.json';
  write(marker, { ...read(marker), slot: 'primary' });
  assert.equal(run('second', '-e', 'if (require(process.argv[1]).hasVerifiedPeAuthState()) process.exit(1)', state).status, 0);
});
