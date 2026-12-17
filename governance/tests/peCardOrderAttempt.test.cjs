const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../../utils/peCardOrderAttempt.cjs');
const config = { environment: 'S2', baseUrl: 'https://stg2.shop.samsung.com/pe/' };
const env = { ALLOW_PAYMENT_SUBMIT: '1' };
const page = { url: () => config.baseUrl + 'checkout/one?step=CHECKOUT_STEP_PAYMENT' };
function memory() {
  const files = new Map();
  return { files, existsSync: p => files.has(p), readFileSync: p => files.get(p), mkdirSync() {},
    writeFileSync(p, value, options) { if (options?.flag === 'wx' && files.has(p)) throw Error('EEXIST'); files.set(p, value); },
    renameSync(a, b) { files.set(b, files.get(a)); files.delete(a); } };
}
test('PE card refuses production, another market and missing financial permission before writing', () => {
  const io = memory();
  assert.throws(() => api.begin(page, config, { io, env: {} }), /opt-in/);
  for (const baseUrl of ['https://www.samsung.com/pe/', 'https://stg2.shop.samsung.com/co/', 'https://stg.shop.samsung.com/pe/']) {
    assert.throws(() => api.begin(page, { ...config, baseUrl }, { io, env }), /STAGING_REQUIRED/);
  }
  assert.equal(io.files.size, 0);
});
test('an ambiguous submission blocks another attempt and preserves the original evidence', () => {
  const io = memory(); api.begin(page, config, { io, env });
  const original = io.files.get(api.scope(config));
  assert.throws(() => api.assertAvailable(config, { io, env }), /UNRESOLVED/);
  assert.throws(() => api.begin(page, config, { io, env }), /UNRESOLVED/);
  assert.equal(io.files.get(api.scope(config)), original);
});
test('only an observed matching PE order can be confirmed; confirmed proof is archived on a later authorized run', () => {
  const io = memory(), attempt = api.begin(page, config, { io, env });
  assert.throws(() => attempt.confirm('PE261214-12345678'), /MISMATCH/);
  assert.throws(() => attempt.observe('CO261214-12345678'), /CAUSAL/);
  attempt.observe('PE261214-12345678');
  assert.throws(() => attempt.confirm('PE261214-87654321'), /MISMATCH/);
  attempt.confirm('PE261214-12345678');
  api.assertAvailable(config, { io, env, now: () => 123 });
  assert.equal(io.existsSync(api.scope(config)), false);
  assert.equal(io.files.size, 1);
  assert.equal(JSON.parse([...io.files.values()][0]).status, 'CONFIRMED');
});
test('a cart route cannot create a submission journal', () => {
  const io = memory();
  assert.throws(() => api.begin({ url: () => config.baseUrl + 'cart' }, config, { io, env }), /PAYMENT_ROUTE/);
  assert.equal(io.files.size, 0);
});
test('registered and guest card attempts retain independent unresolved journals', () => {
  const io = memory();
  api.begin(page, config, { io, env });
  api.begin(page, config, { io, env, id: 'SAM-25099' });
  assert.equal(io.files.size, 2);
  for (const id of ['SAM-25095', 'SAM-25099']) assert.throws(() => api.assertAvailable(config, { io, env, id }), /UNRESOLVED/);
  assert.throws(() => api.scope(config, 'SAM-99999'), /SCENARIO_NOT_APPROVED/);
});
test('a guest journal cannot satisfy another scenario identity', () => {
  const io = memory(); api.begin(page, config, { io, env, id: 'SAM-25099' });
  io.files.set(api.scope(config), io.files.get(api.scope(config, 'SAM-25099')));
  assert.throws(() => api.assertAvailable(config, { io, env }), /IDENTITY_MISMATCH/);
});
test('an Internet Banking reference remains unresolved until the actual order is confirmed', () => {
  const io=memory(),id='SAM-25097',a=api.begin(page,config,{io,env,id});
  a.candidate('PE261214-12345678');
  const record=JSON.parse(io.files.get(api.scope(config,id)));
  assert.equal(record.status,'SUBMITTING');assert.equal(record.orderCode,undefined);assert.equal(record.candidateOrderCode,'PE261214-12345678');
  assert.throws(()=>a.confirm('PE261214-12345678'),/MISMATCH/);
  assert.throws(()=>api.assertAvailable(config,{io,env,id}),/UNRESOLVED/);
});

test('PE home delivery has its own S2-only financial journal and cannot reuse a pending attempt', () => {
  const id = 'SAM-25090', io = memory();
  assert.throws(() => api.scope({environment:'S1',baseUrl:'https://stg.shop.samsung.com/pe/'}, id), /STAGING/);
  assert.throws(() => api.begin(page, config, {id,io,env:{}}), /opt-in/);
  api.begin(page, config, {id,io,env});
  assert.throws(() => api.begin(page, config, {id,io,env}), /UNRESOLVED/);
  assert.notEqual(api.scope(config,id), api.scope(config,'SAM-25099'));
});
