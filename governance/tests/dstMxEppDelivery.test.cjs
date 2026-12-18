const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { plan } = require('../../utils/samRunner.cjs');

test('MX EPP home delivery requires a direct, authorised S2 test and a new payment run', () => {
  const flags = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' };
  const args = ['sam', 'SAM-25040', '--env=S2'];
  const run = plan(args, flags);
  assert.equal(run.env.DST_DIRECT_ORDER_ID, 'SAM-25040');
  assert.ok(run.env.EPP_RUN_ID);
  assert.notEqual(run.env.EPP_RUN_ID, plan(args, flags).env.EPP_RUN_ID);
  for (const flag in flags) {
    assert.equal(plan(args, { ...flags, [flag]:'0' }).env.ALLOW_PAYMENT_SUBMIT, '0');
  }
  assert.equal(plan([...args,'--list'], flags).env.ALLOW_PAYMENT_SUBMIT, '0');
});

test('MX EPP rejects changed service, missing terms and checkout without a proven selection', async () => {
  const source = readFileSync('flows/mx/dstEppDelivery.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
  const watch = vm.runInNewContext(source + '\nwatchMxHomeDelivery;', {
    addresses: { watchAddressReads: () => ({ stop() {} }) },
    expect: links => ({
      async toHaveCount(expected) {
        assert.equal(links.length, expected, 'required terms link missing');
      },
    }),
  });
  const cfg = { market:'MX', environment:'S2', program:'pymesmx' };
  const page = { locator: () => ({ getByRole: () => ({ filter: () => [] }) }) };
  const info = { title: 'SAM-25040 @dst' };
  assert.throws(() => watch(page, { ...cfg, program:'other' }, info), /SCOPE/);
  const proof = watch(page, cfg, info);
  await assert.rejects(proof.selected('Pre Venta'), /STANDARD/);
  await assert.rejects(proof.selected('Entrega Estándar', { count: async () => 1 }), /required terms link missing/);
  await assert.rejects(proof.collapsed({}, {lookupStatus:200}), /LOOKUP/);
  assert.throws(() => proof.assertComplete(), /NOT_PROVEN/);
});
