const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { paymentSubmitRejection } = require('../../utils/paymentSubmitRejection.cjs');
const { submissionHold } = require('../../utils/qstSubmissionHold.cjs');
const { activeKnownDefects } = require('../../scripts/annotate-known-defects-dashboard.cjs');
const registry = require('../known-defects.json');
const { buildMxQstRuntimeSummary } = require('../../utils/mxQstRuntimeSummary.cjs');

for (const [id, jira, mode, code, reason, signature, otherMode, otherSignature] of [
  ['SAM-25096','RT-806097','pe-pagoEfectivo',601,'payment generic error','PE_S2_PAGO_EFECTIVO_601','pe-Bancapor','PE_S2_SAFETYPAY_301'],
  ['SAM-25097','RT-806098','pe-Bancapor',301,'checksum error','PE_S2_SAFETYPAY_301','pe-pagoEfectivo','PE_S2_PAGO_EFECTIVO_601'],
  ['SAM-25097','RT-806098','pe-Bancapor',501,'Invalid Payment mode code','PE_S2_SAFETYPAY_501','pe-pagoEfectivo','PE_S2_PAGO_EFECTIVO_601'],
  ['SAM-25097','RT-806098','pe-Bancapor',601,'payment generic error','PE_S2_SAFETYPAY_601','pe-pagoEfectivo','PE_S2_PAGO_EFECTIVO_601'],
]) {
  test(id+' '+code+' accepts only the matching PE S2 payment POST for '+jira, () => {
    const body = { type: 'submitOrderDataWsDto', code, details: reason, openPaymentPageInIframe: false };
    const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current/paymentmodes/'+mode+'/submitOrder';
    const response = { status: () => 200, request: () => ({ method: () => 'POST' }), url: () => url };
    assert.equal(paymentSubmitRejection(body, response).signature, signature);
    for (const change of [{code:code===601?301:601}, {code:101}, {details:'different'}, {type:'other'}, {openPaymentPageInIframe:true}, {orderCode:'PE000001-00000001'}])
      assert.equal(paymentSubmitRejection({...body, ...change}, response)?.signature, undefined);
    const other = paymentSubmitRejection(body, {...response,url:()=>url.replace(mode,otherMode)});
    assert.equal(other?.signature, code === 601 ? (id === 'SAM-25096' ? 'PE_S2_SAFETYPAY_601' : 'PE_S2_PAGO_EFECTIVO_601') : undefined);
    for (const change of [{status:()=>500}, {request:()=>({method:()=>'GET'})}, {url:()=>url.replace('s2-', 's1-')},
      {url:()=>url.replace(mode,'pe-unrelated')}, {url:()=>url.replace('/pe/', '/co/')}])
      assert.equal(paymentSubmitRejection(body, {...response, ...change})?.signature, undefined);
  });

  test(id+' '+code+' known rejection keeps the hold and cannot be inferred from an ambiguous submit', t => {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pe-cash-'));
    const env = { AUTH_COORDINATION_DIR: path.join(dir, 'leases') };
    const file = path.join(dir, 'QstSubmissionHolds', 'S2-PE-'+id+'.json');
    t.after(() => { fs.unlinkSync(file); fs.rmdirSync(path.dirname(file)); fs.rmdirSync(dir); });
    const hold = () => submissionHold('PE','S2',id,env);
    const owner = hold();
    owner.begin();
    assert.doesNotThrow(() => hold().assertNoKnownRejection());
    const rejection = Object.assign(new Error('rejected'), {code:signature});
    assert.throws(() => owner.recordKnownRejection(new Error('timeout')), /timeout/);
    assert.throws(() => hold().recordKnownRejection(rejection), /OWNERSHIP/);
    assert.throws(() => owner.recordKnownRejection(rejection), new RegExp('^Error: '+signature+' submitOrder'));
    assert.throws(() => hold().assertNoKnownRejection(), new RegExp('BLOCKED: '+signature+' retained'));
    assert.throws(() => hold().assertClear(), /BLOCKED/);
    assert.throws(() => hold().begin(), /BLOCKED/);
    assert.throws(() => owner.confirmed('PE000001-00000001'), /OWNERSHIP/);
    fs.writeFileSync(file, JSON.stringify({market:'PE',environment:'S2',id,source:'observed-order-unreconciled'}));
    assert.doesNotThrow(() => hold().assertNoKnownRejection());
    assert.throws(() => hold().assertClear(), /BLOCKED/);
    const archived = {market:'PE',environment:'S2',id,source:'observed-order-unreconciled',registeredAt:'2026-12-16T12:40:24.929Z'};
    fs.writeFileSync(file, JSON.stringify(archived));
    if (id === 'SAM-25097') assert.throws(() => hold().assertNoKnownRejection(), /PE_S2_SAFETYPAY_601 retained/);
    else assert.doesNotThrow(() => hold().assertNoKnownRejection());
    assert.throws(() => hold().begin(), /BLOCKED/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), archived);
    for (const change of [{registeredAt:'2026-12-16T12:40:24.930Z'}, {attempt:'different'}]) {
      fs.writeFileSync(file, JSON.stringify({...archived, ...change}));
      assert.doesNotThrow(() => hold().assertNoKnownRejection());
    }
    fs.writeFileSync(file, JSON.stringify({market:'PE',environment:'S2',id,source:'PE17-business-601-no-confirmation'}));
    if (id === 'SAM-25097') return assert.doesNotThrow(() => hold().assertNoKnownRejection());
    assert.throws(() => hold().assertNoKnownRejection(), new RegExp('BLOCKED: '+signature+' retained'));
  });

  test(id+' '+code+' PE runner excludes only the linked failure or its confirmed hold from build health', () => {
    const direct = 'Error: '+signature+' submitOrder '+reason;
    const retained = 'Error: BLOCKED: '+signature+' retained submitOrder '+reason;
    const runtime = (...messages) => buildMxQstRuntimeSummary({suites:[{specs:[{title:id+' @qst',tests:[{results:[
      {status:'failed',errors:messages.map(message=>({message}))}
    ]}]}]}]}, {officialIds:[id],market:'PE',store:'BASE_STORE',environment:'S2/STG2',gitCommit:'test'});
    for (const message of [direct,retained]) {
      const report = runtime(message+'\n\n  15 | source line');
      assert.equal(report.tests[0].status, message === direct ? 'FAIL' : 'SKIPPED-BLOCKED');
      assert.equal(activeKnownDefects(report,registry)[0].defect.jira, jira);
      for (const change of [{market:'MX'}, {environment:'S1'}, {store:'EPP'}])
        assert.deepEqual(activeKnownDefects({...report,...change},registry), []);
    }
    for (const report of [runtime('TimeoutError'),runtime('601'), runtime('301 checksum error'),runtime(direct.replace(signature,otherSignature)),runtime('Error: BLOCKED: PE '+id+' prior submission requires reconciliation before another order'),
      runtime(direct+'\n  15 | source line','other failure'),runtime(retained,'other failure')])
      assert.deepEqual(activeKnownDefects(report,registry), []);
  });
}
